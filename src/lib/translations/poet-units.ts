import { TRANSLATION_SCHEMA_VERSION } from "./config";
import { sha256 } from "./hash";
import { englishPoetName } from "@/lib/poet-display";

export type PoetDescriptionRow = {
  id: number;
  slug: string;
  nameFa: string;
  nicknameFa: string | null;
  descriptionFa: string | null;
  birthYearLHijri: number | null;
  validBirthDate: boolean | null;
  deathYearLHijri: number | null;
  validDeathDate: boolean | null;
  birthPlace: string | null;
  deathPlace: string | null;
};

export type CanonicalPoetDescription = {
  poetId: number;
  displayNameEn: string;
  descriptionFa: string | null;
  descriptionSource: "ganjoor_description_translated" | "generated_without_description";
  birthPlace: string | null;
  deathPlace: string | null;
  birthYearLHijri: number | null;
  birthYearText: string | null;
  deathYearLHijri: number | null;
  deathYearText: string | null;
  sourceHash: string;
};

export type PoetEligibility = { eligible: true } | { eligible: false; reason: "nothing_to_generate" };

/** Formats authoritative Hijri life dates; never guessed or derived by the model. */
export function formatHijriYear(year: number | null | undefined, valid: boolean | null | undefined): string | null {
  if (year == null || !Number.isFinite(year) || year <= 0) return null;
  return valid ? `${year} AH` : `c. ${year} AH`;
}

export function buildCanonicalPoetDescription(row: PoetDescriptionRow): CanonicalPoetDescription {
  const descriptionFa = row.descriptionFa?.trim() ? row.descriptionFa.trim() : null;
  const birthPlace = row.birthPlace?.trim() ? row.birthPlace.trim() : null;
  const deathPlace = row.deathPlace?.trim() ? row.deathPlace.trim() : null;
  const birthYearText = formatHijriYear(row.birthYearLHijri, row.validBirthDate);
  const deathYearText = formatHijriYear(row.deathYearLHijri, row.validDeathDate);

  const sourceHash = sha256(
    JSON.stringify({
      schemaVersion: TRANSLATION_SCHEMA_VERSION,
      descriptionFa,
      birthPlace,
      deathPlace,
      birthYearLHijri: row.birthYearLHijri,
      validBirthDate: Boolean(row.validBirthDate),
      deathYearLHijri: row.deathYearLHijri,
      validDeathDate: Boolean(row.validDeathDate),
    }),
  );

  return {
    poetId: row.id,
    displayNameEn: englishPoetName(row.slug),
    descriptionFa,
    descriptionSource: descriptionFa ? "ganjoor_description_translated" : "generated_without_description",
    birthPlace,
    deathPlace,
    birthYearLHijri: row.birthYearLHijri,
    birthYearText,
    deathYearLHijri: row.deathYearLHijri,
    deathYearText,
    sourceHash,
  };
}

export function checkPoetEligibility(poet: CanonicalPoetDescription): PoetEligibility {
  if (poet.descriptionFa || poet.birthPlace || poet.deathPlace || poet.birthYearText || poet.deathYearText) {
    return { eligible: true };
  }
  return { eligible: false, reason: "nothing_to_generate" };
}
