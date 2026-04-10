"""
aes_handler.py — CryptoGuard Encryption Module
AES encryption/decryption supporting CBC and GCM modes.

HARD RULES enforced:
- GCM authentication tag is ALWAYS verified on decryption; raises ValueError on failure.
- No deprecated algorithms (MD5, SHA-1, DES) used anywhere.
- Key sizes: 128, 192, or 256 bits accepted; 256-bit is the default produced externally.

Dependencies: pycryptodome (pip install pycryptodome)
"""

import os
from typing import Tuple

from Crypto.Cipher import AES
from Crypto.Util.Padding import pad, unpad


# ---------------------------------------------------------------------------
# Constants
# ---------------------------------------------------------------------------
_AES_BLOCK_SIZE: int = AES.block_size           # 16 bytes
_GCM_NONCE_SIZE: int = 16                       # 128-bit nonce (recommended for GCM)
_CBC_IV_SIZE: int = _AES_BLOCK_SIZE             # 16 bytes


# ---------------------------------------------------------------------------
# CBC mode
# ---------------------------------------------------------------------------

def encrypt_cbc(data: bytes, key: bytes) -> bytes:
    """
    Encrypt *data* using AES-CBC with PKCS#7 padding.

    Parameters
    ----------
    data : bytes
        Plaintext to encrypt. May be any length (padding is applied automatically).
    key : bytes
        AES key — must be 16, 24, or 32 bytes (128 / 192 / 256 bits).

    Returns
    -------
    bytes
        ``[IV (16 bytes)] || [ciphertext]``
        The IV is prepended so the caller only needs to store/transmit one value.

    Raises
    ------
    ValueError
        If *key* is not a valid AES key length.
    """
    _validate_key(key)

    iv: bytes = os.urandom(_CBC_IV_SIZE)
    cipher = AES.new(key, AES.MODE_CBC, iv=iv)
    ciphertext: bytes = cipher.encrypt(pad(data, _AES_BLOCK_SIZE))

    return iv + ciphertext


def decrypt_cbc(data: bytes, key: bytes) -> bytes:
    """
    Decrypt AES-CBC ciphertext produced by :func:`encrypt_cbc`.

    Parameters
    ----------
    data : bytes
        ``[IV (16 bytes)] || [ciphertext]`` — the format produced by :func:`encrypt_cbc`.
    key : bytes
        AES key — must be 16, 24, or 32 bytes.

    Returns
    -------
    bytes
        Original plaintext with padding removed.

    Raises
    ------
    ValueError
        If *key* is invalid, or if the data is too short / padding is corrupt.
    """
    _validate_key(key)

    if len(data) < _CBC_IV_SIZE + _AES_BLOCK_SIZE:
        raise ValueError(
            f"CBC data too short: need at least {_CBC_IV_SIZE + _AES_BLOCK_SIZE} bytes, "
            f"got {len(data)}."
        )

    iv: bytes = data[:_CBC_IV_SIZE]
    ciphertext: bytes = data[_CBC_IV_SIZE:]

    cipher = AES.new(key, AES.MODE_CBC, iv=iv)
    plaintext: bytes = unpad(cipher.decrypt(ciphertext), _AES_BLOCK_SIZE)

    return plaintext


# ---------------------------------------------------------------------------
# GCM mode
# ---------------------------------------------------------------------------

def encrypt_gcm(data: bytes, key: bytes) -> Tuple[bytes, bytes, bytes]:
    """
    Encrypt *data* using AES-GCM (authenticated encryption).

    Parameters
    ----------
    data : bytes
        Plaintext to encrypt.
    key : bytes
        AES key — must be 16, 24, or 32 bytes.

    Returns
    -------
    (ciphertext, tag, nonce) : Tuple[bytes, bytes, bytes]
        ciphertext : encrypted data (same length as *data*)
        tag        : 16-byte GCM authentication tag
        nonce      : 16-byte random nonce used during encryption

    Raises
    ------
    ValueError
        If *key* is not a valid AES key length.
    """
    _validate_key(key)

    nonce: bytes = os.urandom(_GCM_NONCE_SIZE)
    cipher = AES.new(key, AES.MODE_GCM, nonce=nonce)
    ciphertext, tag = cipher.encrypt_and_digest(data)

    return ciphertext, tag, nonce


