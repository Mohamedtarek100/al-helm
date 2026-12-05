/**
 * Device-local AI Agent provider configuration.
 *
 * ZERO-API-KEY REAL LLMs (open-source GitHub projects):
 *  - `pollinations` (DEFAULT in browser): Pollinations.ai (`pollinations/pollinations`)
 *    real GPT model with CORS & native tool calling out of the box (no key needed).
 *  - `puter`: Puter.js (`HeyPuter/puter`) free browser AI SDK (GPT-4o, Claude, Gemini, DeepSeek).
 *  - `webllm`: MLC WebLLM (`mlc-ai/web-llm`) real neural LLM running 100% offline via WebGPU.
 *
 * SECURITY: Personal API keys (when provided for Gemini/Groq/OpenRouter/OpenAI/Custom)
 * live ONLY in this device's localStorage under a dedicated key outside `alhelm.v1.*`.
 * They are NEVER included in `AppData`, NEVER synced to Supabase, and NEVER exported.
 */

export type AiProvider =
  | 'pollinations'
  | 'puter'
  | 'webllm'
  | 'local'
  | 'gemini'
  | 'groq'
  | 'openrouter'
  | 'openai'
  | 'ollama'
  | 'custom'

export type AiPersona = 'copilot' | 'coder' | 'mentor' | 'planner' | 'strict'

export interface AiConfig {
  provider: AiProvider
  apiKey: string
  model: string
  customBaseUrl: string
  persona: AiPersona
  voiceReply: boolean
}

const STORAGE_KEY = 'alhelm.device.aiConfig.v1'

export const PROVIDER_BASE_URLS: Partial<Record<AiProvider, string>> = {
  pollinations: 'https://text.pollinations.ai/openai',
  groq: 'https://api.groq.com/openai/v1',
  openrouter: 'https://openrouter.ai/api/v1',
  openai: 'https://api.openai.com/v1',
  ollama: 'http://localhost:11434/v1',
}

export const DEFAULT_MODELS: Record<AiProvider, string> = {
  pollinations: 'openai-fast',
  puter: 'gpt-4o-mini',
  webllm: 'Qwen2.5-1.5B-Instruct-q4f16_1-MLC',
  local: 'local-smart-v2',
  gemini: 'gemini-2.5-flash',
  groq: 'llama-3.3-70b-versatile',
  openrouter: 'meta-llama/llama-3.3-70b-instruct:free',
  openai: 'gpt-4o-mini',
  ollama: 'qwen2.5:7b',
  custom: 'gpt-4o-mini',
}

export const MODEL_PRESETS: Record<Exclude<AiProvider, 'local'>, string[]> = {
  pollinations: ['openai-fast', 'openai'],
  puter: ['gpt-4o-mini', 'gpt-4o', 'claude-3-5-sonnet', 'claude-3-7-sonnet', 'google/gemini-2.5-flash', 'deepseek-chat', 'deepseek-reasoner'],
  webllm: [
    'Qwen2.5-1.5B-Instruct-q4f16_1-MLC',
    'Qwen2.5-3B-Instruct-q4f16_1-MLC',
    'Llama-3.2-1B-Instruct-q4f16_1-MLC',
    'SmolLM2-1.7B-Instruct-q4f16_1-MLC',
  ],
  gemini: ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash'],
  groq: ['llama-3.3-70b-versatile', 'qwen-qwq-32b', 'llama-3.1-8b-instant'],
  openrouter: [
    'meta-llama/llama-3.3-70b-instruct:free',
    'deepseek/deepseek-r1:free',
    'google/gemini-2.0-flash-exp:free',
    'anthropic/claude-3.5-sonnet',
  ],
  openai: ['gpt-4o-mini', 'gpt-4o', 'o4-mini'],
  ollama: ['qwen2.5:7b', 'llama3.2', 'gemma3:4b', 'deepseek-r1:8b'],
  custom: ['gpt-4o-mini', 'llama-3.3-70b-versatile', 'deepseek-chat'],
}

