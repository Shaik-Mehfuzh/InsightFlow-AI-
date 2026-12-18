import os
import uuid
import duckdb
import pandas as pd
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from services.ml_pipeline import detect_anomalies, forecast_sales, predict_churn, segment_customers
from services.sql_guard import execute_duckdb_readonly

app = FastAPI(title="InsightFlow AI FastAPI + DuckDB Backend", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

DB_PATH = os.environ.get("DUCKDB_PATH", "./data/insightflow.duckdb")
os.makedirs(os.path.dirname(DB_PATH), exist_ok=True)
conn = duckdb.connect(DB_PATH)
DATASETS: dict[str, dict] = {}


class SqlRequest(BaseModel):
    sql: str


@app.get("/api/health")
def health():
    return {"status": "ok", "engine": "FastAPI + DuckDB"}


@app.post("/api/datasets/upload")
async def upload_dataset(file: UploadFile = File(...)):
    name = file.filename or "dataset.csv"
    ext = name.lower().split(".")[-1]
    if ext == "csv":
        df = pd.read_csv(file.file)
    elif ext in ("xlsx", "xls"):
        df = pd.read_excel(file.file)
    else:
        raise HTTPException(status_code=400, detail="Unsupported format. Upload CSV or Excel.")

    ds_id = f"ds_{uuid.uuid4().hex[:10]}"
    table_name = f"tbl_{ds_id}"
    conn.register("tmp_df", df)
    conn.execute(f'CREATE OR REPLACE TABLE "{table_name}" AS SELECT * FROM tmp_df')
    conn.unregister("tmp_df")

    DATASETS[ds_id] = {
        "id": ds_id,
        "name": name,
        "table_name": table_name,
        "row_count": int(len(df)),
        "column_count": int(len(df.columns)),
        "duplicate_rows": int(df.duplicated().sum()),
    }
    return {"dataset": DATASETS[ds_id]}


@app.post("/api/datasets/{dataset_id}/sql")
def run_sql(dataset_id: str, payload: SqlRequest):
    ds = DATASETS.get(dataset_id)
    if not ds:
        raise HTTPException(status_code=404, detail="Dataset not found")
    try:
        safe_sql, cols, rows = execute_duckdb_readonly(conn, payload.sql, ds["table_name"])
        return {"sql": safe_sql, "columns": cols, "rows": rows}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.get("/api/datasets/{dataset_id}/ml/segmentation")
def ml_segmentation(dataset_id: str, k: int = 4):
    ds = DATASETS.get(dataset_id)
    if not ds:
        raise HTTPException(status_code=404, detail="Dataset not found")
    df = conn.execute(f'SELECT * FROM "{ds["table_name"]}"').fetchdf()
    return segment_customers(df, k=k)


@app.get("/api/datasets/{dataset_id}/ml/churn")
def ml_churn(dataset_id: str, target: str = "Churned"):
    ds = DATASETS.get(dataset_id)
    if not ds:
        raise HTTPException(status_code=404, detail="Dataset not found")
    df = conn.execute(f'SELECT * FROM "{ds["table_name"]}"').fetchdf()
    return predict_churn(df, target_col=target)


@app.get("/api/datasets/{dataset_id}/ml/anomalies")
def ml_anomalies(dataset_id: str, metric: str = "Revenue"):
    ds = DATASETS.get(dataset_id)
    if not ds:
        raise HTTPException(status_code=404, detail="Dataset not found")
    df = conn.execute(f'SELECT * FROM "{ds["table_name"]}"').fetchdf()
    return detect_anomalies(df, metric_col=metric)


@app.get("/api/datasets/{dataset_id}/ml/forecast")
def ml_forecast(dataset_id: str, date_col: str = "Order Date", target_col: str = "Revenue", horizon: int = 6):
    ds = DATASETS.get(dataset_id)
    if not ds:
        raise HTTPException(status_code=404, detail="Dataset not found")
    df = conn.execute(f'SELECT * FROM "{ds["table_name"]}"').fetchdf()
    return forecast_sales(df, date_col=date_col, target_col=target_col, horizon=horizon)
