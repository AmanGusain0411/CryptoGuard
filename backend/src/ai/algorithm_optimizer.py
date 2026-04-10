"""
algorithm_optimizer.py — CryptoGuard AI Module
Maps a sensitivity label to the optimal AES configuration for encryption.

Input : sensitivity string — "LOW", "MEDIUM", or "HIGH"
Output: dict with keys { mode, key_size, aes_mode }

Mapping (per CryptoGuard spec):
  LOW    → AES-128-CBC  | key_size=128 | aes_mode="CBC"
  MEDIUM → AES-128-GCM  | key_size=128 | aes_mode="GCM"
  HIGH   → AES-256-GCM  | key_size=256 | aes_mode="GCM"

HARD RULES enforced:
  - No deprecated crypto (MD5, SHA-1, DES, RSA < 2048 bits).
  - GCM authentication tag verification is required on decryption
    (callers MUST NOT skip the tag check — enforced via docstring contract).
  - Key sizes ≥ 128 bits in every code path.
"""

from __future__ import annotations

from typing import Dict, Literal

# Type aliases
SensitivityLabel = Literal["LOW", "MEDIUM", "HIGH"]
AESMode = Literal["CBC", "GCM"]

# ---------------------------------------------------------------------------
# Algorithm configuration table
# ---------------------------------------------------------------------------
# Rationale:
#   LOW    → AES-128-CBC : fastest, acceptable for non-sensitive data.
#             CBC is sufficient when authenticity is ensured by an outer layer
#             (e.g., HMAC-SHA-256).  AES-128 is still unbroken and fast.
#   MEDIUM → AES-128-GCM : authenticated encryption (AEAD).  GCM provides
#             both confidentiality and integrity/authenticity without needing
#             a separate HMAC.  128-bit key is adequate for most enterprise data.
#   HIGH   → AES-256-GCM : maximum key length with authenticated encryption.
#             Required for highly sensitive / regulated data (HIPAA, PCI-DSS,
#             export-controlled material).  256-bit key provides post-quantum
#             margin per NIST recommendations.
#
# HARD RULE: GCM callers MUST verify the authentication tag before accepting
#            decrypted plaintext.  A failed tag check → discard ciphertext.

_CONFIG_TABLE: Dict[str, Dict[str, object]] = {
    "LOW": {
        "mode": "AES-128-CBC",
        "key_size": 128,
        "aes_mode": "CBC",
    },
    "MEDIUM": {
        "mode": "AES-128-GCM",
        "key_size": 128,
        "aes_mode": "GCM",
    },
    "HIGH": {
        "mode": "AES-256-GCM",
        "key_size": 256,
        "aes_mode": "GCM",
    },
}

# Allowed labels — used for validation
_VALID_LABELS = frozenset(_CONFIG_TABLE.keys())


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------

def optimize(sensitivity: str) -> Dict[str, object]:
    """
    Return the optimal AES configuration for the given sensitivity level.

    Parameters
    ----------
    sensitivity : str
        One of "LOW", "MEDIUM", or "HIGH" (case-insensitive for robustness).

    Returns
    -------
    dict with keys:
        mode     : str  — human-readable algorithm string, e.g. "AES-256-GCM"
        key_size : int  — AES key length in bits (128 or 256)
        aes_mode : str  — cipher mode identifier ("CBC" or "GCM")

    Raises
    ------
    ValueError
        If `sensitivity` is not one of the three valid labels.

    GCM Contract (HARD RULE)
    ------------------------
    When aes_mode is "GCM", the caller is REQUIRED to:
      1. Generate a fresh 96-bit (12-byte) nonce for every encryption operation.
      2. Include the GCM authentication tag (128 bits) alongside the ciphertext.
      3. Verify the authentication tag *before* accepting any decrypted plaintext.
         A failed tag verification MUST result in immediate discard of ciphertext.
    Skipping tag verification voids the AEAD security guarantee.
    """
    normalised = sensitivity.strip().upper()

    if normalised not in _VALID_LABELS:
        raise ValueError(
            f"Invalid sensitivity label: {sensitivity!r}. "
            f"Must be one of: {sorted(_VALID_LABELS)}"
        )

    # Return a fresh copy so callers cannot mutate the config table
    config = dict(_CONFIG_TABLE[normalised])
    return config


# Alias so QA test scripts can call either name
get_algorithm_params = optimize


# ---------------------------------------------------------------------------
# Convenience helpers
# ---------------------------------------------------------------------------

def get_key_size(sensitivity: str) -> int:
    """Return only the key size (in bits) for the given sensitivity label."""
    return int(optimize(sensitivity)["key_size"])


def requires_authentication_tag(sensitivity: str) -> bool:
    """
    Return True if the selected cipher mode provides AEAD (GCM).
    Callers should use this to conditionally enforce tag verification.
    """
    return optimize(sensitivity)["aes_mode"] == "GCM"


def all_configurations() -> Dict[str, Dict[str, object]]:
    """Return a copy of the full configuration table (for inspection / UI)."""
    return {label: dict(cfg) for label, cfg in _CONFIG_TABLE.items()}


# ---------------------------------------------------------------------------
# Quick self-test when run directly
# ---------------------------------------------------------------------------

if __name__ == "__main__":
    expected_results = {
        "LOW":    {"mode": "AES-128-CBC", "key_size": 128, "aes_mode": "CBC"},
        "MEDIUM": {"mode": "AES-128-GCM", "key_size": 128, "aes_mode": "GCM"},
        "HIGH":   {"mode": "AES-256-GCM", "key_size": 256, "aes_mode": "GCM"},
    }

    print("=" * 60)
    print("CryptoGuard Algorithm Optimizer — Self-Test")
    print("=" * 60)

    all_passed = True
    for label, expected in expected_results.items():
        result = optimize(label)
        passed = result == expected
        status = "✓ PASS" if passed else f"✗ FAIL"
        print(f"\n  optimize({label!r})")
        print(f"  → {result}")
        if not passed:
            print(f"  Expected: {expected}")
            all_passed = False
        print(f"  {status}")

    # Test case-insensitivity
    result_lower = optimize("low")
    assert result_lower == expected_results["LOW"], f"Case-insensitive test failed: {result_lower}"
    print("\n  optimize('low')  [case-insensitive] → ✓ PASS")

    # Test invalid label raises ValueError
    try:
        optimize("ULTRA")
        print("  optimize('ULTRA') → ✗ FAIL (should have raised ValueError)")
        all_passed = False
    except ValueError as exc:
        print(f"\n  optimize('ULTRA') → ValueError raised correctly ✓")
        print(f"  Message: {exc}")

    # Test helper functions
    assert get_key_size("HIGH") == 256
    assert requires_authentication_tag("HIGH") is True
    assert requires_authentication_tag("LOW") is False
    print("\n  Helper functions (get_key_size, requires_authentication_tag) → ✓ PASS")

    print("\n" + ("=" * 60))
    print("All tests passed ✓" if all_passed else "Some tests FAILED ✗")
    print("=" * 60)

    print("\nFull configuration table:")
    for label, cfg in all_configurations().items():
        print(f"  {label:<8} → {cfg}")
