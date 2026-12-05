import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from './Button'
import { CloseIcon, CogIcon, SparkIcon } from './icons'
import { AiSettingsCard } from './AiSettingsCard'
import { useI18n } from '../i18n/useI18n'
import { useSettings } from '../services/store'
import { hasRemoteAiKey, loadAiConfig, subscribeAiConfig } from '../services/aiConfig'
import { confirmPendingAiAction, runAiAgentTurn, type AiChatMessage } from '../services/aiAgent'
import type { PendingToolConfirmation } from '../services/aiTools'

export function AiAgentDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, language } = useI18n()
  const en = language === 'en'
  const settings = useSettings()
  const isCs = settings.workspaceTheme === 'cs'
  const navigate = useNavigate()

  const [config, setConfig] = useState(loadAiConfig)
  const [showConfig, setShowConfig] = useState(false)
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [messages, setMessages] = useState<AiChatMessage[]>([])
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => subscribeAiConfig(() => setConfig(loadAiConfig())), [])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight
  }, [messages, busy, open])

  if (!open) return null

  const modeLabel = hasRemoteAiKey(config)
    ? `${config.provider.toUpperCase()} · ${config.model}`
    : t('aiModeLocal')

  const suggestions = en
    ? (isCs
      ? [
          'Summarize my day & open tasks',
          'Add urgent task review algorithms at 20:00',
          'Set alarm Morning sprint at 07:30',
          'Start focus timer 25 min',
          'Convert 255 to hex & binary',
        ]
      : [
          'Summarize my day & tasks',
          'Switch to CS & Tech dark theme',
          'Set alarm Morning study at 07:30',
          'Start focus timer 25 min',
          'Open Tools Hub',
        ])
    : (isCs
      ? [
          'لخص يومي ومهامي النهاردة',
          'ضيف مهمة عاجلة مراجعة خوارزميات الساعة 8',
          'اظبط منبه مراجعة الصبح الساعة 7:30',
          'ابدأ تركيز 25 دقيقة',
          'حول 255 لباينري وهيكس',
        ]
      : [
          'لخص يومي ومهامي النهاردة',
          'حول لثيم حاسبات والوضع الليلي',
          'اظبط منبه مذاكرة الساعة 7:30',
          'ابدأ تركيز 25 دقيقة',
          'افتح مركز الأدوات',
        ])

  const send = async (textOverride?: string) => {
    const prompt = (textOverride ?? input).trim()
    if (!prompt || busy) return
    setInput('')
    const userMsg: AiChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      content: prompt,
      at: new Date().toISOString(),
    }
    const nextHistory = [...messages, userMsg]
    setMessages(nextHistory)
    setBusy(true)
    try {
      const result = await runAiAgentTurn(messages, prompt, (path) => navigate(path))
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
  }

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
          <div className="row" style={{ gap: 6 }}>
            <Button size="sm" variant="ghost" onClick={() => setMessages([])}>{t('aiClear')}</Button>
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
          <textarea
            value={input}
            rows={1}
            placeholder={t('aiPlaceholder')}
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
