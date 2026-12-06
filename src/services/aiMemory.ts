/**
 * Personal Trainable AI Brain & Bilingual (Arabic + English) RAG Engine for 4uLife.
 *
 * Lets the user genuinely train their AI over time on:
 *  - `fact`: personal facts, preferences, coding style, goals, rules ("اتعلم إن ...")
 *  - `qa`:   question → exact ideal answer pairs & inline reply corrections ("✏️ علّمني الرد الصح")
 *  - `skill`: custom taught commands & macros ("لما أقولك روتين الشغل اعمل ...")
 *  - `doc`:  ingested PDFs, lectures, notes, codebases automatically chunked & indexed for RAG
 *
 * Retrieval uses Arabic-normalized tokenization + BM25-style IDF weighting + character
 * trigram overlap so morphological variants & mixed Arabic/English queries match accurately.
 * Automatically injected into EVERY AI provider (Cloud, Groq, Gemini, Wllama, WebLLM, etc.)
 * AND powers instant offline responses!
 */

import { normalizeArabic } from './aiNlu'

export type BrainItemKind = 'fact' | 'qa' | 'skill' | 'doc'

export interface AiBrainItem {
  id: string
  kind: BrainItemKind
  /** Question (for qa), trigger phrase (for skill), document title (for doc), or topic (for fact). */
  title: string
  /** Trained answer, fact text, macro command string, or document chunk body. */
  content: string
  tags: string[]
  createdAt: string
  hits: number
}

const STORAGE_KEY = 'alhelm.v1.aiBrain.v1'
const MAX_ITEMS = 450

const STOP_WORDS = new Set([
  'the', 'is', 'at', 'of', 'on', 'and', 'or', 'to', 'in', 'a', 'an', 'for', 'with', 'that', 'this', 'my', 'me', 'you',
  'في', 'من', 'علي', 'الى', 'عن', 'ان', 'هو', 'هي', 'ده', 'دي', 'اللي', 'اللى', 'ما', 'لا', 'يا', 'مع', 'كل', 'انا', 'انت',
])

const listeners = new Set<() => void>()

function emit(): void {
  listeners.forEach((fn) => fn())
}

export function subscribeAiBrain(fn: () => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export function listBrainItems(): AiBrainItem[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (x): x is AiBrainItem =>
        Boolean(x)
        && typeof x === 'object'
        && typeof x.id === 'string'
        && typeof x.title === 'string'
        && typeof x.content === 'string',
    )
  } catch {
    return []
  }
}

function saveBrainItems(items: AiBrainItem[]): void {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items.slice(0, MAX_ITEMS)))
    } catch {
      // If quota tight, trim oldest doc chunks first
      try {
        const trimmed = items.filter((i, idx) => i.kind !== 'doc' || idx < 120).slice(0, 220)
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed))
      } catch { /* ignore */ }
    }
  }
  emit()
}

function tokenize(text: string): string[] {
  const clean = normalizeArabic(text)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_]+/gu, ' ')
    .trim()
  if (!clean) return []
  return clean
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w))
}

function trigrams(text: string): Set<string> {
  const clean = normalizeArabic(text).toLowerCase().replace(/\s+/g, ' ').trim()
  const out = new Set<string>()
  if (clean.length < 3) {
    if (clean) out.add(clean)
    return out
  }
  for (let i = 0; i <= clean.length - 3 && out.size < 160; i += 1) {
    out.add(clean.slice(i, i + 3))
  }
  return out
}

export function addBrainFact(fact: string, title?: string, tags: string[] = []): AiBrainItem {
  const clean = fact.trim()
  if (!clean) throw new Error('Fact content is required.')
  const items = listBrainItems()
  const item: AiBrainItem = {
    id: `br_fact_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    kind: 'fact',
    title: (title?.trim() || clean.slice(0, 56)),
    content: clean.slice(0, 1200),
    tags,
    createdAt: new Date().toISOString(),
    hits: 0,
  }
  saveBrainItems([item, ...items])
  return item
}

export function addBrainQa(question: string, answer: string, tags: string[] = []): AiBrainItem {
  const q = question.trim()
  const a = answer.trim()
  if (!q || !a) throw new Error('Both question and trained answer are required.')
  const items = listBrainItems()
  const normQ = normalizeArabic(q).toLowerCase()
  const existingIdx = items.findIndex((i) => i.kind === 'qa' && normalizeArabic(i.title).toLowerCase() === normQ)
  const item: AiBrainItem = {
    id: existingIdx >= 0 ? items[existingIdx].id : `br_qa_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    kind: 'qa',
    title: q.slice(0, 300),
    content: a.slice(0, 3000),
    tags,
    createdAt: new Date().toISOString(),
    hits: existingIdx >= 0 ? items[existingIdx].hits : 0,
  }
  const next = existingIdx >= 0
    ? items.map((x, idx) => (idx === existingIdx ? item : x))
    : [item, ...items]
  saveBrainItems(next)
  return item
}

