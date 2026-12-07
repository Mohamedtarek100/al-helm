/**
 * Lossless Client-Side Pixel Image Studio Editor.
 *
 * Works both autonomously via AI tool calls (`edit_image` pixel mode) and
 * interactively in the Image Edit Studio modal — 100% preserving the user's
 * real photo pixels while applying filters, color grading, rotation, flips,
 * aspect-ratio crops, vignettes, and crisp Arabic RTL / English text overlays.
 */

export type ImageFilterPreset =
  | 'none'
  | 'noir'
  | 'warm'
  | 'cyber'
  | 'vintage'
  | 'vivid'
  | 'rose'
  | 'sepia'
  | 'invert'

export type ImageCropRatio = 'original' | '1:1' | '16:9' | '9:16' | '4:3' | '4:5'

export interface PixelEditOptions {
  filter?: ImageFilterPreset
  brightness?: number // -100 .. +100 (0 = unchanged)
  contrast?: number   // -100 .. +100 (0 = unchanged)
  saturation?: number // -100 .. +100 (0 = unchanged)
  blur?: number       // 0 .. 12 px
  vignette?: number   // 0 .. 100
  rotate?: 0 | 90 | 180 | 270
  flipH?: boolean
  flipV?: boolean
  cropRatio?: ImageCropRatio
  topText?: string
  bottomText?: string
  textColor?: string
  textSize?: number // 18 .. 72
}

export interface PixelEditResult {
  imageDataUrl: string
  width: number
  height: number
  appliedOps: string[]
}

const FILTER_CSS: Record<ImageFilterPreset, string> = {
  none: '',
  noir: 'grayscale(100%) contrast(125%) brightness(98%)',
  warm: 'sepia(24%) saturate(135%) brightness(104%)',
  cyber: 'contrast(118%) saturate(150%) hue-rotate(155deg)',
  vintage: 'sepia(42%) contrast(94%) brightness(102%) saturate(85%)',
  vivid: 'saturate(155%) contrast(112%) brightness(103%)',
  rose: 'sepia(18%) hue-rotate(-26deg) saturate(132%) brightness(104%)',
  sepia: 'sepia(90%) contrast(105%)',
  invert: 'invert(100%)',
}

export function buildCanvasFilterString(opts: PixelEditOptions): string {
  const parts: string[] = []
  if (opts.filter && opts.filter !== 'none' && FILTER_CSS[opts.filter]) {
    parts.push(FILTER_CSS[opts.filter])
  }
  if (typeof opts.brightness === 'number' && opts.brightness !== 0) {
    const b = Math.max(20, Math.min(220, 100 + opts.brightness))
    parts.push(`brightness(${b}%)`)
  }
  if (typeof opts.contrast === 'number' && opts.contrast !== 0) {
    const c = Math.max(20, Math.min(240, 100 + opts.contrast))
    parts.push(`contrast(${c}%)`)
  }
  if (typeof opts.saturation === 'number' && opts.saturation !== 0) {
    const s = Math.max(0, Math.min(260, 100 + opts.saturation))
    parts.push(`saturate(${s}%)`)
  }
  if (typeof opts.blur === 'number' && opts.blur > 0) {
    parts.push(`blur(${Math.min(14, Math.max(0, opts.blur))}px)`)
  }
  return parts.join(' ').trim() || 'none'
}

export function describePixelOps(opts: PixelEditOptions): string[] {
  const ops: string[] = []
  if (opts.filter && opts.filter !== 'none') ops.push(`filter:${opts.filter}`)
  if (opts.brightness) ops.push(`brightness:${opts.brightness > 0 ? '+' : ''}${opts.brightness}`)
  if (opts.contrast) ops.push(`contrast:${opts.contrast > 0 ? '+' : ''}${opts.contrast}`)
  if (opts.saturation) ops.push(`saturation:${opts.saturation > 0 ? '+' : ''}${opts.saturation}`)
  if (opts.blur && opts.blur > 0) ops.push(`blur:${opts.blur}px`)
  if (opts.vignette && opts.vignette > 0) ops.push(`vignette:${opts.vignette}%`)
  if (opts.rotate) ops.push(`rotate:${opts.rotate}deg`)
  if (opts.flipH) ops.push('flipH')
  if (opts.flipV) ops.push('flipV')
  if (opts.cropRatio && opts.cropRatio !== 'original') ops.push(`crop:${opts.cropRatio}`)
  if (opts.topText?.trim()) ops.push('top-text')
  if (opts.bottomText?.trim()) ops.push('bottom-text')
  return ops
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Could not decode image'))
    img.src = src
  })
}

function ratioValue(ratio: ImageCropRatio): number | null {
  switch (ratio) {
    case '1:1': return 1
    case '16:9': return 16 / 9
    case '9:16': return 9 / 16
    case '4:3': return 4 / 3
    case '4:5': return 4 / 5
    default: return null
  }
}

