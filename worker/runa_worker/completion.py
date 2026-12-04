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


IGNORED_DIRS = {".git", ".venv", "venv", "__pycache__", "node_modules", ".pytest_cache"}


def _format_size(nbytes: int) -> str:
    if nbytes < 1024:
        return f"{nbytes} B"
    if nbytes < 1024 * 1024:
        return f"{nbytes / 1024:.1f} KB"
    return f"{nbytes / (1024 * 1024):.1f} MB"


def _complete_file_paths(typed_path: str) -> list[dict[str, Any]]:
    """Navigate relative (../, ./, sub/) or absolute paths from current working directory."""
    cwd = os.getcwd()
    if "/" in typed_path:
        dir_part, name_prefix = typed_path.rsplit("/", 1)
        if typed_path.startswith("/"):
            search_dir = dir_part or "/"
        else:
            search_dir = os.path.normpath(os.path.join(cwd, dir_part or "."))
    else:
        name_prefix = typed_path
        search_dir = cwd

    if not os.path.isdir(search_dir):
        return []

    prefix_low = name_prefix.lower()
    dirs: list[dict[str, Any]] = []
    files: list[dict[str, Any]] = []

    try:
        names = sorted(os.listdir(search_dir), key=lambda s: s.lower())
    except OSError:
        return []

    for name in names:
        if name.startswith(".") or name in IGNORED_DIRS:
            continue
        full = os.path.join(search_dir, name)
        if os.path.isdir(full):
            if not prefix_low or prefix_low in name.lower():
                dirs.append(
                    {
                        "label": f"{name}/",
                        "type": "namespace",
                        "detail": "carpeta",
                        "boost": 2,
                    }
                )
        else:
            ext = os.path.splitext(name)[1].lower()
            if ext in DATA_FILE_EXTS and (not prefix_low or prefix_low in name.lower()):
                try:
                    size_str = _format_size(os.path.getsize(full))
                    detail = f"{ext.lstrip('.')} · {size_str}"
                except OSError:
                    detail = ext.lstrip(".") or "archivo"
                files.append(
                    {
                        "label": name,
                        "type": "text",
                        "detail": detail,
                        "boost": 3,
                    }
                )

    result = files + dirs
    # Offer "../" parent navigation when starting a path or typing dots
    if (not prefix_low or "..".startswith(prefix_low)) and search_dir != "/":
        result.append(
            {
                "label": "../",
                "type": "namespace",
                "detail": "subir nivel",
                "boost": 1,
            }
        )
    return result[:50]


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

    # 2. Navigable local file & folder path completion inside quotes (e.g. pd.read_csv("../datasets/..."))
    str_match = re.search(r"['\"]([^'\"\n]*)$", prefix_line)
    if str_match:
        typed_path = str_match.group(1)
        try:
            entries = _complete_file_paths(typed_path)
            if entries:
                return {"items": entries}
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
