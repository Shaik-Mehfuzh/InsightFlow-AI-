import * as XLSX from 'xlsx';
import type { Database } from 'sql.js';
import type {
  ColumnKind,
  ColumnProfile,
  DatasetMetadata,
  EDAResult,
  SemanticRole,
} from '../src/types/analytics.ts';
import { persistDb, queryAll, quoteIdent, sanitizeIdentifier } from './db.ts';

export interface ParsedTable {
  headers: string[];
  rows: Record<string, unknown>[];
}

export function parseUploadedBuffer(buffer: Buffer, fileName: string): ParsedTable {
  const ext = fileName.toLowerCase().split('.').pop() || '';
  if (ext === 'csv' || ext === 'tsv' || ext === 'txt') {
    const text = buffer.toString('utf8');
    const wb = XLSX.read(text, { type: 'string', raw: false, cellDates: true });
    const firstSheet = wb.SheetNames[0];
    if (!firstSheet) throw new Error('Empty CSV file');
    const sheet = wb.Sheets[firstSheet];
    const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
      defval: null,
      raw: false,
    });
    const headers = extractHeaders(sheet, json);
    return { headers, rows: json };
  }

  if (ext === 'xlsx' || ext === 'xls') {
    const wb = XLSX.read(buffer, { type: 'buffer', cellDates: true });
    const firstSheet = wb.SheetNames[0];
    if (!firstSheet) throw new Error('Workbook contains no sheets');
    const sheet = wb.Sheets[firstSheet];
    const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
      defval: null,
      raw: false,
    });
    const headers = extractHeaders(sheet, json);
    return { headers, rows: json };
  }

  throw new Error('Unsupported file format. Please upload a .csv or .xlsx/.xls file.');
}

function extractHeaders(sheet: XLSX.WorkSheet, rows: Record<string, unknown>[]): string[] {
  if (rows.length > 0) {
    return Object.keys(rows[0]);
  }
  const range = XLSX.utils.decode_range(sheet['!ref'] || 'A1:A1');
  const headers: string[] = [];
  for (let c = range.s.c; c <= range.e.c; c++) {
    const cell = sheet[XLSX.utils.encode_cell({ r: range.s.r, c })];
    if (cell && cell.v !== undefined) headers.push(String(cell.v));
  }
  return headers;
}

function normalizeCellValue(val: unknown): string | number | null {
  if (val === null || val === undefined) return null;
  if (val instanceof Date) {
    if (Number.isNaN(val.getTime())) return null;
    return val.toISOString().slice(0, 10);
  }
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : null;
  }
  const str = String(val).trim();
  if (str === '' || str.toLowerCase() === 'null' || str.toLowerCase() === 'nan' || str.toLowerCase() === 'n/a' || str === 'NA') {
    return null;
  }
  return str;
}

