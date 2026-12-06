/**
 * 4uLife Cloud AI Edge Gateway (`supabase/functions/ai-chat`).
 *
 * Gives ALL 4uLife mobile (Android APK) and desktop users instant, zero-cooldown,
 * zero-popup, multimodal AI when the app owner configures ONE free-tier secret
 * (zero credit card needed!) via `supabase secrets set`:
 *   - GROQ_API_KEY        (Groq Free: 14,400 req/day, Llama 3.3 70B & Llama 4 Vision)
 *   - CEREBRAS_API_KEY    (Cerebras Free: 14,400 req/day, Llama 3.3 70B @ 2,000 tok/s)
 *   - GEMINI_API_KEY      (Google AI Studio Free: 1,500 req/day, Gemini 2.5 Flash + Vision)
 *   - GITHUB_MODELS_TOKEN (GitHub Models Free: GPT-4o / GPT-4o-mini)
 *   - OPENROUTER_API_KEY  (OpenRouter Free `:free` models)
 *
 * Automatically fails over across every configured provider if one hits a rate limit.
 */

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Content-Type': 'application/json; charset=utf-8',
}

interface IncomingMessage {
  role: 'system' | 'user' | 'assistant' | 'tool'
  content: unknown
  tool_call_id?: string
  tool_calls?: unknown[]
}

interface GatewayBody {
  messages?: IncomingMessage[]
  tools?: unknown[]
  hasImages?: boolean
}

function jsonRes(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: CORS_HEADERS })
}

function configuredProviders(): string[] {
  const list: string[] = []
  if (Deno.env.get('GROQ_API_KEY')?.trim()) list.push('groq')
  if (Deno.env.get('CEREBRAS_API_KEY')?.trim()) list.push('cerebras')
  if (Deno.env.get('GEMINI_API_KEY')?.trim()) list.push('gemini')
  if (Deno.env.get('GITHUB_MODELS_TOKEN')?.trim()) list.push('github')
  if (Deno.env.get('OPENROUTER_API_KEY')?.trim()) list.push('openrouter')
  return list
}

async function callOpenAiCompat(
  url: string,
  apiKey: string,
  model: string,
  messages: IncomingMessage[],
  tools?: unknown[],
  extraHeaders: Record<string, string> = {},
): Promise<{ ok: boolean; status: number; data: unknown }> {
  const payload: Record<string, unknown> = { model, messages }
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
  const data = await res.json().catch(() => ({}))
  return { ok: res.ok, status: res.status, data }
}

async function callGeminiCompat(
  apiKey: string,
  messages: IncomingMessage[],
): Promise<{ ok: boolean; status: number; data: unknown }> {
  const sys = messages.filter((m) => m.role === 'system').map((m) => String(m.content ?? '')).join('\n')
  const contents = messages
    .filter((m) => m.role === 'user' || m.role === 'assistant')
    .map((m) => {
      const role = m.role === 'assistant' ? 'model' : 'user'
      if (Array.isArray(m.content)) {
        const parts: Array<Record<string, unknown>> = []
        for (const item of m.content as Array<{ type?: string; text?: string; image_url?: { url?: string } }>) {
          if (item.type === 'text' && item.text) parts.push({ text: item.text })
          else if (item.type === 'image_url' && item.image_url?.url) {
            const match = /^data:([^;]+);base64,(.+)$/.exec(item.image_url.url)
            if (match) parts.push({ inline_data: { mime_type: match[1], data: match[2] } })
          }
        }
        return { role, parts: parts.length ? parts : [{ text: '' }] }
      }
      return { role, parts: [{ text: String(m.content ?? '') }] }
    })

  const url = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent'
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify({
      ...(sys ? { system_instruction: { parts: [{ text: sys }] } } : {}),
      contents,
    }),
  })
  const raw = await res.json().catch(() => ({})) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>
    error?: { message?: string }
  }
  if (!res.ok) return { ok: false, status: res.status, data: raw }
  const text = (raw.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('\n').trim()
  return {
    ok: true,
    status: 200,
    data: {
      provider: 'gemini',
      model: 'gemini-2.5-flash',
      choices: [{ message: { role: 'assistant', content: text } }],
    },
  }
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
  const messages = Array.isArray(body.messages) ? body.messages.slice(-20) : []
  if (messages.length === 0) {
    return jsonRes({ ok: false, error: 'messages array is required' }, 400)
  }

  const hasImages = Boolean(body.hasImages)
  const ordered = hasImages
    ? [...providers.filter((p) => p === 'gemini' || p === 'groq' || p === 'github' || p === 'openrouter'), ...providers.filter((p) => p === 'cerebras')]
    : providers

  let lastError = 'All configured cloud AI providers failed.'
  for (const prov of ordered) {
    try {
      if (prov === 'groq') {
        const key = Deno.env.get('GROQ_API_KEY')!.trim()
        const model = hasImages ? 'meta-llama/llama-4-scout-17b-16e-instruct' : 'llama-3.3-70b-versatile'
        const out = await callOpenAiCompat('https://api.groq.com/openai/v1/chat/completions', key, model, messages, hasImages ? undefined : body.tools)
        if (out.ok) return jsonRes({ ...(out.data as Record<string, unknown>), provider: 'groq', model })
        lastError = `groq (${out.status})`
      } else if (prov === 'cerebras') {
        const key = Deno.env.get('CEREBRAS_API_KEY')!.trim()
        const out = await callOpenAiCompat('https://api.cerebras.ai/v1/chat/completions', key, 'llama-3.3-70b', messages, body.tools)
        if (out.ok) return jsonRes({ ...(out.data as Record<string, unknown>), provider: 'cerebras', model: 'llama-3.3-70b' })
        lastError = `cerebras (${out.status})`
      } else if (prov === 'gemini') {
        const key = Deno.env.get('GEMINI_API_KEY')!.trim()
        const out = await callGeminiCompat(key, messages)
        if (out.ok) return jsonRes(out.data)
        lastError = `gemini (${out.status})`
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
