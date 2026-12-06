import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Button } from './Button'
import { PdfViewerModal, type PdfViewerDocument } from './PdfViewerModal'
import {
  ArrowDiagIcon,
  BotSparkIcon,
  CheckIcon,
  CheckSquareIcon,
  CloseIcon,
  DownloadIcon,
  EraserIcon,
  FileDocIcon,
  HighlighterIcon,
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
import { createQuickNote, createTask, useSettings } from '../services/store'
import { generatePdfArtifact } from '../services/pdfGenerator'
import {
  BOARD_H,
  BOARD_INK_PALETTE,
  BOARD_W,
  STICKY_COLORS,
  analyzeWhiteboardWithAi,
  createEmptyBoard,
  extractBoardContentOffline,
  loadBoards,
  makeBoardId,
  saveBoards,
  type BoardPaper,
  type BoardPoint,
  type BoardShape,
  type BoardStickyNode,
  type BoardStroke,
  type BoardTextNode,
  type BoardTool,
  type SmartBoardAiResult,
  type WhiteboardDoc,
} from '../services/whiteboardAi'

const PAPER_BG: Record<BoardPaper, string> = {
  white: '#FFFFFF',
  cream: '#FBF7F0',
  dots: '#FFFFFF',
  grid: '#FAFCFF',
  lined: '#FFFDF8',
  dark: '#0F172A',
}

function drawPaper(ctx: CanvasRenderingContext2D, paper: BoardPaper, w: number, h: number) {
  ctx.fillStyle = PAPER_BG[paper]
  ctx.fillRect(0, 0, w, h)

  if (paper === 'dots') {
    ctx.fillStyle = 'rgba(100, 116, 139, 0.28)'
    for (let y = 32; y < h; y += 36) {
      for (let x = 32; x < w; x += 36) {
        ctx.beginPath()
        ctx.arc(x, y, 1.8, 0, Math.PI * 2)
        ctx.fill()
      }
    }
  } else if (paper === 'grid') {
    ctx.strokeStyle = 'rgba(59, 130, 246, 0.12)'
    ctx.lineWidth = 1
    ctx.beginPath()
    for (let x = 0; x <= w; x += 40) {
      ctx.moveTo(x, 0)
      ctx.lineTo(x, h)
    }
    for (let y = 0; y <= h; y += 40) {
      ctx.moveTo(0, y)
      ctx.lineTo(w, y)
    }
    ctx.stroke()
  } else if (paper === 'lined') {
    ctx.strokeStyle = 'rgba(59, 130, 246, 0.16)'
    ctx.lineWidth = 1.2
    ctx.beginPath()
    for (let y = 64; y < h; y += 48) {
      ctx.moveTo(0, y)
      ctx.lineTo(w, y)
    }
    ctx.stroke()
    ctx.strokeStyle = 'rgba(239, 68, 68, 0.25)'
    ctx.beginPath()
    ctx.moveTo(120, 0)
    ctx.lineTo(120, h)
    ctx.stroke()
  } else if (paper === 'dark') {
    ctx.fillStyle = 'rgba(148, 163, 184, 0.18)'
    for (let y = 36; y < h; y += 40) {
      for (let x = 36; x < w; x += 40) {
        ctx.beginPath()
        ctx.arc(x, y, 1.5, 0, Math.PI * 2)
        ctx.fill()
      }
    }
  }
}

function drawSmoothStroke(ctx: CanvasRenderingContext2D, stroke: BoardStroke) {
  if (stroke.points.length === 0) return
  ctx.save()
  ctx.globalAlpha = stroke.opacity
  ctx.strokeStyle = stroke.color
  ctx.fillStyle = stroke.color
  ctx.lineWidth = stroke.size
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  if (stroke.points.length === 1) {
    ctx.beginPath()
    ctx.arc(stroke.points[0].x, stroke.points[0].y, stroke.size / 2, 0, Math.PI * 2)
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
      const head = Math.max(14, s.size * 4)
      ctx.beginPath()
      ctx.moveTo(s.x2, s.y2)
      ctx.lineTo(s.x2 - head * Math.cos(angle - Math.PI / 6), s.y2 - head * Math.sin(angle - Math.PI / 6))
      ctx.moveTo(s.x2, s.y2)
      ctx.lineTo(s.x2 - head * Math.cos(angle + Math.PI / 6), s.y2 - head * Math.sin(angle + Math.PI / 6))
      ctx.stroke()
    }
  } else if (s.kind === 'rect') {
    const r = Math.min(14, w / 4, h / 4)
    ctx.roundRect(minX, minY, w, h, r)
    if (s.fill) {
      ctx.fillStyle = s.fill
      ctx.fill()
    }
    ctx.stroke()
  } else if (s.kind === 'circle') {
    ctx.ellipse(minX + w / 2, minY + h / 2, Math.max(2, w / 2), Math.max(2, h / 2), 0, 0, Math.PI * 2)
    if (s.fill) {
      ctx.fillStyle = s.fill
      ctx.fill()
    }
    ctx.stroke()
  } else if (s.kind === 'diamond') {
    const cx = minX + w / 2
    const cy = minY + h / 2
    ctx.moveTo(cx, minY)
    ctx.lineTo(minX + w, cy)
    ctx.lineTo(cx, minY + h)
    ctx.lineTo(minX, cy)
    ctx.closePath()
    if (s.fill) {
      ctx.fillStyle = s.fill
      ctx.fill()
    }
    ctx.stroke()
  }
  ctx.restore()
}

