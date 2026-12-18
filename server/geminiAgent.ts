import { GoogleGenAI } from '@google/genai';
import type { Database } from 'sql.js';
import type {
  AnomalyDetectionResult,
  BusinessInsight,
  ChartRecommendation,
  DashboardKPIs,
  DatasetMetadata,
  DecisionActionItem,
  EDAResult,
  ExecutiveReportData,
  ForecastResult,
} from '../src/types/analytics.ts';
import { executeValidatedSql } from './sqlValidator.ts';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please add your Gemini API key in Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 2): Promise<T> {
  let lastError: unknown;
  for (let i = 0; i < maxAttempts; i++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (i < maxAttempts - 1) {
        await new Promise((r) => setTimeout(r, 700 * (i + 1)));
      }
    }
  }
  throw lastError;
}

function formatSchemaForPrompt(dataset: DatasetMetadata): string {
  const cols = dataset.columns
    .map((c) => {
      const sample = c.sampleValues.slice(0, 3).join(', ');
      return `- ${c.name} (${c.sqlType}, role=${c.semanticRole}, kind=${c.kind}, unique=${c.uniqueCount}, missing=${c.missingPct}%, samples=[${sample}])`;
    })
    .join('\n');
  return `Table Name: "${dataset.tableName}"
Dataset Name: ${dataset.name}
Total Rows: ${dataset.rowCount}
Columns:\n${cols}`;
}

