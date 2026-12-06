import { useMemo, useState } from 'react'
import { Button } from '../components/Button'
import { Card } from '../components/Card'
import { Field, Select, TextArea, TextInput } from '../components/Field'
import { Modal } from '../components/Modal'
import { PdfViewerModal, type PdfViewerDocument } from '../components/PdfViewerModal'
import {
  BarChartIcon,
  BotSparkIcon,
  BriefcaseIcon,
  BuildingIcon,
  CheckIcon,
  CheckSquareIcon,
  DollarIcon,
  FileDocIcon,
  MailIcon,
  PhoneCallIcon,
  PlusIcon,
  TargetIcon,
  TrashIcon,
  UsersIcon,
} from '../components/icons'
import { PageFrame, PageHeading } from './PageFrame'
import { useI18n } from '../i18n/useI18n'
import { useToast } from '../components/toastContext'
import { createTask, updateSettings, useSettings } from '../services/store'
import { todayKey } from '../services/date'
import { createId, nowIso } from '../services/persistence/repository'
import { computeCompanyAnalytics, computeOkrProgress } from '../services/companyAnalytics'
import { generatePdfArtifact } from '../services/pdfGenerator'
import { composeDeviceEmail, dialPhoneNumber, sendWhatsappMessage } from '../services/deviceBridge'
import type {
  CompanyDecision,
  CompanyHubData,
  CompanyOkr,
  CompanyProject,
  CompanyProjectStatus,
  CompanyStage,
  CompanyTeamMember,
  CompanyTransaction,
} from '../types'

type CompanyTab = 'overview' | 'okrs' | 'projects' | 'finance' | 'team'

const DEFAULT_HUB: CompanyHubData = {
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
}

