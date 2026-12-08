/**
 * Device-local AI Agent provider configuration.
 *
 * ZERO-API-KEY REAL LLMs (open-source GitHub projects):
 *  - `wllama`: llama.cpp in WebAssembly (`ngxson/wllama`) — runs real Qwen2.5 / SmolLM2
 *    on CPU across 100% of Android phones & laptops (NO WebGPU, NO rate limits, 100% offline!).
 *  - `webllm`: MLC WebLLM (`mlc-ai/web-llm`) — WebGPU GPU-accelerated Qwen2.5 / Llama 3.2.
 *  - `cloud`: 4uLife Production Cloud AI Edge Gateway (Groq / Cerebras / Gemini / GitHub Models).
 *  - `pollinations`: Pollinations.ai (`pollinations/pollinations`) anonymous GPT (1 msg / 45s).
 *  - `puter`: Puter.js (`HeyPuter/puter`) user-pays browser AI (requires 1-click Puter sign-in).
 *
 * FREE NO-CREDIT-CARD CLOUD APIs (Instant, 1,500–14,400 req/day):
 *  - `groq`: Groq Free Tier (14,400 req/day, Llama 3.3 70B & Llama 4 Vision @ 300 tok/s).
 *  - `cerebras`: Cerebras Free Tier (14,400 req/day, Llama 3.3 70B @ 2,000 tok/s).
 *  - `gemini`: Google AI Studio Free Tier (1,500 req/day, Gemini 2.5 Flash + Vision).
 *  - `github`: GitHub Models Free Tier (GPT-4o / GPT-4o-mini / DeepSeek R1 via your GitHub account).
 *  - `openrouter`: OpenRouter `:free` models (Llama 3.3 70B, DeepSeek R1).
 *
 * SECURITY: Personal API keys live ONLY in this device's localStorage under `alhelm.device.aiConfig.v1`.
 * They are NEVER included in `AppData`, NEVER synced to Supabase, and NEVER exported.
 */

export type AiProvider =
  | 'cloud'
  | 'wllama'
  | 'pollinations'
  | 'puter'
  | 'webllm'
  | 'local'
  | 'groq'
  | 'cerebras'
  | 'gemini'
  | 'github'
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
  /** Unrestricted full-app agency: execute user-owned app modifications & bulk deletes immediately without confirmation popups (with 1-tap Undo!). */
  unrestrictedMode: boolean
  /** Automatically learn durable user preferences, projects, style & recurring needs from conversations. */
  autoLearnEnabled: boolean
  deepResearchDepth: 'fast' | 'deep' | 'ultra'
}

const STORAGE_KEY = 'alhelm.device.aiConfig.v1'

export const PROVIDER_BASE_URLS: Partial<Record<AiProvider, string>> = {
  pollinations: 'https://text.pollinations.ai/openai',
  groq: 'https://api.groq.com/openai/v1',
  cerebras: 'https://api.cerebras.ai/v1',
  github: 'https://models.github.ai/inference',
  openrouter: 'https://openrouter.ai/api/v1',
  openai: 'https://api.openai.com/v1',
  ollama: 'http://localhost:11434/v1',
}

export const DEFAULT_MODELS: Record<AiProvider, string> = {
  cloud: 'auto-cloud',
  wllama: 'qwen2.5-0.5b',
  pollinations: 'openai-fast',
  puter: 'gpt-4o-mini',
  webllm: 'Qwen2.5-1.5B-Instruct-q4f16_1-MLC',
  local: 'local-smart-v3',
  groq: 'llama-3.3-70b-versatile',
  cerebras: 'llama-3.3-70b',
  gemini: 'gemini-3.8-flash',
  github: 'openai/gpt-4o-mini',
  openrouter: 'meta-llama/llama-3.3-70b-instruct:free',
  openai: 'gpt-4o-mini',
  ollama: 'qwen2.5:7b',
  custom: 'gpt-4o-mini',
}

export interface CloudModelOption {
  id: string
  labelEn: string
  labelAr: string
  badge: string
  tier: 'auto' | 'gemini' | 'groq'
  supportsVision: boolean
}

