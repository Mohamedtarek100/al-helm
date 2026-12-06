/**
 * Seed state for a brand-new student.
 *
 * Important: this is *only* the empty starting state plus the student's own
 * preference defaults. No fabricated study statistics, completed tasks or
 * achievements are ever seeded — progress sections derive from real activity.
 */

import type {
  AppData,
  AutomationRule,
  CodingProblemItem,
  CompanyDecision,
  CompanyHubData,
  CompanyOkr,
  CompanyProject,
  CompanyStage,
  CompanyTeamMember,
  CompanyTransaction,
  CourseItem,
  CsAccentPreset,
  CustomAlarmTone,
  DrawingChallenge,
  ExpenseItem,
  FlashcardItem,
  HabitItem,
  QuickNote,
  ReminderTone,
  Settings,
  Subject,
  SubjectColorKey,
  WorkspaceTheme,
} from '../types'
import { nowIso } from './persistence/repository'

export const SUBJECT_COLOR_KEYS: SubjectColorKey[] = [
  'terracotta',
  'sage',
  'blush',
  'dustyBlue',
  'beige',
  'charcoal',
  'amber',
  'plum',
]

export const SUBJECT_COLOR_HEX: Record<SubjectColorKey, string> = {
  terracotta: '#B66B52',
  sage: '#89977B',
  blush: '#E7C9C0',
  dustyBlue: '#AABBC8',
  beige: '#D8C8AA',
  charcoal: '#34312F',
  amber: '#C99A4E',
  plum: '#8C6A82',
}

export const SUBJECT_COLOR_LABELS: Record<SubjectColorKey, string> = {
  terracotta: 'طيني',
  sage: 'مريمي',
  blush: 'وردي فاتح',
  dustyBlue: 'أزرق مغبر',
  beige: 'بيج',
  charcoal: 'فحمي',
  amber: 'عنبري',
  plum: 'برقوقي',
}

export const SESSION_TYPE_LABELS = {
  study: 'مذاكرة',
  lesson: 'درس',
  revision: 'مراجعة',
  homework: 'واجب',
  exam: 'امتحان',
} as const

export const TASK_CATEGORY_LABELS = {
  study: 'مذاكرة',
  homework: 'واجب',
  revision: 'مراجعة',
  practice: 'تدريب',
  art: 'رسم',
  other: 'أخرى',
} as const

export const TASK_PRIORITY_LABELS = {
  urgent: 'عاجلة',
  high: 'عالية',
  medium: 'متوسطة',
  low: 'منخفضة',
} as const
/** Highest first — single source defined alongside the priority validation. */
export { TASK_PRIORITY_ORDER } from './taskPriority'

export const CHALLENGE_TRACK_LABELS = {
  sketch: 'اسكتش وتخطيط',
  lightShadow: 'ضوء وظل',
  colorPalette: 'بالِت ألوان',
  creative: 'تمرين إبداعي',
} as const

export const WEEKDAY_LABELS = [
  'الأحد',
  'الاثنين',
  'الثلاثاء',
  'الأربعاء',
  'الخميس',
  'الجمعة',
  'السبت',
] as const

export const WEEKDAY_SHORT = ['أحد', 'اثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'] as const

/* ------------------------------------------------------------------ */
/* Defaults                                                            */
/* ------------------------------------------------------------------ */

export const defaultSettings: Settings = {
  theme: 'light',
  workspaceTheme: 'dream',
  csAccent: 'blue',
  language: 'en',
  focusMinutes: 25,
  shortBreakMinutes: 5,
  longBreakMinutes: 15,
  longBreakEvery: 4,
  soundEnabled: true,
  customMotivation: '',
  reminders: [
    { id: 'rem_morning', label: 'Morning study — start with one page', time: '07:30', enabled: false },
    { id: 'rem_afternoon', label: 'Afternoon study — a short session', time: '14:00', enabled: false },
    { id: 'rem_evening', label: 'Evening task review', time: '20:00', enabled: false },
    { id: 'rem_studio', label: 'Studio time — 20-minute drawing', time: '21:30', enabled: false },
    { id: 'rem_break', label: 'Break between focus sessions', time: '17:00', enabled: false },
  ],
  quickNotes: [],
  habits: [],
  flashcards: [],
  expenses: [],
  monthlyBudget: 0,
  customTones: [],
  courses: [],
  automations: [],
  codingProblems: [],
  companyHub: {
    profile: {
      name: '',
      tagline: '',
      vision: '',
      industry: 'Technology / Software',
      stage: 'mvp',
      currency: 'EGP',
      monthlyRevenueTarget: 50000,
      cashReserve: 0,
    },
    okrs: [],
    projects: [],
    transactions: [],
    team: [],
    decisions: [],
  },
  notificationsOptIn: false,
  storage: 'local',
}

