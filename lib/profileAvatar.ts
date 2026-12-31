import { normalizeRootsAvatarType, type RootsAvatarType } from "@/lib/avatar";
import { getProfileCharacterLayersForItemIds } from "@/lib/heartShopCatalog";
import type { HeartShopItemId } from "@/lib/heartShopItems";
import {
  PROFILE_CHARACTER_CANVAS,
  getProfileCharacterBaseImageSrc,
  getProfileCharacterPetLayout,
  getProfileCharacterLayerLayout,
  type ProfileCharacterLayer,
} from "@/lib/profileCharacter";

export type ProfileAvatarMode = "photo" | "character";

type SaveProfileAvatarDisplayOptions = {
  mode: ProfileAvatarMode;
  effectiveAvatarUrl: string | null;
  photoUrl: string | null;
  characterSignature?: string | null;
  avatarType?: RootsAvatarType | null;
};

const PROFILE_CHARACTER_AVATAR_ASSET_VERSION = "20260722_v1";
const PROFILE_AVATAR_OUTPUT_SIZE = 640;
const PROFILE_CHARACTER_AVATAR_MAX_SIZE = 2 * 1024 * 1024;
const PROFILE_CHARACTER_IMAGE_TIMEOUT_MS = 15000;
const JESUS_PHOTO_CHARACTER_RENDER_LEFT_PERCENT = -8;

// Keep these values aligned with ProfileCharacterPreview so the saved square
// avatar matches the live character preview exactly.
const PET_LAYER_ORIGIN_X = 700;
const BASE_CHARACTER_GROUND_Y: Record<RootsAvatarType, number> = {
  rootsman: 1329,
  rootswoman: 1260,
};
const ROOTSMAN_SHOES_GROUND_Y = 1361;
const ROOTSWOMAN_SHOES_GROUND_Y: Readonly<Record<string, number>> = {
  rootswoman_shoes_01: 1333,
  rootswoman_shoes_02: 1303,
  rootswoman_shoes_03: 1333,
  rootswoman_shoes_04: 1333,
  rootswoman_shoes_05: 1333,
  rootswoman_shoes_06: 1303,
  rootswoman_shoes_07: 1331,
  rootswoman_shoes_08: 1322,
  rootswoman_shoes_09: 1339,
  rootswoman_shoes_10: 1338,
  rootswoman_shoes_11: 1334,
  rootswoman_shoes_12: 1304,
};

function getCharacterGroundY(
  avatarType: RootsAvatarType,
  layers: readonly ProfileCharacterLayer[],
) {
  const shoesLayer = layers.find(layer => layer.slot === "shoes");
  if (!shoesLayer) return BASE_CHARACTER_GROUND_Y[avatarType];
  if (avatarType === "rootsman") return ROOTSMAN_SHOES_GROUND_Y;
  return ROOTSWOMAN_SHOES_GROUND_Y[shoesLayer.id] ?? 1333;
}

function drawCharacterLayer(
  context: CanvasRenderingContext2D,
  image: HTMLImageElement,
  layer: ProfileCharacterLayer,
  avatarType: RootsAvatarType,
  layers: readonly ProfileCharacterLayer[],
) {
  context.save();
  const layout = getProfileCharacterLayerLayout(layer);
  if (layout) {
    const { scale, shiftX, groundY } = layout;
    const groundShiftY = getCharacterGroundY(avatarType, layers) - groundY;
    context.translate(shiftX, groundShiftY);
    context.translate(PET_LAYER_ORIGIN_X, groundY);
    context.scale(scale, scale);
    context.translate(-PET_LAYER_ORIGIN_X, -groundY);
  }
  context.drawImage(
    image,
    0,
    0,
    PROFILE_CHARACTER_CANVAS.width,
    PROFILE_CHARACTER_CANVAS.height,
  );
  context.restore();
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.decoding = "async";
    const cleanup = () => {
      clearTimeout(timer);
      image.onload = null;
      image.onerror = null;
    };
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error(`Profile character image load timed out: ${src}`));
    }, PROFILE_CHARACTER_IMAGE_TIMEOUT_MS);
    image.onload = () => {
      cleanup();
      resolve(image);
    };
    image.onerror = () => {
      cleanup();
      reject(new Error(`Could not load profile character image: ${src}`));
    };
    image.src = src;
  });
}

function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => {
      if (blob) resolve(blob);
      else reject(new Error("Could not create profile character image."));
    }, "image/png");
  });
}

