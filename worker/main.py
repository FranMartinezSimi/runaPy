#!/usr/bin/env python3
"""
Lightweight Python + DuckDB worker over Unix Domain Socket (JSON-RPC 2.0).
No ZeroMQ, no Jupyter protocol overhead. stdout/stderr stay decoupled from IPC.
"""

import argparse
import ast
import base64
import contextlib
import gc
import io
import json
import math
import os
import re
import signal
import socket
import sys
import time
import traceback
from typing import Any

import duckdb
import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import pandas as pd

try:
    import polars as pl
except ImportError:
    pl = None

try:
    import jedi
except ImportError:
    jedi = None


class WorkerEngine:
    def __init__(self) -> None:
        self.namespace: dict[str, Any] = {
            "pd": pd,
            "duckdb": duckdb,
            "plt": plt,
        }
        if pl is not None:
            self.namespace["pl"] = pl
        self.conn = duckdb.connect(database=":memory:")
        self._registered_tables: set[str] = set()
        self._attached_dbs: dict[str, dict[str, Any]] = {}

    def _is_dataframe(self, obj: Any) -> bool:
        if isinstance(obj, pd.DataFrame):
            return True
        if pl is not None and isinstance(obj, pl.DataFrame):
            return True
        return False

    def _is_series(self, obj: Any) -> bool:
        if isinstance(obj, pd.Series):
            return True
        if pl is not None and isinstance(obj, pl.Series):
            return True
        return False

    def _is_tabular(self, obj: Any) -> bool:
        return self._is_dataframe(obj) or self._is_series(obj)

    def _to_pandas_view(self, obj: Any) -> pd.DataFrame:
        if isinstance(obj, pd.DataFrame):
            return obj
        if pl is not None and isinstance(obj, pl.DataFrame):
            return obj.to_pandas()
        if isinstance(obj, pd.Series):
            # Preserve meaningful index (e.g. groupby result) as a visible column
            if not isinstance(obj.index, pd.RangeIndex) or obj.index.name is not None:
                return obj.reset_index()
            return obj.to_frame()
        if pl is not None and isinstance(obj, pl.Series):
            return obj.to_frame().to_pandas()
        raise TypeError(f"Object of type {type(obj).__name__} is not tabular")

    def _serialize_cell_value(self, val: Any) -> Any:
        if val is None:
            return None
        if hasattr(val, "item") and callable(val.item):
            try:
                val = val.item()
            except Exception:
                pass
        if isinstance(val, bool):
            return val
        if isinstance(val, float):
            if math.isnan(val) or math.isinf(val):
                return None
            return val
        if isinstance(val, (int, str)):
            return val
        try:
            na = pd.isna(val)
            if isinstance(na, bool) and na:
                return None
        except Exception:
            pass
        return str(val)

    def _sync_duckdb_tables(self) -> None:
        """Register all Pandas/Polars DataFrames in self.namespace into DuckDB (zero-copy)."""
        current_dfs: dict[str, Any] = {}
        for name, obj in self.namespace.items():
            if name.startswith("_"):
                continue
            if self._is_dataframe(obj):
                current_dfs[name] = obj

        # Unregister stale views that were removed or overwritten with non-DataFrames
        for old_name in list(self._registered_tables):
            if old_name not in current_dfs:
                try:
                    self.conn.unregister(old_name)
                except Exception:
                    pass
                self._registered_tables.discard(old_name)

        # Explicitly register every DataFrame so DuckDB resolves it deterministically
        for name, df in current_dfs.items():
            self.conn.register(name, df)
            self._registered_tables.add(name)

    def _build_table_fields(
        self, df_obj: Any, var_name: str | None, offset: int = 0, limit: int = 100
    ) -> dict[str, Any]:
        pdf = self._to_pandas_view(df_obj)
        total_rows = int(len(pdf))
        columns = []
        numeric_stats = []
        for col in pdf.columns:
            series = pdf[col]
            null_pct = (
                round(float(series.isna().mean()) * 100, 1) if total_rows > 0 else 0.0
            )
            columns.append(
                {
                    "name": str(col),
                    "dtype": str(series.dtype),
                    "null_pct": null_pct,
                }
            )
            if (
                total_rows > 0
                and pd.api.types.is_numeric_dtype(series)
                and not pd.api.types.is_bool_dtype(series)
            ):
                valid = series.dropna()
                if len(valid) > 0:
                    numeric_stats.append(
                        {
                            "name": str(col),
                            "count": int(len(valid)),
                            "mean": self._serialize_cell_value(round(float(valid.mean()), 4)),
                            "min": self._serialize_cell_value(round(float(valid.min()), 4)),
                            "max": self._serialize_cell_value(round(float(valid.max()), 4)),
                            "std": self._serialize_cell_value(
                                round(float(valid.std()), 4) if len(valid) > 1 else 0.0
                            ),
                        }
                    )
        page = pdf.iloc[offset : offset + limit]
        rows = [
            [self._serialize_cell_value(v) for v in row]
            for row in page.itertuples(index=False, name=None)
        ]
        mem_bytes = int(pdf.memory_usage(deep=True).sum()) if total_rows > 0 else 0
        payload: dict[str, Any] = {
            "kind": "table",
            "total_rows": total_rows,
            "columns": columns,
            "numeric_stats": numeric_stats,
            "rows": rows,
            "memory_bytes": mem_bytes,
        }
        if var_name is not None:
            payload["var_name"] = var_name
        return payload

    def _capture_figures(self) -> list[str]:
        images: list[str] = []
        for fig_num in plt.get_fignums():
            fig = plt.figure(fig_num)
            buf = io.BytesIO()
            fig.savefig(buf, format="png", dpi=144, bbox_inches="tight")
            buf.seek(0)
            images.append(base64.b64encode(buf.read()).decode("ascii"))
        plt.close("all")
        return images

    def run_python(self, params: dict[str, Any]) -> dict[str, Any]:
        code = params.get("code", "")
        t0 = time.perf_counter()
        stdout_buf = io.StringIO()
        stderr_buf = io.StringIO()
        result_obj: Any = None
        result_var: str | None = None
        error_type: str | None = None
        error_msg: str | None = None
        tb_str: str | None = None

        try:
            tree = ast.parse(code, filename="<cell>", mode="exec")
            last_expr = None
            if tree.body and isinstance(tree.body[-1], ast.Expr):
                last_expr = ast.Expression(body=tree.body.pop().value)
                ast.fix_missing_locations(last_expr)

            # Track last assigned variable name if no trailing expression
            if last_expr is None and tree.body and isinstance(tree.body[-1], ast.Assign):
                target = tree.body[-1].targets[0]
                if isinstance(target, ast.Name):
                    result_var = target.id
            elif last_expr is not None and isinstance(last_expr.body, ast.Name):
                result_var = last_expr.body.id

            with contextlib.redirect_stdout(stdout_buf), contextlib.redirect_stderr(
                stderr_buf
            ):
                if tree.body:
                    exec(compile(tree, "<cell>", "exec"), self.namespace)
                if last_expr is not None:
                    result_obj = eval(
                        compile(last_expr, "<cell>", "eval"), self.namespace
                    )
                elif result_var and result_var in self.namespace:
                    result_obj = self.namespace[result_var]
        except KeyboardInterrupt:
            error_type = "KeyboardInterrupt"
            error_msg = "Ejecución cancelada por el usuario"
            tb_str = "KeyboardInterrupt: ejecución detenida limpiamente (SIGINT)."
        except Exception as exc:
            error_type = type(exc).__name__
            error_msg = str(exc)
            tb_str = traceback.format_exc()

        duration_ms = round((time.perf_counter() - t0) * 1000, 1)
        images = self._capture_figures()

        res: dict[str, Any] = {
            "ok": error_type is None,
            "kind": "empty",
            "duration_ms": duration_ms,
            "stdout": stdout_buf.getvalue(),
            "stderr": stderr_buf.getvalue(),
        }

        if error_type is not None:
            res["error_type"] = error_type
            res["error_msg"] = error_msg
            res["traceback"] = tb_str
            return res

        if images:
            res["images_png_base64"] = images
            res["image_png_base64"] = images[-1]

        if result_obj is not None and self._is_tabular(result_obj):
            res.update(self._build_table_fields(result_obj, result_var, 0, 100))
        elif images:
            res["kind"] = "image"
            if result_var is not None:
                res["var_name"] = result_var
        elif result_obj is not None:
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
        sql = params.get("sql", "").strip().rstrip(";")
        out_var = params.get("out_var") or "sql_result"
        sample_limit = params.get("sample_limit")
        output_format = params.get("output_format", "pandas")

        t0 = time.perf_counter()
        res: dict[str, Any] = {
            "ok": True,
            "kind": "empty",
            "var_name": out_var,
            "duration_ms": 0.0,
            "stdout": "",
            "stderr": "",
        }

        try:
            # Explicitly register all Python DataFrames (Pandas/Polars) into DuckDB
            self._sync_duckdb_tables()

            rel = self.conn.sql(sql)
            if rel is not None:
                full_row_count: int | None = None
                is_sampled = False

                if sample_limit is not None and int(sample_limit) > 0:
                    limit_val = int(sample_limit)
                    try:
                        full_row_count = int(len(rel))
                    except Exception:
                        try:
                            rows_cnt = rel.aggregate("count(*)").fetchall()
                            full_row_count = int(rows_cnt[0][0]) if rows_cnt else None
                        except Exception:
                            full_row_count = None
                    if full_row_count is None or full_row_count > limit_val:
                        rel = rel.limit(limit_val)
                        is_sampled = True

                if output_format == "polars" and pl is not None:
                    df = rel.pl()
                else:
                    df = rel.df()

                self.namespace[out_var] = df
                self.conn.register(out_var, df)
                self._registered_tables.add(out_var)

                table_fields = self._build_table_fields(df, out_var, 0, 100)
                res.update(table_fields)
                res["is_sampled"] = is_sampled
                res["full_row_count"] = (
                    full_row_count
                    if full_row_count is not None
                    else table_fields["total_rows"]
                )
        except KeyboardInterrupt:
            res["ok"] = False
            res["kind"] = "empty"
            res["error_type"] = "KeyboardInterrupt"
            res["error_msg"] = "Consulta SQL cancelada por el usuario"
            res["traceback"] = "KeyboardInterrupt: consulta detenida limpiamente."
        except Exception as exc:
            res["ok"] = False
            res["kind"] = "empty"
            res["error_type"] = type(exc).__name__
            res["error_msg"] = str(exc)
            res["traceback"] = traceback.format_exc()

        res["duration_ms"] = round((time.perf_counter() - t0) * 1000, 1)
        return res

    def fetch_rows(self, params: dict[str, Any]) -> dict[str, Any]:
        var_name = params.get("var_name", "")
        offset = int(params.get("offset", 0))
        limit = int(params.get("limit", 100))
        sort_by = params.get("sort_by")
        sort_dir = params.get("sort_dir", "asc")
        if var_name not in self.namespace:
            raise KeyError(f"Variable '{var_name}' no encontrada en memoria")
        target = self.namespace[var_name]
        if sort_by:
            pdf = self._to_pandas_view(target)
            if sort_by in pdf.columns:
                target = pdf.sort_values(
                    by=sort_by,
                    ascending=(sort_dir != "desc"),
                    na_position="last",
                    kind="mergesort",
                )
        fields = self._build_table_fields(target, var_name, offset, limit)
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
        return {"ok": True, "cwd": os.getcwd()}

    def attach_db(self, params: dict[str, Any]) -> dict[str, Any]:
        alias = re.sub(r"[^a-zA-Z0-9_]", "_", params.get("alias", "").strip())
        db_type = (params.get("db_type") or "sqlite").lower().strip()
        conn_str = (params.get("conn_str") or "").strip()
        read_only = bool(params.get("read_only", True))

        if not alias:
            raise ValueError("El alias de la conexión no puede estar vacío")
        if not conn_str:
            raise ValueError("La ruta o cadena de conexión no puede estar vacía")
        if db_type not in {"sqlite", "postgres", "mysql", "duckdb"}:
            raise ValueError(f"Tipo de DB no soportado: {db_type}")

        # Detach previous alias if replacing
        if alias in self._attached_dbs:
            try:
                self.conn.execute(f"DETACH {alias}")
            except Exception:
                pass

        if db_type in {"sqlite", "postgres", "mysql"}:
            self.conn.execute(f"INSTALL {db_type}")
            self.conn.execute(f"LOAD {db_type}")

        escaped = conn_str.replace("'", "''")
        opts: list[str] = []
        if db_type != "duckdb":
            opts.append(f"TYPE {db_type.upper()}")
        if read_only:
            opts.append("READ_ONLY")
        opt_clause = f" ({', '.join(opts)})" if opts else ""
        self.conn.execute(f"ATTACH '{escaped}' AS {alias}{opt_clause}")

        tables: list[str] = []
        try:
            rows = self.conn.execute(
                f"SELECT table_name FROM information_schema.tables WHERE table_catalog = '{alias}' LIMIT 50"
            ).fetchall()
            tables = [str(r[0]) for r in rows]
        except Exception:
            tables = []

        info = {
            "alias": alias,
            "db_type": db_type,
            "read_only": read_only,
            "tables": tables,
        }
        self._attached_dbs[alias] = info
        return {"ok": True, "connection": info}

    def detach_db(self, params: dict[str, Any]) -> dict[str, Any]:
        alias = re.sub(r"[^a-zA-Z0-9_]", "_", params.get("alias", "").strip())
        if alias:
            try:
                self.conn.execute(f"DETACH {alias}")
            except Exception:
                pass
            self._attached_dbs.pop(alias, None)
        return {"ok": True}

    def list_connections(self) -> dict[str, Any]:
        return {"connections": list(self._attached_dbs.values())}

    def list_vars(self) -> dict[str, Any]:
        ignored = {"pd", "pl", "duckdb", "plt", "__builtins__"}
        items: list[dict[str, Any]] = []
        for k, v in self.namespace.items():
            if k.startswith("_") or k in ignored:
                continue
            if isinstance(v, pd.DataFrame):
                items.append(
                    {
                        "name": k,
                        "dtype": "DataFrame",
                        "summary": f"{len(v):,} × {len(v.columns)}",
                        "memory_bytes": int(v.memory_usage(deep=True).sum()),
                        "is_tabular": True,
                        "columns": [str(c) for c in v.columns],
                    }
                )
            elif pl is not None and isinstance(v, pl.DataFrame):
                items.append(
                    {
                        "name": k,
                        "dtype": "pl.DataFrame",
                        "summary": f"{v.height:,} × {v.width}",
                        "memory_bytes": int(v.estimated_size()),
                        "is_tabular": True,
                        "columns": [str(c) for c in v.columns],
                    }
                )
            elif isinstance(v, pd.Series):
                items.append(
                    {
                        "name": k,
                        "dtype": "Series",
                        "summary": f"{len(v):,} filas",
                        "memory_bytes": int(v.memory_usage(deep=True)),
                        "is_tabular": True,
                    }
                )
            elif pl is not None and isinstance(v, pl.Series):
                items.append(
                    {
                        "name": k,
                        "dtype": "pl.Series",
                        "summary": f"{len(v):,} filas",
                        "memory_bytes": int(v.estimated_size()),
                        "is_tabular": True,
                    }
                )
            elif isinstance(v, (int, float, str, bool, list, dict, tuple, set)):
                items.append(
                    {
                        "name": k,
                        "dtype": type(v).__name__,
                        "summary": repr(v)[:48],
                        "memory_bytes": sys.getsizeof(v),
                        "is_tabular": False,
                    }
                )
        return {"vars": items}

    def complete(self, params: dict[str, Any]) -> dict[str, Any]:
        code = params.get("code", "")
        line = int(params.get("line", 1))
        col = int(params.get("col", 0))

        lines = code.splitlines()
        prefix_line = lines[line - 1][:col] if 1 <= line <= len(lines) else ""

        # Live DataFrame column completion inside df["... or df['...
        col_match = re.search(r"([A-Za-z_][A-Za-z0-9_]*)\[\s*['\"]([^'\"]*)$", prefix_line)
        if col_match:
            var_name, typed = col_match.group(1), col_match.group(2)
            obj = self.namespace.get(var_name)
            if obj is not None and self._is_dataframe(obj):
                pdf = self._to_pandas_view(obj)
                items = []
                for c in pdf.columns:
                    cname = str(c)
                    if typed.lower() in cname.lower():
                        items.append(
                            {
                                "label": cname,
                                "type": "property",
                                "detail": str(pdf[c].dtype),
                            }
                        )
                return {"items": items[:50]}

        if jedi is None:
            return {"items": []}

        try:
            interp = jedi.Interpreter(code, [self.namespace])
            completions = interp.complete(line, col)
            items = []
            for comp in completions[:40]:
                if comp.name.startswith("_") and not prefix_line.endswith("_"):
                    continue
                kind = comp.type or "variable"
                if kind == "statement":
                    kind = "variable"
                items.append(
                    {
                        "label": comp.name,
                        "type": kind,
                        "detail": comp.type or "",
                    }
                )
            return {"items": items}
        except Exception:
            return {"items": []}

    def reset(self) -> dict[str, Any]:
        self.namespace.clear()
        self.namespace = {"pd": pd, "duckdb": duckdb, "plt": plt}
        if pl is not None:
            self.namespace["pl"] = pl
        try:
            self.conn.close()
        except Exception:
            pass
        self.conn = duckdb.connect(database=":memory:")
        self._registered_tables.clear()
        self._attached_dbs.clear()
        plt.close("all")
        gc.collect()
        return {"ok": True}

    def dispatch(self, req: dict[str, Any]) -> dict[str, Any]:
        req_id = req.get("id")
        method = req.get("method")
        params = req.get("params") or {}
        try:
            if method == "ping":
                res = {
                    "status": "ok",
                    "python_version": sys.version.split()[0],
                    "pid": os.getpid(),
                }
            elif method == "run_python":
                res = self.run_python(params)
            elif method == "run_sql":
                res = self.run_sql(params)
            elif method == "fetch_rows":
                res = self.fetch_rows(params)
            elif method == "list_vars":
                res = self.list_vars()
            elif method == "complete":
                res = self.complete(params)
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


def serve(socket_path: str) -> None:
    if os.path.exists(socket_path):
        os.unlink(socket_path)

    engine = WorkerEngine()
    server = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    server.bind(socket_path)
    server.listen(4)

    # Restore default SIGINT handling during cell execution
    signal.signal(signal.SIGINT, signal.default_int_handler)

    try:
        while True:
            conn, _ = server.accept()
            with conn:
                reader = conn.makefile("r", encoding="utf-8")
                writer = conn.makefile("w", encoding="utf-8")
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
                        json.dumps(resp, ensure_ascii=False, allow_nan=False) + "\n"
                    )
                    writer.flush()
    finally:
        server.close()
        if os.path.exists(socket_path):
            os.unlink(socket_path)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--socket", required=True)
    args = parser.parse_args()
    serve(args.socket)