/** Starter drawing challenges — editable and deletable by the student. */
export const starterChallenges: Omit<DrawingChallenge, 'id' | 'createdAt' | 'updatedAt'>[] = [
  {
    title: 'اسكتش سريع من الحياة',
    brief: 'ارسمي أي حاجة قصادك في ١٥ دقيقة بدون ممحاية. الهدف مش الكمال، الهدف إن إيدك تتعوّد على الخط.',
    track: 'sketch',
    suggestedMinutes: 15,
    completed: false,
    completedAt: null,
  },
  {
    title: 'ضوء وظل على تفاحة',
    brief: 'حطي تفاحة تحت لمبة واحدة، وحددي مكان النور والظل ومنطقة الظل الذاتي. اشتغلي بالرصاص ٤B.',
    track: 'lightShadow',
    suggestedMinutes: 40,
    completed: false,
    completedAt: null,
  },
  {
    title: 'بالِت من صورة واحدة',
    brief: 'اختاري صورة عجبتك، وطلّعي منها ٥ ألوان أساسية واخلطيهم بالمية لحد ما توصلي لنفس الدرجة.',
    track: 'colorPalette',
    suggestedMinutes: 30,
    completed: false,
    completedAt: null,
  },
  {
    title: 'تمرين العين المقفولة',
    brief: 'اقفلي عينك وارسمي خط واحد متصل من غير ما تشيلي القلم من الورقة. كرريها ٥ مرات.',
    track: 'creative',
    suggestedMinutes: 20,
    completed: false,
    completedAt: null,
  },
]

export function createInitialData(): AppData {
  const stamp = nowIso()
  return {
    profile: {
      displayName: 'Artist',
      motto: '',
      journeyStart: stamp.slice(0, 10),
      avatarSeed: 'alhelm',
    },
    settings: { ...defaultSettings, reminders: defaultSettings.reminders.map((r) => ({ ...r })) },
    subjects: [],
    sessions: [],
    tasks: [],
    focusSessions: [],
    journal: [],
    goals: [],
    artworks: [],
    challenges: starterChallenges.map((challenge, index) => ({
      ...challenge,
      id: `chal_seed_${index}`,
      createdAt: stamp,
      updatedAt: stamp,
    })),
    letters: [],
    notifications: [],
    exams: [],
  }
}

/* ------------------------------------------------------------------ */
/* Snapshot merging (forward-compatible with Phase 2 payloads)         */
/* ------------------------------------------------------------------ */

/**
 * Keeps the reminder list aligned with the known reminder ids: user-edited
 * times/enabled flags are preserved, unknown ids are dropped, and reminders
 * added by a newer app version are appended (disabled, so nothing fires
 * without the user's choice). Never enabled-by-default on an upgrade.
 */
const VALID_REMINDER_TONES = new Set<ReminderTone>(['default', 'chime', 'bell', 'alarm', 'notification'])

/**
 * Normalises stored reminders while PRESERVING custom alarms, tones and dates.
 *
 * REPAIRED DEFECT: previously this function filtered strictly to the 5 seeded
 * `defaultSettings.reminders` ids and dropped `tone` + `date`, which wiped out
 * every user-created custom alarm on reload and reset chosen tones/dates.
 *
 * Now:
 *  - empty/absent stored arrays seed the 5 default reminders (disabled);
 *  - every valid stored reminder (seeded OR custom `alm_*`) is preserved along
 *    with its `tone` and one-off `date` (when present, never invented on legacy
 *    records that omitted them).
 */