function getSquareProfileBackgroundAsset(layer: ProfileCharacterLayer) {
  if (layer.slot !== "background") return null;

  // Use the same catalog asset as the live preview. The retired PNG paths for
  // backgrounds 01–14 are not shipped; all current backgrounds use WebP.
  const version = new URLSearchParams(layer.src.split("?")[1] ?? "").get("v")
    ?? PROFILE_CHARACTER_AVATAR_ASSET_VERSION;
  return { src: layer.src, version };
}

export function getProfileCharacterAvatarSignature(
  avatarType: unknown,
  itemIds: readonly HeartShopItemId[],
) {
  const normalizedAvatarType = normalizeRootsAvatarType(avatarType);
  const layers = getProfileCharacterLayersForItemIds(itemIds, normalizedAvatarType)
    .sort((a, b) => (a.zIndex ?? 10) - (b.zIndex ?? 10));
  const layerIds = layers.map(layer => layer.id).sort();
  const squareBackgroundAsset = layers
    .filter(layer => (layer.zIndex ?? 10) < 0)
    .map(layer => getSquareProfileBackgroundAsset(layer))
    .filter((asset): asset is NonNullable<typeof asset> => Boolean(asset))
    .at(-1) ?? null;
  const petLayer = layers.find(layer => layer.slot === "pet");
  const decorationLayer = layers.find(layer => layer.slot === "decoration");
  const decorationVersion = decorationLayer && getProfileCharacterLayerLayout(decorationLayer)?.version;
  const hairLayer = layers.find(layer => layer.slot === "hair");
  const hairVersion = hairLayer
    ? new URLSearchParams(hairLayer.src.split("?")[1] ?? "").get("v") : null;
  // Sorted item IDs alone cannot detect a change in drawing order.
  const headsetOverHat = layers.some(layer => layer.slot === "headset")
    && layers.some(layer => layer.slot === "headwear");
  const assetVersion = [
    PROFILE_CHARACTER_AVATAR_ASSET_VERSION,
    ...(squareBackgroundAsset ? [squareBackgroundAsset.version] : []),
    ...(petLayer ? [getProfileCharacterPetLayout(petLayer.id).version] : []),
    ...(decorationVersion ? [decorationVersion] : []),
    ...(hairVersion ? [`hair-${hairVersion}`] : []),
    ...(headsetOverHat ? ["headset-over-hat-v1"] : []),
  ].join(":");
  return [assetVersion, normalizedAvatarType, ...layerIds].join(":");
}

