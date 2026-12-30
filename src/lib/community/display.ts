import type { StoredTranslationBody } from "@/lib/translations/schema";
import type { CanonicalPoem } from "@/lib/translations/units";
import { validateStoredCustomSubmission } from "./validate";

export type SubmissionDisplay = {
  poem: CanonicalPoem;
  body: StoredTranslationBody;
  titleFa: string;
  excerptFa: string[];
  excerptEn: string;
};

export function truncateText(value: string, max: number): string {
  const trimmed = value.trim();
  if (trimmed.length <= max) return trimmed;
  return `${trimmed.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}

export function displayCustomSubmission(
  sourceUnits: unknown,
  translationBody: unknown,
): SubmissionDisplay | null {
  const validated = validateStoredCustomSubmission(sourceUnits, translationBody);
  if (!validated) return null;
  const sourceLines = validated.poem.units.flatMap((unit) => unit.lines);
  const firstUnit = validated.poem.units[0];
  const firstTranslated = firstUnit ? validated.body.units[firstUnit.key] : undefined;
  return {
    poem: validated.poem,
    body: validated.body,
    titleFa: truncateText(sourceLines[0] ?? "", 120),
    excerptFa: sourceLines.slice(0, 2).map((line) => truncateText(line, 180)),
    excerptEn: truncateText(firstTranslated?.lines.join(" / ") ?? "", 220),
  };
}
