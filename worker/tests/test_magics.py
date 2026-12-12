import os
import subprocess
import sys
from types import SimpleNamespace

import pytest

from main import WorkerEngine


class TestPreprocessJupyterMagics:
    def test_shell_escape_basic_and_indented(self):
        code = "!ls -la\nif True:\n    !echo hi"
        out = WorkerEngine._preprocess_jupyter_magics(code)
        assert out == "__runa_shell__('ls -la')\nif True:\n    __runa_shell__('echo hi')"

    def test_pip_line_magics(self):
        code = "%pip install duckdb\n%pip3 list"
        out = WorkerEngine._preprocess_jupyter_magics(code)
        assert out == "__runa_shell__('pip install duckdb')\n__runa_shell__('pip3 list')"

    def test_pwd_and_cd_magics(self):
        code = "%pwd\n%cd /tmp\n%cd '/var/tmp'\n%cd \"~/work\""
        out = WorkerEngine._preprocess_jupyter_magics(code)
        lines = out.splitlines()
        assert lines[0] == "print(__import__('os').getcwd())"
        assert lines[1] == "__import__('os').chdir(__import__('os').path.expanduser('/tmp'))"
        assert lines[2] == "__import__('os').chdir(__import__('os').path.expanduser('/var/tmp'))"
        assert lines[3] == "__import__('os').chdir(__import__('os').path.expanduser('~/work'))"

    def test_ignored_line_magics(self):
        code = "%matplotlib inline\n%load_ext autoreload\n%config InlineBackend.figure_format = 'retina'"
        out = WorkerEngine._preprocess_jupyter_magics(code)
        lines = out.splitlines()
        assert len(lines) == 3
        assert all(line.startswith("pass  # magic ignorado: %") for line in lines)

    def test_double_percent_cell_magic_not_rewritten_as_line_magic(self):
        code = "%%time\nx = 1"
        out = WorkerEngine._preprocess_jupyter_magics(code)
        assert out.splitlines()[0] == "%%time"

    def test_preserves_line_numbers_one_to_one(self):
        code = "\n".join(
            [
                "%matplotlib inline",
                "x = 1",
                "!echo test",
                "%pwd",
                "y = x + 2",
            ]
        )
        out = WorkerEngine._preprocess_jupyter_magics(code)
        assert len(out.splitlines()) == len(code.splitlines())

    def test_triple_quoted_strings_not_rewritten(self):
        code = "\n".join(
            [
                's = """',
                "!not_a_shell_cmd",
                "%pwd",
                '"""',
                "!real_cmd",
                "t = '''",
                "%cd /nowhere",
                "'''",
                "%pwd",
            ]
        )
        out = WorkerEngine._preprocess_jupyter_magics(code)
        lines = out.splitlines()
        assert lines[1] == "!not_a_shell_cmd"
        assert lines[2] == "%pwd"
        assert lines[4] == "__runa_shell__('real_cmd')"
        assert lines[6] == "%cd /nowhere"
        assert lines[8] == "print(__import__('os').getcwd())"

    def test_single_line_triple_quote_does_not_stick(self):
        code = 's = """!inside"""\n!outside'
        out = WorkerEngine._preprocess_jupyter_magics(code)
        lines = out.splitlines()
        assert lines[0] == 's = """!inside"""'
        assert lines[1] == "__runa_shell__('outside')"


class TestMagicExecution:
    def test_run_shell_command_stdout(self, engine):
        res = engine.run_python({"code": "!echo hola_runa"})
        assert res["ok"] is True
        assert "hola_runa" in res["stdout"]

    def test_run_shell_command_failure(self, engine):
        res = engine.run_python({"code": "!exit 7"})
        assert res["ok"] is False
        assert res["error_type"] == "RuntimeError"
        assert "exit 7" in res["error_msg"]

    def test_pwd_and_cd_execution(self, engine, tmp_path):
        target = tmp_path.resolve()
        res = engine.run_python({"code": f"%cd {target}\n%pwd"})
        assert res["ok"] is True
        assert str(target) in res["stdout"]
        assert os.path.realpath(os.getcwd()) == str(target)

    def test_matplotlib_inline_noop(self, engine):
        res = engine.run_python({"code": "%matplotlib inline\n1 + 2"})
        assert res["ok"] is True
        assert res["kind"] == "value"
        assert res["value_repr"] == "3"

    def test_pip_redirects_to_uv_pip_with_python(self, engine, monkeypatch):
        captured = {}

        def fake_run(cmd, cwd=None, capture_output=True, text=True, **_kwargs):
            captured["cmd"] = cmd
            return SimpleNamespace(returncode=0, stdout="Installed pkg\n", stderr="Resolved 1 package\n")

        monkeypatch.setattr(subprocess, "run", fake_run)
        monkeypatch.setattr(engine, "_resolve_uv", lambda: "/usr/local/bin/uv")

        res = engine.run_python({"code": "!pip install requests"})
        assert res["ok"] is True
        assert captured["cmd"] == [
            "/usr/local/bin/uv",
            "pip",
            "install",
            "--python",
            sys.executable,
            "requests",
        ]
        assert "$ uv pip install requests" in res["stdout"]
        assert "Installed pkg" in res["stdout"]
        # uv writes progress to stderr; on returncode 0 it's printed to stdout
        assert "Resolved 1 package" in res["stdout"]
        assert res["stderr"] == ""

    def test_pip_version_redirects_to_uv_version(self, engine, monkeypatch):
        captured = {}

        def fake_run(cmd, cwd=None, capture_output=True, text=True, **_kwargs):
            captured["cmd"] = cmd
            return SimpleNamespace(returncode=0, stdout="uv 0.5.0\n", stderr="")

        monkeypatch.setattr(subprocess, "run", fake_run)
        monkeypatch.setattr(engine, "_resolve_uv", lambda: "/usr/local/bin/uv")

        res = engine.run_python({"code": "!pip --version"})
        assert res["ok"] is True
        assert captured["cmd"] == ["/usr/local/bin/uv", "--version"]

    def test_pip_fallback_without_uv_and_error(self, engine, monkeypatch):
        captured = {}

        def fake_run(cmd, cwd=None, capture_output=True, text=True, **_kwargs):
            captured["cmd"] = cmd
            return SimpleNamespace(returncode=1, stdout="", stderr="No matching distribution\n")

        monkeypatch.setattr(subprocess, "run", fake_run)
        monkeypatch.setattr(engine, "_resolve_uv", lambda: None)

        res = engine.run_python({"code": "%pip install nonexistent-pkg"})
        assert res["ok"] is False
        assert res["error_type"] == "RuntimeError"
        assert captured["cmd"] == [sys.executable, "-m", "pip", "install", "nonexistent-pkg"]
        assert "No matching distribution" in res["stderr"]
