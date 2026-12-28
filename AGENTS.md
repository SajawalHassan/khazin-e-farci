<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

# Khazin-e-Farci — Agent Guide

## What this is
Non-commercial Persian-poetry reader (Ganjoor-inspired, own branding). Data source: local pinned clone of `ganjoor/ganjoor-data` (CC BY-NC-SA 4.0). No ganjoor.net scraping. Original Persian is canonical; Persian and English are UI locales; only `/en` offers on-demand machine generation.

## Stack / commands
- Next.js 16 App Router (TS, React 19), Tailwind 4, Drizzle ORM + `postgres`, Typesense (optional), Zod 4, Vitest, ESLint.
- `pnpm dev|build|lint|test` · `pnpm db:push|generate|migrate|studio` · `pnpm import:ganjoor [dataDir] [limitPoems]` · `pnpm index:search` · `pnpm vocab:backfill-roman-urdu [--limit=N]`.
- Env: see `env.example`. `DATABASE_URL` required for DB-backed features; `GEMINI_API_KEY` required for generation; Typesense/Search vars optional (search falls back to Postgres).

## Architecture (how it fits)
- `src/app/[lang]/...`: localized routes (`fa|en`; `/` -> `/fa` via `src/proxy.ts`). Layout sets `lang/dir/font` (`rtl` fa, `ltr` en). Pages are server components; heavy reads are behind `Suspense` and `connection()`.
- Route map: home (`page.tsx`), poets list, poet (`poets/[slug]`), category/poem (`poets/[slug]/[...path]` resolves poem first, else category), century (`poets/by-century/[century]`), search. `src/lib/routes.ts` maps upstream Ganjoor `fullUrl` (`/hafez/...`) to app route (`/{lang}/poets/hafez/...`).
- `src/lib/db/schema.ts`: canonical tables (`poets`, `categories`, `poems`, `poem_sections`, `verses`, `poet_century`, `ingest_snapshot`, `source_credits`, `ui_strings`) + generated-cache tables (`poet_translations`, `poem_translations`, `category_translations`, `translation_rate_limits`, `global_dictionary`, `poem_vocabularies`, `poem_vocabulary_words`). `source_hash`/methodology hashes key cache validity.
- `src/lib/db/queries.ts`: all read queries (Drizzle/sql). Search fallback lives here (`searchPoems` ILIKE over title, full title, summary, and verses). `connection()` is called before DB reads.
- `src/lib/search/*`: Typesense client/schema/indexer; `search/search.ts` prefers Typesense, catches and falls back to Postgres query.
- `src/lib/import/*` + `scripts/import-ganjoor.ts`: deterministic import from local ganjoor-data JSON (manifest/poets/categories/poems). Clears content tables, inserts snapshot/credits, two-pass categories, chunked verses, applies category ordering. Never invent data; missing fields stay null/unknown.
- `src/lib/translations/*`: on-demand poem translation + poet description (English only). Poem path (`service.ts`, `units.ts`, `prompt.ts`, `schema.ts`, `validate.ts`, `store.ts`) and poet-description path (`poet-service.ts`, `poet-units.ts`, `poet-prompt.ts`, `poet-validate.ts`, `poet-store.ts`). Flow: canonicalize units -> eligibility/caps -> cache check -> DB-backed rate limit + lease claim (single-flight) -> Gemini fallback chain (`gemini.ts`, `models.ts`, `model-health.ts`, `glossary.ts`) -> strict Zod/validation -> persist. Prompt/hash/config separated (`config.ts`, `hash.ts`, `http.ts`). Route handlers (`src/app/api/translations/{poem,poet}/route.ts`) return JSON status (`ready|pending|failed`); client button polls.
- `src/lib/vocab/*`: on-demand poem vocabulary (English meanings + Roman Urdu pronunciation). Extract every Persian-script token under shared segmentation policy (`extract.ts`, `normalize.ts`, `policy.ts`) -> eligibility/caps -> reusable lexical entries in `global_dictionary` -> per-poem occurrences/contextual meanings in `poem_vocabularies`/`poem_vocabulary_words` (`store.ts`, `cache.ts`, `service.ts`) with rate limits/leases like translations. Prompts/schemas/validation in `prompt.ts`/`schema.ts`/`validate.ts`; methodology hashes in `config.ts`; rendering helpers in `render.ts`; Roman Urdu validation/backfill in `roman-urdu.ts`/`roman-urdu-backfill.ts`. Route: `src/app/api/vocabulary/poem/route.ts`.
- `src/components/*`: small UI; `generate-translation.tsx` exports `GenerateTranslationButton` (poet) and the combined /en `GeneratePoemArtifacts` controller for poem translation+vocab generation/polling/retry states; `vocabulary-popover.tsx` displays generated word meanings; server pages decide eligibility and pass displayable cached data.
- `src/lib/i18n.ts`: locale/dir/font helpers + UI string lookup; copy lives in `src/lib/messages/{en,fa}.ts` (`en` defines `MessageKey`, `fa` is typed against it, tests enforce matching keys). `text.ts`/`display.ts`/`poet-display.ts`/`slug-display.ts`/`directory.ts`/`editorial.ts` handle formatting, display names, directory grouping, and curated real works.

