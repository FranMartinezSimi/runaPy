"""Tests for Ruff live linting (normal + strict), AST fallback, formatting, and Jedi hover."""

import runa_worker.lint as lint_mod


class TestRuffLinting:
    def test_valid_code_has_no_diagnostics(self, engine):
        res = engine.lint({"code": "x = 1 + 2\nprint(x)", "strict": False})
        assert res["diagnostics"] == []
        assert res["engine"] == "ruff"

    def test_syntax_error_reported_with_line(self, engine):
        res = engine.lint({"code": "if True\n    print(1)", "strict": False})
        assert len(res["diagnostics"]) >= 1
        d = res["diagnostics"][0]
        assert d["line"] == 1
        assert d["severity"] == "error"

    def test_jupyter_magics_do_not_cause_false_positives(self, engine):
        code = "%matplotlib inline\n!pip install numpy\nx = 10\nprint(x)"
        res = engine.lint({"code": code, "strict": False})
        assert res["diagnostics"] == []

    def test_live_namespace_and_prior_cell_symbols_not_flagged_even_in_strict(self, engine):
        engine.run_python({"code": "modelo = 42"})
        # Live RAM var is valid in both normal and strict notebook modes
        normal = engine.lint({"code": "print(modelo)", "strict": False})
        assert normal["diagnostics"] == []
        strict = engine.lint({"code": "print(modelo)", "strict": True})
        assert strict["diagnostics"] == []

        # Symbol defined in a prior unexecuted cell (`known_symbols`) is not flagged
        prior = engine.lint(
            {
                "code": "df = get_data_from_dataset(PATH)\ndf.head()",
                "strict": True,
                "known_symbols": ["get_data_from_dataset", "PATH"],
            }
        )
        assert prior["diagnostics"] == []

        # Unused notebook imports (F401) and missing EOF newline (W292) are not flagged
        imports_cell = (
            "import pandas as pd\n"
            "from config import RANDOM_STATE, get_data_from_dataset, setup_environment\n"
            "setup_environment(RANDOM_STATE)"
        )
        res_imports = engine.lint({"code": imports_cell, "strict": True})
        assert res_imports["diagnostics"] == []

        # Real typo `modeloo` is STILL flagged as F821 error in both modes
        typo_normal = engine.lint({"code": "print(modeloo)", "strict": False})
        assert any(d["code"] == "F821" and d["severity"] == "error" for d in typo_normal["diagnostics"])
        typo_strict = engine.lint({"code": "print(modeloo)", "strict": True})
        assert any(d["code"] == "F821" and d["severity"] == "error" for d in typo_strict["diagnostics"])

    def test_strict_mode_catches_bugbear_and_simplify(self, engine):
        # B006: mutable default argument
        code = "def f(items=[]):\n    return items\n"
        normal = engine.lint({"code": code, "strict": False})
        strict = engine.lint({"code": code, "strict": True})
        assert not any(d["code"] == "B006" for d in normal["diagnostics"])
        assert any(d["code"] == "B006" for d in strict["diagnostics"])

    def test_ast_fallback_when_ruff_missing(self, engine, monkeypatch):
        monkeypatch.setattr(lint_mod, "resolve_ruff", lambda: None)
        ok_res = engine.lint({"code": "a = 1", "strict": False})
        assert ok_res == {"diagnostics": [], "engine": "ast"}

        bad_res = engine.lint({"code": "def foo(:\n    pass", "strict": False})
        assert bad_res["engine"] == "ast"
        assert len(bad_res["diagnostics"]) == 1
        assert bad_res["diagnostics"][0]["code"] == "SyntaxError"
        assert bad_res["diagnostics"][0]["line"] == 1

    def test_format_python_formats_cleanly_and_skips_magics(self, engine):
        res = engine.format_python({"code": "x=1+2\ny=[1,2,3]"})
        assert res["ok"] is True
        assert res["code"] == "x = 1 + 2\ny = [1, 2, 3]"

        magic_res = engine.format_python({"code": "!pip install numpy\nx=1"})
        assert magic_res["ok"] is False


class TestHoverDocumentation:
    def test_hover_on_pandas_function_returns_signature_and_doc(self, engine):
        code = "pd.read_csv('data.csv')"
        res = engine.hover({"code": code, "line": 1, "col": 5})
        assert res["found"] is True
        assert "read_csv" in res["signature"]
        assert len(res["doc"]) > 10

    def test_hover_on_live_dataframe_shows_shape_and_columns(self, engine):
        engine.run_python({"code": "ventas = pd.DataFrame({'monto': [10, 20], 'region': ['N', 'S']})"})
        res = engine.hover({"code": "ventas.head()", "line": 1, "col": 2})
        assert res["found"] is True
        assert res["kind"] == "DataFrame"
        assert "2 × 2" in res["signature"]
        assert "monto" in res["doc"]

    def test_hover_on_user_function_shows_docstring(self, engine):
        code = 'def calcular_iva(monto):\n    """Calcula el IVA 19%."""\n    return monto * 0.19\n\ncalcular_iva(100)'
        res = engine.hover({"code": code, "line": 5, "col": 4})
        assert res["found"] is True
        assert "calcular_iva" in res["signature"]
        assert "IVA 19%" in res["doc"]

    def test_hover_on_whitespace_returns_not_found(self, engine):
        res = engine.hover({"code": "   ", "line": 1, "col": 1})
        assert res["found"] is False
