import type {
  AnomalyDetectionResult,
  BIFilters,
  BusinessInsight,
  ChurnPredictionResult,
  DashboardKPIs,
  DatasetMetadata,
  DatasetPreviewResponse,
  DecisionActionItem,
  EDAResult,
  ExecutiveReportData,
  ForecastResult,
  NLQueryResult,
  SegmentationResult,
} from '../types/analytics';

async function handleJson<T>(res: Response): Promise<T> {
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  async listDatasets(): Promise<DatasetMetadata[]> {
    const res = await fetch('/api/datasets');
    const data = await handleJson<{ datasets: DatasetMetadata[] }>(res);
    return data.datasets;
  },

  async uploadDataset(file: File, name?: string): Promise<DatasetMetadata> {
    const form = new FormData();
    form.append('file', file);
    if (name) form.append('name', name);
    const res = await fetch('/api/datasets/upload', { method: 'POST', body: form });
    const data = await handleJson<{ dataset: DatasetMetadata }>(res);
    return data.dataset;
  },

  async loadSampleDataset(sampleKey: 'retail' | 'churn'): Promise<DatasetMetadata> {
    const res = await fetch('/api/datasets/sample', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sampleKey }),
    });
    const data = await handleJson<{ dataset: DatasetMetadata }>(res);
    return data.dataset;
  },

  async deleteDataset(id: string): Promise<void> {
    const res = await fetch(`/api/datasets/${encodeURIComponent(id)}`, { method: 'DELETE' });
    await handleJson<{ deleted: boolean }>(res);
  },

  async getPreview(id: string, limit = 50, offset = 0): Promise<DatasetPreviewResponse> {
    const res = await fetch(
      `/api/datasets/${encodeURIComponent(id)}/preview?limit=${limit}&offset=${offset}`
    );
    return handleJson<DatasetPreviewResponse>(res);
  },

  async getEDA(id: string): Promise<EDAResult> {
    const res = await fetch(`/api/datasets/${encodeURIComponent(id)}/eda`);
    return handleJson<EDAResult>(res);
  },

  async getCustomChart(
    id: string,
    xCol: string,
    yCol: string,
    agg: 'sum' | 'avg' | 'count' | 'raw'
  ): Promise<{ points: Array<{ x: string | number; y: number }> }> {
    const res = await fetch(`/api/datasets/${encodeURIComponent(id)}/custom-chart`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ xCol, yCol, agg }),
    });
    return handleJson<{ points: Array<{ x: string | number; y: number }> }>(res);
  },

  async getKPIs(id: string, filters: BIFilters = {}): Promise<DashboardKPIs> {
    const params = new URLSearchParams();
    if (filters.startDate) params.set('startDate', filters.startDate);
    if (filters.endDate) params.set('endDate', filters.endDate);
    if (filters.region && filters.region !== 'ALL') params.set('region', filters.region);
    if (filters.product && filters.product !== 'ALL') params.set('product', filters.product);
    if (filters.category && filters.category !== 'ALL') params.set('category', filters.category);
    if (filters.segment && filters.segment !== 'ALL') params.set('segment', filters.segment);
    const qs = params.toString();
    const res = await fetch(`/api/datasets/${encodeURIComponent(id)}/kpis${qs ? `?${qs}` : ''}`);
    return handleJson<DashboardKPIs>(res);
  },

  async askData(id: string, question: string): Promise<NLQueryResult> {
    const res = await fetch(`/api/datasets/${encodeURIComponent(id)}/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question }),
    });
    return handleJson<NLQueryResult>(res);
  },

  async runDirectSql(
    id: string,
    sql: string
  ): Promise<{ columns: string[]; rows: Record<string, unknown>[]; executionTimeMs: number }> {
    const res = await fetch(`/api/datasets/${encodeURIComponent(id)}/sql`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sql }),
    });
    return handleJson(res);
  },

  async getQueryHistory(id: string): Promise<NLQueryResult[]> {
    const res = await fetch(`/api/datasets/${encodeURIComponent(id)}/queries`);
    const data = await handleJson<{ queries: NLQueryResult[] }>(res);
    return data.queries;
  },

  async getInsights(id: string): Promise<{ insights: BusinessInsight[]; updatedAt: string | null }> {
    const res = await fetch(`/api/datasets/${encodeURIComponent(id)}/insights`);
    return handleJson(res);
  },

  async generateInsights(id: string): Promise<{ insights: BusinessInsight[]; updatedAt: string }> {
    const res = await fetch(`/api/datasets/${encodeURIComponent(id)}/insights/generate`, {
      method: 'POST',
    });
    return handleJson(res);
  },

  async getForecast(id: string, horizon = 6, target?: string): Promise<ForecastResult> {
    const params = new URLSearchParams({ horizon: String(horizon) });
    if (target) params.set('target', target);
    const res = await fetch(`/api/datasets/${encodeURIComponent(id)}/ml/forecast?${params.toString()}`);
    return handleJson<ForecastResult>(res);
  },

  async getChurn(id: string): Promise<ChurnPredictionResult> {
    const res = await fetch(`/api/datasets/${encodeURIComponent(id)}/ml/churn`);
    return handleJson<ChurnPredictionResult>(res);
  },

  async getSegmentation(id: string, k = 4): Promise<SegmentationResult> {
    const res = await fetch(`/api/datasets/${encodeURIComponent(id)}/ml/segmentation?k=${k}`);
    return handleJson<SegmentationResult>(res);
  },

  async getAnomalies(id: string, metric?: string, z = 2.2): Promise<AnomalyDetectionResult> {
    const params = new URLSearchParams({ z: String(z) });
    if (metric) params.set('metric', metric);
    const res = await fetch(`/api/datasets/${encodeURIComponent(id)}/ml/anomalies?${params.toString()}`);
    return handleJson<AnomalyDetectionResult>(res);
  },

  async getDecisions(id: string): Promise<DecisionActionItem[]> {
    const res = await fetch(`/api/datasets/${encodeURIComponent(id)}/decisions`);
    const data = await handleJson<{ decisions: DecisionActionItem[] }>(res);
    return data.decisions;
  },

  async createDecision(
    id: string,
    payload: {
      problem: string;
      proposedSolution: string;
      impactScore: number;
      effortScore: number;
      owner: string;
      actionPlan: string;
      evidenceRef: string;
    }
  ): Promise<DecisionActionItem> {
    const res = await fetch(`/api/datasets/${encodeURIComponent(id)}/decisions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await handleJson<{ decision: DecisionActionItem }>(res);
    return data.decision;
  },

  async suggestDecisions(id: string): Promise<DecisionActionItem[]> {
    const res = await fetch(`/api/datasets/${encodeURIComponent(id)}/decisions/suggest`, {
      method: 'POST',
    });
    const data = await handleJson<{ decisions: DecisionActionItem[] }>(res);
    return data.decisions;
  },

  async updateDecision(
    decisionId: string,
    updates: { status?: DecisionActionItem['status']; impactScore?: number; effortScore?: number }
  ): Promise<void> {
    const res = await fetch(`/api/decisions/${encodeURIComponent(decisionId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updates),
    });
    await handleJson(res);
  },

  async deleteDecision(decisionId: string): Promise<void> {
    const res = await fetch(`/api/decisions/${encodeURIComponent(decisionId)}`, {
      method: 'DELETE',
    });
    await handleJson(res);
  },

  async generateReport(id: string): Promise<ExecutiveReportData> {
    const res = await fetch(`/api/datasets/${encodeURIComponent(id)}/report`, {
      method: 'POST',
    });
    const data = await handleJson<{ report: ExecutiveReportData }>(res);
    return data.report;
  },
};
