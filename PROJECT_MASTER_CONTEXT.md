# PROJECT_MASTER_CONTEXT.md — 4uLife (canonical project reference)

> **PERMANENT FILE — DO NOT DELETE, RENAME, REPLACE OR RESET.**
>
> Read this file before changing anything. Update the relevant section when
> architecture, production configuration, security decisions, release procedure
> or production status changes. **Append to the change history — never rewrite
> the whole document.** This is the single source of truth for every future
> developer and coding agent.

**Last updated:** 2026-12-09 (2.5.1 Play-Protect-Clean APK Hotfix — versionCode 32, preserving all v2.5.0 AI upgrades & 117 AI tools)

---

## 1. Project identity

| Item | Value |
|---|---|
| Product name | **4uLife** — Study & Art Companion (formerly AL-HELM) |
| Development repository | `Mohamedtarek100/al-helm` (source of truth for all code) |
| Distribution repository | `Mohamedtarek100/al-helm-app` (public artifacts only — never source) |
| Main development branch | `master` |
| Android application ID | `com.alhelm.studyplanner` |
| Current version | **2.5.1** (versionCode **32**) — see §7 for the release state |
| Production Supabase project ref | `warepmhybetvjzgvpuqf` |
| Production Supabase URL | `https://warepmhybetvjzgvpuqf.supabase.co` |
| Firebase project | `ulife-e4b04` — **Android FCM only** (see §3.8) |
| Official website | https://mohamedtarek100.github.io/al-helm-app/ |
| Release notes | https://github.com/Mohamedtarek100/al-helm-app/releases |

### Technology stack

- **Frontend:** React 19 + TypeScript + Vite, `HashRouter` (required for GitHub Pages + Android WebView deep links), custom CSS design system.
- **Native shell:** Capacitor 7 (Android only today).
- **Primary backend:** Supabase (Postgres + Auth + Storage + Edge Functions).
- **Push (Android):** Firebase Cloud Messaging via `@capacitor/push-notifications`.
- **Push (web):** Web Push / VAPID through a service worker.
- **Local alarms:** `@capacitor/local-notifications` with bundled audio assets.
- **Testing:** Vitest (unit/integration), Playwright via the `browser-automation` skill (real browser QA).

---

## 2. Architecture

### 2.1 Frontend

```
src/
  app/            App shell, routing, LockGate (app-lock lifecycle)
  pages/          Route screens (Home, Tasks, Studio, Settings, Admin, …)
  components/     Shared UI, plus studio/ (StudioShell, brushes, layers)
  services/       All state, persistence, auth, push, alarms, domain logic
  services/persistence/   adapter.ts, coordinator.ts, supabase.ts
  styles/         index.css imports every stylesheet; studio.css is last
  i18n/           translations.ts (EN + AR) — parity is a tested gate
supabase/
  migrations/     Additive SQL, applied in order
  functions/      Deno Edge Functions (currently: admin)
```

The store (`src/services/store.ts`) is the only module that talks to persistence.
Components read through `useAppData()` / `useCollection()` / `useSettings()`.

### 2.2 Persistence and cloud synchronisation

Two layers, always written in this order:

1. **Local device copy** (`LocalStorageAdapter`, key prefix `alhelm.v1.`) — written **first**, so a failed cloud write never loses the customer's edit.
2. **Cloud copy** (`SupabaseAdapter`) — only when an authenticated session exists.

`PersistenceCoordinator` decides between local and cloud mode and owns
`authenticate()` / `persist()` / `migrateLocalToCloud()`.

**Write outcome vocabulary** (used by every form):

| Value | Meaning shown to the user |
|---|---|
| `cloud` | Saved to the account (server confirmed) |
| `local-only` | Saved on this device; account copy pending |
| error | Not saved anywhere — the form keeps the draft |

Never report `cloud` for a write the server did not confirm.

### 2.3 Authentication and guest mode

- **Supabase Auth** (email/password + Google OAuth via `services/nativeAuth.ts` on Android). PKCE redirect: `com.alhelm.studyplanner://auth-callback`.
- **Guest mode** (`services/guestMode.ts`) is an *unauthenticated local* session. Guest data lives only in local storage and **must never be uploaded into an authenticated account without the explicit migration flow** (`migrateLocalToCloud`).
- Signing in **ends the guest session**; announcements and other account-scoped server data are dropped on `authenticate()` and `logout()` so one account's inbox can never appear for another.

### 2.4 Supabase database and RLS

- 24 public tables, **RLS enabled on all 24** (verified live against production).
- Every customer-owned table is scoped to `auth.uid() = user_id` for SELECT, INSERT, UPDATE and DELETE.
- `tasks.due_time` etc. are `TIME WITHOUT TIME ZONE`; **optional times must be sent as `NULL`, never `''`** (this caused SQLSTATE 22007 — see §8, 1.5.9).
- Migrations are **additive only**. Never drop columns, truncate, or rewrite applied migrations.

### 2.5 Edge Functions

| Function | Responsibility | Notes |
|---|---|---|
| `admin` | Admin gate, metrics, user directory, announcements (send/history/recall/retry push), audit log, `feed`, `dismiss`, `read`, `heartbeat` | JWT verification ON; admin identity checked against `ADMIN_EMAILS` **server-side**. The user-facing inbox and dismissal calls also go through this function. |

### 2.6 Artwork storage

