/**
 * Drawing document model — the durable source of truth for the studio canvas.
 *
 * A drawing is a plain JSON document (`DrawingDocument`) of strokes in the
 * canvas' logical coordinate space (CANVAS_W × CANVAS_H). The canvas element is
 * only a *view* of that document:
 *
 *   document  ──render──▶ <canvas>          (fast, incremental)
 *   document  ──serialise──▶ JSON  ──▶ localStorage / artwork record
 *   <canvas>  ──toBlob──▶  PNG Blob ──▶ IndexedDB / Supabase storage
 *
 * Because the strokes live in React state (not only in the bitmap), a React
 * re-render, theme change, DPR/resize, tab switch or remount can always redraw
 * the exact same artwork. Nothing in this module touches the DOM, which keeps
 * it unit-testable and safe to call from effects.
 */

import type { BrushId } from './brushes'

export const CANVAS_W = 900
export const CANVAS_H = 620
export const DRAWING_MODEL_VERSION = 4
export const DEFAULT_LAYER_ID = 'layer_default'

export type PaperKind = 'white' | 'cream' | 'grid' | 'dots' | 'blueprint'
/**
 * Drawing tools. `shape` and `text` are v3 additions; `eyedropper` is v4.1;
 * documents that never use them stay byte-compatible with earlier versions.
 */
export type Tool = 'pencil' | 'eraser' | 'shape' | 'text' | 'select' | 'pan' | 'eyedropper'
export type ShapeKind = 'line' | 'rect' | 'ellipse' | 'arrow' | 'triangle'

/** A geometric shape, stored independently of freehand strokes. */
export interface Shape {
  id: string
  layerId?: string
  kind: ShapeKind
  from: Point
  to: Point
  color: string
  size: number
  /** Optional filled mode; absent/false renders an outline. */
  filled?: boolean
}

/** A text element. `x`/`y` is the top-left of the drawn glyphs. */
export interface TextElement {
  id: string
  layerId?: string
  x: number
  y: number
  text: string
  color: string
  size: number
  bold?: boolean
}

export interface Point {
  x: number
  y: number
}

export interface Stroke {
  layerId?: string
  points: Point[]
  color: string
  size: number
  eraser: boolean
  /** v4. Brush preset used to paint this stroke; absent on pre-v4 documents. */
  brush?: BrushId
  /** v4. Stroke opacity (0.05–1). Absent means the preset's default. */
  opacity?: number
}

export interface DrawingLayer {
  id: string
  name: string
  visible: boolean
  /** v4. A locked layer refuses new strokes and edits. */
  locked?: boolean
}

export interface DrawingDocument {
  version: number
  width: number
  height: number
  paper: PaperKind
  strokes: Stroke[]
  /** v3. Absent in older documents and always optional when reading. */
  shapes?: Shape[]
  /** v3. Absent in older documents and always optional when reading. */
  texts?: TextElement[]
  layers?: DrawingLayer[]
  activeLayerId?: string
}

export const PAPER_BACKGROUND: Record<PaperKind, string> = {
  white: '#ffffff',
  cream: '#fdf8ef',
  grid: '#fdf8ef',
  dots: '#f8fafc',
  blueprint: '#0f172a',
}

export const PAPER_SWATCH: Record<PaperKind, string> = {
  white: '#ffffff',
  cream: '#fdf8ef',
  grid: '#f2ead9',
  dots: '#e2e8f0',
  blueprint: '#1e293b',
}

export function emptyDocument(paper: PaperKind = 'cream'): DrawingDocument {
  const layer: DrawingLayer = { id: DEFAULT_LAYER_ID, name: 'Layer 1', visible: true }
  return {
    version: DRAWING_MODEL_VERSION,
    width: CANVAS_W,
    height: CANVAS_H,
    paper,
    strokes: [],
    shapes: [],
    texts: [],
    layers: [layer],
    activeLayerId: layer.id,
  }
}

