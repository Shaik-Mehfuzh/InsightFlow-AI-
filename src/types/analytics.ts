export type ColumnKind = 'numeric' | 'categorical' | 'datetime' | 'boolean' | 'identifier';

export type SemanticRole =
  | 'revenue'
  | 'profit'
  | 'cost'
  | 'quantity'
  | 'order_id'
  | 'customer_id'
  | 'date'
  | 'region'
  | 'product'
  | 'category'
  | 'segment'
  | 'churn'
  | 'none';

export interface ColumnProfile {
  name: string;
  originalName: string;
  kind: ColumnKind;
  sqlType: 'REAL' | 'INTEGER' | 'TEXT';
  semanticRole: SemanticRole;
  nonNullCount: number;
  missingCount: number;
  missingPct: number;
  uniqueCount: number;
  sampleValues: Array<string | number | null>;
  // Numeric stats
  min?: number;
  max?: number;
  mean?: number;
  median?: number;
  std?: number;
  q25?: number;
  q75?: number;
  iqr?: number;
  skewness?: number;
  outlierCount?: number;
  // Categorical stats
  topValues?: Array<{ value: string; count: number; pct: number }>;
}

export interface DatasetMetadata {
  id: string;
  name: string;
  tableName: string;
  fileName: string;
  fileType: 'csv' | 'xlsx' | 'sample';
  rowCount: number;
  columnCount: number;
  duplicateRowCount: number;
  totalMissingCells: number;
  missingPct: number;
  qualityScore: number;
  createdAt: string;
  columns: ColumnProfile[];
}

export interface DatasetPreviewResponse {
  dataset: DatasetMetadata;
  rows: Record<string, unknown>[];
  totalRows: number;
}

export interface EDAResult {
  datasetId: string;
  summaryStats: ColumnProfile[];
  histograms: Array<{
    column: string;
    bins: Array<{ label: string; count: number; min: number; max: number }>;
  }>;
  categoricalDistributions: Array<{
    column: string;
    categories: Array<{ name: string; count: number; pct: number }>;
  }>;
  correlationMatrix: {
    columns: string[];
    matrix: number[][];
  };
  outlierSummary: Array<{
    column: string;
    outlierCount: number;
    lowerFence: number;
    upperFence: number;
    minOutlier?: number;
    maxOutlier?: number;
  }>;
  missingAnalysis: Array<{
    column: string;
    missingCount: number;
    missingPct: number;
  }>;
  timeTrend: {
    dateColumn: string | null;
    metricColumn: string | null;
    points: Array<{ period: string; value: number; count: number }>;
  };
}

export interface BIFilterOptions {
  regions: string[];
  products: string[];
  categories: string[];
  segments: string[];
  minDate: string | null;
  maxDate: string | null;
}

export interface BIFilters {
  startDate?: string;
  endDate?: string;
  region?: string;
  product?: string;
  category?: string;
  segment?: string;
}

export interface DashboardKPIs {
  datasetId: string;
  roleMapping: Record<string, string | null>;
  totalRevenue: number | null;
  totalProfit: number | null;
  profitMarginPct: number | null;
  totalOrders: number;
  averageOrderValue: number | null;
  customerCount: number | null;
  repeatCustomerRatePct: number | null;
  revenueGrowthPct: number | null;
  topProducts: Array<{ name: string; revenue: number; profit: number; orders: number }>;
  regionalPerformance: Array<{ region: string; revenue: number; profit: number; orders: number }>;
  monthlyPerformance: Array<{ period: string; revenue: number; profit: number; orders: number }>;
  segmentBreakdown: Array<{ segment: string; revenue: number; customers: number; orders: number }>;
  filterOptions: BIFilterOptions;
}

export interface ChartRecommendation {
  type: 'bar' | 'line' | 'area' | 'pie' | 'scatter' | 'table';
  title: string;
  xKey: string;
  yKeys: string[];
  reason: string;
}

export interface NLQueryResult {
  id: string;
  datasetId: string;
  question: string;
  sql: string;
  validationStatus: 'valid' | 'rejected';
  validationNotes: string;
  executionTimeMs: number;
  rowCount: number;
  columns: string[];
  rows: Record<string, unknown>[];
  explanation: string;
  chartRecommendation: ChartRecommendation;
  createdAt: string;
}