export async function runNaturalLanguageAnalyst(
  db: Database,
  dataset: DatasetMetadata,
  question: string
): Promise<{
  sql: string;
  validationStatus: 'valid' | 'rejected';
  validationNotes: string;
  executionTimeMs: number;
  rowCount: number;
  columns: string[];
  rows: Record<string, unknown>[];
  explanation: string;
  chartRecommendation: ChartRecommendation;
}> {
  const ai = getGeminiClient();
  const schemaText = formatSchemaForPrompt(dataset);
  const allowedCols = dataset.columns.map((c) => c.name);

  const tools = [
    {
      type: 'function' as const,
      name: 'execute_readonly_sql',
      description:
        'Execute a validated read-only SQLite SELECT query against the dataset table to retrieve exact numbers for answering the user question.',
      parameters: {
        type: 'object',
        properties: {
          sql: {
            type: 'string',
            description: `A single valid SQLite SELECT query referencing table "${dataset.tableName}". Always quote column names if needed, use LIMIT <= 100 for top-N or aggregations.`,
          },
        },
        required: ['sql'],
      },
    },
  ];

  const systemInstruction = `You are InsightFlow AI, a senior Business Intelligence & SQL Data Analyst.
Your workflow:
1. Inspect the provided SQLite table schema carefully.
2. Call the 'execute_readonly_sql' tool with a clean, accurate SQLite SELECT query to answer the user's question.
3. Never invent numbers—use ONLY the actual rows returned by 'execute_readonly_sql'.
4. If a query fails validation or SQLite syntax, fix the SQL and call 'execute_readonly_sql' again.
5. Once you have the verified query result, respond ONLY with a JSON object matching the requested schema:
   - "explanation": Clear, evidence-based business explanation citing exact returned values.
   - "chartType": One of "bar", "line", "area", "pie", "scatter", "table".
   - "chartTitle": Concise descriptive title.
   - "xKey": Exact column name from the SQL result for the X-axis / category.
   - "yKeys": Array of 1-3 exact numeric column names from the SQL result for the Y-axis.
   - "chartReason": Brief explanation of why this visualization fits the data.`;

  const prompt = `Dataset Schema:\n${schemaText}\n\nUser Question: ${question}`;

  let lastExecutedSql = '';
  let lastValidationStatus: 'valid' | 'rejected' = 'valid';
  let lastValidationNotes = '';
  let lastExecutionMs = 0;
  let lastColumns: string[] = [];
  let lastRows: Record<string, unknown>[] = [];

  const responseSchema = {
    type: 'object',
    properties: {
      explanation: { type: 'string' },
      chartType: {
        type: 'string',
        enum: ['bar', 'line', 'area', 'pie', 'scatter', 'table'],
      },
      chartTitle: { type: 'string' },
      xKey: { type: 'string' },
      yKeys: { type: 'array', items: { type: 'string' } },
      chartReason: { type: 'string' },
    },
    required: ['explanation', 'chartType', 'chartTitle', 'xKey', 'yKeys', 'chartReason'],
  };

  // Turn 1: Ask Gemini to invoke SQL tool
  const historyInputs: unknown[] = [
    { type: 'user_input', content: [{ type: 'text', text: prompt }] },
  ];

  let interaction = await withRetry(() =>
    ai.interactions.create({
      model: 'gemini-4-hydrogen',
      input: prompt,
      system_instruction: systemInstruction,
      tools,
      store: false,
      generation_config: { thinking_level: 'low' },
    })
  );

  // Up to 3 tool-execution turns
  for (let turn = 0; turn < 3; turn++) {
    const fnCalls = (interaction.steps ?? []).filter(
      (s): s is Extract<typeof s, { type: 'function_call' }> => s.type === 'function_call'
    );
    if (fnCalls.length === 0) break;

    const resultSteps = fnCalls.map((call) => {
      const args = (call.arguments || {}) as { sql?: string };
      const sqlToRun = String(args.sql || '');
      lastExecutedSql = sqlToRun;

      try {
        const execResult = executeValidatedSql(
          db,
          sqlToRun,
          dataset.tableName,
          allowedCols,
          200,
          3000
        );
        lastValidationStatus = execResult.validation.valid ? 'valid' : 'rejected';
        lastValidationNotes = execResult.validation.reason;
        lastExecutionMs = execResult.executionTimeMs;
        lastColumns = execResult.columns;
        lastRows = execResult.rows;

        if (!execResult.validation.valid) {
          return {
            type: 'function_result' as const,
            call_id: call.id,
            name: call.name,
            result: JSON.stringify({
              error: execResult.validation.reason,
            }),
          };
        }

        lastExecutedSql = execResult.validation.sanitizedSql;
        return {
          type: 'function_result' as const,
          call_id: call.id,
          name: call.name,
          result: JSON.stringify({
            rowCount: execResult.rows.length,
            columns: execResult.columns,
            rows: execResult.rows.slice(0, 60),
          }),
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        lastValidationStatus = 'rejected';
        lastValidationNotes = `SQLite execution error: ${msg}`;
        return {
          type: 'function_result' as const,
          call_id: call.id,
          name: call.name,
          result: JSON.stringify({ error: msg }),
        };
      }
    });

    historyInputs.push(...(interaction.steps ?? []), ...resultSteps);

    interaction = await withRetry(() =>
      ai.interactions.create({
        model: 'gemini-4-hydrogen',
        input: historyInputs as Parameters<typeof ai.interactions.create>[0]['input'],
        system_instruction: systemInstruction,
        tools,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: responseSchema,
        },
        store: false,
        generation_config: { thinking_level: 'low' },
      })
    );
  }

  let parsed: {
    explanation?: string;
    chartType?: ChartRecommendation['type'];
    chartTitle?: string;
    xKey?: string;
    yKeys?: string[];
    chartReason?: string;
  } = {};

  try {
    const txt = interaction.output_text?.trim() || '{}';
    parsed = JSON.parse(txt);
  } catch {
    parsed = {
      explanation: interaction.output_text || 'Query executed successfully.',
      chartType: lastRows.length > 1 ? 'bar' : 'table',
      chartTitle: question,
      xKey: lastColumns[0] || '',
      yKeys: lastColumns.slice(1, 2),
      chartReason: 'Default tabular/bar summary based on returned columns.',
    };
  }

  // Ensure chart keys actually exist in returned columns
  const validX =
    parsed.xKey && lastColumns.includes(parsed.xKey)
      ? parsed.xKey
      : lastColumns[0] || '';
  const validY = (parsed.yKeys || []).filter((k) => lastColumns.includes(k));
  if (validY.length === 0 && lastColumns.length > 1) {
    validY.push(lastColumns[1]);
  }

  return {
    sql: lastExecutedSql || '-- No SQL generated',
    validationStatus: lastValidationStatus,
    validationNotes: lastValidationNotes || 'Validated read-only query.',
    executionTimeMs: lastExecutionMs,
    rowCount: lastRows.length,
    columns: lastColumns,
    rows: lastRows,
    explanation: parsed.explanation || 'Analysis completed from the dataset.',
    chartRecommendation: {
      type: parsed.chartType || (lastRows.length > 1 ? 'bar' : 'table'),
      title: parsed.chartTitle || question,
      xKey: validX,
      yKeys: validY,
      reason: parsed.chartReason || 'Selected to match result dimensions and aggregations.',
    },
  };
}

