-- Nine professional categories on the standard form (one provider form and
-- one request form for all, driven by each category's subcategories; see
-- src/lib/validation/standard.ts). They start hidden ('coming_soon'):
-- 20261201000002_standard_categories_live.sql opens them.

insert into public.categories (slug, name_en, name_ar, tagline_en, tagline_ar, icon, status, href, sort_order) values
  ('legal', 'Legal Services', 'خدمات قانونية', 'Lawyers, legal consultations and contracts', 'محامين، استشارات قانونية وعقود', 'scale', 'coming_soon', '/categories/legal/dashboard', 110),
  ('engineering', 'Engineering & Architecture', 'هندسة وعمارة', 'Engineers, architects and design professionals', 'مهندسين، معماريين ومصمّمين', 'compass', 'coming_soon', '/categories/engineering/dashboard', 120),
  ('medical', 'Medical & Healthcare', 'طب وصحة', 'Doctors, specialists and healthcare services', 'أطباء، اختصاصيين وخدمات صحية', 'stethoscope', 'coming_soon', '/categories/medical/dashboard', 130),
  ('finance', 'Business & Finance', 'أعمال ومال', 'Accounting, auditing, tax and business consulting', 'محاسبة، تدقيق، ضرائب واستشارات أعمال', 'chart', 'coming_soon', '/categories/finance/dashboard', 140),
  ('digital', 'Digital & IT Services', 'خدمات رقمية وتكنولوجيا', 'Websites, apps, digital marketing and social media', 'مواقع، تطبيقات، تسويق رقمي وسوشيال ميديا', 'code', 'coming_soon', '/categories/digital/dashboard', 150),
  ('translation', 'Translation & Writing', 'ترجمة وكتابة', 'Translation, content writing and proofreading', 'ترجمة، كتابة محتوى وتدقيق لغوي', 'globe', 'coming_soon', '/categories/translation/dashboard', 160),
  ('media', 'Photography & Media', 'تصوير وإعلام', 'Photography, video, editing and content creation', 'تصوير، فيديو، مونتاج وصناعة محتوى', 'camera', 'coming_soon', '/categories/media/dashboard', 170),
  ('events', 'Events & Entertainment', 'مناسبات وترفيه', 'Event planning, catering, DJs, musicians and venues', 'تنظيم حفلات، كيترينغ، DJ، موسيقيين وصالات', 'party', 'coming_soon', '/categories/events/dashboard', 180),
  ('education', 'Education & Training', 'تعليم وتدريب', 'Professional training, courses and coaching', 'تدريب مهني، دورات وكوتشينغ', 'graduation', 'coming_soon', '/categories/education/dashboard', 190)
on conflict (slug) do nothing;

