import { Capacitor } from "@capacitor/core";
import type { Lang } from "@/lib/i18n";
import { downloadWordCard } from "@/lib/wordCardImage";
import { hasNativeWordCardExport, nativeWordCardExport, wordCardExportErrorCode, wordCardImagePayload } from "@/lib/wordCardNativeExport";

export type AdventWordCardSaveResult =
  | "photos" | "files" | "download-started" | "cancelled"
  | "permission-denied" | "update-required" | "busy" | "failed";

const MAX_IMAGE_BYTES = 16 * 1024 * 1024;
const PREPARE_TIMEOUT_MS = 15_000;

/** Existing native exports accept PNG. Keep the public WebP unchanged and
 * convert only the image being saved, at its original size, on this device. */
async function nativeCardFile(file: File, day: number, lang: Lang): Promise<File> {
  if (!Number.isInteger(day) || day < 1 || day > 24
    || !["ko", "en", "de", "fr", "es"].includes(lang)
    || file.type !== "image/webp" || file.size <= 0 || file.size > MAX_IMAGE_BYTES) {
    throw new Error("INVALID_ADVENT_CARD");
  }
  const url = URL.createObjectURL(file);
  const image = new Image();
  const canvas = document.createElement("canvas");
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("CARD_DECODE_TIMEOUT")), PREPARE_TIMEOUT_MS);
      image.onload = () => { clearTimeout(timer); resolve(); };
      image.onerror = () => { clearTimeout(timer); reject(new Error("CARD_DECODE_FAILED")); };
      try { image.src = url; }
      catch (error) { clearTimeout(timer); reject(error); }
    });
    const width = image.naturalWidth;
    const height = image.naturalHeight;
    if (!width || !height || width > 4096 || height > 14000 || width * height > 60_000_000) {
      throw new Error("INVALID_ADVENT_CARD_SIZE");
    }
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("CARD_CANVAS_UNAVAILABLE");
    context.drawImage(image, 0, 0, width, height);
    const png = await new Promise<Blob>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("CARD_ENCODE_TIMEOUT")), PREPARE_TIMEOUT_MS);
      try {
        canvas.toBlob(blob => {
          clearTimeout(timer);
          if (blob?.type === "image/png" && blob.size > 0 && blob.size <= MAX_IMAGE_BYTES) resolve(blob);
          else reject(new Error("CARD_ENCODE_FAILED"));
        }, "image/png");
      } catch (error) {
        clearTimeout(timer);
        reject(error);
      }
    });
    return new File([png], `Christian-Roots-2026-12-${String(day).padStart(2, "0")}-${lang}.png`, { type: "image/png" });
  } finally {
    image.onload = null;
    image.onerror = null;
    URL.revokeObjectURL(url);
    canvas.width = 0;
    canvas.height = 0;
  }
}

/** Save only: the Advent share button and shared download helpers stay intact. */
export async function saveAdventWordCard(file: File, day: number, lang: Lang): Promise<AdventWordCardSaveResult> {
  try {
    if (!Capacitor.isNativePlatform()) {
      // Start the browser download in the tap's call stack, before any await.
      downloadWordCard(file);
      return "download-started";
    }
    if (!hasNativeWordCardExport()) return "update-required";
    const png = await nativeCardFile(file, day, lang);
    const result = await nativeWordCardExport.saveImage(await wordCardImagePayload(png));
    return result?.destination === "photos" || result?.destination === "files" ? result.destination : "failed";
  } catch (error) {
    const code = wordCardExportErrorCode(error);
    if (code === "CANCELLED") return "cancelled";
    if (code === "PHOTO_PERMISSION_DENIED") return "permission-denied";
    if (code === "UNIMPLEMENTED" || code === "UNAVAILABLE") return "update-required";
    if (code === "EXPORT_BUSY") return "busy";
    return "failed";
  }
}
