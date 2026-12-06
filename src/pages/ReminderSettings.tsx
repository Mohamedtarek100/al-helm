import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '../components/Button'
import { Card } from '../components/Card'
import { Field, Select, TextInput, Toggle } from '../components/Field'
import {
  BellIcon,
  CheckIcon,
  ClockIcon,
  EditIcon,
  PlayIcon,
  PlusIcon,
  TrashIcon,
  UploadIcon,
  VolumeIcon,
} from '../components/icons'
import { updateSettings, useSettings, createAlarm, updateAlarm, deleteAlarm } from '../services/store'
import { canScheduleReminders, requestReminderPermission, sendTestNotification, syncReminders, type ReminderSyncResult } from '../services/reminders'
import {
  checkNativeAlarmPermissions,
  hasNativeAlarmBridge,
  openNativeExactAlarmSettings,
  openNativeFullScreenSettings,
  triggerNativeRealTestAlarm,
  type NativeAlarmPermissions,
} from '../services/alarmBridge'
import { REMINDER_TONES } from '../services/alarmTones'
import { deleteCustomAlarmTone, isCustomTone, playAlarmAudio, stopActiveAlarmAudio, uploadCustomAlarmTone } from '../services/customTones'
import { triggerAlarmRinging } from '../components/AlarmRingingModal'
import type { ReminderPreference, ReminderTone } from '../types'
import { useToast } from '../components/toastContext'
import { ConfirmDialog, Modal } from '../components/Modal'
import { useI18n } from '../i18n/useI18n'
import type { TranslationKey } from '../i18n/translations'

const LABEL_KEY: Record<string, TranslationKey> = {
  rem_morning: 'reminderMorning',
  rem_afternoon: 'reminderAfternoon',
  rem_evening: 'reminderEvening',
  rem_studio: 'reminderStudio',
  rem_break: 'reminderBreak',
}

function defaultLabel(id: string, t: (key: TranslationKey) => string, fallback: string): string {
  const key = LABEL_KEY[id]
  return key ? t(key) : fallback
}

function dateTimeIsFuture(date: string, time: string): boolean {
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
  const clock = /^(\d{2}):(\d{2})$/.exec(time)
  if (!day || !clock) return false
  const year = Number(day[1]), month = Number(day[2]), dayOfMonth = Number(day[3])
  const hours = Number(clock[1]), minutes = Number(clock[2])
  const requested = new Date(year, month - 1, dayOfMonth, hours, minutes, 0, 0)
  if (
    requested.getFullYear() !== year ||
    requested.getMonth() !== month - 1 ||
    requested.getDate() !== dayOfMonth ||
    requested.getHours() !== hours ||
    requested.getMinutes() !== minutes
  ) return false
  return requested.getTime() > Date.now()
}

function nextTriggerDate(reminder: { time: string; date?: string | null }, now = new Date()): Date | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(reminder.time.trim())
  if (!match) return null
  const hours = Number(match[1])
  const minutes = Number(match[2])
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null
  if (reminder.date) {
    const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(reminder.date)
    if (!day) return null
    const d = new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3]), hours, minutes, 0, 0)
    return d.getTime() > now.getTime() ? d : null
  }
  const cand = new Date(now)
  cand.setHours(hours, minutes, 0, 0)
  if (cand.getTime() <= now.getTime()) cand.setDate(cand.getDate() + 1)
  return cand
}

function formatCountdown(target: Date, now: Date, en: boolean): string {
  const diffMin = Math.max(1, Math.round((target.getTime() - now.getTime()) / 60_000))
  const days = Math.floor(diffMin / (60 * 24))
  const hours = Math.floor((diffMin % (60 * 24)) / 60)
  const mins = diffMin % 60
  if (en) {
    if (days > 0) return `in ${days}d ${hours}h`
    if (hours > 0) return `in ${hours}h ${mins}m`
    return `in ${mins}m`
  }
  if (days > 0) return `بعد ${days} يوم و${hours} س`
  if (hours > 0) return `بعد ${hours} س و${mins} د`
  return `بعد ${mins} دقيقة`
}

