import { BOOK_NAMES } from "./bibleBooks";

export type KeyVerseSource = {
  num: number | string;
  text: string;
  id?: string;
  reference?: string;
};

type KeyVersePassage = { book: string; chapter: string; ref?: string };

const SHORT_KOREAN_BOOKS: Record<string, string> = {
  "창": "창세기", "출": "출애굽기", "레": "레위기", "민": "민수기", "신": "신명기",
  "수": "여호수아", "삿": "사사기", "룻": "룻기", "삼상": "사무엘상", "삼하": "사무엘하",
  "왕상": "열왕기상", "왕하": "열왕기하", "대상": "역대상", "대하": "역대하", "스": "에스라",
  "느": "느헤미야", "에": "에스더", "욥": "욥기", "시": "시편", "잠": "잠언",
  "전": "전도서", "아": "아가", "사": "이사야", "렘": "예레미야", "애": "예레미야애가",
  "겔": "에스겔", "단": "다니엘", "호": "호세아", "욜": "요엘", "암": "아모스",
  "옵": "오바댜", "욘": "요나", "미": "미가", "나": "나훔", "합": "하박국",
  "습": "스바냐", "학": "학개", "슥": "스가랴", "말": "말라기",
  "마": "마태복음", "막": "마가복음", "눅": "누가복음", "요": "요한복음",
  "행": "사도행전", "롬": "로마서", "고전": "고린도전서", "고후": "고린도후서",
  "갈": "갈라디아서", "엡": "에베소서", "빌": "빌립보서", "골": "골로새서",
  "살전": "데살로니가전서", "살후": "데살로니가후서", "딤전": "디모데전서", "딤후": "디모데후서",
  "딛": "디도서", "몬": "빌레몬서", "빌레몬": "빌레몬서", "히": "히브리서", "약": "야고보서",
  "벧전": "베드로전서", "벧후": "베드로후서", "요일": "요한일서", "요이": "요한이서",
  "요삼": "요한삼서", "유": "유다서", "계": "요한계시록",
};

function normalizedBookName(book: string) {
  const clean = book.normalize("NFKC").replace(/\s+/g, " ").trim();
  return (SHORT_KOREAN_BOOKS[clean] ?? clean).toLocaleLowerCase();
}

/** A verse's identity does not depend on its containing range or display language. */
export function createKeyVerseSource(passage: KeyVersePassage, verse: { num: number | string; text: string }): KeyVerseSource {
  const num = String(verse.num).trim();
  const parts = num.match(/^(?:(\d+):)?(\d+)(?:[-–](\d+))?$/);
  const passageRef = String(passage.ref ?? "").trim().match(/^(.+?)\s+(\d+):/);
  // The saved range describes the displayed text; selector coordinates may
  // already point at the next passage while the user is still choosing it.
  const book = (passageRef?.[1] || String(passage.book ?? "").replace(/\s+/g, " ").trim()).trim();
  const chapter = Number(parts?.[1] ?? passageRef?.[2] ?? String(passage.chapter ?? "").trim());
  if (!parts || !book || !Number.isSafeInteger(chapter) || chapter < 1) return { num, text: String(verse.text) };

  const normalizedBook = normalizedBookName(SHORT_KOREAN_BOOKS[book] ?? book);
  let bookIndex = -1;
  for (const names of Object.values(BOOK_NAMES)) {
    bookIndex = names.findIndex(name => normalizedBookName(name) === normalizedBook);
    if (bookIndex >= 0) break;
  }
  const start = Number(parts[2]);
  const end = parts[3] ? Number(parts[3]) : start;
  const verseNumber = end === start ? String(start) : `${start}-${end}`;
  return {
    num,
    text: String(verse.text),
    id: `${bookIndex >= 0 ? bookIndex + 1 : `book:${encodeURIComponent(normalizedBook)}`}|${chapter}|${verseNumber}`,
    reference: `${book} ${chapter}:${verseNumber}`,
  };
}

export function keyVerseSourceId(source: KeyVerseSource): string {
  return String(source.id ?? source.num).trim();
}

/** Numeric book/chapter/verse order, including bridge IDs such as 20:22-23. */
export function compareKeyVerseIds(a: string, b: string): number {
  const parts = (id: string) => {
    const qualified = id.match(/^(\d+)\|(\d+)\|(\d+)(?:[-–](\d+))?$/);
    if (qualified) return [Number(qualified[1]), Number(qualified[2]), Number(qualified[3]), Number(qualified[4] ?? qualified[3])];
    const match = id.match(/^(?:(\d+):)?(\d+)(?:[-–](\d+))?$/);
    return match ? [0, Number(match[1] ?? 0), Number(match[2]), Number(match[3] ?? match[2])] : null;
  };
  const left = parts(a);
  const right = parts(b);
  if (!left || !right) return a.localeCompare(b, undefined, { numeric: true });
  return left[0] - right[0] || left[1] - right[1] || left[2] - right[2] || left[3] - right[3];
}

function chapterVerseReference(source: KeyVerseSource): string | null {
  const parts = keyVerseSourceId(source).match(/^[^|]+\|(\d+)\|(\d+(?:-\d+)?)$/);
  return source.reference && parts ? `${parts[1]}:${parts[2]}` : null;
}

function verseOnlyReference(source: KeyVerseSource): string | null {
  const parts = keyVerseSourceId(source).match(/^[^|]+\|\d+\|(\d+(?:-\d+)?)$/);
  return source.reference && parts ? parts[1] : null;
}

