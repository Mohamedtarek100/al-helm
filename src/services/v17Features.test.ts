import { beforeEach, describe, expect, it } from 'vitest'
import { computeProductivityAnalytics } from './analytics'
import {
  base64Decode,
  base64Encode,
  bitwiseCalc,
  calculateTargetGpa,
  decodeJwtPayload,
  formatJson,
  generateSecurePassword,
  generateUuid,
  inspectAscii,
  minifyJson,
  testRegex,
  urlDecode,
  urlEncode,
} from './devUtils'
import { normalizeArabic, parseNaturalDate, parseNaturalTime, splitCompoundCommands } from './aiNlu'
import { lookupCsKnowledge } from './aiKnowledge'
import { runAiAgentTurn } from './aiAgent'
import {
  createExpense,
  createFlashcard,
  createTask,
  getState,
  initStore,
  recordFocusSession,
  resetAllData,
  reviewFlashcard,
  setMonthlyBudget,
  setTaskCompleted,
  updateSettings,
} from './store'
import { todayKey } from './date'

describe('v1.7 Real-Data Analytics Engine', () => {
  beforeEach(async () => {
    window.localStorage.clear()
    await initStore(true)
    await resetAllData()
  })

  it('reports zeroed metrics with zero fabricated numbers on an empty workspace', () => {
    const a = computeProductivityAnalytics(getState(), '2026-12-05')
    expect(a.executionScore).toBe(0)
    expect(a.focus.last7Minutes).toBe(0)
    expect(a.focus.streakDays).toBe(0)
    expect(a.tasks.total).toBe(0)
    expect(a.tasks.completionRate).toBe(0)
    expect(a.heatmap84d).toHaveLength(84)
    expect(a.trend14d).toHaveLength(14)
    expect(a.peakWindow).toBeNull()
    expect(a.insights.length).toBeGreaterThan(0)
  })

  it('computes real execution score, 7d focus delta, priority counts, peak window & budget usage', async () => {
    const today = todayKey()
    const t1 = await createTask({
      title: 'Finish OS lab',
      description: '',
      subjectId: null,
      dueDate: today,
      dueTime: '20:00',
      priority: 'urgent',
      category: 'study',
      estimatedMinutes: 45,
    })
    await createTask({
      title: 'Overdue task',
      description: '',
      subjectId: null,
      dueDate: '2020-01-01',
      dueTime: '',
      priority: 'high',
      category: 'study',
      estimatedMinutes: 30,
    })
    await setTaskCompleted(t1.id, true)
    await recordFocusSession({
      subjectId: null,
      taskId: t1.id,
      kind: 'focus',
      plannedMinutes: 50,
      actualMinutes: 50,
      date: today,
      completedAt: `${today}T20:15:00.000Z`,
    })
    await setMonthlyBudget(1000)
    await createExpense({ kind: 'expense', amount: 900, category: 'Food', note: 'Groceries', date: today })

    const a = computeProductivityAnalytics(getState(), today)
    expect(a.tasks.total).toBe(2)
    expect(a.tasks.completed).toBe(1)
    expect(a.tasks.overdue).toBe(1)
    expect(a.tasks.completionRate).toBe(50)
    expect(a.focus.last7Minutes).toBe(50)
    expect(a.focus.streakDays).toBeGreaterThanOrEqual(1)
    expect(a.executionScore).toBeGreaterThan(0)
    expect(a.budget.budgetUsedPercent).toBe(90)
    expect(a.insights.some((i) => i.id === 'overdue')).toBe(true)
    expect(a.insights.some((i) => i.id === 'budget')).toBe(true)
  })
})

describe('v1.7 Dev Utilities & Engineering Tools', () => {
  it('formats and minifies JSON accurately', () => {
    const formatted = formatJson('{"a":1,"b":[2,3]}')
    expect(formatted.ok).toBe(true)
    if (formatted.ok) expect(formatted.output).toContain('\n  "a": 1')
    const mini = minifyJson('{\n  "x": true\n}')
    expect(mini.ok).toBe(true)
    if (mini.ok) expect(mini.output).toBe('{"x":true}')
    expect(formatJson('{bad').ok).toBe(false)
  })

  it('handles UTF-8 Base64, URL codec, JWT decode, Regex, Bitwise, ASCII & Target GPA', () => {
    const enc = base64Encode('مرحبا 4uLife!')
    expect(enc.ok).toBe(true)
    if (enc.ok) {
      const dec = base64Decode(enc.output)
      expect(dec.ok && dec.output).toBe('مرحبا 4uLife!')
    }
    const u = urlEncode('a b&c=مرحبا')
    const ud = urlDecode(u)
    expect(ud.ok && ud.output).toBe('a b&c=مرحبا')

    // Synthetic test JWT (header {"alg":"HS256","typ":"JWT"}, payload {"sub":"123","role":"dev","exp":1893456000})
    const hdr = base64Encode('{"alg":"HS256","typ":"JWT"}')
    const pay = base64Encode('{"sub":"123","role":"dev","exp":1893456000}')
    if (hdr.ok && pay.ok) {
      const jwt = decodeJwtPayload(`${hdr.output}.${pay.output}.sig`)
      expect(jwt.ok).toBe(true)
      if (jwt.ok) {
        expect(jwt.data.payload.role).toBe('dev')
        expect(jwt.data.expiresAt).toContain('2030')
      }
    }

    const rx = testRegex('(\\w+)@(\\w+\\.\\w+)', 'g', 'hi dev@4ulife.app and a@b.co')
    expect(rx.ok).toBe(true)
    if (rx.ok) expect(rx.matches).toHaveLength(2)

    const bw = bitwiseCalc('0xF0', '0x0F', 'XOR')
    expect(bw.ok && bw.dec).toBe(255)
    expect(inspectAscii('A')[0].dec).toBe(65)
    expect(generateUuid()).toMatch(/^[0-9a-f-]{36}$/i)
    expect(generateSecurePassword(20, true)).toHaveLength(20)

    const sim = calculateTargetGpa({ currentGpa: 3.0, completedCredits: 60, targetGpa: 3.2, upcomingCredits: 20 })
    expect(sim.ok).toBe(true)
    if (sim.ok) {
      expect(sim.requiredGpa).toBe(3.8)
      expect(sim.achievable).toBe(true)
    }
  })
})

