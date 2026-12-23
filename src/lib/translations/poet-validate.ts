import { z } from "zod";
import { TranslationGenerationError } from "./gemini";
import { TRANSLATION_SCHEMA_VERSION } from "./config";
import type { CanonicalPoetDescription } from "./poet-units";

export const PoetGeminiResponseSchema = z.object({
  description: z.string(),
  birthPlaceEn: z.string(),
  deathPlaceEn: z.string(),
});
export type PoetGeminiResponse = z.infer<typeof PoetGeminiResponseSchema>;

export type PoetDescriptionBody = {
  schemaVersion: number;
  description: string;
  descriptionSource: CanonicalPoetDescription["descriptionSource"];
  birthPlaceEn: string | null;
  deathPlaceEn: string | null;
  birthYearText: string | null;
  deathYearText: string | null;
};

const PERSIAN_SCRIPT = /[\u0600-\u06FF]/;
const MAX_DESCRIPTION_CHARS = 8000;

function persianRatio(text: string): number {
  const letters = text.replace(/[^a-zA-Z\u0600-\u06FF]/g, "");
  if (!letters.length) return 0;
  return (letters.match(/[\u0600-\u06FF]/g)?.length ?? 0) / letters.length;
}

export function validatePoetGeminiResponse(
  response: PoetGeminiResponse,
  poet: CanonicalPoetDescription,
): PoetDescriptionBody {
  const description = response.description.trim();
  if (!description) {
    throw new TranslationGenerationError("empty_description", "Model returned an empty description");
  }
  if (description.length > MAX_DESCRIPTION_CHARS) {
    throw new TranslationGenerationError("description_too_long", "Generated description is too long");
  }
  if (persianRatio(description) > 0.25) {
    throw new TranslationGenerationError("untranslated_output", "Description appears to contain untranslated Persian text");
  }

  const normalizePlace = (raw: string, sourcePlace: string | null, field: string): string | null => {
    const value = raw.trim();
    if (!sourcePlace) {
      if (value && PERSIAN_SCRIPT.test(value)) {
        throw new TranslationGenerationError("untranslated_output", `${field} appears to contain untranslated Persian`);
      }
      return null;
    }
    if (!value) {
      throw new TranslationGenerationError("missing_place", `Model did not translate ${field}`);
    }
    if (PERSIAN_SCRIPT.test(value)) {
      throw new TranslationGenerationError("untranslated_output", `${field} appears to contain untranslated Persian`);
    }
    return value;
  };

  return {
    schemaVersion: TRANSLATION_SCHEMA_VERSION,
    description,
    descriptionSource: poet.descriptionSource,
    birthPlaceEn: normalizePlace(response.birthPlaceEn, poet.birthPlace, "birth place"),
    deathPlaceEn: normalizePlace(response.deathPlaceEn, poet.deathPlace, "death place"),
    birthYearText: poet.birthYearText,
    deathYearText: poet.deathYearText,
  };
}

export function validateStoredPoetDescription(
  body: unknown,
  poet: CanonicalPoetDescription,
): PoetDescriptionBody | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Partial<PoetDescriptionBody>;
  if (b.schemaVersion !== TRANSLATION_SCHEMA_VERSION) return null;
  if (typeof b.description !== "string" || !b.description.trim()) return null;
  if (b.descriptionSource !== poet.descriptionSource) return null;
  if (b.birthYearText !== poet.birthYearText || b.deathYearText !== poet.deathYearText) return null;
  if (poet.birthPlace && (typeof b.birthPlaceEn !== "string" || !b.birthPlaceEn.trim())) return null;
  if (!poet.birthPlace && b.birthPlaceEn != null && b.birthPlaceEn !== "") return null;
  if (poet.deathPlace && (typeof b.deathPlaceEn !== "string" || !b.deathPlaceEn.trim())) return null;
  if (!poet.deathPlace && b.deathPlaceEn != null && b.deathPlaceEn !== "") return null;
  return b as PoetDescriptionBody;
}
