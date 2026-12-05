# Build status and validation record

Last verified: 2026-12-05

## Toolchain

| Component | Version |
|---|---|
| Node.js | 24.22.1 |
| npm | 11.19.1 |
| TypeScript | 5.8.x |
| Fastify | 5.x |
| Vite | 6.4.6 |
| React | 18.3.1 |
| React Router DOM | 7.18.7 |
| Zod | 4.6.7 |

Workspaces: `src/server` (`@keystone/server`) and `src/web-app` (`@keystone/web-app`), managed from the repo root.

## Dependency security decision

`npm audit` reported 3 production advisories (2 high, 1 moderate) on 2026-12-04:

- `react-router` 6.x — open redirect and ReDoS advisories.
- `zod` < 4.6.6 — memory exhaustion on oversized constrained collections.

Both were upgraded to their first fixed majors (`react-router-dom@^7.18.7`, `zod@^4.6.7`) with the user's approval. The codebase used only APIs that remain available in the new majors:

- Router: `BrowserRouter`, `Routes`, `Route`, `Link`, `NavLink`, `Navigate`, `Outlet`, `useNavigate`, `useParams`. Client-side SPA only; no SSR, no dynamic redirect targets, no `matchPath` on untrusted input.
- Zod: `z.object`, `z.enum`, `z.preprocess`, `z.coerce.number`, `z.string().uuid()`, `safeParse`, `ZodError.issues`. Inputs are bounded by the 1 MB Fastify body limit.

`npm audit --omit=dev` now reports **0 vulnerabilities**.

Rollback snapshot of the pre-upgrade manifests and lockfile is at `%TEMP%\opencode\keystone-dep-backup`.

## Validation matrix

| Check | Command | Result |
|---|---|---|
| Typecheck (both workspaces) | `npm run typecheck` | Pass |
| Production build (both workspaces) | `npm run build` | Pass |
| SharePoint read-only smoke | `npm run smoke` | Pass; real playback grant issued |
| Preview-mode browser E2E | headless Edge via CDP | 14/14 checks |
| Employee auth flow | temp instance, name-only login | login 200, `/me` 200, video token 200, invalid login 400, logout 200, post-logout 401 |
| Video progress logic (in-memory) | `npm run verify:progress` | Pass; upsert, 90% threshold, completion never downgraded, one audit event |
| Live video progress probe | `npm --workspace @keystone/server run verify:progress -- --live` | Pass; create, update, read, and cleanup against `AT Video Progress` |
| Quiz logic (in-memory) | `npm run verify:quiz` | Pass; grading, 80% boundary, required acknowledgment, cooldown, attempt caps, answer-key secrecy |
| API integration (in-memory) | `npm run verify:api` | Pass; auth guard, progress save, quiz lifecycle, step derivation, certificate gates, missing-list fallback, error mapping |
| Live dev server boot | temp `npm run dev:server` | `/api/v1/health/deep` 200 with provisioning state; invalid login `400`; unauthenticated `/videos` `401` |
| Provisioning dry-run | `npm run provision` | `AT Video Progress` and `AT Audit` report `[ok]`; `AT Quiz Attempts` and `AT Quiz Answers` are planned |
| Provisioning apply | `npm run provision -- --apply` | `AT Video Progress` and `AT Audit` were created manually; quiz lists remain blocked by `403 accessDenied` until created |
| Production audit | `npm audit --omit=dev` | 0 vulnerabilities |

The preview E2E covers: preview dashboard, six-module library, 0-of-6 start state, player title, sample-clip source, mark-as-watched, browser persistence, player completion state, 1-of-6 library update, completed module card, dashboard step progress, quiz gate, forms page, and read-only admin view.

## Still gated (not changed by this validation)

