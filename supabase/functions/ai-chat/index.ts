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
  action?:
    | 'chat'
    | 'web_search'
    | 'read_url'
    | 'run_python'
    | 'generate_image'
    | 'edit_image'
    | 'deep_research_step'
    | 'extract_memories'
  query?: string
  deep?: boolean
  url?: string
  question?: string
  code?: string
  prompt?: string
  style?: string
  aspectRatio?: string
  seed?: number
  imageDataUrl?: string
  instruction?: string
  stage?: 'plan' | 'search_ground' | 'gap_check' | 'synthesize'
  topic?: string
  language?: string
  context?: string
  conversationContext?: string
  depth?: 'fast' | 'deep' | 'ultra'
  transcript?: string
  existingMemories?: string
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
  const deadline = Date.now() + 50_000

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
          signal: AbortSignal.timeout(22_000),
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

const UA = '4uLife-AI/2.5 (+https://mohamedtarek100.github.io/al-helm-app/)'
const LITE_TOOL_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.5-flash', 'gemini-3.6-flash', 'gemini-4-hydrogen']
const RESEARCH_MODELS = ['gemini-4-hydrogen', 'gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']
const NANO_BANANA_IMAGE_MODELS = ['gemini-nano-banana-2.1', 'gemini-3.1-flash-lite-image', 'gemini-3-pro-image']

function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000
  let binary = ''
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length))
    binary += String.fromCharCode(...slice)
  }
  return btoa(binary)
}

function resolveAspectDimensions(aspectRatio?: string): { width: number; height: number; ratio: string } {
  switch (aspectRatio) {
    case '16:9':
      return { width: 1024, height: 576, ratio: '16:9' }
    case '9:16':
      return { width: 576, height: 1024, ratio: '9:16' }
    case '4:3':
      return { width: 1024, height: 768, ratio: '4:3' }
    case '3:4':
      return { width: 768, height: 1024, ratio: '3:4' }
    default:
      return { width: 896, height: 896, ratio: '1:1' }
  }
}

async function searchArxiv(query: string): Promise<SearchResult[]> {
  try {
    const res = await fetch(
      `https://export.arxiv.org/api/query?search_query=all:${encodeURIComponent(query)}&start=0&max_results=3`,
      { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(7000) },
    )
    if (!res.ok) return []
    const xml = await res.text()
    const entries = xml.split('<entry>').slice(1, 4)
    const out: SearchResult[] = []
    for (const entry of entries) {
      const idM = /<id>([^<]+)<\/id>/i.exec(entry)
      const titleM = /<title>([\s\S]*?)<\/title>/i.exec(entry)
      const sumM = /<summary>([\s\S]*?)<\/summary>/i.exec(entry)
      if (idM && titleM) {
        out.push({
          title: stripHtml(titleM[1]),
          url: idM[1].trim(),
          snippet: sumM ? stripHtml(sumM[1]).slice(0, 260) : 'arXiv research paper',
          source: 'arXiv',
        })
      }
    }
    return out
  } catch {
    return []
  }
}

async function searchGeminiGoogleGrounding(
  apiKey: string,
  query: string,
  isArabic: boolean,
): Promise<{ results: SearchResult[]; summary: string; model: string }> {
  const out = await callGeminiParts(apiKey, LITE_TOOL_MODELS, {
    contents: [{
      role: 'user',
      parts: [{
        text: `Use Google Search to gather up-to-date, verifiable facts, dates, and concrete figures about: "${query}".\nWrite a dense factual brief (6-10 concise bullet points) in ${isArabic ? 'Arabic' : 'English'} with exact facts and statistics.`,
      }],
    }],
    tools: [{ google_search: {} }],
  })
  if (!out.ok) return { results: [], summary: '', model: '' }
  const summary = out.parts.map((p) => String(p.text ?? '')).join('\n').trim()
  const results: SearchResult[] = (out.grounding ?? []).map((g) => ({
    title: g.title || g.url,
    url: g.url,
    snippet: summary.slice(0, 200),
    source: 'Google Search',
  }))
  return { results, summary, model: out.model ?? '' }
}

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

