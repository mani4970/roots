import { Capacitor } from "@capacitor/core";
import { Share } from "@capacitor/share";
import { getBibleCopyrightInfo } from "@/lib/bibleCopyright";
import { TRANSLATION_LANG } from "@/lib/bibleData";
import { isLang, type Lang } from "@/lib/i18n";
import { downloadWordCard, supportsWordCardShare } from "@/lib/wordCardImage";
import {
  hasNativeWordCardExport, nativeWordCardExport, wordCardExportErrorCode, wordCardImagePayload,
} from "@/lib/wordCardNativeExport";
import type { YearVerseClaim } from "@/lib/yearVerse2027";
import type { YearVersePassage } from "@/lib/yearVerse2027Cards";

const ko = {
  title: "2027년 올해의 말씀 카드 받기",
  draw: "내 말씀 카드 확인하기",
  blessing: (year: number) => `${year}년도 말씀으로 승리하세요!`,
  label: (year: number) => `${year}년 올해의 말씀`,
  save: "저장", share: "공유", profile: "프로필에서 보기", close: "닫기", retry: "다시 시도",
  preparing: "말씀 카드를 준비하고 있어요",
  shuffling: "말씀 카드를 섞고 있어요",
  claimError: "말씀 카드를 받지 못했어요. 연결을 확인하고 다시 시도해 주세요.",
  loadError: "받은 말씀을 불러오지 못했어요. 다시 시도해 주세요.",
  saved: "말씀 카드를 저장했어요.",
  download: "말씀 카드 이미지 다운로드를 시작했어요.",
  saveError: "말씀 카드를 저장하지 못했어요. 다시 시도해 주세요.",
  shareError: "공유를 열 수 없어요. 저장한 이미지로 공유해 주세요.",
  photoPermission: "기기 설정에서 Christian Roots의 사진 추가를 허용해 주세요.",
  updateRequired: "말씀 카드를 저장하거나 공유하려면 앱을 업데이트해 주세요.",
  saving: "저장 중", sharing: "공유 중",
};

export const yearVerseCopy: Record<Lang, typeof ko> = {
  ko,
  en: {
    title: "Your Bible verse for 2027",
    draw: "Reveal my verse",
    blessing: year => `Walk in victory with God’s Word in ${year}!`,
    label: year => `${year} Verse of the Year`,
    save: "Save", share: "Share", profile: "View in profile", close: "Close", retry: "Try again",
    preparing: "Preparing your verse card…",
    shuffling: "Shuffling the cards…",
    claimError: "We couldn’t get your card. Check your connection and try again.",
    loadError: "We couldn’t load your verse. Please try again.",
    saved: "Your verse card was saved.",
    download: "Your verse card download has started.",
    saveError: "We couldn’t save your verse card. Please try again.",
    shareError: "Sharing is unavailable. Save the image and share it from your device.",
    photoPermission: "Allow Christian Roots to add photos in your device settings.",
    updateRequired: "Update the app to save or share your verse card.",
    saving: "Saving…", sharing: "Sharing…",
  },
  de: {
    title: "Dein Bibelvers für 2027",
    draw: "Meinen Vers entdecken",
    blessing: year => `Siege ${year} mit Gottes Wort!`,
    label: year => `Mein Jahresvers ${year}`,
    save: "Speichern", share: "Teilen", profile: "Im Profil ansehen", close: "Schließen", retry: "Erneut versuchen",
    preparing: "Deine Karte wird vorbereitet…",
    shuffling: "Die Karten werden gemischt…",
    claimError: "Deine Karte konnte nicht abgerufen werden. Prüfe deine Verbindung und versuche es erneut.",
    loadError: "Dein Vers konnte nicht geladen werden. Versuche es erneut.",
    saved: "Deine Karte wurde gespeichert.",
    download: "Der Download deiner Karte wurde gestartet.",
    saveError: "Deine Karte konnte nicht gespeichert werden. Versuche es erneut.",
    shareError: "Teilen ist nicht möglich. Speichere das Bild und teile es von deinem Gerät aus.",
    photoPermission: "Erlaube Christian Roots in den Geräteeinstellungen, Fotos hinzuzufügen.",
    updateRequired: "Aktualisiere die App, um deine Karte zu speichern oder zu teilen.",
    saving: "Speichern…", sharing: "Teilen…",
  },
  fr: {
    title: "Ton verset pour 2027",
    draw: "Découvrir mon verset",
    blessing: year => `En ${year}, triomphe avec la Parole de Dieu !`,
    label: year => `Mon verset pour ${year}`,
    save: "Enregistrer", share: "Partager", profile: "Voir dans mon profil", close: "Fermer", retry: "Réessayer",
    preparing: "Préparation de ta carte…",
    shuffling: "Mélange des cartes…",
    claimError: "Impossible de recevoir ta carte. Vérifie ta connexion et réessaie.",
    loadError: "Impossible de charger ton verset. Réessaie.",
    saved: "Ta carte a été enregistrée.",
    download: "Le téléchargement de ta carte a commencé.",
    saveError: "Impossible d’enregistrer ta carte. Réessaie.",
    shareError: "Le partage est indisponible. Enregistre l’image et partage-la depuis ton appareil.",
    photoPermission: "Autorise Christian Roots à ajouter des photos dans les réglages de ton appareil.",
    updateRequired: "Mets l’application à jour pour enregistrer ou partager ta carte.",
    saving: "Enregistrement…", sharing: "Partage…",
  },
  es: {
    title: "Tu versículo para 2027",
    draw: "Descubrir mi versículo",
    blessing: year => `¡Vence en ${year} con la Palabra de Dios!`,
    label: year => `Mi versículo para ${year}`,
    save: "Guardar", share: "Compartir", profile: "Ver en mi perfil", close: "Cerrar", retry: "Reintentar",
    preparing: "Preparando tu tarjeta…",
    shuffling: "Barajando las tarjetas…",
    claimError: "No pudimos entregarte la tarjeta. Revisa tu conexión y vuelve a intentarlo.",
    loadError: "No pudimos cargar tu versículo. Vuelve a intentarlo.",
    saved: "Tu tarjeta se ha guardado.",
    download: "La descarga de tu tarjeta ha comenzado.",
    saveError: "No pudimos guardar tu tarjeta. Vuelve a intentarlo.",
    shareError: "No se puede compartir ahora. Guarda la imagen y compártela desde tu dispositivo.",
    photoPermission: "Permite que Christian Roots añada fotos en los ajustes de tu dispositivo.",
    updateRequired: "Actualiza la aplicación para guardar o compartir tu tarjeta.",
    saving: "Guardando…", sharing: "Compartiendo…",
  },
};

