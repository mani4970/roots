"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronRight } from "lucide-react";
import { t, type Lang } from "@/lib/i18n";
import { TRANSLATION_LANG } from "@/lib/bibleData";
import { isYearVerseOpen, loadYearVerseArchive, type YearVerseClaim } from "@/lib/yearVerse2027";
import { yearVerseReference } from "@/lib/yearVerse2027Cards";
import { yearVerseCopy } from "@/lib/yearVerse2027Export";
import HomeHubDialog from "./HomeHubDialog";
import { YearVerseEnvelope } from "./YearVerse2027Dialog";
import YearVerseArchive, { archiveTitle } from "./YearVerseArchive";
import styles from "./YearVerseArchive.module.css";

// ProfileContent is keyed by account, and drops this cache on sign-out.
// Never persist the passages or thumbnails outside the open album.
export type ProfileYearVerseCache = { userId: string; yearVerseArchive?: YearVerseClaim[] };

const notice = {
  ko: {
    upcoming: "2027년 1월 1일 0시부터\n홈에서 말씀을 뽑을 수 있어요.",
    active: "1월 3일까지\n홈에서 말씀을 뽑아 보세요.",
    empty: "아직 받은 말씀 카드가 없어요.",
  },
  en: {
    upcoming: "Reveal your verse on the Home tab\nfrom midnight on Jan 1, 2027.",
    active: "Visit the Home tab by January 3\nto reveal your verse.",
    empty: "You haven’t received a verse card yet.",
  },
  de: {
    upcoming: "Ab dem 1. Januar 2027 um 0 Uhr\nkannst du auf der Startseite\ndeinen Vers entdecken.",
    active: "Entdecke deinen Vers bis zum 3. Januar auf der Startseite.",
    empty: "Du hast noch keine Verskarte erhalten.",
  },
  fr: {
    upcoming: "Dès le 1er janvier 2027 à minuit,\nva dans l’onglet Accueil\npour découvrir ton verset.",
    active: "Tu as jusqu’au 3 janvier inclus pour découvrir ton verset dans l’onglet Accueil.",
    empty: "Tu n’as pas encore reçu de carte biblique.",
  },
  es: {
    upcoming: "Desde el 1 de enero de 2027\na las 00:00 podrás descubrir\ntu versículo en Inicio.",
    active: "Descubre tu versículo en Inicio\nhasta el 3 de enero inclusive.",
    empty: "Aún no has recibido ninguna tarjeta con un versículo.",
  },
} satisfies Record<Lang, { upcoming: string; active: string; empty: string }>;

type Props = {
  cache: ProfileYearVerseCache;
  lang: Lang;
  localDate: string;
  blocked: boolean;
};

export default function ProfileYearVerse2027({ cache, lang, localDate, blocked }: Props) {
  const [claims, setClaims] = useState(cache.yearVerseArchive);
  // null is closed, [] shows the notice, a nonempty snapshot keeps the open card stable.
  const [opened, setOpened] = useState<YearVerseClaim[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const entry = useRef<HTMLButtonElement>(null);
  const beforeLaunch = localDate < "2027-01-01";

  useEffect(() => {
    // The envelope can already be opened before the archive RPC is deployed.
    if (beforeLaunch) return;
    // Don't cache a miss. A card may have just been drawn on Home or another device.
    if (cache.yearVerseArchive?.[0]?.claimedOn.startsWith(localDate.slice(0, 4))) return;
    const controller = new AbortController();
    const { signal } = controller;
    const retry = () => setAttempt(value => value + 1);
    setFailed(false);
    setClaims(cache.yearVerseArchive);
    void loadYearVerseArchive(cache.userId, signal).then(saved => {
      if (signal.aborted) return;
      cache.yearVerseArchive = saved.length ? saved : undefined;
      setClaims(saved);
      setOpened(current => current?.length === 0 ? saved : current);
    }).catch(() => {
      if (signal.aborted) return;
      window.addEventListener("online", retry, { once: true });
      setFailed(true);
    });
    return () => {
      controller.abort();
      window.removeEventListener("online", retry);
    };
  }, [cache, attempt, beforeLaunch, localDate]);

  const latest = claims?.[0];
  useEffect(() => {
    if (blocked || !entry.current) return;
    const url = new URL(window.location.href);
    const openAlbum = url.searchParams.get("openYearVerseAlbum") === "2027";
    if (!openAlbum && (!latest || url.searchParams.get("openYearVerse") !== "2027")) return;
    if (url.searchParams.get("openHeartShop") === "1" || url.searchParams.get("openSpecialBadges") === "1") return;
    url.searchParams.delete("openYearVerseAlbum");
    url.searchParams.delete("openYearVerse");
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    // The draw result still focuses the envelope. Only the Home passage opens it.
    entry.current.scrollIntoView({ block: "nearest" });
    entry.current.focus({ preventScroll: true });
    if (openAlbum) setOpened(claims ?? []);
  }, [claims, latest, blocked]);

  const reference = latest ? yearVerseReference(latest.cardId, latest.translationId).title : "";
  const copy = yearVerseCopy[lang];
  const close = () => setOpened(null);
  const canRetry = !beforeLaunch && failed;
  let message = t("loading", lang);
  if (localDate && beforeLaunch) message = notice[lang].upcoming;
  else if (canRetry) message = copy.loadError;
  else if (claims) message = isYearVerseOpen(localDate) ? notice[lang].active : notice[lang].empty;

  return (
    <>
      <button ref={entry} type="button" aria-haspopup="dialog" className={styles.entry} data-long={reference.length > 10}
        onClick={() => { if (!blocked) setOpened(claims ?? []); }}>
        <span className={styles.envelope}><YearVerseEnvelope className={styles.letter} /></span>
        <span className={styles.caption}>
          <span className={styles.label}>{archiveTitle[lang]}</span>
          {latest && <span className={styles.entryRef} lang={TRANSLATION_LANG[latest.translationId].toLowerCase()}>
            {reference}
          </span>}
        </span>
        <ChevronRight size={17} aria-hidden="true" />
      </button>
      {opened && !blocked && (opened.length > 0
        ? <YearVerseArchive claims={opened} lang={lang} onClose={close} />
        : <HomeHubDialog open title={archiveTitle[lang]} description={message} closeLabel={copy.close}
            onClose={close} boundarySelector=".roots-desktop-profile" dialogClassName={`${styles.album} ${styles.notice}`}>
            {canRetry && <button type="button" className={`btn-outline ${styles.retry}`}
              onClick={() => setAttempt(value => value + 1)}>{copy.retry}</button>}
          </HomeHubDialog>
      )}
    </>
  );
}
