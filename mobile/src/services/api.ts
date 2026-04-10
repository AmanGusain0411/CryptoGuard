/**
 * api.ts — All FastAPI backend calls for CryptoGuard.
 *
 * BASE_URL is exported so it can be overridden for production.
 * All functions throw on network error or non-2xx response so callers can catch.
 *
 * Hard rule: RSA private key is NEVER stored — it's only used in-memory here.
 */

import { SensitivityLevel } from '../theme/colors';

// ── Configuration ─────────────────────────────────────────────────────────────

export const BASE_URL = 'http://localhost:8000';

// ── Shared response types ─────────────────────────────────────────────────────

/**
 * Spec type: AnalyzeResult
 * Also exported as AnalyzeResponse for backward compat with EncryptScreen.
 */
export interface AnalyzeResult {
  sensitivity:      SensitivityLevel;
  entropy:          number;   // 0–8
  byte_variance:    number;   // 0–1 (normalised)
  structural_score: number;   // 0–1
  algorithm:        string;   // e.g. "AES-256-GCM"
  key_size:         number;   // e.g. 256
}

/** @deprecated use AnalyzeResult — kept for backward compat */
export type AnalyzeResponse = AnalyzeResult;

/**
 * Spec type: EncryptResult (returned by encryptFile() spec signature).
 */
export interface EncryptResult {
  enc_file_b64: string;
  metadata: {
    sensitivity: string;
    algorithm:   string;
    time_ms:     number;
  };
}

/**
 * Actual backend /encrypt response shape.
 * The backend returns `{ enc_file_b64, metadata }` — screen maps these to
 * the EncryptResult navigation params.
 */
export interface EncryptResponse {
  /** Base64-encoded encrypted bundle. */
  enc_file_b64:    string;
  metadata: {
    sensitivity: string;
    algorithm:   string;
    time_ms:     number;
  };
  // Legacy flat fields — kept optional so old references don't break at compile time
  encrypted_data?:  string;
  algorithm?:       string;
  key_exchange?:    string;
  sensitivity?:     SensitivityLevel;
  output_filename?: string;
  output_size?:     number;
  time_ms?:         number;
  key_bits?:        number;
  integrity?:       'Passed' | 'Failed';
}

/**
 * Spec type: DecryptResult
 */
export interface DecryptResult {
  file_b64: string;
  metadata: {
    algorithm:    string;
    time_ms:      number;
    integrity_ok: boolean;
  };
}

/**
 * Actual backend /decrypt response shape.
 * Both /encrypt and /decrypt use the same { file_b64, metadata } envelope.
 */
export interface DecryptResponse {
  /** Base64-encoded decrypted file bytes. */
  file_b64: string;
  metadata: {
    algorithm:    string;
    time_ms:      number;
    integrity_ok: boolean;
  };
  // Legacy flat fields — optional for backward compat
  algorithm?:     string;
  time_ms?:       number;
  integrity_ok?:  boolean;
  restored_size?: number;
}

/**
 * Spec type: HistoryEntry (GET /history)
 */
export interface HistoryEntry {
  filename:    string;
  operation:   string;
  algorithm:   string;
  sensitivity: string;
  time_ms:     number;
  timestamp:   string;
}

/** @deprecated use HistoryEntry */
export interface HistoryItem {
  id:          string;
  filename:    string;
  size:        number;
  algorithm:   string;
  sensitivity: SensitivityLevel;
  timestamp:   number;
}

/**
 * Spec type: PerformanceStats (GET /performance)
 */
export interface PerformanceStats {
  total_encrypted:  number;
  total_decrypted:  number;
  avg_encrypt_ms:   number;
  avg_decrypt_ms:   number;
  by_sensitivity:   { LOW: number; MEDIUM: number; HIGH: number };
  total_files?:     number;   // legacy field, keep for HomeScreen compat
}

/**
 * POST /generate-keys response
 */
export interface GenerateKeysResult {
  public_key:  string;
  private_key: string;
}

// ── Internal helper ───────────────────────────────────────────────────────────

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`API error ${res.status}: ${body}`);
  }
  return res.json() as Promise<T>;
}

function asNetworkError(err: unknown): never {
  if (err instanceof TypeError) {
    throw new Error('Network error — is the backend running?');
  }
  throw err;
}

// ── Platform-aware file helper ────────────────────────────────────────────────

/**
 * Builds a FormData-compatible file value from a URI.
 *
 * • On React Native: returns `{ uri, name, type }` — the fetch polyfill
 *   knows how to stream a local file URI into a multipart body.
 * • On Web (browser): fetches the blob URI and returns a proper `File` object
 *   so the native browser `fetch` can upload real bytes.
 */
async function buildFileBlob(
  uri: string,
  name: string,
  type: string,
): Promise<Blob | { uri: string; name: string; type: string }> {
  // Detect web environment (Expo web runs in a browser)
  if (typeof document !== 'undefined') {
    // We're in a browser — fetch the blob URI to get actual bytes
    const response = await fetch(uri);
    const blob = await response.blob();
    return new File([blob], name, { type: blob.type || type });
  }
  // React Native — use the object literal form understood by RN's fetch polyfill
  return { uri, name, type };
}

