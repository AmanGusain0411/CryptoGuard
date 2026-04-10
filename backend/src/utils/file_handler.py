"""
file_handler.py — CryptoGuard file I/O and temp-file lifecycle management.

Hard rules enforced:
- File contents are NEVER logged — only metadata (path, size, extension).
- Decrypted temp files are written to an isolated temp directory, NOT the
  general downloads folder.
- Auto-delete is enforced via a background thread after AUTO_DELETE_SECONDS.
"""

from __future__ import annotations

import logging
import os
import tempfile
import threading
import time
from pathlib import Path
from typing import Optional

log = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Configuration
# ---------------------------------------------------------------------------

AUTO_DELETE_SECONDS: int = 300   # 5 minutes
_TEMP_DIR_PREFIX: str = "cryptoguard_dec_"

# Keep a registry of pending deletions so we can cancel them if needed.
# Key: file path (str) → timer handle (threading.Timer)
_pending_deletions: dict[str, threading.Timer] = {}
_registry_lock = threading.Lock()


# ---------------------------------------------------------------------------
# Temp directory helpers
# ---------------------------------------------------------------------------

def create_isolated_temp_dir() -> Path:
    """
    Create and return a CryptoGuard-specific temp directory.
    Uses the OS temp dir but with a distinct prefix — isolated from downloads.
    """
    path = Path(tempfile.mkdtemp(prefix=_TEMP_DIR_PREFIX))
    log.info("Isolated temp dir created: %s", path)
    return path


# ---------------------------------------------------------------------------
# Write helpers
# ---------------------------------------------------------------------------

def write_temp_file(data: bytes, suffix: str = ".bin", dir_override: Optional[Path] = None) -> Path:
    """
    Write *data* to a new temp file in the isolated temp directory.

    Returns the path to the written file.
    Schedules automatic deletion after AUTO_DELETE_SECONDS.
    """
    temp_dir = dir_override or create_isolated_temp_dir()

    with tempfile.NamedTemporaryFile(
        delete=False,
        suffix=suffix,
        dir=temp_dir,
    ) as tmp:
        tmp.write(data)
        tmp_path = Path(tmp.name)

    log.info("Temp file written: size=%d bytes path=%s", len(data), tmp_path)
    schedule_auto_delete(tmp_path)
    return tmp_path


def write_file(data: bytes, dest: Path) -> None:
    """Write *data* to an explicit destination path (used for outptut .enc files)."""
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(data)
    log.info("File written: size=%d bytes dest=%s", len(data), dest)


# ---------------------------------------------------------------------------
# Read helpers
# ---------------------------------------------------------------------------

def read_file(path: Path) -> bytes:
    """Read and return the raw bytes of *path*."""
    data = path.read_bytes()
    log.info("File read: size=%d bytes path=%s", len(data), path)
    return data


# ---------------------------------------------------------------------------
# Delete helpers
# ---------------------------------------------------------------------------

def delete_file(path: Path) -> None:
    """
    Unconditionally delete *path*.
    Cancels any pending auto-delete timer for this path.
    Logs metadata only — never logs file contents.
    """
    _cancel_pending(path)
    try:
        path.unlink(missing_ok=True)
        log.info("File deleted: path=%s", path)
    except OSError as exc:
        log.warning("Could not delete %s: %s", path, exc)


def delete_directory(path: Path) -> None:
    """Recursively delete *path* and all contents."""
    import shutil
    try:
        shutil.rmtree(path, ignore_errors=True)
        log.info("Temp dir deleted: path=%s", path)
    except OSError as exc:
        log.warning("Could not delete dir %s: %s", path, exc)


# ---------------------------------------------------------------------------
# Auto-delete scheduling
# ---------------------------------------------------------------------------

def schedule_auto_delete(path: Path, delay_seconds: int = AUTO_DELETE_SECONDS) -> None:
    """
    Schedule *path* for deletion after *delay_seconds*.
    If a timer already exists for this path it is replaced.
    """
    _cancel_pending(path)

    def _do_delete() -> None:
        log.info("Auto-delete triggered: path=%s", path)
        delete_file(path)

    timer = threading.Timer(delay_seconds, _do_delete)
    timer.daemon = True
    timer.start()

    with _registry_lock:
        _pending_deletions[str(path)] = timer

    log.info(
        "Auto-delete scheduled: path=%s delay=%ds", path, delay_seconds
    )


def cancel_auto_delete(path: Path) -> None:
    """Cancel the pending auto-delete for *path* (if any)."""
    _cancel_pending(path)


def _cancel_pending(path: Path) -> None:
    key = str(path)
    with _registry_lock:
        timer = _pending_deletions.pop(key, None)
    if timer is not None:
        timer.cancel()


# ---------------------------------------------------------------------------
# Metadata helpers (never touches file content)
# ---------------------------------------------------------------------------

def file_size_bytes(path: Path) -> int:
    """Return file size in bytes without reading content."""
    return path.stat().st_size if path.exists() else 0


def build_output_filename(original_path: Path, suffix: str = ".enc") -> str:
    """
    Derive a safe output filename from the original filename.
    E.g.  report.pdf  →  report.pdf.enc
    """
    return original_path.name + suffix
