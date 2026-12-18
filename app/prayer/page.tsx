"use client";

import { Suspense } from "react";
import PrayerExperience from "@/components/PrayerExperience";
import TabLoadingScreen from "@/components/TabLoadingScreen";
import { FALLBACK_LANG } from "@/lib/i18n";

export default function PrayerPage() {
  return (
    <Suspense fallback={<TabLoadingScreen lang={FALLBACK_LANG} />}>
      <PrayerExperience />
    </Suspense>
  );
}
