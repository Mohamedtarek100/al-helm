import { useCallback, useEffect, useRef, useState, type ClipboardEvent, type DragEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from './Button'
import { CloseIcon, CogIcon, SparkIcon } from './icons'
import { AiSettingsCard } from './AiSettingsCard'
import { AiChatMarkdown } from './AiChatMarkdown'
import { AiTrainingPanel } from './AiTrainingPanel'
import { useI18n } from '../i18n/useI18n'
import { useSettings } from '../services/store'
import { hasRemoteAiKey, loadAiConfig, saveAiConfig, subscribeAiConfig, type AiProvider } from '../services/aiConfig'
import { getWebLlmProgress, subscribeWebLlmProgress } from '../services/webLlmEngine'
import { getWllamaProgress, subscribeWllamaProgress } from '../services/wllamaEngine'
import { signInPuterInteractive } from '../services/puterEngine'
import { addBrainQa, getBrainStats, subscribeAiBrain } from '../services/aiMemory'
import { ProgressBar } from './Display'
import { confirmPendingAiAction, runAiAgentTurn, type AiChatMessage } from '../services/aiAgent'
import type { PendingToolConfirmation } from '../services/aiTools'
import { processUploadedFile, type AiAttachment } from '../services/aiAttachments'
import {
  downloadArtifact,
  openPrintablePdfSheet,
  shareOrDownloadArtifact,
  type AiGeneratedArtifact,
} from '../services/pdfGenerator'
import { buildSandboxedHtmlDoc } from '../services/appLivePatch'

const AI_HISTORY_KEY = 'alhelm.device.aiHistory.v1'

function loadPersistedHistory(): AiChatMessage[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.localStorage.getItem(AI_HISTORY_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter((m): m is AiChatMessage =>
        Boolean(m)
        && typeof m === 'object'
        && (m.role === 'user' || m.role === 'assistant')
        && typeof m.content === 'string')
      .slice(-60)
  } catch {
    return []
  }
}

function savePersistedHistory(messages: AiChatMessage[]): void {
  if (typeof window === 'undefined') return
  try {
    const compact = messages.slice(-60).map((m) => ({
      ...m,
      pending: null,
      attachments: m.attachments?.map((a) => ({
        id: a.id,
        name: a.name,
        mimeType: a.mimeType,
        sizeBytes: a.sizeBytes,
        kind: a.kind,
      })),
      actions: m.actions?.map((act) => ({
        tool: act.tool,
        summary: act.summary,
        ok: act.ok,
      })),
    }))
    window.localStorage.setItem(AI_HISTORY_KEY, JSON.stringify(compact))
  } catch { /* quota exceeded or unavailable */ }
}

function speakText(text: string): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return
  try {
    window.speechSynthesis.cancel()
    const clean = text.replace(/\p{Extended_Pictographic}|\uFE0F|•/gu, ' ').slice(0, 600)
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

function ArtifactDownloadCard({ artifact, en }: { artifact: AiGeneratedArtifact; en: boolean }) {
  const [status, setStatus] = useState('')
  const kb = Math.max(1, Math.round(artifact.sizeBytes / 1024))
  const icon = artifact.kind === 'pdf' ? '📄' : artifact.kind === 'code' ? '💻' : '📝'

  return (
    <div className="ai-artifact-card">
      <div className="ai-artifact-card__meta">
        <span className="ai-artifact-card__icon" aria-hidden="true">{icon}</span>
        <div style={{ minWidth: 0 }}>
          <div className="ai-artifact-card__name">{artifact.filename}</div>
          <div className="t-xs t-muted">{artifact.kind.toUpperCase()} · {kb} KB</div>
        </div>
      </div>
      <div className="ai-artifact-card__actions">
        <button
          type="button"
          className="ai-code-btn ai-code-btn--run"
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

  const [config, setConfig] = useState(loadAiConfig)
  const [webLlmProg, setWebLlmProg] = useState(getWebLlmProgress)
  const [wllamaProg, setWllamaProg] = useState(getWllamaProgress)
  const [brainStats, setBrainStats] = useState(getBrainStats)
  const [showConfig, setShowConfig] = useState(false)
  const [showTrain, setShowTrain] = useState(false)
  const [teachingMsgId, setTeachingMsgId] = useState<string | null>(null)
  const [teachAnswer, setTeachAnswer] = useState('')
  const [taughtIds, setTaughtIds] = useState<Record<string, boolean>>({})
  const [input, setInput] = useState('')
  const [pendingAttachments, setPendingAttachments] = useState<AiAttachment[]>([])
  const [attaching, setAttaching] = useState(false)
  const [dragActive, setDragActive] = useState(false)
  const [busy, setBusy] = useState(false)
  const [listening, setListening] = useState(false)
  const [messages, setMessages] = useState<AiChatMessage[]>(loadPersistedHistory)
  const listRef = useRef<HTMLDivElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const imageInputRef = useRef<HTMLInputElement>(null)
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null)
  const speechSupported = Boolean(getSpeechCtor())

  useEffect(() => subscribeAiConfig(() => setConfig(loadAiConfig())), [])
  useEffect(() => subscribeWebLlmProgress(() => setWebLlmProg(getWebLlmProgress())), [])
  useEffect(() => subscribeWllamaProgress(() => setWllamaProg(getWllamaProgress())), [])
  useEffect(() => subscribeAiBrain(() => setBrainStats(getBrainStats())), [])
  useEffect(() => { savePersistedHistory(messages) }, [messages])

  useEffect(() => {
    if (!open) {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel()
      return
    }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight
  }, [messages, busy, open])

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
    setMessages((prev) => [...prev, userMsg])
    setBusy(true)
    try {
      const result = await runAiAgentTurn(snapshotHistory, displayPrompt, (path) => navigate(path), attached)
      setMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          content: result.reply,
          actions: result.actions,
          pending: result.pending,
          puterAuthNeeded: result.puterAuthNeeded,
          at: new Date().toISOString(),
        },
      ])
      if (loadAiConfig().voiceReply && result.reply) {
        speakText(result.reply)
      }
    } catch (error) {
      setMessages((prev) => [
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
  }, [busy, en, input, messages, navigate, pendingAttachments, t])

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

  const modeLabel = config.provider === 'wllama'
    ? `UNLIMITED CPU LLM · ${config.model} · 58 Tools`
    : config.provider === 'cloud'
      ? `4uLife CLOUD AI · 58 Tools`
      : config.provider === 'pollinations'
        ? `FREE GPT · Pollinations · 58 Tools`
        : config.provider === 'puter'
          ? `PUTER CLOUD AI · ${config.model}`
          : config.provider === 'webllm'
            ? `OFFLINE GPU · WebLLM (${config.model.split('-')[0]})`
            : hasRemoteAiKey(config)
              ? `${config.provider.toUpperCase()} · ${config.model}`
              : `${t('aiModeLocal')} · 58 Tools · 🧠 ${brainStats.total}`

  const suggestions = en
    ? (isCs
      ? [
          'Remember that I am building 4uLife in React + TypeScript',
          'When I say work sprint do start focus 45 min gamma & analyze my productivity',
          'Generate a PDF study plan for Algorithms & Data Structures',
          'Apply a Neon Cyber Glow live CSS style to the app',
          'Read package.json from GitHub and explain the tech stack',
        ]
      : [
          'Remember that I prefer concise Egyptian Arabic replies',
          'Generate a PDF summary of my tasks and study plan',
          'Apply a Modern Glass Cards live style to the app',
          'Analyze my productivity & execution score',
          'Switch to CS & Tech dark theme',
        ])
    : (isCs
      ? [
          'اتعلم إن اسم مشروعي 4uLife وبطوّره بـ React و TypeScript',
          'لما أقولك روتين الشغل اعمل مهمة مراجعة الكود و ابدأ تركيز 45 دقيقة جاما',
          'اعملي ملف PDF بخطة مذاكرة الخوارزميات وهياكل البيانات',
          'طبّق ستايل نيون سايبر حي على التطبيق',
          'اقرا ملف package.json من جيت هاب',
        ]
      : [
          'اتعلم إني بحب الردود السريعة والمنظمة بالعامية المصرية',
          'اعملي ملف PDF بملخص مهامي وخطة المذاكرة',
          'طبّق ستايل زجاجي حديث حي على التطبيق',
          'حلل أدائي وإنتاجيتي الآن',
          'حول لثيم حاسبات والوضع الليلي',
        ])

  const handleConfirm = async (msgId: string, pending: PendingToolConfirmation) => {
    setBusy(true)
    try {
      const record = await confirmPendingAiAction(pending, (path) => navigate(path))
      setMessages((prev) => prev.map((m) => (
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
    setMessages((prev) => prev.map((m) => (
      m.id === msgId
        ? { ...m, pending: null, content: en ? 'Action cancelled.' : 'تم إلغاء الإجراء.' }
        : m
    )))
  }

  const handleConnectPuterInline = async (msgId: string) => {
    try {
      const ok = await signInPuterInteractive()
      if (ok) {
        setMessages((prev) => prev.map((m) => (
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

  const activeDownload = config.provider === 'wllama' && wllamaProg.status === 'loading'
    ? wllamaProg
    : config.provider === 'webllm' && webLlmProg.status === 'loading'
      ? webLlmProg
      : null

  return (
    <div className="ai-drawer-backdrop" role="dialog" aria-modal="true" aria-label={t('aiTitle')} onClick={onClose}>
      <aside
        className={`ai-drawer ${dragActive ? 'ai-drawer--drag' : ''}`}
        onClick={(e) => e.stopPropagation()}
        onDragOver={(e) => { e.preventDefault(); setDragActive(true) }}
        onDragLeave={() => setDragActive(false)}
        onDrop={handleDrop}
      >
        <header className="ai-drawer__head">
          <div className="ai-drawer__brand">
            <span className="ai-drawer__avatar" aria-hidden="true"><SparkIcon size={18} /></span>
            <div>
              <h2 className="ai-drawer__title">{t('aiTitle')}</h2>
              <p className="ai-drawer__mode">
                <span className="ai-drawer__mode-dot" aria-hidden="true" />
                {modeLabel}
              </p>
            </div>
          </div>
          <div className="row" style={{ gap: 4, flexShrink: 0 }}>
            <button
              type="button"
              className="icon-btn icon-btn--ghost"
              aria-label={t('aiVoiceReplyLabel')}
              title={t('aiVoiceReplyLabel')}
              onClick={() => {
                const next = !config.voiceReply
                saveAiConfig({ voiceReply: next })
                if (!next && typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel()
              }}
            >
              {config.voiceReply ? '🔊' : '🔇'}
            </button>
            <Button size="sm" variant="ghost" onClick={() => { setMessages([]); savePersistedHistory([]) }}>{t('aiClear')}</Button>
            <button
              type="button"
              className="icon-btn icon-btn--ghost"
              aria-label={t('aiSettingsTitle')}
              title={t('aiSettingsTitle')}
              onClick={() => { setShowConfig((v) => !v); setShowTrain(false) }}
            >
              <CogIcon size={18} />
            </button>
            <button type="button" className="icon-btn icon-btn--ghost" aria-label={t('close')} onClick={onClose}>
              <CloseIcon size={18} />
            </button>
          </div>
        </header>

        {showConfig && <AiSettingsCard compact onSaved={() => setShowConfig(false)} />}
        {showTrain && <AiTrainingPanel onClose={() => setShowTrain(false)} />}

        {/* 1-Click Engine Switcher + Personal AI Brain Training Bar */}
        <div className="ai-engine-bar" role="group" aria-label={en ? 'Quick AI engine switcher' : 'اختيار محرك الذكاء الاصطناعي'}>
          <button
            type="button"
            className={`ai-engine-pill ${showTrain ? 'ai-engine-pill--active' : ''}`}
            title={en ? 'Train your personal AI Brain' : 'درّب ذاكرة الـ AI الشخصية'}
            onClick={() => { setShowTrain((v) => !v); setShowConfig(false) }}
          >
            🧠 {en ? `Train (${brainStats.total})` : `درّب (${brainStats.total})`}
          </button>
          {([
            { id: 'wllama', label: en ? '📱 CPU Unlimited' : '📱 CPU بلا حدود' },
            { id: 'pollinations', label: en ? '⚡ Free GPT' : '⚡ GPT مجاني' },
            { id: 'puter', label: en ? '☁️ Puter' : '☁️ Puter' },
            { id: 'webllm', label: en ? '🧠 GPU' : '🧠 GPU' },
            { id: 'local', label: en ? '⚙️ Instant' : '⚙️ فوري' },
          ] as Array<{ id: AiProvider; label: string }>).map((eng) => (
            <button
              key={eng.id}
              type="button"
              className={`ai-engine-pill ${config.provider === eng.id ? 'ai-engine-pill--active' : ''}`}
              onClick={() => saveAiConfig({ provider: eng.id })}
            >
              {eng.label}
            </button>
          ))}
        </div>

        {activeDownload && (
          <div style={{ padding: '8px 14px', borderBottom: '1px solid var(--line)', background: 'var(--paper-sunk)' }}>
            <ProgressBar value={activeDownload.progress} height={6} />
            <p className="t-xs t-muted" style={{ marginTop: 4 }}>{activeDownload.text}</p>
          </div>
        )}

        <div className="ai-drawer__messages" ref={listRef}>
          {messages.length === 0 && (
            <div className="ai-msg ai-msg--assistant">
              <p style={{ fontWeight: 700, marginBottom: 4 }}>{t('aiSubtitle')}</p>
              <p className="t-xs t-muted" style={{ marginBottom: 8 }}>
                {en
                  ? 'Train me in 🧠 Train above or chat directly! Upload images 🖼️ or files 📎, generate PDFs 📄, code live widgets 💻, or connect free 14,400/day Groq/Gemini (no card) in ⚙️.'
                  : 'درّبني من زر 🧠 درّب فوق أو مباشرة في الشات! ارفع صور 🖼️ أو ملفات 📎، اعمل PDF 📄، برمج أدوات حية 💻، أو شغّل CPU بلا حدود / Groq مجاني بدون فيزا من ⚙️!'}
              </p>
              <div className="ai-suggestions">
                {suggestions.map((item) => (
                  <button key={item} type="button" className="ai-suggestion" onClick={() => { void send(item) }}>
                    {item}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((msg, msgIdx) => (
            <div key={msg.id} className={`ai-msg ai-msg--${msg.role}`}>
              {msg.attachments && msg.attachments.length > 0 && (
                <div className="ai-msg-attachments">
                  {msg.attachments.map((att) => (
                    att.kind === 'image' && att.dataUrl ? (
                      <img key={att.id} src={att.dataUrl} alt={att.name} className="ai-msg-thumb" />
                    ) : (
                      <span key={att.id} className="ai-msg-filepill">
                        {att.kind === 'pdf' ? '📄' : att.kind === 'code' ? '💻' : '📎'} {att.name}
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
                    ⚡ {en ? 'Free Groq / Gemini Key (30s)' : 'مفتاح Groq / Gemini مجاني (30 ثانية)'}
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
                    <ArtifactDownloadCard key={`art-${idx}-${act.artifact!.id}`} artifact={act.artifact!} en={en} />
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

              {/* Inline Self-Training Feedback: Teach a better answer on ANY assistant reply! */}
              {msg.role === 'assistant' && findPrecedingUserPrompt(msgIdx) && (
                <div className="ai-teach-row">
                  {taughtIds[msg.id] ? (
                    <span className="t-xs" style={{ color: 'var(--clay)', fontWeight: 700 }}>
                      🧠 {en ? 'Trained & remembered ✓' : 'تم التعلم والحفظ في ذاكرتك ✓'}
                    </span>
                  ) : teachingMsgId === msg.id ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, width: '100%' }}>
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
                  ) : (
                    <button
                      type="button"
                      className="ai-teach-btn"
                      onClick={() => { setTeachingMsgId(msg.id); setTeachAnswer('') }}
                    >
                      ✏️ {en ? 'Teach better answer' : 'علّمني الرد الصح'}
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}

          {busy && (
            <div className="ai-msg ai-msg--assistant" role="status">{t('aiThinking')}</div>
          )}
        </div>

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

        <form
          className="ai-composer"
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
          <textarea
            value={input}
            rows={1}
            placeholder={listening ? t('aiVoiceListening') : t('aiPlaceholder')}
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
          <Button type="submit" variant="primary" size="sm" loading={busy} disabled={(!input.trim() && pendingAttachments.length === 0) || busy}>
            {t('aiSend')}
          </Button>
        </form>
      </aside>
    </div>
  )
}
