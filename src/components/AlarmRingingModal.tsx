import { useEffect, useState } from 'react'
import { Button } from './Button'
import { BellIcon } from './icons'
import { useI18n } from '../i18n/useI18n'
import { useToast } from './toastContext'
import type { ReminderTone } from '../types'
import { playAlarmAudio, stopActiveAlarmAudio } from '../services/customTones'
import { stopNativeRealAlarm } from '../services/alarmBridge'
import { createAlarm, getState } from '../services/store'
import { syncReminders } from '../services/reminders'

export interface RingingAlarmPayload {
  id: string
  label: string
  time: string
  tone?: ReminderTone | null
}

const EVENT_NAME = 'alhelm:alarm-ringing'

export function triggerAlarmRinging(payload: RingingAlarmPayload): void {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent<RingingAlarmPayload>(EVENT_NAME, { detail: payload }))
}

function addMinutesClock(minutes: number): { date: string; time: string } {
  const dt = new Date(Date.now() + minutes * 60_000)
  const date = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`
  const time = `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`
  return { date, time }
}

/**
 * Full-screen interactive Ringing Alarm overlay with looping custom/built-in
 * audio, Snooze (5m / 10m), and Stop/Dismiss controls.
 */
export function AlarmRingingModal() {
  const { language } = useI18n()
  const en = language === 'en'
  const { notify } = useToast()
  const [active, setActive] = useState<RingingAlarmPayload | null>(null)

  useEffect(() => {
    const onRing = (event: Event) => {
      const detail = (event as CustomEvent<RingingAlarmPayload>).detail
      if (!detail) return
      setActive(detail)
      if (getState().settings.soundEnabled) {
        void playAlarmAudio(detail.tone ?? 'alarm', { loop: true })
      }
    }
    window.addEventListener(EVENT_NAME, onRing)
    return () => {
      window.removeEventListener(EVENT_NAME, onRing)
      stopActiveAlarmAudio()
    }
  }, [])

  if (!active) return null

  const dismiss = () => {
    stopActiveAlarmAudio()
    void stopNativeRealAlarm()
    setActive(null)
  }

  const snooze = async (mins: number) => {
    stopActiveAlarmAudio()
    void stopNativeRealAlarm()
    const current = active
    setActive(null)
    try {
      const { date, time } = addMinutesClock(mins)
      const label = `${current.label.slice(0, 30)} (+${mins}m)`
      await createAlarm({ label, time, date, tone: current.tone ?? 'alarm', enabled: true })
      await syncReminders(getState().settings.reminders).catch(() => undefined)
      notify(en ? `Snoozed for ${mins} minutes (${time})` : `تم تأجيل المنبه ${mins} دقائق (${time})`, 'info')
    } catch {
      notify(en ? 'Could not schedule snooze.' : 'تعذر جدولة الغفوة.', 'warning')
    }
  }

  return (
    <div className="alarm-ring-backdrop" role="alertdialog" aria-modal="true" aria-label={active.label}>
      <div className="alarm-ring-card">
        <div className="alarm-ring-pulse" aria-hidden="true">
          <BellIcon size={36} />
        </div>
        <p className="alarm-ring-time">{active.time}</p>
        <h2 className="alarm-ring-title">{active.label}</h2>
        <p className="t-xs t-muted">{en ? '4uLife Alarm is ringing' : 'منبه 4uLife يرن الآن'}</p>
        <div className="row row--wrap" style={{ justifyContent: 'center', gap: 10, marginTop: 18 }}>
          <Button variant="secondary" onClick={() => { void snooze(5) }}>
            {en ? 'Snooze 5m' : 'غفوة 5 د'}
          </Button>
          <Button variant="secondary" onClick={() => { void snooze(10) }}>
            {en ? 'Snooze 10m' : 'غفوة 10 د'}
          </Button>
          <Button variant="danger" onClick={dismiss}>
            {en ? 'Stop Alarm' : 'إيقاف المنبه'}
          </Button>
        </div>
      </div>
    </div>
  )
}
