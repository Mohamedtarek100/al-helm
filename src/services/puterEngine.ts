/**
 * Puter.js Free Browser AI Engine (open-source GitHub: HeyPuter/puter).
 *
 * Dynamically loads https://js.puter.com/v2/ on demand ONLY when the user picks
 * the Puter provider — zero bundle bloat and zero developer API key required.
 * Supports GPT-4o / Claude / Gemini / DeepSeek with native JSON-Schema tool calling.
 */

interface PuterToolCall {
  id: string
  function: { name: string; arguments: string }
}

interface PuterChatResult {
  message?: {
    content?: string | Array<{ text?: string }> | null
    tool_calls?: PuterToolCall[]
  }
  text?: string
  toString?: () => string
}

interface PuterGlobal {
  ai?: {
    chat: (
      messagesOrPrompt: unknown,
      options?: { model?: string; tools?: unknown[] },
    ) => Promise<PuterChatResult | string>
  }
}

let loadPromise: Promise<PuterGlobal> | null = null

export function loadPuterSdk(): Promise<PuterGlobal> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('Puter.js requires a browser environment.'))
  }
  const existing = (window as unknown as { puter?: PuterGlobal }).puter
  if (existing?.ai?.chat) return Promise.resolve(existing)
  if (loadPromise) return loadPromise

  loadPromise = new Promise<PuterGlobal>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = 'https://js.puter.com/v2/'
    script.async = true
    script.onload = () => {
      const p = (window as unknown as { puter?: PuterGlobal }).puter
      if (p?.ai?.chat) resolve(p)
      else {
        loadPromise = null
        reject(new Error('Puter.js loaded but puter.ai.chat is unavailable.'))
      }
    }
    script.onerror = () => {
      loadPromise = null
      reject(new Error('Could not load Puter.js SDK (check internet connection).'))
    }
    document.head.appendChild(script)
  })
  return loadPromise
}

export function extractPuterText(res: PuterChatResult | string | null | undefined): string {
  if (!res) return ''
  if (typeof res === 'string') return res.trim()
  const content = res.message?.content
  if (typeof content === 'string') return content.trim()
  if (Array.isArray(content)) {
    return content.map((part) => (typeof part?.text === 'string' ? part.text : '')).join('\n').trim()
  }
  if (typeof res.text === 'string') return res.text.trim()
  return ''
}

export function extractPuterToolCalls(res: PuterChatResult | string | null | undefined): PuterToolCall[] {
  if (!res || typeof res === 'string') return []
  return Array.isArray(res.message?.tool_calls) ? res.message.tool_calls : []
}
