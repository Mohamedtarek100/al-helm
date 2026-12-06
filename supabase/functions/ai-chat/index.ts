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
  action?: 'chat' | 'web_search' | 'read_url' | 'run_python'
  query?: string
  deep?: boolean
  url?: string
  question?: string
  code?: string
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
  const deadline = Date.now() + 42_000

  for (const model of orderedModels) {
    if (Date.now() > deadline) break
    const isGemma = model.startsWith('gemma-')
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`
    const runGeminiFetch = async (useTools: boolean, compact = false) => {
      const activeContents = compact ? contents.slice(-6) : contents
      const payload: Record<string, unknown> = {
        ...(sys ? { system_instruction: { parts: [{ text: compact ? sys.slice(0, 1400) : sys }] } } : {}),
        contents: activeContents,
        ...(useTools && decls.length > 0 ? { tools: [{ function_declarations: decls }] } : {}),
      }
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(16_000),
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
      } catch {
        return {
          res: new Response(null, { status: 504 }),
          raw: { error: { message: `${model} timed out` } },
        }
      }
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
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        ...extraHeaders,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15_000),
    })
    const data = stripReasoningTags(await res.json().catch(() => ({})))
    return { ok: res.ok, status: res.status, data }
  } catch {
    return { ok: false, status: 504, data: { error: `${model} request timed out` } }
  }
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

/* ------------------------------------------------------------------ */
/* Web Search, URL Reader & Python Runner actions                       */
/* ------------------------------------------------------------------ */

interface SearchResult {
  title: string
  url: string
  snippet: string
  source: string
}

const UA = '4uLife-AI/2.2 (+https://mohamedtarek100.github.io/al-helm-app/)'
const LITE_TOOL_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.5-flash', 'gemini-3.6-flash']

function decodeEntities(s: string): string {
  return s
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
}

function stripHtml(s: string): string {
  return decodeEntities(
    s
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' '),
  ).replace(/\s+/g, ' ').trim()
}

async function fetchJson<T>(url: string, headers: Record<string, string> = {}): Promise<T | null> {
  try {
    const res = await fetch(url, { headers: { 'user-agent': UA, accept: 'application/json', ...headers }, signal: AbortSignal.timeout(7000) })
    if (!res.ok) return null
    return await res.json() as T
  } catch {
    return null
  }
}

async function searchWikipedia(query: string, lang: 'en' | 'ar'): Promise<SearchResult[]> {
  const json = await fetchJson<{ query?: { search?: Array<{ title: string; snippet: string }> } }>(
    `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&format=json&srlimit=4&utf8=1`,
  )
  return (json?.query?.search ?? []).map((r) => ({
    title: r.title,
    url: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(r.title.replace(/ /g, '_'))}`,
    snippet: stripHtml(r.snippet),
    source: `Wikipedia (${lang.toUpperCase()})`,
  }))
}

async function searchStackOverflow(query: string): Promise<SearchResult[]> {
  const json = await fetchJson<{ items?: Array<{ title: string; link: string; score: number; is_answered: boolean; answer_count: number; tags?: string[] }> }>(
    `https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=relevance&q=${encodeURIComponent(query)}&site=stackoverflow&pagesize=4`,
  )
  return (json?.items ?? []).map((r) => ({
    title: decodeEntities(r.title),
    url: r.link,
    snippet: `Score ${r.score} · ${r.answer_count} answers${r.is_answered ? ' · ✅ answered' : ''}${r.tags?.length ? ` · ${r.tags.slice(0, 4).join(', ')}` : ''}`,
    source: 'Stack Overflow',
  }))
}

async function searchGitHub(query: string): Promise<SearchResult[]> {
  const json = await fetchJson<{ items?: Array<{ full_name: string; html_url: string; description: string | null; stargazers_count: number; language: string | null }> }>(
    `https://api.github.com/search/repositories?q=${encodeURIComponent(query)}&per_page=3`,
    { accept: 'application/vnd.github+json' },
  )
  return (json?.items ?? []).map((r) => ({
    title: r.full_name,
    url: r.html_url,
    snippet: `⭐ ${r.stargazers_count.toLocaleString('en-US')}${r.language ? ` · ${r.language}` : ''}${r.description ? ` · ${r.description}` : ''}`,
    source: 'GitHub',
  }))
}

async function searchHackerNews(query: string): Promise<SearchResult[]> {
  const json = await fetchJson<{ hits?: Array<{ title: string; url: string | null; objectID: string; points: number; created_at: string }> }>(
    `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(query)}&tags=story&hitsPerPage=3`,
  )
  return (json?.hits ?? []).filter((h) => h.title).map((h) => ({
    title: h.title,
    url: h.url || `https://news.ycombinator.com/item?id=${h.objectID}`,
    snippet: `${h.points} points · ${h.created_at.slice(0, 10)}`,
    source: 'Hacker News',
  }))
}

