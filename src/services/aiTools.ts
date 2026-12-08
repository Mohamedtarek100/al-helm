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
  deleteFlashcard,
  deleteGoal,
  deleteHabit,
  deleteJournalEntry,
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
import { computeCompanyAnalytics, computeOkrProgress } from './companyAnalytics'
import { createId, nowIso } from './persistence/repository'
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
import {
  githubCommitFileEdit,
  githubCreatePullRequest,
  githubListFiles,
  githubPatchFile,
  githubReadFile,
  githubSearchCode,
  loadGitHubBridgeConfig,
} from './githubCodeBridge'
import {
  facebookListPosts,
  facebookPublishPost,
  getConnectedAppsSummary,
  gmailListMessages,
  gmailModifyMessage,
  gmailReadMessage,
  gmailSendMessage,
  outlookListCalendar,
  outlookListMessages,
  outlookSendMessage,
  whatsappCloudSendMessage,
} from './connectedApps'
import { addBrainFact, addBrainQa, addBrainSkill, searchAiBrain } from './aiMemory'
import { getAdminOverview, sendAnnouncement } from './edge/admin'
import { getAdminGateState } from './edge/adminGate'
import {
  addDeviceCalendarEvent,
  checkNotificationBridgeAccess,
  clearAppCacheStorage,
  composeDeviceEmail,
  controlDeviceMediaPlayback,
  copyDeviceClipboard,
  dialPhoneNumber,
  formatBytesReadable,
  getDeviceStatusSnapshot,
  getRecentAppNotifications,
  launchDeviceApp,
  listDeviceInstalledApps,
  openDeviceSettingsScreen,
  openEmailInbox,
  openExternalUrl,
  openMobileApp,
  openNotificationBridgeSettings,
  replyToAppNotification,
  searchDeviceContacts,
  sendDeviceSms,
  sendWhatsappMessage,
  setDeviceVolume,
  setNativeCountdownTimer,
  setNativeSystemAlarm,
  shareDeviceText,
  toggleDeviceFlashlight,
  vibrateDevice,
} from './deviceBridge'
import {
  registerSessionArtifact,
  runCloudEditImage,
  runCloudGenerateImage,
  runCloudPython,
  runCloudReadUrl,
  runCloudWebSearch,
} from './aiCloudActions'
import {
  applyPixelImageEdits,
  type ImageCropRatio,
  type ImageFilterPreset,
} from './imageEditor'
import { runDeepResearchAgent, type DeepResearchDepth } from './deepResearch'
import {
  createEmptyBoard,
  loadBoards,
  makeBoardId,
  saveBoards,
  STICKY_COLORS,
  type BoardPaper,
  type BoardShape,
  type BoardStickyNode,
  type BoardTextNode,
} from './whiteboardAi'
import { describeToolCall, emitAgentProgress, getAgentUiContext } from './aiProgress'
import { computeHabitStreak } from './csTools'
import type { AmbientKind } from './ambientAudio'
import type { CompanyHubData, CompanyOkr, CompanyProject, CompanyProjectStatus, CompanyStage, CompanyTransaction, CsAccentPreset, ReminderTone, SessionType, SubjectColorKey, TaskCategory, TaskPriority, Weekday } from '../types'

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

export interface ToolSourceItem {
  title: string
  url: string
  source?: string
  snippet?: string
}

export interface ToolExecutionRecord {
  tool: string
  summary: string
  ok: boolean
  data?: unknown
  artifact?: AiGeneratedArtifact
  sandboxHtml?: string
  sources?: ToolSourceItem[]
  codeOutput?: { language: string; stdout: string; ok: boolean }
  imageDataUrl?: string
  imagePrompt?: string
  undoId?: string
}

export interface PendingToolConfirmation {
  id: string
  tool: string
  args: Record<string, unknown>
  description: string
  /** Optional rich visual code diff preview shown for AI app-code edit approvals. */
  codeDiff?: {
    path: string
    message: string
    branch?: string
    removed: string
    added: string
    openPr?: boolean
  }
}

export type ToolExecOutcome =
  | { status: 'done'; record: ToolExecutionRecord }
  | { status: 'needs_confirmation'; pending: PendingToolConfirmation }

/* ---- 1-Tap Undo Registry for Instant Unrestricted AI Deletions ---- */
const undoRegistry = new Map<string, { label: string; restore: () => Promise<string> }>()

function registerAiUndo(label: string, restore: () => Promise<string>): string {
  const id = `undo_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`
  undoRegistry.set(id, { label, restore })
  if (undoRegistry.size > 30) {
    const firstKey = undoRegistry.keys().next().value
    if (firstKey) undoRegistry.delete(firstKey)
  }
  return id
}

export async function undoAiAction(undoId: string): Promise<{ ok: boolean; summary: string }> {
  const entry = undoRegistry.get(undoId)
  if (!entry) return { ok: false, summary: 'Nothing left to undo.' }
  undoRegistry.delete(undoId)
  try {
    const summary = await entry.restore()
    return { ok: true, summary }
  } catch (err) {
    return { ok: false, summary: err instanceof Error ? err.message : 'Undo failed.' }
  }
}

