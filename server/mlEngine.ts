import type { Database } from 'sql.js';
import type {
  AnomalyDetectionResult,
  ChurnPredictionResult,
  DatasetMetadata,
  ForecastResult,
  SegmentationResult,
} from '../src/types/analytics.ts';
import { queryAll, quoteIdent } from './db.ts';

// A. SALES FORECASTING (OLS Linear Trend + Seasonal Decomposition + Prediction Intervals)
export function runSalesForecasting(
  db: Database,
  dataset: DatasetMetadata,
  horizon = 6,
  targetColumnOverride?: string
): ForecastResult {
  const dateCol =
    dataset.columns.find((c) => c.semanticRole === 'date') ||
    dataset.columns.find((c) => c.kind === 'datetime');

  const targetCol =
    (targetColumnOverride
      ? dataset.columns.find((c) => c.name === targetColumnOverride && c.kind === 'numeric')
      : undefined) ||
    dataset.columns.find((c) => c.semanticRole === 'revenue') ||
    dataset.columns.find((c) => c.semanticRole === 'profit') ||
    dataset.columns.find((c) => c.kind === 'numeric');

  if (!dateCol || !targetCol) {
    return {
      eligible: false,
      reason:
        'Sales forecasting requires at least one date/time column and one numeric revenue/sales metric.',
      modelName: 'Seasonal Trend Linear Regression',
      horizonPeriods: horizon,
      metrics: { rmse: 0, mae: 0, mape: 0, r2: 0 },
      historical: [],
      forecast: [],
    };
  }

  const rows = queryAll(
    db,
    `SELECT substr(${quoteIdent(dateCol.name)}, 1, 7) AS period,
            SUM(COALESCE(${quoteIdent(targetCol.name)}, 0)) AS val
     FROM ${quoteIdent(dataset.tableName)}
     WHERE ${quoteIdent(dateCol.name)} IS NOT NULL AND ${quoteIdent(targetCol.name)} IS NOT NULL
     GROUP BY substr(${quoteIdent(dateCol.name)}, 1, 7)
     ORDER BY period ASC`
  );

  const series = rows
    .filter((r) => /^\d{4}-\d{2}$/.test(String(r.period)))
    .map((r) => ({ period: String(r.period), actual: Number(r.val) }));

  if (series.length < 6) {
    return {
      eligible: false,
      reason: `At least 6 distinct monthly periods are required for reliable time-series forecasting (found ${series.length}).`,
      dateColumn: dateCol.name,
      targetColumn: targetCol.name,
      modelName: 'Seasonal Trend Linear Regression',
      horizonPeriods: horizon,
      metrics: { rmse: 0, mae: 0, mape: 0, r2: 0 },
      historical: [],
      forecast: [],
    };
  }

  const n = series.length;
  const xVals = series.map((_, i) => i);
  const yVals = series.map((s) => s.actual);

  const meanX = xVals.reduce((a, b) => a + b, 0) / n;
  const meanY = yVals.reduce((a, b) => a + b, 0) / n;

  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (xVals[i] - meanX) * (yVals[i] - meanY);
    den += (xVals[i] - meanX) ** 2;
  }
  const slope = den > 0 ? num / den : 0;
  const intercept = meanY - slope * meanX;

  // Estimate additive/multiplicative month-of-year seasonal factors if >= 12 months
  const monthResiduals = new Map<number, number[]>();
  for (let i = 0; i < n; i++) {
    const trendVal = Math.max(1e-6, intercept + slope * i);
    const monthNum = Number(series[i].period.slice(5, 7));
    const ratio = series[i].actual / trendVal;
    const arr = monthResiduals.get(monthNum) || [];
    arr.push(ratio);
    monthResiduals.set(monthNum, arr);
  }

  const seasonalFactor = (monthNum: number): number => {
    if (n < 12) return 1;
    const arr = monthResiduals.get(monthNum);
    if (!arr || arr.length === 0) return 1;
    const avg = arr.reduce((a, b) => a + b, 0) / arr.length;
    return Math.max(0.5, Math.min(1.8, avg));
  };

  const fittedVals: number[] = [];
  const residuals: number[] = [];
  for (let i = 0; i < n; i++) {
    const monthNum = Number(series[i].period.slice(5, 7));
    const trend = intercept + slope * i;
    const fitted = Math.max(0, trend * seasonalFactor(monthNum));
    fittedVals.push(fitted);
    residuals.push(series[i].actual - fitted);
  }

  // Metrics: RMSE, MAE, MAPE, R2
  const mse = residuals.reduce((acc, e) => acc + e * e, 0) / n;
  const rmse = Math.sqrt(mse);
  const mae = residuals.reduce((acc, e) => acc + Math.abs(e), 0) / n;
  const mapeVals = series.map((s, i) =>
    Math.abs(s.actual) > 1e-6 ? Math.abs(residuals[i] / s.actual) * 100 : 0
  );
  const mape = mapeVals.reduce((a, b) => a + b, 0) / n;
  const ssTot = yVals.reduce((acc, y) => acc + (y - meanY) ** 2, 0);
  const ssRes = residuals.reduce((acc, e) => acc + e * e, 0);
  const r2 = ssTot > 0 ? Math.max(0, 1 - ssRes / ssTot) : 0;

  const stdErr = n > 2 ? Math.sqrt(ssRes / (n - 2)) : rmse;

  const historical = series.map((s, i) => ({
    period: s.period,
    actual: Number(s.actual.toFixed(2)),
    fitted: Number(fittedVals[i].toFixed(2)),
  }));

  // Forecast future periods
  const lastPeriod = series[n - 1].period;
  let [yr, mo] = lastPeriod.split('-').map(Number);

  const forecast: ForecastResult['forecast'] = [];
  for (let h = 1; h <= horizon; h++) {
    mo++;
    if (mo > 12) {
      mo = 1;
      yr++;
    }
    const periodLabel = `${yr}-${String(mo).padStart(2, '0')}`;
    const idx = n - 1 + h;
    const basePred = Math.max(0, (intercept + slope * idx) * seasonalFactor(mo));
    const seH =
      stdErr * Math.sqrt(1 + 1 / n + ((idx - meanX) ** 2) / Math.max(1, den));
    const margin80 = 1.2816 * seH;
    const margin95 = 1.96 * seH;

    forecast.push({
      period: periodLabel,
      predicted: Number(basePred.toFixed(2)),
      lower80: Number(Math.max(0, basePred - margin80).toFixed(2)),
      upper80: Number((basePred + margin80).toFixed(2)),
      lower95: Number(Math.max(0, basePred - margin95).toFixed(2)),
      upper95: Number((basePred + margin95).toFixed(2)),
    });
  }

  return {
    eligible: true,
    dateColumn: dateCol.name,
    targetColumn: targetCol.name,
    modelName:
      n >= 12 ? 'OLS Trend + Seasonal Decomposition' : 'OLS Linear Trend Regression',
    horizonPeriods: horizon,
    metrics: {
      rmse: Number(rmse.toFixed(2)),
      mae: Number(mae.toFixed(2)),
      mape: Number(mape.toFixed(2)),
      r2: Number(r2.toFixed(4)),
    },
    historical,
    forecast,
  };
}

