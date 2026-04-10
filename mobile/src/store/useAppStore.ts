/**
 * useAppStore.ts — CryptoGuard Zustand store
 *
 * Implements the canonical FileRecord type from the master prompt spec.
 * FileHistoryEntry is re-exported as an alias so existing screens
 * (DecryptScreen, HomeScreen, FileTile, EncryptResultScreen) compile without changes.
 *
 * Persistence: filesEncrypted + filesHistory → AsyncStorage via zustand/middleware persist.
 * Mutations:   immer middleware for direct-assignment state updates.
 */

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { immer } from 'zustand/middleware/immer';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SensitivityLevel } from '../theme/colors';

// ── Domain types ──────────────────────────────────────────────────────────────

export interface FileRecord {
  id: string;
  filename: string;
  originalFilename: string;
  size: number;                              // bytes
  algorithm: string;                         // e.g. "AES-256-GCM"
  sensitivity: 'LOW' | 'MEDIUM' | 'HIGH';
  operation: 'encrypt' | 'decrypt';
  timestamp: number;                         // Date.now()
  timeTakenMs: number;
  integrityOk: boolean;
  encFilePath?: string;                      // path to .enc file if encrypted
  decFilePath?: string;                      // path to decrypted temp file
}

/**
 * FileHistoryEntry is the shape existing screens expect.
 * It maps onto FileRecord so the store can serve both APIs.
 */
export interface FileHistoryEntry {
  id: string;
  fileName: string;          // = FileRecord.filename
  fileSize: number;          // = FileRecord.size
  algorithm: string;
  sensitivity: SensitivityLevel;
  encryptedAt: number;       // = FileRecord.timestamp
  outputPath: string;        // = FileRecord.encFilePath ?? ''
  encFileB64?: string;       // base64 encrypted bundle — web only, for blob reconstruction at decrypt time
}

// ── Store shape ───────────────────────────────────────────────────────────────

interface AppState {
  // ── Persisted state ─────────────────────────────────────────────────────
  filesEncrypted: number;
  filesHistory: FileHistoryEntry[];   // legacy shape consumed by screens

  // ── Session-only state ──────────────────────────────────────────────────
  rsaPublicKey: string | null;
  rsaPrivateKeyExists: boolean;

  // ── Actions ─────────────────────────────────────────────────────────────

  /**
   * Canonical action: accepts a FileRecord (per spec).
   * Converts to FileHistoryEntry and prepends to filesHistory (max 50).
   * Increments filesEncrypted only for encrypt operations.
   */
  addFileRecord(record: FileRecord): void;

  /**
   * Backward-compat action used by EncryptResultScreen.
   * Wraps addFileRecord so existing callers work unchanged.
   */
  addFileEntry(entry: FileHistoryEntry): void;

  clearHistory(): void;
  setRsaPublicKey(key: string): void;
  setRsaPrivateKeyExists(exists: boolean): void;
}

// ── Store implementation ──────────────────────────────────────────────────────

export const useAppStore = create<AppState>()(
  persist(
    immer((set) => ({
      // ── Initial state ────────────────────────────────────────────────────
      filesEncrypted:      0,
      filesHistory:        [],
      rsaPublicKey:        null,
      rsaPrivateKeyExists: false,

      // ── Actions ──────────────────────────────────────────────────────────

      addFileRecord: (record: FileRecord) =>
        set((state) => {
          const entry: FileHistoryEntry = {
            id:          record.id,
            fileName:    record.filename,
            fileSize:    record.size,
            algorithm:   record.algorithm,
            sensitivity: record.sensitivity as SensitivityLevel,
            encryptedAt: record.timestamp,
            outputPath:  record.encFilePath ?? '',
          };
          state.filesHistory = [entry, ...state.filesHistory].slice(0, 50);
          if (record.operation === 'encrypt') {
            state.filesEncrypted += 1;
          }
        }),

      addFileEntry: (entry: FileHistoryEntry) =>
        set((state) => {
          state.filesHistory = [entry, ...state.filesHistory].slice(0, 50);
          state.filesEncrypted += 1;
        }),

      clearHistory: () =>
        set((state) => {
          state.filesHistory = [];
        }),

      setRsaPublicKey: (key: string) =>
        set((state) => {
          state.rsaPublicKey = key;
        }),

      setRsaPrivateKeyExists: (exists: boolean) =>
        set((state) => {
          state.rsaPrivateKeyExists = exists;
        }),
    })),
    {
      name: 'cryptoguard-app-store',
      storage: createJSONStorage(() => AsyncStorage),
      // Only persist the counters and history; RSA state is rehydrated on boot
      partialize: (state) => ({
        filesEncrypted: state.filesEncrypted,
        filesHistory:   state.filesHistory,
      }),
    },
  ),
);
