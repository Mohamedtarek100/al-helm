import { Capacitor, registerPlugin } from '@capacitor/core'
import type { PermissionStateValue } from './permissions'

/**
 * Native Mobile Device Bridge (`DeviceBridgePlugin.java` on Android Capacitor + graceful Web fallbacks).
 *
 * Gives 4uLife & its AI Agent real, honest, permission-respecting access to device actions:
 *  - Search Android Contacts (`READ_CONTACTS`)
 *  - Place / Dial Phone Calls (`ACTION_DIAL` / `CALL_PHONE`)
 *  - Send SMS & WhatsApp messages
 *  - Open Email / Gmail inbox & compose emails (`mailto:` / `CATEGORY_APP_EMAIL`)
 *  - Set real native Android Clock Alarms (`AlarmClock.ACTION_SET_ALARM`)
 *  - Open mobile apps (Gmail, WhatsApp, Maps, YouTube, Chrome, Camera, Storage Cleaner, Settings)
 *  - Inspect real Device Storage, App Cache & Battery telemetry (`StatFs`, `BatteryManager`)
 *  - Clean 4uLife's own app cache safely + jump straight to Android System Storage Manager
 *  - Open/Share generated PDFs natively via Android `FileProvider`
 */

export interface ContactMatch {
  name: string
  number: string
}

export interface DeviceStatusSnapshot {
  ok: boolean
  platform: 'android' | 'web'
  deviceModel: string
  androidVersion?: string
  totalBytes: number
  freeBytes: number
  usedPercent: number
  appCacheBytes: number
  batteryPercent: number
  isCharging: boolean
  online: boolean
}

export interface InstalledAppInfo {
  name: string
  packageName: string
}

export interface MobileNotificationEntry {
  key: string
  app: string
  packageName: string
  sender: string
  text: string
  timestamp: number
  canReply: boolean
}

interface DeviceBridgeNative {
  checkMobilePermissions(): Promise<{ contacts: string; phone: string }>
  requestMobilePermissions(opts: { permission: 'contacts' | 'phone' | 'all' }): Promise<{ contacts: string; phone: string }>
  searchContacts(opts: { query: string }): Promise<{ ok: boolean; permissionRequired?: string; contacts: ContactMatch[] }>
  dialPhone(opts: { phone: string; direct?: boolean }): Promise<{ ok: boolean; mode: string; phone: string }>
  sendSms(opts: { phone: string; body?: string }): Promise<{ ok: boolean }>
  sendWhatsapp(opts: { phone?: string; text?: string }): Promise<{ ok: boolean }>
  openEmailApp(): Promise<{ ok: boolean }>
  composeEmail(opts: { to?: string; subject?: string; body?: string }): Promise<{ ok: boolean }>
  setNativeAlarm(opts: { hour: number; minute: number; message?: string }): Promise<{ ok: boolean }>
  setNativeTimer(opts: { seconds: number; message?: string }): Promise<{ ok: boolean; seconds: number }>
  toggleFlashlight(opts: { enabled?: boolean }): Promise<{ ok: boolean; enabled: boolean }>
  setVolume(opts: { stream?: string; levelPercent: number }): Promise<{ ok: boolean; stream: string; levelPercent: number }>
  vibrateDevice(opts: { durationMs?: number }): Promise<{ ok: boolean; durationMs: number }>
  addCalendarEvent(opts: { title: string; description?: string; location?: string; startTimeMs?: number; endTimeMs?: number }): Promise<{ ok: boolean; title: string }>
  listInstalledApps(opts: { query?: string }): Promise<{ ok: boolean; apps: InstalledAppInfo[] }>
  launchApp(opts: { query: string }): Promise<{ ok: boolean; name?: string; packageName?: string; error?: string }>
  openUrl(opts: { url: string }): Promise<{ ok: boolean; url: string }>
  shareText(opts: { title?: string; text: string }): Promise<{ ok: boolean }>
  copyToClipboard(opts: { text: string }): Promise<{ ok: boolean }>
  openMobileApp(opts: { app: string; query?: string }): Promise<{ ok: boolean; app: string }>
  openDeviceSettings(opts: { section: string }): Promise<{ ok: boolean; section: string }>
  getDeviceStatus(): Promise<Omit<DeviceStatusSnapshot, 'online'>>
  clearAppCache(): Promise<{ ok: boolean; freedBytes: number; remainingCacheBytes: number }>
  openPdfBase64(opts: { filename: string; base64: string; share?: boolean }): Promise<{ ok: boolean; path?: string }>
  checkNotificationAccess(): Promise<{ ok: boolean; granted: boolean }>
  openNotificationAccessSettings(): Promise<{ ok: boolean }>
  getRecentNotifications(opts: { app?: string; limit?: number }): Promise<{ ok: boolean; granted: boolean; notifications: MobileNotificationEntry[] }>
  replyToNotification(opts: { key: string; message: string }): Promise<{ ok: boolean; key?: string; permissionRequired?: string; error?: string }>
  controlMediaPlayback(opts: { action: string }): Promise<{ ok: boolean; action: string }>
}

