import { loadAiConfig, hasRemoteAiKey, PROVIDER_BASE_URLS, type AiConfig, type AiPersona } from './aiConfig'
import {
  AI_TOOL_DEFS,
  buildCompactContext,
  executeAgentTool,
  type PendingToolConfirmation,
  type ToolExecutionRecord,
  type ToolSourceItem,
} from './aiTools'
import { emitAgentProgress } from './aiProgress'
import { lookupCsKnowledge } from './aiKnowledge'
import { normalizeArabic, parseNaturalDate, parseNaturalTime, splitCompoundCommands } from './aiNlu'
import { formatAttachmentsForPrompt, type AiAttachment } from './aiAttachments'
import { buildTrainedMemoryContext, matchTrainedSkill, searchAiBrain } from './aiMemory'
import { PuterAuthRequiredError, runPuterTextChat, runPuterVisionPrompt } from './puterEngine'
import { ensureWebLlmEngine, parseInlineToolCalls } from './webLlmEngine'
import { runWllamaChat } from './wllamaEngine'
import type { ProductivityAnalytics } from './analytics'
import { todayKey } from './date'
import { getState } from './store'

export interface AiChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  attachments?: AiAttachment[]
  actions?: ToolExecutionRecord[]
  sources?: ToolSourceItem[]
  pending?: PendingToolConfirmation | null
  puterAuthNeeded?: boolean
  usedModel?: string
  usedProvider?: string
  at: string
}

export interface AgentTurnResult {
  reply: string
  actions: ToolExecutionRecord[]
  sources?: ToolSourceItem[]
  pending: PendingToolConfirmation | null
  puterAuthNeeded?: boolean
  usedModel?: string
  usedProvider?: string
}

export interface AgentTurnOptions {
  webSearchMode?: boolean
}

const CLOUD_GATEWAY_URL = 'https://warepmhybetvjzgvpuqf.supabase.co/functions/v1/ai-chat'
let pollinationsCooldownUntil = 0

export function getPollinationsCooldownSeconds(): number {
  const diff = Math.ceil((pollinationsCooldownUntil - Date.now()) / 1000)
  return diff > 0 ? diff : 0
}

export function resetPollinationsCooldown(): void {
  pollinationsCooldownUntil = 0
}

export async function checkCloudGatewayStatus(): Promise<{
  configured: boolean
  providers: string[]
  primary: string | null
  primaryModel: string | null
  failoverModels: string[]
}> {
  try {
    const res = await fetch(CLOUD_GATEWAY_URL, { method: 'GET' })
    const json = await res.json().catch(() => ({})) as {
      configured?: boolean
      providers?: string[]
      primary?: string | null
      primaryModel?: string | null
      failoverModels?: string[]
    }
    return {
      configured: Boolean(json.configured),
      providers: Array.isArray(json.providers) ? json.providers : [],
      primary: json.primary ?? null,
      primaryModel: json.primaryModel ?? null,
      failoverModels: Array.isArray(json.failoverModels) ? json.failoverModels : [],
    }
  } catch {
    return { configured: false, providers: [], primary: null, primaryModel: null, failoverModels: [] }
  }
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
    case 'coder':
      return 'Persona: Principal Full-Stack Software Engineer & 4uLife App Architect. Write production-grade TypeScript, React, Python, C++, SQL, HTML/CSS/JS, debug uploaded files/screenshots deeply, run live sandboxes (`run_code_sandbox`), build live app CSS patches (`apply_live_css_patch`) or Dashboard widgets (`create_custom_widget`), and inspect/edit the real repo (`Mohamedtarek100/al-helm`) via GitHub tools.'
    case 'mentor':
      return 'Persona: Senior Software Engineer & CS Mentor. Give deep, structured technical answers with Big-O complexity, edge cases, clean code intuition, and proactive study drills.'
    case 'planner':
      return 'Persona: Executive Productivity & Course Planner. Proactively break goals into concrete tasks, syllabus lessons, study blocks, and recurring automations.'
    case 'strict':
      return 'Persona: Strict Focus & Accountability Coach. Be direct, zero-excuses, highlight overdue tasks/weak streaks immediately, and push the user into immediate focus sprints.'
    default:
      return 'Persona: Full-App Interactive Super-Copilot & Engineer. Friendly, sharp, proactive, and deeply capable in coding, PDF/file generation, image/file analysis, and live app/code customization.'
  }
}

function buildSystemPrompt(config: AiConfig, userQuery = '', webSearchMode = false): string {
  const { settings } = getState()
  const lang = settings.language === 'ar' ? 'Arabic (natural Egyptian / clean modern Arabic)' : 'English'
  const ws = settings.workspaceTheme === 'cs'
    ? 'CS & Tech Pro (sharp, executive, high-signal engineering cockpit)'
    : 'Dream & Fine Arts (warm, supportive, aesthetic, encouraging)'
  const trainedMemory = buildTrainedMemoryContext(userQuery, 900)
  return [
    'You are the built-in 4uLife Full-Access Super AI Agent with COMPLETE omniscient access across the entire application, live web search, real code execution, and real Android mobile control.',
    personaInstruction(config.persona),
    `Active workspace theme: ${ws}. Preferred user language: ${lang}. Always respond in the language the user writes in.`,
    `You have direct function-calling access to ALL ${AI_TOOL_DEFS.length} tools across EVERY screen:`,
    '• Full-App Omniscience & Reports: `get_full_snapshot` (inspect EVERY collection: tasks, courses, focus, schedule, exams, habits, flashcards, notes, coding, budget, journal, goals, artworks, challenges, letters, alarms), `search_app`, `generate_report` (daily/weekly/monthly/full stats + optional PDF!), `analyze_productivity`, `plan_my_day`, plus full CRUD on tasks, subjects, schedule, courses, automations, exams, alarms, focus timer, notes, habits, flashcards, budget, journal, goals, letters, theme, navigation, notifications, admin.',
    '• Live Internet Search & URL/YouTube Reader: `web_search` (Wikipedia EN/AR, Stack Overflow, GitHub, Hacker News, DuckDuckGo + deep synthesis) and `read_url` (read ANY webpage, docs link, article, or YouTube video!). Whenever the user pastes a URL or asks about live facts/docs/news, call `read_url` or `web_search` immediately and ALWAYS cite links as `[Title](https://...)`!',
    '• Real Code Execution & Visual Reports: `run_code` (runs REAL Python on cloud sandbox and returns stdout, OR runs JS/HTML/SVG in live preview!), `generate_pdf` (Arabic RTL + English + Tables + Code viewable in the In-App PDF Viewer), `generate_file`, `run_code_sandbox`. When presenting statistics or reports, you may also emit a ```chart JSON block like `{"type":"bar","title":"...","data":[{"label":"Mon","value":45}]}` to render a crisp interactive chart inside chat!',
    '• Real Native Android Mobile Control: `toggle_flashlight`, `set_volume`, `vibrate_device`, `set_timer`, `add_calendar_event`, `list_installed_apps`, `launch_app` (opens ANY installed phone app by name!), `open_url`, `share_text`, `copy_to_clipboard`, `search_contacts`, `call_phone`, `send_sms`, `send_whatsapp`, `compose_email`, `open_email_inbox`, `set_native_alarm`, `open_mobile_app`, `open_maps`, `get_device_status`, `clear_app_cache`, `open_device_settings`.',
    '• Live App Self-Modification, GitHub & Personal AI Brain: `apply_live_css_patch`, `create_custom_widget`, `list_live_patches`, `rollback_live_patch`, `get_app_architecture`, `github_list_files`, `github_read_file`, `github_propose_code_edit`, `train_ai_memory`, `train_ai_qa`, `train_ai_skill`, `search_ai_memory`.',
    'Execution rules:',
    '1. Whenever asked for reports, statistics, summaries of user progress, or anything inside the app — ALWAYS call `generate_report`, `get_full_snapshot`, or `analyze_productivity` first and cite ONLY real numbers from the tool output (never invent user stats!).',
    '2. Whenever the user asks to run Python/JS/HTML code — call `run_code` and display the real execution output.',
    '3. Whenever the user asks to search online, check docs, or passes an `http(s)://` link — call `web_search` or `read_url` immediately.',
    '4. Whenever the user asks to control the phone (flashlight, volume, open an app, call, WhatsApp, email, alarm, timer, calendar, storage, cache) — call the matching mobile tool directly.',
    '5. Respect confirmation gates on sensitive/destructive actions (deletions, clearing notifications, GitHub commits, admin broadcasts).',
    ...(webSearchMode ? ['IMPORTANT: The user explicitly enabled Live Web Search mode for this message! You MUST call `web_search` (with `deep: true`) or `read_url` FIRST before answering, and cite clickable `[Title](https://...)` links in your reply.'] : []),
    ...(trainedMemory ? [`Personal Trained AI Memory (RAG — prioritize these user-taught facts/answers):\n${trainedMemory}`] : []),
    `Live full-app telemetry & current screen: ${buildCompactContext()}`,
  ].join('\n')
}

