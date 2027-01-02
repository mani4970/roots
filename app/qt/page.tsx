"use client";
import { useCallback, useContext, useEffect, useRef, useState } from "react";
import "./desktop-overview.css";
import { QTDesktopContext } from "./QTDesktopContext";
import QTDraftRestartConfirm from "@/components/QTDraftRestartConfirm";
import OverviewTabLoading, { useInitialOverviewWait } from "@/components/OverviewTabLoading";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase";
import { isSignedOutAuthError } from "@/lib/authErrorCopy";
import { storageSet } from "@/lib/clientStorage";
import {
  getPreferredTranslationForLang,
  getStoredLang,
  savePreferredTranslationLocally,
  useLang,
} from "@/lib/useLang";
import { isLang, t, type TKey } from "@/lib/i18n";
import { scheduledPassageChange } from "@/lib/qtScheduledPassage";
import { translateBibleRef } from "@/lib/bibleBooks";
import { buildQTPhotoHref, buildQTWriteHref, consumeReturningFromQTWriter, type QTSchedule } from "@/lib/qtEntry";
import { loadQTDraftBackup, removeQTDraftBackup } from "@/lib/qtDraftBackup";
import { getQtDraftSessionUser, withQtDraftTimeout } from "@/lib/qtDraftSync";
import { getDateLocale, getLocalDateString, parseLocalDateString } from "@/lib/date";
import { useChallengeLocalDate } from "@/lib/useChallengeLocalDate";
import { ESV_ATTRIBUTION_URL, ESV_TRANSLATION_ID } from "@/lib/esvBible";
import { parseSundaySermonRef } from "@/lib/sundaySermonRef";
import { useAndroidBackHandler } from "@/lib/androidBackNavigation";
import { ChevronRight, Loader2, Plus, ChevronDown, HelpCircle, X, BookOpen, HandHeart, Sparkles, MessageCircle, Leaf, CheckCircle2, PenLine, CalendarDays, ImagePlus } from "lucide-react";

const QT_GUIDE_KEYS: { icon: "prayer" | "book" | "sparkles" | "reflect" | "leaf" | "complete"; titleKey: TKey; descKey: TKey; exKey: TKey }[] = [
  { icon: "prayer", titleKey: "qt_g1_title", descKey: "qt_g1_desc", exKey: "qt_g1_ex" },
  { icon: "book", titleKey: "qt_g2_title", descKey: "qt_g2_desc", exKey: "qt_g2_ex" },
  { icon: "sparkles", titleKey: "qt_g3_title", descKey: "qt_g3_desc", exKey: "qt_g3_ex" },
  { icon: "reflect", titleKey: "qt_g4_title", descKey: "qt_g4_desc", exKey: "qt_g4_ex" },
  { icon: "leaf", titleKey: "qt_g5_title", descKey: "qt_g5_desc", exKey: "qt_g5_ex" },
  { icon: "complete", titleKey: "qt_g6_title", descKey: "qt_g6_desc", exKey: "qt_g6_ex" },
];

function QTGuideIcon({ icon, size = 20 }: { icon: typeof QT_GUIDE_KEYS[number]["icon"]; size?: number }) {
  if (icon === "prayer") return <HandHeart size={size} strokeWidth={1.9} />;
  if (icon === "book") return <BookOpen size={size} strokeWidth={1.9} />;
  if (icon === "sparkles") return <Sparkles size={size} strokeWidth={1.9} />;
  if (icon === "reflect") return <MessageCircle size={size} strokeWidth={1.9} />;
  if (icon === "leaf") return <Leaf size={size} strokeWidth={1.9} />;
  return <CheckCircle2 size={size} strokeWidth={1.9} />;
}

function QTModalCloseButton({
  onClick,
  label,
  color = "var(--text3)",
  iconSize = 20,
}: {
  onClick: () => void;
  label: string;
  color?: string;
  iconSize?: number;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      style={{
        width: 44,
        height: 44,
        margin: "-10px -12px -10px 0",
        padding: 0,
        flexShrink: 0,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "none",
        border: "none",
        color,
        cursor: "pointer",
      }}
    >
      <X size={iconSize} aria-hidden="true" />
    </button>
  );
}

type QTRecord = {
  id: string;
  date: string;
  bible_ref?: string | null;
  key_verse?: string | null;
  bible_version?: string | null;
  qt_mode?: string | null;
  meditation?: string | null;
  [key: string]: any;
};

async function checkOverviewUser(supabase: ReturnType<typeof createClient>) {
  let failure: unknown;
  const user = await getQtDraftSessionUser(supabase, (stage, error) => {
    if (stage === "user_check") failure = error;
  });
  return { user, signedOut: !user && isSignedOutAuthError(failure) };
}

async function fetchHistoryPreviews(
  supabase: ReturnType<typeof createClient>,
  ownerId: string,
  signal: AbortSignal,
): Promise<QTRecord[]> {
  const rpc = "get_own_qt_history_previews";
  let { data, error } = await supabase.rpc(rpc, { p_expected_user_id: ownerId }).abortSignal(signal);

  // During rollout only a missing SQL 196 function permits the old query.
  // A slow, denied or cancelled request must not trigger a second download.
  if (!signal.aborted && error && (error.code === "PGRST202" || error.code === "42883")
    && [error.message, error.details, error.hint].some(value => value?.includes(rpc))) {
    ({ data, error } = await supabase.from("qt_records")
      .select("id,date,bible_ref,key_verse,bible_version,qt_mode,meditation")
      .eq("user_id", ownerId).eq("is_draft", false)
      .order("date", { ascending: false })
      .abortSignal(signal));
  }

  if (error) throw error;
  if (!Array.isArray(data)) throw new Error("Invalid reflection history response");
  return data;
}

type QTMonthGroup = {
  key: string;
  month: number;
  records: QTRecord[];
};

type QTModalHistoryKind =
  | "draft"
  | "catch-up"
  | "photo-passage"
  | "passage"
  | "start"
  | "guide";

function isQTModalHistoryKind(value: unknown): value is QTModalHistoryKind {
  return value === "draft"
    || value === "catch-up"
    || value === "photo-passage"
    || value === "passage"
    || value === "start"
    || value === "guide";
}

function isDailyQTModal(kind: QTModalHistoryKind | null) {
  return kind === "draft" || kind === "start" || kind === "passage" || kind === "photo-passage";
}

type TodayQT = {
  date: string;
  userId: string;
  done: boolean;
  hasDraft: boolean;
  schedule: QTSchedule | null;
};

