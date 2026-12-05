/**
 * Pure Developer & Engineering Utilities for the Tools Hub (/tools).
 * Zero network calls; everything runs locally and deterministically.
 */

export function formatJson(raw: string, indent = 2): { ok: true; output: string } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(raw)
    return { ok: true, output: JSON.stringify(parsed, null, indent) }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'Invalid JSON' }
  }
}

export function minifyJson(raw: string): { ok: true; output: string } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(raw)
    return { ok: true, output: JSON.stringify(parsed) }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'Invalid JSON' }
  }
}

export function base64Encode(text: string): { ok: true; output: string } | { ok: false; error: string } {
  try {
    const bytes = new TextEncoder().encode(text)
    let bin = ''
    for (const b of bytes) bin += String.fromCharCode(b)
    return { ok: true, output: btoa(bin) }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'Encode failed' }
  }
}

export function base64Decode(b64: string): { ok: true; output: string } | { ok: false; error: string } {
  try {
    const normalized = b64.trim().replace(/-/g, '+').replace(/_/g, '/')
    const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4))
    const bin = atob(normalized + pad)
    const bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i)
    return { ok: true, output: new TextDecoder().decode(bytes) }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'Invalid Base64' }
  }
}

export function urlEncode(text: string): string {
  return encodeURIComponent(text)
}

export function urlDecode(text: string): { ok: true; output: string } | { ok: false; error: string } {
  try {
    return { ok: true, output: decodeURIComponent(text) }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'Invalid URL encoding' }
  }
}

export interface DecodedJwt {
  header: Record<string, unknown>
  payload: Record<string, unknown>
  expiresAt: string | null
  issuedAt: string | null
  expired: boolean | null
}

export function decodeJwtPayload(token: string): { ok: true; data: DecodedJwt } | { ok: false; error: string } {
  const parts = token.trim().split('.')
  if (parts.length < 2) return { ok: false, error: 'JWT must have at least header.payload segments.' }
  const h = base64Decode(parts[0])
  const p = base64Decode(parts[1])
  if (!h.ok || !p.ok) return { ok: false, error: 'Could not base64url-decode JWT segments.' }
  try {
    const header = JSON.parse(h.output) as Record<string, unknown>
    const payload = JSON.parse(p.output) as Record<string, unknown>
    const exp = typeof payload.exp === 'number' ? payload.exp * 1000 : null
    const iat = typeof payload.iat === 'number' ? payload.iat * 1000 : null
    return {
      ok: true,
      data: {
        header,
        payload,
        expiresAt: exp ? new Date(exp).toISOString() : null,
        issuedAt: iat ? new Date(iat).toISOString() : null,
        expired: exp ? Date.now() > exp : null,
      },
    }
  } catch {
    return { ok: false, error: 'JWT segments are not valid JSON.' }
  }
}

export interface RegexMatchRow {
  match: string
  index: number
  groups: string[]
}

export function testRegex(
  pattern: string,
  flags: string,
  sample: string,
): { ok: true; matches: RegexMatchRow[] } | { ok: false; error: string } {
  if (!pattern) return { ok: true, matches: [] }
  try {
    const safeFlags = flags.replace(/[^gimsuy]/g, '')
    const re = new RegExp(pattern, safeFlags)
    const matches: RegexMatchRow[] = []
    if (safeFlags.includes('g')) {
      let m: RegExpExecArray | null
      let guard = 0
      while ((m = re.exec(sample)) !== null && guard < 100) {
        guard += 1
        matches.push({ match: m[0], index: m.index, groups: m.slice(1) })
        if (m[0] === '') re.lastIndex += 1
      }
    } else {
      const m = re.exec(sample)
      if (m) matches.push({ match: m[0], index: m.index, groups: m.slice(1) })
    }
    return { ok: true, matches }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'Invalid regex' }
  }
}

export function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16)
    const v = c === 'x' ? r : (r & 0x3) | 0x8
    return v.toString(16)
  })
}

