/**
 * الحُلم — shared domain contracts.
 *
 * These types are the single source of truth for both the local persistence
 * adapter and the Supabase tables. Keep field names aligned with the database
 * columns (camelCase in TS, snake_case in SQL — the mapping lives in the
 * repositories, never in components).
 */

/* ------------------------------------------------------------------ */
/* Identifiers                                                         */
/* ------------------------------------------------------------------ */

export type Id = string

export interface Timestamped {
  createdAt: string
  updatedAt: string
}

export type Entity<T> = T & { id: Id } & Timestamped

/* ------------------------------------------------------------------ */
/* Profile & preferences                                               */
/* ------------------------------------------------------------------ */

export type ThemePreference = 'light' | 'dark' | 'system'
export type WorkspaceTheme = 'dream' | 'cs'
export type CsAccentPreset = 'blue' | 'emerald' | 'cyan' | 'violet' | 'amber'
export type LanguagePreference = 'en' | 'ar'

export interface FlashcardItem {
  id: Id
  deck: string
  front: string
  back: string
  ease: number
  intervalDays: number
  /** YYYY-MM-DD next scheduled review date. */
  nextReviewDate: string
  reviews: number
  createdAt: string
}

export interface ExpenseItem {
  id: Id
  kind: 'expense' | 'income'
  amount: number
  category: string
  note: string
  /** YYYY-MM-DD */
  date: string
  createdAt: string
}

export interface QuickNote {
  id: Id
  title: string
  body: string
  /** Optional language tag for code snippets (e.g. 'ts', 'py', 'sql', 'text'). */
  language?: string
  pinned?: boolean
  updatedAt: string
}

export interface HabitItem {
  id: Id
  title: string
  /** ISO dates (`YYYY-MM-DD`) when this habit was completed. */
  completedDates: string[]
  createdAt: string
}

export interface CustomAlarmTone {
  id: Id
  name: string
  mime: string
  size: number
  createdAt: string
}

export interface CourseLesson {
  id: Id
  title: string
  completed: boolean
  durationMinutes?: number
}

export interface CourseItem {
  id: Id
  title: string
  platform: string
  instructor: string
  url: string
  track: string
  status: 'active' | 'planned' | 'completed'
  notes: string
  lessons: CourseLesson[]
  createdAt: string
  updatedAt: string
}

export interface AutomationTrigger {
  kind: 'daily' | 'weekly' | 'interval' | 'on_focus_complete' | 'on_task_complete' | 'on_app_open' | 'manual'
  /** HH:mm for daily / weekly triggers */
  time?: string
  /** 0..6 (Sun..Sat) for weekly triggers */
  weekdays?: number[]
  /** Hours between runs for interval triggers */
  intervalHours?: number
}

export type AutomationAction =
  | { type: 'create_task'; title: string; priority?: TaskPriority; estimatedMinutes?: number }
  | { type: 'start_focus'; minutes?: number; ambient?: 'off' | 'rain' | 'brown' | 'lofi' | 'gamma40' }
  | { type: 'toggle_habit'; title: string }
  | { type: 'notify'; title: string; body: string }
  | { type: 'switch_theme'; workspaceTheme?: WorkspaceTheme; theme?: ThemePreference; csAccent?: CsAccentPreset }
  | { type: 'log_expense'; amount: number; category: string; note?: string }
  | { type: 'create_journal'; title: string; body: string }

export interface AutomationRule {
  id: Id
  name: string
  enabled: boolean
  trigger: AutomationTrigger
  actions: AutomationAction[]
  lastRunAt: string | null
  runCount: number
  createdAt: string
}

export interface CodingProblemItem {
  id: Id
  title: string
  platform: string
  difficulty: 'easy' | 'medium' | 'hard'
  pattern: string
  complexity: string
  solved: boolean
  notes: string
  url: string
  updatedAt: string
}

