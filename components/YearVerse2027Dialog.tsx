"use client";

import { useId, useLayoutEffect, useRef, useState } from "react";
import { ChevronRight, Download, Share2, UserRound } from "lucide-react";
import type { Lang } from "@/lib/i18n";
import { getBibleCopyrightInfo } from "@/lib/bibleCopyright";
import { TRANSLATION_LANG } from "@/lib/bibleData";
import type { YearVerseClaim } from "@/lib/yearVerse2027";
import { fetchYearVersePassage, paintYearVerse, yearVerseReference, YEAR_VERSE_LOGO, type YearVersePassage } from "@/lib/yearVerse2027Cards";
import { beginYearVerseShuffle } from "@/lib/yearVerse2027Motion";
import {
  makeYearVerseFile, saveYearVerse, shareYearVerse, yearVerseCopy, yearVerseExportError,
} from "@/lib/yearVerse2027Export";
import HomeHubDialog from "./HomeHubDialog";
import styles from "./YearVerse2027Dialog.module.css";

type Props = {
  lang: Lang;
  claim: YearVerseClaim | null;
  initialPassage?: YearVersePassage;
  onClose: () => void;
  onClaim?: () => Promise<YearVerseClaim>;
  onProfile?: () => void;
};

export function YearVerseEnvelope({ className }: { className: string }) {
  const id = "yv" + useId().replace(/:/g, "");
  return (
    <svg className={className} viewBox="0 0 260 195" aria-hidden="true">
      <defs>
        <linearGradient id={id + "-env"} x2=".7" y2="1"><stop stopColor="#b6c8a9"/><stop offset="1" stopColor="#759076"/></linearGradient>
        <linearGradient id={id + "-sheet"} x2="0" y2="1"><stop stopColor="#fffefb"/><stop offset="1" stopColor="#f8efda"/></linearGradient>
        <linearGradient id={id + "-coin"} x2=".6" y2="1"><stop stopColor="#f8d889"/><stop offset="1" stopColor="#c88a3a"/></linearGradient>
      </defs>
      <path d="M59 91L124 37Q130 32 136 37L201 91V165Q201 176 191 176H69Q59 176 59 165Z" fill="#739072" stroke="#58765c" strokeWidth="1.5"/>
      <g transform="rotate(-6 130 102)">
        <rect x="77" y="41" width="106" height="106" rx="8" fill={`url(#${id}-sheet)`} stroke="#d7bb78" strokeWidth="1.5"/>
        <rect x="82" y="46" width="96" height="96" rx="5" fill="none" stroke="#ebdab0"/>
        <path d="M130 58V95M117 70H143" fill="none" stroke="#c49142" strokeWidth="5.6" strokeLinecap="round"/>
        <path d="M101 105h58m-49 8h40" stroke="#d6b479" strokeWidth="2.2" strokeLinecap="round"/>
      </g>
      <path d="M59 91L130 137L201 91V166Q201 176 191 176H69Q59 176 59 166Z" fill={`url(#${id}-env)`} stroke="#668262" strokeWidth="1.5" strokeLinejoin="round"/>
      <path d="M61 172L121 128Q130 121 139 128L199 172Q197 176 191 176H69Q63 176 61 172Z" fill="#a3b99a" stroke="#6b8969" strokeWidth="1.5"/>
      <circle cx="130" cy="135" r="15" fill={`url(#${id}-coin)`} stroke="#ae803f" strokeWidth="1.25"/>
      <circle cx="130" cy="135" r="11.5" fill="none" stroke="#fff1be"/>
      <path fill="#fff3cd" d="M130 142L123.5 135A4 4 0 0 1 130 130A4 4 0 0 1 136.5 135Z"/>
    </svg>
  );
}

