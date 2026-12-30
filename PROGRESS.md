# PROGRESS: Custom Persian translation and community feed

Handoff from session `ses_d37511e13ffed30PLmbOKAy39Y` (12/31/2026), written from the session log only. The repository was not inspected, so check `git status` and `git diff` first.

**Status: both user requests are implemented. The session stopped during final verification of the second one, before cleanup and the final report.**

- Repo: `/home/sajawal/Documents/coding/web/khazin-e-farci`
- Stack: Next.js 16.5.3, React 19, Postgres, Drizzle, Better Auth (Google only), Gemini, Zod 4, Vitest, pnpm
- **Do not overwrite the repo's own `PROGRESS.md` with this file.** It belongs to an earlier, finished feature (couplet summaries).
- **Read `AGENTS.md` first.** It asks, among other things, to read the relevant Next.js guide in `node_modules`, to QA UI changes in a real browser (Playwright MCP), and never to invent content. Generated text must stay machine-labeled and traceable.
- **Nothing is committed.** No commit was requested.

---

## 1. What was requested

**First request:** plan thoroughly, ask questions until nothing is vague, then implement and test:
custom Persian text or photo translation, an appropriateness check, private/public posts, a public feed, likes/dislikes/reports, and notifications.

**Second request (follow-up):**
1. Generate vocabulary along with translations.
2. Show community posts as compact cards so more fit.
3. Say "post author: [username]" instead of "by [username]".
4. Use UUIDs instead of sequential numbers.

## 2. Decisions already made by the user (do not re-ask)

| Topic | Decision |
|---|---|
| Credits | Use the existing daily translation quota. Text costs 1, photo costs 3 |
| Who can submit | Signed-in users only |
| Photo flow | Transcribe, user reviews and edits, then translate. The image is never stored |
| Photo charge timing | All 3 charged **at transcription**. Abandoning keeps the charge |
| Refunds | Appropriateness rejection is charged. Technical failure is not |
| Photo with no readable Persian | Counts as a rejection (charged) |
| Text grouping | Pairs of lines form a couplet. Blank lines reset pairing |
| Appropriateness check | Custom submissions only. Ganjoor archive is unaffected |
| Language | Persian input only. English input is rejected |
| Visibility | Private by default. Owner can toggle or delete at any time |
| Public page | Community / انجمن at `/[lang]/community` |
| Reactions | Signed-in only, one per user (like or dislike), removable and switchable, no self-reactions |
| Moderation | Report button plus admin page. Admins come from `ADMIN_EMAILS`. No auto-hide |
| Notifications | Likes on my post, removal of my post, my report leading to removal. Dismissed reports do not notify |
| Notification UI | Header bell with badge plus page. Refresh on reload or navigation only, **no polling** |

## 3. What is done

### First request
- **Routes:** `/[lang]/submit`, `/[lang]/community`, `/[lang]/community/[id]`, `/[lang]/notifications`, `/[lang]/admin/reports`, `/api/community/transcribe`, `/api/community/translate`.
- **Logic** in `src/lib/community/`: config, schema, parser, prompt, validation, translation and transcription services, store, queries, mutations, actions, display, messages.
- **Also:** `src/lib/auth/admin.ts` and `admin-emails.ts`, custom credit reserve/refund in `translations/rate-limit*.ts`, image support in `translations/gemini.ts`, photo draft leases, notification bell, "My translations" on the profile, FA/EN strings, `styles/community.css`, `ADMIN_EMAILS` in `env.example`.
- **Database:** tables `custom_submissions`, `custom_photo_drafts`, `submission_reactions`, `submission_reports`, `notifications`.
- **Verified at the time:** 188/188 tests, `tsc`, lint, build, and Playwright QA of the main flows on desktop and mobile in FA and EN.

Key config (`src/lib/community/config.ts`): images up to 10 MB (JPEG, PNG, WebP, HEIC, HEIF), page size 10, draft lease 90 s, report reasons `spam, inappropriate, off_topic, harassment, copyright, other`. Unit and character limits reuse the translation limits (40 units, 12,000 characters).

### Second request

**Vocabulary**
- New `src/lib/vocab/custom.ts`: `generateCustomVocabulary()` and `displayableCustomVocabulary()`. It reuses the poem vocabulary extraction, prompts, validators and `global_dictionary` (with `sourcePoemId: null`).
- The result is stored as JSON in the new column `custom_submissions.vocabulary_body`.
- It runs synchronously **after** the submission is saved. If it fails, the error is logged and the translation is still kept.
- Costs no extra credits and does not use the vocabulary rate limits.
- The detail page shows clickable words and `VocabularyPopover` in both locales.
- Related edits: `vocab/schema.ts`, `vocab/store.ts` (nullable `sourcePoemId`), `vocab/prompt.ts` (omits an empty "Poet:" line), `community/store.ts` (`updateSubmissionVocabulary`), `poem-body.tsx` (`poemId: number | string`).

