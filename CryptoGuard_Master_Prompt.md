# CryptoGuard — Master Build Prompt
> Copy and paste this entire prompt into any AI platform (ChatGPT, Gemini, Grok) or IDE (Cursor, Windsurf, VS Code + Copilot) to reproduce the full project exactly.

---

## 1. PROJECT IDENTITY

You are building a production-ready mobile application called **CryptoGuard**.

- **Full name:** CryptoGuard — AI-Driven Hybrid Cryptography System
- **Academic context:** B.Tech IT, 3rd Year, Semester VI, Sharda University (Session 2025–26). PBL-4 course (CSP390). Authors: Aman Gusain (2023506193) & Aditya Kumar (2023581282). Supervisor: Dr. Deepthi P S.
- **Core concept:** An intelligent file encryption/decryption app that uses a machine learning classifier to analyze a file's statistical properties (entropy, byte frequency, structural patterns) and automatically selects the most appropriate AES encryption mode — without requiring any input from the user.

---

## 2. TECHNOLOGY STACK

### Mobile Frontend
- **Framework:** React Native with TypeScript
- **UI library:** NativeWind (Tailwind CSS for React Native) OR React Native Paper
- **Navigation:** React Navigation v6 (Stack + Bottom Tab)
- **Biometrics:** `expo-local-authentication` (Face ID / Touch ID / fingerprint)
- **File picking:** `expo-document-picker` + `expo-file-system`
- **State management:** Zustand

### Backend (Python — expose as REST API)
- **Server:** FastAPI (Python 3.10+)
- **Cryptography:** PyCryptodome (AES + RSA implementations)
- **Machine learning:** scikit-learn (Random Forest classifier)
- **Feature extraction:** NumPy + Pandas (entropy, byte frequency, structural patterns)
- **Key storage:** Device secure enclave via `expo-secure-store`

### Communication
- React Native calls the FastAPI backend over HTTPS
- All cryptographic operations happen on the backend
- The RSA private key lives in the device's secure enclave — never in app memory longer than needed

---

## 3. SYSTEM ARCHITECTURE

The system is divided into four modules:

### 3.1 AI Module (`src/ai/`)
- `feature_extractor.py` — reads a file, computes entropy, byte frequency distribution, structural pattern score
- `classifier.py` — Random Forest model that takes extracted features and outputs: `LOW`, `MEDIUM`, or `HIGH` sensitivity
- `algorithm_optimizer.py` — maps sensitivity level to encryption parameters:
  - LOW → AES-128-CBC
  - MEDIUM → AES-128-GCM
  - HIGH → AES-256-GCM

### 3.2 Encryption Module (`src/encryption/`)
- `aes_handler.py` — AES encryption/decryption (supports CBC and GCM modes)
- `rsa_handler.py` — RSA-2048 key generation, public key encryption of AES session key, private key decryption
- `hybrid_engine.py` — orchestrates the full encrypt flow: generate AES session key → encrypt file with AES → encrypt session key with RSA public key → bundle output
- `adaptive_engine.py` — connects the AI module output to the hybrid engine

### 3.3 Utility Module (`src/utils/`)
- `file_handler.py` — file I/O, temp file management, auto-delete after 5 minutes post-decrypt
- `batch_processor.py` — handles multiple file encryption jobs concurrently
- `performance_tracker.py` — logs encryption/decryption time, algorithm used, file size

### 3.4 GUI Module (React Native — `src/screens/`)
- `HomeScreen.tsx` — dashboard with stats and recent files
- `EncryptScreen.tsx` — file selection, AI analysis display, encrypt action
- `EncryptResultScreen.tsx` — post-encryption confirmation and details
- `DecryptScreen.tsx` — vault listing of .enc files and file browser
- `AuthScreen.tsx` — biometric + PIN gate before decryption
- `DecryptResultScreen.tsx` — post-decryption confirmation and file access
- `SettingsScreen.tsx` — key management, preferences

---

## 4. ENCRYPTION PROCESS FLOW (11 steps)

Implement this exact flow end-to-end:

