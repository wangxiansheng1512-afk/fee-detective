/**
 * Database layer — SQLite via sql.js (pure JS, no native deps).
 * Compatible with better-sqlite3 API style.
 */
const initSqlJs = require('sql.js');
const path = require('path');
const fs = require('fs');

let db = null;
let SQL = null;
const DB_PATH = path.join(__dirname, '..', 'data', 'fee-detective.db');

class Statement {
  constructor(sql) {
    this.sql = sql;
    this.stmt = null;
  }
  bind(...params) {
    this.stmt = db.prepare(this.sql);
    if (params.length > 0) this.stmt.bind(params);
    return this;
  }
  get() {
    if (!this.stmt) this.stmt = db.prepare(this.sql);
    if (this.stmt.step()) {
      const obj = this.stmt.getAsObject();
      this.stmt.reset();
      return obj;
    }
    this.stmt.reset();
    return undefined;
  }
  all() {
    const results = [];
    if (!this.stmt) this.stmt = db.prepare(this.sql);
    while (this.stmt.step()) results.push(this.stmt.getAsObject());
    this.stmt.reset();
    return results;
  }
  run(...params) {
    if (!this.stmt) this.stmt = db.prepare(this.sql);
    this.stmt.bind(params);
    this.stmt.step();
    this.stmt.reset();
    // IMPORTANT: query last_insert_rowid BEFORE saveDB() - db.export() resets it to 0
    let lastInsertRowid = null;
    try {
      const idStmt = db.prepare('SELECT last_insert_rowid() as id');
      if (idStmt.step()) { lastInsertRowid = idStmt.getAsObject().id; }
      idStmt.free();
    } catch(e) {
      console.error('[DB] lastInsertRowid error:', e.message);
    }
    saveDB();
    return { changes: db.getRowsModified(), lastInsertRowid };
  }
}

function prepare(sql) {
  return new Statement(sql);
}

function saveDB() {
  if (!db) return;
  try {
    const data = db.export();
    const buffer = Buffer.from(data);
    fs.writeFileSync(DB_PATH, buffer);
  } catch (err) {
    console.error('[DB] Save failed:', err.message);
  }
}

function getDB() {
  return { prepare, saveDB, getDatabase: () => db };
}

async function initDB() {
  SQL = await initSqlJs();

  if (fs.existsSync(DB_PATH)) {
    const fileBuffer = fs.readFileSync(DB_PATH);
    db = new SQL.Database(fileBuffer);
    console.log('[DB] Loaded existing database');
  } else {
    db = new SQL.Database();
    console.log('[DB] Created new database');
  }

  // Enable WAL mode via pragma
  db.run('PRAGMA journal_mode=WAL');

  // Create tables
  db.run(`CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL DEFAULT '',
    password TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    file_type TEXT NOT NULL,
    file_name TEXT,
    raw_data TEXT,
    analysis_result TEXT,
    anomaly_count INTEGER DEFAULT 0,
    total_fees REAL DEFAULT 0,
    reported_fees REAL DEFAULT 0,
    discrepancy REAL DEFAULT 0,
    risk_level TEXT DEFAULT 'unknown',
    status TEXT DEFAULT 'pending',
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id)
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS anomalies (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    report_id INTEGER NOT NULL,
    type TEXT NOT NULL,
    severity TEXT DEFAULT 'medium',
    description TEXT,
    detail TEXT,
    suggested_action TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (report_id) REFERENCES reports(id)
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS alerts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    alert_type TEXT NOT NULL,
    title TEXT NOT NULL,
    message TEXT,
    read INTEGER DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id)
  )`);

  saveDB();
  console.log('[DB] Tables ready');
  return getDB();
}

module.exports = { initDB, getDB, saveDB };
