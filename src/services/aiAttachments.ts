/**
 * Multimodal File, Image, Code & PDF Attachment Processor for 4uLife AI Agent.
 *
 * Works seamlessly on Mobile (Android Camera/Gallery/Files) and Desktop:
 * - Images: auto-resized to <=1024px JPEG (~80-160 KB) for fast Vision inference.
 * - PDFs: extracts text via on-demand pdf.js CDN (for compressed streams) with an
 *   instant pure-TS PDF text-stream fallback when offline.
 * - Code / Text / Markdown / JSON / CSV / SQL / Logs: full UTF-8 content with stats.
 */

export interface AiAttachment {
  id: string
  name: string
  mimeType: string
  sizeBytes: number
  kind: 'image' | 'pdf' | 'code' | 'text'
  /** Compressed JPEG/PNG data URL for image vision calls & UI preview. */
  dataUrl?: string
  /** Extracted text content for code/text/PDF files. */
  textContent?: string
  width?: number
  height?: number
  truncated?: boolean
}

const CODE_EXTENSIONS = new Set([
  'js', 'mjs', 'cjs', 'jsx', 'ts', 'tsx', 'py', 'cpp', 'cc', 'c', 'h', 'hpp',
  'java', 'kt', 'cs', 'go', 'rs', 'php', 'rb', 'swift', 'dart', 'html', 'htm',
  'css', 'scss', 'sass', 'sql', 'sh', 'bash', 'ps1', 'yaml', 'yml', 'toml',
  'json', 'xml', 'gradle', 'dockerfile', 'makefile',
])

const MAX_TEXT_CHARS = 42_000
const MAX_IMAGE_DIM = 1024

function readBlobAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ''))
    reader.onerror = () => reject(new Error('Failed to read file as data URL.'))
    reader.readAsDataURL(file)
  })
}

function readBlobAsText(file: Blob): Promise<string> {
  if (typeof file.text === 'function') return file.text()
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ''))
    reader.onerror = () => reject(new Error('Failed to read file as text.'))
    reader.readAsText(file)
  })
}

function readBlobAsArrayBuffer(file: Blob): Promise<ArrayBuffer> {
  if (typeof file.arrayBuffer === 'function') return file.arrayBuffer()
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as ArrayBuffer)
    reader.onerror = () => reject(new Error('Failed to read binary file.'))
    reader.readAsArrayBuffer(file)
  })
}

async function compressImageDataUrl(rawDataUrl: string): Promise<{ dataUrl: string; width?: number; height?: number }> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return { dataUrl: rawDataUrl }
  }
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => {
      try {
        let w = img.naturalWidth || img.width
        let h = img.naturalHeight || img.height
        if (w > MAX_IMAGE_DIM || h > MAX_IMAGE_DIM) {
          const scale = MAX_IMAGE_DIM / Math.max(w, h)
          w = Math.max(1, Math.round(w * scale))
          h = Math.max(1, Math.round(h * scale))
        }
        const canvas = document.createElement('canvas')
        canvas.width = w
        canvas.height = h
        const ctx = canvas.getContext('2d')
        if (!ctx) {
          resolve({ dataUrl: rawDataUrl, width: w, height: h })
          return
        }
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(0, 0, w, h)
        ctx.drawImage(img, 0, 0, w, h)
        const compressed = canvas.toDataURL('image/jpeg', 0.8)
        resolve({ dataUrl: compressed || rawDataUrl, width: w, height: h })
      } catch {
        resolve({ dataUrl: rawDataUrl })
      }
    }
    img.onerror = () => resolve({ dataUrl: rawDataUrl })
    img.src = rawDataUrl
  })
}

/**
 * Pure-TS offline PDF text extractor for uncompressed PDF text streams (`BT ... ET` / `Tj` / `TJ`).
 */
export function extractBasicPdfText(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer)
  let latin = ''
  const limit = Math.min(bytes.length, 2_000_000)
  for (let i = 0; i < limit; i += 1) {
    latin += String.fromCharCode(bytes[i])
  }

  const pieces: string[] = []
  const literalRegex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*Tj/g
  let m: RegExpExecArray | null
  while ((m = literalRegex.exec(latin)) !== null) {
    const cleaned = m[1]
      .replace(/\\n/g, '\n')
      .replace(/\\r/g, '')
      .replace(/\\t/g, ' ')
      .replace(/\\\(/g, '(')
      .replace(/\\\)/g, ')')
      .replace(/\\\\/g, '\\')
    if (cleaned.trim()) pieces.push(cleaned)
  }

  const tjArrayRegex = /\[([^\]]+)\]\s*TJ/g
  while ((m = tjArrayRegex.exec(latin)) !== null) {
    const inner = m[1]
    const sub = inner.match(/\(([^()\\]*(?:\\.[^()\\]*)*)\)/g)
    if (sub) {
      const joined = sub.map((s) => s.slice(1, -1).replace(/\\\(/g, '(').replace(/\\\)/g, ')')).join('')
      if (joined.trim()) pieces.push(joined)
    }
  }

  return pieces.join('\n').trim()
}

