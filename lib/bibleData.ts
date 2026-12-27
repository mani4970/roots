export const OT_BOOKS = ["창세기","출애굽기","레위기","민수기","신명기","여호수아","사사기","룻기","사무엘상","사무엘하","열왕기상","열왕기하","역대상","역대하","에스라","느헤미야","에스더","욥기","시편","잠언","전도서","아가","이사야","예레미야","예레미야애가","에스겔","다니엘","호세아","요엘","아모스","오바댜","요나","미가","나훔","하박국","스바냐","학개","스가랴","말라기"];
export const NT_BOOKS = ["마태복음","마가복음","누가복음","요한복음","사도행전","로마서","고린도전서","고린도후서","갈라디아서","에베소서","빌립보서","골로새서","데살로니가전서","데살로니가후서","디모데전서","디모데후서","디도서","빌레몬서","히브리서","야고보서","베드로전서","베드로후서","요한일서","요한이서","요한삼서","유다서","요한계시록"];

// 번역본 목록 (하드코딩)
export const TRANSLATIONS = [
  { group: "한국어", items: [
    { id: 92, name: "개역개정" },
    { id: 84, name: "개역한글" },
    { id: 98, name: "새번역" },
    { id: 89, name: "우리말성경" },
    { id: 88, name: "쉬운성경" },
  ]},
  { group: "English", items: [
    { id: 80, name: "NIV" },
    { id: 100, name: "ESV" },
    { id: 62, name: "NASB 1995" },
  ]},
  { group: "Deutsch", items: [
    { id: 97, name: "Hoffnung für alle" },
    { id: 29, name: "Lutherbibel 1912" },
    { id: 27, name: "Elberfelder 1871" },
  ]},
  { group: "Français", items: [
    { id: 21, name: "La Bible du Semeur 2015" },
    { id: 26, name: "Louis Segond 1910" },
  ]},
  { group: "Español", items: [
    { id: 101, name: "NVI" },
  ]},
];

// These translations are no longer selectable because Roots does not currently
// have a secured distribution/source license for them. Keep their IDs/names only
// so historical reflection records can still be labeled without reusing IDs.
const LEGACY_TRANSLATIONS = [
  { id: 24, name: "Jérusalem" },
  { id: 31, name: "Schlachter" },
  { id: 82, name: "NLT" },
  { id: 95, name: "The Message" },
] as const;

export const ALL_TRANSLATIONS = [...TRANSLATIONS.flatMap(g => g.items), ...LEGACY_TRANSLATIONS];
export const SELECTABLE_TRANSLATION_IDS = new Set(TRANSLATIONS.flatMap(group => group.items.map(item => item.id)));

export function isSelectableBibleTranslationId(value: unknown): boolean {
  const parsed = typeof value === "number" ? value : Number(String(value ?? "").trim());
  return Number.isSafeInteger(parsed) && SELECTABLE_TRANSLATION_IDS.has(parsed);
}

// 번역본 ID → 언어 코드
export const TRANSLATION_LANG: Record<number, string> = {
  92:"KO", 84:"KO", 98:"KO", 88:"KO", 89:"KO",
  80:"EN", 100:"EN", 62:"EN", 82:"EN", 95:"EN",
  29:"DE", 27:"DE", 97:"DE", 31:"DE",
  21:"FR", 26:"FR", 24:"FR",
  101:"ES",
};

