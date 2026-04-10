Project: CryptoGuard — AI-Driven Hybrid Cryptography App
Stack: React Native + TypeScript (mobile), FastAPI + Python 3.10+ (backend)
Model preference: Claude Sonnet 4.6

HARD RULES — never break these:
- Never classify file sensitivity using file extension — use byte-level ML features only
- Never store RSA private key outside device secure enclave (expo-secure-store)
- Never skip GCM authentication tag verification on decryption
- Never use TypeScript `any` type
- Never truncate code output — every file must be complete and runnable
- Never use deprecated crypto (MD5, SHA-1, DES, RSA < 2048 bits)
- Encrypt UI accent = purple #534AB7
- Decrypt UI accent = teal #1D9E75
- If anything is unclear, STOP and ask — do not guess or invent