export type InsightCategory =
  | 'Observed Fact'
  | 'Statistical Finding'
  | 'Prediction'
  | 'AI Recommendation';

export interface BusinessInsight {
  id: string;
  category: InsightCategory;
  domain: 'Revenue' | 'Profitability' | 'Customer' | 'Product' | 'Regional' | 'Risk' | 'Opportunity';
  title: string;
  summary: string;
  evidenceMetric: string;
  severity: 'info' | 'positive' | 'warning' | 'critical';
}

export interface ForecastResult {
  eligible: boolean;
  reason?: string;
  dateColumn?: string;
  targetColumn?: string;
  modelName: string;
  horizonPeriods: number;
  metrics: {
    rmse: number;
    mae: number;
    mape: number;
    r2: number;
  };
  historical: Array<{ period: string; actual: number; fitted: number }>;
  forecast: Array<{
    period: string;
    predicted: number;
    lower80: number;
    upper80: number;
    lower95: number;
    upper95: number;
  }>;
}

export interface ChurnPredictionResult {
  eligible: boolean;
  reason?: string;
  targetColumn?: string;
  modelName: string;
  sampleSize: number;
  churnRatePct: number;
  metrics: {
    accuracy: number;
    precision: number;
    recall: number;
    f1Score: number;
    rocAuc: number;
  };
  confusionMatrix: {
    tp: number;
    fp: number;
    tn: number;
    fn: number;
  };
  featureImportance: Array<{ feature: string; weight: number; direction: 'increases_churn' | 'reduces_churn' }>;
  highRiskEntities: Array<{
    entityId: string;
    probability: number;
    riskTier: 'High' | 'Medium' | 'Low';
    keyFactors: string;
  }>;
}

export interface SegmentationResult {
  eligible: boolean;
  reason?: string;
  modelName: string;
  k: number;
  inertia: number;
  silhouetteScore: number;
  featuresUsed: string[];
  segments: Array<{
    clusterId: number;
    label: string;
    size: number;
    pct: number;
    avgMonetary: number;
    avgFrequency: number;
    avgRecency: number;
    characteristics: string;
  }>;
  points: Array<{
    entityId: string;
    clusterId: number;
    x: number;
    y: number;
    monetary: number;
    frequency: number;
  }>;
}

export interface AnomalyDetectionResult {
  eligible: boolean;
  reason?: string;
  metricColumn: string;
  method: string;
  totalPointsAnalyzed: number;
  anomalyCount: number;
  anomalyRatePct: number;
  thresholdZ: number;
  iqrBounds: { lower: number; upper: number };
  timeSeriesAnomalies: Array<{
    period: string;
    value: number;
    rollingMean: number;
    zScore: number;
    isAnomaly: boolean;
    severity: 'Normal' | 'Moderate' | 'High' | 'Critical';
  }>;
  transactionAnomalies: Array<{
    rowIndex: number;
    label: string;
    value: number;
    zScore: number;
    deviationPct: number;
    severity: 'Moderate' | 'High' | 'Critical';
    context: string;
  }>;
}

export interface DecisionActionItem {
  id: string;
  datasetId: string;
  problem: string;
  proposedSolution: string;
  impactScore: number; // 1-10
  effortScore: number; // 1-10
  priorityScore: number; // computed (impact * 2 - effort) or impact / effort
  priorityTier: 'Quick Win' | 'Major Project' | 'Fill-In' | 'Reconsider';
  owner: string;
  status: 'Proposed' | 'In Progress' | 'Completed' | 'Deferred';
  actionPlan: string;
  evidenceRef: string;
  createdAt: string;
}

export interface ExecutiveReportData {
  dataset: DatasetMetadata;
  generatedAt: string;
  executiveSummary: string;
  kpis: DashboardKPIs;
  edaHighlights: string[];
  topTrends: string[];
  forecastSummary: string;
  risks: string[];
  recommendations: string[];
  limitations: string[];
}
