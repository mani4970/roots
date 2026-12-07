-- 187_heart_shop_honeybee_ttochi_2_2.sql
-- Adds Honeybee (허니비) and Ttochi (또치), each for 40 Love Hearts.
-- Reuses the existing purchase, gift, wallet and ON/OFF functions.
-- Only these two catalog rows are upserted; existing ownership is retained.

begin;

insert into public.heart_shop_items (
  item_key,
  category,
  price,
  preview_path,
  sprite_path,
  frame_count,
  placement_zone,
  sort_order,
  active,
  updated_at
)
values
  ('honeybee', 'map', 40, '/images/heart-shop/previews/honeybee.webp', '/images/heart-shop/source-sprites/honeybee.webp', 4, 'sky',    -20, true, now()),
  ('ttochi',   'map', 40, '/images/heart-shop/previews/ttochi.webp',   '/images/heart-shop/source-sprites/ttochi.webp',   6, 'ground', -10, true, now())
on conflict (item_key) do update
set
  category = excluded.category,
  price = excluded.price,
  preview_path = excluded.preview_path,
  sprite_path = excluded.sprite_path,
  frame_count = excluded.frame_count,
  placement_zone = excluded.placement_zone,
  sort_order = excluded.sort_order,
  active = excluded.active,
  updated_at = now();

commit;

-- Expected: two active map items, both 40 hearts, frame counts 4 / 6.
select item_key, category, price, frame_count, placement_zone, sort_order, active
from public.heart_shop_items
where item_key in ('honeybee', 'ttochi')
order by sort_order;