/** Tools that modify external repos, send real external messages/posts, or broadcast to other users ALWAYS require explicit user approval first. */
const EXTERNAL_CONFIRM_TOOLS = new Set([
  'github_propose_code_edit',
  'github_patch_file',
  'github_create_pr',
  'admin_send_announcement',
  'gmail_send_email',
  'outlook_send_email',
  'whatsapp_send_direct',
  'facebook_publish_post',
  'reply_mobile_notification',
])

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
          enum: ['/', '/tasks', '/schedule', '/calendar', '/focus', '/courses', '/automations', '/whiteboard', '/company', '/studio', '/tools', '/progress', '/review', '/exams', '/notifications', '/settings', '/admin'],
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
    description: 'Open a specific Android system settings screen (storage, notifications, app, wifi, bluetooth, display, battery, general).',
    parameters: {
      type: 'object',
      properties: {
        section: {
          type: 'string',
          description: 'Settings section to open',
          enum: ['storage', 'notifications', 'app', 'wifi', 'bluetooth', 'display', 'battery', 'general'],
        },
      },
      required: ['section'],
    },
  },
  // ---- v2.2.0 Web Search, URL/YouTube Reader, Cloud Python Runner, Full-App Omniscience & Deep Mobile Hardware Controls (16 Tools -> 88 Total!) ----
  {
    name: 'web_search',
    description: 'Search the live internet (Wikipedia EN/AR, Stack Overflow, GitHub, Hacker News, DuckDuckGo + optional deep reading) for up-to-date answers, docs, news, or libraries. Always cite returned URLs as Markdown links!',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Search query (Arabic or English)' },
        deep: { type: 'boolean', description: 'Set true to deeply read and synthesize top URLs' },
      },
      required: ['query'],
    },
  },
  {
    name: 'read_url',
    description: 'Read and analyze ANY live webpage, documentation page, article, GitHub link, or YouTube video URL.',
    parameters: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'Full http:// or https:// URL' },
        question: { type: 'string', description: 'Optional specific question or summary instruction' },
      },
      required: ['url'],
    },
  },
  {
    name: 'run_code',
    description: 'Execute real code and return actual output! Supports Python (runs on live cloud Python runtime) AND JavaScript / HTML / CSS / SVG (runs in live interactive sandbox preview).',
    parameters: {
      type: 'object',
      properties: {
        language: { type: 'string', description: 'Programming language', enum: ['python', 'javascript', 'html', 'svg'] },
        code: { type: 'string', description: 'Source code to execute' },
      },
      required: ['language', 'code'],
    },
  },
  {
    name: 'get_full_snapshot',
    description: 'Read complete detailed app data across ALL sections (tasks, subjects, schedule, focus, courses, automations, exams, habits, flashcards, notes, coding, budget, journal, goals, artworks, challenges, letters, alarms, notifications) for comprehensive reports, audits & deep understanding.',
    parameters: {
      type: 'object',
      properties: {
        section: {
          type: 'string',
          description: 'Specific section or "all"',
          enum: ['all', 'tasks', 'courses', 'focus', 'schedule', 'exams', 'habits', 'notes', 'budget', 'journal', 'goals', 'artworks', 'automations', 'coding', 'flashcards'],
        },
      },
    },
  },
  {
    name: 'search_app',
    description: 'Full-text search across EVERY section of the user’s 4uLife data (tasks, notes, courses, lessons, journal, goals, exams, subjects, flashcards, expenses, coding problems, automations, alarms, letters).',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Keyword to search across the entire app' },
      },
      required: ['query'],
    },
  },
  {
    name: 'generate_report',
    description: 'Build a comprehensive statistics & productivity report (daily, weekly, monthly, or full) covering tasks, focus hours, streaks, habits, courses, budget, subjects & deadlines — optionally also generating a downloadable In-App PDF!',
    parameters: {
      type: 'object',
      properties: {
        period: { type: 'string', description: 'Report horizon', enum: ['daily', 'weekly', 'monthly', 'full'] },
        exportPdf: { type: 'boolean', description: 'Set true to also generate a formatted A4 PDF artifact viewable in-app' },
      },
    },
  },
  {
    name: 'toggle_flashlight',
    description: 'Turn the Android phone camera flashlight / torch ON or OFF.',
    parameters: {
      type: 'object',
      properties: {
        enabled: { type: 'boolean', description: 'true to turn flashlight ON, false for OFF (omit to toggle)' },
      },
    },
  },
  {
    name: 'set_volume',
    description: 'Set Android phone volume level (0..100%) for media, ring, alarm, notification, or call.',
    parameters: {
      type: 'object',
      properties: {
        stream: { type: 'string', description: 'Audio stream', enum: ['media', 'ring', 'alarm', 'notification', 'call'] },
        levelPercent: { type: 'number', description: 'Volume percentage from 0 (mute) to 100 (max)' },
      },
      required: ['levelPercent'],
    },
  },
  {
    name: 'vibrate_device',
    description: 'Vibrate the user’s phone for haptic feedback or attention.',
    parameters: {
      type: 'object',
      properties: {
        durationMs: { type: 'number', description: 'Duration in milliseconds (50..2000)' },
      },
    },
  },
  {
    name: 'set_timer',
    description: 'Start a real native Android system countdown timer in the Clock app.',
    parameters: {
      type: 'object',
      properties: {
        seconds: { type: 'number', description: 'Timer duration in seconds' },
        message: { type: 'string', description: 'Timer label' },
      },
      required: ['seconds'],
    },
  },
  {
    name: 'add_calendar_event',
    description: 'Add a real event into the user’s phone Calendar app (or Google Calendar on web).',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Event title' },
        date: { type: 'string', description: 'YYYY-MM-DD date' },
        startTime: { type: 'string', description: 'HH:mm 24h start time' },
        durationMinutes: { type: 'number', description: 'Duration in minutes (default 60)' },
        location: { type: 'string', description: 'Optional location' },
        description: { type: 'string', description: 'Optional notes' },
      },
      required: ['title'],
    },
  },
  {
    name: 'list_installed_apps',
    description: 'List installed launchable apps on the user’s Android phone (optionally filtered by name).',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Optional app name filter' },
      },
    },
  },
  {
    name: 'launch_app',
    description: 'Launch ANY installed app on the user’s Android phone by name or package (e.g. Telegram, Instagram, Spotify, Notion, Calculator, Camera, WhatsApp, Gmail).',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'App display name or package name' },
      },
      required: ['query'],
    },
  },
  {
    name: 'open_url',
    description: 'Open any https:// link directly in the user’s browser or native Android app.',
    parameters: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'Full http:// or https:// URL' },
      },
      required: ['url'],
    },
  },
  {
    name: 'share_text',
    description: 'Open the native Android / browser Share Sheet with text ready to share to any app.',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Share title' },
        text: { type: 'string', description: 'Text content to share' },
      },
      required: ['text'],
    },
  },
  {
    name: 'copy_to_clipboard',
    description: 'Copy text, code, or a summary directly to the device clipboard.',
    parameters: {
      type: 'object',
      properties: {
        text: { type: 'string', description: 'Text to copy' },
      },
      required: ['text'],
    },
  },
  {
    name: 'get_company_overview',
    description: 'Read full My Company Hub data & executive analytics (company profile, revenue, expenses, net profit, margin, runway, OKRs, projects/clients pipeline, team, decisions).',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'update_company_profile',
    description: 'Update My Company name, tagline, vision, industry, stage, currency, monthlyRevenueTarget, or cashReserve.',
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Company name' },
        tagline: { type: 'string', description: 'Short tagline' },
        vision: { type: 'string', description: 'Vision or mission statement' },
        industry: { type: 'string', description: 'Industry/domain' },
        stage: { type: 'string', description: 'Stage', enum: ['idea', 'mvp', 'traction', 'growth', 'scale'] },
        currency: { type: 'string', description: 'Currency', enum: ['EGP', 'USD', 'SAR', 'EUR'] },
        monthlyRevenueTarget: { type: 'number', description: 'Monthly revenue goal' },
        cashReserve: { type: 'number', description: 'Current cash reserve' },
      },
    },
  },
  {
    name: 'add_company_okr',
    description: 'Add a strategic Objective & Key Result (OKR) to My Company Hub.',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Objective title' },
        quarter: { type: 'string', description: 'Quarter e.g. Q1, Q2, Q3, Q4' },
        category: { type: 'string', description: 'Category', enum: ['product', 'growth', 'revenue', 'team', 'ops'] },
        owner: { type: 'string', description: 'Responsible owner' },
        keyResultTitle: { type: 'string', description: 'Optional measurable key result title' },
        target: { type: 'number', description: 'Numeric target (default 100)' },
        unit: { type: 'string', description: 'Unit e.g. %, clients, EGP' },
      },
      required: ['title'],
    },
  },
  {
    name: 'update_company_okr_progress',
    description: 'Update progress percentage (0-100) or status of a Company OKR matched by id or title.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'OKR id or title substring' },
        progress: { type: 'number', description: 'Progress percentage 0..100' },
        status: { type: 'string', description: 'Status', enum: ['on_track', 'at_risk', 'done'] },
      },
      required: ['query'],
    },
  },
  {
    name: 'add_company_project',
    description: 'Add a client deal or internal project to My Company pipeline.',
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Project or product name' },
        client: { type: 'string', description: 'Client name' },
        status: { type: 'string', description: 'Pipeline status', enum: ['lead', 'active', 'review', 'delivered'] },
        value: { type: 'number', description: 'Contract / deal value' },
        deadline: { type: 'string', description: 'YYYY-MM-DD deadline' },
        contactPhone: { type: 'string', description: 'Optional phone' },
        contactEmail: { type: 'string', description: 'Optional email' },
      },
      required: ['name'],
    },
  },
  {
    name: 'add_company_transaction',
    description: 'Record a company revenue income or business expense in My Company financial ledger.',
    parameters: {
      type: 'object',
      properties: {
        kind: { type: 'string', description: 'revenue or expense', enum: ['revenue', 'expense'] },
        amount: { type: 'number', description: 'Positive amount' },
        category: { type: 'string', description: 'Category e.g. Client Deal, SaaS, Marketing, Infra' },
        note: { type: 'string', description: 'Optional description' },
        date: { type: 'string', description: 'YYYY-MM-DD (defaults to today)' },
      },
      required: ['kind', 'amount'],
    },
  },
  {
    name: 'bulk_delete_tasks',
    description: 'Delete MULTIPLE or ALL matching tasks in ONE single instant call (no loop, no per-task stop). ALWAYS use this whenever the user says "delete my tasks", "clear tasks", "امسح التسكات اللي عليا", "امسح المهام المكتملة", or deletes more than 1 task!',
    parameters: {
      type: 'object',
      properties: {
        filter: {
          type: 'string',
          description: 'Which tasks to delete: all, open (unfinished tasks), completed, today, overdue, urgent, high, medium, low',
          enum: ['all', 'open', 'completed', 'today', 'overdue', 'urgent', 'high', 'medium', 'low'],
        },
        query: { type: 'string', description: 'Optional keyword substring to narrow which tasks to delete' },
      },
      required: ['filter'],
    },
  },
  {
    name: 'bulk_complete_tasks',
    description: 'Mark MULTIPLE or ALL matching tasks as completed (or reopen them) in ONE instant call.',
    parameters: {
      type: 'object',
      properties: {
        filter: {
          type: 'string',
          description: 'Which tasks to toggle',
          enum: ['all', 'open', 'today', 'overdue', 'urgent', 'high'],
        },
        completed: { type: 'boolean', description: 'true to mark done (default), false to reopen' },
        query: { type: 'string', description: 'Optional keyword filter' },
      },
      required: ['filter'],
    },
  },
  {
    name: 'bulk_update_tasks',
    description: 'Update dueDate, dueTime, or priority across MULTIPLE matching tasks in ONE instant call.',
    parameters: {
      type: 'object',
      properties: {
        filter: { type: 'string', description: 'Which tasks to update', enum: ['all', 'open', 'today', 'overdue'] },
        query: { type: 'string', description: 'Optional keyword filter' },
        dueDate: { type: 'string', description: 'New YYYY-MM-DD due date' },
        dueTime: { type: 'string', description: 'New HH:mm time' },
        priority: { type: 'string', description: 'New priority', enum: ['urgent', 'high', 'medium', 'low'] },
      },
      required: ['filter'],
    },
  },
  {
    name: 'bulk_delete_items',
    description: 'Delete MULTIPLE or ALL matching items from ANY collection in the app in ONE instant call (alarms, quick_notes, expenses, courses, automations, exams, sessions, habits, flashcards, goals, journal, notifications, company_okrs, company_projects, company_transactions).',
    parameters: {
      type: 'object',
      properties: {
        collection: {
          type: 'string',
          description: 'Target collection to clear or filter-delete',
          enum: [
            'alarms',
            'quick_notes',
            'expenses',
            'courses',
            'automations',
            'exams',
            'sessions',
            'habits',
            'flashcards',
            'goals',
            'journal',
            'notifications',
            'company_okrs',
            'company_projects',
            'company_transactions',
          ],
        },
        query: { type: 'string', description: 'Optional keyword substring; omit to clear all items in that collection' },
      },
      required: ['collection'],
    },
  },
  {
    name: 'generate_image',
    description: 'Generate a real high-resolution AI image from an Arabic or English description and display it directly inside the chat (downloadable, editable, and insertable into Whiteboard).',
    parameters: {
      type: 'object',
      properties: {
        prompt: { type: 'string', description: 'Detailed description of the image to generate' },
        style: {
          type: 'string',
          description: 'Visual style preset',
          enum: ['auto', 'realistic', 'cinematic', 'illustration', '3d', 'logo', 'anime', 'minimal', 'watercolor'],
        },
        aspectRatio: {
          type: 'string',
          description: 'Image aspect ratio',
          enum: ['1:1', '16:9', '9:16', '4:3', '3:4'],
        },
      },
      required: ['prompt'],
    },
  },
  {
    name: 'edit_image',
    description: 'Edit the user’s attached photo OR the latest image in the conversation. Supports BOTH AI generative editing (change background, restyle, anime, 3D, add/remove elements) AND exact lossless pixel editing (filters, brightness, contrast, saturation, blur, vignette, rotate, flip, crop ratio, top/bottom Arabic or English text captions).',
    parameters: {
      type: 'object',
      properties: {
        instruction: { type: 'string', description: 'What to edit or change in the image' },
        mode: { type: 'string', description: 'auto, ai_restyle (generative AI), or pixel_edit (exact photo filters/crop/text)', enum: ['auto', 'ai_restyle', 'pixel_edit'] },
        filter: { type: 'string', description: 'Optional exact filter preset', enum: ['none', 'noir', 'warm', 'cyber', 'vintage', 'vivid', 'rose', 'sepia', 'invert'] },
        brightness: { type: 'number', description: 'Brightness delta -100..+100' },
        contrast: { type: 'number', description: 'Contrast delta -100..+100' },
        saturation: { type: 'number', description: 'Saturation delta -100..+100' },
        blur: { type: 'number', description: 'Blur radius 0..12' },
        vignette: { type: 'number', description: 'Vignette strength 0..100' },
        rotate: { type: 'number', description: 'Rotation degrees: 0, 90, 180, or 270' },
        flipH: { type: 'boolean', description: 'Mirror horizontally' },
        flipV: { type: 'boolean', description: 'Flip vertically' },
        cropRatio: { type: 'string', description: 'Crop aspect ratio', enum: ['original', '1:1', '16:9', '9:16', '4:3', '4:5'] },
        topText: { type: 'string', description: 'Optional top caption/title text overlay (supports Arabic RTL & English)' },
        bottomText: { type: 'string', description: 'Optional bottom caption/watermark text overlay' },
        textColor: { type: 'string', description: 'Hex text color e.g. #FFFFFF or #FACC15' },
        aspectRatio: { type: 'string', description: 'Output aspect ratio for generative edit', enum: ['1:1', '16:9', '9:16', '4:3', '3:4'] },
      },
      required: ['instruction'],
    },
  },
  {
    name: 'deep_research',
    description: 'Run a genuine multi-minute, multi-wave Deep Research investigation (plans sub-questions, searches Google Grounding + Wikipedia + arXiv + GitHub + HN + SO, reads full web pages, checks gaps/contradictions, and writes a comprehensive cited executive report).',
    parameters: {
      type: 'object',
      properties: {
        topic: { type: 'string', description: 'Research question or topic to investigate deeply' },
        depth: { type: 'string', description: 'fast (30-60s), deep (1.5-3m), or ultra (3-5m)', enum: ['fast', 'deep', 'ultra'] },
      },
      required: ['topic'],
    },
  },
  {
    name: 'create_whiteboard_diagram',
    description: 'Create a brand-new structured Smart Whiteboard mind-map or workflow diagram with colored cards and connecting arrows, then open /whiteboard automatically.',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Board / mind-map title' },
        paper: { type: 'string', description: 'Paper background', enum: ['dots', 'grid', 'lined', 'white', 'cream', 'dark'] },
        nodes: { type: 'string', description: 'Newline-separated sections formatted as "Heading: point 1; point 2; point 3"' },
      },
      required: ['title', 'nodes'],
    },
  },
  {
    name: 'github_search_code',
    description: 'Search files and code symbols across the 4uLife GitHub repository (Mohamedtarek100/al-helm) to locate exact components, styles, or services before proposing a code edit.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Filename, component name, or code keyword to search for' },
      },
      required: ['query'],
    },
  },
  {
    name: 'github_patch_file',
    description: 'Propose a targeted search-and-replace code edit on any source file in Mohamedtarek100/al-helm. Shows a visual red/green diff card and commits to a safe branch (and optionally opens a Pull Request) ONLY after the user approves.',
    sensitive: true,
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'File path in repo, e.g. src/pages/HomePage.tsx' },
        find: { type: 'string', description: 'Exact existing code snippet to replace (read the file first!)' },
        replace: { type: 'string', description: 'New replacement code snippet' },
        message: { type: 'string', description: 'Clear commit message' },
        branchName: { type: 'string', description: 'Optional branch name (defaults to ai-edit/...)' },
        openPr: { type: 'boolean', description: 'Set true to automatically open a GitHub Pull Request after commit' },
      },
      required: ['path', 'find', 'replace', 'message'],
    },
  },
  {
    name: 'github_create_pr',
    description: 'Open a real GitHub Pull Request from an ai-edit branch into the base branch after user approval.',
    sensitive: true,
    parameters: {
      type: 'object',
      properties: {
        headBranch: { type: 'string', description: 'Source branch name (e.g. ai-edit/...)' },
        title: { type: 'string', description: 'Pull Request title' },
        body: { type: 'string', description: 'Summary of the changes' },
      },
      required: ['headBranch', 'title'],
    },
  },
  {
    name: 'get_connected_apps_status',
    description: 'Check live connection status of Gmail API, Outlook Graph API, WhatsApp Cloud API, Facebook Graph API, GitHub Code Bridge, and Android Live Notification Bridge.',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'gmail_list_emails',
    description: 'List or search real emails from the user’s connected Gmail inbox (returns sender, subject, date, snippet, unread status, and message id).',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Optional Gmail search query (e.g. is:unread, from:boss, invoice)' },
        maxResults: { type: 'number', description: 'Max emails to return (1-20, default 8)' },
      },
    },
  },
  {
    name: 'gmail_read_email',
    description: 'Read the full text content of a specific Gmail message by id.',
    parameters: {
      type: 'object',
      properties: {
        messageId: { type: 'string', description: 'Gmail message ID from gmail_list_emails' },
      },
      required: ['messageId'],
    },
  },
  {
    name: 'gmail_send_email',
    description: 'Send a real email directly from the user’s connected Gmail account (requires user confirmation).',
    sensitive: true,
    parameters: {
      type: 'object',
      properties: {
        to: { type: 'string', description: 'Recipient email address' },
        subject: { type: 'string', description: 'Email subject' },
        body: { type: 'string', description: 'Email body text' },
      },
      required: ['to', 'subject', 'body'],
    },
  },
  {
    name: 'gmail_manage_email',
    description: 'Mark a Gmail message as read, archive it, or move it to trash.',
    parameters: {
      type: 'object',
      properties: {
        messageId: { type: 'string', description: 'Gmail message ID' },
        action: { type: 'string', description: 'Action to perform', enum: ['mark_read', 'archive', 'trash'] },
      },
      required: ['messageId', 'action'],
    },
  },
  {
    name: 'outlook_list_emails',
    description: 'List or search real emails from the user’s connected Outlook / Microsoft 365 inbox.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Optional search keyword' },
        top: { type: 'number', description: 'Number of messages (1-20, default 8)' },
      },
    },
  },
  {
    name: 'outlook_send_email',
    description: 'Send a real email via the user’s connected Outlook / Microsoft Graph account (requires confirmation).',
    sensitive: true,
    parameters: {
      type: 'object',
      properties: {
        to: { type: 'string', description: 'Recipient email address' },
        subject: { type: 'string', description: 'Email subject' },
        body: { type: 'string', description: 'Email text body' },
      },
      required: ['to', 'subject', 'body'],
    },
  },
  {
    name: 'outlook_list_calendar',
    description: 'Read upcoming calendar events from the user’s connected Outlook / Microsoft 365 calendar.',
    parameters: {
      type: 'object',
      properties: {
        top: { type: 'number', description: 'Max events to fetch (default 10)' },
      },
    },
  },
  {
    name: 'whatsapp_send_direct',
    description: 'Send a real direct WhatsApp message via connected Meta WhatsApp Cloud API (or open prefilled WhatsApp chat if Cloud API is not linked). Requires user confirmation.',
    sensitive: true,
    parameters: {
      type: 'object',
      properties: {
        phone: { type: 'string', description: 'Recipient phone number with country code (e.g. 2010...)' },
        text: { type: 'string', description: 'Message text to send' },
      },
      required: ['phone', 'text'],
    },
  },
  {
    name: 'facebook_list_posts',
    description: 'Read recent posts from the user’s connected Facebook Page or account.',
    parameters: {
      type: 'object',
      properties: {
        limit: { type: 'number', description: 'Number of posts (default 6)' },
      },
    },
  },
  {
    name: 'facebook_publish_post',
    description: 'Publish a real post to the user’s connected Facebook Page/feed via Meta Graph API (requires explicit user confirmation).',
    sensitive: true,
    parameters: {
      type: 'object',
      properties: {
        message: { type: 'string', description: 'Post text content to publish' },
      },
      required: ['message'],
    },
  },
  {
    name: 'read_mobile_notifications',
    description: 'Read live incoming mobile notifications captured on Android (WhatsApp, WhatsApp Business, Facebook, Messenger, Gmail, Outlook, Telegram, SMS) via the official Android NotificationListener Bridge, including whether each message supports Direct Reply.',
    parameters: {
      type: 'object',
      properties: {
        app: { type: 'string', description: 'Optional filter: whatsapp, messenger, facebook, gmail, outlook, telegram, or all' },
        limit: { type: 'number', description: 'Max notifications to return (default 12)' },
      },
    },
  },
  {
    name: 'reply_mobile_notification',
    description: 'Send a real Android Direct Reply (RemoteInput) directly to an incoming WhatsApp, Messenger, Telegram, or SMS notification using its key from read_mobile_notifications (requires user confirmation).',
    sensitive: true,
    parameters: {
      type: 'object',
      properties: {
        key: { type: 'string', description: 'Notification key returned by read_mobile_notifications' },
        message: { type: 'string', description: 'Reply text to send' },
      },
      required: ['key', 'message'],
    },
  },
  {
    name: 'control_media_playback',
    description: 'Control active phone media playback on Android (play_pause, play, pause, next, previous).',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', description: 'Playback command', enum: ['play_pause', 'play', 'pause', 'next', 'previous'] },
      },
      required: ['action'],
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
  const ui = getAgentUiContext()
  const courses = (s.settings.courses ?? []).slice(0, 6).map((c) => {
    const done = c.lessons.filter((l) => l.completed).length
    return { title: c.title, progress: `${done}/${c.lessons.length}`, status: c.status }
  })
  return JSON.stringify({
    now: new Date().toISOString(),
    today,
    currentRoute: ui.route,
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
      focusTodayMinutes: analytics.focus.todayMinutes,
      focusLast7Minutes: analytics.focus.last7Minutes,
      focusTotalMinutes: analytics.focus.totalMinutes,
      streakDays: analytics.focus.streakDays,
      completionRate: analytics.tasks.completionRate,
      overdueTasks: analytics.tasks.overdue,
      peakWindow: analytics.peakWindow,
      dueFlashcards: analytics.flashcards.dueToday,
      budgetUsedPercent: analytics.budget.budgetUsedPercent,
      monthlyExpense: analytics.budget.totalExpense,
      monthlyIncome: analytics.budget.totalIncome,
    },
    counts: {
      openTasks: openTasks.length,
      completedTasks: s.tasks.length - openTasks.length,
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
      journal: s.journal.length,
      goals: s.goals.length,
      artworks: s.artworks.length,
      challenges: s.challenges.length,
      letters: s.letters.length,
      unreadNotifications: s.notifications.filter((n) => !n.read).length,
    },
    topOpenTasks: openTasks.slice(0, 6).map((t) => ({ title: t.title, due: t.dueDate, priority: t.priority })),
    activeCourses: courses,
    company: s.settings.companyHub && (s.settings.workspaceTheme === 'cs' || s.settings.companyHub.profile.name || s.settings.companyHub.okrs.length > 0)
      ? {
          name: s.settings.companyHub.profile.name || 'My Company',
          stage: s.settings.companyHub.profile.stage,
          okrs: s.settings.companyHub.okrs.length,
          projects: s.settings.companyHub.projects.length,
          transactions: s.settings.companyHub.transactions.length,
        }
      : undefined,
    focusTimer: { running: focus.running, kind: focus.kind, remainingSeconds: focus.remaining },
    isAdmin,
  })
}

