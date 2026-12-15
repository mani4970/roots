import { BOOK_NAMES, isSelectableBibleTranslationId, TRANSLATION_LANG } from "@/lib/bibleData";

export type YearVersePassage = {
  cardId: number;
  translationId: number;
  /** Added from the receipt, never inferred from the current device date. */
  eventYear?: number;
  title: string;
  text: string;
};

// IDs are permanent. A 2027 claim references a specific entry even after the event.
// Only references and NKRV word boundaries are shipped. Text comes from /api/bible.
type Entry = readonly [
  koreanBook: string, chapter: number, first: number, last: number,
  wordCount: number, ...lineEnds: number[],
];
const DECK: Readonly<Record<number, Entry>> = {
  1: ["이사야", 43, 19, 19, 19, 5, 8, 12, 16],
  2: ["고린도후서", 5, 17, 17, 14, 5, 7, 10],
  3: ["예레미야애가", 3, 22, 23, 13, 4, 7, 10],
  4: ["빌립보서", 1, 6, 6, 13, 6, 11],
  5: ["빌립보서", 3, 13, 14, 32, 3, 8, 11, 16, 20, 25, 28],
  6: ["로마서", 12, 2, 2, 19, 5, 11, 14, 17],
  7: ["잠언", 3, 5, 6, 17, 5, 9, 13],
  8: ["잠언", 16, 3, 3, 9, 4, 6],
  9: ["잠언", 16, 9, 9, 10, 2, 5, 9],
  10: ["시편", 37, 5, 5, 8, 4],
  11: ["시편", 119, 105, 105, 8, 5],
  12: ["마태복음", 6, 33, 33, 14, 3, 8, 12],
  13: ["여호수아", 1, 9, 9, 21, 5, 7, 11, 14, 17],
  14: ["이사야", 41, 10, 10, 26, 2, 6, 8, 12, 16, 20, 23],
  15: ["신명기", 31, 8, 8, 19, 6, 9, 12, 14],
  16: ["이사야", 40, 31, 31, 18, 4, 7, 12, 15],
  17: ["시편", 121, 7, 8, 17, 3, 7, 11, 14],
  18: ["시편", 23, 1, 1, 6, 3],
  19: ["마태복음", 11, 28, 28, 12, 5, 8],
  20: ["요한복음", 14, 27, 27, 23, 3, 8, 12, 17, 21],
  21: ["빌립보서", 4, 6, 7, 28, 4, 9, 12, 15, 19, 21, 24],
  22: ["베드로전서", 5, 7, 7, 9, 5],
  23: ["예레미야", 29, 11, 11, 16, 2, 8, 11, 14],
  24: ["로마서", 8, 28, 28, 16, 2, 5, 8, 11],
  25: ["로마서", 15, 13, 13, 16, 2, 7, 10, 12],
  26: ["스바냐", 3, 17, 17, 25, 3, 6, 10, 13, 16, 19, 23],
  27: ["민수기", 6, 24, 26, 26, 4, 7, 12, 15, 18, 21, 24],
  28: ["데살로니가전서", 5, 16, 18, 15, 2, 5, 7, 11],
  29: ["갈라디아서", 6, 9, 9, 10, 5, 7],
  30: ["고린도전서", 16, 14, 14, 5, 3],
  31: ["야고보서", 1, 5, 5, 15, 5, 9, 13],
  32: ["미가", 6, 8, 8, 23, 2, 7, 11, 14, 16, 20],
  33: ["골로새서", 3, 23, 23, 12, 3, 8],
  34: ["시편", 16, 8, 8, 13, 6, 10],
  35: ["시편", 51, 10, 10, 12, 3, 6],
  36: ["시편", 126, 5, 5, 7, 5],
  37: ["시편", 34, 18, 18, 10, 4, 6, 9],
  38: ["이사야", 58, 11, 11, 25, 4, 10, 14, 19],
  39: ["잠언", 4, 23, 23, 13, 5, 9],
  40: ["하박국", 3, 17, 18, 29, 4, 7, 10, 14, 17, 20, 24, 27],
  41: ["마태복음", 5, 9, 9, 11, 5, 8],
  42: ["요한복음", 8, 12, 12, 16, 4, 7, 10, 13],
  43: ["요한복음", 13, 34, 34, 14, 4, 6, 11],
  44: ["요한복음", 15, 5, 5, 23, 4, 11, 15, 18],
  45: ["로마서", 12, 15, 15, 8, 4],
  46: ["갈라디아서", 5, 22, 23, 18, 3, 6, 10, 13],
  47: ["에베소서", 4, 32, 32, 14, 5, 7, 10],
  48: ["골로새서", 2, 6, 7, 24, 4, 9, 15, 21],
  49: ["골로새서", 4, 2, 2, 6, 2],
  50: ["고린도전서", 15, 58, 58, 23, 4, 7, 14, 19],
};

