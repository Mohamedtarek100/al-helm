import { useEffect, useMemo, useRef, useState } from 'react'
import { Button, IconButton } from '../components/Button'
import { Card } from '../components/Card'
import { Field, Select, TextArea, TextInput } from '../components/Field'
import { CheckIcon, PlusIcon, TrashIcon } from '../components/icons'
import { BudgetPanel, CheatSheetPanel, DevUtilsPanel, FlashcardsPanel } from '../components/ToolsProPanels'
import { CodingDrillsPanel, CronColorUnitPanel, MarkdownEditorPanel } from '../components/ToolsV18Panels'
import { MobileHubPanel } from '../components/MobileHubPanel'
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
  updateQuickNote,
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
import { bitwiseCalc, calculateTargetGpa, inspectAscii, type BitwiseOp } from '../services/devUtils'

type ToolTab = 'calc' | 'mobile' | 'devtools' | 'drills' | 'markdown' | 'cronunits' | 'flashcards' | 'budget' | 'cheatsheet' | 'notes' | 'habits' | 'gpa' | 'stopwatch'

const CALC_BUTTONS = [
  '(', ')', '%', '÷',
  '7', '8', '9', '×',
  '4', '5', '6', '-',
  '1', '2', '3', '+',
  '0', '.', '^', '=',
]

const NOTE_LANGUAGES = ['text', 'ts', 'py', 'cpp', 'sql', 'bash', 'json']