/** Defensive parse of a shape; malformed entries are dropped, never thrown. */
function cleanShape(value: unknown): Shape | null {
  if (!value || typeof value !== 'object') return null
  const c = value as Partial<Shape>
  const kind = c.kind === 'line' || c.kind === 'rect' || c.kind === 'ellipse' || c.kind === 'arrow' || c.kind === 'triangle' ? c.kind : null
  const from = c.from as Point | undefined
  const to = c.to as Point | undefined
  if (!kind || !Number.isFinite(from?.x) || !Number.isFinite(from?.y) || !Number.isFinite(to?.x) || !Number.isFinite(to?.y)) return null
  const size = Number(c.size)
  return {
    id: typeof c.id === 'string' && c.id ? c.id : `shp_${Math.random().toString(36).slice(2, 10)}`,
    ...(typeof c.layerId === 'string' && c.layerId ? { layerId: c.layerId } : {}),
    kind,
    from: { x: Number(from!.x), y: Number(from!.y) },
    to: { x: Number(to!.x), y: Number(to!.y) },
    color: typeof c.color === 'string' && c.color ? c.color : '#34312f',
    size: Number.isFinite(size) && size > 0 ? Math.min(60, size) : 3,
    ...(c.filled === true ? { filled: true } : {}),
  }
}

/** Defensive parse of a text element. */
function cleanText(value: unknown): TextElement | null {
  if (!value || typeof value !== 'object') return null
  const c = value as Partial<TextElement>
  if (typeof c.text !== 'string' || !c.text.trim()) return null
  if (!Number.isFinite(c.x) || !Number.isFinite(c.y)) return null
  const size = Number(c.size)
  return {
    id: typeof c.id === 'string' && c.id ? c.id : `txt_${Math.random().toString(36).slice(2, 10)}`,
    ...(typeof c.layerId === 'string' && c.layerId ? { layerId: c.layerId } : {}),
    x: Number(c.x),
    y: Number(c.y),
    text: c.text.slice(0, 500),
    color: typeof c.color === 'string' && c.color ? c.color : '#34312f',
    size: Number.isFinite(size) && size >= 8 ? Math.min(160, size) : 28,
    ...(c.bold === true ? { bold: true } : {}),
  }
}

/** Stable id for a new shape/text element. */
export function makeId(prefix: 'shp' | 'txt' | 'lay'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
}

/** Defensive parse: any malformed point/stroke is dropped, never thrown. */
function cleanStroke(value: unknown): Stroke | null {
  if (!value || typeof value !== 'object') return null
  const candidate = value as Partial<Stroke>
  if (!Array.isArray(candidate.points)) return null
  const points = candidate.points
    .filter((p): p is Point => Boolean(p) && typeof p === 'object' && Number.isFinite((p as Point).x) && Number.isFinite((p as Point).y))
    .map((p) => ({ x: p.x, y: p.y }))
  if (points.length === 0) return null
  const size = Number(candidate.size)
  return {
    ...(typeof candidate.layerId === 'string' && candidate.layerId ? { layerId: candidate.layerId } : {}),
    points,
    color: typeof candidate.color === 'string' && candidate.color ? candidate.color : '#34312f',
    size: Number.isFinite(size) && size > 0 ? Math.min(80, size) : 3,
    eraser: candidate.eraser === true,
    ...(typeof candidate.brush === 'string' ? { brush: candidate.brush as BrushId } : {}),
    ...(Number.isFinite(Number(candidate.opacity)) ? { opacity: Math.min(1, Math.max(0.05, Number(candidate.opacity))) } : {}),
  }
}

