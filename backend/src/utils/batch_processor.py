"""
batch_processor.py — Concurrent multi-file encryption/decryption for CryptoGuard.

Uses a ThreadPoolExecutor (not asyncio) so PyCryptodome's CPU-bound work
runs on real OS threads without blocking the event loop.

Hard rules enforced:
- Never log file contents — only metadata (filename, size, algorithm, status).
- Never reuse AES session keys across jobs.
"""

from __future__ import annotations

import logging
import time
from concurrent.futures import Future, ThreadPoolExecutor, as_completed
from dataclasses import dataclass, field
from typing import Callable, Optional

log = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Result types
# ---------------------------------------------------------------------------

@dataclass
class BatchJobResult:
    job_id: str
    filename: str
    success: bool
    time_ms: float
    output: Optional[bytes] = None      # encrypted/decrypted bytes (None on failure)
    meta: dict = field(default_factory=dict)
    error: Optional[str] = None


# ---------------------------------------------------------------------------
# Processor
# ---------------------------------------------------------------------------

class BatchProcessor:
    """
    Submit multiple encrypt or decrypt jobs and collect results.

    Usage::

        processor = BatchProcessor(max_workers=4)
        results = processor.encrypt_many(files, public_key)
        for r in results:
            print(r.filename, "ok" if r.success else r.error)
    """

    def __init__(self, max_workers: int = 4) -> None:
        self._max_workers = max_workers

    # ------------------------------------------------------------------
    # Public API
    # ------------------------------------------------------------------

    def encrypt_many(
        self,
        files: list[tuple[str, bytes]],   # [(filename, raw_bytes), …]
        public_key: str,
        encrypt_fn: Callable[[bytes, str], tuple[bytes, dict]],
    ) -> list[BatchJobResult]:
        """
        Encrypt *files* concurrently using *encrypt_fn*.

        :param files:       List of (filename, raw_bytes) tuples.
        :param public_key:  PEM RSA public key string.
        :param encrypt_fn:  Callable matching signature of adaptive_engine.encrypt().
        :returns:           List of BatchJobResult in the same order as *files*.
        """
        return self._run_jobs(
            jobs=files,
            fn=lambda filename, data: encrypt_fn(data, public_key),
            operation="encrypt",
        )

    def decrypt_many(
        self,
        files: list[tuple[str, bytes]],   # [(filename, enc_bytes), …]
        private_key: str,
        decrypt_fn: Callable[[bytes, str], tuple[bytes, dict]],
    ) -> list[BatchJobResult]:
        """
        Decrypt *files* concurrently using *decrypt_fn*.

        :param files:        List of (filename, enc_bytes) tuples.
        :param private_key:  PEM RSA private key string.
        :param decrypt_fn:   Callable matching signature of adaptive_engine.decrypt().
        :returns:            List of BatchJobResult in the same order as *files*.
        """
        return self._run_jobs(
            jobs=files,
            fn=lambda filename, data: decrypt_fn(data, private_key),
            operation="decrypt",
        )

    # ------------------------------------------------------------------
    # Internal
    # ------------------------------------------------------------------

    def _run_jobs(
        self,
        jobs: list[tuple[str, bytes]],
        fn: Callable[[str, bytes], tuple[bytes, dict]],
        operation: str,
    ) -> list[BatchJobResult]:
        results: list[Optional[BatchJobResult]] = [None] * len(jobs)

        with ThreadPoolExecutor(max_workers=self._max_workers) as pool:
            future_to_index: dict[Future[BatchJobResult], int] = {}

            for idx, (filename, data) in enumerate(jobs):
                job_id = f"{operation}-{idx}"
                future = pool.submit(
                    self._single_job,
                    job_id=job_id,
                    filename=filename,
                    data=data,
                    fn=fn,
                )
                future_to_index[future] = idx

            for future in as_completed(future_to_index):
                idx = future_to_index[future]
                try:
                    results[idx] = future.result()
                except Exception as exc:  # noqa: BLE001
                    filename = jobs[idx][0]
                    log.exception("%s job failed: file=%r", operation, filename)
                    results[idx] = BatchJobResult(
                        job_id=f"{operation}-{idx}",
                        filename=filename,
                        success=False,
                        time_ms=0.0,
                        error=str(exc),
                    )

        # Replace any remaining None (shouldn't happen, but be safe)
        return [r for r in results if r is not None]

    @staticmethod
    def _single_job(
        job_id: str,
        filename: str,
        data: bytes,
        fn: Callable[[str, bytes], tuple[bytes, dict]],
    ) -> BatchJobResult:
        t_start = time.perf_counter()
        try:
            output_bytes, meta = fn(filename, data)
            elapsed_ms = round((time.perf_counter() - t_start) * 1000, 3)
            log.info(
                "batch job ok: job_id=%s file=%r time_ms=%.1f",
                job_id, filename, elapsed_ms,
            )
            return BatchJobResult(
                job_id=job_id,
                filename=filename,
                success=True,
                time_ms=elapsed_ms,
                output=output_bytes,
                meta=meta,
            )
        except Exception as exc:  # noqa: BLE001
            elapsed_ms = round((time.perf_counter() - t_start) * 1000, 3)
            log.error(
                "batch job failed: job_id=%s file=%r error=%s", job_id, filename, exc
            )
            raise