function verseLanguage(translationId: number): Lang {
  const lang = TRANSLATION_LANG[translationId]?.toLowerCase();
  if (!isLang(lang)) throw new Error("INVALID_CARD_TRANSLATION");
  return lang;
}

/** Encode the full-size result before the tap. Safari requires an immediate share call. */
export async function makeYearVerseFile(canvas: HTMLCanvasElement, claim: YearVerseClaim): Promise<File> {
  const lang = verseLanguage(claim.translationId);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(claim.claimedOn)) throw new Error("INVALID_CARD_DATE");
  const png = await new Promise<Blob>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("CARD_ENCODE_TIMEOUT")), 15_000);
    try {
      canvas.toBlob(blob => {
        clearTimeout(timer);
        if (blob?.type === "image/png" && blob.size && blob.size <= 16 * 1024 * 1024) resolve(blob);
        else reject(new Error("CARD_ENCODE_FAILED"));
      }, "image/png");
    } catch (error) {
      clearTimeout(timer);
      reject(error);
    }
  });
  return new File([png], `Christian-Roots-${claim.claimedOn}-${lang}.png`, { type: "image/png" });
}

function nativePayload(file: File) {
  if (!hasNativeWordCardExport()) throw Object.assign(new Error("Missing card export"), { code: "UNIMPLEMENTED" });
  return wordCardImagePayload(file);
}

export async function saveYearVerse(file: File): Promise<"saved" | "download" | "cancelled"> {
  try {
    if (!Capacitor.isNativePlatform()) {
      downloadWordCard(file);
      return "download";
    }
    const result = await nativeWordCardExport.saveImage(await nativePayload(file));
    if (result?.destination !== "photos" && result?.destination !== "files") throw new Error("SAVE_FAILED");
    return "saved";
  } catch (error) {
    if (wordCardExportErrorCode(error) === "CANCELLED") return "cancelled";
    throw error;
  }
}

export async function shareYearVerse(file: File, passage: YearVersePassage): Promise<"shared" | "download" | "cancelled"> {
  const copy = yearVerseCopy[verseLanguage(passage.translationId)];
  const title = `${copy.label(passage.eventYear ?? 2027)} · ${passage.title}`;
  try {
    if (Capacitor.isNativePlatform()) {
      const { uri } = await nativeWordCardExport.prepareImage(await nativePayload(file));
      if (!uri?.startsWith("file://")) throw new Error("IMAGE_PREPARE_FAILED");
      await Share.share({ files: [uri], title });
    } else if (supportsWordCardShare(file)) {
      await navigator.share({ files: [file], title });
    } else if (typeof navigator.share === "function") {
      const copyright = getBibleCopyrightInfo(passage.translationId);
      const text = [passage.text, passage.title, copyright?.notice, copyright?.url].filter(Boolean).join("\n");
      await navigator.share({ text, title });
    } else {
      downloadWordCard(file);
      return "download";
    }
    return "shared";
  } catch (error) {
    if (wordCardExportErrorCode(error) === "CANCELLED") return "cancelled";
    throw error;
  }
}

export function yearVerseExportError(error: unknown, action: "save" | "share", lang: Lang): string {
  const copy = yearVerseCopy[lang];
  const code = wordCardExportErrorCode(error);
  if (code === "PHOTO_PERMISSION_DENIED") return copy.photoPermission;
  if (code === "UNIMPLEMENTED" || code === "UNAVAILABLE") return copy.updateRequired;
  return action === "save" ? copy.saveError : copy.shareError;
}
