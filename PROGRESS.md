# Khazin-e-Farci redesign: progress handoff

Source: session `ses_d51b56d4dffeqWCRN73eychEa2`, 25 Dec 2026. The log stops during final verification. This file reflects the log, not a fresh inspection of the repo.

## 0. Read first

- Repo: `/home/sajawal/Documents/coding/web/khazin-e-farci`
- Read `AGENTS.md` (the log never shows it being opened directly). Next 16 docs are in `node_modules/next/dist/docs/`.
- Nothing has been committed. Check `git status` before changing anything.
- **Security:** the contents of `.env.local`, including the Gemini and Typesense API keys, were printed into the session log. The owner should rotate them, at least the Gemini key.
- The redesign is largely implemented. `pnpm build` has **never been run**.

## 1. Goal (the brief)

"The Persian Literary Sanctuary": a Persian poetry library that reads like a literary publication with the character of a classical manuscript.

- Palette: warm ivory, parchment, ink brown, deep pomegranate, muted garden green, sparing antique brass.
- Editorial, asymmetric layouts with fine rules, folio numbers, marginal notes and original geometric or floral motifs.
- Only authentic, sourced manuscript imagery. No stock or fabricated assets, no invented data.
- Persian, Urdu and English as separate type systems, with truly mirrored RTL/LTR.
- The poem reader is the centerpiece: adjustable type, translation and vocabulary controls, light and dark themes.
- Avoid SaaS patterns: centered hero with two buttons, identical card grids, pills, universal rounding and shadows, gradient text, blobs, glass, emoji.
- Preserve existing functionality, architecture and data. Centralize tokens. Keep accessibility, keyboard use and reduced motion.
- Process: prototype competing compositions with real content, and inspect desktop and mobile screenshots in all three languages.

## 2. Project facts

- Next 16.5.3 (`cacheComponents`, `partialPrefetching`), React 19.3.1, Tailwind 4, Drizzle + Postgres, Typesense, pnpm, Vitest.
- Containers: `khazin-e-farci-postgres-1`, `khazin-e-farci-typesense-1`.
- Data: 248 poets, 140,064 poems, about 3.18M verses, few cached translations.
- Routes: `/[lang]` for `fa`, `ur`, `en`. Translation and vocabulary generation exist on `/en` only.

## 3. What is done

### Foundations
- CSS split into `src/app/styles/{tokens,base,shell,editorial,reader}.css`, imported by `globals.css`.
- Fonts via `next/font/google`: Amiri and Vazirmatn (fa), Noto Nastaliq Urdu and Noto Naskh Arabic (ur), Cormorant Garamond and Spectral (en). Persian source text stays Amiri in every locale.
- Light and dark tokens, pre-paint theme script, theme toggle, skip link, localized metadata, new `src/app/icon.svg` (`favicon.ico` deleted).

### Localization and helpers
- Full dictionaries in `src/lib/messages/{en,fa,ur}.ts`. `i18n.ts` has `t`, `tp`, `brandName`, `brandColophon`.
- `src/lib/display.ts` (digits, numbers, centuries, life dates, poem forms), `directory.ts` (Persian letter grouping), `editorial.ts` (curated poets and poem URLs).
- New queries in `db/queries.ts`: `getCuratedPoems`, `getPoetSampleCouplet`, `getArchiveStats`. `getCategoryPoems` now also returns `format`, `coupletsCount`, `metre`.

### Components
`motifs`, `site-header`, `site-nav`, `site-footer`, `language-switcher` (keeps the query string), `theme-toggle`, `reader-frame` (text size, translation and vocabulary toggles), `poem-body`, `route-loading`, `not-found-view`. `generate-translation` had class changes only; its logic is untouched.

### Pages
Home, poets index, poet profile, poem and category (`[slug]/[...path]`), search, by-century, loading and not-found are all rewritten.

### Tests
Added `tests/{display,i18n,directory,editorial}.test.ts`.

## 4. Verification status

| Check | Status |
|---|---|
| `pnpm lint`, `tsc --noEmit` | Clean after the last TypeScript changes |
| `pnpm test` | 19 files, 110 tests passed before the final hook refactor. The later run's result line was cut off, so rerun |
| `pnpm build` | Not run |
| Home, fa/ur/en, desktop and mobile | Screenshots viewed |
| Mobile horizontal overflow | None on the 11 non-home URLs tested |
| Compact mobile header | Fixed and measured (111 to 127px) |
| Text size, translation/vocab toggles, theme toggle | Worked, **but tested before** the `useSyncExternalStore` refactor. Retest |
| Dark mode | Only the English home was viewed |
| 404, loading state, keyboard, reduced motion, contrast | Not tested |
| Translation/vocabulary generation | Not exercised |
| Dev server log after restart | No errors matched |

## 5. What is left

"How" notes marked *(suggested)* were not worked out in the session.

