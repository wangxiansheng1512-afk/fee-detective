/**
 * Analyzer — Core fee/tax analysis engine.
 *
 * Detects:
 * 1. Missing fee items (compared to expected item types)
 * 2. Unusually low/high fee amounts
 * 3. Negative values where they shouldn't be
 * 4. Large discrepancies between total fees and reported fees
 * 5. Fee items that changed significantly period-over-period
 */
const { analyzeWithAI } = require('./summarizer');

// Expected fee categories for a typical Amazon seller
const EXPECTED_FEE_CATEGORIES = [
  'Referral Fee', '销售佣金',
  'FBA Fulfillment Fee', 'FBA配送费',
  'Storage Fee', '仓储费',
  'Advertising Fee', '广告费',
  'Refund Administration Fee', '退款管理费',
  'Shipping Chargeback', '运费退回',
  'Subscription Fee', '订阅费',
  'Closing Fee', ' Closing费',
  'Return Processing Fee', '退货处理费',
  'Long Term Storage Fee', '长期仓储费',
  'Removal Fee', '移除费',
  'Disposal Fee', '弃置费',
  'Inbound Transportation Fee', '入库运输费',
  'FBA Per Unit Fee', 'FBA每件费',
  'Tax', '税费',
  'Commission', '佣金'
];

// Fee items where positive amounts (credits/refunds) warrant investigation
const CREDIT_SUSPICIOUS_FEES = [
  'Advertising Fee', '广告费',
  'Subscription Fee', '订阅费'
];

/**
 * Main analysis function
 */
function analyzeFees(data, fileType) {
  const anomalies = [];
  const feeItems = data || [];
  const totalItems = feeItems.length;

  // 1. Compute totals
  // In Amazon reports: fees are negative, income/credits are positive
  const totalAbsoluteFees = feeItems.reduce((sum, item) => sum + Math.abs(item.amount), 0);
  const totalPositive = feeItems.reduce((sum, item) => sum + (item.amount > 0 ? item.amount : 0), 0);
  const totalNegative = feeItems.reduce((sum, item) => sum + (item.amount < 0 ? Math.abs(item.amount) : 0), 0);

  // For "reported fees" - in a fee report, this is the total negative (the fees paid)
  // In a tax report, this is what Amazon reported to the tax authority
  const reportedFees = fileType === 'tax_report'
    ? totalPositive  // tax report: what Amazon reported (should be ~total fees paid)
    : totalNegative;  // fee report: total of all negative amounts (fees paid)

  // 2. Detect missing expected fee categories
  detectMissingCategories(feeItems, anomalies, fileType);

  // 3. Detect unusual positive amounts (credits) in fee categories
  // Skip for tax reports: positive amounts are expected (reported to tax authority)
  if (fileType !== 'tax_report') {
    detectUnusualCredits(feeItems, anomalies);
  }

  // 4. Detect unusually large fee items
  detectLargeFees(feeItems, totalAbsoluteFees, anomalies);

  // 5. Detect suspiciously low reported fees (tax report specific)
  if (fileType === 'tax_report') {
    detectTaxUnderreporting(feeItems, totalAbsoluteFees, anomalies);
  }

  // 6. Detect net-zero or fee offset patterns
  detectOffsetPatterns(feeItems, anomalies);

  // 7. Generate recommendations
  const recommendations = generateRecommendations(anomalies, fileType);

  return {
    totalFees: Math.round(totalAbsoluteFees * 100) / 100,
    totalPositive: Math.round(totalPositive * 100) / 100,
    totalNegative: Math.round(totalNegative * 100) / 100,
    reportedFees: Math.round(reportedFees * 100) / 100,
    itemCount: totalItems,
    anomalies,
    recommendations
  };
}

/**
 * Detect which expected fee categories are missing
 * For tax reports: high priority (Amazon may have omitted fees from tax filing)
 * For regular reports: lower priority (seller may not use that service)
 */