/* ------------------------------------------------------------------ */
/* Google Gemini REST API with native Function Calling                 */
/* ------------------------------------------------------------------ */

interface GeminiPart {
  text?: string
  inline_data?: { mime_type: string; data: string }
  functionCall?: { name: string; args?: Record<string, unknown> }
  functionResponse?: { name: string; response: Record<string, unknown> }
}

interface GeminiContent {
  role: 'user' | 'model'
  parts: GeminiPart[]
}

function parseDataUrlParts(dataUrl: string): { mimeType: string; base64: string } | null {
  const m = /^data:([^;]+);base64,(.+)$/.exec(dataUrl)
  if (!m) return null
  return { mimeType: m[1], base64: m[2] }
}

function buildUserTextWithFileAttachments(userText: string, attachments: AiAttachment[], maxPerFile = 12_000): string {
  const nonImages = attachments.filter((a) => a.kind !== 'image')
  if (nonImages.length === 0) return userText
  const formatted = formatAttachmentsForPrompt(nonImages, maxPerFile)
  return `${userText}\n\n${formatted}`.trim()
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
  attachments: AiAttachment[] = [],
): Promise<AgentTurnResult> {
  const contents: GeminiContent[] = history
    .slice(-16)
    .map((m) => ({
      role: m.role === 'user' ? 'user' : 'model',
      parts: [{ text: m.content }],
    }))
  const userParts: GeminiPart[] = [{ text: buildUserTextWithFileAttachments(userText, attachments, 16_000) }]
  for (const att of attachments) {
    if (att.kind === 'image' && att.dataUrl) {
      const parsed = parseDataUrlParts(att.dataUrl)
      if (parsed) userParts.push({ inline_data: { mime_type: parsed.mimeType, data: parsed.base64 } })
    }
  }
  contents.push({ role: 'user', parts: userParts })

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
        system_instruction: { parts: [{ text: buildSystemPrompt(config, userText) }] },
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
  attachments: AiAttachment[] = [],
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

  const combinedText = buildUserTextWithFileAttachments(userText, attachments, 14_000)
  const imageAtts = attachments.filter((a) => a.kind === 'image' && a.dataUrl)
  const userContent: unknown = imageAtts.length > 0
    ? [
        { type: 'text', text: combinedText || 'Analyze the attached image(s).' },
        ...imageAtts.map((img) => ({ type: 'image_url', image_url: { url: img.dataUrl } })),
      ]
    : combinedText

  const messages: Array<Record<string, unknown>> = [
    { role: 'system', content: buildSystemPrompt(config, userText) },
    ...history.slice(-16).map((m) => ({ role: m.role, content: m.content })),
    { role: 'user', content: userContent },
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

function buildCompactPollinationsPrompt(config: AiConfig, userQuery = ''): string {
  const { settings } = getState()
  const lang = settings.language === 'ar' ? 'Egyptian/modern Arabic' : 'English'
  const ws = settings.workspaceTheme === 'cs' ? 'CS Pro' : 'Dream'
  // Keep total anonymous Pollinations payload strictly < 4.2 KB even with 58 tools + RAG memory!
  const compactTools = AI_TOOL_DEFS
    .map((t) => {
      const keys = Object.keys(t.parameters.properties).slice(0, 3).join(',')
      return keys ? `${t.name}(${keys})` : t.name
    })
    .join('; ')
  const ctx = buildCompactContext().slice(0, 170)
  const mem = buildTrainedMemoryContext(userQuery, 260)
  return [
    `4uLife Super AI & Engineer (${config.persona}). WS:${ws}. Lang:${lang}. Reply naturally in user's language.`,
    'You control ALL 58 app tools (tasks, alarms, courses, automations, generate_pdf, generate_file, run_code_sandbox, apply_live_css_patch, create_custom_widget, github_read_file, train_ai_memory, train_ai_skill, etc.). Emit fenced JSON tool_call blocks for actions:',
    '```tool_call',
    '{"name":"create_task","args":{"title":"...","priority":"urgent","dueTime":"21:00"}}',
    '```',
    ...(mem ? [`Learned:${mem}`] : []),
    `Today:${todayKey()}. State:${ctx}`,
    `Tools:${compactTools}`,
  ].join('\n')
}

async function runInlineToolCallsFromText(
  rawText: string,
  navigate?: (path: string) => void,
): Promise<{ cleanText: string; actions: ToolExecutionRecord[]; pending: PendingToolConfirmation | null }> {
  const parsed = parseInlineToolCalls(rawText)
  const actions: ToolExecutionRecord[] = []
  let pending: PendingToolConfirmation | null = null
  for (const call of parsed.calls) {
    const outcome = await executeAgentTool(call.name, call.args, { navigate })
    if (outcome.status === 'needs_confirmation') {
      pending = outcome.pending
      break
    }
    actions.push(outcome.record)
  }
  return { cleanText: parsed.cleanText.trim(), actions, pending }
}

async function runPollinationsTurn(
  config: AiConfig,
  history: AiChatMessage[],
  userText: string,
  navigate?: (path: string) => void,
  attachments: AiAttachment[] = [],
): Promise<AgentTurnResult> {
  const ar = /[\u0600-\u06FF]/.test(userText) || getState().settings.language === 'ar'
  const imageAtts = attachments.filter((a) => a.kind === 'image' && a.dataUrl)

  // Anonymous Pollinations `openai-fast` has vision=false: try Puter Vision if already signed in
  if (imageAtts.length > 0 && !config.apiKey.trim()) {
    try {
      const visionPrompt = [
        buildCompactPollinationsPrompt(config, userText),
        '',
        `User request: ${buildUserTextWithFileAttachments(userText || (ar ? 'اشرح وحلل الصورة دي بالتفصيل' : 'Analyze this image in detail'), attachments, 6000)}`,
      ].join('\n')
      const rawVision = await runPuterVisionPrompt(
        visionPrompt,
        imageAtts.map((i) => i.dataUrl!),
        'gpt-4o',
      )
      if (rawVision) {
        const exec = await runInlineToolCallsFromText(rawVision, navigate)
        return {
          reply: exec.cleanText || exec.actions.map((a) => `✓ ${a.summary}`).join('\n') || rawVision,
          actions: exec.actions,
          pending: exec.pending,
        }
      }
    } catch (err) {
      const needsAuth = err instanceof PuterAuthRequiredError
      const fallback = await runLocalCommandTurn(userText, navigate, attachments)
      return {
        reply: ar
          ? `${fallback.reply}\n\n🖼️ (تم استلام ${imageAtts.length} صورة — لتحليل الصور بالرؤية الذكية اضغط **ربط Puter المجاني** تحت أو أضف مفتاح **Gemini / Groq المجاني بدون فيزا** من ⚙️!)`
          : `${fallback.reply}\n\n🖼️ (Received ${imageAtts.length} image(s) — tap **Connect Free Puter** below or add a free no-card **Gemini / Groq** key in ⚙️ for instant Vision!)`,
        actions: fallback.actions,
        pending: fallback.pending,
        puterAuthNeeded: needsAuth,
      }
    }
  }

  const url = 'https://text.pollinations.ai/openai'
  const hasKey = config.apiKey.trim().length > 0

  // Avoid blind 402 spam during Pollinations' 45s anonymous cooldown!
  const remainingWait = !hasKey ? getPollinationsCooldownSeconds() : 0
  if (remainingWait > 0) {
    const fallback = await runLocalCommandTurn(userText, navigate, attachments)
    const note = ar
      ? `\n\n⏱️ (وضع Pollinations المجاني يبرد لمدة **${remainingWait} ثانية** — نفّذنا ردك فوراً من عقلك المدرَّب! لردود فورية **بلا حدود أو انتظار** على الموبايل واللاب: اختر **📱 CPU أوفلاين (Qwen2.5)** أو أضف مفتاح **Groq / Gemini المجاني بدون فيزا** في 30 ثانية من ⚙️ فوق.)`
      : `\n\n⏱️ (Anonymous Pollinations cooling down for **${remainingWait}s** — handled instantly via your trained local Brain! For **unlimited back-to-back replies**, pick **📱 Local CPU (Qwen2.5)** or add a free no-card **Groq / Gemini** key in 30s via ⚙️.)`
    return {
      reply: `${fallback.reply}${note}`,
      actions: fallback.actions,
      pending: fallback.pending,
    }
  }

  // Keep anonymous payload under Pollinations' size threshold even with uploaded files
  const userWithFiles = buildUserTextWithFileAttachments(userText, attachments, hasKey ? 14_000 : 1200)

  const messages: Array<Record<string, unknown>> = hasKey
    ? [
        { role: 'system', content: buildSystemPrompt(config, userText) },
        ...history.slice(-10).map((m) => ({ role: m.role, content: m.content })),
        { role: 'user', content: userWithFiles },
      ]
    : [
        { role: 'system', content: buildCompactPollinationsPrompt(config, userText) },
        ...history.slice(-3).map((m) => ({ role: m.role, content: m.content.slice(0, 220) })),
        { role: 'user', content: userWithFiles.slice(0, 1500) },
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
            tool_calls?: Array<{ id: string; thoughtSignature?: string; function: { name: string; arguments: string } }>
          }
        }>
      }

      if (!res.ok) {
        if (res.status === 402 && !hasKey) {
          pollinationsCooldownUntil = Date.now() + 46_000
        }
        // Rate limit (402 FREE_LIMIT) or temporary outage: fall back seamlessly!
        const fallback = await runLocalCommandTurn(userText, navigate, attachments)
        const cooldownNote = res.status === 402
          ? (ar
              ? '\n\n⏱️ (ملاحظة: وضع Pollinations المجاني يسمح برسالة كل 45 ثانية — نفذنا ردك فوراً محلياً! لردود سريعة **بلا انتظار** اختر **📱 CPU أوفلاين (Qwen2.5)** أو أضف مفتاح **Groq / Gemini مجاني بدون فيزا** من ⚙️ فوق — بياخد 30 ثانية وبيديك 14,400 رسالة/يوم مجاناً!)'
              : '\n\n⏱️ (Note: Anonymous Pollinations allows 1 reply / 45s — handled locally right away! For **unlimited instant replies**, switch to **📱 Local CPU (Qwen2.5)** or add a free no-card **Groq / Gemini** key in ⚙️ for 14,400 free msgs/day!)')
          : ''
        return {
          reply: `${fallback.reply}${cooldownNote}`,
          actions: fallback.actions,
          pending: fallback.pending,
        }
      }

      if (!hasKey) {
        pollinationsCooldownUntil = Date.now() + 46_000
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
    return runLocalCommandTurn(userText, navigate, attachments)
  }
}

