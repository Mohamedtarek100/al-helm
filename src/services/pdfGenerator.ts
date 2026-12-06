/**
 * Real Multi-Page Arabic/English/Code PDF 1.4 Generator + File Artifact Manager.
 *
 * Why Canvas-to-PDF 1.4 (/DCTDecode) in browser/Android WebView?
 * - Zero broken/reversed Arabic letters: relies on the OS/WebView's native HarfBuzz
 *   RTL shaping engine, supporting Arabic, English, mixed BiDi, code blocks, and emojis.
 * - Zero external megabyte font bundle bloat.
 * - Produces a 100% standards-compliant `%PDF-1.4 ... %%EOF` binary that works offline,
 *   in desktop browsers, AND inside Android Capacitor WebView (plus native Mobile Share!).
 */

import { openPdfOnAndroidNative } from './deviceBridge'

export interface AiGeneratedArtifact {
  id: string
  filename: string
  mimeType: string
  sizeBytes: number
  kind: 'pdf' | 'code' | 'document'
  title: string
  previewText: string
  /** Kept in-memory for instant Download / Share / Print inside the session. */
  blobUrl?: string
  /** Optional raw Markdown/text source so PDFs can also be opened in Vector Print / Selectable view. */
  sourceMarkdown?: string
  /** Rendered A4 page data URLs so the In-App PDF Reader displays crisp pages inside Web & Android WebView. */
  previewPages?: string[]
  /** Total page count for PDFs. */
  pageCount?: number
}

const artifactBlobs = new Map<string, { blob: Blob; artifact: AiGeneratedArtifact }>()

function safeCreateObjectUrl(blob: Blob): string | undefined {
  if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return undefined
  try {
    return URL.createObjectURL(blob)
  } catch {
    return undefined
  }
}

export function getArtifactBlob(id: string): Blob | null {
  return artifactBlobs.get(id)?.blob ?? null
}

