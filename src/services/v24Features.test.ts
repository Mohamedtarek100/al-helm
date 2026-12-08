import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createTask, getState, initStore, resetAllData } from './store'
import { executeAgentTool, undoAiAction } from './aiTools'
import { runAiAgentTurn } from './aiAgent'
import { loadAiConfig, saveAiConfig } from './aiConfig'
import { buildCanvasFilterString, describePixelOps } from './imageEditor'
import { runDeepResearchAgent } from './deepResearch'
import {
  appendImageToActiveBoard,
  computeBoardContentBounds,
  createEmptyBoard,
  loadBoards,
} from './whiteboardAi'

describe('v2.4.0 Unrestricted AI Bulk Control, Image Studio, Deep Research & Infinite Whiteboard', () => {
  beforeEach(async () => {
    localStorage.clear()
    await initStore(true)
    await resetAllData()
    saveAiConfig({ provider: 'local', unrestrictedMode: true })
  })

  it('deletes ALL open tasks in ONE shot with zero confirmation popups and restores them cleanly on 1-tap Undo', async () => {
    await createTask({ title: 'Study Algorithms', description: '', subjectId: null, dueDate: '2026-12-07', dueTime: '', priority: 'high', category: 'study', estimatedMinutes: 45 })
    await createTask({ title: 'Finish OS Lab', description: '', subjectId: null, dueDate: '2026-12-07', dueTime: '', priority: 'urgent', category: 'homework', estimatedMinutes: 60 })
    await createTask({ title: 'Deploy Backend', description: '', subjectId: null, dueDate: '2026-12-07', dueTime: '', priority: 'medium', category: 'practice', estimatedMinutes: 30 })
    expect(getState().tasks.length).toBe(3)

    // Natural Egyptian Arabic command executes in a single turn with zero pending confirmation
    const turn = await runAiAgentTurn([], 'امسح التسكات اللي عليا')
    expect(turn.pending).toBeNull()
    expect(turn.actions.some((a) => a.tool === 'bulk_delete_tasks' && a.ok)).toBe(true)
    expect(getState().tasks.length).toBe(0)

    const bulkAction = turn.actions.find((a) => a.tool === 'bulk_delete_tasks')
    expect(bulkAction?.undoId).toBeTruthy()

    // 1-tap Undo brings back every deleted task cleanly
    const restored = await undoAiAction(bulkAction!.undoId!)
    expect(restored.ok).toBe(true)
    expect(getState().tasks.length).toBe(3)
  })

  it('executes single delete_task immediately when unrestrictedMode is enabled (no blocking loop)', async () => {
    const task = await createTask({ title: 'Temp note task', description: '', subjectId: null, dueDate: '2026-12-07', dueTime: '', priority: 'low', category: 'other', estimatedMinutes: 15 })
    expect(loadAiConfig().unrestrictedMode).toBe(true)
    const out = await executeAgentTool('delete_task', { query: task.id }, { unrestricted: true })
    expect(out.status).toBe('done')
    if (out.status === 'done') {
      expect(out.record.ok).toBe(true)
      expect(out.record.undoId).toBeTruthy()
    }
    expect(getState().tasks.some((t) => t.id === task.id)).toBe(false)
  })

  it('builds lossless canvas filter chains & operation tags cleanly in Pixel Image Studio', () => {
    const filterCss = buildCanvasFilterString({
      filter: 'noir',
      brightness: 15,
      contrast: 20,
      saturation: -10,
      blur: 2,
    })
    expect(filterCss).toContain('grayscale(100%)')
    expect(filterCss).toContain('brightness(115%)')
    expect(filterCss).toContain('contrast(120%)')
    expect(filterCss).toContain('blur(2px)')

    const ops = describePixelOps({
      filter: 'cyber',
      rotate: 90,
      cropRatio: '16:9',
      topText: '4uLife Pro',
    })
    expect(ops).toEqual(['filter:cyber', 'rotate:90deg', 'crop:16:9', 'top-text'])
  })

  it('runs multi-wave Deep Research orchestration (plan -> search -> read -> gap_check -> synthesize) and returns cited report', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      const body = JSON.parse(String((init as RequestInit)?.body ?? '{}')) as { action?: string; stage?: string; query?: string }
      if (body.action === 'deep_research_step' && body.stage === 'plan') {
        return new Response(JSON.stringify({
          ok: true,
          stage: 'plan',
          model: 'gemini-3.5-flash-lite',
          text: JSON.stringify({
            objective: 'Evaluate AI startup metrics in 2026',
            subQuestions: ['What are top monetization models?'],
            queries: ['AI startup monetization 2026', 'SaaS benchmarks 2026'],
            sections: ['Summary', 'Benchmarks'],
          }),
        }), { status: 200, headers: { 'content-type': 'application/json' } })
      }
      if (body.action === 'web_search') {
        return new Response(JSON.stringify({
          ok: true,
          query: body.query,
          count: 1,
          results: [{ title: 'Benchmark Report 2026', url: 'https://example.com/report-2026', snippet: 'Usage-based pricing grew 42%.', source: 'Google Search' }],
          summary: 'Usage-based hybrid pricing grew 42% YoY.',
        }), { status: 200, headers: { 'content-type': 'application/json' } })
      }
      if (body.action === 'read_url') {
        return new Response(JSON.stringify({
          ok: true,
          url: 'https://example.com/report-2026',
          content: 'Full article evidence: hybrid pricing outperformed pure seats by 42%.',
          sources: [{ title: 'Benchmark Report 2026', url: 'https://example.com/report-2026' }],
        }), { status: 200, headers: { 'content-type': 'application/json' } })
      }
      if (body.action === 'deep_research_step' && body.stage === 'gap_check') {
        return new Response(JSON.stringify({
          ok: true,
          stage: 'gap_check',
          model: 'gemini-3.5-flash-lite',
          text: JSON.stringify({
            coverageScore: 91,
            gaps: [],
            contradictions: [],
            followUpQueries: ['AI retention metrics 2026'],
          }),
        }), { status: 200, headers: { 'content-type': 'application/json' } })
      }
      return new Response(JSON.stringify({
        ok: true,
        stage: 'synthesize',
        model: 'gemini-4-hydrogen',
        text: '## Executive Summary\nHybrid usage pricing led with 42% growth [Benchmark Report 2026](https://example.com/report-2026).',
      }), { status: 200, headers: { 'content-type': 'application/json' } })
    })

    try {
      const res = await runDeepResearchAgent({
        topic: 'AI startup monetization 2026',
        language: 'en',
        depth: 'fast',
      })
      expect(res.report).toContain('Executive Summary')
      expect(res.stats.durationSeconds).toBeGreaterThanOrEqual(1)
      expect(res.sources.length).toBeGreaterThanOrEqual(1)
      expect(res.stats.queriesRun).toBeGreaterThanOrEqual(2)
      expect(res.stats.pagesRead).toBeGreaterThanOrEqual(1)
      expect(res.stats.wavesCompleted).toBeGreaterThanOrEqual(2)
    } finally {
      fetchSpy.mockRestore()
    }
  })

  it('computes exact infinite world bounds and appends images cleanly to the active Smart Whiteboard', () => {
    const board = createEmptyBoard('Infinite Test')
    expect(computeBoardContentBounds(board).empty).toBe(true)

    board.strokes.push({
      id: 's1',
      tool: 'pen',
      color: '#2563EB',
      size: 4,
      opacity: 1,
      points: [{ x: -420, y: -180 }, { x: 1200, y: 840 }],
    })
    const bounds = computeBoardContentBounds(board)
    expect(bounds.empty).toBe(false)
    expect(bounds.minX).toBeLessThan(-400)
    expect(bounds.maxX).toBeGreaterThan(1190)
    expect(bounds.maxY).toBeGreaterThan(830)

    const id = appendImageToActiveBoard('data:image/png;base64,iVBORw0KGgo=', 'Logo Visual')
    const loaded = loadBoards('Default')
    const active = loaded.boards.find((b) => b.id === id)
    expect(active?.images?.length).toBe(1)
    expect(active?.images?.[0]?.label).toBe('Logo Visual')
  })
})
