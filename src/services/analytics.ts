import type { AppData } from '../types'
import { todayKey } from './date'
import { computeHabitStreak } from './csTools'

/**
 * Real-data Productivity Telemetry & BI Analytics Engine.
 *
 * Every KPI, trend delta, sparkline, heatmap cell, and insight is computed
 * strictly from the user's real records (tasks, focus sessions, habits,
 * subjects, exams, expenses). Zero fabricated numbers.
 */

export interface HeatmapCell {
  date: string
  count: number
  focusMinutes: number
  tasksDone: number
  habitsDone: number
  level: 0 | 1 | 2 | 3 | 4
}

export interface DailyTrendPoint {
  date: string
  shortLabel: string
  focusMinutes: number
  tasksDone: number
  habitsDone: number
}

export interface SubjectMetric {
  id: string
  name: string
  color: string
  focusMinutes7d: number
  totalFocusMinutes: number
  weeklyTargetMinutes: number
  targetPercent: number
  openTasks: number
  completedTasks: number
}

export interface DeadlineAlert {
  id: string
  kind: 'exam' | 'task'
  title: string
  date: string
  daysLeft: number
  priority?: string
}

export interface AnalyticsInsight {
  id: string
  tone: 'ok' | 'info' | 'warn'
  en: string
  ar: string
}

export interface ProductivityAnalytics {
  today: string
  executionScore: number
  scoreBreakdown: {
    tasks: number
    focus: number
    habits: number
    consistency: number
  }
  focus: {
    totalMinutes: number
    todayMinutes: number
    last7Minutes: number
    prev7Minutes: number
    deltaPercent: number | null
    dailyAvg7d: number
    sessionsTotal: number
    streakDays: number
    sparkline7d: number[]
  }
  tasks: {
    total: number
    completed: number
    open: number
    overdue: number
    dueToday: number
    completionRate: number
    completedLast7: number
    completedPrev7: number
    deltaPercent: number | null
    byPriority: { urgent: number; high: number; medium: number; low: number }
    sparkline7d: number[]
  }
  habits: {
    total: number
    doneToday: number
    bestStreak: number
    consistency7dRate: number
  }
  flashcards: {
    total: number
    dueToday: number
  }
  budget: {
    monthKey: string
    totalIncome: number
    totalExpense: number
    net: number
    monthlyBudget: number
    budgetUsedPercent: number | null
    byCategory: Array<{ category: string; amount: number; percent: number }>
  }
  heatmap84d: HeatmapCell[]
  trend14d: DailyTrendPoint[]
  hourlyDistribution: Array<{ hour: number; count: number }>
  peakWindow: 'morning' | 'afternoon' | 'evening' | 'night' | null
  subjectBreakdown: SubjectMetric[]
  upcomingDeadlines: DeadlineAlert[]
  insights: AnalyticsInsight[]
}