export async function generateAIBusinessInsights(
  dataset: DatasetMetadata,
  kpis: DashboardKPIs,
  eda: EDAResult,
  anomalies: AnomalyDetectionResult
): Promise<BusinessInsight[]> {
  const ai = getGeminiClient();

  const computedContext = {
    datasetName: dataset.name,
    rowCount: dataset.rowCount,
    qualityScore: dataset.qualityScore,
    missingPct: dataset.missingPct,
    duplicateRows: dataset.duplicateRowCount,
    kpis: {
      totalRevenue: kpis.totalRevenue,
      totalProfit: kpis.totalProfit,
      profitMarginPct: kpis.profitMarginPct,
      totalOrders: kpis.totalOrders,
      averageOrderValue: kpis.averageOrderValue,
      customerCount: kpis.customerCount,
      repeatCustomerRatePct: kpis.repeatCustomerRatePct,
      revenueGrowthPct: kpis.revenueGrowthPct,
      topProducts: kpis.topProducts.slice(0, 5),
      regionalPerformance: kpis.regionalPerformance.slice(0, 5),
      monthlyPerformance: kpis.monthlyPerformance.slice(-8),
      segmentBreakdown: kpis.segmentBreakdown.slice(0, 5),
    },
    correlations: eda.correlationMatrix,
    outliers: eda.outlierSummary.slice(0, 5),
    anomalySummary: {
      eligible: anomalies.eligible,
      metricColumn: anomalies.metricColumn,
      anomalyCount: anomalies.anomalyCount,
      anomalyRatePct: anomalies.anomalyRatePct,
      topAnomalies: anomalies.transactionAnomalies.slice(0, 4),
    },
  };

  const schema = {
    type: 'array',
    items: {
      type: 'object',
      properties: {
        category: {
          type: 'string',
          enum: ['Observed Fact', 'Statistical Finding', 'Prediction', 'AI Recommendation'],
        },
        domain: {
          type: 'string',
          enum: ['Revenue', 'Profitability', 'Customer', 'Product', 'Regional', 'Risk', 'Opportunity'],
        },
        title: { type: 'string' },
        summary: { type: 'string' },
        evidenceMetric: { type: 'string' },
        severity: {
          type: 'string',
          enum: ['info', 'positive', 'warning', 'critical'],
        },
      },
      required: ['category', 'domain', 'title', 'summary', 'evidenceMetric', 'severity'],
    },
  };

  const interaction = await withRetry(() =>
    ai.interactions.create({
      model: 'gemini-4-hydrogen',
      system_instruction: `You are a Principal Business Intelligence Strategist.
Generate 6 to 8 high-signal business insights strictly grounded in the computed metrics JSON provided.
Rules:
1. NEVER invent numbers or fabricate metrics. Every single number in "summary" and "evidenceMetric" must come directly from the provided JSON.
2. Cover all four epistemological categories across your insights: "Observed Fact", "Statistical Finding", "Prediction", and "AI Recommendation".
3. Keep titles concise (under 10 words) and summaries crisp (2-3 sentences).`,
      input: `Computed Dataset Telemetry:\n${JSON.stringify(computedContext, null, 2)}`,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema,
      },
      store: false,
      generation_config: { thinking_level: 'low' },
    })
  );

  const rawList = JSON.parse(interaction.output_text?.trim() || '[]') as Array<
    Omit<BusinessInsight, 'id'>
  >;
  return rawList.map((item, idx) => ({
    id: `ins_${Date.now()}_${idx}`,
    ...item,
  }));
}

