/**
 * Auth middleware — JWT-based authentication.
 */
const jwt = require('jsonwebtoken');
const { getDB } = require('./db');

const JWT_SECRET = process.env.JWT_SECRET || 'fee-detective-dev-secret-key-change-in-prod';

function generateToken(user) {
  return jwt.sign({ id: user.id, email: user.email }, JWT_SECRET, { expiresIn: '7d' });
}

function requireAuth(req, res, next) {
  const token = req.cookies?.token;
  if (!token) {
    if (req.xhr || req.path.startsWith('/api/')) {
      return res.status(401).json({ error: '请先登录' });
    }
    return res.redirect('/login');
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded;
    next();
  } catch (err) {
    res.clearCookie('token');
    if (req.xhr || req.path.startsWith('/api/')) {
      return res.status(401).json({ error: '登录已过期，请重新登录' });
    }
    return res.redirect('/login');
  }
}

module.exports = { JWT_SECRET, generateToken, requireAuth };
