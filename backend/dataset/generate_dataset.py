"""
generate_dataset.py — Synthetic training data generator for CryptoGuard's
                      RandomForest sensitivity classifier.

Produces a CSV at  backend/dataset/synthetic_data.csv  and trains the model,
saving it to  backend/models/model.pkl.

Hard rule: classification is based ONLY on byte-level statistical features —
           file extension is never used as a feature.

Usage:
    cd backend
    python dataset/generate_dataset.py

Outputs:
    dataset/synthetic_data.csv   — raw feature CSV
    models/model.pkl             — trained RandomForest model (via joblib)
"""

from __future__ import annotations

import os
import sys
from pathlib import Path

# Allow running from any CWD inside the project
_BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(_BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(_BACKEND_DIR))

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import classification_report
from sklearn.model_selection import train_test_split

# ---------------------------------------------------------------------------
# Constants
# ---------------------------------------------------------------------------

RANDOM_SEED = 42
N_SAMPLES_PER_CLASS = 2_000          # 2 000 × 3 classes = 6 000 total
OUTPUT_CSV = _BACKEND_DIR / "dataset" / "synthetic_data.csv"
OUTPUT_MODEL = _BACKEND_DIR / "models" / "model.pkl"

LABELS = ["LOW", "MEDIUM", "HIGH"]

# ---------------------------------------------------------------------------
# Feature generation helpers
# ---------------------------------------------------------------------------

rng = np.random.default_rng(RANDOM_SEED)


def _generate_low(n: int) -> pd.DataFrame:
    """
    LOW sensitivity: plain text, simple CSVs, basic logs.
    Characteristics:
    - Low entropy (mostly printable ASCII → narrow byte range, lots of repeats)
    - Low byte variance
    - High structural score (repetitive byte patterns)
    - Varied file size (small to medium)
    """
    return pd.DataFrame({
        "entropy":          rng.uniform(0.5, 3.5, n),
        "byte_variance":    rng.uniform(0.01, 0.15, n),
        "structural_score": rng.uniform(0.60, 0.98, n),
        "file_size_kb":     rng.uniform(1, 500, n),
        "label": "LOW",
    })


def _generate_medium(n: int) -> pd.DataFrame:
    """
    MEDIUM sensitivity: images, audio, standard documents.
    Characteristics:
    - Moderate entropy (compressed/encoded content)
    - Moderate byte variance
    - Moderate structural score (some repeating headers etc.)
    - Medium to large file sizes
    """
    return pd.DataFrame({
        "entropy":          rng.uniform(4.0, 6.5, n),
        "byte_variance":    rng.uniform(0.15, 0.50, n),
        "structural_score": rng.uniform(0.25, 0.65, n),
        "file_size_kb":     rng.uniform(50, 50_000, n),
        "label": "MEDIUM",
    })


def _generate_high(n: int) -> pd.DataFrame:
    """
    HIGH sensitivity: PDFs with financial/personal data, database exports,
                      compressed archives, encrypted containers.
    Characteristics:
    - High entropy (near-random byte distribution)
    - High byte variance
    - Low structural score (hard to find repeating patterns)
    - Wide size range (can be large)
    """
    return pd.DataFrame({
        "entropy":          rng.uniform(6.5, 8.0, n),
        "byte_variance":    rng.uniform(0.50, 0.99, n),
        "structural_score": rng.uniform(0.01, 0.30, n),
        "file_size_kb":     rng.uniform(10, 500_000, n),
        "label": "HIGH",
    })


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

def generate_dataset() -> pd.DataFrame:
    n = N_SAMPLES_PER_CLASS
    df = pd.concat(
        [_generate_low(n), _generate_medium(n), _generate_high(n)],
        ignore_index=True,
    )
    # Shuffle rows
    df = df.sample(frac=1, random_state=RANDOM_SEED).reset_index(drop=True)
    return df


def train_and_save(df: pd.DataFrame) -> RandomForestClassifier:
    feature_cols = ["entropy", "byte_variance", "structural_score", "file_size_kb"]
    X = df[feature_cols].to_numpy()
    y = df["label"].to_numpy()

    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.20, random_state=RANDOM_SEED, stratify=y
    )

    clf = RandomForestClassifier(
        n_estimators=100,
        max_depth=10,
        random_state=RANDOM_SEED,
        n_jobs=-1,           # use all CPU cores for training
        class_weight="balanced",
    )
    clf.fit(X_train, y_train)

    # Evaluation
    y_pred = clf.predict(X_test)
    print("\n=== Classification report (test set) ===")
    print(classification_report(y_test, y_pred, target_names=LABELS))

    # Feature importances
    importances = dict(zip(feature_cols, clf.feature_importances_))
    print("Feature importances:")
    for feat, imp in sorted(importances.items(), key=lambda kv: -kv[1]):
        print(f"  {feat:<20} {imp:.4f}")

    return clf


def main() -> None:
    print("Generating synthetic dataset …")
    df = generate_dataset()
    print(f"  {len(df):,} samples generated")

    # Ensure output directories exist
    OUTPUT_CSV.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT_MODEL.parent.mkdir(parents=True, exist_ok=True)

    # Save CSV
    df.to_csv(OUTPUT_CSV, index=False)
    print(f"  Dataset saved → {OUTPUT_CSV}")

    # Train model
    print("\nTraining RandomForest …")
    clf = train_and_save(df)

    # Save model
    joblib.dump(clf, OUTPUT_MODEL)
    print(f"\nModel saved → {OUTPUT_MODEL}")
    print("\nDone. Run backend/main.py to serve the API.")


if __name__ == "__main__":
    main()
