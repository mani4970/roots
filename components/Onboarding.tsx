"use client";

import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { useAndroidBackHandler } from "@/lib/androidBackNavigation";
import { getOnboardingText, type OnboardingLanguage, type OnboardingText } from "@/lib/onboardingText";
import { isDesktopLayout, subscribeToDesktopLayout } from "@/lib/desktopLayout";
import { useLang } from "@/lib/useLang";
import styles from "./Onboarding.module.css";

const KINDS = ["reflection", "prayer", "community", "map", "shop", "closing"] as const;
const ACTIVE_TABS = [2, 1, 3, 0, 4, -1] as const;
const ASSETS = {
  closing: "/images/onboarding/jesus_rootsman_rootswoman.webp",
  community: "/images/onboarding/community_reactions_source.webp",
  character: "/images/onboarding/love_shop_character_source.webp",
  arkStart: "/images/reward-maps/peace-ark/backgrounds/ark_stage02_morning.webp",
  arkComplete: "/images/reward-maps/peace-ark/backgrounds/ark_stage10_morning.webp",
  jesusFirst: "/images/reward-maps/galilee/backgrounds/galilee_stage01_morning.webp",
} as const;

type SlideKind = typeof KINDS[number];
type IconName = "book" | "pen" | "camera" | "heart" | "shop" | "home" | "closedBook" | "people" | "person";

function classes(...names: (string | false)[]) {
  return names.filter(Boolean).map(name => styles[name as string]).filter(Boolean).join(" ");
}

function Icon({ name }: { name: IconName }) {
  const paths: Record<IconName, ReactNode> = {
    book: <><path d="M3 4.5c4-1.6 6.8-1 9 1v15c-2.2-2-5-2.6-9-1V4.5Z" /><path d="M21 4.5c-4-1.6-6.8-1-9 1v15c2.2-2 5-2.6 9-1V4.5Z" /></>,
    pen: <path d="m15 4 5 5M4 20l5-1 11-11a2.1 2.1 0 0 0-5-5L4 14l-1 7 6-2" />,
    camera: <><rect x="3" y="6" width="18" height="15" rx="3" /><path d="m8 6 2-3h4l2 3" /><circle cx="12" cy="13.5" r="3.5" /></>,
    heart: <path d="M20.8 4.8a5.3 5.3 0 0 0-7.5 0L12 6.1l-1.3-1.3a5.3 5.3 0 0 0-7.5 7.5L12 21l8.8-8.7a5.3 5.3 0 0 0 0-7.5Z" />,
    shop: <><path d="M4 10v11h16V10M2 5h20l-2 5H4L2 5Z" /><path d="M9 21v-7h6v7" /></>,
    home: <path d="m3 10 9-7 9 7v11h-7v-7h-4v7H3V10Z" />,
    closedBook: <><rect x="5" y="3" width="15" height="18" rx="2" /><path d="M5 17h15M9 3v14" /></>,
    people: <><circle cx="9" cy="8" r="3" /><path d="M2 21v-2a7 7 0 0 1 14 0v2M17 5a3 3 0 0 1 0 6M22 21v-2a7 7 0 0 0-5-6" /></>,
    person: <><circle cx="12" cy="7" r="4" /><path d="M4 22v-2a8 8 0 0 1 16 0v2" /></>,
  };
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}

function CardHeading({ children, icon }: { children: ReactNode; icon?: IconName }) {
  return <div className={styles["card-heading"]}>{icon && <Icon name={icon} />}{children}</div>;
}

