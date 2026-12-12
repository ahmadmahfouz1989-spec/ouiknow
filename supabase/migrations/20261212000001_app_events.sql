-- Product events for the guided tour (interactive user guide v1) and the
-- steps around it: first open, language, looking/offering, sign-up done,
-- delivery request started/sent, help opened. Kept here rather than in a
-- separate analytics tool so each event is tied to the person: the admin
-- journey page shows where each person stopped in the tour.
--
-- Written by the server only (/api/events), which takes the user from the
-- session; before sign-in an event carries only the device's random id.

create table public.app_events (
  id bigint generated always as identity primary key,
  user_id uuid references public.users(id) on delete cascade,
  anon_id text check (char_length(anon_id) <= 64),
  name text not null check (name in (
    'app_first_open', 'language_selected', 'role_selected',
    'tutorial_started', 'tutorial_step_completed', 'tutorial_skipped', 'tutorial_completed',
    'registration_completed', 'service_request_started', 'service_request_submitted',
    'help_guide_opened'
  )),
  props jsonb not null default '{}'::jsonb check (pg_column_size(props) <= 2000),
  platform text check (platform in ('app', 'web')),
  created_at timestamptz not null default now()
);
create index app_events_name_created_idx on public.app_events (name, created_at desc);
create index app_events_user_idx on public.app_events (user_id, created_at desc);
alter table public.app_events enable row level security;

-- The journey page also says where each person is in the tour.
-- One row per account (admins left out) with everything the journey page
-- needs, in one round trip: counts are grouped once per table rather than
-- looked up per person. Returned as a single JSON array, so PostgREST's
-- row cap doesn't cut it short. Service role only.
create or replace function public.admin_user_journey()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with
  profs as (
    select p.user_id,
      jsonb_agg(jsonb_build_object(
        'id', p.id, 'slug', c.slug, 'name_en', c.name_en, 'name_ar', c.name_ar,
        'role', p.role, 'status', p.status, 'moderation', p.moderation_status,
        'created_at', p.created_at, 'updated_at', p.updated_at,
        'has_photo', p.profile_photo_url is not null, 'has_location', p.location_id is not null
      ) order by p.created_at) as profiles
    from generic_profiles p join categories c on c.id = p.category_id
    group by p.user_id
  ),
  sent as (
    select sender_id as user_id, count(*) as n, min(created_at) as first_at, max(created_at) as last_at
    from generic_messages group by sender_id
  ),
  received as (
    select gp.user_id, count(*) as n
    from generic_messages m
    join generic_matches g on g.id = m.match_id
    join generic_profiles gp on gp.id in (g.seeker_profile_id, g.provider_profile_id)
    where gp.user_id <> m.sender_id
    group by gp.user_id
  ),
  ordered as (
    select seeker_user_id as user_id, count(*) as n, max(created_at) as last_at
    from errand_orders group by seeker_user_id
  ),
  delivered as (
    select provider_user_id as user_id, count(*) as n
    from errand_orders where provider_user_id is not null and status = 'completed'
    group by provider_user_id
  ),
  viewed as (
    select viewer_id as user_id, count(*) as n from profile_views group by viewer_id
  ),
  views as (
    select gp.user_id, count(*) as n, count(*) filter (where v.day >= current_date - 14) as n14
    from profile_views v join generic_profiles gp on gp.id = v.profile_id
    group by gp.user_id
  ),
  app as (select distinct user_id from native_push_tokens),
  tour as (
    -- Where each person is in the guided tour: their latest tour event.
    select distinct on (user_id) user_id, name, props->>'step' as step, created_at
    from app_events
    where user_id is not null and name in ('tutorial_started', 'tutorial_step_completed', 'tutorial_skipped', 'tutorial_completed')
    order by user_id, created_at desc
  ),
  progress as (
    select user_id, jsonb_agg(jsonb_build_object(
      'slug', category_slug, 'role', role, 'filled', cardinality(filled), 'total', total, 'updated_at', updated_at
    )) as forms
    from user_form_progress group by user_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', u.id,
    'name', u.full_name,
    'email', u.email,
    'phone', coalesce(u.phone, u.contact_phone),
    'phone_verified', u.phone_verified_at is not null,
    'has_photo', u.photo_url is not null,
    'photo_url', u.photo_url,
    'has_nationality', u.nationality is not null,
    'language', u.preferred_language,
    'status', u.status,
    'created_at', u.created_at,
    'last_seen_at', u.last_seen_at,
    'platform', u.last_seen_platform,
    'source', coalesce(u.signup_source, case when r.referred_user_id is not null then 'referral' end),
    'has_app', app.user_id is not null,
    'profiles', coalesce(profs.profiles, '[]'::jsonb),
    'forms', coalesce(progress.forms, '[]'::jsonb),
    'sent', coalesce(sent.n, 0),
    'last_message_at', sent.last_at,
    'received', coalesce(received.n, 0),
    'orders', coalesce(ordered.n, 0),
    'last_order_at', ordered.last_at,
    'delivered', coalesce(delivered.n, 0),
    'viewed', coalesce(viewed.n, 0),
    'views', coalesce(views.n, 0),
    'views14', coalesce(views.n14, 0),
    'tour', case when tour.user_id is null then null else jsonb_build_object('last', tour.name, 'step', tour.step, 'at', tour.created_at) end,
    'followup', case when f.user_id is null then null else jsonb_build_object(
      'status', f.status, 'assigned_to', f.assigned_to, 'note', f.note,
      'remind_on', f.remind_on, 'last_contacted_at', f.last_contacted_at
    ) end
  ) order by u.created_at desc), '[]'::jsonb)
  from users u
  left join profs on profs.user_id = u.id
  left join sent on sent.user_id = u.id
  left join received on received.user_id = u.id
  left join ordered on ordered.user_id = u.id
  left join delivered on delivered.user_id = u.id
  left join viewed on viewed.user_id = u.id
  left join views on views.user_id = u.id
  left join app on app.user_id = u.id
  left join progress on progress.user_id = u.id
  left join tour on tour.user_id = u.id
  left join referrals r on r.referred_user_id = u.id
  left join user_followups f on f.user_id = u.id
  where u.role is distinct from 'admin';
$$;
revoke all on function public.admin_user_journey() from public, anon, authenticated;
grant execute on function public.admin_user_journey() to service_role;
