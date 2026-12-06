import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../components/Button'
import { useToast } from '../components/toastContext'
import { Card, CardHeader } from '../components/Card'
import { EmptyState, ProgressBar } from '../components/Display'
import { BoardIcon, BotSparkIcon, BuildingIcon, CheckIcon, CheckSquareIcon, ClockIcon, FileDocIcon, MonitorIcon, MoonIcon, PaletteIcon, PlusIcon, SmartphoneIcon, SparkIcon, SunIcon, TargetIcon, TimerIcon, BookIcon } from '../components/icons'
import { WEEKDAY_SHORT, SUBJECT_COLOR_HEX, SESSION_TYPE_LABELS } from '../services/domain'
import { computeProductivityAnalytics } from '../services/analytics'
import { runAutomationRule } from '../services/automations'
import { ActivityHeatmapSvg, SparklineSvg } from '../components/AnalyticsCharts'
import { CustomWidgetsHost } from '../components/CustomWidgetsHost'
import { formatMinutes, formatTime, todayKey } from '../services/date'
import { useI18n } from '../i18n/useI18n'
import { sessionsForDate } from '../services/selectors'
import { getPendingCloudError, useAppData, setTaskCompleted, useSettings, updateSettings } from '../services/store'
import { PageFrame } from './PageFrame'

function SketchHero() {
  return (
    <div className="hero-art" aria-hidden="true">
      <div className="hero-art__wash" />
      <svg viewBox="0 0 240 240" fill="none" role="presentation">
        <circle cx="120" cy="106" r="43" stroke="var(--clay)" strokeWidth="1.5" strokeDasharray="3 7" opacity=".65" />
        <circle cx="120" cy="106" r="29" fill="var(--clay)" opacity=".82" />
        <path d="M52 177c19-31 42-46 68-46s49 15 68 46" stroke="var(--ink-2)" strokeWidth="3" strokeLinecap="round" />
        <path d="M65 179v17m55-61v61m55-17v17" stroke="var(--ink-2)" strokeWidth="2" strokeLinecap="round" opacity=".65" />
        <path d="M40 198c29-8 48 2 77-4 30-6 53-12 83-2" stroke="var(--sage)" strokeWidth="2" strokeLinecap="round" opacity=".8" />
        <path d="M187 72c-11 19-10 39 2 58m-2-37c7-2 11-8 13-15m-12 32c-7-1-12-6-15-13m17 27c8-3 13-8 16-15" stroke="var(--sage)" strokeWidth="2" strokeLinecap="round" />
        <path d="m66 83 4 10 10 4-10 3-4 10-3-10-10-3 10-4 3-10Z" fill="var(--beige)" />
      </svg>
    </div>
  )
}

function TechHero() {
  return (
    <div className="hero-art" aria-hidden="true">
      <div className="hero-art__wash" />
      <svg viewBox="0 0 240 240" fill="none" role="presentation">
        <rect x="26" y="42" width="188" height="134" rx="16" fill="var(--paper-sunk)" stroke="var(--clay)" strokeWidth="2" />
        <line x1="26" y1="68" x2="214" y2="68" stroke="var(--line-strong)" strokeWidth="1.5" />
        <circle cx="44" cy="55" r="4" fill="var(--danger)" opacity=".85" />
        <circle cx="58" cy="55" r="4" fill="var(--amber)" opacity=".85" />
        <circle cx="72" cy="55" r="4" fill="var(--sage)" opacity=".85" />
        <path d="M52 94l-12 12 12 12M74 94l12 12-12 12M66 90l-6 32" stroke="var(--clay)" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        <rect x="102" y="92" width="76" height="8" rx="4" fill="var(--dusty-blue)" opacity=".8" />
        <rect x="102" y="110" width="52" height="8" rx="4" fill="var(--sage)" opacity=".85" />
        <rect x="44" y="138" width="108" height="7" rx="3.5" fill="var(--ink-4)" opacity=".5" />
        <rect x="44" y="153" width="68" height="7" rx="3.5" fill="var(--plum)" opacity=".6" />
        <path d="M88 196h64M120 176v20" stroke="var(--ink-3)" strokeWidth="3" strokeLinecap="round" />
        <circle cx="192" cy="144" r="14" stroke="var(--sage)" strokeWidth="2" strokeDasharray="3 4" />
        <circle cx="192" cy="144" r="5" fill="var(--sage)" />
      </svg>
    </div>
  )
}