// 언어별 책 이름 (구약 39권 + 신약 27권)
export const BOOK_NAMES: Record<string, string[]> = {
  KO: ["창세기","출애굽기","레위기","민수기","신명기","여호수아","사사기","룻기","사무엘상","사무엘하","열왕기상","열왕기하","역대상","역대하","에스라","느헤미야","에스더","욥기","시편","잠언","전도서","아가","이사야","예레미야","예레미야애가","에스겔","다니엘","호세아","요엘","아모스","오바댜","요나","미가","나훔","하박국","스바냐","학개","스가랴","말라기","마태복음","마가복음","누가복음","요한복음","사도행전","로마서","고린도전서","고린도후서","갈라디아서","에베소서","빌립보서","골로새서","데살로니가전서","데살로니가후서","디모데전서","디모데후서","디도서","빌레몬서","히브리서","야고보서","베드로전서","베드로후서","요한일서","요한이서","요한삼서","유다서","요한계시록"],
  EN: ["Genesis","Exodus","Leviticus","Numbers","Deuteronomy","Joshua","Judges","Ruth","1 Samuel","2 Samuel","1 Kings","2 Kings","1 Chronicles","2 Chronicles","Ezra","Nehemiah","Esther","Job","Psalms","Proverbs","Ecclesiastes","Song of Solomon","Isaiah","Jeremiah","Lamentations","Ezekiel","Daniel","Hosea","Joel","Amos","Obadiah","Jonah","Micah","Nahum","Habakkuk","Zephaniah","Haggai","Zechariah","Malachi","Matthew","Mark","Luke","John","Acts","Romans","1 Corinthians","2 Corinthians","Galatians","Ephesians","Philippians","Colossians","1 Thessalonians","2 Thessalonians","1 Timothy","2 Timothy","Titus","Philemon","Hebrews","James","1 Peter","2 Peter","1 John","2 John","3 John","Jude","Revelation"],
  DE: ["1. Mose","2. Mose","3. Mose","4. Mose","5. Mose","Josua","Richter","Rut","1. Samuel","2. Samuel","1. Könige","2. Könige","1. Chronik","2. Chronik","Esra","Nehemia","Ester","Hiob","Psalmen","Sprüche","Prediger","Hoheslied","Jesaja","Jeremia","Klagelieder","Hesekiel","Daniel","Hosea","Joel","Amos","Obadja","Jona","Micha","Nahum","Habakuk","Zefanja","Haggai","Sacharja","Maleachi","Matthäus","Markus","Lukas","Johannes","Apostelgeschichte","Römer","1. Korinther","2. Korinther","Galater","Epheser","Philipper","Kolosser","1. Thessalonicher","2. Thessalonicher","1. Timotheus","2. Timotheus","Titus","Philemon","Hebräer","Jakobus","1. Petrus","2. Petrus","1. Johannes","2. Johannes","3. Johannes","Judas","Offenbarung"],
  FR: ["Genèse","Exode","Lévitique","Nombres","Deutéronome","Josué","Juges","Ruth","1 Samuel","2 Samuel","1 Rois","2 Rois","1 Chroniques","2 Chroniques","Esdras","Néhémie","Esther","Job","Psaumes","Proverbes","Ecclésiaste","Cantique","Ésaïe","Jérémie","Lamentations","Ézéchiel","Daniel","Osée","Joël","Amos","Abdias","Jonas","Michée","Nahum","Habacuc","Sophonie","Aggée","Zacharie","Malachie","Matthieu","Marc","Luc","Jean","Actes","Romains","1 Corinthiens","2 Corinthiens","Galates","Éphésiens","Philippiens","Colossiens","1 Thessaloniciens","2 Thessaloniciens","1 Timothée","2 Timothée","Tite","Philémon","Hébreux","Jacques","1 Pierre","2 Pierre","1 Jean","2 Jean","3 Jean","Jude","Apocalypse"],
  ES: ["Génesis","Éxodo","Levítico","Números","Deuteronomio","Josué","Jueces","Rut","1 Samuel","2 Samuel","1 Reyes","2 Reyes","1 Crónicas","2 Crónicas","Esdras","Nehemías","Ester","Job","Salmos","Proverbios","Eclesiastés","Cantares","Isaías","Jeremías","Lamentaciones","Ezequiel","Daniel","Oseas","Joel","Amós","Abdías","Jonás","Miqueas","Nahúm","Habacuc","Sofonías","Hageo","Zacarías","Malaquías","Mateo","Marcos","Lucas","Juan","Hechos","Romanos","1 Corintios","2 Corintios","Gálatas","Efesios","Filipenses","Colosenses","1 Tesalonicenses","2 Tesalonicenses","1 Timoteo","2 Timoteo","Tito","Filemón","Hebreos","Santiago","1 Pedro","2 Pedro","1 Juan","2 Juan","3 Juan","Judas","Apocalipsis"],
};

