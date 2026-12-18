import React, { useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  Line,
  LineChart,
} from 'recharts';
import { Code2, Copy, Download, Play, Send, ShieldCheck } from 'lucide-react';
import { api } from '../lib/api';
import { downloadCsv } from '../lib/pdfExport';
import type { DatasetMetadata, NLQueryResult } from '../types/analytics';

interface AskYourDataViewProps {
  dataset: DatasetMetadata;
  initialQuestion?: string | null;
  onInitialConsumed?: () => void;
}

const CHART_COLORS = ['#2563EB', '#7C3AED', '#0EA5E9', '#10B981', '#F59E0B', '#EF4444'];

export const AskYourDataView: React.FC<AskYourDataViewProps> = ({
  dataset,
  initialQuestion,
  onInitialConsumed,
}) => {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<NLQueryResult[]>([]);
  const [activeResult, setActiveResult] = useState<NLQueryResult | null>(null);
  const [chartOverride, setChartOverride] = useState<string | null>(null);
  const [showSqlEditor, setShowSqlEditor] = useState(false);
  const [customSql, setCustomSql] = useState('');
  const [sqlExecError, setSqlExecError] = useState<string | null>(null);
  const [copiedSql, setCopiedSql] = useState(false);

  const suggestions = dataset.columns.some((c) => c.semanticRole === 'churn')
    ? [
        'Which plan tier has the highest churn rate?',
        'What is the average monthly spend by contract type?',
        'Compare average usage score between churned and retained customers.',
        'Show customer count and total monthly spend by region.',
      ]
    : [
        'What are the top five products by revenue?',
        'Which region has the highest profit?',
        'Show monthly sales trends.',
        'What is the average order value by customer segment?',
      ];

  useEffect(() => {
    let active = true;
    api.getQueryHistory(dataset.id).then((list) => {
      if (!active) return;
      setHistory(list);
      if (list.length > 0 && !initialQuestion) {
        setActiveResult(list[0]);
        setCustomSql(list[0].sql);
      } else if (list.length === 0) {
        setActiveResult(null);
      }
    });
    return () => {
      active = false;
    };
  }, [dataset.id, initialQuestion]);

  const submitQuestion = async (qText: string) => {
    const trimmed = qText.trim();
    if (!trimmed) return;
    setLoading(true);
    setError(null);
    setChartOverride(null);
    setSqlExecError(null);
    try {
      const res = await api.askData(dataset.id, trimmed);
      setActiveResult(res);
      setCustomSql(res.sql);
      setHistory((prev) => [res, ...prev.filter((item) => item.id !== res.id)]);
      setQuestion('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to analyze question');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialQuestion) {
      setQuestion(initialQuestion);
      void submitQuestion(initialQuestion);
      onInitialConsumed?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQuestion]);

  const handleRunCustomSql = async () => {
    if (!customSql.trim()) return;
    setSqlExecError(null);
    try {
      const exec = await api.runDirectSql(dataset.id, customSql);
      if (activeResult) {
        setActiveResult({
          ...activeResult,
          sql: customSql,
          validationStatus: 'valid',
          validationNotes: 'Executed custom read-only SQL query.',
          executionTimeMs: exec.executionTimeMs,
          rowCount: exec.rows.length,
          columns: exec.columns,
          rows: exec.rows,
          chartRecommendation: {
            ...activeResult.chartRecommendation,
            xKey: exec.columns[0] || '',
            yKeys: exec.columns.slice(1, 2),
          },
        });
      }
    } catch (err) {
      setSqlExecError(err instanceof Error ? err.message : 'SQL execution rejected');
    }
  };

  const effectiveChartType = chartOverride || activeResult?.chartRecommendation.type || 'table';
  const xKey = activeResult?.chartRecommendation.xKey || activeResult?.columns[0] || '';
  const yKeys = activeResult?.chartRecommendation.yKeys?.length
    ? activeResult.chartRecommendation.yKeys
    : activeResult?.columns.slice(1, 2) || [];

  const renderVisualization = () => {
    if (!activeResult || activeResult.rows.length === 0) {
      return (
        <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
          Query returned 0 rows.
        </div>
      );
    }

    if (effectiveChartType === 'table' || !xKey || yKeys.length === 0) {
      return (
        <div className="overflow-x-auto max-h-80">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                {activeResult.columns.map((col) => (
                  <th key={col} className="py-2 pr-4 font-medium whitespace-nowrap">
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {activeResult.rows.map((r, i) => (
                <tr key={i} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  {activeResult.columns.map((col) => (
                    <td
                      key={col}
                      className="py-2 pr-4 whitespace-nowrap tabular-nums text-slate-800 dark:text-slate-200"
                    >
                      {typeof r[col] === 'number'
                        ? Number(r[col]).toLocaleString(undefined, { maximumFractionDigits: 2 })
                        : String(r[col] ?? '—')}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }

    const chartData = activeResult.rows.slice(0, 30);

    return (
      <div className="h-72 w-full">
        <ResponsiveContainer width="100%" height="100%">
          {effectiveChartType === 'bar' ? (
            <BarChart data={chartData} margin={{ top: 8, right: 16, left: 4, bottom: 20 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" className="dark:opacity-20" />
              <XAxis dataKey={xKey} tick={{ fontSize: 11, fill: '#64748b' }} />
              <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
              <Tooltip />
              {yKeys.map((yk, idx) => (
                <Bar
                  key={yk}
                  dataKey={yk}
                  fill={CHART_COLORS[idx % CHART_COLORS.length]}
                  radius={[4, 4, 0, 0]}
                />
              ))}
            </BarChart>
          ) : effectiveChartType === 'line' ? (
            <LineChart data={chartData} margin={{ top: 8, right: 16, left: 4, bottom: 20 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" className="dark:opacity-20" />
              <XAxis dataKey={xKey} tick={{ fontSize: 11, fill: '#64748b' }} />
              <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
              <Tooltip />
              {yKeys.map((yk, idx) => (
                <Line
                  key={yk}
                  type="monotone"
                  dataKey={yk}
                  stroke={CHART_COLORS[idx % CHART_COLORS.length]}
                  strokeWidth={2}
                  dot={{ r: 3 }}
                />
              ))}
            </LineChart>
          ) : effectiveChartType === 'area' ? (
            <AreaChart data={chartData} margin={{ top: 8, right: 16, left: 4, bottom: 20 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" className="dark:opacity-20" />
              <XAxis dataKey={xKey} tick={{ fontSize: 11, fill: '#64748b' }} />
              <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
              <Tooltip />
              {yKeys.map((yk, idx) => (
                <Area
                  key={yk}
                  type="monotone"
                  dataKey={yk}
                  stroke={CHART_COLORS[idx % CHART_COLORS.length]}
                  fill={CHART_COLORS[idx % CHART_COLORS.length]}
                  fillOpacity={0.18}
                />
              ))}
            </AreaChart>
          ) : effectiveChartType === 'pie' ? (
            <PieChart>
              <Tooltip />
              <Pie
                data={chartData}
                dataKey={yKeys[0]}
                nameKey={xKey}
                cx="50%"
                cy="50%"
                outerRadius={105}
                label
              >
                {chartData.map((_, i) => (
                  <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                ))}
              </Pie>
            </PieChart>
          ) : (
            <ScatterChart margin={{ top: 8, right: 16, left: 4, bottom: 20 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" className="dark:opacity-20" />
              <XAxis dataKey={xKey} name={xKey} tick={{ fontSize: 11, fill: '#64748b' }} />
              <YAxis dataKey={yKeys[0]} name={yKeys[0]} tick={{ fontSize: 11, fill: '#64748b' }} />
              <Tooltip />
              <Scatter data={chartData} fill="#2563EB" />
            </ScatterChart>
          )}
        </ResponsiveContainer>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Natural Language Data Analyst
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Ask business questions in plain English. Gemini inspects the SQLite schema, generates read-only SQL, executes it against {dataset.name}, and explains the verified output.
        </p>
      </div>

      {/* Question Form */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submitQuestion(question);
        }}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4"
      >
        <div className="flex flex-col gap-3 sm:flex-row">
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder={`Ask about ${dataset.name} (e.g., "What are the top five products by revenue?")`}
            className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          <button
            type="submit"
            disabled={loading || !question.trim()}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Send className="h-4 w-4" />
            {loading ? 'Analyzing...' : 'Run Query'}
          </button>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          {suggestions.map((s) => (
            <button
              key={s}
              type="button"
              disabled={loading}
              onClick={() => void submitQuestion(s)}
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 px-3 py-1.5 text-xs text-slate-700 dark:text-slate-300 hover:border-blue-400 dark:hover:border-blue-600 transition-colors"
            >
              {s}
            </button>
          ))}
        </div>
      </form>

      {error && (
        <div className="rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 p-4 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Main Output + History Split */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-8 space-y-5">
          {loading ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                Inspecting schema, validating read-only SQL, and executing query...
              </p>
            </div>
          ) : activeResult ? (
            <>
              {/* Evidence-Based Explanation */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <p className="text-xs font-medium text-blue-600 dark:text-blue-400">
                    SQL-Verified Answer · {activeResult.rowCount} rows · {activeResult.executionTimeMs}ms
                  </p>
                  <span className="inline-flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-400">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Read-Only Validated
                  </span>
                </div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {activeResult.question}
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                  {activeResult.explanation}
                </p>
              </div>

              {/* Visualization & Data Table */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between mb-4">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {activeResult.chartRecommendation.title}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {activeResult.chartRecommendation.reason}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <div className="flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5">
                      {(['bar', 'line', 'area', 'pie', 'table'] as const).map((t) => (
                        <button
                          key={t}
                          onClick={() => setChartOverride(t)}
                          className={`rounded-md px-2 py-1 text-xs font-medium capitalize ${
                            effectiveChartType === t
                              ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-sm'
                              : 'text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          {t}
                        </button>
                      ))}
                    </div>
                    {activeResult.rows.length > 0 && (
                      <button
                        onClick={() =>
                          downloadCsv(`query_result_${Date.now()}.csv`, activeResult.rows)
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        <Download className="h-3.5 w-3.5" />
                        CSV
                      </button>
                    )}
                  </div>
                </div>
                {renderVisualization()}
              </div>

              {/* Generated SQL Inspector & Sandbox */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <Code2 className="h-4 w-4 text-violet-600 dark:text-violet-400" />
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Generated SQL Query
                    </h3>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => {
                        navigator.clipboard.writeText(customSql || activeResult.sql);
                        setCopiedSql(true);
                        setTimeout(() => setCopiedSql(false), 1500);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-xs text-slate-700 dark:text-slate-300"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      {copiedSql ? 'Copied' : 'Copy'}
                    </button>
                    <button
                      onClick={() => setShowSqlEditor((v) => !v)}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-xs font-medium text-blue-600 dark:text-blue-400"
                    >
                      {showSqlEditor ? 'Hide Editor' : 'Edit & Run SQL'}
                    </button>
                  </div>
                </div>

                {showSqlEditor ? (
                  <div className="space-y-3">
                    <textarea
                      value={customSql}
                      onChange={(e) => setCustomSql(e.target.value)}
                      rows={4}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-950 p-3 font-mono text-xs text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        Strict read-only validator blocks DROP/DELETE/UPDATE/INSERT and unauthorized tables.
                      </span>
                      <button
                        onClick={handleRunCustomSql}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 dark:hover:bg-blue-700"
                      >
                        <Play className="h-3.5 w-3.5" />
                        Execute Read-Only SQL
                      </button>
                    </div>
                    {sqlExecError && (
                      <p className="text-xs font-medium text-red-600 dark:text-red-400">
                        {sqlExecError}
                      </p>
                    )}
                  </div>
                ) : (
                  <pre className="overflow-x-auto rounded-lg bg-slate-950 p-3.5 font-mono text-xs text-slate-100 leading-relaxed">
                    {activeResult.sql}
                  </pre>
                )}
              </div>
            </>
          ) : (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Ask any business question about {dataset.name}
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                Choose a suggested question above or type your own in plain English. Every calculation is verified by real SQL execution.
              </p>
            </div>
          )}
        </div>

        {/* Query History */}
        <div className="lg:col-span-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
              Query History ({history.length})
            </h2>
            {history.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center">
                Your executed natural-language queries will appear here.
              </p>
            ) : (
              <div className="space-y-2.5 max-h-[540px] overflow-y-auto pr-1">
                {history.map((item) => {
                  const selected = activeResult?.id === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => {
                        setActiveResult(item);
                        setCustomSql(item.sql);
                        setChartOverride(null);
                        setSqlExecError(null);
                      }}
                      className={`w-full rounded-lg border p-3 text-left transition-colors ${
                        selected
                          ? 'border-blue-500 bg-blue-50/50 dark:bg-blue-950/30'
                          : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <p className="text-xs font-medium text-slate-900 dark:text-slate-100 line-clamp-2">
                        {item.question}
                      </p>
                      <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        {item.rowCount} rows · {item.executionTimeMs}ms ·{' '}
                        {new Date(item.createdAt).toLocaleTimeString()}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
