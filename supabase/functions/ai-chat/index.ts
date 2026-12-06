/**
 * 4uLife Cloud AI Edge Gateway (`supabase/functions/ai-chat`).
 *
 * Powers ALL 4uLife Mobile (Android APK) & Web users with instant, zero-cooldown,
 * multimodal, 58-tool AI — zero API key needed on client devices!
 *
 * Server-side secrets (`supabase secrets set`):
 *   - GEMINI_API_KEY      (Primary: 10 Google Models — Gemini 4 / 3.8 / 3.7 / 3.6 / 3.5 / 3 Flash / 3.5 & 3.1 Lite / Gemma 4 26B & 31B · 29,920+ RPD!)
 *   - GROQ_API_KEY        (Ultra-Fast Failover: openai/gpt-oss-120b -> qwen/qwen3.8-27b -> openai/gpt-oss-20b -> allam-2-7b · 3,000+ RPD @ ~450ms!)
 *   - CEREBRAS_API_KEY    (Optional failover: Llama 3.3 70B @ 2,000 tok/s)
 *   - GITHUB_MODELS_TOKEN (Optional failover: GPT-4o / GPT-4o-mini)
 *   - OPENROUTER_API_KEY  (Optional failover: Llama 3.3 70B :free)
 */

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Content-Type': 'application/json; charset=utf-8',
}

interface OpenAiToolCall {
  id: string
  type?: string
  thoughtSignature?: string
  function: { name: string; arguments: string }
}

interface IncomingMessage {
  role: 'system' | 'user' | 'assistant' | 'tool'
  content: unknown
  tool_call_id?: string
  tool_calls?: OpenAiToolCall[]
  name?: string
}

interface OpenAiToolDef {
  type?: string
  function?: {
    name: string
    description?: string
    parameters?: {
      type?: string
      properties?: Record<string, { type?: string; description?: string; enum?: string[] }>
      required?: string[]
    }
  }
}

interface GatewayBody {
  messages?: IncomingMessage[]
  tools?: OpenAiToolDef[]
  hasImages?: boolean
  preferredProvider?: 'gemini' | 'groq'
  preferredModel?: string
}

const GEMINI_FAILOVER_MODELS = [
  'gemini-4-hydrogen',
  'gemini-3.8-flash',
  'gemini-3.7-flash',
  'gemini-3.6-flash',
  'gemini-3.5-flash',
  'gemini-3-flash-preview',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemma-4-26b-a4b-it',
  'gemma-4-31b-it',
]

const GROQ_FAILOVER_MODELS = [
  'openai/gpt-oss-120b',
  'qwen/qwen3.8-27b',
  'openai/gpt-oss-20b',
  'allam-2-7b',
]

function jsonRes(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: CORS_HEADERS })
}

function configuredProviders(): string[] {
  const list: string[] = []
  if (Deno.env.get('GEMINI_API_KEY')?.trim()) list.push('gemini')
  if (Deno.env.get('GROQ_API_KEY')?.trim()) list.push('groq')
  if (Deno.env.get('CEREBRAS_API_KEY')?.trim()) list.push('cerebras')
  if (Deno.env.get('GITHUB_MODELS_TOKEN')?.trim()) list.push('github')
  if (Deno.env.get('OPENROUTER_API_KEY')?.trim()) list.push('openrouter')
  return list
}

function convertToolsToGeminiDeclarations(tools?: OpenAiToolDef[]): Array<Record<string, unknown>> {
  if (!Array.isArray(tools) || tools.length === 0) return []
  const decls: Array<Record<string, unknown>> = []
  for (const t of tools) {
    const fn = t?.function
    if (!fn?.name) continue
    const props = fn.parameters?.properties ?? {}
    const geminiProps: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(props)) {
      geminiProps[k] = {
        type: String(v?.type ?? 'string').toUpperCase(),
        description: String(v?.description ?? ''),
        ...(Array.isArray(v?.enum) && v.enum.length > 0 ? { enum: v.enum } : {}),
      }
    }
    decls.push({
      name: fn.name,
      description: String(fn.description ?? ''),
      parameters: {
        type: 'OBJECT',
        properties: geminiProps,
        ...(Array.isArray(fn.parameters?.required) && fn.parameters!.required!.length > 0
          ? { required: fn.parameters!.required }
          : {}),
      },
    })
  }
  return decls
}

