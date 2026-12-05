# Keystone SharePoint Schema — Discovery Record

Captured: 2026-12-04  
Method: Microsoft Graph, app-only (`Sites.Selected`), **read-only**. No lists, items, folders, or files were created, modified, or deleted.

## 1. Connection and identity

| Item | Value |
|---|---|
| Tenant ID | `283a4a41-6f24-4f01-b445-a1595c23eca7` |
| App registration | `Keystone Training API` |
| App (client) ID | `41f63c1a-95f0-4915-9f82-0dc6ba72187b` |
| Graph permission | Application `Sites.Selected` (admin-consented) |
| Site grant | `roles: ["write"]` on the site below |
| Permission ID | `aTowaS50fG1zLnNwLmV4dHw0MWY2M2MxYS05NWYwLTQ5MTUtOWY4Mi0wZGM2YmE3MjE4N2JAMjgzYTRhNDEtNmYyNC00ZjAxLWI0NDUtYTE1OTVjMjNlY2E3` |
| Site URL | `https://keystonehomecarellc.sharepoint.com/sites/KeystoneHomeCareOperations` |
| Site ID | `keystonehomecarellc.sharepoint.com,3d5d980b-40cf-4955-8664-8a0d89153cbb,aef283c7-2d68-4008-8c58-cc7d9f9596ea` |
| Site display name | `Keystone Home Care Operations` |

Verified token claims: `aud=https://graph.microsoft.com`, `roles=Sites.Selected`, correct tenant and app ID. Graph calls to the site succeed.

> The app grant is **site-collection scoped**. It can write to any list or library in this site. This is intentional (one site instead of tenant-wide `Sites.ReadWrite.All`) but means the app identity is a high-trust principal inside the site.

## 2. Lists and libraries

| Name | Template | ID |
|---|---|---|
| `2026 Annual Training Tracker` | genericList | see discovery JSON / resolve by name |
| `2026 Quiz Attempt History` | genericList | see discovery JSON / resolve by name |
| `Keystone Employee Compliance Tracker` | genericList | see discovery JSON / resolve by name |
| `Keystone DCW Quiz Questions` | genericList | see discovery JSON / resolve by name |
| `Keystone DCW Policy Master` | genericList | see discovery JSON / resolve by name |
| `Keystone DCW Policy Acknowledgements` | genericList | see discovery JSON / resolve by name |
| `Keystone DCW Applicant Quiz Attempts` | genericList | see discovery JSON / resolve by name |
| `Keystone DCW Applicant Clearances` | genericList | see discovery JSON / resolve by name |
| `Employee Training List` | genericList | `9f27dbda-2e90-477a-89a1-0bc39e4c7ad9` (0 items) |
| `Shared Documents` | documentLibrary | `832ef74b-57cc-4f6e-b373-2bbe602f1a86` |
| `AgentAssets` | documentLibrary | `aa9c00ba-5c09-448b-9a23-0196eb72b783` |
| `Compliance Data` | documentLibrary | `60b645a0-ecdf-4722-ab10-32f6ba3dd5d9` |

Item counts observed: tracker `4`, history `9`, roster `94`, quiz questions `35`, policy master `19`, policy acknowledgements `0`, applicants `1`, `Employee Training List` `0`.

## 3. `2026 Annual Training Tracker` — internal columns

One row per employee per year, but the list name is year-stamped. The plan's `AT Annual Training` list does **not** exist; this is the tracker in use.

| Display name | Internal name | Type | Choices / notes |
|---|---|---|---|
| Title | `Title` | text | Not a reliable key; use `EmployeeID` + `TrainingYear` |
| Employee ID | `EmployeeID` | text | |
| Employee Name | `EmployeeName` | text | |
| Training Year | `TrainingYear` | number | |
| Employment Status | `EmploymentStatus` | choice | `Active`, `Inactive`, `Choice 3` |
| Training Status | `TrainingStatus` | choice | `Assigned`, `In progress`, `Retake Required`, `Retraining Required`, `Forms Pending`, `Complete` |
| Video Completed | `VideoCompleted` | boolean | |
| Video Completion Date | `VideoCompletionDate` | dateTime | |
| Attempt Count | `AttemptCount` | number | |
| Latest Count | `LatestCount` | number | Quiz score per notes; see anomaly below |
| Final Passed | `FinalPassed` | boolean | |
| Last Attempt Date | `LastAttemptDate` | dateTime | |
| Retraining Required | `RetrainingRequired` | boolean | |
| Retraining Completed | `RetrainingCompleted` | boolean | |
| Forms Signed | `FormsSigned` | boolean | |
| Acknowledgement Signed | `AcknowledgementSigned` | boolean | Spelled correctly in the real list |
| Certificate Issued | `CertificateIssued` | boolean | |
| Certificate Link | `CertificateLink` | hyperlink | |
| Completion Date | `CompletionDate` | dateTime | |
| Current Attempt Cycle | `CurrentAttemptCycle` | number | |
| Employee Email | `EmployeeEmail` | text | |
| Last Training Reminder Date | `LastTrainingReminderDate` | dateTime | |
| Last Training Reminder Level | `LastTrainingReminderLevel` | text | |
| Assigned Date | `AssignedDate` | dateTime | |
| Due Date | `DueDate` | dateTime | |
| TB Screening Completed | `TBScreeningCompleted` | boolean | |
| Hep B Form Completed | `HepBFormCompleted` | boolean | |
| Health Statement Completed | `HealthStatementCompleted` | boolean | |
| Baseline TB Risk Assessment Complete | `BaselineTBRiskAssessmentComplete` | boolean | Truncated by SharePoint's 32-character limit |

