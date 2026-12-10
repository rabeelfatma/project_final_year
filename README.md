# QuickCheck Hub

QuickCheck Hub is a React + Node/Express + MongoDB academic assignment checking platform.

## Project structure

- `frontend/` — React + Vite frontend
- `backend/` — Node.js + Express + MongoDB API server
- `docs/` — project documentation and diagrams

## Backend setup

1. Copy `backend/.env.example` to `backend/.env`.
2. Add your MongoDB connection string, JWT secret, and Gemini API key.
3. Keep `GEMINI_MODEL=gemini-3.8-flash` or set another model available to your Google AI Studio project.
4. Run `npm install` inside `backend/`.
5. Start with `npm start`.

## Frontend setup

1. Copy `frontend/.env.example` to `frontend/.env` if the API is not running at the default URL.
2. Run `npm install` inside `frontend/`.
3. Start with `npm run dev`.

## Updated features

- AI assistant model fallback updated from the retired `gemini-2.5-flash` value to `gemini-3.8-flash`.
- AI grading exposes AI score and feedback to students.
- Added a dedicated **Checked Results** section for students.
- Teacher evaluation sends result notifications to students.
- Messages now support edit/delete for text messages and voice playback through authenticated file loading.
- AI Assistant and Messages are available from the sidebar on admin, teacher, and student dashboards.
- AI and message panels have visible close buttons.
- Theme/accent variables are used by dashboard charts and shared UI colors.
- Removed the admin maintenance/system-control settings tab; only the shared sidebar Settings remains.
- Added Back to Admin Dashboard buttons on Add Student and Add Teacher pages.

## Deployment

QuickCheck Hub deploys as two Vercel projects:

| Project | URL | Root directory |
| --- | --- | --- |
| Frontend | https://quick-check-hub-frontend.vercel.app | `frontend` |
| API | https://quickcheck-hub-backend.vercel.app | `backend` |

The production frontend calls `https://quickcheck-hub-backend.vercel.app/api`. Local `npm run dev` still uses `http://<page-hostname>:5000/api`. Same-Wi-Fi phone testing stays opt-in via `npm run dev:lan`.

The frontend `vercel.json` rewrites client routes to `index.html`. It does not proxy `/api`. Email links and browser CORS use `https://quick-check-hub-frontend.vercel.app`. `duke.com.pk` is a retired host and is not a deployment target.

## Demo readiness

See **[docs/FYP_DEMO_READINESS.md](docs/FYP_DEMO_READINESS.md)** for the COMSATS FYP checklist (Admin `/admin` login, three-role Logout, academic workflow, safe email procedure, health checks).

Also useful: [docs/RABEEL_EVALUATION_DEMO.md](docs/RABEEL_EVALUATION_DEMO.md), [docs/RABEEL_LAPTOP_SETUP.md](docs/RABEEL_LAPTOP_SETUP.md).

## Project backlog (summary)

Production merge (Logout header): `8e9f1c3` on `main`. Intended Vercel projects only: `quick-check-hub-frontend` / `quickcheck-hub-backend`.

### DONE
- Server-owned email verification redirect (`GET /api/auth/verify-email` → FE `?status=` without raw token).
- Production API/CORS defaults for the Vercel frontend origin; fail-closed on loopback, private LAN, backend host, and retired `duke.com.pk` in production public URLs.
- Shared top-right Logout for Admin / Teacher / Student (QC-22 isolated contracts).
- Resend-only transactional email path; stronger signup/reset password policy; protected artifact/download path checks (mocked suites).
- Password-reset confirm IP rate limit (separate from request limits) + isolated regression coverage.
- QC-23 rejected-user reapplication (same User ID, history, pending email, Admin re-review) + isolated regressions.
- QC-24 compact auth/Admin Registration UI + Alert sizing + sanitized Resend diagnostic categories (mocked provider only).
- Auth card safe-center positioning; Admin Approved/Rejected registration tables sized to fit desktop content width without forced horizontal scroll.