function format12h(time: string, en: boolean): { clock: string; period: string } {
  const m = /^(\d{1,2}):(\d{2})$/.exec(time.trim())
  if (!m) return { clock: time, period: '' }
  const h24 = Number(m[1])
  const mins = m[2]
  const period = h24 >= 12 ? (en ? 'PM' : 'م') : (en ? 'AM' : 'ص')
  const h12 = h24 % 12 || 12
  return { clock: `${String(h12).padStart(2, '0')}:${mins}`, period }
}

export function ReminderSettings() {
  const settings = useSettings()
  const { t, language } = useI18n()
  const en = language === 'en'
  const supported = canScheduleReminders()
  const hasRealBridge = hasNativeAlarmBridge()
  const { notify } = useToast()

  const [pendingId, setPendingId] = useState<string | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [form, setForm] = useState<{ label: string; time: string; date: string; tone: ReminderTone }>({
    label: '',
    time: '07:00',
    date: '',
    tone: 'alarm',
  })
  const [lastResult, setLastResult] = useState<ReminderSyncResult | null>(null)
  const [nativePerms, setNativePerms] = useState<NativeAlarmPermissions | null>(null)
  const [testResult, setTestResult] = useState<string | null>(null)
  const [testing, setTesting] = useState(false)
  const [uploadingTone, setUploadingTone] = useState(false)
  const toneInputRef = useRef<HTMLInputElement>(null)
  const [savingAlarm, setSavingAlarm] = useState(false)
  const savingAlarmRef = useRef(false)
  const [nowTick, setNowTick] = useState(() => new Date())

  const reminders = settings.reminders
  const customTones = settings.customTones ?? []

  useEffect(() => {
    const id = window.setInterval(() => setNowTick(new Date()), 30_000)
    return () => window.clearInterval(id)
  }, [])

  useEffect(() => {
    if (!hasRealBridge) return
    let active = true
    const refresh = () => {
      void checkNativeAlarmPermissions().then((p) => { if (active) setNativePerms(p) })
    }
    refresh()
    window.addEventListener('focus', refresh)
    return () => {
      active = false
      window.removeEventListener('focus', refresh)
    }
  }, [hasRealBridge])

  const resync = useCallback(async (list = reminders) => {
    if (!supported) return null
    const result = await syncReminders(list)
    setLastResult(result)
    return result
  }, [reminders, supported])

  useEffect(() => {
    if (!supported) return
    if (!reminders.some((reminder) => reminder.enabled)) return
    void resync(reminders)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supported])

  const nextAlarmInfo = useMemo(() => {
    let best: { reminder: ReminderPreference; at: Date } | null = null
    for (const r of reminders) {
      if (!r.enabled) continue
      const at = nextTriggerDate(r, nowTick)
      if (!at) continue
      if (!best || at.getTime() < best.at.getTime()) best = { reminder: r, at }
    }
    return best
  }, [reminders, nowTick])

  const enabledCount = reminders.filter((r) => r.enabled).length

  const toggle = async (id: string, enabled: boolean) => {
    const next = reminders.map((reminder) => (reminder.id === id ? { ...reminder, enabled } : reminder))
    setPendingId(id)
    setLastResult(null)
    try {
      if (enabled && supported) {
        const granted = await requestReminderPermission()
        if (!granted) {
          setLastResult({ scheduled: 0, permissionGranted: false, webUnsupported: false, error: 'permission_denied' })
          notify(t('testNotificationPermission'), 'warning')
          return
        }
      }
      await updateSettings({ reminders: next, notificationsOptIn: next.some((reminder) => reminder.enabled) })
      const result = await resync(next)
      if (supported && result?.error) notify(result.error, 'danger')
    } catch (error) {
      notify(error instanceof Error ? error.message : t('retry'), 'danger')
    } finally {
      setPendingId(null)
    }
  }

  const changeTime = async (id: string, time: string) => {
    if (!/^\d{2}:\d{2}$/.test(time)) return
    const current = reminders.find((reminder) => reminder.id === id)
    if (!current) return
    if (current.date && !dateTimeIsFuture(current.date, time)) {
      notify(en ? 'This one-time alarm date has passed.' : 'موعد المنبه لمرة واحدة انتهى بالفعل.', 'warning')
      return
    }
    const next = reminders.map((reminder) => (reminder.id === id ? { ...reminder, time } : reminder))
    setPendingId(id)
    try {
      await updateSettings({ reminders: next })
      if (next.find((reminder) => reminder.id === id)?.enabled && supported) {
        const result = await resync(next)
        if (result?.error) notify(result.error, 'danger')
      }
    } catch (error) {
      notify(error instanceof Error ? error.message : t('retry'), 'danger')
    } finally {
      setPendingId(null)
    }
  }

  const changeTone = async (id: string, tone: ReminderTone) => {
    const next = reminders.map((reminder) => (reminder.id === id ? { ...reminder, tone } : reminder))
    setPendingId(id)
    try {
      await updateSettings({ reminders: next })
      if (next.find((reminder) => reminder.id === id)?.enabled && supported) {
        const result = await resync(next)
        if (result?.error) {
          notify(`${t('alarmSaved')} ${t('reminderScheduleFailed', { error: result.error })}`, 'danger')
          return
        }
      }
      notify(t('alarmSaved'), 'success')
    } catch (error) {
      notify(error instanceof Error ? error.message : t('retry'), 'danger')
    } finally {
      setPendingId(null)
    }
  }

  const audition = async (tone: ReminderTone) => {
    setTesting(true)
    try {
      if (supported && !hasRealBridge && !isCustomTone(tone)) {
        const result = await sendTestNotification(tone)
        setTestResult(result.ok
          ? t('alarmPreviewSent')
          : result.error === 'permission_denied' ? t('testNotificationPermission') : t('alarmPreviewFailed'))
        return
      }
      const preview = await playAlarmAudio(tone, { loop: false })
      setTestResult(preview.ok ? t('alarmPreviewWeb') : t('alarmNoSounds'))
    } finally {
      setTesting(false)
    }
  }

  const testRealRing = async (delaySeconds = 0) => {
    setTesting(true)
    setTestResult(null)
    const testLabel = en ? '4uLife Real Alarm Test' : 'تجربة رنين منبه 4uLife الحقيقي'
    const chosenTone: ReminderTone = customTones[0] ? (`custom:${customTones[0].id}` as ReminderTone) : 'alarm'
    try {
      if (hasRealBridge) {
        const granted = await requestReminderPermission()
        if (!granted) {
          setTestResult(t('testNotificationPermission'))
          return
        }
        const res = await triggerNativeRealTestAlarm({
          label: testLabel,
          tone: isCustomTone(chosenTone) ? 'alarm' : chosenTone,
          delaySeconds,
        })
        if (res.ok) {
          setTestResult(
            delaySeconds > 0
              ? (en ? `Real Android alarm scheduled in ${delaySeconds}s — lock your screen to watch it wake & ring!` : `تم ضبط رنين أندرويد حقيقي بعد ${delaySeconds} ثواني — اقفل الشاشة وشوفه بيصحّي الموبايل ويرن!`)
              : (en ? 'Real Android Alarm Service started!' : 'تم تشغيل رنين أندرويد الحقيقي الآن!'),
          )
          return
        }
      }
      // Web / fallback interactive full-screen ringing alarm modal + looping sound
      if (delaySeconds > 0) {
        setTestResult(en ? `Ringing in ${delaySeconds} seconds…` : `سيرن المنبه خلال ${delaySeconds} ثواني…`)
        window.setTimeout(() => {
          triggerAlarmRinging({
            id: 'preview',
            label: testLabel,
            time: new Date().toTimeString().slice(0, 5),
            tone: chosenTone,
          })
        }, delaySeconds * 1000)
      } else {
        triggerAlarmRinging({
          id: 'preview',
          label: testLabel,
          time: new Date().toTimeString().slice(0, 5),
          tone: chosenTone,
        })
      }
    } finally {
      setTesting(false)
    }
  }

  const handleUploadTone = async (file?: File) => {
    if (!file) return
    setUploadingTone(true)
    try {
      const added = await uploadCustomAlarmTone(file)
      notify(en ? `Added ringtone "${added.name}"` : `تمت إضافة النغمة «${added.name}» بنجاح`, 'success')
    } catch (error) {
      notify(error instanceof Error ? error.message : t('retry'), 'danger')
    } finally {
      setUploadingTone(false)
      if (toneInputRef.current) toneInputRef.current.value = ''
    }
  }

  const handleRemoveCustomTone = async (id: string) => {
    stopActiveAlarmAudio()
    await deleteCustomAlarmTone(id)
    notify(en ? 'Ringtone removed.' : 'تم حذف النغمة المخصصة.', 'info')
  }

  const openCreate = () => {
    setEditingId(null)
    setForm({ label: '', time: '07:00', date: '', tone: 'alarm' })
    setFormError(null)
    setDialogOpen(true)
  }

  const openEdit = (reminder: ReminderPreference) => {
    setEditingId(reminder.id)
    setForm({ label: reminder.label, time: reminder.time, date: reminder.date ?? '', tone: reminder.tone ?? 'alarm' })
    setFormError(null)
    setDialogOpen(true)
  }

  const submitAlarm = async () => {
    if (savingAlarmRef.current) return
    if (!form.label.trim()) { setFormError(t('alarmTitleRequired')); return }
    if (!/^\d{2}:\d{2}$/.test(form.time)) { setFormError(t('alarmTimeRequired')); return }
    if (form.date && !dateTimeIsFuture(form.date, form.time)) {
      setFormError(en ? 'Choose a future date and time.' : 'اختر تاريخاً ووقتاً في المستقبل.')
      return
    }
    savingAlarmRef.current = true
    setSavingAlarm(true)
    let preferenceSaved = false
    let permissionDenied = false
    try {
      let enabled = editingId
        ? reminders.find((reminder) => reminder.id === editingId)?.enabled ?? true
        : true
      if (enabled && supported) {
        const granted = await requestReminderPermission()
        if (!granted) {
          enabled = false
          permissionDenied = true
          setLastResult({ scheduled: 0, permissionGranted: false, webUnsupported: false, error: 'permission_denied' })
        }
      }
      if (editingId) {
        await updateAlarm(editingId, { label: form.label, time: form.time, date: form.date || null, tone: form.tone, enabled })
      } else {
        await createAlarm({ label: form.label, time: form.time, date: form.date || null, tone: form.tone, enabled })
      }
      preferenceSaved = true
      setDialogOpen(false)
      if (permissionDenied) {
        notify(`${t('alarmSaved')} ${t('testNotificationPermission')}`, 'warning')
      } else {
        const result = await resync()
        if (supported && result?.error) {
          notify(`${t('alarmSaved')} ${t('reminderScheduleFailed', { error: result.error })}`, 'danger')
        } else {
          notify(supported ? t('reminderSavedNative') : t('reminderSavedWeb'), 'success')
        }
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : t('retry')
      if (preferenceSaved) {
        setDialogOpen(false)
        notify(`${t('alarmSaved')} ${t('reminderScheduleFailed', { error: message })}`, 'danger')
      } else {
        setFormError(message)
      }
    } finally {
      savingAlarmRef.current = false
      setSavingAlarm(false)
    }
  }

  const confirmDelete = async () => {
    if (!deletingId) return
    let preferenceRemoved = false
    try {
      await deleteAlarm(deletingId)
      preferenceRemoved = true
      setDeletingId(null)
      const result = await resync()
      if (supported && result?.error) {
        notify(`${t('alarmDeleted')} ${t('reminderScheduleFailed', { error: result.error })}`, 'danger')
      } else {
        notify(t('alarmDeleted'), 'info')
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : t('retry')
      notify(
        preferenceRemoved
          ? `${t('alarmDeleted')} ${t('reminderScheduleFailed', { error: message })}`
          : message,
        'danger',
      )
    }
  }

  const closeAlarmForm = () => {
    if (!savingAlarmRef.current) setDialogOpen(false)
  }

  const sortedReminders = useMemo(
    () => [...reminders].sort((a, b) => Number(b.enabled) - Number(a.enabled) || a.time.localeCompare(b.time)),
    [reminders],
  )

  return (
    <Card className="settings-card alarm-hub">
      <div className="alarm-hub__header">
        <div className="alarm-hub__hero">
          <div className="alarm-hub__orb">
            <BellIcon size={20} />
          </div>
          <div>
            <h2 className="section-head__title">{t('reminders')}</h2>
            <p className="t-xs t-muted" style={{ marginTop: 2 }}>
              {nextAlarmInfo
                ? (en
                    ? `Next: ${nextAlarmInfo.reminder.label} · ${formatCountdown(nextAlarmInfo.at, nowTick, true)}`
                    : `المنبه القادم: ${nextAlarmInfo.reminder.label} · ${formatCountdown(nextAlarmInfo.at, nowTick, false)}`)
                : (en
                    ? `${enabledCount} active · Loud Alarm Stream + Lockscreen Wake-Up`
                    : `${enabledCount} منبه مفعّل · رنين حقيقي على قناة المنبه وإيقاظ الشاشة`)}
            </p>
          </div>
        </div>
        <span className={`platform-pill ${supported ? 'platform-pill--native' : 'platform-pill--web'}`}>
          <ClockIcon size={13} />
          {hasRealBridge
            ? (en ? 'Android Alarm Engine' : 'محرك منبه أندرويد الحقيقي')
            : supported
              ? t('reminderPlatformAndroid')
              : t('reminderPlatformWeb')}
        </span>
      </div>

      {/* Android 12+/14+ Real Ringing Permission Status Strip */}
      {nativePerms && (!nativePerms.exactAlarmGranted || !nativePerms.fullScreenIntentGranted) && (
        <div className="alarm-perm-banner">
          <p className="t-xs" style={{ margin: 0, fontWeight: 700 }}>
            {en
              ? 'Enable Android Alarm Permissions so alarms wake your lockscreen & ring loudly at the exact second:'
              : 'فعّل أذونات منبه أندرويد علشان يرن بصوت عالي ويصحّي الشاشة في الميعاد بالثانية:'}
          </p>
          <div className="row row--wrap" style={{ gap: 6, marginTop: 8 }}>
            {!nativePerms.exactAlarmGranted && (
              <Button size="sm" variant="primary" onClick={() => { void openNativeExactAlarmSettings() }}>
                {en ? 'Allow Exact Alarms' : 'تفعيل المنبه الدقيق'}
              </Button>
            )}
            {!nativePerms.fullScreenIntentGranted && (
              <Button size="sm" variant="secondary" onClick={() => { void openNativeFullScreenSettings() }}>
                {en ? 'Allow Lockscreen Ringing' : 'تفعيل الرنين على شاشة القفل'}
              </Button>
            )}
          </div>
        </div>
      )}

      {/* Action Bar */}
      <div className="alarm-hub__actions">
        <Button variant="primary" size="sm" leadingIcon={<PlusIcon size={15} />} onClick={openCreate}>
          {t('alarmNew')}
        </Button>
        <Button variant="secondary" size="sm" leadingIcon={<VolumeIcon size={15} />} loading={testing} onClick={() => { void testRealRing(0) }}>
          {en ? 'Test Ring Now' : 'جرّب الرنين الآن'}
        </Button>
        <Button variant="secondary" size="sm" leadingIcon={<ClockIcon size={15} />} loading={testing} onClick={() => { void testRealRing(5) }}>
          {en ? 'Ring in 5s' : 'رنين بعد 5 ثواني'}
        </Button>
        <Button variant="ghost" size="sm" leadingIcon={<UploadIcon size={15} />} loading={uploadingTone} onClick={() => toneInputRef.current?.click()}>
          {t('alarmUploadTone')}
        </Button>
        <input
          ref={toneInputRef}
          type="file"
          accept="audio/*,.mp3,.wav,.ogg,.m4a,.aac,.webm"
          hidden
          onChange={(e) => { void handleUploadTone(e.target.files?.[0]) }}
        />
      </div>

      {testResult && <p className="alert alert--info" style={{ margin: '10px 0 0' }}>{testResult}</p>}
      {lastResult?.error && (
        <p className="alert alert--danger" style={{ margin: '10px 0 0' }}>
          {lastResult.error === 'permission_denied' ? t('testNotificationPermission') : t('reminderScheduleFailed', { error: lastResult.error })}
        </p>
      )}

      {/* Modern Alarm Clock Cards Grid */}
      <div className="alarm-cards-grid">
        {sortedReminders.map((reminder) => {
          const busy = pendingId === reminder.id
          const { clock, period } = format12h(reminder.time, en)
          const nextAt = reminder.enabled ? nextTriggerDate(reminder, nowTick) : null
          const displayLabel = reminder.label || defaultLabel(reminder.id, t, t('reminders'))

          return (
            <article key={reminder.id} className={`alarm-clock-card ${reminder.enabled ? 'alarm-clock-card--on' : ''}`}>
              <div className="alarm-clock-card__top">
                <div className="alarm-clock-card__time-wrap">
                  <span className="alarm-clock-card__digits">{clock}</span>
                  <span className="alarm-clock-card__period">{period}</span>
                  <input
                    type="time"
                    className="alarm-clock-card__time-input"
                    value={reminder.time}
                    aria-label={`${displayLabel} — ${en ? 'time' : 'الوقت'}`}
                    onChange={(event) => { void changeTime(reminder.id, event.target.value) }}
                  />
                </div>
                <Toggle
                  label=""
                  checked={reminder.enabled}
                  disabled={busy}
                  onChange={(checked) => { void toggle(reminder.id, checked) }}
                />
              </div>

              <div className="alarm-clock-card__meta">
                <p className="alarm-clock-card__title">{displayLabel}</p>
                <div className="alarm-clock-card__badges">
                  <span className="alarm-chip">
                    {reminder.date ? reminder.date : (en ? 'Daily' : 'يومياً')}
                  </span>
                  {nextAt && (
                    <span className="alarm-chip alarm-chip--active">
                      <CheckIcon size={11} />
                      <span>{formatCountdown(nextAt, nowTick, en)}</span>
                    </span>
                  )}
                </div>
              </div>

              <div className="alarm-clock-card__foot">
                <select
                  className="alarm-tone-select"
                  value={reminder.tone ?? 'alarm'}
                  aria-label={t('alarmSound')}
                  onChange={(event) => { void changeTone(reminder.id, event.target.value as ReminderTone) }}
                >
                  {REMINDER_TONES.map((tone) => (
                    <option key={tone.id} value={tone.id}>{t(tone.labelKey)}</option>
                  ))}
                  {customTones.map((ct) => (
                    <option key={ct.id} value={`custom:${ct.id}`}>{ct.name}</option>
                  ))}
                </select>
                <div className="row" style={{ gap: 4 }}>
                  <button
                    type="button"
                    className="ai-hdr-btn"
                    title={t('alarmPreview')}
                    aria-label={t('alarmPreview')}
                    onClick={() => { void audition(reminder.tone ?? 'alarm') }}
                  >
                    <PlayIcon size={14} />
                  </button>
                  <button
                    type="button"
                    className="ai-hdr-btn"
                    title={t('alarmEdit')}
                    aria-label={t('alarmEdit')}
                    onClick={() => openEdit(reminder)}
                  >
                    <EditIcon size={14} />
                  </button>
                  <button
                    type="button"
                    className="ai-hdr-btn"
                    title={t('delete')}
                    aria-label={`${t('delete')} ${displayLabel}`}
                    onClick={() => setDeletingId(reminder.id)}
                  >
                    <TrashIcon size={14} />
                  </button>
                </div>
              </div>
            </article>
          )
        })}
      </div>

      {/* Custom Uploaded Ringtones */}
      {customTones.length > 0 && (
        <section className="reminder-group" style={{ marginTop: 14 }}>
          <h3 className="reminder-group__title">{t('alarmCustomTonesTitle')} ({customTones.length})</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {customTones.map((tone) => (
              <div key={tone.id} className="pro-deadline-item">
                <div>
                  <div style={{ fontWeight: 700, fontSize: 'var(--t-sm)' }}>{tone.name}</div>
                  <div className="t-xs t-muted">{Math.max(1, Math.round(tone.size / 1024))} KB</div>
                </div>
                <div className="row" style={{ gap: 6 }}>
                  <Button size="sm" variant="secondary" onClick={() => { void audition(`custom:${tone.id}` as ReminderTone) }}>
                    {t('alarmPreview')}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={stopActiveAlarmAudio}>
                    {en ? 'Stop' : 'إيقاف'}
                  </Button>
                  <Button size="sm" variant="danger" onClick={() => { void handleRemoveCustomTone(tone.id) }}>
                    {t('delete')}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <p className="t-xs t-muted" style={{ marginTop: 12 }}>
        {hasRealBridge
          ? (en
              ? 'Alarms use Android AlarmClock + looping Alarm Audio Channel so they wake the screen and ring loudly even when the app is closed.'
              : 'المنبهات تعمل بمحرك أندرويد AlarmClock وقناة صوت المنبه المتواصلة بحيث تصحّي الشاشة وترن بصوت واضح حتى لو التطبيق مغلق.')
          : (en
              ? 'In the browser, alarms ring loudly with a full-screen alert while the app tab is open. Install the Android APK for lockscreen & background ringing.'
              : 'على المتصفح يرن المنبه بشاشة كاملة وصوت متواصل طالما التبويب مفتوح. استخدم نسخة أندرويد APK للرنين في الخلفية وشاشة القفل.')}
      </p>

      {/* Create / Edit Alarm Modal */}
      <Modal
        open={dialogOpen}
        onClose={closeAlarmForm}
        title={editingId ? t('alarmEdit') : t('alarmNew')}
        footer={<>
          <Button variant="ghost" disabled={savingAlarm} onClick={closeAlarmForm}>{t('adminCancel')}</Button>
          <Button variant="primary" type="submit" form="alarm-form" loading={savingAlarm}>{t('save')}</Button>
        </>}
      >
        <form id="alarm-form" className="form-grid" onSubmit={(event) => { event.preventDefault(); void submitAlarm() }}>
          <Field label={t('alarmTitle')} required error={formError ?? undefined} className="form-grid__full">
            <TextInput
              value={form.label}
              maxLength={40}
              placeholder={t('alarmTitlePlaceholder')}
              onChange={(event) => setForm({ ...form, label: event.target.value })}
            />
          </Field>
          <Field label={t('alarmTime')} required>
            <TextInput type="time" value={form.time} onChange={(event) => setForm({ ...form, time: event.target.value })} />
          </Field>
          <Field label={t('alarmDate')} hint={t('alarmDateHint')}>
            <TextInput type="date" value={form.date} onChange={(event) => setForm({ ...form, date: event.target.value })} />
          </Field>
          <Field label={t('alarmSound')} className="form-grid__full" hint={t('alarmToneHint')}>
            <Select
              value={form.tone}
              onChange={(event) => setForm({ ...form, tone: event.target.value as ReminderTone })}
            >
              {REMINDER_TONES.map((tone) => (
                <option key={tone.id} value={tone.id}>{t(tone.labelKey)}</option>
              ))}
              {customTones.map((ct) => (
                <option key={ct.id} value={`custom:${ct.id}`}>{ct.name}</option>
              ))}
            </Select>
          </Field>
          <div className="form-grid__full row">
            <Button variant="secondary" loading={testing} onClick={() => { void audition(form.tone) }}>
              {t('alarmPreview')}
            </Button>
            {testResult && <span className="t-xs t-muted">{testResult}</span>}
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={deletingId !== null}
        title={t('delete')}
        message={t('alarmDeleteConfirm', {
          name: reminders.find((alarm) => alarm.id === deletingId)?.label ?? '',
        })}
        confirmLabel={t('delete')}
        cancelLabel={t('adminCancel')}
        destructive
        onConfirm={() => { void confirmDelete() }}
        onCancel={() => setDeletingId(null)}
      />
    </Card>
  )
}
