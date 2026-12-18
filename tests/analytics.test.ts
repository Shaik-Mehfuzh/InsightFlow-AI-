import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import initSqlJs from 'sql.js';
import * as XLSX from 'xlsx';
import { computeDashboardKPIs } from '../server/kpiEngine.ts';
import {
  runAnomalyDetection,
  runChurnPrediction,
  runCustomerSegmentation,
  runSalesForecasting,
} from '../server/mlEngine.ts';
import { computeEDA, ingestAndProfileDataset, parseUploadedBuffer } from '../server/profiler.ts';
import { generateSampleCsvFiles } from '../server/sampleDatasets.ts';
import { executeValidatedSql, validateReadOnlySql } from '../server/sqlValidator.ts';

async function createTestDb() {
  const SQL = await initSqlJs({
    locateFile: (file: string) =>
      path.resolve(process.cwd(), 'node_modules/sql.js/dist', file),
  });
  const db = new SQL.Database();
  db.run(`
    CREATE TABLE IF NOT EXISTS datasets_registry (
      id TEXT PRIMARY KEY, name TEXT, table_name TEXT, file_name TEXT,
      file_type TEXT, row_count INTEGER, column_count INTEGER,
      duplicate_row_count INTEGER, total_missing_cells INTEGER,
      missing_pct REAL, quality_score REAL, columns_json TEXT, created_at TEXT
    );
  `);
  return db;
}

