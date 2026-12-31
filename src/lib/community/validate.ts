import { TranslationGenerationError } from "@/lib/translations/gemini";
import type { GeminiTranslationResponse, StoredTranslationBody } from "@/lib/translations/schema";
import type { CanonicalPoem } from "@/lib/translations/units";
import { validateGeminiTranslation, validateStoredTranslation } from "@/lib/translations/validate";
import type { GeminiCustomTranslationResponse } from "./schema";
import { normalizeStoredCustomUnits, buildCustomCanonicalPoem } from "./parser";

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
  if (response.couplets.some((couplet) => !couplet.explanation?.trim())) {
    throw new TranslationGenerationError(
      "invalid_translation_shape",
      "Appropriate response is missing a couplet explanation",
    );
  }
  const compatible: GeminiTranslationResponse = {
    summary: response.summary,
    couplets: response.couplets.map(({ key, lines, explanation }) => ({ key, lines, explanation })),
  };
  return validateGeminiTranslation(compatible, poem);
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
