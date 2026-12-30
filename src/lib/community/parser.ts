import { POEM_TRANSLATION_SCHEMA_VERSION } from "@/lib/translations/config";
import { sha256 } from "@/lib/translations/hash";
import type { CanonicalPoem, PoemBlock, PoemUnit } from "@/lib/translations/units";

export type CustomSourceUnit = {
  key: string;
  lines: string[];
  stanza: number;
};

export type ParseCustomTextResult =
  | { ok: true; units: CustomSourceUnit[] }
  | { ok: false; error: "empty_text" };

/**
 * Normalizes custom Persian text and groups it into couplet-like units.
 * Every two consecutive non-empty lines inside a stanza form one unit; blank
 * lines separate stanzas and reset pairing. An odd trailing line stays single.
 */
export function parseCustomPersianText(input: string): ParseCustomTextResult {
  const normalized = input.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const rawLines = normalized.split("\n").map((line) => line.trim());

  const stanzas: string[][] = [];
  let current: string[] = [];
  for (const line of rawLines) {
    if (line.length === 0) {
      if (current.length > 0) {
        stanzas.push(current);
        current = [];
      }
      continue;
    }
    current.push(line);
  }
  if (current.length > 0) stanzas.push(current);

  const units: CustomSourceUnit[] = [];
  stanzas.forEach((lines, stanzaIndex) => {
    for (let i = 0; i < lines.length; i += 2) {
      const pair = lines.slice(i, i + 2);
      units.push({ key: String(units.length), lines: pair, stanza: stanzaIndex });
    }
  });

  if (units.length === 0) return { ok: false, error: "empty_text" };
  return { ok: true, units };
}

export function normalizeStoredCustomUnits(input: unknown): CustomSourceUnit[] | null {
  if (!Array.isArray(input)) return null;
  const units: CustomSourceUnit[] = [];
  for (const raw of input) {
    if (!raw || typeof raw !== "object") return null;
    const record = raw as Record<string, unknown>;
    if (
      typeof record.key !== "string" ||
      !record.key.trim() ||
      !Array.isArray(record.lines) ||
      record.lines.length === 0 ||
      record.lines.some((line) => typeof line !== "string" || !line.trim()) ||
      typeof record.stanza !== "number" ||
      !Number.isInteger(record.stanza) ||
      record.stanza < 0
    ) {
      return null;
    }
    units.push({
      key: record.key,
      lines: record.lines as string[],
      stanza: record.stanza,
    });
  }
  return units.length > 0 ? units : null;
}

/** Builds the canonical poem shape used by the shared translation/validation pipeline. */
export function buildCustomCanonicalPoem(units: CustomSourceUnit[]): CanonicalPoem {
  const poemUnits: PoemUnit[] = units.map((unit) => ({
    key: unit.key,
    lines: unit.lines,
    positions: unit.lines.map(() => ""),
    minVOrder: Number.parseInt(unit.key, 10) || 0,
    renderType: unit.lines.length === 2 ? "couplet" : "prose",
    summaryFa: null,
  }));
  const blocks: PoemBlock[] = poemUnits.map((unit) => ({ type: "unit", unit }));
  const totalChars = units.reduce(
    (sum, unit) => sum + unit.lines.reduce((inner, line) => inner + line.length, 0),
    0,
  );
  const sourceHash = sha256(
    JSON.stringify({
      schemaVersion: POEM_TRANSLATION_SCHEMA_VERSION,
      kind: "custom",
      units: units.map((u) => ({ key: u.key, lines: u.lines, stanza: u.stanza })),
    }),
  );
  return {
    units: poemUnits,
    blocks,
    totalChars,
    summarySource: "generated_from_poem",
    summaryInput: null,
    sourceHash,
  };
}
