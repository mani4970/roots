import { adaptRootsAvatarNameInText, type RootsAvatarType } from "@/lib/avatar";
import { getGalileeStage } from "@/lib/galileeJourney";
import { getGalileeJourneyCopy, getGalileeJourneyNotice, getGalileeStageDescription, getGalileeStageLabel } from "@/lib/galileeJourneyText";
import { t, type Lang, type TKey } from "@/lib/i18n";
import { getNehemiahWallCopy, getNehemiahWallStageDescription, getNehemiahWallStageLabel } from "@/lib/nehemiahWallText";
import { getCurrentRewardMapCycle, getRewardMapStage, getRewardMapFallbackTitleKey, getRewardMapStartSubKey } from "@/lib/rewardMaps";

export type QTBadgeStep = {
  kind: "badge";
  key: string;
  img: string;
  label?: string;
  title: string;
  msg: string;
};

type MapStep = { kind: "stage" | "map_start" | "map_complete" | "action"; days: number };
export type QTRewardStep = { kind: "complete" } | QTBadgeStep | MapStep;

export const qtRewardText = {
  share: { ko: "묵상 공유하기", en: "Share reflection", de: "Stille Zeit teilen", fr: "Partager ma méditation", es: "Compartir meditación" },
  garden: { ko: "물 주러 갈까요?", en: "Ready to water the garden?", de: "Wollen wir den Garten gießen?", fr: "On arrose le jardin ?", es: "¿Regamos el jardín?" },
  peaceArk: { ko: "방주를 지으러 가요!", en: "Let’s build the ark!", de: "Bauen wir die Arche!", fr: "Construisons l’arche !", es: "¡Construyamos el arca!" },
  nehemiahWall: { ko: "느헤미야 성벽", en: "Nehemiah’s Wall", de: "Nehemias Mauer", fr: "Muraille de Néhémie", es: "Muralla de Nehemías" },
  stage: { ko: "{n}단계", en: "Stage {n}", de: "Stufe {n}", fr: "Étape {n}", es: "Etapa {n}" },
  days: { ko: "{n}일", en: "{n} days", de: "{n} Tage", fr: "{n} jours", es: "{n} días" },
  milestone: { ko: "{n}일 묵상 기념", en: "{n} days of reflection", de: "{n} Tage Stille Zeit", fr: "{n} jours de méditation", es: "{n} días de meditación" },
  gardenComplete: { ko: "정원을 완성했어요!", en: "Your garden is complete!", de: "Ihr Garten ist fertig!", fr: "Votre jardin est complet !", es: "¡Tu jardín está completo!" },
  arkComplete: { ko: "방주를 완성했어요!", en: "The ark is complete!", de: "Die Arche ist fertig!", fr: "L’arche est terminée !", es: "¡El arca está terminada!" },
  wallComplete: { ko: "성벽을 완성했어요!", en: "The wall is complete!", de: "Die Mauer ist fertig!", fr: "La muraille est terminée !", es: "¡La muralla está terminada!" },
} as const satisfies Record<string, Record<Lang, string>>;

export function getQtBadgeLabel(days: number, lang: Lang): string {
  return qtRewardText.milestone[lang].replace("{n}", String(days));
}

// These are presentation labels for previously awarded keys, never eligibility checks.
const milestones = [
  ["badge_rootsman", 7, "/badge_rootsman.webp", "badge_popup_rootsman"],
  ["badge_mose", 40, "/badge_mose.webp", "badge_popup_mose"],
  ["badge_rootsman_bible", 52, "/badge_rootsman_bible.webp", "badge_popup_rootsman_bible"],
  ["badge_david", 111, "/badge_david.webp", "badge_popup_david"],
  ["badge_angel", 1000, "/angel.webp", "badge_popup_angel"],
] as const;

