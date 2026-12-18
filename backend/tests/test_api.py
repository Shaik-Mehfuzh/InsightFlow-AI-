import duckdb
import pandas as pd
import pytest
from services.sql_guard import validate_readonly_sql
from services.ml_pipeline import segment_customers, predict_churn


def test_sql_guard_blocks_destructive():
    ok, _, _ = validate_readonly_sql("DROP TABLE tbl_1", "tbl_1")
    assert ok is False
    ok2, safe, _ = validate_readonly_sql("SELECT * FROM tbl_1", "tbl_1", max_rows=100)
    assert ok2 is True
    assert "LIMIT 100" in safe


def test_ml_pipeline_segmentation():
    df = pd.DataFrame({
        "spend": [100, 120, 110, 900, 950, 980, 450, 470, 490, 50, 60, 70],
        "freq": [1, 2, 1, 12, 14, 15, 6, 7, 5, 1, 1, 2],
    })
    res = segment_customers(df, k=3)
    assert res["eligible"] is True
    assert res["k"] == 3


def test_churn_rejects_missing_target():
    df = pd.DataFrame({"a": [1, 2, 3], "b": [4, 5, 6]})
    res = predict_churn(df, "Churned")
    assert res["eligible"] is False