1. **Employee access codes** — `TrainingCode` is empty on all 109 folders and absent from the roster; login returns `409 ACCESS_CODE_NOT_PROVISIONED` until a code source is provisioned.
2. **Form lists** — TB, Hep B, health statement, and acknowledgment lists do not exist; creation needs approval.
3. **Quiz storage** — `AT Quiz Attempts` and `AT Quiz Answers` do not exist yet. The app, server logic, API, and frontend flow are complete, but the site grant is `write` and creating lists needs `manage`. See `notes/provisioning-handoff.md` for the exact columns and manual instructions. Until they exist, `/quiz` reports `available: false`, start returns `409 NOT_PROVISIONED`, and video progress, playback, and certificate gates keep working.
4. **Quiz source and content approval** — `Keystone DCW Quiz Questions` has 35 rows (`DCW-2026-V1`) with a duplicate `Q001`; it is a general caregiver quiz, not the plan's annual 10-question EVV/compliance key. The annual question bank is a draft in `src/server/src/config/quiz.ts` (`annual-2026-v1`, `contentStatus: draft-pending-approval`) and must be approved by management before the live pilot. The answer key never enters the web bundle or SharePoint.
5. **Admin authentication** — Entra OIDC/admin roles are not implemented; admin routes are read-only and gated by `ALLOW_INSECURE_ADMIN`.
6. **Year-stamped lists** — decide stable-list vs new-list-per-year for tracker/history.
7. **Roster reconciliation** — 94 roster rows, 109 folders, 89 matched, 5 rows without folders, 20 unmatched folders.
8. **Outstanding inputs** — SMTP credentials, certificate assets/signatory, and form content approval.

`AT Video Progress` and `AT Audit` were created manually by the site owner. The only live writes to them are the `verify:progress --live` probe row (created and deleted) and the app's normal training writes. The app's own attempt to create lists was rejected with `403` before anything was created. Existing-list writes remain limited to the four project lists once the quiz lists exist; no production list is written.

## Video progress slice

- Server: `VideoProgressService` upserts by `EmployeeID` + `TrainingYear` + `VideoKey` with an in-process lock, derives completion at 90%, and never downgrades a completed row. `AuditService` appends `Video Completed` events without blocking training data on audit failure.
- API: `GET /videos` returns the progress map; `POST /videos/:key/progress` validates and stores bounded playback data; `GET /training/current` and `GET /certificate` derive video completion from progress rows instead of writing to the existing tracker.
- Frontend: the player saves every 5 seconds and on pause, resumes from the stored position, marks completion at 90%, and shows save errors without stopping playback. Preview mode keeps the same behaviour in `localStorage`.
- Provisioning: idempotent dry-run by default; `--apply` creates only the project lists and their columns, then writes one `Job Run` audit row.

## Knowledge Check slice

- Server: the question bank and answer key live only in `src/server/src/config/quiz.ts` and are never imported by the web app. The bank is 10 scored questions plus 1 required unscored acknowledgment, with an 80% pass mark, 3 attempts, a 24-hour cooldown after a failure, and a 2-hour attempt TTL.
- Grading: `gradeAnswers` validates every question, enforces the required acknowledgment, and returns score, per-topic totals, and pass/fail. `evaluateAttemptState` is the single source of truth for resume, cooldown, pass, and attempt-cap rules.
- API: `GET /quiz` reports readiness and limits; `POST /quiz/attempts` starts or resumes; `PATCH /quiz/attempts/:id` autosaves drafts; `POST /quiz/attempts/:id/submit` grades once and is idempotent. Submitting an incomplete attempt returns `422 QUIZ_INCOMPLETE`; a cooldown returns `429 QUIZ_COOLDOWN`; a used-up allowance returns `409 QUIZ_MAX_ATTEMPTS`; a passed employee gets `409 QUIZ_ALREADY_PASSED`.
- Storage: `AT Quiz Attempts` holds one row per attempt with `DraftAnswersJSON` for autosave. On submit, typed `AT Quiz Answers` rows are materialized one per question. Quiz attempts are authoritative; the tracker is only a fallback, so no production tracker row is written.
- Certificate: the quiz gate is derived from passing attempts, not from tracker columns.
- Frontend: one question per screen with Back/Next, a question navigator, debounced autosave with a saved/error indicator, resume of an open attempt, server-graded results, per-topic feedback, cooldown messaging, and a clear draft-content notice. Preview mode uses a separate generic sample quiz; the real answer key is not in the bundle.
- Provisioning: the two quiz lists are defined in `src/server/src/config/provisioning.ts` and reported by smoke and deep health; they must be created manually because the app grant is `write`, not `manage`.

The API integration test also caught and fixed a Fastify ordering issue: route plugins were registered before the custom error handler, so validation failures could fall through to Fastify's default `500`. The handler is now installed before route registration, and the test asserts `400 VALIDATION_FAILED` and `404 NOT_FOUND` through the real `buildApp` path.