const VALID_PROVIDERS = new Set<AiProvider>([
  'pollinations',
  'puter',
  'webllm',
  'local',
  'gemini',
  'groq',
  'openrouter',
  'openai',
  'ollama',
  'custom',
])
const VALID_PERSONAS = new Set<AiPersona>(['copilot', 'coder', 'mentor', 'planner', 'strict'])

function isTestEnv(): boolean {
  return Boolean(
    (typeof import.meta !== 'undefined' && (import.meta as { env?: { MODE?: string } }).env?.MODE === 'test')
    || (typeof process !== 'undefined' && process.env?.VITEST),
  )
}

function defaultProviderForEnv(): AiProvider {
  // Real browsers get a REAL zero-key GPT model immediately out of the box;
  // unit tests stay 100% offline & deterministic unless a test selects a remote provider.
  return isTestEnv() ? 'local' : 'pollinations'
}

const listeners = new Set<() => void>()

export function loadAiConfig(): AiConfig {
  const fallbackProvider = defaultProviderForEnv()
  const fallback: AiConfig = {
    provider: fallbackProvider,
    apiKey: '',
    model: DEFAULT_MODELS[fallbackProvider],
    customBaseUrl: PROVIDER_BASE_URLS[fallbackProvider] ?? 'https://api.openai.com/v1',
    persona: 'copilot',
    voiceReply: false,
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return fallback
    const parsed = JSON.parse(raw) as Partial<AiConfig>
    const provider: AiProvider = parsed.provider && VALID_PROVIDERS.has(parsed.provider)
      ? parsed.provider
      : fallbackProvider
    const persona: AiPersona = parsed.persona && VALID_PERSONAS.has(parsed.persona)
      ? parsed.persona
      : 'copilot'
    return {
      provider,
      apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey.trim() : '',
      model: typeof parsed.model === 'string' && parsed.model.trim() ? parsed.model.trim() : DEFAULT_MODELS[provider],
      customBaseUrl: typeof parsed.customBaseUrl === 'string' && parsed.customBaseUrl.trim()
        ? parsed.customBaseUrl.trim()
        : (PROVIDER_BASE_URLS[provider] ?? 'https://api.openai.com/v1'),
      persona,
      voiceReply: parsed.voiceReply === true,
    }
  } catch {
    return fallback
  }
}

export function saveAiConfig(next: Partial<AiConfig>): AiConfig {
  const current = loadAiConfig()
  const provider = next.provider ?? current.provider
  const model = next.model !== undefined
    ? (next.model.trim() || DEFAULT_MODELS[provider])
    : next.provider && next.provider !== current.provider
      ? DEFAULT_MODELS[provider]
      : current.model
  const customBaseUrl = next.customBaseUrl !== undefined
    ? (next.customBaseUrl.trim() || PROVIDER_BASE_URLS[provider] || 'https://api.openai.com/v1')
    : next.provider && next.provider !== current.provider && PROVIDER_BASE_URLS[provider]
      ? PROVIDER_BASE_URLS[provider]!
      : current.customBaseUrl
  const merged: AiConfig = {
    provider,
    apiKey: next.apiKey !== undefined ? next.apiKey.trim() : current.apiKey,
    model,
    customBaseUrl,
    persona: next.persona ?? current.persona,
    voiceReply: next.voiceReply !== undefined ? Boolean(next.voiceReply) : current.voiceReply,
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(merged))
  } catch {
    /* storage unavailable */
  }
  for (const listener of listeners) listener()
  return merged
}

export function clearAiApiKey(): AiConfig {
  const nextProvider = defaultProviderForEnv()
  return saveAiConfig({ apiKey: '', provider: nextProvider, model: DEFAULT_MODELS[nextProvider] })
}

export function subscribeAiConfig(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** True when a real LLM engine (zero-key or API-key) is active. */
export function hasRemoteAiKey(config: AiConfig): boolean {
  if (config.provider === 'local') return false
  if (
    config.provider === 'pollinations'
    || config.provider === 'puter'
    || config.provider === 'webllm'
    || config.provider === 'ollama'
  ) {
    return true
  }
  return config.apiKey.trim().length > 0
}