Drawings are vector JSON (`DrawingDocument`, model v4) stored as artwork
metadata; PNG renders go to the private `artworks` Supabase Storage bucket under
`<user-id>/<artwork-id>.<ext>`, plus an IndexedDB blob locally for offline
display. Storage policies are owner-scoped.

### 2.7 Android / Capacitor

`npx cap sync android` after every web build. `android/app/build.gradle` reads
signing material from `android/keystore.properties` (git-ignored).

### 2.8 Firebase FCM vs in-app notifications

**These are four separate systems — never conflate them in UI or reports:**

1. **In-app announcements** — rows fetched from the `admin` Edge Function `feed` action. Work regardless of push configuration.
2. **Android FCM** — remote push to the app. Requires `android/app/google-services.json` (present locally, git-ignored) **and** the `FCM_SERVICE_ACCOUNT_JSON` Edge Function secret. That secret is currently **absent**, so remote FCM is **not operational** and the app must say so.
3. **Web Push** — service worker + VAPID. Requires `VAPID_*` secrets; currently **absent**, so **not operational**.
4. **Local Android alarms** — `@capacitor/local-notifications`, scheduled on device with bundled WAV tones. Independent of any server.

### 2.9 Application lock and recovery

See §4 — this is a security boundary and has its own section.

---

## 3. Critical engineering decisions (do not reverse)

1. **Supabase is the primary database and auth provider.** Do not replace it with Firestore or any other store.
2. **Firebase is used only for Android push.** No application data in Firestore.
3. **RLS stays enabled.** Never disable it, and never widen a policy to make a test pass.
4. **Every user-owned record is scoped to the authenticated user.** Server-side checks are authoritative; never trust a client-supplied email or user id.
5. **Cloud success is never reported before server confirmation.**
6. **Guest data never leaks into an authenticated account.** Migration is explicit and user-confirmed.
7. **A failed cloud write keeps recoverable local data**, and the device copy is written before the cloud copy.
8. **Migrations are additive and preserve existing records.**
9. **The permanent Android signing key is the release identity.** Never generate a replacement key; see `docs/ANDROID_SIGNING_AND_RELEASE.md`.
10. **The app lock can be removed only by verified ownership.** No backdoor, master PIN, universal recovery code, or "support override" — ever.
11. **When locked, protected screens are not rendered at all** (not merely covered).
12. **Optional `TIME` columns are sent as `NULL`, never `''`.**

---

## 4. Security architecture — application lock (P0, fixed 1.5.9 → next release)

The lock is **device-local**, independent of the account password. Three distinct
concepts that must stay separate:

| Concept | What it protects | How it is proven |
|---|---|---|
| Supabase account password | The customer's cloud account | Supabase Auth |
| App lock PIN | This installation | Local PBKDF2 hash (150 000 iterations, per-device salt) |
| Guest recovery key | A guest's local data on this device | One-time 20-char key, only its hash stored |

### 4.0 Status: CLOSED in 1.5.10

Both vulnerabilities below are fixed and verified. The browser security suite
(`shots/security2.mjs`) confirms, on the built application: lock on start,
Forgot-PIN does not unlock, no email-as-proof field, forged key rejected,
direct route to `#/tasks` stays locked with no Tasks DOM, storage tampering does
not unlock, force-close/reopen stays locked, and the correct PIN still unlocks.

### 4.1 Confirmed vulnerabilities (both fixed)

**A. One-click lock removal.** `AppLockScreen.forgetPin()` called
`clearLockRecord()` and `onForgotPin()` on a single button press. Nothing proved
ownership, so anyone holding a locked device could read a guest's tasks,
subjects and drawings (all in `localStorage`) without knowing the PIN.

**B. Lock not applied to a running app.** `LockGate` snapshotted the lock at
mount, so a PIN enabled in Settings was invisible until the next reload, and a
hash navigation to a protected route rendered the app unlocked. Verified in the
running app before the fix: reload → locked; hash navigation with the same record
→ fully interactive Tasks page.

### 4.2 Current contract

- The lock is removed only via a **recovery ceremony** producing a **single-use,
  10-minute, record-bound token** spent by `resetLockAfterOwnershipProof()`.
- **Account path:** re-authenticate with the account password through Supabase;
  the returned session's user id must match the account that owns the device.
  Typing an email address is never proof.
- **Guest path:** the one-time recovery key issued when the lock is created.
- Rate limiting: escalating delay after repeated failures, capped (never a
  permanent lockout — that would be a self-inflicted denial of service).
- Recovery **never deletes customer data**.
- The lock gate sits **above the router**, so no route, deep link or back
  navigation can render a protected screen while locked.

### 4.3 Known limitations

- The PIN hash lives in `localStorage`, because no secure-storage plugin is
  installed. A local convenience lock is therefore **not** protection against an
  attacker with the unlocked device and developer tooling. Biometric unlock is
  delegated to the OS and protected by Android Keystore.
- App lock does **not** encrypt local data at rest.

---

## 5. Current production status

### 5.1 Confirmed working (with evidence)

- Task create / edit / complete / delete persisted locally and in Supabase.
- `due_time` serialisation fix verified against production Postgres.
- Announcement inbox, unread badge, read state, dismissal (account-scoped, idempotent).
- Admin Edge Function v8 deployed and byte-identical to the merged source; JWT verification on; unauthenticated call → 401, anon-key call → 403.
- RLS on all 24 public tables.
- Dream Studio: viewport-locked workspace, working brush engine, layers, undo/redo, autosave.

