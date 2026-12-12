-- 190_advent_tree_decoration_slot_2_2.sql
-- Source: roots_safe_current_20261211_1939.zip.
-- Give the earned Advent tree its own exclusive decoration slot so one pet
-- can remain equipped beside it. Apply with the matching client patch.
-- Keep the existing tree key, event-only status, price and ownership records.
-- Snowman, sheep, other items, claim/toggle RPCs, wallets and rewards are unchanged.
-- Run the whole file. A matching rerun changes neither the CHECK nor timestamps.

begin;
set local lock_timeout = '2s';
set local statement_timeout = '15s';
lock table public.heart_shop_items in access exclusive mode nowait;

do $tree_decoration$
declare
  definition text;
  validated boolean;
  previous_definition constant text := $previous$CHECK (((character_slot IS NULL) OR (character_slot = ANY (ARRAY['background'::text, 'bottom'::text, 'shoes'::text, 'top'::text, 'bag'::text, 'eyewear'::text, 'hair'::text, 'hair_accessory'::text, 'muffler'::text, 'headwear'::text, 'pet'::text, 'necklace'::text]))))$previous$;
  next_definition constant text := $next$CHECK (((character_slot IS NULL) OR (character_slot = ANY (ARRAY['background'::text, 'bottom'::text, 'shoes'::text, 'top'::text, 'bag'::text, 'eyewear'::text, 'hair'::text, 'hair_accessory'::text, 'muffler'::text, 'headwear'::text, 'pet'::text, 'necklace'::text, 'decoration'::text]))))$next$;
  before_item public.heart_shop_items%rowtype;
  after_item public.heart_shop_items%rowtype;
  affected_count integer;
begin
  -- Accept only the known validated rule, or this migration's exact result.
  -- An unexpected newer rule is never replaced with an older slot list.
  select pg_get_constraintdef(c.oid), c.convalidated
    into definition, validated
  from pg_constraint c
  where c.conrelid = 'public.heart_shop_items'::regclass
    and c.conname = 'heart_shop_items_character_slot_check'
    and c.contype = 'c';
  if not found or validated is not true then
    raise exception 'Advent tree: expected validated character-slot CHECK is missing. Nothing changed.';
  end if;
  if regexp_replace(definition, '[[:space:]()]', '', 'g') <>
       regexp_replace(previous_definition, '[[:space:]()]', '', 'g')
     and regexp_replace(definition, '[[:space:]()]', '', 'g') <>
       regexp_replace(next_definition, '[[:space:]()]', '', 'g') then
    raise exception 'Advent tree: unexpected character-slot CHECK. Stop and compare the schema; nothing changed.';
  end if;

  select item.* into before_item
  from public.heart_shop_items item
  where item.item_key = 'advent_2026_tree';
  if not found then
    raise exception 'Advent tree: existing reward catalog row is missing. Nothing changed.';
  end if;
  if before_item.category is distinct from 'character'
     or before_item.avatar_type is distinct from 'shared'
     or before_item.price is distinct from 0
     or before_item.active is distinct from false
     or before_item.character_slot is null
     or before_item.character_slot not in ('pet', 'decoration') then
    raise exception 'Advent tree: catalog metadata differs from the event reward. Nothing changed.';
  end if;

  if regexp_replace(definition, '[[:space:]()]', '', 'g') =
     regexp_replace(previous_definition, '[[:space:]()]', '', 'g') then
    alter table public.heart_shop_items
      drop constraint heart_shop_items_character_slot_check,
      add constraint heart_shop_items_character_slot_check check (
        character_slot is null or character_slot in (
          'background', 'bottom', 'shoes', 'top', 'bag', 'eyewear',
          'hair', 'hair_accessory', 'muffler', 'headwear', 'pet',
          'necklace', 'decoration'
        )
      );
  end if;

  update public.heart_shop_items item
  set character_slot = 'decoration', updated_at = now()
  where item.item_key = 'advent_2026_tree'
    and item.character_slot = 'pet';
  get diagnostics affected_count = row_count;
  if affected_count <> (case when before_item.character_slot = 'pet' then 1 else 0 end) then
    raise exception 'Advent tree: unexpected catalog update count. All changes rolled back.';
  end if;

  select item.* into after_item
  from public.heart_shop_items item
  where item.item_key = 'advent_2026_tree';
  if not found
     or after_item.character_slot is distinct from 'decoration'
     or (to_jsonb(after_item) - 'character_slot' - 'updated_at') is distinct from
        (to_jsonb(before_item) - 'character_slot' - 'updated_at')
     or (affected_count = 0 and after_item.updated_at is distinct from before_item.updated_at) then
    raise exception 'Advent tree: catalog postcondition failed. All changes rolled back.';
  end if;

  raise notice 'Advent tree decoration slot ready. Catalog rows changed: %; ownership and claims unchanged.', affected_count;
end;
$tree_decoration$;

commit;

-- Expected: exactly one existing tree row; both readiness columns are true.
select item.item_key, item.character_slot, item.avatar_type, item.price, item.active,
       (item.category = 'character' and item.avatar_type = 'shared'
        and item.character_slot = 'decoration' and item.price = 0
        and item.active = false) as tree_decoration_ready,
       exists (
         select 1
         from pg_constraint c
         where c.conrelid = 'public.heart_shop_items'::regclass
           and c.conname = 'heart_shop_items_character_slot_check'
           and c.contype = 'c' and c.convalidated
           and pg_get_constraintdef(c.oid) like '%''necklace''%'
           and pg_get_constraintdef(c.oid) like '%''decoration''%'
       ) as character_slot_check_ready
from public.heart_shop_items item
where item.item_key = 'advent_2026_tree';
