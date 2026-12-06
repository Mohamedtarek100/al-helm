import { CLOUD_AI_ENDPOINT } from './aiCloudActions'
import { todayKey } from './date'
import type { TaskCategory, TaskPriority } from '../types'

export type BoardPaper = 'white' | 'cream' | 'dots' | 'grid' | 'lined' | 'dark'
export type BoardTool =
  | 'pen'
  | 'marker'
  | 'highlighter'
  | 'eraser'
  | 'line'
  | 'arrow'
  | 'rect'
  | 'circle'
  | 'diamond'
  | 'text'
  | 'sticky'
  | 'select'
  | 'pan'

export interface BoardPoint {
  x: number
  y: number
}

export interface BoardStroke {
  id: string
  tool: 'pen' | 'marker' | 'highlighter'
  color: string
  size: number
  opacity: number
  points: BoardPoint[]
}

export interface BoardShape {
  id: string
  kind: 'line' | 'arrow' | 'rect' | 'circle' | 'diamond'
  color: string
  size: number
  fill?: string
  x1: number
  y1: number
  x2: number
  y2: number
}

export interface BoardTextNode {
  id: string
  x: number
  y: number
  text: string
  color: string
  fontSize: number
  bold?: boolean
}

export interface BoardStickyNode {
  id: string
  x: number
  y: number
  width: number
  height: number
  text: string
  bg: string
}

export interface WhiteboardDoc {
  id: string
  title: string
  paper: BoardPaper
  width: number
  height: number
  strokes: BoardStroke[]
  shapes: BoardShape[]
  texts: BoardTextNode[]
  stickies: BoardStickyNode[]
  updatedAt: string
}

export interface SmartBoardTaskCandidate {
  id: string
  title: string
  priority: TaskPriority
  dueDate: string
  category: TaskCategory
  selected: boolean
}

export interface SmartBoardAiResult {
  title: string
  cleanedText: string
  sections: Array<{ heading: string; bullets: string[] }>
  tasks: SmartBoardTaskCandidate[]
  source: 'cloud-vision' | 'offline-local'
  model?: string
}

const BOARDS_STORAGE_KEY = 'alhelm.v23.smartWhiteboards.v1'
export const BOARD_W = 1920
export const BOARD_H = 1280

export const STICKY_COLORS = ['#FEF08A', '#FBCFE8', '#BAE6FD', '#BBF7D0', '#DDD6FE']
export const BOARD_INK_PALETTE = [
  '#0F172A',
  '#2563EB',
  '#DC2626',
  '#059669',
  '#D97706',
  '#7C3AED',
  '#DB2777',
  '#0891B2',
  '#64748B',
  '#FFFFFF',
]

