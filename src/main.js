import '@fontsource-variable/fraunces';
import '@fontsource/ibm-plex-sans/400.css';
import '@fontsource/ibm-plex-sans/500.css';
import '@fontsource/ibm-plex-sans/600.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import './style.css';
import { Chart, registerables } from 'chart.js';
import DATA from './data/gdp.json';
import { ols, olsMulti, speed, mean, sd, median, quantile } from './stats.js';
import { simulate, lambdaOf, halfLife, steadyK } from './solow.js';
import SDGDATA from './data/sdg.json';
import { INDICATORS, assess, progressConvergence, TARGET_YEAR, effTarget, f as tfm, finv } from './sdg.js';

Chart.register(...registerables);
const $ = s => document.querySelector(s);
const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MINUS = '\u2212';
const num = (v, d = 2) => (v < 0 ? MINUS : '') + Math.abs(v).toFixed(d);
const sgn = (v, d = 1) => (v < 0 ? MINUS : '+') + Math.abs(v).toFixed(d);
const usd = v => '$' + Math.round(v).toLocaleString('en-US');
const usdK = v => (v >= 1000 ? '$' + (v / 1000).toFixed(v >= 10000 ? 0 : 1) + 'k' : '$' + Math.round(v));
const pv = p => (p < 0.001 ? 'p < 0.001' : 'p = ' + p.toFixed(3));

const YEARS = DATA.years, Y0 = YEARS[0], LAST = YEARS.at(-1);
const REGIONS = ['Africa', 'Asia', 'Europe', 'North America', 'South America', 'Oceania'];
const rkey = r => r.replace(' ', '');
const rcol = r => css('--r-' + rkey(r));
const G20 = new Set('ARG AUS BRA CAN CHN FRA DEU IND IDN ITA JPN MEX RUS SAU ZAF KOR TUR GBR USA'.split(' '));
const BY = Object.fromEntries(DATA.countries.map(c => [c.c, c]));
const BYNAME = Object.fromEntries(DATA.countries.map(c => [c.n.toLowerCase(), c]));
const yi = y => y - Y0;

// ---------- state ----------
const S = { start: 2000, end: 2024, regions: new Set(REGIONS), g20: false, visual: 'scatter', measure: {}, aux: {}, sel: 'IND', sdg: 'U5MR', sdgVisual: 'status', target: 'sdg81', custom: null, solow: { mode: 'cond', a: 0.33, s: 0.2, n: 0.01, g: 0.02, d: 0.05, ratio: 0.1, sPoor: 0.12 } };
try {
  const h = new URLSearchParams(location.hash.slice(1));
  if (BY[h.get('c')]) S.sel = h.get('c');
  const s = +h.get('s'), e = +h.get('e');
  if (s >= 1990 && s <= 2020) S.start = s; if (e >= 2000 && e <= LAST) S.end = e;
  if (['scatter', 'bars', 'hist', 'donut', 'lines'].includes(h.get('v'))) S.visual = h.get('v');
} catch { /* ignore bad hash */ }
if (S.end - S.start < 5) S.start = S.end - 5;

// ---------- model ----------
let R = { rows: [], model: null, raw: null, us: null };
function build() {
  const a = S.start, b = S.end, T = b - a, ia = yi(a), ib = yi(b);
  const rows = [];
  for (const c of DATA.countries) {
    if (!S.regions.has(c.r) || (S.g20 && !G20.has(c.c))) continue;
    const v0 = c.v[ia], v1 = c.v[ib]; if (v0 == null || v1 == null) continue;
    rows.push({ c: c.c, n: c.n, r: c.r, y0: v0, y1: v1, x: Math.log(v0), g: (100 * (Math.log(v1) - Math.log(v0))) / T });
  }
  const us = BY.USA, usG = (100 * (Math.log(us.v[ib]) - Math.log(us.v[ia]))) / T;
  for (const r of rows) { r.rel0 = (r.y0 / us.v[ia]) * 100; r.rel1 = (r.y1 / us.v[ib]) * 100; }
  const counts = {}; rows.forEach(r => (counts[r.r] = (counts[r.r] || 0) + 1));
  const regs = Object.keys(counts).sort((p, q) => counts[q] - counts[p]);
  let model = null, raw = null;
  if (rows.length > regs.length + 3) {
    const X = rows.map(r => [r.x, ...regs.slice(1).map(g => (r.r === g ? 1 : 0))]);
    model = olsMulti(X, rows.map(r => r.g));
    raw = ols(rows.map(r => r.x), rows.map(r => r.g));
    if (model) {
      model.slope = model.beta[1]; model.sp = speed(model.slope / 100, T); model.regs = regs;
      model.eff = Object.fromEntries(regs.map((g, j) => [g, j === 0 ? 0 : model.beta[1 + j]]));
      rows.forEach((r, i) => { r.fit = model.fitted[i]; r.res = model.resid[i]; });
      const mx = {}, mg = {}; regs.forEach(g => { const s = rows.filter(r => r.r === g); mx[g] = mean(s.map(r => r.x)); mg[g] = mean(s.map(r => r.g)); });
      rows.forEach(r => { r.xt = r.x - mx[r.r]; r.gt = r.g - mg[r.r]; });
      model.rawSp = raw ? speed(raw.slope / 100, T) : null;
    }
  }
  const sig = y => { const v = rows.map(r => BY[r.c].v[yi(y)]).filter(v => v != null).map(Math.log); return v.length > 2 ? sd(v) : null; };
  R = { rows, model, raw, us: { g: usG, y0: us.v[ia], y1: us.v[ib] }, T, sigma: [sig(a), sig(b)] };
}

