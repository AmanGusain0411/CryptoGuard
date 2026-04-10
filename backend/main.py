"""
main.py — CryptoGuard FastAPI Backend
======================================
Provides 5 REST endpoints for file analysis, encryption, and decryption.

HTTPS note: Run behind a reverse proxy (nginx / Caddy) that terminates TLS,
or use uvicorn's --ssl-keyfile / --ssl-certfile flags with a real or self-signed
certificate (see README.md for instructions).

Hard rules enforced:
- File contents are NEVER logged — only metadata is recorded.
- All file bytes in request and response bodies travel as base64 strings.
- In-memory operation log (no database); capped at 50 entries (FIFO).
"""

from __future__ import annotations

import base64
import logging
import sys
import tempfile
import time
from collections import deque
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Deque, Dict, List

import uvicorn
from fastapi import FastAPI, File, Form, HTTPException, UploadFile, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

# ---------------------------------------------------------------------------
# Logging — output to stdout; never log file contents
# ---------------------------------------------------------------------------
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s  %(levelname)-8s  %(name)s  %(message)s",
    stream=sys.stdout,
)
log = logging.getLogger("cryptoguard")

# ---------------------------------------------------------------------------
# Package imports
# ---------------------------------------------------------------------------
# Ensure backend/src is on the path when running `python main.py` or
# `uvicorn main:app` from backend/
_BACKEND_DIR = Path(__file__).resolve().parent
_SRC_DIR = _BACKEND_DIR / "src"
if str(_SRC_DIR) not in sys.path:
    sys.path.insert(0, str(_BACKEND_DIR))

from src.ai.feature_extractor import extract_features          # noqa: E402
from src.ai.classifier import classify                          # noqa: E402
from src.encryption.adaptive_engine import encrypt, decrypt    # noqa: E402
from src.encryption.rsa_handler import generate_keypair        # noqa: E402

# ---------------------------------------------------------------------------
# In-memory operation log
# ---------------------------------------------------------------------------
_MAX_HISTORY = 50
_history: Deque[Dict[str, Any]] = deque(maxlen=_MAX_HISTORY)

# ---------------------------------------------------------------------------
# Performance counters
# ---------------------------------------------------------------------------
_stats: Dict[str, Any] = {
    "total_encrypted": 0,
    "total_decrypted": 0,
    "encrypt_times_ms": [],   # kept unbounded for avg; cleared on server restart
    "decrypt_times_ms": [],
    "by_sensitivity": {
        "LOW":    {"encrypted": 0, "decrypted": 0},
        "MEDIUM": {"encrypted": 0, "decrypted": 0},
        "HIGH":   {"encrypted": 0, "decrypted": 0},
    },
}

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _log_operation(
    *,
    filename: str,
    operation: str,       # "analyze" | "encrypt" | "decrypt"
    algorithm: str,
    sensitivity: str,
    time_ms: float,
) -> None:
    """Append a metadata-only entry to the in-memory history log."""
    entry: Dict[str, Any] = {
        "filename": filename,
        "operation": operation,
        "algorithm": algorithm,
        "sensitivity": sensitivity,
        "time_ms": time_ms,
        "timestamp": datetime.now(tz=timezone.utc).isoformat(),
    }
    _history.append(entry)
    # HARD RULE: Never log file contents — only metadata fields above.
    log.info(
        "op=%s file=%r algorithm=%s sensitivity=%s time_ms=%.1f",
        operation, filename, algorithm, sensitivity, time_ms,
    )


def _safe_filename(upload: UploadFile) -> str:
    """Return a safe display name for the uploaded file."""
    return Path(upload.filename or "unnamed").name


async def _read_upload(upload: UploadFile) -> bytes:
    """Read and return all bytes from an UploadFile."""
    return await upload.read()


def _extract_features_from_bytes(data: bytes) -> Dict[str, float]:
    """
    Write bytes to a temp file and call extract_features(path).
    extract_features() requires a file path (by design — it reads the file
    itself to guarantee byte-level purity).
    """
    with tempfile.NamedTemporaryFile(delete=False, suffix=".bin") as tmp:
        tmp.write(data)
        tmp_path = Path(tmp.name)
    try:
        features = extract_features(tmp_path)
    finally:
        tmp_path.unlink(missing_ok=True)
    return features


