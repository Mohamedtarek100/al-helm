import type { CompanyHubData, CompanyOkr, CompanyProjectStatus } from '../types'

export interface CompanyMonthlyPoint {
  month: string // YYYY-MM
  label: string
  revenue: number
  expense: number
  net: number
}

export interface CompanyAnalytics {
  totalRevenue: number
  totalExpense: number
  netProfit: number
  profitMarginPct: number
  thisMonthRevenue: number
  thisMonthExpense: number
  thisMonthNet: number
  targetAchievementPct: number
  monthlyBurnRate: number
  runwayMonths: number | null
  okrAvgProgress: number
  okrsDone: number
  okrsTotal: number
  okrsAtRisk: number
  pipelineTotalValue: number
  activePipelineValue: number
  deliveredValue: number
  projectsByStatus: Record<CompanyProjectStatus, number>
  monthlySeries: CompanyMonthlyPoint[]
  healthScore: number
  insights: Array<{ tone: 'ok' | 'info' | 'warn'; en: string; ar: string }>
}

export function computeOkrProgress(okr: CompanyOkr): number {
  if (!okr.keyResults || okr.keyResults.length === 0) return okr.progress
  const ratios = okr.keyResults.map((kr) => Math.min(1, Math.max(0, kr.current / Math.max(1, kr.target))))
  return Math.round((ratios.reduce((sum, r) => sum + r, 0) / ratios.length) * 100)
}

