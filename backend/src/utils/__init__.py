"""
__init__.py — Utils package for CryptoGuard backend.
"""

from src.utils.file_handler import (
    write_temp_file,
    write_file,
    read_file,
    delete_file,
    delete_directory,
    schedule_auto_delete,
    cancel_auto_delete,
    file_size_bytes,
    build_output_filename,
    AUTO_DELETE_SECONDS,
)
from src.utils.batch_processor import BatchProcessor, BatchJobResult
from src.utils.performance_tracker import record, get_summary, get_tracker

__all__ = [
    # file_handler
    "write_temp_file",
    "write_file",
    "read_file",
    "delete_file",
    "delete_directory",
    "schedule_auto_delete",
    "cancel_auto_delete",
    "file_size_bytes",
    "build_output_filename",
    "AUTO_DELETE_SECONDS",
    # batch_processor
    "BatchProcessor",
    "BatchJobResult",
    # performance_tracker
    "record",
    "get_summary",
    "get_tracker",
]