export function generateSecurePassword(length = 16, includeSymbols = true): string {
  const len = Math.max(8, Math.min(64, Math.round(length)))
  const base = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'
  const symbols = '!@#$%^&*_-+=?'
  const charset = includeSymbols ? base + symbols : base
  const bytes = new Uint32Array(len)
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes)
  } else {
    for (let i = 0; i < len; i += 1) bytes[i] = Math.floor(Math.random() * 0xffffffff)
  }
  let out = ''
  for (let i = 0; i < len; i += 1) {
    out += charset[bytes[i] % charset.length]
  }
  return out
}

export type BitwiseOp = 'AND' | 'OR' | 'XOR' | 'SHL' | 'SHR' | 'NOT'

export function bitwiseCalc(
  aRaw: string,
  bRaw: string,
  op: BitwiseOp,
): { ok: true; dec: number; hex: string; bin: string } | { ok: false; error: string } {
  const a = Number.parseInt(aRaw.trim(), 0)
  const b = op === 'NOT' ? 0 : Number.parseInt(bRaw.trim(), 0)
  if (Number.isNaN(a) || Number.isNaN(b)) return { ok: false, error: 'Enter valid integers (e.g. 42, 0xFF, 0b1010).' }
  let res = 0
  switch (op) {
    case 'AND': res = a & b; break
    case 'OR': res = a | b; break
    case 'XOR': res = a ^ b; break
    case 'SHL': res = a << (b & 31); break
    case 'SHR': res = a >>> (b & 31); break
    case 'NOT': res = ~a; break
  }
  const unsigned = res >>> 0
  return {
    ok: true,
    dec: res,
    hex: `0x${unsigned.toString(16).toUpperCase()}`,
    bin: unsigned.toString(2).padStart(8, '0'),
  }
}

export function inspectAscii(text: string): Array<{ char: string; dec: number; hex: string; bin: string }> {
  return [...text].slice(0, 16).map((ch) => {
    const code = ch.codePointAt(0) ?? 0
    return {
      char: ch === ' ' ? 'SPC' : ch,
      dec: code,
      hex: `0x${code.toString(16).toUpperCase().padStart(2, '0')}`,
      bin: code.toString(2).padStart(8, '0'),
    }
  })
}

export function calculateTargetGpa(input: {
  currentGpa: number
  completedCredits: number
  targetGpa: number
  upcomingCredits: number
}): { ok: true; requiredGpa: number; achievable: boolean } | { ok: false; error: string } {
  const { currentGpa, completedCredits, targetGpa, upcomingCredits } = input
  if (upcomingCredits <= 0 || completedCredits < 0 || targetGpa < 0 || targetGpa > 4) {
    return { ok: false, error: 'Enter valid credits and target GPA (0.0 – 4.0).' }
  }
  const totalCredits = completedCredits + upcomingCredits
  const requiredPoints = targetGpa * totalCredits - currentGpa * completedCredits
  const requiredGpa = Number((requiredPoints / upcomingCredits).toFixed(2))
  return { ok: true, requiredGpa, achievable: requiredGpa <= 4.0 && requiredGpa >= 0 }
}

/* ------------------------------------------------------------------ */
/* v1.8 Additional Pro Tool Utilities: Color/WCAG, Data Units & Cron   */
/* ------------------------------------------------------------------ */

export function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const clean = hex.trim().replace(/^#/, '')
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null
  return {
    r: Number.parseInt(clean.slice(0, 2), 16),
    g: Number.parseInt(clean.slice(2, 4), 16),
    b: Number.parseInt(clean.slice(4, 6), 16),
  }
}

export function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const rn = r / 255, gn = g / 255, bn = b / 255
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn)
  const l = (max + min) / 2
  let h = 0
  let s = 0
  if (max !== min) {
    const d = max - min
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
    if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0)
    else if (max === gn) h = (bn - rn) / d + 2
    else h = (rn - gn) / d + 4
    h /= 6
  }
  return { h: Math.round(h * 360), s: Math.round(s * 100), l: Math.round(l * 100) }
}

