import { GLOSSARY_VERSION, PROMPT_VERSION } from "./config";
import { filterGlossaryForText } from "./glossary";
import type { CanonicalPoetDescription } from "./poet-units";

export { GLOSSARY_VERSION, PROMPT_VERSION };

export const POET_PROMPT_VERSION = "khazin-poet-en-v1";

export const POET_GEMINI_RESPONSE_JSON_SCHEMA = {
  type: "object",
  properties: {
    description: { type: "string" },
    birthPlaceEn: { type: "string" },
    deathPlaceEn: { type: "string" },
  },
  required: ["description", "birthPlaceEn", "deathPlaceEn"],
} as const;

export function buildPoetDescriptionPrompt(poet: CanonicalPoetDescription) {
  const glossary = filterGlossaryForText(
    [poet.descriptionFa ?? "", poet.birthPlace ?? "", poet.deathPlace ?? ""].join("\n"),
  );

  const descriptionInstruction = poet.descriptionFa
    ? "The field `persian_description` is the poet's biography from Ganjoor. Translate it faithfully into concise, natural English, preserving proper names, titles, and AH year references. Do not add new biographical claims or commentary."
    : "There is no Persian biography in Ganjoor. Write one short, neutral English sentence using ONLY the birth/death dates and places supplied below; do not invent any facts.";

  const system = [
    "You are a careful translator of classical Persian literary biographies into English.",
    "Rules:",
    "- Translate faithfully and idiomatically; preserve meaning and tone without adding facts.",
    "- Transliterate Persian place names into standard English forms (for example: شیراز → Shiraz, نیشابور → Nishapur, بلخ → Balkh, تبریز → Tabriz, مشهد → Mashhad, اصفهان → Isfahan).",
    "- Do not add footnotes, explanations, introductions, or moralizing.",
    "- Do not change or invent dates. Use only the authoritative Hijri years supplied in the context.",
    "- Return empty string for a place field when its corresponding source place is absent.",
    "- Output valid JSON only, matching the requested schema.",
    glossary.length > 0
      ? `Glossary (${GLOSSARY_VERSION}):\n${glossary.map((g) => `- ${g.terms.join(" / ")} → ${g.en}${g.note ? ` (${g.note})` : ""}`).join("\n")}`
      : "",
  ].filter(Boolean).join("\n");

  const user = [
    `English display name (do not translate): ${poet.displayNameEn}`,
    `Authoritative birth date: ${poet.birthYearText ?? "(not available)"}`,
    `Authoritative death date: ${poet.deathYearText ?? "(not available)"}`,
    "",
    descriptionInstruction,
    poet.descriptionFa ? `\npersian_description:\n${poet.descriptionFa}` : "",
    "",
    `Birth place (Persian, translate/transliterate): ${poet.birthPlace ?? ""}`,
    `Death place (Persian, translate/transliterate): ${poet.deathPlace ?? ""}`,
    "",
    "Return JSON with `description` (string), `birthPlaceEn` (string), and `deathPlaceEn` (string).",
  ].filter((part) => part !== "").join("\n");

  return { system, user, promptVersion: POET_PROMPT_VERSION, glossaryVersion: GLOSSARY_VERSION };
}