export function parseDocument(raw: string | null | undefined): DrawingDocument | null {
  if (!raw) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return null
  }
  if (!parsed || typeof parsed !== 'object') return null
  const doc = parsed as Partial<DrawingDocument>
  if (!Array.isArray(doc.strokes)) return null
  const strokes = doc.strokes.map(cleanStroke).filter((s): s is Stroke => s !== null)
  const paper: PaperKind = doc.paper === 'white' || doc.paper === 'grid' || doc.paper === 'cream' || doc.paper === 'dots' || doc.paper === 'blueprint' ? doc.paper : 'cream'
  // v3 optional collections. A v2 document has neither, and parses to empty
  // arrays — so reopening an old drawing never loses or invents content.
  const shapes = Array.isArray(doc.shapes) ? doc.shapes.map(cleanShape).filter((s): s is Shape => s !== null) : []
  const texts = Array.isArray(doc.texts) ? doc.texts.map(cleanText).filter((t): t is TextElement => t !== null) : []
  const layers = Array.isArray(doc.layers)
    ? doc.layers
      .filter((layer): layer is DrawingLayer => Boolean(layer) && typeof layer === 'object'
        && typeof (layer as DrawingLayer).id === 'string' && Boolean((layer as DrawingLayer).id)
        && typeof (layer as DrawingLayer).name === 'string')
      .map((layer) => ({
        id: layer.id,
        name: layer.name.trim().slice(0, 60) || 'Layer',
        visible: layer.visible !== false,
        ...(layer.locked === true ? { locked: true } : {}),
      }))
    : []
  const normalizedLayers = layers.length ? layers : [{ id: DEFAULT_LAYER_ID, name: 'Layer 1', visible: true }]
  const layerIds = new Set(normalizedLayers.map((layer) => layer.id))
  const normalizeLayerId = <T extends { layerId?: string }>(element: T): T =>
    element.layerId && !layerIds.has(element.layerId)
      ? { ...element, layerId: normalizedLayers[0].id }
      : element
  const normalizedStrokes = strokes.map(normalizeLayerId)
  const normalizedShapes = shapes.map(normalizeLayerId)
  const normalizedTexts = texts.map(normalizeLayerId)
  const activeLayerId = typeof doc.activeLayerId === 'string' && layerIds.has(doc.activeLayerId)
    ? doc.activeLayerId
    : normalizedLayers[0].id
  return {
    version: DRAWING_MODEL_VERSION,
    width: Number(doc.width) > 0 ? Number(doc.width) : CANVAS_W,
    height: Number(doc.height) > 0 ? Number(doc.height) : CANVAS_H,
    paper,
    strokes: normalizedStrokes,
    shapes: normalizedShapes,
    texts: normalizedTexts,
    layers: normalizedLayers,
    activeLayerId,
  }
}

export function serializeDocument(doc: DrawingDocument): string {
  return JSON.stringify({ ...doc, version: DRAWING_MODEL_VERSION })
}

export function strokeCount(doc: DrawingDocument): number {
  return doc.strokes.length
}

/** Total drawable elements, used by the dirty/empty checks. */
export function elementCount(doc: DrawingDocument): number {
  return doc.strokes.length + (doc.shapes?.length ?? 0) + (doc.texts?.length ?? 0)
}

export function isEmptyDocument(doc: DrawingDocument): boolean {
  // Eraser-only marks leave no visible ink even if strokes exist.
  const hasInk = doc.strokes.some((s) => !s.eraser)
  return !hasInk && (doc.shapes?.length ?? 0) === 0 && (doc.texts?.length ?? 0) === 0
}

/* ------------------------------------------------------------------ */
/* Rendering                                                           */
/* ------------------------------------------------------------------ */

type Ctx = CanvasRenderingContext2D

function drawPaper(ctx: Ctx, paper: PaperKind, width: number, height: number): void {
  ctx.save()
  ctx.globalCompositeOperation = 'source-over'
  ctx.fillStyle = PAPER_BACKGROUND[paper]
  ctx.fillRect(0, 0, width, height)
  if (paper === 'grid' || paper === 'blueprint') {
    ctx.strokeStyle = paper === 'blueprint' ? 'rgba(56,189,248,0.16)' : 'rgba(52,49,47,0.09)'
    ctx.lineWidth = 1
    for (let x = 0; x <= width; x += 30) {
      ctx.beginPath(); ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, height); ctx.stroke()
    }
    for (let y = 0; y <= height; y += 30) {
      ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(width, y + 0.5); ctx.stroke()
    }
  } else if (paper === 'dots') {
    ctx.fillStyle = 'rgba(51,65,85,0.22)'
    for (let x = 20; x < width; x += 24) {
      for (let y = 20; y < height; y += 24) {
        ctx.beginPath(); ctx.arc(x, y, 1.3, 0, Math.PI * 2); ctx.fill()
      }
    }
  }
  ctx.restore()
}

export function drawStroke(ctx: Ctx, stroke: Stroke): void {
  ctx.save()
  ctx.globalCompositeOperation = stroke.eraser ? 'destination-out' : 'source-over'
  ctx.strokeStyle = stroke.eraser ? 'rgba(0,0,0,1)' : stroke.color
  ctx.fillStyle = stroke.color
  drawStrokePath(ctx, stroke)
  ctx.restore()
}

