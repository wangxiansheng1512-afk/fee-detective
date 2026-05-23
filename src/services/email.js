/**
 * Email service — Send alerts via Resend.
 * Gracefully handles missing API key.
 */
let resend = null;
const FROM_EMAIL = 'alert@feedetective.com';

function getResend() {
  if (!resend) {
    const key = process.env.RESEND_API_KEY;
    if (!key) {
      console.warn('[Email] No RESEND_API_KEY set — email alerts disabled');
      return null;
    }
    const { Resend } = require('resend');
    resend = new Resend(key);
  }
  return resend;
}

async function sendEmail({ to, subject, html }) {
  const client = getResend();
  if (!client) {
    console.log(`[Email] Would send to ${to}: "${subject}"`);
    return false;
  }
  try {
    await client.emails.send({
      from: `FeeDetective <${FROM_EMAIL}>`,
      to,
      subject,
      html
    });
    console.log(`[Email] Sent to ${to}: "${subject}"`);
    return true;
  } catch (err) {
    console.error('[Email] Send failed:', err.message);
    return false;
  }
}

async function sendAlert(userEmail, userName, alertData) {
  const html = `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="font-family: -apple-system, 'PingFang SC', sans-serif; max-width: 560px; margin: 0 auto; padding: 24px;">
  <div style="border-bottom: 2px solid #f0f0f0; padding-bottom: 16px; margin-bottom: 24px;">
    <h1 style="font-size: 20px; margin: 0; color: #1a1a2e;">FeeDetective</h1>
    <p style="color: #888; margin: 4px 0 0;">费用异常预警</p>
  </div>
  <p style="font-size: 15px;">${userName ? 'Hi ' + userName + ',' : '你好,'}</p>
  <div style="background: #fff5f5; border-radius: 8px; padding: 16px; margin: 16px 0;">
    <p style="font-size: 18px; font-weight: 600; color: #c0392b; margin: 0;">⚠️ ${alertData.anomalyCount} 个费用异常</p>
    <p style="color: #666; margin: 8px 0 0;">${alertData.summary || ''}</p>
  </div>
  ${alertData.anomalyCount > 0 ? `
  <div style="margin: 16px 0;">
    <p style="font-weight: 600;">差异金额: <span style="color: #c0392b; font-size: 18px;">¥${alertData.discrepancy?.toLocaleString() || 0}</span></p>
  </div>` : ''}
  <a href="${process.env.SITE_URL || 'http://localhost:3001'}/report?id=${alertData.reportId || ''}"
     style="display: inline-block; background: #1a1a2e; color: #fff; text-decoration: none; padding: 12px 24px; border-radius: 6px; margin: 16px 0;">
    查看完整报告 →
  </a>
  <div style="border-top: 1px solid #f0f0f0; margin-top: 32px; padding-top: 16px; color: #aaa; font-size: 12px;">
    <p>FeeDetective — 自动发现亚马逊费用异常</p>
    <p><a href="${process.env.SITE_URL || 'http://localhost:3001'}/dashboard">登录查看详情</a></p>
  </div>
</body>
</html>`;

  return sendEmail({
    to: userEmail,
    subject: `⚠️ FeeDetective 预警: 发现 ${alertData.anomalyCount} 个费用异常`,
    html
  });
}

module.exports = { sendEmail, sendAlert };