export function hydrateReminders(stored: Settings['reminders'] | undefined | null): Settings['reminders'] {
  if (!Array.isArray(stored) || stored.length === 0) return defaultSettings.reminders.map((r) => ({ ...r }))
  const templateById = new Map(defaultSettings.reminders.map((r) => [r.id, r]))
  const seen = new Set<string>()
  const hydrated: Settings['reminders'] = []
  for (const item of stored) {
    if (!item || typeof item !== 'object' || typeof item.id !== 'string' || !item.id.trim()) continue
    if (seen.has(item.id)) continue
    seen.add(item.id)
    const template = templateById.get(item.id)
    const label = typeof item.label === 'string' && item.label.trim()
      ? item.label.trim().slice(0, 40)
      : template?.label ?? ''
    if (!label) continue
    const rawTime = String(item.time ?? '').trim()
    const timeMatch = /^(\d{1,2}):(\d{2})$/.exec(rawTime)
    const hours = timeMatch ? Number(timeMatch[1]) : -1
    const minutes = timeMatch ? Number(timeMatch[2]) : -1
    const validTime = hours >= 0 && hours <= 23 && minutes >= 0 && minutes <= 59
      ? `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`
      : template?.time ?? null
    if (!validTime) continue
    const tone = typeof item.tone === 'string' && (VALID_REMINDER_TONES.has(item.tone as ReminderTone) || /^custom:[a-zA-Z0-9_-]{2,64}$/.test(item.tone))
      ? (item.tone as ReminderTone)
      : undefined
    const date = typeof item.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.date.trim())
      ? item.date.trim()
      : item.date === null
        ? null
        : undefined
    hydrated.push({
      id: item.id,
      label,
      time: validTime,
      enabled: item.enabled === true,
      ...(tone !== undefined ? { tone } : {}),
      ...(date !== undefined ? { date } : {}),
    })
  }
  return hydrated.length > 0 ? hydrated : defaultSettings.reminders.map((r) => ({ ...r }))
}

function hydrateQuickNotes(stored: unknown): QuickNote[] {
  if (!Array.isArray(stored)) return []
  return stored
    .filter((item): item is QuickNote => Boolean(item) && typeof item === 'object' && typeof (item as QuickNote).id === 'string')
    .map((item) => ({
      id: item.id,
      title: typeof item.title === 'string' ? item.title.slice(0, 120) : '',
      body: typeof item.body === 'string' ? item.body.slice(0, 8000) : '',
      language: typeof item.language === 'string' ? item.language.slice(0, 24) : 'text',
      pinned: item.pinned === true,
      updatedAt: typeof item.updatedAt === 'string' ? item.updatedAt : nowIso(),
    }))
}

function hydrateHabits(stored: unknown): HabitItem[] {
  if (!Array.isArray(stored)) return []
  return stored
    .filter((item): item is HabitItem => Boolean(item) && typeof item === 'object' && typeof (item as HabitItem).id === 'string' && typeof (item as HabitItem).title === 'string' && Boolean((item as HabitItem).title.trim()))
    .map((item) => ({
      id: item.id,
      title: item.title.trim().slice(0, 80),
      completedDates: Array.isArray(item.completedDates)
        ? [...new Set(item.completedDates.filter((d): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)))]
        : [],
      createdAt: typeof item.createdAt === 'string' ? item.createdAt : nowIso(),
    }))
}

function hydrateWorkspaceTheme(value: unknown): WorkspaceTheme {
  return value === 'cs' ? 'cs' : 'dream'
}

function hydrateCsAccent(value: unknown): CsAccentPreset {
  return value === 'emerald' || value === 'cyan' || value === 'violet' || value === 'amber' ? value : 'blue'
}

function hydrateFlashcards(stored: unknown): FlashcardItem[] {
  if (!Array.isArray(stored)) return []
  return stored
    .filter((item): item is FlashcardItem => Boolean(item) && typeof item === 'object'
      && typeof (item as FlashcardItem).id === 'string'
      && typeof (item as FlashcardItem).front === 'string'
      && Boolean((item as FlashcardItem).front.trim()))
    .map((item) => ({
      id: item.id,
      deck: typeof item.deck === 'string' && item.deck.trim() ? item.deck.trim().slice(0, 48) : 'CS Core',
      front: item.front.trim().slice(0, 400),
      back: typeof item.back === 'string' ? item.back.trim().slice(0, 1200) : '',
      ease: Number.isFinite(Number(item.ease)) ? Math.max(1.3, Math.min(3.0, Number(item.ease))) : 2.5,
      intervalDays: Number.isFinite(Number(item.intervalDays)) ? Math.max(0, Math.round(Number(item.intervalDays))) : 0,
      nextReviewDate: typeof item.nextReviewDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.nextReviewDate)
        ? item.nextReviewDate
        : nowIso().slice(0, 10),
      reviews: Number.isFinite(Number(item.reviews)) ? Math.max(0, Math.round(Number(item.reviews))) : 0,
      createdAt: typeof item.createdAt === 'string' ? item.createdAt : nowIso(),
    }))
}

