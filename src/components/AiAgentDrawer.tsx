import { useCallback, useEffect, useMemo, useRef, useState, type ClipboardEvent, type DragEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from './Button'
import { CloseIcon, CogIcon, MenuIcon, PlusIcon, SparkIcon, TrashIcon } from './icons'
import { AiSettingsCard } from './AiSettingsCard'
import { AiChatMarkdown } from './AiChatMarkdown'
import { AiTrainingPanel } from './AiTrainingPanel'
import { PdfViewerModal, type PdfViewerDocument } from './PdfViewerModal'
import { ProgressBar } from './Display'
import { useI18n } from '../i18n/useI18n'
import { useSettings } from '../services/store'
import {
  CLOUD_MODEL_OPTIONS,
  hasRemoteAiKey,
  loadAiConfig,
  saveAiConfig,
  subscribeAiConfig,
  type AiProvider,
} from '../services/aiConfig'
import { getWebLlmProgress, subscribeWebLlmProgress } from '../services/webLlmEngine'
import { getWllamaProgress, subscribeWllamaProgress } from '../services/wllamaEngine'
import { signInPuterInteractive } from '../services/puterEngine'
import { addBrainQa, getBrainStats, subscribeAiBrain } from '../services/aiMemory'
import { processUploadedFile, type AiAttachment } from '../services/aiAttachments'
import { buildSandboxedHtmlDoc } from '../services/appLivePatch'
import {
  downloadArtifact,
  generatePdfArtifact,
  openPrintablePdfSheet,
  shareOrDownloadArtifact,
  type AiGeneratedArtifact,
} from '../services/pdfGenerator'
import {
  checkCloudGatewayStatus,
  confirmPendingAiAction,
  runAiAgentTurn,
  type AiChatMessage,
} from '../services/aiAgent'
import {
  createNewConversation,
  deleteConversationById,
  filterConversations,
  loadConversationsState,
  renameConversationById,
  selectActiveConversation,
  togglePinConversationById,
  updateConversationMessages,
  type AiConversation,
} from '../services/aiConversations'
import { AI_TOOL_DEFS, type PendingToolConfirmation } from '../services/aiTools'

function speakText(text: string) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return
  try {
    window.speechSynthesis.cancel()
    const clean = text.replace(/[`*_#•✓✕]/g, '').slice(0, 600)
    const utter = new SpeechSynthesisUtterance(clean)
    utter.lang = /[\u0600-\u06FF]/.test(clean) ? 'ar-EG' : 'en-US'
    utter.rate = 1.05
    window.speechSynthesis.speak(utter)
  } catch { /* ignore */ }
}

interface SpeechRecognitionLike {
  lang: string
  interimResults: boolean
  maxAlternatives: number
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null
  onerror: (() => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
}

function getSpeechCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike
    webkitSpeechRecognition?: new () => SpeechRecognitionLike
  }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}

function formatModelBadge(model?: string, provider?: string): string {
  if (!model) return ''
  if (model === 'gemini-4-hydrogen') return '💎 Gemini 4'
  if (model === 'gemma-4-31b-it') return '🌟 Gemma 4 31B'
  if (model === 'gemma-4-26b-a4b-it') return '⚡ Gemma 4 26B'
  if (model.startsWith('gemini-')) return `⚡ ${model.replace('gemini-', 'Gemini ').replace('-preview', '')}`
  if (model === 'openai/gpt-oss-120b') return '🚀 Groq 120B'
  if (model === 'qwen/qwen3.8-27b') return '🧠 Qwen 3.8 27B'
  if (model === 'openai/gpt-oss-20b') return '⚡ Groq 20B'
  if (model === 'allam-2-7b') return '🇸🇦 ALLaM 2'
  if (model === 'local-smart') return '⚙️ Instant'
  return provider ? `${provider} · ${model}` : model
}

function ArtifactDownloadCard({
  artifact,
  en,
  onOpenViewer,
}: {
  artifact: AiGeneratedArtifact
  en: boolean
  onOpenViewer: (doc: PdfViewerDocument) => void
}) {
  const [status, setStatus] = useState('')
  const kb = Math.max(1, Math.round(artifact.sizeBytes / 1024))
  const icon = artifact.kind === 'pdf' ? '📄' : artifact.kind === 'code' ? '💻' : '📝'

  return (
    <div className="ai-artifact-card">
      <div className="ai-artifact-card__meta">
        <span className="ai-artifact-card__icon" aria-hidden="true">{icon}</span>
        <div style={{ minWidth: 0 }}>
          <div className="ai-artifact-card__name">{artifact.filename}</div>
          <div className="t-xs t-muted">
            {artifact.kind.toUpperCase()}
            {artifact.pageCount ? ` · ${artifact.pageCount} ${en ? (artifact.pageCount === 1 ? 'page' : 'pages') : 'صفحة'}` : ''}
            {` · ${kb} KB`}
          </div>
        </div>
      </div>
      <div className="ai-artifact-card__actions">
        {artifact.kind === 'pdf' && (
          <button
            type="button"
            className="ai-code-btn ai-code-btn--run"
            onClick={() => onOpenViewer({
              title: artifact.title,
              filename: artifact.filename,
              sizeBytes: artifact.sizeBytes,
              previewPages: artifact.previewPages,
              sourceMarkdown: artifact.sourceMarkdown,
              artifact,
            })}
          >
            👁 {en ? 'Open in App' : 'فتح داخل التطبيق'}
          </button>
        )}
        <button
          type="button"
          className={`ai-code-btn ${artifact.kind !== 'pdf' ? 'ai-code-btn--run' : ''}`}
          onClick={() => {
            const ok = downloadArtifact(artifact)
            setStatus(ok ? (en ? 'Downloaded ✓' : 'تم التحميل ✓') : (en ? 'Unavailable' : 'غير متاح'))
          }}
        >
          {en ? '⬇ Download' : '⬇ تحميل'}
        </button>
        <button
          type="button"
          className="ai-code-btn"
          onClick={() => {
            void shareOrDownloadArtifact(artifact).then((res) => {
              setStatus(res === 'shared' ? (en ? 'Shared ✓' : 'تمت المشاركة ✓') : res === 'downloaded' ? (en ? 'Saved ✓' : 'تم الحفظ ✓') : '')
            })
          }}
        >
          {en ? '📤 Share' : '📤 مشاركة'}
        </button>
        {artifact.kind === 'pdf' && (
          <button
            type="button"
            className="ai-code-btn"
            onClick={() => openPrintablePdfSheet(artifact)}
          >
            {en ? '🖨 Print' : '🖨 طباعة'}
          </button>
        )}
      </div>
      {status && <span className="t-xs" style={{ color: 'var(--clay)', fontWeight: 700 }}>{status}</span>}
    </div>
  )
}

interface PromptLibraryItem {
  category: 'pdf' | 'study' | 'code' | 'mobile' | 'train'
  icon: string
  labelEn: string
  labelAr: string
  promptEn: string
  promptAr: string
  csOnly?: boolean
}

const PROMPT_LIBRARY: PromptLibraryItem[] = [
  {
    category: 'pdf',
    icon: '📄',
    labelEn: 'Study Plan PDF',
    labelAr: 'خطة مذاكرة PDF',
    promptEn: 'Generate a professional PDF study plan for this week with a schedule table and daily goals',
    promptAr: 'اعملي ملف PDF احترافي بخطة مذاكرة منظمة لهذا الأسبوع مع جدول وأهداف يومية',
  },
  {
    category: 'study',
    icon: '🗓️',
    labelEn: 'Auto-Plan My Day',
    labelAr: 'خطط يومي تلقائياً',
    promptEn: 'Analyze my tasks and plan my day automatically with priorities and focus blocks',
    promptAr: 'حلل مهامي وخطط يومي تلقائياً بالأولويات وجلسات التركيز',
  },
  {
    category: 'study',
    icon: '📊',
    labelEn: 'Productivity Report',
    labelAr: 'تقرير أدائي وإنجازي',
    promptEn: 'Analyze my productivity & execution score and tell me what to improve today',
    promptAr: 'حلل أدائي ومؤشر إنجازي الآن وقولي أركز على إيه النهارده',
  },
  {
    category: 'code',
    icon: '💻',
    labelEn: 'Algorithm + Complexity',
    labelAr: 'كود خوارزمية + Big-O',
    promptEn: 'Write clean TypeScript & Python code for Dijkstra shortest path with time/space complexity table',
    promptAr: 'اكتب كود احترافي لخوارزمية Dijkstra بالـ Python مع جدول تحليل التعقيد الزمني والمكاني',
    csOnly: true,
  },
  {
    category: 'code',
    icon: '⚡',
    labelEn: 'Live Dashboard Widget',
    labelAr: 'برمجة أداة حية للرئيسية',
    promptEn: 'Build an interactive Pomodoro + Code Complexity quick card widget for my Home dashboard',
    promptAr: 'برمجلي أداة تفاعلية احترافية للعد التنازلي والإنتاجية وحطها في الصفحة الرئيسية',
    csOnly: true,
  },
  {
    category: 'mobile',
    icon: '📱',
    labelEn: 'Phone Health & Storage',
    labelAr: 'فحص مساحة وبطارية الموبايل',
    promptEn: 'Check my phone storage, app cache size, and battery status right now',
    promptAr: 'افحص حالة الموبايل ومساحة التخزين والكاش والبطارية دلوقتي',
  },
  {
    category: 'mobile',
    icon: '📧',
    labelEn: 'Open Email & Draft Reply',
    labelAr: 'مراجعة وفتح الإيميل',
    promptEn: 'Open my Gmail inbox so I can review my emails',
    promptAr: 'افتح الإيميل بتاعي عشان أراجع رسايلي',
  },
  {
    category: 'mobile',
    icon: '🧹',
    labelEn: 'Clean App Cache',
    labelAr: 'تنظيف كاش التطبيق',
    promptEn: 'Clear 4uLife app cache to free storage space',
    promptAr: 'نظف كاش التطبيق لتوفير مساحة على الموبايل',
  },
  {
    category: 'train',
    icon: '🧠',
    labelEn: 'Teach My Preferences',
    labelAr: 'درّب الـ AI على أسلوبي',
    promptEn: 'Remember that I prefer concise, structured answers with practical examples',
    promptAr: 'اتعلم إني بحب الردود المنظمة والسريعة بالعامية المصرية مع أمثلة عملية',
  },
]

export function AiAgentDrawer({
  open,
  onClose,
  queuedPrompt,
  onConsumeQueuedPrompt,
}: {
  open: boolean
  onClose: () => void
  queuedPrompt?: string | null
  onConsumeQueuedPrompt?: () => void
}) {
  const { t, language } = useI18n()
  const en = language === 'en'
  const settings = useSettings()
  const isCs = settings.workspaceTheme === 'cs'
  const isDark = settings.theme === 'dark'
  const navigate = useNavigate()

  const defaultChatTitle = en ? 'New Chat' : 'محادثة جديدة'
  const [convState, setConvState] = useState<{ activeId: string; conversations: AiConversation[] }>(() =>
    loadConversationsState(defaultChatTitle),
  )
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [modelMenuOpen, setModelMenuOpen] = useState(false)
  const [promptLibOpen, setPromptLibOpen] = useState(false)
  const [chatSearch, setChatSearch] = useState('')
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameDraft, setRenameDraft] = useState('')
  const [viewerDoc, setViewerDoc] = useState<PdfViewerDocument | null>(null)

  const [config, setConfig] = useState(loadAiConfig)
  const [webLlmProg, setWebLlmProg] = useState(getWebLlmProgress)
  const [wllamaProg, setWllamaProg] = useState(getWllamaProgress)
  const [brainStats, setBrainStats] = useState(getBrainStats)
  const [showConfig, setShowConfig] = useState(false)
  const [showTrain, setShowTrain] = useState(false)
  const [teachingMsgId, setTeachingMsgId] = useState<string | null>(null)
  const [teachAnswer, setTeachAnswer] = useState('')
  const [taughtIds, setTaughtIds] = useState<Record<string, boolean>>({})
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [input, setInput] = useState('')
  const [pendingAttachments, setPendingAttachments] = useState<AiAttachment[]>([])
  const [attaching, setAttaching] = useState(false)
  const [dragActive, setDragActive] = useState(false)
  const [busy, setBusy] = useState(false)
  const [listening, setListening] = useState(false)
  const [liveCloudModels, setLiveCloudModels] = useState<string[]>([])

  const listRef = useRef<HTMLDivElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const imageInputRef = useRef<HTMLInputElement>(null)
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null)
  const speechSupported = Boolean(getSpeechCtor())

  const activeConv = useMemo(
    () => convState.conversations.find((c) => c.id === convState.activeId) ?? convState.conversations[0],
    [convState],
  )
  const messages = useMemo(() => activeConv?.messages ?? [], [activeConv])
  const filteredConvs = useMemo(
    () => filterConversations(convState.conversations, chatSearch),
    [convState.conversations, chatSearch],
  )

  const setActiveMessages = useCallback((updater: (prev: AiChatMessage[]) => AiChatMessage[]) => {
    setConvState((prev) => {
      const target = prev.conversations.find((c) => c.id === prev.activeId) ?? prev.conversations[0]
      if (!target) return prev
      const nextMsgs = updater(target.messages)
      const nextConvs = updateConversationMessages(prev.conversations, target.id, nextMsgs, defaultChatTitle)
      return { activeId: target.id, conversations: nextConvs }
    })
  }, [defaultChatTitle])

  useEffect(() => subscribeAiConfig(() => setConfig(loadAiConfig())), [])
  useEffect(() => subscribeWebLlmProgress(() => setWebLlmProg(getWebLlmProgress())), [])
  useEffect(() => subscribeWllamaProgress(() => setWllamaProg(getWllamaProgress())), [])
  useEffect(() => subscribeAiBrain(() => setBrainStats(getBrainStats())), [])

  useEffect(() => {
    if (!open) return
    let mounted = true
    void checkCloudGatewayStatus().then((res) => {
      if (mounted && res.failoverModels.length > 0) setLiveCloudModels(res.failoverModels)
    })
    return () => { mounted = false }
  }, [open])

  useEffect(() => {
    if (!open) {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel()
      setModelMenuOpen(false)
      return
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (viewerDoc) setViewerDoc(null)
        else if (modelMenuOpen) setModelMenuOpen(false)
        else if (promptLibOpen) setPromptLibOpen(false)
        else onClose()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose, viewerDoc, modelMenuOpen, promptLibOpen])

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight
  }, [messages, busy, open, convState.activeId])

  const handleFilesSelected = useCallback(async (fileList: FileList | File[] | null) => {
    if (!fileList || fileList.length === 0) return
    const files = Array.from(fileList).slice(0, 4)
    setAttaching(true)
    try {
      const processed: AiAttachment[] = []
      for (const f of files) {
        try {
          processed.push(await processUploadedFile(f))
        } catch { /* skip unreadable file */ }
      }
      if (processed.length > 0) {
        setPendingAttachments((prev) => [...prev, ...processed].slice(0, 5))
      }
    } finally {
      setAttaching(false)
    }
  }, [])

  const handlePaste = useCallback((e: ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items
    if (!items) return
    const files: File[] = []
    for (let i = 0; i < items.length; i += 1) {
      if (items[i].kind === 'file') {
        const f = items[i].getAsFile()
        if (f) files.push(f)
      }
    }
    if (files.length > 0) {
      e.preventDefault()
      void handleFilesSelected(files)
    }
  }, [handleFilesSelected])

  const handleDrop = useCallback((e: DragEvent<HTMLElement>) => {
    e.preventDefault()
    setDragActive(false)
    if (e.dataTransfer?.files?.length) {
      void handleFilesSelected(e.dataTransfer.files)
    }
  }, [handleFilesSelected])

  const send = useCallback(async (textOverride?: string) => {
    const prompt = (textOverride ?? input).trim()
    const attached = textOverride ? [] : pendingAttachments
    if ((!prompt && attached.length === 0) || busy) return
    setInput('')
    setPromptLibOpen(false)
    setModelMenuOpen(false)
    if (!textOverride) setPendingAttachments([])

    const displayPrompt = prompt || (en ? 'Analyze the attached file(s).' : 'حلل الملفات أو الصور المرفقة.')
    const userMsg: AiChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      content: displayPrompt,
      attachments: attached.length > 0 ? attached : undefined,
      at: new Date().toISOString(),
    }
    const snapshotHistory = messages
    setActiveMessages((prev) => [...prev, userMsg])
    setBusy(true)
    try {
      const result = await runAiAgentTurn(snapshotHistory, displayPrompt, (path) => navigate(path), attached)
      setActiveMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          content: result.reply,
          actions: result.actions,
          pending: result.pending,
          puterAuthNeeded: result.puterAuthNeeded,
          usedModel: result.usedModel,
          usedProvider: result.usedProvider,
          at: new Date().toISOString(),
        },
      ])
      if (loadAiConfig().voiceReply && result.reply) {
        speakText(result.reply)
      }
    } catch (error) {
      setActiveMessages((prev) => [
        ...prev,
        {
          id: `e_${Date.now()}`,
          role: 'assistant',
          content: error instanceof Error ? error.message : t('retry'),
          at: new Date().toISOString(),
        },
      ])
    } finally {
      setBusy(false)
    }
  }, [busy, en, input, messages, navigate, pendingAttachments, setActiveMessages, t])

  useEffect(() => {
    if (!open || !queuedPrompt || busy) return
    const text = queuedPrompt
    const timer = window.setTimeout(() => {
      onConsumeQueuedPrompt?.()
      void send(text)
    }, 0)
    return () => window.clearTimeout(timer)
  }, [open, queuedPrompt, busy, onConsumeQueuedPrompt, send])

  const toggleVoice = () => {
    if (listening) {
      recognitionRef.current?.stop()
      setListening(false)
      return
    }
    const Ctor = getSpeechCtor()
    if (!Ctor) return
    try {
      const rec = new Ctor()
      rec.lang = en ? 'en-US' : 'ar-EG'
      rec.interimResults = false
      rec.maxAlternatives = 1
      rec.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript?.trim()
        if (transcript) setInput((prev) => (prev ? `${prev} ${transcript}` : transcript))
      }
      rec.onerror = () => setListening(false)
      rec.onend = () => setListening(false)
      recognitionRef.current = rec
      setListening(true)
      rec.start()
    } catch {
      setListening(false)
    }
  }

  const mergedCloudOptions = useMemo(() => {
    const knownIds = new Set(CLOUD_MODEL_OPTIONS.map((m) => m.id))
    const extras = liveCloudModels
      .filter((id) => !knownIds.has(id))
      .map((id) => ({
        id,
        labelEn: id,
        labelAr: id,
        badge: 'LIVE',
        tier: id.startsWith('gemini') || id.startsWith('gemma') ? ('gemini' as const) : ('groq' as const),
        supportsVision: id.startsWith('gemini'),
      }))
    return [...CLOUD_MODEL_OPTIONS, ...extras]
  }, [liveCloudModels])

  if (!open) return null

  const totalLiveCloudCount = Math.max(mergedCloudOptions.length - 1, liveCloudModels.length)
  const activeCloudOption = mergedCloudOptions.find((m) => m.id === config.model) ?? mergedCloudOptions[0]
  const currentModelPill = config.provider === 'cloud'
    ? (config.model === 'auto-cloud'
        ? (en ? `✨ Auto · ${totalLiveCloudCount} Models` : `✨ تلقائي · ${totalLiveCloudCount} موديل`)
        : (activeCloudOption.tier === 'groq' ? `🚀 ${activeCloudOption.labelEn.replace('Groq ', '')}` : `💎 ${activeCloudOption.labelEn}`))
    : config.provider === 'wllama'
      ? `📱 CPU · ${config.model}`
      : config.provider === 'webllm'
        ? `🖥️ GPU · ${config.model.split('-')[0]}`
        : config.provider === 'local'
          ? (en ? '⚙️ Instant Local' : '⚙️ فوري محلي')
          : `${config.provider.toUpperCase()} · ${config.model}`

  const visiblePrompts = PROMPT_LIBRARY.filter((p) => !p.csOnly || isCs)

  const welcomeCards = isCs
    ? [
        {
          icon: '📄',
          title: en ? 'Generate Pro PDF' : 'إنشاء ملف PDF احترافي',
          prompt: en ? 'Generate a PDF study plan for Algorithms & Data Structures with a weekly schedule table' : 'اعملي ملف PDF احترافي بخطة مذاكرة الخوارزميات وهياكل البيانات مع جدول أسبوعي',
        },
        {
          icon: '💻',
          title: en ? 'Write & Run Code' : 'كتابة وتشغيل الأكواد',
          prompt: en ? 'Write a clean Python Merge Sort with Big-O complexity comparison table' : 'اكتب كود Python نظيف لـ Merge Sort مع جدول مقارنة التعقيد الزمني',
        },
        {
          icon: '📱',
          title: en ? 'Control My Phone' : 'أوامر وتحكم الموبايل',
          prompt: en ? 'Check my phone storage, app cache, and battery status' : 'افحص حالة الموبايل ومساحة التخزين والبطارية دلوقتي',
        },
        {
          icon: '⚡',
          title: en ? 'Analyze & Automate' : 'تحليل أدائي والأتمتة',
          prompt: en ? 'Analyze my productivity & execution score and suggest my top 3 priorities today' : 'حلل أدائي ومؤشر إنجازي وقولي أهم 3 أولويات النهارده',
        },
      ]
    : [
        {
          icon: '📄',
          title: en ? 'Create Study PDF' : 'عمل ملخص PDF منظم',
          prompt: en ? 'Generate a clean PDF summary of my tasks and study plan for this week' : 'اعملي ملف PDF منظم بملخص مهامي وخطة المذاكرة لهذا الأسبوع',
        },
        {
          icon: '✨',
          title: en ? 'Plan My Day' : 'تنظيم يومي بهدوء',
          prompt: en ? 'Plan my day gently based on my tasks and upcoming sessions' : 'نظّمي يومي بهدوء حسب مهامي وجدولي النهارده',
        },
        {
          icon: '🎯',
          title: en ? 'Progress Check' : 'متابعة إنجازي',
          prompt: en ? 'Give me a warm summary of my progress and study streak' : 'قوليلي ملخص لطيف لتقدمي وإنجازي الأسبوع ده',
        },
        {
          icon: '🧠',
          title: en ? 'Teach My Style' : 'علّميني أسلوبي',
          prompt: en ? 'Remember that I love warm, encouraging, well-organized answers' : 'افتكري إني بحب الردود الهادية والمنظمة والمشجعة',
        },
      ]

  const handleConfirm = async (msgId: string, pending: PendingToolConfirmation) => {
    setBusy(true)
    try {
      const record = await confirmPendingAiAction(pending, (path) => navigate(path))
      setActiveMessages((prev) => prev.map((m) => (
        m.id === msgId
          ? {
              ...m,
              pending: null,
              actions: [...(m.actions ?? []), record],
              content: record.ok
                ? (en ? `Executed: ${record.summary}` : `تم التنفيذ: ${record.summary}`)
                : record.summary,
            }
          : m
      )))
    } finally {
      setBusy(false)
    }
  }

  const handleCancelConfirm = (msgId: string) => {
    setActiveMessages((prev) => prev.map((m) => (
      m.id === msgId
        ? { ...m, pending: null, content: en ? 'Action cancelled.' : 'تم إلغاء الإجراء.' }
        : m
    )))
  }

  const handleConnectPuterInline = async (msgId: string) => {
    try {
      const ok = await signInPuterInteractive()
      if (ok) {
        setActiveMessages((prev) => prev.map((m) => (
          m.id === msgId
            ? {
                ...m,
                puterAuthNeeded: false,
                content: en ? 'Connected to Puter AI ✓ Send your message again now!' : 'تم ربط حساب Puter بنجاح ✓ ابعت رسالتك تاني دلوقتي!',
              }
            : m
        )))
      }
    } catch { /* user cancelled popup */ }
  }

  const findPrecedingUserPrompt = (assistantIndex: number): string => {
    for (let i = assistantIndex - 1; i >= 0; i -= 1) {
      if (messages[i]?.role === 'user') return messages[i].content
    }
    return ''
  }

  const handleExportReplyAsPdf = (msg: AiChatMessage) => {
    const title = activeConv?.title && activeConv.title !== defaultChatTitle
      ? activeConv.title
      : (en ? '4uLife AI Document' : 'مستند 4uLife الذكي')
    const artifact = generatePdfArtifact({
      title,
      content: msg.content,
    })
    setViewerDoc({
      title: artifact.title,
      filename: artifact.filename,
      sizeBytes: artifact.sizeBytes,
      previewPages: artifact.previewPages,
      sourceMarkdown: artifact.sourceMarkdown,
      artifact,
    })
  }

  const handleCopyReply = async (msg: AiChatMessage) => {
    try {
      await navigator.clipboard.writeText(msg.content)
      setCopiedId(msg.id)
      window.setTimeout(() => setCopiedId((cur) => (cur === msg.id ? null : cur)), 1600)
    } catch { /* ignore */ }
  }

  const activeDownload = config.provider === 'wllama' && wllamaProg.status === 'loading'
    ? wllamaProg
    : config.provider === 'webllm' && webLlmProg.status === 'loading'
      ? webLlmProg
      : null

  return (
    <div className="ai-drawer-backdrop" role="dialog" aria-modal="true" aria-label={t('aiTitle')} onClick={onClose}>
      <aside
        className={`ai-drawer ai-studio ${expanded ? 'ai-studio--expanded' : ''} ${dragActive ? 'ai-drawer--drag' : ''}`}
        onClick={(e) => e.stopPropagation()}
        onDragOver={(e) => { e.preventDefault(); setDragActive(true) }}
        onDragLeave={() => setDragActive(false)}
        onDrop={handleDrop}
      >
        {/* Collapsible ChatGPT/Gemini Conversations Sidebar */}
        {sidebarOpen && (
          <div className="ai-chats-sidebar" aria-label={en ? 'Conversations' : 'المحادثات'}>
            <div className="ai-chats-sidebar__top">
              <Button
                size="sm"
                variant="primary"
                leadingIcon={<PlusIcon size={14} />}
                onClick={() => {
                  setConvState((prev) => createNewConversation(prev.conversations, defaultChatTitle))
                  setSidebarOpen(false)
                }}
              >
                {en ? 'New Chat' : 'محادثة جديدة'}
              </Button>
              <button
                type="button"
                className="icon-btn icon-btn--ghost"
                aria-label={t('close')}
                onClick={() => setSidebarOpen(false)}
              >
                <CloseIcon size={16} />
              </button>
            </div>

            <div className="ai-chats-sidebar__search">
              <input
                type="search"
                className="input"
                value={chatSearch}
                onChange={(e) => setChatSearch(e.target.value)}
                placeholder={en ? 'Search conversations…' : 'بحث في المحادثات…'}
              />
            </div>

            <div className="ai-chats-list">
              {filteredConvs.map((c) => {
                const isActive = c.id === activeConv?.id
                return (
                  <div
                    key={c.id}
                    className={`ai-chat-item ${isActive ? 'ai-chat-item--active' : ''}`}
                  >
                    {renamingId === c.id ? (
                      <form
                        className="row"
                        style={{ gap: 4, width: '100%' }}
                        onSubmit={(e) => {
                          e.preventDefault()
                          setConvState((prev) => ({
                            ...prev,
                            conversations: renameConversationById(prev.conversations, c.id, renameDraft),
                          }))
                          setRenamingId(null)
                        }}
                      >
                        <input
                          className="input"
                          value={renameDraft}
                          onChange={(e) => setRenameDraft(e.target.value)}
                          autoFocus
                          style={{ padding: '4px 8px', fontSize: 12 }}
                        />
                        <button type="submit" className="ai-code-btn ai-code-btn--run">✓</button>
                      </form>
                    ) : (
                      <>
                        <button
                          type="button"
                          className="ai-chat-item__main"
                          onClick={() => {
                            setConvState((prev) => selectActiveConversation(prev.conversations, c.id))
                            if (!expanded) setSidebarOpen(false)
                          }}
                        >
                          <span className="ai-chat-item__title">
                            {c.pinned ? '📌 ' : ''}{c.title}
                          </span>
                          <span className="ai-chat-item__meta">
                            {c.messages.length} {en ? 'msgs' : 'رسالة'}
                          </span>
                        </button>
                        <div className="ai-chat-item__acts">
                          <button
                            type="button"
                            className="ai-mini-icon"
                            title={c.pinned ? (en ? 'Unpin' : 'فك التثبيت') : (en ? 'Pin' : 'تثبيت')}
                            onClick={() => setConvState((prev) => ({
                              ...prev,
                              conversations: togglePinConversationById(prev.conversations, c.id, prev.activeId),
                            }))}
                          >
                            📌
                          </button>
                          <button
                            type="button"
                            className="ai-mini-icon"
                            title={en ? 'Rename' : 'تسمية'}
                            onClick={() => { setRenamingId(c.id); setRenameDraft(c.title) }}
                          >
                            ✏️
                          </button>
                          <button
                            type="button"
                            className="ai-mini-icon"
                            title={t('delete')}
                            onClick={() => setConvState((prev) => deleteConversationById(prev.conversations, c.id, prev.activeId, defaultChatTitle))}
                          >
                            <TrashIcon size={13} />
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {/* Main Studio Column */}
        <div className="ai-studio__main">
          {/* ChatGPT / Gemini Top Header */}
          <header className="ai-drawer__head ai-studio__head">
            <div className="row" style={{ gap: 6, minWidth: 0 }}>
              <button
                type="button"
                className={`icon-btn icon-btn--ghost ${sidebarOpen ? 'ai-icon-active' : ''}`}
                aria-label={en ? 'Conversations history' : 'سجل المحادثات'}
                title={en ? `Chats (${convState.conversations.length})` : `المحادثات (${convState.conversations.length})`}
                onClick={() => setSidebarOpen((v) => !v)}
              >
                <MenuIcon size={18} />
              </button>

              <div className="ai-model-picker-wrap">
                <button
                  type="button"
                  className="ai-model-selector"
                  aria-expanded={modelMenuOpen}
                  onClick={() => { setModelMenuOpen((v) => !v); setShowConfig(false); setShowTrain(false) }}
                >
                  <span className="ai-drawer__mode-dot" aria-hidden="true" />
                  <span className="ai-model-selector__label">{currentModelPill}</span>
                  <span className="ai-model-selector__caret" aria-hidden="true">▾</span>
                </button>

                {modelMenuOpen && (
                  <div className="ai-model-menu" role="menu" aria-label={en ? 'Select AI model' : 'اختر الموديل'}>
                    <div className="ai-model-menu__group">{en ? `☁️ Cloud AI (Auto ${totalLiveCloudCount} Models · 33K+/day)` : `☁️ السحابي (تلقائي ${totalLiveCloudCount} موديل · 33K+/يوم)`}</div>
                    {mergedCloudOptions.map((opt) => {
                      const active = config.provider === 'cloud' && config.model === opt.id
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          role="menuitemradio"
                          aria-checked={active}
                          className={`ai-model-option ${active ? 'ai-model-option--active' : ''}`}
                          onClick={() => {
                            saveAiConfig({ provider: 'cloud', model: opt.id })
                            setModelMenuOpen(false)
                          }}
                        >
                          <span>{en ? opt.labelEn : opt.labelAr}</span>
                          <span className="ai-model-option__badge">{opt.badge}</span>
                        </button>
                      )
                    })}

                    <div className="ai-model-menu__group">{en ? '📱 Offline & Local Engines' : '📱 محركات أوفلاين ومحلية'}</div>
                    {([
                      { id: 'wllama', label: en ? '📱 Local CPU LLM (Qwen2.5 Offline)' : '📱 موديل CPU أوفلاين (Qwen2.5)', badge: 'OFFLINE' },
                      { id: 'webllm', label: en ? '🖥️ Local WebGPU LLM (Desktop)' : '🖥️ موديل GPU محلي', badge: 'GPU' },
                      { id: 'local', label: en ? `⚙️ Instant Local (${AI_TOOL_DEFS.length} Tools)` : `⚙️ فوري محلي (${AI_TOOL_DEFS.length} أداة)`, badge: '0ms' },
                    ] as Array<{ id: AiProvider; label: string; badge: string }>).map((eng) => {
                      const active = config.provider === eng.id
                      return (
                        <button
                          key={eng.id}
                          type="button"
                          role="menuitemradio"
                          aria-checked={active}
                          className={`ai-model-option ${active ? 'ai-model-option--active' : ''}`}
                          onClick={() => {
                            saveAiConfig({ provider: eng.id })
                            setModelMenuOpen(false)
                          }}
                        >
                          <span>{eng.label}</span>
                          <span className="ai-model-option__badge">{eng.badge}</span>
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
            </div>

            <div className="row" style={{ gap: 2, flexShrink: 0 }}>
              <button
                type="button"
                className="icon-btn icon-btn--ghost"
                aria-label={en ? 'New Chat' : 'محادثة جديدة'}
                title={en ? 'New Chat' : 'محادثة جديدة'}
                onClick={() => setConvState((prev) => createNewConversation(prev.conversations, defaultChatTitle))}
              >
                <PlusIcon size={18} />
              </button>
              <button
                type="button"
                className={`icon-btn icon-btn--ghost ${showTrain ? 'ai-icon-active' : ''}`}
                aria-label={en ? 'Train Personal AI Brain' : 'درّب ذاكرة الـ AI'}
                title={en ? `Train Brain (${brainStats.total})` : `تدريب الذاكرة (${brainStats.total})`}
                onClick={() => { setShowTrain((v) => !v); setShowConfig(false); setModelMenuOpen(false) }}
              >
                🧠
              </button>
              <button
                type="button"
                className="icon-btn icon-btn--ghost ai-expand-btn"
                aria-label={expanded ? (en ? 'Compact drawer' : 'تصغير النافذة') : (en ? 'Expand full screen' : 'ملء الشاشة')}
                title={expanded ? (en ? 'Compact' : 'تصغير') : (en ? 'Full Screen Studio' : 'وضع الاستوديو الكامل')}
                onClick={() => setExpanded((v) => !v)}
              >
                {expanded ? '⤡' : '⤢'}
              </button>
              <button
                type="button"
                className={`icon-btn icon-btn--ghost ${showConfig ? 'ai-icon-active' : ''}`}
                aria-label={t('aiSettingsTitle')}
                title={t('aiSettingsTitle')}
                onClick={() => { setShowConfig((v) => !v); setShowTrain(false); setModelMenuOpen(false) }}
              >
                <CogIcon size={17} />
              </button>
              <button type="button" className="icon-btn icon-btn--ghost" aria-label={t('close')} onClick={onClose}>
                <CloseIcon size={18} />
              </button>
            </div>
          </header>

          {showConfig && <AiSettingsCard compact onSaved={() => setShowConfig(false)} />}
          {showTrain && <AiTrainingPanel onClose={() => setShowTrain(false)} />}

          {activeDownload && (
            <div style={{ padding: '8px 14px', borderBottom: '1px solid var(--line)', background: 'var(--paper-sunk)' }}>
              <ProgressBar value={activeDownload.progress} height={6} />
              <p className="t-xs t-muted" style={{ marginTop: 4 }}>{activeDownload.text}</p>
            </div>
          )}

          {/* Chat Thread */}
          <div className="ai-drawer__messages ai-studio__messages" ref={listRef}>
            {messages.length === 0 && (
              <div className="ai-welcome-hub">
                <div className="ai-welcome-hub__orb" aria-hidden="true">
                  <SparkIcon size={24} />
                </div>
                <h3 className="ai-welcome-hub__title">
                  {en
                    ? (isCs ? '4uLife AI Pro Studio' : 'Hello! How can I help today?')
                    : (isCs ? 'استوديو 4uLife للذكاء الاصطناعي' : 'أهلاً بكِ! إزاي أقدر أساعدك النهارده؟')}
                </h3>
                <p className="ai-welcome-hub__sub">
                  {en
                    ? (isCs
                        ? `Powered by Gemini 4 + Gemma 4 31B/26B + Groq 120B (14-Model Auto · 33K+/day) · ${AI_TOOL_DEFS.length} Tools · In-App PDF · Mobile Control`
                        : `Powered by Gemini 4 & Smart Cloud AI (14 Models) · Instant PDF Reader · Tasks, Study & Notes`)
                    : (isCs
                        ? `يعمل بـ Gemini 4 + Gemma 4 (28.8K/يوم) + Groq 120B (14 موديل تلقائي) · ${AI_TOOL_DEFS.length} أداة · عارض PDF مدمج · تحكم الموبايل`
                        : `يعمل بأحدث ذكاء Gemini 4 و Gemma 4 (14 موديل تلقائي) · عارض PDF داخل التطبيق · تنظيم المذاكرة والمهام`)}
                </p>

                <div className="ai-welcome-grid">
                  {welcomeCards.map((card) => (
                    <button
                      key={card.title}
                      type="button"
                      className="ai-welcome-card"
                      onClick={() => { void send(card.prompt) }}
                    >
                      <span className="ai-welcome-card__icon" aria-hidden="true">{card.icon}</span>
                      <span className="ai-welcome-card__title">{card.title}</span>
                      <span className="ai-welcome-card__desc">{card.prompt}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((msg, msgIdx) => (
              <div key={msg.id} className={`ai-msg ai-msg--${msg.role}`}>
                {msg.role === 'assistant' && (
                  <div className="ai-msg__header">
                    <span className="ai-msg__role-badge">
                      <SparkIcon size={12} /> 4uLife AI
                    </span>
                    {msg.usedModel && (
                      <span className="ai-msg__model-tag">{formatModelBadge(msg.usedModel, msg.usedProvider)}</span>
                    )}
                  </div>
                )}

                {msg.attachments && msg.attachments.length > 0 && (
                  <div className="ai-msg-attachments">
                    {msg.attachments.map((att) => (
                      att.kind === 'image' && att.dataUrl ? (
                        <img key={att.id} src={att.dataUrl} alt={att.name} className="ai-msg-thumb" />
                      ) : att.kind === 'pdf' ? (
                        <button
                          key={att.id}
                          type="button"
                          className="ai-msg-filepill ai-msg-filepill--clickable"
                          onClick={() => setViewerDoc({
                            title: att.name,
                            filename: att.name,
                            sizeBytes: att.sizeBytes,
                            sourceMarkdown: att.textContent || (en ? 'No extractable text in this PDF.' : 'لا يوجد نص قابل للاستخراج في هذا الملف.'),
                          })}
                        >
                          📄 {att.name} · {en ? 'Read' : 'قراءة'}
                        </button>
                      ) : (
                        <span key={att.id} className="ai-msg-filepill">
                          {att.kind === 'code' ? '💻' : '📎'} {att.name}
                        </span>
                      )
                    ))}
                  </div>
                )}

                {msg.role === 'assistant' ? (
                  <AiChatMarkdown text={msg.content} en={en} />
                ) : (
                  <div>{msg.content}</div>
                )}

                {msg.puterAuthNeeded && (
                  <div style={{ marginTop: 8, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <Button size="sm" variant="primary" onClick={() => { void handleConnectPuterInline(msg.id) }}>
                      🔐 {en ? 'Connect Free Puter Account' : 'ربط حساب Puter المجاني'}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setShowConfig(true)}>
                      ⚙️ {en ? 'Switch Engine' : 'تغيير المحرك'}
                    </Button>
                  </div>
                )}

                {msg.actions && msg.actions.length > 0 && (
                  <>
                    <div className="ai-actions-list">
                      {msg.actions.map((act, idx) => (
                        <span key={`${act.tool}-${idx}`} className={`ai-action-chip ${act.ok ? '' : 'ai-action-chip--error'}`}>
                          <span>{act.ok ? '✓' : '✕'}</span>
                          <span>{act.summary}</span>
                        </span>
                      ))}
                    </div>
                    {msg.actions.filter((a) => a.artifact).map((act, idx) => (
                      <ArtifactDownloadCard
                        key={`art-${idx}-${act.artifact!.id}`}
                        artifact={act.artifact!}
                        en={en}
                        onOpenViewer={setViewerDoc}
                      />
                    ))}
                    {msg.actions.filter((a) => a.sandboxHtml).map((act, idx) => (
                      <div key={`sb-${idx}`} className="ai-sandbox-wrap" style={{ marginTop: 8 }}>
                        <iframe
                          title={act.summary}
                          sandbox="allow-scripts"
                          srcDoc={buildSandboxedHtmlDoc(act.sandboxHtml!, isDark)}
                          className="ai-sandbox-frame"
                          style={{ height: 240 }}
                        />
                      </div>
                    ))}
                  </>
                )}

                {msg.pending && (
                  <div className="ai-confirm-card" style={{ marginTop: 8 }}>
                    <strong className="t-xs">{t('aiConfirmAction')}</strong>
                    <code className="t-xs">{msg.pending.description}</code>
                    <div className="row" style={{ gap: 8 }}>
                      <Button size="sm" variant="danger" loading={busy} onClick={() => { void handleConfirm(msg.id, msg.pending!) }}>
                        {t('aiConfirmRun')}
                      </Button>
                      <Button size="sm" variant="ghost" disabled={busy} onClick={() => handleCancelConfirm(msg.id)}>
                        {t('aiConfirmCancel')}
                      </Button>
                    </div>
                  </div>
                )}

                {/* ChatGPT / Gemini Message Action Toolbar */}
                {msg.role === 'assistant' && (
                  <div className="ai-msg-toolbar">
                    <button type="button" className="ai-teach-btn" onClick={() => { void handleCopyReply(msg) }}>
                      {copiedId === msg.id ? (en ? '✓ Copied' : '✓ تم النسخ') : (en ? '📋 Copy' : '📋 نسخ')}
                    </button>
                    <button type="button" className="ai-teach-btn" onClick={() => handleExportReplyAsPdf(msg)}>
                      📄 {en ? 'Open as PDF' : 'فتح كـ PDF'}
                    </button>
                    <button type="button" className="ai-teach-btn" onClick={() => speakText(msg.content)}>
                      🔊 {en ? 'Listen' : 'استماع'}
                    </button>
                    {findPrecedingUserPrompt(msgIdx) && (
                      <>
                        <button
                          type="button"
                          className="ai-teach-btn"
                          disabled={busy}
                          onClick={() => { void send(findPrecedingUserPrompt(msgIdx)) }}
                        >
                          🔄 {en ? 'Regenerate' : 'إعادة'}
                        </button>
                        {taughtIds[msg.id] ? (
                          <span className="t-xs" style={{ color: 'var(--clay)', fontWeight: 700 }}>
                            🧠 {en ? 'Trained ✓' : 'تم التدريب ✓'}
                          </span>
                        ) : (
                          <button
                            type="button"
                            className="ai-teach-btn"
                            onClick={() => { setTeachingMsgId(teachingMsgId === msg.id ? null : msg.id); setTeachAnswer('') }}
                          >
                            ✏️ {en ? 'Teach' : 'درّب'}
                          </button>
                        )}
                      </>
                    )}
                  </div>
                )}

                {msg.role === 'assistant' && teachingMsgId === msg.id && findPrecedingUserPrompt(msgIdx) && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, width: '100%', marginTop: 8 }}>
                    <textarea
                      className="input"
                      rows={2}
                      value={teachAnswer}
                      onChange={(e) => setTeachAnswer(e.target.value)}
                      placeholder={en ? 'Write the ideal answer you want me to learn…' : 'اكتب الإجابة الصح اللي عايزني أتعلمها وأفتكرها دايماً…'}
                    />
                    <div className="row" style={{ gap: 6 }}>
                      <Button
                        size="sm"
                        variant="primary"
                        disabled={!teachAnswer.trim()}
                        onClick={() => {
                          addBrainQa(findPrecedingUserPrompt(msgIdx), teachAnswer)
                          setTaughtIds((prev) => ({ ...prev, [msg.id]: true }))
                          setTeachingMsgId(null)
                          setTeachAnswer('')
                        }}
                      >
                        {en ? 'Save Training' : 'حفظ التدريب'}
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => { setTeachingMsgId(null); setTeachAnswer('') }}>
                        {en ? 'Cancel' : 'إلغاء'}
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            ))}

            {busy && (
              <div className="ai-msg ai-msg--assistant ai-thinking-pill" role="status">
                <span className="ai-thinking-dots" aria-hidden="true"><i /><i /><i /></span>
                <span>{t('aiThinking')}</span>
              </div>
            )}
          </div>

          {/* Prompt Library Popover */}
          {promptLibOpen && (
            <div className="ai-prompt-lib" role="region" aria-label={en ? 'Prompt Library' : 'مكتبة الأوامر'}>
              <div className="row row--between" style={{ marginBottom: 6 }}>
                <strong className="t-xs">📚 {en ? 'Pro Prompt Library' : 'مكتبة الأوامر الجاهزة'}</strong>
                <button type="button" className="ai-mini-icon" onClick={() => setPromptLibOpen(false)}>✕</button>
              </div>
              <div className="ai-prompt-lib__grid">
                {visiblePrompts.map((item) => (
                  <button
                    key={item.labelEn}
                    type="button"
                    className="ai-prompt-lib__item"
                    onClick={() => { void send(en ? item.promptEn : item.promptAr) }}
                  >
                    <span>{item.icon}</span>
                    <span>{en ? item.labelEn : item.labelAr}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {(pendingAttachments.length > 0 || attaching) && (
            <div className="ai-attach-bar">
              {attaching && <span className="t-xs t-muted">{en ? 'Reading file…' : 'جاري قراءة الملف…'}</span>}
              {pendingAttachments.map((att) => (
                <span key={att.id} className="ai-attach-chip">
                  {att.kind === 'image' && att.dataUrl ? (
                    <img src={att.dataUrl} alt={att.name} className="ai-attach-chip__img" />
                  ) : (
                    <span>{att.kind === 'pdf' ? '📄' : att.kind === 'code' ? '💻' : '📎'}</span>
                  )}
                  <span className="ai-attach-chip__name">{att.name}</span>
                  <button
                    type="button"
                    className="ai-attach-chip__rm"
                    aria-label={en ? 'Remove attachment' : 'إزالة المرفق'}
                    onClick={() => setPendingAttachments((prev) => prev.filter((x) => x.id !== att.id))}
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}

          {/* ChatGPT / Gemini Bottom Pill Composer */}
          <form
            className="ai-composer ai-studio__composer"
            onSubmit={(e) => { e.preventDefault(); void send() }}
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              hidden
              accept=".pdf,.txt,.md,.json,.csv,.html,.css,.js,.ts,.tsx,.jsx,.py,.cpp,.c,.h,.java,.cs,.sql,.xml,.yaml,.yml,.log,.sh,.ps1"
              onChange={(e) => {
                void handleFilesSelected(e.target.files)
                e.target.value = ''
              }}
            />
            <input
              ref={imageInputRef}
              type="file"
              multiple
              hidden
              accept="image/*"
              onChange={(e) => {
                void handleFilesSelected(e.target.files)
                e.target.value = ''
              }}
            />

            <div className="ai-composer-pill">
              <textarea
                value={input}
                rows={1}
                placeholder={listening ? t('aiVoiceListening') : (en ? 'Ask anything, generate PDFs, write code, or control your phone…' : 'اسألني أي حاجة، اعمل PDF، اكتب كود، أو اطلب أي أمر للموبايل…')}
                aria-label={t('aiPlaceholder')}
                onChange={(e) => setInput(e.target.value)}
                onPaste={handlePaste}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault()
                    void send()
                  }
                }}
              />
              <div className="ai-composer-pill__bar">
                <div className="row" style={{ gap: 4 }}>
                  <button
                    type="button"
                    className="ai-voice-btn"
                    aria-label={en ? 'Attach file or PDF' : 'رفع ملف أو PDF أو كود'}
                    title={en ? 'Attach file / PDF / code' : 'رفع ملف / PDF / كود'}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    📎
                  </button>
                  <button
                    type="button"
                    className="ai-voice-btn"
                    aria-label={en ? 'Upload image or photo' : 'إرسال صورة أو لقطة شاشة'}
                    title={en ? 'Upload image / camera' : 'إرسال صورة / كاميرا'}
                    onClick={() => imageInputRef.current?.click()}
                  >
                    🖼️
                  </button>
                  <button
                    type="button"
                    className={`ai-voice-btn ${promptLibOpen ? 'ai-voice-btn--active' : ''}`}
                    aria-label={en ? 'Prompt Library' : 'مكتبة الأوامر'}
                    title={en ? 'Prompt Library' : 'مكتبة الأوامر الجاهزة'}
                    onClick={() => setPromptLibOpen((v) => !v)}
                  >
                    📚
                  </button>
                  {speechSupported && (
                    <button
                      type="button"
                      className={`ai-voice-btn ${listening ? 'ai-voice-btn--active' : ''}`}
                      aria-label={listening ? t('aiVoiceListening') : t('aiVoiceStart')}
                      title={listening ? t('aiVoiceListening') : t('aiVoiceStart')}
                      onClick={toggleVoice}
                    >
                      🎤
                    </button>
                  )}
                </div>

                <div className="row" style={{ gap: 6 }}>
                  {!hasRemoteAiKey(config) && (
                    <span className="t-xs t-muted">⚙️ Local</span>
                  )}
                  <Button
                    type="submit"
                    variant="primary"
                    size="sm"
                    loading={busy}
                    disabled={(!input.trim() && pendingAttachments.length === 0) || busy}
                  >
                    {t('aiSend')}
                  </Button>
                </div>
              </div>
            </div>
          </form>
        </div>
      </aside>

      <PdfViewerModal doc={viewerDoc} en={en} onClose={() => setViewerDoc(null)} />
    </div>
  )
}
