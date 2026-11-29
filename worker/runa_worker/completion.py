"""4-layer Python completion: DataFrame columns, local files, Jedi, and fallback."""

import os
import re
from typing import Any

import pandas as pd

from .serializer import is_dataframe, to_pandas_view

try:
    import jedi
except ImportError:
    jedi = None

DATA_FILE_EXTS = {
    ".csv",
    ".parquet",
    ".xlsx",
    ".xls",
    ".json",
    ".tsv",
    ".duckdb",
    ".db",
    ".sqlite",
    ".txt",
    ".py",
    ".ipynb",
}


def _describe_runtime_val(val: Any) -> str:
    if is_dataframe(val):
        try:
            return f"DataFrame ({val.shape[0]}×{val.shape[1]})"
        except Exception:
            return "DataFrame"
    if isinstance(val, pd.Series):
        return f"Series ({len(val)})"
    if callable(val):
        return "function"
    return type(val).__name__


def complete_code(params: dict[str, Any], namespace: dict[str, Any]) -> dict[str, Any]:
    code = params.get("code", "")
    line = int(params.get("line", 1))
    col = int(params.get("col", 0))

    lines = code.splitlines()
    prefix_line = lines[line - 1][:col] if 1 <= line <= len(lines) else ""

    # 1. Live DataFrame column completion inside df["..., df[["a", "..., or df.loc[:, "...
    col_match = re.search(
        r"([A-Za-z_][A-Za-z0-9_]*)(?:\.loc|\.iloc)?\[(?:[^\]\n]*,\s*|\[[^\]\n]*)?['\"]([^'\"]*)$",
        prefix_line,
    )
    if col_match:
        var_name, typed = col_match.group(1), col_match.group(2)
        obj = namespace.get(var_name)
        if obj is not None and is_dataframe(obj):
            pdf = to_pandas_view(obj)
            items = []
            for c in pdf.columns:
                cname = str(c)
                if typed.lower() in cname.lower():
                    items.append(
                        {
                            "label": cname,
                            "type": "property",
                            "detail": str(pdf[c].dtype),
                            "boost": 3,
                        }
                    )
            return {"items": items[:60]}

    # 2. Local file path completion inside quotes (e.g. pd.read_csv("..."))
    str_match = re.search(r"['\"]([^'\"\n]*)$", prefix_line)
    if str_match:
        typed_path = str_match.group(1)
        try:
            cwd = os.getcwd()
            entries = []
            for name in sorted(os.listdir(cwd)):
                if name.startswith("."):
                    continue
                ext = os.path.splitext(name)[1].lower()
                if ext in DATA_FILE_EXTS and typed_path.lower() in name.lower():
                    entries.append(
                        {
                            "label": name,
                            "type": "text",
                            "detail": ext.lstrip(".") or "archivo",
                            "boost": 2,
                        }
                    )
            if entries:
                return {"items": entries[:40]}
        except Exception:
            pass
        return {"items": []}

    # 3. Jedi interpreter enriched with live runtime namespace
    if jedi is not None:
        try:
            interp = jedi.Interpreter(code, [namespace])
            completions = interp.complete(line, col)
            items = []
            seen: set[str] = set()
            for comp in completions[:50]:
                if comp.name in seen:
                    continue
                if comp.name.startswith("_") and not prefix_line.endswith("_"):
                    continue
                seen.add(comp.name)
                kind = comp.type or "variable"
                if kind == "statement":
                    kind = "variable"
                detail = comp.type or ""
                boost = 0
                if comp.name in namespace:
                    detail = _describe_runtime_val(namespace[comp.name])
                    boost = 2
                items.append(
                    {
                        "label": comp.name,
                        "type": kind,
                        "detail": detail,
                        "boost": boost,
                    }
                )
            if items:
                return {"items": items}
        except Exception:
            pass

    # 4. Fallback: direct namespace / attribute introspection
    dot_match = re.search(r"([A-Za-z_][A-Za-z0-9_]*)\.([A-Za-z0-9_]*)$", prefix_line)
    if dot_match:
        obj_name, attr_prefix = dot_match.group(1), dot_match.group(2)
        obj = namespace.get(obj_name)
        if obj is not None:
            items = []
            for attr in dir(obj):
                if attr.startswith("_") and not attr_prefix.startswith("_"):
                    continue
                if attr.lower().startswith(attr_prefix.lower()):
                    items.append({"label": attr, "type": "property", "detail": obj_name})
            return {"items": items[:50]}

    word_match = re.search(r"([A-Za-z_][A-Za-z0-9_]*)$", prefix_line)
    if word_match:
        w = word_match.group(1).lower()
        items = []
        for k, v in namespace.items():
            if k.startswith("_"):
                continue
            if k.lower().startswith(w):
                items.append(
                    {
                        "label": k,
                        "type": "variable",
                        "detail": _describe_runtime_val(v),
                        "boost": 2,
                    }
                )
        return {"items": items[:40]}

    return {"items": []}
