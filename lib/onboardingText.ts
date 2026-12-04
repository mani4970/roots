export type OnboardingLanguage = "ko" | "de" | "en" | "fr" | "es";

export type OnboardingSlideText = {
  line1: string;
  line2: string;
  desc: string;
};

export type OnboardingText = {
  slides: readonly [
    OnboardingSlideText,
    OnboardingSlideText,
    OnboardingSlideText,
    OnboardingSlideText,
    OnboardingSlideText,
    OnboardingSlideText,
  ];
  card: {
    reflection: string;
    methods: readonly [string, string, string];
    prayer: string;
    prayerStates: readonly [string, string, string];
    community: string;
    bless: string;
    map: string;
    shop: string;
    hearts: string;
    decorateMap: string;
    decorateCharacter: string;
    prayerMine: string;
  };
  nav: readonly [string, string, string, string, string];
  navSelected: string;
  next: string;
  start: string;
  dialogLabel: string;
  slideLabel: string;
  closingAlt: string;
};

const ONBOARDING_TEXT = {
  "ko": {
    "slides": [
      {
        "line1": "나에게 맞는 방식으로",
        "line2": "말씀을 묵상해요",
        "desc": "오늘의 본문이나 내 QT책으로 편하게 묵상해요."
      },
      {
        "line1": "기도를 남기고,",
        "line2": "함께 기도해요",
        "desc": "기록하며 하나님이 일하심을 기억해요."
      },
      {
        "line1": "말씀으로 받은 은혜를",
        "line2": "함께 나눠요",
        "desc": "다른 사람들과 묵상과 기도를 나누고 서로 축복해요."
      },
      {
        "line1": "매일의 묵상이",
        "line2": "눈에 보이는 성장으로",
        "desc": "묵상할 때마다 성경 이야기 맵이 자라요."
      },
      {
        "line1": "묵상하고 축복하면",
        "line2": "하트가 차곡차곡",
        "desc": "모은 하트로 맵과 캐릭터를 나만의 모습으로 꾸며요."
      },
      {
        "line1": "Christian Roots와 함께",
        "line2": "오늘부터 매일 하나님과 동행해요.",
        "desc": ""
      }
    ],
    "card": {
      "reflection": "내게 맞는 방식으로",
      "methods": [
        "오늘의 본문으로 하기",
        "자유 형식으로 하기",
        "사진으로 기록"
      ],
      "prayer": "기도",
      "prayerStates": [
        "기도 중",
        "중보 기도",
        "기도 응답"
      ],
      "community": "동역자 · 그룹",
      "bless": "서로 축복해요",
      "map": "성경 이야기 맵",
      "shop": "사랑 상점",
      "hearts": "하트",
      "decorateMap": "맵 꾸미기",
      "decorateCharacter": "캐릭터 꾸미기",
      "prayerMine": "나의 기도"
    },
    "nav": [
      "홈",
      "기도",
      "묵상",
      "공동체",
      "프로필"
    ],
    "navSelected": "{tab} 탭 선택",
    "next": "다음",
    "start": "시작하기",
    "dialogLabel": "루츠 시작 안내",
    "slideLabel": "{n}번째 화면 · 전체 {total}장",
    "closingAlt": "예수님과 루츠맨, 루츠우먼"
  },
  "de": {
    "slides": [
      {
        "line1": "Auf Ihre eigene Weise",
        "line2": "Gottes Wort betrachten",
        "desc": "Halten Sie Stille Zeit mit dem Tagesabschnitt oder Ihrem eigenen Andachtsbuch."
      },
      {
        "line1": "Gebete festhalten,",
        "line2": "gemeinsam beten",
        "desc": "Halten Sie Gebete fest und erinnern Sie sich an Gottes Wirken."
      },
      {
        "line1": "Die Gnade aus Gottes Wort",
        "line2": "miteinander teilen",
        "desc": "Teilen Sie Ihre Stille Zeit und Gebete mit anderen und segnen Sie einander."
      },
      {
        "line1": "Mit jeder Stillen Zeit",
        "line2": "wird Wachstum sichtbar",
        "desc": "Mit jeder Stillen Zeit wächst Ihre Karte mit Bibelgeschichten."
      },
      {
        "line1": "Stille Zeit und Segnen",
        "line2": "bringen Ihnen Herzen",
        "desc": "Mit Ihren Herzen gestalten Sie Karte und Figur nach Ihren Wünschen."
      },
      {
        "line1": "Mit Christian Roots",
        "line2": "ab heute täglich mit Gott gehen.",
        "desc": ""
      }
    ],
    "card": {
      "reflection": "Wählen Sie Ihr Format",
      "methods": [
        "Mit dem Tagesabschnitt",
        "Freie Form",
        "Mit Foto festhalten"
      ],
      "prayer": "Gebet",
      "prayerStates": [
        "Im Gebet",
        "Fürbitte",
        "Erhörte Gebete"
      ],
      "community": "Glaubenspartner · Gruppen",
      "bless": "Einander segnen",
      "map": "Karte mit Bibelgeschichten",
      "shop": "Herzenshop",
      "hearts": "Herzen",
      "decorateMap": "Karte gestalten",
      "decorateCharacter": "Figur gestalten",
      "prayerMine": "Meine Gebete"
    },
    "nav": [
      "Startseite",
      "Gebet",
      "Stille Zeit",
      "Gemeinde",
      "Profil"
    ],
    "navSelected": "Tab „{tab}“ ausgewählt",
    "next": "Weiter",
    "start": "Loslegen",
    "dialogLabel": "Roots-Einführung",
    "slideLabel": "Seite {n} von {total}",
    "closingAlt": "Jesus mit Rootsman und Rootswoman"
  },
  "en": {
    "slides": [
      {
        "line1": "In your own way,",
        "line2": "reflect on God's Word",
        "desc": "Reflect with today's passage or your own devotional book."
      },
      {
        "line1": "Write down your prayers",
        "line2": "and pray together",
        "desc": "Keep a record and remember what God has done."
      },
      {
        "line1": "Share the grace",
        "line2": "received through God's Word",
        "desc": "Share reflections and prayers with others and bless one another."
      },
      {
        "line1": "Daily reflection,",
        "line2": "growth you can see",
        "desc": "Your Bible story map grows with each Bible Reflection."
      },
      {
        "line1": "Reflect and bless",
        "line2": "to collect Hearts",
        "desc": "Use your Hearts to decorate your map and customize your character."
      },
      {
        "line1": "With Christian Roots,",
        "line2": "walk with God daily, starting today.",
        "desc": ""
      }
    ],
    "card": {
      "reflection": "Choose your format",
      "methods": [
        "With today's passage",
        "Write freely",
        "Record with a photo"
      ],
      "prayer": "Prayer",
      "prayerStates": [
        "Praying",
        "Intercession",
        "Answered"
      ],
      "community": "Faith partners · Groups",
      "bless": "Bless one another",
      "map": "Bible story map",
      "shop": "Love Shop",
      "hearts": "Hearts",
      "decorateMap": "Decorate your map",
      "decorateCharacter": "Customize your character",
      "prayerMine": "My prayers"
    },
    "nav": [
      "Home",
      "Prayer",
      "Reflection",
      "Community",
      "Profile"
    ],
    "navSelected": "{tab} tab selected",
    "next": "Next",
    "start": "Start",
    "dialogLabel": "Roots introduction",
    "slideLabel": "Slide {n} of {total}",
    "closingAlt": "Jesus with Rootsman and Rootswoman"
  },
  "fr": {
    "slides": [
      {
        "line1": "À votre manière,",
        "line2": "méditez la Parole",
        "desc": "Méditez le passage du jour ou utilisez votre propre guide de méditation."
      },
      {
        "line1": "Notez vos prières,",
        "line2": "priez ensemble",
        "desc": "Notez vos prières pour vous souvenir de l’œuvre de Dieu."
      },
      {
        "line1": "Partagez la grâce",
        "line2": "reçue à travers la Parole",
        "desc": "Partagez vos méditations et prières avec d’autres et bénissez-vous mutuellement."
      },
      {
        "line1": "Vos méditations quotidiennes,",
        "line2": "une croissance qui se voit",
        "desc": "À chaque méditation, votre carte d’histoires bibliques grandit."
      },
      {
        "line1": "Méditez et bénissez :",
        "line2": "vos Cœurs s’accumulent",
        "desc": "Utilisez vos Cœurs pour personnaliser votre carte et votre personnage."
      },
      {
        "line1": "Avec Christian Roots,",
        "line2": "dès aujourd’hui, marchez chaque jour avec Dieu.",
        "desc": ""
      }
    ],
    "card": {
      "reflection": "Choisissez votre format",
      "methods": [
        "Avec le passage du jour",
        "Format libre",
        "Enregistrer avec une photo"
      ],
      "prayer": "Prière",
      "prayerStates": [
        "En prière",
        "Intercession",
        "Prières exaucées"
      ],
      "community": "Partenaires · Groupes",
      "bless": "Bénissez-vous mutuellement",
      "map": "Carte d’histoires bibliques",
      "shop": "Boutique d’amour",
      "hearts": "Cœurs",
      "decorateMap": "Décorer la carte",
      "decorateCharacter": "Personnaliser le personnage",
      "prayerMine": "Mes prières"
    },
    "nav": [
      "Accueil",
      "Prière",
      "Méditation",
      "Communauté",
      "Profil"
    ],
    "navSelected": "Onglet {tab} sélectionné",
    "next": "Suivant",
    "start": "Commencer",
    "dialogLabel": "Présentation de Roots",
    "slideLabel": "Écran {n} sur {total}",
    "closingAlt": "Jésus avec Rootsman et Rootswoman"
  },
  "es": {
    "slides": [
      {
        "line1": "A tu manera,",
        "line2": "medita en la Palabra",
        "desc": "Medita con el pasaje de hoy o con tu propio libro devocional."
      },
      {
        "line1": "Anota tus oraciones",
        "line2": "y ora con otros",
        "desc": "Registra tus oraciones para recordar cómo obra Dios."
      },
      {
        "line1": "Comparte la gracia",
        "line2": "que recibes de la Palabra",
        "desc": "Comparte meditaciones y oraciones con los demás y bendíganse mutuamente."
      },
      {
        "line1": "Meditación diaria,",
        "line2": "crecimiento visible",
        "desc": "Tu mapa de historias bíblicas crece con cada meditación."
      },
      {
        "line1": "Medita y bendice",
        "line2": "para reunir corazones",
        "desc": "Usa tus corazones para decorar tu mapa y personalizar tu personaje."
      },
      {
        "line1": "Con Christian Roots,",
        "line2": "camina cada día con Dios desde hoy.",
        "desc": ""
      }
    ],
    "card": {
      "reflection": "Elige tu formato",
      "methods": [
        "Con el pasaje de hoy",
        "En formato libre",
        "Registrar con una foto"
      ],
      "prayer": "Oración",
      "prayerStates": [
        "En oración",
        "Intercesión",
        "Respondidas"
      ],
      "community": "Compañeros de fe · Grupos",
      "bless": "Bendíganse mutuamente",
      "map": "Mapa de historias bíblicas",
      "shop": "Tienda de corazones",
      "hearts": "Corazones",
      "decorateMap": "Decora tu mapa",
      "decorateCharacter": "Personaliza tu personaje",
      "prayerMine": "Mis oraciones"
    },
    "nav": [
      "Inicio",
      "Oración",
      "Devocional",
      "Comunidad",
      "Perfil"
    ],
    "navSelected": "Pestaña {tab} seleccionada",
    "next": "Siguiente",
    "start": "Comenzar",
    "dialogLabel": "Introducción a Roots",
    "slideLabel": "Pantalla {n} de {total}",
    "closingAlt": "Jesús con Rootsman y Rootswoman"
  }
} as const satisfies Record<OnboardingLanguage, OnboardingText>;

function isOnboardingLanguage(lang: string): lang is OnboardingLanguage {
  return lang === "ko" || lang === "de" || lang === "en" || lang === "fr" || lang === "es";
}

export function getOnboardingText(lang: string): OnboardingText {
  return ONBOARDING_TEXT[isOnboardingLanguage(lang) ? lang : "ko"];
}
