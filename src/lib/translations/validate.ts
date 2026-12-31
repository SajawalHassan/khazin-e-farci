import { TranslationGenerationError } from "./gemini";
import type {
  GeminiTranslationResponse,
  StoredTranslationBody,
  StoredTranslationUnit,
} from "./schema";
import { POEM_TRANSLATION_SCHEMA_VERSION } from "./config";
import type { CanonicalPoem } from "./units";

const PERSIAN_SCRIPT = /[\u0600-\u06FF]/;
const SENTENCE_BOUNDARY = /(?<=[.!?])\s+/;

export function countSentences(value: string): number {
  const trimmed = value.trim();
  if (!trimmed) return 0;
  return trimmed.split(SENTENCE_BOUNDARY).filter((part) => part.length > 0).length;
}

export function validateCoupletExplanation(explanation: string, context: string): void {
  if (countSentences(explanation) > 3) {
    throw new TranslationGenerationError(
      "invalid_explanation",
      `Couplet explanation for ${context} exceeds three sentences`,
    );
  }
}

export function validateGeminiTranslation(
  response: GeminiTranslationResponse,
  poem: CanonicalPoem,
): StoredTranslationBody {
  const expectedKeys = poem.units.map((u) => u.key);
  const expectedSet = new Set(expectedKeys);
  const seen = new Set<string>();
  const byKey = new Map<string, GeminiTranslationResponse["couplets"][number]>();

  for (const item of response.couplets) {
    if (!expectedSet.has(item.key) || seen.has(item.key)) {
      throw new TranslationGenerationError("couplet_key_mismatch", "Model returned unexpected or duplicate unit keys");
    }
    seen.add(item.key);
    byKey.set(item.key, item);
  }

  if (seen.size !== expectedSet.size) {
    throw new TranslationGenerationError("missing_couplets", "Model did not translate all units");
  }

  const units: StoredTranslationBody["units"] = {};
  let persianLines = 0;
  let totalLines = 0;

  for (const unit of poem.units) {
    const item = byKey.get(unit.key)!;
    const lines = item.lines;
    if (lines.length !== unit.lines.length) {
      throw new TranslationGenerationError("line_count_mismatch", `Line count mismatch for unit ${unit.key}`);
    }
    if (lines.some((line) => !line.trim())) {
      throw new TranslationGenerationError("empty_line", `Empty line in unit ${unit.key}`);
    }
    for (let i = 0; i < lines.length; i++) {
      totalLines++;
      const trimmed = lines[i].trim();
      if (trimmed === unit.lines[i].trim() || PERSIAN_SCRIPT.test(trimmed)) persianLines++;
    }

    let summary: string | undefined;
    if (unit.summaryFa) {
      const rawSummary = item.summary?.trim();
      if (!rawSummary) {
        throw new TranslationGenerationError(
          "missing_couplet_summary",
          `Model did not translate the summary for unit ${unit.key}`,
        );
      }
      if (rawSummary === unit.summaryFa || PERSIAN_SCRIPT.test(rawSummary)) {
        throw new TranslationGenerationError(
          "untranslated_summary",
          `Summary for unit ${unit.key} appears untranslated`,
        );
      }
      summary = rawSummary;
    }

    const explanation = item.explanation?.trim();
    if (explanation) {
      if (PERSIAN_SCRIPT.test(explanation)) {
        throw new TranslationGenerationError(
          "untranslated_explanation",
          `Explanation for unit ${unit.key} appears untranslated`,
        );
      }
      validateCoupletExplanation(explanation, unit.key);
    }

    const storedLines = lines.map((l) => l.trim());
    const storedUnit: StoredTranslationUnit = { lines: storedLines };
    if (summary) storedUnit.summary = summary;
    if (explanation) storedUnit.explanation = explanation;
    units[unit.key] = storedUnit;
  }

  // Guard against echoing the Persian source back as the "translation".
  if (totalLines > 0 && persianLines / totalLines > 0.3) {
    throw new TranslationGenerationError("untranslated_output", "Translation appears to contain untranslated Persian text");
  }

  const uniqueLines = new Set(Object.values(units).flatMap((u) => u.lines.map((l) => l.toLowerCase())));
  if (units && totalLines >= 4 && uniqueLines.size <= 1) {
    throw new TranslationGenerationError("repetitive_output", "Translation output is suspiciously repetitive");
  }

  return {
    schemaVersion: POEM_TRANSLATION_SCHEMA_VERSION,
    summary: response.summary.trim(),
    summarySource: poem.summarySource,
    units,
  };
}

export function validateStoredTranslation(
  body: unknown,
  poem: CanonicalPoem,
): StoredTranslationBody | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Partial<StoredTranslationBody>;
  if (b.schemaVersion !== POEM_TRANSLATION_SCHEMA_VERSION) return null;
  if (typeof b.summary !== "string" || !b.summary.trim()) return null;
  if (b.summarySource !== poem.summarySource) return null;
  if (!b.units || typeof b.units !== "object") return null;

  const expectedKeys = poem.units.map((u) => u.key);
  const keys = Object.keys(b.units);
  if (keys.length !== expectedKeys.length) return null;

  for (const unit of poem.units) {
    const translated = b.units[unit.key];
    if (!translated || !Array.isArray(translated.lines)) return null;
    if (translated.lines.length !== unit.lines.length) return null;
    if (translated.lines.some((l) => typeof l !== "string" || !l.trim())) return null;
    if (translated.explanation != null) {
      if (
        typeof translated.explanation !== "string" ||
        !translated.explanation.trim() ||
        PERSIAN_SCRIPT.test(translated.explanation) ||
        countSentences(translated.explanation) > 3
      ) {
        return null;
      }
    }
    if (unit.summaryFa !== null) {
      if (typeof translated.summary !== "string" || !translated.summary.trim()) return null;
      if (PERSIAN_SCRIPT.test(translated.summary)) return null;
    }
  }
  return b as StoredTranslationBody;
}