function FeatureCard({ kind, copy }: { kind: Exclude<SlideKind, "closing">; copy: OnboardingText }) {
  const card = copy.card;
  let content: ReactNode;
  let label: string;
  let modifiers: string[];

  switch (kind) {
    case "reflection":
      label = `${card.reflection}: ${card.methods.join(", ")}`;
      modifiers = ["reflection-card"];
      content = <><CardHeading icon="book">{card.reflection}</CardHeading><div className={styles["method-list"]}>{card.methods.map((method, index) => <div className={styles.method} key={method}><Icon name={(["book", "pen", "camera"] as const)[index]} /><span>{method}</span></div>)}</div></>;
      break;
    case "prayer":
      label = `${card.prayer}: ${card.prayerStates.join(", ")}`;
      modifiers = ["prayer-card"];
      content = <><CardHeading>{card.prayer}</CardHeading><div className={styles["prayer-main-tabs"]}>{[card.prayerStates[0], card.prayerStates[2]].map((text, index) => <span className={classes("prayer-main-tab", index === 1 && "active")} key={text}>{text}</span>)}</div><div className={styles["prayer-subtabs"]}>{[card.prayerMine, card.prayerStates[1]].map((text, index) => <span className={classes("prayer-sub-tab", index === 0 && "active")} key={text}>{text}</span>)}</div></>;
      break;
    case "community":
      label = card.bless;
      modifiers = ["community-card", "classic-community-card"];
      content = <><div className={styles["classic-bless"]}>{card.bless}</div><div className={styles["reaction-excerpt"]}><img src={ASSETS.community} alt="" draggable={false} /></div></>;
      break;
    case "map":
      label = card.map;
      modifiers = ["map-card", "growth-card"];
      content = <><div className={styles["growth-step"]}><img className={styles["growth-image"]} src={ASSETS.arkStart} alt="" draggable={false} /></div><div className={styles["growth-step"]}><img className={styles["growth-image"]} src={ASSETS.arkComplete} alt="" draggable={false} /></div></>;
      break;
    case "shop":
      label = `${card.shop}, ${card.hearts}, ${card.decorateMap}, ${card.decorateCharacter}`;
      modifiers = ["shop-card"];
      content = <><div className={styles["shop-heading"]}><CardHeading icon="shop">{card.shop}</CardHeading><span className={styles["heart-balance"]}><span className={styles["balance-heart"]}>💛</span>{card.hearts}</span></div><div className={styles["shop-tiles"]}><div className={styles["shop-tile"]}><div className={styles["tile-image-wrap"]}><img className={styles["tile-map"]} src={ASSETS.jesusFirst} alt="" draggable={false} /></div><span className={styles["tile-label"]}>{card.decorateMap}</span></div><div className={styles["shop-tile"]}><div className={styles["tile-image-wrap"]}><div className={styles["character-crop"]}><img src={ASSETS.character} alt="" draggable={false} /></div></div><span className={styles["tile-label"]}>{card.decorateCharacter}</span></div></div></>;
      break;
  }

  return <div className={classes("focus-card", ...modifiers)} role="img" aria-label={label} data-onboarding-card={kind}><div className={styles["card-content"]} aria-hidden="true">{content}</div></div>;
}

// Orientation alone never determines the example menu. Match the same
// device and window checks as BottomNav, including folded and split views.
const landscapeQuery = "(orientation: landscape) and (min-width: 460px)";

function getLayout() {
  if (!window.matchMedia(landscapeQuery).matches) return "portrait";
  return isDesktopLayout() ? "sidebar" : "bottom";
}

function subscribeLayout(update: () => void) {
  const orientation = window.matchMedia(landscapeQuery);
  const unsubscribe = subscribeToDesktopLayout(update);
  orientation.addEventListener("change", update);
  return () => {
    orientation.removeEventListener("change", update);
    unsubscribe();
  };
}