describe('InsightFlow AI Core Analytics & Security Suite', () => {
  it('parses CSV and XLSX buffers accurately and profiles missingness/duplicates', async () => {
    const csv = [
      'Order ID,Order Date,Region,Product,Customer ID,Revenue,Profit',
      'O1,2025-01-05,North America,Widget A,C1,1000,400',
      'O2,2025-02-10,Europe,Widget B,C2,2500,900',
      'O2,2025-02-10,Europe,Widget B,C2,2500,900',
      'O3,2025-03-12,,Widget A,C1,1500,550',
    ].join('\n');

    const parsedCsv = parseUploadedBuffer(Buffer.from(csv, 'utf8'), 'test.csv');
    assert.equal(parsedCsv.rows.length, 4);
    assert.equal(parsedCsv.headers.length, 7);

    // Build an in-memory XLSX buffer and verify Excel parser
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(parsedCsv.rows);
    XLSX.utils.book_append_sheet(wb, ws, 'Orders');
    const xlsxBuf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
    const parsedXlsx = parseUploadedBuffer(xlsxBuf, 'test.xlsx');
    assert.equal(parsedXlsx.rows.length, 4);

    const db = await createTestDb();
    const meta = ingestAndProfileDataset(db, {
      id: 'unit_test_1',
      name: 'Unit Test Dataset',
      fileName: 'test.csv',
      fileType: 'csv',
      parsed: parsedCsv,
    });

    assert.equal(meta.rowCount, 4);
    assert.equal(meta.duplicateRowCount, 1);
    assert.equal(meta.totalMissingCells, 1);
    assert.ok(meta.qualityScore >= 70 && meta.qualityScore < 100);
    const revCol = meta.columns.find((c) => c.name === 'revenue');
    assert.equal(revCol?.kind, 'numeric');
    assert.equal(revCol?.semanticRole, 'revenue');
  });

  it('enforces strict read-only SQL validation and blocks destructive queries', async () => {
    const tbl = 'ds_sample_retail_2025';
    const cols = ['order_id', 'product', 'revenue'];

    const blockedQueries = [
      `DROP TABLE ${tbl}`,
      `DELETE FROM ${tbl}`,
      `UPDATE ${tbl} SET revenue = 0`,
      `INSERT INTO ${tbl} VALUES ('1', 'x', 10)`,
      `SELECT * FROM ${tbl}; DROP TABLE ${tbl}`,
      `SELECT * FROM sqlite_master`,
      `SELECT * FROM datasets_registry`,
      `PRAGMA table_info(${tbl})`,
    ];

    for (const bad of blockedQueries) {
      const res = validateReadOnlySql(bad, tbl, cols);
      assert.equal(res.valid, false, `Expected SQL to be rejected: ${bad}`);
    }

    const good = validateReadOnlySql(
      `SELECT product, SUM(revenue) AS total_rev FROM ${tbl} GROUP BY product ORDER BY total_rev DESC`,
      tbl,
      cols,
      100
    );
    assert.equal(good.valid, true);
    assert.match(good.sanitizedSql, /LIMIT 100$/);
  });

  it('computes real KPIs, EDA, Forecasting, Segmentation, and Anomalies on sample retail data', async () => {
    generateSampleCsvFiles();
    const retailCsv = fs.readFileSync(
      path.resolve(process.cwd(), 'sample_data/global_retail_sales_2025.csv')
    );
    const parsed = parseUploadedBuffer(retailCsv, 'global_retail_sales_2025.csv');
    const db = await createTestDb();
    const meta = ingestAndProfileDataset(db, {
      id: 'sample_retail_test',
      name: 'Global Retail Sales 2025',
      fileName: 'global_retail_sales_2025.csv',
      fileType: 'sample',
      parsed,
    });

    // KPIs
    const kpis = computeDashboardKPIs(db, meta);
    assert.equal(kpis.totalOrders, 1200);
    assert.ok((kpis.totalRevenue || 0) > 100000);
    assert.ok(kpis.topProducts.length > 0);
    assert.ok(kpis.regionalPerformance.length === 4);

    // Filtered KPIs
    const naKpis = computeDashboardKPIs(db, meta, { region: 'North America' });
    assert.ok(naKpis.totalOrders < kpis.totalOrders);
    assert.ok((naKpis.totalRevenue || 0) < (kpis.totalRevenue || 0));

    // Read-only SQL Execution
    const exec = executeValidatedSql(
      db,
      `SELECT region, COUNT(*) AS cnt FROM ${meta.tableName} GROUP BY region`,
      meta.tableName,
      meta.columns.map((c) => c.name)
    );
    assert.equal(exec.validation.valid, true);
    assert.equal(exec.rows.length, 4);

    // EDA
    const eda = computeEDA(db, meta);
    assert.ok(eda.histograms.length > 0);
    assert.ok(eda.correlationMatrix.columns.length >= 3);

    // Sales Forecasting
    const forecast = runSalesForecasting(db, meta, 6);
    assert.equal(forecast.eligible, true);
    assert.equal(forecast.forecast.length, 6);
    assert.ok(forecast.metrics.r2 >= 0);

    // Customer Segmentation
    const seg = runCustomerSegmentation(db, meta, 4);
    assert.equal(seg.eligible, true);
    assert.equal(seg.segments.length, 4);
    assert.ok(seg.silhouetteScore > 0);

    // Anomaly Detection
    const anomalies = runAnomalyDetection(db, meta, 'revenue', 2.2);
    assert.equal(anomalies.eligible, true);
    assert.ok(anomalies.anomalyCount > 0);

    // Churn Prediction should honestly report ineligible on Retail dataset (no churn label)
    const churnOnRetail = runChurnPrediction(db, meta);
    assert.equal(churnOnRetail.eligible, false);
  });

  it('trains Logistic Regression churn model on SaaS Customer Churn dataset', async () => {
    generateSampleCsvFiles();
    const churnCsv = fs.readFileSync(
      path.resolve(process.cwd(), 'sample_data/saas_customer_churn_2025.csv')
    );
    const parsed = parseUploadedBuffer(churnCsv, 'saas_customer_churn_2025.csv');
    const db = await createTestDb();
    const meta = ingestAndProfileDataset(db, {
      id: 'sample_churn_test',
      name: 'SaaS Customer Churn 2025',
      fileName: 'saas_customer_churn_2025.csv',
      fileType: 'sample',
      parsed,
    });

    const churn = runChurnPrediction(db, meta);
    assert.equal(churn.eligible, true);
    assert.ok(churn.metrics.accuracy > 55);
    assert.ok(churn.metrics.rocAuc > 0.6);
    assert.ok(churn.featureImportance.length >= 3);
    assert.ok(churn.highRiskEntities.length > 0);
  });
});