function Invitation() {
  const [logo, x, y, width, height] = YEAR_VERSE_LOGO;
  return (
    <>
      <svg className={styles.sign} viewBox={[x, y, width, height].join(" ")} role="img" aria-label="Christian Roots">
        <path fill="currentColor" stroke="currentColor" strokeWidth="8" strokeLinejoin="round" d={logo} />
      </svg>
      <YearVerseEnvelope className={styles.letter} />
      <svg className={styles.greeting} viewBox="222 303 456 234" role="img" aria-label="Happy New Year!" focusable="false">
        <g fill="#627b5b" fillRule="evenodd">
          <path d="M322 360C319 350 333 345 336 354L341.5 370.5 360 365 356.5 350C353 339 368 335 371 346L381.5 390C384 400 370 403 367.5 394L363.5 378 345.5 383.5 350 398C354 409 339 412 336 404Z"/>
          <path d="M414.6 384.7C407.2 398.1 385 397.5 385 379.2 385 365.1 396.3 352.7 408.3 352.7 413.4 352.7 414.9 354.6 418.1 355.2 424.4 356.6 422 370.7 426.9 381.4 431.5 391.2 418.1 395.2 414.6 384.7ZM406.7 365C400.6 363.8 393 379.4 400 381.5 407.4 383.8 413.7 366.4 406.7 365Z"/>
          <path d="M431.4 351C430.9 343.2 440.9 341.6 443 349.2 451 339.4 471.6 343.8 472.7 361.1 473.8 377.1 458.5 387.9 446.5 381.9L447.5 395.4C448.4 404.9 434.8 405.9 434.1 396.9ZM452.8 355.2C442.9 355.9 443.4 373 453 372.3 463.5 371.6 463.1 354.8 452.8 355.2Z"/>
          <path d="M478.9 349C479.5 341.3 489.7 340.1 491 348.6 501.9 339.4 520.7 348.3 518.9 364.2 517.6 379.3 502.5 388.5 490 381.5L489.1 394.7C488.1 404.8 475 403.2 475.9 394.3ZM499.1 355.8C489.6 355.5 488.5 372.7 498.7 372.6 508 372.5 509.8 356.3 499.1 355.8Z"/>
          <path d="M524 355C523.6 346.2 536.5 344.9 537 353.3 537.7 362.5 538.8 373 541.6 374.5L550.7 356.9C554.5 348.9 566.4 354.5 562.2 362.8 555.3 377.5 546.8 395.5 536.8 403.1 529.3 409 516.3 408.6 511.5 401 506.5 393.5 515.5 387.4 520.9 392.4 526.8 398.1 531.9 392.6 535.3 386.6 527.1 384.4 524.5 365.4 524 355Z"/>
          <path d="M280.6 452C276.6 441.2 286.7 437.3 294.2 442.4L323.6 464.1 315.6 437.5C312.9 427.9 326.7 423.5 329.6 434.2L341.2 474.4C344.1 483.6 334.9 488 327.7 483L300.5 463.2 309.1 485.7C313.3 495.8 299.8 499.8 296.5 490.2Z"/>
          <path d="M356.4 462.3C359.4 469.9 367.2 467.8 371.5 462.8 377.8 456.4 384.8 463.1 379.4 470.3 371.1 481.9 348.3 482 344 464.5 340.2 449.4 350.4 433.9 364.2 434.2 375.5 434.4 379.6 444.9 375.4 452.9 372.6 458.4 363.8 461 356.4 462.3ZM355.2 453.7C361.6 452.9 368.1 450 366.8 446.4 365.5 442.1 355.7 444.7 355.2 453.7Z"/>
          <path d="M380.8 437.7C378.7 429 390.4 425.5 393 434L398 452.5 401.6 438.5C403.7 430.4 412.8 431.6 414.7 437.6L420.9 450.5 423.1 430.6C423.9 422.5 436.1 423.2 435.1 432.1 434.1 445.2 432.5 454.8 430.3 461 427.8 468.3 419.4 468.1 415.7 462.3L409.5 451.5 405.6 463.4C403.4 471.2 394.6 470.8 391.1 465 386.9 458.7 383.2 447.3 380.8 437.7Z"/>
          <path d="M451.2 424.3C445.9 416.5 457.3 408.3 463.1 416.1L474.5 433.1 485.1 416.4C490.3 408.3 503.4 415.3 497.9 423.7L482.8 444.7 482.6 463C482.3 473.6 466.6 473.8 466.5 463L466.3 445Z"/>
          <path d="M505.5 453.7C506.1 460.4 514.1 461.9 520 457.9 526.9 453.6 532.7 461.6 526.7 466.8 517.6 475 493.4 472.9 493.3 453.6 493.2 439.2 503.5 427.4 516.8 428.3 528.7 429.1 534.5 439.7 528.7 448.3 524.9 454.5 514.8 455.9 505.5 453.7ZM507 444.6C513.5 446.5 520.1 445.8 520 441.6 519.8 436.5 509.8 436.6 507 444.6Z"/>
          <path d="M561 466.6C549.2 476.2 531.4 470.5 534.1 454.7 536.6 439.8 552.2 428.2 564.5 435.2 567.6 437 573.9 438.3 573.4 445.1 572.4 453.8 572.5 460.6 573.3 465.9 574.6 474.8 562.3 476.1 561 466.6ZM558.5 445.3C553.6 442.1 542.3 455.1 546.7 459.1 551.1 463.8 563.4 449.5 558.5 445.3Z"/>
          <path d="M582.3 438C583.3 429.3 594.6 431.7 593.7 439.4 599.4 433.1 611.3 433.7 611.6 441.7 611.7 446.5 608.1 448.7 603.9 447.8 597 446.4 593.9 450.6 593.3 456.7L591.8 469.4C590.9 478.1 577.9 476.5 579 467.7Z"/>
          <path d="M624.5 430.4C627.4 423 639.5 427 635.8 435.4L625.5 459.3C622.5 466.4 612.5 463.1 615.1 455.7ZM616.4 467.5C625.1 470.5 618.8 483.8 610.7 480 603.2 476.4 608.6 464.7 616.4 467.5Z"/>
        </g>
        <g fill="none" strokeWidth="7.5" strokeLinecap="round">
          <path stroke="#f9a183" d="M229 434.6C245 431.4 261.5 423 263.6 406.2 266.1 387.1 243 390.4 241.5 401.8 239.6 414.2 258.7 413.6 269.7 396.9 274.8 389.5 276.2 379.7 273.1 371.6"/>
          <path stroke="#ffcf64" strokeWidth="7" d="M578 525.8C596.3 536.4 620.1 526.1 622.2 511.9 624.1 497.7 605.2 500 607.8 512 610.9 525.7 651 523.4 650 497.1"/>
        </g>
        <g fill="#ffcf64">
          <path d="M278 337.9C272.9 335.1 277.2 327.7 281.9 330.1L299.3 340.2C303 342.8 300.1 347.6 296.2 345.9ZM297 312.4C294.5 307.1 302.9 303.7 305.1 309.1L313.8 329.5C315.4 333.9 310.5 336.4 307.7 332.7ZM326.8 310.2C327.5 304.5 336.2 304.7 335.6 311L331.3 327.7C330.5 331.3 324.3 330.4 324.7 326.2Z"/>
          <path d="M627 392.2C627 387.2 635.3 387.3 634.8 392.9L633.8 406.8C633.4 410.1 628.2 410.1 627.8 406.5ZM651.2 393.9C654.5 389.2 661.2 393.5 657.9 398.1L647.1 411.5C644.2 415.1 639.9 411.3 642.3 407.7ZM652.3 417.8L665.6 413.5C670.8 412 673.1 419.9 667.9 421.2L654.3 423.3C650.4 423.8 649.1 419 652.3 417.8Z"/>
        </g>
        <g fill="#a2b88e">
          <rect x="235" y="486" width="21" height="13" rx="2" transform="rotate(-32 245 492)"/>
          <rect x="656" y="467" width="19" height="12" rx="2" transform="rotate(35 666 473)"/>
        </g>
        <g fill="#fdaa90">
          <rect x="594" y="365" width="19" height="11" rx="2" transform="rotate(-40 603 370)"/>
          <rect x="273" y="517" width="11" height="15" rx="2" transform="rotate(31 278 524)"/>
        </g>
      </svg>
    </>
  );
}