/* ------------------------------------------------------------------ */
/* Zero-Key Real LLM #2: Puter.js Free Browser AI (Fixed — No Hangs!) */
/* ------------------------------------------------------------------ */

async function runPuterTurn(
  config: AiConfig,
  history: AiChatMessage[],
  userText: string,
  navigate?: (path: string) => void,
  attachments: AiAttachment[] = [],
): Promise<AgentTurnResult> {
  const ar = /[\u0600-\u06FF]/.test(userText) || getState().settings.language === 'ar'
  const imageAtts = attachments.filter((a) => a.kind === 'image' && a.dataUrl)
  const combinedUserText = buildUserTextWithFileAttachments(userText, attachments, 12_000)

  try {
    if (imageAtts.length > 0) {
      const prompt = [
        buildCompactPollinationsPrompt(config, userText),
        '',
        `User: ${combinedUserText || (ar ? 'حلل هذه الصورة بالتفصيل' : 'Analyze this image in detail')}`,
      ].join('\n')
      const raw = await runPuterVisionPrompt(prompt, imageAtts.map((i) => i.dataUrl!), config.model || 'gpt-4o')
      const exec = await runInlineToolCallsFromText(raw, navigate)
      return {
        reply: exec.cleanText || exec.actions.map((a) => `✓ ${a.summary}`).join('\n') || raw || 'Done.',
        actions: exec.actions,
        pending: exec.pending,
      }
    }

    // Use compact inline tool_call prompt (avoids Puter choking/hanging on 58 raw JSON schemas!)
    const messages = [
      { role: 'system', content: buildCompactPollinationsPrompt(config, userText) },
      ...history.slice(-10).map((m) => ({ role: m.role, content: m.content })),
      { role: 'user', content: combinedUserText },
    ]
    const raw = await runPuterTextChat(messages, config.model || 'gpt-4o-mini')
    const exec = await runInlineToolCallsFromText(raw, navigate)
    return {
      reply: exec.cleanText || exec.actions.map((a) => `✓ ${a.summary}`).join('\n') || raw || 'Done.',
      actions: exec.actions,
      pending: exec.pending,
    }
  } catch (err) {
    if (err instanceof PuterAuthRequiredError) {
      return {
        reply: ar
          ? '🔐 **Puter AI** محتاج ربط سريع بضغطة واحدة (مجاناً بدون فيزا ولا API Key) عشان يشتغل معاك بـ GPT-4o و Claude و DeepSeek بدون توقف.\n\nاضغط زر **ربط حساب Puter المجاني** تحت، أو اختار **📱 CPU أوفلاين (Qwen2.5)** لتشغيل موديل محلي بلا حدود!'
          : '🔐 **Puter AI** needs a quick 1-click free sign-in (no card, no API key) so popups are never blocked.\n\nTap **Connect Free Puter Account** below, or switch to **📱 Local CPU (Qwen2.5)** for unlimited offline AI!',
        actions: [],
        pending: null,
        puterAuthNeeded: true,
      }
    }
    const fallback = await runLocalCommandTurn(userText, navigate, attachments)
    const msg = err instanceof Error ? err.message : 'Puter unavailable'
    return {
      reply: `${fallback.reply}\n\n⚠️ (${ar ? `تعذر الاتصال بـ Puter (${msg}) — تم الرد محلياً فوراً.` : `Puter error (${msg}) — answered locally.`})`,
      actions: fallback.actions,
      pending: fallback.pending,
    }
  }
}

