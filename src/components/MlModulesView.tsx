import React, { useEffect, useState } from 'react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle } from 'lucide-react';
import { api } from '../lib/api';
import type {
  AnomalyDetectionResult,
  ChurnPredictionResult,
  DatasetMetadata,
  ForecastResult,
  SegmentationResult,
} from '../types/analytics';

const CLUSTER_COLORS = ['#2563EB', '#7C3AED', '#10B981', '#F59E0B', '#EF4444', '#0EA5E9'];

function fmtNum(n: number): string {
  return n.toLocaleString(undefined, { maximumFractionDigits: 2 });
}

// 1. SALES FORECASTING VIEW
export const SalesForecastingView: React.FC<{ dataset: DatasetMetadata }> = ({ dataset }) => {
  const numericCols = dataset.columns.filter((c) => c.kind === 'numeric');
  const [horizon, setHorizon] = useState(6);
  const [target, setTarget] = useState<string>('');
  const [result, setResult] = useState<ForecastResult | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setTarget('');
  }, [dataset.id]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .getForecast(dataset.id, horizon, target || undefined)
      .then((res) => {
        if (active) setResult(res);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [dataset.id, horizon, target]);

  if (loading || !result) {
    return <div className="h-72 animate-pulse rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800" />;
  }

  const combinedChart = [
    ...result.historical.map((h) => ({
      period: h.period,
      actual: h.actual,
      fitted: h.fitted,
      predicted: null as number | null,
      band95: null as [number, number] | null,
    })),
    ...result.forecast.map((f) => ({
      period: f.period,
      actual: null as number | null,
      fitted: null as number | null,
      predicted: f.predicted,
      band95: [f.lower95, f.upper95] as [number, number],
    })),
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Sales & Revenue Forecasting
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {result.modelName} · Historical fit, error metrics, and 80%/95% prediction intervals.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {numericCols.length > 0 && (
            <select
              value={target || result.targetColumn || ''}
              onChange={(e) => setTarget(e.target.value)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
            >
              {numericCols.map((c) => (
                <option key={c.name} value={c.name}>
                  Target: {c.originalName}
                </option>
              ))}
            </select>
          )}
          <select
            value={horizon}
            onChange={(e) => setHorizon(Number(e.target.value))}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
          >
            <option value={3}>Horizon: 3 Months</option>
            <option value={6}>Horizon: 6 Months</option>
            <option value={9}>Horizon: 9 Months</option>
            <option value={12}>Horizon: 12 Months</option>
          </select>
        </div>
      </div>

      {!result.eligible ? (
        <div className="rounded-xl border border-amber-200 dark:border-amber-900/50 bg-amber-50 dark:bg-amber-950/30 p-6 flex items-start gap-3">
          <AlertTriangle className="h-5 w-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Dataset Not Eligible for Forecasting
            </h2>
            <p className="mt-1 text-xs text-slate-700 dark:text-slate-300">{result.reason}</p>
          </div>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">RMSE</p>
              <p className="mt-1 text-xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {fmtNum(result.metrics.rmse)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">MAE</p>
              <p className="mt-1 text-xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {fmtNum(result.metrics.mae)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">MAPE</p>
              <p className="mt-1 text-xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {result.metrics.mape}%
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">Model R²</p>
              <p className="mt-1 text-xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {result.metrics.r2}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-4">
              Historical vs. Predicted Trajectory (with 95% Interval)
            </h2>
            <div className="h-80 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={combinedChart} margin={{ top: 8, right: 16, left: 4, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" className="dark:opacity-20" />
                  <XAxis dataKey="period" tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                  <Tooltip />
                  <Area
                    type="monotone"
                    dataKey="band95"
                    name="95% Interval"
                    stroke="none"
                    fill="#7C3AED"
                    fillOpacity={0.14}
                  />
                  <Line
                    type="monotone"
                    dataKey="actual"
                    name="Actual"
                    stroke="#2563EB"
                    strokeWidth={2}
                    dot={{ r: 3 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="fitted"
                    name="Model Fit"
                    stroke="#94a3b8"
                    strokeDasharray="4 4"
                    dot={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="predicted"
                    name="Forecast"
                    stroke="#7C3AED"
                    strokeWidth={2.5}
                    dot={{ r: 4 }}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-3">
              Forecast Horizon Table
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <th className="py-2 font-medium">Future Period</th>
                    <th className="py-2 text-right font-medium">Predicted Value</th>
                    <th className="py-2 text-right font-medium">80% Interval</th>
                    <th className="py-2 text-right font-medium">95% Interval</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {result.forecast.map((f) => (
                    <tr key={f.period}>
                      <td className="py-2.5 font-mono text-slate-900 dark:text-slate-100">{f.period}</td>
                      <td className="py-2.5 text-right tabular-nums font-semibold text-violet-600 dark:text-violet-400">
                        {fmtNum(f.predicted)}
                      </td>
                      <td className="py-2.5 text-right tabular-nums text-slate-600 dark:text-slate-400">
                        {fmtNum(f.lower80)} – {fmtNum(f.upper80)}
                      </td>
                      <td className="py-2.5 text-right tabular-nums text-slate-600 dark:text-slate-400">
                        {fmtNum(f.lower95)} – {fmtNum(f.upper95)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
};

// 2. CUSTOMER ANALYTICS VIEW (Segmentation + Churn Prediction)
export const CustomerAnalyticsView: React.FC<{
  dataset: DatasetMetadata;
  onLoadChurnSample: () => Promise<void>;
}> = ({ dataset, onLoadChurnSample }) => {
  const [tab, setTab] = useState<'segmentation' | 'churn'>('segmentation');
  const [k, setK] = useState(4);
  const [seg, setSeg] = useState<SegmentationResult | null>(null);
  const [churn, setChurn] = useState<ChurnPredictionResult | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([api.getSegmentation(dataset.id, k), api.getChurn(dataset.id)])
      .then(([sRes, cRes]) => {
        if (!active) return;
        setSeg(sRes);
        setChurn(cRes);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [dataset.id, k]);

  if (loading) {
    return <div className="h-72 animate-pulse rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800" />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Customer Analytics & Machine Learning
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            K-Means++ RFM Customer Segmentation and L2 Logistic Regression Churn Risk Modeling.
          </p>
        </div>
        <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 dark:bg-slate-800 p-1 shrink-0">
          <button
            onClick={() => setTab('segmentation')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium whitespace-nowrap ${
              tab === 'segmentation'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Customer Segmentation
          </button>
          <button
            onClick={() => setTab('churn')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium whitespace-nowrap ${
              tab === 'churn'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Churn Prediction
          </button>
        </div>
      </div>

      {tab === 'segmentation' && seg && (
        !seg.eligible ? (
          <div className="rounded-xl border border-amber-200 dark:border-amber-900/50 bg-amber-50 dark:bg-amber-950/30 p-6 flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Segmentation Prerequisites Not Met
              </h2>
              <p className="mt-1 text-xs text-slate-700 dark:text-slate-300">{seg.reason}</p>
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <div className="flex flex-wrap gap-6 text-xs">
                <div>
                  <span className="text-slate-500 dark:text-slate-400">Model</span>
                  <p className="font-semibold text-slate-900 dark:text-slate-100">{seg.modelName}</p>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">Silhouette Score</span>
                  <p className="font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                    {seg.silhouetteScore}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">Inertia (WCSS)</span>
                  <p className="font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                    {seg.inertia}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Clusters (K):
                </label>
                <select
                  value={k}
                  onChange={(e) => setK(Number(e.target.value))}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1 text-xs text-slate-900 dark:text-slate-100"
                >
                  {[2, 3, 4, 5, 6].map((val) => (
                    <option key={val} value={val}>
                      {val} Clusters
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
                  Cluster Distribution (Frequency vs. Monetary Value)
                </h2>
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <ScatterChart margin={{ top: 10, right: 16, left: 0, bottom: 10 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" className="dark:opacity-20" />
                      <XAxis type="number" dataKey="x" name="Frequency" tick={{ fontSize: 11, fill: '#64748b' }} />
                      <YAxis type="number" dataKey="y" name="Monetary" tick={{ fontSize: 11, fill: '#64748b' }} />
                      <Tooltip cursor={{ strokeDasharray: '3 3' }} />
                      <Scatter name="Customers" data={seg.points}>
                        {seg.points.map((pt, i) => (
                          <Cell
                            key={i}
                            fill={CLUSTER_COLORS[pt.clusterId % CLUSTER_COLORS.length]}
                          />
                        ))}
                      </Scatter>
                    </ScatterChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 overflow-x-auto">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
                  Segment Profiles
                </h2>
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                      <th className="py-2 font-medium">Segment</th>
                      <th className="py-2 text-right font-medium">Count</th>
                      <th className="py-2 text-right font-medium">Avg Spend</th>
                      <th className="py-2 text-right font-medium">Avg Orders</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {seg.segments.map((s) => (
                      <tr key={s.clusterId}>
                        <td className="py-2.5">
                          <p className="font-semibold text-slate-900 dark:text-slate-100">
                            {s.label}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {s.characteristics}
                          </p>
                        </td>
                        <td className="py-2.5 text-right tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {s.size} ({s.pct}%)
                        </td>
                        <td className="py-2.5 text-right tabular-nums text-slate-700 dark:text-slate-300">
                          {fmtNum(s.avgMonetary)}
                        </td>
                        <td className="py-2.5 text-right tabular-nums text-slate-700 dark:text-slate-300">
                          {s.avgFrequency}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )
      )}

      {tab === 'churn' && churn && (
        !churn.eligible ? (
          <div className="rounded-xl border border-amber-200 dark:border-amber-900/50 bg-amber-50 dark:bg-amber-950/30 p-6 space-y-3">
            <div className="flex items-start gap-3">
              <AlertTriangle className="h-5 w-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Churn Modeling Prerequisites Not Met
                </h2>
                <p className="mt-1 text-xs text-slate-700 dark:text-slate-300">{churn.reason}</p>
              </div>
            </div>
            <button
              onClick={onLoadChurnSample}
              className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
            >
              Load SaaS Customer Churn 2025 Sample Dataset
            </button>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                <p className="text-xs text-slate-500 dark:text-slate-400">Baseline Churn Rate</p>
                <p className="mt-1 text-xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {churn.churnRatePct}%
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                <p className="text-xs text-slate-500 dark:text-slate-400">Holdout Precision</p>
                <p className="mt-1 text-xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {churn.metrics.precision}%
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                <p className="text-xs text-slate-500 dark:text-slate-400">Holdout Recall</p>
                <p className="mt-1 text-xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {churn.metrics.recall}%
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                <p className="text-xs text-slate-500 dark:text-slate-400">F1-Score</p>
                <p className="mt-1 text-xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {churn.metrics.f1Score}%
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                <p className="text-xs text-slate-500 dark:text-slate-400">ROC-AUC</p>
                <p className="mt-1 text-xl font-semibold tabular-nums text-blue-600 dark:text-blue-400">
                  {churn.metrics.rocAuc}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
                  Feature Importance (Standardized |β|)
                </h2>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={churn.featureImportance}
                      layout="vertical"
                      margin={{ top: 4, right: 20, left: 20, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" className="dark:opacity-20" />
                      <XAxis type="number" tick={{ fontSize: 11, fill: '#64748b' }} />
                      <YAxis
                        type="category"
                        dataKey="feature"
                        width={110}
                        tick={{ fontSize: 11, fill: '#64748b' }}
                      />
                      <Tooltip />
                      <Bar dataKey="weight" name="Importance |β|">
                        {churn.featureImportance.map((f, idx) => (
                          <Cell
                            key={idx}
                            fill={f.direction === 'increases_churn' ? '#DC2626' : '#16A34A'}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
                  Red drivers increase churn risk · Green drivers improve retention.
                </p>
              </div>

              <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 overflow-x-auto">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
                  Highest Churn Risk Accounts
                </h2>
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                      <th className="py-2 font-medium">Customer ID</th>
                      <th className="py-2 text-right font-medium">Churn Prob.</th>
                      <th className="py-2 pl-4 font-medium">Risk Tier</th>
                      <th className="py-2 font-medium">Primary Drivers</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {churn.highRiskEntities.map((e) => (
                      <tr key={e.entityId}>
                        <td className="py-2 font-mono text-slate-900 dark:text-slate-100">
                          {e.entityId}
                        </td>
                        <td className="py-2 text-right tabular-nums font-semibold text-red-600 dark:text-red-400">
                          {e.probability}%
                        </td>
                        <td className="py-2 pl-4 font-medium text-slate-700 dark:text-slate-300">
                          {e.riskTier}
                        </td>
                        <td className="py-2 text-slate-600 dark:text-slate-400">{e.keyFactors}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )
      )}
    </div>
  );
};

// 3. ANOMALY DETECTION VIEW
export const AnomalyDetectionView: React.FC<{ dataset: DatasetMetadata }> = ({ dataset }) => {
  const numericCols = dataset.columns.filter((c) => c.kind === 'numeric');
  const [metric, setMetric] = useState('');
  const [zThresh, setZThresh] = useState(2.2);
  const [result, setResult] = useState<AnomalyDetectionResult | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setMetric('');
  }, [dataset.id]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .getAnomalies(dataset.id, metric || undefined, zThresh)
      .then((res) => {
        if (active) setResult(res);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [dataset.id, metric, zThresh]);

  if (loading || !result) {
    return <div className="h-72 animate-pulse rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800" />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Statistical Anomaly Detection
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {result.method} across {result.totalPointsAnalyzed.toLocaleString()} records.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {numericCols.length > 0 && (
            <select
              value={metric || result.metricColumn}
              onChange={(e) => setMetric(e.target.value)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
            >
              {numericCols.map((c) => (
                <option key={c.name} value={c.name}>
                  Metric: {c.originalName}
                </option>
              ))}
            </select>
          )}
          <div className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs">
            <span className="text-slate-600 dark:text-slate-400">Z-Threshold:</span>
            <span className="font-mono font-semibold tabular-nums">{zThresh.toFixed(1)}</span>
            <input
              type="range"
              min={1.6}
              max={3.5}
              step={0.2}
              value={zThresh}
              onChange={(e) => setZThresh(Number(e.target.value))}
              className="w-20"
            />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Flagged Anomalies</p>
          <p className="mt-1 text-xl font-semibold tabular-nums text-red-600 dark:text-red-400">
            {result.anomalyCount}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Anomaly Rate</p>
          <p className="mt-1 text-xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {result.anomalyRatePct}%
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">IQR Lower Fence</p>
          <p className="mt-1 text-xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {fmtNum(result.iqrBounds.lower)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">IQR Upper Fence</p>
          <p className="mt-1 text-xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {fmtNum(result.iqrBounds.upper)}
          </p>
        </div>
      </div>

      {result.timeSeriesAnomalies.length > 0 && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-3">
            Period Trend & Rolling Mean Anomalies
          </h2>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={result.timeSeriesAnomalies}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" className="dark:opacity-20" />
                <XAxis dataKey="period" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                <Tooltip />
                <ReferenceLine y={0} stroke="#cbd5e1" />
                <Line
                  type="monotone"
                  dataKey="value"
                  name="Observed Total"
                  stroke="#2563EB"
                  strokeWidth={2}
                />
                <Line
                  type="monotone"
                  dataKey="rollingMean"
                  name="3-Period Rolling Mean"
                  stroke="#94a3b8"
                  strokeDasharray="4 4"
                  dot={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-3">
          Outlier Transactions ({result.transactionAnomalies.length} shown)
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <th className="py-2 font-medium">Record</th>
                <th className="py-2 font-medium">Context</th>
                <th className="py-2 text-right font-medium">Value</th>
                <th className="py-2 text-right font-medium">Z-Score</th>
                <th className="py-2 text-right font-medium">Deviation</th>
                <th className="py-2 pl-4 font-medium">Severity</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {result.transactionAnomalies.map((a) => (
                <tr key={a.rowIndex}>
                  <td className="py-2 font-mono text-slate-900 dark:text-slate-100">{a.label}</td>
                  <td className="py-2 text-slate-600 dark:text-slate-400">{a.context}</td>
                  <td className="py-2 text-right tabular-nums font-medium text-slate-900 dark:text-slate-100">
                    {fmtNum(a.value)}
                  </td>
                  <td className="py-2 text-right tabular-nums font-mono text-slate-700 dark:text-slate-300">
                    {a.zScore}
                  </td>
                  <td className="py-2 text-right tabular-nums text-slate-600 dark:text-slate-400">
                    {a.deviationPct >= 0 ? '+' : ''}
                    {a.deviationPct}%
                  </td>
                  <td className="py-2 pl-4 font-semibold text-amber-700 dark:text-amber-400">
                    {a.severity}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
