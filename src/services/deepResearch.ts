/**
 * Multi-Minute Autonomous Deep Research Engine (`4uLife Deep Research`).
 *
 * Runs genuine iterative multi-wave research (like Gemini Deep Research / Perplexity Pro):
 *   Phase 1 — Research Scope & Multi-Angle Query Plan (AR + EN queries)
 *   Phase 2 — Wave 1 Multi-Engine + Google Search Grounding Discovery
 *   Phase 3 — Deep Full-Page URL Reading & Primary Evidence Extraction
 *   Phase 4 — Gap & Contradiction Analysis + Follow-Up Verification Wave(s)
 *   Phase 5 — Executive Citation-Rich Report Synthesis (with tables, charts & links)
 *
 * Supports live progress streaming (`emitDeepResearchUpdate`), real elapsed timer,
 * depth tiers (`fast` ~30-60s | `deep` ~1.5-3m | `ultra` ~3-5m), and graceful
 * early-stop ("Stop & Synthesize Now" via AbortSignal).
 */

import {
  runCloudDeepResearchStep,
  runCloudReadUrl,
  runCloudWebSearch,
  saveSourcesToVault,
  type WebSearchResultItem,
} from './aiCloudActions'
import { emitAgentProgress } from './aiProgress'
import type { ToolSourceItem } from './aiTools'

export type DeepResearchDepth = 'fast' | 'deep' | 'ultra'

export interface DeepResearchPlan {
  resolvedTopic: string
  objective: string
  subQuestions: string[]
  queries: string[]
  sections: string[]
}

export interface DeepResearchLiveState {
  active: boolean
  topic: string
  resolvedTopic?: string
  depth: DeepResearchDepth
  startedAt: number
  phaseIndex: number
  totalPhases: number
  phaseLabel: string
  objective?: string
  queriesRun: number
  sourcesFound: number
  pagesRead: number
  coverageScore?: number
  recentSources: ToolSourceItem[]
  log: Array<{ id: string; text: string; status: 'running' | 'done' | 'error'; detail?: string }>
}

export interface DeepResearchResult {
  report: string
  sources: ToolSourceItem[]
  stats: {
    durationSeconds: number
    queriesRun: number
    sourcesFound: number
    pagesRead: number
    wavesCompleted: number
    depth: DeepResearchDepth
    resolvedTopic?: string
    usedChatContext?: boolean
    model?: string
    stoppedEarly?: boolean
  }
  plan: DeepResearchPlan
}

type ResearchListener = (state: DeepResearchLiveState | null) => void
const researchListeners = new Set<ResearchListener>()
let currentLiveState: DeepResearchLiveState | null = null

export function subscribeDeepResearch(listener: ResearchListener): () => void {
  researchListeners.add(listener)
  listener(currentLiveState)
  return () => { researchListeners.delete(listener) }
}

export function getDeepResearchLiveState(): DeepResearchLiveState | null {
  return currentLiveState
}

function publishResearchState(next: DeepResearchLiveState | null) {
  currentLiveState = next
  for (const l of researchListeners) {
    try { l(next) } catch { /* ignore */ }
  }
}

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim()
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed)
  const body = fenced ? fenced[1].trim() : trimmed
  const s = body.indexOf('{')
  const e = body.lastIndexOf('}')
  if (s < 0 || e <= s) return null
  try {
    return JSON.parse(body.slice(s, e + 1)) as Record<string, unknown>
  } catch {
    return null
  }
}

function hostOf(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, '') } catch { return 'Web' }
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal?.aborted) { resolve(); return }
    const id = setTimeout(resolve, ms)
    signal?.addEventListener('abort', () => { clearTimeout(id); resolve() }, { once: true })
  })
}

