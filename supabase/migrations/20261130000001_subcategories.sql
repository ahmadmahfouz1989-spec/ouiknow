-- Subcategories (a category's specializations: a plumber in Home
-- maintenance, a lawyer in Legal services) move from code into the
-- database, so admins can add, rename and hide them, and providers can ask
-- for one that's missing (specialization_requests). Labels here take over
-- from messages/*.json (src/i18n/request.ts merges them in).

create table public.subcategories (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.categories(id) on delete cascade,
  -- What profiles and orders store (attributes.trades, errand_orders.service): never changes once used.
  slug text not null check (slug ~ '^[a-z][a-z0-9_]{1,39}$'),
  name_en text not null check (char_length(name_en) between 2 and 60),
  name_ar text not null check (char_length(name_ar) between 2 and 60),
  -- hidden: no longer offered to new profiles; profiles that have it keep it.
  status text not null default 'live' check (status in ('live', 'hidden')),
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  unique (category_id, slug)
);

create index subcategories_category_idx on public.subcategories(category_id, sort_order);

alter table public.subcategories enable row level security;
create policy subcategories_select_all on public.subcategories for select using (true);
grant select on public.subcategories to anon, authenticated;
grant select, insert, update, delete on public.subcategories to service_role;

-- "Can't find yours?": a provider names a missing specialization; an admin
-- adds it (or points it at an existing one) or turns it down. Written and
-- read only by the server (service role).
create table public.specialization_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  category_id uuid not null references public.categories(id) on delete cascade,
  name text not null check (char_length(name) between 2 and 80),
  note text check (char_length(note) <= 300),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  subcategory_id uuid references public.subcategories(id) on delete set null,
  reviewed_by uuid references public.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create index specialization_requests_pending_idx on public.specialization_requests(created_at) where status = 'pending';
create index specialization_requests_user_idx on public.specialization_requests(user_id);

alter table public.specialization_requests enable row level security;
grant select, insert, update, delete on public.specialization_requests to service_role;

-- Home maintenance: the trades from the code (same slugs, so every profile
-- and order keeps its meaning), then the 13 new ones.
insert into public.subcategories (category_id, slug, name_en, name_ar, sort_order)
select c.id, v.slug, v.name_en, v.name_ar, v.sort_order
from public.categories c
cross join (values
  ('plumber', 'Plumber', 'سبّاك', 10),
  ('electrician', 'Electrician', 'كهربجي', 20),
  ('painter', 'Painter', 'دهّان', 30),
  ('tiler', 'Tiler', 'بلّاط', 40),
  ('carpenter', 'Carpenter', 'نجّار', 50),
  ('fridge', 'Fridge repair', 'تصليح براد', 60),
  ('washing_machine', 'Washing machine repair', 'تصليح غسالة', 70),
  ('air_conditioning', 'AC repair', 'تصليح مكيفات', 80),
  ('appliance_maintenance', 'Appliance & equipment maintenance', 'صيانة أجهزة ومعدات', 90),
  ('pest_control', 'Pest control', 'رش مبيدات وحشرات', 100),
  ('water_tank_cleaning', 'Water tank cleaning', 'تنظيف خزانات مي', 110),
  ('cctv', 'CCTV installation', 'تركيب كاميرات مراقبة', 120),
  ('solar', 'Solar energy installation', 'تركيب طاقة شمسية', 130),
  ('elevator', 'Elevator maintenance', 'صيانة مصاعد', 140),
  ('aluminum', 'Aluminum works', 'أعمال ألمنيوم', 150),
  ('glass', 'Glass installation', 'تركيب زجاج', 160),
  ('blacksmith', 'Blacksmithing & welding', 'حدادة ولحام', 170),
  ('tile_polishing', 'Tile & marble polishing', 'جلي بلاط ورخام', 180),
  ('curtains', 'Curtain installation', 'تركيب برادي', 190),
  ('interior_design', 'Interior design', 'تصميم داخلي', 200),
  ('general_contracting', 'General contracting', 'مقاولات عامة', 210)
) as v(slug, name_en, name_ar, sort_order)
where c.slug = 'maintenance'
on conflict (category_id, slug) do nothing;

update public.categories
set tagline_en = 'Plumbers, electricians, appliance repair, solar, aluminium, CCTV and more',
    tagline_ar = 'سبّاك، كهربجي، تصليح أجهزة، طاقة شمسية، ألمنيوم، كاميرات وأكتر'
where slug = 'maintenance';

-- A repair job (quote request) names one of Home maintenance's
-- subcategories, checked against the table instead of a fixed list.
alter table public.errand_orders drop constraint errand_orders_service_check;
alter table public.errand_orders add constraint errand_orders_service_check check (
  (category = 'errands' and service in ('delivery', 'paperwork', 'queue', 'shopping', 'moto_taxi'))
  or category = 'maintenance'
);

create or replace function public.errand_order_service_exists()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.category <> 'errands' and not exists (
    select 1 from public.subcategories s
    join public.categories c on c.id = s.category_id
    where c.slug = new.category and s.slug = new.service
  ) then
    raise exception 'unknown service % for %', new.service, new.category using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger errand_orders_service_exists
before insert on public.errand_orders
for each row execute function public.errand_order_service_exists();

-- The provider hears back about a specialization they asked for.
alter table public.notifications drop constraint notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type in (
  'new_match','interest_received','interest_accepted','profile_approved',
  'profile_rejected','verification_updated','report_resolved','profile_pending_review',
  'rating_received','post_reply','post_like',
  'work_approved','work_rejected','work_pending_review',
  'errand_request','errand_offer','errand_selected','errand_confirmed',
  'errand_status','errand_cancelled','errand_no_provider',
  'announcement',
  'specialization_approved','specialization_rejected'
));