function lastNDays(anchor: string, count: number): string[] {
  const out: string[] = []
  const base = new Date(`${anchor}T12:00:00`)
  for (let offset = count - 1; offset >= 0; offset -= 1) {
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
  const isCs = settings.workspaceTheme === 'cs'
  const [tab, setTab] = useState<ToolTab>('calc')

  /* ---- Calculator, Base Converter, Bitwise & ASCII ---- */
  const [expr, setExpr] = useState(isCs ? '2^10 + 256' : '25 * 4 + 18')
  const [history, setHistory] = useState<Array<{ expr: string; result: string }>>([])
  const [baseInput, setBaseInput] = useState('255')
  const [fromBase, setFromBase] = useState<NumberBase>(10)
  const [bitA, setBitA] = useState('0xF0')
  const [bitB, setBitB] = useState('0x0F')
  const [bitOp, setBitOp] = useState<BitwiseOp>('XOR')
  const [asciiText, setAsciiText] = useState('4uLife')

  const calcEval = useMemo(() => evaluateExpression(expr), [expr])
  const baseEval = useMemo(() => convertNumberBase(baseInput, fromBase), [baseInput, fromBase])
  const bitEval = useMemo(() => bitwiseCalc(bitA, bitB, bitOp), [bitA, bitB, bitOp])
  const asciiRows = useMemo(() => inspectAscii(asciiText), [asciiText])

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

  /* ---- Quick Notes / Snippets (with Pin + Edit) ---- */
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null)
  const [noteTitle, setNoteTitle] = useState('')
  const [noteBody, setNoteBody] = useState('')
  const [noteLang, setNoteLang] = useState('ts')
  const [noteSearch, setNoteSearch] = useState('')
  const quickNotes = useMemo(() => settings.quickNotes ?? [], [settings.quickNotes])
  const filteredNotes = useMemo(() => {
    const q = noteSearch.trim().toLowerCase()
    const base = q
      ? quickNotes.filter((n) => n.title.toLowerCase().includes(q) || n.body.toLowerCase().includes(q))
      : quickNotes
    return [...base].sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)))
  }, [quickNotes, noteSearch])

  const saveNote = async () => {
    if (!noteTitle.trim() && !noteBody.trim()) return
    try {
      if (editingNoteId) {
        await updateQuickNote(editingNoteId, { title: noteTitle.trim() || (en ? 'Snippet' : 'ملاحظة'), body: noteBody, language: noteLang })
        setEditingNoteId(null)
      } else {
        await createQuickNote({ title: noteTitle.trim() || (en ? 'Snippet' : 'ملاحظة سريعة'), body: noteBody, language: noteLang })
      }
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

  /* ---- Daily Habits (with 30-day completion %) ---- */
  const [habitInput, setHabitInput] = useState('')
  const today = todayKey()
  const days7 = useMemo(() => lastNDays(today, 7), [today])
  const days30Set = useMemo(() => new Set(lastNDays(today, 30)), [today])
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

  /* ---- GPA Calculator + Target GPA Simulator ---- */
  const [courses, setCourses] = useState<Array<{ id: string; name: string; credits: number; grade: string }>>(() => (
    isCs
      ? [
          { id: 'c1', name: en ? 'Data Structures' : 'هياكل البيانات', credits: 3, grade: 'A' },
          { id: 'c2', name: en ? 'Algorithms' : 'الخوارزميات', credits: 3, grade: 'A-' },
          { id: 'c3', name: en ? 'Databases' : 'قواعد البيانات', credits: 3, grade: 'B+' },
        ]
      : [
          { id: 'c1', name: en ? 'Design Foundations' : 'أساسيات التصميم', credits: 3, grade: 'A' },
          { id: 'c2', name: en ? 'History of Art' : 'تاريخ الفن', credits: 3, grade: 'A-' },
          { id: 'c3', name: en ? 'Drawing Studio' : 'استوديو الرسم', credits: 3, grade: 'A' },
        ]
  ))
  const gpaSummary = useMemo(() => calculateGpa(courses), [courses])
  const [curGpa, setCurGpa] = useState(3.2)
  const [doneCreds, setDoneCreds] = useState(60)
  const [targetGpa, setTargetGpa] = useState(3.4)
  const [nextCreds, setNextCreds] = useState(18)
  const targetSim = useMemo(() => calculateTargetGpa({
    currentGpa: curGpa,
    completedCredits: doneCreds,
    targetGpa,
    upcomingCredits: nextCreds,
  }), [curGpa, doneCreds, targetGpa, nextCreds])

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

  const allTabs: { id: ToolTab; label: string; csOnly?: boolean }[] = [
    { id: 'calc', label: isCs ? t('toolCalc') : (en ? 'Calculator' : 'الحاسبة') },
    { id: 'mobile', label: en ? 'Mobile Hub' : 'تحكم الموبايل' },
    { id: 'devtools', label: t('toolsDevUtils'), csOnly: true },
    { id: 'drills', label: t('toolsCodingDrills'), csOnly: true },
    { id: 'markdown', label: t('toolsMarkdown'), csOnly: true },
    { id: 'cronunits', label: t('toolsCronUnits'), csOnly: true },
    { id: 'cheatsheet', label: t('toolsCheatSheet'), csOnly: true },
    { id: 'notes', label: isCs ? t('toolNotes') : (en ? 'Quick Notes' : 'ملاحظات سريعة') },
    { id: 'habits', label: t('toolHabits') },
    { id: 'flashcards', label: t('toolsFlashcards') },
    { id: 'budget', label: t('toolsBudget') },
    { id: 'gpa', label: t('toolGpa') },
    { id: 'stopwatch', label: t('toolStopwatch') },
  ]
  const tabs = allTabs.filter((item) => isCs || !item.csOnly)
  const effectiveTab: ToolTab = tabs.some((item) => item.id === tab) ? tab : 'calc'

  return (
    <PageFrame className="page-stack">
      <PageHeading
        eyebrow={t('toolsNav')}
        title={t('toolsNav')}
        subtitle={isCs ? t('toolsSubtitle') : (en ? 'Everyday study & mobile tools: Calculator, Mobile Hub, Notes, Habits, Flashcards, Budget, GPA & Stopwatch.' : 'أدوات المذاكرة والموبايل اليومية: الحاسبة، تحكم الموبايل، الملاحظات، العادات، البطاقات، الميزانية، المعدل، وساعة الإيقاف.')}
      />

      <div className="tools-tabs" role="tablist" aria-label={t('toolsNav')}>
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={effectiveTab === item.id}
            className={`tools-tab ${effectiveTab === item.id ? 'tools-tab--active' : ''}`}
            onClick={() => setTab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {effectiveTab === 'calc' && (
        <div className="page-stack">
          <div className={isCs ? 'grid grid--2' : 'page-stack'}>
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
                  placeholder={isCs ? 'sqrt(144) + 0xFF' : 'sqrt(144) + 25'}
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
                {(isCs ? ['sqrt(', 'log(', 'ln(', 'sin(', 'cos(', 'pi', '0x', '0b'] : ['sqrt(', 'log(', 'ln(', 'sin(', 'cos(', 'pi']).map((fn) => (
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

            {isCs && (
            <div className="page-stack">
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

              <Card>
                <h2 className="section-head__title">{en ? 'Bitwise & ASCII Inspector' : 'العمليات المنطقية (Bitwise) وفحص ASCII'}</h2>
                <div className="row row--wrap" style={{ gap: 8, marginTop: 10 }}>
                  <TextInput value={bitA} onChange={(e) => setBitA(e.target.value)} style={{ flex: 1, minWidth: 90 }} aria-label="Operand A" />
                  <Select value={bitOp} onChange={(e) => setBitOp(e.target.value as BitwiseOp)} style={{ width: 92 }} aria-label="Bitwise operator">
                    <option value="AND">AND &amp;</option>
                    <option value="OR">OR |</option>
                    <option value="XOR">XOR ^</option>
                    <option value="SHL">SHL &lt;&lt;</option>
                    <option value="SHR">SHR &gt;&gt;&gt;</option>
                    <option value="NOT">NOT ~</option>
                  </Select>
                  {bitOp !== 'NOT' && (
                    <TextInput value={bitB} onChange={(e) => setBitB(e.target.value)} style={{ flex: 1, minWidth: 90 }} aria-label="Operand B" />
                  )}
                </div>
                {bitEval.ok ? (
                  <div className="base-grid" style={{ marginTop: 10 }}>
                    <div className="base-box"><div className="base-box__label">DEC / HEX</div><div className="base-box__value">{bitEval.dec} ({bitEval.hex})</div></div>
                    <div className="base-box"><div className="base-box__label">BIN</div><div className="base-box__value">{bitEval.bin}</div></div>
                  </div>
                ) : (
                  <p className="t-xs t-muted" style={{ marginTop: 8 }}>{bitEval.error}</p>
                )}

                <div style={{ marginTop: 14 }}>
                  <Field label={en ? 'ASCII / Char codes' : 'أكواد ASCII للأحرف'}>
                    <TextInput value={asciiText} onChange={(e) => setAsciiText(e.target.value)} maxLength={16} />
                  </Field>
                  <div className="row row--wrap" style={{ gap: 6, marginTop: 8 }}>
                    {asciiRows.map((row, idx) => (
                      <span key={`${row.char}-${idx}`} className="base-box" style={{ padding: '4px 8px', fontSize: 11 }}>
                        <b>{row.char}</b> · {row.dec} · {row.hex}
                      </span>
                    ))}
                  </div>
                </div>
              </Card>
            </div>
            )}
          </div>
        </div>
      )}

      {effectiveTab === 'mobile' && <MobileHubPanel />}
      {effectiveTab === 'devtools' && isCs && <DevUtilsPanel />}
      {effectiveTab === 'drills' && isCs && <CodingDrillsPanel />}
      {effectiveTab === 'markdown' && isCs && <MarkdownEditorPanel />}
      {effectiveTab === 'cronunits' && isCs && <CronColorUnitPanel />}
      {effectiveTab === 'flashcards' && <FlashcardsPanel />}
      {effectiveTab === 'budget' && <BudgetPanel />}
      {effectiveTab === 'cheatsheet' && isCs && <CheatSheetPanel />}

      {effectiveTab === 'notes' && (
        <div className="page-stack">
          <Card>
            <h2 className="section-head__title">{editingNoteId ? (en ? 'Edit note' : 'تعديل الملاحظة') : t('noteNew')}</h2>
            <div className="form-grid" style={{ marginTop: 10 }}>
              <Field label={t('noteTitle')} className={isCs ? undefined : 'form-grid__full'}>
                <TextInput
                  value={noteTitle}
                  onChange={(e) => setNoteTitle(e.target.value)}
                  maxLength={120}
                  placeholder={isCs ? (en ? 'Binary search template' : 'مثلاً: كود Binary Search') : (en ? 'Study summary or idea…' : 'مثلاً: ملخص درس اليوم أو فكرة لطيفة…')}
                />
              </Field>
              {isCs && (
                <Field label={t('noteLang')}>
                  <Select value={noteLang} onChange={(e) => setNoteLang(e.target.value)}>
                    {NOTE_LANGUAGES.map((lang) => <option key={lang} value={lang}>{lang.toUpperCase()}</option>)}
                  </Select>
                </Field>
              )}
              <Field label={t('noteBody')} className="form-grid__full">
                <TextArea
                  rows={4}
                  value={noteBody}
                  onChange={(e) => setNoteBody(e.target.value)}
                  placeholder={isCs ? (en ? 'Write notes or paste code…' : 'اكتب ملاحظاتك أو الكود هنا…') : (en ? 'Write your thoughts or study notes…' : 'اكتبي ملاحظاتك أو ملخصاتك هنا…')}
                />
              </Field>
            </div>
            <div className="row row--end" style={{ marginTop: 10, gap: 8 }}>
              {editingNoteId && (
                <Button variant="ghost" onClick={() => { setEditingNoteId(null); setNoteTitle(''); setNoteBody('') }}>{t('cancel')}</Button>
              )}
              <Button variant="primary" leadingIcon={<PlusIcon size={16} />} onClick={() => { void saveNote() }}>{t('save')}</Button>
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
                      <b>{note.pinned ? '📌 ' : ''}{note.title}</b>
                      <span className="t-xs t-muted">{(note.language || 'text').toUpperCase()}</span>
                    </div>
                    <pre className="note-card__code">{note.body}</pre>
                    <div className="row row--end" style={{ gap: 6, flexWrap: 'wrap' }}>
                      <Button size="sm" variant="ghost" onClick={() => { void updateQuickNote(note.id, { pinned: !note.pinned }) }}>
                        {note.pinned ? (en ? 'Unpin' : 'فك التثبيت') : (en ? 'Pin' : 'تثبيت')}
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => {
                        setEditingNoteId(note.id)
                        setNoteTitle(note.title)
                        setNoteBody(note.body)
                        setNoteLang(note.language || 'text')
                      }}>{en ? 'Edit' : 'تعديل'}</Button>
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

      {effectiveTab === 'habits' && (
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
              const done30 = habit.completedDates.filter((d) => days30Set.has(d)).length
              const pct30 = Math.round((done30 / 30) * 100)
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
                      <p className="t-xs t-muted">{streak} {t('habitStreak')} · 30d: {pct30}%</p>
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

      {effectiveTab === 'gpa' && (
        <div className="page-stack">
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

          <Card>
            <h2 className="section-head__title">{en ? 'Target Cumulative GPA Simulator' : 'محاكي المعدل التراكمي المستهدف'}</h2>
            <div className="form-grid" style={{ marginTop: 10 }}>
              <Field label={en ? 'Current cumulative GPA' : 'المعدل التراكمي الحالي'}>
                <TextInput type="number" step="0.05" min={0} max={4} value={curGpa} onChange={(e) => setCurGpa(Number(e.target.value) || 0)} />
              </Field>
              <Field label={en ? 'Completed credits' : 'الساعات المنجزة'}>
                <TextInput type="number" min={0} max={300} value={doneCreds} onChange={(e) => setDoneCreds(Number(e.target.value) || 0)} />
              </Field>
              <Field label={en ? 'Target cumulative GPA' : 'المعدل المستهدف'}>
                <TextInput type="number" step="0.05" min={0} max={4} value={targetGpa} onChange={(e) => setTargetGpa(Number(e.target.value) || 0)} />
              </Field>
              <Field label={en ? 'Upcoming semester credits' : 'ساعات الترم القادم'}>
                <TextInput type="number" min={1} max={30} value={nextCreds} onChange={(e) => setNextCreds(Number(e.target.value) || 1)} />
              </Field>
            </div>
            {targetSim.ok && (
              <p className={`alert ${targetSim.achievable ? 'alert--info' : 'alert--warning'}`} style={{ marginTop: 12 }}>
                {en
                  ? `Required GPA next semester: ${targetSim.requiredGpa.toFixed(2)} / 4.00${targetSim.achievable ? '' : ' (exceeds 4.00 — spread across more semesters)'}`
                  : `المعدل المطلوب في الترم القادم: ${targetSim.requiredGpa.toFixed(2)} / 4.00${targetSim.achievable ? '' : ' (أكبر من 4.00 — محتاج أكثر من ترم)'}`}
              </p>
            )}
          </Card>
        </div>
      )}

      {effectiveTab === 'stopwatch' && (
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
