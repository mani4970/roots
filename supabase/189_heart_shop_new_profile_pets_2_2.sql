-- 189_heart_shop_new_profile_pets_2_2.sql
-- Adds five shared character-side pets to the Love Shop.
-- Approved names and prices:
-- - shared_pet_10: 곰도리 (Gomdori), 150 Love Hearts
-- - shared_pet_11: 토토 (Toto), 100 Love Hearts
-- - shared_pet_12: 코코 (Coco), 150 Love Hearts
-- - shared_pet_13: 레오 (Leo), 150 Love Hearts
-- - shared_pet_14: 롱이 (Longi), 150 Love Hearts
-- Catalog rows only. Existing pets, ownership, wallets, purchases, functions,
-- grants, RLS, Bible Reflection, progress and rewards remain unchanged.
-- Deploy the matching application and WebP assets before running this file.

begin;

-- Do not repurpose a key already assigned to another item type.
do $$
begin
  if exists (
    select 1
    from public.heart_shop_items item
    where item.item_key in (
      'shared_pet_10', 'shared_pet_11', 'shared_pet_12',
      'shared_pet_13', 'shared_pet_14'
    )
      and (
        item.category is distinct from 'character'
        or item.avatar_type is distinct from 'shared'
        or item.character_slot is distinct from 'pet'
      )
  ) then
    raise exception 'A new profile pet key is already used by another item type';
  end if;
end
$$;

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
  avatar_type,
  character_slot,
  updated_at
)
values
  ('shared_pet_10', 'character', 150, '/images/heart-shop/character/shared/pets/pet-10.webp', null, 1, 'ground', 793, true, 'shared', 'pet', now()),
  ('shared_pet_11', 'character', 100, '/images/heart-shop/character/shared/pets/pet-11.webp', null, 1, 'ground', 794, true, 'shared', 'pet', now()),
  ('shared_pet_12', 'character', 150, '/images/heart-shop/character/shared/pets/pet-12.webp', null, 1, 'ground', 795, true, 'shared', 'pet', now()),
  ('shared_pet_13', 'character', 150, '/images/heart-shop/character/shared/pets/pet-13.webp', null, 1, 'ground', 796, true, 'shared', 'pet', now()),
  ('shared_pet_14', 'character', 150, '/images/heart-shop/character/shared/pets/pet-14.webp', null, 1, 'ground', 797, true, 'shared', 'pet', now())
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
  avatar_type = excluded.avatar_type,
  character_slot = excluded.character_slot,
  updated_at = now();

-- Fail the transaction if any of the five catalog rows differs from approval.
do $$
begin
  if exists (
    select 1
    from (
      values
        ('shared_pet_10'::text, 150, 793, '/images/heart-shop/character/shared/pets/pet-10.webp'::text),
        ('shared_pet_11', 100, 794, '/images/heart-shop/character/shared/pets/pet-11.webp'),
        ('shared_pet_12', 150, 795, '/images/heart-shop/character/shared/pets/pet-12.webp'),
        ('shared_pet_13', 150, 796, '/images/heart-shop/character/shared/pets/pet-13.webp'),
        ('shared_pet_14', 150, 797, '/images/heart-shop/character/shared/pets/pet-14.webp')
    ) as expected(item_key, price, sort_order, preview_path)
    left join public.heart_shop_items item on item.item_key = expected.item_key
    where item.item_key is null
       or item.category is distinct from 'character'
       or item.price is distinct from expected.price
       or item.preview_path is distinct from expected.preview_path
       or item.sprite_path is not null
       or item.frame_count is distinct from 1
       or item.placement_zone is distinct from 'ground'
       or item.sort_order is distinct from expected.sort_order
       or item.active is distinct from true
       or item.avatar_type is distinct from 'shared'
       or item.character_slot is distinct from 'pet'
  ) then
    raise exception 'New profile pet catalog postcondition failed';
  end if;
end
$$;

commit;

-- Expected: exactly five active shared pets; Toto is 100, the others are 150.
select item_key, price, preview_path, sort_order, active, avatar_type, character_slot
from public.heart_shop_items
where item_key in (
  'shared_pet_10', 'shared_pet_11', 'shared_pet_12',
  'shared_pet_13', 'shared_pet_14'
)
order by sort_order, item_key;