function detectQueryDomains(query: string): { isTech: boolean; isAcademic: boolean } {
  const q = query.toLowerCase()
  const isTech = /\b(code|coding|programming|software|react|typescript|javascript|python|java|c\+\+|rust|golang|sql|api|sdk|github|docker|kubernetes|linux|android|ios|capacitor|supabase|firebase|vite|next\.?js|node\.?js|database|algorithm|framework|library|bug|error|deploy|cloud|llm|ai model|machine learning|neural|deep learning|devops|security|encryption|oauth|graphql|rest)\b|(برمج|كود|تطبيق|بايثون|جافا|رياكت|تايب سكريبت|أندرويد|سيرفر|خوارزم|قاعدة بيانات|واجهة برمج|ذكاء اصطناعي|شبكات عصبية)/i.test(q)
  const isAcademic = /\b(paper|study|research|journal|arxiv|clinical|trial|meta-analysis|theorem|physics|biology|chemistry|medicine|neuroscience|quantum|economics|statistics|benchmark|dataset|survey|citation|phd|thesis)\b|(دراسة علمية|بحث علمي|ورقة بحثية|إحصائيات|فيزياء|كيمياء|طب|اقتصاد|نظرية|تجربة سريرية)/i.test(q)
  return { isTech, isAcademic }
}

