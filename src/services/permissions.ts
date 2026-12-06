import { LocalNotifications } from '@capacitor/local-notifications'
import { PushNotifications } from '@capacitor/push-notifications'
import { checkMobileDevicePermissions, requestMobileDevicePermissions } from './deviceBridge'
import { isNative } from './reminders'

/**
 * Unified App Permissions Manager (Android Capacitor + Web Browser).
 *
 * Inspects and requests:
 *  - Notifications (Local + Push)
 *  - Exact Alarms (Android 12+ SCHEDULE_EXACT_ALARM / USE_EXACT_ALARM)
 *  - Microphone (Voice AI input)
 *  - Contacts (`READ_CONTACTS` — Android APK for AI contact dialing)
 *  - Phone Calls (`CALL_PHONE` — Android APK for direct AI calling)
 */

export type PermissionStateValue = 'granted' | 'denied' | 'prompt' | 'unsupported'

export interface PermissionsSnapshot {
  platform: 'android' | 'web'
  notifications: PermissionStateValue
  exactAlarms: PermissionStateValue
  microphone: PermissionStateValue
  contacts: PermissionStateValue
  phone: PermissionStateValue
}

const BANNER_DISMISSED_KEY = 'alhelm.v1.permBannerDismissed'

export function isPermissionBannerDismissed(): boolean {
  try {
    return window.localStorage.getItem(BANNER_DISMISSED_KEY) === '1'
  } catch {
    return false
  }
}

export function dismissPermissionBanner(): void {
  try {
    window.localStorage.setItem(BANNER_DISMISSED_KEY, '1')
  } catch { /* ignore */ }
}

function mapDisplayState(value?: string): PermissionStateValue {
  if (value === 'granted') return 'granted'
  if (value === 'denied') return 'denied'
  if (value === 'prompt' || value === 'prompt-with-rationale') return 'prompt'
  return 'prompt'
}

export async function getPermissionsSnapshot(): Promise<PermissionsSnapshot> {
  const native = isNative()
  let notifications: PermissionStateValue = 'unsupported'
  let exactAlarms: PermissionStateValue = native ? 'prompt' : 'unsupported'
  let microphone: PermissionStateValue = 'prompt'

  if (native) {
    try {
      const check = await LocalNotifications.checkPermissions()
      notifications = mapDisplayState(check.display)
    } catch {
      notifications = 'prompt'
    }
    try {
      const exact = await LocalNotifications.checkExactNotificationSetting()
      exactAlarms = exact.exact_alarm === 'granted' ? 'granted' : 'denied'
    } catch {
      exactAlarms = 'prompt'
    }
  } else if (typeof window !== 'undefined' && 'Notification' in window) {
    notifications = Notification.permission === 'granted'
      ? 'granted'
      : Notification.permission === 'denied'
        ? 'denied'
        : 'prompt'
  }

  if (typeof navigator !== 'undefined' && navigator.permissions && typeof navigator.permissions.query === 'function') {
    try {
      const status = await navigator.permissions.query({ name: 'microphone' as PermissionName })
      microphone = status.state === 'granted' ? 'granted' : status.state === 'denied' ? 'denied' : 'prompt'
    } catch {
      microphone = typeof navigator.mediaDevices?.getUserMedia === 'function' ? 'prompt' : 'unsupported'
    }
  } else if (typeof navigator === 'undefined' || typeof navigator.mediaDevices?.getUserMedia !== 'function') {
    microphone = 'unsupported'
  }

  const mobilePerms = await checkMobileDevicePermissions()

  return {
    platform: native ? 'android' : 'web',
    notifications,
    exactAlarms,
    microphone,
    contacts: mobilePerms.contacts,
    phone: mobilePerms.phone,
  }
}

export async function requestContactsAndPhonePermissions(
  permission: 'contacts' | 'phone' | 'all' = 'all',
): Promise<{ contacts: PermissionStateValue; phone: PermissionStateValue }> {
  return requestMobileDevicePermissions(permission)
}

export async function requestNotificationPermissionAll(): Promise<PermissionStateValue> {
  if (isNative()) {
    try {
      const localRes = await LocalNotifications.requestPermissions()
      await PushNotifications.requestPermissions().catch(() => undefined)
      return mapDisplayState(localRes.display)
    } catch {
      return 'denied'
    }
  }
  if (typeof window !== 'undefined' && 'Notification' in window) {
    try {
      const res = await Notification.requestPermission()
      return res === 'granted' ? 'granted' : res === 'denied' ? 'denied' : 'prompt'
    } catch {
      return 'denied'
    }
  }
  return 'unsupported'
}

export async function openExactAlarmPermissionSettings(): Promise<boolean> {
  if (!isNative()) return false
  try {
    await LocalNotifications.changeExactNotificationSetting()
    return true
  } catch {
    return false
  }
}

export async function requestMicrophonePermission(): Promise<PermissionStateValue> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    return 'unsupported'
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    stream.getTracks().forEach((track) => track.stop())
    return 'granted'
  } catch {
    return 'denied'
  }
}

export async function requestAllCorePermissions(): Promise<PermissionsSnapshot> {
  await requestNotificationPermissionAll()
  if (isNative()) {
    const snap = await getPermissionsSnapshot()
    if (snap.exactAlarms !== 'granted') {
      await openExactAlarmPermissionSettings().catch(() => false)
    }
  }
  return getPermissionsSnapshot()
}
