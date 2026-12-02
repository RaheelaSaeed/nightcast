(() => {
  const $ = s => document.querySelector(s);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const hm = v => { let h = Math.floor(v), m = Math.round((v - h) * 60); if (m === 60) { h++; m = 0; } return h + ' h' + (m ? ' ' + m + ' min' : ''); };
  const F = [
    { k: 'duration', l: 'Sleep duration', h: 'Average hours asleep per night', min: 4, max: 11, step: .25, v: 7, f: hm },
    { k: 'variation', l: 'Bedtime variation', h: 'How much your bedtime shifts from night to night', min: 0, max: 120, step: 5, v: 30, f: v => v ? '±' + v + ' min' : 'None' },
    { k: 'caffeine', l: 'Afternoon caffeine', h: 'Caffeinated drinks after noon', min: 0, max: 6, step: 1, v: 1, f: v => v || 'None' },
    { k: 'screen', l: 'Screens before bed', h: 'Minutes on a screen in the last hour', min: 0, max: 60, step: 5, v: 30, f: v => v ? v + ' min' : 'None' },
    { k: 'stress', l: 'Daytime stress', h: '1 is calm, 10 is overwhelmed', min: 1, max: 10, step: 1, v: 5, f: v => v + ' / 10' },
    { k: 'exercise', l: 'Exercise', h: 'Minutes of activity on a typical day', min: 0, max: 90, step: 5, v: 25, f: v => v ? v + ' min' : 'None' }
  ];
  const P = {
    rested: { duration: 8, variation: 10, caffeine: 0, screen: 5, stress: 3, exercise: 45 },
    student: { duration: 6, variation: 60, caffeine: 3, screen: 45, stress: 8, exercise: 15 },
    owl: { duration: 6.5, variation: 90, caffeine: 2, screen: 60, stress: 6, exercise: 10 }
  };
  const D = Object.fromEntries(F.map(f => [f.k, f.v]));
  const C = 339.3, NM = window.Nightcast, LS = 'nightcast-history';
  let serverOK = location.protocol.startsWith('http');
  const lsGet = () => { try { return JSON.parse(localStorage.getItem(LS)) || []; } catch { return []; } };
  const lsSet = r => { try { localStorage.setItem(LS, JSON.stringify(r.slice(0, 50))); } catch { /* storage blocked */ } };

  $('#fields').innerHTML = F.map(f => `<div class="f"><label for="${f.k}">${f.l}</label><output id="o_${f.k}" for="${f.k}"></output><input class="n" id="n_${f.k}" type="number" min="${f.min}" max="${f.max}" step="${f.step}" value="${f.v}" aria-label="${f.l}, type a number"><input id="${f.k}" type="range" min="${f.min}" max="${f.max}" step="${f.step}" value="${f.v}" aria-describedby="h_${f.k}"><p id="h_${f.k}">${f.h}</p></div>`).join('');
  $('#form').addEventListener('submit', e => e.preventDefault());

  const read = () => Object.fromEntries(F.map(f => [f.k, +$('#' + f.k).value]));
  const status = m => { $('#status').textContent = m; };
  const netMsg = () => 'Something went wrong while saving. Please try again.';

  async function saveNight() {
    const input = read(), res = NM.predict(input);
    if (serverOK) {
      try {
        const r = await fetch('/api/predict', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ input, save: true }) });
        if (r.ok) return; serverOK = false;
      } catch { serverOK = false; }
    }
    lsSet([{ id: Date.now().toString(36), at: new Date().toISOString(), input, score: res.score, label: res.label }, ...lsGet()]);
  }
  async function loadHistory() {
    if (serverOK) { try { const r = await fetch('/api/history'); if (r.ok) return await r.json(); } catch { /* use local copy */ } serverOK = false; }
    return lsGet();
  }

  function draw(d) {
    const col = d.score >= 70 ? 'var(--good)' : d.score >= 50 ? 'var(--warn)' : 'var(--bad)';
    $('#score').textContent = d.score;
    $('#label').textContent = d.label + ' forecast';
    $('#ring').style.strokeDashoffset = C * (1 - d.score / 100); $('#ring').style.stroke = col;
    document.querySelector('.gauge').setAttribute('aria-label', 'Sleep score ' + d.score + ' out of 100');
    $('#m_eff').textContent = d.metrics.efficiency + '%';
    $('#m_lat').textContent = d.metrics.latency + ' min';
    $('#m_deep').textContent = d.metrics.deep + '%';
    $('#m_rem').textContent = d.metrics.rem + '%';
    $('#tip').textContent = d.tip ? `Biggest win (+${d.tip.gain} points): ${d.tip.text}` : 'Your habits are well balanced. Keep them up.';
    $('#drivers').innerHTML = d.factors.map(f => {
      const pos = f.points > 0, w = Math.min(50, Math.abs(f.points) / 30 * 50);
      return `<li><span>${esc(f.name)}</span><div class="bar2"><i style="${pos ? 'left' : 'right'}:50%;width:${w}%;background:var(--${pos ? 'good' : 'bad'})"></i></div><em>${pos ? '+' : ''}${f.points.toFixed(1).replace('-', '−')}</em></li>`;
    }).join('');
    const W = 600, L = 44, H = 124, T = 8, tot = d.hypnogram.total || 1;
    const x = m => L + m / tot * (W - L - 6), y = s => T + s * (H - T - 8) / 3;
    let g = ['Awake', 'REM', 'Light', 'Deep'].map((n, i) => `<line class="gl" x1="${L}" x2="${W - 6}" y1="${y(i)}" y2="${y(i)}"/><text x="0" y="${y(i) + 4}">${n}</text>`).join('');
    for (let m = 60; m < tot; m += 60) g += `<line class="gv" x1="${x(m)}" x2="${x(m)}" y1="${T}" y2="${y(3)}"/><text x="${x(m)}" y="146" text-anchor="middle">${m / 60} h</text>`;
    const path = d.hypnogram.points.map(([m, s], i) => i ? `H${x(m).toFixed(1)}V${y(s).toFixed(1)}` : `M${x(m).toFixed(1)} ${y(s).toFixed(1)}`).join('');
    $('#hyp').innerHTML = g + `<path d="${path}"/>`;
  }

  let timer;
  const run = () => draw(NM.predict(read()));
  function update() {
    F.forEach(f => {
      const el = $('#' + f.k), v = +el.value;
      $('#o_' + f.k).textContent = f.f(v); $('#n_' + f.k).value = v;
      el.style.setProperty('--p', (v - f.min) / (f.max - f.min) * 100 + '%');
      el.setAttribute('aria-valuetext', String(f.f(v)));
    });
    document.querySelectorAll('.presets [data-p]').forEach(b => b.setAttribute('aria-pressed', Object.entries(P[b.dataset.p]).every(([k, v]) => +$('#' + k).value === v)));
    clearTimeout(timer); timer = setTimeout(run, 40);
  }
  const apply = p => { F.forEach(f => { $('#' + f.k).value = p[f.k]; }); update(); };

  async function history() {
    const h = await loadHistory();
    $('#hist tbody').innerHTML = h.map(r => `<tr><td>${esc(new Date(r.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }))}</td><td>${hm(r.input.duration)}</td><td>${+r.score}</td><td>${esc(r.label)}</td><td><button class="del" type="button" data-id="${esc(r.id)}" aria-label="Delete this night">✕</button></td></tr>`).join('');
    $('#empty').hidden = h.length > 0; $('.tablewrap').hidden = h.length === 0; $('#clear').hidden = h.length === 0; $('#csv').hidden = !serverOK || h.length === 0;
    $('#hstats').hidden = h.length === 0;
    if (h.length) { const sc = h.map(r => +r.score); $('#s_n').textContent = h.length; $('#s_avg').textContent = Math.round(sc.reduce((x, y) => x + y, 0) / sc.length); $('#s_best').textContent = Math.max(...sc); }
    $('#where').textContent = serverOK ? 'Saved permanently in the database.' : 'Saved in this browser.';
  }

  F.forEach(f => {
    $('#' + f.k).addEventListener('input', update);
    $('#n_' + f.k).addEventListener('change', e => { const n = Math.min(f.max, Math.max(f.min, Math.round((+e.target.value || f.min) / f.step) * f.step)); $('#' + f.k).value = n; update(); });
  });
  document.querySelectorAll('.presets [data-p]').forEach(b => b.addEventListener('click', () => apply(P[b.dataset.p])));
  $('#reset').addEventListener('click', () => apply(D));
  $('#save').addEventListener('click', async e => {
    const b = e.currentTarget; b.disabled = true;
    try { await saveNight(); status(''); await history(); b.textContent = 'Saved ✓'; setTimeout(() => { b.textContent = 'Save this night'; }, 1800); }
    catch (err) { status(netMsg(err)); }
    b.disabled = false;
  });
  $('#clear').addEventListener('click', async () => {
    if (serverOK) { try { await fetch('/api/history', { method: 'DELETE' }); } catch { /* ignore */ } }
    lsSet([]);
    history();
  });
  $('#hist tbody').addEventListener('click', async e => {
    const b = e.target.closest('.del'); if (!b) return;
    if (serverOK) { try { await fetch('/api/history/' + encodeURIComponent(b.dataset.id), { method: 'DELETE' }); } catch { /* ignore */ } }
    lsSet(lsGet().filter(r => r.id !== b.dataset.id));
    history();
  });
  const root = document.documentElement, tb = $('#theme');
  const setTheme = t => { root.dataset.theme = t; tb.textContent = t === 'dark' ? '☀ Light' : '☾ Night'; tb.setAttribute('aria-label', 'Switch to ' + (t === 'dark' ? 'light' : 'night') + ' theme'); $('meta[name=theme-color]').content = t === 'dark' ? '#0A1030' : '#F3F5FF'; try { localStorage.setItem('nc-theme', t); } catch { /* ignore */ } };
  let saved; try { saved = localStorage.getItem('nc-theme'); } catch { /* ignore */ }
  setTheme(saved || 'dark');
  tb.addEventListener('click', () => setTheme(root.dataset.theme === 'dark' ? 'light' : 'dark'));
  const bed = () => {
    const v = $('#wake').value, box = $('#times');
    if (!/^\d{2}:\d{2}$/.test(v)) { box.innerHTML = '<p class="empty">Enter your wake-up time to see your bedtimes.</p>'; return; }
    const [hh, mm] = v.split(':').map(Number), wake = hh * 60 + mm;
    box.innerHTML = [[6, '9 hours of sleep'], [5, '7.5 hours of sleep'], [4, '6 hours of sleep']].map(([c, t], i) => {
      const m = (((wake - c * 90 - 15) % 1440) + 1440) % 1440, d = new Date(2000, 0, 1, Math.floor(m / 60), m % 60);
      return `<div${i === 1 ? ' class="best"' : ''}><b>${d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</b><span>${t}${i === 1 ? ' (best)' : ''}</span></div>`;
    }).join('');
  };
  $('#wake').addEventListener('input', bed);
  update(); history(); bed();
})();