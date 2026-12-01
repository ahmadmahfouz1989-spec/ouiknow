-- Explore (the Feed, grown): providers and businesses share their work
-- as photo posts ('showcase', up to 10 photos), and every post knows its
-- service (category_id) and, when posted from a company's or
-- organization's service, its business page (business_id), so Explore can
-- be filtered by service and show the business with its logo. Both are
-- set here from the profile the post is posted as, never by the client.

alter table public.posts drop constraint posts_kind_check;
alter table public.posts add constraint posts_kind_check check (kind in ('looking_for', 'offering', 'showcase'));

alter table public.posts drop constraint posts_photo_urls_check;
-- Shared work takes up to 10 photos; every other post still 4.
alter table public.posts add constraint posts_photo_urls_check check (cardinality(photo_urls) <= case when kind = 'showcase' then 10 else 4 end);

alter table public.posts add column category_id uuid references public.categories(id) on delete set null;
alter table public.posts add column business_id uuid references public.businesses(id) on delete set null;

create index posts_category_feed_idx on public.posts(category_id, created_at desc) where status = 'open';
create index posts_business_idx on public.posts(business_id) where business_id is not null;

create or replace function public.set_post_context()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  profile record;
begin
  select g.category_id, g.business_id, g.role into profile
  from public.generic_profiles g
  where g.id = new.posted_as_generic_profile_id;
  new.category_id := profile.category_id;
  new.business_id := profile.business_id;
  -- Work is shared by the people and businesses who do it.
  if new.kind = 'showcase' and coalesce(profile.role, '') <> 'provider' then
    raise exception 'Only a provider profile can share work' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists posts_set_context on public.posts;
create trigger posts_set_context
  before insert or update of posted_as_generic_profile_id, kind on public.posts
  for each row execute function public.set_post_context();

-- Existing posts: their service and business from the profile they were posted as.
update public.posts p
set category_id = g.category_id, business_id = g.business_id
from public.generic_profiles g
where g.id = p.posted_as_generic_profile_id;
