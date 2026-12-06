import { isNative } from './reminders'
import { triggerAlarmRinging } from '../components/AlarmRingingModal'
import { getState, pushNotification, updateAlarm } from './store'

/**
 * Active-tab web alarm runner.
 *
 * On Android, `@capacitor/local-notifications` delivers alarms even when the
 * app is closed. In a web browser, OS-level background scheduling does not
 * exist — previously, web alarms were completely disabled and silent even while
 * the user had the app open.
 *
 * This runner checks enabled alarms every 15 seconds while the app is open,
 * deduplicates per (alarm id + local YYYY-MM-DD + HH:mm), plays the selected
 * bundled WAV tone, shows a browser Notification when permission is granted,
 * logs an in-app alarm notification, and disables one-off dated alarms after
 * they fire.
 */

const FIRED_STORAGE_KEY = 'alhelm:web-alarms-fired'

function todayLocalKey(now: Date): string {
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function clockKey(now: Date): string {
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
}

function readFired(): Record<string, string> {
  try {
    const raw = sessionStorage.getItem(FIRED_STORAGE_KEY)
    return raw ? (JSON.parse(raw) as Record<string, string>) : {}
  } catch {
    return {}
  }
}

function writeFired(map: Record<string, string>): void {
  try {
    sessionStorage.setItem(FIRED_STORAGE_KEY, JSON.stringify(map))
  } catch {
    /* sessionStorage unavailable */
  }
}

export function checkWebAlarmsTick(
  now = new Date(),
  onFire?: (title: string) => void,
): number {
  if (isNative()) return 0
  const { settings } = getState()
  const today = todayLocalKey(now)
  const hhmm = clockKey(now)
  const fired = readFired()
  let count = 0

  for (const reminder of settings.reminders) {
    if (!reminder.enabled) continue
    if (reminder.time !== hhmm) continue
    if (reminder.date && reminder.date !== today) continue
    const token = `${today}@${hhmm}`
    if (fired[reminder.id] === token) continue

    fired[reminder.id] = token
    count += 1

    triggerAlarmRinging({
      id: reminder.id,
      label: reminder.label,
      time: reminder.time,
      tone: reminder.tone ?? 'default',
    })

    pushNotification({
      kind: 'alarm',
      title: reminder.label,
      body: reminder.date ? `${reminder.date} · ${reminder.time}` : reminder.time,
    })

    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
      try {
        new Notification(reminder.label, {
          body: `4uLife · ${reminder.time}`,
          icon: './icons/icon-192.png',
          tag: `alarm-${reminder.id}-${token}`,
        })
      } catch {
        /* ignore browsers that require SW for Notification constructor */
      }
    }

    onFire?.(reminder.label)

    // One-off dated alarm: auto-disable after ringing once.
    if (reminder.date) {
      void updateAlarm(reminder.id, { enabled: false }).catch(() => undefined)
    }
  }

  if (count > 0) writeFired(fired)
  return count
}

let audioUnlocked = false
function unlockAudioOnce(): void {
  if (audioUnlocked || typeof window === 'undefined') return
  audioUnlocked = true
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (Ctx) {
      const ctx = new Ctx()
      if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined)
      window.setTimeout(() => { void ctx.close().catch(() => undefined) }, 400)
    }
  } catch { /* ignore */ }
}

export function startWebAlarmRunner(onFire?: (title: string) => void): () => void {
  if (isNative() || typeof window === 'undefined') return () => undefined
  const onGesture = () => {
    unlockAudioOnce()
    window.removeEventListener('pointerdown', onGesture)
    window.removeEventListener('keydown', onGesture)
  }
  window.addEventListener('pointerdown', onGesture, { passive: true })
  window.addEventListener('keydown', onGesture, { passive: true })
  checkWebAlarmsTick(new Date(), onFire)
  const timer = window.setInterval(() => {
    checkWebAlarmsTick(new Date(), onFire)
  }, 15_000)
  return () => {
    window.clearInterval(timer)
    window.removeEventListener('pointerdown', onGesture)
    window.removeEventListener('keydown', onGesture)
  }
}
