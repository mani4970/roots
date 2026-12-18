"use client";
import { useEffect, useLayoutEffect, useState, useRef, type TouchEvent, type WheelEvent } from "react";
import { useRouter } from "next/navigation";
import { Capacitor } from "@capacitor/core";
import { Camera as NativeCamera, CameraResultType, CameraSource } from "@capacitor/camera";
import BottomNav from "@/components/BottomNav";
import TabLoadingScreen, { preparingTabClass, useTabReveal } from "@/components/TabLoadingScreen";
import { useBottomNavSession } from "@/components/BottomNavSessionProvider";
import tabStyles from "@/components/TabLoadingScreen.module.css";
import HomeHubDialog from "@/components/HomeHubDialog";
import { isDesktopLayout, useDesktopLayout } from "@/lib/desktopLayout";
import { rememberProfileDocumentNavigation } from "@/lib/profileDocumentNavigation";
import { createClient } from "@/lib/supabase";
import { isSignedOutAuthError } from "@/lib/authErrorCopy";
import { useLang } from "@/lib/useLang";
import { t, type Lang, type TKey } from "@/lib/i18n";
import { getGroupChallengeBadgeImageSrc } from "@/lib/groupChallengeBadges";
import { ADVENT_BADGE_IMAGE, getAdventBadgeName, loadAdventBadge } from "@/lib/adventCalendar";
import { getCompanionChallengeBadgeImageSrc } from "@/lib/companionChallenges";
import { getCompanionChallengeDisplayTitle, getCompanionChallengeText } from "@/lib/companionChallengeText";
import { loadPersonalChallengeBadges, type PersonalChallengeReward } from "@/lib/personalReflectionChallenges";
import { getPersonalCampaignText, getPersonalChallengeText } from "@/lib/personalReflectionChallengeText";
import { shareInvite as shareInviteContent } from "@/lib/nativeShare";
import NotificationSettingsModal from "@/components/NotificationSettingsModal";
import ProfileAppearanceSettings from "@/components/ProfileAppearanceSettings";
import AvatarChoiceModal from "@/components/AvatarChoiceModal";
import HeartShopModal from "@/components/HeartShopModal";
import FeedbackSuccessPopup from "@/components/FeedbackSuccessPopup";
import ProfileCharacterPreview from "@/components/ProfileCharacterPreview";
import ProfileCharacterViewer from "@/components/ProfileCharacterViewer";
import dynamic from "next/dynamic";
import type { ProfileYearVerseCache } from "@/components/ProfileYearVerse2027";
import MonthlyBadgeYears from "@/components/MonthlyBadgeYears";
import { detachPushForLogout, finishPushLogout } from "@/lib/notifications/pushTokens";
import { NEW_REWARD_BADGES, repairNewRewardBadges } from "@/lib/rewardBadges";
import { recordActivityBadgeAwards } from "@/lib/activityBadgePresentations";
import { getLoveHeartBalance } from "@/lib/loveHearts";
import { getRootsAvatarChoiceText, getRootsAvatarLabel, normalizeRootsAvatarType, type RootsAvatarType } from "@/lib/avatar";
import { getHeartShopText } from "@/lib/heartShopText";
import { loadOwnedHeartShopItems, type OwnedHeartShopItem } from "@/lib/heartShop";
import { getProfileCharacterLayersForItemIds } from "@/lib/heartShopCatalog";
import { getProfileCharacterText } from "@/lib/profileCharacterText";
import {
  getProfileCharacterAvatarSignature,
  saveProfileAvatarDisplay,
  uploadProfileCharacterAvatar,
} from "@/lib/profileAvatar";
import { getProfileAvatarText } from "@/lib/profileAvatarText";
import { getQtCommentSafetyText } from "@/lib/qtCommentSafetyText";
import { storageClearAfterAccountDeletion } from "@/lib/clientStorage";
import { loadProfileCards } from "@/lib/profileCards";
import { useAndroidBackHandler } from "@/lib/androidBackNavigation";
import { saveProfilePreferences } from "@/lib/profilePreferences";
import { getCurrentRewardMapCycle, getRewardMapStage } from "@/lib/rewardMaps";
import { useChallengeLocalDate } from "@/lib/useChallengeLocalDate";
import {
  getMonthlyBadgeRecordEndDate,
  type MonthlyBadgeCompletionRecord,
} from "@/lib/monthlyBadges";
import { getMonthlyBadgeText } from "@/lib/monthlyBadgeText";
import { Loader2, Check, X, Camera, Share2, Settings, ShieldCheck, Bell, Users } from "lucide-react";

const ROOTS_WEB_ORIGIN = "https://www.christian-roots.com";
const MAX_AVATAR_SIZE = 5 * 1024 * 1024;
const ALLOWED_AVATAR_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

const PROFILE_WEEKDAY_KEYS = [
  "weekday_sun",
  "weekday_mon",
  "weekday_tue",
  "weekday_wed",
  "weekday_thu",
  "weekday_fri",
  "weekday_sat",
] as const satisfies readonly TKey[];

const PROFILE_MONTH_LOCALE = {
  ko: "ko-KR",
  de: "de-DE",
  en: "en-US",
  fr: "fr-FR",
  es: "es-ES",
} as const;

const PROFILE_HEART_GUIDE_TEXT = {
  ko: "다른 사람들의 묵상을 축복하고, 함께 기도하면 💛가 쌓여요.",
  en: "Bless others’ Bible Reflections and pray together to collect 💛.",
  de: "Segne die Stille Zeit anderer und bete mit ihnen, um 💛 zu sammeln.",
  fr: "Bénis les méditations bibliques des autres et prie avec eux pour gagner des 💛.",
  es: "Bendice las meditaciones bíblicas de otras personas y ora con ellas para conseguir 💛.",
} as const;

const PROFILE_LOCAL_TEXT = {
  ko: {
    characterUpdated: "캐릭터가 변경되었어요.",
    characterSaveFailed: "캐릭터 선택을 저장하지 못했어요.",
    badgeNotEarned: "아직 미획득",
    previousBadges: "이전 배지",
    nextBadges: "다음 배지",
    loveHearts: "사랑 하트",
    spiritFruitLocked: "{days}일 말씀동행을 채우면 {fruit}의 열매를 받을 수 있어요.",
    completedCompanions: "함께 완주한 동역자",
  },
  de: {
    characterUpdated: "Der Charakter wurde geändert.",
    characterSaveFailed: "Die Charakterauswahl konnte nicht gespeichert werden.",
    badgeNotEarned: "Noch nicht erhalten",
    previousBadges: "Vorherige Abzeichen",
    nextBadges: "Nächste Abzeichen",
    loveHearts: "Liebesherzen",
    spiritFruitLocked: "Nach {days} Tagen im Wortweg können Sie die Frucht {fruit} erhalten.",
    completedCompanions: "Gemeinsam erfolgreiche Partner",
  },
  en: {
    characterUpdated: "Character updated.",
    characterSaveFailed: "Could not save your character choice.",
    badgeNotEarned: "Not earned yet",
    previousBadges: "Previous badges",
    nextBadges: "Next badges",
    loveHearts: "Love Hearts",
    spiritFruitLocked: "Complete {days} Word-walk days to receive the fruit of {fruit}.",
    completedCompanions: "Companions who completed together",
  },
  fr: {
    characterUpdated: "Le personnage a été modifié.",
    characterSaveFailed: "Impossible d’enregistrer le personnage.",
    badgeNotEarned: "Pas encore obtenu",
    previousBadges: "Badges précédents",
    nextBadges: "Badges suivants",
    loveHearts: "Cœurs d’amour",
    spiritFruitLocked: "Après {days} jours de chemin avec la Parole, vous pourrez recevoir le fruit {fruit}.",
    completedCompanions: "Partenaires ayant terminé ensemble",
  },
  es: {
    characterUpdated: "Personaje actualizado.",
    characterSaveFailed: "No pudimos guardar tu personaje.",
    badgeNotEarned: "Aún no obtenida",
    previousBadges: "Insignias anteriores",
    nextBadges: "Insignias siguientes",
    loveHearts: "Corazones",
    spiritFruitLocked: "Al completar {days} días caminando con la Palabra, podrás recibir el fruto «{fruit}».",
    completedCompanions: "Compañeros que completaron juntos",
  },
} as const;

type QtRecord = { date: string };
type ProfileAccount = { id: string; email?: string };
const ProfileYearVerse2027 = dynamic(() => import("@/components/ProfileYearVerse2027"), { ssr: false });

type ProfileReadCache = ProfileYearVerseCache & {
  header?: { name: string | null; streakDays: number };
  balance: number | null;
  months: Record<string, QtRecord[]>;
};
let lastRead: ProfileReadCache | null = null;

const PROFILE_RETRY_MS = 10_000;
const PROFILE_WAIT_TEXT = {
  ko: { slow: "불러오는 데 시간이 걸리고 있어요.", open: "프로필 보기" },
  en: { slow: "Loading is taking a little longer.", open: "View profile" },
  de: { slow: "Das Laden dauert etwas länger.", open: "Profil anzeigen" },
  fr: { slow: "Le chargement prend un peu de temps.", open: "Voir le profil" },
  es: { slow: "La carga está tardando un poco más.", open: "Ver perfil" },
} as const;

function ProfileWait({ lang, since, failed, onRetry, onOpen }: {
  lang: Lang; since: number; failed?: boolean; onRetry: () => void; onOpen?: () => void;
}) {
  const { hasShownNavigation } = useBottomNavSession();
  const [slow, setSlow] = useState(false);
  const retrying = useRef(false);
  useEffect(() => {
    if (failed) return;
    const timer = window.setTimeout(() => setSlow(true), Math.max(0, since + PROFILE_RETRY_MS - performance.now()));
    return () => window.clearTimeout(timer);
  }, [since, failed]);
  if (!slow && !failed) return <TabLoadingScreen lang={lang} />;
  return (
    <>
      <div className={`${tabStyles.screen} roots-native-tablet-viewport roots-native-centered-loader`} data-with-nav={hasShownNavigation}>
        <img src="/roots-logo-transparent-160.png" width={82} height={82} alt="" draggable={false} />
        <div style={{ display: "grid", gap: 12, width: "min(86%, 300px)", textAlign: "center" }}>
          <p role={failed ? "alert" : "status"} style={{ fontSize: 14, color: "var(--text2)", lineHeight: 1.6 }}>
            {failed ? t("common_load_error", lang) : PROFILE_WAIT_TEXT[lang].slow}
          </p>
          <button type="button" className="btn-sage" onClick={() => {
            if (retrying.current) return;
            retrying.current = true;
            onRetry();
          }}>{t("common_retry", lang)}</button>
          {onOpen && <button type="button" className="btn-outline" onClick={onOpen}>{PROFILE_WAIT_TEXT[lang].open}</button>}
        </div>
      </div>
      {hasShownNavigation && <BottomNav lang={lang} />}
    </>
  );
}

type SpecialSource = "group" | "companion" | "personal" | "advent";
type PreviewRead = "pending" | "ready" | "error";

// Keep the initial repair sequence independent of retries for the visible list.
// The latest read for each source owns its result, including a valid empty list.
function useSpecialPreviewReads() {
  const [states, setStates] = useState<Record<SpecialSource, PreviewRead>>({
    group: "pending", companion: "pending", personal: "pending", advent: "pending",
  });
  const remaining = useRef<Partial<Record<SpecialSource, () => void>>>({});
  useEffect(() => () => { remaining.current = {}; }, []);

  async function read<T>(source: SpecialSource, query: () => Promise<T>, publish: (value: T) => void) {
    const retry = () => { void read(source, query, publish); };
    remaining.current[source] = retry;
    setStates(previous => previous[source] === "pending" ? previous : { ...previous, [source]: "pending" });
    try {
      const value = await query();
      if (remaining.current[source] !== retry) return;
      publish(value);
      delete remaining.current[source];
      setStates(previous => ({ ...previous, [source]: "ready" }));
    } catch (error) {
      if (remaining.current[source] !== retry) return;
      console.warn("Profile badge preview failed", source, error);
      setStates(previous => ({ ...previous, [source]: "error" }));
    }
  }
  return {
    read,
    ready: Object.values(states).every(state => state === "ready"),
    failed: Object.values(states).includes("error"),
    retry: (includePending: boolean) => {
      for (const source of Object.keys(remaining.current) as SpecialSource[]) {
        if (includePending || states[source] === "error") remaining.current[source]?.();
      }
    },
  };
}

// Use the actual preview elements, so the existing badge definitions, sort
// order, locked artwork and error fallbacks stay the only source of truth.
function waitForBadgeImages(page: HTMLElement, reveal: () => void) {
  const images = Array.from(page.querySelectorAll<HTMLImageElement>("img[data-profile-badge-preview]"));
  let active = true;
  let frame = 0;
  function check() {
    if (images.some(image => !image.complete)) return;
    const sources = images.map(image => image.src);
    // A failed image must not trap the user. Recheck after the existing
    // special-badge error handler has had a chance to change the source.
    void Promise.allSettled(images.map(async image => {
      if (image.naturalWidth) await image.decode?.();
    })).then(() => {
      if (active && images.every((image, i) => image.complete && image.src === sources[i])) reveal();
    });
  }
  function schedule() {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(check);
  }
  for (const image of images) {
    image.addEventListener("load", schedule);
    image.addEventListener("error", schedule);
  }
  schedule();
  return () => {
    active = false;
    cancelAnimationFrame(frame);
    for (const image of images) {
      image.removeEventListener("load", schedule);
      image.removeEventListener("error", schedule);
    }
  };
}

function ProfileLoadNotice({ lang, onRetry, message = "common_load_error" }: {
  lang: Lang; onRetry: () => void; message?: TKey;
}) {
  return (
    <div role="status" style={{ padding: 10 }}>
      <p style={{ marginBottom: 6 }}>{t(message, lang)}</p>
      <button type="button" className="btn-outline" onClick={onRetry}>{t("common_retry", lang)}</button>
    </div>
  );
}

