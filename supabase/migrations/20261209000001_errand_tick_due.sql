-- The order timer (pg_cron job "errand-orders-tick", every 30 s) called the
-- site every time, though most ticks find nothing to do -- about 2,900
-- calls a day, each a handful of logged API requests. This says, inside
-- the database and without logging an API request, whether there's
-- anything for /api/cron/errand-orders to do. It mirrors advanceOrders
-- (src/lib/errand-orders.ts) and sweepStaleCalls (src/lib/calls.ts).

create or replace function public.errand_tick_due()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    exists (
      select 1 from public.errand_orders
      where (status = 'open' and (open_until < now() or wave_until < now() or choose_until < now()))
         or (status = 'reserved' and confirm_until < now())
         -- AUTO_COMPLETE_HOURS.errands
         or (status = 'delivered' and status_changed_at < now() - interval '2 hours')
    )
    or exists (
      -- RING_SECONDS + 15
      select 1 from public.calls
      where status = 'ringing' and created_at < now() - interval '60 seconds'
    );
$$;

revoke all on function public.errand_tick_due() from public, anon, authenticated;
