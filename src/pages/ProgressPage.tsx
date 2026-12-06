import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../components/Button'
import { Card } from '../components/Card'
import { EmptyState, ProgressBar } from '../components/Display'
import { AwardIcon, BotSparkIcon, FileDocIcon, SparkIcon } from '../components/icons'
import { PdfViewerModal, type PdfViewerDocument } from '../components/PdfViewerModal'
import { generatePdfArtifact } from '../services/pdfGenerator'
import {
  ActivityHeatmapSvg,
  DonutBreakdownSvg,
  DualTrendChartSvg,
  ExecutionRingSvg,
  PeakHoursChartSvg,
  SparklineSvg,
} from '../components/AnalyticsCharts'
import { computeProductivityAnalytics } from '../services/analytics'
import { formatMinutes } from '../services/date'
import { useAppData, useSettings } from '../services/store'
import { PageFrame, PageHeading } from './PageFrame'
import { useI18n } from '../i18n/useI18n'

export function ProgressPage() {
  const data = useAppData()
  const settings = useSettings()
  const isCs = settings.workspaceTheme === 'cs'
  const { t, language, formatNumber } = useI18n()
  const en = language === 'en'
  const locale = en ? 'en-US' : 'ar-EG'

  const analytics = useMemo(() => computeProductivityAnalytics(data), [data])
  const [reportDoc, setReportDoc] = useState<PdfViewerDocument | null>(null)
  const goals = data.goals.filter((x) => x.completed).length
  const challenges = data.challenges.filter((x) => x.completed).length
  const hasActivity = analytics.tasks.total + analytics.focus.sessionsTotal + analytics.habits.total + goals + challenges > 0

  const openProgressPdf = () => {
    const title = en ? '4uLife Productivity & Progress Report' : 'تقرير الإنجاز والأداء — 4uLife'
    const md = [
      `## ${en ? 'Executive Summary' : 'الملخص التنفيذي'}`,
      `| ${en ? 'Metric' : 'المؤشر'} | ${en ? 'Value' : 'القيمة'} |`,
      `| --- | --- |`,
      `| ${en ? 'Execution Score' : 'مؤشر الإنجاز'} | ${analytics.executionScore} / 100 |`,
      `| ${en ? '7-Day Focus' : 'تركيز آخر 7 أيام'} | ${formatMinutes(analytics.focus.last7Minutes, locale)} |`,
      `| ${en ? 'Tasks Completion' : 'نسبة إتمام المهام'} | ${analytics.tasks.completionRate}% (${analytics.tasks.completed}/${analytics.tasks.total}) |`,
      `| ${en ? 'Active Streak' : 'سلسلة الالتزام'} | ${analytics.focus.streakDays} ${en ? 'days' : 'يوم'} |`,
      `| ${en ? 'Habits Today' : 'عادات اليوم'} | ${analytics.habits.doneToday}/${analytics.habits.total} |`,
      '',
      `## ${en ? 'Key Insights' : 'أهم الملاحظات'}`,
      ...(analytics.insights.length > 0
        ? analytics.insights.map((ins) => `- ${en ? ins.en : ins.ar}`)
        : [`- ${en ? 'Keep building daily focus blocks and completing scheduled tasks.' : 'استمر في جلسات التركيز اليومية وإنجاز مهامك أولاً بأول.'}`]),
    ].join('\n')
    const artifact = generatePdfArtifact({ title, content: md, filename: '4ulife-progress-report.pdf' })
    setReportDoc({
      title: artifact.title,
      filename: artifact.filename,
      sizeBytes: artifact.sizeBytes,
      previewPages: artifact.previewPages,
      sourceMarkdown: artifact.sourceMarkdown,
      artifact,
    })
  }

  const prioritySlices = [
    { label: en ? 'Urgent' : 'عاجلة', value: analytics.tasks.byPriority.urgent, color: 'var(--danger)' },
    { label: en ? 'High' : 'عالية', value: analytics.tasks.byPriority.high, color: 'var(--amber)' },
    { label: en ? 'Medium' : 'متوسطة', value: analytics.tasks.byPriority.medium, color: 'var(--clay)' },
    { label: en ? 'Low' : 'هادئة', value: analytics.tasks.byPriority.low, color: 'var(--sage)' },
  ]

  const peakLabel = analytics.peakWindow
    ? ({
        morning: en ? 'Morning (05:00–12:00)' : 'الصباح (5 ص – 12 ظ)',
        afternoon: en ? 'Afternoon (12:00–17:00)' : 'بعد الظهر (12 ظ – 5 م)',
        evening: en ? 'Evening (17:00–22:00)' : 'المساء (5 م – 10 م)',
        night: en ? 'Late Night (22:00–05:00)' : 'الليل (10 م – 5 ص)',
      }[analytics.peakWindow])
    : (en ? 'No activity recorded yet' : 'لم يُسجّل نشاط كافٍ بعد')

  return (
    <PageFrame className="page-stack">
      <PageHeading
        eyebrow={t('progressEyebrow')}
        title={isCs ? t('analyticsExecutiveTitle') : t('progress')}
        subtitle={isCs ? t('analyticsExecutiveSub') : t('progressSubtitle')}
        action={
          <div className="row row--wrap" style={{ gap: 8 }}>
            <Button
              size="sm"
              variant="secondary"
              leadingIcon={<BotSparkIcon size={15} />}
              onClick={() => window.dispatchEvent(new CustomEvent('alhelm:open-ai', {
                detail: {
                  prompt: en
                    ? 'Generate a full analytics report of my app data with key stats, an interactive chart, and 3 concrete recommendations.'
                    : 'اعمل لي تقرير تحليلي شامل لكل بياناتي في التطبيق مع إحصائيات دقيقة ورسم بياني تفاعلي و3 نصائح عملية.',
                },
              }))}
            >
              {en ? 'AI Insights' : 'تحليل AI شامل'}
            </Button>
            <Button size="sm" variant="primary" leadingIcon={<FileDocIcon size={15} />} onClick={openProgressPdf}>
              {en ? 'Open PDF Report' : 'فتح تقرير PDF'}
            </Button>
          </div>
        }
      />

      {!hasActivity && (
        <Card>
          <EmptyState icon={<SparkIcon size={25} />} title={t('emptyProgressTitle')} message={t('emptyProgressBody')} />
        </Card>
      )}

      {/* Executive KPI Telemetry Strip */}
      <section className="pro-kpi-grid" aria-label={t('analyticsExecutiveTitle')}>
        <div className="pro-kpi-card">
          <div className="pro-kpi-head">
            <span className="pro-kpi-label">{t('analyticsFocus7d')}</span>
            {analytics.focus.deltaPercent !== null && (
              <span className={`pro-kpi-delta ${analytics.focus.deltaPercent >= 0 ? 'pro-kpi-delta--up' : 'pro-kpi-delta--down'}`}>
                {analytics.focus.deltaPercent >= 0 ? `+${analytics.focus.deltaPercent}%` : `${analytics.focus.deltaPercent}%`}
              </span>
            )}
          </div>
          <div className="pro-kpi-body">
            <div>
              <div className="pro-kpi-val">{formatMinutes(analytics.focus.last7Minutes, locale)}</div>
              <div className="pro-kpi-sub">
                {en
                  ? `Total ${formatMinutes(analytics.focus.totalMinutes, locale)} · ${analytics.focus.sessionsTotal} sessions`
                  : `الإجمالي ${formatMinutes(analytics.focus.totalMinutes, locale)} · ${formatNumber(analytics.focus.sessionsTotal)} جلسة`}
              </div>
            </div>
            <SparklineSvg values={analytics.focus.sparkline7d} color="var(--clay)" />
          </div>
        </div>

        <div className="pro-kpi-card">
          <div className="pro-kpi-head">
            <span className="pro-kpi-label">{t('analyticsTasks7d')}</span>
            {analytics.tasks.deltaPercent !== null && (
              <span className={`pro-kpi-delta ${analytics.tasks.deltaPercent >= 0 ? 'pro-kpi-delta--up' : 'pro-kpi-delta--down'}`}>
                {analytics.tasks.deltaPercent >= 0 ? `+${analytics.tasks.deltaPercent}%` : `${analytics.tasks.deltaPercent}%`}
              </span>
            )}
          </div>
          <div className="pro-kpi-body">
            <div>
              <div className="pro-kpi-val">{formatNumber(analytics.tasks.completionRate)}%</div>
              <div className="pro-kpi-sub">
                {formatNumber(analytics.tasks.completed)} / {formatNumber(analytics.tasks.total)} · {formatNumber(analytics.tasks.open)} {en ? 'open' : 'مفتوحة'}
              </div>
            </div>
            <SparklineSvg values={analytics.tasks.sparkline7d} color="var(--success)" />
          </div>
        </div>

        <div className="pro-kpi-card">
          <div className="pro-kpi-head">
            <span className="pro-kpi-label">{t('analyticsStreak')}</span>
            <span className="pro-kpi-delta pro-kpi-delta--up">{formatNumber(analytics.habits.consistency7dRate)}%</span>
          </div>
          <div className="pro-kpi-body">
            <div>
              <div className="pro-kpi-val">{formatNumber(analytics.focus.streakDays)} <span style={{ fontSize: 15 }}>{en ? 'days' : 'يوم'}</span></div>
              <div className="pro-kpi-sub">
                {en
                  ? `Habits today: ${analytics.habits.doneToday}/${analytics.habits.total}`
                  : `عادات اليوم: ${formatNumber(analytics.habits.doneToday)}/${formatNumber(analytics.habits.total)}`}
              </div>
            </div>
          </div>
        </div>

        <div className="pro-kpi-card">
          <div className="pro-kpi-head">
            <span className="pro-kpi-label">{en ? 'Study & Budget' : 'المراجعة والميزانية'}</span>
            {analytics.budget.budgetUsedPercent !== null && (
              <span className={`pro-kpi-delta ${analytics.budget.budgetUsedPercent >= 85 ? 'pro-kpi-delta--down' : 'pro-kpi-delta--flat'}`}>
                {formatNumber(analytics.budget.budgetUsedPercent)}%
              </span>
            )}
          </div>
          <div className="pro-kpi-body">
            <div>
              <div className="pro-kpi-val">{formatNumber(analytics.flashcards.dueToday)} <span style={{ fontSize: 14, color: 'var(--ink-3)' }}>{en ? 'due' : 'بطاقة'}</span></div>
              <div className="pro-kpi-sub">
                {analytics.budget.totalExpense > 0
                  ? `${en ? 'Spent' : 'مصروف الشهر'}: ${formatNumber(analytics.budget.totalExpense)}`
                  : `${formatNumber(goals)} ${t('goalsCompletedCount')}`}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Actionable Insights */}
      {analytics.insights.length > 0 && (
        <section className="pro-insights-grid" aria-label={t('analyticsInsightsTitle')}>
          {analytics.insights.map((ins) => (
            <div key={ins.id} className={`pro-insight-pill pro-insight-pill--${ins.tone}`}>
              {en ? ins.en : ins.ar}
            </div>
          ))}
        </section>
      )}

      {/* Row 1: Execution Score Ring + 14-Day Velocity Chart */}
      <div className="pro-dashboard-grid">
        <div className="pro-chart-card">
          <div className="pro-chart-head">
            <div>
              <h2 className="pro-chart-title">{t('analyticsExecutionScore')}</h2>
              <p className="pro-chart-sub">{en ? 'Weighted from real tasks, focus, habits & 7d active days' : 'محسوب من بياناتك الفعلية: المهام، التركيز، العادات والأيام النشطة'}</p>
            </div>
          </div>
          <ExecutionRingSvg score={analytics.executionScore} breakdown={analytics.scoreBreakdown} />
        </div>

        <div className="pro-chart-card">
          <div className="pro-chart-head">
            <div>
              <h2 className="pro-chart-title">{t('analyticsTrendTitle')}</h2>
              <p className="pro-chart-sub">{t('analyticsTrendSub')}</p>
            </div>
          </div>
          <DualTrendChartSvg points={analytics.trend14d} />
        </div>
      </div>

      {/* 12-Week Activity Heatmap */}
      <div className="pro-chart-card">
        <div className="pro-chart-head">
          <div>
            <h2 className="pro-chart-title">{t('analyticsHeatmapTitle')}</h2>
            <p className="pro-chart-sub">{t('analyticsHeatmapSub')}</p>
          </div>
          <span className="pro-kpi-delta pro-kpi-delta--flat">
            {formatNumber(analytics.heatmap84d.filter((c) => c.count > 0).length)} / 84 {en ? 'active days' : 'يوم نشط'}
          </span>
        </div>
        <ActivityHeatmapSvg cells={analytics.heatmap84d} />
      </div>

      {/* Row 2: Priority Donut + 24h Peak Productivity Distribution */}
      <div className="pro-dashboard-grid">
        <div className="pro-chart-card">
          <div className="pro-chart-head">
            <div>
              <h2 className="pro-chart-title">{t('analyticsPriorityDonut')}</h2>
              <p className="pro-chart-sub">{en ? 'Current backlog distribution' : 'توزيع المهام المفتوحة حالياً'}</p>
            </div>
            <Link to="/tasks" className="text-link">{t('tasks')} →</Link>
          </div>
          <DonutBreakdownSvg
            slices={prioritySlices}
            centerValue={formatNumber(analytics.tasks.open)}
            centerLabel={en ? 'open' : 'مفتوحة'}
          />
        </div>

        <div className="pro-chart-card">
          <div className="pro-chart-head">
            <div>
              <h2 className="pro-chart-title">{t('analyticsPeakHours')}</h2>
              <p className="pro-chart-sub">{peakLabel}</p>
            </div>
          </div>
          <PeakHoursChartSvg buckets={analytics.hourlyDistribution} />
        </div>
      </div>

      {/* Row 3: Subject Goals & Upcoming Deadlines */}
      <div className="pro-dashboard-grid">
        <Card>
          <h2 className="section-head__title">{t('subjectGoals')}</h2>
          {analytics.subjectBreakdown.length ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 12 }}>
              {analytics.subjectBreakdown.map((sub) => (
                <div className="subject-progress" key={sub.id}>
                  <div className="row row--between">
                    <b>{sub.name}</b>
                    <span className="t-xs t-muted">
                      {formatMinutes(sub.focusMinutes7d, locale)}
                      {sub.weeklyTargetMinutes > 0 ? ` / ${formatMinutes(sub.weeklyTargetMinutes, locale)}` : ''} · {formatNumber(sub.openTasks)} {en ? 'open' : 'مفتوحة'}
                    </span>
                  </div>
                  <ProgressBar
                    value={sub.weeklyTargetMinutes > 0 ? sub.focusMinutes7d / sub.weeklyTargetMinutes : (sub.focusMinutes7d > 0 ? 1 : 0)}
                    height={8}
                  />
                </div>
              ))}
            </div>
          ) : (
            <p className="t-sm t-muted" style={{ marginTop: 10 }}>{t('configureSubjectGoal')}</p>
          )}
        </Card>

        <Card>
          <div className="row row--between" style={{ marginBottom: 12 }}>
            <h2 className="section-head__title">{t('analyticsDeadlines')}</h2>
            <Link to="/exams" className="text-link">{t('exams')} →</Link>
          </div>
          {analytics.upcomingDeadlines.length ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {analytics.upcomingDeadlines.map((dl) => (
                <div key={`${dl.kind}-${dl.id}`} className="pro-deadline-item">
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 'var(--t-sm)' }}>{dl.title}</div>
                    <div className="t-xs t-muted">{dl.date} · {dl.kind === 'exam' ? t('exams') : t('tasks')}</div>
                  </div>
                  <span className={`pro-kpi-delta ${dl.daysLeft <= 2 ? 'pro-kpi-delta--down' : 'pro-kpi-delta--flat'}`}>
                    {dl.daysLeft < 0
                      ? (en ? `${Math.abs(dl.daysLeft)}d late` : `متأخر ${formatNumber(Math.abs(dl.daysLeft))}ي`)
                      : dl.daysLeft === 0
                        ? t('today')
                        : (en ? `in ${dl.daysLeft}d` : `خلال ${formatNumber(dl.daysLeft)}ي`)}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="t-sm t-muted">{t('analyticsNoDeadlines')}</p>
          )}

          <div className="row" style={{ marginTop: 16, paddingTop: 12, borderTop: '1px solid var(--line)' }}>
            <AwardIcon />
            <div>
              <p className="t-sm" style={{ fontWeight: 700 }}>{t('achievementsArt')}</p>
              <p className="t-xs t-muted">
                {formatNumber(goals)} {t('goalsCompletedCount')} · {formatNumber(challenges)} {t('challengesCompletedCount')}
              </p>
            </div>
          </div>
        </Card>
      </div>
      <PdfViewerModal doc={reportDoc} en={en} onClose={() => setReportDoc(null)} />
    </PageFrame>
  )
}
