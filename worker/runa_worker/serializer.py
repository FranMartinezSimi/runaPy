"""Tabular serialization, basic numeric stats, Matplotlib capture & var inspection."""

import base64
import io
import math
import sys
from typing import Any

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import pandas as pd

try:
    import polars as pl
except ImportError:
    pl = None


def is_dataframe(obj: Any) -> bool:
    if isinstance(obj, pd.DataFrame):
        return True
    if pl is not None and isinstance(obj, pl.DataFrame):
        return True
    return False


def is_series(obj: Any) -> bool:
    if isinstance(obj, pd.Series):
        return True
    if pl is not None and isinstance(obj, pl.Series):
        return True
    return False


def is_tabular(obj: Any) -> bool:
    return is_dataframe(obj) or is_series(obj)


def to_pandas_view(obj: Any) -> pd.DataFrame:
    if isinstance(obj, pd.DataFrame):
        return obj
    if pl is not None and isinstance(obj, pl.DataFrame):
        return obj.to_pandas()
    if isinstance(obj, pd.Series):
        if not isinstance(obj.index, pd.RangeIndex) or obj.index.name is not None:
            return obj.reset_index()
        return obj.to_frame()
    if pl is not None and isinstance(obj, pl.Series):
        return obj.to_frame().to_pandas()
    raise TypeError(f"Object of type {type(obj).__name__} is not tabular")


def serialize_cell_value(val: Any) -> Any:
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


def build_table_fields(
    df_obj: Any, var_name: str | None, offset: int = 0, limit: int = 100
) -> dict[str, Any]:
    pdf = to_pandas_view(df_obj)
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
                        "mean": serialize_cell_value(round(float(valid.mean()), 4)),
                        "min": serialize_cell_value(round(float(valid.min()), 4)),
                        "max": serialize_cell_value(round(float(valid.max()), 4)),
                        "std": serialize_cell_value(
                            round(float(valid.std()), 4) if len(valid) > 1 else 0.0
                        ),
                    }
                )
    page = pdf.iloc[offset : offset + limit]
    rows = [
        [serialize_cell_value(v) for v in row]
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


def capture_figures() -> list[str]:
    images: list[str] = []
    for fig_num in plt.get_fignums():
        fig = plt.figure(fig_num)
        buf = io.BytesIO()
        fig.savefig(buf, format="png", dpi=144, bbox_inches="tight")
        buf.seek(0)
        images.append(base64.b64encode(buf.read()).decode("ascii"))
    plt.close("all")
    return images


def list_namespace_vars(namespace: dict[str, Any]) -> dict[str, Any]:
    ignored = {"pd", "pl", "duckdb", "plt", "display", "__builtins__"}
    items: list[dict[str, Any]] = []
    for k, v in namespace.items():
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
