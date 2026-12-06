import { useCallback, useEffect, useMemo, useRef, useState, type ClipboardEvent, type DragEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from './Button'
import {
  BarChartIcon,
  BotSparkIcon,
  BrainIcon,
  CheckIcon,
  ChevronDownIcon,
  CloseIcon,
  CogIcon,
  CopyIcon,
  CpuChipIcon,
  DownloadIcon,
  EditIcon,
  ExternalLinkIcon,
  EyeIcon,
  FileDocIcon,
  GlobeIcon,
  ImageIcon,
  LibraryIcon,
  MaximizeIcon,
  MicIcon,
  MinimizeIcon,
  PaperclipIcon,
  PinIcon,
  PlusIcon,
  RefreshIcon,
  SearchIcon,
  SendArrowIcon,
  ShareIcon,
  SidebarPanelIcon,
  SmartphoneIcon,
  TerminalIcon,
  TrashIcon,
  VolumeIcon,
  ZapBoltIcon,
} from './icons'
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
  clearSavedSources,
  listSavedSources,
  listSessionArtifacts,
  registerSessionArtifact,
  subscribeAiVault,
  type LibrarySourceEntry,
} from '../services/aiCloudActions'
import {
  subscribeAgentProgress,
  type AgentProgressEvent,
} from '../services/aiProgress'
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
import { AI_TOOL_DEFS, type PendingToolConfirmation, type ToolSourceItem } from '../services/aiTools'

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
  if (model === 'gemini-4-hydrogen') return 'Gemini 4 Hydrogen'
  if (model === 'gemma-4-31b-it') return 'Gemma 4 31B'
  if (model === 'gemma-4-26b-a4b-it') return 'Gemma 4 26B'
  if (model.startsWith('gemini-')) return model.replace('gemini-', 'Gemini ').replace('-preview', '')
  if (model === 'openai/gpt-oss-120b') return 'Groq GPT-OSS 120B'
  if (model === 'qwen/qwen3.8-27b') return 'Groq Qwen 3.8 27B'
  if (model === 'openai/gpt-oss-20b') return 'Groq GPT-OSS 20B'
  if (model === 'allam-2-7b') return 'ALLaM 2 Arabic'
  if (model === 'local-smart') return 'Instant Local'
  return provider ? `${provider} · ${model}` : model
}

function hostOfUrl(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, '') } catch { return 'Web' }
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

  return (
    <div className="ai-artifact-card">
      <div className="ai-artifact-card__meta">
        <span className="ai-artifact-card__icon" aria-hidden="true">
          {artifact.kind === 'code' ? <TerminalIcon size={18} /> : <FileDocIcon size={18} />}
        </span>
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
            <EyeIcon size={13} />
            <span>{en ? 'Open in App' : 'عرض داخل التطبيق'}</span>
          </button>
        )}
        <button
          type="button"
          className={`ai-code-btn ${artifact.kind !== 'pdf' ? 'ai-code-btn--run' : ''}`}
          onClick={() => {
            const ok = downloadArtifact(artifact)
            setStatus(ok ? (en ? 'Downloaded' : 'تم التحميل') : (en ? 'Unavailable' : 'غير متاح'))
          }}
        >
          <DownloadIcon size={13} />
          <span>{en ? 'Download' : 'تحميل'}</span>
        </button>
        <button
          type="button"
          className="ai-code-btn"
          onClick={() => {
            void shareOrDownloadArtifact(artifact).then((res) => {
              setStatus(res === 'shared' ? (en ? 'Shared' : 'تمت المشاركة') : res === 'downloaded' ? (en ? 'Saved' : 'تم الحفظ') : '')
            })
          }}
        >
          <ShareIcon size={13} />
          <span>{en ? 'Share' : 'مشاركة'}</span>
        </button>
        {artifact.kind === 'pdf' && (
          <button
            type="button"
            className="ai-code-btn"
            onClick={() => openPrintablePdfSheet(artifact)}
          >
            <FileDocIcon size={13} />
            <span>{en ? 'Print' : 'طباعة'}</span>
          </button>
        )}
      </div>
      {status && <span className="t-xs" style={{ color: 'var(--clay)', fontWeight: 700 }}>{status}</span>}
    </div>
  )
}

function SourcesStrip({ sources, en }: { sources: ToolSourceItem[]; en: boolean }) {
  if (!sources.length) return null
  return (
    <div className="ai-sources-block" aria-label={en ? 'Sources' : 'المصادر'}>
      <div className="ai-sources-block__head">
        <GlobeIcon size={13} />
        <span>{en ? `Sources (${sources.length})` : `المصادر (${sources.length})`}</span>
      </div>
      <div className="ai-sources-grid">
        {sources.slice(0, 6).map((src, idx) => (
          <a
            key={`${src.url}-${idx}`}
            href={src.url}
            target="_blank"
            rel="noopener noreferrer"
            className="ai-source-card"
          >
            <div className="ai-source-card__top">
              <span className="ai-source-card__domain">{src.source || hostOfUrl(src.url)}</span>
              <ExternalLinkIcon size={11} />
            </div>
            <span className="ai-source-card__title">{src.title}</span>
          </a>
        ))}
      </div>
    </div>
  )
}

