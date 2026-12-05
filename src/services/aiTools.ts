import { todayKey } from './date'
import {
  clearNotifications,
  createAlarm,
  createExam,
  createExpense,
  createFlashcard,
  createGoal,
  createHabit,
  createJournalEntry,
  createQuickNote,
  createSession,
  createSubject,
  createTask,
  deleteAlarm,
  deleteTask,
  getState,
  markAllNotificationsRead,
  setMonthlyBudget,
  setTaskCompleted,
  toggleHabitDate,
  updateAlarm,
  updateProfile,
  updateSettings,
  updateTask,
} from './store'
import { computeProductivityAnalytics } from './analytics'
import { lookupCsKnowledge } from './aiKnowledge'
import { syncReminders } from './reminders'
import {
  getFocusSnapshot,
  pauseFocusTimer,
  resetFocusTimer,
  setFocusAmbient,
  startFocusTimer,
  type FocusKind,
} from './focusTimer'
import { convertNumberBase, evaluateExpression, type NumberBase } from './csTools'
import { getAdminOverview, sendAnnouncement } from './edge/admin'
import { getAdminGateState } from './edge/adminGate'
import type { AmbientKind } from './ambientAudio'
import type { CsAccentPreset, ReminderTone, SessionType, SubjectColorKey, TaskCategory, TaskPriority, Weekday } from '../types'

/**
 * Full-access AI Agent Tool Registry.
 *
 * Every action executes through the app's canonical store/services (so local
 * persistence, Supabase sync, pending queues, validation, and RLS boundaries
 * remain 100% intact). Sensitive/destructive actions require explicit user
 * confirmation before execution.
 */

export interface ToolParamSchema {
  type: 'string' | 'number' | 'boolean'
  description: string
  enum?: string[]
}

export interface AgentToolDef {
  name: string
  description: string
  sensitive?: boolean
  parameters: {
    type: 'object'
    properties: Record<string, ToolParamSchema>
    required?: string[]
  }
}

export interface ToolExecutionRecord {
  tool: string
  summary: string
  ok: boolean
  data?: unknown
}

export interface PendingToolConfirmation {
  id: string
  tool: string
  args: Record<string, unknown>
  description: string
}

export type ToolExecOutcome =
  | { status: 'done'; record: ToolExecutionRecord }
  | { status: 'needs_confirmation'; pending: PendingToolConfirmation }

