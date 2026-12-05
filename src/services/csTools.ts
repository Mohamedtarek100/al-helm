/**
 * Pure utilities for the Tools Hub:
 *  - Safe mathematical expression evaluator (no eval / Function)
 *  - Programmer base converter (BIN / OCT / DEC / HEX via BigInt)
 *  - GPA calculator (4.0 scale)
 *  - Habit streak calculator
 */

type Token =
  | { type: 'num'; value: number }
  | { type: 'id'; value: string }
  | { type: 'op'; value: string }
  | { type: 'lparen' }
  | { type: 'rparen' }

function tokenize(input: string): Token[] | null {
  const tokens: Token[] = []
  let i = 0
  const s = input.trim()
  while (i < s.length) {
    const ch = s[i]
    if (/\s/.test(ch)) { i += 1; continue }
    if (ch === '(') { tokens.push({ type: 'lparen' }); i += 1; continue }
    if (ch === ')') { tokens.push({ type: 'rparen' }); i += 1; continue }
    if ('+-*/%^'.includes(ch)) { tokens.push({ type: 'op', value: ch }); i += 1; continue }
    if (ch === '×') { tokens.push({ type: 'op', value: '*' }); i += 1; continue }
    if (ch === '÷') { tokens.push({ type: 'op', value: '/' }); i += 1; continue }
    if (ch === '0' && (s[i + 1] === 'x' || s[i + 1] === 'X')) {
      let j = i + 2
      while (j < s.length && /[0-9a-fA-F]/.test(s[j])) j += 1
      if (j === i + 2) return null
      tokens.push({ type: 'num', value: parseInt(s.slice(i + 2, j), 16) })
      i = j
      continue
    }
    if (ch === '0' && (s[i + 1] === 'b' || s[i + 1] === 'B')) {
      let j = i + 2
      while (j < s.length && /[01]/.test(s[j])) j += 1
      if (j === i + 2) return null
      tokens.push({ type: 'num', value: parseInt(s.slice(i + 2, j), 2) })
      i = j
      continue
    }
    if (/[0-9.]/.test(ch)) {
      let j = i
      let dots = 0
      while (j < s.length && /[0-9.]/.test(s[j])) {
        if (s[j] === '.') dots += 1
        j += 1
      }
      if (dots > 1) return null
      const num = Number(s.slice(i, j))
      if (!Number.isFinite(num)) return null
      tokens.push({ type: 'num', value: num })
      i = j
      continue
    }
    if (/[a-zA-Z]/.test(ch)) {
      let j = i
      while (j < s.length && /[a-zA-Z0-9]/.test(s[j])) j += 1
      tokens.push({ type: 'id', value: s.slice(i, j).toLowerCase() })
      i = j
      continue
    }
    return null
  }
  return tokens
}

export function evaluateExpression(input: string): { ok: true; value: number; formatted: string } | { ok: false; error: string } {
  if (!input.trim()) return { ok: false, error: 'Empty expression' }
  const tokens = tokenize(input)
  if (!tokens || tokens.length === 0) return { ok: false, error: 'Invalid syntax' }

  let pos = 0
  const peek = () => tokens[pos]
  const next = () => tokens[pos++]

  const parseExpr = (): number => {
    let left = parseTerm()
    while (peek()?.type === 'op' && (peek() as { value: string }).value.match(/^[+-]$/)) {
      const op = (next() as { value: string }).value
      const right = parseTerm()
      left = op === '+' ? left + right : left - right
    }
    return left
  }

  const parseTerm = (): number => {
    let left = parsePower()
    while (peek()?.type === 'op' && ['*', '/', '%'].includes((peek() as { value: string }).value)) {
      const op = (next() as { value: string }).value
      const right = parsePower()
      if (op === '*') left *= right
      else if (op === '/') {
        if (right === 0) throw new Error('Division by zero')
        left /= right
      } else {
        if (right === 0) throw new Error('Division by zero')
        left %= right
      }
    }
    return left
  }

  const parsePower = (): number => {
    const base = parseUnary()
    if (peek()?.type === 'op' && (peek() as { value: string }).value === '^') {
      next()
      const exp = parsePower()
      return Math.pow(base, exp)
    }
    return base
  }

  const parseUnary = (): number => {
    if (peek()?.type === 'op' && (peek() as { value: string }).value === '-') {
      next()
      return -parseUnary()
    }
    if (peek()?.type === 'op' && (peek() as { value: string }).value === '+') {
      next()
      return parseUnary()
    }
    return parsePrimary()
  }

  const parsePrimary = (): number => {
    const tok = peek()
    if (!tok) throw new Error('Unexpected end of expression')
    if (tok.type === 'num') { next(); return tok.value }
    if (tok.type === 'lparen') {
      next()
      const val = parseExpr()
      if (peek()?.type !== 'rparen') throw new Error('Missing closing parenthesis')
      next()
      return val
    }
    if (tok.type === 'id') {
      next()
      if (tok.value === 'pi') return Math.PI
      if (tok.value === 'e') return Math.E
      if (peek()?.type !== 'lparen') throw new Error(`Unknown identifier: ${tok.value}`)
      next()
      const arg = parseExpr()
      if (peek()?.type !== 'rparen') throw new Error('Missing closing parenthesis')
      next()
      switch (tok.value) {
        case 'sqrt': return Math.sqrt(arg)
        case 'abs': return Math.abs(arg)
        case 'sin': return Math.sin(arg)
        case 'cos': return Math.cos(arg)
        case 'tan': return Math.tan(arg)
        case 'log': return Math.log10(arg)
        case 'ln': return Math.log(arg)
        case 'floor': return Math.floor(arg)
        case 'ceil': return Math.ceil(arg)
        case 'round': return Math.round(arg)
        default: throw new Error(`Unknown function: ${tok.value}`)
      }
    }
    throw new Error('Unexpected token')
  }

  try {
    const value = parseExpr()
    if (pos !== tokens.length) return { ok: false, error: 'Unexpected trailing tokens' }
    if (!Number.isFinite(value)) return { ok: false, error: 'Result is not finite' }
    const rounded = Number(value.toPrecision(12))
    return { ok: true, value: rounded, formatted: String(rounded) }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'Invalid expression' }
  }
}

