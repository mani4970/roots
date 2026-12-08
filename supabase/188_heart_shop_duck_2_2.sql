-- 188_heart_shop_duck_2_2.sql
-- Adds Donald Duck (도날드덕) for 40 Love Hearts.
-- Uses the existing purchase, gift, wallet and ON/OFF functions.
-- Only this catalog row is upserted; existing ownership is retained.

begin;

insert into public.heart_shop_items (
  item_key, category, price, preview_path, sprite_path, frame_count,
  placement_zone, sort_order, active, updated_at
)
values
  ('duck', 'map', 40, '/images/heart-shop/previews/duck.webp', '/images/heart-shop/source-sprites/duck.webp', 8, 'ground', -40, true, now())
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

-- Expected: one active map item, 40 hearts, 8 source frames.
select item_key, category, price, frame_count, placement_zone, sort_order, active
from public.heart_shop_items
where item_key = 'duck';
