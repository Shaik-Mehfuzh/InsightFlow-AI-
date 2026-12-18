import type { Database } from 'sql.js';
import { queryAll } from './db.ts';

export interface SqlValidationResult {
  valid: boolean;
  sanitizedSql: string;
  reason: string;
}

const FORBIDDEN_KEYWORDS = [
  'DROP',
  'DELETE',
  'UPDATE',
  'INSERT',
  'ALTER',
  'CREATE',
  'ATTACH',
  'DETACH',
  'PRAGMA',
  'VACUUM',
  'REPLACE',
  'TRUNCATE',
  'EXEC',
  'EXECUTE',
  'MERGE',
  'GRANT',
  'REVOKE',
  'REINDEX',
  'SAVEPOINT',
  'RELEASE',
  'ROLLBACK',
  'COMMIT',
  'BEGIN',
];

const FORBIDDEN_TABLES = [
  'sqlite_master',
  'sqlite_schema',
  'sqlite_temp_master',
  'datasets_registry',
  'query_history',
  'decision_items',
  'insights_cache',
];

export function validateReadOnlySql(
  rawSql: string,
  allowedTableName: string,
  allowedColumns: string[],
  maxRows = 500
): SqlValidationResult {
  if (!rawSql || typeof rawSql !== 'string') {
    return { valid: false, sanitizedSql: '', reason: 'SQL query is empty.' };
  }

  // Strip SQL comments to prevent hidden payloads
  let sql = rawSql
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/--[^\r\n]*/g, ' ')
    .trim();

  // Remove a single trailing semicolon if present
  if (sql.endsWith(';')) {
    sql = sql.slice(0, -1).trim();
  }

  if (!sql) {
    return { valid: false, sanitizedSql: '', reason: 'SQL query is empty after sanitization.' };
  }

  // Block multiple statements (any remaining semicolon outside single quotes)
  const withoutStrings = sql.replace(/'([^']|'')*'/g, "''");
  if (withoutStrings.includes(';')) {
    return {
      valid: false,
      sanitizedSql: '',
      reason: 'Multiple SQL statements are prohibited for security.',
    };
  }

  // Must start with SELECT or WITH
  const upperWithoutStrings = withoutStrings.toUpperCase();
  if (!/^(SELECT|WITH)\b/.test(upperWithoutStrings)) {
    return {
      valid: false,
      sanitizedSql: '',
      reason: 'Only read-only SELECT or WITH CTE queries are permitted.',
    };
  }

  // Check forbidden destructive keywords
  for (const kw of FORBIDDEN_KEYWORDS) {
    const regex = new RegExp(`\\b${kw}\\b`, 'i');
    if (regex.test(withoutStrings)) {
      return {
        valid: false,
        sanitizedSql: '',
        reason: `Forbidden SQL keyword detected: ${kw}. Only read-only analytics queries are allowed.`,
      };
    }
  }

  // Block internal/system tables
  for (const forbiddenTbl of FORBIDDEN_TABLES) {
    const regex = new RegExp(`\\b${forbiddenTbl}\\b`, 'i');
    if (regex.test(withoutStrings)) {
      return {
        valid: false,
        sanitizedSql: '',
        reason: `Access to internal table '${forbiddenTbl}' is prohibited.`,
      };
    }
  }

  // Verify referenced table in FROM / JOIN clauses
  const fromMatches = [...withoutStrings.matchAll(/\b(?:FROM|JOIN)\s+([a-zA-Z_"][a-zA-Z0-9_"]*)/gi)];
  const cteNames = new Set<string>();
  const cteMatches = [...withoutStrings.matchAll(/\bWITH\s+([a-zA-Z_][a-zA-Z0-9_]*)\s+AS\b/gi)];
  for (const m of cteMatches) {
    cteNames.add(m[1].toLowerCase());
  }
  const extraCtes = [...withoutStrings.matchAll(/,\s*([a-zA-Z_][a-zA-Z0-9_]*)\s+AS\s*\(/gi)];
  for (const m of extraCtes) {
    cteNames.add(m[1].toLowerCase());
  }

  if (fromMatches.length === 0) {
    return {
      valid: false,
      sanitizedSql: '',
      reason: `Query must reference the active dataset table '${allowedTableName}'.`,
    };
  }

  for (const match of fromMatches) {
    const tbl = match[1].replace(/^"|"$/g, '').toLowerCase();
    if (tbl !== allowedTableName.toLowerCase() && !cteNames.has(tbl)) {
      return {
        valid: false,
        sanitizedSql: '',
        reason: `Table '${tbl}' is not authorized. Only '${allowedTableName}' may be queried.`,
      };
    }
  }

  // Enforce LIMIT cap
  const limitMatch = upperWithoutStrings.match(/\bLIMIT\s+(\d+)\b/);
  let finalSql = sql;
  if (limitMatch) {
    const requestedLimit = Number(limitMatch[1]);
    if (requestedLimit > maxRows) {
      finalSql = sql.replace(/\bLIMIT\s+\d+\b/i, `LIMIT ${maxRows}`);
    }
  } else {
    finalSql = `${sql} LIMIT ${maxRows}`;
  }

  // Validate column existence gently via SQLite EXPLAIN/PREPARE check happens at execution
  void allowedColumns;

  return {
    valid: true,
    sanitizedSql: finalSql,
    reason: 'Validated read-only SELECT query within row and table bounds.',
  };
}

export function executeValidatedSql(
  db: Database,
  rawSql: string,
  allowedTableName: string,
  allowedColumns: string[],
  maxRows = 500,
  timeoutMs = 3000
): {
  validation: SqlValidationResult;
  columns: string[];
  rows: Record<string, unknown>[];
  executionTimeMs: number;
} {
  const validation = validateReadOnlySql(rawSql, allowedTableName, allowedColumns, maxRows);
  if (!validation.valid) {
    return {
      validation,
      columns: [],
      rows: [],
      executionTimeMs: 0,
    };
  }

  const start = performance.now();
  const rows = queryAll(db, validation.sanitizedSql);
  const elapsed = Number((performance.now() - start).toFixed(2));

  if (elapsed > timeoutMs) {
    return {
      validation: {
        valid: false,
        sanitizedSql: validation.sanitizedSql,
        reason: `Query exceeded ${timeoutMs}ms execution limit (${elapsed}ms).`,
      },
      columns: [],
      rows: [],
      executionTimeMs: elapsed,
    };
  }

  const columns = rows.length > 0 ? Object.keys(rows[0]) : [];
  return {
    validation,
    columns,
    rows,
    executionTimeMs: elapsed,
  };
}
