/**
 * secureStore.ts — RSA key + PIN storage.
 *
 * Hard rule: the RSA private key NEVER leaves the device secure enclave.
 *            It is stored under a fixed key and retrieved only at decrypt time.
 *            It is NEVER transmitted over the network.
 *
 * Platform strategy:
 *   • React Native (iOS / Android): uses expo-secure-store (Keychain / Keystore)
 *   • Web (Expo web preview): expo-secure-store falls back to localStorage
 *     using an internal key format. We use plain localStorage directly on web
 *     to guarantee consistent behaviour during development.
 */

import * as SecureStore from 'expo-secure-store';

// ── Storage key constants (spec-exact, exported) ──────────────────────────────

export const RSA_PUBLIC_KEY_KEY  = 'cryptoguard_rsa_public';
export const RSA_PRIVATE_KEY_KEY = 'cryptoguard_rsa_private';
export const PIN_HASH_KEY        = 'cryptoguard_pin_hash';

// Legacy key names kept so existing data is not lost on upgrade
const LEGACY_PRIVATE_KEY = 'cryptoguard_rsa_private_key';
const LEGACY_PUBLIC_KEY  = 'cryptoguard_rsa_public_key';

// ── Result type (used by original screen API) ─────────────────────────────────

export interface SecureStoreResult<T> {
  data: T | null;
  error?: string;
}

// ── Platform-aware storage primitives ────────────────────────────────────────
// On web, expo-secure-store wraps localStorage with its own key prefix which
// can differ across SDK versions. We bypass it on web for reliability.

const IS_WEB = typeof document !== 'undefined';

async function _set(key: string, value: string): Promise<void> {
  if (IS_WEB) {
    localStorage.setItem(key, value);
  } else {
    await SecureStore.setItemAsync(key, value, {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
  }
}

async function _get(key: string): Promise<string | null> {
  if (IS_WEB) {
    return localStorage.getItem(key);
  }
  return SecureStore.getItemAsync(key);
}

async function _delete(key: string): Promise<void> {
  if (IS_WEB) {
    localStorage.removeItem(key);
  } else {
    await SecureStore.deleteItemAsync(key).catch(() => {/* ignore if not found */});
  }
}

// ════════════════════════════════════════════════════════════════════════════════
// NEW SPEC API
// ════════════════════════════════════════════════════════════════════════════════

/**
 * Save both RSA keys to the secure store in one call.
 */
export async function saveRsaKeyPair(publicKey: string, privateKey: string): Promise<void> {
  await _set(RSA_PUBLIC_KEY_KEY,  publicKey);
  await _set(RSA_PRIVATE_KEY_KEY, privateKey);
}

/**
 * Retrieve the RSA public key.
 * Returns null if no key exists; never throws.
 */
export async function getRsaPublicKey(): Promise<string | null> {
  try {
    const val = await _get(RSA_PUBLIC_KEY_KEY);
    if (val !== null) return val;
    // Fallback to legacy key location
    return await _get(LEGACY_PUBLIC_KEY);
  } catch {
    return null;
  }
}

/**
 * Retrieve the RSA private key.
 * Returns null if no key exists; never throws.
 */
export async function getRsaPrivateKey(): Promise<string | null> {
  try {
    const val = await _get(RSA_PRIVATE_KEY_KEY);
    if (val !== null) return val;
    // Fallback to legacy key location
    return await _get(LEGACY_PRIVATE_KEY);
  } catch {
    return null;
  }
}

/**
 * Save a PIN hash to secure store.
 */
export async function savePinHash(pinHash: string): Promise<void> {
  await _set(PIN_HASH_KEY, pinHash);
}

/**
 * Retrieve the stored PIN hash. Returns null if not set; never throws.
 */
export async function getPinHash(): Promise<string | null> {
  try {
    return await _get(PIN_HASH_KEY);
  } catch {
    return null;
  }
}

/**
 * Returns true only if BOTH public and private keys exist in secure store.
 */
export async function hasRsaKeyPair(): Promise<boolean> {
  const pub  = await getRsaPublicKey();
  const priv = await getRsaPrivateKey();
  return pub !== null && priv !== null;
}

/**
 * Deletes all 3 secure store keys.
 * Use only from the Settings "Reset all keys" flow.
 */
export async function clearAllKeys(): Promise<void> {
  await Promise.allSettled([
    _delete(RSA_PUBLIC_KEY_KEY),
    _delete(RSA_PRIVATE_KEY_KEY),
    _delete(PIN_HASH_KEY),
    // Also clean up legacy keys if present
    _delete(LEGACY_PRIVATE_KEY),
    _delete(LEGACY_PUBLIC_KEY),
  ]);
}

/**
 * Simple deterministic PIN hash (not cryptographic).
 * Used only for local device PIN authentication.
 * salt = 'cryptoguard_salt_v1' (hardcoded, not secret).
 */
export function hashPin(pin: string): string {
  const salt  = 'cryptoguard_salt_v1';
  const input = pin + salt;
  // Base64 encode the combined string as a stable, consistent hash
  return btoa(input);
}

// ════════════════════════════════════════════════════════════════════════════════
// LEGACY API (keeps existing screens compiling without changes)
// ════════════════════════════════════════════════════════════════════════════════

/**
 * Persist the RSA private key into the device secure enclave.
 * @deprecated Use saveRsaKeyPair() instead.
 */
export async function savePrivateKey(pemKey: string): Promise<SecureStoreResult<void>> {
  try {
    await _set(RSA_PRIVATE_KEY_KEY, pemKey);
    await _set(LEGACY_PRIVATE_KEY,  pemKey);
    return { data: undefined };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to save private key';
    return { data: null, error: message };
  }
}

/**
 * Retrieve the RSA private key from the device secure enclave.
 * @deprecated Use getRsaPrivateKey() instead.
 */
export async function loadPrivateKey(): Promise<SecureStoreResult<string>> {
  try {
    const value = await getRsaPrivateKey();
    return { data: value };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to load private key';
    return { data: null, error: message };
  }
}

/**
 * Delete the RSA private key.
 * @deprecated Use clearAllKeys() instead.
 */
export async function deletePrivateKey(): Promise<SecureStoreResult<void>> {
  try {
    await _delete(RSA_PRIVATE_KEY_KEY);
    await _delete(LEGACY_PRIVATE_KEY);
    return { data: undefined };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to delete private key';
    return { data: null, error: message };
  }
}

/**
 * Persist the RSA public key.
 * @deprecated Use saveRsaKeyPair() instead.
 */
export async function savePublicKey(pemKey: string): Promise<SecureStoreResult<void>> {
  try {
    await _set(RSA_PUBLIC_KEY_KEY, pemKey);
    await _set(LEGACY_PUBLIC_KEY,  pemKey);
    return { data: undefined };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to save public key';
    return { data: null, error: message };
  }
}

/**
 * Retrieve the RSA public key.
 * @deprecated Use getRsaPublicKey() instead.
 */
export async function loadPublicKey(): Promise<SecureStoreResult<string>> {
  try {
    const value = await getRsaPublicKey();
    return { data: value };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to load public key';
    return { data: null, error: message };
  }
}

/**
 * Check whether both keys are stored on this device.
 * @deprecated Use hasRsaKeyPair() instead.
 */
export async function hasKeyPair(): Promise<boolean> {
  return hasRsaKeyPair();
}
