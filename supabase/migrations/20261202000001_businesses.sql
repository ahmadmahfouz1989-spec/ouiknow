-- Business and organization pages. A company or an organization
-- (institution, center, office) has one page with its logo, description,
-- address and links, gathering every service it offers: each provider
-- profile it offers in a category points at it (generic_profiles.business_id).
-- Members are only the owner for now; the table leaves room for a team.
-- Phone numbers stay private: customers reach a business through
-- ouiKnow's chat and calls, like anyone else.

create table public.businesses (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references public.users(id) on delete cascade,
  kind text not null check (kind in ('company', 'organization')),
  name text not null check (char_length(name) between 2 and 80),
  logo_url text check (char_length(logo_url) <= 500),
  description text check (char_length(description) <= 2000),
  website text check (website ~* '^https?://[^\s]+$' and char_length(website) <= 200),
  instagram text check (char_length(instagram) <= 200),
  facebook text check (char_length(facebook) <= 200),
  district_id uuid references public.locations(id),
  area_id uuid references public.locations(id),
  address text check (char_length(address) <= 160),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index businesses_owner_idx on public.businesses(owner_user_id);
-- One page per owner and name: two saves at once can't make two.
create unique index businesses_owner_name_idx on public.businesses(owner_user_id, lower(name));

create table public.business_members (
  business_id uuid not null references public.businesses(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'admin', 'member')),
  created_at timestamptz not null default now(),
  primary key (business_id, user_id)
);

create index business_members_user_idx on public.business_members(user_id);

alter table public.generic_profiles add column business_id uuid references public.businesses(id) on delete set null;
create index generic_profiles_business_idx on public.generic_profiles(business_id) where business_id is not null;

-- Pages are public (like profiles); every write goes through the server.
alter table public.businesses enable row level security;
create policy businesses_select_all on public.businesses for select using (true);
grant select on public.businesses to anon, authenticated;
grant select, insert, update, delete on public.businesses to service_role;

alter table public.business_members enable row level security;
create policy business_members_select_own on public.business_members for select using (user_id = auth.uid());
grant select on public.business_members to authenticated;
grant select, insert, update, delete on public.business_members to service_role;

-- Every business profile that exists today gets its page: one per
-- owner and name (a team or company in cleaning, a salon, a garage...).
with named as (
  select distinct on (p.user_id, lower(p.full_name))
    p.user_id, p.full_name,
    case when p.attributes->>'providerType' = 'organization' then 'organization' else 'company' end as kind,
    p.profile_photo_url, nullif(p.attributes->>'shortIntro', '') as intro,
    nullif(p.attributes->>'districtId', '')::uuid as district_id
  from public.generic_profiles p
  where p.role = 'provider' and p.status <> 'draft' and public.is_business_profile(p.attributes)
  order by p.user_id, lower(p.full_name), p.created_at
), created as (
  insert into public.businesses (owner_user_id, kind, name, logo_url, description, district_id)
  select user_id, kind, full_name, profile_photo_url, left(intro, 2000), district_id from named
  returning id, owner_user_id, name
)
update public.generic_profiles p
set business_id = c.id
from created c
where p.user_id = c.owner_user_id and lower(p.full_name) = lower(c.name)
  and p.role = 'provider' and public.is_business_profile(p.attributes);

insert into public.business_members (business_id, user_id, role)
select id, owner_user_id, 'owner' from public.businesses
on conflict do nothing;