async function handleWebSearch(query: string, deep: boolean): Promise<Response> {
  const q = query.trim().slice(0, 320)
  if (!q) return jsonRes({ ok: false, error: 'query is required' }, 400)
  const isArabic = /[\u0600-\u06FF]/.test(q)
  const geminiKey = Deno.env.get('GEMINI_API_KEY')?.trim()
  const { isTech, isAcademic } = detectQueryDomains(q)

  const groundingPromise = geminiKey
    ? searchGeminiGoogleGrounding(geminiKey, q, isArabic)
    : Promise.resolve({ results: [] as SearchResult[], summary: '', model: '' })

  // Route search engines intelligently by domain so non-tech Arabic/business queries
  // are NEVER polluted with random Stack Overflow or GitHub repos!
  const tasks: Array<Promise<SearchResult[]>> = [
    searchWikipedia(q, isArabic ? 'ar' : 'en'),
    ...(isArabic ? [searchWikipedia(q, 'en')] : []),
    searchDuckInstant(q),
  ]
  const usedEngines: string[] = ['Wikipedia', 'DuckDuckGo']
  if (isTech) {
    tasks.push(searchStackOverflow(q), searchGitHub(q), searchHackerNews(q))
    usedEngines.push('Stack Overflow', 'GitHub', 'Hacker News')
  }
  if (isAcademic) {
    tasks.push(searchArxiv(q))
    usedEngines.push('arXiv')
  }

  const settled = await Promise.allSettled(tasks)
  const grounding = await groundingPromise

  const seen = new Set<string>()
  const results: SearchResult[] = []
  for (const r of grounding.results) {
    if (!r.url || seen.has(r.url)) continue
    seen.add(r.url)
    let cleanDomain = 'Google Search'
    try { cleanDomain = new URL(r.url).hostname.replace(/^www\./, '') } catch { /* ignore */ }
    results.push({
      title: r.title && r.title !== r.url ? r.title : cleanDomain,
      url: r.url,
      snippet: '',
      source: cleanDomain,
    })
  }
  for (const s of settled) {
    if (s.status !== 'fulfilled') continue
    for (const r of s.value) {
      if (!r.url || seen.has(r.url)) continue
      seen.add(r.url)
      results.push(r)
    }
  }

  let summary = grounding.summary
  let summaryModel = grounding.model
  if (deep && geminiKey && results.length > 0 && !summary) {
    const topUrls = results.slice(0, 4).map((r) => r.url)
    const out = await callGeminiParts(geminiKey, LITE_TOOL_MODELS, {
      contents: [{
        role: 'user',
        parts: [{
          text: `Research question: ${q}\n\nRead these sources and write a dense, factual synthesis (max 10 bullet points with numbers/dates) in ${isArabic ? 'Arabic' : 'English'}, citing source numbers like [1]:\n${topUrls.map((u, i) => `[${i + 1}] ${u}`).join('\n')}`,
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
    results: results.slice(0, 18),
    ...(summary ? { summary, summaryModel } : {}),
    engines: [
      ...(grounding.results.length > 0 ? ['Google Search'] : []),
      ...usedEngines,
    ],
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

/* ------------------------------------------------------------------ */
/* Native + Multi-Engine AI Image Generation & Multimodal Image Edit   */
/* ------------------------------------------------------------------ */

async function tryGeminiNanoBananaImage(
  apiKey: string,
  inputBlocks: Array<Record<string, unknown>>,
  aspectRatio: string,
): Promise<{ ok: boolean; imageDataUrl?: string; model?: string; text?: string }> {
  for (const model of NANO_BANANA_IMAGE_MODELS) {
    try {
      const res = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-goog-api-key': apiKey,
          'Api-Revision': '2026-05-20',
        },
        body: JSON.stringify({
          model,
          input: inputBlocks,
          response_format: {
            type: 'image',
            aspect_ratio: aspectRatio,
          },
        }),
        signal: AbortSignal.timeout(30_000),
      })
      if (!res.ok) continue
      const json = await res.json().catch(() => ({})) as {
        steps?: Array<{ content?: Array<{ type?: string; data?: string; mime_type?: string; text?: string }> }>
        output_image?: { data?: string; mime_type?: string }
      }
      if (json.output_image?.data) {
        const mime = json.output_image.mime_type || 'image/png'
        return { ok: true, imageDataUrl: `data:${mime};base64,${json.output_image.data}`, model }
      }
      let imgData = ''
      let imgMime = 'image/png'
      const texts: string[] = []
      for (const step of json.steps ?? []) {
        for (const item of step.content ?? []) {
          if (item.type === 'image' && item.data) {
            imgData = item.data
            imgMime = item.mime_type || 'image/png'
          } else if (item.type === 'text' && item.text) {
            texts.push(item.text)
          }
        }
      }
      if (imgData) {
        return { ok: true, imageDataUrl: `data:${imgMime};base64,${imgData}`, model, text: texts.join('\n').trim() }
      }
    } catch {
      /* fall through to next model */
    }
  }
  return { ok: false }
}

async function fetchPollinationsFluxImage(
  englishPrompt: string,
  width: number,
  height: number,
  seed: number,
): Promise<{ ok: boolean; imageDataUrl?: string; model?: string; error?: string }> {
  const cleaned = englishPrompt.replace(/\s+/g, ' ').trim().slice(0, 720)
  const models = ['flux', 'turbo']
  for (const model of models) {
    try {
      const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(cleaned)}?width=${width}&height=${height}&model=${model}&nologo=true&enhance=true&seed=${seed}`
      const res = await fetch(url, {
        headers: { 'user-agent': 'Mozilla/5.0 (compatible; 4uLife-AI/2.4)' },
        signal: AbortSignal.timeout(38_000),
      })
      const ctype = (res.headers.get('content-type') || '').toLowerCase()
      if (!res.ok || !ctype.startsWith('image/')) continue
      const buf = new Uint8Array(await res.arrayBuffer())
      if (buf.byteLength < 3500) continue
      const mime = ctype.split(';')[0] || 'image/jpeg'
      return {
        ok: true,
        imageDataUrl: `data:${mime};base64,${bytesToBase64(buf)}`,
        model: `pollinations-${model}`,
      }
    } catch {
      /* try next image engine */
    }
  }
  return { ok: false, error: 'Image generation engine is temporarily busy. Please try again in a moment.' }
}

async function handleGenerateImage(
  rawPrompt: string,
  style: string,
  aspectRatio: string,
  seedInput?: number,
): Promise<Response> {
  const prompt = rawPrompt.trim().slice(0, 900)
  if (!prompt) return jsonRes({ ok: false, error: 'prompt is required' }, 400)
  const dims = resolveAspectDimensions(aspectRatio)
  const seed = Number.isFinite(seedInput) && Number(seedInput) > 0
    ? Math.floor(Number(seedInput))
    : Math.floor(Math.random() * 9_000_000) + 1000
  const geminiKey = Deno.env.get('GEMINI_API_KEY')?.trim()
  const styleHint = style && style !== 'auto' ? `Visual style: ${style}.` : ''

  // Step 1: Craft a vivid English art-direction prompt when Arabic or concise prompt is given
  let revisedPrompt = styleHint ? `${prompt}. ${styleHint}` : prompt
  if (geminiKey) {
    const enhanceOut = await callGeminiParts(geminiKey, LITE_TOOL_MODELS, {
      contents: [{
        role: 'user',
        parts: [{
          text: [
            'Rewrite the following image request into ONE crisp, vivid, studio-grade English image generation prompt (max 90 words).',
            'Preserve exact subject, mood, composition, lighting, color palette, and any quoted text/logo letters. Do NOT add preamble, quotes, or markdown — return ONLY the final English prompt.',
            styleHint,
            `User request: ${prompt}`,
          ].filter(Boolean).join('\n'),
        }],
      }],
    })
    if (enhanceOut.ok) {
      const candidate = enhanceOut.parts.map((p) => String(p.text ?? '')).join(' ').replace(/\s+/g, ' ').trim()
      if (candidate.length >= 12) revisedPrompt = candidate.slice(0, 680)
    }
  }

  // Step 2: Try native Gemini Nano Banana 2.1 / 3.1 Flash Image if enabled on the key
  if (geminiKey) {
    const nano = await tryGeminiNanoBananaImage(
      geminiKey,
      [{ type: 'text', text: revisedPrompt }],
      dims.ratio,
    )
    if (nano.ok && nano.imageDataUrl) {
      return jsonRes({
        ok: true,
        imageDataUrl: nano.imageDataUrl,
        revisedPrompt,
        model: nano.model,
        width: dims.width,
        height: dims.height,
        strategy: 'gemini-nano-banana',
      })
    }
  }

  // Step 3: Free zero-quota Pollinations Flux high-res image generation
  const flux = await fetchPollinationsFluxImage(revisedPrompt, dims.width, dims.height, seed)
  if (!flux.ok || !flux.imageDataUrl) {
    return jsonRes({ ok: false, error: flux.error || 'Image generation failed' }, 502)
  }
  return jsonRes({
    ok: true,
    imageDataUrl: flux.imageDataUrl,
    revisedPrompt,
    model: flux.model,
    width: dims.width,
    height: dims.height,
    strategy: 'pollinations-flux',
  })
}

async function handleEditImage(
  imageDataUrl: string,
  instruction: string,
  aspectRatio: string,
  seedInput?: number,
): Promise<Response> {
  const editAsk = instruction.trim().slice(0, 700)
  if (!editAsk) return jsonRes({ ok: false, error: 'instruction is required' }, 400)
  const match = /^data:([^;]+);base64,(.+)$/.exec(imageDataUrl.trim())
  if (!match) return jsonRes({ ok: false, error: 'Valid base64 imageDataUrl is required' }, 400)
  const [, mimeType, base64Data] = match
  const dims = resolveAspectDimensions(aspectRatio)
  const seed = Number.isFinite(seedInput) && Number(seedInput) > 0
    ? Math.floor(Number(seedInput))
    : Math.floor(Math.random() * 9_000_000) + 1000
  const geminiKey = Deno.env.get('GEMINI_API_KEY')?.trim()

  // Step 1: Try native Gemini Nano Banana multimodal image-to-image editing first
  if (geminiKey) {
    const nano = await tryGeminiNanoBananaImage(
      geminiKey,
      [
        { type: 'text', text: editAsk },
        { type: 'image', mime_type: mimeType, data: base64Data },
      ],
      dims.ratio,
    )
    if (nano.ok && nano.imageDataUrl) {
      return jsonRes({
        ok: true,
        imageDataUrl: nano.imageDataUrl,
        revisedPrompt: editAsk,
        model: nano.model,
        width: dims.width,
        height: dims.height,
        strategy: 'gemini-nano-banana-edit',
      })
    }
  }

  // Step 2: Gemini Vision ultra-faithful visual reconstruction + requested edit -> Flux render
  let revisedPrompt = `${editAsk}, photorealistic studio quality, crisp details`
  let visionAnalysis = ''
  if (geminiKey) {
    const visionOut = await callGeminiParts(geminiKey, RESEARCH_MODELS, {
      contents: [{
        role: 'user',
        parts: [
          { inline_data: { mime_type: mimeType, data: base64Data } },
          {
            text: [
              'You are an expert image-editing art director.',
              'Inspect the attached reference image carefully (exact subject identity, pose, facial/object details, clothing, framing, camera angle, colors, lighting, text, and composition).',
              `Now apply the user's exact edit request: "${editAsk}"`,
              'Write ONE cohesive, ultra-detailed English image generation prompt (max 110 words) that faithfully preserves everything from the original image EXCEPT what the user asked to modify, while applying the requested edit cleanly and realistically.',
              'Return ONLY the final English prompt (no markdown, no explanation).',
            ].join('\n'),
          },
        ],
      }],
    })
    if (visionOut.ok) {
      const candidate = visionOut.parts.map((p) => String(p.text ?? '')).join(' ').replace(/\s+/g, ' ').trim()
      if (candidate.length >= 16) {
        revisedPrompt = candidate.slice(0, 700)
        visionAnalysis = candidate.slice(0, 260)
      }
    }
  }

  const flux = await fetchPollinationsFluxImage(revisedPrompt, dims.width, dims.height, seed)
  if (!flux.ok || !flux.imageDataUrl) {
    return jsonRes({ ok: false, error: flux.error || 'AI image edit failed' }, 502)
  }
  return jsonRes({
    ok: true,
    imageDataUrl: flux.imageDataUrl,
    revisedPrompt,
    visionAnalysis,
    model: flux.model,
    width: dims.width,
    height: dims.height,
    strategy: 'vision-reconstruct-flux',
  })
}

