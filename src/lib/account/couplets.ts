import type { CanonicalPoem } from "@/lib/translations/units";

/** Keys of units rendered as a two-misra couplet on the poem page. */
export function listCoupletKeys(poem: CanonicalPoem): string[] {
  return poem.units.filter((unit) => unit.renderType === "couplet").map((unit) => unit.key);
}

export function findCoupletLines(poem: CanonicalPoem, coupletKey: string): string[] | null {
  const unit = poem.units.find(
    (candidate) => candidate.renderType === "couplet" && candidate.key === coupletKey,
  );
  return unit ? unit.lines : null;
}

export function hasCouplet(poem: CanonicalPoem, coupletKey: string): boolean {
  return findCoupletLines(poem, coupletKey) != null;
}