export function CompanyPage() {
  const settings = useSettings()
  const { language, formatNumber } = useI18n()
  const en = language === 'en'
  const { notify } = useToast()

  const hub: CompanyHubData = settings.companyHub ?? DEFAULT_HUB
  const analytics = useMemo(() => computeCompanyAnalytics(hub, todayKey()), [hub])
  const cur = hub.profile.currency || 'EGP'

  const [tab, setTab] = useState<CompanyTab>('overview')
  const [pdfDoc, setPdfDoc] = useState<PdfViewerDocument | null>(null)
  const [profileModal, setProfileModal] = useState(false)
  const [profileForm, setProfileForm] = useState(hub.profile)

  // OKR form
  const [okrTitle, setOkrTitle] = useState('')
  const [okrQuarter, setOkrQuarter] = useState('Q1')
  const [okrCategory, setOkrCategory] = useState<CompanyOkr['category']>('growth')
  const [okrOwner, setOkrOwner] = useState('')
  const [okrKrTitle, setOkrKrTitle] = useState('')
  const [okrKrTarget, setOkrKrTarget] = useState('100')
  const [okrKrUnit, setOkrKrUnit] = useState('%')

  // Project/Client form
  const [projName, setProjName] = useState('')
  const [projClient, setProjClient] = useState('')
  const [projStatus, setProjStatus] = useState<CompanyProjectStatus>('active')
  const [projValue, setProjValue] = useState('')
  const [projDeadline, setProjDeadline] = useState('')
  const [projPhone, setProjPhone] = useState('')
  const [projEmail, setProjEmail] = useState('')

  // Finance form
  const [txKind, setTxKind] = useState<'revenue' | 'expense'>('revenue')
  const [txAmount, setTxAmount] = useState('')
  const [txCategory, setTxCategory] = useState('Client Deal')
  const [txNote, setTxNote] = useState('')
  const [txDate, setTxDate] = useState(todayKey())

  // Team & Decisions forms
  const [memberName, setMemberName] = useState('')
  const [memberRole, setMemberRole] = useState('')
  const [memberPhone, setMemberPhone] = useState('')
  const [memberEmail, setMemberEmail] = useState('')
  const [decTitle, setDecTitle] = useState('')
  const [decRationale, setDecRationale] = useState('')

  const saveHub = async (next: CompanyHubData, toastText?: string) => {
    try {
      await updateSettings({ companyHub: next })
      if (toastText) notify(toastText, 'success')
    } catch (err) {
      notify(err instanceof Error ? err.message : (en ? 'Save failed' : 'فشل الحفظ'), 'danger')
    }
  }

  const saveProfile = async () => {
    await saveHub({ ...hub, profile: profileForm }, en ? 'Company profile updated!' : 'تم تحديث بيانات الشركة بنجاح!')
    setProfileModal(false)
  }

  const addOkr = async () => {
    if (!okrTitle.trim()) return
    const nextOkr: CompanyOkr = {
      id: createId('okr'),
      title: okrTitle.trim(),
      quarter: okrQuarter,
      category: okrCategory,
      priority: 'high',
      owner: okrOwner.trim(),
      targetDate: '',
      keyResults: okrKrTitle.trim()
        ? [{ id: createId('kr'), title: okrKrTitle.trim(), current: 0, target: Math.max(1, Number(okrKrTarget) || 100), unit: okrKrUnit || '%' }]
        : [],
      progress: 0,
      status: 'on_track',
      createdAt: nowIso(),
    }
    await saveHub({ ...hub, okrs: [nextOkr, ...hub.okrs] }, en ? 'Strategic OKR added!' : 'تمت إضافة الهدف الاستراتيجي!')
    setOkrTitle('')
    setOkrKrTitle('')
  }

  const updateOkrProgress = async (id: string, progress: number) => {
    const clamped = Math.max(0, Math.min(100, progress))
    const nextOkrs = hub.okrs.map((o) => {
      if (o.id !== id) return o
      const status: CompanyOkr['status'] = clamped >= 100 ? 'done' : o.status === 'done' ? 'on_track' : o.status
      const keyResults = o.keyResults.map((kr) => ({ ...kr, current: Math.round((clamped / 100) * kr.target) }))
      return { ...o, progress: clamped, status, keyResults }
    })
    await saveHub({ ...hub, okrs: nextOkrs })
  }

  const cycleOkrStatus = async (id: string) => {
    const order: CompanyOkr['status'][] = ['on_track', 'at_risk', 'done']
    const nextOkrs = hub.okrs.map((o) => {
      if (o.id !== id) return o
      const next = order[(order.indexOf(o.status) + 1) % order.length]
      return { ...o, status: next, progress: next === 'done' ? 100 : o.progress }
    })
    await saveHub({ ...hub, okrs: nextOkrs })
  }

  const pushToTasks = async (title: string, description: string, dueDate = todayKey()) => {
    await createTask({
      title: `[${hub.profile.name || (en ? 'Company' : 'شركتي')}] ${title}`.slice(0, 120),
      description,
      subjectId: null,
      dueDate: dueDate || todayKey(),
      dueTime: '',
      priority: 'high',
      category: 'other',
      estimatedMinutes: 45,
    })
    notify(en ? 'Pushed to My Tasks!' : 'تمت إضافته مباشرة إلى قائمة المهام!', 'success')
  }

  const addProject = async () => {
    if (!projName.trim()) return
    const nextProj: CompanyProject = {
      id: createId('proj'),
      name: projName.trim(),
      client: projClient.trim(),
      status: projStatus,
      value: Math.max(0, Number(projValue) || 0),
      progress: projStatus === 'delivered' ? 100 : 15,
      deadline: projDeadline,
      contactPhone: projPhone.trim(),
      contactEmail: projEmail.trim(),
      notes: '',
      createdAt: nowIso(),
    }
    await saveHub({ ...hub, projects: [nextProj, ...hub.projects] }, en ? 'Project added to pipeline!' : 'تمت إضافة المشروع/العميل بنجاح!')
    setProjName('')
    setProjClient('')
    setProjValue('')
    setProjPhone('')
    setProjEmail('')
  }

  const addTransaction = async () => {
    const amt = Number(txAmount)
    if (!Number.isFinite(amt) || amt <= 0) return
    const nextTx: CompanyTransaction = {
      id: createId('ctx'),
      kind: txKind,
      amount: amt,
      category: txCategory.trim() || (txKind === 'revenue' ? 'Revenue' : 'Operations'),
      note: txNote.trim(),
      date: txDate || todayKey(),
      createdAt: nowIso(),
    }
    await saveHub({ ...hub, transactions: [nextTx, ...hub.transactions] }, en ? 'Financial entry logged!' : 'تم تسجيل المعاملة المالية!')
    setTxAmount('')
    setTxNote('')
  }

  const addTeamMember = async () => {
    if (!memberName.trim()) return
    const next: CompanyTeamMember = {
      id: createId('tm'),
      name: memberName.trim(),
      role: memberRole.trim(),
      phone: memberPhone.trim(),
      email: memberEmail.trim(),
    }
    await saveHub({ ...hub, team: [...hub.team, next] }, en ? 'Team member added!' : 'تمت إضافة عضو الفريق!')
    setMemberName('')
    setMemberRole('')
    setMemberPhone('')
    setMemberEmail('')
  }

  const addDecision = async () => {
    if (!decTitle.trim()) return
    const next: CompanyDecision = {
      id: createId('dec'),
      title: decTitle.trim(),
      rationale: decRationale.trim(),
      status: 'decided',
      date: todayKey(),
    }
    await saveHub({ ...hub, decisions: [next, ...hub.decisions] }, en ? 'Decision logged!' : 'تم توثيق القرار الاستراتيجي!')
    setDecTitle('')
    setDecRationale('')
  }

  const openCompanyPdf = () => {
    const compName = hub.profile.name || (en ? 'My Company' : 'شركتي')
    const md = [
      `## ${compName} — ${en ? 'Executive Overview' : 'الملخص التنفيذي'}`,
      hub.profile.vision ? `> ${hub.profile.vision}` : '',
      `| ${en ? 'Metric' : 'المؤشر'} | ${en ? 'Value' : 'القيمة'} |`,
      `| --- | --- |`,
      `| ${en ? 'Company Health Score' : 'مؤشر صحة الشركة'} | ${analytics.healthScore} / 100 |`,
      `| ${en ? 'Total Revenue' : 'إجمالي الإيرادات'} | ${analytics.totalRevenue.toLocaleString()} ${cur} |`,
      `| ${en ? 'Total Expenses' : 'إجمالي المصروفات'} | ${analytics.totalExpense.toLocaleString()} ${cur} |`,
      `| ${en ? 'Net Profit' : 'صافي الربح'} | ${analytics.netProfit.toLocaleString()} ${cur} (${analytics.profitMarginPct}%) |`,
      `| ${en ? 'OKR Progress' : 'تقدم الأهداف (OKRs)'} | ${analytics.okrAvgProgress}% (${analytics.okrsDone}/${analytics.okrsTotal}) |`,
      `| ${en ? 'Active Pipeline' : 'المشاريع النشطة'} | ${analytics.activePipelineValue.toLocaleString()} ${cur} |`,
      '',
      `## ${en ? 'Strategic Objectives & OKRs' : 'الأهداف الاستراتيجية (OKRs)'}`,
      ...(hub.okrs.length > 0
        ? hub.okrs.map((o) => `- **${o.title}** (${o.quarter} · ${computeOkrProgress(o)}% · ${o.status})`)
        : [`- ${en ? 'No OKRs recorded yet.' : 'لم تُضف أهداف بعد.'}`]),
      '',
      `## ${en ? 'Projects & Clients Pipeline' : 'المشاريع والعملاء'}`,
      ...(hub.projects.length > 0
        ? hub.projects.map((p) => `- **${p.name}** (${p.client || 'Internal'}) — ${p.status.toUpperCase()} · ${p.value.toLocaleString()} ${cur} · ${p.progress}%`)
        : [`- ${en ? 'No projects recorded yet.' : 'لم تُضف مشاريع بعد.'}`]),
    ].filter(Boolean).join('\n')

    const art = generatePdfArtifact({
      title: `${compName} — ${en ? 'Executive Report' : 'التقرير التنفيذي'}`,
      content: md,
      filename: `${compName.replace(/[^\w\u0600-\u06FF-]+/g, '-')}-executive-report.pdf`,
    })
    setPdfDoc({
      title: art.title,
      filename: art.filename,
      sizeBytes: art.sizeBytes,
      previewPages: art.previewPages,
      sourceMarkdown: art.sourceMarkdown,
      artifact: art,
    })
  }

  const maxChartVal = Math.max(100, ...analytics.monthlySeries.flatMap((m) => [m.revenue, m.expense]))

  const tabs: Array<{ id: CompanyTab; label: string }> = [
    { id: 'overview', label: en ? 'Overview & Analytics' : 'التحليلات والملخص' },
    { id: 'okrs', label: en ? `Goals & OKRs (${hub.okrs.length})` : `الأهداف والـ OKRs (${hub.okrs.length})` },
    { id: 'projects', label: en ? `Projects & Clients (${hub.projects.length})` : `المشاريع والعملاء (${hub.projects.length})` },
    { id: 'finance', label: en ? `Financials (${hub.transactions.length})` : `المالية والإيرادات (${hub.transactions.length})` },
    { id: 'team', label: en ? `Team & Decisions (${hub.team.length})` : `الفريق والقرارات (${hub.team.length})` },
  ]

  const stageLabel: Record<CompanyStage, string> = {
    idea: en ? 'Idea Stage' : 'مرحلة الفكرة',
    mvp: en ? 'MVP Build' : 'بناء الـ MVP',
    traction: en ? 'Early Traction' : 'انطلاقة أولى',
    growth: en ? 'Growth' : 'مرحلة النمو',
    scale: en ? 'Scale-Up' : 'التوسع',
  }

  return (
    <PageFrame className="page-stack company-hub">
      <PageHeading
        eyebrow={en ? 'Founder Executive Command Center' : 'مركز إدارة شركتك ومشاريعك'}
        title={hub.profile.name || (en ? 'My Company Hub' : 'شركتي وأهدافي')}
        subtitle={hub.profile.tagline || (en ? 'Strategy, OKRs, Clients Pipeline, Revenue Analytics & CEO AI Advisor in one connected workspace.' : 'أهداف الشركة (OKRs)، العملاء والمشاريع، الإيرادات والمصروفات، التحليلات، ومستشار الـ AI في مكان واحد.')}
        action={
          <div className="row row--wrap" style={{ gap: 8 }}>
            <Button
              size="sm"
              variant="secondary"
              leadingIcon={<BuildingIcon size={15} />}
              onClick={() => { setProfileForm(hub.profile); setProfileModal(true) }}
            >
              {en ? 'Company Setup' : 'بيانات الشركة'}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              leadingIcon={<BotSparkIcon size={15} />}
              onClick={() => window.dispatchEvent(new CustomEvent('alhelm:open-ai', {
                detail: {
                  prompt: en
                    ? 'Act as my startup CEO advisor. Inspect my company overview (get_company_overview), evaluate my OKRs, revenue, expenses, and pipeline, show a chart, and give me a concrete 30-day growth action plan.'
                    : 'اشتغل معايا كمستشار أعمال وCEO. افحص بيانات شركتي (get_company_overview) وحلل الأهداف والـ OKRs والإيرادات والمصروفات والمشاريع، واعرض رسم بياني وخطوات عملية للنمو خلال 30 يوم.',
                },
              }))}
            >
              {en ? 'CEO AI Advisor' : 'مستشار AI للشركة'}
            </Button>
            <Button size="sm" variant="primary" leadingIcon={<FileDocIcon size={15} />} onClick={openCompanyPdf}>
              {en ? 'Executive PDF' : 'تقرير PDF'}
            </Button>
          </div>
        }
      />

      {/* Company Identity Banner */}
      <Card className="company-banner">
        <div className="company-banner__main">
          <div className="company-banner__logo">
            <BuildingIcon size={24} />
          </div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="row row--wrap" style={{ gap: 8, alignItems: 'center' }}>
              <strong style={{ fontSize: '1.08rem' }}>{hub.profile.name || (en ? 'Set your company name' : 'اضبط اسم شركتك')}</strong>
              <span className="company-stage-pill">{stageLabel[hub.profile.stage]}</span>
              <span className="company-stage-pill company-stage-pill--soft">{hub.profile.industry}</span>
            </div>
            {hub.profile.vision && <p className="t-xs t-muted" style={{ marginTop: 4 }}>{hub.profile.vision}</p>}
          </div>
          <div className="company-health-badge">
            <span className="company-health-badge__val">{formatNumber(analytics.healthScore)}</span>
            <span className="company-health-badge__lbl">{en ? 'Health / 100' : 'صحة الشركة'}</span>
          </div>
        </div>
      </Card>

      {/* Navigation Tabs */}
      <div className="tools-tabs" role="tablist" aria-label={en ? 'Company sections' : 'أقسام الشركة'}>
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            className={`tools-tab ${tab === item.id ? 'tools-tab--active' : ''}`}
            onClick={() => setTab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* TAB 1: EXECUTIVE ANALYTICS & OVERVIEW */}
      {tab === 'overview' && (
        <div className="page-stack">
          <section className="pro-kpi-grid">
            <div className="pro-kpi-card">
              <div className="pro-kpi-head">
                <span className="pro-kpi-label">{en ? 'This Month Revenue' : 'إيرادات هذا الشهر'}</span>
                <span className={`pro-kpi-delta ${analytics.targetAchievementPct >= 75 ? 'pro-kpi-delta--up' : 'pro-kpi-delta--flat'}`}>
                  {analytics.targetAchievementPct}%
                </span>
              </div>
              <div className="pro-kpi-val" dir="ltr" style={{ textAlign: 'start' }}>
                {analytics.thisMonthRevenue.toLocaleString()} <span className="t-xs t-muted">{cur}</span>
              </div>
              <div className="pro-kpi-sub">
                {en ? `Target: ${hub.profile.monthlyRevenueTarget.toLocaleString()} ${cur}` : `الهدف الشهري: ${hub.profile.monthlyRevenueTarget.toLocaleString()} ${cur}`}
              </div>
            </div>

            <div className="pro-kpi-card">
              <div className="pro-kpi-head">
                <span className="pro-kpi-label">{en ? 'Net Profit & Margin' : 'صافي الربح والهامش'}</span>
                <span className={`pro-kpi-delta ${analytics.netProfit >= 0 ? 'pro-kpi-delta--up' : 'pro-kpi-delta--down'}`}>
                  {analytics.profitMarginPct}%
                </span>
              </div>
              <div className="pro-kpi-val" dir="ltr" style={{ textAlign: 'start' }}>
                {analytics.netProfit.toLocaleString()} <span className="t-xs t-muted">{cur}</span>
              </div>
              <div className="pro-kpi-sub">
                {analytics.runwayMonths !== null
                  ? (en ? `Est. Runway: ${analytics.runwayMonths} mo` : `الاستدامة المتوقعة: ${analytics.runwayMonths} شهر`)
                  : (en ? `Total Revenue: ${analytics.totalRevenue.toLocaleString()} ${cur}` : `إجمالي الإيراد: ${analytics.totalRevenue.toLocaleString()} ${cur}`)}
              </div>
            </div>

            <div className="pro-kpi-card">
              <div className="pro-kpi-head">
                <span className="pro-kpi-label">{en ? 'OKR Goal Execution' : 'إنجاز الأهداف (OKRs)'}</span>
                <span className="pro-kpi-delta pro-kpi-delta--up">{analytics.okrsDone}/{analytics.okrsTotal}</span>
              </div>
              <div className="pro-kpi-val">{analytics.okrAvgProgress}%</div>
              <div className="pro-kpi-sub">
                {analytics.okrsAtRisk > 0
                  ? (en ? `${analytics.okrsAtRisk} at risk` : `${analytics.okrsAtRisk} هدف يحتاج متابعة`)
                  : (en ? 'All objectives tracked' : 'كل الأهداف على المسار')}
              </div>
            </div>

            <div className="pro-kpi-card">
              <div className="pro-kpi-head">
                <span className="pro-kpi-label">{en ? 'Active Pipeline Value' : 'قيمة المشاريع النشطة'}</span>
                <span className="pro-kpi-delta pro-kpi-delta--up">{hub.projects.length}</span>
              </div>
              <div className="pro-kpi-val" dir="ltr" style={{ textAlign: 'start' }}>
                {analytics.activePipelineValue.toLocaleString()} <span className="t-xs t-muted">{cur}</span>
              </div>
              <div className="pro-kpi-sub">
                {en ? `Delivered: ${analytics.deliveredValue.toLocaleString()} ${cur}` : `تم تسليمه: ${analytics.deliveredValue.toLocaleString()} ${cur}`}
              </div>
            </div>
          </section>

          <div className="grid grid--2">
            {/* Revenue vs Expense 6-Month SVG Bar Chart */}
            <Card>
              <div className="row row--between" style={{ marginBottom: 10 }}>
                <h2 className="section-head__title" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <BarChartIcon size={17} />
                  <span>{en ? '6-Month Revenue vs Expenses' : 'الإيرادات مقابل المصروفات (6 شهور)'}</span>
                </h2>
                <span className="t-xs t-muted">{cur}</span>
              </div>
              <svg viewBox="0 0 460 190" className="ai-chart-svg" role="img" aria-label={en ? 'Revenue vs Expense chart' : 'مخطط الإيرادات والمصروفات'}>
                <line x1="20" y1="154" x2="440" y2="154" stroke="var(--line-strong)" strokeWidth="1" />
                {analytics.monthlySeries.map((pt, i) => {
                  const slot = 420 / analytics.monthlySeries.length
                  const baseX = 20 + i * slot + slot * 0.16
                  const barW = Math.min(20, slot * 0.3)
                  const revH = Math.max(3, (pt.revenue / maxChartVal) * 124)
                  const expH = Math.max(3, (pt.expense / maxChartVal) * 124)
                  return (
                    <g key={pt.month}>
                      <rect x={baseX} y={154 - revH} width={barW} height={revH} rx="4" fill="var(--success)" opacity="0.92" />
                      <rect x={baseX + barW + 4} y={154 - expH} width={barW} height={expH} rx="4" fill="var(--danger)" opacity="0.82" />
                      <text x={baseX + barW + 2} y="174" textAnchor="middle" fontSize="10.5" fill="var(--ink-3)">
                        {pt.label}
                      </text>
                    </g>
                  )
                })}
              </svg>
              <div className="row" style={{ gap: 14, marginTop: 8 }}>
                <span className="t-xs" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <i style={{ width: 9, height: 9, borderRadius: 2, background: 'var(--success)' }} />
                  {en ? 'Revenue' : 'الإيرادات'}
                </span>
                <span className="t-xs" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <i style={{ width: 9, height: 9, borderRadius: 2, background: 'var(--danger)' }} />
                  {en ? 'Expenses' : 'المصروفات'}
                </span>
              </div>
            </Card>

            {/* Pipeline Breakdown & Smart Executive Insights */}
            <Card>
              <h2 className="section-head__title" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginBottom: 10 }}>
                <BriefcaseIcon size={17} />
                <span>{en ? 'Pipeline & Strategic Insights' : 'توزيع المشاريع والرؤى الذكية'}</span>
              </h2>
              <div className="company-pipeline-strip">
                {([
                  { key: 'lead', en: 'Leads', ar: 'فرص جديدة' },
                  { key: 'active', en: 'Active', ar: 'قيد التنفيذ' },
                  { key: 'review', en: 'Review', ar: 'مراجعة' },
                  { key: 'delivered', en: 'Delivered', ar: 'مُسلّم' },
                ] as Array<{ key: CompanyProjectStatus; en: string; ar: string }>).map((st) => (
                  <div key={st.key} className="company-stage-box">
                    <strong>{analytics.projectsByStatus[st.key]}</strong>
                    <span>{en ? st.en : st.ar}</span>
                  </div>
                ))}
              </div>
              <div className="pro-insights-grid" style={{ marginTop: 12 }}>
                {analytics.insights.length > 0 ? analytics.insights.map((ins, idx) => (
                  <div key={idx} className={`pro-insight-pill pro-insight-pill--${ins.tone}`}>
                    {en ? ins.en : ins.ar}
                  </div>
                )) : (
                  <div className="pro-insight-pill pro-insight-pill--info">
                    {en
                      ? 'Add your first OKR, active client project, or revenue entry to unlock live executive analytics!'
                      : 'أضف أول هدف استراتيجي أو مشروع عميل أو معاملة إيراد لتفعيل التحليلات التنفيذية الفورية!'}
                  </div>
                )}
              </div>
            </Card>
          </div>
        </div>
      )}

      {/* TAB 2: STRATEGIC GOALS & OKRs */}
      {tab === 'okrs' && (
        <div className="page-stack">
          <Card>
            <h2 className="section-head__title" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <TargetIcon size={17} />
              <span>{en ? 'Add Company Objective & Key Result (OKR)' : 'إضافة هدف استراتيجي للشركة (OKR)'}</span>
            </h2>
            <div className="form-grid" style={{ marginTop: 10 }}>
              <Field label={en ? 'Objective Title' : 'الهدف الاستراتيجي'} className="form-grid__full">
                <TextInput value={okrTitle} onChange={(e) => setOkrTitle(e.target.value)} placeholder={en ? 'e.g., Launch SaaS v1 and reach 100 paying clients' : 'مثلاً: إطلاق النسخة الأولى والوصول لـ 100 عميل'} />
              </Field>
              <Field label={en ? 'Quarter' : 'الربع السنوي'}>
                <Select value={okrQuarter} onChange={(e) => setOkrQuarter(e.target.value)}>
                  <option value="Q1">Q1</option>
                  <option value="Q2">Q2</option>
                  <option value="Q3">Q3</option>
                  <option value="Q4">Q4</option>
                </Select>
              </Field>
              <Field label={en ? 'Department / Focus' : 'المجال'}>
                <Select value={okrCategory} onChange={(e) => setOkrCategory(e.target.value as CompanyOkr['category'])}>
                  <option value="product">{en ? 'Product / Tech' : 'المنتج والتقنية'}</option>
                  <option value="growth">{en ? 'Growth & Marketing' : 'النمو والتسويق'}</option>
                  <option value="revenue">{en ? 'Sales & Revenue' : 'المبيعات والإيرادات'}</option>
                  <option value="team">{en ? 'Team & Hiring' : 'الفريق والتوظيف'}</option>
                  <option value="ops">{en ? 'Operations' : 'العمليات'}</option>
                </Select>
              </Field>
              <Field label={en ? 'Key Result (Optional)' : 'نتيجة قياسية (اختياري)'}>
                <TextInput value={okrKrTitle} onChange={(e) => setOkrKrTitle(e.target.value)} placeholder={en ? 'e.g., Paying subscribers' : 'مثلاً: عدد العملاء المشتركين'} />
              </Field>
              <Field label={en ? 'Target Number & Unit' : 'الرقم المستهدف والوحدة'}>
                <div className="row" style={{ gap: 6 }}>
                  <TextInput type="number" value={okrKrTarget} onChange={(e) => setOkrKrTarget(e.target.value)} placeholder="100" />
                  <TextInput value={okrKrUnit} onChange={(e) => setOkrKrUnit(e.target.value)} placeholder="%" style={{ maxWidth: 80 }} />
                </div>
              </Field>
              <Field label={en ? 'Owner (Optional)' : 'المسؤول'}>
                <TextInput value={okrOwner} onChange={(e) => setOkrOwner(e.target.value)} placeholder={en ? 'Founder / Tech Lead' : 'المؤسس / قائد الفريق'} />
              </Field>
            </div>
            <div className="row row--end" style={{ marginTop: 10 }}>
              <Button variant="primary" leadingIcon={<PlusIcon size={15} />} onClick={() => { void addOkr() }}>
                {en ? 'Add OKR' : 'إضافة الهدف'}
              </Button>
            </div>
          </Card>

          <div className="page-stack">
            {hub.okrs.map((okr) => {
              const pct = computeOkrProgress(okr)
              return (
                <Card key={okr.id} className="company-okr-card">
                  <div className="row row--between row--wrap" style={{ gap: 8 }}>
                    <div>
                      <div className="row row--wrap" style={{ gap: 6, alignItems: 'center' }}>
                        <span className="company-stage-pill">{okr.quarter}</span>
                        <span className="company-stage-pill company-stage-pill--soft">{okr.category}</span>
                        <button type="button" className={`company-status-pill company-status-pill--${okr.status}`} onClick={() => { void cycleOkrStatus(okr.id) }}>
                          {okr.status === 'done' ? (en ? 'Done' : 'مكتمل') : okr.status === 'at_risk' ? (en ? 'At Risk' : 'في خطر') : (en ? 'On Track' : 'على المسار')}
                        </button>
                      </div>
                      <h3 style={{ margin: '6px 0 2px', fontSize: '1rem' }}>{okr.title}</h3>
                      {okr.owner && <p className="t-xs t-muted">{en ? 'Owner' : 'المسؤول'}: {okr.owner}</p>}
                    </div>
                    <div className="row" style={{ gap: 6 }}>
                      <Button size="sm" variant="secondary" leadingIcon={<CheckSquareIcon size={14} />} onClick={() => { void pushToTasks(okr.title, `Company OKR (${okr.quarter})`) }}>
                        {en ? 'Push to Tasks' : 'أضف للمهام'}
                      </Button>
                      <button
                        type="button"
                        className="ai-hdr-btn"
                        aria-label={en ? 'Delete OKR' : 'حذف'}
                        onClick={() => { void saveHub({ ...hub, okrs: hub.okrs.filter((x) => x.id !== okr.id) }) }}
                      >
                        <TrashIcon size={15} />
                      </button>
                    </div>
                  </div>
                  <div className="company-okr-slider">
                    <div className="budget-bar" style={{ flex: 1 }}>
                      <div className="budget-bar__fill" style={{ width: `${pct}%` }} />
                    </div>
                    <strong style={{ minWidth: 42, textAlign: 'end' }}>{pct}%</strong>
                  </div>
                  <div className="row row--wrap" style={{ gap: 6, marginTop: 8 }}>
                    {[0, 25, 50, 75, 100].map((v) => (
                      <Button key={v} size="sm" variant={pct === v ? 'primary' : 'ghost'} onClick={() => { void updateOkrProgress(okr.id, v) }}>
                        {v}%
                      </Button>
                    ))}
                  </div>
                </Card>
              )
            })}
            {hub.okrs.length === 0 && (
              <Card><p className="t-sm t-muted">{en ? 'No company goals yet. Add your first OKR above!' : 'لا توجد أهداف مضافة بعد. أضف أول هدف استراتيجي بالأعلى!'}</p></Card>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: PROJECTS & CLIENTS PIPELINE */}
      {tab === 'projects' && (
        <div className="page-stack">
          <Card>
            <h2 className="section-head__title" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <BriefcaseIcon size={17} />
              <span>{en ? 'Add Project or Client Deal' : 'إضافة مشروع أو عميل جديد'}</span>
            </h2>
            <div className="form-grid" style={{ marginTop: 10 }}>
              <Field label={en ? 'Project / Product Name' : 'اسم المشروع / المنتج'}>
                <TextInput value={projName} onChange={(e) => setProjName(e.target.value)} placeholder={en ? 'e.g., E-Commerce Mobile App' : 'مثلاً: تطبيق متجر إلكتروني'} />
              </Field>
              <Field label={en ? 'Client / Stakeholder' : 'العميل / الجهة'}>
                <TextInput value={projClient} onChange={(e) => setProjClient(e.target.value)} placeholder={en ? 'Client name or Internal' : 'اسم العميل أو منتج داخلي'} />
              </Field>
              <Field label={en ? 'Pipeline Stage' : 'مرحلة المشروع'}>
                <Select value={projStatus} onChange={(e) => setProjStatus(e.target.value as CompanyProjectStatus)}>
                  <option value="lead">{en ? 'Lead / Proposal' : 'فرصة / عرض سعر'}</option>
                  <option value="active">{en ? 'Active Build' : 'قيد التنفيذ'}</option>
                  <option value="review">{en ? 'Client Review' : 'مراجعة العميل'}</option>
                  <option value="delivered">{en ? 'Delivered' : 'تم التسليم'}</option>
                </Select>
              </Field>
              <Field label={`${en ? 'Contract / Budget Value' : 'قيمة المشروع'} (${cur})`}>
                <TextInput type="number" min={0} value={projValue} onChange={(e) => setProjValue(e.target.value)} placeholder="25000" />
              </Field>
              <Field label={en ? 'Deadline' : 'موعد التسليم'}>
                <TextInput type="date" value={projDeadline} onChange={(e) => setProjDeadline(e.target.value)} />
              </Field>
              <Field label={en ? 'Client Phone / Email' : 'رقم / إيميل العميل'}>
                <div className="row" style={{ gap: 6 }}>
                  <TextInput value={projPhone} onChange={(e) => setProjPhone(e.target.value)} placeholder="+20..." />
                  <TextInput value={projEmail} onChange={(e) => setProjEmail(e.target.value)} placeholder="client@..." />
                </div>
              </Field>
            </div>
            <div className="row row--end" style={{ marginTop: 10 }}>
              <Button variant="primary" leadingIcon={<PlusIcon size={15} />} onClick={() => { void addProject() }}>
                {en ? 'Add Project' : 'إضافة المشروع'}
              </Button>
            </div>
          </Card>

          <div className="grid grid--2">
            {hub.projects.map((p) => (
              <Card key={p.id}>
                <div className="row row--between" style={{ gap: 8 }}>
                  <div>
                    <h3 style={{ margin: 0, fontSize: '1rem' }}>{p.name}</h3>
                    <p className="t-xs t-muted" style={{ marginTop: 2 }}>
                      {p.client || (en ? 'Internal Product' : 'منتج داخلي')} {p.deadline ? `· ${p.deadline}` : ''}
                    </p>
                  </div>
                  <strong style={{ color: 'var(--clay-strong)', whiteSpace: 'nowrap' }}>
                    {p.value.toLocaleString()} {cur}
                  </strong>
                </div>
                <div className="row row--wrap" style={{ gap: 6, marginTop: 10 }}>
                  {(['lead', 'active', 'review', 'delivered'] as CompanyProjectStatus[]).map((st) => (
                    <button
                      key={st}
                      type="button"
                      className={`company-stage-pill ${p.status === st ? '' : 'company-stage-pill--soft'}`}
                      onClick={() => {
                        const next = hub.projects.map((item) => (item.id === p.id ? { ...item, status: st, progress: st === 'delivered' ? 100 : item.progress } : item))
                        void saveHub({ ...hub, projects: next })
                      }}
                    >
                      {st}
                    </button>
                  ))}
                </div>
                <div className="row row--wrap" style={{ gap: 6, marginTop: 12 }}>
                  <Button size="sm" variant="secondary" leadingIcon={<CheckSquareIcon size={13} />} onClick={() => { void pushToTasks(`Deliver: ${p.name}`, `Client: ${p.client}`, p.deadline) }}>
                    {en ? 'Create Task' : 'مهمة'}
                  </Button>
                  {p.contactPhone && (
                    <>
                      <Button size="sm" variant="ghost" leadingIcon={<PhoneCallIcon size={13} />} onClick={() => { void dialPhoneNumber(p.contactPhone!, false) }}>
                        {en ? 'Call' : 'اتصال'}
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => { void sendWhatsappMessage(p.contactPhone!, `Hello ${p.client}, update on ${p.name}`) }}>
                        WhatsApp
                      </Button>
                    </>
                  )}
                  {p.contactEmail && (
                    <Button size="sm" variant="ghost" leadingIcon={<MailIcon size={13} />} onClick={() => { void composeDeviceEmail({ to: p.contactEmail!, subject: p.name }) }}>
                      Email
                    </Button>
                  )}
                  <button
                    type="button"
                    className="ai-hdr-btn"
                    style={{ marginInlineStart: 'auto' }}
                    aria-label={en ? 'Delete project' : 'حذف'}
                    onClick={() => { void saveHub({ ...hub, projects: hub.projects.filter((x) => x.id !== p.id) }) }}
                  >
                    <TrashIcon size={14} />
                  </button>
                </div>
              </Card>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: FINANCIALS & REVENUE */}
      {tab === 'finance' && (
        <div className="page-stack">
          <Card>
            <h2 className="section-head__title" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <DollarIcon size={17} />
              <span>{en ? 'Log Revenue or Business Expense' : 'تسجيل إيراد أو مصروف للشركة'}</span>
            </h2>
            <div className="form-grid" style={{ marginTop: 10 }}>
              <Field label={en ? 'Type' : 'النوع'}>
                <Select value={txKind} onChange={(e) => setTxKind(e.target.value as 'revenue' | 'expense')}>
                  <option value="revenue">{en ? 'Revenue / Income (+)' : 'إيراد / دخل (+)'}</option>
                  <option value="expense">{en ? 'Expense / Cost (-)' : 'مصروف / تكلفة (-)'}</option>
                </Select>
              </Field>
              <Field label={`${en ? 'Amount' : 'المبلغ'} (${cur})`}>
                <TextInput type="number" min={1} value={txAmount} onChange={(e) => setTxAmount(e.target.value)} placeholder="15000" />
              </Field>
              <Field label={en ? 'Category' : 'التصنيف'}>
                <TextInput value={txCategory} onChange={(e) => setTxCategory(e.target.value)} placeholder={en ? 'Client Deal / SaaS / Ads / Servers' : 'مشروع عميل / اشتراكات / إعلانات / سيرفرات'} />
              </Field>
              <Field label={en ? 'Date' : 'التاريخ'}>
                <TextInput type="date" value={txDate} onChange={(e) => setTxDate(e.target.value)} />
              </Field>
              <Field label={en ? 'Note' : 'تفاصيل'} className="form-grid__full">
                <TextInput value={txNote} onChange={(e) => setTxNote(e.target.value)} placeholder={en ? 'Invoice or description…' : 'رقم الفاتورة أو وصف المعاملة…'} />
              </Field>
            </div>
            <div className="row row--end" style={{ marginTop: 10 }}>
              <Button variant="primary" leadingIcon={<PlusIcon size={15} />} onClick={() => { void addTransaction() }}>
                {en ? 'Record Entry' : 'تسجيل المعاملة'}
              </Button>
            </div>
          </Card>

          <Card>
            <h3 className="section-head__title" style={{ marginBottom: 10 }}>
              {en ? 'Financial Ledger' : 'سجل المعاملات المالية'}
            </h3>
            {hub.transactions.length === 0 ? (
              <p className="t-sm t-muted">{en ? 'No transactions recorded yet.' : 'لم تُسجل معاملات مالية بعد.'}</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {hub.transactions.map((tx) => (
                  <div key={tx.id} className="pro-deadline-item">
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 'var(--t-sm)' }}>{tx.category} {tx.note ? `— ${tx.note}` : ''}</div>
                      <div className="t-xs t-muted">{tx.date}</div>
                    </div>
                    <div className="row" style={{ gap: 8 }}>
                      <strong style={{ color: tx.kind === 'revenue' ? 'var(--success)' : 'var(--danger)' }}>
                        {tx.kind === 'revenue' ? '+' : '-'}{tx.amount.toLocaleString()} {cur}
                      </strong>
                      <button
                        type="button"
                        className="ai-hdr-btn"
                        aria-label={en ? 'Delete transaction' : 'حذف'}
                        onClick={() => { void saveHub({ ...hub, transactions: hub.transactions.filter((x) => x.id !== tx.id) }) }}
                      >
                        <TrashIcon size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* TAB 5: TEAM & DECISIONS */}
      {tab === 'team' && (
        <div className="grid grid--2">
          <Card>
            <h2 className="section-head__title" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <UsersIcon size={17} />
              <span>{en ? 'Team, Partners & Key Contacts' : 'الفريق والشركاء وجهات الاتصال'}</span>
            </h2>
            <div className="form-grid" style={{ marginTop: 10 }}>
              <Field label={en ? 'Name' : 'الاسم'}>
                <TextInput value={memberName} onChange={(e) => setMemberName(e.target.value)} placeholder={en ? 'Full name' : 'الاسم'} />
              </Field>
              <Field label={en ? 'Role' : 'الدور الوظيفي'}>
                <TextInput value={memberRole} onChange={(e) => setMemberRole(e.target.value)} placeholder={en ? 'CTO / Designer / Partner' : 'مطور / مصمم / شريك'} />
              </Field>
              <Field label={en ? 'Phone' : 'الهاتف'}>
                <TextInput value={memberPhone} onChange={(e) => setMemberPhone(e.target.value)} placeholder="+20..." />
              </Field>
              <Field label={en ? 'Email' : 'الإيميل'}>
                <TextInput value={memberEmail} onChange={(e) => setMemberEmail(e.target.value)} placeholder="name@company.com" />
              </Field>
            </div>
            <div className="row row--end" style={{ marginTop: 10 }}>
              <Button size="sm" variant="primary" leadingIcon={<PlusIcon size={14} />} onClick={() => { void addTeamMember() }}>
                {en ? 'Add Member' : 'إضافة عضو'}
              </Button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 12 }}>
              {hub.team.map((m) => (
                <div key={m.id} className="pro-deadline-item">
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 'var(--t-sm)' }}>{m.name}</div>
                    <div className="t-xs t-muted">{m.role}</div>
                  </div>
                  <div className="row" style={{ gap: 4 }}>
                    {m.phone && (
                      <Button size="sm" variant="ghost" leadingIcon={<PhoneCallIcon size={13} />} onClick={() => { void dialPhoneNumber(m.phone!, false) }}>
                        {en ? 'Call' : 'اتصال'}
                      </Button>
                    )}
                    {m.email && (
                      <Button size="sm" variant="ghost" leadingIcon={<MailIcon size={13} />} onClick={() => { void composeDeviceEmail({ to: m.email! }) }}>
                        Mail
                      </Button>
                    )}
                    <button
                      type="button"
                      className="ai-hdr-btn"
                      onClick={() => { void saveHub({ ...hub, team: hub.team.filter((x) => x.id !== m.id) }) }}
                    >
                      <TrashIcon size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </Card>

          <Card>
            <h2 className="section-head__title" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <CheckIcon size={17} />
              <span>{en ? 'Strategic Decisions Log' : 'سجل القرارات الاستراتيجية'}</span>
            </h2>
            <div className="form-grid" style={{ marginTop: 10 }}>
              <Field label={en ? 'Decision' : 'القرار'} className="form-grid__full">
                <TextInput value={decTitle} onChange={(e) => setDecTitle(e.target.value)} placeholder={en ? 'e.g., Focus Q1 on B2B subscriptions' : 'مثلاً: التركيز في الربع الأول على باقات الشركات'} />
              </Field>
              <Field label={en ? 'Rationale / Context' : 'السبب والتفاصيل'} className="form-grid__full">
                <TextArea rows={3} value={decRationale} onChange={(e) => setDecRationale(e.target.value)} placeholder={en ? 'Why we made this call…' : 'ليه أخدنا القرار ده…'} />
              </Field>
            </div>
            <div className="row row--end" style={{ marginTop: 10 }}>
              <Button size="sm" variant="primary" leadingIcon={<PlusIcon size={14} />} onClick={() => { void addDecision() }}>
                {en ? 'Log Decision' : 'توثيق القرار'}
              </Button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 12 }}>
              {hub.decisions.map((d) => (
                <div key={d.id} className="pro-deadline-item" style={{ alignItems: 'flex-start' }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 'var(--t-sm)' }}>{d.title}</div>
                    {d.rationale && <div className="t-xs t-muted" style={{ marginTop: 2 }}>{d.rationale}</div>}
                    <div className="t-xs t-muted" style={{ marginTop: 2 }}>{d.date}</div>
                  </div>
                  <button
                    type="button"
                    className="ai-hdr-btn"
                    onClick={() => { void saveHub({ ...hub, decisions: hub.decisions.filter((x) => x.id !== d.id) }) }}
                  >
                    <TrashIcon size={14} />
                  </button>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {/* Company Profile Modal */}
      <Modal
        open={profileModal}
        onClose={() => setProfileModal(false)}
        title={en ? 'Company Identity & Financial Targets' : 'هوية الشركة والأهداف المالية'}
        footer={
          <>
            <Button variant="ghost" onClick={() => setProfileModal(false)}>{en ? 'Cancel' : 'إلغاء'}</Button>
            <Button variant="primary" onClick={() => { void saveProfile() }}>{en ? 'Save Company' : 'حفظ البيانات'}</Button>
          </>
        }
      >
        <div className="form-grid">
          <Field label={en ? 'Company Name' : 'اسم الشركة'} className="form-grid__full">
            <TextInput value={profileForm.name} onChange={(e) => setProfileForm({ ...profileForm, name: e.target.value })} placeholder={en ? 'e.g., NovaTech Labs' : 'مثلاً: شركة التطوير الذكي'} />
          </Field>
          <Field label={en ? 'Tagline' : 'الشعار المختصر'} className="form-grid__full">
            <TextInput value={profileForm.tagline} onChange={(e) => setProfileForm({ ...profileForm, tagline: e.target.value })} placeholder={en ? 'What problem you solve…' : 'نبذة مختصرة عن نشاط الشركة…'} />
          </Field>
          <Field label={en ? 'Vision / Mission' : 'الرؤية والرسالة'} className="form-grid__full">
            <TextArea rows={3} value={profileForm.vision} onChange={(e) => setProfileForm({ ...profileForm, vision: e.target.value })} />
          </Field>
          <Field label={en ? 'Industry' : 'المجال'}>
            <TextInput value={profileForm.industry} onChange={(e) => setProfileForm({ ...profileForm, industry: e.target.value })} />
          </Field>
          <Field label={en ? 'Stage' : 'المرحلة'}>
            <Select value={profileForm.stage} onChange={(e) => setProfileForm({ ...profileForm, stage: e.target.value as CompanyStage })}>
              <option value="idea">{stageLabel.idea}</option>
              <option value="mvp">{stageLabel.mvp}</option>
              <option value="traction">{stageLabel.traction}</option>
              <option value="growth">{stageLabel.growth}</option>
              <option value="scale">{stageLabel.scale}</option>
            </Select>
          </Field>
          <Field label={en ? 'Currency' : 'العملة'}>
            <Select value={profileForm.currency} onChange={(e) => setProfileForm({ ...profileForm, currency: e.target.value as 'EGP' | 'USD' | 'SAR' | 'EUR' })}>
              <option value="EGP">EGP (ج.م)</option>
              <option value="USD">USD ($)</option>
              <option value="SAR">SAR (ر.س)</option>
              <option value="EUR">EUR (€)</option>
            </Select>
          </Field>
          <Field label={en ? 'Monthly Revenue Target' : 'هدف الإيراد الشهري'}>
            <TextInput type="number" min={0} value={profileForm.monthlyRevenueTarget} onChange={(e) => setProfileForm({ ...profileForm, monthlyRevenueTarget: Number(e.target.value) || 0 })} />
          </Field>
          <Field label={en ? 'Cash Reserve' : 'الرصيد النقدي الاحتياطي'} className="form-grid__full">
            <TextInput type="number" min={0} value={profileForm.cashReserve} onChange={(e) => setProfileForm({ ...profileForm, cashReserve: Number(e.target.value) || 0 })} />
          </Field>
        </div>
      </Modal>

      <PdfViewerModal doc={pdfDoc} en={en} onClose={() => setPdfDoc(null)} />
    </PageFrame>
  )
}
