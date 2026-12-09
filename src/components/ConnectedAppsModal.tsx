import { useEffect, useState } from 'react'
import { Button } from './Button'
import { CloseIcon, ExternalLinkIcon, MailIcon, SmartphoneIcon, ZapBoltIcon } from './icons'
import {
  getConnectedAppsSummary,
  gmailListMessages,
  loadConnectedAppsConfig,
  outlookListMessages,
  saveConnectedAppsConfig,
  subscribeConnectedApps,
  type ConnectedAppsConfig,
} from '../services/connectedApps'
import { openMobileApp } from '../services/deviceBridge'

type HubTab = 'gmail' | 'outlook' | 'whatsapp' | 'facebook' | 'quick'

export function ConnectedAppsModal({
  open,
  en,
  onClose,
  onRunPrompt,
}: {
  open: boolean
  en: boolean
  onClose: () => void
  onRunPrompt: (prompt: string) => void
}) {
  const [tab, setTab] = useState<HubTab>('gmail')
  const [cfg, setCfg] = useState<ConnectedAppsConfig>(loadConnectedAppsConfig)
  const [summary, setSummary] = useState(getConnectedAppsSummary)
  const [statusMsg, setStatusMsg] = useState('')
  const [testing, setTesting] = useState(false)

  useEffect(() => subscribeConnectedApps(() => {
    setCfg(loadConnectedAppsConfig())
    setSummary(getConnectedAppsSummary())
  }), [])

  if (!open) return null

  const flash = (msg: string) => {
    setStatusMsg(msg)
    window.setTimeout(() => setStatusMsg(''), 3500)
  }

  const handleSave = (patch: Partial<ConnectedAppsConfig>) => {
    saveConnectedAppsConfig(patch)
    flash(en ? 'Saved securely on this device ✓' : 'تم الحفظ بأمان على جهازك فقط ✓')
  }

  const handleTestGmail = async () => {
    setTesting(true)
    try {
      const list = await gmailListMessages('', 3)
      flash(en ? `Gmail connected! Loaded ${list.length} recent emails ✓` : `Gmail متصل بنجاح! تم قراءة ${list.length} إيميلات ✓`)
    } catch (e) {
      flash(`⚠️ ${e instanceof Error ? e.message : 'Test failed'}`)
    } finally {
      setTesting(false)
    }
  }

  const handleTestOutlook = async () => {
    setTesting(true)
    try {
      const list = await outlookListMessages('', 3)
      flash(en ? `Outlook connected! Loaded ${list.length} recent emails ✓` : `Outlook متصل بنجاح! تم قراءة ${list.length} إيميلات ✓`)
    } catch (e) {
      flash(`⚠️ ${e instanceof Error ? e.message : 'Test failed'}`)
    } finally {
      setTesting(false)
    }
  }

  return (
    <div className="ai-modal-backdrop" role="dialog" aria-modal="true" aria-label={en ? 'Connected Apps & Mobile Control' : 'ربط الحسابات والتحكم بالموبايل'} onClick={onClose}>
      <div className="ai-modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="ai-modal-sheet__head">
          <div className="row" style={{ gap: 8 }}>
            <SmartphoneIcon size={18} style={{ color: 'var(--clay)' }} />
            <div>
              <strong className="t-sm">{en ? 'Connected Accounts & App Control' : 'ربط Gmail و Outlook و WhatsApp و Facebook'}</strong>
              <p className="t-xs t-muted">
                {en
                  ? 'Real official REST APIs (Play Protect safe). Tokens stay strictly local on your device.'
                  : 'تحكم فعلي عبر APIs الرسمية (آمن 100% مع Google Play Protect). كل التوكنات محلية على جهازك فقط.'}
              </p>
            </div>
          </div>
          <button type="button" className="ai-hdr-btn" aria-label={en ? 'Close' : 'إغلاق'} onClick={onClose}>
            <CloseIcon size={17} />
          </button>
        </div>

        <div className="ai-modal-tabs">
          {([
            { id: 'gmail', label: 'Gmail', on: summary.gmail },
            { id: 'outlook', label: 'Outlook', on: summary.outlook },
            { id: 'whatsapp', label: 'WhatsApp', on: summary.whatsappCloud },
            { id: 'facebook', label: 'Facebook', on: summary.facebook },
            { id: 'quick', label: en ? 'Mobile Apps' : 'تطبيقات الموبايل', on: true },
          ] as Array<{ id: HubTab; label: string; on: boolean }>).map((t) => (
            <button
              key={t.id}
              type="button"
              className={`ai-modal-tab ${tab === t.id ? 'ai-modal-tab--active' : ''}`}
              onClick={() => setTab(t.id)}
            >
              <span>{t.label}</span>
              <span className={`ai-status-dot ${t.on ? 'ai-status-dot--on' : ''}`} />
            </button>
          ))}
        </div>

        <div className="ai-modal-sheet__body">
          {statusMsg && (
            <div className="ai-info-banner" style={{ marginBottom: 10 }}>
              <span className="t-xs" style={{ fontWeight: 700 }}>{statusMsg}</span>
            </div>
          )}

          {tab === 'gmail' && (
            <div className="ai-form-stack">
              <div className="ai-info-banner">
                <span className="t-xs">
                  {en
                    ? 'Connect Google Gmail REST API to let AI read, search, summarize, send, archive, and organize your Gmail inbox directly.'
                    : 'اربط Gmail API عشان الـ AI يقرأ إيميلاتك، يبحث فيها، يلخّصها، يبعت إيميلات حقيقية، ويأرشف أو يعلّم كمقروء فوراً.'}
                </span>
              </div>
              <label className="ai-field">
                <span className="t-xs t-muted">{en ? 'Gmail Address (optional label)' : 'إيميل Gmail (اختياري)'}</span>
                <input
                  className="input"
                  value={cfg.gmail.email}
                  onChange={(e) => setCfg((p) => ({ ...p, gmail: { ...p.gmail, email: e.target.value } }))}
                  placeholder="you@gmail.com"
                />
              </label>
              <label className="ai-field">
                <span className="t-xs t-muted">{en ? 'Google OAuth Access Token (scopes: gmail.readonly, gmail.send, gmail.modify)' : 'Google OAuth Access Token (صلاحيات gmail.readonly + gmail.send + gmail.modify)'}</span>
                <input
                  className="input"
                  type="password"
                  value={cfg.gmail.accessToken}
                  onChange={(e) => setCfg((p) => ({ ...p, gmail: { ...p.gmail, accessToken: e.target.value } }))}
                  placeholder="ya29...."
                />
              </label>
              <div className="row row--between row--wrap" style={{ gap: 8 }}>
                <a
                  href="https://developers.google.com/oauthplayground/?code_challenge_method=S256"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ai-link-btn"
                >
                  <ExternalLinkIcon size={13} />
                  <span>{en ? 'Get Gmail OAuth Token' : 'استخراج Gmail Token'}</span>
                </a>
                <div className="row" style={{ gap: 6 }}>
                  <Button size="sm" variant="secondary" loading={testing} disabled={!cfg.gmail.accessToken.trim()} onClick={() => { void handleTestGmail() }}>
                    {en ? 'Test' : 'اختبار'}
                  </Button>
                  <Button size="sm" variant="primary" leadingIcon={<MailIcon size={13} />} onClick={() => handleSave({ gmail: cfg.gmail })}>
                    {en ? 'Save Gmail' : 'حفظ Gmail'}
                  </Button>
                </div>
              </div>
              {summary.gmail && (
                <div className="row row--wrap" style={{ gap: 6 }}>
                  <button type="button" className="ai-quick-chip" onClick={() => { onClose(); onRunPrompt(en ? 'Summarize my latest unread Gmail emails' : 'لخّصلي آخر إيميلات Gmail غير المقروءة') }}>
                    <ZapBoltIcon size={12} />
                    <span>{en ? 'Summarize Unread Gmail' : 'تلخيص إيميلات Gmail'}</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {tab === 'outlook' && (
            <div className="ai-form-stack">
              <div className="ai-info-banner">
                <span className="t-xs">
                  {en
                    ? 'Connect Microsoft Graph API so AI can read Outlook emails, search your inbox, send real Outlook messages, and view your Outlook Calendar.'
                    : 'اربط Outlook عبر Microsoft Graph API عشان الـ AI يقرأ ويبحث ويبعت إيميلات Outlook ويراجع تقويم Outlook مباشرة.'}
                </span>
              </div>
              <label className="ai-field">
                <span className="t-xs t-muted">{en ? 'Outlook Email (optional)' : 'بريد Outlook (اختياري)'}</span>
                <input
                  className="input"
                  value={cfg.outlook.email}
                  onChange={(e) => setCfg((p) => ({ ...p, outlook: { ...p.outlook, email: e.target.value } }))}
                  placeholder="you@outlook.com"
                />
              </label>
              <label className="ai-field">
                <span className="t-xs t-muted">{en ? 'Microsoft Graph Access Token (Mail.Read, Mail.Send, Calendars.Read)' : 'Microsoft Graph Access Token (صلاحيات Mail.Read + Mail.Send)'}</span>
                <input
                  className="input"
                  type="password"
                  value={cfg.outlook.accessToken}
                  onChange={(e) => setCfg((p) => ({ ...p, outlook: { ...p.outlook, accessToken: e.target.value } }))}
                  placeholder="eyJ0eXAi..."
                />
              </label>
              <div className="row row--between row--wrap" style={{ gap: 8 }}>
                <a
                  href="https://developer.microsoft.com/en-us/graph/graph-explorer"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ai-link-btn"
                >
                  <ExternalLinkIcon size={13} />
                  <span>{en ? 'Open Graph Explorer' : 'استخراج Outlook Token'}</span>
                </a>
                <div className="row" style={{ gap: 6 }}>
                  <Button size="sm" variant="secondary" loading={testing} disabled={!cfg.outlook.accessToken.trim()} onClick={() => { void handleTestOutlook() }}>
                    {en ? 'Test' : 'اختبار'}
                  </Button>
                  <Button size="sm" variant="primary" onClick={() => handleSave({ outlook: cfg.outlook })}>
                    {en ? 'Save Outlook' : 'حفظ Outlook'}
                  </Button>
                </div>
              </div>
            </div>
          )}

          {tab === 'whatsapp' && (
            <div className="ai-form-stack">
              <div className="ai-info-banner">
                <span className="t-xs">
                  {en
                    ? 'Connect Meta WhatsApp Business Cloud API below for direct automated sending — or ask AI anytime to open any WhatsApp chat with a contact & pre-filled message!'
                    : 'اربط WhatsApp Business Cloud API تحت عشان الـ AI يبعت رسائل واتساب مباشرة، أو اطلب من الـ AI في أي وقت يجهّز ويفتحلك محادثة واتساب لأي رقم/اسم من جهات اتصالك!'}
                </span>
              </div>
              <label className="ai-field">
                <span className="t-xs t-muted">{en ? 'WhatsApp Phone Number ID' : 'WhatsApp Phone Number ID'}</span>
                <input
                  className="input"
                  value={cfg.whatsapp.phoneNumberId}
                  onChange={(e) => setCfg((p) => ({ ...p, whatsapp: { ...p.whatsapp, phoneNumberId: e.target.value } }))}
                  placeholder="123456789012345"
                />
              </label>
              <label className="ai-field">
                <span className="t-xs t-muted">{en ? 'Meta WhatsApp Cloud Access Token' : 'Meta WhatsApp Cloud Token'}</span>
                <input
                  className="input"
                  type="password"
                  value={cfg.whatsapp.accessToken}
                  onChange={(e) => setCfg((p) => ({ ...p, whatsapp: { ...p.whatsapp, accessToken: e.target.value } }))}
                  placeholder="EAAG..."
                />
              </label>
              <div className="row row--between row--wrap" style={{ gap: 8 }}>
                <a href="https://developers.facebook.com/apps/" target="_blank" rel="noopener noreferrer" className="ai-link-btn">
                  <ExternalLinkIcon size={13} />
                  <span>{en ? 'Meta Developers Console' : 'لوحة Meta Developers'}</span>
                </a>
                <Button size="sm" variant="primary" onClick={() => handleSave({ whatsapp: cfg.whatsapp })}>
                  {en ? 'Save WhatsApp API' : 'حفظ WhatsApp'}
                </Button>
              </div>
            </div>
          )}

          {tab === 'facebook' && (
            <div className="ai-form-stack">
              <div className="ai-info-banner">
                <span className="t-xs">
                  {en
                    ? 'Connect Meta Graph API to read posts and publish approved Facebook posts directly from 4uLife AI.'
                    : 'اربط Meta Graph API لقراءة المنشورات ونشر بوستات فيسبوك بموافقتك مباشرة من 4uLife AI.'}
                </span>
              </div>
              <div className="ai-two-col">
                <label className="ai-field">
                  <span className="t-xs t-muted">{en ? 'Page ID (or "me")' : 'رقم الصفحة (أو me)'}</span>
                  <input
                    className="input"
                    value={cfg.facebook.pageId}
                    onChange={(e) => setCfg((p) => ({ ...p, facebook: { ...p.facebook, pageId: e.target.value } }))}
                    placeholder="me"
                  />
                </label>
                <label className="ai-field">
                  <span className="t-xs t-muted">{en ? 'Page Name (optional)' : 'اسم الصفحة (اختياري)'}</span>
                  <input
                    className="input"
                    value={cfg.facebook.pageName}
                    onChange={(e) => setCfg((p) => ({ ...p, facebook: { ...p.facebook, pageName: e.target.value } }))}
                    placeholder="My Company Page"
                  />
                </label>
              </div>
              <label className="ai-field">
                <span className="t-xs t-muted">{en ? 'Meta Graph Access Token' : 'Meta Graph Access Token'}</span>
                <input
                  className="input"
                  type="password"
                  value={cfg.facebook.accessToken}
                  onChange={(e) => setCfg((p) => ({ ...p, facebook: { ...p.facebook, accessToken: e.target.value } }))}
                  placeholder="EAAG..."
                />
              </label>
              <div className="row row--between row--wrap" style={{ gap: 8 }}>
                <a href="https://developers.facebook.com/tools/explorer/" target="_blank" rel="noopener noreferrer" className="ai-link-btn">
                  <ExternalLinkIcon size={13} />
                  <span>{en ? 'Graph API Explorer' : 'استخراج Facebook Token'}</span>
                </a>
                <Button size="sm" variant="primary" onClick={() => handleSave({ facebook: cfg.facebook })}>
                  {en ? 'Save Facebook' : 'حفظ Facebook'}
                </Button>
              </div>
            </div>
          )}

          {tab === 'quick' && (
            <div className="ai-form-stack">
              <div className="ai-info-banner">
                <span className="t-xs">
                  {en
                    ? 'Instant launch & hardware control (Play Protect verified — zero background notification-spying permissions). Screenshot or paste any WhatsApp/Messenger/Email chat into AI for instant summary & reply!'
                    : 'تشغيل فوري وتحكم في الموبايل (متوافق 100% مع Google Play Protect بدون أذونات مراقبة إشعارات مرفوضة). وتقدر تبعت سكرين شوت لأي محادثة واتساب أو ماسنجر أو إيميل والـ AI يلخّصهالك ويكتبلك الرد فوراً!'}
                </span>
              </div>
              <div className="ai-chip-wrap">
                {(['gmail', 'outlook', 'whatsapp', 'facebook', 'messenger'] as const).map((app) => (
                  <button
                    key={app}
                    type="button"
                    className="ai-quick-chip"
                    onClick={() => { void openMobileApp(app) }}
                  >
                    <ExternalLinkIcon size={12} />
                    <span>{app.charAt(0).toUpperCase() + app.slice(1)}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