// The four localized Lamentations samples also have hand-set phrase breaks.
const LAMENTATIONS_BREAKS: Readonly<Record<number, readonly number[]>> = {
  80: [24, 6, 10, 15, 20],
  97: [23, 7, 12, 17],
  21: [29, 5, 11, 14, 18, 23],
  101: [27, 6, 10, 16, 22],
};

export const YEAR_VERSE_LOGO: readonly [string, number, number, number, number] = [
  "M523 -63C437 0 371 26 301 26C222 26 167 -34 158 -129C140 -337 268 -544 416 -544C476 -544 509 -507 522 -428L591 -491C584 -523 576 -539 563 -554C542 -577 505 -591 465 -591C378 -591 281 -540 201 -452C113 -355 68 -222 80 -92C89 11 152 73 247 73C334 73 438 33 519 -33ZM596 9 664 -20 702 -253C712 -260 720 -265 725 -268C749 -285 766 -296 770 -298C833 -334 833 -334 842 -334C848 -334 853 -328 854 -319C856 -305 853 -286 844 -233C825 -120 817 -55 819 -28C821 -15 826 -4 838 15C891 -13 960 -59 1010 -99L1014 -128C936 -79 921 -71 908 -71C899 -71 892 -81 890 -97C888 -124 891 -144 918 -291C935 -388 935 -388 935 -394C934 -404 925 -411 912 -411C890 -411 828 -375 708 -292L730 -426C745 -524 752 -555 763 -580C774 -608 794 -621 821 -621C834 -621 842 -620 882 -612L919 -673C901 -677 893 -678 877 -678C823 -678 795 -663 728 -599C680 -553 674 -536 655 -404ZM1051 10 1125 -19 1175 -304C1206 -330 1228 -339 1255 -339C1277 -339 1291 -331 1311 -308L1333 -403C1314 -409 1305 -411 1295 -411C1276 -411 1257 -402 1232 -383C1219 -373 1207 -363 1194 -354C1189 -349 1182 -344 1176 -340L1183 -400C1182 -406 1176 -411 1169 -411C1156 -411 1072 -368 1014 -332L1014 -305C1069 -333 1070 -334 1083 -334C1096 -334 1103 -327 1104 -313C1105 -299 1099 -253 1091 -209ZM1478 -616C1452 -594 1430 -576 1413 -564C1422 -543 1433 -526 1458 -494C1483 -519 1486 -522 1518 -548C1514 -554 1512 -558 1503 -571C1496 -583 1495 -583 1485 -603ZM1561 -116 1544 -107C1479 -69 1467 -64 1455 -64C1444 -64 1436 -75 1435 -92C1433 -109 1433 -109 1454 -241C1478 -393 1478 -393 1477 -401C1476 -407 1471 -411 1464 -411C1447 -411 1391 -378 1314 -323L1314 -295C1372 -328 1375 -329 1384 -329C1392 -329 1397 -323 1398 -312C1399 -298 1397 -284 1388 -227C1356 -53 1356 -53 1359 -27C1361 -3 1371 13 1386 13C1403 13 1429 0 1479 -34C1497 -46 1515 -58 1533 -71C1541 -76 1548 -81 1559 -88ZM1536 -83C1535 -74 1535 -66 1536 -60C1540 -16 1572 13 1616 13C1648 13 1689 1 1719 -18C1776 -52 1807 -103 1802 -153C1799 -190 1792 -198 1732 -233C1696 -255 1680 -274 1678 -300C1675 -334 1701 -364 1735 -364C1758 -364 1777 -353 1801 -325C1832 -358 1832 -358 1843 -377C1821 -401 1801 -411 1773 -411C1700 -411 1614 -325 1620 -258C1623 -227 1641 -203 1681 -176C1734 -141 1742 -132 1744 -107C1748 -71 1705 -29 1666 -29C1644 -29 1626 -41 1614 -63C1606 -78 1603 -93 1598 -128C1588 -119 1581 -114 1577 -111C1569 -106 1561 -101 1552 -95C1551 -95 1543 -88 1536 -83ZM2172 -126C2100 -80 2069 -64 2055 -64C2042 -64 2024 -89 2022 -111C2021 -125 2021 -128 2035 -223C2038 -241 2041 -260 2043 -279C2044 -282 2046 -298 2047 -307C2081 -308 2112 -310 2146 -312L2181 -341H2053C2056 -364 2058 -371 2059 -386C2061 -396 2066 -423 2075 -477L2079 -503L2063 -494C2057 -492 2049 -488 2039 -483C2032 -479 2024 -476 2017 -472C2013 -470 2009 -468 2003 -466L1998 -425L1991 -377L1986 -341C1977 -340 1971 -340 1968 -340H1944C1942 -340 1937 -340 1929 -339C1925 -336 1921 -333 1920 -333C1917 -331 1912 -326 1902 -318C1900 -317 1896 -312 1888 -307H1912H1958H1980L1974 -263C1947 -86 1947 -86 1950 -54C1953 -22 1977 13 1996 13C2018 13 2082 -28 2172 -101ZM2358 -616C2332 -594 2310 -576 2293 -564C2302 -543 2313 -526 2338 -494C2363 -519 2366 -522 2398 -548C2394 -554 2392 -558 2383 -571C2376 -583 2375 -583 2365 -603ZM2441 -116 2424 -107C2359 -69 2347 -64 2335 -64C2324 -64 2316 -75 2315 -92C2313 -109 2313 -109 2334 -241C2358 -393 2358 -393 2357 -401C2356 -407 2351 -411 2344 -411C2327 -411 2271 -378 2194 -323L2194 -295C2252 -328 2255 -329 2264 -329C2272 -329 2277 -323 2278 -312C2279 -298 2277 -284 2268 -227C2236 -53 2236 -53 2239 -27C2241 -3 2251 13 2266 13C2283 13 2309 0 2359 -34C2377 -46 2395 -58 2413 -71C2421 -76 2428 -81 2439 -88ZM2860 -131C2792 -81 2776 -71 2766 -71C2759 -71 2753 -79 2752 -91C2749 -118 2763 -223 2788 -360C2797 -376 2799 -378 2813 -396C2764 -407 2730 -411 2686 -411C2645 -411 2625 -407 2602 -391C2568 -370 2528 -339 2517 -325C2483 -283 2454 -148 2461 -67C2465 -19 2484 13 2509 13C2531 13 2562 -7 2679 -97C2673 -46 2671 -21 2672 -8C2674 6 2680 13 2690 13C2703 13 2711 9 2778 -38C2810 -61 2827 -74 2862 -101ZM2684 -138C2651 -112 2634 -99 2633 -98C2602 -77 2577 -64 2564 -64C2547 -64 2537 -82 2534 -114C2529 -165 2538 -231 2559 -289C2578 -344 2598 -365 2632 -365C2650 -365 2685 -360 2718 -352C2705 -280 2700 -253 2700 -248C2696 -223 2693 -198 2690 -172C2689 -167 2687 -155 2684 -138ZM2962 -19 3000 -254 3024 -270C3111 -328 3122 -334 3136 -334C3142 -334 3146 -329 3147 -321C3149 -305 3144 -276 3125 -154C3111 -66 3109 -48 3110 -29C3112 -15 3117 -3 3129 16C3173 -4 3239 -48 3304 -100L3308 -128C3217 -72 3210 -69 3200 -69C3190 -69 3183 -79 3181 -96C3179 -123 3181 -140 3211 -299C3228 -388 3228 -388 3228 -394C3227 -405 3219 -411 3207 -411C3185 -411 3182 -409 3080 -343C3042 -318 3018 -302 3007 -294C3013 -329 3022 -390 3021 -398C3020 -406 3015 -411 3007 -411C2996 -411 2931 -376 2857 -330L2854 -304C2915 -333 2919 -334 2928 -334C2935 -334 2940 -328 2941 -320C2943 -298 2932 -218 2915 -125L2899 -44C2898 -37 2894 -18 2890 10ZM3518 -1C3571 0 3571 0 3577 0C3629 0 3719 -2 3749 -4L3819 -42C3797 -43 3776 -43 3776 -43L3718 -44L3687 -45C3790 -158 3795 -167 3815 -295C3829 -295 3835 -289 3844 -261C3903 -81 3938 0 3984 61C4033 125 4095 156 4174 156C4230 156 4263 144 4315 103L4261 42C4234 101 4208 124 4169 124C4121 124 4074 75 4023 -25C3991 -88 3957 -167 3899 -310C3954 -328 3976 -339 4006 -360C4050 -391 4073 -437 4068 -484C4063 -547 4011 -581 3919 -581C3907 -581 3882 -580 3861 -579L3866 -611L3779 -568C3617 -541 3537 -464 3548 -347C3550 -321 3555 -304 3569 -267L3649 -310C3637 -344 3634 -360 3631 -384C3627 -432 3639 -470 3667 -499C3693 -524 3720 -535 3783 -543L3774 -483C3760 -400 3747 -323 3734 -239C3708 -70 3683 -44 3553 -45ZM3856 -551H3888C3949 -551 3977 -528 3982 -473C3987 -422 3964 -375 3925 -349C3896 -331 3873 -324 3819 -318ZM4402 -411C4362 -411 4301 -382 4246 -338C4186 -290 4150 -186 4159 -86C4165 -26 4202 13 4255 13C4283 13 4311 3 4354 -21C4402 -49 4432 -74 4448 -97C4483 -152 4506 -250 4500 -319C4495 -373 4455 -411 4402 -411ZM4354 -364C4394 -364 4423 -326 4428 -265C4432 -222 4423 -171 4403 -122C4379 -65 4346 -34 4308 -34C4267 -34 4238 -71 4232 -128C4222 -244 4284 -364 4354 -364ZM4802 -411C4762 -411 4701 -382 4646 -338C4586 -290 4550 -186 4559 -86C4565 -26 4602 13 4655 13C4683 13 4711 3 4754 -21C4802 -49 4832 -74 4848 -97C4883 -152 4906 -250 4900 -319C4895 -373 4855 -411 4802 -411ZM4754 -364C4794 -364 4823 -326 4828 -265C4832 -222 4823 -171 4803 -122C4779 -65 4746 -34 4708 -34C4667 -34 4638 -71 4632 -128C4622 -244 4684 -364 4754 -364ZM5232 -126C5160 -80 5129 -64 5115 -64C5102 -64 5084 -89 5082 -111C5081 -125 5081 -128 5095 -223C5098 -241 5101 -260 5103 -279C5104 -282 5106 -298 5107 -307C5141 -308 5172 -310 5206 -312L5241 -341H5113C5116 -364 5118 -371 5119 -386C5121 -396 5126 -423 5135 -477L5139 -503L5123 -494C5117 -492 5109 -488 5099 -483C5092 -479 5084 -476 5077 -472C5073 -470 5069 -468 5063 -466L5058 -425L5051 -377L5046 -341C5037 -340 5031 -340 5028 -340H5004C5002 -340 4997 -340 4989 -339C4985 -336 4981 -333 4980 -333C4977 -331 4972 -326 4962 -318C4960 -317 4956 -312 4948 -307H4972H5018H5040L5034 -263C5007 -86 5007 -86 5010 -54C5013 -22 5037 13 5056 13C5078 13 5142 -28 5232 -101ZM5236 -83C5235 -74 5235 -66 5236 -60C5240 -16 5272 13 5316 13C5348 13 5389 1 5419 -18C5476 -52 5507 -103 5502 -153C5499 -190 5492 -198 5432 -233C5396 -255 5380 -274 5378 -300C5375 -334 5401 -364 5435 -364C5458 -364 5477 -353 5501 -325C5532 -358 5532 -358 5543 -377C5521 -401 5501 -411 5473 -411C5400 -411 5314 -325 5320 -258C5323 -227 5341 -203 5381 -176C5434 -141 5442 -132 5444 -107C5448 -71 5405 -29 5366 -29C5344 -29 5326 -41 5314 -63C5306 -78 5303 -93 5298 -128C5288 -119 5281 -114 5277 -111C5269 -106 5261 -101 5252 -95C5251 -95 5243 -88 5236 -83Z",
  61, -694, 5498, 866,
];