export function computeCompanyAnalytics(hub: CompanyHubData, today = new Date().toISOString().slice(0, 10)): CompanyAnalytics {
  const currentMonth = today.slice(0, 7)

  let totalRevenue = 0
  let totalExpense = 0
  let thisMonthRevenue = 0
  let thisMonthExpense = 0

  const monthBuckets = new Map<string, { revenue: number; expense: number }>()
  // Pre-seed last 6 months for a clean chart series
  const anchor = new Date(`${today}T12:00:00`)
  const monthKeys: string[] = []
  for (let i = 5; i >= 0; i -= 1) {
    const d = new Date(anchor.getFullYear(), anchor.getMonth() - i, 1)
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
    monthKeys.push(key)
    monthBuckets.set(key, { revenue: 0, expense: 0 })
  }

  for (const tx of hub.transactions) {
    const ym = tx.date.slice(0, 7)
    if (tx.kind === 'revenue') {
      totalRevenue += tx.amount
      if (ym === currentMonth) thisMonthRevenue += tx.amount
    } else {
      totalExpense += tx.amount
      if (ym === currentMonth) thisMonthExpense += tx.amount
    }
    const bucket = monthBuckets.get(ym)
    if (bucket) {
      if (tx.kind === 'revenue') bucket.revenue += tx.amount
      else bucket.expense += tx.amount
    }
  }

  const netProfit = totalRevenue - totalExpense
  const profitMarginPct = totalRevenue > 0 ? Math.round((netProfit / totalRevenue) * 100) : 0
  const thisMonthNet = thisMonthRevenue - thisMonthExpense
  const target = Math.max(0, hub.profile.monthlyRevenueTarget || 0)
  const targetAchievementPct = target > 0 ? Math.min(200, Math.round((thisMonthRevenue / target) * 100)) : 0

  const activeExpenseMonths = Array.from(monthBuckets.values()).filter((b) => b.expense > 0)
  const monthlyBurnRate = activeExpenseMonths.length > 0
    ? Math.round(activeExpenseMonths.reduce((s, b) => s + b.expense, 0) / activeExpenseMonths.length)
    : thisMonthExpense
  const netMonthlyBurn = Math.max(0, monthlyBurnRate - thisMonthRevenue)
  const cashTotal = Math.max(0, (hub.profile.cashReserve || 0) + Math.max(0, netProfit))
  const runwayMonths = netMonthlyBurn > 0 ? Math.round((cashTotal / netMonthlyBurn) * 10) / 10 : null

  // OKRs
  const okrProgresses = hub.okrs.map(computeOkrProgress)
  const okrsTotal = hub.okrs.length
  const okrsDone = hub.okrs.filter((o, idx) => o.status === 'done' || okrProgresses[idx] >= 100).length
  const okrsAtRisk = hub.okrs.filter((o) => o.status === 'at_risk').length
  const okrAvgProgress = okrsTotal > 0 ? Math.round(okrProgresses.reduce((a, b) => a + b, 0) / okrsTotal) : 0

  // Pipeline
  const projectsByStatus: Record<CompanyProjectStatus, number> = { lead: 0, active: 0, review: 0, delivered: 0 }
  let pipelineTotalValue = 0
  let activePipelineValue = 0
  let deliveredValue = 0
  for (const p of hub.projects) {
    projectsByStatus[p.status] += 1
    pipelineTotalValue += p.value
    if (p.status === 'delivered') deliveredValue += p.value
    else activePipelineValue += p.value
  }

  const monthlySeries: CompanyMonthlyPoint[] = monthKeys.map((month) => {
    const b = monthBuckets.get(month) ?? { revenue: 0, expense: 0 }
    return {
      month,
      label: month.slice(5),
      revenue: Math.round(b.revenue),
      expense: Math.round(b.expense),
      net: Math.round(b.revenue - b.expense),
    }
  })

  // Composite Company Health Score (0-100)
  const revScore = Math.min(35, target > 0 ? Math.round((thisMonthRevenue / target) * 35) : (totalRevenue > 0 ? 22 : 0))
  const okrScore = Math.round((okrAvgProgress / 100) * 35)
  const marginScore = netProfit > 0 ? Math.min(20, Math.max(10, Math.round(profitMarginPct / 4))) : (totalRevenue === 0 ? 0 : 4)
  const pipelineScore = hub.projects.length > 0 ? Math.min(10, hub.projects.length * 3) : 0
  const healthScore = Math.min(100, revScore + okrScore + marginScore + pipelineScore)

  const insights: CompanyAnalytics['insights'] = []
  if (target > 0 && thisMonthRevenue >= target) {
    insights.push({
      tone: 'ok',
      en: `Monthly revenue target hit (${targetAchievementPct}%)! Consider raising next month's goal or reinvesting profit.`,
      ar: `حققت هدف إيرادات الشهر بنسبة ${targetAchievementPct}%! وقت ممتاز لرفع التارجت أو إعادة استثمار الأرباح.`,
    })
  } else if (target > 0 && thisMonthRevenue > 0) {
    const remaining = Math.max(0, target - thisMonthRevenue)
    insights.push({
      tone: 'info',
      en: `${remaining.toLocaleString()} ${hub.profile.currency} remaining to hit your monthly revenue goal (${targetAchievementPct}% achieved).`,
      ar: `متبقي ${remaining.toLocaleString()} ${hub.profile.currency} لتحقيق هدف إيرادات الشهر (أنجزت ${targetAchievementPct}%).`,
    })
  }
  if (okrsAtRisk > 0) {
    insights.push({
      tone: 'warn',
      en: `${okrsAtRisk} strategic OKR(s) flagged At Risk — push key milestones into My Tasks to unblock execution.`,
      ar: `يوجد ${okrsAtRisk} هدف استراتيجي في حالة خطر — حوّل خطواته لمهام يومية لتسريع التنفيذ.`,
    })
  }
  if (activePipelineValue > 0) {
    insights.push({
      tone: 'ok',
      en: `Active project/client pipeline holds ${activePipelineValue.toLocaleString()} ${hub.profile.currency} across ${projectsByStatus.lead + projectsByStatus.active + projectsByStatus.review} deal(s).`,
      ar: `المشاريع والعملاء النشطون بقيمة ${activePipelineValue.toLocaleString()} ${hub.profile.currency} في ${projectsByStatus.lead + projectsByStatus.active + projectsByStatus.review} مشروع/عميل.`,
    })
  }
  if (netProfit < 0 && totalExpense > 0) {
    insights.push({
      tone: 'warn',
      en: `Net cashflow is negative (${netProfit.toLocaleString()} ${hub.profile.currency}). Review expenses or close active leads.`,
      ar: `صافي التدفق النقدي سالب (${netProfit.toLocaleString()} ${hub.profile.currency}). راجع المصروفات أو ركز على إغلاق العملاء النشطين.`,
    })
  }

  return {
    totalRevenue,
    totalExpense,
    netProfit,
    profitMarginPct,
    thisMonthRevenue,
    thisMonthExpense,
    thisMonthNet,
    targetAchievementPct,
    monthlyBurnRate,
    runwayMonths,
    okrAvgProgress,
    okrsDone,
    okrsTotal,
    okrsAtRisk,
    pipelineTotalValue,
    activePipelineValue,
    deliveredValue,
    projectsByStatus,
    monthlySeries,
    healthScore,
    insights,
  }
}