Anomaly: the pre-existing `Test` row has `LatestCount = 110` with `AttemptCount = 3`, which cannot be produced by "correct answers × 10, max 100". Treat the test row as test data, not a scoring rule.

## 4. `2026 Quiz Attempt History` — internal columns

| Display name | Internal name | Notes |
|---|---|---|
| Title | `Title` | |
| Employee ID | `EmployeeID` | |
| Employee Name | `EmployeeName` | |
| Training Year | `TrainingYear` | |
| Attempt Number | `AttemptNumber` | |
| Attempt Cycle | `AttemptCycle` | |
| Submission Date/Time | `SubmissionDate_x002f_Time` | Slash encoded as `_x002f_` |
| Score | `Score` | |
| Result | `Result` | Choices `Pass` / `Fail`; a stored value is `FAIL` (case mismatch) |
| Retraining Triggered | `retrainingTriggegred` | Spelling is intentional; stored as-is |
| Response/Submission ID | `Response_x002f_SubmissionID` | Slash encoded |

## 5. `Keystone Employee Compliance Tracker` — the real roster

The roster is **not** the folder library. It is a list with 94 items. The folder library has 109 employee folders. The two must be reconciled.

| Display name | Internal name | Type | Notes |
|---|---|---|---|
| Title | `Title` | text | Appears as `First Last` but examples (`Acharya Dipika`, `Adhikari Achyut`) look like `Last First`. Login must tolerate either token order. |
| Employee ID | `EmployeeID` | text | `E001`, `E004`, … |
| Employee Status | `EmployeeStatus` | text/choice | `Active` |
| Employee Email | `EmployeeEmail` | text | Present; this is the email source |
| Phone | `Phone` | text | |
| Address fields | (discovery JSON) | text | Not used by the app |

No `AccessCode`, `AccessCodeYear`, `CodeIssuedAt`, `AssignmentSentDate`, or `SessionVersion` columns exist yet. No `FolderPath` column exists yet.

## 6. Employee folder library

Library: `Shared Documents` (drive ID resolved from list `832ef74b-57cc-4f6e-b373-2bbe602f1a86`).

```
Shared Documents/
  Keystone Employees/
    Active Employees/       109 folders named "E001 - Acharya Dipika"
    Inactive Employees/     empty
```

Each sampled employee folder currently contains only `Clearances/`. No `Annual Training/` folder exists yet.

Library columns `ApplicantID`, `EmployeeID`, `TrainingCode` exist, but **`TrainingCode` is empty on every employee folder**, and `ApplicantID` / `EmployeeID` are empty on the folders as well. The folder name is the only reliable employee-folder key today.

Consequence: the planned access-code login has no data source. Codes must be provisioned (roster columns or restricted list) before employee login can work.

