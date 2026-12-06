import { beforeEach, describe, expect, it } from 'vitest'
import { AI_TOOL_DEFS, executeAgentTool } from './aiTools'
import { describeToolCall } from './aiProgress'
import { computeCompanyAnalytics, computeOkrProgress } from './companyAnalytics'
import {
  createEmptyBoard,
  extractBoardContentOffline,
  loadBoards,
  saveBoards,
} from './whiteboardAi'
import { hasNativeAlarmBridge } from './alarmBridge'
import { flushPendingCloudSync, getPendingQueueCount, getState } from './store'

describe('v2.3.0 Alarms Engine, Offline Auto-Sync, Smart Whiteboard & CS Pro Company Hub', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('registers at least 94 unique AI tools including all 6 Company Hub tools', () => {
    const names = AI_TOOL_DEFS.map((d) => d.name)
    const unique = new Set(names)
    expect(unique.size).toBe(names.length)
    expect(names.length).toBeGreaterThanOrEqual(94)

    for (const tool of [
      'get_company_overview',
      'update_company_profile',
      'add_company_okr',
      'update_company_okr_progress',
      'add_company_project',
      'add_company_transaction',
    ]) {
      expect(unique.has(tool)).toBe(true)
      expect(describeToolCall(tool, { title: 'Test' }, true).length).toBeGreaterThan(4)
    }
  })

  it('executes Company Hub AI tools end-to-end and computes accurate executive analytics', async () => {
    const pRes = await executeAgentTool('update_company_profile', {
      name: 'NovaTech Egypt',
      tagline: 'AI Productivity Systems',
      stage: 'traction',
      currency: 'EGP',
      monthlyRevenueTarget: 100000,
      cashReserve: 250000,
    })
    expect(pRes.status).toBe('done')

    await executeAgentTool('add_company_okr', {
      title: 'Reach 50 enterprise clients',
      quarter: 'Q1',
      category: 'revenue',
      keyResultTitle: 'Signed B2B contracts',
      target: 50,
      unit: 'clients',
    })
    await executeAgentTool('update_company_okr_progress', {
      query: 'enterprise clients',
      progress: 60,
      status: 'on_track',
    })
    await executeAgentTool('add_company_project', {
      name: 'Smart ERP Portal',
      client: 'Delta Group',
      status: 'active',
      value: 85000,
    })
    await executeAgentTool('add_company_transaction', {
      kind: 'revenue',
      amount: 75000,
      category: 'Client Deal',
      note: 'Milestone 1',
    })
    await executeAgentTool('add_company_transaction', {
      kind: 'expense',
      amount: 25000,
      category: 'Cloud & Team',
    })

    const hub = getState().settings.companyHub!
    expect(hub.profile.name).toBe('NovaTech Egypt')
    expect(hub.okrs).toHaveLength(1)
    expect(computeOkrProgress(hub.okrs[0])).toBe(60)
    expect(hub.projects).toHaveLength(1)
    expect(hub.transactions).toHaveLength(2)

    const analytics = computeCompanyAnalytics(hub)
    expect(analytics.totalRevenue).toBe(75000)
    expect(analytics.totalExpense).toBe(25000)
    expect(analytics.netProfit).toBe(50000)
    expect(analytics.profitMarginPct).toBe(67)
    expect(analytics.okrAvgProgress).toBe(60)
    expect(analytics.activePipelineValue).toBe(85000)
    expect(analytics.healthScore).toBeGreaterThan(40)
    expect(analytics.monthlySeries).toHaveLength(6)

    const overview = await executeAgentTool('get_company_overview', {})
    expect(overview.status).toBe('done')
    if (overview.status === 'done') {
      expect(overview.record.ok).toBe(true)
      expect(overview.record.summary).toContain('NovaTech Egypt')
    }
  })

  it('persists multi-boards and extracts offline tasks cleanly from Smart Whiteboard nodes', () => {
    const b1 = createEmptyBoard('Sprint Board', 'grid')
    b1.stickies.push({
      id: 'st1',
      x: 100,
      y: 100,
      width: 280,
      height: 180,
      bg: '#FEF08A',
      text: '- Fix offline task sync!\n- Ship v2.3.0 Android APK',
    })
    b1.texts.push({
      id: 'tx1',
      x: 420,
      y: 120,
      text: 'Prepare Q1 investor pitch deck',
      color: '#0F172A',
      fontSize: 28,
    })
    saveBoards(b1.id, [b1])

    const loaded = loadBoards('Default')
    expect(loaded.activeId).toBe(b1.id)
    expect(loaded.boards[0].title).toBe('Sprint Board')

    const extracted = extractBoardContentOffline(loaded.boards[0], true)
    expect(extracted.source).toBe('offline-local')
    expect(extracted.tasks.length).toBe(3)
    const urgentTask = extracted.tasks.find((t) => t.title.includes('Fix offline task sync'))
    expect(urgentTask).toBeDefined()
    expect(urgentTask?.priority).toBe('high')
    expect(extracted.tasks.some((t) => t.title.includes('Prepare Q1 investor pitch deck'))).toBe(true)
  })

  it('handles AlarmBridge & Offline Auto-Sync gracefully on web/jsdom', async () => {
    expect(hasNativeAlarmBridge()).toBe(false)
    expect(getPendingQueueCount()).toBe(0)
    const flush = await flushPendingCloudSync()
    expect(flush.synced).toBe(false)
  })
})
