"""DAP-aligned interactive Python debugger backed by stdlib `bdb.Bdb` (zero deps)."""

import ast
import bdb
import os
import sys
import threading
import types
from types import FrameType
from typing import Any

from .adapters import EmitFn
from .serializer import is_dataframe, is_series, pl

_WORKER_PKG_DIR = os.path.dirname(os.path.abspath(__file__))


def _is_internal_filename(filename: str) -> bool:
    if not filename:
        return True
    if filename.startswith("<cell"):
        return False
    if filename.startswith("<"):
        return True
    abs_path = os.path.abspath(filename)
    if abs_path.startswith(_WORKER_PKG_DIR):
        return True
    base = os.path.basename(abs_path)
    if base in ("bdb.py", "contextlib.py"):
        return True
    return False


def _extract_cell_id(filename: str) -> str | None:
    if filename.startswith("<cell:") and filename.endswith(">"):
        return filename[len("<cell:") : -1]
    return None


def _summarize_local_value(val: Any) -> dict[str, Any]:
    """Produce a compact, strictly JSON-safe summary of a local variable."""
    if is_dataframe(val):
        if pl is not None and isinstance(val, pl.DataFrame):
            return {
                "dtype": "pl.DataFrame",
                "value": f"{val.height:,} × {val.width} ({', '.join(str(c) for c in val.columns[:6])})",
                "is_tabular": True,
            }
        return {
            "dtype": "DataFrame",
            "value": f"{len(val):,} × {len(val.columns)} ({', '.join(str(c) for c in val.columns[:6])})",
            "is_tabular": True,
        }
    if is_series(val):
        return {
            "dtype": type(val).__name__,
            "value": f"{len(val):,} items",
            "is_tabular": True,
        }
    try:
        text = repr(val)
    except Exception:
        text = f"<{type(val).__name__}>"
    if len(text) > 160:
        text = text[:157] + "..."
    return {
        "dtype": type(val).__name__,
        "value": text,
        "is_tabular": False,
    }


def _build_frame_locals(frame: FrameType) -> list[dict[str, Any]]:
    ignored = {"pd", "pl", "duckdb", "plt", "display", "__builtins__"}
    data_items: list[dict[str, Any]] = []
    callable_items: list[dict[str, Any]] = []
    for name, val in frame.f_locals.items():
        if name.startswith("__") or name in ignored:
            continue
        if isinstance(val, types.ModuleType):
            continue
        if callable(val) and getattr(val, "__module__", "") == "runa_worker.engine":
            continue
        info = _summarize_local_value(val)
        entry = {"name": name, **info}
        if callable(val) and not info["is_tabular"]:
            callable_items.append(entry)
        else:
            data_items.append(entry)
    return (data_items + callable_items)[:60]


def _build_stack_frames(frame: FrameType | None) -> list[dict[str, Any]]:
    frames: list[dict[str, Any]] = []
    cur = frame
    idx = 0
    while cur is not None:
        fname = cur.f_code.co_filename
        if not _is_internal_filename(fname):
            cell_id = _extract_cell_id(fname)
            frames.append(
                {
                    "id": idx,
                    "name": cur.f_code.co_name,
                    "file": fname,
                    "cell_id": cell_id,
                    "line": int(cur.f_lineno),
                }
            )
            idx += 1
        cur = cur.f_back
    return frames


class _CellBdb(bdb.Bdb):
    """Internal Bdb tracer that pauses on user breakpoints/steps and yields to DAP commands."""

    def __init__(self, adapter: "BdbDebugAdapter", emit: EmitFn | None) -> None:
        super().__init__()
        self._adapter = adapter
        self._emit = emit
        self._stepping = False
        self._step_reason = "breakpoint"

    def _matches_breakpoint(self, frame: FrameType) -> bool:
        fname = frame.f_code.co_filename
        line = int(frame.f_lineno)
        return self._adapter.matches_breakpoint(fname, line)

    def break_here(self, frame: FrameType) -> bool:
        if _is_internal_filename(frame.f_code.co_filename):
            return False
        return self._matches_breakpoint(frame)

    def break_anywhere(self, frame: FrameType) -> bool:
        if _is_internal_filename(frame.f_code.co_filename):
            return False
        return self._adapter.has_breakpoints() or self._stepping

    def user_line(self, frame: FrameType) -> None:
        if _is_internal_filename(frame.f_code.co_filename):
            return
        hit_bp = self._matches_breakpoint(frame)
        if not hit_bp and not self._stepping:
            return
        reason = "breakpoint" if hit_bp else self._step_reason
        self._stepping = False
        self._pause_at_frame(frame, reason)

    def _pause_at_frame(self, frame: FrameType, reason: str) -> None:
        stack = _build_stack_frames(frame)
        locals_list = _build_frame_locals(frame)
        fname = frame.f_code.co_filename
        cell_id = _extract_cell_id(fname)
        state = {
            "paused": True,
            "reason": reason,
            "file": fname,
            "cell_id": cell_id,
            "line": int(frame.f_lineno),
            "stackFrames": stack,
            "locals": locals_list,
        }
        self._adapter._enter_pause(frame, state)
        if self._emit is not None:
            try:
                self._emit("debug/stopped", state)
            except Exception:
                pass

        try:
            while True:
                cmd = self._adapter._wait_for_command()
                action = cmd.get("action", "continue")
                if action == "evaluate":
                    expr = cmd.get("expr", "")
                    eval_res = self._eval_in_frame(frame, expr)
                    cmd["_reply"](eval_res)
                    continue

                if action == "continue":
                    self._stepping = False
                    self.set_continue()
                elif action == "next":
                    self._stepping = True
                    self._step_reason = "step"
                    self.set_next(frame)
                elif action == "stepIn":
                    self._stepping = True
                    self._step_reason = "step"
                    self.set_step()
                elif action == "stepOut":
                    self._stepping = True
                    self._step_reason = "step"
                    self.set_return(frame)
                elif action == "stop":
                    self._stepping = False
                    self.set_quit()
                else:
                    self._stepping = False
                    self.set_continue()

                cmd["_reply"]({"ok": True, "action": action})
                break
        finally:
            self._adapter._exit_pause()
            if self._emit is not None:
                try:
                    self._emit(
                        "debug/continued",
                        {"cell_id": cell_id, "file": fname},
                    )
                except Exception:
                    pass

    @staticmethod
    def _eval_in_frame(frame: FrameType, expr: str) -> dict[str, Any]:
        code = expr.strip()
        if not code:
            return {"ok": True, "dtype": "NoneType", "value": ""}
        try:
            val = eval(code, frame.f_globals, frame.f_locals)
            info = _summarize_local_value(val)
            return {"ok": True, **info}
        except Exception as exc:
            return {
                "ok": False,
                "error_type": type(exc).__name__,
                "error_msg": str(exc),
            }


