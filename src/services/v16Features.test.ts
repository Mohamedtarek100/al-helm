import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Shape } from './drawing'

vi.mock('./persistence/supabase', () => ({ supabase: null, cloudAdapter: () => null }))

const store = await import('./store')
const csTools = await import('./csTools')
const aiConfig = await import('./aiConfig')
const aiTools = await import('./aiTools')
const aiAgent = await import('./aiAgent')
const drawing = await import('./drawing')
const geometry = await import('./drawingGeometry')
const brushes = await import('./brushes')

beforeEach(async () => {
  localStorage.clear()
  sessionStorage.clear()
  await store.initStore(true)
})

describe('v1.6 alarm hydration regression', () => {
  it('preserves user-created custom alarms, tones and dates across a full store reload', async () => {
    const custom = await store.createAlarm({
      label: 'Algorithm practice',
      time: '06:45',
      date: '2026-12-20',
      tone: 'alarm',
      enabled: true,
    })
    await store.initStore(true)
    const after = store.getState().settings.reminders.find((r) => r.id === custom.id)
    expect(after).toBeDefined()
    expect(after?.label).toBe('Algorithm practice')
    expect(after?.time).toBe('06:45')
    expect(after?.date).toBe('2026-12-20')
    expect(after?.tone).toBe('alarm')
    expect(after?.enabled).toBe(true)
  })
})

describe('v1.6 CS & Tech workspace theme', () => {
  it('defaults to dream for existing users and switches cleanly to cs', async () => {
    expect(store.getState().settings.workspaceTheme).toBe('dream')
    await store.updateSettings({ workspaceTheme: 'cs', theme: 'dark' })
    expect(document.documentElement.dataset.workspace).toBe('cs')
    expect(document.documentElement.dataset.theme).toBe('dark')
    await store.initStore(true)
    expect(store.getState().settings.workspaceTheme).toBe('cs')
    expect(document.documentElement.dataset.workspace).toBe('cs')
  })
})

describe('v1.6 Tools Hub utilities', () => {
  it('evaluates math expressions safely without eval', () => {
    const a = csTools.evaluateExpression('2^10 + 256')
    expect(a.ok && a.value).toBe(1280)
    const b = csTools.evaluateExpression('sqrt(144) + 0x10 + 0b101')
    expect(b.ok && b.value).toBe(33)
    const err = csTools.evaluateExpression('10 / 0')
    expect(err.ok).toBe(false)
  })

  it('converts arbitrary integers across DEC, HEX, BIN, OCT', () => {
    const res = csTools.convertNumberBase('255', 10)
    expect(res.ok).toBe(true)
    if (res.ok) {
      expect(res.hex).toBe('0xFF')
      expect(res.bin).toBe('11111111')
      expect(res.oct).toBe('0o377')
      expect(res.bits).toBe(8)
    }
    expect(csTools.convertNumberBase('2G', 16).ok).toBe(false)
  })

  it('calculates weighted 4.0 GPA and habit streaks', () => {
    const gpa = csTools.calculateGpa([
      { credits: 3, grade: 'A' },
      { credits: 3, grade: 'B' },
    ])
    expect(gpa.totalCredits).toBe(6)
    expect(gpa.gpa).toBe(3.5)

    const streak = csTools.computeHabitStreak(['2026-12-03', '2026-12-04', '2026-12-05'], '2026-12-05')
    expect(streak).toBe(3)
  })

  it('persists quick notes and daily habits across reloads', async () => {
    const note = await store.createQuickNote({ title: 'DFS', body: 'function dfs() {}', language: 'ts' })
    const habit = await store.createHabit('Solve 2 LeetCode')
    await store.toggleHabitDate(habit.id, '2026-12-05')
    await store.initStore(true)
    expect(store.getState().settings.quickNotes?.some((n) => n.id === note.id)).toBe(true)
    const storedHabit = store.getState().settings.habits?.find((h) => h.id === habit.id)
    expect(storedHabit?.completedDates).toContain('2026-12-05')
  })
})