// A completion screen already shows the number of days in its heading.
// Keep these independent from the home and legacy bodies, which have no day label.
const milestoneBlessings = {
  badge_rootsman: {
    ko: "Roots와 함께 걷는 말씀의 길을 축복해요!",
    en: "God bless your journey in His Word with Roots!",
    de: "Gott segne Ihren Weg mit Roots und seinem Wort!",
    fr: "Que Dieu bénisse votre chemin avec Roots au fil de sa Parole !",
    es: "¡Que Dios bendiga tu camino en su Palabra junto a Roots!",
  },
  badge_mose: {
    ko: "광야의 모세처럼 오늘도 주님과 동행하길 축복해요.",
    en: "Like Moses in the wilderness, may you walk with the Lord today.",
    de: "Gehen Sie auch heute mit dem Herrn, wie Mose in der Wüste.",
    fr: "Comme Moïse au désert, marchez aujourd’hui avec le Seigneur.",
    es: "Como Moisés en el desierto, camina hoy con el Señor.",
  },
  badge_rootsman_bible: {
    ko: "작은 헌신이 오병이어처럼 풍성한 열매를 맺길 축복해요.",
    en: "May God multiply your gift like the five loaves and two fish.",
    de: "Möge Gott Ihre Gabe vermehren wie die fünf Brote und zwei Fische.",
    fr: "Que Dieu multiplie votre don comme les cinq pains et les deux poissons.",
    es: "Que Dios multiplique tu ofrenda como los cinco panes y los dos peces.",
  },
  badge_david: {
    ko: "다윗처럼 하나님을 의지하며 담대히 걸어가세요.",
    en: "Like David, trust God and walk boldly.",
    de: "Vertrauen Sie wie David auf Gott und gehen Sie mutig voran.",
    fr: "Comme David, faites confiance à Dieu et avancez avec courage.",
    es: "Como David, confía en Dios y avanza con valor.",
  },
  badge_word_fruit: {
    ko: "마음에 뿌리내린 말씀이 삶 속에 열매 맺길 축복해요.",
    en: "May the Word rooted in your heart bear fruit in your life.",
    de: "Möge Gottes Wort in Ihrem Herzen Wurzeln schlagen und Frucht tragen.",
    fr: "Que la Parole enracinée dans votre cœur porte du fruit dans votre vie.",
    es: "Que la Palabra arraigada en tu corazón dé fruto en tu vida.",
  },
  badge_word_peace: {
    ko: "바쁜 날에도 말씀 안에서 깊은 평안을 누리세요.",
    en: "May you find peace in God’s Word even on busy days.",
    de: "Finden Sie auch in der Hektik Frieden in Gottes Wort.",
    fr: "Même les jours chargés, trouvez la paix dans la Parole de Dieu.",
    es: "Que encuentres paz en la Palabra aun en los días más ajetreados.",
  },
  badge_qt_bird: {
    ko: "마음에 새긴 말씀이 가는 길마다 빛이 되길 축복해요.",
    en: "May the Word you hold in your heart light your way.",
    de: "Möge das Wort in Ihrem Herzen all Ihre Wege erhellen.",
    fr: "Que la Parole gravée dans votre cœur éclaire vos pas.",
    es: "Que la Palabra que guardas en tu corazón ilumine cada paso.",
  },
  badge_angel: {
    ko: "하나님이 기억하시는 그 걸음이 누군가에게 하늘의 위로가 되길 축복해요.",
    en: "God remembers every step. May your journey bring His comfort to others.",
    de: "Gott kennt jeden Ihrer Schritte. Möge Ihr Weg anderen Trost schenken.",
    fr: "Dieu se souvient de chacun de vos pas. Que votre chemin réconforte les autres.",
    es: "Dios recuerda cada paso. Que tu camino lleve su consuelo a los demás.",
  },
} as const satisfies Record<string, Record<Lang, string>>;