export async function generateDecisionRecommendations(
  dataset: DatasetMetadata,
  kpis: DashboardKPIs,
  insights: BusinessInsight[]
): Promise<Array<Omit<DecisionActionItem, 'id' | 'datasetId' | 'createdAt' | 'priorityScore' | 'priorityTier' | 'status'>>> {
  const ai = getGeminiClient();
  const schema = {
    type: 'array',
    items: {
      type: 'object',
      properties: {
        problem: { type: 'string' },
        proposedSolution: { type: 'string' },
        impactScore: { type: 'integer' },
        effortScore: { type: 'integer' },
        owner: { type: 'string' },
        actionPlan: { type: 'string' },
        evidenceRef: { type: 'string' },
      },
      required: ['problem', 'proposedSolution', 'impactScore', 'effortScore', 'owner', 'actionPlan', 'evidenceRef'],
    },
  };

  const interaction = await withRetry(() =>
    ai.interactions.create({
      model: 'gemini-4-hydrogen',
      system_instruction: `You are a VP of Product & Business Operations.
Given the computed KPIs and insights, produce 4 realistic, actionable business decisions using an Impact (1-10) vs Effort (1-10) scoring framework.
Never claim speculative ROI as guaranteed actuals—frame impact honestly.`,
      input: JSON.stringify({
        dataset: dataset.name,
        kpis: {
          totalRevenue: kpis.totalRevenue,
          profitMarginPct: kpis.profitMarginPct,
          revenueGrowthPct: kpis.revenueGrowthPct,
          repeatCustomerRatePct: kpis.repeatCustomerRatePct,
          topProducts: kpis.topProducts.slice(0, 3),
          regionalPerformance: kpis.regionalPerformance.slice(0, 3),
        },
        insights: insights.slice(0, 6),
      }),
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema,
      },
      store: false,
      generation_config: { thinking_level: 'low' },
    })
  );

  return JSON.parse(interaction.output_text?.trim() || '[]');
}

export async function generateExecutiveReportContent(
  dataset: DatasetMetadata,
  kpis: DashboardKPIs,
  eda: EDAResult,
  forecast: ForecastResult,
  anomalies: AnomalyDetectionResult,
  insights: BusinessInsight[]
): Promise<ExecutiveReportData> {
  const ai = getGeminiClient();
  const schema = {
    type: 'object',
    properties: {
      executiveSummary: { type: 'string' },
      edaHighlights: { type: 'array', items: { type: 'string' } },
      topTrends: { type: 'array', items: { type: 'string' } },
      forecastSummary: { type: 'string' },
      risks: { type: 'array', items: { type: 'string' } },
      recommendations: { type: 'array', items: { type: 'string' } },
      limitations: { type: 'array', items: { type: 'string' } },
    },
    required: [
      'executiveSummary',
      'edaHighlights',
      'topTrends',
      'forecastSummary',
      'risks',
      'recommendations',
      'limitations',
    ],
  };

  const payload = {
    dataset: {
      name: dataset.name,
      rows: dataset.rowCount,
      columns: dataset.columnCount,
      qualityScore: dataset.qualityScore,
      missingPct: dataset.missingPct,
      duplicates: dataset.duplicateRowCount,
    },
    kpis: {
      totalRevenue: kpis.totalRevenue,
      totalProfit: kpis.totalProfit,
      profitMarginPct: kpis.profitMarginPct,
      totalOrders: kpis.totalOrders,
      averageOrderValue: kpis.averageOrderValue,
      customerCount: kpis.customerCount,
      revenueGrowthPct: kpis.revenueGrowthPct,
      topProducts: kpis.topProducts.slice(0, 4),
      regionalPerformance: kpis.regionalPerformance.slice(0, 4),
    },
    forecast: forecast.eligible
      ? {
          model: forecast.modelName,
          metrics: forecast.metrics,
          nextPeriods: forecast.forecast.slice(0, 3),
        }
      : { eligible: false, reason: forecast.reason },
    anomalies: {
      eligible: anomalies.eligible,
      count: anomalies.anomalyCount,
      ratePct: anomalies.anomalyRatePct,
    },
    insights: insights.slice(0, 6),
    outliersCount: eda.outlierSummary.reduce((acc, o) => acc + o.outlierCount, 0),
  };

  const interaction = await withRetry(() =>
    ai.interactions.create({
      model: 'gemini-4-hydrogen',
      system_instruction: `You are an Executive Business Intelligence Report Author.
Write a crisp, boardroom-ready executive summary, EDA highlights, trend summary, forecast interpretation, risks, recommendations, and honest analytical limitations based strictly on the provided computed JSON.`,
      input: JSON.stringify(payload),
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema,
      },
      store: false,
      generation_config: { thinking_level: 'low' },
    })
  );

  const parsed = JSON.parse(interaction.output_text?.trim() || '{}');

  return {
    dataset,
    generatedAt: new Date().toISOString(),
    executiveSummary: parsed.executiveSummary || '',
    kpis,
    edaHighlights: parsed.edaHighlights || [],
    topTrends: parsed.topTrends || [],
    forecastSummary: parsed.forecastSummary || '',
    risks: parsed.risks || [],
    recommendations: parsed.recommendations || [],
    limitations: parsed.limitations || [],
  };
}