export function addBrainSkill(trigger: string, actionCommand: string): AiBrainItem {
  const tr = trigger.trim()
  const act = actionCommand.trim()
  if (!tr || !act) throw new Error('Both trigger phrase and action command are required.')
  const items = listBrainItems()
  const normT = normalizeArabic(tr).toLowerCase()
  const existingIdx = items.findIndex((i) => i.kind === 'skill' && normalizeArabic(i.title).toLowerCase() === normT)
  const item: AiBrainItem = {
    id: existingIdx >= 0 ? items[existingIdx].id : `br_skill_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    kind: 'skill',
    title: tr.slice(0, 120),
    content: act.slice(0, 1500),
    tags: ['custom-skill'],
    createdAt: new Date().toISOString(),
    hits: existingIdx >= 0 ? items[existingIdx].hits : 0,
  }
  const next = existingIdx >= 0
    ? items.map((x, idx) => (idx === existingIdx ? item : x))
    : [item, ...items]
  saveBrainItems(next)
  return item
}

/**
 * Splits a study document, PDF text, lecture, or code file into searchable RAG chunks
 * and indexes them into your Personal AI Brain.
 */
export function ingestDocumentIntoBrain(docName: string, rawText: string): { chunksAdded: number; docName: string } {
  const cleanName = docName.trim() || 'Study Note'
  const text = rawText.replace(/\r\n/g, '\n').trim()
  if (!text) return { chunksAdded: 0, docName: cleanName }

  const chunkSize = 620
  const overlap = 90
  const chunks: string[] = []
  let start = 0
  while (start < text.length && chunks.length < 36) {
    const end = Math.min(text.length, start + chunkSize)
    const slice = text.slice(start, end).trim()
    if (slice.length >= 20) chunks.push(slice)
    if (end >= text.length) break
    start = end - overlap
  }

  const now = new Date().toISOString()
  const existing = listBrainItems().filter((i) => !(i.kind === 'doc' && i.tags.includes(cleanName)))
  const created: AiBrainItem[] = chunks.map((body, idx) => ({
    id: `br_doc_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
    kind: 'doc',
    title: `${cleanName} #${idx + 1}`,
    content: body,
    tags: [cleanName],
    createdAt: now,
    hits: 0,
  }))
  saveBrainItems([...created, ...existing])
  return { chunksAdded: created.length, docName: cleanName }
}

export function deleteBrainItem(id: string): void {
  saveBrainItems(listBrainItems().filter((i) => i.id !== id))
}

export function clearAiBrain(): number {
  const count = listBrainItems().length
  saveBrainItems([])
  return count
}

export function getBrainStats() {
  const items = listBrainItems()
  return {
    total: items.length,
    facts: items.filter((i) => i.kind === 'fact').length,
    qa: items.filter((i) => i.kind === 'qa').length,
    skills: items.filter((i) => i.kind === 'skill').length,
    docs: items.filter((i) => i.kind === 'doc').length,
  }
}

/**
 * Matches a custom user-taught skill trigger ("لما أقولك روتين الشغل اعمل ...").
 */
export function matchTrainedSkill(userText: string): AiBrainItem | null {
  const norm = normalizeArabic(userText).toLowerCase().trim()
  if (!norm) return null
  const skills = listBrainItems().filter((i) => i.kind === 'skill')
  for (const sk of skills) {
    const tr = normalizeArabic(sk.title).toLowerCase().trim()
    if (!tr) continue
    if (norm === tr || norm.includes(tr)) {
      return sk
    }
  }
  return null
}

/**
 * Bilingual Arabic/English BM25-inspired + character-trigram semantic search across your trained AI Brain.
 */