### 5.2 Implemented but NOT verified on a physical device

- Audible alarm output on real Android hardware.
- Alarm behaviour across reboot.
- Cold-restart persistence on a real phone.
- Android deep links into the app while locked.

### 5.3 Disabled / not configured

- **Remote FCM** — `FCM_SERVICE_ACCOUNT_JSON` secret absent.
- **Web Push** — `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` configured on Supabase `warepmhybetvjzgvpuqf` (2026-12-05) and `VITE_VAPID_PUBLIC_KEY` added locally for production web builds.
- The client-side Firebase configuration exists; server-side FCM sending remains absent until `FCM_SERVICE_ACCOUNT_JSON` is configured.

### 5.4 Outstanding production risks

- 7-day bound on recovering device-only records (§6) — being replaced by a durable queue.
- No automated off-device database backups configured (see `docs/PRODUCTION_OPERATIONS.md`).
- No privacy policy / terms published (owner action).

---

## 6. Pending synchronisation (current implementation and its weakness)

Local edits whose cloud write failed are retained and merged back on restore by
`mergePendingIntoRemote()`, which:
- keeps device-only records,
- prefers the **server** value for ids present on both sides,
- never duplicates an id,
- is bounded to records updated within **7 days**.

**That 7-day bound is a known weakness** for a customer who is offline longer;
it must be replaced by a durable pending queue rather than extended.

---

## 7. Release history

### 1.5.7 — versionCode 13
Baseline established by the previous agent. Known defects: silent alarms, unreliable task saving, admin overlay dimming, studio layout.

### 1.5.8 — versionCode 14
- Bundled synthesised alarm tones on versioned channels (`4ulife-reminders-*-v2`).
- Device-write failures no longer reported as "saved on this device".
- Deleted announcements no longer resurrect; cross-account leak fixed.
- Admin dialog stacking fixed.
- Dream Studio rebuilt: viewport-locked shell, brush engine, layers, model v4.
- Release: https://github.com/Mohamedtarek100/al-helm-app/releases/tag/v1.5.8

### 1.5.9 — versionCode 15
- **Task persistence root cause fixed:** empty optional `due_time` was sent as
  `''`, rejected by Postgres with SQLSTATE 22007, which failed the entire
  snapshot write.
- Locally saved but server-rejected records preserved across a cold start.
- 15 regression tests; both fixes proven load-bearing by reverting them.
- Release: https://github.com/Mohamedtarek100/al-helm-app/releases/tag/v1.5.9

*(Each release above used the same permanent signing certificate.)*

---

## 8. Where everything else is documented

| Topic | File |
|---|---|
| Signing identity, keystore, release procedure | `docs/ANDROID_SIGNING_AND_RELEASE.md` |
| Deploy, migrations, functions, secrets, backups | `docs/PRODUCTION_OPERATIONS.md` |
| Customer launch gates and owner actions | `docs/CUSTOMER_LAUNCH_CHECKLIST.md` |
| Architecture detail | `docs/ARCHITECTURE.md` |
| Agent rules | `AGENTS.md` |
| Release notes | `CHANGELOG.md` |

---

## 9. Change history (append-only)

- **2026-11-02** — Document created. Recorded 1.5.7–1.5.9 history, architecture,
  production status, and the two confirmed app-lock vulnerabilities with their
  security contract.
### 7.1 1.5.10 — versionCode 16 (security + synchronisation)

- **App-lock bypass closed.** "Forgot PIN" previously cleared the lock on one
  confirmation press; removal now requires a verified ceremony token.
- **Lock gate moved above the router**, and protected screens are not rendered
  while locked. Lock state is observed continuously (a PIN set in Settings was
  invisible to the gate until reload).
- **Durable pending queue** replaces the 7-day heuristic; deletions are stored
  as tombstones so they cannot be resurrected.

- **2026-11-02** — 1.5.10. App-lock bypass CLOSED (verified in a real browser:
  8/8 attack checks blocked). Lock gate moved above the router; protected screens
  are no longer rendered while locked; lock state observed continuously via an
  in-document event (a PIN enabled in Settings was previously invisible until
  reload). Durable pending queue (`pendingQueue.ts`) replaces the 7-day
  heuristic: intent is recorded per account on every failed cloud write and on
  every signed-in local-mode write, cleared only after server confirmation.
  Integration tests (`pendingSync.integration.test.ts`) prove the store feeds
  it. Docs: AGENTS.md, docs/ARCHITECTURE.md, docs/PRODUCTION_OPERATIONS.md,
  docs/ANDROID_SIGNING_AND_RELEASE.md, docs/CUSTOMER_LAUNCH_CHECKLIST.md,
  CHANGELOG.md.

### 7.2 1.6.0 — versionCode 17 (CS & Tech Pro theme, AI Agent, Tools Hub, alarms/admin fixes)

