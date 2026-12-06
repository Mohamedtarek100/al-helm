import * as CapacitorCore from '@capacitor/core'

export interface NativeAlarmScheduleOptions {
  id: string
  label: string
  time: string
  tone: string
  triggerAtMillis: number
  repeatDaily: boolean
}

export interface NativeAlarmPermissions {
  exactAlarmGranted: boolean
  fullScreenIntentGranted: boolean
  sdkInt: number
}

interface AlarmBridgePluginApi {
  scheduleAlarm(options: NativeAlarmScheduleOptions): Promise<{ ok: boolean; id: string; triggerAtMillis: number; exactAlarmGranted: boolean }>
  cancelAlarm(options: { id: string }): Promise<{ ok: boolean }>
  cancelAllAlarms(): Promise<{ ok: boolean }>
  triggerTestAlarm(options: { label?: string; tone?: string; delaySeconds?: number }): Promise<{ ok: boolean; delaySeconds: number }>
  stopRinging(): Promise<{ ok: boolean }>
  checkPermissions(): Promise<NativeAlarmPermissions>
  openExactAlarmSettings(): Promise<{ ok: boolean; error?: string }>
  openFullScreenIntentSettings(): Promise<{ ok: boolean; error?: string }>
}

let cachedPlugin: AlarmBridgePluginApi | null = null

function getAlarmBridge(): AlarmBridgePluginApi | null {
  if (cachedPlugin) return cachedPlugin
  try {
    if (typeof CapacitorCore.registerPlugin === 'function') {
      cachedPlugin = CapacitorCore.registerPlugin<AlarmBridgePluginApi>('AlarmBridge')
      return cachedPlugin
    }
    const globalCap = (globalThis as { Capacitor?: { Plugins?: { AlarmBridge?: AlarmBridgePluginApi } } }).Capacitor
    if (globalCap?.Plugins?.AlarmBridge) {
      cachedPlugin = globalCap.Plugins.AlarmBridge
      return cachedPlugin
    }
  } catch {
    /* non-native or test stub */
  }
  return null
}

export function hasNativeAlarmBridge(): boolean {
  try {
    const cap = CapacitorCore.Capacitor
    if (!cap || typeof cap.isNativePlatform !== 'function' || !cap.isNativePlatform()) return false
    if (typeof cap.isPluginAvailable === 'function' && !cap.isPluginAvailable('AlarmBridge')) return false
    return Boolean(getAlarmBridge())
  } catch {
    return false
  }
}

export async function scheduleNativeRealAlarm(options: NativeAlarmScheduleOptions): Promise<{ ok: boolean; exactAlarmGranted: boolean }> {
  if (!hasNativeAlarmBridge()) return { ok: false, exactAlarmGranted: false }
  const plugin = getAlarmBridge()
  if (!plugin) return { ok: false, exactAlarmGranted: false }
  const res = await plugin.scheduleAlarm(options)
  return { ok: Boolean(res?.ok), exactAlarmGranted: Boolean(res?.exactAlarmGranted) }
}

export async function cancelNativeRealAlarm(id: string): Promise<void> {
  if (!hasNativeAlarmBridge()) return
  await getAlarmBridge()?.cancelAlarm({ id }).catch(() => undefined)
}

export async function cancelAllNativeRealAlarms(): Promise<void> {
  if (!hasNativeAlarmBridge()) return
  await getAlarmBridge()?.cancelAllAlarms().catch(() => undefined)
}

export async function triggerNativeRealTestAlarm(options: { label?: string; tone?: string; delaySeconds?: number } = {}): Promise<{ ok: boolean; native: boolean }> {
  if (!hasNativeAlarmBridge()) return { ok: false, native: false }
  try {
    const res = await getAlarmBridge()?.triggerTestAlarm(options)
    return { ok: Boolean(res?.ok), native: true }
  } catch {
    return { ok: false, native: true }
  }
}

export async function stopNativeRealAlarm(): Promise<void> {
  if (!hasNativeAlarmBridge()) return
  await getAlarmBridge()?.stopRinging().catch(() => undefined)
}

export async function checkNativeAlarmPermissions(): Promise<NativeAlarmPermissions | null> {
  if (!hasNativeAlarmBridge()) return null
  try {
    return (await getAlarmBridge()?.checkPermissions()) ?? null
  } catch {
    return null
  }
}

export async function openNativeExactAlarmSettings(): Promise<boolean> {
  if (!hasNativeAlarmBridge()) return false
  try {
    const res = await getAlarmBridge()?.openExactAlarmSettings()
    return Boolean(res?.ok)
  } catch {
    return false
  }
}

export async function openNativeFullScreenSettings(): Promise<boolean> {
  if (!hasNativeAlarmBridge()) return false
  try {
    const res = await getAlarmBridge()?.openFullScreenIntentSettings()
    return Boolean(res?.ok)
  } catch {
    return false
  }
}
