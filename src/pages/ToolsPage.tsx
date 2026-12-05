import { useEffect, useMemo, useRef, useState } from 'react'
import { Button, IconButton } from '../components/Button'
import { Card } from '../components/Card'
import { Field, Select, TextArea, TextInput } from '../components/Field'
import { CheckIcon, PlusIcon, TrashIcon } from '../components/icons'
import { PageFrame, PageHeading } from './PageFrame'
import { useI18n } from '../i18n/useI18n'
import { useToast } from '../components/toastContext'
import { todayKey } from '../services/date'
import {
  createHabit,
  createQuickNote,
  deleteHabit,
  deleteQuickNote,
  toggleHabitDate,
  useSettings,
} from '../services/store'
import {
  GRADE_POINTS,
  calculateGpa,
  computeHabitStreak,
  convertNumberBase,
  evaluateExpression,
  type NumberBase,
} from '../services/csTools'

type ToolTab = 'calc' | 'notes' | 'habits' | 'gpa' | 'stopwatch'

const CALC_BUTTONS = [
  '(', ')', '%', '÷',
  '7', '8', '9', '×',
  '4', '5', '6', '-',
  '1', '2', '3', '+',
  '0', '.', '^', '=',
]

const NOTE_LANGUAGES = ['text', 'ts', 'py', 'cpp', 'sql', 'bash', 'json']