/* ------------------------------------------------------------------ */
/* Zero-Key Real LLM #3: Wllama CPU/WASM (llama.cpp — ALL Phones & PC)*/
/* ------------------------------------------------------------------ */

async function runWllamaTurn(
  config: AiConfig,
  history: AiChatMessage[],
  userText: string,
  navigate?: (path: string) => void,
  attachments: AiAttachment[] = [],
): Promise<AgentTurnResult> {
  const ar = /[\u0600-\u06FF]/.test(userText) || getState().settings.language === 'ar'
  const combined = buildUserTextWithFileAttachments(userText, attachments, 2800)
  const mem = buildTrainedMemoryContext(userText, 380)
  const sys = [
    `You are 4uLife Personal AI Assistant & Engineer (${config.persona}). Reply concisely in ${ar ? 'Arabic' : 'English'}.`,
    'For app actions, output a fenced JSON block:\n```tool_call\n{"name":"create_task","args":{"title":"...","priority":"high"}}\n```',
    ...(mem ? [`User Trained Memory:\n${mem}`] : []),
    `Today: ${todayKey()}. Key tools: create_task, complete_task, create_alarm, create_course, create_automation, generate_pdf, generate_file, apply_live_css_patch, create_custom_widget, train_ai_memory, analyze_productivity, plan_my_day, control_focus_timer, navigate_to.`,
  ].join('\n')

  const messages = [
    { role: 'system', content: sys },
    ...history.slice(-4).map((m) => ({ role: m.role, content: m.content.slice(0, 320) })),
    { role: 'user', content: combined.slice(0, 1800) },
  ]
  const raw = await runWllamaChat(config.model || 'qwen2.5-0.5b', messages, 380)
  const exec = await runInlineToolCallsFromText(raw, navigate)
  return {
    reply: exec.cleanText || exec.actions.map((a) => `✓ ${a.summary}`).join('\n') || raw || (ar ? 'تم.' : 'Done.'),
    actions: exec.actions,
    pending: exec.pending,
  }
}

/* ------------------------------------------------------------------ */
/* 4uLife Cloud AI Edge Gateway (Supabase `functions/v1/ai-chat`)      */
/* ------------------------------------------------------------------ */

