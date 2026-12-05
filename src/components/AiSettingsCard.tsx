import { useEffect, useState } from 'react'
import { Button } from './Button'
import { Card } from './Card'
import { Field, Select, TextInput, Toggle } from './Field'
import { ProgressBar } from './Display'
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
import {
  ensureWebLlmEngine,
  getWebLlmProgress,
  isWebGpuAvailable,
  subscribeWebLlmProgress,
} from '../services/webLlmEngine'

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
  const [webLlmProg, setWebLlmProg] = useState(getWebLlmProgress)

  useEffect(() => subscribeWebLlmProgress(() => setWebLlmProg(getWebLlmProgress())), [])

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

  const preloadWebLlm = async () => {
    saveAiConfig({ provider: 'webllm', model, persona, voiceReply })
    try {
      await ensureWebLlmEngine(model)
      notify(en ? `Model ${model} ready offline in WebGPU!` : `النموذج ${model} جاهز أوفلاين على كارت الشاشة!`, 'success')
    } catch (error) {
      notify(error instanceof Error ? error.message : t('retry'), 'danger')
    }
  }

  const needsKey = provider === 'gemini' || provider === 'groq' || provider === 'openrouter' || provider === 'openai' || provider === 'custom'
  const optionalKey = provider === 'pollinations'

  const providerHint = () => {
    switch (provider) {
      case 'pollinations':
        return en
          ? 'Open-source GitHub project (pollinations/pollinations) — REAL GPT + 54 App Tools (PDF, Code, Live Patches, GitHub) out of the box with ZERO API key! Images auto-route through Puter Vision.'
          : 'مشروع مفتوح المصدر على GitHub (pollinations/pollinations) — نموذج GPT حقيقي + 54 أداة (PDF، برمجة، تعديل التطبيق، GitHub) شغال فوراً بدون API Key! والصور تُحلّل تلقائياً عبر Puter Vision.'
      case 'puter':
        return en
          ? 'Open-source GitHub SDK (HeyPuter/puter) — Free GPT-4o Vision, Claude 3.5/3.7 Sonnet, Gemini & DeepSeek on Mobile & Desktop with NO API key and NO 45s cooldown!'
          : 'مكتبة مفتوحة المصدر على GitHub (HeyPuter/puter) — GPT-4o Vision و Claude 3.5/3.7 و Gemini و DeepSeek مجاناً على الموبايل واللاب بدون API Key وبدون انتظار 45 ثانية!'
      case 'webllm':
        return en
          ? `Open-source MLC WebLLM (mlc-ai/web-llm) — downloads Qwen2.5/Llama 3.2 once into browser GPU cache and runs 100% OFFLINE with zero API key! WebGPU: ${isWebGpuAvailable() ? 'Supported ✓' : 'Not detected'}`
          : `محرك MLC WebLLM مفتوح المصدر (mlc-ai/web-llm) — يحمّل نموذج Qwen2.5/Llama 3.2 مرة واحدة ويعمل 100% أوفلاين بدون نت ولا مفتاح! حالة WebGPU: ${isWebGpuAvailable() ? 'مدعوم ✓' : 'غير متاح على هذا المتصفح'}`
      case 'gemini':
        return en ? 'Free key at aistudio.google.com — fast & strong Arabic + tools.' : 'مفتاح مجاني من Google AI Studio — قوي وسريع جداً بالعربي والأدوات.'
      case 'groq':
        return en ? 'Free ultra-fast Llama 3.3 70B & Qwen key at console.groq.com.' : 'مفتاح مجاني وفائق السرعة لـ Llama 3.3 70B و Qwen من console.groq.com.'
      case 'openrouter':
        return en ? 'Access free DeepSeek R1, Llama 3.3 & Gemini models at openrouter.ai.' : 'وصول لنماذج مجانية زي DeepSeek R1 و Llama 3.3 و Claude من openrouter.ai.'
      case 'ollama':
        return en ? 'Runs 100% locally on your PC (ollama serve) — no API key required!' : 'يعمل 100% محلياً على جهازك عبر Ollama بدون مفتاح API وبالمجان!'
      default:
        return null
    }
  }

  const content = (
    <>
      {!compact && <h2 className="section-head__title">{t('aiSettingsTitle')}</h2>}
      <p className="t-xs t-muted" style={{ marginBottom: 10 }}>{t('aiLocalOnlyNote')}</p>
      <div className="form-grid">
        <Field label={t('aiProvider')} className="form-grid__full">
          <Select value={provider} onChange={(e) => changeProvider(e.target.value as AiProvider)}>
            <option value="pollinations">⚡ Free Real GPT — Pollinations ({en ? 'No API Key · Default' : 'بدون API Key · افتراضي'})</option>
            <option value="puter">☁️ Free Cloud AI — Puter.js ({en ? 'GPT-4o / Claude / DeepSeek · No Key' : 'GPT-4o / Claude / DeepSeek · مجاني بدون مفتاح'})</option>
            <option value="webllm">🧠 Offline GPU LLM — WebLLM ({en ? 'Qwen2.5 / Llama 3.2 · 100% Offline' : 'نموذج حقيقي أوفلاين على كارت الشاشة'})</option>
            <option value="local">⚙️ {t('aiModeLocal')}</option>
            <option value="groq">Groq — Llama 3.3 70B / Qwen ({en ? 'Free key' : 'مفتاح مجاني سريع'})</option>
            <option value="gemini">{t('aiModeGemini')}</option>
            <option value="openrouter">OpenRouter — DeepSeek R1 / Llama / Claude</option>
            <option value="ollama">Local Ollama / LM Studio ({en ? 'PC Offline · No Key' : 'محلي على الكمبيوتر بدون مفتاح'})</option>
            <option value="openai">{t('aiModeOpenAI')}</option>
            <option value="custom">{t('aiModeCustom')}</option>
          </Select>
        </Field>

        <Field label={t('aiPersonaTitle')} className="form-grid__full">
          <Select value={persona} onChange={(e) => setPersona(e.target.value as AiPersona)}>
            <option value="copilot">{en ? 'Full-App Super Copilot (Balanced)' : 'مساعد شامل لكل التطبيق (متوازن)'}</option>
            <option value="coder">{en ? '💻 Principal Software Engineer & App Architect' : '💻 مهندس برمجيات خبير ومطوّر التطبيق'}</option>
            <option value="mentor">{en ? 'Senior CS & Code Mentor' : 'مدرب برمجة وعلوم حاسب'}</option>
            <option value="planner">{en ? 'Executive Day & Course Planner' : 'مخطط يومي وكورسات تنفيذي'}</option>
            <option value="strict">{en ? 'Strict Focus & Accountability Coach' : 'كوتش التزام صارم وتركيز'}</option>
          </Select>
        </Field>

        {provider !== 'local' && (
          <>
            {(needsKey || optionalKey) && (
              <Field
                label={optionalKey ? (en ? 'Optional Pollinations key (removes 45s wait)' : 'مفتاح Pollinations اختياري (لإلغاء انتظار الـ 45 ثانية)') : t('aiApiKey')}
                className="form-grid__full"
              >
                <TextInput
                  type="password"
                  autoComplete="off"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder={provider === 'gemini' ? 'AIza…' : provider === 'groq' ? 'gsk_…' : provider === 'openrouter' ? 'sk-or-…' : optionalKey ? (en ? 'Leave empty for free mode' : 'سيبه فاضي للوضع المجاني') : 'sk-…'}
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

        {provider === 'webllm' && (
          <div className="form-grid__full" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <Button size="sm" variant="secondary" loading={webLlmProg.status === 'loading'} onClick={() => { void preloadWebLlm() }}>
              {webLlmProg.status === 'ready' && webLlmProg.modelId === model
                ? (en ? 'Model Loaded & Ready Offline ✓' : 'النموذج محمّل وجاهز أوفلاين ✓')
                : (en ? 'Download & Load Model into GPU Now' : 'تحميل وتشغيل النموذج داخل المتصفح الآن')}
            </Button>
            {webLlmProg.status === 'loading' && (
              <>
                <ProgressBar value={webLlmProg.progress} height={7} />
                <p className="t-xs t-muted">{webLlmProg.text}</p>
              </>
            )}
            {webLlmProg.status === 'error' && <p className="t-xs" style={{ color: 'var(--danger)' }}>{webLlmProg.text}</p>}
          </div>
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
