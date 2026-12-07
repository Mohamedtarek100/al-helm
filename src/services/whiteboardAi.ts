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

export type SmartBoardAiMode =
  | 'clean'
  | 'tasks'
  | 'summarize'
  | 'mindmap'
  | 'solve'
  | 'brainstorm'
  | 'custom'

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
  taskAdded?: boolean
}

export interface BoardStickyNode {
  id: string
  x: number
  y: number
  width: number
  height: number
  text: string
  bg: string
  taskAdded?: boolean
}

export interface BoardImageNode {
  id: string
  x: number
  y: number
  width: number
  height: number
  dataUrl: string
  label?: string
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
  images?: BoardImageNode[]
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

export interface SmartBoardDiagramPlan {
  center: string
  branches: Array<{ heading: string; bullets: string[] }>
}

export interface SmartBoardAiResult {
  title: string
  cleanedText: string
  solution?: string
  sections: Array<{ heading: string; bullets: string[] }>
  diagram?: SmartBoardDiagramPlan
  tasks: SmartBoardTaskCandidate[]
  source: 'cloud-vision' | 'offline-local'
  mode?: SmartBoardAiMode
  model?: string
}

export interface BoardBounds {
  minX: number
  minY: number
  maxX: number
  maxY: number
  width: number
  height: number
  empty: boolean
}

const BOARDS_STORAGE_KEY = 'alhelm.v23.smartWhiteboards.v1'
export const BOARD_W = 1920
export const BOARD_H = 1280

export const STICKY_COLORS = ['#FEF08A', '#FBCFE8', '#BAE6FD', '#BBF7D0', '#DDD6FE', '#FED7AA']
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
    images: [],
    updatedAt: new Date().toISOString(),
  }
}

