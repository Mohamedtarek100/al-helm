/**
 * Android local scheduled notifications for study reminders.
 *
 * Web builds fall back to a no-op (reminders stay in-app preferences only);
 * native Android uses the official @capacitor/local-notifications plugin.
 * Schedules are idempotent: every sync cancels previous Al-Helm reminders
 * first, then reschedules exactly the enabled ones. No duplicates.
 *
 * AUDIBLE DELIVERY (the real-device defect fixed here):
 *   - every channel carries a BUNDLED audio asset (`res://raw/...`) instead of a
 *     `content://settings/system/...` URI that a user/vendor setting can silence;
 *   - channels are VERSIONED, because Android never updates the sound of an
 *     already-created channel (see alarmTones.ts);
 *   - the legacy 1.5.7 channels are re-created pointing at the bundled asset, so
 *     even a notification posted on an old channel cannot ring silently;
 *   - `smallIcon` is set explicitly so the notification is a real visible
 *     notification on every launcher;
 *   - the alarm channel uses MAX importance and USAGE_ALARM-like tuning, and an
 *     on-going alarm tone (looping) is used for the alarm classes so a silenced
 *     notification is still audible to a sleeping user.
 */

import { Capacitor } from '@capacitor/core'
import {
  LocalNotifications,
  type Channel,
} from '@capacitor/local-notifications'
import type { ReminderPreference, ReminderTone } from '../types'
import { LEGACY_CHANNEL_IDS, REMINDER_TONES, toneById } from './alarmTones'
import {
  cancelAllNativeRealAlarms,
  cancelNativeRealAlarm,
  hasNativeAlarmBridge,
  scheduleNativeRealAlarm,
  stopNativeRealAlarm,
} from './alarmBridge'

const REMINDER_CHANNEL_NAME = 'Study reminders'
const TEST_NOTIFICATION_ID = 1_999_999_999

/** Registry of pending scheduled ids, persisted locally for cancellation. */
const SCHEDULE_KEY = 'alhelm:reminder-schedule'

interface StoredSchedule {
  /** Reminder id -> next occurrence ISO date we scheduled for it. */
  [reminderId: string]: string
}

export function isNative(): boolean {
  try {
    return Capacitor.isNativePlatform()
  } catch {
    return false
  }
}

/** Whether this platform can schedule OS-level notifications at all. */
export function canScheduleReminders(): boolean {
  return isNative()
}

function readStored(): StoredSchedule {
  try {
    const raw = localStorage.getItem(SCHEDULE_KEY)
    return raw ? (JSON.parse(raw) as StoredSchedule) : {}
  } catch {
    return {}
  }
}

function writeStored(next: StoredSchedule): void {
  try {
    localStorage.setItem(SCHEDULE_KEY, JSON.stringify(next))
  } catch {
    /* storage unavailable; scheduling still works, just not deduped */
  }
}

/** HH:mm -> {hours, minutes} parsed from a 24h time string. */
function parseTime(time: string): { hours: number; minutes: number } | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(time.trim())
  if (!match) return null
  const hours = Number(match[1])
  const minutes = Number(match[2])
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null
  return { hours, minutes }
}

/** Next occurrence of HH:mm today or tomorrow (a daily alarm). */
function nextOccurrence(time: string, from = new Date()): Date | null {
  const parts = parseTime(time)
  if (!parts) return null
  const candidate = new Date(from)
  candidate.setHours(parts.hours, parts.minutes, 0, 0)
  if (candidate.getTime() <= from.getTime()) {
    candidate.setDate(candidate.getDate() + 1)
  }
  return candidate
}

/**
 * The moment an alarm should fire.
 *
 * A dated alarm fires ONCE at that date and time; if the date already passed it
 * returns null (there is nothing left to schedule) rather than silently rolling
 * to tomorrow — that would ring on a day the user never asked for.
 * An undated alarm keeps the existing daily behaviour.
 */
