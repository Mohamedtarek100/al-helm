import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  addBrainFact,
  addBrainQa,
  addBrainSkill,
  buildTrainedMemoryContext,
  clearAiBrain,
  exportAiBrainJson,
  getBrainStats,
  importAiBrainJson,
  ingestDocumentIntoBrain,
  searchAiBrain,
} from './aiMemory'
import { hasRemoteAiKey, saveAiConfig } from './aiConfig'
import { getPollinationsCooldownSeconds, resetPollinationsCooldown, runAiAgentTurn } from './aiAgent'
import { AI_TOOL_DEFS } from './aiTools'
import { getState, initStore, resetAllData } from './store'

describe('v2.0.0 Trainable Personal AI Brain, Wllama CPU LLM, Cloud Gateway & Hardened Puter/Pollinations', () => {
  beforeEach(async () => {
    window.localStorage.clear()
    clearAiBrain()
    resetPollinationsCooldown()
    await initStore(true)
    await resetAllData()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    resetPollinationsCooldown()
  })

  it('registers all 58 tools including the 4 self-training AI Brain tools', () => {
    expect(AI_TOOL_DEFS.length).toBeGreaterThanOrEqual(58)
    const names = new Set(AI_TOOL_DEFS.map((t) => t.name))
    expect(names.has('train_ai_memory')).toBe(true)
    expect(names.has('train_ai_qa')).toBe(true)
    expect(names.has('train_ai_skill')).toBe(true)
    expect(names.has('search_ai_memory')).toBe(true)
  })

  it('marks wllama (CPU WASM) & cloud gateway ready with zero client API key, and requires key for cerebras/github', () => {
    expect(hasRemoteAiKey(saveAiConfig({ provider: 'wllama', apiKey: '' }))).toBe(true)
    expect(hasRemoteAiKey(saveAiConfig({ provider: 'cloud', apiKey: '' }))).toBe(true)
    expect(hasRemoteAiKey(saveAiConfig({ provider: 'cerebras', apiKey: '' }))).toBe(false)
    expect(hasRemoteAiKey(saveAiConfig({ provider: 'cerebras', apiKey: 'csk-test' }))).toBe(true)
    expect(hasRemoteAiKey(saveAiConfig({ provider: 'github', apiKey: 'ghp_test' }))).toBe(true)
  })

  it('trains facts, Q&As, skills, and chunked documents with bilingual Arabic+English RAG search and export/import', () => {
    addBrainFact('اسمي محمد وبطور تطبيق 4uLife بـ React و TypeScript')
    addBrainQa('إيه هي قاعدة بيانات المشروع؟', 'نستخدم Supabase PostgreSQL مع Row Level Security')
    addBrainSkill('روتين الشغل', 'ضيف مهمة مراجعة الكود')
    const ingested = ingestDocumentIntoBrain('OS_Notes.md', 'Virtual memory maps logical addresses to physical frames using page tables and TLB caching. '.repeat(12))

    expect(ingested.chunksAdded).toBeGreaterThanOrEqual(2)
    expect(getBrainStats().facts).toBe(1)
    expect(getBrainStats().qa).toBe(1)
    expect(getBrainStats().skills).toBe(1)

    const arHits = searchAiBrain('قاعدة بيانات المشروع')
    expect(arHits.length).toBeGreaterThan(0)
    expect(arHits[0].item.content).toContain('Supabase')

    const enHits = searchAiBrain('TLB virtual memory page tables')
    expect(enHits.length).toBeGreaterThan(0)
    expect(enHits[0].item.kind).toBe('doc')

    const ctx = buildTrainedMemoryContext('قاعدة بيانات المشروع')
    expect(ctx).toContain('4uLife')
    expect(ctx).toContain('Supabase')

    const exported = exportAiBrainJson()
    clearAiBrain()
    expect(getBrainStats().total).toBe(0)
    const importedCount = importAiBrainJson(exported)
    expect(importedCount).toBeGreaterThanOrEqual(5)
  })

  it('supports inline chat self-training ("اتعلم إن ...", "لما أقولك X اعمل Y") and executes trained custom skills immediately', async () => {
    saveAiConfig({ provider: 'local', apiKey: '' })

    const trainFactRes = await runAiAgentTurn([], 'اتعلم إن تخصصي هندسة برمجيات وأنظمة موزعة')
    expect(trainFactRes.actions.some((a) => a.tool === 'train_ai_memory' && a.ok)).toBe(true)

    const trainSkillRes = await runAiAgentTurn([], 'لما أقولك روتين الشغل اعمل ضيف مهمة مراجعة كود السيرفر')
    expect(trainSkillRes.actions.some((a) => a.tool === 'train_ai_skill' && a.ok)).toBe(true)

    // Now trigger the custom taught skill — should immediately create the task!
    const runSkillRes = await runAiAgentTurn([], 'روتين الشغل')
    expect(runSkillRes.actions.some((a) => a.tool === 'create_task' && a.ok)).toBe(true)
    expect(getState().tasks.some((t) => t.title.includes('مراجعة كود السيرفر'))).toBe(true)
  })

  it('avoids blind Pollinations 402 spam by activating local cooldown after 402 and answering immediately', async () => {
    saveAiConfig({ provider: 'pollinations', apiKey: '' })
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ status: 402, error: { code: 'FREE_LIMIT' } }), { status: 402 }),
    )

    await runAiAgentTurn([], 'حلل أدائي')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(getPollinationsCooldownSeconds()).toBeGreaterThan(30)

    // Second immediate message during cooldown must NOT spam fetch again!
    const second = await runAiAgentTurn([], 'ضيف مهمة اختبار فوري')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(second.actions.some((a) => a.tool === 'create_task' && a.ok)).toBe(true)
  })

  it('never hangs on Puter when user is not signed in — returns fast actionable puterAuthNeeded card', async () => {
    saveAiConfig({ provider: 'puter', apiKey: '' })
    ;(window as unknown as { puter?: unknown }).puter = {
      auth: { isSignedIn: () => false },
      ai: { chat: vi.fn() },
    }
    const res = await runAiAgentTurn([], 'اهلا يا صاحبي')
    expect(res.puterAuthNeeded).toBe(true)
    expect(res.reply).toContain('Puter')
    delete (window as unknown as { puter?: unknown }).puter
  })
})
