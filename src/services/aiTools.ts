import { todayKey } from './date'
import {
  addCourseLesson,
  clearNotifications,
  createAlarm,
  createAutomation,
  createCodingProblem,
  createCourse,
  createExam,
  createExpense,
  createFlashcard,
  createGoal,
  createHabit,
  createJournalEntry,
  createLetter,
  createQuickNote,
  createSession,
  createSubject,
  createTask,
  deleteAlarm,
  deleteAutomation,
  deleteCourse,
  deleteExam,
  deleteExpense,
  deleteQuickNote,
  deleteSession,
  deleteSubject,
  deleteTask,
  getState,
  markAllNotificationsRead,
  setGoalCompleted,
  setMonthlyBudget,
  setTaskCompleted,
  toggleAutomation,
  toggleCodingProblemSolved,
  toggleCourseLesson,
  toggleHabitDate,
  updateAlarm,
  updateCourse,
  updateProfile,
  updateSettings,
  updateTask,
} from './store'
import { computeProductivityAnalytics } from './analytics'
import { lookupCsKnowledge } from './aiKnowledge'
import { runAutomationRule } from './automations'
import { getPermissionsSnapshot, requestAllCorePermissions } from './permissions'
import { triggerAlarmRinging } from '../components/AlarmRingingModal'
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
import { generateFileArtifact, generatePdfArtifact, type AiGeneratedArtifact } from './pdfGenerator'
import {
  applyLiveCssPatch,
  clearAllLivePatches,
  createCustomWidgetPatch,
  getAppArchitectureSummary,
  listLivePatches,
  removeLivePatch,
} from './appLivePatch'
import { githubCommitFileEdit, githubListFiles, githubReadFile } from './githubCodeBridge'
import { addBrainFact, addBrainQa, addBrainSkill, searchAiBrain } from './aiMemory'
import { getAdminOverview, sendAnnouncement } from './edge/admin'
import { getAdminGateState } from './edge/adminGate'
import {
  clearAppCacheStorage,
  composeDeviceEmail,
  dialPhoneNumber,
  formatBytesReadable,
  getDeviceStatusSnapshot,
  openDeviceSettingsScreen,
  openEmailInbox,
  openMobileApp,
  searchDeviceContacts,
  sendDeviceSms,
  sendWhatsappMessage,
  setNativeSystemAlarm,
} from './deviceBridge'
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
  artifact?: AiGeneratedArtifact
  sandboxHtml?: string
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
        ambient: { type: 'string', description: 'Optional ambient focus sound', enum: ['off', 'rain', 'brown', 'lofi', 'gamma40'] },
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
    name: 'list_courses',
    description: 'List all courses in the Courses Hub with progress percentages and next unfinished lesson.',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'create_course',
    description: 'Add a new course to the Courses Hub with optional syllabus lessons separated by newlines or commas.',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Course title' },
        platform: { type: 'string', description: 'Platform (YouTube, Coursera, Udemy, University, MIT OCW, Other)' },
        instructor: { type: 'string', description: 'Instructor name' },
        track: { type: 'string', description: 'Track (CS Core, Web Dev, Backend & DB, AI & ML, Mobile, Systems & OS)' },
        url: { type: 'string', description: 'Optional course URL' },
        lessons: { type: 'string', description: 'Optional lessons separated by newlines or commas' },
        notes: { type: 'string', description: 'Optional notes' },
      },
      required: ['title'],
    },
  },
  {
    name: 'manage_course_lesson',
    description: 'Add a lesson to a course OR mark a lesson completed/incomplete, matched by course name.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', description: 'add or toggle', enum: ['add', 'toggle'] },
        courseQuery: { type: 'string', description: 'Course title or id' },
        lessonTitle: { type: 'string', description: 'Lesson title (to add or match)' },
      },
      required: ['action', 'courseQuery', 'lessonTitle'],
    },
  },
  {
    name: 'delete_course',
    description: 'Delete a course from Courses Hub (requires confirmation).',
    sensitive: true,
    parameters: {
      type: 'object',
      properties: { query: { type: 'string', description: 'Course title or id' } },
      required: ['query'],
    },
  },
  {
    name: 'list_automations',
    description: 'List all recurring automation rules and 1-click routines.',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'create_automation',
    description: 'Create a recurring automation rule (daily, weekly, interval, on_focus_complete, on_task_complete, on_app_open, or manual).',
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Automation name' },
        triggerKind: { type: 'string', description: 'Trigger type', enum: ['daily', 'weekly', 'interval', 'on_focus_complete', 'on_task_complete', 'on_app_open', 'manual'] },
        time: { type: 'string', description: 'HH:mm time for daily/weekly trigger' },
        actionType: { type: 'string', description: 'Action type', enum: ['create_task', 'start_focus', 'toggle_habit', 'notify', 'switch_theme', 'log_expense', 'create_journal'] },
        actionTitle: { type: 'string', description: 'Title / habit / note for the action' },
        actionMinutes: { type: 'number', description: 'Duration in minutes (for task or focus)' },
        actionAmount: { type: 'number', description: 'Amount (for log_expense)' },
      },
      required: ['name', 'triggerKind', 'actionType'],
    },
  },
  {
    name: 'run_or_toggle_automation',
    description: 'Run an automation immediately or enable/disable it by name or id.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Automation name or id' },
        mode: { type: 'string', description: 'run_now, enable, or disable', enum: ['run_now', 'enable', 'disable'] },
      },
      required: ['query', 'mode'],
    },
  },
  {
    name: 'delete_automation',
    description: 'Delete an automation rule (requires confirmation).',
    sensitive: true,
    parameters: {
      type: 'object',
      properties: { query: { type: 'string', description: 'Automation name or id' } },
      required: ['query'],
    },
  },
  {
    name: 'add_coding_problem',
    description: 'Log a coding / algorithm drill (e.g. LeetCode, Codeforces) in the Coding Drills tracker.',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Problem title' },
        platform: { type: 'string', description: 'LeetCode, Codeforces, HackerRank, etc.' },
        difficulty: { type: 'string', description: 'easy, medium, or hard', enum: ['easy', 'medium', 'hard'] },
        pattern: { type: 'string', description: 'Algorithmic pattern (Two Pointers, DP, Graph, Sliding Window, HashMap, etc.)' },
        complexity: { type: 'string', description: 'Time/Space complexity (e.g. O(n) / O(1))' },
        solved: { type: 'boolean', description: 'Whether already solved' },
        notes: { type: 'string', description: 'Optional intuition notes' },
      },
      required: ['title'],
    },
  },
  {
    name: 'create_future_letter',
    description: 'Write a Future Milestone / Future Letter to open on a future date.',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Letter title' },
        body: { type: 'string', description: 'Letter body' },
        openOn: { type: 'string', description: 'YYYY-MM-DD future date to open' },
      },
      required: ['title', 'body'],
    },
  },
  {
    name: 'complete_goal',
    description: 'Mark a personal/technical goal as completed or open by title or id.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Goal title or id' },
        completed: { type: 'boolean', description: 'true to complete' },
      },
      required: ['query'],
    },
  },
  {
    name: 'check_or_request_permissions',
    description: 'Inspect or request device permissions for Notifications, Exact Alarms, and Microphone.',
    parameters: {
      type: 'object',
      properties: {
        request: { type: 'boolean', description: 'true to actively trigger system permission prompts' },
      },
    },
  },
  {
    name: 'test_alarm_ring',
    description: 'Trigger the live Ringing Alarm preview modal immediately using a chosen built-in or custom ringtone.',
    parameters: {
      type: 'object',
      properties: {
        label: { type: 'string', description: 'Preview alarm label' },
      },
    },
  },
  {
    name: 'delete_entity',
    description: 'Delete a subject, schedule session, exam, quick note, or expense by title/note query (requires confirmation).',
    sensitive: true,
    parameters: {
      type: 'object',
      properties: {
        entityType: { type: 'string', description: 'Entity kind', enum: ['subject', 'session', 'exam', 'quick_note', 'expense'] },
        query: { type: 'string', description: 'Title, name, or id substring' },
      },
      required: ['entityType', 'query'],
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
          enum: ['/', '/tasks', '/schedule', '/calendar', '/focus', '/courses', '/automations', '/studio', '/tools', '/progress', '/review', '/exams', '/notifications', '/settings', '/admin'],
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
  {
    name: 'generate_pdf',
    description: 'Generate a real downloadable multi-page PDF document (supports Arabic RTL, English, headings, bullets, and code blocks).',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Document title' },
        subtitle: { type: 'string', description: 'Optional subtitle or author/date' },
        content: { type: 'string', description: 'Full Markdown body with headings, bullets, paragraphs, and code blocks' },
        filename: { type: 'string', description: 'Output filename ending with .pdf' },
      },
      required: ['title', 'content'],
    },
  },
  {
    name: 'generate_file',
    description: 'Generate any downloadable file (.py, .ts, .tsx, .js, .html, .css, .md, .csv, .json, .sql, .txt) with code or content.',
    parameters: {
      type: 'object',
      properties: {
        filename: { type: 'string', description: 'Filename with extension, e.g. algorithm.py or report.csv' },
        content: { type: 'string', description: 'Full file text/code content' },
        title: { type: 'string', description: 'Optional card title' },
      },
      required: ['filename', 'content'],
    },
  },
  {
    name: 'run_code_sandbox',
    description: 'Execute and preview interactive HTML/CSS/JS code inside a safe sandboxed live widget directly in chat.',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Preview title' },
        html: { type: 'string', description: 'HTML/CSS/JS code to execute live in sandbox' },
        height: { type: 'number', description: 'Optional preview height in px (160-560)' },
      },
      required: ['title', 'html'],
    },
  },
  {
    name: 'apply_live_css_patch',
    description: 'Modify the running 4uLife app UI/theme/colors/layout immediately via a named persistent live CSS stylesheet.',
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Short patch name, e.g. Neon Cyber Cards' },
        css: { type: 'string', description: 'Valid CSS rules targeting app classes or CSS variables' },
        description: { type: 'string', description: 'What this live UI modification changes' },
      },
      required: ['name', 'css'],
    },
  },
  {
    name: 'create_custom_widget',
    description: 'Code and install a live interactive HTML/CSS/JS custom widget/mini-app directly onto the 4uLife Home Dashboard.',
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Widget title' },
        html: { type: 'string', description: 'Complete interactive HTML/CSS/JS snippet' },
        description: { type: 'string', description: 'Widget purpose' },
        height: { type: 'number', description: 'Widget height in px (160-600)' },
      },
      required: ['name', 'html'],
    },
  },
  {
    name: 'list_live_patches',
    description: 'List all active AI live CSS patches and installed custom widgets.',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'rollback_live_patch',
    description: 'Remove a specific live AI patch/widget by name or id, or clear all live patches.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Patch id or partial name to remove' },
        clearAll: { type: 'boolean', description: 'Set true to remove ALL live CSS patches and custom widgets' },
      },
    },
  },
  {
    name: 'get_app_architecture',
    description: 'Get the exact 4uLife source file map, components, services, and CSS variables before editing the app.',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'github_list_files',
    description: 'Inspect live directories and files in the real 4uLife GitHub source repo (Mohamedtarek100/al-helm).',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Directory path (empty for root, or e.g. src/pages)' },
      },
    },
  },
  {
    name: 'github_read_file',
    description: 'Read the real React/TypeScript/CSS source code of any file from Mohamedtarek100/al-helm on GitHub.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Repository file path, e.g. src/pages/HomePage.tsx' },
      },
      required: ['path'],
    },
  },
  {
    name: 'github_propose_code_edit',
    description: 'Commit a real source code edit to a safe branch on Mohamedtarek100/al-helm (requires confirmation & local GitHub PAT).',
    sensitive: true,
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Target file path in the repository' },
        content: { type: 'string', description: 'Full updated file contents' },
        message: { type: 'string', description: 'Git commit message' },
        branchName: { type: 'string', description: 'Optional branch name (defaults to ai-edit/...)' },
      },
      required: ['path', 'content', 'message'],
    },
  },
  {
    name: 'train_ai_memory',
    description: 'Save a permanent personal fact, preference, rule, or study note into the user’s trainable AI Brain.',
    parameters: {
      type: 'object',
      properties: {
        fact: { type: 'string', description: 'The personal fact, rule, or knowledge to learn permanently' },
        title: { type: 'string', description: 'Optional short topic title' },
      },
      required: ['fact'],
    },
  },
  {
    name: 'train_ai_qa',
    description: 'Train a permanent Question -> Ideal Answer pair in the user’s personal AI Brain.',
    parameters: {
      type: 'object',
      properties: {
        question: { type: 'string', description: 'User question or prompt' },
        answer: { type: 'string', description: 'Exact trained answer' },
      },
      required: ['question', 'answer'],
    },
  },
  {
    name: 'train_ai_skill',
    description: 'Teach the AI a custom personal trigger command/macro ("when I say X, run Y").',
    parameters: {
      type: 'object',
      properties: {
        trigger: { type: 'string', description: 'Trigger phrase (Arabic or English)' },
        actionCommand: { type: 'string', description: 'Command or workflow to run when triggered' },
      },
      required: ['trigger', 'actionCommand'],
    },
  },
  {
    name: 'search_ai_memory',
    description: 'Search the user’s personal trained AI Brain (facts, Q&As, skills, uploaded docs/PDFs) using semantic RAG.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Search query' },
      },
      required: ['query'],
    },
  },
  // ---- Mobile Device Bridge & Native Android OS Control (12 Tools -> 70 Total!) ----
  {
    name: 'search_contacts',
    description: 'Search Android device contacts by name or phone number (requires Contacts permission on Android APK).',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Contact name or partial phone number' },
      },
      required: ['query'],
    },
  },
  {
    name: 'call_phone',
    description: 'Call or dial a phone number or contact name on the user’s phone (looks up Android contacts automatically when given a name).',
    parameters: {
      type: 'object',
      properties: {
        target: { type: 'string', description: 'Phone number (e.g. +2010...) OR contact name (e.g. Ahmed / أحمد)' },
        direct: { type: 'boolean', description: 'Attempt direct call if CALL_PHONE permission is granted (otherwise opens dialer)' },
      },
      required: ['target'],
    },
  },
  {
    name: 'send_sms',
    description: 'Open the SMS app with a pre-filled recipient phone number and message text.',
    parameters: {
      type: 'object',
      properties: {
        phone: { type: 'string', description: 'Recipient phone number' },
        body: { type: 'string', description: 'SMS message body' },
      },
      required: ['phone'],
    },
  },
  {
    name: 'send_whatsapp',
    description: 'Open WhatsApp chat with a contact/number and a pre-filled message ready to send.',
    parameters: {
      type: 'object',
      properties: {
        phone: { type: 'string', description: 'Optional phone number with country code (e.g. 2010...)' },
        text: { type: 'string', description: 'Message text to send on WhatsApp' },
      },
      required: ['text'],
    },
  },
  {
    name: 'compose_email',
    description: 'Open Gmail / Email app with pre-filled recipient, subject, and body ready to review and send.',
    parameters: {
      type: 'object',
      properties: {
        to: { type: 'string', description: 'Recipient email address' },
        subject: { type: 'string', description: 'Email subject line' },
        body: { type: 'string', description: 'Email message body' },
      },
      required: ['subject', 'body'],
    },
  },
  {
    name: 'open_email_inbox',
    description: 'Open the user’s Gmail / default Email inbox app directly to review emails. (Note: Android/browsers block silent inbox reading without Google OAuth; user can paste/screenshot emails here for instant AI summary.)',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'set_native_alarm',
    description: 'Set a real system Clock alarm on Android (and also create a synced 4uLife alarm reminder).',
    parameters: {
      type: 'object',
      properties: {
        time: { type: 'string', description: 'Alarm time in HH:mm 24-hour format (e.g. 07:30)' },
        label: { type: 'string', description: 'Alarm message/label' },
      },
      required: ['time'],
    },
  },
  {
    name: 'open_mobile_app',
    description: 'Launch a mobile app or system tool (gmail, whatsapp, maps, youtube, chrome, camera, clock, storage, settings, contacts).',
    parameters: {
      type: 'object',
      properties: {
        app: {
          type: 'string',
          description: 'App identifier',
          enum: ['gmail', 'whatsapp', 'maps', 'youtube', 'chrome', 'camera', 'clock', 'storage', 'settings', 'contacts'],
        },
        query: { type: 'string', description: 'Optional search query for maps, youtube, or chrome' },
      },
      required: ['app'],
    },
  },
  {
    name: 'open_maps',
    description: 'Open Google Maps / device Maps searching for a place, address, or direction.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Location, address, or place name' },
      },
      required: ['query'],
    },
  },
  {
    name: 'get_device_status',
    description: 'Inspect real mobile device health: free/total storage GB, app cache size, battery %, charging status, and network status.',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'clear_app_cache',
    description: 'Safely clear 4uLife app temporary cache files to free space, and optionally open Android System Storage Cleaner for device-wide cleanup.',
    parameters: {
      type: 'object',
      properties: {
        openSystemCleaner: { type: 'boolean', description: 'Also open Android System Storage Manager for cleaning other apps' },
      },
    },
  },
  {
    name: 'open_device_settings',
    description: 'Open a specific Android system settings screen (storage, notifications, app, wifi, battery, general).',
    parameters: {
      type: 'object',
      properties: {
        section: {
          type: 'string',
          description: 'Settings section to open',
          enum: ['storage', 'notifications', 'app', 'wifi', 'battery', 'general'],
        },
      },
      required: ['section'],
    },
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
      courses: (s.settings.courses ?? []).length,
      automations: (s.settings.automations ?? []).length,
      codingProblems: (s.settings.codingProblems ?? []).length,
      customTones: (s.settings.customTones ?? []).length,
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
        const rawTone = String(args.tone ?? 'alarm')
        const tone = (['default', 'chime', 'bell', 'alarm', 'notification'].includes(rawTone) || rawTone.startsWith('custom:') ? rawTone : 'alarm') as ReminderTone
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
        if (typeof args.ambient === 'string' && ['off', 'rain', 'brown', 'lofi', 'gamma40'].includes(args.ambient)) {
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

      case 'list_courses': {
        const list = getState().settings.courses ?? []
        const summary = list.map((c) => {
          const done = c.lessons.filter((l) => l.completed).length
          return {
            id: c.id,
            title: c.title,
            platform: c.platform,
            status: c.status,
            progress: `${done}/${c.lessons.length}`,
            nextLesson: c.lessons.find((l) => !l.completed)?.title ?? null,
          }
        })
        return { status: 'done', record: { tool: name, ok: true, summary: `Found ${list.length} course(s)`, data: summary } }
      }

      case 'create_course': {
        const lessons = typeof args.lessons === 'string'
          ? args.lessons.split(/[\n,،]+/).map((s) => s.trim()).filter(Boolean)
          : []
        const created = await createCourse({
          title: String(args.title ?? ''),
          platform: typeof args.platform === 'string' ? args.platform : 'Online',
          instructor: typeof args.instructor === 'string' ? args.instructor : '',
          track: typeof args.track === 'string' ? args.track : 'CS Core',
          url: typeof args.url === 'string' ? args.url : '',
          notes: typeof args.notes === 'string' ? args.notes : '',
          lessons,
        })
        return { status: 'done', record: { tool: name, ok: true, summary: `Added course "${created.title}" (${created.lessons.length} lessons)`, data: created } }
      }

      case 'manage_course_lesson': {
        const cq = String(args.courseQuery ?? '').trim().toLowerCase()
        const lt = String(args.lessonTitle ?? '').trim()
        const course = (getState().settings.courses ?? []).find((c) => c.id === args.courseQuery || c.title.toLowerCase().includes(cq))
        if (!course) throw new Error(`Course not found: ${String(args.courseQuery ?? '')}`)
        if (args.action === 'add') {
          const added = await addCourseLesson(course.id, lt)
          if (!added) throw new Error('Lesson title is required.')
          return { status: 'done', record: { tool: name, ok: true, summary: `Added lesson "${added.title}" to "${course.title}"` } }
        }
        const lesson = course.lessons.find((l) => l.title.toLowerCase().includes(lt.toLowerCase()))
        if (!lesson) throw new Error(`Lesson not found in "${course.title}": ${lt}`)
        const nowDone = await toggleCourseLesson(course.id, lesson.id)
        return { status: 'done', record: { tool: name, ok: true, summary: `${nowDone ? 'Completed' : 'Reopened'} "${lesson.title}" in "${course.title}"` } }
      }

      case 'delete_course': {
        const q = String(args.query ?? '').trim().toLowerCase()
        const course = (getState().settings.courses ?? []).find((c) => c.id === args.query || c.title.toLowerCase().includes(q))
        if (!course) throw new Error(`Course not found: ${String(args.query ?? '')}`)
        await deleteCourse(course.id)
        return { status: 'done', record: { tool: name, ok: true, summary: `Deleted course "${course.title}"` } }
      }

      case 'list_automations': {
        const rules = getState().settings.automations ?? []
        return {
          status: 'done',
          record: {
            tool: name,
            ok: true,
            summary: `Found ${rules.length} automation rule(s)`,
            data: rules.map((r) => ({ id: r.id, name: r.name, enabled: r.enabled, trigger: r.trigger, runCount: r.runCount })),
          },
        }
      }

      case 'create_automation': {
        const triggerKind = String(args.triggerKind ?? 'daily') as 'daily' | 'weekly' | 'interval' | 'on_focus_complete' | 'on_task_complete' | 'on_app_open' | 'manual'
        const actionType = String(args.actionType ?? 'create_task')
        const actionTitle = String(args.actionTitle ?? args.name ?? 'Automated action').trim()
        const minutes = Number(args.actionMinutes) > 0 ? Number(args.actionMinutes) : 30
        const amount = Number(args.actionAmount) > 0 ? Number(args.actionAmount) : 100
        let action: Parameters<typeof createAutomation>[0]['actions'][number]
        switch (actionType) {
          case 'start_focus': action = { type: 'start_focus', minutes, ambient: 'gamma40' }; break
          case 'toggle_habit': action = { type: 'toggle_habit', title: actionTitle }; break
          case 'notify': action = { type: 'notify', title: actionTitle, body: actionTitle }; break
          case 'switch_theme': action = { type: 'switch_theme', workspaceTheme: 'cs', theme: 'dark' }; break
          case 'log_expense': action = { type: 'log_expense', amount, category: 'Subscriptions', note: actionTitle }; break
          case 'create_journal': action = { type: 'create_journal', title: actionTitle, body: actionTitle }; break
          default: action = { type: 'create_task', title: actionTitle, priority: 'high', estimatedMinutes: minutes }
        }
        const created = await createAutomation({
          name: String(args.name ?? actionTitle),
          trigger: {
            kind: triggerKind,
            ...(typeof args.time === 'string' && /^\d{2}:\d{2}$/.test(args.time) ? { time: args.time } : triggerKind === 'daily' || triggerKind === 'weekly' ? { time: '09:00' } : {}),
            ...(triggerKind === 'weekly' ? { weekdays: [0, 2, 4] } : {}),
            ...(triggerKind === 'interval' ? { intervalHours: 6 } : {}),
          },
          actions: [action],
          enabled: true,
        })
        return { status: 'done', record: { tool: name, ok: true, summary: `Created automation "${created.name}" (${triggerKind})`, data: created } }
      }

      case 'run_or_toggle_automation': {
        const q = String(args.query ?? '').trim().toLowerCase()
        const rule = (getState().settings.automations ?? []).find((r) => r.id === args.query || r.name.toLowerCase().includes(q))
        if (!rule) throw new Error(`Automation not found: ${String(args.query ?? '')}`)
        const mode = String(args.mode ?? 'run_now')
        if (mode === 'run_now') {
          const results = await runAutomationRule(rule)
          return { status: 'done', record: { tool: name, ok: true, summary: `Ran "${rule.name}": ${results.join(', ')}` } }
        }
        const next = await toggleAutomation(rule.id, mode === 'enable')
        return { status: 'done', record: { tool: name, ok: true, summary: `${next ? 'Enabled' : 'Disabled'} automation "${rule.name}"` } }
      }

      case 'delete_automation': {
        const q = String(args.query ?? '').trim().toLowerCase()
        const rule = (getState().settings.automations ?? []).find((r) => r.id === args.query || r.name.toLowerCase().includes(q))
        if (!rule) throw new Error(`Automation not found: ${String(args.query ?? '')}`)
        await deleteAutomation(rule.id)
        return { status: 'done', record: { tool: name, ok: true, summary: `Deleted automation "${rule.name}"` } }
      }

      case 'add_coding_problem': {
        const created = await createCodingProblem({
          title: String(args.title ?? ''),
          platform: typeof args.platform === 'string' ? args.platform : 'LeetCode',
          difficulty: (args.difficulty === 'easy' || args.difficulty === 'hard' ? args.difficulty : 'medium'),
          pattern: typeof args.pattern === 'string' ? args.pattern : 'General',
          complexity: typeof args.complexity === 'string' ? args.complexity : '',
          solved: args.solved === true,
          notes: typeof args.notes === 'string' ? args.notes : '',
        })
        return { status: 'done', record: { tool: name, ok: true, summary: `Logged coding problem "${created.title}" (${created.difficulty})`, data: created } }
      }

      case 'create_future_letter': {
        const created = await createLetter({
          title: String(args.title ?? 'Future Milestone'),
          body: String(args.body ?? ''),
          openOn: typeof args.openOn === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(args.openOn) ? args.openOn : todayKey(),
        })
        return { status: 'done', record: { tool: name, ok: true, summary: `Saved future letter "${created.title}" (${created.openOn})` } }
      }

      case 'complete_goal': {
        const q = String(args.query ?? '').trim().toLowerCase()
        const goal = getState().goals.find((g) => g.id === args.query || g.title.toLowerCase().includes(q))
        if (!goal) throw new Error(`Goal not found: ${String(args.query ?? '')}`)
        const completed = args.completed !== false
        await setGoalCompleted(goal.id, completed)
        return { status: 'done', record: { tool: name, ok: true, summary: `${completed ? 'Completed' : 'Reopened'} goal "${goal.title}"` } }
      }

      case 'check_or_request_permissions': {
        const snap = args.request ? await requestAllCorePermissions() : await getPermissionsSnapshot()
        return {
          status: 'done',
          record: {
            tool: name,
            ok: true,
            summary: `Permissions (${snap.platform}): notifications=${snap.notifications}, exactAlarms=${snap.exactAlarms}, mic=${snap.microphone}`,
            data: snap,
          },
        }
      }

      case 'test_alarm_ring': {
        const label = String(args.label ?? '4uLife Test Alarm').trim() || '4uLife Test Alarm'
        const custom = getState().settings.customTones?.[0]
        triggerAlarmRinging({
          id: 'ai-test',
          label,
          time: new Date().toTimeString().slice(0, 5),
          tone: custom ? (`custom:${custom.id}` as ReminderTone) : 'alarm',
        })
        return { status: 'done', record: { tool: name, ok: true, summary: `Triggered live ringing alarm screen ("${label}")` } }
      }

      case 'delete_entity': {
        const kind = String(args.entityType ?? '')
        const q = String(args.query ?? '').trim().toLowerCase()
        const s = getState()
        if (kind === 'subject') {
          const item = s.subjects.find((x) => x.id === args.query || x.name.toLowerCase().includes(q))
          if (!item) throw new Error(`Subject not found: ${q}`)
          await deleteSubject(item.id)
          return { status: 'done', record: { tool: name, ok: true, summary: `Deleted subject "${item.name}"` } }
        }
        if (kind === 'session') {
          const item = s.sessions.find((x) => x.id === args.query || x.title.toLowerCase().includes(q))
          if (!item) throw new Error(`Session not found: ${q}`)
          await deleteSession(item.id)
          return { status: 'done', record: { tool: name, ok: true, summary: `Deleted session "${item.title}"` } }
        }
        if (kind === 'exam') {
          const item = s.exams.find((x) => x.id === args.query || x.title.toLowerCase().includes(q))
          if (!item) throw new Error(`Exam not found: ${q}`)
          await deleteExam(item.id)
          return { status: 'done', record: { tool: name, ok: true, summary: `Deleted exam "${item.title}"` } }
        }
        if (kind === 'quick_note') {
          const item = (s.settings.quickNotes ?? []).find((x) => x.id === args.query || x.title.toLowerCase().includes(q))
          if (!item) throw new Error(`Note not found: ${q}`)
          await deleteQuickNote(item.id)
          return { status: 'done', record: { tool: name, ok: true, summary: `Deleted note "${item.title}"` } }
        }
        if (kind === 'expense') {
          const item = (s.settings.expenses ?? []).find((x) => x.id === args.query || x.note.toLowerCase().includes(q) || x.category.toLowerCase().includes(q))
          if (!item) throw new Error(`Expense not found: ${q}`)
          await deleteExpense(item.id)
          return { status: 'done', record: { tool: name, ok: true, summary: `Deleted expense ${item.amount}` } }
        }
        void updateCourse
        void toggleCodingProblemSolved
        throw new Error(`Unsupported entityType: ${kind}`)
      }

      case 'generate_pdf': {
        const title = String(args.title ?? '4uLife Document').trim() || '4uLife Document'
        const content = String(args.content ?? '').trim() || title
        const artifact = generatePdfArtifact({
          title,
          subtitle: typeof args.subtitle === 'string' ? args.subtitle : undefined,
          content,
          filename: typeof args.filename === 'string' ? args.filename : undefined,
        })
        return {
          status: 'done',
          record: {
            tool: name,
            ok: true,
            summary: `Generated PDF "${artifact.filename}" (${Math.max(1, Math.round(artifact.sizeBytes / 1024))} KB)`,
            artifact,
          },
        }
      }

      case 'generate_file': {
        const filename = String(args.filename ?? 'snippet.txt').trim() || 'snippet.txt'
        const content = String(args.content ?? '')
        const artifact = generateFileArtifact({
          filename,
          content,
          title: typeof args.title === 'string' ? args.title : undefined,
        })
        return {
          status: 'done',
          record: {
            tool: name,
            ok: true,
            summary: `Generated file "${artifact.filename}" (${Math.max(1, Math.round(artifact.sizeBytes / 1024))} KB)`,
            artifact,
          },
        }
      }

      case 'run_code_sandbox': {
        const title = String(args.title ?? 'Live Code Preview').trim() || 'Live Code Preview'
        const html = String(args.html ?? '').trim()
        if (!html) throw new Error('HTML/JS code is required to run in sandbox.')
        return {
          status: 'done',
          record: {
            tool: name,
            ok: true,
            summary: `Executed live sandbox "${title}"`,
            sandboxHtml: html,
            data: { title, height: Number(args.height) || 260 },
          },
        }
      }

      case 'apply_live_css_patch': {
        const css = String(args.css ?? '').trim()
        if (!css) throw new Error('CSS code is required.')
        const patch = applyLiveCssPatch({
          name: String(args.name ?? 'AI Style Patch'),
          description: typeof args.description === 'string' ? args.description : undefined,
          css,
        })
        return {
          status: 'done',
          record: {
            tool: name,
            ok: true,
            summary: `Applied live CSS patch "${patch.name}" (${patch.id})`,
            data: patch,
          },
        }
      }

      case 'create_custom_widget': {
        const html = String(args.html ?? '').trim()
        if (!html) throw new Error('Widget HTML/JS code is required.')
        const widget = createCustomWidgetPatch({
          name: String(args.name ?? 'AI Custom Widget'),
          description: typeof args.description === 'string' ? args.description : undefined,
          html,
          height: Number(args.height) || 280,
        })
        return {
          status: 'done',
          record: {
            tool: name,
            ok: true,
            summary: `Installed live Dashboard widget "${widget.name}"`,
            sandboxHtml: widget.code,
            data: widget,
          },
        }
      }

      case 'list_live_patches': {
        const patches = listLivePatches()
        return {
          status: 'done',
          record: {
            tool: name,
            ok: true,
            summary: `Found ${patches.length} live app patch(es)`,
            data: patches.map((p) => ({ id: p.id, kind: p.kind, name: p.name, enabled: p.enabled })),
          },
        }
      }

      case 'rollback_live_patch': {
        if (args.clearAll === true) {
          const cleared = clearAllLivePatches()
          return { status: 'done', record: { tool: name, ok: true, summary: `Cleared ${cleared} live patch(es) — app restored to default` } }
        }
        const removed = removeLivePatch(String(args.query ?? ''))
        if (!removed) throw new Error(`Live patch not found: ${String(args.query ?? '')}`)
        return { status: 'done', record: { tool: name, ok: true, summary: `Removed live patch "${removed.name}"` } }
      }

      case 'get_app_architecture': {
        const map = getAppArchitectureSummary()
        return { status: 'done', record: { tool: name, ok: true, summary: 'Loaded 4uLife architecture map', data: map } }
      }

      case 'github_list_files': {
        const listed = await githubListFiles(typeof args.path === 'string' ? args.path : '')
        return {
          status: 'done',
          record: {
            tool: name,
            ok: true,
            summary: `Listed ${listed.entries.length} entries in ${listed.repo}/${String(args.path ?? '')}`,
            data: listed,
          },
        }
      }

      case 'github_read_file': {
        const file = await githubReadFile(String(args.path ?? ''))
        return {
          status: 'done',
          record: {
            tool: name,
            ok: true,
            summary: `Read ${file.path} (${Math.max(1, Math.round(file.size / 1024))} KB from GitHub)`,
            data: { path: file.path, htmlUrl: file.htmlUrl, content: file.content.slice(0, 14_000) },
          },
        }
      }

      case 'github_propose_code_edit': {
        const committed = await githubCommitFileEdit({
          path: String(args.path ?? ''),
          content: String(args.content ?? ''),
          message: String(args.message ?? 'ai(code): update source file'),
          branchName: typeof args.branchName === 'string' ? args.branchName : undefined,
        })
        return {
          status: 'done',
          record: {
            tool: name,
            ok: true,
            summary: `Committed ${committed.path} to branch ${committed.branch} (${committed.commitSha.slice(0, 7)})`,
            data: committed,
          },
        }
      }

      case 'train_ai_memory': {
        const fact = String(args.fact ?? '').trim()
        if (!fact) throw new Error('Fact text is required.')
        const saved = addBrainFact(fact, typeof args.title === 'string' ? args.title : undefined)
        return {
          status: 'done',
          record: { tool: name, ok: true, summary: `Learned fact: "${saved.title}"`, data: saved },
        }
      }

      case 'train_ai_qa': {
        const saved = addBrainQa(String(args.question ?? ''), String(args.answer ?? ''))
        return {
          status: 'done',
          record: { tool: name, ok: true, summary: `Trained Q&A: "${saved.title.slice(0, 48)}"`, data: saved },
        }
      }

      case 'train_ai_skill': {
        const saved = addBrainSkill(String(args.trigger ?? ''), String(args.actionCommand ?? ''))
        return {
          status: 'done',
          record: { tool: name, ok: true, summary: `Learned custom skill "${saved.title}"`, data: saved },
        }
      }

      case 'search_ai_memory': {
        const hits = searchAiBrain(String(args.query ?? ''), 5)
        return {
          status: 'done',
          record: {
            tool: name,
            ok: true,
            summary: `Found ${hits.length} trained memory match(es)`,
            data: hits.map((h) => ({ kind: h.item.kind, title: h.item.title, content: h.item.content, score: Number(h.score.toFixed(2)) })),
          },
        }
      }

      case 'search_contacts': {
        const query = String(args.query ?? '').trim()
        const res = await searchDeviceContacts(query)
        if (!res.ok) {
          return {
            status: 'done',
            record: {
              tool: name,
              ok: false,
              summary: res.permissionRequired
                ? 'Contacts permission required — enable Contacts in Settings → App Permissions'
                : (res.note || 'Contacts unavailable on this platform'),
              data: res,
            },
          }
        }
        return {
          status: 'done',
          record: {
            tool: name,
            ok: true,
            summary: `Found ${res.contacts.length} contact(s) matching "${query}"`,
            data: res.contacts,
          },
        }
      }

      case 'call_phone': {
        const rawTarget = String(args.target ?? '').trim()
        if (!rawTarget) throw new Error('Phone number or contact name is required.')
        let number = rawTarget
        let matchedName = ''
        if (!/^[+0-9\s\-()*#]{3,}$/.test(rawTarget)) {
          const found = await searchDeviceContacts(rawTarget)
          if (found.ok && found.contacts.length > 0) {
            number = found.contacts[0].number
            matchedName = found.contacts[0].name
          } else {
            return {
              status: 'done',
              record: {
                tool: name,
                ok: false,
                summary: found.permissionRequired
                  ? `Need Contacts permission to look up "${rawTarget}" — grant Contacts in Settings or give me the phone number`
                  : `Could not find contact "${rawTarget}" — please pass the phone number directly`,
                data: found,
              },
            }
          }
        }
        const dialed = await dialPhoneNumber(number, Boolean(args.direct))
        return {
          status: 'done',
          record: {
            tool: name,
            ok: dialed.ok,
            summary: matchedName
              ? `Dialing ${matchedName} (${dialed.phone})`
              : `Dialing ${dialed.phone}`,
            data: { ...dialed, contactName: matchedName || undefined },
          },
        }
      }

      case 'send_sms': {
        const phone = String(args.phone ?? '').trim()
        const body = String(args.body ?? '')
        await sendDeviceSms(phone, body)
        return {
          status: 'done',
          record: { tool: name, ok: true, summary: `Opened SMS to ${phone}` },
        }
      }

      case 'send_whatsapp': {
        const phone = typeof args.phone === 'string' ? args.phone : ''
        const text = String(args.text ?? '')
        await sendWhatsappMessage(phone, text)
        return {
          status: 'done',
          record: { tool: name, ok: true, summary: phone ? `Opened WhatsApp chat with ${phone}` : 'Opened WhatsApp with message ready' },
        }
      }

      case 'compose_email': {
        const to = typeof args.to === 'string' ? args.to : ''
        const subject = String(args.subject ?? '')
        const body = String(args.body ?? '')
        await composeDeviceEmail({ to, subject, body })
        return {
          status: 'done',
          record: { tool: name, ok: true, summary: `Opened email draft "${subject || 'New Email'}"${to ? ` to ${to}` : ''}` },
        }
      }

      case 'open_email_inbox': {
        const res = await openEmailInbox()
        return {
          status: 'done',
          record: {
            tool: name,
            ok: res.ok,
            summary: res.platform === 'android' ? 'Opened Email / Gmail inbox app' : 'Opened Gmail inbox in browser',
            data: {
              ...res,
              note: 'For privacy/OS security, apps cannot silently read private Gmail messages without OAuth; screenshot or paste any email here and I will summarize/reply immediately.',
            },
          },
        }
      }

      case 'set_native_alarm': {
        const timeStr = String(args.time ?? '').trim()
        const match = /^(\d{1,2}):(\d{2})$/.exec(timeStr)
        if (!match) throw new Error('Time must be HH:mm (e.g. 07:30).')
        const hour = Number(match[1])
        const minute = Number(match[2])
        const label = String(args.label ?? '4uLife Alarm').trim()
        const padded = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
        await createAlarm({ label, time: padded, enabled: true })
        await syncReminders(getState().settings.reminders).catch(() => undefined)
        const nativeRes = await setNativeSystemAlarm(hour, minute, label)
        return {
          status: 'done',
          record: {
            tool: name,
            ok: true,
            summary: nativeRes.native
              ? `Set Android System Clock & 4uLife alarm "${label}" at ${padded}`
              : `Set 4uLife alarm "${label}" at ${padded}`,
            data: { time: padded, label, nativeClockOpened: nativeRes.native },
          },
        }
      }

      case 'open_mobile_app': {
        const app = String(args.app ?? 'chrome')
        const query = typeof args.query === 'string' ? args.query : ''
        const res = await openMobileApp(app, query)
        return {
          status: 'done',
          record: { tool: name, ok: res.ok, summary: `Opened ${app}${query ? ` (${query})` : ''}` },
        }
      }

      case 'open_maps': {
        const query = String(args.query ?? '').trim()
        const res = await openMobileApp('maps', query)
        return {
          status: 'done',
          record: { tool: name, ok: res.ok, summary: `Opened Maps for "${query}"` },
        }
      }

      case 'get_device_status': {
        const snap = await getDeviceStatusSnapshot()
        const freeLabel = snap.freeBytes > 0 ? formatBytesReadable(snap.freeBytes) : 'N/A'
        const totalLabel = snap.totalBytes > 0 ? formatBytesReadable(snap.totalBytes) : 'N/A'
        const cacheLabel = formatBytesReadable(snap.appCacheBytes)
        const batLabel = snap.batteryPercent >= 0 ? `${snap.batteryPercent}%${snap.isCharging ? ' ⚡' : ''}` : 'N/A'
        return {
          status: 'done',
          record: {
            tool: name,
            ok: true,
            summary: `Device (${snap.platform}): Free ${freeLabel} / ${totalLabel} · Cache ${cacheLabel} · Battery ${batLabel}`,
            data: { ...snap, freeLabel, totalLabel, cacheLabel, batLabel },
          },
        }
      }

      case 'clear_app_cache': {
        const res = await clearAppCacheStorage()
        let openedCleaner = false
        if (args.openSystemCleaner) {
          const s = await openDeviceSettingsScreen('storage')
          openedCleaner = s.ok
        }
        const freedLabel = formatBytesReadable(res.freedBytes)
        return {
          status: 'done',
          record: {
            tool: name,
            ok: res.ok,
            summary: `Cleared 4uLife cache (${freedLabel} freed)${openedCleaner ? ' & opened Android Storage Manager' : ''}`,
            data: { ...res, freedLabel, openedCleaner },
          },
        }
      }

      case 'open_device_settings': {
        const section = (['storage', 'notifications', 'app', 'wifi', 'battery', 'general'].includes(String(args.section))
          ? String(args.section)
          : 'general') as 'storage' | 'notifications' | 'app' | 'wifi' | 'battery' | 'general'
        const res = await openDeviceSettingsScreen(section)
        return {
          status: 'done',
          record: {
            tool: name,
            ok: true,
            summary: res.native
              ? `Opened Android ${section} settings`
              : `Android system settings (${section}) are available on the Android APK app`,
            data: res,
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
