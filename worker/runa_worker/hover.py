"""VS Code-style hover documentation using Jedi + live runtime namespace."""

import re
from typing import Any

import pandas as pd

from .serializer import is_dataframe, to_pandas_view

try:
    import jedi
except ImportError:
    jedi = None


def _summarize_runtime(name: str, val: Any) -> dict[str, Any] | None:
    if is_dataframe(val):
        try:
            pdf = to_pandas_view(val)
            cols = [str(c) for c in pdf.columns[:8]]
            more = f", +{len(pdf.columns) - 8} más" if len(pdf.columns) > 8 else ""
            return {
                "title": name,
                "kind": "DataFrame",
                "signature": f"{name}: DataFrame ({len(pdf):,} × {len(pdf.columns)})",
                "doc": f"Columnas: {', '.join(cols)}{more}",
            }
        except Exception:
            return {
                "title": name,
                "kind": "DataFrame",
                "signature": f"{name}: DataFrame",
                "doc": "",
            }
    if isinstance(val, pd.Series):
        return {
            "title": name,
            "kind": "Series",
            "signature": f"{name}: Series ({len(val):,} filas · {val.dtype})",
            "doc": "",
        }
    return None


def _truncate_doc(raw: str, max_lines: int = 12, max_chars: int = 700) -> str:
    text = raw.strip()
    if not text:
        return ""
    lines = text.splitlines()
    clipped = "\n".join(lines[:max_lines])
    if len(clipped) > max_chars:
        clipped = clipped[:max_chars].rstrip() + "…"
    elif len(lines) > max_lines:
        clipped += "\n…"
    return clipped


def hover_code(
    code: str,
    line: int,
    col: int,
    namespace: dict[str, Any],
) -> dict[str, Any]:
    """Return VS Code-style hover info (signature, kind, docstring) for symbol at (line, col)."""
    lines = code.splitlines()
    if not (1 <= line <= len(lines)):
        return {"found": False}
    cur_line = lines[line - 1]
    if col < 0 or col > len(cur_line):
        return {"found": False}

    # Extract identifier under cursor for quick runtime DataFrame/Series check
    left = re.search(r"[A-Za-z_][A-Za-z0-9_]*$", cur_line[:col])
    right = re.match(r"[A-Za-z0-9_]*", cur_line[col:])
    word = (left.group(0) if left else "") + (right.group(0) if right else "")
    if not word:
        return {"found": False}

    # Check if cursor is on a bare variable (not an attribute after '.') that is a live DF/Series
    before_word_idx = col - (len(left.group(0)) if left else 0)
    is_attr = before_word_idx > 0 and cur_line[before_word_idx - 1] == "."
    if not is_attr and word in namespace:
        rt = _summarize_runtime(word, namespace[word])
        if rt is not None:
            return {"found": True, **rt}

    if jedi is None:
        return {"found": False}

    try:
        interp = jedi.Interpreter(code, [namespace])
        names = interp.help(line, col)
        if not names:
            names = interp.infer(line, col)
        if not names:
            return {"found": False}

        target = names[0]
        kind = target.type or "symbol"
        full_name = target.full_name or target.name or word

        # Extract clean signature
        signature = ""
        try:
            sigs = target.get_signatures()
            if sigs:
                signature = sigs[0].to_string()
        except Exception:
            pass

        raw_doc = ""
        try:
            raw_doc = target.docstring(raw=True) or ""
            if not signature:
                # Fallback: first line of non-raw docstring often contains the signature
                full_doc = target.docstring(raw=False) or ""
                first_line = full_doc.splitlines()[0] if full_doc else ""
                if first_line and "(" in first_line and ")" in first_line:
                    signature = first_line
        except Exception:
            pass

        if not signature:
            signature = f"({kind}) {full_name}"

        return {
            "found": True,
            "title": full_name,
            "kind": kind,
            "signature": signature,
            "doc": _truncate_doc(raw_doc),
        }
    except Exception:
        return {"found": False}
