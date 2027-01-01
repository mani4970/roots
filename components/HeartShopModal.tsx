"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, CheckCircle2, Loader2, LockKeyhole, PackageOpen, RotateCcw, X } from "lucide-react";
import HeartShopFriendSprite from "@/components/HeartShopFriendSprite";
import HeartShopMapPreview from "@/components/HeartShopMapPreview";
import HeartShopGiftDialog from "@/components/HeartShopGiftDialog";
import HeartShopItemArt from "@/components/HeartShopItemArt";
import { getGiftText } from "@/lib/heartShopGifts";
import giftStyles from "./HeartShopGift.module.css";
import styles from "./HeartShopModal.module.css";
import { isDesktopLayout } from "@/lib/desktopLayout";
import HeartShopToggleSwitch from "@/components/HeartShopToggleSwitch";
import ProfileCharacterPreview from "@/components/ProfileCharacterPreview";
import { isLang, type Lang } from "@/lib/i18n";
import { getRootsAvatarLabel, type RootsAvatarType } from "@/lib/avatar";
import { createClient } from "@/lib/supabase";
import {
  applyFreeHeartShopItem,
  loadOwnedHeartShopItems,
  purchaseHeartShopItem,
  setHeartShopItemEnabled,
  type OwnedHeartShopItem,
} from "@/lib/heartShop";
import {
  HEART_SHOP_CHARACTER_CATALOG,
  HEART_SHOP_MAP_CATALOG,
  characterEquipSlot,
  getEquippedCharacterItems,
  getHeartShopCatalogItem,
  getProfileCharacterLayersForItemIds,
  isHeartShopCharacterCatalogItem,
  isHeartShopMapCatalogItem,
  type HeartShopCatalogItem,
  type HeartShopCharacterCatalogItem,
} from "@/lib/heartShopCatalog";
import { getShopListingState, shopListingFilter, type ShopListing } from "@/lib/heartShopListings";
import type { ProfileCharacterLayer } from "@/lib/profileCharacter";
import {
  type HeartShopCharacterSlot,
  type HeartShopCharacterItemId,
  type HeartShopItemId,
  isHeartShopCharacterItemId,
  isHeartShopItemId,
  isHeartShopMapItemId,
  isHeartShopPeaceArkStaticItemId,
  isHeartShopRootsWomanDressItemId,
  isHeartShopBibleItemId,
  type HeartShopMapItemId,
} from "@/lib/heartShopItems";
import {
  formatHeartShopText,
  getHeartShopText,
  type HeartShopTab,
} from "@/lib/heartShopText";
import {
  getProfileCharacterItemText,
  getProfileCharacterText,
  type ProfileCharacterCategory,
} from "@/lib/profileCharacterText";
import { getVisibleRewardMapCycles } from "@/lib/rewardMaps";
import { getGalileeJourneyCopy } from "@/lib/galileeJourneyText";
import { useAndroidBackHandler } from "@/lib/androidBackNavigation";

type HeartShopModalProps = {
  show: boolean;
  lang: Lang | string;
  heartBalance: number | null;
  giftItemKey?: string | null;
  avatarType: RootsAvatarType;
  totalDays?: number;
  peaceArkStageNumber?: number | null;
  onHeartBalanceChange?: (balance: number) => void;
  onOwnedItemsChange?: (items: OwnedHeartShopItem[]) => void;
  onClose: () => void;
};

type HeartShopHistoryKind = "shop" | "preview" | "purchase" | "complete" | "gift";
type HeartShopMapSection = "garden" | "peaceArk" | "nehemiahWall" | "galilee";
type HeartShopOwnedSection = "map" | "character";
type HeartShopOwnedCharacterCategory =
  | "tops"
  | "bottoms"
  | "dresses"
  | "shoes"
  | "hair"
  | "accessories"
  | "backgrounds"
  | "pets"
  | "decorations";

function isOwnedCharacterItemInCategory(
  item: HeartShopCharacterCatalogItem,
  category: HeartShopOwnedCharacterCategory,
) {
  const isDress = isHeartShopRootsWomanDressItemId(item.id);
  if (category === "tops") return item.slot === "top" && !isDress;
  if (category === "bottoms") return item.slot === "bottom";
  if (category === "dresses") return isDress;
  if (category === "shoes") return item.slot === "shoes";
  if (category === "backgrounds") return item.slot === "background";
  if (category === "pets") return item.slot === "pet";
  if (category === "decorations") return item.slot === "decoration";
  if (category === "hair") return item.slot === "hair";
  return item.slot === "headset" || item.slot === "headwear"
    || item.slot === "eyewear"
    || item.slot === "hair_accessory"
    || item.slot === "muffler"
    || item.slot === "necklace"
    || item.slot === "bag";
}

function getOwnedCharacterCategory(item: HeartShopCharacterCatalogItem): HeartShopOwnedCharacterCategory {
  const categories: HeartShopOwnedCharacterCategory[] = [
    "tops", "bottoms", "dresses", "shoes", "hair", "backgrounds", "pets", "decorations", "accessories",
  ];
  return categories.find(category => isOwnedCharacterItemInCategory(item, category)) ?? "tops";
}

const MAP_OPTIONS: readonly {
  id: HeartShopMapSection;
  unlockDay: number;
}[] = [
  { id: "garden", unlockDay: 1 },
  { id: "peaceArk", unlockDay: 101 },
  { id: "nehemiahWall", unlockDay: 201 },
  { id: "galilee", unlockDay: 301 },
] as const;

function getDefaultMapSection(totalDays: number): HeartShopMapSection {
  if (totalDays >= 301) return "galilee";
  if (totalDays >= 201) return "nehemiahWall";
  if (totalDays >= 101) return "peaceArk";
  return "garden";
}

function haveSameItemIds(
  first: readonly HeartShopCharacterItemId[],
  second: readonly HeartShopCharacterItemId[],
) {
  if (first.length !== second.length) return false;
  const secondIds = new Set(second);
  return first.every(itemId => secondIds.has(itemId));
}

type OutfitPreview = Partial<Record<HeartShopCharacterSlot, HeartShopCharacterItemId | null>>;

function withoutPreview(current: OutfitPreview, slot: HeartShopCharacterSlot) {
  const key = characterEquipSlot(slot);
  if (!(key in current)) return current;
  const next = { ...current };
  delete next[key];
  return next;
}

function characterPreviewLayers(
  current: readonly ProfileCharacterLayer[],
  selection: OutfitPreview,
  avatar: RootsAvatarType,
) {
  const ids = Object.values(selection).filter((id): id is HeartShopCharacterItemId => Boolean(id));
  const preview = getProfileCharacterLayersForItemIds(ids, avatar);
  const replaced = new Set(preview.map(layer => characterEquipSlot(layer.slot)));
  if (selection.hair === null) replaced.add("hair");
  return [...current.filter(layer => !replaced.has(characterEquipSlot(layer.slot))), ...preview];
}

const CHARACTER_CATEGORY_SLOT: Partial<Record<ProfileCharacterCategory, HeartShopCharacterSlot>> = {
  backgrounds: "background",
  pets: "pet",
  decorations: "decoration",
  tops: "top",
  bottoms: "bottom",
  shoes: "shoes",
  eyewear: "eyewear",
  headwear: "headwear",
  bags: "bag",
  hair: "hair",
};

function isCharacterItemInCategory(
  item: HeartShopCharacterCatalogItem,
  category: ProfileCharacterCategory,
) {
  if (category === "all") return true;
  const isDress = isHeartShopRootsWomanDressItemId(item.id);
  if (category === "tops") return item.slot === "top" && !isDress;
  if (category === "dresses") return isDress;
  if (category === "accessories") {
    return item.slot === "headset" || item.slot === "hair_accessory" || item.slot === "muffler"
      || item.slot === "necklace" || isHeartShopBibleItemId(item.id);
  }
  if (category === "bags" && isHeartShopBibleItemId(item.id)) return false;
  const slot = CHARACTER_CATEGORY_SLOT[category];
  return Boolean(slot && item.slot === slot);
}

function getLargeSpriteWidth(itemId: HeartShopMapItemId) {
  if (itemId === "hindungi") return 112;
  if (itemId === "kkumdeuli") return 150;
  if (itemId === "bamtoli" || itemId === "mongsili") return 96;
  if (itemId === "nabi" || itemId === "kkangchongi") return 96;
  if (itemId === "salgeumi") return 130;
  if (itemId === "ark_supplies") return 148;
  if (itemId === "ark_workbench") return 185;
  if (itemId === "ark_lantern") return 72;
  return 145;
}

