import base64
import json
import os

import matplotlib.pyplot as plt
import pytest

from main import WorkerEngine


class TestPythonExecution:
    def test_empty_code(self, engine):
        res = engine.run_python({"code": ""})
        assert res["ok"] is True
        assert res["kind"] == "empty"
        assert res["stdout"] == ""
        assert res["stderr"] == ""
        assert isinstance(res["duration_ms"], float)

    def test_print_stdout_only(self, engine):
        res = engine.run_python({"code": 'print("hola mundo")'})
        assert res["ok"] is True
        assert res["kind"] == "empty"
        assert res["stdout"] == "hola mundo\n"

    def test_scalar_expression_and_named_var(self, engine):
        res = engine.run_python({"code": "2 + 40"})
        assert res["ok"] is True
        assert res["kind"] == "value"
        assert res["value_type"] == "int"
        assert res["value_repr"] == "42"
        assert "var_name" not in res

        res2 = engine.run_python({"code": "answer = 42\nanswer"})
        assert res2["ok"] is True
        assert res2["kind"] == "value"
        assert res2["var_name"] == "answer"
        assert res2["value_repr"] == "42"

    def test_trailing_assignment_returns_value(self, engine):
        res = engine.run_python({"code": "total = 10 * 5"})
        assert res["ok"] is True
        assert res["kind"] == "value"
        assert res["var_name"] == "total"
        assert res["value_type"] == "int"
        assert res["value_repr"] == "50"

    def test_pandas_dataframe_serialization_and_stats(self, engine):
        code = """
import numpy as np
df = pd.DataFrame({
    "num": [1.0, 2.0, np.nan, np.inf, -np.inf],
    "single": [5.0, np.nan, np.nan, np.nan, np.nan],
    "flag": [True, False, True, False, True],
    "label": ["a", "b", None, "d", "e"],
})
df
"""
        res = engine.run_python({"code": code})
        assert res["ok"] is True
        assert res["kind"] == "table"
        assert res["var_name"] == "df"
        assert res["total_rows"] == 5
        assert res["memory_bytes"] > 0

        # Ensure strictly valid JSON (no NaN / Infinity)
        encoded = json.dumps(res, allow_nan=False)
        assert isinstance(encoded, str)

        cols = {c["name"]: c for c in res["columns"]}
        assert set(cols.keys()) == {"num", "single", "flag", "label"}
        assert cols["label"]["null_pct"] == 20.0

        # Boolean column must be excluded from numeric_stats
        stats = {s["name"]: s for s in res["numeric_stats"]}
        assert "flag" not in stats
        assert "num" in stats
        assert "single" in stats
        assert stats["single"]["count"] == 1
        assert stats["single"]["std"] == 0.0
        assert stats["single"]["mean"] == 5.0

        # NaN / inf / -inf serialized as None
        assert res["rows"][2][0] is None
        assert res["rows"][3][0] is None
        assert res["rows"][4][0] is None
        assert res["rows"][0][2] is True

    def test_empty_dataframe(self, engine):
        res = engine.run_python({"code": 'empty_df = pd.DataFrame({"a": pd.Series(dtype="float64")})\nempty_df'})
        assert res["ok"] is True
        assert res["kind"] == "table"
        assert res["total_rows"] == 0
        assert res["numeric_stats"] == []
        assert res["memory_bytes"] == 0
        assert res["columns"][0]["null_pct"] == 0.0

    def test_pandas_series_default_and_named_index(self, engine):
        res1 = engine.run_python({"code": "s = pd.Series([10, 20, 30], name='val')\ns"})
        assert res1["ok"] is True
        assert res1["kind"] == "table"
        assert res1["total_rows"] == 3
        assert [c["name"] for c in res1["columns"]] == ["val"]

        res2 = engine.run_python(
            {
                "code": (
                    "df = pd.DataFrame({'grp': ['x', 'x', 'y'], 'v': [1, 2, 3]})\n"
                    "g = df.groupby('grp')['v'].sum()\n"
                    "g"
                )
            }
        )
        assert res2["ok"] is True
        assert res2["kind"] == "table"
        assert [c["name"] for c in res2["columns"]] == ["grp", "v"]
        assert res2["total_rows"] == 2

    def test_polars_dataframe_and_series(self, engine):
        res_df = engine.run_python({"code": 'pdf = pl.DataFrame({"x": [1, 2], "y": ["a", "b"]})\npdf'})
        assert res_df["ok"] is True
        assert res_df["kind"] == "table"
        assert res_df["total_rows"] == 2
        assert [c["name"] for c in res_df["columns"]] == ["x", "y"]

        res_s = engine.run_python({"code": 'ps = pl.Series("vals", [10, 20])\nps'})
        assert res_s["ok"] is True
        assert res_s["kind"] == "table"
        assert res_s["total_rows"] == 2
        assert [c["name"] for c in res_s["columns"]] == ["vals"]

    def test_repr_html_output_and_fallback(self, engine):
        code = """
class HtmlBox:
    def _repr_html_(self):
        return "<div><b>Hola</b></div>"
box = HtmlBox()
box
"""
        res = engine.run_python({"code": code})
        assert res["ok"] is True
        assert res["kind"] == "html"
        assert res["html_output"] == "<div><b>Hola</b></div>"
        assert res["var_name"] == "box"

        code_broken = """
class BrokenHtml:
    def _repr_html_(self):
        raise RuntimeError("boom")
    def __repr__(self):
        return "<BrokenHtml>"
BrokenHtml()
"""
        res2 = engine.run_python({"code": code_broken})
        assert res2["ok"] is True
        assert res2["kind"] == "value"
        assert res2["value_repr"] == "<BrokenHtml>"

    def test_matplotlib_single_and_multiple_figures(self, engine):
        code = """
fig1 = plt.figure()
plt.plot([1, 2, 3], [1, 4, 9])
fig2 = plt.figure()
plt.bar(["a", "b"], [3, 5])
"""
        res = engine.run_python({"code": code})
        assert res["ok"] is True
        assert res["kind"] == "image"
        assert len(res["images_png_base64"]) == 2
        assert res["image_png_base64"] == res["images_png_base64"][-1]
        raw = base64.b64decode(res["image_png_base64"])
        assert raw.startswith(b"\x89PNG\r\n\x1a\n")
        assert plt.get_fignums() == []

    def test_table_and_figure_combined(self, engine):
        code = """
plt.figure()
plt.plot([1, 2], [3, 4])
pd.DataFrame({"a": [1, 2]})
"""
        res = engine.run_python({"code": code})
        assert res["ok"] is True
        assert res["kind"] == "table"
        assert len(res["images_png_base64"]) == 1
        assert "image_png_base64" in res

    def test_runtime_and_syntax_errors(self, engine):
        res = engine.run_python({"code": "1 / 0"})
        assert res["ok"] is False
        assert res["error_type"] == "ZeroDivisionError"
        assert "division by zero" in res["error_msg"]
        assert "ZeroDivisionError" in res["traceback"]

        res_syn = engine.run_python({"code": "def broken(:"})
        assert res_syn["ok"] is False
        assert res_syn["error_type"] == "SyntaxError"

    def test_keyboard_interrupt_handled_cleanly(self, engine):
        res = engine.run_python({"code": "raise KeyboardInterrupt()"})
        assert res["ok"] is False
        assert res["error_type"] == "KeyboardInterrupt"
        assert "cancelada" in res["error_msg"]

    def test_set_cwd_and_reset(self, engine, tmp_path):
        target = str(tmp_path.resolve())
        res = engine.set_cwd({"path": target})
        assert res["ok"] is True
        assert os.path.realpath(res["cwd"]) == target

        # Invalid directory is ignored gracefully
        res_bad = engine.set_cwd({"path": "/nonexistent_dir_runa_xyz"})
        assert res_bad["ok"] is True
        assert os.path.realpath(res_bad["cwd"]) == target

        engine.run_python({"code": "my_var = 123"})
        assert "my_var" in engine.namespace
        reset_res = engine.reset()
        assert reset_res == {"ok": True}
        assert "my_var" not in engine.namespace
        assert "pd" in engine.namespace
        assert "duckdb" in engine.namespace
        assert "plt" in engine.namespace

    def test_dispatch_ping_unknown_and_error(self, engine):
        ping = engine.dispatch({"jsonrpc": "2.0", "id": 1, "method": "ping"})
        assert ping["jsonrpc"] == "2.0"
        assert ping["id"] == 1
        assert ping["result"]["status"] == "ok"
        assert isinstance(ping["result"]["pid"], int)

        unknown = engine.dispatch({"jsonrpc": "2.0", "id": 2, "method": "no_such_method"})
        assert unknown["error"]["code"] == -32601

        err = engine.dispatch(
            {"jsonrpc": "2.0", "id": 3, "method": "fetch_rows", "params": {"var_name": "missing"}}
        )
        assert err["error"]["code"] == -32000
        assert "missing" in err["error"]["message"]
        assert "traceback" in err["error"]

    def test_ipython_display_builtin_renders_dataframe_and_html(self, engine):
        res = engine.run_python(
            {
                "code": (
                    "df = pd.DataFrame({'x': [1, 2], 'y': [10, 20]})\n"
                    "display('Summary header')\n"
                    "display(df)\n"
                )
            }
        )
        assert res["ok"] is True
        assert res["kind"] == "table"
        assert res["total_rows"] == 2
        assert "Summary header" in res["stdout"]

        res_html = engine.run_python(
            {
                "code": (
                    "class Card:\n"
                    "    def _repr_html_(self): return '<p>OK</p>'\n"
                    "display(Card())\n"
                )
            }
        )
        assert res_html["ok"] is True
        assert res_html["kind"] == "html"
        assert res_html["html_output"] == "<p>OK</p>"

        # Hidden from user RAM variables and survives reset()
        var_names = [v["name"] for v in engine.list_vars()["vars"]]
        assert "display" not in var_names
        engine.reset()
        assert "display" in engine.namespace
        lint_res = engine.lint({"code": "display(123)"})
        assert [d for d in lint_res["diagnostics"] if d.get("code") == "F821"] == []
