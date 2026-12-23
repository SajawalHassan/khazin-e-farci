# Vocabulary Extraction Pipeline — Implementation Plan

**Plan file:** `.kilo/plans/1798028128490-vocabulary-extraction-pipeline.md`
**Scope:** New read-only pipeline (TS/tsx script) + tests. No source edits, no data mutations, no DB writes, no LLM use.

---

## Goal
Extract unique Persian vocabulary from the Ganjoor corpus, normalize it, lemmatize where possible, compute per-lemma frequencies, retain surface forms, keep poem references, and write a structured output suitable for later dictionary integration.

---

## Context gathered (read-only inspection)

- **Poem text location:** `data/ganjoor-data/poets/<poetNickname>/<category>/<poem>.json`. Primary text field is `Verses[].Text` (per-verse Persian). `Sections[].PlainText` holds the whole poem but duplicates verse text — use `Verses.Text` only to avoid double counting. Confirmed via `data/ganjoor-data/poets/hafez/ghazal/sh1.json` and `src/lib/ganjoor-types.ts` (`PoemSchema.Verses[].Text`).
- **Skip files:** `poet.json`, `_cat.json`, `manifest.json`, `dibache.json`, `masnavi.json`, `robaee2.json`, `saghiname.json`, `ghete/`, `ghaside/`, `montasab/` directories (these are poet/category/manifest/meta files, not individual poems).
- **Validation:** Existing `PoemSchema` (Zod) in `src/lib/ganjoor-types.ts` validates poem JSON.
- **Runtime:** Project is Next.js 16 + TypeScript, scripts run with `tsx`. `hazm` is NOT in `node_modules` and is Python-only.
- **`data/` is gitignored** — output should also live under `data/vocabulary/` so it stays out of the repo.

---

## Decisions

| Decision | Resolution |
|---|---|
| Language/runtime | TypeScript + `tsx` script (`scripts/extract-vocabulary.ts`). Hazm evaluated and **rejected** for this pipeline: it is Python-only, would add a cross-language runtime and break reproducibility in this TS repo. Normalization + rule-based lemmatization implemented in TS. Hazm noted as a future upgrade path. |
| Text source | `Verses[].Text` only (one token stream per verse). Skip `Sections.PlainText` to avoid double counting. |
| ZWNJ (U+200C) | Preserve normalized U+200C **inside** tokens; split words on whitespace/punctuation only. |
| Output format | `data/vocabulary/lemmas.jsonl` (one JSON object per lemma, sorted by frequency desc) + `data/vocabulary/manifest.json` (counts, source commit/version, unresolved count, generated at). JSONL chosen for streamability and incremental dictionary integration. |
| Poem references | Store `poemCount` (int) + `examplePoemIds` (capped at 50, sorted) per lemma. Full per-lemma poem sets are NOT stored to bound output size for very common words; count is exact. |
| Unresolved lemmas | Keep them: `lemma = normalized surface`, `status: "unresolved"`, tagged. Never drop words. |
| Config | Env: `VOCAB_DATA_DIR` (default `data/ganjoor-data`), `VOCAB_OUTPUT_DIR` (default `data/vocabulary`), `VOCAB_LIMIT_POEM` (optional test cap). |
| Idempotency | Clear output dir before writing; deterministic sort; re-runnable. Read-only on `data/ganjoor-data`. |

---

## Data structures (output)

`lemmas.jsonl` — one record per line:
```json
{
  "lemma": ".randomized",
  "status": "resolved" | "unresolved",
  "frequency": 1234,
  "poemCount": 456,
  "examplePoemIds": [2130, 2131, ...], // capped 50
  "surfaceForms": [
    { "surface": "original-with-diacritics", "count": 50, "poemCount": 40, "examplePoemIds": [...] },
    { "surface": "normalized-variant", ... }
  ],
  "normalizedSurface": "canonical-normalized-form",
  "firstSeenPoemId": 2130
}
```

`manifest.json`:
```json
{
  "version": 1,
  "sourceRepo": "https://github.com/ganjoor/ganjoor-data",
  "sourceCommitSha": null | "<sha>",
  "schemaVersion": <manifest.SchemaVersion>,
  "poemsProcessed": N,
  "poemsSkipped": M,
  "uniqueLemmas": N,
  "unresolvedLemmas": N,
  "totalTokens": N,
  "generatedAtUtc": "..."
}
```