- **Workspace themes:** Added switchable `CS & Tech Pro` workspace theme (`workspaceTheme: 'cs'`) alongside classic `Dream & Fine Arts` (`'dream'`, default for existing users), both supporting Light/Dark/System modes.
- **Full-access AI Agent:** Device-local Gemini / OpenAI / Custom API key support + offline Arabic/English command engine executing real actions across the entire app with confirmation gates on sensitive operations.
- **Alarms & Notifications:** Fixed custom alarm hydration wipe and UI invisibility, added `ic_stat_4ulife.xml` Android notification icon, daily repeating native alarms, startup alarm sync, active-tab Web Alarm Runner, Notification Center filters, foreground FCM refresh, and configured production Web Push (`VAPID_*`).
- **Studio, Focus & Tools Hub:** Fixed Studio brush size slider, brush preset selection, and color-tool hijack; added multi-shapes (rect/ellipse/triangle/line/arrow + filled), in-app text modal, eyedropper, mirror symmetry, selection duplicate/delete, 3 new brushes, dots/blueprint papers, persistent Focus timer with chime & ambient sounds, and `/tools` Tools Hub.
- **Admin Control Center:** Fixed user pagination, `24h` recency bucket, and language sync; added direct single-user notifications, owner self-test, broadcast templates, and live release status.

- **2026-12-05** — 1.6.0 (versionCode 17). Verified via 962 unit/integration tests, TypeScript (app + edge), oxlint, i18n parity (344 keys), migration check, secret scan (0 findings), production build, and live browser QA (desktop 1440×900 + mobile 412×915). Web Push VAPID secrets configured on production Supabase and `admin` Edge Function redeployed.

### 7.3 1.7.0 — versionCode 18 (Executive CS Pro analytics, upgraded AI Agent, Command Palette, 9-tool Pro Hub)

- **CS & Tech Pro elevation + 5 accent presets:** Added customizable `csAccent` presets (`blue`, `emerald`, `cyan`, `violet`, `amber`), glassmorphic topbar & executive telemetry cards, and global `Ctrl+K` / `⌘K` Command Palette (`CommandPalette.tsx`) with inline math (`=expr`) and direct AI dispatch.
- **Real-data BI & SVG analytics engine (`analytics.ts` + `AnalyticsCharts.tsx`):** Zero-fabrication Executive Execution Score (0–100) ring, KPI telemetry cards with 7d trend deltas & sparklines, 14-day dual-metric Focus+Tasks chart, 12-week (84-day) interactive GitHub-style activity heatmap, Open Tasks Priority donut, 24h Peak Productivity chart, Upcoming Deadlines radar, and bilingual Smart Insights across CS Home & `/progress`.
- **Upgraded AI Agent (`aiNlu.ts`, `aiKnowledge.ts`, `aiTools.ts`, `aiAgent.ts`, `AiAgentDrawer.tsx`):** Added Arabic normalization + natural date/time parsing + compound multi-command splitting, bilingual CS/Engineering/Study Knowledge Base, 8 new autonomous tools (`analyze_productivity`, `plan_my_day`, `reschedule_overdue_tasks`, `batch_create_tasks`, `create_flashcard`, `add_expense`, `set_budget`, `lookup_cs_knowledge`), 10-step LLM tool loop, persistent chat history (`alhelm.device.aiHistory.v1`), and Web Speech API voice input.
- **Expanded 9-tool Pro Hub (`/tools` + `devUtils.ts` + `csReferenceData.ts`):** Added Dev Utilities Toolkit (JSON, Base64/URL, JWT payload inspector, Regex tester, UUID/Password generator), SM-2 Spaced-Repetition Flashcards, Personal Budget & Expense Tracker with donut chart, searchable CS Cheat Sheet, plus bitwise/ASCII inspector, note pinning/editing, 30-day habit %, and Target GPA Simulator.

- **2026-12-05** — 1.7.0 (versionCode 18). Verified via 971 unit/integration tests (68 files), TypeScript (app + edge), oxlint (0 errors), i18n parity (402 keys), migration check (15 migrations), secret scan (0 findings), production build, and live browser QA.

### 7.4 1.8.0 — versionCode 19 (Full-access multi-model AI, Courses Hub, Automations, Custom Ringtones, Permissions Center & 12-tool Hub)

- **Full-access Multi-Model AI Agent (`aiConfig.ts`, `aiTools.ts`, `aiAgent.ts`, `AiAgentDrawer.tsx`):** Expanded to **43 full-app tools** covering every entity; added 7 provider presets (`local`, `gemini`, `groq`, `openrouter`, `openai`, `ollama`, `custom`), 4 Agent Personas, 12-step tool loops, conversational referent memory in offline mode, and Text-to-Speech voice replies.
- **Permissions, Custom Ringtones & Ringing Alarm Modal (`permissions.ts`, `customTones.ts`, `PermissionPromptBanner.tsx`, `AlarmRingingModal.tsx`, `ReminderSettings.tsx`):** Unified Android + Web Permissions Center (Notifications, Exact Alarms, Microphone + `RECORD_AUDIO` in `AndroidManifest.xml`), IndexedDB custom audio ringtone uploader (`custom:<id>`), and interactive looping Ringing Alarm screen with 5m/10m Snooze & Stop.
- **Courses Hub (`/courses`) & Automations Engine (`/automations`):** Full syllabus/lesson tracking with progress bars and 1-click Focus/Task triggers; multi-step recurring workflows (`daily`, `weekly`, `interval`, `on_focus_complete`, `on_task_complete`, `on_app_open`, `manual`) with idempotent slot deduping and 4 templates.
- **12-Tool Pro Hub & 40Hz Gamma Focus:** Added Coding Drills / LeetCode Tracker, Markdown Live Editor & `.md` export, Cron Builder + WCAG Contrast Lab + CS Data-Size Unit Converter, and offline 40Hz Gamma Focus ambient generator.

