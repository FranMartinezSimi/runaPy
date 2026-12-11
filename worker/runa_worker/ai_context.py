"""Schema-only live RAM context builder for on-demand AI suggestions.

Strictly avoids leaking row values (0 data rows) and avoids expensive operations
such as `DataFrame.memory_usage(deep=True)`. Output is strictly budgeted in size.
"""

import types
from typing import Any

from .serializer import is_dataframe, is_series, pl

MAX_DATAFRAMES = 20
MAX_COLS_PER_DF = 40
MAX_OTHER_VARS = 30
MAX_TRACEBACK_CHARS = 1200
MAX_SUMMARY_CHARS = 8000

_SKIP_NAMES = frozenset({"pd", "duckdb", "plt", "pl", "__runa_shell__"})


def _extract_df_schema(name: str, obj: Any) -> dict[str, Any] | None:
    try:
        if pl is not None and isinstance(obj, pl.DataFrame):
            rows, cols = obj.shape
            col_specs = [
                {"name": str(c), "dtype": str(dt)}
                for c, dt in list(obj.schema.items())[:MAX_COLS_PER_DF]
            ]
            return {
                "name": name,
                "kind": "polars.DataFrame",
                "rows": int(rows),
                "cols": int(cols),
                "columns": col_specs,
            }
        if is_dataframe(obj):
            rows, cols = obj.shape
            col_specs = [
                {"name": str(c), "dtype": str(dt)}
                for c, dt in list(obj.dtypes.items())[:MAX_COLS_PER_DF]
            ]
            return {
                "name": name,
                "kind": "pandas.DataFrame",
                "rows": int(rows),
                "cols": int(cols),
                "columns": col_specs,
            }
        if is_series(obj):
            length = len(obj)
            dtype = str(getattr(obj, "dtype", type(obj).__name__))
            series_name = getattr(obj, "name", None)
            col_label = str(series_name) if series_name is not None else name
            return {
                "name": name,
                "kind": "Series",
                "rows": int(length),
                "cols": 1,
                "columns": [{"name": col_label, "dtype": dtype}],
            }
    except Exception:
        return None
    return None


def _describe_non_tabular(val: Any) -> str:
    tname = type(val).__name__
    shape = getattr(val, "shape", None)
    if isinstance(shape, tuple):
        dtype = getattr(val, "dtype", None)
        if dtype is not None:
            return f"{tname}(shape={shape}, dtype={dtype})"
        return f"{tname}(shape={shape})"
    if isinstance(val, (list, tuple, set, dict)):
        return f"{tname}(len={len(val)})"
    if isinstance(val, (int, float, bool)):
        return f"{tname}"
    if isinstance(val, str):
        return f"str(len={len(val)})"
    return tname


def build_ai_context(
    namespace: dict[str, Any],
    sql_session: Any = None,
    last_error: dict[str, str] | None = None,
) -> dict[str, Any]:
    """Build a compact, privacy-safe (schema-only, 0 data rows) summary of live RAM."""
    dataframes: list[dict[str, Any]] = []
    variables: list[dict[str, str]] = []

    for name, val in namespace.items():
        if name.startswith("_") or name in _SKIP_NAMES:
            continue
        if isinstance(val, types.ModuleType):
            continue

        df_info = _extract_df_schema(name, val)
        if df_info is not None:
            if len(dataframes) < MAX_DATAFRAMES:
                dataframes.append(df_info)
            continue

        if len(variables) < MAX_OTHER_VARS:
            variables.append({"name": name, "type": _describe_non_tabular(val)})

    duckdb_tables: list[str] = []
    if sql_session is not None:
        attached = getattr(sql_session, "attached_dbs", None) or {}
        for alias, meta in attached.items():
            for tbl in (meta.get("tables") or [])[:20]:
                duckdb_tables.append(f"{alias}.{tbl}")

    err_payload: dict[str, str] | None = None
    if last_error:
        tb = (last_error.get("traceback") or "").strip()
        if len(tb) > MAX_TRACEBACK_CHARS:
            tb = "...\n" + tb[-MAX_TRACEBACK_CHARS:]
        err_payload = {
            "error_type": str(last_error.get("error_type") or ""),
            "error_msg": str(last_error.get("error_msg") or ""),
            "traceback": tb,
        }

    lines: list[str] = []
    if dataframes:
        lines.append("DataFrames / Series in RAM (schema only):")
        for df in dataframes:
            cols_txt = ", ".join(f"{c['name']}:{c['dtype']}" for c in df["columns"])
            if df["cols"] > len(df["columns"]):
                cols_txt += f", ... (+{df['cols'] - len(df['columns'])} cols)"
            lines.append(
                f"  - {df['name']} ({df['rows']}x{df['cols']} {df['kind']}): [{cols_txt}]"
            )

    if variables:
        var_txt = ", ".join(f"{v['name']}:{v['type']}" for v in variables)
        lines.append(f"Other variables in RAM: {var_txt}")

    if duckdb_tables:
        lines.append(f"DuckDB attached tables: {', '.join(duckdb_tables[:30])}")

    if err_payload:
        lines.append(
            f"Last cell error: {err_payload['error_type']}: {err_payload['error_msg']}"
        )
        if err_payload["traceback"]:
            lines.append(err_payload["traceback"])

    summary = "\n".join(lines)
    if len(summary) > MAX_SUMMARY_CHARS:
        summary = summary[:MAX_SUMMARY_CHARS] + "\n...[truncated]"

    return {
        "dataframes": dataframes,
        "variables": variables,
        "duckdb_tables": duckdb_tables,
        "last_error": err_payload,
        "summary": summary,
    }
