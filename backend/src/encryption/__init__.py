"""
encryption — CryptoGuard encryption module.

Public surface:
  aes_handler     — AES-CBC and AES-GCM primitives
  rsa_handler     — RSA-2048 keypair generation and session key wrapping
  hybrid_engine   — RSA+AES hybrid encryption / decryption bundles
  adaptive_engine — Full AI-driven adaptive pipeline (classify → select → encrypt)
"""

from .aes_handler import encrypt_cbc, decrypt_cbc, encrypt_gcm, decrypt_gcm
from .rsa_handler import generate_keypair, encrypt_key, decrypt_key
from .hybrid_engine import encrypt_file, decrypt_file
from .adaptive_engine import encrypt, decrypt

__all__ = [
    # AES primitives
    "encrypt_cbc",
    "decrypt_cbc",
    "encrypt_gcm",
    "decrypt_gcm",
    # RSA key management
    "generate_keypair",
    "encrypt_key",
    "decrypt_key",
    # Hybrid engine
    "encrypt_file",
    "decrypt_file",
    # Adaptive pipeline
    "encrypt",
    "decrypt",
]
