import { useMemo, useState } from 'react'
import { Button, IconButton } from './Button'
import { Card } from './Card'
import { Field, Select, TextArea, TextInput } from './Field'
import { PlusIcon, TrashIcon } from './icons'
import { DonutBreakdownSvg } from './AnalyticsCharts'
import { useI18n } from '../i18n/useI18n'
import { useToast } from './toastContext'
import { todayKey } from '../services/date'
import {
  createExpense,
  createFlashcard,
  deleteExpense,
  deleteFlashcard,
  reviewFlashcard,
  setMonthlyBudget,
  useSettings,
} from '../services/store'
import {
  base64Decode,
  base64Encode,
  decodeJwtPayload,
  formatJson,
  generateSecurePassword,
  generateUuid,
  minifyJson,
  testRegex,
  urlDecode,
  urlEncode,
} from '../services/devUtils'
import { CS_CHEAT_SHEET, type CheatSheetItem } from '../services/csReferenceData'

/* ================================================================== */
/* 1. Dev Utilities Toolkit                                            */
/* ================================================================== */
export function DevUtilsPanel() {
  const { language, t } = useI18n()
  const en = language === 'en'
  const { notify } = useToast()
  const [sub, setSub] = useState<'json' | 'codec' | 'jwt' | 'regex' | 'gen'>('json')

  const [jsonInput, setJsonInput] = useState('{"app":"4uLife","version":"1.7.0","features":["analytics","ai","tools"]}')
  const [jsonOut, setJsonOut] = useState('')
  const [jsonErr, setJsonErr] = useState<string | null>(null)

  const [codecIn, setCodecIn] = useState('Hello 4uLife CS Pro!')
  const [codecOut, setCodecOut] = useState('')

  const [jwtInput, setJwtInput] = useState('')
  const jwtDecoded = useMemo(() => (jwtInput.trim() ? decodeJwtPayload(jwtInput) : null), [jwtInput])

  const [rxPattern, setRxPattern] = useState('([a-zA-Z0-9._-]+)@([a-zA-Z0-9.-]+)')
  const [rxFlags, setRxFlags] = useState('g')
  const [rxSample, setRxSample] = useState('Contact: dev@4ulife.app or team@example.com')
  const rxResult = useMemo(() => testRegex(rxPattern, rxFlags, rxSample), [rxPattern, rxFlags, rxSample])

  const [uuid, setUuid] = useState(() => generateUuid())
  const [pwdLen, setPwdLen] = useState(18)
  const [pwdSym, setPwdSym] = useState(true)
  const [pwd, setPwd] = useState(() => generateSecurePassword(18, true))

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      notify(t('noteCopied'), 'success')
    } catch {
      notify(t('retry'), 'warning')
    }
  }

  return (
    <Card>
      <div className="row row--wrap" style={{ gap: 6, marginBottom: 14 }}>
        {([
          { id: 'json', label: 'JSON' },
          { id: 'codec', label: 'Base64 / URL' },
          { id: 'jwt', label: 'JWT Inspector' },
          { id: 'regex', label: 'Regex Tester' },
          { id: 'gen', label: 'UUID & Password' },
        ] as const).map((item) => (
          <Button key={item.id} size="sm" variant={sub === item.id ? 'primary' : 'secondary'} onClick={() => setSub(item.id)}>
            {item.label}
          </Button>
        ))}
      </div>

      {sub === 'json' && (
        <div className="page-stack" style={{ gap: 10 }}>
          <Field label={en ? 'Raw JSON' : 'نص JSON'}>
            <TextArea rows={5} value={jsonInput} onChange={(e) => setJsonInput(e.target.value)} />
          </Field>
          <div className="row row--wrap" style={{ gap: 8 }}>
            <Button size="sm" variant="primary" onClick={() => {
              const r = formatJson(jsonInput, 2)
              if (r.ok) { setJsonOut(r.output); setJsonErr(null) } else setJsonErr(r.error)
            }}>{en ? 'Format (2 spaces)' : 'تنسيق مرتب'}</Button>
            <Button size="sm" variant="secondary" onClick={() => {
              const r = minifyJson(jsonInput)
              if (r.ok) { setJsonOut(r.output); setJsonErr(null) } else setJsonErr(r.error)
            }}>{en ? 'Minify' : 'ضغط (Minify)'}</Button>
            {jsonOut && <Button size="sm" variant="ghost" onClick={() => { void copy(jsonOut) }}>{en ? 'Copy output' : 'نسخ الناتج'}</Button>}
          </div>
          {jsonErr && <p className="alert alert--danger">{jsonErr}</p>}
          {jsonOut && <pre className="devtool-output">{jsonOut}</pre>}
        </div>
      )}

      {sub === 'codec' && (
        <div className="page-stack" style={{ gap: 10 }}>
          <Field label={en ? 'Input text' : 'النص المدخل'}>
            <TextArea rows={3} value={codecIn} onChange={(e) => setCodecIn(e.target.value)} />
          </Field>
          <div className="row row--wrap" style={{ gap: 8 }}>
            <Button size="sm" variant="primary" onClick={() => { const r = base64Encode(codecIn); setCodecOut(r.ok ? r.output : r.error) }}>Base64 Encode</Button>
            <Button size="sm" variant="secondary" onClick={() => { const r = base64Decode(codecIn); setCodecOut(r.ok ? r.output : r.error) }}>Base64 Decode</Button>
            <Button size="sm" variant="secondary" onClick={() => setCodecOut(urlEncode(codecIn))}>URL Encode</Button>
            <Button size="sm" variant="secondary" onClick={() => { const r = urlDecode(codecIn); setCodecOut(r.ok ? r.output : r.error) }}>URL Decode</Button>
            {codecOut && <Button size="sm" variant="ghost" onClick={() => { void copy(codecOut) }}>{en ? 'Copy' : 'نسخ'}</Button>}
          </div>
          {codecOut && <pre className="devtool-output">{codecOut}</pre>}
        </div>
      )}

      {sub === 'jwt' && (
        <div className="page-stack" style={{ gap: 10 }}>
          <Field label={en ? 'Paste JWT (local client-side inspect only — never sent anywhere)' : 'الصق JWT (فحص محلي على جهازك فقط بدون إرسال لأي سيرفر)'}>
            <TextArea rows={3} value={jwtInput} onChange={(e) => setJwtInput(e.target.value)} placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..." />
          </Field>
          {jwtDecoded && (jwtDecoded.ok ? (
            <div className="grid grid--2">
              <div>
                <p className="t-xs t-muted" style={{ fontWeight: 700, marginBottom: 4 }}>HEADER</p>
                <pre className="devtool-output">{JSON.stringify(jwtDecoded.data.header, null, 2)}</pre>
              </div>
              <div>
                <p className="t-xs t-muted" style={{ fontWeight: 700, marginBottom: 4 }}>
                  PAYLOAD {jwtDecoded.data.expired !== null && (jwtDecoded.data.expired ? '· EXPIRED' : '· ACTIVE')}
                </p>
                <pre className="devtool-output">{JSON.stringify(jwtDecoded.data.payload, null, 2)}</pre>
                {jwtDecoded.data.expiresAt && <p className="t-xs t-muted" style={{ marginTop: 4 }}>exp: {jwtDecoded.data.expiresAt}</p>}
              </div>
            </div>
          ) : (
            <p className="alert alert--warning">{jwtDecoded.error}</p>
          ))}
        </div>
      )}

      {sub === 'regex' && (
        <div className="page-stack" style={{ gap: 10 }}>
          <div className="form-grid">
            <Field label={en ? 'Pattern' : 'التعبير النمطي (Pattern)'}>
              <TextInput value={rxPattern} onChange={(e) => setRxPattern(e.target.value)} />
            </Field>
            <Field label={en ? 'Flags' : 'الأعلام (Flags)'}>
              <TextInput value={rxFlags} onChange={(e) => setRxFlags(e.target.value)} maxLength={6} />
            </Field>
            <Field label={en ? 'Test string' : 'نص الاختبار'} className="form-grid__full">
              <TextArea rows={3} value={rxSample} onChange={(e) => setRxSample(e.target.value)} />
            </Field>
          </div>
          {rxResult.ok ? (
            <div className="devtool-output">
              {rxResult.matches.length === 0
                ? (en ? 'No matches found.' : 'لا توجد مطابقات.')
                : rxResult.matches.map((m, i) => `#${i + 1} [${m.index}]: "${m.match}"${m.groups.length ? `  groups=[${m.groups.join(', ')}]` : ''}`).join('\n')}
            </div>
          ) : (
            <p className="alert alert--danger">{rxResult.error}</p>
          )}
        </div>
      )}

      {sub === 'gen' && (
        <div className="grid grid--2">
          <div className="page-stack" style={{ gap: 8 }}>
            <p className="t-sm" style={{ fontWeight: 800 }}>UUID v4</p>
            <pre className="devtool-output">{uuid}</pre>
            <div className="row" style={{ gap: 8 }}>
              <Button size="sm" variant="primary" onClick={() => setUuid(generateUuid())}>{en ? 'Regenerate' : 'توليد جديد'}</Button>
              <Button size="sm" variant="secondary" onClick={() => { void copy(uuid) }}>{en ? 'Copy' : 'نسخ'}</Button>
            </div>
          </div>
          <div className="page-stack" style={{ gap: 8 }}>
            <p className="t-sm" style={{ fontWeight: 800 }}>{en ? 'Crypto Password Generator' : 'مولّد كلمات مرور قوية'}</p>
            <pre className="devtool-output">{pwd}</pre>
            <div className="row row--wrap" style={{ gap: 8, alignItems: 'center' }}>
              <TextInput type="number" min={8} max={64} value={pwdLen} style={{ width: 76 }} onChange={(e) => {
                const v = Math.max(8, Math.min(64, Number(e.target.value) || 16))
                setPwdLen(v)
                setPwd(generateSecurePassword(v, pwdSym))
              }} />
              <Button size="sm" variant={pwdSym ? 'primary' : 'secondary'} onClick={() => {
                const next = !pwdSym
                setPwdSym(next)
                setPwd(generateSecurePassword(pwdLen, next))
              }}>!@#</Button>
              <Button size="sm" variant="primary" onClick={() => setPwd(generateSecurePassword(pwdLen, pwdSym))}>{en ? 'Generate' : 'توليد'}</Button>
              <Button size="sm" variant="secondary" onClick={() => { void copy(pwd) }}>{en ? 'Copy' : 'نسخ'}</Button>
            </div>
          </div>
        </div>
      )}
    </Card>
  )
}

