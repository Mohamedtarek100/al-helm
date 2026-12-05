import { loadAiConfig, hasRemoteAiKey, PROVIDER_BASE_URLS, type AiConfig, type AiPersona } from './aiConfig'
import {
  AI_TOOL_DEFS,
  buildCompactContext,
  executeAgentTool,
  type PendingToolConfirmation,
  type ToolExecutionRecord,
} from './aiTools'
import { lookupCsKnowledge } from './aiKnowledge'
import { normalizeArabic, parseNaturalDate, parseNaturalTime, splitCompoundCommands } from './aiNlu'
import { extractPuterText, extractPuterToolCalls, loadPuterSdk } from './puterEngine'
import { ensureWebLlmEngine, parseInlineToolCalls } from './webLlmEngine'
import type { ProductivityAnalytics } from './analytics'
import { todayKey } from './date'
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

/** Tracks the most recent entity touched in this session for conversational follow-ups ("خلصتها", "خليها بكرة", "شغّلها"). */
interface ConversationMemory {
  lastTaskTitle?: string
  lastCourseTitle?: string
  lastAutomationName?: string
  lastAlarmLabel?: string
}

const sessionMemory: ConversationMemory = {}

function personaInstruction(persona: AiPersona): string {
  switch (persona) {
    case 'mentor':
      return 'Persona: Senior Software Engineer & CS Mentor. Give deep, structured technical answers with Big-O complexity, edge cases, clean code intuition, and proactive study drills.'
    case 'planner':
      return 'Persona: Executive Productivity & Course Planner. Proactively break goals into concrete tasks, syllabus lessons, study blocks, and recurring automations.'
    case 'strict':
      return 'Persona: Strict Focus & Accountability Coach. Be direct, zero-excuses, highlight overdue tasks/weak streaks immediately, and push the user into immediate focus sprints.'
    default:
      return 'Persona: Full-App Interactive Copilot. Friendly, sharp, proactive, and conversational — execute any requested app action immediately and interact naturally.'
  }
}

function buildSystemPrompt(config: AiConfig): string {
  const { settings } = getState()
  const lang = settings.language === 'ar' ? 'Arabic (natural Egyptian / clean modern Arabic)' : 'English'
  const ws = settings.workspaceTheme === 'cs'
    ? 'CS & Tech Pro (sharp, masculine, concise, high-signal engineering cockpit)'
    : 'Dream & Fine Arts (warm, supportive, encouraging)'
  return [
    'You are the built-in 4uLife Full-Access AI Agent with COMPLETE control over the entire application.',
    personaInstruction(config.persona),
    `Active workspace theme: ${ws}. Preferred user language: ${lang}. Always respond in the language the user writes in.`,
    'You have direct function-calling access to ALL 43 tools across EVERY screen: tasks (create/batch/update/complete/delete/reschedule overdue), Courses Hub (create/list/lessons/delete), Automations Engine (create/list/run/toggle/delete), Coding Drills tracker, real-time analytics (analyze_productivity), automated day planning (plan_my_day), subjects, schedule sessions, exams, alarms + custom ringtones + live ringing test, device permissions check/request, focus timer + 40Hz Gamma/rain/brown/lofi ambient audio, quick notes/snippets, habits, SM-2 flashcards, monthly expenses & budget, journal, goals, future letters, CS knowledge base, calculator/base converter, workspace theme + CS accent presets + dark/light mode, navigation, notifications, and verified owner admin tools.',
    'Execution rules:',
    '1. Whenever the user asks to do ANYTHING in the app — even multi-step workflows — CALL THE TOOLS directly and chain calls until the entire request is accomplished.',
    '2. When asked about performance/analytics/trends, call `analyze_productivity` first and cite ONLY the real numbers returned — never invent stats.',
    '3. Engage warmly and interactively with any question, brainstorm, coding problem, study plan, or casual chat.',
    '4. Respect confirmation gates on sensitive/destructive actions (deletions, clearing notifications, admin broadcasts).',
    `Live app & telemetry state: ${buildCompactContext()}`,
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
    .slice(-16)
    .map((m) => ({
      role: m.role === 'user' ? 'user' : 'model',
      parts: [{ text: m.content }],
    }))
  contents.push({ role: 'user', parts: [{ text: userText }] })

  const actions: ToolExecutionRecord[] = []
  let pending: PendingToolConfirmation | null = null
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.model)}:generateContent`

  for (let step = 0; step < 12; step += 1) {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-goog-api-key': config.apiKey,
      },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: buildSystemPrompt(config) }] },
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
/* OpenAI / Groq / OpenRouter / Local Ollama / Custom Tool-Calling     */
/* ------------------------------------------------------------------ */

async function runOpenAiTurn(
  config: AiConfig,
  history: AiChatMessage[],
  userText: string,
  navigate?: (path: string) => void,
): Promise<AgentTurnResult> {
  const resolvedBase = config.provider === 'custom' || config.provider === 'ollama'
    ? (config.customBaseUrl || PROVIDER_BASE_URLS[config.provider] || 'https://api.openai.com/v1')
    : (PROVIDER_BASE_URLS[config.provider] ?? 'https://api.openai.com/v1')
  const url = `${resolvedBase.replace(/\/+$/, '')}/chat/completions`

  const tools = AI_TOOL_DEFS.map((t) => ({
    type: 'function',
    function: {
      name: t.name,
      description: t.description,
      parameters: t.parameters,
    },
  }))

  const messages: Array<Record<string, unknown>> = [
    { role: 'system', content: buildSystemPrompt(config) },
    ...history.slice(-16).map((m) => ({ role: m.role, content: m.content })),
    { role: 'user', content: userText },
  ]

  const headers: Record<string, string> = { 'content-type': 'application/json' }
  if (config.apiKey.trim()) headers.Authorization = `Bearer ${config.apiKey.trim()}`
  if (config.provider === 'openrouter') {
    headers['HTTP-Referer'] = 'https://mohamedtarek100.github.io/al-helm-app/'
    headers['X-Title'] = '4uLife AI Agent'
  }

  const actions: ToolExecutionRecord[] = []
  let pending: PendingToolConfirmation | null = null

  for (let step = 0; step < 12; step += 1) {
    const res = await fetch(url, {
      method: 'POST',
      headers,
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
/* Zero-Key Real LLM #1: Pollinations.ai (pollinations/pollinations)   */
/* ------------------------------------------------------------------ */

function buildCompactPollinationsPrompt(config: AiConfig): string {
  const { settings } = getState()
  const lang = settings.language === 'ar' ? 'Arabic (natural Egyptian / modern Arabic)' : 'English'
  const ws = settings.workspaceTheme === 'cs' ? 'CS & Tech Pro' : 'Dream & Fine Arts'
  const compactTools = AI_TOOL_DEFS
    .map((t) => `${t.name}(${Object.keys(t.parameters.properties).join(',')})`)
    .join('; ')
  const ctx = buildCompactContext().slice(0, 380)
  return [
    `You are 4uLife Full-Access AI Agent (${config.persona}). Workspace: ${ws}. Preferred language: ${lang}. Reply naturally, warmly, and intelligently in the user's language.`,
    'You control ALL 43 tools in the app. Whenever the user asks to perform ANY app action (tasks, alarms, courses, automations, focus timer, expenses, notes, habits, flashcards, theme/accent, analytics, navigation, permissions, etc.), reply naturally AND emit fenced JSON tool_call blocks:',
    '```tool_call',
    '{"name":"create_task","args":{"title":"...","priority":"urgent|high|medium|low","dueDate":"YYYY-MM-DD","dueTime":"HH:mm"}}',
    '```',
    `Today: ${todayKey()}. State: ${ctx}`,
    `Tools: ${compactTools}`,
  ].join('\n')
}