function parseNumericCandidate(val: unknown): number | null {
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  if (val === null || val === undefined) return null;
  const s = String(val).trim().replace(/[$,%\s]/g, '').replace(/,/g, '');
  if (!s || !/^-?\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function isDateCandidate(val: unknown): boolean {
  if (val instanceof Date) return !Number.isNaN(val.getTime());
  if (typeof val !== 'string') return false;
  const s = val.trim();
  if (s.length < 6 || s.length > 32) return false;
  if (/^\d{4}[-/]\d{1,2}[-/]\d{1,2}/.test(s) || /^\d{1,2}[-/]\d{1,2}[-/]\d{2,4}/.test(s)) {
    const t = Date.parse(s);
    return !Number.isNaN(t);
  }
  return false;
}

function normalizeDateString(val: unknown): string | null {
  if (val === null || val === undefined) return null;
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return val.toISOString().slice(0, 10);
  }
  const s = String(val).trim();
  const isoMatch = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}-${isoMatch[3].padStart(2, '0')}`;
  }
  const t = Date.parse(s);
  if (!Number.isNaN(t)) {
    return new Date(t).toISOString().slice(0, 10);
  }
  return s;
}

function inferSemanticRole(colName: string, kind: ColumnKind, uniqueRatio: number): SemanticRole {
  const n = colName.toLowerCase();
  if (kind === 'datetime' || /(order_date|date|timestamp|created_at|month|period|invoice_date)/.test(n)) {
    return 'date';
  }
  if (/(churn|churned|attrition|is_churn|exited)/.test(n)) return 'churn';
  if (/(customer_id|cust_id|client_id|user_id|account_id)/.test(n)) return 'customer_id';
  if (/(order_id|invoice_id|transaction_id|tx_id)/.test(n)) return 'order_id';
  if (kind === 'numeric') {
    if (/(revenue|sales|total_sales|amount|gmv|mrr|monthly_spend|spend)/.test(n)) return 'revenue';
    if (/(profit|net_income|margin_amount|gross_profit|ebitda)/.test(n)) return 'profit';
    if (/(cost|cogs|expense|shipping_cost)/.test(n)) return 'cost';
    if (/(quantity|qty|units|volume)/.test(n)) return 'quantity';
  }
  if (kind === 'categorical' || kind === 'identifier') {
    if (/(region|country|state|city|territory|market|location|warehouse)/.test(n)) return 'region';
    if (/(product|item|sku|plan_tier|plan|service)/.test(n)) return 'product';
    if (/(category|department|dept|vertical|line)/.test(n)) return 'category';
    if (/(segment|tier|customer_type|channel|contract_type)/.test(n)) return 'segment';
    if (uniqueRatio > 0.9 && /(id|code|key)$/.test(n)) return 'order_id';
  }
  return 'none';
}

function computeQuantile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

export function ingestAndProfileDataset(
  db: Database,
  params: {
    id: string;
    name: string;
    fileName: string;
    fileType: 'csv' | 'xlsx' | 'sample';
    parsed: ParsedTable;
  }
): DatasetMetadata {
  const { id, name, fileName, fileType, parsed } = params;
  if (parsed.headers.length === 0 || parsed.rows.length === 0) {
    throw new Error('Dataset must contain at least one column and one row.');
  }

  // Deduplicate sanitized column names
  const usedNames = new Set<string>();
  const columnMap = parsed.headers.map((orig) => {
    let base = sanitizeIdentifier(orig);
    let candidate = base;
    let idx = 2;
    while (usedNames.has(candidate)) {
      candidate = `${base}_${idx++}`;
    }
    usedNames.add(candidate);
    return { originalName: orig, sqlName: candidate };
  });

  // Normalize rows and detect duplicates
  const seenRowHashes = new Set<string>();
  let duplicateRowCount = 0;
  const cleanedRows: Record<string, string | number | null>[] = [];

  for (const rawRow of parsed.rows) {
    const cleanRow: Record<string, string | number | null> = {};
    const hashParts: string[] = [];
    for (const col of columnMap) {
      const val = normalizeCellValue(rawRow[col.originalName]);
      cleanRow[col.sqlName] = val;
      hashParts.push(val === null ? '\u0000' : String(val));
    }
    const rowHash = hashParts.join('\u0001');
    if (seenRowHashes.has(rowHash)) {
      duplicateRowCount++;
    } else {
      seenRowHashes.add(rowHash);
    }
    cleanedRows.push(cleanRow);
  }

  const rowCount = cleanedRows.length;
  const columnCount = columnMap.length;

  // Profile each column
  const columns: ColumnProfile[] = [];
  let totalMissingCells = 0;

  for (const col of columnMap) {
    const values = cleanedRows.map((r) => r[col.sqlName]);
    const nonNull = values.filter((v): v is string | number => v !== null);
    const missingCount = rowCount - nonNull.length;
    totalMissingCells += missingCount;
    const missingPct = rowCount > 0 ? Number(((missingCount / rowCount) * 100).toFixed(2)) : 0;

    const uniqueSet = new Set(nonNull.map((v) => String(v)));
    const uniqueCount = uniqueSet.size;
    const uniqueRatio = nonNull.length > 0 ? uniqueCount / nonNull.length : 0;

    // Determine kind
    const numericVals: number[] = [];
    let dateHits = 0;
    let boolHits = 0;

    for (const v of nonNull) {
      const num = parseNumericCandidate(v);
      if (num !== null) numericVals.push(num);
      if (isDateCandidate(v)) dateHits++;
      if (typeof v === 'string' && /^(true|false|yes|no)$/i.test(v)) boolHits++;
    }

    let kind: ColumnKind = 'categorical';
    let sqlType: 'REAL' | 'INTEGER' | 'TEXT' = 'TEXT';

    if (nonNull.length > 0) {
      if (dateHits / nonNull.length >= 0.8) {
        kind = 'datetime';
        sqlType = 'TEXT';
      } else if (numericVals.length / nonNull.length >= 0.85) {
        const allInts = numericVals.every((n) => Number.isInteger(n));
        if (uniqueRatio > 0.96 && /(id|code|zip|phone)/i.test(col.sqlName)) {
          kind = 'identifier';
        } else {
          kind = 'numeric';
        }
        sqlType = allInts ? 'INTEGER' : 'REAL';
      } else if (boolHits / nonNull.length >= 0.9 && uniqueCount <= 2) {
        kind = 'boolean';
        sqlType = 'TEXT';
      } else if (uniqueRatio > 0.9 && nonNull.length > 25 && /(id|key|email|uuid)/i.test(col.sqlName)) {
        kind = 'identifier';
        sqlType = 'TEXT';
      } else {
        kind = 'categorical';
        sqlType = 'TEXT';
      }
    }

    const semanticRole = inferSemanticRole(col.sqlName, kind, uniqueRatio);

    const profile: ColumnProfile = {
      name: col.sqlName,
      originalName: col.originalName,
      kind,
      sqlType,
      semanticRole,
      nonNullCount: nonNull.length,
      missingCount,
      missingPct,
      uniqueCount,
      sampleValues: nonNull.slice(0, 5),
    };

    if (kind === 'numeric' && numericVals.length > 0) {
      const sorted = [...numericVals].sort((a, b) => a - b);
      const n = sorted.length;
      const sum = sorted.reduce((acc, v) => acc + v, 0);
      const mean = sum / n;
      const variance =
        n > 1 ? sorted.reduce((acc, v) => acc + (v - mean) ** 2, 0) / (n - 1) : 0;
      const std = Math.sqrt(variance);
      const q25 = computeQuantile(sorted, 0.25);
      const median = computeQuantile(sorted, 0.5);
      const q75 = computeQuantile(sorted, 0.75);
      const iqr = q75 - q25;
      const lowerFence = q25 - 1.5 * iqr;
      const upperFence = q75 + 1.5 * iqr;
      const outlierCount = sorted.filter((v) => v < lowerFence || v > upperFence).length;

      let skewness = 0;
      if (std > 0 && n > 2) {
        const m3 = sorted.reduce((acc, v) => acc + ((v - mean) / std) ** 3, 0) / n;
        skewness = Number(m3.toFixed(3));
      }

      profile.min = Number(sorted[0].toFixed(4));
      profile.max = Number(sorted[n - 1].toFixed(4));
      profile.mean = Number(mean.toFixed(4));
      profile.median = Number(median.toFixed(4));
      profile.std = Number(std.toFixed(4));
      profile.q25 = Number(q25.toFixed(4));
      profile.q75 = Number(q75.toFixed(4));
      profile.iqr = Number(iqr.toFixed(4));
      profile.skewness = skewness;
      profile.outlierCount = outlierCount;
    } else if (kind === 'categorical' || kind === 'boolean' || kind === 'datetime') {
      const counts = new Map<string, number>();
      for (const v of nonNull) {
        const k = kind === 'datetime' ? normalizeDateString(v) || String(v) : String(v);
        counts.set(k, (counts.get(k) || 0) + 1);
      }
      const topValues = Array.from(counts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([value, count]) => ({
          value,
          count,
          pct: nonNull.length > 0 ? Number(((count / nonNull.length) * 100).toFixed(2)) : 0,
        }));
      profile.topValues = topValues;
    }

    columns.push(profile);
  }

  const totalCells = rowCount * columnCount;
  const missingPct = totalCells > 0 ? Number(((totalMissingCells / totalCells) * 100).toFixed(2)) : 0;
  const duplicatePct = rowCount > 0 ? (duplicateRowCount / rowCount) * 100 : 0;
  const qualityScore = Number(
    Math.max(0, Math.min(100, 100 - missingPct * 1.4 - duplicatePct * 0.8)).toFixed(1)
  );

  const tableName = `ds_${sanitizeIdentifier(id)}`;
  const createdAt = new Date().toISOString();

  // Create SQLite table and insert rows inside a transaction
  const colDefs = columns.map((c) => `${quoteIdent(c.name)} ${c.sqlType}`).join(', ');
  db.run(`DROP TABLE IF EXISTS ${quoteIdent(tableName)}`);
  db.run(`CREATE TABLE ${quoteIdent(tableName)} (${colDefs})`);

  const placeholders = columns.map(() => '?').join(', ');
  const insertSql = `INSERT INTO ${quoteIdent(tableName)} (${columns
    .map((c) => quoteIdent(c.name))
    .join(', ')}) VALUES (${placeholders})`;

  db.run('BEGIN TRANSACTION');
  const stmt = db.prepare(insertSql);
  try {
    for (const row of cleanedRows) {
      const bound: (string | number | null)[] = columns.map((c) => {
        const rawVal = row[c.name];
        if (rawVal === null) return null;
        if (c.sqlType === 'INTEGER' || c.sqlType === 'REAL') {
          const parsedNum = parseNumericCandidate(rawVal);
          return parsedNum !== null ? parsedNum : null;
        }
        if (c.kind === 'datetime') {
          return normalizeDateString(rawVal);
        }
        return String(rawVal);
      });
      stmt.run(bound);
    }
    db.run('COMMIT');
  } catch (err) {
    db.run('ROLLBACK');
    throw err;
  } finally {
    stmt.free();
  }

  const metadata: DatasetMetadata = {
    id,
    name,
    tableName,
    fileName,
    fileType,
    rowCount,
    columnCount,
    duplicateRowCount,
    totalMissingCells,
    missingPct,
    qualityScore,
    createdAt,
    columns,
  };

  db.run(
    `INSERT OR REPLACE INTO datasets_registry (
      id, name, table_name, file_name, file_type, row_count, column_count,
      duplicate_row_count, total_missing_cells, missing_pct, quality_score,
      columns_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      metadata.id,
      metadata.name,
      metadata.tableName,
      metadata.fileName,
      metadata.fileType,
      metadata.rowCount,
      metadata.columnCount,
      metadata.duplicateRowCount,
      metadata.totalMissingCells,
      metadata.missingPct,
      metadata.qualityScore,
      JSON.stringify(metadata.columns),
      metadata.createdAt,
    ]
  );

  persistDb();
  return metadata;
}

