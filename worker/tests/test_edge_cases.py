"""Exhaustive QA edge-case tests for the Runa Python + DuckDB worker."""

import json
import os
import signal
import socket
import subprocess
import sys
import time
from pathlib import Path
from unittest.mock import MagicMock, patch

import duckdb
import numpy as np
import pandas as pd
import pytest

from runa_worker.magics import preprocess_jupyter_magics, run_shell_magic
from runa_worker.serializer import build_table_fields

WORKER_MAIN = Path(__file__).resolve().parents[1] / "main.py"


# ---------------------------------------------------------------------------
# 1. Extreme serialization (json.dumps(..., allow_nan=False))
# ---------------------------------------------------------------------------


class TestExtremeSerialization:
    def test_extreme_values_strict_json(self, engine):
        code = """
df_ext = pd.DataFrame({
    "floats": [float("nan"), float("inf"), float("-inf"), 3.14],
    "nullable_int": pd.Series([1, pd.NA, 3, pd.NA], dtype="Int64"),
    "objects": [None, pd.NA, "ok", True],
    "timestamps": [pd.Timestamp("2025-01-15 10:30:00"), pd.NaT, pd.Timestamp("2026-12-31"), None],
    "flags": [True, False, True, False],
})
df_ext
"""
        res = engine.run_python({"code": code})
        assert res["ok"] is True
        assert res["kind"] == "table"
        assert res["total_rows"] == 4

        # Strict JSON serialization must never fail with NaN/Infinity/non-serializable objects
        dumped = json.dumps(res, allow_nan=False, ensure_ascii=False)
        parsed = json.loads(dumped)

        rows = parsed["rows"]
        # floats column: nan, inf, -inf -> None; 3.14 preserved
        assert [r[0] for r in rows] == [None, None, None, 3.14]
        # nullable_int column: pd.NA -> None
        assert [r[1] for r in rows] == [1, None, 3, None]
        # objects column: None, pd.NA -> None; "ok" and True preserved
        assert [r[2] for r in rows] == [None, None, "ok", True]
        # timestamps column: pd.Timestamp -> str, pd.NaT/None -> None
        assert isinstance(rows[0][3], str) and "2025-01-15" in rows[0][3]
        assert rows[1][3] is None
        assert isinstance(rows[2][3], str) and "2026-12-31" in rows[2][3]
        assert rows[3][3] is None
        # flags column: native Python booleans
        assert [r[4] for r in rows] == [True, False, True, False]
        assert all(isinstance(r[4], bool) for r in rows)

        # numeric_stats must not contain NaN/Inf and must exclude bool column
        stat_names = {s["name"] for s in parsed["numeric_stats"]}
        assert "flags" not in stat_names
        assert "floats" in stat_names
        assert "nullable_int" in stat_names

    def test_unicode_spaces_and_integer_column_names(self, engine):
        df = pd.DataFrame(
            {
                "Precio ($)": [10.5, 20.0],
                "Año": [2024, 2025],
                0: ["primero", "segundo"],
            }
        )
        payload = build_table_fields(df, "df_cols")
        dumped = json.dumps(payload, allow_nan=False, ensure_ascii=False)
        parsed = json.loads(dumped)

        assert [c["name"] for c in parsed["columns"]] == ["Precio ($)", "Año", "0"]
        assert parsed["rows"] == [[10.5, 2024, "primero"], [20.0, 2025, "segundo"]]
        stat_names = [s["name"] for s in parsed["numeric_stats"]]
        assert "Precio ($)" in stat_names
        assert "Año" in stat_names

    def test_all_null_numeric_columns_do_not_crash(self):
        df = pd.DataFrame(
            {
                "all_nan_float": [float("nan"), np.nan, None],
                "all_na_int": pd.Series([pd.NA, pd.NA, pd.NA], dtype="Int64"),
            }
        )
        payload = build_table_fields(df, "df_nulls")
        dumped = json.dumps(payload, allow_nan=False)
        parsed = json.loads(dumped)

        assert parsed["total_rows"] == 3
        for col_meta in parsed["columns"]:
            assert col_meta["null_pct"] == 100.0
        assert parsed["numeric_stats"] == []
        assert parsed["rows"] == [[None, None], [None, None], [None, None]]

    def test_single_row_dataframe_std_is_zero_not_nan(self):
        df = pd.DataFrame({"valor": [42.5], "entero": [7]})
        payload = build_table_fields(df, "df_one")
        dumped = json.dumps(payload, allow_nan=False)
        parsed = json.loads(dumped)

        assert parsed["total_rows"] == 1
        stats_by_name = {s["name"]: s for s in parsed["numeric_stats"]}
        assert stats_by_name["valor"]["std"] == 0.0
        assert stats_by_name["entero"]["std"] == 0.0
        assert stats_by_name["valor"]["mean"] == 42.5