function sanitizeFilename(raw: string, fallbackExt: string): string {
  const cleaned = raw
    .trim()
    .replace(/[<>:"/\\|?*]+/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80)
  const base = cleaned || `4ulife-document-${Date.now()}`
  if (/\.[a-z0-9]{1,8}$/i.test(base)) return base
  return `${base}.${fallbackExt}`
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes
}

function concatUint8Arrays(chunks: Uint8Array[]): Uint8Array {
  let total = 0
  for (const c of chunks) total += c.length
  const out = new Uint8Array(total)
  let offset = 0
  for (const c of chunks) {
    out.set(c, offset)
    offset += c.length
  }
  return out
}

const asciiEncoder = new TextEncoder()
function ascii(str: string): Uint8Array {
  return asciiEncoder.encode(str)
}

/**
 * Compile one or more JPEG page images into a valid multi-page A4 PDF 1.4 binary.
 */
export function buildPdfFromJpegPages(pages: Array<{ jpegBytes: Uint8Array; width: number; height: number }>): Uint8Array {
  const pageCount = Math.max(1, pages.length)
  // PDF Object numbering:
  // 1 = Catalog, 2 = Pages
  // For each page i (0..pageCount-1):
  //   pageObjId    = 3 + i * 3
  //   contentObjId = 4 + i * 3
  //   imageObjId   = 5 + i * 3
  const chunks: Uint8Array[] = []
  const offsets: number[] = [0] // index 0 unused (free object 0)
  let cursor = 0

  const push = (bytes: Uint8Array) => {
    chunks.push(bytes)
    cursor += bytes.length
  }
  const pushStr = (s: string) => push(ascii(s))

  // Header with binary marker comment
  push(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0xff, 0xff, 0xff, 0xff, 0x0a]))

  const startObj = (id: number) => {
    offsets[id] = cursor
    pushStr(`${id} 0 obj\n`)
  }
  const endObj = () => pushStr('\nendobj\n')

  // 1: Catalog
  startObj(1)
  pushStr('<< /Type /Catalog /Pages 2 0 R >>')
  endObj()

  // 2: Pages
  const kidsRefs = pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ')
  startObj(2)
  pushStr(`<< /Type /Pages /Kids [ ${kidsRefs} ] /Count ${pageCount} >>`)
  endObj()

  // A4 dimensions in PDF points (72 dpi)
  const a4W = 595.28
  const a4H = 841.89

  pages.forEach((p, i) => {
    const pageObjId = 3 + i * 3
    const contentObjId = 4 + i * 3
    const imageObjId = 5 + i * 3
    const imgName = `Im${i}`

    // Page object
    startObj(pageObjId)
    pushStr(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${a4W} ${a4H}] `
      + `/Resources << /XObject << /${imgName} ${imageObjId} 0 R >> >> `
      + `/Contents ${contentObjId} 0 R >>`,
    )
    endObj()

    // Content stream drawing JPEG to fill A4 page
    const streamCmd = `q\n${a4W} 0 0 ${a4H} 0 0 cm\n/${imgName} Do\nQ\n`
    const streamBytes = ascii(streamCmd)
    startObj(contentObjId)
    pushStr(`<< /Length ${streamBytes.length} >>\nstream\n`)
    push(streamBytes)
    pushStr('endstream')
    endObj()

    // Image XObject
    startObj(imageObjId)
    pushStr(
      `<< /Type /XObject /Subtype /Image /Width ${p.width} /Height ${p.height} `
      + `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpegBytes.length} >>\nstream\n`,
    )
    push(p.jpegBytes)
    pushStr('\nendstream')
    endObj()
  })

  // XRef table
  const xrefOffset = cursor
  const totalObjs = 3 + pageCount * 3
  pushStr(`xref\n0 ${totalObjs}\n`)
  pushStr('0000000000 65535 f \n')
  for (let id = 1; id < totalObjs; id += 1) {
    const off = String(offsets[id] ?? 0).padStart(10, '0')
    pushStr(`${off} 00000 n \n`)
  }

  pushStr(`trailer\n<< /Size ${totalObjs} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`)
  return concatUint8Arrays(chunks)
}

/**
 * Minimal pure-ASCII PDF 1.4 fallback when Canvas 2D is unavailable (e.g., jsdom tests).
 */
function buildMinimalTextPdf(title: string, body: string): Uint8Array {
  const safeAscii = (s: string) => s
    .replace(/[^\x20-\x7e]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
    .slice(0, 92)

  const lines = [title, '', ...body.split(/\r?\n/).slice(0, 42)].map(safeAscii)
  const ops: string[] = ['BT', '/F1 12 Tf', '50 780 Td', '16 TL']
  lines.forEach((line, idx) => {
    if (idx === 0) ops.push(`(${line}) Tj`)
    else ops.push(`T* (${line}) Tj`)
  })
  ops.push('ET')
  const stream = ascii(ops.join('\n') + '\n')

  const chunks: Uint8Array[] = []
  const offsets: number[] = [0]
  let cursor = 0
  const push = (b: Uint8Array) => { chunks.push(b); cursor += b.length }
  const pushStr = (s: string) => push(ascii(s))

  pushStr('%PDF-1.4\n')
  const objs: Array<{ id: number; body: Uint8Array }> = [
    { id: 1, body: ascii('<< /Type /Catalog /Pages 2 0 R >>') },
    { id: 2, body: ascii('<< /Type /Pages /Kids [ 3 0 R ] /Count 1 >>') },
    { id: 3, body: ascii('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>') },
    { id: 4, body: concatUint8Arrays([ascii(`<< /Length ${stream.length} >>\nstream\n`), stream, ascii('endstream')]) },
    { id: 5, body: ascii('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>') },
  ]
  for (const o of objs) {
    offsets[o.id] = cursor
    pushStr(`${o.id} 0 obj\n`)
    push(o.body)
    pushStr('\nendobj\n')
  }
  const xrefOffset = cursor
  pushStr(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`)
  for (let i = 1; i <= objs.length; i += 1) {
    pushStr(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`)
  }
  pushStr(`trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`)
  return concatUint8Arrays(chunks)
}

interface ParsedBlock {
  kind: 'h1' | 'h2' | 'h3' | 'bullet' | 'numbered' | 'quote' | 'table' | 'code' | 'paragraph' | 'divider'
  text: string
  lang?: string
  num?: string
  rows?: string[][]
}

function splitPdfTableRow(line: string): string[] {
  const inner = line.trim().replace(/^\|/, '').replace(/\|$/, '')
  const cells: string[] = []
  let current = ''
  let parenDepth = 0
  let inCode = false
  for (let i = 0; i < inner.length; i += 1) {
    const ch = inner[i]
    if (ch === '\\' && inner[i + 1] === '|') {
      current += '|'
      i += 1
      continue
    }
    if (ch === '`') inCode = !inCode
    else if (!inCode && (ch === '(' || ch === '[')) parenDepth += 1
    else if (!inCode && (ch === ')' || ch === ']')) parenDepth = Math.max(0, parenDepth - 1)
    if (ch === '|' && !inCode && parenDepth === 0) {
      cells.push(current.trim().replace(/\*\*/g, '').replace(/\\\(|\\\)/g, ''))
      current = ''
      continue
    }
    current += ch
  }
  cells.push(current.trim().replace(/\*\*/g, '').replace(/\\\(|\\\)/g, ''))
  return cells
}

function parseMarkdownBlocks(markdown: string): ParsedBlock[] {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n')
  const blocks: ParsedBlock[] = []
  let inCode = false
  let codeLang = ''
  let codeBuf: string[] = []
  let i = 0

  while (i < lines.length) {
    const raw = lines[i]
    const trimmed = raw.trim()
    if (trimmed.startsWith('```')) {
      if (inCode) {
        blocks.push({ kind: 'code', text: codeBuf.join('\n'), lang: codeLang })
        inCode = false
        codeLang = ''
        codeBuf = []
      } else {
        inCode = true
        codeLang = trimmed.slice(3).trim()
      }
      i += 1
      continue
    }
    if (inCode) {
      codeBuf.push(raw)
      i += 1
      continue
    }
    if (!trimmed) {
      i += 1
      continue
    }

    // Markdown table block (`| a | b |`) — ignores `|` inside `O(|V|)` or inline code
    if (trimmed.startsWith('|') && trimmed.endsWith('|') && splitPdfTableRow(trimmed).length >= 2) {
      const rows: string[][] = []
      while (i < lines.length) {
        const t = lines[i].trim()
        if (!t.startsWith('|') || !t.endsWith('|')) break
        const cells = splitPdfTableRow(t)
        const isSeparator = cells.every((c) => /^:?-{2,}:?$/.test(c))
        if (!isSeparator) rows.push(cells)
        i += 1
      }
      if (rows.length > 0) {
        blocks.push({ kind: 'table', text: '', rows })
      }
      continue
    }

    if (/^[-*_]{3,}$/.test(trimmed)) {
      blocks.push({ kind: 'divider', text: '' })
    } else if (trimmed.startsWith('### ')) {
      blocks.push({ kind: 'h3', text: trimmed.slice(4).replace(/\*\*/g, '') })
    } else if (trimmed.startsWith('## ')) {
      blocks.push({ kind: 'h2', text: trimmed.slice(3).replace(/\*\*/g, '') })
    } else if (trimmed.startsWith('# ')) {
      blocks.push({ kind: 'h1', text: trimmed.slice(2).replace(/\*\*/g, '') })
    } else if (trimmed.startsWith('> ')) {
      blocks.push({ kind: 'quote', text: trimmed.slice(2).replace(/\*\*/g, '') })
    } else if (/^\d+[.)]\s+/.test(trimmed)) {
      const m = /^(\d+)[.)]\s+(.+)$/.exec(trimmed)
      blocks.push({ kind: 'numbered', num: m ? m[1] : '1', text: (m ? m[2] : trimmed).replace(/\*\*/g, '') })
    } else if (/^[-*•]\s+/.test(trimmed)) {
      blocks.push({ kind: 'bullet', text: trimmed.replace(/^[-*•]\s+/, '').replace(/\*\*/g, '') })
    } else {
      blocks.push({ kind: 'paragraph', text: trimmed.replace(/\*\*/g, '') })
    }
    i += 1
  }
  if (inCode && codeBuf.length > 0) {
    blocks.push({ kind: 'code', text: codeBuf.join('\n'), lang: codeLang })
  }
  return blocks
}

