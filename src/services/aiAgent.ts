import { loadAiConfig, hasRemoteAiKey, type AiConfig } from './aiConfig'
import {
  AI_TOOL_DEFS,
  buildCompactContext,
  executeAgentTool,
  type PendingToolConfirmation,
  type ToolExecutionRecord,
} from './aiTools'
import { getState } from './store'

export interface AiChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  actions?: ToolExecutionRecord[]
  pending?: PendingToolConfirmation | null
  at: string
}

export interface AgentTurnResult {
  reply: string
  actions: ToolExecutionRecord[]
  pending: PendingToolConfirmation | null
}

function buildSystemPrompt(): string {
  const { settings } = getState()
  const lang = settings.language === 'ar' ? 'Arabic (Egyptian / clean modern Arabic)' : 'English'
  const ws = settings.workspaceTheme === 'cs' ? 'CS & Tech Pro (masculine, concise, technical)' : 'Dream & Fine Arts (warm, encouraging)'
  return [
    'You are the built-in 4uLife AI Agent with FULL action access across the entire application.',
    `Active workspace theme: ${ws}. Preferred user language: ${lang}. Reply in the same language the user writes in.`,
    'You can read state and execute real actions immediately via function calling: tasks, subjects, schedule sessions, exams, alarms, focus timer, quick notes, habits, journal, goals, calculator/base converter, theme/language settings, navigation, notifications, and owner admin tools (when authorized).',
    'Whenever the user asks you to do something in the app, CALL THE APPROPRIATE TOOL(S) directly rather than giving manual instructions.',
    'Keep responses concise, structured, and accurate to the tool results.',
    `Current live app state: ${buildCompactContext()}`,
  ].join('\n')
}

/* ------------------------------------------------------------------ */
/* Google Gemini REST API with native Function Calling                 */
/* ------------------------------------------------------------------ */

interface GeminiPart {
  text?: string
  functionCall?: { name: string; args?: Record<string, unknown> }
  functionResponse?: { name: string; response: Record<string, unknown> }
}

interface GeminiContent {
  role: 'user' | 'model'
  parts: GeminiPart[]
}

function geminiDeclarations() {
  return AI_TOOL_DEFS.map((t) => ({
    name: t.name,
    description: t.description,
    parameters: {
      type: 'OBJECT',
      properties: Object.fromEntries(
        Object.entries(t.parameters.properties).map(([key, prop]) => [
          key,
          {
            type: prop.type.toUpperCase(),
            description: prop.description,
            ...(prop.enum ? { enum: prop.enum } : {}),
          },
        ]),
      ),
      ...(t.parameters.required?.length ? { required: t.parameters.required } : {}),
    },
  }))
}

