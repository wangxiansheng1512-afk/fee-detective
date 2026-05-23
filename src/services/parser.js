/**
 * Parser — Parse Amazon fee reports and tax reports from CSV/Excel.
 *
 * Supports:
 * 1. Amazon fee report (transaction view → fees breakdown)
 * 2. Amazon tax report (涉税报告 → fees sent to tax authority)
 * 3. Amazon date range report (summary)
 */
const fs = require('fs');
const path = require('path');
const { parse } = require('csv-parse/sync');
const XLSX = require('xlsx');

/**
 * Main parse function — auto-detects format and routes accordingly
 */
async function parseReport(filePath, fileName, fileType) {
  const ext = path.extname(fileName).toLowerCase();
  const isCSV = ext === '.csv';
  const isExcel = ext === '.xlsx' || ext === '.xls';

  if (!isCSV && !isExcel) return null;

  let rows = [];
  if (isCSV) {
    const content = fs.readFileSync(filePath, 'utf-8');
    rows = parse(content, {
      columns: true,
      skip_empty_lines: true,
      trim: true,
      relax_column_count: true,
      bom: true
    });
  } else {
    const workbook = XLSX.readFile(filePath);
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    rows = XLSX.utils.sheet_to_json(sheet, { defval: '' });
  }

  if (!rows || rows.length === 0) return null;

  // Detect the type of report and normalize
  const detected = detectReportType(rows, fileType);
  const normalized = normalizeData(rows, detected);

  return {
    title: `${detected === 'tax_report' ? '税务报告' : '费用报告'} — ${path.basename(fileName)}`,
    type: detected,
    rowCount: rows.length,
    data: normalized
  };
}

/**
 * Detect what kind of Amazon report this is
 */
function detectReportType(rows, hint) {
  if (hint === 'tax_report') return 'tax_report';
  if (hint === 'fee_report') return 'fee_report';

  const sample = rows[0];
  const keys = Object.keys(sample).join(' ').toLowerCase();

  // Tax report (涉税报告) detection
  if (keys.includes('涉税') || keys.includes('tax') && keys.includes('report') && keys.includes('fee')) {
    return 'tax_report';
  }
  // Amazon date range report
  if (keys.includes('total') && (keys.includes('sales') || keys.includes('amount'))) {
    return 'summary_report';
  }
  // Amazon transaction report
  if (keys.includes('type') && (keys.includes('transaction') || keys.includes('sku') || keys.includes('asin'))) {
    return 'transaction_report';
  }
  // Fee report
  if (keys.includes('fee') || keys.includes('charge') || keys.includes('commission')) {
    return 'fee_report';
  }

  return 'generic';
}

/**
 * Normalize data from various Amazon report formats into a standard structure
 */
function normalizeData(rows, type) {
  const items = [];

  for (const row of rows) {
    const item = {
      category: '',
      description: '',
      amount: 0,
      currency: 'USD',
      date: '',
      original: row
    };

    // Try to extract from various column name patterns
    for (const [key, val] of Object.entries(row)) {
      const k = String(key).toLowerCase().trim();
      const v = String(val || '').trim();

      // Amount/Value/Total columns
      if (k.match(/^(amount|total|value|fee|charge|佣金|费用|金额|总计)$/i)) {
        const num = parseFloat(v.replace(/[^0-9.\-]/g, ''));
        if (!isNaN(num)) item.amount = num;
      }
      // Description/Type columns
      if (k.match(/^(description|type|item_category|fee_type|类型|描述|费用类型|说明)$/i)) {
        item.description = v;
      }
      // Category columns
      if (k.match(/^(category|group|class|类别|分类|类目)$/i)) {
        item.category = v;
      }
      // Date columns
      if (k.match(/^(date|day|date_time|日期|时间)$/i)) {
        item.date = v;
      }
      // Currency
      if (k.match(/^(currency|币种|货币)$/i)) {
        item.currency = v || 'USD';
      }
    }

    items.push(item);
  }

  return items;
}

module.exports = { parseReport };