// B. CUSTOMER CHURN PREDICTION (L2 Logistic Regression with 80/20 Split & ROC-AUC)
export function runChurnPrediction(
  db: Database,
  dataset: DatasetMetadata
): ChurnPredictionResult {
  const churnCol = dataset.columns.find((c) => c.semanticRole === 'churn');
  if (!churnCol) {
    return {
      eligible: false,
      reason:
        'Churn prediction requires a binary churn/attrition target column (e.g., Churned: 0/1 or Yes/No). This dataset does not contain a labeled churn column. Try loading the built-in "SaaS Customer Churn 2025" sample dataset.',
      modelName: 'Logistic Regression (L2 Regularized)',
      sampleSize: dataset.rowCount,
      churnRatePct: 0,
      metrics: { accuracy: 0, precision: 0, recall: 0, f1Score: 0, rocAuc: 0 },
      confusionMatrix: { tp: 0, fp: 0, tn: 0, fn: 0 },
      featureImportance: [],
      highRiskEntities: [],
    };
  }

  const numericFeatures = dataset.columns.filter(
    (c) => c.kind === 'numeric' && c.name !== churnCol.name && c.semanticRole !== 'order_id'
  );
  if (numericFeatures.length < 2) {
    return {
      eligible: false,
      reason:
        'Churn classification requires at least 2 numeric predictor features alongside the churn target column.',
      targetColumn: churnCol.name,
      modelName: 'Logistic Regression (L2 Regularized)',
      sampleSize: dataset.rowCount,
      churnRatePct: 0,
      metrics: { accuracy: 0, precision: 0, recall: 0, f1Score: 0, rocAuc: 0 },
      confusionMatrix: { tp: 0, fp: 0, tn: 0, fn: 0 },
      featureImportance: [],
      highRiskEntities: [],
    };
  }

  const idCol =
    dataset.columns.find((c) => c.semanticRole === 'customer_id') ||
    dataset.columns.find((c) => c.kind === 'identifier') ||
    dataset.columns[0];

  const rows = queryAll(db, `SELECT * FROM ${quoteIdent(dataset.tableName)}`);
  const parseTarget = (v: unknown): number | null => {
    if (v === 1 || v === '1' || String(v).toLowerCase() === 'yes' || String(v).toLowerCase() === 'true') return 1;
    if (v === 0 || v === '0' || String(v).toLowerCase() === 'no' || String(v).toLowerCase() === 'false') return 0;
    return null;
  };

  interface SampleRow {
    id: string;
    x: number[];
    y: number;
  }

  const samples: SampleRow[] = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const y = parseTarget(r[churnCol.name]);
    if (y === null) continue;
    const x: number[] = [];
    let valid = true;
    for (const f of numericFeatures) {
      const val = r[f.name];
      if (typeof val !== 'number' || !Number.isFinite(val)) {
        valid = false;
        break;
      }
      x.push(val);
    }
    if (valid) {
      samples.push({
        id: String(r[idCol.name] ?? `ROW-${i + 1}`),
        x,
        y,
      });
    }
  }

  const positives = samples.filter((s) => s.y === 1).length;
  const negatives = samples.length - positives;
  if (samples.length < 40 || positives < 5 || negatives < 5) {
    return {
      eligible: false,
      reason: `Insufficient labeled rows or class balance for reliable churn modeling (total=${samples.length}, churned=${positives}, retained=${negatives}).`,
      targetColumn: churnCol.name,
      modelName: 'Logistic Regression (L2 Regularized)',
      sampleSize: samples.length,
      churnRatePct: 0,
      metrics: { accuracy: 0, precision: 0, recall: 0, f1Score: 0, rocAuc: 0 },
      confusionMatrix: { tp: 0, fp: 0, tn: 0, fn: 0 },
      featureImportance: [],
      highRiskEntities: [],
    };
  }

  // Standardize features
  const d = numericFeatures.length;
  const means = new Array<number>(d).fill(0);
  const stds = new Array<number>(d).fill(1);
  for (let j = 0; j < d; j++) {
    const vals = samples.map((s) => s.x[j]);
    const m = vals.reduce((a, b) => a + b, 0) / vals.length;
    const sd = Math.sqrt(vals.reduce((a, v) => a + (v - m) ** 2, 0) / vals.length) || 1;
    means[j] = m;
    stds[j] = sd;
  }

  const normSamples = samples.map((s) => ({
    ...s,
    xn: s.x.map((v, j) => (v - means[j]) / stds[j]),
  }));

  // Deterministic 80/20 split (every 5th sample in test set)
  const trainSet = normSamples.filter((_, idx) => idx % 5 !== 0);
  const testSet = normSamples.filter((_, idx) => idx % 5 === 0);

  // Train Logistic Regression via Gradient Descent
  const weights = new Array<number>(d).fill(0);
  let bias = 0;
  const lr = 0.15;
  const l2 = 0.01;
  const epochs = 400;

  const sigmoid = (z: number): number => 1 / (1 + Math.exp(-Math.max(-25, Math.min(25, z))));

  for (let epoch = 0; epoch < epochs; epoch++) {
    const gradW = new Array<number>(d).fill(0);
    let gradB = 0;
    for (const s of trainSet) {
      let z = bias;
      for (let j = 0; j < d; j++) z += weights[j] * s.xn[j];
      const pred = sigmoid(z);
      const err = pred - s.y;
      gradB += err;
      for (let j = 0; j < d; j++) gradW[j] += err * s.xn[j];
    }
    const m = trainSet.length;
    bias -= lr * (gradB / m);
    for (let j = 0; j < d; j++) {
      weights[j] -= lr * (gradW[j] / m + l2 * weights[j]);
    }
  }

  // Evaluate on test set
  let tp = 0;
  let fp = 0;
  let tn = 0;
  let fn = 0;
  const testScores: Array<{ y: number; prob: number }> = [];

  for (const s of testSet) {
    let z = bias;
    for (let j = 0; j < d; j++) z += weights[j] * s.xn[j];
    const prob = sigmoid(z);
    testScores.push({ y: s.y, prob });
    const pred = prob >= 0.5 ? 1 : 0;
    if (pred === 1 && s.y === 1) tp++;
    else if (pred === 1 && s.y === 0) fp++;
    else if (pred === 0 && s.y === 0) tn++;
    else fn++;
  }

  const accuracy = (tp + tn) / Math.max(1, testSet.length);
  const precision = tp + fp > 0 ? tp / (tp + fp) : 0;
  const recall = tp + fn > 0 ? tp / (tp + fn) : 0;
  const f1Score = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
  const rocAuc = computeRocAuc(testScores);

  const featureImportance = numericFeatures
    .map((f, j) => ({
      feature: f.originalName,
      weight: Number(Math.abs(weights[j]).toFixed(3)),
      direction: (weights[j] >= 0 ? 'increases_churn' : 'reduces_churn') as
        | 'increases_churn'
        | 'reduces_churn',
    }))
    .sort((a, b) => b.weight - a.weight);

  // Score all active / retained or all customers for risk ranking
  const scoredAll = normSamples
    .map((s) => {
      let z = bias;
      for (let j = 0; j < d; j++) z += weights[j] * s.xn[j];
      const prob = sigmoid(z);
      // Top contributing factors for this customer
      const contribs = numericFeatures
        .map((f, j) => ({
          name: f.originalName,
          contrib: weights[j] * s.xn[j],
        }))
        .sort((a, b) => b.contrib - a.contrib)
        .slice(0, 2)
        .map((c) => `${c.name}`)
        .join(', ');

      return {
        entityId: s.id,
        probability: Number((prob * 100).toFixed(1)),
        riskTier: (prob >= 0.65 ? 'High' : prob >= 0.4 ? 'Medium' : 'Low') as
          | 'High'
          | 'Medium'
          | 'Low',
        keyFactors: contribs,
      };
    })
    .sort((a, b) => b.probability - a.probability)
    .slice(0, 15);

  return {
    eligible: true,
    targetColumn: churnCol.name,
    modelName: 'L2-Regularized Logistic Regression (80/20 Holdout)',
    sampleSize: samples.length,
    churnRatePct: Number(((positives / samples.length) * 100).toFixed(2)),
    metrics: {
      accuracy: Number((accuracy * 100).toFixed(1)),
      precision: Number((precision * 100).toFixed(1)),
      recall: Number((recall * 100).toFixed(1)),
      f1Score: Number((f1Score * 100).toFixed(1)),
      rocAuc: Number(rocAuc.toFixed(3)),
    },
    confusionMatrix: { tp, fp, tn, fn },
    featureImportance,
    highRiskEntities: scoredAll,
  };
}

