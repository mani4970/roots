"use client";

import { useEffect, useState } from "react";
import { ArrowRight } from "lucide-react";
import { TRANSLATION_LANG } from "@/lib/bibleData";
import type { Lang } from "@/lib/i18n";
import { loadYearVerse, type YearVerseClaim } from "@/lib/yearVerse2027";
import type { YearVersePassage } from "@/lib/yearVerse2027Cards";
import styles from "./HomeYearVerse.module.css";

const title = {
  ko: "2027년 내게 주신 말씀",
  en: "My verse for 2027",
  de: "Mein Vers für 2027",
  fr: "Mon verset pour 2027",
  es: "Mi versículo para 2027",
} satisfies Record<Lang, string>;

type Props = {
  userId: string;
  lang: Lang;
  claim: YearVerseClaim | null;
  onOpen: () => void;
};

export default function HomeYearVerse({ userId, lang, claim, onOpen }: Props) {
  const [passage, setPassage] = useState<YearVersePassage | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    // Outside the draw flow, only read an existing card. Never request a draw.
    async function read() {
      try {
        const saved = claim ?? await loadYearVerse(userId, signal);
        if (!saved || signal.aborted) return;
        // A failed card download must not interrupt the rest of Home.
        const { fetchYearVersePassage } = await import("@/lib/yearVerse2027Cards");
        if (signal.aborted) return;
        const verse = await fetchYearVersePassage(saved.cardId, saved.translationId, signal);
        if (!signal.aborted) setPassage(verse);
      } catch {
        if (signal.aborted) return;
        window.addEventListener("online", retry);
        window.addEventListener("focus", retry);
      }
    }
    function stopRetry() {
      window.removeEventListener("online", retry);
      window.removeEventListener("focus", retry);
    }
    function retry() {
      stopRetry();
      void read();
    }
    void read();
    return () => {
      controller.abort();
      stopRetry();
    };
  }, [userId, claim]);

  if (!passage) return null;
  const language = TRANSLATION_LANG[passage.translationId].toLowerCase();
  return (
    <button type="button" className={styles.verse} data-home-year-verse lang={lang}
      aria-haspopup="dialog" onClick={onOpen}>
      <strong>{title[lang]} <ArrowRight size={18} strokeWidth={2.05} aria-hidden="true" /></strong>
      <span className={styles.passage} lang={language}>{passage.text}</span>
      <span className={styles.reference} lang={language}>{passage.title}</span>
    </button>
  );
}