function wrapCanvasText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean)
  if (words.length === 0) return ['']
  const lines: string[] = []
  let current = words[0]
  for (let i = 1; i < words.length; i += 1) {
    const test = `${current} ${words[i]}`
    if (ctx.measureText(test).width <= maxWidth) {
      current = test
    } else {
      lines.push(current)
      current = words[i]
    }
  }
  lines.push(current)
  return lines
}

function renderDocumentToCanvasPages(title: string, subtitle: string, markdown: string): Array<{ jpegBytes: Uint8Array; dataUrl: string; width: number; height: number }> | null {
  if (typeof document === 'undefined') return null
  const testCanvas = document.createElement('canvas')
  let testCtx: CanvasRenderingContext2D | null = null
  try {
    testCtx = testCanvas.getContext('2d')
  } catch {
    return null
  }
  if (!testCtx || typeof testCanvas.toDataURL !== 'function') return null

  const W = 1240
  const H = 1754
  const marginX = 88
  const maxTextW = W - marginX * 2
  const bottomLimit = H - 110
  const isRtl = /[\u0600-\u06FF]/.test(`${title} ${markdown}`)
  const fontFamily = isRtl
    ? '"Cairo", "Tajawal", "Segoe UI", "Noto Sans Arabic", Tahoma, Arial, sans-serif'
    : '"Inter", "Segoe UI", system-ui, -apple-system, Arial, sans-serif'
  const monoFamily = '"Cascadia Code", "Fira Code", Consolas, "Courier New", monospace'

  const pages: HTMLCanvasElement[] = []
  let canvas!: HTMLCanvasElement
  let ctx!: CanvasRenderingContext2D
  let y = 0

  const newPage = (isFirst: boolean) => {
    canvas = document.createElement('canvas')
    canvas.width = W
    canvas.height = H
    const nextCtx = canvas.getContext('2d')
    if (!nextCtx) return
    ctx = nextCtx
    pages.push(canvas)

    // Crisp off-white paper background
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, W, H)

    if (isFirst) {
      // Executive top accent banner
      const grad = ctx.createLinearGradient(0, 0, W, 220)
      grad.addColorStop(0, '#0f172a')
      grad.addColorStop(1, '#1d4ed8')
      ctx.fillStyle = grad
      ctx.fillRect(0, 0, W, 220)

      ctx.direction = isRtl ? 'rtl' : 'ltr'
      ctx.textAlign = isRtl ? 'right' : 'left'
      const xAnchor = isRtl ? W - marginX : marginX

      ctx.fillStyle = '#93c5fd'
      ctx.font = `600 22px ${fontFamily}`
      ctx.fillText('4uLife AI · Document Studio', xAnchor, 64)

      ctx.fillStyle = '#ffffff'
      ctx.font = `700 42px ${fontFamily}`
      const titleLines = wrapCanvasText(ctx, title || 'Document', maxTextW).slice(0, 2)
      let ty = 122
      for (const tl of titleLines) {
        ctx.fillText(tl, xAnchor, ty)
        ty += 48
      }

      const sub = subtitle || new Date().toLocaleDateString(isRtl ? 'ar-EG' : 'en-US', { dateStyle: 'long' })
      ctx.fillStyle = '#dbeafe'
      ctx.font = `400 22px ${fontFamily}`
      ctx.fillText(sub, xAnchor, 198)

      y = 280
    } else {
      // Subtle top bar on subsequent pages
      ctx.fillStyle = '#1d4ed8'
      ctx.fillRect(0, 0, W, 10)
      y = 95
    }
  }

  const ensureSpace = (needed: number) => {
    if (y + needed > bottomLimit) newPage(false)
  }

  newPage(true)
  const blocks = parseMarkdownBlocks(markdown)

  for (const block of blocks) {
    const blockRtl = block.kind === 'code' ? false : (/[\u0600-\u06FF]/.test(block.text) || isRtl)
    ctx.direction = blockRtl ? 'rtl' : 'ltr'
    ctx.textAlign = blockRtl ? 'right' : 'left'
    const xAnchor = blockRtl ? W - marginX : marginX

    if (block.kind === 'divider') {
      ensureSpace(32)
      ctx.strokeStyle = '#cbd5e1'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(marginX, y)
      ctx.lineTo(W - marginX, y)
      ctx.stroke()
      y += 28
      continue
    }

    if (block.kind === 'h1' || block.kind === 'h2' || block.kind === 'h3') {
      const size = block.kind === 'h1' ? 34 : block.kind === 'h2' ? 29 : 25
      const lineH = size + 14
      ctx.font = `700 ${size}px ${fontFamily}`
      const lines = wrapCanvasText(ctx, block.text, maxTextW)
      ensureSpace(lines.length * lineH + 24)
      y += 12
      ctx.fillStyle = '#0f172a'
      for (const line of lines) {
        ctx.fillText(line, xAnchor, y)
        y += lineH
      }
      if (block.kind !== 'h3') {
        ctx.fillStyle = '#3b82f6'
        const barW = Math.min(180, maxTextW)
        ctx.fillRect(blockRtl ? W - marginX - barW : marginX, y - 8, barW, 4)
      }
      y += 16
      continue
    }

    if (block.kind === 'code') {
      const codeLines = block.text.split('\n')
      const lineH = 29
      const pad = 22
      const boxH = Math.min(bottomLimit - 140, codeLines.length * lineH + pad * 2 + (block.lang ? 24 : 0))
      ensureSpace(Math.min(boxH + 20, 260))

      let idx = 0
      while (idx < codeLines.length) {
        const availLines = Math.max(3, Math.floor((bottomLimit - y - pad * 2 - 28) / lineH))
        const slice = codeLines.slice(idx, idx + availLines)
        const sliceH = slice.length * lineH + pad * 2 + (idx === 0 && block.lang ? 24 : 0)

        ctx.fillStyle = '#0f172a'
        ctx.fillRect(marginX, y - 16, maxTextW, sliceH)
        ctx.strokeStyle = '#334155'
        ctx.lineWidth = 1.5
        ctx.strokeRect(marginX, y - 16, maxTextW, sliceH)

        ctx.direction = 'ltr'
        ctx.textAlign = 'left'
        let cy = y + pad - 6
        if (idx === 0 && block.lang) {
          ctx.fillStyle = '#60a5fa'
          ctx.font = `700 18px ${monoFamily}`
          ctx.fillText(block.lang.toUpperCase(), marginX + 22, cy)
          cy += 26
        }
        ctx.fillStyle = '#e2e8f0'
        ctx.font = `400 20px ${monoFamily}`
        for (const cl of slice) {
          ctx.fillText(cl.slice(0, 86), marginX + 22, cy)
          cy += lineH
        }
        y = y - 16 + sliceH + 24
        idx += slice.length
        if (idx < codeLines.length) newPage(false)
      }
      continue
    }

    if (block.kind === 'quote') {
      ctx.font = `500 23px ${fontFamily}`
      const lines = wrapCanvasText(ctx, block.text, maxTextW - 52)
      const lineH = 36
      const boxH = lines.length * lineH + 28
      ensureSpace(boxH + 16)
      ctx.fillStyle = '#eff6ff'
      ctx.fillRect(marginX, y - 16, maxTextW, boxH)
      ctx.fillStyle = '#2563eb'
      ctx.fillRect(blockRtl ? W - marginX - 6 : marginX, y - 16, 6, boxH)
      ctx.fillStyle = '#1e3a8a'
      let qy = y + 14
      for (const line of lines) {
        ctx.fillText(line, blockRtl ? xAnchor - 24 : xAnchor + 24, qy)
        qy += lineH
      }
      y = y - 16 + boxH + 18
      continue
    }

    if (block.kind === 'table' && block.rows && block.rows.length > 0) {
      const colCount = Math.max(...block.rows.map((r) => r.length), 1)
      const colW = maxTextW / colCount
      const cellPad = 12
      const cellLineH = 26
      for (let rIdx = 0; rIdx < block.rows.length; rIdx += 1) {
        const row = block.rows[rIdx]
        const isHeader = rIdx === 0
        ctx.font = isHeader ? `700 19px ${fontFamily}` : `400 18px ${fontFamily}`
        const wrappedCells = Array.from({ length: colCount }, (_, c) =>
          wrapCanvasText(ctx, row[c] ?? '', Math.max(40, colW - cellPad * 2)).slice(0, 4),
        )
        const maxLines = Math.max(1, ...wrappedCells.map((lines) => lines.length))
        const rowH = Math.max(42, maxLines * cellLineH + 18)
        ensureSpace(rowH + 10)

        ctx.fillStyle = isHeader ? '#0f172a' : rIdx % 2 === 1 ? '#f8fafc' : '#ffffff'
        ctx.fillRect(marginX, y - 14, maxTextW, rowH)
        ctx.strokeStyle = '#cbd5e1'
        ctx.lineWidth = 1
        ctx.strokeRect(marginX, y - 14, maxTextW, rowH)

        ctx.fillStyle = isHeader ? '#ffffff' : '#1e293b'
        for (let c = 0; c < colCount; c += 1) {
          const colVisualIdx = isRtl ? (colCount - 1 - c) : c
          const cellX = marginX + colVisualIdx * colW
          if (c > 0) {
            ctx.beginPath()
            ctx.moveTo(marginX + c * colW, y - 14)
            ctx.lineTo(marginX + c * colW, y - 14 + rowH)
            ctx.stroke()
          }
          ctx.save()
          ctx.beginPath()
          ctx.rect(cellX + 4, y - 14, Math.max(10, colW - 8), rowH)
          ctx.clip()
          ctx.direction = isRtl ? 'rtl' : 'ltr'
          ctx.textAlign = isRtl ? 'right' : 'left'
          let ly = y + 12
          for (const line of wrappedCells[c]) {
            ctx.fillText(line, isRtl ? cellX + colW - cellPad : cellX + cellPad, ly)
            ly += cellLineH
          }
          ctx.restore()
        }
        y += rowH
      }
      y += 18
      continue
    }

    if (block.kind === 'numbered') {
      ctx.font = `400 24px ${fontFamily}`
      const lines = wrapCanvasText(ctx, `${block.num || '1'}. ${block.text}`, maxTextW - 18)
      const lineH = 38
      ensureSpace(lines.length * lineH + 10)
      ctx.fillStyle = '#0f172a'
      for (const line of lines) {
        ctx.fillText(line, blockRtl ? xAnchor - 12 : xAnchor + 12, y)
        y += lineH
      }
      y += 6
      continue
    }

    if (block.kind === 'bullet') {
      ctx.font = `400 24px ${fontFamily}`
      const lines = wrapCanvasText(ctx, `• ${block.text}`, maxTextW - 18)
      const lineH = 38
      ensureSpace(lines.length * lineH + 10)
      ctx.fillStyle = '#1e293b'
      for (const line of lines) {
        ctx.fillText(line, blockRtl ? xAnchor - 12 : xAnchor + 12, y)
        y += lineH
      }
      y += 6
      continue
    }

    // Paragraph
    ctx.font = `400 24px ${fontFamily}`
    const lines = wrapCanvasText(ctx, block.text, maxTextW)
    const lineH = 38
    for (const line of lines) {
      ensureSpace(lineH + 8)
      ctx.fillStyle = '#1e293b'
      ctx.fillText(line, xAnchor, y)
      y += lineH
    }
    y += 14
  }

  // Add page numbers & footer to every page
  const total = pages.length
  const jpegPages: Array<{ jpegBytes: Uint8Array; dataUrl: string; width: number; height: number }> = []
  pages.forEach((pg, i) => {
    const pctx = pg.getContext('2d')
    if (pctx) {
      pctx.strokeStyle = '#e2e8f0'
      pctx.lineWidth = 1.5
      pctx.beginPath()
      pctx.moveTo(marginX, H - 72)
      pctx.lineTo(W - marginX, H - 72)
      pctx.stroke()

      pctx.direction = 'ltr'
      pctx.fillStyle = '#64748b'
      pctx.font = `500 18px ${fontFamily}`
      pctx.textAlign = 'left'
      pctx.fillText('Generated by 4uLife AI Studio', marginX, H - 40)
      pctx.textAlign = 'right'
      pctx.fillText(`${i + 1} / ${total}`, W - marginX, H - 40)
    }
    const dataUrl = pg.toDataURL('image/jpeg', 0.9)
    const base64 = dataUrl.split(',')[1]
    if (!base64) return
    jpegPages.push({ jpegBytes: base64ToUint8Array(base64), dataUrl, width: W, height: H })
  })

  return jpegPages.length > 0 ? jpegPages : null
}