---

## Processing workflow

1. **Discover:** walk `data/ganjoor-data/poets/*/` recursively; collect `*.json` files that are poem files (exclude `poet.json`, `*_cat.json`, `manifest.json`); validate each with `PoemSchema.parse`; invalid files → `poemsSkipped` + warning, continue.
2. **Extract:** per poem, concatenate `Verses[].Text` (in `VOrder`); tokenize on whitespace + punctuation; keep Persian/Arabic script, digits, U+200C; drop everything else.
3. **Normalize (per token, keep original->normalized map):**
   - Unicode NFKC.
   - Unify Persian/Arabic: `ي`→`ی`, `ى`→`ی`, `ك`→`ک`, `ک` variants.
   - Strip Arabic/Persian diacritics (harakat/tashkeel) U+064B–U+065F, U+0670.
   - Normalize ZWNJ to U+200C; collapse repeated whitespace.
   - Keep mapping `original -> normalized`; if normalized empty, skip token.
4. **Lemmatize (rule-based, best-effort):** remove known Persian affixes where they yield a valid base:
   - Plural suffixes: `ها`, `ان`, `ات` (after vowel).
   - Ezafe `-e` (`ی`/`ه` suffix) when not part of root.
   - Verb endings: present `ам/ی/د/یم/ید/ند`, past `ه/یم/ید/ند`, imperative `ه`, imperative/present `ب` prefix, infinitive `ن`/`ان`.
   - Common prefixes: `ب`, `به`, `در`, `بر`, `از`, `ن` (negation).
   - Order: strip prefixes first, then suffixes; guard minimum root length (≥2 chars) and never produce empty lemma.
   - If no rule applies or result invalid → `lemma = normalized surface`, `status: "unresolved"`.
5. **Aggregate:** per lemma → frequency, poemCount (distinct poem ids), surfaceForms map (surface → count + poem set), examplePoemIds capped 50.
6. **Write:** sort lemmas by frequency desc (tie-break lemma asc); write `lemmas.jsonl` + `manifest.json`; print summary.

---

## Files to create (new, non-source)

- `scripts/extract-vocabulary.ts` — pipeline entrypoint.
- `src/lib/vocab/normalize.ts` — normalization + tokenization.
- `src/lib/vocab/lemmatize.ts` — rule-based Persian lemmatizer.
- `src/lib/vocab/aggregate.ts` — frequency/poem-reference aggregation + output writers.
- `tests/vocab/normalize.test.ts`, `tests/vocab/lemmatize.test.ts`, `tests/vocab/aggregate.test.ts`, `tests/vocab/extract-vocabulary.test.ts` — vitest.

---

## Testing strategy

- **Unit:** normalizer covers `ی/ي/ى` and `ک/ك/k` unification, diacritic stripping, ZWNJ preservation, punctuation removal; lemmatizer covers known Persian inflections (plural `ها/ان`, verb endings `م/ی/د/یم/ید/ند`, ezafe, prefixes `ب/در/از/ن`) and unresolved passthrough; aggregator checks frequency, poemCount, capped examplePoemIds, deterministic ordering.
- **Integration:** run pipeline on a capped subset (e.g. `VOCAB_LIMIT_POEM=200`) against real `data/ganjoor-data`; assert output shape, that original surface forms are preserved, lemma↔surface mapping round-trips, and manifest counts match.
- **Determinism:** run twice, compare file hashes.
- **No DB writes, no LLM calls, no data mutation.**

---

## Limitations & risk handling

- Persian lemmatization is inherently ambiguous (same surface = multiple lemmas by context). This pipeline produces one best-effort lemma per surface and flags unresolved words; no context/sense disambiguation. Acceptable for dictionary integration input.
- Very common words → `examplePoemIds` capped at 50; `poemCount` remains exact.
- `data/` is gitignored, so outputs won't be committed; document that `data/vocabulary/` is a local build artifact.

---

## Next step for implementation

Create the files above in order: normalize → lemmatize → aggregate → script → tests; run `pnpm test` and a capped extraction. Do not commit `data/`.