**Compact cards**
- Responsive grid with `minmax(min(100%, 17rem), 1fr)`: 4 columns on desktop, 1 on mobile.
- The card no longer repeats the first line under the title (`display.excerptFa.slice(1)`).

**Author label**
- `communityBy` is now "post author: {name}" (FA: "نویسندهٔ پست: {name}"). `name` is the Google display name, since there is no username field.

**UUIDs**
- Submission, report and notification IDs and their foreign keys are UUIDs, with types and Zod schemas updated.
- The local community tables were **dropped and recreated** with raw SQL (they were empty).

**Tests**
- New `tests/vocab/custom.test.ts`. Extended the community service and core tests. Service tests inject `generateVocabulary` so they never call Gemini or the database.

### Verification of the second request

Automated, **run before the last two edits** (see 4.1): 194/194 tests in 30 files, `tsc` clean, lint 0 errors and 3 existing warnings, build succeeded.

Browser and API checks that passed:
- Text submission through the API and the UI, with vocabulary stored and the popover working (UI run about 12.5 s).
- Photo transcribe then translate, with vocabulary (translate step about 6 s).
- Compact cards on desktop, mobile and FA; author label.
- Like, report, admin "Remove content", visibility toggle, delete.
- Owner's notifications page and unread badge.
- Console: no errors, only an existing smooth-scroll warning.

## 4. What is left, and how to do it

### 4.1 Re-run the checks (required)
`community/page.tsx` and `community.css` changed after the last test and build run.

```bash
pnpm exec tsc --noEmit
pnpm test
pnpm lint
pnpm build
```
Expected: 194 tests passing, lint with 3 warnings only.

### 4.2 Finish browser QA after the UUID change
The session was about to test mark-as-read. Not yet re-tested:
- [ ] Notifications: "Mark as read" and "Mark all as read" (`src/components/notification-list.tsx`), and the header badge updating.
- [ ] Reactions: dislike, switching, removing.
- [ ] Admin "Dismiss" (must create no notification).
- [ ] Reporter's "content removed" notification (log in as the viewer).
- [ ] FA detail page vocabulary popover.

How:
1. A dev server may still be running on port 3000, started with `ADMIN_EMAILS=admin@test.local pnpm dev` (log in `/tmp/opencode/khazin-dev.log`). Restart it that way if needed.
2. Test users `qa-owner`, `qa-viewer`, `qa-admin` exist. Their signed cookie values are in `/tmp/opencode/qa-tokens.json`.
3. In the browser on `localhost:3000`, set the cookie `better-auth.session_token=<value>; path=/`, then reload. Change the value to switch users.
4. If the tokens are gone, re-run the seed: copy `/tmp/opencode/seed-qa.mjs` into the repo root (so it can import `postgres`), run it with `node`, redirect the output to the tokens file, then delete the copy.
5. Admin buttons use `window.confirm`. Set `window.confirm = () => true` first, or handle the dialog.
6. Pages stream in, so wait for content before taking screenshots or measuring.

### 4.3 Clean up QA data
- Delete the three test users. Their sessions, posts, reactions, reports and notifications cascade:
  ```sql
  DELETE FROM "user" WHERE id IN ('qa-owner','qa-viewer','qa-admin');
  ```
- In `translation_rate_limits`, remove the QA users' buckets and subtract their usage from the global daily bucket. Inspect the rows first. This session's QA appears to have used 5 credits (text 1 + text 1 + photo 3), likely under `translation_global:2026-12-30`.
- Stop the dev server.
- Remove QA files in `.playwright-mcp/` (screenshots, `qa-persian-photo.png`) and `/tmp/opencode/` (tokens, seed script, log).
- QA words added to `global_dictionary` are reusable cache and can stay.

### 4.4 Send the final report
The user has not been told the second request is finished. Cover the four changes, the check results, and the points in section 5.

## 5. Caveats to tell the user

- **No migration file.** `drizzle/` is empty, and `pnpm db:push` prompts to delete legacy tables, so tables were created by hand. **Do not accept that prompt.** Other environments need the schema applied from `src/lib/db/schema.ts`. A database with the older integer-ID tables needs them converted; dropping them deletes their data.
- **Set `ADMIN_EMAILS`** or nobody can moderate.

## 6. Open risks (identified, not fixed or tested)

These are optional and were not requested. Ask the user before expanding scope.

- **Timeouts on long texts.** `/api/community/translate` has `maxDuration = 60` and vocabulary runs inside that request. A long submission could time out after the post is already saved, and the user might resubmit. Options: raise `maxDuration` or move vocabulary to a background step.
- **No vocabulary retry.** A failed or skipped generation leaves that post without vocabulary for good.
- **Stale vocabulary is hidden.** If the vocabulary methodology or dictionary hash changes, older custom posts lose their vocabulary, with no way to regenerate.
- **Huge `?page=` values** on the community page are not bounded and might cause a query error.
