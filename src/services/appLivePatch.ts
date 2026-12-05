/**
 * Live App Self-Modification & Custom Widget Runtime Engine for 4uLife.
 *
 * Allows the AI Agent (or user) to modify the running application INSTANTLY on
 * Mobile and Desktop without waiting for a rebuild:
 *  1. `css` patches: injects/updates live `<style data-ai-patch="...">` stylesheets
 *     to restyle colors, layouts, typography, animations, glassmorphism, or hide/highlight UI.
 *  2. `widget` patches: installs interactive custom HTML/CSS/JS mini-apps right onto the
 *     Dashboard, executed inside an isolated `<iframe sandbox="allow-scripts">` for security.
 *  3. `copy` patches: customizes live brand banner / motto overrides.
 *
 * Safety guarantees:
 *  - Every patch is named, persisted locally, toggleable, inspectable, and 1-click undoable.
 *  - Appending `?safemode=1` to the URL disables all patches immediately so the app can never brick.
 */

export type LivePatchKind = 'css' | 'widget' | 'copy'

export interface AppLivePatch {
  id: string
  kind: LivePatchKind
  name: string
  description: string
  /** CSS code (for `css`), full HTML/CSS/JS snippet (for `widget`), or text (for `copy`). */
  code: string
  /** Optional height in px for `widget` cards (default 280). */
  height?: number
  enabled: boolean
  createdAt: string
  updatedAt: string
}

const STORAGE_KEY = 'alhelm.v1.livePatches.v1'
const STYLE_ATTR = 'data-ai-live-patch'
const listeners = new Set<() => void>()

function isSafeMode(): boolean {
  if (typeof window === 'undefined') return false
  try {
    return window.location.search.includes('safemode=1') || window.location.hash.includes('safemode=1')
  } catch {
    return false
  }
}

function notify(): void {
  listeners.forEach((fn) => fn())
}

export function subscribeLivePatches(fn: () => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export function listLivePatches(): AppLivePatch[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (p): p is AppLivePatch =>
        Boolean(p)
        && typeof p === 'object'
        && typeof p.id === 'string'
        && (p.kind === 'css' || p.kind === 'widget' || p.kind === 'copy')
        && typeof p.code === 'string',
    )
  } catch {
    return []
  }
}

function saveLivePatches(patches: AppLivePatch[]): void {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(patches))
    } catch { /* storage full */ }
  }
  syncCssPatchesToDom(patches)
  notify()
}

function sanitizeCss(css: string): string {
  // Prevent breaking out of <style> tag or injecting script URLs
  return css
    .replace(/<\/style/gi, '')
    .replace(/@import\s+url\s*\([^)]*\)\s*;?/gi, '')
    .slice(0, 32_000)
}

export function syncCssPatchesToDom(patches: AppLivePatch[] = listLivePatches()): void {
  if (typeof document === 'undefined' || !document.head) return
  const existing = document.head.querySelectorAll(`style[${STYLE_ATTR}]`)
  existing.forEach((el) => el.remove())
  if (isSafeMode()) return

  for (const patch of patches) {
    if (patch.kind !== 'css' || !patch.enabled) continue
    const style = document.createElement('style')
    style.setAttribute(STYLE_ATTR, patch.id)
    style.textContent = sanitizeCss(patch.code)
    document.head.appendChild(style)
  }
}

/** Call once at startup to restore persisted AI live CSS patches cleanly. */
export function initLiveAppPatches(): void {
  syncCssPatchesToDom()
}

function slugId(prefix: string, name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9\u0600-\u06FF]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32)
  return `${prefix}-${slug || Date.now().toString(36)}`
}

export function applyLiveCssPatch(options: {
  id?: string
  name: string
  description?: string
  css: string
}): AppLivePatch {
  const patches = listLivePatches()
  const now = new Date().toISOString()
  const targetId = options.id?.trim() || slugId('css', options.name)
  const cleanCss = sanitizeCss(options.css)
  const existingIdx = patches.findIndex((p) => p.id === targetId)

  const record: AppLivePatch = existingIdx >= 0
    ? {
        ...patches[existingIdx],
        name: options.name.trim() || patches[existingIdx].name,
        description: options.description?.trim() ?? patches[existingIdx].description,
        code: cleanCss,
        enabled: true,
        updatedAt: now,
      }
    : {
        id: targetId,
        kind: 'css',
        name: options.name.trim() || 'AI Style Patch',
        description: options.description?.trim() || 'Live CSS customization applied by AI Agent',
        code: cleanCss,
        enabled: true,
        createdAt: now,
        updatedAt: now,
      }

  const next = existingIdx >= 0
    ? patches.map((p, i) => (i === existingIdx ? record : p))
    : [record, ...patches].slice(0, 30)
  saveLivePatches(next)
  return record
}