export const CLOUD_MODEL_OPTIONS: CloudModelOption[] = [
  { id: 'auto-cloud', labelEn: 'Auto Smart (14 Models · 33K/d)', labelAr: 'تلقائي ذكي (14 موديل · 33K/يوم)', badge: 'AUTO', tier: 'auto', supportsVision: true },
  { id: 'gemini-4-hydrogen', labelEn: 'Gemini 4 Hydrogen', labelAr: 'Gemini 4 Hydrogen (الأقوى)', badge: '1M', tier: 'gemini', supportsVision: true },
  { id: 'gemini-3.8-flash', labelEn: 'Gemini 3.8 Flash', labelAr: 'Gemini 3.8 Flash', badge: 'VISION', tier: 'gemini', supportsVision: true },
  { id: 'gemini-3.7-flash', labelEn: 'Gemini 3.7 Flash', labelAr: 'Gemini 3.7 Flash', badge: '1M', tier: 'gemini', supportsVision: true },
  { id: 'gemini-3.6-flash', labelEn: 'Gemini 3.6 Flash', labelAr: 'Gemini 3.6 Flash', badge: '1M', tier: 'gemini', supportsVision: true },
  { id: 'gemini-3.5-flash', labelEn: 'Gemini 3.5 Flash', labelAr: 'Gemini 3.5 Flash', badge: '1M', tier: 'gemini', supportsVision: true },
  { id: 'gemini-3-flash-preview', labelEn: 'Gemini 3 Flash', labelAr: 'Gemini 3 Flash', badge: '1M', tier: 'gemini', supportsVision: true },
  { id: 'gemini-3.5-flash-lite', labelEn: 'Gemini 3.5 Flash Lite', labelAr: 'Gemini 3.5 Lite (500/يوم)', badge: '500/d', tier: 'gemini', supportsVision: true },
  { id: 'gemini-3.1-flash-lite', labelEn: 'Gemini 3.1 Flash Lite', labelAr: 'Gemini 3.1 Lite (500/يوم)', badge: '500/d', tier: 'gemini', supportsVision: true },
  { id: 'gemma-4-26b-a4b-it', labelEn: 'Gemma 4 26B Fast (14.4K/d)', labelAr: 'Gemma 4 26B السريع (14.4K/يوم)', badge: '14.4K/d', tier: 'gemini', supportsVision: false },
  { id: 'gemma-4-31b-it', labelEn: 'Gemma 4 31B Pro (14.4K/d)', labelAr: 'Gemma 4 31B القوي (14.4K/يوم)', badge: '14.4K/d', tier: 'gemini', supportsVision: false },
  { id: 'openai/gpt-oss-120b', labelEn: 'Groq GPT-OSS 120B', labelAr: 'Groq GPT-OSS 120B (صاروخي)', badge: '120B', tier: 'groq', supportsVision: false },
  { id: 'qwen/qwen3.8-27b', labelEn: 'Groq Qwen 3.8 27B', labelAr: 'Groq Qwen 3.8 27B (عربي وكود)', badge: '27B', tier: 'groq', supportsVision: false },
  { id: 'openai/gpt-oss-20b', labelEn: 'Groq GPT-OSS 20B', labelAr: 'Groq GPT-OSS 20B (فوري)', badge: '20B', tier: 'groq', supportsVision: false },
  { id: 'allam-2-7b', labelEn: 'Groq ALLaM 2 Arabic', labelAr: 'Groq ALLaM 2 (عربي متخصص)', badge: 'AR', tier: 'groq', supportsVision: false },
]

