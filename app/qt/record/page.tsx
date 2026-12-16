"use client";
import { useContext, useEffect, useRef, useState, Suspense, type MouseEvent } from "react";
import "./desktop-record.css";
import { QTDesktopContext } from "../QTDesktopContext";
import RecordSections from "./RecordSections";
import { useRouter, useSearchParams } from "next/navigation";
import ConfettiBurst from "@/components/ConfettiBurst";
import PhotoViewerModal from "@/components/PhotoViewerModal";
import SharePromptModal, { type ShareTargetGroup, type ShareTargetPartner } from "@/components/SharePromptModal";
import { createClient } from "@/lib/supabase";
import { getSharePromptBulkSelectionLabels, loadSharePromptOptions } from "@/lib/sharePromptOptions";
import { useLang } from "@/lib/useLang";
import { t, type Lang, type TKey } from "@/lib/i18n";
import { qtFlowCopy } from "@/lib/qtFlowCopy";
import { translateBibleRef } from "@/lib/bibleBooks";
import { parseSundaySermonRef } from "@/lib/sundaySermonRef";
import { getDateLocale, parseLocalDateString } from "@/lib/date";
import { ESV_ATTRIBUTION_URL, ESV_TRANSLATION_ID } from "@/lib/esvBible";
import { copyText } from "@/lib/nativeShare";
import { formatQtShareText } from "@/lib/qtShare";
import QtExternalShareButton from "@/components/QtExternalShareButton";
import { ChevronLeft, Loader2, Share2, Check, Copy, Edit3 } from "lucide-react";
import { createBibleReflectionShareNotificationsBestEffort } from "@/lib/notifications/create";
import { useAndroidBackHandler } from "@/lib/androidBackNavigation";
import { checkAndAwardQtShareBadges } from "@/lib/activityBadgePresentations";
import { useActivityBadgePopupQueue } from "@/lib/useActivityBadgePopupQueue";


type QTRecordCopyLang = Lang | "es";

const QT_RECORD_LOCAL_TEXT: Record<QTRecordCopyLang, { photoAlt: string; photoLoading: string; backToList: string }> = {
  ko: { photoAlt: "말씀 묵상 사진", photoLoading: "사진을 불러오는 중이에요.", backToList: "묵상 목록" },
  en: { photoAlt: "Bible Reflection photo", photoLoading: "Loading photo...", backToList: "Reflection list" },
  de: { photoAlt: "Foto zur Stillen Zeit", photoLoading: "Foto wird geladen...", backToList: "Liste der Stillen Zeiten" },
  fr: { photoAlt: "Photo de méditation biblique", photoLoading: "Chargement de la photo...", backToList: "Liste des méditations" },
  es: { photoAlt: "Foto de meditación bíblica", photoLoading: "Cargando la foto...", backToList: "Lista de meditaciones" },
};

// QT Record 전용 라벨 매핑
const QT_RECORD_LABEL_KEYS: Record<string, TKey> = {
  "돌아가기": "qt_record_back",
  "전체 복사": "qt_record_copy_all",
  "복사됨! ✓": "qt_record_copied",
  "나누기": "qt_record_share",
  "공유 중 (수정)": "qt_record_shared_edit",
  "큐티 수정": "edit",
  "취소": "qt_record_cancel",
  "큐티 나누기": "qt_record_share_title",
  "여러 곳에 동시에 나눌 수 있어요 (복수 선택 가능)": "qt_record_share_sub",
  "전체 커뮤니티": "qt_record_share_all",
  "모든 Roots 사용자에게 공개": "qt_record_share_all_sub",
  "내 그룹": "qt_record_my_groups",
  "그룹이 없어요. 커뮤니티에서 그룹을 만들어보세요!": "qt_record_no_groups",
  "들어가는 기도": "qt_record_section_opening_prayer",
  "본문 요약": "qt_record_section_summary",
  "말씀 요약": "qt_record_section_sermon_summary",
  "붙잡은 말씀": "qt_record_section_key_verse",
  "느낌과 묵상": "qt_record_section_meditation",
  "성품 (적용)": "qt_record_section_application",
  "적용과 결단": "qt_record_section_application_decision",
  "행동 (결단)": "qt_record_section_decision",
  "올려드리는 기도": "qt_record_section_closing_prayer",
  "설교 제목": "qt_record_sermon_title_label",
  "본문": "qt_record_passage_label",
};
function trR(s: string, lang: Lang): string {
  const key = QT_RECORD_LABEL_KEYS[s];
  return key ? t(key, lang) : s;
}
function sectionLabel(key: string, qtMode?: string, lang?: Lang): string {
  if (key === "summary") return trR(qtMode === "sunday" ? "말씀 요약" : "본문 요약", lang || "ko");
  const map: Record<string, string> = {
    opening_prayer: "들어가는 기도",
    key_verse: "붙잡은 말씀",
    meditation: "느낌과 묵상",
    application: "성품 (적용)",
    decision: "행동 (결단)",
    closing_prayer: "올려드리는 기도",
  };
  return trR(map[key] || key, lang || "ko");
}

