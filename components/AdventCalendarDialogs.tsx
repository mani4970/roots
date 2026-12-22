"use client";

import { useEffect, useRef, useState, type ReactNode, type Ref } from "react";
import { ADVENT_ASSETS, ADVENT_TILE_DAYS, getAdventItemName, type AdventItemReward, type AdventReward } from "@/lib/adventCalendar";
import type { RootsAvatarType } from "@/lib/avatar";
import { translateBibleRef } from "@/lib/bibleBooks";
import { t, type Lang } from "@/lib/i18n";
import { supportsWordCardShare } from "@/lib/wordCardImage";
import { saveAdventWordCard } from "@/lib/adventWordCardSave";
import { getHeartShopCatalogItem } from "@/lib/heartShopCatalog";
import { getAdventHeartShopItemId } from "@/lib/heartShopItems";
import HeartShopItemArt from "@/components/HeartShopItemArt";
import AdventGiftFireworks from "@/components/AdventGiftFireworks";
import HomeHubDialog from "@/components/HomeHubDialog";
import styles from "./AdventCalendarDialogs.module.css";

type TileState = "future" | "today" | "missed" | "claimable" | "received";

const CALENDAR_TITLE = "Advent Calendar";
type CalendarNotice = "today" | "missed" | "load" | "claim";
const CALENDAR_COPY: Record<Lang, { teaser: string; artAlt: string; labels: Record<TileState, string>; notices: Record<CalendarNotice, string> }> = {
  ko: {
    teaser: "12월 1일부터 시작해요",
    artAlt: "성탄 달력 그림",
    labels: { future: "아직 열리지 않은 날짜", today: "묵상 전", missed: "지나간 날짜", claimable: "선물 받기", received: "수령 완료" },
    notices: {
      today: "오늘 묵상 완료 후 열 수 있어요",
      missed: "이날의 말씀 묵상 기록이 없어요.",
      load: "달력을 불러오지 못했어요.",
      claim: "선물을 받았는지 확인하지 못했어요.",
    },
  },
  en: {
    teaser: "Starts December 1",
    artAlt: "Nativity scene on the Advent Calendar",
    labels: { future: "Not available yet", today: "Reflection pending", missed: "Past date", claimable: "Claim gift", received: "Gift claimed" },
    notices: {
      today: "Open after completing today’s Bible Reflection",
      missed: "There’s no Bible Reflection for this day.",
      load: "We couldn’t load the calendar.",
      claim: "We couldn’t confirm your gift.",
    },
  },
  de: {
    teaser: "Ab 1. Dezember",
    artAlt: "Krippenszene auf dem Adventskalender",
    labels: { future: "Noch nicht verfügbar", today: "Stille Zeit offen", missed: "Vergangener Tag", claimable: "Geschenk abholen", received: "Geschenk abgeholt" },
    notices: {
      today: "Öffnet nach der heutigen Stillen Zeit",
      missed: "Für diesen Tag gibt es keinen Eintrag zur Stillen Zeit.",
      load: "Der Kalender konnte nicht geladen werden.",
      claim: "Wir konnten die Abholung des Geschenks nicht bestätigen.",
    },
  },
  fr: {
    teaser: "Dès le 1er décembre",
    artAlt: "Scène de la Nativité du calendrier de l’Avent",
    labels: { future: "Pas encore disponible", today: "Méditation en attente", missed: "Jour passé", claimable: "Recevoir le cadeau", received: "Cadeau reçu" },
    notices: {
      today: "À ouvrir après la méditation biblique du jour",
      missed: "Il n’y a pas de méditation biblique pour ce jour.",
      load: "Impossible de charger le calendrier.",
      claim: "Impossible de confirmer la réception du cadeau.",
    },
  },
  es: {
    teaser: "Desde el 1 de diciembre",
    artAlt: "Escena del nacimiento del calendario de Adviento",
    labels: { future: "Aún no disponible", today: "Meditación pendiente", missed: "Día pasado", claimable: "Recoger regalo", received: "Regalo recibido" },
    notices: {
      today: "Podrás abrirlo al terminar la meditación bíblica de hoy",
      missed: "No hay una meditación bíblica guardada para este día.",
      load: "No pudimos cargar el calendario.",
      claim: "No pudimos confirmar la entrega del regalo.",
    },
  },
};
const GIFT_COPY = {
  ko: {
    title: "{date} 선물",
    hearts: "하트 {count}개를 받았어요!",
    viewHearts: "확인하러 가기",
    viewItem: "보러 가기",
    viewBadge: "배지 보기",
    sharing: "공유",
    saving: "저장 중…",
    savedPhotos: "사진에 저장했어요.",
    savedFiles: "파일을 저장했어요.",
    downloadStarted: "다운로드를 시작했어요.",
    photoPermission: "사진 저장 권한이 꺼져 있어요. 기기 설정에서 루츠의 사진 추가 권한을 허용해주세요.",
    saveUpdate: "앱을 업데이트하거나 공유 버튼에서 저장해주세요.",
    saveBusy: "다른 저장이 진행 중이에요. 잠시 후 다시 시도해주세요.",
    saveError: "말씀 카드를 저장하지 못했어요.",
    shareError: "말씀 카드를 공유하지 못했어요.",
    completedArt: "완성된 성탄 달력",
    blessing: "예수님의 탄생을 기다리며 24일간 말씀으로 하루하루를 기다린 당신을 축복합니다!",
  },
  en: {
    title: "{date} Gift",
    hearts: "You received {count} hearts!",
    viewHearts: "View my hearts",
    viewItem: "View Item",
    viewBadge: "View Badge",
    sharing: "Share",
    saving: "Saving…",
    savedPhotos: "Saved to Photos.",
    savedFiles: "File saved.",
    downloadStarted: "Download started.",
    photoPermission: "Photo saving is not allowed. Allow Roots to add photos in your device settings.",
    saveUpdate: "Update the app, or use Share to save the card.",
    saveBusy: "Another save is in progress. Please try again shortly.",
    saveError: "Couldn’t save the Scripture card.",
    shareError: "Couldn’t share the Scripture card.",
    completedArt: "Completed Advent Calendar",
    blessing: "May God bless you as you waited for Jesus’ birth, spending each of these 24 days in his Word!",
  },
  de: {
    title: "Geschenk vom {date}",
    hearts: "Du hast {count} Herzen bekommen!",
    viewHearts: "Meine Herzen ansehen",
    viewItem: "Ansehen",
    viewBadge: "Abzeichen ansehen",
    sharing: "Teilen",
    saving: "Wird gespeichert…",
    savedPhotos: "In Fotos gespeichert.",
    savedFiles: "Datei gespeichert.",
    downloadStarted: "Download gestartet.",
    photoPermission: "Das Speichern von Fotos ist nicht erlaubt. Erlaube Roots in den Geräteeinstellungen, Fotos hinzuzufügen.",
    saveUpdate: "Aktualisiere die App oder speichere die Karte über Teilen.",
    saveBusy: "Ein Speichervorgang läuft bereits. Versuche es gleich noch einmal.",
    saveError: "Die Bibelverskarte konnte nicht gespeichert werden.",
    shareError: "Die Bibelverskarte konnte nicht geteilt werden.",
    completedArt: "Vollständiger Adventskalender",
    blessing: "Gott segne dich! Du hast 24 Tage lang jeden Tag mit seinem Wort auf Jesu Geburt gewartet.",
  },
  fr: {
    title: "Cadeau du {date}",
    hearts: "Vous avez reçu {count} cœurs !",
    viewHearts: "Voir mes cœurs",
    viewItem: "Voir l’objet",
    viewBadge: "Voir le badge",
    sharing: "Partager",
    saving: "Enregistrement…",
    savedPhotos: "Enregistrée dans Photos.",
    savedFiles: "Fichier enregistré.",
    downloadStarted: "Téléchargement lancé.",
    photoPermission: "L’enregistrement des photos n’est pas autorisé. Autorisez Roots à ajouter des photos dans les réglages de votre appareil.",
    saveUpdate: "Mettez l’application à jour ou utilisez Partager pour enregistrer la carte.",
    saveBusy: "Un enregistrement est déjà en cours. Réessayez dans un instant.",
    saveError: "Impossible d’enregistrer la carte biblique.",
    shareError: "Impossible de partager la carte biblique.",
    completedArt: "Calendrier de l’Avent terminé",
    blessing: "Que Dieu vous bénisse pour ces 24 jours passés dans sa Parole en attendant la naissance de Jésus !",
  },
  es: {
    title: "Regalo del {date}",
    hearts: "¡Recibiste {count} corazones!",
    viewHearts: "Ver mis corazones",
    viewItem: "Ver artículo",
    viewBadge: "Ver insignia",
    sharing: "Compartir",
    saving: "Guardando…",
    savedPhotos: "Guardada en Fotos.",
    savedFiles: "Archivo guardado.",
    downloadStarted: "Descarga iniciada.",
    photoPermission: "No se permite guardar fotos. Permite que Roots añada fotos en los ajustes del dispositivo.",
    saveUpdate: "Actualiza la app o usa Compartir para guardar la tarjeta.",
    saveBusy: "Ya hay un guardado en curso. Inténtalo de nuevo en un momento.",
    saveError: "No pudimos guardar la tarjeta bíblica.",
    shareError: "No pudimos compartir la tarjeta bíblica.",
    completedArt: "Calendario de Adviento completado",
    blessing: "¡Que Dios te bendiga por haber esperado el nacimiento de Jesús pasando cada uno de estos 24 días en su Palabra!",
  },
} satisfies Record<Lang, Record<string, string>>;