function hydrateExpenses(stored: unknown): ExpenseItem[] {
  if (!Array.isArray(stored)) return []
  return stored
    .filter((item): item is ExpenseItem => Boolean(item) && typeof item === 'object'
      && typeof (item as ExpenseItem).id === 'string'
      && Number.isFinite(Number((item as ExpenseItem).amount))
      && Number((item as ExpenseItem).amount) > 0)
    .map((item) => ({
      id: item.id,
      kind: item.kind === 'income' ? 'income' : 'expense',
      amount: Math.round(Number(item.amount) * 100) / 100,
      category: typeof item.category === 'string' && item.category.trim() ? item.category.trim().slice(0, 40) : 'general',
      note: typeof item.note === 'string' ? item.note.trim().slice(0, 140) : '',
      date: typeof item.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.date) ? item.date : nowIso().slice(0, 10),
      createdAt: typeof item.createdAt === 'string' ? item.createdAt : nowIso(),
    }))
}

function hydrateCustomTones(stored: unknown): CustomAlarmTone[] {
  if (!Array.isArray(stored)) return []
  return stored
    .filter((item): item is CustomAlarmTone => Boolean(item) && typeof item === 'object'
      && typeof (item as CustomAlarmTone).id === 'string'
      && typeof (item as CustomAlarmTone).name === 'string'
      && Boolean((item as CustomAlarmTone).name.trim()))
    .map((item) => ({
      id: item.id.trim().slice(0, 64),
      name: item.name.trim().slice(0, 80),
      mime: typeof item.mime === 'string' ? item.mime.slice(0, 64) : 'audio/mpeg',
      size: Number.isFinite(Number(item.size)) ? Math.max(0, Math.round(Number(item.size))) : 0,
      createdAt: typeof item.createdAt === 'string' ? item.createdAt : nowIso(),
    }))
}

function hydrateCourses(stored: unknown): CourseItem[] {
  if (!Array.isArray(stored)) return []
  return stored
    .filter((item): item is CourseItem => Boolean(item) && typeof item === 'object'
      && typeof (item as CourseItem).id === 'string'
      && typeof (item as CourseItem).title === 'string'
      && Boolean((item as CourseItem).title.trim()))
    .map((item) => ({
      id: item.id,
      title: item.title.trim().slice(0, 120),
      platform: typeof item.platform === 'string' && item.platform.trim() ? item.platform.trim().slice(0, 48) : 'Online',
      instructor: typeof item.instructor === 'string' ? item.instructor.trim().slice(0, 80) : '',
      url: typeof item.url === 'string' ? item.url.trim().slice(0, 400) : '',
      track: typeof item.track === 'string' && item.track.trim() ? item.track.trim().slice(0, 48) : 'CS Core',
      status: item.status === 'planned' || item.status === 'completed' ? item.status : 'active',
      notes: typeof item.notes === 'string' ? item.notes.slice(0, 2000) : '',
      lessons: Array.isArray(item.lessons)
        ? item.lessons
            .filter((l): l is CourseItem['lessons'][number] => Boolean(l) && typeof l === 'object' && typeof l.id === 'string' && typeof l.title === 'string' && Boolean(l.title.trim()))
            .map((l) => ({
              id: l.id,
              title: l.title.trim().slice(0, 140),
              completed: l.completed === true,
              ...(Number.isFinite(Number(l.durationMinutes)) && Number(l.durationMinutes) > 0 ? { durationMinutes: Math.round(Number(l.durationMinutes)) } : {}),
            }))
        : [],
      createdAt: typeof item.createdAt === 'string' ? item.createdAt : nowIso(),
      updatedAt: typeof item.updatedAt === 'string' ? item.updatedAt : nowIso(),
    }))
}