// ---------- header, controls ----------
function renderHero() {
  const { model: m, raw, T, rows } = R;
  $('#h-n').textContent = rows.length;
  if (!m) { $('#verdict').textContent = 'Too few countries selected'; $('#verdict-sub').textContent = 'Pick more regions to estimate the model.'; return; }
  const sp = m.sp, half = m.slope * Math.LN2;
  if (m.slope < 0 && m.p[1] < 0.05 && sp) {
    $('#verdict').textContent = `Within a region, poorer countries close about ${(sp.lambda * 100).toFixed(1)}% of the gap a year`;
    const rawTxt = raw ? (raw.slope < 0 && raw.p < 0.05 ? `Ignoring regions the slope is only ${num(raw.slope)}, so the catch-up is partly hidden by differences between regions.` : `Ignoring regions there is no clear catch-up at all (slope ${num(raw.slope)}, ${pv(raw.p)}): the catch-up only shows once regions are held fixed.`) : '';
    $('#verdict-sub').innerHTML = `Holding region fixed, each doubling of starting income is associated with <b>${num(Math.abs(half))} fewer percentage points</b> of annual growth over ${S.start}–${S.end}. At that speed, half of a gap closes in <b>${Math.round(sp.halfLife)} years</b>. ${rawTxt}`;
  } else {
    $('#verdict').textContent = 'No clear catch-up once regions are held fixed';
    $('#verdict-sub').innerHTML = `Over ${S.start}–${S.end} the slope on starting income is <b>${num(m.slope)}</b> (${pv(m.p[1])}), too weak or too noisy to call convergence.`;
  }
}
function renderKpis() {
  const { model: m, raw, sigma, rows } = R; if (!m) { $('#kpis').innerHTML = ''; return; }
  const sp = m.sp;
  $('#kpis').innerHTML = [
    ['Conditional slope β', num(m.slope), `${pv(m.p[1])} · se ${m.se[1].toFixed(2)}`],
    ['Speed of convergence', sp ? (sp.lambda * 100).toFixed(1) + '%' : 'none', sp ? `a year · half-life ${Math.round(sp.halfLife)} yrs · textbook ≈ 2%` : 'slope is not negative'],
    ['Model fit R²', Math.round(m.r2 * 100) + '%', raw ? `region effects raise it from ${Math.round(raw.r2 * 100)}%` : ''],
    ['Baseline slope, no controls', raw ? num(raw.slope) : '–', raw ? `${pv(raw.p)} · R² ${Math.round(raw.r2 * 100)}%` : ''],
    ['Income spread σ', sigma[0] && sigma[1] ? `${sigma[0].toFixed(2)} → ${sigma[1].toFixed(2)}` : '–', `${S.start} → ${S.end} · ${rows.length} countries`],
  ].map(([l, v, s]) => `<div class="kpi"><div class="kpi__l">${l}</div><div class="kpi__v">${v}</div><div class="kpi__s">${s}</div></div>`).join('');
}
function initControls() {
  const st = $('#start'), en = $('#end');
  const sync = () => { $('#period-out').textContent = `${S.start} – ${S.end}`; st.value = S.start; en.value = S.end; $('#prov').hidden = S.end < LAST; };
  st.oninput = () => { S.start = +st.value; if (S.end - S.start < 5) S.end = Math.min(LAST, S.start + 5); sync(); update(); };
  en.oninput = () => { S.end = +en.value; if (S.end - S.start < 5) S.start = S.end - 5; sync(); update(); };
  en.max = LAST;
  const presets = [['1990–latest', 1990, LAST - 1], ['2000–latest', 2000, LAST - 1], ['2010–latest', 2010, LAST - 1], ['SDG era 2015–', 2015, LAST - 1]];
  $('#presets').innerHTML = presets.map(([l, a, b], i) => `<button class="chip" data-i="${i}" type="button" aria-pressed="false">${l}</button>`).join('');
  $('#presets').onclick = e => { const i = e.target.dataset.i; if (i == null) return; S.start = presets[i][1]; S.end = presets[i][2]; sync(); update(); };
  $('#region-chips').innerHTML = REGIONS.map(r => `<button class="chip" data-r="${r}" type="button" aria-pressed="true" style="--c:var(--r-${rkey(r)})"><i></i>${r}</button>`).join('');
  $('#region-chips').onclick = e => {
    const b = e.target.closest('[data-r]'); if (!b) return; const r = b.dataset.r;
    if (S.regions.has(r)) { if (S.regions.size > 1) S.regions.delete(r); } else S.regions.add(r);
    update();
  };
  $('#group-chips').innerHTML = `<button class="chip" id="g20" type="button" aria-pressed="false">G20 members only</button><button class="chip" id="allr" type="button" aria-pressed="false">All regions</button>`;
  $('#g20').onclick = () => { S.g20 = !S.g20; update(); };
  $('#allr').onclick = () => { S.regions = new Set(REGIONS); S.g20 = false; update(); };
  $('#country-list').innerHTML = DATA.countries.map(c => `<option value="${esc(c.n)}"></option>`).join('');
  $('#country-input').onchange = e => { const c = BYNAME[e.target.value.trim().toLowerCase()]; if (c) select(c.c); };
  $('#theme').onclick = () => { const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = t; try { localStorage.setItem('cl-theme', t); } catch { /* private mode */ } update(); };
  sync();
}
function syncControls() {
  $('#start').value = S.start; $('#end').value = S.end; $('#period-out').textContent = `${S.start} – ${S.end}`; $('#prov').hidden = S.end < LAST;
  document.querySelectorAll('#region-chips .chip').forEach(b => b.setAttribute('aria-pressed', S.regions.has(b.dataset.r)));
  $('#g20').setAttribute('aria-pressed', S.g20); $('#allr').setAttribute('aria-pressed', S.regions.size === 6 && !S.g20);
  document.querySelectorAll('#presets .chip').forEach(b => { const [, a, e] = [0, ...[[1990, LAST - 1], [2000, LAST - 1], [2010, LAST - 1], [2015, LAST - 1]][b.dataset.i]]; b.setAttribute('aria-pressed', S.start === a && S.end === e); });
}

// ---------- main chart ----------
const VISUALS = { scatter: 'Scatter', bars: 'Bars', hist: 'Histogram', donut: 'Donut', lines: 'Lines' };
const MEASURES = {
  scatter: [['growth', 'Growth vs starting income']],
  bars: [['res', 'Over/under-performance vs model'], ['g', 'Annual growth'], ['y1', 'Income at end of period'], ['rel1', 'Income as % of U.S.']],
  hist: [['g', 'Annual growth'], ['y0', 'Starting income'], ['y1', 'Ending income']],
  donut: [['region', 'Countries by region'], ['tier', 'Start-income quarter'], ['band', 'Growth band'], ['catch', 'Catching up on the U.S.?'], ['perf', 'Above or below the model']],
  lines: [['sigma', 'Income spread σ over time'], ['regions', 'Median income by region'], ['sel', 'Selected country vs U.S.']],
};
const AUX = { scatter: [['cond', 'Within regions'], ['raw', 'Raw, no controls']], bars: [['top', 'Top 15'], ['bot', 'Bottom 15']] };
let chart = null;
const fontBase = () => ({ family: '"IBM Plex Sans", system-ui, sans-serif', size: 12 });

function chartDefaults() {
  Chart.defaults.color = css('--muted'); Chart.defaults.font = fontBase(); Chart.defaults.borderColor = css('--line');
  Chart.defaults.plugins.tooltip.backgroundColor = css('--ink'); Chart.defaults.plugins.tooltip.titleColor = css('--paper'); Chart.defaults.plugins.tooltip.bodyColor = css('--paper');
  Chart.defaults.plugins.tooltip.padding = 10; Chart.defaults.plugins.tooltip.cornerRadius = 8; Chart.defaults.animation = matchMedia('(prefers-reduced-motion: reduce)').matches ? false : { duration: 350 };
}
const axisTitle = t => ({ display: true, text: t, color: css('--muted'), font: { size: 11.5 } });
const selPlugin = { id: 'selLabel', afterDatasetsDraw(c) {
  const ds = c.data.datasets.findIndex(d => d.isSel); if (ds < 0) return; const pt = c.getDatasetMeta(ds).data[0]; if (!pt) return;
  const ctx = c.ctx, label = c.data.datasets[ds].data[0].n; ctx.save(); ctx.font = '600 12px "IBM Plex Sans"'; ctx.fillStyle = css('--ink');
  const w = ctx.measureText(label).width, right = pt.x + 14 + w < c.chartArea.right; ctx.textAlign = right ? 'left' : 'right'; ctx.textBaseline = 'middle';
  ctx.lineWidth = 4; ctx.strokeStyle = css('--surface'); ctx.strokeText(label, pt.x + (right ? 14 : -14), pt.y - 10); ctx.fillText(label, pt.x + (right ? 14 : -14), pt.y - 10); ctx.restore(); } };
const centerPlugin = text => ({ id: 'center', afterDraw(c) { const a = c.chartArea, ctx = c.ctx; ctx.save(); ctx.textAlign = 'center'; ctx.fillStyle = css('--ink'); ctx.font = '600 34px "Fraunces Variable", serif'; const cx = (a.left + a.right) / 2, cy = (a.top + a.bottom) / 2; ctx.fillText(text, cx, cy + 6); ctx.font = '12px "IBM Plex Sans"'; ctx.fillStyle = css('--muted'); ctx.fillText('countries', cx, cy + 26); ctx.restore(); } });

function legendOpts(extra = {}) { return { position: 'bottom', labels: { usePointStyle: true, boxWidth: 8, boxHeight: 8, padding: 14, color: css('--ink'), ...extra } }; }

