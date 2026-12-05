import { todayKey } from './date'

/**
 * Bilingual Arabic (Egyptian + MSA) & English NLU helpers for 4uLife AI Agent.
 *
 * Handles:
 *  - Arabic orthography & digit normalization
 *  - Natural dates ("بكرة", "بعد بكرة", "الجمعة", "tomorrow", "in 3 days")
 *  - Natural times ("الساعة 8 ونص بالليل", "7 الصبح", "الفجر", "in 2 hours", "9:30 pm")
 *  - Compound multi-action prompt splitting
 */

const ARABIC_DIGITS: Record<string, string> = {
  '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
  '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
}

export function normalizeArabicDigits(input: string): string {
  return input.replace(/[٠-٩]/g, (d) => ARABIC_DIGITS[d] ?? d)
}

export function normalizeArabic(input: string): string {
  return normalizeArabicDigits(input)
    .replace(/[\u064B-\u065F\u0670]/g, '') // strip tashkeel
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim()
}

function addDays(anchor: string, days: number): string {
  const d = new Date(`${anchor}T12:00:00`)
  d.setDate(d.getDate() + days)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function parseNaturalDate(raw: string, today = todayKey()): string | null {
  const text = normalizeArabic(raw).toLowerCase()

  const iso = /\b(20\d{2}-\d{2}-\d{2})\b/.exec(text)
  if (iso) return iso[1]

  if (/(بعد بكره|بعد غد|day after tomorrow)/.test(text)) return addDays(today, 2)
  if (/(بكره|غدا|tomorrow)/.test(text)) return addDays(today, 1)
  if (/(النهارده|اليوم|today)/.test(text)) return today

  const inDaysAr = /بعد\s+(\d{1,2})\s*(ايام|يوم)/.exec(text)
  if (inDaysAr) return addDays(today, Number(inDaysAr[1]))

  const inDaysEn = /in\s+(\d{1,2})\s*days?/.exec(text)
  if (inDaysEn) return addDays(today, Number(inDaysEn[1]))

  const weekdays: Array<[RegExp, number]> = [
    [/(الاحد|sunday)/, 0],
    [/(الاثنين|الاتنين|monday)/, 1],
    [/(الثلاثاء|التلات|tuesday)/, 2],
    [/(الاربعاء|الاربع|wednesday)/, 3],
    [/(الخميس|thursday)/, 4],
    [/(الجمعه|friday)/, 5],
    [/(السبت|saturday)/, 6],
  ]
  const currentDay = new Date(`${today}T12:00:00`).getDay()
  for (const [pattern, targetDay] of weekdays) {
    if (pattern.test(text)) {
      const diff = (targetDay - currentDay + 7) % 7 || 7
      return addDays(today, diff)
    }
  }
  return null
}

export function parseNaturalTime(raw: string, now = new Date()): string | null {
  const text = normalizeArabic(raw).toLowerCase()

  // 1. Explicit HH:mm ALWAYS takes priority (e.g. "صلاة الفجر الساعة 04:30")
  const hhmm = /\b(\d{1,2}):(\d{2})(?:\s*(am|pm|صباحا|مساء|الصبح|بالليل|بليل|ص(?=$|\s)|م(?=$|\s)))?/i.exec(text)
  if (hhmm) {
    let h = Number(hhmm[1])
    const min = Number(hhmm[2])
    const suffix = hhmm[3] ?? ''
    if (/(pm|مساء|بالليل|بليل|^م$)/.test(suffix) && h < 12) h += 12
    if (/(am|صباحا|الصبح|^ص$)/.test(suffix) && h === 12) h = 0
    if (h >= 0 && h <= 23 && min >= 0 && min <= 59) {
      return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`
    }
  }

  // 2. Spoken Arabic / English hour + fractions: "الساعة 8 ونص بالليل", "at 9 pm"
  const spoken = /(?:الساعه|ساعه|at)\s+(\d{1,2})(?:\s*(ونص|ونصف|وربع|الا ربع))?(?:\s*(am|pm|صباحا|مساء|الصبح|بالليل|بليل|الضهر|العصر|ص(?=$|\s)|م(?=$|\s)))?/i.exec(text)
  if (spoken) {
    let h = Number(spoken[1])
    let min = 0
    const frac = spoken[2] ?? ''
    const suffix = spoken[3] ?? ''
    if (frac === 'ونص' || frac === 'ونصف') min = 30
    else if (frac === 'وربع') min = 15
    else if (frac === 'الا ربع') { min = 45; h = (h + 23) % 24 }
    if (/(pm|مساء|بالليل|بليل|العصر|^م$)/.test(suffix) && h < 12) h += 12
    if (/(am|صباحا|الصبح|^ص$)/.test(suffix) && h === 12) h = 0
    if (h >= 0 && h <= 23) {
      return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`
    }
  }

  // 3. Relative: "بعد ساعتين" / "بعد 2 ساعة" / "in 2 hours"
  const relAr = /بعد\s+(ساعتين|ساعه|(\d{1,2})\s*(ساعات|ساعه))/.exec(text)
  if (relAr) {
    const hrs = relAr[1] === 'ساعتين' ? 2 : relAr[1] === 'ساعه' ? 1 : Number(relAr[2] || 1)
    const dt = new Date(now.getTime() + hrs * 3_600_000)
    return `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`
  }
  const relEn = /in\s+(\d{1,2})\s*hours?/.exec(text)
  if (relEn) {
    const dt = new Date(now.getTime() + Number(relEn[1]) * 3_600_000)
    return `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`
  }

  // 4. Prayer / period anchors as fallback when no explicit clock time was given
  if (/(الفجر|fajr)/.test(text)) return '05:00'
  if (/(الظهر|الضهر|dhuhr)/.test(text)) return '12:30'
  if (/(العصر|asr)/.test(text)) return '15:30'
  if (/(المغرب|maghrib)/.test(text)) return '18:00'
  if (/(العشاء|العشا|isha)/.test(text)) return '19:30'

  return null
}

const COMPOUND_ACTION_VERBS =
  '(?:ضيف|اضف|اعمل|اظبط|اضبط|ابدأ|ابدا|شغل|حول|غير|افتح|روح|سجل|صرفت|دفعت|حلل|خطط|اجل|امسح|اقرا|احسب|خلصت|انهيت|add|create|set|start|switch|change|open|log|spent|analyze|plan|reschedule|complete|calculate|convert)'

/**
 * Splits a multi-action user request into ordered sub-commands while keeping
 * single-intent sentences (and phrases like "BFS و DFS") intact.
 */
export function splitCompoundCommands(raw: string): string[] {
  const cleaned = normalizeArabicDigits(raw).trim()
  if (!cleaned) return []

  // First split on explicit newlines or semicolons
  const rough = cleaned
    .split(/(?:\r?\n|;|؛)+/)
    .flatMap((chunk) =>
      chunk.split(
        new RegExp(
          `\\s+(?:وكمان|وبعدين|ثم|و\\s*(?=${COMPOUND_ACTION_VERBS})|and then|then|and\\s+(?=${COMPOUND_ACTION_VERBS}))\\s*`,
          'i',
        ),
      ),
    )
    .map((part) => part.replace(/^و(?=(?:ضيف|اضف|اعمل|اظبط|اضبط|ابدأ|ابدا|شغل|حول|غير|افتح|سجل|صرفت|حلل|خطط|اجل))/i, '').trim())
    .filter((part) => part.length >= 2)

  return rough.length > 0 ? rough.slice(0, 6) : [cleaned]
}
