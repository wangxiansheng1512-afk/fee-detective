/**
 * Reporter — Generate downloadable HTML reports.
 */
function generateReportHTML(report, anomalies) {
  const analysis = report.analysis || {};
  const anomalyRows = anomalies.map(a => `
    <tr class="severity-${a.severity}">
      <td><span class="badge badge-${a.severity}">${a.severity === 'high' ? '高危' : a.severity === 'medium' ? '中危' : '低危'}</span></td>
      <td>${escapeHtml(a.description)}</td>
      <td>${escapeHtml(a.detail)}</td>
      <td>${escapeHtml(a.suggested_action || '')}</td>
    </tr>
  `).join('');

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <title>FeeDetective — 费用检测报告</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: -apple-system, 'PingFang SC', 'Microsoft YaHei', sans-serif; background: #f5f7fa; color: #333; padding: 40px 20px; }
    .container { max-width: 900px; margin: 0 auto; }
    .header { text-align: center; padding: 40px 0; }
    .header h1 { font-size: 24px; color: #1a1a2e; }
    .header p { color: #666; margin-top: 8px; }
    .summary-cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 16px; margin: 24px 0; }
    .card { background: #fff; border-radius: 12px; padding: 20px; text-align: center; box-shadow: 0 1px 3px rgba(0,0,0,0.08); }
    .card .value { font-size: 28px; font-weight: 700; color: #1a1a2e; }
    .card .label { font-size: 13px; color: #888; margin-top: 4px; }
    .card.danger .value { color: #e74c3c; }
    .card.warning .value { color: #f39c12; }
    .card.success .value { color: #27ae60; }
    .section { background: #fff; border-radius: 12px; padding: 24px; margin: 20px 0; box-shadow: 0 1px 3px rgba(0,0,0,0.08); }
    .section h2 { font-size: 18px; color: #1a1a2e; margin-bottom: 16px; padding-bottom: 12px; border-bottom: 1px solid #eee; }
    table { width: 100%; border-collapse: collapse; }
    th, td { text-align: left; padding: 12px; border-bottom: 1px solid #f0f0f0; font-size: 14px; }
    th { color: #888; font-weight: 500; font-size: 12px; text-transform: uppercase; }
    .severity-high { background: #fff5f5; }
    .severity-medium { background: #fffcf0; }
    .badge { display: inline-block; padding: 2px 8px; border-radius: 4px; font-size: 12px; font-weight: 500; }
    .badge-high { background: #fce8e8; color: #c0392b; }
    .badge-medium { background: #fef3cd; color: #856404; }
    .badge-low { background: #d4edda; color: #155724; }
    .rec-item { padding: 12px; margin: 8px 0; background: #f8f9fa; border-radius: 8px; border-left: 3px solid #3498db; }
    .rec-item.priority-high { border-left-color: #e74c3c; }
    .rec-item p { font-size: 14px; line-height: 1.6; }
    .rec-item .action { font-weight: 600; color: #1a1a2e; }
    .footer { text-align: center; padding: 24px; color: #aaa; font-size: 12px; }
    @media print { body { padding: 0; } .card { box-shadow: none; border: 1px solid #ddd; } }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>🔍 FeeDetective 费用检测报告</h1>
      <p>${escapeHtml(report.title || '亚马逊费用分析报告')} | ${report.created_at || ''}</p>
    </div>

    <div class="summary-cards">
      <div class="card">
        <div class="value">${anomalies.length}</div>
        <div class="label">异常项</div>
      </div>
      <div class="card ${report.risk_level === 'high' ? 'danger' : report.risk_level === 'medium' ? 'warning' : 'success'}">
        <div class="value">${report.discrepancy ? '¥' + Number(report.discrepancy).toLocaleString() : '¥0'}</div>
        <div class="label">差异金额</div>
      </div>
      <div class="card">
        <div class="value">${report.total_fees ? '¥' + Number(report.total_fees).toLocaleString() : '¥0'}</div>
        <div class="label">实际费用总额</div>
      </div>
      <div class="card">
        <div class="value">${report.reported_fees ? '¥' + Number(report.reported_fees).toLocaleString() : '¥0'}</div>
        <div class="label">报告费用总额</div>
      </div>
    </div>

    <div class="section">
      <h2>📋 异常明细</h2>
      ${anomalies.length === 0 ? '<p style="color: #27ae60; font-size: 16px;">✅ 未检测到明显异常</p>' : `
      <table>
        <thead>
          <tr><th>风险等级</th><th>描述</th><th>详情</th><th>建议操作</th></tr>
        </thead>
        <tbody>${anomalyRows}</tbody>
      </table>`}
    </div>

    ${analysis.recommendations ? `
    <div class="section">
      <h2>💡 建议操作</h2>
      ${analysis.recommendations.map(r => `
        <div class="rec-item priority-${r.priority}">
          <p><span class="action">${r.priority === 'high' ? '🔴 ' : r.priority === 'medium' ? '🟡 ' : '🟢 '}${escapeHtml(r.action)}</span></p>
          <p>${escapeHtml(r.detail)}</p>
        </div>
      `).join('')}
    </div>` : ''}

    <div class="footer">
      <p>由 FeeDetective 自动生成 — 帮助跨境卖家发现亚马逊费用异常</p>
      <p>本报告仅供参考，建议在专业会计师指导下处理税务事宜</p>
    </div>
  </div>
</body>
</html>`;
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

module.exports = { generateReportHTML };
