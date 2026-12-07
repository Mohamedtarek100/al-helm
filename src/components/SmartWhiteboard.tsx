import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Button } from './Button'
import { PdfViewerModal, type PdfViewerDocument } from './PdfViewerModal'
import {
  ArrowDiagIcon,
  BotSparkIcon,
  BrainIcon,
  CheckIcon,
  CheckSquareIcon,
  CloseIcon,
  DownloadIcon,
  EraserIcon,
  FileDocIcon,
  HighlighterIcon,
  ImageIcon,
  MaximizeIcon,
  MinimizeIcon,
  MoveIcon,
  PenToolIcon,
  PlusIcon,
  RedoIcon,
  ShapesIcon,
  StickyNoteIcon,
  TrashIcon,
  TypeTextIcon,
  UndoIcon,
  WandSparkIcon,
} from './icons'
import { useI18n } from '../i18n/useI18n'
import { useToast } from './toastContext'
import { createQuickNote, createTask, getState, updateSettings, useSettings } from '../services/store'
import { normalizeTaskPriority } from '../services/taskPriority'
import { todayKey } from '../services/date'
import { createId, nowIso } from '../services/persistence/repository'
import { generatePdfArtifact } from '../services/pdfGenerator'
import { runCloudGenerateImage } from '../services/aiCloudActions'
import {
  BOARD_INK_PALETTE,
  STICKY_COLORS,
  analyzeWhiteboardWithAi,
  computeBoardContentBounds,
  createEmptyBoard,
  extractBoardContentOffline,
  loadBoards,
  makeBoardId,
  saveBoards,
  type BoardImageNode,
  type BoardPaper,
  type BoardPoint,
  type BoardShape,
  type BoardStickyNode,
  type BoardStroke,
  type BoardTextNode,
  type BoardTool,
  type SmartBoardAiMode,
  type SmartBoardAiResult,
  type WhiteboardDoc,
} from '../services/whiteboardAi'
import type { CompanyHubData, CompanyOkr, TaskPriority } from '../types'

interface CameraState {
  x: number
  y: number
  zoom: number
}

const PAPER_BG: Record<BoardPaper, string> = {
  white: '#FFFFFF',
  cream: '#FBF7F0',
  dots: '#FFFFFF',
  grid: '#FAFCFF',
  lined: '#FFFDF8',
  dark: '#0B1220',
}

function addDaysKey(baseYmd: string, days: number): string {
  const [y, m, d] = baseYmd.split('-').map(Number)
  const dt = new Date(y, (m || 1) - 1, (d || 1) + days)
  const yy = dt.getFullYear()
  const mm = String(dt.getMonth() + 1).padStart(2, '0')
  const dd = String(dt.getDate()).padStart(2, '0')
  return `${yy}-${mm}-${dd}`
}

/** Infinite world-space background renderer — pans & zooms smoothly forever! */
function drawInfinitePaper(
  ctx: CanvasRenderingContext2D,
  paper: BoardPaper,
  viewW: number,
  viewH: number,
  cam: CameraState,
) {
  ctx.fillStyle = PAPER_BG[paper]
  ctx.fillRect(0, 0, viewW, viewH)

  const worldLeft = -cam.x / cam.zoom
  const worldTop = -cam.y / cam.zoom
  const worldRight = (viewW - cam.x) / cam.zoom
  const worldBottom = (viewH - cam.y) / cam.zoom

  const step = paper === 'lined' ? 44 : 36
  const mult = cam.zoom < 0.45 ? 2 : 1
  const gap = step * mult
  const startX = Math.floor(worldLeft / gap) * gap
  const startY = Math.floor(worldTop / gap) * gap

  ctx.save()
  if (paper === 'dots' || paper === 'dark') {
    ctx.fillStyle = paper === 'dark' ? 'rgba(148, 163, 184, 0.22)' : 'rgba(100, 116, 139, 0.26)'
    const r = Math.max(1.1, Math.min(2.3, 1.55 * cam.zoom))
    for (let wy = startY; wy <= worldBottom; wy += gap) {
      const sy = wy * cam.zoom + cam.y
      for (let wx = startX; wx <= worldRight; wx += gap) {
        const sx = wx * cam.zoom + cam.x
        ctx.beginPath()
        ctx.arc(sx, sy, r, 0, Math.PI * 2)
        ctx.fill()
      }
    }
  } else if (paper === 'grid') {
    ctx.strokeStyle = 'rgba(59, 130, 246, 0.13)'
    ctx.lineWidth = 1
    ctx.beginPath()
    for (let wx = startX; wx <= worldRight; wx += gap) {
      const sx = wx * cam.zoom + cam.x
      ctx.moveTo(sx, 0)
      ctx.lineTo(sx, viewH)
    }
    for (let wy = startY; wy <= worldBottom; wy += gap) {
      const sy = wy * cam.zoom + cam.y
      ctx.moveTo(0, sy)
      ctx.lineTo(viewW, sy)
    }
    ctx.stroke()
  } else if (paper === 'lined') {
    ctx.strokeStyle = 'rgba(59, 130, 246, 0.17)'
    ctx.lineWidth = 1.1
    ctx.beginPath()
    for (let wy = startY; wy <= worldBottom; wy += gap) {
      const sy = wy * cam.zoom + cam.y
      ctx.moveTo(0, sy)
      ctx.lineTo(viewW, sy)
    }
    ctx.stroke()
  }
  ctx.restore()
}

function drawSmoothStroke(ctx: CanvasRenderingContext2D, stroke: BoardStroke, boostContrast = false) {
  if (stroke.points.length === 0) return
  ctx.save()
  ctx.globalAlpha = boostContrast ? Math.min(1, stroke.opacity + 0.15) : stroke.opacity
  ctx.strokeStyle = stroke.color
  ctx.fillStyle = stroke.color
  ctx.lineWidth = boostContrast ? Math.max(stroke.size, 3.2) : stroke.size
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  if (stroke.points.length === 1) {
    ctx.beginPath()
    ctx.arc(stroke.points[0].x, stroke.points[0].y, ctx.lineWidth / 2, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
    return
  }

  ctx.beginPath()
  ctx.moveTo(stroke.points[0].x, stroke.points[0].y)
  for (let i = 1; i < stroke.points.length - 1; i += 1) {
    const midX = (stroke.points[i].x + stroke.points[i + 1].x) / 2
    const midY = (stroke.points[i].y + stroke.points[i + 1].y) / 2
    ctx.quadraticCurveTo(stroke.points[i].x, stroke.points[i].y, midX, midY)
  }
  const last = stroke.points[stroke.points.length - 1]
  ctx.lineTo(last.x, last.y)
  ctx.stroke()
  ctx.restore()
}

function drawShape(ctx: CanvasRenderingContext2D, s: BoardShape) {
  ctx.save()
  ctx.strokeStyle = s.color
  ctx.lineWidth = s.size
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  const minX = Math.min(s.x1, s.x2)
  const minY = Math.min(s.y1, s.y2)
  const w = Math.abs(s.x2 - s.x1)
  const h = Math.abs(s.y2 - s.y1)

  ctx.beginPath()
  if (s.kind === 'line' || s.kind === 'arrow') {
    ctx.moveTo(s.x1, s.y1)
    ctx.lineTo(s.x2, s.y2)
    ctx.stroke()
    if (s.kind === 'arrow') {
      const angle = Math.atan2(s.y2 - s.y1, s.x2 - s.x1)
      const head = Math.max(14, s.size * 4.2)
      ctx.beginPath()
      ctx.moveTo(s.x2, s.y2)
      ctx.lineTo(s.x2 - head * Math.cos(angle - Math.PI / 6), s.y2 - head * Math.sin(angle - Math.PI / 6))
      ctx.moveTo(s.x2, s.y2)
      ctx.lineTo(s.x2 - head * Math.cos(angle + Math.PI / 6), s.y2 - head * Math.sin(angle + Math.PI / 6))
      ctx.stroke()
    }
  } else if (s.kind === 'rect') {
    const r = Math.min(14, w / 4, h / 4)
    if (typeof ctx.roundRect === 'function') ctx.roundRect(minX, minY, w, h, r)
    else ctx.rect(minX, minY, w, h)
    if (s.fill) { ctx.fillStyle = s.fill; ctx.fill() }
    ctx.stroke()
  } else if (s.kind === 'circle') {
    ctx.ellipse(minX + w / 2, minY + h / 2, Math.max(2, w / 2), Math.max(2, h / 2), 0, 0, Math.PI * 2)
    if (s.fill) { ctx.fillStyle = s.fill; ctx.fill() }
    ctx.stroke()
  } else if (s.kind === 'diamond') {
    const cx = minX + w / 2
    const cy = minY + h / 2
    ctx.moveTo(cx, minY)
    ctx.lineTo(minX + w, cy)
    ctx.lineTo(cx, minY + h)
    ctx.lineTo(minX, cy)
    ctx.closePath()
    if (s.fill) { ctx.fillStyle = s.fill; ctx.fill() }
    ctx.stroke()
  }
  ctx.restore()
}

function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
) {
  const paragraphs = text.split(/\r?\n/)
  let curY = y
  for (const para of paragraphs) {
    const words = para.split(/\s+/)
    let line = ''
    for (const word of words) {
      const test = line ? `${line} ${word}` : word
      if (ctx.measureText(test).width > maxWidth && line) {
        ctx.fillText(line, x, curY)
        line = word
        curY += lineHeight
      } else {
        line = test
      }
    }
    if (line) ctx.fillText(line, x, curY)
    curY += lineHeight
  }
}

