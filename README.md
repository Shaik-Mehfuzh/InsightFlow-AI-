# InsightFlow AI — Autonomous AI Business Analyst

**InsightFlow AI** is an end-to-end, portfolio-grade Business Intelligence, Natural-Language-to-SQL, Automated Exploratory Data Analysis (EDA), and Machine Learning analytics platform. Users can upload raw CSV or Excel datasets, ask business questions in plain English, inspect validated read-only SQL queries, run deterministic forecasting/churn/clustering/anomaly models, prioritize product action plans, and export boardroom-ready PDF executive reports.

---

## Architecture Overview

```
+-------------------------------------------------------------------+
|                     React 19 + TypeScript SPA                     |
|  Overview · Datasets · EDA · Ask Your Data · Insights · ML · PDF  |
+---------------------------------+---------------------------------+
                                  | REST API (/api/*)
                                  v
+-------------------------------------------------------------------+
|             Express + TypeScript Server (server.ts)               |
|                                                                   |
|  +---------------+  +---------------+  +-----------------------+  |
|  | Dataset       |  | Read-Only SQL |  | Deterministic ML &    |  |
|  | Profiler &    |  | Validator &   |  | KPI Engine            |  |
|  | Automated EDA |  | Guardrails    |  | (OLS, LogReg, KMeans) |  |
|  +-------+-------+  +-------+-------+  +-----------+-----------+  |
|          |                  |                      |              |
|          v                  v                      v              |
|  +-------------------------------------------------------------+  |
|  |      Persistent SQLite Engine (sql.js / data/*.sqlite)      |  |
|  +-------------------------------------------------------------+  |
|                                  |                                |
|                                  v                                |
|  +-------------------------------------------------------------+  |
|  |  Gemini Interactions API Tool-Calling Agent (@google/genai) |  |
|  +-------------------------------------------------------------+  |
+-------------------------------------------------------------------+

Optional Python FastAPI + DuckDB + Scikit-learn Companion (/backend)
```

---

## Project Folder Structure

```
insightflow-ai/
├── server.ts                      # Express API server & Vite SPA integration
├── server/
│   ├── db.ts                      # Persistent SQLite database (sql.js)
│   ├── profiler.ts                # CSV/XLSX parser, schema & quality profiler, EDA
│   ├── sqlValidator.ts            # Strict read-only SQL security validator
│   ├── kpiEngine.ts               # Parameterized SQL BI KPI calculator
│   ├── mlEngine.ts                # Forecasting, Logistic Regression Churn, K-Means++, Anomaly Detection
│   ├── geminiAgent.ts             # @google/genai Interactions API tool-calling analyst & insight engine
│   └── sampleDatasets.ts          # Built-in Global Retail Sales & SaaS Churn datasets
├── src/
│   ├── App.tsx                    # 10-view SaaS workspace shell & dark/light theme manager
│   ├── types/analytics.ts         # Shared TypeScript interfaces
│   ├── lib/api.ts                 # Typed API client
│   ├── lib/pdfExport.ts           # jsPDF executive report & CSV exporter
│   └── components/                # Modular BI, EDA, NL-to-SQL, ML, Insights, Decisions & Reports UI
├── backend/                       # Companion Python FastAPI + DuckDB + Scikit-learn backend
│   ├── main.py
│   ├── requirements.txt
│   ├── services/sql_guard.py
│   ├── services/ml_pipeline.py
│   └── tests/test_api.py
├── tests/
│   └── analytics.test.ts          # Automated Node test suite
├── Dockerfile
├── docker-compose.yml
└── .env.example
```

---

## Core Capabilities

