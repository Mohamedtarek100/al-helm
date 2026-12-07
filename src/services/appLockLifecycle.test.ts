import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createLockRecord, getLockSettings, saveLockRecord, clearLockRecord, shouldRelock } from './appLock'
import { __biometricInternals, authenticateWithBiometrics, isBiometricPromptActive } from './biometric'

/**
 * Lock lifecycle: the guarantees that prevent lockout, accidental bypass,
 * and Android exit biometric re-prompt loops (v2.3.1).
 */

beforeEach(() => {
  localStorage.clear()
  __biometricInternals.reset()
})

describe('lifecycle policy', () => {
  it('locks when a record exists and never when none does', async () => {
    clearLockRecord()
    expect(getLockSettings().enabled).toBe(false)
    saveLockRecord(await createLockRecord('1234'))
    expect(getLockSettings().enabled).toBe(true)
    clearLockRecord()
    expect(getLockSettings().enabled).toBe(false)
  })

  it('removing the record opens the app without a restart', async () => {
    saveLockRecord(await createLockRecord('1234'))
    expect(getLockSettings().enabled).toBe(true)
    clearLockRecord()
    expect(getLockSettings().enabled).toBe(false)
  })

  it('enabling while the app is open locks it immediately', async () => {
    expect(getLockSettings().enabled).toBe(false)
    saveLockRecord(await createLockRecord('5678'))
    expect(getLockSettings().enabled).toBe(true)
    clearLockRecord()
  })

  it('idle policy: zero minutes never idles, positive minutes do', () => {
    const now = 10_000_000
    expect(shouldRelock(now - 1, 0, now)).toBe(false)
    expect(shouldRelock(now - 6 * 60_000, 5, now)).toBe(true)
    expect(shouldRelock(now - 4 * 60_000, 5, now)).toBe(false)
  })

  it('never fires a biometric prompt while document is hidden / exiting the app', async () => {
    const spy = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    try {
      const ok = await authenticateWithBiometrics('Unlock 4uLife', 'Use PIN')
      expect(ok).toBe(false)
      expect(isBiometricPromptActive()).toBe(false)
    } finally {
      spy.mockRestore()
    }
  })
})