/* ================================================================== */
/* 2. Spaced-Repetition Flashcards (SM-2)                              */
/* ================================================================== */
export function FlashcardsPanel() {
  const { t, language, formatNumber } = useI18n()
  const en = language === 'en'
  const { notify } = useToast()
  const settings = useSettings()
  const today = todayKey()
  const cards = useMemo(() => settings.flashcards ?? [], [settings.flashcards])

  const [deck, setDeck] = useState('Algorithms')
  const [front, setFront] = useState('')
  const [back, setBack] = useState('')
  const [filterDeck, setFilterDeck] = useState('ALL')
  const [flipped, setFlipped] = useState(false)

  const decks = useMemo(() => ['ALL', ...Array.from(new Set(cards.map((c) => c.deck)))], [cards])
  const visible = useMemo(() => (filterDeck === 'ALL' ? cards : cards.filter((c) => c.deck === filterDeck)), [cards, filterDeck])
  const dueCards = useMemo(() => visible.filter((c) => c.nextReviewDate <= today), [visible, today])
  const activeCard = dueCards[0] ?? null

  const submitCard = async () => {
    if (!front.trim() || !back.trim()) return
    try {
      await createFlashcard({ deck: deck.trim() || 'General', front, back })
      setFront('')
      setBack('')
      notify(t('save'), 'success')
    } catch (error) {
      notify(error instanceof Error ? error.message : t('retry'), 'danger')
    }
  }

  const gradeCard = async (rating: 'again' | 'good' | 'easy') => {
    if (!activeCard) return
    await reviewFlashcard(activeCard.id, rating)
    setFlipped(false)
  }

  return (
    <div className="page-stack">
      <div className="grid grid--2">
        <Card>
          <div className="row row--between" style={{ marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
            <h2 className="section-head__title">{t('toolsFlashcards')}</h2>
            <span className="pro-kpi-delta pro-kpi-delta--up">
              {formatNumber(dueCards.length)} {t('flashcardDue')}
            </span>
          </div>
          {decks.length > 1 && (
            <div className="row row--wrap" style={{ gap: 6, marginBottom: 12 }}>
              {decks.map((d) => (
                <Button key={d} size="sm" variant={filterDeck === d ? 'primary' : 'secondary'} onClick={() => { setFilterDeck(d); setFlipped(false) }}>
                  {d === 'ALL' ? (en ? 'All decks' : 'كل المجموعات') : d}
                </Button>
              ))}
            </div>
          )}

          {activeCard ? (
            <div className="flashcard-stage">
              <div
                role="button"
                tabIndex={0}
                className={`flashcard-card ${flipped ? 'flashcard-card--flipped' : ''}`}
                onClick={() => setFlipped((f) => !f)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setFlipped((f) => !f) } }}
              >
                <span className="flashcard-card__side">
                  {activeCard.deck} · {flipped ? (en ? 'ANSWER' : 'الإجابة') : (en ? 'QUESTION' : 'السؤال')}
                </span>
                <div className="flashcard-card__text">{flipped ? activeCard.back : activeCard.front}</div>
                <span className="t-xs t-muted">{t('flashcardTapFlip')}</span>
              </div>
              {flipped && (
                <div className="row row--wrap" style={{ justifyContent: 'center', gap: 8 }}>
                  <Button size="sm" variant="danger" onClick={() => { void gradeCard('again') }}>{t('flashcardAgain')}</Button>
                  <Button size="sm" variant="secondary" onClick={() => { void gradeCard('good') }}>{t('flashcardGood')}</Button>
                  <Button size="sm" variant="primary" onClick={() => { void gradeCard('easy') }}>{t('flashcardEasy')}</Button>
                </div>
              )}
            </div>
          ) : (
            <p className="t-sm t-muted">
              {cards.length === 0
                ? t('flashcardEmpty')
                : (en ? 'All cards reviewed for today! Come back tomorrow or add new cards.' : 'خلصت مراجعة كل البطاقات المستحقة النهاردة! عاش يا بطل.')}
            </p>
          )}
        </Card>

        <Card>
          <h2 className="section-head__title">{t('flashcardAdd')}</h2>
          <div className="form-grid" style={{ marginTop: 10 }}>
            <Field label={t('flashcardDeck')} className="form-grid__full">
              <TextInput value={deck} onChange={(e) => setDeck(e.target.value)} maxLength={48} placeholder="Algorithms / OS / Networks" />
            </Field>
            <Field label={t('flashcardFront')} className="form-grid__full">
              <TextArea rows={2} value={front} onChange={(e) => setFront(e.target.value)} placeholder={en ? 'What is the time complexity of Dijkstra with min-heap?' : 'ما هو تعقيد خوارزمية Dijkstra باستخدام Min-Heap؟'} />
            </Field>
            <Field label={t('flashcardBack')} className="form-grid__full">
              <TextArea rows={3} value={back} onChange={(e) => setBack(e.target.value)} placeholder="O((V + E) log V)" />
            </Field>
          </div>
          <div className="row row--end" style={{ marginTop: 10 }}>
            <Button variant="primary" leadingIcon={<PlusIcon size={16} />} onClick={() => { void submitCard() }}>{t('flashcardAdd')}</Button>
          </div>
        </Card>
      </div>

      {visible.length > 0 && (
        <Card>
          <h3 className="section-head__title" style={{ marginBottom: 10 }}>{t('toolsFlashcards')} ({formatNumber(visible.length)})</h3>
          <div className="note-grid">
            {visible.map((card) => (
              <div key={card.id} className="note-card">
                <div className="row row--between">
                  <span className="cmdk-item__tag">{card.deck}</span>
                  <span className="t-xs t-muted">{en ? 'Next' : 'التالي'}: {card.nextReviewDate}</span>
                </div>
                <b>{card.front}</b>
                <p className="t-xs t-muted" style={{ whiteSpace: 'pre-wrap' }}>{card.back}</p>
                <div className="row row--end">
                  <IconButton label={t('delete')} size="sm" variant="danger" onClick={() => { void deleteFlashcard(card.id) }}>
                    <TrashIcon size={15} />
                  </IconButton>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  )
}

/* ================================================================== */
/* 3. Personal Budget & Expense Tracker                                */
/* ================================================================== */
const EXPENSE_CATEGORIES = ['Food', 'Transport', 'Tech & Gear', 'Study & Courses', 'Subscriptions', 'Bills', 'Other']
const BUDGET_COLORS = ['var(--clay)', 'var(--dusty-blue)', 'var(--amber)', 'var(--plum)', 'var(--sage)', 'var(--danger)', 'var(--ink-3)']

export function BudgetPanel() {
  const { t, language, formatNumber } = useI18n()
  const en = language === 'en'
  const { notify } = useToast()
  const settings = useSettings()
  const today = todayKey()
  const monthKey = today.slice(0, 7)

  const [kind, setKind] = useState<'expense' | 'income'>('expense')
  const [amount, setAmount] = useState('')
  const [category, setCategory] = useState('Food')
  const [note, setNote] = useState('')
  const [budgetDraft, setBudgetDraft] = useState(String(settings.monthlyBudget ?? 0))

  const all = useMemo(() => settings.expenses ?? [], [settings.expenses])
  const monthEntries = useMemo(() => all.filter((e) => e.date.startsWith(monthKey)), [all, monthKey])
  const totalExpense = monthEntries.filter((e) => e.kind === 'expense').reduce((s, e) => s + e.amount, 0)
  const totalIncome = monthEntries.filter((e) => e.kind === 'income').reduce((s, e) => s + e.amount, 0)
  const budget = settings.monthlyBudget ?? 0
  const usedPct = budget > 0 ? Math.min(100, Math.round((totalExpense / budget) * 100)) : 0
  const overBudget = budget > 0 && totalExpense > budget

  const categorySlices = useMemo(() => {
    const map = new Map<string, number>()
    for (const e of monthEntries) {
      if (e.kind !== 'expense') continue
      map.set(e.category, (map.get(e.category) ?? 0) + e.amount)
    }
    return [...map.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([label, value], i) => ({ label, value: Math.round(value * 100) / 100, color: BUDGET_COLORS[i % BUDGET_COLORS.length] }))
  }, [monthEntries])

  const submitEntry = async () => {
    const num = Number(amount)
    if (!Number.isFinite(num) || num <= 0) return
    try {
      await createExpense({ kind, amount: num, category, note, date: today })
      setAmount('')
      setNote('')
      notify(t('save'), 'success')
    } catch (error) {
      notify(error instanceof Error ? error.message : t('retry'), 'danger')
    }
  }

  return (
    <div className="page-stack">
      <div className="grid grid--2">
        <Card>
          <h2 className="section-head__title">{t('budgetAddEntry')}</h2>
          <div className="row" style={{ gap: 8, marginTop: 10 }}>
            <Button size="sm" variant={kind === 'expense' ? 'primary' : 'secondary'} onClick={() => setKind('expense')}>{t('budgetExpense')}</Button>
            <Button size="sm" variant={kind === 'income' ? 'primary' : 'secondary'} onClick={() => setKind('income')}>{t('budgetIncome')}</Button>
          </div>
          <div className="form-grid" style={{ marginTop: 10 }}>
            <Field label={t('budgetAmount')}>
              <TextInput type="number" min={1} step="0.5" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="150" />
            </Field>
            <Field label={t('budgetCategory')}>
              <Select value={category} onChange={(e) => setCategory(e.target.value)}>
                {EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </Select>
            </Field>
            <Field label={t('budgetNote')} className="form-grid__full">
              <TextInput value={note} onChange={(e) => setNote(e.target.value)} maxLength={120} placeholder={en ? 'Coffee / Course / Metro' : 'قهوة / مواصلات / كورس'} />
            </Field>
          </div>
          <div className="row row--end" style={{ marginTop: 10 }}>
            <Button variant="primary" leadingIcon={<PlusIcon size={16} />} onClick={() => { void submitEntry() }}>{t('save')}</Button>
          </div>
        </Card>

        <Card>
          <h2 className="section-head__title">{t('toolsBudget')} ({monthKey})</h2>
          <div className="row" style={{ gap: 8, marginTop: 10, alignItems: 'flex-end' }}>
            <div style={{ flex: 1 }}>
              <Field label={t('budgetMonthlyTarget')}>
                <TextInput type="number" min={0} value={budgetDraft} onChange={(e) => setBudgetDraft(e.target.value)} />
              </Field>
            </div>
            <Button size="sm" variant="secondary" onClick={() => {
              void setMonthlyBudget(Number(budgetDraft) || 0).then(() => notify(t('save'), 'success'))
            }}>{t('save')}</Button>
          </div>

          <div style={{ marginTop: 14 }}>
            <div className="row row--between t-xs" style={{ marginBottom: 6 }}>
              <span>{t('budgetSpent')}: <b>{formatNumber(totalExpense)}</b></span>
              <span>{budget > 0 ? `${t('budgetRemaining')}: ${formatNumber(Math.max(0, budget - totalExpense))}` : `${t('budgetIncome')}: ${formatNumber(totalIncome)}`}</span>
            </div>
            {budget > 0 && (
              <div className="budget-bar">
                <div className={`budget-bar__fill ${overBudget || usedPct >= 85 ? 'budget-bar__fill--warn' : ''}`} style={{ width: `${usedPct}%` }} />
              </div>
            )}
          </div>

          {categorySlices.length > 0 && (
            <div style={{ marginTop: 16 }}>
              <DonutBreakdownSvg
                slices={categorySlices}
                centerValue={formatNumber(totalExpense)}
                centerLabel={en ? 'spent' : 'مصروف'}
              />
            </div>
          )}
        </Card>
      </div>

      <Card>
        <h3 className="section-head__title" style={{ marginBottom: 10 }}>
          {en ? 'Recent entries' : 'آخر العمليات'} ({formatNumber(monthEntries.length)})
        </h3>
        {monthEntries.length === 0 ? (
          <p className="t-sm t-muted">{t('budgetEmpty')}</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {monthEntries.slice(0, 20).map((entry) => (
              <div key={entry.id} className="pro-deadline-item">
                <div>
                  <b>{entry.category}</b> {entry.note ? `· ${entry.note}` : ''}
                  <div className="t-xs t-muted">{entry.date}</div>
                </div>
                <div className="row" style={{ gap: 10 }}>
                  <span className={`pro-kpi-delta ${entry.kind === 'income' ? 'pro-kpi-delta--up' : 'pro-kpi-delta--down'}`}>
                    {entry.kind === 'income' ? '+' : '-'}{formatNumber(entry.amount)}
                  </span>
                  <IconButton label={t('delete')} size="sm" variant="danger" onClick={() => { void deleteExpense(entry.id) }}>
                    <TrashIcon size={15} />
                  </IconButton>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  )
}

/* ================================================================== */
/* 4. Interactive CS & Engineering Cheat Sheet                         */
/* ================================================================== */
const CATEGORIES: Array<'ALL' | CheatSheetItem['category']> = ['ALL', 'Big-O', 'Algorithms', 'SQL', 'HTTP', 'Git', 'Linux']

export function CheatSheetPanel() {
  const { t, language } = useI18n()
  const en = language === 'en'
  const { notify } = useToast()
  const [cat, setCat] = useState<'ALL' | CheatSheetItem['category']>('ALL')
  const [q, setQ] = useState('')

  const items = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return CS_CHEAT_SHEET.filter((item) => {
      if (cat !== 'ALL' && item.category !== cat) return false
      if (!needle) return true
      return (
        item.titleEn.toLowerCase().includes(needle)
        || item.titleAr.toLowerCase().includes(needle)
        || item.snippet.toLowerCase().includes(needle)
        || item.noteEn.toLowerCase().includes(needle)
        || item.noteAr.toLowerCase().includes(needle)
      )
    })
  }, [cat, q])

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      notify(t('noteCopied'), 'success')
    } catch {
      notify(t('retry'), 'warning')
    }
  }

  return (
    <div className="page-stack">
      <Card>
        <div className="row row--between" style={{ gap: 10, flexWrap: 'wrap' }}>
          <div className="row row--wrap" style={{ gap: 6 }}>
            {CATEGORIES.map((c) => (
              <Button key={c} size="sm" variant={cat === c ? 'primary' : 'secondary'} onClick={() => setCat(c)}>
                {c === 'ALL' ? (en ? 'All' : 'الكل') : c}
              </Button>
            ))}
          </div>
          <TextInput value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('cheatsheetSearch')} style={{ maxWidth: 260 }} />
        </div>
      </Card>

      <div className="cheatsheet-grid">
        {items.map((item) => (
          <article key={item.id} className="cheatsheet-card">
            <div className="row row--between">
              <span className="cmdk-item__tag">{item.category}</span>
              <Button size="sm" variant="ghost" onClick={() => { void copy(item.snippet) }}>{en ? 'Copy' : 'نسخ'}</Button>
            </div>
            <h3 style={{ fontSize: 'var(--t-base)', fontWeight: 800 }}>{en ? item.titleEn : item.titleAr}</h3>
            <pre className="cheatsheet-code">{item.snippet}</pre>
            <p className="t-xs t-muted">{en ? item.noteEn : item.noteAr}</p>
          </article>
        ))}
      </div>
    </div>
  )
}
