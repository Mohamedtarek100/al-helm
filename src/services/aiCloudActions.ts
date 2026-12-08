/**
 * Live Cloud Superpower Actions (`web_search`, `read_url`, `run_python`)
 * + Session Library Vault (Web Sources, Generated PDFs/Docs, Saved Snippets).
 */

import type { AiGeneratedArtifact } from './pdfGenerator'

export const CLOUD_AI_ENDPOINT = 'https://warepmhybetvjzgvpuqf.supabase.co/functions/v1/ai-chat'

export interface WebSearchResultItem {
  title: string
  url: string
  snippet: string
  source: string
}

export interface WebSearchResponse {
  ok: boolean
  query: string
  count: number
  results: WebSearchResultItem[]
  summary?: string
  summaryModel?: string
  engines?: string[]
  error?: string
}

export interface ReadUrlResponse {
  ok: boolean
  url: string
  method?: string
  title?: string
  model?: string
  content: string
  sources: Array<{ title: string; url: string }>
  error?: string
}

export interface RunPythonResponse {
  ok: boolean
  language: 'python'
  model?: string
  outcome?: string
  executedCode?: string
  stdout: string
  error?: string
}

export interface GeneratedImageResponse {
  ok: boolean
  imageDataUrl: string
  revisedPrompt: string
  visionAnalysis?: string
  model?: string
  width?: number
  height?: number
  strategy?: string
  error?: string
}

export interface DeepResearchStepResponse {
  ok: boolean
  stage: 'plan' | 'search_ground' | 'gap_check' | 'synthesize'
  model?: string
  provider?: string
  text: string
  error?: string
}

export interface LibrarySourceEntry {
  url: string
  title: string
  source: string
  snippet?: string
  savedAt: string
}

const SOURCES_KEY = 'alhelm.v22.aiSourcesVault.v1'
const sessionArtifacts: AiGeneratedArtifact[] = []
const vaultListeners = new Set<() => void>()

function notifyVault() {
  for (const l of vaultListeners) {
    try { l() } catch { /* ignore */ }
  }
}

export function subscribeAiVault(listener: () => void): () => void {
  vaultListeners.add(listener)
  return () => { vaultListeners.delete(listener) }
}

export function registerSessionArtifact(artifact: AiGeneratedArtifact): void {
  if (!sessionArtifacts.some((a) => a.id === artifact.id)) {
    sessionArtifacts.unshift(artifact)
    if (sessionArtifacts.length > 30) sessionArtifacts.pop()
    notifyVault()
  }
}

export function listSessionArtifacts(): AiGeneratedArtifact[] {
  return [...sessionArtifacts]
}

export function listSavedSources(): LibrarySourceEntry[] {
  try {
    const raw = localStorage.getItem(SOURCES_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    return Array.isArray(parsed) ? (parsed as LibrarySourceEntry[]) : []
  } catch {
    return []
  }
}

export function saveSourcesToVault(items: Array<{ title: string; url: string; source?: string; snippet?: string }>): void {
  if (!items.length) return
  const existing = listSavedSources()
  const byUrl = new Map(existing.map((e) => [e.url, e]))
  const now = new Date().toISOString()
  for (const item of items) {
    if (!item.url || !/^https?:\/\//i.test(item.url)) continue
    if (!byUrl.has(item.url)) {
      byUrl.set(item.url, {
        url: item.url,
        title: item.title || item.url,
        source: item.source || hostFromUrl(item.url),
        snippet: item.snippet?.slice(0, 180),
        savedAt: now,
      })
    }
  }
  const merged = Array.from(byUrl.values()).slice(0, 60)
  try {
    localStorage.setItem(SOURCES_KEY, JSON.stringify(merged))
  } catch { /* ignore */ }
  notifyVault()
}

export function clearSavedSources(): void {
  try { localStorage.removeItem(SOURCES_KEY) } catch { /* ignore */ }
  notifyVault()
}

function hostFromUrl(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, '') } catch { return 'Web' }
}

export async function runCloudWebSearch(query: string, deep = false): Promise<WebSearchResponse> {
  const res = await fetch(CLOUD_AI_ENDPOINT, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ action: 'web_search', query, deep }),
  })
  const json = await res.json().catch(() => ({})) as Partial<WebSearchResponse>
  if (!res.ok || !json.ok) {
    throw new Error(json.error || `Web search failed (${res.status})`)
  }
  const results = Array.isArray(json.results) ? json.results : []
  saveSourcesToVault(results)
  return {
    ok: true,
    query: json.query || query,
    count: results.length,
    results,
    summary: json.summary,
    summaryModel: json.summaryModel,
    engines: json.engines,
  }
}