export function SmartWhiteboard() {
  const { language } = useI18n()
  const en = language === 'en'
  const settings = useSettings()
  const isCs = settings.workspaceTheme === 'cs'
  const { notify } = useToast()

  const defaultName = en ? 'Smart Board 1' : 'السبورة الذكية 1'
  const [boardState, setBoardState] = useState(() => loadBoards(defaultName))
  const doc = useMemo(
    () => boardState.boards.find((b) => b.id === boardState.activeId) ?? boardState.boards[0],
    [boardState],
  )

  const [tool, setTool] = useState<BoardTool>('pen')
  const [color, setColor] = useState(isCs ? '#2563EB' : '#0F172A')
  const [strokeSize, setStrokeSize] = useState(4)
  const [stickyColor, setStickyColor] = useState(STICKY_COLORS[0])
  const [fullscreen, setFullscreen] = useState(false)
  const [dockCollapsed, setDockCollapsed] = useState(false)
  const [showShapesMenu, setShowShapesMenu] = useState(false)
  const [showInkMenu, setShowInkMenu] = useState(false)
  const [showMoreMenu, setShowMoreMenu] = useState(false)
  const [aiSheetOpen, setAiSheetOpen] = useState(false)
  const [aiPromptInput, setAiPromptInput] = useState('')
  const [aiImgBusy, setAiImgBusy] = useState(false)
  const [hasInteracted, setHasInteracted] = useState(false)

  // Dedicated 1-Tap Quick Add Task Modal right on the Whiteboard!
  const [quickTaskOpen, setQuickTaskOpen] = useState(false)
  const [quickTaskTitle, setQuickTaskTitle] = useState('')
  const [quickTaskPriority, setQuickTaskPriority] = useState<TaskPriority>('medium')
  const [quickTaskDate, setQuickTaskDate] = useState(() => todayKey())
  const [quickTaskPinCard, setQuickTaskPinCard] = useState(true)
  const [quickTaskBusy, setQuickTaskBusy] = useState(false)

  // Task creation feedback state (guaranteed visible confirmation per node / AI list)
  const [addedNodeTaskIds, setAddedNodeTaskIds] = useState<Record<string, boolean>>({})
  const [addedAiTaskIds, setAddedAiTaskIds] = useState<Record<string, boolean>>({})
  const [addingAiTasksBusy, setAddingAiTasksBusy] = useState(false)

  // Infinite World-Space Camera + Dynamic Stage Size
  const [camera, setCamera] = useState<CameraState>({ x: 0, y: 0, zoom: 1 })
  const [stageSize, setStageSize] = useState({ width: 960, height: 640 })

  const [undoStack, setUndoStack] = useState<WhiteboardDoc[]>([])
  const [redoStack, setRedoStack] = useState<WhiteboardDoc[]>([])
  const [editingStickyId, setEditingStickyId] = useState<string | null>(null)
  const [editingTextId, setEditingTextId] = useState<string | null>(null)
  const [selectedNode, setSelectedNode] = useState<{ kind: 'sticky' | 'text' | 'image'; id: string } | null>(null)

  const [aiBusy, setAiBusy] = useState(false)
  const [aiResult, setAiResult] = useState<SmartBoardAiResult | null>(null)
  const [pdfDoc, setPdfDoc] = useState<PdfViewerDocument | null>(null)

  const canvasRef = useRef<HTMLCanvasElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const photoInputRef = useRef<HTMLInputElement>(null)
  const cameraRef = useRef<CameraState>(camera)
  useEffect(() => {
    cameraRef.current = camera
  }, [camera])

  const activeStrokeRef = useRef<BoardStroke | null>(null)
  const activeShapeRef = useRef<BoardShape | null>(null)
  const panOriginRef = useRef<{ x: number; y: number; startCamX: number; startCamY: number } | null>(null)
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map())
  const pinchStartRef = useRef<{ dist: number; midX: number; midY: number; cam: CameraState } | null>(null)
  const dragNodeRef = useRef<{
    kind: 'sticky' | 'text' | 'image'
    id: string
    startX: number
    startY: number
    origX: number
    origY: number
  } | null>(null)

  useEffect(() => {
    saveBoards(boardState.activeId, boardState.boards)
  }, [boardState])

  useEffect(() => {
    if (!fullscreen) return
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFullscreen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', onKey)
    }
  }, [fullscreen])

  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const updateSize = () => {
      const rect = el.getBoundingClientRect()
      if (rect.width > 40 && rect.height > 40) {
        setStageSize({ width: Math.round(rect.width), height: Math.round(rect.height) })
      }
    }
    updateSize()
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(updateSize)
      ro.observe(el)
      return () => ro.disconnect()
    }
    window.addEventListener('resize', updateSize)
    return () => window.removeEventListener('resize', updateSize)
  }, [fullscreen, aiSheetOpen])

  const commitDoc = useCallback((updater: (prev: WhiteboardDoc) => WhiteboardDoc, recordUndo = true) => {
    setBoardState((prev) => {
      const target = prev.boards.find((b) => b.id === prev.activeId) ?? prev.boards[0]
      if (!target) return prev
      if (recordUndo) {
        setUndoStack((u) => [...u.slice(-49), structuredClone(target)])
        setRedoStack([])
      }
      const nextDoc = { ...updater(target), updatedAt: new Date().toISOString() }
      return {
        ...prev,
        boards: prev.boards.map((b) => (b.id === target.id ? nextDoc : b)),
      }
    })
  }, [])

  const paintCanvas = useCallback((liveStroke?: BoardStroke | null, liveShape?: BoardShape | null) => {
    const canvas = canvasRef.current
    if (!canvas) return
    const dpr = Math.min(2.25, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1)
    const targetW = Math.max(1, Math.round(stageSize.width * dpr))
    const targetH = Math.max(1, Math.round(stageSize.height * dpr))
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW
      canvas.height = targetH
    }
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    ctx.save()
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    drawInfinitePaper(ctx, doc.paper, stageSize.width, stageSize.height, camera)

    ctx.translate(camera.x, camera.y)
    ctx.scale(camera.zoom, camera.zoom)

    for (const s of doc.strokes) drawSmoothStroke(ctx, s)
    for (const sh of doc.shapes) drawShape(ctx, sh)
    if (liveStroke) drawSmoothStroke(ctx, liveStroke)
    if (liveShape) drawShape(ctx, liveShape)
    ctx.restore()
  }, [doc, camera, stageSize])

  useEffect(() => {
    paintCanvas()
  }, [paintCanvas])

  const screenToWorld = useCallback((clientX: number, clientY: number): BoardPoint => {
    const stage = stageRef.current
    if (!stage) return { x: 0, y: 0 }
    const rect = stage.getBoundingClientRect()
    const cam = cameraRef.current
    return {
      x: (clientX - rect.left - cam.x) / cam.zoom,
      y: (clientY - rect.top - cam.y) / cam.zoom,
    }
  }, [])

  const zoomAtPoint = useCallback((nextZoomRaw: number, screenX: number, screenY: number) => {
    const nextZoom = Math.max(0.2, Math.min(4.0, Number(nextZoomRaw.toFixed(3))))
    setCamera((cam) => {
      const worldX = (screenX - cam.x) / cam.zoom
      const worldY = (screenY - cam.y) / cam.zoom
      return {
        zoom: nextZoom,
        x: screenX - worldX * nextZoom,
        y: screenY - worldY * nextZoom,
      }
    })
  }, [])

  const fitToContent = useCallback(() => {
    const bounds = computeBoardContentBounds(doc)
    if (bounds.empty) {
      setCamera({ x: 0, y: 0, zoom: 1 })
      return
    }
    const pad = 54
    const availW = Math.max(120, stageSize.width - pad * 2)
    const availH = Math.max(120, stageSize.height - pad * 2 - 80)
    const z = Math.max(0.25, Math.min(1.5, Math.min(availW / bounds.width, availH / bounds.height)))
    const cx = bounds.minX + bounds.width / 2
    const cy = bounds.minY + bounds.height / 2
    setCamera({
      zoom: Number(z.toFixed(3)),
      x: stageSize.width / 2 - cx * z,
      y: stageSize.height / 2 - cy * z,
    })
  }, [doc, stageSize])

  const eraseAt = useCallback((pt: BoardPoint) => {
    const radius = Math.max(20, strokeSize * 4) / Math.max(0.4, cameraRef.current.zoom)
    commitDoc((prev) => ({
      ...prev,
      strokes: prev.strokes.filter((s) =>
        !s.points.some((p) => Math.hypot(p.x - pt.x, p.y - pt.y) <= radius),
      ),
      shapes: prev.shapes.filter((sh) => {
        const minX = Math.min(sh.x1, sh.x2) - 16
        const maxX = Math.max(sh.x1, sh.x2) + 16
        const minY = Math.min(sh.y1, sh.y2) - 16
        const maxY = Math.max(sh.y1, sh.y2) + 16
        return !(pt.x >= minX && pt.x <= maxX && pt.y >= minY && pt.y <= maxY)
      }),
    }), false)
  }, [commitDoc, strokeSize])

  const closeAllPopovers = () => {
    setShowShapesMenu(false)
    setShowInkMenu(false)
    setShowMoreMenu(false)
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    closeAllPopovers()
    if (!hasInteracted) setHasInteracted(true)

    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY })

    // 2-Finger Pinch-to-Zoom & Pan on Mobile Touchscreens!
    if (activePointersRef.current.size === 2) {
      activeStrokeRef.current = null
      activeShapeRef.current = null
      panOriginRef.current = null
      paintCanvas()
      const pts = Array.from(activePointersRef.current.values())
      const stageRect = stageRef.current?.getBoundingClientRect()
      const dist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y))
      const midX = ((pts[0].x + pts[1].x) / 2) - (stageRect?.left ?? 0)
      const midY = ((pts[0].y + pts[1].y) / 2) - (stageRect?.top ?? 0)
      pinchStartRef.current = { dist, midX, midY, cam: { ...cameraRef.current } }
      return
    }

    if (tool === 'pan' || e.button === 1) {
      panOriginRef.current = {
        x: e.clientX,
        y: e.clientY,
        startCamX: cameraRef.current.x,
        startCamY: cameraRef.current.y,
      }
      return
    }

    const pt = screenToWorld(e.clientX, e.clientY)

    if (tool === 'text') {
      const id = makeBoardId('txt')
      const node: BoardTextNode = {
        id,
        x: Math.round(pt.x),
        y: Math.round(pt.y),
        text: '',
        color: doc.paper === 'dark' && color === '#0F172A' ? '#F8FAFC' : color,
        fontSize: 24,
        bold: false,
      }
      commitDoc((prev) => ({ ...prev, texts: [...prev.texts, node] }))
      setEditingTextId(id)
      setSelectedNode({ kind: 'text', id })
      setTool('select')
      return
    }

    if (tool === 'sticky') {
      const id = makeBoardId('stk')
      const node: BoardStickyNode = {
        id,
        x: Math.round(pt.x - 110),
        y: Math.round(pt.y - 75),
        width: 220,
        height: 155,
        text: '',
        bg: stickyColor,
      }
      commitDoc((prev) => ({ ...prev, stickies: [...prev.stickies, node] }))
      setEditingStickyId(id)
      setSelectedNode({ kind: 'sticky', id })
      setTool('select')
      return
    }

    if (tool === 'eraser') {
      setUndoStack((u) => [...u.slice(-49), structuredClone(doc)])
      eraseAt(pt)
      return
    }

    if (tool === 'pen' || tool === 'marker' || tool === 'highlighter') {
      const strokeColor = doc.paper === 'dark' && color === '#0F172A' ? '#F8FAFC' : color
      const stroke: BoardStroke = {
        id: makeBoardId('stk'),
        tool,
        color: tool === 'highlighter' ? (color === '#0F172A' ? '#FACC15' : color) : strokeColor,
        size: tool === 'highlighter' ? Math.max(20, strokeSize * 4.2) : tool === 'marker' ? Math.max(7, strokeSize * 1.9) : strokeSize,
        opacity: tool === 'highlighter' ? 0.34 : 1,
        points: [pt],
      }
      activeStrokeRef.current = stroke
      paintCanvas(stroke, null)
      return
    }

    if (tool === 'line' || tool === 'arrow' || tool === 'rect' || tool === 'circle' || tool === 'diamond') {
      const shapeColor = doc.paper === 'dark' && color === '#0F172A' ? '#60A5FA' : color
      const shape: BoardShape = {
        id: makeBoardId('shp'),
        kind: tool,
        color: shapeColor,
        size: Math.max(3, strokeSize),
        x1: pt.x,
        y1: pt.y,
        x2: pt.x,
        y2: pt.y,
      }
      activeShapeRef.current = shape
      paintCanvas(null, shape)
    }
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    }

    if (activePointersRef.current.size === 2 && pinchStartRef.current) {
      const pts = Array.from(activePointersRef.current.values())
      const stageRect = stageRef.current?.getBoundingClientRect()
      const dist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y))
      const midX = ((pts[0].x + pts[1].x) / 2) - (stageRect?.left ?? 0)
      const midY = ((pts[0].y + pts[1].y) / 2) - (stageRect?.top ?? 0)
      const start = pinchStartRef.current
      const nextZoom = Math.max(0.2, Math.min(4.0, start.cam.zoom * (dist / start.dist)))
      const worldMidX = (start.midX - start.cam.x) / start.cam.zoom
      const worldMidY = (start.midY - start.cam.y) / start.cam.zoom
      setCamera({
        zoom: Number(nextZoom.toFixed(3)),
        x: midX - worldMidX * nextZoom,
        y: midY - worldMidY * nextZoom,
      })
      return
    }

    if (panOriginRef.current) {
      setCamera((c) => ({
        ...c,
        x: panOriginRef.current!.startCamX + (e.clientX - panOriginRef.current!.x),
        y: panOriginRef.current!.startCamY + (e.clientY - panOriginRef.current!.y),
      }))
      return
    }

    const pt = screenToWorld(e.clientX, e.clientY)

    if (tool === 'eraser' && e.buttons > 0) {
      eraseAt(pt)
      return
    }

    if (activeStrokeRef.current) {
      const pts = activeStrokeRef.current.points
      const prev = pts[pts.length - 1]
      const minStep = 1.8 / Math.max(0.4, cameraRef.current.zoom)
      if (!prev || Math.hypot(pt.x - prev.x, pt.y - prev.y) >= minStep) {
        pts.push(pt)
        paintCanvas(activeStrokeRef.current, null)
      }
      return
    }

    if (activeShapeRef.current) {
      activeShapeRef.current = { ...activeShapeRef.current, x2: pt.x, y2: pt.y }
      paintCanvas(null, activeShapeRef.current)
    }
  }

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    activePointersRef.current.delete(e.pointerId)
    if (activePointersRef.current.size < 2) pinchStartRef.current = null
    panOriginRef.current = null

    if (activeStrokeRef.current) {
      const finished = activeStrokeRef.current
      activeStrokeRef.current = null
      commitDoc((prev) => ({ ...prev, strokes: [...prev.strokes, finished] }))
    }

    if (activeShapeRef.current) {
      const finished = activeShapeRef.current
      activeShapeRef.current = null
      if (Math.hypot(finished.x2 - finished.x1, finished.y2 - finished.y1) >= 6) {
        commitDoc((prev) => ({ ...prev, shapes: [...prev.shapes, finished] }))
      } else {
        paintCanvas()
      }
    }
  }

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const stageRect = stageRef.current?.getBoundingClientRect()
    if (!stageRect) return
    if (e.ctrlKey || e.metaKey || Math.abs(e.deltaY) > 0) {
      e.preventDefault()
      const sx = e.clientX - stageRect.left
      const sy = e.clientY - stageRect.top
      const factor = e.deltaY < 0 ? 1.12 : 0.89
      zoomAtPoint(cameraRef.current.zoom * factor, sx, sy)
    }
  }

  const handleUndo = () => {
    if (undoStack.length === 0) return
    const previous = undoStack[undoStack.length - 1]
    setUndoStack((u) => u.slice(0, -1))
    setRedoStack((r) => [...r, structuredClone(doc)])
    setBoardState((prev) => ({
      ...prev,
      boards: prev.boards.map((b) => (b.id === doc.id ? previous : b)),
    }))
  }

  const handleRedo = () => {
    if (redoStack.length === 0) return
    const next = redoStack[redoStack.length - 1]
    setRedoStack((r) => r.slice(0, -1))
    setUndoStack((u) => [...u, structuredClone(doc)])
    setBoardState((prev) => ({
      ...prev,
      boards: prev.boards.map((b) => (b.id === doc.id ? next : b)),
    }))
  }

  const renderCroppedSnapshotDataUrl = useCallback(async (forVision = false): Promise<string> => {
    const bounds = computeBoardContentBounds(doc)
    const pad = 72
    const worldW = Math.max(480, bounds.width + pad * 2)
    const worldH = Math.max(360, bounds.height + pad * 2)
    const scale = Math.min(2.0, 1600 / Math.max(worldW, worldH))
    const outW = Math.max(480, Math.round(worldW * scale))
    const outH = Math.max(360, Math.round(worldH * scale))

    const off = document.createElement('canvas')
    off.width = outW
    off.height = outH
    const ctx = off.getContext('2d')
    if (!ctx) return ''

    ctx.fillStyle = PAPER_BG[doc.paper]
    ctx.fillRect(0, 0, outW, outH)
    ctx.save()
    ctx.scale(scale, scale)
    ctx.translate(-(bounds.minX - pad), -(bounds.minY - pad))

    for (const im of doc.images ?? []) {
      try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image()
          el.onload = () => resolve(el)
          el.onerror = reject
          el.src = im.dataUrl
        })
        ctx.drawImage(img, im.x, im.y, im.width, im.height)
      } catch { /* ignore */ }
    }

    for (const s of doc.strokes) drawSmoothStroke(ctx, s, forVision)
    for (const sh of doc.shapes) drawShape(ctx, sh)

    for (const st of doc.stickies) {
      ctx.save()
      ctx.fillStyle = st.bg
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.16)'
      ctx.lineWidth = 2
      ctx.beginPath()
      if (typeof ctx.roundRect === 'function') ctx.roundRect(st.x, st.y, st.width, st.height, 14)
      else ctx.rect(st.x, st.y, st.width, st.height)
      ctx.fill()
      ctx.stroke()
      ctx.fillStyle = '#0F172A'
      ctx.font = '600 18px system-ui, -apple-system, sans-serif'
      drawWrappedText(ctx, st.text, st.x + 14, st.y + 30, st.width - 28, 25)
      ctx.restore()
    }

    for (const tx of doc.texts) {
      ctx.save()
      ctx.fillStyle = tx.color
      ctx.font = `${tx.bold ? '800' : '600'} ${tx.fontSize}px system-ui, -apple-system, sans-serif`
      drawWrappedText(ctx, tx.text, tx.x, tx.y + tx.fontSize, 620, tx.fontSize * 1.35)
      ctx.restore()
    }

    ctx.restore()
    return off.toDataURL('image/png')
  }, [doc])

  const handleExportPng = async () => {
    const url = await renderCroppedSnapshotDataUrl(false)
    if (!url) return
    const a = document.createElement('a')
    a.href = url
    a.download = `${(doc.title || 'smart-board').replace(/[^\w\u0600-\u06FF-]+/g, '-')}.png`
    a.click()
    notify(en ? 'Board exported as high-res PNG' : 'تم حفظ السبورة كصورة PNG عالية الدقة', 'success')
  }

  const handleExportPdf = () => {
    const mdLines = [
      `## ${doc.title}`,
      ...(aiResult ? ['', aiResult.cleanedText] : []),
      ...(aiResult?.solution ? ['', `### ${en ? 'Step-by-Step Solution' : 'الحل والشرح بالتفصيل'}`, aiResult.solution] : []),
      ...(doc.texts.length > 0 ? ['', `### ${en ? 'Board Text Notes' : 'نصوص السبورة'}`, ...doc.texts.map((t) => `- ${t.text}`)] : []),
      ...(doc.stickies.length > 0 ? ['', `### ${en ? 'Sticky Notes' : 'البطاقات اللاصقة'}`, ...doc.stickies.map((s) => `- ${s.text}`)] : []),
    ]
    const art = generatePdfArtifact({
      title: doc.title || (en ? '4uLife Smart Whiteboard' : 'سبورة 4uLife الذكية'),
      content: mdLines.join('\n') || (en ? 'Whiteboard Snapshot' : 'ملخص السبورة الذكية'),
      filename: `${(doc.title || 'whiteboard').replace(/[^\w\u0600-\u06FF-]+/g, '-')}.pdf`,
    })
    setPdfDoc({
      title: art.title,
      filename: art.filename,
      sizeBytes: art.sizeBytes,
      previewPages: art.previewPages,
      sourceMarkdown: art.sourceMarkdown,
      artifact: art,
    })
  }

  const runSmartAi = async (mode: SmartBoardAiMode, customPrompt?: string) => {
    const hasAnything = doc.strokes.length + doc.shapes.length + doc.texts.length + doc.stickies.length + (doc.images?.length ?? 0) > 0
    if (!hasAnything && !customPrompt?.trim()) {
      notify(
        en ? 'Write/draw on the board OR type an idea in the AI prompt box!' : 'اكتب أو ارسم على السبورة أو اكتب طلبك في خانة ذكاء السبورة!',
        'warning',
      )
      return
    }
    setAiBusy(true)
    setAiSheetOpen(true)
    setAddedAiTaskIds({})
    try {
      const img = hasAnything ? await renderCroppedSnapshotDataUrl(true) : undefined
      const res = await analyzeWhiteboardWithAi({
        imageDataUrl: img,
        doc,
        mode,
        language,
        customPrompt: customPrompt?.trim() || undefined,
      })
      setAiResult(res)
      notify(
        res.source === 'cloud-vision'
          ? (en ? 'Gemini 4 Vision analyzed your board!' : 'تم تحليل السبورة بذكاء Gemini 4 Vision!')
          : (en ? 'Offline mode: organized typed board notes.' : 'وضع أوفلاين: تم استخراج النصوص المكتوبة على السبورة.'),
        'success',
      )
    } catch {
      const offline = extractBoardContentOffline(doc, en)
      setAiResult(offline)
    } finally {
      setAiBusy(false)
    }
  }

  const handleGenerateAiImageOnBoard = async () => {
    const prompt = aiPromptInput.trim() || doc.title || (en ? 'Clean modern architecture diagram' : 'رسم توضيحي هندسي منظم')
    setAiImgBusy(true)
    try {
      const res = await runCloudGenerateImage({ prompt, style: 'illustration', aspectRatio: '4:3' })
      const center = screenToWorld(stageSize.width / 2, stageSize.height / 2)
      const node: BoardImageNode = {
        id: makeBoardId('img'),
        x: Math.round(center.x - 170),
        y: Math.round(center.y - 130),
        width: 340,
        height: 260,
        dataUrl: res.imageDataUrl,
        label: prompt.slice(0, 40),
      }
      commitDoc((prev) => ({ ...prev, images: [...(prev.images ?? []), node] }))
      notify(en ? 'AI illustration placed onto your board!' : 'تم توليد الصورة وإضافتها على السبورة!', 'success')
      setAiPromptInput('')
      setAiSheetOpen(false)
    } catch (err) {
      notify(err instanceof Error ? err.message : (en ? 'Image generation failed' : 'تعذر توليد الصورة'), 'warning')
    } finally {
      setAiImgBusy(false)
    }
  }

  const handleUploadPhotoToBoard = (file: File | null) => {
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      const dataUrl = String(reader.result ?? '')
      if (!dataUrl.startsWith('data:image/')) return
      const center = screenToWorld(stageSize.width / 2, stageSize.height / 2)
      const node: BoardImageNode = {
        id: makeBoardId('img'),
        x: Math.round(center.x - 160),
        y: Math.round(center.y - 130),
        width: 320,
        height: 250,
        dataUrl,
        label: file.name,
      }
      commitDoc((prev) => ({ ...prev, images: [...(prev.images ?? []), node] }))
      notify(en ? 'Image added to board' : 'تمت إضافة الصورة على السبورة', 'success')
    }
    reader.readAsDataURL(file)
  }

  const applyDiagramToBoard = (replaceBoard: boolean) => {
    if (!aiResult) return
    const diagram = aiResult.diagram ?? {
      center: aiResult.title,
      branches: aiResult.sections.map((s) => ({ heading: s.heading, bullets: s.bullets })),
    }
    if (diagram.branches.length === 0) {
      applyCleanTextToBoard(replaceBoard)
      return
    }

    const bounds = replaceBoard ? { empty: true, minX: 0, minY: 0, maxX: 0, maxY: 0 } : computeBoardContentBounds(doc)
    const originX = bounds.empty ? 520 : Math.round(bounds.maxX + 380)
    const originY = bounds.empty ? 320 : Math.round(bounds.minY + 300)

    const newStickies: BoardStickyNode[] = []
    const newShapes: BoardShape[] = []
    const newTexts: BoardTextNode[] = []

    const centerW = 240
    const centerH = 105
    newStickies.push({
      id: makeBoardId('stk'),
      x: originX - centerW / 2,
      y: originY - centerH / 2,
      width: centerW,
      height: centerH,
      bg: '#BAE6FD',
      text: `🎯 ${diagram.center}`,
    })

    const count = diagram.branches.length
    const rx = Math.max(330, count * 60)
    const ry = Math.max(240, count * 42)
    const arrowColor = doc.paper === 'dark' ? '#60A5FA' : '#2563EB'

    diagram.branches.forEach((br, idx) => {
      const angle = (idx / count) * Math.PI * 2 - Math.PI / 2
      const bx = Math.round(originX + Math.cos(angle) * rx - 130)
      const by = Math.round(originY + Math.sin(angle) * ry - 85)
      newStickies.push({
        id: makeBoardId('stk'),
        x: bx,
        y: by,
        width: 260,
        height: 175,
        bg: STICKY_COLORS[(idx + 1) % STICKY_COLORS.length],
        text: `${br.heading}\n\n${br.bullets.map((b) => `• ${b}`).join('\n')}`,
      })
      newShapes.push({
        id: makeBoardId('shp'),
        kind: 'arrow',
        color: arrowColor,
        size: 3,
        x1: originX + Math.cos(angle) * (centerW * 0.52),
        y1: originY + Math.sin(angle) * (centerH * 0.52),
        x2: bx + 130 - Math.cos(angle) * 130,
        y2: by + 85 - Math.sin(angle) * 85,
      })
    })

    if (aiResult.solution) {
      newStickies.push({
        id: makeBoardId('stk'),
        x: originX - 220,
        y: originY + ry + 130,
        width: 440,
        height: 240,
        bg: '#BBF7D0',
        text: `✅ ${en ? 'Step-by-Step Solution' : 'الحل والشرح'}\n\n${aiResult.solution}`,
      })
    }

    commitDoc((prev) => ({
      ...prev,
      title: aiResult.title || prev.title,
      strokes: replaceBoard ? [] : prev.strokes,
      shapes: replaceBoard ? newShapes : [...prev.shapes, ...newShapes],
      texts: replaceBoard ? newTexts : [...prev.texts, ...newTexts],
      stickies: replaceBoard ? newStickies : [...prev.stickies, ...newStickies],
    }))
    setAiSheetOpen(false)
    window.setTimeout(() => fitToContent(), 80)
    notify(en ? 'Placed smart visual Mind Map on your infinite canvas!' : 'تم رسم الخريطة الذهنية الذكية على السبورة!', 'success')
  }

  const applyCleanTextToBoard = (replaceHandwriting: boolean) => {
    if (!aiResult) return
    const bounds = replaceHandwriting ? { empty: true, minX: 40, minY: 40, maxX: 40, maxY: 40 } : computeBoardContentBounds(doc)
    const startX = bounds.empty ? 50 : Math.round(bounds.maxX + 70)
    const startY = bounds.empty ? 65 : Math.round(bounds.minY)

    const newTexts: BoardTextNode[] = []
    const newStickies: BoardStickyNode[] = []

    const headingColor = doc.paper === 'dark' ? '#F8FAFC' : '#0F172A'
    newTexts.push({
      id: makeBoardId('txt'),
      x: startX,
      y: startY,
      text: aiResult.title,
      color: headingColor,
      fontSize: 32,
      bold: true,
    })

    if (aiResult.solution) {
      newStickies.push({
        id: makeBoardId('stk'),
        x: startX,
        y: startY + 60,
        width: 380,
        height: 260,
        bg: '#BBF7D0',
        text: `✅ ${en ? 'Solution' : 'الحل بالتفصيل'}\n\n${aiResult.solution}`,
      })
    } else if (aiResult.sections.length > 0) {
      aiResult.sections.slice(0, 6).forEach((sec, i) => {
        const col = i % 2
        const row = Math.floor(i / 2)
        newStickies.push({
          id: makeBoardId('stk'),
          x: startX + col * 300,
          y: startY + 60 + row * 220,
          width: 280,
          height: 200,
          bg: STICKY_COLORS[i % STICKY_COLORS.length],
          text: `${sec.heading}\n\n${sec.bullets.map((b) => `• ${b}`).join('\n')}`,
        })
      })
    } else if (aiResult.cleanedText) {
      newStickies.push({
        id: makeBoardId('stk'),
        x: startX,
        y: startY + 60,
        width: 360,
        height: 260,
        bg: STICKY_COLORS[0],
        text: aiResult.cleanedText,
      })
    }

    commitDoc((prev) => ({
      ...prev,
      title: aiResult.title || prev.title,
      strokes: replaceHandwriting ? [] : prev.strokes,
      texts: replaceHandwriting ? newTexts : [...prev.texts, ...newTexts],
      stickies: replaceHandwriting ? newStickies : [...prev.stickies, ...newStickies],
    }))
    setAiSheetOpen(false)
    window.setTimeout(() => fitToContent(), 80)
    notify(
      replaceHandwriting
        ? (en ? 'Replaced handwriting with clean organized cards!' : 'تم تحويل خط اليد إلى بطاقات مرتبة ونظيفة على السبورة!')
        : (en ? 'Added clean organized cards to board!' : 'تمت إضافة البطاقات المرتبة على السبورة!'),
      'success',
    )
  }

  /** Rock-solid Quick Add Task directly from Whiteboard HUD (with optional live Task Sticky pinned onto board!). */
  const openQuickTaskModal = () => {
    closeAllPopovers()
    let prefill = ''
    if (selectedNode?.kind === 'sticky') {
      const found = doc.stickies.find((s) => s.id === selectedNode.id)
      if (found?.text.trim()) prefill = found.text.trim().split(/\r?\n/)[0].slice(0, 120)
    } else if (selectedNode?.kind === 'text') {
      const found = doc.texts.find((t) => t.id === selectedNode.id)
      if (found?.text.trim()) prefill = found.text.trim().split(/\r?\n/)[0].slice(0, 120)
    }
    setQuickTaskTitle(prefill)
    setQuickTaskDate(todayKey())
    setQuickTaskPriority('medium')
    setQuickTaskOpen(true)
  }

  const handleSubmitQuickTask = async (e: React.FormEvent) => {
    e.preventDefault()
    const cleanTitle = quickTaskTitle.trim().slice(0, 140)
    if (!cleanTitle || quickTaskBusy) return
    setQuickTaskBusy(true)
    try {
      const dueDate = /^\d{4}-\d{2}-\d{2}$/.test(quickTaskDate) ? quickTaskDate : todayKey()
      const priority = normalizeTaskPriority(quickTaskPriority)
      await createTask({
        title: cleanTitle,
        description: en ? `Created from Smart Whiteboard (${doc.title})` : `مضافة من السبورة الذكية (${doc.title})`,
        subjectId: null,
        dueDate,
        dueTime: '',
        priority,
        category: 'study',
        estimatedMinutes: 30,
      })

      if (quickTaskPinCard) {
        const stageRect = stageRef.current?.getBoundingClientRect()
        const cx = stageRect ? stageRect.left + stageRect.width / 2 : 200
        const cy = stageRect ? stageRect.top + stageRect.height / 2 : 220
        const worldPt = screenToWorld(cx, cy)
        const cardId = makeBoardId('stk')
        const taskSticky: BoardStickyNode = {
          id: cardId,
          x: Math.round(worldPt.x - 115 + (Math.random() * 30 - 15)),
          y: Math.round(worldPt.y - 70 + (Math.random() * 30 - 15)),
          width: 230,
          height: 135,
          bg: '#BBF7D0',
          text: `✅ ${cleanTitle}\n📅 ${dueDate}`,
          taskAdded: true,
        }
        commitDoc((prev) => ({ ...prev, stickies: [...prev.stickies, taskSticky] }))
        setAddedNodeTaskIds((prev) => ({ ...prev, [cardId]: true }))
      }

      notify(
        en ? `Added "${cleanTitle}" to My Tasks!` : `تمت إضافة «${cleanTitle}» إلى قائمة المهام بنجاح ✅`,
        'success',
      )
      setQuickTaskTitle('')
      setQuickTaskOpen(false)
    } catch (err) {
      notify(
        err instanceof Error ? err.message : (en ? 'Could not save task' : 'تعذر حفظ المهمة — حاول مرة أخرى'),
        'warning',
      )
    } finally {
      setQuickTaskBusy(false)
    }
  }

  /** Rock-solid AI extracted bulk task saver (normalized priority, guaranteed valid date, try/catch + per-row feedback!). */
  const addSelectedTasksToApp = async () => {
    if (!aiResult || addingAiTasksBusy) return
    const chosen = aiResult.tasks.filter((t) => t.selected && t.title.trim())
    if (chosen.length === 0) {
      notify(en ? 'Select at least one task first.' : 'اختر مهمة واحدة على الأقل.', 'warning')
      return
    }
    setAddingAiTasksBusy(true)
    const fallbackDate = todayKey()
    let added = 0
    const nextAddedMap: Record<string, boolean> = {}
    try {
      for (const item of chosen) {
        const dueDate = /^\d{4}-\d{2}-\d{2}$/.test(item.dueDate) ? item.dueDate : fallbackDate
        await createTask({
          title: item.title.trim().slice(0, 140),
          description: en ? `Created from Smart Whiteboard (${doc.title})` : `مضافة من السبورة الذكية (${doc.title})`,
          subjectId: null,
          dueDate,
          dueTime: '',
          priority: normalizeTaskPriority(item.priority),
          category: item.category || 'study',
          estimatedMinutes: 30,
        })
        added += 1
        nextAddedMap[item.id] = true
      }
      setAddedAiTaskIds((prev) => ({ ...prev, ...nextAddedMap }))
      notify(
        en ? `Added ${added} task(s) directly to My Tasks!` : `تمت إضافة ${added} مهام مباشرة إلى قائمة المهام بنجاح ✅`,
        'success',
      )
    } catch (err) {
      notify(
        err instanceof Error ? err.message : (en ? 'Could not add tasks' : 'حدث خطأ أثناء إضافة المهام'),
        'warning',
      )
    } finally {
      setAddingAiTasksBusy(false)
    }
  }

  const addSelectedAsCompanyOkrs = async () => {
    if (!aiResult) return
    const chosen = aiResult.tasks.filter((t) => t.selected && t.title.trim())
    if (chosen.length === 0) return
    try {
      const s = getState()
      const curHub: CompanyHubData = s.settings.companyHub ?? {
        profile: { name: '', tagline: '', vision: '', industry: 'Technology / Software', stage: 'mvp', currency: 'EGP', monthlyRevenueTarget: 50000, cashReserve: 0 },
        okrs: [], projects: [], transactions: [], team: [], decisions: [],
      }
      const newOkrs: CompanyOkr[] = chosen.map((c) => ({
        id: createId('okr'),
        title: c.title,
        quarter: 'Q1',
        category: 'growth',
        priority: c.priority === 'urgent' ? 'high' : 'medium',
        owner: '',
        targetDate: /^\d{4}-\d{2}-\d{2}$/.test(c.dueDate) ? c.dueDate : todayKey(),
        keyResults: [],
        progress: 0,
        status: 'on_track',
        createdAt: nowIso(),
      }))
      await updateSettings({ companyHub: { ...curHub, okrs: [...newOkrs, ...curHub.okrs] } })
      notify(en ? `Added ${newOkrs.length} OKR(s) to My Company!` : `تمت إضافة ${newOkrs.length} أهداف مباشرة إلى شركتي!`, 'success')
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Error', 'warning')
    }
  }

  const saveResultAsNote = async () => {
    if (!aiResult) return
    try {
      await createQuickNote({
        title: aiResult.title || doc.title,
        body: aiResult.solution ? `${aiResult.cleanedText}\n\n${aiResult.solution}` : aiResult.cleanedText,
        language: 'text',
      })
      notify(en ? 'Saved clean notes to Quick Notes!' : 'تم حفظ الملخص المرتب في الملاحظات السريعة!', 'success')
    } catch {
      notify(en ? 'Could not save note' : 'تعذر حفظ الملاحظة', 'warning')
    }
  }

  /** Rock-solid 1-tap Sticky / TextBox -> Task button (immune to touch drag cancellation!). */
  const addSingleTextAsTask = async (nodeId: string, text: string) => {
    const clean = text.trim().split(/\r?\n/)[0]?.replace(/^[✅•\-*\s]+/, '').trim().slice(0, 140)
    if (!clean) {
      notify(en ? 'Write something in the note first!' : 'اكتب نص المهمة داخل البطاقة الأول!', 'warning')
      return
    }
    try {
      await createTask({
        title: clean,
        description: text.trim().length > clean.length ? text.trim() : (en ? `From Whiteboard (${doc.title})` : `من السبورة الذكية (${doc.title})`),
        subjectId: null,
        dueDate: todayKey(),
        dueTime: '',
        priority: 'medium',
        category: 'study',
        estimatedMinutes: 30,
      })
      setAddedNodeTaskIds((prev) => ({ ...prev, [nodeId]: true }))
      commitDoc((prev) => ({
        ...prev,
        stickies: prev.stickies.map((s) => (s.id === nodeId ? { ...s, taskAdded: true } : s)),
        texts: prev.texts.map((t) => (t.id === nodeId ? { ...t, taskAdded: true } : t)),
      }), false)
      notify(en ? `Added "${clean}" to My Tasks!` : `تمت إضافة «${clean}» إلى المهام بنجاح ✅`, 'success')
    } catch (err) {
      notify(err instanceof Error ? err.message : (en ? 'Failed to add task' : 'تعذر إضافة المهمة'), 'warning')
    }
  }

  const startDragNode = (
    e: React.PointerEvent,
    kind: 'sticky' | 'text' | 'image',
    id: string,
    origX: number,
    origY: number,
  ) => {
    // Never hijack clicks/taps on action buttons or textareas inside nodes!
    const targetEl = e.target as HTMLElement | null
    if (targetEl?.closest('button, textarea, input')) return
    e.stopPropagation()
    setSelectedNode({ kind, id })
    dragNodeRef.current = { kind, id, startX: e.clientX, startY: e.clientY, origX, origY }
    const onMove = (ev: PointerEvent) => {
      if (!dragNodeRef.current) return
      const z = Math.max(0.2, cameraRef.current.zoom)
      const nx = Math.round(dragNodeRef.current.origX + (ev.clientX - dragNodeRef.current.startX) / z)
      const ny = Math.round(dragNodeRef.current.origY + (ev.clientY - dragNodeRef.current.startY) / z)
      commitDoc((prev) => ({
        ...prev,
        stickies: kind === 'sticky' ? prev.stickies.map((s) => (s.id === id ? { ...s, x: nx, y: ny } : s)) : prev.stickies,
        texts: kind === 'text' ? prev.texts.map((t) => (t.id === id ? { ...t, x: nx, y: ny } : t)) : prev.texts,
        images: kind === 'image' ? (prev.images ?? []).map((im) => (im.id === id ? { ...im, x: nx, y: ny } : im)) : prev.images,
      }), false)
    }
    const onUp = () => {
      dragNodeRef.current = null
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  const createNewBoard = () => {
    const nextNum = boardState.boards.length + 1
    const fresh = createEmptyBoard(en ? `Smart Board ${nextNum}` : `السبورة الذكية ${nextNum}`, doc.paper)
    setBoardState((prev) => ({ activeId: fresh.id, boards: [fresh, ...prev.boards] }))
    setUndoStack([])
    setRedoStack([])
    setCamera({ x: 0, y: 0, zoom: 1 })
    setAiResult(null)
    setShowMoreMenu(false)
  }

  const deleteCurrentBoard = () => {
    if (boardState.boards.length <= 1) {
      commitDoc((prev) => ({ ...prev, strokes: [], shapes: [], texts: [], stickies: [], images: [] }))
      setAiResult(null)
      return
    }
    setBoardState((prev) => {
      const remaining = prev.boards.filter((b) => b.id !== doc.id)
      return { activeId: remaining[0].id, boards: remaining }
    })
    setAiResult(null)
  }

  const isInkTool = tool === 'pen' || tool === 'marker' || tool === 'highlighter'
  const isShapeTool = ['line', 'arrow', 'rect', 'circle', 'diamond'].includes(tool)
  const activeSwatchColor = tool === 'sticky' ? stickyColor : color
  const isBoardEmpty = doc.strokes.length === 0 && doc.stickies.length === 0 && doc.texts.length === 0 && (doc.images?.length ?? 0) === 0

  const boardUi = (
    <section className={`swb-shell ${fullscreen ? 'swb-shell--fullscreen' : ''}`} aria-label={en ? 'Smart Whiteboard' : 'السبورة الذكية'}>
      <input
        ref={photoInputRef}
        type="file"
        hidden
        accept="image/*"
        onChange={(e) => {
          handleUploadPhotoToBoard(e.target.files?.[0] ?? null)
          e.target.value = ''
        }}
      />

      {/* 100% Edge-to-Edge Full-Bleed Infinite Workspace */}
      <div className="swb-workspace">
        <div
          className="swb-stage swb-stage--infinite"
          ref={stageRef}
          onWheel={handleWheel}
        >
          <canvas
            ref={canvasRef}
            className="swb-canvas swb-canvas--infinite"
            style={{
              cursor: tool === 'pan' ? 'grab' : tool === 'select' ? 'default' : tool === 'text' ? 'text' : 'crosshair',
            }}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
          />

          {/* World-Space GPU Overlay Layer — Pixel-Locked to Infinite Camera */}
          <div
            className="swb-world-layer"
            style={{
              transform: `translate(${camera.x}px, ${camera.y}px) scale(${camera.zoom})`,
            }}
          >
            {/* Interactive Draggable Image Nodes */}
            {(doc.images ?? []).map((im) => {
              const isSelected = selectedNode?.kind === 'image' && selectedNode.id === im.id
              return (
                <div
                  key={im.id}
                  className={`swb-img-node ${isSelected ? 'swb-img-node--selected' : ''}`}
                  style={{ left: im.x, top: im.y, width: im.width, height: im.height }}
                  onPointerDown={(e) => startDragNode(e, 'image', im.id, im.x, im.y)}
                >
                  <img src={im.dataUrl} alt={im.label || 'Board image'} draggable={false} />
                  <div className="swb-img-node__bar">
                    <button
                      type="button"
                      className="swb-node-btn"
                      title={en ? 'Smaller' : 'تصغير'}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation()
                        commitDoc((prev) => ({
                          ...prev,
                          images: (prev.images ?? []).map((x) => x.id === im.id ? { ...x, width: Math.max(140, Math.round(x.width * 0.85)), height: Math.max(120, Math.round(x.height * 0.85)) } : x),
                        }))
                      }}
                    >−</button>
                    <button
                      type="button"
                      className="swb-node-btn"
                      title={en ? 'Larger' : 'تكبير'}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation()
                        commitDoc((prev) => ({
                          ...prev,
                          images: (prev.images ?? []).map((x) => x.id === im.id ? { ...x, width: Math.min(960, Math.round(x.width * 1.18)), height: Math.min(960, Math.round(x.height * 1.18)) } : x),
                        }))
                      }}
                    >+</button>
                    <button
                      type="button"
                      className="swb-node-btn"
                      title={en ? 'Delete image' : 'حذف'}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation()
                        commitDoc((prev) => ({ ...prev, images: (prev.images ?? []).filter((x) => x.id !== im.id) }))
                      }}
                    >
                      <CloseIcon size={13} />
                    </button>
                  </div>
                </div>
              )
            })}

            {/* Interactive Draggable Sticky Notes (Touch-Safe 1-Tap Add-Task Button!) */}
            {doc.stickies.map((st) => {
              const isSelected = selectedNode?.kind === 'sticky' && selectedNode.id === st.id
              const isEditing = editingStickyId === st.id
              const isAdded = Boolean(st.taskAdded || addedNodeTaskIds[st.id])
              return (
                <div
                  key={st.id}
                  className={`swb-sticky ${isSelected ? 'swb-sticky--selected' : ''}`}
                  style={{
                    left: st.x,
                    top: st.y,
                    width: st.width,
                    minHeight: st.height,
                    background: st.bg,
                  }}
                  onPointerDown={(e) => {
                    if (!isEditing) startDragNode(e, 'sticky', st.id, st.x, st.y)
                  }}
                  onDoubleClick={(e) => {
                    e.stopPropagation()
                    setEditingStickyId(st.id)
                  }}
                >
                  <div className="swb-sticky__bar">
                    <span className="swb-sticky__drag">⋮⋮</span>
                    <div className="row" style={{ gap: 4 }}>
                      <button
                        type="button"
                        className={`swb-node-btn swb-node-btn--task ${isAdded ? 'swb-node-btn--done' : ''}`}
                        title={isAdded ? (en ? 'Added to My Tasks' : 'تمت الإضافة للمهام') : (en ? 'Add to My Tasks' : 'أضف للمهام')}
                        onPointerDown={(e) => e.stopPropagation()}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={(e) => {
                          e.stopPropagation()
                          void addSingleTextAsTask(st.id, st.text)
                        }}
                      >
                        {isAdded ? <CheckIcon size={13} /> : <CheckSquareIcon size={13} />}
                        <span>{isAdded ? (en ? 'Added' : 'أُضيفت') : (en ? '+ Task' : '+ مهمة')}</span>
                      </button>
                      <button
                        type="button"
                        className="swb-node-btn"
                        title={en ? 'Delete sticky' : 'حذف'}
                        onPointerDown={(e) => e.stopPropagation()}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={(e) => {
                          e.stopPropagation()
                          commitDoc((prev) => ({ ...prev, stickies: prev.stickies.filter((item) => item.id !== st.id) }))
                        }}
                      >
                        <CloseIcon size={13} />
                      </button>
                    </div>
                  </div>
                  <textarea
                    className="swb-sticky__input"
                    value={st.text}
                    placeholder={en ? 'Write a note or task…' : 'اكتب ملاحظة أو مهمة…'}
                    onFocus={() => setEditingStickyId(st.id)}
                    onBlur={() => setEditingStickyId(null)}
                    onPointerDown={(e) => e.stopPropagation()}
                    onChange={(e) => commitDoc((prev) => ({
                      ...prev,
                      stickies: prev.stickies.map((item) => (item.id === st.id ? { ...item, text: e.target.value } : item)),
                    }), false)}
                  />
                </div>
              )
            })}

            {/* Interactive Draggable Text Boxes (Touch-Safe 1-Tap Add-Task Button!) */}
            {doc.texts.map((tx) => {
              const isSelected = selectedNode?.kind === 'text' && selectedNode.id === tx.id
              const isEditing = editingTextId === tx.id
              const isAdded = Boolean(tx.taskAdded || addedNodeTaskIds[tx.id])
              return (
                <div
                  key={tx.id}
                  className={`swb-textbox ${isSelected ? 'swb-textbox--selected' : ''}`}
                  style={{ left: tx.x, top: tx.y, color: tx.color }}
                  onPointerDown={(e) => {
                    if (!isEditing) startDragNode(e, 'text', tx.id, tx.x, tx.y)
                  }}
                  onDoubleClick={(e) => {
                    e.stopPropagation()
                    setEditingTextId(tx.id)
                  }}
                >
                  <div className="swb-textbox__tools">
                    <button
                      type="button"
                      className={`swb-node-btn swb-node-btn--task ${isAdded ? 'swb-node-btn--done' : ''}`}
                      title={en ? 'Add to My Tasks' : 'أضف للمهام'}
                      onPointerDown={(e) => e.stopPropagation()}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={(e) => {
                        e.stopPropagation()
                        void addSingleTextAsTask(tx.id, tx.text)
                      }}
                    >
                      {isAdded ? <CheckIcon size={13} /> : <CheckSquareIcon size={13} />}
                      <span>{isAdded ? (en ? 'Added' : 'أُضيفت') : (en ? '+ Task' : '+ مهمة')}</span>
                    </button>
                    <button
                      type="button"
                      className="swb-node-btn"
                      title={en ? 'Delete text' : 'حذف'}
                      onPointerDown={(e) => e.stopPropagation()}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={(e) => {
                        e.stopPropagation()
                        commitDoc((prev) => ({ ...prev, texts: prev.texts.filter((item) => item.id !== tx.id) }))
                      }}
                    >
                      <CloseIcon size={13} />
                    </button>
                  </div>
                  <textarea
                    className="swb-textbox__input"
                    rows={Math.max(1, tx.text.split('\n').length)}
                    value={tx.text}
                    autoFocus={isEditing}
                    style={{ fontWeight: tx.bold ? 800 : 600, fontSize: Math.max(15, Math.min(44, tx.fontSize * 0.72)), color: tx.color }}
                    placeholder={en ? 'Type here…' : 'اكتب هنا…'}
                    onFocus={() => setEditingTextId(tx.id)}
                    onBlur={() => setEditingTextId(null)}
                    onPointerDown={(e) => e.stopPropagation()}
                    onChange={(e) => commitDoc((prev) => ({
                      ...prev,
                      texts: prev.texts.map((item) => (item.id === tx.id ? { ...item, text: e.target.value } : item)),
                    }), false)}
                  />
                </div>
              )
            })}
          </div>

          {/* Floating Glass Top HUD — Fits 100% Inside 360px Mobile With Zero Overflow & Maximum Canvas! */}
          <div className="swb-hud-top">
            <div className="swb-hud-pill">
              <button
                type="button"
                className="swb-hud-icon"
                disabled={undoStack.length === 0}
                title={en ? 'Undo' : 'تراجع'}
                aria-label={en ? 'Undo' : 'تراجع'}
                onClick={handleUndo}
              >
                <UndoIcon size={16} />
              </button>
              <button
                type="button"
                className="swb-hud-icon"
                disabled={redoStack.length === 0}
                title={en ? 'Redo' : 'إعادة'}
                aria-label={en ? 'Redo' : 'إعادة'}
                onClick={handleRedo}
              >
                <RedoIcon size={16} />
              </button>
              <button
                type="button"
                className="swb-hud-zoom-tag"
                title={en ? 'Fit all content' : 'توسيط كل المحتوى'}
                onClick={fitToContent}
              >
                {Math.round(camera.zoom * 100)}%
              </button>
            </div>

            <div className="swb-hud-pill swb-hud-pill--right">
              <button
                type="button"
                className={`swb-task-pill ${quickTaskOpen ? 'swb-task-pill--on' : ''}`}
                aria-expanded={quickTaskOpen}
                onClick={openQuickTaskModal}
              >
                <CheckSquareIcon size={14} />
                <span>{en ? '+ Task' : '+ مهمة'}</span>
              </button>

              <button
                type="button"
                className={`swb-smart-pill ${aiSheetOpen ? 'swb-smart-pill--on' : ''}`}
                aria-expanded={aiSheetOpen}
                onClick={() => { closeAllPopovers(); setAiSheetOpen((v) => !v) }}
              >
                <WandSparkIcon size={14} />
                <span>{en ? 'Smart AI' : 'ذكاء'}</span>
              </button>

              <button
                type="button"
                className={`swb-hud-icon ${showMoreMenu ? 'swb-hud-icon--active' : ''}`}
                aria-label={en ? 'Board menu' : 'خيارات السبورة'}
                title={en ? 'Boards, Paper & Export' : 'السبورات والخلفية والتصدير'}
                onClick={() => { setShowShapesMenu(false); setShowInkMenu(false); setShowMoreMenu((v) => !v) }}
              >
                <span style={{ fontWeight: 900, fontSize: 16, lineHeight: 1 }}>⋯</span>
              </button>

              <button
                type="button"
                className={`swb-hud-icon ${fullscreen ? 'swb-hud-icon--active' : ''}`}
                aria-label={fullscreen ? (en ? 'Exit fullscreen' : 'إنهاء ملء الشاشة') : (en ? 'True Fullscreen Canvas' : 'ملء الشاشة الكامل')}
                title={fullscreen ? (en ? 'Exit fullscreen' : 'إنهاء ملء الشاشة') : (en ? 'Fullscreen' : 'ملء الشاشة')}
                onClick={() => setFullscreen((v) => !v)}
              >
                {fullscreen ? <MinimizeIcon size={16} /> : <MaximizeIcon size={16} />}
              </button>
            </div>
          </div>

          {/* Board Options / Switcher Popover */}
          {showMoreMenu && (
            <div className="swb-more-popover" onClick={(e) => e.stopPropagation()}>
              <div className="row" style={{ gap: 4 }}>
                <select
                  className="swb-select"
                  style={{ maxWidth: 'none', flex: 1 }}
                  value={doc.id}
                  aria-label={en ? 'Select board' : 'اختر السبورة'}
                  onChange={(e) => {
                    setBoardState((prev) => ({ ...prev, activeId: e.target.value }))
                    setAiResult(null)
                    setCamera({ x: 0, y: 0, zoom: 1 })
                  }}
                >
                  {boardState.boards.map((b) => (
                    <option key={b.id} value={b.id}>{b.title}</option>
                  ))}
                </select>
                <button type="button" className="ai-hdr-btn" title={en ? 'New Board' : 'سبورة جديدة'} onClick={createNewBoard}>
                  <PlusIcon size={15} />
                </button>
              </div>
              <input
                className="input"
                value={doc.title}
                maxLength={60}
                placeholder={en ? 'Rename board…' : 'تسمية السبورة…'}
                onChange={(e) => commitDoc((prev) => ({ ...prev, title: e.target.value }), false)}
                style={{ padding: '6px 8px', fontSize: 12 }}
              />
              <select
                className="swb-select"
                style={{ maxWidth: 'none', width: '100%' }}
                value={doc.paper}
                aria-label={en ? 'Board background' : 'خلفية السبورة'}
                onChange={(e) => commitDoc((prev) => ({ ...prev, paper: e.target.value as BoardPaper }))}
              >
                <option value="dots">{en ? 'Infinite Dots' : 'منقّط لانهائي'}</option>
                <option value="grid">{en ? 'Engineering Grid' : 'مربعات هندسية'}</option>
                <option value="lined">{en ? 'Notebook Lined' : 'دفتر مسطّر'}</option>
                <option value="white">{en ? 'Clean White' : 'أبيض نقي'}</option>
                <option value="cream">{en ? 'Warm Cream' : 'ورق كريمي'}</option>
                <option value="dark">{en ? 'Dark Obsidian Board' : 'سبورة داكنة'}</option>
              </select>
              <div className="row" style={{ gap: 4 }}>
                <button type="button" className="swb-more-item" style={{ flex: 1, justifyContent: 'center' }} onClick={() => zoomAtPoint(camera.zoom * 0.85, stageSize.width / 2, stageSize.height / 2)}>− {en ? 'Zoom' : 'تصغير'}</button>
                <button type="button" className="swb-more-item" style={{ flex: 1, justifyContent: 'center' }} onClick={() => zoomAtPoint(camera.zoom * 1.18, stageSize.width / 2, stageSize.height / 2)}>+ {en ? 'Zoom' : 'تكبير'}</button>
              </div>
              <button type="button" className="swb-more-item" onClick={() => { setShowMoreMenu(false); photoInputRef.current?.click() }}>
                <ImageIcon size={14} /><span>{en ? 'Insert Photo' : 'إدراج صورة من الجهاز'}</span>
              </button>
              <button type="button" className="swb-more-item" onClick={() => { setShowMoreMenu(false); fitToContent() }}>
                <MoveIcon size={14} /><span>{en ? 'Fit All Content' : 'توسيط كل المحتوى'}</span>
              </button>
              <button type="button" className="swb-more-item" onClick={() => { setShowMoreMenu(false); void handleExportPng() }}>
                <DownloadIcon size={14} /><span>{en ? 'Export High-Res PNG' : 'حفظ صورة PNG'}</span>
              </button>
              <button type="button" className="swb-more-item" onClick={() => { setShowMoreMenu(false); handleExportPdf() }}>
                <FileDocIcon size={14} /><span>{en ? 'Open / Export PDF' : 'فتح وتصدير PDF'}</span>
              </button>
              <button type="button" className="swb-more-item swb-more-item--danger" onClick={() => { setShowMoreMenu(false); deleteCurrentBoard() }}>
                <TrashIcon size={14} /><span>{en ? 'Clear / Delete Board' : 'مسح السبورة'}</span>
              </button>
            </div>
          )}

          {/* Subtle Single-Line Whisper Hint (vanishes immediately once user touches the board) */}
          {isBoardEmpty && !hasInteracted && (
            <div className="swb-whisper-hint" aria-hidden="true">
              {en ? 'Pinch with 2 fingers to zoom & pan freely' : 'اسحب وكبّر بإصبعين بحرية في أي اتجاه'}
            </div>
          )}

          {/* Dedicated Quick Add Task Floating Sheet directly on Whiteboard! */}
          {quickTaskOpen && (
            <div className="swb-quick-task-backdrop" role="dialog" aria-modal="true" aria-label={en ? 'Add Task from Whiteboard' : 'إضافة مهمة من السبورة'} onClick={() => setQuickTaskOpen(false)}>
              <form className="swb-quick-task-card" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { void handleSubmitQuickTask(e) }}>
                <div className="row row--between" style={{ marginBottom: 10 }}>
                  <div className="row" style={{ gap: 6 }}>
                    <CheckSquareIcon size={16} />
                    <strong>{en ? 'Add Task to My Tasks' : 'إضافة مهمة مباشرة من السبورة'}</strong>
                  </div>
                  <button type="button" className="ai-hdr-btn" aria-label={en ? 'Close' : 'إغلاق'} onClick={() => setQuickTaskOpen(false)}>
                    <CloseIcon size={15} />
                  </button>
                </div>

                <input
                  className="input"
                  autoFocus
                  value={quickTaskTitle}
                  onChange={(e) => setQuickTaskTitle(e.target.value)}
                  placeholder={en ? 'Task title (e.g. Finish Algorithms Sheet)…' : 'اكتب اسم المهمة (مثلاً: مراجعة شيت الخوارزميات)…'}
                />

                <div className="row row--wrap" style={{ gap: 6, marginTop: 10 }}>
                  {([
                    { id: 'medium', label: en ? 'Normal' : 'عادي' },
                    { id: 'high', label: en ? 'High' : 'مهم' },
                    { id: 'urgent', label: en ? 'Urgent' : 'عاجل' },
                  ] as Array<{ id: TaskPriority; label: string }>).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      className={`ai-img-chip ${quickTaskPriority === p.id ? 'ai-img-chip--active' : ''}`}
                      onClick={() => setQuickTaskPriority(p.id)}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>

                <div className="row row--wrap" style={{ gap: 6, marginTop: 10, alignItems: 'center' }}>
                  <button type="button" className="ai-code-btn" onClick={() => setQuickTaskDate(todayKey())}>
                    {en ? 'Today' : 'اليوم'}
                  </button>
                  <button type="button" className="ai-code-btn" onClick={() => setQuickTaskDate(addDaysKey(todayKey(), 1))}>
                    {en ? 'Tomorrow' : 'بكرة'}
                  </button>
                  <input
                    type="date"
                    className="input"
                    value={quickTaskDate}
                    onChange={(e) => setQuickTaskDate(e.target.value)}
                    style={{ flex: 1, minWidth: 130, padding: '5px 8px', fontSize: 12 }}
                  />
                </div>

                <label className="row" style={{ gap: 8, marginTop: 10, fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={quickTaskPinCard}
                    onChange={(e) => setQuickTaskPinCard(e.target.checked)}
                  />
                  <span>{en ? 'Also pin as a Task card on this board' : 'ثبّتها كبطاقة خضراء على السبورة أيضاً'}</span>
                </label>

                <div className="row row--end" style={{ gap: 8, marginTop: 14 }}>
                  <Button type="button" size="sm" variant="ghost" onClick={() => setQuickTaskOpen(false)}>
                    {en ? 'Cancel' : 'إلغاء'}
                  </Button>
                  <Button type="submit" size="sm" variant="primary" loading={quickTaskBusy} disabled={!quickTaskTitle.trim()} leadingIcon={<CheckIcon size={14} />}>
                    {en ? 'Save to My Tasks' : 'حفظ في المهام'}
                  </Button>
                </div>
              </form>
            </div>
          )}

          {/* Shapes Popover (positioned cleanly above dock) */}
          {showShapesMenu && (
            <div className="swb-float-popover" role="menu" aria-label={en ? 'Shapes' : 'الأشكال'}>
              {([
                { id: 'arrow', label: en ? 'Arrow ↗' : 'سهم ↗' },
                { id: 'line', label: en ? 'Line' : 'خط' },
                { id: 'rect', label: en ? 'Box' : 'مستطيل' },
                { id: 'circle', label: en ? 'Circle' : 'دائرة' },
                { id: 'diamond', label: en ? 'Diamond' : 'معيّن' },
              ] as Array<{ id: BoardTool; label: string }>).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className={`swb-shape-opt ${tool === s.id ? 'swb-shape-opt--active' : ''}`}
                  onClick={() => { setTool(s.id); setShowShapesMenu(false) }}
                >
                  {s.label}
                </button>
              ))}
            </div>
          )}

          {/* Ink / Color / Stroke Size Popover (so 100% of colors & brush styles fit cleanly on any phone!) */}
          {showInkMenu && (
            <div className="swb-float-popover swb-float-popover--ink" role="menu" aria-label={en ? 'Colors & brush' : 'الألوان والقلم'}>
              <div className="row" style={{ gap: 4, justifyContent: 'center' }}>
                <button type="button" className={`swb-shape-opt ${tool === 'pen' ? 'swb-shape-opt--active' : ''}`} onClick={() => setTool('pen')}>
                  {en ? 'Pen' : 'قلم'}
                </button>
                <button type="button" className={`swb-shape-opt ${tool === 'marker' ? 'swb-shape-opt--active' : ''}`} onClick={() => setTool('marker')}>
                  {en ? 'Marker' : 'ماركر'}
                </button>
                <button type="button" className={`swb-shape-opt ${tool === 'highlighter' ? 'swb-shape-opt--active' : ''}`} onClick={() => setTool('highlighter')}>
                  {en ? 'Highlight' : 'تظليل'}
                </button>
              </div>
              <div className="row row--wrap" style={{ gap: 7, justifyContent: 'center' }}>
                {(tool === 'sticky' ? STICKY_COLORS : BOARD_INK_PALETTE.slice(0, 8)).map((hex) => {
                  const active = tool === 'sticky' ? stickyColor === hex : color === hex
                  return (
                    <button
                      key={hex}
                      type="button"
                      aria-label={hex}
                      className={`swb-swatch ${active ? 'swb-swatch--active' : ''}`}
                      style={{ background: hex }}
                      onClick={() => {
                        if (tool === 'sticky') setStickyColor(hex)
                        else setColor(hex)
                      }}
                    />
                  )
                })}
              </div>
              <div className="row" style={{ gap: 8, justifyContent: 'center' }}>
                {[2, 4, 7, 12].map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    className={`swb-size-dot ${strokeSize === sz ? 'swb-size-dot--active' : ''}`}
                    aria-label={`Stroke size ${sz}`}
                    onClick={() => setStrokeSize(sz)}
                  >
                    <i style={{ width: Math.min(14, sz + 3), height: Math.min(14, sz + 3) }} />
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Non-Clipped Floating Bottom Tool Dock (Fits 100% Inside 360px Mobile With ZERO Cut-Off!) */}
          {dockCollapsed ? (
            <button
              type="button"
              className="swb-dock-reopen"
              onClick={() => setDockCollapsed(false)}
            >
              <PenToolIcon size={16} />
              <span>{en ? 'Tools' : 'الأدوات'}</span>
            </button>
          ) : (
            <div className="swb-dock swb-dock--compact" role="toolbar" aria-label={en ? 'Whiteboard tools' : 'أدوات السبورة'}>
              <button
                type="button"
                className={`swb-tool ${isInkTool ? 'swb-tool--active' : ''}`}
                title={en ? 'Pen / Marker / Highlighter' : 'قلم / ماركر / تظليل'}
                onClick={() => {
                  if (isInkTool) { setShowInkMenu((v) => !v); setShowShapesMenu(false) }
                  else { setTool('pen'); setShowShapesMenu(false) }
                }}
              >
                {tool === 'highlighter' ? <HighlighterIcon size={17} /> : <PenToolIcon size={17} />}
              </button>
              <button
                type="button"
                className={`swb-tool ${tool === 'eraser' ? 'swb-tool--active' : ''}`}
                title={en ? 'Eraser' : 'ممحاة'}
                onClick={() => { setTool('eraser'); closeAllPopovers() }}
              >
                <EraserIcon size={17} />
              </button>
              <button
                type="button"
                className={`swb-tool ${isShapeTool ? 'swb-tool--active' : ''}`}
                title={en ? 'Shapes & Arrows' : 'أشكال وأسهم'}
                onClick={() => { setShowShapesMenu((v) => !v); setShowInkMenu(false); setShowMoreMenu(false) }}
              >
                {tool === 'arrow' ? <ArrowDiagIcon size={17} /> : <ShapesIcon size={17} />}
              </button>
              <button
                type="button"
                className={`swb-tool ${tool === 'text' ? 'swb-tool--active' : ''}`}
                title={en ? 'Add Text Box' : 'إضافة نص'}
                onClick={() => { setTool('text'); closeAllPopovers() }}
              >
                <TypeTextIcon size={17} />
              </button>
              <button
                type="button"
                className={`swb-tool ${tool === 'sticky' ? 'swb-tool--active' : ''}`}
                title={en ? 'Add Sticky Note' : 'بطاقة لاصقة'}
                onClick={() => { setTool('sticky'); closeAllPopovers() }}
              >
                <StickyNoteIcon size={17} />
              </button>
              <button
                type="button"
                className={`swb-tool ${tool === 'select' ? 'swb-tool--active' : ''}`}
                title={en ? 'Select & Move Cards' : 'تحريك البطاقات'}
                onClick={() => { setTool('select'); closeAllPopovers() }}
              >
                <MoveIcon size={16} />
              </button>
              <button
                type="button"
                className={`swb-tool ${tool === 'pan' ? 'swb-tool--active' : ''}`}
                title={en ? 'Pan Infinite Canvas' : 'سحب السبورة'}
                onClick={() => { setTool('pan'); closeAllPopovers() }}
              >
                <span style={{ fontSize: 11, fontWeight: 800 }}>{en ? 'Pan' : 'سحب'}</span>
              </button>

              <span className="swb-dock__sep" aria-hidden="true" />

              <button
                type="button"
                className={`swb-color-trigger ${showInkMenu ? 'swb-color-trigger--active' : ''}`}
                aria-label={en ? 'Color & stroke size' : 'اللون وحجم الخط'}
                title={en ? 'Color & stroke size' : 'اللون وحجم الخط'}
                onClick={() => { setShowInkMenu((v) => !v); setShowShapesMenu(false); setShowMoreMenu(false) }}
              >
                <span className="swb-color-trigger__dot" style={{ background: activeSwatchColor }} />
              </button>

              <button
                type="button"
                className="swb-tool"
                aria-label={en ? 'Hide toolbar' : 'إخفاء الشريط'}
                title={en ? 'Hide toolbar for max canvas' : 'إخفاء الشريط لأقصى مساحة'}
                onClick={() => { closeAllPopovers(); setDockCollapsed(true) }}
              >
                <CloseIcon size={14} />
              </button>
            </div>
          )}
        </div>

        {/* High-IQ Smart Whiteboard AI Brain Sheet */}
        {aiSheetOpen && (
          <aside className="swb-ai-panel" aria-label={en ? 'Smart Whiteboard AI Brain' : 'ذكاء السبورة المتقدم'}>
            <div className="swb-ai-panel__head">
              <div className="row" style={{ gap: 6 }}>
                <BrainIcon size={16} />
                <strong>{en ? 'Smart Board AI (Gemini 4 Vision)' : 'ذكاء السبورة (Gemini 4 Vision)'}</strong>
              </div>
              <button type="button" className="ai-hdr-btn" aria-label={en ? 'Close' : 'إغلاق'} onClick={() => setAiSheetOpen(false)}>
                <CloseIcon size={15} />
              </button>
            </div>

            <div className="swb-ai-panel__body">
              <form
                className="swb-ai-cmd"
                onSubmit={(e) => {
                  e.preventDefault()
                  if (aiPromptInput.trim()) void runSmartAi('custom', aiPromptInput)
                }}
              >
                <input
                  className="input"
                  value={aiPromptInput}
                  onChange={(e) => setAiPromptInput(e.target.value)}
                  placeholder={en ? 'Ask board AI (e.g. "Build a mind map for my SaaS")…' : 'اطلب من ذكاء السبورة (مثلاً: ارسم خريطة ذهنية لمشروعي)…'}
                  style={{ fontSize: 12.5, padding: '8px 10px' }}
                />
                <div className="row row--wrap" style={{ gap: 6, marginTop: 6 }}>
                  <Button size="sm" variant="primary" type="submit" loading={aiBusy} disabled={!aiPromptInput.trim() && isBoardEmpty}>
                    <WandSparkIcon size={13} />
                    <span>{en ? 'Run AI on Board' : 'نفّذ على السبورة'}</span>
                  </Button>
                  <Button size="sm" variant="secondary" loading={aiImgBusy} onClick={() => { void handleGenerateAiImageOnBoard() }}>
                    <ImageIcon size={13} />
                    <span>{en ? 'Generate Visual' : 'توليد صورة للسبورة'}</span>
                  </Button>
                </div>
              </form>

              <div className="swb-ai-modes-grid">
                <button type="button" className="swb-ai-mode-card" disabled={aiBusy} onClick={() => { void runSmartAi('clean') }}>
                  <WandSparkIcon size={15} />
                  <strong>{en ? 'OCR & Organize' : 'قراءة وتنظيم خط اليد'}</strong>
                  <span>{en ? 'Clean handwriting into cards' : 'يقرأ خط إيدك ويرتبه ببطاقات'}</span>
                </button>
                <button type="button" className="swb-ai-mode-card" disabled={aiBusy} onClick={() => { void runSmartAi('mindmap', aiPromptInput) }}>
                  <BrainIcon size={15} />
                  <strong>{en ? 'Auto Mind Map' : 'تحويل لخريطة ذهنية'}</strong>
                  <span>{en ? 'Draw visual branches & arrows' : 'يرسم فروع وأسهم ملونة تلقائياً'}</span>
                </button>
                <button type="button" className="swb-ai-mode-card" disabled={aiBusy} onClick={() => { void runSmartAi('solve', aiPromptInput) }}>
                  <BotSparkIcon size={15} />
                  <strong>{en ? 'Solve & Explain' : 'حل المسألة والشرح'}</strong>
                  <span>{en ? 'Math, CS, code step-by-step' : 'يحل معادلات وأكواد خطوة بخطوة'}</span>
                </button>
                <button type="button" className="swb-ai-mode-card" disabled={aiBusy} onClick={() => { void runSmartAi('brainstorm', aiPromptInput) }}>
                  <PlusIcon size={15} />
                  <strong>{en ? 'Brainstorm Expand' : 'عصف ذهني وتوسيع'}</strong>
                  <span>{en ? 'Generate fresh ideas around yours' : 'يولّد أفكار وزوايا جديدة مبتكرة'}</span>
                </button>
                <button type="button" className="swb-ai-mode-card" disabled={aiBusy} onClick={() => { void runSmartAi('tasks') }}>
                  <CheckSquareIcon size={15} />
                  <strong>{en ? 'Extract Tasks / OKRs' : 'استخراج مهام وأهداف'}</strong>
                  <span>{en ? 'Send directly to Tasks or Company' : 'إضافة فورية للمهام أو شركتي'}</span>
                </button>
                <button
                  type="button"
                  className="swb-ai-mode-card"
                  onClick={() => {
                    const summary = [
                      ...doc.texts.map((t) => t.text),
                      ...doc.stickies.map((s) => s.text),
                      aiResult?.cleanedText ?? '',
                    ].filter(Boolean).join('\n')
                    window.dispatchEvent(new CustomEvent('alhelm:open-ai', {
                      detail: {
                        prompt: en
                          ? `Analyze my Smart Whiteboard "${doc.title}" and help me execute it:\n${summary || '(See my current board plan)'}`
                          : `حلل محتوى السبورة الذكية «${doc.title}» وساعدني أحوله لخطة عمل وتنفيذ:\n${summary || '(خطتي على السبورة)'}`,
                      },
                    }))
                  }}
                >
                  <BotSparkIcon size={15} />
                  <strong>{en ? 'Open in AI Studio' : 'مناقشة في الـ AI'}</strong>
                  <span>{en ? 'Continue full chat with board' : 'كمل الشغل في شات الذكاء'}</span>
                </button>
              </div>

              {aiBusy && (
                <div className="ai-live-timeline" style={{ margin: 0 }}>
                  <div className="ai-live-timeline__head">
                    <span className="ai-live-spinner" />
                    <span>{en ? 'Gemini 4 Vision is reading your cropped high-res board…' : 'جاري قراءة السبورة وتحليلها بذكاء Gemini 4 Vision…'}</span>
                  </div>
                </div>
              )}

              {aiResult && (
                <>
                  {aiResult.solution && (
                    <div className="swb-ai-block">
                      <p className="swb-ai-block__label">{en ? 'Step-by-Step Solution' : 'الحل والشرح بالتفصيل'}</p>
                      <div className="swb-ai-cleaned">{aiResult.solution}</div>
                    </div>
                  )}

                  <div className="swb-ai-block">
                    <p className="swb-ai-block__label">
                      {aiResult.title} {aiResult.model ? `· ${aiResult.model}` : ''}
                    </p>
                    <div className="swb-ai-cleaned">{aiResult.cleanedText}</div>
                    <div className="row row--wrap" style={{ gap: 6, marginTop: 8 }}>
                      {(aiResult.diagram || aiResult.sections.length > 0) && (
                        <Button size="sm" variant="primary" onClick={() => applyDiagramToBoard(false)}>
                          {en ? 'Draw Mind Map on Board' : 'ارسم كخريطة ذهنية على السبورة'}
                        </Button>
                      )}
                      <Button size="sm" variant="secondary" onClick={() => applyCleanTextToBoard(true)}>
                        {en ? 'Replace Handwriting' : 'استبدل خط اليد ببطاقات'}
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => applyCleanTextToBoard(false)}>
                        {en ? 'Add Cards' : 'أضف كبطاقات'}
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => { void saveResultAsNote() }}>
                        {en ? 'Save Note' : 'حفظ ملاحظة'}
                      </Button>
                    </div>
                  </div>

                  {aiResult.tasks.length > 0 && (
                    <div className="swb-ai-block">
                      <p className="swb-ai-block__label">
                        {en ? `Extracted Action Items (${aiResult.tasks.length})` : `المهام والأهداف المستخرجة (${aiResult.tasks.length})`}
                      </p>
                      <div className="swb-task-list">
                        {aiResult.tasks.map((task) => (
                          <label key={task.id} className="swb-task-row">
                            <input
                              type="checkbox"
                              checked={task.selected}
                              onChange={(e) => setAiResult((prev) => prev ? ({
                                ...prev,
                                tasks: prev.tasks.map((t) => (t.id === task.id ? { ...t, selected: e.target.checked } : t)),
                              }) : prev)}
                            />
                            <span>{task.title}</span>
                            {addedAiTaskIds[task.id] ? (
                              <span className="swb-task-added">✓ {en ? 'Added' : 'أُضيفت'}</span>
                            ) : (
                              <span className="swb-task-prio">{task.priority}</span>
                            )}
                          </label>
                        ))}
                      </div>
                      <div className="row row--wrap" style={{ gap: 6, marginTop: 8 }}>
                        <Button size="sm" variant="primary" loading={addingAiTasksBusy} leadingIcon={<CheckIcon size={14} />} onClick={() => { void addSelectedTasksToApp() }}>
                          {en ? 'Add to My Tasks' : 'أضف للمهام'}
                        </Button>
                        {isCs && (
                          <Button size="sm" variant="secondary" onClick={() => { void addSelectedAsCompanyOkrs() }}>
                            {en ? 'Add as Company OKRs' : 'أضف كأهداف لشركتي'}
                          </Button>
                        )}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </aside>
        )}
      </div>

      <PdfViewerModal doc={pdfDoc} en={en} onClose={() => setPdfDoc(null)} />
    </section>
  )

  if (fullscreen && typeof document !== 'undefined') {
    return createPortal(boardUi, document.body)
  }
  return boardUi
}