const fruitTitle = {
  ko: "{fruit}의 열매를 받았어요!", en: "Fruit of the Spirit · {fruit}",
  de: "Frucht des Geistes · {fruit}", fr: "Fruit de l’Esprit · {fruit}", es: "Fruto del Espíritu · {fruit}",
} as const satisfies Record<Lang, string>;

const fruitBlessing = {
  ko: "말씀에 뿌리내린 당신을 축복합니다.\n오늘도 성령의 열매가 삶 속에 자라가길 축복해요.",
  en: "Rooted in God’s Word, may you bear the fruit of the Spirit each day.",
  de: "Bleiben Sie in Gottes Wort verwurzelt. Möge die Frucht des Geistes in Ihrem Leben wachsen.",
  fr: "Puisez vos racines dans la Parole. Que le fruit de l’Esprit grandisse en vous.",
  es: "Que tu vida eche raíces en la Palabra y dé el fruto del Espíritu cada día.",
} as const satisfies Record<Lang, string>;

const fruits = [
  ["love", "fruit_love"], ["peace", "fruit_peace"], ["joy", "fruit_joy"],
  ["goodness", "fruit_goodness"], ["kindness", "fruit_kindness"], ["patience", "fruit_patience"],
  ["faithfulness", "fruit_faithful"], ["gentleness", "fruit_gentle"], ["self_control", "fruit_selfctrl"],
] as const;

export function getQtBadgeStep(key: string, lang: Lang): QTBadgeStep | null {
  const definition = milestones.find(([id]) => id === key);
  if (definition) {
    const [badge, days, img, titleKey] = definition;
    const label = getQtBadgeLabel(days, lang);
    let title = t(titleKey, lang);
    if (lang === "ko") {
      if (badge === "badge_mose") title = "모세 배지를 받았어요!";
      if (badge === "badge_rootsman_bible") title = "루츠맨 성경 배지";
      if (badge === "badge_david") title = "다윗 배지를 받았어요!";
    }
    return { kind: "badge", key, img, label, title, msg: milestoneBlessings[badge][lang] };
  }
  const match = /^fruit_badge_([0-8])$/.exec(key);
  if (!match) return null;
  const index = Number(match[1]);
  const [file, nameKey] = fruits[index];
  const n = (index + 1) * 100;
  const fruit = t(nameKey, lang);
  const title = fruitTitle[lang].replace("{fruit}", fruit);
  const msg = fruitBlessing[lang];
  return { kind: "badge", key, img: "/badge_" + file + ".webp", label: getQtBadgeLabel(n, lang), title, msg };
}

const gardenMessages = [
  "rootsman_msg_1", "rootsman_msg_2", "rootsman_msg_3", "rootsman_msg_4", "rootsman_msg_5", "rootsman_msg_6",
  "rootsman_msg_7", "rootsman_msg_8", "rootsman_msg_9", "rootsman_msg_10", "rootsman_msg_11",
] as const satisfies readonly TKey[];

const arkMessages = [
  "rootsman_ark_msg_1", "rootsman_ark_msg_2", "rootsman_ark_msg_3", "rootsman_ark_msg_4", "rootsman_ark_msg_5",
  "rootsman_ark_msg_6", "rootsman_ark_msg_7", "rootsman_ark_msg_8", "rootsman_ark_msg_9", "rootsman_ark_msg_10",
] as const satisfies readonly TKey[];