function addDaysKey(anchor: string, deltaDays: number): string {
  const d = new Date(`${anchor}T12:00:00`)
  d.setDate(d.getDate() + deltaDays)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function diffDays(fromDate: string, toDate: string): number {
  const a = new Date(`${fromDate}T12:00:00`).getTime()
  const b = new Date(`${toDate}T12:00:00`).getTime()
  if (Number.isNaN(a) || Number.isNaN(b)) return 0
  return Math.round((b - a) / 86_400_000)
}

function pctDelta(curr: number, prev: number): number | null {
  if (prev === 0) return curr > 0 ? 100 : null
  return Math.round(((curr - prev) / prev) * 100)
}

export function computeProductivityAnalytics(data: AppData, today = todayKey()): ProductivityAnalytics {
  const focusOnly = data.focusSessions.filter((s) => s.kind === 'focus')
  const habits = data.settings.habits ?? []
  const flashcards = data.settings.flashcards ?? []
  const expenses = data.settings.expenses ?? []
  const monthlyBudget = data.settings.monthlyBudget ?? 0

  // Build daily maps across 84 days
  const focusByDate = new Map<string, number>()
  const tasksDoneByDate = new Map<string, number>()
  const habitsDoneByDate = new Map<string, number>()
  const hourBuckets = Array.from({ length: 24 }, () => 0)

  for (const s of focusOnly) {
    focusByDate.set(s.date, (focusByDate.get(s.date) ?? 0) + Math.max(0, s.actualMinutes))
    const dt = new Date(s.completedAt)
    if (!Number.isNaN(dt.getTime())) hourBuckets[dt.getHours()] += 1
  }

  for (const t of data.tasks) {
    if (t.completed && t.completedAt) {
      const key = t.completedAt.slice(0, 10)
      tasksDoneByDate.set(key, (tasksDoneByDate.get(key) ?? 0) + 1)
      const dt = new Date(t.completedAt)
      if (!Number.isNaN(dt.getTime())) hourBuckets[dt.getHours()] += 1
    }
  }

  for (const h of habits) {
    for (const d of h.completedDates) {
      habitsDoneByDate.set(d, (habitsDoneByDate.get(d) ?? 0) + 1)
    }
  }

  // 84-day GitHub-style heatmap
  const heatmap84d: HeatmapCell[] = []
  const activeDates: string[] = []
  for (let offset = -83; offset <= 0; offset += 1) {
    const date = addDaysKey(today, offset)
    const fm = focusByDate.get(date) ?? 0
    const td = tasksDoneByDate.get(date) ?? 0
    const hd = habitsDoneByDate.get(date) ?? 0
    const count = Math.round(fm / 15) + td * 2 + hd
    const level: 0 | 1 | 2 | 3 | 4 = count === 0 ? 0 : count <= 2 ? 1 : count <= 5 ? 2 : count <= 10 ? 3 : 4
    heatmap84d.push({ date, count, focusMinutes: fm, tasksDone: td, habitsDone: hd, level })
    if (count > 0) activeDates.push(date)
  }

  // 14-day trend series
  const trend14d: DailyTrendPoint[] = heatmap84d.slice(-14).map((cell) => ({
    date: cell.date,
    shortLabel: cell.date.slice(5),
    focusMinutes: cell.focusMinutes,
    tasksDone: cell.tasksDone,
    habitsDone: cell.habitsDone,
  }))

  // 7d vs previous 7d comparisons
  const last7 = heatmap84d.slice(-7)
  const prev7 = heatmap84d.slice(-14, -7)
  const last7Minutes = last7.reduce((s, c) => s + c.focusMinutes, 0)
  const prev7Minutes = prev7.reduce((s, c) => s + c.focusMinutes, 0)
  const completedLast7 = last7.reduce((s, c) => s + c.tasksDone, 0)
  const completedPrev7 = prev7.reduce((s, c) => s + c.tasksDone, 0)

  const totalMinutes = focusOnly.reduce((s, x) => s + Math.max(0, x.actualMinutes), 0)
  const todayMinutes = focusByDate.get(today) ?? 0
  const streakDays = computeHabitStreak(activeDates, today)

  // Task metrics
  const openTasks = data.tasks.filter((t) => !t.completed)
  const completedTasks = data.tasks.filter((t) => t.completed)
  const overdue = openTasks.filter((t) => Boolean(t.dueDate) && t.dueDate < today).length
  const dueToday = openTasks.filter((t) => t.dueDate === today).length
  const completionRate = data.tasks.length ? Math.round((completedTasks.length / data.tasks.length) * 100) : 0
  const byPriority = {
    urgent: openTasks.filter((t) => t.priority === 'urgent').length,
    high: openTasks.filter((t) => t.priority === 'high').length,
    medium: openTasks.filter((t) => t.priority === 'medium').length,
    low: openTasks.filter((t) => t.priority === 'low').length,
  }

  // Habit metrics
  const doneTodayHabits = habits.filter((h) => h.completedDates.includes(today)).length
  const bestStreak = habits.reduce((best, h) => Math.max(best, computeHabitStreak(h.completedDates, today)), 0)
  const habitSlots7d = habits.length * 7
  const habitHits7d = last7.reduce((sum, c) => sum + c.habitsDone, 0)
  const consistency7dRate = habitSlots7d > 0 ? Math.min(100, Math.round((habitHits7d / habitSlots7d) * 100)) : 0

  // Flashcards due
  const dueFlashcards = flashcards.filter((c) => c.nextReviewDate <= today).length

  // Peak productivity window
  const totalHourlyHits = hourBuckets.reduce((a, b) => a + b, 0)
  let peakWindow: ProductivityAnalytics['peakWindow'] = null
  if (totalHourlyHits > 0) {
    const windows = [
      { id: 'morning' as const, sum: hourBuckets.slice(5, 12).reduce((a, b) => a + b, 0) },
      { id: 'afternoon' as const, sum: hourBuckets.slice(12, 17).reduce((a, b) => a + b, 0) },
      { id: 'evening' as const, sum: hourBuckets.slice(17, 22).reduce((a, b) => a + b, 0) },
      { id: 'night' as const, sum: [...hourBuckets.slice(22), ...hourBuckets.slice(0, 5)].reduce((a, b) => a + b, 0) },
    ]
    windows.sort((a, b) => b.sum - a.sum)
    peakWindow = windows[0].id
  }

  // Subject breakdown
  const weekCutoff = addDaysKey(today, -6)
  const subjectBreakdown: SubjectMetric[] = data.subjects
    .filter((s) => !s.archived)
    .map((sub) => {
      const subFocus = focusOnly.filter((f) => f.subjectId === sub.id)
      const totalSubMin = subFocus.reduce((acc, f) => acc + f.actualMinutes, 0)
      const weekSubMin = subFocus.filter((f) => f.date >= weekCutoff).reduce((acc, f) => acc + f.actualMinutes, 0)
      const target = sub.weeklyTargetMinutes || 0
      const targetPercent = target > 0 ? Math.min(100, Math.round((weekSubMin / target) * 100)) : 0
      return {
        id: sub.id,
        name: sub.name,
        color: sub.color,
        focusMinutes7d: weekSubMin,
        totalFocusMinutes: totalSubMin,
        weeklyTargetMinutes: target,
        targetPercent,
        openTasks: data.tasks.filter((t) => t.subjectId === sub.id && !t.completed).length,
        completedTasks: data.tasks.filter((t) => t.subjectId === sub.id && t.completed).length,
      }
    })
    .sort((a, b) => (b.focusMinutes7d + b.openTasks * 10) - (a.focusMinutes7d + a.openTasks * 10))

  // Upcoming deadlines (exams + urgent/high tasks)
  const examAlerts: DeadlineAlert[] = data.exams
    .map((ex) => {
      const d = ex.examAt.slice(0, 10)
      return { id: ex.id, kind: 'exam' as const, title: ex.title, date: d, daysLeft: diffDays(today, d) }
    })
    .filter((e) => e.daysLeft >= 0)
  const urgentTaskAlerts: DeadlineAlert[] = openTasks
    .filter((t) => Boolean(t.dueDate) && (t.priority === 'urgent' || t.priority === 'high'))
    .map((t) => ({ id: t.id, kind: 'task' as const, title: t.title, date: t.dueDate, daysLeft: diffDays(today, t.dueDate), priority: t.priority }))
  const upcomingDeadlines = [...examAlerts, ...urgentTaskAlerts]
    .sort((a, b) => a.daysLeft - b.daysLeft)
    .slice(0, 6)

  // Budget (current month)
  const monthKey = today.slice(0, 7)
  const monthExpenses = expenses.filter((e) => e.date.startsWith(monthKey))
  const totalIncome = monthExpenses.filter((e) => e.kind === 'income').reduce((s, e) => s + e.amount, 0)
  const totalExpense = monthExpenses.filter((e) => e.kind === 'expense').reduce((s, e) => s + e.amount, 0)
  const catMap = new Map<string, number>()
  for (const e of monthExpenses) {
    if (e.kind !== 'expense') continue
    catMap.set(e.category, (catMap.get(e.category) ?? 0) + e.amount)
  }
  const byCategory = [...catMap.entries()]
    .map(([category, amount]) => ({
      category,
      amount: Math.round(amount * 100) / 100,
      percent: totalExpense > 0 ? Math.round((amount / totalExpense) * 100) : 0,
    }))
    .sort((a, b) => b.amount - a.amount)
  const budgetUsedPercent = monthlyBudget > 0 ? Math.round((totalExpense / monthlyBudget) * 100) : null

  // Execution score (0..100) derived strictly from real user activity
  const tasksScore = data.tasks.length > 0 ? Math.min(100, completionRate) : 0
  const focusScore = Math.min(100, Math.round((last7Minutes / 300) * 100)) // 5h/week baseline = 100
  const habitsScore = habits.length > 0 ? consistency7dRate : 0
  const activeDaysLast7 = last7.filter((c) => c.count > 0).length
  const consistencyScore = Math.round((activeDaysLast7 / 7) * 100)
  const activeDimensions: number[] = []
  if (data.tasks.length > 0) activeDimensions.push(tasksScore)
  if (focusOnly.length > 0) activeDimensions.push(focusScore)
  if (habits.length > 0) activeDimensions.push(habitsScore)
  if (activeDaysLast7 > 0) activeDimensions.push(consistencyScore)
  const executionScore = activeDimensions.length > 0
    ? Math.round(activeDimensions.reduce((a, b) => a + b, 0) / activeDimensions.length)
    : 0

  // Smart deterministic insights
  const insights: AnalyticsInsight[] = []
  if (overdue > 0) {
    insights.push({
      id: 'overdue',
      tone: 'warn',
      en: `${overdue} overdue task(s) need rescheduling or triage.`,
      ar: `عندك ${overdue} مهام متأخرة محتاجة إعادة جدولة أو إنجاز سريع.`,
    })
  }
  if (byPriority.urgent > 0) {
    insights.push({
      id: 'urgent',
      tone: 'warn',
      en: `${byPriority.urgent} urgent task(s) open — tackle those in your first focus sprint.`,
      ar: `فيه ${byPriority.urgent} مهام عاجلة مفتوحة — ابدأ بيها في أول جلسة تركيز.`,
    })
  }
  if (streakDays >= 3) {
    insights.push({
      id: 'streak',
      tone: 'ok',
      en: `${streakDays}-day active execution streak — momentum is strong.`,
      ar: `سلسلة إنجاز نشطة لمدة ${streakDays} أيام متتالية — استمراريتك ممتازة!`,
    })
  }
  if (peakWindow) {
    const labels = {
      morning: { en: 'Morning (05:00–12:00)', ar: 'الصباح (5 ص – 12 ظ)' },
      afternoon: { en: 'Afternoon (12:00–17:00)', ar: 'بعد الظهر (12 ظ – 5 م)' },
      evening: { en: 'Evening (17:00–22:00)', ar: 'المساء (5 م – 10 م)' },
      night: { en: 'Late Night (22:00–05:00)', ar: 'الليل المتأخر (10 م – 5 ص)' },
    }
    insights.push({
      id: 'peak',
      tone: 'info',
      en: `Peak performance window: ${labels[peakWindow].en}. Schedule hard problems here.`,
      ar: `أعلى وقت إنتاجية ليك: ${labels[peakWindow].ar}. خصصه للمذاكرة والكود الثقيل.`,
    })
  }
  if (budgetUsedPercent !== null && budgetUsedPercent >= 85) {
    insights.push({
      id: 'budget',
      tone: 'warn',
      en: `Monthly budget is ${budgetUsedPercent}% used (${totalExpense} / ${monthlyBudget}).`,
      ar: `استهلكت ${budgetUsedPercent}% من ميزانية الشهر (${totalExpense} / ${monthlyBudget}).`,
    })
  }
  if (dueFlashcards > 0) {
    insights.push({
      id: 'flashcards',
      tone: 'info',
      en: `${dueFlashcards} flashcard(s) ready for spaced-repetition review in Tools Hub.`,
      ar: `عندك ${dueFlashcards} بطاقة مراجعة جاهزة في مركز الأدوات.`,
    })
  }
  if (insights.length === 0) {
    insights.push({
      id: 'start',
      tone: 'info',
      en: 'Start a focus block or complete a task to unlock personalized performance trends.',
      ar: 'ابدأ جلسة تركيز أو أنجز مهمة عشان تظهر تحليلات أدائك وذروة إنتاجيتك تلقائياً.',
    })
  }

  return {
    today,
    executionScore,
    scoreBreakdown: { tasks: tasksScore, focus: focusScore, habits: habitsScore, consistency: consistencyScore },
    focus: {
      totalMinutes,
      todayMinutes,
      last7Minutes,
      prev7Minutes,
      deltaPercent: pctDelta(last7Minutes, prev7Minutes),
      dailyAvg7d: Math.round(last7Minutes / 7),
      sessionsTotal: focusOnly.length,
      streakDays,
      sparkline7d: last7.map((c) => c.focusMinutes),
    },
    tasks: {
      total: data.tasks.length,
      completed: completedTasks.length,
      open: openTasks.length,
      overdue,
      dueToday,
      completionRate,
      completedLast7,
      completedPrev7,
      deltaPercent: pctDelta(completedLast7, completedPrev7),
      byPriority,
      sparkline7d: last7.map((c) => c.tasksDone),
    },
    habits: {
      total: habits.length,
      doneToday: doneTodayHabits,
      bestStreak,
      consistency7dRate,
    },
    flashcards: {
      total: flashcards.length,
      dueToday: dueFlashcards,
    },
    budget: {
      monthKey,
      totalIncome: Math.round(totalIncome * 100) / 100,
      totalExpense: Math.round(totalExpense * 100) / 100,
      net: Math.round((totalIncome - totalExpense) * 100) / 100,
      monthlyBudget,
      budgetUsedPercent,
      byCategory,
    },
    heatmap84d,
    trend14d,
    hourlyDistribution: hourBuckets.map((count, hour) => ({ hour, count })),
    peakWindow,
    subjectBreakdown,
    upcomingDeadlines,
    insights,
  }
}
