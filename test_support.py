"""Shared test setup: always point the app at a throwaway SQLite file.

Import this BEFORE database/main in every test module so the tests never
touch the real nexus.db.
"""

import itertools
import os
import tempfile
from pathlib import Path

_TEMP_DIR = tempfile.mkdtemp(prefix="nexus-tests-")
os.environ["NEXUS_DB_PATH"] = str(Path(_TEMP_DIR) / "bootstrap.db")
os.environ.setdefault("GEMINI_API_KEY", "")

import database  # noqa: E402


_counter = itertools.count()


def use_fresh_database(name):
    """Point database.py at a brand-new empty file and create the schema."""
    # A unique file per call: on Windows, lingering SQLite handles block deleting/reusing a file.
    path = Path(_TEMP_DIR) / f"{name}-{next(_counter)}.db"
    database.DB_PATH = path
    database.init_db()
    return path
