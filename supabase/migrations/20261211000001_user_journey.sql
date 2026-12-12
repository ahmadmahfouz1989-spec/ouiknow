-- User journey (admin): how far each person got in the app, so admins can
-- spot where people stop and follow up with them.
--
--   * users.last_seen_at / last_seen_platform: written at most once a day
--     per person by the request proxy (touch_last_seen). last_login_at was
--     never written, so until now nobody could tell who stopped coming.
--   * users.signup_source: where a new account came from (an ad, a shared
--     link), from the first page they landed on.
--   * user_form_progress: which fields of a profile form someone filled
--     before leaving it -- the forms keep answers on the phone only, so a
--     half-done profile left no trace on the server.
--   * user_followups / user_followup_events: the admins' follow-up status,
--     notes and contact log per person.
--   * journey_reminders / journey_settings: automatic reminders (finish
--     your profile; get started), each sent to a person once.

alter table public.users
  add column if not exists last_seen_at timestamptz,
  add column if not exists last_seen_platform text check (last_seen_platform in ('app', 'web')),
  add column if not exists signup_source text check (char_length(signup_source) <= 60);

-- Called with the person's own session; touches only their own row. The
-- source sticks only to an account made in the last two days, so an old
-- account opening an ad link isn't counted as coming from the ad.
create or replace function public.touch_last_seen(p_platform text, p_source text default null)
returns void
language sql
security definer
set search_path = public
as $$
  update public.users
  set last_seen_at = now(),
      last_seen_platform = case when p_platform in ('app', 'web') then p_platform else last_seen_platform end,
      signup_source = coalesce(
        signup_source,
        case when created_at > now() - interval '2 days' then left(nullif(trim(p_source), ''), 60) end
      )
  where id = auth.uid();
$$;
revoke all on function public.touch_last_seen(text, text) from public, anon;
grant execute on function public.touch_last_seen(text, text) to authenticated;

create table public.user_form_progress (
  user_id uuid not null references public.users(id) on delete cascade,
  category_slug text not null,
  role text not null check (role in ('provider', 'seeker')),
  filled text[] not null default '{}',
  total integer not null default 0,
  started_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, category_slug, role)
);
-- Written and read by the server only.
alter table public.user_form_progress enable row level security;

create table public.user_followups (
  user_id uuid primary key references public.users(id) on delete cascade,
  status text not null default 'to_contact'
    check (status in ('to_contact', 'contacted', 'replied', 'not_interested', 'done')),
  assigned_to uuid references public.users(id) on delete set null,
  note text check (char_length(note) <= 2000),
  remind_on date,
  last_contacted_at timestamptz,
  updated_by uuid references public.users(id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.user_followups enable row level security;

create table public.user_followup_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  admin_id uuid references public.users(id) on delete set null,
  kind text not null check (kind in ('whatsapp', 'call', 'message', 'note', 'status', 'assign', 'reminder')),
  detail text check (char_length(detail) <= 2000),
  created_at timestamptz not null default now()
);
create index user_followup_events_user_idx on public.user_followup_events (user_id, created_at desc);
alter table public.user_followup_events enable row level security;

create table public.journey_reminders (
  user_id uuid not null references public.users(id) on delete cascade,
  kind text not null,
  sent_at timestamptz not null default now(),
  primary key (user_id, kind)
);
alter table public.journey_reminders enable row level security;

create table public.journey_settings (
  id boolean primary key default true check (id),
  reminders_enabled boolean not null default true,
  weekly_email boolean not null default true,
  last_weekly_email_at timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.journey_settings enable row level security;
insert into public.journey_settings default values on conflict do nothing;

-- The automatic reminders land in the bell too.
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
  'store_order',
  'reminder'
));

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
  left join referrals r on r.referred_user_id = u.id
  left join user_followups f on f.user_id = u.id
  where u.role is distinct from 'admin';
$$;
revoke all on function public.admin_user_journey() from public, anon, authenticated;
grant execute on function public.admin_user_journey() to service_role;
