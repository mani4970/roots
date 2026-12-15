"use client";

import { useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { ChevronLeft, ChevronRight, Maximize2 } from "lucide-react";
import { TRANSLATION_LANG } from "@/lib/bibleData";
import type { Lang } from "@/lib/i18n";
import type { YearVerseClaim } from "@/lib/yearVerse2027";
import { fetchYearVersePassage, paintYearVerse, yearVerseReference, type YearVersePassage } from "@/lib/yearVerse2027Cards";
import { yearVerseCopy } from "@/lib/yearVerse2027Export";
import HomeHubDialog from "./HomeHubDialog";
import YearVerse2027Dialog from "./YearVerse2027Dialog";
import styles from "./YearVerseArchive.module.css";

export const archiveTitle = {
  ko: "올해 내게 주신 말씀", en: "My Verse of the Year", de: "Mein Jahresvers",
  fr: "Mon verset de l’année", es: "Mi versículo del año",
} satisfies Record<Lang, string>;

const controls = {
  ko: ["다음 해", "이전 해", "크게 보기"],
  en: ["Next year", "Previous year", "Enlarge"],
  de: ["Nächstes Jahr", "Vorjahr", "Vergrößern"],
  fr: ["Année suivante", "Année précédente", "Agrandir"],
  es: ["Año siguiente", "Año anterior", "Ampliar"],
} satisfies Record<Lang, string[]>;

function yearLabel(claim: YearVerseClaim, lang: Lang) {
  return claim.claimedOn.slice(0, 4) + (lang === "ko" ? "년" : "");
}

type CardProps = {
  claim: YearVerseClaim;
  lang: Lang;
  distance: number;
  passages: Map<YearVerseClaim, YearVersePassage>;
  onSelect: (passage?: YearVersePassage) => void;
  ignoreClick: () => boolean;
};

function ArchiveCard({ claim, lang, distance, passages, onSelect, ignoreClick }: CardProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const [attempt, setAttempt] = useState(0);
  const active = distance === 0;
  const nearby = distance <= 1;
  const copy = yearVerseCopy[lang];
  const ref = yearVerseReference(claim.cardId, claim.translationId).title;

  // Fetch only the visible card and its neighbours. Reuse the same passage
  // on enlargement and on return so neither transition re-reads or re-draws a claim.
  useLayoutEffect(() => {
    const target = canvas.current;
    if (!nearby || !target) return;
    const controller = new AbortController();
    const { signal } = controller;
    setStatus("loading");
    void (async () => {
      try {
        const verse = passages.get(claim) ?? {
          ...await fetchYearVersePassage(claim.cardId, claim.translationId, signal),
          eventYear: Number(claim.claimedOn.slice(0, 4)),
        };
        if (signal.aborted) return;
        paintYearVerse(target, verse);
        passages.set(claim, verse);
        setStatus("ready");
      } catch {
        if (!signal.aborted) setStatus("failed");
      }
    })();
    return () => controller.abort();
  }, [nearby, claim, passages, attempt]);

  const action = status === "failed" ? copy.retry : status === "loading" ? copy.preparing : controls[lang][2];
  return (
    <button type="button" className={styles.card} aria-current={active} tabIndex={active ? 0 : -1}
      aria-label={[yearLabel(claim, lang), ref, active ? action : ""].join(" ").trim()}
      aria-busy={active && status === "loading"}
      onClick={() => {
        if (ignoreClick()) return;
        if (!active) onSelect();
        else if (status === "failed") setAttempt(value => value + 1);
        else if (status === "ready") onSelect(passages.get(claim));
      }}>
      {nearby && <canvas ref={canvas} lang={TRANSLATION_LANG[claim.translationId].toLowerCase()} />}
      {status === "ready" && active && (
        <span className={styles.expand}><Maximize2 size={15} strokeWidth={2} aria-hidden="true" /></span>
      )}
      {status !== "ready" && active && (
        <span className={styles.status} role="status">
          {status === "failed" ? <>{copy.loadError}<strong>{copy.retry}</strong></> : copy.preparing}
        </span>
      )}
    </button>
  );
}

type Props = { claims: YearVerseClaim[]; lang: Lang; onClose: () => void };

function offset(rail: HTMLDivElement, index: number) {
  const card = rail.children[index] as HTMLElement;
  return card.offsetLeft - (rail.firstElementChild as HTMLElement).offsetLeft;
}

function nearest(rail: HTMLDivElement) {
  const step = rail.children.length > 1 ? offset(rail, 1) : 1;
  return Math.min(rail.children.length - 1, Math.max(0, Math.round(rail.scrollLeft / (step || 1))));
}

export default function YearVerseArchive({ claims, lang, onClose }: Props) {
  const [index, setIndex] = useState(0);
  const [expanded, setExpanded] = useState<YearVersePassage | null>(null);
  const [passages] = useState(() => new Map<YearVerseClaim, YearVersePassage>());
  const railRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; x: number; start: number; scale: number } | null>(null);
  const dragged = useRef(false);
  const current = claims[index];
  const multi = claims.length > 1;
  const [newer, older] = controls[lang];

  function moveTo(i: number) {
    const rail = railRef.current;
    if (!rail || !rail.children[i]) return;
    rail.scrollTo({ left: offset(rail, i), behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }

  useLayoutEffect(() => {
    const rail = railRef.current;
    if (!rail || !multi || expanded) return;
    rail.scrollLeft = offset(rail, index);
    const dialog = rail.closest<HTMLElement>('[role="dialog"]')!;
    // HomeHubDialog guards horizontal gestures. Keep native panning local
    // to the rail, and leave the shared popup's other scroll guards intact.
    const isolate = (event: Event) => event.stopPropagation();
    const wheel = (event: WheelEvent) => {
      if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) event.stopPropagation();
    };
    const keys = (event: KeyboardEvent) => {
      const i = nearest(rail);
      const target = event.key === "ArrowRight" ? i + 1 : event.key === "ArrowLeft" ? i - 1
        : event.key === "Home" ? 0 : event.key === "End" ? rail.children.length - 1 : -1;
      if (!rail.children[target] || event.ctrlKey || event.metaKey || event.altKey) return;
      event.preventDefault();
      moveTo(target);
      (rail.children[target] as HTMLButtonElement).focus({ preventScroll: true });
    };
    rail.addEventListener("touchmove", isolate, { passive: true });
    rail.addEventListener("wheel", wheel, { passive: true });
    dialog.addEventListener("keydown", keys);
    return () => {
      rail.removeEventListener("touchmove", isolate);
      rail.removeEventListener("wheel", wheel);
      dialog.removeEventListener("keydown", keys);
    };
    // Restore only on entry or return from the enlarged card, never mid-swipe.
  }, [multi, expanded]);

  function startDrag(e: PointerEvent<HTMLDivElement>) {
    dragged.current = false;
    if (!multi || e.pointerType !== "mouse" || e.button !== 0) return;
    const rail = e.currentTarget;
    drag.current = { id: e.pointerId, x: e.clientX, start: rail.scrollLeft,
      scale: rail.getBoundingClientRect().width / rail.clientWidth || 1 };
  }

  function moveDrag(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d || e.pointerId !== d.id) return;
    const rail = e.currentTarget;
    const delta = e.clientX - d.x;
    if (!dragged.current) {
      if (Math.abs(delta) < 6) return;
      dragged.current = true;
      rail.setPointerCapture(d.id);
      rail.classList.add(styles.dragging);
    }
    rail.scrollLeft = d.start - delta / d.scale;
  }

  function endDrag(e: PointerEvent<HTMLDivElement>) {
    if (drag.current?.id !== e.pointerId) return;
    drag.current = null;
    if (!dragged.current) return;
    const rail = e.currentTarget;
    const i = nearest(rail);
    rail.classList.remove(styles.dragging);
    moveTo(i);
    window.setTimeout(() => { dragged.current = false; }, 0);
  }

  if (expanded) return (
    <YearVerse2027Dialog lang={lang} claim={current} initialPassage={expanded} onClose={() => setExpanded(null)} />
  );

  return (
    <HomeHubDialog open title={archiveTitle[lang]} closeLabel={yearVerseCopy[lang].close} onClose={onClose}
      boundarySelector=".roots-desktop-profile" dialogClassName={styles.album}>
      <div className={styles.meta}>
        {multi && <button className={styles.nav} type="button" aria-label={newer} disabled={index === 0}
          onClick={() => moveTo(index - 1)}><ChevronLeft size={19} aria-hidden="true" /></button>}
        <div aria-live="polite" aria-atomic="true">
          <h3 className={styles.year}>{yearLabel(current, lang)}</h3>
          <span className={styles.reference} lang={TRANSLATION_LANG[current.translationId].toLowerCase()}>
            {yearVerseReference(current.cardId, current.translationId).title}
          </span>
        </div>
        {multi && <button className={styles.nav} type="button" aria-label={older} disabled={index === claims.length - 1}
          onClick={() => moveTo(index + 1)}><ChevronRight size={19} aria-hidden="true" /></button>}
      </div>
      <div ref={railRef} className={styles.rail} data-multiple={multi}
        onScroll={e => setIndex(nearest(e.currentTarget))}
        onPointerDown={startDrag} onPointerMove={moveDrag} onPointerUp={endDrag}
        onLostPointerCapture={endDrag} onPointerCancel={endDrag}>
        {claims.map((claim, i) => <ArchiveCard key={claim.claimedOn} claim={claim} lang={lang}
          distance={Math.abs(i - index)} passages={passages}
          ignoreClick={() => {
            const rail = railRef.current;
            return dragged.current || !rail || Math.abs(rail.scrollLeft - offset(rail, index)) > 2;
          }}
          onSelect={verse => verse ? setExpanded(verse) : moveTo(i)} />)}
      </div>
      {multi && <div className={styles.page} aria-hidden="true">{index + 1} / {claims.length}</div>}
    </HomeHubDialog>
  );
}
