/**
 * Device-local AI Agent provider configuration.
 *
 * SECURITY: Personal API keys live ONLY in this device's localStorage under a
 * dedicated key outside `alhelm.v1.*`. They are NEVER included in `AppData`,
 * NEVER synced to Supabase, and NEVER exported in backup files.
 */

export type AiProvider = 'local' | 'gemini' | 'openai' | 'custom'

export interface AiConfig {
  provider: AiProvider
  apiKey: string
  model: string
  customBaseUrl: string
}

const STORAGE_KEY = 'alhelm.device.aiConfig.v1'

export const DEFAULT_MODELS: Record<AiProvider, string> = {
  local: 'local-smart-v1',
  gemini: 'gemini-2.5-flash',
  openai: 'gpt-4o-mini',
  custom: 'gpt-4o-mini',
}

export const MODEL_PRESETS: Record<Exclude<AiProvider, 'local'>, string[]> = {
  gemini: ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash'],
  openai: ['gpt-4o-mini', 'gpt-4o', 'o4-mini'],
  custom: ['gpt-4o-mini', 'llama-3.3-70b-versatile', 'deepseek-chat'],
}

const DEFAULT_CONFIG: AiConfig = {
  provider: 'local',
  apiKey: '',
  model: DEFAULT_MODELS.local,
  customBaseUrl: 'https://api.openai.com/v1',
}

const listeners = new Set<() => void>()

export function loadAiConfig(): AiConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return { ...DEFAULT_CONFIG }
    const parsed = JSON.parse(raw) as Partial<AiConfig>
    const provider: AiProvider = parsed.provider === 'gemini' || parsed.provider === 'openai' || parsed.provider === 'custom'
      ? parsed.provider
      : 'local'
    return {
      provider,
      apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey.trim() : '',
      model: typeof parsed.model === 'string' && parsed.model.trim() ? parsed.model.trim() : DEFAULT_MODELS[provider],
      customBaseUrl: typeof parsed.customBaseUrl === 'string' && parsed.customBaseUrl.trim()
        ? parsed.customBaseUrl.trim()
        : DEFAULT_CONFIG.customBaseUrl,
    }
  } catch {
    return { ...DEFAULT_CONFIG }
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
  const merged: AiConfig = {
    provider,
    apiKey: next.apiKey !== undefined ? next.apiKey.trim() : current.apiKey,
    model,
    customBaseUrl: next.customBaseUrl !== undefined
      ? (next.customBaseUrl.trim() || DEFAULT_CONFIG.customBaseUrl)
      : current.customBaseUrl,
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
  return saveAiConfig({ apiKey: '', provider: 'local', model: DEFAULT_MODELS.local })
}

export function subscribeAiConfig(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** True when a remote LLM provider is configured with a non-empty key. */
export function hasRemoteAiKey(config: AiConfig): boolean {
  return config.provider !== 'local' && config.apiKey.trim().length > 0
}
