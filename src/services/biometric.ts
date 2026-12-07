/**
 * Biometric capability, isolated behind one module.
 *
 * The plugin (`@aparajita/capacitor-biometric-auth`) is Android/iOS-only and is
 * loaded lazily, so the web build and unit tests never import native code.
 * Every failure mode resolves to "unavailable" rather than throwing, which is
 * what lets the app offer a clean PIN-only path on unsupported devices.
 *
 * EXIT / RE-PROMPT PROTECTION (v2.3.1):
 *   - Never triggers an OS biometric dialog while `document.visibilityState !== 'visible'`
 *     (previously mounting AppLockScreen during app exit popped up Android's
 *     fingerprint prompt over the home screen as the user tried to leave!).
 *   - Serialises calls behind a single mutex so overlapping prompts never stack.
 *   - Tracks `isBiometricPromptActive()` (including a brief post-dismiss grace
 *     window) so Android's focus/visibility bounce when the native BiometricPrompt
 *     closes is never mistaken for the user backgrounding the app.
 */

export interface BiometricSupport {
  available: boolean
  /** Human-readable strength, for copy only. Never used for a security decision. */
  strength: 'none' | 'weak' | 'strong' | 'unknown'
}

const UNAVAILABLE: BiometricSupport = { available: false, strength: 'none' }
const PROMPT_SETTLE_GRACE_MS = 1_200

let promptInFlight = false
let lastPromptFinishedAt = 0

/**
 * True while the native OS biometric sheet is open OR during the short settle
 * window right after it closes, preventing LockGate from misinterpreting the
 * OS dialog's Activity pause/resume bounce as the user leaving the app.
 */
export function isBiometricPromptActive(now = Date.now()): boolean {
  if (promptInFlight) return true
  return lastPromptFinishedAt > 0 && now - lastPromptFinishedAt < PROMPT_SETTLE_GRACE_MS
}

export async function checkBiometricSupport(): Promise<BiometricSupport> {
  try {
    const { Capacitor } = await import('@capacitor/core')
    if (!Capacitor.isNativePlatform()) return UNAVAILABLE
    const { BiometricAuth } = await import('@aparajita/capacitor-biometric-auth')
    const info = await BiometricAuth.checkBiometry()
    if (!info?.isAvailable) return UNAVAILABLE
    // `strongBiometryIsAvailable` distinguishes a hardware-backed enrolment.
    const strong = 'strongBiometryIsAvailable' in info && Boolean((info as { strongBiometryIsAvailable?: boolean }).strongBiometryIsAvailable)
    return { available: true, strength: strong ? 'strong' : 'weak' }
  } catch {
    return UNAVAILABLE
  }
}

/**
 * Prompts for biometric authentication.
 * Returns true only when the OS confirmed success.
 * Refuses to fire when the document is hidden/exiting or a prompt is already active.
 */
export async function authenticateWithBiometrics(reason: string, cancelTitle: string): Promise<boolean> {
  if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
    return false
  }
  if (promptInFlight) return false
  promptInFlight = true
  try {
    const { Capacitor } = await import('@capacitor/core')
    if (!Capacitor.isNativePlatform()) return false
    const { BiometricAuth } = await import('@aparajita/capacitor-biometric-auth')
    // Re-check visibility right before invoking the native prompt in case the
    // user swiped out during the async import.
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
      return false
    }
    await BiometricAuth.authenticate({ reason, cancelTitle, allowDeviceCredential: false })
    return true
  } catch {
    return false
  } finally {
    promptInFlight = false
    lastPromptFinishedAt = Date.now()
  }
}

export const __biometricInternals = {
  reset() {
    promptInFlight = false
    lastPromptFinishedAt = 0
  },
}
