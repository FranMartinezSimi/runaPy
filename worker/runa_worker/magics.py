"""IPython / Colab shell escape and line magic preprocessor & runner."""

import importlib
import os
import re
import shlex
import shutil
import subprocess
import sys


def resolve_uv() -> str | None:
    """Locate the `uv` binary across PATH and standard OS user locations."""
    found = shutil.which("uv")
    if found:
        return found
    home = os.path.expanduser("~")
    exe = "uv.exe" if os.name == "nt" else "uv"
    candidates = [
        os.path.join(home, ".local", "bin", exe),
        os.path.join(home, ".cargo", "bin", exe),
    ]
    if os.name == "nt":
        candidates.append(os.path.join(home, "AppData", "Local", "Programs", "uv", "uv.exe"))
    else:
        candidates.extend(["/opt/homebrew/bin/uv", "/usr/local/bin/uv"])
    for candidate in candidates:
        if os.path.isfile(candidate):
            return candidate
    return None


def preprocess_jupyter_magics(code: str) -> str:
    """
    Translate IPython/Colab shell escapes (`!pip install ...`, `!ls`) and
    common line magics (`%pip ...`, `%matplotlib inline`, `%cd`, `%pwd`)
    into valid 1-to-1 Python lines preserving original line numbers.
    """
    out_lines: list[str] = []
    in_triple: str | None = None

    for line in code.splitlines():
        stripped = line.lstrip()
        indent = line[: len(line) - len(stripped)]

        if in_triple is None:
            if stripped.startswith("!"):
                cmd = stripped[1:].strip()
                out_lines.append(f"{indent}__runa_shell__({cmd!r})")
                continue
            if stripped.startswith("%") and not stripped.startswith("%%"):
                magic = stripped[1:].strip()
                if re.match(r"^pip3?\s+", magic):
                    out_lines.append(f"{indent}__runa_shell__({magic!r})")
                elif magic == "pwd":
                    out_lines.append(f"{indent}print(__import__('os').getcwd())")
                elif magic.startswith("cd "):
                    target_dir = magic[3:].strip().strip("'\"")
                    out_lines.append(
                        f"{indent}__import__('os').chdir(__import__('os').path.expanduser({target_dir!r}))"
                    )
                else:
                    # %matplotlib inline, %load_ext, %config, etc. -> safe no-op
                    out_lines.append(f"{indent}pass  # magic ignorado: %{magic}")
                continue

        # Track naive triple-quote blocks so strings aren't rewritten
        for q in ('"""', "'''"):
            count = line.count(q)
            if count % 2 == 1:
                if in_triple is None:
                    in_triple = q
                elif in_triple == q:
                    in_triple = None

        out_lines.append(line)

    return "\n".join(out_lines)


def run_shell_magic(raw_cmd: str, uv_resolver=resolve_uv) -> None:
    """Execute `!cmd` or `%pip ...` redirecting pip calls to `uv pip --python`."""
    cmd = raw_cmd.strip()
    if not cmd:
        return

    if re.match(r"^pip3?\s+", cmd):
        try:
            tokens = shlex.split(cmd)
        except ValueError:
            tokens = cmd.split()
        pip_args = tokens[1:]
        uv_bin = uv_resolver()
        if uv_bin and pip_args and pip_args[0] in ("--version", "-V"):
            exec_cmd = [uv_bin, "--version"]
            print("$ uv --version")
        elif (
            uv_bin
            and pip_args
            and pip_args[0]
            in ("install", "uninstall", "list", "freeze", "show", "check", "tree")
        ):
            exec_cmd = [
                uv_bin,
                "pip",
                pip_args[0],
                "--python",
                sys.executable,
                *pip_args[1:],
            ]
            print(f"$ uv pip {' '.join(pip_args)}")
        else:
            exec_cmd = [sys.executable, "-m", "pip", *pip_args]
            print(f"$ python -m pip {' '.join(pip_args)}")

        sub_kwargs = (
            {"creationflags": getattr(subprocess, "CREATE_NO_WINDOW", 0x08000000)}
            if os.name == "nt"
            else {}
        )
        proc = subprocess.run(
            exec_cmd,
            cwd=os.getcwd(),
            capture_output=True,
            text=True,
            **sub_kwargs,
        )
        if proc.stdout:
            print(proc.stdout.rstrip())
        if proc.stderr:
            if proc.returncode == 0:
                print(proc.stderr.rstrip())
            else:
                print(proc.stderr.rstrip(), file=sys.stderr)
        if proc.returncode != 0:
            raise RuntimeError(f"Error ejecutando `{cmd}` (exit {proc.returncode})")
        importlib.invalidate_caches()
        return

    sub_kwargs = (
        {"creationflags": getattr(subprocess, "CREATE_NO_WINDOW", 0x08000000)}
        if os.name == "nt"
        else {}
    )
    proc = subprocess.run(
        cmd,
        shell=True,
        cwd=os.getcwd(),
        capture_output=True,
        text=True,
        **sub_kwargs,
    )
    if proc.stdout:
        print(proc.stdout.rstrip())
    if proc.stderr:
        print(proc.stderr.rstrip(), file=sys.stderr)
    if proc.returncode != 0:
        raise RuntimeError(f"Comando `{cmd}` falló (exit {proc.returncode})")