Current reconciliation (verified 2026-12-04 by the app's readiness report):

| Measure | Count |
|---|---|
| Roster rows | 94 |
| Employee folders | 109 |
| Roster rows matched to a folder | 89 |
| Roster rows with no matching folder | 5 |
| Folders with no matching roster row | 20 |
| Roster rows missing an email | 0 |
| Roster rows with an access code | 0 |

The 20 unmatched folders are a mix of the 15-folder surplus plus folders whose names do not expose a clean `E###` key. Reconcile these with the office before assignment.

## 7. Training videos

Location: `Shared Documents/Annual Training Videos/`

| File | Size | MIME |
|---|---|---|
| `Module-1.mp4` | 37,602,460 B | `video/mp4` |
| `Module-2.mp4` | 33,933,765 B | `video/mp4` |
| `Module-3.mp4` | 43,127,444 B | `video/mp4` |
| `Module-4.mp4` | 34,437,531 B | `video/mp4` |
| `Module-5.mp4` | 42,803,490 B | `video/mp4` |
| `Module-6.mp4` | 16,022,674 B | `video/mp4` |

The six module files map naturally to the six required topics, but the file-to-topic mapping is an assumption until Training confirms it. There is no `AT Training Videos` metadata list; metadata is currently the file itself.

## 8. Quiz content

`Keystone DCW Quiz Questions` has 35 items with:

- `Title` / `QuestionID` (`Q001` …)
- `Sequence`
- `QuestionText`
- `QuestionType` (`Multiple Choice`, `True/False`)
- `AnswerChoiceA` … `AnswerChoiceD`
- `CorrectAnswer` (plain text, not an option letter)
- `Active`
- `QuizVersion` (`DCW-2026-V1`)

Data anomaly: the list has 35 rows but `QuestionID` `Q001` appears **twice** (the same HIPAA question). Any future quiz engine must de-duplicate by `QuestionID` or use the list item ID, and the duplicate must be cleaned up before scoring.

This does **not** match the plan's 10-question, 100-point Annual Training Knowledge Check. It is a candidate source, not a confirmed replacement. The answer key is stored in the same list as the questions, so the API must never expose `CorrectAnswer` to the browser.

## 9. Forms and policies

| Expected list | Exists? |
|---|---|
| TB Screening | No |
| Baseline TB Risk Assessment | No |
| Employee Health Statement | No |
| Hepatitis B Acknowledgment | No |
| Annual Training Acknowledgment | No |
| `AT Settings` | No |
| `AT Audit` | No — create blocked by site grant (403) |
| `AT Notifications` | No |
| `AT Certificates` | No |
| `AT Video Progress` | No — create blocked by site grant (403) |
| `AT Quiz Attempts` / `AT Quiz Answers` / `AT Quiz Answer Keys` | No |

Existing related content: `Keystone DCW Policy Master` (19 items) and `Keystone DCW Policy Acknowledgements` (0 items). These are DCW policy records, not the annual training forms.

Provisioning note: `npm run provision -- --apply` was attempted on 2026-12-04 and Graph returned `403 accessDenied` on `POST /sites/{siteId}/lists`. The app's per-site `Sites.Selected` grant can read and write existing list items but cannot create lists. IT must raise the existing site grant from `write` to `manage` (or create `AT Video Progress` and `AT Audit` from `src/server/src/config/provisioning.ts`). No existing list, column, or row was changed.

## 10. Known Graph constraints

- `$filter` on list items returns `400 invalidRequest` in this tenant. Do not rely on OData filters against list items. Page with `$top=999` and filter client-side, or use indexed column filters only after confirming they work.
- `$count=true` on list items also returns `400`. Count by paging.
- The Documents library has ~1,911 items. Reading the whole library to find 109 folders is wasteful; use drive path navigation (`/root:/path:/children`) and cache.
- Site IDs contain commas; Graph accepts them as a path segment. Encode path segments for drive paths.

## 11. Discrepancies and decisions still open

1. **Access code source** — no code exists anywhere. Provision `AccessCode` / `AccessCodeYear` / `CodeIssuedAt` / `AssignmentSentDate` (roster or restricted list) before login.
2. **Roster of record** — use `Keystone Employee Compliance Tracker` (94 rows) and join to folders by the `E###` prefix. 109 folders vs 94 rows needs reconciliation (15 folders).
3. **Name order** — `Title` looks like `Last First`; login and signature matching must accept either token.
4. **Year handling** — tracker/history list names are year-stamped. Decide: new list per year, or stable list with `TrainingYear` filter. Renaming breaks Power Automate.
5. **Quiz source** — confirm whether `Keystone DCW Quiz Questions` (35, `DCW-2026-V1`) is the annual quiz or the applicant/onboarding quiz. The plan's 10-question key is not in SharePoint.
6. **Forms** — the five form lists must be created with approval; no form can be submitted until they exist.
7. **Tracker status vocabulary** — real choice is `In progress` (lowercase p), not `In Progress`; `Result` stores `FAIL` while the choice is `Fail`.
8. **`LatestCount = 110`** — test row contradicts the documented 0–100 score. Confirm scoring before grading.
9. **Videos** — confirm the `Module-N.mp4` → topic mapping and whether captions/transcripts exist.

## 12. What the app may do today (read-only)

- Resolve the site and list IDs.
- Read the roster (94 employees) and match employee folders by `E###`.
- Read the tracker and history.
- Read the six video files and issue short-lived Graph download URLs.
- Read quiz questions **without** exposing `CorrectAnswer`.

Writes are intentionally not implemented yet. Provisioning, form lists, tracker updates, progress rows, certificates, and email remain gated on the decisions above and explicit approval.