function drawWrappedText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth: number, lineHeight: number) {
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
  const [smartMode, setSmartMode] = useState(true)
  const [fullscreen, setFullscreen] = useState(false)
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [showShapesMenu, setShowShapesMenu] = useState(false)

  const [undoStack, setUndoStack] = useState<WhiteboardDoc[]>([])
  const [redoStack, setRedoStack] = useState<WhiteboardDoc[]>([])
  const [editingStickyId, setEditingStickyId] = useState<string | null>(null)
  const [editingTextId, setEditingTextId] = useState<string | null>(null)
  const [selectedNode, setSelectedNode] = useState<{ kind: 'sticky' | 'text'; id: string } | null>(null)

  const [aiBusy, setAiBusy] = useState(false)
  const [aiResult, setAiResult] = useState<SmartBoardAiResult | null>(null)
  const [pdfDoc, setPdfDoc] = useState<PdfViewerDocument | null>(null)

  const canvasRef = useRef<HTMLCanvasElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const activeStrokeRef = useRef<BoardStroke | null>(null)
  const activeShapeRef = useRef<BoardShape | null>(null)
  const panOriginRef = useRef<{ x: number; y: number; startPanX: number; startPanY: number } | null>(null)
  const dragNodeRef = useRef<{ kind: 'sticky' | 'text'; id: string; startX: number; startY: number; origX: number; origY: number } | null>(null)

  // Persist boards whenever state changes
  useEffect(() => {
    saveBoards(boardState.activeId, boardState.boards)
  }, [boardState])

  const commitDoc = useCallback((updater: (prev: WhiteboardDoc) => WhiteboardDoc, recordUndo = true) => {
    setBoardState((prev) => {
      const target = prev.boards.find((b) => b.id === prev.activeId) ?? prev.boards[0]
      if (!target) return prev
      if (recordUndo) {
        setUndoStack((u) => [...u.slice(-39), structuredClone(target)])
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
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    ctx.clearRect(0, 0, BOARD_W, BOARD_H)
    drawPaper(ctx, doc.paper, BOARD_W, BOARD_H)

    for (const s of doc.strokes) drawSmoothStroke(ctx, s)
    for (const sh of doc.shapes) drawShape(ctx, sh)
    if (liveStroke) drawSmoothStroke(ctx, liveStroke)
    if (liveShape) drawShape(ctx, liveShape)
  }, [doc])

  useEffect(() => {
    paintCanvas()
  }, [paintCanvas])

  const clientToBoard = useCallback((clientX: number, clientY: number): BoardPoint => {
    const canvas = canvasRef.current
    if (!canvas) return { x: 0, y: 0 }
    const rect = canvas.getBoundingClientRect()
    const scaleX = BOARD_W / Math.max(1, rect.width)
    const scaleY = BOARD_H / Math.max(1, rect.height)
    return {
      x: Math.max(0, Math.min(BOARD_W, (clientX - rect.left) * scaleX)),
      y: Math.max(0, Math.min(BOARD_H, (clientY - rect.top) * scaleY)),
    }
  }, [])

  const eraseAt = useCallback((pt: BoardPoint) => {
    const radius = Math.max(22, strokeSize * 4)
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

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    setShowShapesMenu(false)

    if (tool === 'pan') {
      panOriginRef.current = { x: e.clientX, y: e.clientY, startPanX: pan.x, startPanY: pan.y }
      return
    }

    const pt = clientToBoard(e.clientX, e.clientY)

    if (tool === 'text') {
      const id = makeBoardId('txt')
      const node: BoardTextNode = {
        id,
        x: Math.min(BOARD_W - 260, Math.max(24, pt.x)),
        y: Math.min(BOARD_H - 90, Math.max(24, pt.y)),
        text: '',
        color: doc.paper === 'dark' && color === '#0F172A' ? '#F8FAFC' : color,
        fontSize: 28,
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
        x: Math.min(BOARD_W - 300, Math.max(24, pt.x - 130)),
        y: Math.min(BOARD_H - 220, Math.max(24, pt.y - 90)),
        width: 280,
        height: 190,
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
      setUndoStack((u) => [...u.slice(-39), structuredClone(doc)])
      eraseAt(pt)
      return
    }

    if (tool === 'pen' || tool === 'marker' || tool === 'highlighter') {
      const strokeColor = doc.paper === 'dark' && color === '#0F172A' ? '#F8FAFC' : color
      const stroke: BoardStroke = {
        id: makeBoardId('stk'),
        tool,
        color: tool === 'highlighter' ? (color === '#0F172A' ? '#FACC15' : color) : strokeColor,
        size: tool === 'highlighter' ? Math.max(22, strokeSize * 4.5) : tool === 'marker' ? Math.max(8, strokeSize * 2) : strokeSize,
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
    if (panOriginRef.current) {
      setPan({
        x: panOriginRef.current.startPanX + (e.clientX - panOriginRef.current.x),
        y: panOriginRef.current.startPanY + (e.clientY - panOriginRef.current.y),
      })
      return
    }

    const pt = clientToBoard(e.clientX, e.clientY)

    if (tool === 'eraser' && e.buttons > 0) {
      eraseAt(pt)
      return
    }

    if (activeStrokeRef.current) {
      const pts = activeStrokeRef.current.points
      const prev = pts[pts.length - 1]
      if (!prev || Math.hypot(pt.x - prev.x, pt.y - prev.y) >= 2.2) {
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

  const handlePointerUp = () => {
    panOriginRef.current = null

    if (activeStrokeRef.current) {
      const finished = activeStrokeRef.current
      activeStrokeRef.current = null
      commitDoc((prev) => ({ ...prev, strokes: [...prev.strokes, finished] }))
    }

    if (activeShapeRef.current) {
      const finished = activeShapeRef.current
      activeShapeRef.current = null
      if (Math.hypot(finished.x2 - finished.x1, finished.y2 - finished.y1) >= 8) {
        commitDoc((prev) => ({ ...prev, shapes: [...prev.shapes, finished] }))
      } else {
        paintCanvas()
      }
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

  /** Renders paper + strokes + shapes + stickies + texts into a crisp composite PNG for Export & AI Vision! */
  const renderCompositeDataUrl = useCallback((): string => {
    const off = document.createElement('canvas')
    off.width = BOARD_W
    off.height = BOARD_H
    const ctx = off.getContext('2d')
    if (!ctx) return ''

    drawPaper(ctx, doc.paper, BOARD_W, BOARD_H)
    for (const s of doc.strokes) drawSmoothStroke(ctx, s)
    for (const sh of doc.shapes) drawShape(ctx, sh)

    for (const st of doc.stickies) {
      ctx.save()
      ctx.fillStyle = st.bg
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.14)'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.roundRect(st.x, st.y, st.width, st.height, 14)
      ctx.fill()
      ctx.stroke()
      ctx.fillStyle = '#0F172A'
      ctx.font = '600 22px system-ui, -apple-system, sans-serif'
      drawWrappedText(ctx, st.text, st.x + 16, st.y + 36, st.width - 32, 30)
      ctx.restore()
    }

    for (const tx of doc.texts) {
      ctx.save()
      ctx.fillStyle = tx.color
      ctx.font = `${tx.bold ? '800' : '600'} ${tx.fontSize}px system-ui, -apple-system, sans-serif`
      drawWrappedText(ctx, tx.text, tx.x, tx.y + tx.fontSize, 720, tx.fontSize * 1.35)
      ctx.restore()
    }

    return off.toDataURL('image/png')
  }, [doc])

  const handleExportPng = () => {
    const url = renderCompositeDataUrl()
    if (!url) return
    const a = document.createElement('a')
    a.href = url
    a.download = `${(doc.title || 'smart-board').replace(/[^\w\u0600-\u06FF-]+/g, '-')}.png`
    a.click()
    notify(en ? 'Board exported as PNG' : 'تم حفظ السبورة كصورة PNG', 'success')
  }

  const handleExportPdf = () => {
    const mdLines = [
      `## ${doc.title}`,
      ...(aiResult ? ['', aiResult.cleanedText] : []),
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

  const runSmartAi = async (mode: 'clean' | 'tasks') => {
    const hasAnything = doc.strokes.length + doc.shapes.length + doc.texts.length + doc.stickies.length > 0
    if (!hasAnything) {
      notify(en ? 'Write or draw something on the board first!' : 'اكتب أو ارسم حاجة على السبورة الأول!', 'warning')
      return
    }
    setAiBusy(true)
    try {
      const img = renderCompositeDataUrl()
      const res = await analyzeWhiteboardWithAi({
        imageDataUrl: img,
        doc,
        mode,
        language,
      })
      setAiResult(res)
      notify(
        res.source === 'cloud-vision'
          ? (en ? 'Smart Board organized your writing!' : 'تم تنظيم وترتيب كلامك بالذكاء الاصطناعي!')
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

  /** Converts AI cleaned sections directly into crisp formatted Sticky/Text cards on the board! */
  const applyCleanTextToBoard = (replaceHandwriting: boolean) => {
    if (!aiResult) return
    const newTexts: BoardTextNode[] = []
    const newStickies: BoardStickyNode[] = []

    const headingColor = doc.paper === 'dark' ? '#F8FAFC' : '#0F172A'
    newTexts.push({
      id: makeBoardId('txt'),
      x: 80,
      y: 64,
      text: aiResult.title,
      color: headingColor,
      fontSize: 40,
      bold: true,
    })

    if (aiResult.sections.length > 0) {
      aiResult.sections.slice(0, 6).forEach((sec, i) => {
        const col = i % 3
        const row = Math.floor(i / 3)
        newStickies.push({
          id: makeBoardId('stk'),
          x: 80 + col * 580,
          y: 160 + row * 380,
          width: 520,
          height: 320,
          bg: STICKY_COLORS[i % STICKY_COLORS.length],
          text: `${sec.heading}\n\n${sec.bullets.map((b) => `• ${b}`).join('\n')}`,
        })
      })
    } else if (aiResult.cleanedText) {
      newStickies.push({
        id: makeBoardId('stk'),
        x: 80,
        y: 160,
        width: 780,
        height: 460,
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
    notify(
      replaceHandwriting
        ? (en ? 'Replaced handwriting with clean organized cards!' : 'تم تحويل خط اليد إلى بطاقات مرتبة ونظيفة على السبورة!')
        : (en ? 'Added clean organized cards to board!' : 'تمت إضافة البطاقات المرتبة على السبورة!'),
      'success',
    )
  }

  const addSelectedTasksToApp = async () => {
    if (!aiResult) return
    const chosen = aiResult.tasks.filter((t) => t.selected && t.title.trim())
    if (chosen.length === 0) {
      notify(en ? 'Select at least one task first.' : 'اختر مهمة واحدة على الأقل.', 'warning')
      return
    }
    let added = 0
    for (const item of chosen) {
      await createTask({
        title: item.title,
        description: en ? `Created from Smart Whiteboard (${doc.title})` : `مضافة من السبورة الذكية (${doc.title})`,
        subjectId: null,
        dueDate: item.dueDate,
        dueTime: '',
        priority: item.priority,
        category: item.category,
        estimatedMinutes: 30,
      })
      added += 1
    }
    notify(
      en ? `Added ${added} task(s) directly to My Tasks!` : `تمت إضافة ${added} مهام مباشرة إلى قائمة المهام!`,
      'success',
    )
  }

  const saveResultAsNote = async () => {
    if (!aiResult) return
    await createQuickNote({
      title: aiResult.title || doc.title,
      body: aiResult.cleanedText,
      language: 'text',
    })
    notify(en ? 'Saved clean notes to Quick Notes!' : 'تم حفظ الملخص المرتب في الملاحظات السريعة!', 'success')
  }

  const addSingleTextAsTask = async (text: string) => {
    const clean = text.trim().split(/\r?\n/)[0]?.slice(0, 120)
    if (!clean) return
    await createTask({
      title: clean,
      description: text.trim().length > clean.length ? text.trim() : '',
      subjectId: null,
      dueDate: new Date().toISOString().slice(0, 10),
      dueTime: '',
      priority: 'medium',
      category: 'study',
      estimatedMinutes: 30,
    })
    notify(en ? `Added "${clean}" to My Tasks!` : `تمت إضافة «${clean}» إلى المهام!`, 'success')
  }

  const startDragNode = (e: React.PointerEvent, kind: 'sticky' | 'text', id: string, origX: number, origY: number) => {
    e.stopPropagation()
    setSelectedNode({ kind, id })
    dragNodeRef.current = { kind, id, startX: e.clientX, startY: e.clientY, origX, origY }
    const onMove = (ev: PointerEvent) => {
      if (!dragNodeRef.current || !canvasRef.current) return
      const rect = canvasRef.current.getBoundingClientRect()
      const sx = BOARD_W / Math.max(1, rect.width)
      const sy = BOARD_H / Math.max(1, rect.height)
      const nx = Math.max(0, Math.min(BOARD_W - 120, dragNodeRef.current.origX + (ev.clientX - dragNodeRef.current.startX) * sx))
      const ny = Math.max(0, Math.min(BOARD_H - 80, dragNodeRef.current.origY + (ev.clientY - dragNodeRef.current.startY) * sy))
      commitDoc((prev) => ({
        ...prev,
        stickies: kind === 'sticky' ? prev.stickies.map((s) => (s.id === id ? { ...s, x: nx, y: ny } : s)) : prev.stickies,
        texts: kind === 'text' ? prev.texts.map((t) => (t.id === id ? { ...t, x: nx, y: ny } : t)) : prev.texts,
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
    setAiResult(null)
  }

  const deleteCurrentBoard = () => {
    if (boardState.boards.length <= 1) {
      commitDoc((prev) => ({ ...prev, strokes: [], shapes: [], texts: [], stickies: [] }))
      setAiResult(null)
      return
    }
    setBoardState((prev) => {
      const remaining = prev.boards.filter((b) => b.id !== doc.id)
      return { activeId: remaining[0].id, boards: remaining }
    })
    setAiResult(null)
  }

  const isShapeTool = ['line', 'arrow', 'rect', 'circle', 'diamond'].includes(tool)

  return (
    <section className={`swb-shell ${fullscreen ? 'swb-shell--fullscreen' : ''}`} aria-label={en ? 'Smart Whiteboard' : 'السبورة الذكية'}>
      {/* Top Bar: Boards + Smart AI Toggle + Zoom + Paper + Export */}
      <header className="swb-topbar">
        <div className="swb-topbar__left">
          <select
            className="swb-select"
            value={doc.id}
            aria-label={en ? 'Select board' : 'اختر السبورة'}
            onChange={(e) => {
              setBoardState((prev) => ({ ...prev, activeId: e.target.value }))
              setAiResult(null)
            }}
          >
            {boardState.boards.map((b) => (
              <option key={b.id} value={b.id}>{b.title}</option>
            ))}
          </select>
          <input
            className="swb-title-input"
            value={doc.title}
            maxLength={60}
            aria-label={en ? 'Board title' : 'اسم السبورة'}
            onChange={(e) => commitDoc((prev) => ({ ...prev, title: e.target.value }), false)}
          />
          <button type="button" className="ai-hdr-btn" title={en ? 'New Board' : 'سبورة جديدة'} onClick={createNewBoard}>
            <PlusIcon size={16} />
          </button>
        </div>

        <div className="swb-topbar__right">
          <button
            type="button"
            className={`swb-smart-pill ${smartMode ? 'swb-smart-pill--on' : ''}`}
            aria-pressed={smartMode}
            onClick={() => setSmartMode((v) => !v)}
          >
            <WandSparkIcon size={15} />
            <span>{en ? 'Smart AI Mode' : 'الكتابة الذكية'}</span>
          </button>

          <button type="button" className="ai-hdr-btn" disabled={undoStack.length === 0} title={en ? 'Undo' : 'تراجع'} onClick={handleUndo}>
            <UndoIcon size={16} />
          </button>
          <button type="button" className="ai-hdr-btn" disabled={redoStack.length === 0} title={en ? 'Redo' : 'إعادة'} onClick={handleRedo}>
            <RedoIcon size={16} />
          </button>

          <div className="swb-zoom-pill">
            <button type="button" onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.2).toFixed(2))))}>−</button>
            <button type="button" onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }) }}>{Math.round(zoom * 100)}%</button>
            <button type="button" onClick={() => setZoom((z) => Math.min(2.4, Number((z + 0.2).toFixed(2))))}>+</button>
          </div>

          <select
            className="swb-select swb-select--paper"
            value={doc.paper}
            aria-label={en ? 'Board background' : 'خلفية السبورة'}
            onChange={(e) => commitDoc((prev) => ({ ...prev, paper: e.target.value as BoardPaper }))}
          >
            <option value="dots">{en ? 'Dots' : 'منقّط'}</option>
            <option value="grid">{en ? 'Grid' : 'مربعات'}</option>
            <option value="lined">{en ? 'Lined' : 'مسطّر'}</option>
            <option value="white">{en ? 'Clean White' : 'أبيض'}</option>
            <option value="cream">{en ? 'Warm Cream' : 'كريمي'}</option>
            <option value="dark">{en ? 'Dark Board' : 'سبورة داكنة'}</option>
          </select>

          <button type="button" className="ai-hdr-btn" title={en ? 'Export PNG' : 'حفظ صورة PNG'} onClick={handleExportPng}>
            <DownloadIcon size={16} />
          </button>
          <button type="button" className="ai-hdr-btn" title={en ? 'Open as PDF' : 'فتح كـ PDF'} onClick={handleExportPdf}>
            <FileDocIcon size={16} />
          </button>
          <button type="button" className="ai-hdr-btn" title={en ? 'Clear / Delete board' : 'مسح السبورة'} onClick={deleteCurrentBoard}>
            <TrashIcon size={16} />
          </button>
          <button
            type="button"
            className={`ai-hdr-btn ${fullscreen ? 'ai-hdr-btn--active' : ''}`}
            title={fullscreen ? (en ? 'Exit fullscreen' : 'إنهاء ملء الشاشة') : (en ? 'Fullscreen' : 'ملء الشاشة')}
            onClick={() => setFullscreen((v) => !v)}
          >
            {fullscreen ? <MinimizeIcon size={16} /> : <MaximizeIcon size={16} />}
          </button>
        </div>
      </header>

      {/* Smart AI Writing & Task Extraction Ribbon (visible when Smart AI Mode is ON) */}
      {smartMode && (
        <div className="swb-ai-ribbon">
          <div className="swb-ai-ribbon__info">
            <BotSparkIcon size={16} />
            <span>
              {en
                ? 'Write naturally with pen, sticky notes, or text — AI formats your notes & extracts tasks directly to your app.'
                : 'اكتب بخط إيدك أو ببطاقات بحرية — الذكاء الاصطناعي يظبط كلامك ويرتبه ويضيف منه مهام مباشرة للتطبيق.'}
            </span>
          </div>
          <div className="swb-ai-ribbon__actions">
            <Button size="sm" variant="primary" loading={aiBusy} leadingIcon={<WandSparkIcon size={14} />} onClick={() => { void runSmartAi('clean') }}>
              {en ? 'Smart Clean & Organize' : 'ظبّط كلامي ورتبه'}
            </Button>
            <Button size="sm" variant="secondary" loading={aiBusy} leadingIcon={<CheckSquareIcon size={14} />} onClick={() => { void runSmartAi('tasks') }}>
              {en ? 'Extract Tasks' : 'استخرج وأضف مهام'}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              leadingIcon={<BotSparkIcon size={14} />}
              onClick={() => {
                const summary = [
                  ...doc.texts.map((t) => t.text),
                  ...doc.stickies.map((s) => s.text),
                  aiResult?.cleanedText ?? '',
                ].filter(Boolean).join('\n')
                window.dispatchEvent(new CustomEvent('alhelm:open-ai', {
                  detail: {
                    prompt: en
                      ? `Analyze my Smart Whiteboard "${doc.title}" and help me turn it into an actionable plan:\n${summary || '(See my current board plan)'}`
                      : `حلل محتوى السبورة الذكية «${doc.title}» وساعدني أحوله لخطة عمل ومهام:\n${summary || '(خطتي على السبورة)'}`,
                  },
                }))
              }}
            >
              {en ? 'Ask AI Studio' : 'اسأل الـ AI'}
            </Button>
          </div>
        </div>
      )}

      {/* Main Massive Stage + Floating Pro Tool Dock */}
      <div className="swb-workspace">
        <div className="swb-stage" ref={stageRef}>
          <div
            className="swb-canvas-frame"
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            }}
          >
            <canvas
              ref={canvasRef}
              width={BOARD_W}
              height={BOARD_H}
              className="swb-canvas"
              style={{
                cursor: tool === 'pan' ? 'grab' : tool === 'select' ? 'default' : tool === 'text' ? 'text' : 'crosshair',
              }}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
            />

            {/* Interactive Draggable Sticky Notes Overlay */}
            {doc.stickies.map((st) => {
              const isSelected = selectedNode?.kind === 'sticky' && selectedNode.id === st.id
              const isEditing = editingStickyId === st.id
              return (
                <div
                  key={st.id}
                  className={`swb-sticky ${isSelected ? 'swb-sticky--selected' : ''}`}
                  style={{
                    left: `${(st.x / BOARD_W) * 100}%`,
                    top: `${(st.y / BOARD_H) * 100}%`,
                    width: `${(st.width / BOARD_W) * 100}%`,
                    minHeight: `${(st.height / BOARD_H) * 100}%`,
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
                    <div className="row" style={{ gap: 2 }}>
                      {st.text.trim() && (
                        <button
                          type="button"
                          className="swb-node-btn"
                          title={en ? 'Add as Task' : 'أضف كمهمة'}
                          onClick={(e) => { e.stopPropagation(); void addSingleTextAsTask(st.text) }}
                        >
                          <CheckSquareIcon size={12} />
                        </button>
                      )}
                      <button
                        type="button"
                        className="swb-node-btn"
                        title={en ? 'Delete sticky' : 'حذف'}
                        onClick={(e) => {
                          e.stopPropagation()
                          commitDoc((prev) => ({ ...prev, stickies: prev.stickies.filter((item) => item.id !== st.id) }))
                        }}
                      >
                        <CloseIcon size={12} />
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

            {/* Interactive Draggable Text Boxes Overlay */}
            {doc.texts.map((tx) => {
              const isSelected = selectedNode?.kind === 'text' && selectedNode.id === tx.id
              const isEditing = editingTextId === tx.id
              return (
                <div
                  key={tx.id}
                  className={`swb-textbox ${isSelected ? 'swb-textbox--selected' : ''}`}
                  style={{
                    left: `${(tx.x / BOARD_W) * 100}%`,
                    top: `${(tx.y / BOARD_H) * 100}%`,
                    color: tx.color,
                  }}
                  onPointerDown={(e) => {
                    if (!isEditing) startDragNode(e, 'text', tx.id, tx.x, tx.y)
                  }}
                  onDoubleClick={(e) => {
                    e.stopPropagation()
                    setEditingTextId(tx.id)
                  }}
                >
                  <div className="swb-textbox__tools">
                    {tx.text.trim() && (
                      <button
                        type="button"
                        className="swb-node-btn"
                        title={en ? 'Add as Task' : 'أضف كمهمة'}
                        onClick={(e) => { e.stopPropagation(); void addSingleTextAsTask(tx.text) }}
                      >
                        <CheckSquareIcon size={12} />
                      </button>
                    )}
                    <button
                      type="button"
                      className="swb-node-btn"
                      title={en ? 'Delete text' : 'حذف'}
                      onClick={(e) => {
                        e.stopPropagation()
                        commitDoc((prev) => ({ ...prev, texts: prev.texts.filter((item) => item.id !== tx.id) }))
                      }}
                    >
                      <CloseIcon size={12} />
                    </button>
                  </div>
                  <textarea
                    className="swb-textbox__input"
                    rows={Math.max(1, tx.text.split('\n').length)}
                    value={tx.text}
                    autoFocus={isEditing}
                    style={{ fontWeight: tx.bold ? 800 : 600, color: tx.color }}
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

          {/* Floating Pro Tool Dock */}
          <div className="swb-dock" role="toolbar" aria-label={en ? 'Whiteboard tools' : 'أدوات السبورة'}>
            <div className="swb-dock__group">
              <button type="button" className={`swb-tool ${tool === 'pen' ? 'swb-tool--active' : ''}`} title={en ? 'Pen' : 'قلم كتابة'} onClick={() => setTool('pen')}>
                <PenToolIcon size={17} />
              </button>
              <button type="button" className={`swb-tool ${tool === 'marker' ? 'swb-tool--active' : ''}`} title={en ? 'Bold Marker' : 'ماركر عريض'} onClick={() => setTool('marker')}>
                <span style={{ fontWeight: 900, fontSize: 13 }}>M</span>
              </button>
              <button type="button" className={`swb-tool ${tool === 'highlighter' ? 'swb-tool--active' : ''}`} title={en ? 'Highlighter' : 'قلم تظليل'} onClick={() => setTool('highlighter')}>
                <HighlighterIcon size={17} />
              </button>
              <button type="button" className={`swb-tool ${tool === 'eraser' ? 'swb-tool--active' : ''}`} title={en ? 'Eraser' : 'ممحاة'} onClick={() => setTool('eraser')}>
                <EraserIcon size={17} />
              </button>
            </div>

            <span className="swb-dock__sep" aria-hidden="true" />

            <div className="swb-dock__group" style={{ position: 'relative' }}>
              <button type="button" className={`swb-tool ${tool === 'arrow' ? 'swb-tool--active' : ''}`} title={en ? 'Arrow' : 'سهم'} onClick={() => setTool('arrow')}>
                <ArrowDiagIcon size={17} />
              </button>
              <button
                type="button"
                className={`swb-tool ${isShapeTool && tool !== 'arrow' ? 'swb-tool--active' : ''}`}
                title={en ? 'Shapes' : 'أشكال هندسية'}
                onClick={() => setShowShapesMenu((v) => !v)}
              >
                <ShapesIcon size={17} />
              </button>
              {showShapesMenu && (
                <div className="swb-shapes-popover">
                  {([
                    { id: 'rect', label: en ? 'Rectangle' : 'مستطيل' },
                    { id: 'circle', label: en ? 'Circle' : 'دائرة' },
                    { id: 'diamond', label: en ? 'Diamond' : 'معيّن' },
                    { id: 'line', label: en ? 'Line' : 'خط مستقيم' },
                    { id: 'arrow', label: en ? 'Arrow' : 'سهم' },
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
              <button type="button" className={`swb-tool ${tool === 'text' ? 'swb-tool--active' : ''}`} title={en ? 'Add Text Box' : 'إضافة نص'} onClick={() => setTool('text')}>
                <TypeTextIcon size={17} />
              </button>
              <button type="button" className={`swb-tool ${tool === 'sticky' ? 'swb-tool--active' : ''}`} title={en ? 'Sticky Note' : 'بطاقة لاصقة'} onClick={() => setTool('sticky')}>
                <StickyNoteIcon size={17} />
              </button>
              <button type="button" className={`swb-tool ${tool === 'select' ? 'swb-tool--active' : ''}`} title={en ? 'Select & Move' : 'تحريك وتحديد'} onClick={() => setTool('select')}>
                <MoveIcon size={16} />
              </button>
              <button type="button" className={`swb-tool ${tool === 'pan' ? 'swb-tool--active' : ''}`} title={en ? 'Pan Board' : 'سحب السبورة'} onClick={() => setTool('pan')}>
                <span style={{ fontSize: 12, fontWeight: 800 }}>{en ? 'Pan' : 'سحب'}</span>
              </button>
            </div>

            <span className="swb-dock__sep" aria-hidden="true" />

            {/* Colors & Sizes */}
            <div className="swb-dock__group swb-dock__colors">
              {(tool === 'sticky' ? STICKY_COLORS : BOARD_INK_PALETTE.slice(0, 7)).map((hex) => {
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
              <div className="swb-sizes">
                {[2, 4, 7, 12].map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    className={`swb-size-dot ${strokeSize === sz ? 'swb-size-dot--active' : ''}`}
                    aria-label={`Stroke size ${sz}`}
                    onClick={() => setStrokeSize(sz)}
                  >
                    <i style={{ width: Math.min(13, sz + 3), height: Math.min(13, sz + 3) }} />
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Smart AI Clean Notes & Task Extraction Side Panel */}
        {aiResult && (
          <aside className="swb-ai-panel" aria-label={en ? 'Smart AI Results' : 'نتائج السبورة الذكية'}>
            <div className="swb-ai-panel__head">
              <div className="row" style={{ gap: 6 }}>
                <WandSparkIcon size={16} />
                <strong>{aiResult.title}</strong>
              </div>
              <button type="button" className="ai-hdr-btn" aria-label={en ? 'Close' : 'إغلاق'} onClick={() => setAiResult(null)}>
                <CloseIcon size={15} />
              </button>
            </div>

            <div className="swb-ai-panel__body">
              <div className="swb-ai-block">
                <p className="swb-ai-block__label">{en ? 'Cleaned & Organized Writing' : 'الكلام بعد الترتيب والتنسيق'}</p>
                <div className="swb-ai-cleaned">{aiResult.cleanedText}</div>
                <div className="row row--wrap" style={{ gap: 6, marginTop: 8 }}>
                  <Button size="sm" variant="primary" onClick={() => applyCleanTextToBoard(true)}>
                    {en ? 'Replace handwriting with clean cards' : 'استبدل خط اليد ببطاقات مرتبة'}
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => applyCleanTextToBoard(false)}>
                    {en ? 'Add clean cards' : 'أضف كبطاقات'}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => { void saveResultAsNote() }}>
                    {en ? 'Save to Notes' : 'حفظ في الملاحظات'}
                  </Button>
                </div>
              </div>

              <div className="swb-ai-block">
                <p className="swb-ai-block__label">
                  {en ? `Extracted Tasks (${aiResult.tasks.length})` : `المهام المستخرجة (${aiResult.tasks.length})`}
                </p>
                {aiResult.tasks.length === 0 ? (
                  <p className="t-xs t-muted">{en ? 'No specific action tasks detected yet.' : 'لم تُكتشف مهام محددة بعد.'}</p>
                ) : (
                  <>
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
                          <span className="swb-task-prio">{task.priority}</span>
                        </label>
                      ))}
                    </div>
                    <div className="row row--wrap" style={{ gap: 6, marginTop: 8 }}>
                      <Button size="sm" variant="primary" leadingIcon={<CheckIcon size={14} />} onClick={() => { void addSelectedTasksToApp() }}>
                        {en ? 'Add Selected to My Tasks' : 'أضف المختار إلى المهام'}
                      </Button>
                    </div>
                  </>
                )}
              </div>
            </div>
          </aside>
        )}
      </div>

      <PdfViewerModal doc={pdfDoc} en={en} onClose={() => setPdfDoc(null)} />
    </section>
  )
}
