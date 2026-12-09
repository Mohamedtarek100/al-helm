# Changelog

All notable customer-facing changes. Newest first.
Release artifacts live in `Mohamedtarek100/al-helm-app`.

---

## 2.5.1 — versionCode 32

### Google Play Protect Installation Compatibility Fix
- **Removed `NotificationListenerService` (`BIND_NOTIFICATION_LISTENER_SERVICE`) & Extra Social `<queries>` (`AndroidManifest.xml`, `DeviceBridgePlugin.java`, `ConnectedAppsModal.tsx`, `aiTools.ts`):** Google Play Protect's Enhanced Fraud Protection automatically blocks sideloaded APKs that declare `BIND_NOTIFICATION_LISTENER_SERVICE`. Removed `NotificationBridgeService.java` and restored the exact Play-Protect-clean manifest footprint from `v2.4.1`, while preserving **100% of all `v2.5.0` upgrades** (ChatGPT Mobile UI, Context-Aware Deep Research, Auto-Learn Brain, Visual Diff Code Control Studio, and real REST APIs for Gmail, Outlook, WhatsApp Cloud & Facebook + Android Media Controls and App Links).

---

## 2.5.0 — versionCode 31

### Authentic ChatGPT Mobile UI, Context-Aware Deep Research, Continuous Auto-Learning Brain, AI App Code Control Studio & Real Gmail/Outlook/WhatsApp/Facebook + Android Notification Bridge
- **True Context-Aware Deep Research (`supabase/functions/ai-chat`, `deepResearch.ts`, `aiAgent.ts`):** Deep Research now reads the full recent conversation history + your learned personal profile + active app state so follow-up references ("الموضوع ده", "مشروعي", "اللي اتكلمنا فيه") resolve cleanly before planning searches. Upgraded search engine routing so non-tech/Arabic/business topics lead with Google Search Grounding + Wikipedia + DuckDuckGo instead of polluting results with unrelated GitHub/Stack Overflow links. Replaced raw telemetry footers with a sleek collapsible ChatGPT-style `"بحث عميق · N مصدر · mm:ss ▾"` header pill and publication-grade editorial reports.
- **Authentic ChatGPT Mobile Chat UI (`AiAgentDrawer.tsx`, `workspace-cs.css`):** Redesigned into a full-bleed edge-to-edge ChatGPT mobile interface: minimal 3-part header (`☰` slide-over menu · clean `4uLife AI ▾` model selector · `✎` new chat & `×` close), clean centered welcome screen with compact pills, borderless full-width assistant reading typography, subtle icon-only message actions (fixing the duplicate follow-up chips bug), and a sleek floating bottom capsule composer with a circular **`+`** action sheet (`Deep Research`, `Images`, `Web Search`, `Photos`, `Files/PDF`, `Code Control Studio`, `Connected Apps`).
- **Real AI App-Code Self-Control & Visual Diff Approval Studio (`githubCodeBridge.ts`, `CodeControlModal.tsx`, `aiTools.ts`):** Added `github_search_code`, targeted `github_patch_file` (search-and-replace without truncating files), and `github_create_pr` — EVERY code edit shows a real GitHub-style **Red/Green Visual Diff Card** and executes ONLY upon explicit user approval, plus an in-app **Code Control Studio** for GitHub PAT setup, AI commit/PR history, and 1-tap Live CSS/Widget rollback.
- **Continuous Automatic Self-Learning AI Brain (`aiMemory.ts`, `aiConfig.ts`, `AiTrainingPanel.tsx`, `supabase/functions/ai-chat`):** Enabled `autoLearnEnabled` (default ON) — automatically extracts and deduplicates durable user identity, company/project context, goals, communication style preferences, and recurring needs from every chat turn (instant local extraction + periodic background cloud extraction), surfaces a subtle ChatGPT-style `"🧠 تم تحديث الذاكرة"` pill with 1-tap Manage/Forget, and injects your evolving profile into every chat & Deep Research turn.
- **Real Connected Accounts Hub & Official Android Notification Bridge (`connectedApps.ts`, `ConnectedAppsModal.tsx`, `NotificationBridgeService.java`, `DeviceBridgePlugin.java`, `MobileHubPanel.tsx`):** Added **17 new tools** (119 total AI tools) for real **Gmail REST API** (`list/read/send/manage`), **Outlook Microsoft Graph API** (`list/send/calendar`), **WhatsApp Business Cloud API**, **Facebook Graph API** (`list/publish`), **Android Media Playback control**, AND an official Android **`NotificationListenerService` + `RemoteInput` Direct Reply** bridge so when the user enables Notification Access on Android APK, 4uLife AI can genuinely read incoming WhatsApp, WhatsApp Business, Messenger, Facebook, Gmail, and Outlook notifications and send direct replies on command.