const VALID_TRIGGER_KINDS = new Set(['daily', 'weekly', 'interval', 'on_focus_complete', 'on_task_complete', 'on_app_open', 'manual'])

function hydrateAutomations(stored: unknown): AutomationRule[] {
  if (!Array.isArray(stored)) return []
  return stored
    .filter((item): item is AutomationRule => Boolean(item) && typeof item === 'object'
      && typeof (item as AutomationRule).id === 'string'
      && typeof (item as AutomationRule).name === 'string'
      && Boolean((item as AutomationRule).name.trim())
      && Boolean((item as AutomationRule).trigger)
      && VALID_TRIGGER_KINDS.has((item as AutomationRule).trigger.kind))
    .map((item) => ({
      id: item.id,
      name: item.name.trim().slice(0, 100),
      enabled: item.enabled !== false,
      trigger: {
        kind: item.trigger.kind,
        ...(typeof item.trigger.time === 'string' && /^\d{2}:\d{2}$/.test(item.trigger.time) ? { time: item.trigger.time } : {}),
        ...(Array.isArray(item.trigger.weekdays) ? { weekdays: item.trigger.weekdays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6) } : {}),
        ...(Number.isFinite(Number(item.trigger.intervalHours)) && Number(item.trigger.intervalHours) > 0 ? { intervalHours: Math.min(168, Math.max(1, Math.round(Number(item.trigger.intervalHours)))) } : {}),
      },
      actions: Array.isArray(item.actions) ? item.actions.filter((a) => Boolean(a) && typeof a === 'object' && typeof a.type === 'string') : [],
      lastRunAt: typeof item.lastRunAt === 'string' ? item.lastRunAt : null,
      runCount: Number.isFinite(Number(item.runCount)) ? Math.max(0, Math.round(Number(item.runCount))) : 0,
      createdAt: typeof item.createdAt === 'string' ? item.createdAt : nowIso(),
    }))
}

function hydrateCodingProblems(stored: unknown): CodingProblemItem[] {
  if (!Array.isArray(stored)) return []
  return stored
    .filter((item): item is CodingProblemItem => Boolean(item) && typeof item === 'object'
      && typeof (item as CodingProblemItem).id === 'string'
      && typeof (item as CodingProblemItem).title === 'string'
      && Boolean((item as CodingProblemItem).title.trim()))
    .map((item) => ({
      id: item.id,
      title: item.title.trim().slice(0, 120),
      platform: typeof item.platform === 'string' && item.platform.trim() ? item.platform.trim().slice(0, 40) : 'LeetCode',
      difficulty: item.difficulty === 'easy' || item.difficulty === 'hard' ? item.difficulty : 'medium',
      pattern: typeof item.pattern === 'string' ? item.pattern.trim().slice(0, 48) : 'General',
      complexity: typeof item.complexity === 'string' ? item.complexity.trim().slice(0, 48) : '',
      solved: item.solved === true,
      notes: typeof item.notes === 'string' ? item.notes.slice(0, 1500) : '',
      url: typeof item.url === 'string' ? item.url.trim().slice(0, 400) : '',
      updatedAt: typeof item.updatedAt === 'string' ? item.updatedAt : nowIso(),
    }))
}

/** Defaults for a task field that older records (or partial cloud rows) lack. */
export function hydrateTask<T extends { priority?: unknown; category?: unknown; estimatedMinutes?: unknown; dueTime?: unknown }>(task: T): T {
  // A null/garbage entry from a corrupted snapshot must never crash startup:
  // `{ ...null }` is legal but reading fields off it is not.
  if (!task || typeof task !== 'object') return task
  const priority = task.priority === 'urgent' || task.priority === 'high' || task.priority === 'medium' || task.priority === 'low' ? task.priority : 'medium'
  return {
    ...task,
    priority,
    category: typeof task.category === 'string' && task.category ? task.category : 'study',
    estimatedMinutes: Number.isFinite(Number(task.estimatedMinutes)) ? Number(task.estimatedMinutes) : 30,
    dueTime: typeof task.dueTime === 'string' ? task.dueTime : '',
  } as T
}

