import os

import pytest


class TestListVars:
    def test_fresh_engine_ignores_builtins(self, engine):
        assert engine.list_vars() == {"vars": []}

    def test_lists_tabular_and_scalar_vars(self, engine):
        engine.run_python(
            {
                "code": (
                    "_hidden = 1\n"
                    "df = pd.DataFrame({'a': [1, 2], 'b': [3, 4]})\n"
                    "pdf = pl.DataFrame({'c': [5, 6]})\n"
                    "s = pd.Series([1, 2, 3])\n"
                    "ps = pl.Series('p', [10, 20])\n"
                    "num = 42\n"
                    "long_text = 'x' * 100\n"
                )
            }
        )
        res = engine.list_vars()
        by_name = {v["name"]: v for v in res["vars"]}
        assert "_hidden" not in by_name
        assert "pd" not in by_name

        assert by_name["df"]["dtype"] == "DataFrame"
        assert by_name["df"]["is_tabular"] is True
        assert by_name["df"]["columns"] == ["a", "b"]

        assert by_name["pdf"]["dtype"] == "pl.DataFrame"
        assert by_name["pdf"]["is_tabular"] is True
        assert by_name["pdf"]["columns"] == ["c"]

        assert by_name["s"]["dtype"] == "Series"
        assert by_name["s"]["is_tabular"] is True

        assert by_name["ps"]["dtype"] == "pl.Series"
        assert by_name["ps"]["is_tabular"] is True

        assert by_name["num"]["dtype"] == "int"
        assert by_name["num"]["is_tabular"] is False
        assert by_name["num"]["summary"] == "42"
        assert len(by_name["long_text"]["summary"]) <= 48


class TestCompletion:
    def test_layer1_dataframe_column_completion(self, engine):
        engine.run_python(
            {
                "code": (
                    "sales = pd.DataFrame({'revenue': [100], 'region': ['AR'], 'cost': [40]})\n"
                    "pl_sales = pl.DataFrame({'amount': [10], 'area': ['CL']})\n"
                )
            }
        )
        # Simple indexing
        r1 = engine.complete({"code": 'sales["re', "line": 1, "col": 9})
        labels1 = {i["label"] for i in r1["items"]}
        assert labels1 == {"revenue", "region"}
        assert all(i["type"] == "property" and i["boost"] == 3 for i in r1["items"])

        # Double bracket indexing
        r2 = engine.complete({"code": 'sales[["revenue", "co', "line": 1, "col": 21})
        assert [i["label"] for i in r2["items"]] == ["cost"]

        # .loc indexing
        r3 = engine.complete({"code": 'sales.loc[:, "re', "line": 1, "col": 16})
        assert {i["label"] for i in r3["items"]} == {"revenue", "region"}

        # Polars DataFrame columns
        r4 = engine.complete({"code": 'pl_sales["a', "line": 1, "col": 11})
        assert {i["label"] for i in r4["items"]} == {"amount", "area"}

    def test_layer2_local_file_path_completion(self, engine, tmp_path):
        (tmp_path / "sales_2026.csv").write_text("a,b\n1,2\n")
        (tmp_path / "metrics.parquet").write_bytes(b"")
        (tmp_path / ".secret.csv").write_text("a\n1\n")
        (tmp_path / "photo.png").write_bytes(b"")

        engine.set_cwd({"path": str(tmp_path)})
        res = engine.complete({"code": 'pd.read_csv("sal', "line": 1, "col": 16})
        assert [i["label"] for i in res["items"]] == ["sales_2026.csv"]
        assert res["items"][0]["detail"].startswith("csv")
        assert res["items"][0]["boost"] == 3

        res_all = engine.complete({"code": 'open("', "line": 1, "col": 6})
        labels = [i["label"] for i in res_all["items"]]
        assert "sales_2026.csv" in labels
        assert "metrics.parquet" in labels
        assert "../" in labels
        assert ".secret.csv" not in labels
        assert "photo.png" not in labels

    def test_layer2_navigable_parent_and_subdir_paths(self, engine, tmp_path):
        notebooks = tmp_path / "notebooks"
        datasets = tmp_path / "datasets"
        notebooks.mkdir()
        datasets.mkdir()
        (datasets / "creditcard.csv").write_text("id,amount\n1,50\n")
        (datasets / "orders.parquet").write_bytes(b"1234")

        engine.set_cwd({"path": str(notebooks)})

        # Navigating "../" reveals sibling folder datasets/
        r_up = engine.complete({"code": 'pd.read_csv("../', "line": 1, "col": 16})
        up_labels = [i["label"] for i in r_up["items"]]
        assert "datasets/" in up_labels
        assert "../" in up_labels

        # Navigating "../datasets/cre" narrows directly to creditcard.csv
        r_file = engine.complete({"code": 'pd.read_csv("../datasets/cre', "line": 1, "col": 28})
        assert [i["label"] for i in r_file["items"]] == ["creditcard.csv"]
        assert "csv" in r_file["items"][0]["detail"]

    def test_layer3_jedi_enriched_with_namespace(self, engine):
        engine.run_python({"code": "my_table = pd.DataFrame({'a': [1, 2, 3], 'b': [4, 5, 6]})"})
        res = engine.complete({"code": "my_tab", "line": 1, "col": 6})
        matches = [i for i in res["items"] if i["label"] == "my_table"]
        assert len(matches) == 1
        assert matches[0]["boost"] == 2
        assert "DataFrame (3×2)" in matches[0]["detail"]

    def test_layer4_fallback_without_jedi(self, engine, monkeypatch):
        import main as main_mod

        engine.run_python({"code": "alpha_df = pd.DataFrame({'a': [1]})\nalpha_num = 7"})
        # Disable jedi in main (and in runa_worker.completion if present after refactor)
        if hasattr(main_mod, "jedi"):
            monkeypatch.setattr(main_mod, "jedi", None)
        try:
            import runa_worker.completion as comp_mod

            monkeypatch.setattr(comp_mod, "jedi", None)
        except ImportError:
            pass

        # Attribute completion fallback via dir()
        res_attr = engine.complete({"code": "alpha_df.he", "line": 1, "col": 11})
        labels = [i["label"] for i in res_attr["items"]]
        assert "head" in labels

        # Word completion fallback
        res_word = engine.complete({"code": "alpha_", "line": 1, "col": 6})
        word_labels = {i["label"] for i in res_word["items"]}
        assert {"alpha_df", "alpha_num"} <= word_labels