---

## 2.4.1 — versionCode 30

### Smart Whiteboard Add-Task Fix & Edge-to-Edge Mobile UI Overhaul
- **Fixed Adding Tasks from Smart Whiteboard (`SmartWhiteboard.tsx`, `whiteboardAi.ts`):** Added a dedicated **`+ Task / + مهمة`** HUD modal right on the whiteboard (with priority, date, and optional pinned task card), fixed mobile touch/drag swallowing taps on Sticky Note & Text Box `+ Task` buttons (larger touch targets + `stopPropagation` + green `✓ Added` state), added `try/catch` + priority/date normalization to AI bulk task creation, and guaranteed fallback task extraction when AI returns organized sections.
- **Mobile Edge-to-Edge Canvas Space & Non-Clipped Floating Dock (`app-shell.css`, `AppShell.tsx`, `workspace-cs.css`, `SmartWhiteboard.tsx`):** Viewport-locked `/whiteboard` cleanly above the mobile bottom navigation bar (so the drawing dock is NEVER buried underneath it), hid the overlapping floating AI FAB on `/whiteboard`, replaced the solid header bar with a compact floating glass HUD over the full-bleed infinite canvas (all buttons fit cleanly inside `360px` width with Fullscreen always visible), and redesigned the bottom tool dock with a sleek floating Color/Brush/Size popover so 100% of tools fit with zero clipping.

---

## 2.4.0 — versionCode 29

### Unrestricted Full-App AI Control (102 Tools + Bulk CRUD & 1-Tap Undo), Multi-Minute Deep Research Agent, AI Image Generation & Editing Studio, and Infinite Mobile-First Smart Whiteboard
- **Unrestricted Full-App Autonomy & Instant Bulk Operations (`aiTools.ts`, `aiAgent.ts`, `aiConfig.ts`, `AiAgentDrawer.tsx`):** Fixed the task-deletion loop where AI deleted 1 task and paused for a long confirmation dialog. Added **`unrestrictedMode` (ON by default)** with a 1-tap header toggle, **1-tap Undo** on deletions (`undoAiAction`), **18-step autonomous execution**, and atomic bulk tools (`bulk_delete_tasks`, `bulk_complete_tasks`, `bulk_update_tasks`, `bulk_delete_items` across all 15 collections!).
- **Real AI Image Generation & Dual-Engine Image Editing (`supabase/functions/ai-chat`, `imageEditor.ts`, `ImageEditModal.tsx`, `AiAgentDrawer.tsx`):** AI can now generate high-resolution images inline in chat (`generate_image` via Gemini Nano Banana / Gemini-enhanced Pollinations Flux), edit attached or previously generated images via **AI generative restyling** (`edit_image`) OR **lossless client-side pixel editing** (9 filters, brightness/contrast/saturation/blur/vignette, rotate/flip, crop ratios, Arabic RTL & English text overlays), view in Lightbox, download PNG, or send straight onto the Smart Whiteboard.
- **True Multi-Minute Deep Research Engine (`deepResearch.ts`, `supabase/functions/ai-chat`):** Added dedicated **Deep Research** mode (`Fast 1m` / `Deep 2–3m` / `Ultra 4m+`) with Google Search Grounding + Wikipedia + arXiv + GitHub + Stack Overflow + Hacker News + DuckDuckGo, multi-wave full-page reading, gap/contradiction verification, live elapsed timer (`mm:ss`), live source pills, **Stop & Write Report Now**, and executive cited reports with tables & charts.
- **Upgraded AI Studio Professionalism & Response Craft (`aiAgent.ts`, `AiAgentDrawer.tsx`, `AiChatMarkdown.tsx`):** Executive bilingual prompting, context-aware 1-tap Follow-Up suggestion chips, inline Markdown image rendering, Send-to-Whiteboard action, and refined composer mode bar (`Deep Research` · `Images` · `Search`).
- **Mobile-First Infinite Smart Whiteboard Overhaul (`SmartWhiteboard.tsx`, `whiteboardAi.ts`, `workspace-cs.css`):** Eliminated the cramped landscape `3:2` box and multi-row mobile headers. Rebuilt on a **true infinite world-space high-DPI canvas** filling 100% of the mobile viewport, with **native 2-finger pinch-to-zoom (20%–400%) & pan**, **true `createPortal` edge-to-edge Fullscreen**, draggable/resizable **Image Nodes**, **auto-cropped high-contrast Gemini 4 Vision snapshots**, and **6 High-IQ AI Brain modes** (Vision OCR & Organize, Auto Mind Map & Arrows, Solve Math/Code Step-by-Step, Brainstorm Expand, Extract Tasks/Company OKRs, and Generate AI Visual on Board).

---

## 2.3.1 — versionCode 28