export function HomePage() {
  const settings = useSettings()
  const isCs = settings.workspaceTheme === 'cs'
  const themeIcon = settings.theme === 'dark' ? <MoonIcon size={18} /> : settings.theme === 'system' ? <MonitorIcon size={18} /> : <SunIcon size={18} />
  const data = useAppData()
  const { notify } = useToast()
  const { t, language, formatDate, formatNumber } = useI18n()
  const [{ date, hour, todayDate }] = useState(() => {
    const now = new Date()
    return { date: todayKey(), hour: now.getHours(), todayDate: now }
  })
  const formattedDate = formatDate(todayDate, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  const greetingKey = hour < 12 ? 'greetingMorning' : hour < 17 ? 'greetingDay' : 'greetingEvening'
  const greeting = t(greetingKey)
  const todaysTasks = useMemo(() => data.tasks.filter((task) => !task.completed && task.dueDate === date).sort((a,b) => (a.dueTime || '99:99').localeCompare(b.dueTime || '99:99')), [data.tasks, date])
  const todaysSessions = useMemo(() => sessionsForDate(data.sessions, date), [data.sessions, date])
  const done = data.tasks.filter((task) => task.completed && task.completedAt?.slice(0,10) === date).length
  const dailyGoal = data.profile.motto.trim() || t('dailyGoalDefault')
  const total = todaysTasks.length + done
  const analytics = useMemo(() => computeProductivityAnalytics(data, date), [data, date])
  const weeklyMinutes = Array(7).fill(0) as number[]
  for (const session of data.focusSessions) {
    const weekday = new Date(`${session.date}T12:00:00`).getDay()
    if (session.kind === 'focus') weeklyMinutes[weekday] += session.actualMinutes
  }
  const max = Math.max(60, ...weeklyMinutes)

  return (
    <PageFrame className="page-stack">
      <section className="hero-card">
        <div className="hero-card__content">
          <p className="hero-card__greeting">
            {greeting}, {(() => {
              const raw = data.profile.displayName.trim()
              if (isCs && (!raw || raw === 'Artist' || raw === 'فنانة')) {
                return language === 'en' ? 'Engineer' : 'يا هندسة'
              }
              return raw || (language === 'en' ? 'artist' : 'يا فنانة')
            })()} {isCs ? '⚡' : '✨'}
          </p>
          <h1 className="hero-card__title">{t('dreamGreeting')}</h1>
          <p className="hero-card__tagline">{t('tagline')}</p>
          <p className="hero-card__date">{formattedDate}</p>
          <button
            className="theme-quick-toggle"
            type="button"
            aria-label={settings.theme === 'dark' ? (language === 'en' ? 'Switch to light mode' : 'التحويل للوضع الفاتح') : (language === 'en' ? 'Switch to dark mode' : 'التحويل للوضع الليلي')}
            onClick={() => { void updateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' }).catch(() => {}) }}
          >
            {themeIcon}
            <span>{settings.theme === 'dark' ? (language === 'en' ? 'Light mode' : 'الوضع الفاتح') : (language === 'en' ? 'Dark mode' : 'الوضع الليلي')}</span>
          </button>
          <div className="hero-card__actions">
            <Link to="/tasks"><Button variant="primary" leadingIcon={<PlusIcon size={17} />}>{t('taskNew')}</Button></Link>
            <Link to="/focus"><Button variant="secondary" leadingIcon={<TimerIcon size={17} />}>{t('focusTitle')}</Button></Link>
            {isCs ? (
              <>
                <Link to="/company"><Button variant="secondary" leadingIcon={<BuildingIcon size={17} />}>{t('companyNav')}</Button></Link>
                <Link to="/whiteboard"><Button variant="secondary" leadingIcon={<BoardIcon size={17} />}>{t('whiteboardNav')}</Button></Link>
                <Link to="/courses"><Button variant="secondary" leadingIcon={<BookIcon size={17} />}>{t('coursesNav')}</Button></Link>
                <Button
                  variant="secondary"
                  leadingIcon={<BotSparkIcon size={17} />}
                  onClick={() => window.dispatchEvent(new CustomEvent('alhelm:open-ai'))}
                >
                  {language === 'en' ? 'AI Studio' : 'استوديو الـ AI'}
                </Button>
                <Link to="/progress"><Button variant="secondary">{t('progress')} →</Button></Link>
              </>
            ) : (
              <>
                <Link to="/whiteboard"><Button variant="secondary" leadingIcon={<BoardIcon size={17} />}>{t('whiteboardNav')}</Button></Link>
                <Link to="/studio"><Button variant="secondary" leadingIcon={<PaletteIcon size={17} />}>{t('studio')}</Button></Link>
                <Link to="/schedule"><Button variant="secondary" leadingIcon={<ClockIcon size={17} />}>{t('schedule')}</Button></Link>
                <Button
                  variant="secondary"
                  leadingIcon={<BotSparkIcon size={17} />}
                  onClick={() => window.dispatchEvent(new CustomEvent('alhelm:open-ai'))}
                >
                  {language === 'en' ? 'AI Studio' : 'مساعد الـ AI'}
                </Button>
              </>
            )}
          </div>
        </div>
        {isCs ? <TechHero /> : <SketchHero />}
      </section>

      {isCs && (
        <>
          <section className="pro-kpi-grid" aria-label={t('analyticsExecutiveTitle')}>
            <div className="pro-kpi-card">
              <div className="pro-kpi-head">
                <span className="pro-kpi-label">{t('analyticsExecutionScore')}</span>
                <span className={`pro-kpi-delta ${analytics.executionScore >= 60 ? 'pro-kpi-delta--up' : 'pro-kpi-delta--flat'}`}>
                  {analytics.executionScore >= 75 ? 'PRO' : analytics.executionScore >= 40 ? 'ACTIVE' : 'START'}
                </span>
              </div>
              <div className="pro-kpi-body">
                <div>
                  <div className="pro-kpi-val" dir="ltr" style={{ textAlign: 'start' }}>{formatNumber(analytics.executionScore)}<span style={{ fontSize: 14, color: 'var(--ink-3)' }}> / {formatNumber(100)}</span></div>
                  <div className="pro-kpi-sub">{language === 'en' ? 'Composite score' : 'مؤشر الإنجاز الكلي'}</div>
                </div>
                <SparklineSvg values={[analytics.scoreBreakdown.tasks, analytics.scoreBreakdown.focus, analytics.scoreBreakdown.habits, analytics.scoreBreakdown.consistency]} />
              </div>
            </div>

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
                  <div className="pro-kpi-val">{formatMinutes(analytics.focus.last7Minutes, language === 'en' ? 'en-US' : 'ar-EG')}</div>
                  <div className="pro-kpi-sub">{language === 'en' ? `Avg ${analytics.focus.dailyAvg7d}m/day` : `متوسط ${formatNumber(analytics.focus.dailyAvg7d)} د/يوم`}</div>
                </div>
                <SparklineSvg values={analytics.focus.sparkline7d} color="var(--clay)" />
              </div>
            </div>

            <div className="pro-kpi-card">
              <div className="pro-kpi-head">
                <span className="pro-kpi-label">{t('analyticsTasks7d')}</span>
                {analytics.tasks.overdue > 0 ? (
                  <span className="pro-kpi-delta pro-kpi-delta--down">
                    {formatNumber(analytics.tasks.overdue)} {language === 'en' ? 'overdue' : 'متأخرة'}
                  </span>
                ) : (
                  <span className="pro-kpi-delta pro-kpi-delta--up">
                    {formatNumber(analytics.tasks.completedLast7)} {language === 'en' ? '7d' : 'آخر 7أ'}
                  </span>
                )}
              </div>
              <div className="pro-kpi-body">
                <div>
                  <div className="pro-kpi-val">{formatNumber(analytics.tasks.completionRate)}%</div>
                  <div className="pro-kpi-sub">{formatNumber(analytics.tasks.completed)} / {formatNumber(analytics.tasks.total)} {t('tasks')}</div>
                </div>
                <SparklineSvg values={analytics.tasks.sparkline7d} color="var(--success)" />
              </div>
            </div>

            <div className="pro-kpi-card">
              <div className="pro-kpi-head">
                <span className="pro-kpi-label">{t('analyticsStreak')}</span>
                <span className="pro-kpi-delta pro-kpi-delta--up">🔥 {formatNumber(analytics.focus.streakDays)}d</span>
              </div>
              <div className="pro-kpi-body">
                <div>
                  <div className="pro-kpi-val">{formatNumber(analytics.habits.doneToday)}/{formatNumber(analytics.habits.total)}</div>
                  <div className="pro-kpi-sub">
                    {language === 'en'
                      ? `Habits today · ${analytics.flashcards.dueToday} cards due`
                      : `عادات اليوم · ${formatNumber(analytics.flashcards.dueToday)} بطاقة`}
                  </div>
                </div>
              </div>
            </div>
          </section>

          {analytics.insights.length > 0 && (
            <section className="pro-insights-grid" aria-label={t('analyticsInsightsTitle')}>
              {analytics.insights.slice(0, 3).map((ins) => (
                <div key={ins.id} className={`pro-insight-pill pro-insight-pill--${ins.tone}`}>
                  {language === 'en' ? ins.en : ins.ar}
                </div>
              ))}
            </section>
          )}
        </>
      )}

      <div className="dashboard-grid">
        <div className="dashboard-column">
          <Card>
            <CardHeader title={t('dailyIntention')} subtitle={t('intentionHint')} icon={<TargetIcon size={19} />} />
            <p className="daily-goal">{dailyGoal}</p>
            <div className="today-progress">
              <div className="row row--between t-sm"><span>{t('tasksToday')}</span><span className="t-muted">{formatNumber(done)} / {formatNumber(total)} {t('completedOf')}</span></div>
              <ProgressBar value={total ? done / total : 0} label={t('todayProgress')} height={9} />
              {total === 0 && <p className="t-xs t-muted">{t('emptyTasksBody')}</p>}
            </div>
          </Card>

          <Card>
            <CardHeader title={t('tasksToday')} subtitle={todaysTasks.length ? `${formatNumber(todaysTasks.length)} ${language === 'en' ? 'tasks are waiting' : isCs ? 'مهام لسه مستنياك' : 'مهام لسه مستنياكي'}` : t('completedOf')} icon={<CheckSquareIcon size={19} />} action={<Link className="text-link" to="/tasks">{t('tasks')} →</Link>} />
            {todaysTasks.length ? <div>{todaysTasks.slice(0,5).map((task) => <div key={task.id} className="task-row">
              <button
                className="task-check"
                aria-label={`${language === 'en' ? 'Complete' : 'إتمام'} ${task.title}`}
                onClick={async () => {
                  try {
                    const result = await setTaskCompleted(task.id, true)
                    notify(
                      result === 'local-only'
                        ? getPendingCloudError() ? t('taskSavedCloudPending') : t('taskSavedDeviceOnly')
                        : t('taskCompleted'),
                      result === 'cloud' ? 'success' : 'warning',
                    )
                  } catch (error) {
                    notify(error instanceof Error ? error.message : t('retry'), 'danger')
                  }
                }}
              >
                <CheckIcon size={15} />
              </button>
              <div className="task-row__body"><p className="task-row__title">{task.title}</p><p className="task-row__meta">{task.dueTime ? formatTime(task.dueTime, language==='en'?'en-US':'ar-EG') : t('today')} · {formatMinutes(task.estimatedMinutes, language==='en'?'en-US':'ar-EG')}</p></div>
              <span className={`priority-dot priority-dot--${task.priority}`} title={task.priority === 'high' ? (language === 'en' ? 'High priority' : 'مهمة') : task.priority === 'medium' ? (language === 'en' ? 'Medium priority' : 'متوسطة') : (language === 'en' ? 'Low priority' : 'هادية')} />
            </div>)}</div> : <EmptyState compact icon={<SparkIcon size={24} />} title={t('noTasks')} message={t('noTasksBody')} action={<Link className="text-link" to="/tasks">{t('addFirstTask')}</Link>} />}
          </Card>

          <Card>
            <CardHeader title={t('upcomingSessions')} subtitle={t('todaysStudySessions')} icon={<ClockIcon size={19} />} action={<Link className="text-link" to="/schedule">{t('schedule')} →</Link>} />
            {todaysSessions.length ? <div>{todaysSessions.slice(0,4).map((session) => {
              const subject = data.subjects.find((item) => item.id === session.subjectId)
              return <div key={session.id} className="session-row"><span className="session-row__time">{formatTime(session.startTime, language==='en'?'en-US':'ar-EG')}</span><span className="session-row__color" style={{'--subject-color': subject ? SUBJECT_COLOR_HEX[subject.color] : 'var(--clay)'} as React.CSSProperties} /><div><p className="session-row__title">{session.title}</p><p className="session-row__meta">{subject?.name ?? (language === 'en' ? 'No subject' : 'بدون مادة')} · {language === 'en' ? session.type : SESSION_TYPE_LABELS[session.type]}</p></div></div>
            })}</div> : <EmptyState compact icon={<ClockIcon size={24} />} title={t('noSessions')} message={t('noSessionsBody')} action={<Link className="text-link" to="/schedule">{t('openSchedule')}</Link>} />}
          </Card>
        </div>

        <div className="dashboard-column">
          {isCs && (
            <>
              <Card>
                <CardHeader
                  title={t('analyticsHeatmapTitle')}
                  subtitle={t('analyticsHeatmapSub')}
                  action={<Link className="text-link" to="/progress">{t('progress')} →</Link>}
                />
                <ActivityHeatmapSvg cells={analytics.heatmap84d} />
              </Card>

              <Card>
                <CardHeader
                  title={t('coursesNav')}
                  subtitle={language === 'en' ? 'Active learning tracks & next lessons' : 'مسارات الكورسات النشطة والدرس التالي'}
                  icon={<BookIcon size={19} />}
                  action={<Link className="text-link" to="/courses">{t('coursesNav')} →</Link>}
                />
                {(settings.courses ?? []).filter((c) => c.status !== 'completed').length > 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {(settings.courses ?? []).filter((c) => c.status !== 'completed').slice(0, 3).map((course) => {
                      const doneL = course.lessons.filter((l) => l.completed).length
                      const totL = course.lessons.length
                      const pctL = totL > 0 ? Math.round((doneL / totL) * 100) : 0
                      return (
                        <div key={course.id} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                          <div className="row row--between t-sm">
                            <b>{course.title}</b>
                            <span className="t-xs t-muted">{formatNumber(pctL)}% ({formatNumber(doneL)}/{formatNumber(totL)})</span>
                          </div>
                          <ProgressBar value={pctL / 100} height={6} />
                        </div>
                      )
                    })}
                  </div>
                ) : (
                  <p className="t-sm t-muted">
                    {language === 'en' ? 'Add your courses & playlists in Courses Hub to track syllabus progress.' : 'أضف كورساتك في مركز الكورسات عشان تتابع نسبة إنجاز الدروس هنا.'}
                  </p>
                )}
              </Card>

              <Card>
                <CardHeader
                  title={t('analyticsDeadlines')}
                  subtitle={language === 'en' ? 'Exams & high-priority tasks' : 'الامتحانات والمهام العاجلة'}
                  action={<Link className="text-link" to="/exams">{t('exams')} →</Link>}
                />
                {analytics.upcomingDeadlines.length ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {analytics.upcomingDeadlines.slice(0, 4).map((dl) => (
                      <div key={`${dl.kind}-${dl.id}`} className="pro-deadline-item">
                        <div>
                          <div style={{ fontWeight: 700, fontSize: 'var(--t-sm)' }}>{dl.title}</div>
                          <div className="t-xs t-muted">{dl.date} · {dl.kind === 'exam' ? t('exams') : t('tasks')}</div>
                        </div>
                        <span className={`pro-kpi-delta ${dl.daysLeft <= 2 ? 'pro-kpi-delta--down' : 'pro-kpi-delta--flat'}`}>
                          {dl.daysLeft < 0
                            ? (language === 'en' ? `${Math.abs(dl.daysLeft)}d late` : `متأخر ${formatNumber(Math.abs(dl.daysLeft))}ي`)
                            : dl.daysLeft === 0
                              ? t('today')
                              : (language === 'en' ? `in ${dl.daysLeft}d` : `خلال ${formatNumber(dl.daysLeft)}ي`)}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="t-sm t-muted">{t('analyticsNoDeadlines')}</p>
                )}
              </Card>
            </>
          )}
          <Card>
            <CardHeader title={t('focusWeek')} subtitle={t('completedFocusOnly')} icon={<TimerIcon size={19} />} />
            {data.focusSessions.length ? <><div className="week-strip">{WEEKDAY_SHORT.map((day,index) => <div className="week-day" key={day}><span className="week-day__label">{language === 'en' ? ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][index] : day}</span><span className="week-day__bar"><span className="week-day__fill" style={{height:`${Math.max(4,weeklyMinutes[index]/max*100)}%`}} /></span></div>)}</div><p className="t-xs t-muted" style={{marginTop:12}}>{language === 'en' ? 'Every completed focus block appears here — real data only.' : 'كل جلسة مكتملة بتظهر هنا — دي بيانات رحلتك الفعلية.'}</p></> : <EmptyState compact icon={<BookIconSafe />} title={t('startJourney')} message={t('firstFocus')} />}
          </Card>

          {isCs ? (
            <Card className="cs-command-dock">
              <CardHeader
                title={language === 'en' ? 'Connected Command Dock' : 'مركز الربط السريع والأتمتة'}
                subtitle={language === 'en' ? 'Run automations, launch AI PDFs & control your phone in 1 click' : 'شغّل الأتمتة، اعمل PDF بالذكاء الاصطناعي، وتحكم في موبايلك بضغطة واحدة'}
                icon={<SparkIcon size={19} />}
                action={<Link className="text-link" to="/automations">{t('automationsNav')} →</Link>}
              />
              {(settings.automations ?? []).filter((a) => a.enabled).length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12 }}>
                  {(settings.automations ?? []).filter((a) => a.enabled).slice(0, 3).map((rule) => (
                    <div key={rule.id} className="pro-deadline-item">
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 'var(--t-sm)' }}>⚡ {rule.name}</div>
                        <div className="t-xs t-muted">
                          {rule.trigger.time ?? rule.trigger.kind} · {formatNumber(rule.actions.length)} {language === 'en' ? 'actions' : 'إجراءات'}
                        </div>
                      </div>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          void runAutomationRule(rule)
                            .then((res) => notify(res.join(' · ') || rule.name, 'success'))
                            .catch((err) => notify(err instanceof Error ? err.message : t('retry'), 'danger'))
                        }}
                      >
                        ▶ {language === 'en' ? 'Run' : 'تشغيل'}
                      </Button>
                    </div>
                  ))}
                </div>
              )}
              <div className="cs-dock-actions">
                <Link to="/company" className="cs-dock-btn">
                  <BuildingIcon size={15} />
                  <span>{t('companyNav')}</span>
                </Link>
                <Link to="/whiteboard" className="cs-dock-btn">
                  <BoardIcon size={15} />
                  <span>{t('whiteboardNav')}</span>
                </Link>
                <Link to="/tools" className="cs-dock-btn">
                  <SmartphoneIcon size={15} />
                  <span>{language === 'en' ? 'Tools & Mobile' : 'الأدوات والموبايل'}</span>
                </Link>
                <button
                  type="button"
                  className="cs-dock-btn"
                  onClick={() => window.dispatchEvent(new CustomEvent('alhelm:open-ai', {
                    detail: { prompt: language === 'en' ? 'Generate a PDF executive plan for my company, tasks, courses, and focus targets today' : 'اعملي ملف PDF تنفيذي بخطة شركتي ومهامي وكورساتي وأهداف التركيز النهارده' },
                  }))}
                >
                  <FileDocIcon size={15} />
                  <span>{language === 'en' ? 'Daily Plan PDF' : 'خطة اليوم PDF'}</span>
                </button>
                <button
                  type="button"
                  className="cs-dock-btn"
                  onClick={() => window.dispatchEvent(new CustomEvent('alhelm:open-ai', {
                    detail: { prompt: language === 'en' ? 'Analyze my productivity & company score and build my action sprint for today' : 'حلل مؤشر إنجازي وبيانات شركتي واعملي خطة سبرنت تنفيذية لليوم' },
                  }))}
                >
                  <BotSparkIcon size={15} />
                  <span>{language === 'en' ? 'AI Sprint Coach' : 'كوتش الـ AI'}</span>
                </button>
              </div>
            </Card>
          ) : (
            <>
              <div className="encouragement">{t('encouragement')}</div>
              <Card className="dream-card"><div className="dream-card__mark"><PaletteIcon size={21}/></div><p className="dream-card__eyebrow">{t('studio')}</p><h3>{t('dreamStudioIntro')}</h3><p className="t-sm t-muted">{t('dreamStudioBody')}</p><Link to="/studio" className="text-link">{t('enterStudio')} →</Link></Card>
            </>
          )}
        </div>
      </div>
      {isCs && <CustomWidgetsHost />}
    </PageFrame>
  )
}

function BookIconSafe(){return <PaletteIcon size={23}/>}
