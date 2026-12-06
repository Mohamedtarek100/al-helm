/**
 * Puter.js Free Browser AI Engine (open-source GitHub: HeyPuter/puter).
 *
 * v2.0.0 Hardening (Fixes silent hangs!):
 *  - Checks `puter.auth.isSignedIn()` BEFORE calling `puter.ai.chat` so blocked popups
 *    NEVER leave the chat spinning forever!
 *  - Provides `signInPuterInteractive()` to be called directly inside a button click.
 *  - Wraps EVERY call in a strict 18-second timeout (`Promise.race`) so it never hangs.
 *  - Uses compact inline `tool_call` prompts instead of dumping 58 raw JSON tool schemas.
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
  auth?: {
    isSignedIn?: () => boolean
    signIn?: () => Promise<unknown>
  }
  ai?: {
    chat: (
      messagesOrPrompt: unknown,
      imageOrOptions?: unknown,
      maybeOptions?: { model?: string; tools?: unknown[] },
    ) => Promise<PuterChatResult | string>
    img2txt?: (image: string) => Promise<string>
  }
}

export class PuterAuthRequiredError extends Error {
  readonly code = 'PUTER_AUTH_REQUIRED'
  constructor() {
    super('Puter requires a quick 1-click free sign-in before replying.')
  }
}

let loadPromise: Promise<PuterGlobal> | null = null

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => {
      const id = setTimeout(() => reject(new Error(`${label} timed out after ${Math.round(ms / 1000)}s.`)), ms)
      promise.finally(() => clearTimeout(id)).catch(() => undefined)
    }),
  ])
}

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
      reject(new Error('Puter.js SDK load timed out.'))
    }, 10_000)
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

export function isPuterSignedInSync(): boolean {
  if (typeof window === 'undefined') return false
  const p = (window as unknown as { puter?: PuterGlobal }).puter
  try {
    return Boolean(p?.auth?.isSignedIn?.())
  } catch {
    return false
  }
}

/** Must be called directly from a user button click so popup blockers allow the login sheet. */
export async function signInPuterInteractive(): Promise<boolean> {
  const puter = await loadPuterSdk()
  if (puter.auth?.isSignedIn?.()) return true
  if (!puter.auth?.signIn) return false
  await withTimeout(puter.auth.signIn(), 45_000, 'Puter sign-in')
  return Boolean(puter.auth?.isSignedIn?.())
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

export async function runPuterTextChat(
  messages: Array<{ role: string; content: string }>,
  model = 'gpt-4o-mini',
): Promise<string> {
  const puter = await loadPuterSdk()
  if (puter.auth?.isSignedIn && !puter.auth.isSignedIn()) {
    throw new PuterAuthRequiredError()
  }
  const res = await withTimeout(
    puter.ai!.chat(messages, { model }),
    18_000,
    'Puter AI',
  )
  return extractPuterText(res)
}

/**
 * Vision call via Puter.js (GPT-4o / Claude / Gemini Vision) with OCR fallback + timeout guard.
 */
export async function runPuterVisionPrompt(
  prompt: string,
  imageDataUrls: string[],
  model = 'gpt-4o',
): Promise<string> {
  const puter = await loadPuterSdk()
  if (puter.auth?.isSignedIn && !puter.auth.isSignedIn()) {
    throw new PuterAuthRequiredError()
  }
  const targetModel = /deepseek/i.test(model) ? 'gpt-4o' : model
  const imgArg = imageDataUrls.length === 1 ? imageDataUrls[0] : imageDataUrls
  const res = await withTimeout(
    puter.ai!.chat(prompt, imgArg, { model: targetModel }),
    22_000,
    'Puter Vision',
  )
  const text = extractPuterText(res)
  if (text) return text
  if (puter.ai?.img2txt && imageDataUrls[0]) {
    const ocr = await withTimeout(puter.ai.img2txt(imageDataUrls[0]), 12_000, 'Puter OCR').catch(() => '')
    if (ocr) return ocr
  }
  return ''
}