function drawChart() {
  chartDefaults();
  const { rows, model: m } = R, v = S.visual, mk = S.measure[v] || MEASURES[v][0][0], aux = S.aux[v] || (AUX[v] ? AUX[v][0][0] : null);
  if (chart) { chart.destroy(); chart = null; }
  const cv = $('#chart'), ctx = cv.getContext('2d'); let cfg, title = '', sub = '', note = '', alt = '';
  if (!m || rows.length < 3) { $('#chart-title').textContent = 'Not enough countries'; $('#chart-sub').textContent = 'Widen the region or period filters.'; $('#chart-note').textContent = ''; ctx.clearRect(0, 0, cv.width, cv.height); return; }
  const pick = r => select(r.c);

  if (v === 'scatter') {
    const cond = aux === 'cond', xs = cond ? 'xt' : 'x', ys = cond ? 'gt' : 'g', slope = cond ? m.slope : R.raw.slope;
    const pts = r => ({ x: cond ? r.xt : r.y0, y: cond ? r.gt : r.g, c: r.c, n: r.n, r });
    const ds = m.regs.map(g => ({ label: g, data: rows.filter(r => r.r === g).map(pts), backgroundColor: rcol(g) + 'cc', borderColor: rcol(g), pointRadius: 4.5, pointHoverRadius: 7 }));
    const xv = rows.map(r => (cond ? r.xt : r.x)), x0 = Math.min(...xv), x1 = Math.max(...xv);
    let line;
    if (cond) line = [{ x: x0, y: slope * x0 }, { x: x1, y: slope * x1 }];
    else line = [{ x: Math.exp(x0), y: R.raw.intercept + slope * x0 }, { x: Math.exp(x1), y: R.raw.intercept + slope * x1 }];
    ds.push({ type: 'line', label: cond ? `Conditional slope ${num(slope)}` : `Raw slope ${num(slope)}`, data: line, borderColor: css('--ink'), borderWidth: 2, borderDash: [6, 4], pointRadius: 0, order: 0 });
    const sr = rows.find(r => r.c === S.sel);
    if (sr) ds.push({ isSel: true, label: 'Selected', data: [pts(sr)], pointRadius: 9, pointStyle: 'rectRot', backgroundColor: 'transparent', borderColor: css('--ink'), borderWidth: 2.5, order: -1 });
    const lim = cond ? Math.ceil(Math.max(Math.abs(x0), Math.abs(x1)) / Math.LN2) * Math.LN2 : null;
    cfg = { type: 'scatter', data: { datasets: ds }, plugins: [selPlugin], options: baseOpts({
      onClick: (e, els) => { const el = els.find(x => !chart.data.datasets[x.datasetIndex].isSel && chart.data.datasets[x.datasetIndex].type !== 'line'); if (el) pick(chart.data.datasets[el.datasetIndex].data[el.index].r); },
      scales: { x: cond ? { type: 'linear', min: -lim, max: lim, ticks: { stepSize: Math.LN2, callback: t => '×' + +Math.exp(t).toFixed(2) }, title: axisTitle('Starting income relative to the region average'), grid: { color: gridFn() } }
                      : { type: 'logarithmic', ticks: { callback: t => (/^[125]0*$/.test(String(t).replace(/\.0+$/, '')) ? usdK(t) : '') }, title: axisTitle('Income per person at start (log scale)'), grid: { color: gridFn() } },
        y: { title: axisTitle(cond ? 'Growth relative to the region average (pp a year)' : 'Average annual growth (% a year)'), grid: { color: gridFn(true) }, ticks: { callback: t => (t > 0 && !cond ? '+' : '') + String(t).replace('-', MINUS) } } },
      plugins: { legend: legendOpts(), tooltip: { filter: i => !i.dataset.isSel, callbacks: { title: i => i[0].raw.n || i[0].dataset.label, label: i => { const r = i.raw.r; return r ? [`${r.r}`, `Income ${usd(r.y0)} → ${usd(r.y1)}`, `Growth ${sgn(r.g)}% a year`, `Model expected ${sgn(r.fit)}% · ${r.res >= 0 ? 'beat' : 'missed'} by ${Math.abs(r.res).toFixed(1)} pp`] : i.dataset.label; } } } } }) };
    title = cond ? 'Poorer-than-their-region countries grew faster' : 'Raw view: all countries on one line';
    sub = cond ? `Each dot is a country after removing its region's average. The dashed line has slope ${num(m.slope)}: that is the conditional convergence estimate.` : `Without region effects the line is much flatter (${num(R.raw.slope)}, R² ${Math.round(R.raw.r2 * 100)}%).`;
    note = 'Click any dot to open the country. Click a region in the legend to hide it from the picture (the model still uses it; use the region chips above to filter the model).';
    alt = `Scatter of growth against starting income for ${rows.length} countries.`;
  } else if (v === 'bars') {
    const key = mk, top = aux === 'top', val = r => (key === 'res' ? r.res : key === 'g' ? r.g : key === 'y1' ? r.y1 : r.rel1);
    const sorted = [...rows].sort((p, q) => (top ? val(q) - val(p) : val(p) - val(q))).slice(0, 15);
    const f = key === 'y1' ? usd : key === 'rel1' ? x => x.toFixed(0) + '%' : x => sgn(x) + (key === 'res' ? ' pp' : '%');
    cfg = { type: 'bar', data: { labels: sorted.map(r => r.n), datasets: [{ data: sorted.map(val), backgroundColor: sorted.map(r => rcol(r.r) + (r.c === S.sel ? 'ff' : 'bb')), borderColor: sorted.map(r => (r.c === S.sel ? css('--ink') : 'transparent')), borderWidth: 2, borderRadius: 4 }] },
      options: baseOpts({ indexAxis: 'y', onClick: (e, els) => els[0] && pick(sorted[els[0].index]), scales: { x: { grid: { color: gridFn(true) }, ticks: { callback: t => (key === 'y1' ? usdK(t) : t) } }, y: { grid: { display: false }, ticks: { autoSkip: false, color: css('--ink') } } },
        plugins: { legend: { display: false }, tooltip: { callbacks: { title: i => sorted[i[0].dataIndex].n, label: i => { const r = sorted[i.dataIndex]; return [`${r.r}`, f(val(r))]; } } } } }) };
    const lbl = MEASURES.bars.find(x => x[0] === key)[1];
    title = `${top ? 'Top' : 'Bottom'} 15 countries: ${lbl.toLowerCase()}`;
    sub = key === 'res' ? `How far each country's growth was above (or below) what the conditional model expected for its starting income and region. Bars take their region's colour.` : `${S.start} to ${S.end}. Bars take their region's colour; the selected country has an outline.`;
    note = 'Click a bar to open the country.'; alt = title;
  } else if (v === 'hist') {
    const key = mk, log = key !== 'g', val = r => (log ? Math.log(r[key]) : r.g), vals = rows.map(val), lo0 = Math.min(...vals), hi0 = Math.max(...vals), NB = 14;
    const w = (hi0 - lo0) / NB || 1, bins = Array.from({ length: NB }, (_, i) => lo0 + i * w);
    const idx = x => Math.min(NB - 1, Math.floor((x - lo0) / w)), lab = i => (log ? `${usdK(Math.exp(bins[i]))}–${usdK(Math.exp(bins[i] + w))}` : `${sgn(bins[i])} to ${sgn(bins[i] + w)}`);
    const ds = m.regs.map(g => { const c = new Array(NB).fill(0); rows.filter(r => r.r === g).forEach(r => c[idx(val(r))]++); return { label: g, data: c, backgroundColor: rcol(g), borderWidth: 0 }; });
    cfg = { type: 'bar', data: { labels: bins.map((_, i) => lab(i)), datasets: ds }, options: baseOpts({ scales: { x: { stacked: true, grid: { display: false }, ticks: { maxRotation: 55, minRotation: 40, font: { size: 10.5 } } }, y: { stacked: true, grid: { color: gridFn(true) }, title: axisTitle('Number of countries') } }, plugins: { legend: legendOpts(), tooltip: { mode: 'index', callbacks: { footer: its => 'Total ' + its.reduce((s, i) => s + i.raw, 0) } } } }) };
    const med = median(rows.map(r => r[key]));
    title = { g: 'How growth is distributed', y0: 'Where countries started', y1: 'Where countries ended up' }[key];
    sub = key === 'g' ? `Median growth ${sgn(median(rows.map(r => r.g)))}% a year across ${rows.length} countries.` : `Median income ${usd(med)} (${key === 'y0' ? S.start : S.end}). Bins are equal widths on a log scale.`;
    note = 'Stacked by region: hover a column for the split.'; alt = title;
  } else if (v === 'donut') {
    let labels, data, colors;
    const count = (fn, cats, cols) => { labels = cats; data = cats.map(c => rows.filter(r => fn(r) === c).length); colors = cols; };
    if (mk === 'region') count(r => r.r, m.regs, m.regs.map(rcol));
    else if (mk === 'tier') { const q = [0.25, 0.5, 0.75].map(p => quantile(rows.map(r => r.y0).sort((a, b) => a - b), p)); const t = r => (r.y0 <= q[0] ? 0 : r.y0 <= q[1] ? 1 : r.y0 <= q[2] ? 2 : 3); count(t, [0, 1, 2, 3], ['#c8461a', '#e39a4a', '#7aa6a1', '#2a6f97']); labels = [`Poorest quarter (< ${usd(q[0])})`, `Lower-middle (to ${usd(q[1])})`, `Upper-middle (to ${usd(q[2])})`, `Richest quarter`]; }
    else if (mk === 'band') { const bands = [[-99, 0, 'Shrinking'], [0, 1, '0 to 1%'], [1, 2, '1 to 2%'], [2, 3, '2 to 3%'], [3, 4, '3 to 4%'], [4, 99, 'Above 4%']]; count(r => bands.findIndex(b => r.g >= b[0] && r.g < b[1]), bands.map((_, i) => i), ['#b3261e', '#d9824a', '#e5c25a', '#a8c46a', '#5ea35e', '#2f7a3e']); labels = bands.map(b => b[2]); }
    else if (mk === 'catch') count(r => (r.g > R.us.g ? 1 : 0), [1, 0], [css('--good'), css('--bad')]), labels = [`Faster than the U.S. (${sgn(R.us.g)}%)`, 'Slower than the U.S.'];
    else count(r => (r.res >= 0 ? 1 : 0), [1, 0], [css('--good'), css('--bad')]), labels = ['Above the model', 'Below the model'];
    cfg = { type: 'doughnut', data: { labels, datasets: [{ data, backgroundColor: colors, borderColor: css('--surface'), borderWidth: 3, hoverOffset: 8 }] }, plugins: [centerPlugin(rows.length)],
      options: baseOpts({ cutout: '62%', scales: {}, plugins: { legend: { ...legendOpts(), position: 'right' }, tooltip: { callbacks: { label: i => ` ${i.raw} countries · ${Math.round((i.raw / rows.length) * 100)}%` } } } }) };
    title = MEASURES.donut.find(x => x[0] === mk)[1]; sub = `${rows.length} countries with data in both ${S.start} and ${S.end}.`; note = ''; alt = title;
  } else {
    let ds = []; const labels = YEARS.filter(y => y >= S.start && y <= S.end); let ylog = false, ytitle = '';
    if (mk === 'sigma') { ds = [{ label: 'σ of ln income', data: labels.map(y => { const a = rows.map(r => BY[r.c].v[yi(y)]).filter(x => x != null).map(Math.log); return a.length > 2 ? +sd(a).toFixed(3) : null; }), borderColor: css('--accent'), backgroundColor: css('--accent') + '22', fill: true, tension: .1, pointRadius: 0, borderWidth: 2.5 }]; ytitle = 'Standard deviation of log income'; title = 'Is the spread of incomes shrinking?'; sub = 'If σ falls, countries are becoming more alike (σ-convergence). It can stay flat even when poorer countries grow faster. The vertical axis does not start at zero.'; }
    else if (mk === 'regions') { ylog = true; ytitle = 'Median income per person'; ds = m.regs.map(g => ({ label: g, data: labels.map(y => { const a = rows.filter(r => r.r === g).map(r => BY[r.c].v[yi(y)]).filter(x => x != null); return a.length ? Math.round(median(a)) : null; }), borderColor: rcol(g), pointRadius: 0, borderWidth: 2.5, tension: .2 })); title = 'Median income by region'; sub = 'Log scale: equal vertical steps are equal percentage growth, so a steeper line means faster growth.'; }
    else { ylog = true; ytitle = 'Income per person'; const c = BY[S.sel]; ds = [{ label: c.n, data: labels.map(y => c.v[yi(y)]), borderColor: css('--accent'), borderWidth: 3, pointRadius: 0, tension: .2 }, { label: 'United States', data: labels.map(y => BY.USA.v[yi(y)]), borderColor: css('--ink'), borderDash: [6, 4], borderWidth: 2, pointRadius: 0 }, { label: 'Median of selected countries', data: labels.map(y => { const a = rows.map(r => BY[r.c].v[yi(y)]).filter(x => x != null); return a.length ? Math.round(median(a)) : null; }), borderColor: css('--muted'), borderWidth: 2, pointRadius: 0 }]; title = `${c.n} against the frontier`; sub = 'Log scale, so parallel lines mean equal growth and a converging pair moves together.'; }
    cfg = { type: 'line', data: { labels, datasets: ds }, options: baseOpts({ interaction: { mode: 'index', intersect: false }, scales: { x: { grid: { display: false }, ticks: { maxTicksLimit: 9 } }, y: { type: ylog ? 'logarithmic' : 'linear', title: axisTitle(ytitle), grid: { color: gridFn(true) }, ticks: { callback: t => (ylog ? (/^[125]0*$/.test(String(t)) ? usdK(t) : '') : t) } } }, plugins: { legend: legendOpts(), tooltip: { callbacks: { label: i => ` ${i.dataset.label}: ${ylog ? usd(i.raw) : i.raw}` } } } }) };
    note = ''; alt = title;
  }
  chart = new Chart(cv, cfg);
  $('#chart-title').textContent = title; $('#chart-sub').textContent = sub; $('#chart-note').textContent = note; cv.setAttribute('aria-label', alt);
}
const gridFn = zero => ctx => (zero && ctx.tick && ctx.tick.value === 0 ? css('--ink') : css('--line'));
function baseOpts(o) { return { responsive: true, maintainAspectRatio: false, ...o, plugins: { ...(o.plugins || {}) } }; }