export function searchAiBrain(query: string, limit = 5): Array<{ item: AiBrainItem; score: number }> {
  const items = listBrainItems()
  if (items.length === 0) return []
  const qTokens = tokenize(query)
  const qNorm = normalizeArabic(query).toLowerCase().trim()
  const qTri = trigrams(query)
  if (qTokens.length === 0 && !qNorm) return []

  // Compute IDF across items for query tokens
  const df = new Map<string, number>()
  const docTokenLists = items.map((item) => {
    const toks = tokenize(`${item.title} ${item.content} ${item.tags.join(' ')}`)
    const uniq = new Set(toks)
    uniq.forEach((t) => df.set(t, (df.get(t) ?? 0) + 1))
    return { item, toks, uniq }
  })

  const N = items.length
  const scored: Array<{ item: AiBrainItem; score: number }> = []

  for (const { item, uniq } of docTokenLists) {
    const titleNorm = normalizeArabic(item.title).toLowerCase()
    const fullNorm = normalizeArabic(`${item.title} ${item.content}`).toLowerCase()
    let score = 0

    // Exact / strong substring match on Q&A title or trigger
    if (item.kind === 'qa' && (titleNorm === qNorm || (qNorm.length >= 6 && titleNorm.includes(qNorm)) || (titleNorm.length >= 6 && qNorm.includes(titleNorm)))) {
      score += 12
    } else if (qNorm.length >= 4 && fullNorm.includes(qNorm)) {
      score += 4.5
    }

    // BM25-style IDF token score
    for (const qt of qTokens) {
      if (uniq.has(qt)) {
        const freq = df.get(qt) ?? 1
        const idf = Math.log(1 + (N - freq + 0.5) / (freq + 0.5)) + 1
        score += idf * 1.4
      } else {
        // Prefix/root partial match for Arabic morphology (e.g. خوارزميات / الخوارزميات)
        for (const dt of uniq) {
          if (qt.length >= 4 && dt.length >= 4 && (dt.includes(qt) || qt.includes(dt))) {
            score += 0.9
            break
          }
        }
      }
    }

    // Character trigram overlap for fuzzy/Arabic inflection match
    if (qTri.size > 0) {
      const dTri = trigrams(`${item.title} ${item.content.slice(0, 260)}`)
      let overlap = 0
      qTri.forEach((tri) => { if (dTri.has(tri)) overlap += 1 })
      score += (overlap / Math.max(1, qTri.size)) * 3.2
    }

    if (score >= 1.6) {
      scored.push({ item, score })
    }
  }

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
}

/**
 * Builds a concise RAG context snippet of the user's top personal facts & query-relevant
 * trained memories/Q&As/documents to inject into EVERY LLM call.
 */
export function buildTrainedMemoryContext(query: string, maxChars = 900): string {
  const all = listBrainItems()
  if (all.length === 0) return ''

  const lines: string[] = []
  // Always include up to 4 core personal facts
  const facts = all.filter((i) => i.kind === 'fact').slice(0, 4)
  for (const f of facts) {
    lines.push(`[User Fact] ${f.content}`)
  }

  // Add top query-relevant Q&As, Skills, and Document chunks via RAG
  const hits = searchAiBrain(query, 4)
  const seen = new Set(facts.map((f) => f.id))
  for (const { item } of hits) {
    if (seen.has(item.id)) continue
    seen.add(item.id)
    if (item.kind === 'qa') {
      lines.push(`[Trained Q&A] Q: ${item.title} => A: ${item.content}`)
    } else if (item.kind === 'skill') {
      lines.push(`[Trained Skill] "${item.title}" => ${item.content}`)
    } else if (item.kind === 'doc') {
      lines.push(`[Trained Doc: ${item.title}] ${item.content.slice(0, 260)}`)
    } else {
      lines.push(`[User Fact] ${item.content}`)
    }
  }

  if (lines.length === 0) return ''
  return lines.join('\n').slice(0, maxChars)
}

export function exportAiBrainJson(): string {
  return JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), items: listBrainItems() }, null, 2)
}

export function importAiBrainJson(raw: string): number {
  const parsed = JSON.parse(raw) as { items?: unknown }
  const arr = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.items) ? parsed.items : []
  const valid = arr.filter(
    (x): x is AiBrainItem =>
      Boolean(x)
      && typeof x === 'object'
      && typeof (x as AiBrainItem).title === 'string'
      && typeof (x as AiBrainItem).content === 'string',
  )
  const existing = listBrainItems()
  const existingIds = new Set(existing.map((e) => e.id))
  const merged = [
    ...valid.map((v, idx) => ({
      id: v.id && !existingIds.has(v.id) ? v.id : `br_imp_${Date.now()}_${idx}`,
      kind: (['fact', 'qa', 'skill', 'doc'].includes(v.kind) ? v.kind : 'fact') as BrainItemKind,
      title: v.title.slice(0, 300),
      content: v.content.slice(0, 3000),
      tags: Array.isArray(v.tags) ? v.tags.map(String) : [],
      createdAt: v.createdAt || new Date().toISOString(),
      hits: Number(v.hits) || 0,
    })),
    ...existing,
  ]
  saveBrainItems(merged)
  return valid.length
}