// 성경 66권 장별 최대 절수 데이터
export const BIBLE_CHAPTERS: Record<string, number[]> = {"창세기": [31, 25, 24, 26, 32, 22, 24, 22, 29, 32, 32, 20, 18, 24, 21, 16, 27, 33, 38, 18, 34, 24, 20, 67, 34, 35, 46, 22, 35, 43, 55, 32, 20, 31, 29, 43, 36, 30, 23, 23, 57, 38, 34, 34, 28, 34, 31, 22, 33, 26], "출애굽기": [22, 25, 22, 31, 23, 30, 25, 32, 35, 29, 10, 51, 22, 31, 27, 36, 16, 27, 25, 26, 36, 31, 33, 18, 40, 37, 21, 43, 46, 38, 18, 35, 23, 35, 35, 38, 29, 31, 43, 38], "레위기": [17, 16, 17, 35, 19, 30, 38, 36, 24, 20, 47, 8, 59, 57, 33, 34, 16, 30, 37, 27, 24, 33, 44, 23, 55, 46, 34], "민수기": [54, 34, 51, 49, 31, 27, 89, 26, 23, 36, 35, 16, 33, 45, 41, 50, 13, 32, 22, 29, 35, 41, 30, 25, 18, 65, 23, 31, 40, 16, 54, 42, 56, 29, 34, 13], "신명기": [46, 37, 29, 49, 33, 25, 26, 20, 29, 22, 32, 32, 18, 29, 23, 22, 20, 22, 21, 20, 23, 30, 25, 22, 19, 19, 26, 68, 29, 20, 30, 52, 29, 12], "여호수아": [18, 24, 17, 24, 15, 27, 26, 35, 27, 43, 23, 24, 33, 15, 63, 10, 18, 28, 51, 9, 45, 34, 16, 33], "사사기": [36, 23, 31, 24, 31, 40, 25, 35, 57, 18, 40, 15, 25, 20, 20, 31, 13, 31, 30, 48, 25], "룻기": [22, 23, 18, 22], "사무엘상": [28, 36, 21, 22, 12, 21, 17, 22, 27, 27, 15, 25, 23, 52, 35, 23, 58, 30, 24, 42, 15, 23, 29, 22, 44, 25, 12, 25, 11, 31, 13], "사무엘하": [27, 32, 39, 12, 25, 23, 29, 18, 13, 19, 27, 31, 39, 33, 37, 23, 29, 33, 43, 26, 22, 51, 39, 25], "열왕기상": [53, 46, 28, 34, 18, 38, 51, 66, 28, 29, 43, 33, 34, 31, 34, 34, 24, 46, 21, 43, 29, 53], "열왕기하": [18, 25, 27, 44, 27, 33, 20, 29, 37, 36, 21, 21, 25, 29, 38, 20, 41, 37, 37, 21, 26, 20, 37, 20, 30], "역대상": [54, 55, 24, 43, 26, 81, 40, 40, 44, 14, 47, 40, 14, 17, 29, 43, 27, 17, 19, 8, 30, 19, 32, 31, 31, 32, 34, 21, 30], "역대하": [17, 18, 17, 22, 14, 42, 22, 18, 31, 19, 23, 16, 22, 15, 19, 14, 19, 34, 11, 37, 20, 12, 21, 27, 28, 23, 9, 27, 36, 27, 21, 33, 25, 33, 27, 23], "에스라": [11, 70, 13, 24, 17, 22, 28, 36, 15, 44], "느헤미야": [11, 20, 32, 23, 19, 19, 73, 18, 38, 39, 36, 47, 31], "에스더": [22, 23, 15, 17, 14, 14, 10, 17, 32, 3], "욥기": [22, 13, 26, 21, 27, 30, 21, 22, 35, 22, 20, 25, 28, 22, 35, 22, 16, 21, 29, 29, 34, 30, 17, 25, 6, 14, 23, 28, 25, 31, 40, 22, 33, 37, 16, 33, 24, 41, 30, 24, 34, 17], "시편": [6, 12, 8, 8, 12, 10, 17, 9, 20, 18, 7, 8, 6, 7, 5, 11, 15, 50, 14, 9, 13, 31, 6, 10, 22, 12, 14, 9, 11, 12, 24, 11, 22, 22, 28, 12, 40, 22, 13, 17, 13, 11, 5, 26, 17, 11, 9, 14, 20, 23, 19, 9, 6, 7, 23, 13, 11, 11, 17, 12, 8, 12, 11, 10, 13, 20, 7, 35, 36, 5, 24, 20, 28, 23, 10, 12, 20, 72, 13, 19, 16, 8, 18, 12, 13, 17, 7, 18, 52, 17, 16, 15, 5, 23, 11, 13, 12, 9, 9, 5, 8, 28, 22, 35, 45, 48, 43, 13, 31, 7, 10, 10, 9, 8, 18, 19, 2, 29, 176, 7, 8, 9, 4, 8, 5, 6, 5, 6, 8, 8, 3, 18, 3, 3, 21, 26, 9, 8, 24, 13, 10, 7, 12, 15, 21, 10, 20, 14, 9, 6], "잠언": [33, 22, 35, 27, 23, 35, 27, 36, 18, 32, 31, 28, 25, 35, 33, 33, 28, 24, 29, 30, 31, 29, 35, 34, 28, 28, 27, 28, 27, 33, 31], "전도서": [18, 26, 22, 16, 20, 12, 29, 17, 18, 20, 10, 14], "아가": [17, 17, 11, 16, 16, 13, 13, 14], "이사야": [31, 22, 26, 6, 30, 13, 25, 22, 21, 34, 16, 6, 22, 32, 9, 14, 14, 7, 25, 6, 17, 25, 18, 23, 12, 21, 13, 29, 24, 33, 9, 20, 24, 17, 10, 22, 38, 22, 8, 31, 29, 25, 28, 28, 25, 13, 15, 22, 26, 11, 23, 15, 12, 17, 13, 12, 21, 14, 21, 22, 11, 12, 19, 12, 25, 24], "예레미야": [19, 37, 25, 31, 31, 30, 34, 22, 26, 25, 23, 17, 27, 22, 21, 21, 27, 23, 15, 18, 14, 30, 40, 10, 38, 24, 22, 17, 32, 24, 40, 44, 26, 22, 19, 32, 21, 28, 18, 16, 18, 22, 13, 30, 5, 28, 7, 47, 39, 46, 64, 34], "예레미야애가": [22, 22, 66, 22, 22], "에스겔": [28, 10, 27, 17, 17, 14, 27, 18, 11, 22, 25, 28, 23, 23, 8, 63, 24, 32, 14, 49, 32, 31, 49, 27, 17, 21, 36, 26, 21, 26, 18, 32, 33, 31, 15, 38, 28, 23, 29, 49, 26, 20, 27, 31, 25, 24, 23, 35], "다니엘": [21, 49, 30, 37, 31, 28, 28, 27, 27, 21, 45, 13], "호세아": [11, 23, 5, 19, 15, 11, 16, 14, 17, 15, 12, 14, 16, 9], "요엘": [20, 32, 21], "아모스": [15, 16, 15, 13, 27, 14, 17, 14, 15], "오바댜": [21], "요나": [17, 10, 10, 11], "미가": [16, 13, 12, 13, 15, 16, 20], "나훔": [15, 13, 19], "하박국": [17, 20, 19], "스바냐": [18, 15, 20], "학개": [15, 23], "스가랴": [21, 13, 10, 14, 11, 15, 14, 23, 17, 12, 17, 14, 9, 21], "말라기": [14, 17, 18, 6], "마태복음": [25, 23, 17, 25, 48, 34, 29, 34, 38, 42, 30, 50, 58, 36, 39, 28, 27, 35, 30, 34, 46, 46, 39, 51, 46, 75, 66, 20], "마가복음": [45, 28, 35, 41, 43, 56, 37, 38, 50, 52, 33, 44, 37, 72, 47, 20], "누가복음": [80, 52, 38, 44, 39, 49, 50, 56, 62, 42, 54, 59, 35, 35, 32, 31, 37, 43, 48, 47, 38, 71, 56, 53], "요한복음": [51, 25, 36, 54, 47, 71, 53, 59, 41, 42, 57, 50, 38, 31, 27, 33, 26, 40, 42, 31, 25], "사도행전": [26, 47, 26, 37, 42, 15, 60, 40, 43, 48, 30, 25, 52, 28, 41, 40, 34, 28, 41, 38, 40, 30, 35, 27, 27, 32, 44, 31], "로마서": [32, 29, 31, 25, 21, 23, 25, 39, 33, 21, 36, 21, 14, 23, 33, 27], "고린도전서": [31, 16, 23, 21, 13, 20, 40, 13, 27, 33, 34, 31, 13, 40, 58, 24], "고린도후서": [24, 17, 18, 18, 21, 18, 16, 24, 15, 18, 33, 21, 13], "갈라디아서": [24, 21, 29, 31, 26, 18], "에베소서": [23, 22, 21, 32, 33, 24], "빌립보서": [30, 30, 21, 23], "골로새서": [29, 23, 25, 18], "데살로니가전서": [10, 20, 13, 18, 28], "데살로니가후서": [12, 17, 18], "디모데전서": [20, 15, 16, 16, 25, 21], "디모데후서": [18, 26, 17, 22], "디도서": [16, 15, 15], "빌레몬서": [25], "히브리서": [14, 18, 19, 16, 14, 20, 28, 13, 28, 39, 40, 29, 25], "야고보서": [27, 26, 18, 17, 20], "베드로전서": [25, 25, 22, 19, 14], "베드로후서": [21, 22, 18], "요한일서": [10, 29, 24, 21, 21], "요한이서": [13], "요한삼서": [15], "유다서": [25], "요한계시록": [20, 29, 22, 11, 14, 17, 17, 13, 21, 11, 19, 17, 18, 20, 8, 21, 18, 24, 21, 15, 27, 21]};

