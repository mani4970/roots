"use client";
import { useEffect, useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase";
import { useLang } from "@/lib/useLang";
import { t } from "@/lib/i18n";
import InviteLanguageSwitcher from "@/components/InviteLanguageSwitcher";
import {
  getInviteLandingText,
  normalizeInviteLandingLang,
  resolveInviteLandingLang,
  type InviteLandingLang,
} from "@/lib/inviteLandingText";
import { ArrowLeft, Loader2 } from "lucide-react";
import { isInAppBrowser } from "@/lib/inAppBrowser";

const APP_STORE_URL = "https://apps.apple.com/app/christian-roots/id6769063816";
const GOOGLE_PLAY_URL =
  "https://play.google.com/store/apps/details?id=com.rootspuce.app";

type GroupInvite = {
  name: string;
  description: string | null;
  member_count: number | null;
};

function memberInviteCopy(lang: InviteLandingLang, group: string, count: number) {
  const name = group?.trim() || getInviteLandingText(lang).privateGroupName;
  return {
    ko: {
      title: `${name}${name.endsWith("그룹") ? "" : " 그룹"}에 초대받았어요!`,
      members: `${count}명`,
    },
    en: {
      title: `You’re invited to join “${name}”!`,
      members: `${count} ${count === 1 ? "member" : "members"}`,
    },
    de: {
      title: `Einladung zur Gruppe „${name}“`,
      members: `${count} ${count === 1 ? "Mitglied" : "Mitglieder"}`,
    },
    fr: {
      title: `Invitation à rejoindre « ${name} »`,
      members: `${count} ${count === 1 ? "membre" : "membres"}`,
    },
    es: {
      title: `¡Te han invitado al grupo «${name}»!`,
      members: `${count} ${count === 1 ? "miembro" : "miembros"}`,
    },
  }[lang];
}

function JoinContent() {
  const router = useRouter();
  const savedLang = useLang();
  const params = useSearchParams();
  const groupId = params.get("group");
  const langParam = params.get("lang");
  const [guestLang, setGuestLang] = useState<InviteLandingLang>(
    () => normalizeInviteLandingLang(langParam) ?? savedLang,
  );
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const inviteLang = isLoggedIn ? savedLang : guestLang;
  const inviteText = getInviteLandingText(inviteLang);
  const [memberCount, setMemberCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [joining, setJoining] = useState(false);
  const [joined, setJoined] = useState(false);
  const [groupName, setGroupName] = useState("");
  const [groupDesc, setGroupDesc] = useState("");
  const [notFound, setNotFound] = useState(false);
  const [errorMessage, setErrorMessage] = useState<"join_error_load" | "join_error_submit" | null>(null);

  useEffect(() => {
    const browserLanguage =
      typeof navigator !== "undefined" ? navigator.language : null;
    const nextLang = resolveInviteLandingLang(
      langParam,
      savedLang,
      browserLanguage,
    );
    setGuestLang(nextLang);
  }, [langParam, savedLang]);

  function currentJoinRedirectPath() {
    const nextParams = new URLSearchParams(params.toString());
    nextParams.set("lang", guestLang);
    const query = nextParams.toString();
    return `/join${query ? `?${query}` : ""}`;
  }

  function changeInviteLang(nextLang: InviteLandingLang) {
    setGuestLang(nextLang);
    const nextParams = new URLSearchParams(params.toString());
    nextParams.set("lang", nextLang);
    router.replace(`/join?${nextParams.toString()}`, { scroll: false });
  }

  useEffect(() => {
    async function load() {
      if (!groupId) {
        setNotFound(true);
        setLoading(false);
        return;
      }
      const supabase = createClient();
      const {
        data: { user: currentUser },
      } = await supabase.auth.getUser();
      setIsLoggedIn(!!currentUser);

      const loadWithExistingPolicies = async () => {
        // 비공개 그룹: 비로그인 상태에서도 초대 랜딩은 유지
        if (!currentUser) {
          setGroupName("");
          return;
        }

        // 로그인됨 → 비공개 그룹 조회 시도
        const { data: group } = await supabase
          .from("groups")
          .select("name, description")
          .eq("id", groupId)
          .maybeSingle();
        if (group) {
          setGroupName(group.name);
          setGroupDesc(group.description ?? "");
          const { count } = await supabase
            .from("group_members")
            .select("*", { count: "exact", head: true })
            .eq("group_id", groupId);
          setMemberCount(count ?? 0);
        } else {
          setNotFound(true);
        }
      };

      try {
        const { data: inviteRow, error: inviteError } = await supabase
          .rpc("get_group_invite", { p_group_id: groupId })
          .maybeSingle();
        const invite = inviteRow as unknown as GroupInvite | null;

        if (!inviteError && invite) {
          setGroupName(invite.name);
          setGroupDesc(invite.description ?? "");
          setMemberCount(invite.member_count ?? 0);
          setLoading(false);
          return;
        }

        if (!inviteError) {
          if (!currentUser) {
            setGroupName("");
          } else {
            setNotFound(true);
          }
          setLoading(false);
          return;
        }

        // 초대 RPC 오류 시 현재 사용자의 그룹 조회 권한으로 재시도
        await loadWithExistingPolicies();
        setLoading(false);
      } catch (error) {
        console.error("join invite load failed", error);
        setErrorMessage("join_error_load");
        setLoading(false);
      }
    }
    load();
  }, [groupId]);

  useEffect(() => {
    if (!joined) return;
    const timeout = setTimeout(() => router.push("/community?tab=group"), 2000);
    return () => clearTimeout(timeout);
  }, [joined, router]);

  async function join() {
    setJoining(true);
    setErrorMessage(null);
    const supabase = createClient();
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        router.push(
          `/login?redirect=${encodeURIComponent(currentJoinRedirectPath())}`,
        );
        return;
      }
      const { data: existing } = await supabase
        .from("group_members")
        .select("id")
        .eq("group_id", groupId)
        .eq("user_id", user.id)
        .maybeSingle();
      if (!existing) {
        const { error } = await supabase
          .from("group_members")
          .insert({ group_id: groupId, user_id: user.id });
        if (error) throw error;
      }
      const { error: unhideError } = await supabase
        .from("hidden_community_items")
        .delete()
        .eq("user_id", user.id)
        .eq("content_type", "group")
        .eq("content_id", groupId);
      if (unhideError) {
        console.warn(
          "group invite joined but hidden state could not be cleared:",
          unhideError.message,
        );
      }
      setJoined(true);
    } catch (error) {
      console.error("join group failed", error);
      setErrorMessage("join_error_submit");
    } finally {
      setJoining(false);
    }
  }

  if (loading)
    return (
      <div
        style={{
          minHeight: "100vh",
          background: "var(--bg)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Loader2 size={24} style={{ color: "var(--sage)" }} className="spin" />
      </div>
    );

  const memberCopy = isLoggedIn
    ? memberInviteCopy(savedLang, groupName, memberCount)
    : null;

  return (
    <div
      lang={inviteLang}
      style={{
        minHeight: isLoggedIn ? "100dvh" : "100vh",
        background: "var(--bg)",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        padding: "calc(58px + var(--safe-area-top)) max(20px, env(safe-area-inset-right)) calc(20px + var(--safe-area-bottom)) max(20px, env(safe-area-inset-left))",
        overflowWrap: "anywhere",
        position: "relative",
      }}
    >
      {!joined && (
        <button
          type="button"
          onClick={() => router.replace("/")}
          aria-label={t("common_back", inviteLang)}
          style={{
            position: "absolute",
            top: "calc(var(--safe-area-top) + 14px)",
            left: "max(18px, env(safe-area-inset-left))",
            zIndex: 10,
            width: 38,
            height: 38,
            borderRadius: "50%",
            border: "1px solid var(--border)",
            background: "var(--bg2)",
            color: "var(--text2)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            cursor: "pointer",
          }}
        >
          <ArrowLeft size={18} />
        </button>
      )}
      <div style={{ width: "100%", maxWidth: 360, textAlign: "center" }}>
        {!isLoggedIn && (
          <>
            <img
              src="/roots-logo-transparent-160.png"
              alt="Roots logo"
              width={72}
              height={72}
              style={{ objectFit: "contain", marginBottom: 16 }}
            />
            <h1
              style={{
                fontSize: 22,
                fontWeight: 800,
                color: "var(--text)",
                marginBottom: 8,
              }}
            >
              Roots
            </h1>
            <p style={{ fontSize: 13, color: "var(--text3)", marginBottom: 18 }}>
              {inviteText.brandTagline}
            </p>
            <InviteLanguageSwitcher
              value={inviteLang}
              onChange={changeInviteLang}
              ariaLabel={inviteText.languageAria}
            />
          </>
        )}

        {errorMessage && (
          <div
            style={{
              background: "var(--terra-light)",
              borderRadius: 14,
              padding: "12px 14px",
              border: "1px solid rgba(196,149,106,0.22)",
              marginBottom: 12,
            }}
          >
            <p
              style={{
                fontSize: 12,
                color: "var(--terra-dark)",
                lineHeight: 1.6,
              }}
            >
              {t(errorMessage, inviteLang)}
            </p>
          </div>
        )}
        {notFound ? (
          <div
            style={{
              background: "var(--bg2)",
              borderRadius: 20,
              padding: "24px",
              border: "1px solid var(--border)",
            }}
          >
            <p style={{ fontSize: 16, color: "var(--text3)" }}>
              {t("join_not_found", inviteLang)}
            </p>
            <button
              className="btn-sage"
              style={{ marginTop: 16 }}
              onClick={() => router.push("/")}
            >
              {t("join_home", inviteLang)}
            </button>
          </div>
        ) : joined ? (
          <div
            style={{
              background: "var(--bg2)",
              borderRadius: 20,
              padding: "28px",
              border: "1px solid var(--border)",
            }}
          >
            <div style={{ fontSize: 40, marginBottom: 12 }}>🎉</div>
            <p
              style={{
                fontSize: 16,
                fontWeight: 700,
                color: "var(--sage-dark)",
              }}
            >
              {t("join_success", inviteLang)}
            </p>
            <p style={{ fontSize: 13, color: "var(--text3)", marginTop: 8 }}>
              {t("join_moving_community", inviteLang)}
            </p>
          </div>
        ) : memberCopy ? (
          <div
            style={{
              background: "var(--bg2)",
              borderRadius: 22,
              padding: "20px",
              border: "1px solid var(--border)",
              boxShadow: "0 16px 38px rgba(50,45,38,0.08)",
            }}
          >
            <h1
              style={{
                fontSize: 19,
                fontWeight: 800,
                color: "var(--text)",
                lineHeight: 1.35,
                wordBreak: "keep-all",
                overflowWrap: "anywhere",
              }}
            >
              {memberCopy.title}
            </h1>
            {memberCount > 0 && (
              <p style={{ fontSize: 14, color: "var(--text2)", marginTop: 8 }}>
                👥 {memberCopy.members}
              </p>
            )}
            <button
              type="button"
              className="btn-sage"
              onClick={join}
              disabled={joining}
              style={{ width: "100%", marginTop: 16 }}
            >
              {joining ? <Loader2 size={16} className="spin" /> : inviteText.groupJoinButton}
            </button>
          </div>
        ) : (
          <div
            style={{
              background: "var(--bg2)",
              borderRadius: 22,
              padding: "26px 22px",
              border: "1px solid var(--border)",
              boxShadow: "0 16px 38px rgba(50,45,38,0.08)",
            }}
          >
            <h2
              style={{
                fontSize: 21,
                fontWeight: 900,
                color: "var(--text)",
                lineHeight: 1.35,
                marginBottom: 10,
              }}
            >
              {inviteText.groupTitle(groupName || inviteText.privateGroupName)}
            </h2>
            <p
              style={{
                fontSize: 13,
                color: "var(--text2)",
                lineHeight: 1.65,
                marginBottom: 16,
              }}
            >
              {groupDesc || inviteText.groupBody}
            </p>
            {memberCount > 0 && (
              <p
                style={{
                  fontSize: 12,
                  color: "var(--text3)",
                  marginBottom: 16,
                }}
              >
                👥 {inviteText.groupMembers(memberCount)}
              </p>
            )}
            {isInAppBrowser() && (
              <div
                style={{
                  background: "rgba(122,157,122,0.10)",
                  borderRadius: 12,
                  padding: "10px 14px",
                  marginBottom: 14,
                  border: "1px solid rgba(122,157,122,0.18)",
                }}
              >
                <p
                  style={{
                    fontSize: 11.5,
                    color: "var(--sage-dark)",
                    lineHeight: 1.55,
                  }}
                >
                  {inviteText.inAppBrowserHint}
                </p>
              </div>
            )}
            <button
              className="btn-sage"
              onClick={join}
              disabled={joining}
              style={{ width: "100%" }}
            >
              {joining ? (
                <Loader2 size={16} className="spin" />
              ) : (
                inviteText.groupJoinAuthButton
              )}
            </button>
            <p
              style={{
                fontSize: 11,
                color: "var(--text3)",
                marginTop: 12,
                lineHeight: 1.55,
              }}
            >
              {inviteText.groupAfterAuthHint}
            </p>
            <div
              style={{
                height: 1,
                background: "var(--border)",
                margin: "18px 0 14px",
              }}
            />
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: 8,
              }}
            >
              <a
                href={APP_STORE_URL}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  textDecoration: "none",
                  padding: "10px 8px",
                  borderRadius: 13,
                  border: "1px solid var(--border)",
                  background: "var(--bg3)",
                  color: "var(--text)",
                  fontSize: 12,
                  fontWeight: 850,
                  display: "flex",
                  justifyContent: "center",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                <span></span>
                <span>App Store</span>
              </a>
              <a
                href={GOOGLE_PLAY_URL}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  textDecoration: "none",
                  padding: "10px 8px",
                  borderRadius: 13,
                  border: "1px solid var(--border)",
                  background: "var(--bg3)",
                  color: "var(--text)",
                  fontSize: 12,
                  fontWeight: 850,
                  display: "flex",
                  justifyContent: "center",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                <span>▶</span>
                <span>Google Play</span>
              </a>
            </div>
            <p
              style={{
                fontSize: 10.5,
                color: "var(--text3)",
                lineHeight: 1.55,
                marginTop: 10,
              }}
            >
              {inviteText.groupAppDownloadHint}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

// A second Kakao link can open while another group is still on screen.
// Reset only for a new group so late responses cannot label the wrong invitation.
function GroupInvitation() {
  const params = useSearchParams();
  return <JoinContent key={params.get("group") || ""} />;
}

export default function JoinPage() {
  return (
    <Suspense
      fallback={
        <div
          style={{
            minHeight: "100vh",
            background: "var(--bg)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Loader2
            size={24}
            style={{ color: "var(--sage)" }}
            className="spin"
          />
        </div>
      }
    >
      <GroupInvitation />
    </Suspense>
  );
}