/**
 * Generates a real downloadable `.pdf` file (Arabic RTL + English + Tables + Code supported)
 * and registers it in the in-memory artifact store with high-DPI preview pages for the In-App PDF Reader.
 */
export function generatePdfArtifact(options: {
  title: string
  subtitle?: string
  content: string
  filename?: string
}): AiGeneratedArtifact {
  const title = options.title.trim() || '4uLife Report'
  const subtitle = (options.subtitle ?? '').trim()
  const content = options.content.trim() || title
  const filename = sanitizeFilename(options.filename || title, 'pdf')

  const canvasPages = renderDocumentToCanvasPages(title, subtitle, content)
  const pdfBytes = canvasPages
    ? buildPdfFromJpegPages(canvasPages)
    : buildMinimalTextPdf(title, content)

  const blob = new Blob([pdfBytes as BlobPart], { type: 'application/pdf' })
  const id = `art_pdf_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
  const blobUrl = safeCreateObjectUrl(blob)

  const artifact: AiGeneratedArtifact = {
    id,
    filename,
    mimeType: 'application/pdf',
    sizeBytes: pdfBytes.byteLength,
    kind: 'pdf',
    title,
    previewText: content.slice(0, 180),
    blobUrl,
    sourceMarkdown: `# ${title}\n${subtitle ? `_${subtitle}_\n\n` : '\n'}${content}`,
    previewPages: canvasPages ? canvasPages.map((p) => p.dataUrl) : undefined,
    pageCount: canvasPages ? canvasPages.length : 1,
  }
  artifactBlobs.set(id, { blob, artifact })
  return artifact
}

