import { useCallback, useEffect, useState } from 'react'
import { Button } from './Button'
import { Card } from './Card'
import { Field, TextInput } from './Field'
import {
  BotSparkIcon,
  CalendarIcon,
  ClockIcon,
  FlashlightIcon,
  GlobeIcon,
  LockIcon,
  MailIcon,
  PhoneCallIcon,
  RefreshIcon,
  SmartphoneIcon,
  TrashCleanIcon,
  VolumeIcon,
  ZapBoltIcon,
} from './icons'
import { useI18n } from '../i18n/useI18n'
import { useToast } from './toastContext'
import {
  addDeviceCalendarEvent,
  clearAppCacheStorage,
  composeDeviceEmail,
  dialPhoneNumber,
  formatBytesReadable,
  getDeviceStatusSnapshot,
  launchDeviceApp,
  openDeviceSettingsScreen,
  openEmailInbox,
  openMobileApp,
  sendWhatsappMessage,
  setDeviceVolume,
  setNativeCountdownTimer,
  setNativeSystemAlarm,
  toggleDeviceFlashlight,
  vibrateDevice,
  type DeviceStatusSnapshot,
} from '../services/deviceBridge'
import { requestContactsAndPhonePermissions } from '../services/permissions'
import { ConnectedAppsModal } from './ConnectedAppsModal'