async function searchDuckInstant(query: string): Promise<SearchResult[]> {
  const json = await fetchJson<{ AbstractText?: string; AbstractURL?: string; Heading?: string; RelatedTopics?: Array<{ Text?: string; FirstURL?: string }> }>(
    `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`,
  )
  const out: SearchResult[] = []
  if (json?.AbstractText && json.AbstractURL) {
    out.push({ title: json.Heading || query, url: json.AbstractURL, snippet: json.AbstractText.slice(0, 300), source: 'DuckDuckGo' })
  }
  for (const t of (json?.RelatedTopics ?? []).slice(0, 3)) {
    if (t.Text && t.FirstURL) out.push({ title: t.Text.slice(0, 80), url: t.FirstURL, snippet: t.Text.slice(0, 240), source: 'DuckDuckGo' })
  }
  return out
}

async function callGeminiParts(
  apiKey: string,
  models: string[],
  payload: Record<string, unknown>,
): Promise<{ ok: boolean; model?: string; parts: Array<Record<string, unknown>>; grounding?: Array<{ title: string; url: string }>; status?: number }> {
  let lastStatus = 500
  for (const model of models) {
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(45000),
      })
      const raw = await res.json().catch(() => ({})) as {
        candidates?: Array<{
          content?: { parts?: Array<Record<string, unknown>> }
          groundingMetadata?: { groundingChunks?: Array<{ web?: { uri?: string; title?: string } }> }
          urlContextMetadata?: { urlMetadata?: Array<{ retrievedUrl?: string; urlRetrievalStatus?: string }> }
        }>
      }
      if (!res.ok) {
        lastStatus = res.status
        if ([404, 429, 500, 502, 503, 504].includes(res.status)) continue
        return { ok: false, parts: [], status: res.status }
      }
      const cand = raw.candidates?.[0]
      const parts = (cand?.content?.parts ?? []).filter((p) => !p.thought)
      const grounding = (cand?.groundingMetadata?.groundingChunks ?? [])
        .map((g) => ({ title: g.web?.title ?? '', url: g.web?.uri ?? '' }))
        .filter((g) => g.url)
      return { ok: true, model, parts, grounding }
    } catch {
      lastStatus = 504
    }
  }
  return { ok: false, parts: [], status: lastStatus }
}

async function handleWebSearch(query: string, deep: boolean): Promise<Response> {
  const q = query.trim().slice(0, 300)
  if (!q) return jsonRes({ ok: false, error: 'query is required' }, 400)
  const isArabic = /[\u0600-\u06FF]/.test(q)
  const settled = await Promise.allSettled([
    searchWikipedia(q, isArabic ? 'ar' : 'en'),
    ...(isArabic ? [searchWikipedia(q, 'en')] : []),
    searchStackOverflow(q),
    searchGitHub(q),
    searchHackerNews(q),
    searchDuckInstant(q),
  ])
  const seen = new Set<string>()
  const results: SearchResult[] = []
  for (const s of settled) {
    if (s.status !== 'fulfilled') continue
    for (const r of s.value) {
      if (!r.url || seen.has(r.url)) continue
      seen.add(r.url)
      results.push(r)
    }
  }

  let summary = ''
  let summaryModel = ''
  const geminiKey = Deno.env.get('GEMINI_API_KEY')?.trim()
  if (deep && geminiKey && results.length > 0) {
    const topUrls = results.slice(0, 3).map((r) => r.url)
    const out = await callGeminiParts(geminiKey, LITE_TOOL_MODELS, {
      contents: [{
        role: 'user',
        parts: [{
          text: `Research question: ${q}\n\nRead these sources and write a concise, factual answer (max 8 bullet points) in ${isArabic ? 'Arabic' : 'English'}, citing source numbers like [1]:\n${topUrls.map((u, i) => `[${i + 1}] ${u}`).join('\n')}`,
        }],
      }],
      tools: [{ url_context: {} }],
    })
    if (out.ok) {
      summary = out.parts.map((p) => String(p.text ?? '')).join('\n').trim()
      summaryModel = out.model ?? ''
    }
  }

  return jsonRes({
    ok: true,
    query: q,
    count: results.length,
    results: results.slice(0, 14),
    ...(summary ? { summary, summaryModel } : {}),
    engines: ['Wikipedia', 'Stack Overflow', 'GitHub', 'Hacker News', 'DuckDuckGo'],
  })
}

