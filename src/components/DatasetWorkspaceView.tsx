import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Database as DbIcon,
  FileSpreadsheet,
  Trash2,
  Upload,
} from 'lucide-react';
import { api } from '../lib/api';
import type { DatasetMetadata } from '../types/analytics';

interface DatasetWorkspaceViewProps {
  datasets: DatasetMetadata[];
  activeDataset: DatasetMetadata;
  onSelectDataset: (id: string) => void;
  onDatasetsChanged: (selectId?: string) => Promise<void>;
}

export const DatasetWorkspaceView: React.FC<DatasetWorkspaceViewProps> = ({
  datasets,
  activeDataset,
  onSelectDataset,
  onDatasetsChanged,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [previewRows, setPreviewRows] = useState<Record<string, unknown>[]>([]);
  const [offset, setOffset] = useState(0);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const limit = 25;

  useEffect(() => {
    setOffset(0);
  }, [activeDataset.id]);

  useEffect(() => {
    let active = true;
    setLoadingPreview(true);
    api
      .getPreview(activeDataset.id, limit, offset)
      .then((res) => {
        if (active) setPreviewRows(res.rows);
      })
      .catch(() => {
        if (active) setPreviewRows([]);
      })
      .finally(() => {
        if (active) setLoadingPreview(false);
      });
    return () => {
      active = false;
    };
  }, [activeDataset.id, offset]);

  const handleFile = async (file: File) => {
    setUploading(true);
    setUploadError(null);
    try {
      const ds = await api.uploadDataset(file);
      await onDatasetsChanged(ds.id);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const handleLoadSample = async (sampleKey: 'retail' | 'churn') => {
    setUploading(true);
    setUploadError(null);
    try {
      const ds = await api.loadSampleDataset(sampleKey);
      await onDatasetsChanged(ds.id);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Failed to load sample');
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (datasets.length <= 1) return;
    await api.deleteDataset(id);
    const remaining = datasets.find((d) => d.id !== id);
    await onDatasetsChanged(remaining?.id);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Dataset Workspace & Profiling
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Upload CSV or Excel datasets, inspect automated schema detection, and audit data quality.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => handleLoadSample('retail')}
            disabled={uploading}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            Load Retail Sample
          </button>
          <button
            onClick={() => handleLoadSample('churn')}
            disabled={uploading}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            Load SaaS Churn Sample
          </button>
        </div>
      </div>

      {/* Upload Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          const f = e.dataTransfer.files?.[0];
          if (f) void handleFile(f);
        }}
        className={`rounded-xl border-2 border-dashed p-6 text-center transition-colors ${
          dragActive
            ? 'border-blue-500 bg-blue-50/60 dark:bg-blue-950/30'
            : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".csv,.xlsx,.xls"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void handleFile(f);
            e.target.value = '';
          }}
        />
        <Upload className="mx-auto h-8 w-8 text-blue-600 dark:text-blue-400" />
        <h2 className="mt-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
          {uploading ? 'Ingesting & profiling dataset into SQLite...' : 'Drop a CSV or Excel (.xlsx, .xls) file here'}
        </h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Automatic column typing, missingness & duplicate audit, and SQL table provisioning up to 25 MB.
        </p>
        <button
          onClick={() => fileInputRef.current?.click()}
          disabled={uploading}
          className="mt-4 inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap"
        >
          <FileSpreadsheet className="h-4 w-4" />
          Browse Local File
        </button>
        {uploadError && (
          <p className="mt-3 text-xs font-medium text-red-600 dark:text-red-400">{uploadError}</p>
        )}
      </div>

      {/* Dataset History / Switcher */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-3">
          Dataset Registry ({datasets.length})
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <th className="py-2 font-medium">Dataset Name</th>
                <th className="py-2 font-medium">Source</th>
                <th className="py-2 text-right font-medium">Rows</th>
                <th className="py-2 text-right font-medium">Columns</th>
                <th className="py-2 text-right font-medium">Quality Score</th>
                <th className="py-2 text-right font-medium">Missing</th>
                <th className="py-2 text-right font-medium">Duplicates</th>
                <th className="py-2 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {datasets.map((ds) => {
                const isActive = ds.id === activeDataset.id;
                return (
                  <tr
                    key={ds.id}
                    className={
                      isActive
                        ? 'bg-blue-50/50 dark:bg-blue-950/20'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }
                  >
                    <td className="py-2.5 font-medium text-slate-900 dark:text-slate-100">
                      <button
                        onClick={() => onSelectDataset(ds.id)}
                        className="inline-flex items-center gap-2 text-left hover:text-blue-600 dark:hover:text-blue-400"
                      >
                        <DbIcon className="h-3.5 w-3.5 text-slate-400" />
                        <span>{ds.name}</span>
                        {isActive && (
                          <CheckCircle2 className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                        )}
                      </button>
                    </td>
                    <td className="py-2.5 text-slate-600 dark:text-slate-400">
                      {ds.fileName} · {ds.fileType.toUpperCase()}
                    </td>
                    <td className="py-2.5 text-right tabular-nums text-slate-700 dark:text-slate-300">
                      {ds.rowCount.toLocaleString()}
                    </td>
                    <td className="py-2.5 text-right tabular-nums text-slate-700 dark:text-slate-300">
                      {ds.columnCount}
                    </td>
                    <td className="py-2.5 text-right tabular-nums font-medium text-slate-900 dark:text-slate-100">
                      {ds.qualityScore}/100
                    </td>
                    <td className="py-2.5 text-right tabular-nums text-slate-600 dark:text-slate-400">
                      {ds.missingPct}%
                    </td>
                    <td className="py-2.5 text-right tabular-nums text-slate-600 dark:text-slate-400">
                      {ds.duplicateRowCount}
                    </td>
                    <td className="py-2.5 text-right">
                      <div className="inline-flex items-center gap-2">
                        {!isActive && (
                          <button
                            onClick={() => onSelectDataset(ds.id)}
                            className="text-blue-600 dark:text-blue-400 hover:underline font-medium"
                          >
                            Activate
                          </button>
                        )}
                        {datasets.length > 1 && (
                          <button
                            onClick={() => handleDelete(ds.id)}
                            title="Delete dataset"
                            className="text-slate-400 hover:text-red-600 dark:hover:text-red-400 p-1"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Data Quality & Schema Report */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between mb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Data Quality & Column Profile — {activeDataset.name}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              SQLite table {activeDataset.tableName} · {activeDataset.totalMissingCells} missing cells · {activeDataset.duplicateRowCount} duplicate rows
            </p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <th className="py-2 font-medium">Column (SQL)</th>
                <th className="py-2 font-medium">Detected Kind</th>
                <th className="py-2 font-medium">Semantic Role</th>
                <th className="py-2 text-right font-medium">Unique</th>
                <th className="py-2 text-right font-medium">Missing</th>
                <th className="py-2 text-right font-medium">Range / Mean</th>
                <th className="py-2 font-medium pl-4">Sample Values</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {activeDataset.columns.map((col) => (
                <tr key={col.name} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="py-2 font-mono text-slate-900 dark:text-slate-100">
                    {col.name}
                    <span className="ml-1.5 font-sans text-[11px] text-slate-400">
                      ({col.sqlType})
                    </span>
                  </td>
                  <td className="py-2 text-slate-700 dark:text-slate-300 capitalize">{col.kind}</td>
                  <td className="py-2 text-slate-600 dark:text-slate-400">
                    {col.semanticRole === 'none' ? '—' : col.semanticRole}
                  </td>
                  <td className="py-2 text-right tabular-nums text-slate-700 dark:text-slate-300">
                    {col.uniqueCount.toLocaleString()}
                  </td>
                  <td className="py-2 text-right tabular-nums text-slate-700 dark:text-slate-300">
                    {col.missingCount} ({col.missingPct}%)
                  </td>
                  <td className="py-2 text-right tabular-nums text-slate-600 dark:text-slate-400">
                    {col.kind === 'numeric' && col.min !== undefined && col.max !== undefined
                      ? `${col.min.toLocaleString()}–${col.max.toLocaleString()} (μ=${col.mean?.toLocaleString()})`
                      : '—'}
                  </td>
                  <td className="py-2 pl-4 text-slate-500 dark:text-slate-400 truncate max-w-[240px]">
                    {col.sampleValues.slice(0, 3).join(', ')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Raw Dataset Preview */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Dataset Preview
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              Showing rows {offset + 1}–{Math.min(offset + limit, activeDataset.rowCount)} of{' '}
              {activeDataset.rowCount.toLocaleString()}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              disabled={offset === 0}
              onClick={() => setOffset(Math.max(0, offset - limit))}
              className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 disabled:opacity-40"
            >
              Previous
            </button>
            <button
              disabled={offset + limit >= activeDataset.rowCount}
              onClick={() => setOffset(offset + limit)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                {activeDataset.columns.map((c) => (
                  <th key={c.name} className="py-2 pr-4 font-medium whitespace-nowrap">
                    {c.originalName}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loadingPreview ? (
                <tr>
                  <td colSpan={activeDataset.columnCount} className="py-8 text-center text-slate-400">
                    Loading preview rows...
                  </td>
                </tr>
              ) : (
                previewRows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    {activeDataset.columns.map((c) => (
                      <td
                        key={c.name}
                        className="py-2 pr-4 whitespace-nowrap tabular-nums text-slate-700 dark:text-slate-300"
                      >
                        {row[c.name] === null || row[c.name] === undefined ? (
                          <span className="text-amber-600 dark:text-amber-400 italic">null</span>
                        ) : (
                          String(row[c.name])
                        )}
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