describe('v1.6 AI Agent local engine & tools', () => {
  it('stores AI keys only on device outside AppData', () => {
    aiConfig.saveAiConfig({ provider: 'gemini', apiKey: 'test-device-only', model: 'gemini-2.5-flash' })
    expect(aiConfig.loadAiConfig().provider).toBe('gemini')
    expect(JSON.stringify(store.getState())).not.toContain('test-device-only')
    aiConfig.clearAiApiKey()
    expect(aiConfig.loadAiConfig().provider).toBe('local')
  })

  it('executes Arabic & English commands directly through app store', async () => {
    const routes: string[] = []
    const t1 = await aiAgent.runAiAgentTurn([], 'حول لثيم حاسبات والوضع الليلي', (r) => routes.push(r))
    expect(t1.actions.some((a) => a.tool === 'update_appearance' && a.ok)).toBe(true)
    expect(store.getState().settings.workspaceTheme).toBe('cs')
    expect(store.getState().settings.theme).toBe('dark')

    const t2 = await aiAgent.runAiAgentTurn([], 'ضيف مهمة عاجلة مراجعة قواعد البيانات الساعة 20:00')
    expect(t2.actions.some((a) => a.tool === 'create_task' && a.ok)).toBe(true)
    expect(store.getState().tasks.some((task) => task.title.includes('قواعد البيانات') && task.priority === 'urgent')).toBe(true)

    const t3 = await aiAgent.runAiAgentTurn([], 'اظبط منبه صلاة الفجر الساعة 05:15')
    expect(t3.actions.some((a) => a.tool === 'create_alarm' && a.ok)).toBe(true)
    expect(store.getState().settings.reminders.some((rem) => rem.time === '05:15')).toBe(true)
  })

  it('requires explicit confirmation before destructive actions', async () => {
    const task = await store.createTask({
      title: 'Important task',
      description: '',
      subjectId: null,
      dueDate: '2026-12-05',
      dueTime: '',
      priority: 'high',
      category: 'study',
      estimatedMinutes: 30,
    })
    const first = await aiTools.executeAgentTool('delete_task', { query: task.id })
    expect(first.status).toBe('needs_confirmation')
    expect(store.getState().tasks.some((t) => t.id === task.id)).toBe(true)

    if (first.status === 'needs_confirmation') {
      const done = await aiAgent.confirmPendingAiAction(first.pending)
      expect(done.ok).toBe(true)
      expect(store.getState().tasks.some((t) => t.id === task.id)).toBe(false)
    }
  })
})

describe('v1.6 Studio tools upgrades', () => {
  it('supports new brushes, arrow/triangle filled shapes, blueprint/dots papers and duplication', () => {
    expect(brushes.BRUSH_PRESETS.some((b) => b.id === 'marker')).toBe(true)
    expect(brushes.BRUSH_PRESETS.some((b) => b.id === 'highlighter')).toBe(true)
    expect(brushes.BRUSH_PRESETS.some((b) => b.id === 'charcoal')).toBe(true)

    const doc = drawing.emptyDocument('blueprint')
    const arrow: Shape = {
      id: 'shp_1',
      kind: 'arrow',
      from: { x: 10, y: 10 },
      to: { x: 100, y: 80 },
      color: '#38bdf8',
      size: 4,
    }
    const tri: Shape = {
      id: 'shp_2',
      kind: 'triangle',
      from: { x: 20, y: 20 },
      to: { x: 120, y: 120 },
      color: '#10b981',
      size: 3,
      filled: true,
    }
    const withShapes = { ...doc, shapes: [arrow, tri] }
    const parsed = drawing.parseDocument(drawing.serializeDocument(withShapes))
    expect(parsed?.paper).toBe('blueprint')
    expect(parsed?.shapes?.length).toBe(2)
    expect(parsed?.shapes?.[1].filled).toBe(true)

    const duplicated = geometry.duplicateElement(withShapes, { kind: 'shape', index: 0 }, 20, 20)
    expect(duplicated.shapes?.length).toBe(3)
    expect(duplicated.shapes?.[2].from.x).toBe(30)
  })
})