function mapText(step: MapStep, avatar: RootsAvatarType, lang: Lang) {
  const { kind, days } = step;
  const cycle = getCurrentRewardMapCycle(days);
  const map = cycle.kind;
  const stage = getRewardMapStage(cycle);
  const n = stage.stageNumber;
  const scene = map === "galilee" ? getGalileeStage(days).number : null;
  const label = scene ? getGalileeJourneyCopy(lang).fallbackTitle : map === "nehemiahWall"
    ? qtRewardText.nehemiahWall[lang] : t(getRewardMapFallbackTitleKey(map), lang);

  if (kind === "map_start" || kind === "map_complete") {
    const complete = kind === "map_complete";
    if (scene) {
      const notice = getGalileeJourneyNotice(lang, days, complete ? "complete" : "start");
      return { label, title: notice.title, msg: notice.message };
    }
    if (!complete) {
      const msg = map === "nehemiahWall" ? getNehemiahWallCopy(lang).startNotice : t(getRewardMapStartSubKey(map), lang);
      return { label, title: t("reward_map_start_title", lang), msg };
    }
    const title = map === "nehemiahWall" ? qtRewardText.wallComplete[lang] :
      map === "peaceArk" ? qtRewardText.arkComplete[lang] : qtRewardText.gardenComplete[lang];
    const msg = map === "garden" && lang === "ko" ? "100일 동안 하나님과 동행한 당신을 축복해요.\n내일부터는 화평의 방주를 함께 지어요."
      : t("reward_map_completion_title", lang);
    return { label: label + " · " + qtRewardText.days[lang].replace("{n}", String(days)), title, msg };
  }

  const title = scene ? getGalileeStageLabel(lang, scene) : map === "nehemiahWall"
    ? getNehemiahWallStageLabel(lang, n) : t(stage.labelKey, lang);
  const msg = scene ? getGalileeStageDescription(lang, scene) : map === "nehemiahWall"
    ? getNehemiahWallStageDescription(lang, n) : t(stage.descKey, lang);
  if (kind === "stage") {
    const milestone = qtRewardText.stage[lang].replace("{n}", String(n));
    return {
      label: scene ? label : label + " · " + milestone,
      title,
      msg: map === "peaceArk" && n === 2 && lang === "ko" ? "차곡차곡 모은 나무로\n방주의 기초를 놓기 시작했어요." : msg,
    };
  }
  if (map === "garden") {
    return {
      label, title: qtRewardText.garden[lang],
      msg: n === 4 && lang === "ko" ? "믿음의 나무가 든든히 자라고 있어요.\n오늘도 함께 정원을 가꿔요."
        : adaptRootsAvatarNameInText(t(gardenMessages[n], lang), avatar),
    };
  }
  if (map === "peaceArk") {
    return {
      label, title: n < 9 ? qtRewardText.peaceArk[lang] : title,
      msg: n === 2 && lang === "ko" ? "오늘도 함께 망치질하며\n방주의 기초를 튼튼하게 다져요."
        : adaptRootsAvatarNameInText(t(arkMessages[n - 1], lang), avatar),
    };
  }
  if (map === "nehemiahWall" && n === 7 && lang === "ko") {
    return { label, title: "성벽을 함께 쌓아요", msg: "무너진 성벽을 다시 세우기 위해\n오늘도 돌을 옮겨요." };
  }
  if (scene === "06" && lang === "ko") {
    return { label, title: "함께 식사하러 가요!", msg: "예수님과 함께 레위의 집에서\n이웃에게 음식을 건네요." };
  }
  return { label, title, msg };
}

export function getQtRewardCopy(step: QTRewardStep, avatar: RootsAvatarType, lang: Lang) {
  if (step.kind === "complete") {
    return {
      label: "", title: t("qt_complete_title", lang),
      msg: lang === "ko" ? "하나님과 동행하는 하루 되세요." : t("qt_complete_blessing", lang).replace(/\s*✨$/, ""),
    };
  }
  if (step.kind === "badge") {
    const title = step.title.replace(/\s+[\p{Extended_Pictographic}\u200d\ufe0f]+$/u, "");
    // The three activity badges can also represent earlier sharing awards.
    // Only the current reflection milestones have a day label.
    const msg = step.label && (step.key === "badge_word_fruit" || step.key === "badge_word_peace" || step.key === "badge_qt_bird")
      ? milestoneBlessings[step.key][lang] : step.msg;
    return { label: step.label, title, msg };
  }
  return mapText(step, avatar, lang);
}