export async function runCloudReadUrl(url: string, question = ''): Promise<ReadUrlResponse> {
  const res = await fetch(CLOUD_AI_ENDPOINT, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ action: 'read_url', url, question }),
  })
  const json = await res.json().catch(() => ({})) as Partial<ReadUrlResponse>
  if (!res.ok || !json.ok) {
    throw new Error(json.error || `Failed to read URL (${res.status})`)
  }
  const sources = Array.isArray(json.sources) && json.sources.length > 0
    ? json.sources
    : [{ title: json.title || hostFromUrl(url), url }]
  saveSourcesToVault(sources)
  return {
    ok: true,
    url: json.url || url,
    method: json.method,
    title: json.title,
    model: json.model,
    content: json.content || '',
    sources,
  }
}

export async function runCloudPython(code: string): Promise<RunPythonResponse> {
  const res = await fetch(CLOUD_AI_ENDPOINT, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ action: 'run_python', code }),
  })
  const json = await res.json().catch(() => ({})) as Partial<RunPythonResponse>
  if (!res.ok) {
    throw new Error(json.error || `Python runner failed (${res.status})`)
  }
  return {
    ok: Boolean(json.ok),
    language: 'python',
    model: json.model,
    outcome: json.outcome,
    executedCode: json.executedCode || code,
    stdout: json.stdout ?? '',
    error: json.error,
  }
}

export async function runCloudGenerateImage(options: {
  prompt: string
  style?: string
  aspectRatio?: string
  seed?: number
}): Promise<GeneratedImageResponse> {
  const res = await fetch(CLOUD_AI_ENDPOINT, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      action: 'generate_image',
      prompt: options.prompt,
      style: options.style ?? 'auto',
      aspectRatio: options.aspectRatio ?? '1:1',
      ...(options.seed ? { seed: options.seed } : {}),
    }),
  })
  const json = await res.json().catch(() => ({})) as Partial<GeneratedImageResponse>
  if (!res.ok || !json.ok || !json.imageDataUrl) {
    throw new Error(json.error || `Image generation failed (${res.status})`)
  }
  return {
    ok: true,
    imageDataUrl: json.imageDataUrl,
    revisedPrompt: json.revisedPrompt || options.prompt,
    model: json.model,
    width: json.width,
    height: json.height,
    strategy: json.strategy,
  }
}

export async function runCloudEditImage(options: {
  imageDataUrl: string
  instruction: string
  aspectRatio?: string
  seed?: number
}): Promise<GeneratedImageResponse> {
  const res = await fetch(CLOUD_AI_ENDPOINT, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      action: 'edit_image',
      imageDataUrl: options.imageDataUrl,
      instruction: options.instruction,
      aspectRatio: options.aspectRatio ?? '1:1',
      ...(options.seed ? { seed: options.seed } : {}),
    }),
  })
  const json = await res.json().catch(() => ({})) as Partial<GeneratedImageResponse>
  if (!res.ok || !json.ok || !json.imageDataUrl) {
    throw new Error(json.error || `Image edit failed (${res.status})`)
  }
  return {
    ok: true,
    imageDataUrl: json.imageDataUrl,
    revisedPrompt: json.revisedPrompt || options.instruction,
    visionAnalysis: json.visionAnalysis,
    model: json.model,
    width: json.width,
    height: json.height,
    strategy: json.strategy,
  }
}

export async function runCloudDeepResearchStep(options: {
  stage: 'plan' | 'search_ground' | 'gap_check' | 'synthesize'
  topic: string
  language: 'ar' | 'en'
  depth?: 'fast' | 'deep' | 'ultra'
  context?: string
  conversationContext?: string
}): Promise<DeepResearchStepResponse> {
  const res = await fetch(CLOUD_AI_ENDPOINT, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      action: 'deep_research_step',
      stage: options.stage,
      topic: options.topic,
      language: options.language,
      depth: options.depth ?? 'deep',
      ...(options.context ? { context: options.context } : {}),
      ...(options.conversationContext ? { conversationContext: options.conversationContext } : {}),
    }),
  })
  const json = await res.json().catch(() => ({})) as Partial<DeepResearchStepResponse>
  if (!res.ok || !json.ok || !json.text) {
    throw new Error(json.error || `Deep research step failed (${res.status})`)
  }
  return {
    ok: true,
    stage: options.stage,
    model: json.model,
    provider: json.provider,
    text: json.text,
  }
}

export interface ExtractedMemoryCandidate {
  title: string
  content: string
  category: 'preference' | 'goal' | 'project' | 'style' | 'personal' | 'need'
}

export async function runCloudExtractMemories(
  transcript: string,
  existingMemories = '',
): Promise<ExtractedMemoryCandidate[]> {
  try {
    const res = await fetch(CLOUD_AI_ENDPOINT, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        action: 'extract_memories',
        transcript: transcript.slice(0, 4800),
        existingMemories: existingMemories.slice(0, 2200),
      }),
    })
    if (!res.ok) return []
    const json = await res.json().catch(() => ({})) as { ok?: boolean; items?: ExtractedMemoryCandidate[] }
    return Array.isArray(json.items) ? json.items : []
  } catch {
    return []
  }
}
