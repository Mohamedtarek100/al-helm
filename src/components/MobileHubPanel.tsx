import { useCallback, useEffect, useState } from 'react'
import { Button } from './Button'
import { Card } from './Card'
import { Field, TextInput } from './Field'
import { useI18n } from '../i18n/useI18n'
import { useToast } from './toastContext'
import {
  clearAppCacheStorage,
  composeDeviceEmail,
  dialPhoneNumber,
  formatBytesReadable,
  getDeviceStatusSnapshot,
  openDeviceSettingsScreen,
  openEmailInbox,
  openMobileApp,
  sendWhatsappMessage,
  setNativeSystemAlarm,
  type DeviceStatusSnapshot,
} from '../services/deviceBridge'
import { requestContactsAndPhonePermissions } from '../services/permissions'

export function MobileHubPanel() {
  const { language } = useI18n()
  const en = language === 'en'
  const { notify } = useToast()
  const [status, setStatus] = useState<DeviceStatusSnapshot | null>(null)
  const [busy, setBusy] = useState(false)
  const [phone, setPhone] = useState('')
  const [waText, setWaText] = useState('')
  const [emailTo, setEmailTo] = useState('')
  const [emailSubj, setEmailSubj] = useState('')
  const [mapsQuery, setMapsQuery] = useState('')
  const [alarmTime, setAlarmTime] = useState('07:30')

  const refresh = useCallback(async () => {
    const snap = await getDeviceStatusSnapshot()
    setStatus(snap)
  }, [])

  useEffect(() => { void refresh() }, [refresh])

  const openAiWith = (prompt: string) => {
    window.dispatchEvent(new CustomEvent('alhelm:open-ai', { detail: { prompt } }))
  }

  const handleClearCache = async () => {
    setBusy(true)
    try {
      const res = await clearAppCacheStorage()
      await refresh()
      notify(
        en
          ? `Cleared 4uLife cache (${formatBytesReadable(res.freedBytes)} freed)`
          : `تم تنظيف كاش 4uLife (تم توفير ${formatBytesReadable(res.freedBytes)})`,
        'success',
      )
    } finally {
      setBusy(false)
    }
  }

  const handleNativeAlarm = async () => {
    const m = /^(\d{1,2}):(\d{2})$/.exec(alarmTime.trim())
    if (!m) return
    const res = await setNativeSystemAlarm(Number(m[1]), Number(m[2]), '4uLife Alarm')
    notify(
      res.native
        ? (en ? `Opened Android Clock alarm for ${alarmTime}` : `تم ضبط منبه ساعة الموبايل على ${alarmTime}`)
        : (en ? 'Native Clock alarm opens on Android APK — use Settings → Alarms on web.' : 'منبه ساعة النظام يعمل على تطبيق الأندرويد APK — استخدم المنبهات في الإعدادات على الويب.'),
      res.native ? 'success' : 'info',
    )
  }

  return (
    <div className="page-stack">
      <Card>
        <div className="row row--between" style={{ flexWrap: 'wrap', gap: 10 }}>
          <div>
            <h2 className="section-head__title">📱 {en ? 'Mobile Device & OS Command Hub' : 'مركز التحكم في الموبايل والنظام'}</h2>
            <p className="t-xs t-muted">
              {en
                ? 'Inspect storage & battery, clean cache, open Gmail, call contacts, or ask AI to run mobile commands.'
                : 'فحص المساحة والبطارية، تنظيف الكاش، فتح الإيميل، الاتصال، أو توجيه الـ AI لتنفيذ أوامر على موبايلك.'}
            </p>
          </div>
          <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
            <Button size="sm" variant="secondary" onClick={() => { void refresh() }}>
              🔄 {en ? 'Refresh' : 'تحديث'}
            </Button>
            <Button
              size="sm"
              variant="primary"
              onClick={() => openAiWith(en ? 'Check my phone storage, cache, and battery status' : 'افحص حالة الموبايل ومساحة التخزين والبطارية دلوقتي')}
            >
              ✨ {en ? 'Ask AI' : 'اسأل الـ AI'}
            </Button>
          </div>
        </div>

        <div className="pro-kpi-grid" style={{ marginTop: 14 }}>
          <div className="pro-kpi-card">
            <div className="pro-kpi-head">
              <span className="pro-kpi-label">{en ? 'Platform' : 'النظام'}</span>
              <span className="pro-kpi-delta pro-kpi-delta--up">{status?.online ? 'ONLINE' : 'OFFLINE'}</span>
            </div>
            <div className="pro-kpi-val" style={{ fontSize: 18 }}>
              {status?.platform === 'android' ? `Android ${status.androidVersion || ''}` : 'Web / PWA'}
            </div>
            <div className="pro-kpi-sub">{status?.deviceModel || '—'}</div>
          </div>

          <div className="pro-kpi-card">
            <div className="pro-kpi-head">
              <span className="pro-kpi-label">{en ? 'Free Storage' : 'المساحة المتاحة'}</span>
              {status && status.usedPercent > 0 && (
                <span className={`pro-kpi-delta ${status.usedPercent >= 85 ? 'pro-kpi-delta--down' : 'pro-kpi-delta--flat'}`}>
                  {status.usedPercent}%
                </span>
              )}
            </div>
            <div className="pro-kpi-val" style={{ fontSize: 18 }}>
              {status && status.freeBytes > 0 ? formatBytesReadable(status.freeBytes) : '—'}
            </div>
            <div className="pro-kpi-sub">
              {status && status.totalBytes > 0
                ? `${en ? 'of' : 'من'} ${formatBytesReadable(status.totalBytes)}`
                : (en ? 'Live on Android APK' : 'تظهر بدقة على تطبيق APK')}
            </div>
          </div>

          <div className="pro-kpi-card">
            <div className="pro-kpi-head">
              <span className="pro-kpi-label">{en ? 'App Cache' : 'كاش التطبيق'}</span>
            </div>
            <div className="pro-kpi-val" style={{ fontSize: 18 }}>
              {status ? formatBytesReadable(status.appCacheBytes) : '—'}
            </div>
            <div className="pro-kpi-sub">{en ? 'Safe to clean anytime' : 'آمن للتنظيف في أي وقت'}</div>
          </div>

          <div className="pro-kpi-card">
            <div className="pro-kpi-head">
              <span className="pro-kpi-label">{en ? 'Battery' : 'البطارية'}</span>
              {status?.isCharging && <span className="pro-kpi-delta pro-kpi-delta--up">⚡</span>}
            </div>
            <div className="pro-kpi-val" style={{ fontSize: 18 }}>
              {status && status.batteryPercent >= 0 ? `${status.batteryPercent}%` : '—'}
            </div>
            <div className="pro-kpi-sub">
              {status?.isCharging ? (en ? 'Charging' : 'جاري الشحن') : (en ? 'Battery status' : 'حالة الشحن')}
            </div>
          </div>
        </div>

        <div className="row row--wrap" style={{ gap: 8, marginTop: 14 }}>
          <Button size="sm" variant="primary" loading={busy} onClick={() => { void handleClearCache() }}>
            🧹 {en ? 'Clear 4uLife Cache' : 'تنظيف كاش التطبيق'}
          </Button>
          <Button size="sm" variant="secondary" onClick={() => { void openDeviceSettingsScreen('storage').then((r) => { if (!r.native) notify(en ? 'Opens Android Storage Cleaner on APK.' : 'يفتح مدير التخزين مباشرة على تطبيق الأندرويد APK.', 'info') }) }}>
            💾 {en ? 'System Storage Cleaner' : 'مدير تخزين الموبايل'}
          </Button>
          <Button size="sm" variant="secondary" onClick={() => { void openEmailInbox() }}>
            📧 {en ? 'Open Gmail / Email' : 'فتح الإيميل / Gmail'}
          </Button>
          <Button size="sm" variant="secondary" onClick={() => { void requestContactsAndPhonePermissions('all').then(() => notify(en ? 'Checked Contacts & Phone permissions.' : 'تم التحقق من أذونات جهات الاتصال والمكالمات.', 'info')) }}>
            🔐 {en ? 'Grant Contacts & Phone' : 'أذونات الاتصال والأسماء'}
          </Button>
        </div>
      </Card>

      <div className="grid grid--2">
        <Card>
          <h3 className="section-head__title">📞 {en ? 'Quick Call & WhatsApp' : 'اتصال سريع وواتساب'}</h3>
          <div className="form-grid" style={{ marginTop: 10 }}>
            <Field label={en ? 'Phone number' : 'رقم الهاتف'} className="form-grid__full">
              <TextInput value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+2010..." />
            </Field>
            <Field label={en ? 'WhatsApp message (optional)' : 'رسالة واتساب (اختياري)'} className="form-grid__full">
              <TextInput value={waText} onChange={(e) => setWaText(e.target.value)} placeholder={en ? 'Hi, quick update…' : 'أهلاً، بخصوص…'} />
            </Field>
          </div>
          <div className="row row--wrap" style={{ gap: 8, marginTop: 10 }}>
            <Button size="sm" variant="primary" disabled={!phone.trim()} onClick={() => { void dialPhoneNumber(phone) }}>
              📞 {en ? 'Call / Dial' : 'اتصال'}
            </Button>
            <Button size="sm" variant="secondary" disabled={!phone.trim() && !waText.trim()} onClick={() => { void sendWhatsappMessage(phone, waText) }}>
              💬 WhatsApp
            </Button>
          </div>
        </Card>

        <Card>
          <h3 className="section-head__title">📧 {en ? 'Email, Maps & Clock Alarm' : 'إيميل، خرائط ومنبه النظام'}</h3>
          <div className="form-grid" style={{ marginTop: 10 }}>
            <Field label={en ? 'Email to' : 'إلى بريد'}>
              <TextInput value={emailTo} onChange={(e) => setEmailTo(e.target.value)} placeholder="name@example.com" />
            </Field>
            <Field label={en ? 'Subject' : 'الموضوع'}>
              <TextInput value={emailSubj} onChange={(e) => setEmailSubj(e.target.value)} placeholder={en ? 'Project update' : 'تحديث المشروع'} />
            </Field>
          </div>
          <div className="row row--wrap" style={{ gap: 8, marginTop: 10 }}>
            <Button size="sm" variant="primary" onClick={() => { void composeDeviceEmail({ to: emailTo, subject: emailSubj }) }}>
              ✉️ {en ? 'Compose Email' : 'كتابة إيميل'}
            </Button>
          </div>

          <div className="row" style={{ gap: 8, marginTop: 12 }}>
            <TextInput value={mapsQuery} onChange={(e) => setMapsQuery(e.target.value)} placeholder={en ? 'Search Google Maps…' : 'ابحث في خرائط جوجل…'} />
            <Button size="sm" variant="secondary" disabled={!mapsQuery.trim()} onClick={() => { void openMobileApp('maps', mapsQuery) }}>
              🗺️ {en ? 'Maps' : 'خرائط'}
            </Button>
          </div>

          <div className="row" style={{ gap: 8, marginTop: 10 }}>
            <TextInput type="time" value={alarmTime} onChange={(e) => setAlarmTime(e.target.value)} style={{ maxWidth: 140 }} />
            <Button size="sm" variant="secondary" onClick={() => { void handleNativeAlarm() }}>
              ⏰ {en ? 'Set Phone Clock Alarm' : 'ضبط منبه ساعة الموبايل'}
            </Button>
          </div>
        </Card>
      </div>
    </div>
  )
}
