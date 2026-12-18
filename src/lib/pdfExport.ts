import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { ExecutiveReportData } from '../types/analytics';

function fmtCurrency(n: number | null): string {
  if (n === null) return 'N/A';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(n);
}

export function downloadExecutivePdf(report: ExecutiveReportData): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  let y = 48;

  // Title Header
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 88, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.text('InsightFlow AI — Executive Business Report', 40, 42);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(203, 213, 225);
  doc.text(
    `Dataset: ${report.dataset.name} (${report.dataset.rowCount.toLocaleString()} rows)  |  Generated: ${new Date(
      report.generatedAt
    ).toLocaleString()}`,
    40,
    64
  );

  y = 114;
  const ensureSpace = (needed = 80) => {
    if (y + needed > doc.internal.pageSize.getHeight() - 50) {
      doc.addPage();
      y = 48;
    }
  };

  const addSection = (title: string, bodyLines: string[] | string) => {
    ensureSpace(70);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(37, 99, 235);
    doc.text(title, 40, y);
    y += 16;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(30, 41, 59);

    const items = Array.isArray(bodyLines) ? bodyLines : [bodyLines];
    for (const item of items) {
      const prefix = Array.isArray(bodyLines) ? '• ' : '';
      const wrapped = doc.splitTextToSize(`${prefix}${item}`, pageWidth - 80);
      ensureSpace(wrapped.length * 14 + 10);
      doc.text(wrapped, 40, y);
      y += wrapped.length * 14 + 4;
    }
    y += 10;
  };

  // 1. Executive Summary
  addSection('1. Executive Summary', report.executiveSummary);

  // 2. Dataset Overview
  addSection('2. Dataset Overview & Quality Audit', [
    `Source File: ${report.dataset.fileName} (${report.dataset.fileType.toUpperCase()})`,
    `Dimensions: ${report.dataset.rowCount.toLocaleString()} rows × ${report.dataset.columnCount} columns`,
    `Data Quality Score: ${report.dataset.qualityScore}/100 (${report.dataset.missingPct}% missing cells, ${report.dataset.duplicateRowCount} duplicate rows)`,
  ]);

  // 3. Business KPIs Table
  ensureSpace(120);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(37, 99, 235);
  doc.text('3. Core Business KPIs', 40, y);
  y += 10;

  autoTable(doc, {
    startY: y,
    head: [['KPI Metric', 'Computed Value']],
    body: [
      ['Total Revenue', fmtCurrency(report.kpis.totalRevenue)],
      ['Total Profit', fmtCurrency(report.kpis.totalProfit)],
      [
        'Profit Margin',
        report.kpis.profitMarginPct !== null ? `${report.kpis.profitMarginPct}%` : 'N/A',
      ],
      ['Total Orders', report.kpis.totalOrders.toLocaleString()],
      ['Average Order Value', fmtCurrency(report.kpis.averageOrderValue)],
      [
        'Unique Customers',
        report.kpis.customerCount !== null ? report.kpis.customerCount.toLocaleString() : 'N/A',
      ],
      [
        'Latest Period Growth',
        report.kpis.revenueGrowthPct !== null ? `${report.kpis.revenueGrowthPct}%` : 'N/A',
      ],
    ],
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42], textColor: 255 },
    styles: { fontSize: 9, cellPadding: 5 },
    margin: { left: 40, right: 40 },
  });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 20;

  // 4-10 Sections
  addSection('4. Exploratory Data Analysis (EDA) Findings', report.edaHighlights);

  if (report.kpis.topProducts.length > 0) {
    ensureSpace(120);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(37, 99, 235);
    doc.text('5. Top Performing Products / Offerings', 40, y);
    y += 10;
    autoTable(doc, {
      startY: y,
      head: [['Product', 'Revenue', 'Profit', 'Orders']],
      body: report.kpis.topProducts.slice(0, 6).map((p) => [
        p.name,
        fmtCurrency(p.revenue),
        fmtCurrency(p.profit),
        p.orders.toLocaleString(),
      ]),
      theme: 'striped',
      headStyles: { fillColor: [37, 99, 235], textColor: 255 },
      styles: { fontSize: 9, cellPadding: 5 },
      margin: { left: 40, right: 40 },
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 20;
  }

  addSection('6. Key Business Trends', report.topTrends);
  addSection('7. Forecasting Results', report.forecastSummary);
  addSection('8. Identified Business Risks', report.risks);
  addSection('9. Prioritized Recommendations', report.recommendations);
  addSection('10. Analytical Limitations & Assumptions', report.limitations);

  doc.save(`InsightFlow_Report_${report.dataset.name.replace(/\s+/g, '_')}.pdf`);
}

export function downloadCsv(filename: string, rows: Record<string, unknown>[]): void {
  if (rows.length === 0) return;
  const headers = Object.keys(rows[0]);
  const escape = (v: unknown) => {
    const s = v === null || v === undefined ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [
    headers.map(escape).join(','),
    ...rows.map((r) => headers.map((h) => escape(r[h])).join(',')),
  ].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