export function listDatasets(db: Database): DatasetMetadata[] {
  const rows = queryAll(
    db,
    `SELECT * FROM datasets_registry ORDER BY datetime(created_at) DESC`
  );
  return rows.map((r) => ({
    id: String(r.id),
    name: String(r.name),
    tableName: String(r.table_name),
    fileName: String(r.file_name),
    fileType: String(r.file_type) as 'csv' | 'xlsx' | 'sample',
    rowCount: Number(r.row_count),
    columnCount: Number(r.column_count),
    duplicateRowCount: Number(r.duplicate_row_count),
    totalMissingCells: Number(r.total_missing_cells),
    missingPct: Number(r.missing_pct),
    qualityScore: Number(r.quality_score),
    columns: JSON.parse(String(r.columns_json)) as ColumnProfile[],
    createdAt: String(r.created_at),
  }));
}

export function getDatasetById(db: Database, id: string): DatasetMetadata | null {
  const rows = queryAll(db, `SELECT * FROM datasets_registry WHERE id = ?`, [id]);
  if (rows.length === 0) return null;
  const r = rows[0];
  return {
    id: String(r.id),
    name: String(r.name),
    tableName: String(r.table_name),
    fileName: String(r.file_name),
    fileType: String(r.file_type) as 'csv' | 'xlsx' | 'sample',
    rowCount: Number(r.row_count),
    columnCount: Number(r.column_count),
    duplicateRowCount: Number(r.duplicate_row_count),
    totalMissingCells: Number(r.total_missing_cells),
    missingPct: Number(r.missing_pct),
    qualityScore: Number(r.quality_score),
    columns: JSON.parse(String(r.columns_json)) as ColumnProfile[],
    createdAt: String(r.created_at),
  };
}

