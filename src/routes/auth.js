/**
 * Auth routes — Register, login, logout, me.
 */
const express = require('express');
const bcrypt = require('bcryptjs');
const { getDB } = require('../db');
const { generateToken } = require('../middleware');

const router = express.Router();

router.post('/register', async (req, res) => {
  try {
    const { email, password, name } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: '邮箱和密码必填' });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: '密码至少6位' });
    }

    const db = getDB();
    const existing = db.prepare('SELECT id FROM users WHERE email = ?').bind(email).get();
    if (existing) {
      return res.status(409).json({ error: '该邮箱已注册' });
    }

    const hashed = await bcrypt.hash(password, 10);
    db.prepare('INSERT INTO users (email, password, name) VALUES (?, ?, ?)').run(email, hashed, name || '');
    const user = db.prepare('SELECT id, email, name FROM users WHERE email = ?').bind(email).get();

    const token = generateToken(user);
    res.cookie('token', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000
    });

    res.json({ user });
  } catch (err) {
    console.error('[Auth] Register error:', err);
    res.status(500).json({ error: '注册失败' });
  }
});

router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: '邮箱和密码必填' });
    }

    const db = getDB();
    const user = db.prepare('SELECT * FROM users WHERE email = ?').bind(email).get();
    if (!user) {
      return res.status(401).json({ error: '邮箱或密码错误' });
    }

    const valid = await bcrypt.compare(password, user.password);
    if (!valid) {
      return res.status(401).json({ error: '邮箱或密码错误' });
    }

    const token = generateToken(user);
    res.cookie('token', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000
    });

    res.json({ user: { id: user.id, email: user.email, name: user.name } });
  } catch (err) {
    console.error('[Auth] Login error:', err);
    res.status(500).json({ error: '登录失败' });
  }
});

router.post('/logout', (req, res) => {
  res.clearCookie('token');
  res.json({ ok: true });
});

router.get('/me', async (req, res) => {
  const token = req.cookies?.token;
  if (!token) return res.json({ user: null });

  try {
    const jwt = require('jsonwebtoken');
    const { JWT_SECRET } = require('../middleware');
    const decoded = jwt.verify(token, JWT_SECRET);
    const db = getDB();
    const user = db.prepare('SELECT id, email, name FROM users WHERE id = ?').bind(decoded.id).get();
    if (!user) return res.json({ user: null });
    res.json({ user });
  } catch {
    res.json({ user: null });
  }
});

module.exports = router;