const NativeBridge = registerPlugin<DeviceBridgeNative>('DeviceBridge')

export function isAndroidNative(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android'
  } catch {
    return false
  }
}

function mapPerm(raw?: string): PermissionStateValue {
  if (raw === 'granted') return 'granted'
  if (raw === 'denied') return 'denied'
  if (raw === 'prompt') return 'prompt'
  return 'unsupported'
}

export async function checkMobileDevicePermissions(): Promise<{ contacts: PermissionStateValue; phone: PermissionStateValue }> {
  if (!isAndroidNative()) {
    return { contacts: 'unsupported', phone: 'unsupported' }
  }
  try {
    const res = await NativeBridge.checkMobilePermissions()
    return { contacts: mapPerm(res.contacts), phone: mapPerm(res.phone) }
  } catch {
    return { contacts: 'prompt', phone: 'prompt' }
  }
}

export async function requestMobileDevicePermissions(
  permission: 'contacts' | 'phone' | 'all' = 'all',
): Promise<{ contacts: PermissionStateValue; phone: PermissionStateValue }> {
  if (!isAndroidNative()) {
    return { contacts: 'unsupported', phone: 'unsupported' }
  }
  try {
    const res = await NativeBridge.requestMobilePermissions({ permission })
    return { contacts: mapPerm(res.contacts), phone: mapPerm(res.phone) }
  } catch {
    return { contacts: 'denied', phone: 'denied' }
  }
}

export async function searchDeviceContacts(query: string): Promise<{
  ok: boolean
  permissionRequired?: boolean
  contacts: ContactMatch[]
  note?: string
}> {
  if (isAndroidNative()) {
    try {
      const res = await NativeBridge.searchContacts({ query })
      return {
        ok: Boolean(res.ok),
        permissionRequired: Boolean(res.permissionRequired),
        contacts: Array.isArray(res.contacts) ? res.contacts : [],
      }
    } catch (error) {
      return {
        ok: false,
        contacts: [],
        note: error instanceof Error ? error.message : 'Contacts lookup failed',
      }
    }
  }
  return {
    ok: false,
    contacts: [],
    note: 'Contact search requires the Android APK app with Contacts permission. On web, pass the phone number directly.',
  }
}

function openWebHref(href: string, newTab = true): boolean {
  if (typeof window === 'undefined') return false
  try {
    if (newTab) {
      window.open(href, '_blank', 'noopener,noreferrer')
    } else {
      window.location.href = href
    }
    return true
  } catch {
    return false
  }
}

