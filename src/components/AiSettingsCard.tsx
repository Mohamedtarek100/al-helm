import { useState } from 'react'
import { Button } from './Button'
import { Card } from './Card'
import { Field, Select, TextInput } from './Field'
import { useToast } from './toastContext'
import { useI18n } from '../i18n/useI18n'
import {
  clearAiApiKey,
  DEFAULT_MODELS,
  loadAiConfig,
  MODEL_PRESETS,
  saveAiConfig,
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

  const changeProvider = (next: AiProvider) => {
    setProvider(next)
    setModel(DEFAULT_MODELS[next])
  }

  const save = () => {
    saveAiConfig({ provider, apiKey, model, customBaseUrl })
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

  const content = (
    <>
      {!compact && <h2 className="section-head__title">{t('aiSettingsTitle')}</h2>}
      <p className="t-xs t-muted" style={{ marginBottom: 10 }}>{t('aiLocalOnlyNote')}</p>
      <div className="form-grid">
        <Field label={t('aiProvider')} className="form-grid__full">
          <Select value={provider} onChange={(e) => changeProvider(e.target.value as AiProvider)}>
            <option value="local">{t('aiModeLocal')}</option>
            <option value="gemini">{t('aiModeGemini')}</option>
            <option value="openai">{t('aiModeOpenAI')}</option>
            <option value="custom">{t('aiModeCustom')}</option>
          </Select>
        </Field>

        {provider !== 'local' && (
          <>
            <Field label={t('aiApiKey')} className="form-grid__full">
              <TextInput
                type="password"
                autoComplete="off"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder={provider === 'gemini' ? 'AIza…' : 'sk-…'}
              />
            </Field>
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
            {provider === 'custom' && (
              <Field label={t('aiCustomUrl')} className="form-grid__full">
                <TextInput
                  value={customBaseUrl}
                  onChange={(e) => setCustomBaseUrl(e.target.value)}
                  placeholder="https://api.openai.com/v1"
                />
              </Field>
            )}
          </>
        )}
      </div>
      <div className="row row--wrap" style={{ marginTop: 12, gap: 8 }}>
        <Button size="sm" variant="primary" onClick={save}>{t('aiSaveConfig')}</Button>
        {apiKey && (
          <Button size="sm" variant="ghost" onClick={removeKey}>{t('aiClearKey')}</Button>
        )}
        {provider === 'gemini' && (
          <span className="t-xs t-muted">{en ? 'Free key from Google AI Studio' : 'مفتاح من Google AI Studio'}</span>
        )}
      </div>
    </>
  )

  if (compact) return <div className="ai-drawer__config">{content}</div>
  return <Card className="settings-card">{content}</Card>
}