/**
 * Best-effort dynamic pdf.js extraction from jsDelivr CDN (for compressed FlateDecode/Arabic PDFs).
 */
async function tryExtractPdfViaCdn(buffer: ArrayBuffer): Promise<string | null> {
  if (typeof window === 'undefined' || !navigator.onLine) return null
  try {
    const cdnUrl = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.8.69/build/pdf.min.mjs'
    const workerUrl = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.8.69/build/pdf.worker.min.mjs'
    const pdfjs = await Promise.race([
      import(/* @vite-ignore */ cdnUrl) as Promise<{
        GlobalWorkerOptions?: { workerSrc?: string }
        getDocument: (src: { data: Uint8Array; disableWorker?: boolean }) => {
          promise: Promise<{
            numPages: number
            getPage: (n: number) => Promise<{ getTextContent: () => Promise<{ items: Array<{ str?: string }> }> }>
          }>
        }
      }>,
      new Promise<never>((_, reject) => window.setTimeout(() => reject(new Error('pdfjs timeout')), 6000)),
    ])
    if (pdfjs.GlobalWorkerOptions) pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
    const doc = await pdfjs.getDocument({ data: new Uint8Array(buffer), disableWorker: true }).promise
    const maxPages = Math.min(doc.numPages, 25)
    const pagesText: string[] = []
    for (let p = 1; p <= maxPages; p += 1) {
      const page = await doc.getPage(p)
      const content = await page.getTextContent()
      const line = content.items.map((it) => it.str ?? '').join(' ').replace(/\s+/g, ' ').trim()
      if (line) pagesText.push(`--- Page ${p} ---\n${line}`)
    }
    return pagesText.join('\n\n').trim() || null
  } catch {
    return null
  }
}

export async function processUploadedFile(file: File): Promise<AiAttachment> {
  const id = `att_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
  const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
  const mime = file.type || ''

  // 1. Images (Camera / Gallery / Screenshot)
  if (mime.startsWith('image/') || ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'].includes(ext)) {
    const rawUrl = await readBlobAsDataUrl(file)
    const { dataUrl, width, height } = await compressImageDataUrl(rawUrl)
    return {
      id,
      name: file.name || 'image.jpg',
      mimeType: mime || 'image/jpeg',
      sizeBytes: file.size,
      kind: 'image',
      dataUrl,
      width,
      height,
    }
  }

  // 2. PDF documents
  if (mime === 'application/pdf' || ext === 'pdf') {
    const buf = await readBlobAsArrayBuffer(file)
    let extracted = await tryExtractPdfViaCdn(buf)
    if (!extracted) extracted = extractBasicPdfText(buf)
    const truncated = extracted.length > MAX_TEXT_CHARS
    return {
      id,
      name: file.name,
      mimeType: 'application/pdf',
      sizeBytes: file.size,
      kind: 'pdf',
      textContent: extracted
        ? extracted.slice(0, MAX_TEXT_CHARS)
        : '[PDF file uploaded — scanned/image-only PDF or compressed stream without extractable text. Ask the user to paste key sections or upload a screenshot of the page for Vision analysis.]',
      truncated,
    }
  }

  // 3. Code / Text / Markdown / JSON / CSV / SQL / HTML
  const text = await readBlobAsText(file)
  const truncated = text.length > MAX_TEXT_CHARS
  return {
    id,
    name: file.name,
    mimeType: mime || 'text/plain',
    sizeBytes: file.size,
    kind: CODE_EXTENSIONS.has(ext) ? 'code' : 'text',
    textContent: text.slice(0, MAX_TEXT_CHARS),
    truncated,
  }
}

export function formatAttachmentsForPrompt(attachments: AiAttachment[], maxCharsPerFile = 12_000): string {
  if (!attachments.length) return ''
  const blocks: string[] = []
  for (const att of attachments) {
    if (att.kind === 'image') {
      blocks.push(`[Attached Image: ${att.name}${att.width && att.height ? ` (${att.width}x${att.height})` : ''}]`)
    } else if (att.textContent) {
      const body = att.textContent.slice(0, maxCharsPerFile)
      const cutNote = att.textContent.length > maxCharsPerFile ? '\n... [truncated for context limit]' : ''
      blocks.push(`[Attached ${att.kind.toUpperCase()} File: ${att.name} (${Math.round(att.sizeBytes / 1024) || 1} KB)]\n\`\`\`\n${body}${cutNote}\n\`\`\``)
    }
  }
  return blocks.join('\n\n')
}
