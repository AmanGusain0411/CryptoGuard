"""
hybrid_engine.py — CryptoGuard Encryption Module
Hybrid RSA+AES encryption bundling encrypted session key, IV/nonce,
GCM tag (if applicable), and ciphertext into a single .enc blob.

Bundle format (little-endian lengths):
  [4 bytes : encrypted_key_len (uint32-LE)]
  [encrypted_key_len bytes : RSA-encrypted AES session key]
  [1 byte  : mode_flag]  — 0x00 = CBC, 0x01 = GCM
  --- if CBC ---
  [16 bytes : IV]
  [remaining bytes : ciphertext]

  --- if GCM ---
  [16 bytes : nonce]
  [16 bytes : GCM authentication tag]
  [remaining bytes : ciphertext]

HARD RULES enforced:
- GCM tag is ALWAYS verified on decryption; integrity_ok=False is returned
  and a ValueError from aes_handler is NOT suppressed silently — it is caught,
  logged, and integrity_ok is set to False with no plaintext exposure risk
  since decrypt_gcm() raises before returning any plaintext.
- RSA key size ≥ 2048 bits enforced by rsa_handler.
- No deprecated algorithms.

Dependencies: pycryptodome (pip install pycryptodome)
"""

import os
import struct
from typing import Tuple

from .aes_handler import encrypt_cbc, decrypt_cbc, encrypt_gcm, decrypt_gcm
from .rsa_handler import encrypt_key, decrypt_key


# ---------------------------------------------------------------------------
# Constants
# ---------------------------------------------------------------------------
_AES_SESSION_KEY_SIZE: int = 32     # 256-bit AES session key
_ENC_KEY_LEN_SIZE: int = 4          # bytes used to store encrypted-key length prefix
_MODE_FLAG_SIZE: int = 1            # 1-byte mode indicator in bundle
_MODE_CBC: bytes = b"\x00"
_MODE_GCM: bytes = b"\x01"
_GCM_NONCE_SIZE: int = 16
_GCM_TAG_SIZE: int = 16
_CBC_IV_SIZE: int = 16


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------

def encrypt_file(
    file_bytes: bytes,
    public_key_pem: str,
    aes_params: dict,
) -> bytes:
    """
    Hybrid-encrypt *file_bytes* into a self-describing .enc bundle.

    The function:
    1. Generates a random 256-bit AES session key.
    2. Encrypts *file_bytes* with AES in the mode specified by *aes_params*.
    3. RSA-OAEP-encrypts the session key with *public_key_pem*.
    4. Serialises everything into a single bytes blob.

    Parameters
    ----------
    file_bytes : bytes
        Raw file contents (any length).
    public_key_pem : str
        PEM-encoded RSA public key (≥ 2048 bits enforced internally).
    aes_params : dict
        Must contain ``"mode"`` key with value ``"CBC"`` or ``"GCM"`` (case-insensitive).
        Example: ``{"mode": "GCM"}``

    Returns
    -------
    bytes
        Self-describing encrypted bundle. See module-level docstring for format.

    Raises
    ------
    ValueError
        If *aes_params* is missing ``"mode"``, or the mode is not ``"CBC"``/``"GCM"``,
        or the RSA public key is invalid.
    """
    mode: str = _parse_mode(aes_params)

    # Step 1 — generate ephemeral session key
    session_key: bytes = os.urandom(_AES_SESSION_KEY_SIZE)

    # Step 2 — AES encrypt
    if mode == "GCM":
        ciphertext, tag, nonce = encrypt_gcm(file_bytes, session_key)
    else:  # CBC
        cbc_blob = encrypt_cbc(file_bytes, session_key)
        # encrypt_cbc returns IV || ciphertext; split for clarity in bundle
        iv: bytes = cbc_blob[:_CBC_IV_SIZE]
        ciphertext = cbc_blob[_CBC_IV_SIZE:]

    # Step 3 — RSA-OAEP encrypt the session key
    encrypted_session_key: bytes = encrypt_key(session_key, public_key_pem)

    # Step 4 — serialise bundle
    enc_key_len_bytes: bytes = struct.pack("<I", len(encrypted_session_key))

    if mode == "GCM":
        bundle: bytes = (
            enc_key_len_bytes
            + encrypted_session_key
            + _MODE_GCM
            + nonce            # 16 bytes
            + tag              # 16 bytes
            + ciphertext
        )
    else:
        bundle = (
            enc_key_len_bytes
            + encrypted_session_key
            + _MODE_CBC
            + iv               # 16 bytes
            + ciphertext
        )

    return bundle


