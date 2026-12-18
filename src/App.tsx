import React, { useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  BrainCircuit,
  Database,
  FileText,
  LayoutDashboard,
  Lightbulb,
  Menu,
  MessageSquareText,
  Moon,
  Settings,
  Sun,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import { AnomalyDetectionView, CustomerAnalyticsView, SalesForecastingView } from './components/MlModulesView';
import { AskYourDataView } from './components/AskYourDataView';
import { AutomatedEdaView } from './components/AutomatedEdaView';
import { DatasetWorkspaceView } from './components/DatasetWorkspaceView';
import { InsightsDecisionsView } from './components/InsightsDecisionsView';
import { OverviewView } from './components/OverviewView';
import { ReportsView } from './components/ReportsView';
import { SettingsView } from './components/SettingsView';
import { api } from './lib/api';
import type { DatasetMetadata } from './types/analytics';

type NavKey =
  | 'overview'
  | 'datasets'
  | 'eda'
  | 'ask'
  | 'insights'
  | 'forecast'
  | 'customers'
  | 'anomalies'
  | 'reports'
  | 'settings';

const NAV_ITEMS: Array<{ key: NavKey; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { key: 'overview', label: 'Overview', icon: LayoutDashboard },
  { key: 'datasets', label: 'Dataset Workspace', icon: Database },
  { key: 'eda', label: 'Automated EDA', icon: BarChart3 },
  { key: 'ask', label: 'Ask Your Data', icon: MessageSquareText },
  { key: 'insights', label: 'Business Insights', icon: Lightbulb },
  { key: 'forecast', label: 'Sales Forecasting', icon: TrendingUp },
  { key: 'customers', label: 'Customer Analytics', icon: Users },
  { key: 'anomalies', label: 'Anomaly Detection', icon: Activity },
  { key: 'reports', label: 'Reports', icon: FileText },
  { key: 'settings', label: 'Settings', icon: Settings },
];

export default function App() {
  const [activeNav, setActiveNav] = useState<NavKey>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [darkMode, setDarkMode] = useState(() => {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem('insightflow_theme') === 'dark';
  });

  const [datasets, setDatasets] = useState<DatasetMetadata[]>([]);
  const [activeDatasetId, setActiveDatasetId] = useState<string>('');
  const [loadingDatasets, setLoadingDatasets] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pendingQuestion, setPendingQuestion] = useState<string | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    localStorage.setItem('insightflow_theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  const refreshDatasets = async (selectId?: string) => {
    try {
      const list = await api.listDatasets();
      setDatasets(list);
      if (selectId && list.some((d) => d.id === selectId)) {
        setActiveDatasetId(selectId);
      } else if (!activeDatasetId || !list.some((d) => d.id === activeDatasetId)) {
        setActiveDatasetId(list[0]?.id || '');
      }
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to connect to analytics server');
    } finally {
      setLoadingDatasets(false);
    }
  };

  useEffect(() => {
    void refreshDatasets();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const activeDataset = datasets.find((d) => d.id === activeDatasetId) || datasets[0] || null;
  const activeNavMeta = NAV_ITEMS.find((n) => n.key === activeNav) || NAV_ITEMS[0];

  const handleLoadSample = async (key: 'retail' | 'churn') => {
    const ds = await api.loadSampleDataset(key);
    await refreshDatasets(ds.id);
  };

  const handleQuickAsk = (question: string) => {
    setPendingQuestion(question);
    setActiveNav('ask');
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          onClick={() => setMobileMenuOpen(false)}
          className="fixed inset-0 z-40 bg-slate-950/50 lg:hidden"
        />
      )}

      {/* Left Navigation Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between px-5 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white">
              <BrainCircuit className="h-4 w-4" />
            </div>
            <span className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
              InsightFlow AI
            </span>
          </div>
          <button
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden text-slate-500 hover:text-slate-900 dark:hover:text-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeNav === item.key;
            return (
              <button
                key={item.key}
                onClick={() => {
                  setActiveNav(item.key);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-400'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {activeDataset && (
          <div className="border-t border-slate-200 dark:border-slate-800 p-4 text-xs">
            <p className="text-slate-500 dark:text-slate-400 font-medium">Active Dataset</p>
            <p className="mt-1 font-semibold text-slate-900 dark:text-slate-100 truncate">
              {activeDataset.name}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              {activeDataset.rowCount.toLocaleString()} rows · {activeDataset.columnCount} cols
            </p>
          </div>
        )}
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 h-16 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden rounded-lg p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-xs sm:text-sm min-w-0">
              <span className="text-slate-400 dark:text-slate-500 hidden sm:inline whitespace-nowrap">
                InsightFlow AI
              </span>
              <span className="text-slate-300 dark:text-slate-700 hidden sm:inline">/</span>
              <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                {activeNavMeta.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {datasets.length > 0 && (
              <select
                value={activeDatasetId}
                onChange={(e) => setActiveDatasetId(e.target.value)}
                aria-label="Select active dataset"
                className="max-w-[200px] truncate rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200"
              >
                {datasets.map((ds) => (
                  <option key={ds.id} value={ds.id}>
                    {ds.name}
                  </option>
                ))}
              </select>
            )}

            <button
              onClick={() => setDarkMode((v) => !v)}
              aria-label="Toggle theme"
              className="rounded-lg border border-slate-200 dark:border-slate-700 p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              {darkMode ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
            </button>

            <button
              onClick={() => setActiveNav('datasets')}
              className="hidden sm:inline-flex items-center rounded-lg bg-slate-900 dark:bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 dark:hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
            >
              Upload Dataset
            </button>
          </div>
        </header>

        {/* Viewport Body */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {loadingDatasets ? (
            <div className="space-y-4">
              <div className="h-10 w-64 animate-pulse rounded-lg bg-slate-200 dark:bg-slate-800" />
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div
                    key={i}
                    className="h-28 animate-pulse rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
                  />
                ))}
              </div>
            </div>
          ) : loadError ? (
            <div className="rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 p-6 text-sm text-red-700 dark:text-red-300">
              {loadError}
            </div>
          ) : !activeDataset ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center">
              <p className="text-sm text-slate-600 dark:text-slate-400">
                No datasets loaded. Load a sample dataset or upload a CSV/Excel file to begin.
              </p>
              <button
                onClick={() => void handleLoadSample('retail')}
                className="mt-4 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white"
              >
                Load Global Retail Sales 2025
              </button>
            </div>
          ) : activeNav === 'overview' ? (
            <OverviewView
              dataset={activeDataset}
              onNavigate={(tab) => setActiveNav(tab as NavKey)}
              onQuickAsk={handleQuickAsk}
              onUploadClick={() => setActiveNav('datasets')}
            />
          ) : activeNav === 'datasets' ? (
            <DatasetWorkspaceView
              datasets={datasets}
              activeDataset={activeDataset}
              onSelectDataset={setActiveDatasetId}
              onDatasetsChanged={refreshDatasets}
            />
          ) : activeNav === 'eda' ? (
            <AutomatedEdaView dataset={activeDataset} />
          ) : activeNav === 'ask' ? (
            <AskYourDataView
              dataset={activeDataset}
              initialQuestion={pendingQuestion}
              onInitialConsumed={() => setPendingQuestion(null)}
            />
          ) : activeNav === 'insights' ? (
            <InsightsDecisionsView dataset={activeDataset} />
          ) : activeNav === 'forecast' ? (
            <SalesForecastingView dataset={activeDataset} />
          ) : activeNav === 'customers' ? (
            <CustomerAnalyticsView
              dataset={activeDataset}
              onLoadChurnSample={() => handleLoadSample('churn')}
            />
          ) : activeNav === 'anomalies' ? (
            <AnomalyDetectionView dataset={activeDataset} />
          ) : activeNav === 'reports' ? (
            <ReportsView dataset={activeDataset} />
          ) : (
            <SettingsView
              darkMode={darkMode}
              onToggleDarkMode={() => setDarkMode((v) => !v)}
              activeDataset={activeDataset}
              onLoadSample={handleLoadSample}
            />
          )}
        </main>
      </div>
    </div>
  );
}