function sourceText(source: KeyVerseSource, sources: readonly KeyVerseSource[]) {
  // Display follows the complete passage selection, while identities always
  // retain book/chapter/verse coordinates for independent selection. One
  // chapter keeps the original verse-only label; only multiple chapters need
  // chapter:verse, and only multiple books need the book name.
  const books = new Set(sources.map(item =>
    keyVerseSourceId(item).match(/^([^|]+)\|\d+\|\d+(?:-\d+)?$/)?.[1],
  ).filter(Boolean));
  const chapters = new Set(sources.map(item =>
    keyVerseSourceId(item).match(/^([^|]+\|\d+)\|\d+(?:-\d+)?$/)?.[1],
  ).filter(Boolean));
  const reference = books.size === 1
    ? (chapters.size === 1 ? verseOnlyReference(source) : chapterVerseReference(source)) || source.reference
    : source.reference;
  return `${reference || String(source.num).trim()} ${source.text}`;
}

function referencedSourceTexts(source: KeyVerseSource) {
  const references = new Set([source.reference || String(source.num).trim()]);
  const chapterVerse = chapterVerseReference(source);
  if (chapterVerse) references.add(chapterVerse);
  const verseOnly = verseOnlyReference(source);
  if (verseOnly) references.add(verseOnly);
  const parts = keyVerseSourceId(source).match(/^(\d+)\|(\d+)\|(\d+(?:-\d+)?)$/);
  if (source.reference && parts) {
    // A book label may change language while the exact quoted text stays the
    // same. Its canonical coordinates still identify the same source.
    const bookIndex = Number(parts[1]) - 1;
    for (const names of Object.values(BOOK_NAMES)) {
      if (names[bookIndex]) references.add(`${names[bookIndex]} ${parts[2]}:${parts[3]}`);
    }
  }
  return [...references].map(reference => `${reference} ${source.text}`);
}

/**
 * A saved plain-number quote can be assigned only when one actual verse owns
 * that exact text. Never guess its book/chapter from a shared verse number.
 */
function sourceCandidates(sources: readonly KeyVerseSource[]) {
  const forms = new Map<string, Set<string>>();
  for (const source of sources) {
    const id = keyVerseSourceId(source);
    if (!id) continue;
    const variants = referencedSourceTexts(source);
    if (source.reference) variants.push(`${String(source.num).trim()} ${source.text}`);
    for (const text of variants) {
      const owners = forms.get(text) ?? new Set<string>();
      owners.add(id);
      forms.set(text, owners);
    }
  }
  const candidates = new Map<string, string[][]>();
  for (const [text, owners] of forms) {
    if (owners.size !== 1) continue;
    const id = owners.values().next().value!;
    const variants = candidates.get(id) ?? [];
    variants.push(text.split("\n"));
    candidates.set(id, variants);
  }
  return candidates;
}

function exactBlockAt(lines: string[], block: string[], start: number, owned?: Set<number>) {
  return block.every((line, offset) => !owned?.has(start + offset) && lines[start + offset] === line);
}

/** Restore only exact source quotations; numbered notes and edits remain text. */
export function getSelectedKeyVerseIds(current: string, sources: readonly KeyVerseSource[]): string[] {
  const lines = current.split("\n");
  const selected: string[] = [];
  for (const [id, variants] of sourceCandidates(sources)) {
    if (variants.some(block => {
      for (let start = 0; start <= lines.length - block.length; start++) {
        if (exactBlockAt(lines, block, start)) return true;
      }
      return false;
    })) selected.push(id);
  }
  return selected.sort(compareKeyVerseIds);
}

/**
 * Only exact, selected source text belongs to the automatic block. Everything
 * else (including edited verses and numbered notes) remains user-authored text.
 * No trimming: leading/trailing spaces and blank lines in notes are retained.
 */
export function toggleKeyVerseText(
  current: string,
  selectedIds: readonly string[],
  clicked: KeyVerseSource,
  sources: readonly KeyVerseSource[],
): string {
  const clickedId = keyVerseSourceId(clicked);
  if (!clickedId) return current;
  const selected = new Set(selectedIds);
  const lines = current.split("\n");
  const ownedIndexes = new Set<number>();
  const automatic = new Map<string, string>();
  const candidates = sourceCandidates([...sources, clicked]);

  for (const id of selected) {
    const versions = candidates.get(id) ?? [];
    // Prefer the last matching occurrence: automatic verses are below notes.
    let foundStart = -1;
    let foundLines: string[] = [];
    for (const version of versions) {
      for (let start = lines.length - version.length; start >= 0; start--) {
        if (exactBlockAt(lines, version, start, ownedIndexes)) {
          if (start > foundStart || (start === foundStart && version.length > foundLines.length)) {
            foundStart = start;
            foundLines = version;
          }
          break;
        }
      }
    }
    if (foundStart < 0) continue;
    foundLines.forEach((_, offset) => ownedIndexes.add(foundStart + offset));
    automatic.set(id, foundLines.join("\n"));
  }

  if (selected.has(clickedId)) automatic.delete(clickedId);
  else automatic.set(clickedId, sourceText(clicked, [...sources, clicked]));

  const manual = lines.filter((_, index) => !ownedIndexes.has(index)).join("\n");
  const ordered = [...automatic.entries()]
    .sort(([a], [b]) => compareKeyVerseIds(a, b))
    .map(([, text]) => text).join("\n");
  return manual && ordered ? `${manual}\n${ordered}` : manual || ordered;
}
