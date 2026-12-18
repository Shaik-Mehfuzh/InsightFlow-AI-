import fs from 'fs';
import path from 'path';
import type { Database } from 'sql.js';
import { ingestAndProfileDataset, listDatasets, parseUploadedBuffer } from './profiler.ts';

const SAMPLE_DIR = path.resolve(process.cwd(), 'sample_data');

function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export function generateSampleCsvFiles(): void {
  if (!fs.existsSync(SAMPLE_DIR)) {
    fs.mkdirSync(SAMPLE_DIR, { recursive: true });
  }

  // 1. Global Retail Sales 2025 (1,200 rows)
  const retailPath = path.join(SAMPLE_DIR, 'global_retail_sales_2025.csv');
  if (!fs.existsSync(retailPath)) {
    const rand = seededRandom(42);
    const regions = ['North America', 'Europe', 'Asia Pacific', 'Latin America'];
    const segments = ['Enterprise', 'Mid-Market', 'SMB', 'Consumer'];
    const products: Array<{ name: string; category: string; price: number; margin: number }> = [
      { name: 'CloudSync Pro License', category: 'Software', price: 480, margin: 0.72 },
      { name: 'DataVault Enterprise', category: 'Software', price: 1250, margin: 0.78 },
      { name: 'EdgeRouter X400', category: 'Hardware', price: 620, margin: 0.34 },
      { name: 'Precision Sensor Kit', category: 'Hardware', price: 290, margin: 0.41 },
      { name: 'Analytics Advisory Pack', category: 'Services', price: 950, margin: 0.56 },
      { name: 'Managed Security Suite', category: 'Security', price: 780, margin: 0.65 },
      { name: 'SmartHub Dock', category: 'Hardware', price: 185, margin: 0.38 },
      { name: 'AI Workflow Connector', category: 'Software', price: 540, margin: 0.74 },
    ];

    const lines = [
      'Order ID,Order Date,Region,Segment,Category,Product,Customer ID,Quantity,Unit Price,Discount,Revenue,Cost,Profit',
    ];

    // 18 months from 2024-07 to 2025-12
    for (let i = 1; i <= 1200; i++) {
      const monthOffset = Math.floor(((i - 1) / 1200) * 18);
      const year = 2024 + Math.floor((6 + monthOffset) / 12);
      const month = ((6 + monthOffset) % 12) + 1;
      const day = Math.floor(rand() * 28) + 1;
      const orderDate = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

      const regRoll = rand();
      const region =
        regRoll < 0.38 ? regions[0] : regRoll < 0.68 ? regions[1] : regRoll < 0.88 ? regions[2] : regions[3];
      const segment = segments[Math.floor(rand() * segments.length)];
      const prod = products[Math.floor(rand() * products.length)];
      const custNum = Math.floor(rand() * 260) + 1;
      const customerId = `CUST-${String(custNum).padStart(4, '0')}`;

      // Seasonal uplift in Q4 (months 10,11,12), slight dip in Feb
      const seasonalMult =
        month === 11 || month === 12 ? 1.38 : month === 10 ? 1.2 : month === 2 ? 0.82 : 1.0;

      let qty = Math.max(1, Math.round((1 + rand() * 5) * seasonalMult));
      let discount = Number((rand() < 0.25 ? (0.05 + rand() * 0.2) : 0).toFixed(2));

      // Deliberate realistic anomalies for ML/Anomaly Detection testing
      if (i === 412 || i === 895 || i === 1104) {
        qty = Math.round(qty * 6.5); // Bulk corporate order spike
      }
      if (i === 670 || i === 988) {
        discount = 0.48; // Margin compression anomaly
      }

      const revenue = Number((qty * prod.price * (1 - discount)).toFixed(2));
      const baseCost = Number((qty * prod.price * (1 - prod.margin)).toFixed(2));
      const profit = Number((revenue - baseCost).toFixed(2));

      // Deliberate 1.5% missing values in Segment or Discount for data quality profiling
      const segVal = rand() < 0.015 ? '' : segment;
      lines.push(
        `ORD-${10000 + i},${orderDate},${region},${segVal},${prod.category},${prod.name},${customerId},${qty},${prod.price},${discount},${revenue},${baseCost},${profit}`
      );
    }
    fs.writeFileSync(retailPath, lines.join('\n'), 'utf8');
  }

  // 2. SaaS Customer Churn 2025 (800 rows)
  const churnPath = path.join(SAMPLE_DIR, 'saas_customer_churn_2025.csv');
  if (!fs.existsSync(churnPath)) {
    const rand = seededRandom(108);
    const regions = ['North America', 'EMEA', 'APAC', 'LATAM'];
    const plans = ['Starter', 'Growth', 'Scale', 'Enterprise'];
    const contracts = ['Monthly', 'Annual', 'Two-Year'];

    const lines = [
      'Customer ID,Signup Date,Region,Plan Tier,Contract Type,Tenure Months,Monthly Spend,Support Tickets,Usage Score,Payment Delays,Churned',
    ];

    for (let i = 1; i <= 800; i++) {
      const custId = `SAAS-${String(i).padStart(4, '0')}`;
      const year = rand() < 0.4 ? 2023 : 2024;
      const month = Math.floor(rand() * 12) + 1;
      const day = Math.floor(rand() * 28) + 1;
      const signupDate = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

      const region = regions[Math.floor(rand() * regions.length)];
      const planIdx = Math.floor(rand() * plans.length);
      const plan = plans[planIdx];
      const contract = contracts[Math.floor(rand() * contracts.length)];
      const tenure = Math.floor(1 + rand() * 36);
      const baseSpend = [49, 149, 399, 999][planIdx];
      const monthlySpend = Number((baseSpend * (0.9 + rand() * 0.35)).toFixed(2));
      const tickets = Math.floor(rand() * 9);
      const usageScore = Number((20 + rand() * 80).toFixed(1));
      const paymentDelays = rand() < 0.2 ? Math.floor(1 + rand() * 4) : 0;

      // Realistic logistic churn driver
      const logit =
        -1.1 -
        0.055 * tenure +
        0.38 * tickets -
        0.032 * usageScore +
        0.72 * paymentDelays +
        (contract === 'Monthly' ? 0.9 : -0.6);
      const prob = 1 / (1 + Math.exp(-logit));
      const churned = rand() < prob ? 1 : 0;

      lines.push(
        `${custId},${signupDate},${region},${plan},${contract},${tenure},${monthlySpend},${tickets},${usageScore},${paymentDelays},${churned}`
      );
    }
    fs.writeFileSync(churnPath, lines.join('\n'), 'utf8');
  }
}

