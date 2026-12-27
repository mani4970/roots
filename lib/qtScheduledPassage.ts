// The shared calendar follows the Korean numbering. Only these scheduled
// readings overlap the different placements of David and Jonathan's parting.
function samuel(chapter: number, startV: number, endV: number, endChapter = chapter) {
  const cross = chapter !== endChapter;
  return {
    book: "사무엘상",
    chapter: String(chapter), startV: String(startV), endV: String(endV),
    endChapter: String(endChapter), cross,
    ref: `사무엘상 ${chapter}:${startV}-${cross ? endChapter + ":" : ""}${endV}`,
  };
}

const feb23 = samuel(20, 24, 42);
const feb24 = samuel(21, 1, 15);
const feb23HfaBds = samuel(20, 24, 1, 21);
const feb24HfaBds = samuel(21, 2, 16);
const feb23Lsg = samuel(20, 24, 43);

function reading(date: string, version?: number) {
  const hfaOrBds = version === 97 || version === 21;
  if (date === "2027-02-23") return hfaOrBds ? feb23HfaBds : version === 26 ? feb23Lsg : feb23;
  if (date === "2027-02-24") return hfaOrBds ? feb24HfaBds : feb24;
  return null;
}

// A fresh request carries the canonical schedule. A translation switch carries
// the displayed range and its version. Never convert an unrelated passage.
export function scheduledPassageChange(date: string, ref: string, version: number, fromVersion?: number) {
  const from = reading(date, fromVersion);
  if (!from || from.ref !== ref) return null;
  const to = reading(date, version);
  // HFA and Semeur share coordinates. A switch between them, or a
  // restored adjusted passage, still needs a complete response.
  return to === from && from === reading(date) ? null : to;
}

// Require both ends of a corrected reading even if the provider returns HTTP
// 200 with only part of the text. HFA prints 20:37–38 together under 37.
export function checkScheduledVerses(
  range: ReturnType<typeof samuel>,
  version: number,
  verses: { num: string | number; text: string }[],
) {
  const expected: string[] = [];
  for (let chapter = Number(range.chapter); chapter <= Number(range.endChapter); chapter++) {
    const start = chapter === Number(range.chapter) ? Number(range.startV) : 1;
    const end = chapter === Number(range.endChapter) ? Number(range.endV) : 42;
    for (let v = start; v <= end; v++) expected.push(range.cross ? `${chapter}:${v}` : String(v));
  }
  if (version === 97 && range.ref === feb23HfaBds.ref && !verses.some(v => v.num === "20:38")) {
    expected.splice(expected.indexOf("20:38"), 1);
  }
  if (verses.length !== expected.length || verses.some((v, i) => String(v.num) !== expected[i] || !v.text?.trim())) {
    throw new Error("Incomplete scheduled passage");
  }
}