export async function executeAgentTool(
  name: string,
  args: Record<string, unknown>,
  options: {
    navigate?: (path: string) => void
    confirmed?: boolean
    unrestricted?: boolean
    activeImageDataUrl?: string
    conversationContext?: string
    signal?: AbortSignal
  } = {},
): Promise<ToolExecOutcome> {
  const def = AI_TOOL_DEFS.find((t) => t.name === name)
  const isExternalConfirm = EXTERNAL_CONFIRM_TOOLS.has(name)
  const isSensitive = Boolean(def?.sensitive) || (name === 'manage_notifications' && args.action === 'clear_all')

  // In Unrestricted Mode (default ON for user's own app), ALL user-owned in-app tools run instantly without nagging confirmation popups (backed by 1-tap Undo!).
  // External repo pushes, real external emails/WhatsApp/Facebook posts & admin broadcasts ALWAYS require explicit confirmation.
  const needsConfirm = isSensitive && !options.confirmed && (isExternalConfirm || !options.unrestricted)

  if (needsConfirm) {
    let codeDiff: PendingToolConfirmation['codeDiff']
    if (name === 'github_patch_file') {
      codeDiff = {
        path: String(args.path ?? ''),
        message: String(args.message ?? 'ai(code): targeted patch'),
        branch: typeof args.branchName === 'string' && args.branchName.trim() ? args.branchName.trim() : 'ai-edit/...',
        removed: String(args.find ?? '').slice(0, 1200),
        added: String(args.replace ?? '').slice(0, 1200),
        openPr: Boolean(args.openPr),
      }
    } else if (name === 'github_propose_code_edit') {
      codeDiff = {
        path: String(args.path ?? ''),
        message: String(args.message ?? 'ai(code): update source file'),
        branch: typeof args.branchName === 'string' && args.branchName.trim() ? args.branchName.trim() : 'ai-edit/...',
        removed: '',
        added: String(args.content ?? '').slice(0, 1200),
      }
    }
    return {
      status: 'needs_confirmation',
      pending: {
        id: `cfm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        tool: name,
        args,
        description: `${name}(${JSON.stringify(args).slice(0, 260)})`,
        ...(codeDiff ? { codeDiff } : {}),
      },
    }
  }

  const ar = getState().settings.language === 'ar'
  const progressId = `prog_${name}_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`
  emitAgentProgress({
    id: progressId,
    kind: 'tool',
    tool: name,
    label: describeToolCall(name, args, ar),
    status: 'running',
  })

  const finish = (outcome: ToolExecOutcome): ToolExecOutcome => {
    if (outcome.status === 'done') {
      if (outcome.record.artifact) registerSessionArtifact(outcome.record.artifact)
      emitAgentProgress({
        id: progressId,
        kind: 'tool',
        tool: name,
        label: describeToolCall(name, args, ar),
        detail: outcome.record.summary,
        status: outcome.record.ok ? 'done' : 'error',
      })
    } else {
      emitAgentProgress({
        id: progressId,
        kind: 'tool',
        tool: name,
        label: describeToolCall(name, args, ar),
        status: 'done',
      })
    }
    return outcome
  }

  const inner = await executeAgentToolInternal(name, args, options)
  return finish(inner)
}

async function executeAgentToolInternal(
  name: string,
  args: Record<string, unknown>,
  options: {
    navigate?: (path: string) => void
    confirmed?: boolean
    unrestricted?: boolean
    activeImageDataUrl?: string
    conversationContext?: string
    signal?: AbortSignal
  } = {},
): Promise<ToolExecOutcome> {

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
        const snapshot = { ...target }
        await deleteTask(target.id)
        const undoId = registerAiUndo(`Restore "${snapshot.title}"`, async () => {
          const restored = await createTask({
            title: snapshot.title,
            description: snapshot.description,
            subjectId: snapshot.subjectId,
            dueDate: snapshot.dueDate,
            dueTime: snapshot.dueTime,
            priority: snapshot.priority,
            category: snapshot.category,
            estimatedMinutes: snapshot.estimatedMinutes,
          })
          if (snapshot.completed) await setTaskCompleted(restored.id, true)
          return `Restored task "${restored.title}"`
        })
        return { status: 'done', record: { tool: name, ok: true, summary: `Deleted task "${target.title}"`, undoId } }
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
        const valid = ['storage', 'notifications', 'app', 'wifi', 'bluetooth', 'display', 'battery', 'general']
        const section = (valid.includes(String(args.section)) ? String(args.section) : 'general') as
          'storage' | 'notifications' | 'app' | 'wifi' | 'bluetooth' | 'display' | 'battery' | 'general'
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

      case 'web_search': {
        const query = String(args.query ?? '').trim()
        if (!query) throw new Error('Search query is required.')
        const deep = args.deep !== false
        const res = await runCloudWebSearch(query, deep)
        return {
          status: 'done',
          record: {
            tool: name,
            ok: true,
            summary: `Searched web for "${query}" (${res.count} sources)`,
            sources: res.results.slice(0, 8).map((r) => ({
              title: r.title,
              url: r.url,
              source: r.source,
              snippet: r.snippet,
            })),
            data: {
              query: res.query,
              engines: res.engines,
              summary: res.summary,
              results: res.results.slice(0, 8),
            },
          },
        }
      }

      case 'read_url': {
        const url = String(args.url ?? '').trim()
        const question = typeof args.question === 'string' ? args.question : ''
        if (!url) throw new Error('URL is required.')
        const res = await runCloudReadUrl(url, question)
        return {
          status: 'done',
          record: {
            tool: name,
            ok: true,
            summary: `Read ${res.title || url} (${res.method || 'web'})`,
            sources: res.sources.map((s) => ({ title: s.title, url: s.url, source: 'URL' })),
            data: { url: res.url, title: res.title, content: res.content.slice(0, 10_000) },
          },
        }
      }

      case 'run_code': {
        const lang = String(args.language ?? 'python').toLowerCase()
        const code = String(args.code ?? '').trim()
        if (!code) throw new Error('Code is required.')
        if (lang === 'python' || lang === 'py') {
          const py = await runCloudPython(code)
          return {
            status: 'done',
            record: {
              tool: name,
              ok: py.ok,
              summary: py.ok ? 'Executed Python code on cloud sandbox' : `Python error (${py.outcome || 'failed'})`,
              codeOutput: { language: 'python', stdout: py.stdout || '(no stdout)', ok: py.ok },
              data: { language: 'python', stdout: py.stdout, outcome: py.outcome },
            },
          }
        }
        const sandboxHtml = lang === 'javascript' || lang === 'js'
          ? `<pre id="out" style="margin:0;white-space:pre-wrap;font:13px ui-monospace,monospace"></pre><script>const out=document.getElementById('out');const log=(...a)=>{out.textContent+=a.map(x=>typeof x==='object'?JSON.stringify(x,null,2):String(x)).join(' ')+'\\n';};console.log=log;console.error=(...a)=>log('ERROR:',...a);try{${code.replace(/<\/script>/gi, '<\\/script>')}}catch(e){log('ERROR:',e.message);}</script>`
          : code
        return {
          status: 'done',
          record: {
            tool: name,
            ok: true,
            summary: `Executed ${lang.toUpperCase()} live sandbox preview`,
            sandboxHtml,
            data: { language: lang, launched: true },
          },
        }
      }

      case 'get_full_snapshot': {
        const s = getState()
        const today = todayKey()
        const sec = String(args.section ?? 'all')
        const analytics = computeProductivityAnalytics(s, today)
        const allData: Record<string, unknown> = {
          profile: s.profile,
          route: getAgentUiContext().route,
          workspaceTheme: s.settings.workspaceTheme ?? 'dream',
          executionScore: analytics.executionScore,
          tasks: s.tasks.slice(0, 40).map((t) => ({ id: t.id, title: t.title, dueDate: t.dueDate, dueTime: t.dueTime, priority: t.priority, completed: t.completed, category: t.category })),
          subjects: s.subjects.map((sub) => ({ id: sub.id, name: sub.name, weeklyTargetMinutes: sub.weeklyTargetMinutes })),
          schedule: s.sessions.slice(0, 30).map((ss) => ({ title: ss.title, weekday: ss.weekday, date: ss.date, startTime: ss.startTime, endTime: ss.endTime, type: ss.type })),
          focus: analytics.focus,
          courses: (s.settings.courses ?? []).map((c) => ({ title: c.title, platform: c.platform, status: c.status, track: c.track, lessonsDone: c.lessons.filter((l) => l.completed).length, lessonsTotal: c.lessons.length, nextLesson: c.lessons.find((l) => !l.completed)?.title ?? null })),
          automations: (s.settings.automations ?? []).map((a) => ({ name: a.name, enabled: a.enabled, trigger: a.trigger, actionsCount: a.actions.length, runCount: a.runCount })),
          exams: s.exams.map((ex) => ({ title: ex.title, examAt: ex.examAt, notes: ex.notes })),
          habits: (s.settings.habits ?? []).map((h) => ({ title: h.title, doneToday: h.completedDates.includes(today), streak: computeHabitStreak(h.completedDates, today), totalDays: h.completedDates.length })),
          notes: (s.settings.quickNotes ?? []).slice(0, 20).map((n) => ({ title: n.title, language: n.language, pinned: n.pinned, preview: n.body.slice(0, 160) })),
          coding: (s.settings.codingProblems ?? []).slice(0, 25).map((p) => ({ title: p.title, platform: p.platform, difficulty: p.difficulty, pattern: p.pattern, solved: p.solved })),
          budget: { ...analytics.budget, recent: (s.settings.expenses ?? []).slice(-10) },
          flashcards: { ...analytics.flashcards, decks: Array.from(new Set((s.settings.flashcards ?? []).map((f) => f.deck))) },
          journal: s.journal.slice(0, 15).map((j) => ({ title: j.title, date: j.date, mood: j.mood, preview: j.body.slice(0, 140) })),
          goals: s.goals.map((g) => ({ title: g.title, targetDate: g.targetDate, completed: g.completed })),
          artworks: s.artworks.slice(0, 15).map((a) => ({ title: a.title, date: a.date, medium: a.medium, favorite: a.favorite })),
          challenges: s.challenges.slice(0, 15).map((c) => ({ title: c.title, track: c.track, completed: c.completed })),
          letters: s.letters.map((l) => ({ title: l.title, openOn: l.openOn })),
          alarms: s.settings.reminders.map((r) => ({ label: r.label, time: r.time, date: r.date, enabled: r.enabled })),
          company: s.settings.companyHub
            ? {
                profile: s.settings.companyHub.profile,
                analytics: computeCompanyAnalytics(s.settings.companyHub, today),
                okrs: s.settings.companyHub.okrs.slice(0, 15),
                projects: s.settings.companyHub.projects.slice(0, 15),
              }
            : null,
        }
        const selected = sec === 'all' ? allData : { [sec]: allData[sec] ?? null, executionScore: analytics.executionScore }
        return {
          status: 'done',
          record: {
            tool: name,
            ok: true,
            summary: `Loaded full ${sec === 'all' ? 'app' : sec} snapshot`,
            data: selected,
          },
        }
      }

      case 'search_app': {
        const q = String(args.query ?? '').trim().toLowerCase()
        if (!q) throw new Error('Search query is required.')
        const s = getState()
        const hits: Array<{ section: string; title: string; detail?: string }> = []
        for (const t of s.tasks) if (t.title.toLowerCase().includes(q) || t.description.toLowerCase().includes(q)) hits.push({ section: 'tasks', title: t.title, detail: `${t.completed ? 'Done' : 'Open'} · ${t.dueDate}` })
        for (const n of s.settings.quickNotes ?? []) if (n.title.toLowerCase().includes(q) || n.body.toLowerCase().includes(q)) hits.push({ section: 'notes', title: n.title, detail: n.body.slice(0, 100) })
        for (const c of s.settings.courses ?? []) {
          if (c.title.toLowerCase().includes(q) || c.notes.toLowerCase().includes(q)) hits.push({ section: 'courses', title: c.title, detail: `${c.platform} · ${c.status}` })
          for (const l of c.lessons) if (l.title.toLowerCase().includes(q)) hits.push({ section: 'course_lesson', title: `${c.title} → ${l.title}`, detail: l.completed ? 'Done' : 'Pending' })
        }
        for (const j of s.journal) if (j.title.toLowerCase().includes(q) || j.body.toLowerCase().includes(q)) hits.push({ section: 'journal', title: j.title, detail: j.date })
        for (const g of s.goals) if (g.title.toLowerCase().includes(q) || g.description.toLowerCase().includes(q)) hits.push({ section: 'goals', title: g.title, detail: g.completed ? 'Completed' : g.targetDate })
        for (const ex of s.exams) if (ex.title.toLowerCase().includes(q) || ex.notes.toLowerCase().includes(q)) hits.push({ section: 'exams', title: ex.title, detail: ex.examAt })
        for (const sub of s.subjects) if (sub.name.toLowerCase().includes(q) || sub.notes.toLowerCase().includes(q)) hits.push({ section: 'subjects', title: sub.name })
        for (const f of s.settings.flashcards ?? []) if (f.front.toLowerCase().includes(q) || f.back.toLowerCase().includes(q)) hits.push({ section: 'flashcards', title: f.front.slice(0, 80), detail: f.deck })
        for (const p of s.settings.codingProblems ?? []) if (p.title.toLowerCase().includes(q) || p.pattern.toLowerCase().includes(q)) hits.push({ section: 'coding', title: p.title, detail: `${p.difficulty} · ${p.solved ? 'Solved' : 'Open'}` })
        for (const e of s.settings.expenses ?? []) if (e.category.toLowerCase().includes(q) || e.note.toLowerCase().includes(q)) hits.push({ section: 'budget', title: `${e.category}: ${e.amount}`, detail: e.date })
        for (const a of s.settings.automations ?? []) if (a.name.toLowerCase().includes(q)) hits.push({ section: 'automations', title: a.name, detail: a.enabled ? 'Active' : 'Paused' })
        for (const r of s.settings.reminders) if (r.label.toLowerCase().includes(q)) hits.push({ section: 'alarms', title: r.label, detail: r.time })
        return {
          status: 'done',
          record: {
            tool: name,
            ok: true,
            summary: `Found ${hits.length} match(es) across app for "${args.query}"`,
            data: { query: args.query, total: hits.length, hits: hits.slice(0, 25) },
          },
        }
      }

      case 'generate_report': {
        const s = getState()
        const today = todayKey()
        const period = String(args.period ?? 'weekly')
        const exportPdf = Boolean(args.exportPdf)
        const analytics = computeProductivityAnalytics(s, today)
        const ar = s.settings.language === 'ar'
        const courses = s.settings.courses ?? []
        const completedLessons = courses.reduce((sum, c) => sum + c.lessons.filter((l) => l.completed).length, 0)
        const totalLessons = courses.reduce((sum, c) => sum + c.lessons.length, 0)
        const codingSolved = (s.settings.codingProblems ?? []).filter((p) => p.solved).length
        const codingTotal = (s.settings.codingProblems ?? []).length

        let artifact: AiGeneratedArtifact | undefined
        if (exportPdf) {
          const title = ar ? `تقرير وإحصائيات 4uLife (${period})` : `4uLife ${period.toUpperCase()} Executive Report`
          const md = [
            `## ${ar ? 'المؤشرات الرئيسية (KPIs)' : 'Key Performance Metrics'}`,
            `| ${ar ? 'المؤشر' : 'Metric'} | ${ar ? 'القيمة' : 'Value'} |`,
            `| --- | --- |`,
            `| ${ar ? 'مؤشر الإنجاز الكلي' : 'Execution Score'} | ${analytics.executionScore} / 100 |`,
            `| ${ar ? 'تركيز آخر 7 أيام' : '7-Day Focus'} | ${analytics.focus.last7Minutes} min |`,
            `| ${ar ? 'نسبة إتمام المهام' : 'Tasks Completed'} | ${analytics.tasks.completionRate}% (${analytics.tasks.completed}/${analytics.tasks.total}) |`,
            `| ${ar ? 'سلسلة الالتزام' : 'Streak'} | ${analytics.focus.streakDays} ${ar ? 'يوم' : 'days'} |`,
            `| ${ar ? 'عادات اليوم' : 'Habits Today'} | ${analytics.habits.doneToday}/${analytics.habits.total} (${analytics.habits.consistency7dRate}%) |`,
            ...(totalLessons > 0 ? [`| ${ar ? 'تقدم الكورسات' : 'Courses Progress'} | ${completedLessons}/${totalLessons} lessons |`] : []),
            ...(codingTotal > 0 ? [`| ${ar ? 'مسائل البرمجة' : 'Coding Drills'} | ${codingSolved}/${codingTotal} solved |`] : []),
            ...(analytics.budget.totalExpense > 0 ? [`| ${ar ? 'مصروف الشهر' : 'Monthly Expense'} | ${analytics.budget.totalExpense} |`] : []),
            '',
            `## ${ar ? 'أهم الرؤى والتوصيات' : 'Actionable Insights'}`,
            ...(analytics.insights.length > 0
              ? analytics.insights.map((ins) => `- ${ar ? ins.ar : ins.en}`)
              : [`- ${ar ? 'استمر في جلسات التركيز وإنجاز المهام اليومية.' : 'Keep building daily focus consistency.'}`]),
          ].join('\n')
          artifact = generatePdfArtifact({ title, content: md, filename: `4ulife-${period}-report.pdf` })
        }

        return {
          status: 'done',
          record: {
            tool: name,
            ok: true,
            summary: exportPdf
              ? `Generated ${period} analytics report + PDF (${artifact?.filename})`
              : `Generated ${period} analytics report (Score ${analytics.executionScore}/100)`,
            artifact,
            data: {
              period,
              executionScore: analytics.executionScore,
              scoreBreakdown: analytics.scoreBreakdown,
              focus: analytics.focus,
              tasks: analytics.tasks,
              habits: analytics.habits,
              courses: { total: courses.length, completedLessons, totalLessons },
              coding: { solved: codingSolved, total: codingTotal },
              budget: analytics.budget,
              trend7d: analytics.trend14d.slice(-7),
              upcomingDeadlines: analytics.upcomingDeadlines.slice(0, 5),
              insights: analytics.insights,
            },
          },
        }
      }

      case 'toggle_flashlight': {
        const enabled = typeof args.enabled === 'boolean' ? args.enabled : undefined
        const res = await toggleDeviceFlashlight(enabled)
        return {
          status: 'done',
          record: {
            tool: name,
            ok: res.ok,
            summary: res.native
              ? `Flashlight turned ${res.enabled ? 'ON 🔦' : 'OFF'}`
              : 'Flashlight control works on the installed Android APK app',
            data: res,
          },
        }
      }

      case 'set_volume': {
        const stream = (['media', 'ring', 'alarm', 'notification', 'call'].includes(String(args.stream))
          ? String(args.stream) : 'media') as 'media' | 'ring' | 'alarm' | 'notification' | 'call'
        const pct = Number(args.levelPercent ?? 50)
        const res = await setDeviceVolume(stream, pct)
        return {
          status: 'done',
          record: {
            tool: name,
            ok: res.ok,
            summary: res.native
              ? `Set ${stream} volume to ${res.levelPercent}%`
              : 'Volume control works on the installed Android APK app',
            data: res,
          },
        }
      }

      case 'vibrate_device': {
        const dur = Number(args.durationMs ?? 250)
        const res = await vibrateDevice(dur)
        return {
          status: 'done',
          record: {
            tool: name,
            ok: res.ok,
            summary: res.ok ? `Vibrated device (${dur}ms)` : 'Vibration not supported on this device',
            data: res,
          },
        }
      }

      case 'set_timer': {
        const sec = Math.max(1, Math.round(Number(args.seconds ?? 60)))
        const message = String(args.message ?? '4uLife Timer')
        const res = await setNativeCountdownTimer(sec, message)
        return {
          status: 'done',
          record: {
            tool: name,
            ok: true,
            summary: res.native
              ? `Started Android system timer (${sec}s — "${message}")`
              : `System timer (${sec}s) opens on Android APK — use Focus Timer on web`,
            data: res,
          },
        }
      }

      case 'add_calendar_event': {
        const title = String(args.title ?? '').trim()
        if (!title) throw new Error('Event title is required.')
        const dateStr = typeof args.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(args.date) ? args.date : todayKey()
        const timeStr = typeof args.startTime === 'string' && /^\d{1,2}:\d{2}$/.test(args.startTime) ? args.startTime : '10:00'
        const durMin = Math.max(15, Number(args.durationMinutes ?? 60))
        const startMs = new Date(`${dateStr}T${timeStr.padStart(5, '0')}:00`).getTime()
        const endMs = Number.isFinite(startMs) ? startMs + durMin * 60_000 : undefined
        const res = await addDeviceCalendarEvent({
          title,
          description: typeof args.description === 'string' ? args.description : '',
          location: typeof args.location === 'string' ? args.location : '',
          startTimeMs: Number.isFinite(startMs) ? startMs : undefined,
          endTimeMs: endMs,
        })
        return {
          status: 'done',
          record: {
            tool: name,
            ok: res.ok,
            summary: `Opened Calendar to add "${title}" (${dateStr} ${timeStr})`,
            data: res,
          },
        }
      }

      case 'list_installed_apps': {
        const query = typeof args.query === 'string' ? args.query : ''
        const res = await listDeviceInstalledApps(query)
        return {
          status: 'done',
          record: {
            tool: name,
            ok: res.ok,
            summary: res.native
              ? `Found ${res.apps.length} installed app(s)${query ? ` matching "${query}"` : ''}`
              : 'Listing installed apps requires the Android APK app',
            data: res,
          },
        }
      }

      case 'launch_app': {
        const query = String(args.query ?? '').trim()
        if (!query) throw new Error('App name is required.')
        const res = await launchDeviceApp(query)
        return {
          status: 'done',
          record: {
            tool: name,
            ok: res.ok,
            summary: res.ok
              ? `Launched ${res.name || query}`
              : `Could not find installed app "${query}"`,
            data: res,
          },
        }
      }

      case 'open_url': {
        const url = String(args.url ?? '').trim()
        if (!/^https?:\/\//i.test(url)) throw new Error('URL must start with http:// or https://')
        await openExternalUrl(url)
        return {
          status: 'done',
          record: {
            tool: name,
            ok: true,
            summary: `Opened ${url}`,
            sources: [{ title: url, url, source: 'Link' }],
          },
        }
      }

      case 'share_text': {
        const title = typeof args.title === 'string' ? args.title : '4uLife'
        const text = String(args.text ?? '')
        await shareDeviceText(title, text)
        return {
          status: 'done',
          record: { tool: name, ok: true, summary: `Opened Share Sheet ("${title}")` },
        }
      }

      case 'copy_to_clipboard': {
        const text = String(args.text ?? '')
        const res = await copyDeviceClipboard(text)
        return {
          status: 'done',
          record: { tool: name, ok: res.ok, summary: res.ok ? 'Copied text to clipboard' : 'Clipboard access blocked' },
        }
      }

      case 'get_company_overview': {
        const s = getState()
        const hub: CompanyHubData = s.settings.companyHub ?? {
          profile: { name: '', tagline: '', vision: '', industry: 'Technology / Software', stage: 'mvp', currency: 'EGP', monthlyRevenueTarget: 50000, cashReserve: 0 },
          okrs: [],
          projects: [],
          transactions: [],
          team: [],
          decisions: [],
        }
        const analytics = computeCompanyAnalytics(hub, todayKey())
        return {
          status: 'done',
          record: {
            tool: name,
            ok: true,
            summary: `Loaded ${hub.profile.name || 'My Company'} overview (Health ${analytics.healthScore}/100 · OKRs ${analytics.okrAvgProgress}% · Net ${analytics.netProfit} ${hub.profile.currency})`,
            data: { profile: hub.profile, analytics, okrs: hub.okrs, projects: hub.projects, transactions: hub.transactions.slice(0, 20), team: hub.team, decisions: hub.decisions.slice(0, 15) },
          },
        }
      }

      case 'update_company_profile': {
        const s = getState()
        const curHub: CompanyHubData = s.settings.companyHub ?? {
          profile: { name: '', tagline: '', vision: '', industry: 'Technology / Software', stage: 'mvp', currency: 'EGP', monthlyRevenueTarget: 50000, cashReserve: 0 },
          okrs: [], projects: [], transactions: [], team: [], decisions: [],
        }
        const nextProfile = {
          ...curHub.profile,
          ...(typeof args.name === 'string' ? { name: args.name.trim().slice(0, 80) } : {}),
          ...(typeof args.tagline === 'string' ? { tagline: args.tagline.trim().slice(0, 140) } : {}),
          ...(typeof args.vision === 'string' ? { vision: args.vision.trim().slice(0, 400) } : {}),
          ...(typeof args.industry === 'string' ? { industry: args.industry.trim().slice(0, 80) } : {}),
          ...(typeof args.stage === 'string' ? { stage: args.stage as CompanyStage } : {}),
          ...(typeof args.currency === 'string' ? { currency: args.currency as 'EGP' | 'USD' | 'SAR' | 'EUR' } : {}),
          ...(args.monthlyRevenueTarget !== undefined ? { monthlyRevenueTarget: Math.max(0, Number(args.monthlyRevenueTarget) || 0) } : {}),
          ...(args.cashReserve !== undefined ? { cashReserve: Math.max(0, Number(args.cashReserve) || 0) } : {}),
        }
        await updateSettings({ companyHub: { ...curHub, profile: nextProfile } })
        return {
          status: 'done',
          record: { tool: name, ok: true, summary: `Updated company profile (${nextProfile.name || 'My Company'})`, data: nextProfile },
        }
      }

      case 'add_company_okr': {
        const title = String(args.title ?? '').trim()
        if (!title) throw new Error('OKR title is required.')
        const s = getState()
        const curHub: CompanyHubData = s.settings.companyHub ?? {
          profile: { name: '', tagline: '', vision: '', industry: 'Technology / Software', stage: 'mvp', currency: 'EGP', monthlyRevenueTarget: 50000, cashReserve: 0 },
          okrs: [], projects: [], transactions: [], team: [], decisions: [],
        }
        const krTitle = typeof args.keyResultTitle === 'string' ? args.keyResultTitle.trim() : ''
        const nextOkr: CompanyOkr = {
          id: createId('okr'),
          title,
          quarter: typeof args.quarter === 'string' && args.quarter.trim() ? args.quarter.trim() : 'Q1',
          category: (['product', 'growth', 'revenue', 'team', 'ops'].includes(String(args.category)) ? String(args.category) : 'growth') as CompanyOkr['category'],
          priority: 'high',
          owner: typeof args.owner === 'string' ? args.owner.trim() : '',
          targetDate: '',
          keyResults: krTitle
            ? [{ id: createId('kr'), title: krTitle, current: 0, target: Math.max(1, Number(args.target) || 100), unit: typeof args.unit === 'string' ? args.unit : '%' }]
            : [],
          progress: 0,
          status: 'on_track',
          createdAt: nowIso(),
        }
        await updateSettings({ companyHub: { ...curHub, okrs: [nextOkr, ...curHub.okrs] } })
        return {
          status: 'done',
          record: { tool: name, ok: true, summary: `Added Company OKR "${nextOkr.title}" (${nextOkr.quarter})`, data: nextOkr },
        }
      }

      case 'update_company_okr_progress': {
        const q = String(args.query ?? '').trim().toLowerCase()
        const s = getState()
        const curHub = s.settings.companyHub
        if (!curHub) throw new Error('Company Hub is empty.')
        const target = curHub.okrs.find((o) => o.id === args.query || o.title.toLowerCase().includes(q))
        if (!target) throw new Error(`No Company OKR found matching "${args.query}"`)
        const pct = args.progress !== undefined ? Math.max(0, Math.min(100, Math.round(Number(args.progress) || 0))) : computeOkrProgress(target)
        const nextStatus = (['on_track', 'at_risk', 'done'].includes(String(args.status)) ? String(args.status) : (pct >= 100 ? 'done' : target.status)) as CompanyOkr['status']
        const nextOkrs = curHub.okrs.map((o) => (o.id === target.id
          ? { ...o, progress: pct, status: nextStatus, keyResults: o.keyResults.map((kr) => ({ ...kr, current: Math.round((pct / 100) * kr.target) })) }
          : o))
        await updateSettings({ companyHub: { ...curHub, okrs: nextOkrs } })
        return {
          status: 'done',
          record: { tool: name, ok: true, summary: `Updated OKR "${target.title}" → ${pct}% (${nextStatus})` },
        }
      }

      case 'add_company_project': {
        const pName = String(args.name ?? '').trim()
        if (!pName) throw new Error('Project name is required.')
        const s = getState()
        const curHub: CompanyHubData = s.settings.companyHub ?? {
          profile: { name: '', tagline: '', vision: '', industry: 'Technology / Software', stage: 'mvp', currency: 'EGP', monthlyRevenueTarget: 50000, cashReserve: 0 },
          okrs: [], projects: [], transactions: [], team: [], decisions: [],
        }
        const status = (['lead', 'active', 'review', 'delivered'].includes(String(args.status)) ? String(args.status) : 'active') as CompanyProjectStatus
        const proj: CompanyProject = {
          id: createId('proj'),
          name: pName,
          client: typeof args.client === 'string' ? args.client.trim() : '',
          status,
          value: Math.max(0, Number(args.value) || 0),
          progress: status === 'delivered' ? 100 : 15,
          deadline: typeof args.deadline === 'string' ? args.deadline : '',
          contactPhone: typeof args.contactPhone === 'string' ? args.contactPhone.trim() : '',
          contactEmail: typeof args.contactEmail === 'string' ? args.contactEmail.trim() : '',
          notes: '',
          createdAt: nowIso(),
        }
        await updateSettings({ companyHub: { ...curHub, projects: [proj, ...curHub.projects] } })
        return {
          status: 'done',
          record: { tool: name, ok: true, summary: `Added project "${proj.name}" (${proj.status} · ${proj.value} ${curHub.profile.currency})`, data: proj },
        }
      }

      case 'add_company_transaction': {
        const amount = Number(args.amount)
        if (!Number.isFinite(amount) || amount <= 0) throw new Error('Positive amount is required.')
        const kind = args.kind === 'revenue' ? 'revenue' : 'expense'
        const s = getState()
        const curHub: CompanyHubData = s.settings.companyHub ?? {
          profile: { name: '', tagline: '', vision: '', industry: 'Technology / Software', stage: 'mvp', currency: 'EGP', monthlyRevenueTarget: 50000, cashReserve: 0 },
          okrs: [], projects: [], transactions: [], team: [], decisions: [],
        }
        const tx: CompanyTransaction = {
          id: createId('ctx'),
          kind,
          amount: Math.round(amount * 100) / 100,
          category: typeof args.category === 'string' && args.category.trim() ? args.category.trim() : (kind === 'revenue' ? 'Revenue' : 'Operations'),
          note: typeof args.note === 'string' ? args.note.trim() : '',
          date: typeof args.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(args.date) ? args.date : todayKey(),
          createdAt: nowIso(),
        }
        await updateSettings({ companyHub: { ...curHub, transactions: [tx, ...curHub.transactions] } })
        return {
          status: 'done',
          record: { tool: name, ok: true, summary: `Logged company ${kind}: ${tx.amount} ${curHub.profile.currency} (${tx.category})`, data: tx },
        }
      }

      case 'bulk_delete_tasks': {
        const filter = String(args.filter ?? 'open').toLowerCase()
        const q = typeof args.query === 'string' ? args.query.trim().toLowerCase() : ''
        const today = todayKey()
        const matches = getState().tasks.filter((t) => {
          if (q && !t.title.toLowerCase().includes(q) && !t.description.toLowerCase().includes(q)) return false
          if (filter === 'all') return true
          if (filter === 'open') return !t.completed
          if (filter === 'completed') return t.completed
          if (filter === 'today') return !t.completed && t.dueDate === today
          if (filter === 'overdue') return !t.completed && Boolean(t.dueDate) && t.dueDate < today
          if (['urgent', 'high', 'medium', 'low'].includes(filter)) return !t.completed && t.priority === filter
          return true
        })
        if (matches.length === 0) {
          return { status: 'done', record: { tool: name, ok: true, summary: `No matching tasks to delete (${filter})`, data: { deletedCount: 0, titles: [] } } }
        }
        const snapshots = matches.map((t) => ({ ...t }))
        for (const t of snapshots) {
          await deleteTask(t.id)
        }
        const undoId = registerAiUndo(`Restore ${snapshots.length} tasks`, async () => {
          for (const t of snapshots) {
            const restored = await createTask({
              title: t.title,
              description: t.description,
              subjectId: t.subjectId,
              dueDate: t.dueDate,
              dueTime: t.dueTime,
              priority: t.priority,
              category: t.category,
              estimatedMinutes: t.estimatedMinutes,
            })
            if (t.completed) await setTaskCompleted(restored.id, true)
          }
          return `Restored ${snapshots.length} deleted task(s)`
        })
        return {
          status: 'done',
          record: {
            tool: name,
            ok: true,
            summary: `Deleted ${snapshots.length} task(s) (${filter}${q ? `: "${q}"` : ''})`,
            data: { deletedCount: snapshots.length, titles: snapshots.map((t) => t.title) },
            undoId,
          },
        }
      }

      case 'bulk_complete_tasks': {
        const filter = String(args.filter ?? 'open').toLowerCase()
        const completed = args.completed !== false
        const q = typeof args.query === 'string' ? args.query.trim().toLowerCase() : ''
        const today = todayKey()
        const matches = getState().tasks.filter((t) => {
          if (q && !t.title.toLowerCase().includes(q)) return false
          if (t.completed === completed) return false
          if (filter === 'all') return true
          if (filter === 'open') return !t.completed
          if (filter === 'today') return t.dueDate === today
          if (filter === 'overdue') return Boolean(t.dueDate) && t.dueDate < today
          if (['urgent', 'high'].includes(filter)) return t.priority === filter
          return true
        })
        for (const t of matches) {
          await setTaskCompleted(t.id, completed)
        }
        return {
          status: 'done',
          record: {
            tool: name,
            ok: true,
            summary: `${completed ? 'Completed' : 'Reopened'} ${matches.length} task(s) (${filter})`,
            data: { count: matches.length, titles: matches.map((t) => t.title) },
          },
        }
      }

      case 'bulk_update_tasks': {
        const filter = String(args.filter ?? 'open').toLowerCase()
        const q = typeof args.query === 'string' ? args.query.trim().toLowerCase() : ''
        const today = todayKey()
        const patch: Record<string, unknown> = {}
        if (typeof args.dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(args.dueDate)) patch.dueDate = args.dueDate
        if (typeof args.dueTime === 'string') patch.dueTime = args.dueTime
        if (typeof args.priority === 'string' && ['urgent', 'high', 'medium', 'low'].includes(args.priority)) patch.priority = args.priority
        if (Object.keys(patch).length === 0) throw new Error('Specify dueDate, dueTime, or priority to update.')
        const matches = getState().tasks.filter((t) => {
          if (q && !t.title.toLowerCase().includes(q)) return false
          if (filter === 'open') return !t.completed
          if (filter === 'today') return !t.completed && t.dueDate === today
          if (filter === 'overdue') return !t.completed && Boolean(t.dueDate) && t.dueDate < today
          return true
        })
        for (const t of matches) {
          await updateTask(t.id, patch)
        }
        return {
          status: 'done',
          record: {
            tool: name,
            ok: true,
            summary: `Updated ${matches.length} task(s) (${Object.entries(patch).map(([k, v]) => `${k}=${v}`).join(', ')})`,
            data: { count: matches.length },
          },
        }
      }

      case 'bulk_delete_items': {
        const col = String(args.collection ?? '')
        const q = typeof args.query === 'string' ? args.query.trim().toLowerCase() : ''
        const s = getState()
        let count = 0
        let undoId: string | undefined

        if (col === 'alarms') {
          const targets = s.settings.reminders.filter((a) => !q || a.label.toLowerCase().includes(q))
          const prevReminders = [...s.settings.reminders]
          for (const a of targets) await deleteAlarm(a.id)
          await syncReminders(getState().settings.reminders).catch(() => undefined)
          count = targets.length
          if (count > 0) {
            undoId = registerAiUndo(`Restore ${count} alarms`, async () => {
              await updateSettings({ reminders: prevReminders })
              await syncReminders(prevReminders).catch(() => undefined)
              return `Restored ${count} alarm(s)`
            })
          }
        } else if (col === 'quick_notes') {
          const targets = (s.settings.quickNotes ?? []).filter((n) => !q || n.title.toLowerCase().includes(q) || n.body.toLowerCase().includes(q))
          const prevNotes = [...(s.settings.quickNotes ?? [])]
          for (const n of targets) await deleteQuickNote(n.id)
          count = targets.length
          if (count > 0) {
            undoId = registerAiUndo(`Restore ${count} notes`, async () => {
              await updateSettings({ quickNotes: prevNotes })
              return `Restored ${count} note(s)`
            })
          }
        } else if (col === 'expenses') {
          const targets = (s.settings.expenses ?? []).filter((e) => !q || e.category.toLowerCase().includes(q) || e.note.toLowerCase().includes(q))
          const prevExp = [...(s.settings.expenses ?? [])]
          for (const e of targets) await deleteExpense(e.id)
          count = targets.length
          if (count > 0) {
            undoId = registerAiUndo(`Restore ${count} expenses`, async () => {
              await updateSettings({ expenses: prevExp })
              return `Restored ${count} expense(s)`
            })
          }
        } else if (col === 'courses') {
          const targets = (s.settings.courses ?? []).filter((c) => !q || c.title.toLowerCase().includes(q))
          const prevCourses = [...(s.settings.courses ?? [])]
          for (const c of targets) await deleteCourse(c.id)
          count = targets.length
          if (count > 0) {
            undoId = registerAiUndo(`Restore ${count} courses`, async () => {
              await updateSettings({ courses: prevCourses })
              return `Restored ${count} course(s)`
            })
          }
        } else if (col === 'automations') {
          const targets = (s.settings.automations ?? []).filter((a) => !q || a.name.toLowerCase().includes(q))
          const prevAuto = [...(s.settings.automations ?? [])]
          for (const a of targets) await deleteAutomation(a.id)
          count = targets.length
          if (count > 0) {
            undoId = registerAiUndo(`Restore ${count} automations`, async () => {
              await updateSettings({ automations: prevAuto })
              return `Restored ${count} automation(s)`
            })
          }
        } else if (col === 'exams') {
          const targets = s.exams.filter((e) => !q || e.title.toLowerCase().includes(q))
          for (const e of targets) await deleteExam(e.id)
          count = targets.length
        } else if (col === 'sessions') {
          const targets = s.sessions.filter((se) => !q || se.title.toLowerCase().includes(q))
          for (const se of targets) await deleteSession(se.id)
          count = targets.length
        } else if (col === 'habits') {
          const targets = (s.settings.habits ?? []).filter((h) => !q || h.title.toLowerCase().includes(q))
          const prevHabits = [...(s.settings.habits ?? [])]
          for (const h of targets) await deleteHabit(h.id)
          count = targets.length
          if (count > 0) {
            undoId = registerAiUndo(`Restore ${count} habits`, async () => {
              await updateSettings({ habits: prevHabits })
              return `Restored ${count} habit(s)`
            })
          }
        } else if (col === 'flashcards') {
          const targets = (s.settings.flashcards ?? []).filter((f) => !q || f.front.toLowerCase().includes(q) || f.deck.toLowerCase().includes(q))
          const prevCards = [...(s.settings.flashcards ?? [])]
          for (const f of targets) await deleteFlashcard(f.id)
          count = targets.length
          if (count > 0) {
            undoId = registerAiUndo(`Restore ${count} flashcards`, async () => {
              await updateSettings({ flashcards: prevCards })
              return `Restored ${count} flashcard(s)`
            })
          }
        } else if (col === 'goals') {
          const targets = s.goals.filter((g) => !q || g.title.toLowerCase().includes(q))
          for (const g of targets) await deleteGoal(g.id)
          count = targets.length
        } else if (col === 'journal') {
          const targets = s.journal.filter((j) => !q || j.title.toLowerCase().includes(q) || j.body.toLowerCase().includes(q))
          for (const j of targets) await deleteJournalEntry(j.id)
          count = targets.length
        } else if (col === 'notifications') {
          count = s.notifications.length
          await clearNotifications()
        } else if (col === 'company_okrs' || col === 'company_projects' || col === 'company_transactions') {
          const hub = s.settings.companyHub
          if (hub) {
            const prevHub = structuredClone(hub)
            if (col === 'company_okrs') {
              const kept = hub.okrs.filter((o) => q && !o.title.toLowerCase().includes(q))
              count = hub.okrs.length - kept.length
              await updateSettings({ companyHub: { ...hub, okrs: kept } })
            } else if (col === 'company_projects') {
              const kept = hub.projects.filter((p) => q && !p.name.toLowerCase().includes(q) && !p.client.toLowerCase().includes(q))
              count = hub.projects.length - kept.length
              await updateSettings({ companyHub: { ...hub, projects: kept } })
            } else {
              const kept = hub.transactions.filter((t) => q && !t.category.toLowerCase().includes(q) && !t.note.toLowerCase().includes(q))
              count = hub.transactions.length - kept.length
              await updateSettings({ companyHub: { ...hub, transactions: kept } })
            }
            if (count > 0) {
              undoId = registerAiUndo(`Restore ${count} company items`, async () => {
                await updateSettings({ companyHub: prevHub })
                return `Restored ${count} company item(s)`
              })
            }
          }
        } else {
          throw new Error(`Unsupported collection: ${col}`)
        }

        return {
          status: 'done',
          record: {
            tool: name,
            ok: true,
            summary: `Deleted ${count} item(s) from ${col}${q ? ` matching "${q}"` : ''}`,
            data: { collection: col, deletedCount: count },
            undoId,
          },
        }
      }

      case 'generate_image': {
        const prompt = String(args.prompt ?? '').trim()
        if (!prompt) throw new Error('Image prompt is required.')
        const style = typeof args.style === 'string' ? args.style : 'auto'
        const aspectRatio = typeof args.aspectRatio === 'string' ? args.aspectRatio : '1:1'
        const out = await runCloudGenerateImage({ prompt, style, aspectRatio })
        return {
          status: 'done',
          record: {
            tool: name,
            ok: true,
            summary: `Generated image (${out.width ?? 896}×${out.height ?? 896} · ${out.model ?? 'AI'})`,
            imageDataUrl: out.imageDataUrl,
            imagePrompt: out.revisedPrompt,
            data: { revisedPrompt: out.revisedPrompt, model: out.model, strategy: out.strategy },
          },
        }
      }

      case 'edit_image': {
        const instruction = String(args.instruction ?? '').trim()
        if (!instruction) throw new Error('Edit instruction is required.')
        const sourceUrl = options.activeImageDataUrl
        if (!sourceUrl) {
          throw new Error('No source image found in this message or chat. Attach a photo or generate an image first, then ask me to edit it!')
        }

        const hasPixelParams = Boolean(
          (typeof args.filter === 'string' && args.filter !== 'none')
          || Number(args.brightness)
          || Number(args.contrast)
          || Number(args.saturation)
          || Number(args.blur)
          || Number(args.vignette)
          || Number(args.rotate)
          || args.flipH === true
          || args.flipV === true
          || (typeof args.cropRatio === 'string' && args.cropRatio !== 'original')
          || (typeof args.topText === 'string' && args.topText.trim())
          || (typeof args.bottomText === 'string' && args.bottomText.trim()),
        )

        const mode = String(args.mode ?? 'auto')
        const usePixelOnly = mode === 'pixel_edit' || (mode === 'auto' && hasPixelParams && !/(background|خلفية|خلفيه|anime|أنمي|انمي|3d|replace|اضف شخص|أضف شخص|غير الملابس|غيّر الملابس|remove object|شيل الخلفية|حوّلها لـ)/i.test(instruction))

        if (usePixelOnly) {
          const rotRaw = Number(args.rotate) || 0
          const rot = ([0, 90, 180, 270].includes(rotRaw) ? rotRaw : 0) as 0 | 90 | 180 | 270
          const edited = await applyPixelImageEdits(sourceUrl, {
            filter: (typeof args.filter === 'string' ? args.filter : 'none') as ImageFilterPreset,
            brightness: Number(args.brightness) || 0,
            contrast: Number(args.contrast) || 0,
            saturation: Number(args.saturation) || 0,
            blur: Number(args.blur) || 0,
            vignette: Number(args.vignette) || 0,
            rotate: rot,
            flipH: Boolean(args.flipH),
            flipV: Boolean(args.flipV),
            cropRatio: (typeof args.cropRatio === 'string' ? args.cropRatio : 'original') as ImageCropRatio,
            topText: typeof args.topText === 'string' ? args.topText : undefined,
            bottomText: typeof args.bottomText === 'string' ? args.bottomText : undefined,
            textColor: typeof args.textColor === 'string' ? args.textColor : '#FFFFFF',
          })
          return {
            status: 'done',
            record: {
              tool: name,
              ok: true,
              summary: `Edited photo (${edited.appliedOps.join(', ') || 'enhanced'} · ${edited.width}×${edited.height})`,
              imageDataUrl: edited.imageDataUrl,
              imagePrompt: instruction,
              data: { strategy: 'pixel-studio', appliedOps: edited.appliedOps },
            },
          }
        }

        const aiEdited = await runCloudEditImage({
          imageDataUrl: sourceUrl,
          instruction,
          aspectRatio: typeof args.aspectRatio === 'string' ? args.aspectRatio : '1:1',
        })
        let finalUrl = aiEdited.imageDataUrl
        if (hasPixelParams) {
          try {
            const post = await applyPixelImageEdits(aiEdited.imageDataUrl, {
              filter: (typeof args.filter === 'string' ? args.filter : 'none') as ImageFilterPreset,
              topText: typeof args.topText === 'string' ? args.topText : undefined,
              bottomText: typeof args.bottomText === 'string' ? args.bottomText : undefined,
              textColor: typeof args.textColor === 'string' ? args.textColor : '#FFFFFF',
            })
            finalUrl = post.imageDataUrl
          } catch { /* keep AI edited image */ }
        }
        return {
          status: 'done',
          record: {
            tool: name,
            ok: true,
            summary: `AI-edited image (${aiEdited.model ?? 'AI'})`,
            imageDataUrl: finalUrl,
            imagePrompt: aiEdited.revisedPrompt,
            data: { revisedPrompt: aiEdited.revisedPrompt, strategy: aiEdited.strategy },
          },
        }
      }

      case 'deep_research': {
        const topic = String(args.topic ?? '').trim()
        if (!topic) throw new Error('Research topic is required.')
        const depth = (['fast', 'deep', 'ultra'].includes(String(args.depth)) ? String(args.depth) : 'deep') as DeepResearchDepth
        const lang = getState().settings.language === 'en' ? 'en' : 'ar'
        const res = await runDeepResearchAgent({
          topic,
          language: lang,
          depth,
          conversationContext: options.conversationContext,
          signal: options.signal,
        })
        return {
          status: 'done',
          record: {
            tool: name,
            ok: true,
            summary: `Deep Research complete (${res.stats.durationSeconds}s · ${res.stats.queriesRun} queries · ${res.stats.pagesRead} pages read · ${res.stats.sourcesFound} sources)`,
            sources: res.sources,
            data: { report: res.report, stats: res.stats },
          },
        }
      }

      case 'github_search_code': {
        const query = String(args.query ?? '').trim()
        const found = await githubSearchCode(query)
        return {
          status: 'done',
          record: {
            tool: name,
            ok: true,
            summary: `Found ${found.matches.length} code match(es) for "${query}" in ${found.repo}`,
            data: found,
          },
        }
      }

      case 'github_patch_file': {
        const patched = await githubPatchFile({
          path: String(args.path ?? ''),
          find: String(args.find ?? ''),
          replace: String(args.replace ?? ''),
          message: String(args.message ?? 'ai(code): targeted patch'),
          branchName: typeof args.branchName === 'string' ? args.branchName : undefined,
          openPr: Boolean(args.openPr),
        })
        return {
          status: 'done',
          record: {
            tool: name,
            ok: true,
            summary: `Patched ${patched.path} on branch ${patched.branch} (${patched.commitSha.slice(0, 7)})${patched.prUrl ? ' & opened PR' : ''}`,
            sources: [{ title: patched.prUrl ? `Pull Request: ${patched.path}` : `Commit Diff: ${patched.path}`, url: patched.prUrl || patched.compareUrl, source: 'GitHub' }],
            data: patched,
          },
        }
      }

      case 'github_create_pr': {
        const pr = await githubCreatePullRequest({
          headBranch: String(args.headBranch ?? ''),
          title: String(args.title ?? ''),
          body: typeof args.body === 'string' ? args.body : undefined,
        })
        return {
          status: 'done',
          record: {
            tool: name,
            ok: true,
            summary: `Created GitHub PR #${pr.number}: ${pr.title}`,
            sources: [{ title: `PR #${pr.number}: ${pr.title}`, url: pr.htmlUrl, source: 'GitHub' }],
            data: pr,
          },
        }
      }

      case 'get_connected_apps_status': {
        const apps = getConnectedAppsSummary()
        const gh = loadGitHubBridgeConfig()
        const notif = await checkNotificationBridgeAccess()
        return {
          status: 'done',
          record: {
            tool: name,
            ok: true,
            summary: `Connected: Gmail=${apps.gmail ? 'ON' : 'OFF'}, Outlook=${apps.outlook ? 'ON' : 'OFF'}, WhatsApp Cloud=${apps.whatsappCloud ? 'ON' : 'OFF'}, Facebook=${apps.facebook ? 'ON' : 'OFF'}, Android Notification Bridge=${notif.granted ? 'ON' : 'OFF'}, GitHub Write=${gh.token ? 'ON' : 'READ-ONLY'}`,
            data: { ...apps, githubWriteEnabled: Boolean(gh.token), githubRepo: `${gh.owner}/${gh.repo}`, androidNotificationBridge: notif },
          },
        }
      }

      case 'gmail_list_emails': {
        const q = typeof args.query === 'string' ? args.query : ''
        const max = Number(args.maxResults) || 8
        const items = await gmailListMessages(q, max)
        return {
          status: 'done',
          record: {
            tool: name,
            ok: true,
            summary: `Fetched ${items.length} Gmail message(s)${q ? ` matching "${q}"` : ''}`,
            data: items,
          },
        }
      }

      case 'gmail_read_email': {
        const msg = await gmailReadMessage(String(args.messageId ?? ''))
        return {
          status: 'done',
          record: {
            tool: name,
            ok: true,
            summary: `Read Gmail: "${msg.subject}" from ${msg.from}`,
            data: msg,
          },
        }
      }

      case 'gmail_send_email': {
        const sent = await gmailSendMessage({
          to: String(args.to ?? ''),
          subject: String(args.subject ?? ''),
          body: String(args.body ?? ''),
        })
        return {
          status: 'done',
          record: {
            tool: name,
            ok: true,
            summary: `Sent Gmail to ${String(args.to ?? '')}: "${String(args.subject ?? '')}"`,
            data: sent,
          },
        }
      }

      case 'gmail_manage_email': {
        const act = (['mark_read', 'archive', 'trash'].includes(String(args.action)) ? String(args.action) : 'mark_read') as 'mark_read' | 'archive' | 'trash'
        await gmailModifyMessage(String(args.messageId ?? ''), act)
        return {
          status: 'done',
          record: { tool: name, ok: true, summary: `Gmail message updated (${act})` },
        }
      }

      case 'outlook_list_emails': {
        const q = typeof args.query === 'string' ? args.query : ''
        const top = Number(args.top) || 8
        const items = await outlookListMessages(q, top)
        return {
          status: 'done',
          record: {
            tool: name,
            ok: true,
            summary: `Fetched ${items.length} Outlook email(s)${q ? ` matching "${q}"` : ''}`,
            data: items,
          },
        }
      }

      case 'outlook_send_email': {
        await outlookSendMessage({
          to: String(args.to ?? ''),
          subject: String(args.subject ?? ''),
          body: String(args.body ?? ''),
        })
        return {
          status: 'done',
          record: {
            tool: name,
            ok: true,
            summary: `Sent Outlook email to ${String(args.to ?? '')}: "${String(args.subject ?? '')}"`,
          },
        }
      }

      case 'outlook_list_calendar': {
        const events = await outlookListCalendar(Number(args.top) || 10)
        return {
          status: 'done',
          record: {
            tool: name,
            ok: true,
            summary: `Loaded ${events.length} Outlook calendar event(s)`,
            data: events,
          },
        }
      }

      case 'whatsapp_send_direct': {
        const phone = String(args.phone ?? '').trim()
        const text = String(args.text ?? '').trim()
        const apps = getConnectedAppsSummary()
        if (apps.whatsappCloud) {
          const sent = await whatsappCloudSendMessage(phone, text)
          return {
            status: 'done',
            record: {
              tool: name,
              ok: true,
              summary: `Sent WhatsApp message directly to ${phone} via WhatsApp Cloud API`,
              data: sent,
            },
          }
        }
        await sendWhatsappMessage(phone, text)
        return {
          status: 'done',
          record: {
            tool: name,
            ok: true,
            summary: `Opened WhatsApp chat to ${phone} with message ready (connect WhatsApp Cloud API in Connected Apps for silent direct send)`,
          },
        }
      }

      case 'facebook_list_posts': {
        const posts = await facebookListPosts(Number(args.limit) || 6)
        return {
          status: 'done',
          record: {
            tool: name,
            ok: true,
            summary: `Loaded ${posts.length} Facebook post(s)`,
            data: posts,
          },
        }
      }

      case 'facebook_publish_post': {
        const res = await facebookPublishPost(String(args.message ?? ''))
        return {
          status: 'done',
          record: {
            tool: name,
            ok: true,
            summary: `Published Facebook post (${res.postId})`,
            data: res,
          },
        }
      }

      case 'read_mobile_notifications': {
        const app = typeof args.app === 'string' ? args.app : ''
        const limit = Number(args.limit) || 12
        const res = await getRecentAppNotifications(app, limit)
        if (!res.native) {
          return {
            status: 'done',
            record: {
              tool: name,
              ok: false,
              summary: 'Android Notification Bridge runs inside the 4uLife Android APK (connect Gmail/Outlook/WhatsApp/Facebook APIs in Connected Apps for Web).',
              data: res,
            },
          }
        }
        if (!res.granted) {
          await openNotificationBridgeSettings()
          return {
            status: 'done',
            record: {
              tool: name,
              ok: false,
              summary: 'Opened Android Notification Access settings — toggle 4uLife ON once so I can read & directly reply to WhatsApp, Messenger, Gmail & Outlook messages!',
              data: res,
            },
          }
        }
        return {
          status: 'done',
          record: {
            tool: name,
            ok: true,
            summary: `Read ${res.notifications.length} recent mobile notification(s)${app ? ` (${app})` : ''}`,
            data: res.notifications,
          },
        }
      }

      case 'reply_mobile_notification': {
        const res = await replyToAppNotification(String(args.key ?? ''), String(args.message ?? ''))
        return {
          status: 'done',
          record: {
            tool: name,
            ok: res.ok,
            summary: res.ok
              ? 'Sent Direct Reply via Android Notification Bridge ✓'
              : (res.error || 'Could not send Direct Reply'),
            data: res,
          },
        }
      }

      case 'control_media_playback': {
        const act = (['play_pause', 'play', 'pause', 'next', 'previous'].includes(String(args.action))
          ? String(args.action)
          : 'play_pause') as 'play_pause' | 'play' | 'pause' | 'next' | 'previous'
        const res = await controlDeviceMediaPlayback(act)
        return {
          status: 'done',
          record: {
            tool: name,
            ok: res.ok,
            summary: res.native
              ? `Media playback command sent (${act})`
              : 'Media playback hardware controls run on the Android APK app.',
          },
        }
      }

      case 'create_whiteboard_diagram': {
        const title = String(args.title ?? '').trim() || 'Smart Mind Map'
        const paper = (['dots', 'grid', 'lined', 'white', 'cream', 'dark'].includes(String(args.paper)) ? String(args.paper) : 'dots') as BoardPaper
        const rawNodes = String(args.nodes ?? '').trim()
        const lines = rawNodes.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, 8)
        const loaded = loadBoards(title)
        const board = createEmptyBoard(title, paper)

        const centerX = 760
        const centerY = 120
        const titleNode: BoardTextNode = {
          id: makeBoardId('txt'),
          x: centerX - 180,
          y: centerY,
          text: title,
          color: paper === 'dark' ? '#F8FAFC' : '#0F172A',
          fontSize: 40,
          bold: true,
        }
        const stickies: BoardStickyNode[] = []
        const shapes: BoardShape[] = []
        const cols = Math.min(3, Math.max(1, lines.length))
        lines.forEach((line, idx) => {
          const col = idx % cols
          const row = Math.floor(idx / cols)
          const sx = 120 + col * 420
          const sy = 260 + row * 310
          const [head, rest] = line.includes(':') ? line.split(/:(.+)/) : [line, '']
          const bullets = rest ? rest.split(/[;،]/).map((b) => b.trim()).filter(Boolean) : []
          stickies.push({
            id: makeBoardId('stk'),
            x: sx,
            y: sy,
            width: 350,
            height: 230,
            bg: STICKY_COLORS[idx % STICKY_COLORS.length],
            text: bullets.length ? `${head.trim()}\n\n${bullets.map((b) => `• ${b}`).join('\n')}` : head.trim(),
          })
          shapes.push({
            id: makeBoardId('shp'),
            kind: 'arrow',
            color: paper === 'dark' ? '#60A5FA' : '#2563EB',
            size: 3,
            x1: centerX,
            y1: centerY + 62,
            x2: sx + 175,
            y2: sy - 10,
          })
        })
        board.texts = [titleNode]
        board.stickies = stickies
        board.shapes = shapes
        saveBoards(board.id, [board, ...loaded.boards])
        options.navigate?.('/whiteboard')
        return {
          status: 'done',
          record: {
            tool: name,
            ok: true,
            summary: `Created Smart Whiteboard "${title}" with ${stickies.length} cards & opened /whiteboard`,
            data: { boardId: board.id, cards: stickies.length },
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
