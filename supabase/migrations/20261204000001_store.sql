-- ouiKnow Store: products ouiKnow sources and sells itself. Customers
-- order (cash on delivery), ouiKnow's team prepares the order, then sends
-- it out as a delivery to the riders on ouiKnow (errand_orders, linked by
-- errand_order_id), tracked like any delivery. Everything is written by
-- the server (service role); products and settings are public to read,
-- orders to their customer.

create table public.store_sections (
  id uuid primary key default gen_random_uuid(),
  name_en text not null check (char_length(name_en) between 2 and 60),
  name_ar text not null check (char_length(name_ar) between 2 and 60),
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

create table public.store_products (
  id uuid primary key default gen_random_uuid(),
  section_id uuid references public.store_sections(id) on delete set null,
  name_en text not null check (char_length(name_en) between 2 and 120),
  name_ar text not null check (char_length(name_ar) between 2 and 120),
  description_en text check (char_length(description_en) <= 2000),
  description_ar text check (char_length(description_ar) <= 2000),
  price_usd numeric(10, 2) not null check (price_usd > 0 and price_usd <= 100000),
  -- The usual price, shown crossed out when it's on sale.
  compare_at_usd numeric(10, 2) check (compare_at_usd > 0),
  photo_urls text[] not null default '{}' check (cardinality(photo_urls) <= 8),
  -- null: not counted (always available).
  stock int check (stock >= 0),
  -- draft: being prepared; live: in the store; hidden: taken off.
  status text not null default 'draft' check (status in ('draft', 'live', 'hidden')),
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index store_products_live_idx on public.store_products(section_id, sort_order) where status = 'live';

-- One row: the store's own settings.
create table public.store_settings (
  id boolean primary key default true check (id),
  open boolean not null default false,
  delivery_fee_usd numeric(10, 2) not null default 3 check (delivery_fee_usd >= 0),
  -- Orders of at least this much deliver free (null: never free).
  free_delivery_over_usd numeric(10, 2) check (free_delivery_over_usd >= 0),
  -- What a rider is offered for a Store delivery (their offer up to this is taken at once).
  rider_fee_usd numeric(10, 2) not null default 3 check (rider_fee_usd > 0),
  -- Where riders pick orders up.
  pickup_district_id uuid references public.locations(id),
  pickup_area_id uuid references public.locations(id),
  pickup_address text check (char_length(pickup_address) <= 300),
  pickup_lat double precision,
  pickup_lng double precision,
  pickup_contact_phone text check (char_length(pickup_contact_phone) <= 30),
  updated_at timestamptz not null default now()
);
insert into public.store_settings (id) values (true) on conflict do nothing;

create sequence public.store_order_number start 1001;

create table public.store_orders (
  id uuid primary key default gen_random_uuid(),
  number bigint not null unique default nextval('public.store_order_number'),
  user_id uuid not null references public.users(id) on delete cascade,
  -- placed -> confirmed (being prepared) -> dispatched (with the riders) -> delivered; or cancelled.
  status text not null default 'placed' check (status in ('placed', 'confirmed', 'dispatched', 'delivered', 'cancelled')),
  items_total_usd numeric(10, 2) not null check (items_total_usd >= 0),
  delivery_fee_usd numeric(10, 2) not null check (delivery_fee_usd >= 0),
  total_usd numeric(10, 2) not null check (total_usd >= 0),
  payment text not null default 'cash' check (payment in ('cash')),
  dropoff_district_id uuid not null references public.locations(id),
  dropoff_area_id uuid references public.locations(id),
  dropoff_address text not null check (char_length(dropoff_address) between 3 and 300),
  dropoff_lat double precision,
  dropoff_lng double precision,
  contact_name text not null check (char_length(contact_name) between 2 and 80),
  contact_phone text not null check (char_length(contact_phone) between 6 and 30),
  note text check (char_length(note) <= 500),
  errand_order_id uuid references public.errand_orders(id) on delete set null,
  cancelled_by text check (cancelled_by in ('customer', 'admin')),
  cancel_reason text check (char_length(cancel_reason) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index store_orders_user_idx on public.store_orders(user_id, created_at desc);
create index store_orders_status_idx on public.store_orders(status, created_at desc);

create table public.store_order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.store_orders(id) on delete cascade,
  product_id uuid references public.store_products(id) on delete set null,
  -- As it was when ordered.
  name_en text not null,
  name_ar text not null,
  photo_url text,
  unit_price_usd numeric(10, 2) not null check (unit_price_usd >= 0),
  quantity int not null check (quantity between 1 and 50)
);

create index store_order_items_order_idx on public.store_order_items(order_id);

alter table public.store_sections enable row level security;
alter table public.store_products enable row level security;
alter table public.store_settings enable row level security;
alter table public.store_orders enable row level security;
alter table public.store_order_items enable row level security;

create policy store_sections_read on public.store_sections for select using (true);
create policy store_products_read on public.store_products for select using (status = 'live');
create policy store_settings_read on public.store_settings for select using (true);
create policy store_orders_read_own on public.store_orders for select using (user_id = auth.uid());
create policy store_order_items_read_own on public.store_order_items for select using (
  exists (select 1 from public.store_orders o where o.id = order_id and o.user_id = auth.uid())
);

grant select on public.store_sections, public.store_products, public.store_settings to anon, authenticated;
grant select on public.store_orders, public.store_order_items to authenticated;
grant select, insert, update, delete on public.store_sections, public.store_products, public.store_settings, public.store_orders, public.store_order_items to service_role;
grant usage on sequence public.store_order_number to service_role;

-- Takes the items out of stock at once, or none of them: every product
-- live, enough left of each. Returns the products as they're sold.
create or replace function public.take_store_stock(items jsonb)
returns table (product_id uuid, name_en text, name_ar text, photo_url text, unit_price_usd numeric, quantity int)
language plpgsql
security definer
set search_path = public
as $$
declare
  item jsonb;
  p record;
  qty int;
begin
  for item in select * from jsonb_array_elements(items) loop
    qty := (item->>'quantity')::int;
    select * into p from public.store_products sp where sp.id = (item->>'productId')::uuid for update;
    if p is null or p.status <> 'live' then
      raise exception 'unavailable:%', item->>'productId' using errcode = 'P0001';
    end if;
    if p.stock is not null and p.stock < qty then
      raise exception 'out_of_stock:%', p.id using errcode = 'P0001';
    end if;
    if p.stock is not null then
      update public.store_products set stock = stock - qty, updated_at = now() where id = p.id;
    end if;
    product_id := p.id; name_en := p.name_en; name_ar := p.name_ar; photo_url := p.photo_urls[1];
    unit_price_usd := p.price_usd; quantity := qty;
    return next;
  end loop;
end;
$$;

-- A cancelled order's items go back on the shelf.
create or replace function public.return_store_stock(p_order_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update public.store_products sp
  set stock = sp.stock + i.quantity, updated_at = now()
  from public.store_order_items i
  where i.order_id = p_order_id and i.product_id = sp.id and sp.stock is not null;
$$;

revoke execute on function public.take_store_stock(jsonb) from public, anon, authenticated;
revoke execute on function public.return_store_stock(uuid) from public, anon, authenticated;
grant execute on function public.take_store_stock(jsonb) to service_role;
grant execute on function public.return_store_stock(uuid) to service_role;

-- Customers hear how their order is going.
alter table public.notifications drop constraint notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type in (
  'new_match','interest_received','interest_accepted','profile_approved',
  'profile_rejected','verification_updated','report_resolved','profile_pending_review',
  'rating_received','post_reply','post_like',
  'work_approved','work_rejected','work_pending_review',
  'errand_request','errand_offer','errand_selected','errand_confirmed',
  'errand_status','errand_cancelled','errand_no_provider',
  'announcement',
  'specialization_approved','specialization_rejected',
  'store_order'
));
