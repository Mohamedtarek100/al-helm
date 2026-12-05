import { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../components/Button'
import { Card } from '../components/Card'
import { Field, Select, DurationStepper } from '../components/Field'
import { PauseIcon, PlayIcon, ResetIcon } from '../components/icons'
import { formatMinutes, todayKey } from '../services/date'
import { useAppData, useSettings, updateSettings } from '../services/store'
import {
  pauseFocusTimer,
  resetFocusTimer,
  selectFocusKind,
  setFocusAmbient,
  setFocusTargets,
  startFocusTimer,
  syncFocusDurationFromSettings,
  useFocusTimer,
  type FocusKind,
} from '../services/focusTimer'
import type { AmbientKind } from '../services/ambientAudio'
import { PageFrame, PageHeading } from './PageFrame'
import { useToast } from '../components/toastContext'
import { useI18n } from '../i18n/useI18n'

export function FocusPage() {
  const data = useAppData()
  const settings = useSettings()
  const timer = useFocusTimer()
  const { notify } = useToast()
  const { t, language, formatNumber } = useI18n()
  const lastNotifiedAt = useRef<number>(timer.lastEvent?.at ?? 0)

  const labels: Record<FocusKind, string> = {
    focus: t('focusTitle'),
    shortBreak: t('shortBreakMode'),
    longBreak: t('longBreakMode'),
  }

  useEffect(() => {
    syncFocusDurationFromSettings()
  }, [settings.focusMinutes, settings.shortBreakMinutes, settings.longBreakMinutes])

  useEffect(() => {
    const evt = timer.lastEvent
    if (!evt || evt.at <= lastNotifiedAt.current) return
    lastNotifiedAt.current = evt.at
    if (evt.error) notify(evt.error, 'danger')
    else if (evt.kind === 'focus' && evt.recorded) notify(t('sessionComplete'), 'success')
    else notify(evt.kind === 'focus' ? t('focusDone') : t('breakDone'), 'info')
  }, [timer.lastEvent, notify, t])

  const total = timer.duration
  const progress = total ? 1 - timer.remaining / total : 0
  const r = 117
  const circ = 2 * Math.PI * r
  const mm = String(Math.floor(timer.remaining / 60)).padStart(2, '0')
  const ss = String(timer.remaining % 60).padStart(2, '0')
  const todayFocus = data.focusSessions.filter((s) => s.kind === 'focus' && s.date === todayKey())
  const totalToday = todayFocus.reduce((sum, s) => sum + s.actualMinutes, 0)

  const changeDuration = (field: 'focusMinutes' | 'shortBreakMinutes', value: number) => {
    const minutes = Math.max(1, Math.min(field === 'focusMinutes' ? 120 : 60, value || 1))
    void updateSettings({ [field]: minutes })
    if (!timer.running && ((timer.kind === 'focus' && field === 'focusMinutes') || (timer.kind === 'shortBreak' && field === 'shortBreakMinutes'))) {
      selectFocusKind(timer.kind, minutes)
    }
  }

  const ambientOptions: { id: AmbientKind; label: string }[] = [
    { id: 'off', label: t('focusAmbientOff') },
    { id: 'rain', label: t('focusAmbientRain') },
    { id: 'brown', label: t('focusAmbientBrown') },
    { id: 'lofi', label: t('focusAmbientLoFi') },
    { id: 'gamma40', label: t('focusAmbientGamma') },
  ]

  return (
    <PageFrame className="page-stack">
      <PageHeading
        eyebrow={t('focusGreeting')}
        title={t('focusTitle')}
        subtitle={language === 'en'
          ? 'Your timer keeps running even if you switch pages.'
          : 'المؤقت بيكمل شغال حتى لو اتنقلت لصفحة تانية داخل التطبيق.'}
      />
      <div className="focus-layout">
        <section className="focus-stage">
          <div className={`focus-ring ${timer.kind !== 'focus' ? 'focus-ring--break' : ''}`}>
            <svg viewBox="0 0 250 250" aria-hidden="true">
              <circle className="focus-ring__track" cx="125" cy="125" r={r} />
              <circle
                className="focus-ring__value"
                cx="125"
                cy="125"
                r={r}
                strokeDasharray={circ}
                strokeDashoffset={circ * progress}
              />
            </svg>
            <div className="focus-ring__text">
              <span className="focus-ring__time">{mm}:{ss}</span>
              <span className="focus-ring__label">{labels[timer.kind]}</span>
            </div>
          </div>

          <div className="segmented" role="tablist" aria-label={language === 'en' ? 'Timer mode' : 'نوع المؤقت'}>
            {(['focus', 'shortBreak', 'longBreak'] as FocusKind[]).map((k) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={timer.kind === k}
                className={`segmented__item ${timer.kind === k ? 'segmented__item--active' : ''}`}
                onClick={() => selectFocusKind(k)}
              >
                {k === 'focus' ? t('focusMode') : k === 'shortBreak' ? t('shortBreakMode') : t('longBreakMode')}
              </button>
            ))}
          </div>

          <div className="focus-controls">
            {timer.running ? (
              <Button variant="primary" size="lg" leadingIcon={<PauseIcon />} onClick={pauseFocusTimer}>
                {t('pauseFocus')}
              </Button>
            ) : (
              <Button variant="primary" size="lg" leadingIcon={<PlayIcon />} onClick={() => startFocusTimer()}>
                {timer.remaining < total ? t('resumeFocus') : t('startFocus')}
              </Button>
            )}
            <Button variant="ghost" size="lg" aria-label={t('resetTimer')} onClick={resetFocusTimer}>
              <ResetIcon />
            </Button>
          </div>
          <p className="t-sm t-muted t-center">{t('focusHelper')}</p>
        </section>

        <div className="dashboard-column">
          <Card>
            <h2 className="section-head__title">{t('planSession')}</h2>
            <div className="focus-settings">
              <Field label={t('optionalSubject')}>
                <Select value={timer.subjectId} onChange={(e) => setFocusTargets({ subjectId: e.target.value })}>
                  <option value="">{t('subjectNone')}</option>
                  {data.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </Select>
              </Field>
              <Field label={t('optionalTask')}>
                <Select value={timer.taskId} onChange={(e) => setFocusTargets({ taskId: e.target.value })}>
                  <option value="">{t('noTask')}</option>
                  {data.tasks.filter((task) => !task.completed).map((task) => <option key={task.id} value={task.id}>{task.title}</option>)}
                </Select>
              </Field>
              <div className="form-grid">
                <Field label={t('focusMinutesLabel')}>
                  <DurationStepper label={t('focusMinutesLabel')} value={settings.focusMinutes} min={1} max={120} onChange={(v) => changeDuration('focusMinutes', v)} />
                </Field>
                <Field label={t('breakMinutesLabel')}>
                  <DurationStepper label={t('breakMinutesLabel')} value={settings.shortBreakMinutes} min={1} max={60} onChange={(v) => changeDuration('shortBreakMinutes', v)} />
                </Field>
              </div>
              <div>
                <p className="t-xs t-muted" style={{ fontWeight: 700 }}>{t('focusAmbientTitle')}</p>
                <div className="ambient-pills" role="radiogroup" aria-label={t('focusAmbientTitle')}>
                  {ambientOptions.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={timer.ambient === opt.id}
                      className={`ambient-pill ${timer.ambient === opt.id ? 'ambient-pill--active' : ''}`}
                      onClick={() => setFocusAmbient(opt.id)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </Card>

          <Card>
            <h2 className="section-head__title">{t('focusToday')}</h2>
            <p className="focus-summary__value">{formatMinutes(totalToday, language === 'en' ? 'en-US' : 'ar-EG')}</p>
            <p className="t-xs t-muted">{formatNumber(todayFocus.length)} {t('sessionsCompletedToday')}</p>
            {!todayFocus.length && <p className="t-sm t-muted">{t('noCompletedSessions')}</p>}
            <Link to="/progress" className="text-link">{t('sessionProgressLink')} →</Link>
          </Card>
        </div>
      </div>
    </PageFrame>
  )
}