export default function HeartShopModal({
  show,
  lang,
  heartBalance,
  giftItemKey = null,
  avatarType,
  totalDays = 0,
  peaceArkStageNumber = null,
  onHeartBalanceChange,
  onOwnedItemsChange,
  onClose,
}: HeartShopModalProps) {
  const text = useMemo(() => getHeartShopText(lang), [lang]);
  const mapLabels: Record<HeartShopMapSection, string> = {
    garden: text.gardenMapLabel,
    peaceArk: text.peaceArkMapLabel,
    nehemiahWall: text.nehemiahMapLabel,
    galilee: getGalileeJourneyCopy(isLang(lang) ? lang : "ko").keyword,
  };
  const giftText = getGiftText(lang);
  const profileText = useMemo(() => getProfileCharacterText(lang), [lang]);
  const [activeTab, setActiveTab] = useState<HeartShopTab>("character");
  const [activeMapSection, setActiveMapSection] = useState<HeartShopMapSection>(() => getDefaultMapSection(totalDays));
  const [activeCharacterCategory, setActiveCharacterCategory] = useState<ProfileCharacterCategory>("all");
  const [activeOwnedSection, setActiveOwnedSection] = useState<HeartShopOwnedSection>("character");
  const [activeOwnedCharacterCategory, setActiveOwnedCharacterCategory] = useState<HeartShopOwnedCharacterCategory>("tops");
  const [mapScenePreviewItemId, setMapScenePreviewItemId] = useState<HeartShopMapItemId | null>(null);
  const [characterShopPreviewItemIds, setCharacterShopPreviewItemIds] = useState<OutfitPreview>({});
  const [ownedCharacterPreviewItemIds, setOwnedCharacterPreviewItemIds] = useState<OutfitPreview>({});
  const [ownedCharacterSnapshotItemIds, setOwnedCharacterSnapshotItemIds] = useState<HeartShopCharacterItemId[] | null>(null);
  const [listings, setListings] = useState(() => getShopListingState([], Date.now()));
  const [notice, setNotice] = useState("");
  const [localBalance, setLocalBalance] = useState(heartBalance);
  const [ownedItems, setOwnedItems] = useState<OwnedHeartShopItem[]>([]);
  const ownedItemsRef = useRef(ownedItems);
  // An older read must never overwrite a later refresh or a confirmed Advent toggle.
  const inventoryRevision = useRef(0);
  const [ownedReload, setOwnedReload] = useState(0);
  const [loadingOwned, setLoadingOwned] = useState(false);
  const [ownedItemsLoaded, setOwnedItemsLoaded] = useState(false);
  const [ownedItemsLoadFailed, setOwnedItemsLoadFailed] = useState(false);
  const [previewItemId, setPreviewItemId] = useState<HeartShopItemId | null>(null);
  const [selectedItemId, setSelectedItemId] = useState<HeartShopItemId | null>(null);
  const [completedItemId, setCompletedItemId] = useState<HeartShopItemId | null>(null);
  const [giftItemId, setGiftItemId] = useState<HeartShopItemId | null>(null);
  const sendingGift = useRef(false);
  const [ownedTargetId, setOwnedTargetId] = useState<HeartShopItemId | null>(null);
  const ownedTargetRow = useRef<HTMLDivElement>(null);
  const ownedCategoryTab = useRef<HTMLButtonElement>(null);
  const [purchaseError, setPurchaseError] = useState("");
  const [purchasing, setPurchasing] = useState(false);
  const [applyingFreeItemId, setApplyingFreeItemId] = useState<HeartShopCharacterItemId | null>(null);
  const [togglingItemId, setTogglingItemId] = useState<HeartShopItemId | null>(null);
  const adventToggleRef = useRef<symbol | null>(null);
  const [restoringCharacterState, setRestoringCharacterState] = useState(false);
  const [restoringDefaultHair, setRestoringDefaultHair] = useState(false);
  const restoringDefaultHairRef = useRef(false);
  // Remember only the hair removed by "Default Hair" in this mounted shop.
  // No history means no restore action, regardless of the number of purchases.
  const [previousHairItemId, setPreviousHairItemId] = useState<HeartShopItemId | null>(null);
  const historyStackRef = useRef<HeartShopHistoryKind[]>([]);
  const tabHistoryRef = useRef<HeartShopTab[]>([]);
  const mapPreviewRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  const purchasingRef = useRef(false);
  const backdropPress = useRef<HTMLElement | null>(null);

  useAndroidBackHandler(() => {
    if (!show) return false;
    if (sendingGift.current || purchasing || applyingFreeItemId || togglingItemId || restoringCharacterState || restoringDefaultHairRef.current) {
      return true;
    }
    const historyStack = historyStackRef.current;
    const activeHistoryLayer = historyStack[historyStack.length - 1] ?? null;
    if (activeHistoryLayer && activeHistoryLayer !== "shop") {
      closeTopLayer();
      return true;
    }
    const previousTab = tabHistoryRef.current.pop();
    if (previousTab) {
      setActiveTab(previousTab);
      return true;
    }
    closeTopLayer();
    return true;
  });

  const ownedById = useMemo(
    () => new Map(ownedItems.map(item => [item.itemId, item])),
    [ownedItems],
  );
  const enabledItemIds = useMemo(
    () => ownedItems.filter(item => item.isEnabled).map(item => item.itemId),
    [ownedItems],
  );
  const enabledMapItemIds = useMemo(
    () => enabledItemIds.filter(isHeartShopMapItemId),
    [enabledItemIds],
  );
  const displayedMapItemIds = useMemo(() => {
    if (!mapScenePreviewItemId || enabledMapItemIds.includes(mapScenePreviewItemId)) {
      return enabledMapItemIds;
    }
    return [...enabledMapItemIds, mapScenePreviewItemId];
  }, [enabledMapItemIds, mapScenePreviewItemId]);
  const normalizedTotalDays = Math.max(0, Math.floor(totalDays || 0));
  const visibleMapCycles = useMemo(
    () => getVisibleRewardMapCycles(normalizedTotalDays),
    [normalizedTotalDays],
  );
  const unlockedMapSections = useMemo(
    () => new Set(visibleMapCycles.map(cycle => cycle.kind)),
    [visibleMapCycles],
  );
  const activeMapCycle = visibleMapCycles.find(cycle => cycle.kind === activeMapSection) ?? null;
  const currentLayers = useMemo(
    () => getProfileCharacterLayersForItemIds(enabledItemIds, avatarType),
    [avatarType, enabledItemIds],
  );
  const characterShopDisplayedLayers = useMemo(
    () => characterPreviewLayers(currentLayers, characterShopPreviewItemIds, avatarType),
    [avatarType, characterShopPreviewItemIds, currentLayers],
  );
  const ownedCharacterDisplayedLayers = useMemo(
    () => characterPreviewLayers(currentLayers, ownedCharacterPreviewItemIds, avatarType),
    [avatarType, currentLayers, ownedCharacterPreviewItemIds],
  );
  const defaultHairApplied = ownedItemsLoaded && !loadingOwned && !ownedItemsLoadFailed
    && !currentLayers.some(layer => layer.slot === "hair");
  const defaultHairActionBusy = !ownedItemsLoaded || loadingOwned || restoringDefaultHair || purchasing
    || Boolean(applyingFreeItemId) || Boolean(togglingItemId) || restoringCharacterState;
  const previousHair = ownedItems.find(
    item => item.itemId === previousHairItemId && isHairForCurrentAvatar(item),
  ) ?? null;
  const hasCharacterShopPreview = Object.keys(characterShopPreviewItemIds).length > 0;
  const hasOwnedCharacterPreview = Object.keys(ownedCharacterPreviewItemIds).length > 0;
  // This read never blocks an existing listing or the user's inventory.
  // Local preview is available before SQL. Sales need an active matching price.
  useEffect(() => {
    if (!show) return;
    let cancelled = false;
    let timer: number | undefined;
    let rows: ShopListing[] | null = null;
    function refresh() {
      if (cancelled || rows === null) return;
      window.clearTimeout(timer);
      const now = Date.now();
      const state = getShopListingState(rows, now);
      setListings(state);
      if (Number.isFinite(state.nextExpiry)) {
        timer = window.setTimeout(refresh, Math.min(2_147_000_000, state.nextExpiry - now));
      }
    }
    const controller = new AbortController();
    async function readListings() {
      try {
        const { data, error } = await createClient().from("heart_shop_items")
          .select("item_key,created_at,price")
          .eq("active", true)
          .or(shopListingFilter(Date.now()))
          .abortSignal(controller.signal);
        if (cancelled) return;
        rows = error ? [] : data ?? [];
      } catch {
        if (cancelled) return;
        rows = [];
      }
      refresh();
    }
    void readListings();
    document.addEventListener("visibilitychange", refresh);
    return () => {
      cancelled = true;
      controller.abort();
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [show]);

  const visibleMapItems = useMemo(
    () => HEART_SHOP_MAP_CATALOG
      .filter(item => item.mapKinds.includes(activeMapSection))
      .sort((a, b) => {
        const badgeRank = (item: typeof a) => item.isBest ? 0 : listings.recent.has(item.id) ? 1 : 2;
        return badgeRank(a) - badgeRank(b) || a.sortOrder - b.sortOrder;
      }),
    [activeMapSection, listings],
  );
  const visibleCharacterItems = useMemo(() => {
    return HEART_SHOP_CHARACTER_CATALOG
      .filter(item =>
        !item.rewardOnly
        && (!item.requiresListing || listings.available.has(item.id) || process.env.NODE_ENV === "development")
        && (item.avatarType === "shared" || item.avatarType === avatarType)
        && isCharacterItemInCategory(item, activeCharacterCategory),
      )
      .sort((a, b) =>
        Number(listings.recent.has(b.id)) - Number(listings.recent.has(a.id))
        // Preserve the existing display order within each group, including backgrounds.
        || (b.newPriority ?? 0) - (a.newPriority ?? 0)
        || a.sortOrder - b.sortOrder,
      );
  }, [activeCharacterCategory, avatarType, listings]);
  const ownedCharacterItems = useMemo(
    () => HEART_SHOP_CHARACTER_CATALOG.filter(item => (item.avatarType === "shared" || item.avatarType === avatarType) && ownedById.has(item.id)),
    [avatarType, ownedById],
  );
  const enabledOwnedCharacterItemIds = useMemo(
    () => getEquippedCharacterItems(enabledItemIds, avatarType).map(item => item.id),
    [enabledItemIds, avatarType],
  );
  const hasStoredCharacterChanges = ownedCharacterSnapshotItemIds !== null
    && !haveSameItemIds(ownedCharacterSnapshotItemIds, enabledOwnedCharacterItemIds);
  const canRestoreOwnedCharacterState = ownedCharacterSnapshotItemIds !== null
    && (hasOwnedCharacterPreview || hasStoredCharacterChanges);
  const ownedMapItems = useMemo(
    () => HEART_SHOP_MAP_CATALOG.filter(item => ownedById.has(item.id)),
    [ownedById],
  );
  const receivedItem = isHeartShopItemId(giftItemKey) ? getHeartShopCatalogItem(giftItemKey) : null;
  // An avatar may have changed after delivery. Show that gift without offering to equip it.
  const otherAvatarGift = receivedItem && isHeartShopCharacterCatalogItem(receivedItem)
    && receivedItem.avatarType !== "shared" && receivedItem.avatarType !== avatarType && ownedById.has(receivedItem.id)
    ? receivedItem : null;
  const visibleOwnedCharacterItems = useMemo(
    () => (otherAvatarGift ? [...ownedCharacterItems, otherAvatarGift] : ownedCharacterItems)
      .filter(item => {
        if (!isOwnedCharacterItemInCategory(item, activeOwnedCharacterCategory)) return false;
        // Gifts and Advent rewards can both have a zero purchase price.
        if (item.slot !== "background" || item.rewardOnly || item.price > 0) return true;
        const owned = ownedById.get(item.id);
        return owned?.isEnabled || (owned?.pricePaid ?? 0) > 0;
      }),
    [activeOwnedCharacterCategory, ownedById, ownedCharacterItems, otherAvatarGift],
  );

  const previewItem = getHeartShopCatalogItem(previewItemId);
  const selectedItem = getHeartShopCatalogItem(selectedItemId);
  const completedItem = getHeartShopCatalogItem(completedItemId);
  const giftItem = getHeartShopCatalogItem(giftItemId);

  useEffect(() => setLocalBalance(heartBalance), [heartBalance]);
  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);

  function pushHistory(kind: HeartShopHistoryKind) {
    if (typeof window === "undefined") return;
    const stack = historyStackRef.current;
    if (stack[stack.length - 1] === kind) return;
    const currentState = window.history.state && typeof window.history.state === "object" ? window.history.state : {};
    window.history.pushState({ ...currentState, rootsHeartShop: kind }, "", window.location.href);
    historyStackRef.current = [...stack, kind];
  }

  function replaceHistory(kind: HeartShopHistoryKind) {
    if (typeof window === "undefined") return;
    const stack = historyStackRef.current;
    if (stack.length === 0) {
      pushHistory(kind);
      return;
    }
    const currentState = window.history.state && typeof window.history.state === "object" ? window.history.state : {};
    window.history.replaceState({ ...currentState, rootsHeartShop: kind }, "", window.location.href);
    historyStackRef.current = [...stack.slice(0, -1), kind];
  }

  function changeActiveTab(nextTab: HeartShopTab) {
    if (nextTab === activeTab) return;
    tabHistoryRef.current = [...tabHistoryRef.current, activeTab];
    setActiveTab(nextTab);
  }

  function showOwnedItem(item: HeartShopCatalogItem) {
    setActiveOwnedSection(isHeartShopMapCatalogItem(item) ? "map" : "character");
    if (isHeartShopCharacterCatalogItem(item)) {
      setActiveOwnedCharacterCategory(getOwnedCharacterCategory(item));
    }
    setOwnedTargetId(item.id);
    changeActiveTab("owned");
  }

  function closeTopLayer() {
    if (restoringDefaultHairRef.current || sendingGift.current) return;
    if (typeof window !== "undefined" && historyStackRef.current.length > 0) {
      window.history.back();
      return;
    }
    onCloseRef.current();
  }

  // All shop dialogs share the history stack. Consume a backdrop click once,
  // before it bubbles to the mobile handlers or the shop beneath the dialog.
  function handleBackdropClick(event: React.MouseEvent<HTMLDivElement>) {
    const pressed = backdropPress.current;
    backdropPress.current = null;
    if (!isDesktopLayout() || !(event.target instanceof HTMLElement)) return;
    const layer = event.target.dataset.shopBackdrop;
    if (!layer) return;
    event.stopPropagation();
    if (event.button !== 0 || (pressed !== event.target && event.detail !== 0)) return;
    const stack = historyStackRef.current;
    if (stack[stack.length - 1] === layer && !purchasingRef.current) closeTopLayer();
  }

  useEffect(() => {
    if (!show) return;
    function handleEscape(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented || event.repeat || event.isComposing || !isDesktopLayout()) return;
      event.preventDefault();
      if (!purchasingRef.current) closeTopLayer();
    }
    document.addEventListener("keydown", handleEscape);
    return () => document.removeEventListener("keydown", handleEscape);
  }, [show]);

  function openPreview(itemId: HeartShopItemId) {
    pushHistory("preview");
    setPreviewItemId(itemId);
  }

  function previewMapItemInScene(itemId: HeartShopMapItemId) {
    setMapScenePreviewItemId(current => current === itemId ? null : itemId);
    window.requestAnimationFrame(() => {
      mapPreviewRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
  }

  function applyOutfitPreview(item: HeartShopCharacterCatalogItem, where: "shop" | "owned") {
    if (restoringDefaultHairRef.current) return;
    const setPreview = where === "shop" ? setCharacterShopPreviewItemIds : setOwnedCharacterPreviewItemIds;
    setPreview(current => currentLayers.some(layer => layer.id === item.id)
      ? withoutPreview(current, item.slot)
      : { ...current, [characterEquipSlot(item.slot)]: item.id });
  }

  function clearHeadPreview() {
    setCharacterShopPreviewItemIds(current => withoutPreview(current, "headwear"));
    setOwnedCharacterPreviewItemIds(current => withoutPreview(current, "headwear"));
  }

  function openGift(itemId: HeartShopItemId, fromPreview = false) {
    if (restoringDefaultHairRef.current) return;
    if (fromPreview) {
      setPreviewItemId(null);
      replaceHistory("gift");
    } else {
      pushHistory("gift");
    }
    setGiftItemId(itemId);
  }

  function openPurchase(itemId: HeartShopItemId) {
    setPurchaseError("");
    pushHistory("purchase");
    setSelectedItemId(itemId);
  }

  function openPurchaseFromPreview(itemId: HeartShopItemId) {
    setPreviewItemId(null);
    setPurchaseError("");
    replaceHistory("purchase");
    setSelectedItemId(itemId);
  }

  function publishOwnedItems(items: OwnedHeartShopItem[]) {
    ownedItemsRef.current = items;
    setOwnedItems(items);
    onOwnedItemsChange?.(items);
  }

  async function reloadOwnedItems(
    supabase: ReturnType<typeof createClient>,
    opening?: { cancelled: boolean },
    stillActive: () => boolean = () => true,
  ) {
    const revision = ++inventoryRevision.current;
    const isCurrent = () => !opening?.cancelled && revision === inventoryRevision.current && stillActive();
    let items: OwnedHeartShopItem[];
    try {
      items = await loadOwnedHeartShopItems(supabase);
    } catch (error) {
      if (!isCurrent()) return "superseded";
      // A failed refresh cannot undo a confirmed purchase. Retry only the read.
      console.warn("사랑 상점 구매 내역 조회 실패:", error);
      setOwnedItemsLoadFailed(true);
      if (opening) {
        ownedItemsRef.current = [];
        setOwnedItems([]);
        setNotice(text.shopUnavailable);
      }
      return "failed";
    } finally {
      if (isCurrent()) {
        setLoadingOwned(false);
        setOwnedItemsLoaded(true);
      }
    }
    if (!isCurrent()) return "superseded";
    setOwnedItemsLoadFailed(false);
    publishOwnedItems(items);
    return "loaded";
  }

  function getCharacterPreviewLayers(item: HeartShopCharacterCatalogItem): ProfileCharacterLayer[] {
    return characterPreviewLayers(currentLayers, { [characterEquipSlot(item.slot)]: item.id }, avatarType);
  }

  function getItemName(item: HeartShopCatalogItem) {
    return isHeartShopMapCatalogItem(item)
      ? text.items[item.id].name
      : getProfileCharacterItemText(item.id, lang).name;
  }

  function getItemDescription(item: HeartShopCatalogItem) {
    return isHeartShopMapCatalogItem(item)
      ? text.items[item.id].description
      : getProfileCharacterItemText(item.id, lang).description;
  }

  useEffect(() => {
    function handlePopState() {
      const stack = historyStackRef.current;
      const activeLayer = stack[stack.length - 1] ?? null;
      if (!activeLayer) return;
      if (activeLayer === "shop" && restoringDefaultHairRef.current) {
        // Keep the shop open until the explicit apply operation has settled.
        historyStackRef.current = stack.slice(0, -1);
        pushHistory("shop");
        return;
      }
      historyStackRef.current = stack.slice(0, -1);

      if (activeLayer === "preview") setPreviewItemId(null);
      if (activeLayer === "purchase") {
        if (purchasingRef.current) {
          pushHistory("purchase");
          return;
        }
        setSelectedItemId(null);
        setPurchaseError("");
      }
      if (activeLayer === "gift") {
        if (sendingGift.current) { pushHistory("gift"); return; }
        setGiftItemId(null);
      }
      if (activeLayer === "complete") setCompletedItemId(null);
      if (activeLayer === "shop") onCloseRef.current();
    }

    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  useEffect(() => {
    if (!show) return;
    if (historyStackRef.current.length === 0) pushHistory("shop");
  }, [show]);

  useEffect(() => {
    if (!show) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    tabHistoryRef.current = [];
    const target = receivedItem;
    setActiveTab(target ? "owned" : "character");
    setActiveCharacterCategory("all");
    setActiveOwnedSection(target && isHeartShopMapCatalogItem(target) ? "map" : "character");
    setActiveOwnedCharacterCategory(target && isHeartShopCharacterCatalogItem(target)
      ? getOwnedCharacterCategory(target) : "tops");
    setOwnedTargetId(target?.id ?? null);
    setMapScenePreviewItemId(null);
    setCharacterShopPreviewItemIds({});
    setOwnedCharacterPreviewItemIds({});
    setOwnedCharacterSnapshotItemIds(null);
    setOwnedItemsLoaded(false);
    setRestoringCharacterState(false);
    setNotice("");
    setPreviewItemId(null);
    setSelectedItemId(null);
    setCompletedItemId(null);
    setPurchaseError("");
    setApplyingFreeItemId(null);
    setGiftItemId(null);
    sendingGift.current = false;
    return () => { document.body.style.overflow = previousOverflow; };
  }, [show, receivedItem]);

  useEffect(() => {
    if (show) setActiveMapSection(getDefaultMapSection(normalizedTotalDays));
  }, [show, normalizedTotalDays]);

  useEffect(() => {
    if (!show || !ownedTargetId || activeTab !== "owned" || !ownedItemsLoaded || loadingOwned || ownedItemsLoadFailed) return;
    // The target category can be off-screen on phones. Scroll just once, after
    // the inventory is ready, so later toggles and manual scrolling stay put.
    ownedCategoryTab.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
    ownedTargetRow.current?.scrollIntoView({ block: "nearest" });
    setOwnedTargetId(null);
  }, [show, ownedTargetId, activeTab, ownedItemsLoaded, loadingOwned, ownedItemsLoadFailed]);

  useEffect(() => {
    if (!unlockedMapSections.has(activeMapSection)) {
      setActiveMapSection(getDefaultMapSection(normalizedTotalDays));
    }
  }, [activeMapSection, normalizedTotalDays, unlockedMapSections]);

  useEffect(() => {
    setMapScenePreviewItemId(null);
  }, [activeMapSection]);

  useEffect(() => {
    if (activeTab !== "map") setMapScenePreviewItemId(null);
  }, [activeTab]);

  useEffect(() => () => { adventToggleRef.current = null; }, []);

  useEffect(() => {
    if (!show) return;
    const opening = { cancelled: false };
    setLoadingOwned(true);
    setOwnedItemsLoaded(false);
    void reloadOwnedItems(createClient(), opening);
    return () => { opening.cancelled = true; };
  }, [show, text.shopUnavailable, ownedReload, giftItemKey]);

  useEffect(() => {
    if (
      !show
      || !ownedItemsLoaded
      || ownedItemsLoadFailed
      || activeTab !== "owned"
      || activeOwnedSection !== "character"
      || ownedCharacterSnapshotItemIds !== null
    ) {
      return;
    }
    setOwnedCharacterSnapshotItemIds(enabledOwnedCharacterItemIds);
  }, [
    activeOwnedSection,
    activeTab,
    enabledOwnedCharacterItemIds,
    ownedCharacterSnapshotItemIds,
    ownedItemsLoaded,
    ownedItemsLoadFailed,
    show,
  ]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 2800);
    return () => window.clearTimeout(timer);
  }, [notice]);

  async function confirmPurchase() {
    if (!selectedItem || purchasing || purchasingRef.current || restoringDefaultHairRef.current) return;
    // History events can run before React flushes the purchasing state.
    purchasingRef.current = true;
    setPurchasing(true);
    setPurchaseError("");
    try {
      const supabase = createClient();
      const result = await purchaseHeartShopItem(supabase, selectedItem.id);
      setLocalBalance(result.balance);
      onHeartBalanceChange?.(result.balance);

      if (result.purchased) {
        if (isHeartShopCharacterCatalogItem(selectedItem) && characterEquipSlot(selectedItem.slot) === "headwear") {
          clearHeadPreview();
        }
        await reloadOwnedItems(supabase);
        setSelectedItemId(null);
        replaceHistory("complete");
        setCompletedItemId(selectedItem.id);
        return;
      }
      if (result.alreadyOwned) {
        await reloadOwnedItems(supabase);
        purchasingRef.current = false;
        closeTopLayer();
        setNotice(text.alreadyOwned);
        showOwnedItem(selectedItem);
        return;
      }
      if (result.reason === "insufficient_hearts") {
        setPurchaseError(formatHeartShopText(text.insufficientHearts, { needed: result.needed }));
        return;
      }
      setPurchaseError(text.purchaseFailed);
    } catch (error) {
      console.warn("사랑 상점 아이템 구매 실패:", error);
      setPurchaseError(text.purchaseFailed);
    } finally {
      purchasingRef.current = false;
      setPurchasing(false);
    }
  }

  async function applyFreeBackground(item: HeartShopCharacterCatalogItem) {
    if (item.slot !== "background" || item.price !== 0 || applyingFreeItemId || restoringDefaultHairRef.current) return;
    setApplyingFreeItemId(item.id);
    try {
      const supabase = createClient();
      const result = await applyFreeHeartShopItem(supabase, item.id);
      if (!result.applied) throw new Error(result.reason || "apply_failed");
      const refresh = await reloadOwnedItems(supabase);
      if (refresh === "superseded") return;
      for (const setPreview of [setCharacterShopPreviewItemIds, setOwnedCharacterPreviewItemIds]) {
        setPreview(current => {
          if (!current.background) return current;
          const next = { ...current };
          delete next.background;
          return next;
        });
      }
      setNotice(refresh === "loaded" ? text.applySuccess : text.shopUnavailable);
    } catch (error) {
      console.warn("사랑 상점 무료 배경 적용 실패:", error);
      setNotice(text.applyFailed);
    } finally {
      setApplyingFreeItemId(null);
    }
  }

  async function toggleOwnedItem(item: OwnedHeartShopItem, nextEnabled = !item.isEnabled) {
    if (togglingItemId || adventToggleRef.current || restoringCharacterState || restoringDefaultHairRef.current) return;
    if (
      nextEnabled
      && peaceArkStageNumber === 9
      && isHeartShopPeaceArkStaticItemId(item.itemId)
    ) {
      setNotice(text.arkFloodToggleUnavailable);
      return;
    }
    const catalogItem = getHeartShopCatalogItem(item.itemId);
    const characterItem = catalogItem && isHeartShopCharacterCatalogItem(catalogItem) ? catalogItem : null;
    const isHeadItem = characterItem && characterEquipSlot(characterItem.slot) === "headwear";
    const adventItem = characterItem?.rewardOnly ? characterItem : null;
    const operation = adventItem || isHeadItem ? Symbol() : null;
    let ownerChanged = false;
    let unsubscribe: (() => void) | undefined;
    const isCurrent = () => !operation || (adventToggleRef.current === operation && !ownerChanged);
    adventToggleRef.current = operation;
    setTogglingItemId(item.itemId);
    try {
      const supabase = createClient();
      if (operation) {
        const { data: { session }, error } = await supabase.auth.getSession();
        if (!isCurrent()) return;
        if (error || !session) throw error ?? new Error("missing_session");
        const { data: { subscription } } = supabase.auth.onAuthStateChange((_, currentSession) => {
          if (currentSession?.user.id !== session.user.id) ownerChanged = true;
        });
        unsubscribe = () => subscription.unsubscribe();
      }

      const result = await setHeartShopItemEnabled(supabase, item.itemId, nextEnabled);
      if (!isCurrent()) return;
      if (!result.updated || (adventItem && result.itemId !== adventItem.id)
        || (isHeadItem && (result.itemId !== item.itemId || result.isEnabled !== nextEnabled))) {
        throw new Error(result.reason || "toggle_failed");
      }

      let confirmedItems: OwnedHeartShopItem[] | null = null;
      // The Christmas hat can also replace a regular accessory. Re-read both
      // flags before publishing a new outfit to the profile image exporter.
      if (isHeadItem) {
        clearHeadPreview();
        const refresh = await reloadOwnedItems(supabase, undefined, isCurrent);
        if (refresh === "failed") setNotice(text.shopUnavailable);
        return;
      } else if (adventItem) {
        // The Advent RPC disables enabled character items in the same avatar type and slot.
        confirmedItems = ownedItemsRef.current.map(owned => {
          if (owned.itemId === adventItem.id) return { ...owned, isEnabled: result.isEnabled };
          if (!result.isEnabled || !owned.isEnabled) return owned;
          const other = getHeartShopCatalogItem(owned.itemId);
          return other && isHeartShopCharacterCatalogItem(other)
            && other.avatarType === adventItem.avatarType && other.slot === adventItem.slot
            ? { ...owned, isEnabled: false }
            : owned;
        });
        inventoryRevision.current += 1;
        setOwnedItemsLoadFailed(false);
        publishOwnedItems(confirmedItems);
      } else {
        const refresh = await reloadOwnedItems(supabase);
        if (refresh !== "loaded") {
          if (refresh === "failed") setNotice(text.shopUnavailable);
          return;
        }
      }

      if (characterItem) setOwnedCharacterPreviewItemIds(current => withoutPreview(current, characterItem.slot));

      if (confirmedItems) {
        try {
          const items = await loadOwnedHeartShopItems(supabase);
          if (isCurrent() && ownedItemsRef.current === confirmedItems) publishOwnedItems(items);
        } catch (error) {
          if (isCurrent()) console.warn("성탄 달력 아이템 설정 후 구매 내역 조회 실패:", error);
        }
      }
    } catch (error) {
      if (isCurrent()) {
        console.warn("사랑 상점 아이템 표시 설정 실패:", error);
        setNotice(text.toggleFailed);
      }
    } finally {
      unsubscribe?.();
      if (!operation || adventToggleRef.current === operation) {
        adventToggleRef.current = null;
        setTogglingItemId(null);
      }
    }
  }


  function previewDefaultHair(context: "shop" | "owned") {
    if (restoringDefaultHairRef.current) return;
    const update = context === "shop" ? setCharacterShopPreviewItemIds : setOwnedCharacterPreviewItemIds;
    // Only hair is removed. Other outfit previews remain intact.
    update(current => ({ ...current, hair: null }));
  }

  function isHairForCurrentAvatar(item: OwnedHeartShopItem): boolean {
    const catalogItem = getHeartShopCatalogItem(item.itemId);
    return !!catalogItem && isHeartShopCharacterCatalogItem(catalogItem)
      && catalogItem.avatarType === avatarType && catalogItem.slot === "hair";
  }

  function isEnabledHairForCurrentAvatar(item: OwnedHeartShopItem): boolean {
    return item.isEnabled && isHairForCurrentAvatar(item);
  }

  async function applyDefaultHair() {
    if (restoringDefaultHairRef.current || defaultHairActionBusy || !show) return;
    restoringDefaultHairRef.current = true;
    setRestoringDefaultHair(true);
    setNotice("");
    let previousCandidate: HeartShopItemId | null = null;
    try {
      const supabase = createClient();
      // Re-read on an explicit click rather than trust a stale/failed shop read.
      // No fake free purchase, wallet mutation or new catalog entry is needed.
      const freshItems = await loadOwnedHeartShopItems(supabase);
      const hairToDisable = freshItems.filter(isEnabledHairForCurrentAvatar);
      previousCandidate = hairToDisable.length === 1 ? hairToDisable[0].itemId : null;
      for (const item of hairToDisable) {
        const result = await setHeartShopItemEnabled(supabase, item.itemId, false);
        if (!result.updated || result.itemId !== item.itemId || result.isEnabled) {
          throw new Error(result.reason || "default_hair_disable_failed");
        }
      }
      const confirmedItems = hairToDisable.length > 0
        ? await loadOwnedHeartShopItems(supabase) : freshItems;
      if (confirmedItems.some(isEnabledHairForCurrentAvatar)) {
        throw new Error("default_hair_not_confirmed");
      }
      setOwnedItemsLoadFailed(false);
      setOwnedItemsLoaded(true);
      publishOwnedItems(confirmedItems);
      setCharacterShopPreviewItemIds(current => {
        const next = { ...current };
        delete next.hair;
        return next;
      });
      setOwnedCharacterPreviewItemIds(current => {
        const next = { ...current };
        delete next.hair;
        return next;
      });
      setPreviousHairItemId(previousCandidate);
      setNotice(profileText.defaultHairAppliedNotice);
    } catch (error) {
      console.warn("Default hair apply failed:", error);
      // A failed response can still follow a committed change. Reconcile once;
      // never turn an unreadable ownership list into a successful default outfit.
      try {
        const confirmedItems = await loadOwnedHeartShopItems(createClient());
        setOwnedItemsLoadFailed(false);
        setOwnedItemsLoaded(true);
        publishOwnedItems(confirmedItems);
        if (previousCandidate && !confirmedItems.some(isEnabledHairForCurrentAvatar)) {
          setPreviousHairItemId(previousCandidate);
        }
      } catch (reloadError) {
        setOwnedItemsLoadFailed(true);
        console.warn("Default hair state reload failed:", reloadError);
      }
      setNotice(profileText.defaultHairApplyFailed);
    } finally {
      restoringDefaultHairRef.current = false;
      setRestoringDefaultHair(false);
    }
  }

  async function restorePreviousHair() {
    if (restoringDefaultHairRef.current || defaultHairActionBusy || !show || !defaultHairApplied || !previousHair) return;
    const itemId = previousHair.itemId;
    restoringDefaultHairRef.current = true;
    setRestoringDefaultHair(true);
    setNotice("");
    try {
      const supabase = createClient();
      const freshItems = await loadOwnedHeartShopItems(supabase);
      const target = freshItems.find(item => item.itemId === itemId && isHairForCurrentAvatar(item));
      if (!target) throw new Error("previous_hair_not_owned");
      // If a fresh read already reports another hair, keep that selection.
      // This reuses the existing enable RPC, not a new cross-device transaction.
      if (freshItems.some(item => isEnabledHairForCurrentAvatar(item) && item.itemId !== itemId)) {
        throw new Error("hair_changed_before_restore");
      }
      if (!target.isEnabled) {
        const result = await setHeartShopItemEnabled(supabase, itemId, true);
        if (!result.updated || result.itemId !== itemId || !result.isEnabled) {
          throw new Error(result.reason || "previous_hair_enable_failed");
        }
      }
      const confirmedItems = target.isEnabled ? freshItems : await loadOwnedHeartShopItems(supabase);
      const confirmedHair = confirmedItems.filter(isEnabledHairForCurrentAvatar);
      if (confirmedHair.length !== 1 || confirmedHair[0].itemId !== itemId) {
        throw new Error("previous_hair_not_confirmed");
      }
      setOwnedItemsLoadFailed(false);
      setOwnedItemsLoaded(true);
      publishOwnedItems(confirmedItems);
      setCharacterShopPreviewItemIds(current => {
        const next = { ...current };
        delete next.hair;
        return next;
      });
      setOwnedCharacterPreviewItemIds(current => {
        const next = { ...current };
        delete next.hair;
        return next;
      });
      setPreviousHairItemId(itemId);
      setNotice(profileText.previousHairAppliedNotice);
    } catch (error) {
      console.warn("Previous hair restore failed:", error);
      // One state reconciliation only; never retry the write automatically.
      try {
        const confirmedItems = await loadOwnedHeartShopItems(createClient());
        setOwnedItemsLoadFailed(false);
        setOwnedItemsLoaded(true);
        publishOwnedItems(confirmedItems);
      } catch (reloadError) {
        setOwnedItemsLoadFailed(true);
        console.warn("Previous hair state reload failed:", reloadError);
      }
      setNotice(profileText.previousHairApplyFailed);
    } finally {
      restoringDefaultHairRef.current = false;
      setRestoringDefaultHair(false);
    }
  }

  function renderDefaultHairOption(context: "shop" | "owned") {
    const compact = context === "owned";
    const previewing = (compact ? ownedCharacterPreviewItemIds : characterShopPreviewItemIds).hair === null;
    const disabled = defaultHairActionBusy || (defaultHairApplied && !previousHair);
    const label = restoringDefaultHair ? text.applyingLabel
      : !defaultHairApplied ? text.applyButton
      : previousHair ? profileText.previousHairButton
      : text.appliedButton;
    const restoreName = defaultHairApplied && previousHair
      ? getProfileCharacterItemText(previousHair.itemId as HeartShopCharacterItemId, lang).name : "";
    // Match the paid hair thumbnails: shared 288×320 framing and square display bounds.
    // Preview assets only; the actual character base images are unchanged.
    const thumbnail = `/images/heart-shop/character/${avatarType}/hair/hair-default-thumb.webp?v=20261007_v2`;
    return (
      <article
        key={`${avatarType}-default-hair`}
        data-default-hair-option={context}
        className={compact ? undefined : "card"}
        style={compact
          ? { minHeight: 78, display: "grid", gridTemplateColumns: "minmax(0,1fr) 76px", alignItems: "center", gap: 10, borderBottom: "1px solid var(--border)" }
          : { minWidth: 0, padding: "9px 9px 11px", display: "flex", flexDirection: "column", border: "1px solid var(--heart-shop-card-border)", background: "var(--heart-shop-card-surface)" }}
      >
        <button
          type="button"
          onClick={() => previewDefaultHair(context)}
          aria-label={`${profileText.previewLabel}: ${profileText.defaultHairName}`}
          aria-pressed={previewing}
          disabled={restoringDefaultHair}
          style={compact
            ? { minWidth: 0, minHeight: 68, padding: 0, border: "none", borderRadius: 11, display: "grid", gridTemplateColumns: "52px minmax(0,1fr)", alignItems: "center", gap: 10, textAlign: "left", cursor: "pointer", background: previewing ? "rgba(122,157,122,.08)" : "transparent" }
            : { position: "relative", width: "100%", height: 176, padding: 12, borderRadius: 18, overflow: "hidden", display: "flex", alignItems: "center", justifyContent: "center", background: previewing ? "var(--heart-shop-item-preview-active)" : "var(--heart-shop-item-preview)", border: previewing ? "2px solid rgba(101,142,105,.62)" : "1px solid rgba(122,157,122,.17)", marginBottom: 9, cursor: "pointer" }}
        >
          <div
            style={compact
              ? { width: 50, height: 58, padding: 5, borderRadius: 10, border: previewing ? "2px solid rgba(122,157,122,.58)" : "1px solid var(--border)", background: "rgba(122,157,122,.06)", overflow: "hidden", display: "flex", alignItems: "center", justifyContent: "center" }
              : { width: "100%", maxWidth: 145, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}
          >
            <div
              style={{ position: "relative", width: "100%", maxWidth: compact ? 44 : 145, aspectRatio: "1 / 1", overflow: "hidden", flexShrink: 0 }}
            >
              <img
                src={thumbnail}
                alt={profileText.defaultHairName}
                loading="lazy"
                decoding="async"
                draggable={false}
                style={{ width: "100%", height: "100%", objectFit: "contain", imageRendering: "pixelated", userSelect: "none", pointerEvents: "none" }}
              />
            </div>
          </div>
          {compact && <span style={{ minWidth: 0, color: "var(--text)", fontSize: 12, lineHeight: 1.35, fontWeight: 900 }}>{profileText.defaultHairName}<small style={{ display: "block", marginTop: 3, color: "var(--sage-dark)", fontSize: 11 }}>{text.freeLabel}{defaultHairApplied && <> · {text.appliedButton}</>}</small></span>}
        </button>
        {!compact && <>
          <h3 style={{ margin: "0 0 4px", minHeight: 34, fontSize: 12.5, lineHeight: 1.35, fontWeight: 950, color: "var(--text)" }}>{profileText.defaultHairName}{defaultHairApplied && <small style={{ display: "block", fontSize: 10, color: "var(--sage-dark)", fontWeight: 700 }}>{text.appliedButton}</small>}</h3>
          <div style={{ color: "var(--sage-dark)", fontSize: 12.5, fontWeight: 950, margin: "6px 0 8px", textAlign: "center" }}>{text.freeLabel}</div>
        </>}
        <button
          type="button"
          disabled={disabled}
          aria-label={`${profileText.defaultHairName}: ${label}${restoreName ? ` (${restoreName})` : ""}`}
          title={restoreName ? `${label}: ${restoreName}` : undefined}
          aria-busy={restoringDefaultHair}
          onClick={() => {
            if (restoringDefaultHairRef.current || disabled) return;
            if (!defaultHairApplied) {
              void applyDefaultHair();
            } else {
              void restorePreviousHair();
            }
          }}
          style={{ width: "100%", minHeight: 38, padding: "7px 8px", border: defaultHairApplied ? "1px solid var(--border)" : "none", borderRadius: 13, background: defaultHairApplied ? "var(--bg3)" : "var(--heart-shop-action)", color: defaultHairApplied ? "var(--sage-dark)" : "var(--heart-shop-on-action)", fontSize: 10.5, lineHeight: 1.2, fontWeight: 950, cursor: disabled ? "default" : "pointer", opacity: defaultHairActionBusy ? 0.7 : 1 }}
        >{label}</button>
      </article>
    );
  }

  async function restoreOwnedCharacterState() {
    if (
      restoringCharacterState
      || restoringDefaultHairRef.current
      || togglingItemId
      || ownedCharacterSnapshotItemIds === null
      || !canRestoreOwnedCharacterState
    ) {
      return;
    }

    setOwnedCharacterPreviewItemIds({});
    // Cancelling a preview must never write an old, hidden accessory flag.
    if (!hasStoredCharacterChanges) {
      setNotice(text.restorePreviousSuccess);
      return;
    }

    const snapshotIds = new Set(ownedCharacterSnapshotItemIds);
    const currentEnabledIds = new Set(enabledOwnedCharacterItemIds);
    const headIds = new Set(ownedCharacterItems
      .filter(item => characterEquipSlot(item.slot) === "headwear")
      .map(item => item.id));
    const itemsToEnable = ownedCharacterSnapshotItemIds.filter(
      itemId => !currentEnabledIds.has(itemId),
    );
    // A single equip replaces the previous hat or clip under the same lock.
    // Never switch it off first and leave a gap if the replacement fails.
    const replacingHead = itemsToEnable.some(id => headIds.has(id));
    const itemsToDisable = enabledOwnedCharacterItemIds.filter(
      id => !snapshotIds.has(id) && !(replacingHead && headIds.has(id)),
    );
    const headChanged = replacingHead || itemsToDisable.some(id => headIds.has(id));

    setRestoringCharacterState(true);
    if (headChanged) clearHeadPreview();
    try {
      if (itemsToDisable.length > 0 || itemsToEnable.length > 0) {
        const supabase = createClient();

        for (const itemId of itemsToDisable) {
          const result = await setHeartShopItemEnabled(supabase, itemId, false);
          if (!result.updated) throw new Error(result.reason || "restore_disable_failed");
        }

        for (const itemId of itemsToEnable) {
          const result = await setHeartShopItemEnabled(supabase, itemId, true);
          if (!result.updated) throw new Error(result.reason || "restore_enable_failed");
        }

        const refresh = await reloadOwnedItems(supabase);
        if (refresh === "superseded") return;
        // Keep the existing reconciliation read before reporting a failed restore.
        if (refresh === "failed") throw new Error("restore_inventory_unavailable");
        const activeIds = ownedItemsRef.current.filter(item => item.isEnabled).map(item => item.itemId);
        const restored = getEquippedCharacterItems(activeIds, avatarType).map(item => item.id);
        const extraHead = headChanged && activeIds.some(id =>
          isHeartShopCharacterItemId(id) && headIds.has(id) && !snapshotIds.has(id));
        if (extraHead || !haveSameItemIds(ownedCharacterSnapshotItemIds, restored)) {
          throw new Error("restore_outfit_mismatch");
        }
      }
      setNotice(text.restorePreviousSuccess);
    } catch (error) {
      console.warn("사랑 상점 변경 전 상태 복원 실패:", error);
      try {
        await reloadOwnedItems(createClient());
      } catch (reloadError) {
        console.warn("사랑 상점 복원 실패 후 상태 재조회 실패:", reloadError);
      }
      setNotice(text.restorePreviousFailed);
    } finally {
      setRestoringCharacterState(false);
    }
  }

  if (!show) return null;

  const tabs: { id: HeartShopTab; label: string }[] = [
    { id: "character", label: text.characterTab },
    { id: "map", label: text.mapTab },
    { id: "owned", label: text.ownedTab },
  ];
  const characterCategories: { id: ProfileCharacterCategory; label: string }[] = [
    { id: "all", label: profileText.categories.all },
    { id: "backgrounds", label: profileText.categories.backgrounds },
    { id: "pets", label: profileText.categories.pets },
    { id: "tops", label: profileText.categories.tops },
    { id: "bottoms", label: profileText.categories.bottoms },
  ];
  if (process.env.NODE_ENV === "development" || HEART_SHOP_CHARACTER_CATALOG.some(
    item => item.slot === "decoration" && !item.rewardOnly && listings.available.has(item.id),
  )) {
    characterCategories.splice(3, 0, { id: "decorations", label: profileText.categories.decorations });
  }
  if (avatarType === "rootswoman") {
    characterCategories.push({ id: "dresses", label: profileText.categories.dresses });
  }
  characterCategories.push(
    { id: "shoes", label: profileText.categories.shoes },
    { id: "eyewear", label: profileText.categories.eyewear },
    { id: "hair", label: profileText.categories.hair },
    { id: "headwear", label: profileText.categories.headwear },
    { id: "accessories", label: profileText.categories.accessories },
  );
  if (avatarType === "rootswoman") {
    characterCategories.push({ id: "bags", label: profileText.categories.bags });
  }
  const ownedCharacterCategories: { id: HeartShopOwnedCharacterCategory; label: string }[] = [
    { id: "tops", label: profileText.categories.tops },
    { id: "bottoms", label: profileText.categories.bottoms },
  ];
  if (avatarType === "rootswoman" || (otherAvatarGift && isHeartShopRootsWomanDressItemId(otherAvatarGift.id))) {
    ownedCharacterCategories.push({ id: "dresses", label: profileText.categories.dresses });
  }
  ownedCharacterCategories.push(
    { id: "shoes", label: profileText.categories.shoes },
    { id: "hair", label: profileText.categories.hair },
    { id: "accessories", label: text.ownedAccessoriesCategoryLabel },
    { id: "backgrounds", label: profileText.categories.backgrounds },
    { id: "pets", label: profileText.categories.pets },
    { id: "decorations", label: profileText.categories.decorations },
  );
  function renderCharacterPreview(item: HeartShopCharacterCatalogItem, width: string | number) {
    return (
      <ProfileCharacterPreview
        avatarType={avatarType}
        alt={getItemName(item)}
        layers={getCharacterPreviewLayers(item)}
        forceSquareCanvas
        style={{ width }}
      />
    );
  }

  function getMapPreviewBadge(itemId: HeartShopMapItemId) {
    return isHeartShopPeaceArkStaticItemId(itemId) ? text.staticPreviewBadge : text.previewBadge;
  }

  function getMapPreviewTitle(itemId: HeartShopMapItemId) {
    return isHeartShopPeaceArkStaticItemId(itemId) ? text.staticPreviewTitle : text.previewTitle;
  }

  function renderGiftButton(item: HeartShopCatalogItem, fromPreview = false) {
    if (item.price <= 0) return null;
    if (item.category === "character" && item.requiresListing && !listings.available.has(item.id)) return null;
    return (
      <button type="button" className={giftStyles.giftButton} disabled={restoringDefaultHair}
        aria-label={`${getItemName(item)} · ${giftText.gift}`} onClick={() => openGift(item.id, fromPreview)}>
        {giftText.gift}
      </button>
    );
  }

  function renderDialogVisual(item: HeartShopCatalogItem) {
    return isHeartShopMapCatalogItem(item) ? (
      <HeartShopFriendSprite
        itemId={item.id}
        renderWidth={getLargeSpriteWidth(item.id)}
        alt={getItemName(item)}
      />
    ) : renderCharacterPreview(item, 170);
  }

  function renderPurchaseDialogVisual(item: HeartShopCatalogItem) {
    return isHeartShopMapCatalogItem(item) ? renderDialogVisual(item) : (
      <HeartShopItemArt item={item} alt={getItemName(item)} maxWidth={220} />
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={text.title}
      data-shop-backdrop="shop"
      onPointerDownCapture={event => {
        backdropPress.current = event.isPrimary && event.button === 0 && event.target instanceof HTMLElement && event.target.hasAttribute("data-shop-backdrop")
          ? event.target : null;
      }}
      onPointerUpCapture={event => {
        if (backdropPress.current !== event.target) backdropPress.current = null;
      }}
      onPointerCancelCapture={() => { backdropPress.current = null; }}
      onClickCapture={handleBackdropClick}
      style={{ position: "fixed", inset: 0, zIndex: 500, display: "flex", justifyContent: "center", background: "var(--overlay-modal)", backdropFilter: "blur(8px)", overflow: "hidden", overscrollBehavior: "contain" }}
    >
      {notice && (
        <div role="status" style={{ position: "fixed", top: 74, left: "50%", transform: "translateX(-50%)", zIndex: 560, width: "calc(100% - 40px)", maxWidth: 390, padding: "11px 14px", borderRadius: 16, background: "var(--bg2)", border: "1px solid var(--border)", boxShadow: "0 12px 30px rgba(55,43,31,.16)", color: "var(--text)", fontSize: 12, fontWeight: 800, textAlign: "center" }}>
          {notice}
        </div>
      )}

      <div className="roots-native-heart-shop-frame" style={{ minHeight: "100dvh", height: "100dvh", width: "100%", maxWidth: 430, margin: "0 auto", display: "flex", flexDirection: "column", overflow: "hidden", overscrollBehavior: "contain", background: "radial-gradient(circle at 90% 4%, rgba(232,197,71,.14), transparent 25%), linear-gradient(180deg, var(--bg) 0%, var(--bg2) 100%)" }}>
        <header className={styles.header} style={{ position: "relative", zIndex: 10, flexShrink: 0, display: "grid", alignItems: "center", gap: 8, padding: "calc(10px + env(safe-area-inset-top)) 16px 11px", background: "var(--heart-shop-header-surface)", backdropFilter: "blur(14px)", borderBottom: "1px solid rgba(122,157,122,.15)" }}>
          <button className={styles.close} type="button" onClick={closeTopLayer} aria-label={text.closeLabel} style={{ width: 38, height: 38, borderRadius: "50%", border: "1px solid var(--border)", background: "var(--bg2)", color: "var(--text)", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}>
            <ArrowLeft className={styles.backIcon} size={19} aria-hidden="true" />
            <X className={styles.closeIcon} size={19} aria-hidden="true" />
          </button>
          <h2 className={styles.title} style={{ margin: 0, fontSize: 19, fontWeight: 950, color: "var(--text)", textAlign: "center" }}>{text.title}</h2>
          <div className={styles.balance} aria-label={`${text.balanceLabel} ${localBalance ?? "—"}`} style={{ minWidth: 72, height: 38, padding: "0 12px", borderRadius: 999, border: "1px solid rgba(232,197,71,.36)", background: "var(--heart-shop-balance-surface)", color: "var(--heart-shop-balance-text)", display: "flex", alignItems: "center", justifyContent: "center", gap: 5, fontSize: 13, fontWeight: 950, whiteSpace: "nowrap" }}>
            <span aria-hidden="true">💛</span><span>{localBalance ?? "—"}</span>
          </div>
        </header>

        <main style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", overflowY: activeTab === "character" ? "hidden" : "auto", overscrollBehavior: "contain", WebkitOverflowScrolling: "touch", padding: activeTab === "character" ? "16px 16px 0" : "16px 16px calc(28px + env(safe-area-inset-bottom))" }}>
          <div className={giftStyles.tabs} style={{ flexShrink: 0, display: "flex", gap: 7, padding: 5, borderRadius: 18, background: "var(--bg3)", border: "1px solid var(--border)", marginBottom: 16 }}>
            {tabs.map(tab => {
              const active = activeTab === tab.id;
              return (
                <button key={tab.id} type="button" onClick={() => changeActiveTab(tab.id)} style={{ minHeight: 40, padding: "8px 6px", borderRadius: 14, border: active ? "1px solid rgba(122,157,122,.38)" : "1px solid transparent", background: active ? "var(--heart-shop-action)" : "transparent", color: active ? "var(--heart-shop-on-action)" : "var(--text2)", fontSize: 11.5, fontWeight: 900, cursor: "pointer", lineHeight: 1.25 }}>
                  {tab.label}
                </button>
              );
            })}
          </div>

          {activeTab === "map" && (
            <section>
              <div
                role="tablist"
                aria-label={text.mapSelectorLabel}
                style={{
                  display: "flex",
                  gap: 7,
                  overflowX: "auto",
                  padding: 4,
                  marginBottom: 14,
                  borderRadius: 16,
                  background: "rgba(122,157,122,.07)",
                  border: "1px solid rgba(122,157,122,.2)",
                  scrollSnapType: "x proximity",
                  scrollbarWidth: "none",
                  WebkitOverflowScrolling: "touch",
                }}
              >
                {MAP_OPTIONS.map(option => {
                  const active = activeMapSection === option.id;
                  const unlocked = unlockedMapSections.has(option.id);
                  const label = mapLabels[option.id];
                  return (
                    <button
                      key={option.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      aria-disabled={!unlocked}
                      disabled={!unlocked}
                      onClick={() => {
                        if (unlocked) setActiveMapSection(option.id);
                      }}
                      style={{
                        flex: "0 0 auto",
                        minWidth: 132,
                        minHeight: 48,
                        padding: "7px 12px",
                        borderRadius: 13,
                        border: active ? "1px solid rgba(122,157,122,.38)" : "1px solid transparent",
                        background: active
                          ? "rgba(122,157,122,.15)"
                          : unlocked
                            ? "transparent"
                            : "rgba(125,127,124,.055)",
                        color: active
                          ? "var(--sage-dark)"
                          : unlocked
                            ? "var(--text2)"
                            : "var(--heart-shop-muted-text)",
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: 3,
                        fontSize: 11,
                        fontWeight: 900,
                        whiteSpace: "nowrap",
                        cursor: unlocked ? "pointer" : "default",
                        opacity: unlocked ? 1 : 0.62,
                        scrollSnapAlign: "start",
                      }}
                    >
                      <span style={{ display: "flex", alignItems: "center", gap: 5 }}>
                        {!unlocked && <LockKeyhole size={12} aria-hidden="true" />}
                        {label}
                      </span>
                      {!unlocked && (
                        <small style={{ fontSize: 8.5, fontWeight: 800 }}>
                          {formatHeartShopText(text.mapUnlockDayLabel, { day: option.unlockDay })}
                        </small>
                      )}
                    </button>
                  );
                })}
              </div>

              {activeMapCycle && (
                <div ref={mapPreviewRef} style={{ marginBottom: 14 }}>
                  <HeartShopMapPreview
                    cycle={activeMapCycle}
                    mapKind={activeMapSection}
                    label={mapLabels[activeMapSection]}
                    avatarType={avatarType}
                    enabledItemIds={displayedMapItemIds}
                  />
                  {mapScenePreviewItemId && (
                    <div
                      role="status"
                      style={{
                        marginTop: 7,
                        color: "var(--sage-dark)",
                        fontSize: 10.5,
                        lineHeight: 1.4,
                        fontWeight: 850,
                        textAlign: "center",
                      }}
                    >
                      {text.staticPreviewTitle}: {text.items[mapScenePreviewItemId].name}
                    </div>
                  )}
                </div>
              )}

              {visibleMapItems.length > 0 ? (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(2,minmax(0,1fr))", gap: 11 }}>
                  {visibleMapItems.map(item => {
                    const itemText = text.items[item.id];
                    const owned = ownedById.has(item.id);
                    return (
                      <article key={item.id} className="card" style={{ minWidth: 0, padding: "10px 10px 11px", display: "flex", flexDirection: "column", border: "1px solid var(--heart-shop-card-border)", background: "var(--heart-shop-card-surface)", boxShadow: "0 8px 24px rgba(75,62,45,.06)" }}>
                        <div style={{ position: "relative", width: "100%", height: 112, marginBottom: 10 }}>
                          <button
                            type="button"
                            onClick={() => previewMapItemInScene(item.id)}
                            aria-label={`${text.staticPreviewTitle}: ${itemText.name}`}
                            aria-pressed={mapScenePreviewItemId === item.id}
                            style={{
                              position: "relative",
                              width: "100%",
                              height: "100%",
                              padding: 0,
                              borderRadius: 18,
                              overflow: "hidden",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              background: mapScenePreviewItemId === item.id
                                ? "rgba(122,157,122,.12)"
                                : "var(--heart-shop-preview-surface)",
                              border: mapScenePreviewItemId === item.id
                                ? "2px solid rgba(101,142,105,.72)"
                                : "1px solid var(--heart-shop-preview-border)",
                              cursor: "pointer",
                            }}
                          >
                            {(item.isBest || listings.recent.has(item.id)) && (
                              <span
                                aria-label={item.isBest ? text.bestLabel : text.newLabel}
                                style={{
                                  position: "absolute",
                                  top: 7,
                                  left: 7,
                                  zIndex: 2,
                                  borderRadius: 999,
                                  padding: "4px 8px",
                                  background: item.isBest ? "#d4a337" : "#e87568",
                                  color: "#fff",
                                  boxShadow: "0 2px 7px rgba(71,41,35,.24)",
                                  fontSize: 9,
                                  lineHeight: 1,
                                  fontWeight: 950,
                                  letterSpacing: ".2px",
                                }}
                              >
                                {item.isBest ? text.bestLabel : text.newLabel}
                              </span>
                            )}
                            {mapScenePreviewItemId === item.id && (
                              <span
                                aria-hidden="true"
                                style={{
                                  position: "absolute",
                                  top: 7,
                                  right: 7,
                                  zIndex: 2,
                                  width: 24,
                                  height: 24,
                                  borderRadius: 999,
                                  display: "flex",
                                  alignItems: "center",
                                  justifyContent: "center",
                                  background: "var(--heart-shop-action)",
                                  color: "var(--heart-shop-on-action)",
                                  boxShadow: "0 2px 7px rgba(71,41,35,.18)",
                                }}
                              >
                                <CheckCircle2 size={15} strokeWidth={2.7} />
                              </span>
                            )}
                            <img src={item.previewPath} alt={itemText.name} style={{ width: "100%", height: "100%", objectFit: "contain", imageRendering: "pixelated" }} />
                          </button>
                          <button
                            type="button"
                            onClick={() => openPreview(item.id)}
                            aria-label={`${itemText.name} · ${getMapPreviewBadge(item.id)}`}
                            style={{
                              position: "absolute",
                              right: 7,
                              bottom: 7,
                              zIndex: 3,
                              border: "none",
                              borderRadius: 999,
                              padding: "4px 7px",
                              background: "rgba(26,28,30,.72)",
                              color: "#fff",
                              fontSize: 8.5,
                              fontWeight: 900,
                              cursor: "pointer",
                            }}
                          >
                            {getMapPreviewBadge(item.id)}
                          </button>
                        </div>
                        <h3 style={{ margin: "0 0 5px", fontSize: 14, fontWeight: 950, color: "var(--text)" }}>{itemText.name}</h3>
                        <p style={{ margin: 0, minHeight: 36, color: "var(--heart-shop-muted-text)", fontSize: 10.5, lineHeight: 1.45, fontWeight: 650 }}>{itemText.description}</p>
                        <div style={{ color: "var(--heart-shop-price-text)", fontSize: 13, fontWeight: 950, margin: "10px 0 9px", textAlign: "center" }}>💛 {item.price}</div>
                        <div className={giftStyles.actions}>
                          <button type="button" onClick={() => { if (owned) { showOwnedItem(item); } else { openPurchase(item.id); } }} style={{ minHeight: 38, padding: "6px", border: owned ? "1px solid var(--border)" : "none", borderRadius: 13, background: owned ? "var(--bg3)" : "var(--heart-shop-action)", color: owned ? "var(--sage-dark)" : "var(--heart-shop-on-action)", fontSize: 11.5, fontWeight: 950, cursor: "pointer" }}>
                            {owned ? text.ownedButton : text.purchaseButton}
                          </button>
                          {renderGiftButton(item)}
                        </div>
                      </article>
                    );
                  })}
                </div>
              ) : (
                <div className="card" style={{ minHeight: 330, padding: "32px 24px", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", border: "1px dashed rgba(122,157,122,.34)", background: "var(--heart-shop-card-surface-quiet)" }}>
                  <PackageOpen size={35} style={{ marginBottom: 17, color: "var(--sage-dark)" }} />
                  <h3 style={{ margin: "0 0 9px", color: "var(--text)", fontSize: 18, fontWeight: 950 }}>{text.peaceArkComingSoonTitle}</h3>
                  <p style={{ margin: 0, maxWidth: 290, color: "var(--heart-shop-muted-text)", fontSize: 12.5, lineHeight: 1.65, fontWeight: 650 }}>{text.peaceArkComingSoonBody}</p>
                </div>
              )}
            </section>
          )}

          {activeTab === "character" && (
            <section style={{ flex: 1, minHeight: 0, margin: "0 -16px", display: "flex", flexDirection: "column", overflow: "hidden" }}>
              <div className="card" style={{ position: "relative", flexShrink: 0, margin: "0 16px", padding: "10px 16px", display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", border: "1px solid var(--heart-shop-card-border)", background: "var(--heart-shop-look-preview)" }}>
                <button
                  type="button"
                  onClick={() => setCharacterShopPreviewItemIds({})}
                  disabled={!hasCharacterShopPreview}
                  aria-label={profileText.restoreOutfitLabel}
                  title={profileText.restoreOutfitLabel}
                  style={{
                    position: "absolute",
                    top: 10,
                    right: 12,
                    zIndex: 1,
                    width: 34,
                    height: 34,
                    padding: 0,
                    borderRadius: 999,
                    border: hasCharacterShopPreview ? "1px solid rgba(122,157,122,.38)" : "1px solid var(--border)",
                    background: hasCharacterShopPreview ? "var(--heart-shop-reset-surface)" : "var(--heart-shop-reset-surface-muted)",
                    color: hasCharacterShopPreview ? "var(--sage-dark)" : "var(--heart-shop-muted-text)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    cursor: hasCharacterShopPreview ? "pointer" : "default",
                    opacity: hasCharacterShopPreview ? 1 : 0.45,
                  }}
                >
                  <RotateCcw size={18} strokeWidth={2.5} aria-hidden="true" />
                </button>
                <div style={{ borderRadius: 999, padding: "5px 10px", marginBottom: 4, background: "rgba(122,157,122,.12)", color: "var(--sage-dark)", fontSize: 10.5, fontWeight: 900 }}>{text.currentLookTitle}</div>
                <ProfileCharacterPreview avatarType={avatarType} alt={getRootsAvatarLabel(avatarType, lang)} layers={characterShopDisplayedLayers} forceSquareCanvas style={{ width: "clamp(120px,20dvh,180px)" }} />
              </div>

              <div role="tablist" aria-label={text.characterTab} style={{ flexShrink: 0, display: "flex", gap: 7, overflowX: "auto", padding: "2px 16px 8px", marginTop: 10, scrollbarWidth: "none", WebkitOverflowScrolling: "touch" }}>
                {characterCategories.map(category => {
                  const active = activeCharacterCategory === category.id;
                  return (
                    <button key={category.id} type="button" role="tab" aria-selected={active} onClick={() => setActiveCharacterCategory(category.id)} style={{ flex: "0 0 auto", minHeight: 36, padding: "7px 12px", borderRadius: 999, border: active ? "1px solid rgba(122,157,122,.36)" : "1px solid var(--border)", background: active ? "rgba(122,157,122,.14)" : "var(--bg2)", color: active ? "var(--sage-dark)" : "var(--text2)", fontSize: 11, fontWeight: 900, whiteSpace: "nowrap", cursor: "pointer" }}>
                      {category.label}
                    </button>
                  );
                })}
              </div>

              <div style={{ flex: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain", WebkitOverflowScrolling: "touch", padding: "0 16px calc(28px + env(safe-area-inset-bottom))" }}>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(2,minmax(0,1fr))", gap: 11 }}>
                  {activeCharacterCategory === "hair" && renderDefaultHairOption("shop")}
                  {visibleCharacterItems.map((item, index) => {
                    const itemText = getProfileCharacterItemText(item.id, lang);
                    const owned = ownedById.has(item.id);
                    const ownedItem = ownedById.get(item.id);
                    const isFreeBackground = item.slot === "background" && item.price === 0;
                    const isApplied = isFreeBackground && ownedItem?.isEnabled === true;
                    const previewOnly = item.requiresListing && !listings.available.has(item.id);
                    const isApplying = applyingFreeItemId === item.id;
                    const previewing = characterShopPreviewItemIds[characterEquipSlot(item.slot)] === item.id;
                    const previewLabel = `${profileText.previewLabel}: ${itemText.name}`;
                    return (
                      <article key={item.id} className="card" style={{ minWidth: 0, padding: "9px 9px 11px", display: "flex", flexDirection: "column", border: "1px solid var(--heart-shop-card-border)", background: "var(--heart-shop-card-surface)" }}>
                        <button
                          type="button"
                          onClick={() => applyOutfitPreview(item, "shop")}
                          aria-label={previewLabel}
                          title={previewLabel}
                          aria-pressed={previewing}
                          style={{
                            position: "relative",
                            width: "100%",
                            height: 176,
                            // Leave space for the NEW label above tall props.
                            padding: item.slot === "decoration" && listings.recent.has(item.id) ? "20px 12px 12px" : 12,
                            borderRadius: 18,
                            overflow: "hidden",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            background: previewing ? "var(--heart-shop-item-preview-active)" : "var(--heart-shop-item-preview)",
                            border: previewing ? "2px solid rgba(101,142,105,.62)" : "1px solid rgba(122,157,122,.17)",
                            marginBottom: 9,
                            cursor: "pointer",
                          }}
                        >
                          {listings.recent.has(item.id) && (
                            <span
                              aria-label={text.newLabel}
                              style={{
                                position: "absolute",
                                top: 7,
                                left: 7,
                                zIndex: 2,
                                borderRadius: 999,
                                padding: "4px 8px",
                                background: "#e87568",
                                color: "#fff",
                                boxShadow: "0 2px 7px rgba(71,41,35,.24)",
                                fontSize: 9,
                                lineHeight: 1,
                                fontWeight: 950,
                                letterSpacing: ".2px",
                              }}
                            >
                              {text.newLabel}
                            </span>
                          )}
                          <HeartShopItemArt
                            item={item}
                            alt={itemText.name}
                            maxWidth={145}
                            loading={index < 6 ? "eager" : "lazy"}
                          />
                        </button>
                        <h3 style={{ margin: "0 0 4px", minHeight: 34, fontSize: 12.5, lineHeight: 1.35, fontWeight: 950, color: "var(--text)" }}>{itemText.name}</h3>
                        <div style={{ color: isFreeBackground ? "var(--sage-dark)" : "var(--heart-shop-price-text)", fontSize: 12.5, fontWeight: 950, margin: "6px 0 8px", textAlign: "center" }}>
                          {isFreeBackground ? text.freeLabel : `💛 ${item.price}`}
                        </div>
                        <div className={giftStyles.actions}>
                          <button
                            type="button"
                            disabled={previewOnly || isApplying || restoringDefaultHair}
                            onClick={() => {
                              if (isFreeBackground) {
                                void applyFreeBackground(item);
                              } else if (owned) {
                                showOwnedItem(item);
                              } else {
                                openPurchase(item.id);
                              }
                            }}
                            style={{
                              minHeight: 38,
                              padding: "7px 6px",
                              border: owned || isApplied ? "1px solid var(--border)" : "none",
                              borderRadius: 13,
                              background: (owned && !isFreeBackground) || isApplied ? "var(--bg3)" : "var(--heart-shop-action)",
                              color: (owned && !isFreeBackground) || isApplied ? "var(--sage-dark)" : "var(--heart-shop-on-action)",
                              fontSize: 10.5,
                              lineHeight: 1.2,
                              fontWeight: 950,
                              cursor: isApplying ? "default" : "pointer",
                              opacity: isApplying ? 0.7 : 1,
                            }}
                          >
                            {previewOnly ? profileText.previewLabel : isFreeBackground
                              ? isApplying
                                ? text.applyingLabel
                                : isApplied
                                  ? text.appliedButton
                                  : text.applyButton
                              : owned
                                ? text.ownedButton
                                : text.purchaseButton}
                          </button>
                          {renderGiftButton(item)}
                        </div>
                      </article>
                    );
                  })}
                </div>
              </div>
            </section>
          )}

          {activeTab === "owned" && (
            <section>
              <div role="tablist" aria-label={text.ownedTab} className={giftStyles.tabs} style={{ display: "flex", gap: 6, padding: 4, marginBottom: 14, borderRadius: 16, background: "rgba(122,157,122,.07)", border: "1px solid rgba(122,157,122,.2)" }}>
                {(["character", "map"] as const).map(section => {
                  const active = activeOwnedSection === section;
                  return (
                    <button key={section} type="button" role="tab" aria-selected={active} onClick={() => setActiveOwnedSection(section)} style={{ minHeight: 42, padding: "8px 7px", borderRadius: 13, border: active ? "1px solid rgba(122,157,122,.34)" : "1px solid transparent", background: active ? "rgba(122,157,122,.14)" : "transparent", color: active ? "var(--sage-dark)" : "var(--text2)", fontSize: 11.5, fontWeight: 900, cursor: "pointer" }}>
                      {section === "character" ? text.characterOwnedTitle : text.mapOwnedTitle}
                    </button>
                  );
                })}
              </div>

              {loadingOwned ? (
                <div className="card" style={{ minHeight: 280, display: "flex", alignItems: "center", justifyContent: "center", gap: 9, color: "var(--heart-shop-muted-text)", fontSize: 13, fontWeight: 750 }}><Loader2 size={18} className="spin" />{text.loadingOwned}</div>
              ) : ownedItemsLoadFailed ? (
                <div className="card" role="alert" style={{ padding: 18, textAlign: "center" }}>
                  <p>{text.shopUnavailable}</p>
                  <button className={giftStyles.retry} type="button" onClick={() => setOwnedReload(n => n + 1)}>{giftText.retry}</button>
                </div>
              ) : activeOwnedSection === "character" && ownedCharacterItems.length === 0 && !otherAvatarGift ? (
                <div className="card" style={{ minHeight: 360, padding: "34px 22px", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", background: "var(--heart-shop-card-surface-empty)" }}>
                  <PackageOpen size={38} style={{ marginBottom: 18, color: "var(--sage-dark)" }} />
                  <h3 style={{ margin: "0 0 10px", color: "var(--text)", fontSize: 19, fontWeight: 950 }}>{text.ownedEmptyTitle}</h3>
                  <p style={{ margin: 0, maxWidth: 310, color: "var(--heart-shop-muted-text)", fontSize: 13, lineHeight: 1.65, fontWeight: 650 }}>{text.characterOwnedEmptyBody}</p>
                </div>
              ) : activeOwnedSection === "character" ? (
                <div className="card" style={{ padding: "0 14px 6px", background: "var(--heart-shop-card-surface-owned)" }}>
                  <div style={{ position: "relative", display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", padding: "10px 16px", borderRadius: 18, background: "var(--heart-shop-owned-preview)", marginBottom: 8 }}>
                    <button
                      type="button"
                      onClick={() => void restoreOwnedCharacterState()}
                      disabled={!canRestoreOwnedCharacterState || restoringCharacterState || restoringDefaultHair}
                      aria-label={text.restorePreviousLabel}
                      title={text.restorePreviousLabel}
                      style={{
                        position: "absolute",
                        top: 10,
                        right: 12,
                        zIndex: 1,
                        width: 34,
                        height: 34,
                        padding: 0,
                        borderRadius: 999,
                        border: canRestoreOwnedCharacterState ? "1px solid rgba(122,157,122,.38)" : "1px solid var(--border)",
                        background: canRestoreOwnedCharacterState ? "var(--heart-shop-reset-surface)" : "var(--heart-shop-reset-surface-muted)",
                        color: canRestoreOwnedCharacterState ? "var(--sage-dark)" : "var(--heart-shop-muted-text)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        cursor: canRestoreOwnedCharacterState && !restoringCharacterState ? "pointer" : "default",
                        opacity: canRestoreOwnedCharacterState ? 1 : 0.45,
                      }}
                    >
                      {restoringCharacterState
                        ? <Loader2 size={18} className="spin" aria-hidden="true" />
                        : <RotateCcw size={18} strokeWidth={2.5} aria-hidden="true" />}
                    </button>
                    <div style={{ borderRadius: 999, padding: "5px 10px", marginBottom: 4, background: "rgba(122,157,122,.12)", color: "var(--sage-dark)", fontSize: 10.5, fontWeight: 900 }}>{text.currentLookTitle}</div>
                    <ProfileCharacterPreview avatarType={avatarType} alt={getRootsAvatarLabel(avatarType, lang)} layers={ownedCharacterDisplayedLayers} forceSquareCanvas style={{ width: "clamp(120px,20dvh,180px)" }} />
                  </div>
                  <p style={{ margin: "4px 2px 10px", color: "var(--heart-shop-muted-text)", fontSize: 10.5, lineHeight: 1.5, fontWeight: 650 }}>{text.sameSlotHint}</p>
                  <div
                    role="tablist"
                    aria-label={text.characterOwnedTitle}
                    style={{
                      display: "flex",
                      gap: 7,
                      overflowX: "auto",
                      padding: "2px 0 9px",
                      scrollbarWidth: "none",
                      WebkitOverflowScrolling: "touch",
                    }}
                  >
                    {ownedCharacterCategories.map(category => {
                      const active = activeOwnedCharacterCategory === category.id;
                      return (
                        <button
                          key={category.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          ref={active ? ownedCategoryTab : undefined}
                          onClick={() => setActiveOwnedCharacterCategory(category.id)}
                          style={{
                            flex: "0 0 auto",
                            minHeight: 34,
                            padding: "6px 11px",
                            borderRadius: 999,
                            border: active ? "1px solid rgba(122,157,122,.36)" : "1px solid var(--border)",
                            background: active ? "rgba(122,157,122,.14)" : "var(--bg2)",
                            color: active ? "var(--sage-dark)" : "var(--text2)",
                            fontSize: 10.5,
                            fontWeight: 900,
                            whiteSpace: "nowrap",
                            cursor: "pointer",
                          }}
                        >
                          {category.label}
                        </button>
                      );
                    })}
                  </div>
                  {activeOwnedCharacterCategory === "hair" && renderDefaultHairOption("owned")}
                  {visibleOwnedCharacterItems.length === 0 && activeOwnedCharacterCategory !== "hair" ? (
                    <div style={{ minHeight: 150, padding: "26px 14px", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", color: "var(--heart-shop-muted-text)" }}>
                      <PackageOpen size={30} style={{ marginBottom: 10, color: "var(--sage-dark)" }} />
                      <strong style={{ color: "var(--text)", fontSize: 13, marginBottom: 5 }}>{profileText.emptyTitle}</strong>
                      <span style={{ fontSize: 11, lineHeight: 1.5, fontWeight: 650 }}>{profileText.emptyBody}</span>
                    </div>
                  ) : visibleOwnedCharacterItems.map((catalogItem, index) => {
                    const owned = ownedById.get(catalogItem.id)!;
                    const name = getProfileCharacterItemText(catalogItem.id, lang).name;
                    const previewing = ownedCharacterPreviewItemIds[characterEquipSlot(catalogItem.slot)] === catalogItem.id;
                    return (
                      <div key={owned.itemId} ref={owned.itemId === ownedTargetId ? ownedTargetRow : undefined}
                        className={owned.itemId === giftItemKey ? giftStyles.giftFocus : undefined}
                        style={{ minHeight: 72, display: "grid", gridTemplateColumns: "minmax(0,1fr) 76px", alignItems: "center", gap: 10, borderBottom: index < visibleOwnedCharacterItems.length - 1 ? "1px solid var(--border)" : "none" }}>
                        <button
                          type="button"
                          disabled={otherAvatarGift?.id === catalogItem.id}
                          onClick={() => applyOutfitPreview(catalogItem, "owned")}
                          aria-label={`${profileText.previewLabel}: ${name}`}
                          aria-pressed={previewing}
                          style={{
                            minWidth: 0,
                            minHeight: 68,
                            padding: 0,
                            border: "none",
                            background: previewing ? "rgba(122,157,122,.08)" : "transparent",
                            borderRadius: 11,
                            display: "grid",
                            gridTemplateColumns: "52px minmax(0,1fr)",
                            alignItems: "center",
                            gap: 10,
                            textAlign: "left",
                            cursor: "pointer",
                          }}
                        >
                          <div style={{ width: 50, height: 58, padding: 5, borderRadius: 10, border: previewing ? "2px solid rgba(122,157,122,.58)" : "1px solid var(--border)", background: "rgba(122,157,122,.06)", overflow: "hidden", display: "flex", alignItems: "center", justifyContent: "center" }}>
                            <HeartShopItemArt
                              item={catalogItem}
                              alt={name}
                              maxWidth={44}
                              maxHeight={catalogItem.rewardOnly ? 46 : undefined}
                              loading={index < 6 ? "eager" : "lazy"}
                            />
                          </div>
                          <span style={{ minWidth: 0, color: previewing ? "var(--sage-dark)" : "var(--text)", fontSize: 12, lineHeight: 1.35, fontWeight: 900 }}>{name}</span>
                        </button>
                        {otherAvatarGift?.id === catalogItem.id && otherAvatarGift.avatarType !== "shared" ? (
                          <span style={{ color: "var(--text2)", textAlign: "center", fontSize: 12 }}>{getRootsAvatarLabel(otherAvatarGift.avatarType, lang)}</span>
                        ) : <HeartShopToggleSwitch
                          enabled={enabledOwnedCharacterItemIds.includes(catalogItem.id)}
                          loading={restoringDefaultHair || restoringCharacterState || togglingItemId === owned.itemId}
                          enabledLabel={text.enabledLabel}
                          disabledLabel={text.disabledLabel}
                          ariaLabel={name}
                          onChange={enabled => void toggleOwnedItem(owned, enabled)}
                        />}
                      </div>
                    );
                  })}
                </div>
              ) : ownedMapItems.length === 0 ? (
                <div className="card" style={{ minHeight: 360, padding: "34px 22px", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", background: "var(--heart-shop-card-surface-empty)" }}>
                  <PackageOpen size={38} style={{ marginBottom: 18, color: "var(--sage-dark)" }} />
                  <h3 style={{ margin: "0 0 10px", color: "var(--text)", fontSize: 19, fontWeight: 950 }}>{text.ownedEmptyTitle}</h3>
                  <p style={{ margin: 0, maxWidth: 310, color: "var(--heart-shop-muted-text)", fontSize: 13, lineHeight: 1.65, fontWeight: 650 }}>{text.ownedEmptyBody}</p>
                </div>
              ) : (
                <div>
                  <p style={{ margin: "0 2px 10px", color: "var(--text2)", fontSize: 11.5, lineHeight: 1.5, fontWeight: 700 }}>{text.ownedIntro}</p>
                  <div className="card" style={{ padding: "6px 14px", background: "var(--heart-shop-card-surface-owned)" }}>
                    {ownedMapItems.map((catalogItem, index) => {
                      const owned = ownedById.get(catalogItem.id)!;
                      return (
                        <div
                          key={owned.itemId}
                          ref={owned.itemId === ownedTargetId ? ownedTargetRow : undefined}
                          className={owned.itemId === giftItemKey ? giftStyles.giftFocus : undefined}
                          style={{
                            minHeight: 82,
                            display: "grid",
                            gridTemplateColumns: "minmax(0,1fr) 76px",
                            alignItems: "center",
                            gap: 11,
                            borderBottom: index < ownedMapItems.length - 1 ? "1px solid var(--border)" : "none",
                          }}
                        >
                          <div
                            style={{
                              minWidth: 0,
                              minHeight: 76,
                              display: "grid",
                              gridTemplateColumns: "64px minmax(0,1fr)",
                              alignItems: "center",
                              gap: 11,
                            }}
                          >
                            <div
                              style={{
                                width: 60,
                                height: 60,
                                padding: 5,
                                borderRadius: 12,
                                border: "1px solid rgba(122,157,122,.18)",
                                background: "var(--heart-shop-preview-surface)",
                                overflow: "hidden",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                              }}
                            >
                              <img
                                src={catalogItem.previewPath}
                                alt={text.items[catalogItem.id].name}
                                draggable={false}
                                style={{
                                  width: "100%",
                                  height: "100%",
                                  objectFit: "contain",
                                  imageRendering: "pixelated",
                                  userSelect: "none",
                                  pointerEvents: "none",
                                }}
                              />
                            </div>
                            <div style={{ minWidth: 0 }}>
                              <div style={{ color: "var(--text)", fontSize: 13, lineHeight: 1.35, fontWeight: 900 }}>
                                {text.items[catalogItem.id].name}
                              </div>
                              <div style={{ marginTop: 3, color: "var(--heart-shop-muted-text)", fontSize: 9.8, lineHeight: 1.4, fontWeight: 650 }}>
                                {text.items[catalogItem.id].description}
                              </div>
                            </div>
                          </div>
                          <HeartShopToggleSwitch
                            enabled={owned.isEnabled}
                            loading={togglingItemId === owned.itemId}
                            enabledLabel={text.enabledLabel}
                            disabledLabel={text.disabledLabel}
                            ariaLabel={text.items[catalogItem.id].name}
                            onChange={() => void toggleOwnedItem(owned)}
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </section>
          )}
        </main>
      </div>

      {previewItem && (
        <div role="presentation" data-shop-backdrop="preview" onClick={closeTopLayer} style={{ position: "fixed", inset: 0, zIndex: 538, display: "flex", alignItems: "center", justifyContent: "center", padding: 22, background: "rgba(28,29,30,.58)", backdropFilter: "blur(5px)" }}>
          <div role="dialog" aria-modal="true" aria-label={`${isHeartShopMapCatalogItem(previewItem) ? getMapPreviewTitle(previewItem.id) : text.characterPreviewTitle}: ${getItemName(previewItem)}`} onClick={event => event.stopPropagation()} style={{ width: "100%", maxWidth: 360, maxHeight: "calc(100dvh - 44px)", overflowY: "auto", borderRadius: 28, background: "var(--bg2)", border: "1px solid rgba(122,157,122,.28)", boxShadow: "0 24px 70px rgba(0,0,0,.3)", padding: "20px 18px 18px", textAlign: "center" }}>
            <div style={{ display: "inline-flex", borderRadius: 999, background: "rgba(122,157,122,.12)", color: "var(--sage-dark)", padding: "5px 9px", fontSize: 10, fontWeight: 900, marginBottom: 8 }}>{isHeartShopMapCatalogItem(previewItem) ? getMapPreviewTitle(previewItem.id) : text.characterPreviewTitle}</div>
            <div style={{ minHeight: isHeartShopCharacterCatalogItem(previewItem) ? 248 : 180, display: "flex", alignItems: "center", justifyContent: "center", marginBottom: 4 }}>{renderDialogVisual(previewItem)}</div>
            <h3 style={{ margin: "0 0 8px", color: "var(--text)", fontSize: 20, lineHeight: 1.35, fontWeight: 950 }}>{getItemName(previewItem)}</h3>
            <p style={{ margin: "0 auto", maxWidth: 310, color: "var(--text2)", fontSize: 13, lineHeight: 1.65, fontWeight: 650 }}>{getItemDescription(previewItem)}</p>
            <div style={{ marginTop: 12, color: "var(--heart-shop-price-text)", fontSize: 16, fontWeight: 950 }}>💛 {previewItem.price}</div>
            <div className={giftStyles.actions} style={{ marginTop: 18 }}>
              <button type="button" onClick={closeTopLayer} style={{ minHeight: 46, borderRadius: 15, border: "1px solid var(--border)", background: "var(--bg3)", color: "var(--text2)", fontSize: 12.5, fontWeight: 900, cursor: "pointer" }}>{text.closePreviewButton}</button>
              <button type="button" onClick={() => { if (ownedById.has(previewItem.id)) { showOwnedItem(previewItem); closeTopLayer(); } else { openPurchaseFromPreview(previewItem.id); } }} style={{ minHeight: 46, borderRadius: 15, border: ownedById.has(previewItem.id) ? "1px solid var(--border)" : "none", background: ownedById.has(previewItem.id) ? "var(--bg3)" : "var(--heart-shop-action)", color: ownedById.has(previewItem.id) ? "var(--sage-dark)" : "var(--heart-shop-on-action)", fontSize: 12.5, fontWeight: 950, cursor: "pointer" }}>
                {ownedById.has(previewItem.id) ? text.ownedButton : text.purchaseButton}
              </button>
              {renderGiftButton(previewItem, true)}
            </div>
          </div>
        </div>
      )}

      {giftItem && (
        <HeartShopGiftDialog key={giftItem.id} itemKey={giftItem.id} itemName={getItemName(giftItem)} price={giftItem.price} lang={lang}
          visual={<HeartShopItemArt item={giftItem} alt="" />}
          onClose={closeTopLayer} onBusy={busy => { sendingGift.current = busy; }}
          onBalanceChange={balance => { setLocalBalance(balance); onHeartBalanceChange?.(balance); }} />
      )}

      {selectedItem && (
        <div role="presentation" data-shop-backdrop="purchase" onClick={() => { if (!purchasing) closeTopLayer(); }} style={{ position: "fixed", inset: 0, zIndex: 540, display: "flex", alignItems: "center", justifyContent: "center", padding: 22, background: "rgba(28,29,30,.58)", backdropFilter: "blur(5px)" }}>
          <div role="dialog" aria-modal="true" aria-label={isHeartShopMapCatalogItem(selectedItem) ? text.items[selectedItem.id].purchaseTitle : text.characterPurchaseTitle} onClick={event => event.stopPropagation()} style={{ width: "100%", maxWidth: 360, maxHeight: "calc(100dvh - 44px)", overflowY: "auto", borderRadius: 28, background: "var(--bg2)", border: "1px solid rgba(232,197,71,.3)", boxShadow: "0 24px 70px rgba(0,0,0,.3)", padding: "22px 18px 18px", textAlign: "center" }}>
            <div style={{ minHeight: isHeartShopCharacterCatalogItem(selectedItem) ? 210 : 170, display: "flex", alignItems: "center", justifyContent: "center", marginBottom: 8 }}>{renderPurchaseDialogVisual(selectedItem)}</div>
            <h3 style={{ margin: "0 0 12px", color: "var(--text)", fontSize: 20, lineHeight: 1.45, fontWeight: 950 }}>{isHeartShopMapCatalogItem(selectedItem) ? text.items[selectedItem.id].purchaseTitle : text.characterPurchaseTitle}</h3>
            <p style={{ margin: "0 auto", maxWidth: 310, color: "var(--text2)", fontSize: 13, lineHeight: 1.65, fontWeight: 650 }}>{isHeartShopMapCatalogItem(selectedItem) ? text.items[selectedItem.id].purchaseBody : formatHeartShopText(text.characterPurchaseBody, { price: selectedItem.price })}</p>
            {purchaseError && <p style={{ margin: "13px 0 0", color: "#c85b55", fontSize: 12, lineHeight: 1.5, fontWeight: 850 }}>{purchaseError}</p>}
            <div className={giftStyles.actions} style={{ gap: 9, marginTop: 20 }}>
              <button type="button" onClick={closeTopLayer} disabled={purchasing} style={{ minHeight: 46, borderRadius: 15, border: "1px solid var(--border)", background: "var(--bg3)", color: "var(--text2)", fontSize: 12.5, fontWeight: 900, cursor: purchasing ? "default" : "pointer" }}>{text.cancelButton}</button>
              <button type="button" onClick={() => void confirmPurchase()} disabled={purchasing} style={{ minHeight: 46, borderRadius: 15, border: "none", background: "var(--heart-shop-action)", color: "var(--heart-shop-on-action)", fontSize: 12.5, fontWeight: 950, cursor: purchasing ? "default" : "pointer", opacity: purchasing ? .7 : 1 }}>
                {purchasing ? text.purchasingLabel : formatHeartShopText(text.purchaseAction, { price: selectedItem.price })}
              </button>
            </div>
          </div>
        </div>
      )}

      {completedItem && (
        <div role="presentation" data-shop-backdrop="complete" style={{ position: "fixed", inset: 0, zIndex: 545, display: "flex", alignItems: "center", justifyContent: "center", padding: 22, background: "rgba(28,29,30,.58)", backdropFilter: "blur(5px)" }}>
          <div role="dialog" aria-modal="true" aria-label={isHeartShopMapCatalogItem(completedItem) ? text.items[completedItem.id].completeTitle : text.characterCompleteTitle} style={{ width: "100%", maxWidth: 360, maxHeight: "calc(100dvh - 44px)", overflowY: "auto", borderRadius: 28, background: "var(--bg2)", border: "1px solid rgba(232,197,71,.34)", boxShadow: "0 24px 70px rgba(0,0,0,.3)", padding: "22px 18px 18px", textAlign: "center" }}>
            <div style={{ width: 58, height: 58, borderRadius: "50%", margin: "0 auto 6px", background: "rgba(122,157,122,.14)", display: "flex", alignItems: "center", justifyContent: "center", color: "var(--sage-dark)" }}><CheckCircle2 size={31} /></div>
            <div style={{ minHeight: isHeartShopCharacterCatalogItem(completedItem) ? 248 : 165, display: "flex", alignItems: "center", justifyContent: "center", marginBottom: 4 }}>{renderDialogVisual(completedItem)}</div>
            <h3 style={{ margin: "0 0 12px", color: "var(--text)", fontSize: 20, lineHeight: 1.45, fontWeight: 950 }}>{isHeartShopMapCatalogItem(completedItem) ? text.items[completedItem.id].completeTitle : text.characterCompleteTitle}</h3>
            <p style={{ margin: "0 auto", maxWidth: 310, color: "var(--text2)", fontSize: 13, lineHeight: 1.65, fontWeight: 650 }}>{isHeartShopMapCatalogItem(completedItem) ? text.items[completedItem.id].completeBody : text.characterCompleteBody}</p>
            <div className={giftStyles.actions} style={{ gap: 9, marginTop: 20 }}>
              <button type="button" onClick={closeTopLayer} style={{ minHeight: 46, borderRadius: 15, border: "1px solid var(--border)", background: "var(--bg3)", color: "var(--text2)", fontSize: 12, fontWeight: 900, cursor: "pointer" }}>{text.continueShoppingButton}</button>
              <button type="button" onClick={() => { showOwnedItem(completedItem); closeTopLayer(); }} style={{ minHeight: 46, borderRadius: 15, border: "none", background: "var(--heart-shop-action)", color: "var(--heart-shop-on-action)", fontSize: 12, fontWeight: 950, cursor: "pointer" }}>{text.viewOwnedButton}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
