import { POEM_TRANSLATION_SCHEMA_VERSION } from "./config";
import { sha256 } from "./hash";
import type { SummarySource } from "./schema";
import { normalizePersianSummary } from "@/lib/summaries";

export type VerseRow = {
  vOrder: number;
  position: string | null;
  coupletIndex: number | null;
  textFa: string;
  coupletSummaryFa?: string | null;
};

export type PoemUnit = {
  key: string;
  lines: string[];
  positions: string[];
  minVOrder: number;
  renderType: "couplet" | "prose";
  summaryFa: string | null;
};

export type PoemAnnotation = {
  key: string;
  text: string;
  position: string;
  vOrder: number;
};

export type PoemBlock =
  | { type: "unit"; unit: PoemUnit }
  | { type: "annotation"; annotation: PoemAnnotation };

export type CanonicalPoem = {
  units: PoemUnit[];
  blocks: PoemBlock[];
  totalChars: number;
  summarySource: SummarySource;
  summaryInput: string | null;
  sourceHash: string;
};

export type Eligibility =
  | { eligible: true }
  | { eligible: false; reason: "no_units" | "too_many_units" | "too_many_chars" };

const COUPLET_POSITIONS = new Set(["right", "left", "centeredverse1", "centeredverse2"]);

export function buildCanonicalPoem(
  verses: VerseRow[],
  poemSummaryFa: string | null | undefined,
): CanonicalPoem {
  const summaryInput = normalizePersianSummary(poemSummaryFa);
  const summarySource: SummarySource = summaryInput
    ? "ganjoor_summary_translated"
    : "generated_from_poem";

  const unitMap = new Map<string, PoemUnit>();
  const annotations: PoemAnnotation[] = [];

  const sorted = [...verses].sort((a, b) => a.vOrder - b.vOrder);
  for (const row of sorted) {
    const text = (row.textFa ?? "").trim();
    if (!text) continue;
    const position = (row.position ?? "").trim().toLowerCase();
    const idx = row.coupletIndex;

    // Editorial comments/separators (e.g. "غزل", "* * *") are shown as-is and not translated.
    if (position === "comment" || (idx !== null && idx < 0)) {
      annotations.push({ key: `a:${row.vOrder}`, text, position: position || "comment", vOrder: row.vOrder });
      continue;
    }

    const key = idx !== null && idx >= 0 ? String(idx) : `v:${row.vOrder}`;
    let unit = unitMap.get(key);
    if (!unit) {
      unit = { key, lines: [], positions: [], minVOrder: row.vOrder, renderType: "prose", summaryFa: null };
      unitMap.set(key, unit);
    }
    unit.lines.push(text);
    unit.positions.push(position);
    unit.minVOrder = Math.min(unit.minVOrder, row.vOrder);
    if (!unit.summaryFa) {
      const summary = normalizePersianSummary(row.coupletSummaryFa);
      if (summary) unit.summaryFa = summary;
    }
  }

  const units = [...unitMap.values()].sort((a, b) => a.minVOrder - b.minVOrder);
  for (const unit of units) {
    if (
      unit.lines.length === 2 &&
      unit.positions.every((p) => COUPLET_POSITIONS.has(p))
    ) {
      unit.renderType = "couplet";
    }
  }

  const blocks: PoemBlock[] = [
    ...units.map((unit) => ({ type: "unit" as const, unit })),
    ...annotations.map((annotation) => ({ type: "annotation" as const, annotation })),
  ].sort((a, b) => {
    const aOrder = a.type === "unit" ? a.unit.minVOrder : a.annotation.vOrder;
    const bOrder = b.type === "unit" ? b.unit.minVOrder : b.annotation.vOrder;
    return aOrder - bOrder;
  });

  const totalChars =
    units.reduce((sum, u) => sum + u.lines.reduce((s, l) => s + l.length, 0), 0) +
    (summaryInput?.length ?? 0);

  const sourceHash = sha256(
    JSON.stringify({
      schemaVersion: POEM_TRANSLATION_SCHEMA_VERSION,
      summarySource,
      summaryInput,
      units: units.map((u) => ({
        key: u.key,
        lines: u.lines,
        positions: u.positions,
        summaryFa: u.summaryFa,
      })),
    }),
  );

  return { units, blocks, totalChars, summarySource, summaryInput, sourceHash };
}

export function checkEligibility(
  poem: CanonicalPoem,
  limits: { maxUnits: number; maxChars: number },
): Eligibility {
  if (poem.units.length === 0) return { eligible: false, reason: "no_units" };
  if (poem.units.length > limits.maxUnits) return { eligible: false, reason: "too_many_units" };
  const summaryChars = poem.units.reduce((sum, unit) => sum + (unit.summaryFa?.length ?? 0), 0);
  if (poem.totalChars + summaryChars > limits.maxChars) return { eligible: false, reason: "too_many_chars" };
  return { eligible: true };
}
