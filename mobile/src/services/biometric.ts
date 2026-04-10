/**
 * biometric.ts — expo-local-authentication wrapper for CryptoGuard.
 *
 * Hard rule: biometric auth MUST succeed before any decryption starts.
 * All functions are safe — none throw; failures are returned as values.
 */

import * as LocalAuthentication from 'expo-local-authentication';

// ── Result type (used by existing screens) ────────────────────────────────────

export interface BiometricResult {
  success: boolean;
  error?: string;
}

// ── isBiometricAvailable ──────────────────────────────────────────────────────

/**
 * Returns true if the device has biometric hardware AND enrolled biometrics.
 */
export async function isBiometricAvailable(): Promise<boolean> {
  const hasHardware = await LocalAuthentication.hasHardwareAsync();
  if (!hasHardware) return false;
  const isEnrolled = await LocalAuthentication.isEnrolledAsync();
  return isEnrolled;
}

// ── getSupportedTypes ─────────────────────────────────────────────────────────

/**
 * Returns a list of locally supported authentication types.
 * Types: FINGERPRINT = 1, FACIAL_RECOGNITION = 2, IRIS = 3
 */
export async function getSupportedTypes(): Promise<LocalAuthentication.AuthenticationType[]> {
  return LocalAuthentication.supportedAuthenticationTypesAsync();
}

// ── authenticateUser (existing API — used by AuthScreen) ─────────────────────

/**
 * Full-featured biometric prompt with fallback to device PIN/pattern.
 * Returns a BiometricResult rather than throwing.
 *
 * @param reason               Prompt message shown in the system dialog.
 * @param allowDeviceCredential If true, PIN/pattern is offered as fallback.
 */
export async function authenticateUser(
  reason: string = 'Authenticate to decrypt your file',
  allowDeviceCredential: boolean = true,
): Promise<BiometricResult> {
  try {
    const available = await isBiometricAvailable();

    if (!available && !allowDeviceCredential) {
      return {
        success: false,
        error:   'No biometric hardware or enrolled biometrics found on this device.',
      };
    }

    const result = await LocalAuthentication.authenticateAsync({
      promptMessage:         reason,
      cancelLabel:           'Cancel',
      disableDeviceFallback: !allowDeviceCredential,
      fallbackLabel:         'Use PIN',
    });

    if (result.success) {
      return { success: true };
    }

    // Map error codes to human-readable messages
    const errorMessages: Record<string, string> = {
      UserCancel:           'Authentication was cancelled.',
      UserFallback:         'User chose PIN fallback.',
      SystemCancel:         'System cancelled authentication.',
      PasscodeNotSet:       'No passcode is set on this device.',
      BiometryNotAvailable: 'Biometric authentication is not available.',
      BiometryNotEnrolled:  'No biometrics are enrolled.',
      BiometryLockout:      'Too many failed attempts. Use PIN to unlock.',
    };

    const code = (result as { error?: string }).error ?? 'Unknown';
    return {
      success: false,
      error:   errorMessages[code] ?? `Authentication failed: ${code}`,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown authentication error';
    return { success: false, error: message };
  }
}

// ── authenticateWithBiometric (spec API) ──────────────────────────────────────

/**
 * Simplified biometric prompt — returns boolean, never throws.
 *
 * @param reason  Prompt message shown in the system dialog.
 * @returns true on success, false on failure or cancellation.
 */
export async function authenticateWithBiometric(reason: string): Promise<boolean> {
  try {
    const result = await LocalAuthentication.authenticateAsync({
      promptMessage:         reason,
      cancelLabel:           'Cancel',
      disableDeviceFallback: false,
    });
    return result.success;
  } catch {
    return false;
  }
}

// ── getBiometricType ──────────────────────────────────────────────────────────

/**
 * Detects the available biometric type for UI display purposes.
 * Returns 'faceId', 'fingerprint', or 'none' if unavailable.
 */
export async function getBiometricType(): Promise<'fingerprint' | 'faceId' | 'none'> {
  try {
    const hasHardware = await LocalAuthentication.hasHardwareAsync();
    const isEnrolled  = await LocalAuthentication.isEnrolledAsync();
    if (!hasHardware || !isEnrolled) return 'none';

    const types = await LocalAuthentication.supportedAuthenticationTypesAsync();

    if (types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION)) {
      return 'faceId';
    }
    if (types.includes(LocalAuthentication.AuthenticationType.FINGERPRINT)) {
      return 'fingerprint';
    }
    return 'none';
  } catch {
    return 'none';
  }
}
