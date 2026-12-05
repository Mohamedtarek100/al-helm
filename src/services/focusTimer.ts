import { useSyncExternalStore } from 'react'
import { todayKey } from './date'
import { getState, pushNotification, recordFocusSession } from './store'
import { playCompletionChime, setAmbientSound, type AmbientKind } from './ambientAudio'
import { previewTone } from './alarmTones'

/**
 * Persistent app-wide Pomodoro / Focus timer store.
 *
 * REPAIRED DEFECTS:
 *  - Previously the timer lived inside FocusPage local React state, so leaving
 *    /focus destroyed the running countdown. Now it runs at module level so
 *    navigation never interrupts a focus session, the topbar shows a live chip,
 *    and the AI Agent can start/pause/reset sessions directly.
 *  - Previously `settings.soundEnabled` was ignored when a session ended; now a
 *    real chime plays (WAV preview + Web Audio fallback) and an in-app notice
 *    is recorded.
 */

export type FocusKind = 'focus' | 'shortBreak' | 'longBreak'

export interface FocusTimerSnapshot {
  kind: FocusKind
  running: boolean
  remaining: number
  duration: number
  subjectId: string
  taskId: string
  ambient: AmbientKind
  lastEvent: { kind: FocusKind; recorded: boolean; at: number; error?: string } | null
}

function secondsFor(kind: FocusKind): number {
  const s = getState().settings
  if (kind === 'shortBreak') return Math.max(1, s.shortBreakMinutes) * 60
  if (kind === 'longBreak') return Math.max(1, s.longBreakMinutes) * 60
  return Math.max(1, s.focusMinutes) * 60
}

let state: FocusTimerSnapshot = {
  kind: 'focus',
  running: false,
  remaining: 25 * 60,
  duration: 25 * 60,
  subjectId: '',
  taskId: '',
  ambient: 'off',
  lastEvent: null,
}

let deadline: number | null = null
let tickHandle: ReturnType<typeof setInterval> | null = null
let completedForRun = false
const listeners = new Set<() => void>()

function emit(): void {
  for (const listener of listeners) listener()
}

function stopTicker(): void {
  if (tickHandle !== null) {
    clearInterval(tickHandle)
    tickHandle = null
  }
}

function finishBlock(): void {
  stopTicker()
  deadline = null
  const finishedKind = state.kind
  const plannedMinutes = Math.max(1, Math.round(state.duration / 60))
  const subjectId = state.subjectId || null
  const taskId = state.taskId || null
  state = { ...state, running: false, remaining: 0 }
  emit()

  const { settings } = getState()
  if (settings.soundEnabled) {
    void previewTone('chime').then((res) => {
      if (!res.ok) playCompletionChime()
    }).catch(() => playCompletionChime())
  }

  if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
    try {
      new Notification('4uLife Focus', {
        body: finishedKind === 'focus' ? `Focus session complete (${plannedMinutes}m)` : 'Break finished!',
        icon: './icons/icon-192.png',
      })
    } catch {
      /* ignore */
    }
  }

  if (finishedKind === 'focus' && !completedForRun) {
    completedForRun = true
    const completedAt = new Date().toISOString()
    pushNotification({
      kind: 'focus',
      title: 'Focus session complete',
      body: `${plannedMinutes} min recorded`,
    })
    void recordFocusSession({
      subjectId,
      taskId,
      kind: 'focus',
      plannedMinutes,
      actualMinutes: plannedMinutes,
      date: todayKey(),
      completedAt,
    }).then(() => {
      state = { ...state, lastEvent: { kind: finishedKind, recorded: true, at: Date.now() } }
      emit()
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('alhelm:automation-event', { detail: { kind: 'on_focus_complete' } }))
      }
    }).catch((error: unknown) => {
      state = {
        ...state,
        lastEvent: {
          kind: finishedKind,
          recorded: false,
          at: Date.now(),
          error: error instanceof Error ? error.message : 'Failed to save focus session.',
        },
      }
      emit()
    })
  } else {
    pushNotification({
      kind: 'focus',
      title: 'Break complete',
      body: `${plannedMinutes} min break finished`,
    })
    state = { ...state, lastEvent: { kind: finishedKind, recorded: false, at: Date.now() } }
    emit()
  }
}

function tick(): void {
  if (deadline === null) return
  const nextRemaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000))
  if (nextRemaining !== state.remaining) {
    state = { ...state, remaining: nextRemaining }
    emit()
  }
  if (nextRemaining <= 0) finishBlock()
}

export function getFocusSnapshot(): FocusTimerSnapshot {
  return state
}

export function selectFocusKind(kind: FocusKind, customMinutes?: number): void {
  stopTicker()
  deadline = null
  completedForRun = false
  const secs = customMinutes && customMinutes >= 1 ? Math.round(customMinutes) * 60 : secondsFor(kind)
  state = { ...state, kind, running: false, duration: secs, remaining: secs }
  emit()
}

export function syncFocusDurationFromSettings(): void {
  if (state.running) return
  const secs = secondsFor(state.kind)
  if (state.duration !== secs && state.remaining === state.duration) {
    state = { ...state, duration: secs, remaining: secs }
    emit()
  }
}

export function startFocusTimer(options?: { kind?: FocusKind; minutes?: number; subjectId?: string; taskId?: string }): void {
  if (options?.subjectId !== undefined) state = { ...state, subjectId: options.subjectId }
  if (options?.taskId !== undefined) state = { ...state, taskId: options.taskId }
  if (options?.kind || options?.minutes) {
    const kind = options.kind ?? state.kind
    const secs = options.minutes && options.minutes >= 1 ? Math.round(options.minutes) * 60 : secondsFor(kind)
    state = { ...state, kind, duration: secs, remaining: secs }
  }
  const activeRemaining = state.remaining > 0 ? state.remaining : state.duration
  completedForRun = false
  deadline = Date.now() + activeRemaining * 1000
  state = { ...state, remaining: activeRemaining, running: true }
  stopTicker()
  tickHandle = setInterval(tick, 250)
  emit()
}

export function pauseFocusTimer(): void {
  if (!state.running) return
  const remaining = deadline !== null ? Math.max(0, Math.ceil((deadline - Date.now()) / 1000)) : state.remaining
  stopTicker()
  deadline = null
  state = { ...state, running: false, remaining }
  emit()
}

export function resetFocusTimer(): void {
  stopTicker()
  deadline = null
  completedForRun = false
  const secs = secondsFor(state.kind)
  state = { ...state, running: false, duration: secs, remaining: secs }
  emit()
}

export function setFocusTargets(patch: { subjectId?: string; taskId?: string }): void {
  state = { ...state, ...patch }
  emit()
}

export function setFocusAmbient(kind: AmbientKind): void {
  const actual = setAmbientSound(kind)
  state = { ...state, ambient: actual }
  emit()
}

export function useFocusTimer(): FocusTimerSnapshot {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    getFocusSnapshot,
    getFocusSnapshot,
  )
}
