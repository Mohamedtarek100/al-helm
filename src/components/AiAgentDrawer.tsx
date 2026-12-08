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
  StickyNoteIcon,
  TerminalIcon,
  TrashIcon,
  UndoIcon,
  VolumeIcon,
  WandSparkIcon,
  ZapBoltIcon,
} from './icons'
import { AiSettingsCard } from './AiSettingsCard'
import { AiChatMarkdown } from './AiChatMarkdown'
import { AiTrainingPanel } from './AiTrainingPanel'
import { CodeControlModal } from './CodeControlModal'
import { ConnectedAppsModal } from './ConnectedAppsModal'
import { ImageEditModal } from './ImageEditModal'
import { PdfViewerModal, type PdfViewerDocument } from './PdfViewerModal'
import { ProgressBar } from './Display'
import { useI18n } from '../i18n/useI18n'
import { useSettings } from '../services/store'
import {
  CLOUD_MODEL_OPTIONS,
  loadAiConfig,
  saveAiConfig,
  subscribeAiConfig,
  type AiProvider,
} from '../services/aiConfig'
import { getWebLlmProgress, subscribeWebLlmProgress } from '../services/webLlmEngine'
import { getWllamaProgress, subscribeWllamaProgress } from '../services/wllamaEngine'
import { signInPuterInteractive } from '../services/puterEngine'
import { addBrainQa, deleteBrainItem, getBrainStats, subscribeAiBrain } from '../services/aiMemory'
import { getConnectedAppsSummary, subscribeConnectedApps } from '../services/connectedApps'
import { loadGitHubBridgeConfig, subscribeGitHubBridge } from '../services/githubCodeBridge'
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
  subscribeDeepResearch,
  type DeepResearchDepth,
  type DeepResearchLiveState,
} from '../services/deepResearch'
import { downloadDataUrlImage } from '../services/imageEditor'
import { appendImageToActiveBoard } from '../services/whiteboardAi'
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
import { AI_TOOL_DEFS, undoAiAction, type PendingToolConfirmation, type ToolSourceItem } from '../services/aiTools'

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
    category: 'search',
    labelEn: 'Deep Research Report (Multi-Min)',
    labelAr: 'بحث عميق شامل بالمصادر (Deep Research)',
    promptEn: 'Deep research the best modern AI startup monetization models in 2026 with verified stats, comparison table, and recommendations',
    promptAr: 'ديب سيرش عن أفضل استراتيجيات بناء ونمو شركات البرمجيات والذكاء الاصطناعي في 2026 مع جدول مقارنة ومصادر موثقة',
    webSearch: true,
  },
  {
    category: 'report',
    labelEn: 'Generate Pro Image / Logo',
    labelAr: 'توليد صورة أو لوجو احترافي',
    promptEn: 'Generate a sleek minimalist futuristic tech startup logo with glowing emerald geometric cube on dark obsidian background',
    promptAr: 'صمملي صورة احترافية للوجو شركة تقنية حديثة بشكل مكعب هندسي مضيء بألوان زمردية على خلفية داكنة فخمة',
  },
  {
    category: 'report',
    labelEn: 'Clear All Open Tasks (Bulk)',
    labelAr: 'مسح كل المهام المفتوحة دفعة واحدة',
    promptEn: 'Delete all my open tasks right now in one batch',
    promptAr: 'امسح كل التسكات اللي عليا دلوقتي دفعة واحدة',
  },
  {
    category: 'report',
    labelEn: 'Full Analytics Report + Chart',
    labelAr: 'تقرير وإحصائيات شاملة + رسم بياني',
    promptEn: 'Generate a full weekly analytics report of my app data with a visual chart and top insights',
    promptAr: 'اعملي تقرير وإحصائيات شاملة عن أدائي ومهامي وتركيزي في التطبيق مع رسم بياني وتوصيات',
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
  const [deepResearchMode, setDeepResearchMode] = useState(false)
  const [deepResearchDepth, setDeepResearchDepth] = useState<DeepResearchDepth>(() => loadAiConfig().deepResearchDepth)
  const [imageMode, setImageMode] = useState(false)
  const [editingImageUrl, setEditingImageUrl] = useState<string | null>(null)
  const [studioEditModalUrl, setStudioEditModalUrl] = useState<string | null>(null)
  const [lightboxImageUrl, setLightboxImageUrl] = useState<string | null>(null)
  const [undoneIds, setUndoneIds] = useState<Record<string, string>>({})
  const [deepResearchLive, setDeepResearchLive] = useState<DeepResearchLiveState | null>(null)
  const [researchElapsed, setResearchElapsed] = useState(0)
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
  const [codeControlOpen, setCodeControlOpen] = useState(false)
  const [connectedAppsOpen, setConnectedAppsOpen] = useState(false)
  const [plusMenuOpen, setPlusMenuOpen] = useState(false)
  const [expandedResearchIds, setExpandedResearchIds] = useState<Record<string, boolean>>({})
  const [forgottenMemoryIds, setForgottenMemoryIds] = useState<Record<string, boolean>>({})
  const [connectedSummary, setConnectedSummary] = useState(getConnectedAppsSummary)
  const [ghConnected, setGhConnected] = useState(() => Boolean(loadGitHubBridgeConfig().token))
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
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const imageInputRef = useRef<HTMLInputElement>(null)
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null)
  const abortControllerRef = useRef<AbortController | null>(null)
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

  useEffect(() => subscribeAiConfig(() => {
    const next = loadAiConfig()
    setConfig(next)
    setDeepResearchDepth(next.deepResearchDepth)
  }), [])
  useEffect(() => subscribeDeepResearch((state) => setDeepResearchLive(state)), [])
  useEffect(() => {
    if (!deepResearchLive?.active) {
      setResearchElapsed(0)
      return
    }
    const tick = () => setResearchElapsed(Math.max(0, Math.floor((Date.now() - deepResearchLive.startedAt) / 1000)))
    tick()
    const id = window.setInterval(tick, 1000)
    return () => window.clearInterval(id)
  }, [deepResearchLive?.active, deepResearchLive?.startedAt])
  useEffect(() => subscribeWebLlmProgress(() => setWebLlmProg(getWebLlmProgress())), [])
  useEffect(() => subscribeWllamaProgress(() => setWllamaProg(getWllamaProgress())), [])
  useEffect(() => subscribeAiBrain(() => setBrainStats(getBrainStats())), [])
  useEffect(() => subscribeConnectedApps(() => setConnectedSummary(getConnectedAppsSummary())), [])
  useEffect(() => subscribeGitHubBridge(() => setGhConnected(Boolean(loadGitHubBridgeConfig().token))), [])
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

  const send = useCallback(async (textOverride?: string, forceSearch?: boolean, forceDeepResearch?: boolean, forceImageMode?: boolean) => {
    const prompt = (textOverride ?? input).trim()
    const attached = textOverride ? [] : pendingAttachments
    if ((!prompt && attached.length === 0) || busy) return
    const useWebSearch = forceSearch ?? webSearchMode
    const useDeepResearch = forceDeepResearch ?? deepResearchMode
    const useImageMode = forceImageMode ?? imageMode
    const targetEditImage = editingImageUrl
    setInput('')
    setLibraryOpen(false)
    setModelMenuOpen(false)
    setPlusMenuOpen(false)
    setLiveSteps([])
    if (!textOverride) {
      setPendingAttachments([])
      setEditingImageUrl(null)
    }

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
    const ac = new AbortController()
    abortControllerRef.current = ac
    try {
      const result = await runAiAgentTurn(snapshotHistory, displayPrompt, (path) => navigate(path), attached, {
        webSearchMode: useWebSearch,
        deepResearchMode: useDeepResearch,
        deepResearchDepth,
        imageMode: useImageMode,
        activeImageDataUrl: targetEditImage ?? undefined,
        signal: ac.signal,
      })
      setActiveMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          content: result.reply,
          actions: result.actions,
          sources: result.sources,
          followUps: result.followUps,
          researchStats: result.researchStats,
          learnedItems: result.learnedItems,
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
      abortControllerRef.current = null
      setBusy(false)
      setLiveSteps([])
    }
  }, [busy, deepResearchDepth, deepResearchMode, editingImageUrl, en, imageMode, input, messages, navigate, pendingAttachments, setActiveMessages, t, webSearchMode])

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
        ? (en ? '4uLife AI' : '4uLife AI')
        : activeCloudOption.labelEn.replace('Groq ', '').replace(' (14.4K/d)', ''))
    : config.provider === 'wllama'
      ? 'Qwen Offline'
      : config.provider === 'webllm'
        ? 'GPU Offline'
        : config.provider === 'local'
          ? (en ? 'Local AI' : 'محلي فوري')
          : config.model

  const connectedCount = [
    connectedSummary.gmail,
    connectedSummary.outlook,
    connectedSummary.whatsappCloud,
    connectedSummary.facebook,
  ].filter(Boolean).length

  const welcomePills = [
    {
      id: 'deep',
      icon: <GlobeIcon size={15} />,
      label: en ? 'Deep Research' : 'بحث عميق',
      action: () => {
        setDeepResearchMode(true)
        setImageMode(false)
        setWebSearchMode(false)
        textareaRef.current?.focus()
      },
    },
    {
      id: 'img',
      icon: <ImageIcon size={15} />,
      label: en ? 'Create / Edit Image' : 'إنشاء وتعديل صور',
      action: () => {
        setImageMode(true)
        setDeepResearchMode(false)
        setWebSearchMode(false)
        textareaRef.current?.focus()
      },
    },
    {
      id: 'code',
      icon: <TerminalIcon size={15} />,
      label: en ? 'App Code Control' : 'التحكم في كود التطبيق',
      action: () => setCodeControlOpen(true),
    },
    {
      id: 'apps',
      icon: <SmartphoneIcon size={15} />,
      label: en ? 'Gmail · Outlook · WA · FB' : 'ربط جيميل وواتس وفيس',
      action: () => setConnectedAppsOpen(true),
    },
    {
      id: 'report',
      icon: <BarChartIcon size={15} />,
      label: en ? 'My Analytics Report' : 'تقرير أدائي الشامل',
      action: () => {
        void send(en ? 'Generate a full weekly analytics report of my app data with a visual chart' : 'اعملي تقرير وإحصائيات شاملة عن مهامي وأدائي في التطبيق مع رسم بياني')
      },
    },
  ]

  const handleUndoTool = async (undoId: string) => {
    const res = await undoAiAction(undoId)
    setUndoneIds((prev) => ({ ...prev, [undoId]: res.summary }))
  }

  const handleSendImageToWhiteboard = (dataUrl: string, label?: string) => {
    appendImageToActiveBoard(dataUrl, label || 'AI Visual')
    navigate('/whiteboard')
    onClose()
  }

  const handleSendTextToWhiteboard = (msg: AiChatMessage) => {
    const lines = msg.content
      .split(/\r?\n/)
      .map((l) => l.replace(/^#+\s*/, '').replace(/^[-*•]\s*/, '').trim())
      .filter((l) => l.length > 3 && !l.startsWith('```'))
      .slice(0, 6)
    const nodes = lines.join('\n') || msg.content.slice(0, 220)
    void send(
      en
        ? `Create a Smart Whiteboard diagram titled "${activeConv?.title || 'AI Notes'}" with these key points:\n${nodes}`
        : `أنشئ سبورة ذكية منظمة بعنوان «${activeConv?.title || 'ملخص AI'}» بهذه النقاط:\n${nodes}`,
    )
  }

  const handleApplyStudioImageEdit = (editedDataUrl: string, summary: string) => {
    setActiveMessages((prev) => [
      ...prev,
      {
        id: `a_img_${Date.now()}`,
        role: 'assistant',
        content: en ? `Updated your image in Image Edit Studio ✨` : `تم حفظ التعديل البصري على الصورة بنجاح ✨`,
        actions: [{
          tool: 'edit_image',
          ok: true,
          summary,
          imageDataUrl: editedDataUrl,
        }],
        usedModel: 'pixel-studio',
        usedProvider: 'local',
        at: new Date().toISOString(),
      },
    ])
  }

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
            <div className="ai-chats-sidebar__footer">
              <button
                type="button"
                className="ai-sidebar-nav-btn"
                onClick={() => { setConnectedAppsOpen(true); if (!expanded) setSidebarOpen(false) }}
              >
                <SmartphoneIcon size={15} />
                <span>{en ? 'Connected Apps (Gmail·WA·FB)' : 'الحسابات المربوطة (جيميل·واتس·فيس)'}</span>
                {connectedCount > 0 && <span className="ai-sidebar-badge">{connectedCount}</span>}
              </button>
              <button
                type="button"
                className="ai-sidebar-nav-btn"
                onClick={() => { setCodeControlOpen(true); if (!expanded) setSidebarOpen(false) }}
              >
                <TerminalIcon size={15} />
                <span>{en ? 'App Code Control Studio' : 'التحكم في كود التطبيق'}</span>
                {ghConnected && <span className="ai-status-dot ai-status-dot--on" />}
              </button>
              <button
                type="button"
                className="ai-sidebar-nav-btn"
                onClick={() => { setShowTrain(true); setShowConfig(false); setLibraryOpen(false); if (!expanded) setSidebarOpen(false) }}
              >
                <BrainIcon size={15} />
                <span>{en ? `AI Brain & Auto-Learn (${brainStats.total})` : `الذاكرة والتعلم التلقائي (${brainStats.total})`}</span>
              </button>
              <button
                type="button"
                className="ai-sidebar-nav-btn"
                onClick={() => { setLibraryOpen(true); setShowTrain(false); setShowConfig(false); if (!expanded) setSidebarOpen(false) }}
              >
                <LibraryIcon size={15} />
                <span>{en ? 'Libraries, PDFs & Links' : 'المكتبات والملفات والمصادر'}</span>
              </button>
              <div className="ai-sidebar-nav-row">
                <button
                  type="button"
                  className="ai-sidebar-nav-btn"
                  style={{ flex: 1 }}
                  onClick={() => { setShowConfig(true); setShowTrain(false); setLibraryOpen(false); if (!expanded) setSidebarOpen(false) }}
                >
                  <CogIcon size={15} />
                  <span>{en ? 'AI Settings' : 'الإعدادات'}</span>
                </button>
                <button
                  type="button"
                  className={`ai-autonomy-pill ${config.unrestrictedMode ? 'ai-autonomy-pill--on' : ''}`}
                  aria-pressed={config.unrestrictedMode}
                  onClick={() => saveAiConfig({ unrestrictedMode: !config.unrestrictedMode })}
                >
                  <ZapBoltIcon size={11} />
                  <span>{config.unrestrictedMode ? (en ? 'Auto' : 'حر') : (en ? 'Ask' : 'تأكيد')}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Main Studio Column */}
        <div className="ai-studio__main">
          {/* Authentic ChatGPT Mobile 3-Part Header */}
          <header className="ai-drawer__head ai-studio__head ai-cgpt-head">
            <button
              type="button"
              className={`ai-hdr-btn ${sidebarOpen ? 'ai-hdr-btn--active' : ''}`}
              aria-label={en ? 'Menu & conversations' : 'القائمة والمحادثات'}
              title={en ? 'Menu & conversations' : 'القائمة والمحادثات'}
              onClick={() => setSidebarOpen((v) => !v)}
            >
              <SidebarPanelIcon size={18} />
            </button>

            <div className="ai-model-picker-wrap ai-cgpt-head__center">
              <button
                type="button"
                className="ai-model-selector ai-cgpt-model-pill"
                aria-expanded={modelMenuOpen}
                onClick={() => {
                  setModelMenuOpen((v) => !v)
                  setShowConfig(false)
                  setShowTrain(false)
                  setLibraryOpen(false)
                  setPlusMenuOpen(false)
                }}
              >
                <span className="ai-drawer__mode-dot" aria-hidden="true" />
                <span className="ai-model-selector__label">{currentModelPill}</span>
                <ChevronDownIcon size={14} className="ai-model-selector__caret" />
              </button>

              {modelMenuOpen && (
                <div className="ai-model-menu ai-cgpt-model-menu" role="menu" aria-label={en ? 'Select AI model' : 'اختر الموديل'}>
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

            <div className="row" style={{ gap: 2, flexShrink: 0 }}>
              <button
                type="button"
                className="ai-hdr-btn"
                aria-label={en ? 'New Chat' : 'محادثة جديدة'}
                title={en ? 'New Chat' : 'محادثة جديدة'}
                onClick={() => setConvState((prev) => createNewConversation(prev.conversations, defaultChatTitle))}
              >
                <EditIcon size={17} />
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
              <button type="button" className="ai-hdr-btn" aria-label={t('close')} onClick={onClose}>
                <CloseIcon size={18} />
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
                <div className="ai-welcome-hub ai-cgpt-welcome">
                  <div className="ai-welcome-hub__orb" aria-hidden="true">
                    <BotSparkIcon size={26} />
                  </div>
                  <h3 className="ai-welcome-hub__title">
                    {en
                      ? (isCs ? 'What can I help with?' : 'How can I help today?')
                      : (isCs ? 'أقدر أساعدك في إيه النهاردة؟' : 'أهلاً! نبدأ بإيه النهاردة؟')}
                  </h3>
                  <div className="ai-cgpt-welcome-pills">
                    {welcomePills.map((pill) => (
                      <button
                        key={pill.id}
                        type="button"
                        className="ai-cgpt-pill-btn"
                        onClick={pill.action}
                      >
                        <span className="ai-cgpt-pill-btn__icon" aria-hidden="true">{pill.icon}</span>
                        <span>{pill.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {messages.map((msg, msgIdx) => (
                <div key={msg.id} className={`ai-msg ai-msg--${msg.role} ai-cgpt-msg ai-cgpt-msg--${msg.role}`}>
                  {/* Collapsible ChatGPT-Style Deep Research Report Pill */}
                  {msg.role === 'assistant' && msg.researchStats && (
                    <div className="ai-dr-summary-wrap">
                      <button
                        type="button"
                        className="ai-dr-summary-pill"
                        onClick={() => setExpandedResearchIds((p) => ({ ...p, [msg.id]: !p[msg.id] }))}
                      >
                        <GlobeIcon size={13} />
                        <span>
                          {en
                            ? `Deep Research · ${msg.researchStats.sourcesFound} sources · ${Math.floor(msg.researchStats.durationSeconds / 60)}m ${msg.researchStats.durationSeconds % 60}s${msg.researchStats.usedChatContext ? ' · Chat-aware' : ''}`
                            : `بحث عميق · ${msg.researchStats.sourcesFound} مصدر · ${Math.floor(msg.researchStats.durationSeconds / 60)}د ${msg.researchStats.durationSeconds % 60}ث${msg.researchStats.usedChatContext ? ' · راجع سياق الشات' : ''}`}
                        </span>
                        <ChevronDownIcon size={13} style={{ transform: expandedResearchIds[msg.id] ? 'rotate(180deg)' : undefined, transition: 'transform 0.15s' }} />
                      </button>
                      {expandedResearchIds[msg.id] && (
                        <div className="ai-dr-summary-details">
                          {msg.researchStats.resolvedTopic && (
                            <p className="t-xs" style={{ margin: '0 0 6px', fontWeight: 700 }}>
                              {en ? `Topic: ${msg.researchStats.resolvedTopic}` : `موضوع البحث: ${msg.researchStats.resolvedTopic}`}
                            </p>
                          )}
                          <p className="t-xs t-muted" style={{ margin: 0 }}>
                            {en
                              ? `${msg.researchStats.queriesRun} searches · ${msg.researchStats.pagesRead} pages read · ${msg.researchStats.wavesCompleted} verification waves${msg.usedModel ? ` · ${formatModelBadge(msg.usedModel, msg.usedProvider)}` : ''}`
                              : `${msg.researchStats.queriesRun} استعلامات · ${msg.researchStats.pagesRead} صفحة مقروءة · ${msg.researchStats.wavesCompleted} موجات تحقق${msg.usedModel ? ` · ${formatModelBadge(msg.usedModel, msg.usedProvider)}` : ''}`}
                          </p>
                        </div>
                      )}
                    </div>
                  )}

                  {/* ChatGPT-Style Silent Auto-Learned Memory Badge */}
                  {msg.role === 'assistant' && msg.learnedItems && msg.learnedItems.length > 0 && (
                    <div className="ai-learned-strip">
                      {msg.learnedItems.filter((it) => !forgottenMemoryIds[it.id]).map((it) => (
                        <div key={it.id} className="ai-learned-pill">
                          <BrainIcon size={12} />
                          <span>
                            {en ? `Memory updated: ${it.title}` : `تم تحديث الذاكرة تلقائياً: ${it.content.slice(0, 52)}`}
                          </span>
                          <button
                            type="button"
                            className="ai-learned-pill__btn"
                            onClick={() => setShowTrain(true)}
                          >
                            {en ? 'Manage' : 'عرض'}
                          </button>
                          <button
                            type="button"
                            className="ai-learned-pill__btn"
                            onClick={() => {
                              deleteBrainItem(it.id)
                              setForgottenMemoryIds((p) => ({ ...p, [it.id]: true }))
                            }}
                          >
                            {en ? 'Forget' : 'نسيان'}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {msg.attachments && msg.attachments.length > 0 && (
                    <div className="ai-msg-attachments">
                      {msg.attachments.map((att) => (
                        att.kind === 'image' && att.dataUrl ? (
                          <div key={att.id} className="ai-msg-thumb-wrap">
                            <img
                              src={att.dataUrl}
                              alt={att.name}
                              className="ai-msg-thumb"
                              onClick={() => setLightboxImageUrl(att.dataUrl!)}
                            />
                            <div className="ai-msg-thumb-actions">
                              <button
                                type="button"
                                className="ai-code-btn"
                                onClick={() => {
                                  setEditingImageUrl(att.dataUrl!)
                                  setImageMode(true)
                                  textareaRef.current?.focus()
                                }}
                              >
                                <WandSparkIcon size={11} />
                                <span>{en ? 'AI Edit' : 'تعديل AI'}</span>
                              </button>
                              <button
                                type="button"
                                className="ai-code-btn"
                                onClick={() => setStudioEditModalUrl(att.dataUrl!)}
                              >
                                <EditIcon size={11} />
                                <span>{en ? 'Studio' : 'فلاتر/نص'}</span>
                              </button>
                            </div>
                          </div>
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
                            {act.undoId && !undoneIds[act.undoId] && (
                              <button
                                type="button"
                                className="ai-undo-btn"
                                onClick={() => { void handleUndoTool(act.undoId!) }}
                              >
                                <UndoIcon size={11} />
                                <span>{en ? 'Undo' : 'تراجع'}</span>
                              </button>
                            )}
                            {act.undoId && undoneIds[act.undoId] && (
                              <span className="ai-undo-done">✓ {en ? 'Restored' : 'تم الاسترجاع'}</span>
                            )}
                          </span>
                        ))}
                      </div>

                      {/* Generated / Edited Inline High-Res Images */}
                      {msg.actions.filter((a) => a.imageDataUrl).map((act, idx) => (
                        <div key={`genimg-${idx}`} className="ai-gen-image-card">
                          <button
                            type="button"
                            className="ai-gen-image-card__preview"
                            onClick={() => setLightboxImageUrl(act.imageDataUrl!)}
                            aria-label={en ? 'View full image' : 'تكبير الصورة'}
                          >
                            <img src={act.imageDataUrl} alt={act.imagePrompt || act.summary} />
                          </button>
                          <div className="ai-gen-image-card__bar">
                            <button
                              type="button"
                              className="ai-code-btn ai-code-btn--run"
                              onClick={() => downloadDataUrlImage(act.imageDataUrl!, `4ulife-ai-${Date.now()}.png`)}
                            >
                              <DownloadIcon size={12} />
                              <span>{en ? 'Download' : 'تحميل'}</span>
                            </button>
                            <button
                              type="button"
                              className="ai-code-btn"
                              onClick={() => {
                                setEditingImageUrl(act.imageDataUrl!)
                                setImageMode(true)
                                textareaRef.current?.focus()
                              }}
                            >
                              <WandSparkIcon size={12} />
                              <span>{en ? 'Edit with AI' : 'عدّل بالـ AI'}</span>
                            </button>
                            <button
                              type="button"
                              className="ai-code-btn"
                              onClick={() => setStudioEditModalUrl(act.imageDataUrl!)}
                            >
                              <EditIcon size={12} />
                              <span>{en ? 'Filters / Text' : 'فلاتر وقص ونص'}</span>
                            </button>
                            <button
                              type="button"
                              className="ai-code-btn"
                              onClick={() => handleSendImageToWhiteboard(act.imageDataUrl!, act.imagePrompt?.slice(0, 40))}
                            >
                              <StickyNoteIcon size={12} />
                              <span>{en ? 'To Whiteboard' : 'للسبورة'}</span>
                            </button>
                          </div>
                        </div>
                      ))}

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
                    <div className="ai-confirm-card ai-cgpt-confirm" style={{ marginTop: 10 }}>
                      <div className="row row--between" style={{ gap: 8 }}>
                        <strong className="t-xs">
                          {msg.pending.codeDiff
                            ? (en ? `Code Edit Approval · ${msg.pending.codeDiff.path}` : `موافقة على تعديل الكود · ${msg.pending.codeDiff.path}`)
                            : t('aiConfirmAction')}
                        </strong>
                        {msg.pending.codeDiff?.branch && (
                          <span className="ai-diff-branch">{msg.pending.codeDiff.branch}</span>
                        )}
                      </div>

                      {msg.pending.codeDiff ? (
                        <div className="ai-code-diff-box" dir="ltr">
                          <div className="ai-code-diff-msg">{msg.pending.codeDiff.message}</div>
                          {msg.pending.codeDiff.removed && (
                            <pre className="ai-code-diff-del">
                              {msg.pending.codeDiff.removed.split('\n').slice(0, 14).map((l) => `- ${l}`).join('\n')}
                            </pre>
                          )}
                          {msg.pending.codeDiff.added && (
                            <pre className="ai-code-diff-add">
                              {msg.pending.codeDiff.added.split('\n').slice(0, 14).map((l) => `+ ${l}`).join('\n')}
                            </pre>
                          )}
                        </div>
                      ) : (
                        <code className="t-xs">{msg.pending.description}</code>
                      )}

                      <div className="row" style={{ gap: 8, marginTop: 6 }}>
                        <Button size="sm" variant="primary" loading={busy} onClick={() => { void handleConfirm(msg.id, msg.pending!) }}>
                          {msg.pending.codeDiff
                            ? (en ? 'Approve & Apply Edit' : 'موافقة وتطبيق التعديل')
                            : t('aiConfirmRun')}
                        </Button>
                        <Button size="sm" variant="ghost" disabled={busy} onClick={() => handleCancelConfirm(msg.id)}>
                          {t('aiConfirmCancel')}
                        </Button>
                      </div>
                    </div>
                  )}

                  {/* Minimal ChatGPT Icon-Only Action Row */}
                  {msg.role === 'assistant' && (
                    <div className="ai-msg-toolbar ai-cgpt-actions">
                      <button type="button" className="ai-cgpt-act-btn" title={en ? 'Copy' : 'نسخ'} aria-label={en ? 'Copy' : 'نسخ'} onClick={() => { void handleCopyReply(msg) }}>
                        {copiedId === msg.id ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
                      </button>
                      <button type="button" className="ai-cgpt-act-btn" title={en ? 'Listen' : 'استماع'} aria-label={en ? 'Listen' : 'استماع'} onClick={() => speakText(msg.content)}>
                        <VolumeIcon size={14} />
                      </button>
                      <button type="button" className="ai-cgpt-act-btn" title={en ? 'Open PDF' : 'فتح PDF'} aria-label={en ? 'Open PDF' : 'فتح PDF'} onClick={() => handleExportReplyAsPdf(msg)}>
                        <FileDocIcon size={14} />
                      </button>
                      <button type="button" className="ai-cgpt-act-btn" title={en ? 'Send to Whiteboard' : 'إرسال للسبورة'} aria-label={en ? 'Send to Whiteboard' : 'إرسال للسبورة'} disabled={busy} onClick={() => handleSendTextToWhiteboard(msg)}>
                        <StickyNoteIcon size={14} />
                      </button>
                      {findPrecedingUserPrompt(msgIdx) && (
                        <>
                          <button
                            type="button"
                            className="ai-cgpt-act-btn"
                            title={en ? 'Regenerate' : 'إعادة التوليد'}
                            aria-label={en ? 'Regenerate' : 'إعادة التوليد'}
                            disabled={busy}
                            onClick={() => { void send(findPrecedingUserPrompt(msgIdx)) }}
                          >
                            <RefreshIcon size={14} />
                          </button>
                          <button
                            type="button"
                            className={`ai-cgpt-act-btn ${taughtIds[msg.id] ? 'ai-cgpt-act-btn--done' : ''}`}
                            title={en ? 'Teach ideal answer' : 'علّمني الرد الصح'}
                            aria-label={en ? 'Teach ideal answer' : 'علّمني الرد الصح'}
                            onClick={() => { setTeachingMsgId(teachingMsgId === msg.id ? null : msg.id); setTeachAnswer('') }}
                          >
                            <BrainIcon size={14} />
                          </button>
                        </>
                      )}
                      {msg.usedModel && (
                        <span className="ai-cgpt-model-foot">{formatModelBadge(msg.usedModel, msg.usedProvider)}</span>
                      )}
                    </div>
                  )}

                  {/* Context-Aware 1-Tap Follow-Up Suggestions on the Latest Assistant Reply */}
                  {msg.role === 'assistant' && msgIdx === messages.length - 1 && !busy && msg.followUps && msg.followUps.length > 0 && (
                    <div className="ai-followups-row" aria-label={en ? 'Suggested follow-ups' : 'اقتراحات متابعة'}>
                      {msg.followUps.map((q) => (
                        <button
                          key={q}
                          type="button"
                          className="ai-followup-chip"
                          onClick={() => { void send(q) }}
                        >
                          <WandSparkIcon size={12} />
                          <span>{q}</span>
                        </button>
                      ))}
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

              {/* Sleek ChatGPT / Gemini Deep Research Live Progress Card */}
              {busy && deepResearchLive?.active ? (
                <div className="ai-cgpt-research-live" role="status" aria-live="polite">
                  <div className="ai-cgpt-research-live__top">
                    <div className="row" style={{ gap: 8, minWidth: 0 }}>
                      <span className="ai-live-spinner" aria-hidden="true" />
                      <div style={{ minWidth: 0 }}>
                        <strong className="t-xs" style={{ display: 'block', fontWeight: 800 }}>
                          {en ? 'Researching…' : 'جاري البحث العميق…'}
                        </strong>
                        <span className="t-xs t-muted" style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {deepResearchLive.resolvedTopic || deepResearchLive.phaseLabel}
                        </span>
                      </div>
                    </div>
                    <div className="row" style={{ gap: 6, flexShrink: 0 }}>
                      <span className="ai-cgpt-timer">
                        {String(Math.floor(researchElapsed / 60)).padStart(2, '0')}:{String(researchElapsed % 60).padStart(2, '0')}
                      </span>
                      <button
                        type="button"
                        className="ai-code-btn"
                        onClick={() => abortControllerRef.current?.abort()}
                      >
                        {en ? 'Write now' : 'اكتب الآن'}
                      </button>
                    </div>
                  </div>

                  <ProgressBar
                    value={Math.min(96, Math.round((deepResearchLive.phaseIndex / Math.max(1, deepResearchLive.totalPhases)) * 100))}
                    height={3}
                  />

                  <details className="ai-cgpt-research-details">
                    <summary className="t-xs t-muted">
                      {en
                        ? `${deepResearchLive.sourcesFound} sources · ${deepResearchLive.pagesRead} pages read · ${deepResearchLive.phaseLabel}`
                        : `${deepResearchLive.sourcesFound} مصدر · ${deepResearchLive.pagesRead} صفحة مقروءة · ${deepResearchLive.phaseLabel}`}
                    </summary>
                    {deepResearchLive.log.length > 0 && (
                      <ul className="ai-live-steps ai-deep-log" style={{ marginTop: 6 }}>
                        {deepResearchLive.log.slice(-6).map((step) => (
                          <li key={step.id} className={`ai-live-step ai-live-step--${step.status}`}>
                            <span className="ai-live-step__icon" aria-hidden="true">
                              {step.status === 'running' ? <span className="ai-mini-pulse" /> : step.status === 'done' ? <CheckIcon size={11} /> : <CloseIcon size={11} />}
                            </span>
                            <span className="ai-live-step__label">{step.text}</span>
                            {step.detail && <span className="ai-live-step__detail">{step.detail}</span>}
                          </li>
                        ))}
                      </ul>
                    )}
                    {deepResearchLive.recentSources.length > 0 && (
                      <div className="ai-deep-domains" style={{ marginTop: 6 }}>
                        {deepResearchLive.recentSources.slice(-6).map((s) => (
                          <span key={s.url} className="ai-deep-domain-pill">{s.source || hostOfUrl(s.url)}</span>
                        ))}
                      </div>
                    )}
                  </details>
                </div>
              ) : busy && (
                <div className="ai-live-timeline" role="status" aria-live="polite">
                  <div className="ai-live-timeline__head" style={{ justifyContent: 'space-between', width: '100%' }}>
                    <div className="row" style={{ gap: 8 }}>
                      <span className="ai-live-spinner" aria-hidden="true" />
                      <span>
                        {liveSteps.length > 0
                          ? liveSteps[liveSteps.length - 1].label
                          : t('aiThinking')}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="ai-code-btn"
                      onClick={() => abortControllerRef.current?.abort()}
                    >
                      {en ? 'Stop' : 'إيقاف'}
                    </button>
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

          {(pendingAttachments.length > 0 || attaching || editingImageUrl) && (
            <div className="ai-attach-bar">
              {editingImageUrl && (
                <span className="ai-attach-chip ai-attach-chip--edit">
                  <img src={editingImageUrl} alt="Editing target" className="ai-attach-chip__img" />
                  <span className="ai-attach-chip__name">{en ? 'Editing this image — describe changes' : 'تعديل هذه الصورة — اكتب التعديل'}</span>
                  <button
                    type="button"
                    className="ai-attach-chip__rm"
                    aria-label={en ? 'Cancel image edit' : 'إلغاء تعديل الصورة'}
                    onClick={() => setEditingImageUrl(null)}
                  >
                    <CloseIcon size={12} />
                  </button>
                </span>
              )}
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

            <div className="ai-cgpt-composer-wrap">
              {plusMenuOpen && (
                <div className="ai-plus-sheet" role="menu" aria-label={en ? 'Tools & actions' : 'الأدوات والإضافات'}>
                  <button
                    type="button"
                    className={`ai-plus-item ${deepResearchMode ? 'ai-plus-item--active' : ''}`}
                    onClick={() => {
                      setDeepResearchMode((v) => !v)
                      setImageMode(false)
                      setWebSearchMode(false)
                      setPlusMenuOpen(false)
                      textareaRef.current?.focus()
                    }}
                  >
                    <GlobeIcon size={16} />
                    <span>{en ? 'Deep Research (Chat-Aware)' : 'بحث عميق (Deep Research)'}</span>
                  </button>
                  <button
                    type="button"
                    className={`ai-plus-item ${imageMode ? 'ai-plus-item--active' : ''}`}
                    onClick={() => {
                      setImageMode((v) => !v)
                      setDeepResearchMode(false)
                      setWebSearchMode(false)
                      setPlusMenuOpen(false)
                      textareaRef.current?.focus()
                    }}
                  >
                    <WandSparkIcon size={16} />
                    <span>{en ? 'Create / Edit Image' : 'توليد أو تعديل صورة'}</span>
                  </button>
                  <button
                    type="button"
                    className={`ai-plus-item ${webSearchMode ? 'ai-plus-item--active' : ''}`}
                    onClick={() => {
                      setWebSearchMode((v) => !v)
                      setDeepResearchMode(false)
                      setImageMode(false)
                      setPlusMenuOpen(false)
                      textareaRef.current?.focus()
                    }}
                  >
                    <SearchIcon size={16} />
                    <span>{en ? 'Live Web Search' : 'بحث حي على الإنترنت'}</span>
                  </button>
                  <div className="ai-plus-divider" />
                  <button type="button" className="ai-plus-item" onClick={() => { setPlusMenuOpen(false); imageInputRef.current?.click() }}>
                    <ImageIcon size={16} />
                    <span>{en ? 'Upload Photo / Screenshot' : 'إرسال صورة أو لقطة شاشة'}</span>
                  </button>
                  <button type="button" className="ai-plus-item" onClick={() => { setPlusMenuOpen(false); fileInputRef.current?.click() }}>
                    <PaperclipIcon size={16} />
                    <span>{en ? 'Attach File / PDF / Code' : 'إرفاق ملف أو PDF أو كود'}</span>
                  </button>
                  <div className="ai-plus-divider" />
                  <button type="button" className="ai-plus-item" onClick={() => { setPlusMenuOpen(false); setCodeControlOpen(true) }}>
                    <TerminalIcon size={16} />
                    <span>{en ? 'App Code Control Studio' : 'التحكم في كود التطبيق'}</span>
                  </button>
                  <button type="button" className="ai-plus-item" onClick={() => { setPlusMenuOpen(false); setConnectedAppsOpen(true) }}>
                    <SmartphoneIcon size={16} />
                    <span>{en ? 'Gmail · Outlook · WhatsApp · FB' : 'ربط جيميل وأوت لوك وواتس وفيس'}</span>
                  </button>
                </div>
              )}

              <div className="ai-composer-pill ai-cgpt-capsule">
                {(deepResearchMode || imageMode || webSearchMode) && (
                  <div className="ai-active-mode-bar">
                    {deepResearchMode && (
                      <>
                        <span className="ai-mode-chip ai-mode-chip--deep">
                          <GlobeIcon size={12} />
                          <span>{en ? 'Deep Research' : 'بحث عميق'}</span>
                          <button type="button" aria-label={en ? 'Disable Deep Research' : 'إلغاء البحث العميق'} onClick={() => setDeepResearchMode(false)}>
                            <CloseIcon size={11} />
                          </button>
                        </span>
                        <div className="row" style={{ gap: 4 }}>
                          {([
                            { id: 'fast', label: en ? 'Fast' : 'سريع' },
                            { id: 'deep', label: en ? 'Deep' : 'عميق' },
                            { id: 'ultra', label: en ? 'Ultra' : 'شامل' },
                          ] as Array<{ id: DeepResearchDepth; label: string }>).map((d) => (
                            <button
                              key={d.id}
                              type="button"
                              className={`ai-depth-btn ${deepResearchDepth === d.id ? 'ai-depth-btn--active' : ''}`}
                              onClick={() => {
                                setDeepResearchDepth(d.id)
                                saveAiConfig({ deepResearchDepth: d.id })
                              }}
                            >
                              {d.label}
                            </button>
                          ))}
                        </div>
                      </>
                    )}
                    {imageMode && (
                      <span className="ai-mode-chip ai-mode-chip--img">
                        <WandSparkIcon size={12} />
                        <span>{en ? 'Image Mode' : 'وضع الصور'}</span>
                        <button type="button" aria-label={en ? 'Disable Image Mode' : 'إلغاء وضع الصور'} onClick={() => setImageMode(false)}>
                          <CloseIcon size={11} />
                        </button>
                      </span>
                    )}
                    {webSearchMode && (
                      <span className="ai-mode-chip ai-mode-chip--web">
                        <SearchIcon size={12} />
                        <span>{en ? 'Web Search' : 'بحث الإنترنت'}</span>
                        <button type="button" aria-label={en ? 'Disable Web Search' : 'إلغاء البحث'} onClick={() => setWebSearchMode(false)}>
                          <CloseIcon size={11} />
                        </button>
                      </span>
                    )}
                  </div>
                )}

                <div className="ai-cgpt-capsule__row">
                  <button
                    type="button"
                    className={`ai-plus-circle ${plusMenuOpen ? 'ai-plus-circle--open' : ''}`}
                    aria-label={en ? 'Tools, attachments & integrations' : 'أدوات ومرفقات وربط التطبيقات'}
                    aria-expanded={plusMenuOpen}
                    onClick={() => {
                      setPlusMenuOpen((v) => !v)
                      setModelMenuOpen(false)
                    }}
                  >
                    <PlusIcon size={18} />
                  </button>

                  <textarea
                    ref={textareaRef}
                    value={input}
                    rows={1}
                    placeholder={listening
                      ? t('aiVoiceListening')
                      : editingImageUrl
                        ? (en ? 'Describe how to edit this image…' : 'اكتب التعديل على الصورة…')
                        : deepResearchMode
                          ? (en ? 'Ask anything for Deep Research (understands this chat)…' : 'اطلب بحث عميق (بيفهم سياق كلامنا في الشات)…')
                          : imageMode
                            ? (en ? 'Describe an image to create or edit…' : 'اوصف صورة نعملها أو نعدّلها…')
                            : webSearchMode
                              ? (en ? 'Search the live web…' : 'ابحث على الإنترنت…')
                              : (en ? 'Ask anything' : 'اسأل أي حاجة…')}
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

                  <div className="row" style={{ gap: 6, flexShrink: 0 }}>
                    {speechSupported && !busy && (
                      <button
                        type="button"
                        className={`ai-tool-icon-btn ${listening ? 'ai-tool-icon-btn--active' : ''}`}
                        aria-label={listening ? t('aiVoiceListening') : t('aiVoiceStart')}
                        onClick={toggleVoice}
                      >
                        <MicIcon size={17} />
                      </button>
                    )}
                    {busy ? (
                      <button
                        type="button"
                        className="ai-send-circle ai-send-circle--stop"
                        aria-label={en ? 'Stop' : 'إيقاف'}
                        onClick={() => abortControllerRef.current?.abort()}
                      >
                        <span className="ai-stop-square" />
                      </button>
                    ) : (
                      <button
                        type="submit"
                        className="ai-send-circle"
                        aria-label={t('aiSend')}
                        disabled={!input.trim() && pendingAttachments.length === 0}
                      >
                        <SendArrowIcon size={17} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </form>
        </div>
      </aside>

      <PdfViewerModal doc={viewerDoc} en={en} onClose={() => setViewerDoc(null)} />
      <CodeControlModal
        open={codeControlOpen}
        en={en}
        onClose={() => setCodeControlOpen(false)}
        onRunPrompt={(prompt) => { void send(prompt) }}
      />
      <ConnectedAppsModal
        open={connectedAppsOpen}
        en={en}
        onClose={() => setConnectedAppsOpen(false)}
        onRunPrompt={(prompt) => { void send(prompt) }}
      />
      <ImageEditModal
        sourceDataUrl={studioEditModalUrl}
        en={en}
        onClose={() => setStudioEditModalUrl(null)}
        onApply={handleApplyStudioImageEdit}
      />
      {lightboxImageUrl && (
        <div
          className="ai-lightbox-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={en ? 'Image preview' : 'معاينة الصورة'}
          onClick={() => setLightboxImageUrl(null)}
        >
          <div className="ai-lightbox" onClick={(e) => e.stopPropagation()}>
            <img src={lightboxImageUrl} alt="Preview" />
            <div className="ai-lightbox__bar">
              <Button size="sm" variant="primary" leadingIcon={<DownloadIcon size={14} />} onClick={() => downloadDataUrlImage(lightboxImageUrl, '4ulife-ai-image.png')}>
                {en ? 'Download PNG' : 'تحميل PNG'}
              </Button>
              <Button size="sm" variant="secondary" onClick={() => { setStudioEditModalUrl(lightboxImageUrl); setLightboxImageUrl(null) }}>
                {en ? 'Edit Studio' : 'استوديو التعديل'}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setLightboxImageUrl(null)}>
                {en ? 'Close' : 'إغلاق'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
