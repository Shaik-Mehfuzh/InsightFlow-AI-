import React, { useState } from 'react';
import { Download, FileText, Sparkles } from 'lucide-react';
import { api } from '../lib/api';
import { downloadCsv, downloadExecutivePdf } from '../lib/pdfExport';
import type { DatasetMetadata, ExecutiveReportData } from '../types/analytics';

export const ReportsView: React.FC<{ dataset: DatasetMetadata }> = ({ dataset }) => {
  const [report, setReport] = useState<ExecutiveReportData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleGenerate = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.generateReport(dataset.id);
      setReport(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Report generation failed');
    } finally {
      setLoading(false);
    }
  };

  const handleDownloadDatasetCsv = async () => {
    const preview = await api.getPreview(dataset.id, 200, 0);
    downloadCsv(`${dataset.name.replace(/\s+/g, '_')}_export.csv`, preview.rows);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            AI Executive Business Report Generator
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Compile a structured 10-section executive report grounded in KPIs, EDA, forecasts, and anomaly findings.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            onClick={handleDownloadDatasetCsv}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Download className="h-4 w-4" />
            Export CSV Data
          </button>
          <button
            onClick={handleGenerate}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4" />
            {loading ? 'Generating Report...' : 'Generate Executive Report'}
          </button>
          {report && (
            <button
              onClick={() => downloadExecutivePdf(report)}
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 dark:bg-violet-600 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 dark:hover:bg-violet-700"
            >
              <FileText className="h-4 w-4" />
              Download PDF
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 p-4 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {!report ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-12 text-center">
          <FileText className="mx-auto h-10 w-10 text-blue-600 dark:text-blue-400" />
          <h2 className="mt-3 text-base font-semibold text-slate-900 dark:text-slate-100">
            Ready to compile report for {dataset.name}
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-lg mx-auto">
            Includes Executive Summary, Dataset Overview, Business KPIs, EDA Findings, Trends, Forecast Results, Risks, Recommendations, and Analytical Limitations.
          </p>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 space-y-6 max-w-4xl">
          <div className="border-b border-slate-200 dark:border-slate-800 pb-4">
            <p className="text-xs font-semibold text-blue-600 dark:text-blue-400">
              InsightFlow AI Executive Brief · {new Date(report.generatedAt).toLocaleString()}
            </p>
            <h2 className="mt-1 text-xl font-semibold text-slate-900 dark:text-slate-100">
              {report.dataset.name} — Business Performance & Strategy Report
            </h2>
          </div>

          <section className="space-y-1.5">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              01. Executive Summary
            </h3>
            <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
              {report.executiveSummary}
            </p>
          </section>

          <section className="space-y-1.5">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              02. Dataset Overview & Data Quality
            </h3>
            <p className="text-sm text-slate-700 dark:text-slate-300 tabular-nums">
              {report.dataset.rowCount.toLocaleString()} rows × {report.dataset.columnCount} columns · Quality Score {report.dataset.qualityScore}/100 · {report.dataset.missingPct}% missing · {report.dataset.duplicateRowCount} duplicate rows
            </p>
          </section>

          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              03. Computed Business KPIs
            </h3>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
                <span className="text-slate-500 dark:text-slate-400">Total Revenue</span>
                <p className="mt-1 text-base font-semibold tabular-nums">
                  {report.kpis.totalRevenue !== null
                    ? `$${report.kpis.totalRevenue.toLocaleString()}`
                    : 'N/A'}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
                <span className="text-slate-500 dark:text-slate-400">Total Profit</span>
                <p className="mt-1 text-base font-semibold tabular-nums">
                  {report.kpis.totalProfit !== null
                    ? `$${report.kpis.totalProfit.toLocaleString()}`
                    : 'N/A'}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
                <span className="text-slate-500 dark:text-slate-400">Orders</span>
                <p className="mt-1 text-base font-semibold tabular-nums">
                  {report.kpis.totalOrders.toLocaleString()}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
                <span className="text-slate-500 dark:text-slate-400">Profit Margin</span>
                <p className="mt-1 text-base font-semibold tabular-nums">
                  {report.kpis.profitMarginPct !== null
                    ? `${report.kpis.profitMarginPct}%`
                    : 'N/A'}
                </p>
              </div>
            </div>
          </section>

          <section className="space-y-1.5">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              04. Exploratory Data Analysis Highlights
            </h3>
            <ul className="list-disc pl-5 space-y-1 text-sm text-slate-700 dark:text-slate-300">
              {report.edaHighlights.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          </section>

          <section className="space-y-1.5">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              05. Key Trends
            </h3>
            <ul className="list-disc pl-5 space-y-1 text-sm text-slate-700 dark:text-slate-300">
              {report.topTrends.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          </section>

          <section className="space-y-1.5">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              06. Forecast Results
            </h3>
            <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
              {report.forecastSummary}
            </p>
          </section>

          <section className="space-y-1.5">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              07. Business Risks
            </h3>
            <ul className="list-disc pl-5 space-y-1 text-sm text-slate-700 dark:text-slate-300">
              {report.risks.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          </section>

          <section className="space-y-1.5">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              08. Strategic Recommendations
            </h3>
            <ul className="list-disc pl-5 space-y-1 text-sm text-slate-700 dark:text-slate-300">
              {report.recommendations.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          </section>

          <section className="space-y-1.5">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              09. Limitations & Methodological Notes
            </h3>
            <ul className="list-disc pl-5 space-y-1 text-sm text-slate-600 dark:text-slate-400">
              {report.limitations.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </div>
  );
};