function renderChartBar() {
  const v = S.visual;
  $('#visual-seg').innerHTML = Object.entries(VISUALS).map(([k, l]) => `<button type="button" data-v="${k}" aria-pressed="${k === v}">${l}</button>`).join('');
  const ms = MEASURES[v], cur = S.measure[v] || ms[0][0];
  $('#measure').innerHTML = ms.map(([k, l]) => `<option value="${k}" ${k === cur ? 'selected' : ''}>${l}</option>`).join(''); $('#measure').parentElement.hidden = ms.length < 2;
  const ax = AUX[v], seg = $('#aux-seg'); seg.hidden = !ax;
  if (ax) { const a = S.aux[v] || ax[0][0]; seg.innerHTML = ax.map(([k, l]) => `<button type="button" data-a="${k}" aria-pressed="${k === a}">${l}</button>`).join(''); }
}

// ---------- country panel ----------
function trendTarget(c, row) {
  const L = [...YEARS].reverse().find(y => y <= S.end && c.v[yi(y)] != null); if (L == null) return null;
  const yL = c.v[yi(L)], horizon = 2030 - L; const us = BY.USA, usL = us.v[yi(L)];
  const g = row ? row.g : null; if (g == null) return { none: true };
  const gUS = R.us.g;
  return { L, yL, horizon, g, gUS, usL };
}
function targetBlock(c, row) {
  const t = trendTarget(c, row); const T = S.target;
  const opts = `<select id="target-sel" aria-label="Target"><option value="sdg81" ${T === 'sdg81' ? 'selected' : ''}>SDG 8.1: grow 7% a year</option><option value="half" ${T === 'half' ? 'selected' : ''}>Reach 50% of U.S. income by 2030</option><option value="custom" ${T === 'custom' ? 'selected' : ''}>Custom income target</option></select>`;
  if (!t || t.none) return `<div class="target-pick">${opts}</div><div class="target-out">Needs data for both ${S.start} and ${S.end} to project a trend.</div>`;
  if (t.horizon <= 0) return `<div class="target-pick">${opts}</div><div class="target-out">Data already reach 2030, so this is no longer a forecast.</div>`;
  const proj = t.yL * Math.exp((t.g / 100) * t.horizon); let out = '';
  if (T === 'sdg81') {
    const need = 100 * Math.log(1.07), ok = t.g >= need;
    out = `<span class="big ${ok ? 'ok' : 'no'}">${ok ? 'On track' : 'Off track'}</span>Trend growth ${sgn(t.g)}% a year since ${S.start}, against a 7% benchmark (${need.toFixed(1)}% in log terms). At trend, income reaches <b>${usd(proj)}</b> in 2030; at 7% it would reach ${usd(t.yL * Math.exp((need / 100) * t.horizon))}. <br><small>7% is a GDP target for least developed countries; applied here to GDP per person, it is a strict test.</small>`;
  } else if (T === 'half') {
    const r0 = t.yL / t.usL, r30 = r0 * Math.exp(((t.g - t.gUS) / 100) * t.horizon), ok = r30 >= 0.5, nowOk = r0 >= 0.5; const diff = t.g - t.gUS;
    let yrs = '';
    if (!nowOk && diff > 0) { const n = Math.log(0.5 / r0) / (diff / 100); yrs = `At this pace it reaches 50% in about ${Math.ceil(n)} years (${Math.round(t.L + n)}).`; } else if (!nowOk) yrs = 'It is not closing the gap on the U.S. at the current trend.';
    out = `<span class="big ${ok ? 'ok' : 'no'}">${nowOk ? 'Already above 50%' : ok ? 'On track' : 'Off track'}</span>Now at ${r0 * 100 < 10 ? (r0 * 100).toFixed(1) : Math.round(r0 * 100)}% of U.S. income (${t.L}). Trend growth is ${sgn(diff)} pp a year relative to the U.S., which puts it at <b>${Math.round(r30 * 100)}%</b> in 2030. ${yrs}`;
  } else {
    const tgt = S.custom ?? Math.round((t.yL * 1.5) / 100) * 100, need = t.yL >= tgt ? 0 : (100 * Math.log(tgt / t.yL)) / t.horizon, ok = proj >= tgt;
    out = `<span class="big ${ok ? 'ok' : 'no'}">${ok ? 'On track' : 'Off track'}</span><label style="display:flex;gap:8px;align-items:center;margin-bottom:8px">Target income <input id="custom-in" type="text" inputmode="numeric" value="${tgt}" style="width:110px"/> $</label>Needs ${need.toFixed(1)}% growth a year from ${t.L}; trend is ${sgn(t.g)}%. At trend: <b>${usd(proj)}</b> in 2030.`;
  }
  return `<div class="target-pick">${opts}</div><div class="target-out">${out}</div>`;
}
function renderCountry() {
  const c = BY[S.sel], row = R.rows.find(r => r.c === S.sel); $('#country-input').value = c.n; const col = `var(--r-${rkey(c.r)})`;
  const ia = yi(S.start), ib = yi(S.end), v0 = c.v[ia], v1 = c.v[ib]; const have = v0 != null && v1 != null;
  let body = `<div class="c-head" style="--c:${col}"><h2>${esc(c.n)}</h2><span class="tag" style="--c:${col}"><i></i>${esc(c.r)}</span></div>`;
  if (!have) body += `<div class="verdict-line">No data for ${esc(c.n)} in both ${S.start} and ${S.end}. Try another period.</div>`;
  else {
    const g = (100 * (Math.log(v1) - Math.log(v0))) / R.T, m = R.model, ranked = [...R.rows].sort((p, q) => q.g - p.g), rank = ranked.findIndex(r => r.c === S.sel) + 1;
    const fit = m && m.eff[c.r] != null ? m.beta[0] + m.eff[c.r] + m.slope * Math.log(v0) : null, res = fit != null ? g - fit : null;
    body += `<div class="stat-row"><div><span>Income ${S.start}</span><b>${usd(v0)}</b></div><div><span>Income ${S.end}</span><b>${usd(v1)}</b></div><div><span>Growth a year</span><b>${sgn(g)}%</b></div><div><span>Growth rank</span><b>${rank ? `${rank} of ${R.rows.length}` : 'n/a'}</b></div></div>`;
    if (res != null) body += `<div class="verdict-line" style="--c:${col}">Given its starting income and region the model expected <b class="num">${sgn(fit)}%</b>. ${esc(c.n)} grew <b class="${res >= 0 ? 'pos' : 'neg'}">${Math.abs(res).toFixed(1)} pp ${res >= 0 ? 'faster' : 'slower'}</b> than that.</div>`;
    const r0 = (v0 / R.us.y0) * 100, r1 = (v1 / R.us.y1) * 100;
    body += `<div class="sect"><h3>Gap to the United States</h3><div class="gapbar" style="--c:${col}"><i style="width:${Math.min(100, r1)}%"></i></div><small class="num">${r0.toFixed(0)}% → ${r1.toFixed(0)}% of U.S. income</small></div>`;
    const peers = R.rows.filter(r => r.c !== S.sel).sort((p, q) => Math.abs(p.x - Math.log(v0)) - Math.abs(q.x - Math.log(v0))).slice(0, 5);
    if (peers.length) body += `<div class="sect"><h3>Countries that started at similar income</h3><ul class="peers">${peers.map(p => `<li data-c="${p.c}"><span>${esc(p.n)}</span><span class="num">${usd(p.y0)}</span><span class="num ${p.g > g ? 'up' : 'dn'}">${sgn(p.g)}%</span></li>`).join('')}</ul></div>`;
    body += `<div class="sect"><h3>2030 check</h3>${targetBlock(c, { g })}</div>`;
  }
  body += scorecard(c);
  body += `<div class="sect"><h3>Latest headlines</h3><div id="news"></div></div>`;
  $('#country-body').innerHTML = body;
  $('#country-body').querySelectorAll('#scorecard tr[data-i]').forEach(tr => tr.onclick = () => { S.sdg = tr.dataset.i; renderSdg(); renderCountry(); });
  $('#country-body').querySelectorAll('.peers li').forEach(li => li.onclick = () => select(li.dataset.c));
  const ts = $('#target-sel'); if (ts) ts.onchange = () => { S.target = ts.value; renderCountry(); };
  const ci = $('#custom-in'); if (ci) ci.onchange = () => { const v = +ci.value.replace(/[^\d.]/g, ''); S.custom = v > 0 ? v : null; renderCountry(); };
  loadNews(c);
}

