import fs from 'fs';
import path from 'path';
import initSqlJs, { Database, SqlJsStatic } from 'sql.js';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'insightflow.sqlite');

let SQL: SqlJsStatic | null = null;
let dbInstance: Database | null = null;

export async function getDb(): Promise<Database> {
  if (dbInstance) return dbInstance;

  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  SQL = await initSqlJs({
    locateFile: (file: string) =>
      path.resolve(process.cwd(), 'node_modules/sql.js/dist', file),
  });

  if (fs.existsSync(DB_PATH)) {
    const buffer = fs.readFileSync(DB_PATH);
    dbInstance = new SQL.Database(buffer);
  } else {
    dbInstance = new SQL.Database();
  }

  initMetadataTables(dbInstance);
  persistDb();
  return dbInstance;
}

function initMetadataTables(db: Database): void {
  db.run(`
    CREATE TABLE IF NOT EXISTS datasets_registry (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      table_name TEXT NOT NULL UNIQUE,
      file_name TEXT NOT NULL,
      file_type TEXT NOT NULL,
      row_count INTEGER NOT NULL,
      column_count INTEGER NOT NULL,
      duplicate_row_count INTEGER NOT NULL,
      total_missing_cells INTEGER NOT NULL,
      missing_pct REAL NOT NULL,
      quality_score REAL NOT NULL,
      columns_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS query_history (
      id TEXT PRIMARY KEY,
      dataset_id TEXT NOT NULL,
      question TEXT NOT NULL,
      sql_query TEXT NOT NULL,
      validation_status TEXT NOT NULL,
      validation_notes TEXT NOT NULL,
      execution_time_ms REAL NOT NULL,
      row_count INTEGER NOT NULL,
      columns_json TEXT NOT NULL,
      rows_json TEXT NOT NULL,
      explanation TEXT NOT NULL,
      chart_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS decision_items (
      id TEXT PRIMARY KEY,
      dataset_id TEXT NOT NULL,
      problem TEXT NOT NULL,
      proposed_solution TEXT NOT NULL,
      impact_score INTEGER NOT NULL,
      effort_score INTEGER NOT NULL,
      priority_score REAL NOT NULL,
      priority_tier TEXT NOT NULL,
      owner TEXT NOT NULL,
      status TEXT NOT NULL,
      action_plan TEXT NOT NULL,
      evidence_ref TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS insights_cache (
      dataset_id TEXT PRIMARY KEY,
      insights_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);
}

export function persistDb(): void {
  if (!dbInstance) return;
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const binary = dbInstance.export();
  fs.writeFileSync(DB_PATH, Buffer.from(binary));
}

export function queryAll(db: Database, sql: string, params: (string | number | null)[] = []): Record<string, unknown>[] {
  const stmt = db.prepare(sql);
  if (params.length > 0) {
    stmt.bind(params);
  }
  const rows: Record<string, unknown>[] = [];
  while (stmt.step()) {
    rows.push(stmt.getAsObject() as Record<string, unknown>);
  }
  stmt.free();
  return rows;
}

export function sanitizeIdentifier(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!cleaned) return 'col';
  if (/^[0-9]/.test(cleaned)) return `c_${cleaned}`;
  return cleaned;
}

export function quoteIdent(ident: string): string {
  return `"${ident.replace(/"/g, '""')}"`;
}