export async function dialPhoneNumber(phone: string, direct = false): Promise<{ ok: boolean; mode: string; phone: string }> {
  const cleaned = phone.trim().replace(/[^0-9+*#]/g, '')
  if (!cleaned) throw new Error('Phone number is required.')
  if (isAndroidNative()) {
    return NativeBridge.dialPhone({ phone: cleaned, direct })
  }
  openWebHref(`tel:${encodeURIComponent(cleaned)}`, false)
  return { ok: true, mode: 'web_tel', phone: cleaned }
}

export async function sendDeviceSms(phone: string, body = ''): Promise<{ ok: boolean }> {
  const cleaned = phone.trim().replace(/[^0-9+*#]/g, '')
  if (!cleaned) throw new Error('Phone number is required for SMS.')
  if (isAndroidNative()) {
    return NativeBridge.sendSms({ phone: cleaned, body })
  }
  const q = body ? `?body=${encodeURIComponent(body)}` : ''
  openWebHref(`sms:${encodeURIComponent(cleaned)}${q}`, false)
  return { ok: true }
}

export async function sendWhatsappMessage(phone = '', text = ''): Promise<{ ok: boolean }> {
  const digits = phone.replace(/[^0-9]/g, '')
  if (isAndroidNative()) {
    return NativeBridge.sendWhatsapp({ phone: digits, text })
  }
  const url = digits
    ? `https://wa.me/${digits}${text ? `?text=${encodeURIComponent(text)}` : ''}`
    : `https://wa.me/${text ? `?text=${encodeURIComponent(text)}` : ''}`
  openWebHref(url, true)
  return { ok: true }
}

export async function openEmailInbox(): Promise<{ ok: boolean; platform: 'android' | 'web' }> {
  if (isAndroidNative()) {
    await NativeBridge.openEmailApp()
    return { ok: true, platform: 'android' }
  }
  openWebHref('https://mail.google.com', true)
  return { ok: true, platform: 'web' }
}

export async function composeDeviceEmail(opts: { to?: string; subject?: string; body?: string }): Promise<{ ok: boolean }> {
  const to = (opts.to ?? '').trim()
  const subject = (opts.subject ?? '').trim()
  const body = (opts.body ?? '').trim()
  if (isAndroidNative()) {
    return NativeBridge.composeEmail({ to, subject, body })
  }
  const params = new URLSearchParams()
  if (subject) params.set('subject', subject)
  if (body) params.set('body', body)
  const qs = params.toString()
  openWebHref(`mailto:${encodeURIComponent(to)}${qs ? `?${qs}` : ''}`, false)
  return { ok: true }
}

export async function setNativeSystemAlarm(hour: number, minute: number, message = '4uLife Alarm'): Promise<{ ok: boolean; native: boolean }> {
  const h = Math.min(23, Math.max(0, Math.floor(hour)))
  const m = Math.min(59, Math.max(0, Math.floor(minute)))
  if (isAndroidNative()) {
    await NativeBridge.setNativeAlarm({ hour: h, minute: m, message })
    return { ok: true, native: true }
  }
  return { ok: false, native: false }
}

export async function openMobileApp(app: string, query = ''): Promise<{ ok: boolean; app: string }> {
  const norm = app.trim().toLowerCase()
  if (isAndroidNative()) {
    return NativeBridge.openMobileApp({ app: norm, query })
  }
  const webMap: Record<string, string> = {
    gmail: 'https://mail.google.com',
    outlook: 'https://outlook.live.com/mail/',
    email: 'https://mail.google.com',
    mail: 'https://mail.google.com',
    whatsapp: 'https://web.whatsapp.com',
    facebook: 'https://www.facebook.com',
    fb: 'https://www.facebook.com',
    messenger: 'https://www.messenger.com',
    maps: query ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}` : 'https://maps.google.com',
    youtube: query ? `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}` : 'https://www.youtube.com',
    chrome: query ? `https://www.google.com/search?q=${encodeURIComponent(query)}` : 'https://www.google.com',
    browser: query ? `https://www.google.com/search?q=${encodeURIComponent(query)}` : 'https://www.google.com',
  }
  const target = webMap[norm] ?? `https://www.google.com/search?q=${encodeURIComponent(query || norm)}`
  openWebHref(target, true)
  return { ok: true, app: norm }
}

export async function openDeviceSettingsScreen(
  section: 'storage' | 'notifications' | 'notification_access' | 'app' | 'wifi' | 'bluetooth' | 'display' | 'battery' | 'general' = 'general',
): Promise<{ ok: boolean; native: boolean }> {
  if (isAndroidNative()) {
    await NativeBridge.openDeviceSettings({ section })
    return { ok: true, native: true }
  }
  return { ok: false, native: false }
}

export async function checkNotificationBridgeAccess(): Promise<{ granted: boolean; native: boolean }> {
  if (!isAndroidNative()) return { granted: false, native: false }
  try {
    const res = await NativeBridge.checkNotificationAccess()
    return { granted: Boolean(res.granted), native: true }
  } catch {
    return { granted: false, native: true }
  }
}

export async function openNotificationBridgeSettings(): Promise<{ ok: boolean; native: boolean }> {
  if (!isAndroidNative()) return { ok: false, native: false }
  try {
    await NativeBridge.openNotificationAccessSettings()
    return { ok: true, native: true }
  } catch {
    return { ok: false, native: true }
  }
}

export async function getRecentAppNotifications(
  app = '',
  limit = 15,
): Promise<{ ok: boolean; granted: boolean; native: boolean; notifications: MobileNotificationEntry[] }> {
  if (!isAndroidNative()) {
    return { ok: false, granted: false, native: false, notifications: [] }
  }
  try {
    const res = await NativeBridge.getRecentNotifications({ app, limit })
    return {
      ok: Boolean(res.ok),
      granted: Boolean(res.granted),
      native: true,
      notifications: Array.isArray(res.notifications) ? res.notifications : [],
    }
  } catch {
    return { ok: false, granted: false, native: true, notifications: [] }
  }
}

export async function replyToAppNotification(
  key: string,
  message: string,
): Promise<{ ok: boolean; native: boolean; permissionRequired?: string; error?: string }> {
  if (!isAndroidNative()) {
    return { ok: false, native: false, error: 'Direct Notification Reply requires the Android APK app.' }
  }
  try {
    const res = await NativeBridge.replyToNotification({ key, message })
    return {
      ok: Boolean(res.ok),
      native: true,
      permissionRequired: res.permissionRequired,
      error: res.error,
    }
  } catch (err) {
    return { ok: false, native: true, error: err instanceof Error ? err.message : 'Reply failed' }
  }
}

export async function controlDeviceMediaPlayback(
  action: 'play_pause' | 'play' | 'pause' | 'next' | 'previous',
): Promise<{ ok: boolean; native: boolean }> {
  if (!isAndroidNative()) return { ok: false, native: false }
  try {
    await NativeBridge.controlMediaPlayback({ action })
    return { ok: true, native: true }
  } catch {
    return { ok: false, native: true }
  }
}

export async function toggleDeviceFlashlight(enabled?: boolean): Promise<{ ok: boolean; enabled?: boolean; native: boolean }> {
  if (isAndroidNative()) {
    const res = await NativeBridge.toggleFlashlight(enabled === undefined ? {} : { enabled })
    return { ok: Boolean(res.ok), enabled: res.enabled, native: true }
  }
  return { ok: false, native: false }
}

export async function setDeviceVolume(
  stream: 'media' | 'ring' | 'alarm' | 'notification' | 'call',
  levelPercent: number,
): Promise<{ ok: boolean; levelPercent: number; native: boolean }> {
  const clamped = Math.max(0, Math.min(100, Math.round(levelPercent)))
  if (isAndroidNative()) {
    const res = await NativeBridge.setVolume({ stream, levelPercent: clamped })
    return { ok: Boolean(res.ok), levelPercent: res.levelPercent, native: true }
  }
  return { ok: false, levelPercent: clamped, native: false }
}

export async function vibrateDevice(durationMs = 250): Promise<{ ok: boolean; native: boolean }> {
  if (isAndroidNative()) {
    await NativeBridge.vibrateDevice({ durationMs })
    return { ok: true, native: true }
  }
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    navigator.vibrate(durationMs)
    return { ok: true, native: false }
  }
  return { ok: false, native: false }
}

export async function setNativeCountdownTimer(seconds: number, message = '4uLife Timer'): Promise<{ ok: boolean; native: boolean }> {
  const sec = Math.max(1, Math.round(seconds))
  if (isAndroidNative()) {
    await NativeBridge.setNativeTimer({ seconds: sec, message })
    return { ok: true, native: true }
  }
  return { ok: false, native: false }
}

export async function addDeviceCalendarEvent(opts: {
  title: string
  description?: string
  location?: string
  startTimeMs?: number
  endTimeMs?: number
}): Promise<{ ok: boolean; native: boolean }> {
  if (isAndroidNative()) {
    await NativeBridge.addCalendarEvent(opts)
    return { ok: true, native: true }
  }
  const start = opts.startTimeMs ? new Date(opts.startTimeMs) : new Date(Date.now() + 3600_000)
  const end = opts.endTimeMs ? new Date(opts.endTimeMs) : new Date(start.getTime() + 3600_000)
  const fmt = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
  const url = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(opts.title)}&dates=${fmt(start)}/${fmt(end)}&details=${encodeURIComponent(opts.description ?? '')}&location=${encodeURIComponent(opts.location ?? '')}`
  openWebHref(url, true)
  return { ok: true, native: false }
}

export async function listDeviceInstalledApps(query = ''): Promise<{ ok: boolean; apps: InstalledAppInfo[]; native: boolean }> {
  if (isAndroidNative()) {
    const res = await NativeBridge.listInstalledApps({ query })
    return { ok: Boolean(res.ok), apps: Array.isArray(res.apps) ? res.apps : [], native: true }
  }
  return { ok: false, apps: [], native: false }
}

export async function launchDeviceApp(query: string): Promise<{ ok: boolean; name?: string; packageName?: string; native: boolean }> {
  if (isAndroidNative()) {
    const res = await NativeBridge.launchApp({ query })
    return { ok: Boolean(res.ok), name: res.name, packageName: res.packageName, native: true }
  }
  await openMobileApp(query)
  return { ok: true, name: query, native: false }
}

export async function openExternalUrl(url: string): Promise<{ ok: boolean }> {
  if (isAndroidNative()) {
    await NativeBridge.openUrl({ url })
    return { ok: true }
  }
  openWebHref(url, true)
  return { ok: true }
}

export async function shareDeviceText(title: string, text: string): Promise<{ ok: boolean }> {
  if (isAndroidNative()) {
    await NativeBridge.shareText({ title, text })
    return { ok: true }
  }
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, text })
      return { ok: true }
    } catch { /* fallback to clipboard */ }
  }
  await copyDeviceClipboard(text)
  return { ok: true }
}

export async function copyDeviceClipboard(text: string): Promise<{ ok: boolean }> {
  if (isAndroidNative()) {
    await NativeBridge.copyToClipboard({ text })
    return { ok: true }
  }
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText(text)
      return { ok: true }
    }
  } catch { /* ignore */ }
  return { ok: false }
}

export async function getDeviceStatusSnapshot(): Promise<DeviceStatusSnapshot> {
  const online = typeof navigator === 'undefined' ? true : navigator.onLine
  if (isAndroidNative()) {
    try {
      const native = await NativeBridge.getDeviceStatus()
      return { ...native, platform: 'android', online }
    } catch { /* fall through */ }
  }

  let totalBytes = 0
  let freeBytes = 0
  let usedPercent = 0
  let appCacheBytes = 0
  let batteryPercent = -1
  let isCharging = false

  if (typeof navigator !== 'undefined') {
    try {
      const est = await navigator.storage?.estimate?.()
      if (est && typeof est.quota === 'number' && typeof est.usage === 'number') {
        totalBytes = est.quota
        appCacheBytes = est.usage
        freeBytes = Math.max(0, est.quota - est.usage)
        usedPercent = est.quota > 0 ? Math.round((est.usage / est.quota) * 100) : 0
      }
    } catch { /* ignore */ }
    try {
      const navWithBat = navigator as Navigator & {
        getBattery?: () => Promise<{ level: number; charging: boolean }>
      }
      if (typeof navWithBat.getBattery === 'function') {
        const bat = await navWithBat.getBattery()
        batteryPercent = Math.round((bat.level ?? 0) * 100)
        isCharging = Boolean(bat.charging)
      }
    } catch { /* ignore */ }
  }

  return {
    ok: true,
    platform: 'web',
    deviceModel: typeof navigator !== 'undefined' ? (navigator.platform || 'Web Browser') : 'Web',
    totalBytes,
    freeBytes,
    usedPercent,
    appCacheBytes,
    batteryPercent,
    isCharging,
    online,
  }
}

export async function clearAppCacheStorage(): Promise<{ ok: boolean; freedBytes: number; platform: 'android' | 'web' }> {
  if (isAndroidNative()) {
    const res = await NativeBridge.clearAppCache()
    return { ok: Boolean(res.ok), freedBytes: res.freedBytes ?? 0, platform: 'android' }
  }
  let freed = 0
  if (typeof window !== 'undefined' && 'caches' in window) {
    try {
      const names = await window.caches.keys()
      for (const name of names) {
        await window.caches.delete(name)
        freed += 64 * 1024
      }
    } catch { /* ignore */ }
  }
  return { ok: true, freedBytes: freed, platform: 'web' }
}

export async function openPdfOnAndroidNative(blob: Blob, filename: string, share = false): Promise<boolean> {
  if (!isAndroidNative()) return false
  try {
    const base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => {
        const res = String(reader.result ?? '')
        const idx = res.indexOf(',')
        resolve(idx >= 0 ? res.slice(idx + 1) : res)
      }
      reader.onerror = () => reject(new Error('Failed to encode PDF'))
      reader.readAsDataURL(blob)
    })
    await NativeBridge.openPdfBase64({ filename, base64, share })
    return true
  } catch {
    return false
  }
}

export function formatBytesReadable(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let v = bytes
  let u = 0
  while (v >= 1024 && u < units.length - 1) {
    v /= 1024
    u += 1
  }
  return `${v >= 10 || u === 0 ? Math.round(v) : v.toFixed(1)} ${units[u]}`
}
