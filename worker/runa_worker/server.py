"""JSON-RPC 2.0 streaming & control server over UDS (macOS/Linux) or TCP (Windows).

Architecture:
- Execution requests (`run_python`, `run_sql`, `reset`, etc.) run on the **main thread**
  so POSIX `SIGINT` (`KeyboardInterrupt`) interrupts active cells cleanly and C/Matplotlib
  extensions remain on the main thread.
- Socket `accept()` and per-connection readers run on lightweight daemon threads so
  concurrent control RPCs (`debug_command`, `debug_set_breakpoints`, `debug_state`, `ping`)
  respond in <1 ms even while a cell is running or paused inside a breakpoint.
- During `run_python`, push notifications (`worker/output`, `debug/stopped`, `debug/continued`)
  are streamed as JSON-RPC 2.0 notifications (no `"id"` field) on the caller's socket
  before the final response carrying `"id"`.
"""

import json
import os
import queue
import signal
import socket
import threading
from typing import Any

from .engine import WorkerEngine

_CONTROL_METHODS = frozenset(
    {
        "ping",
        "debug_set_breakpoints",
        "debug_command",
        "debug_state",
    }
)


def _write_json_line(writer: Any, lock: threading.Lock, payload: dict[str, Any]) -> None:
    line = json.dumps(payload, ensure_ascii=False, allow_nan=False) + "\n"
    with lock:
        writer.write(line)
        writer.flush()


def serve(socket_path: str) -> None:
    is_tcp = socket_path.startswith("tcp://")
    engine = WorkerEngine()
    stop_event = threading.Event()
    in_exec = False
    exec_queue: queue.Queue[
        tuple[dict[str, Any], Any, threading.Lock, threading.Event, dict[str, Any]]
    ] = queue.Queue()

    def _handle_sigint(_signum, _frame):
        # If paused inside the debugger, abort the pause cleanly.
        if engine.debugger.is_paused:
            engine.debugger.abort()
            return
        # Only interrupt when a cell/request is actively executing on the main thread;
        # ignore stray SIGINT arriving while idle between requests (eliminates race windows).
        if not in_exec:
            return
        raise KeyboardInterrupt()

    def _handle_sigterm(_signum, _frame):
        stop_event.set()
        engine.debugger.abort()
        raise SystemExit(0)

    # Install POSIX signal handlers BEFORE binding/listening so no client can ever race SIGINT
    signal.signal(signal.SIGINT, _handle_sigint)
    if hasattr(signal, "SIGTERM"):
        signal.signal(signal.SIGTERM, _handle_sigterm)

    if is_tcp:
        host_port = socket_path[len("tcp://") :]
        host, port_str = host_port.rsplit(":", 1)
        server = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        server.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        server.bind((host, int(port_str)))
        server.listen(16)
    else:
        if os.path.exists(socket_path):
            os.unlink(socket_path)
        server = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        server.bind(socket_path)
        server.listen(16)
    server.settimeout(0.25)

    def _handle_connection(conn: socket.socket) -> None:
        write_lock = threading.Lock()
        try:
            with conn:
                with conn.makefile("r", encoding="utf-8") as reader, conn.makefile(
                    "w", encoding="utf-8"
                ) as writer:
                    for raw_line in reader:
                        line = raw_line.strip()
                        if not line:
                            continue
                        try:
                            req = json.loads(line)
                        except json.JSONDecodeError as exc:
                            _write_json_line(
                                writer,
                                write_lock,
                                {
                                    "jsonrpc": "2.0",
                                    "id": None,
                                    "error": {"code": -32700, "message": str(exc)},
                                },
                            )
                            continue

                        method = req.get("method")
                        if method in _CONTROL_METHODS:
                            resp = engine.dispatch(req)
                            _write_json_line(writer, write_lock, resp)
                        else:
                            done = threading.Event()
                            holder: dict[str, Any] = {}
                            exec_queue.put((req, writer, write_lock, done, holder))
                            while not done.wait(timeout=0.1):
                                if stop_event.is_set():
                                    break
                            resp = holder.get(
                                "resp",
                                {
                                    "jsonrpc": "2.0",
                                    "id": req.get("id"),
                                    "error": {
                                        "code": -32000,
                                        "message": "Worker shutting down",
                                    },
                                },
                            )
                            _write_json_line(writer, write_lock, resp)
        except OSError:
            pass

    def _accept_loop() -> None:
        while not stop_event.is_set():
            try:
                conn, _ = server.accept()
            except socket.timeout:
                continue
            except OSError:
                break
            t = threading.Thread(target=_handle_connection, args=(conn,), daemon=True)
            t.start()

    accept_thread = threading.Thread(target=_accept_loop, daemon=True)
    accept_thread.start()

    try:
        while not stop_event.is_set():
            try:
                try:
                    req, writer, write_lock, done, holder = exec_queue.get(timeout=0.2)
                except queue.Empty:
                    continue

                def _emit(notif_method: str, notif_params: dict[str, Any]) -> None:
                    try:
                        _write_json_line(
                            writer,
                            write_lock,
                            {
                                "jsonrpc": "2.0",
                                "method": notif_method,
                                "params": notif_params,
                            },
                        )
                    except OSError:
                        pass

                in_exec = True
                try:
                    holder["resp"] = engine.dispatch(req, emit=_emit)
                except KeyboardInterrupt:
                    holder["resp"] = {
                        "jsonrpc": "2.0",
                        "id": req.get("id"),
                        "result": {
                            "ok": False,
                            "kind": "empty",
                            "duration_ms": 0.0,
                            "stdout": "",
                            "stderr": "",
                            "error_type": "KeyboardInterrupt",
                            "error_msg": "Ejecución cancelada por el usuario",
                            "traceback": "KeyboardInterrupt: ejecución detenida limpiamente (SIGINT).",
                        },
                    }
                finally:
                    in_exec = False
                    done.set()
            except KeyboardInterrupt:
                # Belt-and-suspenders guard for SIGINT arriving right at execution boundary
                in_exec = False
                continue
    finally:
        stop_event.set()
        engine.debugger.abort()
        server.close()
        if not is_tcp and os.path.exists(socket_path):
            os.unlink(socket_path)