function RecordContent() {
  const id = useSearchParams().get("id");
  // Reset the previous body, photo and selection together when navigating between records.
  return <RecordDetail key={id} id={id} />;
}

function RecordDetail({ id }: { id: string | null }) {
  const router = useRouter();
  const wideDesktop = useContext(QTDesktopContext);
  const activeRecordIdRef = useRef(id);
  const [record, setRecord] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [sharing, setSharing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [myGroups, setMyGroups] = useState<ShareTargetGroup[]>([]);
  const [partners, setPartners] = useState<ShareTargetPartner[]>([]);
  const [shareStatus, setShareStatus] = useState<"loading" | "ready" | "error">("loading");
  const [shareAttempt, setShareAttempt] = useState(0);
  // 다중 선택: "all" | "group_<id>" | "partner_<id>" 배열
  const [selectedTargets, setSelectedTargets] = useState<string[]>([]);
  // 현재 공유 대상들
  const [sharedTargets, setSharedTargets] = useState<string[]>([]);
  const lang = useLang();
  const bulkSelectionLabels = getSharePromptBulkSelectionLabels(lang);
  const [notice, setNotice] = useState<string | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [photoViewerOpen, setPhotoViewerOpen] = useState(false);
  const [reader, setReader] = useState<{ userId: string; visibility: string } | null>(null);
  const currentUserId = reader?.userId ?? null;
  const myPartners = partners.map(partner => partner.name ? partner : { ...partner, name: t("profile_default_name", lang) });
  const { badgePopup, enqueueAwardedBadges, closeBadgePopup, resetBadgePopups } = useActivityBadgePopupQueue({
    userId: currentUserId,
    lang,
  });

  useEffect(() => {
    // A route change leaves every unseen badge pending for Home.
    resetBadgePopups();
  }, [id, resetBadgePopups]);

  useAndroidBackHandler(() => {
    if (photoViewerOpen) {
      setPhotoViewerOpen(false);
      return true;
    }
    if (badgePopup) {
      closeBadgePopup();
      return true;
    }
    if (showShareModal) {
      if (!sharing) setShowShareModal(false);
      return true;
    }
    return false;
  });

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 2400);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    if (!showShareModal) return;
    const bodyOverflow = document.body.style.overflow;
    const htmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = bodyOverflow;
      document.documentElement.style.overflow = htmlOverflow;
    };
  }, [showShareModal]);

  useEffect(() => {
    if (!id) { setLoading(false); return; }
    const supabase = createClient();
    const controller = new AbortController();
    const { signal } = controller;
    activeRecordIdRef.current = id;
    let viewer: string | null | undefined;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (signal.aborted) return;
      const next = session?.user.id ?? null;
      if (event === "SIGNED_OUT" || (viewer !== undefined && viewer !== next)) {
        controller.abort();
        activeRecordIdRef.current = null;
        setReader(null);
        setRecord(null);
        setPhotoUrl(null);
        setShowShareModal(false);
        setLoading(false);
      }
      viewer = next;
    });

    async function loadRecord(recordId: string) {
      try {
        const { data: { user }, error: authError } = await supabase.auth.getUser();
        if (signal.aborted) return;
        if (authError || !user || (viewer !== undefined && viewer !== user.id)) return;
        viewer = user.id;
        const { data, error } = await supabase.from("qt_records").select("*")
          .eq("id", recordId).abortSignal(signal).single();
        if (signal.aborted || error || !data) return;
        // Reading, copying and editing do not depend on the sharing list or the photo URL.
        setRecord(data);
        setReader({ userId: user.id, visibility: data.visibility ?? "private" });
        setLoading(false);
        if (data.photo_path) {
          const { data: signed } = await supabase.storage.from("qt-photos").createSignedUrl(data.photo_path, 60 * 60);
          if (!signal.aborted) setPhotoUrl(signed?.signedUrl ?? null);
        }
      } catch (error) {
        if (!signal.aborted) console.error("qt record load failed", error);
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    }

    void loadRecord(id);
    return () => {
      activeRecordIdRef.current = null;
      controller.abort();
      subscription.unsubscribe();
    };
  }, [id]);

  useEffect(() => {
    if (!id || !reader) return;
    const { userId, visibility } = reader;
    const controller = new AbortController();
    const { signal } = controller;
    const timeout = window.setTimeout(() => {
      controller.abort();
      setShareStatus("error");
    }, 10_000);

    async function prepareSharing(recordId: string) {
      try {
        // Keep the existing per-user cache. Resolve unnamed partners in the current UI language.
        const options = await loadSharePromptOptions("", {
          expectedUserId: userId,
          force: shareAttempt > 0,
          signal,
        });
        if (signal.aborted || activeRecordIdRef.current !== recordId) return;
        const { data: rows, error } = await createClient().from("qt_record_recipients")
          .select("recipient_id").eq("qt_record_id", recordId).eq("owner_id", userId)
          .abortSignal(signal);
        if (signal.aborted || activeRecordIdRef.current !== recordId) return;
        if (error || !Array.isArray(rows)) throw error ?? new Error("Missing reflection recipients");

        const visible = visibility === "private" ? [] : visibility.split(",").map(part => part.trim()).filter(Boolean);
        const recipients = rows.map(row => `partner_${row.recipient_id}`);
        const targets = Array.from(new Set([...visible, ...recipients]));
        setMyGroups(options.groups);
        setPartners(options.partners);
        setSharedTargets(targets);
        setSelectedTargets(targets);
        setShareStatus("ready");
      } catch (error) {
        if (signal.aborted || activeRecordIdRef.current !== recordId) return;
        console.error("qt record share options load failed", error);
        setShareStatus("error");
      } finally {
        window.clearTimeout(timeout);
      }
    }

    void prepareSharing(id);
    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [id, reader, shareAttempt]);

  function retrySharing() {
    if (shareStatus !== "error" || sharing) return;
    setShareStatus("loading");
    setShareAttempt(attempt => attempt + 1);
  }

  function toggleTarget(target: string) {
    setSelectedTargets(prev =>
      prev.includes(target) ? prev.filter(t => t !== target) : [...prev, target]
    );
  }

  function splitShareTargets(targets: string[]) {
    const partnerRecipientIds = Array.from(new Set(
      targets
        .filter(target => target.startsWith("partner_"))
        .map(target => target.replace(/^partner_/, ""))
        .filter(Boolean)
    ));
    const visibilityTargets = Array.from(new Set(targets.filter(target => target === "all" || target.startsWith("group_"))));
    const visibility = visibilityTargets.length > 0 ? visibilityTargets.join(",") : "private";
    return { visibility, partnerRecipientIds };
  }

  async function replaceQtRecipients(supabase: ReturnType<typeof createClient>, qtRecordId: string, ownerId: string, recipientIds: string[]) {
    const { error: deleteError } = await supabase
      .from("qt_record_recipients")
      .delete()
      .eq("qt_record_id", qtRecordId)
      .eq("owner_id", ownerId);
    if (deleteError) throw deleteError;

    if (recipientIds.length === 0) return;

    const { error: insertError } = await supabase
      .from("qt_record_recipients")
      .insert(recipientIds.map(recipientId => ({
        qt_record_id: qtRecordId,
        owner_id: ownerId,
        recipient_id: recipientId,
      })));
    if (insertError) throw insertError;
  }

  async function saveShareTargets(privateOnly = false) {
    if (!id || shareStatus !== "ready" || !currentUserId || sharing || (!privateOnly && selectedTargets.length === 0)) return;
    const sharedRecordId = id;
    setSharing(true);
    const supabase = createClient();
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user || user.id !== currentUserId || activeRecordIdRef.current !== id) return;

      const { visibility: newVisibility, partnerRecipientIds } = privateOnly
        ? { visibility: "private", partnerRecipientIds: [] as string[] }
        : splitShareTargets(selectedTargets);

      const sharedAt = newVisibility === "private" ? null : new Date().toISOString();
      let { error } = await supabase.from("qt_records")
        .update({ visibility: newVisibility, shared_at: sharedAt })
        .eq("id", id)
        .eq("user_id", user.id);
      if (error && /shared_at/i.test(error.message ?? "")) {
        console.warn("qt_records.shared_at column is not available yet. Retrying visibility update without shared_at:", error.message);
        const retry = await supabase.from("qt_records")
          .update({ visibility: newVisibility })
          .eq("id", id)
          .eq("user_id", user.id);
        error = retry.error;
      }
      if (error) throw error;

      await replaceQtRecipients(supabase, id, user.id, partnerRecipientIds);

      if (!privateOnly) {
        await createBibleReflectionShareNotificationsBestEffort({
          qtRecordId: id,
          visibility: newVisibility,
          partnerRecipientIds,
        });
      }

      setRecord((r: any) => r ? { ...r, visibility: newVisibility, shared_at: sharedAt } : r);
      setSharedTargets(privateOnly ? [] : Array.from(new Set(selectedTargets)));
      // 요셉(첫 QT 나눔), 말씀 배달부(30회), 말씀의 평안(50회) 배지 체크
      // 전체/그룹 공유와 동역자 공유 모두 QT 나눔으로 인정합니다.
      if (!privateOnly) {
        try {
          const awardedBadges = await checkAndAwardQtShareBadges(supabase, user.id);
          if (activeRecordIdRef.current === sharedRecordId) {
            // Retain the original priority while showing every awarded badge.
            const awardedKeys = new Set<string>(awardedBadges);
            const badgePriority = ["badge_word_peace", "badge_qt_bird", "badge_joseph"] as const;
            enqueueAwardedBadges(badgePriority.filter(key => awardedKeys.has(key)), user.id);
          }
        } catch (error) {
          // A retry marker keeps badge checks separate from the saved share.
          console.warn("qt share badge check failed", error);
        }
      }
      setShowShareModal(false);
    } catch (error) {
      console.error("qt share failed", error);
      setNotice(t("qt_record_error_share", lang));
    } finally {
      setSharing(false);
    }
  }

  function openShareModal() {
    if (shareStatus === "loading" || !currentUserId || sharing) return;
    // 현재 공유 중인 것들을 초기 선택으로
    setSelectedTargets(sharedTargets.length > 0 ? [...sharedTargets] : []);
    setShowShareModal(true);
  }

  async function copyAll() {
    if (!record) return;
    const parts = formatQtShareText(record, lang);
    const ok = await copyText(parts);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } else {
      setNotice(t("qt_record_error_share", lang));
    }
  }

  function goEdit() {
    if (!record?.id) return;
    const isPhoto = record.reflection_type === "photo" || record.qt_mode === "photo" || !!record.photo_path;
    router.push(isPhoto ? `/qt/photo?editId=${record.id}` : `/qt/write?editId=${record.id}`);
  }

  function getShareLabel() {
    if (sharedTargets.length === 0) return null;
    const labels: string[] = [];
    if (sharedTargets.includes("all")) labels.push(trR("전체 커뮤니티", lang));
    sharedTargets.filter(target => target.startsWith("partner_")).forEach(target => {
      const partnerId = target.replace("partner_", "");
      const partner = myPartners.find(item => item.id === partnerId);
      if (partner) labels.push(`'${partner.name}'`);
    });
    sharedTargets.filter(target => target.startsWith("group_")).forEach(target => {
      const groupId = target.replace("group_", "");
      const group = myGroups.find(item => item.id === groupId);
      if (group) labels.push(`'${group.name}'`);
    });
    return labels.length > 0 ? t("qt_record_shared_label", lang, { labels: labels.join(", ") }) : null;
  }

  if (loading) return <div style={{ minHeight: "100vh", background: "var(--bg)", display: "flex", alignItems: "center", justifyContent: "center", paddingBottom: "calc(82px + var(--bottom-nav-bottom-padding))" }}><Loader2 size={24} style={{ color: "var(--sage)" }} className="spin" /></div>;
  if (!record) return <div style={{ minHeight: "100vh", background: "var(--bg)", display: "flex", alignItems: "center", justifyContent: "center", paddingBottom: "calc(82px + var(--bottom-nav-bottom-padding))" }}><p style={{ color: "var(--text-muted-readable)" }}>{t("qt_record_not_found", lang)}</p></div>;

  const isShared = sharedTargets.length > 0;
  const isPhotoRecord = record?.reflection_type === "photo" || record?.qt_mode === "photo" || !!record?.photo_path;
  const canEdit = Boolean(currentUserId && record?.user_id === currentUserId);
  const isEsvRecord = Number(record?.bible_version) === ESV_TRANSLATION_ID;
  const sundaySermon = record?.qt_mode === "sunday" ? parseSundaySermonRef(record.bible_ref) : null;
  const SECTIONS = [
    { key: "opening_prayer", label: sectionLabel("opening_prayer", record?.qt_mode, lang) },
    { key: "summary", label: sectionLabel("summary", record?.qt_mode, lang) },
    { key: "key_verse", label: sectionLabel("key_verse", record?.qt_mode, lang), italic: true },
    { key: "meditation", label: sectionLabel("meditation", record?.qt_mode, lang) },
    { key: "application", label: sectionLabel("application", record?.qt_mode, lang) },
    { key: "decision", label: sectionLabel("decision", record?.qt_mode, lang), isDecision: true },
    { key: "closing_prayer", label: sectionLabel("closing_prayer", record?.qt_mode, lang) },
  ];

  const orderedSections = (record?.qt_mode === "sunday"
    ? [...SECTIONS].sort((a, b) => { const order = ["opening_prayer","meditation","application","decision","closing_prayer","summary"]; return order.indexOf(a.key) - order.indexOf(b.key); })
    : SECTIONS
  );
  const sections = isPhotoRecord ? [] : orderedSections.filter(({ key }) => {
    const value = record[key];
    return wideDesktop && typeof value === "string" ? value.trim().length > 0 : Boolean(value);
  });
  const sectionNodes = sections.map(({ key, label, italic, isDecision }) => {
    const value = record[key];
    return (
      <div key={key} data-record-section={key} className={key === "key_verse" ? "card-sage roots-elevation-card-sage" : "card roots-elevation-card"}>
        <p id={`qt-section-${key}`} style={{ fontSize: 9, fontWeight: 700, color: "var(--text-muted-readable)", letterSpacing: "1px", textTransform: "uppercase", marginBottom: 8 }}>{trR(label, lang)}</p>
        {isDecision ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {value.split("\n").filter((d: string) => d.trim()).map((d: string, i: number) => (
              <p key={i} style={{ fontSize: 13, color: "var(--text)", lineHeight: 1.6 }}>
                <span style={{ fontWeight: 700, color: "var(--sage-dark)" }}>{i + 1}.</span> {d}
              </p>
            ))}
          </div>
        ) : (
          <>
            <p style={{ fontSize: 13, color: "var(--text)", lineHeight: 1.65, fontStyle: italic ? "italic" : "normal", whiteSpace: "pre-line" }}>
              {value}{key === "key_verse" && isEsvRecord ? " (ESV)" : ""}
            </p>
            {key === "key_verse" && isEsvRecord && (
              <a
                href={ESV_ATTRIBUTION_URL}
                target="_blank"
                rel="noreferrer noopener"
                style={{ display: "inline-block", marginTop: 7, fontSize: 9, color: "var(--text-muted-readable)", textDecoration: "underline", textUnderlineOffset: 2 }}
              >
                ESV.org
              </a>
            )}
          </>
        )}
      </div>
    );
  });
  const spread = wideDesktop && sections.length > 1;
  const preferredSplit = sundaySermon ? 0 : sections.findIndex(section => section.key === "meditation") + 1;
  const emptyTitle = isPhotoRecord ? QT_RECORD_LOCAL_TEXT[lang].photoAlt
    : t(record.qt_mode === "free" ? "profile_free_qt" : "qt_title", lang);
  const backButton = (
    <button className="qt-record-back" onClick={() => router.push("/qt")} style={{ display: "flex", alignItems: "center", gap: 4, background: "none", border: "none", color: "var(--text3)", marginBottom: 14, cursor: "pointer" }}>
      <ChevronLeft size={18} /><span style={{ fontSize: 13 }}>{wideDesktop ? QT_RECORD_LOCAL_TEXT[lang].backToList : trR("돌아가기", lang)}</span>
    </button>
  );
  const dateLine = (
    <p style={{ fontSize: 11, color: "var(--text-muted-readable)", marginBottom: 4 }}>
      {parseLocalDateString(record.date).toLocaleDateString(getDateLocale(lang), { year: "numeric", month: "long", day: "numeric", weekday: "short" })}
    </p>
  );
  const shareLabel = getShareLabel();
  const shareError = shareStatus === "error" ? qtFlowCopy("shareOptionsError", lang).split("\n")[0] : undefined;
  // For a known public/group share, reserve its normal line while names arrive.
  const reserveShareLine = shareStatus === "loading" && record.visibility && record.visibility !== "private";
  const shareLine = shareError ? (
    <p role="status" style={{ fontSize: 11, color: "var(--text-muted-readable)", marginTop: 4 }}>
      {shareError} <button type="button" className="btn-text" onClick={retrySharing} style={{ color: "var(--sage-dark)", fontSize: 12, fontWeight: 700 }}>{qtFlowCopy("retryShareOptions", lang)}</button>
    </p>
  ) : (reserveShareLine || shareLabel) && (
    <p style={{ fontSize: 11, color: "var(--sage-dark)", marginTop: 4, visibility: reserveShareLine ? "hidden" : "visible" }}>
      📢 {shareLabel ?? t("qt_record_shared_label", lang, { labels: "" })}
    </p>
  );

  return (
    <div className="roots-qt-phase2a qt-record-page" data-spread={spread} style={{ minHeight: "100vh", background: "var(--bg)", paddingBottom: "calc(104px + var(--bottom-nav-bottom-padding))" }}>
      {notice && (
        <div className="roots-elevation-toast" style={{ position: "fixed", top: "calc(18px + var(--safe-area-top))", left: "50%", transform: "translateX(-50%)", zIndex: 220, background: "var(--surface-card)", color: "var(--text)", border: "1px solid var(--border)", borderRadius: 999, padding: "10px 16px", fontSize: 13, fontWeight: 700, maxWidth: 320, width: "calc(100% - 40px)", textAlign: "center" }}>
          {notice}
        </div>
      )}
      {badgePopup && (
        <div className="qt-content-backdrop" onClick={closeBadgePopup} style={{ position: "fixed", inset: 0, zIndex: 200, background: "var(--overlay-modal)", backdropFilter: "blur(10px)", display: "flex", alignItems: "center", justifyContent: "center", padding: "0 28px" }}>
          <ConfettiBurst variant="fixed" zIndex={201} />
          <div onClick={(e: MouseEvent<HTMLDivElement>) => e.stopPropagation()} className="roots-elevation-modal" style={{ background: "var(--surface-card)", borderRadius: 28, border: "1px solid var(--border-gold-soft)", width: "100%", maxWidth: 340, padding: "32px 24px 28px", textAlign: "center" }}>
            <div style={{ width: 120, height: 120, margin: "0 auto 16px" }}>
              <img src={badgePopup.img} alt={badgePopup.title} style={{ width: "100%", height: "100%", objectFit: "contain" }} />
            </div>
            <h2 style={{ fontSize: 20, fontWeight: 800, color: "var(--text-gold-strong)", marginBottom: 10, lineHeight: 1.3 }}>{badgePopup.title}</h2>
            <div style={{ padding: "14px 16px", background: "var(--surface-gold-subtle)", borderRadius: 14, border: "1px solid var(--border-gold-soft)", marginBottom: 20 }}>
              <p style={{ fontSize: 14, color: "var(--text)", lineHeight: 1.7 }}>{badgePopup.msg}</p>
            </div>
            <button onClick={closeBadgePopup} style={{ width: "100%", padding: "13px", background: "var(--gold-200)", color: "var(--gold-900)", border: "none", borderRadius: 14, fontSize: 14, fontWeight: 700, cursor: "pointer" }}>
              {t("badge_thanks", lang)}
            </button>
          </div>
        </div>
      )}
      {wideDesktop && backButton}
      <article className="qt-record-note">
        <header className="qt-record-head">
          <div className="qt-record-heading" style={{ background: "var(--bg)", padding: "var(--roots-page-top-padding) 20px 18px", borderBottom: "1px solid var(--border)" }}>
            {!wideDesktop && backButton}
            {!wideDesktop && dateLine}
            {sundaySermon && wideDesktop ? (
              <>
                <h1 style={sundaySermon.title ? { whiteSpace: "pre-wrap", overflowWrap: "anywhere" } : undefined}>
                  {sundaySermon.title || translateBibleRef(sundaySermon.referenceText, lang) || t("qt_mode_sunday_title", lang)}
                </h1>
                {sundaySermon.title && sundaySermon.referenceText && <p className="qt-record-passage">{translateBibleRef(sundaySermon.referenceText, lang)}</p>}
              </>
            ) : sundaySermon ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {sundaySermon.title && (
                  <p style={{ fontSize: 16, fontWeight: 500, color: "var(--terra-dark)", lineHeight: 1.45 }}>
                    <span style={{ color: "inherit", fontSize: "inherit", fontWeight: 800 }}>{trR("설교 제목", lang)}: </span>
                    <span style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{sundaySermon.title}</span>
                  </p>
                )}
                {sundaySermon.referenceText && (
                  <p style={{ fontSize: 16, fontWeight: 500, color: "var(--text2)", lineHeight: 1.45 }}>
                    <span style={{ color: "inherit", fontSize: "inherit", fontWeight: 800 }}>{trR("본문", lang)}: </span>
                    {translateBibleRef(sundaySermon.referenceText, lang)}
                  </p>
                )}
              </div>
            ) : (
              <h1 style={{ fontSize: 20, fontWeight: 700, color: "var(--terra-dark)" }}>
                {translateBibleRef(record.bible_ref, lang) || (wideDesktop ? emptyTitle : "")}
              </h1>
            )}
            {wideDesktop ? (
              <div className="qt-record-meta">{dateLine}{shareLine}</div>
            ) : shareLine}
          </div>

          {/* 액션 버튼 */}
          <div className="qt-record-actions" style={{ padding: "14px 16px", borderBottom: "1px solid var(--border)", display: "grid", gridTemplateColumns: canEdit ? "repeat(3, minmax(0, 1fr))" : "repeat(2, minmax(0, 1fr))", gap: 8 }}>
            <button onClick={copyAll} style={{ minWidth: 0, width: "100%", display: "flex", alignItems: "center", justifyContent: "center", gap: 6, padding: "10px 6px", borderRadius: 12, border: copied ? "1px solid var(--sage)" : "1px solid var(--border)", background: copied ? "var(--sage-light)" : "var(--bg2)", cursor: "pointer", fontSize: 12, color: copied ? "var(--sage-dark)" : "var(--text2)", whiteSpace: "nowrap" }}>
              <Copy size={14} /> {copied ? trR("복사됨! ✓", lang) : trR("전체 복사", lang)}
            </button>
            <button onClick={openShareModal} disabled={shareStatus === "loading"} aria-busy={shareStatus === "loading"} style={{ minWidth: 0, width: "100%", display: "flex", alignItems: "center", justifyContent: "center", gap: 6, padding: "10px 6px", borderRadius: 12, border: isShared ? "1px solid var(--sage)" : "1px solid var(--border)", background: isShared ? "var(--sage-light)" : "var(--bg2)", cursor: shareStatus === "loading" ? "wait" : "pointer", fontSize: 12, color: isShared ? "var(--sage-dark)" : "var(--text2)", whiteSpace: "nowrap" }}>
              {shareStatus === "loading" ? <Loader2 className="spin" size={14} /> : isShared ? <Check size={14} /> : <Share2 size={14} />} {trR("나누기", lang)}
            </button>
            {canEdit && (
              <button onClick={goEdit} style={{ minWidth: 0, width: "100%", display: "flex", alignItems: "center", justifyContent: "center", gap: 6, padding: "10px 6px", borderRadius: 12, border: "1px solid var(--border)", background: "var(--bg2)", cursor: "pointer", fontSize: 12, color: "var(--text2)", whiteSpace: "nowrap" }}>
                <Edit3 size={14} /> {trR("큐티 수정", lang)}
              </button>
            )}
          </div>
        </header>
        {isPhotoRecord && (
          <div className="qt-record-photo" tabIndex={wideDesktop ? 0 : undefined} role={wideDesktop ? "region" : undefined} aria-label={wideDesktop ? QT_RECORD_LOCAL_TEXT[lang].photoAlt : undefined} style={{ padding: "16px 16px 0" }}>
            <div className="card roots-elevation-card">
              {photoUrl ? (
                <button type="button" onClick={() => setPhotoViewerOpen(true)} style={{ width: "100%", display: "block", padding: 0, border: "none", background: "transparent", cursor: "zoom-in", marginBottom: record.photo_caption || record.meditation ? 12 : 0 }}>
                  <img src={photoUrl} alt={QT_RECORD_LOCAL_TEXT[lang].photoAlt} loading="lazy" decoding="async" style={{ width: "100%", maxHeight: 520, objectFit: "contain", borderRadius: 18, border: "1px solid var(--border)", background: "var(--bg3)" }} />
                </button>
              ) : (
                <div style={{ padding: 28, textAlign: "center", color: "var(--text-muted-readable)", fontSize: 13 }}>{QT_RECORD_LOCAL_TEXT[lang].photoLoading}</div>
              )}
              {(record.photo_caption || record.meditation) && (
                <p style={{ fontSize: 13, color: "var(--text)", lineHeight: 1.65, whiteSpace: "pre-line" }}>{record.photo_caption || record.meditation}</p>
              )}
            </div>
          </div>
        )}
        <RecordSections key={record.id} sections={sectionNodes} wideDesktop={wideDesktop} preferredSplit={preferredSplit} />
      </article>

      {/* 나누기 모달 */}
      {showShareModal && (
        <SharePromptModal
          title={trR("큐티 나누기", lang)}
          helperText={t("qt_complete_share_helper", lang)}
          allLabel={trR("전체 커뮤니티", lang)}
          allSubLabel={trR("모든 Roots 사용자에게 공개", lang)}
          partnersLabel={t("share_prompt_partners", lang)}
          partnerSubLabel={t("share_prompt_partner_sub", lang)}
          noPartnersLabel={qtFlowCopy("noPartners", lang)}
          groupsLabel={trR("내 그룹", lang)}
          noGroupsLabel={trR("그룹이 없어요. 커뮤니티에서 그룹을 만들어보세요!", lang)}
          selectedCountLabel={t("qt_record_selected_count", lang, { count: selectedTargets.length })}
          selectAllLabel={bulkSelectionLabels.selectAll}
          deselectAllLabel={bulkSelectionLabels.deselectAll}
          showMoreLabel={bulkSelectionLabels.showMore}
          showLessLabel={bulkSelectionLabels.showLess}
          loadingLabel={t("loading", lang)}
          shareActionLabel={trR("나누기", lang)}
          privateActionLabel={t("share_prompt_private_action", lang)}
          closeLabel={t("close", lang)}
          groups={myGroups}
          partners={myPartners}
          selectedTargets={selectedTargets}
          saving={sharing}
          actionsDisabled={shareStatus !== "ready"}
          loadingGroups={shareStatus === "loading"}
          loadingPartners={shareStatus === "loading"}
          loadError={shareError}
          retryLabel={qtFlowCopy("retryShareOptions", lang)}
          onRetry={retrySharing}
          externalShareAction={<QtExternalShareButton record={record} lang={lang} photoUrl={photoUrl} disabled={sharing} />}
          onToggleTarget={toggleTarget}
          onChangeTargets={setSelectedTargets}
          onClose={() => setShowShareModal(false)}
          onPrivate={() => { void saveShareTargets(true); }}
          onShare={() => { void saveShareTargets(false); }}
        />
      )}

      {photoUrl && photoViewerOpen && <PhotoViewerModal src={photoUrl} alt={QT_RECORD_LOCAL_TEXT[lang].photoAlt} lang={lang} onClose={() => setPhotoViewerOpen(false)} />}


    </div>
  );
}

export default function RecordPage() {
  return (
    <Suspense fallback={<div style={{ minHeight: "100vh", background: "var(--bg)", display: "flex", alignItems: "center", justifyContent: "center", paddingBottom: "calc(82px + var(--bottom-nav-bottom-padding))" }}><Loader2 size={24} style={{ color: "var(--sage)" }} className="spin" /></div>}>
      <RecordContent />
    </Suspense>
  );
}