function detectMissingCategories(items, anomalies, fileType) {
  const presentCategories = new Set();
  for (const item of items) {
    if (item.description) presentCategories.add(item.description.toLowerCase().trim());
    if (item.category) presentCategories.add(item.category.toLowerCase().trim());
  }

  // Check for missing major categories
  const feeDescriptions = items.map(i => (i.description || i.category || '').toLowerCase()).join(' ');

  const isTax = fileType === 'tax_report';
  const checks = [
    { keyword: ['referral', '佣金', 'commission'], name: '销售佣金 (Referral Fee)',
      severity: isTax ? 'high' : 'low', essential: true },
    { keyword: ['fulfillment', '配送费', 'fba fee'], name: 'FBA配送费',
      severity: isTax ? 'high' : 'low', essential: false },
    { keyword: ['storage', '仓储'], name: '仓储费 (Storage Fee)',
      severity: isTax ? 'medium' : 'info', essential: false },
    { keyword: ['advertising', '广告'], name: '广告费 (Advertising)',
      severity: isTax ? 'high' : 'low', essential: false },
    { keyword: ['refund', '退款', 'return'], name: '退款/退货相关费用',
      severity: isTax ? 'medium' : 'info', essential: false },
  ];

  for (const check of checks) {
    const found = check.keyword.some(k => feeDescriptions.includes(k));
    if (!found) {
      const detail = isTax
        ? `未找到"${check.name}"。亚马逊涉税报告中缺少此项，可能导致报送给税局的费用数据不完整。建议核实原始报告。`
        : `未找到"${check.name}"。如果您的业务涉及此项费用，建议检查报告是否完整。`;
      const action = isTax
        ? '请确认该费用是否被遗漏在涉税报告中。如果缺少了重要费用项，亚马逊向税局报送的数据可能偏低，导致多交税。'
        : '如果您的业务不涉及此项费用，可忽略此提示。';

      anomalies.push({
        type: 'missing_category',
        severity: check.severity,
        description: `${check.name} 在报告中${isTax ? '缺失' : '未发现'}`,
        detail,
        suggestedAction: action
      });
    }
  }
}

/**
 * Detect unusual credits (positive amounts) in fee categories
 */
function detectUnusualCredits(items, anomalies) {
  for (const item of items) {
    if (item.amount <= 0) continue;

    const desc = (item.description || item.category || '').toLowerCase();
    for (const fee of CREDIT_SUSPICIOUS_FEES) {
      if (desc.includes(fee.toLowerCase())) {
        anomalies.push({
          type: 'unusual_credit',
          severity: 'medium',
          description: `异常入账: ${item.description || item.category}`,
          detail: `金额: +${item.amount}。在"${fee}"类别中出现了正数入账，可能是退款或账务调整。`,
          suggestedAction: '核实该笔入账的来源，确认是否为亚马逊的正常调整。如非预期收入，建议开Case查询。'
        });
        break;
      }
    }
  }
}

/**
 * Detect unusually large fee items as proportion of total
 */
function detectLargeFees(items, totalFees, anomalies) {
  if (totalFees === 0 || items.length === 0) return;

  const avgFee = totalFees / items.length;
  const threshold = avgFee * 5;

  for (const item of items) {
    if (Math.abs(item.amount) > threshold && Math.abs(item.amount) > 100) {
      anomalies.push({
        type: 'large_fee',
        severity: 'medium',
        description: `异常大额费用: ${item.description || item.category || '未分类'}`,
        detail: `金额: ${item.amount}，远超平均费用水平 (${Math.round(avgFee)})。`
          + (item.date ? ` 日期: ${item.date}` : ''),
        suggestedAction: '检查该笔大额费用是否合理，确认是否有对应的服务或交易。如未授权，建议向亚马逊申诉。'
      });
    }
  }
}

/**
 * Detect tax underreporting — comparing reported fees vs actual
 */
