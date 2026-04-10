"""
performance_tracker.py — Logs and aggregates CryptoGuard operation metrics.

Hard rules enforced:
- File CONTENTS are never logged — only metadata (filename, size, algorithm, time).
- All tracking is in-process (no external DB required).
"""

from __future__ import annotations

import logging
import statistics
import threading
import time
from collections import deque
from dataclasses import dataclass, field
from typing import Deque, Literal

log = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Types
# ---------------------------------------------------------------------------

Operation = Literal["encrypt", "decrypt", "analyze"]
Sensitivity = Literal["LOW", "MEDIUM", "HIGH", "UNKNOWN"]


@dataclass
class OperationRecord:
    filename: str
    operation: Operation
    algorithm: str
    sensitivity: Sensitivity
    file_size_bytes: int
    output_size_bytes: int
    time_ms: float
    timestamp: float = field(default_factory=time.time)


# ---------------------------------------------------------------------------
# Tracker
# ---------------------------------------------------------------------------

class PerformanceTracker:
    """
    Thread-safe in-memory tracker for encryption/decryption performance.

    Records are stored in a capped deque (FIFO eviction).
    All aggregation methods are safe to call from multiple threads.
    """

    def __init__(self, max_records: int = 1_000) -> None:
        self._records: Deque[OperationRecord] = deque(maxlen=max_records)
        self._lock = threading.Lock()

    # ------------------------------------------------------------------
    # Write
    # ------------------------------------------------------------------

    def record(
        self,
        *,
        filename: str,
        operation: Operation,
        algorithm: str,
        sensitivity: Sensitivity = "UNKNOWN",
        file_size_bytes: int = 0,
        output_size_bytes: int = 0,
        time_ms: float,
    ) -> None:
        """
        Append one operation record.

        Hard rule: *filename* is the only file-related field logged here.
        File **contents** are never stored.
        """
        rec = OperationRecord(
            filename=filename,
            operation=operation,
            algorithm=algorithm,
            sensitivity=sensitivity,
            file_size_bytes=file_size_bytes,
            output_size_bytes=output_size_bytes,
            time_ms=time_ms,
        )
        with self._lock:
            self._records.append(rec)

        # Metadata-only log — HARD RULE: never log content
        log.info(
            "op=%s file=%r alg=%s sens=%s size_in=%d size_out=%d time_ms=%.1f",
            operation,
            filename,
            algorithm,
            sensitivity,
            file_size_bytes,
            output_size_bytes,
            time_ms,
        )

    # ------------------------------------------------------------------
    # Read / aggregation
    # ------------------------------------------------------------------

    def all_records(self) -> list[OperationRecord]:
        with self._lock:
            return list(self._records)

    def count_by_operation(self) -> dict[Operation, int]:
        with self._lock:
            records = list(self._records)
        counts: dict[str, int] = {}
        for r in records:
            counts[r.operation] = counts.get(r.operation, 0) + 1
        return counts  # type: ignore[return-value]

    def count_by_sensitivity(self) -> dict[Sensitivity, int]:
        with self._lock:
            records = list(self._records)
        counts: dict[str, int] = {}
        for r in records:
            counts[r.sensitivity] = counts.get(r.sensitivity, 0) + 1
        return counts  # type: ignore[return-value]

    def avg_time_ms(self, operation: Operation) -> float:
        with self._lock:
            times = [r.time_ms for r in self._records if r.operation == operation]
        return statistics.mean(times) if times else 0.0

    def p95_time_ms(self, operation: Operation) -> float:
        with self._lock:
            times = sorted(r.time_ms for r in self._records if r.operation == operation)
        if not times:
            return 0.0
        idx = max(0, int(len(times) * 0.95) - 1)
        return times[idx]

    def summary(self) -> dict:
        """Return a JSON-serialisable summary dict for the /performance endpoint."""
        return {
            "total_records": len(self._records),
            "by_operation": self.count_by_operation(),
            "by_sensitivity": self.count_by_sensitivity(),
            "avg_encrypt_ms": round(self.avg_time_ms("encrypt"), 3),
            "avg_decrypt_ms": round(self.avg_time_ms("decrypt"), 3),
            "avg_analyze_ms": round(self.avg_time_ms("analyze"), 3),
            "p95_encrypt_ms": round(self.p95_time_ms("encrypt"), 3),
            "p95_decrypt_ms": round(self.p95_time_ms("decrypt"), 3),
        }


# ---------------------------------------------------------------------------
# Module-level singleton (used by main.py)
# ---------------------------------------------------------------------------

_tracker = PerformanceTracker()


def record(
    *,
    filename: str,
    operation: Operation,
    algorithm: str,
    sensitivity: Sensitivity = "UNKNOWN",
    file_size_bytes: int = 0,
    output_size_bytes: int = 0,
    time_ms: float,
) -> None:
    """Convenience wrapper around the singleton tracker."""
    _tracker.record(
        filename=filename,
        operation=operation,
        algorithm=algorithm,
        sensitivity=sensitivity,
        file_size_bytes=file_size_bytes,
        output_size_bytes=output_size_bytes,
        time_ms=time_ms,
    )


def get_summary() -> dict:
    """Return performance summary from the singleton tracker."""
    return _tracker.summary()


def get_tracker() -> PerformanceTracker:
    """Return the module-level singleton (for direct access if needed)."""
    return _tracker
