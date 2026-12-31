import {
  HEART_SHOP_CHARACTER_CATALOG,
  getHeartShopCatalogItem,
} from "@/lib/heartShopCatalog";
import { isHeartShopItemId, type HeartShopItemId } from "@/lib/heartShopItems";

// SQL inserts set created_at once. Replacing artwork or rerunning the same
// migration must not restart the NEW period on a previously sold item.
export const SHOP_NEW_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
const releaseKeys = HEART_SHOP_CHARACTER_CATALOG
  .filter(item => item.requiresListing)
  .map(item => item.id);

export type ShopListing = { item_key: string; created_at: string; price: number };

export function shopListingFilter(now: number) {
  const cutoff = new Date(now - SHOP_NEW_WINDOW_MS).toISOString();
  // Include all seven listings after the badge expires, for readiness checks.
  return `created_at.gte.${cutoff},item_key.in.(${releaseKeys.join(",")})`;
}

export function getShopListingState(rows: readonly ShopListing[], now: number) {
  const available = new Set<HeartShopItemId>();
  const recent = new Set<HeartShopItemId>();
  let nextExpiry = Infinity;
  for (const row of rows) {
    if (!isHeartShopItemId(row.item_key)) continue;
    const item = getHeartShopCatalogItem(row.item_key);
    if (!item || item.price !== row.price) continue;
    available.add(item.id);
    const start = Date.parse(row.created_at);
    const end = start + SHOP_NEW_WINDOW_MS;
    if (start <= now && now < end) {
      recent.add(item.id);
      nextExpiry = Math.min(nextExpiry, end);
    }
  }
  return { available, recent, nextExpiry };
}