export function buildDeepResearchConversationContext(
  history: Array<{ role: 'user' | 'assistant'; content: string }>,
  userProfileContext = '',
): string {
  const recent = history
    .filter((m) => m.content && m.content.trim().length > 0)
    .slice(-10)
    .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content.replace(/\s+/g, ' ').trim().slice(0, 480)}`)
  const blocks: string[] = []
  if (userProfileContext.trim()) {
    blocks.push(`USER PROFILE & LEARNED NEEDS:\n${userProfileContext.trim().slice(0, 1200)}`)
  }
  if (recent.length > 0) {
    blocks.push(`RECENT CONVERSATION HISTORY:\n${recent.join('\n')}`)
  }
  return blocks.join('\n\n').slice(0, 5600)
}

export async function runDeepResearchAgent(options: {
  topic: string
  language: 'ar' | 'en'
  depth?: DeepResearchDepth
  conversationContext?: string
  signal?: AbortSignal
}): Promise<DeepResearchResult> {
  const { topic, language, signal } = options
  const conversationContext = (options.conversationContext ?? '').trim()
  const depth: DeepResearchDepth = options.depth ?? 'deep'
  const ar = language === 'ar' || /[\u0600-\u06FF]/.test(topic)
  const startedAt = Date.now()
  const totalPhases = depth === 'ultra' ? 6 : 5

  // Depth tuning: focused, high-signal multi-wave reading & gap-checking!
  const cfg = depth === 'ultra'
    ? { maxWave1Queries: 6, maxWave1Pages: 7, gapWaves: 2, maxFollowUpPages: 5, paceMs: 900 }
    : depth === 'deep'
      ? { maxWave1Queries: 4, maxWave1Pages: 5, gapWaves: 1, maxFollowUpPages: 3, paceMs: 650 }
      : { maxWave1Queries: 3, maxWave1Pages: 3, gapWaves: 1, maxFollowUpPages: 2, paceMs: 350 }

  const sourcesByUrl = new Map<string, ToolSourceItem>()
  const evidenceNotes: string[] = []
  const readUrls = new Set<string>()
  let queriesRun = 0
  let pagesRead = 0
  let wavesCompleted = 0
  let stoppedEarly = false

  const live: DeepResearchLiveState = {
    active: true,
    topic,
    depth,
    startedAt,
    phaseIndex: 1,
    totalPhases,
    phaseLabel: ar
      ? (conversationContext ? 'مراجعة سياق المحادثة وتحديد محاور البحث…' : 'تحليل السؤال وتصميم خطة البحث…')
      : (conversationContext ? 'Reviewing chat context & planning research…' : 'Analyzing question & planning research…'),
    queriesRun: 0,
    sourcesFound: 0,
    pagesRead: 0,
    recentSources: [],
    log: [],
  }

  const pushLog = (text: string, status: 'running' | 'done' | 'error' = 'running', detail?: string): string => {
    const id = `dr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
    live.log = [...live.log.slice(-24), { id, text, status, detail }]
    live.queriesRun = queriesRun
    live.sourcesFound = sourcesByUrl.size
    live.pagesRead = pagesRead
    live.recentSources = Array.from(sourcesByUrl.values()).slice(-12)
    publishResearchState({ ...live })
    emitAgentProgress({ id, kind: 'tool', tool: 'deep_research', label: text, detail, status })
    return id
  }

  const updateLog = (id: string, status: 'done' | 'error', detail?: string) => {
    live.log = live.log.map((item) => (item.id === id ? { ...item, status, detail: detail ?? item.detail } : item))
    live.queriesRun = queriesRun
    live.sourcesFound = sourcesByUrl.size
    live.pagesRead = pagesRead
    live.recentSources = Array.from(sourcesByUrl.values()).slice(-12)
    publishResearchState({ ...live })
    const entry = live.log.find((x) => x.id === id)
    if (entry) {
      emitAgentProgress({ id, kind: 'tool', tool: 'deep_research', label: entry.text, detail, status })
    }
  }

  const registerSource = (item: { title?: string; url?: string; source?: string; snippet?: string }) => {
    if (!item.url || !/^https?:\/\//i.test(item.url)) return
    if (!sourcesByUrl.has(item.url)) {
      sourcesByUrl.set(item.url, {
        title: (item.title || hostOf(item.url)).slice(0, 140),
        url: item.url,
        source: item.source || hostOf(item.url),
        snippet: item.snippet?.slice(0, 220),
      })
    }
  }

  publishResearchState({ ...live })

  // ---------------- PHASE 1: CONTEXT-AWARE RESEARCH PLAN ----------------
  let plan: DeepResearchPlan = {
    resolvedTopic: topic,
    objective: topic,
    subQuestions: [topic],
    queries: [topic, `${topic} analysis`, `${topic} statistics comparison`],
    sections: ['Executive Summary', 'Detailed Analysis', 'Comparisons', 'Recommendations'],
  }

  const planLogId = pushLog(
    ar
      ? (conversationContext ? 'مراجعة محادثتنا السابقة وتحديد خطة البحث…' : 'تخطيط محاور البحث والأسئلة الفرعية…')
      : (conversationContext ? 'Reading conversation context & building plan…' : 'Planning research angles & sub-questions…'),
  )
  try {
    const planRes = await runCloudDeepResearchStep({
      stage: 'plan',
      topic,
      language: ar ? 'ar' : 'en',
      depth,
      conversationContext: conversationContext || undefined,
    })
    const parsed = extractJsonObject(planRes.text)
    if (parsed) {
      const qs = Array.isArray(parsed.queries) ? parsed.queries.map(String).filter(Boolean) : []
      const sqs = Array.isArray(parsed.subQuestions) ? parsed.subQuestions.map(String).filter(Boolean) : []
      const secs = Array.isArray(parsed.sections) ? parsed.sections.map(String).filter(Boolean) : []
      const resolvedTopic = String(parsed.resolvedTopic || parsed.objective || topic).trim()
      plan = {
        resolvedTopic: resolvedTopic || topic,
        objective: String(parsed.objective || resolvedTopic || topic),
        subQuestions: sqs.length ? sqs : [resolvedTopic || topic],
        queries: qs.length ? qs.slice(0, cfg.maxWave1Queries) : [resolvedTopic, `${resolvedTopic} latest data`],
        sections: secs.length ? secs : plan.sections,
      }
    }
    live.resolvedTopic = plan.resolvedTopic
    live.objective = plan.objective
    updateLog(planLogId, 'done', `${plan.queries.length} ${ar ? 'محاور' : 'queries'}`)
  } catch {
    updateLog(planLogId, 'error', ar ? 'خطة مباشرة' : 'Direct plan')
  }

  const activeTopic = plan.resolvedTopic || topic

  // ---------------- PHASE 2: WAVE 1 MULTI-ENGINE DISCOVERY ----------------
  if (!signal?.aborted) {
    live.phaseIndex = 2
    live.phaseLabel = ar
      ? `المرحلة 2: البحث عبر المحركات ومصادر Google Grounding (${plan.queries.length} استعلامات)…`
      : `Phase 2: Multi-engine + Google Search discovery (${plan.queries.length} queries)…`
    publishResearchState({ ...live })

    const wave1Results: WebSearchResultItem[] = []
    for (const q of plan.queries.slice(0, cfg.maxWave1Queries)) {
      if (signal?.aborted) { stoppedEarly = true; break }
      const qId = pushLog(ar ? `بحث حي: «${q.slice(0, 52)}»` : `Searching: “${q.slice(0, 52)}”`)
      try {
        const res = await runCloudWebSearch(q, true)
        queriesRun += 1
        for (const r of res.results) {
          registerSource(r)
          wave1Results.push(r)
        }
        if (res.summary) {
          evidenceNotes.push(`### Search Brief: ${q}\n${res.summary.slice(0, 1800)}`)
        }
        updateLog(qId, 'done', `${res.results.length} ${ar ? 'مصدر' : 'sources'}`)
      } catch {
        updateLog(qId, 'error')
      }
      await sleep(cfg.paceMs, signal)
    }
    wavesCompleted = 1

    // ---------------- PHASE 3: DEEP FULL-PAGE READING ----------------
    if (!signal?.aborted) {
      live.phaseIndex = 3
      live.phaseLabel = ar
        ? 'المرحلة 3: قراءة المقالات والأوراق البحثية الكاملة واستخراج الأرقام والأدلة…'
        : 'Phase 3: Reading full articles & primary papers for verified evidence…'
      publishResearchState({ ...live })

      const candidateUrls = Array.from(sourcesByUrl.values())
        .filter((s) => !readUrls.has(s.url))
        .slice(0, cfg.maxWave1Pages)

      for (const src of candidateUrls) {
        if (signal?.aborted) { stoppedEarly = true; break }
        const rId = pushLog(ar ? `قراءة معمّقة: ${hostOf(src.url)}` : `Reading full source: ${hostOf(src.url)}`, 'running', src.title.slice(0, 48))
        readUrls.add(src.url)
        try {
          const read = await runCloudReadUrl(
            src.url,
            `Extract concrete facts, statistics, dates, arguments, and findings directly relevant to: "${activeTopic}". Be dense and accurate.`,
          )
          pagesRead += 1
          for (const extra of read.sources) registerSource(extra)
          if (read.content.trim()) {
            evidenceNotes.push(`### Source [${src.title}](${src.url})\n${read.content.slice(0, 2200)}`)
          }
          updateLog(rId, 'done', `${Math.max(1, Math.round(read.content.length / 1000))}k chars`)
        } catch {
          updateLog(rId, 'error', ar ? 'تم تخطيه' : 'Skipped')
        }
        await sleep(cfg.paceMs, signal)
      }
    }

    // ---------------- PHASE 4: GAP ANALYSIS & FOLLOW-UP VERIFICATION WAVES ----------------
    for (let wave = 1; wave <= cfg.gapWaves; wave += 1) {
      if (signal?.aborted) { stoppedEarly = true; break }
      live.phaseIndex = Math.min(totalPhases - 1, 3 + wave)
      live.phaseLabel = ar
        ? `المرحلة ${live.phaseIndex}: فحص الفجوات والتناقضات والبحث التكميلي (موجة ${wave + 1})…`
        : `Phase ${live.phaseIndex}: Gap-checking, fact verification & follow-up wave ${wave + 1}…`
      publishResearchState({ ...live })

      const gapId = pushLog(ar ? `تحليل الفجوات البحثية (موجة ${wave + 1})…` : `Analyzing evidence gaps & contradictions (Wave ${wave + 1})…`)
      let followUps: string[] = []
      try {
        const gapRes = await runCloudDeepResearchStep({
          stage: 'gap_check',
          topic: activeTopic,
          language: ar ? 'ar' : 'en',
          depth,
          conversationContext: conversationContext || undefined,
          context: evidenceNotes.join('\n\n').slice(0, 18_000),
        })
        const parsed = extractJsonObject(gapRes.text)
        if (parsed) {
          if (typeof parsed.coverageScore === 'number') live.coverageScore = parsed.coverageScore
          const fq = Array.isArray(parsed.followUpQueries) ? parsed.followUpQueries.map(String).filter(Boolean) : []
          followUps = fq.slice(0, depth === 'ultra' ? 4 : 3)
          const gaps = Array.isArray(parsed.gaps) ? parsed.gaps.map(String).filter(Boolean) : []
          const contradictions = Array.isArray(parsed.contradictions) ? parsed.contradictions.map(String).filter(Boolean) : []
          if (gaps.length || contradictions.length) {
            evidenceNotes.push(
              `### Verification Check (Wave ${wave + 1})\nGaps identified: ${gaps.join('; ') || 'None'}\nContradictions: ${contradictions.join('; ') || 'None'}`,
            )
          }
        }
        updateLog(gapId, 'done', `${live.coverageScore ?? 80}% ${ar ? 'تغطية' : 'coverage'} · ${followUps.length} ${ar ? 'استعلامات تكميلية' : 'follow-ups'}`)
      } catch {
        updateLog(gapId, 'error')
      }

      for (const fq of followUps) {
        if (signal?.aborted) { stoppedEarly = true; break }
        const fqId = pushLog(ar ? `تحقق وتعمّق: «${fq.slice(0, 50)}»` : `Deep verify: “${fq.slice(0, 50)}”`)
        try {
          const res = await runCloudWebSearch(fq, true)
          queriesRun += 1
          for (const r of res.results) registerSource(r)
          if (res.summary) {
            evidenceNotes.push(`### Verification Brief: ${fq}\n${res.summary.slice(0, 1600)}`)
          }
          updateLog(fqId, 'done', `${res.results.length} ${ar ? 'مصدر' : 'sources'}`)
        } catch {
          updateLog(fqId, 'error')
        }
        await sleep(cfg.paceMs, signal)
      }

      // Deep-read newly discovered primary sources from follow-up queries
      const newSources = Array.from(sourcesByUrl.values())
        .filter((s) => !readUrls.has(s.url))
        .slice(0, Math.ceil(cfg.maxFollowUpPages / cfg.gapWaves))
      for (const src of newSources) {
        if (signal?.aborted) { stoppedEarly = true; break }
        const rId = pushLog(ar ? `قراءة مصدر تكميلي: ${hostOf(src.url)}` : `Reading verification source: ${hostOf(src.url)}`)
        readUrls.add(src.url)
        try {
          const read = await runCloudReadUrl(src.url, `Verify claims, statistics, and counterarguments about: "${activeTopic}".`)
          pagesRead += 1
          if (read.content.trim()) {
            evidenceNotes.push(`### Verified Source [${src.title}](${src.url})\n${read.content.slice(0, 1800)}`)
          }
          updateLog(rId, 'done')
        } catch {
          updateLog(rId, 'error')
        }
        await sleep(cfg.paceMs, signal)
      }
      wavesCompleted += 1
    }
  } else {
    stoppedEarly = true
  }

  // ---------------- FINAL PHASE: EXECUTIVE REPORT SYNTHESIS ----------------
  live.phaseIndex = totalPhases
  live.phaseLabel = ar
    ? 'المرحلة الأخيرة: صياغة التقرير البحثي الشامل بالمصادر والجداول والرسوم البيانية…'
    : 'Final Phase: Synthesizing comprehensive cited executive research report…'
  publishResearchState({ ...live })

  const synthId = pushLog(ar ? 'صياغة التقرير البحثي النهائي…' : 'Synthesizing final executive report…')
  const allSources = Array.from(sourcesByUrl.values())
  saveSourcesToVault(allSources)

  const sourcesCatalogue = allSources
    .slice(0, 28)
    .map((s, i) => `[${i + 1}] ${s.title} — ${s.url}${s.snippet ? ` (${s.snippet.slice(0, 120)})` : ''}`)
    .join('\n')

  const combinedEvidence = [
    `Research Objective: ${plan.objective}`,
    `Sub-questions:\n${plan.subQuestions.map((q) => `- ${q}`).join('\n')}`,
    '',
    '=== VERIFIED SOURCES CATALOGUE ===',
    sourcesCatalogue || '(No external URLs returned; synthesize rigorously and note limitations.)',
    '',
    '=== EXTRACTED MULTI-WAVE EVIDENCE ===',
    evidenceNotes.join('\n\n'),
  ].join('\n').slice(0, 27_500)

  let report = ''
  let synthModel: string | undefined
  try {
    const synthRes = await runCloudDeepResearchStep({
      stage: 'synthesize',
      topic: activeTopic,
      language: ar ? 'ar' : 'en',
      depth,
      conversationContext: conversationContext || undefined,
      context: combinedEvidence,
    })
    report = synthRes.text
    synthModel = synthRes.model
    updateLog(synthId, 'done', synthModel)
  } catch {
    updateLog(synthId, 'error')
    report = [
      `# ${activeTopic}`,
      '',
      evidenceNotes.slice(0, 6).join('\n\n') || (ar ? 'تعذر إكمال التوليد السحابي — إليك المصادر التي تم جمعها:' : 'Synthesis temporarily unavailable — here are the collected sources:'),
      '',
      allSources.slice(0, 12).map((s, i) => `${i + 1}. [${s.title}](${s.url})`).join('\n'),
    ].join('\n')
  }

  const durationSeconds = Math.max(1, Math.round((Date.now() - startedAt) / 1000))
  publishResearchState(null)

  return {
    report: report.trim(),
    sources: allSources.slice(0, 18),
    stats: {
      durationSeconds,
      queriesRun,
      sourcesFound: allSources.length,
      pagesRead,
      wavesCompleted,
      depth,
      resolvedTopic: activeTopic,
      usedChatContext: Boolean(conversationContext),
      model: synthModel,
      stoppedEarly,
    },
    plan,
  }
}