1. **Dataset Management & Quality Audit**: CSV/Excel (`.csv`, `.xlsx`, `.xls`) upload, automatic column type & semantic role inference, missingness percentages, duplicate row detection, quality scoring, multi-dataset registry, and paginated previews.
2. **Automated Exploratory Data Analysis**: Numerical summary stats (mean, median, std, IQR, skewness, outliers), histograms, categorical distributions, Pearson correlation matrix heatmap, and custom X/Y chart builder.
3. **Natural Language Data Analyst (NL-to-SQL)**: Uses Gemini tool-calling (`execute_readonly_sql`) to inspect the schema, generate SQLite `SELECT` queries, validate them against destructive SQL keywords/system tables, execute with row/timeout bounds, and recommend interactive Recharts visualizations.
4. **AI Business Insights & Product Decision Workspace**: Synthesizes grounded insights categorized as `Observed Fact`, `Statistical Finding`, `Prediction`, and `AI Recommendation`, paired with an Impact-vs-Effort prioritization matrix and action tracker.
5. **Machine Learning Modules**:
   - **Sales Forecasting**: OLS Linear Trend + Seasonal Decomposition with RMSE, MAE, MAPE, $R^2$, and 80%/95% prediction intervals.
   - **Customer Churn Prediction**: L2-Regularized Logistic Regression with 80/20 holdout evaluation (Precision, Recall, F1, ROC-AUC), feature weights, and prerequisite checks.
   - **Customer Segmentation**: K-Means++ RFM clustering with Silhouette Score & Inertia metrics.
   - **Anomaly Detection**: Z-Score + Tukey IQR fence outlier detection across time series and individual transactions.
6. **Executive PDF Reports**: Compiles a 10-section executive report and exports cleanly via `jsPDF`.

---

## API Documentation

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Health status check |
| `GET` | `/api/datasets` | List ingested datasets |
| `POST` | `/api/datasets/upload` | Upload `.csv` or `.xlsx` dataset |
| `POST` | `/api/datasets/sample` | Load built-in `retail` or `churn` dataset |
| `GET` | `/api/datasets/:id/eda` | Compute Automated EDA |
| `GET` | `/api/datasets/:id/kpis` | Compute filtered BI KPIs |
| `POST` | `/api/datasets/:id/ask` | Run Gemini NL-to-SQL analyst |
| `POST` | `/api/datasets/:id/sql` | Execute validated read-only SQL |
| `POST` | `/api/datasets/:id/insights/generate` | Generate grounded AI insights |
| `GET` | `/api/datasets/:id/ml/forecast` | Run Sales Forecasting |
| `GET` | `/api/datasets/:id/ml/churn` | Run Churn Prediction |
| `GET` | `/api/datasets/:id/ml/segmentation` | Run K-Means++ Segmentation |
| `GET` | `/api/datasets/:id/ml/anomalies` | Run Anomaly Detection |
| `POST` | `/api/datasets/:id/report` | Compile 10-section Executive Report |

---

## Installation & Running Locally

### 1. Live Full-Stack Node.js + React App (Default)

```bash
cp .env.example .env
# Set GEMINI_API_KEY in .env
npm install
npm run dev
```
Open `http://localhost:3000`.

### 2. Running the Companion Python FastAPI + DuckDB Backend

```bash
cd backend
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

### 3. Docker Compose

```bash
docker compose up --build
```

---

## Testing Instructions

Run the Node/TypeScript analytics & security test suite:

```bash
npm test
npm run lint
npm run build
```

Run the Python FastAPI backend tests:

```bash
cd backend
pytest -v
```

---

## Known Limitations & Future Roadmap

- **Current Scope**: The live Node runtime executes deterministic TypeScript ML pipelines (OLS Seasonal Regression, L2 Logistic Regression, K-Means++, Z-Score/IQR) for instant zero-Python-dependency execution; use `/backend` when XGBoost, Statsmodels ExponentialSmoothing, or IsolationForest are needed on larger datasets.
- **Database**: Uses persistent SQLite (`sql.js`) locally; schema and SQL layer are structured for straightforward migration to PostgreSQL (`DATABASE_URL`).
- **Roadmap**: PostgreSQL connector, scheduled automated anomaly alerts, and multi-table JOIN modeling across uploaded workbooks.
