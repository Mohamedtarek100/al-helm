import { useCallback, useEffect, useState } from 'react'
import { Button } from './Button'
import { CloseIcon, ExternalLinkIcon, MailIcon, RefreshIcon, SmartphoneIcon, ZapBoltIcon } from './icons'
import {
  getConnectedAppsSummary,
  gmailListMessages,
  loadConnectedAppsConfig,
  outlookListMessages,
  saveConnectedAppsConfig,
  subscribeConnectedApps,
  type ConnectedAppsConfig,
} from '../services/connectedApps'
import {
  checkNotificationBridgeAccess,
  getRecentAppNotifications,
  openNotificationBridgeSettings,
  type MobileNotificationEntry,
} from '../services/deviceBridge'

type HubTab = 'mobile' | 'gmail' | 'outlook' | 'whatsapp' | 'facebook'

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
  const [tab, setTab] = useState<HubTab>('mobile')
  const [cfg, setCfg] = useState<ConnectedAppsConfig>(loadConnectedAppsConfig)
  const [summary, setSummary] = useState(getConnectedAppsSummary)
  const [notifAccess, setNotifAccess] = useState<{ granted: boolean; native: boolean }>({ granted: false, native: false })
  const [liveNotices, setLiveNotices] = useState<MobileNotificationEntry[]>([])
  const [statusMsg, setStatusMsg] = useState('')
  const [testing, setTesting] = useState(false)

  const refreshMobileBridge = useCallback(async () => {
    const acc = await checkNotificationBridgeAccess()
    setNotifAccess(acc)
    if (acc.granted) {
      const rec = await getRecentAppNotifications('', 12)
      setLiveNotices(rec.notifications)
    }
  }, [])

  useEffect(() => subscribeConnectedApps(() => {
    setCfg(loadConnectedAppsConfig())
    setSummary(getConnectedAppsSummary())
  }), [])

  useEffect(() => {
    if (!open) return
    let active = true
    void checkNotificationBridgeAccess().then(async (acc) => {
      if (!active) return
      setNotifAccess(acc)
      if (acc.granted) {
        const rec = await getRecentAppNotifications('', 12)
        if (active) setLiveNotices(rec.notifications)
      }
    })
    return () => { active = false }
  }, [open])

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
              <strong className="t-sm">{en ? 'Connected Accounts & Mobile Bridge' : 'ربط Gmail و Outlook و WhatsApp و Facebook'}</strong>
              <p className="t-xs t-muted">
                {en
                  ? 'Real API + Android Direct-Reply control. Tokens stay strictly local on your device.'
                  : 'تحكم فعلي عبر API الرسمية + جسر إشعارات أندرويد والرد المباشر (كل التوكنات محلية على جهازك فقط).'}
              </p>
            </div>
          </div>
          <button type="button" className="ai-hdr-btn" aria-label={en ? 'Close' : 'إغلاق'} onClick={onClose}>
            <CloseIcon size={17} />
          </button>
        </div>

        <div className="ai-modal-tabs">
          {([
            { id: 'mobile', label: en ? 'Mobile Live' : 'إشعارات الموبايل', on: notifAccess.granted },
            { id: 'gmail', label: 'Gmail', on: summary.gmail },
            { id: 'outlook', label: 'Outlook', on: summary.outlook },
            { id: 'whatsapp', label: 'WhatsApp', on: summary.whatsappCloud || notifAccess.granted },
            { id: 'facebook', label: 'Facebook', on: summary.facebook || notifAccess.granted },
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

          {tab === 'mobile' && (
            <div className="ai-form-stack">
              <div className="ai-info-banner">
                <span className="t-xs">
                  {notifAccess.granted
                    ? (en
                        ? 'Android Notification Bridge is ACTIVE ✓ — 4uLife AI can read incoming WhatsApp, Messenger, Facebook, Gmail & Outlook messages and send real Direct Replies!'
                        : 'جسر إشعارات أندرويد مفعّل ✓ — الـ AI يقدر يقرأ رسائل واتساب وماسنجر وفيسبوك وجيميل وأوت لوك الواردة ويرد عليها رداً مباشراً!')
                    : notifAccess.native
                      ? (en
                          ? 'Enable Android Notification Access once for 4uLife so AI can genuinely read & directly reply to WhatsApp, Messenger, Gmail & Outlook messages on your phone!'
                          : 'فعّل «إذن الوصول للإشعارات» لـ 4uLife مرة واحدة من إعدادات أندرويد عشان الـ AI يقدر يقرأ رسائل واتساب وماسنجر وفيسبوك وجيميل وأوت لوك ويرد عليها مباشرة!')
                      : (en
                          ? 'Android Live Notification Bridge & Direct Reply run natively inside the Android APK. On Web/Desktop, connect Gmail, Outlook, WhatsApp Cloud & Facebook APIs in the tabs above!'
                          : 'قراءة إشعارات الموبايل والرد المباشر على واتساب وماسنجر تعمل فعلياً داخل تطبيق الأندرويد APK. وعلى الويب تقدر تربط Gmail و Outlook و WhatsApp و Facebook من التبويبات فوق!')}
                </span>
              </div>

              <div className="row row--wrap" style={{ gap: 8 }}>
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => {
                    void openNotificationBridgeSettings().then((r) => {
                      if (!r.native) flash(en ? 'Open this on the 4uLife Android APK to enable Notification Access.' : 'افتح الإعداد ده من تطبيق 4uLife على أندرويد لتفعيل الوصول للإشعارات.')
                    })
                  }}
                >
                  {en ? 'Enable Android Notification Access' : 'تفعيل إذن قراءة الإشعارات والرد المباشر'}
                </Button>
                <Button size="sm" variant="secondary" leadingIcon={<RefreshIcon size={13} />} onClick={() => { void refreshMobileBridge() }}>
                  {en ? 'Refresh' : 'تحديث'}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  leadingIcon={<ZapBoltIcon size={13} />}
                  onClick={() => {
                    onClose()
                    onRunPrompt(en ? 'Check my latest WhatsApp, Messenger, Gmail & Outlook notifications and summarize what needs a reply' : 'راجع أحدث رسائل وإشعارات واتساب وماسنجر وجيميل وأوت لوك على موبايلي ولخّصلي اللي محتاج رد')
                  }}
                >
                  {en ? 'Ask AI to Summarize' : 'خلّي الـ AI يلخّص ويرد'}
                </Button>
              </div>

              {liveNotices.length > 0 && (
                <div className="ai-section-block">
                  <strong className="t-xs">{en ? `Recent Mobile Messages (${liveNotices.length})` : `أحدث رسائل الموبايل (${liveNotices.length})`}</strong>
                  <div className="ai-list-stack">
                    {liveNotices.slice(0, 6).map((n) => (
                      <div key={n.key} className="ai-list-row">
                        <div style={{ minWidth: 0 }}>
                          <div className="t-xs" style={{ fontWeight: 700 }}>{n.app} · {n.sender}</div>
                          <div className="t-xs t-muted" style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{n.text}</div>
                        </div>
                        {n.canReply && (
                          <button
                            type="button"
                            className="ai-quick-chip"
                            onClick={() => {
                              onClose()
                              onRunPrompt(en ? `Reply to ${n.sender} on ${n.app} (key: ${n.key}): ` : `رد على ${n.sender} على ${n.app} (المفتاح ${n.key}) برسالة مناسبة على كلامه: «${n.text.slice(0, 120)}»`)
                            }}
                          >
                            {en ? 'AI Reply' : 'رد بالـ AI'}
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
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
                    ? 'Two real ways to control WhatsApp: (1) Android Notification Bridge for personal WhatsApp read + direct reply on APK, OR (2) Meta WhatsApp Cloud API below for direct automated sending!'
                    : 'طريقتين فعليتين للتحكم في واتساب: (1) جسر إشعارات أندرويد للواتساب الشخصي (قراءة + رد مباشر)، أو (2) ربط WhatsApp Cloud API تحت لإرسال رسائل مباشرة بدون فتح الشاشة!'}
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
                    ? 'Connect Meta Graph API to read posts & publish approved Facebook posts, plus enable Android Notification Access to read & direct-reply to Messenger chats!'
                    : 'اربط Meta Graph API لقراءة المنشورات ونشر بوستات فيسبوك بموافقتك، مع جسر أندرويد لقراءة رسائل ماسنجر والرد المباشر عليها!'}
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
        </div>
      </div>
    </div>
  )
}
