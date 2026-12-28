# Khazin-e-Farci

Khazin-e-Farci is a Persian-poetry website inspired by Ganjoor's reading-first layout, with our own name/branding and a minimal, functional UI.

## Scope (V1)

- Localized routes: `/fa`, `/en` (`/` redirects to `/fa`)
- Persian, English interface routes with a language switcher
- RTL for `fa`, LTR for `en`
- Vazirmatn for Persian and Roboto for English
- Home (poet list + poets by century), poet, category, poem, and search pages
- Original Persian poem text always shown
- On-demand English translation + summary on `/en` (Gemini, cached in Postgres, clearly labeled as machine translation)
- No accounts, comments, audio, or extras

## Data source and license

- Poetry data: [ganjoor/ganjoor-data](https://github.com/ganjoor/ganjoor-data) (Ganjoor)
- Dataset license: [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/)
- This project is non-commercial and includes attribution on every poem page.
- No scraping of ganjoor.net. Import is from a pinned local clone/snapshot of `ganjoor-data`.

## Stack

- Next.js (App Router, TypeScript), Tailwind CSS
- PostgreSQL (Drizzle ORM) for canonical content
- Typesense for search (Postgres fallback when Typesense is unavailable)

## Local setup

1. Install dependencies:

```bash
pnpm install
```

2. Copy env:

```bash
cp .env.example .env.local
```

3. Start Postgres + Typesense:

```bash
docker compose up -d
```

4. Push schema:

```bash
pnpm db:push
```

5. Clone Ganjoor data (pinned commit recommended):

```bash
mkdir -p data
git clone https://github.com/ganjoor/ganjoor-data.git data/ganjoor-data
# optionally: cd data/ganjoor-data && git checkout <commit-sha>
```

6. Import data:

```bash
# full import
pnpm import:ganjoor

# or a small local test import (first N poem files)
pnpm import:ganjoor ./data/ganjoor-data 2000
```

7. (Optional) build Typesense index:

```bash
pnpm index:search
```

8. Run app:

```bash
pnpm dev
```

Open http://localhost:3000 (redirects to `/fa`).

## Scripts

- `pnpm dev` - run dev server
- `pnpm build` - production build
- `pnpm lint` - ESLint
- `pnpm test` - Vitest tests
- `pnpm db:push` - push Drizzle schema to Postgres
- `pnpm import:ganjoor [dataDir] [limitPoems]` - import ganjoor-data
- `pnpm index:search` - rebuild Typesense index
- `pnpm vocab:backfill-roman-urdu [--limit=N]` - backfill Roman Urdu pronunciations for existing ready vocabularies and promote them to the current vocabulary methodology (resumable)

## Accounts and personal library

- Authentication uses Better Auth with Google OAuth only. Configure `BETTER_AUTH_SECRET` (32+ chars), `BETTER_AUTH_URL`, `GOOGLE_CLIENT_ID`, and `GOOGLE_CLIENT_SECRET` in `.env.local`.
- Add `${BETTER_AUTH_URL}/api/auth/callback/google` as an authorized redirect URI in the Google OAuth client.
- Public pages remain readable and crawlable without signing in. Sign-in (`/[lang]/signin`), profile (`/[lang]/profile`), saved poems/couplets, and poem notes are private (`noindex`) and require a session.
- Following the schema change, run `pnpm db:push` to create the Better Auth and personal library tables.

## On-demand English translation

- Only `/en` poem pages offer an explicit "Generate English translation & summary" button; `/fa` stays Persian-only.
- Generation calls Google Gemini (`GEMINI_API_KEY`, free-tier-capable fallback chain ordered best → worse in `GEMINI_MODELS`) and caches the result in `poem_translations` keyed by `(poem_id, 'en')`. Later requests are DB-only; the provider is not called again unless the poem's `source_hash` changes.
- Every translated unit appears inline beneath its corresponding Persian unit. Translations are always labeled "Machine translation — may contain errors".
- If Ganjoor provides `poem_summary_fa`, that summary is translated and labeled "Summary translated from Ganjoor's Persian summary"; otherwise a summary is generated from the poem and labeled accordingly.
- Caps (defaults): 40 verse units / 12,000 Persian characters (`TRANSLATION_MAX_UNITS`, `TRANSLATION_MAX_CHARS`). Over-cap and verse-less poems hide the button.
- Translation rate limits are DB-backed (`translation_rate_limits`) and shared by poem translations and poet descriptions. Anonymous visitors are limited per IP to 1 request per minute and 5 per UTC day; signed-in users are limited per user ID to 2 per minute and 15 per UTC day. A 300 global daily cap also applies. Limits are configurable via `TRANSLATION_ANON_MINUTE_LIMIT`, `TRANSLATION_ANON_DAILY_LIMIT`, `TRANSLATION_USER_MINUTE_LIMIT`, `TRANSLATION_USER_DAILY_LIMIT`, and `TRANSLATION_GLOBAL_DAILY_LIMIT`. Cached results and status polls don't consume quota. The generation controls show remaining daily requests, suggest signing in for higher limits, and show a toast when the per-minute limit is hit.
- `poem_translations` also stores a pending claim with a lease (`TRANSLATION_LEASE_SECONDS`) for single-flight generation and status polling via `GET /api/translations/poem?poemId=...`; `POST /api/translations/poem` triggers generation.
- `source_hash` covers canonical Persian source text and summary only, so prompt/glossary version bumps do not invalidate cached translations.

## Notes

- Century grouping uses only known valid dates from source data; missing/invalid dates are shown as unknown (no date derivation).
- Poem pages render structured verses (not raw upstream HTML) and show attribution on every poem.
