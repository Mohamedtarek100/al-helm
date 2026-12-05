/**
 * Puter.js Free Browser AI Engine (open-source GitHub: HeyPuter/puter).
 *
 * Dynamically loads https://js.puter.com/v2/ on demand — zero bundle bloat and
 * zero developer API key required. Works on both Mobile browsers/WebViews and Desktop.
 * Supports GPT-4o, Claude 3.5/3.7 Sonnet, Gemini 2.5 Flash, DeepSeek Chat/Reasoner,
 * native Vision (image reading), OCR (`img2txt`), and JSON-Schema tool calling.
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
      imageOrOptions?: unknown,
      maybeOptions?: { model?: string; tools?: unknown[] },
    ) => Promise<PuterChatResult | string>
    img2txt?: (image: string) => Promise<string>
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
    const timer = window.setTimeout(() => {
      loadPromise = null
      reject(new Error('Puter.js load timed out.'))
    }, 12_000)
    script.onload = () => {
      window.clearTimeout(timer)
      const p = (window as unknown as { puter?: PuterGlobal }).puter
      if (p?.ai?.chat) resolve(p)
      else {
        loadPromise = null
        reject(new Error('Puter.js loaded but puter.ai.chat is unavailable.'))
      }
    }
    script.onerror = () => {
      window.clearTimeout(timer)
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

/**
 * Vision call via Puter.js (GPT-4o / Claude / Gemini Vision) with OCR fallback.
 */
export async function runPuterVisionPrompt(
  prompt: string,
  imageDataUrls: string[],
  model = 'gpt-4o',
): Promise<string> {
  const puter = await loadPuterSdk()
  const targetModel = /deepseek/i.test(model) ? 'gpt-4o' : model
  const imgArg = imageDataUrls.length === 1 ? imageDataUrls[0] : imageDataUrls
  const res = await puter.ai!.chat(prompt, imgArg, { model: targetModel })
  const text = extractPuterText(res)
  if (text) return text
  if (puter.ai?.img2txt && imageDataUrls[0]) {
    const ocr = await puter.ai.img2txt(imageDataUrls[0]).catch(() => '')
    if (ocr) return ocr
  }
  return ''
}