/**
 * True when at least one stored task still needs normalising.
 *
 * Hydration runs on every load and produces correct in-memory data, but unless
 * the upgraded record is written back, the *persisted* snapshot keeps the
 * legacy shape forever — so backup/export (which serialises the stored
 * snapshot) could omit a priority, and every launch would re-normalise from
 * scratch. This predicate lets the store write back exactly once, only when
 * something is genuinely stale, so a fully-normalised snapshot is never
 * rewritten (no needless writes, no churn on newer data).
 *
 * It is deliberately conservative: it reports `true` for a malformed entry so
 * the caller re-saves the hydrated (repaired) form.
 */
export function needsTaskNormalization(stored: Partial<AppData> | null | undefined): boolean {
  const tasks = stored?.tasks
  if (!Array.isArray(tasks)) return false // nothing stored yet: nothing to migrate
  return tasks.some((task) => {
    if (!task || typeof task !== 'object') return true
    const t = task as { priority?: unknown; category?: unknown; estimatedMinutes?: unknown; dueTime?: unknown }
    const priorityOk = t.priority === 'urgent' || t.priority === 'high' || t.priority === 'medium' || t.priority === 'low'
    const categoryOk = typeof t.category === 'string' && t.category.length > 0
    const minutesOk = Number.isFinite(Number(t.estimatedMinutes))
    const dueTimeOk = typeof t.dueTime === 'string'
    return !(priorityOk && categoryOk && minutesOk && dueTimeOk)
  })
}

/**
 * Whether the snapshot holds real user content (not just seed records).
 *
 * Used by the launch gate to protect returning users: someone upgrading the app
 * with local data must never be sent back through the first-launch screen.
 * Seeded starter challenges are initialisation records, not user content.
 */
export function hasStoredUserContent(data: AppData | null | undefined): boolean {
  if (!data) return false
  const userChallenges = (data.challenges ?? []).filter((challenge) => !challenge.id.startsWith('chal_seed_'))
  return (data.subjects?.length ?? 0) + (data.tasks?.length ?? 0) + (data.sessions?.length ?? 0) +
    (data.exams?.length ?? 0) + (data.journal?.length ?? 0) + (data.artworks?.length ?? 0) +
    (data.goals?.length ?? 0) + (data.letters?.length ?? 0) + userChallenges.length > 0
}

