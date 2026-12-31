-- 203_heart_shop_decorations_rootsmax.sql
-- Source: roots_safe_current_20261231_0715(1).zip, following slot migration 190.
-- Adds three shared decorations and two RootsMax colors per avatar.
-- A decoration can coexist with a pet, and a headset can coexist with a hat.
-- Only the catalog slot CHECK and the seven new catalog entries are in scope.
-- Run as one transaction. A busy table, unknown CHECK or conflicting item aborts it.
-- An identical rerun leaves existing rows and their timestamps unchanged.

begin;
set local lock_timeout = '2s';
set local statement_timeout = '15s';
lock table public.heart_shop_items in access exclusive mode nowait;

do $rootsmax$
declare
  previous_definition constant text := $previous$CHECK (((character_slot IS NULL) OR (character_slot = ANY (ARRAY['background'::text, 'bottom'::text, 'shoes'::text, 'top'::text, 'bag'::text, 'eyewear'::text, 'hair'::text, 'hair_accessory'::text, 'muffler'::text, 'headwear'::text, 'pet'::text, 'necklace'::text, 'decoration'::text]))))$previous$;
  next_definition constant text := $next$CHECK (((character_slot IS NULL) OR (character_slot = ANY (ARRAY['background'::text, 'bottom'::text, 'shoes'::text, 'top'::text, 'bag'::text, 'eyewear'::text, 'hair'::text, 'hair_accessory'::text, 'muffler'::text, 'headwear'::text, 'pet'::text, 'necklace'::text, 'decoration'::text, 'headset'::text]))))$next$;
  definition text;
  wanted record;
  checked_count integer := 0;
  inserted_count integer := 0;
begin
  -- Accept the validated rule from 190 or this migration's own result only.
  select pg_get_constraintdef(c.oid)
    into definition
  from pg_constraint c
  where c.conrelid = 'public.heart_shop_items'::regclass
    and c.conname = 'heart_shop_items_character_slot_check'
    and c.contype = 'c' and c.convalidated;

  if definition = previous_definition then
    alter table public.heart_shop_items
      drop constraint heart_shop_items_character_slot_check,
      add constraint heart_shop_items_character_slot_check check (
        character_slot is null or character_slot in (
          'background', 'bottom', 'shoes', 'top', 'bag', 'eyewear',
          'hair', 'hair_accessory', 'muffler', 'headwear', 'pet',
          'necklace', 'decoration', 'headset'
        )
      );
  elsif definition is distinct from next_definition then
    raise exception 'Love Shop 203: missing, unvalidated or unexpected slot CHECK. Compare with migration 190.';
  end if;

  if not exists (
    select 1 from pg_constraint c
    where c.conrelid = 'public.heart_shop_items'::regclass
      and c.conname = 'heart_shop_items_character_slot_check'
      and c.contype = 'c' and c.convalidated
      and pg_get_constraintdef(c.oid) = next_definition
  ) then
    raise exception 'Love Shop 203: slot CHECK verification failed.';
  end if;

  for wanted in
    select * from (values
      ('shared_decoration_01', 'shared',     'decoration', 100, '/images/heart-shop/character/shared/guitar.webp',                      881),
      ('shared_decoration_02', 'shared',     'decoration', 200, '/images/heart-shop/character/shared/piano-brown.webp',                 882),
      ('shared_decoration_03', 'shared',     'decoration', 150, '/images/heart-shop/character/shared/devotion-desk.webp',               883),
      ('rootsman_headset_01',  'rootsman',   'headset',    100, '/images/heart-shop/character/rootsman/rootsman-rootsmax-silver.webp', 1976),
      ('rootsman_headset_02',  'rootsman',   'headset',    100, '/images/heart-shop/character/rootsman/rootsman-rootsmax-midnight.webp', 1977),
      ('rootswoman_headset_01','rootswoman', 'headset',    100, '/images/heart-shop/character/rootswoman/rootswoman-rootsmax-silver.webp', 2976),
      ('rootswoman_headset_02','rootswoman', 'headset',    100, '/images/heart-shop/character/rootswoman/rootswoman-rootsmax-midnight.webp', 2977)
    ) as v(item_key, avatar_type, character_slot, price, preview_path, sort_order)
  loop
    insert into public.heart_shop_items (
      item_key, category, price, preview_path, sprite_path, frame_count,
      placement_zone, sort_order, active, avatar_type, character_slot
    ) values (
      wanted.item_key, 'character', wanted.price, wanted.preview_path, null, 1,
      'ground', wanted.sort_order, true, wanted.avatar_type, wanted.character_slot
    ) on conflict (item_key) do nothing;
    if found then
      inserted_count := inserted_count + 1;
    end if;

    -- Never reactivate or reprice an existing item, even if its key matches.
    if not exists (
      select 1 from public.heart_shop_items item
      where item.item_key = wanted.item_key
        and item.category = 'character' and item.active
        and item.price = wanted.price
        and item.avatar_type = wanted.avatar_type
        and item.character_slot = wanted.character_slot
        and item.preview_path = wanted.preview_path
        and item.sprite_path is null and item.frame_count = 1
        and item.placement_zone = 'ground' and item.sort_order = wanted.sort_order
    ) then
      raise exception 'Love Shop 203: missing or conflicting catalog item %. Rolling back.', wanted.item_key;
    end if;
    checked_count := checked_count + 1;
  end loop;

  if checked_count <> 7 then
    raise exception 'Love Shop 203: expected 7 entries, verified %.', checked_count;
  end if;
  raise notice 'Love Shop 203: % verified, % inserted.', checked_count, inserted_count;
end;
$rootsmax$;

commit;

-- Expected: seven active character items, ordered by the matching app catalog.
select item_key, price, avatar_type, character_slot, active, sort_order, preview_path
from public.heart_shop_items
where item_key in (
  'shared_decoration_01', 'shared_decoration_02', 'shared_decoration_03',
  'rootsman_headset_01', 'rootsman_headset_02',
  'rootswoman_headset_01', 'rootswoman_headset_02'
)
order by sort_order, item_key;