export interface Profile {
  displayName: string
  /** Optional short self-description shown on the dream board. */
  motto: string
  /** ISO date the student started preparing, used for streak copy. */
  journeyStart: string
  avatarSeed: string
}

export interface ReminderPreference {
  id: Id
  label: string
  /** HH:mm in 24h format, Egypt local time. */
  time: string
  enabled: boolean
  /**
   * Chosen alarm tone. `null`/absent means the device default, which is what
   * every existing reminder has — so old data keeps working unchanged.
   */
  tone?: ReminderTone | null
  /**
   * Optional one-off date (`YYYY-MM-DD`). Absent means "every day", which is
   * how all pre-existing reminders behave, so this field is purely additive.
   * A dated alarm disables itself after it fires rather than ringing daily.
   */
  date?: string | null
}

/**
 * Built-in alarm tones.
 *
 * These map to Android notification-channel sounds. Only tones shipped WITH the
 * OS are used (`content://settings/system/...`), which means no copyrighted
 * audio is bundled or redistributed — the licensing question does not arise.
 * `default` uses whatever tone the user selected in Android settings.
 */
export type ReminderTone = 'default' | 'chime' | 'bell' | 'alarm' | 'notification' | `custom:${string}`

export interface Settings {
  theme: ThemePreference
  /** Visual & domain workspace theme: 'dream' (Fine Arts / classic) or 'cs' (CS & Tech Pro). */
  workspaceTheme?: WorkspaceTheme
  /** Accent color preset for the CS & Tech Pro theme. */
  csAccent?: CsAccentPreset
  language: LanguagePreference
  /** Focus block length in minutes. */
  focusMinutes: number
  /** Short break length in minutes. */
  shortBreakMinutes: number
  /** Long break length in minutes. */
  longBreakMinutes: number
  /** How many focus blocks before a long break. */
  longBreakEvery: number
  soundEnabled: boolean
  customMotivation: string
  /** Whether the student opted in to announcement notifications. */
  notificationsOptIn: boolean
  reminders: ReminderPreference[]
  /** Optional quick notes / code snippets (Tools Hub). Stored inside preferences JSONB. */
  quickNotes?: QuickNote[]
  /** Optional daily habit tracker entries (Tools Hub). Stored inside preferences JSONB. */
  habits?: HabitItem[]
  /** Optional spaced-repetition flashcards (Tools Hub). */
  flashcards?: FlashcardItem[]
  /** Optional personal expense/income entries (Tools Hub). */
  expenses?: ExpenseItem[]
  /** Optional monthly spending budget target (0 = unset). */
  monthlyBudget?: number
  /** Optional metadata for user-uploaded custom alarm ringtones (audio blob stored in IndexedDB). */
  customTones?: CustomAlarmTone[]
  /** Optional Courses & Learning Hub records. */
  courses?: CourseItem[]
  /** Optional recurring Automation rules & workflows. */
  automations?: AutomationRule[]
  /** Optional Coding Drills / LeetCode tracker records. */
  codingProblems?: CodingProblemItem[]
  /** Optional Founder / Company Hub workspace (CS Pro theme). */
  companyHub?: CompanyHubData
  /** Whether these preferences currently live locally or in the cloud. */
  storage: 'local' | 'cloud'
}

export type CompanyStage = 'idea' | 'mvp' | 'traction' | 'growth' | 'scale'

export interface CompanyProfile {
  name: string
  tagline: string
  vision: string
  industry: string
  stage: CompanyStage
  currency: 'EGP' | 'USD' | 'SAR' | 'EUR'
  monthlyRevenueTarget: number
  cashReserve: number
}

export interface CompanyKeyResult {
  id: Id
  title: string
  current: number
  target: number
  unit: string
}

