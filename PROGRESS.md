# Khazin-e-Farci: progress handoff

Source: session `ses_d4e15d457ffegMmGuhxmHqb02M` ("Unslop audit and visual direction"), 26 Dec 2026, plus the earlier repo `PROGRESS.md` (25 Dec session) as quoted in that log. Written from the log, **not from a fresh look at the repo**. This replaces the earlier `PROGRESS.md`.

## 0. Read first

- Repo: `/home/sajawal/Documents/coding/web/khazin-e-farci`
- Read `AGENTS.md` (its full text does not appear in this log). Rules the agent applied: no dead code, don't weaken tests to make them pass, files of about 300 lines, stop only dev servers you started. Next 16 docs are in `node_modules/next/dist/docs/`.
- **All work from the 26 Dec session is uncommitted.** Run `git status` and `git diff` first. Last commit seen: `734395f design overhaul`.
- Last checks: `pnpm lint`, `pnpm exec tsc --noEmit`, `pnpm test` (19 files, 110 tests) all passed. **`pnpm build` has never been run.**
- **Security:** the 25 Dec handoff says `.env.local` values, including Gemini and Typesense keys, were printed into that session's log. Nothing shows they were rotated.

## 1. Project facts

- A Persian poetry library. Next 16.5.3 (`cacheComponents`, `partialPrefetching`), React 19.3.1, Tailwind 4, Drizzle + Postgres, Typesense, pnpm, Vitest.
- Containers: `khazin-e-farci-postgres-1`, `khazin-e-farci-typesense-1`.
- Data: 248 poets, 140,064 poems, about 3.18M verses, few cached translations.
- Routes: `/[lang]` for `fa`, `ur`, `en`. Translation and vocabulary generation are `/en` only.
- CSS: `src/app/styles/{tokens,base,shell,editorial,reader}.css`, imported by `globals.css`.
- Copy: `src/lib/messages/{en,fa,ur}.ts` (a test requires matching keys). Helpers in `src/lib/{i18n,display,directory,editorial}.ts`.

## 2. History

1. **Before this session (25 Dec):** "Persian Literary Sanctuary" redesign: warm paper, manuscript motifs, three script systems, light and dark themes. Committed as `design overhaul`.
2. **Phase 1, unslop polish:** user asked to audit, set a visual direction, then improve the whole app.
3. **Phase 2, user's new requirements:** plan in detail, then implement. **Where they conflict, phase 2 wins.**

### Phase 1 changes still in effect

- Removed radial paper washes, uppercase tracked English labels and CSS italics.
- Lighter heading weights, spacing on a 4px scale, shared easing and duration tokens, better contrast for faint text.
- Poet page plate sized and centered; poets index header got a two-column plate layout.
- Restored birth and death places in the poets directory, isolated with `<bdi>`.
- Fixed duplicate category breadcrumb, corrupted Urdu plate caption and the Shahnameh caption.
- Shortened search placeholders, removed the hero title's period, hid unknown centuries on home, changed the fa/ur century field label to `دوره` / `عہد`.
- Motif stroke width unified to 1.25.

## 3. Phase 2 requirements (user's brief)

- Fonts: Persian **Vazirmatn**, English **Roboto**.
- Make everything a little bigger.
- Dark mode only.
- Remove all redundant text and elements, including labels that just announce the heading below.
- No underlines on interactive text; one consistent design scheme.
- No random lines or dashes as filler.
- A brighter, punchier accent for primary buttons and highlights.
- Follow `AGENTS.md`.

## 4. Phase 2: what was implemented

**Type and scale**

- `[lang]/layout.tsx` loads Vazirmatn, Roboto, Noto Nastaliq Urdu, Noto Naskh Arabic. Amiri, Cormorant Garamond and Spectral are gone.
- Persian source text uses Vazirmatn in every locale. Urdu fonts unchanged.
- Root `font-size: 106.25%` (17px).

**Dark only**

- Deleted `src/components/theme-toggle.tsx`, the pre-paint theme script, the light palette and `toggleTheme`.

**Tokens** (renamed: pomegranate → accent, brass → pop, garden → support)

