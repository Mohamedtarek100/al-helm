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