/** The view is shared by the app entry point and isolated layout checks. */
export function OnboardingContent({ lang, onClose }: { lang: OnboardingLanguage; onClose: () => void }) {
  const [page, setPage] = useState(0);
  const layout = useSyncExternalStore(subscribeLayout, getLayout, () => "portrait" as const);
  const landscape = layout !== "portrait";
  const copy = getOnboardingText(lang);
  const kind = KINDS[page];
  const slide = copy.slides[page];
  const isLast = kind === "closing";
  const activeTab: number = ACTIVE_TABS[page];
  const navIcons = ["home", "heart", "closedBook", "people", "person"] as const;

  useEffect(() => {
    Object.values(ASSETS).forEach(src => {
      const image = new Image();
      image.src = src;
    });
  }, []);

  useAndroidBackHandler(() => {
    setPage(current => Math.max(current - 1, 0));
    return true;
  });

  const heading = (
    <div className={styles.copy} aria-live="polite" aria-atomic="true" data-onboarding-copy>
      <h2 className={styles.headline} data-onboarding-title>
        {isLast ? <>{slide.line1}<span className={styles["headline-accent"]}>{slide.line2}</span></> : copy.slides.slice(0, 5).flatMap((text, index) => [
          <span className={classes("headline-lead", index !== page && "headline-measure")} key={`lead-${index}`} aria-hidden={index !== page ? true : undefined} data-onboarding-title-lead={index === page ? "" : undefined}>{text.line1}</span>,
          <span className={classes("headline-accent", index !== page && "headline-measure")} key={`accent-${index}`} aria-hidden={index !== page ? true : undefined} data-onboarding-title-accent={index === page ? "" : undefined}>{text.line2}</span>,
        ])}
      </h2>
    </div>
  );
  const description = slide.desc && <p className={styles.description} data-onboarding-description>{slide.desc}</p>;
  const visual = isLast ? (
    <div className={styles["closing-visual"]} data-onboarding-visual>
      <div className={styles["closing-art"]}><img src={ASSETS.closing} alt={copy.closingAlt} draggable={false} /></div>
    </div>
  ) : (
    <div className={styles.visual} data-onboarding-visual>
      <div className={styles.scene}><FeatureCard kind={kind} copy={copy} /></div>
    </div>
  );
  const tabs = !isLast && (
    <div className={styles["demo-tabbar"]} role="img" aria-label={copy.navSelected.replace("{tab}", copy.nav[activeTab])} data-onboarding-tabs>
      {copy.nav.map((text, index) => <span className={classes("demo-tab", index === activeTab && "active")} key={index} aria-hidden="true" data-selected={index === activeTab ? "true" : undefined}>
        <Icon name={navIcons[index]} /><span className={styles["demo-tab-label"]}>{text}</span>
        {index === activeTab && <span className={styles["demo-tab-touch"]} key={page} />}
      </span>)}
    </div>
  );
  const footer = (
    <footer className={styles.footer}>
      <div className={styles.dots}>{KINDS.map((_, index) => <span className={classes("dot", index === page && "active")} key={index} aria-current={index === page ? "step" : undefined} aria-label={copy.slideLabel.replace("{n}", String(index + 1)).replace("{total}", String(KINDS.length))} />)}</div>
      <button type="button" className={styles.next} onClick={isLast ? onClose : () => setPage(current => Math.min(current + 1, KINDS.length - 1))} data-onboarding-next>{isLast ? copy.start : copy.next}</button>
    </footer>
  );

  return (
    <div className={classes("overlay", landscape && "landscape")} data-roots-onboarding>
      <section className={landscape ? classes("stage", layout) : styles.onboarding}
        lang={lang} data-kind={kind} role="dialog" aria-modal="true" aria-label={copy.dialogLabel}>
        {landscape ? (
          <>
            <div className={styles.example} data-onboarding-body>
              {layout === "sidebar" && tabs}
              {visual}
              {layout === "bottom" && tabs}
            </div>
            <div className={styles.column}>
              <div className={styles.message}>{heading}{description}</div>
              {footer}
            </div>
          </>
        ) : (
          <>
            <div className={styles["content-body"]} data-onboarding-body>
              <div className={styles["feature-group"]}>
                {heading}
                {isLast ? visual : (
                  <div className={styles.middle} data-onboarding-middle>{description}{visual}</div>
                )}
              </div>
              {tabs}
            </div>
            {footer}
          </>
        )}
      </section>
    </div>
  );
}

export default function Onboarding({ onClose }: { onClose: () => void }) {
  const lang = useLang();
  return <OnboardingContent lang={lang} onClose={onClose} />;
}