describe('v1.7 AI NLU, Knowledge Base, SM-2 Flashcards & Compound Agent Execution', () => {
  beforeEach(async () => {
    window.localStorage.clear()
    await initStore(true)
    await resetAllData()
  })

  it('normalizes Arabic text/digits and parses natural dates & times', () => {
    expect(normalizeArabic('أَضِفْ مُهِمَّة ٣')).toBe('اضف مهمه 3')
    expect(parseNaturalDate('بكرة', '2026-12-05')).toBe('2026-12-06')
    expect(parseNaturalDate('بعد بكرة', '2026-12-05')).toBe('2026-12-07')
    expect(parseNaturalTime('الساعة 8 ونص بالليل')).toBe('20:30')
    expect(parseNaturalTime('الساعة 7 الصبح')).toBe('07:00')
    expect(parseNaturalTime('الفجر')).toBe('05:00')
    expect(parseNaturalTime('at 9:15 pm')).toBe('21:15')
  })

  it('splits compound Arabic & English commands cleanly without splitting BFS و DFS', () => {
    const parts = splitCompoundCommands('حول لثيم حاسبات واضف مهمة مراجعة OS بكرة الساعة 8 ونص بالليل وكمان صرفت 150 مواصلات')
    expect(parts.length).toBe(3)
    const single = splitCompoundCommands('اشرحلي الفرق بين BFS و DFS')
    expect(single.length).toBe(1)
  })

  it('answers bilingual CS questions from the built-in knowledge base', () => {
    const bfs = lookupCsKnowledge('اشرحلي الفرق بين BFS و DFS', 'ar')
    expect(bfs?.id).toBe('bfs-dfs')
    const solid = lookupCsKnowledge('what are SOLID principles?', 'en')
    expect(solid?.id).toBe('solid-oop')
  })

  it('persists CS accent, SM-2 flashcards review intervals, and expenses across reload', async () => {
    await updateSettings({ workspaceTheme: 'cs', csAccent: 'emerald' })
    const card = await createFlashcard({ deck: 'OS', front: 'What is Deadlock?', back: '4 Coffman conditions' })
    const reviewed = await reviewFlashcard(card.id, 'easy')
    expect(reviewed?.intervalDays).toBe(3)
    expect(reviewed?.reviews).toBe(1)
    await createExpense({ kind: 'expense', amount: 250, category: 'Tech & Gear', note: 'USB-C Hub' })

    await initStore(true)
    const restored = getState().settings
    expect(restored.csAccent).toBe('emerald')
    expect(restored.flashcards).toHaveLength(1)
    expect(restored.flashcards?.[0].reviews).toBe(1)
    expect(restored.expenses).toHaveLength(1)
    expect(restored.expenses?.[0].amount).toBe(250)
  })

  it('executes compound multi-action Arabic prompt + analytics + auto day-plan in AI Agent', async () => {
    const res = await runAiAgentTurn(
      [],
      'حول لثيم حاسبات ولون أخضر واضف مهمة عاجلة مراجعة خوارزميات بكرة الساعة 8 ونص بالليل وكمان صرفت 120 مواصلات',
    )
    expect(res.actions.length).toBeGreaterThanOrEqual(3)
    expect(getState().settings.workspaceTheme).toBe('cs')
    expect(getState().settings.csAccent).toBe('emerald')
    expect(getState().tasks.some((t) => t.title.includes('خوارزميات') && t.dueTime === '20:30' && t.priority === 'urgent')).toBe(true)
    expect(getState().settings.expenses?.some((e) => e.amount === 120 && e.category === 'Transport')).toBe(true)

    const plan = await runAiAgentTurn([], 'خطط يومي تلقائياً')
    expect(plan.actions.some((a) => a.tool === 'plan_my_day' && a.ok)).toBe(true)
    expect(getState().sessions.length).toBeGreaterThan(0)

    const diag = await runAiAgentTurn([], 'حلل أدائي وإنتاجيتي')
    expect(diag.actions.some((a) => a.tool === 'analyze_productivity' && a.ok)).toBe(true)
    expect(diag.reply).toContain('مؤشر الإنجاز الكلي')

    const qa = await runAiAgentTurn([], 'اشرحلي الفرق بين BFS و DFS')
    expect(qa.actions.some((a) => a.tool === 'lookup_cs_knowledge' && a.ok)).toBe(true)
    expect(qa.reply).toContain('Queue')
  })
})