# ---------------------------------------------------------------------------
# 2. fetch_rows boundaries & mixed-type sorting
# ---------------------------------------------------------------------------


class TestFetchRowsEdgeCases:
    def test_offset_beyond_total_rows_returns_empty(self, engine):
        engine.run_python({"code": "df = pd.DataFrame({'a': [1, 2, 3]})"})
        res = engine.fetch_rows({"var_name": "df", "offset": 50, "limit": 10})
        assert res["ok"] is True
        assert res["total_rows"] == 3
        assert res["rows"] == []

    def test_limit_zero_returns_empty(self, engine):
        engine.run_python({"code": "df = pd.DataFrame({'a': [1, 2, 3]})"})
        res = engine.fetch_rows({"var_name": "df", "offset": 0, "limit": 0})
        assert res["ok"] is True
        assert res["total_rows"] == 3
        assert res["rows"] == []

    def test_sort_desc_keeps_nulls_last(self, engine):
        engine.run_python(
            {
                "code": (
                    "df = pd.DataFrame({"
                    "'num': [10.0, None, 30.0, float('nan'), 20.0], "
                    "'txt': ['b', None, 'c', None, 'a']"
                    "})"
                )
            }
        )
        res_num = engine.fetch_rows(
            {"var_name": "df", "offset": 0, "limit": 10, "sort_by": "num", "sort_dir": "desc"}
        )
        assert res_num["ok"] is True
        assert [r[0] for r in res_num["rows"]] == [30.0, 20.0, 10.0, None, None]

        res_txt = engine.fetch_rows(
            {"var_name": "df", "offset": 0, "limit": 10, "sort_by": "txt", "sort_dir": "desc"}
        )
        assert res_txt["ok"] is True
        assert [r[1] for r in res_txt["rows"]] == ["c", "b", "a", None, None]

    def test_sort_by_mixed_types_and_nulls_does_not_crash(self, engine):
        engine.run_python(
            {
                "code": (
                    "df_mix = pd.DataFrame({"
                    "'mixed': [10, 'beta', 2, None, 'alpha', float('nan')]"
                    "})"
                )
            }
        )
        res_asc = engine.fetch_rows(
            {"var_name": "df_mix", "offset": 0, "limit": 10, "sort_by": "mixed", "sort_dir": "asc"}
        )
        assert res_asc["ok"] is True
        vals_asc = [r[0] for r in res_asc["rows"]]
        # Non-nulls first (string-sorted fallback), both nulls strictly at the end
        assert vals_asc[-2:] == [None, None]
        assert vals_asc[:4] == [10, 2, "alpha", "beta"]

        res_desc = engine.fetch_rows(
            {"var_name": "df_mix", "offset": 0, "limit": 10, "sort_by": "mixed", "sort_dir": "desc"}
        )
        assert res_desc["ok"] is True
        vals_desc = [r[0] for r in res_desc["rows"]]
        assert vals_desc[-2:] == [None, None]
        assert vals_desc[:4] == ["beta", "alpha", 2, 10]

        # Must also serialize cleanly under strict JSON
        json.dumps(res_asc, allow_nan=False)
        json.dumps(res_desc, allow_nan=False)


# ---------------------------------------------------------------------------
# 3. run_python edge cases
# ---------------------------------------------------------------------------