interface PromptLibraryItem {
  category: 'search' | 'report' | 'pdf' | 'code' | 'mobile' | 'train'
  labelEn: string
  labelAr: string
  promptEn: string
  promptAr: string
  webSearch?: boolean
}

const PROMPT_LIBRARY: PromptLibraryItem[] = [
  {
    category: 'report',
    labelEn: 'Full Analytics Report + Chart',
    labelAr: 'تقرير وإحصائيات شاملة + رسم بياني',
    promptEn: 'Generate a full weekly analytics report of my app data with a visual chart and top insights',
    promptAr: 'اعملي تقرير وإحصائيات شاملة عن أدائي ومهامي وتركيزي في التطبيق مع رسم بياني وتوصيات',
  },
  {
    category: 'search',
    labelEn: 'Live Web Research',
    labelAr: 'بحث حي على الإنترنت بالمصادر',
    promptEn: 'Search the web for the latest best practices in React 19 and summarize with clickable source links',
    promptAr: 'ابحث على الإنترنت عن أحدث نصائح تنظيم الوقت والمذاكرة العميقة ولخّصلي بالمصادر واللينكات',
    webSearch: true,
  },
  {
    category: 'pdf',
    labelEn: 'Executive Study Plan PDF',
    labelAr: 'خطة أسبوعية في ملف PDF',
    promptEn: 'Generate a professional PDF study plan for this week based on my current tasks and schedule',
    promptAr: 'اعملي ملف PDF احترافي بخطة أسبوعية منظمة بناءً على مهامي وجدولي الحالي في التطبيق',
  },
  {
    category: 'code',
    labelEn: 'Write & Run Python Code',
    labelAr: 'كتابة وتشغيل كود Python فعلياً',
    promptEn: 'Write and run a Python script that benchmarks sorting algorithms and prints the results',
    promptAr: 'اكتب وشغّل كود Python يحسب أول 15 رقم في متتالية فيبوناتشي ومجموعهم واطبع النتيجة',
  },
  {
    category: 'mobile',
    labelEn: 'Phone Health, Storage & Cache',
    labelAr: 'فحص مساحة وبطارية الموبايل',
    promptEn: 'Check my phone storage, app cache size, and battery status right now',
    promptAr: 'افحص حالة الموبايل ومساحة التخزين والكاش والبطارية دلوقتي',
  },
  {
    category: 'mobile',
    labelEn: 'Toggle Flashlight / Volume',
    labelAr: 'تشغيل الكشاف أو ضبط الصوت',
    promptEn: 'Turn on my phone flashlight',
    promptAr: 'شغّل كشاف الموبايل دلوقتي',
  },
  {
    category: 'mobile',
    labelEn: 'Open Email Inbox',
    labelAr: 'فتح ومراجعة الإيميل',
    promptEn: 'Open my Gmail inbox so I can review my emails',
    promptAr: 'افتح الإيميل بتاعي عشان أراجع رسايلي',
  },
  {
    category: 'train',
    labelEn: 'Teach My Personal Style',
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
  const [libraryOpen, setLibraryOpen] = useState(false)
  const [libraryTab, setLibraryTab] = useState<'prompts' | 'docs' | 'sources'>('prompts')
  const [webSearchMode, setWebSearchMode] = useState(false)
  const [chatSearch, setChatSearch] = useState('')
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameDraft, setRenameDraft] = useState('')
  const [viewerDoc, setViewerDoc] = useState<PdfViewerDocument | null>(null)

  const [config, setConfig] = useState(loadAiConfig)
  const [webLlmProg, setWebLlmProg] = useState(getWebLlmProgress)
  const [wllamaProg, setWllamaProg] = useState(getWllamaProgress)
  const [brainStats, setBrainStats] = useState(getBrainStats)
  const [vaultDocs, setVaultDocs] = useState<AiGeneratedArtifact[]>(listSessionArtifacts)
  const [vaultSources, setVaultSources] = useState<LibrarySourceEntry[]>(listSavedSources)
  const [liveSteps, setLiveSteps] = useState<AgentProgressEvent[]>([])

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
  useEffect(() => subscribeAiVault(() => {
    setVaultDocs(listSessionArtifacts())
    setVaultSources(listSavedSources())
  }), [])

  useEffect(() => subscribeAgentProgress((evt) => {
    setLiveSteps((prev) => {
      const idx = prev.findIndex((s) => s.id === evt.id)
      if (idx >= 0) {
        const next = [...prev]
        next[idx] = evt
        return next
      }
      return [...prev, evt].slice(-8)
    })
  }), [])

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
      return
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (viewerDoc) setViewerDoc(null)
        else if (modelMenuOpen) setModelMenuOpen(false)
        else if (libraryOpen) setLibraryOpen(false)
        else onClose()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose, viewerDoc, modelMenuOpen, libraryOpen])

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight
  }, [messages, busy, liveSteps, open, convState.activeId])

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

  const send = useCallback(async (textOverride?: string, forceSearch?: boolean) => {
    const prompt = (textOverride ?? input).trim()
    const attached = textOverride ? [] : pendingAttachments
    if ((!prompt && attached.length === 0) || busy) return
    const useWebSearch = forceSearch ?? webSearchMode
    setInput('')
    setLibraryOpen(false)
    setModelMenuOpen(false)
    setLiveSteps([])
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
      const result = await runAiAgentTurn(snapshotHistory, displayPrompt, (path) => navigate(path), attached, {
        webSearchMode: useWebSearch,
      })
      setActiveMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          content: result.reply,
          actions: result.actions,
          sources: result.sources,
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
      setLiveSteps([])
    }
  }, [busy, en, input, messages, navigate, pendingAttachments, setActiveMessages, t, webSearchMode])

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

  if (!open) return null

  const totalLiveCloudCount = Math.max(mergedCloudOptions.length - 1, liveCloudModels.length)
  const activeCloudOption = mergedCloudOptions.find((m) => m.id === config.model) ?? mergedCloudOptions[0]
  const currentModelPill = config.provider === 'cloud'
    ? (config.model === 'auto-cloud'
        ? (en ? `Auto · ${totalLiveCloudCount} Models` : `تلقائي · ${totalLiveCloudCount} موديل`)
        : activeCloudOption.labelEn.replace('Groq ', ''))
    : config.provider === 'wllama'
      ? `CPU · ${config.model}`
      : config.provider === 'webllm'
        ? `GPU · ${config.model.split('-')[0]}`
        : config.provider === 'local'
          ? (en ? 'Instant Local' : 'فوري محلي')
          : `${config.provider.toUpperCase()} · ${config.model}`

  const welcomeCards = [
    {
      icon: <BarChartIcon size={18} />,
      title: en ? 'Full App Report & Charts' : 'تقارير وإحصائيات التطبيق',
      prompt: en
        ? 'Generate a full weekly analytics report of my tasks, focus hours, courses, and habits with a visual chart'
        : 'اعملي تقرير وإحصائيات شاملة عن مهامي وساعات تركيزي وعاداتي في التطبيق مع رسم بياني',
      search: false,
    },
    {
      icon: <GlobeIcon size={18} />,
      title: en ? 'Live Web Search & Links' : 'بحث حي على الإنترنت بالمصادر',
      prompt: en
        ? (isCs ? 'Search the web for latest React 19 and TypeScript best practices with source links' : 'Search the web for the best active recall study techniques with clickable sources')
        : (isCs ? 'ابحث على الإنترنت عن أحدث مميزات React 19 و TypeScript وهاتلي ملخص بالمصادر واللينكات' : 'ابحث على الإنترنت عن أفضل طرق المذاكرة الفعالة وتنظيم الوقت بالمصادر واللينكات'),
      search: true,
    },
    {
      icon: <TerminalIcon size={18} />,
      title: en ? 'Write & Run Python / JS' : 'كتابة وتشغيل الأكواد فعلياً',
      prompt: en
        ? 'Write and run a Python script that calculates prime numbers up to 100 and prints the count and list'
        : 'اكتب وشغّل كود Python يحسب الأعداد الأولية من 1 لـ 100 واطبع النتيجة والعدد',
      search: false,
    },
    {
      icon: <SmartphoneIcon size={18} />,
      title: en ? 'Control My Phone & PDF' : 'تحكم الموبايل وإنشاء PDF',
      prompt: en
        ? 'Check my phone storage, cache, and battery status, then generate a clean PDF summary of today’s tasks'
        : 'افحص حالة الموبايل والمساحة والبطارية، واعملي ملف PDF منظم بمهامي النهارده',
      search: false,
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
                content: en ? 'Connected to Puter AI. Send your message again now!' : 'تم ربط حساب Puter بنجاح. ابعت رسالتك تاني دلوقتي!',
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
    registerSessionArtifact(artifact)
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
        {/* Collapsible Conversations Sidebar */}
        {sidebarOpen && (
          <div className="ai-chats-sidebar" aria-label={en ? 'Conversations' : 'المحادثات'}>
            <div className="ai-chats-sidebar__top">
              <Button
                size="sm"
                variant="primary"
                leadingIcon={<PlusIcon size={14} />}
                onClick={() => {
                  setConvState((prev) => createNewConversation(prev.conversations, defaultChatTitle))
                  if (!expanded) setSidebarOpen(false)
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
              <div className="ai-search-field">
                <SearchIcon size={14} />
                <input
                  type="search"
                  value={chatSearch}
                  onChange={(e) => setChatSearch(e.target.value)}
                  placeholder={en ? 'Search conversations…' : 'بحث في المحادثات…'}
                />
              </div>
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
                        <button type="submit" className="ai-code-btn ai-code-btn--run"><CheckIcon size={12} /></button>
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
                            {c.pinned && <PinIcon size={11} style={{ marginInlineEnd: 4, color: 'var(--clay)' }} />}
                            {c.title}
                          </span>
                          <span className="ai-chat-item__meta">
                            {c.messages.length} {en ? 'messages' : 'رسالة'}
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
                            <PinIcon size={13} />
                          </button>
                          <button
                            type="button"
                            className="ai-mini-icon"
                            title={en ? 'Rename' : 'تسمية'}
                            onClick={() => { setRenamingId(c.id); setRenameDraft(c.title) }}
                          >
                            <EditIcon size={13} />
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
          {/* Top Studio Header — 100% Crisp SVG Icons */}
          <header className="ai-drawer__head ai-studio__head">
            <div className="row" style={{ gap: 6, minWidth: 0, flex: 1 }}>
              <button
                type="button"
                className={`ai-hdr-btn ${sidebarOpen ? 'ai-hdr-btn--active' : ''}`}
                aria-label={en ? 'Conversations history' : 'سجل المحادثات'}
                title={en ? `Chats (${convState.conversations.length})` : `المحادثات (${convState.conversations.length})`}
                onClick={() => setSidebarOpen((v) => !v)}
              >
                <SidebarPanelIcon size={17} />
              </button>

              <div className="ai-model-picker-wrap">
                <button
                  type="button"
                  className="ai-model-selector"
                  aria-expanded={modelMenuOpen}
                  onClick={() => {
                    setModelMenuOpen((v) => !v)
                    setShowConfig(false)
                    setShowTrain(false)
                    setLibraryOpen(false)
                  }}
                >
                  <span className="ai-drawer__mode-dot" aria-hidden="true" />
                  <span className="ai-model-selector__label">{currentModelPill}</span>
                  <ChevronDownIcon size={14} className="ai-model-selector__caret" />
                </button>

                {modelMenuOpen && (
                  <div className="ai-model-menu" role="menu" aria-label={en ? 'Select AI model' : 'اختر الموديل'}>
                    <div className="ai-model-menu__group">
                      <ZapBoltIcon size={12} />
                      <span>{en ? `Cloud AI (${totalLiveCloudCount} Models · Auto Failover)` : `الذكاء السحابي (${totalLiveCloudCount} موديل · تحويل تلقائي)`}</span>
                    </div>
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
                          <span className="ai-model-option__name">
                            {active && <CheckIcon size={13} style={{ color: 'var(--clay)', flexShrink: 0 }} />}
                            <span>{en ? opt.labelEn : opt.labelAr}</span>
                          </span>
                          <span className="ai-model-option__badge">{opt.badge}</span>
                        </button>
                      )
                    })}

                    <div className="ai-model-menu__group">
                      <CpuChipIcon size={12} />
                      <span>{en ? 'Offline & Local Engines' : 'محركات أوفلاين ومحلية'}</span>
                    </div>
                    {([
                      { id: 'wllama', label: en ? 'Local CPU LLM (Qwen2.5 Offline)' : 'موديل CPU أوفلاين (Qwen2.5)', badge: 'OFFLINE' },
                      { id: 'webllm', label: en ? 'Local WebGPU LLM' : 'موديل GPU محلي', badge: 'GPU' },
                      { id: 'local', label: en ? `Instant Local (${AI_TOOL_DEFS.length} Tools)` : `فوري محلي (${AI_TOOL_DEFS.length} أداة)`, badge: '0ms' },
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
                          <span className="ai-model-option__name">
                            {active && <CheckIcon size={13} style={{ color: 'var(--clay)', flexShrink: 0 }} />}
                            <span>{eng.label}</span>
                          </span>
                          <span className="ai-model-option__badge">{eng.badge}</span>
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
            </div>

            <div className="row" style={{ gap: 3, flexShrink: 0 }}>
              <button
                type="button"
                className="ai-hdr-btn"
                aria-label={en ? 'New Chat' : 'محادثة جديدة'}
                title={en ? 'New Chat' : 'محادثة جديدة'}
                onClick={() => setConvState((prev) => createNewConversation(prev.conversations, defaultChatTitle))}
              >
                <PlusIcon size={17} />
              </button>
              <button
                type="button"
                className={`ai-hdr-btn ${libraryOpen ? 'ai-hdr-btn--active' : ''}`}
                aria-label={en ? 'Libraries & Sources' : 'المكتبات والمصادر'}
                title={en ? 'Libraries (Prompts, PDFs, Links)' : 'المكتبات (الأوامر، PDF، المصادر)'}
                onClick={() => {
                  setLibraryOpen((v) => !v)
                  setShowTrain(false)
                  setShowConfig(false)
                  setModelMenuOpen(false)
                }}
              >
                <LibraryIcon size={17} />
              </button>
              <button
                type="button"
                className={`ai-hdr-btn ${showTrain ? 'ai-hdr-btn--active' : ''}`}
                aria-label={en ? 'Train Personal AI Brain' : 'درّب ذاكرة الـ AI'}
                title={en ? `Memory & Training (${brainStats.total})` : `الذاكرة والتدريب (${brainStats.total})`}
                onClick={() => {
                  setShowTrain((v) => !v)
                  setShowConfig(false)
                  setLibraryOpen(false)
                  setModelMenuOpen(false)
                }}
              >
                <BrainIcon size={17} />
              </button>
              <button
                type="button"
                className="ai-hdr-btn ai-expand-btn"
                aria-label={expanded ? (en ? 'Compact drawer' : 'تصغير النافذة') : (en ? 'Expand full screen' : 'ملء الشاشة')}
                title={expanded ? (en ? 'Compact' : 'تصغير') : (en ? 'Full Screen Studio' : 'وضع الاستوديو الكامل')}
                onClick={() => setExpanded((v) => !v)}
              >
                {expanded ? <MinimizeIcon size={16} /> : <MaximizeIcon size={16} />}
              </button>
              <button
                type="button"
                className={`ai-hdr-btn ${showConfig ? 'ai-hdr-btn--active' : ''}`}
                aria-label={t('aiSettingsTitle')}
                title={t('aiSettingsTitle')}
                onClick={() => {
                  setShowConfig((v) => !v)
                  setShowTrain(false)
                  setLibraryOpen(false)
                  setModelMenuOpen(false)
                }}
              >
                <CogIcon size={17} />
              </button>
              <button type="button" className="ai-hdr-btn" aria-label={t('close')} onClick={onClose}>
                <CloseIcon size={17} />
              </button>
            </div>
          </header>

          {showConfig && <AiSettingsCard compact onSaved={() => setShowConfig(false)} />}
          {showTrain && <AiTrainingPanel onClose={() => setShowTrain(false)} />}

          {/* Built-in Studio Libraries Panel (Prompts · Generated PDFs · Web Sources & Links) */}
          {libraryOpen && (
            <div className="ai-library-panel" role="region" aria-label={en ? 'AI Studio Libraries' : 'مكتبات الذكاء الاصطناعي'}>
              <div className="ai-library-panel__head">
                <div className="ai-library-tabs" role="tablist">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={libraryTab === 'prompts'}
                    className={`ai-library-tab ${libraryTab === 'prompts' ? 'ai-library-tab--active' : ''}`}
                    onClick={() => setLibraryTab('prompts')}
                  >
                    <ZapBoltIcon size={13} />
                    <span>{en ? 'Prompts' : 'الأوامر'}</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={libraryTab === 'docs'}
                    className={`ai-library-tab ${libraryTab === 'docs' ? 'ai-library-tab--active' : ''}`}
                    onClick={() => setLibraryTab('docs')}
                  >
                    <FileDocIcon size={13} />
                    <span>{en ? `PDFs (${vaultDocs.length})` : `ملفات (${vaultDocs.length})`}</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={libraryTab === 'sources'}
                    className={`ai-library-tab ${libraryTab === 'sources' ? 'ai-library-tab--active' : ''}`}
                    onClick={() => setLibraryTab('sources')}
                  >
                    <GlobeIcon size={13} />
                    <span>{en ? `Links (${vaultSources.length})` : `مصادر (${vaultSources.length})`}</span>
                  </button>
                </div>
                <button type="button" className="ai-mini-icon" aria-label={t('close')} onClick={() => setLibraryOpen(false)}>
                  <CloseIcon size={15} />
                </button>
              </div>

              {libraryTab === 'prompts' && (
                <div className="ai-prompt-lib__grid">
                  {PROMPT_LIBRARY.map((item) => (
                    <button
                      key={item.labelEn}
                      type="button"
                      className="ai-prompt-lib__item"
                      onClick={() => { void send(en ? item.promptEn : item.promptAr, Boolean(item.webSearch)) }}
                    >
                      <span>{en ? item.labelEn : item.labelAr}</span>
                    </button>
                  ))}
                </div>
              )}

              {libraryTab === 'docs' && (
                <div className="ai-vault-list">
                  {vaultDocs.length === 0 ? (
                    <p className="t-xs t-muted" style={{ padding: '8px 2px' }}>
                      {en ? 'Generated PDFs and files appear here for instant in-app reading.' : 'أي ملف PDF أو مستند يولّده الذكاء الاصطناعي سيظهر هنا للفتح السريع.'}
                    </p>
                  ) : (
                    vaultDocs.map((art) => (
                      <div key={art.id} className="ai-vault-item">
                        <div className="row" style={{ gap: 8, minWidth: 0 }}>
                          <FileDocIcon size={16} style={{ color: 'var(--clay)', flexShrink: 0 }} />
                          <div style={{ minWidth: 0 }}>
                            <div className="ai-vault-item__title">{art.title}</div>
                            <div className="t-xs t-muted">{art.filename} · {Math.max(1, Math.round(art.sizeBytes / 1024))} KB</div>
                          </div>
                        </div>
                        <div className="row" style={{ gap: 4 }}>
                          {art.kind === 'pdf' && (
                            <button
                              type="button"
                              className="ai-code-btn ai-code-btn--run"
                              onClick={() => setViewerDoc({
                                title: art.title,
                                filename: art.filename,
                                sizeBytes: art.sizeBytes,
                                previewPages: art.previewPages,
                                sourceMarkdown: art.sourceMarkdown,
                                artifact: art,
                              })}
                            >
                              <EyeIcon size={12} />
                              <span>{en ? 'Read' : 'فتح'}</span>
                            </button>
                          )}
                          <button type="button" className="ai-code-btn" onClick={() => downloadArtifact(art)}>
                            <DownloadIcon size={12} />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {libraryTab === 'sources' && (
                <div className="ai-vault-list">
                  {vaultSources.length === 0 ? (
                    <p className="t-xs t-muted" style={{ padding: '8px 2px' }}>
                      {en ? 'Web links & references from AI web searches and URL reads are automatically saved here.' : 'اللينكات والمصادر التي يجمعها الـ AI من بحث الإنترنت أو قراءة الروابط تُحفظ هنا تلقائياً.'}
                    </p>
                  ) : (
                    <>
                      <div className="row row--end" style={{ marginBottom: 4 }}>
                        <button type="button" className="ai-teach-btn" onClick={clearSavedSources}>
                          <TrashIcon size={12} />
                          <span>{en ? 'Clear links' : 'مسح المصادر'}</span>
                        </button>
                      </div>
                      {vaultSources.slice(0, 20).map((src) => (
                        <a
                          key={src.url}
                          href={src.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="ai-vault-item ai-vault-item--link"
                        >
                          <div style={{ minWidth: 0 }}>
                            <div className="ai-vault-item__title">{src.title}</div>
                            <div className="t-xs t-muted">{src.source} · {hostOfUrl(src.url)}</div>
                          </div>
                          <ExternalLinkIcon size={14} style={{ flexShrink: 0, color: 'var(--clay)' }} />
                        </a>
                      ))}
                    </>
                  )}
                </div>
              )}
            </div>
          )}

          {activeDownload && (
            <div style={{ padding: '8px 14px', borderBottom: '1px solid var(--line)', background: 'var(--paper-sunk)' }}>
              <ProgressBar value={activeDownload.progress} height={6} />
              <p className="t-xs t-muted" style={{ marginTop: 4 }}>{activeDownload.text}</p>
            </div>
          )}

          {/* Chat Thread */}
          <div className="ai-drawer__messages ai-studio__messages" ref={listRef}>
            <div className="ai-thread-container">
              {messages.length === 0 && (
                <div className="ai-welcome-hub">
                  <div className="ai-welcome-hub__orb" aria-hidden="true">
                    <BotSparkIcon size={28} />
                  </div>
                  <h3 className="ai-welcome-hub__title">
                    {en
                      ? (isCs ? '4uLife AI Pro Studio' : '4uLife Smart Companion')
                      : (isCs ? 'استوديو 4uLife الذكي' : 'مساعد 4uLife الذكي')}
                  </h3>
                  <p className="ai-welcome-hub__sub">
                    {en
                      ? `Connected to your entire app (${AI_TOOL_DEFS.length} tools) · Live Web Search & Links · Python & JS Runner · Reports & Charts · In-App PDF · Mobile Control`
                      : `مرتبط بكل جزء في التطبيق (${AI_TOOL_DEFS.length} أداة) · بحث إنترنت حي بالمصادر · تشغيل Python و JS · تقارير ورسوم بيانية · عارض PDF · تحكم حقيقي بالموبايل`}
                  </p>

                  <div className="ai-welcome-grid">
                    {welcomeCards.map((card) => (
                      <button
                        key={card.title}
                        type="button"
                        className="ai-welcome-card"
                        onClick={() => { void send(card.prompt, card.search) }}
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
                        <span className="ai-msg__avatar-dot" aria-hidden="true"><BotSparkIcon size={13} /></span>
                        <span>4uLife AI</span>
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
                            <FileDocIcon size={13} />
                            <span>{att.name}</span>
                          </button>
                        ) : (
                          <span key={att.id} className="ai-msg-filepill">
                            {att.kind === 'code' ? <TerminalIcon size={13} /> : <PaperclipIcon size={13} />}
                            <span>{att.name}</span>
                          </span>
                        )
                      ))}
                    </div>
                  )}

                  {msg.role === 'assistant' ? (
                    <AiChatMarkdown text={msg.content} en={en} />
                  ) : (
                    <div className="ai-user-text">{msg.content}</div>
                  )}

                  {msg.puterAuthNeeded && (
                    <div style={{ marginTop: 8, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <Button size="sm" variant="primary" onClick={() => { void handleConnectPuterInline(msg.id) }}>
                        {en ? 'Connect Free Puter Account' : 'ربط حساب Puter المجاني'}
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setShowConfig(true)}>
                        {en ? 'Switch Engine' : 'تغيير المحرك'}
                      </Button>
                    </div>
                  )}

                  {msg.sources && msg.sources.length > 0 && (
                    <SourcesStrip sources={msg.sources} en={en} />
                  )}

                  {msg.actions && msg.actions.length > 0 && (
                    <>
                      <div className="ai-actions-list">
                        {msg.actions.map((act, idx) => (
                          <span key={`${act.tool}-${idx}`} className={`ai-action-chip ${act.ok ? '' : 'ai-action-chip--error'}`}>
                            {act.ok ? <CheckIcon size={12} /> : <CloseIcon size={12} />}
                            <span>{act.summary}</span>
                          </span>
                        ))}
                      </div>
                      {msg.actions.filter((a) => a.codeOutput).map((act, idx) => (
                        <div key={`py-${idx}`} className={`ai-code-terminal ${act.codeOutput!.ok ? '' : 'ai-code-terminal--err'}`} dir="ltr" style={{ marginTop: 8 }}>
                          <div className="ai-code-terminal__head">
                            <span>{act.codeOutput!.language.toUpperCase()} EXECUTION OUTPUT</span>
                            <span>{act.codeOutput!.ok ? 'OK' : 'ERROR'}</span>
                          </div>
                          <pre>{act.codeOutput!.stdout}</pre>
                        </div>
                      ))}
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

                  {/* Message Action Toolbar — Crisp SVG Icons */}
                  {msg.role === 'assistant' && (
                    <div className="ai-msg-toolbar">
                      <button type="button" className="ai-teach-btn" onClick={() => { void handleCopyReply(msg) }}>
                        {copiedId === msg.id ? <CheckIcon size={13} /> : <CopyIcon size={13} />}
                        <span>{copiedId === msg.id ? (en ? 'Copied' : 'تم النسخ') : (en ? 'Copy' : 'نسخ')}</span>
                      </button>
                      <button type="button" className="ai-teach-btn" onClick={() => handleExportReplyAsPdf(msg)}>
                        <FileDocIcon size={13} />
                        <span>{en ? 'Open PDF' : 'فتح PDF'}</span>
                      </button>
                      <button type="button" className="ai-teach-btn" onClick={() => speakText(msg.content)}>
                        <VolumeIcon size={13} />
                        <span>{en ? 'Listen' : 'استماع'}</span>
                      </button>
                      {findPrecedingUserPrompt(msgIdx) && (
                        <>
                          <button
                            type="button"
                            className="ai-teach-btn"
                            disabled={busy}
                            onClick={() => { void send(findPrecedingUserPrompt(msgIdx)) }}
                          >
                            <RefreshIcon size={13} />
                            <span>{en ? 'Retry' : 'إعادة'}</span>
                          </button>
                          {taughtIds[msg.id] ? (
                            <span className="ai-teach-saved">
                              <BrainIcon size={13} />
                              <span>{en ? 'Trained' : 'تم التدريب'}</span>
                            </span>
                          ) : (
                            <button
                              type="button"
                              className="ai-teach-btn"
                              onClick={() => { setTeachingMsgId(teachingMsgId === msg.id ? null : msg.id); setTeachAnswer('') }}
                            >
                              <EditIcon size={13} />
                              <span>{en ? 'Teach' : 'درّب'}</span>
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

              {/* Live Activity Timeline while Searching / Running Tools / Thinking */}
              {busy && (
                <div className="ai-live-timeline" role="status" aria-live="polite">
                  <div className="ai-live-timeline__head">
                    <span className="ai-live-spinner" aria-hidden="true" />
                    <span>
                      {liveSteps.length > 0
                        ? liveSteps[liveSteps.length - 1].label
                        : t('aiThinking')}
                    </span>
                  </div>
                  {liveSteps.length > 0 && (
                    <ul className="ai-live-steps">
                      {liveSteps.map((step) => (
                        <li key={step.id} className={`ai-live-step ai-live-step--${step.status}`}>
                          <span className="ai-live-step__icon" aria-hidden="true">
                            {step.status === 'running' ? (
                              <span className="ai-mini-pulse" />
                            ) : step.status === 'done' ? (
                              <CheckIcon size={12} />
                            ) : (
                              <CloseIcon size={12} />
                            )}
                          </span>
                          <span className="ai-live-step__label">{step.label}</span>
                          {step.detail && <span className="ai-live-step__detail">{step.detail}</span>}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          </div>

          {(pendingAttachments.length > 0 || attaching) && (
            <div className="ai-attach-bar">
              {attaching && <span className="t-xs t-muted">{en ? 'Reading file…' : 'جاري قراءة الملف…'}</span>}
              {pendingAttachments.map((att) => (
                <span key={att.id} className="ai-attach-chip">
                  {att.kind === 'image' && att.dataUrl ? (
                    <img src={att.dataUrl} alt={att.name} className="ai-attach-chip__img" />
                  ) : (
                    <FileDocIcon size={14} />
                  )}
                  <span className="ai-attach-chip__name">{att.name}</span>
                  <button
                    type="button"
                    className="ai-attach-chip__rm"
                    aria-label={en ? 'Remove attachment' : 'إزالة المرفق'}
                    onClick={() => setPendingAttachments((prev) => prev.filter((x) => x.id !== att.id))}
                  >
                    <CloseIcon size={12} />
                  </button>
                </span>
              ))}
            </div>
          )}

          {/* ChatGPT / Claude Bottom Pill Composer */}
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
                placeholder={listening
                  ? t('aiVoiceListening')
                  : webSearchMode
                    ? (en ? 'Search the live web with sources & links…' : 'ابحث مباشرة على الإنترنت بالمصادر واللينكات…')
                    : (en ? 'Message 4uLife AI — ask, search, run code, create PDFs, or control your phone…' : 'اكتب رسالتك لـ 4uLife AI — اسأل، ابحث، شغّل كود، اعمل PDF، أو تحكم في موبايلك…')}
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
                <div className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className={`ai-search-toggle ${webSearchMode ? 'ai-search-toggle--on' : ''}`}
                    aria-pressed={webSearchMode}
                    title={en ? 'Toggle Live Web Search' : 'تفعيل البحث الحي على الإنترنت'}
                    onClick={() => setWebSearchMode((v) => !v)}
                  >
                    <GlobeIcon size={14} />
                    <span>{en ? 'Search' : 'بحث ويب'}</span>
                  </button>
                  <button
                    type="button"
                    className="ai-tool-icon-btn"
                    aria-label={en ? 'Attach file or PDF' : 'رفع ملف أو PDF أو كود'}
                    title={en ? 'Attach file / PDF / code' : 'رفع ملف / PDF / كود'}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <PaperclipIcon size={16} />
                  </button>
                  <button
                    type="button"
                    className="ai-tool-icon-btn"
                    aria-label={en ? 'Upload image or photo' : 'إرسال صورة أو لقطة شاشة'}
                    title={en ? 'Upload image / camera' : 'إرسال صورة / كاميرا'}
                    onClick={() => imageInputRef.current?.click()}
                  >
                    <ImageIcon size={16} />
                  </button>
                  {speechSupported && (
                    <button
                      type="button"
                      className={`ai-tool-icon-btn ${listening ? 'ai-tool-icon-btn--active' : ''}`}
                      aria-label={listening ? t('aiVoiceListening') : t('aiVoiceStart')}
                      title={listening ? t('aiVoiceListening') : t('aiVoiceStart')}
                      onClick={toggleVoice}
                    >
                      <MicIcon size={16} />
                    </button>
                  )}
                </div>

                <div className="row" style={{ gap: 8 }}>
                  {!hasRemoteAiKey(config) && (
                    <span className="t-xs t-muted">{en ? 'Local' : 'محلي'}</span>
                  )}
                  <button
                    type="submit"
                    className="ai-send-circle"
                    aria-label={t('aiSend')}
                    disabled={(!input.trim() && pendingAttachments.length === 0) || busy}
                  >
                    {busy ? <span className="ai-send-spinner" /> : <SendArrowIcon size={17} />}
                  </button>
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
