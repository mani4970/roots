// Device-local dates from useChallengeLocalDate. Only the decorative season
// extends into January. Advent eligibility and the January campaign are separate.
export const CHRISTMAS_DAY = "2026-12-25";

export function winterDecorations(localDate: string) {
  const snow = /^\d{4}-\d{2}-\d{2}$/.test(localDate)
    && localDate >= "2026-11-26" && localDate < "2027-02-01";
  return {
    snow,
    star: snow && localDate < "2027-01-01",
    celebrate: localDate === CHRISTMAS_DAY,
  };
}