export const AI_TOOL_DEFS: AgentToolDef[] = [
  {
    name: 'get_app_summary',
    description: 'Read a complete snapshot of the user app state: profile, active theme, tasks, subjects, schedule, exams, alarms, focus timer, quick notes, habits, and unread notifications.',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'list_tasks',
    description: 'List tasks filtered by status (all, open, completed, today, overdue).',
    parameters: {
      type: 'object',
      properties: {
        filter: { type: 'string', description: 'Task filter', enum: ['all', 'open', 'completed', 'today', 'overdue'] },
      },
    },
  },
  {
    name: 'create_task',
    description: 'Create a new task in My Tasks.',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Short clear task title' },
        description: { type: 'string', description: 'Optional details' },
        dueDate: { type: 'string', description: 'YYYY-MM-DD (defaults to today)' },
        dueTime: { type: 'string', description: 'Optional HH:mm 24h time' },
        priority: { type: 'string', description: 'Priority level', enum: ['urgent', 'high', 'medium', 'low'] },
        category: { type: 'string', description: 'Task category', enum: ['study', 'homework', 'revision', 'practice', 'art', 'other'] },
        estimatedMinutes: { type: 'number', description: 'Estimated duration in minutes' },
        subjectName: { type: 'string', description: 'Optional subject name to attach' },
      },
      required: ['title'],
    },
  },
  {
    name: 'complete_task',
    description: 'Mark a task completed or reopen it, matching by id or title.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Task id or part of the task title' },
        completed: { type: 'boolean', description: 'true to complete, false to reopen' },
      },
      required: ['query'],
    },
  },
  {
    name: 'update_task',
    description: 'Edit an existing task matched by id or title.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Task id or title substring' },
        title: { type: 'string', description: 'New title' },
        dueDate: { type: 'string', description: 'New YYYY-MM-DD due date' },
        dueTime: { type: 'string', description: 'New HH:mm time' },
        priority: { type: 'string', description: 'New priority', enum: ['urgent', 'high', 'medium', 'low'] },
      },
      required: ['query'],
    },
  },
  {
    name: 'delete_task',
    description: 'Delete a task by id or title (requires confirmation).',
    sensitive: true,
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Task id or title substring' },
      },
      required: ['query'],
    },
  },
  {
    name: 'create_subject',
    description: 'Add a new study/work subject or course.',
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Subject or course name' },
        weeklyTargetMinutes: { type: 'number', description: 'Weekly target minutes (optional)' },
        color: { type: 'string', description: 'Color token', enum: ['terracotta', 'sage', 'blush', 'dustyBlue', 'beige', 'charcoal', 'amber', 'plum'] },
      },
      required: ['name'],
    },
  },
  {
    name: 'create_session',
    description: 'Add a study or work session to the schedule.',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Session title' },
        weekday: { type: 'number', description: '0=Sun, 1=Mon, 2=Tue, 3=Wed, 4=Thu, 5=Fri, 6=Sat' },
        startTime: { type: 'string', description: 'HH:mm 24h start time' },
        endTime: { type: 'string', description: 'HH:mm 24h end time (must be after startTime)' },
        recurrence: { type: 'string', description: 'weekly or once', enum: ['weekly', 'once'] },
        date: { type: 'string', description: 'YYYY-MM-DD (required when recurrence is once)' },
        type: { type: 'string', description: 'Session type', enum: ['study', 'lesson', 'revision', 'homework', 'exam'] },
      },
      required: ['title', 'startTime', 'endTime'],
    },
  },
  {
    name: 'create_exam',
    description: 'Add an exam or major deadline countdown.',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Exam or deadline title' },
        date: { type: 'string', description: 'YYYY-MM-DD date' },
        time: { type: 'string', description: 'Optional HH:mm time (defaults to 09:00)' },
        notes: { type: 'string', description: 'Optional notes' },
      },
      required: ['title', 'date'],
    },
  },
  {
    name: 'create_alarm',
    description: 'Create and enable an alarm / reminder (daily or one-off dated) and sync device schedules.',
    parameters: {
      type: 'object',
      properties: {
        label: { type: 'string', description: 'Alarm name (max 40 chars)' },
        time: { type: 'string', description: 'HH:mm 24h time' },
        date: { type: 'string', description: 'Optional YYYY-MM-DD for one-off alarm; omit for daily repeat' },
        tone: { type: 'string', description: 'Alarm sound', enum: ['default', 'chime', 'bell', 'alarm', 'notification'] },
      },
      required: ['label', 'time'],
    },
  },
  {
    name: 'toggle_alarm',
    description: 'Enable or disable an existing alarm by id or name.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Alarm id or name substring' },
        enabled: { type: 'boolean', description: 'true to turn on, false to turn off' },
      },
      required: ['query', 'enabled'],
    },
  },
  {
    name: 'delete_alarm',
    description: 'Delete an alarm by id or name (requires confirmation).',
    sensitive: true,
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Alarm id or name substring' },
      },
      required: ['query'],
    },
  },
  {
    name: 'control_focus_timer',
    description: 'Start, pause, or reset the Focus/Pomodoro timer and optionally set ambient sound.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', description: 'Timer action', enum: ['start', 'pause', 'reset'] },
        kind: { type: 'string', description: 'Mode', enum: ['focus', 'shortBreak', 'longBreak'] },
        minutes: { type: 'number', description: 'Optional duration in minutes (1..120)' },
        ambient: { type: 'string', description: 'Optional ambient focus sound', enum: ['off', 'rain', 'brown', 'lofi'] },
      },
      required: ['action'],
    },
  },
  {
    name: 'create_quick_note',
    description: 'Save a quick note or code snippet in Tools Hub.',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Note title' },
        body: { type: 'string', description: 'Note body or code snippet' },
        language: { type: 'string', description: 'text, ts, py, cpp, sql, bash, json' },
      },
      required: ['title', 'body'],
    },
  },
  {
    name: 'manage_habit',
    description: 'Create a daily habit or toggle today check-off for an existing habit.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', description: 'create or toggle_today', enum: ['create', 'toggle_today'] },
        title: { type: 'string', description: 'Habit name' },
      },
      required: ['action', 'title'],
    },
  },
  {
    name: 'create_journal_entry',
    description: 'Create an entry in the Idea / Dev Journal.',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Entry title' },
        body: { type: 'string', description: 'Entry text' },
        mood: { type: 'string', description: 'Mood tag', enum: ['calm', 'inspired', 'tired', 'proud', 'anxious'] },
      },
      required: ['title', 'body'],
    },
  },
  {
    name: 'create_goal',
    description: 'Create a new personal/artistic/technical goal.',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Goal title' },
        description: { type: 'string', description: 'Optional description' },
        targetDate: { type: 'string', description: 'Optional YYYY-MM-DD target date' },
      },
      required: ['title'],
    },
  },
  {
    name: 'calculate_or_convert',
    description: 'Evaluate a math expression or convert an integer between BIN/OCT/DEC/HEX.',
    parameters: {
      type: 'object',
      properties: {
        expression: { type: 'string', description: 'Math expression to evaluate (e.g. 2^10 + 512)' },
        number: { type: 'string', description: 'Integer string to convert across bases' },
        fromBase: { type: 'number', description: 'Input base: 2, 8, 10, or 16' },
      },
    },
  },
  {
    name: 'update_appearance',
    description: 'Change workspace theme (dream or cs), CS accent preset (blue/emerald/cyan/violet/amber), color mode (light/dark/system), language (ar/en), sound, or profile name/motto.',
    parameters: {
      type: 'object',
      properties: {
        workspaceTheme: { type: 'string', description: 'Workspace theme pack', enum: ['dream', 'cs'] },
        csAccent: { type: 'string', description: 'CS Pro accent color preset', enum: ['blue', 'emerald', 'cyan', 'violet', 'amber'] },
        theme: { type: 'string', description: 'Color mode', enum: ['light', 'dark', 'system'] },
        language: { type: 'string', description: 'UI language', enum: ['en', 'ar'] },
        soundEnabled: { type: 'boolean', description: 'Enable/disable timer sound' },
        displayName: { type: 'string', description: 'Update user display name' },
        motto: { type: 'string', description: 'Update daily intention / motto' },
      },
    },
  },
  {
    name: 'analyze_productivity',
    description: 'Compute full real-data analytics: Execution Score (0-100), 7d focus velocity & delta, task completion rate, overdue tasks, streak, peak productivity window, budget usage, and actionable insights.',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'plan_my_day',
    description: 'Automatically schedule the user’s top open tasks (urgent/high/due today) into clean non-overlapping study/work blocks for today.',
    parameters: {
      type: 'object',
      properties: {
        startHour: { type: 'number', description: 'Optional 24h starting hour (defaults to next whole hour, min 8, max 21)' },
        maxBlocks: { type: 'number', description: 'Maximum study blocks to schedule (1..5, default 3)' },
      },
    },
  },
  {
    name: 'reschedule_overdue_tasks',
    description: 'Reschedule all overdue open tasks to a target date (defaults to today).',
    parameters: {
      type: 'object',
      properties: {
        targetDate: { type: 'string', description: 'YYYY-MM-DD target date (defaults to today)' },
      },
    },
  },
  {
    name: 'batch_create_tasks',
    description: 'Create multiple tasks at once from a newline- or comma-separated list of titles.',
    parameters: {
      type: 'object',
      properties: {
        titles: { type: 'string', description: 'Task titles separated by newlines or commas' },
        dueDate: { type: 'string', description: 'Optional YYYY-MM-DD due date (defaults to today)' },
        priority: { type: 'string', description: 'Priority level', enum: ['urgent', 'high', 'medium', 'low'] },
      },
      required: ['titles'],
    },
  },
  {
    name: 'create_flashcard',
    description: 'Create a spaced-repetition (SM-2) study flashcard in Tools Hub.',
    parameters: {
      type: 'object',
      properties: {
        deck: { type: 'string', description: 'Deck name (e.g. Algorithms, OS, Networks)' },
        front: { type: 'string', description: 'Question or prompt side' },
        back: { type: 'string', description: 'Answer or explanation side' },
      },
      required: ['front', 'back'],
    },
  },
  {
    name: 'add_expense',
    description: 'Log a personal expense or income entry in the Budget Tracker.',
    parameters: {
      type: 'object',
      properties: {
        kind: { type: 'string', description: 'expense or income', enum: ['expense', 'income'] },
        amount: { type: 'number', description: 'Positive numeric amount' },
        category: { type: 'string', description: 'Category (Food, Transport, Tech & Gear, Study & Courses, Subscriptions, Bills, Other)' },
        note: { type: 'string', description: 'Optional short note' },
        date: { type: 'string', description: 'Optional YYYY-MM-DD date' },
      },
      required: ['amount'],
    },
  },
  {
    name: 'set_budget',
    description: 'Set the monthly spending budget limit.',
    parameters: {
      type: 'object',
      properties: {
        amount: { type: 'number', description: 'Monthly budget amount (0 to clear)' },
      },
      required: ['amount'],
    },
  },
  {
    name: 'lookup_cs_knowledge',
    description: 'Look up concise, structured CS / Software Engineering / Study reference from the built-in knowledge base (Big-O, BFS/DFS, Dijkstra, DP, Sorting, OS, DBMS/SQL, Networks, SOLID, System Design).',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'CS concept or question' },
      },
      required: ['query'],
    },
  },
  {
    name: 'navigate_to',
    description: 'Open any screen in the app.',
    parameters: {
      type: 'object',
      properties: {
        route: {
          type: 'string',
          description: 'Route path',
          enum: ['/', '/tasks', '/schedule', '/calendar', '/focus', '/studio', '/tools', '/progress', '/review', '/exams', '/notifications', '/settings', '/admin'],
        },
      },
      required: ['route'],
    },
  },
  {
    name: 'manage_notifications',
    description: 'Mark all notifications as read, or clear all notifications (clearing requires confirmation).',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', description: 'Action', enum: ['mark_all_read', 'clear_all'] },
      },
      required: ['action'],
    },
  },
  {
    name: 'admin_send_announcement',
    description: 'Owner-only: broadcast an in-app + push announcement to users (requires explicit confirmation & verified admin session).',
    sensitive: true,
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Announcement title (max 120 chars)' },
        message: { type: 'string', description: 'Announcement body (max 2000 chars)' },
        audience: { type: 'string', description: 'Target audience', enum: ['all', 'opted_in'] },
      },
      required: ['title', 'message'],
    },
  },
  {
    name: 'admin_get_overview',
    description: 'Owner-only: inspect live registered users, active users, and delivery metrics.',
    parameters: { type: 'object', properties: {} },
  },
]

