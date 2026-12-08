-- Shopping & Errands from several shops: up to 4 more places to pick up
-- from, in order, after the first pickup and before the drop-off. Each is
-- { lat, lng, address, name, instructions, contactName, contactPhone,
-- detail } (any may be null; a typed-in place has no lat/lng). Dispatch
-- still runs from the first pickup.

alter table public.errand_orders
  add column if not exists extra_pickups jsonb not null default '[]'::jsonb;

alter table public.errand_orders
  drop constraint if exists errand_orders_extra_pickups_check;
alter table public.errand_orders
  add constraint errand_orders_extra_pickups_check
  check (jsonb_typeof(extra_pickups) = 'array' and jsonb_array_length(extra_pickups) <= 4);
