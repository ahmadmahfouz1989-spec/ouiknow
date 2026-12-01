-- Opens the nine professional categories (20261201000001). Run it once
-- they've been checked: until then they show as "coming soon".
update public.categories
set status = 'live'
where slug in ('legal', 'engineering', 'medical', 'finance', 'digital', 'translation', 'media', 'events', 'education');