function findTaskByQuery(query: string) {
  const q = query.trim().toLowerCase()
  const tasks = getState().tasks
  return tasks.find((t) => t.id === query) ?? tasks.find((t) => t.title.toLowerCase().includes(q))
}

function findAlarmByQuery(query: string) {
  const q = query.trim().toLowerCase()
  const list = getState().settings.reminders
  return list.find((a) => a.id === query) ?? list.find((a) => a.label.toLowerCase().includes(q))
}

export function buildCompactContext(): string {
  const s = getState()
  const today = todayKey()
  const openTasks = s.tasks.filter((t) => !t.completed)
  const todayTasks = openTasks.filter((t) => t.dueDate === today)
  const activeAlarms = s.settings.reminders.filter((r) => r.enabled)
  const focus = getFocusSnapshot()
  const isAdmin = getAdminGateState().state === 'authorized'
  const analytics = computeProductivityAnalytics(s, today)
  return JSON.stringify({
    now: new Date().toISOString(),
    today,
    profile: { name: s.profile.displayName, motto: s.profile.motto },
    settings: {
      workspaceTheme: s.settings.workspaceTheme ?? 'dream',
      csAccent: s.settings.csAccent ?? 'blue',
      theme: s.settings.theme,
      language: s.settings.language,
      focusMinutes: s.settings.focusMinutes,
    },
    telemetry: {
      executionScore: analytics.executionScore,
      focusLast7Minutes: analytics.focus.last7Minutes,
      streakDays: analytics.focus.streakDays,
      completionRate: analytics.tasks.completionRate,
      overdueTasks: analytics.tasks.overdue,
      peakWindow: analytics.peakWindow,
      dueFlashcards: analytics.flashcards.dueToday,
      budgetUsedPercent: analytics.budget.budgetUsedPercent,
    },
    counts: {
      openTasks: openTasks.length,
      todayTasks: todayTasks.length,
      subjects: s.subjects.length,
      sessions: s.sessions.length,
      exams: s.exams.length,
      activeAlarms: activeAlarms.length,
      quickNotes: (s.settings.quickNotes ?? []).length,
      habits: (s.settings.habits ?? []).length,
      flashcards: (s.settings.flashcards ?? []).length,
      expenses: (s.settings.expenses ?? []).length,
      unreadNotifications: s.notifications.filter((n) => !n.read).length,
    },
    focusTimer: { running: focus.running, kind: focus.kind, remainingSeconds: focus.remaining },
    isAdmin,
  })
}