function computeRocAuc(scores: Array<{ y: number; prob: number }>): number {
  const pos = scores.filter((s) => s.y === 1);
  const neg = scores.filter((s) => s.y === 0);
  if (pos.length === 0 || neg.length === 0) return 0.5;
  let wins = 0;
  for (const p of pos) {
    for (const n of neg) {
      if (p.prob > n.prob) wins += 1;
      else if (p.prob === n.prob) wins += 0.5;
    }
  }
  return wins / (pos.length * neg.length);
}

// C. CUSTOMER SEGMENTATION (K-Means++ Clustering on RFM or Numeric Features)
export function runCustomerSegmentation(
  db: Database,
  dataset: DatasetMetadata,
  k = 4
): SegmentationResult {
  const custCol = dataset.columns.find((c) => c.semanticRole === 'customer_id');
  const revCol =
    dataset.columns.find((c) => c.semanticRole === 'revenue') ||
    dataset.columns.find((c) => c.kind === 'numeric');
  const dateCol = dataset.columns.find((c) => c.semanticRole === 'date');

  if (!revCol) {
    return {
      eligible: false,
      reason: 'Customer segmentation requires at least one numeric spending or engagement metric.',
      modelName: 'K-Means++ Clustering',
      k,
      inertia: 0,
      silhouetteScore: 0,
      featuresUsed: [],
      segments: [],
      points: [],
    };
  }

  interface EntityVec {
    id: string;
    monetary: number;
    frequency: number;
    recencyDays: number;
  }

  let entities: EntityVec[] = [];
  if (custCol) {
    const maxDateRow = dateCol
      ? queryAll(
          db,
          `SELECT MAX(${quoteIdent(dateCol.name)}) AS max_d FROM ${quoteIdent(dataset.tableName)} WHERE ${quoteIdent(dateCol.name)} IS NOT NULL`
        )[0]
      : null;
    const maxTime = maxDateRow?.max_d ? Date.parse(String(maxDateRow.max_d)) : Date.now();

    const rows = queryAll(
      db,
      `SELECT ${quoteIdent(custCol.name)} AS cid,
              SUM(COALESCE(${quoteIdent(revCol.name)}, 0)) AS monetary,
              COUNT(*) AS freq
              ${dateCol ? `, MAX(${quoteIdent(dateCol.name)}) AS last_date` : ''}
       FROM ${quoteIdent(dataset.tableName)}
       WHERE ${quoteIdent(custCol.name)} IS NOT NULL
       GROUP BY ${quoteIdent(custCol.name)}`
    );

    entities = rows.map((r) => {
      const lastT = r.last_date ? Date.parse(String(r.last_date)) : maxTime;
      const recency = Number.isFinite(lastT)
        ? Math.max(0, Math.round((maxTime - lastT) / (1000 * 60 * 60 * 24)))
        : 0;
      return {
        id: String(r.cid),
        monetary: Number(r.monetary || 0),
        frequency: Number(r.freq || 1),
        recencyDays: recency,
      };
    });
  } else {
    // Fallback to row-level numeric clustering if 2+ numeric columns exist
    const numCols = dataset.columns.filter((c) => c.kind === 'numeric');
    if (numCols.length < 2) {
      return {
        eligible: false,
        reason:
          'Segmentation requires a Customer ID column or at least 2 numeric columns.',
        modelName: 'K-Means++ Clustering',
        k,
        inertia: 0,
        silhouetteScore: 0,
        featuresUsed: [],
        segments: [],
        points: [],
      };
    }
    const rows = queryAll(db, `SELECT * FROM ${quoteIdent(dataset.tableName)} LIMIT 500`);
    entities = rows.map((r, idx) => ({
      id: `REC-${idx + 1}`,
      monetary: Number(r[numCols[0].name] || 0),
      frequency: Number(r[numCols[1].name] || 0),
      recencyDays: numCols[2] ? Number(r[numCols[2].name] || 0) : 0,
    }));
  }

  if (entities.length < Math.max(12, k * 3)) {
    return {
      eligible: false,
      reason: `At least ${Math.max(12, k * 3)} unique entities are needed for K=${k} clustering (found ${entities.length}).`,
      modelName: 'K-Means++ Clustering',
      k,
      inertia: 0,
      silhouetteScore: 0,
      featuresUsed: [],
      segments: [],
      points: [],
    };
  }

  const useRecency = Boolean(dateCol && custCol);
  const rawVecs = entities.map((e) =>
    useRecency ? [e.monetary, e.frequency, e.recencyDays] : [e.monetary, e.frequency]
  );

  const dims = rawVecs[0].length;
  const means = new Array<number>(dims).fill(0);
  const stds = new Array<number>(dims).fill(1);
  for (let j = 0; j < dims; j++) {
    const col = rawVecs.map((v) => v[j]);
    means[j] = col.reduce((a, b) => a + b, 0) / col.length;
    stds[j] = Math.sqrt(col.reduce((a, v) => a + (v - means[j]) ** 2, 0) / col.length) || 1;
  }

  const normVecs = rawVecs.map((v) => v.map((val, j) => (val - means[j]) / stds[j]));

  // Deterministic K-Means++ initialization
  const centroids: number[][] = [normVecs[0].slice()];
  for (let c = 1; c < k; c++) {
    let bestIdx = 0;
    let bestDist = -1;
    for (let i = 0; i < normVecs.length; i++) {
      let minD = Infinity;
      for (const cent of centroids) {
        const d = sqDist(normVecs[i], cent);
        if (d < minD) minD = d;
      }
      if (minD > bestDist) {
        bestDist = minD;
        bestIdx = i;
      }
    }
    centroids.push(normVecs[bestIdx].slice());
  }

  const assignments = new Array<number>(normVecs.length).fill(0);
  for (let iter = 0; iter < 40; iter++) {
    let changed = false;
    for (let i = 0; i < normVecs.length; i++) {
      let bestC = 0;
      let bestD = Infinity;
      for (let c = 0; c < k; c++) {
        const d = sqDist(normVecs[i], centroids[c]);
        if (d < bestD) {
          bestD = d;
          bestC = c;
        }
      }
      if (assignments[i] !== bestC) {
        assignments[i] = bestC;
        changed = true;
      }
    }
    if (!changed && iter > 0) break;

    const sums = Array.from({ length: k }, () => new Array<number>(dims).fill(0));
    const counts = new Array<number>(k).fill(0);
    for (let i = 0; i < normVecs.length; i++) {
      const c = assignments[i];
      counts[c]++;
      for (let j = 0; j < dims; j++) sums[c][j] += normVecs[i][j];
    }
    for (let c = 0; c < k; c++) {
      if (counts[c] > 0) {
        for (let j = 0; j < dims; j++) centroids[c][j] = sums[c][j] / counts[c];
      }
    }
  }

  // Compute inertia and silhouette score (sampled if > 300)
  let inertia = 0;
  for (let i = 0; i < normVecs.length; i++) {
    inertia += sqDist(normVecs[i], centroids[assignments[i]]);
  }

  const silIndices = normVecs.length > 250 ? normVecs.slice(0, 250) : normVecs;
  const silAssign = assignments.slice(0, silIndices.length);
  let silTotal = 0;
  for (let i = 0; i < silIndices.length; i++) {
    const ci = silAssign[i];
    let aSum = 0;
    let aCnt = 0;
    const bSums = new Array<number>(k).fill(0);
    const bCnts = new Array<number>(k).fill(0);
    for (let j = 0; j < silIndices.length; j++) {
      if (i === j) continue;
      const dist = Math.sqrt(sqDist(silIndices[i], silIndices[j]));
      if (silAssign[j] === ci) {
        aSum += dist;
        aCnt++;
      } else {
        bSums[silAssign[j]] += dist;
        bCnts[silAssign[j]]++;
      }
    }
    const a = aCnt > 0 ? aSum / aCnt : 0;
    let b = Infinity;
    for (let c = 0; c < k; c++) {
      if (c !== ci && bCnts[c] > 0) {
        b = Math.min(b, bSums[c] / bCnts[c]);
      }
    }
    if (!Number.isFinite(b)) b = a;
    const s = Math.max(a, b) > 0 ? (b - a) / Math.max(a, b) : 0;
    silTotal += s;
  }
  const silhouetteScore = Number((silTotal / silIndices.length).toFixed(3));

  // Summarize segments and give descriptive names ordered by avg monetary value
  const clusterStats = Array.from({ length: k }, (_, c) => {
    const members = entities.filter((_, idx) => assignments[idx] === c);
    const size = members.length;
    const avgMonetary = size > 0 ? members.reduce((a, m) => a + m.monetary, 0) / size : 0;
    const avgFrequency = size > 0 ? members.reduce((a, m) => a + m.frequency, 0) / size : 0;
    const avgRecency = size > 0 ? members.reduce((a, m) => a + m.recencyDays, 0) / size : 0;
    return { clusterId: c, size, avgMonetary, avgFrequency, avgRecency };
  }).sort((a, b) => b.avgMonetary - a.avgMonetary);

  const labelsByRank = [
    'High-Value Champions',
    'Loyal Core Buyers',
    'Emerging Growth',
    'Low-Frequency / At-Risk',
    'Occasional Shoppers',
    'Dormant Accounts',
  ];

  const segments = clusterStats.map((st, rank) => ({
    clusterId: st.clusterId,
    label: labelsByRank[rank] || `Segment ${rank + 1}`,
    size: st.size,
    pct: Number(((st.size / entities.length) * 100).toFixed(1)),
    avgMonetary: Number(st.avgMonetary.toFixed(2)),
    avgFrequency: Number(st.avgFrequency.toFixed(2)),
    avgRecency: Number(st.avgRecency.toFixed(1)),
    characteristics: `Average spend ${st.avgMonetary.toFixed(0)} across ${st.avgFrequency.toFixed(1)} orders${
      useRecency ? ` (${st.avgRecency.toFixed(0)} days since last order)` : ''
    }.`,
  }));

  const points = entities.slice(0, 300).map((e, idx) => ({
    entityId: e.id,
    clusterId: assignments[idx],
    x: Number(e.frequency.toFixed(2)),
    y: Number(e.monetary.toFixed(2)),
    monetary: Number(e.monetary.toFixed(2)),
    frequency: Number(e.frequency.toFixed(2)),
  }));

  return {
    eligible: true,
    modelName: 'K-Means++ (Standardized RFM)',
    k,
    inertia: Number(inertia.toFixed(2)),
    silhouetteScore,
    featuresUsed: useRecency
      ? [revCol.name, 'order_frequency', 'recency_days']
      : [revCol.name, 'frequency'],
    segments,
    points,
  };
}