### Biometric App Lock Exit & Re-Prompt Fix
- **Fixed Biometric Prompt Popping Up While Exiting the App (`biometric.ts`, `AppLockScreen.tsx`, `LockGate.tsx`):** Prevented Android's fingerprint/biometric sheet from firing while the app transitions to `hidden`/background on exit, added a biometric prompt mutex + settle grace window so closing the OS fingerprint sheet never re-locks in a loop, and made `LockGate` properly respect the user's `idleMinutes` setting (`1m / 5m / 15m` vs immediate on exit).

---

## 2.3.0 — versionCode 27

### Native Ringing Android Alarm Engine, True Offline-First Auto-Sync, Dual-Theme Smart AI Whiteboard & CS Pro My Company Hub (94 AI Tools)
- **Real Ringing Android Alarm Engine + Modern Alarm Clock UI (`AlarmBridgePlugin.java`, `AlarmRingService.java`, `AlarmRingActivity.java`, `AlarmRingReceiver.java`, `AlarmBootReceiver.java`, `AlarmStorage.java`, `ReminderSettings.tsx`):** Replaced silent notification-only reminders with real **`AlarmManager.setAlarmClock`** scheduling, a foreground **`USAGE_ALARM` looping `MediaPlayer` + Vibrator** service that rings loudly even when notification volume is muted or the app is closed, a lockscreen-waking full-screen **Stop / Snooze 5m** activity, reboot recovery, and a completely redesigned Alarm Clock UI with live countdowns and 1-tap **Test Ring Now / Ring in 5s**.
- **True Offline-First Storage & Automatic Cloud Sync (`store.ts`, `syncStatus.ts`, `SyncIndicator.tsx`, `public/sw.js`):** App now boots instantaneously offline using local session + cached hashed Vite assets (`sw.js` 3.5s bounded fetch + immutable asset cache), saves tasks/edits/deletes/company changes offline in `1ms` into the durable per-account queue (`pendingQueue`), shows exact queued counts in `SyncIndicator`, and **automatically uploads every offline change to Supabase the instant internet returns**!
- **Flagship Dual-Theme Smart Whiteboard (`/whiteboard` — `SmartWhiteboard.tsx` + `whiteboardAi.ts`):** Huge full-bleed + Fullscreen canvas available in **BOTH Dream & CS Pro themes** with Pen, Marker, Highlighter, Eraser, Arrows, Shapes (Rect, Circle, Diamond, Line), Text Boxes, Draggable Sticky Notes, 6 Paper Styles (Dots, Grid, Lined, White, Cream, Dark), Multi-Board storage, PNG/PDF export, AND **Smart AI Writing Mode (`الكتابة الذكية ✨`)** that reads Arabic/English handwriting via Gemini Vision, cleans & organizes text into neat board cards, and extracts checkboxes straight into **My Tasks** & **Quick Notes**!
- **Dedicated CS Pro "My Company" Hub (`/company` — `CompanyPage.tsx` + `companyAnalytics.ts` + 6 New AI Tools = 94 Total Tools):** Strictly in the **CS Pro** theme — manage Company Profile & Vision, Executive KPIs & 6-Month Revenue vs Expenses SVG Chart, Strategic Goals & OKRs (with 1-click Push to Tasks), Projects & Clients Pipeline (with 1-click Call/WhatsApp/Email), Financial Ledger & Runway, Team & Decisions Log, Executive PDF Report, and **6 new Company AI tools** (`get_company_overview`, `update_company_profile`, `add_company_okr`, `update_company_okr_progress`, `add_company_project`, `add_company_transaction`).

---

## 2.2.0 — versionCode 26

