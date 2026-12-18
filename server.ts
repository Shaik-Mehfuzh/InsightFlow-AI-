import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { getDb, persistDb, queryAll, quoteIdent } from './server/db.ts';
import {
  generateAIBusinessInsights,
  generateDecisionRecommendations,
  generateExecutiveReportContent,
  runNaturalLanguageAnalyst,
} from './server/geminiAgent.ts';
import { computeDashboardKPIs } from './server/kpiEngine.ts';
import {
  runAnomalyDetection,
  runChurnPrediction,
  runCustomerSegmentation,
  runSalesForecasting,
} from './server/mlEngine.ts';
import {
  computeEDA,
  deleteDatasetById,
  getDatasetById,
  ingestAndProfileDataset,
  listDatasets,
  parseUploadedBuffer,
} from './server/profiler.ts';
import { ensureDefaultSampleLoaded, loadNamedSampleDataset } from './server/sampleDatasets.ts';
import { executeValidatedSql } from './server/sqlValidator.ts';
import type { BusinessInsight, DecisionActionItem } from './src/types/analytics.ts';

const PORT = Number(process.env.PORT || 3000);
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 }, // 25MB max
});

function computePriority(impact: number, effort: number): {
  priorityScore: number;
  priorityTier: DecisionActionItem['priorityTier'];
} {
  const priorityScore = Number((impact / Math.max(1, effort)).toFixed(2));
  let priorityTier: DecisionActionItem['priorityTier'] = 'Fill-In';
  if (impact >= 7 && effort <= 5) priorityTier = 'Quick Win';
  else if (impact >= 7 && effort > 5) priorityTier = 'Major Project';
  else if (impact < 7 && effort <= 5) priorityTier = 'Fill-In';
  else priorityTier = 'Reconsider';
  return { priorityScore, priorityTier };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '4mb' }));

  const db = await getDb();
  ensureDefaultSampleLoaded(db);

  // Health
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'InsightFlow AI', timestamp: new Date().toISOString() });
  });

  // List datasets
  app.get('/api/datasets', async (_req, res) => {
    try {
      const database = await getDb();
      const datasets = listDatasets(database);
      res.json({ datasets });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to list datasets' });
    }
  });

  // Upload CSV / Excel
  app.post('/api/datasets/upload', upload.single('file'), async (req, res) => {
    try {
      if (!req.file) {
        res.status(400).json({ error: 'No file uploaded. Please select a .csv or .xlsx file.' });
        return;
      }
      const database = await getDb();
      const fileName = req.file.originalname;
      const ext = fileName.toLowerCase().split('.').pop();
      const fileType = ext === 'xlsx' || ext === 'xls' ? 'xlsx' : 'csv';
      const parsed = parseUploadedBuffer(req.file.buffer, fileName);
      const customName =
        (typeof req.body?.name === 'string' && req.body.name.trim()) ||
        fileName.replace(/\.(csv|xlsx|xls)$/i, '');
      const id = `ds_${Date.now()}`;
      const dataset = ingestAndProfileDataset(database, {
        id,
        name: customName,
        fileName,
        fileType,
        parsed,
      });
      res.status(201).json({ dataset });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Dataset upload failed' });
    }
  });

  // Load sample dataset
  app.post('/api/datasets/sample', async (req, res) => {
    try {
      const sampleKey = req.body?.sampleKey === 'churn' ? 'churn' : 'retail';
      const database = await getDb();
      const dataset = loadNamedSampleDataset(database, sampleKey);
      res.json({ dataset });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load sample dataset' });
    }
  });

  // Delete dataset
  app.delete('/api/datasets/:id', async (req, res) => {
    try {
      const database = await getDb();
      deleteDatasetById(database, req.params.id);
      res.json({ deleted: true });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to delete dataset' });
    }
  });

  // Dataset preview
  app.get('/api/datasets/:id/preview', async (req, res) => {
    try {
      const database = await getDb();
      const dataset = getDatasetById(database, req.params.id);
      if (!dataset) {
        res.status(404).json({ error: 'Dataset not found' });
        return;
      }
      const limit = Math.min(200, Math.max(1, Number(req.query.limit || 50)));
      const offset = Math.max(0, Number(req.query.offset || 0));
      const rows = queryAll(
        database,
        `SELECT * FROM ${quoteIdent(dataset.tableName)} LIMIT ? OFFSET ?`,
        [limit, offset]
      );
      res.json({ dataset, rows, totalRows: dataset.rowCount });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Preview failed' });
    }
  });

  // Automated EDA
  app.get('/api/datasets/:id/eda', async (req, res) => {
    try {
      const database = await getDb();
      const dataset = getDatasetById(database, req.params.id);
      if (!dataset) {
        res.status(404).json({ error: 'Dataset not found' });
        return;
      }
      const eda = computeEDA(database, dataset);
      res.json(eda);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'EDA computation failed' });
    }
  });

  // Custom chart builder
  app.post('/api/datasets/:id/custom-chart', async (req, res) => {
    try {
      const database = await getDb();
      const dataset = getDatasetById(database, req.params.id);
      if (!dataset) {
        res.status(404).json({ error: 'Dataset not found' });
        return;
      }
      const { xCol, yCol, agg = 'sum' } = req.body as {
        xCol: string;
        yCol: string;
        agg?: 'sum' | 'avg' | 'count' | 'raw';
      };
      const validCols = new Set(dataset.columns.map((c) => c.name));
      if (!validCols.has(xCol) || !validCols.has(yCol)) {
        res.status(400).json({ error: 'Invalid column selection' });
        return;
      }
      if (agg === 'raw') {
        const rows = queryAll(
          database,
          `SELECT ${quoteIdent(xCol)} AS x, ${quoteIdent(yCol)} AS y FROM ${quoteIdent(dataset.tableName)}
           WHERE ${quoteIdent(xCol)} IS NOT NULL AND ${quoteIdent(yCol)} IS NOT NULL LIMIT 300`
        );
        res.json({ points: rows });
        return;
      }
      const fn = agg === 'avg' ? 'AVG' : agg === 'count' ? 'COUNT' : 'SUM';
      const rows = queryAll(
        database,
        `SELECT ${quoteIdent(xCol)} AS x, ${fn}(COALESCE(${quoteIdent(yCol)}, 0)) AS y
         FROM ${quoteIdent(dataset.tableName)}
         WHERE ${quoteIdent(xCol)} IS NOT NULL
         GROUP BY ${quoteIdent(xCol)}
         ORDER BY y DESC
         LIMIT 30`
      );
      res.json({
        points: rows.map((r) => ({ x: r.x, y: Number(Number(r.y || 0).toFixed(2)) })),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Custom chart failed' });
    }
  });

  // BI Dashboard KPIs
  app.get('/api/datasets/:id/kpis', async (req, res) => {
    try {
      const database = await getDb();
      const dataset = getDatasetById(database, req.params.id);
      if (!dataset) {
        res.status(404).json({ error: 'Dataset not found' });
        return;
      }
      const filters = {
        startDate: typeof req.query.startDate === 'string' ? req.query.startDate : undefined,
        endDate: typeof req.query.endDate === 'string' ? req.query.endDate : undefined,
        region: typeof req.query.region === 'string' ? req.query.region : undefined,
        product: typeof req.query.product === 'string' ? req.query.product : undefined,
        category: typeof req.query.category === 'string' ? req.query.category : undefined,
        segment: typeof req.query.segment === 'string' ? req.query.segment : undefined,
      };
      const kpis = computeDashboardKPIs(database, dataset, filters);
      res.json(kpis);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'KPI computation failed' });
    }
  });

  // Ask Your Data (NL-to-SQL via Gemini)
  app.post('/api/datasets/:id/ask', async (req, res) => {
    try {
      const database = await getDb();
      const dataset = getDatasetById(database, req.params.id);
      if (!dataset) {
        res.status(404).json({ error: 'Dataset not found' });
        return;
      }
      const question = String(req.body?.question || '').trim();
      if (!question) {
        res.status(400).json({ error: 'Please enter a business question.' });
        return;
      }

      const result = await runNaturalLanguageAnalyst(database, dataset, question);
      const id = `q_${Date.now()}`;
      const createdAt = new Date().toISOString();

      database.run(
        `INSERT INTO query_history (
          id, dataset_id, question, sql_query, validation_status, validation_notes,
          execution_time_ms, row_count, columns_json, rows_json, explanation, chart_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          dataset.id,
          question,
          result.sql,
          result.validationStatus,
          result.validationNotes,
          result.executionTimeMs,
          result.rowCount,
          JSON.stringify(result.columns),
          JSON.stringify(result.rows.slice(0, 100)),
          result.explanation,
          JSON.stringify(result.chartRecommendation),
          createdAt,
        ]
      );
      persistDb();

      res.json({
        id,
        datasetId: dataset.id,
        question,
        ...result,
        createdAt,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Natural language query failed';
      res.status(500).json({ error: message });
    }
  });

  // Direct read-only SQL execution
  app.post('/api/datasets/:id/sql', async (req, res) => {
    try {
      const database = await getDb();
      const dataset = getDatasetById(database, req.params.id);
      if (!dataset) {
        res.status(404).json({ error: 'Dataset not found' });
        return;
      }
      const sql = String(req.body?.sql || '');
      const allowedCols = dataset.columns.map((c) => c.name);
      const exec = executeValidatedSql(database, sql, dataset.tableName, allowedCols, 200, 3000);
      if (!exec.validation.valid) {
        res.status(400).json({ error: exec.validation.reason, validation: exec.validation });
        return;
      }
      res.json(exec);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'SQL execution failed' });
    }
  });

  // Query history
  app.get('/api/datasets/:id/queries', async (req, res) => {
    try {
      const database = await getDb();
      const rows = queryAll(
        database,
        `SELECT * FROM query_history WHERE dataset_id = ? ORDER BY datetime(created_at) DESC LIMIT 30`,
        [req.params.id]
      );
      const queries = rows.map((r) => ({
        id: String(r.id),
        datasetId: String(r.dataset_id),
        question: String(r.question),
        sql: String(r.sql_query),
        validationStatus: String(r.validation_status),
        validationNotes: String(r.validation_notes),
        executionTimeMs: Number(r.execution_time_ms),
        rowCount: Number(r.row_count),
        columns: JSON.parse(String(r.columns_json)),
        rows: JSON.parse(String(r.rows_json)),
        explanation: String(r.explanation),
        chartRecommendation: JSON.parse(String(r.chart_json)),
        createdAt: String(r.created_at),
      }));
      res.json({ queries });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load query history' });
    }
  });

  // Insights
  app.get('/api/datasets/:id/insights', async (req, res) => {
    try {
      const database = await getDb();
      const rows = queryAll(database, `SELECT * FROM insights_cache WHERE dataset_id = ?`, [
        req.params.id,
      ]);
      if (rows.length === 0) {
        res.json({ insights: [], updatedAt: null });
        return;
      }
      res.json({
        insights: JSON.parse(String(rows[0].insights_json)) as BusinessInsight[],
        updatedAt: String(rows[0].updated_at),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load insights' });
    }
  });

  app.post('/api/datasets/:id/insights/generate', async (req, res) => {
    try {
      const database = await getDb();
      const dataset = getDatasetById(database, req.params.id);
      if (!dataset) {
        res.status(404).json({ error: 'Dataset not found' });
        return;
      }
      const kpis = computeDashboardKPIs(database, dataset);
      const eda = computeEDA(database, dataset);
      const anomalies = runAnomalyDetection(database, dataset);
      const insights = await generateAIBusinessInsights(dataset, kpis, eda, anomalies);
      const updatedAt = new Date().toISOString();

      database.run(
        `INSERT OR REPLACE INTO insights_cache (dataset_id, insights_json, updated_at) VALUES (?, ?, ?)`,
        [dataset.id, JSON.stringify(insights), updatedAt]
      );
      persistDb();
      res.json({ insights, updatedAt });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to generate insights' });
    }
  });

  // ML: Sales Forecasting
  app.get('/api/datasets/:id/ml/forecast', async (req, res) => {
    try {
      const database = await getDb();
      const dataset = getDatasetById(database, req.params.id);
      if (!dataset) {
        res.status(404).json({ error: 'Dataset not found' });
        return;
      }
      const horizon = Math.min(12, Math.max(1, Number(req.query.horizon || 6)));
      const target = typeof req.query.target === 'string' ? req.query.target : undefined;
      const result = runSalesForecasting(database, dataset, horizon, target);
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Forecasting failed' });
    }
  });

  // ML: Customer Churn
  app.get('/api/datasets/:id/ml/churn', async (req, res) => {
    try {
      const database = await getDb();
      const dataset = getDatasetById(database, req.params.id);
      if (!dataset) {
        res.status(404).json({ error: 'Dataset not found' });
        return;
      }
      const result = runChurnPrediction(database, dataset);
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Churn modeling failed' });
    }
  });

  // ML: Customer Segmentation
  app.get('/api/datasets/:id/ml/segmentation', async (req, res) => {
    try {
      const database = await getDb();
      const dataset = getDatasetById(database, req.params.id);
      if (!dataset) {
        res.status(404).json({ error: 'Dataset not found' });
        return;
      }
      const k = Math.min(6, Math.max(2, Number(req.query.k || 4)));
      const result = runCustomerSegmentation(database, dataset, k);
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Segmentation failed' });
    }
  });

  // ML: Anomaly Detection
  app.get('/api/datasets/:id/ml/anomalies', async (req, res) => {
    try {
      const database = await getDb();
      const dataset = getDatasetById(database, req.params.id);
      if (!dataset) {
        res.status(404).json({ error: 'Dataset not found' });
        return;
      }
      const metric = typeof req.query.metric === 'string' ? req.query.metric : undefined;
      const z = Math.min(4.0, Math.max(1.5, Number(req.query.z || 2.2)));
      const result = runAnomalyDetection(database, dataset, metric, z);
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Anomaly detection failed' });
    }
  });

  // Product Management Decision Workspace
  app.get('/api/datasets/:id/decisions', async (req, res) => {
    try {
      const database = await getDb();
      const rows = queryAll(
        database,
        `SELECT * FROM decision_items WHERE dataset_id = ? ORDER BY priority_score DESC, datetime(created_at) DESC`,
        [req.params.id]
      );
      const decisions: DecisionActionItem[] = rows.map((r) => ({
        id: String(r.id),
        datasetId: String(r.dataset_id),
        problem: String(r.problem),
        proposedSolution: String(r.proposed_solution),
        impactScore: Number(r.impact_score),
        effortScore: Number(r.effort_score),
        priorityScore: Number(r.priority_score),
        priorityTier: String(r.priority_tier) as DecisionActionItem['priorityTier'],
        owner: String(r.owner),
        status: String(r.status) as DecisionActionItem['status'],
        actionPlan: String(r.action_plan),
        evidenceRef: String(r.evidence_ref),
        createdAt: String(r.created_at),
      }));
      res.json({ decisions });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to list decisions' });
    }
  });

  app.post('/api/datasets/:id/decisions', async (req, res) => {
    try {
      const database = await getDb();
      const {
        problem,
        proposedSolution,
        impactScore = 7,
        effortScore = 4,
        owner = 'Product & Analytics',
        actionPlan = '',
        evidenceRef = 'Manual entry',
      } = req.body;
      if (!problem || !proposedSolution) {
        res.status(400).json({ error: 'Problem and proposed solution are required.' });
        return;
      }
      const imp = Math.min(10, Math.max(1, Number(impactScore)));
      const eff = Math.min(10, Math.max(1, Number(effortScore)));
      const { priorityScore, priorityTier } = computePriority(imp, eff);
      const id = `dec_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
      const createdAt = new Date().toISOString();

      database.run(
        `INSERT INTO decision_items (
          id, dataset_id, problem, proposed_solution, impact_score, effort_score,
          priority_score, priority_tier, owner, status, action_plan, evidence_ref, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          req.params.id,
          String(problem),
          String(proposedSolution),
          imp,
          eff,
          priorityScore,
          priorityTier,
          String(owner),
          'Proposed',
          String(actionPlan),
          String(evidenceRef),
          createdAt,
        ]
      );
      persistDb();
      res.status(201).json({
        decision: {
          id,
          datasetId: req.params.id,
          problem,
          proposedSolution,
          impactScore: imp,
          effortScore: eff,
          priorityScore,
          priorityTier,
          owner,
          status: 'Proposed',
          actionPlan,
          evidenceRef,
          createdAt,
        },
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to create decision' });
    }
  });

  app.post('/api/datasets/:id/decisions/suggest', async (req, res) => {
    try {
      const database = await getDb();
      const dataset = getDatasetById(database, req.params.id);
      if (!dataset) {
        res.status(404).json({ error: 'Dataset not found' });
        return;
      }
      const kpis = computeDashboardKPIs(database, dataset);
      const cacheRows = queryAll(database, `SELECT * FROM insights_cache WHERE dataset_id = ?`, [
        dataset.id,
      ]);
      const insights =
        cacheRows.length > 0
          ? (JSON.parse(String(cacheRows[0].insights_json)) as BusinessInsight[])
          : [];

      const suggestions = await generateDecisionRecommendations(dataset, kpis, insights);
      const inserted: DecisionActionItem[] = [];
      for (const s of suggestions) {
        const imp = Math.min(10, Math.max(1, Number(s.impactScore)));
        const eff = Math.min(10, Math.max(1, Number(s.effortScore)));
        const { priorityScore, priorityTier } = computePriority(imp, eff);
        const id = `dec_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
        const createdAt = new Date().toISOString();
        database.run(
          `INSERT INTO decision_items (
            id, dataset_id, problem, proposed_solution, impact_score, effort_score,
            priority_score, priority_tier, owner, status, action_plan, evidence_ref, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            id,
            dataset.id,
            s.problem,
            s.proposedSolution,
            imp,
            eff,
            priorityScore,
            priorityTier,
            s.owner,
            'Proposed',
            s.actionPlan,
            s.evidenceRef,
            createdAt,
          ]
        );
        inserted.push({
          id,
          datasetId: dataset.id,
          problem: s.problem,
          proposedSolution: s.proposedSolution,
          impactScore: imp,
          effortScore: eff,
          priorityScore,
          priorityTier,
          owner: s.owner,
          status: 'Proposed',
          actionPlan: s.actionPlan,
          evidenceRef: s.evidenceRef,
          createdAt,
        });
      }
      persistDb();
      res.json({ decisions: inserted });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to suggest decisions' });
    }
  });

  app.patch('/api/decisions/:decisionId', async (req, res) => {
    try {
      const database = await getDb();
      const rows = queryAll(database, `SELECT * FROM decision_items WHERE id = ?`, [
        req.params.decisionId,
      ]);
      if (rows.length === 0) {
        res.status(404).json({ error: 'Decision item not found' });
        return;
      }
      const existing = rows[0];
      const status = String(req.body?.status || existing.status);
      const imp = Math.min(10, Math.max(1, Number(req.body?.impactScore ?? existing.impact_score)));
      const eff = Math.min(10, Math.max(1, Number(req.body?.effortScore ?? existing.effort_score)));
      const { priorityScore, priorityTier } = computePriority(imp, eff);

      database.run(
        `UPDATE decision_items SET status = ?, impact_score = ?, effort_score = ?, priority_score = ?, priority_tier = ? WHERE id = ?`,
        [status, imp, eff, priorityScore, priorityTier, req.params.decisionId]
      );
      persistDb();
      res.json({ updated: true, status, impactScore: imp, effortScore: eff, priorityScore, priorityTier });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Update failed' });
    }
  });

  app.delete('/api/decisions/:decisionId', async (req, res) => {
    try {
      const database = await getDb();
      database.run(`DELETE FROM decision_items WHERE id = ?`, [req.params.decisionId]);
      persistDb();
      res.json({ deleted: true });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Delete failed' });
    }
  });

  // Executive Business Report Generator
  app.post('/api/datasets/:id/report', async (req, res) => {
    try {
      const database = await getDb();
      const dataset = getDatasetById(database, req.params.id);
      if (!dataset) {
        res.status(404).json({ error: 'Dataset not found' });
        return;
      }
      const kpis = computeDashboardKPIs(database, dataset);
      const eda = computeEDA(database, dataset);
      const forecast = runSalesForecasting(database, dataset, 6);
      const anomalies = runAnomalyDetection(database, dataset);
      const cacheRows = queryAll(database, `SELECT * FROM insights_cache WHERE dataset_id = ?`, [
        dataset.id,
      ]);
      const insights =
        cacheRows.length > 0
          ? (JSON.parse(String(cacheRows[0].insights_json)) as BusinessInsight[])
          : [];
      const report = await generateExecutiveReportContent(
        dataset,
        kpis,
        eda,
        forecast,
        anomalies,
        insights
      );
      res.json({ report });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Report generation failed' });
    }
  });

  // Vite / Static Middleware
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`InsightFlow AI server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});