/** Fills missing slices of a stored snapshot so older local data still loads. */
function hydrateCompanyHub(stored: unknown): CompanyHubData {
  const fallback: CompanyHubData = {
    profile: { ...defaultSettings.companyHub!.profile },
    okrs: [],
    projects: [],
    transactions: [],
    team: [],
    decisions: [],
  }
  if (!stored || typeof stored !== 'object') return fallback
  const rec = stored as Partial<CompanyHubData>
  const p = rec.profile && typeof rec.profile === 'object' ? rec.profile : fallback.profile
  const validStages = new Set<CompanyStage>(['idea', 'mvp', 'traction', 'growth', 'scale'])
  const validCurrencies = new Set(['EGP', 'USD', 'SAR', 'EUR'])

  const okrs: CompanyOkr[] = Array.isArray(rec.okrs)
    ? rec.okrs
        .filter((o): o is CompanyOkr => Boolean(o && typeof o === 'object' && typeof o.id === 'string' && typeof o.title === 'string' && o.title.trim()))
        .map((o) => ({
          id: o.id,
          title: o.title.trim().slice(0, 140),
          quarter: typeof o.quarter === 'string' && o.quarter.trim() ? o.quarter.trim().slice(0, 16) : 'Q1',
          category: ['product', 'growth', 'revenue', 'team', 'ops'].includes(o.category) ? o.category : 'growth',
          priority: ['urgent', 'high', 'medium', 'low'].includes(o.priority) ? o.priority : 'high',
          owner: typeof o.owner === 'string' ? o.owner.trim().slice(0, 60) : '',
          targetDate: typeof o.targetDate === 'string' ? o.targetDate.slice(0, 16) : '',
          keyResults: Array.isArray(o.keyResults)
            ? o.keyResults
                .filter((kr) => kr && typeof kr === 'object' && typeof kr.id === 'string' && typeof kr.title === 'string')
                .map((kr) => ({
                  id: kr.id,
                  title: kr.title.trim().slice(0, 120),
                  current: Number.isFinite(Number(kr.current)) ? Math.max(0, Number(kr.current)) : 0,
                  target: Number.isFinite(Number(kr.target)) && Number(kr.target) > 0 ? Number(kr.target) : 100,
                  unit: typeof kr.unit === 'string' ? kr.unit.slice(0, 20) : '%',
                }))
            : [],
          progress: Number.isFinite(Number(o.progress)) ? Math.max(0, Math.min(100, Math.round(Number(o.progress)))) : 0,
          status: o.status === 'done' || o.status === 'at_risk' ? o.status : 'on_track',
          createdAt: typeof o.createdAt === 'string' ? o.createdAt : nowIso(),
        }))
    : []

  const projects: CompanyProject[] = Array.isArray(rec.projects)
    ? rec.projects
        .filter((pr): pr is CompanyProject => Boolean(pr && typeof pr === 'object' && typeof pr.id === 'string' && typeof pr.name === 'string' && pr.name.trim()))
        .map((pr) => ({
          id: pr.id,
          name: pr.name.trim().slice(0, 120),
          client: typeof pr.client === 'string' ? pr.client.trim().slice(0, 100) : '',
          status: ['lead', 'active', 'review', 'delivered'].includes(pr.status) ? pr.status : 'active',
          value: Number.isFinite(Number(pr.value)) && Number(pr.value) >= 0 ? Math.round(Number(pr.value) * 100) / 100 : 0,
          progress: Number.isFinite(Number(pr.progress)) ? Math.max(0, Math.min(100, Math.round(Number(pr.progress)))) : 0,
          deadline: typeof pr.deadline === 'string' ? pr.deadline.slice(0, 16) : '',
          contactPhone: typeof pr.contactPhone === 'string' ? pr.contactPhone.trim().slice(0, 40) : '',
          contactEmail: typeof pr.contactEmail === 'string' ? pr.contactEmail.trim().slice(0, 120) : '',
          notes: typeof pr.notes === 'string' ? pr.notes.slice(0, 500) : '',
          createdAt: typeof pr.createdAt === 'string' ? pr.createdAt : nowIso(),
        }))
    : []

  const transactions: CompanyTransaction[] = Array.isArray(rec.transactions)
    ? rec.transactions
        .filter((tx): tx is CompanyTransaction => Boolean(tx && typeof tx === 'object' && typeof tx.id === 'string' && Number(tx.amount) > 0))
        .map((tx) => ({
          id: tx.id,
          kind: tx.kind === 'revenue' ? 'revenue' : 'expense',
          amount: Math.round(Number(tx.amount) * 100) / 100,
          category: typeof tx.category === 'string' && tx.category.trim() ? tx.category.trim().slice(0, 48) : 'General',
          note: typeof tx.note === 'string' ? tx.note.trim().slice(0, 160) : '',
          date: typeof tx.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(tx.date) ? tx.date : nowIso().slice(0, 10),
          createdAt: typeof tx.createdAt === 'string' ? tx.createdAt : nowIso(),
        }))
    : []

  const team: CompanyTeamMember[] = Array.isArray(rec.team)
    ? rec.team
        .filter((m): m is CompanyTeamMember => Boolean(m && typeof m === 'object' && typeof m.id === 'string' && typeof m.name === 'string' && m.name.trim()))
        .map((m) => ({
          id: m.id,
          name: m.name.trim().slice(0, 80),
          role: typeof m.role === 'string' ? m.role.trim().slice(0, 80) : '',
          phone: typeof m.phone === 'string' ? m.phone.trim().slice(0, 40) : '',
          email: typeof m.email === 'string' ? m.email.trim().slice(0, 120) : '',
          notes: typeof m.notes === 'string' ? m.notes.slice(0, 240) : '',
        }))
    : []

  const decisions: CompanyDecision[] = Array.isArray(rec.decisions)
    ? rec.decisions
        .filter((d): d is CompanyDecision => Boolean(d && typeof d === 'object' && typeof d.id === 'string' && typeof d.title === 'string' && d.title.trim()))
        .map((d) => ({
          id: d.id,
          title: d.title.trim().slice(0, 140),
          rationale: typeof d.rationale === 'string' ? d.rationale.slice(0, 500) : '',
          status: d.status === 'reviewing' || d.status === 'done' ? d.status : 'decided',
          date: typeof d.date === 'string' ? d.date.slice(0, 16) : nowIso().slice(0, 10),
        }))
    : []

  return {
    profile: {
      name: typeof p.name === 'string' ? p.name.slice(0, 80) : '',
      tagline: typeof p.tagline === 'string' ? p.tagline.slice(0, 140) : '',
      vision: typeof p.vision === 'string' ? p.vision.slice(0, 400) : '',
      industry: typeof p.industry === 'string' ? p.industry.slice(0, 80) : 'Technology / Software',
      stage: validStages.has(p.stage as CompanyStage) ? (p.stage as CompanyStage) : 'mvp',
      currency: validCurrencies.has(p.currency as string) ? (p.currency as 'EGP' | 'USD' | 'SAR' | 'EUR') : 'EGP',
      monthlyRevenueTarget: Number.isFinite(Number(p.monthlyRevenueTarget)) && Number(p.monthlyRevenueTarget) >= 0 ? Number(p.monthlyRevenueTarget) : 50000,
      cashReserve: Number.isFinite(Number(p.cashReserve)) && Number(p.cashReserve) >= 0 ? Number(p.cashReserve) : 0,
    },
    okrs,
    projects,
    transactions,
    team,
    decisions,
  }
}