function getMonthStart(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function toDateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function isSameCalendarMonth(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth();
}

const FAITH_BADGES = [
  { key: "badge_rootsman", img: "/badge_rootsman.webp", titleKey: "badge_rootsman_title", descKey: "badge_rootsman_desc" },
  { key: "badge_mose", img: "/badge_mose.webp", titleKey: "badge_mose_title", descKey: "badge_mose_desc" },
  { key: "badge_rootsman_bible", img: "/badge_rootsman_bible.webp", titleKey: "badge_rootsman_bible_title", descKey: "badge_rootsman_bible_desc" },
  { key: "badge_david", img: "/badge_david.webp", titleKey: "badge_david_title", descKey: "badge_david_desc" },
  { key: "badge_noah", img: "/badge_noah.webp", titleKey: "badge_noah_title", descKey: "badge_noah_desc" },
  { key: "badge_joseph", img: "/badge_joseph.webp", titleKey: "badge_joseph_title", descKey: "badge_joseph_desc" },
  { key: "badge_prayer_ember", img: "/badge_rootswoman_fire.webp", titleKey: "badge_prayer_ember_title", descKey: "badge_prayer_ember_desc" },
  { key: "badge_prayer_warrior", img: "/prayer_warrior.webp", titleKey: "badge_prayer_warrior_title", descKey: "badge_prayer_warrior_desc" },
  { key: "badge_paul", img: "/badge_paul.webp", titleKey: "badge_paul_title", descKey: "badge_paul_desc" },
  { key: "badge_peter", img: "/badge_peter.webp", titleKey: "badge_peter_title", descKey: "badge_peter_desc" },
  { key: "badge_roots_together", img: "/badge_roots_together.webp", titleKey: "badge_roots_together_title", descKey: "badge_roots_together_desc" },
  { key: "badge_qt_bird", img: "/qt_bird.webp", titleKey: "badge_qt_bird_title", descKey: "badge_qt_bird_desc" },
  { key: "badge_word_peace", img: "/badge_rootswoman_rest.webp", titleKey: "badge_word_peace_title", descKey: "badge_word_peace_desc" },
  { key: "badge_angel", img: "/angel.webp", titleKey: "badge_angel_title", descKey: "badge_angel_desc" },
  ...NEW_REWARD_BADGES,
] as const satisfies readonly { key: string; img: string; titleKey: TKey; descKey: TKey }[];

const LOCKED_FAITH_BADGE_IMG = "/images/group-challenges/mystery-badge.webp";
const LOCKED_SPIRIT_FRUIT_BADGE_IMG = "/images/badges/spirit-fruit-locked-question.webp";
const LOCKED_BADGE_IMAGE_OPACITY = 0.55;
const LOCKED_SPIRIT_FRUIT_IMAGE_SCALE = 0.7;

const SPIRIT_FRUIT_BADGES = [
  { key: "badge_love", name: "Love", descKey: "fruit_love", fruit: "🍎" },
  { key: "badge_peace", name: "Peace", descKey: "fruit_peace", fruit: "🍉" },
  { key: "badge_joy", name: "Joy", descKey: "fruit_joy", fruit: "🍌" },
  { key: "badge_goodness", name: "Goodness", descKey: "fruit_goodness", fruit: "🍊" },
  { key: "badge_kindness", name: "Kindness", descKey: "fruit_kindness", fruit: "🍒" },
  { key: "badge_patience", name: "Patience", descKey: "fruit_patience", fruit: "🍍" },
  { key: "badge_faithfulness", name: "Faithfulness", descKey: "fruit_faithful", fruit: "🍇" },
  { key: "badge_gentleness", name: "Gentleness", descKey: "fruit_gentle", fruit: "🍋" },
  { key: "badge_self_control", name: "Self-Control", descKey: "fruit_selfctrl", fruit: "🍓" },
] as const satisfies readonly { key: string; name: string; descKey: TKey; fruit: string }[];

type FaithBadge = (typeof FAITH_BADGES)[number];
type SpiritFruitBadge = (typeof SPIRIT_FRUIT_BADGES)[number];

type GroupChallengeProfileBadge = {
  id: string;
  challengeId: string | null;
  groupId: string | null;
  title: string;
  groupName: string;
  badgeName: string;
  badgeImagePath: string | null;
  awardedAt: string;
};

type CompanionChallengeProfileBadge = {
  id: string;
  challengeId: string;
  companionUserId: string | null;
  title: string;
  companionNames: string[];
  badgeName: string;
  badgeImagePath: string | null;
  heartsAwarded: number;
  awardedAt: string;
};

type SpecialProfileBadge =
  | {
      kind: "group";
      id: string;
      title: string;
      subtitle: string;
      badgeName: string;
      badgeImagePath: string | null;
      badge: GroupChallengeProfileBadge;
      awardedAt: string;
    }
  | {
      kind: "companion";
      id: string;
      title: string;
      subtitle: string;
      badgeName: string;
      badgeImagePath: string | null;
      badge: CompanionChallengeProfileBadge;
      awardedAt: string;
    }
  | {
      kind: "personal";
      id: string;
      title: string;
      subtitle: string;
      badgeName: string;
      badgeImagePath: string | null;
      badge: PersonalChallengeReward;
      awardedAt: string;
    }
  | {
      kind: "advent";
      id: string;
      title: string;
      subtitle: string;
      badgeName: string;
      badgeImagePath: string;
      awardedAt: string;
    };

function getGroupChallengeBadgeImg(path?: string | null) {
  return getGroupChallengeBadgeImageSrc(path) ?? "/badge_roots_together.webp";
}

function getCompanionChallengeBadgeImg(path?: string | null) {
  return getCompanionChallengeBadgeImageSrc(path);
}

function getSpecialProfileBadgeImg(item: SpecialProfileBadge) {
  if (item.kind === "personal" || item.kind === "advent") return item.badgeImagePath || LOCKED_FAITH_BADGE_IMG;
  return item.kind === "group"
    ? getGroupChallengeBadgeImg(item.badgeImagePath)
    : getCompanionChallengeBadgeImg(item.badgeImagePath);
}

function getSpiritFruitBadgeImg(name: string) {
  return `/badge_${name.toLowerCase().replace("-", "_")}.webp`;
}

export default function ProfilePage() {
  const router = useRouter();
  const lang = useLang();
  const [account, setAccount] = useState<ProfileAccount | null>(null);
  const [readFailed, setReadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [startedAt, setStartedAt] = useState(() => performance.now());

  useEffect(() => {
    const supabase = createClient();
    let active = true;
    let observedOwner: string | undefined;
    function signedOut() {
      lastRead = null;
      setAccount(null);
      router.replace("/welcome");
    }
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (event === "SIGNED_OUT") {
        active = false;
        signedOut();
      } else if ((event === "SIGNED_IN" || event === "INITIAL_SESSION") && session?.user) {
        if (observedOwner && observedOwner !== session.user.id) {
          active = false;
          lastRead = null;
          setAccount(null);
          setAttempt(value => value + 1);
        }
        observedOwner = session.user.id;
      }
    });
    void (async () => {
      try {
        const { data: { user }, error } = await supabase.auth.getUser();
        if (!active) return;
        if (error) throw error;
        if (!user) { signedOut(); return; }
        if (observedOwner && user.id !== observedOwner) {
          setAttempt(value => value + 1);
          return;
        }
        observedOwner = user.id;
        if (lastRead?.userId !== user.id) lastRead = { userId: user.id, balance: null, months: {} };
        setAccount(user);
        setReadFailed(false);
      } catch (error) {
        if (!active) return;
        if (isSignedOutAuthError(error)) signedOut();
        else setReadFailed(true);
      }
    })();
    return () => { active = false; subscription.unsubscribe(); };
  }, [router, attempt]);

  function retryAccount() {
    setStartedAt(performance.now());
    setReadFailed(false);
    setAttempt(value => value + 1);
  }
  if (!account && readFailed) return (
    <div className="page roots-desktop-page">
      <ProfileLoadNotice lang={lang} onRetry={retryAccount} />
      <BottomNav />
    </div>
  );
  if (!account || !lastRead || lastRead.userId !== account.id) return <ProfileWait key={attempt} lang={lang} since={startedAt} onRetry={retryAccount} />;
  return <ProfileContent key={account.id} user={account} lang={lang} cache={lastRead} startedAt={startedAt} />;
}

