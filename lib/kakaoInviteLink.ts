import { isLang, type Lang } from "@/lib/i18n";

export type KakaoInvite = { kind: "app"; lang: Lang } | {
  kind: "companion" | "group";
  id: string;
  lang: Lang;
  name: string;
};

const origin = "https://www.christian-roots.com";
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const copy = {
  ko: ["신앙의 동역자로 초대받았어요", "매일 말씀을 나누고 서로를 위해 기도해요.",
       "{name}에 초대받았어요", "우리 그룹에서 함께 묵상하고 서로를 위해 기도해요.", "앱에서 열기", "웹에서 열기"],
  en: ["Let’s be faith partners", "Let’s share our reflections and pray for each other.",
       "You’re invited to {name}", "Join us to reflect on Scripture and pray together.", "Open app", "Website"],
  de: ["Gemeinsam im Glauben", "Lass uns Gottes Wort teilen und füreinander beten.",
       "Einladung zu „{name}“", "Wir lesen gemeinsam die Bibel und beten füreinander.", "Zur App", "Website"],
  fr: ["Marchons ensemble dans la foi", "Partageons nos méditations et prions l’un pour l’autre.",
       "Rejoignez « {name} »", "Méditons la Parole et prions ensemble.", "Appli", "Site web"],
  es: ["Caminemos juntos en la fe", "Compartamos la Palabra y oremos el uno por el otro.",
       "Únete a «{name}»", "Meditemos en la Palabra y oremos juntos.", "Ver app", "Ver web"],
} as const satisfies Record<Lang, readonly string[]>;

function invitePath(isGroup: boolean, id: string, lang: Lang) {
  return `${isGroup ? "/join?group" : "/companions?invite"}=${id}&lang=${lang}`;
}

// App invitations carry only the outgoing language, never a membership or account identifier.
export function appInviteUrl(lang: Lang) {
  return `${origin}/welcome?from=invite&lang=${lang}`;
}

const appCopy = {
  ko: ["Christian Roots에 초대합니다", "함께 말씀을 묵상하고, 서로를 위해 기도하며 매일 하나님과 동행해요.", "루츠 시작하기"],
  en: ["You’re invited to Christian Roots", "Let’s reflect on Scripture, pray for one another and walk with God each day.", "Start with Roots"],
  de: ["Einladung zu Christian Roots", "Lass uns gemeinsam über Gottes Wort nachdenken, füreinander beten und jeden Tag mit Gott gehen.", "Roots entdecken"],
  fr: ["Découvre Christian Roots", "Méditons la Parole, prions les uns pour les autres et marchons avec Dieu chaque jour.", "Découvrir Roots"],
  es: ["Te invito a Christian Roots", "Meditemos en la Palabra, oremos unos por otros y caminemos con Dios cada día.", "Conocer Roots"],
} as const satisfies Record<Lang, readonly [string, string, string]>;

// Never send a caller-supplied return URL, access token or freeform redirect.
export function kakaoInviteFeed(input: KakaoInvite) {
  const { lang } = input;
  if (!isLang(lang)) return null;
  if (input.kind === "app") {
    const [title, description, button] = appCopy[lang];
    const webUrl = appInviteUrl(lang);
    const link = { webUrl, mobileWebUrl: webUrl };
    return {
      objectType: "feed" as const,
      content: { title, description, imageUrl: origin + "/app-icon-roots-512.png", link },
      buttons: [{ title: button, link }],
    };
  }
  const { kind, id, name } = input;
  if ((kind !== "companion" && kind !== "group") || !uuid.test(id)) return null;
  const group = kind === "group";
  const path = invitePath(group, id, lang);
  const params = path.slice(path.indexOf("?") + 1);
  const web = { webUrl: origin + path, mobileWebUrl: origin + path };
  const app = { ...web, androidExecutionParams: params, iosExecutionParams: params };
  const [partnerTitle, partnerBody, groupTitle, groupBody, openApp, openWeb] = copy[lang];
  const groupName = Array.from((name || "").replace(/\s+/gu, " ").trim()).slice(0, 60).join("") || "Roots";
  return {
    objectType: "feed" as const,
    content: {
      title: group ? groupTitle.replace("{name}", () => groupName) : partnerTitle,
      description: group ? groupBody : partnerBody,
      imageUrl: origin + "/app-icon-roots-512.png",
      link: app,
    },
    buttons: [
      { title: openApp, link: app },
      { title: openWeb, link: web },
    ],
  };
}

// The native binary owns the registered scheme. A valid invitation only
// navigates to the existing review screen. Membership still needs approval.
export function kakaoInvitePath(raw: string, scheme: string): string | null {
  if (!/^kakao[a-f0-9]{32}$/.test(scheme) || raw.length > 4096) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== scheme + ":" || url.host !== "kakaolink" ||
        url.username || url.password || (url.pathname !== "" && url.pathname !== "/") || url.hash) return null;
    const groups = url.searchParams.getAll("group");
    const partners = url.searchParams.getAll("invite");
    const langs = url.searchParams.getAll("lang");
    const id = groups[0] ?? partners[0];
    if (groups.length + partners.length !== 1 || !uuid.test(id) || langs.length !== 1 || !isLang(langs[0])) return null;
    return invitePath(groups.length === 1, id, langs[0]);
  } catch {
    return null;
  }
}
