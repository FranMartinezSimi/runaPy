"""Live Python linting (Ruff with AST fallback) and formatting for Runa cells."""

import ast
import json
import os
import re
import shutil
import subprocess
import sys
from typing import Any

from .magics import preprocess_jupyter_magics

_UNDEF_RE = re.compile(r"Undefined name `([^`]+)`")


def _subprocess_kwargs() -> dict[str, Any]:
    if os.name == "nt":
        return {"creationflags": getattr(subprocess, "CREATE_NO_WINDOW", 0x08000000)}
    return {}


def resolve_ruff() -> str | None:
    """Locate `ruff` in active venv, base worker venv, or system PATH."""
    candidates: list[str] = []
    exe = "ruff.exe" if os.name == "nt" else "ruff"
    scripts_dir = "Scripts" if os.name == "nt" else "bin"

    # 1. Active interpreter's bin / Scripts directory
    exe_dir = os.path.dirname(os.path.abspath(sys.executable))
    candidates.append(os.path.join(exe_dir, exe))

    # 2. Base worker .venv (sibling to runa_worker/ -> ../.venv/{bin,Scripts}/ruff)
    worker_root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    candidates.append(os.path.join(worker_root, ".venv", scripts_dir, exe))

    # 3. System PATH & standard OS user locations
    found = shutil.which("ruff")
    if found:
        candidates.append(found)
    home = os.path.expanduser("~")
    candidates.extend(
        [
            os.path.join(home, ".local", "bin", exe),
            os.path.join(home, ".cargo", "bin", exe),
        ]
    )
    if os.name == "nt":
        candidates.append(os.path.join(home, "AppData", "Local", "Programs", "ruff", "ruff.exe"))
    else:
        candidates.extend(["/opt/homebrew/bin/ruff", "/usr/local/bin/ruff"])

    for c in candidates:
        if c and os.path.isfile(c):
            return c
    return None


def _ast_fallback_lint(transformed: str) -> list[dict[str, Any]]:
    try:
        ast.parse(transformed, filename="<cell>", mode="exec")
        return []
    except SyntaxError as exc:
        line = int(exc.lineno or 1)
        col = int(exc.offset or 1)
        end_line = int(getattr(exc, "end_lineno", None) or line)
        end_col = int(getattr(exc, "end_offset", None) or (col + 1))
        return [
            {
                "line": line,
                "col": col,
                "end_line": end_line,
                "end_col": max(end_col, col + 1),
                "severity": "error",
                "code": "SyntaxError",
                "message": exc.msg or str(exc),
            }
        ]


def lint_code(
    code: str,
    namespace: dict[str, Any],
    strict: bool = False,
    known_symbols: list[str] | set[str] | None = None,
) -> dict[str, Any]:
    """
    Lint a Python cell using Ruff (fast Rust linter) with automatic fallback to `ast.parse`.
    Preserves 1:1 line numbers across `!pip` and `%magic` lines.
    """
    if not code or not code.strip():
        return {"diagnostics": [], "engine": "none"}

    transformed = preprocess_jupyter_magics(code)
    ruff_bin = resolve_ruff()

    if ruff_bin is None:
        return {
            "diagnostics": _ast_fallback_lint(transformed),
            "engine": "ast",
        }

    # Notebook-aware rule set: ignore per-cell false positives like F401 (imports used
    # in later cells), E402 (imports in middle cells), W292 (cells lack EOF newline),
    # B018 (bare final expression used for rich output), and E501 (line length).
    select_rules = "E,F,W,B,SIM,UP" if strict else "E,F"
    ignore_rules = "E501,E402,F401,W292,B018"

    known_set = set(known_symbols) if known_symbols else set()
    ruff_input = transformed if transformed.endswith("\n") else transformed + "\n"

    try:
        proc = subprocess.run(
            [
                ruff_bin,
                "check",
                "--output-format=json",
                "--no-fix",
                "--stdin-filename=cell.py",
                f"--select={select_rules}",
                f"--ignore={ignore_rules}",
                "-",
            ],
            input=ruff_input,
            capture_output=True,
            text=True,
            timeout=5,
            **_subprocess_kwargs(),
        )
        raw_out = proc.stdout.strip()
        if not raw_out:
            return {"diagnostics": [], "engine": "ruff"}

        parsed = json.loads(raw_out)
        diagnostics: list[dict[str, Any]] = []
        for item in parsed:
            code_id = item.get("code") or "SyntaxError"
            msg = item.get("message") or ""

            # Never flag Runa's internal magic helper or symbols defined in RAM / prior cells
            if code_id == "F821":
                m = _UNDEF_RE.search(msg)
                if m:
                    sym = m.group(1)
                    if sym == "__runa_shell__" or sym in namespace or sym in known_set:
                        continue

            loc = item.get("location") or {}
            end_loc = item.get("end_location") or loc
            line = int(loc.get("row", 1))
            col = int(loc.get("column", 1))
            end_line = int(end_loc.get("row", line))
            end_col = int(end_loc.get("column", col + 1))

            is_error = (
                item.get("code") is None
                or code_id in ("SyntaxError", "invalid-syntax", "F821", "E999")
                or (strict and code_id.startswith(("E", "F", "B")))
            )
            diagnostics.append(
                {
                    "line": line,
                    "col": col,
                    "end_line": end_line,
                    "end_col": end_col,
                    "severity": "error" if is_error else "warning",
                    "code": code_id,
                    "message": msg,
                }
            )
        return {"diagnostics": diagnostics[:50], "engine": "ruff"}
    except Exception:
        return {
            "diagnostics": _ast_fallback_lint(transformed),
            "engine": "ast",
        }


def format_code(code: str) -> dict[str, Any]:
    """Format a Python cell using `ruff format` (skips cells with Jupyter magics)."""
    if not code or not code.strip():
        return {"ok": True, "code": code}

    # Avoid mangling cells that contain !cmd or %magic lines
    for line in code.splitlines():
        s = line.lstrip()
        if s.startswith("!") or s.startswith("%"):
            return {"ok": False, "code": code, "message": "Cell contains shell/Jupyter magics (! / %)"}

    ruff_bin = resolve_ruff()
    if ruff_bin is None:
        return {"ok": False, "code": code, "message": "Ruff unavailable"}

    try:
        proc = subprocess.run(
            [ruff_bin, "format", "--stdin-filename=cell.py", "-"],
            input=code,
            capture_output=True,
            text=True,
            timeout=5,
            **_subprocess_kwargs(),
        )
        if proc.returncode == 0:
            return {"ok": True, "code": proc.stdout.rstrip("\n")}
        return {
            "ok": False,
            "code": code,
            "message": proc.stderr.strip() or "Could not format (check syntax)",
        }
    except Exception as exc:
        return {"ok": False, "code": code, "message": str(exc)}