export function deleteDatasetById(db: Database, id: string): void {
  const ds = getDatasetById(db, id);
  if (!ds) return;
  db.run(`DROP TABLE IF EXISTS ${quoteIdent(ds.tableName)}`);
  db.run(`DELETE FROM datasets_registry WHERE id = ?`, [id]);
  db.run(`DELETE FROM query_history WHERE dataset_id = ?`, [id]);
  db.run(`DELETE FROM decision_items WHERE dataset_id = ?`, [id]);
  db.run(`DELETE FROM insights_cache WHERE dataset_id = ?`, [id]);
  persistDb();
}

export function computeEDA(db: Database, dataset: DatasetMetadata): EDAResult {
  const rows = queryAll(db, `SELECT * FROM ${quoteIdent(dataset.tableName)}`);
  const numericCols = dataset.columns.filter((c) => c.kind === 'numeric');
  const categoricalCols = dataset.columns.filter(
    (c) => c.kind === 'categorical' || c.kind === 'boolean'
  );

  // Histograms (up to 6 numeric columns, 10 bins each)
  const histograms = numericCols.slice(0, 6).map((col) => {
    const vals = rows
      .map((r) => r[col.name])
      .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
    if (vals.length === 0) return { column: col.name, bins: [] };
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const binCount = min === max ? 1 : 10;
    const width = min === max ? 1 : (max - min) / binCount;
    const bins = Array.from({ length: binCount }, (_, i) => {
      const bMin = min + i * width;
      const bMax = i === binCount - 1 ? max : min + (i + 1) * width;
      return {
        label: `${formatCompactNum(bMin)}–${formatCompactNum(bMax)}`,
        count: 0,
        min: Number(bMin.toFixed(2)),
        max: Number(bMax.toFixed(2)),
      };
    });
    for (const v of vals) {
      const idx =
        min === max
          ? 0
          : Math.min(binCount - 1, Math.floor((v - min) / width));
      bins[idx].count++;
    }
    return { column: col.name, bins };
  });

  // Categorical distributions
  const categoricalDistributions = categoricalCols.slice(0, 6).map((col) => ({
    column: col.name,
    categories: (col.topValues || []).map((tv) => ({
      name: tv.value,
      count: tv.count,
      pct: tv.pct,
    })),
  }));

  // Pearson correlation matrix
  const corrCols = numericCols.slice(0, 8);
  const matrix: number[][] = corrCols.map(() => corrCols.map(() => 0));
  for (let i = 0; i < corrCols.length; i++) {
    matrix[i][i] = 1;
    for (let j = i + 1; j < corrCols.length; j++) {
      const pairs: Array<[number, number]> = [];
      for (const r of rows) {
        const x = r[corrCols[i].name];
        const y = r[corrCols[j].name];
        if (typeof x === 'number' && typeof y === 'number') {
          pairs.push([x, y]);
        }
      }
      const rVal = pearsonCorr(pairs);
      matrix[i][j] = rVal;
      matrix[j][i] = rVal;
    }
  }

  // Outlier summary
  const outlierSummary = numericCols.map((col) => {
    const q25 = col.q25 ?? 0;
    const q75 = col.q75 ?? 0;
    const iqr = col.iqr ?? 0;
    const lowerFence = Number((q25 - 1.5 * iqr).toFixed(2));
    const upperFence = Number((q75 + 1.5 * iqr).toFixed(2));
    const vals = rows
      .map((r) => r[col.name])
      .filter((v): v is number => typeof v === 'number');
    const outliers = vals.filter((v) => v < lowerFence || v > upperFence);
    return {
      column: col.name,
      outlierCount: outliers.length,
      lowerFence,
      upperFence,
      minOutlier: outliers.length > 0 ? Number(Math.min(...outliers).toFixed(2)) : undefined,
      maxOutlier: outliers.length > 0 ? Number(Math.max(...outliers).toFixed(2)) : undefined,
    };
  });

  // Missing analysis
  const missingAnalysis = dataset.columns.map((c) => ({
    column: c.name,
    missingCount: c.missingCount,
    missingPct: c.missingPct,
  }));

  // Time trend if date column exists
  const dateCol =
    dataset.columns.find((c) => c.semanticRole === 'date') ||
    dataset.columns.find((c) => c.kind === 'datetime');
  const metricCol =
    dataset.columns.find((c) => c.semanticRole === 'revenue') ||
    dataset.columns.find((c) => c.semanticRole === 'profit') ||
    numericCols[0];

  let timePoints: Array<{ period: string; value: number; count: number }> = [];
  if (dateCol && metricCol) {
    const agg = queryAll(
      db,
      `SELECT substr(${quoteIdent(dateCol.name)}, 1, 7) AS period,
              SUM(COALESCE(${quoteIdent(metricCol.name)}, 0)) AS total_val,
              COUNT(*) AS cnt
       FROM ${quoteIdent(dataset.tableName)}
       WHERE ${quoteIdent(dateCol.name)} IS NOT NULL
       GROUP BY substr(${quoteIdent(dateCol.name)}, 1, 7)
       ORDER BY period ASC`
    );
    timePoints = agg.map((r) => ({
      period: String(r.period),
      value: Number(Number(r.total_val).toFixed(2)),
      count: Number(r.cnt),
    }));
  }

  return {
    datasetId: dataset.id,
    summaryStats: dataset.columns,
    histograms,
    categoricalDistributions,
    correlationMatrix: {
      columns: corrCols.map((c) => c.name),
      matrix,
    },
    outlierSummary,
    missingAnalysis,
    timeTrend: {
      dateColumn: dateCol ? dateCol.name : null,
      metricColumn: metricCol ? metricCol.name : null,
      points: timePoints,
    },
  };
}

function pearsonCorr(pairs: Array<[number, number]>): number {
  const n = pairs.length;
  if (n < 3) return 0;
  let sumX = 0;
  let sumY = 0;
  for (const [x, y] of pairs) {
    sumX += x;
    sumY += y;
  }
  const meanX = sumX / n;
  const meanY = sumY / n;
  let num = 0;
  let denX = 0;
  let denY = 0;
  for (const [x, y] of pairs) {
    const dx = x - meanX;
    const dy = y - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }
  const denom = Math.sqrt(denX * denY);
  if (denom === 0) return 0;
  return Number((num / denom).toFixed(3));
}

function formatCompactNum(n: number): string {
  if (Math.abs(n) >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (Math.abs(n) >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  if (Number.isInteger(n)) return String(n);
  return n.toFixed(1);
}