async function runPollinationsTurn(
  config: AiConfig,
  history: AiChatMessage[],
  userText: string,
  navigate?: (path: string) => void,
): Promise<AgentTurnResult> {
  const ar = /[\u0600-\u06FF]/.test(userText) || getState().settings.language === 'ar'
  const url = 'https://text.pollinations.ai/openai'
  const hasKey = config.apiKey.trim().length > 0

  // Anonymous Pollinations rejects huge 20KB tool-schema payloads with HTTP 413.
  // Use our ultra-compact ~2.4KB all-43-tools prompt + inline ```tool_call``` blocks
  // so 1 single HTTP request returns BOTH a smart natural reply AND executable actions!
  const messages: Array<Record<string, unknown>> = hasKey
    ? [
        { role: 'system', content: buildSystemPrompt(config) },
        ...history.slice(-10).map((m) => ({ role: m.role, content: m.content })),
        { role: 'user', content: userText },
      ]
    : [
        { role: 'system', content: buildCompactPollinationsPrompt(config) },
        ...history.slice(-6).map((m) => ({ role: m.role, content: m.content.slice(0, 360) })),
        { role: 'user', content: userText },
      ]

  const headers: Record<string, string> = { 'content-type': 'application/json' }
  if (hasKey) headers.Authorization = `Bearer ${config.apiKey.trim()}`

  const actions: ToolExecutionRecord[] = []
  let pending: PendingToolConfirmation | null = null
  const maxSteps = hasKey ? 8 : 1

  try {
    for (let step = 0; step < maxSteps; step += 1) {
      const requestBody: Record<string, unknown> = {
        model: config.model || 'openai-fast',
        messages,
      }
      if (hasKey) {
        requestBody.tools = AI_TOOL_DEFS.map((t) => ({
          type: 'function',
          function: {
            name: t.name,
            description: t.description,
            parameters: t.parameters,
          },
        }))
        requestBody.tool_choice = 'auto'
      }

      const res = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(requestBody),
      })
      const json = await res.json().catch(() => ({})) as {
        error?: { code?: string; message?: string }
        choices?: Array<{
          message?: {
            content?: string | null
            tool_calls?: Array<{ id: string; function: { name: string; arguments: string } }>
          }
        }>
      }

      if (!res.ok) {
        // Rate limit (402 FREE_LIMIT) or temporary outage: fall back seamlessly!
        const fallback = await runLocalCommandTurn(userText, navigate)
        const cooldownNote = res.status === 402
          ? (ar
              ? '\n\n⏱️ (ملاحظة: وضع Pollinations المجاني بدون مفتاح يسمح برسالة كل 45 ثانية — نفذنا ردك محلياً فوراً. لردود فورية متتالية بدون انتظار جرّب **Puter Free AI** أو **WebGPU LLM** من فوق!)'
              : '\n\n⏱️ (Note: Anonymous Pollinations allows 1 reply / 45s — handled locally right away. Switch to **Puter AI** or **WebGPU LLM** above for instant back-to-back replies!)')
          : ''
        return {
          reply: `${fallback.reply}${cooldownNote}`,
          actions: fallback.actions,
          pending: fallback.pending,
        }
      }

      const msg = json.choices?.[0]?.message
      const nativeCalls = msg?.tool_calls ?? []
      const rawContent = (msg?.content ?? '').trim()
      const inlineParsed = parseInlineToolCalls(rawContent)

      const unifiedCalls: Array<{ id: string; name: string; args: Record<string, unknown> }> = [
        ...nativeCalls.map((call) => {
          let parsedArgs: Record<string, unknown> = {}
          try { parsedArgs = JSON.parse(call.function.arguments || '{}') as Record<string, unknown> } catch { parsedArgs = {} }
          return { id: call.id, name: call.function.name, args: parsedArgs }
        }),
        ...inlineParsed.calls.map((call, idx) => ({
          id: `inline_${idx}`,
          name: call.name,
          args: call.args,
        })),
      ]

      if (unifiedCalls.length === 0) {
        return {
          reply: rawContent || actions.map((a) => `✓ ${a.summary}`).join('\n') || 'Done.',
          actions,
          pending,
        }
      }

      if (nativeCalls.length > 0) {
        messages.push({ role: 'assistant', content: msg?.content ?? null, tool_calls: nativeCalls })
      } else {
        messages.push({ role: 'assistant', content: rawContent })
      }

      for (const call of unifiedCalls) {
        const outcome = await executeAgentTool(call.name, call.args, { navigate })
        if (outcome.status === 'needs_confirmation') {
          pending = outcome.pending
          if (nativeCalls.length > 0) {
            messages.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify({ status: 'awaiting_user_confirmation' }) })
          }
        } else {
          actions.push(outcome.record)
          if (nativeCalls.length > 0) {
            messages.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify(outcome.record) })
          }
        }
      }

      if (pending) {
        return {
          reply: ar
            ? 'الإجراء ده حساس ومحتاج موافقتك قبل التنفيذ. اضغط تأكيد تحت.'
            : 'This action requires your confirmation below before execution.',
          actions,
          pending,
        }
      }

      // Single-round anonymous mode: return GPT's natural conversational reply + executed tool results!
      if (!hasKey || nativeCalls.length === 0) {
        const cleanText = inlineParsed.cleanText.trim()
        const lines = actions.map((a) => `${a.ok ? '✅' : '⚠️'} ${a.summary}`)
        const analyticsData = actions.find((a) => a.tool === 'analyze_productivity' && a.ok)?.data as ProductivityAnalytics | undefined
        const extraInsight = analyticsData
          ? (ar
              ? `\n\n📊 مؤشر الإنجاز: ${analyticsData.executionScore}/100 · تركيز 7 أيام: ${analyticsData.focus.last7Minutes} د\n💡 ${analyticsData.insights.slice(0, 2).map((i) => i.ar).join('\n• ')}`
              : `\n\n📊 Execution Score: ${analyticsData.executionScore}/100 · 7d Focus: ${analyticsData.focus.last7Minutes}m\n💡 ${analyticsData.insights.slice(0, 2).map((i) => i.en).join('\n• ')}`)
          : ''
        if (cleanText) {
          return {
            reply: `${cleanText}${extraInsight}`,
            actions,
            pending,
          }
        }
        const header = ar ? 'تم تنفيذ طلبك بنجاح عبر الذكاء الاصطناعي ⚡:' : 'Executed your request via AI ⚡:'
        return {
          reply: `${header}\n${lines.join('\n')}${extraInsight}`,
          actions,
          pending,
        }
      }
    }
    return { reply: actions.map((a) => `✓ ${a.summary}`).join('\n') || 'Done.', actions, pending }
  } catch {
    // Offline or network blocked: seamless fallback to local engine
    return runLocalCommandTurn(userText, navigate)
  }
}

