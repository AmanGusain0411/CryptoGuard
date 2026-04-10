"""
classifier.py — CryptoGuard AI Module
RandomForestClassifier that predicts file sensitivity: LOW, MEDIUM, or HIGH.

Input : dict from feature_extractor.extract_features()
Output: "LOW", "MEDIUM", or "HIGH"

Model is persisted to backend/models/model.pkl using joblib.
If no model exists yet, synthetic training data is auto-generated and
the model is trained on the fly before the first prediction.

HARD RULE: Classification is based solely on byte-level ML features,
           never on file extension or filename.
"""

from __future__ import annotations

import os
import random
from pathlib import Path
from typing import Dict, Literal, List, Tuple

import joblib
import numpy as np
from sklearn.ensemble import RandomForestClassifier
from sklearn.model_selection import train_test_split
from sklearn.metrics import classification_report

# ---------------------------------------------------------------------------
# Paths
# ---------------------------------------------------------------------------

# Locate backend/models/ relative to *this* file's location.
# Structure: backend/src/ai/classifier.py  → backend/models/
_THIS_DIR = Path(__file__).resolve().parent          # backend/src/ai/
_BACKEND_DIR = _THIS_DIR.parent.parent               # backend/
MODEL_DIR = _BACKEND_DIR / "models"
MODEL_PATH = MODEL_DIR / "model.pkl"

# ---------------------------------------------------------------------------
# Label definitions
# ---------------------------------------------------------------------------

LABELS: List[str] = ["LOW", "MEDIUM", "HIGH"]
LABEL_TO_INT: Dict[str, int] = {label: idx for idx, label in enumerate(LABELS)}
INT_TO_LABEL: Dict[int, str] = {idx: label for label, idx in LABEL_TO_INT.items()}

# ---------------------------------------------------------------------------
# Feature ordering (must be consistent across train / predict)
# ---------------------------------------------------------------------------

FEATURE_KEYS: List[str] = [
    "entropy",
    "byte_variance",
    "structural_score",
    "file_size_kb",
]


def _features_to_array(features: Dict[str, float]) -> np.ndarray:
    """Convert the feature dict to a 1-D numpy array in canonical order."""
    return np.array([features[k] for k in FEATURE_KEYS], dtype=np.float64)


# ---------------------------------------------------------------------------
# Synthetic training data generation
# ---------------------------------------------------------------------------

def _generate_synthetic_dataset(
    n_samples: int = 3000, seed: int = 42
) -> Tuple[np.ndarray, np.ndarray]:
    """
    Generate a labelled synthetic dataset that captures the expected
    byte-level characteristics of LOW / MEDIUM / HIGH sensitivity files.

    Feature distributions are anchored to real-world observations:

    LOW  — plain text, source code, config files
           entropy ≈ 4–6, high byte_variance, high structural_score, small size
    MEDIUM — office documents, semi-structured binary, partial compression
           entropy ≈ 6–7, medium variance, medium structural, medium size
    HIGH  — compressed archives, encrypted blobs, media payloads
           entropy ≈ 7–8, low byte_variance, low structural_score, large size
    """
    rng = random.Random(seed)
    np_rng = np.random.default_rng(seed)

    X: List[List[float]] = []
    y: List[int] = []

    samples_per_class = n_samples // 3

    # --- LOW sensitivity ---
    for _ in range(samples_per_class):
        entropy         = rng.uniform(3.5, 6.0)
        byte_variance   = rng.uniform(1e-5, 5e-4)    # high variance
        structural_score = rng.uniform(0.35, 0.85)   # many repeating patterns
        file_size_kb    = rng.uniform(0.5, 512.0)
        X.append([entropy, byte_variance, structural_score, file_size_kb])
        y.append(LABEL_TO_INT["LOW"])

    # --- MEDIUM sensitivity ---
    for _ in range(samples_per_class):
        entropy         = rng.uniform(5.5, 7.2)
        byte_variance   = rng.uniform(5e-6, 8e-5)
        structural_score = rng.uniform(0.10, 0.45)
        file_size_kb    = rng.uniform(10.0, 8192.0)
        X.append([entropy, byte_variance, structural_score, file_size_kb])
        y.append(LABEL_TO_INT["MEDIUM"])

    # --- HIGH sensitivity ---
    for _ in range(n_samples - 2 * samples_per_class):
        entropy         = rng.uniform(6.8, 8.0)
        byte_variance   = rng.uniform(1e-7, 1e-5)    # near-uniform distribution
        structural_score = rng.uniform(0.00, 0.15)   # almost no repeating patterns
        file_size_kb    = rng.uniform(100.0, 102400.0)
        X.append([entropy, byte_variance, structural_score, file_size_kb])
        y.append(LABEL_TO_INT["HIGH"])

    X_arr = np.array(X, dtype=np.float64)
    y_arr = np.array(y, dtype=np.int64)

    # Shuffle
    indices = np_rng.permutation(len(y_arr))
    return X_arr[indices], y_arr[indices]


# ---------------------------------------------------------------------------
# Model training
# ---------------------------------------------------------------------------

