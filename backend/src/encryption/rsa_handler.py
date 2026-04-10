"""
rsa_handler.py — CryptoGuard Encryption Module
RSA key generation and session key encryption/decryption using OAEP padding.

HARD RULES enforced:
- RSA key size is 2048 bits minimum (default: 2048).
- OAEP padding (PKCS1_OAEP) with SHA-256 is used — no PKCS#1 v1.5 padding.
- No deprecated algorithms (MD5, SHA-1 as primary digest for OAEP here; SHA-256 used).

Dependencies: pycryptodome (pip install pycryptodome)
"""

from typing import Tuple

from Crypto.PublicKey import RSA
from Crypto.Cipher import PKCS1_OAEP
from Crypto.Hash import SHA256


# ---------------------------------------------------------------------------
# Constants
# ---------------------------------------------------------------------------
_RSA_KEY_SIZE_BITS: int = 2048      # HARD RULE: minimum 2048 bits
_OAEP_HASH = SHA256                 # SHA-256 for OAEP — never SHA-1


# ---------------------------------------------------------------------------
# Key generation
# ---------------------------------------------------------------------------

def generate_keypair(key_size: int = _RSA_KEY_SIZE_BITS) -> Tuple[str, str]:
    """
    Generate a new RSA keypair.

    Parameters
    ----------
    key_size : int
        Bit length of the RSA modulus. Must be ≥ 2048. Default is 2048.

    Returns
    -------
    (public_key_pem, private_key_pem) : Tuple[str, str]
        Both keys are PEM-encoded strings.

    Raises
    ------
    ValueError
        If *key_size* is below 2048 (per HARD RULE: no RSA < 2048 bits).
    """
    if key_size < _RSA_KEY_SIZE_BITS:
        raise ValueError(
            f"RSA key size must be ≥ {_RSA_KEY_SIZE_BITS} bits (HARD RULE). "
            f"Got {key_size} bits."
        )

    key = RSA.generate(key_size)

    private_key_pem: str = key.export_key(format="PEM").decode("utf-8")
    public_key_pem: str = key.publickey().export_key(format="PEM").decode("utf-8")

    return public_key_pem, private_key_pem


# ---------------------------------------------------------------------------
# Session key encryption / decryption
# ---------------------------------------------------------------------------

def encrypt_key(session_key: bytes, public_key_pem: str) -> bytes:
    """
    Encrypt a session key with an RSA public key using OAEP padding.

    This is the standard approach for hybrid encryption: the (small) symmetric
    session key is RSA-encrypted, while bulk data is AES-encrypted with that key.

    Parameters
    ----------
    session_key : bytes
        The symmetric key to protect (e.g., 16 / 24 / 32 bytes for AES).
    public_key_pem : str
        PEM-encoded RSA public key.

    Returns
    -------
    bytes
        RSA-encrypted session key (ciphertext length == key modulus size).

    Raises
    ------
    ValueError
        If *public_key_pem* cannot be parsed.
    OverflowError
        If *session_key* is too long for the key size and OAEP overhead.
        (For 2048-bit RSA with SHA-256 OAEP: max plaintext = 190 bytes.)
    """
    try:
        public_key = RSA.import_key(public_key_pem.encode("utf-8"))
    except (ValueError, IndexError, TypeError) as exc:
        raise ValueError(f"Failed to import RSA public key: {exc}") from exc

    cipher = PKCS1_OAEP.new(public_key, hashAlgo=_OAEP_HASH)
    encrypted_key: bytes = cipher.encrypt(session_key)

    return encrypted_key


def decrypt_key(encrypted_key: bytes, private_key_pem: str) -> bytes:
    """
    Decrypt an RSA-encrypted session key using the RSA private key.

    Parameters
    ----------
    encrypted_key : bytes
        RSA-OAEP ciphertext produced by :func:`encrypt_key`.
    private_key_pem : str
        PEM-encoded RSA private key.

    Returns
    -------
    bytes
        The original session key plaintext.

    Raises
    ------
    ValueError
        If *private_key_pem* cannot be parsed, or if OAEP decryption fails
        (e.g., wrong key, corrupted ciphertext).
    """
    try:
        private_key = RSA.import_key(private_key_pem.encode("utf-8"))
    except (ValueError, IndexError, TypeError) as exc:
        raise ValueError(f"Failed to import RSA private key: {exc}") from exc

    cipher = PKCS1_OAEP.new(private_key, hashAlgo=_OAEP_HASH)
    try:
        session_key: bytes = cipher.decrypt(encrypted_key)
    except (ValueError, TypeError) as exc:
        raise ValueError(
            f"RSA-OAEP decryption failed — wrong key or corrupted ciphertext: {exc}"
        ) from exc

    return session_key


# ---------------------------------------------------------------------------
# Quick self-test when run directly
# ---------------------------------------------------------------------------
if __name__ == "__main__":
    import os as _os

    print("=== RSA Handler Self-Test ===\n")

    print("Generating 2048-bit RSA keypair… (this takes a moment)")
    pub_pem, priv_pem = generate_keypair()
    print(f"  Public key  : {len(pub_pem)} characters (PEM)")
    print(f"  Private key : {len(priv_pem)} characters (PEM)")

    # Encrypt and decrypt a 32-byte AES session key
    session_key = _os.urandom(32)
    print(f"\nOriginal session key (hex): {session_key.hex()}")

    enc_key = encrypt_key(session_key, pub_pem)
    print(f"Encrypted key length      : {len(enc_key)} bytes")

    recovered_key = decrypt_key(enc_key, priv_pem)
    print(f"Recovered session key (hex): {recovered_key.hex()}")

    assert recovered_key == session_key, "RSA key round-trip FAILED"
    print("Round-trip : PASS")

    # Verify wrong key raises ValueError
    _, other_priv_pem = generate_keypair()
    try:
        decrypt_key(enc_key, other_priv_pem)
        print("Wrong-key test : FAIL (no error raised)")
    except ValueError:
        print("Wrong-key test : PASS (ValueError raised as expected)")

    # Verify sub-2048 key size is rejected
    try:
        generate_keypair(key_size=1024)
        print("Key-size guard : FAIL (1024-bit key was allowed)")
    except ValueError:
        print("Key-size guard : PASS (1024-bit key rejected as expected)")

    print("\nAll RSA self-tests passed.")
