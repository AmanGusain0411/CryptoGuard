"""
feature_extractor.py — CryptoGuard AI Module
Reads any file as raw bytes and computes 4 byte-level signals.

HARD RULE: Never use file extension to determine anything.
All features are derived purely from byte content.
"""

import math
import struct
from pathlib import Path
from typing import Dict, Union


def _compute_entropy(data: bytes) -> float:
    """
    Compute Shannon entropy of byte data.

    Returns a float in [0.0, 8.0].
      - 0.0 → all bytes identical (completely uniform / compressible)
      - 8.0 → perfectly uniform byte distribution (completely random / encrypted)
    """
    if not data:
        return 0.0

    # Count occurrences of each possible byte value (0–255)
    counts = [0] * 256
    for byte in data:
        counts[byte] += 1

    length = len(data)
    entropy = 0.0
    for count in counts:
        if count == 0:
            continue
        probability = count / length
        entropy -= probability * math.log2(probability)

    return round(entropy, 6)


def _compute_byte_variance(data: bytes) -> float:
    """
    Compute the variance of the byte frequency distribution.

    Each of the 256 possible byte values has a frequency (count / total).
    Variance measures how unevenly those frequencies are spread.

    High variance → a few byte values dominate (e.g., plain text, source code).
    Low variance  → byte values are spread evenly (e.g., compressed / encrypted data).
    """
    if not data:
        return 0.0

    counts = [0] * 256
    for byte in data:
        counts[byte] += 1

    length = len(data)
    frequencies = [c / length for c in counts]

    mean_freq = 1.0 / 256  # expected frequency if perfectly uniform
    variance = sum((f - mean_freq) ** 2 for f in frequencies) / 256

    return round(variance, 10)


def _compute_structural_score(data: bytes, window: int = 4, sample_limit: int = 65536) -> float:
    """
    Compute structural pattern score: ratio of repeating byte patterns.

    Strategy:
      - Slide a window of `window` bytes across the data.
      - Count how many of those windows have already been seen.
      - Score = repeated_windows / total_windows  (float 0–1)

    High score → lots of repeating patterns (structured data: documents, source code).
    Low score  → few repeating patterns (random / encrypted / compressed data).

    To keep this O(n) on large files, we sample up to `sample_limit` bytes.
    """
    if len(data) < window + 1:
        return 0.0

    # Sample to bound computation on very large files
    sample = data[:sample_limit]

    seen: set = set()
    repeated = 0
    total = 0

    for i in range(len(sample) - window + 1):
        chunk = sample[i : i + window]
        total += 1
        if chunk in seen:
            repeated += 1
        else:
            seen.add(chunk)

    if total == 0:
        return 0.0

    return round(repeated / total, 6)


def _compute_file_size_kb(data: bytes) -> float:
    """Return the size of the data in kilobytes (1 KB = 1024 bytes)."""
    return round(len(data) / 1024, 4)


def extract_features(file_path: Union[str, Path]) -> Dict[str, float]:
    """
    Read any file as raw bytes and return a feature dictionary.

    Parameters
    ----------
    file_path : str or Path
        Path to the file to analyse. The file extension is NEVER examined.

    Returns
    -------
    dict with keys:
        entropy          : float [0.0, 8.0]  — Shannon entropy
        byte_variance    : float ≥ 0         — variance of byte frequency distribution
        structural_score : float [0.0, 1.0]  — ratio of repeating 4-byte patterns
        file_size_kb     : float ≥ 0         — file size in kilobytes
    """
    path = Path(file_path)

    if not path.exists():
        raise FileNotFoundError(f"File not found: {path}")
    if not path.is_file():
        raise ValueError(f"Path is not a file: {path}")

    data: bytes = path.read_bytes()

    return {
        "entropy": _compute_entropy(data),
        "byte_variance": _compute_byte_variance(data),
        "structural_score": _compute_structural_score(data),
        "file_size_kb": _compute_file_size_kb(data),
    }


# ---------------------------------------------------------------------------
# Quick self-test when run directly
# ---------------------------------------------------------------------------
if __name__ == "__main__":
    import sys
    import tempfile
    import os

    # Create a small test file with known content
    with tempfile.NamedTemporaryFile(delete=False, suffix=".bin") as tmp:
        # Write highly structured data: repeating 4-byte pattern
        tmp.write(b"\xDE\xAD\xBE\xEF" * 512)
        tmp_path = tmp.name

    try:
        features = extract_features(tmp_path)
        print("Feature extraction test (structured data):")
        for key, value in features.items():
            print(f"  {key:<20} = {value}")
    finally:
        os.unlink(tmp_path)

    # Test with random-looking data (simulate high entropy)
    with tempfile.NamedTemporaryFile(delete=False, suffix=".bin") as tmp:
        import random
        random.seed(42)
        tmp.write(bytes(random.randint(0, 255) for _ in range(4096)))
        tmp_path = tmp.name

    try:
        features = extract_features(tmp_path)
        print("\nFeature extraction test (random/encrypted-like data):")
        for key, value in features.items():
            print(f"  {key:<20} = {value}")
    finally:
        os.unlink(tmp_path)