function sqDist(a: number[], b: number[]): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) {
    const d = a[i] - b[i];
    s += d * d;
  }
  return s;
}

// D. ANOMALY DETECTION (Rolling Z-Score + IQR Fence Analysis)
export function runAnomalyDetection(
  db: Database,
  dataset: DatasetMetadata,
  metricColOverride?: string,
  zThreshold = 2.2
): AnomalyDetectionResult {
  const metricCol =
    (metricColOverride
      ? dataset.columns.find((c) => c.name === metricColOverride && c.kind === 'numeric')
      : undefined) ||
    dataset.columns.find((c) => c.semanticRole === 'revenue') ||
    dataset.columns.find((c) => c.semanticRole === 'profit') ||
    dataset.columns.find((c) => c.kind === 'numeric');

  if (!metricCol) {
    return {
      eligible: false,
      reason: 'Anomaly detection requires at least one numeric column.',
      metricColumn: '',
      method: 'Z-Score & IQR Fence Analysis',
      totalPointsAnalyzed: 0,
      anomalyCount: 0,
      anomalyRatePct: 0,
      thresholdZ: zThreshold,
      iqrBounds: { lower: 0, upper: 0 },
      timeSeriesAnomalies: [],
      transactionAnomalies: [],
    };
  }

  const dateCol =
    dataset.columns.find((c) => c.semanticRole === 'date') ||
    dataset.columns.find((c) => c.kind === 'datetime');
  const labelCol =
    dataset.columns.find((c) => c.semanticRole === 'order_id') ||
    dataset.columns.find((c) => c.semanticRole === 'product') ||
    dataset.columns.find((c) => c.semanticRole === 'customer_id');

  const rows = queryAll(db, `SELECT rowid AS _rid, * FROM ${quoteIdent(dataset.tableName)}`);
  const values = rows
    .map((r) => r[metricCol.name])
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));

  if (values.length < 10) {
    return {
      eligible: false,
      reason: 'At least 10 valid numeric rows are required for statistical anomaly detection.',
      metricColumn: metricCol.name,
      method: 'Z-Score & IQR Fence Analysis',
      totalPointsAnalyzed: values.length,
      anomalyCount: 0,
      anomalyRatePct: 0,
      thresholdZ: zThreshold,
      iqrBounds: { lower: 0, upper: 0 },
      timeSeriesAnomalies: [],
      transactionAnomalies: [],
    };
  }

  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const std =
    Math.sqrt(values.reduce((a, v) => a + (v - mean) ** 2, 0) / (values.length - 1)) || 1;
  const q25 = metricCol.q25 ?? mean;
  const q75 = metricCol.q75 ?? mean;
  const iqr = metricCol.iqr ?? std;
  const lower = Number((q25 - 1.5 * iqr).toFixed(2));
  const upper = Number((q75 + 1.5 * iqr).toFixed(2));

  // Transaction-level anomalies
  const transactionAnomalies: AnomalyDetectionResult['transactionAnomalies'] = [];
  for (let i = 0; i < rows.length; i++) {
    const val = rows[i][metricCol.name];
    if (typeof val !== 'number' || !Number.isFinite(val)) continue;
    const z = (val - mean) / std;
    if (Math.abs(z) >= zThreshold || val > upper || val < lower) {
      const absZ = Math.abs(z);
      const severity =
        absZ >= 3.5 ? 'Critical' : absZ >= 2.8 ? 'High' : 'Moderate';
      const deviationPct = mean !== 0 ? ((val - mean) / Math.abs(mean)) * 100 : 0;
      const contextParts: string[] = [];
      if (dateCol && rows[i][dateCol.name]) contextParts.push(String(rows[i][dateCol.name]));
      const prodCol = dataset.columns.find((c) => c.semanticRole === 'product');
      if (prodCol && rows[i][prodCol.name]) contextParts.push(String(rows[i][prodCol.name]));
      const regCol = dataset.columns.find((c) => c.semanticRole === 'region');
      if (regCol && rows[i][regCol.name]) contextParts.push(String(rows[i][regCol.name]));

      transactionAnomalies.push({
        rowIndex: Number(rows[i]._rid || i + 1),
        label: labelCol && rows[i][labelCol.name] ? String(rows[i][labelCol.name]) : `Row #${i + 1}`,
        value: Number(val.toFixed(2)),
        zScore: Number(z.toFixed(2)),
        deviationPct: Number(deviationPct.toFixed(1)),
        severity,
        context: contextParts.join(' · ') || 'Transaction record',
      });
    }
  }

  transactionAnomalies.sort((a, b) => Math.abs(b.zScore) - Math.abs(a.zScore));

  // Time-series period anomalies if date column exists
  let timeSeriesAnomalies: AnomalyDetectionResult['timeSeriesAnomalies'] = [];
  if (dateCol) {
    const agg = queryAll(
      db,
      `SELECT substr(${quoteIdent(dateCol.name)}, 1, 7) AS period,
              SUM(COALESCE(${quoteIdent(metricCol.name)}, 0)) AS total_val
       FROM ${quoteIdent(dataset.tableName)}
       WHERE ${quoteIdent(dateCol.name)} IS NOT NULL
       GROUP BY substr(${quoteIdent(dateCol.name)}, 1, 7)
       ORDER BY period ASC`
    );

    const pts = agg.map((r) => ({ period: String(r.period), value: Number(r.total_val || 0) }));
    const tsMean = pts.reduce((a, p) => a + p.value, 0) / Math.max(1, pts.length);
    const tsStd =
      pts.length > 1
        ? Math.sqrt(pts.reduce((a, p) => a + (p.value - tsMean) ** 2, 0) / (pts.length - 1)) || 1
        : 1;

    timeSeriesAnomalies = pts.map((p, idx) => {
      const windowStart = Math.max(0, idx - 2);
      const windowSlice = pts.slice(windowStart, idx + 1);
      const rollingMean =
        windowSlice.reduce((a, w) => a + w.value, 0) / windowSlice.length;
      const z = (p.value - tsMean) / tsStd;
      const absZ = Math.abs(z);
      const isAnomaly = absZ >= Math.max(1.6, zThreshold - 0.5);
      const severity = !isAnomaly
        ? 'Normal'
        : absZ >= 2.6
        ? 'Critical'
        : absZ >= 2.0
        ? 'High'
        : 'Moderate';

      return {
        period: p.period,
        value: Number(p.value.toFixed(2)),
        rollingMean: Number(rollingMean.toFixed(2)),
        zScore: Number(z.toFixed(2)),
        isAnomaly,
        severity,
      };
    });
  }

  return {
    eligible: true,
    metricColumn: metricCol.name,
    method: 'Z-Score + Tukey IQR Fence Detection',
    totalPointsAnalyzed: values.length,
    anomalyCount: transactionAnomalies.length,
    anomalyRatePct: Number(((transactionAnomalies.length / values.length) * 100).toFixed(2)),
    thresholdZ: zThreshold,
    iqrBounds: { lower, upper },
    timeSeriesAnomalies,
    transactionAnomalies: transactionAnomalies.slice(0, 25),
  };
}
