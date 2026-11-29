import duckdb
import polars as pl
import pytest


class TestSqlExecution:
    def test_basic_select_and_semicolon_stripping(self, engine):
        res = engine.run_sql({"sql": "SELECT 1 AS a, 'hola' AS b;"})
        assert res["ok"] is True
        assert res["kind"] == "table"
        assert res["var_name"] == "sql_result"
        assert res["total_rows"] == 1
        assert res["is_sampled"] is False
        assert res["full_row_count"] == 1
        assert res["rows"] == [[1, "hola"]]
        assert "sql_result" in engine.namespace

    def test_zero_copy_pandas_and_polars_query(self, engine):
        engine.run_python(
            {
                "code": (
                    "pd_df = pd.DataFrame({'id': [1, 2, 3], 'v': [10, 20, 30]})\n"
                    "pl_df = pl.DataFrame({'id': [2, 3], 'tag': ['x', 'y']})\n"
                )
            }
        )
        res = engine.run_sql(
            {
                "sql": "SELECT p.id, p.v, q.tag FROM pd_df p JOIN pl_df q ON p.id = q.id ORDER BY p.id",
                "out_var": "joined_df",
            }
        )
        assert res["ok"] is True
        assert res["var_name"] == "joined_df"
        assert res["rows"] == [[2, 20, "x"], [3, 30, "y"]]

        # Subsequent SQL can query the newly registered out_var directly
        res2 = engine.run_sql({"sql": "SELECT SUM(v) AS total FROM joined_df"})
        assert res2["ok"] is True
        assert res2["rows"] == [[50]]

    def test_stale_dataframe_unregistered(self, engine):
        engine.run_python({"code": "temp_df = pd.DataFrame({'a': [1, 2]})"})
        res1 = engine.run_sql({"sql": "SELECT COUNT(*) FROM temp_df"})
        assert res1["ok"] is True

        # Overwrite with non-DataFrame
        engine.run_python({"code": "temp_df = 999"})
        res2 = engine.run_sql({"sql": "SELECT COUNT(*) FROM temp_df"})
        assert res2["ok"] is False
        assert res2["kind"] == "empty"
        assert res2["error_type"] is not None

    def test_polars_output_format(self, engine):
        res = engine.run_sql(
            {
                "sql": "SELECT range AS n FROM range(5)",
                "out_var": "pl_out",
                "output_format": "polars",
            }
        )
        assert res["ok"] is True
        assert isinstance(engine.namespace["pl_out"], pl.DataFrame)
        assert res["total_rows"] == 5

    def test_sample_limit_applied_and_not_applied(self, engine):
        res_sampled = engine.run_sql(
            {"sql": "SELECT range AS n FROM range(50)", "sample_limit": 10}
        )
        assert res_sampled["ok"] is True
        assert res_sampled["is_sampled"] is True
        assert res_sampled["total_rows"] == 10
        assert res_sampled["full_row_count"] == 50

        res_full = engine.run_sql(
            {"sql": "SELECT range AS n FROM range(5)", "sample_limit": 10}
        )
        assert res_full["ok"] is True
        assert res_full["is_sampled"] is False
        assert res_full["total_rows"] == 5
        assert res_full["full_row_count"] == 5

    def test_sql_syntax_error(self, engine):
        res = engine.run_sql({"sql": "SELECT FROM WHERE"})
        assert res["ok"] is False
        assert res["kind"] == "empty"
        assert "error_type" in res
        assert "error_msg" in res
        assert "traceback" in res


class TestFetchRows:
    def test_pagination_and_sorting(self, engine):
        engine.run_python(
            {
                "code": (
                    "import numpy as np\n"
                    "data = pd.DataFrame({'k': [3, 1, np.nan, 2, 4], 'name': ['c', 'a', 'nan', 'b', 'd']})\n"
                )
            }
        )
        asc = engine.fetch_rows(
            {"var_name": "data", "offset": 0, "limit": 3, "sort_by": "k", "sort_dir": "asc"}
        )
        assert asc["ok"] is True
        assert asc["total_rows"] == 5
        assert asc["offset"] == 0
        assert asc["limit"] == 3
        assert [r[0] for r in asc["rows"]] == [1.0, 2.0, 3.0]

        desc = engine.fetch_rows(
            {"var_name": "data", "offset": 0, "limit": 5, "sort_by": "k", "sort_dir": "desc"}
        )
        # NaN must stay at the end even when sorting descending
        assert [r[0] for r in desc["rows"]] == [4.0, 3.0, 2.0, 1.0, None]

        # Pagination offset
        page2 = engine.fetch_rows(
            {"var_name": "data", "offset": 2, "limit": 2, "sort_by": "k", "sort_dir": "asc"}
        )
        assert [r[0] for r in page2["rows"]] == [3.0, 4.0]

    def test_sort_by_nonexistent_column_is_ignored(self, engine):
        engine.run_python({"code": "d = pd.DataFrame({'a': [2, 1]})"})
        res = engine.fetch_rows({"var_name": "d", "sort_by": "does_not_exist"})
        assert res["ok"] is True
        assert res["rows"] == [[2], [1]]

    def test_missing_var_raises_key_error(self, engine):
        with pytest.raises(KeyError):
            engine.fetch_rows({"var_name": "unknown_df"})


class TestDatabaseConnections:
    def test_attach_query_replace_list_and_detach_duckdb(self, engine, tmp_path):
        db_file = tmp_path / "sample.duckdb"
        con = duckdb.connect(str(db_file))
        con.execute("CREATE TABLE users (id INT, name VARCHAR)")
        con.execute("INSERT INTO users VALUES (1, 'Ada'), (2, 'Linus')")
        con.close()

        attached = engine.attach_db(
            {
                "alias": "my-db!",
                "db_type": "duckdb",
                "conn_str": str(db_file),
                "read_only": True,
            }
        )
        assert attached["ok"] is True
        conn_info = attached["connection"]
        assert conn_info["alias"] == "my_db_"
        assert conn_info["db_type"] == "duckdb"
        assert conn_info["read_only"] is True
        assert "users" in conn_info["tables"]

        listed = engine.list_connections()
        assert len(listed["connections"]) == 1
        assert listed["connections"][0]["alias"] == "my_db_"

        sql_res = engine.run_sql({"sql": "SELECT name FROM my_db_.users ORDER BY id"})
        assert sql_res["ok"] is True
        assert sql_res["rows"] == [["Ada"], ["Linus"]]

        # Re-attaching same alias replaces cleanly
        reattached = engine.attach_db(
            {"alias": "my_db_", "db_type": "duckdb", "conn_str": str(db_file), "read_only": True}
        )
        assert reattached["ok"] is True
        assert len(engine.list_connections()["connections"]) == 1

        detached = engine.detach_db({"alias": "my_db_"})
        assert detached == {"ok": True}
        assert engine.list_connections() == {"connections": []}

    def test_attach_validation_errors(self, engine):
        with pytest.raises(ValueError):
            engine.attach_db({"alias": "", "db_type": "duckdb", "conn_str": "/tmp/a.db"})
        with pytest.raises(ValueError):
            engine.attach_db({"alias": "db1", "db_type": "duckdb", "conn_str": ""})
        with pytest.raises(ValueError):
            engine.attach_db({"alias": "db1", "db_type": "oracle", "conn_str": "/tmp/a.db"})
