import React from 'react';
import { Moon, ShieldCheck, Sun } from 'lucide-react';
import type { DatasetMetadata } from '../types/analytics';

interface SettingsViewProps {
  darkMode: boolean;
  onToggleDarkMode: () => void;
  activeDataset: DatasetMetadata;
  onLoadSample: (key: 'retail' | 'churn') => Promise<void>;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  darkMode,
  onToggleDarkMode,
  activeDataset,
  onLoadSample,
}) => {
  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Workspace Settings & Architecture
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Configure appearance, review SQL guardrails, load sample datasets, and inspect system architecture.
        </p>
      </div>

      {/* Appearance */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Interface Theme
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Switch between crisp light mode and high-contrast slate dark mode.
          </p>
        </div>
        <button
          onClick={onToggleDarkMode}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
        >
          {darkMode ? <Sun className="h-4 w-4 text-amber-500" /> : <Moon className="h-4 w-4 text-blue-600" />}
          {darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
        </button>
      </div>

      {/* Security Guardrails */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            SQL Execution Guardrails
          </h2>
        </div>
        <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300 list-disc pl-5">
          <li>Only single-statement <code className="font-mono">SELECT</code> and <code className="font-mono">WITH</code> CTE queries are permitted.</li>
          <li>Destructive DDL/DML operations (<code className="font-mono">DROP</code>, <code className="font-mono">DELETE</code>, <code className="font-mono">UPDATE</code>, <code className="font-mono">INSERT</code>, <code className="font-mono">ALTER</code>, <code className="font-mono">PRAGMA</code>) are strictly blocked before execution.</li>
          <li>Queries are scoped exclusively to the active dataset table (<code className="font-mono">{activeDataset.tableName}</code>) with an enforced row cap and 3,000ms execution ceiling.</li>
          <li>Deterministic KPI, statistical, and ML calculations execute locally on the server rather than relying on LLM mental math.</li>
        </ul>
      </div>

      {/* Sample Datasets */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Built-In Portfolio Datasets
        </h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 flex flex-col justify-between">
            <div>
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Global Retail Sales 2025
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                1,200 multi-region orders with revenue, profit, discounts, seasonal peaks, and anomalies. Ideal for BI, Forecasting, and Segmentation.
              </p>
            </div>
            <button
              onClick={() => void onLoadSample('retail')}
              className="mt-3 self-start rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
            >
              Load Retail Dataset
            </button>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 flex flex-col justify-between">
            <div>
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                SaaS Customer Churn 2025
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                800 B2B SaaS subscriptions with tenure, usage score, support tickets, payment delays, and binary churn labels for Logistic Regression.
              </p>
            </div>
            <button
              onClick={() => void onLoadSample('churn')}
              className="mt-3 self-start rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-violet-700"
            >
              Load SaaS Churn Dataset
            </button>
          </div>
        </div>
      </div>

      {/* Modular Stack & Python FastAPI Companion */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Dual-Runtime Architecture (Live Express + Python FastAPI Portfolio Backend)
        </h2>
        <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
          This live workspace runs on React + TypeScript + Express + SQLite (<code className="font-mono">sql.js</code>) + Gemini Interactions API. A full Python FastAPI + DuckDB + Pandas + Scikit-learn companion backend, Dockerfile, and pytest/vitest suites are included in <code className="font-mono">/backend</code> and documented in <code className="font-mono">README.md</code> for local Docker or cloud deployment.
        </p>
      </div>
    </div>
  );
};