/* ------------------------------------------------------------------ */
/* Multi-Minute Deep Research Orchestration Endpoints                   */
/* ------------------------------------------------------------------ */

async function handleDeepResearchStep(body: GatewayBody): Promise<Response> {
  const stage = body.stage || 'plan'
  const topic = String(body.topic ?? body.query ?? '').trim().slice(0, 600)
  const lang = body.language === 'en' ? 'English' : 'Arabic'
  const depth = body.depth || 'deep'
  const context = String(body.context ?? '').slice(0, 28_000)
  const conversationContext = String(body.conversationContext ?? '').trim().slice(0, 6000)
  if (!topic) return jsonRes({ ok: false, error: 'topic is required' }, 400)

  const geminiKey = Deno.env.get('GEMINI_API_KEY')?.trim()
  const groqKey = Deno.env.get('GROQ_API_KEY')?.trim()

  if (stage === 'search_ground') {
    return handleWebSearch(topic, true)
  }

  const convBlock = conversationContext
    ? [
        'RECENT CHAT CONVERSATION & USER CONTEXT (CRITICAL — READ CAREFULLY):',
        conversationContext,
        'IMPORTANT: If the user’s request uses pronouns or follow-up references like "this", "that topic", "my project", "الموضوع ده", "اللي اتكلمنا فيه", "مشروعي", "شركتي", resolve them accurately from the conversation above!',
        '',
      ].join('\n')
    : ''

  let prompt = ''
  if (stage === 'plan') {
    const targetQueries = depth === 'ultra' ? 6 : depth === 'deep' ? 4 : 3
    prompt = [
      'You are the Deep Research Planner inside a flagship ChatGPT / Gemini Deep Research engine.',
      convBlock,
      `User's Deep Research Request: "${topic}"`,
      `Target Report Language: ${lang}. Depth: ${depth.toUpperCase()}.`,
      `1. First, resolve the EXACT concrete research topic by combining the user's message with the recent conversation context above (so "الموضوع ده" becomes the actual full topic they were discussing!).`,
      `2. Design EXACTLY ${targetQueries} sharp, focused Google-style search queries (use clean natural keywords — NO unnecessary quotes or junk operators; mix English + Arabic queries only when useful for authoritative sources).`,
      'Return STRICTLY valid JSON (no markdown fences, no extra text):',
      '{',
      '  "resolvedTopic": "Clear, standalone concrete title of what we are researching in the target language",',
      '  "objective": "1 crisp sentence explaining what this report will answer specifically for the user",',
      '  "subQuestions": ["Focused sub-question 1", "Focused sub-question 2", "Focused sub-question 3"],',
      '  "queries": ["clean search query 1", "clean search query 2", "..."],',
      '  "sections": ["Section 1", "Section 2", "Section 3", "Section 4"]',
      '}',
    ].join('\n')
  } else if (stage === 'gap_check') {
    prompt = [
      'You are a Senior Research Fact-Checker & Gap Analyst.',
      convBlock,
      `Resolved Research Topic: "${topic}"`,
      `Target Language: ${lang}.`,
      'Review the gathered evidence below against the user’s conversation & research objective. Identify missing facts, dates, pricing/metrics, or unanswered user sub-questions, and produce 2-3 surgical follow-up Google search queries.',
      'Return STRICTLY valid JSON (no markdown fences):',
      '{',
      '  "coverageScore": 78,',
      '  "gaps": ["Missing angle or number"],',
      '  "contradictions": ["Any conflict between sources, or empty array"],',
      '  "followUpQueries": ["surgical verification query 1", "surgical verification query 2"]',
      '}',
      '',
      'GATHERED EVIDENCE SO FAR:',
      context,
    ].join('\n')
  } else {
    // stage === 'synthesize' — authentic ChatGPT / Gemini Deep Research editorial caliber
    prompt = [
      'You are writing a flagship, publication-grade Deep Research report (identical in clarity, polish, and editorial discipline to ChatGPT Deep Research and Gemini Deep Research).',
      convBlock,
      `Resolved Research Topic: "${topic}"`,
      `Write the ENTIRE report in natural, fluent, authoritative ${lang} (keep industry/technical terms in English where standard).`,
      '',
      'EDITORIAL EXCELLENCE RULES:',
      '1. Open with a crisp `# Title` reflecting the exact researched subject, followed immediately by a sharp 3–4 sentence **Executive Summary** tailored directly to what the user was discussing in chat (zero generic filler like "في هذا التقرير سنتناول...").',
      '2. Structure into logical, scannable `##` sections that directly answer every sub-question from the user’s conversation. Use concise paragraphs, bold key figures/takeaways, and at least ONE clean Markdown table whenever comparing options, tools, timelines, costs, or specs.',
      '3. Cite ONLY verified URLs from the SOURCES CATALOGUE below using clean inline Markdown links `[Domain or Source Name](https://...)` seamlessly inside sentences — NEVER invent fake URLs, NEVER dump raw ugly URLs, and NEVER append a robotic telemetry/session-stats footer.',
      '4. Only include a fenced ```chart JSON block (`{"type":"bar","title":"...","unit":"%","data":[{"label":"A","value":42}]}`) if the verified evidence contains 3+ real comparable numeric metrics.',
      '5. If sources disagree or data is uncertain/evolving, note it calmly in a short bulleted "ملاحظات وحدود البيانات / Caveats" section.',
      '6. Conclude with a crisp, directly actionable **"الخطوات العملية المقترحة / Recommended Next Steps"** tailored to the user’s specific goal from the chat.',
      '',
      'VERIFIED MULTI-WAVE RESEARCH EVIDENCE & SOURCES:',
      context,
    ].join('\n')
  }

  if (geminiKey) {
    const models = stage === 'synthesize' ? RESEARCH_MODELS : LITE_TOOL_MODELS
    const out = await callGeminiParts(geminiKey, models, {
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
    })
    if (out.ok) {
      const text = out.parts.map((p) => String(p.text ?? '')).join('\n').trim()
      if (text) return jsonRes({ ok: true, stage, model: out.model, provider: 'gemini', text })
    }
  }

  if (groqKey) {
    const out = await callGroqWithFailover(
      groqKey,
      [{ role: 'user', content: prompt.slice(0, 14_000) }],
      undefined,
    )
    if (out.ok) {
      const rec = out.data as { choices?: Array<{ message?: { content?: string } }> }
      const text = String(rec.choices?.[0]?.message?.content ?? '').trim()
      if (text) return jsonRes({ ok: true, stage, model: out.model, provider: 'groq', text })
    }
  }

  return jsonRes({ ok: false, error: 'Research synthesis engine unavailable' }, 502)
}