class TestRunPythonEdgeCases:
    def test_stdout_and_stderr_together_with_unicode_and_emojis(self, engine):
        code = """
import sys
print("Salida 🚀 ñandú 日本語")
print("Aviso ⚠️ áéíóú", file=sys.stderr)
42
"""
        res = engine.run_python({"code": code})
        assert res["ok"] is True
        assert res["kind"] == "value"
        assert res["value_repr"] == "42"
        assert "Salida 🚀 ñandú 日本語" in res["stdout"]
        assert "Aviso ⚠️ áéíóú" in res["stderr"]
        json.dumps(res, allow_nan=False, ensure_ascii=False)

    def test_repr_html_raising_exception_degrades_to_value(self, engine):
        code = """
class BrokenHtml:
    def _repr_html_(self):
        raise RuntimeError("HTML render exploded")
    def __repr__(self):
        return "<BrokenHtml fallback>"

BrokenHtml()
"""
        res = engine.run_python({"code": code})
        assert res["ok"] is True
        assert res["kind"] == "value"
        assert res["value_repr"] == "<BrokenHtml fallback>"
        assert "html_output" not in res

    def test_repr_html_empty_or_whitespace_degrades_to_value(self, engine):
        code_empty = """
class EmptyHtml:
    def _repr_html_(self):
        return ""
    def __repr__(self):
        return "EmptyHtml()"

EmptyHtml()
"""
        res_empty = engine.run_python({"code": code_empty})
        assert res_empty["ok"] is True
        assert res_empty["kind"] == "value"
        assert res_empty["value_repr"] == "EmptyHtml()"
        assert "html_output" not in res_empty

        code_ws = """
class WhitespaceHtml:
    def _repr_html_(self):
        return "   \\n\\t  "
    def __repr__(self):
        return "WhitespaceHtml()"

WhitespaceHtml()
"""
        res_ws = engine.run_python({"code": code_ws})
        assert res_ws["ok"] is True
        assert res_ws["kind"] == "value"
        assert res_ws["value_repr"] == "WhitespaceHtml()"
        assert "html_output" not in res_ws

    def test_exact_syntax_error_line_number_after_magics(self, engine):
        code = "\n".join(
            [
                "!echo hola",          # line 1
                "%matplotlib inline",  # line 2
                "x = 1",               # line 3
                "def broken(:",        # line 4 -> SyntaxError
            ]
        )
        res = engine.run_python({"code": code})
        assert res["ok"] is False
        assert res["error_type"] == "SyntaxError"
        assert "line 4" in (res["error_msg"] or "") or "line 4" in (res["traceback"] or "")


# ---------------------------------------------------------------------------
# 4. magics.py edge cases
# ---------------------------------------------------------------------------


class TestMagicsEdgeCases:
    def test_empty_bang_and_percent_magics(self, engine):
        assert preprocess_jupyter_magics("!") == "__runa_shell__('')"
        assert preprocess_jupyter_magics("!   ") == "__runa_shell__('')"
        assert preprocess_jupyter_magics("%").startswith("pass")
        assert preprocess_jupyter_magics("%   ").startswith("pass")

        res = engine.run_python({"code": "!\n!   \n%\n%   \nx = 99\nx"})
        assert res["ok"] is True
        assert res["kind"] == "value"
        assert res["value_repr"] == "99"

    def test_cd_tilde_expands_home(self, engine):
        expected_home = os.path.realpath(os.path.expanduser("~"))
        res = engine.run_python({"code": "%cd ~\nimport os\nos.path.realpath(os.getcwd())"})
        assert res["ok"] is True
        assert os.path.realpath(os.getcwd()) == expected_home

    def test_pip_unclosed_quote_falls_back_from_shlex_without_crash(self):
        fake_proc = MagicMock(returncode=0, stdout="ok\n", stderr="")
        with patch("runa_worker.magics.subprocess.run", return_value=fake_proc) as mock_run:
            run_shell_magic('pip install "unclosed', uv_resolver=lambda: "/usr/bin/uv")

        mock_run.assert_called_once()
        called_cmd = mock_run.call_args[0][0]
        assert called_cmd[:4] == ["/usr/bin/uv", "pip", "install", "--python"]
        assert '"unclosed' in called_cmd

    def test_triple_single_quote_block_does_not_rewrite_or_execute_shell(self, engine):
        code = "\n".join(
            [
                "danger = '''",
                "!rm -rf /",
                "%cd /nonexistent_dir_should_not_run",
                "'''",
                "danger",
            ]
        )
        transformed = preprocess_jupyter_magics(code)
        assert "__runa_shell__" not in transformed
        assert "!rm -rf /" in transformed

        with patch.object(engine, "_run_shell_magic") as mock_shell:
            res = engine.run_python({"code": code})
        mock_shell.assert_not_called()
        assert res["ok"] is True
        assert res["kind"] == "value"
        assert "!rm -rf /" in res["value_repr"]


# ---------------------------------------------------------------------------
# 5. sql_engine.py & set_cwd edge cases
# ---------------------------------------------------------------------------