def _train_and_save() -> RandomForestClassifier:
    """Train the RandomForest on synthetic data and persist it to MODEL_PATH."""
    print("[classifier] No model found — generating synthetic dataset...")
    X, y = _generate_synthetic_dataset(n_samples=3000)

    X_train, X_test, y_train, y_test = train_test_split(
        X, y,
        test_size=0.20,
        random_state=42,
        stratify=y,
    )

    clf = RandomForestClassifier(
        n_estimators=100,
        max_depth=10,
        random_state=42,
        n_jobs=-1,          # use all available CPU cores
        class_weight="balanced",
    )

    print("[classifier] Training RandomForestClassifier (n_estimators=100, max_depth=10)...")
    clf.fit(X_train, y_train)

    # Evaluation report
    y_pred = clf.predict(X_test)
    label_names = [INT_TO_LABEL[i] for i in sorted(INT_TO_LABEL)]
    report = classification_report(y_test, y_pred, target_names=label_names)
    print(f"[classifier] Evaluation report (20% test split):\n{report}")

    # Persist
    MODEL_DIR.mkdir(parents=True, exist_ok=True)
    joblib.dump(clf, MODEL_PATH)
    print(f"[classifier] Model saved to {MODEL_PATH}")

    return clf


# ---------------------------------------------------------------------------
# Model loading (lazy singleton)
# ---------------------------------------------------------------------------

_model: RandomForestClassifier | None = None


def _get_model() -> RandomForestClassifier:
    """Return the trained classifier, loading from disk or training if absent."""
    global _model
    if _model is not None:
        return _model

    if MODEL_PATH.exists():
        print(f"[classifier] Loading model from {MODEL_PATH}")
        _model = joblib.load(MODEL_PATH)
    else:
        _model = _train_and_save()

    return _model


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------

def classify(features: Dict[str, float]) -> Literal["LOW", "MEDIUM", "HIGH"]:
    """
    Classify a file's sensitivity level based on its byte-level features.

    Parameters
    ----------
    features : dict
        Must contain keys: entropy, byte_variance, structural_score, file_size_kb.
        Typically produced by feature_extractor.extract_features().

    Returns
    -------
    "LOW", "MEDIUM", or "HIGH"

    Raises
    ------
    KeyError  if a required feature key is missing.
    ValueError if the model returns an unexpected integer label.
    """
    for key in FEATURE_KEYS:
        if key not in features:
            raise KeyError(
                f"Missing required feature '{key}'. "
                f"Expected keys: {FEATURE_KEYS}"
            )

    clf = _get_model()
    X = _features_to_array(features).reshape(1, -1)
    prediction_int: int = int(clf.predict(X)[0])

    if prediction_int not in INT_TO_LABEL:
        raise ValueError(
            f"Model returned unexpected label integer: {prediction_int}. "
            f"Expected one of {list(INT_TO_LABEL.keys())}"
        )

    return INT_TO_LABEL[prediction_int]  # type: ignore[return-value]


# Alias so QA test scripts can call either name
classify_file_features = classify


def retrain(n_samples: int = 3000) -> None:
    """
    Force a retrain of the model (discards existing model.pkl).
    Useful when you want to refresh the synthetic distribution or
    when a real labelled dataset becomes available.
    """
    global _model
    _model = None
    if MODEL_PATH.exists():
        MODEL_PATH.unlink()
    X, y = _generate_synthetic_dataset(n_samples=n_samples)
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.20, random_state=42, stratify=y
    )
    clf = RandomForestClassifier(
        n_estimators=100, max_depth=10, random_state=42,
        n_jobs=-1, class_weight="balanced"
    )
    clf.fit(X_train, y_train)
    y_pred = clf.predict(X_test)
    label_names = [INT_TO_LABEL[i] for i in sorted(INT_TO_LABEL)]
    report = classification_report(y_test, y_pred, target_names=label_names)
    print(f"[classifier] Retrain evaluation:\n{report}")
    MODEL_DIR.mkdir(parents=True, exist_ok=True)
    joblib.dump(clf, MODEL_PATH)
    _model = clf
    print(f"[classifier] Retrained model saved to {MODEL_PATH}")


# ---------------------------------------------------------------------------
# Quick self-test when run directly
# ---------------------------------------------------------------------------

if __name__ == "__main__":
    test_cases = [
        # (description, features, expected label)
        (
            "Plain text (LOW expected)",
            {"entropy": 4.8, "byte_variance": 2.5e-4, "structural_score": 0.72, "file_size_kb": 12.5},
            "LOW",
        ),
        (
            "Office document (MEDIUM expected)",
            {"entropy": 6.5, "byte_variance": 3.0e-5, "structural_score": 0.25, "file_size_kb": 450.0},
            "MEDIUM",
        ),
        (
            "Encrypted blob (HIGH expected)",
            {"entropy": 7.9, "byte_variance": 5.0e-7, "structural_score": 0.02, "file_size_kb": 5000.0},
            "HIGH",
        ),
    ]

    print("=" * 60)
    print("CryptoGuard Classifier — Self-Test")
    print("=" * 60)

    all_passed = True
    for description, features, expected in test_cases:
        result = classify(features)
        status = "✓ PASS" if result == expected else f"✗ FAIL (got {result})"
        print(f"\n  {description}")
        print(f"  → Predicted: {result}  |  Expected: {expected}  |  {status}")
        if result != expected:
            all_passed = False

    print("\n" + ("=" * 60))
    print("All tests passed ✓" if all_passed else "Some tests FAILED ✗")
    print("=" * 60)