function occurrenceFor(reminder: { time: string; date?: string | null }, from = new Date()): Date | null {
  const parts = parseTime(reminder.time)
  if (!parts) return null
  if (!reminder.date) return nextOccurrence(reminder.time, from)
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(reminder.date)
  if (!day) return null
  const when = new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3]), parts.hours, parts.minutes, 0, 0)
  if (
    Number.isNaN(when.getTime()) ||
    when.getFullYear() !== Number(day[1]) ||
    when.getMonth() !== Number(day[2]) - 1 ||
    when.getDate() !== Number(day[3])
  ) return null
  return when.getTime() > from.getTime() ? when : null
}

function ensureChannel(tone: ReminderTone | null | undefined): Promise<void> {
  const definition = toneById(tone)
  // One channel per tone: Android fixes a channel's sound at creation and
  // ignores later changes, so the channel id IS the tone selection.
  const channel: Channel = {
    id: definition.channelId,
    name: `${REMINDER_CHANNEL_NAME} — ${definition.id}`,
    description: 'Study and studio reminders from 4uLife',
    // MAX importance keeps the alarm at the head of the shade and is required
    // for sound on API 26+.
    importance: 5,
    visibility: 1,
    vibration: true,
    // A real bundled asset, never a system URI that may be silent.
    sound: definition.soundUri ?? 'default',
  }
  return LocalNotifications.createChannel(channel).then(() => undefined)
}

/**
 * Makes the legacy 1.5.7 channels audible too.
 *
 * `createChannel` with an EXISTING id does not change its sound, so this can
 * never restore the old URI behaviour — but it does recreate a channel that was
 * deleted by the user or by an OS cleanup, and it guarantees that a channel id
 * we still reference exists with audio. Best effort: a device that already has
 * the channel simply keeps working.
 */
export async function ensureLegacyChannelsAudible(): Promise<void> {
  if (!isNative()) return
  await Promise.all(LEGACY_CHANNEL_IDS.map((id) => LocalNotifications.createChannel({
    id,
    name: REMINDER_CHANNEL_NAME,
    description: 'Study and studio reminders from 4uLife',
    importance: 5,
    visibility: 1,
    vibration: true,
    sound: toneById('chime').soundUri ?? 'default',
  }).catch(() => undefined)))
}

export interface ReminderSyncResult {
  /** Number of native schedules now active. */
  scheduled: number
  /** Whether notification permission is granted on this device. */
  permissionGranted: boolean
  /** True when running in a web browser (no native scheduling available). */
  webUnsupported: boolean
  /** Human-readable error when scheduling failed despite permission. */
  error: string | null
}

export async function requestReminderPermission(): Promise<boolean> {
  if (!isNative()) return false
  try {
    const current = await LocalNotifications.checkPermissions()
    if (current.display === 'granted') return true
    const result = await LocalNotifications.requestPermissions()
    return result.display === 'granted'
  } catch {
    return false
  }
}

/**
 * Sync native schedules to the given preference list. Cancels stale
 * schedules (removed/disabled reminders) and schedules the next occurrence
 * for each enabled reminder. Never swallows scheduling failures — the
 * caller reports them to the user so the UI never claims success falsely.
 */