export function yearVerseReference(cardId: number, translationId: number) {
  const entry = DECK[cardId];
  if (!Number.isSafeInteger(cardId) || !entry ||
      !Number.isSafeInteger(translationId) || !isSelectableBibleTranslationId(translationId)) {
    throw new Error("Invalid 2027 verse card or edition");
  }
  const [koreanBook, chapter, first, last] = entry;
  const bookIndex = BOOK_NAMES.KO.indexOf(koreanBook);
  const book = BOOK_NAMES[TRANSLATION_LANG[translationId]]?.[bookIndex];
  if (!book) throw new Error("Unknown 2027 verse book");

  // HFA, BDS and LSG number the headings in these two psalms. The YouVersion
  // editions of DELUT and ELB71 use the same markers here as the Korean deck.
  const includesHeading = translationId === 97 || translationId === 21 || translationId === 26;
  const offset = includesHeading && koreanBook === "시편"
    ? (chapter === 51 ? 2 : chapter === 34 ? 1 : 0)
    : 0;
  const startVerse = first + offset;
  const endVerse = last + offset;
  const title = `${book} ${chapter}:${startVerse}` + (endVerse === startVerse ? "" : `–${endVerse}`);
  return { book, chapter, startVerse, endVerse, title };
}

function readVerses(verses: unknown, startVerse: number, endVerse: number, translationId: number) {
  if (!Array.isArray(verses) || !verses.length) throw new Error("Missing card passage");
  let next = startVerse;
  const parts: string[] = [];
  for (const verse of verses) {
    // A licensed publisher may supply a contiguous range in a single row.
    if (typeof verse?.num !== "string" && typeof verse?.num !== "number") {
      throw new Error("Missing card verse number");
    }
    const marker = /^(\d+)(?:[-–](\d+))?$/.exec(String(verse.num));
    const first = Number(marker?.[1]);
    const last = Number(marker?.[2] ?? first);
    if (first !== next || last < first || last > endVerse || typeof verse.text !== "string") {
      throw new Error("Incorrect card verse range");
    }
    let text = verse.text.trim();
    // Discard the BDS poetry delimiter and spacing inserted by inline markup.
    if (translationId === 21) text = text.replace(/╵/g, " ").replace(/\s+/g, " ").trim();
    if (translationId === 80) text = text.replace(/\s+([’']s\b)/g, "$1");
    if (!text) throw new Error("Empty card verse");
    parts.push(text);
    next = last + 1;
  }
  if (next !== endVerse + 1) throw new Error("Incomplete card passage");
  return parts.join(" ");
}

export async function fetchYearVersePassage(
  cardId: number,
  translationId: number,
  signal?: AbortSignal,
): Promise<YearVersePassage> {
  const { book, chapter, startVerse, endVerse, title } = yearVerseReference(cardId, translationId);
  const query = new URLSearchParams({
    book, chapter: String(chapter), startVerse: String(startVerse), endVerse: String(endVerse),
    translation: String(translationId),
  });
  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener("abort", abort, { once: true });
  const timer = setTimeout(abort, 12_000);
  try {
    const response = await fetch(`/api/bible?${query}`, { signal: controller.signal });
    if (!response.ok) throw new Error("Card passage unavailable");
    const data = await response.json();
    if ((data?.version !== String(translationId) && data?.version !== translationId)
      || data.reference !== title.replace("–", "-")) {
      throw new Error("Wrong card passage or edition");
    }
    const text = readVerses(data.verses, startVerse, endVerse, translationId);
    return { cardId, translationId, title, text };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", abort);
  }
}

const FONT = '-apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Noto Sans CJK KR","Malgun Gothic",sans-serif';
const LATIN_FONT = '-apple-system,BlinkMacSystemFont,"Helvetica Neue",Arial,sans-serif';
const WIDTH = 616;
const HEIGHT = 615;
const LEADING = 1.72;

// Prefer balanced lines ending at punctuation. Keep words and French
// punctuation intact and avoid stranding short connectors at the edge.
function wrap(
  g: CanvasRenderingContext2D,
  words: string[],
  size: number,
  maxLines: number,
): string[] | null {
  const n = words.length;
  const widths = words.map(word => g.measureText(word).width);
  const space = g.measureText(" ").width;
  const total = widths.reduce((a, b) => a + b, 0) + space * (n - 1);
  const connector = /^(a|an|the|of|to|in|for|and|de|du|des|el|la|le|los|las|un|une|und|der|die|das|ein|eine)$/i;
  for (let count = Math.max(Math.min(n, 2), Math.ceil(total / WIDTH)); count <= Math.min(n, maxLines); count++) {
    const target = (total - (count - 1) * space) / count;
    const cost = Array.from({ length: count + 1 }, () => Array<number>(n + 1).fill(Infinity));
    const cut = Array.from({ length: count + 1 }, () => Array<number>(n + 1).fill(0));
    cost[0][0] = 0;
    for (let line = 1; line <= count; line++) {
      for (let end = line; end <= n; end++) {
        let width = 0;
        for (let j = end - 1; j >= line - 1; j--) {
          width += widths[j] + (j < end - 1 ? space : 0);
          if (width > WIDTH) break;
          if (!Number.isFinite(cost[line - 1][j])) continue;
          let penalty = (width - target) ** 2;
          if (width < target * 0.49) penalty += target ** 2;
          if (end < n) {
            if (connector.test(words[end - 1]) || /^(것을|내게서|수|줄로|자가|이는|것이|일을|일에)$/.test(words[end])) {
              penalty += size ** 2 * 1.7;
            }
            if (!/[.,;:!?…][”’»]?$/u.test(words[end - 1])) penalty += size ** 2 * 2;
          }
          const candidate = cost[line - 1][j] + penalty;
          if (candidate < cost[line][end]) {
            cost[line][end] = candidate;
            cut[line][end] = j;
          }
        }
      }
    }
    if (!Number.isFinite(cost[count][n])) continue;
    let end = n;
    const lines: string[] = [];
    for (let line = count; line > 0; line--) {
      const start = cut[line][end];
      lines.unshift(words.slice(start, end).join(" "));
      end = start;
    }
    if (lines.every(line => g.measureText(line).width <= WIDTH)) return lines;
  }
  return null;
}

function typeset(g: CanvasRenderingContext2D, passage: YearVersePassage) {
  const { text, cardId, translationId } = passage;
  const korean = TRANSLATION_LANG[translationId] === "KO";
  const family = korean ? FONT : LATIN_FONT;
  const normalSize = korean && text.length < 40 ? 35 : 33;
  const manual = translationId === 92
    ? DECK[cardId].slice(4) as number[]
    : cardId === 3 ? LAMENTATIONS_BREAKS[translationId] : undefined;
  const raw = text.trim().split(/\s+/);
  if (manual && raw.length === manual[0]) {
    const [count, ...ends] = manual;
    const cuts = [0, ...ends, count];
    const lines = cuts.slice(1).map((end, i) => raw.slice(cuts[i], end).join(" "));
    for (let size = normalSize; size >= 24; size--) {
      g.font = `400 ${size}px ${family}`;
      if (lines.length * size * LEADING <= HEIGHT && lines.every(line => g.measureText(line).width <= WIDTH)) {
        return { lines, size };
      }
    }
  }
  const words = text.trim().replace(/\s+([!?:;»])/g, "\u202f$1").split(/[ \n\t\r]+/);
  for (let size = normalSize; size >= 18; size--) {
    g.font = `400 ${size}px ${family}`;
    const lines = wrap(g, words, size, Math.floor(HEIGHT / (size * LEADING)));
    if (lines) return { lines, size };
  }
  throw new Error("Card passage exceeds the available space");
}

let logoPath: Path2D | undefined;

// Keep the exact 760 × 976 artwork and B typography for Home, Profile and the
// 2× export. Browser-only objects are created lazily so import is safe on SSR.
export function paintYearVerse(
  canvas: HTMLCanvasElement,
  passage: YearVersePassage,
  scale = 1,
): HTMLCanvasElement {
  canvas.width = 760 * scale;
  canvas.height = 976 * scale;
  const g = canvas.getContext("2d");
  if (!g) throw new Error("Card canvas unavailable");
  g.scale(scale, scale);
  g.fillStyle = "#fcfaf7";
  g.fillRect(0, 0, 760, 976);
  g.beginPath();
  g.moveTo(41, 20);
  g.arcTo(740, 20, 740, 956, 21);
  g.arcTo(740, 956, 20, 956, 21);
  g.arcTo(20, 956, 20, 20, 21);
  g.arcTo(20, 20, 740, 20, 21);
  g.closePath();
  g.lineWidth = 3.1;
  g.strokeStyle = "#7a8876";
  g.stroke();

  const [path, x, y, w, h] = YEAR_VERSE_LOGO;
  logoPath ??= new Path2D(path);
  g.save();
  g.translate(77, 73);
  g.scale(244 / w, 44 / h);
  g.translate(-x, -y);
  g.fillStyle = "#6d7e6a";
  g.fill(logoPath);
  g.lineWidth = 10;
  g.strokeStyle = g.fillStyle;
  g.stroke(logoPath);
  g.restore();

  g.font = "400 32px " + FONT;
  g.textAlign = "right";
  g.fillStyle = "#778576";
  const year = String(passage.eventYear ?? 2027);
  g.fillText(year, 682, 108);

  const { lines, size } = typeset(g, passage);
  const lead = size * LEADING;
  const gap = Math.min(102, lead * 1.55);
  const textHeight = lead * (lines.length - 1);
  const y0 = Math.min(487 - textHeight / 2, 866 - gap - textHeight);
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = "#2d352e";
  lines.forEach((s, j) => g.fillText(s, 380, y0 + lead * j));
  g.fillStyle = "#687965";
  g.font = "400 26px " + (TRANSLATION_LANG[passage.translationId] === "KO" ? FONT : LATIN_FONT);
  g.fillText(passage.title, 380, y0 + textHeight + gap);
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", `${year} · ${passage.text} — ${passage.title}`);
  canvas.dataset.ref = String(passage.cardId);
  return canvas;
}