1. User selects a file via the GUI
2. File is passed to `adaptive_engine.py`
3. `feature_extractor.py` analyzes the file — outputs entropy score, byte variance, structural pattern score
4. `classifier.py` predicts sensitivity: `LOW`, `MEDIUM`, or `HIGH`
5. `algorithm_optimizer.py` selects encryption parameters based on sensitivity
6. `hybrid_engine.py` generates a random AES session key
7. File data is encrypted using AES (mode determined in step 5)
8. AES session key is encrypted using the RSA-2048 public key
9. Encrypted file data + encrypted session key are bundled into a single `.enc` output file
10. `performance_tracker.py` logs: encryption time (ms), algorithm used, original file size, output file size
11. GUI updates with progress bar completion and result screen

### Decryption Flow:
1. User selects a `.enc` file from vault or file browser
2. App requests biometric authentication (Face ID / Touch ID / PIN fallback)
3. On auth success, RSA private key is retrieved from secure enclave
4. RSA private key decrypts the bundled AES session key
5. AES session key decrypts the file content
6. GCM integrity tag is verified (tamper detection) — fail loudly if check fails
7. Decrypted file is written to a temp location
8. User is shown result screen with file details
9. Auto-delete temp file after 5 minutes

---

## 5. UI/UX DESIGN SPECIFICATION

### Visual Language
- **Theme:** Dark mode by default (with optional light mode toggle)
- **Background:** `#0d0d0f` (near black)
- **Surface cards:** `#18181c`
- **Borders:** `#2a2a2e`
- **Encrypt accent color:** Purple — `#534AB7` (primary), `#3C3489` (dark), `#AFA9EC` (light text)
- **Decrypt accent color:** Teal — `#1D9E75` (primary), `#0F6E56` (dark), `#5DCAA5` (light text)
- **Sensitivity colors:**
  - HIGH → Red: `#E24B4A` on `#3d1515` background
  - MEDIUM → Amber: `#EF9F27` on `#2e2200` background
  - LOW → Green: `#97C459` on `#0d2b1a` background

### Design Principles
- One primary action per screen — never overwhelm the user
- Hide cryptographic complexity entirely — show human-readable labels, not algorithm codes
- Replace "AES-256-GCM" with "Maximum Security Mode" in user-facing copy
- Replace "AES-128-GCM" with "Standard Security Mode"
- Replace "AES-128-CBC" with "Basic Security Mode"
- Show sensitivity level as a colored badge: 🔴 High / 🟡 Medium / 🟢 Low
- All destructive/irreversible actions require confirmation
- Auto-delete decrypted temp files after 5 minutes (show countdown timer on result screen)

### Navigation Structure (Bottom Tab Bar)
```
[ Home ] [ Encrypt ] [ Decrypt ] [ Settings ]
```
- Home and Decrypt tabs: teal accent when active
- Encrypt tab: purple accent when active

### Screen-by-Screen Spec

**Home / Dashboard**
- Header: App name + user avatar initials
- Stat cards (2-column grid): "Files encrypted" count + "Security score" percentage
- Large CTA button: "Encrypt a file — AI selects the best mode"
- Recent files list: file name, size, algorithm used, sensitivity badge
- Bottom tab navigation

**Encrypt Screen**
- Dashed drop zone: "Tap to select a file" / "or share from any app"
- Selected file card: icon, name, size, file type
- AI Analysis section (appears after file selected):
  - Entropy bar (0–8 scale)
  - Byte variance bar
  - Structural pattern score bar
- Sensitivity result card: colored dot + plain-language label + algorithm chosen
- "Encrypt Now" primary button with subtitle showing protection level

**Encrypt Result Screen**
- Success ring with checkmark
- "File secured" title + output filename
- Details card: Algorithm, Key exchange, Sensitivity, Integrity check, Output size
- Performance grid (3 columns): Time taken / Key bits / Secure %
- Action buttons: "Share file" + "Save to vault"

**Decrypt Screen**
- Vault list of all `.enc` files with name, size, algorithm, timestamp, and "Decrypt" tap target
- "Browse files app" button to open from any folder