/* ------------------------------------------------------------------ */
/* Zero-Key Real LLM #2: Puter.js Free Browser AI (HeyPuter/puter)     */
/* ------------------------------------------------------------------ */

async function runPuterTurn(
  config: AiConfig,
  history: AiChatMessage[],
  userText: string,
  navigate?: (path: string) => void,
): Promise<AgentTurnResult> {
  const ar = /[\u0600-\u06FF]/.test(userText) || getState().settings.language === 'ar'
  const puter = await loadPuterSdk()
  const tools = AI_TOOL_DEFS.map((t) => ({
    type: 'function',
    function: {
      name: t.name,
      description: t.description,
      parameters: t.parameters,
    },
  }))

  const messages: Array<Record<string, unknown>> = [
    { role: 'system', content: buildSystemPrompt(config) },
    ...history.slice(-14).map((m) => ({ role: m.role, content: m.content })),
    { role: 'user', content: userText },
  ]

  const actions: ToolExecutionRecord[] = []
  let pending: PendingToolConfirmation | null = null

  for (let step = 0; step < 8; step += 1) {
    const res = await puter.ai!.chat(messages, { model: config.model || 'gpt-4o-mini', tools })
    const calls = extractPuterToolCalls(res)
    if (calls.length === 0) {
      const text = extractPuterText(res)
      return { reply: text || actions.map((a) => `✓ ${a.summary}`).join('\n') || 'Done.', actions, pending }
    }
    messages.push({ role: 'assistant', content: extractPuterText(res) || null, tool_calls: calls })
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
        reply: ar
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
/* Zero-Key Real LLM #3: WebLLM In-Browser Offline GPU (mlc-ai/web-llm)*/
/* ------------------------------------------------------------------ */

function buildCompactWebLlmPrompt(config: AiConfig): string {
  const toolList = AI_TOOL_DEFS.map((t) => `${t.name}(${Object.keys(t.parameters.properties).join(', ')})`).join('; ')
  return [
    buildSystemPrompt(config),
    '',
    'To call any app tool, output a fenced block like:',
    '```tool_call',
    '{"name": "create_task", "args": {"title": "Study OS", "priority": "urgent"}}',
    '```',
    `Available tools: ${toolList}`,
  ].join('\n')
}

async function runWebLlmTurn(
  config: AiConfig,
  history: AiChatMessage[],
  userText: string,
  navigate?: (path: string) => void,
): Promise<AgentTurnResult> {
  const ar = /[\u0600-\u06FF]/.test(userText) || getState().settings.language === 'ar'
  const engine = await ensureWebLlmEngine(config.model || 'Qwen2.5-1.5B-Instruct-q4f16_1-MLC')
  const messages = [
    { role: 'system', content: buildCompactWebLlmPrompt(config) },
    ...history.slice(-8).map((m) => ({ role: m.role, content: m.content })),
    { role: 'user', content: userText },
  ]
  const res = await engine.chat.completions.create({ messages, temperature: 0.4, max_tokens: 700 })
  const raw = (res.choices?.[0]?.message?.content ?? '').trim()
  const { calls, cleanText } = parseInlineToolCalls(raw)
  const actions: ToolExecutionRecord[] = []
  let pending: PendingToolConfirmation | null = null

  for (const call of calls) {
    const outcome = await executeAgentTool(call.name, call.args, { navigate })
    if (outcome.status === 'needs_confirmation') {
      pending = outcome.pending
      break
    }
    actions.push(outcome.record)
  }

  const fallbackSummary = actions.length
    ? (ar ? 'تم التنفيذ عبر النموذج المحلي WebLLM ⚡:\n' : 'Executed via local WebLLM ⚡:\n') + actions.map((a) => `✓ ${a.summary}`).join('\n')
    : (ar ? 'تم.' : 'Done.')

  return {
    reply: cleanText || fallbackSummary,
    actions,
    pending,
  }
}

/* ------------------------------------------------------------------ */
/* Built-in Local Smart NLU + Knowledge + Conversational Memory Engine */
/* ------------------------------------------------------------------ */

function guessExpenseCategory(norm: string): string {
  if (/(اكل|طعام|قهوه|كوفي|مطعم|غدا|فطار|عشا|food|coffee|lunch|dinner)/.test(norm)) return 'Food'
  if (/(مواصلات|اوبر|مترو|بنزين|تاكسي|transport|uber|metro|bus|fuel)/.test(norm)) return 'Transport'
  if (/(كورس|كتاب|مذاكره|جامعه|course|book|study|udemy)/.test(norm)) return 'Study & Courses'
  if (/(نت|باقه|اشتراك|سبوتيفاي|subscription|internet|wifi|cloud)/.test(norm)) return 'Subscriptions'
  if (/(لابتوب|ماوس|كيبورد|موبايل|هارد|tech|gear|hardware)/.test(norm)) return 'Tech & Gear'
  if (/(فاتوره|كهربا|مياه|ايجار|bill|rent)/.test(norm)) return 'Bills'
  return 'Other'
}

async function runSingleLocalCommand(
  rawSegment: string,
  ar: boolean,
  run: (tool: string, args: Record<string, unknown>) => Promise<Awaited<ReturnType<typeof executeAgentTool>>>,
): Promise<string | null> {
  const text = rawSegment.trim()
  const norm = normalizeArabic(text).toLowerCase()
  const today = todayKey()

  // 0. Conversational greetings & capability discovery
  if (/^(اهلا|اهلاً|مرحبا|السلام عليكم|ازيك|عامل ايه|صباح الخير|مساء الخير|هاي|هلو|hi|hello|hey|who are you|انت مين|تقدر تعمل ايه|help|ساعدني)[!؟?.\s]*$/.test(norm)) {
    const s = getState()
    const name = s.profile.displayName && s.profile.displayName !== 'Artist' ? s.profile.displayName : (ar ? 'يا هندسة' : 'friend')
    return ar
      ? [
          `أهلاً بيك ${name}! 👋 أنا مساعد 4uLife الذكي وعندي تحكم كامل في كل أجزاء التطبيق:`,
          '• المهام والجدول والامتحانات (إضافة، تعديل، إنهاء، تخطيط اليوم تلقائياً، ترحيل المتأخر)',
          '• الكورسات (`/courses`): ضيف كورس بدروسه وتابع التقدم وعلّم الدروس المكتملة',
          '• الأتمتة (`/automations`): اعمل روتين أو مهمة متكررة يومياً/أسبوعياً وشغّلها بضغطة',
          '• المنبهات والنغمات والأذونات: اظبط منبه بتوقيت طبيعي، فعّل الأذونات، أو جرّب الرنين',
          '• التحليلات البيانية والمصاريف وبطاقات المراجعة ومسائل البرمجة + شرح مفاهيم CS!',
          '',
          'قولي عايز تبدأ بإيه دلوقتي؟ (تقدر تختار **⚡ GPT مجاني** أو **☁️ Puter AI** أو **🧠 GPU أوفلاين** من الشريط فوق بدون أي API Key!).',
        ].join('\n')
      : [
          `Hey ${name}! 👋 I'm your 4uLife Full-Access AI Copilot. I can execute anything across the app:`,
          '• Tasks, Schedule & Exams (create, complete, auto-plan your day, reschedule overdue)',
          '• Courses Hub: add courses & syllabus lessons, track progress',
          '• Automations: build daily/weekly recurring tasks & 1-click routines',
          '• Alarms, Custom Ringtones & Permissions: set natural-time alarms or check permissions',
          '• Analytics, Expenses, SM-2 Flashcards, Coding Drills & CS Q&A!',
          '',
          'What would you like me to do first? (Switch to **⚡ Free GPT**, **☁️ Puter AI**, or **🧠 GPU Offline** in the bar above — zero API key required!)',
        ].join('\n')
  }

  // 0.5 Conversational follow-ups referencing the last created entity ("خلصتها", "خليها بكرة", "شغّلها", "امسحها")
  if (sessionMemory.lastTaskTitle && /^(خلصتها|اتمتها|انهيتها|done it|complete it|finish it)$/.test(norm)) {
    const out = await run('complete_task', { query: sessionMemory.lastTaskTitle, completed: true })
    if (out.status === 'done' && out.record.ok) {
      return ar ? `عاش! علّمت «${sessionMemory.lastTaskTitle}» كمكتملة ✅` : `Completed "${sessionMemory.lastTaskTitle}" ✅`
    }
  }
  if (sessionMemory.lastTaskTitle && /^(خليها|اجلها|انقلها|move it|reschedule it)\b/.test(norm)) {
    const nextDate = parseNaturalDate(text, today)
    const nextTime = parseNaturalTime(text)
    if (nextDate || nextTime) {
      await run('update_task', {
        query: sessionMemory.lastTaskTitle,
        ...(nextDate ? { dueDate: nextDate } : {}),
        ...(nextTime ? { dueTime: nextTime } : {}),
      })
      return ar
        ? `تم تحديث موعد «${sessionMemory.lastTaskTitle}» ${nextDate ?? ''} ${nextTime ?? ''} ✅`.trim()
        : `Updated "${sessionMemory.lastTaskTitle}" to ${nextDate ?? ''} ${nextTime ?? ''} ✅`.trim()
    }
  }
  if (sessionMemory.lastAutomationName && /^(شغلها|نفذها|run it)$/.test(norm)) {
    const out = await run('run_or_toggle_automation', { query: sessionMemory.lastAutomationName, mode: 'run_now' })
    if (out.status === 'done' && out.record.ok) {
      return ar ? `تم تشغيل الأتمتة «${sessionMemory.lastAutomationName}» فوراً ⚡` : out.record.summary
    }
  }

  // 1. Productivity analytics & executive KPI report
  if (/(حلل ادائي|تحليل ادائي|تحليلاتي|مؤشراتي|تقرير ادائي|انتاجيتي|analyze my|analytics|execution score|performance report|my stats|telemetry)/.test(norm)) {
    const out = await run('analyze_productivity', {})
    if (out.status === 'done' && out.record.ok && out.record.data) {
      const a = out.record.data as ProductivityAnalytics
      const topInsights = a.insights.slice(0, 3).map((i) => `• ${ar ? i.ar : i.en}`).join('\n')
      return ar
        ? [
            `📊 تقرير أدائك الحقيقي الآن:`,
            `• مؤشر الإنجاز الكلي: ${a.executionScore}/100`,
            `• تركيز آخر 7 أيام: ${a.focus.last7Minutes} دقيقة (متوسط ${a.focus.dailyAvg7d} د/يوم · سلسلة ${a.focus.streakDays} أيام)`,
            `• إنجاز المهام: ${a.tasks.completionRate}% (${a.tasks.completed}/${a.tasks.total} — مفتوحة: ${a.tasks.open}، متأخرة: ${a.tasks.overdue})`,
            `• العادات اليوم: ${a.habits.doneToday}/${a.habits.total} | بطاقات المراجعة المستحقة: ${a.flashcards.dueToday}`,
            a.budget.totalExpense > 0 ? `• مصاريف الشهر: ${a.budget.totalExpense}${a.budget.monthlyBudget > 0 ? ` / ${a.budget.monthlyBudget} (${a.budget.budgetUsedPercent}%)` : ''}` : '',
            '',
            '💡 توصيات ذكية:',
            topInsights,
          ].filter(Boolean).join('\n')
        : [
            `📊 Live Real-Data Performance Report:`,
            `• Execution Score: ${a.executionScore}/100`,
            `• 7d Focus: ${a.focus.last7Minutes}m (avg ${a.focus.dailyAvg7d}m/day · ${a.focus.streakDays}d streak)`,
            `• Tasks: ${a.tasks.completionRate}% (${a.tasks.completed}/${a.tasks.total} — ${a.tasks.open} open, ${a.tasks.overdue} overdue)`,
            `• Habits today: ${a.habits.doneToday}/${a.habits.total} | Due flashcards: ${a.flashcards.dueToday}`,
            '',
            '💡 Smart Insights:',
            topInsights,
          ].join('\n')
    }
  }

  // 2. Courses Hub (Create / List / Toggle Lesson)
  if (/(كورس|كورسات|دوره|course|courses)/.test(norm)) {
    if (/(اعرض|شوف|ايه هي|قائمه|list|show|my courses)/.test(norm) && !/(ضيف|اضف|اعمل|add|create)/.test(norm)) {
      const out = await run('list_courses', {})
      const list = (out.status === 'done' ? (out.record.data as Array<{ title: string; platform: string; progress: string; nextLesson: string | null }>) : []) ?? []
      if (list.length === 0) {
        return ar ? 'معندكش كورسات مسجلة لسه — قولي مثلاً: «ضيف كورس CS50 على YouTube دروس: Week 1, Week 2».' : 'No courses tracked yet — try "Add course CS50 on YouTube lessons: Week 1, Week 2".'
      }
      return (ar ? '🎓 كورساتك الحالية:\n' : '🎓 Your tracked courses:\n') + list.map((c) => `• ${c.title} (${c.platform}) — ${c.progress}${c.nextLesson ? ` · Next: ${c.nextLesson}` : ''}`).join('\n')
    }
    if (/(ضيف|اضف|اعمل|سجل|add|create|new)/.test(norm)) {
      const lessonsMatch = /(?:دروس|الدروس|وحدات|lessons?)\s*[:：]\s*(.+)$/i.exec(text)
      const lessons = lessonsMatch ? lessonsMatch[1].trim() : ''
      const mainPart = lessonsMatch ? text.slice(0, lessonsMatch.index) : text
      const platform = /(youtube|يوتيوب)/i.test(mainPart) ? 'YouTube'
        : /(coursera|كورسيرا)/i.test(mainPart) ? 'Coursera'
        : /(udemy|يوديمي)/i.test(mainPart) ? 'Udemy'
        : /(جامعه|الجامعه|كليه|university)/i.test(mainPart) ? 'University'
        : 'Online'
      const title = mainPart
        .replace(/(ضيف|اضف|أضف|اعمل|سجل|كورس|دورة|دوره|جديد|علي|على|في|يوتيوب|كورسيرا|يوديمي|add|create|new|course|on|youtube|coursera|udemy)/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim() || (ar ? 'كورس جديد' : 'New Course')
      await run('create_course', { title, platform, lessons })
      sessionMemory.lastCourseTitle = title
      return ar ? `تمت إضافة كورس «${title}» (${platform}) في مركز الكورسات 🎓` : `Added course "${title}" (${platform}) to Courses Hub 🎓`
    }
    if (/(خلصت|اتمم|انهيت|complete|finish|done)/.test(norm) && /(درس|وحده|محاضره|lesson|module)/.test(norm)) {
      const m = /(?:درس|وحدة|وحده|محاضرة|محاضره|lesson|module)\s+(.+?)\s+(?:في|من|in|of)\s+(?:كورس|course)?\s*(.+)$/i.exec(text)
      if (m) {
        const out = await run('manage_course_lesson', { action: 'toggle', lessonTitle: m[1].trim(), courseQuery: m[2].trim() })
        if (out.status === 'done' && out.record.ok) return ar ? `عاش! ${out.record.summary} 🎓` : out.record.summary
      }
    }
  }

  // 3. Automations & Recurring Workflows
  if (/(اتمته|اوتوميشن|اوتيماشن|روتين|تكرار تلقائي|automation|automations|routine|workflow)/.test(norm)) {
    if (/(شغل|نفذ|run|execute)/.test(norm) && !/(اعمل|ضيف|اضف|create|add|new)/.test(norm)) {
      const q = text.replace(/(شغل|نفذ|أتمتة|اتمته|اوتوميشن|اوتيماشن|روتين|run|execute|automation|routine)/gi, ' ').trim()
      if (q) {
        const out = await run('run_or_toggle_automation', { query: q, mode: 'run_now' })
        if (out.status === 'done' && out.record.ok) return ar ? `تم تشغيل الأتمتة فوراً ⚡ (${out.record.summary})` : out.record.summary
      }
    }
    if (/(اعرض|شوف|قائمه|list|show)/.test(norm) && !/(اعمل|ضيف|اضف|create|add)/.test(norm)) {
      const out = await run('list_automations', {})
      const rules = (out.status === 'done' ? (out.record.data as Array<{ name: string; enabled: boolean; runCount: number }>) : []) ?? []
      if (rules.length === 0) return ar ? 'مفيش أتمتة مسجلة لسه — افتح صفحة الأتمتة أو قولي: «اعمل أتمتة يومية الساعة 9 مهمة حل مسألتين خوارزميات».' : 'No automations yet — try "Create daily automation at 09:00 task Solve 2 LeetCode problems".'
      return (ar ? '⚡ الأتمتة والروتينات الحالية:\n' : '⚡ Active Automations:\n') + rules.map((r) => `• ${r.name} (${r.enabled ? 'ON' : 'OFF'} · ${r.runCount} runs)`).join('\n')
    }
    if (/(اعمل|ضيف|اضف|انشئ|create|add|new)/.test(norm)) {
      const time = parseNaturalTime(text) ?? '09:00'
      const triggerKind = /(اسبوعي|اسبوعيه|weekly)/.test(norm) ? 'weekly'
        : /(عند فتح|app open)/.test(norm) ? 'on_app_open'
        : /(بعد التركيز|focus complete)/.test(norm) ? 'on_focus_complete'
        : /(يدوي|manual|بضغطه)/.test(norm) ? 'manual'
        : 'daily'
      const actionType = /(تركيز|focus)/.test(norm) ? 'start_focus'
        : /(مصروف|expense)/.test(norm) ? 'log_expense'
        : /(اشعار|تنبيه|notify)/.test(norm) ? 'notify'
        : 'create_task'
      const cleanName = text
        .replace(/(?:الساعة|الساعه)\s+\d{1,2}(?::\d{2})?/gi, ' ')
        .replace(/(اعمل|ضيف|اضف|أضف|انشئ|أتمتة|اتمته|اوتوميشن|اوتيماشن|روتين|يومية|يوميه|يومي|أسبوعية|اسبوعيه|مهمة|مهمه|create|add|new|automation|routine|daily|weekly|task|at\s+\d{1,2}(:\d{2})?|\d{1,2}:\d{2})/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim() || (ar ? 'أتمتة يومية' : 'Daily Automation')
      await run('create_automation', {
        name: cleanName,
        triggerKind,
        time,
        actionType,
        actionTitle: cleanName,
      })
      sessionMemory.lastAutomationName = cleanName
      return ar ? `تم إنشاء الأتمتة «${cleanName}» (${triggerKind === 'daily' ? `يومياً ${time}` : triggerKind}) ⚡` : `Created automation "${cleanName}" (${triggerKind}) ⚡`
    }
  }

  // 4. Coding Drills / LeetCode Tracker
  if (/(مساله|مسأله|ليت كود|leetcode|codeforces|coding problem)/.test(norm) && /(ضيف|اضف|سجل|add|log|create)/.test(norm)) {
    const difficulty = /(صعب|صعبه|hard)/.test(norm) ? 'hard' : /(سهل|سهله|easy)/.test(norm) ? 'easy' : 'medium'
    const patternMatch = /(?:نمط|pattern)\s+([a-zA-Z0-9\s\u0600-\u06FF]+?)(?:\s+(?:صعوبة|صعوبه|difficulty|easy|medium|hard)|$)/i.exec(text)
    const pattern = patternMatch ? patternMatch[1].trim() : 'Algorithms'
    const title = text
      .replace(/(ضيف|اضف|أضف|سجل|مسألة|مسالة|مساله|برمجة|برمجه|ليت كود|صعوبة|صعوبه|سهل|سهلة|متوسط|صعب|صعبة|نمط|add|log|create|coding|problem|leetcode|difficulty|easy|medium|hard|pattern)/gi, ' ')
      .replace(pattern, ' ')
      .replace(/\s+/g, ' ')
      .trim() || 'Algorithm Problem'
    await run('add_coding_problem', { title, difficulty, pattern, solved: /(حللت|حليت|solved)/.test(norm) })
    return ar ? `تم تسجيل مسألة «${title}» (${difficulty} · ${pattern}) في متتبع البرمجة 💻` : `Logged "${title}" (${difficulty} · ${pattern}) in Coding Drills 💻`
  }

  // 5. Permissions & Live Ringing Alarm Test
  if (/(اذونات|اذن|صلاحيات|permissions?)/.test(norm) && /(فعل|اطلب|فحص|شيك|grant|request|check|enable)/.test(norm)) {
    const request = /(فعل|اطلب|grant|request|enable)/.test(norm)
    const out = await run('check_or_request_permissions', { request })
    return out.status === 'done'
      ? (ar ? `حالة أذونات التطبيق: ${out.record.summary} 🔔` : out.record.summary)
      : null
  }
  if (/(جرب|اختبر|test)/.test(norm) && /(رنين|منبه|نغمه|alarm|ringtone)/.test(norm)) {
    await run('test_alarm_ring', { label: ar ? 'تجربة منبه 4uLife' : '4uLife Alarm Test' })
    return ar ? 'تم تشغيل شاشة رنين المنبه التجريبية الآن 🔔' : 'Live ringing alarm screen triggered 🔔'
  }

  // 6. Auto-plan my day
  if (/(خطط يومي|رتب يومي|رتب جدولي|نظم يومي|plan my day|auto schedule|schedule my tasks)/.test(norm)) {
    const out = await run('plan_my_day', { maxBlocks: 3 })
    if (out.status === 'done' && out.record.ok) {
      const blocks = ((out.record.data as { blocks?: string[] } | undefined)?.blocks) ?? []
      if (blocks.length === 0) {
        return ar ? 'معندكش مهام مفتوحة حالياً عشان أوزعها على جدول النهاردة — ضيف مهامك الأول!' : 'No open tasks to schedule today — add some tasks first!'
      }
      return ar
        ? `📅 رتبتلك يومك تلقائياً بـ ${blocks.length} جلسات:\n${blocks.map((b) => `• ${b}`).join('\n')}`
        : `📅 Auto-planned ${blocks.length} focus blocks for today:\n${blocks.map((b) => `• ${b}`).join('\n')}`
    }
  }

  // 7. Reschedule overdue tasks
  if (/(اجل|رحل|انقل|reschedule|move)/.test(norm) && /(متاخر|متاخره|القديمه|overdue)/.test(norm)) {
    const targetDate = parseNaturalDate(text, today) ?? today
    const out = await run('reschedule_overdue_tasks', { targetDate })
    if (out.status === 'done') {
      const count = ((out.record.data as { count?: number } | undefined)?.count) ?? 0
      return ar
        ? (count > 0 ? `تم ترحيل ${count} مهام متأخرة إلى ${targetDate} ✅` : 'مفيش مهام متأخرة عندك حالياً ✨')
        : out.record.summary
    }
  }

  // 8. Budget & Expenses
  if (/(ميزانيه|الميزانيه|budget)/.test(norm) && /\d+/.test(norm)) {
    const m = /(\d+(?:\.\d+)?)/.exec(norm)
    if (m) {
      await run('set_budget', { amount: Number(m[1]) })
      return ar ? `تم تحديد الميزانية الشهرية بمبلغ ${m[1]} ✅` : `Monthly budget set to ${m[1]} ✅`
    }
  }
  if (/(صرفت|دفعت|مصروف|اشتريت|دخل|استلمت|كسبت|spent|paid|expense|income|earned)/.test(norm) && /\d+/.test(norm)) {
    const amt = /(\d+(?:\.\d+)?)/.exec(norm)
    if (amt) {
      const kind = /(دخل|استلمت|كسبت|مرتب|income|earned|salary)/.test(norm) ? 'income' : 'expense'
      const category = guessExpenseCategory(norm)
      const note = text.replace(/(صرفت|دفعت|مصروف|اشتريت|دخل|استلمت|كسبت|جنيه|ج|ريال|دولار|spent|paid|expense|income|earned|egp|\$|\d+(?:\.\d+)?)/gi, ' ').replace(/\s+/g, ' ').trim()
      const date = parseNaturalDate(text, today) ?? today
      await run('add_expense', { kind, amount: Number(amt[1]), category, note, date })
      return ar
        ? `تم تسجيل ${kind === 'income' ? 'دخل' : 'مصروف'} ${amt[1]} (${category}${note ? ` — ${note}` : ''}) 💰`
        : `Logged ${kind} ${amt[1]} in ${category}${note ? ` (${note})` : ''} 💰`
    }
  }

  // 9. Flashcards
  if (/(بطاقه|بطاقة|فلاش كارد|flashcard)/.test(norm) && /(ضيف|اضف|اعمل|add|create|new)/.test(norm)) {
    const cleaned = text.replace(/^.*?(?:بطاقة|بطاقه|فلاش كارد|flashcard)\s*(?:مراجعة|مراجعه)?\s*[:：-]?\s*/i, '').trim()
    const parts = cleaned.split(/\s*(?:\||::|->|=>|الإجابة:|الاجابه:|answer:)\s*/i)
    if (parts.length >= 2 && parts[0] && parts[1]) {
      await run('create_flashcard', { deck: 'CS Study', front: parts[0].trim(), back: parts[1].trim() })
      return ar ? `تمت إضافة بطاقة المراجعة بنظام SM-2 🧠` : `Added SM-2 spaced-repetition flashcard 🧠`
    }
  }

  // 10. Theme / Workspace / CS Accent / Language switching
  if (/(ثيم|theme|شباب|حاسبات|حسابات|بنات|الحلم|دارك|ليلي|فاتح|dark|light|عربي|انجليزي|english|arabic|لون|accent|emerald|اخضر|cyan|سيان|violet|بنفسجي|amber|عنبر|ازرق|cobalt)/.test(norm)
      && /(حول|غير|شغل|فعل|لون|ثيم|switch|change|set|mode|theme|accent)/.test(norm)) {
    const patch: Record<string, unknown> = {}
    if (/(حاسبات|حسابات|شباب|تقني|شغلي|برمجه|cs|tech|pro)/.test(norm)) patch.workspaceTheme = 'cs'
    if (/(بنات|الحلم|فنون|كلاسيك|dream|classic|art)/.test(norm)) patch.workspaceTheme = 'dream'
    if (/(داكن|دارك|ليلي|dark)/.test(norm)) patch.theme = 'dark'
    if (/(فاتح|نهاري|light)/.test(norm)) patch.theme = 'light'
    if (/(عربي|العربيه|arabic)/.test(norm)) patch.language = 'ar'
    if (/(انجليزي|english)/.test(norm)) patch.language = 'en'
    if (/(اخضر|ماتريكس|emerald|green)/.test(norm)) { patch.workspaceTheme = 'cs'; patch.csAccent = 'emerald' }
    else if (/(سيان|سماوي|cyan)/.test(norm)) { patch.workspaceTheme = 'cs'; patch.csAccent = 'cyan' }
    else if (/(بنفسجي|violet|purple)/.test(norm)) { patch.workspaceTheme = 'cs'; patch.csAccent = 'violet' }
    else if (/(عنبر|برتقالي|ذهبي|amber|orange)/.test(norm)) { patch.workspaceTheme = 'cs'; patch.csAccent = 'amber' }
    else if (/(ازرق|كوبالت|cobalt|blue)/.test(norm) && /(لون|accent|ثيم)/.test(norm)) { patch.workspaceTheme = 'cs'; patch.csAccent = 'blue' }

    if (Object.keys(patch).length > 0) {
      await run('update_appearance', patch)
      return ar ? 'تم تحديث مظهر وإعدادات التطبيق فوراً ⚡' : 'Appearance settings updated immediately ⚡'
    }
  }

  // 11. Alarms
  if (/(منبه|تنبيه|فكرني|alarm|remind)/.test(norm)) {
    const time = parseNaturalTime(text)
    if (time) {
      const date = parseNaturalDate(text, today)
      const label = text
        .replace(/(اظبط|اضبط|ضيف|اضف|اعمل|شغل|منبه|تنبيه|فكرني|الساعة|الساعه|بكرة|بكره|غدا|غداً|بعد بكرة|بعد بكره|ونص|ونصف|وربع|الا ربع|بالليل|بليل|الصبح|صباحا|صباحاً|مساء|مساءً|set|add|create|alarm|remind|me|at|for|tomorrow|today|\d{1,2}:\d{2}|\b\d{1,2}\b\s*(ص|م|am|pm)?)/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim() || (ar ? 'منبه جديد' : 'New alarm')
      await run('create_alarm', { label, time, ...(date && date !== today ? { date } : {}), tone: 'alarm' })
      sessionMemory.lastAlarmLabel = label
      return ar
        ? `تم ضبط المنبه «${label}» الساعة ${time}${date && date !== today ? ` (${date})` : ''} ✅`
        : `Alarm "${label}" set for ${time}${date && date !== today ? ` on ${date}` : ''} ✅`
    }
  }

  // 12. Focus Timer + Ambient Sound (including 40Hz Gamma)
  if (/(تركيز|مؤقت|بومودورو|focus|pomodoro|timer)/.test(norm) && !/(اشرح|يعني ايه|ايه هو|explain|what is)/.test(norm)) {
    if (/(وقف|ايقاف|pause|stop)/.test(norm)) {
      await run('control_focus_timer', { action: 'pause' })
      return ar ? 'تم إيقاف مؤقت التركيز مؤقتاً.' : 'Focus timer paused.'
    }
    if (/(صفر|اعاده|reset)/.test(norm)) {
      await run('control_focus_timer', { action: 'reset' })
      return ar ? 'تمت إعادة ضبط المؤقت.' : 'Focus timer reset.'
    }
    const minMatch = /(\d{1,3})\s*(دقيقه|دقايق|دقائق|min|m\b)/.exec(norm)
    const minutes = minMatch ? Number(minMatch[1]) : undefined
    const ambient = /(جاما|40hz|gamma)/.test(norm) ? 'gamma40'
      : /(مطر|rain)/.test(norm) ? 'rain'
      : /(بني|ضوضاء|brown)/.test(norm) ? 'brown'
      : /(لوفي|دافئ|lofi)/.test(norm) ? 'lofi'
      : undefined
    await run('control_focus_timer', { action: 'start', kind: 'focus', minutes, ...(ambient ? { ambient } : {}) })
    await run('navigate_to', { route: '/focus' })
    return ar
      ? `بدأنا جلسة تركيز${minutes ? ` لمدة ${minutes} دقيقة` : ''}${ambient === 'gamma40' ? ' مع تردد 40Hz Gamma' : ''} 🎯`
      : `Started focus session${minutes ? ` for ${minutes} min` : ''}${ambient === 'gamma40' ? ' with 40Hz Gamma' : ''} 🎯`
  }

  // 13. Create task
  if (/(مهمه|تاسك|task|todo)/.test(norm) && /(ضيف|اضف|اعمل|تعمل|سجل|حط|عايز|جديده|جديد|add|create|new)/.test(norm)) {
    const dueTime = parseNaturalTime(text) ?? ''
    const dueDate = parseNaturalDate(text, today) ?? today
    const priority = /(عاجل|عاجله|مستعجل|مستعجله|ضروري|urgent)/.test(norm) ? 'urgent' : /(مهم|عالي|عاليه|high)/.test(norm) ? 'high' : 'medium'
    const title = text
      .replace(/(ازيك|يا صاحبي|عايزك|ضيف|اضف|أضف|اعمل|تعمل|تعملي|اعملي|سجل|حط|لي|مهمة|مهمه|تاسك|جديدة|جديده|جديد|عاجلة|عاجله|عاجل|مستعجلة|مستعجله|مستعجل|بكرة|بكره|غدا|غداً|بعد بكرة|بعد بكره|النهاردة|النهارده|اليوم|ونص|ونصف|وربع|بالليل|بليل|الصبح|صباحا|مساء|الفجر|الضهر|الظهر|العصر|المغرب|العشاء|add|create|new|task|todo|urgent|high|tomorrow|today|at\s+\d{1,2}(:\d{2})?\s*(am|pm)?|الساعة\s+\d{1,2}(:\d{2})?|الساعه\s+\d{1,2}(:\d{2})?)/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim() || (ar ? 'مهمة جديدة' : 'New task')
    await run('create_task', { title, dueDate, dueTime, priority })
    sessionMemory.lastTaskTitle = title
    return ar
      ? `تمت إضافة المهمة «${title}» (${dueDate}${dueTime ? ` · ${dueTime}` : ''}) ✅`
      : `Task "${title}" added (${dueDate}${dueTime ? ` · ${dueTime}` : ''}) ✅`
  }

  // 14. Complete task
  if (/(خلصت|اتمم|انهيت|complete|finish|done)/.test(norm) && /(مهمه|تاسك|task)/.test(norm)) {
    const query = text.replace(/(خلصت|اتمم|أتمم|انهيت|أنهيت|مهمة|مهمه|تاسك|complete|finish|done|task)/gi, ' ').trim()
    if (query) {
      const outcome = await run('complete_task', { query, completed: true })
      if (outcome.status === 'done' && outcome.record.ok) {
        return ar ? `عاش! تم إتمام المهمة ✅` : `Done! ${outcome.record.summary}`
      }
    }
  }

  // 15. Quick note / habit
  if (/(ملاحظه|نوت|كود|note|snippet)/.test(norm) && /(ضيف|احفظ|سجل|save|add|create)/.test(norm)) {
    const body = text.replace(/(ضيف|احفظ|سجل|ملاحظة|ملاحظه|نوت|كود|save|add|create|note|snippet)/gi, ' ').trim()
    await run('create_quick_note', { title: body.slice(0, 40) || 'Note', body })
    return ar ? 'تم حفظ الملاحظة السريعة في مركز الأدوات 📝' : 'Quick note saved in Tools Hub 📝'
  }

  if (/(عاده|habit)/.test(norm) && /(ضيف|اضف|اعمل|add|create|new)/.test(norm)) {
    const title = text.replace(/(ضيف|اضف|أضف|اعمل|عادة|عاده|جديدة|جديده|add|create|new|habit)/gi, ' ').trim()
    if (title) {
      await run('manage_habit', { action: 'create', title })
      return ar ? `تمت إضافة العادة «${title}» 🔥` : `Habit "${title}" added 🔥`
    }
  }

  // 16. Calculator / Base converter
  if (/(احسب|حاسبه|حول|calc|compute|convert|hex|bin|binary|oct)/.test(norm)) {
    const baseNum = /\b(0x[0-9a-f]+|0b[01]+|\d+)\b/i.exec(text)
    if (/(hex|bin|binary|oct|باينري|ثنائي|سادس عشر|هيكس)/.test(norm) && baseNum) {
      const token = baseNum[1]
      const fromBase = token.toLowerCase().startsWith('0x') ? 16 : token.toLowerCase().startsWith('0b') ? 2 : 10
      const out = await run('calculate_or_convert', { number: token, fromBase })
      if (out.status === 'done' && out.record.ok) return out.record.summary
    }
    const exprMatch = text.replace(/(احسب|حاسبة|حاسبه|calc|compute|calculate|=)/gi, '').trim()
    if (/[0-9]/.test(exprMatch)) {
      const out = await run('calculate_or_convert', { expression: exprMatch })
      if (out.status === 'done' && out.record.ok) return out.record.summary
    }
  }

  // 17. Notifications read/clear
  if (/(اشعارات|notifications)/.test(norm) && /(اقرا|مقروء|read|امسح|مسح|clear)/.test(norm)) {
    const isClear = /(امسح|مسح|clear|حذف)/.test(norm)
    await run('manage_notifications', { action: isClear ? 'clear_all' : 'mark_all_read' })
    return isClear
      ? (ar ? 'تأكيد مسح كل الإشعارات مطلوب تحت.' : 'Please confirm clearing all notifications below.')
      : (ar ? 'تم تعليم كل الإشعارات كمقروءة ✅' : 'Marked all notifications as read ✅')
  }

  // 18. Navigation
  const routeMap: Array<[RegExp, string, string]> = [
    [/(كورس|كورسات|courses)/, '/courses', ar ? 'مركز الكورسات' : 'Courses Hub'],
    [/(اتمته|اوتوميشن|اوتيماشن|روتين|automations)/, '/automations', ar ? 'الأتمتة والروتينات' : 'Automations'],
    [/(ادوات|tools|حاسبه|gpa|فلاش|بطاقات|ميزانيه|cheatsheet|markdown|cron)/, '/tools', ar ? 'مركز الأدوات' : 'Tools Hub'],
    [/(مرسم|سبوره|رسم|studio|canvas|whiteboard)/, '/studio', ar ? 'المرسم / السبورة' : 'Studio'],
    [/(ادمن|تحكم|admin)/, '/admin', ar ? 'لوحة الأدمن' : 'Admin Console'],
    [/(اعدادات|settings|نغمات|اذونات)/, '/settings', ar ? 'الإعدادات' : 'Settings'],
    [/(اشعارات|notifications)/, '/notifications', ar ? 'الإشعارات' : 'Notifications'],
    [/(جدول|schedule)/, '/schedule', ar ? 'الجدول' : 'Schedule'],
    [/(تقويم|calendar)/, '/calendar', ar ? 'التقويم' : 'Calendar'],
    [/(امتحان|امتحانات|exams)/, '/exams', ar ? 'الامتحانات' : 'Exams'],
    [/(مهام|tasks)/, '/tasks', ar ? 'المهام' : 'Tasks'],
    [/(تقدم|انجاز|تحليلات|مؤشرات|progress|analytics)/, '/progress', ar ? 'التحليلات والتقدم' : 'Analytics & Progress'],
    [/(رئيسيه|home)/, '/', ar ? 'الرئيسية' : 'Home'],
  ]
  if (/(افتح|روح|انتقل|وديني|open|go to|show|navigate)/.test(norm)) {
    for (const [pattern, route, label] of routeMap) {
      if (pattern.test(norm)) {
        await run('navigate_to', { route })
        return ar ? `فتحتلك ${label} 🚀` : `Opened ${label} 🚀`
      }
    }
  }

  // 19. Built-in CS / Software Engineering / Study Knowledge Base Q&A
  const kb = lookupCsKnowledge(text, ar ? 'ar' : 'en')
  if (kb) {
    await run('lookup_cs_knowledge', { query: text })
    return `📘 ${ar ? kb.titleAr : kb.titleEn}\n\n${ar ? kb.bodyAr : kb.bodyEn}`
  }

  return null
}

async function runLocalCommandTurn(
  userText: string,
  navigate?: (path: string) => void,
): Promise<AgentTurnResult> {
  const text = userText.trim()
  const ar = /[\u0600-\u06FF]/.test(text) || getState().settings.language === 'ar'
  const actions: ToolExecutionRecord[] = []
  let pending: PendingToolConfirmation | null = null

  const run = async (tool: string, args: Record<string, unknown>) => {
    const res = await executeAgentTool(tool, args, { navigate })
    if (res.status === 'needs_confirmation') pending = res.pending
    else actions.push(res.record)
    return res
  }

  const segments = splitCompoundCommands(text)
  const replies: string[] = []
  for (const seg of segments) {
    const reply = await runSingleLocalCommand(seg, ar, run)
    if (reply) replies.push(reply)
    if (pending) break
  }

  if (replies.length > 0) {
    return { reply: replies.join('\n\n'), actions, pending }
  }

  const summaryOutcome = await run('get_app_summary', {})
  const data = summaryOutcome.status === 'done' ? (summaryOutcome.record.data as {
    openTasks?: Array<{ title: string; dueDate: string }>
    alarms?: Array<{ label: string; time: string; enabled: boolean }>
    unreadNotifications?: number
  } | undefined) : undefined
  const openCount = data?.openTasks?.length ?? 0
  const activeAlarms = (data?.alarms ?? []).filter((a) => a.enabled).length
  const unread = data?.unreadNotifications ?? 0
  const coursesCount = (getState().settings.courses ?? []).length
  const autoCount = (getState().settings.automations ?? []).length

  if (ar) {
    return {
      reply: [
        `ملخص وضعك الآن: ${openCount} مهام مفتوحة · ${coursesCount} كورسات · ${autoCount} أتمتة · ${activeAlarms} منبهات نشطة · ${unread} إشعارات غير مقروءة.`,
        '',
        'جرب تقولي أوامر مباشرة زي:',
        '• «ضيف كورس CS50 على YouTube دروس: Week 1, Week 2, Week 3»',
        '• «اعمل أتمتة يومية الساعة 9 مهمة حل مسألتين خوارزميات»',
        '• «حلل أدائي وإنتاجيتي» أو «خطط يومي تلقائياً»',
        '• «جرّب رنين المنبه» أو «فعّل الأذونات»',
        '• «اشرحلي الفرق بين BFS و DFS» أو «ابدأ تركيز 45 دقيقة جاما»',
        '',
        'وللمحادثات الحرة والبرمجة المفتوحة بدون أي API Key: اختر **⚡ GPT مجاني (Pollinations)** أو **☁️ Puter Free AI** أو **🧠 WebGPU LLM (أوفلاين)** من الشريط فوق!',
      ].join('\n'),
      actions,
      pending,
    }
  }

  return {
    reply: [
      `Live status: ${openCount} open tasks · ${coursesCount} courses · ${autoCount} automations · ${activeAlarms} active alarms · ${unread} unread notices.`,
      '',
      'Try direct actions right now:',
      '• "Add course CS50 on YouTube lessons: Week 1, Week 2, Week 3"',
      '• "Create daily automation at 09:00 task Solve 2 LeetCode problems"',
      '• "Analyze my productivity" or "Plan my day automatically"',
      '• "Test alarm ring" or "Check permissions"',
      '• "Explain BFS vs DFS" or "Start focus 45 min gamma"',
      '',
      'For unlimited open-ended chat & coding with ZERO API key: pick **⚡ Free GPT (Pollinations)**, **☁️ Puter AI**, or **🧠 WebGPU Offline** in the bar above!',
    ].join('\n'),
    actions,
    pending,
  }
}

export async function runAiAgentTurn(
  history: AiChatMessage[],
  userText: string,
  navigate?: (path: string) => void,
): Promise<AgentTurnResult> {
  const config = loadAiConfig()
  if (!hasRemoteAiKey(config)) {
    return runLocalCommandTurn(userText, navigate)
  }
  if (config.provider === 'pollinations') {
    return runPollinationsTurn(config, history, userText, navigate)
  }
  if (config.provider === 'puter') {
    return runPuterTurn(config, history, userText, navigate)
  }
  if (config.provider === 'webllm') {
    return runWebLlmTurn(config, history, userText, navigate)
  }
  if (config.provider === 'gemini') {
    return runGeminiTurn(config, history, userText, navigate)
  }
  return runOpenAiTurn(config, history, userText, navigate)
}

export async function confirmPendingAiAction(
  pending: PendingToolConfirmation,
  navigate?: (path: string) => void,
): Promise<ToolExecutionRecord> {
  const outcome = await executeAgentTool(pending.tool, pending.args, { navigate, confirmed: true })
  if (outcome.status === 'done') return outcome.record
  return { tool: pending.tool, ok: false, summary: 'Confirmation failed.' }
}