function lastSevenDays(anchor: string): string[] {
  const out: string[] = []
  const base = new Date(`${anchor}T12:00:00`)
  for (let offset = 6; offset >= 0; offset -= 1) {
    const d = new Date(base)
    d.setDate(d.getDate() - offset)
    out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`)
  }
  return out
}

function formatStopwatch(ms: number): string {
  const totalSec = Math.floor(ms / 1000)
  const mins = Math.floor(totalSec / 60)
  const secs = totalSec % 60
  const centis = Math.floor((ms % 1000) / 10)
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(centis).padStart(2, '0')}`
}

export function ToolsPage() {
  const { t, language } = useI18n()
  const en = language === 'en'
  const { notify } = useToast()
  const settings = useSettings()
  const [tab, setTab] = useState<ToolTab>('calc')

  /* ---- Calculator & Base Converter ---- */
  const [expr, setExpr] = useState('2^10 + 256')
  const [history, setHistory] = useState<Array<{ expr: string; result: string }>>([])
  const [baseInput, setBaseInput] = useState('255')
  const [fromBase, setFromBase] = useState<NumberBase>(10)

  const calcEval = useMemo(() => evaluateExpression(expr), [expr])
  const baseEval = useMemo(() => convertNumberBase(baseInput, fromBase), [baseInput, fromBase])

  const pressKey = (key: string) => {
    if (key === '=') {
      if (calcEval.ok) {
        setHistory((prev) => [{ expr, result: calcEval.formatted }, ...prev].slice(0, 8))
        setExpr(calcEval.formatted)
      }
      return
    }
    setExpr((prev) => `${prev}${key}`)
  }

  /* ---- Quick Notes / Snippets ---- */
  const [noteTitle, setNoteTitle] = useState('')
  const [noteBody, setNoteBody] = useState('')
  const [noteLang, setNoteLang] = useState('ts')
  const [noteSearch, setNoteSearch] = useState('')
  const quickNotes = useMemo(() => settings.quickNotes ?? [], [settings.quickNotes])
  const filteredNotes = useMemo(() => {
    const q = noteSearch.trim().toLowerCase()
    if (!q) return quickNotes
    return quickNotes.filter((n) => n.title.toLowerCase().includes(q) || n.body.toLowerCase().includes(q))
  }, [quickNotes, noteSearch])

  const addNote = async () => {
    if (!noteTitle.trim() && !noteBody.trim()) return
    try {
      await createQuickNote({ title: noteTitle.trim() || (en ? 'Snippet' : 'ملاحظة سريعة'), body: noteBody, language: noteLang })
      setNoteTitle('')
      setNoteBody('')
      notify(t('save'), 'success')
    } catch (error) {
      notify(error instanceof Error ? error.message : t('retry'), 'danger')
    }
  }

  const copyNote = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      notify(t('noteCopied'), 'success')
    } catch {
      notify(t('retry'), 'warning')
    }
  }

  /* ---- Daily Habits ---- */
  const [habitInput, setHabitInput] = useState('')
  const today = todayKey()
  const days7 = useMemo(() => lastSevenDays(today), [today])
  const habits = settings.habits ?? []

  const submitHabit = async () => {
    if (!habitInput.trim()) return
    try {
      await createHabit(habitInput.trim())
      setHabitInput('')
      notify(t('save'), 'success')
    } catch (error) {
      notify(error instanceof Error ? error.message : t('retry'), 'danger')
    }
  }

  /* ---- GPA Calculator ---- */
  const [courses, setCourses] = useState<Array<{ id: string; name: string; credits: number; grade: string }>>([
    { id: 'c1', name: en ? 'Data Structures' : 'هياكل البيانات', credits: 3, grade: 'A' },
    { id: 'c2', name: en ? 'Algorithms' : 'الخوارزميات', credits: 3, grade: 'A-' },
    { id: 'c3', name: en ? 'Databases' : 'قواعد البيانات', credits: 3, grade: 'B+' },
  ])
  const gpaSummary = useMemo(() => calculateGpa(courses), [courses])

  /* ---- Stopwatch ---- */
  const [swRunning, setSwRunning] = useState(false)
  const [swMs, setSwMs] = useState(0)
  const [laps, setLaps] = useState<number[]>([])
  const swStartRef = useRef<number>(0)

  useEffect(() => {
    if (!swRunning) return
    swStartRef.current = Date.now() - swMs
    const handle = window.setInterval(() => {
      setSwMs(Date.now() - swStartRef.current)
    }, 40)
    return () => window.clearInterval(handle)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [swRunning])

  const tabs: { id: ToolTab; label: string }[] = [
    { id: 'calc', label: t('toolCalc') },
    { id: 'notes', label: t('toolNotes') },
    { id: 'habits', label: t('toolHabits') },
    { id: 'gpa', label: t('toolGpa') },
    { id: 'stopwatch', label: t('toolStopwatch') },
  ]

  return (
    <PageFrame className="page-stack">
      <PageHeading eyebrow={t('toolsNav')} title={t('toolsNav')} subtitle={t('toolsSubtitle')} />

      <div className="tools-tabs" role="tablist" aria-label={t('toolsNav')}>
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

      {tab === 'calc' && (
        <div className="grid grid--2">
          <Card>
            <h2 className="section-head__title">{t('toolCalc')}</h2>
            <div className="calc-display" style={{ marginTop: 10 }}>
              <div className="calc-display__expr">{expr || '0'}</div>
              <div className="calc-display__result">{calcEval.ok ? calcEval.formatted : '—'}</div>
            </div>
            <div className="row" style={{ marginTop: 10, gap: 8 }}>
              <TextInput
                value={expr}
                onChange={(e) => setExpr(e.target.value)}
                aria-label={t('calcExpression')}
                placeholder="sqrt(144) + 0xFF"
              />
              <Button size="sm" variant="secondary" onClick={() => setExpr('')}>{t('calcClear')}</Button>
            </div>
            <div className="calc-keys">
              {CALC_BUTTONS.map((key) => (
                <button
                  key={key}
                  type="button"
                  className={`calc-key ${key === '=' ? 'calc-key--eq' : '+-×÷%^()'.includes(key) ? 'calc-key--op' : ''}`}
                  onClick={() => pressKey(key)}
                >
                  {key}
                </button>
              ))}
            </div>
            <div className="row row--wrap" style={{ marginTop: 10, gap: 6 }}>
              {['sqrt(', 'log(', 'ln(', 'sin(', 'cos(', 'pi', '0x', '0b'].map((fn) => (
                <Button key={fn} size="sm" variant="ghost" onClick={() => setExpr((p) => `${p}${fn}`)}>{fn}</Button>
              ))}
            </div>
            {history.length > 0 && (
              <div style={{ marginTop: 14 }}>
                {history.map((item, idx) => (
                  <button
                    key={`${item.expr}-${idx}`}
                    type="button"
                    className="t-xs t-muted"
                    style={{ display: 'block', padding: '3px 0' }}
                    onClick={() => setExpr(item.result)}
                  >
                    {item.expr} = <b>{item.result}</b>
                  </button>
                ))}
              </div>
            )}
          </Card>

          <Card>
            <h2 className="section-head__title">{t('calcBaseTitle')}</h2>
            <div className="form-grid" style={{ marginTop: 10 }}>
              <Field label={en ? 'Input base' : 'نظام الإدخال'}>
                <Select value={String(fromBase)} onChange={(e) => setFromBase(Number(e.target.value) as NumberBase)}>
                  <option value="10">DEC (Base 10)</option>
                  <option value="16">HEX (Base 16)</option>
                  <option value="2">BIN (Base 2)</option>
                  <option value="8">OCT (Base 8)</option>
                </Select>
              </Field>
              <Field label={en ? 'Value' : 'القيمة'}>
                <TextInput value={baseInput} onChange={(e) => setBaseInput(e.target.value)} placeholder="255" />
              </Field>
            </div>
            {baseEval.ok ? (
              <div className="base-grid" style={{ marginTop: 14 }}>
                <div className="base-box"><div className="base-box__label">DEC</div><div className="base-box__value">{baseEval.dec}</div></div>
                <div className="base-box"><div className="base-box__label">HEX</div><div className="base-box__value">{baseEval.hex}</div></div>
                <div className="base-box"><div className="base-box__label">BIN ({baseEval.bits} bit)</div><div className="base-box__value">{baseEval.bin}</div></div>
                <div className="base-box"><div className="base-box__label">OCT</div><div className="base-box__value">{baseEval.oct}</div></div>
              </div>
            ) : (
              <p className="alert alert--warning" style={{ marginTop: 12 }}>{baseEval.error}</p>
            )}
          </Card>
        </div>
      )}

      {tab === 'notes' && (
        <div className="page-stack">
          <Card>
            <h2 className="section-head__title">{t('noteNew')}</h2>
            <div className="form-grid" style={{ marginTop: 10 }}>
              <Field label={t('noteTitle')}>
                <TextInput value={noteTitle} onChange={(e) => setNoteTitle(e.target.value)} maxLength={120} placeholder={en ? 'Binary search template' : 'مثلاً: كود Binary Search'} />
              </Field>
              <Field label={t('noteLang')}>
                <Select value={noteLang} onChange={(e) => setNoteLang(e.target.value)}>
                  {NOTE_LANGUAGES.map((lang) => <option key={lang} value={lang}>{lang.toUpperCase()}</option>)}
                </Select>
              </Field>
              <Field label={t('noteBody')} className="form-grid__full">
                <TextArea rows={4} value={noteBody} onChange={(e) => setNoteBody(e.target.value)} placeholder={en ? 'Write notes or paste code…' : 'اكتب ملاحظاتك أو الكود هنا…'} />
              </Field>
            </div>
            <div className="row row--end" style={{ marginTop: 10 }}>
              <Button variant="primary" leadingIcon={<PlusIcon size={16} />} onClick={() => { void addNote() }}>{t('save')}</Button>
            </div>
          </Card>

          <Card>
            <div className="row row--between" style={{ marginBottom: 12, gap: 10, flexWrap: 'wrap' }}>
              <h2 className="section-head__title">{t('toolNotes')} ({quickNotes.length})</h2>
              <TextInput value={noteSearch} onChange={(e) => setNoteSearch(e.target.value)} placeholder={en ? 'Search notes…' : 'ابحث في الملاحظات…'} style={{ maxWidth: 240 }} />
            </div>
            {filteredNotes.length === 0 ? (
              <p className="t-sm t-muted">{t('noteEmpty')}</p>
            ) : (
              <div className="note-grid">
                {filteredNotes.map((note) => (
                  <article key={note.id} className="note-card">
                    <div className="row row--between">
                      <b>{note.title}</b>
                      <span className="t-xs t-muted">{(note.language || 'text').toUpperCase()}</span>
                    </div>
                    <pre className="note-card__code">{note.body}</pre>
                    <div className="row row--end" style={{ gap: 6 }}>
                      <Button size="sm" variant="secondary" onClick={() => { void copyNote(note.body || note.title) }}>{en ? 'Copy' : 'نسخ'}</Button>
                      <IconButton label={t('delete')} size="sm" variant="danger" onClick={() => { void deleteQuickNote(note.id) }}>
                        <TrashIcon size={15} />
                      </IconButton>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {tab === 'habits' && (
        <Card>
          <h2 className="section-head__title">{t('toolHabits')}</h2>
          <div className="row" style={{ marginTop: 10, gap: 8 }}>
            <TextInput
              value={habitInput}
              onChange={(e) => setHabitInput(e.target.value)}
              placeholder={t('habitPlaceholder')}
              onKeyDown={(e) => { if (e.key === 'Enter') void submitHabit() }}
            />
            <Button variant="primary" leadingIcon={<PlusIcon size={16} />} onClick={() => { void submitHabit() }}>{t('habitNew')}</Button>
          </div>
          <div className="habit-list" style={{ marginTop: 16 }}>
            {habits.length === 0 && <p className="t-sm t-muted">{t('habitEmpty')}</p>}
            {habits.map((habit) => {
              const doneToday = habit.completedDates.includes(today)
              const streak = computeHabitStreak(habit.completedDates, today)
              return (
                <div key={habit.id} className={`habit-row ${doneToday ? 'habit-row--done' : ''}`}>
                  <div className="row" style={{ gap: 10 }}>
                    <button
                      type="button"
                      className={`task-check ${doneToday ? 'task-check--done' : ''}`}
                      aria-label={habit.title}
                      onClick={() => { void toggleHabitDate(habit.id, today) }}
                    >
                      {doneToday && <CheckIcon size={15} />}
                    </button>
                    <div>
                      <b>{habit.title}</b>
                      <p className="t-xs t-muted">{streak} {t('habitStreak')}</p>
                    </div>
                  </div>
                  <div className="row" style={{ gap: 10 }}>
                    <div className="habit-days" aria-hidden="true">
                      {days7.map((d) => (
                        <span key={d} className={`habit-day ${habit.completedDates.includes(d) ? 'habit-day--on' : ''}`}>
                          {d.slice(8)}
                        </span>
                      ))}
                    </div>
                    <IconButton label={t('delete')} size="sm" variant="danger" onClick={() => { void deleteHabit(habit.id) }}>
                      <TrashIcon size={15} />
                    </IconButton>
                  </div>
                </div>
              )
            })}
          </div>
        </Card>
      )}

      {tab === 'gpa' && (
        <Card>
          <div className="row row--between" style={{ marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
            <div>
              <h2 className="section-head__title">{t('gpaTitle')}</h2>
              <p className="t-sm t-muted">{t('gpaResult')}: <strong style={{ color: 'var(--clay-strong)', fontSize: '1.2rem' }}>{gpaSummary.gpa.toFixed(2)} / 4.00</strong> · {gpaSummary.totalCredits} {t('gpaCredits')}</p>
            </div>
            <Button
              size="sm"
              variant="primary"
              leadingIcon={<PlusIcon size={15} />}
              onClick={() => setCourses((prev) => [...prev, { id: `c_${Date.now()}`, name: `${t('gpaCourse')} ${prev.length + 1}`, credits: 3, grade: 'A' }])}
            >
              {t('gpaAddCourse')}
            </Button>
          </div>
          <div className="page-stack" style={{ gap: 10 }}>
            {courses.map((course) => (
              <div key={course.id} className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                <TextInput
                  value={course.name}
                  style={{ flex: 2, minWidth: 140 }}
                  onChange={(e) => setCourses((prev) => prev.map((c) => (c.id === course.id ? { ...c, name: e.target.value } : c)))}
                />
                <TextInput
                  type="number"
                  min={1}
                  max={12}
                  value={course.credits}
                  style={{ width: 84 }}
                  aria-label={t('gpaCredits')}
                  onChange={(e) => setCourses((prev) => prev.map((c) => (c.id === course.id ? { ...c, credits: Math.max(1, Number(e.target.value) || 1) } : c)))}
                />
                <Select
                  value={course.grade}
                  style={{ width: 100 }}
                  aria-label={t('gpaGrade')}
                  onChange={(e) => setCourses((prev) => prev.map((c) => (c.id === course.id ? { ...c, grade: e.target.value } : c)))}
                >
                  {Object.keys(GRADE_POINTS).map((g) => <option key={g} value={g}>{g} ({GRADE_POINTS[g].toFixed(1)})</option>)}
                </Select>
                <IconButton
                  label={t('delete')}
                  size="sm"
                  variant="danger"
                  disabled={courses.length <= 1}
                  onClick={() => setCourses((prev) => prev.filter((c) => c.id !== course.id))}
                >
                  <TrashIcon size={15} />
                </IconButton>
              </div>
            ))}
          </div>
        </Card>
      )}

      {tab === 'stopwatch' && (
        <Card>
          <h2 className="section-head__title">{t('toolStopwatch')}</h2>
          <div className="calc-display" style={{ marginTop: 12, textAlign: 'center' }}>
            <div className="calc-display__result" style={{ fontSize: '2.6rem' }}>{formatStopwatch(swMs)}</div>
          </div>
          <div className="row" style={{ justifyContent: 'center', marginTop: 14, gap: 10 }}>
            {swRunning ? (
              <Button variant="primary" onClick={() => setSwRunning(false)}>{t('stopwatchPause')}</Button>
            ) : (
              <Button variant="primary" onClick={() => setSwRunning(true)}>{t('stopwatchStart')}</Button>
            )}
            <Button variant="secondary" disabled={!swRunning && swMs === 0} onClick={() => setLaps((prev) => [swMs, ...prev])}>{t('stopwatchLap')}</Button>
            <Button variant="ghost" onClick={() => { setSwRunning(false); setSwMs(0); setLaps([]) }}>{t('stopwatchReset')}</Button>
          </div>
          {laps.length > 0 && (
            <div style={{ marginTop: 16 }}>
              <p className="t-xs t-muted" style={{ fontWeight: 700, marginBottom: 6 }}>{t('stopwatchLaps')}</p>
              {laps.map((lap, idx) => (
                <div key={`${lap}-${idx}`} className="row row--between t-sm" style={{ padding: '4px 0', borderBottom: '1px solid var(--line)' }}>
                  <span>#{laps.length - idx}</span>
                  <span className="numeric">{formatStopwatch(lap)}</span>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}
    </PageFrame>
  )
}