export async function executeAgentTool(
  name: string,
  args: Record<string, unknown>,
  options: { navigate?: (path: string) => void; confirmed?: boolean } = {},
): Promise<ToolExecOutcome> {
  const def = AI_TOOL_DEFS.find((t) => t.name === name)
  const isSensitive = Boolean(def?.sensitive) || (name === 'manage_notifications' && args.action === 'clear_all')

  if (isSensitive && !options.confirmed) {
    return {
      status: 'needs_confirmation',
      pending: {
        id: `cfm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        tool: name,
        args,
        description: `${name}(${JSON.stringify(args)})`,
      },
    }
  }

  try {
    switch (name) {
      case 'get_app_summary': {
        const s = getState()
        const today = todayKey()
        return {
          status: 'done',
          record: {
            tool: name,
            ok: true,
            summary: 'Loaded live app snapshot',
            data: {
              today,
              workspaceTheme: s.settings.workspaceTheme ?? 'dream',
              theme: s.settings.theme,
              language: s.settings.language,
              openTasks: s.tasks.filter((t) => !t.completed).slice(0, 15).map((t) => ({ id: t.id, title: t.title, dueDate: t.dueDate, dueTime: t.dueTime, priority: t.priority })),
              subjects: s.subjects.map((sub) => ({ id: sub.id, name: sub.name })),
              exams: s.exams.slice(0, 10).map((ex) => ({ id: ex.id, title: ex.title, examAt: ex.examAt })),
              alarms: s.settings.reminders.map((r) => ({ id: r.id, label: r.label, time: r.time, date: r.date ?? null, enabled: r.enabled })),
              quickNotes: (s.settings.quickNotes ?? []).slice(0, 8).map((n) => ({ id: n.id, title: n.title, language: n.language })),
              habits: (s.settings.habits ?? []).map((h) => ({ id: h.id, title: h.title, doneToday: h.completedDates.includes(today) })),
              unreadNotifications: s.notifications.filter((n) => !n.read).length,
              focusTimer: getFocusSnapshot(),
            },
          },
        }
      }

      case 'list_tasks': {
        const filter = String(args.filter ?? 'open')
        const today = todayKey()
        const tasks = getState().tasks.filter((t) => {
          if (filter === 'open') return !t.completed
          if (filter === 'completed') return t.completed
          if (filter === 'today') return !t.completed && t.dueDate === today
          if (filter === 'overdue') return !t.completed && Boolean(t.dueDate) && t.dueDate < today
          return true
        })
        return {
          status: 'done',
          record: {
            tool: name,
            ok: true,
            summary: `Listed ${tasks.length} tasks (${filter})`,
            data: tasks.slice(0, 25).map((t) => ({ id: t.id, title: t.title, dueDate: t.dueDate, dueTime: t.dueTime, priority: t.priority, completed: t.completed })),
          },
        }
      }

      case 'create_task': {
        const title = String(args.title ?? '').trim()
        if (!title) throw new Error('Task title is required.')
        const subjectName = typeof args.subjectName === 'string' ? args.subjectName.trim().toLowerCase() : ''
        const subject = subjectName ? getState().subjects.find((s) => s.name.toLowerCase().includes(subjectName)) : undefined
        const priority = (['urgent', 'high', 'medium', 'low'].includes(String(args.priority)) ? String(args.priority) : 'medium') as TaskPriority
        const category = (['study', 'homework', 'revision', 'practice', 'art', 'other'].includes(String(args.category)) ? String(args.category) : 'study') as TaskCategory
        const dueDate = typeof args.dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(args.dueDate) ? args.dueDate : todayKey()
        const dueTime = typeof args.dueTime === 'string' && /^\d{1,2}:\d{2}$/.test(args.dueTime) ? args.dueTime : ''
        const created = await createTask({
          title,
          description: typeof args.description === 'string' ? args.description : '',
          subjectId: subject?.id ?? null,
          dueDate,
          dueTime,
          priority,
          category,
          estimatedMinutes: Number(args.estimatedMinutes) > 0 ? Math.min(480, Math.round(Number(args.estimatedMinutes))) : 30,
        })
        return { status: 'done', record: { tool: name, ok: true, summary: `Created task "${created.title}" (${dueDate})`, data: created } }
      }

      case 'complete_task': {
        const target = findTaskByQuery(String(args.query ?? ''))
        if (!target) throw new Error(`Task not found: ${String(args.query ?? '')}`)
        const completed = args.completed !== false
        await setTaskCompleted(target.id, completed)
        return { status: 'done', record: { tool: name, ok: true, summary: `${completed ? 'Completed' : 'Reopened'} task "${target.title}"` } }
      }

      case 'update_task': {
        const target = findTaskByQuery(String(args.query ?? ''))
        if (!target) throw new Error(`Task not found: ${String(args.query ?? '')}`)
        const patch: Record<string, unknown> = {}
        if (typeof args.title === 'string' && args.title.trim()) patch.title = args.title.trim()
        if (typeof args.dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(args.dueDate)) patch.dueDate = args.dueDate
        if (typeof args.dueTime === 'string') patch.dueTime = args.dueTime
        if (typeof args.priority === 'string' && ['urgent', 'high', 'medium', 'low'].includes(args.priority)) patch.priority = args.priority
        await updateTask(target.id, patch)
        return { status: 'done', record: { tool: name, ok: true, summary: `Updated task "${target.title}"` } }
      }

      case 'delete_task': {
        const target = findTaskByQuery(String(args.query ?? ''))
        if (!target) throw new Error(`Task not found: ${String(args.query ?? '')}`)
        await deleteTask(target.id)
        return { status: 'done', record: { tool: name, ok: true, summary: `Deleted task "${target.title}"` } }
      }

      case 'create_subject': {
        const subName = String(args.name ?? '').trim()
        if (!subName) throw new Error('Subject name is required.')
        const color = (['terracotta', 'sage', 'blush', 'dustyBlue', 'beige', 'charcoal', 'amber', 'plum'].includes(String(args.color)) ? String(args.color) : 'dustyBlue') as SubjectColorKey
        const created = await createSubject({
          name: subName,
          color,
          notes: '',
          weeklyTargetMinutes: Math.max(0, Number(args.weeklyTargetMinutes) || 120),
          archived: false,
        })
        return { status: 'done', record: { tool: name, ok: true, summary: `Added subject "${created.name}"`, data: created } }
      }

      case 'create_session': {
        const title = String(args.title ?? '').trim()
        const startTime = String(args.startTime ?? '').trim()
        const endTime = String(args.endTime ?? '').trim()
        if (!title || !startTime || !endTime) throw new Error('title, startTime, and endTime are required.')
        const recurrence = args.recurrence === 'once' ? 'once' : 'weekly'
        const weekday = Math.max(0, Math.min(6, Number.isFinite(Number(args.weekday)) ? Number(args.weekday) : new Date().getDay())) as Weekday
        const type = (['study', 'lesson', 'revision', 'homework', 'exam'].includes(String(args.type)) ? String(args.type) : 'study') as SessionType
        const created = await createSession({
          title,
          subjectId: null,
          recurrence,
          weekday,
          date: recurrence === 'once' ? (typeof args.date === 'string' && args.date ? args.date : todayKey()) : '',
          startTime,
          endTime,
          type,
          notes: '',
        })
        return { status: 'done', record: { tool: name, ok: true, summary: `Scheduled "${created.title}" (${startTime}–${endTime})`, data: created } }
      }

      case 'create_exam': {
        const title = String(args.title ?? '').trim()
        const date = String(args.date ?? '').trim()
        const time = typeof args.time === 'string' && /^\d{2}:\d{2}$/.test(args.time) ? args.time : '09:00'
        if (!title || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Valid exam title and YYYY-MM-DD date are required.')
        const created = await createExam({
          title,
          subjectId: null,
          examAt: new Date(`${date}T${time}:00`).toISOString(),
          timezone: 'Africa/Cairo',
          notes: typeof args.notes === 'string' ? args.notes : '',
        })
        return { status: 'done', record: { tool: name, ok: true, summary: `Added exam "${created.title}" on ${date}`, data: created } }
      }

      case 'create_alarm': {
        const label = String(args.label ?? '').trim()
        const time = String(args.time ?? '').trim()
        const tone = (['default', 'chime', 'bell', 'alarm', 'notification'].includes(String(args.tone)) ? String(args.tone) : 'alarm') as ReminderTone
        const date = typeof args.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(args.date) ? args.date : null
        const created = await createAlarm({ label, time, date, tone, enabled: true })
        await syncReminders(getState().settings.reminders).catch(() => undefined)
        return { status: 'done', record: { tool: name, ok: true, summary: `Set alarm "${created.label}" at ${created.time}${date ? ` (${date})` : ' (daily)'}`, data: created } }
      }

      case 'toggle_alarm': {
        const alarm = findAlarmByQuery(String(args.query ?? ''))
        if (!alarm) throw new Error(`Alarm not found: ${String(args.query ?? '')}`)
        const enabled = Boolean(args.enabled)
        await updateAlarm(alarm.id, { enabled })
        await syncReminders(getState().settings.reminders).catch(() => undefined)
        return { status: 'done', record: { tool: name, ok: true, summary: `${enabled ? 'Enabled' : 'Disabled'} alarm "${alarm.label}"` } }
      }

      case 'delete_alarm': {
        const alarm = findAlarmByQuery(String(args.query ?? ''))
        if (!alarm) throw new Error(`Alarm not found: ${String(args.query ?? '')}`)
        await deleteAlarm(alarm.id)
        await syncReminders(getState().settings.reminders).catch(() => undefined)
        return { status: 'done', record: { tool: name, ok: true, summary: `Deleted alarm "${alarm.label}"` } }
      }

      case 'control_focus_timer': {
        const action = String(args.action ?? 'start')
        const kind = (['focus', 'shortBreak', 'longBreak'].includes(String(args.kind)) ? String(args.kind) : undefined) as FocusKind | undefined
        const minutes = Number(args.minutes) > 0 ? Math.min(120, Math.round(Number(args.minutes))) : undefined
        if (typeof args.ambient === 'string' && ['off', 'rain', 'brown', 'lofi'].includes(args.ambient)) {
          setFocusAmbient(args.ambient as AmbientKind)
        }
        if (action === 'start') startFocusTimer({ kind, minutes })
        else if (action === 'pause') pauseFocusTimer()
        else resetFocusTimer()
        return { status: 'done', record: { tool: name, ok: true, summary: `Focus timer: ${action}${minutes ? ` (${minutes}m)` : ''}` } }
      }

      case 'create_quick_note': {
        const created = await createQuickNote({
          title: String(args.title ?? 'Quick note'),
          body: String(args.body ?? ''),
          language: typeof args.language === 'string' ? args.language : 'text',
        })
        return { status: 'done', record: { tool: name, ok: true, summary: `Saved quick note "${created.title}"`, data: created } }
      }

      case 'manage_habit': {
        const action = String(args.action ?? 'create')
        const title = String(args.title ?? '').trim()
        if (!title) throw new Error('Habit title is required.')
        if (action === 'create') {
          const created = await createHabit(title)
          return { status: 'done', record: { tool: name, ok: true, summary: `Added habit "${created.title}"` } }
        }
        const found = (getState().settings.habits ?? []).find((h) => h.title.toLowerCase().includes(title.toLowerCase()))
        if (!found) throw new Error(`Habit not found: ${title}`)
        const nowDone = await toggleHabitDate(found.id, todayKey())
        return { status: 'done', record: { tool: name, ok: true, summary: `${nowDone ? 'Checked off' : 'Unchecked'} habit "${found.title}" for today` } }
      }

      case 'create_journal_entry': {
        const created = await createJournalEntry({
          title: String(args.title ?? 'Note'),
          body: String(args.body ?? ''),
          mood: typeof args.mood === 'string' ? args.mood : 'calm',
          date: todayKey(),
          pinned: false,
        })
        return { status: 'done', record: { tool: name, ok: true, summary: `Added journal entry "${created.title}"` } }
      }

      case 'create_goal': {
        const created = await createGoal({
          title: String(args.title ?? 'New goal'),
          description: typeof args.description === 'string' ? args.description : '',
          targetDate: typeof args.targetDate === 'string' ? args.targetDate : '',
        })
        return { status: 'done', record: { tool: name, ok: true, summary: `Created goal "${created.title}"` } }
      }

      case 'calculate_or_convert': {
        if (typeof args.number === 'string' && args.number.trim()) {
          const base = ([2, 8, 10, 16].includes(Number(args.fromBase)) ? Number(args.fromBase) : 10) as NumberBase
          const res = convertNumberBase(args.number, base)
          if (!res.ok) throw new Error(res.error)
          return { status: 'done', record: { tool: name, ok: true, summary: `DEC=${res.dec} | HEX=${res.hex} | BIN=${res.bin} | OCT=${res.oct}`, data: res } }
        }
        const expr = String(args.expression ?? '')
        const res = evaluateExpression(expr)
        if (!res.ok) throw new Error(res.error)
        return { status: 'done', record: { tool: name, ok: true, summary: `${expr} = ${res.formatted}`, data: res } }
      }

      case 'update_appearance': {
        const patch: Record<string, unknown> = {}
        const changes: string[] = []
        if (args.workspaceTheme === 'dream' || args.workspaceTheme === 'cs') {
          patch.workspaceTheme = args.workspaceTheme
          changes.push(`workspace=${args.workspaceTheme}`)
        }
        if (typeof args.csAccent === 'string' && ['blue', 'emerald', 'cyan', 'violet', 'amber'].includes(args.csAccent)) {
          patch.csAccent = args.csAccent as CsAccentPreset
          changes.push(`accent=${args.csAccent}`)
        }
        if (args.theme === 'light' || args.theme === 'dark' || args.theme === 'system') {
          patch.theme = args.theme
          changes.push(`theme=${args.theme}`)
        }
        if (args.language === 'en' || args.language === 'ar') {
          patch.language = args.language
          changes.push(`lang=${args.language}`)
        }
        if (typeof args.soundEnabled === 'boolean') {
          patch.soundEnabled = args.soundEnabled
          changes.push(`sound=${args.soundEnabled}`)
        }
        if (Object.keys(patch).length > 0) await updateSettings(patch)
        if (typeof args.displayName === 'string' || typeof args.motto === 'string') {
          await updateProfile({
            ...(typeof args.displayName === 'string' ? { displayName: args.displayName.trim().slice(0, 60) } : {}),
            ...(typeof args.motto === 'string' ? { motto: args.motto.trim().slice(0, 140) } : {}),
          })
          changes.push('profile updated')
        }
        return { status: 'done', record: { tool: name, ok: true, summary: `Updated settings (${changes.join(', ') || 'unchanged'})` } }
      }

      case 'navigate_to': {
        const route = String(args.route ?? '/')
        options.navigate?.(route)
        return { status: 'done', record: { tool: name, ok: true, summary: `Opened ${route}` } }
      }

      case 'manage_notifications': {
        if (args.action === 'clear_all') {
          await clearNotifications()
          return { status: 'done', record: { tool: name, ok: true, summary: 'Cleared all notifications' } }
        }
        await markAllNotificationsRead()
        return { status: 'done', record: { tool: name, ok: true, summary: 'Marked all notifications as read' } }
      }

      case 'admin_get_overview': {
        if (getAdminGateState().state !== 'authorized') {
          throw new Error('Admin access requires a server-verified owner session.')
        }
        const overview = await getAdminOverview(30)
        return {
          status: 'done',
          record: {
            tool: name,
            ok: true,
            summary: `Users: ${overview.totalRegistered} total, ${overview.active7} active (7d), ${overview.pushOptIns} push opt-ins`,
            data: overview,
          },
        }
      }

      case 'admin_send_announcement': {
        if (getAdminGateState().state !== 'authorized') {
          throw new Error('Admin access requires a server-verified owner session.')
        }
        const title = String(args.title ?? '').trim()
        const message = String(args.message ?? '').trim()
        const audience = args.audience === 'opted_in' ? 'opted_in' : 'all'
        const res = await sendAnnouncement(title, message, audience, crypto.randomUUID())
        return {
          status: 'done',
          record: {
            tool: name,
            ok: true,
            summary: `Sent announcement "${title}" to ${res.recipientCount} users`,
            data: res,
          },
        }
      }

      case 'analyze_productivity': {
        const analytics = computeProductivityAnalytics(getState())
        return {
          status: 'done',
          record: {
            tool: name,
            ok: true,
            summary: `Execution ${analytics.executionScore}/100 · Focus 7d: ${analytics.focus.last7Minutes}m · Tasks: ${analytics.tasks.completionRate}% · Streak: ${analytics.focus.streakDays}d`,
            data: analytics,
          },
        }
      }

      case 'plan_my_day': {
        const s = getState()
        const today = todayKey()
        const rank: Record<string, number> = { urgent: 0, high: 1, medium: 2, low: 3 }
        const candidates = s.tasks
          .filter((t) => !t.completed)
          .sort((a, b) => {
            const pDiff = (rank[a.priority] ?? 2) - (rank[b.priority] ?? 2)
            if (pDiff !== 0) return pDiff
            return (a.dueDate || '9999-99-99').localeCompare(b.dueDate || '9999-99-99')
          })
        const maxBlocks = Math.max(1, Math.min(5, Number(args.maxBlocks) || 3))
        const top = candidates.slice(0, maxBlocks)
        if (top.length === 0) {
          return { status: 'done', record: { tool: name, ok: true, summary: 'No open tasks to schedule today', data: { created: [] } } }
        }
        const nowHour = new Date().getHours() + 1
        let cursorMin = Math.max(8, Math.min(20, Number.isFinite(Number(args.startHour)) ? Number(args.startHour) : nowHour)) * 60
        const weekday = new Date(`${today}T12:00:00`).getDay() as Weekday
        const createdTitles: string[] = []
        for (const task of top) {
          const dur = Math.max(25, Math.min(90, task.estimatedMinutes || 45))
          if (cursorMin + dur > 23 * 60 + 30) break
          const startTime = `${String(Math.floor(cursorMin / 60)).padStart(2, '0')}:${String(cursorMin % 60).padStart(2, '0')}`
          const endTotal = cursorMin + dur
          const endTime = `${String(Math.floor(endTotal / 60)).padStart(2, '0')}:${String(endTotal % 60).padStart(2, '0')}`
          await createSession({
            title: task.title,
            subjectId: task.subjectId,
            recurrence: 'once',
            weekday,
            date: today,
            startTime,
            endTime,
            type: 'study',
            notes: 'Auto-scheduled by 4uLife AI Agent',
          })
          createdTitles.push(`${startTime}–${endTime} ${task.title}`)
          cursorMin = endTotal + 15 // 15-min buffer between blocks
        }
        return {
          status: 'done',
          record: {
            tool: name,
            ok: true,
            summary: `Scheduled ${createdTitles.length} study blocks for today`,
            data: { blocks: createdTitles },
          },
        }
      }

      case 'reschedule_overdue_tasks': {
        const today = todayKey()
        const targetDate = typeof args.targetDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(args.targetDate) ? args.targetDate : today
        const overdue = getState().tasks.filter((t) => !t.completed && Boolean(t.dueDate) && t.dueDate < today)
        for (const t of overdue) {
          await updateTask(t.id, { dueDate: targetDate })
        }
        return {
          status: 'done',
          record: {
            tool: name,
            ok: true,
            summary: overdue.length
              ? `Rescheduled ${overdue.length} overdue task(s) to ${targetDate}`
              : 'No overdue tasks to reschedule',
            data: { count: overdue.length, targetDate },
          },
        }
      }

      case 'batch_create_tasks': {
        const rawTitles = String(args.titles ?? '')
        const list = rawTitles
          .split(/[\n,،]+/)
          .map((item) => item.replace(/^[-•*\d.)\s]+/, '').trim())
          .filter(Boolean)
          .slice(0, 10)
        if (list.length === 0) throw new Error('Provide at least one task title.')
        const dueDate = typeof args.dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(args.dueDate) ? args.dueDate : todayKey()
        const priority = (['urgent', 'high', 'medium', 'low'].includes(String(args.priority)) ? String(args.priority) : 'medium') as TaskPriority
        for (const title of list) {
          await createTask({
            title,
            description: '',
            subjectId: null,
            dueDate,
            dueTime: '',
            priority,
            category: 'study',
            estimatedMinutes: 30,
          })
        }
        return {
          status: 'done',
          record: {
            tool: name,
            ok: true,
            summary: `Created ${list.length} tasks (${dueDate})`,
            data: { count: list.length, titles: list },
          },
        }
      }

      case 'create_flashcard': {
        const card = await createFlashcard({
          deck: typeof args.deck === 'string' ? args.deck : 'General',
          front: String(args.front ?? ''),
          back: String(args.back ?? ''),
        })
        return {
          status: 'done',
          record: { tool: name, ok: true, summary: `Added flashcard to "${card.deck}"`, data: card },
        }
      }

      case 'add_expense': {
        const entry = await createExpense({
          kind: args.kind === 'income' ? 'income' : 'expense',
          amount: Number(args.amount),
          category: typeof args.category === 'string' ? args.category : 'Other',
          note: typeof args.note === 'string' ? args.note : '',
          date: typeof args.date === 'string' ? args.date : todayKey(),
        })
        return {
          status: 'done',
          record: {
            tool: name,
            ok: true,
            summary: `Logged ${entry.kind} ${entry.amount} (${entry.category})`,
            data: entry,
          },
        }
      }

      case 'set_budget': {
        const amount = Number(args.amount)
        await setMonthlyBudget(amount)
        return {
          status: 'done',
          record: { tool: name, ok: true, summary: `Set monthly budget to ${amount}` },
        }
      }

      case 'lookup_cs_knowledge': {
        const query = String(args.query ?? '')
        const lang = getState().settings.language === 'ar' ? 'ar' : 'en'
        const article = lookupCsKnowledge(query, lang)
        if (!article) {
          return {
            status: 'done',
            record: { tool: name, ok: false, summary: 'No matching local CS reference found.' },
          }
        }
        return {
          status: 'done',
          record: {
            tool: name,
            ok: true,
            summary: `CS Knowledge: ${lang === 'ar' ? article.titleAr : article.titleEn}`,
            data: {
              title: lang === 'ar' ? article.titleAr : article.titleEn,
              body: lang === 'ar' ? article.bodyAr : article.bodyEn,
            },
          },
        }
      }

      default:
        throw new Error(`Unknown tool: ${name}`)
    }
  } catch (error) {
    return {
      status: 'done',
      record: {
        tool: name,
        ok: false,
        summary: error instanceof Error ? error.message : 'Action failed',
      },
    }
  }
}