export async function createProfileCharacterAvatarBlob(
  avatarType: unknown,
  itemIds: readonly HeartShopItemId[],
) {
  if (typeof document === "undefined") {
    throw new Error("Profile character images can only be created in the app.");
  }

  const normalizedAvatarType = normalizeRootsAvatarType(avatarType);
  const layers = getProfileCharacterLayersForItemIds(itemIds, normalizedAvatarType)
    .sort((a, b) => (a.zIndex ?? 10) - (b.zIndex ?? 10));
  const backgroundLayers = layers.filter(layer => (layer.zIndex ?? 10) < 0);
  const foregroundLayers = layers.filter(layer => layer.slot !== "hair" && (layer.zIndex ?? 10) >= 0);
  const selectedBackgroundLayer = backgroundLayers[backgroundLayers.length - 1] ?? null;
  const squareBackgroundAsset = selectedBackgroundLayer
    ? getSquareProfileBackgroundAsset(selectedBackgroundLayer)
    : null;
  const [squareBackgroundImage, characterImages] = await Promise.all([
    squareBackgroundAsset ? loadImage(squareBackgroundAsset.src) : Promise.resolve(null),
    Promise.all([
      getProfileCharacterBaseImageSrc(normalizedAvatarType, layers),
      ...foregroundLayers.map(layer => layer.src),
    ].map(loadImage)),
  ]);

  const characterCanvas = document.createElement("canvas");
  const hasWidePet = foregroundLayers.some(layer =>
    getProfileCharacterLayerLayout(layer)?.requiresSquareCanvas,
  );
  // Retain the native character scale and leave drawable space on the right
  // for larger pets; the final square canvas remains the clipping boundary.
  characterCanvas.width = hasWidePet
    ? PROFILE_CHARACTER_CANVAS.height
    : PROFILE_CHARACTER_CANVAS.width;
  characterCanvas.height = PROFILE_CHARACTER_CANVAS.height;
  const characterContext = characterCanvas.getContext("2d");
  if (!characterContext) throw new Error("Could not prepare the profile character canvas.");
  characterContext.imageSmoothingEnabled = false;
  const [baseCharacterImage, ...foregroundImages] = characterImages;
  const drawLayers = (behindCharacter: boolean) => {
    foregroundLayers.forEach((layer, index) => {
      const isBehindCharacter = Boolean(getProfileCharacterLayerLayout(layer)?.behindCharacter);
      if (isBehindCharacter !== behindCharacter) return;
      const image = foregroundImages[index];
      if (!image) return;
      drawCharacterLayer(
        characterContext,
        image,
        layer,
        normalizedAvatarType,
        foregroundLayers,
      );
    });
  };
  drawLayers(true);
  characterContext.drawImage(
    baseCharacterImage,
    0,
    0,
    PROFILE_CHARACTER_CANVAS.width,
    PROFILE_CHARACTER_CANVAS.height,
  );
  drawLayers(false);

  const outputCanvas = document.createElement("canvas");
  outputCanvas.width = PROFILE_AVATAR_OUTPUT_SIZE;
  outputCanvas.height = PROFILE_AVATAR_OUTPUT_SIZE;
  const outputContext = outputCanvas.getContext("2d");
  if (!outputContext) throw new Error("Could not prepare the profile avatar canvas.");

  outputContext.imageSmoothingEnabled = false;
  if (squareBackgroundImage) {
    outputContext.drawImage(
      squareBackgroundImage,
      0,
      0,
      PROFILE_AVATAR_OUTPUT_SIZE,
      PROFILE_AVATAR_OUTPUT_SIZE,
    );
  } else {
    const background = outputContext.createRadialGradient(320, 235, 45, 320, 320, 450);
    background.addColorStop(0, "#fffdf8");
    background.addColorStop(0.72, "#f4f5ed");
    background.addColorStop(1, "#e8efe3");
    outputContext.fillStyle = background;
    outputContext.fillRect(0, 0, PROFILE_AVATAR_OUTPUT_SIZE, PROFILE_AVATAR_OUTPUT_SIZE);
  }

  const renderHeight = 620;
  const renderWidth = renderHeight * (PROFILE_CHARACTER_CANVAS.width / PROFILE_CHARACTER_CANVAS.height);
  const renderLeft = selectedBackgroundLayer?.id === "shared_background_15"
    ? (JESUS_PHOTO_CHARACTER_RENDER_LEFT_PERCENT / 100) * PROFILE_AVATAR_OUTPUT_SIZE
    : (PROFILE_AVATAR_OUTPUT_SIZE - renderWidth) / 2;
  outputContext.drawImage(
    characterCanvas,
    renderLeft,
    10,
    renderHeight * (characterCanvas.width / characterCanvas.height),
    renderHeight,
  );

  const blob = await canvasToPngBlob(outputCanvas);
  if (blob.size > PROFILE_CHARACTER_AVATAR_MAX_SIZE) {
    throw new Error("Profile character image exceeds the 2 MB upload limit.");
  }
  return blob;
}

export async function uploadProfileCharacterAvatar(
  supabase: any,
  userId: string,
  avatarType: unknown,
  itemIds: readonly HeartShopItemId[],
) {
  const normalizedAvatarType = normalizeRootsAvatarType(avatarType);
  const signature = getProfileCharacterAvatarSignature(normalizedAvatarType, itemIds);
  const blob = await createProfileCharacterAvatarBlob(normalizedAvatarType, itemIds);
  const path = `${userId}/character-avatar.png`;
  const { error } = await supabase.storage
    .from("avatars")
    .upload(path, blob, { upsert: true, contentType: "image/png", cacheControl: "3600" });
  if (error) throw error;

  const { data: { publicUrl } } = supabase.storage.from("avatars").getPublicUrl(path);
  return {
    avatarUrl: `${publicUrl}?t=${Date.now()}`,
    signature,
  };
}

export async function saveProfileAvatarDisplay(
  supabase: any,
  options: SaveProfileAvatarDisplayOptions,
) {
  const { data, error } = await supabase.rpc("set_profile_avatar_display", {
    p_mode: options.mode,
    p_effective_avatar_url: options.effectiveAvatarUrl,
    p_photo_url: options.photoUrl,
    p_character_signature: options.characterSignature ?? null,
    p_avatar_type: options.avatarType ?? null,
  });
  if (error) throw error;
  if (!data || data.updated !== true) {
    throw new Error(data?.reason ?? "Could not save the profile avatar display.");
  }
  return data;
}