export interface CompanyOkr {
  id: Id
  title: string
  quarter: string
  category: 'product' | 'growth' | 'revenue' | 'team' | 'ops'
  priority: 'urgent' | 'high' | 'medium' | 'low'
  owner: string
  targetDate: string
  keyResults: CompanyKeyResult[]
  progress: number
  status: 'on_track' | 'at_risk' | 'done'
  createdAt: string
}

export type CompanyProjectStatus = 'lead' | 'active' | 'review' | 'delivered'

export interface CompanyProject {
  id: Id
  name: string
  client: string
  status: CompanyProjectStatus
  value: number
  progress: number
  deadline: string
  contactPhone?: string
  contactEmail?: string
  notes: string
  createdAt: string
}

export interface CompanyTransaction {
  id: Id
  kind: 'revenue' | 'expense'
  amount: number
  category: string
  note: string
  date: string
  createdAt: string
}

export interface CompanyTeamMember {
  id: Id
  name: string
  role: string
  phone?: string
  email?: string
  notes?: string
}

export interface CompanyDecision {
  id: Id
  title: string
  rationale: string
  status: 'decided' | 'reviewing' | 'done'
  date: string
}

export interface CompanyHubData {
  profile: CompanyProfile
  okrs: CompanyOkr[]
  projects: CompanyProject[]
  transactions: CompanyTransaction[]
  team: CompanyTeamMember[]
  decisions: CompanyDecision[]
}

/* ------------------------------------------------------------------ */
/* Subjects                                                            */
/* ------------------------------------------------------------------ */

export interface Subject extends Timestamped {
  id: Id
  name: string
  /** Design-token colour key, resolved through `subjectColors`. */
  color: SubjectColorKey
  notes: string
  /** Weekly study target in minutes. 0 means "no target". */
  weeklyTargetMinutes: number
  archived: boolean
}

export type SubjectColorKey =
  | 'terracotta'
  | 'sage'
  | 'blush'
  | 'dustyBlue'
  | 'beige'
  | 'charcoal'
  | 'amber'
  | 'plum'

/* ------------------------------------------------------------------ */
/* Study sessions                                                      */
/* ------------------------------------------------------------------ */

export type SessionType = 'study' | 'lesson' | 'revision' | 'homework' | 'exam'

export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6 // Sunday-first, Egypt convention

export interface StudySession extends Timestamped {
  id: Id
  title: string
  subjectId: Id | null
  /** 'weekly' repeats every `weekday`; 'once' happens on `date`. */
  recurrence: 'weekly' | 'once'
  weekday: Weekday
  /** yyyy-mm-dd, only meaningful when recurrence is 'once'. */
  date: string
  /** HH:mm */
  startTime: string
  /** HH:mm, must be strictly after startTime. */
  endTime: string
  type: SessionType
  notes: string
}

/* ------------------------------------------------------------------ */
/* Tasks                                                               */
/* ------------------------------------------------------------------ */

/**
 * Task priority. `urgent` is the top level; existing records without a value
 * default to `medium` (see hydrateTask). Persisted in localStorage, backups,
 * the cloud `tasks.priority` column and the admin/edge contracts.
 */
export type TaskPriority = 'urgent' | 'high' | 'medium' | 'low'

export type TaskCategory =
  | 'study'
  | 'homework'
  | 'revision'
  | 'practice'
  | 'art'
  | 'other'

export interface Task extends Timestamped {
  id: Id
  title: string
  description: string
  subjectId: Id | null
  /** yyyy-mm-dd */
  dueDate: string
  /** HH:mm or '' when no specific time. */
  dueTime: string
  priority: TaskPriority
  category: TaskCategory
  /** Estimated effort in minutes. */
  estimatedMinutes: number
  completed: boolean
  completedAt: string | null
}

/* ------------------------------------------------------------------ */
/* Focus sessions                                                      */
/* ------------------------------------------------------------------ */

export type FocusSessionKind = 'focus' | 'shortBreak' | 'longBreak'