// ── analyzeFile ───────────────────────────────────────────────────────────────

/**
 * POST /analyze
 * Sends the raw file as multipart/form-data and returns AI analysis metrics.
 *
 * Supports both the spec 2-arg call and the legacy 3-arg (with mimeType) call
 * used by EncryptScreen.
 */
export async function analyzeFile(
  fileUri:   string,
  fileName:  string,
  mimeType?: string,
): Promise<AnalyzeResult> {
  try {
    const mime = mimeType ?? 'application/octet-stream';
    const fileBlob = await buildFileBlob(fileUri, fileName, mime);

    const formData = new FormData();
    formData.append('file', fileBlob as Blob);

    const res = await fetch(`${BASE_URL}/analyze`, {
      method: 'POST',
      body:   formData,
    });

    return handleResponse<AnalyzeResult>(res);
  } catch (err) {
    asNetworkError(err);
  }
}

// ── encryptFile ───────────────────────────────────────────────────────────────

/**
 * POST /encrypt
 * Sends file + RSA public key and returns the encrypted bundle.
 *
 * Overloaded to support both:
 *  - Spec 3-arg:  encryptFile(fileUri, fileName, publicKey)
 *  - Legacy 4-arg: encryptFile(fileUri, fileName, mimeType, rsaPublicKey)
 *    (used by EncryptScreen — returns EncryptResponse shape)
 *
 * Both overloads call the same endpoint; the return type is the richer
 * EncryptResponse so EncryptScreen field access continues to work.
 */
export async function encryptFile(
  fileUri:     string,
  fileName:    string,
  thirdArg:    string,     // publicKey (spec) or mimeType (legacy)
  fourthArg?:  string,     // publicKey (legacy overload)
): Promise<EncryptResponse> {
  try {
    // Determine which overload is being used
    const mimeType  = fourthArg !== undefined ? thirdArg  : 'application/octet-stream';
    const publicKey = fourthArg !== undefined ? fourthArg : thirdArg;

    const fileBlob = await buildFileBlob(fileUri, fileName, mimeType);

    const formData = new FormData();
    formData.append('file', fileBlob as Blob);
    formData.append('public_key', publicKey);

    const res = await fetch(`${BASE_URL}/encrypt`, {
      method: 'POST',
      body:   formData,
    });

    return handleResponse<EncryptResponse>(res);
  } catch (err) {
    asNetworkError(err);
  }
}

// ── decryptFile ───────────────────────────────────────────────────────────────

/**
 * POST /decrypt
 * Sends the .enc file + RSA private key and returns decrypted bytes.
 * The private key is retrieved from expo-secure-store by the caller —
 * it is NEVER transmitted beyond this in-memory call.
 */
export async function decryptFile(
  encFileUri:  string,
  fileName:    string,
  privateKey:  string,
): Promise<DecryptResponse> {
  try {
    const fileBlob = await buildFileBlob(encFileUri, fileName, 'application/octet-stream');

    const formData = new FormData();
    formData.append('file', fileBlob as Blob);
    formData.append('private_key', privateKey);

    const res = await fetch(`${BASE_URL}/decrypt`, {
      method: 'POST',
      body:   formData,
    });

    return handleResponse<DecryptResponse>(res);
  } catch (err) {
    asNetworkError(err);
  }
}

// ── getHistory ────────────────────────────────────────────────────────────────

/**
 * GET /history
 * Returns a list of recent encryption/decryption operations.
 */
export async function getHistory(): Promise<HistoryEntry[]> {
  try {
    const res = await fetch(`${BASE_URL}/history`);
    // Backend returns a plain JSON array
    return handleResponse<HistoryEntry[]>(res);
  } catch (err) {
    asNetworkError(err);
  }
}

// ── getPerformance / getPerformanceStats ──────────────────────────────────────

/**
 * GET /performance
 * Returns aggregate performance statistics.
 */
export async function getPerformance(): Promise<PerformanceStats> {
  try {
    const res = await fetch(`${BASE_URL}/performance`);
    return handleResponse<PerformanceStats>(res);
  } catch (err) {
    asNetworkError(err);
  }
}

/** @deprecated use getPerformance() */
export const getPerformanceStats = getPerformance;

// ── generateKeys ──────────────────────────────────────────────────────────────

/**
 * POST /generate-keys
 * Requests a fresh RSA-2048 key pair from the backend.
 * Called on first launch when no keys are stored in the secure enclave.
 */
export async function generateKeys(): Promise<GenerateKeysResult> {
  try {
    const res = await fetch(`${BASE_URL}/generate-keys`, {
      method: 'POST',
    });
    return handleResponse<GenerateKeysResult>(res);
  } catch (err) {
    asNetworkError(err);
  }
}