function drawCaptionBanner(
  ctx: CanvasRenderingContext2D,
  text: string,
  position: 'top' | 'bottom',
  canvasW: number,
  canvasH: number,
  color: string,
  sizeHint: number,
) {
  const clean = text.trim()
  if (!clean) return
  const scaleFactor = Math.max(0.7, Math.min(2.2, canvasW / 760))
  const fontSize = Math.round(Math.max(20, Math.min(76, sizeHint)) * scaleFactor)
  const padX = Math.round(canvasW * 0.05)
  const maxWidth = canvasW - padX * 2

  ctx.save()
  ctx.font = `800 ${fontSize}px system-ui, -apple-system, "Segoe UI", Tahoma, sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.direction = /[\u0600-\u06FF]/.test(clean) ? 'rtl' : 'ltr'

  const words = clean.split(/\s+/)
  const lines: string[] = []
  let line = ''
  for (const w of words) {
    const candidate = line ? `${line} ${w}` : w
    if (ctx.measureText(candidate).width > maxWidth && line) {
      lines.push(line)
      line = w
    } else {
      line = candidate
    }
  }
  if (line) lines.push(line)

  const lineH = Math.round(fontSize * 1.28)
  const blockH = lines.length * lineH + Math.round(fontSize * 0.75)
  const boxY = position === 'top' ? Math.round(canvasH * 0.04) : Math.max(12, canvasH - blockH - Math.round(canvasH * 0.04))

  // Sleek translucent backdrop pill for guaranteed readability on any photo
  ctx.fillStyle = 'rgba(9, 13, 24, 0.62)'
  const boxW = Math.min(canvasW - padX, Math.max(...lines.map((l) => ctx.measureText(l).width)) + fontSize * 1.2)
  const boxX = (canvasW - boxW) / 2
  ctx.beginPath()
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(boxX, boxY, boxW, blockH, Math.round(fontSize * 0.42))
  } else {
    ctx.rect(boxX, boxY, boxW, blockH)
  }
  ctx.fill()

  ctx.fillStyle = color || '#FFFFFF'
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.55)'
  ctx.lineWidth = Math.max(2, Math.round(fontSize * 0.08))
  lines.forEach((ln, idx) => {
    const y = boxY + Math.round(fontSize * 0.38) + lineH * idx + lineH / 2
    ctx.strokeText(ln, canvasW / 2, y)
    ctx.fillText(ln, canvasW / 2, y)
  })
  ctx.restore()
}

export async function applyPixelImageEdits(
  sourceDataUrl: string,
  opts: PixelEditOptions,
): Promise<PixelEditResult> {
  if (typeof document === 'undefined') {
    throw new Error('Canvas image editor requires a browser environment.')
  }
  const img = await loadHtmlImage(sourceDataUrl)
  const rot = opts.rotate ?? 0
  const swapAxes = rot === 90 || rot === 270
  const rawW = swapAxes ? img.naturalHeight : img.naturalWidth
  const rawH = swapAxes ? img.naturalWidth : img.naturalHeight

  // Cap max edge to 1600px for crisp quality + mobile memory safety
  const maxEdge = 1600
  const downscale = Math.min(1, maxEdge / Math.max(1, rawW, rawH))
  const rotW = Math.max(1, Math.round(rawW * downscale))
  const rotH = Math.max(1, Math.round(rawH * downscale))

  // Stage 1: Rotate, flip & apply CSS filter chain
  const stage1 = document.createElement('canvas')
  stage1.width = rotW
  stage1.height = rotH
  const ctx1 = stage1.getContext('2d')
  if (!ctx1) throw new Error('2D canvas context unavailable')

  ctx1.save()
  ctx1.filter = buildCanvasFilterString(opts)
  ctx1.translate(rotW / 2, rotH / 2)
  if (rot) ctx1.rotate((rot * Math.PI) / 180)
  ctx1.scale(opts.flipH ? -1 : 1, opts.flipV ? -1 : 1)
  const drawW = swapAxes ? rotH : rotW
  const drawH = swapAxes ? rotW : rotH
  ctx1.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH)
  ctx1.restore()

  // Stage 2: Aspect-ratio center crop + vignette + Arabic/English captions
  let sx = 0
  let sy = 0
  let sw = rotW
  let sh = rotH
  const targetRatio = opts.cropRatio ? ratioValue(opts.cropRatio) : null
  if (targetRatio) {
    const currentRatio = rotW / rotH
    if (currentRatio > targetRatio) {
      sw = Math.round(rotH * targetRatio)
      sx = Math.round((rotW - sw) / 2)
    } else {
      sh = Math.round(rotW / targetRatio)
      sy = Math.round((rotH - sh) / 2)
    }
  }

  const out = document.createElement('canvas')
  out.width = Math.max(1, sw)
  out.height = Math.max(1, sh)
  const ctx2 = out.getContext('2d')
  if (!ctx2) throw new Error('2D canvas output unavailable')

  ctx2.drawImage(stage1, sx, sy, sw, sh, 0, 0, out.width, out.height)

  if (typeof opts.vignette === 'number' && opts.vignette > 0) {
    const strength = Math.min(0.85, Math.max(0.05, (opts.vignette / 100) * 0.78))
    const cx = out.width / 2
    const cy = out.height / 2
    const grad = ctx2.createRadialGradient(cx, cy, Math.min(out.width, out.height) * 0.28, cx, cy, Math.max(out.width, out.height) * 0.72)
    grad.addColorStop(0, 'rgba(0,0,0,0)')
    grad.addColorStop(1, `rgba(0,0,0,${strength.toFixed(2)})`)
    ctx2.fillStyle = grad
    ctx2.fillRect(0, 0, out.width, out.height)
  }

  const textSize = opts.textSize ?? 36
  const textColor = opts.textColor || '#FFFFFF'
  if (opts.topText?.trim()) {
    drawCaptionBanner(ctx2, opts.topText, 'top', out.width, out.height, textColor, textSize)
  }
  if (opts.bottomText?.trim()) {
    drawCaptionBanner(ctx2, opts.bottomText, 'bottom', out.width, out.height, textColor, textSize)
  }

  return {
    imageDataUrl: out.toDataURL('image/png'),
    width: out.width,
    height: out.height,
    appliedOps: describePixelOps(opts),
  }
}

export function downloadDataUrlImage(dataUrl: string, filename = '4ulife-ai-image.png'): void {
  const a = document.createElement('a')
  a.href = dataUrl
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
}