// ---------- news (cached per country per day) ----------
const newsMem = new Map();
async function loadNews(c) {
  const el = $('#news'); if (!el) return; const day = new Date().toISOString().slice(0, 10), key = `cl-news-${c.c}-${day}`;
  const show = d => { const box = $('#news'); if (!box || S.sel !== c.c) return;
    if (!d.items || !d.items.length) { const a = document.createElement('a'); a.href = `https://news.google.com/search?q=${encodeURIComponent(c.n + ' economy')}`; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = `Open ${c.n} economy news on Google News ↗`; box.replaceChildren(Object.assign(document.createElement('p'), { className: 'note', textContent: 'Live headlines are not available right now. ' }), a); return; }
    const ul = document.createElement('ul'); ul.className = 'news';
    for (const it of d.items) { const li = document.createElement('li'), a = document.createElement('a'), sm = document.createElement('small'); a.href = it.link; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = it.title; sm.textContent = [it.source, it.date ? new Date(it.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : ''].filter(Boolean).join(' · '); li.append(a, sm); ul.append(li); }
    const meta = document.createElement('div'); meta.className = 'news-meta'; meta.textContent = `Refreshed daily · fetched ${new Date(d.generatedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`; box.replaceChildren(ul, meta); };
  if (newsMem.has(c.c)) return show(newsMem.get(c.c));
  try { const s = sessionStorage.getItem(key); if (s) { const d = JSON.parse(s); newsMem.set(c.c, d); return show(d); } } catch { /* storage unavailable */ }
  el.innerHTML = '<div class="skeleton"></div><div class="skeleton" style="width:80%"></div><div class="skeleton" style="width:90%"></div>';
  try {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 9000);
    const r = await fetch('/api/news?c=' + encodeURIComponent(c.n), { signal: ctl.signal }); clearTimeout(t);
    const ct = r.headers.get('content-type') || ''; if (!r.ok || !ct.includes('json')) throw new Error('no api');
    const d = await r.json(); if (d.items && d.items.length) { newsMem.set(c.c, d); try { sessionStorage.setItem(key, JSON.stringify(d)); } catch { /* ignore */ } } show(d);
  } catch { show({ items: [] }); }
}