function convertMessagesToGeminiContents(messages: IncomingMessage[]): Array<{ role: 'user' | 'model'; parts: Array<Record<string, unknown>> }> {
  const toolIdToName = new Map<string, string>()
  const contents: Array<{ role: 'user' | 'model'; parts: Array<Record<string, unknown>> }> = []

  for (const m of messages) {
    if (m.role === 'system') continue

    if (m.role === 'assistant') {
      const parts: Array<Record<string, unknown>> = []
      if (typeof m.content === 'string' && m.content.trim()) {
        parts.push({ text: m.content })
      }
      if (Array.isArray(m.tool_calls)) {
        for (const tc of m.tool_calls) {
          if (!tc?.function?.name) continue
          if (tc.id) toolIdToName.set(tc.id, tc.function.name)
          let args: Record<string, unknown> = {}
          try {
            args = JSON.parse(tc.function.arguments || '{}') as Record<string, unknown>
          } catch {
            args = {}
          }
          parts.push({
            functionCall: { name: tc.function.name, args },
            ...(tc.thoughtSignature ? { thoughtSignature: tc.thoughtSignature } : {}),
          })
        }
      }
      if (parts.length > 0) contents.push({ role: 'model', parts })
      continue
    }

    if (m.role === 'tool') {
      const fnName = (m.tool_call_id && toolIdToName.get(m.tool_call_id)) || m.name || 'tool_result'
      let responseObj: Record<string, unknown> = {}
      try {
        const parsed = typeof m.content === 'string' ? JSON.parse(m.content) : m.content
        responseObj = parsed && typeof parsed === 'object' && !Array.isArray(parsed)
          ? (parsed as Record<string, unknown>)
          : { result: parsed }
      } catch {
        responseObj = { result: String(m.content ?? '') }
      }
      const part = { functionResponse: { name: fnName, response: responseObj } }
      const last = contents[contents.length - 1]
      if (last && last.role === 'user' && last.parts.every((p) => 'functionResponse' in p)) {
        last.parts.push(part)
      } else {
        contents.push({ role: 'user', parts: [part] })
      }
      continue
    }

    // User turn (supports multimodal text + base64 image_url!)
    const parts: Array<Record<string, unknown>> = []
    if (Array.isArray(m.content)) {
      for (const item of m.content as Array<{ type?: string; text?: string; image_url?: { url?: string } }>) {
        if (item.type === 'text' && item.text) parts.push({ text: item.text })
        else if (item.type === 'image_url' && item.image_url?.url) {
          const match = /^data:([^;]+);base64,(.+)$/.exec(item.image_url.url)
          if (match) parts.push({ inline_data: { mime_type: match[1], data: match[2] } })
        }
      }
    } else if (typeof m.content === 'string' && m.content.trim()) {
      parts.push({ text: m.content })
    }
    if (parts.length > 0) contents.push({ role: 'user', parts })
  }

  return contents
}