export type NumberBase = 2 | 8 | 10 | 16

export function convertNumberBase(
  raw: string,
  fromBase: NumberBase,
): { ok: true; dec: string; hex: string; bin: string; oct: string; bits: number } | { ok: false; error: string } {
  const cleaned = raw.trim().replace(/[\s_]/g, '')
  if (!cleaned) return { ok: false, error: 'Enter a number' }
  const negative = cleaned.startsWith('-')
  const body = (negative ? cleaned.slice(1) : cleaned).replace(/^0[xXbBoO]/, '')
  if (!body) return { ok: false, error: 'Invalid digits' }

  const pattern: Record<NumberBase, RegExp> = {
    2: /^[01]+$/,
    8: /^[0-7]+$/,
    10: /^[0-9]+$/,
    16: /^[0-9a-fA-F]+$/,
  }
  if (!pattern[fromBase].test(body)) {
    return { ok: false, error: `Invalid base-${fromBase} digits` }
  }

  try {
    const prefix = fromBase === 16 ? '0x' : fromBase === 2 ? '0b' : fromBase === 8 ? '0o' : ''
    const magnitude = BigInt(`${prefix}${body}`)
    const value = negative ? -magnitude : magnitude
    const sign = value < 0n ? '-' : ''
    const abs = value < 0n ? -value : value
    const bin = abs.toString(2)
    return {
      ok: true,
      dec: value.toString(10),
      hex: `${sign}0x${abs.toString(16).toUpperCase()}`,
      bin: `${sign}${bin}`,
      oct: `${sign}0o${abs.toString(8)}`,
      bits: bin.length,
    }
  } catch {
    return { ok: false, error: 'Conversion failed' }
  }
}

export const GRADE_POINTS: Record<string, number> = {
  'A+': 4.0,
  A: 4.0,
  'A-': 3.7,
  'B+': 3.3,
  B: 3.0,
  'B-': 2.7,
  'C+': 2.3,
  C: 2.0,
  'C-': 1.7,
  'D+': 1.3,
  D: 1.0,
  F: 0.0,
}

export function calculateGpa(rows: Array<{ credits: number; grade: string }>): { gpa: number; totalCredits: number } {
  let weighted = 0
  let totalCredits = 0
  for (const row of rows) {
    const credits = Number(row.credits)
    const points = GRADE_POINTS[row.grade]
    if (!Number.isFinite(credits) || credits <= 0 || points === undefined) continue
    weighted += credits * points
    totalCredits += credits
  }
  return {
    gpa: totalCredits > 0 ? Number((weighted / totalCredits).toFixed(3)) : 0,
    totalCredits,
  }
}

export function computeHabitStreak(completedDates: string[], today: string): number {
  const set = new Set(completedDates)
  let streak = 0
  const cursor = new Date(`${today}T12:00:00`)
  if (Number.isNaN(cursor.getTime())) return 0
  // If not yet done today, count streak ending yesterday so user sees live progress.
  if (!set.has(today)) {
    cursor.setDate(cursor.getDate() - 1)
  }
  for (let i = 0; i < 3650; i += 1) {
    const key = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}-${String(cursor.getDate()).padStart(2, '0')}`
    if (!set.has(key)) break
    streak += 1
    cursor.setDate(cursor.getDate() - 1)
  }
  return streak
}