async function runGeminiTurn(
  config: AiConfig,
  history: AiChatMessage[],
  userText: string,
  navigate?: (path: string) => void,
): Promise<AgentTurnResult> {
  const contents: GeminiContent[] = history
    .slice(-12)
    .map((m) => ({
      role: m.role === 'user' ? 'user' : 'model',
      parts: [{ text: m.content }],
    }))
  contents.push({ role: 'user', parts: [{ text: userText }] })

  const actions: ToolExecutionRecord[] = []
  let pending: PendingToolConfirmation | null = null
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.model)}:generateContent`

  for (let step = 0; step < 6; step += 1) {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-goog-api-key': config.apiKey,
      },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: buildSystemPrompt() }] },
        contents,
        tools: [{ function_declarations: geminiDeclarations() }],
      }),
    })
    const json = await res.json().catch(() => ({})) as {
      error?: { message?: string }
      candidates?: Array<{ content?: { parts?: GeminiPart[] } }>
    }
    if (!res.ok) {
      throw new Error(json.error?.message || `Gemini API error (${res.status})`)
    }
    const parts = json.candidates?.[0]?.content?.parts ?? []
    const calls = parts.filter((p): p is { functionCall: { name: string; args?: Record<string, unknown> } } => Boolean(p.functionCall))
    if (calls.length === 0) {
      const text = parts.map((p) => p.text ?? '').join('\n').trim()
      return { reply: text || (actions.length ? actions.map((a) => `✓ ${a.summary}`).join('\n') : 'Done.'), actions, pending }
    }

    contents.push({ role: 'model', parts })
    const responseParts: GeminiPart[] = []
    for (const call of calls) {
      const outcome = await executeAgentTool(call.functionCall.name, call.functionCall.args ?? {}, { navigate })
      if (outcome.status === 'needs_confirmation') {
        pending = outcome.pending
        responseParts.push({
          functionResponse: {
            name: call.functionCall.name,
            response: { status: 'awaiting_user_confirmation', message: 'User confirmation requested in UI.' },
          },
        })
      } else {
        actions.push(outcome.record)
        responseParts.push({
          functionResponse: {
            name: call.functionCall.name,
            response: { ok: outcome.record.ok, summary: outcome.record.summary, data: outcome.record.data ?? null },
          },
        })
      }
    }
    contents.push({ role: 'user', parts: responseParts })
    if (pending) {
      return {
        reply: getState().settings.language === 'ar'
          ? 'الإجراء ده حساس ومحتاج موافقتك قبل التنفيذ. اضغط تأكيد تحت لتنفيذه.'
          : 'This action is sensitive and needs your confirmation below before I run it.',
        actions,
        pending,
      }
    }
  }

  return { reply: actions.map((a) => `✓ ${a.summary}`).join('\n') || 'Done.', actions, pending }
}

/* ------------------------------------------------------------------ */
/* OpenAI / OpenAI-Compatible REST API with native Tool Calling        */
/* ------------------------------------------------------------------ */

async function runOpenAiTurn(
  config: AiConfig,
  history: AiChatMessage[],
  userText: string,
  navigate?: (path: string) => void,
): Promise<AgentTurnResult> {
  const base = (config.provider === 'custom' ? config.customBaseUrl : 'https://api.openai.com/v1').replace(/\/+$/, '')
  const url = `${base}/chat/completions`
  const tools = AI_TOOL_DEFS.map((t) => ({
    type: 'function',
    function: {
      name: t.name,
      description: t.description,
      parameters: t.parameters,
    },
  }))

  const messages: Array<Record<string, unknown>> = [
    { role: 'system', content: buildSystemPrompt() },
    ...history.slice(-12).map((m) => ({ role: m.role, content: m.content })),
    { role: 'user', content: userText },
  ]

  const actions: ToolExecutionRecord[] = []
  let pending: PendingToolConfirmation | null = null

  for (let step = 0; step < 6; step += 1) {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({ model: config.model, messages, tools, tool_choice: 'auto' }),
    })
    const json = await res.json().catch(() => ({})) as {
      error?: { message?: string }
      choices?: Array<{
        message?: {
          content?: string | null
          tool_calls?: Array<{ id: string; function: { name: string; arguments: string } }>
        }
      }>
    }
    if (!res.ok) {
      throw new Error(json.error?.message || `AI API error (${res.status})`)
    }
    const msg = json.choices?.[0]?.message
    const calls = msg?.tool_calls ?? []
    if (calls.length === 0) {
      return { reply: (msg?.content ?? '').trim() || actions.map((a) => `✓ ${a.summary}`).join('\n') || 'Done.', actions, pending }
    }

    messages.push({ role: 'assistant', content: msg?.content ?? null, tool_calls: calls })
    for (const call of calls) {
      let parsedArgs: Record<string, unknown> = {}
      try { parsedArgs = JSON.parse(call.function.arguments || '{}') as Record<string, unknown> } catch { parsedArgs = {} }
      const outcome = await executeAgentTool(call.function.name, parsedArgs, { navigate })
      if (outcome.status === 'needs_confirmation') {
        pending = outcome.pending
        messages.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify({ status: 'awaiting_user_confirmation' }) })
      } else {
        actions.push(outcome.record)
        messages.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify(outcome.record) })
      }
    }
    if (pending) {
      return {
        reply: getState().settings.language === 'ar'
          ? 'الإجراء ده حساس ومحتاج موافقتك قبل التنفيذ. اضغط تأكيد تحت.'
          : 'This action requires your confirmation below before execution.',
        actions,
        pending,
      }
    }
  }

  return { reply: actions.map((a) => `✓ ${a.summary}`).join('\n') || 'Done.', actions, pending }
}

/* ------------------------------------------------------------------ */
/* Built-in Local Smart Command Engine (Offline / No-Key Fallback)     */
/* ------------------------------------------------------------------ */

function extractTime(text: string): string | null {
  const m = /\b(\d{1,2}):(\d{2})\b/.exec(text)
  if (m) {
    const h = Number(m[1]), min = Number(m[2])
    if (h >= 0 && h <= 23 && min >= 0 && min <= 59) return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`
  }
  const hrOnly = /(?:الساعة|الساعه|at)\s+(\d{1,2})(?:\s*(ص|صباحا|am|م|مساء|pm))?/i.exec(text)
  if (hrOnly) {
    let h = Number(hrOnly[1])
    const suffix = (hrOnly[2] ?? '').toLowerCase()
    if ((suffix === 'م' || suffix === 'مساء' || suffix === 'pm') && h < 12) h += 12
    if ((suffix === 'ص' || suffix === 'صباحا' || suffix === 'am') && h === 12) h = 0
    if (h >= 0 && h <= 23) return `${String(h).padStart(2, '0')}:00`
  }
  return null
}

