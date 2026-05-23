/**
 * Static web page routes.
 */
const express = require('express');
const path = require('path');
const router = express.Router();

const publicDir = path.join(__dirname, '..', '..', 'public');

router.get('/', (req, res) => res.sendFile(path.join(publicDir, 'index.html')));
router.get('/login', (req, res) => res.sendFile(path.join(publicDir, 'login.html')));
router.get('/dashboard', (req, res) => res.sendFile(path.join(publicDir, 'dashboard.html')));
router.get('/upload', (req, res) => res.sendFile(path.join(publicDir, 'upload.html')));
router.get('/report', (req, res) => res.sendFile(path.join(publicDir, 'report.html')));
router.get('/pricing', (req, res) => res.sendFile(path.join(publicDir, 'pricing.html')));

module.exports = router;
