# CryptoGuard Backend

FastAPI service that provides adaptive AI-driven file encryption via 5 REST endpoints.

---

## Quick Start

```bash
cd backend
pip install -r requirements.txt
python main.py            # runs on http://localhost:8000
```

Interactive API docs: http://localhost:8000/docs

---

## HTTPS Setup

> **HTTPS is required in production.** The server runs HTTP by default for local development.

### Option A — Self-Signed Certificate (development / demo)

```bash
# Generate a self-signed certificate (requires OpenSSL)
openssl req -x509 -newkey rsa:4096 -keyout key.pem -out cert.pem \
    -days 365 -nodes -subj "/CN=localhost"
```

Then start uvicorn with TLS:

```bash
uvicorn main:app --host 0.0.0.0 --port 8443 \
    --ssl-keyfile key.pem --ssl-certfile cert.pem
```

Or pass the flags in `main.py`'s `uvicorn.run()` call:

```python
uvicorn.run(
    "main:app",
    host="0.0.0.0",
    port=8443,
    ssl_keyfile="key.pem",
    ssl_certfile="cert.pem",
)
```

### Option B — Reverse Proxy (production)

Place Nginx or Caddy in front. Caddy auto-provisions Let's Encrypt certs:

```
# Caddyfile
cryptoguard.example.com {
    reverse_proxy localhost:8000
}
```

---

## Endpoints

| Method | Path           | Description                                  |
|--------|----------------|----------------------------------------------|
| POST   | `/analyze`     | Extract features + classify sensitivity      |
| POST   | `/encrypt`     | Adaptive encryption (returns base64 bundle)  |
| POST   | `/decrypt`     | Decrypt bundle (returns base64 plaintext)    |
| GET    | `/history`     | Last 50 logged operations (metadata only)    |
| GET    | `/performance` | Aggregate counters and timing averages       |
| GET    | `/health`      | Health probe (not in Swagger docs)           |

### POST /analyze

**Request**: `multipart/form-data`
- `file` — any file

**Response**:
```json
{
  "sensitivity": "HIGH",
  "entropy": 7.921,
  "byte_variance": 3.14e-7,
  "structural_score": 0.012,
  "algorithm": "AES-256-GCM",
  "key_size": 256
}
```

---

### POST /encrypt

**Request**: `multipart/form-data`
- `file` — file to encrypt
- `public_key` — PEM-encoded RSA public key (≥ 2048 bits)

**Response**:
```json
{
  "enc_file_b64": "<base64-encoded encrypted bundle>",
  "metadata": {
    "sensitivity": "HIGH",
    "algorithm": "AES-256-GCM",
    "time_ms": 42.3
  }
}
```

---

### POST /decrypt

**Request**: `multipart/form-data`
- `file` — encrypted bundle (`.enc` or any extension)
- `private_key` — PEM-encoded RSA private key

**Response**:
```json
{
  "file_b64": "<base64-encoded plaintext>",
  "metadata": {
    "algorithm": "AES-256-GCM",
    "time_ms": 31.1,
    "integrity_ok": true
  }
}
```

---

### GET /history

**Response**:
```json
{
  "history": [
    {
      "filename": "report.pdf",
      "operation": "encrypt",
      "algorithm": "AES-256-GCM",
      "sensitivity": "HIGH",
      "time_ms": 42.3,
      "timestamp": "2026-04-05T15:30:00+00:00"
    }
  ],
  "count": 1
}
```

---

### GET /performance

**Response**:
```json
{
  "total_encrypted": 12,
  "total_decrypted": 10,
  "avg_encrypt_ms": 38.7,
  "avg_decrypt_ms": 29.4,
  "by_sensitivity": {
    "LOW":    {"encrypted": 3, "decrypted": 0},
    "MEDIUM": {"encrypted": 5, "decrypted": 0},
    "HIGH":   {"encrypted": 4, "decrypted": 0}
  }
}
```

---

## Privacy Guarantees

- **File contents are never logged.** Only metadata (filename, algorithm, sensitivity, timing) is recorded.
- History is in-memory only — it resets on server restart (no database).
- The history ring-buffer holds at most 50 entries (FIFO eviction).

---

## Project Structure

```
backend/
├── main.py               ← FastAPI application (this file)
├── requirements.txt      ← Pinned dependencies
├── README.md             ← This file
└── src/
    ├── ai/
    │   ├── feature_extractor.py   ← Byte-level feature extraction
    │   ├── classifier.py          ← RandomForest sensitivity classifier
    │   └── algorithm_optimizer.py ← AES config selection
    └── encryption/
        ├── adaptive_engine.py     ← Full encrypt/decrypt pipeline
        ├── hybrid_engine.py       ← RSA+AES hybrid bundling
        ├── aes_handler.py         ← AES-CBC / AES-GCM primitives
        └── rsa_handler.py         ← RSA-2048 key ops
```