async function callGeminiWithFailover(
  apiKey: string,
  messages: IncomingMessage[],
  tools?: OpenAiToolDef[],
  preferredModel?: string,
): Promise<{ ok: boolean; status: number; data: unknown }> {
  const sys = messages.filter((m) => m.role === 'system').map((m) => String(m.content ?? '')).join('\n')
  const contents = convertMessagesToGeminiContents(messages)
  const decls = convertToolsToGeminiDeclarations(tools)

  const orderedModels = preferredModel && GEMINI_FAILOVER_MODELS.includes(preferredModel)
    ? [preferredModel, ...GEMINI_FAILOVER_MODELS.filter((m) => m !== preferredModel)]
    : GEMINI_FAILOVER_MODELS

  let lastStatus = 500
  let lastData: unknown = {}

  for (const model of orderedModels) {
    const isGemma = model.startsWith('gemma-')
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`
    const runGeminiFetch = async (useTools: boolean, compact = false) => {
      const activeContents = compact ? contents.slice(-6) : contents
      const payload: Record<string, unknown> = {
        ...(sys ? { system_instruction: { parts: [{ text: compact ? sys.slice(0, 1400) : sys }] } } : {}),
        contents: activeContents,
        ...(useTools && decls.length > 0 ? { tools: [{ function_declarations: decls }] } : {}),
      }
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify(payload),
      })
      const raw = await res.json().catch(() => ({})) as {
        candidates?: Array<{
          content?: {
            parts?: Array<{
              text?: string
              thought?: boolean
              thoughtSignature?: string
              functionCall?: { name: string; args?: Record<string, unknown> }
            }>
          }
        }>
        error?: { message?: string }
      }
      return { res, raw }
    }

    let { res, raw } = await runGeminiFetch(true, false)

    // Gemma 4 has 15K TPM free limit: if 72-tool schema triggers 400/413/429, retry compactly without tools
    if (!res.ok && isGemma && decls.length > 0 && [400, 413, 429].includes(res.status)) {
      const retry = await runGeminiFetch(false, true)
      res = retry.res
      raw = retry.raw
    }

    if (!res.ok) {
      lastStatus = res.status
      lastData = raw
      // Retry next model in failover chain on 429, 503, 500, or 404
      if ([404, 429, 500, 502, 503, 504].includes(res.status)) continue
      return { ok: false, status: res.status, data: raw }
    }

    const parts = raw.candidates?.[0]?.content?.parts ?? []
    // Filter out internal reasoning parts (`thought: true`) emitted by Gemma 4 / Gemini 4 thinking models!
    const visibleParts = parts.filter((p) => !p.thought)
    const text = (visibleParts.length > 0 ? visibleParts : parts)
      .map((p) => (p.thought ? '' : (p.text ?? '')))
      .join('\n')
      .trim()
    const toolCalls: OpenAiToolCall[] = parts
      .filter((p): p is { functionCall: { name: string; args?: Record<string, unknown> }; thoughtSignature?: string } => Boolean(p.functionCall?.name))
      .map((p, idx) => ({
        id: `gcall_${Date.now()}_${idx}`,
        type: 'function',
        ...(p.thoughtSignature ? { thoughtSignature: p.thoughtSignature } : {}),
        function: {
          name: p.functionCall.name,
          arguments: JSON.stringify(p.functionCall.args ?? {}),
        },
      }))

    return {
      ok: true,
      status: 200,
      data: {
        provider: 'gemini',
        model,
        choices: [
          {
            message: {
              role: 'assistant',
              content: text || null,
              ...(toolCalls.length > 0 ? { tool_calls: toolCalls } : {}),
            },
          },
        ],
      },
    }
  }

  return { ok: false, status: lastStatus, data: lastData }
}

function sanitizeMessagesForOpenAiCompat(
  messages: IncomingMessage[],
  allowImages: boolean,
): IncomingMessage[] {
  return messages.map((m) => {
    const clean: IncomingMessage = { role: m.role, content: m.content }
    if (m.tool_call_id) clean.tool_call_id = m.tool_call_id
    if (m.name) clean.name = m.name
    if (Array.isArray(m.tool_calls) && m.tool_calls.length > 0) {
      clean.tool_calls = m.tool_calls.map((tc) => ({
        id: tc.id,
        type: tc.type ?? 'function',
        function: {
          name: tc.function.name,
          arguments: tc.function.arguments,
        },
      }))
    }
    if (!allowImages && Array.isArray(m.content)) {
      const parts = (m.content as Array<{ type?: string; text?: string }>)
        .map((item) => (item.type === 'text' && item.text ? item.text : item.type === 'image_url' ? '[Image attached]' : ''))
        .filter(Boolean)
      clean.content = parts.join('\n') || '[Image attached]'
    }
    return clean
  })
}

function stripReasoningTags(data: unknown): unknown {
  if (!data || typeof data !== 'object') return data
  const rec = data as { choices?: Array<{ message?: { content?: unknown } }> }
  const first = rec.choices?.[0]?.message
  if (first && typeof first.content === 'string') {
    const cleaned = first.content.replace(/<think>[\s\S]*?<\/think>/gi, '').trim()
    first.content = cleaned || first.content
  }
  return data
}

async function callOpenAiCompat(
  url: string,
  apiKey: string,
  model: string,
  messages: IncomingMessage[],
  tools?: OpenAiToolDef[],
  extraHeaders: Record<string, string> = {},
  allowImages = false,
): Promise<{ ok: boolean; status: number; data: unknown }> {
  const cleanMessages = sanitizeMessagesForOpenAiCompat(messages, allowImages)
  const payload: Record<string, unknown> = { model, messages: cleanMessages }
  if (Array.isArray(tools) && tools.length > 0) {
    payload.tools = tools
    payload.tool_choice = 'auto'
  }
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
      ...extraHeaders,
    },
    body: JSON.stringify(payload),
  })
  const data = stripReasoningTags(await res.json().catch(() => ({})))
  return { ok: res.ok, status: res.status, data }
}

async function callGroqWithFailover(
  apiKey: string,
  messages: IncomingMessage[],
  tools?: OpenAiToolDef[],
  preferredModel?: string,
): Promise<{ ok: boolean; status: number; model: string; data: unknown }> {
  const orderedModels = preferredModel && GROQ_FAILOVER_MODELS.includes(preferredModel)
    ? [preferredModel, ...GROQ_FAILOVER_MODELS.filter((m) => m !== preferredModel)]
    : GROQ_FAILOVER_MODELS

  let lastStatus = 500
  let lastModel = orderedModels[0]
  let lastData: unknown = {}

  for (const model of orderedModels) {
    lastModel = model
    let out = await callOpenAiCompat(
      'https://api.groq.com/openai/v1/chat/completions',
      apiKey,
      model,
      messages,
      tools,
      {},
      false,
    )
    if (out.ok) return { ok: true, status: 200, model, data: out.data }

    // If Groq rejected the large 58-tool schema or hit 8K TPM budget (400/413/429), retry compactly without tools
    if (tools && tools.length > 0 && (out.status === 400 || out.status === 413 || out.status === 429)) {
      const compactMsgs = [
        ...messages.filter((m) => m.role === 'system').slice(0, 1),
        ...messages.filter((m) => m.role !== 'system').slice(-8),
      ]
      out = await callOpenAiCompat(
        'https://api.groq.com/openai/v1/chat/completions',
        apiKey,
        model,
        compactMsgs,
        undefined,
        {},
        false,
      )
      if (out.ok) return { ok: true, status: 200, model, data: out.data }
    }

    lastStatus = out.status
    lastData = out.data
    if ([400, 404, 413, 429, 500, 502, 503, 504].includes(out.status)) continue
    return { ok: false, status: out.status, model, data: out.data }
  }

  return { ok: false, status: lastStatus, model: lastModel, data: lastData }
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS })
  }

  const providers = configuredProviders()
  if (req.method === 'GET') {
    return jsonRes({
      ok: true,
      configured: providers.length > 0,
      providers,
      primary: providers[0] ?? null,
      primaryModel: providers[0] === 'gemini'
        ? GEMINI_FAILOVER_MODELS[0]
        : providers[0] === 'groq'
          ? GROQ_FAILOVER_MODELS[0]
          : null,
      failoverModels: [
        ...(providers.includes('gemini') ? GEMINI_FAILOVER_MODELS : []),
        ...(providers.includes('groq') ? GROQ_FAILOVER_MODELS : []),
      ],
    })
  }

  if (req.method !== 'POST') {
    return jsonRes({ ok: false, error: 'Method not allowed' }, 405)
  }

  if (providers.length === 0) {
    return jsonRes(
      {
        ok: false,
        code: 'CLOUD_KEY_NOT_CONFIGURED',
        error: 'No cloud AI provider key configured on Supabase Edge yet.',
      },
      503,
    )
  }

  const body = await req.json().catch(() => ({})) as GatewayBody
  const messages = Array.isArray(body.messages) ? body.messages.slice(-24) : []
  if (messages.length === 0) {
    return jsonRes({ ok: false, error: 'messages array is required' }, 400)
  }

  const prefModel = typeof body.preferredModel === 'string' && body.preferredModel.trim() && body.preferredModel !== 'auto-cloud'
    ? body.preferredModel.trim()
    : undefined

  let inferredProvider = body.preferredProvider
  if (!inferredProvider && prefModel) {
    if (GEMINI_FAILOVER_MODELS.includes(prefModel)) inferredProvider = 'gemini'
    else if (GROQ_FAILOVER_MODELS.includes(prefModel)) inferredProvider = 'groq'
  }
  // If images are attached and Groq was pinned, prefer Gemini first since Groq models here are text-only
  if (body.hasImages && inferredProvider === 'groq' && providers.includes('gemini')) {
    inferredProvider = 'gemini'
  }

  const orderedProviders = inferredProvider && providers.includes(inferredProvider)
    ? [inferredProvider, ...providers.filter((p) => p !== inferredProvider)]
    : providers

  let lastError = 'All configured cloud AI providers failed.'

  for (const prov of orderedProviders) {
    try {
      if (prov === 'gemini') {
        const key = Deno.env.get('GEMINI_API_KEY')!.trim()
        const out = await callGeminiWithFailover(key, messages, body.tools, prefModel)
        if (out.ok) return jsonRes(out.data)
        lastError = `gemini (${out.status})`
      } else if (prov === 'groq') {
        const key = Deno.env.get('GROQ_API_KEY')!.trim()
        const out = await callGroqWithFailover(key, messages, body.tools, prefModel)
        if (out.ok) return jsonRes({ ...(out.data as Record<string, unknown>), provider: 'groq', model: out.model })
        lastError = `groq (${out.status})`
      } else if (prov === 'cerebras') {
        const key = Deno.env.get('CEREBRAS_API_KEY')!.trim()
        const out = await callOpenAiCompat('https://api.cerebras.ai/v1/chat/completions', key, 'llama-3.3-70b', messages, body.tools)
        if (out.ok) return jsonRes({ ...(out.data as Record<string, unknown>), provider: 'cerebras', model: 'llama-3.3-70b' })
        lastError = `cerebras (${out.status})`
      } else if (prov === 'github') {
        const key = Deno.env.get('GITHUB_MODELS_TOKEN')!.trim()
        const out = await callOpenAiCompat('https://models.github.ai/inference/chat/completions', key, 'openai/gpt-4o-mini', messages, body.tools)
        if (out.ok) return jsonRes({ ...(out.data as Record<string, unknown>), provider: 'github', model: 'openai/gpt-4o-mini' })
        lastError = `github (${out.status})`
      } else if (prov === 'openrouter') {
        const key = Deno.env.get('OPENROUTER_API_KEY')!.trim()
        const out = await callOpenAiCompat(
          'https://openrouter.ai/api/v1/chat/completions',
          key,
          'meta-llama/llama-3.3-70b-instruct:free',
          messages,
          body.tools,
          { 'HTTP-Referer': 'https://mohamedtarek100.github.io/al-helm-app/', 'X-Title': '4uLife Cloud AI' },
        )
        if (out.ok) return jsonRes({ ...(out.data as Record<string, unknown>), provider: 'openrouter', model: 'llama-3.3-70b-free' })
        lastError = `openrouter (${out.status})`
      }
    } catch (err) {
      lastError = `${prov}: ${err instanceof Error ? err.message : 'failed'}`
    }
  }

  return jsonRes({ ok: false, error: lastError }, 502)
})