### Omniscient AI Studio Across Both Themes (88 Tools), Live Web Search + Sources, Real Python Cloud Execution, Interactive Charts, Libraries Vault & Real Android Hardware Controls
- **Flagship Dual-Theme AI Studio Overhaul (`AiAgentDrawer.tsx`, `AiChatMarkdown.tsx`, `icons.tsx`):** Completely redesigned ChatGPT/Claude/Gemini-grade UI with **25 crisp custom SVG icons** (zero ugly emojis!), bespoke luxury glass styling for **BOTH Dream (Girls) & CS Pro themes**, centered reading layout in expanded mode, live **Search & Tool Activity Timeline**, clickable **Citations/Sources Cards**, inline clickable URLs, and a **3-Tab Studio Library** (`Prompts`, `Generated PDFs`, `Saved Links`).
- **Live Web Search, URL Deep-Reading & Real Python Cloud Execution (`supabase/functions/ai-chat` + `aiCloudActions.ts`):** Added `Web Search` toggle mode backed by a multi-engine live search (`Wikipedia EN/AR`, `Stack Overflow`, `GitHub`, `Hacker News`, `DuckDuckGo` + Gemini `url_context` deep reading), clickable web links, and real server-side **Python Execution (`Run Python` button & `run_code` tool)** via Gemini `code_execution` with a live dark terminal output card alongside interactive JS/HTML/SVG sandbox & inline **SVG Charts (` ```chart `)**.
- **Omniscient Full-App Awareness & Analytics Reports (`aiTools.ts`, `AppShell.tsx`, `ProgressPage.tsx`, `HomePage.tsx`):** AI now tracks the active route and has full visibility across every app collection via `get_full_snapshot`, `search_app`, and `generate_report` (instant comprehensive stats, charts, & PDF reports), wired into **Home**, **Progress (`AI Insights`)**, **Topbar**, and **FAB** in **both themes**.
- **Real Native Android Mobile & Hardware Control (`DeviceBridgePlugin.java`, `AndroidManifest.xml`, `deviceBridge.ts`, `MobileHubPanel.tsx` — 88 Total AI Tools!):** Added real native **Flashlight/Torch (`CameraManager`)**, **System Volume (`AudioManager`)**, **Haptic Vibration (`Vibrator`)**, **Native Countdown Timer (`AlarmClock`)**, **Calendar Event Creator (`CalendarContract`)**, **Installed App Discovery & Launching (`list_installed_apps` + `launch_app` with Android 11+ `<queries>`)**, **Open URL**, **Native Share Sheet**, and **Clipboard Copy** — accessible via AI commands AND the upgraded **Mobile Hub** in Tools for **both themes** (while CS-only developer tools remain strictly isolated to CS Pro).

---

## 2.1.1 — OTA & Cloud AI 14-Model Expansion (33,000+ Free RPD!)

### Added Gemma 4 31B & 26B (28,800 RPD!), Gemini 3 Flash, Gemini 3.1 Flash Lite & Groq ALLaM 2
- **14-Model Automatic Failover Chain (`supabase/functions/ai-chat`):** Added **Gemma 4 26B (`gemma-4-26b-a4b-it` · 14,400 RPD)**, **Gemma 4 31B (`gemma-4-31b-it` · 14,400 RPD)**, **Gemini 3 Flash (`gemini-3-flash-preview` · 20 RPD)**, **Gemini 3.1 Flash Lite (500 RPD)**, and **Groq ALLaM 2 Arabic (`allam-2-7b`)** with automatic thinking-part filtering (`!p.thought`) and 15K TPM compact retry.
- **Upgraded AI Studio Model Switcher:** All 12 flagship/high-quota models + `Auto Smart (14 Models · 33K/day)` are now directly selectable in the ChatGPT/Gemini Model Switcher dropdown via instant OTA!

---

## 2.1.0 — versionCode 24

### ChatGPT/Gemini Pro AI Studio, In-App PDF Reader, Strict Theme Separation, Connected CS Pro & Native Android Mobile Control (70 Tools)
- **ChatGPT / Gemini Pro AI Studio (`AiAgentDrawer.tsx` + `aiConversations.ts`):** Multi-conversation history sidebar (New Chat, Search, Pin, Rename, Delete), expandable Full-Screen Studio mode, live **Model Switcher Dropdown** (**Auto Smart 10-Model Failover**, **Gemini 4 Hydrogen**, **Gemini 3.8 Flash**, **Gemini 3.5 Flash Lite**, **Groq GPT-OSS 120B**, **Groq Qwen 3.8 27B**, **CPU/GPU Offline**), live model badge + Copy / Open-as-PDF / Regenerate / Listen / Teach toolbar on every AI reply, Prompt Library, and Markdown tables/blockquotes!
- **World-Class In-App PDF & Document Reader (`PdfViewerModal.tsx` + upgraded `pdfGenerator.ts`):** Generated AND uploaded PDFs now open directly **inside 4uLife** on Android & Desktop with crisp high-DPI A4 page viewer, zoom controls, Visual Pages ↔ Selectable Text toggle, Markdown table & callout rendering, Android native `FileProvider` Share/Open, and 1-click Progress PDF export!
- **Strict Dream vs CS Pro Theme Separation:** Removed all CS/Developer clutter (DevUtils, Coding Drills, Bitwise/ASCII, DeveloperPatchCard, Courses/Automations hero buttons, Ctrl-K) from the **Dream (Girls)** theme so it stays calm, pure, and aesthetic; upgraded **CS Pro** into a tightly connected Executive Command Center (removing Dream Sketch Studio clutter and adding a live **Connected Command Dock**, 1-click automation runner, and **📱 Mobile Hub** tab!).
- **Native Android Mobile Bridge (`DeviceBridgePlugin.java` + `deviceBridge.ts` — 70 Total AI Tools!):** Added 12 real mobile tools (`search_contacts`, `call_phone`, `send_sms`, `send_whatsapp`, `compose_email`, `open_email_inbox`, `set_native_alarm`, `open_mobile_app`, `open_maps`, `get_device_status`, `clear_app_cache`, `open_device_settings`) plus runtime Android Permissions Center (`READ_CONTACTS`, `CALL_PHONE`, Notifications, Exact Alarms, Microphone).

---

## 2.0.1 — versionCode 23

### Live 4uLife Cloud AI Powered by Google Gemini 3.8 Flash (Default Out of the Box!)
- **Instant Gemini 3.8 Flash Cloud AI Default:** Activated the production 4uLife Cloud AI Edge Gateway (`supabase/functions/ai-chat`) with server-side `GEMINI_API_KEY`, full native **58-tool function calling**, **multimodal Vision** (images/screenshots/photos), and automatic **`gemini-3.8-flash` → `gemini-3.5-flash` → `gemini-3.5-flash-lite`** failover — zero API key required on any mobile phone or laptop, zero 45-second cooldown!
- **Automatic Seamless Upgrade:** Existing users previously on anonymous Pollinations/Puter automatically upgrade to **⚡ Gemini Cloud** on launch while preserving local CPU offline (`Wllama`), GPU (`WebLLM`), and personal trained AI Brain (`🧠 Train`).

---

## 2.0.0 — versionCode 22

### Trainable Personal AI Brain (RAG), Universal CPU/WASM Neural LLM (Wllama), 4uLife Cloud AI Edge Gateway & Puter/Pollinations Reliability Fix
- **Personal Trainable AI Brain & RAG Studio (`aiMemory.ts` + `AiTrainingPanel.tsx`):** Teach your AI permanent personal facts (`اتعلم إن ...`), ideal Q&A answers (including 1-click **`✏️ علّمني الرد الصح / Teach better answer`** right under any AI reply!), custom shortcut commands/skills (`لما أقولك X اعمل Y`), and upload PDFs/lectures/codebases chunked into an Arabic+English BM25 semantic RAG index — injected automatically into EVERY AI engine and exportable/importable as `.json`.
- **Universal Local CPU Neural LLM (`wllamaEngine.ts` — `llama.cpp` in WebAssembly):** Runs real quantized open-source models (`Qwen2.5-0.5B-Instruct`, `Qwen2.5-1.5B-Instruct`, `SmolLM2-360M`) on CPU across **100% of mobile phones and laptops** with NO WebGPU requirement, NO API key, and ZERO rate limits/cooldowns forever once cached!
- **4uLife Production Cloud AI Edge Gateway (`supabase/functions/ai-chat`) + Free Zero-Card Providers:** Deployed a dedicated Supabase Edge AI router supporting instant free no-credit-card providers (`Groq` 14,400/day, `Cerebras` 14,400/day, `Google Gemini 2.5` 1,500/day, `GitHub Models` GPT-4o/DeepSeek R1, `OpenRouter`) + added a 30-second Free Key Setup Guide in AI Settings.
- **Puter.js & Pollinations Reliability Fixes:** Eliminated Puter silent hangs via explicit sign-in verification, compact inline tool prompts, 18-second hard timeout, and an inline 1-click **Connect Free Puter Account** button; eliminated Pollinations' blind 402 retry spam via client-side cooldown tracking + instant trained-Brain responses.
- **58 Full-App Tools:** Added `train_ai_memory`, `train_ai_qa`, `train_ai_skill`, and `search_ai_memory`.

---

## 1.9.0 — versionCode 21

### Multimodal Super-Agent, Real Arabic/English PDF Generator, High-Capability Coding & Live App/GitHub Code Editor
- **Real Arabic RTL & English PDF Generator (`pdfGenerator.ts`):** Ask the AI to generate any report, study plan, summary, or code guide as a real downloadable multi-page `.pdf` (plus `.py`, `.ts`, `.html`, `.csv`, `.json`, `.sql`, `.md` files) with interactive **Download**, **Native Mobile/Android Share**, and **Print Vector PDF** artifact cards directly inside chat.
- **Image, PDF & Code File Uploads (`aiAttachments.ts` + `AiAgentDrawer.tsx`):** Send photos/screenshots (Mobile camera/gallery, desktop picker, Drag & Drop, or `Ctrl+V` paste) and upload `.pdf`, `.ts`, `.tsx`, `.py`, `.cpp`, `.js`, `.html`, `.css`, `.json`, `.csv`, `.sql`, `.md`, `.txt` files directly to the AI. Images auto-route through Vision (`Puter GPT-4o Vision` / `Gemini` / `OpenAI`) with zero API key required.
- **High-Capability Coding Studio (`AiChatMarkdown.tsx` + Principal Coder Mode):** Added `💻 Principal Software Engineer & App Architect` persona, syntax-styled Markdown code blocks with **1-Click Copy**, **Save File**, and **▶ Run Live Sandbox** preview (`<iframe sandbox="allow-scripts">`), plus expanded **54 full-app tools**.
- **Two-Tier Safe App & Code Self-Modification (`appLivePatch.ts`, `githubCodeBridge.ts`, `CustomWidgetsHost.tsx`, `DeveloperPatchCard.tsx`):**
  - **Live Runtime Patching (instant on Mobile & Desktop):** AI can apply persistent named live CSS styles (`apply_live_css_patch`) and code/install interactive HTML/CSS/JS widgets directly onto the Dashboard (`create_custom_widget`), with 1-click toggle/rollback in Settings and `?safemode=1` emergency kill-switch.
  - **Real GitHub Source Code Bridge (`Mohamedtarek100/al-helm`):** AI can list and read real source files directly from GitHub with zero token, and commit real source edits to safe `ai-edit/...` branches after explicit user confirmation when an optional device-local GitHub Fine-Grained Token is configured in Settings.

---

## 1.8.1 — versionCode 20

### Real Zero-Key AI Engine Upgrade
- **Built-in Free Real GPT Out of the Box (`pollinations/pollinations`):** Now the default AI engine in browsers & Android WebView with ZERO API key required — real natural Arabic & English conversation, coding help, study planning, and native function calling across all 43 app tools, with automatic single-round execution and seamless local fallback on cooldown/offline.
- **Free Cloud AI SDK (`HeyPuter/puter`):** 1-click zero-key access to GPT-4o-mini, GPT-4o, Claude 3.5 Sonnet, Gemini 2.5 Flash, and DeepSeek Chat with multi-step tool calling and no 45s cooldown.
- **Offline In-Browser Neural LLM (`mlc-ai/web-llm`):** Run real quantized open-source models (`Qwen2.5-1.5B`, `Qwen2.5-3B`, `Llama-3.2-1B`, `SmolLM2-1.7B`) directly on your GPU via WebGPU — 100% offline, private, and free after initial cached download, with inline tool-calling support and live loading progress bar.
- **1-Click Engine Switcher Bar:** Switch instantly between `⚡ Free GPT`, `☁️ Puter AI`, `🧠 GPU Offline`, and `⚙️ Instant` right at the top of the AI Agent drawer.

---

## 1.8.0 — versionCode 19

### New features
- **Full-Access Multi-Model AI Copilot (43 Tools, 7 Providers, Personas & Voice TTS):**
  - Expanded AI tool coverage to **43 tools** across EVERY entity in 4uLife (including Courses Hub, Automations Engine, Coding Drills, Alarms + Custom Tones, Permissions check/request, Future Letters, Goals, and Entity Deletions with confirmation gates).
  - Added **7 AI Provider Presets** stored strictly on-device: **Built-in Offline Smart Agent v2** (with conversational follow-up memory like "خلصتها" / "شغّلها" / "خليها بكرة"), **Google Gemini**, **Groq Free Tier** (`llama-3.3-70b-versatile`, `qwen-qwq-32b`), **OpenRouter Free & Pro Models** (`deepseek-r1:free`, `llama-3.3-70b-instruct:free`, `claude-3.5-sonnet`), **OpenAI**, **Local Ollama / LM Studio** (100% private offline models on PC, no API key required), and **Custom OpenAI-compatible**.
  - Added 4 selectable **Agent Personas** (`Copilot`, `CS & Code Mentor`, `Executive Planner`, `Strict Focus Coach`), **12-step tool chains**, and optional **Voice Replies (Text-to-Speech 🔊)** alongside Voice Input 🎤.
- **Permissions Center, Custom Alarm Ringtones & Interactive Ringing Clock:**
  - Added unified **App Permissions Center** in Settings + smart dismissible onboarding banner for Notifications, Exact Alarms (Android 12+), and Microphone (`RECORD_AUDIO` declared in `AndroidManifest.xml`).
  - Added **Custom Ringtone Upload** (MP3, WAV, OGG, M4A, WebM up to 8 MB stored safely in IndexedDB) assignable to any alarm with live preview & management.
  - Added full-screen interactive **Ringing Alarm Modal** with looping custom/built-in audio, **Snooze 5m / 10m**, and **Stop Alarm** controls.
- **Dedicated Courses & Learning Hub (`/courses`):**
  - Track CS, university, YouTube, Coursera, Udemy, and self-study courses with platform & track badges, instructor, Drive/course URL, interactive lesson-by-lesson syllabus checklists, progress bars, 1-click **45m Focus Sprint**, and **Add Next Lesson as Task**.
- **Automations & Recurring Workflows Engine (`/automations`):**
  - Build multi-step recurring workflows with `Daily`, `Weekly`, `Every N hours`, `On App Open`, `On Focus Complete`, `On Task Complete`, and `Manual 1-Click Macro` triggers plus 4 ready-made 1-click templates and idempotent background execution.
- **UI/UX Elevation, 40Hz Gamma Focus & 12-Tool Pro Hub (`/tools`):**
  - Added **40Hz Gamma Focus** offline Web Audio ambient mode in Focus Timer.
  - Expanded `/tools` from 9 to **12 Pro Tools**: added **Coding Drills / LeetCode Tracker**, **Markdown Quick Editor & Live Preview** (with `.md` export), and **Cron Schedule Builder + Color/WCAG AA/AAA Contrast Lab + CS Data-Size Unit Converter**.
  - Added Active Courses widget to CS Pro Home and refined card depth & navigation indicators.

---

## 1.7.0 — versionCode 18

### New features
- **Executive CS & Tech Pro Elevation + 5 Custom Accents:** Choose from 5 CS Pro accent colorways (`Cobalt Blue`, `Matrix Emerald`, `Cyber Cyan`, `Synth Violet`, `Terminal Amber`) in Settings or via AI/Command Palette, paired with glassmorphic depth and an executive telemetry command center on Home.
- **Real-Data BI Indicators & Interactive SVG Analytics (`/progress` & CS Home):**
  - Composite **Execution Score (0–100)** gauge with 4-dimension breakdown (Tasks, Weekly Focus, Habits, 7-day Consistency).
  - Live **KPI Telemetry Cards** with 7-day vs previous 7-day trend deltas and inline SVG sparklines.
  - Interactive **14-Day Focus & Task Velocity** dual-metric area + bar chart with day inspector.
  - **12-Week (84-Day) GitHub-Style Activity Heatmap** with intensity levels and exact per-day detail inspection.
  - **Open Tasks by Priority Donut**, **24-Hour Peak Productivity Distribution**, **Subject Weekly Targets**, **Upcoming Deadlines Radar**, and deterministic **Smart Performance Insights** — computed strictly from real user records.
- **Global Command Palette (`Ctrl+K` / `⌘K`):** Jump to any screen, run instant actions (switch theme/accent/dark mode, start 25m focus sprint), evaluate inline math (`=2^10`), or dispatch prompts directly to the AI Agent.
- **Upgraded AI Agent (Compound NLU, Built-in CS Knowledge, Autonomous Planning, Memory & Voice):**
  - Upgraded bilingual Arabic (Egyptian + MSA) & English NLU with Arabic normalization, natural dates (`بكرة`, `بعد بكرة`, weekdays), natural times (`الساعة 8 ونص بالليل`, prayer anchors, `in 2 hours`), and **compound multi-action command splitting** in a single prompt.
  - Built-in bilingual **CS, Software Engineering & Study Knowledge Base** (Big-O, BFS/DFS, Dijkstra, DP, Sorting, OS/Deadlock, DBMS/ACID/Normalization, TCP/UDP/HTTP, SOLID/OOP, System Design, Active Recall/SM-2).
  - 8 new autonomous tools: `analyze_productivity`, `plan_my_day`, `reschedule_overdue_tasks`, `batch_create_tasks`, `create_flashcard`, `add_expense`, `set_budget`, and `lookup_cs_knowledge`, plus expanded 10-step LLM tool loops.
  - Persistent device-local chat history across reloads and **Web Speech API voice input** (`ar-EG` / `en-US`).
- **Expanded 9-Tool Pro Hub (`/tools`):**
  - **Dev Utilities Toolkit:** JSON Formatter/Minifier, UTF-8 Base64 & URL Encoder/Decoder, client-side JWT Payload Inspector, live Regex Tester, UUID v4 & Crypto Password Generator.
  - **SM-2 Spaced-Repetition Flashcards:** Interactive flip study mode (`Again / Good / Easy`), deck filtering, due-today counter, synced in preferences.
  - **Personal Budget & Expense Tracker:** Monthly budget progress bar, income/expense log, category donut chart, synced in preferences & controllable by AI.
  - **Interactive CS & Engineering Cheat Sheet:** Searchable Big-O, Algorithms, SQL, HTTP, Git, and Linux reference cards with 1-click copy.
  - **Existing tools upgraded:** Bitwise ops (`AND/OR/XOR/SHL/SHR/NOT`) + ASCII inspector in Calculator, Pin & Edit in Quick Notes, 30-day completion % in Habits, and Cumulative Target GPA Simulator.

---

## 1.6.0 — versionCode 17

### New features
- **CS & Tech Pro workspace theme:** Switchable anytime from Settings alongside the classic Dream & Fine Arts theme (both support Light, Dark, and System modes). Transforms the design tokens, hero art, and Arabic/English copy for CS students and tech work while leaving existing users on the classic theme by default.
- **Full-access AI Agent (all themes):** Accessible via the floating AI Agent button and topbar across every screen. Supports direct personal **Google Gemini**, **OpenAI**, or **Custom OpenAI-compatible** API keys stored strictly on-device (never synced to cloud or backups), plus a built-in offline Arabic/English command engine out of the box. Can read app context and execute actions across tasks, subjects, schedule, exams, alarms, focus timer, notes, habits, calculator/base converter, appearance, navigation, and authorized owner tools, with explicit confirmation prompts for sensitive/destructive actions.
- **Tools Hub (`/tools`):** CS/Scientific Calculator (safe expression parser), Programmer Base Converter (`BIN / OCT / DEC / HEX`), Quick Notes & Code Snippets (synced), Daily Habit & Streak Tracker (synced), 4.0 GPA Calculator, and Precision Stopwatch with laps.

### Fixes & upgrades
- **Alarms & reminders repaired:**
  - Fixed `hydrateReminders` wiping custom user-created alarms and stripping `tone`/`date` on reload.
  - Fixed `ReminderSettings` hiding all custom alarms by adding a dedicated Custom Alarms section.
  - Fixed missing Android status-bar notification icon (`ic_stat_icon_config_sample` → bundled `ic_stat_4ulife.xml`).
  - Fixed daily Android alarms to repeat daily (`repeats: true, every: 'day'`) and synced reminders on app boot.
  - Added an active-tab Web Alarm Runner so alarms work and ring audibly while open in browsers too.
- **Notifications & Web Push:**
  - Configured production Web Push (`VAPID_*` secrets on Supabase + `VITE_VAPID_PUBLIC_KEY`).
  - Added foreground FCM push refresh listener and Notification Center category filters.
- **Dream Studio & Focus tools repaired & expanded:**
  - Fixed the broken Studio brush size slider (previously forced to 1px) and brush library switching bug.
  - Added multi-shape picker (Rectangle, Ellipse, Triangle, Line, Arrow + Filled/Outline), in-app Text modal (replacing `window.prompt`), Eyedropper tool, Mirror Symmetry mode, Selection Duplicate/Delete bar, 3 new brushes (Marker, Highlighter, Charcoal), Dot-grid & Blueprint dark papers, and New Blank Canvas button.
  - Lifted the Focus timer into a persistent app-wide store with a live topbar countdown pill, audible completion chime, and offline synthesized ambient focus sounds.
- **Admin Control Center:**
  - Fixed user directory pagination (`page` dependency) and analytics `24h` recency bucket (`min: 0`).
  - Synced Admin console language selector with app i18n.
  - Added 1-click update broadcast templates, owner self-test notification, direct single-user messaging, and live published OTA/APK version status.

---

## 1.5.10 — versionCode 16

### Security (critical)
- **Application lock can no longer be bypassed.** "Forgot PIN" used to clear the
  lock on a single confirmation press, exposing a guest's local data (tasks,
  subjects, drawings) to anyone holding the device. Removal now requires a
  verified recovery ceremony that produces a single-use, 10-minute,
  record-bound token.
- **The lock now applies to a running app.** A PIN enabled in Settings was
  invisible until the next reload, and a hash navigation to a protected route
  rendered the app unlocked. The lock is now observed continuously and sits
  above the router, so no route, deep link or back navigation can skip it.
- **When locked, protected screens are not rendered at all** — not merely
  covered by an overlay.
- New one-time guest recovery key, shown once when the lock is enabled.

### Reliability
- Durable pending synchronisation: a write the server did not accept is recorded
  per account as an upsert or a deletion (tombstone) and replayed until the
  server confirms it. Replaces the previous 7-day age heuristic, which silently
  dropped work from anyone offline longer than a week and could not represent an
  offline deletion at all.
- Pending work is per account and never replays under a different account; a
  signed-out device keeps it without exposing it to the next user.

---

## 1.5.9 — versionCode 15

- Fixed the production task-persistence failure: an empty optional time was sent
  as `''`, which PostgreSQL rejected (`SQLSTATE 22007`), failing the whole
  snapshot write. Optional times are now `NULL`; real times are stored verbatim.
- Locally saved but server-rejected records are preserved across a cold start.

## 1.5.8 — versionCode 14

- Bundled, synthesised alarm tones on versioned notification channels
  (system sound URIs could resolve to silence).
- Device-write failures no longer reported as "saved on this device".
- Deleted announcements no longer reappear; cross-account leak fixed.
- Admin dialog stacking fixed (scrim painted over its own dialog).
- Dream Studio rebuilt: viewport-locked workspace, brush engine (pencil, ink,
  hard, soft, calligraphy, eraser), layers, document model v4.

## 1.5.7 — versionCode 13

- Baseline release established by the previous maintainer.