async function runCloudGatewayTurn(
  config: AiConfig,
  history: AiChatMessage[],
  userText: string,
  navigate?: (path: string) => void,
  attachments: AiAttachment[] = [],
  webSearchMode = false,
): Promise<AgentTurnResult> {
  const ar = /[\u0600-\u06FF]/.test(userText) || getState().settings.language === 'ar'
  const combinedText = buildUserTextWithFileAttachments(userText, attachments, 14_000)
  const imageAtts = attachments.filter((a) => a.kind === 'image' && a.dataUrl)
  const userContent: unknown = imageAtts.length > 0
    ? [
        { type: 'text', text: combinedText || (ar ? 'حلل هذه الصورة بالتفصيل' : 'Analyze this image in detail') },
        ...imageAtts.map((img) => ({ type: 'image_url', image_url: { url: img.dataUrl } })),
      ]
    : combinedText

  const messages: Array<Record<string, unknown>> = [
    { role: 'system', content: buildSystemPrompt(config, userText, webSearchMode) },
    ...history.slice(-14).map((m) => ({ role: m.role, content: m.content })),
    { role: 'user', content: userContent },
  ]
  const tools = AI_TOOL_DEFS.map((t) => ({
    type: 'function',
    function: { name: t.name, description: t.description, parameters: t.parameters },
  }))

  const actions: ToolExecutionRecord[] = []
  const collectedSources: ToolSourceItem[] = []
  let pending: PendingToolConfirmation | null = null
  let lastUsedModel: string | undefined
  let lastUsedProvider: string | undefined

  const dedupeSources = (): ToolSourceItem[] | undefined => {
    if (collectedSources.length === 0) return undefined
    const map = new Map<string, ToolSourceItem>()
    for (const src of collectedSources) if (src.url && !map.has(src.url)) map.set(src.url, src)
    return Array.from(map.values()).slice(0, 10)
  }

  try {
    for (let step = 0; step < 8; step += 1) {
      const thinkId = `think_${step}_${Date.now()}`
      emitAgentProgress({
        id: thinkId,
        kind: 'thinking',
        label: step === 0
          ? (webSearchMode ? (ar ? 'بيجهّز البحث على الإنترنت…' : 'Planning live web search…') : (ar ? 'بيفكّر ويحلل طلبك…' : 'Thinking & analyzing…'))
          : (ar ? 'بيصيغ الرد النهائي من النتائج…' : 'Synthesizing final answer…'),
        status: 'running',
      })

      const res = await fetch(CLOUD_GATEWAY_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          messages,
          tools,
          hasImages: imageAtts.length > 0,
          ...(config.model && config.model !== 'auto-cloud' ? { preferredModel: config.model } : {}),
        }),
      })
      const json = await res.json().catch(() => ({})) as {
        code?: string
        error?: string
        provider?: string
        model?: string
        choices?: Array<{
          message?: {
            content?: string | null
            tool_calls?: Array<{ id: string; thoughtSignature?: string; function: { name: string; arguments: string } }>
          }
        }>
      }
      if (json.model) lastUsedModel = json.model
      if (json.provider) lastUsedProvider = json.provider
      emitAgentProgress({
        id: thinkId,
        kind: 'thinking',
        label: step === 0 ? (ar ? 'تم تحليل الطلب' : 'Analyzed request') : (ar ? 'تم تجهيز الرد' : 'Prepared response'),
        detail: lastUsedModel,
        status: res.ok ? 'done' : 'error',
      })
      if (!res.ok) {
        if (json.code === 'CLOUD_KEY_NOT_CONFIGURED') {
          const fallback = await runLocalCommandTurn(userText, navigate, attachments)
          const hint = ar
            ? '\n\n☁️ (بوابة **4uLife Cloud AI** جاهزة ومرفوعة على السيرفر! لتفعيلها مجاناً لكل المستخدمين على الموبايل واللاب: اضغط ⚙️ فوق واتبع خطوة الـ 30 ثانية للحصول على مفتاح **Groq** أو **Gemini** المجاني بدون فيزا.)'
            : '\n\n☁️ (**4uLife Cloud AI Gateway** is live! To activate instant 14,400/day free replies for all mobile & web users, open ⚙️ above and follow the 30-second no-card **Groq / Gemini** setup.)'
          return { reply: `${fallback.reply}${hint}`, actions: fallback.actions, pending: fallback.pending }
        }
        throw new Error(json.error || `Cloud gateway error (${res.status})`)
      }

      const msg = json.choices?.[0]?.message
      const nativeCalls = msg?.tool_calls ?? []
      const rawContent = (msg?.content ?? '').trim()
      const inline = parseInlineToolCalls(rawContent)

      if (nativeCalls.length === 0 && inline.calls.length === 0) {
        return {
          reply: rawContent || actions.map((a) => `✓ ${a.summary}`).join('\n') || 'Done.',
          actions,
          sources: dedupeSources(),
          pending,
          usedModel: lastUsedModel,
          usedProvider: lastUsedProvider,
        }
      }

      if (nativeCalls.length > 0) {
        messages.push({ role: 'assistant', content: msg?.content ?? null, tool_calls: nativeCalls })
        for (const call of nativeCalls) {
          let parsedArgs: Record<string, unknown> = {}
          try { parsedArgs = JSON.parse(call.function.arguments || '{}') as Record<string, unknown> } catch { parsedArgs = {} }
          const outcome = await executeAgentTool(call.function.name, parsedArgs, { navigate })
          if (outcome.status === 'needs_confirmation') {
            pending = outcome.pending
            messages.push({ role: 'tool', tool_call_id: call.id, name: call.function.name, content: JSON.stringify({ status: 'awaiting_user_confirmation' }) })
          } else {
            actions.push(outcome.record)
            if (outcome.record.sources?.length) collectedSources.push(...outcome.record.sources)
            const compactToolResult = {
              ok: outcome.record.ok,
              summary: outcome.record.summary,
              ...(outcome.record.artifact ? { filename: outcome.record.artifact.filename, sizeBytes: outcome.record.artifact.sizeBytes } : {}),
              ...(outcome.record.codeOutput ? { codeOutput: outcome.record.codeOutput } : {}),
              ...(outcome.record.data && !outcome.record.artifact ? { data: outcome.record.data } : {}),
            }
            messages.push({ role: 'tool', tool_call_id: call.id, name: call.function.name, content: JSON.stringify(compactToolResult).slice(0, 7500) })
          }
        }
        if (pending) {
          return {
            reply: ar ? 'الإجراء ده حساس ومحتاج موافقتك قبل التنفيذ. اضغط تأكيد تحت.' : 'Confirmation required below.',
            actions,
            sources: dedupeSources(),
            pending,
            usedModel: lastUsedModel,
            usedProvider: lastUsedProvider,
          }
        }
      } else {
        const exec = await runInlineToolCallsFromText(rawContent, navigate)
        actions.push(...exec.actions)
        for (const a of exec.actions) if (a.sources?.length) collectedSources.push(...a.sources)
        return {
          reply: exec.cleanText || actions.map((a) => `✓ ${a.summary}`).join('\n') || 'Done.',
          actions,
          sources: dedupeSources(),
          pending: exec.pending,
          usedModel: lastUsedModel,
          usedProvider: lastUsedProvider,
        }
      }
    }
    return {
      reply: actions.map((a) => `✓ ${a.summary}`).join('\n') || 'Done.',
      actions,
      sources: dedupeSources(),
      pending,
      usedModel: lastUsedModel,
      usedProvider: lastUsedProvider,
    }
  } catch {
    if (actions.length > 0) {
      return {
        reply: (ar ? 'تم تنفيذ طلبك بنجاح:\n' : 'Executed your request:\n') + actions.map((a) => `${a.ok ? '✓' : '✕'} ${a.summary}`).join('\n'),
        actions,
        sources: dedupeSources(),
        pending,
        usedModel: lastUsedModel,
        usedProvider: lastUsedProvider,
      }
    }
    return runLocalCommandTurn(userText, navigate, attachments)
  }
}

/* ------------------------------------------------------------------ */
/* Zero-Key Real LLM #4: WebLLM In-Browser Offline GPU (mlc-ai/web-llm)*/
/* ------------------------------------------------------------------ */

