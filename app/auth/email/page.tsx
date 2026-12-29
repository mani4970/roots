import type { Metadata } from "next";
import EmailAction from "./EmailAction";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

// Before hydration Next can copy the initial URL into the history router tree.
// Keep the one-time fragment in a short-lived closure until EmailAction mounts.
// The script is static. No user values are interpolated into its source.
const captureMailFragment = `
(function () {
  if (!location.hash) return;
  var fragment = location.hash;
  history.replaceState(null, "", location.pathname + location.search);
  window.__rootsMailOnce = function () {
    delete window.__rootsMailOnce;
    var value = fragment;
    fragment = "";
    return value;
  };
})();`;

export default function AccountEmailPage() {
  return <>
    <script dangerouslySetInnerHTML={{ __html: captureMailFragment }} />
    <EmailAction />
  </>;
}