function getYearMonthKey(dateValue = getLocalDateString()) {
  const date = parseLocalDateString(dateValue);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

function getMonthGroups(recordsForYear: QTRecord[], year: number): QTMonthGroup[] {
  const grouped = recordsForYear.reduce((acc, record) => {
    const date = parseLocalDateString(record.date);
    const month = date.getMonth() + 1;
    const key = `${year}-${String(month).padStart(2, "0")}`;

    if (!acc[key]) {
      acc[key] = { key, month, records: [] };
    }

    acc[key].records.push(record);
    return acc;
  }, {} as Record<string, QTMonthGroup>);

  return Object.values(grouped).sort((a, b) => b.month - a.month);
}

function scheduledCardRef(date: string, schedule: QTSchedule, translation: number) {
  const { book, chapter, start_verse: start, end_verse: end, end_chapter: last } = schedule;
  if (last && last !== chapter) return `${book} ${chapter}:${start}~${last}:${end}`;
  const ref = `${book} ${chapter}:${start}${end === start ? "" : `-${end}`}`;
  const change = scheduledPassageChange(date, ref, translation);
  return change?.cross ? change.ref.replace("-", "~") : change?.ref ?? ref;
}

export default function QTPage() {
  const router = useRouter();
  const lang = useLang();
  const wideDesktop = useContext(QTDesktopContext);
  const [records, setRecords] = useState<QTRecord[]>([]);
  const localDate = useChallengeLocalDate();
  const [todayData, setTodayData] = useState<TodayQT | null>(null);
  const [failedDate, setFailedDate] = useState("");
  const [retryDayRead, setRetryDayRead] = useState(0);
  const [finishedDay, setFinishedDay] = useState("");
  const overviewOwner = useRef<string | null>(null);
  const accountVersion = useRef(0);
  const lastRequestedDate = useRef("");
  const currentDay = todayData?.date === localDate ? todayData : null;
  const todayDone = currentDay?.done ?? false;
  const hasDraft = currentDay?.hasDraft ?? false;
  const todaySchedule = currentDay?.schedule ?? null;
  const dayReadFailed = !!localDate && failedDate === localDate;
  const draftCheckPending = !currentDay && !dayReadFailed;
  const [historyStatus, setHistoryStatus] = useState<"loading" | "ready" | "error" | "auth-error" | "overview-error">("loading");
  const historyRequest = useRef<AbortController | null>(null);
  const [selectedYear, setExpandedYear] = useState<number | null>();
  const [monthChoices, setMonthChoices] = useState<Record<string, boolean>>({});
  const pressedBackdrop = useRef<HTMLDivElement | null>(null);
  const [showStartModal, setShowStartModal] = useState(false);
  const [showPassageChoiceModal, setShowPassageChoiceModal] = useState(false);
  const [showPhotoPassageChoiceModal, setShowPhotoPassageChoiceModal] = useState(false);
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [guidePage, setGuidePage] = useState(0);
  const [showDraftPopup, setShowDraftPopup] = useState(false);
  const [restart, setRestart] = useState(false);
  const [deletingDraft, setDeletingDraft] = useState(false);
  const yesterday = (() => { const d = new Date(); d.setDate(d.getDate() - 1); return getLocalDateString(d); })();
  const [showCatchUpModal, setShowCatchUpModal] = useState(false);
  const [catchUpDate, setCatchUpDate] = useState(yesterday);
  const [preferredTranslation, setPreferredTranslation] = useState(() => {
    const activeLang = getStoredLang() ?? lang;
    return getPreferredTranslationForLang(activeLang);
  });
  // Keep the original calendar row for navigation. The writer resolves its own
  // active Bible version after checking for drafts and local preferences.
  const todayCardRef = todaySchedule ? scheduledCardRef(localDate, todaySchedule, preferredTranslation) : "";
  const [toast, setToast] = useState<string | null>(null);
  const activeQTModalRef = useRef<QTModalHistoryKind | null>(null);
  const hasQTModalHistoryEntryRef = useRef(false);
  const suppressDraftPopupAfterWriterReturnRef = useRef<boolean | null>(null);

  function shouldSuppressDraftPopupAfterWriterReturn() {
    if (suppressDraftPopupAfterWriterReturnRef.current === null) {
      suppressDraftPopupAfterWriterReturnRef.current = consumeReturningFromQTWriter();
    }
    return suppressDraftPopupAfterWriterReturnRef.current;
  }

  useAndroidBackHandler(() => {
    if (!activeQTModalRef.current) return false;
    closeQTModal();
    return true;
  });

  const setVisibleQTModal = useCallback((kind: QTModalHistoryKind | null) => {
    activeQTModalRef.current = kind;
    setRestart(false);
    setShowDraftPopup(kind === "draft");
    setShowCatchUpModal(kind === "catch-up");
    setShowPhotoPassageChoiceModal(kind === "photo-passage");
    setShowPassageChoiceModal(kind === "passage");
    setShowStartModal(kind === "start");
    setShowGuideModal(kind === "guide");
  }, []);

  function currentHistoryState() {
    return window.history.state && typeof window.history.state === "object"
      ? window.history.state
      : {};
  }

  function openQTModal(kind: QTModalHistoryKind) {
    if (activeQTModalRef.current === kind) return;

    try {
      const historyState = currentHistoryState();
      const modalState = { ...historyState, rootsQTModal: kind, rootsQTDate: isDailyQTModal(kind) ? getLocalDateString() : null };
      if (
        hasQTModalHistoryEntryRef.current
        || isQTModalHistoryKind(historyState.rootsQTModal)
      ) {
        window.history.replaceState(
          modalState,
          "",
          window.location.href,
        );
      } else {
        window.history.pushState(
          modalState,
          "",
          window.location.href,
        );
      }
      hasQTModalHistoryEntryRef.current = true;
    } catch {
      hasQTModalHistoryEntryRef.current = false;
    }

    setVisibleQTModal(kind);
  }

  function closeQTModal() {
    if (restart) {
      if (!deletingDraft) setRestart(false);
      return;
    }
    const historyKind = isQTModalHistoryKind(window.history.state?.rootsQTModal)
      ? window.history.state.rootsQTModal
      : null;
    if (historyKind) {
      window.history.back();
      return;
    }

    hasQTModalHistoryEntryRef.current = false;
    setVisibleQTModal(null);
  }

  const desktopBackdropEvents = wideDesktop ? {
    onPointerDown(event: React.PointerEvent<HTMLDivElement>) {
      pressedBackdrop.current = event.target === event.currentTarget ? event.currentTarget : null;
    },
    onPointerUp(event: React.PointerEvent<HTMLDivElement>) {
      if (event.target !== event.currentTarget) pressedBackdrop.current = null;
    },
    onClick(event: React.MouseEvent<HTMLDivElement>) {
      const startedOutside = pressedBackdrop.current === event.currentTarget;
      pressedBackdrop.current = null;
      if (event.target === event.currentTarget && (startedOutside || event.detail === 0)) closeQTModal();
    },
  } : undefined;

  function navigateFromQTModal(href: string) {
    const canReplaceModalEntry = isQTModalHistoryKind(
      window.history.state?.rootsQTModal,
    );
    hasQTModalHistoryEntryRef.current = false;
    setVisibleQTModal(null);

    if (canReplaceModalEntry) {
      const historyState = currentHistoryState();
      const nextHistoryState = { ...historyState };
      delete nextHistoryState.rootsQTModal;
      delete nextHistoryState.rootsQTDate;
      window.history.replaceState(nextHistoryState, "", window.location.href);
      router.replace(href);
      return;
    }
    router.push(href);
  }

  function showToast(message: string) {
    setToast(message);
    window.setTimeout(() => setToast(null), 2400);
  }

  useEffect(() => {
    function restoreQTModal(state: typeof window.history.state) {
      const kind = state?.rootsQTModal;
      const expired = state?.rootsQTDate && state.rootsQTDate !== getLocalDateString();
      const visible = isQTModalHistoryKind(kind) && !expired ? kind : null;
      hasQTModalHistoryEntryRef.current = isQTModalHistoryKind(kind);
      setVisibleQTModal(visible);
    }
    const entryUrl = new URL(window.location.href);
    const openCatchUpOnEntry = entryUrl.searchParams.get("open") === "catch-up";
    if (openCatchUpOnEntry) {
      // Give the tab its own history entry beneath the date picker.
      entryUrl.searchParams.delete("open");
      window.history.replaceState(currentHistoryState(), "", entryUrl);
      openQTModal("catch-up");
    } else {
      restoreQTModal(window.history.state);
    }

    const handleQTPopState = (event: PopStateEvent) => restoreQTModal(event.state);
    window.addEventListener("popstate", handleQTPopState);
    return () => {
      overviewOwner.current = null;
      window.removeEventListener("popstate", handleQTPopState);
    };
  }, [setVisibleQTModal]);

  // New reflections follow the current app language. A detected draft is
  // resumed with its own bible_version instead of being reset here.
  useEffect(() => {
    if (draftCheckPending || hasDraft) return;
    const storedLang = getStoredLang();
    if (!storedLang || storedLang !== lang) return;

    const nextTranslation = getPreferredTranslationForLang(lang);
    savePreferredTranslationLocally(lang, nextTranslation);
    setPreferredTranslation(current => current === nextTranslation ? current : nextTranslation);
  }, [lang, draftCheckPending, hasDraft]);

  const resetOverviewOwner = useCallback(() => {
    historyRequest.current?.abort();
    historyRequest.current = null;
    overviewOwner.current = null;
    setRecords([]);
    setTodayData(null);
    if (isDailyQTModal(activeQTModalRef.current)) setVisibleQTModal(null);
  }, [setVisibleQTModal]);

  const reloadForAccountChange = useCallback(() => {
    accountVersion.current++;
    resetOverviewOwner();
    setHistoryStatus("loading");
    setRetryDayRead(attempt => attempt + 1);
  }, [resetOverviewOwner]);

  useEffect(() => {
    let sessionOwner: string | null | undefined;
    const { data: { subscription } } = createClient().auth.onAuthStateChange((event, session) => {
      const previous = overviewOwner.current ?? sessionOwner;
      sessionOwner = session?.user.id ?? null;
      if (event !== "INITIAL_SESSION" && previous !== undefined && sessionOwner !== previous) reloadForAccountChange();
    });
    return () => {
      subscription.unsubscribe();
      historyRequest.current?.abort();
      historyRequest.current = null;
    };
  }, [reloadForAccountChange]);

  async function loadHistory(supabase = createClient(), userId?: string) {
    historyRequest.current?.abort();
    const request = new AbortController();
    historyRequest.current = request;
    setHistoryStatus("loading");
    try {
      let ownerId = userId;
      if (!ownerId) {
        const { user, signedOut } = await checkOverviewUser(supabase);
        if (request !== historyRequest.current) return;
        if (!user) {
          if (signedOut) { resetOverviewOwner(); router.push("/login"); }
          else setHistoryStatus("auth-error");
          return;
        }
        ownerId = user.id;
      }
      if (ownerId !== overviewOwner.current) {
        reloadForAccountChange();
        return;
      }

      const data = await withQtDraftTimeout(
        fetchHistoryPreviews(supabase, ownerId, request.signal),
        20_000, "qt overview history", () => request.abort(),
      );
      if (request !== historyRequest.current) return;
      setRecords(data);
      setHistoryStatus("ready");
    } catch {
      if (request === historyRequest.current) setHistoryStatus("error");
    } finally {
      if (request === historyRequest.current) historyRequest.current = null;
    }
  }

  async function loadProfileTranslation(supabase: ReturnType<typeof createClient>, userId: string) {
    const { data: prof } = await supabase.from("profiles")
      .select("preferred_language,preferred_translation").eq("id", userId).single();
    if (overviewOwner.current !== userId) return;
    const profileLang = isLang(prof?.preferred_language) ? prof.preferred_language : null;
    const activeLang = getStoredLang() ?? profileLang ?? lang;
    const safeTranslation = getPreferredTranslationForLang(activeLang, prof?.preferred_translation, profileLang);
    savePreferredTranslationLocally(activeLang, safeTranslation);
    setPreferredTranslation(safeTranslation);
  }

  useEffect(() => {
    if (!localDate) return;
    let cancelled = false;
    const version = accountVersion.current;
    const isCurrent = () => !cancelled && version === accountVersion.current && localDate === getLocalDateString();
    // A manual retry of a still-pending first read retains draft recovery.
    const firstRead = !overviewOwner.current || (!finishedDay && lastRequestedDate.current === localDate);
    const suppressDraftPopup = activeQTModalRef.current === "catch-up";
    if (!firstRead && lastRequestedDate.current !== localDate && isDailyQTModal(activeQTModalRef.current)) {
      closeQTModal();
      setVisibleQTModal(null);
    }
    lastRequestedDate.current = localDate;
    setTodayData(null);
    setFailedDate("");
    if (!overviewOwner.current) setHistoryStatus("loading");

    async function readToday() {
      const supabase = createClient();
      let initialFallback: TodayQT | null = null;
      try {
        const { user, signedOut } = await checkOverviewUser(supabase);
        if (!isCurrent()) return;
        if (!user) {
          resetOverviewOwner();
          if (signedOut) { router.push("/login"); return; }
          setFailedDate(localDate);
          setHistoryStatus("overview-error");
          return;
        }
        if (overviewOwner.current !== user.id) {
          if (overviewOwner.current) resetOverviewOwner();
          overviewOwner.current = user.id;
          void loadHistory(supabase, user.id);
          void loadProfileTranslation(supabase, user.id).catch(error => console.warn("qt profile load failed", error));
        }

        const localDraft = !!loadQTDraftBackup(user.id, localDate);
        const day = { date: localDate, userId: user.id, done: false, hasDraft: localDraft, schedule: null };
        if (firstRead) initialFallback = day;
        const { data: rows, error } = await withQtDraftTimeout(
          supabase.from("qt_records").select("id,is_draft")
            .eq("user_id", user.id).eq("date", localDate).order("created_at", { ascending: false }),
          8_000, "qt overview draft check",
        );
        if (!isCurrent() || overviewOwner.current !== user.id) return;
        if (error) throw error;
        const done = !!rows?.some(row => row.is_draft === false);
        const draftExists = !done && (localDraft || !!rows?.some(row => row.is_draft === true));
        if (done && localDraft) removeQTDraftBackup(user.id, localDate);
        const confirmedDay = { ...day, done, hasDraft: draftExists };
        if (firstRead || done || draftExists) {
          setTodayData(confirmedDay);
        }
        if (firstRead && draftExists && !suppressDraftPopup && activeQTModalRef.current !== "catch-up" && !shouldSuppressDraftPopupAfterWriterReturn()) {
          openQTModal("draft");
        }
        if (done) return;
        const schedule = parseLocalDateString(localDate).getDay() === 0 ? null : await withQtDraftTimeout(
          supabase.from("qt_schedule").select("book,chapter,start_verse,end_verse,end_chapter,title")
            .eq("date", localDate).maybeSingle(),
          8_000, "qt overview schedule",
        ).catch(error => ({ data: null, error }));
        if (!isCurrent() || overviewOwner.current !== user.id) return;
        if (schedule?.error && !firstRead && !draftExists) throw schedule.error;
        // A user may have already acted on a confirmed draft while the optional passage loaded.
        setTodayData(previous => ({
          ...(previous?.date === localDate && previous.userId === user.id ? previous : confirmedDay),
          schedule: schedule?.data ?? null,
        }));
      } catch (error) {
        if (!isCurrent()) return;
        console.error("qt load failed", error);
        if (firstRead && initialFallback) {
          // Preserve the original cold-start fallback, including an owner's on-device draft.
          setTodayData(previous => previous ?? initialFallback);
          showToast(t("qt_error_load", lang));
        } else {
          setFailedDate(localDate);
          if (!overviewOwner.current) setHistoryStatus("overview-error");
        }
      } finally {
        // A confirmed draft check can precede the passage. No passage is valid too.
        if (isCurrent()) setFinishedDay(localDate);
      }
    }
    void readToday();
    return () => { cancelled = true; };
  }, [localDate, retryDayRead]);

  const waitingForDay = !localDate || finishedDay !== localDate;
  const overviewAuthFailed = historyStatus === "overview-error";
  const authFailed = overviewAuthFailed || historyStatus === "auth-error";
  const modalOpen = showCatchUpModal || (showDraftPopup && hasDraft) || showGuideModal
    || showStartModal || showPassageChoiceModal || showPhotoPassageChoiceModal;
  const preparingOverview = useInitialOverviewWait(
    !modalOpen && !toast && !dayReadFailed && historyStatus !== "error" && !authFailed
    && (waitingForDay || historyStatus === "loading"),
  );
  if (preparingOverview) {
    return <OverviewTabLoading lang={lang} insideQTLayout onRetry={() => {
      if (waitingForDay || !overviewOwner.current) setRetryDayRead(attempt => attempt + 1);
      // Until an owner is known, readToday starts the initial history query.
      if (historyStatus === "loading" && overviewOwner.current) void loadHistory();
    }} />;
  }

  function canStartToday() {
    return !!currentDay && currentDay.date === getLocalDateString() && !currentDay.done;
  }

  const currentMonth = getYearMonthKey();
  const currentMonthRecords: QTRecord[] = [];
  const byYear: Record<number, QTRecord[]> = {};
  for (const record of records) {
    if (wideDesktop && getYearMonthKey(record.date) === currentMonth) {
      currentMonthRecords.push(record);
    } else {
      const year = parseLocalDateString(record.date).getFullYear();
      (byYear[year] ??= []).push(record);
    }
  }
  const years = Object.keys(byYear).map(Number).sort((a, b) => b - a);
  const defaultYear = wideDesktop ? years[0] : new Date().getFullYear();
  const expandedYear = selectedYear === undefined ? defaultYear : selectedYear;
  const currentGuide = QT_GUIDE_KEYS[guidePage];

  function startQT(mode: "6step" | "sunday" | "free", passageSource: "scheduled" | "custom" = "scheduled") {
    if (!canStartToday()) return;
    navigateFromQTModal(buildQTWriteHref({
      mode,
      preferredTranslation,
      todaySchedule,
      useTodaySchedule: passageSource === "scheduled",
      sundayContext: mode === "free" && isSundayToday,
      entry: "qt",
    }));
  }

  function startPhotoReflection(passageSource: "scheduled" | "custom" = "scheduled") {
    if (!canStartToday()) return;
    navigateFromQTModal(buildQTPhotoHref({
      preferredTranslation,
      todaySchedule,
      useTodaySchedule: passageSource === "scheduled",
      sundayContext: isSundayToday,
      entry: "qt",
    }));
  }

  async function deleteDraftAndStart() {
    if (!restart || deletingDraft || !canStartToday() || !currentDay?.hasDraft) return;
    const { date, userId } = currentDay;
    const supabase = createClient();
    setDeletingDraft(true);
    try {
      const user = await getQtDraftSessionUser(supabase);
      if (!user) throw new Error("No authenticated user for QT draft deletion");
      if (activeQTModalRef.current !== "draft" || user.id !== userId || overviewOwner.current !== userId || date !== getLocalDateString()) return;
      const request = new AbortController();
      const { error } = await withQtDraftTimeout(
        supabase.from("qt_records").delete()
          .eq("user_id", userId).eq("date", date).eq("is_draft", true)
          .abortSignal(request.signal),
        8_000, "delete QT draft", () => request.abort(),
      );
      if (error) throw error;
      const localDraftRemoved = removeQTDraftBackup(userId, date);
      if (!localDraftRemoved) throw new Error("Could not remove the device draft backup");
      if (overviewOwner.current !== userId || date !== getLocalDateString()) return;
      setTodayData(previous => previous?.date === date && previous.userId === userId ? { ...previous, hasDraft: false } : previous);
      if (activeQTModalRef.current === "draft") openQTModal("start");
    } catch (error) {
      console.error("qt draft delete failed", error);
      showToast(t("qt_error_draft_delete", lang));
    } finally {
      setDeletingDraft(false);
    }
  }


  function startCatchUp(mode: "6step" | "free" | "sunday" | "photo") {
    const targetDate = catchUpDateOptions.includes(catchUpDate) ? catchUpDate : catchUpDateOptions[0];
    if (!targetDate) {
      showToast(t("qt_catchup_no_dates", lang));
      return;
    }
    if (mode === "photo") {
      navigateFromQTModal(buildQTPhotoHref({
        preferredTranslation,
        useTodaySchedule: false,
        date: targetDate,
        catchup: true,
        sundayContext: parseLocalDateString(targetDate).getDay() === 0,
        entry: "qt",
      }));
      return;
    }

    const params = new URLSearchParams({
      mode,
      date: targetDate,
      catchup: "true",
      translation: String(preferredTranslation),
    });
    if (mode === "free" && parseLocalDateString(targetDate).getDay() === 0) {
      params.set("sundayContext", "true");
    }
    params.set("entry", "qt");
    navigateFromQTModal(`/qt/write?${params.toString()}`);
  }

  const completedRecordDates = new Set(records.map(r => r.date));
  const catchUpDateOptions = historyStatus === "ready" ? Array.from({ length: 60 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (i + 1));
    return getLocalDateString(d);
  }).filter(d => !completedRecordDates.has(d)) : [];

  const retryOverview = () => setRetryDayRead(attempt => attempt + 1);
  const historyNotice = historyStatus === "loading" ? (
    <div role="status" aria-label={t("loading", lang)} style={{ display: "flex", justifyContent: "center", padding: 40 }}>
      <Loader2 size={24} aria-hidden="true" style={{ color: "var(--sage)" }} className="spin" />
    </div>
  ) : historyStatus === "error" || authFailed ? (
    <div style={{ textAlign: "center", padding: "24px 12px" }}>
      <p role="status" style={{ color: "var(--text-muted-readable)", fontSize: 14, marginBottom: 12 }}>{t(authFailed ? "qt_retry_record_load" : "qt_error_load", lang)}</p>
      <button type="button" className="btn-outline" onClick={overviewAuthFailed ? retryOverview : () => void loadHistory()}>{t("common_retry", lang)}</button>
    </div>
  ) : null;
  const catchUpButton = (
    <button onClick={() => openQTModal("catch-up")} disabled={historyStatus !== "ready"} className="btn-outline" style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, opacity: historyStatus === "ready" ? 1 : 0.55 }}>
      <CalendarDays size={17} /> {t("qt_catchup_start", lang)}
    </button>
  );

  const dateLocale = getDateLocale(lang);
  const isSundayToday = new Date().getDay() === 0;

  function renderRecord(r: QTRecord) {
    return (
      <button type="button" key={r.id} onClick={() => router.push(`/qt/record?id=${r.id}`)} className="qt-record-item">
        <div style={{ flex: 1, minWidth: 0 }}>
          <p style={{ fontSize: 10, color: "var(--text-muted-readable)", marginBottom: 4 }}>
            {parseLocalDateString(r.date).toLocaleDateString(dateLocale, { month: "long", day: "numeric", weekday: "short" })}
          </p>
          {r.qt_mode === "sunday" && r.bible_ref ? (() => {
            const sermon = parseSundaySermonRef(r.bible_ref);
            return (
              <div style={{ display: "flex", flexDirection: "column", gap: 3, marginBottom: r.key_verse ? 4 : 0 }}>
                {sermon.title && (
                  <p style={{ fontSize: 12, fontWeight: 500, color: "var(--terra)", lineHeight: 1.45 }}>
                    <span style={{ fontSize: "inherit", color: "inherit", fontWeight: 800 }}>{t("qt_record_sermon_title_label", lang)}: </span>
                    <span style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{sermon.title}</span>
                  </p>
                )}
                {sermon.referenceText && (
                  <p style={{ fontSize: 12, fontWeight: 500, color: "var(--text2)", lineHeight: 1.45 }}>
                    <span style={{ fontSize: "inherit", color: "inherit", fontWeight: 800 }}>{t("qt_record_passage_label", lang)}: </span>
                    {translateBibleRef(sermon.referenceText, lang)}
                  </p>
                )}
              </div>
            );
          })() : (
            <p style={{ fontSize: 13, fontWeight: 600, color: "var(--terra)", marginBottom: r.key_verse ? 4 : 0 }}>
              {r.bible_ref ? translateBibleRef(r.bible_ref, lang) : (r.qt_mode === "free" ? t("profile_free_qt", lang) : t("profile_sunday_qt", lang))}
            </p>
          )}
          {r.key_verse && <p style={{ fontSize: 11, color: "var(--text2)", lineHeight: 1.4 }}>"{r.key_verse.slice(0, 45)}{r.key_verse.length > 45 ? "..." : ""}"{Number(r.bible_version) === ESV_TRANSLATION_ID ? " (ESV)" : ""}</p>}
          {r.qt_mode === "free" && r.meditation && <p style={{ fontSize: 11, color: "var(--text2)", lineHeight: 1.4 }}>{r.meditation.slice(0, 45)}{r.meditation.length > 45 ? "..." : ""}</p>}
        </div>
        <ChevronRight aria-hidden="true" size={16} style={{ color: "var(--text3)", flexShrink: 0 }} />
      </button>
    );
  }

  function renderMonthGroup({ key, records: entries }: Pick<QTMonthGroup, "key" | "records">) {
    const monthOpen = monthChoices[key] ?? key === currentMonth;
    const titleId = `qt-month-title-${key}`;
    const listId = `qt-month-records-${key}`;
    const currentMonthPane = wideDesktop && key === currentMonth && entries.length > 0;
    const monthLabel = parseLocalDateString(`${key}-01`).toLocaleDateString(dateLocale, { month: "long" });
    return (
      <div key={key} className="qt-month-group">
        <button
          type="button"
          className="qt-archive-month"
          id={titleId}
          aria-expanded={monthOpen}
          aria-controls={monthOpen ? listId : undefined}
          onClick={() => setMonthChoices(prev => ({ ...prev, [key]: !(prev[key] ?? key === currentMonth) }))}
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            width: "100%",
            background: monthOpen ? "var(--bg2)" : "transparent",
            border: monthOpen ? "1px solid var(--border)" : "1px solid transparent",
            borderRadius: 12,
            cursor: "pointer",
            padding: "9px 10px",
            textAlign: "left",
          }}
        >
          <span style={{ fontSize: 13, fontWeight: 750, color: monthOpen ? "var(--terra)" : "var(--text2)" }}>
            {t("qt_month_records", lang, { month: monthLabel, count: entries.length })}
          </span>
          <ChevronDown aria-hidden="true" size={14} style={{ color: "var(--text3)", transform: monthOpen ? "rotate(180deg)" : "none", transition: "transform 0.2s", flexShrink: 0 }} />
        </button>

        {monthOpen && (
          <div
            id={listId}
            className="qt-month-list"
            tabIndex={currentMonthPane ? 0 : undefined}
            role={currentMonthPane ? "region" : undefined}
            aria-labelledby={currentMonthPane ? titleId : undefined}
          >
            {entries.length ? entries.map(renderRecord) : (
              <p className="qt-current-empty">{t("qt_current_month_empty", lang)}</p>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="page roots-qt-phase2a roots-qt-phase2h qt-overview">
      {toast && (
        <div className="roots-elevation-toast" style={{ position: "fixed", top: "calc(18px + var(--safe-area-top))", left: "50%", transform: "translateX(-50%)", zIndex: 300, background: "var(--qt-toast-surface)", color: "var(--text)", border: "1px solid var(--qt-toast-border)", borderRadius: 999, padding: "10px 16px", fontSize: 13, fontWeight: 700 }}>
          {toast}
        </div>
      )}
      {showDraftPopup && hasDraft && (
        <div className="qt-content-backdrop" {...desktopBackdropEvents} style={{ position: "fixed", inset: 0, zIndex: 100, background: "var(--overlay-modal)", backdropFilter: "blur(8px)", display: "flex", alignItems: "center", justifyContent: "center", padding: "0 24px" }}>
          <div className="roots-elevation-modal" style={{ background: "var(--qt-modal-surface)", borderRadius: 28, border: "1px solid var(--qt-card-border)", width: "100%", maxWidth: 340, padding: "32px 24px 24px", textAlign: "center" }}>
            {restart ? (
              <QTDraftRestartConfirm lang={lang} deleting={deletingDraft}
                onCancel={() => setRestart(false)} onConfirm={deleteDraftAndStart} />
            ) : (
              <>
                <BookOpen size={38} style={{ color: "var(--sage)", marginBottom: 12 }} />
                <h3 style={{ fontSize: 17, fontWeight: 800, color: "var(--text)", marginBottom: 8 }}>{t("qt_draft_title", lang)}</h3>
                <p style={{ fontSize: 12, color: "var(--text-muted-readable)", lineHeight: 1.6, marginBottom: 20, whiteSpace: "pre-line" }}>{t("qt_draft_sub", lang)}</p>
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  <button onClick={() => { if (canStartToday()) navigateFromQTModal("/qt/write?resume=true&entry=qt"); }} className="btn-primary">{t("qt_draft_continue", lang)}</button>
                  <button type="button" onClick={() => setRestart(true)} className="btn-outline">{t("qt_draft_new", lang)}</button>
                  <button onClick={closeQTModal} style={{ background: "none", border: "none", color: "var(--text-muted-readable)", fontSize: 12, padding: 8, cursor: "pointer" }}>{t("qt_draft_later", lang)}</button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      <div className="qt-overview-header">
        <div style={{ marginBottom: 4 }}>
          <h1 style={{ fontSize: 24, fontWeight: 700, color: "var(--text)" }}>{t("qt_title", lang)}</h1>
        </div>
        <p style={{ color: "var(--text-muted-readable)", fontSize: 12 }}>{t("qt_sub", lang)}</p>
      </div>

      <div className="qt-overview-columns">
        <div className="qt-overview-left">
          <div className="qt-overview-actions">
            {todayDone ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <div className="card-sage" style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <CheckCircle2 size={24} />
                  <div>
                    <p style={{ fontSize: 13, fontWeight: 600, color: "var(--sage-dark)" }}>{t("qt_today_done", lang)}</p>
                    <p style={{ fontSize: 11, color: "var(--text-muted-readable)", marginTop: 2 }}>{t("qt_today_done_sub", lang)}</p>
                  </div>
                </div>
                {catchUpButton}
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {new Date().getDay() !== 0 && todaySchedule && (
                  <div className="roots-elevation-card-sage" style={{ background: "var(--qt-sage-subtle-surface)", borderRadius: 14, padding: "12px 16px", border: "1px solid var(--qt-sage-border-soft)" }}>
                    <p style={{ fontSize: 10, fontWeight: 700, color: "var(--sage-dark)", letterSpacing: "0.5px", marginBottom: 4 }}>{t("qt_today_bible_ref", lang)}</p>
                    <p style={{ fontSize: 14, fontWeight: 700, color: "var(--text)", marginBottom: todaySchedule.title ? 2 : 0 }}>
                      {translateBibleRef(todayCardRef, lang)}
                    </p>
                    {todaySchedule.title && <p style={{ fontSize: 12, color: "var(--text-muted-readable)" }}>{todaySchedule.title}</p>}
                  </div>
                )}
                {new Date().getDay() === 0 && (
                  <div className="card-sage">
                    <p style={{ fontSize: 13, fontWeight: 700, color: "var(--sage-dark)", marginBottom: 4 }}>{t("qt_sunday_title", lang)}</p>
                    <p style={{ fontSize: 12, color: "var(--text2)", lineHeight: 1.6 }}>{t("qt_sunday_desc", lang)}</p>
                  </div>
                )}
                {dayReadFailed && <p role="status">{t(overviewAuthFailed ? "qt_retry_record_load" : "qt_error_load", lang)}</p>}
                <button
                  onClick={() => {
                    if (dayReadFailed) { retryOverview(); return; }
                    if (!canStartToday()) return;
                    if (hasDraft) openQTModal("draft");
                    else openQTModal("start");
                  }}
                  disabled={draftCheckPending}
                  className="btn-primary"
                  style={{ display: "flex", alignItems: "center", gap: 8, opacity: draftCheckPending ? 0.65 : 1, cursor: draftCheckPending ? "default" : "pointer" }}
                >
                  {draftCheckPending ? <Loader2 size={18} className="spin" /> : <Plus size={18} />}
                  {t(dayReadFailed ? "common_retry" : "qt_today_start", lang)}
                </button>
                {catchUpButton}
              </div>
            )}
          </div>
          {wideDesktop && historyStatus === "ready" && (
            <section className="qt-overview-current" aria-labelledby={`qt-month-title-${currentMonth}`}>
              {renderMonthGroup({ key: currentMonth, records: currentMonthRecords })}
            </section>
          )}
        </div>
        <section className="qt-overview-archive" aria-labelledby="qt-archive-title">
          <h2 id="qt-archive-title" className="sec-label">{t(wideDesktop ? "qt_previous_months_records" : "qt_past_records", lang)}</h2>
          {!overviewAuthFailed && historyNotice}
          {years.length === 0 ? historyStatus === "ready" && (
            <div className="qt-archive-empty" style={{ textAlign: "center", padding: "40px 0" }}>
              <BookOpen size={32} style={{ color: "var(--text3)", marginBottom: 10 }} />
              <p style={{ color: "var(--text3)", fontSize: 14 }}>{t(wideDesktop ? "qt_previous_months_empty" : "qt_no_records_simple", lang)}</p>
            </div>
          ) : (
            <div
              className="qt-archive-years"
              tabIndex={wideDesktop ? 0 : undefined}
              role={wideDesktop ? "region" : undefined}
              aria-labelledby={wideDesktop ? "qt-archive-title" : undefined}
              style={{ display: "flex", flexDirection: "column", gap: 16 }}
            >
              {years.map(year => (
                <div key={year}>
                  <button type="button" className="qt-archive-year" aria-expanded={expandedYear === year} onClick={() => setExpandedYear(expandedYear === year ? null : year)} style={{ display: "flex", alignItems: "center", gap: 8, background: "none", border: "none", cursor: "pointer", padding: "0 2px", marginBottom: 10 }}>
                    <span style={{ fontSize: 14, fontWeight: 800, color: expandedYear === year ? "var(--sage-dark)" : "var(--text2)" }}>
                      {t("qt_year_records", lang, { year, count: byYear[year].length })}
                    </span>
                    <ChevronDown size={14} style={{ color: "var(--text3)", transform: expandedYear === year ? "rotate(180deg)" : "none", transition: "transform 0.2s" }} />
                  </button>
                  {expandedYear === year && (
                    <div style={{ display: "flex", flexDirection: "column", gap: 10, paddingLeft: 2 }}>
                      {getMonthGroups(byYear[year], year).map(renderMonthGroup)}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
      {records.some((record) => record.key_verse && Number(record.bible_version) === ESV_TRANSLATION_ID) && (
        <p className="qt-overview-attribution" style={{ fontSize: 9, color: "var(--text-muted-readable)", lineHeight: 1.5 }}>
          ESV Scripture: {" "}
          <a
            href={ESV_ATTRIBUTION_URL}
            target="_blank"
            rel="noreferrer noopener"
            style={{ color: "inherit", textDecoration: "underline", textUnderlineOffset: 2 }}
          >
            ESV.org
          </a>
        </p>
      )}

      {showCatchUpModal && (
        <div className="qt-content-backdrop" {...desktopBackdropEvents} style={{ position: "fixed", inset: 0, background: "var(--overlay-modal)", zIndex: 40, display: "flex", alignItems: "center", justifyContent: "center", padding: "0 20px" }}>
          <div role="dialog" aria-modal="true" aria-labelledby="qt-catch-up-title" className="roots-elevation-modal" style={{ background: "var(--qt-modal-surface)", width: "100%", maxWidth: 400, borderRadius: 24, padding: "24px 20px 28px", border: "1px solid var(--qt-card-border)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
              <h2 id="qt-catch-up-title" style={{ fontSize: 17, fontWeight: 700, color: "var(--text)" }}>{t("qt_catchup_title", lang)}</h2>
              <QTModalCloseButton onClick={closeQTModal} label={t("close", lang)} />
            </div>
            <p style={{ fontSize: 12, color: "var(--text-muted-readable)", lineHeight: 1.6, marginBottom: 16 }}>{t("qt_catchup_sub", lang)}</p>

            <label htmlFor="qt-catch-up-date" style={{ fontSize: 11, fontWeight: 700, color: "var(--text-muted-readable)", display: "block", marginBottom: 6 }}>{t("qt_catchup_date_label", lang)}</label>
            {historyNotice ?? (catchUpDateOptions.length > 0 ? (
              <select id="qt-catch-up-date" value={catchUpDateOptions.includes(catchUpDate) ? catchUpDate : catchUpDateOptions[0]} onChange={e => setCatchUpDate(e.target.value)} className="input-field" style={{ marginBottom: 14 }}>
                {catchUpDateOptions.map(d => (
                  <option key={d} value={d}>{parseLocalDateString(d).toLocaleDateString(dateLocale, { year: "numeric", month: "long", day: "numeric", weekday: "short" })}</option>
                ))}
              </select>
            ) : (
              <div style={{ padding: "14px", borderRadius: 14, background: "var(--qt-card-muted-surface)", border: "1px solid var(--qt-card-border)", color: "var(--text-muted-readable)", fontSize: 12, lineHeight: 1.5, marginBottom: 14 }}>
                {t("qt_catchup_no_dates", lang)}
              </div>
            ))}

            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <button className="qt-option-card" disabled={catchUpDateOptions.length === 0} onClick={() => startCatchUp("6step")} style={{ display: "flex", alignItems: "center", gap: 14, padding: "16px", borderRadius: 16, border: "1px solid var(--qt-sage-border)", background: "var(--qt-sage-surface)", cursor: catchUpDateOptions.length === 0 ? "not-allowed" : "pointer", opacity: catchUpDateOptions.length === 0 ? 0.5 : 1, textAlign: "left" }}>
                <BookOpen size={28} strokeWidth={1.8} />
                <div style={{ flex: 1 }}>
                  <p style={{ fontSize: 14, fontWeight: 700, color: "var(--sage-dark)", marginBottom: 3 }}>{t("qt_mode_6step_title", lang)}</p>
                  <p style={{ fontSize: 11, color: "var(--text-muted-readable)", lineHeight: 1.5 }}>{t("qt_catchup_6step_desc", lang)}</p>
                </div>
              </button>
              <button className="qt-option-card" disabled={catchUpDateOptions.length === 0} onClick={() => startCatchUp("sunday")} style={{ display: "flex", alignItems: "center", gap: 14, padding: "16px", borderRadius: 16, border: "1px solid var(--qt-option-border)", background: "var(--qt-option-surface)", cursor: catchUpDateOptions.length === 0 ? "not-allowed" : "pointer", opacity: catchUpDateOptions.length === 0 ? 0.5 : 1, textAlign: "left" }}>
                <HandHeart size={28} strokeWidth={1.8} />
                <div style={{ flex: 1 }}>
                  <p style={{ fontSize: 14, fontWeight: 700, color: "var(--text)", marginBottom: 3 }}>{t("qt_mode_sunday_title", lang)}</p>
                  <p style={{ fontSize: 11, color: "var(--text-muted-readable)", lineHeight: 1.5 }}>{t("qt_mode_sunday_desc", lang)}</p>
                </div>
              </button>
              <button className="qt-option-card" disabled={catchUpDateOptions.length === 0} onClick={() => startCatchUp("photo")} style={{ display: "flex", alignItems: "center", gap: 14, padding: "16px", borderRadius: 16, border: "1px solid var(--qt-option-border)", background: "var(--qt-option-surface)", cursor: catchUpDateOptions.length === 0 ? "not-allowed" : "pointer", opacity: catchUpDateOptions.length === 0 ? 0.5 : 1, textAlign: "left" }}>
                <ImagePlus size={28} strokeWidth={1.8} />
                <div style={{ flex: 1 }}>
                  <p style={{ fontSize: 14, fontWeight: 700, color: "var(--text)", marginBottom: 3 }}>{t("qt_mode_photo_title", lang)}</p>
                  <p style={{ fontSize: 11, color: "var(--text-muted-readable)", lineHeight: 1.5 }}>{t("qt_mode_photo_desc", lang)}</p>
                </div>
              </button>
              <button className="qt-option-card" disabled={catchUpDateOptions.length === 0} onClick={() => startCatchUp("free")} style={{ display: "flex", alignItems: "center", gap: 14, padding: "16px", borderRadius: 16, border: "1px solid var(--qt-option-border)", background: "var(--qt-option-surface)", cursor: catchUpDateOptions.length === 0 ? "not-allowed" : "pointer", opacity: catchUpDateOptions.length === 0 ? 0.5 : 1, textAlign: "left" }}>
                <PenLine size={28} strokeWidth={1.8} />
                <div style={{ flex: 1 }}>
                  <p style={{ fontSize: 14, fontWeight: 700, color: "var(--text)", marginBottom: 3 }}>{t("qt_mode_free_title", lang)}</p>
                  <p style={{ fontSize: 11, color: "var(--text-muted-readable)", lineHeight: 1.5 }}>{t("qt_catchup_free_desc", lang)}</p>
                </div>
              </button>
            </div>
          </div>
        </div>
      )}

      {showPhotoPassageChoiceModal && currentDay && !todayDone && (
        <div className="qt-content-backdrop" {...desktopBackdropEvents} style={{ position: "fixed", inset: 0, background: "var(--overlay-modal)", zIndex: 40, display: "flex", alignItems: "center", justifyContent: "center", padding: "0 20px" }}>
          <div className="roots-elevation-modal" style={{ background: "var(--qt-modal-surface)", width: "100%", maxWidth: 400, borderRadius: 24, padding: "24px 20px 28px", border: "1px solid var(--qt-card-border)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
              <h2 style={{ fontSize: 17, fontWeight: 700, color: "var(--text)" }}>{t("qt_mode_photo_title", lang)}</h2>
              <QTModalCloseButton onClick={closeQTModal} label={t("close", lang)} />
            </div>
            <p style={{ fontSize: 12, color: "var(--text-muted-readable)", lineHeight: 1.6, marginTop: 8, marginBottom: 16 }}>{t("qt_photo_passage_choice_sub", lang)}</p>
            <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 12 }}>
              <button
                className="qt-option-card"
                disabled={!todaySchedule}
                onClick={() => startPhotoReflection("scheduled")}
                style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: 48, padding: "0 16px", borderRadius: 16, border: todaySchedule ? "1px solid var(--qt-sage-border)" : "1px solid var(--qt-option-border)", background: todaySchedule ? "var(--qt-sage-surface)" : "var(--qt-option-surface)", color: todaySchedule ? "var(--qt-sage-text)" : "var(--text3)", cursor: todaySchedule ? "pointer" : "not-allowed", textAlign: "center", fontSize: 14, fontWeight: 700, opacity: todaySchedule ? 1 : 0.65 }}
              >
                {t("qt_passage_choice_today", lang)}
              </button>
              <button className="qt-option-card" onClick={() => startPhotoReflection("custom")} style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: 48, padding: "0 16px", borderRadius: 16, border: "1px solid var(--qt-option-border)", background: "var(--qt-option-surface)", color: "var(--text)", cursor: "pointer", textAlign: "center", fontSize: 14, fontWeight: 700 }}>
                {t("qt_passage_choice_custom", lang)}
              </button>
            </div>
            <button onClick={() => openQTModal("start")} style={{ width: "100%", marginTop: 14, padding: "10px", borderRadius: 12, border: "1px solid var(--border)", background: "none", cursor: "pointer", fontSize: 12, color: "var(--text-muted-readable)" }}>
              {t("qt_passage_choice_back", lang)}
            </button>
          </div>
        </div>
      )}

      {showPassageChoiceModal && currentDay && !todayDone && (
        <div className="qt-content-backdrop" {...desktopBackdropEvents} style={{ position: "fixed", inset: 0, background: "var(--overlay-modal)", zIndex: 40, display: "flex", alignItems: "center", justifyContent: "center", padding: "0 20px" }}>
          <div className="roots-elevation-modal" style={{ background: "var(--qt-modal-surface)", width: "100%", maxWidth: 400, borderRadius: 24, padding: "24px 20px 28px", border: "1px solid var(--qt-card-border)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
              <h2 style={{ fontSize: 17, fontWeight: 700, color: "var(--text)" }}>{t("qt_passage_choice_title", lang)}</h2>
              <QTModalCloseButton onClick={closeQTModal} label={t("close", lang)} />
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 18 }}>
              <button className="qt-option-card" onClick={() => startQT("6step", "scheduled")} style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: 48, padding: "0 16px", borderRadius: 16, border: "1px solid var(--qt-sage-border)", background: "var(--qt-sage-surface)", color: "var(--qt-sage-text)", cursor: "pointer", textAlign: "center", fontSize: 14, fontWeight: 700 }}>
                {t("qt_passage_choice_today", lang)}
              </button>
              <button className="qt-option-card" onClick={() => startQT("6step", "custom")} style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: 48, padding: "0 16px", borderRadius: 16, border: "1px solid var(--qt-option-border)", background: "var(--qt-option-surface)", color: "var(--text)", cursor: "pointer", textAlign: "center", fontSize: 14, fontWeight: 700 }}>
                {t("qt_passage_choice_custom", lang)}
              </button>
            </div>
            <button onClick={() => openQTModal("start")} style={{ width: "100%", marginTop: 14, padding: "10px", borderRadius: 12, border: "1px solid var(--border)", background: "none", cursor: "pointer", fontSize: 12, color: "var(--text-muted-readable)" }}>
              {t("qt_passage_choice_back", lang)}
            </button>
          </div>
        </div>
      )}

      {showStartModal && currentDay && !todayDone && (
        <div className="qt-content-backdrop" {...desktopBackdropEvents} style={{ position: "fixed", inset: 0, background: "var(--overlay-modal)", zIndex: 40, display: "flex", alignItems: "center", justifyContent: "center", padding: "0 20px" }}>
          <div className="roots-elevation-modal" style={{ background: "var(--qt-modal-surface)", width: "100%", maxWidth: 400, borderRadius: 24, padding: "24px 20px 28px", border: "1px solid var(--qt-card-border)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
              <h2 style={{ fontSize: 17, fontWeight: 700, color: "var(--text)" }}>{t("qt_how_title", lang)}</h2>
              <QTModalCloseButton onClick={closeQTModal} label={t("close", lang)} />
            </div>
            <p style={{ fontSize: 12, color: "var(--text-muted-readable)", marginBottom: 18 }}>{t("qt_how_sub", lang)}</p>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <button
                className="qt-option-card"
                disabled={isSundayToday}
                onClick={() => {
                  if (isSundayToday) {
                    showToast(t("qt_sunday_required", lang));
                    return;
                  }
                  openQTModal("passage");
                }}
                style={{ display: "flex", alignItems: "center", gap: 14, padding: "16px", borderRadius: 16, border: isSundayToday ? "1px solid var(--qt-option-border)" : "1px solid var(--qt-sage-border)", background: isSundayToday ? "var(--qt-option-surface)" : "var(--qt-sage-surface)", cursor: isSundayToday ? "not-allowed" : "pointer", textAlign: "left", opacity: isSundayToday ? 0.6 : 1 }}
              >
                <BookOpen size={28} strokeWidth={1.8} />
                <div style={{ flex: 1 }}>
                  <p style={{ fontSize: 14, fontWeight: 700, color: isSundayToday ? "var(--text3)" : "var(--sage-dark)", marginBottom: 3 }}>{t("qt_mode_6step_title", lang)}</p>
                  <p style={{ fontSize: 11, color: "var(--text-muted-readable)", lineHeight: 1.5, whiteSpace: "pre-line" }}>{t("qt_mode_6step_desc", lang)}</p>
                </div>
              </button>
              <button
                className="qt-option-card"
                disabled={!isSundayToday}
                onClick={() => {
                  if (!isSundayToday) return;
                  startQT("sunday");
                }}
                style={{ display: "flex", alignItems: "center", gap: 14, padding: "16px", borderRadius: 16, border: isSundayToday ? "1px solid var(--qt-sage-border)" : "1px solid var(--qt-option-border)", background: isSundayToday ? "var(--qt-sage-surface)" : "var(--qt-option-surface)", cursor: isSundayToday ? "pointer" : "not-allowed", textAlign: "left", opacity: isSundayToday ? 1 : 0.6 }}
              >
                <HandHeart size={28} strokeWidth={1.8} />
                <div style={{ flex: 1 }}>
                  <p style={{ fontSize: 14, fontWeight: 700, color: isSundayToday ? "var(--sage-dark)" : "var(--text3)", marginBottom: 3 }}>{t("qt_mode_sunday_title", lang)}</p>
                  <p style={{ fontSize: 11, color: "var(--text-muted-readable)", lineHeight: 1.5, whiteSpace: "pre-line" }}>{t("qt_mode_sunday_desc", lang)}</p>
                </div>
              </button>
              <button className="qt-option-card" onClick={() => startQT("free")} style={{ display: "flex", alignItems: "center", gap: 14, padding: "16px", borderRadius: 16, border: "1px solid var(--qt-option-border)", background: "var(--qt-option-surface)", cursor: "pointer", textAlign: "left" }}>
                <PenLine size={28} strokeWidth={1.8} />
                <div style={{ flex: 1 }}>
                  <p style={{ fontSize: 14, fontWeight: 700, color: "var(--text)", marginBottom: 3 }}>{t("qt_mode_free_title", lang)}</p>
                  <p style={{ fontSize: 11, color: "var(--text-muted-readable)", lineHeight: 1.5, whiteSpace: "pre-line" }}>{t("qt_mode_free_desc", lang)}</p>
                </div>
              </button>
              <button className="qt-option-card" onClick={() => openQTModal("photo-passage")} style={{ display: "flex", alignItems: "center", gap: 14, padding: "16px", borderRadius: 16, border: "1px solid var(--qt-option-border)", background: "var(--qt-option-surface)", cursor: "pointer", textAlign: "left" }}>
                <ImagePlus size={28} strokeWidth={1.8} />
                <div style={{ flex: 1 }}>
                  <p style={{ fontSize: 14, fontWeight: 700, color: "var(--text)", marginBottom: 3 }}>{t("qt_mode_photo_title", lang)}</p>
                  <p style={{ fontSize: 11, color: "var(--text-muted-readable)", lineHeight: 1.5, whiteSpace: "pre-line" }}>{t("qt_mode_photo_desc", lang)}</p>
                </div>
              </button>
            </div>
            <button onClick={() => { setGuidePage(0); openQTModal("guide"); }} style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 6, width: "100%", marginTop: 14, padding: "10px", borderRadius: 12, border: "1px solid var(--border)", background: "none", cursor: "pointer", fontSize: 12, color: "var(--text-muted-readable)" }}>
              <HelpCircle size={14} /> {t("qt_guide_btn", lang)}
            </button>
          </div>
        </div>
      )}

      {showGuideModal && (
        <div className="qt-content-backdrop" {...desktopBackdropEvents} style={{ position: "fixed", inset: 0, background: "var(--overlay-modal)", zIndex: 50, display: "flex", alignItems: "center", justifyContent: "center", padding: "0 20px" }}>
          <div className="roots-elevation-modal" style={{ background: "var(--qt-modal-surface)", width: "100%", maxWidth: 390, borderRadius: 24, border: "1px solid var(--qt-card-border)", overflow: "hidden" }}>
            <div style={{ background: "var(--qt-sage-surface)", padding: "18px 20px 14px", borderBottom: "1px solid var(--qt-sage-border-soft)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                <p style={{ fontSize: 11, fontWeight: 700, color: "var(--sage-dark)", letterSpacing: "1px" }}>{t("qt_guide_step_label", lang)} {guidePage + 1}/6</p>
                <QTModalCloseButton
                  onClick={closeQTModal}
                  label={t("close", lang)}
                  color="var(--sage-dark)"
                  iconSize={18}
                />
              </div>
              <div style={{ display: "flex", gap: 4 }}>
                {QT_GUIDE_KEYS.map((_, i) => (
                  <div key={i} style={{ flex: 1, height: 3, borderRadius: 2, background: i <= guidePage ? "var(--sage)" : "var(--qt-sage-border-soft)", transition: "all 0.3s" }} />
                ))}
              </div>
            </div>
            <div style={{ padding: "18px 20px 20px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
                <span style={{ color: "var(--sage-dark)", display: "flex" }}><QTGuideIcon icon={currentGuide.icon} size={28} /></span>
                <h2 style={{ fontSize: 17, fontWeight: 800, color: "var(--text)" }}>{guidePage + 1} · {t(currentGuide.titleKey, lang)}</h2>
              </div>
              <p style={{ fontSize: 13, color: "var(--text2)", lineHeight: 1.75, marginBottom: 12 }}>{t(currentGuide.descKey, lang)}</p>
              <div style={{ background: "var(--qt-card-muted-surface)", borderRadius: 12, padding: "10px 14px", border: "1px solid var(--qt-card-border)" }}>
                <p style={{ fontSize: 10, fontWeight: 700, color: "var(--qt-terra-text)", marginBottom: 5 }}>{t("qt_guide_example", lang)}</p>
                <p style={{ fontSize: 12, color: "var(--text2)", lineHeight: 1.7, fontStyle: "italic", whiteSpace: "pre-line" }}>{t(currentGuide.exKey, lang)}</p>
              </div>
            </div>
            <div style={{ padding: "0 20px 20px", display: "flex", gap: 8 }}>
              {guidePage > 0 && (
                <button onClick={() => setGuidePage(p => p - 1)} className="btn-outline" style={{ flex: 1 }}>{t("qt_guide_prev", lang)}</button>
              )}
              {guidePage < QT_GUIDE_KEYS.length - 1 ? (
                <button onClick={() => setGuidePage(p => p + 1)} className="btn-sage" style={{ flex: 2 }}>{t("qt_guide_next", lang)}</button>
              ) : (
                <button onClick={() => { storageSet("qt_guide_done", "true"); openQTModal("start"); }} className="btn-sage" style={{ flex: 2 }}>
                  {t("qt_guide_start", lang)}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
