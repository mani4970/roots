"use client";

import { useState } from "react";
import { OnboardingContent } from "@/components/Onboarding";
import type { OnboardingLanguage } from "@/lib/onboardingText";

// Reached only through the development-only /onboarding-preview route.
// Closing this view never calls the home completion handler or writes storage.
export default function OnboardingPreview() {
  const [language, setLanguage] = useState<OnboardingLanguage>("ko");
  const [visible, setVisible] = useState(true);
  const [revision, setRevision] = useState(0);

  function restart() {
    setRevision(current => current + 1);
    setVisible(true);
  }

  return <>
    <div style={{ position: "fixed", zIndex: 400, top: 8, right: 8, display: "flex", alignItems: "center", gap: 8, padding: "6px 9px", borderRadius: 12, background: "#fff", border: "1px solid #E0D8CC", color: "#4A6F4A", fontSize: 12 }}>
      <label htmlFor="onboarding-preview-language">로컬 미리보기</label>
      <select id="onboarding-preview-language" value={language} onChange={event => { setLanguage(event.target.value as OnboardingLanguage); restart(); }}>
        <option value="ko">한국어</option><option value="de">Deutsch</option><option value="en">English</option><option value="fr">Français</option><option value="es">Español</option>
      </select>
      <button type="button" onClick={restart}>다시 보기</button>
    </div>
    {visible ? <OnboardingContent key={`${language}-${revision}`} lang={language} onClose={() => setVisible(false)} /> : <p style={{ padding: 80, textAlign: "center" }}>미리보기가 끝났습니다. 위의 ‘다시 보기’로 다시 확인할 수 있습니다.</p>}
  </>;
}
