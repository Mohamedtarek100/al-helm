import { useCallback, useEffect, useState } from 'react'
import { Button } from './Button'
import { Card } from './Card'
import { BellIcon, CloseIcon } from './icons'
import { useI18n } from '../i18n/useI18n'
import { useToast } from './toastContext'
import {
  dismissPermissionBanner,
  getPermissionsSnapshot,
  isPermissionBannerDismissed,
  openExactAlarmPermissionSettings,
  requestAllCorePermissions,
  requestContactsAndPhonePermissions,
  requestMicrophonePermission,
  requestNotificationPermissionAll,
  type PermissionsSnapshot,
  type PermissionStateValue,
} from '../services/permissions'

function badgeFor(state: PermissionStateValue, en: boolean) {
  if (state === 'granted') return { cls: 'pro-kpi-delta--up', text: en ? 'Allowed' : 'مفعّل' }
  if (state === 'denied') return { cls: 'pro-kpi-delta--down', text: en ? 'Blocked' : 'مرفوض' }
  if (state === 'unsupported') return { cls: 'pro-kpi-delta--flat', text: en ? 'Browser mode' : 'وضع المتصفح' }
  return { cls: 'pro-kpi-delta--flat', text: en ? 'Not granted' : 'مطلوب إذن' }
}

/**
 * Polite onboarding bar that invites the user to grant Notification / Exact Alarm
 * permissions once, without nagging after dismissal or once granted.
 */