| Token                                         | Value                             |
| --------------------------------------------- | --------------------------------- |
| `--paper` / `--paper-deep` / `--surface`      | `#171310` / `#1d1713` / `#201a15` |
| `--ink`                                       | `#f2e8d8`                         |
| `--accent` / `--accent-bright` (hover, focus) | `#ff6b4a` / `#ff9278`             |
| `--on-accent`                                 | `#1a0f0b`                         |
| `--pop` / `--support`                         | `#ffcc66` / `#74d6a8`             |
| `--radius-control`                            | `2px`                             |

**Interaction scheme**

- No underlines at rest or hover. Hover changes color.
- Active nav and language: accent color plus weight.
- Primary buttons: solid accent with dark text.

**Removed**

- Kickers, section and page ledes, search prompt and scope note.
- Visible search field labels (now `sr-only`).
- Featured roster on the poets index (home keeps its own).
- Footer brand block, "Colophon" heading and ornaments; header sub-brand.
- Current-page breadcrumb item, "Poet" byline label, duplicate life line on poet page.
- Duplicate catalogue record and "Reading notes" label in the poem sidebar.
- Empty translation and vocabulary placeholder sections under poems.
- Rosette marks on content, rule ornaments, dotted leaders, header double line, inner frames, accent side stripes.
- Unused message keys and dead CSS from the above.

**Kept on purpose**

- List and table row separators, control borders, manuscript plates and corner ornaments.
- Verse numbers, poem meta labels, data credits and license attribution.
- `brandColophon` and `poetsDirectoryLead`: no longer shown in the UI, but `tests/i18n.test.ts` asserts them.
- `fromPoetVerse`, now the poet sample's `aria-label`.

## 5. Verification

- Playwright on fa/ur/en, desktop and mobile: home, poets, poet, poem, category, search, century. Reported no horizontal overflow, no console errors, correct fonts, no underlined links.
- Also checked: language switching, search, text size controls, translation toggles, hover states.
- Not shown as tested in phase 2: production build, live translation/vocabulary generation, 404 and loading states, keyboard and focus order, reduced motion, a full contrast audit.

## 6. Open items

1. Run `pnpm build` and fix anything it finds.
2. Review the diff, then commit if the owner approves.
3. Check an `/en` poem that is ineligible for both translation and vocabulary. The under-poem notes were removed, so it may give no explanation.
4. Generate a translation and vocabulary once end to end.
5. On screens of 980px and below, the sidebar sits above the poem. Confirm the owner wants that.
6. Have a native reader review the fa and ur strings.
7. Large categories render every poem (one was about 270,000px tall on mobile). Pagination would be new behavior.
8. Some CSS and page files exceed the size guideline and could be split.
9. From the old handoff, no clear resolution seen: Urdu plate caption year range may display reversed (bidi); `fullTitleFa` is not shown on the poem page.

## 7. Decisions to keep

- Never letter-space or uppercase Arabic-script text.
- Poem titles and source text keep `lang="fa" dir="rtl"`, so they right-align on `/en` by design.
- Show only source data; don't derive missing dates.
- Use logical CSS properties. Plate corner ornaments deliberately use physical ones.
- Don't hotlink Ganjoor poet images. Use only sourced manuscript images.

## 8. Reference

**Manuscript images** (Cleveland Museum of Art, CC0), in `public/manuscripts/` with `CREDITS.md`:

| File                        | Accession  |
| --------------------------- | ---------- |
| `khamsa-khusrau-shirin.jpg` | 1947.500.b |
| `shahnameh-rustam.jpg`      | 1988.96    |
| `calligraphy-couplets.jpg`  | 1944.494.a |

**Test URLs:** `/fa`, `/ur`, `/en`, `/fa/poets`, `/fa/poets/hafez`, `/ur/poets/iqbal`, `/fa/poets/hafez/ghazal`, `/en/poets/hafez/ghazal/sh1`, `/en/poets/moulavi/shams/ghazalsh/sh1` (cached translation), `/fa/search?q=عشق`, `/fa/poets/by-century/8`

**Environment**

- A dev server on port 3000, started in an earlier session, was left running.
- Screenshots are in `.playwright-mcp/`.
- Reader text size is stored in `localStorage` as `khazin-reader-size` (0 to 4, default 2).
- The audit method is from the `unslop` skill by Damir Sokolovsky (CC BY 4.0), at `~/.agents/skills/unslop/`.