// ---------- Solow ----------
let solowChart = null;
const SL = [['a', 'Capital share α', 0.2, 0.5, 0.01, v => v.toFixed(2)], ['s', 'Savings rate (rich economy)', 0.05, 0.4, 0.01, v => Math.round(v * 100) + '%'], ['n', 'Population growth', 0, 0.03, 0.001, v => (v * 100).toFixed(1) + '%'], ['g', 'Technology growth', 0, 0.03, 0.001, v => (v * 100).toFixed(1) + '%'], ['d', 'Depreciation', 0.02, 0.08, 0.005, v => (v * 100).toFixed(1) + '%'], ['ratio', 'Poor economy starts at … of rich income', 0.03, 0.8, 0.01, v => Math.round(v * 100) + '%'], ['sPoor', 'Savings rate (poor economy)', 0.05, 0.4, 0.01, v => Math.round(v * 100) + '%']];
function initSolow() {
  $('#solow-mode').innerHTML = `<button type="button" data-m="same" aria-pressed="false">Same fundamentals</button><button type="button" data-m="cond" aria-pressed="true">Poor saves less (conditional)</button>`;
  $('#solow-mode').onclick = e => { const m = e.target.dataset.m; if (!m) return; S.solow.mode = m; renderSolow(); };
  $('#solow-sliders').innerHTML = SL.map(([k, l, lo, hi, st]) => `<div class="sl" data-k="${k}"><div><label for="sl-${k}">${l}</label><output id="o-${k}" class="num"></output></div><input id="sl-${k}" type="range" min="${lo}" max="${hi}" step="${st}" value="${S.solow[k]}"></div>`).join('');
  $('#solow-sliders').oninput = e => { const k = e.target.id.replace('sl-', ''); if (k in S.solow) { S.solow[k] = +e.target.value; renderSolow(); } };
  renderSolow();
}
function renderSolow() {
  const P = S.solow, cond = P.mode === 'cond', pars = { s: P.s, n: P.n, g: P.g, d: P.d, a: P.a };
  document.querySelectorAll('#solow-mode button').forEach(b => b.setAttribute('aria-pressed', b.dataset.m === P.mode));
  SL.forEach(([k, , , , , f]) => { $('#o-' + k).textContent = f(P[k]); }); $('.sl[data-k="sPoor"]').hidden = !cond;
  const sPoor = cond ? P.sPoor : P.s, sim = simulate(pars, { ratio: P.ratio, sPoor, years: 100 }), lam = lambdaOf(pars), hl = halfLife(pars, { ratio: P.ratio, sPoor });
  const css_ = { rich: css('--ink'), poor: css('--accent') };
  if (solowChart) solowChart.destroy();
  solowChart = new Chart($('#solow-chart'), { type: 'line', data: { labels: sim.t, datasets: [
    { label: 'Rich economy', data: sim.rich, borderColor: css_.rich, borderWidth: 2.5, pointRadius: 0 },
    { label: 'Poor economy', data: sim.poor, borderColor: css_.poor, borderWidth: 3, pointRadius: 0, tension: .2 },
    { label: 'Poor economy steady state', data: sim.t.map(() => sim.poorSteady), borderColor: css_.poor, borderDash: [5, 5], borderWidth: 1.5, pointRadius: 0 }] },
    options: baseOpts({ interaction: { mode: 'index', intersect: false }, scales: { x: { grid: { display: false }, title: axisTitle('Years'), ticks: { maxTicksLimit: 11 } }, y: { min: 0, max: 110, title: axisTitle('Income per worker, % of rich economy'), grid: { color: gridFn() } } }, plugins: { legend: legendOpts(), tooltip: { callbacks: { label: i => ` ${i.dataset.label}: ${i.raw.toFixed(0)}%`, title: i => 'Year ' + i[0].label } } } }) });
  const emp = R.model && R.model.sp;
  $('#solow-read').innerHTML = `<div><b>${sim.poorSteady.toFixed(0)}%</b>of rich income it converges to${cond ? '' : ' (unconditional case: 100%)'}</div><div><b>${(lam * 100).toFixed(1)}% a year</b>theoretical speed ${hl ? `· poor economy closes half its gap in ${hl} years` : ''}</div><div><b>${emp ? (emp.lambda * 100).toFixed(1) + '% a year' : '–'}</b>speed in the data (${S.start}–${S.end}, with region effects)${emp ? ` · half-life ${Math.round(emp.halfLife)} years` : ''}</div>`;
}

// ---------- regions section ----------
let clubChart = null;
function renderClubs() {
  const a = S.start, b = S.end, T = b - a, rows = [];
  for (const c of DATA.countries) { const v0 = c.v[yi(a)], v1 = c.v[yi(b)]; if (v0 != null && v1 != null) rows.push({ r: c.r, x: Math.log(v0), g: (100 * (Math.log(v1) - Math.log(v0))) / T }); }
  const all = ols(rows.map(r => r.x), rows.map(r => r.g)), out = [];
  for (const g of REGIONS) { const s = rows.filter(r => r.r === g), f = s.length >= 5 ? ols(s.map(r => r.x), s.map(r => r.g)) : null; out.push({ g, n: s.length, avg: mean(s.map(r => r.g)), f, sp: f ? speed(f.slope / 100, T) : null }); }
  const ranked = out.filter(o => o.f).sort((p, q) => q.f.r2 - p.f.r2), best = ranked[0], worst = ranked.at(-1);
  $('#clubs-sub').innerHTML = `Across all ${rows.length} countries, starting income explains just ${Math.round(all.r2 * 100)}% of the variation in growth (slope ${num(all.slope)}). Inside regions it explains far more in some places${best ? ` (${best.g}: ${Math.round(best.f.r2 * 100)}%)` : ''} and almost nothing in others${worst && worst !== best ? ` (${worst.g}: ${Math.round(worst.f.r2 * 100)}%)` : ''}. That gap is why conditioning on region changes the answer.`;
  $('#clubs-table').innerHTML = `<tr><th>Region</th><th>N</th><th>Avg growth</th><th>Slope</th><th>R²</th><th>Half-life</th></tr>` + out.map(o => `<tr><td>${o.g}</td><td class="num">${o.n}</td><td class="num">${sgn(o.avg)}%</td><td class="num">${o.f ? num(o.f.slope) : '–'}</td><td class="num">${o.f ? Math.round(o.f.r2 * 100) + '%' : '–'}</td><td class="num">${o.sp ? Math.round(o.sp.halfLife) + ' yrs' : 'none'}</td></tr>`).join('') + `<tr><td><b>World, no controls</b></td><td class="num">${rows.length}</td><td class="num">${sgn(mean(rows.map(r => r.g)))}%</td><td class="num">${num(all.slope)}</td><td class="num">${Math.round(all.r2 * 100)}%</td><td class="num">${speed(all.slope / 100, T) ? Math.round(speed(all.slope / 100, T).halfLife) + ' yrs' : 'none'}</td></tr>`;
  if (clubChart) clubChart.destroy();
  const labs = [...out.map(o => o.g), 'World, no controls', 'Pooled, region effects'], vals = [...out.map(o => (o.f ? o.f.slope : null)), all.slope, R.model ? R.model.slope : null];
  clubChart = new Chart($('#clubs-chart'), { type: 'bar', data: { labels: labs, datasets: [{ data: vals, backgroundColor: [...REGIONS.map(rcol), css('--muted'), css('--ink')], borderRadius: 4 }] },
    options: baseOpts({ indexAxis: 'y', scales: { x: { title: axisTitle('Slope of growth on starting income (more negative = faster catch-up)'), grid: { color: gridFn(true) } }, y: { grid: { display: false }, ticks: { color: css('--ink'), autoSkip: false } } }, plugins: { legend: { display: false }, tooltip: { callbacks: { label: i => ` slope ${num(i.raw)}` } } } }) });
}