### ACTIVE
- Operator three-role Logout click-through on Production.
- Full Admin → Teacher → Student academic demo walkthrough.
- Confirm live Resend delivery using operator-approved unused mailbox after reviewing sanitized `TRANSACTIONAL_EMAIL_FAILED` logs (no credential changes in-repo).
- Visual confirm Admin Registration Approved/Rejected tabs at 1366×768 after UI layout correction.
- QC-77 LMS viewers: **CODE COMPLETE** for visual PPTX (`pptx-wasm`), XLSX (`exceljs`), DOCX (`mammoth`), PDF/code/image/audio/structured/archive matrix — browser live verification of real sample files still pending (`NOT TESTED` / partial).
- Teacher assignment Archive/Unarchive (Active/Archived shelves, bulk, ConfirmDialog): **CODE COMPLETE** + isolated tests; Teacher click-through **LIVE VERIFIED** pending.
- Unarchive Rule 2 (block when Active title already exists for same Teacher): **CODE COMPLETE** + **MOCK TESTED** (isolated suite); **ISOLATED INTEGRATION VERIFIED** via mocked HTTP API; live Teacher rename→retry **NOT TESTED** / **LIVE VERIFIED** pending. No global title unique index added.
- LMS dashboard redesign (selection mode + AI question-file dialog, Review Publish buttons, Student My Assignments, directory avatar): **CODE COMPLETE** + isolated UI/auth tests; live click-through **NOT TESTED** / **LIVE VERIFIED** pending.
- JWT malformed console spam: **CODE COMPLETE** (token normalize + Bearer extract before verify + 401 session clear); live three-role login **NOT TESTED**.
- Sapling AI original hosted report (`create_report: true` → Teacher `openUrl` + **Open Original Sapling AI Report**): **CODE COMPLETE** + **MOCK TESTED** + **ISOLATED INTEGRATION VERIFIED** + **PROVIDER VERIFIED** + **LIVE VERIFIED** (prior isolated run). Working AI hosted-report path preserved; QuickCheck-generated AI/Plagiarism PDF/Print/Share export actions removed from Teacher detection UI and DetectionReportModal (**CODE COMPLETE** + **MOCK TESTED**). In-app Sapling scores/evidence remain visible; QC PDFs are never labelled as Sapling reports.
- Sapling Plagiarism original hosted report/PDF: **PROVIDER LIMITATION** — official docs (`/plagiarism`, `/file-plagiarism`) document no `create_report`, hosted `report.url`, or PDF endpoint; live `file-plagiarism` HTTP 200 returned similarity + sources and **no** report/url/pdf fields (**PROVIDER VERIFIED** absence). UI shows Sapling evidence only; no fake plagiarism report link. Draft Sapling Support ask prepared — **not sent** pending approval. Production Sapling env still missing on Vercel — do not add without approval.

### BLOCKED
- Preview Mongo isolation vs Production DB `quickcheck_rabeel_demo` — **UNVERIFIED**.
- Real inbox verify/reset until isolation + unused mailbox + cleanup approval.
- Production `PUBLIC_APP_URL` exact value vs FE origin — row present; reveal/`LIVE VERIFIED` pending operator Vercel verification (do not change env).
- Changing Production `PASSWORD_RESET_FROM_EMAIL` (historically duke-associated) — needs separate approval.
- Orphan Vercel project `frontend` CI noise — do not modify that project in-repo.
- True visual preview for legacy `.ppt` / `.doc` / `.xls` and OpenDocument `.odp` / `.ods` — no safe in-browser engine; Download Original only.
- Original Sapling Plagiarism hosted report/PDF — unsupported in current public API docs + live response; needs Sapling Support confirmation if any academic/enterprise enablement exists.

### NEXT
1. Approve (or reject) sending the drafted Sapling Support request asking whether any account/plan can enable a hosted Plagiarism report URL or PDF export comparable to AI Detector `create_report`.

### FUTURE
- Replace non-desired Resend From domain after a verified sender is ready.
- Confirm Preview `MONGO_URI` database name offline; optional Production `PUBLIC_API_URL`.
- Disconnect orphan `portfolio-dba5/frontend`; optional Preview CORS allowlist via exact `CLIENT_ORIGIN`.
- Durable Vercel uploads require R2 vars in `backend/.env.example` (names only).

### MANUAL GROUP TESTING
- Three-role Logout; academic assignment → submit → grade → publish → student view.
- Authorized email verify/reset smoke (never against Prod DB without cleanup SOP).
- Optional same-Wi-Fi: `npm run dev:lan` (see `frontend/.env.example`).
- FYP report, diagrams, screenshots, presentation, viva (outside automated sprint).
