'use strict';
// Zero-dependency HTTP server: REST API + static files. Run: npm start
const http = require('http'), fs = require('fs'), path = require('path');
const { predict, validate } = require('./model');

const PUB = path.join(__dirname, 'public');
const MAX_BODY = 10 * 1024;
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.png': 'image/png', '.json': 'application/json' };
const db = require('./db');
const csvCell = v => '"' + String(v).replace(/"/g, '""') + '"';

function send(res, code, body, type = 'application/json; charset=utf-8') {
  res.writeHead(code, { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cache-Control': type.startsWith('application/json') ? 'no-store' : 'no-cache' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > MAX_BODY) { reject(Object.assign(new Error('Request too large'), { code: 413 })); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString() || '{}')); } catch { reject(Object.assign(new Error('Body must be valid JSON'), { code: 400 })); } });
    req.on('error', reject);
  });
}

async function api(req, res, route) {
  if (route === '/api/health' && req.method === 'GET') return send(res, 200, { ok: true });
  if (route === '/api/history' && req.method === 'GET') return send(res, 200, db.get().list());
  if (route === '/api/history' && req.method === 'DELETE') { db.get().clear(); return send(res, 200, { ok: true }); }
  if (route.startsWith('/api/history/') && req.method === 'DELETE') {
    const id = decodeURIComponent(route.slice(13));
    return db.get().remove(id) ? send(res, 200, { ok: true }) : send(res, 404, { error: 'Not found' });
  }
  if (route === '/api/export.csv' && req.method === 'GET') {
    const rows = db.get().list().map(r => [r.at, r.score, r.label, r.input.duration, r.input.variation, r.input.caffeine, r.input.screen, r.input.stress, r.input.exercise].map(csvCell).join(','));
    return send(res, 200, ['saved_at,score,rating,hours,bedtime_variation,caffeine,screen_min,stress,exercise_min', ...rows].join('\n'), 'text/csv; charset=utf-8');
  }
  if (route === '/api/predict' && req.method === 'POST') {
    const body = await readBody(req), input = body && body.input;
    const errors = validate(input);
    if (errors.length) return send(res, 400, { errors });
    const result = predict(input);
    if (body.save === true) {
      const row = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), at: new Date().toISOString(), input, score: result.score, label: result.label };
      db.get().add(row);
    }
    return send(res, 200, result);
  }
  return send(res, ['/api/health', '/api/history', '/api/predict', '/api/export.csv'].includes(route) ? 405 : 404, { error: 'Not found' });
}

function serveStatic(req, res, route) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'Method not allowed' });
  let rel; try { rel = decodeURIComponent(route); } catch { return send(res, 400, { error: 'Bad request' }); }
  const file = path.join(PUB, rel === '/' ? 'index.html' : rel);
  if (!file.startsWith(PUB + path.sep)) return send(res, 403, { error: 'Forbidden' });
  fs.readFile(file, (err, data) => {
    if (err) return send(res, 404, 'Page not found', 'text/plain; charset=utf-8');
    send(res, 200, req.method === 'HEAD' ? '' : data, MIME[path.extname(file)] || 'application/octet-stream');
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const route = new URL(req.url, 'http://localhost').pathname;
    if (route.startsWith('/api/')) await api(req, res, route); else serveStatic(req, res, route);
  } catch (e) {
    if (!res.headersSent) send(res, e.code === 400 || e.code === 413 ? e.code : 500, { error: e.code ? e.message : 'Server error' });
  }
});

module.exports = server;
if (require.main === module) {
  const port = +process.env.PORT || 3000;
  server.listen(port, () => console.log(`Nightcast running at http://localhost:${port} (storage: ${db.get().kind})`));
}