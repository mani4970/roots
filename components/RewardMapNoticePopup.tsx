"use client";
import { useLang } from "@/lib/useLang";
import { t, type Lang } from "@/lib/i18n";
import { getRewardMapKeywordKey, getRewardMapStartSubKey, type RewardMapKind } from "@/lib/rewardMaps";
import { getNehemiahWallCopy } from "@/lib/nehemiahWallText";
import { getGalileeJourneyNotice } from "@/lib/galileeJourneyText";
import { getRootsAvatarImageSrc, type RootsAvatarType } from "@/lib/avatar";

type RewardMapNoticePopupProps = {
  notice: { type: "complete" | "start"; days: number; kind: RewardMapKind } | null;
  onClose: () => void;
  avatarType: RootsAvatarType;
};

export function RewardMapNoticePopupView({ notice, onClose, avatarType, lang }: RewardMapNoticePopupProps & { lang: Lang }) {
  if (!notice) return null;

  const isNehemiah = notice.kind === "nehemiahWall";
  const nehemiahCopy = isNehemiah ? getNehemiahWallCopy(lang) : null;
  const mapKeyword = nehemiahCopy?.keyword ?? t(getRewardMapKeywordKey(notice.kind), lang);
  const isComplete = notice.type === "complete";
  const galileeNotice = notice.kind === "galilee" ? getGalileeJourneyNotice(lang, notice.days, notice.type) : null;
  const title = galileeNotice?.title ?? (isComplete ? t("reward_map_completion_title", lang) : t("reward_map_start_title", lang));
  const message = galileeNotice?.message ?? (isComplete
    ? nehemiahCopy?.completionNotice ?? t("reward_map_completion_sub", lang, { map: mapKeyword })
    : nehemiahCopy?.startNotice ?? t(getRewardMapStartSubKey(notice.kind), lang));
  const button = galileeNotice?.button ?? (isComplete
    ? nehemiahCopy?.completionButton ?? t("reward_map_completion_btn", lang, { map: mapKeyword })
    : t("reward_map_start_btn", lang));

  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 198, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(26,28,30,0.86)", backdropFilter: "blur(8px)", padding: "0 28px" }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: "var(--bg2)", borderRadius: 28, border: "1px solid var(--border)", width: "100%", maxWidth: 350, padding: "30px 24px 24px", textAlign: "center", boxShadow: "0 18px 60px rgba(0,0,0,0.28)" }}>
        <div style={{ width: 70, height: 70, borderRadius: 24, background: "var(--sage-light)", color: "var(--sage-dark)", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 14px", overflow: "hidden" }}>
          <img src={isComplete ? "/roots-logo-transparent-160.png" : getRootsAvatarImageSrc(avatarType)} alt="Roots" width={52} height={52} style={{ objectFit: "contain", imageRendering: "pixelated" }} />
        </div>
        <h2 style={{ fontSize: 20, fontWeight: 850, color: "var(--text)", lineHeight: 1.35, marginBottom: 12, whiteSpace: "pre-line" }}>
          {title}
        </h2>
        <div style={{ padding: "13px 15px", background: "var(--sage-light)", borderRadius: 16, border: "1px solid rgba(122,157,122,0.28)", marginBottom: 18 }}>
          <p style={{ fontSize: 13, color: "var(--sage-dark)", lineHeight: 1.75, whiteSpace: "pre-line" }}>
            {message}
          </p>
        </div>
        <button onClick={onClose} style={{ width: "100%", padding: "13px", background: "var(--sage)", color: "var(--bg)", border: "none", borderRadius: 14, fontSize: 14, fontWeight: 800, cursor: "pointer" }}>
          {button}
        </button>
      </div>
    </div>
  );
}

export default function RewardMapNoticePopup(props: RewardMapNoticePopupProps) {
  const lang = useLang();
  return <RewardMapNoticePopupView {...props} lang={lang} />;
}