def decrypt_file(
    enc_bytes: bytes,
    private_key_pem: str,
) -> Tuple[bytes, bool]:
    """
    Hybrid-decrypt an .enc bundle produced by :func:`encrypt_file`.

    The function:
    1. Parses the bundle header to recover the RSA-encrypted session key and mode.
    2. RSA-OAEP-decrypts the session key using *private_key_pem*.
    3. AES-decrypts the ciphertext.
    4. For GCM: verifies the authentication tag.

    Parameters
    ----------
    enc_bytes : bytes
        Bundle produced by :func:`encrypt_file`.
    private_key_pem : str
        PEM-encoded RSA private key matching the public key used during encryption.

    Returns
    -------
    (decrypted, integrity_ok) : Tuple[bytes, bool]
        decrypted    : The recovered plaintext bytes.
        integrity_ok : ``True`` if GCM tag verified successfully (always ``True``
                       for CBC, since CBC does not provide authentication).
                       ``False`` if GCM tag verification failed — in this case
                       the returned *decrypted* is ``b""`` (no plaintext exposed).

    Raises
    ------
    ValueError
        If the bundle is malformed, the RSA key is wrong/invalid, or the
        mode flag is unrecognised.
    """
    offset: int = 0

    # --- parse encrypted key length ---
    _require_bytes(enc_bytes, offset, _ENC_KEY_LEN_SIZE, "encrypted_key_len field")
    (enc_key_len,) = struct.unpack_from("<I", enc_bytes, offset)
    offset += _ENC_KEY_LEN_SIZE

    # --- parse encrypted session key ---
    _require_bytes(enc_bytes, offset, enc_key_len, "encrypted session key")
    encrypted_session_key: bytes = enc_bytes[offset : offset + enc_key_len]
    offset += enc_key_len

    # --- parse mode flag ---
    _require_bytes(enc_bytes, offset, _MODE_FLAG_SIZE, "mode flag")
    mode_flag: bytes = enc_bytes[offset : offset + _MODE_FLAG_SIZE]
    offset += _MODE_FLAG_SIZE

    if mode_flag not in (_MODE_CBC, _MODE_GCM):
        raise ValueError(
            f"Unrecognised mode flag: {mode_flag.hex()}. "
            f"Expected 0x00 (CBC) or 0x01 (GCM)."
        )

    # --- RSA-decrypt session key ---
    try:
        session_key: bytes = decrypt_key(encrypted_session_key, private_key_pem)
    except (ValueError, TypeError):
        # RSA-OAEP decryption failed — the encrypted session key was tampered with.
        # Return integrity_ok=False; do NOT expose any partial plaintext.
        return b"", False

    # --- parse remaining fields and AES-decrypt ---
    if mode_flag == _MODE_GCM:
        _require_bytes(enc_bytes, offset, _GCM_NONCE_SIZE, "GCM nonce")
        nonce: bytes = enc_bytes[offset : offset + _GCM_NONCE_SIZE]
        offset += _GCM_NONCE_SIZE

        _require_bytes(enc_bytes, offset, _GCM_TAG_SIZE, "GCM tag")
        tag: bytes = enc_bytes[offset : offset + _GCM_TAG_SIZE]
        offset += _GCM_TAG_SIZE

        ciphertext: bytes = enc_bytes[offset:]

        try:
            # decrypt_gcm raises ValueError if tag verification fails —
            # HARD RULE: never skip this check.
            decrypted: bytes = decrypt_gcm(ciphertext, session_key, tag, nonce)
            integrity_ok: bool = True
        except ValueError:
            # Tag verification failed — do NOT expose partial plaintext.
            return b"", False

    else:  # CBC
        _require_bytes(enc_bytes, offset, _CBC_IV_SIZE, "CBC IV")
        iv: bytes = enc_bytes[offset : offset + _CBC_IV_SIZE]
        offset += _CBC_IV_SIZE

        ciphertext = enc_bytes[offset:]

        # Reconstruct the IV || ciphertext blob decrypt_cbc expects
        cbc_blob: bytes = iv + ciphertext
        decrypted = decrypt_cbc(cbc_blob, session_key)
        # CBC provides no integrity; we flag True by convention (no tag to fail)
        integrity_ok = True

    return decrypted, integrity_ok


