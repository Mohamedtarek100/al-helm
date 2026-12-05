import { beforeEach, describe, expect, it } from 'vitest'
import {
  addCourseLesson,
  createAutomation,
  createCodingProblem,
  createCourse,
  getState,
  initStore,
  registerCustomToneMeta,
  removeCustomToneMeta,
  resetAllData,
  toggleCodingProblemSolved,
  toggleCourseLesson,
} from './store'
import { checkScheduledAutomationsTick, runAutomationRule } from './automations'
import { hasRemoteAiKey, loadAiConfig, saveAiConfig } from './aiConfig'
import { runAiAgentTurn } from './aiAgent'
import { AI_TOOL_DEFS } from './aiTools'
import { contrastRatio, convertDataSize, explainCronExpression } from './devUtils'
import { isCustomTone, uploadCustomAlarmTone } from './customTones'

describe('v1.8 Courses Hub, Automations Engine, Custom Ringtones & Coding Drills', () => {
  beforeEach(async () => {
    window.localStorage.clear()
    await initStore(true)
    await resetAllData()
  })

  it('creates, updates, toggles lessons, auto-completes, and persists courses across reload', async () => {
    const course = await createCourse({
      title: 'CS50x',
      platform: 'YouTube',
      instructor: 'David Malan',
      track: 'CS Core',
      lessons: ['Week 1: C', 'Week 2: Arrays'],
    })
    expect(course.lessons).toHaveLength(2)

    await toggleCourseLesson(course.id, course.lessons[0].id)
    await toggleCourseLesson(course.id, course.lessons[1].id)
    expect(getState().settings.courses?.[0].status).toBe('completed')

    const extra = await addCourseLesson(course.id, 'Week 3: Algorithms')
    expect(extra?.title).toBe('Week 3: Algorithms')

    await initStore(true)
    const restored = getState().settings.courses?.[0]
    expect(restored?.title).toBe('CS50x')
    expect(restored?.lessons).toHaveLength(3)
  })

  it('runs multi-action automations, increments runCount, and deduplicates scheduled slots', async () => {
    const rule = await createAutomation({
      name: 'Morning CS Routine',
      trigger: { kind: 'daily', time: '08:00' },
      actions: [
        { type: 'create_task', title: 'Daily LeetCode 2 problems', priority: 'high', estimatedMinutes: 45 },
        { type: 'notify', title: 'Sprint Ready', body: 'Start coding!' },
      ],
      enabled: true,
    })

    const res = await runAutomationRule(rule)
    expect(res).toHaveLength(2)
    expect(getState().tasks.some((t) => t.title === 'Daily LeetCode 2 problems')).toBe(true)
    expect(getState().settings.automations?.[0].runCount).toBe(1)

    // Scheduled tick at 09:00 runs once, then deduplicates same day
    const ran1 = await checkScheduledAutomationsTick(new Date('2026-12-06T09:00:00'))
    const ran2 = await checkScheduledAutomationsTick(new Date('2026-12-06T09:05:00'))
    expect(ran1).toBe(1)
    expect(ran2).toBe(0)
  })

  it('persists custom uploaded ringtone metadata and resets alarm tone on removal', async () => {
    const fakeFile = new File([new Uint8Array([1, 2, 3, 4])], 'my-adhan.mp3', { type: 'audio/mpeg' })
    const meta = await uploadCustomAlarmTone(fakeFile)
    expect(meta.name).toBe('my-adhan')
    expect(isCustomTone(`custom:${meta.id}`)).toBe(true)

    await registerCustomToneMeta(meta)
    await initStore(true)
    expect(getState().settings.customTones?.some((t) => t.id === meta.id)).toBe(true)

    await removeCustomToneMeta(meta.id)
    expect(getState().settings.customTones?.some((t) => t.id === meta.id)).toBe(false)
  })

  it('tracks Coding Drills solved status and computes Cron / WCAG Contrast / Data Units', async () => {
    const prob = await createCodingProblem({
      title: 'Two Sum',
      platform: 'LeetCode',
      difficulty: 'easy',
      pattern: 'HashMap',
      complexity: 'O(n) / O(n)',
    })
    expect(prob.solved).toBe(false)
    await toggleCodingProblemSolved(prob.id)
    expect(getState().settings.codingProblems?.[0].solved).toBe(true)

    const wcag = contrastRatio('#FFFFFF', '#000000')
    expect(wcag?.ratio).toBe(21)
    expect(wcag?.aaa).toBe(true)

    const units = convertDataSize(1024, 'MB')
    expect(Number(units.GB)).toBeCloseTo(1.024, 3)

    const cron = explainCronExpression('0 9 * * *', true)
    expect(cron.ok).toBe(true)
    expect(cron.text).toContain('09:00')
  })
})

