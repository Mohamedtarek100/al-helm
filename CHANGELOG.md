# Changelog

All notable customer-facing changes. Newest first.
Release artifacts live in `Mohamedtarek100/al-helm-app`.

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
