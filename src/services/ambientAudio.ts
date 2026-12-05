/**
 * Pure Web Audio API ambient focus sound generator + completion chime.
 * Zero external audio files required — works 100% offline on web & Android WebView.
 */

export type AmbientKind = 'off' | 'rain' | 'brown' | 'lofi' | 'gamma40'

interface ActiveAudio {
  ctx: AudioContext
  stop: () => void
  kind: AmbientKind
}

let active: ActiveAudio | null = null

function createAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctx) return null
  try {
    return new Ctx()
  } catch {
    return null
  }
}

export function stopAmbientSound(): void {
  if (!active) return
  try {
    active.stop()
    void active.ctx.close().catch(() => undefined)
  } catch {
    /* ignore */
  }
  active = null
}

export function getAmbientKind(): AmbientKind {
  return active?.kind ?? 'off'
}

export function setAmbientSound(kind: AmbientKind): AmbientKind {
  stopAmbientSound()
  if (kind === 'off') return 'off'
  const ctx = createAudioContext()
  if (!ctx) return 'off'

  const master = ctx.createGain()
  master.gain.value = 0.14
  master.connect(ctx.destination)

  if (kind === 'rain' || kind === 'brown') {
    const bufferSize = ctx.sampleRate * 2
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate)
    const data = buffer.getChannelData(0)
    let lastOut = 0
    for (let i = 0; i < bufferSize; i += 1) {
      const white = Math.random() * 2 - 1
      if (kind === 'brown') {
        lastOut = (lastOut + 0.02 * white) / 1.02
        data[i] = lastOut * 3.2
      } else {
        // Soft rain: gentle pink-filtered noise
        lastOut = 0.96 * lastOut + 0.04 * white
        data[i] = (lastOut * 2.1) + (white * 0.12)
      }
    }
    const source = ctx.createBufferSource()
    source.buffer = buffer
    source.loop = true
    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = kind === 'brown' ? 320 : 1200
    source.connect(filter)
    filter.connect(master)
    source.start()
    active = { ctx, kind, stop: () => { try { source.stop() } catch { /* ignore */ } } }
    return kind
  }

  if (kind === 'gamma40') {
    // 40Hz Gamma Focus dual-oscillator beat (200Hz + 240Hz gentle sine wave)
    const freqs = [200, 240]
    const oscs = freqs.map((freq) => {
      const osc = ctx.createOscillator()
      const g = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.value = freq
      g.gain.value = 0.28
      osc.connect(g)
      g.connect(master)
      osc.start()
      return osc
    })
    active = {
      ctx,
      kind,
      stop: () => {
        for (const osc of oscs) { try { osc.stop() } catch { /* ignore */ } }
      },
    }
    return kind
  }

  // Warm lo-fi chord drone (C2 + G2 + E3 gentle sine triad)
  const freqs = [130.81, 196.0, 261.63]
  const oscs = freqs.map((freq, index) => {
    const osc = ctx.createOscillator()
    const g = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.value = freq
    g.gain.value = index === 0 ? 0.38 : 0.22
    osc.connect(g)
    g.connect(master)
    osc.start()
    return osc
  })
  active = {
    ctx,
    kind,
    stop: () => {
      for (const osc of oscs) {
        try { osc.stop() } catch { /* ignore */ }
      }
    },
  }
  return kind
}

/** Synthesises a pleasant 3-note completion chime when a focus block ends. */
export function playCompletionChime(): void {
  const ctx = createAudioContext()
  if (!ctx) return
  try {
    const notes = [523.25, 659.25, 783.99]
    const now = ctx.currentTime
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.value = freq
      gain.gain.setValueAtTime(0.001, now + idx * 0.14)
      gain.gain.exponentialRampToValueAtTime(0.18, now + idx * 0.14 + 0.03)
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.42)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now + idx * 0.14)
      osc.stop(now + idx * 0.14 + 0.45)
    })
    setTimeout(() => { void ctx.close().catch(() => undefined) }, 1200)
  } catch {
    void ctx.close().catch(() => undefined)
  }
}
