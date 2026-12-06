/**
 * Universal In-Browser CPU/WASM Neural LLM Engine (open-source GitHub: ngxson/wllama — llama.cpp in WASM).
 *
 * Unlike WebGPU-only WebLLM, wllama runs on CPU via standard WebAssembly — working on
 * 100% of Android phones, iOS devices, and laptops (even without WebGPU or COOP/COEP headers!).
 *
 * - Downloads quantized open-source HuggingFace GGUF models ONCE into the browser Cache API.
 * - Runs 100% OFFLINE afterwards with ZERO API key, ZERO 402/429 rate limits, and ZERO cooldown!
 * - Loaded dynamically on demand from jsDelivr CDN so the base APK stays tiny.
 */

export interface WllamaModelInfo {
  id: string
  label: string
  sizeLabel: string
  url: string
  arabicReady: boolean
}

export const WLLAMA_MODELS: WllamaModelInfo[] = [
  {
    id: 'qwen2.5-0.5b',
    label: 'Qwen2.5 0.5B Instruct (Arabic + Code · Fast Mobile)',
    sizeLabel: '~468 MB',
    url: 'https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/main/qwen2.5-0.5b-instruct-q4_k_m.gguf',
    arabicReady: true,
  },
  {
    id: 'qwen2.5-1.5b',
    label: 'Qwen2.5 1.5B Instruct (Strong Arabic + Coding · Laptop/Pro)',
    sizeLabel: '~1.04 GB',
    url: 'https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/main/qwen2.5-1.5b-instruct-q4_k_m.gguf',
    arabicReady: true,
  },
  {
    id: 'smollm2-360m',
    label: 'SmolLM2 360M Instruct (Ultra-Light · Fastest)',
    sizeLabel: '~368 MB',
    url: 'https://huggingface.co/HuggingFaceTB/SmolLM2-360M-Instruct-GGUF/resolve/main/smollm2-360m-instruct-q8_0.gguf',
    arabicReady: false,
  },
]

export interface WllamaLoadProgress {
  status: 'idle' | 'loading' | 'ready' | 'error'
  modelId: string | null
  progress: number
  text: string
}

interface WllamaInstance {
  loadModelFromUrl: (
    url: string,
    options?: {
      n_ctx?: number
      n_threads?: number
      progressCallback?: (evt: { loaded: number; total: number }) => void
    },
  ) => Promise<void>
  createChatCompletion?: (
    messages: Array<{ role: string; content: string }>,
    options?: { nPredict?: number; sampling?: { temp?: number; top_p?: number } },
  ) => Promise<string>
  createCompletion: (
    prompt: string,
    options?: { nPredict?: number; sampling?: { temp?: number; top_p?: number }; stopTokens?: number[] },
  ) => Promise<string>
  exit?: () => Promise<void>
}

let activeInstance: WllamaInstance | null = null
let activeModelId: string | null = null
let loadingPromise: Promise<WllamaInstance> | null = null

let state: WllamaLoadProgress = {
  status: 'idle',
  modelId: null,
  progress: 0,
  text: '',
}

const listeners = new Set<() => void>()

function emit(next: WllamaLoadProgress): void {
  state = next
  listeners.forEach((fn) => fn())
}

export function getWllamaProgress(): WllamaLoadProgress {
  return state
}

export function subscribeWllamaProgress(fn: () => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export function isWasmAvailable(): boolean {
  return typeof WebAssembly === 'object' && typeof WebAssembly.instantiate === 'function'
}

export function resolveWllamaModel(modelId?: string): WllamaModelInfo {
  return WLLAMA_MODELS.find((m) => m.id === modelId) ?? WLLAMA_MODELS[0]
}

export async function ensureWllamaEngine(modelId = 'qwen2.5-0.5b'): Promise<WllamaInstance> {
  if (!isWasmAvailable()) {
    throw new Error('WebAssembly is not supported on this device/browser.')
  }
  const spec = resolveWllamaModel(modelId)
  if (activeInstance && activeModelId === spec.id) return activeInstance
  if (loadingPromise && state.modelId === spec.id) return loadingPromise

  emit({
    status: 'loading',
    modelId: spec.id,
    progress: 0.03,
    text: `Loading llama.cpp WASM runtime (${spec.label})…`,
  })

  loadingPromise = (async () => {
    try {
      const cdnBase = 'https://cdn.jsdelivr.net/npm/@wllama/wllama@2.3.5/esm'
      const mod = await import(/* @vite-ignore */ `${cdnBase}/index.js`) as {
        Wllama: new (
          paths: { 'single-thread/wllama.wasm': string; 'multi-thread/wllama.wasm': string },
          config?: { allowOffline?: boolean },
        ) => WllamaInstance
      }
      if (activeInstance?.exit) {
        await activeInstance.exit().catch(() => undefined)
      }
      const instance = new mod.Wllama(
        {
          'single-thread/wllama.wasm': `${cdnBase}/single-thread/wllama.wasm`,
          'multi-thread/wllama.wasm': `${cdnBase}/multi-thread/wllama.wasm`,
        },
        { allowOffline: true },
      )
      await instance.loadModelFromUrl(spec.url, {
        n_ctx: 2048,
        n_threads: 1,
        progressCallback: ({ loaded, total }) => {
          const pct = total > 0 ? Math.max(0.05, Math.min(0.98, loaded / total)) : 0.25
          const mbLoaded = (loaded / (1024 * 1024)).toFixed(1)
          const mbTotal = total > 0 ? (total / (1024 * 1024)).toFixed(0) : '?'
          emit({
            status: 'loading',
            modelId: spec.id,
            progress: pct,
            text: `Downloading ${spec.id} (${mbLoaded}/${mbTotal} MB — cached offline forever)…`,
          })
        },
      })
      activeInstance = instance
      activeModelId = spec.id
      emit({
        status: 'ready',
        modelId: spec.id,
        progress: 1,
        text: `${spec.id} ready 100% offline on CPU (unlimited)!`,
      })
      return instance
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to load local CPU LLM.'
      emit({ status: 'error', modelId: spec.id, progress: 0, text: msg })
      throw new Error(msg)
    } finally {
      loadingPromise = null
    }
  })()

  return loadingPromise
}

/**
 * Formats ChatML prompt cleanly for Qwen2.5 / SmolLM2 and runs inference on CPU WASM.
 */
export async function runWllamaChat(
  modelId: string,
  messages: Array<{ role: string; content: string }>,
  maxTokens = 380,
): Promise<string> {
  const engine = await ensureWllamaEngine(modelId)
  if (typeof engine.createChatCompletion === 'function') {
    const out = await engine.createChatCompletion(messages, {
      nPredict: maxTokens,
      sampling: { temp: 0.45, top_p: 0.9 },
    })
    return String(out ?? '').trim()
  }
  const chatMl = messages
    .map((m) => `<|im_start|>${m.role}\n${m.content}<|im_end|>`)
    .join('\n') + '\n<|im_start|>assistant\n'
  const out = await engine.createCompletion(chatMl, {
    nPredict: maxTokens,
    sampling: { temp: 0.45, top_p: 0.9 },
  })
  return String(out ?? '').replace(/<\|im_end\|>[\s\S]*$/, '').trim()
}
