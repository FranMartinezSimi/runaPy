import os
import sys
from pathlib import Path

import pytest

WORKER_DIR = Path(__file__).resolve().parents[1]
if str(WORKER_DIR) not in sys.path:
    sys.path.insert(0, str(WORKER_DIR))

from main import WorkerEngine


@pytest.fixture
def engine():
    orig_cwd = os.getcwd()
    eng = WorkerEngine()
    try:
        yield eng
    finally:
        os.chdir(orig_cwd)
        eng.reset()
        try:
            eng.conn.close()
        except Exception:
            pass
