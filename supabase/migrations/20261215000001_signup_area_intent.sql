-- Sign-up asks where someone is (an area from the list) and whether they
-- want offers and news; then one question, "What brings you here?" (need a
-- service, or offer one). Categories get their bilingual names and the
-- search words an admin can add per category.

-- ─── users ──────────────────────────────────────────────────────────────
alter table public.users
  add column area_id uuid references public.locations(id) on delete set null,
  add column offers_opt_in boolean not null default false,
  add column offers_opt_in_at timestamptz,
  add column intent text check (intent in ('need', 'offer')),
  -- Set only when answered on the "What brings you here?" screen (not by the backfill below).
  add column intent_at timestamptz;

create index users_area_idx on public.users(area_id);

-- What people already did answers the question for them.
update public.users u set intent = 'offer'
where exists (select 1 from public.generic_profiles p where p.user_id = u.id and p.role = 'provider' and p.status <> 'draft');

update public.users u set intent = 'need'
where u.intent is null and (
  exists (select 1 from public.generic_profiles p where p.user_id = u.id and p.role = 'seeker' and p.status <> 'draft')
  or exists (select 1 from public.errand_orders o where o.seeker_user_id = u.id)
);

-- Their area from a profile's district, newest first, so most people aren't asked again.
update public.users u set area_id = d.district
from (
  select distinct on (p.user_id) p.user_id, l.id as district
  from public.generic_profiles p
  join public.locations l on l.id::text = p.attributes->>'districtId'
  where p.status <> 'draft' and p.attributes->>'districtId' ~ '^[0-9a-f-]{36}$'
  order by p.user_id, p.updated_at desc
) d
where d.user_id = u.id and u.area_id is null;

-- ─── categories: both names as people say them, and search words ────────
alter table public.categories add column search_keywords text[] not null default '{}';

update public.categories c set name_ar = v.name_ar, search_keywords = v.words
from (values
  ('nanny', 'مربيّة / جليسة أطفال', array['babysitter', 'baby sitter', 'nanny', 'مربية', 'مربيه', 'ناني', 'جليسة', 'جليسه', 'داده', 'دادا']),
  ('nursing', 'تمريض', array['nurse', 'caregiver', 'ممرضة', 'ممرضه', 'ممرض', 'تمريض', 'رعاية مسنين']),
  ('tutoring', 'دروس خصوصية', array['tutor', 'teacher', 'lessons', 'أستاذ', 'استاذ', 'معلم', 'مدرس', 'دروس']),
  ('maintenance', 'صيانة منزلية', array['plumber', 'electrician', 'handyman', 'repair', 'سبّاك', 'سباك', 'سنكري', 'كهربجي', 'كهربائي', 'تصليح', 'صيانة']),
  ('errands', 'توصيل ومشاوير', array['delivery', 'courier', 'rider', 'driver', 'دليفري', 'ديليفري', 'توصيل', 'مشوار', 'شوفير']),
  ('cleaning', 'تنظيف', array['cleaner', 'housekeeper', 'maid', 'تنظيف', 'تنضيف', 'شغالة', 'عاملة تنظيف']),
  ('beauty', 'تجميل وعناية', array['makeup', 'hair', 'nails', 'spa', 'مكياج', 'شعر', 'أظافر', 'مزين', 'كوافير']),
  ('car', 'خدمات سيارات', array['mechanic', 'car wash', 'garage', 'ميكانيكي', 'ميكانيك', 'غسيل سيارات', 'كاراج']),
  ('legal', 'خدمات قانونية', array['lawyer', 'notary', 'محامي', 'محامية', 'كاتب عدل']),
  ('engineering', 'هندسة وعمارة', array['engineer', 'architect', 'مهندس', 'مهندسة']),
  ('medical', 'طب ورعاية صحية', array['doctor', 'physiotherapist', 'دكتور', 'طبيب', 'علاج فيزيائي']),
  ('finance', 'أعمال ومحاسبة', array['accountant', 'bookkeeping', 'محاسب', 'محاسبة']),
  ('digital', 'خدمات رقمية وبرمجة', array['developer', 'website', 'programmer', 'IT', 'مبرمج', 'برمجة', 'موقع']),
  ('translation', 'ترجمة وكتابة', array['translator', 'writer', 'مترجم', 'ترجمة', 'كاتب']),
  ('media', 'تصوير وميديا', array['photographer', 'video', 'مصور', 'تصوير', 'فيديو']),
  ('events', 'مناسبات وترفيه', array['dj', 'party', 'wedding', 'حفلة', 'عرس', 'مناسبة']),
  ('education', 'تعليم وتدريب', array['course', 'training', 'coach', 'دورة', 'تدريب', 'مدرب'])
) as v(slug, name_ar, words)
where c.slug = v.slug;

-- ─── the journey page: area, offers and the answer ──────────────────────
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
    'area_id', u.area_id,
    'area_en', area.name_en,
    'area_ar', area.name_ar,
    'governorate_id', area.parent_location_id,
    'offers', u.offers_opt_in,
    'intent', u.intent,
    'intent_at', u.intent_at,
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
  left join locations area on area.id = u.area_id
  where u.role is distinct from 'admin';
$$;
revoke all on function public.admin_user_journey() from public, anon, authenticated;
grant execute on function public.admin_user_journey() to service_role;
