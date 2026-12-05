/**
 * MLC WebLLM In-Browser Offline Neural LLM Engine (open-source GitHub: mlc-ai/web-llm).
 *
 * Runs real quantized open-source LLMs (Qwen2.5-1.5B, Qwen2.5-3B, Llama-3.2-1B, SmolLM2)
 * 100% locally on the user's GPU via WebGPU — ZERO API key, ZERO server, 100% offline
 * after first model download (cached in browser CacheStorage / IndexedDB).
 *
 * Loaded dynamically from CDN (`esm.run/@mlc-ai/web-llm`) ONLY when selected so the
 * core app bundle stays fast and lightweight.
 */

export interface WebLlmProgress {
  status: 'idle' | 'loading' | 'ready' | 'error'
  modelId: string
  progress: number // 0..1
  text: string
}

interface MlcEngineLike {
  chat: {
    completions: {
      create: (req: {
        messages: Array<{ role: string; content: string }>
        temperature?: number
        max_tokens?: number
      }) => Promise<{ choices?: Array<{ message?: { content?: string | null } }> }>
    }
  }
  unload?: () => Promise<void>
}

interface WebLlmModuleLike {
  CreateMLCEngine: (
    modelId: string,
    opts?: { initProgressCallback?: (report: { progress: number; text: string }) => void },
  ) => Promise<MlcEngineLike>
}

let currentEngine: MlcEngineLike | null = null
let currentModelId = ''
let loadingPromise: Promise<MlcEngineLike> | null = null

let progressState: WebLlmProgress = {
  status: 'idle',
  modelId: '',
  progress: 0,
  text: '',
}

const listeners = new Set<() => void>()

function updateProgress(patch: Partial<WebLlmProgress>): void {
  progressState = { ...progressState, ...patch }
  for (const listener of listeners) listener()
}

export function getWebLlmProgress(): WebLlmProgress {
  return progressState
}

export function subscribeWebLlmProgress(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function isWebGpuAvailable(): boolean {
  if (typeof navigator === 'undefined') return false
  return 'gpu' in navigator && Boolean((navigator as unknown as { gpu?: unknown }).gpu)
}

export const WEBLLM_MODELS = [
  'Qwen2.5-1.5B-Instruct-q4f16_1-MLC',
  'Qwen2.5-3B-Instruct-q4f16_1-MLC',
  'Llama-3.2-1B-Instruct-q4f16_1-MLC',
  'SmolLM2-1.7B-Instruct-q4f16_1-MLC',
] as const

async function importWebLlmModule(): Promise<WebLlmModuleLike> {
  // Runtime ESM import with @vite-ignore keeps @mlc-ai/web-llm out of Vite's static bundle.
  const cdnUrl = 'https://esm.run/@mlc-ai/web-llm@0.2.79'
  const mod = (await import(/* @vite-ignore */ cdnUrl)) as WebLlmModuleLike
  if (!mod || typeof mod.CreateMLCEngine !== 'function') {
    throw new Error('WebLLM module failed to load.')
  }
  return mod
}

export async function ensureWebLlmEngine(modelId: string): Promise<MlcEngineLike> {
  if (!isWebGpuAvailable()) {
    const msg = 'WebGPU is not supported in this browser/device. Use Pollinations (Free) or Puter (Free) instead.'
    updateProgress({ status: 'error', modelId, progress: 0, text: msg })
    throw new Error(msg)
  }

  if (currentEngine && currentModelId === modelId) {
    return currentEngine
  }
  if (loadingPromise && currentModelId === modelId) {
    return loadingPromise
  }

  currentModelId = modelId
  updateProgress({ status: 'loading', modelId, progress: 0.02, text: `Initializing ${modelId}…` })

  loadingPromise = (async () => {
    try {
      if (currentEngine?.unload) {
        await currentEngine.unload().catch(() => undefined)
        currentEngine = null
      }
      const mod = await importWebLlmModule()
      const engine = await mod.CreateMLCEngine(modelId, {
        initProgressCallback: (report) => {
          updateProgress({
            status: 'loading',
            modelId,
            progress: Math.max(0, Math.min(1, Number(report.progress) || 0)),
            text: report.text || `Loading ${modelId}…`,
          })
        },
      })
      currentEngine = engine
      updateProgress({ status: 'ready', modelId, progress: 1, text: `Ready (${modelId})` })
      return engine
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to load WebLLM model.'
      updateProgress({ status: 'error', modelId, progress: 0, text: msg })
      currentModelId = ''
      throw error
    } finally {
      loadingPromise = null
    }
  })()

  return loadingPromise
}

/**
 * Extracts structured tool calls emitted by small local neural models using
 * fenced ```tool_call { "name": "...", "args": {...} } ``` blocks.
 */
export function parseInlineToolCalls(text: string): {
  calls: Array<{ name: string; args: Record<string, unknown> }>
  cleanText: string
} {
  const calls: Array<{ name: string; args: Record<string, unknown> }> = []
  const cleanText = text.replace(/```(?:tool_call|json)\s*([\s\S]*?)```/gi, (full, body: string) => {
    try {
      const parsed = JSON.parse(body.trim()) as unknown
      const items = Array.isArray(parsed) ? parsed : [parsed]
      let matched = false
      for (const item of items) {
        if (item && typeof item === 'object' && typeof (item as { name?: unknown }).name === 'string') {
          const obj = item as { name: string; args?: Record<string, unknown>; arguments?: Record<string, unknown> }
          calls.push({ name: obj.name, args: obj.args ?? obj.arguments ?? {} })
          matched = true
        }
      }
      return matched ? '' : full
    } catch {
      return full
    }
  }).trim()
  return { calls, cleanText }
}
