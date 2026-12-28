import { GLOSSARY_VERSION, PROMPT_VERSION } from "./config";
import { filterGlossaryForText } from "./glossary";
import type { CanonicalPoem } from "./units";

export { GLOSSARY_VERSION, PROMPT_VERSION };

export const GEMINI_RESPONSE_JSON_SCHEMA = {
  type: "object",
  properties: {
    summary: { type: "string" },
    couplets: {
      type: "array",
      items: {
        type: "object",
        properties: {
          key: { type: "string" },
          lines: { type: "array", items: { type: "string" } },
          summary: { type: "string" },
        },
        required: ["key", "lines"],
      },
    },
  },
  required: ["summary", "couplets"],
} as const;

export function buildTranslationPrompt(poem: CanonicalPoem, context: {
  titleFa: string;
  poetNameFa: string;
  metre: string | null;
}) {
  const glossary = filterGlossaryForText(
    [
      poem.summaryInput ?? "",
      ...poem.units.flatMap((u) => [u.summaryFa ?? "", ...u.lines]),
    ].join("\n"),
  );

  const summaryInstruction =
    poem.summarySource === "ganjoor_summary_translated"
      ? "The field `persian_summary` is the existing Persian summary from Ganjoor. Translate it faithfully into concise, natural English (2-5 sentences). Do not add new interpretation."
      : "There is no existing summary. Write a concise, neutral English summary of the poem (2-5 sentences), describing its subject and movement without adding commentary or biographical claims.";

  const system = [
    "You are a careful translator of classical Persian poetry into English.",
    "Rules:",
    "- Translate the verse text faithfully and idiomatically; preserve meaning, imagery, and tone.",
    "- Write every string in `couplets[].lines` and `couplets[].summary` in English only (including embedded Arabic quotes, prayers, or sayings); never copy Persian or Arabic script verbatim.",
    "- Do not add footnotes, explanations, introductions, or moralizing.",
    "- Keep the exact number of units and exact line count within each unit.",
    "- Return every unit key exactly as provided, in the same order.",
    "- Units may include a field `persian_summary`, the Persian summary of that couplet. Use it as context to translate the couplet itself more accurately, but translate only the verse lines into `lines`.",
    "- For every unit that has `persian_summary`, return a concise, faithful English translation of that summary in that unit's `summary` field. Omit `summary` for units without `persian_summary`.",
    "- Do not translate titles, metres, or editorial comments; they are not part of your output.",
    "- Proper names and Sufi terms should follow the supplied glossary where applicable.",
    "- Output valid JSON only, matching the requested schema.",
    glossary.length > 0
      ? `Glossary (${GLOSSARY_VERSION}):\n${glossary.map((g) => `- ${g.terms.join(" / ")} → ${g.en}${g.note ? ` (${g.note})` : ""}`).join("\n")}`
      : "",
  ].filter(Boolean).join("\n");

  const user = [
    `Poet: ${context.poetNameFa}`,
    `Title (do not translate): ${context.titleFa}`,
    context.metre ? `Metre (do not translate): ${context.metre}` : "",
    "",
    summaryInstruction,
    poem.summaryInput ? `\npersian_summary:\n${poem.summaryInput}` : "",
    "",
    "Translate these verse units (JSON array of { key, lines, persian_summary? }):",
    JSON.stringify(
      poem.units.map((u) => ({
        key: u.key,
        lines: u.lines,
        ...(u.summaryFa ? { persian_summary: u.summaryFa } : {}),
      })),
      null,
      2,
    ),
    "",
    "Return JSON with `summary` (string) and `couplets` (array of { key, lines, summary? } with one entry per input unit; include `summary` exactly for units that supplied `persian_summary`).",
  ].filter((part) => part !== "").join("\n");

  return { system, user, promptVersion: PROMPT_VERSION, glossaryVersion: GLOSSARY_VERSION };
}