## Change rules (strict)
- Make the smallest correct change. Do not rewrite working files/modules just to "clean up" unrelated code.
- Modularize by responsibility; keep files focused. ~300 LOC is a warning threshold—split before files become multi-purpose.
- Match existing patterns/naming/path aliases (`@/*`). Reuse existing helpers/stores/validators before adding new ones.
- No speculative abstractions, no dead code, no silent fallbacks that hide bad data.

## Rulebook
- Do not explain basic concepts, repeat the prompt, or paste full code blocks already saved to files.
- Be direct and brief: only what is necessary.
- Treat AI output as untrusted. Never accept "fixed/done" verbally; run an automated check and rely on observed output.
- Closed-world / zero invention: never guess, estimate, or silently fill missing data. If data is missing/unverifiable or a value cannot be computed, return/print `NOT QUANTIFIED` or throw a clear error. Missing source fields remain missing.
- Targeted edits only; preserve unrelated behavior.

## QA / proof of work
- Run the narrowest relevant checks, then broader ones when warranted: `pnpm lint`, `pnpm exec tsc --noEmit`, `pnpm test` (or a specific vitest file). For UI changes, run the app and verify with Playwright MCP (real interaction, console/network, screenshots, desktop+mobile); fix and retest; stop dev server when done.
- Use existing tests. Do not weaken/modify tests just to pass. Add unit tests for non-trivial logic and edge cases (parsing, normalization, eligibility/caps, hashing, validation, route mapping, error states). Do not add tests for every trivial copy/style tweak.
- For data work, never process large raw datasets in chat; use deterministic scripts and compact JSON/summary output.

## Reliability tooling (use deliberately)
- ESLint (`eslint.config.mjs`, Next/core-web-vitals + TS): catches bad imports/hooks/unused vars/patterns. Keep lint clean.
- TypeScript strict (`tsconfig.json`, `strict: true`): enforce correct data shapes across modules; prefer explicit types at boundaries; run `tsc --noEmit`.
- Zod: runtime validation at untrusted boundaries only (API request bodies/query params, env/config parsing, Gemini/model JSON responses, external/imported payloads, form/input boundaries). Do not add Zod everywhere for nominal typing; internal trusted values can rely on TS.

## File ops / data safety
- One clear responsibility per file; colocate domain logic under the owning `lib/<domain>/`.
- Never invent source/license/translation/vocabulary content. Generated text must remain machine-labeled and traceable (model/prompt/hash/source metadata as implemented).
- Keep secrets out of code/logs; use env vars. Do not commit local data dumps or `.env.local`.