class TestSqlAndCwdEdgeCases:
    def test_attach_db_sanitizes_dirty_alias(self, engine, tmp_path):
        db_file = tmp_path / "dirty_alias_test.duckdb"
        setup = duckdb.connect(str(db_file))
        setup.execute("CREATE TABLE items (id INT, label VARCHAR)")
        setup.execute("INSERT INTO items VALUES (1, 'safe')")
        setup.close()

        res = engine.attach_db(
            {
                "alias": "mi-db; DROP TABLE x",
                "db_type": "duckdb",
                "conn_str": str(db_file),
                "read_only": True,
            }
        )
        assert res["ok"] is True
        sanitized = res["connection"]["alias"]
        assert sanitized == "mi_db__DROP_TABLE_x"
        assert ";" not in sanitized and "-" not in sanitized and " " not in sanitized

        q = engine.run_sql({"sql": f"SELECT label FROM {sanitized}.items"})
        assert q["ok"] is True
        assert q["rows"] == [["safe"]]

        assert engine.detach_db({"alias": "mi-db; DROP TABLE x"}) == {"ok": True}

    def test_detach_db_nonexistent_alias_does_not_fail(self, engine):
        res = engine.detach_db({"alias": "totally_nonexistent_alias_xyz"})
        assert res == {"ok": True}

    def test_set_cwd_nonexistent_path_preserves_current_cwd(self, engine):
        before = os.getcwd()
        res = engine.set_cwd({"path": "/this/path/definitely/does/not/exist/runa_qa"})
        assert res["ok"] is True
        assert res["cwd"] == before
        assert os.getcwd() == before

    @pytest.mark.parametrize("raw_sql", ["", "   ", ";", "  ; ;  ", "\n\t;\n"])
    def test_run_sql_empty_or_semicolon_only(self, engine, raw_sql):
        res = engine.run_sql({"sql": raw_sql})
        assert res["ok"] is True
        assert res["kind"] == "empty"


# ---------------------------------------------------------------------------
# 6. UDS server + POSIX signals (SIGINT survival while idle, SIGTERM clean exit)
# ---------------------------------------------------------------------------


def _wait_for_socket(sock_path: Path, proc: subprocess.Popen, timeout: float = 15.0) -> None:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if proc.poll() is not None:
            stderr = proc.stderr.read().decode("utf-8", errors="replace") if proc.stderr else ""
            raise RuntimeError(f"Worker exited early ({proc.returncode}): {stderr}")
        if sock_path.exists():
            try:
                with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as s:
                    s.connect(str(sock_path))
                return
            except OSError:
                pass
        time.sleep(0.05)
    raise TimeoutError(f"Worker socket did not become ready at {sock_path}")


def _send_ping(sock_path: Path, req_id: int) -> dict:
    with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as client:
        client.settimeout(5.0)
        client.connect(str(sock_path))
        reader = client.makefile("r", encoding="utf-8")
        writer = client.makefile("w", encoding="utf-8")
        writer.write(json.dumps({"jsonrpc": "2.0", "id": req_id, "method": "ping"}) + "\n")
        writer.flush()
        line = reader.readline()
        assert line, "Expected JSON-RPC ping response"
        return json.loads(line)


@pytest.mark.skipif(os.name == "nt", reason="Unix Domain Socket + POSIX SIGINT/SIGTERM test")
def test_uds_server_survives_idle_sigint_and_exits_cleanly_on_sigterm():
    # Keep AF_UNIX path short (<104 bytes on macOS)
    sock_path = Path(f"/tmp/runa_sig_{os.getpid()}.sock")
    if sock_path.exists():
        sock_path.unlink()

    proc = subprocess.Popen(
        [sys.executable, str(WORKER_MAIN), "--socket", str(sock_path)],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )
    try:
        _wait_for_socket(sock_path, proc)

        # Initial health check
        r1 = _send_ping(sock_path, req_id=1)
        assert r1["id"] == 1
        assert r1["result"]["status"] == "ok"

        # Worker is now idle in accept() -> send SIGINT; worker MUST survive
        time.sleep(0.15)
        proc.send_signal(signal.SIGINT)
        time.sleep(0.3)
        assert proc.poll() is None, "Worker died on idle SIGINT"

        # Worker must still respond to ping after surviving SIGINT
        r2 = _send_ping(sock_path, req_id=2)
        assert r2["id"] == 2
        assert r2["result"]["status"] == "ok"

        # Send SIGTERM -> clean exit and socket file removal
        proc.send_signal(signal.SIGTERM)
        ret = proc.wait(timeout=5)
        assert ret == 0
    finally:
        if proc.poll() is None:
            proc.kill()
            proc.wait(timeout=5)

    assert not sock_path.exists(), f"Socket file {sock_path} was not removed after SIGTERM"


def test_import_local_module_created_hot_in_workspace(engine, tmp_path):
    engine.set_cwd({"path": str(tmp_path)})
    # Create a brand new local module AFTER set_cwd (simulating terminal creation)
    (tmp_path / "hot_config_xyz.py").write_text(
        "SECRET_NUM = 777\ndef greet():\n    return 'ok'\n"
    )
    res = engine.run_python(
        {"code": "from hot_config_xyz import SECRET_NUM, greet\n(SECRET_NUM, greet())"}
    )
    assert res["ok"] is True, res
    assert res["value_repr"] == "(777, 'ok')"
