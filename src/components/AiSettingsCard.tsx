import { useState } from 'react'
import { Button } from './Button'
import { Card } from './Card'
import { Field, Select, TextInput, Toggle } from './Field'
import { useToast } from './toastContext'
import { useI18n } from '../i18n/useI18n'
import {
  clearAiApiKey,
  DEFAULT_MODELS,
  loadAiConfig,
  MODEL_PRESETS,
  PROVIDER_BASE_URLS,
  saveAiConfig,
  type AiPersona,
  type AiProvider,
} from '../services/aiConfig'

export function AiSettingsCard({ compact = false, onSaved }: { compact?: boolean; onSaved?: () => void }) {
  const { t, language } = useI18n()
  const en = language === 'en'
  const { notify } = useToast()
  const initial = loadAiConfig()
  const [provider, setProvider] = useState<AiProvider>(initial.provider)
  const [apiKey, setApiKey] = useState(initial.apiKey)
  const [model, setModel] = useState(initial.model)
  const [customBaseUrl, setCustomBaseUrl] = useState(initial.customBaseUrl)
  const [persona, setPersona] = useState<AiPersona>(initial.persona)
  const [voiceReply, setVoiceReply] = useState<boolean>(initial.voiceReply)

  const changeProvider = (next: AiProvider) => {
    setProvider(next)
    setModel(DEFAULT_MODELS[next])
    if (PROVIDER_BASE_URLS[next]) {
      setCustomBaseUrl(PROVIDER_BASE_URLS[next]!)
    }
  }

  const save = () => {
    saveAiConfig({ provider, apiKey, model, customBaseUrl, persona, voiceReply })
    notify(t('aiSavedConfig'), 'success')
    onSaved?.()
  }

  const removeKey = () => {
    const cleared = clearAiApiKey()
    setProvider(cleared.provider)
    setApiKey('')
    setModel(cleared.model)
    notify(t('aiSavedConfig'), 'info')
    onSaved?.()
  }

  const providerHint = () => {
    switch (provider) {
      case 'gemini': return en ? 'Free key at aistudio.google.com — fast & strong Arabic + tools.' : 'مفتاح مجاني من Google AI Studio — قوي وسريع جداً بالعربي والأدوات.'
      case 'groq': return en ? 'Free ultra-fast Llama 3.3 70B & Qwen key at console.groq.com.' : 'مفتاح مجاني وفائق السرعة لـ Llama 3.3 70B و Qwen من console.groq.com.'
      case 'openrouter': return en ? 'Access free DeepSeek R1, Llama 3.3 & Gemini models at openrouter.ai.' : 'وصول لنماذج مجانية زي DeepSeek R1 و Llama 3.3 و Claude من openrouter.ai.'
      case 'ollama': return en ? 'Runs 100% locally on your PC (ollama serve) — no API key required!' : 'يعمل 100% محلياً على جهازك عبر Ollama بدون مفتاح API وبالمجان!'
      default: return null
    }
  }

  const content = (
    <>
      {!compact && <h2 className="section-head__title">{t('aiSettingsTitle')}</h2>}
      <p className="t-xs t-muted" style={{ marginBottom: 10 }}>{t('aiLocalOnlyNote')}</p>
      <div className="form-grid">
        <Field label={t('aiProvider')} className="form-grid__full">
          <Select value={provider} onChange={(e) => changeProvider(e.target.value as AiProvider)}>
            <option value="local">{t('aiModeLocal')}</option>
            <option value="gemini">{t('aiModeGemini')}</option>
            <option value="groq">Groq — Llama 3.3 70B / Qwen ({en ? 'Free tier' : 'مجاني فائق السرعة'})</option>
            <option value="openrouter">OpenRouter — DeepSeek R1 / Llama / Claude ({en ? 'Free + Pro' : 'نماذج مجانية واحترافية'})</option>
            <option value="openai">{t('aiModeOpenAI')}</option>
            <option value="ollama">Local Ollama / LM Studio ({en ? '100% Offline PC' : 'محلي 100% بدون مفتاح'})</option>
            <option value="custom">{t('aiModeCustom')}</option>
          </Select>
        </Field>

        <Field label={t('aiPersonaTitle')} className="form-grid__full">
          <Select value={persona} onChange={(e) => setPersona(e.target.value as AiPersona)}>
            <option value="copilot">{en ? 'Full-App Copilot (Balanced)' : 'مساعد شامل لكل التطبيق (متوازن)'}</option>
            <option value="mentor">{en ? 'Senior CS & Code Mentor' : 'مدرب برمجة وعلوم حاسب'}</option>
            <option value="planner">{en ? 'Executive Day & Course Planner' : 'مخطط يومي وكورسات تنفيذي'}</option>
            <option value="strict">{en ? 'Strict Focus & Accountability Coach' : 'كوتش التزام صارم وتركيز'}</option>
          </Select>
        </Field>

        {provider !== 'local' && (
          <>
            {provider !== 'ollama' && (
              <Field label={t('aiApiKey')} className="form-grid__full">
                <TextInput
                  type="password"
                  autoComplete="off"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder={provider === 'gemini' ? 'AIza…' : provider === 'groq' ? 'gsk_…' : provider === 'openrouter' ? 'sk-or-…' : 'sk-…'}
                />
              </Field>
            )}
            <Field label={t('aiModel')} className="form-grid__full">
              <TextInput
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder={DEFAULT_MODELS[provider]}
              />
              <div className="row row--wrap" style={{ gap: 6, marginTop: 6 }}>
                {MODEL_PRESETS[provider].map((preset) => (
                  <Button key={preset} size="sm" variant={model === preset ? 'primary' : 'ghost'} onClick={() => setModel(preset)}>
                    {preset}
                  </Button>
                ))}
              </div>
            </Field>
            {(provider === 'custom' || provider === 'ollama') && (
              <Field label={t('aiCustomUrl')} className="form-grid__full">
                <TextInput
                  value={customBaseUrl}
                  onChange={(e) => setCustomBaseUrl(e.target.value)}
                  placeholder={provider === 'ollama' ? 'http://localhost:11434/v1' : 'https://api.openai.com/v1'}
                />
              </Field>
            )}
          </>
        )}

        <div className="form-grid__full">
          <Toggle
            label={t('aiVoiceReplyLabel')}
            description={en ? 'Read AI replies aloud using device speech synthesis' : 'قراءة ردود الـ AI بالصوت تلقائياً (عربي / إنجليزي)'}
            checked={voiceReply}
            onChange={setVoiceReply}
          />
        </div>
      </div>

      {providerHint() && <p className="t-xs t-muted" style={{ marginTop: 8 }}>{providerHint()}</p>}

      <div className="row row--wrap" style={{ marginTop: 12, gap: 8 }}>
        <Button size="sm" variant="primary" onClick={save}>{t('aiSaveConfig')}</Button>
        {apiKey && (
          <Button size="sm" variant="ghost" onClick={removeKey}>{t('aiClearKey')}</Button>
        )}
      </div>
    </>
  )

  if (compact) return <div className="ai-drawer__config">{content}</div>
  return <Card className="settings-card">{content}</Card>
}
