/**
 * FeeDetective — 亚马逊费用/税务异常检测工具
 * 自动发现多收的费用和报税数据差异
 */
require('dotenv').config();

const express = require('express');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');
const path = require('path');
const { initDB } = require('./db');
const webRoutes = require('./routes/web');
const authRoutes = require('./routes/auth');
const apiRoutes = require('./routes/api');

const app = express();
const PORT = process.env.PORT || 3002;

// Security headers
app.use(helmet({
  contentSecurityPolicy: false,
  crossOriginEmbedderPolicy: false
}));

// Rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  message: { error: '请求太频繁，请稍后再试' }
});
app.use('/api/', limiter);

// Body parsing
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// Static files
app.use(express.static(path.join(__dirname, '..', 'public')));

// Routes
app.use('/', webRoutes);
app.use('/auth', authRoutes);
app.use('/api', apiRoutes);

// Health check
app.get('/health', (req, res) => res.json({ status: 'ok', time: new Date().toISOString() }));

// Start
async function start() {
  await initDB();
  app.listen(PORT, () => {
    console.log(`\n  🕵️  FeeDetective running at http://localhost:${PORT}`);
    console.log(`  📊 Dashboard: http://localhost:${PORT}/dashboard\n`);
  });
}

start().catch(err => {
  console.error('Failed to start:', err);
  process.exit(1);
});
