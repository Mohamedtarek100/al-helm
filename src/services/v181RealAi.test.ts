import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { hasRemoteAiKey, saveAiConfig } from './aiConfig'
import { resetPollinationsCooldown, runAiAgentTurn } from './aiAgent'
import { parseInlineToolCalls } from './webLlmEngine'
import { extractPuterText, extractPuterToolCalls } from './puterEngine'
import { getState, initStore, resetAllData } from './store'

describe('v1.8.1 Zero-Key Real LLM Engines (Pollinations, Puter, WebLLM)', () => {
  beforeEach(async () => {
    window.localStorage.clear()
    resetPollinationsCooldown()
    await initStore(true)
    await resetAllData()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    resetPollinationsCooldown()
  })

  it('marks Pollinations, Puter, and WebLLM as ready with zero API key', () => {
    expect(hasRemoteAiKey(saveAiConfig({ provider: 'pollinations', apiKey: '' }))).toBe(true)
    expect(hasRemoteAiKey(saveAiConfig({ provider: 'puter', apiKey: '' }))).toBe(true)
    expect(hasRemoteAiKey(saveAiConfig({ provider: 'webllm', apiKey: '' }))).toBe(true)
  })

  it('keeps anonymous Pollinations payload compact (< 4.5 KB) and executes inline GPT tool_call + reply in 1 round', async () => {
    saveAiConfig({ provider: 'pollinations', apiKey: '' })
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                role: 'assistant',
                content: [
                  'حاضر يا صاحبي، سجلتلك المهمة المستعجلة الساعة 9 بالليل! ذاكر 25 دقيقة بتركيز وخذ 5 دقايق راحة.',
                  '```tool_call',
                  '{"name":"create_task","args":{"title":"مذاكرة شبكات","priority":"urgent","dueTime":"21:00"}}',
                  '```',
                ].join('\n'),
              },
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    )

    const result = await runAiAgentTurn([], 'ازيك يا صاحبي عايزك تعملي مهمة مستعجلة أذاكر شبكات النهاردة الساعة 9 بالليل')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const sentBody = String((fetchMock.mock.calls[0]?.[1] as RequestInit | undefined)?.body ?? '')
    expect(new TextEncoder().encode(sentBody).byteLength).toBeLessThan(4500)
    expect(JSON.parse(sentBody).tools).toBeUndefined()
    expect(result.actions).toHaveLength(1)
    expect(result.actions[0].tool).toBe('create_task')
    expect(result.actions[0].ok).toBe(true)
    expect(result.reply).toContain('حاضر يا صاحبي')
    expect(result.reply).not.toContain('```tool_call')
    expect(getState().tasks.some((t) => t.title === 'مذاكرة شبكات' && t.priority === 'urgent' && t.dueTime === '21:00')).toBe(true)
  })

  it('also executes native GPT tool_calls from Pollinations when returned', async () => {
    saveAiConfig({ provider: 'pollinations', apiKey: '' })
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                role: 'assistant',
                content: null,
                tool_calls: [
                  {
                    id: 'call_1',
                    type: 'function',
                    function: {
                      name: 'create_task',
                      arguments: JSON.stringify({ title: 'OS Memory Paging Lab', priority: 'urgent', dueTime: '20:30' }),
                    },
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    )

    const result = await runAiAgentTurn([], 'ضيف مهمة عاجلة معمل نظم التشغيل الساعة 8 ونص بالليل')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(result.actions).toHaveLength(1)
    expect(result.actions[0].tool).toBe('create_task')
    expect(result.actions[0].ok).toBe(true)
    expect(getState().tasks.some((t) => t.title === 'OS Memory Paging Lab' && t.priority === 'urgent')).toBe(true)
  })

  it('falls back seamlessly to smart local engine if Pollinations hits 402 free cooldown', async () => {
    saveAiConfig({ provider: 'pollinations', apiKey: '' })
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ status: 402, error: { code: 'FREE_LIMIT' } }), { status: 402 }),
    )

    const result = await runAiAgentTurn([], 'ضيف كورس Algorithms على YouTube دروس: Sorting, Graphs')
    expect(result.actions.some((a) => a.tool === 'create_course' && a.ok)).toBe(true)
    expect(result.reply).toContain('Qwen2.5')
    expect(getState().settings.courses?.some((c) => c.title.includes('Algorithms'))).toBe(true)
  })

  it('parses fenced inline tool_call JSON blocks for WebLLM local neural models & Puter helpers', () => {
    const sample = [
      'أكيد! هضيف المهمة دلوقتي.',
      '```tool_call',
      '{"name": "create_task", "args": {"title": "Review Trees", "priority": "high"}}',
      '```',
    ].join('\n')
    const parsed = parseInlineToolCalls(sample)
    expect(parsed.calls).toHaveLength(1)
    expect(parsed.calls[0].name).toBe('create_task')
    expect(parsed.calls[0].args.title).toBe('Review Trees')
    expect(parsed.cleanText).toBe('أكيد! هضيف المهمة دلوقتي.')

    expect(extractPuterText({ message: { content: 'Hello from Puter' } })).toBe('Hello from Puter')
    expect(extractPuterToolCalls({ message: { tool_calls: [{ id: '1', function: { name: 'list_courses', arguments: '{}' } }] } })).toHaveLength(1)
  })
})
