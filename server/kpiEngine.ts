import type { Database } from 'sql.js';
import type { BIFilters, DashboardKPIs, DatasetMetadata } from '../src/types/analytics.ts';
import { queryAll, quoteIdent } from './db.ts';

function pickColumn(dataset: DatasetMetadata, role: string, fallbackRegex?: RegExp): string | null {
  const byRole = dataset.columns.find((c) => c.semanticRole === role);
  if (byRole) return byRole.name;
  if (fallbackRegex) {
    const byRegex = dataset.columns.find((c) => fallbackRegex.test(c.name));
    if (byRegex) return byRegex.name;
  }
  return null;
}

export function computeDashboardKPIs(
  db: Database,
  dataset: DatasetMetadata,
  filters: BIFilters = {}
): DashboardKPIs {
  const tbl = quoteIdent(dataset.tableName);
  const revenueCol = pickColumn(dataset, 'revenue', /revenue|sales|amount|spend|price/);
  const profitCol = pickColumn(dataset, 'profit', /profit|margin|income/);
  const orderCol = pickColumn(dataset, 'order_id', /order|invoice|tx/);
  const customerCol = pickColumn(dataset, 'customer_id', /customer|client|user|account/);
  const dateCol = pickColumn(dataset, 'date', /date|month|period/);
  const regionCol = pickColumn(dataset, 'region', /region|country|market|warehouse/);
  const productCol = pickColumn(dataset, 'product', /product|item|plan|sku/);
  const categoryCol = pickColumn(dataset, 'category', /category|dept|vertical/);
  const segmentCol = pickColumn(dataset, 'segment', /segment|tier|contract|channel/);

  // Filter options (from unfiltered dataset)
  const distinctVals = (col: string | null): string[] => {
    if (!col) return [];
    const rows = queryAll(
      db,
      `SELECT DISTINCT ${quoteIdent(col)} AS val FROM ${tbl} WHERE ${quoteIdent(col)} IS NOT NULL ORDER BY val ASC LIMIT 50`
    );
    return rows.map((r) => String(r.val));
  };

  let minDate: string | null = null;
  let maxDate: string | null = null;
  if (dateCol) {
    const rangeRows = queryAll(
      db,
      `SELECT MIN(${quoteIdent(dateCol)}) AS min_d, MAX(${quoteIdent(dateCol)}) AS max_d FROM ${tbl} WHERE ${quoteIdent(dateCol)} IS NOT NULL`
    );
    if (rangeRows.length > 0 && rangeRows[0].min_d) {
      minDate = String(rangeRows[0].min_d);
      maxDate = String(rangeRows[0].max_d);
    }
  }

  // Build parameterized WHERE clause
  const clauses: string[] = [];
  const params: (string | number | null)[] = [];
  if (dateCol && filters.startDate) {
    clauses.push(`${quoteIdent(dateCol)} >= ?`);
    params.push(filters.startDate);
  }
  if (dateCol && filters.endDate) {
    clauses.push(`${quoteIdent(dateCol)} <= ?`);
    params.push(filters.endDate);
  }
  if (regionCol && filters.region && filters.region !== 'ALL') {
    clauses.push(`${quoteIdent(regionCol)} = ?`);
    params.push(filters.region);
  }
  if (productCol && filters.product && filters.product !== 'ALL') {
    clauses.push(`${quoteIdent(productCol)} = ?`);
    params.push(filters.product);
  }
  if (categoryCol && filters.category && filters.category !== 'ALL') {
    clauses.push(`${quoteIdent(categoryCol)} = ?`);
    params.push(filters.category);
  }
  if (segmentCol && filters.segment && filters.segment !== 'ALL') {
    clauses.push(`${quoteIdent(segmentCol)} = ?`);
    params.push(filters.segment);
  }

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';

  const revExpr = revenueCol ? `SUM(COALESCE(${quoteIdent(revenueCol)}, 0))` : 'NULL';
  const profExpr = profitCol ? `SUM(COALESCE(${quoteIdent(profitCol)}, 0))` : 'NULL';
  const ordExpr = orderCol ? `COUNT(DISTINCT ${quoteIdent(orderCol)})` : 'COUNT(*)';
  const custExpr = customerCol ? `COUNT(DISTINCT ${quoteIdent(customerCol)})` : 'NULL';

  const summaryRows = queryAll(
    db,
    `SELECT ${revExpr} AS total_rev, ${profExpr} AS total_prof, ${ordExpr} AS total_ord, ${custExpr} AS total_cust FROM ${tbl} ${whereSql}`,
    params
  );

  const s = summaryRows[0] || {};
  const totalRevenue = s.total_rev !== null && s.total_rev !== undefined ? Number(Number(s.total_rev).toFixed(2)) : null;
  const totalProfit = s.total_prof !== null && s.total_prof !== undefined ? Number(Number(s.total_prof).toFixed(2)) : null;
  const totalOrders = Number(s.total_ord || 0);
  const customerCount = s.total_cust !== null && s.total_cust !== undefined ? Number(s.total_cust) : null;

  const profitMarginPct =
    totalRevenue !== null && totalRevenue > 0 && totalProfit !== null
      ? Number(((totalProfit / totalRevenue) * 100).toFixed(2))
      : null;

  const averageOrderValue =
    totalRevenue !== null && totalOrders > 0
      ? Number((totalRevenue / totalOrders).toFixed(2))
      : null;

  // Repeat customer rate
  let repeatCustomerRatePct: number | null = null;
  if (customerCol && customerCount && customerCount > 0) {
    const repeatWhere = whereSql
      ? `${whereSql} AND ${quoteIdent(customerCol)} IS NOT NULL`
      : `WHERE ${quoteIdent(customerCol)} IS NOT NULL`;
    const repeatRows = queryAll(
      db,
      `SELECT COUNT(*) AS repeat_cnt FROM (
        SELECT ${quoteIdent(customerCol)} FROM ${tbl} ${repeatWhere}
        GROUP BY ${quoteIdent(customerCol)} HAVING COUNT(*) > 1
      )`,
      params
    );
    const repeatCnt = Number(repeatRows[0]?.repeat_cnt || 0);
    repeatCustomerRatePct = Number(((repeatCnt / customerCount) * 100).toFixed(1));
  }

  // Monthly performance & growth
  let monthlyPerformance: Array<{ period: string; revenue: number; profit: number; orders: number }> = [];
  let revenueGrowthPct: number | null = null;
  if (dateCol) {
    const dateWhere = whereSql
      ? `${whereSql} AND ${quoteIdent(dateCol)} IS NOT NULL`
      : `WHERE ${quoteIdent(dateCol)} IS NOT NULL`;
    const mRev = revenueCol ? `SUM(COALESCE(${quoteIdent(revenueCol)}, 0))` : 'COUNT(*)';
    const mProf = profitCol ? `SUM(COALESCE(${quoteIdent(profitCol)}, 0))` : '0';
    const mRows = queryAll(
      db,
      `SELECT substr(${quoteIdent(dateCol)}, 1, 7) AS period,
              ${mRev} AS rev,
              ${mProf} AS prof,
              COUNT(*) AS orders
       FROM ${tbl} ${dateWhere}
       GROUP BY substr(${quoteIdent(dateCol)}, 1, 7)
       ORDER BY period ASC`,
      params
    );
    monthlyPerformance = mRows.map((r) => ({
      period: String(r.period),
      revenue: Number(Number(r.rev || 0).toFixed(2)),
      profit: Number(Number(r.prof || 0).toFixed(2)),
      orders: Number(r.orders || 0),
    }));

    if (monthlyPerformance.length >= 2) {
      const prev = monthlyPerformance[monthlyPerformance.length - 2].revenue;
      const curr = monthlyPerformance[monthlyPerformance.length - 1].revenue;
      if (prev > 0) {
        revenueGrowthPct = Number((((curr - prev) / prev) * 100).toFixed(2));
      }
    }
  }

  // Top products
  let topProducts: Array<{ name: string; revenue: number; profit: number; orders: number }> = [];
  if (productCol) {
    const pWhere = whereSql
      ? `${whereSql} AND ${quoteIdent(productCol)} IS NOT NULL`
      : `WHERE ${quoteIdent(productCol)} IS NOT NULL`;
    const pRev = revenueCol ? `SUM(COALESCE(${quoteIdent(revenueCol)}, 0))` : 'COUNT(*)';
    const pProf = profitCol ? `SUM(COALESCE(${quoteIdent(profitCol)}, 0))` : '0';
    const pRows = queryAll(
      db,
      `SELECT ${quoteIdent(productCol)} AS name, ${pRev} AS rev, ${pProf} AS prof, COUNT(*) AS orders
       FROM ${tbl} ${pWhere}
       GROUP BY ${quoteIdent(productCol)}
       ORDER BY rev DESC
       LIMIT 8`,
      params
    );
    topProducts = pRows.map((r) => ({
      name: String(r.name),
      revenue: Number(Number(r.rev || 0).toFixed(2)),
      profit: Number(Number(r.prof || 0).toFixed(2)),
      orders: Number(r.orders || 0),
    }));
  }

  // Regional performance
  let regionalPerformance: Array<{ region: string; revenue: number; profit: number; orders: number }> = [];
  if (regionCol) {
    const rWhere = whereSql
      ? `${whereSql} AND ${quoteIdent(regionCol)} IS NOT NULL`
      : `WHERE ${quoteIdent(regionCol)} IS NOT NULL`;
    const rRev = revenueCol ? `SUM(COALESCE(${quoteIdent(revenueCol)}, 0))` : 'COUNT(*)';
    const rProf = profitCol ? `SUM(COALESCE(${quoteIdent(profitCol)}, 0))` : '0';
    const rRows = queryAll(
      db,
      `SELECT ${quoteIdent(regionCol)} AS region, ${rRev} AS rev, ${rProf} AS prof, COUNT(*) AS orders
       FROM ${tbl} ${rWhere}
       GROUP BY ${quoteIdent(regionCol)}
       ORDER BY rev DESC
       LIMIT 10`,
      params
    );
    regionalPerformance = rRows.map((r) => ({
      region: String(r.region),
      revenue: Number(Number(r.rev || 0).toFixed(2)),
      profit: Number(Number(r.prof || 0).toFixed(2)),
      orders: Number(r.orders || 0),
    }));
  }

  // Segment breakdown
  let segmentBreakdown: Array<{ segment: string; revenue: number; customers: number; orders: number }> = [];
  if (segmentCol) {
    const sWhere = whereSql
      ? `${whereSql} AND ${quoteIdent(segmentCol)} IS NOT NULL`
      : `WHERE ${quoteIdent(segmentCol)} IS NOT NULL`;
    const sRev = revenueCol ? `SUM(COALESCE(${quoteIdent(revenueCol)}, 0))` : 'COUNT(*)';
    const sCust = customerCol ? `COUNT(DISTINCT ${quoteIdent(customerCol)})` : 'COUNT(*)';
    const sRows = queryAll(
      db,
      `SELECT ${quoteIdent(segmentCol)} AS segment, ${sRev} AS rev, ${sCust} AS cust, COUNT(*) AS orders
       FROM ${tbl} ${sWhere}
       GROUP BY ${quoteIdent(segmentCol)}
       ORDER BY rev DESC
       LIMIT 10`,
      params
    );
    segmentBreakdown = sRows.map((r) => ({
      segment: String(r.segment),
      revenue: Number(Number(r.rev || 0).toFixed(2)),
      customers: Number(r.cust || 0),
      orders: Number(r.orders || 0),
    }));
  }

  return {
    datasetId: dataset.id,
    roleMapping: {
      revenue: revenueCol,
      profit: profitCol,
      orderId: orderCol,
      customerId: customerCol,
      date: dateCol,
      region: regionCol,
      product: productCol,
      category: categoryCol,
      segment: segmentCol,
    },
    totalRevenue,
    totalProfit,
    profitMarginPct,
    totalOrders,
    averageOrderValue,
    customerCount,
    repeatCustomerRatePct,
    revenueGrowthPct,
    topProducts,
    regionalPerformance,
    monthlyPerformance,
    segmentBreakdown,
    filterOptions: {
      regions: distinctVals(regionCol),
      products: distinctVals(productCol),
      categories: distinctVals(categoryCol),
      segments: distinctVals(segmentCol),
      minDate,
      maxDate,
    },
  };
}
