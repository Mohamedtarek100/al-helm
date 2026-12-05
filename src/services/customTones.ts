import type { CustomAlarmTone, ReminderTone } from '../types'
import { createId, nowIso } from './persistence/repository'
import { registerCustomToneMeta, removeCustomToneMeta } from './store'
import { previewTone } from './alarmTones'

/**
 * Custom User-Uploaded Alarm Ringtones (IndexedDB binary storage).
 *
 * Audio files (MP3, WAV, OGG, M4A, WebM, up to 8 MB) live in IndexedDB so they
 * never bloat `localStorage` or cloud JSONB snapshots, while their metadata
 * (`CustomAlarmTone`) lives in `settings.customTones`.
 */

const DB_NAME = '4ulife-custom-tones'
const STORE_NAME = 'tones'
const MAX_TONE_BYTES = 8 * 1024 * 1024 // 8 MB

const memoryBlobs = new Map<string, Blob>()
let activeStopHandle: (() => void) | null = null

function openToneDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null)
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1)
      req.onupgradeneeded = () => {
        const db = req.result
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME)
        }
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
}

async function putBlob(id: string, blob: Blob): Promise<void> {
  memoryBlobs.set(id, blob)
  const db = await openToneDb()
  if (!db) return
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      tx.objectStore(STORE_NAME).put(blob, id)
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
    } catch {
      resolve()
    }
  })
}

async function getBlob(id: string): Promise<Blob | null> {
  if (memoryBlobs.has(id)) return memoryBlobs.get(id) ?? null
  const db = await openToneDb()
  if (!db) return null
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly')
      const req = tx.objectStore(STORE_NAME).get(id)
      req.onsuccess = () => {
        const result = req.result
        if (result instanceof Blob) {
          memoryBlobs.set(id, result)
          resolve(result)
        } else {
          resolve(null)
        }
      }
      req.onerror = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
}

async function deleteBlob(id: string): Promise<void> {
  memoryBlobs.delete(id)
  const db = await openToneDb()
  if (!db) return
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      tx.objectStore(STORE_NAME).delete(id)
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
    } catch {
      resolve()
    }
  })
}

export function isCustomTone(tone: ReminderTone | null | undefined): tone is `custom:${string}` {
  return typeof tone === 'string' && tone.startsWith('custom:')
}

export function extractCustomToneId(tone: `custom:${string}`): string {
  return tone.slice('custom:'.length)
}

export async function uploadCustomAlarmTone(file: File): Promise<CustomAlarmTone> {
  if (!file) throw new Error('Select an audio file first.')
  const isAudio = file.type.startsWith('audio/') || /\.(mp3|wav|ogg|m4a|aac|webm|flac)$/i.test(file.name)
  if (!isAudio) {
    throw new Error('Please choose an audio file (MP3, WAV, OGG, M4A, or WebM).')
  }
  if (file.size > MAX_TONE_BYTES) {
    throw new Error('Ringtone file must be 8 MB or smaller.')
  }
  const id = createId('tone')
  const cleanName = file.name.replace(/\.[^.]+$/, '').trim().slice(0, 60) || 'Custom ringtone'
  const meta: CustomAlarmTone = {
    id,
    name: cleanName,
    mime: file.type || 'audio/mpeg',
    size: file.size,
    createdAt: nowIso(),
  }
  await putBlob(id, file)
  await registerCustomToneMeta(meta)
  return meta
}

export async function deleteCustomAlarmTone(id: string): Promise<void> {
  await deleteBlob(id)
  await removeCustomToneMeta(id)
}

export function stopActiveAlarmAudio(): void {
  if (activeStopHandle) {
    try { activeStopHandle() } catch { /* ignore */ }
    activeStopHandle = null
  }
}

function playSynthFallback(loop: boolean): () => void {
  if (typeof window === 'undefined') return () => undefined
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctx) return () => undefined
  let stopped = false
  let timer: number | null = null
  let ctx: AudioContext | null = null
  try {
    ctx = new Ctx()
    const burst = () => {
      if (stopped || !ctx) return
      const now = ctx.currentTime
      ;[587.33, 880, 1174.66].forEach((freq, i) => {
        if (!ctx) return
        const osc = ctx.createOscillator()
        const gain = ctx.createGain()
        osc.type = 'triangle'
        osc.frequency.value = freq
        gain.gain.setValueAtTime(0.001, now + i * 0.14)
        gain.gain.exponentialRampToValueAtTime(0.24, now + i * 0.14 + 0.02)
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.14 + 0.32)
        osc.connect(gain)
        gain.connect(ctx.destination)
        osc.start(now + i * 0.14)
        osc.stop(now + i * 0.14 + 0.35)
      })
    }
    burst()
    if (loop) {
      timer = window.setInterval(burst, 1600)
    }
  } catch {
    return () => undefined
  }
  return () => {
    stopped = true
    if (timer !== null) window.clearInterval(timer)
    if (ctx) void ctx.close().catch(() => undefined)
  }
}

/**
 * Plays either a user-uploaded custom ringtone (from IndexedDB) or a built-in
 * alarm tone, with optional looping for the ringing alarm modal.
 */
export async function playAlarmAudio(
  tone: ReminderTone | null | undefined,
  options: { loop?: boolean } = {},
): Promise<{ ok: boolean; reason: string | null }> {
  stopActiveAlarmAudio()
  const loop = Boolean(options.loop)

  if (isCustomTone(tone)) {
    const id = extractCustomToneId(tone)
    const blob = await getBlob(id)
    if (blob && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function' && typeof Audio !== 'undefined') {
      try {
        const objectUrl = URL.createObjectURL(blob)
        const audio = new Audio(objectUrl)
        audio.loop = loop
        audio.volume = 1
        activeStopHandle = () => {
          audio.pause()
          audio.currentTime = 0
          URL.revokeObjectURL(objectUrl)
        }
        audio.onended = () => {
          if (!loop) URL.revokeObjectURL(objectUrl)
        }
        await audio.play()
        return { ok: true, reason: null }
      } catch (error) {
        activeStopHandle = playSynthFallback(loop)
        return { ok: false, reason: error instanceof Error ? error.message : 'audio_blocked' }
      }
    }
    // Custom tone audio blob not present on this device (e.g. synced from another device)
    activeStopHandle = playSynthFallback(loop)
    return { ok: false, reason: 'custom_tone_local_missing' }
  }

  // Built-in tone
  if (loop && typeof Audio !== 'undefined') {
    const nameMap: Record<string, string> = {
      default: 'ulife_chime',
      chime: 'ulife_chime',
      bell: 'ulife_bell',
      alarm: 'ulife_alarm',
      notification: 'ulife_notification',
    }
    const file = nameMap[tone ?? 'default'] ?? 'ulife_chime'
    try {
      const audio = new Audio(`./tones/${file}.wav`)
      audio.loop = true
      audio.volume = 1
      activeStopHandle = () => {
        audio.pause()
        audio.currentTime = 0
      }
      await audio.play()
      return { ok: true, reason: null }
    } catch {
      activeStopHandle = playSynthFallback(true)
      return { ok: true, reason: null }
    }
  }

  const res = await previewTone(tone ?? 'default')
  if (!res.ok) {
    activeStopHandle = playSynthFallback(false)
  }
  return res
}