function ProfileContent({ user, lang, cache, startedAt }: { user: ProfileAccount; lang: Lang; cache: ProfileReadCache; startedAt: number }) {
  const router = useRouter();
  const desktop = useDesktopLayout();
  // Whole-pixel desktop sizes also use the existing native Mac font adjustments.
  const profileTextSize = (base: number) => desktop ? Math.floor(base) + 2 : base;
  const [profile, setProfile] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [profileAttempt, setProfileAttempt] = useState(0);
  const [profileReadFailed, setProfileReadFailed] = useState(false);
  const [waitSince, setWaitSince] = useState(startedAt);
  const specialReads = useSpecialPreviewReads();
  const [previewsShown, setPreviewsShown] = useState(false);
  const profilePage = useRef<HTMLDivElement>(null);
  const [editingName, setEditingName] = useState(false);
  const [newName, setNewName] = useState("");
  const [savingName, setSavingName] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [resettingPhoto, setResettingPhoto] = useState(false);
  const [savingProfileAvatar, setSavingProfileAvatar] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const [showPhotoMenu, setShowPhotoMenu] = useState(false);
  const [monthAttempt, setMonthAttempt] = useState(0);
  const [monthRead, setMonthRead] = useState<{ key: string; status: "loading" | "ready" | "error" } | null>(null);
  const [calendarMonth, setCalendarMonth] = useState(() => getMonthStart(new Date()));
  const profileUserId = user.id;
  const monthKey = toDateKey(calendarMonth);
  const qtRecords = cache.months[monthKey];
  const [unreadCommentNotices, setUnreadCommentNotices] = useState(0);
  // This optional count never gates the profile, calendar or reward UI.
  useEffect(() => {
    setUnreadCommentNotices(0);
    if (!profileUserId) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const { count, error } = await createClient().from("qt_comment_moderation_notices")
          .select("id", { count: "exact", head: true }).eq("user_id", profileUserId).is("read_at", null).abortSignal(controller.signal);
        if (!controller.signal.aborted && !error) setUnreadCommentNotices(count ?? 0);
      } catch { /* Safety history remains available when the optional count is offline. */ }
    })();
    return () => controller.abort();
  }, [profileUserId]);
  const loadingQtCalendar = monthRead?.key !== monthKey || monthRead.status === "loading";
  const monthReadFailed = monthRead?.key === monthKey && monthRead.status === "error";
  const [loadingMonthlyBadges, setLoadingMonthlyBadges] = useState(true);
  const [monthlyBadgeRecords, setMonthlyBadgeRecords] = useState<MonthlyBadgeCompletionRecord[] | null>(null);
  const monthlyBadgeLocalDate = useChallengeLocalDate();
  const monthlyBadgeReadMonth = (monthlyBadgeLocalDate || toDateKey(new Date())).slice(0, 7);
  const monthlyBadgeReadMonthRef = useRef(monthlyBadgeReadMonth);
  const monthlyBadgeRequestRef = useRef(0);
  useEffect(() => {
    if (monthlyBadgeReadMonthRef.current === monthlyBadgeReadMonth) return;
    monthlyBadgeReadMonthRef.current = monthlyBadgeReadMonth;
    void loadMonthlyBadgeRecords(profileUserId, true);
  }, [monthlyBadgeReadMonth, profileUserId]);
  const [loveHeartBalance, setLoveHeartBalance] = useState<number | null>(cache.balance);
  const [walletFailed, setWalletFailed] = useState(false);
  const [walletAttempt, setWalletAttempt] = useState(0);
  const [ownedHeartShopItems, setOwnedHeartShopItems] = useState<OwnedHeartShopItem[]>([]);
  const [ownedHeartShopItemsReady, setOwnedHeartShopItemsReady] = useState(false);
  const [wardrobeReadFailed, setWardrobeReadFailed] = useState(false);
  const [avatarSettled, setAvatarSettled] = useState(false);
  const [showAvatarChoiceModal, setShowAvatarChoiceModal] = useState(false);
  const [showHeartShop, setShowHeartShop] = useState(false);
  const [giftItemKey, setGiftItemKey] = useState<string | null>(null);
  const [showProfileCharacterViewer, setShowProfileCharacterViewer] = useState(false);
  const [savingAvatarChoice, setSavingAvatarChoice] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const userEmail = user.email ?? "";
  const [sendingPasswordReset, setSendingPasswordReset] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showNotificationSettingsModal, setShowNotificationSettingsModal] = useState(false);
  const [showFeedbackModal, setShowFeedbackModal] = useState(false);
  const [showFeedbackSuccessPopup, setShowFeedbackSuccessPopup] = useState(false);
  const [feedbackText, setFeedbackText] = useState("");
  const [sendingFeedback, setSendingFeedback] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [selectedBadge, setSelectedBadge] = useState<null | { img?: string; title: string; desc: string; earned: boolean; lockedPlaceholder?: boolean }>(null);
  const [showMonthlyBadgeGallery, setShowMonthlyBadgeGallery] = useState(false);
  const [showBadgeGallery, setShowBadgeGallery] = useState(false);
  const [showGroupChallengeBadgeGallery, setShowGroupChallengeBadgeGallery] = useState(false);
  const specialBadgeGalleryRef = useRef<HTMLDivElement>(null);
  const [groupChallengeBadges, setGroupChallengeBadges] = useState<GroupChallengeProfileBadge[]>([]);
  const [selectedGroupChallengeBadge, setSelectedGroupChallengeBadge] = useState<GroupChallengeProfileBadge | null>(null);
  const [companionChallengeBadges, setCompanionChallengeBadges] = useState<CompanionChallengeProfileBadge[]>([]);
  const [selectedCompanionChallengeBadge, setSelectedCompanionChallengeBadge] = useState<CompanionChallengeProfileBadge | null>(null);
  const [personalChallengeBadges, setPersonalChallengeBadges] = useState<PersonalChallengeReward[]>([]);
  const [selectedPersonalChallengeBadge, setSelectedPersonalChallengeBadge] = useState<PersonalChallengeReward | null>(null);
  const [adventBadge, setAdventBadge] = useState<{ userId: string; awardedAt: string | null } | null>(null);
  const adventBadgeAwardedAt = adventBadge?.userId === profileUserId ? adventBadge.awardedAt : null;
  const calendarTouchStartRef = useRef<{ x: number; y: number } | null>(null);
  const calendarWheelLockRef = useRef(0);
  const profileRef = useRef<any>(null);
  const profileAvatarQueueRef = useRef<Promise<void>>(Promise.resolve());
  const ownedHeartShopItemsRef = useRef<OwnedHeartShopItem[]>([]);
  const walletRevision = useRef(0);
  const wardrobeRevision = useRef(0);
  const profileAvatarActionPendingRef = useRef(false);

  useAndroidBackHandler(() => {
    if (selectedPersonalChallengeBadge) {
      setSelectedPersonalChallengeBadge(null);
      return true;
    }
    if (selectedCompanionChallengeBadge) {
      setSelectedCompanionChallengeBadge(null);
      return true;
    }
    if (selectedGroupChallengeBadge) {
      setSelectedGroupChallengeBadge(null);
      return true;
    }
    if (selectedBadge) {
      setSelectedBadge(null);
      return true;
    }
    if (showGroupChallengeBadgeGallery) {
      setShowGroupChallengeBadgeGallery(false);
      return true;
    }
    if (showBadgeGallery) {
      setShowBadgeGallery(false);
      return true;
    }
    if (showMonthlyBadgeGallery) {
      setShowMonthlyBadgeGallery(false);
      return true;
    }
    if (showNotificationSettingsModal) {
      setShowNotificationSettingsModal(false);
      return true;
    }
    if (showAvatarChoiceModal) {
      if (!savingAvatarChoice) setShowAvatarChoiceModal(false);
      return true;
    }
    if (showPhotoMenu) {
      if (!uploadingPhoto && !resettingPhoto) setShowPhotoMenu(false);
      return true;
    }
    if (showDeleteConfirm) {
      if (!deletingAccount) setShowDeleteConfirm(false);
      return true;
    }
    if (showSettingsModal) {
      if (!savingName && !sendingPasswordReset && !deletingAccount) {
        setShowSettingsModal(false);
      }
      return true;
    }
    if (showFeedbackSuccessPopup) {
      setShowFeedbackSuccessPopup(false);
      return true;
    }
    if (showFeedbackModal) {
      if (!sendingFeedback) setShowFeedbackModal(false);
      return true;
    }
    if (editingName) {
      if (!savingName) {
        setEditingName(false);
        setNewName(profile?.name ?? "");
      }
      return true;
    }
    return false;
  });

  function showToast(message: string) {
    setToast(message);
    window.setTimeout(() => setToast(null), 2400);
  }

  function updateProfileState(patch: Record<string, unknown>) {
    // Queued avatar tasks must see the result before React's next render.
    profileRef.current = { ...(profileRef.current ?? {}), ...patch };
    setProfile((current: any) => ({ ...(current ?? {}), ...patch }));
  }

  function updateOwnedHeartShopItems(items: OwnedHeartShopItem[]) {
    wardrobeRevision.current++;
    ownedHeartShopItemsRef.current = items;
    setOwnedHeartShopItems(items);
    setOwnedHeartShopItemsReady(true);
  }

  function enqueueProfileAvatarTask<T>(task: () => Promise<T>): Promise<T> {
    const queued = profileAvatarQueueRef.current.catch(() => undefined).then(task);
    profileAvatarQueueRef.current = queued.then(() => undefined, () => undefined);
    return queued;
  }

  useEffect(() => {
    let active = true;
    void load(() => active);
    return () => { active = false; };
  }, [profileUserId, profileAttempt]);

  useEffect(() => {
    let active = true;
    const revision = ++walletRevision.current;
    setWalletFailed(false);
    void getLoveHeartBalance(createClient(), profileUserId).then(balance => {
      if (active && revision === walletRevision.current) {
        cache.balance = balance;
        setLoveHeartBalance(balance);
      }
    }).catch(() => {
      if (active && revision === walletRevision.current) setWalletFailed(true);
    });
    return () => { active = false; };
  }, [profileUserId, walletAttempt, cache]);

  useEffect(() => {
    profileRef.current = profile;
    if (profile?.id === profileUserId) cache.header = { name: profile.name, streakDays: profile.streak_days ?? 0 };
  }, [profile, profileUserId, cache]);

  useEffect(() => {
    if (!profileUserId || loading) return;
    const supabase = createClient();
    let active = true;
    const loadBadge = () => {
      if (!active) return;
      void specialReads.read("advent", () => loadAdventBadge(supabase, profileUserId), awardedAt => {
        if (active) setAdventBadge({ userId: profileUserId, awardedAt });
      });
    };
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if ((event === "SIGNED_OUT" || event === "SIGNED_IN") && session?.user.id !== profileUserId) {
        active = false;
        setAdventBadge(null);
        setShowGroupChallengeBadgeGallery(false);
        setSelectedBadge(selected => selected?.img === ADVENT_BADGE_IMAGE ? null : selected);
      }
    });
    void loadBadge();
    window.addEventListener("online", loadBadge);
    return () => {
      active = false;
      window.removeEventListener("online", loadBadge);
      subscription.unsubscribe();
    };
  }, [profileUserId, loading]);

  useEffect(() => {
    if (loading || !profileUserId || profile?.id !== profileUserId || showHeartShop) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("openSpecialBadges") !== "1") return;
    if (adventBadge?.userId !== profileUserId) return;
    url.searchParams.delete("openSpecialBadges");
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
    if (adventBadge.awardedAt) setShowGroupChallengeBadgeGallery(true);
  }, [loading, profileUserId, profile?.id, adventBadge, showHeartShop]);

  useEffect(() => {
    if (!showGroupChallengeBadgeGallery) return;
    const dialog = specialBadgeGalleryRef.current;
    if (!dialog) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog.querySelector("button")?.focus({ preventScroll: true });
    return () => {
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, [showGroupChallengeBadgeGallery]);

  useEffect(() => {
    if (!selectedPersonalChallengeBadge) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = document.getElementById("personal-profile-badge-title")?.closest("[role='dialog']");
    const buttons = dialog ? Array.from(dialog.querySelectorAll<HTMLButtonElement>("button")) : [];
    buttons[0]?.focus({ preventScroll: true });
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setSelectedPersonalChallengeBadge(null);
      } else if (event.key === "Tab" && buttons.length > 0) {
        const first = buttons[0];
        const last = buttons[buttons.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault(); last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault(); first.focus();
        }
      }
    };
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("keydown", handleKey);
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, [selectedPersonalChallengeBadge]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("openHeartShop") !== "1") return;

    setGiftItemKey(url.searchParams.get("giftItem"));
    setShowHeartShop(true);
    url.searchParams.delete("openHeartShop");
    url.searchParams.delete("giftItem");
    const nextUrl = `${url.pathname}${url.search}${url.hash}`;
    window.history.replaceState(window.history.state, "", nextUrl);
  }, []);

  function openFooterDocument(href: string, button: HTMLButtonElement) {
    if (!isDesktopLayout()) {
      router.push(href);
      return;
    }
    // Tag this history entry too, so browser Back restores the same link.
    const profileUrl = new URL(window.location.href);
    profileUrl.hash = "profile-legal-links";
    window.history.replaceState(window.history.state, "", profileUrl);
    try {
      sessionStorage.setItem("roots_profile_document_return", JSON.stringify({
        buttonId: button.id, viewportTop: button.getBoundingClientRect().top,
      }));
    } catch { /* The footer anchor also works when storage is unavailable. */ }
    rememberProfileDocumentNavigation(href);
    router.push(`${href}?from=profile`);
  }

  useLayoutEffect(() => {
    if (loading || !isDesktopLayout() || window.location.hash !== "#profile-legal-links") return;
    const links = document.getElementById("profile-legal-links");
    if (!links) return;
    let target = links.querySelector("button");
    let viewportTop: number | undefined;
    try {
      const saved = JSON.parse(sessionStorage.getItem("roots_profile_document_return") || "null");
      const button = typeof saved?.buttonId === "string" ? document.getElementById(saved.buttonId) : null;
      if (button instanceof HTMLButtonElement && links.contains(button) && Number.isFinite(saved.viewportTop)) {
        target = button;
        viewportTop = saved.viewportTop;
      }
    } catch { /* Use the first link for a direct visit to the footer anchor. */ }
    if (!target) return;
    target.focus({ preventScroll: true });
    if (viewportTop === undefined || viewportTop < 0 || viewportTop > window.innerHeight - target.offsetHeight) {
      target.scrollIntoView({ block: "nearest" });
    } else {
      window.scrollBy(0, target.getBoundingClientRect().top - viewportTop);
    }
  }, [loading]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const hash = window.location.hash;
    if (hash !== "#special-badges" && hash !== "#group-challenge-badges" && hash !== "#companion-challenge-badges") return;
    const hasRows = groupChallengeBadges.length > 0 || companionChallengeBadges.length > 0 || personalChallengeBadges.length > 0 || !!adventBadgeAwardedAt;
    const timer = window.setTimeout(() => {
      document.getElementById("special-badges")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, hasRows ? 260 : 700);
    return () => window.clearTimeout(timer);
  }, [groupChallengeBadges.length, companionChallengeBadges.length, personalChallengeBadges.length, adventBadgeAwardedAt]);

  async function load(isCurrent: () => boolean) {
    setProfileReadFailed(false);
    setLoading(true);
    const supabase = createClient();
    const revision = ++wardrobeRevision.current;
    setWardrobeReadFailed(false);
    void loadOwnedHeartShopItems(supabase).then(items => {
      if (isCurrent() && revision === wardrobeRevision.current) updateOwnedHeartShopItems(items);
    }).catch(error => {
      if (isCurrent() && revision === wardrobeRevision.current) setWardrobeReadFailed(true);
      console.warn("프로필 캐릭터 아이템 조회 실패:", error);
    });

    try {
      const [profileResult, avatarPreferenceResult] = await Promise.all([
        supabase.from("profiles").select("*").eq("id", user.id).single(),
        supabase.from("profile_avatar_preferences")
          .select("mode,photo_url,character_signature").eq("user_id", user.id).maybeSingle(),
      ]);
      if (!isCurrent()) return;
      if (profileResult.error || !profileResult.data) throw profileResult.error ?? new Error("Missing profile");
      const p = profileResult.data;
      const avatarPreference = avatarPreferenceResult.data;
      if (avatarPreferenceResult.error) console.warn("프로필 표시 설정 조회 실패:", avatarPreferenceResult.error);
      p.profile_avatar_mode = avatarPreference?.mode ?? "photo";
      p.profile_photo_url = p.profile_avatar_mode === "photo"
        ? (avatarPreference?.photo_url ?? p.avatar_url)
        : null;
      p.profile_character_signature = avatarPreference?.character_signature ?? null;
      profileRef.current = p;
      setProfile(p);
      setNewName(p.name ?? "");

      window.setTimeout(() => {
        if (isCurrent()) void loadProfileSupplementalData(user.id, p);
      }, 0);
    } catch (error) {
      if (isCurrent()) {
        console.warn("프로필 조회 실패:", error);
        setProfileReadFailed(true);
      }
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }

  async function loadProfileSupplementalData(userId: string, baseProfile: any) {
    setLoadingMonthlyBadges(true);

    // Personal awards are independent of the existing badge-repair gate.
    void loadPersonalChallengeBadgesForProfile(userId);

    // These sections do not depend on one another. Load them together after the
    // visible profile shell is ready, then repair historical badges afterwards so
    // repair traffic cannot compete with the first useful paint.
    await Promise.allSettled([
      loadMonthlyBadgeRecords(userId),
      loadGroupChallengeBadgesForProfile(userId),
      loadCompanionChallengeBadgesForProfile(userId),
    ]);

    if (baseProfile) {
      await repairProfileBadges(userId, baseProfile);
    }
  }

  async function repairProfileBadges(userId: string, baseProfile: any) {
    const supabase = createClient();

    // 기존 기록이 이미 조건을 채웠는데 배지 컬럼만 false인 경우를 보정합니다.
    // This work is intentionally background-only; it must not block the profile tab.
    // Only trust explicit flags from this user's fresh profile. Each RPC can
    // repair several badges, so a partially earned group still needs its check.
    const owned = userId && baseProfile?.id === userId ? baseProfile : undefined;
    if (owned?.badge_roots_together !== true) {
      try {
        const { data: groupBadgeAward, error: groupBadgeAwardError } = await supabase.rpc(
          "award_own_group_activity_badges",
          {
            p_user_id: userId,
            p_created_group_id: null,
          },
        );
        if (groupBadgeAwardError) throw groupBadgeAwardError;

        const awardedBadges = new Set(
          Array.isArray(groupBadgeAward?.awarded_badges)
            ? groupBadgeAward.awarded_badges.map((key: unknown) => String(key))
            : [],
        );
        recordActivityBadgeAwards(supabase, userId, Array.from(awardedBadges));
        if (awardedBadges.has("badge_roots_together")) {
          setProfile((current: any) => ({
            ...(current ?? baseProfile),
            badge_roots_together: true,
          }));
        }
      } catch (groupBadgeRepairError) {
        console.warn("동역 배지 보정 실패:", groupBadgeRepairError);
      }
    }

    if (
      owned?.badge_joseph !== true ||
      owned?.badge_qt_bird !== true ||
      owned?.badge_word_peace !== true
    ) {
      try {
        const { data: qtShareBadgeAward, error: qtShareBadgeAwardError } = await supabase.rpc(
          "award_own_qt_share_badges",
          {
            p_user_id: userId,
            // 프로필의 기존 과거 기록 보정 기준은 visibility 공유만 셉니다.
            p_include_partner_recipients: false,
          },
        );
        if (qtShareBadgeAwardError) throw qtShareBadgeAwardError;

        const awardedBadges = new Set(
          Array.isArray(qtShareBadgeAward?.awarded_badges)
            ? qtShareBadgeAward.awarded_badges.map((key: unknown) => String(key))
            : [],
        );
        recordActivityBadgeAwards(supabase, userId, Array.from(awardedBadges));
        const qtShareBadgeUpdates: Record<string, boolean> = {};
        if (awardedBadges.has("badge_joseph")) qtShareBadgeUpdates.badge_joseph = true;
        if (awardedBadges.has("badge_qt_bird")) qtShareBadgeUpdates.badge_qt_bird = true;
        if (awardedBadges.has("badge_word_peace")) qtShareBadgeUpdates.badge_word_peace = true;
        if (Object.keys(qtShareBadgeUpdates).length > 0) {
          setProfile((current: any) => ({ ...(current ?? baseProfile), ...qtShareBadgeUpdates }));
        }
      } catch (error) {
        console.warn("QT 나눔 배지 보정 실패:", error);
      }
    }

    if (owned?.badge_prayer_ember !== true || owned?.badge_prayer_warrior !== true) {
      try {
        const { data: prayerBadgeAward, error: prayerBadgeAwardError } = await supabase.rpc(
          "award_own_prayer_share_badges",
          {
            p_user_id: userId,
            // 프로필의 기존 과거 기록 보정 기준은 visibility 공유만 셉니다.
            p_include_partner_recipients: false,
          },
        );
        if (prayerBadgeAwardError) throw prayerBadgeAwardError;

        const awardedBadges = new Set(
          Array.isArray(prayerBadgeAward?.awarded_badges)
            ? prayerBadgeAward.awarded_badges.map((key: unknown) => String(key))
            : [],
        );
        recordActivityBadgeAwards(supabase, userId, Array.from(awardedBadges));
        const prayerBadgeUpdates: Record<string, boolean> = {};
        if (awardedBadges.has("badge_prayer_ember")) prayerBadgeUpdates.badge_prayer_ember = true;
        if (awardedBadges.has("badge_prayer_warrior")) prayerBadgeUpdates.badge_prayer_warrior = true;
        if (Object.keys(prayerBadgeUpdates).length > 0) {
          setProfile((current: any) => ({ ...(current ?? baseProfile), ...prayerBadgeUpdates }));
        }
      } catch (error) {
        console.warn("기도 공유 배지 보정 실패:", error);
      }
    }

    try {
      const newRewardBadgeUpdates = await repairNewRewardBadges(supabase, userId, owned);
      if (Object.keys(newRewardBadgeUpdates).length > 0) {
        setProfile((current: any) => ({ ...(current ?? baseProfile), ...newRewardBadgeUpdates }));
      }
    } catch (error) {
      console.warn("새 보상 배지 보정 실패:", error);
    }
  }

  function loadGroupChallengeBadgesForProfile(userId: string) {
    return specialReads.read("group", () => readGroupChallengeBadges(userId), setGroupChallengeBadges);
  }

  async function readGroupChallengeBadges(userId: string): Promise<GroupChallengeProfileBadge[]> {
    const supabase = createClient();
    const primaryResult = await supabase.from("group_challenge_awards")
      .select("id, challenge_id, group_id, badge_name, badge_description, badge_image_path, challenge_title, group_name, awarded_at")
      .eq("user_id", userId)
      .order("awarded_at", { ascending: false });
    let awards: any[] | null = primaryResult.data;
    let error = primaryResult.error;

    if (
      error &&
      /challenge_title|group_name|schema cache|does not exist/i.test(
        error.message ?? "",
      )
    ) {
      const fallback = await supabase.from("group_challenge_awards")
        .select("id, challenge_id, group_id, badge_name, badge_description, badge_image_path, awarded_at")
        .eq("user_id", userId)
        .order("awarded_at", { ascending: false });
      awards = (fallback.data ?? []).map((row: any) => ({
        ...row,
        challenge_title: null,
        group_name: null,
      }));
      error = fallback.error;
    }

    if (error) throw error;

    const awardRows = (awards ?? []) as any[];
    if (awardRows.length === 0) return [];

    const challengeIds = Array.from(new Set(awardRows.map(row => row.challenge_id).filter(Boolean)));
    const groupIds = Array.from(new Set(awardRows.map(row => row.group_id).filter(Boolean)));

    let challengeRows: any[] = [];
    if (challengeIds.length > 0) {
      const { data, error: challengeError } = await supabase.from("group_challenges")
        .select("id,title")
        .in("id", challengeIds);
      if (challengeError) {
        console.warn("그룹 챌린지 제목 조회 실패:", challengeError);
      } else {
        challengeRows = data ?? [];
      }
    }

    let groupRows: any[] = [];
    if (groupIds.length > 0) {
      const { data, error: groupError } = await supabase.from("groups")
        .select("id,name")
        .in("id", groupIds);
      if (groupError) {
        console.warn("그룹 챌린지 그룹명 조회 실패:", groupError);
      } else {
        groupRows = data ?? [];
      }
    }

    const challengeTitleMap = new Map(challengeRows.map(row => [row.id, row.title]));
    const groupNameMap = new Map(groupRows.map(row => [row.id, row.name]));

    return awardRows.map(row => ({
      id: row.id,
      challengeId: row.challenge_id ?? null,
      groupId: row.group_id ?? null,
      title: row.challenge_title || challengeTitleMap.get(row.challenge_id) || row.badge_name || t("group_challenge_card_title", lang),
      groupName: row.group_name || groupNameMap.get(row.group_id) || t("community_unknown", lang),
      badgeName: row.badge_name || "",
      badgeImagePath: row.badge_image_path ?? null,
      awardedAt: row.awarded_at,
    }));
  }

  function loadCompanionChallengeBadgesForProfile(userId: string) {
    return specialReads.read("companion", () => readCompanionChallengeBadges(userId), setCompanionChallengeBadges);
  }

  async function readCompanionChallengeBadges(userId: string): Promise<CompanionChallengeProfileBadge[]> {
    const supabase = createClient();
    const { data: awards, error } = await supabase.from("companion_challenge_awards")
      .select("id, challenge_id, companion_user_id, badge_name, badge_description, badge_image_path, hearts_awarded, awarded_at")
      .eq("user_id", userId)
      .order("awarded_at", { ascending: false });

    if (error) throw error;

    const awardRows = (awards ?? []) as any[];
    if (awardRows.length === 0) return [];

    const challengeIds = Array.from(new Set(awardRows.map(row => row.challenge_id).filter(Boolean)));
    const companionUserIds = Array.from(new Set(awardRows.map(row => row.companion_user_id).filter(Boolean)));

    let challengeRows: any[] = [];
    if (challengeIds.length > 0) {
      const { data, error: challengeError } = await supabase.from("companion_challenges")
        .select("id,title")
        .in("id", challengeIds);
      if (challengeError) {
        console.warn("동역자 챌린지 제목 조회 실패:", challengeError);
      } else {
        challengeRows = data ?? [];
      }
    }

    let companionRows: any[] = [];
    if (companionUserIds.length > 0) {
      try {
        companionRows = await loadProfileCards(supabase, companionUserIds);
      } catch (companionError) {
        console.warn("동역자 챌린지 동역자 이름 조회 실패:", companionError);
      }
    }

    const challengeTitleMap = new Map(challengeRows.map(row => [row.id, row.title]));
    const companionNameMap = new Map(companionRows.map(row => [row.id, row.name]));
    const completedCompanionNamesByChallenge = new Map<string, string[]>();

    await Promise.all(challengeIds.map(async (challengeId) => {
      const { data, error: completedCompanionsError } = await supabase.rpc(
        "get_my_companion_challenge_completion_partners",
        { p_challenge_id: challengeId },
      );
      if (completedCompanionsError) {
        console.warn("동역자 챌린지 함께 완주한 동역자 조회 실패:", completedCompanionsError);
        return;
      }

      const names = Array.from(new Set(
        (Array.isArray(data) ? data : [])
          .map((row: any) => String(row?.partner_name ?? "").trim())
          .filter(Boolean),
      ));
      completedCompanionNamesByChallenge.set(challengeId, names);
    }));

    return awardRows.map(row => {
      const legacyCompanionName = row.companion_user_id
        ? (companionNameMap.get(row.companion_user_id) || t("profile_default_name", lang))
        : "";
      const completedCompanionNames = completedCompanionNamesByChallenge.get(row.challenge_id) ?? [];
      const companionNames = completedCompanionNames.length > 0
        ? completedCompanionNames
        : (legacyCompanionName ? [legacyCompanionName] : []);

      return {
        id: row.id,
        challengeId: row.challenge_id,
        companionUserId: row.companion_user_id ?? null,
        title: getCompanionChallengeDisplayTitle({
          challengeId: row.challenge_id,
          title: challengeTitleMap.get(row.challenge_id),
          badgeName: row.badge_name,
        }, lang),
        companionNames,
        badgeName: row.badge_name || "",
        badgeImagePath: row.badge_image_path ?? null,
        heartsAwarded: Number(row.hearts_awarded ?? 0),
        awardedAt: row.awarded_at,
      };
    });
  }

  function loadPersonalChallengeBadgesForProfile(userId: string) {
    return specialReads.read("personal", () => loadPersonalChallengeBadges(createClient(), userId), awards => {
      if (profileRef.current?.id === userId) setPersonalChallengeBadges(awards);
    });
  }

  async function loadMonthlyBadgeRecords(userId: string, preserveExisting = false) {
    const request = ++monthlyBadgeRequestRef.current;
    setLoadingMonthlyBadges(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.from("qt_records")
        .select("date,completed_at")
        .eq("user_id", userId)
        .eq("is_draft", false)
        .gte("date", "2026-05-01")
        .lte("date", getMonthlyBadgeRecordEndDate());
      if (request !== monthlyBadgeRequestRef.current) return;
      if (error) throw error;
      setMonthlyBadgeRecords((data ?? []) as MonthlyBadgeCompletionRecord[]);
    } catch (error) {
      if (request !== monthlyBadgeRequestRef.current) return;
      console.warn("월별 배지 기록 조회 실패:", error);
      if (!preserveExisting) setMonthlyBadgeRecords(null);
    } finally {
      if (request === monthlyBadgeRequestRef.current) setLoadingMonthlyBadges(false);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    const nextMonth = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 1);
    setMonthRead({ key: monthKey, status: "loading" });
    void (async () => {
      try {
        const { data, error } = await createClient().from("qt_records").select("date")
          .eq("user_id", profileUserId).eq("is_draft", false)
          .gte("date", monthKey).lt("date", toDateKey(nextMonth)).abortSignal(controller.signal);
        if (controller.signal.aborted) return;
        if (error || !data) throw error ?? new Error("Missing calendar response");
        cache.months[monthKey] = data;
        setMonthRead({ key: monthKey, status: "ready" });
      } catch (error) {
        if (controller.signal.aborted) return;
        console.warn("말씀 묵상 월별 기록 조회 실패:", error);
        setMonthRead({ key: monthKey, status: "error" });
      }
    })();
    return () => controller.abort();
  }, [calendarMonth, monthKey, profileUserId, monthAttempt, cache]);

  function changeCalendarMonth(monthOffset: number) {
    setCalendarMonth(month => {
      const target = getMonthStart(new Date(month.getFullYear(), month.getMonth() + monthOffset, 1));
      return target > getMonthStart(new Date()) ? month : target;
    });
  }

  function handleCalendarTouchStart(e: TouchEvent<HTMLDivElement>) {
    const touch = e.touches[0];
    calendarTouchStartRef.current = { x: touch.clientX, y: touch.clientY };
  }

  function handleCalendarTouchEnd(e: TouchEvent<HTMLDivElement>) {
    const start = calendarTouchStartRef.current;
    calendarTouchStartRef.current = null;
    const touch = e.changedTouches[0];
    if (!start || !touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.25) return;
    changeCalendarMonth(dx < 0 ? 1 : -1);
  }

  function handleCalendarWheel(e: WheelEvent<HTMLDivElement>) {
    if (Math.abs(e.deltaX) < 26 || Math.abs(e.deltaX) < Math.abs(e.deltaY)) return;
    const now = Date.now();
    if (now < calendarWheelLockRef.current) return;
    calendarWheelLockRef.current = now + 520;
    changeCalendarMonth(e.deltaX > 0 ? 1 : -1);
  }

  async function saveName() {
    if (!newName.trim()) return;
    setSavingName(true);
    try {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      await saveProfilePreferences(supabase, { name: newName.trim() });
      setProfile((p: any) => ({ ...p, name: newName.trim() }));
      setEditingName(false);
    } catch (error) {
      console.error("profile name save failed", error);
    } finally {
      setSavingName(false);
    }
  }

  async function uploadAvatarFile(file: File) {
    setPhotoError("");
    // 5MB 제한
    if (file.size > MAX_AVATAR_SIZE) {
      setPhotoError(t("profile_photo_size_error", lang));
      return;
    }
    const ext = ALLOWED_AVATAR_TYPES[file.type];
    if (!ext) {
      setPhotoError(t("profile_photo_format_error", lang));
      return;
    }
    setUploadingPhoto(true);
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      setUploadingPhoto(false);
      return;
    }
    const path = `${user.id}/avatar.${ext}`;
    const { error } = await supabase.storage.from("avatars").upload(path, file, { upsert: true, contentType: file.type });
    if (error) {
      setPhotoError(`${t("profile_upload_fail", lang)}: ${error.message}`);
      setUploadingPhoto(false);
      return;
    }
    const { data: { publicUrl } } = supabase.storage.from("avatars").getPublicUrl(path);
    const urlWithTs = `${publicUrl}?t=${Date.now()}`;
    try {
      await enqueueProfileAvatarTask(() => saveProfileAvatarDisplay(supabase, {
        mode: "photo",
        effectiveAvatarUrl: urlWithTs,
        photoUrl: urlWithTs,
        characterSignature: null,
      }));
    } catch (dbError: any) {
      console.error("프로필 사진 DB 저장 실패:", dbError);
      setPhotoError(`${t("profile_save_fail", lang)}: ${dbError?.message ?? "unknown error"}`);
      setUploadingPhoto(false);
      return;
    }
    updateProfileState({
      avatar_url: urlWithTs,
      profile_photo_url: urlWithTs,
      profile_avatar_mode: "photo",
      profile_character_signature: null,
    });
    setUploadingPhoto(false);
  }

  function getMimeTypeFromPhoto(format?: string, blobType?: string) {
    if (blobType && ALLOWED_AVATAR_TYPES[blobType]) return blobType;
    if (format === "jpeg" || format === "jpg") return "image/jpeg";
    if (format === "png") return "image/png";
    if (format === "webp") return "image/webp";
    return "image/jpeg";
  }

  function base64ToAvatarFile(base64: string, mimeType: string, fileName: string) {
    const byteString = window.atob(base64);
    const bytes = new Uint8Array(byteString.length);
    for (let i = 0; i < byteString.length; i += 1) {
      bytes[i] = byteString.charCodeAt(i);
    }
    return new File([bytes], fileName, { type: mimeType });
  }

  function restoreIOSViewportAfterPhotoPicker(scrollY: number) {
    if (!(Capacitor.getPlatform() === "ios" && Capacitor.isNativePlatform())) return;

    const activeElement = document.activeElement;
    if (activeElement instanceof HTMLElement) activeElement.blur();

    // iOS Photo Library가 닫힌 뒤 WebView의 status bar / safe-area 계산이 밀리는 경우가 있어
    // native status bar 설정을 다시 적용하고, 현재 페이지 위치를 여러 프레임에 걸쳐 복구합니다.
    const restore = () => {
      window.dispatchEvent(new Event("roots:native-viewport-refresh"));
      window.dispatchEvent(new Event("resize"));
      document.documentElement.style.setProperty("--roots-viewport-refresh", String(Date.now()));
      window.scrollTo({ top: scrollY, left: 0, behavior: "auto" });
    };

    window.setTimeout(restore, 80);
    window.setTimeout(restore, 260);
    window.setTimeout(restore, 650);
  }

  async function resetProfilePhoto() {
    setPhotoError("");
    setResettingPhoto(true);
    try {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      try {
        await enqueueProfileAvatarTask(() => saveProfileAvatarDisplay(supabase, {
          mode: "photo",
          effectiveAvatarUrl: null,
          photoUrl: null,
          characterSignature: null,
        }));
      } catch (dbError: any) {
        console.error("프로필 사진 기본 이미지 복귀 실패:", dbError);
        setPhotoError(`${t("profile_photo_reset_fail", lang)}: ${dbError?.message ?? "unknown error"}`);
        return;
      }

      updateProfileState({
        avatar_url: null,
        profile_photo_url: null,
        profile_avatar_mode: "photo",
        profile_character_signature: null,
      });
      showToast(t("profile_photo_reset_ok", lang));

      // 이전 프로필 사진은 사용자별 고정 경로에 저장됩니다. 삭제가 실패해도 화면 복귀는 유지합니다.
      const oldAvatarPaths = ["jpg", "png", "webp"].map(ext => `${user.id}/avatar.${ext}`);
      const { error: removeError } = await supabase.storage.from("avatars").remove(oldAvatarPaths);
      if (removeError) {
        console.warn("기존 프로필 사진 파일 정리 실패:", removeError);
      }
    } finally {
      setResettingPhoto(false);
      setShowPhotoMenu(false);
    }
  }

  async function chooseProfilePhoto() {
    setPhotoError("");
    if (Capacitor.getPlatform() === "ios" && Capacitor.isNativePlatform()) {
      const scrollYBeforePicker = window.scrollY;
      try {
        // iOS의 기본 file input은 "Take Photo" 선택지를 함께 표시합니다.
        // App Store 심사에서 해당 카메라 촬영 흐름이 crash를 만들 수 있으므로,
        // iOS 앱에서는 Capacitor Camera plugin으로 Photo Library만 직접 엽니다.
        // Base64 결과를 사용해 webPath fetch 실패나 로컬 파일 URL 접근 이슈를 피합니다.
        const photo = await NativeCamera.getPhoto({
          source: CameraSource.Photos,
          resultType: CameraResultType.Base64,
          quality: 85,
          width: 1024,
          correctOrientation: true,
          allowEditing: false,
        });

        if (!photo.base64String) return;
        const mimeType = getMimeTypeFromPhoto(photo.format);
        const ext = ALLOWED_AVATAR_TYPES[mimeType] ?? "jpg";
        const file = base64ToAvatarFile(photo.base64String, mimeType, `avatar.${ext}`);
        await uploadAvatarFile(file);
      } catch (error: any) {
        const message = String(error?.message ?? error ?? "").toLowerCase();
        if (message.includes("cancel") || message.includes("cancelled") || message.includes("canceled") || message.includes("user cancelled")) return;
        console.error("프로필 사진 선택 실패:", error);
        setPhotoError(t("profile_upload_fail", lang));
      } finally {
        restoreIOSViewportAfterPhotoPicker(scrollYBeforePicker);
      }
      return;
    }

    fileRef.current?.click();
  }

  async function uploadPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.currentTarget.value = "";
    if (!file) return;
    await uploadAvatarFile(file);
  }

  async function logout() {
    try {
      try {
        await detachPushForLogout();
      } catch {
        console.warn("현재 기기 푸시 해제 실패");
      }

      const supabase = createClient();
      await supabase.auth.signOut();
      router.push("/welcome");
    } catch (e) {
      console.error(e);
      router.push("/welcome");
    } finally {
      finishPushLogout();
    }
  }

  async function shareApp() {
    const title = t("profile_invite_title", lang);
    const text = t("profile_invite_text", lang);
    const result = await shareInviteContent({ title, text, url: `${ROOTS_WEB_ORIGIN}/welcome?from=invite` });
    if (result === "copied") {
      showToast(t("profile_invite_copied", lang));
    }
  }

  async function sendFeedback() {
    if (!feedbackText.trim()) return;
    setSendingFeedback(true);
    try {
      const supabase = createClient();
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();
      if (userError) throw userError;

      const { error: feedbackError } = await supabase.from("feedback").insert({
        user_id: user?.id ?? null,
        content: feedbackText.trim(),
      });
      if (feedbackError) throw feedbackError;

      setFeedbackText("");
      setShowFeedbackModal(false);
      setShowFeedbackSuccessPopup(true);
    } catch (e) {
      console.error("feedback submission failed", e);
      showToast(t("profile_feedback_fail", lang));
    } finally {
      setSendingFeedback(false);
    }
  }

  async function sendPasswordResetEmail() {
    if (!userEmail) {
      showToast(t("profile_email_missing", lang));
      return;
    }
    setSendingPasswordReset(true);
    try {
      const supabase = createClient();
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();
      if (userError) throw userError;

      const providers = new Set(
        [
          ...((user?.app_metadata?.providers as string[] | undefined) ?? []),
          user?.app_metadata?.provider as string | undefined,
          ...((user?.identities ?? []).map((identity: any) => identity?.provider as string | undefined)),
        ].filter(Boolean),
      );
      const hasEmailPasswordIdentity = providers.has("email");
      const hasOnlyExternalIdentity = providers.size > 0 && !hasEmailPasswordIdentity;
      if (hasOnlyExternalIdentity) {
        showToast(t("profile_password_google_account", lang));
        return;
      }

      const redirectTo = Capacitor.isNativePlatform()
        ? `roots://auth/callback?next=/reset-password&lang=${encodeURIComponent(lang)}`
        : `${ROOTS_WEB_ORIGIN}/reset-password?lang=${encodeURIComponent(lang)}`;

      const { error: resetError } = await supabase.auth.resetPasswordForEmail(
        userEmail,
        { redirectTo },
      );
      if (resetError) throw resetError;

      showToast(t("profile_password_reset_sent", lang));
    } catch (e) {
      console.error("profile password reset request failed", e);
      showToast(t("profile_password_reset_fail", lang));
    } finally {
      setSendingPasswordReset(false);
    }
  }

  async function deleteAccount() {
    setDeletingAccount(true);
    try {
      const response = await fetch("/api/account/delete", {
        method: "POST",
        credentials: "include",
      });

      if (!response.ok) {
        throw new Error("Account deletion failed");
      }

      const supabase = createClient();
      await supabase.auth.signOut();
      storageClearAfterAccountDeletion(profileUserId || profileRef.current?.id || "");
      router.push("/welcome");
    } catch (e) {
      console.error(e);
      showToast(t("profile_delete_error", lang));
    } finally {
      setDeletingAccount(false);
    }
  }

  async function persistCharacterProfileAvatar(
    avatarType: RootsAvatarType,
    extraProfileUpdates: Record<string, unknown> = {},
    force = false,
  ) {
    const currentProfile = profileRef.current;
    if (!currentProfile?.id) return false;
    if (!force && currentProfile.profile_avatar_mode !== "character") return false;

    const supabase = createClient();
    const itemsBeforeRead = ownedHeartShopItemsRef.current;
    // Never export a fallback [] from a failed page/shop read. Only a successful
    // fresh read may supply the outfit used for a saved profile image.
    const confirmedItems = await loadOwnedHeartShopItems(supabase);
    const latestProfile = profileRef.current;
    if (latestProfile?.id !== currentProfile.id) return false;
    if (!force && (
      latestProfile.profile_avatar_mode !== "character"
      || normalizeRootsAvatarType(latestProfile.avatar_type) !== avatarType
    )) return false;

    const enabledItemIds = confirmedItems.filter(item => item.isEnabled).map(item => item.itemId);
    const signature = getProfileCharacterAvatarSignature(avatarType, enabledItemIds);
    const publishConfirmedItems = () => {
      // A newer purchase/toggle callback must not be replaced by an older read.
      if (ownedHeartShopItemsRef.current === itemsBeforeRead) {
        updateOwnedHeartShopItems(confirmedItems);
      }
    };
    if (!force && latestProfile.profile_character_signature === signature) {
      publishConfirmedItems();
      return false;
    }

    const { avatarUrl } = await uploadProfileCharacterAvatar(
      supabase,
      currentProfile.id,
      avatarType,
      enabledItemIds,
    );
    if (profileRef.current?.id !== currentProfile.id) return false;
    const updates = {
      ...extraProfileUpdates,
      avatar_url: avatarUrl,
      profile_photo_url: null,
      profile_avatar_mode: "character",
      profile_character_signature: signature,
    };
    await saveProfileAvatarDisplay(supabase, {
      mode: "character",
      effectiveAvatarUrl: avatarUrl,
      photoUrl: null,
      characterSignature: signature,
      avatarType: extraProfileUpdates.avatar_type === "rootsman" || extraProfileUpdates.avatar_type === "rootswoman"
        ? extraProfileUpdates.avatar_type
        : null,
    });
    if (profileRef.current?.id !== currentProfile.id) return false;
    updateProfileState(updates);
    publishConfirmedItems();
    return true;
  }

  async function activateCharacterProfileAvatar() {
    if (!profile?.id || profileAvatarActionPendingRef.current || savingProfileAvatar
      || uploadingPhoto || resettingPhoto || savingAvatarChoice) return;
    const text = getProfileAvatarText(lang);
    profileAvatarActionPendingRef.current = true;
    setSavingProfileAvatar(true);
    setPhotoError("");
    try {
      const saved = await enqueueProfileAvatarTask(() => persistCharacterProfileAvatar(
        normalizeRootsAvatarType(profileRef.current?.avatar_type),
        {},
        true,
      ));
      if (saved) showToast(text.characterSaved);
    } catch (error) {
      console.error("캐릭터 프로필 지정 실패:", error);
      setPhotoError(text.saveFailed);
      showToast(text.saveFailed);
    } finally {
      profileAvatarActionPendingRef.current = false;
      setSavingProfileAvatar(false);
    }
  }

  async function saveAvatarChoice(avatarType: RootsAvatarType) {
    if (!profile?.id || savingAvatarChoice) return;
    setSavingAvatarChoice(true);
    try {
      if (profile.profile_avatar_mode === "character") {
        await enqueueProfileAvatarTask(() => persistCharacterProfileAvatar(
          avatarType,
          { avatar_type: avatarType, avatar_choice_seen: true },
          true,
        ));
      } else {
        const supabase = createClient();
        const updates = { avatar_type: avatarType, avatar_choice_seen: true };
        await saveProfilePreferences(supabase, {
          avatarType,
          avatarChoiceSeen: true,
        });
        updateProfileState(updates);
      }
      setShowAvatarChoiceModal(false);
      showToast(PROFILE_LOCAL_TEXT[lang].characterUpdated);
    } catch (error) {
      console.error("캐릭터 선택 저장 실패:", error);
      showToast(PROFILE_LOCAL_TEXT[lang].characterSaveFailed);
    } finally {
      setSavingAvatarChoice(false);
    }
  }

  function renderCalendar() {
    const now = new Date();
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const firstDow = new Date(year, month, 1).getDay();
    const doneDates = new Set(qtRecords?.map(r => r.date));
    const cells = [];
    for (let i = 0; i < firstDow; i++) cells.push(<div key={`e${i}`} />);
    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${year}-${String(month+1).padStart(2,"0")}-${String(d).padStart(2,"0")}`;
      const done = doneDates.has(dateStr);
      const isToday = isSameCalendarMonth(calendarMonth, now) && d === now.getDate();
      cells.push(
        <div key={d} className="profile-calendar-day" style={{ aspectRatio: "1", display: "flex", alignItems: "center", justifyContent: "center", borderRadius: "50%", background: done ? "var(--sage)" : isToday ? "var(--bg3)" : "transparent", border: isToday && !done ? "1px solid var(--sage)" : "none" }}>
          <span style={{ fontSize: 10, fontWeight: done ? 700 : 400, color: done ? "var(--bg)" : isToday ? "var(--sage)" : "var(--text3)" }}>{d}</span>
        </div>
      );
    }
    return cells;
  }

  const calendarMonthLabel = calendarMonth.toLocaleDateString(PROFILE_MONTH_LOCALE[lang], { year: "numeric", month: "long" });
  const qtCompletedDayCount = qtRecords ? new Set(qtRecords.map(record => record.date)).size : null;
  const isViewingCurrentMonth = isSameCalendarMonth(calendarMonth, new Date());
  const monthlyBadgeText = getMonthlyBadgeText(lang);
  const monthlyBadgeNow = new Date();
  // Retired Today's Word awards stay visible to their existing owners only.
  const visibleFaithBadges = FAITH_BADGES.filter(b => b.key !== "badge_word_fruit" || profile?.badge_word_fruit === true);
  const sortedFaithBadges = [...visibleFaithBadges].sort((a, b) => {
    const aEarned = profile?.[a.key] ? 1 : 0;
    const bEarned = profile?.[b.key] ? 1 : 0;
    return bEarned - aEarned;
  });
  const previewFaithBadges = sortedFaithBadges.slice(0, 3);
  const earnedFaithBadgeCount = visibleFaithBadges.filter(b => profile?.[b.key]).length;
  const earnedSpiritFruitCount = SPIRIT_FRUIT_BADGES.filter(b => profile?.[b.key]).length;
  const companionChallengeText = getCompanionChallengeText(lang);
  const personalChallengeText = getPersonalChallengeText(lang);
  const personalChallengeTitle = (badge: PersonalChallengeReward) =>
    getPersonalCampaignText(lang, badge.challengeId)?.title ?? badge.challengeTitle;
  const personalChallengeBadgeName = (badge: PersonalChallengeReward) =>
    getPersonalCampaignText(lang, badge.challengeId)?.badgeName ?? badge.badgeName;
  const specialBadges: SpecialProfileBadge[] = [
    ...groupChallengeBadges.map((badge): SpecialProfileBadge => ({
      kind: "group",
      id: `group_${badge.id}`,
      title: badge.title,
      subtitle: badge.groupName,
      badgeName: badge.badgeName,
      badgeImagePath: badge.badgeImagePath,
      badge,
      awardedAt: badge.awardedAt,
    })),
    ...companionChallengeBadges.map((badge): SpecialProfileBadge => ({
      kind: "companion",
      id: `companion_${badge.id}`,
      title: badge.title,
      subtitle: "",
      badgeName: badge.badgeName,
      badgeImagePath: badge.badgeImagePath,
      badge,
      awardedAt: badge.awardedAt,
    })),
    ...personalChallengeBadges.map((badge): SpecialProfileBadge => ({
      kind: "personal",
      id: `personal_${badge.awardId}`,
      title: personalChallengeTitle(badge),
      subtitle: "",
      badgeName: personalChallengeBadgeName(badge),
      badgeImagePath: badge.badgeImagePath,
      badge,
      awardedAt: badge.awardedAt,
    })),
  ];
  if (adventBadgeAwardedAt) {
    const badgeName = getAdventBadgeName(lang);
    specialBadges.push({
      kind: "advent",
      id: "advent_2026",
      title: badgeName,
      subtitle: "",
      badgeName,
      badgeImagePath: ADVENT_BADGE_IMAGE,
      awardedAt: adventBadgeAwardedAt,
    });
  }
  specialBadges.sort((a, b) => Date.parse(b.awardedAt || "") - Date.parse(a.awardedAt || ""));

  function selectSpecialBadge(item: SpecialProfileBadge) {
    switch (item.kind) {
      case "group":
        setSelectedGroupChallengeBadge(item.badge);
        break;
      case "personal":
        setSelectedPersonalChallengeBadge(item.badge);
        break;
      case "companion":
        setSelectedCompanionChallengeBadge(item.badge);
        break;
      case "advent":
        setSelectedBadge({
          img: item.badgeImagePath,
          title: item.badgeName,
          desc: new Date(item.awardedAt).toLocaleDateString(PROFILE_MONTH_LOCALE[lang], { year: "numeric", month: "long", day: "numeric" }),
          earned: true,
        });
    }
  }
  const previewSpecialBadges = specialBadges.slice(0, 3);
  const shouldShowSpecialBadgeGalleryButton = specialBadges.length > 0;
  const currentAvatarType = normalizeRootsAvatarType(profile?.avatar_type);
  const heartShopText = getHeartShopText(lang);
  const profileCharacterText = getProfileCharacterText(lang);
  const profileAvatarText = getProfileAvatarText(lang);
  const enabledProfileCharacterItemIds = ownedHeartShopItems
    .filter(item => item.isEnabled)
    .map(item => item.itemId);
  const profileCharacterLayers = getProfileCharacterLayersForItemIds(
    enabledProfileCharacterItemIds,
    currentAvatarType,
  );
  const currentProfileCharacterSignature = getProfileCharacterAvatarSignature(
    currentAvatarType,
    enabledProfileCharacterItemIds,
  );
  const isCharacterProfileAvatar = profile?.profile_avatar_mode === "character";
  const canResetProfilePhoto = isCharacterProfileAvatar || Boolean(profile?.profile_photo_url ?? profile?.avatar_url);

  useEffect(() => {
    if (!profile?.id || !isCharacterProfileAvatar || !ownedHeartShopItemsReady) return;
    if (profile.profile_character_signature === currentProfileCharacterSignature) return;

    let cancelled = false;
    setPhotoError(current => (
      current === profileAvatarText.autoUpdateFailed || current === profileAvatarText.saveFailed
        ? "" : current
    ));
    void enqueueProfileAvatarTask(() => cancelled
      ? Promise.resolve(false)
      : persistCharacterProfileAvatar(currentAvatarType)
    ).then(() => {
      if (cancelled) return;
      setPhotoError(current => (
        current === profileAvatarText.autoUpdateFailed || current === profileAvatarText.saveFailed
          ? "" : current
      ));
    }).catch(error => {
      if (cancelled) return;
      console.warn("캐릭터 프로필 자동 갱신 실패:", error);
      setPhotoError(profileAvatarText.autoUpdateFailed);
    });
    return () => { cancelled = true; };
  }, [
    profile?.id,
    profile?.profile_avatar_mode,
    profile?.profile_character_signature,
    ownedHeartShopItemsReady,
    currentAvatarType,
    currentProfileCharacterSignature,
    profileAvatarText.autoUpdateFailed,
    profileAvatarText.saveFailed,
  ]);

  function openFaithBadgeDetail(b: FaithBadge) {
    const earned = profile?.[b.key] ?? false;
    setSelectedBadge({
      img: earned ? b.img : LOCKED_FAITH_BADGE_IMG,
      title: t(b.titleKey, lang),
      desc: t(b.descKey, lang),
      earned,
      lockedPlaceholder: !earned,
    });
  }

  function openSpiritFruitBadgeDetail(b: SpiritFruitBadge, index: number) {
    const earned = profile?.[b.key] ?? false;
    const fruitName = t(b.descKey, lang);
    const targetDay = (index + 1) * 100;
    const lockedDesc = PROFILE_LOCAL_TEXT[lang].spiritFruitLocked
      .replace("{days}", String(targetDay))
      .replace("{fruit}", fruitName);

    setSelectedBadge({
      img: earned ? getSpiritFruitBadgeImg(b.name) : LOCKED_SPIRIT_FRUIT_BADGE_IMG,
      title: fruitName,
      desc: earned ? t("garden_badge_100days", lang, { n: targetDay, fruit: fruitName }) : lockedDesc,
      earned,
      lockedPlaceholder: !earned,
    });
  }


  const currentRewardMapCycle = getCurrentRewardMapCycle(Number(profile?.total_days ?? 0));
  const currentPeaceArkStageNumber = currentRewardMapCycle.kind === "peaceArk"
    ? getRewardMapStage(currentRewardMapCycle).stageNumber
    : null;

  // Direct links need their original focus, scroll and dialog timing.
  const directEntry = showHeartShop || showGroupChallengeBadgeGallery
    || (typeof window !== "undefined" && !!(window.location.hash || window.location.search));
  const previewPending = desktop ? qtRecords === undefined && loadingQtCalendar : loadingMonthlyBadges;
  const profileLoaded = !loading && !profileReadFailed && !!profile;
  const preparingDetails = useTabReveal(profileLoaded,
    !directEntry && (previewPending || (loveHeartBalance === null && !walletFailed)
      || (!ownedHeartShopItemsReady && !wardrobeReadFailed) || (!!profile?.avatar_url && !avatarSettled)));
  const monthlyFailed = !loadingMonthlyBadges && monthlyBadgeRecords === null;
  const preparingProfile = profileLoaded && !previewsShown && !directEntry;
  useEffect(() => {
    if (!profileLoaded || previewsShown) return;
    if (directEntry) { setPreviewsShown(true); return; }
    if (preparingDetails || !specialReads.ready || loadingMonthlyBadges || !monthlyBadgeRecords || !profilePage.current) return;
    return waitForBadgeImages(profilePage.current, () => setPreviewsShown(true));
  }, [profileLoaded, previewsShown, directEntry, preparingDetails, specialReads.ready, loadingMonthlyBadges,
    monthlyBadgeRecords, monthlyBadgeReadMonth, waitSince]);

  function retryPreviews() {
    const delayed = (!monthlyFailed && !specialReads.failed) || performance.now() - waitSince >= PROFILE_RETRY_MS;
    setWaitSince(performance.now());
    // Never call loadProfileSupplementalData or repairProfileBadges on a preview retry.
    specialReads.retry(delayed);
    if (monthlyFailed || (delayed && loadingMonthlyBadges)) void loadMonthlyBadgeRecords(profileUserId, true);
    if (delayed) {
      profilePage.current?.querySelectorAll<HTMLImageElement>("img[data-profile-badge-preview]").forEach(image => {
        if (!image.complete) image.src = image.src;
      });
    }
  }
  function retryProfile() {
    setWaitSince(performance.now());
    setProfileAttempt(value => value + 1);
  }
  if (loading) return <ProfileWait key={waitSince} lang={lang} since={waitSince} onRetry={retryProfile} />;
  if (profileReadFailed) return (
    <div className="page roots-desktop-page">
      {cache.header && <div className="card">
        <h1>{cache.header.name ?? t("profile_default_name", lang)}</h1>
        <p>{t("profile_streak", lang, { n: cache.header.streakDays })}</p>
      </div>}
      <ProfileLoadNotice lang={lang} onRetry={retryProfile} />
      <BottomNav />
    </div>
  );

  const photoMenuBusy = uploadingPhoto || resettingPhoto || savingProfileAvatar;
  const photoMenuActions = showPhotoMenu && (
    <>
      <button
        onClick={async () => {
          setShowPhotoMenu(false);
          await chooseProfilePhoto();
        }}
        disabled={photoMenuBusy}
        style={{ width: "100%", padding: "14px 14px", borderRadius: 14, background: "var(--profile-sage-notice-surface)", border: "1px solid var(--profile-sage-notice-border)", color: "var(--profile-sage-notice-text)", fontSize: 14, fontWeight: 800, cursor: "pointer", marginBottom: 8, display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}
      >
        {uploadingPhoto ? <Loader2 size={14} className="spin" /> : <Camera size={15} />}
        {t("profile_photo_select", lang)}
      </button>
      <button
        onClick={resetProfilePhoto}
        disabled={photoMenuBusy || !canResetProfilePhoto}
        style={{ width: "100%", padding: "14px 14px", borderRadius: 14, background: "var(--bg3)", border: "1px solid var(--border)", color: canResetProfilePhoto ? "var(--text)" : "var(--text3)", fontSize: 14, fontWeight: 700, cursor: canResetProfilePhoto ? "pointer" : "not-allowed", opacity: canResetProfilePhoto ? 1 : 0.56, marginBottom: 8, display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}
      >
        {resettingPhoto ? <Loader2 size={14} className="spin" /> : null}
        {t("profile_photo_reset", lang)}
      </button>
      <button
        onClick={() => setShowPhotoMenu(false)}
        disabled={desktop && photoMenuBusy}
        style={{ width: "100%", padding: "12px 14px", borderRadius: 14, background: "transparent", border: "none", color: "var(--text3)", fontSize: 13, fontWeight: 700, cursor: "pointer" }}
      >
        {t("profile_photo_cancel", lang)}
      </button>
    </>
  );

  const feedbackFields = showFeedbackModal && (
    <>
      <textarea
        value={feedbackText}
        aria-label={desktop ? t("profile_feedback_title", lang) : undefined}
        readOnly={desktop && sendingFeedback}
        onChange={e => setFeedbackText(e.target.value)}
        placeholder={t("profile_feedback_placeholder", lang)}
        rows={desktop ? 6 : 4}
        style={{ width: "100%", padding: "12px", background: "var(--bg3)", border: "1px solid var(--border)", borderRadius: 12, color: "var(--text)", fontSize: 13, resize: "none", outline: desktop ? undefined : "none", boxSizing: "border-box" }}
      />
      <button onClick={sendFeedback} disabled={!feedbackText.trim() || sendingFeedback} style={{ width: "100%", padding: "12px", background: "var(--sage-action)", color: "var(--on-sage-action)", border: "none", borderRadius: 12, fontSize: 14, fontWeight: 700, cursor: "pointer", marginTop: 10 }}>
        {sendingFeedback ? t("profile_feedback_sending", lang) : t("profile_feedback_send", lang)}
      </button>
    </>
  );

  return (
    <>
    {preparingProfile && <ProfileWait key={waitSince} lang={lang} since={waitSince}
      failed={specialReads.failed || monthlyFailed} onRetry={retryPreviews} onOpen={() => setPreviewsShown(true)} />}
    <div ref={profilePage} className={`page roots-profile-phase2b2 roots-desktop-profile roots-desktop-page${preparingProfile ? " " + preparingTabClass : ""}`} style={{ paddingBottom: 80 }}>
      {toast && (
        <div style={{ position: "fixed", top: "calc(18px + var(--safe-area-top))", left: "50%", transform: "translateX(-50%)", zIndex: 300, background: "var(--profile-modal-surface)", color: "var(--text)", border: "1px solid var(--border)", borderRadius: 999, padding: "10px 16px", fontSize: 13, fontWeight: 700, boxShadow: "var(--shadow-toast)", whiteSpace: "nowrap", maxWidth: "calc(100vw - 32px)", overflow: "hidden", textOverflow: "ellipsis" }}>
          {toast}
        </div>
      )}

      <AvatarChoiceModal
        show={showAvatarChoiceModal}
        mode="change"
        selectedAvatar={currentAvatarType}
        saving={savingAvatarChoice}
        onSelect={(avatarType) => void saveAvatarChoice(avatarType)}
        onClose={() => { if (!savingAvatarChoice) setShowAvatarChoiceModal(false); }}
      />

      <HeartShopModal
        key={`${profileUserId}:${currentAvatarType}`}
        show={showHeartShop}
        giftItemKey={giftItemKey}
        lang={lang}
        heartBalance={loveHeartBalance}
        avatarType={currentAvatarType}
        totalDays={Number(profile?.total_days ?? 0)}
        peaceArkStageNumber={currentPeaceArkStageNumber}
        onHeartBalanceChange={balance => {
          walletRevision.current++;
          cache.balance = balance;
          setLoveHeartBalance(balance);
          setWalletFailed(false);
        }}
        onOwnedItemsChange={updateOwnedHeartShopItems}
        onClose={() => { setShowHeartShop(false); setGiftItemKey(null); }}
      />

      <ProfileCharacterViewer
        show={showProfileCharacterViewer}
        avatarType={currentAvatarType}
        title={getRootsAvatarChoiceText("profileTitle", lang)}
        alt={getRootsAvatarLabel(currentAvatarType, lang)}
        closeLabel={profileCharacterText.closeFullViewLabel}
        layers={profileCharacterLayers}
        onClose={() => setShowProfileCharacterViewer(false)}
      />

      {showMonthlyBadgeGallery && (
        <div
          onClick={() => setShowMonthlyBadgeGallery(false)}
          style={{ position: "fixed", inset: 0, zIndex: 250, background: "var(--overlay-modal)", backdropFilter: "blur(8px)", display: "flex", alignItems: "center", justifyContent: "center", padding: "20px" }}
        >
          <div
            onClick={event => event.stopPropagation()}
            style={{ width: "100%", maxWidth: 390, maxHeight: "calc(100vh - 64px)", overflowY: "auto", background: "var(--profile-modal-surface)", border: "1px solid var(--border)", borderRadius: 26, padding: "22px 16px 18px", boxShadow: "var(--shadow-modal)", position: "relative" }}
          >
            <button
              onClick={() => setShowMonthlyBadgeGallery(false)}
              aria-label={t("close", lang)}
              style={{ position: "absolute", top: 12, right: 12, width: 32, height: 32, borderRadius: "50%", background: "var(--bg3)", border: "1px solid var(--border)", color: "var(--text3)", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", fontSize: 18, lineHeight: 1 }}
            >
              ×
            </button>
            <div style={{ paddingRight: 36, marginBottom: 16 }}>
              <h3 style={{ fontSize: 20, fontWeight: 900, color: "var(--text)", marginBottom: 6 }}>{monthlyBadgeText.galleryTitle}</h3>
              <p style={{ fontSize: 12, color: "var(--profile-muted-text)", lineHeight: 1.55 }}>{monthlyBadgeText.gallerySubtitle}</p>
            </div>

            <MonthlyBadgeYears variant="gallery" lang={lang} now={monthlyBadgeNow}
              records={monthlyBadgeRecords} loading={loadingMonthlyBadges} />
          </div>
        </div>
      )}

      {showBadgeGallery && (
        <div
          onClick={() => setShowBadgeGallery(false)}
          style={{ position: "fixed", inset: 0, zIndex: 250, background: "var(--overlay-modal)", backdropFilter: "blur(8px)", display: "flex", alignItems: "center", justifyContent: "center", padding: "20px" }}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{ width: "100%", maxWidth: 390, maxHeight: "calc(100vh - 64px)", overflowY: "auto", background: "var(--profile-modal-surface)", border: "1px solid var(--border)", borderRadius: 26, padding: "22px 16px 18px", boxShadow: "var(--shadow-modal)", position: "relative" }}
          >
            <button
              onClick={() => setShowBadgeGallery(false)}
              aria-label={t("close", lang)}
              style={{ position: "absolute", top: 12, right: 12, width: 32, height: 32, borderRadius: "50%", background: "var(--bg3)", border: "1px solid var(--border)", color: "var(--text3)", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", fontSize: 18, lineHeight: 1 }}
            >
              ×
            </button>
            <div style={{ paddingRight: 36, marginBottom: 16 }}>
              <h3 style={{ fontSize: 20, fontWeight: 900, color: "var(--text)", marginBottom: 0 }}>{t("profile_badge_gallery_title", lang)}</h3>
            </div>

            <div className="sec-label" style={{ marginBottom: 10 }}>
              {t("profile_faith_fruits", lang)}
              <span style={{ marginLeft: 8, fontSize: 11, color: "var(--sage-dark)", fontWeight: 600 }}>{earnedFaithBadgeCount} / {visibleFaithBadges.length}</span>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12, marginBottom: 20 }}>
              {sortedFaithBadges.map(b => {
                const earned = profile?.[b.key] ?? false;
                return (
                  <button
                    key={b.key}
                    onClick={() => openFaithBadgeDetail(b)}
                    style={{ display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", background: "transparent", border: "none", padding: 0, cursor: "pointer", WebkitTapHighlightColor: "transparent" }}
                  >
                    <div style={{ width: 72, height: 72, marginBottom: 5, transition: "transform 160ms ease, opacity 160ms ease" }}>
                      <img src={earned ? b.img : LOCKED_FAITH_BADGE_IMG} alt={t(b.titleKey, lang)} style={{ width: "100%", height: "100%", objectFit: "contain", transform: earned && b.key === "badge_rootsman" ? "scale(1.15)" : "none", opacity: earned ? 1 : LOCKED_BADGE_IMAGE_OPACITY }} />
                    </div>
                    <div style={{ fontSize: 10, fontWeight: 800, color: earned ? "var(--profile-gold-text)" : "var(--text)", lineHeight: 1.25 }}>{t(b.titleKey, lang)}</div>
                    <div style={{ fontSize: 9, color: "var(--text2)", marginTop: 2, lineHeight: 1.25 }}>{t(b.descKey, lang)}</div>
                  </button>
                );
              })}
            </div>

          </div>
        </div>
      )}

      {showGroupChallengeBadgeGallery && (
        <div
          onClick={() => setShowGroupChallengeBadgeGallery(false)}
          style={{ position: "fixed", inset: 0, zIndex: 250, background: "var(--overlay-modal)", backdropFilter: "blur(8px)", display: "flex", alignItems: "center", justifyContent: "center", padding: "20px" }}
        >
          <div
            ref={specialBadgeGalleryRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="profile-special-badges-title"
            onClick={e => e.stopPropagation()}
            onKeyDown={event => {
              if (event.key === "Escape") {
                event.preventDefault();
                setShowGroupChallengeBadgeGallery(false);
              } else if (event.key === "Tab") {
                const buttons = event.currentTarget.querySelectorAll<HTMLButtonElement>("button");
                const first = buttons[0];
                const last = buttons[buttons.length - 1];
                if (event.shiftKey && document.activeElement === first) {
                  event.preventDefault();
                  last?.focus();
                } else if (!event.shiftKey && document.activeElement === last) {
                  event.preventDefault();
                  first?.focus();
                }
              }
            }}
            style={{ width: "100%", maxWidth: 390, maxHeight: "calc(100vh - 64px)", overflowY: "auto", background: "var(--profile-modal-surface)", border: "1px solid var(--border)", borderRadius: 26, padding: "22px 16px 18px", boxShadow: "var(--shadow-modal)", position: "relative" }}
          >
            <button
              onClick={() => setShowGroupChallengeBadgeGallery(false)}
              aria-label={t("close", lang)}
              style={{ position: "absolute", top: 12, right: 12, width: 32, height: 32, borderRadius: "50%", background: "var(--bg3)", border: "1px solid var(--border)", color: "var(--text3)", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", fontSize: 18, lineHeight: 1 }}
            >
              ×
            </button>
            <div style={{ paddingRight: 36, marginBottom: 16 }}>
              <h3 id="profile-special-badges-title" style={{ fontSize: 20, fontWeight: 900, color: "var(--text)", marginBottom: 4 }}>{t("profile_special_badges", lang)}</h3>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 14 }}>
              {specialBadges.map(item => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setShowGroupChallengeBadgeGallery(false);
                    selectSpecialBadge(item);
                  }}
                  style={{ display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", minWidth: 0, background: "transparent", border: "none", padding: 0, cursor: "pointer", WebkitTapHighlightColor: "transparent" }}
                >
                  <div style={{ width: 72, height: 72, marginBottom: 6, display: "flex", alignItems: "center", justifyContent: "center" }}>
                    <img
                      src={getSpecialProfileBadgeImg(item)}
                      alt={item.badgeName || item.title}
                      onError={(event) => {
                        const fallback = item.kind === "personal" || item.kind === "advent" ? LOCKED_FAITH_BADGE_IMG : "/badge_roots_together.webp";
                        if (event.currentTarget.src.endsWith(fallback)) return;
                        event.currentTarget.src = fallback;
                      }}
                      style={{ width: "100%", height: "100%", objectFit: "contain" }}
                    />
                  </div>
                  <div style={{ width: "100%", fontSize: 10, fontWeight: 850, color: "var(--text)", lineHeight: 1.25, overflow: "hidden", textOverflow: "ellipsis", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" }}>
                    {item.title}
                  </div>
                  {item.subtitle && (
                    <div style={{ width: "100%", fontSize: 9, color: "var(--text2)", marginTop: 3, lineHeight: 1.25, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {item.subtitle}
                    </div>
                  )}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {selectedBadge && (
        <div
          onClick={() => setSelectedBadge(null)}
          style={{ position: "fixed", inset: 0, zIndex: 260, background: "var(--overlay-modal)", backdropFilter: "blur(8px)", display: "flex", alignItems: "center", justifyContent: "center", padding: "0 20px" }}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{ width: "100%", maxWidth: 340, background: "var(--profile-modal-surface)", border: "1px solid var(--border)", borderRadius: 26, padding: "24px 20px 20px", textAlign: "center", boxShadow: "var(--shadow-modal)", position: "relative" }}
          >
            <button
              onClick={() => setSelectedBadge(null)}
              aria-label={t("close", lang)}
              style={{ position: "absolute", top: 12, right: 12, width: 32, height: 32, borderRadius: "50%", background: "var(--bg3)", border: "1px solid var(--border)", color: "var(--text3)", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", fontSize: 18, lineHeight: 1 }}
            >
              ×
            </button>
            <div style={{ margin: "0 auto 10px", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <img
                src={selectedBadge.img}
                alt={selectedBadge.title}
                style={{ width: "168px", height: "168px", objectFit: "contain", imageRendering: selectedBadge.lockedPlaceholder ? "pixelated" : "auto", opacity: selectedBadge.earned ? 1 : selectedBadge.lockedPlaceholder ? LOCKED_BADGE_IMAGE_OPACITY : 0.42, filter: selectedBadge.earned || selectedBadge.lockedPlaceholder ? "none" : "grayscale(0.2)", transform: selectedBadge.lockedPlaceholder && selectedBadge.img === LOCKED_SPIRIT_FRUIT_BADGE_IMG ? `scale(${LOCKED_SPIRIT_FRUIT_IMAGE_SCALE})` : "none" }}
              />
            </div>
            <h3 style={{ fontSize: 18, fontWeight: 800, color: "var(--text)", marginBottom: 6 }}>{selectedBadge.title}</h3>
            <p style={{ fontSize: 13, color: "var(--text2)", lineHeight: 1.6, marginBottom: 12 }}>{selectedBadge.desc}</p>
            <div style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", borderRadius: 999, padding: "7px 12px", background: selectedBadge.earned ? "var(--profile-gold-surface)" : "var(--profile-card-muted-surface)", border: selectedBadge.earned ? "1px solid var(--profile-gold-border)" : "1px solid var(--border)", color: selectedBadge.earned ? "var(--profile-gold-text)" : "var(--profile-muted-text)", fontSize: 11, fontWeight: 800 }}>
              {selectedBadge.earned ? t("profile_badge_earned", lang) : PROFILE_LOCAL_TEXT[lang].badgeNotEarned}
            </div>
          </div>
        </div>
      )}

      {selectedGroupChallengeBadge && (
        <div
          onClick={() => setSelectedGroupChallengeBadge(null)}
          style={{ position: "fixed", inset: 0, zIndex: 260, background: "var(--overlay-modal)", backdropFilter: "blur(8px)", display: "flex", alignItems: "center", justifyContent: "center", padding: "0 20px" }}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{ width: "100%", maxWidth: 340, background: "var(--profile-modal-surface)", border: "1px solid var(--border)", borderRadius: 26, padding: "24px 20px 20px", textAlign: "center", boxShadow: "var(--shadow-modal)", position: "relative" }}
          >
            <button
              onClick={() => setSelectedGroupChallengeBadge(null)}
              aria-label={t("close", lang)}
              style={{ position: "absolute", top: 12, right: 12, width: 32, height: 32, borderRadius: "50%", background: "var(--bg3)", border: "1px solid var(--border)", color: "var(--text3)", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", fontSize: 18, lineHeight: 1 }}
            >
              ×
            </button>
            <div style={{ width: 132, height: 132, margin: "0 auto 12px", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <img
                src={getGroupChallengeBadgeImg(selectedGroupChallengeBadge.badgeImagePath)}
                alt={selectedGroupChallengeBadge.badgeName || selectedGroupChallengeBadge.title}
                onError={(event) => {
                  const fallback = "/badge_roots_together.webp";
                  if (event.currentTarget.src.endsWith(fallback)) return;
                  event.currentTarget.src = fallback;
                }}
                style={{ width: "100%", height: "100%", objectFit: "contain" }}
              />
            </div>
            <h3 style={{ fontSize: 18, fontWeight: 900, color: "var(--text)", marginBottom: 12 }}>
              {selectedGroupChallengeBadge.badgeName || t("profile_group_challenge_badge_detail_title", lang)}
            </h3>
            <div style={{ display: "grid", gap: 8, textAlign: "left", marginBottom: 16 }}>
              <div style={{ padding: "10px 12px", borderRadius: 14, background: "var(--profile-card-muted-surface)", border: "1px solid var(--border)" }}>
                <div style={{ fontSize: 10, fontWeight: 850, color: "var(--profile-muted-text)", marginBottom: 3 }}>{t("profile_group_challenge_badge_detail_challenge", lang)}</div>
                <div style={{ fontSize: 13, fontWeight: 800, color: "var(--text)", lineHeight: 1.35 }}>{selectedGroupChallengeBadge.title}</div>
              </div>
              <div style={{ padding: "10px 12px", borderRadius: 14, background: "var(--profile-card-muted-surface)", border: "1px solid var(--border)" }}>
                <div style={{ fontSize: 10, fontWeight: 850, color: "var(--profile-muted-text)", marginBottom: 3 }}>{t("profile_group_challenge_badge_detail_group", lang)}</div>
                <div style={{ fontSize: 13, fontWeight: 800, color: "var(--text)", lineHeight: 1.35 }}>{selectedGroupChallengeBadge.groupName}</div>
              </div>
            </div>
            <button onClick={() => setSelectedGroupChallengeBadge(null)} className="btn-sage" style={{ width: "100%" }}>
              {t("group_challenge_close", lang)}
            </button>
          </div>
        </div>
      )}

      {selectedPersonalChallengeBadge && (
        <div
          onClick={() => setSelectedPersonalChallengeBadge(null)}
          style={{ position: "fixed", inset: 0, zIndex: 260, background: "var(--overlay-modal)", backdropFilter: "blur(8px)", display: "flex", alignItems: "center", justifyContent: "center", padding: "20px" }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="personal-profile-badge-title"
            onClick={e => e.stopPropagation()}
            style={{ width: "100%", maxWidth: 340, maxHeight: "calc(100vh - 64px)", overflowY: "auto", background: "var(--profile-modal-surface)", border: "1px solid var(--border)", borderRadius: 26, padding: "24px 20px 20px", textAlign: "center", boxShadow: "var(--shadow-modal)", position: "relative" }}
          >
            <button
              onClick={() => setSelectedPersonalChallengeBadge(null)}
              aria-label={personalChallengeText.close}
              style={{ position: "absolute", top: 8, right: 8, width: 44, height: 44, borderRadius: "50%", background: "transparent", border: "none", color: "var(--text3)", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", fontSize: 22, lineHeight: 1 }}
            >
              ×
            </button>
            <div style={{ width: 132, height: 132, margin: "0 auto 12px", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <img
                src={selectedPersonalChallengeBadge.badgeImagePath || LOCKED_FAITH_BADGE_IMG}
                alt={personalChallengeBadgeName(selectedPersonalChallengeBadge)}
                onError={event => {
                  if (!event.currentTarget.src.endsWith(LOCKED_FAITH_BADGE_IMG)) event.currentTarget.src = LOCKED_FAITH_BADGE_IMG;
                }}
                style={{ width: "100%", height: "100%", objectFit: "contain" }}
              />
            </div>
            <h3 id="personal-profile-badge-title" style={{ fontSize: 18, fontWeight: 900, color: "var(--text)", marginBottom: 8 }}>
              {personalChallengeBadgeName(selectedPersonalChallengeBadge)}
            </h3>
            <p style={{ fontSize: 13, color: "var(--text2)", lineHeight: 1.5, margin: "0 0 16px" }}>
              {personalChallengeTitle(selectedPersonalChallengeBadge)}
            </p>
            <div style={{ padding: "12px", borderRadius: 14, background: "var(--profile-gold-surface)", border: "1px solid var(--profile-gold-border)", color: "var(--profile-gold-text)", fontSize: 14, fontWeight: 850, marginBottom: 18 }}>
              💛 +{selectedPersonalChallengeBadge.rewardHearts} {personalChallengeText.heartsLabel}
            </div>
            <button onClick={() => setSelectedPersonalChallengeBadge(null)} className="btn-sage" style={{ width: "100%" }}>
              {personalChallengeText.confirm}
            </button>
          </div>
        </div>
      )}

      {selectedCompanionChallengeBadge && (
        <div
          onClick={() => setSelectedCompanionChallengeBadge(null)}
          style={{ position: "fixed", inset: 0, zIndex: 260, background: "var(--overlay-modal)", backdropFilter: "blur(8px)", display: "flex", alignItems: "center", justifyContent: "center", padding: "0 20px" }}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{ width: "100%", maxWidth: 340, background: "var(--profile-modal-surface)", border: "1px solid var(--border)", borderRadius: 26, padding: "24px 20px 20px", textAlign: "center", boxShadow: "var(--shadow-modal)", position: "relative" }}
          >
            <button
              onClick={() => setSelectedCompanionChallengeBadge(null)}
              aria-label={t("close", lang)}
              style={{ position: "absolute", top: 12, right: 12, width: 32, height: 32, borderRadius: "50%", background: "var(--bg3)", border: "1px solid var(--border)", color: "var(--text3)", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", fontSize: 18, lineHeight: 1 }}
            >
              ×
            </button>
            <div style={{ width: 132, height: 132, margin: "0 auto 12px", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <img
                src={getCompanionChallengeBadgeImg(selectedCompanionChallengeBadge.badgeImagePath)}
                alt={selectedCompanionChallengeBadge.badgeName || selectedCompanionChallengeBadge.title}
                style={{ width: "100%", height: "100%", objectFit: "contain" }}
              />
            </div>
            <h3 style={{ fontSize: 18, fontWeight: 900, color: "var(--text)", marginBottom: 12 }}>
              {getCompanionChallengeDisplayTitle(
                {
                  challengeId: selectedCompanionChallengeBadge.challengeId,
                  title: selectedCompanionChallengeBadge.title,
                  badgeName: selectedCompanionChallengeBadge.badgeName,
                },
                lang,
              )}
            </h3>
            <div style={{ display: "grid", gap: 8, textAlign: "left", marginBottom: 16 }}>
              <div style={{ padding: "10px 12px", borderRadius: 14, background: "var(--profile-card-muted-surface)", border: "1px solid var(--border)" }}>
                <div style={{ fontSize: 10, fontWeight: 850, color: "var(--profile-muted-text)", marginBottom: 3 }}>{companionChallengeText.sectionTitle}</div>
                <div style={{ fontSize: 13, fontWeight: 800, color: "var(--text)", lineHeight: 1.35 }}>{selectedCompanionChallengeBadge.title}</div>
              </div>
              <div style={{ padding: "10px 12px", borderRadius: 14, background: "var(--profile-card-muted-surface)", border: "1px solid var(--border)" }}>
                <div style={{ fontSize: 10, fontWeight: 850, color: "var(--profile-muted-text)", marginBottom: 3 }}>{PROFILE_LOCAL_TEXT[lang].completedCompanions}</div>
                <div style={{ fontSize: 13, fontWeight: 800, color: "var(--text)", lineHeight: 1.5, whiteSpace: "normal", overflowWrap: "anywhere" }}>
                  {selectedCompanionChallengeBadge.companionNames.length > 0
                    ? selectedCompanionChallengeBadge.companionNames.join(" · ")
                    : t("profile_default_name", lang)}
                </div>
              </div>
              <div style={{ padding: "10px 12px", borderRadius: 14, background: "var(--profile-gold-surface)", border: "1px solid var(--profile-gold-border)" }}>
                <div style={{ fontSize: 10, fontWeight: 850, color: "var(--profile-muted-text)", marginBottom: 3 }}>{companionChallengeText.heartsLabel}</div>
                <div style={{ fontSize: 13, fontWeight: 900, color: "var(--profile-gold-text)", lineHeight: 1.35 }}>💛 +{selectedCompanionChallengeBadge.heartsAwarded}</div>
              </div>
            </div>
            <button onClick={() => setSelectedCompanionChallengeBadge(null)} className="btn-sage" style={{ width: "100%" }}>
              {t("group_challenge_close", lang)}
            </button>
          </div>
        </div>
      )}

      <div className="profile-identity" style={{ background: "var(--bg)", padding: "var(--roots-page-top-padding) 20px 20px", position: "relative", display: desktop ? "flex" : "block", alignItems: "center" }}>
        <button
          className="roots-native-profile-settings-button"
          onClick={() => { setShowSettingsModal(true); setShowDeleteConfirm(false); }}
          aria-label={t("profile_account_settings", lang)}
          style={{ position: "absolute", top: 72, right: 20, width: 36, height: 36, borderRadius: "50%", background: "var(--bg2)", border: "1px solid var(--border)", display: "flex", alignItems: "center", justifyContent: "center", color: "var(--text3)", cursor: "pointer" }}
        >
          <Settings size={17} />
        </button>
        <div style={{ display: "flex", alignItems: "center", gap: 14, minWidth: 0, flex: 1 }}>
          {/* 프로필 사진 */}
          <div style={{ position: "relative", flexShrink: 0 }}>
            <div style={{ width: 68, height: 68, borderRadius: "50%", background: "var(--sage-light)", border: "2px solid var(--sage)", overflow: "hidden", display: "flex", alignItems: "center", justifyContent: "center" }}>
              {profile?.avatar_url ? (
                <img src={profile.avatar_url} alt={t("nav_profile", lang)} decoding="async"
                  onLoad={() => setAvatarSettled(true)} onError={() => setAvatarSettled(true)}
                  style={{ width: "100%", height: "100%", objectFit: "cover" }} />
              ) : (
                <img src="/roots-logo-transparent-96.png" alt="Roots" width={42} height={42} style={{ objectFit: "contain", imageRendering: "pixelated" }} />
              )}
            </div>
            <button
              type="button"
              onClick={() => setShowPhotoMenu(true)}
              disabled={uploadingPhoto || resettingPhoto || savingProfileAvatar}
              aria-label={t("profile_photo_menu_title", lang)}
              style={{ position: "absolute", bottom: -11, right: -11, width: 44, height: 44, padding: 0, border: "none", background: "transparent", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}
            >
              <span aria-hidden="true" style={{ width: 22, height: 22, borderRadius: "50%", background: "var(--sage)", border: "2px solid var(--bg)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                {uploadingPhoto || resettingPhoto || savingProfileAvatar ? <Loader2 size={9} style={{ color: "white" }} className="spin" /> : <Camera size={9} style={{ color: "white" }} />}
              </span>
            </button>
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" onChange={uploadPhoto} style={{ display: "none" }} />
          </div>

          {/* 이름 — overflow 방지 */}
          <div style={{ flex: 1, minWidth: 0 }}>
            {editingName ? (
              <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                <input
                  type="text"
                  value={newName}
                  onChange={e => setNewName(e.target.value.slice(0, 20))}
                  maxLength={20}
                  style={{ flex: 1, minWidth: 0, background: "var(--bg2)", border: "1px solid var(--sage)", borderRadius: 10, padding: "7px 10px", color: "var(--text)", fontSize: 15, outline: "none" }}
                  autoFocus
                  onKeyDown={e => e.key === "Enter" && saveName()}
                />
                <button onClick={saveName} disabled={savingName} style={{ width: 30, height: 30, flexShrink: 0, borderRadius: "50%", background: "var(--sage)", border: "none", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}>
                  {savingName ? <Loader2 size={12} style={{ color: "white" }} className="spin" /> : <Check size={12} style={{ color: "white" }} />}
                </button>
                <button onClick={() => { setEditingName(false); setNewName(profile?.name ?? ""); }} style={{ width: 30, height: 30, flexShrink: 0, borderRadius: "50%", background: "var(--bg3)", border: "1px solid var(--border)", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}>
                  <X size={12} style={{ color: "var(--text3)" }} />
                </button>
              </div>
            ) : (
              <h1 style={{ fontSize: 20, fontWeight: 700, color: "var(--text)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {profile?.name ?? t("profile_default_name", lang)}
              </h1>
            )}
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 3, flexWrap: "wrap" }}>
              <span style={{ fontSize: profileTextSize(11), color: "var(--profile-muted-text)" }}>{t("profile_streak", lang, { n: profile?.streak_days ?? 0 })}</span>
              <span aria-label={PROFILE_LOCAL_TEXT[lang].loveHearts} style={{ display: "inline-flex", alignItems: "center", borderRadius: 999, padding: "3px 8px", background: "var(--profile-gold-surface)", border: "1px solid var(--profile-gold-border)", color: "var(--profile-gold-text)", fontSize: profileTextSize(11), fontWeight: 850, lineHeight: 1 }}>
                💛 {loveHeartBalance === null ? "—" : `+${loveHeartBalance}`}
              </span>
            </div>
            {walletFailed && <ProfileLoadNotice lang={lang} onRetry={() => setWalletAttempt(value => value + 1)} />}
            {photoError && (
              <div style={{ marginTop: 4 }}>
                <p role="status" style={{ fontSize: profileTextSize(11), color: "var(--profile-danger-text)", margin: 0 }}>{photoError}</p>
                {isCharacterProfileAvatar
                  && (photoError === profileAvatarText.autoUpdateFailed || photoError === profileAvatarText.saveFailed) && (
                  <button
                    type="button"
                    onClick={() => void activateCharacterProfileAvatar()}
                    disabled={!ownedHeartShopItemsReady || savingProfileAvatar || uploadingPhoto || resettingPhoto || savingAvatarChoice}
                    style={{ marginTop: 4, padding: "6px 0", border: "none", background: "transparent", color: "var(--profile-sage-notice-text)", fontSize: profileTextSize(11), fontWeight: 800, textDecoration: "underline", cursor: "pointer" }}
                  >
                    {savingProfileAvatar ? profileAvatarText.savingLabel : profileAvatarText.retryButton}
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
        {profile?.id === profileUserId && (
          <ProfileYearVerse2027
            cache={cache}
            lang={lang}
            localDate={monthlyBadgeLocalDate}
            blocked={showHeartShop || showGroupChallengeBadgeGallery || showBadgeGallery || showMonthlyBadgeGallery
              || showPhotoMenu || showSettingsModal || showNotificationSettingsModal || showAvatarChoiceModal
              || showFeedbackModal || showFeedbackSuccessPopup || showProfileCharacterViewer || !!selectedBadge
              || !!selectedGroupChallengeBadge || !!selectedPersonalChallengeBadge || !!selectedCompanionChallengeBadge}
          />
        )}
      </div>

      {/* 월별 배지 */}
      {monthlyFailed ? <ProfileLoadNotice lang={lang} onRetry={retryPreviews} /> :
      <MonthlyBadgeYears variant="preview" lang={lang} now={monthlyBadgeNow}
        records={monthlyBadgeRecords} loading={loadingMonthlyBadges} textSize={profileTextSize}
        onViewAll={() => setShowMonthlyBadgeGallery(true)} />}

      {/* 내 캐릭터 */}
      <div className="profile-panel profile-character" style={{ padding: "14px 16px 0" }}>
        <div className="sec-label">{getRootsAvatarChoiceText("profileTitle", lang)}</div>
        <div className="card" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", columnGap: 12, rowGap: 9, alignItems: "center", padding: "13px 14px 16px", minHeight: 150 }}>
          <p style={{ gridColumn: "1 / -1", margin: 0, color: "var(--profile-muted-text)", fontSize: profileTextSize(10.5), fontWeight: 650, lineHeight: 1.45, textAlign: "center" }}>
            {PROFILE_HEART_GUIDE_TEXT[lang]}
          </p>
          <div style={{ minWidth: 0, display: "flex", alignItems: "center", justifyContent: "center", overflow: "visible" }}>
            <button
              type="button"
              onClick={() => setShowProfileCharacterViewer(true)}
              aria-label={profileCharacterText.openFullViewLabel}
              style={{
                width: "100%",
                maxWidth: "var(--profile-preview-width, 118px)",
                padding: 0,
                border: "none",
                background: "transparent",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
              }}
            >
              <ProfileCharacterPreview
                avatarType={currentAvatarType}
                alt={getRootsAvatarLabel(currentAvatarType, lang)}
                layers={profileCharacterLayers}
              />
            </button>
          </div>
          <div style={{ minWidth: 0, display: "flex", flexDirection: "column", alignItems: "stretch", justifyContent: "center", gap: 9 }}>
            <button type="button" onClick={() => setShowAvatarChoiceModal(true)} style={{ width: "100%", border: "none", borderRadius: 999, background: "var(--sage-action)", color: "var(--on-sage-action)", padding: "10px 12px", fontSize: profileTextSize(12.5), fontWeight: 900, cursor: "pointer", lineHeight: 1.25 }}>
              {getRootsAvatarChoiceText("change", lang)}
            </button>
            <button type="button" onClick={() => setShowHeartShop(true)} style={{ width: "100%", border: "1px solid var(--profile-gold-button-border)", borderRadius: 999, background: "var(--profile-gold-button-surface)", color: "var(--profile-gold-button-text)", padding: "10px 12px", fontSize: profileTextSize(12.5), fontWeight: 900, cursor: "pointer", lineHeight: 1.25 }}>
              {heartShopText.openButton}
            </button>
            <button
              type="button"
              aria-pressed={isCharacterProfileAvatar}
              onClick={() => void activateCharacterProfileAvatar()}
              title={isCharacterProfileAvatar ? profileAvatarText.characterActiveLabel : undefined}
              disabled={!ownedHeartShopItemsReady || savingProfileAvatar || uploadingPhoto || resettingPhoto || savingAvatarChoice}
              style={{
                width: "100%",
                border: isCharacterProfileAvatar ? "1px solid var(--border)" : "1px solid var(--profile-sage-notice-border)",
                borderRadius: 999,
                background: isCharacterProfileAvatar ? "var(--profile-card-muted-surface)" : "var(--profile-sage-notice-surface)",
                color: "var(--profile-sage-notice-text)",
                padding: "10px 12px",
                fontSize: profileTextSize(12),
                fontWeight: 900,
                cursor: !ownedHeartShopItemsReady || savingProfileAvatar || uploadingPhoto || resettingPhoto || savingAvatarChoice ? "default" : "pointer",
                lineHeight: 1.25,
                wordBreak: "keep-all",
                opacity: !ownedHeartShopItemsReady || savingProfileAvatar || uploadingPhoto || resettingPhoto || savingAvatarChoice ? 0.65 : 1,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
              }}
            >
              {savingProfileAvatar && <Loader2 size={12} className="spin" />}
              {savingProfileAvatar
                ? profileAvatarText.savingLabel
                : isCharacterProfileAvatar
                  ? profileAvatarText.refreshCharacterButton
                  : profileAvatarText.useCharacterButton}
            </button>
          </div>
        </div>
      </div>

      {/* 신앙의 결실 배지 */}
      <div className="profile-panel" style={{ padding: "14px 16px 0" }}>
        <div className="sec-label" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <span>
            {t("profile_faith_fruits", lang)}
            <span style={{ marginLeft: 8, fontSize: profileTextSize(11), color: "var(--sage-dark)", fontWeight: 600 }}>{earnedFaithBadgeCount} / {visibleFaithBadges.length}</span>
          </span>
          <button
            type="button"
            onClick={() => setShowBadgeGallery(true)}
            style={{ border: "none", background: "transparent", color: "var(--sage-dark)", fontSize: profileTextSize(11), fontWeight: 800, cursor: "pointer", padding: 0 }}
          >
            {t("profile_badges_view_all", lang)}
          </button>
        </div>
        <div className="card" style={{ padding: "16px 14px" }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12 }}>
            {previewFaithBadges.map(b => {
              const earned = profile?.[b.key] ?? false;
              return (
                <button
                  key={b.key}
                  onClick={() => openFaithBadgeDetail(b)}
                  style={{ display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", background: "transparent", border: "none", padding: 0, cursor: "pointer", WebkitTapHighlightColor: "transparent" }}
                >
                  <div style={{ width: 72, height: 72, marginBottom: 5, transition: "transform 160ms ease, opacity 160ms ease" }}>
                    <img src={earned ? b.img : LOCKED_FAITH_BADGE_IMG} alt={t(b.titleKey, lang)} loading="lazy" decoding="async" style={{ width: "100%", height: "100%", objectFit: "contain", transform: earned && b.key === "badge_rootsman" ? "scale(1.15)" : "none", opacity: earned ? 1 : LOCKED_BADGE_IMAGE_OPACITY }} />
                  </div>
                  <div style={{ fontSize: profileTextSize(10), fontWeight: 800, color: earned ? "var(--profile-gold-text)" : "var(--text)", lineHeight: 1.25 }}>{t(b.titleKey, lang)}</div>
                  <div style={{ fontSize: profileTextSize(9), color: "var(--text2)", marginTop: 2, lineHeight: 1.25 }}>{t(b.descKey, lang)}</div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {specialReads.failed && <ProfileLoadNotice lang={lang} onRetry={retryPreviews} />}
      {specialBadges.length > 0 && (
        <div className="profile-panel" id="special-badges" style={{ padding: "14px 16px 0", scrollMarginTop: 18 }}>
          <div className="sec-label" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <span>{t("profile_special_badges", lang)}</span>
            {shouldShowSpecialBadgeGalleryButton && (
              <button
                type="button"
                onClick={() => setShowGroupChallengeBadgeGallery(true)}
                style={{ border: "none", background: "transparent", color: "var(--sage-dark)", fontSize: profileTextSize(11), fontWeight: 800, cursor: "pointer", padding: 0 }}
              >
                {t("profile_badges_view_all", lang)}
              </button>
            )}
          </div>
          <div className="card" style={{ padding: "18px 14px" }}>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 92px))", gap: 14, justifyContent: "start" }}>
              {previewSpecialBadges.map(item => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectSpecialBadge(item)}
                  style={{ display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", minWidth: 0, background: "transparent", border: "none", padding: 0, cursor: "pointer", WebkitTapHighlightColor: "transparent" }}
                >
                  <div style={{ width: 78, height: 78, marginBottom: 7, display: "flex", alignItems: "center", justifyContent: "center" }}>
                    <img
                      src={getSpecialProfileBadgeImg(item)}
                      alt={item.badgeName || item.title}
                      data-profile-badge-preview=""
                      loading="eager"
                      decoding="async"
                      onError={(event) => {
                        const fallback = item.kind === "personal" || item.kind === "advent" ? LOCKED_FAITH_BADGE_IMG : "/badge_roots_together.webp";
                        if (event.currentTarget.src.endsWith(fallback)) return;
                        event.currentTarget.src = fallback;
                      }}
                      style={{ width: "100%", height: "100%", objectFit: "contain" }}
                    />
                  </div>
                  <div style={{ width: "100%", fontSize: profileTextSize(10), fontWeight: 850, color: "var(--text)", lineHeight: 1.25, overflow: "hidden", textOverflow: "ellipsis", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" }}>
                    {item.title}
                  </div>
                  {item.subtitle && (
                    <div style={{ width: "100%", fontSize: profileTextSize(9), color: "var(--text2)", marginTop: 3, lineHeight: 1.25, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {item.subtitle}
                    </div>
                  )}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 성령의 열매 배지 */}
      <div className="profile-panel" style={{ padding: "14px 16px 0" }}>
        <div className="sec-label">
          {t("profile_spirit_fruits", lang)}
          <span style={{ marginLeft: 8, fontSize: profileTextSize(11), color: "var(--sage-dark)", fontWeight: 600 }}>{earnedSpiritFruitCount} / {SPIRIT_FRUIT_BADGES.length}</span>
        </div>
        <div className="card" style={{ padding: "16px 12px", position: "relative" }}>
          <button
            onClick={() => { const el = document.getElementById("spirit-fruit-scroll"); if (el) el.scrollBy({ left: -200, behavior: "smooth" }); }}
            aria-label={PROFILE_LOCAL_TEXT[lang].previousBadges}
            style={{ position: "absolute", left: 4, top: "50%", transform: "translateY(-50%)", zIndex: 2, background: "var(--bg2)", border: "1px solid var(--border)", borderRadius: "50%", width: 28, height: 28, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", color: "var(--text3)", fontSize: 14, boxShadow: "0 1px 4px rgba(0,0,0,0.15)" }}
          >‹</button>
          <button
            onClick={() => { const el = document.getElementById("spirit-fruit-scroll"); if (el) el.scrollBy({ left: 200, behavior: "smooth" }); }}
            aria-label={PROFILE_LOCAL_TEXT[lang].nextBadges}
            style={{ position: "absolute", right: 4, top: "50%", transform: "translateY(-50%)", zIndex: 2, background: "var(--bg2)", border: "1px solid var(--border)", borderRadius: "50%", width: 28, height: 28, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", color: "var(--text3)", fontSize: 14, boxShadow: "0 1px 4px rgba(0,0,0,0.15)" }}
          >›</button>
          <div id="spirit-fruit-scroll" style={{ display: "flex", overflowX: "auto", gap: 16, paddingBottom: 4, scrollbarWidth: "none", paddingLeft: 20, paddingRight: 20 }}>
            {SPIRIT_FRUIT_BADGES.map((b, index) => {
              const earned = profile?.[b.key] ?? false;
              const fruitName = t(b.descKey, lang);
              return (
                <button
                  key={b.name}
                  onClick={() => openSpiritFruitBadgeDetail(b, index)}
                  aria-label={fruitName}
                  style={{ display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", flexShrink: 0, width: 76, background: "transparent", border: "none", padding: 0, cursor: "pointer", WebkitTapHighlightColor: "transparent" }}
                >
                  <div style={{ width: 68, height: 68, marginBottom: 6, transition: "transform 160ms ease, opacity 160ms ease" }}>
                    <img src={earned ? getSpiritFruitBadgeImg(b.name) : LOCKED_SPIRIT_FRUIT_BADGE_IMG} alt={fruitName} loading="lazy" decoding="async" style={{ width: "100%", height: "100%", objectFit: "contain", imageRendering: earned ? "auto" : "pixelated", opacity: earned ? 1 : LOCKED_BADGE_IMAGE_OPACITY, transform: earned ? "none" : `scale(${LOCKED_SPIRIT_FRUIT_IMAGE_SCALE})` }} />
                  </div>
                  <div style={{ fontSize: profileTextSize(10), fontWeight: 700, color: earned ? "var(--profile-gold-text)" : "var(--text)", lineHeight: 1.3 }}>{b.name}</div>
                  <div style={{ fontSize: profileTextSize(9), color: "var(--text2)", marginTop: 2 }}>{fruitName}</div>
                  {earned && <div style={{ fontSize: profileTextSize(8), color: "var(--profile-gold-text)", marginTop: 2 }}>{t("profile_badge_earned", lang)}</div>}
                </button>
              );
            })}
          </div>
          {earnedSpiritFruitCount === 0 && (
            <p style={{ fontSize: profileTextSize(12), color: "var(--profile-muted-text)", textAlign: "center", marginTop: 14 }}>
              {t("profile_spirit_fruit_first_hint", lang)}
            </p>
          )}
        </div>
      </div>

      {/* 말씀 묵상 현황 달력 */}
      <div className="profile-panel profile-calendar" style={{ padding: "14px 16px 0" }}>
        <div className="sec-label" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 12 }}>
          <button
            type="button"
            onClick={() => changeCalendarMonth(-1)}
            aria-label={t("profile_calendar_previous_month", lang)}
            style={{ width: 32, height: 32, flexShrink: 0, borderRadius: "50%", background: "var(--bg2)", border: "1px solid var(--border)", color: "var(--text3)", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", fontSize: 18, lineHeight: 1 }}
          >‹</button>
          <div style={{ flex: 1, minWidth: 0, textAlign: "center" }}>
            <span style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {t("profile_qt_month_label", lang, { month: calendarMonthLabel })}
            </span>
            <span style={{ display: "block", marginTop: 3, fontSize: profileTextSize(11), color: "var(--sage-dark)", fontWeight: 600, letterSpacing: 0, textTransform: "none" }}>
              {qtCompletedDayCount === null ? "—" : `${qtCompletedDayCount}${t("profile_qt_days_suffix", lang)}`}
            </span>
          </div>
          <button
            type="button"
            onClick={() => changeCalendarMonth(1)}
            disabled={isViewingCurrentMonth}
            aria-label={t("profile_calendar_next_month", lang)}
            style={{ width: 32, height: 32, flexShrink: 0, borderRadius: "50%", background: "var(--bg2)", border: "1px solid var(--border)", color: "var(--text3)", display: "flex", alignItems: "center", justifyContent: "center", cursor: isViewingCurrentMonth ? "not-allowed" : "pointer", opacity: isViewingCurrentMonth ? 0.35 : 1, fontSize: 18, lineHeight: 1 }}
          >›</button>
        </div>
        <div
          className="card"
          style={{ position: "relative", touchAction: "pan-y" }}
          aria-busy={loadingQtCalendar}
          onTouchStart={handleCalendarTouchStart}
          onTouchEnd={handleCalendarTouchEnd}
          onWheel={handleCalendarWheel}
        >
          {loadingQtCalendar && (
            <div style={{ position: "absolute", top: 12, right: 12, display: "flex", alignItems: "center", justifyContent: "center" }}>
              <Loader2 size={13} style={{ color: "var(--sage)" }} className="spin" />
            </div>
          )}
          {monthReadFailed && <ProfileLoadNotice lang={lang} message="qt_error_load" onRetry={() => setMonthAttempt(value => value + 1)} />}
          {qtRecords && <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 4, marginBottom: 6 }}>
            {PROFILE_WEEKDAY_KEYS.map(key => {
              const d = t(key, lang);
              return (
              <div key={key} style={{ textAlign: "center", fontSize: profileTextSize(9), fontWeight: 600, color: "var(--text3)" }}>{d}</div>
              );
            })}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 4 }}>
            {renderCalendar()}
          </div>
          </>}
        </div>
      </div>

      <footer className="profile-account-links">
        {/* 로그아웃 */}
        <div style={{ padding: "4px 16px 0" }}>
          <button onClick={logout} style={{ width: "100%", display: "flex", alignItems: "center", justifyContent: "center", gap: 8, padding: "12px", borderRadius: 14, background: "none", border: "1px solid var(--border)", cursor: "pointer" }}>
            <span style={{ fontSize: profileTextSize(13), color: "var(--text3)", fontWeight: 600 }}>{t("profile_logout", lang)}</span>
          </button>
        </div>

        {/* 친구 초대 */}
        <div style={{ padding: "14px 16px 0" }}>
          <button onClick={shareApp} style={{ width: "100%", display: "flex", alignItems: "center", justifyContent: "center", gap: 8, padding: "14px", borderRadius: 16, background: "var(--sage-light)", border: "1px solid rgba(122,157,122,0.3)", cursor: "pointer" }}>
            <Share2 size={16} style={{ color: "var(--sage-dark)" }} />
            <span style={{ fontSize: profileTextSize(14), fontWeight: 700, color: "var(--sage-dark)" }}>{t("profile_invite", lang)}</span>
          </button>
        </div>

        {/* 피드백 버튼 */}
        <div style={{ padding: "10px 16px 0" }}>
          <button onClick={() => setShowFeedbackModal(true)} style={{ width: "100%", display: "flex", alignItems: "center", justifyContent: "center", gap: 8, padding: "13px", borderRadius: 16, background: "var(--bg2)", border: "1px solid var(--border)", cursor: "pointer" }}>
            <span style={{ fontSize: profileTextSize(13), fontWeight: 600, color: "var(--text2)" }}>{t("profile_feedback", lang)}</span>
          </button>
        </div>

        {/* 법적/지원 링크 */}
        <div id="profile-legal-links" style={{ padding: "16px 18px 4px", display: "flex", justifyContent: "center", alignItems: "center", gap: "6px 0", flexWrap: "wrap" }}>
          {[
            { href: "/impressum", label: t("profile_impressum", lang) },
            { href: "/privacy", label: t("profile_privacy", lang) },
            { href: "/terms", label: t("profile_terms", lang) },
            { href: "/support", label: t("profile_support", lang) },
            { href: "/account-deletion", label: t("profile_account_deletion", lang) },
          ].map((link, index) => (
            <span key={link.href} style={{ display: "inline-flex", alignItems: "center", whiteSpace: "nowrap" }}>
              <button
                type="button"
                id={`profile-document-${link.href.slice(1)}`}
                onClick={(event) => openFooterDocument(link.href, event.currentTarget)}
                style={{ padding: "6px 0", background: "transparent", border: "none", fontSize: profileTextSize(11), lineHeight: 1.4, color: "var(--text3)", textDecoration: "none", cursor: "pointer" }}
              >
                {link.label}
              </button>
              {index < 4 && <span aria-hidden="true" style={{ margin: "0 10px", fontSize: 11, color: "var(--border)", userSelect: "none" }}>|</span>}
            </span>
          ))}
        </div>
      </footer>

      <div className="profile-nav-spacer" style={{ height: 80 }} />
      {!preparingProfile && <BottomNav />}


      {/* 프로필 사진 관리 메뉴 */}
      {showPhotoMenu && (desktop ? (
        <HomeHubDialog open title={t("profile_photo_menu_title", lang)} closeLabel={t("close", lang)}
          onClose={() => setShowPhotoMenu(false)} busy={photoMenuBusy}
          boundarySelector=".roots-desktop-profile" dialogClassName="profile-desktop-photo-dialog">
          {photoMenuActions}
        </HomeHubDialog>
      ) : (
        <div onClick={() => setShowPhotoMenu(false)} style={{ position: "fixed", inset: 0, zIndex: 150, background: "var(--overlay-modal)", backdropFilter: "blur(8px)", display: "flex", alignItems: "flex-end", justifyContent: "center", padding: "0 16px 92px" }}>
          <div onClick={e => e.stopPropagation()} style={{ width: "100%", maxWidth: 390, background: "var(--profile-modal-surface)", border: "1px solid var(--border)", borderRadius: 24, padding: "18px 16px 14px", boxShadow: "var(--shadow-sheet)" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
              <h3 style={{ fontSize: 16, fontWeight: 800, color: "var(--text)" }}>{t("profile_photo_menu_title", lang)}</h3>
              <button onClick={() => setShowPhotoMenu(false)} style={{ width: 32, height: 32, borderRadius: "50%", background: "var(--bg3)", border: "1px solid var(--border)", color: "var(--text3)", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}>
                <X size={15} />
              </button>
            </div>
            {photoMenuActions}
          </div>
        </div>
      ))}

      {/* 계정 설정 모달 */}
      {showSettingsModal && (
        <div onClick={() => setShowSettingsModal(false)} style={{ position: "fixed", inset: 0, zIndex: 110, background: "var(--overlay-modal)", backdropFilter: "blur(8px)", display: "flex", alignItems: "center", justifyContent: "center", padding: "0 18px" }}>
          <div onClick={e => e.stopPropagation()} style={{ background: "var(--profile-modal-surface)", borderRadius: 24, border: "1px solid var(--border)", padding: "22px 18px 18px", width: "100%", maxWidth: 390, maxHeight: "calc(100dvh - 32px - env(safe-area-inset-top) - env(safe-area-inset-bottom))", overflowY: "auto", boxSizing: "border-box", boxShadow: "var(--shadow-modal)" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
              <div>
                <h3 style={{ fontSize: 17, fontWeight: 800, color: "var(--text)", marginBottom: 4 }}>{t("profile_account_settings", lang)}</h3>
                <p style={{ fontSize: 11, color: "var(--profile-muted-text)" }}>{userEmail}</p>
              </div>
              <button onClick={() => setShowSettingsModal(false)} style={{ width: 32, height: 32, borderRadius: "50%", background: "var(--bg3)", border: "1px solid var(--border)", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", color: "var(--text3)" }}>
                <X size={15} />
              </button>
            </div>

            <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 12 }}>
              <input
                type="text"
                value={newName}
                onChange={e => setNewName(e.target.value.slice(0, 20))}
                maxLength={20}
                placeholder={t("profile_name_placeholder", lang)}
                style={{ flex: 1, minWidth: 0, background: "var(--bg3)", border: "1px solid var(--border)", borderRadius: 12, padding: "11px 12px", color: "var(--text)", fontSize: 13, outline: "none" }}
              />
              <button
                onClick={async () => { await saveName(); setShowSettingsModal(false); }}
                disabled={savingName || !newName.trim()}
                style={{ padding: "11px 13px", background: "var(--sage-action)", border: "none", borderRadius: 12, color: "var(--on-sage-action)", fontSize: 13, fontWeight: 800, cursor: "pointer", opacity: !newName.trim() ? 0.55 : 1 }}
              >
                {savingName ? <Loader2 size={13} className="spin" /> : t("profile_save", lang)}
              </button>
            </div>

            <ProfileAppearanceSettings lang={lang} />

            <button
              onClick={() => setShowNotificationSettingsModal(true)}
              style={{ width: "100%", padding: "13px 14px", background: "var(--profile-card-muted-surface)", border: "1px solid var(--border)", borderRadius: 14, color: "var(--text)", display: "flex", alignItems: "center", justifyContent: "space-between", cursor: "pointer", marginBottom: 10, textAlign: "left" }}
            >
              <div style={{ display: "flex", gap: 10, alignItems: "center", minWidth: 0 }}>
                <span style={{ width: 30, height: 30, borderRadius: 12, background: "var(--sage-light)", color: "var(--sage-dark)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                  <Bell size={15} />
                </span>
                <div style={{ minWidth: 0 }}>
                  <p style={{ fontSize: 13, fontWeight: 800, margin: 0 }}>{t("notifications_title", lang)}</p>
                </div>
              </div>
              <span style={{ fontSize: 18, color: "var(--text3)" }}>›</span>
            </button>

            <button
              onClick={() => { setShowSettingsModal(false); router.push("/community/safety"); }}
              style={{ width: "100%", padding: "13px 14px", background: "var(--profile-card-muted-surface)", border: "1px solid var(--border)", borderRadius: 14, color: "var(--text)", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, cursor: "pointer", marginBottom: 10, textAlign: "left" }}
            >
              <span style={{ display: "flex", gap: 10, alignItems: "center", minWidth: 0 }}>
                <span style={{ width: 30, height: 30, borderRadius: 12, background: "var(--sage-light)", color: "var(--sage-dark)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                  <ShieldCheck size={15} aria-hidden="true" />
                </span>
                <span style={{ fontSize: 13, fontWeight: 800, overflowWrap: "anywhere" }}>{getQtCommentSafetyText(lang).title}</span>
              </span>
              <span style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                {unreadCommentNotices > 0 && <span style={{ minWidth: 20, padding: "2px 6px", borderRadius: 10, background: "var(--profile-danger-surface)", color: "var(--profile-danger-text)", fontSize: 11, fontWeight: 700, textAlign: "center" }}>{unreadCommentNotices}</span>}
                <span aria-hidden="true" style={{ fontSize: 18, color: "var(--text3)" }}>›</span>
              </span>
            </button>

            <button
              onClick={() => { setShowSettingsModal(false); router.push("/companions"); }}
              style={{ width: "100%", padding: "13px 14px", background: "var(--profile-card-muted-surface)", border: "1px solid var(--border)", borderRadius: 14, color: "var(--text)", display: "flex", alignItems: "center", justifyContent: "space-between", cursor: "pointer", marginBottom: 10, textAlign: "left" }}
            >
              <div style={{ display: "flex", gap: 10, alignItems: "center", minWidth: 0 }}>
                <span style={{ width: 30, height: 30, borderRadius: 12, background: "var(--sage-light)", color: "var(--sage-dark)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                  <Users size={15} />
                </span>
                <div style={{ minWidth: 0 }}>
                  <p style={{ fontSize: 13, fontWeight: 800, margin: 0 }}>{t("companions_title", lang)}</p>
                </div>
              </div>
              <span style={{ fontSize: 18, color: "var(--text3)" }}>›</span>
            </button>

            <button
              onClick={sendPasswordResetEmail}
              disabled={sendingPasswordReset}
              style={{ width: "100%", padding: "13px 14px", background: "var(--profile-card-muted-surface)", border: "1px solid var(--border)", borderRadius: 14, color: "var(--text)", display: "flex", alignItems: "center", justifyContent: "space-between", cursor: "pointer", marginBottom: 10, textAlign: "left" }}
            >
              <div>
                <p style={{ fontSize: 13, fontWeight: 700, marginBottom: 3 }}>{t("profile_change_password", lang)}</p>
                <p style={{ fontSize: 11, color: "var(--profile-muted-text)" }}>{t("profile_password_email_hint", lang)}</p>
              </div>
              {sendingPasswordReset ? <Loader2 size={15} className="spin" style={{ color: "var(--sage)" }} /> : <span style={{ fontSize: 18, color: "var(--text3)" }}>›</span>}
            </button>

            {!showDeleteConfirm ? (
              <button
                onClick={() => setShowDeleteConfirm(true)}
                style={{ width: "100%", padding: "13px 14px", background: "transparent", border: "1px solid var(--profile-danger-border)", borderRadius: 14, color: "var(--profile-danger-text)", display: "flex", alignItems: "center", justifyContent: "space-between", cursor: "pointer", textAlign: "left" }}
              >
                <div>
                  <p style={{ fontSize: 13, fontWeight: 800, margin: 0 }}>{t("profile_delete", lang)}</p>
                </div>
                <span style={{ fontSize: 18, color: "var(--profile-danger-text)" }}>›</span>
              </button>
            ) : (
              <div style={{ padding: "13px 14px", background: "var(--profile-danger-surface)", border: "1px solid var(--profile-danger-border)", borderRadius: 14 }}>
                <p style={{ fontSize: 12, color: "var(--profile-danger-text)", marginBottom: 10, lineHeight: 1.6 }}>
                  {t("profile_delete_confirm", lang)}
                </p>
                <div style={{ display: "flex", gap: 8 }}>
                  <button onClick={() => setShowDeleteConfirm(false)} style={{ flex: 1, padding: "10px", background: "var(--bg3)", border: "1px solid var(--border)", borderRadius: 10, color: "var(--text3)", fontSize: 13, cursor: "pointer" }}>
                    {t("profile_delete_cancel", lang)}
                  </button>
                  <button onClick={deleteAccount} disabled={deletingAccount} style={{ flex: 1, padding: "10px", background: "var(--profile-danger-action)", border: "none", borderRadius: 10, color: "var(--profile-on-danger-action)", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
                    {deletingAccount ? t("profile_deleting", lang) : t("profile_delete_confirm_btn", lang)}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {showNotificationSettingsModal && (
        <NotificationSettingsModal
          onClose={() => setShowNotificationSettingsModal(false)}
          onSaved={(message) => showToast(message)}
        />
      )}

      <FeedbackSuccessPopup
        show={showFeedbackSuccessPopup}
        desktop={desktop}
        onClose={() => setShowFeedbackSuccessPopup(false)}
      />

      {/* 피드백 모달 */}
      {showFeedbackModal && (desktop ? (
        <HomeHubDialog open
          title={t("profile_feedback_title", lang)}
          description={t("profile_feedback_sub", lang)}
          closeLabel={t("close", lang)}
          onClose={() => setShowFeedbackModal(false)}
          busy={sendingFeedback}
          boundarySelector=".roots-desktop-profile"
          dialogClassName="profile-desktop-feedback-dialog"
        >
          {feedbackFields}
        </HomeHubDialog>
      ) : (
        <div onClick={() => setShowFeedbackModal(false)} style={{ position: "fixed", inset: 0, zIndex: 100, background: "var(--overlay-modal)", backdropFilter: "blur(8px)", display: "flex", alignItems: "flex-end", justifyContent: "center", paddingBottom: 90 }}>
          <div onClick={e => e.stopPropagation()} style={{ background: "var(--profile-modal-surface)", borderRadius: 24, border: "1px solid var(--border)", padding: "24px 20px 20px", margin: "0 16px", width: "100%", maxWidth: 400, boxShadow: "var(--shadow-sheet)" }}>
            <h3 style={{ fontSize: 16, fontWeight: 700, color: "var(--text)", marginBottom: 6 }}>{t("profile_feedback_title", lang)}</h3>
            <p style={{ fontSize: 12, color: "var(--profile-muted-text)", marginBottom: 14, lineHeight: 1.6 }}>{t("profile_feedback_sub", lang)}</p>
            {feedbackFields}
          </div>
        </div>
      ))}
    </div>
    </>
  );
}
