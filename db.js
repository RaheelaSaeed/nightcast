'use strict';
// Permanent storage. Uses SQLite (built into Node 22.5+). On older Node it falls back to a JSON file.
const fs = require('fs'), path = require('path');
const file = () => process.env.DB_PATH || path.join(__dirname, 'data', 'nightcast.db');
const MAX = 50;
let impl;

function sqliteStore() {
  const { DatabaseSync } = require('node:sqlite');
  fs.mkdirSync(path.dirname(file()), { recursive: true });
  const db = new DatabaseSync(file());
  db.exec(`PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS nights (
      id TEXT PRIMARY KEY, at TEXT NOT NULL, score INTEGER NOT NULL, label TEXT NOT NULL, input TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS nights_at ON nights(at DESC);`);
  const q = {
    list: db.prepare('SELECT id, at, score, label, input FROM nights ORDER BY at DESC LIMIT ?'),
    add: db.prepare('INSERT INTO nights (id, at, score, label, input) VALUES (?, ?, ?, ?, ?)'),
    trim: db.prepare('DELETE FROM nights WHERE id NOT IN (SELECT id FROM nights ORDER BY at DESC LIMIT ?)'),
    del: db.prepare('DELETE FROM nights WHERE id = ?'),
    clear: db.prepare('DELETE FROM nights')
  };
  return {
    kind: 'sqlite',
    list: () => q.list.all(MAX).map(r => ({ ...r, input: JSON.parse(r.input) })),
    add: r => { q.add.run(r.id, r.at, r.score, r.label, JSON.stringify(r.input)); q.trim.run(MAX); },
    remove: id => q.del.run(id).changes > 0,
    clear: () => { q.clear.run(); }
  };
}

function jsonStore() {
  const read = () => { try { const d = JSON.parse(fs.readFileSync(file(), 'utf8')); return Array.isArray(d) ? d : []; } catch { return []; } };
  const write = rows => { fs.mkdirSync(path.dirname(file()), { recursive: true }); fs.writeFileSync(file(), JSON.stringify(rows)); };
  return {
    kind: 'json',
    list: read,
    add: r => write([r, ...read()].slice(0, MAX)),
    remove: id => { const a = read(), b = a.filter(r => r.id !== id); write(b); return a.length !== b.length; },
    clear: () => write([])
  };
}

function get() {
  if (!impl) {
    try { impl = sqliteStore(); }
    catch { impl = jsonStore(); }
  }
  return impl;
}
module.exports = { get };