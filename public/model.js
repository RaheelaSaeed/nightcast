'use strict';
// Scoring model: pure functions, no I/O, so it can be unit-tested (see test/).
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

const FACTORS = [
  { key: 'duration', name: 'Sleep duration', min: 4, max: 11, best: 0, tip: 'Aim for about 7.5 to 8 hours of sleep.', pts: v => -clamp(Math.abs(v - 7.75) * 9, 0, 30) },
  { key: 'variation', name: 'Bedtime variation', min: 0, max: 120, best: 0, tip: 'Go to bed within 30 minutes of the same time each night.', pts: v => -(v / 120) * 12 },
  { key: 'caffeine', name: 'Afternoon caffeine', min: 0, max: 6, best: 0, tip: 'Skip caffeine after noon.', pts: v => -v * 4 },
  { key: 'screen', name: 'Screens before bed', min: 0, max: 60, best: 0, tip: 'Switch screens off an hour before bed.', pts: v => -(v / 60) * 14 },
  { key: 'stress', name: 'Daytime stress', min: 1, max: 10, best: 0, tip: 'Try a 10-minute wind-down, such as slow breathing or writing tomorrow’s to-do list.', pts: v => -((v - 1) / 9) * 16 },
  { key: 'exercise', name: 'Exercise', min: 0, max: 90, best: 8, tip: 'Add a 30 to 45 minute walk or workout.', pts: v => 8 * Math.max(0, 1 - Math.abs(v - 45) / 60) }
];

function validate(input) {
  if (!input || typeof input !== 'object') return ['input must be an object'];
  const errors = [];
  for (const f of FACTORS) {
    const v = input[f.key];
    if (typeof v !== 'number' || !Number.isFinite(v) || v < f.min || v > f.max)
      errors.push(`${f.key} must be a number between ${f.min} and ${f.max}`);
  }
  return errors;
}

// Stages: 0 awake, 1 REM, 2 light, 3 deep. Points are [minute, stage].
function hypnogram(score, hours) {
  const total = hours * 60, cycles = Math.max(1, Math.round(total / 90));
  const share = clamp(score / 100, 0.1, 1);
  const pts = [[0, 0], [1, 2]];
  let t = 15;
  for (let k = 0; k < cycles; k++) {
    const len = total / cycles, deep = len * 0.3 * share * (k < 2 ? 1.3 : 0.5), rem = len * 0.2 * (1 + k * 0.2);
    const light = Math.max(5, len - deep - rem);
    pts.push([t, 2]); t += light / 2; pts.push([t, 3]); t += deep; pts.push([t, 2]); t += light / 2; pts.push([t, 1]); t += rem;
    if (score < 75 && k % 2 === 1) { pts.push([t, 0]); t += 3 + (75 - score) / 8; }
  }
  pts.push([t, 0]);
  return { total: Math.round(t), points: pts.map(([m, s]) => [Math.round(m), s]) };
}

function predict(input) {
  const factors = FACTORS.map(f => {
    const p = f.pts(input[f.key]);
    return { key: f.key, name: f.name, points: +p.toFixed(1), gain: +(f.best - p).toFixed(1) };
  });
  const score = Math.round(clamp(100 + factors.reduce((a, f) => a + f.points, 0), 0, 100));
  const label = score >= 85 ? 'Excellent' : score >= 70 ? 'Good' : score >= 50 ? 'Fair' : 'Poor';
  const top = [...factors].sort((a, b) => b.gain - a.gain)[0];
  return {
    score, label, factors,
    metrics: {
      efficiency: Math.round(clamp(70 + score * 0.28, 70, 98)),
      latency: Math.round(8 + (100 - score) * 0.3),
      deep: Math.round(8 + score * 0.12),
      rem: Math.round(15 + score * 0.08)
    },
    tip: top.gain >= 2 ? { key: top.key, gain: Math.round(top.gain), text: FACTORS.find(f => f.key === top.key).tip } : null,
    hypnogram: hypnogram(score, input.duration)
  };
}

if (typeof module !== 'undefined' && module.exports) module.exports = { predict, validate, FACTORS };
else window.Nightcast = { predict, validate, FACTORS };