# PROGRESS: Persian couplet summaries integration

Handoff from session `ses_d41e0ec23ffeBme0LYpJ8S5ewn` (12/29/2026). This is based on the session log only. The repository itself was not inspected while writing it, so confirm with `git status` and `git diff` before continuing.

**Status: all three requested features are implemented. Some verification and the wrap-up remain.**

Repo: `/home/sajawal/Documents/coding/web/khazin-e-farci` (Next.js, Postgres, Drizzle, Gemini, Vitest, pnpm).

> The repo already had its own `PROGRESS.md` (dated Dec 27) before this session. Do not overwrite it with this file without reading and merging it.

## 1. The request

1. Import the Persian couplet summaries from `ganjoor-data` into the database, for every couplet that has one.
2. Give those summaries to the translation model for better translations, and also return English translations of the summaries.
3. Show a summary by clicking a couplet, which expands downward.

The user also asked for a thorough plan, follow-up questions on gaps, full execution, testing, and compliance with `AGENTS.md`. **Read `AGENTS.md` first.**

### User's decisions (already answered, do not re-ask)

| Question | Answer |
|---|---|
| Old cached translations | Bump version and regenerate on demand |
| `/en` before a translation exists | English summary if ready, else Persian |
| `هوش مصنوعی:` prefix on summaries | Strip for display and translation, keep the raw database value |

## 2. What has been done

### Requirement 1: import (no code change needed)
- The existing importer (`src/lib/import/import-ganjoor.ts`) already writes `CoupletSummary` to `verses.couplet_summary_fa`.
- The local database was already populated: 1,612,750 non-empty summaries, the same count as in the source JSON. 140,064 poems, 3,178,766 verses.
- In the sample inspected, the summary sits on the first line (`Right`) of each couplet.
- 1,587,828 of the summaries start with `هوش مصنوعی:`.
- **Do not re-run the full import to "complete" this step.** It clears content tables with cascades, which could delete user data such as saved poems.

### Requirement 2: translation pipeline
- New `src/lib/summaries.ts`: `normalizePersianSummary()` strips the AI prefix and returns `null` if nothing is left.
- `translations/config.ts`: added `POEM_TRANSLATION_SCHEMA_VERSION = 2`; `PROMPT_VERSION` is now `khazin-en-v2`. `TRANSLATION_SCHEMA_VERSION` stays `1` because poet descriptions use it.
- `translations/units.ts`: each unit has `summaryFa`. It is part of the source hash. The poem-level summary is normalized too. Eligibility counts couplet summary length against the character limit, while `totalChars` is unchanged so vocabulary eligibility is not affected.
- `translations/prompt.ts`: sends `persian_summary` per unit and asks for an English `summary`. The response JSON schema has an optional `summary`.
- `translations/schema.ts` and `validate.ts`: a unit with a Persian summary must get a non-empty English one that is not in Persian script. It is stored in `body_json.units[key].summary`. No database migration.

### Requirement 3: UI
- `components/poem-body.tsx` is now a client component. Couplets with a summary expand on click and also have a toggle button with `aria-expanded`. Clicks on buttons, links and vocabulary words do not toggle. Selecting text does not toggle either.
- `/fa` shows the Persian summary. `/en` shows the English one, or Persian with an "untranslated" note. The English panel is hidden when the Translation toggle is off.
- `app/styles/reader.css`: styles for the toggle and panel.
- `lib/messages/en.ts` and `fa.ts`: new couplet summary labels, including machine-generated notes.
- `poem-view.tsx`: the poem-level summary is shown without the AI prefix.

### Tests
- Added `tests/summaries.test.ts`; extended `translation-units`, `translation-service` and `ganjoor-types` tests.
- Last run: `pnpm exec tsc --noEmit` passed, `pnpm test` passed 150/150 in 26 files, `pnpm lint` had 0 errors and 3 warnings (unused variables in `[lang]/page.tsx` and `[lang]/poets/page.tsx`, files this session did not edit).

### Browser checks (Playwright MCP, poem `/poets/khayyam/robaee/sh1`, id 1119)
- `/fa` desktop: couplet expands.
- `/en` desktop: Persian fallback appeared; a real Gemini generation then returned line translations and English couplet summaries.
- `/en` desktop: toggle buttons open and close, turning Translation off hides the panel, clicking a vocabulary word opens the popover without expanding.
- `/fa` at 390×844: couplet expands, no horizontal overflow, no console errors.

### Side effects
- Poem 1119's stored translation was regenerated under v2 in the local database.
- Other v1 translations (57 were `ready` before that regeneration, including 1119) now count as stale and regenerate on demand. This is intended.
- No commit was made in the session.
- Screenshots are in `.playwright-mcp/`.

## 3. What is left

The session stopped right after opening the mobile screenshot of the expanded summary, with no conclusion on it and no final report. The session did not record a plan for the items below; the "how" is suggested.

- [ ] **Judge the mobile layout.** Open `.playwright-mcp/fa-couplet-mobile-summary.png` and check spacing, RTL alignment and the toggle's position.
- [ ] **Check `/en` on mobile.** Use the same poem at 390×844. It now has a v2 translation, so no new generation is needed.
- [ ] **Test the keyboard.** Tab to the toggle, press Enter and Space, and confirm focus is visible. This was never exercised.
- [ ] **Run `pnpm build`.** It was never run. A dev server was already on port 3000; leave the user's process alone unless they agree.
- [ ] **Inspect the 24,922 summaries without the exact prefix.** They may have no prefix or a variant the regex misses:
  ```sql
  select left(couplet_summary_fa, 40), count(*)
  from verses
  where btrim(couplet_summary_fa) <> ''
    and couplet_summary_fa not like 'هوش مصنوعی:%'
  group by 1 order by 2 desc limit 30;
  ```
  If there are variants, extend `GANJOOR_AI_PREFIX` in `src/lib/summaries.ts` and add a test.
- [ ] **Check the docs rules.** See whether `AGENTS.md` requires updates to `README.md` or `PROGRESS.md`. Neither was edited.
- [ ] **Report to the user**, covering sections 2 and 4.

After any code change, run `pnpm exec tsc --noEmit && pnpm test && pnpm lint`.

## 4. Behaviour to know about

- **Vocabulary words take priority over expansion.** On pages with vocabulary, most of the couplet is clickable words, so users expand with the toggle button or the space around the words. Tell the user, since they asked for expansion by clicking the couplet.
- **Only couplet units expand.** Prose units still send their summaries to the model but show no toggle.
- **One unexplained test result.** A Playwright click at position (4, 4) of a couplet on `/en` did not expand it, while a direct DOM click did. It may have landed on a word, but this was not confirmed. Try clicking blank space by hand.
