import type { AutomationAction, AutomationRule } from '../types'
import { todayKey } from './date'
import {
  createExpense,
  createJournalEntry,
  createTask,
  getState,
  pushNotification,
  recordAutomationRun,
  toggleHabitDate,
  updateSettings,
} from './store'
import { setFocusAmbient, startFocusTimer } from './focusTimer'

/**
 * Recurring Workflows & Automations Engine.
 *
 * Executes multi-step AutomationRules reliably, with idempotent slot deduping
 * so a scheduled daily/weekly rule never fires twice in the same window.
 */

const RUN_SLOTS_KEY = 'alhelm:automation-slots-v1'

function readRunSlots(): Record<string, string> {
  try {
    const raw = localStorage.getItem(RUN_SLOTS_KEY)
    return raw ? (JSON.parse(raw) as Record<string, string>) : {}
  } catch {
    return {}
  }
}

function writeRunSlots(map: Record<string, string>): void {
  try {
    localStorage.setItem(RUN_SLOTS_KEY, JSON.stringify(map))
  } catch { /* ignore */ }
}

export async function executeAutomationAction(action: AutomationAction): Promise<string> {
  const today = todayKey()
  switch (action.type) {
    case 'create_task': {
      const created = await createTask({
        title: action.title,
        description: 'Created by 4uLife Automation',
        subjectId: null,
        dueDate: today,
        dueTime: '',
        priority: action.priority ?? 'medium',
        category: 'study',
        estimatedMinutes: action.estimatedMinutes ?? 30,
      })
      return `Task "${created.title}"`
    }
    case 'start_focus': {
      if (action.ambient) setFocusAmbient(action.ambient)
      startFocusTimer({ kind: 'focus', minutes: action.minutes ?? 25 })
      return `Focus ${action.minutes ?? 25}m`
    }
    case 'toggle_habit': {
      const target = (getState().settings.habits ?? []).find((h) => h.title.toLowerCase().includes(action.title.toLowerCase()))
      if (target && !target.completedDates.includes(today)) {
        await toggleHabitDate(target.id, today)
        return `Habit "${target.title}" checked`
      }
      return `Habit "${action.title}"`
    }
    case 'notify': {
      pushNotification({ kind: 'system', title: action.title, body: action.body })
      if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
        try { new Notification(action.title, { body: action.body, icon: './icons/icon-192.png' }) } catch { /* ignore */ }
      }
      return `Notified "${action.title}"`
    }
    case 'switch_theme': {
      await updateSettings({
        ...(action.workspaceTheme ? { workspaceTheme: action.workspaceTheme } : {}),
        ...(action.theme ? { theme: action.theme } : {}),
        ...(action.csAccent ? { csAccent: action.csAccent } : {}),
      })
      return 'Updated theme'
    }
    case 'log_expense': {
      await createExpense({
        kind: 'expense',
        amount: action.amount,
        category: action.category || 'Subscriptions',
        note: action.note ?? 'Automated expense',
        date: today,
      })
      return `Expense ${action.amount}`
    }
    case 'create_journal': {
      await createJournalEntry({
        title: action.title,
        body: action.body,
        mood: 'calm',
        date: today,
        pinned: false,
      })
      return `Journal "${action.title}"`
    }
  }
}

export async function runAutomationRule(rule: AutomationRule): Promise<string[]> {
  const results: string[] = []
  for (const action of rule.actions) {
    try {
      results.push(await executeAutomationAction(action))
    } catch (error) {
      results.push(error instanceof Error ? `Error: ${error.message}` : 'Action failed')
    }
  }
  await recordAutomationRun(rule.id)
  return results
}

function localSlotDate(now: Date): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

function localSlotHHMM(now: Date): string {
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
}

/** Evaluates scheduled daily/weekly/interval automations and executes due rules once per slot. */
export async function checkScheduledAutomationsTick(now = new Date()): Promise<number> {
  const rules = getState().settings.automations ?? []
  if (rules.length === 0) return 0
  const slots = readRunSlots()
  const dateStr = localSlotDate(now)
  const hhmm = localSlotHHMM(now)
  const day = now.getDay()
  let ran = 0

  for (const rule of rules) {
    if (!rule.enabled) continue
    let slotKey: string | null = null

    if (rule.trigger.kind === 'daily') {
      const target = rule.trigger.time ?? '08:00'
      if (hhmm >= target) slotKey = `daily:${dateStr}`
    } else if (rule.trigger.kind === 'weekly') {
      const days = rule.trigger.weekdays ?? [0]
      const target = rule.trigger.time ?? '09:00'
      if (days.includes(day) && hhmm >= target) slotKey = `weekly:${dateStr}`
    } else if (rule.trigger.kind === 'interval') {
      const hrs = Math.max(1, rule.trigger.intervalHours ?? 6)
      const last = rule.lastRunAt ? new Date(rule.lastRunAt).getTime() : 0
      if (now.getTime() - last >= hrs * 3_600_000) {
        slotKey = `int:${Math.floor(now.getTime() / (hrs * 3_600_000))}`
      }
    } else if (rule.trigger.kind === 'on_app_open') {
      slotKey = `open:${dateStr}`
    }

    if (!slotKey || slots[rule.id] === slotKey) continue
    slots[rule.id] = slotKey
    writeRunSlots(slots)
    await runAutomationRule(rule)
    ran += 1
  }
  return ran
}