# ---------------------------------------------------------------------------
# FastAPI app
# ---------------------------------------------------------------------------
app = FastAPI(
    title="CryptoGuard API",
    description=(
        "Adaptive AI-driven file encryption service. "
        "All file payloads are transmitted as base64-encoded strings. "
        "HTTPS is required in production — see README.md."
    ),
    version="1.0.0",
    docs_url="/docs",
    redoc_url="/redoc",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],   # Tighten in production
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ---------------------------------------------------------------------------
# POST /analyze
# ---------------------------------------------------------------------------
@app.post(
    "/analyze",
    summary="Analyse a file's byte-level features and classify sensitivity",
    response_description="Feature vector and AI sensitivity classification",
)
async def analyze_file(file: UploadFile = File(...)):
    """
    Accept a multipart file upload.

    1. Extract byte-level features (entropy, byte_variance, structural_score).
    2. Classify sensitivity with the RandomForest classifier.
    3. Return features + classification.

    **File contents are never logged.**
    """
    filename = _safe_filename(file)
    t_start = time.perf_counter()

    try:
        data = await _read_upload(file)
        if not data:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Uploaded file is empty.",
            )

        features = _extract_features_from_bytes(data)
        sensitivity = classify(features)

        t_ms = round((time.perf_counter() - t_start) * 1000, 3)

        # algorithm field for /analyze: the algorithm *that would be chosen*
        _alg_map = {
            "LOW":    "AES-128-CBC",
            "MEDIUM": "AES-128-GCM",
            "HIGH":   "AES-256-GCM",
        }
        _key_map = {"LOW": 128, "MEDIUM": 128, "HIGH": 256}
        algorithm = _alg_map[sensitivity]

        _log_operation(
            filename=filename,
            operation="analyze",
            algorithm=algorithm,
            sensitivity=sensitivity,
            time_ms=t_ms,
        )

        return JSONResponse(
            content={
                "sensitivity":      sensitivity,
                "entropy":          round(features["entropy"], 6),
                # byte_variance is np.var(byte_fractions); max theoretical value
                # for a 256-bin distribution is 0.25.  Normalise to 0-1 so the
                # mobile AnalysisBar fills proportionally.
                "byte_variance":    round(min(features["byte_variance"] / 0.25, 1.0), 6),
                "structural_score": round(features["structural_score"], 6),
                "algorithm":        algorithm,
                "key_size":         _key_map[sensitivity],
            }
        )

    except HTTPException:
        raise
    except Exception as exc:  # noqa: BLE001
        log.exception("analyze failed for file=%r", filename)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Analysis failed: {exc}",
        ) from exc


# ---------------------------------------------------------------------------
# POST /encrypt
# ---------------------------------------------------------------------------
@app.post(
    "/encrypt",
    summary="Encrypt a file with adaptive AI-selected algorithm",
    response_description="Base64-encoded encrypted bundle + metadata",
)
async def encrypt_file_endpoint(
    file: UploadFile = File(...),
    public_key: str = Form(..., description="PEM-encoded RSA public key (≥2048 bits)"),
):
    """
    Accept a multipart file upload and a PEM public key.

    1. Classify file sensitivity from raw bytes.
    2. Select AES mode + key size (LOW→AES-128-CBC, MEDIUM→AES-128-GCM, HIGH→AES-256-GCM).
    3. Hybrid-encrypt (RSA-OAEP session key + AES ciphertext).
    4. Return the encrypted bundle as base64 + metadata.

    **File contents are never logged.**
    """
    filename = _safe_filename(file)

    try:
        data = await _read_upload(file)
        if not data:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Uploaded file is empty.",
            )
        if not public_key.strip():
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="public_key field is required and must not be empty.",
            )

        enc_bytes, meta = encrypt(data, public_key.strip())

        enc_b64 = base64.b64encode(enc_bytes).decode("ascii")

        # Update stats
        sensitivity = meta["sensitivity"]
        _stats["total_encrypted"] += 1
        _stats["encrypt_times_ms"].append(meta["time_ms"])
        if sensitivity in _stats["by_sensitivity"]:
            _stats["by_sensitivity"][sensitivity]["encrypted"] += 1

        _log_operation(
            filename=filename,
            operation="encrypt",
            algorithm=meta["algorithm"],
            sensitivity=sensitivity,
            time_ms=meta["time_ms"],
        )

        return JSONResponse(
            content={
                "enc_file_b64": enc_b64,
                "metadata": {
                    "sensitivity": sensitivity,
                    "algorithm":   meta["algorithm"],
                    "time_ms":     meta["time_ms"],
                },
            }
        )

    except HTTPException:
        raise
    except Exception as exc:  # noqa: BLE001
        log.exception("encrypt failed for file=%r", filename)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Encryption failed: {exc}",
        ) from exc