export function loadBoards(defaultTitle: string): { activeId: string; boards: WhiteboardDoc[] } {
  try {
    const raw = localStorage.getItem(BOARDS_STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as { activeId?: string; boards?: WhiteboardDoc[] }
      if (Array.isArray(parsed.boards) && parsed.boards.length > 0) {
        const valid = parsed.boards
          .filter((b) => b && typeof b.id === 'string')
          .map((b) => ({
            ...b,
            strokes: Array.isArray(b.strokes) ? b.strokes : [],
            shapes: Array.isArray(b.shapes) ? b.shapes : [],
            texts: Array.isArray(b.texts) ? b.texts : [],
            stickies: Array.isArray(b.stickies) ? b.stickies : [],
            images: Array.isArray(b.images) ? b.images : [],
          }))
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

/** Inserts an AI-generated or uploaded image straight onto the active Smart Whiteboard. */
export function appendImageToActiveBoard(dataUrl: string, label = 'AI Visual'): string {
  const loaded = loadBoards('Smart Board 1')
  const active = loaded.boards.find((b) => b.id === loaded.activeId) ?? loaded.boards[0]
  const bounds = computeBoardContentBounds(active)
  const x = bounds.empty ? 160 : Math.round(bounds.maxX + 60)
  const y = bounds.empty ? 140 : Math.round(bounds.minY)
  const imgNode: BoardImageNode = {
    id: makeBoardId('img'),
    x,
    y,
    width: 420,
    height: 420,
    dataUrl,
    label,
  }
  const updated: WhiteboardDoc = {
    ...active,
    images: [...(active.images ?? []), imgNode],
    updatedAt: new Date().toISOString(),
  }
  const nextBoards = loaded.boards.map((b) => (b.id === active.id ? updated : b))
  saveBoards(active.id, nextBoards)
  return active.id
}

/** Computes the exact infinite world-space bounding box of all elements on the board. */
export function computeBoardContentBounds(doc: WhiteboardDoc): BoardBounds {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity

  const include = (x: number, y: number) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return
    if (x < minX) minX = x
    if (y < minY) minY = y
    if (x > maxX) maxX = x
    if (y > maxY) maxY = y
  }

  for (const s of doc.strokes) {
    const pad = Math.max(8, s.size)
    for (const p of s.points) {
      include(p.x - pad, p.y - pad)
      include(p.x + pad, p.y + pad)
    }
  }
  for (const sh of doc.shapes) {
    include(Math.min(sh.x1, sh.x2) - 12, Math.min(sh.y1, sh.y2) - 12)
    include(Math.max(sh.x1, sh.x2) + 12, Math.max(sh.y1, sh.y2) + 12)
  }
  for (const st of doc.stickies) {
    include(st.x, st.y)
    include(st.x + st.width, st.y + st.height)
  }
  for (const tx of doc.texts) {
    include(tx.x, tx.y)
    const lines = Math.max(1, tx.text.split(/\r?\n/).length)
    const estW = Math.min(640, Math.max(180, tx.text.length * (tx.fontSize * 0.55)))
    include(tx.x + estW, tx.y + lines * tx.fontSize * 1.45 + 24)
  }
  for (const im of doc.images ?? []) {
    include(im.x, im.y)
    include(im.x + im.width, im.y + im.height)
  }

  if (!Number.isFinite(minX) || !Number.isFinite(minY)) {
    return { minX: 0, minY: 0, maxX: 900, maxY: 600, width: 900, height: 600, empty: true }
  }
  return {
    minX,
    minY,
    maxX,
    maxY,
    width: Math.max(120, maxX - minX),
    height: Math.max(120, maxY - minY),
    empty: false,
  }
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
    diagram: uniqueLines.length > 0
      ? {
          center: doc.title || (en ? 'Main Topic' : 'الموضوع الرئيسي'),
          branches: uniqueLines.slice(0, 6).map((l) => ({ heading: l.slice(0, 48), bullets: [l] })),
        }
      : undefined,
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
 * High-IQ Multimodal Smart Whiteboard Brain powered by Gemini 4 Hydrogen / 3.8 Flash Vision.
 * Reads tightly-cropped high-contrast mobile/desktop handwriting (Arabic, Egyptian Arabic, English),
 * equations, code, flowcharts, and sticky notes — and outputs structured cards, radial mind maps,
 * step-by-step solutions, brainstorm branches, and ready-to-import app tasks!
 */
export async function analyzeWhiteboardWithAi(options: {
  imageDataUrl?: string
  doc: WhiteboardDoc
  mode: SmartBoardAiMode
  language: 'ar' | 'en'
  customPrompt?: string
}): Promise<SmartBoardAiResult> {
  const { imageDataUrl, doc, mode, language, customPrompt } = options
  const en = language === 'en'

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return extractBoardContentOffline(doc, en)
  }

  const typedContext = [
    ...doc.texts.map((t) => `[Text] ${t.text}`),
    ...doc.stickies.map((s) => `[Sticky] ${s.text}`),
  ].join('\n').trim()

  const today = todayKey()
  const modeDirectives: Record<SmartBoardAiMode, string> = {
    clean: 'MODE = SMART VISION OCR & AUTO-ORGANIZE: Decipher ALL handwritten Arabic/Egyptian/English words accurately (even messy finger handwriting on a phone!), correct spelling/grammar, organize everything into crisp themed sections with clear bullets, AND extract any actionable tasks.',
    tasks: 'MODE = ACTIONABLE TASK & OKR EXTRACTION: Extract EVERY single actionable task, study deliverable, reminder, deadline, or company goal from the handwriting and notes, with realistic priorities and due dates.',
    summarize: 'MODE = EXECUTIVE SUMMARY: Synthesize all board content into a sharp executive brief with key insights, structured sections, and next steps.',
    mindmap: 'MODE = MIND MAP & DIAGRAM ARCHITECT: Design a comprehensive, crystal-clear visual mind map (`diagram`) with a central core concept (`center`) and 4-6 distinct, insightful branches (`branches`), each with 2-4 crisp bullet points ready to render as connected colored cards on the canvas!',
    solve: 'MODE = PROBLEM SOLVER & TUTOR: Read the handwritten/typed math equation, CS algorithm, code bug, physics problem, or business case on the board. Solve it rigorously step-by-step inside `solution`, verify the final answer, and also put concise takeaway cards in `sections`.',
    brainstorm: 'MODE = CREATIVE BRAINSTORM EXPANSION: Read the existing ideas on the board and expand them with 5-6 fresh, high-value strategic angles, missing ideas, risks, and bold creative branches inside `diagram` and `sections`.',
    custom: `MODE = CUSTOM USER REQUEST: Follow the user's exact instruction on this whiteboard: "${customPrompt || ''}". Populate sections, diagram (if visual layout/mind map helps), solution (if solving/explaining), and tasks (if action items are relevant).`,
  }

  const instruction = [
    'You are 4uLife Principal Multimodal Smart Whiteboard AI (Gemini 4 Vision caliber).',
    'Inspect the whiteboard image (handwritten Arabic, Egyptian Arabic, English, math formulas, arrows, boxes, sketches) AND the typed board context below.',
    modeDirectives[mode],
    customPrompt && mode !== 'custom' ? `Additional user instruction: ${customPrompt}` : '',
    `Respond in ${en ? 'English' : 'natural, sharp Arabic (matching the user’s language on the board; keep code/technical terms in English)'}.`,
    'Reply STRICTLY as valid JSON matching this schema (NO text outside JSON):',
    '{',
    `  "title": "Short sharp board title",`,
    `  "cleanedText": "Well-structured Markdown summary/transcription with clear headings and bullets",`,
    `  "solution": "Optional step-by-step solution/explanation (required in solve mode, omit or empty string otherwise)",`,
    `  "sections": [{ "heading": "Card Heading", "bullets": ["Concise point 1", "Concise point 2"] }],`,
    `  "diagram": { "center": "Core topic", "branches": [{ "heading": "Branch 1", "bullets": ["Point A", "Point B"] }] },`,
    `  "tasks": [{ "title": "Actionable task title", "priority": "urgent|high|medium|low", "dueDate": "${today}", "category": "study|homework|revision|practice|art|other" }]`,
    '}',
    typedContext ? `\nTyped nodes currently on the board:\n${typedContext}` : '',
  ].filter(Boolean).join('\n')

  const userContent: Array<Record<string, unknown>> = [{ type: 'text', text: instruction }]
  if (imageDataUrl && imageDataUrl.startsWith('data:image/')) {
    userContent.push({ type: 'image_url', image_url: { url: imageDataUrl } })
  }

  try {
    const res = await fetch(CLOUD_AI_ENDPOINT, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        preferredModel: 'gemini-4-hydrogen',
        hasImages: userContent.length > 1,
        messages: [{ role: 'user', content: userContent }],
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
        sections: text ? [{ heading: en ? 'AI Analysis' : 'تحليل السبورة', bullets: text.split(/\n+/).filter(Boolean).slice(0, 12) }] : [],
        tasks: extractBoardContentOffline(doc, en).tasks,
        source: 'cloud-vision',
        mode,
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

    let diagram: SmartBoardDiagramPlan | undefined
    if (parsed.diagram && typeof parsed.diagram === 'object') {
      const dg = parsed.diagram as { center?: unknown; branches?: unknown }
      const branches = Array.isArray(dg.branches)
        ? dg.branches
            .filter((b): b is { heading?: unknown; bullets?: unknown } => Boolean(b && typeof b === 'object'))
            .map((b) => ({
              heading: String(b.heading ?? '').trim(),
              bullets: Array.isArray(b.bullets) ? b.bullets.map((x) => String(x).trim()).filter(Boolean) : [],
            }))
            .filter((b) => b.heading || b.bullets.length > 0)
        : []
      if (branches.length > 0) {
        diagram = {
          center: String(dg.center ?? parsed.title ?? doc.title ?? '').trim() || (en ? 'Core Topic' : 'الموضوع الرئيسي'),
          branches: branches.slice(0, 8),
        }
      }
    }

    const validPriorities = new Set<TaskPriority>(['urgent', 'high', 'medium', 'low'])
    const validCategories = new Set<TaskCategory>(['study', 'homework', 'revision', 'practice', 'art', 'other'])
    const rawTasks = Array.isArray(parsed.tasks) ? parsed.tasks : []
    let tasks: SmartBoardTaskCandidate[] = rawTasks
      .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === 'object' && String(t.title ?? '').trim()))
      .slice(0, 18)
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

    // Guarantee tasks are populated from sections/cleanedText if the user explicitly requested tasks and AI returned sections only
    if (tasks.length === 0) {
      const derivedLines = [
        ...sections.flatMap((s) => s.bullets),
        ...(typeof parsed.cleanedText === 'string'
          ? parsed.cleanedText
              .split(/\r?\n/)
              .map((l) => l.replace(/^[\s#•\-*✓[\]0-9.)]+/, '').trim())
              .filter((l) => l.length >= 3)
          : []),
      ]
      const uniqueDerived = Array.from(new Set(derivedLines)).slice(0, 10)
      tasks = uniqueDerived.map((line, idx) => ({
        id: `aitask_der_${idx}_${Date.now()}`,
        title: line.slice(0, 120),
        priority: 'medium',
        dueDate: today,
        category: 'study',
        selected: true,
      }))
    }

    const solution = typeof parsed.solution === 'string' && parsed.solution.trim() ? parsed.solution.trim() : undefined

    return {
      title: String(parsed.title ?? doc.title ?? (en ? 'Organized Board' : 'سبورة مرتبة')).trim(),
      cleanedText: String(parsed.cleanedText ?? '').trim() || solution || sections.map((s) => `## ${s.heading}\n${s.bullets.map((b) => `- ${b}`).join('\n')}`).join('\n\n'),
      solution,
      sections,
      diagram,
      tasks,
      source: 'cloud-vision',
      mode,
      model: data.model,
    }
  } catch {
    return extractBoardContentOffline(doc, en)
  }
}