- **2026-12-06** — 1.8.0 (versionCode 19). Verified via full Vitest suite, TypeScript (app + edge), oxlint, i18n parity, migration check, secret scan, production build, and live Desktop + Mobile browser QA.

### 7.5 1.8.1 — versionCode 20 (Real Zero-Key AI Engines: Pollinations Default + Puter.js + MLC WebLLM WebGPU)

- **Default zero-key Real GPT (`pollinations/pollinations`):** Enabled as the default browser AI provider with native 43-tool function calling, single-round anonymous optimization, and automatic local fallback when rate-limited or offline.
- **Puter.js (`HeyPuter/puter`) & WebLLM (`mlc-ai/web-llm`):** On-demand dynamically loaded SDKs (`puterEngine.ts`, `webLlmEngine.ts`) offering zero-key GPT-4o/Claude/Gemini/DeepSeek AND 100% offline WebGPU Qwen2.5/Llama 3.2 inference with live progress bar and a 1-click engine switcher bar inside `AiAgentDrawer`.

- **2026-12-06** — 1.8.1 (versionCode 20). Verified via Vitest, TypeScript, i18n parity, oxlint, secret scan, production build, and live browser real-GPT verification.

### 7.6 1.9.0 — versionCode 21 (Multimodal Super-Agent, Real PDF Generator, Coding Studio, Live App Patcher & GitHub Source Code Bridge)

- **Real Arabic/English PDF 1.4 & File Generator (`pdfGenerator.ts`):** High-DPI canvas-to-PDF `/DCTDecode` engine preserving native OS Arabic RTL shaping, code blocks, headings, and pagination across Desktop & Android WebView, with interactive Download, Native Share, and Vector Print artifact cards in AI chat.
- **Multimodal Image, PDF & Code Uploads (`aiAttachments.ts` + `AiAgentDrawer.tsx`):** Mobile camera/gallery, file picker, drag-and-drop, and clipboard paste; auto-compressed images routed automatically through Vision (`Puter GPT-4o Vision` / `Gemini` / `OpenAI`); PDF text extraction (`pdfjs-dist` CDN + offline parser) and code/text file ingestion.
- **High-Capability Coding & 54 Tools (`AiChatMarkdown.tsx`, `aiTools.ts`, `aiAgent.ts`):** Added `coder` Principal Engineer persona, Markdown code blocks with Copy/Save/Live Sandbox Run (`<iframe sandbox="allow-scripts">`), and 11 new engineering tools (54 total).
- **Two-Tier App & Code Self-Modification (`appLivePatch.ts`, `githubCodeBridge.ts`, `CustomWidgetsHost.tsx`, `DeveloperPatchCard.tsx`):** Instant persistent live CSS patching & sandboxed Dashboard custom widgets with `?safemode=1` recovery + real GitHub public source read & confirmation-gated branch commit bridge for `Mohamedtarek100/al-helm`.

- **2026-12-06** — 1.9.0 (versionCode 21). Verified via Vitest, TypeScript (app + edge), i18n parity, oxlint, secret scan, migration check, production build, and live Desktop + Mobile browser E2E verification.

### 7.7 2.0.0 — versionCode 22 (Trainable Personal AI Brain RAG, Wllama CPU Neural LLM, Cloud AI Edge Gateway & Hardened Puter/Pollinations)

- **Trainable Personal AI Brain & RAG (`aiMemory.ts`, `AiTrainingPanel.tsx`, 58 tools):** Persistent local knowledge base (`alhelm.v1.aiBrain.v1`) storing user facts, Q&A pairs + inline `Teach better answer` corrections, custom trigger skills (`لما أقولك X اعمل Y`), and chunked PDF/lecture/code docs retrieved via Arabic-normalized BM25 + character-trigram scoring across all AI engines.
- **Universal CPU/WASM Local Neural LLM (`wllamaEngine.ts`):** Dynamically loads `@wllama/wllama@2.3.5` (`single-thread/wllama.wasm`) to run cached HuggingFace GGUF models (`Qwen2.5-0.5B`, `Qwen2.5-1.5B`, `SmolLM2-360M`) offline on mobile & desktop CPUs with zero WebGPU and zero rate limits.
- **Production Cloud AI Edge Gateway (`supabase/functions/ai-chat/index.ts`) + Free No-Card Providers (`cerebras`, `github`, `groq`, `gemini`):** Multi-provider failover Edge Function deployed to production `warepmhybetvjzgvpuqf`, plus hardened `puterEngine.ts` (explicit auth check + 18s timeout — zero silent hangs) and Pollinations cooldown guard.

- **2026-12-06** — 2.0.0 (versionCode 22). Verified via full Vitest suite, TypeScript (app + edge), i18n parity, oxlint, secret scan, migration check, live Edge Function check, production build, and live Desktop + Mobile browser E2E verification.

### 7.8 2.0.1 — versionCode 23 (Live Gemini 3.8 Flash Cloud AI Default)

- **Server-side Gemini 3.8 Flash Gateway (`supabase/functions/ai-chat`):** Configured production `GEMINI_API_KEY` secret on Supabase (`warepmhybetvjzgvpuqf`), upgraded `ai-chat` to full native Gemini function calling (`function_declarations` + `functionCall` / `functionResponse`), multimodal image `inline_data`, and automatic failover (`gemini-3.8-flash` → `gemini-3.5-flash` → `gemini-3.5-flash-lite`).
- **Default Cloud AI (`aiConfig.ts`, `AiAgentDrawer.tsx`):** Switched default browser/APK provider to `cloud` (`⚡ Gemini Cloud`) with one-time auto-upgrade for existing keyless Pollinations/Puter users and updated Gemini presets to `gemini-3.8-flash`.