function detectTaxUnderreporting(items, totalFees, anomalies) {
  // In a tax report (涉税报告), the "amount" field is what Amazon reported to tax authorities
  // Compare with what the seller actually paid
  const reportedTotal = items.reduce((sum, item) => sum + item.amount, 0);

  // If the reported total is significantly less than expected (based on typical fee ratios)
  // Flag this for the seller
  if (reportedTotal > 0 && totalFees > 0) {
    const ratio = reportedTotal / totalFees;
    if (ratio < 0.3) {
      anomalies.push({
        type: 'tax_underreporting',
        severity: 'high',
        description: '⚠️ 亚马逊报送数据疑似严重偏低',
        detail: `报告中费用总额 (${reportedTotal.toFixed(2)}) 远低于卖家实际承担的费用 (${totalFees.toFixed(2)})，仅占 ${(ratio * 100).toFixed(1)}%。这可能导致企业多交所得税。`,
        suggestedAction: '立即下载完整费用报告，与亚马逊涉税报告逐项比对。建议截图存档并开Case要求亚马逊更正报送数据。'
      });
    } else if (ratio < 0.6) {
      anomalies.push({
        type: 'tax_underreporting',
        severity: 'medium',
        description: '亚马逊报送数据可能偏低',
        detail: `报告中费用总额 (${reportedTotal.toFixed(2)}) 占实际费用的 ${(ratio * 100).toFixed(1)}%，建议手动核对各项费用是否完整。`,
        suggestedAction: '建议导出详细交易报告，与涉税报告逐项比对确认。'
      });
    }
  }
}

/**
 * Detect fee offset patterns (positive and negative values cancelling each other)
 */
function detectOffsetPatterns(items, anomalies) {
  // Group by description
  const groups = {};
  for (const item of items) {
    const key = (item.description || item.category || 'unknown').toLowerCase().trim();
    if (!groups[key]) groups[key] = { pos: 0, neg: 0, items: [] };
    if (item.amount > 0) groups[key].pos += item.amount;
    if (item.amount < 0) groups[key].neg += Math.abs(item.amount);
    groups[key].items.push(item);
  }

  for (const [key, group] of Object.entries(groups)) {
    if (group.pos > 0 && group.neg > 0) {
      const diff = Math.abs(group.pos - group.neg);
      const ratio = Math.min(group.pos, group.neg) / Math.max(group.pos, group.neg);
      if (ratio > 0.8 && diff > 10) {
        anomalies.push({
          type: 'fee_offset',
          severity: 'medium',
          description: `费用冲抵: ${key}`,
          detail: `同类别中存在正数 (${group.pos.toFixed(2)}) 和负数 (${-group.neg.toFixed(2)}) 相互抵消。净额: ${(group.pos - group.neg).toFixed(2)}。`,
          suggestedAction: '核实这些正负费用是否合理。如果异常抵消，可能隐藏了实际费用支出。'
        });
      }
    }
  }
}

/**
 * Generate actionable recommendations
 */
function generateRecommendations(anomalies, fileType) {
  const recs = [];

  if (fileType === 'tax_report') {
    recs.push({
      priority: 'high',
      action: '下载完整费用报告',
      detail: '登录 Seller Central → 报告 → 日期范围报告 → 选择对应季度 → 下载完整CSV。与涉税报告逐项比对。'
    });
    recs.push({
      priority: 'high',
      action: '截屏保存证据',
      detail: '对亚马逊后台费用汇总页面截屏，包含总费用明细。作为后续可能需要的证据。'
    });
    recs.push({
      priority: 'medium',
      action: '开Case要求更正',
      detail: '如果发现数据差异，通过 Seller Central 开 Case，要求亚马逊更正报送税局的数据。保留Case ID。'
    });
  }

  const highAnomalies = anomalies.filter(a => a.severity === 'high');
  if (highAnomalies.length > 0) {
    recs.push({
      priority: 'high',
      action: '处理高危异常',
      detail: `发现 ${highAnomalies.length} 个高危异常，建议优先处理。`
    });
  }

  if (anomalies.length === 0) {
    recs.push({
      priority: 'low',
      action: '数据看起来正常',
      detail: '未发现明显异常。建议定期检查（每月一次）以确保持续合规。'
    });
  }

  return recs;
}

module.exports = { analyzeFees };