export function PermissionPromptBanner() {
  const { language } = useI18n()
  const en = language === 'en'
  const { notify } = useToast()
  const [snap, setSnap] = useState<PermissionsSnapshot | null>(null)
  const [dismissed, setDismissed] = useState<boolean>(isPermissionBannerDismissed)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (dismissed) return
    let mounted = true
    void getPermissionsSnapshot().then((s) => {
      if (mounted) setSnap(s)
    })
    return () => { mounted = false }
  }, [dismissed])

  if (dismissed || !snap) return null
  const needsNotif = snap.notifications === 'prompt'
  const needsExact = snap.platform === 'android' && snap.exactAlarms !== 'granted'
  if (!needsNotif && !needsExact) return null

  const grant = async () => {
    setBusy(true)
    try {
      const next = await requestAllCorePermissions()
      setSnap(next)
      if (next.notifications === 'granted') {
        notify(en ? 'Alarm & notification permissions enabled!' : 'تم تفعيل أذونات الإشعارات والمنبهات بنجاح!', 'success')
      } else {
        notify(en ? 'Enable notifications in device settings for reliable alarms.' : 'فعّل الإشعارات من إعدادات الجهاز عشان المنبهات تشتغل بدقة.', 'warning')
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="perm-banner" role="region" aria-label={en ? 'App permissions' : 'أذونات التطبيق'}>
      <div className="row" style={{ gap: 10, minWidth: 0 }}>
        <span className="perm-banner__icon" aria-hidden="true"><BellIcon size={18} /></span>
        <div style={{ minWidth: 0 }}>
          <strong className="t-sm">
            {en ? 'Enable Notifications & Exact Alarms' : 'فعّل أذونات الإشعارات والمنبهات الدقيقة'}
          </strong>
          <p className="t-xs t-muted">
            {snap.platform === 'android'
              ? (en ? 'Allow notifications & exact alarms so your schedules, custom ringtones, and reminders ring right on time.' : 'اسمح بالإشعارات والمنبهات الدقيقة عشان منبهاتك ونغماتك وجدولك يشتغلوا في معادهم بالظبط.')
              : (en ? 'Allow browser notifications so alarms, focus sprints, and automations alert you immediately.' : 'اسمح بإشعارات المتصفح عشان المنبهات وجلسات التركيز والأتمتة ينبهوك فوراً.')}
          </p>
        </div>
      </div>
      <div className="row" style={{ gap: 6, flex: 'none' }}>
        <Button size="sm" variant="primary" loading={busy} onClick={() => { void grant() }}>
          {en ? 'Grant Permissions' : 'تفعيل الأذونات'}
        </Button>
        <button
          type="button"
          className="icon-btn icon-btn--ghost"
          aria-label={en ? 'Dismiss' : 'إغلاق'}
          onClick={() => { dismissPermissionBanner(); setDismissed(true) }}
        >
          <CloseIcon size={16} />
        </button>
      </div>
    </div>
  )
}

/** Full Permissions Center card shown inside Settings. */
export function PermissionsSettingsCard() {
  const { language, t } = useI18n()
  const en = language === 'en'
  const { notify } = useToast()
  const [snap, setSnap] = useState<PermissionsSnapshot | null>(null)
  const [busy, setBusy] = useState(false)

  const refresh = useCallback(async () => {
    const s = await getPermissionsSnapshot()
    setSnap(s)
  }, [])

  useEffect(() => { void refresh() }, [refresh])

  const reqNotif = async () => {
    setBusy(true)
    try {
      const state = await requestNotificationPermissionAll()
      await refresh()
      notify(
        state === 'granted'
          ? (en ? 'Notifications allowed.' : 'تم السماح بالإشعارات.')
          : (en ? 'Notification permission denied — check system settings.' : 'إذن الإشعارات مرفوض — فعّله من إعدادات الجهاز/المتصفح.'),
        state === 'granted' ? 'success' : 'warning',
      )
    } finally {
      setBusy(false)
    }
  }

  const reqExact = async () => {
    setBusy(true)
    try {
      await openExactAlarmPermissionSettings()
      await refresh()
    } finally {
      setBusy(false)
    }
  }

  const reqMic = async () => {
    setBusy(true)
    try {
      const state = await requestMicrophonePermission()
      await refresh()
      notify(
        state === 'granted'
          ? (en ? 'Microphone enabled for Voice AI.' : 'تم تفعيل الميكروفون للأوامر الصوتية للـ AI.')
          : (en ? 'Microphone access blocked.' : 'تعذر تفعيل الميكروفون.'),
        state === 'granted' ? 'success' : 'warning',
      )
    } finally {
      setBusy(false)
    }
  }

  const reqMobile = async (perm: 'contacts' | 'phone') => {
    setBusy(true)
    try {
      await requestContactsAndPhonePermissions(perm)
      await refresh()
      notify(en ? 'Mobile permission updated.' : 'تم تحديث إذن الموبايل.', 'success')
    } finally {
      setBusy(false)
    }
  }

  const notifBadge = badgeFor(snap?.notifications ?? 'prompt', en)
  const exactBadge = badgeFor(snap?.exactAlarms ?? 'unsupported', en)
  const micBadge = badgeFor(snap?.microphone ?? 'prompt', en)
  const contactsBadge = badgeFor(snap?.contacts ?? 'unsupported', en)
  const phoneBadge = badgeFor(snap?.phone ?? 'unsupported', en)

  return (
    <Card className="settings-card">
      <div className="row row--between" style={{ marginBottom: 8, flexWrap: 'wrap', gap: 8 }}>
        <div>
          <h2 className="section-head__title">{t('permissionsTitle')}</h2>
          <p className="t-xs t-muted">{t('permissionsSubtitle')}</p>
        </div>
        <Button size="sm" variant="primary" loading={busy} onClick={() => { void requestAllCorePermissions().then(setSnap) }}>
          {t('permissionsGrantAll')}
        </Button>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 12 }}>
        <div className="pro-deadline-item">
          <div>
            <div style={{ fontWeight: 700, fontSize: 'var(--t-sm)' }}>{en ? 'Notifications & Alarms' : 'الإشعارات والمنبهات'}</div>
            <div className="t-xs t-muted">{en ? 'Required for reminders, announcements & automations' : 'مطلوب للمنبهات، الإعلانات، وتنبيهات الأتمتة'}</div>
          </div>
          <div className="row" style={{ gap: 8 }}>
            <span className={`pro-kpi-delta ${notifBadge.cls}`}>{notifBadge.text}</span>
            {snap?.notifications !== 'granted' && snap?.notifications !== 'unsupported' && (
              <Button size="sm" variant="secondary" loading={busy} onClick={() => { void reqNotif() }}>
                {en ? 'Allow' : 'سماح'}
              </Button>
            )}
          </div>
        </div>

        <div className="pro-deadline-item">
          <div>
            <div style={{ fontWeight: 700, fontSize: 'var(--t-sm)' }}>{en ? 'Exact Alarms (Android 12+)' : 'المنبهات الدقيقة (أندرويد 12+)'}</div>
            <div className="t-xs t-muted">
              {snap?.platform === 'android'
                ? (en ? 'Fires alarms at the exact minute even in Doze mode' : 'يضمن رنين المنبه في الدقيقة المضبوطة حتى في وضع السكون')
                : (en ? 'Active automatically on Android APK builds' : 'يعمل تلقائياً عند تثبيت تطبيق أندرويد APK')}
            </div>
          </div>
          <div className="row" style={{ gap: 8 }}>
            <span className={`pro-kpi-delta ${exactBadge.cls}`}>{exactBadge.text}</span>
            {snap?.platform === 'android' && snap.exactAlarms !== 'granted' && (
              <Button size="sm" variant="secondary" loading={busy} onClick={() => { void reqExact() }}>
                {en ? 'Open Settings' : 'فتح الإعدادات'}
              </Button>
            )}
          </div>
        </div>

        <div className="pro-deadline-item">
          <div>
            <div style={{ fontWeight: 700, fontSize: 'var(--t-sm)' }}>{en ? 'Microphone (Voice AI)' : 'الميكروفون (الأوامر الصوتية للـ AI)'}</div>
            <div className="t-xs t-muted">{en ? 'Speak commands directly to the AI Agent' : 'التحدث مباشرة مع مساعد الذكاء الاصطناعي'}</div>
          </div>
          <div className="row" style={{ gap: 8 }}>
            <span className={`pro-kpi-delta ${micBadge.cls}`}>{micBadge.text}</span>
            {snap?.microphone !== 'granted' && snap?.microphone !== 'unsupported' && (
              <Button size="sm" variant="secondary" loading={busy} onClick={() => { void reqMic() }}>
                {en ? 'Allow' : 'سماح'}
              </Button>
            )}
          </div>
        </div>

        <div className="pro-deadline-item">
          <div>
            <div style={{ fontWeight: 700, fontSize: 'var(--t-sm)' }}>{en ? 'Contacts (AI Smart Dialing)' : 'جهات الاتصال (الاتصال الذكي بالـ AI)'}</div>
            <div className="t-xs t-muted">
              {snap?.platform === 'android'
                ? (en ? 'Let AI find a contact by name when you say "Call Ahmed"' : 'يسمح للـ AI بالبحث عن الرقم بالاسم لما تقوله "اتصل بأحمد"')
                : (en ? 'Available on Android APK builds' : 'متاح على تطبيق أندرويد APK')}
            </div>
          </div>
          <div className="row" style={{ gap: 8 }}>
            <span className={`pro-kpi-delta ${contactsBadge.cls}`}>{contactsBadge.text}</span>
            {snap?.platform === 'android' && snap.contacts !== 'granted' && (
              <Button size="sm" variant="secondary" loading={busy} onClick={() => { void reqMobile('contacts') }}>
                {en ? 'Allow' : 'سماح'}
              </Button>
            )}
          </div>
        </div>

        <div className="pro-deadline-item">
          <div>
            <div style={{ fontWeight: 700, fontSize: 'var(--t-sm)' }}>{en ? 'Phone Calls (Android)' : 'المكالمات الهاتفية (أندرويد)'}</div>
            <div className="t-xs t-muted">
              {snap?.platform === 'android'
                ? (en ? 'Place calls directly via AI (or use safe dialer without permission)' : 'إجراء المكالمات مباشرة عبر الـ AI (أو فتح شاشة الاتصال بدون إذن)')
                : (en ? 'Available on Android APK builds' : 'متاح على تطبيق أندرويد APK')}
            </div>
          </div>
          <div className="row" style={{ gap: 8 }}>
            <span className={`pro-kpi-delta ${phoneBadge.cls}`}>{phoneBadge.text}</span>
            {snap?.platform === 'android' && snap.phone !== 'granted' && (
              <Button size="sm" variant="secondary" loading={busy} onClick={() => { void reqMobile('phone') }}>
                {en ? 'Allow' : 'سماح'}
              </Button>
            )}
          </div>
        </div>
      </div>
    </Card>
  )
}
