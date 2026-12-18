import numpy as np
import pandas as pd
from sklearn.cluster import KMeans
from sklearn.ensemble import IsolationForest
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, f1_score, precision_score, recall_score, roc_auc_score, silhouette_score
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import StandardScaler
from statsmodels.tsa.holtwinters import ExponentialSmoothing


def forecast_sales(df: pd.DataFrame, date_col: str, target_col: str, horizon: int = 6):
    work = df[[date_col, target_col]].dropna().copy()
    work["period"] = pd.to_datetime(work[date_col]).dt.to_period("M").astype(str)
    series = work.groupby("period")[target_col].sum().sort_index()
    if len(series) < 6:
        return {"eligible": False, "reason": f"Requires >= 6 monthly periods (found {len(series)})."}

    model = ExponentialSmoothing(
        series.values,
        trend="add",
        seasonal="mul" if len(series) >= 24 else None,
        seasonal_periods=12 if len(series) >= 24 else None,
    ).fit()
    preds = model.forecast(horizon)
    residuals = series.values - model.fittedvalues
    rmse = float(np.sqrt(np.mean(residuals ** 2)))
    mae = float(np.mean(np.abs(residuals)))
    return {
        "eligible": True,
        "model": "Statsmodels ExponentialSmoothing",
        "metrics": {"rmse": round(rmse, 2), "mae": round(mae, 2)},
        "forecast": [round(float(v), 2) for v in preds],
    }


def predict_churn(df: pd.DataFrame, target_col: str):
    if target_col not in df.columns:
        return {"eligible": False, "reason": f"Missing churn target column '{target_col}'."}
    num_df = df.select_dtypes(include=[np.number]).dropna()
    if target_col not in num_df.columns or len(num_df) < 40:
        return {"eligible": False, "reason": "Insufficient numeric features or rows for churn modeling."}

    X = num_df.drop(columns=[target_col])
    y = num_df[target_col].astype(int)
    X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=42, stratify=y)
    scaler = StandardScaler()
    clf = LogisticRegression(max_iter=500)
    clf.fit(scaler.fit_transform(X_train), y_train)
    probs = clf.predict_proba(scaler.transform(X_test))[:, 1]
    preds = (probs >= 0.5).astype(int)
    return {
        "eligible": True,
        "metrics": {
            "accuracy": round(float(accuracy_score(y_test, preds)) * 100, 1),
            "precision": round(float(precision_score(y_test, preds, zero_division=0)) * 100, 1),
            "recall": round(float(recall_score(y_test, preds, zero_division=0)) * 100, 1),
            "f1_score": round(float(f1_score(y_test, preds, zero_division=0)) * 100, 1),
            "roc_auc": round(float(roc_auc_score(y_test, probs)), 3),
        },
    }


def segment_customers(df: pd.DataFrame, k: int = 4):
    num_df = df.select_dtypes(include=[np.number]).dropna()
    if num_df.shape[1] < 2 or len(num_df) < k * 3:
        return {"eligible": False, "reason": "Requires >= 2 numeric features and sufficient rows."}
    scaled = StandardScaler().fit_transform(num_df)
    km = KMeans(n_clusters=k, random_state=42, n_init="auto")
    labels = km.fit_predict(scaled)
    return {
        "eligible": True,
        "k": k,
        "inertia": round(float(km.inertia_), 2),
        "silhouette_score": round(float(silhouette_score(scaled, labels)), 3),
    }


def detect_anomalies(df: pd.DataFrame, metric_col: str):
    vals = df[[metric_col]].dropna()
    iso = IsolationForest(contamination=0.03, random_state=42)
    flags = iso.fit_predict(vals.values)
    anomaly_count = int((flags == -1).sum())
    return {
        "eligible": True,
        "metric": metric_col,
        "anomaly_count": anomaly_count,
        "total_rows": len(vals),
    }
