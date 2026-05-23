/**
 * API routes — Report upload, analysis, alerts, history.
 */
const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { getDB } = require('../db');
const { requireAuth } = require('../middleware');
const { parseReport } = require('../services/parser');
const { analyzeFees } = require('../services/analyzer');
const { generateReportHTML } = require('../services/reporter');
const { sendAlert } = require('../services/email');

const router = express.Router();

// File upload config
const uploadDir = path.join(__dirname, '..', '..', 'data', 'uploads');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => cb(null, `${Date.now()}-${file.originalname}`)
});
const upload = multer({ storage, limits: { fileSize: 10 * 1024 * 1024 } });

// All API routes require auth
router.use(requireAuth);

/**
 * Upload and analyze a fee/tax report
 */
router.post('/upload', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: '请选择文件' });

    const filePath = req.file.path;
    const fileType = req.body.fileType || 'fee_report';

    // Parse the uploaded file
    const parsed = await parseReport(filePath, req.file.originalname, fileType);
    if (!parsed) {
      fs.unlinkSync(filePath);
      return res.status(400).json({ error: '无法解析该文件格式，请确认是亚马逊费用报告CSV' });
    }

    // Run analysis
    const analysis = analyzeFees(parsed.data, fileType);

    // Calculate summary
    const totalFees = analysis.totalFees || 0;
    const reportedFees = analysis.reportedFees || 0;
    const discrepancy = totalFees - reportedFees;
    const anomalyCount = analysis.anomalies?.length || 0;
    const riskLevel = anomalyCount > 5 ? 'high' : anomalyCount > 2 ? 'medium' : 'low';

    // Save report to database
    const db = getDB();
    const result = db.prepare(`INSERT INTO reports
      (user_id, title, file_type, file_name, raw_data, analysis_result,
       anomaly_count, total_fees, reported_fees, discrepancy, risk_level, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'completed')`).run(
      req.user.id,
      parsed.title || req.file.originalname,
      fileType,
      req.file.originalname,
      JSON.stringify(parsed.data),
      JSON.stringify(analysis),
      anomalyCount,
      totalFees,
      reportedFees,
      discrepancy,
      riskLevel
    );

    const reportId = result.lastInsertRowid;

    // Save individual anomalies
    if (analysis.anomalies && reportId) {
      for (const anom of analysis.anomalies) {
        db.prepare(`INSERT INTO anomalies (report_id, type, severity, description, detail, suggested_action)
          VALUES (?, ?, ?, ?, ?, ?)`).run(
          reportId,
          anom.type || 'fee_anomaly',
          anom.severity || 'medium',
          anom.description || '',
          JSON.stringify(anom.detail || ''),
          anom.suggestedAction || ''
        );
      }
    }

    // Generate alert for high-risk findings
    if (riskLevel === 'high') {
      const user = db.prepare('SELECT name, email FROM users WHERE id = ?').bind(req.user.id).get();
      const alertTitle = `⚠️ 检测到 ${anomalyCount} 个费用异常`;
      db.prepare('INSERT INTO alerts (user_id, alert_type, title, message) VALUES (?, ?, ?, ?)').run(
        req.user.id, 'fee_anomaly', alertTitle,
        `在 "${parsed.title}" 中发现 ${anomalyCount} 个费用异常，差异金额 ¥${discrepancy.toFixed(2)}`
      );
    }

    // Clean up uploaded file
    fs.unlinkSync(filePath);

    res.json({
      reportId,
      summary: {
        title: parsed.title,
        fileType,
        totalFees,
        reportedFees,
        discrepancy,
        anomalyCount,
        riskLevel,
        anomalies: analysis.anomalies?.slice(0, 20) || [],
        recommendations: analysis.recommendations || []
      }
    });
  } catch (err) {
    console.error('[API] Upload error:', err);
    res.status(500).json({ error: '分析出错: ' + err.message });
  }
});

/**
 * Get user's report history
 */
router.get('/reports', (req, res) => {
  const db = getDB();
  const reports = db.prepare(`SELECT id, title, file_type, anomaly_count,
    total_fees, discrepancy, risk_level, status, created_at
    FROM reports WHERE user_id = ? ORDER BY created_at DESC LIMIT 50`)
    .bind(req.user.id).all();
  res.json({ reports });
});

/**
 * Get single report with anomalies
 */
router.get('/reports/:id', (req, res) => {
  const db = getDB();
  const report = db.prepare('SELECT * FROM reports WHERE id = ? AND user_id = ?')
    .bind(req.params.id, req.user.id).get();
  if (!report) return res.status(404).json({ error: '报告未找到' });

  const anomalies = db.prepare('SELECT * FROM anomalies WHERE report_id = ? ORDER BY severity DESC')
    .bind(req.params.id).all();

  report.anomalies = anomalies;
  if (report.raw_data) {
    try { report.rawData = JSON.parse(report.raw_data); } catch {}
  }
  if (report.analysis_result) {
    try { report.analysis = JSON.parse(report.analysis_result); } catch {}
  }

  res.json({ report });
});

/**
 * Download report as HTML
 */
router.get('/reports/:id/download', (req, res) => {
  const db = getDB();
  const report = db.prepare('SELECT * FROM reports WHERE id = ? AND user_id = ?')
    .bind(req.params.id, req.user.id).get();
  if (!report) return res.status(404).json({ error: '报告未找到' });

  const anomalies = db.prepare('SELECT * FROM anomalies WHERE report_id = ? ORDER BY severity DESC')
    .bind(req.params.id).all();

  const html = generateReportHTML(report, anomalies);
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(html);
});

/**
 * Get alerts
 */
router.get('/alerts', (req, res) => {
  const db = getDB();
  const alerts = db.prepare('SELECT * FROM alerts WHERE user_id = ? ORDER BY created_at DESC LIMIT 50')
    .bind(req.user.id).all();
  res.json({ alerts });
});

router.post('/alerts/:id/read', (req, res) => {
  const db = getDB();
  db.prepare('UPDATE alerts SET read = 1 WHERE id = ? AND user_id = ?')
    .run(req.params.id, req.user.id);
  res.json({ ok: true });
});

/**
 * Get stats for dashboard
 */
router.get('/stats', (req, res) => {
  const db = getDB();
  const reportCount = db.prepare('SELECT COUNT(*) as count FROM reports WHERE user_id = ?')
    .bind(req.user.id).get()?.count || 0;
  const anomalyCount = db.prepare(`SELECT COUNT(*) as count FROM anomalies a
    JOIN reports r ON a.report_id = r.id WHERE r.user_id = ?`)
    .bind(req.user.id).get()?.count || 0;
  const highRiskCount = db.prepare('SELECT COUNT(*) as count FROM reports WHERE user_id = ? AND risk_level = "high"')
    .bind(req.user.id).get()?.count || 0;
  const totalDiscrepancy = db.prepare('SELECT COALESCE(SUM(discrepancy), 0) as total FROM reports WHERE user_id = ?')
    .bind(req.user.id).get()?.total || 0;
  const unreadAlerts = db.prepare('SELECT COUNT(*) as count FROM alerts WHERE user_id = ? AND read = 0')
    .bind(req.user.id).get()?.count || 0;

  res.json({
    reportCount,
    anomalyCount,
    highRiskCount,
    totalDiscrepancy: Math.round(totalDiscrepancy * 100) / 100,
    unreadAlerts
  });
});

module.exports = router;