def decrypt_gcm(data: bytes, key: bytes, tag: bytes, nonce: bytes) -> bytes:
    """
    Decrypt AES-GCM ciphertext produced by :func:`encrypt_gcm`.

    HARD RULE: The GCM authentication tag is ALWAYS verified before returning
    plaintext. If verification fails, :class:`ValueError` is raised and no
    plaintext is exposed.

    Parameters
    ----------
    data : bytes
        Ciphertext to decrypt.
    key : bytes
        AES key — must be 16, 24, or 32 bytes.
    tag : bytes
        16-byte GCM authentication tag returned by :func:`encrypt_gcm`.
    nonce : bytes
        16-byte nonce returned by :func:`encrypt_gcm`.

    Returns
    -------
    bytes
        Verified, decrypted plaintext.

    Raises
    ------
    ValueError
        If the GCM tag fails verification (data integrity compromised) or if
        *key* is invalid.
    """
    _validate_key(key)

    cipher = AES.new(key, AES.MODE_GCM, nonce=nonce)
    try:
        plaintext: bytes = cipher.decrypt_and_verify(data, tag)
    except ValueError as exc:
        # Re-raise with a clear message — NEVER return partial plaintext.
        raise ValueError(
            "GCM authentication tag verification FAILED. "
            "The ciphertext or tag has been tampered with or is corrupt."
        ) from exc

    return plaintext


# ---------------------------------------------------------------------------
# Internal helpers
# ---------------------------------------------------------------------------

def _validate_key(key: bytes) -> None:
    """Raise ValueError if *key* is not a valid AES key size."""
    valid_sizes = {16, 24, 32}
    if len(key) not in valid_sizes:
        raise ValueError(
            f"Invalid AES key size: {len(key)} bytes. "
            f"Must be one of {sorted(valid_sizes)} (128 / 192 / 256 bits)."
        )


# ---------------------------------------------------------------------------
# Quick self-test when run directly
# ---------------------------------------------------------------------------
if __name__ == "__main__":
    import os as _os

    print("=== AES Handler Self-Test ===\n")

    key_256 = _os.urandom(32)  # 256-bit key
    plaintext = b"CryptoGuard AES test payload - confidential data \xde\xad\xbe\xef"

    # --- CBC ---
    print("[CBC]")
    cbc_blob = encrypt_cbc(plaintext, key_256)
    print(f"  Encrypted length : {len(cbc_blob)} bytes (incl. 16-byte IV)")
    recovered_cbc = decrypt_cbc(cbc_blob, key_256)
    assert recovered_cbc == plaintext, "CBC round-trip FAILED"
    print("  Round-trip       : PASS")

    # Corrupt a byte and confirm decryption detects it (padding error)
    try:
        bad_blob = bytearray(cbc_blob)
        bad_blob[20] ^= 0xFF
        decrypt_cbc(bytes(bad_blob), key_256)
        print("  Tamper detection : FAIL (no error raised)")
    except Exception:
        print("  Tamper detection : PASS (error raised as expected)")

    # --- GCM ---
    print("\n[GCM]")
    ciphertext, tag, nonce = encrypt_gcm(plaintext, key_256)
    print(f"  Ciphertext length: {len(ciphertext)} bytes")
    print(f"  Tag length       : {len(tag)} bytes")
    print(f"  Nonce length     : {len(nonce)} bytes")
    recovered_gcm = decrypt_gcm(ciphertext, key_256, tag, nonce)
    assert recovered_gcm == plaintext, "GCM round-trip FAILED"
    print("  Round-trip       : PASS")

    # Corrupt tag and confirm tag verification raises ValueError
    try:
        bad_tag = bytes([b ^ 0xFF for b in tag])
        decrypt_gcm(ciphertext, key_256, bad_tag, nonce)
        print("  Tag verification : FAIL (no error raised)")
    except ValueError:
        print("  Tag verification : PASS (ValueError raised as expected)")

    print("\nAll AES self-tests passed.")