async function handleReadUrl(rawUrl: string, question: string): Promise<Response> {
  let url: URL
  try {
    url = new URL(rawUrl.trim())
    if (!/^https?:$/.test(url.protocol)) throw new Error('bad protocol')
  } catch {
    return jsonRes({ ok: false, error: 'A valid http(s) URL is required.' }, 400)
  }
  const geminiKey = Deno.env.get('GEMINI_API_KEY')?.trim()
  const ask = question.trim() || 'Summarize the main content: key points, important facts, numbers and conclusions.'
  const replyLang = /[\u0600-\u06FF]/.test(question) ? 'Arabic' : 'English'
  const isYouTube = /(^|\.)youtube\.com$|(^|\.)youtu\.be$/.test(url.hostname)

  if (geminiKey) {
    if (isYouTube) {
      const yt = await callGeminiParts(geminiKey, ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.5-flash'], {
        contents: [{ role: 'user', parts: [{ file_data: { file_uri: url.href } }, { text: `${ask}\nRespond in ${replyLang}.` }] }],
      })
      if (yt.ok) {
        const text = yt.parts.map((p) => String(p.text ?? '')).join('\n').trim()
        if (text) return jsonRes({ ok: true, url: url.href, method: 'gemini-youtube', model: yt.model, content: text.slice(0, 16000), sources: [{ title: 'YouTube', url: url.href }] })
      }
    }
    const out = await callGeminiParts(geminiKey, LITE_TOOL_MODELS, {
      contents: [{ role: 'user', parts: [{ text: `${ask}\n\nURL: ${url.href}\nRespond in ${replyLang}. Be thorough but concise.` }] }],
      tools: [{ url_context: {} }],
    })
    if (out.ok) {
      const text = out.parts.map((p) => String(p.text ?? '')).join('\n').trim()
      if (text) {
        return jsonRes({
          ok: true,
          url: url.href,
          method: 'gemini-url-context',
          model: out.model,
          content: text.slice(0, 16000),
          sources: out.grounding?.length ? out.grounding : [{ title: url.hostname, url: url.href }],
        })
      }
    }
  }

  // Fallback: direct fetch + readable text extraction
  try {
    const res = await fetch(url.href, { headers: { 'user-agent': UA, accept: 'text/html,application/json,text/plain' }, signal: AbortSignal.timeout(10000) })
    const ctype = res.headers.get('content-type') ?? ''
    const body = await res.text()
    const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(body)
    const text = ctype.includes('html') ? stripHtml(body) : body
    return jsonRes({
      ok: res.ok,
      url: url.href,
      method: 'direct-fetch',
      title: titleMatch ? stripHtml(titleMatch[1]) : url.hostname,
      content: text.slice(0, 14000),
      sources: [{ title: titleMatch ? stripHtml(titleMatch[1]) : url.hostname, url: url.href }],
    }, res.ok ? 200 : 502)
  } catch (err) {
    return jsonRes({ ok: false, error: `Could not read URL: ${err instanceof Error ? err.message : 'fetch failed'}` }, 502)
  }
}

async function handleRunPython(code: string): Promise<Response> {
  const src = code.trim().slice(0, 12000)
  if (!src) return jsonRes({ ok: false, error: 'code is required' }, 400)
  const geminiKey = Deno.env.get('GEMINI_API_KEY')?.trim()
  if (!geminiKey) return jsonRes({ ok: false, error: 'Python runtime not configured.' }, 503)
  const out = await callGeminiParts(geminiKey, ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.5-flash'], {
    contents: [{
      role: 'user',
      parts: [{ text: `Execute the following Python code EXACTLY as written using the code execution tool. Do not modify, fix, or extend it. After running, reply with one short line only.\n\n\`\`\`python\n${src}\n\`\`\`` }],
    }],
    tools: [{ code_execution: {} }],
  })
  if (!out.ok) return jsonRes({ ok: false, error: `Python runtime unavailable (${out.status ?? 500})` }, 502)
  const executed: string[] = []
  const outputs: string[] = []
  let outcome = 'OUTCOME_OK'
  for (const p of out.parts) {
    const ec = p.executableCode as { code?: string } | undefined
    const cr = p.codeExecutionResult as { output?: string; outcome?: string } | undefined
    if (ec?.code) executed.push(ec.code)
    if (cr) {
      if (cr.output) outputs.push(cr.output)
      if (cr.outcome && cr.outcome !== 'OUTCOME_OK') outcome = cr.outcome
    }
  }
  return jsonRes({
    ok: outcome === 'OUTCOME_OK',
    language: 'python',
    model: out.model,
    outcome,
    executedCode: executed.join('\n\n') || src,
    stdout: outputs.join('\n').slice(0, 20000),
  })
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
      capabilities: ['chat', 'tools', 'vision', 'web_search', 'read_url', 'run_python'],
    })
  }

  if (req.method !== 'POST') {
    return jsonRes({ ok: false, error: 'Method not allowed' }, 405)
  }

  const body = await req.json().catch(() => ({})) as GatewayBody

  if (body.action === 'web_search') return handleWebSearch(String(body.query ?? ''), Boolean(body.deep))
  if (body.action === 'read_url') return handleReadUrl(String(body.url ?? ''), String(body.question ?? ''))
  if (body.action === 'run_python') return handleRunPython(String(body.code ?? ''))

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