const TRANSLATION_MAX_VERSE_OVERRIDES: Record<number, Record<string, Record<number, number>>> = {
  97: { "사무엘상": { 21: 16 } }, // HFA
  21: { "사무엘상": { 21: 16 } }, // Semeur
  26: { "사무엘상": { 20: 43 } }, // Louis Segond
  89: {
    "아가": { 6: 14 },
  },
  84: {
    "사무엘상": { 30: 30 },
    "시편": { 72: 19 },
  },
  98: {
    "에스겔": { 15: 7 },
  },
};

const TRANSLATION_OMITTED_VERSES: Record<number, Record<string, Record<number, readonly number[]>>> = {
  92: {
    "사도행전": { 24: [7] },
  },
  98: {
    "마태복음": { 17: [21], 18: [11], 23: [14] },
    "마가복음": { 9: [44, 46], 11: [26], 15: [28] },
    "누가복음": { 17: [36], 23: [17] },
    "사도행전": { 8: [37], 15: [34], 24: [7], 28: [29] },
    "로마서": { 16: [24] },
  },
  101: {
    "마태복음": { 17: [21], 18: [11], 23: [14] },
    "마가복음": { 7: [16], 9: [44, 46], 11: [26], 15: [28] },
    "누가복음": { 17: [36], 23: [17] },
    "요한복음": { 5: [4] },
    "사도행전": { 8: [37], 15: [34], 24: [7], 28: [29] },
    "로마서": { 16: [24] },
  },
};

export function getBibleChapterMaxVerse(
  koreanBookName: string,
  chapter: number | string,
  translationId: number,
) {
  const chapterNumber = Number(chapter);
  if (!Number.isSafeInteger(chapterNumber) || chapterNumber < 1) return 176;

  return (
    TRANSLATION_MAX_VERSE_OVERRIDES[translationId]?.[koreanBookName]?.[chapterNumber] ??
    BIBLE_CHAPTERS[koreanBookName]?.[chapterNumber - 1] ??
    176
  );
}

export function getBibleVerseNumbers(
  koreanBookName: string,
  chapter: number | string,
  translationId: number,
) {
  const chapterNumber = Number(chapter);
  const maxVerse = getBibleChapterMaxVerse(koreanBookName, chapterNumber, translationId);
  const omitted = new Set(
    TRANSLATION_OMITTED_VERSES[translationId]?.[koreanBookName]?.[chapterNumber] ?? [],
  );

  return Array.from({ length: maxVerse }, (_, index) => index + 1)
    .filter((verse) => !omitted.has(verse));
}
