import { normalizeRootsAvatarType, type RootsAvatarType } from "@/lib/avatar";
import type { HeartShopCharacterSlot } from "@/lib/heartShopItems";

export const PROFILE_CHARACTER_CANVAS = {
  width: 1086,
  height: 1448,
} as const;

export type ProfileCharacterSlot = HeartShopCharacterSlot;

export type ProfileCharacterLayer = {
  id: string;
  src: string;
  slot: ProfileCharacterSlot;
  zIndex?: number;
  compatibleAvatarTypes?: readonly RootsAvatarType[];
};

// Refresh only the five approved replacement pets; existing owners keep IDs
// and equipment, while both live layers and saved avatars reload the artwork.
export function getProfileCharacterPetAssetVersion(layerId: string): string | null {
  return layerId === "shared_pet_10" || layerId === "shared_pet_11" || layerId === "shared_pet_12"
    || layerId === "shared_pet_13" || layerId === "shared_pet_14"
    ? "20261213_donki_chichi_v1"
    : null;
}

// Share sizing, visible foot anchors and depth between previews and saved images.
// Donki and Chichi stand close to the player, behind the body, clothes and bags.
export function getProfileCharacterPetLayout(
  layerId: string,
) {
  if (layerId === "shared_pet_05") {
    return {
      scale: 1.8,
      shiftX: 45,
      groundY: 1246, // Visible hooves; faint alpha extends another 22 pixels below.
      behindCharacter: true,
      requiresSquareCanvas: true,
      version: "20260911_v3",
    };
  }
  if (layerId === "shared_pet_06") {
    return {
      scale: 1.5,
      shiftX: 65,
      groundY: 1268,
      behindCharacter: true,
      requiresSquareCanvas: true,
      version: "20260911_v3",
    };
  }
  return {
    scale: 1.2,
    shiftX: 65,
    groundY: 1268,
    behindCharacter: false,
    requiresSquareCanvas: false,
    version: getProfileCharacterPetAssetVersion(layerId) ?? "20260808_v1",
  };
}

// Floor-standing decorations share the original right-side pet position and
// keep their own equip slot. Draw them behind pets without moving the pets.
export function getProfileCharacterLayerLayout(
  layer: Pick<ProfileCharacterLayer, "id" | "slot">,
) {
  if (layer.slot === "pet") return getProfileCharacterPetLayout(layer.id);
  if (layer.slot === "decoration") {
    const isAdventTree = layer.id === "advent_2026_tree";
    // The full-size piano and desk extend beyond the right edge of the
    // 1086px character layer. Use the existing wide compositing path.
    const isWideProp = layer.id === "shared_decoration_02" || layer.id === "shared_decoration_03";
    return {
      scale: isAdventTree ? 1.44 : 1.2,
      // Preserve the tree's visible bottom center while increasing size 20%.
      shiftX: isAdventTree ? 37.4 : 65,
      groundY: 1268,
      behindCharacter: true,
      requiresSquareCanvas: isAdventTree || isWideProp,
      version: isAdventTree ? "20261212_tree_v3"
        : isWideProp ? "20261231_decoration_wide_v1" : "20261212_decoration_v2",
    };
  }
  return null;
}

export function getProfileCharacterBaseImageSrc(
  avatarType: unknown,
  layers: readonly ProfileCharacterLayer[] = [],
): string {
  const normalizedAvatarType = normalizeRootsAvatarType(avatarType);
  // Same selection rule for the live preview and saved avatar. Hair images are
  // complete bases generated offline, so never draw them again as foregrounds.
  const hair = filterProfileCharacterLayers(layers, normalizedAvatarType)
    .filter(layer => layer.slot === "hair")
    .at(-1);
  if (hair) return hair.src;
  return normalizedAvatarType === "rootswoman"
    ? "/images/profile-characters/rootswoman-profile.webp"
    : "/images/profile-characters/rootsman-profile.webp";
}

export function filterProfileCharacterLayers(
  layers: readonly ProfileCharacterLayer[],
  avatarType: unknown,
): ProfileCharacterLayer[] {
  const normalizedAvatarType = normalizeRootsAvatarType(avatarType);
  return layers
    .filter(layer => !layer.compatibleAvatarTypes || layer.compatibleAvatarTypes.includes(normalizedAvatarType))
    .sort((a, b) => (a.zIndex ?? 10) - (b.zIndex ?? 10));
}