export async function triggerEventAutomations(eventKind: 'on_focus_complete' | 'on_task_complete'): Promise<number> {
  const rules = (getState().settings.automations ?? []).filter((r) => r.enabled && r.trigger.kind === eventKind)
  for (const rule of rules) {
    await runAutomationRule(rule)
  }
  return rules.length
}

export function startAutomationRunner(): () => void {
  if (typeof window === 'undefined') return () => undefined
  void checkScheduledAutomationsTick()
  const timer = window.setInterval(() => {
    void checkScheduledAutomationsTick()
  }, 30_000)
  const onAppEvent = (event: Event) => {
    const kind = (event as CustomEvent<{ kind?: 'on_focus_complete' | 'on_task_complete' }>).detail?.kind
    if (kind === 'on_focus_complete' || kind === 'on_task_complete') {
      void triggerEventAutomations(kind).catch(() => undefined)
    }
  }
  window.addEventListener('alhelm:automation-event', onAppEvent)
  return () => {
    window.clearInterval(timer)
    window.removeEventListener('alhelm:automation-event', onAppEvent)
  }
}

export interface AutomationTemplate {
  id: string
  nameEn: string
  nameAr: string
  descEn: string
  descAr: string
  trigger: AutomationRule['trigger']
  actions: AutomationAction[]
}

export const AUTOMATION_TEMPLATES: AutomationTemplate[] = [
  {
    id: 'tpl-daily-algo',
    nameEn: 'Daily Algorithm Practice',
    nameAr: 'تدريب خوارزميات يومي تلقائي',
    descEn: 'Every day at 09:00 creates a high-priority task to solve 2 coding problems.',
    descAr: 'كل يوم الساعة 9 صباحاً يضيف مهمة حل مسألتين خوارزميات بأولوية عالية.',
    trigger: { kind: 'daily', time: '09:00' },
    actions: [
      { type: 'create_task', title: 'Solve 2 Algorithm / LeetCode problems', priority: 'high', estimatedMinutes: 45 },
      { type: 'notify', title: 'Daily Coding Sprint', body: 'Your daily algorithm task is ready!' },
    ],
  },
  {
    id: 'tpl-morning-cs',
    nameEn: 'CS Deep-Work Startup Routine',
    nameAr: 'روتين بداية الشغل والتركيز العميق',
    descEn: '1-click routine: switches to CS Dark Emerald, starts a 45m 40Hz Gamma focus sprint.',
    descAr: 'بضغطة واحدة: يحول لثيم CS داكن ويبدأ جلسة تركيز 45 دقيقة مع تردد 40Hz Gamma.',
    trigger: { kind: 'manual' },
    actions: [
      { type: 'switch_theme', workspaceTheme: 'cs', theme: 'dark', csAccent: 'emerald' },
      { type: 'start_focus', minutes: 45, ambient: 'gamma40' },
    ],
  },
  {
    id: 'tpl-weekly-review',
    nameEn: 'Friday Weekly Review & Journal',
    nameAr: 'مراجعة نهاية الأسبوع تلقائياً (الجمعة)',
    descEn: 'Every Friday at 20:00 creates a weekly retrospective task & journal prompt.',
    descAr: 'كل جمعة الساعة 8 مساءً يضيف مهمة مراجعة الأسبوع وقالب تدوين تلقائياً.',
    trigger: { kind: 'weekly', weekdays: [5], time: '20:00' },
    actions: [
      { type: 'create_task', title: 'Weekly CS & Courses Retrospective', priority: 'medium', estimatedMinutes: 30 },
      { type: 'create_journal', title: 'Weekly Retrospective', body: 'What went well? What slowed me down? Top 3 goals next week:' },
    ],
  },
  {
    id: 'tpl-focus-reward',
    nameEn: 'Auto-Log After Focus Complete',
    nameAr: 'تنبيه ومكافأة بعد انتهاء جلسة التركيز',
    descEn: 'Whenever a focus sprint completes, sends a recharge reminder notification.',
    descAr: 'أول ما تخلص جلسة تركيز يبعتلك تنبيه شرب مياه وراحة سريعة.',
    trigger: { kind: 'on_focus_complete' },
    actions: [
      { type: 'notify', title: 'Sprint Complete ⚡', body: 'Hydrate, stretch 2 minutes, and prepare for the next block.' },
    ],
  },
]