export const MODEL_PRESETS: Record<Exclude<AiProvider, 'local'>, string[]> = {
  cloud: CLOUD_MODEL_OPTIONS.map((m) => m.id),
  wllama: ['qwen2.5-0.5b', 'qwen2.5-1.5b', 'smollm2-360m'],
  pollinations: ['openai-fast', 'openai'],
  puter: ['gpt-4o-mini', 'gpt-4o', 'claude-3-5-sonnet', 'claude-3-7-sonnet', 'google/gemini-2.5-flash', 'deepseek-chat'],
  webllm: [
    'Qwen2.5-1.5B-Instruct-q4f16_1-MLC',
    'Qwen2.5-3B-Instruct-q4f16_1-MLC',
    'Llama-3.2-1B-Instruct-q4f16_1-MLC',
    'SmolLM2-1.7B-Instruct-q4f16_1-MLC',
  ],
  groq: ['openai/gpt-oss-120b', 'qwen/qwen3.8-27b', 'openai/gpt-oss-20b', 'allam-2-7b'],
  cerebras: ['llama-3.3-70b', 'qwen-3-32b', 'llama3.1-8b'],
  gemini: ['gemini-4-hydrogen', 'gemini-3.8-flash', 'gemini-3.5-flash', 'gemini-3.5-flash-lite'],
  github: ['openai/gpt-4o-mini', 'openai/gpt-4o', 'deepseek/DeepSeek-R1', 'meta/Llama-3.3-70B-Instruct'],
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
  'cloud',
  'wllama',
  'pollinations',
  'puter',
  'webllm',
  'local',
  'groq',
  'cerebras',
  'gemini',
  'github',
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

const CLOUD_MIGRATION_KEY = 'alhelm.device.aiCloudDefault.v201'

function defaultProviderForEnv(): AiProvider {
  return isTestEnv() ? 'local' : 'cloud'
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
    unrestrictedMode: true,
    autoLearnEnabled: true,
    deepResearchDepth: 'deep',
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return fallback
    const parsed = JSON.parse(raw) as Partial<AiConfig>
    let provider: AiProvider = parsed.provider && VALID_PROVIDERS.has(parsed.provider)
      ? parsed.provider
      : fallbackProvider
    const apiKey = typeof parsed.apiKey === 'string' ? parsed.apiKey.trim() : ''

    // One-time upgrade for existing browsers that defaulted to flaky keyless Pollinations/Puter
    if (!isTestEnv() && !apiKey && (provider === 'pollinations' || provider === 'puter') && !localStorage.getItem(CLOUD_MIGRATION_KEY)) {
      provider = 'cloud'
      localStorage.setItem(CLOUD_MIGRATION_KEY, '1')
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...parsed, provider: 'cloud', model: DEFAULT_MODELS.cloud }))
    }

    const persona: AiPersona = parsed.persona && VALID_PERSONAS.has(parsed.persona)
      ? parsed.persona
      : 'copilot'
    const validDepths = new Set(['fast', 'deep', 'ultra'])
    return {
      provider,
      apiKey,
      model: typeof parsed.model === 'string' && parsed.model.trim() ? parsed.model.trim() : DEFAULT_MODELS[provider],
      customBaseUrl: typeof parsed.customBaseUrl === 'string' && parsed.customBaseUrl.trim()
        ? parsed.customBaseUrl.trim()
        : (PROVIDER_BASE_URLS[provider] ?? 'https://api.openai.com/v1'),
      persona,
      voiceReply: parsed.voiceReply === true,
      unrestrictedMode: parsed.unrestrictedMode !== false,
      autoLearnEnabled: parsed.autoLearnEnabled !== false,
      deepResearchDepth: parsed.deepResearchDepth && validDepths.has(parsed.deepResearchDepth)
        ? parsed.deepResearchDepth
        : 'deep',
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
    unrestrictedMode: next.unrestrictedMode !== undefined ? Boolean(next.unrestrictedMode) : current.unrestrictedMode,
    autoLearnEnabled: next.autoLearnEnabled !== undefined ? Boolean(next.autoLearnEnabled) : current.autoLearnEnabled,
    deepResearchDepth: next.deepResearchDepth ?? current.deepResearchDepth,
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
    config.provider === 'cloud'
    || config.provider === 'wllama'
    || config.provider === 'pollinations'
    || config.provider === 'puter'
    || config.provider === 'webllm'
    || config.provider === 'ollama'
  ) {
    return true
  }
  return config.apiKey.trim().length > 0
}
