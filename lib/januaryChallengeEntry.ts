import { useEffect, useState } from "react";
import { storageGet, storageSet } from "@/lib/clientStorage";
import { JANUARY_PERSONAL_CHALLENGE as january, type PersonalChallengeReward } from "@/lib/personalReflectionChallenges";

// This marker only avoids holding the initial loader / downloading art again.
// It is NEVER a grant, a dismissal, or a reason to skip the normal server sync.
const checkedKey = (owner: string) => `roots_campaign_seen_${owner}_personal_jan_2027_checked`;
export function needsJanuaryFirstCheck(owner: string, today: string) {
  return !!owner && today > january.endDate && storageGet(checkedKey(owner)) !== "1";
}

export function januaryAward(rewards: readonly PersonalChallengeReward[], today: string) {
  return today > january.endDate ? rewards.find(item => item.challengeId === january.id) ?? null : null;
}

// The authenticated sync runs in parallel with the profile. Never block Home
// indefinitely on a campaign or on artwork. An outstanding server result still
// opens the reward after this visual deadline, including on a later visit.
const EXTRA_WAIT_MS = 1800;
export function useJanuaryEntry({
  owner, today, ordinary, ready, error, reward,
}: {
  owner: string | null; today: string; ordinary: boolean;
  ready: boolean; error: boolean; reward: PersonalChallengeReward | null;
}) {
  const scope = owner && today > january.endDate ? owner + ":" + today : "";
  const [released, setReleased] = useState("");
  const [prepared, setPrepared] = useState("");
  const first = !!scope && !!owner && needsJanuaryFirstCheck(owner, today);

  const shouldPrepare = first || !!reward;
  useEffect(() => {
    if (!scope || !shouldPrepare || prepared === scope) return;
    let active = true;
    const image = new Image();
    const finish = () => { if (active) setPrepared(scope); };
    image.onload = () => {
      if (typeof image.decode === "function") void image.decode().then(finish, finish);
      else finish();
    };
    image.onerror = finish;
    image.src = january.badgeImagePath;
    return () => { active = false; image.onload = image.onerror = null; };
  }, [scope, shouldPrepare, prepared]);

  useEffect(() => {
    if (first && owner && ready && !error && !reward) storageSet(checkedKey(owner), "1");
  }, [first, owner, ready, error, reward]);

  const wait = ordinary && !!scope && released !== scope &&
    (reward ? prepared !== scope : first && !ready);
  useEffect(() => {
    if (!wait) return;
    const timer = window.setTimeout(() => setReleased(scope), EXTRA_WAIT_MS);
    return () => window.clearTimeout(timer);
  }, [wait, scope]);
  return wait;
}