async function handleExtractMemories(body: GatewayBody): Promise<Response> {
  const transcript = String(body.transcript ?? '').trim().slice(0, 5000)
  const existing = String(body.existingMemories ?? '').trim().slice(0, 2500)
  if (!transcript) return jsonRes({ ok: true, items: [] })

  const geminiKey = Deno.env.get('GEMINI_API_KEY')?.trim()
  const groqKey = Deno.env.get('GROQ_API_KEY')?.trim()

  const prompt = [
    'You are a silent personal-memory extractor for a user’s private AI assistant (like ChatGPT Memory).',
    'Inspect the recent user messages below and extract ONLY durable, genuinely useful facts about the user:',
    '- Identity/role/company/projects ("works on 4uLife app", "runs a tech company")',
    '- Communication & UX preferences ("prefers Egyptian Arabic", "likes concise direct replies", "wants ChatGPT-style mobile UI")',
    '- Ongoing goals, habits, workflows, or recurring needs ("uses Gmail, Outlook, WhatsApp, Facebook daily")',
    'DO NOT extract one-off temporary requests, greetings, or anything already covered in EXISTING MEMORIES.',
    'Return STRICTLY valid JSON (max 3 concise items; return {"items":[]} if nothing durable is new):',
    '{"items":[{"title":"Short 3-6 word label","content":"Concise fact in the user’s language","category":"preference|goal|project|style|personal|need"}]}',
    '',
    existing ? `EXISTING MEMORIES (do not duplicate):\n${existing}\n` : '',
    `RECENT USER MESSAGES:\n${transcript}`,
  ].join('\n')

  let rawText = ''
  if (geminiKey) {
    const out = await callGeminiParts(geminiKey, LITE_TOOL_MODELS, {
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
    })
    if (out.ok) rawText = out.parts.map((p) => String(p.text ?? '')).join('\n').trim()
  } else if (groqKey) {
    const out = await callGroqWithFailover(groqKey, [{ role: 'user', content: prompt }], undefined)
    if (out.ok) {
      const rec = out.data as { choices?: Array<{ message?: { content?: string } }> }
      rawText = String(rec.choices?.[0]?.message?.content ?? '').trim()
    }
  }

  try {
    const cleaned = rawText.replace(/^```(?:json)?\s*|\s*```$/gi, '').trim()
    const start = cleaned.indexOf('{')
    const end = cleaned.lastIndexOf('}')
    if (start >= 0 && end > start) {
      const parsed = JSON.parse(cleaned.slice(start, end + 1)) as { items?: Array<{ title?: string; content?: string; category?: string }> }
      const items = Array.isArray(parsed.items)
        ? parsed.items
            .filter((x) => typeof x?.content === 'string' && x.content.trim().length >= 6)
            .slice(0, 3)
            .map((x) => ({
              title: String(x.title || x.content).trim().slice(0, 60),
              content: String(x.content).trim().slice(0, 260),
              category: ['preference', 'goal', 'project', 'style', 'personal', 'need'].includes(String(x.category))
                ? String(x.category)
                : 'personal',
            }))
        : []
      return jsonRes({ ok: true, items })
    }
  } catch { /* ignore malformed JSON */ }
  return jsonRes({ ok: true, items: [] })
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
      capabilities: [
        'chat',
        'tools',
        'vision',
        'web_search',
        'read_url',
        'run_python',
        'generate_image',
        'edit_image',
        'deep_research',
        'extract_memories',
      ],
    })
  }

  if (req.method !== 'POST') {
    return jsonRes({ ok: false, error: 'Method not allowed' }, 405)
  }

  const body = await req.json().catch(() => ({})) as GatewayBody

  if (body.action === 'web_search') return handleWebSearch(String(body.query ?? ''), Boolean(body.deep))
  if (body.action === 'read_url') return handleReadUrl(String(body.url ?? ''), String(body.question ?? ''))
  if (body.action === 'run_python') return handleRunPython(String(body.code ?? ''))
  if (body.action === 'generate_image') {
    return handleGenerateImage(
      String(body.prompt ?? ''),
      String(body.style ?? 'auto'),
      String(body.aspectRatio ?? '1:1'),
      body.seed,
    )
  }
  if (body.action === 'edit_image') {
    return handleEditImage(
      String(body.imageDataUrl ?? ''),
      String(body.instruction ?? ''),
      String(body.aspectRatio ?? '1:1'),
      body.seed,
    )
  }
  if (body.action === 'deep_research_step') {
    return handleDeepResearchStep(body)
  }
  if (body.action === 'extract_memories') {
    return handleExtractMemories(body)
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