/**
 * Traces and paints the stroke path using the context's CURRENT composite
 * operation, style and line settings. Callers set up the context; this keeps
 * one implementation of point-to-path smoothing for every tool.
 */
export function drawStrokePath(ctx: Ctx, stroke: Stroke): void {
  const { points } = stroke
  if (!points.length) return
  ctx.lineWidth = stroke.size
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  if (points.length === 1) {
    // A tap is a dot, not an invisible zero-length line.
    ctx.beginPath()
    ctx.arc(points[0].x, points[0].y, Math.max(0.6, stroke.size / 2), 0, Math.PI * 2)
    ctx.fill()
  } else {
    ctx.beginPath()
    ctx.moveTo(points[0].x, points[0].y)
    for (let i = 1; i < points.length - 1; i += 1) {
      const mid = { x: (points[i].x + points[i + 1].x) / 2, y: (points[i].y + points[i + 1].y) / 2 }
      ctx.quadraticCurveTo(points[i].x, points[i].y, mid.x, mid.y)
    }
    const last = points[points.length - 1]
    ctx.lineTo(last.x, last.y)
    ctx.stroke()
  }
}

/**
 * Renders the full document onto the canvas' backing store.
 * `live` is the stroke currently under the pointer (drawn on top, not yet
 * committed). Returns silently when the 2D context is unavailable (jsdom).
 */
export function renderDocument(
  canvas: HTMLCanvasElement | null,
  doc: DrawingDocument,
  options: { live?: Stroke | null; pixelRatio?: number } = {},
): void {
  if (!canvas) return
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const ratio = Math.max(1, options.pixelRatio ?? 1)
  const width = doc.width
  const height = doc.height
  const targetW = Math.round(width * ratio)
  const targetH = Math.round(height * ratio)
  // Setting width/height clears the bitmap, so only ever do it when the size
  // actually changes — and then immediately repaint from the document.
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW
    canvas.height = targetH
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
  drawPaper(ctx, doc.paper, width, height)
  // Eraser strokes use destination-out, which removes EVERYTHING under them —
  // including the paper fill — leaving a transparent hole that shows the page
  // background. To make erasing reduce to paper (not to nothing), the paper is
  // re-applied underneath each eraser pass: the eraser then only removes the
  // ink that came before it, which is the behaviour users expect. This also
  // keeps patterned papers (grid) intact under an eraser.
  for (const stroke of doc.strokes) {
    if (stroke.eraser) {
      // Composite the eraser on the ink layer only, then restore the paper.
      ctx.save()
      ctx.globalCompositeOperation = 'destination-out'
      ctx.globalAlpha = 1
      drawStrokePath(ctx, stroke)
      ctx.restore()
      // Re-paint paper where the eraser removed it, without touching ink.
      repaintPaperWhereTransparent(ctx, doc.paper, width, height)
    } else {
      drawStroke(ctx, stroke)
    }
  }
  // Shapes and text are rendered AFTER the stroke pass. Eraser strokes use
  // destination-out and are followed by a paper repaint, so painting these
  // first would let a later eraser punch through them.
  for (const shape of doc.shapes ?? []) drawShape(ctx, shape)
  for (const element of doc.texts ?? []) drawText(ctx, element)
  if (options.live) {
    if (options.live.eraser) {
      ctx.save()
      ctx.globalCompositeOperation = 'destination-out'
      drawStrokePath(ctx, options.live)
      ctx.restore()
      repaintPaperWhereTransparent(ctx, doc.paper, width, height)
    } else {
      drawStroke(ctx, options.live)
    }
  }
  // Eraser marks never leave the paper layer punched out.
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.globalCompositeOperation = 'source-over'
}