export function createCustomWidgetPatch(options: {
  id?: string
  name: string
  description?: string
  html: string
  height?: number
}): AppLivePatch {
  const patches = listLivePatches()
  const now = new Date().toISOString()
  const targetId = options.id?.trim() || slugId('widget', options.name)
  const height = Math.max(140, Math.min(640, Math.round(Number(options.height) || 280)))
  const existingIdx = patches.findIndex((p) => p.id === targetId)

  const record: AppLivePatch = existingIdx >= 0
    ? {
        ...patches[existingIdx],
        name: options.name.trim() || patches[existingIdx].name,
        description: options.description?.trim() ?? patches[existingIdx].description,
        code: options.html.slice(0, 60_000),
        height,
        enabled: true,
        updatedAt: now,
      }
    : {
        id: targetId,
        kind: 'widget',
        name: options.name.trim() || 'AI Custom Widget',
        description: options.description?.trim() || 'Interactive widget generated by AI Agent',
        code: options.html.slice(0, 60_000),
        height,
        enabled: true,
        createdAt: now,
        updatedAt: now,
      }

  const next = existingIdx >= 0
    ? patches.map((p, i) => (i === existingIdx ? record : p))
    : [record, ...patches].slice(0, 30)
  saveLivePatches(next)
  return record
}

export function toggleLivePatch(id: string, enabled?: boolean): AppLivePatch | null {
  const patches = listLivePatches()
  let updated: AppLivePatch | null = null
  const next = patches.map((p) => {
    if (p.id !== id) return p
    updated = { ...p, enabled: typeof enabled === 'boolean' ? enabled : !p.enabled, updatedAt: new Date().toISOString() }
    return updated
  })
  if (updated) saveLivePatches(next)
  return updated
}

export function removeLivePatch(queryOrId: string): AppLivePatch | null {
  const q = queryOrId.trim().toLowerCase()
  const patches = listLivePatches()
  const found = patches.find((p) => p.id.toLowerCase() === q || p.name.toLowerCase().includes(q))
  if (!found) return null
  saveLivePatches(patches.filter((p) => p.id !== found.id))
  return found
}

export function clearAllLivePatches(): number {
  const count = listLivePatches().length
  saveLivePatches([])
  return count
}

/**
 * Wraps user/AI-generated HTML/CSS/JS inside a clean responsive sandbox document
 * matching the current light/dark polarity so custom widgets & code previews look native.
 */
export function buildSandboxedHtmlDoc(code: string, dark = true): string {
  const trimmed = code.trim()
  if (/<!doctype html|<html[\s>]/i.test(trimmed)) return trimmed
  const bg = dark ? '#0b1220' : '#ffffff'
  const fg = dark ? '#e2e8f0' : '#0f172a'
  const accent = '#3b82f6'
  return `<!doctype html>
<html dir="auto">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<style>
  *, *::before, *::after { box-sizing: border-box; }
  body {
    margin: 0; padding: 14px;
    font-family: "Cairo", "Inter", system-ui, -apple-system, sans-serif;
    background: ${bg}; color: ${fg};
    line-height: 1.5;
  }
  button, input, select, textarea {
    font: inherit; border-radius: 8px; border: 1px solid rgba(148,163,184,0.35);
    padding: 6px 10px; background: rgba(148,163,184,0.12); color: inherit;
  }
  button { cursor: pointer; background: ${accent}; color: #fff; border-color: transparent; font-weight: 600; }
  button:hover { opacity: 0.92; }
  pre { background: rgba(15,23,42,0.75); color: #e2e8f0; padding: 10px; border-radius: 8px; overflow: auto; }
</style>
</head>
<body>${trimmed}</body>
</html>`
}

/** Concise architecture reference returned to the AI so it writes accurate patches & repo edits. */
export function getAppArchitectureSummary(): string {
  return [
    '4uLife Architecture Map (React 19 + TypeScript + Vite + Capacitor 7 Android + Supabase):',
    '• GitHub Source Repo: Mohamedtarek100/al-helm (branch: master)',
    '• Pages (`src/pages/`): HomePage.tsx, TasksPage.tsx, SchedulePage.tsx, CalendarPage.tsx, CoursesPage.tsx, AutomationsPage.tsx, FocusPage.tsx, ToolsPage.tsx, StudioPage.tsx, ProgressPage.tsx, ReviewPage.tsx, ExamPage.tsx, NotificationsPage.tsx, SettingsPage.tsx, AdminPage.tsx',
    '• Key Components (`src/components/`): AiAgentDrawer.tsx, AiSettingsCard.tsx, AiChatMarkdown.tsx, CustomWidgetsHost.tsx, DeveloperPatchCard.tsx, AnalyticsCharts.tsx, CommandPalette.tsx, PermissionPromptBanner.tsx, AlarmRingingModal.tsx',
    '• Core Services (`src/services/`): store.ts, domain.ts, aiAgent.ts, aiTools.ts, aiConfig.ts, pdfGenerator.ts, aiAttachments.ts, appLivePatch.ts, githubCodeBridge.ts, analytics.ts, automations.ts, reminders.ts, focusTimer.ts, csTools.ts',
    '• Styles (`src/styles/`): tokens.css, base.css, components.css, pages.css, workspace-cs.css',
    '• Key CSS Variables for Live CSS Patching: --paper (page bg), --paper-raised (card bg), --paper-sunk, --ink (text), --ink-muted, --clay (primary accent), --line (border), --radius-md, --radius-lg',
    '• Key CSS Selectors: .app-shell, .sidebar, .topbar, .card, .hero, .btn--primary, .task-row, .ai-drawer, .pro-kpi-card, body[data-workspace="cs"], body[data-theme="dark"]',
  ].join('\n')
}
