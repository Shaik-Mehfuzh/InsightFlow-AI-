import React, { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../lib/api';
import type { DatasetMetadata, EDAResult } from '../types/analytics';

interface AutomatedEdaViewProps {
  dataset: DatasetMetadata;
}

export const AutomatedEdaView: React.FC<AutomatedEdaViewProps> = ({ dataset }) => {
  const [eda, setEda] = useState<EDAResult | null>(null);
  const [loading, setLoading] = useState(true);

  const numericCols = dataset.columns.filter((c) => c.kind === 'numeric');
  const [xCol, setXCol] = useState(dataset.columns[0]?.name || '');
  const [yCol, setYCol] = useState(numericCols[0]?.name || dataset.columns[0]?.name || '');
  const [agg, setAgg] = useState<'sum' | 'avg' | 'count' | 'raw'>('sum');
  const [chartType, setChartType] = useState<'bar' | 'line' | 'scatter'>('bar');
  const [customPoints, setCustomPoints] = useState<Array<{ x: string | number; y: number }>>([]);
  const [loadingCustom, setLoadingCustom] = useState(false);

  useEffect(() => {
    const firstCat =
      dataset.columns.find((c) => c.kind === 'categorical' || c.kind === 'datetime')?.name ||
      dataset.columns[0]?.name ||
      '';
    const firstNum =
      dataset.columns.find((c) => c.kind === 'numeric')?.name || dataset.columns[0]?.name || '';
    setXCol(firstCat);
    setYCol(firstNum);
  }, [dataset.id, dataset.columns]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .getEDA(dataset.id)
      .then((res) => {
        if (active) setEda(res);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [dataset.id]);

  const handleGenerateCustom = async () => {
    if (!xCol || !yCol) return;
    setLoadingCustom(true);
    try {
      const res = await api.getCustomChart(dataset.id, xCol, yCol, agg);
      setCustomPoints(res.points);
    } finally {
      setLoadingCustom(false);
    }
  };

  useEffect(() => {
    if (xCol && yCol) {
      void handleGenerateCustom();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataset.id, xCol, yCol, agg]);

  if (loading || !eda) {
    return (
      <div className="space-y-4">
        <div className="h-12 w-72 animate-pulse rounded-lg bg-slate-200 dark:bg-slate-800" />
        <div className="h-64 animate-pulse rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Automated Exploratory Data Analysis
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Deterministic summary statistics, distributions, Pearson correlations, Tukey IQR outliers, and custom visualization builder.
        </p>
      </div>

      {/* Custom Chart Builder */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between mb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Custom Feature Explorer
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Select any X/Y columns and aggregation mode to inspect relationships
            </p>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                X Axis
              </label>
              <select
                value={xCol}
                onChange={(e) => setXCol(e.target.value)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
              >
                {dataset.columns.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.originalName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                Y Metric
              </label>
              <select
                value={yCol}
                onChange={(e) => setYCol(e.target.value)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
              >
                {dataset.columns.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.originalName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                Aggregation
              </label>
              <select
                value={agg}
                onChange={(e) => setAgg(e.target.value as 'sum' | 'avg' | 'count' | 'raw')}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="sum">Sum</option>
                <option value="avg">Average</option>
                <option value="count">Count</option>
                <option value="raw">Raw Points (Scatter)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                Chart Type
              </label>
              <div className="flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5">
                {(['bar', 'line', 'scatter'] as const).map((t) => (
                  <button
                    key={t}
                    onClick={() => setChartType(t)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium capitalize ${
                      chartType === t
                        ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-sm'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="h-72 w-full">
          {loadingCustom ? (
            <div className="flex h-full items-center justify-center text-xs text-slate-400">
              Computing aggregation...
            </div>
          ) : chartType === 'bar' ? (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={customPoints} margin={{ top: 8, right: 16, left: 0, bottom: 18 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" className="dark:opacity-20" />
                <XAxis dataKey="x" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                <Tooltip />
                <Bar dataKey="y" name={yCol} fill="#2563EB" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : chartType === 'line' ? (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={customPoints} margin={{ top: 8, right: 16, left: 0, bottom: 18 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" className="dark:opacity-20" />
                <XAxis dataKey="x" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                <Tooltip />
                <Line type="monotone" dataKey="y" name={yCol} stroke="#7C3AED" strokeWidth={2} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart margin={{ top: 8, right: 16, left: 0, bottom: 18 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" className="dark:opacity-20" />
                <XAxis dataKey="x" name={xCol} tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis dataKey="y" name={yCol} tick={{ fontSize: 11, fill: '#64748b' }} />
                <Tooltip cursor={{ strokeDasharray: '3 3' }} />
                <Scatter name={`${xCol} vs ${yCol}`} data={customPoints} fill="#2563EB" />
              </ScatterChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Numeric Summary Statistics */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-3">
          Numerical Summary Statistics
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <th className="py-2 font-medium">Column</th>
                <th className="py-2 text-right font-medium">Count</th>
                <th className="py-2 text-right font-medium">Mean</th>
                <th className="py-2 text-right font-medium">Median</th>
                <th className="py-2 text-right font-medium">Std Dev</th>
                <th className="py-2 text-right font-medium">Min</th>
                <th className="py-2 text-right font-medium">Q25</th>
                <th className="py-2 text-right font-medium">Q75</th>
                <th className="py-2 text-right font-medium">Max</th>
                <th className="py-2 text-right font-medium">Skew</th>
                <th className="py-2 text-right font-medium">IQR Outliers</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {eda.summaryStats
                .filter((c) => c.kind === 'numeric')
                .map((c) => (
                  <tr key={c.name} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2 font-mono text-slate-900 dark:text-slate-100">{c.name}</td>
                    <td className="py-2 text-right tabular-nums text-slate-700 dark:text-slate-300">
                      {c.nonNullCount.toLocaleString()}
                    </td>
                    <td className="py-2 text-right tabular-nums text-slate-700 dark:text-slate-300">
                      {c.mean?.toLocaleString()}
                    </td>
                    <td className="py-2 text-right tabular-nums text-slate-700 dark:text-slate-300">
                      {c.median?.toLocaleString()}
                    </td>
                    <td className="py-2 text-right tabular-nums text-slate-600 dark:text-slate-400">
                      {c.std?.toLocaleString()}
                    </td>
                    <td className="py-2 text-right tabular-nums text-slate-600 dark:text-slate-400">
                      {c.min?.toLocaleString()}
                    </td>
                    <td className="py-2 text-right tabular-nums text-slate-600 dark:text-slate-400">
                      {c.q25?.toLocaleString()}
                    </td>
                    <td className="py-2 text-right tabular-nums text-slate-600 dark:text-slate-400">
                      {c.q75?.toLocaleString()}
                    </td>
                    <td className="py-2 text-right tabular-nums text-slate-600 dark:text-slate-400">
                      {c.max?.toLocaleString()}
                    </td>
                    <td className="py-2 text-right tabular-nums text-slate-600 dark:text-slate-400">
                      {c.skewness}
                    </td>
                    <td className="py-2 text-right tabular-nums font-medium text-amber-700 dark:text-amber-400">
                      {c.outlierCount ?? 0}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Histograms */}
      {eda.histograms.length > 0 && (
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-3">
            Numerical Distributions
          </h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {eda.histograms.map((hist) => (
              <div
                key={hist.column}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4"
              >
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 mb-2 font-mono">
                  {hist.column}
                </p>
                <div className="h-44 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={hist.bins}>
                      <XAxis dataKey="label" tick={false} />
                      <YAxis tick={{ fontSize: 10, fill: '#64748b' }} width={32} />
                      <Tooltip />
                      <Bar dataKey="count" name="Frequency" fill="#2563EB" radius={[3, 3, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Categorical Distributions */}
      {eda.categoricalDistributions.length > 0 && (
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-3">
            Categorical Distributions
          </h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {eda.categoricalDistributions.map((cat) => (
              <div
                key={cat.column}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4"
              >
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 mb-3 font-mono">
                  {cat.column}
                </p>
                <div className="space-y-2">
                  {cat.categories.slice(0, 6).map((item) => (
                    <div key={item.name}>
                      <div className="flex justify-between text-xs mb-0.5">
                        <span className="truncate text-slate-700 dark:text-slate-300 max-w-[160px]">
                          {item.name}
                        </span>
                        <span className="tabular-nums text-slate-500 dark:text-slate-400">
                          {item.count} ({item.pct}%)
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full bg-violet-600 rounded-full"
                          style={{ width: `${Math.min(100, item.pct)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Pearson Correlation Heatmap */}
      {eda.correlationMatrix.columns.length >= 2 && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-1">
            Pearson Correlation Matrix
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            Linear correlation coefficients (-1.0 to +1.0) across numerical features
          </p>
          <div className="overflow-x-auto">
            <table className="text-xs border-collapse">
              <thead>
                <tr>
                  <th className="p-2 text-left font-medium text-slate-500 dark:text-slate-400" />
                  {eda.correlationMatrix.columns.map((c) => (
                    <th
                      key={c}
                      className="p-2 font-mono font-medium text-slate-700 dark:text-slate-300 text-center"
                    >
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {eda.correlationMatrix.columns.map((rowCol, i) => (
                  <tr key={rowCol}>
                    <td className="p-2 font-mono font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {rowCol}
                    </td>
                    {eda.correlationMatrix.matrix[i].map((val, j) => {
                      const absV = Math.abs(val);
                      const bg =
                        val >= 0
                          ? `rgba(37, 99, 235, ${0.12 + absV * 0.65})`
                          : `rgba(220, 38, 38, ${0.12 + absV * 0.65})`;
                      const textDark = absV > 0.55 ? 'text-white' : 'text-slate-900 dark:text-slate-100';
                      return (
                        <td
                          key={j}
                          style={{ backgroundColor: bg }}
                          className={`p-2.5 text-center tabular-nums font-mono border border-white dark:border-slate-900 ${textDark}`}
                        >
                          {val.toFixed(2)}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Outlier & Missingness Summary */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-3">
            Outlier Fence Audit (1.5 × IQR)
          </h2>
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <th className="py-2 font-medium">Column</th>
                <th className="py-2 text-right font-medium">Lower Fence</th>
                <th className="py-2 text-right font-medium">Upper Fence</th>
                <th className="py-2 text-right font-medium">Outliers</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {eda.outlierSummary.map((o) => (
                <tr key={o.column}>
                  <td className="py-2 font-mono text-slate-800 dark:text-slate-200">{o.column}</td>
                  <td className="py-2 text-right tabular-nums text-slate-600 dark:text-slate-400">
                    {o.lowerFence.toLocaleString()}
                  </td>
                  <td className="py-2 text-right tabular-nums text-slate-600 dark:text-slate-400">
                    {o.upperFence.toLocaleString()}
                  </td>
                  <td className="py-2 text-right tabular-nums font-medium text-slate-900 dark:text-slate-100">
                    {o.outlierCount}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-3">
            Missing Value Audit
          </h2>
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <th className="py-2 font-medium">Column</th>
                <th className="py-2 text-right font-medium">Missing Count</th>
                <th className="py-2 text-right font-medium">Missing %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {eda.missingAnalysis.map((m) => (
                <tr key={m.column}>
                  <td className="py-2 font-mono text-slate-800 dark:text-slate-200">{m.column}</td>
                  <td className="py-2 text-right tabular-nums text-slate-700 dark:text-slate-300">
                    {m.missingCount}
                  </td>
                  <td className="py-2 text-right tabular-nums text-slate-600 dark:text-slate-400">
                    {m.missingPct}%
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