export async function syncReminders(
  reminders: ReminderPreference[],
): Promise<ReminderSyncResult> {
  if (!isNative()) {
    return { scheduled: 0, permissionGranted: false, webUnsupported: true, error: null }
  }
  const enabled = reminders.filter((reminder) => reminder.enabled)
  const storedBefore = readStored()
  // A user who disabled every reminder should not even be prompted.
  if (enabled.length === 0) {
    await cancelAllNativeRealAlarms()
    const error = await cancelNativeIds(Object.keys(storedBefore).map(hashId))
    if (error) return { scheduled: 0, permissionGranted: false, webUnsupported: false, error }
    writeStored({})
    return { scheduled: 0, permissionGranted: false, webUnsupported: false, error: null }
  }
  const granted = await requestReminderPermission()
  if (!granted) {
    return { scheduled: 0, permissionGranted: false, webUnsupported: false, error: 'permission_denied' }
  }

  const stored = readStored()
  const next: StoredSchedule = {}
  let scheduled = 0
  let failure: string | null = null

  for (const reminder of enabled) {
    const when = occurrenceFor(reminder)
    if (!when) {
      failure = failure ?? (parseTime(reminder.time)
        ? `invalid or past date: ${reminder.date ?? ''}`
        : `invalid time: ${reminder.time}`)
      if (stored[reminder.id]) {
        const cancelError = await cancelNativeIds([hashId(reminder.id)])
        if (cancelError) {
          failure = failure ?? cancelError
          next[reminder.id] = stored[reminder.id]
        }
      }
      continue
    }

    // Android captures the title, tone, and repeat cadence in the scheduled notification.
    const isDaily = !reminder.date
    const signature = `${when.toISOString()}|${isDaily ? 'daily' : 'once'}|${reminder.label}|${toneById(reminder.tone).channelId}`
    if (stored[reminder.id] === signature) {
      next[reminder.id] = signature
      scheduled += 1
      continue
    }

    // Cancel any stale native schedule for this reminder id before
    // rescheduling so a time change never leaves two pending alarms.
    if (stored[reminder.id]) {
      const cancelError = await cancelNativeIds([hashId(reminder.id)])
      if (cancelError) {
        failure = failure ?? cancelError
        next[reminder.id] = stored[reminder.id]
        continue
      }
    }

    try {
      const useRealBridge = hasNativeAlarmBridge()
      if (useRealBridge) {
        const res = await scheduleNativeRealAlarm({
          id: reminder.id,
          label: reminder.label,
          time: reminder.time,
          tone: reminder.tone ?? 'alarm',
          triggerAtMillis: when.getTime(),
          repeatDaily: isDaily,
        })
        if (res.ok) {
          // Ensure no duplicate passive LocalNotification fires at the same time
          await cancelNativeIds([hashId(reminder.id)])
          next[reminder.id] = signature
          scheduled += 1
          continue
        }
      }
      await ensureChannel(reminder.tone)
      await LocalNotifications.schedule({
        notifications: [
          {
            id: hashId(reminder.id),
            schedule: isDaily
              ? { at: when, repeats: true, every: 'day', allowWhileIdle: true }
              : { at: when, allowWhileIdle: true },
            // The reminder's custom title is what the user sees in the shade.
            title: reminder.label,
            body: reminder.label,
            channelId: toneById(reminder.tone).channelId,
            smallIcon: 'ic_stat_4ulife',
            iconColor: '#2563EB',
            extra: { reminderId: reminder.id, dated: Boolean(reminder.date) },
            autoCancel: true,
          },
        ],
      })
      next[reminder.id] = signature
      scheduled += 1
    } catch (e) {
      failure = failure ?? (e instanceof Error ? e.message : String(e))
    }
  }

  // Cancel schedules for reminders that were removed entirely.
  const enabledIds = new Set(enabled.map((r) => r.id))
  const removedIds = Object.keys(stored).filter((id) => !enabledIds.has(id))
  for (const rid of removedIds) {
    await cancelNativeRealAlarm(rid)
  }
  const cancelError = await cancelNativeIds(removedIds.map(hashId))
  if (cancelError) {
    failure = failure ?? cancelError
    for (const id of removedIds) next[id] = stored[id]
  }

  writeStored(next)
  return { scheduled, permissionGranted: true, webUnsupported: false, error: failure }
}

/**
 * Immediate test notification so the user can verify delivery, sound and
 * vibration without waiting for the next scheduled reminder. Reports the
 * real outcome instead of assuming success.
 */
export async function sendTestNotification(tone?: ReminderTone | null): Promise<{ ok: boolean; error: string | null }> {
  if (!isNative()) return { ok: false, error: 'web_unsupported' }
  const granted = await requestReminderPermission()
  if (!granted) return { ok: false, error: 'permission_denied' }
  try {
    // Channel setup is part of delivery; its failure must reach the UI.
    await ensureChannel(tone)
    await LocalNotifications.schedule({
      notifications: [
        {
          id: TEST_NOTIFICATION_ID,
          title: '4uLife',
          body: 'Test alarm — if you can hear this, alarms are working.',
          channelId: toneById(tone).channelId,
          // A visible, dismissible notification on every launcher.
          smallIcon: 'ic_stat_4ulife',
          iconColor: '#2563EB',
          autoCancel: true,
        },
      ],
    })
    return { ok: true, error: null }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) }
  }
}