### Priority 1: verify
1. Run `pnpm lint`, `pnpm exec tsc --noEmit`, `pnpm test`, `pnpm build`. Fix any build errors. Client URL hooks (`usePathname`, `useSearchParams`) must sit under `<Suspense>`.
2. Retest after the refactor: theme toggle and persistence after reload, text size persistence, both reader toggles. Storage keys: `khazin-theme`, `khazin-reader-size` (index 0 to 4, default 2).
3. Check console errors and hydration warnings on every route.

### Priority 2: fix known gaps
4. **Mobile apparatus is buried.** `.reader-aside` (summary, catalogue, Generate button) comes after everything inside `ReaderFrame`, including vocabulary, credits and pager. The session planned to move credits and pager outside `<ReaderFrame>` but did not. Do that in `[...path]/page.tsx`. *(Suggested:* also surface the Generate button near the top on small screens.)
5. **Poets index lost information.** The old page showed birth and death places (generated English ones on `/en`, via `getDisplayablePoetDescriptions`). The new one does not. Restore them in the directory rows, or confirm with the owner that dropping them is fine.
6. **Urdu mistranslation.** In `messages/ur.ts`, `attributionText` ends "غیر تجارتی موقع"; "موقع" means occasion. *(Suggested:* "غیر تجارتی ویب سائٹ".) Have a native reader review all fa and ur strings.
7. **Search scope note is incomplete.** It says titles and original text, but the query also matches Persian summaries. Update `searchScopeNote` in all three files. *(Suggested.)*
8. **Manuscript images.** Only the Khamsa plate is used (home). Planned but not done: calligraphy on the poets index header (hide on mobile), Shahnameh on the Ferdowsi poet page only. Then add `public/manuscripts/CREDITS.md` from section 7. Remove any image left unused.
9. Check the Urdu plate caption: the year range looked reversed in one screenshot (bidi). *(Suggested:* isolate the range.)

### Priority 3: finish the brief and clean up
10. Competing page compositions were never prototyped.
11. Screenshot the remaining pages in dark mode, all three languages, desktop and mobile. Check skip link, focus order, reduced motion, and compute token contrast.
12. Split oversized files (guideline is about 300 lines): `[...path]/page.tsx` (separate poem and category views), `editorial.css`, `reader.css`, `shell.css`. *(Suggested split.)*

### Optional or owner decisions
- Home poet list repeats "Date unknown" where source dates are not marked valid. Could omit the label there.
- Persian life record reads "سده: سدهٔ هشتم هجری", which repeats "سده".
- Vocabulary is shown by default, so long lists push the pager far down. It was kept to match the old behavior.
- Large categories render every poem (one page was about 270,000px tall on mobile). Pagination would be new behavior.
- `fullTitleFa` is no longer shown on the poem page (the breadcrumb covers the hierarchy).

## 6. Decisions to keep

- Never letter-space or uppercase Arabic-script text; those styles are `.locale-en` only.
- Poem titles and source text keep `lang="fa" dir="rtl"`, so they right-align on `/en` by design.
- Show only source data. Missing or invalid dates are not derived.
- Use logical CSS properties for mirroring. Plate corner ornaments deliberately use physical ones.
- Do not hotlink Ganjoor poet images.

## 7. Reference

### Manuscript images (Cleveland Museum of Art, CC0)
| File in `public/manuscripts/` | Accession | Date, place | Credit line | Size |
|---|---|---|---|---|
| `khamsa-khusrau-shirin.jpg` | 1947.500.b | 1540–70, probably Shiraz | J. H. Wade Fund | 586×893 |
| `shahnameh-rustam.jpg` | 1988.96 (folio 124) | 1520–37, Tabriz | Leonard C. Hanna Jr. Fund | 900×662 |
| `calligraphy-couplets.jpg` | 1944.494.a | late 1500s to early 1600s, Isfahan | J. H. Wade Fund | 581×893 |

Object pages: `https://clevelandart.org/art/<accession>`

### Test URLs
- `/fa`, `/ur`, `/en`
- `/fa/poets`, `/fa/poets/hafez`, `/ur/poets/iqbal`
- `/fa/poets/hafez/ghazal`, `/fa/poets/hafez/ghazal/sh1`
- `/en/poets/moulavi/shams/ghazalsh/sh1` (has cached translation and vocabulary)
- `/fa/search?q=عشق`, `/fa/poets/by-century/8`

### Environment notes
- The session started its own dev server (`pnpm dev`, port 3000; PID in `/tmp/opencode/dev.pid`, log in `/tmp/opencode/dev.log`). Stop it when finished, after confirming it is that process.
- Screenshots are in `.playwright-mcp/`.
- Playwright: screenshots require `scale`; wait on `.frontispiece`, `.poet-page`, `.poem-page`, `.category-page`, `.reader`, `.letter-groups` or `.search-results-list`.