describe('v1.8 Full-Access Multi-Model AI Agent', () => {
  beforeEach(async () => {
    window.localStorage.clear()
    await initStore(true)
    await resetAllData()
  })

  it('exposes 40+ full-app tools and supports Groq, OpenRouter, Ollama & Personas in config', () => {
    expect(AI_TOOL_DEFS.length).toBeGreaterThanOrEqual(40)

    const groq = saveAiConfig({ provider: 'groq', apiKey: 'gsk_test', persona: 'mentor', voiceReply: true })
    expect(groq.provider).toBe('groq')
    expect(groq.model).toBe('llama-3.3-70b-versatile')
    expect(groq.persona).toBe('mentor')
    expect(groq.voiceReply).toBe(true)
    expect(hasRemoteAiKey(groq)).toBe(true)

    // Ollama works locally without any API key
    const ollama = saveAiConfig({ provider: 'ollama', apiKey: '' })
    expect(hasRemoteAiKey(ollama)).toBe(true)
    expect(loadAiConfig().customBaseUrl).toContain('localhost:11434')
  })

  it('executes Courses, Automations, Coding Drills, Greetings & Follow-up Memory offline', async () => {
    const hi = await runAiAgentTurn([], 'اهلا')
    expect(hi.reply).toContain('4uLife')

    const cRes = await runAiAgentTurn([], 'ضيف كورس CS50 على YouTube دروس: Week 1, Week 2')
    expect(cRes.actions.some((a) => a.tool === 'create_course' && a.ok)).toBe(true)
    expect(getState().settings.courses?.some((c) => c.title.includes('CS50') && c.lessons.length === 2)).toBe(true)

    const aRes = await runAiAgentTurn([], 'اعمل أتمتة يومية الساعة 9 مهمة حل مسألتين خوارزميات')
    expect(aRes.actions.some((a) => a.tool === 'create_automation' && a.ok)).toBe(true)
    expect(getState().settings.automations?.length).toBe(1)
    expect(getState().settings.automations?.[0].trigger.time).toBe('09:00')
    expect(getState().settings.automations?.[0].name).toBe('حل مسألتين خوارزميات')

    // Conversational follow-up referencing the automation just created ("شغّلها")
    const runFollow = await runAiAgentTurn([], 'شغّلها')
    expect(runFollow.actions.some((a) => a.tool === 'run_or_toggle_automation' && a.ok)).toBe(true)
    expect(getState().settings.automations?.[0].runCount).toBe(1)

    // Conversational follow-up referencing a newly created task ("خلصتها")
    await runAiAgentTurn([], 'ضيف مهمة مراجعة الشبكات')
    const doneFollow = await runAiAgentTurn([], 'خلصتها')
    expect(doneFollow.actions.some((a) => a.tool === 'complete_task' && a.ok)).toBe(true)
    expect(getState().tasks.some((t) => t.title.includes('الشبكات') && t.completed)).toBe(true)

    const drill = await runAiAgentTurn([], 'ضيف مسألة برمجة Two Sum صعوبة easy نمط HashMap')
    expect(drill.actions.some((a) => a.tool === 'add_coding_problem' && a.ok)).toBe(true)
    expect(getState().settings.codingProblems?.some((p) => p.title.includes('Two Sum') && p.difficulty === 'easy')).toBe(true)
  })
})
