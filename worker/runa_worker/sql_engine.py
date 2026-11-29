"""DuckDB in-memory SQL engine with zero-copy DataFrame sync and ATTACH management."""

import re
import time
import traceback
from typing import Any

import duckdb

from .serializer import build_table_fields, is_dataframe, pl


class SqlSession:
    def __init__(self) -> None:
        self.conn = duckdb.connect(database=":memory:")
        self.registered_tables: set[str] = set()
        self.attached_dbs: dict[str, dict[str, Any]] = {}

    def sync_tables(self, namespace: dict[str, Any]) -> None:
        """Register all Pandas/Polars DataFrames in namespace into DuckDB (zero-copy)."""
        current_dfs: dict[str, Any] = {}
        for name, obj in namespace.items():
            if name.startswith("_"):
                continue
            if is_dataframe(obj):
                current_dfs[name] = obj

        for old_name in list(self.registered_tables):
            if old_name not in current_dfs:
                try:
                    self.conn.unregister(old_name)
                except Exception:
                    pass
                self.registered_tables.discard(old_name)

        for name, df in current_dfs.items():
            self.conn.register(name, df)
            self.registered_tables.add(name)

    def run_sql(
        self, params: dict[str, Any], namespace: dict[str, Any]
    ) -> dict[str, Any]:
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
            self.sync_tables(namespace)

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

                namespace[out_var] = df
                self.conn.register(out_var, df)
                self.registered_tables.add(out_var)

                table_fields = build_table_fields(df, out_var, 0, 100)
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

        if alias in self.attached_dbs:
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
        self.attached_dbs[alias] = info
        return {"ok": True, "connection": info}

    def detach_db(self, params: dict[str, Any]) -> dict[str, Any]:
        alias = re.sub(r"[^a-zA-Z0-9_]", "_", params.get("alias", "").strip())
        if alias:
            try:
                self.conn.execute(f"DETACH {alias}")
            except Exception:
                pass
            self.attached_dbs.pop(alias, None)
        return {"ok": True}

    def list_connections(self) -> dict[str, Any]:
        return {"connections": list(self.attached_dbs.values())}

    def reset(self) -> None:
        try:
            self.conn.close()
        except Exception:
            pass
        self.conn = duckdb.connect(database=":memory:")
        self.registered_tables.clear()
        self.attached_dbs.clear()
