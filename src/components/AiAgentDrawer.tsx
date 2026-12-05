import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from './Button'
import { CloseIcon, CogIcon, SparkIcon } from './icons'
import { AiSettingsCard } from './AiSettingsCard'
import { useI18n } from '../i18n/useI18n'
import { useSettings } from '../services/store'
import { hasRemoteAiKey, loadAiConfig, saveAiConfig, subscribeAiConfig, type AiProvider } from '../services/aiConfig'
import { getWebLlmProgress, subscribeWebLlmProgress } from '../services/webLlmEngine'
import { ProgressBar } from './Display'
import { confirmPendingAiAction, runAiAgentTurn, type AiChatMessage } from '../services/aiAgent'
import type { PendingToolConfirmation } from '../services/aiTools'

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
    const compact = messages.slice(-60).map((m) => ({ ...m, pending: null }))
    window.localStorage.setItem(AI_HISTORY_KEY, JSON.stringify(compact))
  } catch { /* quota exceeded or unavailable */ }
}

function speakText(text: string): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return
  try {
    window.speechSynthesis.cancel()
    const clean = text.replace(/[•📊💡⚡🎯🎓💻🔥✅❌📘🎤🔊]/gu, ' ').slice(0, 600)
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
  const navigate = useNavigate()

  const [config, setConfig] = useState(loadAiConfig)
  const [webLlmProg, setWebLlmProg] = useState(getWebLlmProgress)
  const [showConfig, setShowConfig] = useState(false)
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [listening, setListening] = useState(false)
  const [messages, setMessages] = useState<AiChatMessage[]>(loadPersistedHistory)
  const listRef = useRef<HTMLDivElement>(null)
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null)
  const speechSupported = Boolean(getSpeechCtor())

  useEffect(() => subscribeAiConfig(() => setConfig(loadAiConfig())), [])
  useEffect(() => subscribeWebLlmProgress(() => setWebLlmProg(getWebLlmProgress())), [])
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

  const send = useCallback(async (textOverride?: string) => {
    const prompt = (textOverride ?? input).trim()
    if (!prompt || busy) return
    setInput('')
    const userMsg: AiChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      content: prompt,
      at: new Date().toISOString(),
    }
    const snapshotHistory = messages
    setMessages((prev) => [...prev, userMsg])
    setBusy(true)
    try {
      const result = await runAiAgentTurn(snapshotHistory, prompt, (path) => navigate(path))
      setMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          content: result.reply,
          actions: result.actions,
          pending: result.pending,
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
  }, [busy, input, messages, navigate, t])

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

  const modeLabel = config.provider === 'pollinations'
    ? `FREE REAL GPT · Pollinations`
    : config.provider === 'puter'
      ? `FREE CLOUD AI · Puter (${config.model})`
      : config.provider === 'webllm'
        ? `OFFLINE GPU · WebLLM (${config.model.split('-')[0]})`
        : hasRemoteAiKey(config)
          ? `${config.provider.toUpperCase()} · ${config.model}`
          : `${t('aiModeLocal')} · 43 Tools`

  const suggestions = en
    ? (isCs
      ? [
          'Add course CS50 on YouTube lessons: Week 1, Week 2, Week 3',
          'Create daily automation at 09:00 task Solve 2 LeetCode problems',
          'Analyze my productivity & execution score',
          'Plan my day automatically',
          'Explain BFS vs DFS complexity',
        ]
      : [
          'Analyze my productivity',
          'Plan my day automatically',
          'Add course UI Design on Coursera lessons: Intro, Color, Layout',
          'Switch to CS & Tech dark theme',
          'Test alarm ring',
        ])
    : (isCs
      ? [
          'ضيف كورس CS50 على YouTube دروس: Week 1, Week 2, Week 3',
          'اعمل أتمتة يومية الساعة 9 مهمة حل مسألتين خوارزميات',
          'حلل أدائي وإنتاجيتي الآن',
          'خطط يومي تلقائياً',
          'اشرحلي الفرق بين BFS و DFS',
        ]
      : [
          'حلل أدائي وإنتاجيتي الآن',
          'ضيف كورس رسم رقمي على YouTube دروس: الأساسيات, الظل والنور',
          'اعمل أتمتة يومية الساعة 8 مهمة مراجعة اليوم',
          'حول لثيم حاسبات والوضع الليلي',
          'جرّب رنين المنبه',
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

  return (
    <div className="ai-drawer-backdrop" role="dialog" aria-modal="true" aria-label={t('aiTitle')} onClick={onClose}>
      <aside className="ai-drawer" onClick={(e) => e.stopPropagation()}>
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
          <div className="row" style={{ gap: 4 }}>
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
              onClick={() => setShowConfig((v) => !v)}
            >
              <CogIcon size={18} />
            </button>
            <button type="button" className="icon-btn icon-btn--ghost" aria-label={t('close')} onClick={onClose}>
              <CloseIcon size={18} />
            </button>
          </div>
        </header>

        {showConfig && <AiSettingsCard compact onSaved={() => setShowConfig(false)} />}

        {/* 1-Click Zero-Key Real AI Engine Switcher */}
        <div className="ai-engine-bar" role="group" aria-label={en ? 'Quick AI engine switcher' : 'اختيار محرك الذكاء الاصطناعي'}>
          {([
            { id: 'pollinations', label: en ? '⚡ Free GPT' : '⚡ GPT مجاني' },
            { id: 'puter', label: en ? '☁️ Puter AI' : '☁️ Puter مجاني' },
            { id: 'webllm', label: en ? '🧠 GPU Offline' : '🧠 أوفلاين GPU' },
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

        {config.provider === 'webllm' && webLlmProg.status === 'loading' && (
          <div style={{ padding: '8px 14px', borderBottom: '1px solid var(--line)', background: 'var(--paper-sunk)' }}>
            <ProgressBar value={webLlmProg.progress} height={6} />
            <p className="t-xs t-muted" style={{ marginTop: 4 }}>{webLlmProg.text}</p>
          </div>
        )}

        <div className="ai-drawer__messages" ref={listRef}>
          {messages.length === 0 && (
            <div className="ai-msg ai-msg--assistant">
              <p style={{ fontWeight: 700, marginBottom: 4 }}>{t('aiSubtitle')}</p>
              <div className="ai-suggestions">
                {suggestions.map((item) => (
                  <button key={item} type="button" className="ai-suggestion" onClick={() => { void send(item) }}>
                    {item}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((msg) => (
            <div key={msg.id} className={`ai-msg ai-msg--${msg.role}`}>
              <div>{msg.content}</div>
              {msg.actions && msg.actions.length > 0 && (
                <div className="ai-actions-list">
                  {msg.actions.map((act, idx) => (
                    <span key={`${act.tool}-${idx}`} className={`ai-action-chip ${act.ok ? '' : 'ai-action-chip--error'}`}>
                      <span>{act.ok ? '✓' : '✕'}</span>
                      <span>{act.summary}</span>
                    </span>
                  ))}
                </div>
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
            </div>
          ))}

          {busy && (
            <div className="ai-msg ai-msg--assistant" role="status">{t('aiThinking')}</div>
          )}
        </div>

        <form
          className="ai-composer"
          onSubmit={(e) => { e.preventDefault(); void send() }}
        >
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
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                void send()
              }
            }}
          />
          <Button type="submit" variant="primary" size="sm" loading={busy} disabled={!input.trim() || busy}>
            {t('aiSend')}
          </Button>
        </form>
      </aside>
    </div>
  )
}