**Auth Screen (appears before decryption)**
- Selected file card at top
- Biometric ring: fingerprint/face icon
- "Touch ID to unlock key" label
- PIN dots (6-digit) + numeric keypad
- RSA key source notice: "RSA private key loaded from secure enclave"

**Decrypt Result Screen**
- Success ring with checkmark
- "File restored" title + original filename
- Details card: Original file, Decryption mode, Key unwrap, Integrity check result, Tamper detection
- Performance grid: Time taken / Restored size / Intact %
- Action buttons: "Open file" + "Save copy"
- Auto-delete notice with countdown: "File will auto-delete from temp storage in 5 min"

---

## 6. MACHINE LEARNING DATASET SPECIFICATION

Build or generate a custom dataset for training the sensitivity classifier:

- **Features per file:**
  - `entropy` — Shannon entropy of file bytes (float, 0–8)
  - `byte_variance` — variance of byte frequency distribution (float)
  - `structural_score` — ratio of repeating byte patterns (float, 0–1)
  - `file_size_kb` — file size in kilobytes (float)

- **Labels:** `LOW`, `MEDIUM`, `HIGH`

- **Class examples:**
  - LOW: plain text files, simple CSVs, basic logs
  - MEDIUM: images, audio files, standard documents
  - HIGH: PDFs with financial/personal data (high entropy), database exports, compressed archives

- **Model:** `RandomForestClassifier` from scikit-learn
  - n_estimators: 100
  - max_depth: 10
  - Train/test split: 80/20
  - Save trained model as `model.pkl` using joblib

- **Do not use file extension** to determine sensitivity — classify purely from byte-level features

---

## 7. API ENDPOINTS (FastAPI)

Implement these REST endpoints:

```
POST   /analyze          → accepts file bytes, returns {sensitivity, entropy, byte_variance, structural_score, algorithm}
POST   /encrypt          → accepts file bytes + public_key, returns encrypted .enc file bytes
POST   /decrypt          → accepts .enc file bytes + private_key, returns decrypted file bytes + integrity_status
GET    /history          → returns list of recent encryption/decryption operations
GET    /performance      → returns performance stats (avg time, file counts by sensitivity)
```

All endpoints return JSON. `/encrypt` and `/decrypt` return file bytes as base64-encoded strings in the JSON response body.

---

## 8. SECURITY REQUIREMENTS

These are non-negotiable implementation requirements:

- RSA private key must never be transmitted over the network — it lives in the device secure enclave only
- AES session key must be freshly generated (random) for every encryption operation — never reused
- GCM mode provides authenticated encryption — always verify the GCM authentication tag during decryption; if verification fails, reject the file and show an error
- Decrypted files must be written to an isolated temp directory, not the general downloads folder
- Auto-delete temp decrypted files after 5 minutes using a background timer
- Biometric authentication must be required before every decryption operation (cannot be skipped)
- All API communication must use HTTPS — reject HTTP connections
- Do not log file contents, only metadata (filename, size, algorithm, time)

---

## 9. PERFORMANCE TARGETS

- File analysis (AI classification): < 500ms for files under 50MB
- Encryption (AES + RSA key wrap): < 2s for files under 10MB
- Decryption: < 1.5s for files under 10MB
- UI must remain fully responsive during all operations — use background threads/async for all crypto and ML calls
- Show a progress bar during encryption/decryption — never show a frozen screen

---

## 10. PROJECT FILE STRUCTURE

Generate the project with this exact folder structure:

```
cryptoguard/
├── backend/
│   ├── main.py                   ← FastAPI app entry point
│   ├── src/
│   │   ├── ai/
│   │   │   ├── feature_extractor.py
│   │   │   ├── classifier.py
│   │   │   └── algorithm_optimizer.py
│   │   ├── encryption/
│   │   │   ├── aes_handler.py
│   │   │   ├── rsa_handler.py
│   │   │   ├── hybrid_engine.py
│   │   │   └── adaptive_engine.py
│   │   └── utils/
│   │       ├── file_handler.py
│   │       ├── batch_processor.py
│   │       └── performance_tracker.py
│   ├── models/
│   │   └── model.pkl             ← trained RandomForest model
│   ├── dataset/
│   │   └── generate_dataset.py   ← script to generate training data
│   └── requirements.txt
│
└── mobile/
    ├── App.tsx
    ├── src/
    │   ├── screens/
    │   │   ├── HomeScreen.tsx
    │   │   ├── EncryptScreen.tsx
    │   │   ├── EncryptResultScreen.tsx
    │   │   ├── DecryptScreen.tsx
    │   │   ├── AuthScreen.tsx
    │   │   ├── DecryptResultScreen.tsx
    │   │   └── SettingsScreen.tsx
    │   ├── components/
    │   │   ├── FileTile.tsx
    │   │   ├── SensitivityBadge.tsx
    │   │   ├── AnalysisBar.tsx
    │   │   ├── PerformanceCard.tsx
    │   │   └── PinPad.tsx
    │   ├── services/
    │   │   ├── api.ts             ← all FastAPI calls
    │   │   ├── biometric.ts       ← expo-local-authentication wrapper
    │   │   └── secureStore.ts     ← RSA key storage via expo-secure-store
    │   ├── store/
    │   │   └── useAppStore.ts     ← Zustand global state
    │   └── theme/
    │       └── colors.ts          ← all color constants from section 5
    ├── package.json
    └── tsconfig.json
```

---

## 11. OUTPUT EXPECTATIONS

When given this prompt, produce the following in order:

1. **`backend/requirements.txt`** — all Python dependencies with pinned versions
2. **`backend/src/ai/feature_extractor.py`** — complete, working code
3. **`backend/src/ai/classifier.py`** — complete, with model training + joblib save/load
4. **`backend/src/ai/algorithm_optimizer.py`** — maps sensitivity to AES params
5. **`backend/src/encryption/aes_handler.py`** — AES-128/256 CBC and GCM modes
6. **`backend/src/encryption/rsa_handler.py`** — RSA-2048 key gen, encrypt, decrypt
7. **`backend/src/encryption/hybrid_engine.py`** — full encrypt + decrypt orchestration
8. **`backend/src/encryption/adaptive_engine.py`** — connects AI → encryption
9. **`backend/main.py`** — FastAPI app with all 5 endpoints
10. **`mobile/src/theme/colors.ts`** — all color tokens from the design spec
11. **`mobile/src/screens/HomeScreen.tsx`** — dashboard UI
12. **`mobile/src/screens/EncryptScreen.tsx`** — encrypt flow UI
13. **`mobile/src/screens/EncryptResultScreen.tsx`** — result screen
14. **`mobile/src/screens/DecryptScreen.tsx`** — vault + file picker UI
15. **`mobile/src/screens/AuthScreen.tsx`** — biometric + PIN screen
16. **`mobile/src/screens/DecryptResultScreen.tsx`** — decrypt result UI
17. **`mobile/src/services/api.ts`** — all API call functions
18. **`mobile/App.tsx`** — navigation setup

Produce each file completely — no placeholders, no `// TODO` comments, no truncated output. Every file must be immediately runnable.

---

## 12. CONSTRAINTS & RULES

- Do not use file extensions to determine sensitivity — use byte-level ML features only
- Do not store the RSA private key anywhere except the device secure enclave
- Do not skip the GCM integrity tag verification on decryption
- Do not use any deprecated crypto (MD5, SHA-1, DES, 3DES, RSA < 2048 bits)
- Do not use `any` type in TypeScript — all types must be explicitly defined
- Do not use class components in React Native — functional components + hooks only
- All async operations must be properly awaited — no fire-and-forget patterns in crypto code
- The UI must never freeze — all heavy operations run off the main thread
- Follow the exact color scheme from Section 5 — purple for encrypt, teal for decrypt

---

*End of master prompt. This document is self-contained — paste it as-is into any AI or IDE to begin building CryptoGuard.*