function relativeLuminance(r: number, g: number, b: number): number {
  const lin = [r, g, b].map((c) => {
    const v = c / 255
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)
  })
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]
}

export function contrastRatio(fgHex: string, bgHex: string): { ratio: number; aa: boolean; aaa: boolean } | null {
  const a = hexToRgb(fgHex)
  const b = hexToRgb(bgHex)
  if (!a || !b) return null
  const l1 = relativeLuminance(a.r, a.g, a.b)
  const l2 = relativeLuminance(b.r, b.g, b.b)
  const ratio = Number(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)).toFixed(2))
  return { ratio, aa: ratio >= 4.5, aaa: ratio >= 7.0 }
}

export type DataUnit = 'bit' | 'B' | 'KB' | 'MB' | 'GB' | 'TB' | 'KiB' | 'MiB' | 'GiB'

const UNIT_BYTES: Record<DataUnit, number> = {
  bit: 1 / 8,
  B: 1,
  KB: 1_000,
  MB: 1_000_000,
  GB: 1_000_000_000,
  TB: 1_000_000_000_000,
  KiB: 1024,
  MiB: 1024 ** 2,
  GiB: 1024 ** 3,
}

export function convertDataSize(value: number, from: DataUnit): Record<DataUnit, string> {
  const bytes = Number.isFinite(value) && value >= 0 ? value * UNIT_BYTES[from] : 0
  const out = {} as Record<DataUnit, string>
  for (const unit of Object.keys(UNIT_BYTES) as DataUnit[]) {
    const v = bytes / UNIT_BYTES[unit]
    out[unit] = v === 0 ? '0' : v >= 1000 ? v.toExponential(3) : Number(v.toPrecision(6)).toString()
  }
  return out
}

export function explainCronExpression(expr: string, en: boolean): { ok: boolean; text: string } {
  const parts = expr.trim().split(/\s+/)
  if (parts.length !== 5) {
    return {
      ok: false,
      text: en ? 'Cron must have 5 fields: min hour day month weekday (e.g. 30 8 * * 1-5).' : 'تعبير Cron لازم يحتوي 5 خانات: دقيقة ساعة يوم شهر يوم-أسبوع (مثلاً 30 8 * * 1-5).',
    }
  }
  const [min, hr, dom, mon, dow] = parts
  const timeStr = min !== '*' && hr !== '*' ? `${hr.padStart(2, '0')}:${min.padStart(2, '0')}` : null
  if (min.startsWith('*/') && hr === '*' && dom === '*' && mon === '*' && dow === '*') {
    const n = min.slice(2)
    return { ok: true, text: en ? `Every ${n} minutes` : `كل ${n} دقيقة` }
  }
  if (hr.startsWith('*/') && dom === '*' && mon === '*' && dow === '*') {
    const n = hr.slice(2)
    return { ok: true, text: en ? `Every ${n} hours (at minute ${min})` : `كل ${n} ساعات (عند الدقيقة ${min})` }
  }
  if (timeStr && dom === '*' && mon === '*' && dow === '*') {
    return { ok: true, text: en ? `Every day at ${timeStr}` : `كل يوم الساعة ${timeStr}` }
  }
  if (timeStr && dom === '*' && mon === '*' && dow !== '*') {
    return { ok: true, text: en ? `Every week on day(s) [${dow}] at ${timeStr}` : `أسبوعياً في الأيام [${dow}] الساعة ${timeStr}` }
  }
  return {
    ok: true,
    text: en
      ? `Runs at min=${min}, hour=${hr}, day=${dom}, month=${mon}, weekday=${dow}`
      : `يعمل عند دقيقة=${min}، ساعة=${hr}، يوم=${dom}، شهر=${mon}، يوم أسبوع=${dow}`,
  }
}
