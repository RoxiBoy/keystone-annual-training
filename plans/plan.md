# Keystone Home Care — Annual Training Service

## Implementation Plan

**Status:** Final draft for approval — October 2026

**Purpose:** A web service where caregivers stream the required annual training videos, pass a knowledge check, complete the annual health/training forms, sign the acknowledgment, and receive a certificate that is saved to their SharePoint record.

**Scope:** Annual Training only (Project 4).

**Source of requirements:** the final outcomes in `Keystone_Four_Project_IT_Handoff_Guide.pdf`, Project 4. The six Microsoft Forms supplied by Keystone in October 2026 are used **only as content references** for question wording. No Form is created, embedded, or read.

**Locked decisions:**

- **No Microsoft Forms.** All forms are custom React screens backed by SharePoint lists.
- **Responses are typed rows, not JSON blobs.** One list per form, one column per question, so the data is readable in SharePoint, Excel, and Power BI without decoding.
- **React front end, Node.js API** running as a separate process on the same host as the company website, published through the existing reverse proxy on 443.
- **Microsoft 365/SharePoint is the database.** No separate SQL database.
- **The master roster is the employee source of truth.** No parallel `AT Employees` list; training columns are added to the existing roster.
- **Power Automate has exactly one job:** generate the access code, write it to the roster, and send the assignment email. It creates nothing, grades nothing, and sends nothing else.
- **Videos stream from SharePoint** through a short-lived Graph URL. No CDN at launch; the files are under 50 MB each.
- **The 34-question DCW workbook is out of scope.**

---

## Contents