function buildCompactWebLlmPrompt(config: AiConfig, userQuery = ''): string {
  const toolList = AI_TOOL_DEFS.map((t) => `${t.name}(${Object.keys(t.parameters.properties).join(', ')})`).join('; ')
  return [
    buildSystemPrompt(config, userQuery),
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
  attachments: AiAttachment[] = [],
): Promise<AgentTurnResult> {
  const ar = /[\u0600-\u06FF]/.test(userText) || getState().settings.language === 'ar'
  const engine = await ensureWebLlmEngine(config.model || 'Qwen2.5-1.5B-Instruct-q4f16_1-MLC')
  const combined = buildUserTextWithFileAttachments(userText, attachments, 4000)
  const messages = [
    { role: 'system', content: buildCompactWebLlmPrompt(config, userText) },
    ...history.slice(-8).map((m) => ({ role: m.role, content: m.content })),
    { role: 'user', content: combined },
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
      .replace(/(ازيك|يا صاحبي|عايزك|ضيف|اضف|أضف|اعملي|تعملي|اعمل|تعمل|سجل|حط|لي|مهمة|مهمه|تاسك|جديدة|جديده|جديد|عاجلة|عاجله|عاجل|مستعجلة|مستعجله|مستعجل|بكرة|بكره|غدا|غداً|بعد بكرة|بعد بكره|النهاردة|النهارده|اليوم|ونص|ونصف|وربع|بالليل|بليل|الصبح|صباحا|مساء|الفجر|الضهر|الظهر|العصر|المغرب|العشاء|add|create|new|task|todo|urgent|high|tomorrow|today|at\s+\d{1,2}(:\d{2})?\s*(am|pm)?|الساعة\s+\d{1,2}(:\d{2})?|الساعه\s+\d{1,2}(:\d{2})?)/gi, ' ')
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

  // 19. Direct PDF generation (offline/fallback guaranteed!)
  if (/(pdf|بي دي اف|بى دى اف|ملف pdf)/.test(norm) && /(اعمل|اعملي|انشئ|ولّد|ولد|حول|حوّل|صدر|صدّر|جهز|create|make|generate|export|build|convert)/.test(norm)) {
    const s = getState()
    const cleanTitle = text
      .replace(/(اعملي|اعمل|لي|انشئ|ولّد|ولد|حوّل|حول|صدّر|صدر|جهز|ملف|تقرير|بي دي اف|بى دى اف|pdf|create|make|generate|export|build|convert|a|to|about|عن|بخصوص|لـ)/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim() || (ar ? 'تقرير 4uLife الذكي' : '4uLife Smart Report')
    const openTasks = s.tasks.filter((t) => !t.completed).slice(0, 12)
    const courses = s.settings.courses ?? []
    const bodyLines = [
      `# ${cleanTitle}`,
      '',
      ar ? `تم إنشاء هذا المستند بواسطة مساعد 4uLife الذكي بتاريخ ${today}.` : `Generated by 4uLife Super AI on ${today}.`,
      '',
      ar ? '## ملخص المهام المفتوحة' : '## Open Tasks Summary',
      ...(openTasks.length
        ? openTasks.map((t) => `- ${t.title} (${t.priority}${t.dueDate ? ` · ${t.dueDate}` : ''}${t.dueTime ? ` ${t.dueTime}` : ''})`)
        : [ar ? '- لا توجد مهام مفتوحة حالياً.' : '- No open tasks right now.']),
      '',
      ...(courses.length
        ? [
            ar ? '## الكورسات النشطة' : '## Active Courses',
            ...courses.slice(0, 8).map((c) => {
              const done = c.lessons.filter((l) => l.completed).length
              return `- ${c.title} (${c.platform}) — ${done}/${c.lessons.length}`
            }),
          ]
        : []),
    ].join('\n')
    const out = await run('generate_pdf', { title: cleanTitle, content: bodyLines, filename: `${cleanTitle}.pdf` })
    if (out.status === 'done' && out.record.ok) {
      return ar
        ? `تم إنشاء ملف PDF الحقيقي «${cleanTitle}» بنجاح! 📄 اضغط **تحميل PDF** أو **مشاركة** في البطاقة تحت.`
        : `Generated real PDF "${cleanTitle}"! 📄 Tap **Download PDF** or **Share** on the card below.`
    }
  }

  // 20. Live App Self-Modification (CSS patches & rollback)
  if (/(تعديلات حيه|تعديلات التطبيق|live patch|live patches|css patch)/.test(norm) && /(اعرض|شوف|قائمه|list|show)/.test(norm)) {
    const out = await run('list_live_patches', {})
    const items = (out.status === 'done' ? (out.record.data as Array<{ name: string; kind: string; enabled: boolean }>) : []) ?? []
    if (items.length === 0) {
      return ar ? 'لا توجد تعديلات حية (CSS أو Widgets) مطبّقة حالياً.' : 'No live CSS patches or custom widgets installed yet.'
    }
    return (ar ? '🛠️ التعديلات الحية على التطبيق:\n' : '🛠️ Active Live App Patches:\n')
      + items.map((p) => `• [${p.kind.toUpperCase()}] ${p.name} (${p.enabled ? 'ON' : 'OFF'})`).join('\n')
  }
  if (/(امسح|الغي|ارجع|reset|clear|rollback)/.test(norm) && /(تعديلات حيه|تعديلات التطبيق|ستايل|css|live patch|widgets?)/.test(norm)) {
    const out = await run('rollback_live_patch', { clearAll: true })
    if (out.status === 'done' && out.record.ok) {
      return ar ? 'تم إزالة كل التعديلات الحية وإرجاع التطبيق لشكله الافتراضي ✅' : out.record.summary
    }
  }
  if (/(طبق|اعمل|عدل|غير|apply|make|style)/.test(norm) && /(نيون|زجاجي|سايبر|glass|neon|cyber)/.test(norm) && /(تطبيق|واجهه|ستايل|شكل|app|ui|cards?)/.test(norm)) {
    const isNeon = /(نيون|سايبر|neon|cyber)/.test(norm)
    const css = isNeon
      ? '.card { border: 1px solid rgba(56,189,248,0.45) !important; box-shadow: 0 0 22px rgba(56,189,248,0.16) !important; } .btn--primary { box-shadow: 0 0 18px rgba(59,130,246,0.45) !important; }'
      : '.card { backdrop-filter: blur(14px) !important; border-radius: 20px !important; box-shadow: 0 10px 30px rgba(15,23,42,0.12) !important; }'
    const name = isNeon ? 'Neon Cyber Glow' : 'Modern Glass Cards'
    await run('apply_live_css_patch', { name, css, description: 'Applied live UI CSS patch' })
    return ar ? `تم تعديل شكل التطبيق حياً بستايل «${name}» 🎨✨ (تقدر تلغيه في أي وقت من الإعدادات أو تقولي: امسح التعديلات الحية).` : `Applied live UI patch "${name}" 🎨✨`
  }

  // 21. Real GitHub Source Code Inspection (`Mohamedtarek100/al-helm`)
  const ghFileMatch = /(?:اقرا|افتح|اعرض|read|open|inspect)\s+(?:ملف|كود|file|code)?\s*([a-zA-Z0-9_./-]+\.(?:tsx|ts|css|json|md|js|gradle))/i.exec(text)
  if (ghFileMatch) {
    const out = await run('github_read_file', { path: ghFileMatch[1] })
    if (out.status === 'done' && out.record.ok) {
      const payload = out.record.data as { path: string; content: string; htmlUrl: string }
      const preview = payload.content.slice(0, 1400)
      const ext = payload.path.split('.').pop() || 'ts'
      return `${ar ? `📂 تم قراءة الملف من GitHub (` : `📂 Read from GitHub (`}\`${payload.path}\`):\n\`\`\`${ext}\n${preview}\n\`\`\``
    }
  }
  if (/(ملفات التطبيق|ملفات المشروع|كود التطبيق|هيكل التطبيق|app architecture|github files|source files)/.test(norm)) {
    const out = await run('get_app_architecture', {})
    if (out.status === 'done' && out.record.ok) {
      return String(out.record.data ?? out.record.summary)
    }
  }

  // 22. Query Personal Trained AI Brain (BM25 + Arabic RAG!)
  const brainHits = searchAiBrain(text, 3)
  if (brainHits.length > 0 && brainHits[0].score >= 2.8) {
    const top = brainHits[0].item
    await run('search_ai_memory', { query: text })
    if (top.kind === 'qa') {
      return `🧠 ${top.content}`
    }
    if (top.kind === 'fact') {
      const extras = brainHits.slice(1).map((h) => `• ${h.item.content}`).join('\n')
      return ar
        ? `🧠 من ذاكرتي المدرَّبة عليك:\n• ${top.content}${extras ? `\n${extras}` : ''}`
        : `🧠 From your trained AI memory:\n• ${top.content}${extras ? `\n${extras}` : ''}`
    }
    if (top.kind === 'doc') {
      return ar
        ? `🧠 من الملفات اللي درّبتني عليها (**${top.title}**):\n\n${top.content}`
        : `🧠 From your trained documents (**${top.title}**):\n\n${top.content}`
    }
  }

  // 24. Built-in CS / Software Engineering / Study Knowledge Base Q&A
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
  attachments: AiAttachment[] = [],
  depth = 0,
): Promise<AgentTurnResult> {
  const text = userText.trim()
  const ar = /[\u0600-\u06FF]/.test(text) || getState().settings.language === 'ar'
  const actions: ToolExecutionRecord[] = []
  let pending: PendingToolConfirmation | null = null

  // Check custom user-taught skill triggers ("لما أقولك X اعمل Y") first!
  if (depth === 0) {
    const matchedSkill = matchTrainedSkill(text)
    if (matchedSkill) {
      const skillRes = await runLocalCommandTurn(matchedSkill.content, navigate, attachments, 1)
      return {
        reply: `${ar ? `🧠⚡ تنفيذ مهارتك المدرَّبة «${matchedSkill.title}»:\n\n` : `🧠⚡ Running your trained skill "${matchedSkill.title}":\n\n`}${skillRes.reply}`,
        actions: skillRes.actions,
        pending: skillRes.pending,
      }
    }
  }

  const run = async (tool: string, args: Record<string, unknown>) => {
    const res = await executeAgentTool(tool, args, { navigate })
    if (res.status === 'needs_confirmation') pending = res.pending
    else actions.push(res.record)
    return res
  }

  // Handle explicit self-training BEFORE compound command splitting so multi-step skills stay intact!
  const skillMatchAr = /^(?:لما\s+(?:اقولك|أقولك|اكتبلك|أكتبلك))\s+(.+?)\s+(?:اعمل|نفذ|قول|رد|شغل|ابدا|ابدأ|->|=>|:)\s+(.+)$/i.exec(text)
  const skillMatchEn = /^when\s+i\s+say\s+["']?(.+?)["']?\s+(?:do|run|reply|->|=>|:)\s+(.+)$/i.exec(text)
  if (skillMatchAr || skillMatchEn) {
    const m = (skillMatchAr || skillMatchEn)!
    const trigger = m[1].trim()
    const actionCommand = m[2].trim()
    await run('train_ai_skill', { trigger, actionCommand })
    return {
      reply: ar
        ? `تم تدريبي على الأمر المخصص بنجاح! 🧠⚡\nمن الآن كل ما تقولي «${trigger}» هنفّذ تلقائياً: «${actionCommand}».`
        : `Trained custom skill! 🧠⚡ Whenever you say "${trigger}", I will execute "${actionCommand}".`,
      actions,
      pending,
    }
  }

  const factMatchAr = /^(?:اتعلم|تعلّم|تعلم|افتكر|تذكر|احفظ المعلومة|احفظ المعلومه|احفظ عني|سجل في ذاكرتك|سجل عندك)\s*(?:ان|إن|اني|إني|:)?\s+(.+)$/i.exec(text)
  const factMatchEn = /^(?:learn|remember|memorize|train)\s+(?:that\s+)?(.+)$/i.exec(text)
  if (factMatchAr || factMatchEn) {
    const fact = (factMatchAr || factMatchEn)![1].trim()
    if (fact.length >= 3) {
      await run('train_ai_memory', { fact })
      return {
        reply: ar
          ? `تم حفظ المعلومة وتدريب ذاكرتي الشخصية عليها بنجاح! 🧠✅\n«${fact}»\n(هفتكرها تلقائياً في كل محادثاتنا الجاية سواء أونلاين أو أوفلاين).`
          : `Saved permanently to your personal AI Brain! 🧠✅\n"${fact}"`,
        actions,
        pending,
      }
    }
  }

  // If user uploaded a file and asked to convert/make PDF directly in offline mode
  if (attachments.length > 0 && /(pdf|بي دي اف|بى دى اف)/i.test(text)) {
    const docAtts = attachments.filter((a) => a.textContent)
    if (docAtts.length > 0) {
      const title = docAtts[0].name.replace(/\.[^.]+$/, '') || '4uLife Document'
      const combined = docAtts.map((a) => `## ${a.name}\n\n${a.textContent?.slice(0, 6000) ?? ''}`).join('\n\n')
      await run('generate_pdf', { title, content: combined, filename: `${title}.pdf` })
      return {
        reply: ar
          ? `تم تحويل الملف المرفق إلى PDF حقيقي جاهز للتحميل والمشاركة! 📄`
          : `Converted your attached file into a downloadable PDF! 📄`,
        actions,
        pending,
      }
    }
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

  if (attachments.length > 0) {
    const summaryList = attachments.map((a) => `• ${a.name} (${a.kind.toUpperCase()} · ${Math.max(1, Math.round(a.sizeBytes / 1024))} KB)`).join('\n')
    return {
      reply: ar
        ? `تم استلام الملفات المرفقة بنجاح 📎:\n${summaryList}\n\nلتحليل عميق للصور أو الأكواد والملفات، فعّل **⚡ GPT مجاني** أو **☁️ Puter AI (GPT-4o / Claude)** من الشريط فوق — أو قولي «حول الملف لـ PDF»!`
        : `Received your attachments 📎:\n${summaryList}\n\nSwitch to **⚡ Free GPT** or **☁️ Puter AI (GPT-4o / Claude)** above for deep visual/code analysis — or ask "Convert to PDF"!`,
      actions,
      pending,
    }
  }

  // ---- Mobile Device Actions (Instant Local Fallback for Call / Email / Cache / Device Status / WhatsApp / Maps) ----
  const callMatch = text.match(/^(?:اتصل\s*(?:بـ?|على)?|كلم|رن\s*على|call|dial)\s+(.+)$/i)
  if (callMatch) {
    const target = callMatch[1].trim()
    const outcome = await run('call_phone', { target })
    if (outcome.status === 'done') {
      return {
        reply: outcome.record.ok ? `📞 ${outcome.record.summary}` : `⚠️ ${outcome.record.summary}`,
        actions,
        pending,
        usedModel: 'local-smart',
      }
    }
  }

  if (/(?:راجع|افتح|شوف)\s*(?:ايميلات|إيميلات|الايميل|الإيميل|جيميل|البريد)|(?:check|open)\s+(?:my\s+)?(?:emails?|gmail|inbox)/i.test(text)) {
    await run('open_email_inbox', {})
    return {
      reply: ar
        ? '📧 فتحتلك تطبيق البريد / Gmail! (لأسباب أمان أندرويد، التطبيقات مش بتقرأ صندوق بريدك في الخلفية بدون ربط OAuth — لكن تقدر تاخد سكرين شوت أو تنسخ أي إيميل هنا وألخصهولك وأكتبلك الرد فوراً!)'
        : '📧 Opened your Email / Gmail inbox! (For OS privacy, apps cannot silently read private Gmail messages — paste or screenshot any email here and I will summarize & draft replies immediately.)',
      actions,
      pending,
      usedModel: 'local-smart',
    }
  }

  if (/(?:نظف|امسح)\s*(?:الكاش|الذاكره|الذاكرة|المساحه|المساحة|الموبيل|الموبايل)|(?:clear|clean)\s*(?:app\s+)?(?:cache|storage)/i.test(text)) {
    const openCleaner = /(?:الموبيل|الموبايل|الجهاز|system|device|storage)/i.test(text)
    const outcome = await run('clear_app_cache', { openSystemCleaner: openCleaner })
    const summary = outcome.status === 'done' ? outcome.record.summary : ''
    return {
      reply: ar
        ? `🧹 ${summary}\n(تم تنظيف ملفات كاش تطبيق 4uLife بأمان، ولو عايز تنظيف كامل للجهاز افتح مدير التخزين من إعدادات الموبايل.)`
        : `🧹 ${summary}`,
      actions,
      pending,
      usedModel: 'local-smart',
    }
  }

  if (/(?:شغل|افتح|طفي|اقفل)\s*(?:الكشاف|الفلاش|الضوء)|(?:turn\s+(?:on|off)|toggle)\s+(?:the\s+)?(?:flashlight|torch)/i.test(text)) {
    const off = /(?:طفي|اقفل|off)/i.test(text)
    const on = /(?:شغل|افتح|on)/i.test(text)
    const outcome = await run('toggle_flashlight', on && !off ? { enabled: true } : off && !on ? { enabled: false } : {})
    const summary = outcome.status === 'done' ? outcome.record.summary : ''
    return { reply: summary, actions, pending, usedModel: 'local-smart' }
  }

  const volMatch = text.match(/(?:الصوت|فوليوم|volume)\s*(?:على|لـ?|to)?\s*(\d{1,3})%?/i)
  if (volMatch) {
    const levelPercent = Math.min(100, Math.max(0, Number(volMatch[1])))
    const outcome = await run('set_volume', { stream: 'media', levelPercent })
    const summary = outcome.status === 'done' ? outcome.record.summary : ''
    return { reply: summary, actions, pending, usedModel: 'local-smart' }
  }

  if (/(?:تقرير|احصائيات|إحصائيات)\s*(?:شامل|اسبوعي|أسبوعي|شهري|يومي|ادائي|أدائي|التطبيق)?|(?:generate|show)\s+(?:a\s+)?(?:full|weekly|monthly|daily)?\s*report/i.test(text)) {
    const exportPdf = /(?:pdf|بي دي اف)/i.test(text)
    const period = /(?:شهري|monthly)/i.test(text) ? 'monthly' : /(?:يومي|daily)/i.test(text) ? 'daily' : /(?:شامل|full)/i.test(text) ? 'full' : 'weekly'
    const outcome = await run('generate_report', { period, exportPdf })
    const summary = outcome.status === 'done' ? outcome.record.summary : ''
    return { reply: summary, actions, pending, usedModel: 'local-smart' }
  }

  if (/(?:حاله|حالة|مساحه|مساحة|بطاريه|بطارية)\s*(?:الموبيل|الموبايل|الجهاز|التليفون)|(?:device|phone|battery|storage)\s+status/i.test(text)) {
    const outcome = await run('get_device_status', {})
    const summary = outcome.status === 'done' ? outcome.record.summary : ''
    return {
      reply: `📱 ${summary}`,
      actions,
      pending,
      usedModel: 'local-smart',
    }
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
  attachments: AiAttachment[] = [],
  options: AgentTurnOptions = {},
): Promise<AgentTurnResult> {
  // Custom user-taught skills ("لما أقولك X اعمل Y") & explicit inline training execute immediately!
  const trimmed = userText.trim()
  const isExplicitTrain = /^(?:لما\s+(?:اقولك|أقولك|اكتبلك|أكتبلك)|when\s+i\s+say|اتعلم|تعلّم|تعلم|افتكر|تذكر|احفظ المعلومة|احفظ المعلومه|احفظ عني|سجل في ذاكرتك|سجل عندك|remember\s+that|memorize\s+that)/i.test(trimmed)
  if (matchTrainedSkill(trimmed) || isExplicitTrain) {
    return runLocalCommandTurn(userText, navigate, attachments)
  }
  const config = loadAiConfig()
  if (!hasRemoteAiKey(config)) {
    return runLocalCommandTurn(userText, navigate, attachments)
  }
  if (config.provider === 'cloud') {
    return runCloudGatewayTurn(config, history, userText, navigate, attachments, Boolean(options.webSearchMode))
  }
  if (config.provider === 'wllama') {
    return runWllamaTurn(config, history, userText, navigate, attachments)
  }
  if (config.provider === 'pollinations') {
    return runPollinationsTurn(config, history, userText, navigate, attachments)
  }
  if (config.provider === 'puter') {
    return runPuterTurn(config, history, userText, navigate, attachments)
  }
  if (config.provider === 'webllm') {
    return runWebLlmTurn(config, history, userText, navigate, attachments)
  }
  if (config.provider === 'gemini') {
    return runGeminiTurn(config, history, userText, navigate, attachments)
  }
  return runOpenAiTurn(config, history, userText, navigate, attachments)
}

export async function confirmPendingAiAction(
  pending: PendingToolConfirmation,
  navigate?: (path: string) => void,
): Promise<ToolExecutionRecord> {
  const outcome = await executeAgentTool(pending.tool, pending.args, { navigate, confirmed: true })
  if (outcome.status === 'done') return outcome.record
  return { tool: pending.tool, ok: false, summary: 'Confirmation failed.' }
}
