"""Unix Domain Socket JSON-RPC 2.0 server loop."""

import json
import os
import signal
import socket

from .engine import WorkerEngine


def serve(socket_path: str) -> None:
    if os.path.exists(socket_path):
        os.unlink(socket_path)

    engine = WorkerEngine()
    server = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    server.bind(socket_path)
    server.listen(4)
    server.settimeout(0.5)

    signal.signal(signal.SIGINT, signal.default_int_handler)

    def _handle_sigterm(_signum, _frame):
        raise SystemExit(0)

    signal.signal(signal.SIGTERM, _handle_sigterm)

    try:
        while True:
            try:
                conn, _ = server.accept()
            except socket.timeout:
                continue
            except KeyboardInterrupt:
                # Ignore stray SIGINT arriving while idle between requests
                continue
            with conn:
                with conn.makefile("r", encoding="utf-8") as reader, conn.makefile(
                    "w", encoding="utf-8"
                ) as writer:
                    try:
                        for line in reader:
                            line = line.strip()
                            if not line:
                                continue
                            try:
                                req = json.loads(line)
                            except json.JSONDecodeError as exc:
                                resp = {
                                    "jsonrpc": "2.0",
                                    "id": None,
                                    "error": {"code": -32700, "message": str(exc)},
                                }
                            else:
                                resp = engine.dispatch(req)
                            writer.write(
                                json.dumps(resp, ensure_ascii=False, allow_nan=False)
                                + "\n"
                            )
                            writer.flush()
                    except KeyboardInterrupt:
                        continue
    finally:
        server.close()
        if os.path.exists(socket_path):
            os.unlink(socket_path)