// ---------- SDG targets: achieved vs 2030 ----------
const SDG_CACHE = {};
const STAT = { met: ['Target met', '--good'], on: ['On track for 2030', '--on'], off: ['Off track', '--bad'], na: ['Not assessable', '--na'] };
const SDG_VISUALS = { status: 'Status', bars: 'Furthest behind', scatter: 'Income vs outcome', hist: 'Distribution', path: 'Country path' };
const indOf = id => INDICATORS.find(i => i.id === id);
const statKey = a => (['met', 'on', 'off'].includes(a.status) ? a.status : 'na');
const fmtV = (ind, v) => (v >= 100 && ind.dec === 0 ? Math.round(v).toLocaleString('en-US') : v.toFixed(ind.dec));
function sdgAssess(ind) {
  if (!SDG_CACHE[ind.id]) { const m = {}; for (const [iso, arr] of Object.entries(SDGDATA.series[ind.code] || {})) m[iso] = assess(ind, SDGDATA.years, arr); SDG_CACHE[ind.id] = m; }
  return SDG_CACHE[ind.id];
}
function sdgRows(ind) {
  const A = sdgAssess(ind), rows = [];
  for (const c of DATA.countries) {
    if (!S.regions.has(c.r) || (S.g20 && !G20.has(c.c))) continue;
    const a = A[c.c]; if (!a || a.status === 'none') continue;
    const gdp = c.v[yi(Math.min(a.L, LAST))] ?? [...c.v].reverse().find(v => v != null);
    rows.push({ c: c.c, n: c.n, r: c.r, a, k: statKey(a), gdp });
  }
  return rows;
}
const targetText = ind => (ind.dir === 'down' ? `at most ${ind.target}` : ind.tol ? `${ind.tol}% or more` : '100%');
const hitText = a => (a.worsening ? 'moving away from the target' : a.hit ? (a.hit > 2200 ? 'would not arrive before 2200' : `reaches it around ${Math.round(a.hit)}`) : '');
let sdgChart = null;
function renderSdg() {
  const ind = indOf(S.sdg), rows = sdgRows(ind);
  $('#sdg-chips').innerHTML = INDICATORS.map(i => `<button class="chip" type="button" data-i="${i.id}" aria-pressed="${i.id === S.sdg}">${i.short} <small>SDG ${i.sdg}</small></button>`).join('');
  $('#sdg-goal').innerHTML = `<b>Target: ${targetText(ind)}</b> (${esc(ind.unit)}). ${esc(ind.goal)}`;
  const cv = $('#sdg-caveat'); cv.hidden = !ind.caveat; cv.textContent = ind.caveat || '';
  const cnt = { met: 0, on: 0, off: 0, na: 0 }; rows.forEach(r => cnt[r.k]++);
  const assessed = cnt.met + cnt.on + cnt.off, pct = n => (assessed ? Math.round((n / assessed) * 100) + '%' : '–'), worse = rows.filter(r => r.k === 'off' && r.a.worsening).length;
  const conv = progressConvergence(ind, SDGDATA.years, rows.map(r => ({ r: r.r, arr: SDGDATA.series[ind.code][r.c] })));
  const catching = conv && conv.slope < 0 && conv.p < 0.05 && conv.sp;
  $('#sdg-kpis').innerHTML = [
    ['Countries with data', rows.length, `${cnt.na} not assessable: data too old or too sparse`],
    ['Target met', cnt.met, `${pct(cnt.met)} of ${assessed} assessed`],
    ['On track for 2030', cnt.on, `${pct(cnt.on)} · reach it at today's pace`],
    ['Off track', cnt.off, `${pct(cnt.off)}${worse ? ` · ${worse} moving the wrong way` : ''}`],
    ['Further behind, faster progress?', conv ? (catching ? `${(conv.sp.lambda * 100).toFixed(1)}% a year` : 'No clear sign') : '–', conv ? `Gap-closing speed within regions · slope ${num(conv.slope, 3)} · ${pv(conv.p)} · N=${conv.n}` : 'too few countries with a 2000s start'],
  ].map(([l, v, s]) => `<div class="kpi"><div class="kpi__l">${l}</div><div class="kpi__v">${v}</div><div class="kpi__s">${s}</div></div>`).join('');
  $('#sdg-visual').innerHTML = Object.entries(SDG_VISUALS).map(([k, l]) => `<button type="button" data-v="${k}" aria-pressed="${k === S.sdgVisual}">${l}</button>`).join('');
  $('#sdg-method').textContent = `SDG indicators come from World Bank WDI (underlying sources include UN IGME, WHO/UNICEF JMP and the World Bank Poverty and Inequality Platform). Targets are the official 2030 SDG targets. Each projection extends a country's own trend over its last 12 years of data, from its latest observation: a log trend for mortality and poverty, a logit trend for access shares. Countries whose latest value is older than 2018, or with fewer than two points four years apart, are not assessed.`;
  drawSdg(ind, rows, cnt, conv);
}
function drawSdg(ind, rows, cnt, conv) {
  ind ||= indOf(S.sdg); rows ||= sdgRows(ind); chartDefaults();
  if (sdgChart) { sdgChart.destroy(); sdgChart = null; }
  const cv = $('#sdg-chart'), v = S.sdgVisual, col = k => css(STAT[k][1]); let cfg, title = '', sub = '', note = '';
  if (!rows.length) { $('#sdg-title').textContent = 'No countries match the filters'; $('#sdg-sub').textContent = ''; $('#sdg-note').textContent = ''; return; }
  if (!cnt) { cnt = { met: 0, on: 0, off: 0, na: 0 }; rows.forEach(r => cnt[r.k]++); }
  const logY = ind.tf === 'log', tgt = effTarget(ind), keys = ['met', 'on', 'off', 'na'];
  const pick = r => select(r.c);
  if (v === 'status') {
    cfg = { type: 'doughnut', data: { labels: keys.map(k => STAT[k][0]), datasets: [{ data: keys.map(k => cnt[k]), backgroundColor: keys.map(col), borderColor: css('--surface'), borderWidth: 3, hoverOffset: 8 }] }, plugins: [centerPlugin(rows.length)],
      options: baseOpts({ cutout: '62%', scales: {}, plugins: { legend: { ...legendOpts(), position: 'right' }, tooltip: { callbacks: { label: i => ` ${i.raw} countries · ${Math.round((i.raw / rows.length) * 100)}%` } } } }) };
    title = `${ind.short}: where countries stand`; sub = `Target ${targetText(ind)} ${ind.unit}. "Not assessable" means the latest value is older than 2018 or there are too few points for a trend.`;
  } else if (v === 'bars') {
    const off = rows.filter(r => r.k === 'off').sort((a, b) => b.a.gap - a.a.gap).slice(0, 15);
    if (!off.length) { $('#sdg-title').textContent = 'No off-track countries in this selection'; $('#sdg-sub').textContent = ''; $('#sdg-note').textContent = ''; return; }
    cfg = { type: 'bar', data: { labels: off.map(r => r.n), datasets: [{ data: off.map(r => +r.a.gap.toFixed(ind.dec)), backgroundColor: off.map(r => rcol(r.r) + (r.c === S.sel ? 'ff' : 'bb')), borderColor: off.map(r => (r.c === S.sel ? css('--ink') : 'transparent')), borderWidth: 2, borderRadius: 4 }] },
      options: baseOpts({ indexAxis: 'y', onClick: (e, els) => els[0] && pick(off[els[0].index]), scales: { x: { grid: { color: gridFn(true) }, title: axisTitle(`Shortfall against the target in 2030 (${ind.dir === 'down' ? 'excess over' : 'points below'} target)`) }, y: { grid: { display: false }, ticks: { autoSkip: false, color: css('--ink') } } },
        plugins: { legend: { display: false }, tooltip: { callbacks: { title: i => off[i[0].dataIndex].n, label: i => { const r = off[i.dataIndex], a = r.a; return [r.r, `Latest ${fmtV(ind, a.latest)} (${a.L})`, `2030 at current pace: ${fmtV(ind, a.proj)}`, `Target: ${targetText(ind)}`, hitText(a)].filter(Boolean); } } } } }) };
    title = `15 countries furthest from the target in 2030`; sub = `Gap left in 2030 if the recent trend simply continues. Bars take their region's colour.`; note = 'Click a bar to open the country.';
  } else if (v === 'scatter') {
    const pts = rows.filter(r => r.gdp != null && r.a.latest > 0);
    const ds = keys.map(k => ({ label: STAT[k][0], data: pts.filter(r => r.k === k).map(r => ({ x: r.gdp, y: r.a.latest, n: r.n, r })), backgroundColor: col(k) + 'cc', borderColor: col(k), pointRadius: 4.5, pointHoverRadius: 7 }));
    const xs = pts.map(r => r.gdp), x0 = Math.min(...xs), x1 = Math.max(...xs);
    ds.push({ type: 'line', label: `Target ${targetText(ind)}`, data: [{ x: x0, y: tgt }, { x: x1, y: tgt }], borderColor: css('--ink'), borderDash: [6, 4], borderWidth: 2, pointRadius: 0 });
    const sr = pts.find(r => r.c === S.sel); if (sr) ds.push({ isSel: true, label: 'Selected', data: [{ x: sr.gdp, y: sr.a.latest, n: sr.n, r: sr }], pointRadius: 9, pointStyle: 'rectRot', backgroundColor: 'transparent', borderColor: css('--ink'), borderWidth: 2.5 });
    cfg = { type: 'scatter', data: { datasets: ds }, plugins: [selPlugin], options: baseOpts({ onClick: (e, els) => { const el = els.find(x => { const d = sdgChart.data.datasets[x.datasetIndex]; return !d.isSel && d.type !== 'line'; }); if (el) pick(sdgChart.data.datasets[el.datasetIndex].data[el.index].r); },
      scales: { x: { type: 'logarithmic', title: axisTitle('Income per person in the latest data year (log scale)'), ticks: { callback: t => (/^[125]0*$/.test(String(t)) ? usdK(t) : '') }, grid: { color: gridFn() } }, y: { type: logY ? 'logarithmic' : 'linear', min: logY ? undefined : 0, max: logY ? undefined : 102, title: axisTitle(ind.unit), ticks: { callback: t => (logY ? (/^[125]0*$/.test(String(t)) ? t : '') : t) }, grid: { color: gridFn() } } },
      plugins: { legend: legendOpts(), tooltip: { filter: i => !i.dataset.isSel, callbacks: { title: i => i[0].raw.n || i[0].dataset.label, label: i => { const r = i.raw.r; return r ? [`Latest ${fmtV(ind, r.a.latest)} (${r.a.L})`, `Income ${usd(r.gdp)}`, STAT[r.k][0]] : i.dataset.label; } } } } }) };
    title = `Do richer countries do better on ${ind.short.toLowerCase()}?`; sub = `Each dot is a country; the dashed line is the 2030 target. Dots on the right side of the line have met it.`; note = 'Click a dot to open the country.';
  } else if (v === 'hist') {
    const vals = rows.map(r => r.a.latest), NB = 12, log = logY, tv = x => (log ? Math.log(Math.max(x, 1e-3)) : x), lo = log ? Math.min(...vals.map(tv)) : 0, hi = log ? Math.max(...vals.map(tv)) : 100, w = (hi - lo) / NB;
    const bi = x => Math.min(NB - 1, Math.max(0, Math.floor((tv(x) - lo) / w))), lab = i => { const a = log ? Math.exp(lo + i * w) : lo + i * w, b = log ? Math.exp(lo + (i + 1) * w) : lo + (i + 1) * w; return `${+a.toPrecision(2)}–${+b.toPrecision(2)}`; };
    const ds = keys.map(k => { const c = new Array(NB).fill(0); rows.filter(r => r.k === k).forEach(r => c[bi(r.a.latest)]++); return { label: STAT[k][0], data: c, backgroundColor: col(k), borderWidth: 0 }; });
    cfg = { type: 'bar', data: { labels: Array.from({ length: NB }, (_, i) => lab(i)), datasets: ds }, options: baseOpts({ scales: { x: { stacked: true, grid: { display: false }, ticks: { maxRotation: 55, minRotation: 40, font: { size: 10.5 } }, title: axisTitle(ind.unit) }, y: { stacked: true, grid: { color: gridFn(true) }, title: axisTitle('Number of countries') } }, plugins: { legend: legendOpts(), tooltip: { mode: 'index' } } }) };
    title = `How the latest values are distributed`; sub = `Median ${fmtV(ind, median(vals))} ${ind.unit.split(' (')[0]} against a target of ${targetText(ind)}. Columns are coloured by 2030 status.`;
  } else {
    const c = BY[S.sel], arr = SDGDATA.series[ind.code][S.sel];
    if (!arr) { $('#sdg-title').textContent = `${c.n}: no ${ind.short.toLowerCase()} data`; $('#sdg-sub').textContent = 'Pick another country or indicator.'; $('#sdg-note').textContent = ''; return; }
    const a = sdgAssess(ind)[S.sel], labels = Array.from({ length: TARGET_YEAR - 2000 + 1 }, (_, i) => 2000 + i), act = labels.map(y => arr[yi(y)] ?? null);
    const proj = labels.map(y => (a.r != null && y >= a.L ? +finv(ind, tfm(ind, a.latest) + a.r * (y - a.L)).toFixed(3) : null));
    cfg = { type: 'line', data: { labels, datasets: [{ label: 'Observed', data: act, borderColor: css('--accent'), backgroundColor: css('--accent'), borderWidth: 3, pointRadius: 3, spanGaps: true, tension: .15 }, { label: 'If the recent trend continues', data: proj, borderColor: css('--accent'), borderDash: [6, 5], borderWidth: 2.5, pointRadius: 0 }, { label: `Target ${targetText(ind)}`, data: labels.map(() => tgt), borderColor: css('--ink'), borderDash: [2, 4], borderWidth: 2, pointRadius: 0 }] },
      options: baseOpts({ interaction: { mode: 'index', intersect: false }, scales: { x: { grid: { display: false }, ticks: { maxTicksLimit: 8 } }, y: { type: logY ? 'logarithmic' : 'linear', min: logY ? undefined : 0, max: logY ? undefined : 102, title: axisTitle(ind.unit), grid: { color: gridFn() }, ticks: { callback: t => (logY ? (/^[125]0*$/.test(String(t)) ? t : '') : t) } } }, plugins: { legend: legendOpts() } }) };
    title = `${c.n}: ${ind.short.toLowerCase()}`;
    sub = a.status === 'met' ? `Target already met (${fmtV(ind, a.latest)} in ${a.L}).` : a.status === 'stale' ? `The latest value is from ${a.L}, too old to project.` : a.status === 'short' ? 'Too few observations to estimate a trend.' : `Latest ${fmtV(ind, a.latest)} in ${a.L}. At the recent pace it reaches ${fmtV(ind, a.proj)} in 2030, ${a.status === 'on' ? 'meeting' : 'missing'} the target; ${hitText(a)}.`;
    note = 'Change the country in the panel above or click a country in another view.';
  }
  sdgChart = new Chart(cv, cfg); $('#sdg-title').textContent = title; $('#sdg-sub').textContent = sub; $('#sdg-note').textContent = note; cv.setAttribute('aria-label', title);
}
function scorecard(c) {
  const rows = INDICATORS.map(ind => { const a = sdgAssess(ind)[c.c]; if (!a || a.status === 'none') return `<tr data-i="${ind.id}" aria-selected="${ind.id === S.sdg}"><td>${esc(ind.short)}<small>SDG ${ind.sdg}</small></td><td class="num">–</td><td></td></tr>`; const k = statKey(a);
    return `<tr data-i="${ind.id}" aria-selected="${ind.id === S.sdg}"><td>${esc(ind.short)}<small>SDG ${ind.sdg} · target ${targetText(ind)}</small></td><td class="num">${fmtV(ind, a.latest)}<small>${a.L}${a.proj != null ? ` → ${fmtV(ind, a.proj)} in 2030` : ''}</small></td><td><span class="pill ${k}">${STAT[k][0].replace(' for 2030', '')}</span></td></tr>`; }).join('');
  return `<div class="sect"><h3>SDG scorecard</h3><table class="score" id="scorecard"><tbody>${rows}</tbody></table></div>`;
}

