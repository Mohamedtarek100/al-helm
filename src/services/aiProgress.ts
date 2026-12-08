/**
 * Live AI Agent Activity Bus.
 *
 * Every tool execution (web search, URL reading, code runs, PDF generation, mobile actions,
 * analytics, task edits…) and every model "thinking" round emits a progress event here so the
 * AI Studio can render a live, ChatGPT/Gemini-style activity timeline while the agent works.
 */

export type AgentProgressStatus = 'running' | 'done' | 'error'

export interface AgentProgressEvent {
  id: string
  kind: 'thinking' | 'tool'
  tool?: string
  label: string
  detail?: string
  status: AgentProgressStatus
  at: number
}

type Listener = (event: AgentProgressEvent) => void

const listeners = new Set<Listener>()

export function subscribeAgentProgress(listener: Listener): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function emitAgentProgress(event: Omit<AgentProgressEvent, 'at'>): void {
  const full: AgentProgressEvent = { ...event, at: Date.now() }
  for (const l of listeners) {
    try { l(full) } catch { /* listener errors never break the agent */ }
  }
}

/** Current UI context (route the user is viewing) so the AI always knows where the user is. */
let uiContext: { route: string; routeLabel?: string } = { route: '/' }

export function setAgentUiContext(next: { route: string; routeLabel?: string }): void {
  uiContext = next
}

export function getAgentUiContext(): { route: string; routeLabel?: string } {
  return uiContext
}

function shorten(value: unknown, max = 60): string {
  const s = typeof value === 'string' ? value : value === undefined || value === null ? '' : JSON.stringify(value)
  return s.length > max ? `${s.slice(0, max)}…` : s
}