- **2026-12-06** — 2.0.1 (versionCode 23). Verified via full Vitest suite, TypeScript (app + edge), i18n parity, oxlint, secret scan, migration check, live Gemini 3.8 back-to-back browser E2E verification (native tool calling, coding, PDF generation).

### 7.9 2.1.0 — versionCode 24 (ChatGPT/Gemini AI Studio, 10-Model Failover, In-App PDF Viewer, Theme Isolation & Native Android DeviceBridge)

- **10-Model Dual-Provider Cloud Gateway (`supabase/functions/ai-chat/index.ts`):** Configured both `GEMINI_API_KEY` and `GROQ_API_KEY` server-side secrets on `warepmhybetvjzgvpuqf`; promoted `gemini-4-hydrogen` to #1 with automatic 10-model failover (`gemini-4-hydrogen` → `3.8-flash` → `3.7-flash` → `3.6-flash` → `3.5-flash` → `3.5-flash-lite` → `3.1-flash-lite` → Groq `openai/gpt-oss-120b` → `qwen/qwen3.8-27b` → `openai/gpt-oss-20b`), `preferredModel` selection, `thoughtSignature` sanitization, `<think>` stripping, and Groq 8K TPM compact retry.
- **ChatGPT/Gemini AI Studio (`AiAgentDrawer.tsx`, `aiConversations.ts`, `AiChatMarkdown.tsx`):** Multi-conversation history sidebar (New, Search, Pin, Rename, Delete, legacy migration), expandable Full-Screen Studio mode, live Model Switcher dropdown, per-message model badges + Copy/PDF/Regenerate/Listen/Teach toolbar, Prompt Library, and Markdown tables/blockquotes.
- **In-App PDF & Document Reader (`PdfViewerModal.tsx`, `pdfGenerator.ts`):** Renders multi-page A4 PDFs (including Markdown tables, callouts, numbered lists) natively inside the app with zoom + Visual Pages / Selectable Text toggle + Android native `FileProvider` sharing/opening.
- **Strict Theme Isolation & Connected CS Pro (`AppShell.tsx`, `HomePage.tsx`, `ToolsPage.tsx`, `SettingsPage.tsx`, `ProgressPage.tsx`, `MobileHubPanel.tsx`):** Removed CS/Developer tools, `DeveloperPatchCard`, Courses/Automations hero buttons, and `Ctrl K` from the Dream (Girls) theme; upgraded CS Pro with a Connected Command Dock, 1-click automation runner, Progress PDF export, and Mobile Hub tab.
- **Native Android Mobile Bridge (`DeviceBridgePlugin.java`, `MainActivity.java`, `AndroidManifest.xml`, `deviceBridge.ts`, 70 AI Tools):** Added native Android Capacitor plugin for Contacts search (`READ_CONTACTS`), Phone dialing/calling (`CALL_PHONE`), SMS, WhatsApp, Email/Gmail launch & compose, native Clock alarms, app launching, real `StatFs`/Battery telemetry, safe own-app cache clearing, system storage settings, and native PDF FileProvider viewer.

- **2026-12-06** — 2.1.0 (versionCode 24). Verified via full Vitest suite, TypeScript (app + edge), i18n parity, oxlint, secret scan, migration check, live Desktop + Mobile browser QA across both Dream & CS Pro themes, and signed Android Release APK compilation.

### 7.10 2.1.1 — OTA & 14-Model Cloud AI Expansion (Gemma 4 31B/26B 28.8K RPD + Gemini 3 Flash + 3.1 Lite + ALLaM 2)

- **14-Model Failover & Thought Filtering (`supabase/functions/ai-chat`):** Added `gemma-4-26b-a4b-it` (14,400 RPD), `gemma-4-31b-it` (14,400 RPD), `gemini-3-flash-preview` (20 RPD), and `allam-2-7b` (Groq Arabic) alongside all 10 existing models (**33,000+ combined free RPD**), filtering `!p.thought` reasoning parts so Gemma 4 outputs clean answers + 15K TPM compact retry.
- **Model Switcher OTA (`aiConfig.ts`, `AiAgentDrawer.tsx`):** Added direct selection for Gemma 4 26B/31B, Gemini 3.1 Flash Lite, Gemini 3 Flash, and ALLaM 2 via instant Web + Capacitor OTA (`2.1.1`).

### 7.11 2.2.0 — versionCode 26 (Omniscient Dual-Theme AI Studio, 88 Tools, Live Web Search, Real Python Execution, Libraries Vault & Real Android Hardware Controls)

