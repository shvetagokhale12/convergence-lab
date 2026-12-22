// SDG target tracking: official targets, trend projection to 2030, and convergence of progress.
import { olsMulti, speed } from './stats.js';

export const TARGET_YEAR = 2030;
const FRESH_FROM = 2018;   // latest observation must be this recent to be projected
const WINDOW = 12;         // trend uses observations from the last 12 years of a country's record
const MIN_SPAN = 4;        // and needs at least two points this many years apart

export const INDICATORS = [
  { id: 'U5MR', code: 'SH.DYN.MORT', sdg: '3.2', short: 'Under-5 mortality', unit: 'per 1,000 live births', dir: 'down', tf: 'log', target: 25, dec: 1,
    goal: 'End preventable deaths of children under 5: at most 25 per 1,000 live births in every country.' },
  { id: 'MMR', code: 'SH.STA.MMRT.NE', sdg: '3.1', short: 'Maternal mortality', unit: 'per 100,000 live births', dir: 'down', tf: 'log', target: 70, dec: 0,
    goal: 'Global target: fewer than 70 maternal deaths per 100,000 live births, applied here to each country.',
    caveat: 'National estimates only: about 105 countries, different years, and not strictly comparable between countries. The modelled UN series (SH.STA.MMRT) would cover nearly every country.' },
  { id: 'ELEC', code: 'EG.ELC.ACCS.ZS', sdg: '7.1', short: 'Electricity access', unit: '% of population', dir: 'up', tf: 'logit', target: 100, tol: 99, dec: 1,
    goal: 'Universal access to electricity. Following the usual SDG 7 convention, 99% or more counts as universal.' },
  { id: 'POV', code: 'SI.POV.DDAY', sdg: '1.1', short: 'Extreme poverty', unit: '% below $3.00 a day (2021 PPP)', dir: 'down', tf: 'log', target: 3, floor: 0.05, dec: 1,
    goal: 'SDG 1.1 says eradicate extreme poverty. The World Bank operational goal, used here, is 3% or less.',
    caveat: 'Survey-based, so values are sparse and the latest year differs by country.' },
  { id: 'WATER', code: 'SH.H2O.SMDW.ZS', sdg: '6.1', short: 'Safe drinking water', unit: '% of population using safely managed services', dir: 'up', tf: 'logit', target: 100, tol: 99, dec: 1,
    goal: 'Universal and equitable access to safe drinking water. 99% or more counts as universal.',
    caveat: 'Series starts in 2000 and covers about 140 countries.' },
];

export function f(ind, v) {
  if (ind.tf === 'logit') { const p = Math.min(0.995, Math.max(0.005, v / 100)); return Math.log(p / (1 - p)); }
  return Math.log(Math.max(v, ind.floor ?? 1e-6));
}
export function finv(ind, z) { return ind.tf === 'logit' ? (100 / (1 + Math.exp(-z))) : Math.exp(z); }
export const effTarget = ind => ind.tol ?? ind.target;
export const reached = (ind, v) => (ind.dir === 'down' ? v <= ind.target : v >= effTarget(ind));

/** All observations (year, value) of one series, oldest first. */
export function obsOf(years, arr, from = 2000) {
  const o = []; arr.forEach((v, i) => { if (v != null && years[i] >= from) o.push([years[i], v]); }); return o;
}
function slopeOf(pts) {
  const n = pts.length; let mx = 0, my = 0; pts.forEach(([x, y]) => { mx += x; my += y; }); mx /= n; my /= n;
  let sxx = 0, sxy = 0; pts.forEach(([x, y]) => { sxx += (x - mx) ** 2; sxy += (x - mx) * (y - my); }); return sxx ? sxy / sxx : 0;
}

/**
 * Where does a country stand against its 2030 target?
 * status: met | on | off | stale (latest data too old) | short (too few points for a trend) | none
 */
export function assess(ind, years, arr) {
  const obs = obsOf(years, arr); if (!obs.length) return { status: 'none' };
  const [L, vL] = obs.at(-1), base = { L, latest: vL };
  if (reached(ind, vL)) return { ...base, status: 'met' };
  if (L < FRESH_FROM) return { ...base, status: 'stale' };
  const win = obs.filter(([y]) => y >= L - WINDOW);
  if (win.length < 2 || win.at(-1)[0] - win[0][0] < MIN_SPAN) return { ...base, status: 'short' };
  const r = slopeOf(win.map(([y, v]) => [y, f(ind, v)])); // change per year in transformed units
  const zL = f(ind, vL), zT = f(ind, effTarget(ind)), horizon = TARGET_YEAR - L;
  const proj = horizon > 0 ? finv(ind, zL + r * horizon) : vL;
  const right = ind.dir === 'down' ? r < 0 : r > 0;
  const need = horizon > 0 ? (zT - zL) / horizon : null;          // required change per year
  const years2 = right ? (zT - zL) / r : null;                    // years to target at current pace
  const on = reached(ind, proj);
  return { ...base, status: on ? 'on' : 'off', r, proj, pace: right ? r : null, worsening: !right, need, ratio: right && need ? need / r : null, hit: years2 != null ? L + years2 : null,
    gap: ind.dir === 'down' ? proj - ind.target : effTarget(ind) - proj, win };
}

/** Progress convergence: change of f on starting f(level), with region effects. Negative slope = catching up. */
export function progressConvergence(ind, years, rows /* {r, arr} */) {
  const pts = [];
  for (const row of rows) {
    const obs = obsOf(years, row.arr); const a = obs.find(([y]) => y <= 2005), z = obs.at(-1);
    if (!a || !z || z[0] < FRESH_FROM || z[0] - a[0] < 10) continue;
    pts.push({ r: row.r, x: f(ind, a[1]), g: (f(ind, z[1]) - f(ind, a[1])) / (z[0] - a[0]), T: z[0] - a[0] });
  }
  const counts = {}; pts.forEach(p => (counts[p.r] = (counts[p.r] || 0) + 1));
  const regs = Object.keys(counts).sort((p, q) => counts[q] - counts[p]);
  if (pts.length < regs.length + 8) return null;
  const m = olsMulti(pts.map(p => [p.x, ...regs.slice(1).map(g => (p.r === g ? 1 : 0))]), pts.map(p => p.g));
  if (!m) return null;
  const Tbar = pts.reduce((s, p) => s + p.T, 0) / pts.length;
  return { slope: m.beta[1], se: m.se[1], p: m.p[1], r2: m.r2, n: pts.length, Tbar, sp: speed(m.beta[1], Tbar) };
}
