import { TranslationGenerationError } from "@/lib/translations/gemini";
import type { GeminiTranslationResponse, StoredTranslationBody } from "@/lib/translations/schema";
import type { CanonicalPoem } from "@/lib/translations/units";
import { validateGeminiTranslation, validateStoredTranslation } from "@/lib/translations/validate";
import type { GeminiCustomTranslationResponse, TranscriptionResponse } from "./schema";
import { normalizeStoredCustomUnits, buildCustomCanonicalPoem } from "./parser";

const PERSIAN_SCRIPT = /[\u0600-\u06FF]/;

export function hasPersianScript(text: string): boolean {
  return PERSIAN_SCRIPT.test(text);
}

export function validateCustomTranslationResponse(
  response: GeminiCustomTranslationResponse,
  poem: CanonicalPoem,
): StoredTranslationBody {
  if (!response.appropriate) {
    throw new TranslationGenerationError(
      "inappropriate_content",
      response.rejectionReason || "Content is not appropriate for this feature",
      false,
    );
  }
  if (!response.summary || !response.couplets) {
    throw new TranslationGenerationError(
      "invalid_translation_shape",
      "Appropriate response is missing summary or couplets",
    );
  }
  const compatible: GeminiTranslationResponse = {
    summary: response.summary,
    couplets: response.couplets.map(({ key, lines }) => ({ key, lines })),
  };
  return validateGeminiTranslation(compatible, poem);
}

export type TranscriptionValidation =
  | { ok: true; text: string; hasPersianText: true }
  | { ok: false; reason: "no_persian_text" };

/** No legible Persian text is a content rejection; malformed output is handled elsewhere. */
export function validateTranscriptionResponse(response: TranscriptionResponse): TranscriptionValidation {
  const text = response.text.replace(/\r\n?/g, "\n").trim();
  if (!response.hasPersianText || text.length === 0 || !hasPersianScript(text)) {
    return { ok: false, reason: "no_persian_text" };
  }
  return { ok: true, text, hasPersianText: true };
}

export function validateStoredCustomSubmission(
  sourceUnits: unknown,
  translationBody: unknown,
): { poem: CanonicalPoem; body: StoredTranslationBody } | null {
  const units = normalizeStoredCustomUnits(sourceUnits);
  if (!units) return null;
  const poem = buildCustomCanonicalPoem(units);
  const body = validateStoredTranslation(translationBody, poem);
  if (!body) return null;
  return { poem, body };
}