insert into public.subcategories (category_id, slug, name_en, name_ar, sort_order)
select c.id, v.slug, v.name_en, v.name_ar, v.sort_order
from (values
  ('legal', 'lawyer', 'Lawyer', 'محامي', 10),
  ('legal', 'legal_consultation', 'Legal consultation', 'استشارة قانونية', 20),
  ('legal', 'contracts', 'Contract drafting', 'صياغة عقود', 30),
  ('legal', 'company_registration', 'Company registration', 'تسجيل شركات', 40),
  ('legal', 'family_law', 'Family & personal status', 'أحوال شخصية', 50),
  ('legal', 'real_estate_law', 'Real estate & property', 'عقارات وملكية', 60),
  ('legal', 'immigration', 'Immigration & residency', 'هجرة وإقامات', 70),

  ('engineering', 'civil_engineer', 'Civil engineer', 'مهندس مدني', 10),
  ('engineering', 'architect', 'Architect', 'مهندس معماري', 20),
  ('engineering', 'structural_engineer', 'Structural engineer', 'مهندس إنشائي', 30),
  ('engineering', 'electrical_engineer', 'Electrical engineer', 'مهندس كهرباء', 40),
  ('engineering', 'mechanical_engineer', 'Mechanical engineer', 'مهندس ميكانيك', 50),
  ('engineering', 'surveyor', 'Land surveying', 'مساحة', 60),
  ('engineering', 'landscape', 'Landscape design', 'تنسيق حدائق', 70),
  ('engineering', 'drafting_3d', 'Drafting & 3D design', 'رسم هندسي وتصميم 3D', 80),

  ('medical', 'general_practitioner', 'General practitioner', 'طبيب عام', 10),
  ('medical', 'specialist', 'Specialist doctor', 'طبيب اختصاصي', 20),
  ('medical', 'home_doctor', 'Home doctor visits', 'طبيب عالبيت', 30),
  ('medical', 'dentist', 'Dentist', 'طبيب أسنان', 40),
  ('medical', 'physiotherapy', 'Physiotherapy', 'علاج فيزيائي', 50),
  ('medical', 'psychologist', 'Psychologist', 'معالج نفسي', 60),
  ('medical', 'nutritionist', 'Nutritionist', 'أخصائي تغذية', 70),
  ('medical', 'lab_tests', 'Lab tests at home', 'فحوصات مخبرية عالبيت', 80),

  ('finance', 'accounting', 'Accounting', 'محاسبة', 10),
  ('finance', 'auditing', 'Auditing', 'تدقيق حسابات', 20),
  ('finance', 'tax', 'Tax & VAT', 'ضرائب وTVA', 30),
  ('finance', 'bookkeeping', 'Bookkeeping', 'مسك دفاتر', 40),
  ('finance', 'financial_consulting', 'Financial consulting', 'استشارات مالية', 50),
  ('finance', 'business_consulting', 'Business consulting', 'استشارات أعمال', 60),
  ('finance', 'feasibility', 'Feasibility studies', 'دراسات جدوى', 70),

  ('digital', 'web_development', 'Website development', 'تطوير مواقع', 10),
  ('digital', 'app_development', 'App development', 'تطوير تطبيقات', 20),
  ('digital', 'software', 'Programming & software', 'برمجة', 30),
  ('digital', 'digital_marketing', 'Digital marketing', 'تسويق رقمي', 40),
  ('digital', 'social_media', 'Social media management', 'إدارة سوشيال ميديا', 50),
  ('digital', 'graphic_design', 'Graphic design', 'تصميم غرافيك', 60),
  ('digital', 'seo', 'SEO', 'SEO وتحسين محركات البحث', 70),
  ('digital', 'it_support', 'IT support & networks', 'دعم تقني وشبكات', 80),

  ('translation', 'translation', 'Translation', 'ترجمة', 10),
  ('translation', 'certified_translation', 'Certified (sworn) translation', 'ترجمة محلّفة', 20),
  ('translation', 'interpretation', 'Interpretation', 'ترجمة فورية', 30),
  ('translation', 'content_writing', 'Content writing', 'كتابة محتوى', 40),
  ('translation', 'copywriting', 'Copywriting', 'كتابة إعلانية', 50),
  ('translation', 'proofreading', 'Proofreading', 'تدقيق لغوي', 60),

  ('media', 'photography', 'Photography', 'تصوير فوتوغرافي', 10),
  ('media', 'videography', 'Videography', 'تصوير فيديو', 20),
  ('media', 'video_editing', 'Video editing', 'مونتاج', 30),
  ('media', 'content_creation', 'Content creation', 'صناعة محتوى', 40),
  ('media', 'product_photography', 'Product photography', 'تصوير منتجات', 50),
  ('media', 'drone', 'Drone filming', 'تصوير درون', 60),
  ('media', 'voice_over', 'Voice-over', 'تعليق صوتي', 70),

  ('events', 'photo_video', 'Photography & videography', 'تصوير فوتو وفيديو', 10),
  ('events', 'catering', 'Event catering', 'كيترينغ للمناسبات', 20),
  ('events', 'dj', 'DJs', 'DJ', 30),
  ('events', 'singers', 'Singers & musicians', 'مطربين وموسيقيين', 40),
  ('events', 'instrumentalists', 'Instrumentalists', 'عازفين', 50),
  ('events', 'flowers', 'Flower arrangements', 'تنسيق زهور', 60),
  ('events', 'zaffe', 'Wedding zaffe', 'زفّة', 70),
  ('events', 'event_planning', 'Full event planning', 'تنظيم حفلات كامل', 80),
  ('events', 'venues', 'Event venues', 'صالات وأماكن للمناسبات', 90),
  ('events', 'entertainment', 'Entertainment services', 'خدمات ترفيه', 100),

  ('education', 'professional_training', 'Professional training', 'تدريب مهني', 10),
  ('education', 'courses', 'Courses & workshops', 'دورات وورش عمل', 20),
  ('education', 'language_courses', 'Language courses', 'دورات لغات', 30),
  ('education', 'computer_courses', 'Computer courses', 'دورات كمبيوتر', 40),
  ('education', 'music_lessons', 'Music lessons', 'دروس موسيقى', 50),
  ('education', 'arts_crafts', 'Arts & crafts', 'فنون وأشغال يدوية', 60),
  ('education', 'coaching', 'Coaching & mentoring', 'كوتشينغ وإرشاد', 70),
  ('education', 'exam_prep', 'Exam preparation', 'تحضير امتحانات', 80)
) as v(category_slug, slug, name_en, name_ar, sort_order)
join public.categories c on c.slug = v.category_slug
on conflict (category_id, slug) do nothing;

-- An organization (institution, center, office) goes by its own name too,
-- like a team or company.
create or replace function public.is_business_profile(attributes jsonb)
returns boolean
language sql
immutable
as $$
  select coalesce(attributes->>'providerType', '') in ('team', 'company', 'salon', 'garage', 'organization');
$$;