/** Human-friendly bilingual label for a tool call, shown in the live activity timeline. */
export function describeToolCall(tool: string, args: Record<string, unknown>, ar: boolean): string {
  const q = shorten(args.query ?? args.title ?? args.target ?? args.app ?? args.url ?? '')
  const map: Record<string, [string, string]> = {
    web_search: [`Searching the web for “${q}”`, `بيبحث على الإنترنت عن «${q}»`],
    read_url: [`Reading ${hostOf(String(args.url ?? ''))}`, `بيقرأ ${hostOf(String(args.url ?? ''))}`],
    run_code: [`Running ${String(args.language ?? 'code')} code`, `بيشغّل كود ${String(args.language ?? '')}`],
    search_app: [`Searching your app data for “${q}”`, `بيبحث في بيانات التطبيق عن «${q}»`],
    get_full_snapshot: ['Reading your full app data', 'بيقرأ كل بيانات التطبيق'],
    get_app_summary: ['Reading app state', 'بيقرأ حالة التطبيق'],
    generate_report: ['Building analytics report', 'بيجهّز تقرير وإحصائيات'],
    analyze_productivity: ['Analyzing productivity', 'بيحلل الإنتاجية'],
    plan_my_day: ['Planning your day', 'بيخطط يومك'],
    generate_pdf: [`Generating PDF “${q}”`, `بيعمل PDF «${q}»`],
    generate_file: ['Generating file', 'بيعمل ملف'],
    create_task: [`Creating task “${q}”`, `بيضيف مهمة «${q}»`],
    complete_task: ['Updating task', 'بيحدّث المهمة'],
    call_phone: [`Calling ${q}`, `بيتصل بـ ${q}`],
    search_contacts: [`Searching contacts for “${q}”`, `بيدوّر في الأسماء على «${q}»`],
    send_whatsapp: ['Opening WhatsApp', 'بيفتح واتساب'],
    send_sms: ['Opening SMS', 'بيفتح الرسائل'],
    compose_email: ['Drafting email', 'بيجهّز إيميل'],
    open_email_inbox: ['Opening email inbox', 'بيفتح الإيميل'],
    set_native_alarm: ['Setting phone alarm', 'بيظبط منبه الموبايل'],
    set_timer: ['Starting phone timer', 'بيشغّل مؤقت الموبايل'],
    toggle_flashlight: ['Toggling flashlight', 'بيشغّل/يطفي الكشاف'],
    set_volume: ['Adjusting volume', 'بيظبط الصوت'],
    vibrate_device: ['Vibrating phone', 'بيهزّ الموبايل'],
    launch_app: [`Launching ${q}`, `بيفتح ${q}`],
    list_installed_apps: ['Listing installed apps', 'بيعرض التطبيقات المثبتة'],
    open_url: [`Opening ${hostOf(String(args.url ?? ''))}`, `بيفتح ${hostOf(String(args.url ?? ''))}`],
    share_text: ['Opening share sheet', 'بيفتح المشاركة'],
    copy_to_clipboard: ['Copying to clipboard', 'بينسخ للحافظة'],
    add_calendar_event: [`Adding calendar event “${q}”`, `بيضيف حدث للتقويم «${q}»`],
    get_device_status: ['Checking phone status', 'بيفحص حالة الموبايل'],
    clear_app_cache: ['Cleaning app cache', 'بينظف الكاش'],
    open_mobile_app: [`Opening ${q}`, `بيفتح ${q}`],
    open_maps: [`Opening maps: ${q}`, `بيفتح الخرائط: ${q}`],
    navigate_to: ['Navigating', 'بينقلك للصفحة'],
    github_read_file: ['Reading GitHub file', 'بيقرأ ملف من GitHub'],
    github_list_files: ['Listing GitHub files', 'بيعرض ملفات GitHub'],
    train_ai_memory: ['Saving to memory', 'بيحفظ في الذاكرة'],
    search_ai_memory: ['Searching memory', 'بيدوّر في الذاكرة'],
    get_company_overview: ['Analyzing your company KPIs & OKRs', 'بيحلل بيانات وأهداف شركتك'],
    update_company_profile: ['Updating company profile', 'بيحدّث بيانات شركتك'],
    add_company_okr: [`Adding company OKR “${q}”`, `بيضيف هدف استراتيجي «${q}»`],
    update_company_okr_progress: ['Updating OKR progress', 'بيحدّث تقدم هدف الشركة'],
    add_company_project: [`Adding project “${q}”`, `بيضيف مشروع «${q}» للشركة`],
    add_company_transaction: ['Recording company transaction', 'بيسجّل معاملة مالية للشركة'],
    bulk_delete_tasks: ['Deleting matching tasks in bulk', 'بيمسح المهام المطلوبة دفعة واحدة'],
    bulk_complete_tasks: ['Updating multiple tasks', 'بيحدّث حالة المهام دفعة واحدة'],
    bulk_update_tasks: ['Rescheduling / updating tasks', 'بيعدّل المهام دفعة واحدة'],
    bulk_delete_items: ['Clearing selected app items', 'بيمسح العناصر المطلوبة دفعة واحدة'],
    generate_image: [`Generating AI image “${q}”`, `بيولّد صورة بالذكاء الاصطناعي «${q}»`],
    edit_image: [`Editing image: “${q}”`, `بيعدّل الصورة: «${q}»`],
    deep_research: [`Running multi-wave Deep Research on “${q}”`, `بيجري بحثاً عميقاً متعدد المراحل عن «${q}»`],
    create_whiteboard_diagram: [`Building Smart Whiteboard “${q}”`, `بيبني سبورة ذكية «${q}»`],
    github_search_code: [`Searching app codebase for “${q}”`, `بيبحث في كود التطبيق عن «${q}»`],
    github_patch_file: ['Preparing visual code diff for approval', 'بيجهّز تعديل الكود والـ Diff لموافقتك'],
    github_create_pr: ['Preparing GitHub Pull Request', 'بيجهّز Pull Request على GitHub'],
    get_connected_apps_status: ['Checking connected accounts', 'بيفحص الحسابات المربوطة'],
    gmail_list_emails: ['Reading Gmail inbox', 'بيقرأ رسائل Gmail'],
    gmail_read_email: ['Reading full Gmail message', 'بيفتح رسالة Gmail'],
    gmail_send_email: ['Preparing Gmail email', 'بيجهّز إرسال إيميل عبر Gmail'],
    gmail_manage_email: ['Organizing Gmail message', 'بينظّم رسالة Gmail'],
    outlook_list_emails: ['Reading Outlook inbox', 'بيقرأ رسائل Outlook'],
    outlook_send_email: ['Preparing Outlook email', 'بيجهّز إرسال إيميل عبر Outlook'],
    outlook_list_calendar: ['Reading Outlook calendar', 'بيقرأ تقويم Outlook'],
    whatsapp_send_direct: ['Preparing WhatsApp message', 'بيجهّز إرسال رسالة واتساب'],
    facebook_list_posts: ['Reading Facebook posts', 'بيقرأ منشورات فيسبوك'],
    facebook_publish_post: ['Preparing Facebook post', 'بيجهّز نشر بوست على فيسبوك'],
    read_mobile_notifications: ['Reading live mobile notifications', 'بيقرأ إشعارات ورسائل الموبايل'],
    reply_mobile_notification: ['Sending Android Direct Reply', 'بيبعت رد مباشر عبر الموبايل'],
    control_media_playback: ['Controlling phone media playback', 'بيتحكم في تشغيل الوسائط'],
  }
  const entry = map[tool]
  if (entry) return ar ? entry[1] : entry[0]
  const pretty = tool.replace(/_/g, ' ')
  return ar ? `بينفّذ ${pretty}` : `Running ${pretty}`
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url.slice(0, 40)
  }
}
