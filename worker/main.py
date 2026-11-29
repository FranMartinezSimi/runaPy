#!/usr/bin/env python3
"""
Thin CLI entrypoint for the Runa Python + DuckDB worker over Unix Domain Socket.
Re-exports WorkerEngine and serve for backwards compatibility.
"""

import argparse
import os
import sys

# Ensure `runa_worker` is importable regardless of current working directory
_WORKER_DIR = os.path.dirname(os.path.abspath(__file__))
if _WORKER_DIR not in sys.path:
    sys.path.insert(0, _WORKER_DIR)

from runa_worker import WorkerEngine, serve  # noqa: E402
from runa_worker.completion import jedi  # noqa: E402
from runa_worker.serializer import pl  # noqa: E402

__all__ = ["WorkerEngine", "serve", "jedi", "pl"]


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--socket", required=True)
    args = parser.parse_args()
    serve(args.socket)
