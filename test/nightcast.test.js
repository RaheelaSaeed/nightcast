'use strict';
const test = require('node:test'), assert = require('node:assert');
const os = require('os'), path = require('path');
process.env.DB_PATH = path.join(os.tmpdir(), `nightcast-${process.pid}.db`);
const { predict, validate } = require('../model');
const server = require('../server');

const ideal = { duration: 7.75, variation: 0, caffeine: 0, screen: 0, stress: 1, exercise: 45 };
const worst = { duration: 4, variation: 120, caffeine: 6, screen: 60, stress: 10, exercise: 0 };

test('FR-2 validation accepts good input and rejects bad input', () => {
  assert.equal(validate(ideal).length, 0);
  assert.ok(validate({}).length > 0);
  assert.ok(validate({ ...ideal, stress: 11 }).length > 0);
  assert.ok(validate({ ...ideal, duration: 'eight' }).length > 0);
});
test('FR-3 ideal habits score 100 and more caffeine lowers the score', () => {
  assert.equal(predict(ideal).score, 100);
  assert.ok(predict({ ...ideal, caffeine: 4 }).score < 100);
});
test('FR-3 score always stays between 0 and 100', () => {
  const s = predict(worst).score;
  assert.ok(s >= 0 && s <= 100);
});
test('FR-4 rating labels follow the score bands', () => {
  assert.equal(predict(ideal).label, 'Excellent');
  assert.equal(predict(worst).label, 'Poor');
});
test('FR-5/6 metrics and hypnogram are returned', () => {
  const r = predict(ideal);
  assert.ok(r.metrics.efficiency >= 70 && r.hypnogram.points.length > 4);
});
test('FR-7 tip names the habit with the biggest gain', () => {
  assert.equal(predict(ideal).tip, null);
  assert.equal(predict({ ...ideal, caffeine: 6 }).tip.key, 'caffeine');
});
test('FR-8/9/10 API saves, lists and clears history', async () => {
  const srv = server.listen(0);
  const base = `http://localhost:${srv.address().port}`;
  const post = (b) => fetch(base + '/api/predict', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) });
  try {
    assert.equal((await post({ input: { ...ideal, stress: 99 } })).status, 400);
    assert.equal((await post({ input: ideal, save: true })).status, 200);
    const rows = await (await fetch(base + '/api/history')).json();
    assert.equal(rows.length, 1);
    assert.match(await (await fetch(base + '/api/export.csv')).text(), /saved_at,score/);
    assert.equal((await fetch(base + '/api/history/' + rows[0].id, { method: 'DELETE' })).status, 200);
    assert.equal((await fetch(base + '/api/history/nope', { method: 'DELETE' })).status, 404);
    await post({ input: ideal, save: true });
    await fetch(base + '/api/history', { method: 'DELETE' });
    assert.equal((await (await fetch(base + '/api/history')).json()).length, 0);
    assert.equal((await fetch(base + '/api/health')).status, 200);
  } finally { srv.close(); }
});