| # | Section |
|---|---|
| 0 | [What This Service Is](#0-what-this-service-is) |
| 1 | [The Required Employee Journey](#1-the-required-employee-journey) |
| 2 | [Scope and Non-Goals](#2-scope-and-non-goals) |
| 3 | [Architecture](#3-architecture) |
| 4 | [Video Streaming (Core Feature)](#4-video-streaming-core-feature) |
| 5 | [Knowledge Check](#5-knowledge-check) |
| 6 | [Annual Forms](#6-annual-forms) |
| 7 | [Annual Training Acknowledgment and Signature](#7-annual-training-acknowledgment-and-signature) |
| 8 | [Certificate](#8-certificate) |
| 9 | [SharePoint Data Model](#9-sharepoint-data-model) |
| 10 | [Node.js Backend and Microsoft Graph](#10-nodejs-backend-and-microsoft-graph) |
| 11 | [Employee Identity and Sessions](#11-employee-identity-and-sessions) |
| 12 | [Admin Experience](#12-admin-experience) |
| 13 | [Assignment, Reminders, and Scheduled Jobs](#13-assignment-reminders-and-scheduled-jobs) |
| 14 | [Security, Privacy, and Compliance](#14-security-privacy-and-compliance) |
| 15 | [Testing and Pilot](#15-testing-and-pilot) |
| 16 | [Deployment, Operations, and Handoff](#16-deployment-operations-and-handoff) |
| 17 | [Open Decisions](#17-open-decisions) |
| 18 | [Appendices](#18-appendices) |
| 19 | [Approval](#19-approval) |

---

## 0. What This Service Is

A Keystone employee opens a training link on a phone or computer and:

1. Signs in with an Employee ID, last name, and access code.
2. Sees their annual training assignment and due date.
3. Streams the required training videos, with progress saved and resume support.
4. Takes the Knowledge Check and must score at least 80%.
5. If they fail, reviews the material and retakes it.
6. Completes the annual forms: TB screening, TB risk assessment, health statement, and Hepatitis B acknowledgment.
7. Signs the Annual Training Acknowledgment.
8. Receives a certificate PDF.
9. The certificate is saved in their SharePoint employee folder, and the annual training record is marked Complete.

The office sees a dashboard of who is assigned, who is watching, who passed, who still owes forms, who is complete, and who is overdue.

**The handoff guide's Power Automate flows and Microsoft Forms are not the deliverable.** The deliverable is the employee experience and the SharePoint record above. One narrow Power Automate flow is retained for the assignment email; every other flow in the guide is replaced by this service.

---

## 1. The Required Employee Journey

This is the authoritative sequence. Every screen and API endpoint exists to support one of these steps.

| # | Step | What the employee sees | What the system does | What changes in SharePoint |
|---|---|---|---|---|
| 1 | **Assign training** | Email or office handout with the training link, Employee ID, access code, and due date. | Node creates the training record and folder; Power Automate writes the code to the roster and sends the email. | `AT Annual Training` row; roster code columns; `Annual Training/2026` folder. |
| 2 | **Sign in** | Login screen. | Verifies Employee ID + last name + access code; starts a session. | Audit event. |
| 3 | **Watch videos** | Video library and player. | Streams the required videos, saves progress, resumes where they left off, marks each video complete at the completion threshold. | `AT Video Progress` rows; tracker video counts. |
| 4 | **Knowledge Check** | Quiz intro, questions, result. | Delivers questions without answers, grades server-side, records the attempt, enforces retakes. | `AT Quiz Attempts`; tracker quiz status/score. |
| 5 | **Pass** | "You passed" and the forms checklist. | Unlocks the forms only after a pass. | Tracker status advances. |
| 6 | **Annual forms** | TB Screening, TB Risk Assessment, Health Statement, Hepatitis B. | Validates conditional questions, saves drafts, accepts submissions, generates a PDF for each. | `AT TB Screening`, `AT TB Risk`, `AT Health Statement`, `AT Hep B`; PDFs in the employee folder. |
| 7 | **Acknowledgment/signature** | Annual Training Acknowledgment with the six topics, typed signature, date. | Validates the signature, records the attestation and timestamp. | `AT Annual Acknowledgment`; PDF; tracker acknowledgment status. |
| 8 | **Certificate** | Certificate ready screen. | Checks all gates, generates the PDF, stores it, records the certificate ID. | `AT Certificates`; PDF in the employee folder; tracker Complete. |
| 9 | **Complete** | Completion summary and history. | Marks the year complete; keeps prior years read-only. | Tracker `Complete`; audit. |
| 10 | **Reminders** | Email reminders at 14, 7, and 2 days; overdue notice. | Server job sends reminders only to active, incomplete employees; avoids duplicates. | `AT Notifications`; tracker last reminder. |

**Order is enforced:** videos → quiz pass → forms → acknowledgment → certificate → complete. An employee cannot get a certificate by skipping a step.

---

## 2. Scope and Non-Goals

### 2.1 In scope

- Employee login with access code.
- Video library, streaming, resume, progress tracking, completion.
- Knowledge Check with server-side grading and retakes.
- Four annual health forms plus the annual acknowledgment/signature (five submissions total).
- Conditional form logic and validation.
- PDF generation for forms and certificates.
- SharePoint storage: tracker, progress, attempts, responses, certificates, audit.
- Admin dashboard, tracker, video management, response review, certificate management.
- Assignment, reminders, overdue notices.
- One Power Automate flow: generate the access code, write it to the roster, send the assignment email.
- Security, audit, mobile support, accessibility.
- Pilot and handoff documentation.

### 2.2 Out of scope

- Projects 1–3 (employee/consumer expiration, Three Point Test).
- The 34-question DCW workbook.
- Power Automate beyond the single assignment flow. No forms, approvals, grading, certificates, or state changes in PA.
- **Microsoft Forms entirely.** No Form is created, embedded, or read. The six supplied Forms are used only as content references for question wording; the custom forms are the system of record.
- Payroll, EVV/HHAeXchange, billing, MCO integrations.
- Spanish translation (design supports it; build later).
- HRIS integration (the SharePoint roster is the source; no API sync in v1).
- DocuSign/Adobe Sign (typed signature is the agreed method).
- SMS reminders (email + office call list for v1).

### 2.3 Assumptions

- Keystone has a Microsoft 365 tenant and the `Keystone Home Care Operations` SharePoint site.
- A master employee roster already exists in SharePoint and is maintained by HR or the office.
- An IT admin can create an Entra app registration and grant Graph access.
- A Power Automate flow, owned by a shared service account, can read the roster and send mail from the shared mailbox.
- The company website's server details are still to be confirmed; the Node backend can run there or on a small companion service.
- Management will approve the form wording, knowledge-check answer key, passing score, retake policy, certificate template, and signatory.
- Employees have a personal email or phone on file, or the office can hand out access codes.
- The training year is 2026; the design supports any year.

---

## 3. Architecture

### 3.1 Diagram

```
Employee phone / tablet / desktop
  React SPA
    login, dashboard, video library, player, quiz, forms,
    acknowledgment, certificate, history
        |
        | HTTPS, HttpOnly session cookie
        v
Node.js backend
  - access-code verification + sessions
  - video token / streaming
  - quiz grading
  - form validation + PDF generation
  - certificate generation
  - reminders / assignment jobs
  - admin API
        |
        | Microsoft Graph, app-only
        | Sites.Selected on one SharePoint site
        v
Microsoft 365 / SharePoint
  - Master employee roster (existing list + training columns)
  - AT Annual Training (tracker)
  - AT Training Videos
  - AT Video Progress
  - AT Form Templates
  - AT TB Screening / AT TB Risk / AT Health Statement / AT Hep B / AT Annual Acknowledgment
  - AT Quiz Attempts / AT Quiz Answer Keys
  - AT Certificates
  - AT Settings / AT Audit / AT Notifications
  - DCW and Employee Records library
    - E### - Name / Annual Training / 2026 /
    - Training / 2026 / Videos /
```

Power Automate sits beside this stack, not inside it: it reads the roster, writes the four training-assignment columns, and sends one email per employee per year.

### 3.2 Components

| Component | Responsibility |
|---|---|
| React SPA | Employee and admin UI. No SharePoint credentials. No answer keys. |
| Node.js backend | The only component with Graph credentials. Auth, validation, grading, PDFs, jobs, admin API. |
| SharePoint | System of record for all structured data and PDFs. Holds the master roster. |
| Microsoft Graph | App-only access to lists, files, folders. |
| Video delivery | Backend-issued playback URL or proxy; see §4. |
| Power Automate | One flow: generate the access code, write it to the roster, send the assignment email. Nothing else. |
| Email | Node sends reminders, rejections, certificates, digests. Power Automate sends the assignment notice. |
| Scheduler | Server cron/job runner for everything except the assignment flow. |

### 3.3 Why Node.js can edit SharePoint

Yes. Node.js can read and write SharePoint data through **Microsoft Graph**:

- Create, read, update, and delete list items.
- Upload, download, and replace files.
- Create folders.
- Query with OData filters and pagination.
- Use batch requests for bulk work.

It needs:

1. An Entra app registration.
2. Microsoft Graph application permission `Sites.Selected`.
3. An admin grant of read/write access to the specific SharePoint site.
4. A client certificate or secret stored in the server's secret manager.
5. The Graph SDK or plain `fetch` calls.

A minimal Node.js example:

```js
import { Client } from "@microsoft/microsoft-graph-client";
import { ClientSecretCredential } from "@azure/identity";

const credential = new ClientSecretCredential(
  process.env.TENANT_ID,
  process.env.CLIENT_ID,
  process.env.CLIENT_SECRET
);

const graph = Client.initWithMiddleware({
  authProvider: {
    getAccessToken: async () => {
      const token = await credential.getToken("https://graph.microsoft.com/.default");
      return token.token;
    },
  },
});

// Read the tracker row for one employee/year
const siteId = process.env.SHAREPOINT_SITE_ID;
const listId = process.env.TRACKER_LIST_ID;
const items = await graph
  .api(`/sites/${siteId}/lists/${listId}/items`)
  .expand("fields")
  .filter(`fields/RecordKey eq 'E001-2026'`)
  .get();

// Create a form response
await graph.api(`/sites/${siteId}/lists/${process.env.RESPONSES_LIST_ID}/items`).post({
  fields: {
    Title: "E001-2026-tb-screening",
    EmployeeID: "E001",
    TrainingYear: 2026,
    FormKey: "tb-screening-2026",
    Status: "Submitted",
  },
});
```

**What Node.js cannot do easily:**

- Some SharePoint provisioning operations (certain column types, permissions, taxonomy). Use PnP PowerShell or a one-time Graph bootstrap for setup.
- Submit into Microsoft Forms. That is why the forms are custom and write typed columns to SharePoint.

### 3.4 Backend stack

- Node.js 22 + TypeScript.
- Fastify or Express.
- `@microsoft/microsoft-graph-client` + `@azure/identity`.
- `jose` for signed sessions.
- `zod` for validation.
- `pino` for structured logs.
- `pdf-lib` or Playwright for PDFs.
- A job runner (`node-cron` or the host's scheduler).

If the company website uses PHP or .NET, the same design applies; only the server language changes.

### 3.5 Hosting on the company server

**Decision:** the API runs as a **separate Node.js process on the same host** as the company website (assumed EC2 or equivalent), not on a separate machine and not in another cloud.

- The Node process binds to `127.0.0.1:3001` (or a Unix socket). It never binds to a public interface.
- The existing reverse proxy (nginx, Apache, or Caddy) publishes it over HTTPS at `https://training.<company-domain>/api`, or on a dedicated subdomain.
- Only 80/443 stay open in the security group. The Node port itself is not opened.
- The React build is served by the same reverse proxy, so the browser sees a single origin.

**Why not expose the port directly:**

- Same-origin removes CORS and `SameSite` cookie complications entirely.
- One TLS certificate, one firewall surface, one thing to monitor.
- A public `:3001` would still need its own certificate, CORS with credentials, a security-group rule, and edge rate limiting.

**Operational shape:**

- `systemd` unit (`keystone-training.service`) with auto-restart, or Docker if the host already uses containers.
- Secrets in `/etc/keystone-training/env` with `600` permissions, never in the repo.
- Logs to journald or a rotated file; structured JSON with correlation IDs.
- Deploy: build in CI, copy the artifact, restart the service, run the smoke test.
- `GET /api/v1/health` for the uptime check.
- Independent restarts: a training deploy does not restart the website, and vice versa.

**Capacity:**

- Node plus PDF rendering needs memory. On a 1 GB instance use `pdf-lib` (no browser) or move PDF rendering to a queue; 2 GB is comfortable for this workload.
- Video does not flow through the Node process under the default short-lived URL design, so the server carries no video bandwidth.

If the host cannot run a second process (managed WordPress, shared hosting, no shell), deploy the same Node service to a small Azure App Service and point the subdomain at it. The architecture does not change; only the host does. The checklist is in §16.4.

### 3.6 Environments

| Environment | SharePoint | Purpose |
|---|---|---|
| DEV | Separate dev site or `DEV_` lists | Development and tests. |
| TEST/UAT | Test site/lists | Pilot employees and admin UAT. |
| PROD | `Keystone Home Care Operations` | Live records. |

Never point development at production. Configuration lives in environment variables plus `AT Settings`.

---

## 4. Video Streaming (Core Feature)

Video is the main part of the site. Employees must be able to stream the required training videos reliably, resume where they left off, and have completion recorded before the Knowledge Check unlocks.

### 4.1 Content model

- A training year has one or more **modules**.
- A module has one or more **videos**.
- A video can have **chapters** (topic timestamps), captions, and a transcript.
- Videos marked `Required` count toward unlocking the quiz. Supplemental videos do not block.
- The default structure is six lesson videos, one per required topic. A single master video with six chapters is also supported; the data model does not change.
- The six required topics:

| # | Topic |
|---|---|
| 1 | Prevention of abuse and exploitation of participants |
| 2 | Reporting critical incidents |
| 3 | Participant complaint resolution |
| 4 | Department-issued policies and procedures |
| 5 | Provider Quality Management Plan |
| 6 | Fraud and financial abuse prevention |

### 4.2 Source preparation

The training videos already exist in SharePoint. Treat those files as the source of truth and do not recreate them. The six clips in the project folder may be the same content or earlier exports; reconcile them against the SharePoint library before building.

**Observed source files.** The six clips in `training videos/` are 15–41 MB each, about 202 MB total:

| File | Size |
|---|---|
| `WhatsApp Video 2026-10-17 at 16.55.30.mp4` | 35.9 MB |
| `WhatsApp Video 2026-10-17 at 16.55.31.mp4` | 41.1 MB |
| `WhatsApp Video 2026-10-17 at 16.55.32.mp4` | 32.4 MB |
| `WhatsApp Video 2026-10-17 at 16.55.325.mp4` | 15.3 MB |
| `WhatsApp Video 2026-10-17 at 16.55.326.mp4` | 40.8 MB |
| `WhatsApp Video 2026-10-17 at 16.55.33.mp4` | 32.8 MB |

This confirms the working assumption: every file is well under 50 MB, so SharePoint streaming needs no CDN and no special storage tier. The sizes also mean each file uploads in a single `PUT` and plays fine on a mobile connection.

1. Inventory the existing SharePoint videos: library, folder, file names, duration, resolution, codec, audio, captions, owner, and last-approved date.
2. Confirm which set is the approved annual training content. If the six project clips differ from the SharePoint files, management must identify the canonical version.
3. Build a topic map with timestamps for the six required topics.
4. Compare the content against the Knowledge Check, especially EVV, out-of-state visits, and incident timing. If a tested topic is not taught, record a short supplemental segment; do not rebuild the whole video.
5. Remove or correct obsolete policy statements.
6. Decide the final structure: six lesson videos or one chaptered master. Six lessons usually give better progress feedback and mobile resume.
7. If the SharePoint file is already a web-friendly MP4 (H.264/AAC), use it. If it is a Teams/Stream recording, an unusual codec, or very large, create a 1080p and 720p web rendition with clean audio.
8. Add captions (VTT) and a transcript.
9. Store the approved masters in SharePoint at `Documents/Training/2026/Videos/` and record metadata in `AT Training Videos`.
10. Keep the original files in an archive folder; never overwrite them.
11. Get management approval on the final cut before publishing.

### 4.3 SharePoint storage

| Item | Location |
|---|---|
| Existing approved videos | Wherever they already live in the SharePoint training library; record the exact URL/item ID in `AT Training Videos`. |
| Archive/source files | `Documents/Training/2026/Videos/Source/` (do not overwrite) |
| Streaming masters | `Documents/Training/2026/Videos/Masters/` |
| 720p mobile renditions | `Documents/Training/2026/Videos/Mobile/` |
| Captions/transcripts | `Documents/Training/2026/Videos/Captions/` |
| Metadata | `AT Training Videos` list |
| Per-employee progress | `AT Video Progress` list |

If the existing videos are already in a SharePoint library, the app does not need to move them. It only needs the drive item ID and a stable metadata record. Move/rename only with management approval and a backup.

### 4.4 Streaming architecture

Employees have no Microsoft 365 accounts, so a normal SharePoint/Stream embed will prompt for sign-in. The backend must issue a playback grant.

| Option | How it works | Best for | Trade-offs |
|---|---|---|---|
| **A. Graph short-lived URL** | Backend gets the drive item's pre-authenticated download URL; the HTML5 player uses it; expires in about an hour. | Small agency, progressive MP4, fastest build. | URL is shareable while valid; SharePoint may throttle many concurrent streams; no adaptive bitrate. |
| **B. Authenticated proxy** | Backend streams from SharePoint with HTTP range support; browser never sees SharePoint. | Keeping URLs private. | Server bandwidth; range/timeout handling; scale limits. |
| **C. Company server/CDN** | Store MP4 or HLS on the company server/CDN behind signed URLs. | Existing server has bandwidth. | Separate storage/CDN cost; still integrate with SharePoint metadata. |
| **D. Azure Blob + CDN/SAS** | Store renditions in Blob Storage; issue short-lived SAS; HLS/DASH for adaptive streaming. | Scale and poor mobile networks. | Extra Azure service and egress cost. |
| **E. Anonymous SharePoint link** | Make only the video file "anyone with the link". | Quick fallback. | Weak control; tenant policy dependent; not recommended for the main experience. |

**Recommendation:** start with **Option A** for the pilot, with a 720p rendition for mobile and HTTP range support. If start time or seeking is poor, move to **B** or **C**. If more than ~50 concurrent viewers or mobile networks are weak, use **D** with HLS.

The API hides the choice behind `GET /api/v1/videos/:id/token`, so the player does not change if hosting changes.

#### File size reality check

A 50 MB video is small and streams easily. At 38 minutes a 50 MB clip is roughly 175 kbps; a 10-minute clip at 50 MB is roughly 700 kbps. Neither stresses SharePoint.

- **Bandwidth:** 50 MB × 30 simultaneous viewers is 1.5 GB, a normal morning for SharePoint Online.
- **Range requests:** SharePoint honors HTTP range requests, so seeking and resume work and the browser fetches only the bytes it needs.
- **Edge delivery:** `@microsoft.graph.downloadUrl` points at Microsoft's globally distributed front door, not a single VM, so you get edge delivery without buying a CDN.
- **Uploads:** files this size upload in one `PUT`; no upload session is needed.

The real risks are container and token issues, not size:

| Risk | Symptom | Fix |
|---|---|---|
| `moov` atom at the end of the file | Long wait before playback starts | Remux without re-encoding: `ffmpeg -i in.mp4 -c copy -movflags +faststart out.mp4` |
| Wrong MIME type | Browser downloads the file instead of playing it | Serve through the proxy route with `Content-Type: video/mp4` |
| Token expires mid-session | Playback stalls after a long pause | Refresh on `error`/`stalled`, or proactively before expiry |
| Export codec from WhatsApp/Teams | Some Android browsers refuse the file | One H.264/AAC MP4 rendition at 720p |

WhatsApp exports commonly place the `moov` atom at the end, which is the usual cause of "the video takes forever to start". The one-line remux fixes it in seconds without re-encoding.

### 4.5 Player experience

- `/training/videos` is the video library: module, title, duration, required badge, progress, "Resume" or "Start".
- `/training/videos/:id` is the player.
- Player: play/pause, seek, volume, fullscreen, playback speed, chapters, captions, transcript, resume.
- "Resume at 12:34" and "Start over".
- Chapters show the six topics and timestamps; clicking seeks.
- Mobile: large controls, landscape support, keep-screen-awake where supported, data-usage warning.
- No autoplay with sound.
- On finish, suggest the next required video.
- A visible progress bar and "3 of 6 required videos complete".

### 4.6 Progress and completion

- The player sends progress every 15–30 seconds, on pause, on seek, and on page unload.
- The server stores `PositionSeconds`, `WatchedSeconds`, `ProgressPercent`, `Completed`, `CompletedAt`, `LastWatchedAt`.
- Completion threshold: **90% of the video actually watched** (configurable).
- Seeking to the end does not count as watching; only played segments accumulate.
- The server clamps progress to the video duration and rejects impossible jumps from a single client event.
- Resume from the last position.
- A single progress row per employee/video/year.
- Tracker aggregates: `VideosRequired`, `VideosCompleted`, `VideoProgressPercent`, `VideoStatus`, `VideoCompletedDate`.

**Unlock rule:** the Knowledge Check is locked until all `Required` videos are complete. An admin can override with a reason; the override is audited. If management prefers a softer gate, the rule is configurable, but the default is hard.

### 4.7 Video administration

Admin can:

- Add/edit a video: title, description, topic, module, sequence, duration, required, published.
- Upload a new master or rendition.
- Replace a video (new version; old progress rows remain for audit).
- Attach captions/transcript.
- Preview the player.
- Publish/unpublish.
- Reorder modules/videos.
- See per-video completion counts.
- Retire a video without deleting history.

### 4.8 Reporting

- Per employee: videos completed, percent, last watched, total watch time.
- Per video: started, completed, average completion, drop-off chapter.
- Per year: required video completion rate.
- Export CSV for the office.
- No video content in email.

### 4.9 Accessibility and security

- Captions and transcript for every video.
- Keyboard-accessible controls.
- No autoplay with sound.
- High contrast and large controls.
- A text summary of each chapter for employees who cannot watch video.
- Playback URLs are short-lived and authorized by the employee session.
- No download link in the UI; the browser may still cache the stream, which is acceptable for non-PHI training content.
- Do not store the video in a public library.
- Log playback token issuance, not the token itself.

### 4.10 Failure handling

- If the playback URL expires, the player requests a new one.
- If the video fails to load, show a retry and office contact.
- If a rendition is missing, fall back to the next available rendition.
- If the video is unavailable, alert the admin; allow an override only with a reason.
- If SharePoint throttles, retry with backoff and show "Retrying…".
- Do not lose progress on a network drop; buffer the last position client-side and resend.

### 4.11 Scale and cost

- For a small agency (100–500 employees), progressive MP4 with a short-lived URL is usually enough.
- Watch mobile start time and seeking; those are the real tests.
- If using Azure Blob/CDN, estimate egress at the real file size: a 50 MB video × 200 full views is about 10 GB per year, which is negligible. The cost only matters if the masters are hundreds of megabytes.
- SharePoint has its own throttling and storage limits, but a 50 MB file is well within them; do not use SharePoint as a high-concurrency streaming CDN if the pilot shows problems.

### 4.12 Do you need a CDN?

**No, not for v1.** SharePoint + Microsoft Graph is enough for a small agency, and at under 50 MB per video file size is not a factor at all. The backend gets a short-lived, pre-authenticated URL and the browser plays it with range requests. A CDN is a delivery optimization for concurrency and latency, not a requirement.

Start with SharePoint and measure the pilot:

| Signal | Threshold to consider a CDN |
|---|---|
| Slow start on mobile | More than ~3 seconds before playback for most users. |
| Buffering | Repeated stalls on a normal mobile connection. |
| Concurrency | More than ~50 simultaneous viewers. |
| SharePoint throttling | Frequent 429/503 responses or slow range requests. |
| File size | Only if masters grow to hundreds of megabytes or are not seekable. Not a trigger at under 50 MB. |
| Geography | Employees spread far from the SharePoint region. |

If the pilot is clean, ship on SharePoint. If not, add a delivery layer in this order:

1. **Low-cost:** serve a 720p rendition, enable range requests, cache the playback URL per user/video for a few minutes, and use the company server as a reverse proxy.
2. **Microsoft-native:** copy approved renditions to Azure Blob Storage and put Azure Front Door/CDN in front; issue short-lived SAS URLs from the backend.
3. **Video-specific:** Cloudflare Stream, Mux, or similar; keep SharePoint as the system of record and treat the video service as delivery only.
4. **Cloudinary:** it can work, but it is primarily a media transformation/delivery platform, adds another vendor and cost, and is not the first choice for private internal training video. Use it only if the company already has it and the data-processing review passes.

Rules if a CDN is added:

- SharePoint remains the system of record; the CDN holds a copy or pulls from the origin.
- The backend still authorizes each employee and issues short-lived playback grants.
- Do not make the SharePoint site public.
- Keep captions same-origin or proxy them so cross-origin `<track>` requests are not blocked.
- Record the delivery provider and data location in the runbook.

---

## 5. Knowledge Check

### 5.1 Source and scoring

- Source: the supplied **Keystone Home Care – Annual Training Knowledge Check (100 Points)**.
- 10 scored questions, 10 points each.
- Passing score: **80% = 8 of 10**. Management must approve; the app reads it from `AT Settings`.
- Questions 1–2 are the employee name and ID; the app fills them from the session and locks them.
- Question 13 is the compliance-supplement acknowledgment; it is required but not scored.
- The quiz is delivered by the app, not Microsoft Forms.
- The answer key is stored in `AT Quiz Answer Keys`, restricted to Training Admin and the app identity. It is never sent to the browser.

### 5.2 Answer key

| Q | Topic | Correct answer |
|---|---|---|
| Q3 | Missed EVV clock-in/out | **B.** Submit the required EVV correction within 24 hours with an explanation |
| Q4 | Minimum EVV compliance | **D.** 100% |
| Q5 | Out-of-state visit approval | **D.** The participant's MCO and respective coordinator |
| Q6 | Serious incident notification | **C.** Within 12 hours |
| Q7 | Fall with serious injury | **C.** Call 911 for emergency assistance |
| Q8 | Possible abuse/exploitation | **D.** Promptly report the concern according to Keystone's reporting procedures |
| Q9 | Complaint about services | **D.** Listen respectfully and promptly report the complaint through the appropriate process |
| Q10 | Fraud/financial abuse | **C.** Recording time or services that were not actually provided |
| Q11 | Quality Management Program | **C.** Safe services, accurate documentation, prompt reporting |
| Q12 | EVV review and payment | **D.** Keystone reviews/attests for billing; the MCO/coordinator may also review; acceptance does not guarantee payment |
| Q13 | Compliance supplement acknowledgment | **I acknowledge and agree** (required, unscored) |

### 5.3 Attempt lifecycle

1. **Eligibility:** employee is active, assigned for the year, and all required videos are complete.
2. **Start:** server creates an attempt with a random token, `Status=In Progress`, and a 2-hour expiry.
3. **Deliver:** questions and options only; no correct answers.
4. **Autosave:** answers saved server-side so a dropped connection does not lose progress.
5. **Submit:** server validates ownership, expiry, and required answers; grades; stores the result; updates the tracker.
6. **Result:** score, pass/fail, topic breakdown, next step.
7. **Expire:** stale attempts are marked `Expired` by a job.

### 5.4 Retakes

- Default: maximum 3 attempts, 24-hour cooldown after a failure.
- On failure: `Failed - Retake Required`; no certificate; show review links.
- Retake unlocks after the cooldown.
- Admin can unlock or void an attempt with a reason; audit.
- A passed attempt is final unless an admin reopens it.
- Management can change the pass mark, maximum attempts, and cooldown in `AT Settings`.

### 5.5 Feedback

- On pass: score, "Passed", and the forms step.
- On fail: score, "Not passed", topic-level feedback, video chapter links, retake time.
- Correct answers are hidden by default. If management enables `ShowAnswersAfterSubmission`, show the correct option and explanation after submission.
- The employee can see their own attempt history but never the answer key.

### 5.6 Records

Each attempt stores:

- Attempt ID, employee ID, training year, quiz version.
- Attempt number, start, submit, duration, status.
- Answers (question, selected option, correct flag, points).
- Score, correct count, total points, passing score, pass/fail.
- IP hash and user-agent hash.
- Admin void/unlock reason, if any.

### 5.7 Security

- Server-side grading only.
- No answer key in the JavaScript bundle, API response, PDF, or logs.
- Attempt token bound to the employee session.
- Submit is idempotent.
- One active attempt at a time.
- Rate limit start/submit.
- Contract test: employee endpoints never return `correctAnswer`, `answerKey`, or answer-key list data.

### 5.8 Content fixes and alignment

- **Q7 defect:** the supplied Form lists "A" twice and has no "B". Fix the options to A/B/C/D; C remains correct.
- **Q13 scope:** it acknowledges the 2026 Compliance Supplement, not all six annual topics. Keep the separate Annual Training Acknowledgment/Signature as the formal annual record.
- **Quiz/video alignment:** the quiz asks about EVV, out-of-state visits, and incident timing. Confirm the videos teach these topics; if not, add a supplemental segment or adjust the quiz. Do not test content that was not taught.
- Management signs off on the wording and answer key before the pilot.

---

## 6. Annual Forms

### 6.1 Common behavior

- Five forms are built from the supplied content:
  1. Annual TB Screening & Symptoms Evaluation
  2. Baseline TB Risk Assessment
  3. Employee Health Statement
  4. Hepatitis B Vaccine Acknowledgment
  5. Annual Training Acknowledgment and Signature (see §7)
- Identity fields (name, Employee ID) are filled from the session and read-only.
- Training year is read-only.
- Drafts autosave server-side.
- Validation is server-side; conditional fields are enforced on the server, not just hidden in the UI.
- On submit, the server:
  - Validates all branches.
  - Writes the response to the form's **own typed SharePoint list** (§9.7), one column per question.
  - Generates a PDF replica.
  - Saves the PDF to `.../Annual Training/2026/`.
  - Updates the tracker.
  - Writes an audit event.
- A submitted response is immutable. A resubmission creates a new version; the old one is `Superseded`.
- Admin can reject with a reason; the employee sees the reason and can resubmit.
- No employee can edit SharePoint directly.

### 6.2 Annual TB Screening & Symptoms Evaluation

| Field group | Rules |
|---|---|
| Identity: full name, Employee ID | Read-only from session. |
| DOB, Screening Date | Required; no future dates. |
| 10 yes/no symptom/exposure questions: cough ≥3 weeks, coughing blood, unexplained weight loss, unexplained fever, night sweats, unusual fatigue, chest pain, close contact with active TB, told by a provider of TB/positive test, travel/lived in a higher-TB country | All required. |
| Explanation if any Yes | Required when any Yes. |
| TB testing status: no test required, PPD/TST, blood test, chest X-ray, scheduled/pending, other | Required. |
| Most recent test date and result | Required when a completed test status is selected; not for "no test required" or "scheduled/pending". |
| Attestation | Required. |
| Typed signature, signature date | Required; no future date. |

**Flags for admin review:** any Yes, a positive result, "told by provider", or "scheduled/pending" per policy. Do not auto-disqualify.

### 6.3 Baseline TB Risk Assessment

| Field group | Rules |
|---|---|
| Identity: full name, Employee ID | Read-only. |
| DOB, Assessment Date | Required; no future dates. |
| 8 yes/no risk questions: born in a high-TB country; lived there for an extended period; close contact with active TB; worked/volunteered where TB exposure may occur; positive TB skin/blood test; latent TB diagnosis; active TB diagnosis; treatment for latent/active TB | All required. |
| Current TB symptoms | Required. |
| Explanation if any Yes | Required when any Yes. |
| Testing method: PPD/TST, blood test, chest X-ray, no prior test, other | Required. |
| Test date and result | Required when a test method is selected; "no prior test known" bypasses. |
| Typed signature, signature date | Required; no future date. |

**Flags:** any Yes, positive result, active/latent TB, or treatment history. Show a "Contact the office" message; do not diagnose.

### 6.4 Employee Health Statement

| Field group | Rules |
|---|---|
| Identity: full name, Employee ID | Read-only. |
| DOB, Statement Date | Required; no future dates. |
| 5 yes/no questions: condition preventing safe duties; communicable illness/symptoms; work restrictions; significant health change; accommodation/restriction review needed | All required. |
| Explanation if any Yes | Required when any Yes. |
| Understanding acknowledgment | Required. |
| Attestation | Required. |
| Typed signature, signature date | Required; no future date. |

**Flags:** any Yes, work restrictions, accommodation request. Admin review; no auto-disqualification.

### 6.5 Hepatitis B Vaccine Acknowledgment

| Field group | Rules |
|---|---|
| Identity: full name, Employee ID | Read-only. |
| DOB, Form Date | Required; no future dates. |
| Status: completed series; currently receiving; request vaccination; decline; documentation of immunity/prior vaccination; unsure/need to speak with Keystone | Required. |
| Completed/documentation branch | Date completed and documentation-available answer required when selected. |
| Currently receiving branch | Date of most recent dose and additional-doses-needed answer required when selected. |
| Request branch | Request acknowledgment required when selected. |
| Decline branch | Decline acknowledgment required when selected. |
| Attestation | Required. |
| Typed signature, signature date | Required; no future date. |

**Content fixes:**
- Q5 ("Keystone Home Care provides this form…") is a description, not a question. Convert it to a read-only description or remove it.
- Q11 and Q12 are conditional, not both required. Require only the branch that matches the selected status.
- Confirm the Q13 attestation options; the supplied text has no option list.
- Confirm the conditional requirements for Q7–Q10 with management.

### 6.6 Validation and review flags

The server flags but does not auto-reject:

- Any "Yes" answer with a required explanation.
- Positive TB test/result, active/latent TB, or treatment.
- Work restrictions or accommodation request.
- Typed signature that does not reasonably match the roster name.
- A response submitted after the due date.
- A resubmission that changes a previously validated answer.
- A form version mismatch.

Admin reviews flagged responses, adds notes, and validates or rejects.

### 6.7 PDF replicas

Each submitted form generates a PDF with:

- Keystone header and form title.
- Employee name, ID, training year.
- Every question and answer, including conditional explanations.
- Typed signature and date.
- Submission timestamp, form version, and content hash.
- Footer: "Generated by the Keystone Annual Training system."

File name: `2026 - <Form Name> - <EmployeeID>.pdf`.
Location: `.../Annual Training/2026/`.
A combined `Annual Training Packet - <EmployeeID> - 2026.pdf` can be generated for the office.

---

## 7. Annual Training Acknowledgment and Signature

### 7.1 Required fields

The handoff guide requires the acknowledgment to capture:

- Employee name.
- Employee ID.
- Training year.
- Training completion date.
- Training topics acknowledged.
- Employee signature.
- Employee signature date.
- Supervisor/agency verification.
- Supervisor signature/date.
- Quiz score / pass status.
- Certificate ID or link.

### 7.2 Employee-facing form

| Field | Behavior |
|---|---|
| Employee name | Read-only from session. |
| Employee ID | Read-only. |
| Training year | Read-only; remove the supplied Form's "Option 2" placeholder. |
| Training topics acknowledged | Display the six topics as a read-only list; employee checks the acknowledgment. |
| Acknowledgment | "I acknowledge and agree." Required. |
| Employee typed signature | Required; full legal name. |
| Signature date | Default today; no future date. |
| Comments | Optional. |
| Training completion date | Derived from the packet submission; displayed in the PDF. |
| Quiz score / pass | Pulled from the passed attempt; displayed in the PDF. |

### 7.3 Six topics

1. Prevention of abuse and exploitation of participants.
2. Reporting critical incidents.
3. Participant complaint resolution.
4. Department-issued policies and procedures.
5. Provider Quality Management Plan.
6. Fraud and financial abuse prevention.

The supplied acknowledgment Form does not list these topics; add them, because the handoff guide requires "training topics acknowledged."

### 7.4 Supervisor/agency verification

The employee cannot sign for the supervisor. The admin records:

- Supervisor/agency verifier name.
- Verification date.
- Optional signature image or typed name.
- Quiz score/pass at verification.
- Certificate ID/link once generated.

The verification is stored on the tracker and included in the combined packet PDF. It is audited.

### 7.5 Signature integrity

- Typed signature + date + attestation checkbox.
- Server records name, employee ID, timestamp, IP hash, user-agent hash, form version, and content hash.
- A name mismatch warns the employee and flags admin review; it does not silently pass.
- This is an internal attestation. If legal counsel requires ESIGN/UETA-grade evidence, use DocuSign/Adobe Sign later; the app remains the tracker.

---

## 8. Certificate

### 8.1 Eligibility gates

The server generates a certificate only when all are true:

1. Employee is active, or was active during the training year (policy decision).
2. **All required training videos are complete.**
3. Knowledge Check passed.
4. TB Screening submitted and not rejected.
5. TB Risk Assessment submitted and not rejected.
6. Health Statement submitted and not rejected.
7. Hepatitis B Acknowledgment submitted and not rejected.
8. Annual Training Acknowledgment/Signature signed.
9. No blocking admin hold or rejection.

If any gate fails, the API returns the missing items; the UI shows exactly what remains.

### 8.2 Template

The certificate includes:

- Keystone Home Care logo and agency name.
- Title: "Annual Training Completion Certificate."
- Employee name.
- Employee ID.
- Training year.
- Completion date.
- Training title: "Keystone Home Care Annual Caregiver Training."
- Quiz score and pass status.
- Certificate ID.
- Authorized signatory name/title and signature (with written authorization).
- Optional: total training hours, topics covered, verification URL/QR.
- Template version and issue date in the footer.

Management approves the wording, signatory, and whether hours are shown.

### 8.3 Generation and storage

- Server-side PDF (HTML/CSS + Playwright, a Word template, or pdf-lib).
- File name: `Certificate - <EmployeeID> - <Year>.pdf`.
- **Saved to the employee's SharePoint folder:** `.../Annual Training/<Year>/`.
- `AT Certificates` row stores the canonical link, content hash, template version, and status.
- `AT Annual Training` tracker stores `CertificateID`, `CertificateLink`, `CertificateStatus=Generated`, `OverallTrainingStatus=Complete`, `CompletedDate`.
- If generation fails, the submission data is already safe; a job retries, and the admin is alerted.

### 8.4 Certificate ID and delivery

- Format: `KHC-AT-<Year>-<EmployeeID>-<4-char random>`.
- In-app download authorized by the employee session.
- Optional email attachment to the employee's personal email.
- Office can print/download from the admin portal.
- No SharePoint account is required for the employee.
- Optional MCO/service-coordinator sharing is a separate, controlled admin action with audit.

### 8.5 Reissue and revoke

- Reissue creates a new ID and `SupersedesCertificateID`; old record is `Reissued`.
- Revoke sets `Status=Revoked` with a reason; the employee download is blocked; the PDF remains for the record.
- Never delete a certificate record.

---

## 9. SharePoint Data Model

SharePoint is the only database. The browser never talks to it. The Node.js backend is the only writer, using Microsoft Graph with app-only access scoped to the one site.

### 9.1 Site, library, and folders

| Item | Value |
|---|---|
| Site | `Keystone Home Care Operations` (confirm the exact URL) |
| Existing library | `DCW and Employee Records` |
| Existing employee folders | `Documents > Keystone Employees > Active Employees / Inactive Employees` |
| Per-employee training folder | `... / E### - Employee Name / Annual Training / <Year> /` |
| Training masters | `Documents / Training / <Year> / Videos /` |
| Restricted admin area | `Documents / Training / Admin /` |

Rules:

- Add new lists and folders alongside existing ones. Do not rename or delete anything used by Projects 1–3.
- The per-employee `Annual Training/<Year>` folder holds the form PDFs, the acknowledgment PDF, the certificate, and the combined packet PDF.
- Folder creation is part of assignment and is idempotent.
- If an employee's folder is missing, the backend creates it from the roster's `FolderPath`; it never guesses a path from a display name alone.

### 9.2 Existing master roster (source of truth for employees)

There is already a master employee roster in SharePoint. **Do not create a parallel `AT Employees` list.** The roster remains the single source of employee identity, and the training system adds a small, well-owned set of columns to it.

| Column group | Example columns | Writer |
|---|---|---|
| Identity and employment | Employee ID, first/last name, email, phone, status, job title, hire date | HR/office (existing process) |
| Folder location | `FolderPath` | HR/office |
| Training assignment | `AccessCode`, `AccessCodeYear`, `CodeIssuedAt`, `AssignmentSentDate` | **Power Automate** (assignment); Node only on admin regeneration |
| App runtime | `SessionVersion` | **Node only** |

Requirements:

- Employee ID is unique and indexed. If the roster uses a different primary key, map it in configuration rather than renaming the column.
- Last name is used for login verification and signature matching; keep it accurate.
- Status must include `Active` plus at least one inactive value. Confirm the existing vocabulary before building; Node treats anything other than `Active` as inactive for assignment and login.
- Add `SessionVersion` (Number) if it does not exist. Node increments it to revoke every session for that employee.
- Add `FolderPath` if the roster has no equivalent. Resolve it once during provisioning by matching the employee's existing folder, and never guess a path from a display name at runtime.
- Do not store date of birth in the roster. The forms ask for it where required; keeping it out of the master list reduces exposure.

**Column ownership is the safety rule.** Each column has one normal writer. Power Automate writes only the four training-assignment columns, using an *Update item* action that populates nothing else. The single exception is admin regeneration, where Node writes three of those columns and audits the change. Node never writes identity or employment fields. A misconfigured flow therefore cannot blank out an employee's email or status.

If the roster is readable by more than a small admin group, do **not** put the access code there. Keep the roster as the employee source and store the code in the separate restricted list described in §9.11.

### 9.3 List: `AT Annual Training` (tracker, one row per employee per year)

| Column | Type | Notes |
|---|---|---|
| Title | Single line | `RecordKey`, e.g. `E001-2026`; unique index |
| EmployeeID | Single line | Indexed |
| EmployeeName | Single line | Snapshot at assignment |
| EmployeeEmail | Single line | Snapshot |
| EmployeeStatus | Choice | Snapshot |
| TrainingYear | Number | Indexed |
| AssignedDate | Date | |
| DueDate | Date | |
| VideosRequired | Number | |
| VideosCompleted | Number | |
| VideoProgressPercent | Number | 0–100 |
| VideoStatus | Choice | `Not Started`, `In Progress`, `Completed` |
| VideoCompletedDate | Date | |
| QuizStatus | Choice | `Not Started`, `In Progress`, `Passed`, `Failed - Retake Required` |
| QuizScore | Number | 0–100 |
| QuizAttempts | Number | |
| QuizPassedDate | Date | |
| FormsRequiredCount | Number | Usually 5 including the acknowledgment |
| FormsReceivedCount | Number | |
| FormsStatus | Choice | `Not Started`, `Partial`, `Complete` |
| AcknowledgmentStatus | Choice | `Not Signed`, `Signed` |
| AcknowledgmentDate | Date | |
| CertificateStatus | Choice | `Not Eligible`, `Requested`, `Generated`, `Failed`, `Revoked` |
| CertificateID | Single line | |
| CertificateLink | Hyperlink | Canonical SharePoint URL, admin only |
| SupervisorVerifiedBy | Single line | |
| SupervisorVerifiedDate | Date | |
| OverallTrainingStatus | Choice | `Not Started`, `In Progress`, `Failed - Retake Required`, `Forms Pending`, `Certificate Pending`, `Complete` |
| CompletedDate | Date | |
| LastReminderDate | Date | Duplicate prevention |
| LastReminderLevel | Single line | `14`, `7`, `2`, `Overdue` |
| Notes | Multiple lines | Admin only |

`Overdue` is derived (`DueDate < today` and not `Complete` and employee active). It is a view filter, never a stored status, so it cannot conflict with the real state.

### 9.4 List: `AT Training Videos`

| Column | Type | Notes |
|---|---|---|
| Title | Single line | Display title |
| VideoKey | Single line | Stable key, e.g. `2026-abuse-prevention`; unique index |
| TrainingYear | Number | |
| Topic | Choice | One of the six required topics, or `Supplemental` |
| Module | Single line | Optional grouping |
| Sequence | Number | Play order |
| Description | Multiple lines | |
| DriveItemID | Single line | SharePoint drive item; survives renames |
| FileName | Single line | |
| DurationSeconds | Number | |
| Width / Height | Number | |
| Rendition | Choice | `1080p`, `720p`, `Source` |
| Required | Yes/No | Required videos gate the quiz |
| Published | Yes/No | |
| CaptionsItemID | Single line | VTT file |
| TranscriptItemID | Single line | |
| ChaptersJSON | Multiple lines | `[{label, startSeconds}]` |
| ContentHash | Single line | |
| ApprovedBy / ApprovedDate | Single line / Date | Management approval |
| Version | Single line | |

### 9.5 List: `AT Video Progress`

| Column | Type | Notes |
|---|---|---|
| Title | Single line | `E001-2026-2026-abuse-prevention` |
| EmployeeID | Single line | Indexed |
| TrainingYear | Number | Indexed |
| VideoKey | Single line | |
| VideoVersion | Single line | |
| PositionSeconds | Number | Last position |
| WatchedSeconds | Number | Unique watched time |
| ProgressPercent | Number | 0–100 |
| Completed | Yes/No | |
| CompletedAt | Date/time | |
| LastWatchedAt | Date/time | |
| PlayCount | Number | |
| DeviceClass | Single line | `mobile`, `tablet`, `desktop` |

One row per employee per video per year. Upserted, never duplicated.

### 9.6 List: `AT Form Templates`

| Column | Type | Notes |
|---|---|---|
| Title | Single line | Form key, e.g. `tb-screening-2026` |
| FormName | Single line | Display title |
| FormVersion | Single line | e.g. `2026-v1` |
| FormType | Choice | `Annual Form`, `Acknowledgment` |
| SchemaJSON | Multiple lines | Questions, options, required flags, conditional rules, help text, and each question's `spColumn` mapping |
| Instructions | Multiple lines | Shown before the form |
| Active | Yes/No | |
| EffectiveFrom / EffectiveTo | Date | Versioning window |
| RequiresAdminReview | Yes/No | |
| Notes | Multiple lines | |

The schema does not contain the quiz answer key; that lives in a separate list.

### 9.7 Form response storage: one typed list per form

No JSON blobs. Each form gets its own SharePoint list with a real column per question, so the office can open SharePoint, filter, build a view, or export to Excel and read the answers without decoding anything.

| List | Form |
|---|---|
| `AT TB Screening` | Annual TB Screening & Symptoms Evaluation |
| `AT TB Risk` | Baseline TB Risk Assessment |
| `AT Health Statement` | Employee Health Statement |
| `AT Hep B` | Hepatitis B Vaccine Acknowledgment |
| `AT Annual Acknowledgment` | Annual Training Acknowledgment and Signature |

Separate lists are deliberate: each list stays small and readable, views stay narrow, and permissions can differ (for example, the acknowledgment is less sensitive than the health forms).

**Common columns.** Shared through a SharePoint content type named `AT Form Response`, so every list has the same metadata:

| Column | Type | Notes |
|---|---|---|
| Title | Single line | `E001-2026` |
| RecordID | Single line | GUID; stable key used by the app and PDFs |
| EmployeeID | Single line | Indexed |
| EmployeeName | Single line | Snapshot at submission |
| TrainingYear | Number | Indexed |
| FormKey / FormVersion | Single line | Which form and which version was answered |
| Status | Choice | `Draft`, `Submitted`, `Validated`, `Rejected`, `Superseded` |
| SubmittedAt | Date/time | Server time |
| SignatureName | Single line | Typed name exactly as entered |
| SignatureDate | Date | No future dates |
| PDFLink | Hyperlink | Generated PDF |
| ContentHash | Single line | SHA-256 of the canonical answer set |
| IPHash / UserAgentHash | Single line | Privacy-preserving audit |
| ReviewFlags | Choice (multi) | `Positive TB`, `Work Restriction`, `Name Mismatch`, `Late`, `Resubmission` |
| ValidatedBy / ValidatedAt | Single line / Date/time | |
| ValidationNotes / RejectionReason | Multiple lines | Plain text |
| SupersedesRecordID | Single line | Resubmission chain |

**Question columns.** Convention: `Q##_ShortName`, numbered as on the form.

`AT TB Screening`:

| Column | Type | Question |
|---|---|---|
| DOB | Date | Date of birth |
| ScreeningDate | Date | Screening date |
| Q01_Cough3Weeks | Choice Yes/No | Cough lasting 3 weeks or longer |
| Q02_CoughBlood | Choice Yes/No | Coughed up blood |
| Q03_WeightLoss | Choice Yes/No | Unexplained weight loss |
| Q04_Fever | Choice Yes/No | Unexplained fever |
| Q05_NightSweats | Choice Yes/No | Night sweats |
| Q06_Fatigue | Choice Yes/No | Unusual fatigue or weakness |
| Q07_ChestPain | Choice Yes/No | Chest pain |
| Q08_CloseContact | Choice Yes/No | Close contact with active TB |
| Q09_ProviderToldTB | Choice Yes/No | Told by a provider of TB or a positive test |
| Q10_TravelHighTB | Choice Yes/No | Travel/lived in a higher-TB country |
| Q11_Explanation | Note (plain) | Explanation for any Yes |
| Q12_TestStatus | Choice | No test required / PPD-TST / Blood test / Chest X-ray / Pending / Other |
| Q13_TestDate | Date | Most recent test date |
| Q14_TestResult | Choice | Negative / Positive / Pending / Not Applicable |
| Q15_Attestation | Choice | `I certify` |

`AT TB Risk`:

| Column | Type | Question |
|---|---|---|
| DOB | Date | Date of birth |
| AssessmentDate | Date | Assessment date |
| Q01_BornHighTB | Choice Yes/No | Born in a higher-TB country |
| Q02_LivedHighTB | Choice Yes/No | Lived there for an extended period |
| Q03_CloseContact | Choice Yes/No | Close contact with active TB |
| Q04_WorkExposure | Choice Yes/No | Worked/volunteered where TB exposure may occur |
| Q05_PositiveTest | Choice Yes/No | Positive TB skin or blood test |
| Q06_LatentTB | Choice Yes/No | Diagnosed with latent TB |
| Q07_ActiveTB | Choice Yes/No | Diagnosed with active TB |
| Q08_Treatment | Choice Yes/No | Treated for latent or active TB |
| Q09_Symptoms | Choice Yes/No | Current TB symptoms |
| Q10_Explanation | Note (plain) | Explanation for any Yes |
| Q11_TestMethod | Choice | PPD-TST / Blood test / Chest X-ray / No prior test / Other |
| Q12_TestDate | Date | Most recent test date |
| Q13_TestResult | Choice | Negative / Positive / Pending / Not Applicable / Unknown |
| Q14_Attestation | Choice | `I certify` |

`AT Health Statement`:

| Column | Type | Question |
|---|---|---|
| DOB | Date | Date of birth |
| StatementDate | Date | Statement date |
| Q01_ConditionPreventsDuties | Choice Yes/No | Condition preventing safe duties |
| Q02_CommunicableIllness | Choice Yes/No | Communicable illness or symptoms |
| Q03_WorkRestrictions | Choice Yes/No | Work restrictions from a provider |
| Q04_HealthChange | Choice Yes/No | Significant health change |
| Q05_AccommodationNeeded | Choice Yes/No | Accommodation or restriction review needed |
| Q06_Explanation | Note (plain) | Explanation for any Yes |
| Q07_Understanding | Choice | `I understand and acknowledge` |
| Q08_Attestation | Choice | `I certify` |

`AT Hep B`:

| Column | Type | Question |
|---|---|---|
| DOB | Date | Date of birth |
| FormDate | Date | Form date |
| Q01_Status | Choice | Completed / Currently receiving / Request / Decline / Documentation of immunity / Unsure |
| Q02_SeriesCompletedDate | Date | Date series completed |
| Q03_DocumentationAvailable | Choice | Yes / No |
| Q04_LastDoseDate | Date | Date of most recent dose |
| Q05_AdditionalDosesNeeded | Choice | Yes / No |
| Q06_RequestAck | Choice | Request acknowledgment |
| Q07_DeclineAck | Choice | Decline acknowledgment |
| Q08_Attestation | Choice | `I certify` |

`AT Annual Acknowledgment`:

| Column | Type | Question |
|---|---|---|
| Q01_TopicsAcknowledged | Choice (multi) | The six training topics; all six must be selected |
| Q02_Acknowledgment | Choice | `I acknowledge and agree` |
| Q03_Comments | Note (plain) | Optional comments |
| TrainingCompletionDate | Date | Derived from packet submission |
| QuizScore | Number | Score at signing |
| CertificateID | Single line | Filled after issue |
| SupervisorName | Single line | Agency verification |
| SupervisorVerifiedDate | Date | |
| SupervisorSignature | Single line | Typed or reference to signed copy |

**Typing rules.**

- Yes/No answers are **Choice** columns with exactly `Yes` and `No` — never Boolean, so exports never show `True/False`.
- Dates are **Date** columns, not Date/Time, unless a timestamp is genuinely needed.
- Long answers are **Note** columns with rich text set to **Plain text**, so exports never contain HTML.
- Choice columns carry the exact allowed values, so SharePoint rejects invalid writes at the database layer, not only in the app.
- Index `EmployeeID` and `TrainingYear` on every list.
- No Lookup or Person columns. Employees have no M365 accounts, and lookups complicate Graph writes and cascade behavior. Store `EmployeeID` as text plus a name snapshot.
- Keep each view to about ten columns; put the rest in the detail form.
- Never rename or reuse a column after go-live. Add a new column and bump `FormVersion`.
- Each question in the form template carries its `spColumn` name, so the renderer, validator, and SharePoint writer all read from one mapping. Startup fails if a template references a column that does not exist on the target list.

**Why not a JSON blob.**

| Typed columns | JSON blob |
|---|---|
| Readable in SharePoint, Excel, Power BI, and Graph | Requires code to decode |
| Views, filters, alerts, conditional formatting work | None work |
| Column-level validation | Validation only in the app |
| Per-column permissions and retention | All-or-nothing |
| A clerk can answer a question without a developer | A developer is required |

**Trade-off.** A question change needs a provisioning script and a new form version. That is deliberate: it forces a versioned, reviewable change instead of silently altering live data. Old rows keep their old columns, and the data dictionary maps each version to its columns.

**Drafts, immutability, and versions.**

- Drafts live in the same list with `Status=Draft` and are excluded from completion counts.
- On submit the row becomes `Submitted` and is immutable.
- A resubmission inserts a new row and marks the previous one `Superseded`.
- Nothing is deleted.
- The PDF is the canonical human-readable record; the typed columns are the queryable record; the content hash ties them together.
- `docs/data-dictionary.md` lists every column with its question text, type, allowed values, and the form version that introduced it.

### 9.8 List: `AT Quiz Attempts`

| Column | Type | Notes |
|---|---|---|
| Title | Single line | Attempt GUID |
| EmployeeID | Single line | Indexed |
| TrainingYear | Number | Indexed |
| QuizVersion | Single line | |
| AttemptNumber | Number | |
| Status | Choice | `In Progress`, `Submitted`, `Expired`, `Voided` |
| StartedAt / SubmittedAt / ExpiresAt | Date/time | |
| Score / TotalPoints / CorrectCount | Number | |
| PassingScore | Number | |
| Passed | Yes/No | |
| DurationSeconds | Number | |
| IPHash / UserAgentHash | Single line | |
| VoidReason | Multiple lines | Admin only |

**Child list: `AT Quiz Answers`** — one row per question per attempt, so the office can filter and report on a single question without decoding an attempt.

| Column | Type | Notes |
|---|---|---|
| Title | Single line | `<AttemptID>-Q03` |
| AttemptID | Single line | Indexed |
| EmployeeID / TrainingYear | Single line / Number | Denormalized for reporting |
| QuestionID | Single line | `Q3` |
| Topic | Single line | Maps to a video chapter |
| SelectedOption | Single line | `A`–`D` |
| IsCorrect | Choice Yes/No | |
| PointsAwarded | Number | |

The correct option is deliberately **not** copied here. It stays only in `AT Quiz Answer Keys`, so no answer-key copy exists outside the restricted list.

### 9.9 List: `AT Quiz Answer Keys`

| Column | Type | Notes |
|---|---|---|
| Title | Single line | `knowledge-check-2026-Q03` |
| QuizVersion | Single line | |
| QuestionID | Single line | `Q3` |
| CorrectOption | Single line | `B` |
| Points | Number | 10 |
| Explanation | Multiple lines | Admin/review only |
| Active | Yes/No | |

Access restricted to Training Admin and the app identity. Never returned by any employee endpoint.

### 9.10 List: `AT Certificates`

| Column | Type | Notes |
|---|---|---|
| Title | Single line | `KHC-AT-2026-E001-7Q4M` |
| EmployeeID | Single line | Indexed |
| EmployeeName | Single line | |
| TrainingYear | Number | Indexed |
| IssuedAt | Date/time | |
| QuizScore | Number | |
| TemplateVersion | Single line | |
| PDFLink | Hyperlink | Canonical SharePoint URL |
| ContentHash | Single line | |
| Status | Choice | `Issued`, `Reissued`, `Revoked` |
| IssuedBy | Single line | Admin or `system` |
| SupersedesCertificateID | Single line | |
| RevokedReason / RevokedAt | Multiple lines / Date/time | |

### 9.11 Access code storage

**Primary design: columns on the master roster**, written by Power Automate at assignment and by Node only on admin regeneration:

| Column | Type | Notes |
|---|---|---|
| `AccessCode` | Single line | Plaintext, 10 characters, current year only |
| `AccessCodeYear` | Number | The training year the code belongs to |
| `CodeIssuedAt` | Date/time | Set when the flow writes the code |
| `AssignmentSentDate` | Date/time | Set after the email is sent; also the idempotency guard |

**Fallback design: a separate restricted list**, used only if the roster is readable by more than a small admin group. Same four columns plus:

| Column | Type | Notes |
|---|---|---|
| Title | Single line | `E001-2026` |
| EmployeeID | Single line | Indexed |

The separate list is the safer default when in doubt. SharePoint has no column-level security, and hiding a column in a view does not hide the data.

**Codes are stored in plaintext, not hashed.** This is a deliberate change from the earlier draft:

- Power Automate cannot compute Argon2id or bcrypt, so a hashed design would move code generation into Node.
- The code is already delivered by email, so hashing protects only against list readers, not inbox readers.
- A home-care office needs to read a code aloud when a caregiver calls because they lost the email. A hash cannot do that; it can only force a regeneration.

The trade is honest: someone with list access can read codes and impersonate an employee. Controls:

- The roster's code columns inherit the roster's permissions, and SharePoint cannot narrow that. Restrict the whole roster to Training Admin, the app identity, and the flow owner, or use the restricted fallback list.
- One current code per employee per year.
- `AccessCodeYear` must match the active training year; a stale code never works.
- Regeneration replaces the code and stamps `CodeIssuedAt`.
- Marking an employee inactive invalidates login immediately, code or not.
- Every login attempt, success or failure, is audited.

**Runtime state is not stored on the code.** Failed attempts and lockout are derived from `AT Audit`: count failed logins for the Employee ID in the last 30 minutes, ignoring anything before a `Lockout Cleared` event, and lock at five. This keeps a single writer on the roster and avoids a second source of truth. It also means a server restart never resets lockout.

**Regeneration ownership.** Power Automate is the normal writer. If the admin UI regenerates a code, Node writes `AccessCode`, `AccessCodeYear`, and `CodeIssuedAt` (never `AssignmentSentDate`), audits a `Code Regenerated` event, and either shows the code to the admin or emails it from the shared mailbox. The flow ignores that row because `AccessCodeYear` is already current. Revoking access is done by marking the employee inactive, not by blanking the code, so the flow never mistakes a revocation for an unassigned employee. Document both paths in the runbook so a future maintainer does not assume PA is the only writer.

**Never put the code in a URL.** Query strings land in browser history, proxy logs, and referrer headers. The code travels in the email body and the login form only.

### 9.12 List: `AT Settings`

One row per training year.

| Column | Type | Notes |
|---|---|---|
| Title | Single line | Year, e.g. `2026` |
| TrainingYear | Number | |
| AssignmentOpenDate / DueDate | Date | |
| PassingScorePercent | Number | Default 80; management approval |
| MaxAttempts | Number | Management decision |
| RetakeCooldownHours | Number | Management decision |
| ShowAnswersAfterSubmission | Yes/No | Management decision |
| RequireAllVideosBeforeQuiz | Yes/No | Default Yes |
| VideoCompletionPercent | Number | Default 90 |
| RequiredFormKeys | Multiple lines | Comma-separated |
| ReminderDays | Single line | `14,7,2` |
| OverdueEscalationEmail | Single line | |
| EmailSender | Single line | |
| CertificateTemplateVersion | Single line | |
| CertificateTitle / AgencyName | Single line | |
| AccessCodeValidityDays | Number | |
| RetentionYears | Number | |
| Active | Yes/No | |

### 9.13 List: `AT Audit`

| Column | Type | Notes |
|---|---|---|
| Title | Single line | Event GUID |
| EventType | Choice | See the event list below |
| ActorType | Choice | `Employee`, `Admin`, `System` |
| ActorID | Single line | |
| TargetEmployeeID | Single line | Indexed |
| TrainingYear | Number | |
| Timestamp | Date/time | Indexed |
| IPHash / UserAgentHash | Single line | |
| DetailsJSON | Multiple lines | Restricted, no secrets or answers |
| CorrelationID | Single line | |

Events: `Login`, `Login Failed`, `Logout`, `Lockout Cleared`, `Code Regenerated`, `Session Revoked`, `Video Token Issued`, `Video Completed`, `Quiz Started`, `Quiz Submitted`, `Quiz Passed`, `Quiz Failed`, `Quiz Unlocked`, `Quiz Voided`, `Form Draft Saved`, `Form Submitted`, `Form Validated`, `Form Rejected`, `Form Reopened`, `Packet Submitted`, `Certificate Requested`, `Certificate Generated`, `Certificate Reissued`, `Certificate Revoked`, `Admin Override`, `Kiosk Session Started`, `Reminder Sent`, `Data Export`, `Settings Changed`, `Job Run`.

Append-only. Admins can read and export. No delete path in the app.

**Known gap:** Power Automate does not write to `AT Audit`. Assignment-time code issuance is evidenced by `CodeIssuedAt` and `AssignmentSentDate` on the roster, not by an audit row. Node cannot observe the flow's internal actions, so do not claim otherwise in the runbook. Admin regeneration does produce a `Code Regenerated` row.

### 9.14 List: `AT Notifications`

| Column | Type | Notes |
|---|---|---|
| Title | Single line | Notification GUID |
| EmployeeID | Single line | Indexed |
| TrainingYear | Number | |
| Type | Choice | `Assignment`, `Reminder 14`, `Reminder 7`, `Reminder 2`, `Overdue`, `Certificate`, `Access Code`, `Form Rejected` |
| Recipient | Single line | |
| SentAt | Date/time | |
| Status | Choice | `Sent`, `Failed`, `Bounced` |
| ProviderMessageID | Single line | |
| Error | Multiple lines | |

Prevents duplicate reminders and gives the office a delivery view.

### 9.15 List: `AT Job Runs`

| Column | Type | Notes |
|---|---|---|
| Title | Single line | Job name + timestamp |
| JobName | Single line | `assign-year`, `send-reminders`, etc. |
| StartedAt / FinishedAt | Date/time | |
| Status | Choice | `Running`, `Succeeded`, `Failed`, `Partial` |
| CountsJSON | Multiple lines | Processed, sent, skipped, failed |
| Error | Multiple lines | |

Used by the admin health page and alerts.

### 9.16 Views

| List | Views |
|---|---|
| Master roster | Active Employees, Missing Code, Assignment Not Sent, Current Year Codes |
| Tracker | All, Not Started, In Progress, Failed/Retake, Forms Pending, Certificate Pending, Complete, Overdue, By Year |
| Video Progress | Incomplete, Completed, By Video |
| Each form list | Needs Review, Rejected, Submitted, Draft, By Employee, By Year (per-form list, so no "By Form" view is needed) |
| Quiz Attempts | Passed, Failed, Expired, By Employee |
| Certificates | Issued, Revoked, By Year |
| Audit | By Date, By Employee, By Event Type |
| Notifications | Failed/Bounced, By Type |

### 9.17 Permissions

| Principal | Access |
|---|---|
| Employees | No direct SharePoint access. All access through the app. |
| Training Admin | Site member; edit tracker and all form lists; read the roster code columns; read answer keys. |
| Supervisor | Site visitor; read tracker and the acknowledgment list; no health form lists, no roster code columns, no answer keys, no settings. |
| IT Admin | Site owner as needed; settings, audit, integrations. |
| App identity | `Sites.Selected` read/write on this site only; reads the roster, writes `SessionVersion`, and writes the code columns only on admin regeneration. |
| Power Automate flow owner | Edit on the roster's four training-assignment columns only; no tracker, no form lists. |
| Everyone else | No access. |

Health form lists (`AT TB Screening`, `AT TB Risk`, `AT Health Statement`, `AT Hep B`) are restricted to Training Admin and the app identity. Supervisor access to them is opt-in and requires management approval.

The roster's code columns inherit the roster's permissions. If the roster is broadly readable, use the restricted fallback list in §9.11 rather than accepting that exposure.

No anonymous sharing links. PDFs are served by the app after an authorization check; the canonical SharePoint URL is stored for admins and the audit trail.

### 9.18 Provisioning

Use PnP PowerShell or a Graph bootstrap script. It must:

1. Create the training lists, columns, choices, indexes, and views, including the five form response lists and the `AT Form Response` content type.
2. Add the training columns to the existing master roster: `AccessCode`, `AccessCodeYear`, `CodeIssuedAt`, `AssignmentSentDate`, `SessionVersion`. Never rename, reorder, or retype an existing column.
3. Break permission inheritance on the new training lists and apply the table above. Leave the roster's existing permissions alone; SharePoint cannot secure a single column, so if the roster is broadly readable, use the restricted code list instead.
4. Seed `AT Settings` for the year.
5. Seed `AT Training Videos` from the existing SharePoint videos.
6. Seed `AT Form Templates` with the five annual/acknowledgment schemas; seed the quiz schema and answer key separately.
7. Seed `AT Quiz Answer Keys` from the approved key.
8. Report roster readiness rather than importing employees: list rows missing Employee ID, last name, status, email, or folder path. The roster is the source of truth and already exists.
9. Create the per-employee `Annual Training/<Year>` folders.
10. Grant the app `Sites.Selected` access.
11. Be idempotent and support a `-WhatIf` mode.
12. Never touch Projects 1–3 objects.

### 9.19 Retention and history

- One tracker row per employee per year; prior years are read-only in the app.
- Responses, attempts, and certificates are never overwritten; resubmissions and reissues create new rows.
- Retention period is a compliance decision (suggest 6 years for home-care records; confirm).
- Nightly export of all lists to CSV/JSON in the restricted admin folder; quarterly restore test.
- SharePoint version history is the first line of recovery for accidental edits.

---

## 10. Node.js Backend and Microsoft Graph

### 10.1 Stack

| Concern | Choice |
|---|---|
| Runtime | Node.js 22 + TypeScript |
| HTTP | Fastify (Express is acceptable if the team prefers it) |
| Graph | `@microsoft/microsoft-graph-client` + `@azure/identity` |
| Validation | `zod`, shared between API and form schemas |
| Sessions | `jose` (signed JWT in an HttpOnly cookie) |
| PDFs | `pdf-lib` for layout control, or Playwright for HTML/CSS templates |
| Logging | `pino` with redaction |
| Jobs | `node-cron` in-process for v1, or the host scheduler calling an authenticated endpoint |
| Email | Graph `Mail.Send` or the company SMTP relay |
| Tests | Vitest + Supertest, Playwright for E2E |

If the company website is PHP or .NET, the same architecture applies; only the language of the server changes.

### 10.2 Repository layout

```
keystone/
  web-app/                  React SPA (the existing empty folder)
    src/
      app/
      components/
      features/auth/
      features/dashboard/
      features/videos/
      features/quiz/
      features/forms/
      features/certificate/
      features/admin/
      lib/
  server/
    src/
      config/
      auth/
      graph/
      videos/
      quiz/
      forms/
      packet/
      certificate/
      pdf/
      jobs/
      admin/
      audit/
  content/
    forms/                  Versioned form definitions (questions, rules, spColumn mapping)
    quiz/                   Question schema and answer-key seed
    email-templates/
  templates/
    certificate/
    pdf/
  sharepoint/
    provision/              PnP/Graph bootstrap
    views/
  scripts/                  Seed, video metadata import, readiness report
  tests/
    unit/ integration/ e2e/
  docs/
    api.md runbook.md admin-guide.md employee-guide.md data-dictionary.md decisions.md
```

### 10.3 Graph authentication

1. Create an Entra app registration for the API.
2. Add Microsoft Graph **application** permission `Sites.Selected`.
3. Grant admin consent.
4. Grant the app read/write on the specific site:

```http
POST https://graph.microsoft.com/v1.0/sites/{siteId}/permissions
{
  "roles": ["write"],
  "grantedToIdentities": [{
    "application": {
      "id": "{clientId}",
      "displayName": "Keystone Annual Training"
    }
  }]
}
```

5. Prefer a client certificate over a secret; store it in the host's secret manager.
6. Add `Mail.Send` only if the API sends email, restricted to one shared mailbox.
7. Use a separate app registration per environment.
8. Record the owner and credential expiry in the runbook.

### 10.4 Graph operations

| Operation | Call |
|---|---|
| Resolve site | `GET /sites/{hostname}:/sites/{path}` |
| List items | `GET /sites/{siteId}/lists/{listId}/items?expand=fields&$top=100` |
| Filter by key | `GET .../items?expand=fields&$filter=fields/RecordKey eq 'E001-2026'` (index the column) |
| Create item | `POST /sites/{siteId}/lists/{listId}/items` with `fields` |
| Update item | `PATCH .../items/{itemId}/fields` with `If-Match` |
| Upload PDF | `PUT /drives/{driveId}/root:/{path}:/content` |
| Download PDF | `GET /drives/{driveId}/items/{itemId}/content` |
| Playback URL | `GET /drives/{driveId}/items/{itemId}?$select=@microsoft.graph.downloadUrl` |
| Send mail | `POST /users/{sender}/sendMail` |

Implementation rules:

- Cache the resolved site ID and list IDs in memory; re-resolve on a 404.
- Paginate with `@odata.nextLink`; never assume a single page.
- Use `$select` and indexed filters; avoid full-list scans on every request.
- Use ETags (`If-Match`) on tracker updates and re-read once on `409`.
- Retry `429` and `5xx` with exponential backoff honoring `Retry-After`.
- Batch bulk work, but keep batches small enough to isolate failures.
- Upload with `PUT /content` for PDFs under ~4 MB; use an upload session above that.
- Stream downloads; never expose the Graph token or canonical SharePoint URL to the browser.

### 10.5 API conventions

- Base path `/api/v1`.
- JSON, camelCase; SharePoint internal column names are mapped in the data layer.
- Employee routes are authorized by session cookie; admin routes by Entra OIDC session plus role.
- Every response includes a correlation ID.
- Errors use one envelope:

```json
{
  "error": {
    "code": "FORM_VALIDATION_FAILED",
    "message": "Please correct the highlighted fields.",
    "fields": { "hepb.status": "Required" },
    "correlationId": "01J..."
  }
}
```

- Status codes: `200`, `201`, `204`, `400`, `401`, `403`, `404`, `409`, `422`, `429`, `500`, `503`.
- `Idempotency-Key` required on quiz submit, form submit, packet submit, certificate request, assignment, and reminder runs.
- Server-side validation always; client validation is only for UX.
- Rate limits per IP and per session.
- CORS limited to the app origin with credentials.
- CSRF token on cookie-authenticated state changes.
- Security headers: CSP, HSTS, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`.
- No PHI, answers, codes, or raw IPs in logs.

### 10.6 Employee endpoints

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/v1/auth/login` | Employee ID + last name + access code |
| POST | `/api/v1/auth/logout` | Clear session; audit |
| GET | `/api/v1/me` | Session profile and year |
| GET | `/api/v1/training/current` | Status, steps, due date, next action |
| GET | `/api/v1/videos` | Video library with progress |
| GET | `/api/v1/videos/:key` | Video metadata, chapters, captions |
| GET | `/api/v1/videos/:key/token` | Short-lived playback grant |
| POST | `/api/v1/videos/:key/progress` | Save position and watched time |
| GET | `/api/v1/quiz` | Intro, pass mark, attempts used/remaining, cooldown |
| POST | `/api/v1/quiz/attempts` | Start attempt; sanitized questions |
| GET | `/api/v1/quiz/attempts/:id` | Resume in-progress attempt |
| PATCH | `/api/v1/quiz/attempts/:id` | Autosave answers |
| POST | `/api/v1/quiz/attempts/:id/submit` | Grade and finalize |
| GET | `/api/v1/quiz/attempts` | Own attempt history |
| GET | `/api/v1/forms` | Packet checklist |
| GET | `/api/v1/forms/:key` | Schema + draft + status |
| PUT | `/api/v1/forms/:key/draft` | Autosave draft |
| POST | `/api/v1/forms/:key/submit` | Validate, store, PDF, file |
| GET | `/api/v1/forms/:key/pdf` | Download own PDF |
| GET | `/api/v1/packet` | Review data for all forms and quiz |
| POST | `/api/v1/packet/submit` | Final certification |
| POST | `/api/v1/certificate/request` | Check gates and generate |
| GET | `/api/v1/certificate` | Certificate metadata |
| GET | `/api/v1/certificate/download` | Authorized PDF stream |
| GET | `/api/v1/history` | Prior years and certificates |
| GET | `/api/v1/help` | Office contact and FAQ |

### 10.7 Admin endpoints

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/v1/admin/dashboard` | Counts, completion %, alerts |
| GET | `/api/v1/admin/tracker` | Filter, sort, paginate |
| GET | `/api/v1/admin/tracker/:recordKey` | Detail |
| PATCH | `/api/v1/admin/tracker/:recordKey` | Due date, notes, verification |
| POST | `/api/v1/admin/assign` | Bulk assign year; idempotent |
| POST | `/api/v1/admin/remind` | Send reminders on demand |
| GET | `/api/v1/admin/videos` | Video list and completion stats |
| POST | `/api/v1/admin/videos` | Create metadata for an existing file |
| PATCH | `/api/v1/admin/videos/:key` | Edit, publish, reorder, replace |
| GET | `/api/v1/admin/employees` | Roster |
| GET | `/api/v1/admin/employees/readiness` | Report rows missing ID, name, status, email, or folder path |
| PATCH | `/api/v1/admin/employees/:id` | Status, email, phone, job title |
| POST | `/api/v1/admin/employees/:id/access-code` | Regenerate the code on the roster |
| POST | `/api/v1/admin/employees/:id/unlock` | Clear a login lockout (writes a `Lockout Cleared` audit event) |
| POST | `/api/v1/admin/employees/:id/kiosk-session` | Supervised short session |
| GET | `/api/v1/admin/responses` | Submitted responses |
| GET | `/api/v1/admin/responses/:id` | Detail, flags, PDF |
| POST | `/api/v1/admin/responses/:id/validate` | Mark validated |
| POST | `/api/v1/admin/responses/:id/reject` | Reject with reason |
| POST | `/api/v1/admin/responses/:id/reopen` | Reopen for correction |
| GET | `/api/v1/admin/attempts` | Quiz attempts |
| POST | `/api/v1/admin/attempts/:id/unlock` | Allow retake |
| POST | `/api/v1/admin/attempts/:id/void` | Void with reason |
| GET | `/api/v1/admin/certificates` | Certificate register |
| POST | `/api/v1/admin/certificates/:id/reissue` | Reissue |
| POST | `/api/v1/admin/certificates/:id/revoke` | Revoke |
| POST | `/api/v1/admin/certificates/issue` | Manual issue after review |
| GET | `/api/v1/admin/settings/:year` | Read settings |
| PUT | `/api/v1/admin/settings/:year` | Update, audited |
| GET | `/api/v1/admin/form-templates` | Templates |
| PUT | `/api/v1/admin/form-templates/:key` | New version |
| GET | `/api/v1/admin/answer-keys/:version` | Restricted |
| PUT | `/api/v1/admin/answer-keys/:version` | New version, restricted |
| GET | `/api/v1/admin/reports/summary` | Summary |
| GET | `/api/v1/admin/reports/export` | CSV export |
| GET | `/api/v1/admin/audit` | Audit search |
| GET | `/api/v1/admin/notifications` | Delivery log |
| GET | `/api/v1/admin/health` | Graph, jobs, email, config |
| POST | `/api/v1/admin/jobs/:job/run` | Run job now, audited |

### 10.8 Request flows

**Login:** verify code → set cookie → `GET /api/v1/me` → dashboard.

**Video:** `GET /videos` → `GET /videos/:key/token` → player streams → `POST /videos/:key/progress` every 15–30 s → completion recorded at threshold.

**Quiz:** `POST /quiz/attempts` → answer → `PATCH` autosave → `POST /submit` → score → tracker update → forms unlocked.

**Form:** `GET /forms/:key` → fill → `PUT /draft` → `POST /submit` → validate → store response → generate PDF → upload to SharePoint → tracker update → audit.

**Certificate:** `POST /certificate/request` → check authoritative lists → generate → store → tracker `Complete` → email.

### 10.9 PDF generation

- One versioned HTML/CSS template per form plus one certificate template, stored in the repo.
- Render with Playwright/Chromium, or `pdf-lib` if a browser runtime is undesirable.
- Bundle fonts and the Keystone logo; do not fetch remote assets during render.
- Escape all user input; never inject raw HTML.
- Include form version, submission timestamp, and content hash in the footer.
- Write to a temp file, upload, verify, then delete the temp file.
- A PDF failure never loses the submission: the response stays `Submitted` and a retry job regenerates the PDF.
- Store the PDF's SHA-256 in the form's own response list and in `AT Certificates`.

### 10.10 Data consistency

- Authoritative data: the five form response lists, `AT Quiz Attempts`, `AT Quiz Answers`, `AT Certificates`, `AT Video Progress`.
- The tracker is a projection for fast admin views and reminders, rebuilt by a reconciliation job.
- Write order on submit: authoritative row first, then PDF, then tracker, then audit. If a later step fails, the earlier data is never lost.
- Deterministic keys make every write idempotent: `EmployeeID-Year`, `EmployeeID-Year-FormKey`, `EmployeeID-Year-VideoKey`, attempt ID, certificate ID.
- Certificate eligibility reads the authoritative lists, not only the tracker.

### 10.11 Configuration

All configuration lives in environment variables plus `AT Settings`, never in code:

- `TENANT_ID`, `CLIENT_ID`, `CLIENT_CERTIFICATE` or `CLIENT_SECRET`
- `SHAREPOINT_SITE_ID`, list IDs, drive ID
- `SESSION_SIGNING_KEY`
- `SMTP_*` or `MAIL_SENDER`
- `APP_BASE_URL`, `ALLOWED_ORIGIN`
- `CERTIFICATE_TEMPLATE_VERSION`
- Feature flags: `PILOT_MODE`, `ALLOW_VIDEO_OVERRIDE`, `ALLOW_MANUAL_CERTIFICATE`

Startup fails loudly if a required value is missing. The health endpoint reports configuration status without revealing secrets.

---

## 11. Employee Identity and Sessions

### 11.1 Why access codes

Employees have no Microsoft 365 accounts, so they cannot sign in with Entra. Employee ID plus a typed name is guessable and shareable. A per-employee access code gives a second factor without requiring an email account or a password the employee must remember.

The code is issued and emailed by the Power Automate assignment flow (§13.1), written to the roster, and then used only by the app for login. Power Automate plays no part after that email is sent.

### 11.2 Code design

- 10 characters, uppercase letters and digits, excluding ambiguous `0/O` and `1/I/L`.
- Unique per employee per training year, recorded with `AccessCodeYear`.
- Generated by Power Automate from a secure expression at assignment; generated by Node only on manual regeneration.
- Stored in plaintext in the roster (or the restricted fallback list), never hashed — see §9.11 for the trade-off and controls.
- Visible to Training Admin, who can read it aloud to an employee who lost the email.
- Replaced, not extended: regenerating overwrites the code and stamps `CodeIssuedAt`.
- Marking an employee inactive invalidates login immediately, code or not.
- Never logged, never placed in a URL, never sent to analytics.
- The assignment email contains the code, the app link, the Employee ID, the due date, and the office phone only.

### 11.3 Login

1. Employee opens the training URL.
2. Enters Employee ID, last name, and access code.
3. Server normalizes input, checks the IP rate limit, and checks lockout by counting failed attempts for that Employee ID in the last 30 minutes, ignoring failures before the most recent `Lockout Cleared` event.
4. Server loads the employee from the roster, checks status is `Active`, checks `AccessCodeYear` matches the active training year, and compares the code in constant time.
5. On success: issue session, audit.
6. On failure: generic message ("The details do not match our records"), write a failure audit event, apply a short delay.
7. If no code exists or the year is stale: "Contact the Keystone office" with phone and email.

**Rate limits:** 5 attempts per IP per 15 minutes; 10 per employee per hour; lockout after 5 failures for 30 minutes; increasing delay; CAPTCHA only if abuse is observed.

### 11.4 Session

- Signed JWT in an HttpOnly, Secure, SameSite=Lax cookie.
- 7-day absolute lifetime, 8-hour idle timeout, renewed on activity.
- Claims: `sub` (employee ID), `year`, `role`, `sv` (session version), `iat`, `exp`.
- `sv` is compared with the roster's `SessionVersion` on every request; incrementing it revokes every session.
- CSRF: double-submit token or a checked `X-CSRF-Token` header on state changes.
- Logout clears the cookie and writes an audit event.
- Admin sessions use Entra OIDC with a shorter lifetime and MFA.

### 11.5 Admin authentication

- Entra ID OIDC authorization code flow with PKCE.
- Roles from app roles or security groups: `Training Admin`, `Supervisor`, `IT Admin`.
- If the existing server cannot do OIDC, a temporary local admin login with MFA is acceptable only with a written exception and a migration date.
- Admin actions are audited with the Entra object ID and display name.

### 11.6 Kiosk / office-assisted mode

- An admin starts a supervised session for an employee on an office device.
- The admin selects the employee, confirms identity in person, and issues a 30-minute session.
- The audit log records the admin as actor and the employee as target.
- The employee completes training; the admin ends the session.
- This is the fallback for employees without a personal device and a compensating control for code sharing.

### 11.7 Authorization rules

| Role | Can do |
|---|---|
| Employee | Read/write only their own current-year record, attempts, responses, and certificate. |
| Supervisor | Read all records, add verification notes. No settings, no answer keys, no certificate changes. |
| Training Admin | Full CRUD, bulk actions, overrides with reason, certificate issue/reissue/revoke. |
| IT Admin | Settings, codes, integrations, health, audit export. |
| App identity | Server-side only; scoped to the one SharePoint site. |

Every employee route derives the employee ID from the session. An `employeeId` in a request body or query is ignored or rejected.

### 11.8 Privacy

- Collect the minimum: Employee ID, name, code, training responses, certificate data.
- Do not store date of birth in the roster unless prefill is explicitly required.
- Do not log answers, DOB, access codes, or raw IPs.
- Mask Employee ID and DOB in admin lists where the full value is not needed.
- Health forms are restricted to Training Admin and the app identity.
- An employee can obtain their certificate and a summary of their own record at any time.

### 11.9 Residual risk

An access code can be shared, and it is stored in plaintext so an admin can read it aloud. Compensating controls: one current code per year, year-scoped validation, immediate invalidation when an employee is marked inactive, lockout derived from audit, IP/device hashes, supervisor verification, random audits, and the ability to revoke a certificate. Management must accept that this is a lightweight identity check, not government-grade identity proofing.

---

## 12. Admin Experience

### 12.1 Dashboard

- Training year selector.
- Counts: Assigned, Not Started, In Progress, Failed/Retake, Forms Pending, Certificate Pending, Complete, Overdue.
- Completion percentage and a simple trend.
- Overdue list with contact details.
- Recent activity: video completions, quiz passes, form submissions, certificates.
- Alerts: failed jobs, failed certificate generation, bounced email, locked accounts, answer-key configuration errors, missing video renditions.
- Export buttons for the current filter.

### 12.2 Tracker

- Columns: employee, ID, status, videos complete, quiz score, forms received/required, acknowledgment, certificate, due date, last reminder.
- Filters: year, status, job title, overdue, free-text search.
- Sort, paginate, and save a filter as a link.
- Row detail drawer with links to progress, attempts, responses, certificate, and audit.
- Bulk actions: create training records, remind, export, reopen.
- CSV export of the current filter.

### 12.3 Employee detail

- Profile and employment status.
- Access code: view, regenerate, and email it to the employee. Offboarding is done by marking the employee inactive.
- Training timeline with every milestone and timestamp.
- Video progress per module.
- Quiz attempts and scores.
- Form responses with PDFs and review flags.
- Certificate history.
- Audit trail.
- Admin notes.
- Manual overrides with a required reason.

### 12.4 Video administration

- List all videos with topic, sequence, required flag, published state, and completion counts.
- Add metadata for a file that already exists in SharePoint (by drive item).
- Upload a new rendition or replacement.
- Edit chapters, captions, and transcript.
- Preview the player as an employee would see it.
- Publish/unpublish, reorder, retire.
- See per-video started/completed counts and average completion.

### 12.5 Response review

- List submitted responses by form, status, employee, and flag.
- Detail view: answers, PDF, employee, timestamp, review flags (positive TB result, work restriction, name mismatch, late submission).
- Validate, reject with a reason, or reopen.
- Do not edit employee answers directly. Reopen so the employee corrects them and the audit stays clean. If a typo must be fixed by an admin, record an override with the before and after values and a reason.

### 12.6 Quiz administration

- View attempts and outcomes.
- Unlock a retake with a reason.
- Void an attempt with a reason.
- Edit the template or answer key only by creating a new version.
- Preview the quiz without creating an employee attempt.

### 12.7 Certificates

- Register of issued, reissued, and revoked certificates.
- Download one or a ZIP for the year.
- Preview the template.
- Reissue and revoke with a reason.
- Manually issue after review when a documented exception applies (second-admin approval recommended).
- Track and retry generation failures.

### 12.8 Settings

- Year, open date, due date.
- Passing score, maximum attempts, cooldown, show-answers flag.
- Required videos and the video-completion threshold.
- Required forms.
- Certificate template version, title, agency name, signatory.
- Reminder days, escalation email, sender mailbox.
- Access-code delivery mode and retention years.
- Feature flags: pilot mode, video override, manual certificate issue.
- Every change is audited with before and after values.

### 12.9 Reports

- Completion report: employee, status, video completion, quiz score, form dates, certificate ID.
- Overdue report.
- Video completion report.
- Form status report.
- Quiz attempt report.
- Certificate register.
- Audit export.
- Year-end packet for management.
- Default exports exclude DOB and health answers. A restricted compliance export can include them for authorized admins and is audited and watermarked.

### 12.10 Overrides

Every override requires a reason and is audited:

- Unlock a quiz retake.
- Void an attempt.
- Reopen a form or the packet.
- Override video completion.
- Issue, reissue, or revoke a certificate.
- Regenerate an access code.
- Extend a due date for one employee.
- Mark a form validated or rejected.

No override can delete a record.

---

## 13. Assignment, Reminders, and Scheduled Jobs

### 13.1 Assignment (two stages, two owners)

Assignment is deliberately split so Power Automate never touches training state and Node never sends the assignment email. (Node may later send a regenerated-code notice; that is a separate, audited action.)

**Stage 1 — Node creates the training state.** For each active employee without a tracker row for the year:

1. Create the `AT Annual Training` row with assigned and due dates.
2. Create `Annual Training/<Year>` in the employee folder.
3. Audit the record creation.

That is all. Node does **not** generate a code and does **not** send the assignment email. Video progress rows are created lazily on first play. If an employee signs in before Stage 1 runs, Node upserts the tracker row on first login, so the two stages never depend on each other's timing.

**Stage 2 — Power Automate assigns and notifies.** A recurrence flow, or a manual run for one employee:

1. Read the active roster, then skip every row that already has a current-year code and a sent date. Do the filtering inside the flow rather than in an OData filter, because blank-column comparisons in SharePoint are unreliable.
2. Generate a 10-character code.
3. Update **only** `AccessCode`, `AccessCodeYear`, `CodeIssuedAt`, and `AssignmentSentDate`.
4. Send the assignment email with the app link, Employee ID, code, due date, and office phone.
5. Stop. The flow writes nothing else and runs no further steps for that employee.

**Idempotency rules.**

- The skip condition in step 1 is the guard: a row with a current code and a sent date is skipped.
- Run with concurrency control set to 1 so two flow runs cannot process the same row at once.
- The flow must never update an item with a full field set; populate only the four training-assignment columns.
- A manual run for one employee is the supported way to resend.
- Node's `assign-year` job is idempotent on `RecordKey`, so running it twice creates nothing new.

**Ordering.** Stage 2 needs the due date. It reads it from `AT Settings` for the year rather than hardcoding it in the flow. If `AT Settings` has no row for the year, the flow should fail loudly rather than send a wrong date.

**Who owns the flow.** Use a shared service account, not a personal one, and record the owner in the runbook. A flow owned by an employee who leaves will stop assigning training with no visible error.

### 13.2 Reminder schedule

Default: 14, 7, and 2 days before `DueDate`, plus an overdue notice.

Reminders are sent by **Node**, not Power Automate. Power Automate's only email in this system is the one-time assignment notice.

- Runs daily in Eastern Time.
- Only active employees with an incomplete current-year record.
- Skips anyone complete or with a generated certificate.
- Skips a level already sent, checked against `AT Notifications` and `LastReminderLevel`.
- Includes name, year, due date, days remaining, missing steps, app link, and office contact.
- Never includes health answers, quiz answers, or the access code.
- Overdue notices also go to the escalation address.
- Failures are logged as `Failed`/`Bounced` and surfaced to the admin; no infinite retry.
- Employees without email go on an office call list; the admin can mark "Contacted by phone", which is audited.

### 13.3 Other notifications

- Access code regenerated by an admin (Node-sent; the assignment email comes from Power Automate).
- Form rejected with the reason.
- Certificate ready.
- Weekly admin digest: counts, overdue list, failed jobs, bounced email.
- Security alerts: repeated login failures, unusual download volume.

### 13.4 Jobs

| Job | Schedule | Purpose |
|---|---|---|
| `assign-year` | Once at year open, or manual | Create tracker rows and folders. No codes, no email. |
| `send-reminders` | Daily 07:00 ET | 14/7/2-day and overdue notices. |
| `expire-attempts` | Hourly | Mark stale in-progress attempts `Expired`. |
| `retry-pdfs` | Every 15 minutes | Generate missing form and certificate PDFs. |
| `reconcile-tracker` | Hourly | Recompute tracker status from authoritative lists. |
| `verify-videos` | Daily | Confirm drive items still exist; alert on missing renditions. |
| `weekly-digest` | Monday 08:00 ET | Admin summary. |
| `backup-export` | Nightly | Export lists to the restricted admin folder. |

Each job writes an `AT Job Runs` row and appears on the admin health page. All jobs are idempotent and safe to rerun. Store times in UTC and compute Eastern Time with DST rules. Admins can trigger a job manually with an audit entry.

Power Automate runs one flow outside this table: the assignment flow in §13.1. It is not a Node job and does not write `AT Job Runs`. Its health is visible through `AssignmentSentDate` and through bounced-email reports.

### 13.5 Email

Two senders, split by purpose:

| Sender | Emails |
|---|---|
| Power Automate | Assignment notice only (link, Employee ID, code, due date) |
| Node (Graph `Mail.Send` or SMTP) | Reminders, overdue, form rejected, certificate ready, digests, security alerts |

Both use the same shared mailbox so the employee sees one sender identity.

- Graph `Mail.Send` from a licensed shared mailbox, or the company SMTP relay.
- SPF, DKIM, and DMARC configured for the sending domain.
- Plain, mobile-friendly templates; English v1.
- All links use the app domain, never raw SharePoint URLs.
- No PHI or full answers in any email.
- Footer with office contact and the privacy notice.

---

## 14. Security, Privacy, and Compliance

### 14.1 Data classification

| Data | Classification | Handling |
|---|---|---|
| Name, ID, job title | Internal PII | Restricted SharePoint; session-scoped; no public links. |
| Access code | Secret | Plaintext in the restricted roster column or code list; readable only by Training Admin and the app identity; never logged. |
| Video progress | Internal | Employee sees own; admins see all. |
| Quiz answers and score | Internal | Employee sees own; answer key restricted. |
| TB, health, Hepatitis B responses | Sensitive medical information | Training Admin and app identity only; no email contents; no logs. |
| Certificate | Internal PII | Employee download; admin register; no public link. |
| Audit log | Sensitive | Append-only; restricted; retained per policy. |

### 14.2 Authentication and authorization

- HttpOnly, Secure, SameSite cookies; no tokens in `localStorage`.
- Admin OIDC with MFA and a short session.
- Every endpoint checks role and ownership.
- IDOR tests are mandatory: employee A must not read employee B's tracker, progress, attempts, responses, PDFs, or certificate.
- Session revocation via `SessionVersion`; regenerating a code or deactivating an employee invalidates the old code immediately.
- Rate limits on login, video token, quiz start/submit, form submit, and certificate download.
- Generic error messages that do not reveal whether an Employee ID exists.
- CSRF protection on all state changes.
- CORS allowlist; never wildcard with credentials.

### 14.3 Secrets

- Graph credential, session key, SMTP credentials, and certificate assets live in the host's secret manager.
- Never commit secrets; run a secret scan in CI.
- Rotate the Graph credential before expiry; the runbook names the owner and the date.
- Separate app registrations per environment.
- Least privilege: `Sites.Selected` on one site; `Mail.Send` limited to one mailbox.

### 14.4 Application security

- OWASP Top 10 controls across injection, access control, cryptography, design, configuration, components, authentication, integrity, logging, and SSRF.
- Validate and canonicalize all input; reject unknown fields.
- Escape output; React escapes by default; no `dangerouslySetInnerHTML` with user content.
- CSP without inline scripts except a nonce; `frame-ancestors 'none'`.
- Downloads use `Content-Disposition: attachment` with the correct MIME type and an authorization check.
- No user-supplied file paths; address files by drive item ID.
- Dependency and container scanning in CI.
- HSTS, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`.

### 14.5 Sensitive health data

- Health forms are sensitive. Email only status and links.
- Do not log answers, DOB, access codes, or raw IPs.
- PDFs live in restricted SharePoint folders with app-only access.
- Admin UI masks DOB and ID where the full value is not needed.
- Health-data exports are restricted, audited, and watermarked with the admin identity.
- Retention and deletion follow Keystone policy and applicable law; confirm with compliance.
- Microsoft 365 encrypts at rest and in transit; confirm the tenant's HIPAA/BAA posture with the Microsoft 365 administrator.
- Breach response follows Keystone's incident plan; preserve audit logs; notify per policy.

### 14.6 E-signature

- Method: typed name + attestation checkbox + date.
- The record includes typed name, employee ID, timestamp, IP hash, user-agent hash, form version, and content hash.
- The employee consents to electronic records before signing.
- This is an internal attestation, not a qualified e-signature. If counsel requires ESIGN/UETA-grade evidence, use DocuSign or Adobe Sign and keep this app as the tracker.
- The attestation is never pre-checked; the signature date cannot be in the future.
- A name mismatch warns the employee and flags the response for review.

### 14.7 Audit

- Append-only `AT Audit` list.
- Every login, app-mediated code change, video completion, quiz event, form event, certificate event, override, settings change, export, and job run is recorded. Code issuance by the Power Automate flow is recorded on the roster (`CodeIssuedAt`, `AssignmentSentDate`), not in this list.
- Each entry has actor, target, timestamp, correlation ID, IP hash, user-agent hash, and non-secret details.
- Admins search and export; no delete path.
- Protected by SharePoint permissions and version history.

### 14.8 Backup and recovery

- SharePoint version history for files and list items.
- Nightly CSV/JSON export in the restricted admin folder.
- Quarterly restore test.
- Documented recovery point and time objectives.
- If the app is down, admins can still read SharePoint directly; the employee flow pauses and the office can use kiosk mode when service returns.

### 14.9 Secure development

- Code review on every change.
- Automated tests in CI.
- Dependency, container, and secret scanning.
- Environment separation; no production data in development.
- Feature flags for pilot and rollback.
- A written release checklist.

---

## 15. Testing and Pilot

### 15.1 Test levels

| Level | Scope |
|---|---|
| Unit | Quiz grading, status transitions, conditional form rules, access-code validation and lockout, date logic, certificate gates, video progress math, PDF field mapping. |
| Integration | Graph reads/writes against a test site, list schema, file upload/download, email, scheduled jobs. |
| Contract | Employee responses never contain answer keys; role scoping; response shapes. |
| End-to-end | Full employee journey on desktop and mobile; admin journey. |
| Security | IDOR, CSRF, XSS, rate limits, lockout, session revocation, secret leakage, download authorization. |
| Accessibility | Automated scans, keyboard-only, screen reader smoke tests, contrast, 200% zoom. |
| Performance | 250-employee dashboard, concurrent quiz submissions, PDF generation, video start time. |
| UAT | Two pilot employees, office admin, management sign-off. |

### 15.2 Required test matrix

| Test | Expected result |
|---|---|
| Active employee, 10/10 quiz | Pass; forms unlock. |
| Active employee, 8/10 quiz | Pass at 80%. |
| Active employee, 7/10 quiz | Fail; `Failed - Retake Required`; no certificate. |
| Quiz attempted before all required videos complete | Blocked with a clear message. |
| Retake before cooldown | Blocked with time remaining. |
| Retake after cooldown | Allowed; attempt count increments. |
| Maximum attempts reached | Blocked; admin unlock required. |
| Quiz submit repeated with same idempotency key | One attempt; same result. |
| Video seek to end | Does not count as watched; completion not awarded. |
| Video watched to 90% | Completed; progress and tracker updated. |
| Video token expired | Player refreshes the token and resumes. |
| Video file missing | Admin alert; employee sees retry and office contact. |
| Form required field missing | 422 with a field error; nothing stored as submitted. |
| TB Risk any Yes | Explanation required. |
| TB Risk positive result | Flagged for review; no auto-disqualification. |
| Health Statement any Yes | Explanation required. |
| Hep B completed branch | Date and documentation required; other branches hidden. |
| Hep B decline branch | Decline acknowledgment required. |
| TB Screening any Yes | Explanation required. |
| TB Screening scheduled/pending | Submitted; review flag per policy. |
| Signature mismatch | Warning plus review flag. |
| Signature date in the future | Rejected. |
| Form submitted twice | One current response; old one superseded; no duplicate PDF. |
| Certificate before all gates | 409 listing missing items; no certificate. |
| Certificate when eligible | PDF generated, uploaded to SharePoint, tracker `Complete`. |
| Certificate download by another employee | Denied and audited. |
| Access code wrong five times | Lockout derived from audit; generic message. |
| Stale-year code | Login blocked even when the string matches last year's code. |
| Code regenerated | Old code stops working immediately; new code works. |
| Admin regenerates a code | Node writes the code, audits it, and emails it once; the assignment flow does not reissue. |
| Assignment flow re-run | No second code, no second email; `AssignmentSentDate` prevents it. |
| Inactive employee | No assignment email, no reminder; login blocked; history retained. |
| Reminder 14/7/2 | Sent once per level; no duplicates. |
| Overdue | Escalation sent; employee can still complete. |
| Role restrictions | Supervisor cannot edit or revoke; employee cannot reach admin. |
| PDF content | All answers, signature, timestamp, version, hash present. |
| Mobile at 360 px | Usable; no horizontal scroll; tap targets adequate. |
| Screen reader | Labels, errors, and focus order correct. |
| Session expiry | Redirect to login; draft preserved. |
| Graph 429 | Backoff; no data loss; user sees a retry. |
| SharePoint unavailable | Friendly error; submission not marked complete; safe retry. |

### 15.3 Content QA

Management must sign off before the pilot:

- Knowledge Check wording and the answer key.
- Q7 option fix.
- Acknowledgment Training Year placeholder removal.
- Acknowledgment six-topic list and supervisor verification fields.
- Hepatitis B Q5 description, Q11/Q12 conditional requirements, Q13 options.
- Conditional rules across TB Risk, TB Screening, and Health Statement.
- Certificate template, signatory, and whether hours are shown.
- Video topic map, final cut, captions, and any supplemental segment.
- Quiz/video alignment, especially EVV, out-of-state visits, and incident timing.

Do not silently fix grammar or policy wording. Record every change with a reason and an approval.

### 15.4 Video pilot checks

- Start time on Wi-Fi and on mobile data.
- Seeking forward and backward.
- Resume after closing the browser.
- Progress accuracy after a network drop.
- Playback on iPhone Safari and Android Chrome.
- Caption rendering and transcript access.
- Concurrent playback from several devices.
- Token expiry mid-playback.

### 15.5 Pilot

1. Add two test employees to the test roster.
2. Run the Power Automate flow for those two rows; confirm the code lands on the roster and one email arrives each. Also test the printed-handout path by withholding one email.
3. **Pilot A:** watch all videos, pass the quiz at 8+/10, complete all four forms, sign the acknowledgment, generate the certificate, download it, and verify it in SharePoint.
4. **Pilot B:** fail the quiz at 7/10, confirm the certificate is blocked, verify the cooldown, retake and pass, then complete the packet.
5. Verify PDFs in the employee folder, tracker status, audit entries, reminder emails, and certificate download.
6. Test one inactive employee: no reminder, history intact.
7. Test on an iPhone and an Android phone.
8. Have the office admin run the dashboard, review a flagged response, and export a report.
9. Management signs the pilot acceptance sheet.

### 15.6 Definition of done

- [ ] Existing videos reviewed against all six topics, with a timestamped topic map.
- [ ] Any missing topic covered by a short supplemental segment.
- [ ] Videos play in the app on desktop and mobile, with resume and progress.
- [ ] Required-video gate blocks the quiz until complete.
- [ ] Quiz and answer key finalized and approved.
- [ ] Passing and retake logic works at the approved threshold.
- [ ] All four health forms and the acknowledgment are complete and validated.
- [ ] Acknowledgment captures signature, date, topics, and supervisor verification.
- [ ] Certificate is generated only after every gate passes.
- [ ] Certificate PDF is saved in the employee's SharePoint folder.
- [ ] Tracker holds one record per employee per year.
- [ ] Active-only assignment and reminder logic works.
- [ ] The Power Automate flow writes the code to the roster and sends exactly one assignment email per employee.
- [ ] Re-running the flow issues no second code and sends no second email.
- [ ] A stale-year code is rejected and a regenerated code invalidates the old one.
- [ ] Admin dashboard, tracker, review, and exports work.
- [ ] No answer key leakage.
- [ ] Security and accessibility checks pass.
- [ ] Runbook and handoff documentation delivered.
- [ ] One pilot employee completes the entire process; one fails, is blocked, retakes, and completes.

---

## 16. Deployment, Operations, and Handoff

### 16.1 Environments and configuration

| Environment | SharePoint | Data |
|---|---|---|
| DEV | Separate dev site or `DEV_` lists | Synthetic employees only |
| TEST/UAT | Test site or test lists | Pilot employees |
| PROD | `Keystone Home Care Operations` | Live records |

Configuration comes from environment variables plus `AT Settings`. Never point development at production. Never copy production health data into a lower environment.

### 16.2 CI/CD and release

- Lint, type-check, unit tests, and build on every pull request.
- Integration tests against the test SharePoint site before release.
- E2E smoke test on a preview deployment.
- Secret and dependency scans.
- Manual approval for production.
- Slot swap or a short off-hours deploy with a rollback build.
- Provisioning scripts are idempotent; no destructive change without a backup.

### 16.3 Release checklist

- [ ] Content and answer key approved.
- [ ] Tests pass.
- [ ] Security review complete.
- [ ] Accessibility check complete.
- [ ] SharePoint backup/export taken.
- [ ] Feature flags set (pilot mode on for the pilot).
- [ ] Employee and admin communications ready.
- [ ] Rollback plan confirmed.
- [ ] Monitoring and alerts on.
- [ ] Post-deploy smoke test: login, video token, quiz start, form draft, certificate gate.

### 16.4 Backend hosting assessment checklist

Target: the Node service runs as a second process on the same host as the company website, behind the existing reverse proxy.

- [ ] Ability to run a long-lived process under `systemd` or Docker.
- [ ] A free localhost port (e.g. `3001`) or a Unix socket.
- [ ] Reverse proxy configuration access (nginx/Apache/Caddy) to add a subdomain or route.
- [ ] Node.js 20+ available, or permission to install it.
- [ ] HTTPS with a valid certificate on 443 (the Node port stays private).
- [ ] Environment file or secret store readable only by the service account.
- [ ] Outbound HTTPS to `graph.microsoft.com` and `login.microsoftonline.com`.
- [ ] Scheduled jobs (cron/systemd timer, or an external scheduler calling an authenticated endpoint).
- [ ] RAM for PDF rendering: 2 GB comfortable, 1 GB only with `pdf-lib`.
- [ ] Deployment access and a rollback path.
- [ ] Log access, rotation, and retention.
- [ ] Email sending through Graph or SMTP.
- [ ] Backup of app configuration (data lives in SharePoint).
- [ ] Ability to set security headers at the proxy.
- [ ] Security group allows only 80/443 inbound.

If it passes: add the proxy route, run the service, and serve the React build from the same origin.
If it fails: deploy the same Node service to a small Azure App Service and point the subdomain at it. One API, one SharePoint site, one pipeline.

### 16.5 Monitoring and alerting

- Health endpoint covering API, Graph, SharePoint, email, jobs, and PDF generation.
- Alerts on 5xx rate, Graph 403/429 spikes, job failures, certificate failures, bounced email, repeated login failures, and resource exhaustion.
- Admin health page showing last job runs, failure counts, and retry buttons.
- Structured logs with correlation IDs and redaction.
- Uptime check on the login page and health endpoint.
- Assignment-flow check: alert if active employees remain without a code or `AssignmentSentDate` past the open date. Power Automate's own run history is the second place to look.

### 16.6 Runbook

Document:

- Restarting the app and the job runner.
- Rotating the Graph credential, session key, and SMTP credentials.
- Restoring a deleted list item or file from version history.
- Re-running a failed job.
- Reading, regenerating, and emailing access codes; the assignment flow and why it is safe to re-run.
- Deactivating an employee, which blocks login immediately.
- Unlocking an account by clearing the audit-derived lockout.
- Reissuing and revoking a certificate.
- Handling a video outage and enabling the override.
- Handling a suspected data breach.
- Contacting Microsoft 365 support.
- Known issues and workarounds.

### 16.7 Rollback

- Keep the previous build deployable.
- Feature flag to fall back to office-assisted completion.
- SharePoint data stays; the schema is additive, so no data rollback is needed.
- Never delete lists or columns during a rollback.

### 16.8 Handoff deliverables

- Architecture diagram and data flow.
- SharePoint data dictionary: lists, columns, types, choices, indexes, views, permissions.
- API documentation (OpenAPI).
- Employee quick-start, one page with screenshots.
- Admin guide: assign, remind, review, certificate, export, troubleshoot.
- Runbook and recovery note.
- Test results and pilot sign-off.
- Known issues and open decisions.
- Backup and restore procedure.
- Access list: app registration owner, site owner, sender mailbox, Power Automate flow owner, hosting contacts.
- Power Automate flow export (`.zip`) and a one-page description of what it writes.
- Year-end close checklist.

---

## 17. Open Decisions

| # | Decision | Recommendation | Owner |
|---|---|---|---|
| 1 | ~~Confirm in-app forms~~ | **Decided:** custom forms only; no Microsoft Forms anywhere. | Closed |
| 2 | ~~Which server hosts the API?~~ | **Decided:** separate Node process on the same host, bound to localhost, published via the reverse proxy on 443. | Closed |
| 3 | ~~Email delivery~~ | **Decided:** Power Automate sends the assignment email; Node sends everything else. | Closed |
| 4 | ~~Access code storage~~ | **Decided:** plaintext in the roster (or a restricted list if the roster is broadly readable). | Closed |
| 5 | **Where the code lives** | Confirm the roster's current readership. Broad → use the separate restricted list in §9.11. | IT + Office |
| 6 | Admin authentication | Entra ID SSO with roles and MFA. | IT |
| 7 | Passing score | 80% as stated on the supplied quiz. | Management |
| 8 | Retake policy | Maximum 3 attempts, 24-hour cooldown, admin unlock. | Management |
| 9 | Show correct answers after submission? | No by default; topic feedback only. | Management |
| 10 | Video structure | Six lesson videos if the existing files allow; otherwise one chaptered master. | Management + Training |
| 11 | Per-video completion threshold | 90% watched. | Management |
| 12 | Hard video gate before quiz | Yes; configurable, with audited admin override. | Management |
| 13 | Certificate template, signatory, hours | Approve the template and an authorized signatory; decide whether hours appear. | Management |
| 14 | Supervisor verification | Required before or after the employee packet? Recommended: after, for the office record. | Compliance |
| 15 | Reminder channels | Personal email plus office call list; SMS later. | HR/Office |
| 16 | Roster column names | Confirm the existing names for Employee ID, last name, email, status, and folder path. | HR/IT |
| 17 | Retention period | Confirm with compliance (suggest 6 years). | Compliance |
| 18 | Spanish translation | Defer; keep the content model ready. | Management |
| 19 | Combined packet PDF | Generate for the office file. | Compliance |
| 20 | Email sender | A licensed shared mailbox on the Keystone domain, used by both senders. | IT |
| 21 | Pilot employees | Two active employees: one pass, one fail/retake. | Office |
| 22 | ~~34-question workbook~~ | **Done:** moved to `ignore/`; not imported. | Closed |

---

## 18. Appendices

### A. Knowledge Check answer key

| Q | Answer |
|---|---|
| Q3 | B |
| Q4 | D |
| Q5 | D |
| Q6 | C |
| Q7 | C (fix duplicate A / missing B) |
| Q8 | D |
| Q9 | D |
| Q10 | C |
| Q11 | C |
| Q12 | D |
| Q13 | Acknowledgment required (not scored) |

Pass: 8 of 10 (80%).

### B. Status state machine

```
Not Started
  -> In Progress              (video started or quiz started)
  -> Failed - Retake Required (quiz failed)
  -> Forms Pending            (quiz passed)
  -> Certificate Pending      (forms + acknowledgment complete)
  -> Complete                 (certificate generated and saved)

Failed - Retake Required
  -> In Progress              (retake started)
  -> Forms Pending            (retake passed)

Forms Pending
  -> Certificate Pending      (all required forms validated, acknowledgment signed)

Certificate Pending
  -> Complete                 (certificate generated)
  -> Certificate Pending      (generation failed; retry)

Complete
  -> Forms Pending            (admin reopen; audited)
  -> In Progress              (admin reopens quiz; audited)

Any state
  -> excluded from reminders  (employee marked inactive; history retained)

Overdue is derived from DueDate and never stored.
```

### C. Content fixes before launch

1. Knowledge Check Q7: replace the duplicate A with A/B/C/D; C remains correct.
2. Acknowledgment Training Year: remove "Option 2"; use the session year.
3. Acknowledgment: add the six topics and the supervisor verification fields.
4. Hepatitis B Q5: convert the instruction text into a description or remove it.
5. Hepatitis B Q11/Q12: require only the branch that matches the selected status.
6. Hepatitis B Q13: confirm the attestation option.
7. Knowledge Check Q13: clarify that it acknowledges the compliance supplement only; the separate acknowledgment form is the annual record.
8. Quiz/video alignment: teach EVV, out-of-state visits, and incident timing, or adjust the quiz.
9. Answer key sign-off by management.
10. Certificate template and signatory approval.
11. Video topic map and supplemental-segment decision.
12. Confirm conditional requirements for TB Risk, TB Screening, and Health Statement.

### D. Employee quick-start (draft)

1. Open the Keystone training link.
2. Enter your Employee ID, last name, and access code.
3. Watch each required video. You can pause and continue later.
4. Take the Knowledge Check. You need 80% to pass.
5. Complete the annual forms.
6. Sign the annual acknowledgment.
7. Download your certificate.
8. Need help? Call the Keystone office.

### E. Glossary

| Term | Meaning |
|---|---|
| EVV | Electronic visit verification |
| MCO | Managed care organization |
| PHI | Protected health information |
| PnP | PowerShell tooling for SharePoint provisioning |
| SPA | Single-page application |
| SSO | Single sign-on |
| WCAG | Web Content Accessibility Guidelines |
| Drive item | A file or folder in SharePoint addressed by Microsoft Graph |

### F. Power Automate assignment flow

The one flow in the system. Keep it small and keep it exact.

**Trigger:** recurrence (year open) or manual run for one employee.

**Actions:**

1. **Get items** from the master roster with the filter `Status eq 'Active'`. Keep the filter simple: SharePoint handles comparisons against blank columns inconsistently, and a filter that silently returns nothing is worse than deciding in the flow. Set **Concurrency control** to 1 so two runs cannot process the same row.
2. **Get item** from `AT Settings` where `TrainingYear = 2026`; fail loudly if it is missing. Read the due date and the active year from this row rather than hardcoding them in the flow.
3. **Condition** for each roster row: continue only when `AccessCodeYear` is not the active year, or `AssignmentSentDate` is empty. Otherwise skip the row.
4. **Compose** a 10-character code from an uppercase alphanumeric set, excluding `0 O 1 I L`.
5. **Update item** - only these fields:
   ```
   AccessCode, AccessCodeYear, CodeIssuedAt, AssignmentSentDate
   ```
6. **Send an email (V2)** to the roster email with the link, Employee ID, code, due date, and office phone.
7. **Terminate** - no further actions.

**Rules:**

- Never update the whole item; populate only the four columns.
- Never write the tracker, form lists, or folders.
- Never send the code in a URL.
- A manual run for one employee is the supported resend path; a code regenerated by Node is not reissued by the flow.
- If the email fails, the code stays on the roster and the office can read it aloud.
- Owner: a shared service account, recorded in the runbook.

**Test before enabling:** run against three test roster rows, confirm the four columns, confirm one email each, run it twice and confirm nothing is re-sent.

### G. Suggested build order

1. Provision the SharePoint training lists, roster columns, and folders on the test site.
2. Load the existing video metadata.
3. Build login, session, and the employee shell.
4. Build the video library, player, token endpoint, and progress tracking.
5. Build the quiz engine and the restricted answer key.
6. Build the form renderer and load the five schemas.
7. Build PDF generation and SharePoint filing.
8. Build the packet submission and certificate gate.
9. Build the admin tracker, video admin, and response review.
10. Add reminders, reconciliation, and backup jobs.
11. Build and test the Power Automate assignment flow against test rows.
12. Harden security and accessibility.
13. Pilot, fix, and hand off.

---

## 19. Approval

| Role | Name | Decision | Date |
|---|---|---|---|
| Management | | Approve in-app forms; pass mark, retake policy, certificate | |
| Compliance | | Approve form wording, acknowledgment, retention | |
| IT | | Approve hosting, Graph access, security | |
| Training Admin | | Approve tracker, reminders, certificate workflow | |

---

*End of plan.*

