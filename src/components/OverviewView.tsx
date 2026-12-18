import React, { useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, RotateCcw, Sparkles, Upload } from 'lucide-react';
import { api } from '../lib/api';
import type {
  BIFilters,
  BusinessInsight,
  DashboardKPIs,
  DatasetMetadata,
  NLQueryResult,
} from '../types/analytics';

interface OverviewViewProps {
  dataset: DatasetMetadata;
  onNavigate: (tab: string) => void;
  onQuickAsk: (question: string) => void;
  onUploadClick: () => void;
}

function fmtCurrency(n: number | null): string {
  if (n === null) return '—';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: n >= 1000 ? 0 : 2,
  }).format(n);
}

function fmtCompact(n: number): string {
  if (Math.abs(n) >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (Math.abs(n) >= 1_000) return `$${(n / 1_000).toFixed(0)}k`;
  return `$${n}`;
}

export const OverviewView: React.FC<OverviewViewProps> = ({
  dataset,
  onNavigate,
  onQuickAsk,
  onUploadClick,
}) => {
  const [filters, setFilters] = useState<BIFilters>({});
  const [kpis, setKpis] = useState<DashboardKPIs | null>(null);
  const [insights, setInsights] = useState<BusinessInsight[]>([]);
  const [queries, setQueries] = useState<NLQueryResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setFilters({});
  }, [dataset.id]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    Promise.all([
      api.getKPIs(dataset.id, filters),
      api.getInsights(dataset.id),
      api.getQueryHistory(dataset.id),
    ])
      .then(([kpiRes, insRes, qRes]) => {
        if (!active) return;
        setKpis(kpiRes);
        setInsights(insRes.insights);
        setQueries(qRes);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load dashboard metrics');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [dataset.id, filters]);

  const suggestedQuestions = dataset.columns.some((c) => c.semanticRole === 'churn')
    ? [
        'Which plan tier has the highest churn rate?',
        'What is the average monthly spend by contract type?',
        'How do support tickets relate to customer churn?',
        'Which region generates the highest monthly recurring spend?',
      ]
    : [
        'What are the top five products by revenue?',
        'Which region has the highest profit margin?',
        'Show monthly sales and profit trends.',
        'What is the average order value by customer segment?',
      ];

  const hasActiveFilters = Boolean(
    filters.startDate ||
      filters.endDate ||
      (filters.region && filters.region !== 'ALL') ||
      (filters.product && filters.product !== 'ALL') ||
      (filters.category && filters.category !== 'ALL') ||
      (filters.segment && filters.segment !== 'ALL')
  );

  return (
    <div className="space-y-6">
      {/* Header & Quick Actions */}
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Executive Business Intelligence
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {dataset.name} · {dataset.rowCount.toLocaleString()} records · {dataset.columnCount} columns · Quality {dataset.qualityScore}/100
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <button
            onClick={onUploadClick}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Upload className="h-4 w-4" />
            Upload Dataset
          </button>
          <button
            onClick={() => onNavigate('ask')}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
          >
            <Sparkles className="h-4 w-4" />
            Ask Your Data
          </button>
        </div>
      </div>

      {/* Dynamic Multi-Dimensional Filter Strip */}
      {kpis && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="flex flex-wrap items-end gap-3">
            {kpis.filterOptions.minDate && (
              <>
                <div className="min-w-[140px]">
                  <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                    From Date
                  </label>
                  <input
                    type="date"
                    value={filters.startDate || ''}
                    min={kpis.filterOptions.minDate || undefined}
                    max={kpis.filterOptions.maxDate || undefined}
                    onChange={(e) =>
                      setFilters((prev) => ({ ...prev, startDate: e.target.value || undefined }))
                    }
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 tabular-nums"
                  />
                </div>
                <div className="min-w-[140px]">
                  <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                    To Date
                  </label>
                  <input
                    type="date"
                    value={filters.endDate || ''}
                    min={kpis.filterOptions.minDate || undefined}
                    max={kpis.filterOptions.maxDate || undefined}
                    onChange={(e) =>
                      setFilters((prev) => ({ ...prev, endDate: e.target.value || undefined }))
                    }
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 tabular-nums"
                  />
                </div>
              </>
            )}

            {kpis.filterOptions.regions.length > 0 && (
              <div className="min-w-[150px]">
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Region
                </label>
                <select
                  value={filters.region || 'ALL'}
                  onChange={(e) =>
                    setFilters((prev) => ({ ...prev, region: e.target.value }))
                  }
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="ALL">All Regions</option>
                  {kpis.filterOptions.regions.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {kpis.filterOptions.categories.length > 0 && (
              <div className="min-w-[150px]">
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Category
                </label>
                <select
                  value={filters.category || 'ALL'}
                  onChange={(e) =>
                    setFilters((prev) => ({ ...prev, category: e.target.value }))
                  }
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="ALL">All Categories</option>
                  {kpis.filterOptions.categories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {kpis.filterOptions.products.length > 0 && (
              <div className="min-w-[170px]">
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Product / Plan
                </label>
                <select
                  value={filters.product || 'ALL'}
                  onChange={(e) =>
                    setFilters((prev) => ({ ...prev, product: e.target.value }))
                  }
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="ALL">All Products</option>
                  {kpis.filterOptions.products.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {kpis.filterOptions.segments.length > 0 && (
              <div className="min-w-[150px]">
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Segment
                </label>
                <select
                  value={filters.segment || 'ALL'}
                  onChange={(e) =>
                    setFilters((prev) => ({ ...prev, segment: e.target.value }))
                  }
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="ALL">All Segments</option>
                  {kpis.filterOptions.segments.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {hasActiveFilters && (
              <button
                onClick={() => setFilters({})}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset Filters
              </button>
            )}
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 p-4 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* KPI Strip */}
      {loading && !kpis ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {Array.from({ length: 5 }).map((_, i) => (
            <div
              key={i}
              className="h-28 animate-pulse rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4"
            />
          ))}
        </div>
      ) : kpis ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Revenue</p>
            <p className="mt-2 text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
              {fmtCurrency(kpis.totalRevenue)}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {kpis.revenueGrowthPct !== null
                ? `${kpis.revenueGrowthPct >= 0 ? '+' : ''}${kpis.revenueGrowthPct}% latest period`
                : `Column: ${kpis.roleMapping.revenue || 'None'}`}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Profit</p>
            <p className="mt-2 text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
              {fmtCurrency(kpis.totalProfit)}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {kpis.profitMarginPct !== null
                ? `${kpis.profitMarginPct}% net margin`
                : 'No profit column mapped'}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Orders</p>
            <p className="mt-2 text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
              {kpis.totalOrders.toLocaleString()}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              Avg order: {fmtCurrency(kpis.averageOrderValue)}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Unique Customers</p>
            <p className="mt-2 text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
              {kpis.customerCount !== null ? kpis.customerCount.toLocaleString() : '—'}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {kpis.repeatCustomerRatePct !== null
                ? `${kpis.repeatCustomerRatePct}% repeat retention`
                : 'No customer ID column'}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Dataset Health</p>
            <p className="mt-2 text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
              {dataset.qualityScore}/100
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {dataset.missingPct}% missing · {dataset.duplicateRowCount} dupes
            </p>
          </div>
        </div>
      ) : null}

      {/* Main Performance Charts */}
      {kpis && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Monthly Trend */}
          <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Monthly Performance Trajectory
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Computed revenue and profit across calendar periods
                </p>
              </div>
              <button
                onClick={() => onNavigate('forecast')}
                className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
              >
                Open Forecast
              </button>
            </div>
            {kpis.monthlyPerformance.length > 0 ? (
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={kpis.monthlyPerformance} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#2563EB" stopOpacity={0.22} />
                        <stop offset="95%" stopColor="#2563EB" stopOpacity={0.0} />
                      </linearGradient>
                      <linearGradient id="profGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#7C3AED" stopOpacity={0.2} />
                        <stop offset="95%" stopColor="#7C3AED" stopOpacity={0.0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" className="dark:opacity-20" />
                    <XAxis dataKey="period" tick={{ fontSize: 11, fill: '#64748b' }} />
                    <YAxis tickFormatter={fmtCompact} tick={{ fontSize: 11, fill: '#64748b' }} width={56} />
                    <Tooltip
                      formatter={(val) => fmtCurrency(Number(val ?? 0))}
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        border: 'none',
                        borderRadius: '8px',
                        color: '#f8fafc',
                        fontSize: '12px',
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="revenue"
                      name="Revenue"
                      stroke="#2563EB"
                      strokeWidth={2}
                      fill="url(#revGrad)"
                    />
                    {kpis.totalProfit !== null && (
                      <Area
                        type="monotone"
                        dataKey="profit"
                        name="Profit"
                        stroke="#7C3AED"
                        strokeWidth={2}
                        fill="url(#profGrad)"
                      />
                    )}
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="flex h-72 items-center justify-center text-sm text-slate-500 dark:text-slate-400">
                No date column detected for time-series aggregation.
              </div>
            )}
          </div>

          {/* Regional Performance */}
          <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Regional Performance
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Revenue vs. profit distribution by geography
                </p>
              </div>
            </div>
            {kpis.regionalPerformance.length > 0 ? (
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={kpis.regionalPerformance} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" className="dark:opacity-20" />
                    <XAxis dataKey="region" tick={{ fontSize: 11, fill: '#64748b' }} />
                    <YAxis tickFormatter={fmtCompact} tick={{ fontSize: 11, fill: '#64748b' }} width={56} />
                    <Tooltip
                      formatter={(val) => fmtCurrency(Number(val ?? 0))}
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        border: 'none',
                        borderRadius: '8px',
                        color: '#f8fafc',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="revenue" name="Revenue" fill="#2563EB" radius={[4, 4, 0, 0]} />
                    {kpis.totalProfit !== null && (
                      <Bar dataKey="profit" name="Profit" fill="#7C3AED" radius={[4, 4, 0, 0]} />
                    )}
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="flex h-72 items-center justify-center text-sm text-slate-500 dark:text-slate-400">
                No regional dimension detected in this dataset.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Bottom Grid: Top Products, Quick Questions, Insights & History */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Top Products Table */}
        <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Top Performing Products
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            Ranked by total revenue contribution
          </p>
          {kpis && kpis.topProducts.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <th className="py-2 font-medium">Product / Tier</th>
                    <th className="py-2 text-right font-medium">Revenue</th>
                    <th className="py-2 text-right font-medium">Orders</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {kpis.topProducts.slice(0, 6).map((p) => (
                    <tr key={p.name} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                      <td className="py-2.5 font-medium text-slate-800 dark:text-slate-200 truncate max-w-[180px]">
                        {p.name}
                      </td>
                      <td className="py-2.5 text-right text-slate-700 dark:text-slate-300 tabular-nums">
                        {fmtCurrency(p.revenue)}
                      </td>
                      <td className="py-2.5 text-right text-slate-600 dark:text-slate-400 tabular-nums">
                        {p.orders.toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-sm text-slate-500 dark:text-slate-400 py-8 text-center">
              No product column detected.
            </p>
          )}
        </div>

        {/* Quick Question Suggestions */}
        <div className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Ask Your Data
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                One-click natural-language SQL queries
              </p>
            </div>
          </div>
          <div className="space-y-2 mt-3">
            {suggestedQuestions.map((q) => (
              <button
                key={q}
                onClick={() => onQuickAsk(q)}
                className="w-full flex items-center justify-between gap-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 px-3.5 py-2.5 text-left text-xs font-medium text-slate-800 dark:text-slate-200 hover:border-blue-300 dark:hover:border-blue-700 hover:bg-blue-50/50 dark:hover:bg-blue-950/30 transition-colors"
              >
                <span className="line-clamp-1">{q}</span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
              </button>
            ))}
          </div>
        </div>

        {/* Recent Activity & AI Insights Snapshot */}
        <div className="lg:col-span-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Recent Analyses
            </h2>
            <button
              onClick={() => onNavigate('insights')}
              className="text-xs font-medium text-violet-600 dark:text-violet-400 hover:underline whitespace-nowrap shrink-0"
            >
              View Insights
            </button>
          </div>
          {queries.length > 0 ? (
            <div className="space-y-3">
              {queries.slice(0, 4).map((q) => (
                <div
                  key={q.id}
                  className="border-b border-slate-100 dark:border-slate-800 pb-2.5 last:border-0 last:pb-0"
                >
                  <p className="text-xs font-medium text-slate-800 dark:text-slate-200 line-clamp-1">
                    {q.question}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    {q.rowCount} rows · {q.executionTimeMs}ms · {new Date(q.createdAt).toLocaleDateString()}
                  </p>
                </div>
              ))}
            </div>
          ) : insights.length > 0 ? (
            <div className="space-y-3">
              {insights.slice(0, 3).map((ins) => (
                <div
                  key={ins.id}
                  className="border-b border-slate-100 dark:border-slate-800 pb-2.5 last:border-0 last:pb-0"
                >
                  <p className="text-[11px] font-medium text-violet-600 dark:text-violet-400">
                    {ins.category} · {ins.domain}
                  </p>
                  <p className="mt-0.5 text-xs font-medium text-slate-800 dark:text-slate-200 line-clamp-2">
                    {ins.title}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <div className="py-6 text-center">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No queries or AI insights generated yet for this dataset.
              </p>
              <button
                onClick={() => onNavigate('insights')}
                className="mt-3 rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-violet-700 transition-colors"
              >
                Generate AI Insights
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