class BdbDebugAdapter:
    """Thread-safe DAP debugger coordinator owned by WorkerEngine."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        # Maps cell_id (e.g. "c2") or normalized absolute file path -> set of 1-based line numbers
        self._breakpoints: dict[str, set[int]] = {}
        self._paused = False
        self._paused_state: dict[str, Any] | None = None
        self._paused_frame: FrameType | None = None
        self._pending_cmd: dict[str, Any] | None = None
        self._cmd_event = threading.Event()

    @property
    def is_paused(self) -> bool:
        with self._lock:
            return self._paused

    def get_state(self) -> dict[str, Any]:
        with self._lock:
            if self._paused and self._paused_state is not None:
                return dict(self._paused_state)
            return {
                "paused": False,
                "breakpoints": {
                    k: sorted(v) for k, v in self._breakpoints.items() if v
                },
            }

    def set_breakpoints(self, source_id: str, lines: list[int]) -> list[int]:
        clean = sorted({int(ln) for ln in lines if int(ln) > 0})
        key = self._normalize_source_key(source_id)
        with self._lock:
            if clean:
                self._breakpoints[key] = set(clean)
            else:
                self._breakpoints.pop(key, None)
        return clean

    def clear_all_breakpoints(self) -> None:
        with self._lock:
            self._breakpoints.clear()

    def has_breakpoints(self) -> bool:
        with self._lock:
            return any(bool(lines) for lines in self._breakpoints.values())

    def matches_breakpoint(self, filename: str, line: int) -> bool:
        cell_id = _extract_cell_id(filename)
        with self._lock:
            if cell_id is not None:
                return line in self._breakpoints.get(cell_id, set())
            if filename == "<cell>":
                return line in self._breakpoints.get("<cell>", set())
            norm = os.path.normcase(os.path.abspath(filename))
            return line in self._breakpoints.get(norm, set())

    @staticmethod
    def _normalize_source_key(source_id: str) -> str:
        if source_id.startswith("<cell") or (
            "/" not in source_id and "\\" not in source_id and not source_id.endswith(".py")
        ):
            return source_id
        return os.path.normcase(os.path.abspath(source_id))

    def _enter_pause(self, frame: FrameType, state: dict[str, Any]) -> None:
        with self._lock:
            self._paused = True
            self._paused_frame = frame
            self._paused_state = state
            self._pending_cmd = None
            self._cmd_event.clear()

    def _exit_pause(self) -> None:
        with self._lock:
            self._paused = False
            self._paused_frame = None
            self._paused_state = None
            self._pending_cmd = None
            self._cmd_event.clear()

    def _wait_for_command(self) -> dict[str, Any]:
        while True:
            self._cmd_event.wait(timeout=0.1)
            with self._lock:
                if self._pending_cmd is not None:
                    cmd = self._pending_cmd
                    self._pending_cmd = None
                    self._cmd_event.clear()
                    return cmd

    def command(self, action: str, expr: str | None = None) -> dict[str, Any]:
        reply_event = threading.Event()
        reply_holder: dict[str, Any] = {}

        def _reply(payload: dict[str, Any]) -> None:
            reply_holder["result"] = payload
            reply_event.set()

        with self._lock:
            if not self._paused:
                return {"ok": False, "error": "Debugger is not paused"}
            self._pending_cmd = {
                "action": action,
                "expr": expr or "",
                "_reply": _reply,
            }
            self._cmd_event.set()

        reply_event.wait(timeout=10.0)
        return reply_holder.get("result", {"ok": True, "action": action})

    def abort(self) -> None:
        if self.is_paused:
            self.command("stop")

    def run_cell(
        self,
        tree: ast.Module,
        last_expr: ast.Expression | None,
        namespace: dict[str, Any],
        filename: str,
        emit: EmitFn | None = None,
        stop_on_entry: bool = False,
    ) -> Any:
        """Execute a cell under Bdb tracing, restoring sys.settrace(None) afterward."""
        tracer = _CellBdb(self, emit)
        result_obj: Any = None
        tracer.reset()
        if stop_on_entry:
            tracer._stepping = True
            tracer._step_reason = "entry"
            tracer.set_step()
        sys.settrace(tracer.trace_dispatch)
        try:
            if tree.body:
                exec(compile(tree, filename, "exec"), namespace)
            if last_expr is not None:
                result_obj = eval(compile(last_expr, filename, "eval"), namespace)
        finally:
            sys.settrace(None)
        return result_obj