export default function YearVerse2027Dialog({ lang, claim, initialPassage, onClose, onClaim, onProfile }: Props) {
  const copy = yearVerseCopy[lang];
  const [claiming, setClaiming] = useState(false);
  const [claimFailed, setClaimFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [phase, setPhase] = useState<"loading" | "shuffle" | "ready" | "failed">("loading");
  const [file, setFile] = useState<File | null>(null);
  const [message, setMessage] = useState("");
  const [action, setAction] = useState<"save" | "share" | null>(null);
  const [encodingFailed, setEncodingFailed] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const burst = useRef<HTMLCanvasElement>(null);
  const animateDraw = useRef(false);
  const passage = useRef<YearVersePassage | null>(null);
  const inFlight = useRef(false);
  const notice = claim && getBibleCopyrightInfo(claim.translationId);
  const { cardId, translationId, claimedOn } = claim ?? {};
  const eventYear = claimedOn ? Number(claimedOn.slice(0, 4)) : 2027;
  // The album can pass its loaded text. Ignore a stale card during a year change.
  const initialText = initialPassage && initialPassage.cardId === cardId
    && initialPassage.translationId === translationId
    && (initialPassage.eventYear === undefined || initialPassage.eventYear === eventYear)
    ? initialPassage.text : undefined;

  async function draw() {
    if (inFlight.current || !onClaim || claim) return;
    inFlight.current = true;
    animateDraw.current = true;
    setClaiming(true);
    setClaimFailed(false);
    try {
      // The parent records the receipt before the first frame of the draw.
      await onClaim();
    } catch {
      animateDraw.current = false;
      setClaimFailed(true);
    } finally {
      inFlight.current = false;
      setClaiming(false);
    }
  }

  // Paint an already loaded album card before the first frame. Primitive
  // dependencies also keep unrelated profile renders from restarting a draw.
  useLayoutEffect(() => {
    const holder = stage.current;
    if (!holder || !cardId || !translationId || !claimedOn) return;
    const receipt = { cardId, translationId, claimedOn };
    const controller = new AbortController();
    const { signal } = controller;
    let stop: (() => void) | undefined;
    setPhase("loading");
    setMessage("");
    setFile(null);
    setEncodingFailed(false);
    const complete = () => {
      animateDraw.current = false;
      setPhase("ready");
    };

    // Loading or exporting may fail after the receipt has been committed.
    // Retry this exact reference and edition; never claim again for a retry.
    void (async () => {
      let verse = passage.current;
      if (!verse || verse.cardId !== cardId || verse.translationId !== translationId || verse.eventYear !== eventYear) {
        const source = initialText
          ? { cardId, translationId, title: yearVerseReference(cardId, translationId).title, text: initialText }
          : await fetchYearVersePassage(cardId, translationId, signal);
        verse = { ...source, eventYear };
      }
      if (signal.aborted) return;
      const winner = paintYearVerse(document.createElement("canvas"), verse);
      passage.current = verse;
      winner.lang = TRANSLATION_LANG[translationId].toLowerCase();
      if (animateDraw.current) {
        setPhase("shuffle");
        stop = beginYearVerseShuffle(holder, winner, receipt, burst.current, complete);
      } else {
        holder.replaceChildren(winner);
        complete();
      }
      // Prepare offscreen before a tap to preserve Safari's share gesture.
      void (async () => {
        const image = paintYearVerse(document.createElement("canvas"), verse, 2);
        const png = await makeYearVerseFile(image, receipt);
        if (!signal.aborted) setFile(png);
      })().catch(() => { if (!signal.aborted) setEncodingFailed(true); });
    })().catch(() => { if (!signal.aborted) setPhase("failed"); });

    return () => {
      controller.abort();
      stop?.();
      holder.replaceChildren();
    };
  }, [cardId, translationId, claimedOn, initialText, eventYear, attempt]);

  async function exportCard(kind: "save" | "share") {
    if (inFlight.current || !file || !passage.current) return;
    inFlight.current = true;
    setAction(kind);
    setMessage("");
    try {
      const result = await (kind === "save" ? saveYearVerse(file) : shareYearVerse(file, passage.current));
      if (result === "saved" || result === "download") setMessage(copy[result]);
    } catch (error) {
      setMessage(yearVerseExportError(error, kind, lang));
    } finally {
      inFlight.current = false;
      setAction(null);
    }
  }

  const ready = phase === "ready";
  const failed = phase === "failed";
  const waiting = phase === "loading" || failed;
  const isProfile = !onClaim;
  return (
    <HomeHubDialog open title={copy.label(eventYear)} closeLabel={copy.close} hideTitle onClose={onClose}
      busy={claiming || !!action} boundarySelector={isProfile ? ".roots-desktop-profile" : undefined}
      dialogClassName={`${styles.dialog} ${claim ? styles.result : styles.invitation}`}
      backdropDecoration={!isProfile && claim ? <canvas aria-hidden="true" ref={burst} className={styles.burst} /> : null}>
      {!claim ? (
        <div className={styles.intro}>
          <Invitation />
          <h3>{copy.title}</h3>
          <button type="button" className={styles.primary} onClick={draw} disabled={claiming || !onClaim}>
            {claiming ? copy.preparing : claimFailed ? copy.retry : copy.draw}
            {!claiming && <ChevronRight size={20} aria-hidden="true" />}
          </button>
          {claimFailed && <p role="alert" className={styles.message}>{copy.claimError}</p>}
        </div>
      ) : (
        <>
          {waiting && (
            <div className={styles.loading} role="status">
              {failed ? copy.loadError : copy.preparing}
              {failed && <button type="button" className={styles.primary} onClick={() => setAttempt(n => n + 1)}>{copy.retry}</button>}
            </div>
          )}
          <div hidden={waiting} className={`${styles.presentation} ${ready ? "" : styles.moving} ${onProfile && notice?.url ? styles.extendedCredit : ""}`}>
            <p className={styles.blessing} lang={lang}>{copy.blessing(eventYear)}</p>
            <div className={`${styles.stage} ${isProfile && ready ? styles.enlarged : ""}`} ref={stage} aria-hidden={!ready} />
            <div className={styles.controls} lang={lang}>
              <div className={styles.actions}>
                <button type="button" className={styles.primary} disabled={!ready || !file || !!action} onClick={() => exportCard("save")}>
                  <Download size={18} aria-hidden="true" />{action === "save" ? copy.saving : copy.save}
                </button>
                <button type="button" className={styles.outline} disabled={!ready || !file || !!action} onClick={() => exportCard("share")}>
                  <Share2 size={18} aria-hidden="true" />{action === "share" ? copy.sharing : copy.share}
                </button>
              </div>
              {onProfile && (
                <button type="button" className={styles.profile} disabled={!ready || !!action} onClick={onProfile}>
                  <UserRound size={16} aria-hidden="true" />{copy.profile}<ChevronRight size={16} aria-hidden="true" />
                </button>
              )}
              {notice && <p className={styles.credit}>{notice.notice}
                {notice.url && <> <a href={notice.url} target="_blank" rel="noopener noreferrer">{notice.linkLabel || notice.url}</a></>}
              </p>}
              {encodingFailed && <p className={styles.message} role="alert">{copy.saveError}{" "}
                <button type="button" onClick={() => setAttempt(n => n + 1)}>{copy.retry}</button></p>}
            </div>
          </div>
          <div role="status" className={phase === "shuffle" ? styles.srOnly : styles.message}>
            {phase === "shuffle" ? copy.shuffling : message}
          </div>
        </>
      )}
    </HomeHubDialog>
  );
}