# ---------------------------------------------------------------------------
# POST /decrypt
# ---------------------------------------------------------------------------
@app.post(
    "/decrypt",
    summary="Decrypt an encrypted bundle produced by /encrypt",
    response_description="Base64-encoded plaintext + metadata",
)
async def decrypt_file_endpoint(
    file: UploadFile = File(..., description="Encrypted bundle file (.enc)"),
    private_key: str = Form(..., description="PEM-encoded RSA private key"),
):
    """
    Accept a multipart encrypted file upload and a PEM private key.

    1. Hybrid-decrypt the bundle (RSA-OAEP unwrap + AES decrypt).
    2. Verify GCM authentication tag (for GCM modes); flag integrity failure.
    3. Return decrypted bytes as base64 + metadata.

    **File contents are never logged.**
    """
    filename = _safe_filename(file)

    try:
        enc_data = await _read_upload(file)
        if not enc_data:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Uploaded file is empty.",
            )
        if not private_key.strip():
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="private_key field is required and must not be empty.",
            )

        file_bytes, meta = decrypt(enc_data, private_key.strip())

        file_b64 = base64.b64encode(file_bytes).decode("ascii") if file_bytes else ""

        # Update stats
        _stats["total_decrypted"] += 1
        _stats["decrypt_times_ms"].append(meta["time_ms"])
        # sensitivity is UNKNOWN on decrypt; skip by_sensitivity bucketing

        _log_operation(
            filename=filename,
            operation="decrypt",
            algorithm=meta["algorithm"],
            sensitivity=meta.get("sensitivity", "UNKNOWN"),
            time_ms=meta["time_ms"],
        )

        return JSONResponse(
            content={
                "file_b64": file_b64,
                "metadata": {
                    "algorithm":    meta["algorithm"],
                    "time_ms":      meta["time_ms"],
                    "integrity_ok": meta["integrity_ok"],
                },
            }
        )

    except HTTPException:
        raise
    except Exception as exc:  # noqa: BLE001
        log.exception("decrypt failed for file=%r", filename)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Decryption failed: {exc}",
        ) from exc


# ---------------------------------------------------------------------------
# GET /history
# ---------------------------------------------------------------------------
@app.get(
    "/history",
    summary="Return the last 50 logged operations (metadata only)",
    response_description="List of operation log entries",
)
async def get_history() -> JSONResponse:
    """
    Return the last 50 operations in reverse-chronological order
    (most recent first).

    Each entry contains:
      - filename, operation, algorithm, sensitivity, time_ms, timestamp

    **File contents are never stored or returned here.**
    """
    entries: List[Dict[str, Any]] = list(reversed(list(_history)))
    return JSONResponse(content=entries)


# ---------------------------------------------------------------------------
# POST /generate-keys
# ---------------------------------------------------------------------------
@app.post(
    "/generate-keys",
    summary="Generate a fresh RSA-2048 keypair",
    response_description="PEM-encoded public and private RSA keys",
)
async def generate_keys_endpoint() -> JSONResponse:
    """
    Generate a fresh RSA-2048 keypair and return both keys as PEM strings.

    The private key should be stored in the mobile device's secure enclave
    (expo-secure-store) immediately and NEVER transmitted again.
    """
    try:
        pub_pem, priv_pem = generate_keypair()
        return JSONResponse(
            content={
                "public_key":  pub_pem,
                "private_key": priv_pem,
            }
        )
    except Exception as exc:  # noqa: BLE001
        log.exception("generate-keys failed")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Key generation failed: {exc}",
        ) from exc


# ---------------------------------------------------------------------------
# GET /performance
# ---------------------------------------------------------------------------
@app.get(
    "/performance",
    summary="Return aggregate performance statistics",
    response_description="Encryption / decryption counters and timing averages",
)
async def get_performance() -> JSONResponse:
    """
    Return aggregate counters and timing averages since server start.

    Response shape:
    ```json
    {
      "total_encrypted":  <int>,
      "total_decrypted":  <int>,
      "avg_encrypt_ms":   <float>,
      "avg_decrypt_ms":   <float>,
      "by_sensitivity": {
        "LOW":    {"encrypted": <int>, "decrypted": <int>},
        "MEDIUM": {"encrypted": <int>, "decrypted": <int>},
        "HIGH":   {"encrypted": <int>, "decrypted": <int>}
      }
    }
    ```
    """
    enc_times = _stats["encrypt_times_ms"]
    dec_times = _stats["decrypt_times_ms"]

    avg_encrypt_ms = round(sum(enc_times) / len(enc_times), 3) if enc_times else 0.0
    avg_decrypt_ms = round(sum(dec_times) / len(dec_times), 3) if dec_times else 0.0

    return JSONResponse(
        content={
            "total_encrypted": _stats["total_encrypted"],
            "total_decrypted": _stats["total_decrypted"],
            "avg_encrypt_ms":  avg_encrypt_ms,
            "avg_decrypt_ms":  avg_decrypt_ms,
            "by_sensitivity":  _stats["by_sensitivity"],
        }
    )


# ---------------------------------------------------------------------------
# Health check (bonus — useful for docker / k8s probes)
# ---------------------------------------------------------------------------
@app.get("/health", include_in_schema=False)
async def health() -> JSONResponse:
    return JSONResponse(content={"status": "ok"})


# ---------------------------------------------------------------------------
# Entry point for `python main.py`
# ---------------------------------------------------------------------------
if __name__ == "__main__":
    # For HTTPS, add:
    #   ssl_keyfile="key.pem",
    #   ssl_certfile="cert.pem",
    # See README.md for certificate generation instructions.
    uvicorn.run(
        "main:app",
        host="0.0.0.0",
        port=8000,
        reload=False,
        log_level="info",
    )