// ---------- wiring ----------
function select(c) { S.sel = c; renderCountry(); drawSdg(); if (S.visual === 'scatter' || S.visual === 'bars' || (S.visual === 'lines' && (S.measure.lines === 'sel'))) drawChart(); syncHash(); }
function syncHash() { try { history.replaceState(null, '', `#c=${S.sel}&s=${S.start}&e=${S.end}&v=${S.visual}`); } catch { /* ignore */ } }
function update() { build(); syncControls(); renderHero(); renderKpis(); renderChartBar(); drawChart(); renderCountry(); renderSolow(); renderClubs(); renderSdg(); syncHash(); }

$('#source').textContent = `${DATA.source}. Unit: ${DATA.unit}. Covers ${DATA.countries.length} countries and territories, ${Y0}–${LAST}.`;
$('#visual-seg').onclick = e => { const v = e.target.dataset.v; if (!v) return; S.visual = v; renderChartBar(); drawChart(); syncHash(); };
$('#measure').onchange = e => { S.measure[S.visual] = e.target.value; drawChart(); };
$('#aux-seg').onclick = e => { const a = e.target.dataset.a; if (!a) return; S.aux[S.visual] = a; renderChartBar(); drawChart(); };
$('#sdg-chips').onclick = e => { const b = e.target.closest('[data-i]'); if (!b) return; S.sdg = b.dataset.i; renderSdg(); renderCountry(); };
$('#sdg-visual').onclick = e => { const v = e.target.dataset.v; if (!v) return; S.sdgVisual = v; renderSdg(); };
initControls(); initSolow(); update();