/**
 * Generates any downloadable code, Markdown, HTML, CSV, JSON, or text file artifact.
 */
export function generateFileArtifact(options: {
  filename: string
  content: string
  mimeType?: string
  title?: string
}): AiGeneratedArtifact {
  const extMatch = /\.([a-z0-9]{1,8})$/i.exec(options.filename.trim())
  const ext = extMatch ? extMatch[1].toLowerCase() : 'txt'
  const filename = sanitizeFilename(options.filename, ext)
  const mimeMap: Record<string, string> = {
    md: 'text/markdown;charset=utf-8',
    html: 'text/html;charset=utf-8',
    css: 'text/css;charset=utf-8',
    js: 'text/javascript;charset=utf-8',
    ts: 'text/typescript;charset=utf-8',
    tsx: 'text/typescript;charset=utf-8',
    py: 'text/x-python;charset=utf-8',
    json: 'application/json;charset=utf-8',
    csv: 'text/csv;charset=utf-8',
    sql: 'text/sql;charset=utf-8',
    txt: 'text/plain;charset=utf-8',
  }
  const mimeType = options.mimeType || mimeMap[ext] || 'text/plain;charset=utf-8'
  const codeExts = new Set(['js', 'ts', 'tsx', 'jsx', 'py', 'cpp', 'c', 'java', 'cs', 'html', 'css', 'sql', 'json', 'sh', 'ps1'])
  const blob = new Blob([options.content], { type: mimeType })
  const id = `art_file_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
  const blobUrl = safeCreateObjectUrl(blob)

  const artifact: AiGeneratedArtifact = {
    id,
    filename,
    mimeType,
    sizeBytes: blob.size,
    kind: codeExts.has(ext) ? 'code' : 'document',
    title: options.title || filename,
    previewText: options.content.slice(0, 180),
    blobUrl,
  }
  artifactBlobs.set(id, { blob, artifact })
  return artifact
}

/** Triggers a direct browser/WebView file download for an artifact. */
export function downloadArtifact(artifact: AiGeneratedArtifact): boolean {
  if (typeof document === 'undefined') return false
  const stored = artifactBlobs.get(artifact.id)
  const url = artifact.blobUrl || (stored ? URL.createObjectURL(stored.blob) : '')
  if (!url) return false
  const a = document.createElement('a')
  a.href = url
  a.download = artifact.filename
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  a.remove()
  return true
}

/** Uses Android native FileProvider Share/Viewer when on APK, Web Share API on mobile web, or direct download. */
export async function shareOrDownloadArtifact(artifact: AiGeneratedArtifact, openExternally = false): Promise<'shared' | 'downloaded' | 'failed'> {
  const stored = artifactBlobs.get(artifact.id)
  if (stored && artifact.kind === 'pdf') {
    const handledNatively = await openPdfOnAndroidNative(stored.blob, artifact.filename, !openExternally)
    if (handledNatively) return 'shared'
  }
  if (stored && typeof navigator !== 'undefined' && typeof navigator.share === 'function' && typeof File !== 'undefined') {
    try {
      const file = new File([stored.blob], artifact.filename, { type: artifact.mimeType })
      const navWithCanShare = navigator as Navigator & { canShare?: (data?: ShareData) => boolean }
      if (!navWithCanShare.canShare || navWithCanShare.canShare({ files: [file] })) {
        await navigator.share({ title: artifact.title, files: [file] })
        return 'shared'
      }
    } catch {
      // Fall through to standard download
    }
  }
  return downloadArtifact(artifact) ? 'downloaded' : 'failed'
}

/** Opens a crisp HTML print window so desktop users can also export crisp selectable vector PDF. */
export function openPrintablePdfSheet(artifact: AiGeneratedArtifact): void {
  if (typeof window === 'undefined') return
  const w = window.open('', '_blank', 'noopener,noreferrer')
  if (!w) return
  const src = artifact.sourceMarkdown || artifact.previewText
  const isRtl = /[\u0600-\u06FF]/.test(src)
  const escaped = src
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/^### (.+)$/gm, '<h3>$1</h3>')
    .replace(/^## (.+)$/gm, '<h2>$1</h2>')
    .replace(/^# (.+)$/gm, '<h1>$1</h1>')
    .replace(/\n/g, '<br/>')

  w.document.write(`<!doctype html>
<html dir="${isRtl ? 'rtl' : 'ltr'}" lang="${isRtl ? 'ar' : 'en'}">
<head>
<meta charset="utf-8" />
<title>${artifact.title.replace(/</g, '&lt;')}</title>
<style>
  body { font-family: "Cairo", "Segoe UI", system-ui, sans-serif; max-width: 820px; margin: 32px auto; padding: 0 24px; color: #0f172a; line-height: 1.75; }
  h1 { color: #1d4ed8; border-bottom: 2px solid #dbeafe; padding-bottom: 8px; }
  h2 { color: #0f172a; margin-top: 24px; }
  @media print { .no-print { display: none; } }
</style>
</head>
<body>
  <div class="no-print" style="margin-bottom:16px">
    <button onclick="window.print()" style="padding:8px 16px;background:#1d4ed8;color:#fff;border:0;border-radius:8px;cursor:pointer;font-weight:700">Print / Save as Vector PDF</button>
  </div>
  ${escaped}
</body>
</html>`)
  w.document.close()
}
