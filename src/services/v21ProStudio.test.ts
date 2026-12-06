import { beforeEach, describe, expect, it } from 'vitest'
import {
  createNewConversation,
  deleteConversationById,
  filterConversations,
  loadConversationsState,
  renameConversationById,
  togglePinConversationById,
  updateConversationMessages,
} from './aiConversations'
import { CLOUD_MODEL_OPTIONS, loadAiConfig, saveAiConfig } from './aiConfig'
import { AI_TOOL_DEFS, executeAgentTool } from './aiTools'
import { generatePdfArtifact } from './pdfGenerator'
import { formatBytesReadable, getDeviceStatusSnapshot } from './deviceBridge'
import { runAiAgentTurn } from './aiAgent'

describe('v2.1.0 Pro AI Studio, In-App PDF Reader, 70 Tools & Mobile Device Bridge', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('registers all 70 tools including the 12 new Mobile Device Bridge tools', () => {
    expect(AI_TOOL_DEFS.length).toBeGreaterThanOrEqual(70)
    const names = new Set(AI_TOOL_DEFS.map((t) => t.name))
    const requiredMobile = [
      'search_contacts',
      'call_phone',
      'send_sms',
      'send_whatsapp',
      'compose_email',
      'open_email_inbox',
      'set_native_alarm',
      'open_mobile_app',
      'open_maps',
      'get_device_status',
      'clear_app_cache',
      'open_device_settings',
    ]
    for (const tool of requiredMobile) {
      expect(names.has(tool)).toBe(true)
    }
  })

  it('supports ChatGPT/Gemini multi-conversation CRUD, pinning, renaming, searching, and legacy migration', () => {
    localStorage.setItem('alhelm.v1.aiHistory', JSON.stringify([
      { id: 'u1', role: 'user', content: 'خطة مذاكرة الخوارزميات', at: '2026-12-06T00:00:00Z' },
      { id: 'a1', role: 'assistant', content: 'تم إعداد الخطة بنجاح!', at: '2026-12-06T00:00:02Z' },
    ]))

    const migrated = loadConversationsState('New Chat')
    expect(migrated.conversations.length).toBe(1)
    expect(migrated.conversations[0].title).toContain('خطة مذاكرة الخوارزميات')

    const created = createNewConversation(migrated.conversations, 'New Chat')
    expect(created.conversations.length).toBe(2)

    const updated = updateConversationMessages(
      created.conversations,
      created.activeId,
      [{ id: 'u2', role: 'user', content: 'Build Merge Sort in Python', at: '2026-12-06T01:00:00Z' }],
      'New Chat',
    )
    expect(updated.find((c) => c.id === created.activeId)?.title).toBe('Build Merge Sort in Python')

    const pinned = togglePinConversationById(updated, created.activeId, created.activeId)
    expect(pinned[0].id).toBe(created.activeId)
    expect(pinned[0].pinned).toBe(true)

    const renamed = renameConversationById(pinned, created.activeId, 'Python Algorithms')
    expect(renamed.find((c) => c.id === created.activeId)?.title).toBe('Python Algorithms')

    const searchHits = filterConversations(renamed, 'خوارزميات')
    expect(searchHits.length).toBe(1)

    const afterDelete = deleteConversationById(renamed, created.activeId, created.activeId, 'New Chat')
    expect(afterDelete.conversations.length).toBe(1)
  })

  it('exposes the live Gemini 4 + Groq 120B Cloud model switcher options and persists preferred model', () => {
    const ids = CLOUD_MODEL_OPTIONS.map((m) => m.id)
    expect(ids).toContain('auto-cloud')
    expect(ids).toContain('gemini-4-hydrogen')
    expect(ids).toContain('gemini-3.8-flash')
    expect(ids).toContain('openai/gpt-oss-120b')
    expect(ids).toContain('qwen/qwen3.8-27b')

    saveAiConfig({ provider: 'cloud', model: 'openai/gpt-oss-120b' })
    const loaded = loadAiConfig()
    expect(loaded.provider).toBe('cloud')
    expect(loaded.model).toBe('openai/gpt-oss-120b')
  })

  it('generates upgraded PDF artifacts with tables, blockquotes, numbered lists & sourceMarkdown for In-App Viewer', () => {
    const art = generatePdfArtifact({
      title: 'خطة مذاكرة أسبوعية',
      content: [
        '## الجدول الأسبوعي',
        '| اليوم | المادة | المدة |',
        '| --- | --- | --- |',
        '| السبت | هياكل البيانات | ساعتين |',
        '> ركّز على التطبيق العملي أولاً.',
        '1. حل 3 مسائل برمجية',
        '2. مراجعة الملاحظات',
      ].join('\n'),
    })
    expect(art.kind).toBe('pdf')
    expect(art.filename).toMatch(/\.pdf$/i)
    expect(art.sizeBytes).toBeGreaterThan(150)
    expect(art.pageCount).toBeGreaterThanOrEqual(1)
    expect(art.sourceMarkdown).toContain('الجدول الأسبوعي')
    expect(art.sourceMarkdown).toContain('هياكل البيانات')
  })

  it('executes mobile device status & cache tools cleanly on Web/jsdom without throwing', async () => {
    expect(formatBytesReadable(0)).toBe('0 B')
    expect(formatBytesReadable(2048)).toBe('2.0 KB')
    expect(formatBytesReadable(15 * 1024 * 1024)).toBe('15 MB')

    const snap = await getDeviceStatusSnapshot()
    expect(snap.ok).toBe(true)
    expect(snap.platform).toBe('web')

    const statusTool = await executeAgentTool('get_device_status', {})
    expect(statusTool.status).toBe('done')
    if (statusTool.status === 'done') {
      expect(statusTool.record.ok).toBe(true)
      expect(statusTool.record.summary).toContain('Device (web)')
    }

    const cacheTool = await executeAgentTool('clear_app_cache', {})
    expect(cacheTool.status).toBe('done')
    if (cacheTool.status === 'done') {
      expect(cacheTool.record.ok).toBe(true)
      expect(cacheTool.record.summary).toContain('Cleared 4uLife cache')
    }

    const aiStatus = await runAiAgentTurn([], 'افحص حالة الموبايل دلوقتي')
    expect(aiStatus.actions.some((a) => a.tool === 'get_device_status' && a.ok)).toBe(true)
  })
})
