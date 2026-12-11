"""Tests for privacy-safe, schema-only AI context RPC."""


class TestAiContext:
    def test_schema_only_excludes_row_values_and_secrets(self, engine):
        engine.run_python(
            {
                "code": (
                    "df = pd.DataFrame({'customer_email': ['secret@corp.com'], 'churn': [1]})\n"
                    "api_token = 'sk-super-secret-value-12345'\n"
                    "modelo_params = {'n_estimators': 100}\n"
                )
            }
        )
        ctx = engine.ai_context()
        summary = ctx["summary"]

        assert len(ctx["dataframes"]) == 1
        assert ctx["dataframes"][0]["name"] == "df"
        assert ctx["dataframes"][0]["rows"] == 1
        assert ctx["dataframes"][0]["cols"] == 2
        col_names = [c["name"] for c in ctx["dataframes"][0]["columns"]]
        assert col_names == ["customer_email", "churn"]

        # Privacy check: neither DataFrame cell values nor string variable contents leak
        assert "secret@corp.com" not in summary
        assert "sk-super-secret-value-12345" not in summary
        assert "api_token:str(len=27)" in summary
        assert "modelo_params:dict(len=1)" in summary

    def test_captures_and_clears_last_error(self, engine):
        engine.run_python({"code": "1 / 0"})
        ctx = engine.ai_context()
        assert ctx["last_error"] is not None
        assert ctx["last_error"]["error_type"] == "ZeroDivisionError"
        assert "ZeroDivisionError" in ctx["summary"]

        # Successful run clears last_error
        engine.run_python({"code": "x = 2"})
        ctx2 = engine.ai_context()
        assert ctx2["last_error"] is None

    def test_reset_clears_context_and_last_error(self, engine):
        engine.run_python({"code": "bad_var_xyz"})
        assert engine.ai_context()["last_error"] is not None
        engine.reset()
        ctx = engine.ai_context()
        assert ctx["last_error"] is None
        assert ctx["dataframes"] == []

    def test_dispatch_handles_ai_context_rpc(self, engine):
        resp = engine.dispatch({"jsonrpc": "2.0", "id": 9, "method": "ai_context", "params": {}})
        assert "result" in resp
        assert "summary" in resp["result"]
