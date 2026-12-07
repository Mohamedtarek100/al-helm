import { useEffect, useState } from 'react'
import { Card } from './Card'
import { Button } from './Button'
import { Field, Select, TextInput, Toggle } from './Field'
import { ProgressBar } from './Display'
import { useI18n } from '../i18n/useI18n'
import {
  clearAiApiKey,
  CLOUD_MODEL_OPTIONS,
  DEFAULT_MODELS,
  loadAiConfig,
  MODEL_PRESETS,
  PROVIDER_BASE_URLS,
  saveAiConfig,
  subscribeAiConfig,
  type AiPersona,
  type AiProvider,
} from '../services/aiConfig'
import { ensureWebLlmEngine, getWebLlmProgress, isWebGpuAvailable, subscribeWebLlmProgress } from '../services/webLlmEngine'
import { ensureWllamaEngine, getWllamaProgress, isWasmAvailable, subscribeWllamaProgress, WLLAMA_MODELS } from '../services/wllamaEngine'
import { isPuterSignedInSync, signInPuterInteractive } from '../services/puterEngine'
import { checkCloudGatewayStatus } from '../services/aiAgent'

export function AiSettingsCard({ compact = false, onSaved }: { compact?: boolean; onSaved?: () => void }) {
  const { t, language } = useI18n()
  const en = language === 'en'
  const [config, setConfig] = useState(loadAiConfig)
  const [provider, setProvider] = useState<AiProvider>(config.provider)
  const [apiKey, setApiKey] = useState(config.apiKey)
  const [model, setModel] = useState(config.model)
  const [customBaseUrl, setCustomBaseUrl] = useState(config.customBaseUrl)
  const [persona, setPersona] = useState<AiPersona>(config.persona)
  const [voiceReply, setVoiceReply] = useState(config.voiceReply)
  const [unrestrictedMode, setUnrestrictedMode] = useState(config.unrestrictedMode)
  const [deepResearchDepth, setDeepResearchDepth] = useState(config.deepResearchDepth)
  const [saved, setSaved] = useState(false)
  const [webLlmProg, setWebLlmProg] = useState(getWebLlmProgress)
  const [wllamaProg, setWllamaProg] = useState(getWllamaProgress)
  const [puterSigned, setPuterSigned] = useState(isPuterSignedInSync)
  const [puterBusy, setPuterBusy] = useState(false)
  const [cloudInfo, setCloudInfo] = useState<{ configured: boolean; providers: string[] } | null>(null)

  useEffect(() => subscribeAiConfig(() => {
    const next = loadAiConfig()
    setConfig(next)
    setProvider(next.provider)
    setApiKey(next.apiKey)
    setModel(next.model)
    setCustomBaseUrl(next.customBaseUrl)
    setPersona(next.persona)
    setVoiceReply(next.voiceReply)
    setUnrestrictedMode(next.unrestrictedMode)
    setDeepResearchDepth(next.deepResearchDepth)
  }), [])

  useEffect(() => subscribeWebLlmProgress(() => setWebLlmProg(getWebLlmProgress())), [])
  useEffect(() => subscribeWllamaProgress(() => setWllamaProg(getWllamaProgress())), [])

  useEffect(() => {
    if (provider !== 'cloud') return
    void checkCloudGatewayStatus().then((res) => setCloudInfo({ configured: res.configured, providers: res.providers }))
  }, [provider])

  const changeProvider = (next: AiProvider) => {
    setProvider(next)
    setModel(DEFAULT_MODELS[next])
    if (PROVIDER_BASE_URLS[next]) setCustomBaseUrl(PROVIDER_BASE_URLS[next]!)
  }

  const save = () => {
    saveAiConfig({ provider, apiKey, model, customBaseUrl, persona, voiceReply, unrestrictedMode, deepResearchDepth })
    setSaved(true)
    window.setTimeout(() => setSaved(false), 1800)
    onSaved?.()
  }

  const preloadWebLlm = async () => {
    saveAiConfig({ provider: 'webllm', model, persona, voiceReply })
    try { await ensureWebLlmEngine(model) } catch { /* shown in progress state */ }
  }

  const preloadWllama = async () => {
    saveAiConfig({ provider: 'wllama', model, persona, voiceReply })
    try { await ensureWllamaEngine(model) } catch { /* shown in progress state */ }
  }

  const connectPuter = async () => {
    setPuterBusy(true)
    try {
      const ok = await signInPuterInteractive()
      setPuterSigned(ok)
    } catch { /* ignore */ } finally {
      setPuterBusy(false)
    }
  }

  const needsKey = provider === 'gemini' || provider === 'groq' || provider === 'cerebras' || provider === 'github' || provider === 'openrouter' || provider === 'openai' || provider === 'custom'
  const optionalKey = provider === 'pollinations'

  const providerHint = () => {
    switch (provider) {
      case 'wllama':
        return en
          ? `Open-source llama.cpp WASM (ngxson/wllama) — runs Qwen2.5/SmolLM2 on CPU across 100% of phones & laptops with NO WebGPU, NO API key, and ZERO rate limits forever! WebAssembly: ${isWasmAvailable() ? 'Supported ✓' : 'Unavailable'}`
          : `محرك llama.cpp مفتوح المصدر (ngxson/wllama) — يشغّل نموذج Qwen2.5/SmolLM2 على معالج CPU في كل الموبايلات واللابتوبات بدون كارت شاشة وبدون API Key وبلا أي حدود أو انتظار للأبد! حالة WASM: ${isWasmAvailable() ? 'مدعوم ✓' : 'غير متاح'}`
      case 'cloud':
        return cloudInfo
          ? (cloudInfo.configured
              ? (en ? `4uLife Cloud AI Gateway is LIVE (${cloudInfo.providers.join(', ')}) — instant unlimited-feeling replies on all devices!` : `بوابة 4uLife السحابية نشطة الآن (${cloudInfo.providers.join(', ')}) — ردود فورية على كل الأجهزة!`)
              : (en ? '4uLife Cloud Gateway is deployed on Supabase — set ONE free secret (GROQ_API_KEY, CEREBRAS_API_KEY, GEMINI_API_KEY, or GITHUB_MODELS_TOKEN) via `supabase secrets set` to enable instant cloud AI for all users!' : 'بوابة 4uLife السحابية مرفوعة على Supabase — فعّلها لكل المستخدمين بإضافة مفتاح مجاني واحد (Groq أو Gemini أو Cerebras) عبر `supabase secrets set`!'))
          : (en ? 'Checking 4uLife Cloud AI Gateway status…' : 'جاري فحص حالة بوابة 4uLife السحابية…')
      case 'pollinations':
        return en
          ? 'Zero-key GPT (pollinations/pollinations). Note: Anonymous tier enforces 1 reply / 45s per IP — during cooldown, 4uLife answers instantly from your trained local Brain!'
          : 'نموذج GPT مجاني بدون مفتاح. ملاحظة: الوضع المجهول يسمح برسالة كل 45 ثانية — وخلال الانتظار بنرد فوراً من ذاكرتك المدرَّبة! للردود الفورية المتتالية استخدم CPU أوفلاين أو مفتاح Groq/Gemini المجاني.'
      case 'puter':
        return en
          ? `Free browser AI (HeyPuter/puter — GPT-4o, Claude, DeepSeek). Tap "Connect Puter Account" below once so popups are never blocked. Status: ${puterSigned ? 'Connected ✓' : 'Not connected yet'}`
          : `ذكاء سحابي مجاني (HeyPuter/puter). اضغط زر «ربط حساب Puter» مرة واحدة تحت عشان ميعملش تعليق. الحالة: ${puterSigned ? 'متصل ✓' : 'غير متصل بعد'}`
      case 'webllm':
        return en
          ? `WebGPU GPU LLM (mlc-ai/web-llm) — fast GPU-accelerated Qwen2.5/Llama 3.2 offline. WebGPU: ${isWebGpuAvailable() ? 'Supported ✓' : 'Not detected (use Wllama CPU instead!)'}`
          : `محرك WebGPU السريع أوفلاين (mlc-ai/web-llm). حالة WebGPU: ${isWebGpuAvailable() ? 'مدعوم ✓' : 'غير متاح (استخدم CPU WASM بدلاً منه!)'}`
      case 'groq':
        return en ? '100% FREE (no credit card!) at console.groq.com/keys — 14,400 msgs/day at 300+ tok/s (Llama 3.3 70B + Llama 4 Vision)!' : 'مجاني 100% (بدون فيزا!) من console.groq.com/keys — 14,400 رسالة يومياً بسرعة خارقة (Llama 3.3 70B + رؤية الصور)!'
      case 'cerebras':
        return en ? '100% FREE (no credit card!) at cloud.cerebras.ai — 14,400 msgs/day at 2,000 tok/s (fastest Llama 3.3 70B / Qwen3)!' : 'مجاني 100% (بدون فيزا!) من cloud.cerebras.ai — 14,400 رسالة يومياً بأسرع استجابة في العالم!'
      case 'gemini':
        return en ? '100% FREE (no credit card!) at aistudio.google.com/apikey — 1,500 msgs/day (Gemini 2.5 Flash + Vision + Arabic)!' : 'مجاني 100% (بدون فيزا!) من aistudio.google.com/apikey — 1,500 رسالة يومياً (الأقوى في العربي والصور والبرمجة)!'
      case 'github':
        return en ? '100% FREE with your existing GitHub account (github.com/settings/tokens — Models scope) — GPT-4o & DeepSeek R1!' : 'مجاني 100% بحساب GitHub بتاعك الحالي — يديك GPT-4o و DeepSeek R1 بدون أي فيزا!'
      case 'openrouter':
        return en ? 'Free `:free` models (DeepSeek R1, Llama 3.3 70B) at openrouter.ai.' : 'نماذج مجانية (`:free`) زي DeepSeek R1 و Llama 3.3 من openrouter.ai.'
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
            <optgroup label={en ? 'Built-in Instant Cloud & Offline Engines (No Key Needed!)' : 'المحركات الجاهزة فوراً (بدون API Key!)'}>
              <option value="cloud">💎 4uLife Cloud AI — Gemini 4 + Groq 120B ({en ? 'Default · 10-Model Auto · Vision · 70 Tools' : 'الافتراضي · تلقائي 10 موديلات · صور + 70 أداة'})</option>
              <option value="wllama">📱 Local CPU LLM — Wllama Qwen2.5 ({en ? '100% Unlimited Offline · Mobile & PC' : 'أوفلاين بلا حدود على كل الموبايلات واللاب'})</option>
              <option value="webllm">🧠 Local GPU LLM — WebLLM ({en ? 'WebGPU Qwen2.5 / Llama 3.2' : 'كارت الشاشة WebGPU أوفلاين'})</option>
              <option value="puter">☁️ Puter AI ({en ? 'GPT-4o / Claude · 1-Click Free Account' : 'GPT-4o / Claude · بحساب Puter مجاني'})</option>
              <option value="pollinations">⚡ Pollinations Free GPT ({en ? 'No Key · 1 msg / 45s' : 'بدون مفتاح · رسالة كل 45 ثانية'})</option>
              <option value="local">⚙️ {t('aiModeLocal')} + 🧠 Trained Brain</option>
            </optgroup>
            <optgroup label={en ? 'Bring Your Own Free Cloud API Key' : 'ربط مفتاح API خاص بك (اختياري)'}>
              <option value="groq">🚀 Groq Free — GPT-OSS 120B / Qwen 3.8 ({en ? '3,000/day Free · No Card' : '3,000 رسالة/يوم مجاناً · بدون فيزا'})</option>
              <option value="gemini">✨ Google Gemini 4 / 3.8 Flash ({en ? 'Free Tier · Vision + Arabic' : 'مجاني · عربي + صور'})</option>
              <option value="cerebras">⚡ Cerebras Free — Llama 3.3 70B / Qwen3 ({en ? '14,400/day · 2000 tok/s' : '14,400/يوم مجاناً · أسرع رد'})</option>
              <option value="github">🐙 GitHub Models Free — GPT-4o / DeepSeek R1 ({en ? 'Your GitHub Account' : 'بحساب GitHub بتاعك مجاناً'})</option>
              <option value="openrouter">OpenRouter — DeepSeek R1 / Llama :free</option>
              <option value="ollama">Local Ollama / LM Studio (PC Offline)</option>
              <option value="openai">{t('aiModeOpenAI')}</option>
              <option value="custom">{t('aiModeCustom')}</option>
            </optgroup>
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

        {provider === 'cloud' && (
          <Field label={en ? 'Preferred Cloud Model (Auto Failover stays active)' : 'الموديل السحابي المفضل (مع تحويل تلقائي عند الضغط)'} className="form-grid__full">
            <Select value={model} onChange={(e) => setModel(e.target.value)}>
              {CLOUD_MODEL_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {en ? opt.labelEn : opt.labelAr} [{opt.badge}]
                </option>
              ))}
            </Select>
          </Field>
        )}

        {provider !== 'local' && provider !== 'cloud' && (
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
                  placeholder={
                    provider === 'gemini' ? 'AIza…'
                      : provider === 'groq' ? 'gsk_…'
                        : provider === 'cerebras' ? 'csk-…'
                          : provider === 'github' ? 'github_pat_… or ghp_…'
                            : provider === 'openrouter' ? 'sk-or-…'
                              : optionalKey ? (en ? 'Leave empty for free mode' : 'سيبه فاضي للوضع المجاني') : 'sk-…'
                  }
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
                {MODEL_PRESETS[provider].map((preset) => {
                  const wSpec = provider === 'wllama' ? WLLAMA_MODELS.find((m) => m.id === preset) : null
                  return (
                    <Button key={preset} size="sm" variant={model === preset ? 'primary' : 'ghost'} onClick={() => setModel(preset)}>
                      {wSpec ? `${preset} (${wSpec.sizeLabel})` : preset}
                    </Button>
                  )
                })}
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

        {provider === 'wllama' && (
          <div className="form-grid__full" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <Button size="sm" variant="secondary" loading={wllamaProg.status === 'loading'} onClick={() => { void preloadWllama() }}>
              {wllamaProg.status === 'ready' && wllamaProg.modelId === model
                ? (en ? 'CPU Model Ready 100% Offline ✓' : 'نموذج CPU محمّل وجاهز أوفلاين للأبد ✓')
                : (en ? '⬇ Download & Load CPU Model Once (Offline Forever)' : '⬇ تحميل وتشغيل النموذج على CPU مرة واحدة (بلا حدود للأبد)')}
            </Button>
            {wllamaProg.status === 'loading' && (
              <>
                <ProgressBar value={wllamaProg.progress} height={7} />
                <span className="t-xs t-muted">{wllamaProg.text}</span>
              </>
            )}
            {wllamaProg.status === 'error' && (
              <span className="t-xs" style={{ color: 'var(--danger)' }}>{wllamaProg.text}</span>
            )}
          </div>
        )}

        {provider === 'puter' && (
          <div className="form-grid__full">
            <Button size="sm" variant="secondary" loading={puterBusy} onClick={() => { void connectPuter() }}>
              {puterSigned
                ? (en ? 'Puter Account Connected ✓' : 'حساب Puter متصل وجاهز ✓')
                : (en ? '🔐 Connect Free Puter Account (1-Click)' : '🔐 ربط حساب Puter المجاني بضغطة واحدة')}
            </Button>
          </div>
        )}

        {provider === 'webllm' && (
          <div className="form-grid__full" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <Button size="sm" variant="secondary" loading={webLlmProg.status === 'loading'} onClick={() => { void preloadWebLlm() }}>
              {webLlmProg.status === 'ready' && webLlmProg.modelId === model
                ? (en ? 'GPU Model Loaded & Ready Offline ✓' : 'النموذج محمّل وجاهز أوفلاين ✓')
                : (en ? 'Download & Load Model into GPU Now' : 'تحميل وتشغيل النموذج داخل المتصفح الآن')}
            </Button>
            {webLlmProg.status === 'loading' && (
              <>
                <ProgressBar value={webLlmProg.progress} height={7} />
                <span className="t-xs t-muted">{webLlmProg.text}</span>
              </>
            )}
            {webLlmProg.status === 'error' && (
              <span className="t-xs" style={{ color: 'var(--danger)' }}>{webLlmProg.text}</span>
            )}
          </div>
        )}

        {providerHint() && (
          <p className="t-xs t-muted form-grid__full">{providerHint()}</p>
        )}

        {/* 30-Second Free No-Card Unlimited Key Guide */}
        <div className="ai-free-keys-box form-grid__full">
          <strong className="t-xs">
            🚀 {en ? 'Want INSTANT (<1s), 14,400/day FREE AI on Mobile & PC (Zero Credit Card)?' : 'عايز رد فوري (<1 ثانية) و 14,400 رسالة يومياً مجاناً على الموبايل واللاب (بدون فيزا)؟'}
          </strong>
          <div className="row row--wrap" style={{ gap: 6, marginTop: 6 }}>
            <a className="ai-code-btn" href="https://console.groq.com/keys" target="_blank" rel="noreferrer">⚡ Groq (14,400/day Free)</a>
            <a className="ai-code-btn" href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">✨ Gemini 2.5 (1,500/day Free)</a>
            <a className="ai-code-btn" href="https://cloud.cerebras.ai/" target="_blank" rel="noreferrer">⚡ Cerebras (14,400/day Free)</a>
            <a className="ai-code-btn" href="https://github.com/settings/tokens" target="_blank" rel="noreferrer">🐙 GitHub Models (Free)</a>
          </div>
        </div>

        <div className="form-grid__full">
          <Toggle
            label={en ? 'Unrestricted Full-App Control (Zero Confirmations)' : 'تحكم كامل بدون قيود داخل تطبيقي (بدون تأكيدات متكررة)'}
            description={en
              ? 'Execute bulk deletes, edits, and app changes instantly with 1-tap Undo instead of stopping for confirmation prompts'
              : 'تنفيذ مسح وتعديل المهام والمنبهات والبيانات دفعة واحدة فوراً مع زر تراجع بضغطة بدون توقف أو رسائل تأكيد طويلة'}
            checked={unrestrictedMode}
            onChange={(val) => {
              setUnrestrictedMode(val)
              saveAiConfig({ unrestrictedMode: val })
            }}
          />
        </div>

        <Field label={en ? 'Deep Research Default Depth' : 'عمق البحث العميق الافتراضي (Deep Research)'} className="form-grid__full">
          <Select
            value={deepResearchDepth}
            onChange={(e) => {
              const v = e.target.value as 'fast' | 'deep' | 'ultra'
              setDeepResearchDepth(v)
              saveAiConfig({ deepResearchDepth: v })
            }}
          >
            <option value="fast">{en ? 'Fast Deep (30–60s · 2 waves · 6–10 sources)' : 'عميق سريع (30–60 ثانية · موجتين · 6–10 مصادر)'}</option>
            <option value="deep">{en ? 'Deep Research (1.5–3 min · 3 waves · 12–18 sources)' : 'بحث عميق قياسي (1.5–3 دقائق · 3 موجات · 12–18 مصدر)'}</option>
            <option value="ultra">{en ? 'Ultra Exhaustive (3–5 min · 4 waves · 20+ sources)' : 'بحث شامل فائق (3–5 دقائق · 4 موجات · 20+ مصدر)'}</option>
          </Select>
        </Field>

        <div className="form-grid__full">
          <Toggle
            label={t('aiVoiceReplyLabel')}
            description={en ? 'Read AI replies aloud using device speech synthesis' : 'قراءة ردود الـ AI صوتياً عبر نطق الجهاز'}
            checked={voiceReply}
            onChange={setVoiceReply}
          />
        </div>
      </div>

      <div className="row row--wrap" style={{ gap: 8, marginTop: 12 }}>
        <Button size="sm" variant="primary" onClick={save}>{t('aiSaveConfig')}</Button>
        {config.apiKey && (
          <Button size="sm" variant="ghost" onClick={() => { clearAiApiKey(); setApiKey('') }}>
            {t('aiClearKey')}
          </Button>
        )}
        {saved && <span className="t-xs" style={{ color: 'var(--success)', fontWeight: 700 }}>{en ? 'Saved' : 'تم الحفظ'} ✓</span>}
      </div>
    </>
  )

  if (compact) return <div className="ai-drawer__config">{content}</div>
  return <Card className="settings-card">{content}</Card>
}