/** Draws one geometric shape (v3/v4.1). Pure canvas; no state changes. */
export function drawShape(ctx: Ctx, shape: Shape): void {
  ctx.save()
  ctx.globalCompositeOperation = 'source-over'
  ctx.strokeStyle = shape.color
  ctx.fillStyle = shape.color
  ctx.lineWidth = shape.size
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.beginPath()
  if (shape.kind === 'line') {
    ctx.moveTo(shape.from.x, shape.from.y)
    ctx.lineTo(shape.to.x, shape.to.y)
    ctx.stroke()
  } else if (shape.kind === 'arrow') {
    const angle = Math.atan2(shape.to.y - shape.from.y, shape.to.x - shape.from.x)
    const head = Math.max(12, shape.size * 3.5)
    ctx.moveTo(shape.from.x, shape.from.y)
    ctx.lineTo(shape.to.x, shape.to.y)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(shape.to.x, shape.to.y)
    ctx.lineTo(shape.to.x - head * Math.cos(angle - Math.PI / 6), shape.to.y - head * Math.sin(angle - Math.PI / 6))
    ctx.moveTo(shape.to.x, shape.to.y)
    ctx.lineTo(shape.to.x - head * Math.cos(angle + Math.PI / 6), shape.to.y - head * Math.sin(angle + Math.PI / 6))
    ctx.stroke()
  } else if (shape.kind === 'triangle') {
    const x1 = Math.min(shape.from.x, shape.to.x)
    const x2 = Math.max(shape.from.x, shape.to.x)
    const y1 = Math.min(shape.from.y, shape.to.y)
    const y2 = Math.max(shape.from.y, shape.to.y)
    const midX = (x1 + x2) / 2
    ctx.moveTo(midX, y1)
    ctx.lineTo(x2, y2)
    ctx.lineTo(x1, y2)
    ctx.closePath()
    if (shape.filled) ctx.fill()
    ctx.stroke()
  } else if (shape.kind === 'rect') {
    // Normalise so dragging in any direction produces the same rectangle.
    const x = Math.min(shape.from.x, shape.to.x)
    const y = Math.min(shape.from.y, shape.to.y)
    ctx.rect(x, y, Math.abs(shape.to.x - shape.from.x), Math.abs(shape.to.y - shape.from.y))
    if (shape.filled) ctx.fill()
    ctx.stroke()
  } else {
    const cx = (shape.from.x + shape.to.x) / 2
    const cy = (shape.from.y + shape.to.y) / 2
    ctx.ellipse(cx, cy, Math.abs(shape.to.x - shape.from.x) / 2, Math.abs(shape.to.y - shape.from.y) / 2, 0, 0, Math.PI * 2)
    if (shape.filled) ctx.fill()
    ctx.stroke()
  }
  ctx.restore()
}

/** Draws one text element (v3) using the app's serif stack. */
export function drawText(ctx: Ctx, element: TextElement): void {
  ctx.save()
  ctx.globalCompositeOperation = 'source-over'
  ctx.fillStyle = element.color
  ctx.font = `${element.bold ? '700 ' : ''}${element.size}px "Cairo", "Tajawal", system-ui, sans-serif`
  ctx.textBaseline = 'top'
  // Multi-line: each \n starts a new line, spaced by 1.25em.
  const lines = element.text.split('\n')
  lines.forEach((line, index) => {
    ctx.fillText(line, element.x, element.y + index * element.size * 1.25)
  })
  ctx.restore()
}

/**
 * Paints the paper fill underneath transparent pixels only.
 * Equivalent to "flatten onto paper", applied efficiently per run of erasing.
 */
function repaintPaperWhereTransparent(ctx: Ctx, paper: PaperKind, width: number, height: number): void {
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.globalCompositeOperation = 'destination-over'
  // destination-over draws BEHIND existing pixels, so ink is preserved and any
  // hole left by the eraser is filled with the paper colour/pattern.
  drawPaper(ctx, paper, width, height)
  ctx.restore()
}

/* ------------------------------------------------------------------ */
/* Pointer maths                                                       */
/* ------------------------------------------------------------------ */

/**
 * Converts a client (CSS pixel) coordinate into the logical document space.
 *
 * The canvas element fills its stage while the paper is letterboxed inside it
 * at the document ratio, so the mapping must use that inner rectangle — a
 * plain rect division would offset every stroke from the pointer.
 */
export function pointFromClient(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
  doc: Pick<DrawingDocument, 'width' | 'height'>,
): Point {
  const width = rect.width || doc.width
  const height = rect.height || doc.height
  const scale = Math.min(width / doc.width, height / doc.height)
  const paperW = doc.width * scale
  const paperH = doc.height * scale
  const offsetX = (width - paperW) / 2
  const offsetY = (height - paperH) / 2
  const x = Math.min(paperW, Math.max(0, clientX - rect.left - offsetX))
  const y = Math.min(paperH, Math.max(0, clientY - rect.top - offsetY))
  return { x: x / scale, y: y / scale }
}

