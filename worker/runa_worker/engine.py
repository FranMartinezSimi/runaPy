"""Core WorkerEngine orchestrating Python execution, DuckDB SQL, vars and RPC dispatch."""

import ast
import bdb
import contextlib
import gc
import importlib
import os
import sys
import time
import traceback
from typing import Any

import duckdb
import matplotlib.pyplot as plt
import pandas as pd

from .adapters import PROTOCOL_VERSION, AdapterRegistry, EmitFn
from .ai_context import build_ai_context
from .completion import complete_code
from .debugger import BdbDebugAdapter
from .hover import hover_code
from .lint import format_code, lint_code
from .magics import preprocess_jupyter_magics, resolve_uv, run_shell_magic
from .serializer import (
    build_table_fields,
    capture_figures,
    is_dataframe,
    is_series,
    is_tabular,
    list_namespace_vars,
    pl,
    serialize_cell_value,
    to_pandas_view,
)
from .sql_engine import SqlSession
from .streaming import StreamingBuffer


class WorkerEngine:
    def __init__(self) -> None:
        self._displayed_objs: list[Any] = []
        self.namespace: dict[str, Any] = self._build_default_namespace()
        self.sql = SqlSession()
        self.adapters = AdapterRegistry()
        self.debugger = BdbDebugAdapter()
        self._last_error: dict[str, str] | None = None
        self._active_sys_path_dir: str | None = None
        self._ensure_cwd_in_sys_path()

    def _build_default_namespace(self) -> dict[str, Any]:
        ns: dict[str, Any] = {
            "pd": pd,
            "duckdb": duckdb,
            "plt": plt,
            "display": self._display,
        }
        if pl is not None:
            ns["pl"] = pl
        return ns

    def _display(self, *objs: Any, **_kwargs: Any) -> None:
        """IPython-compatible display() hook for notebooks imported from Jupyter/Colab."""
        for obj in objs:
            if obj is not None:
                self._displayed_objs.append(obj)

    def _ensure_cwd_in_sys_path(self) -> None:
        """Ensure os.getcwd() is at sys.path[0] so local .py modules import seamlessly."""
        cwd = os.getcwd()
        if self._active_sys_path_dir and self._active_sys_path_dir != cwd:
            try:
                sys.path.remove(self._active_sys_path_dir)
            except ValueError:
                pass
        if not sys.path or sys.path[0] != cwd:
            try:
                sys.path.remove(cwd)
            except ValueError:
                pass
            sys.path.insert(0, cwd)
        self._active_sys_path_dir = cwd
        importlib.invalidate_caches()

    @property
    def conn(self):
        return self.sql.conn

    @property
    def _registered_tables(self) -> set[str]:
        return self.sql.registered_tables

    @property
    def _attached_dbs(self) -> dict[str, dict[str, Any]]:
        return self.sql.attached_dbs

    # Helper wrappers preserved for backwards-compatible unit tests & internal reuse
    @staticmethod
    def _resolve_uv() -> str | None:
        return resolve_uv()

    @staticmethod
    def _preprocess_jupyter_magics(code: str) -> str:
        return preprocess_jupyter_magics(code)

    def _run_shell_magic(self, raw_cmd: str) -> None:
        run_shell_magic(raw_cmd, uv_resolver=self._resolve_uv)

    @staticmethod
    def _is_dataframe(obj: Any) -> bool:
        return is_dataframe(obj)

    @staticmethod
    def _is_series(obj: Any) -> bool:
        return is_series(obj)

    @staticmethod
    def _is_tabular(obj: Any) -> bool:
        return is_tabular(obj)

    @staticmethod
    def _to_pandas_view(obj: Any) -> pd.DataFrame:
        return to_pandas_view(obj)

    @staticmethod
    def _serialize_cell_value(val: Any) -> Any:
        return serialize_cell_value(val)

    def run_python(
        self,
        params: dict[str, Any],
        emit: EmitFn | None = None,
    ) -> dict[str, Any]:
        code = params.get("code", "")
        cell_id = params.get("cell_id")
        debug_enabled = bool(params.get("debug", False))
        filename = f"<cell:{cell_id}>" if cell_id else "<cell>"
        t0 = time.perf_counter()
        stdout_buf = StreamingBuffer("stdout", emit=emit, cell_id=cell_id)
        stderr_buf = StreamingBuffer("stderr", emit=emit, cell_id=cell_id)
        result_obj: Any = None
        result_var: str | None = None
        error_type: str | None = None
        error_msg: str | None = None
        tb_str: str | None = None
        self._displayed_objs = []

        try:
            self._ensure_cwd_in_sys_path()
            transformed = self._preprocess_jupyter_magics(code)
            self.namespace["__runa_shell__"] = self._run_shell_magic
            if "display" not in self.namespace:
                self.namespace["display"] = self._display
            tree = ast.parse(transformed, filename=filename, mode="exec")
            last_expr = None
            if tree.body and isinstance(tree.body[-1], ast.Expr):
                last_expr = ast.Expression(body=tree.body.pop().value)
                ast.fix_missing_locations(last_expr)

            if last_expr is None and tree.body and isinstance(tree.body[-1], ast.Assign):
                target = tree.body[-1].targets[0]
                if isinstance(target, ast.Name):
                    result_var = target.id
            elif last_expr is not None and isinstance(last_expr.body, ast.Name):
                result_var = last_expr.body.id

            with contextlib.redirect_stdout(stdout_buf), contextlib.redirect_stderr(
                stderr_buf
            ):
                if debug_enabled:
                    result_obj = self.debugger.run_cell(
                        tree,
                        last_expr,
                        self.namespace,
                        filename=filename,
                        emit=emit,
                        stop_on_entry=not self.debugger.has_breakpoints(),
                    )
                else:
                    if tree.body:
                        exec(compile(tree, filename, "exec"), self.namespace)
                    if last_expr is not None:
                        result_obj = eval(
                            compile(last_expr, filename, "eval"), self.namespace
                        )
                if result_obj is None and last_expr is None and result_var and result_var in self.namespace:
                    result_obj = self.namespace[result_var]

            if self._displayed_objs:
                displayed = list(self._displayed_objs)
                if result_obj is None:
                    chosen_idx = len(displayed) - 1
                    for idx in range(len(displayed) - 1, -1, -1):
                        obj = displayed[idx]
                        if is_tabular(obj) or callable(getattr(obj, "_repr_html_", None)):
                            chosen_idx = idx
                            break
                    result_obj = displayed.pop(chosen_idx)
                for extra in displayed:
                    stdout_buf.write(f"{extra}\n")
        except bdb.BdbQuit:
            error_type = "KeyboardInterrupt"
            error_msg = "Ejecución cancelada por el usuario (debugger)"
            tb_str = "Debug session stopped by user."
        except KeyboardInterrupt:
            error_type = "KeyboardInterrupt"
            error_msg = "Ejecución cancelada por el usuario"
            tb_str = "KeyboardInterrupt: ejecución detenida limpiamente (SIGINT)."
        except Exception as exc:
            error_type = type(exc).__name__
            error_msg = str(exc)
            tb_str = traceback.format_exc()

        duration_ms = round((time.perf_counter() - t0) * 1000, 1)
        images = capture_figures()

        res: dict[str, Any] = {
            "ok": error_type is None,
            "kind": "empty",
            "duration_ms": duration_ms,
            "stdout": stdout_buf.getvalue(),
            "stderr": stderr_buf.getvalue(),
        }

        if error_type is not None:
            self._last_error = {
                "error_type": error_type,
                "error_msg": error_msg or "",
                "traceback": tb_str or "",
            }
            res["error_type"] = error_type
            res["error_msg"] = error_msg
            res["traceback"] = tb_str
            return res

        self._last_error = None

        if images:
            res["images_png_base64"] = images
            res["image_png_base64"] = images[-1]

        if result_obj is not None and is_tabular(result_obj):
            res.update(build_table_fields(result_obj, result_var, 0, 100))
        elif images:
            res["kind"] = "image"
            if result_var is not None:
                res["var_name"] = result_var
        elif result_obj is not None:
            custom = self.adapters.try_serialize(result_obj, result_var)
            if custom is not None:
                res.update(custom)
                return res
            repr_html = getattr(result_obj, "_repr_html_", None)
            if callable(repr_html):
                try:
                    html_str = repr_html()
                    if isinstance(html_str, str) and html_str.strip():
                        res["kind"] = "html"
                        res["html_output"] = html_str
                        if result_var is not None:
                            res["var_name"] = result_var
                        return res
                except Exception:
                    pass
            res["kind"] = "value"
            if result_var is not None:
                res["var_name"] = result_var
            res["value_type"] = type(result_obj).__name__
            res["value_repr"] = repr(result_obj)

        return res

    def run_sql(self, params: dict[str, Any]) -> dict[str, Any]:
        return self.sql.run_sql(params, self.namespace)

    def fetch_rows(self, params: dict[str, Any]) -> dict[str, Any]:
        var_name = params.get("var_name", "")
        offset = int(params.get("offset", 0))
        limit = int(params.get("limit", 100))
        sort_by = params.get("sort_by")
        sort_dir = params.get("sort_dir", "asc")
        if var_name not in self.namespace:
            raise KeyError(f"Variable '{var_name}' no encontrada en memoria")
        target = self.namespace[var_name]
        if sort_by is not None and sort_by != "":
            pdf = to_pandas_view(target)
            if sort_by in pdf.columns:
                ascending = sort_dir != "desc"
                try:
                    target = pdf.sort_values(
                        by=sort_by,
                        ascending=ascending,
                        na_position="last",
                        kind="mergesort",
                    )
                except TypeError:
                    def _safe_sort_key(val: Any) -> str | None:
                        if val is None:
                            return None
                        try:
                            na = pd.isna(val)
                            if isinstance(na, bool) and na:
                                return None
                        except Exception:
                            pass
                        return str(val)

                    target = pdf.sort_values(
                        by=sort_by,
                        ascending=ascending,
                        na_position="last",
                        kind="mergesort",
                        key=lambda s: s.map(_safe_sort_key),
                    )
        fields = build_table_fields(target, var_name, offset, limit)
        return {
            "ok": True,
            "offset": offset,
            "limit": limit,
            "sort_by": sort_by,
            "sort_dir": sort_dir,
            **fields,
        }

    def set_cwd(self, params: dict[str, Any]) -> dict[str, Any]:
        path = params.get("path", "")
        if path and os.path.isdir(path):
            os.chdir(path)
        self._ensure_cwd_in_sys_path()
        return {"ok": True, "cwd": os.getcwd()}

    def attach_db(self, params: dict[str, Any]) -> dict[str, Any]:
        return self.sql.attach_db(params)

    def detach_db(self, params: dict[str, Any]) -> dict[str, Any]:
        return self.sql.detach_db(params)

    def list_connections(self) -> dict[str, Any]:
        return self.sql.list_connections()

    def list_vars(self) -> dict[str, Any]:
        return list_namespace_vars(self.namespace)

    def complete(self, params: dict[str, Any]) -> dict[str, Any]:
        return complete_code(params, self.namespace)

    def lint(self, params: dict[str, Any]) -> dict[str, Any]:
        code = params.get("code", "")
        strict = bool(params.get("strict", False))
        known_symbols = params.get("known_symbols") or []
        return lint_code(
            code,
            self.namespace,
            strict=strict,
            known_symbols=known_symbols,
        )

    def hover(self, params: dict[str, Any]) -> dict[str, Any]:
        code = params.get("code", "")
        line = int(params.get("line", 1))
        col = int(params.get("col", 0))
        return hover_code(code, line, col, self.namespace)

    def format_python(self, params: dict[str, Any]) -> dict[str, Any]:
        code = params.get("code", "")
        return format_code(code)

    def ai_context(self) -> dict[str, Any]:
        return build_ai_context(self.namespace, self.sql, self._last_error)

    def reset(self) -> dict[str, Any]:
        self._displayed_objs = []
        self.namespace.clear()
        self.namespace = self._build_default_namespace()
        self._last_error = None
        self.sql.reset()
        plt.close("all")
        gc.collect()
        return {"ok": True}

    def debug_set_breakpoints(self, params: dict[str, Any]) -> dict[str, Any]:
        source_id = str(params.get("source_id") or params.get("cell_id") or "")
        lines = params.get("lines") or []
        verified = self.debugger.set_breakpoints(source_id, lines)
        return {"ok": True, "source_id": source_id, "lines": verified}

    def debug_command(self, params: dict[str, Any]) -> dict[str, Any]:
        action = str(params.get("action") or "continue")
        expr = params.get("expr")
        return self.debugger.command(action, expr=expr)

    def debug_state(self) -> dict[str, Any]:
        return self.debugger.get_state()

    def dispatch(
        self,
        req: dict[str, Any],
        emit: EmitFn | None = None,
    ) -> dict[str, Any]:
        req_id = req.get("id")
        method = req.get("method")
        params = req.get("params") or {}
        try:
            if method == "ping":
                res = {
                    "status": "ok",
                    "protocol_version": PROTOCOL_VERSION,
                    "python_version": sys.version.split()[0],
                    "pid": os.getpid(),
                    "adapters": self.adapters.list_output_adapters(),
                }
            elif method == "run_python":
                res = self.run_python(params, emit=emit)
            elif method == "debug_set_breakpoints":
                res = self.debug_set_breakpoints(params)
            elif method == "debug_command":
                res = self.debug_command(params)
            elif method == "debug_state":
                res = self.debug_state()
            elif method == "run_sql":
                res = self.run_sql(params)
            elif method == "fetch_rows":
                res = self.fetch_rows(params)
            elif method == "list_vars":
                res = self.list_vars()
            elif method == "complete":
                res = self.complete(params)
            elif method == "lint":
                res = self.lint(params)
            elif method == "hover":
                res = self.hover(params)
            elif method == "format_python":
                res = self.format_python(params)
            elif method == "ai_context":
                res = self.ai_context()
            elif method == "set_cwd":
                res = self.set_cwd(params)
            elif method == "attach_db":
                res = self.attach_db(params)
            elif method == "detach_db":
                res = self.detach_db(params)
            elif method == "list_connections":
                res = self.list_connections()
            elif method == "reset":
                res = self.reset()
            else:
                return {
                    "jsonrpc": "2.0",
                    "id": req_id,
                    "error": {"code": -32601, "message": f"Unknown method: {method}"},
                }
            return {"jsonrpc": "2.0", "id": req_id, "result": res}
        except Exception as exc:
            return {
                "jsonrpc": "2.0",
                "id": req_id,
                "error": {
                    "code": -32000,
                    "message": str(exc),
                    "traceback": traceback.format_exc(),
                },
            }