export function hydrateData(stored: Partial<AppData> | null): AppData {
  const base = createInitialData()
  if (!stored) return base
  return {
    profile: { ...base.profile, ...(stored.profile ?? {}) },
    settings: {
      ...base.settings,
      ...(stored.settings ?? {}),
      storage: stored.settings?.storage === 'cloud' ? 'cloud' : 'local',
      language: stored.settings?.language === 'ar' ? 'ar' : 'en',
      theme: stored.settings?.theme === 'dark' || stored.settings?.theme === 'system' ? stored.settings.theme : 'light',
      workspaceTheme: hydrateWorkspaceTheme(stored.settings?.workspaceTheme),
      csAccent: hydrateCsAccent(stored.settings?.csAccent),
      notificationsOptIn: stored.settings?.notificationsOptIn === true,
      reminders: hydrateReminders(stored.settings?.reminders),
      quickNotes: hydrateQuickNotes(stored.settings?.quickNotes),
      habits: hydrateHabits(stored.settings?.habits),
      flashcards: hydrateFlashcards(stored.settings?.flashcards),
      expenses: hydrateExpenses(stored.settings?.expenses),
      monthlyBudget: Number.isFinite(Number(stored.settings?.monthlyBudget)) && Number(stored.settings?.monthlyBudget) >= 0
        ? Number(stored.settings?.monthlyBudget)
        : 0,
      customTones: hydrateCustomTones(stored.settings?.customTones),
      courses: hydrateCourses(stored.settings?.courses),
      automations: hydrateAutomations(stored.settings?.automations),
      codingProblems: hydrateCodingProblems(stored.settings?.codingProblems),
      companyHub: hydrateCompanyHub(stored.settings?.companyHub),
    },
    subjects: (stored.subjects ?? base.subjects).map((subject) => {
      // `name_key` is derived and owned by the database. It is stripped here so
      // it can never leak into application state, exports, or a later write
      // (which would make the key client-authoritative again). A malformed
      // entry is passed through untouched and repaired elsewhere.
      if (!subject || typeof subject !== 'object') return subject
      const copy: Record<string, unknown> = { ...(subject as unknown as Record<string, unknown>) }
      delete copy.name_key
      return copy as unknown as Subject
    }),
    sessions: stored.sessions ?? base.sessions,
    tasks: (stored.tasks ?? base.tasks).map(hydrateTask),
    focusSessions: stored.focusSessions ?? base.focusSessions,
    journal: stored.journal ?? base.journal,
    goals: stored.goals ?? base.goals,
    artworks: stored.artworks ?? base.artworks,
    challenges: stored.challenges ?? base.challenges,
    letters: stored.letters ?? base.letters,
    notifications: stored.notifications ?? base.notifications,
    exams: stored.exams ?? base.exams,
  }
}