- **Cloud Web Search, URL Reading & Python Runtime (`supabase/functions/ai-chat/index.ts`, `aiCloudActions.ts`):** Added `action: 'web_search' | 'read_url' | 'run_python'` endpoints using multi-engine live search (`Wikipedia EN/AR`, `Stack Overflow`, `GitHub`, `Hacker News`, `DuckDuckGo`) + Gemini `url_context` & `code_execution` (real Python runtime on Free Tier `gemini-3.5-flash-lite` / `3.1-flash-lite`), plus session PDF artifacts & persistent saved links vault.
- **88 Full-App Omniscient AI Tools & Live Activity Bus (`aiTools.ts`, `aiProgress.ts`, `aiAgent.ts`):** Expanded from 72 to 88 tools (`web_search`, `read_url`, `run_code`, `get_full_snapshot`, `search_app`, `generate_report`, plus 10 real native hardware/OS tools), live route awareness (`setAgentUiContext`), real-time step-by-step tool progress events, and interactive ```` ```chart ```` SVG chart support.
- **Flagship Dual-Theme AI Studio & Crisp SVG Icon System (`icons.tsx`, `AiAgentDrawer.tsx`, `AiChatMarkdown.tsx`, `PdfViewerModal.tsx`, `MobileHubPanel.tsx`, `AppShell.tsx`, `HomePage.tsx`, `ProgressPage.tsx`, `ToolsPage.tsx`):** Replaced emoji chrome with 25 custom SVG icons, built a ChatGPT/Claude/Gemini-grade dual-theme AI Studio (Dream + CS Pro) with Live Activity Timeline, clickable Sources Cards & links, `Run Python` terminal output card, 3-tab Studio Library (`Prompts`, `PDFs`, `Links`), and enabled AI Studio + Mobile Hub cleanly in both themes while keeping CS-only dev tools isolated to CS Pro.
- **Upgraded Native Android Hardware Bridge (`DeviceBridgePlugin.java`, `AndroidManifest.xml`, `deviceBridge.ts`):** Added `toggleFlashlight`, `setVolume`, `vibrateDevice`, `setNativeTimer`, `addCalendarEvent`, `listInstalledApps`, `launchApp`, `openUrl`, `shareText`, `copyToClipboard`, `FLASHLIGHT` permission, and Android 11+ `<queries>` launcher visibility.
- **2026-12-06** — 2.2.0 (versionCode 26). Verified via full Vitest suite, TypeScript (app + edge), i18n parity, oxlint, secret scan, migration check, live Edge Function deployment, live Desktop + Mobile browser QA across both themes, and signed Android Release APK compilation.

### 7.12 2.3.0 — versionCode 27 (Real Native Ringing Android Alarms, True Offline-First Auto-Sync, Dual-Theme Smart AI Whiteboard & CS Pro My Company Hub)

- **Native Android Ringing Alarm Engine (`AlarmStorage.java`, `AlarmRingService.java`, `AlarmRingActivity.java`, `AlarmRingReceiver.java`, `AlarmBootReceiver.java`, `AlarmBridgePlugin.java`, `alarmBridge.ts`, `reminders.ts`, `ReminderSettings.tsx`):** Schedules exact alarms via `AlarmManager.setAlarmClock`, plays looping bundled WAV / system alarm audio on `AudioAttributes.USAGE_ALARM` in a `mediaPlayback` foreground service with continuous alarm vibration, wakes lockscreen via `AlarmRingActivity` (`setShowWhenLocked` + `setTurnScreenOn` + `setFullScreenIntent`), restores alarms across reboots, triggers foreground `AlarmRingingModal`, and redesigns `ReminderSettings.tsx` into a modern clock-card UI with live countdowns & Test Ring Now / Ring in 5s.
- **True Offline-First Startup & Automatic Reconnect Sync (`public/sw.js`, `store.ts`, `syncStatus.ts`, `SyncIndicator.tsx`, `AppShell.tsx`):** Bounded 3.5s network timeout + immutable Vite asset caching in `sw.js`; instant offline startup via cached local session (`lastCloudUserId`) + 1ms offline fast-path writes that record durable `pendingQueue` & `offlineSettingsDirty` intents; automatic `flushPendingCloudSync()` on `'online'`, `'focus'`, `'visibilitychange'`, and 25s backoff poll with live pending counts and synced toast.
- **Dual-Theme Smart Whiteboard (`/whiteboard` — `whiteboardAi.ts`, `SmartWhiteboard.tsx`, `WhiteboardPage.tsx`):** Massive responsive & fullscreen whiteboard available in BOTH Dream and CS Pro themes with Pen, Marker, Highlighter, Eraser, Arrows, Shapes, Text Boxes, Draggable Sticky Notes, 6 Paper styles, Multi-Board persistence, PNG/PDF export, and **Smart AI Writing Mode** (Gemini Vision handwriting transcription, clean formatted board card replacement, and 1-click Task & Quick Note extraction + offline fallback).
- **CS Pro My Company Hub (`/company` — `CompanyPage.tsx`, `companyAnalytics.ts`, `types/index.ts`, `domain.ts`, `aiTools.ts`, 94 Total Tools):** Strictly scoped to `workspaceTheme === 'cs'` (`csOnly: true`); persists in `settings.companyHub` (local + Supabase JSONB) with Company Profile, Executive KPIs & 6-Month SVG Revenue/Expense chart, OKRs (1-click Push to Tasks), Projects/Clients Pipeline (1-click Call/WhatsApp/Email), Financial Ledger & Runway, Team & Decisions Log, Executive PDF Report, and 6 new Company AI tools (`get_company_overview`, `update_company_profile`, `add_company_okr`, `update_company_okr_progress`, `add_company_project`, `add_company_transaction`).
- **2026-12-06** — 2.3.0 (versionCode 27). Verified via full Vitest suite, TypeScript (app + edge), i18n parity, oxlint, secret scan, migration check, live Desktop + Mobile browser QA across both Dream & CS Pro themes, and signed Android Release APK compilation.

### 7.13 2.3.1 — versionCode 28 (Biometric Exit Prompt & App Lock Lifecycle Fix)

- **Biometric Exit & Re-Prompt Loop Fix (`biometric.ts`, `AppLockScreen.tsx`, `LockGate.tsx`, `appLockLifecycle.test.ts`):** Added `document.visibilityState === 'visible'` hard guard + single-flight mutex + `isBiometricPromptActive()` settle window in `biometric.ts`; gated `AppLockScreen` auto-biometric prompting to fire at most once per visible foreground resume (never while exiting/hidden, never looping after cancel); fixed `LockGate.tsx` to honor configured `idleMinutes` on background transitions and ignore OS biometric dialog focus flickers.
- **2026-12-07** — 2.3.1 (versionCode 28). Verified via full Vitest suite, TypeScript, i18n, oxlint, secret scan, production build, instant OTA `2.3.1`, and signed Release APK `versionCode 28`.

## 7.14 — v2.4.0 (versionCode 29): Unrestricted Bulk AI Control, Multi-Minute Deep Research, AI Image Generation & Editing Studio, and Mobile-First Infinite Smart Whiteboard
- **2026-12-07** — 2.4.0 (versionCode 29). Unrestricted in-app AI mode (`unrestrictedMode: true` default + 1-tap header toggle + 1-tap `undoAiAction`), atomic bulk tools (`bulk_delete_tasks`, `bulk_complete_tasks`, `bulk_update_tasks`, `bulk_delete_items` = 102 tools), multi-engine Image Generation & Editing (`generate_image`, `edit_image`, `imageEditor.ts`, `ImageEditModal.tsx`, `ai-chat` Edge Function Nano Banana + Vision/Flux), genuine multi-wave multi-minute Deep Research (`deepResearch.ts` + Google Search Grounding + arXiv + live elapsed console), and rebuilt mobile-first infinite zoomable/pannable `createPortal` fullscreen Smart Whiteboard with 6 Gemini 4 Vision AI modes (`SmartWhiteboard.tsx`, `whiteboardAi.ts`).

## 7.15 — v2.4.1 (versionCode 30): Smart Whiteboard Add-Task Fix & Edge-to-Edge Mobile HUD
- **2026-12-07** — 2.4.1 (versionCode 30). Fixed adding tasks from Smart Whiteboard (dedicated `+ Task` HUD modal, touch-safe sticky/text `+ Task` buttons immune to drag capture, normalized priorities/dates + error handling + guaranteed AI fallback tasks), viewport-locked `/whiteboard` above mobile bottom nav in `app-shell.css`, hid duplicate AI FAB on `/whiteboard`, replaced topbar with floating glass HUD + non-clipped bottom dock with Ink/Color/Size popover, and added `SmartWhiteboard.test.tsx`.

## 7.16 — v2.5.0 (versionCode 31): Authentic ChatGPT Mobile UI, Context-Aware Deep Research, Auto-Learn Brain, AI App Code Control & Visual Diff Studio, Connected Accounts Hub & Official Android Notification Bridge (119 AI Tools)
- **2026-12-09** — 2.5.0 (versionCode 31). Upgraded Deep Research (`supabase/functions/ai-chat`, `deepResearch.ts`, `aiAgent.ts`) to read full recent conversation history + learned profile + app state (`conversationContext`), route search engines by domain (Google Grounding + Wikipedia + DuckDuckGo for general/business/Arabic queries; SO/GitHub/HN/arXiv only for technical/academic topics), and present sleek collapsible report headers. Redesigned `AiAgentDrawer.tsx` & `workspace-cs.css` into an authentic full-bleed ChatGPT Mobile layout (minimal 3-part header, clean welcome pills, borderless assistant prose, icon-only message actions, floating bottom capsule with circular `+` action sheet, fixed duplicate follow-ups). Added continuous `autoLearnEnabled` memory extraction (`aiMemory.ts` + Edge `extract_memories` + inline Manage/Forget pill), targeted GitHub diff patching + PR creation + `CodeControlModal.tsx` (visual red/green Diff approval card), and real **Connected Accounts Hub** (`connectedApps.ts`, `ConnectedAppsModal.tsx`) + official Android `NotificationBridgeService.java` (`NotificationListenerService` + `RemoteInput` direct reply for WhatsApp/Messenger/Gmail/Outlook) + media controls in `DeviceBridgePlugin.java` (119 total AI tools, 1,022 tests green).

## 7.17 — v2.5.1 (versionCode 32): Google Play Protect Sideload Compatibility Fix
- **2026-12-09** — 2.5.1 (versionCode 32). Removed `NotificationBridgeService.java` (`BIND_NOTIFICATION_LISTENER_SERVICE`) and extra social `<queries>` entries that trigger Google Play Protect Enhanced Fraud Protection (`App blocked to protect your device`) on sideloaded APKs outside Play Store. Restored the clean `v2.4.1` manifest permission footprint while retaining 100% of `v2.5.0` features (ChatGPT Mobile UI, Context-Aware Deep Research, Auto-Learn Brain, Visual Diff Code Studio, and official REST APIs for Gmail, Outlook, WhatsApp Cloud & Facebook + App Links + Media Controls — 117 AI tools).