type CalendarProps = {
  lang: Lang;
  open: boolean;
  teaser: boolean;
  currentDay: number;
  studied: ReadonlySet<number>;
  claimed: Pick<ReadonlySet<number>, "has">;
  pendingClaimDay?: number | null;
  error?: "load" | "claim" | null;
  onClose: () => void;
  onClaim: (day: number) => void;
  onRetry?: () => void;
  loading?: boolean;
};

function CalendarArtwork({ lang, teaser, children }: { lang: Lang; teaser: boolean; children: ReactNode }) {
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [attempt, setAttempt] = useState(0);
  const imageRef = useRef<HTMLImageElement>(null);
  const copy = CALENDAR_COPY[lang];

  useEffect(() => {
    const image = imageRef.current;
    if (!image) return;
    let cancelled = false;
    let decoding = false;
    const fail = () => { if (!cancelled) setStatus("error"); };
    const prepare = async () => {
      if (cancelled || decoding) return;
      if (!image.naturalWidth || !image.naturalHeight) { fail(); return; }
      decoding = true;
      try {
        if (typeof image.decode === "function") await image.decode();
        if (!cancelled) setStatus("ready");
      } catch {
        fail();
      }
    };
    const onLoad = () => { void prepare(); };
    image.addEventListener("load", onLoad);
    image.addEventListener("error", fail);
    // A cached image may finish before the effect attaches its listeners.
    if (image.complete) onLoad();
    return () => {
      cancelled = true;
      image.removeEventListener("load", onLoad);
      image.removeEventListener("error", fail);
    };
  }, [attempt]);

  return (
    <div className={`${styles.art}${status !== "ready" ? ` ${styles.artPending}` : ""}`} data-advent-calendar>
      {/* Keep the actual image mounted while preparing it; reveal its tiles only after decoding. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img key={attempt} ref={imageRef} src={`${ADVENT_ASSETS}/calendar.webp`} width={1296} height={1536}
        alt={copy.artAlt} className={teaser ? styles.blurred : undefined} />
      {status === "ready" ? children : (
        <div className={styles.artPlaceholder}>
          {status === "error" ? (
            <div className={styles.loadError}>
              <p role="status">{copy.notices.load}</p>
              <button type="button" className="btn-outline" onClick={() => {
                setStatus("loading");
                setAttempt(value => value + 1);
              }}>{t("common_retry", lang)}</button>
            </div>
          ) : <p className={styles.notice} role="status">{t("loading", lang)}</p>}
        </div>
      )}
    </div>
  );
}

export function AdventCalendarDialog({
  lang, open, teaser, currentDay, studied, claimed, pendingClaimDay, error, onClose, onClaim, onRetry,
  loading = false,
}: CalendarProps) {
  const copy = CALENDAR_COPY[lang];
  const dateFormatter = new Intl.DateTimeFormat(lang, { month: "long", day: "numeric", timeZone: "UTC" });
  const [notice, setNotice] = useState<"today" | "missed" | null>(null);
  useEffect(() => setNotice(null), [open, currentDay]);

  function tileState(day: number): TileState {
    if (teaser || day > currentDay) return "future";
    if (claimed.has(day)) return "received";
    if (studied.has(day)) return "claimable";
    return day === currentDay ? "today" : "missed";
  }

  function pressTile(day: number, state: TileState) {
    if (state === "today" || state === "missed") {
      setNotice(state);
    } else if (state !== "future") {
      setNotice(null);
      onClaim(day);
    }
  }

  return (
    <HomeHubDialog open={open} title={CALENDAR_TITLE} dialogClassName={styles.calendarDialog} closeLabel={t("close", lang)} hideTitle onClose={onClose} busy={pendingClaimDay != null}>
      <div className={styles.calendarLayout} lang={lang} data-advent-calendar-dialog>
        <p aria-hidden="true" className={styles.calendarTitle}>{CALENDAR_TITLE}</p>
        {loading && !teaser ? (
          <p className={styles.notice} role="status">{t("loading", lang)}</p>
        ) : error === "load" && !teaser ? (
          <div className={styles.loadError}>
            <p role="status">{copy.notices.load}</p>
            <button type="button" className="btn-outline" onClick={onRetry}>{t("common_retry", lang)}</button>
          </div>
        ) : (
          <>
            <CalendarArtwork lang={lang} teaser={teaser}>
              {!teaser && (
                <div className={styles.grid}>
                  {ADVENT_TILE_DAYS.map(day => {
                    const state = tileState(day);
                    const tileClass = [styles.tile, styles[state], pendingClaimDay === day ? styles.opening : ""].filter(Boolean).join(" ");
                    return (
                      <button
                        key={day}
                        type="button"
                        className={tileClass}
                        data-advent-day={day}
                        aria-label={`${dateFormatter.format(Date.UTC(2026, 11, day))}, ${copy.labels[state]}`}
                        aria-current={day === currentDay ? "date" : undefined}
                        disabled={state === "future" || pendingClaimDay != null}
                        onClick={() => pressTile(day, state)}
                      >
                        {state !== "received" && <span aria-hidden="true" className={styles.number}>{day}</span>}
                      </button>
                    );
                  })}
                </div>
              )}
              {teaser && <div className={styles.cover}><p>{copy.teaser}</p></div>}
            </CalendarArtwork>
            {!teaser && (
              <div className={styles.noticeArea}>
                <p className={styles.notice} aria-live="polite">{error === "claim" ? copy.notices.claim : notice && copy.notices[notice]}</p>
                {error === "claim" && <button type="button" className="btn-outline" onClick={onRetry}>{t("common_retry", lang)}</button>}
              </div>
            )}
          </>
        )}
      </div>
    </HomeHubDialog>
  );
}

type GiftProps = {
  open: boolean;
  contentRef?: Ref<HTMLDivElement>;
  day: number;
  lang: Lang;
  reward: AdventReward | null;
  celebrate: boolean;
  avatarType?: RootsAvatarType;
  onClose: () => void;
  onViewBadge: () => void;
  onViewHearts: () => void;
  onViewItem: (item: AdventItemReward) => void;
};

export function AdventGiftDialog({
  open, day, lang, reward, celebrate, avatarType = "rootsman", onClose, onViewBadge, onViewItem, onViewHearts, contentRef,
}: GiftProps) {
  const copy = GIFT_COPY[lang];
  const [feedback, setFeedback] = useState<"saveError" | "shareError" | "savedPhotos" | "savedFiles" | "downloadStarted" | "photoPermission" | "saveUpdate" | "saveBusy" | null>(null);
  const [saving, setSaving] = useState(false);
  const saveLock = useRef(false);
  const [verseFile, setVerseFile] = useState<File | null>(null);
  const verseFilename = reward?.type === "verse" ? reward.file.replace("_ko.webp", `_${lang}.webp`) : null;
  const verseUrl = verseFilename ? `${ADVENT_ASSETS}/${verseFilename}` : null;
  const localizedChapterAndVerse = reward?.type === "verse" ? reward.localizedChapterAndVerse?.[lang] : undefined;
  const item = reward?.type === "item"
    ? getHeartShopCatalogItem(getAdventHeartShopItemId(reward.itemId, avatarType))
    : null;
  const verseName = reward?.type === "verse"
    ? translateBibleRef(localizedChapterAndVerse ? reward.name.replace(/\S+$/, localizedChapterAndVerse) : reward.name, lang)
    : undefined;

  useEffect(() => {
    setFeedback(null);
    setVerseFile(null);
    if (!open || !verseUrl || !verseFilename) return;
    const controller = new AbortController();
    fetch(verseUrl, { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error("Advent verse card could not be loaded.");
        return response.blob();
      })
      .then(blob => {
        if (!controller.signal.aborted) setVerseFile(new File([blob], verseFilename, { type: "image/webp" }));
      })
      .catch(() => {});
    return () => controller.abort();
  }, [open, day, verseUrl, verseFilename]);

  async function save() {
    if (!verseUrl || !verseFilename || saveLock.current) return;
    saveLock.current = true;
    setSaving(true);
    setFeedback(null);
    try {
      let file = verseFile;
      if (!file) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 15_000);
        try {
          const response = await fetch(verseUrl, { signal: controller.signal });
          if (!response.ok) throw new Error("Advent verse card could not be loaded.");
          file = new File([await response.blob()], verseFilename, { type: "image/webp" });
        } finally {
          clearTimeout(timer);
        }
      }
      const result = await saveAdventWordCard(file, day, lang);
      if (result === "photos") setFeedback("savedPhotos");
      else if (result === "files") setFeedback("savedFiles");
      else if (result === "download-started") setFeedback("downloadStarted");
      else if (result === "permission-denied") setFeedback("photoPermission");
      else if (result === "update-required") setFeedback("saveUpdate");
      else if (result === "busy") setFeedback("saveBusy");
      else if (result !== "cancelled") setFeedback("saveError");
    } catch {
      setFeedback("saveError");
    } finally {
      saveLock.current = false;
      setSaving(false);
    }
  }

  async function share() {
    if (!verseFile || !supportsWordCardShare(verseFile)) {
      save();
      return;
    }
    setFeedback(null);
    try {
      await navigator.share({ files: [verseFile], title: verseName });
    } catch (error) {
      if (!(error instanceof DOMException) || error.name !== "AbortError") {
        setFeedback("shareError");
      }
    }
  }

  const date = new Intl.DateTimeFormat(lang, { month: "long", day: "numeric", timeZone: "UTC" })
    .format(Date.UTC(2026, 11, day));
  const title = copy.title.replace("{date}", date);
  return (
    <HomeHubDialog open={open && reward != null} title={title} closeLabel={t("close", lang)} hideTitle onClose={onClose} busy={saving}
      backdropDecoration={celebrate && <div className={styles.celebration}><AdventGiftFireworks key={day} /></div>}>
      <div ref={contentRef} lang={lang}>
        <p aria-hidden="true" className={styles.giftTitle}>{title}</p>
        <div className={styles.gift} data-advent-reward={reward?.type}>
          {reward?.type === "hearts" && (
            <>
              <span aria-hidden="true" className={styles.heart}>♥</span>
              <p className={styles.rewardName}>{copy.hearts.replace("{count}", String(reward.count))}</p>
              <button type="button" className="btn-sage" onClick={onViewHearts}>{copy.viewHearts}</button>
            </>
          )}
          {verseUrl && (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className={styles.verse} src={verseUrl} width={1176} height={1806} alt={verseName} />
              <div className={styles.actions}>
                <button type="button" className="btn-sage" onClick={save} disabled={saving} aria-busy={saving}>{saving ? copy.saving : t("save", lang)}</button>
                <button type="button" className="btn-outline" onClick={share} disabled={saving}>{copy.sharing}</button>
              </div>
              {feedback && <p className={styles.notice} role="status">{copy[feedback]}</p>}
            </>
          )}
          {reward?.type === "item" && (
            <>
              {item && (
                <div className={styles.itemFrame}>
                  <HeartShopItemArt item={item} alt="" maxWidth={168} maxHeight={148} />
                </div>
              )}
              <p className={styles.rewardName}>{getAdventItemName(reward, lang)}</p>
              <button type="button" className="btn-sage" onClick={() => onViewItem(reward)}>{copy.viewItem}</button>
            </>
          )}
          {reward?.type === "badge" && (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className={styles.completed} src={`${ADVENT_ASSETS}/calendar.webp`} width={1296} height={1536} alt={copy.completedArt} />
              <p className={styles.blessing}>{copy.blessing}</p>
              {reward.heartCount > 0 && (
                <p className={styles.rewardName}>
                  <span aria-hidden="true">❤️</span>{" "}
                  {copy.hearts.replace("{count}", String(reward.heartCount))}
                </p>
              )}
              <button type="button" className="btn-sage" onClick={onViewBadge}>{copy.viewBadge}</button>
            </>
          )}
        </div>
      </div>
    </HomeHubDialog>
  );
}

const FINISH_COPY = {
  ko: {
    title: "아드벤트 캘린더 완주!",
    blessing: "예수님의 탄생을 기다리며 24일간 매일 말씀과 함께한 당신을 축복합니다!",
    reward: "스페셜 배지와 하트 30개를\n선물 받았어요!",
  },
  en: {
    title: "Advent Calendar complete!",
    blessing: "May God bless you for spending all 24 days in his Word as you awaited Jesus’ birth!",
    reward: "You received a special badge and 30 hearts!",
  },
  de: {
    title: "Adventskalender geschafft!",
    blessing: "Gott segne dich! Du hast dich an allen 24 Tagen mit seinem Wort auf Jesu Geburt vorbereitet.",
    reward: "Du hast ein besonderes Abzeichen und 30 Herzen erhalten!",
  },
  fr: {
    title: "Calendrier de l’Avent terminé !",
    blessing: "Que Dieu te bénisse pour ces 24 jours passés dans sa Parole en attendant la naissance de Jésus !",
    reward: "Tu as reçu un badge spécial et 30 cœurs !",
  },
  es: {
    title: "¡Calendario de Adviento completado!",
    blessing: "¡Que Dios te bendiga por haber pasado los 24 días en su Palabra esperando el nacimiento de Jesús!",
    reward: "¡Has recibido una insignia especial y 30 corazones!",
  },
} satisfies Record<Lang, { title: string; blessing: string; reward: string }>;

// Only rendered after the automatic reward has committed. Neither action pays it.
export function AdventFinishDialog({ lang, reward, onClose, onViewBadge, onViewHearts, contentRef }:
  Pick<GiftProps, "lang" | "onClose" | "onViewBadge" | "onViewHearts"> &
  { reward: "badge" | "hearts"; contentRef: Ref<HTMLDivElement> }) {
  if (reward === "hearts") {
    return (
      <AdventGiftDialog open celebrate day={24} lang={lang} reward={{ type: "hearts", count: 15 }}
        contentRef={contentRef} onClose={onClose} onViewHearts={onViewHearts}
        onViewBadge={onViewBadge} onViewItem={onClose} />
    );
  }
  const copy = FINISH_COPY[lang];
  return (
    <HomeHubDialog open title={copy.title} closeLabel={t("close", lang)} hideTitle onClose={onClose}
      backdropDecoration={<div className={styles.celebration}><AdventGiftFireworks /></div>}>
      <div ref={contentRef} lang={lang}>
        <p aria-hidden="true" className={styles.giftTitle} style={{ textWrap: "balance" }}>{copy.title}</p>
        <div className={styles.gift} data-advent-reward="badge">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className={styles.completed} src={`${ADVENT_ASSETS}/calendar.webp`} width={1296} height={1536}
            style={{ width: "min(100%, 35dvh)" }} alt={GIFT_COPY[lang].completedArt} />
          <p className={styles.blessing} style={{ textWrap: "balance" }}>{copy.blessing}</p>
          <p className={styles.rewardName} style={{ whiteSpace: "pre-line", textWrap: "balance", wordBreak: "keep-all" }}>{copy.reward}</p>
          <button type="button" className="btn-sage" onClick={onViewBadge}>{GIFT_COPY[lang].viewBadge}</button>
        </div>
      </div>
    </HomeHubDialog>
  );
}
