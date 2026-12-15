-- Store, round 2: options (colors with their own photo, sizes, stock for
-- each), best sellers, and the Store button in the bottom bar (off until
-- an admin switches it on).

-- One row for each color and size a product comes in. A product with no
-- rows here is sold as it is (its own stock); with rows, the customer
-- picks one and the stock is the row's.
create table public.store_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.store_products(id) on delete cascade,
  color_en text check (char_length(color_en) between 1 and 40),
  color_ar text check (char_length(color_ar) between 1 and 40),
  color_hex text check (color_hex ~ '^#[0-9a-fA-F]{6}$'),
  -- The photo shown when this color is picked.
  photo_url text check (char_length(photo_url) <= 500),
  size text check (char_length(size) between 1 and 20),
  -- null: not counted (always available).
  stock int check (stock >= 0),
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  check (color_en is not null or size is not null)
);

create unique index store_variants_option_idx on public.store_variants(product_id, coalesce(color_en, ''), coalesce(size, ''));

alter table public.store_variants enable row level security;
create policy store_variants_read on public.store_variants for select using (
  exists (select 1 from public.store_products p where p.id = product_id and p.status = 'live')
);
grant select on public.store_variants to anon, authenticated;
grant select, insert, update, delete on public.store_variants to service_role;

-- Best sellers: marked by hand, and counted from what's sold.
alter table public.store_products add column best_seller boolean not null default false;
alter table public.store_products add column sold_count int not null default 0 check (sold_count >= 0);
update public.store_products p set sold_count = coalesce((
  select sum(i.quantity) from public.store_order_items i join public.store_orders o on o.id = i.order_id
  where i.product_id = p.id and o.status <> 'cancelled'
), 0);

-- What was picked, kept with the order.
alter table public.store_order_items add column variant_id uuid references public.store_variants(id) on delete set null;
alter table public.store_order_items add column variant_en text check (char_length(variant_en) <= 80);
alter table public.store_order_items add column variant_ar text check (char_length(variant_ar) <= 80);

-- The Store button in the bottom bar: hidden until an admin turns it on.
alter table public.store_settings add column in_nav boolean not null default false;

-- Takes the items out of stock at once, or none of them. A product that
-- comes in options needs one picked (variantId), and the stock is that
-- option's. Returns the items as they're sold.
drop function public.take_store_stock(jsonb);
create function public.take_store_stock(items jsonb)
returns table (product_id uuid, variant_id uuid, name_en text, name_ar text, variant_en text, variant_ar text, photo_url text, unit_price_usd numeric, quantity int)
language plpgsql
security definer
set search_path = public
as $$
declare
  item jsonb;
  p record;
  v record;
  has_v boolean;
  qty int;
begin
  for item in select * from jsonb_array_elements(items) loop
    qty := (item->>'quantity')::int;
    select * into p from public.store_products sp where sp.id = (item->>'productId')::uuid for update;
    if p is null or p.status <> 'live' then
      raise exception 'unavailable:%', item->>'productId' using errcode = 'P0001';
    end if;
    has_v := false;
    if item->>'variantId' is not null then
      select * into v from public.store_variants sv where sv.id = (item->>'variantId')::uuid and sv.product_id = p.id for update;
      has_v := found;
      if not has_v then
        raise exception 'unavailable:%', p.id using errcode = 'P0001';
      end if;
    elsif exists (select 1 from public.store_variants sv where sv.product_id = p.id) then
      raise exception 'needs_option:%', p.id using errcode = 'P0001';
    end if;

    if has_v then
      if v.stock is not null and v.stock < qty then
        raise exception 'out_of_stock:%', p.id using errcode = 'P0001';
      end if;
      if v.stock is not null then
        update public.store_variants set stock = stock - qty where id = v.id;
      end if;
    else
      if p.stock is not null and p.stock < qty then
        raise exception 'out_of_stock:%', p.id using errcode = 'P0001';
      end if;
      if p.stock is not null then
        update public.store_products set stock = stock - qty where id = p.id;
      end if;
    end if;
    update public.store_products set sold_count = sold_count + qty, updated_at = now() where id = p.id;

    product_id := p.id;
    name_en := p.name_en;
    name_ar := p.name_ar;
    photo_url := p.photo_urls[1];
    variant_id := null;
    variant_en := null;
    variant_ar := null;
    if has_v then
      variant_id := v.id;
      variant_en := concat_ws(' · ', v.color_en, v.size);
      variant_ar := concat_ws(' · ', coalesce(v.color_ar, v.color_en), v.size);
      photo_url := coalesce(v.photo_url, photo_url);
    end if;
    unit_price_usd := p.price_usd;
    quantity := qty;
    return next;
  end loop;
end;
$$;

-- A cancelled order's items go back on the shelf (the option's, or the product's).
create or replace function public.return_store_stock(p_order_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update public.store_variants sv
  set stock = sv.stock + i.quantity
  from public.store_order_items i
  where i.order_id = p_order_id and i.variant_id = sv.id and sv.stock is not null;

  -- Summed per product first: the same product can be on several lines (one per option).
  update public.store_products sp
  set stock = case when sp.stock is not null then sp.stock + x.plain else sp.stock end,
      sold_count = greatest(0, sp.sold_count - x.total),
      updated_at = now()
  from (
    select i.product_id, sum(i.quantity)::int as total, coalesce(sum(i.quantity) filter (where i.variant_id is null), 0)::int as plain
    from public.store_order_items i where i.order_id = p_order_id and i.product_id is not null group by i.product_id
  ) x
  where x.product_id = sp.id;
$$;

revoke execute on function public.take_store_stock(jsonb) from public, anon, authenticated;
revoke execute on function public.return_store_stock(uuid) from public, anon, authenticated;
grant execute on function public.take_store_stock(jsonb) to service_role;
grant execute on function public.return_store_stock(uuid) to service_role;