export interface FocusSession extends Timestamped {
  id: Id
  subjectId: Id | null
  taskId: Id | null
  kind: FocusSessionKind
  /** Planned length in minutes. */
  plannedMinutes: number
  /** Actually elapsed minutes. Only ever written when a block completes. */
  actualMinutes: number
  /** yyyy-mm-dd */
  date: string
  completedAt: string
}

/* ------------------------------------------------------------------ */
/* Journal                                                             */
/* ------------------------------------------------------------------ */

export interface JournalEntry extends Timestamped {
  id: Id
  title: string
  body: string
  /** Free-form mood tag chosen by the student. */
  mood: string
  /** yyyy-mm-dd */
  date: string
  pinned: boolean
}

/* ------------------------------------------------------------------ */
/* Dream studio                                                        */
/* ------------------------------------------------------------------ */

export interface ArtisticGoal extends Timestamped {
  id: Id
  title: string
  description: string
  /** yyyy-mm-dd or '' when the goal is open-ended. */
  targetDate: string
  completed: boolean
  completedAt: string | null
}

export interface Artwork extends Timestamped {
  id: Id
  title: string
  description: string
  medium: string
  /** yyyy-mm-dd */
  date: string
  /**
   * Object URL / data URL produced by the upload service, or a Supabase
   * Storage public URL — the shape of the field stays identical so no UI
   * code has to change.
   */
  imageUrl: string
  imagePath: string | null
  /** How a drawing was made. Drives the studio restore path. */
  imageData?: string
  /** Paper style used when the drawing was made (studio restore). */
  paper?: 'white' | 'cream' | 'grid' | 'dots' | 'blueprint'
  /** Serialised vector stroke model (JSON) so drawings can be edited again. */
  drawing?: string
  /** Where the artwork came from: drawn in-app, camera photo, or imported file. */
  source?: 'drawn' | 'photo' | 'imported'
  /** Category key (see ART_CATEGORIES). Empty string = uncategorised. */
  category?: string
  /** Multiple free-form tags. */
  tags?: string[]
  favorite?: boolean
}

export type DrawingChallengeTrack =
  | 'sketch'
  | 'lightShadow'
  | 'colorPalette'
  | 'creative'

export interface DrawingChallenge extends Timestamped {
  id: Id
  title: string
  brief: string
  track: DrawingChallengeTrack
  /** Minutes suggested for the exercise. */
  suggestedMinutes: number
  completed: boolean
  completedAt: string | null
}

export interface FutureLetter extends Timestamped {
  id: Id
  title: string
  body: string
  /** yyyy-mm-dd the letter should be revisited. */
  openOn: string
}

/* ------------------------------------------------------------------ */
/* Notifications                                                       */
/* ------------------------------------------------------------------ */

export type AppNotificationKind =
  | 'session'
  | 'task'
  | 'focus'
  | 'goal'
  | 'system'
  | 'dream'
  | 'alarm'
  | 'announcement'

export interface AppNotification extends Timestamped {
  id: Id
  kind: AppNotificationKind
  title: string
  body: string
  /** ISO datetime the notification was raised. */
  at: string
  read: boolean
}

export interface ExamDate extends Timestamped {
  id: Id
  title: string
  subjectId: Id | null
  examAt: string
  timezone: string
  notes: string
}

/* ------------------------------------------------------------------ */
/* Whole-state snapshot (used by the persistence adapter)              */
/* ------------------------------------------------------------------ */

export interface AppData {
  profile: Profile
  settings: Settings
  subjects: Subject[]
  sessions: StudySession[]
  tasks: Task[]
  focusSessions: FocusSession[]
  journal: JournalEntry[]
  goals: ArtisticGoal[]
  artworks: Artwork[]
  challenges: DrawingChallenge[]
  letters: FutureLetter[]
  notifications: AppNotification[]
  exams: ExamDate[]
}

export type CollectionKey = Exclude<keyof AppData, 'profile' | 'settings'>