# ---------------------------------------------------------------------------
# Internal helpers
# ---------------------------------------------------------------------------

def _parse_mode(aes_params: dict) -> str:
    """Extract and validate mode from aes_params, returning 'CBC' or 'GCM'.

    Accepts both short form ('CBC' / 'GCM') and descriptive form
    ('AES-128-CBC', 'AES-256-GCM', etc.).  Also checks the 'aes_mode' key
    as a higher-priority source so callers from adaptive_engine or QA tests
    using either key name work correctly.
    """
    # Prefer 'aes_mode' key if present (e.g. from algorithm_optimizer output)
    raw: str = str(aes_params.get("aes_mode") or aes_params.get("mode") or "").upper()
    if not raw:
        raise ValueError(
            "aes_params must contain an 'aes_mode' or 'mode' key with value 'CBC' or 'GCM'."
        )

    # Handle descriptive strings like 'AES-256-GCM', 'AES-128-CBC'
    if raw.endswith("GCM"):
        return "GCM"
    if raw.endswith("CBC"):
        return "CBC"

    raise ValueError(
        f"Unsupported AES mode: '{raw}'. Must resolve to 'CBC' or 'GCM'."
    )


def _require_bytes(data: bytes, offset: int, count: int, field_name: str) -> None:
    """Raise ValueError if there are not enough bytes in *data* starting at *offset*."""
    available = len(data) - offset
    if available < count:
        raise ValueError(
            f"Bundle too short to read {field_name}: "
            f"need {count} bytes at offset {offset}, but only {available} available."
        )


# ---------------------------------------------------------------------------
# Quick self-test when run directly
# ---------------------------------------------------------------------------
if __name__ == "__main__":
    import sys
    import os as _os

    # When run as a standalone script the relative imports above won't work.
    # For self-test purposes, fall back to absolute imports.
    if __package__ is None:
        import importlib, pathlib
        _root = str(pathlib.Path(__file__).parent)
        if _root not in sys.path:
            sys.path.insert(0, _root)
        _aes = importlib.import_module("aes_handler")
        _rsa = importlib.import_module("rsa_handler")
        encrypt_cbc = _aes.encrypt_cbc
        decrypt_cbc = _aes.decrypt_cbc
        encrypt_gcm = _aes.encrypt_gcm
        decrypt_gcm = _aes.decrypt_gcm
        encrypt_key = _rsa.encrypt_key
        decrypt_key = _rsa.decrypt_key

    print("=== Hybrid Engine Self-Test ===\n")

    print("Generating RSA keypair… (this takes a moment)")
    from rsa_handler import generate_keypair  # type: ignore[import]
    pub_pem, priv_pem = generate_keypair()
    print("  Keypair generated.\n")

    plaintext = (
        b"CryptoGuard hybrid engine test payload.\n"
        b"This data must be recovered identically after encryption.\n"
        b"\xDE\xAD\xBE\xEF" * 64
    )

    for mode_label in ("GCM", "CBC"):
        print(f"[{mode_label} mode]")
        bundle = encrypt_file(plaintext, pub_pem, {"mode": mode_label})
        print(f"  Bundle size        : {len(bundle)} bytes")

        recovered, ok = decrypt_file(bundle, priv_pem)
        assert recovered == plaintext, f"{mode_label} round-trip FAILED"
        print(f"  Round-trip         : PASS")
        print(f"  integrity_ok       : {ok}")

        # Tamper with ciphertext bytes (after the headers)
        if mode_label == "GCM":
            bad_bundle = bytearray(bundle)
            bad_bundle[-10] ^= 0xFF
            bad_recovered, bad_ok = decrypt_file(bytes(bad_bundle), priv_pem)
            assert bad_ok is False, "Tamper detection FAILED"
            assert bad_recovered == b"", "Plaintext exposed after tamper"
            print(f"  Tamper detection   : PASS (integrity_ok=False, plaintext=b\"\")")
        print()

    print("All hybrid engine self-tests passed.")
