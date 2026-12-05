import { useMemo, useState } from 'react'
import { Button, IconButton } from './Button'
import { Card } from './Card'
import { Field, Select, TextArea, TextInput } from './Field'
import { CheckIcon, PlusIcon, TrashIcon } from './icons'
import { useI18n } from '../i18n/useI18n'
import { useToast } from './toastContext'
import {
  createAutomation,
  createCodingProblem,
  deleteCodingProblem,
  toggleCodingProblemSolved,
  useSettings,
} from '../services/store'
import {
  contrastRatio,
  convertDataSize,
  explainCronExpression,
  hexToRgb,
  rgbToHsl,
  type DataUnit,
} from '../services/devUtils'
import type { CodingProblemItem } from '../types'

/* ================================================================== */
/* 10. Coding Drills / LeetCode Problem Tracker                        */
/* ================================================================== */
const PATTERNS = ['Two Pointers', 'Sliding Window', 'HashMap', 'Binary Search', 'Trees / BST', 'Graphs (BFS/DFS)', 'Dynamic Programming', 'Greedy', 'Heap / Priority Queue', 'Backtracking', 'Bit Manipulation', 'SQL / System']

export function CodingDrillsPanel() {
  const { t, language, formatNumber } = useI18n()
  const en = language === 'en'
  const { notify } = useToast()
  const settings = useSettings()
  const problems = useMemo(() => settings.codingProblems ?? [], [settings.codingProblems])

  const [title, setTitle] = useState('')
  const [platform, setPlatform] = useState('LeetCode')
  const [difficulty, setDifficulty] = useState<CodingProblemItem['difficulty']>('medium')
  const [pattern, setPattern] = useState('Two Pointers')
  const [complexity, setComplexity] = useState('O(n) / O(1)')
  const [notes, setNotes] = useState('')
  const [filterDiff, setFilterDiff] = useState<'all' | 'easy' | 'medium' | 'hard'>('all')

  const visible = useMemo(
    () => (filterDiff === 'all' ? problems : problems.filter((p) => p.difficulty === filterDiff)),
    [problems, filterDiff],
  )
  const solvedCount = problems.filter((p) => p.solved).length

  const submit = async () => {
    if (!title.trim()) return
    try {
      await createCodingProblem({ title, platform, difficulty, pattern, complexity, notes, solved: false })
      setTitle('')
      setNotes('')
      notify(t('save'), 'success')
    } catch (error) {
      notify(error instanceof Error ? error.message : t('retry'), 'danger')
    }
  }

  return (
    <div className="page-stack">
      <Card>
        <div className="row row--between" style={{ marginBottom: 10, flexWrap: 'wrap', gap: 8 }}>
          <h2 className="section-head__title">{t('toolsCodingDrills')}</h2>
          <span className="pro-kpi-delta pro-kpi-delta--up">
            {formatNumber(solvedCount)} / {formatNumber(problems.length)} {en ? 'solved' : 'محلولة'}
          </span>
        </div>
        <div className="form-grid">
          <Field label={en ? 'Problem title' : 'اسم المسألة'}>
            <TextInput value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Two Sum / LRU Cache / Dijkstra" />
          </Field>
          <Field label={en ? 'Platform' : 'المنصة'}>
            <Select value={platform} onChange={(e) => setPlatform(e.target.value)}>
              <option value="LeetCode">LeetCode</option>
              <option value="Codeforces">Codeforces</option>
              <option value="HackerRank">HackerRank</option>
              <option value="AtCoder">AtCoder</option>
              <option value="NeetCode">NeetCode</option>
            </Select>
          </Field>
          <Field label={en ? 'Difficulty' : 'الصعوبة'}>
            <Select value={difficulty} onChange={(e) => setDifficulty(e.target.value as CodingProblemItem['difficulty'])}>
              <option value="easy">Easy</option>
              <option value="medium">Medium</option>
              <option value="hard">Hard</option>
            </Select>
          </Field>
          <Field label={en ? 'Algorithm pattern' : 'النمط الخوارزمي'}>
            <Select value={pattern} onChange={(e) => setPattern(e.target.value)}>
              {PATTERNS.map((p) => <option key={p} value={p}>{p}</option>)}
            </Select>
          </Field>
          <Field label={en ? 'Time / Space Complexity' : 'التعقيد (Time / Space)'}>
            <TextInput value={complexity} onChange={(e) => setComplexity(e.target.value)} placeholder="O(n log n) / O(n)" />
          </Field>
          <Field label={en ? 'Intuition / Key trick' : 'فكرة الحل باختصار'}>
            <TextInput value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={en ? 'Sort + two pointers from both ends…' : 'فكرة الحل أو الحافة المهمة…'} />
          </Field>
        </div>
        <div className="row row--end" style={{ marginTop: 10 }}>
          <Button variant="primary" leadingIcon={<PlusIcon size={16} />} onClick={() => { void submit() }}>{t('save')}</Button>
        </div>
      </Card>

      <Card>
        <div className="row row--wrap" style={{ gap: 6, marginBottom: 12 }}>
          {(['all', 'easy', 'medium', 'hard'] as const).map((d) => (
            <Button key={d} size="sm" variant={filterDiff === d ? 'primary' : 'secondary'} onClick={() => setFilterDiff(d)}>
              {d.toUpperCase()}
            </Button>
          ))}
        </div>
        {visible.length === 0 ? (
          <p className="t-sm t-muted">{en ? 'No coding problems logged yet.' : 'مفيش مسائل برمجة مسجلة لسه — ضيف أول مسألة فوق.'}</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {visible.map((p) => (
              <div key={p.id} className="pro-deadline-item">
                <div className="row" style={{ gap: 10, minWidth: 0 }}>
                  <button
                    type="button"
                    className={`task-check ${p.solved ? 'task-check--done' : ''}`}
                    aria-label={p.title}
                    onClick={() => { void toggleCodingProblemSolved(p.id) }}
                  >
                    {p.solved && <CheckIcon size={14} />}
                  </button>
                  <div style={{ minWidth: 0 }}>
                    <div className="row row--wrap" style={{ gap: 6 }}>
                      <b style={{ textDecoration: p.solved ? 'line-through' : 'none' }}>{p.title}</b>
                      <span className="cmdk-item__tag">{p.platform}</span>
                      <span className="cmdk-item__tag">{p.pattern}</span>
                      <span className={`pro-kpi-delta ${p.difficulty === 'hard' ? 'pro-kpi-delta--down' : p.difficulty === 'easy' ? 'pro-kpi-delta--up' : 'pro-kpi-delta--flat'}`}>
                        {p.difficulty.toUpperCase()}
                      </span>
                    </div>
                    <p className="t-xs t-muted">{p.complexity}{p.notes ? ` · ${p.notes}` : ''}</p>
                  </div>
                </div>
                <IconButton label={t('delete')} size="sm" variant="danger" onClick={() => { void deleteCodingProblem(p.id) }}>
                  <TrashIcon size={15} />
                </IconButton>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  )
}

/* ================================================================== */
/* 11. Markdown Quick Editor & Safe Live Preview                       */
/* ================================================================== */
function renderSafeMarkdownBlocks(md: string) {
  const lines = md.split(/\r?\n/)
  return lines.map((line, idx) => {
    const trimmed = line.trim()
    if (!trimmed) return <div key={idx} style={{ height: 8 }} />
    if (trimmed.startsWith('### ')) return <h4 key={idx} style={{ fontWeight: 800, marginTop: 8 }}>{trimmed.slice(4)}</h4>
    if (trimmed.startsWith('## ')) return <h3 key={idx} style={{ fontWeight: 800, fontSize: '1.05rem', marginTop: 10 }}>{trimmed.slice(3)}</h3>
    if (trimmed.startsWith('# ')) return <h2 key={idx} style={{ fontWeight: 900, fontSize: '1.25rem', marginTop: 10 }}>{trimmed.slice(2)}</h2>
    if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) return <li key={idx} style={{ marginInlineStart: 18 }}>{trimmed.slice(2)}</li>
    if (trimmed.startsWith('> ')) return <blockquote key={idx} style={{ borderInlineStart: '3px solid var(--clay)', paddingInlineStart: 10, color: 'var(--ink-3)' }}>{trimmed.slice(2)}</blockquote>
    if (trimmed.startsWith('```')) return <hr key={idx} style={{ border: 0, borderTop: '1px dashed var(--line)', margin: '6px 0' }} />
    return <p key={idx} style={{ lineHeight: 1.6 }}>{line}</p>
  })
}

export function MarkdownEditorPanel() {
  const { t, language } = useI18n()
  const en = language === 'en'
  const { notify } = useToast()
  const [doc, setDoc] = useState(
    en
      ? '# System Design Notes\n\n## Architecture Checklist\n- Stateless API tier behind Load Balancer\n- Redis cache-aside with TTL\n- Postgres read replicas + composite indexes\n\n> Keep it measurable and simple first.'
      : '# ملخص هندسة الأنظمة\n\n## قائمة التحقق\n- سيرفرات Stateless خلف Load Balancer\n- طبقة Cache باستخدام Redis\n- فهارس مركبة في قواعد البيانات\n\n> البساطة والقياس الفعلي قبل التعقيد.',
  )

  const downloadMd = () => {
    const blob = new Blob([doc], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `4ulife-note-${new Date().toISOString().slice(0, 10)}.md`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <Card>
      <div className="row row--between" style={{ marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
        <h2 className="section-head__title">{t('toolsMarkdown')}</h2>
        <div className="row" style={{ gap: 8 }}>
          <Button size="sm" variant="secondary" onClick={() => { void navigator.clipboard?.writeText(doc).then(() => notify(t('noteCopied'), 'success')) }}>
            {en ? 'Copy MD' : 'نسخ Markdown'}
          </Button>
          <Button size="sm" variant="primary" onClick={downloadMd}>
            {en ? 'Download .md' : 'تحميل .md'}
          </Button>
        </div>
      </div>
      <div className="md-split">
        <TextArea rows={12} value={doc} onChange={(e) => setDoc(e.target.value)} aria-label="Markdown editor" />
        <div className="md-preview">{renderSafeMarkdownBlocks(doc)}</div>
      </div>
    </Card>
  )
}

/* ================================================================== */
/* 12. Cron Builder + Color/WCAG Contrast + CS Data Unit Converter     */
/* ================================================================== */
const DATA_UNITS: DataUnit[] = ['bit', 'B', 'KB', 'MB', 'GB', 'TB', 'KiB', 'MiB', 'GiB']

export function CronColorUnitPanel() {
  const { language } = useI18n()
  const en = language === 'en'
  const { notify } = useToast()

  // Cron
  const [cronExpr, setCronExpr] = useState('0 9 * * *')
  const cronExplain = useMemo(() => explainCronExpression(cronExpr, en), [cronExpr, en])

  // Color & WCAG Contrast
  const [fg, setFg] = useState('#F8FAFC')
  const [bg, setBg] = useState('#0F172A')
  const fgRgb = useMemo(() => hexToRgb(fg), [fg])
  const fgHsl = useMemo(() => (fgRgb ? rgbToHsl(fgRgb.r, fgRgb.g, fgRgb.b) : null), [fgRgb])
  const wcag = useMemo(() => contrastRatio(fg, bg), [fg, bg])

  // Data Units
  const [unitVal, setUnitVal] = useState('1024')
  const [unitFrom, setUnitFrom] = useState<DataUnit>('MB')
  const converted = useMemo(() => convertDataSize(Number(unitVal), unitFrom), [unitVal, unitFrom])

  const saveCronAsAutomation = async () => {
    const parts = cronExpr.trim().split(/\s+/)
    const time = parts.length === 5 && /^\d{1,2}$/.test(parts[0]) && /^\d{1,2}$/.test(parts[1])
      ? `${parts[1].padStart(2, '0')}:${parts[0].padStart(2, '0')}`
      : '09:00'
    await createAutomation({
      name: `Cron (${cronExpr})`,
      trigger: { kind: 'daily', time },
      actions: [{ type: 'notify', title: `Cron Trigger (${cronExpr})`, body: cronExplain.text }],
      enabled: true,
    })
    notify(en ? 'Created Automation from Cron schedule!' : 'تم تحويل جدول Cron لأتمتة نشطة!', 'success')
  }

  return (
    <div className="page-stack">
      <div className="grid grid--2">
        <Card>
          <h2 className="section-head__title">{en ? 'Cron Expression Builder' : 'مُنشئ ومفسّر Cron'}</h2>
          <div className="row" style={{ gap: 8, marginTop: 10 }}>
            <TextInput value={cronExpr} onChange={(e) => setCronExpr(e.target.value)} aria-label="Cron expression" />
            <Button size="sm" variant="primary" onClick={() => { void saveCronAsAutomation() }}>
              {en ? '→ Automation' : '→ أتمتة'}
            </Button>
          </div>
          <div className="row row--wrap" style={{ gap: 6, marginTop: 8 }}>
            {['*/15 * * * *', '0 9 * * *', '30 20 * * 0,2,4', '0 */4 * * *'].map((preset) => (
              <Button key={preset} size="sm" variant="ghost" onClick={() => setCronExpr(preset)}>{preset}</Button>
            ))}
          </div>
          <p className={`alert ${cronExplain.ok ? 'alert--info' : 'alert--warning'}`} style={{ marginTop: 12 }}>
            {cronExplain.text}
          </p>
        </Card>

        <Card>
          <h2 className="section-head__title">{en ? 'Color & WCAG Contrast Lab' : 'مختبر الألوان وتباين WCAG'}</h2>
          <div className="form-grid" style={{ marginTop: 10 }}>
            <Field label={en ? 'Foreground HEX' : 'لون النص HEX'}>
              <div className="row" style={{ gap: 6 }}>
                <input type="color" value={fgRgb ? fg : '#ffffff'} onChange={(e) => setFg(e.target.value.toUpperCase())} style={{ width: 38, height: 38, border: 0, background: 'none' }} />
                <TextInput value={fg} onChange={(e) => setFg(e.target.value)} />
              </div>
            </Field>
            <Field label={en ? 'Background HEX' : 'لون الخلفية HEX'}>
              <div className="row" style={{ gap: 6 }}>
                <input type="color" value={hexToRgb(bg) ? bg : '#0f172a'} onChange={(e) => setBg(e.target.value.toUpperCase())} style={{ width: 38, height: 38, border: 0, background: 'none' }} />
                <TextInput value={bg} onChange={(e) => setBg(e.target.value)} />
              </div>
            </Field>
          </div>
          <div
            style={{
              marginTop: 12,
              padding: 14,
              borderRadius: 'var(--r-sm)',
              background: hexToRgb(bg) ? bg : '#0f172a',
              color: fgRgb ? fg : '#f8fafc',
              border: '1px solid var(--line)',
            }}
          >
            <strong>4uLife Contrast Preview — Aa Bb 123</strong>
            <div className="t-xs" style={{ marginTop: 4, opacity: 0.9 }}>
              {fgRgb && fgHsl ? `RGB(${fgRgb.r}, ${fgRgb.g}, ${fgRgb.b}) · HSL(${fgHsl.h}°, ${fgHsl.s}%, ${fgHsl.l}%)` : ''}
            </div>
          </div>
          {wcag && (
            <div className="row row--wrap" style={{ gap: 8, marginTop: 10 }}>
              <span className="cmdk-item__tag">Ratio {wcag.ratio}:1</span>
              <span className={`pro-kpi-delta ${wcag.aa ? 'pro-kpi-delta--up' : 'pro-kpi-delta--down'}`}>AA {wcag.aa ? 'PASS' : 'FAIL'}</span>
              <span className={`pro-kpi-delta ${wcag.aaa ? 'pro-kpi-delta--up' : 'pro-kpi-delta--flat'}`}>AAA {wcag.aaa ? 'PASS' : 'FAIL'}</span>
            </div>
          )}
        </Card>
      </div>

      <Card>
        <h2 className="section-head__title">{en ? 'CS Data & Storage Unit Converter' : 'محوّل وحدات البيانات والتخزين (Bits / Bytes / GiB)'}</h2>
        <div className="form-grid" style={{ marginTop: 10 }}>
          <Field label={en ? 'Value' : 'القيمة'}>
            <TextInput type="number" min={0} value={unitVal} onChange={(e) => setUnitVal(e.target.value)} />
          </Field>
          <Field label={en ? 'Unit' : 'الوحدة'}>
            <Select value={unitFrom} onChange={(e) => setUnitFrom(e.target.value as DataUnit)}>
              {DATA_UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
            </Select>
          </Field>
        </div>
        <div className="base-grid" style={{ marginTop: 12 }}>
          {DATA_UNITS.map((u) => (
            <div key={u} className="base-box">
              <div className="base-box__label">{u}</div>
              <div className="base-box__value">{converted[u]}</div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  )
}
