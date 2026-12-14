export type SundaySermonRefParts = {
  isSundaySermon: boolean;
  title: string;
  referenceText: string;
  refs: string[];
};

function splitReferenceText(referenceText: string): string[] {
  const text = referenceText.trim();
  if (!text) return [];
  return text
    .split(/\s*,\s*(?=[^,]+?\s+\d+\s*:\s*\d+)/)
    .map((ref) => ref.trim())
    .filter(Boolean);
}

/**
 * With passages, keep the existing "설교: <title> (<ref>, ...)" format.
 * A title alone is a JSON string immediately after "설교:" (no space).
 * The old writer always inserted a space, even before a quoted title.
 */
export function parseSundaySermonRef(raw?: string | null): SundaySermonRefParts {
  const value = String(raw ?? "").trim();
  if (!value.startsWith("설교:")) {
    return {
      isSundaySermon: false,
      title: "",
      referenceText: value,
      refs: splitReferenceText(value),
    };
  }

  if (value.startsWith('설교:"')) {
    try {
      const title: unknown = JSON.parse(value.slice("설교:".length));
      if (typeof title === "string") {
        return { isSundaySermon: true, title, referenceText: "", refs: [] };
      }
    } catch {
      // Fall through to the legacy plain-text format.
    }
  }

  // Remove exactly the writer's separator. With no title the second space
  // belongs to " (<ref>)", and any spaces inside a title belong to the user.
  const body = value.replace(/^설교: ?/, "");
  const trailingParenthesisStart = body.lastIndexOf(" (");
  const trailingParenthesisText =
    trailingParenthesisStart >= 0 && body.endsWith(")")
      ? body.slice(trailingParenthesisStart + 2, -1).trim()
      : "";
  const hasTrailingBibleRef = /\d+\s*:\s*\d+/.test(trailingParenthesisText)
    && !/^(?:(?:오전|오후|am|pm)\s*)?\d{1,2}:\d{2}(?:\s*(?:am|pm))?$/i.test(trailingParenthesisText);

  const title = hasTrailingBibleRef
    ? body.slice(0, trailingParenthesisStart)
    : body;
  const referenceText = hasTrailingBibleRef ? trailingParenthesisText : "";

  return {
    isSundaySermon: true,
    title,
    referenceText,
    refs: splitReferenceText(referenceText),
  };
}
