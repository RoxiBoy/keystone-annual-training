# Provisioning handoff: training storage lists

## Current status (2026-12-05)

- `AT Video Progress` and `AT Audit` were created manually in SharePoint and verified live.
- `npm --workspace @keystone/server run verify:progress -- --live` passed: create, update, read, and cleanup against `AT Video Progress`.
- `npm run smoke` reports both lists with 0 rows.
- Two more lists are required for the Knowledge Check and do **not** exist yet:
  - `AT Quiz Attempts`
  - `AT Quiz Answers`
- The app cannot create them with its current per-site grant. `POST /sites/{siteId}/lists` returns `403 accessDenied` because the `Sites.Selected` grant is `write`; creating lists needs `manage`.
- No existing production list, column, or row has been modified.

## What must be created

Create only these two lists, with the internal column names below. Both are `genericList` lists. Do not add these columns to an existing list.

### `AT Quiz Attempts`

One row per Knowledge Check attempt. Written only by the training app.

- `Title` — single line of text (built-in). Stores the attempt GUID.
- `EmployeeID` — single line of text, indexed.
- `TrainingYear` — number, 0 decimal places, indexed.
- `QuizVersion` — single line of text.
- `AttemptNumber` — number, 0 decimal places.
- `Status` — choice: `In Progress`, `Submitted`, `Expired`, `Voided`. No free-text entry.
- `StartedAt` — date and time.
- `SubmittedAt` — date and time.
- `ExpiresAt` — date and time.
- `Score` — number, 0 decimal places.
- `TotalPoints` — number, 0 decimal places.
- `CorrectCount` — number, 0 decimal places.
- `PassingScore` — number, 0 decimal places.
- `Passed` — yes/no (boolean).
- `DurationSeconds` — number, 0 decimal places.
- `DraftAnswersJSON` — multiple lines of text (plain text, no rich text).
- `IPHash` — single line of text.
- `UserAgentHash` — single line of text.
- `VoidReason` — multiple lines of text (plain text).

### `AT Quiz Answers`

One row per question per attempt, for reporting and audit.

- `Title` — single line of text (built-in). Stores `<attemptId>-<questionId>`.
- `AttemptID` — single line of text, indexed.
- `EmployeeID` — single line of text, indexed.
- `TrainingYear` — number, 0 decimal places, indexed.
- `QuestionID` — single line of text.
- `Topic` — single line of text.
- `SelectedOption` — single line of text (`A`, `B`, `C`, or `D`).
- `IsCorrect` — choice: `Yes`, `No`. No free-text entry.
- `PointsAwarded` — number, 0 decimal places.

The exact definitions live in `src/server/src/config/provisioning.ts`. The app only needs the internal column names, so display names may differ.

## How to create them

### Option A: a site owner creates them in SharePoint

1. Open the site: `https://keystonehomecarellc.sharepoint.com/sites/KeystoneHomeCareOperations`.
2. Create a blank list named `AT Quiz Attempts` and add the columns above.
3. Create a blank list named `AT Quiz Answers` and add the columns above.
4. Do not add the columns to any existing list.

### Option B: raise the per-site grant to `manage`

`manage` is the smallest role that can create lists on one site; it is still scoped to this site only.

```powershell
Connect-MgGraph -Scopes "Sites.FullControl.All"

$siteId = "keystonehomecarellc.sharepoint.com,3d5d980b-40cf-4955-8664-8a0d89153cbb,aef283c7-2d68-4008-8c58-cc7d9f9596ea"
$appId  = "41f63c1a-95f0-4915-9f82-0dc6ba72187b"

$grants = Invoke-MgGraphRequest -Method GET `
  -Uri "https://graph.microsoft.com/v1.0/sites/$siteId/permissions"

$grant = $grants.value | Where-Object {
  $_.grantedToIdentities.application.id -eq $appId
}

if (-not $grant) {
  throw "No site grant found for $appId. Create one with roles=@('manage') first."
}

Invoke-MgGraphRequest -Method PATCH `
  -Uri "https://graph.microsoft.com/v1.0/sites/$siteId/permissions/$($grant.id)" `
  -Body @{ roles = @("manage") }
```

Then run, from the repo root:

```powershell
npm run provision                 # dry run; should show only the two quiz lists as missing
npm run provision -- --apply      # creates only AT Quiz Attempts and AT Quiz Answers
npm run smoke                     # read-only; should report all four project lists
```

## Verify after creation

- `npm run provision` (dry run) should report both quiz lists as unchanged, or `[ok]` when they match.
- `npm run smoke` should list `AT Quiz Attempts` and `AT Quiz Answers` with row counts.
- `GET /api/v1/health/deep` should report `provisioning.readyForQuiz: true`.
- `GET /api/v1/quiz` should report `available: true` once the employee has completed all videos.
- `POST /api/v1/quiz/attempts` should return `200` with the question set, not `409 NOT_PROVISIONED`.

## What remains read-only until then

- `GET /api/v1/quiz` still answers `200`, but reports `available: false` and a user-facing provisioning note.
- `POST /api/v1/quiz/attempts` returns `409 NOT_PROVISIONED`.
- Video progress, playback, the training dashboard, the quiz gate, and certificate gates still work.
- The app never writes quiz attempts to the existing tracker or any other production list.
- No quiz answer key is stored in SharePoint or sent to the browser; it lives only in server code at `src/server/src/config/quiz.ts`.
