import { beforeEach, describe, expect, it } from 'vitest'
import { AI_TOOL_DEFS, executeAgentTool } from './aiTools'
import { describeToolCall, emitAgentProgress, getAgentUiContext, setAgentUiContext, subscribeAgentProgress, type AgentProgressEvent } from './aiProgress'
import { clearSavedSources, listSavedSources, listSessionArtifacts, registerSessionArtifact, saveSourcesToVault, subscribeAiVault } from './aiCloudActions'
import { createQuickNote } from './store'

describe('v2.2.0 Omniscient AI Studio, 88 Tools, Progress Bus & Vault', () => {
  beforeEach(() => {
    clearSavedSources()
  })

  it('registers at least 88 unique AI tools including all v2.2.0 capabilities', () => {
    const names = AI_TOOL_DEFS.map((d) => d.name)
    const unique = new Set(names)
    expect(unique.size).toBe(names.length)
    expect(names.length).toBeGreaterThanOrEqual(88)

    const requiredV22 = [
      'web_search',
      'read_url',
      'run_code',
      'get_full_snapshot',
      'search_app',
      'generate_report',
      'toggle_flashlight',
      'set_volume',
      'vibrate_device',
      'set_timer',
      'add_calendar_event',
      'list_installed_apps',
      'launch_app',
      'open_url',
      'share_text',
      'copy_to_clipboard',
    ]
    for (const toolName of requiredV22) {
      expect(unique.has(toolName)).toBe(true)
    }
  })

  it('tracks live UI route context and emits progress timeline events', () => {
    setAgentUiContext({ route: '/progress' })
    expect(getAgentUiContext().route).toBe('/progress')

    const seen: AgentProgressEvent[] = []
    const unsub = subscribeAgentProgress((ev) => seen.push(ev))
    emitAgentProgress({ id: 'p1', kind: 'tool', tool: 'web_search', label: 'Searching web...', status: 'running' })
    emitAgentProgress({ id: 'p1', kind: 'tool', tool: 'web_search', label: 'Found 8 sources', status: 'done' })
    unsub()

    expect(seen).toHaveLength(2)
    expect(seen[0].kind).toBe('tool')
    expect(seen[1].status).toBe('done')

    expect(describeToolCall('web_search', { query: 'React 19' }, true)).toContain('يبحث')
    expect(describeToolCall('run_code', { language: 'python' }, false)).toContain('python')
    expect(describeToolCall('toggle_flashlight', {}, true)).toContain('الكشاف')
  })

  it('persists deduplicated web sources and session PDF artifacts in the Library Vault', () => {
    let notified = 0
    const unsub = subscribeAiVault(() => { notified += 1 })

    saveSourcesToVault([
      { title: 'MDN Docs', url: 'https://developer.mozilla.org/en-US/', snippet: 'Web docs' },
      { title: 'MDN Duplicate', url: 'https://developer.mozilla.org/en-US/', snippet: 'Dup' },
      { title: 'Python Docs', url: 'https://docs.python.org/3/', snippet: 'Python stdlib' },
    ])
    const saved = listSavedSources()
    expect(saved.map((s) => s.url)).toContain('https://developer.mozilla.org/en-US/')
    expect(saved.map((s) => s.url)).toContain('https://docs.python.org/3/')
    expect(saved.filter((s) => s.url === 'https://developer.mozilla.org/en-US/')).toHaveLength(1)

    registerSessionArtifact({
      id: 'art-test-1',
      filename: 'report.pdf',
      mimeType: 'application/pdf',
      kind: 'pdf',
      title: 'Test Report',
      previewText: 'Test summary',
      sizeBytes: 2048,
    })
    expect(listSessionArtifacts().some((a) => a.id === 'art-test-1')).toBe(true)
    expect(notified).toBeGreaterThanOrEqual(2)
    unsub()
  })

  it('executes get_full_snapshot, search_app, and generate_report across all app data', async () => {
    await executeAgentTool('create_task', {
      title: 'Finish Algorithms Assignment v22',
      description: 'Dynamic programming DP problems',
      priority: 'urgent',
      dueDate: '2026-12-10',
    })
    await executeAgentTool('create_goal', {
      title: 'Reach 3.8 GPA this term v22',
    })
    await createQuickNote({
      title: 'Dijkstra Complexity v22',
      body: 'O((V + E) log V) with binary heap',
      language: 'text',
    })

    setAgentUiContext({ route: '/tasks' })

    const snap = await executeAgentTool('get_full_snapshot', {})
    expect(snap.status).toBe('done')
    if (snap.status === 'done') {
      expect(snap.record.ok).toBe(true)
      const snapData = snap.record.data as Record<string, unknown>
      expect(snapData.route).toBe('/tasks')
      expect((snapData.tasks as unknown[]).length).toBeGreaterThanOrEqual(1)
      expect((snapData.goals as unknown[]).length).toBeGreaterThanOrEqual(1)
      expect((snapData.notes as unknown[]).length).toBeGreaterThanOrEqual(1)
    }

    const searchRes = await executeAgentTool('search_app', { query: 'Algorithms Assignment v22' })
    expect(searchRes.status).toBe('done')
    if (searchRes.status === 'done') {
      expect(searchRes.record.ok).toBe(true)
      const hits = (searchRes.record.data as { hits: Array<{ section: string; title: string }> }).hits
      expect(hits.some((m) => m.title.includes('Algorithms Assignment v22'))).toBe(true)
    }

    const reportRes = await executeAgentTool('generate_report', { period: 'weekly', exportPdf: false })
    expect(reportRes.status).toBe('done')
    if (reportRes.status === 'done') {
      expect(reportRes.record.ok).toBe(true)
      expect(reportRes.record.summary).toContain('Score')
    }
  })

  it('handles new mobile hardware controls safely on web/jsdom without throwing', async () => {
    const flash = await executeAgentTool('toggle_flashlight', { enabled: true })
    expect(flash.status).toBe('done')
    if (flash.status === 'done') {
      expect(flash.record.summary.length).toBeGreaterThan(0)
    }

    const vol = await executeAgentTool('set_volume', { stream: 'media', levelPercent: 50 })
    expect(vol.status).toBe('done')

    const apps = await executeAgentTool('list_installed_apps', {})
    expect(apps.status).toBe('done')

    const cal = await executeAgentTool('add_calendar_event', { title: 'Study Sync', date: '2026-12-10', time: '14:00' })
    expect(cal.status).toBe('done')
  })
})
