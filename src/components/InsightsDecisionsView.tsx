import React, { useEffect, useState } from 'react';
import {
  CartesianGrid,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import { Plus, RefreshCw, Sparkles, Trash2 } from 'lucide-react';
import { api } from '../lib/api';
import type {
  BusinessInsight,
  DatasetMetadata,
  DecisionActionItem,
  InsightCategory,
} from '../types/analytics';

interface InsightsDecisionsViewProps {
  dataset: DatasetMetadata;
}

export const InsightsDecisionsView: React.FC<InsightsDecisionsViewProps> = ({ dataset }) => {
  const [mode, setMode] = useState<'insights' | 'decisions'>('insights');
  const [insights, setInsights] = useState<BusinessInsight[]>([]);
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | InsightCategory>('ALL');
  const [loadingInsights, setLoadingInsights] = useState(false);
  const [insightError, setInsightError] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);

  const [decisions, setDecisions] = useState<DecisionActionItem[]>([]);
  const [loadingDecisions, setLoadingDecisions] = useState(false);
  const [suggesting, setSuggesting] = useState(false);
  const [decisionError, setDecisionError] = useState<string | null>(null);

  const [showNewForm, setShowNewForm] = useState(false);
  const [newProblem, setNewProblem] = useState('');
  const [newSolution, setNewSolution] = useState('');
  const [newImpact, setNewImpact] = useState(8);
  const [newEffort, setNewEffort] = useState(4);
  const [newOwner, setNewOwner] = useState('Product & BI');
  const [newPlan, setNewPlan] = useState('');

  useEffect(() => {
    let active = true;
    api.getInsights(dataset.id).then((res) => {
      if (active) {
        setInsights(res.insights);
        setUpdatedAt(res.updatedAt);
      }
    });
    api.getDecisions(dataset.id).then((list) => {
      if (active) setDecisions(list);
    });
    return () => {
      active = false;
    };
  }, [dataset.id]);

  const handleGenerateInsights = async () => {
    setLoadingInsights(true);
    setInsightError(null);
    try {
      const res = await api.generateInsights(dataset.id);
      setInsights(res.insights);
      setUpdatedAt(res.updatedAt);
    } catch (err) {
      setInsightError(err instanceof Error ? err.message : 'Failed to generate insights');
    } finally {
      setLoadingInsights(false);
    }
  };

  const handleSuggestDecisions = async () => {
    setSuggesting(true);
    setDecisionError(null);
    try {
      const created = await api.suggestDecisions(dataset.id);
      setDecisions((prev) =>
        [...created, ...prev].sort((a, b) => b.priorityScore - a.priorityScore)
      );
    } catch (err) {
      setDecisionError(err instanceof Error ? err.message : 'Failed to suggest decisions');
    } finally {
      setSuggesting(false);
    }
  };

  const handleCreateDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProblem.trim() || !newSolution.trim()) return;
    setLoadingDecisions(true);
    try {
      const item = await api.createDecision(dataset.id, {
        problem: newProblem,
        proposedSolution: newSolution,
        impactScore: newImpact,
        effortScore: newEffort,
        owner: newOwner,
        actionPlan: newPlan,
        evidenceRef: `Manual entry · ${dataset.name}`,
      });
      setDecisions((prev) =>
        [item, ...prev].sort((a, b) => b.priorityScore - a.priorityScore)
      );
      setNewProblem('');
      setNewSolution('');
      setNewPlan('');
      setShowNewForm(false);
    } finally {
      setLoadingDecisions(false);
    }
  };

  const handleStatusChange = async (
    id: string,
    status: DecisionActionItem['status']
  ) => {
    await api.updateDecision(id, { status });
    setDecisions((prev) => prev.map((d) => (d.id === id ? { ...d, status } : d)));
  };

  const handleDeleteDecision = async (id: string) => {
    await api.deleteDecision(id);
    setDecisions((prev) => prev.filter((d) => d.id !== id));
  };

  const filteredInsights =
    categoryFilter === 'ALL'
      ? insights
      : insights.filter((i) => i.category === categoryFilter);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Business Insights & Decision Workspace
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Evidence-backed insights distinguishing facts, statistical findings, predictions, and prioritized action plans.
          </p>
        </div>
        <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 dark:bg-slate-800 p-1 shrink-0">
          <button
            onClick={() => setMode('insights')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              mode === 'insights'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            AI Insight Engine
          </button>
          <button
            onClick={() => setMode('decisions')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              mode === 'decisions'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Decision Workspace ({decisions.length})
          </button>
        </div>
      </div>

      {mode === 'insights' ? (
        <div className="space-y-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <div className="flex flex-wrap items-center gap-1.5">
              {(['ALL', 'Observed Fact', 'Statistical Finding', 'Prediction', 'AI Recommendation'] as const).map(
                (cat) => (
                  <button
                    key={cat}
                    onClick={() => setCategoryFilter(cat)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      categoryFilter === cat
                        ? 'bg-slate-900 dark:bg-blue-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    {cat === 'ALL' ? 'All Categories' : cat}
                  </button>
                )
              )}
            </div>
            <div className="flex items-center gap-3 shrink-0">
              {updatedAt && (
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Updated {new Date(updatedAt).toLocaleTimeString()}
                </span>
              )}
              <button
                onClick={handleGenerateInsights}
                disabled={loadingInsights}
                className="inline-flex items-center gap-2 rounded-lg bg-violet-600 px-4 py-2 text-xs font-medium text-white hover:bg-violet-700 disabled:opacity-50 whitespace-nowrap"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingInsights ? 'animate-spin' : ''}`} />
                {loadingInsights ? 'Synthesizing...' : insights.length > 0 ? 'Regenerate Insights' : 'Generate Insights'}
              </button>
            </div>
          </div>

          {insightError && (
            <div className="rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 p-4 text-sm text-red-700 dark:text-red-300">
              {insightError}
            </div>
          )}

          {filteredInsights.length === 0 ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-12 text-center">
              <Sparkles className="mx-auto h-8 w-8 text-violet-600 dark:text-violet-400" />
              <h2 className="mt-3 text-base font-semibold text-slate-900 dark:text-slate-100">
                No AI insights generated yet for {dataset.name}
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                Click Generate Insights to run deterministic KPI, correlation, and anomaly analysis, then synthesize grounded insights with Gemini.
              </p>
              <button
                onClick={handleGenerateInsights}
                disabled={loadingInsights}
                className="mt-4 rounded-lg bg-violet-600 px-4 py-2 text-xs font-medium text-white hover:bg-violet-700"
              >
                Generate Grounded Insights
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {filteredInsights.map((ins) => {
                const severityColor =
                  ins.severity === 'critical'
                    ? 'text-red-600 dark:text-red-400'
                    : ins.severity === 'warning'
                    ? 'text-amber-600 dark:text-amber-400'
                    : ins.severity === 'positive'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-blue-600 dark:text-blue-400';

                return (
                  <div
                    key={ins.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-center justify-between text-xs mb-2">
                        <span className={`font-semibold ${severityColor}`}>
                          {ins.category} · {ins.domain}
                        </span>
                      </div>
                      <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                        {ins.title}
                      </h3>
                      <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                        {ins.summary}
                      </p>
                    </div>
                    <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      Evidence: {ins.evidenceMetric}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* PRODUCT MANAGEMENT DECISION WORKSPACE */
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Impact vs. Effort Prioritization Workspace
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Transparent scoring: Priority Score = Impact (1–10) ÷ Effort (1–10). No speculative ROI fabricated.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={() => setShowNewForm((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Action Item
              </button>
              <button
                onClick={handleSuggestDecisions}
                disabled={suggesting}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {suggesting ? 'Generating...' : 'AI Suggest Plans'}
              </button>
            </div>
          </div>

          {decisionError && (
            <div className="rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 p-4 text-sm text-red-700 dark:text-red-300">
              {decisionError}
            </div>
          )}

          {showNewForm && (
            <form
              onSubmit={handleCreateDecision}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
            >
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                New Business Action Item
              </h3>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Identified Business Problem
                  </label>
                  <input
                    required
                    value={newProblem}
                    onChange={(e) => setNewProblem(e.target.value)}
                    placeholder="e.g., Margin compression in Hardware category"
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Proposed Solution
                  </label>
                  <input
                    required
                    value={newSolution}
                    onChange={(e) => setNewSolution(e.target.value)}
                    placeholder="e.g., Cap bulk discount approvals above 20%"
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Impact Score (1–10): {newImpact}
                  </label>
                  <input
                    type="range"
                    min={1}
                    max={10}
                    value={newImpact}
                    onChange={(e) => setNewImpact(Number(e.target.value))}
                    className="w-full"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Implementation Effort (1–10): {newEffort}
                  </label>
                  <input
                    type="range"
                    min={1}
                    max={10}
                    value={newEffort}
                    onChange={(e) => setNewEffort(Number(e.target.value))}
                    className="w-full"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Owner
                  </label>
                  <input
                    value={newOwner}
                    onChange={(e) => setNewOwner(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Execution Action Plan
                  </label>
                  <input
                    value={newPlan}
                    onChange={(e) => setNewPlan(e.target.value)}
                    placeholder="Step-by-step rollout plan"
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowNewForm(false)}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs text-slate-700 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loadingDecisions}
                  className="rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                >
                  Save Decision
                </button>
              </div>
            </form>
          )}

          {decisions.length > 0 && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-1">
                  Impact vs. Effort Matrix
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
                  Top-left items represent high-impact, low-effort Quick Wins
                </p>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <ScatterChart margin={{ top: 10, right: 16, left: 0, bottom: 10 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" className="dark:opacity-20" />
                      <XAxis
                        type="number"
                        dataKey="effortScore"
                        name="Effort"
                        domain={[0, 11]}
                        tick={{ fontSize: 11, fill: '#64748b' }}
                      />
                      <YAxis
                        type="number"
                        dataKey="impactScore"
                        name="Impact"
                        domain={[0, 11]}
                        tick={{ fontSize: 11, fill: '#64748b' }}
                      />
                      <ZAxis type="number" dataKey="priorityScore" range={[80, 260]} />
                      <Tooltip cursor={{ strokeDasharray: '3 3' }} />
                      <Scatter
                        name="Initiatives"
                        data={decisions}
                        fill="#7C3AED"
                      />
                    </ScatterChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 overflow-x-auto">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
                  Prioritized Action Backlog
                </h3>
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                      <th className="py-2 font-medium">Problem & Solution</th>
                      <th className="py-2 text-right font-medium">I / E</th>
                      <th className="py-2 text-right font-medium">Score</th>
                      <th className="py-2 font-medium pl-3">Tier</th>
                      <th className="py-2 font-medium">Status</th>
                      <th className="py-2 text-right font-medium" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {decisions.map((d) => (
                      <tr key={d.id} className="align-top">
                        <td className="py-3 pr-3 max-w-[280px]">
                          <p className="font-semibold text-slate-900 dark:text-slate-100">
                            {d.problem}
                          </p>
                          <p className="mt-0.5 text-slate-600 dark:text-slate-400">
                            {d.proposedSolution}
                          </p>
                          {d.actionPlan && (
                            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                              Plan: {d.actionPlan}
                            </p>
                          )}
                        </td>
                        <td className="py-3 text-right tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {d.impactScore} / {d.effortScore}
                        </td>
                        <td className="py-3 text-right tabular-nums font-semibold text-blue-600 dark:text-blue-400">
                          {d.priorityScore.toFixed(2)}
                        </td>
                        <td className="py-3 pl-3 whitespace-nowrap text-slate-700 dark:text-slate-300">
                          {d.priorityTier}
                        </td>
                        <td className="py-3 pr-2">
                          <select
                            value={d.status}
                            onChange={(e) =>
                              void handleStatusChange(
                                d.id,
                                e.target.value as DecisionActionItem['status']
                              )
                            }
                            className="rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1 text-xs text-slate-800 dark:text-slate-200"
                          >
                            <option value="Proposed">Proposed</option>
                            <option value="In Progress">In Progress</option>
                            <option value="Completed">Completed</option>
                            <option value="Deferred">Deferred</option>
                          </select>
                        </td>
                        <td className="py-3 text-right">
                          <button
                            onClick={() => void handleDeleteDecision(d.id)}
                            className="text-slate-400 hover:text-red-600 dark:hover:text-red-400 p-1"
                            title="Delete"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