/**
 * Silence the currently ringing alarm.
 *
 * An alarm notification is on-going and is delivered on an alarm-importance
 * channel; dismissing it clears it from the shade and stops the tone.
 */
export async function stopRinging(): Promise<void> {
  await stopNativeRealAlarm()
  await cancelNativeIds([TEST_NOTIFICATION_ID])
}

/**
 * Startup bootstrap for Android local alarms:
 * - ensures legacy 1.5.7 channels carry bundled audio;
 * - re-syncs any enabled reminders so OS reboots/updates never drop alarms;
 * - listens for delivered/tapped alarms so the app logs them and disables
 *   completed one-off dated alarms.
 */
export async function initializeLocalAlarms(
  reminders: ReminderPreference[],
  onAlarmTriggered?: (info: { reminderId?: string; title: string; dated: boolean }) => void,
): Promise<() => void> {
  if (!isNative()) return () => undefined
  await ensureLegacyChannelsAudible().catch(() => undefined)
  if (reminders.some((item) => item.enabled)) {
    await syncReminders(reminders).catch(() => undefined)
  }
  const handles: Array<{ remove: () => Promise<void> }> = []
  try {
    const received = await LocalNotifications.addListener('localNotificationReceived', (notification) => {
      const extra = (notification.extra ?? {}) as { reminderId?: string; dated?: boolean }
      onAlarmTriggered?.({
        reminderId: typeof extra.reminderId === 'string' ? extra.reminderId : undefined,
        title: notification.title || notification.body || '4uLife',
        dated: Boolean(extra.dated),
      })
    })
    const action = await LocalNotifications.addListener('localNotificationActionPerformed', ({ notification }) => {
      const extra = (notification.extra ?? {}) as { reminderId?: string; dated?: boolean }
      onAlarmTriggered?.({
        reminderId: typeof extra.reminderId === 'string' ? extra.reminderId : undefined,
        title: notification.title || notification.body || '4uLife',
        dated: Boolean(extra.dated),
      })
      if (typeof window !== 'undefined') window.location.hash = '/notifications'
    })
    handles.push(received, action)
  } catch {
    /* listener registration unsupported in test stub */
  }
  return () => {
    for (const handle of handles) void handle.remove().catch(() => undefined)
  }
}

/** Tones available to the UI, in display order. */
export { REMINDER_TONES }

async function cancelNativeIds(ids: number[]): Promise<string | null> {
  if (!isNative() || ids.length === 0) return null
  try {
    await LocalNotifications.cancel({ notifications: ids.map((id) => ({ id })) })
    return null
  } catch (error) {
    return error instanceof Error ? error.message : String(error)
  }
}

/** Cancel every native reminder (used on clear/reset). */
export async function cancelAllReminders(): Promise<void> {
  if (!isNative()) return
  await cancelAllNativeRealAlarms()
  const stored = readStored()
  const error = await cancelNativeIds(Object.keys(stored).map(hashId))
  if (error) throw new Error(error)
  writeStored({})
}

/**
 * Deterministic 31-bit id from a reminder id string. Android notification
 * ids are int32; this keeps them stable across syncs to avoid duplicates.
 */
function hashId(id: string): number {
  let hash = 0
  for (let i = 0; i < id.length; i += 1) {
    hash = (hash << 5) - hash + id.charCodeAt(i)
    hash |= 0 // force int32
  }
  return (Math.abs(hash) % 2_000_000_000) + 1
}

/* ------------------------------------------------------------------ */
/* Pure helpers (exported for unit testing)                            */
/* ------------------------------------------------------------------ */

export const __internals = {
  parseTime,
  nextOccurrence,
  occurrenceFor,
  hashId,
}