async function runLocalCommandTurn(
  userText: string,
  navigate?: (path: string) => void,
): Promise<AgentTurnResult> {
  const text = userText.trim()
  const lower = text.toLowerCase()
  const ar = /[\u0600-\u06FF]/.test(text) || getState().settings.language === 'ar'
  const actions: ToolExecutionRecord[] = []
  let pending: PendingToolConfirmation | null = null

  const run = async (tool: string, args: Record<string, unknown>) => {
    const res = await executeAgentTool(tool, args, { navigate })
    if (res.status === 'needs_confirmation') pending = res.pending
    else actions.push(res.record)
    return res
  }

  // 1. Theme / Workspace / Language switching
  if (/(ثيم|theme|شباب|حاسبات|حسابات|بنات|الحلم|دارك|ليلي|فاتح|dark|light|عربي|انجليزي|english|arabic)/i.test(text) && /(حول|غير|غيّر|شغل|فعّل|switch|change|set|mode|theme|ثيم)/i.test(text)) {
    const patch: Record<string, unknown> = {}
    if (/(حاسبات|حسابات|شباب|تقني|شغلي|برمجة|cs|tech|pro)/i.test(text)) patch.workspaceTheme = 'cs'
    if (/(بنات|الحلم|فنون|كلاسيك|dream|classic|art)/i.test(text)) patch.workspaceTheme = 'dream'
    if (/(داكن|دارك|ليلي|dark)/i.test(text)) patch.theme = 'dark'
    if (/(فاتح|نهاري|light)/i.test(text)) patch.theme = 'light'
    if (/(عربي|العربية|arabic)/i.test(text)) patch.language = 'ar'
    if (/(انجليزي|إنجليزي|english)/i.test(text)) patch.language = 'en'
    if (Object.keys(patch).length > 0) {
      await run('update_appearance', patch)
      return {
        reply: ar ? 'تم تحديث مظهر وإعدادات التطبيق فوراً ⚡' : 'Appearance settings updated immediately ⚡',
        actions,
        pending,
      }
    }
  }

  // 2. Alarms
  if (/(منبه|تنبيه|فكرني|alarm|remind)/i.test(text)) {
    const time = extractTime(text)
    if (time) {
      const label = text
        .replace(/(اظبط|اضبط|ضيف|اعمل|شغل|منبه|تنبيه|فكرني|الساعة|الساعه|set|add|create|alarm|remind|me|at|for|\d{1,2}:\d{2}|\b\d{1,2}\b\s*(ص|م|am|pm|صباحا|مساء)?)/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim() || (ar ? 'منبه جديد' : 'New alarm')
      await run('create_alarm', { label, time, tone: 'alarm' })
      return {
        reply: ar ? `تم ضبط المنبه «${label}» الساعة ${time} ✅` : `Alarm "${label}" set for ${time} ✅`,
        actions,
        pending,
      }
    }
  }

  // 3. Focus Timer
  if (/(تركيز|مؤقت|بومودورو|focus|pomodoro|timer)/i.test(text)) {
    if (/(وقف|ايقاف|إيقاف|pause|stop)/i.test(text)) {
      await run('control_focus_timer', { action: 'pause' })
      return { reply: ar ? 'تم إيقاف مؤقت التركيز مؤقتاً.' : 'Focus timer paused.', actions, pending }
    }
    if (/(صفر|اعادة|إعادة|reset)/i.test(text)) {
      await run('control_focus_timer', { action: 'reset' })
      return { reply: ar ? 'تمت إعادة ضبط المؤقت.' : 'Focus timer reset.', actions, pending }
    }
    const minMatch = /(\d{1,3})\s*(دقيقة|دقايق|دقائق|min|m\b)/i.exec(text)
    const minutes = minMatch ? Number(minMatch[1]) : undefined
    await run('control_focus_timer', { action: 'start', kind: 'focus', minutes })
    await run('navigate_to', { route: '/focus' })
    return {
      reply: ar ? `بدأنا جلسة تركيز${minutes ? ` لمدة ${minutes} دقيقة` : ''} 🎯` : `Started focus session${minutes ? ` for ${minutes} min` : ''} 🎯`,
      actions,
      pending,
    }
  }

  // 4. Create task
  if (/(مهمة|تاسك|task|todo)/i.test(text) && /(ضيف|اضف|أضف|اعمل|جديدة|جديد|add|create|new)/i.test(text)) {
    const time = extractTime(text) ?? ''
    const priority = /(عاجل|ضروري|urgent)/i.test(text) ? 'urgent' : /(مهم|عالي|high)/i.test(text) ? 'high' : 'medium'
    const title = text
      .replace(/(ضيف|اضف|أضف|اعمل|لي|مهمة|تاسك|جديدة|جديد|عاجلة|عاجل|مهمة|add|create|new|task|todo|urgent|high|at\s+\d{1,2}(:\d{2})?|الساعة\s+\d{1,2}(:\d{2})?)/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim() || (ar ? 'مهمة جديدة' : 'New task')
    await run('create_task', { title, dueTime: time, priority })
    return {
      reply: ar ? `تمت إضافة المهمة «${title}» ✅` : `Task "${title}" added ✅`,
      actions,
      pending,
    }
  }

  // 5. Complete task
  if (/(خلصت|اتمم|أتمم|انهيت|أنهيت|complete|finish|done)/i.test(text) && /(مهمة|تاسك|task)/i.test(text)) {
    const query = text.replace(/(خلصت|اتمم|أتمم|انهيت|أنهيت|مهمة|تاسك|complete|finish|done|task)/gi, ' ').trim()
    if (query) {
      const outcome = await run('complete_task', { query, completed: true })
      if (outcome.status === 'done' && outcome.record.ok) {
        return { reply: ar ? `عاش! تم إتمام المهمة ✅` : `Done! ${outcome.record.summary}`, actions, pending }
      }
    }
  }

  // 6. Quick note / habit
  if (/(ملاحظة|نوت|كود|note|snippet)/i.test(text) && /(ضيف|احفظ|سجل|save|add|create)/i.test(text)) {
    const body = text.replace(/(ضيف|احفظ|سجل|ملاحظة|نوت|كود|save|add|create|note|snippet)/gi, ' ').trim()
    await run('create_quick_note', { title: body.slice(0, 40) || 'Note', body })
    return { reply: ar ? 'تم حفظ الملاحظة السريعة في مركز الأدوات 📝' : 'Quick note saved in Tools Hub 📝', actions, pending }
  }

  if (/(عادة|habit)/i.test(text) && /(ضيف|اضف|أضف|اعمل|add|create|new)/i.test(text)) {
    const title = text.replace(/(ضيف|اضف|أضف|اعمل|عادة|جديدة|add|create|new|habit)/gi, ' ').trim()
    if (title) {
      await run('manage_habit', { action: 'create', title })
      return { reply: ar ? `تمت إضافة العادة «${title}» 🔥` : `Habit "${title}" added 🔥`, actions, pending }
    }
  }

  // 7. Calculator / Base converter
  if (/(احسب|حاسبة|حول|calc|compute|convert|hex|bin|binary|oct)/i.test(text)) {
    const baseNum = /\b(0x[0-9a-f]+|0b[01]+|\d+)\b/i.exec(text)
    if (/(hex|bin|binary|oct|باينري|ثنائي|سادس عشر|هيكس)/i.test(text) && baseNum) {
      const token = baseNum[1]
      const fromBase = token.toLowerCase().startsWith('0x') ? 16 : token.toLowerCase().startsWith('0b') ? 2 : 10
      const out = await run('calculate_or_convert', { number: token, fromBase })
      if (out.status === 'done' && out.record.ok) {
        return { reply: out.record.summary, actions, pending }
      }
    }
    const exprMatch = text.replace(/(احسب|حاسبة|calc|compute|calculate|=)/gi, '').trim()
    const out = await run('calculate_or_convert', { expression: exprMatch })
    if (out.status === 'done' && out.record.ok) {
      return { reply: `${out.record.summary}`, actions, pending }
    }
  }

  // 8. Notifications read/clear
  if (/(إشعارات|اشعارات|notifications)/i.test(text) && /(اقرأ|مقروء|read|امسح|مسح|clear)/i.test(text)) {
    const isClear = /(امسح|مسح|clear|حذف)/i.test(text)
    await run('manage_notifications', { action: isClear ? 'clear_all' : 'mark_all_read' })
    return {
      reply: pending
        ? (ar ? 'تأكيد مسح كل الإشعارات مطلوب تحت.' : 'Please confirm clearing all notifications below.')
        : (ar ? 'تم تعليم كل الإشعارات كمقروءة ✅' : 'Marked all notifications as read ✅'),
      actions,
      pending,
    }
  }

  // 9. Navigation
  const routeMap: Array<[RegExp, string, string]> = [
    [/(أدوات|ادوات|tools|حاسبة|gpa)/i, '/tools', ar ? 'مركز الأدوات' : 'Tools Hub'],
    [/(مرسم|سبورة|رسم|studio|canvas|whiteboard)/i, '/studio', ar ? 'المرسم / السبورة' : 'Studio'],
    [/(أدمن|ادمن|تحكم|admin)/i, '/admin', ar ? 'لوحة الأدمن' : 'Admin Console'],
    [/(إعدادات|اعدادات|settings)/i, '/settings', ar ? 'الإعدادات' : 'Settings'],
    [/(إشعارات|اشعارات|notifications)/i, '/notifications', ar ? 'الإشعارات' : 'Notifications'],
    [/(جدول|schedule)/i, '/schedule', ar ? 'الجدول' : 'Schedule'],
    [/(تقويم|calendar)/i, '/calendar', ar ? 'التقويم' : 'Calendar'],
    [/(امتحان|امتحانات|exams)/i, '/exams', ar ? 'الامتحانات' : 'Exams'],
    [/(مهام|tasks)/i, '/tasks', ar ? 'المهام' : 'Tasks'],
    [/(تقدم|إنجاز|انجاز|progress)/i, '/progress', ar ? 'التقدم' : 'Progress'],
    [/(رئيسية|home)/i, '/', ar ? 'الرئيسية' : 'Home'],
  ]
  if (/(افتح|روح|انتقل|وديني|open|go to|show|navigate)/i.test(lower)) {
    for (const [pattern, route, label] of routeMap) {
      if (pattern.test(text)) {
        await run('navigate_to', { route })
        return { reply: ar ? `فتحتلك ${label} 🚀` : `Opened ${label} 🚀`, actions, pending }
      }
    }
  }

  // 10. Default: Live summary + helpful command guide
  const summaryOutcome = await run('get_app_summary', {})
  const data = summaryOutcome.status === 'done' ? (summaryOutcome.record.data as {
    openTasks?: Array<{ title: string; dueDate: string }>
    alarms?: Array<{ label: string; time: string; enabled: boolean }>
    unreadNotifications?: number
  } | undefined) : undefined
  const openCount = data?.openTasks?.length ?? 0
  const activeAlarms = (data?.alarms ?? []).filter((a) => a.enabled).length
  const unread = data?.unreadNotifications ?? 0

  if (ar) {
    return {
      reply: [
        `ملخص وضعك الحالي: عندك ${openCount} مهام مفتوحة، ${activeAlarms} منبهات شغالة، و ${unread} إشعارات غير مقروءة.`,
        '',
        'تقدر تقولي أوامر مباشرة زي:',
        '• «حول لثيم حاسبات والوضع الليلي»',
        '• «ضيف مهمة مذاكرة خوارزميات الساعة 8»',
        '• «اظبط منبه مراجعة الساعة 7:30»',
        '• «ابدأ تركيز 25 دقيقة»',
        '• «احسب 2^10 + 256» أو «حول 255 لباينري»',
        '• أو اربط مفتاح Gemini / OpenAI الخاص بيك من أيقونة ⚙ فوق لمحادثة ذكاء اصطناعي كاملة بكل الأدوات!',
      ].join('\n'),
      actions,
      pending,
    }
  }

  return {
    reply: [
      `Current status: ${openCount} open tasks, ${activeAlarms} active alarms, and ${unread} unread notifications.`,
      '',
      'Try direct commands right now:',
      '• "Switch to CS theme and dark mode"',
      '• "Add urgent task finish algorithms project at 20:00"',
      '• "Set alarm Morning sprint at 07:30"',
      '• "Start focus timer 25 min"',
      '• "Convert 255 to hex & binary"',
      '• Or connect your personal Gemini / OpenAI key via ⚙ above for full conversational AI with tool calling!',
    ].join('\n'),
    actions,
    pending,
  }
}

/* ------------------------------------------------------------------ */
/* Public Entry Points                                                 */
/* ------------------------------------------------------------------ */

export async function runAiAgentTurn(
  history: AiChatMessage[],
  userText: string,
  navigate?: (path: string) => void,
): Promise<AgentTurnResult> {
  const config = loadAiConfig()
  if (hasRemoteAiKey(config)) {
    if (config.provider === 'gemini') {
      return runGeminiTurn(config, history, userText, navigate)
    }
    return runOpenAiTurn(config, history, userText, navigate)
  }
  return runLocalCommandTurn(userText, navigate)
}

export async function confirmPendingAiAction(
  pending: PendingToolConfirmation,
  navigate?: (path: string) => void,
): Promise<ToolExecutionRecord> {
  const outcome = await executeAgentTool(pending.tool, pending.args, { navigate, confirmed: true })
  if (outcome.status === 'done') return outcome.record
  return { tool: pending.tool, ok: false, summary: 'Confirmation failed.' }
}