export function makeBoardId(prefix = 'wb'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`
}

export function createEmptyBoard(title = 'Smart Board', paper: BoardPaper = 'dots'): WhiteboardDoc {
  return {
    id: makeBoardId('board'),
    title,
    paper,
    width: BOARD_W,
    height: BOARD_H,
    strokes: [],
    shapes: [],
    texts: [],
    stickies: [],
    updatedAt: new Date().toISOString(),
  }
}

export function loadBoards(defaultTitle: string): { activeId: string; boards: WhiteboardDoc[] } {
  try {
    const raw = localStorage.getItem(BOARDS_STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as { activeId?: string; boards?: WhiteboardDoc[] }
      if (Array.isArray(parsed.boards) && parsed.boards.length > 0) {
        const valid = parsed.boards.filter((b) => b && typeof b.id === 'string')
        if (valid.length > 0) {
          const activeId = parsed.activeId && valid.some((b) => b.id === parsed.activeId)
            ? parsed.activeId
            : valid[0].id
          return { activeId, boards: valid }
        }
      }
    }
  } catch { /* ignore corrupted cache */ }
  const initial = createEmptyBoard(defaultTitle, 'dots')
  return { activeId: initial.id, boards: [initial] }
}

export function saveBoards(activeId: string, boards: WhiteboardDoc[]): void {
  try {
    localStorage.setItem(BOARDS_STORAGE_KEY, JSON.stringify({ activeId, boards: boards.slice(0, 24) }))
  } catch { /* quota */ }
}

/**
 * Pure offline extractor: reads typed text nodes & sticky notes on the board,
 * tidies bullets/headings, and pulls actionable lines as task candidates even
 * with zero internet connection.
 */
export function extractBoardContentOffline(doc: WhiteboardDoc, en: boolean): SmartBoardAiResult {
  const rawLines: string[] = []
  for (const t of doc.texts) {
    if (t.text.trim()) rawLines.push(...t.text.split(/\r?\n/))
  }
  for (const s of doc.stickies) {
    if (s.text.trim()) rawLines.push(...s.text.split(/\r?\n/))
  }

  const cleanedLines = rawLines
    .map((line) => line.replace(/^[\s•\-*✓[\]0-9.)]+/, '').trim())
    .filter((line) => line.length >= 2)

  const uniqueLines = Array.from(new Set(cleanedLines))
  const today = todayKey()
  const tasks: SmartBoardTaskCandidate[] = uniqueLines.slice(0, 12).map((line, i) => ({
    id: `btask_${i}_${Date.now()}`,
    title: line.slice(0, 120),
    priority: /urgent|asap|مهم|عاجل|ضروري|!/i.test(line) ? 'high' : 'medium',
    dueDate: today,
    category: 'study',
    selected: true,
  }))

  const cleanedText = uniqueLines.length > 0
    ? uniqueLines.map((l) => `• ${l}`).join('\n')
    : (en
        ? 'No typed notes found offline. Connect to the internet to transcribe handwritten strokes with AI Vision.'
        : 'لا توجد نصوص مكتوبة أوفلاين. وصّل الإنترنت علشان الذكاء الاصطناعي يقرأ خط إيدك على السبورة ويرتبه.')

  return {
    title: doc.title || (en ? 'Organized Board Notes' : 'ملاحظات السبورة المرتبة'),
    cleanedText,
    sections: uniqueLines.length > 0
      ? [{ heading: doc.title || (en ? 'Key Points' : 'النقاط الرئيسية'), bullets: uniqueLines }]
      : [],
    tasks,
    source: 'offline-local',
  }
}

function parseJsonFromAiText(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim()
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed)
  const candidate = fenced ? fenced[1].trim() : trimmed
  const start = candidate.indexOf('{')
  const end = candidate.lastIndexOf('}')
  if (start < 0 || end <= start) return null
  try {
    return JSON.parse(candidate.slice(start, end + 1)) as Record<string, unknown>
  } catch {
    return null
  }
}

/**
 * Sends a snapshot of the whiteboard + typed text/stickies to 4uLife's live
 * Cloud Gemini Vision gateway so the user's Arabic or English handwriting is
 * transcribed, corrected, structured cleanly, and turned into actionable tasks!
 */
export async function analyzeWhiteboardWithAi(options: {
  imageDataUrl: string
  doc: WhiteboardDoc
  mode: 'clean' | 'tasks' | 'summarize'
  language: 'ar' | 'en'
}): Promise<SmartBoardAiResult> {
  const { imageDataUrl, doc, mode, language } = options
  const en = language === 'en'

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return extractBoardContentOffline(doc, en)
  }

  const typedContext = [
    ...doc.texts.map((t) => `[Text] ${t.text}`),
    ...doc.stickies.map((s) => `[Sticky] ${s.text}`),
  ].join('\n').trim()

  const today = todayKey()
  const instruction = [
    'You are 4uLife Smart Whiteboard AI.',
    'Carefully read ALL handwritten text (Arabic, Egyptian Arabic, and/or English), diagrams, arrows, sticky notes, and typed notes in the whiteboard image.',
    mode === 'tasks'
      ? 'Focus strongly on extracting EVERY concrete actionable task, deadline, study goal, or business item.'
      : 'Focus on transcribing the handwriting accurately, fixing spelling/grammar, organizing ideas into clear headings and crisp bullets, AND extracting any actionable tasks.',
    `Reply STRICTLY as valid JSON matching this schema (no extra commentary outside JSON):`,
    `{`,
    `  "title": "Short clean title in the same language as the board (${en ? 'English' : 'Arabic'})",`,
    `  "cleanedText": "Clean, polished, well-formatted summary/notes in Markdown bullets",`,
    `  "sections": [{ "heading": "Section title", "bullets": ["Clean point 1", "Clean point 2"] }],`,
    `  "tasks": [{ "title": "Actionable task title", "priority": "urgent|high|medium|low", "dueDate": "${today}", "category": "study|homework|revision|practice|art|other" }]`,
    `}`,
    typedContext ? `\nAlso include these typed notes on the board:\n${typedContext}` : '',
  ].join('\n')

  try {
    const res = await fetch(CLOUD_AI_ENDPOINT, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: instruction },
              { type: 'image_url', image_url: { url: imageDataUrl } },
            ],
          },
        ],
      }),
    })

    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const data = await res.json() as {
      model?: string
      choices?: Array<{ message?: { content?: string } }>
    }
    const text = String(data.choices?.[0]?.message?.content ?? '').trim()
    const parsed = parseJsonFromAiText(text)
    if (!parsed) {
      return {
        title: doc.title || (en ? 'Smart Organized Notes' : 'ملاحظات مرتبة بالذكاء الاصطناعي'),
        cleanedText: text || extractBoardContentOffline(doc, en).cleanedText,
        sections: text ? [{ heading: en ? 'Organized Notes' : 'الكلام المرتب', bullets: text.split(/\n+/).filter(Boolean).slice(0, 12) }] : [],
        tasks: extractBoardContentOffline(doc, en).tasks,
        source: 'cloud-vision',
        model: data.model,
      }
    }

    const rawSections = Array.isArray(parsed.sections) ? parsed.sections : []
    const sections = rawSections
      .filter((s): s is { heading?: unknown; bullets?: unknown } => Boolean(s && typeof s === 'object'))
      .map((s) => ({
        heading: String(s.heading ?? '').trim() || (en ? 'Notes' : 'نقاط'),
        bullets: Array.isArray(s.bullets) ? s.bullets.map((b) => String(b).trim()).filter(Boolean) : [],
      }))
      .filter((s) => s.bullets.length > 0)

    const validPriorities = new Set<TaskPriority>(['urgent', 'high', 'medium', 'low'])
    const validCategories = new Set<TaskCategory>(['study', 'homework', 'revision', 'practice', 'art', 'other'])
    const rawTasks = Array.isArray(parsed.tasks) ? parsed.tasks : []
    const tasks: SmartBoardTaskCandidate[] = rawTasks
      .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === 'object' && String(t.title ?? '').trim()))
      .slice(0, 15)
      .map((t, idx) => {
        const pr = String(t.priority ?? 'medium') as TaskPriority
        const cat = String(t.category ?? 'study') as TaskCategory
        const due = typeof t.dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(t.dueDate) ? t.dueDate : today
        return {
          id: `aitask_${idx}_${Date.now()}`,
          title: String(t.title).trim().slice(0, 120),
          priority: validPriorities.has(pr) ? pr : 'medium',
          dueDate: due,
          category: validCategories.has(cat) ? cat : 'study',
          selected: true,
        }
      })

    return {
      title: String(parsed.title ?? doc.title ?? (en ? 'Organized Board' : 'سبورة مرتبة')).trim(),
      cleanedText: String(parsed.cleanedText ?? '').trim() || sections.map((s) => `## ${s.heading}\n${s.bullets.map((b) => `- ${b}`).join('\n')}`).join('\n\n'),
      sections,
      tasks,
      source: 'cloud-vision',
      model: data.model,
    }
  } catch {
    return extractBoardContentOffline(doc, en)
  }
}