export function ensureDefaultSampleLoaded(db: Database): void {
  generateSampleCsvFiles();
  const existing = listDatasets(db);
  if (existing.length > 0) return;

  const retailPath = path.join(SAMPLE_DIR, 'global_retail_sales_2025.csv');
  const buf = fs.readFileSync(retailPath);
  const parsed = parseUploadedBuffer(buf, 'global_retail_sales_2025.csv');
  ingestAndProfileDataset(db, {
    id: 'sample_retail_2025',
    name: 'Global Retail Sales 2025',
    fileName: 'global_retail_sales_2025.csv',
    fileType: 'sample',
    parsed,
  });
}

export function loadNamedSampleDataset(db: Database, sampleKey: 'retail' | 'churn'): ReturnType<typeof ingestAndProfileDataset> {
  generateSampleCsvFiles();
  if (sampleKey === 'retail') {
    const filePath = path.join(SAMPLE_DIR, 'global_retail_sales_2025.csv');
    const parsed = parseUploadedBuffer(fs.readFileSync(filePath), 'global_retail_sales_2025.csv');
    return ingestAndProfileDataset(db, {
      id: 'sample_retail_2025',
      name: 'Global Retail Sales 2025',
      fileName: 'global_retail_sales_2025.csv',
      fileType: 'sample',
      parsed,
    });
  }
  const filePath = path.join(SAMPLE_DIR, 'saas_customer_churn_2025.csv');
  const parsed = parseUploadedBuffer(fs.readFileSync(filePath), 'saas_customer_churn_2025.csv');
  return ingestAndProfileDataset(db, {
    id: 'sample_saas_churn_2025',
    name: 'SaaS Customer Churn 2025',
    fileName: 'saas_customer_churn_2025.csv',
    fileType: 'sample',
    parsed,
  });
}