/** Drops points closer than `minDistance` to keep stroke JSON small. */
export function appendPoint(stroke: Stroke, next: Point, minDistance = 1.4): Stroke {
  const last = stroke.points[stroke.points.length - 1]
  if (last) {
    const dx = next.x - last.x
    const dy = next.y - last.y
    if (dx * dx + dy * dy < minDistance * minDistance) return stroke
  }
  return { ...stroke, points: [...stroke.points, next] }
}

/* ------------------------------------------------------------------ */
/* Undo / redo semantics                                               */
/* ------------------------------------------------------------------ */

export interface DrawingHistory {
  strokes: Stroke[]
  redo: Stroke[]
}

export function commitStroke(history: DrawingHistory, stroke: Stroke): DrawingHistory {
  return { strokes: [...history.strokes, stroke], redo: [] }
}

export function undoStroke(history: DrawingHistory): DrawingHistory {
  if (history.strokes.length === 0) return history
  const strokes = history.strokes.slice(0, -1)
  const last = history.strokes[history.strokes.length - 1]
  // Push to the FRONT so redoStroke can shift from the front and replay the
  // strokes in the exact order they were undone. (A push/pop pair here made
  // redo after multiple undos restore strokes out of order: a, c, b.)
  return { strokes, redo: [last, ...history.redo] }
}

export function redoStroke(history: DrawingHistory): DrawingHistory {
  if (history.redo.length === 0) return history
  const [next, ...rest] = history.redo
  return { strokes: [...history.strokes, next], redo: rest }
}

export function clearHistory(_paper: PaperKind): DrawingHistory {
  return { strokes: [], redo: [] }
}

/** Eraser strokes never erase the paper itself — re-render always replays. */

/* ------------------------------------------------------------------ */
/* Draft autosave (per artwork, survives reload before "Save")         */
/* ------------------------------------------------------------------ */

const DRAFT_PREFIX = 'alhelm:studio-draft:'
export const DRAFT_NEW_ID = 'new'

export interface DrawingDraft {
  document: DrawingDocument
  title: string
  artworkId: string | null
  savedAt: string
}

function draftKey(artworkId: string | null): string {
  return `${DRAFT_PREFIX}${artworkId ?? DRAFT_NEW_ID}`
}

export function saveDraft(draft: DrawingDraft): void {
  try {
    localStorage.setItem(draftKey(draft.artworkId), JSON.stringify(draft))
  } catch {
    /* quota/unavailable — the in-memory document is still intact */
  }
}

export function loadDraft(artworkId: string | null): DrawingDraft | null {
  try {
    const raw = localStorage.getItem(draftKey(artworkId))
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<DrawingDraft>
    const document = parseDocument(typeof parsed.document === 'string' ? parsed.document : JSON.stringify(parsed.document ?? null))
    if (!document) return null
    return {
      document,
      title: typeof parsed.title === 'string' ? parsed.title : '',
      artworkId: typeof parsed.artworkId === 'string' ? parsed.artworkId : null,
      savedAt: typeof parsed.savedAt === 'string' ? parsed.savedAt : new Date().toISOString(),
    }
  } catch {
    return null
  }
}

export function clearDraft(artworkId: string | null): void {
  try {
    localStorage.removeItem(draftKey(artworkId))
  } catch {
    /* ignore */
  }
}

export function listDrafts(): DrawingDraft[] {
  const drafts: DrawingDraft[] = []
  try {
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i)
      if (!key?.startsWith(DRAFT_PREFIX)) continue
      const raw = localStorage.getItem(key)
      if (!raw) continue
      try {
        const parsed = JSON.parse(raw) as Partial<DrawingDraft>
        const document = parseDocument(JSON.stringify(parsed.document ?? null))
        if (document && document.strokes.length > 0) {
          drafts.push({ document, title: String(parsed.title ?? ''), artworkId: parsed.artworkId ?? null, savedAt: String(parsed.savedAt ?? '') })
        }
      } catch {
        /* skip malformed draft */
      }
    }
  } catch {
    /* storage unavailable */
  }
  return drafts
}