export function MobileHubPanel() {
  const { language } = useI18n()
  const en = language === 'en'
  const { notify } = useToast()
  const [status, setStatus] = useState<DeviceStatusSnapshot | null>(null)
  const [busy, setBusy] = useState(false)
  const [torchOn, setTorchOn] = useState(false)
  const [volLevel, setVolLevel] = useState(60)
  const [appQuery, setAppQuery] = useState('')
  const [phone, setPhone] = useState('')
  const [waText, setWaText] = useState('')
  const [emailTo, setEmailTo] = useState('')
  const [emailSubj, setEmailSubj] = useState('')
  const [mapsQuery, setMapsQuery] = useState('')
  const [alarmTime, setAlarmTime] = useState('07:30')
  const [connectedOpen, setConnectedOpen] = useState(false)

  const refresh = useCallback(async () => {
    const snap = await getDeviceStatusSnapshot()
    setStatus(snap)
  }, [])

  useEffect(() => {
    let active = true
    void getDeviceStatusSnapshot().then((snap) => { if (active) setStatus(snap) })
    return () => { active = false }
  }, [])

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

  const handleFlashlight = async () => {
    const res = await toggleDeviceFlashlight(!torchOn)
    if (res.native) {
      setTorchOn(Boolean(res.enabled))
      notify(res.enabled ? (en ? 'Flashlight ON' : 'تم تشغيل الكشاف') : (en ? 'Flashlight OFF' : 'تم إطفاء الكشاف'), 'success')
    } else {
      notify(en ? 'Flashlight hardware control works on Android APK.' : 'التحكم في كشاف الموبايل يعمل على تطبيق الأندرويد APK.', 'info')
    }
  }

  const handleVolume = async (pct: number) => {
    setVolLevel(pct)
    const res = await setDeviceVolume('media', pct)
    notify(
      res.native
        ? (en ? `Media volume set to ${pct}%` : `تم ضبط صوت الوسائط على ${pct}%`)
        : (en ? 'Volume hardware control works on Android APK.' : 'ضبط صوت الجهاز يعمل على تطبيق الأندرويد APK.'),
      res.native ? 'success' : 'info',
    )
  }

  const handleNativeAlarm = async () => {
    const m = /^(\d{1,2}):(\d{2})$/.exec(alarmTime.trim())
    if (!m) return
    const res = await setNativeSystemAlarm(Number(m[1]), Number(m[2]), '4uLife Alarm')
    notify(
      res.native
        ? (en ? `Opened Android Clock alarm for ${alarmTime}` : `تم ضبط منبه ساعة الموبايل على ${alarmTime}`)
        : (en ? 'Native Clock alarm opens on Android APK.' : 'منبه ساعة النظام يعمل على تطبيق الأندرويد APK.'),
      res.native ? 'success' : 'info',
    )
  }

  const handleLaunchAnyApp = async () => {
    if (!appQuery.trim()) return
    const res = await launchDeviceApp(appQuery.trim())
    notify(
      res.ok
        ? (en ? `Launched ${res.name || appQuery}` : `تم فتح ${res.name || appQuery}`)
        : (en ? `App "${appQuery}" not found.` : `لم يتم العثور على تطبيق "${appQuery}".`),
      res.ok ? 'success' : 'warning',
    )
  }

  return (
    <div className="page-stack">
      <Card>
        <div className="row row--between" style={{ flexWrap: 'wrap', gap: 10 }}>
          <div className="row" style={{ gap: 10 }}>
            <SmartphoneIcon size={22} style={{ color: 'var(--clay)' }} />
            <div>
              <h2 className="section-head__title">{en ? 'Mobile Device & OS Command Hub' : 'مركز التحكم الحقيقي في الموبايل والنظام'}</h2>
              <p className="t-xs t-muted">
                {en
                  ? 'Real hardware & OS controls: flashlight, volume, app launcher, contacts/calls, email, storage & cache.'
                  : 'تحكم فعلي في الموبايل: الكشاف، الصوت، فتح أي تطبيق مثبت، الاتصال والأسماء، الإيميل، المساحة وتنظيف الكاش.'}
              </p>
            </div>
          </div>
          <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
            <Button size="sm" variant="secondary" leadingIcon={<RefreshIcon size={14} />} onClick={() => { void refresh() }}>
              {en ? 'Refresh' : 'تحديث'}
            </Button>
            <Button
              size="sm"
              variant="primary"
              leadingIcon={<BotSparkIcon size={14} />}
              onClick={() => openAiWith(en ? 'Check my phone storage, cache, and battery status' : 'افحص حالة الموبايل ومساحة التخزين والبطارية دلوقتي')}
            >
              {en ? 'Ask AI' : 'اسأل الـ AI'}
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
              {status?.isCharging && <span className="pro-kpi-delta pro-kpi-delta--up"><ZapBoltIcon size={11} /></span>}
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
          <Button size="sm" variant={torchOn ? 'primary' : 'secondary'} leadingIcon={<FlashlightIcon size={14} />} onClick={() => { void handleFlashlight() }}>
            {torchOn ? (en ? 'Flashlight ON' : 'الكشاف شغّال') : (en ? 'Flashlight' : 'الكشاف')}
          </Button>
          <Button size="sm" variant="secondary" leadingIcon={<VolumeIcon size={14} />} onClick={() => { void handleVolume(volLevel === 0 ? 70 : 0) }}>
            {volLevel === 0 ? (en ? 'Unmute 70%' : 'تشغيل الصوت 70%') : (en ? 'Mute Media' : 'كتم الصوت')}
          </Button>
          <Button size="sm" variant="secondary" onClick={() => { void vibrateDevice(250) }}>
            {en ? 'Vibrate' : 'اهتزاز'}
          </Button>
          <Button size="sm" variant="primary" loading={busy} leadingIcon={<TrashCleanIcon size={14} />} onClick={() => { void handleClearCache() }}>
            {en ? 'Clear 4uLife Cache' : 'تنظيف كاش التطبيق'}
          </Button>
          <Button size="sm" variant="secondary" onClick={() => { void openDeviceSettingsScreen('storage').then((r) => { if (!r.native) notify(en ? 'Opens Android Storage Cleaner on APK.' : 'يفتح مدير التخزين مباشرة على تطبيق الأندرويد APK.', 'info') }) }}>
            {en ? 'System Storage' : 'مدير التخزين'}
          </Button>
          <Button size="sm" variant="primary" leadingIcon={<MailIcon size={14} />} onClick={() => setConnectedOpen(true)}>
            {en ? 'Connect Gmail · Outlook · WhatsApp · FB' : 'ربط Gmail · Outlook · WhatsApp · FB'}
          </Button>
          <Button size="sm" variant="secondary" leadingIcon={<MailIcon size={14} />} onClick={() => { void openEmailInbox() }}>
            {en ? 'Open Gmail' : 'فتح الإيميل'}
          </Button>
          <Button size="sm" variant="secondary" leadingIcon={<LockIcon size={14} />} onClick={() => { void requestContactsAndPhonePermissions('all').then(() => notify(en ? 'Checked Contacts & Phone permissions.' : 'تم التحقق من أذونات جهات الاتصال والمكالمات.', 'info')) }}>
            {en ? 'Contacts & Phone Perms' : 'أذونات الاتصال والأسماء'}
          </Button>
        </div>
      </Card>

      <div className="grid grid--2">
        <Card>
          <h3 className="section-head__title">{en ? 'Launch Any Phone App & Call' : 'فتح أي تطبيق على الموبايل والاتصال'}</h3>
          <div className="row" style={{ gap: 8, marginTop: 10 }}>
            <TextInput value={appQuery} onChange={(e) => setAppQuery(e.target.value)} placeholder={en ? 'Telegram, Instagram, Spotify, Camera…' : 'تيليجرام، إنستجرام، يوتيوب، الكاميرا…'} />
            <Button size="sm" variant="primary" disabled={!appQuery.trim()} onClick={() => { void handleLaunchAnyApp() }}>
              {en ? 'Launch' : 'فتح'}
            </Button>
          </div>
          <div className="form-grid" style={{ marginTop: 12 }}>
            <Field label={en ? 'Phone number' : 'رقم الهاتف'} className="form-grid__full">
              <TextInput value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+2010..." />
            </Field>
            <Field label={en ? 'WhatsApp message (optional)' : 'رسالة واتساب (اختياري)'} className="form-grid__full">
              <TextInput value={waText} onChange={(e) => setWaText(e.target.value)} placeholder={en ? 'Hi, quick update…' : 'أهلاً، بخصوص…'} />
            </Field>
          </div>
          <div className="row row--wrap" style={{ gap: 8, marginTop: 10 }}>
            <Button size="sm" variant="primary" leadingIcon={<PhoneCallIcon size={14} />} disabled={!phone.trim()} onClick={() => { void dialPhoneNumber(phone) }}>
              {en ? 'Call / Dial' : 'اتصال'}
            </Button>
            <Button size="sm" variant="secondary" disabled={!phone.trim() && !waText.trim()} onClick={() => { void sendWhatsappMessage(phone, waText) }}>
              WhatsApp
            </Button>
          </div>
        </Card>

        <Card>
          <h3 className="section-head__title">{en ? 'Email, Maps, Timer & Calendar' : 'إيميل، خرائط، مؤقت وتقويم النظام'}</h3>
          <div className="form-grid" style={{ marginTop: 10 }}>
            <Field label={en ? 'Email to' : 'إلى بريد'}>
              <TextInput value={emailTo} onChange={(e) => setEmailTo(e.target.value)} placeholder="name@example.com" />
            </Field>
            <Field label={en ? 'Subject' : 'الموضوع'}>
              <TextInput value={emailSubj} onChange={(e) => setEmailSubj(e.target.value)} placeholder={en ? 'Project update' : 'تحديث المشروع'} />
            </Field>
          </div>
          <div className="row row--wrap" style={{ gap: 8, marginTop: 10 }}>
            <Button size="sm" variant="primary" leadingIcon={<MailIcon size={14} />} onClick={() => { void composeDeviceEmail({ to: emailTo, subject: emailSubj }) }}>
              {en ? 'Compose Email' : 'كتابة إيميل'}
            </Button>
            <Button size="sm" variant="secondary" leadingIcon={<CalendarIcon size={14} />} onClick={() => { void addDeviceCalendarEvent({ title: emailSubj || '4uLife Study Session' }) }}>
              {en ? 'Add Calendar Event' : 'إضافة للتقويم'}
            </Button>
          </div>

          <div className="row" style={{ gap: 8, marginTop: 12 }}>
            <TextInput value={mapsQuery} onChange={(e) => setMapsQuery(e.target.value)} placeholder={en ? 'Search Google Maps…' : 'ابحث في خرائط جوجل…'} />
            <Button size="sm" variant="secondary" leadingIcon={<GlobeIcon size={14} />} disabled={!mapsQuery.trim()} onClick={() => { void openMobileApp('maps', mapsQuery) }}>
              {en ? 'Maps' : 'خرائط'}
            </Button>
          </div>

          <div className="row row--wrap" style={{ gap: 8, marginTop: 10 }}>
            <TextInput type="time" value={alarmTime} onChange={(e) => setAlarmTime(e.target.value)} style={{ maxWidth: 140 }} />
            <Button size="sm" variant="secondary" leadingIcon={<ClockIcon size={14} />} onClick={() => { void handleNativeAlarm() }}>
              {en ? 'Phone Alarm' : 'منبه الموبايل'}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => { void setNativeCountdownTimer(600, '4uLife 10m Timer') }}>
              {en ? '10m Timer' : 'مؤقت 10د'}
            </Button>
          </div>
        </Card>
      </div>
      <ConnectedAppsModal
        open={connectedOpen}
        en={en}
        onClose={() => setConnectedOpen(false)}
        onRunPrompt={(prompt) => openAiWith(prompt)}
      />
    </div>
  )
}
