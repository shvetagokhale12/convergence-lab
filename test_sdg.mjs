import fs from 'node:fs';
import { INDICATORS, assess, progressConvergence } from '../src/sdg.js';
const S = JSON.parse(fs.readFileSync(new URL('../src/data/sdg.json', import.meta.url))), G = JSON.parse(fs.readFileSync(new URL('../src/data/gdp.json', import.meta.url)));
const reg = Object.fromEntries(G.countries.map(c => [c.c, c.r]));
for (const ind of INDICATORS) {
  const cnt = {}; const ser = S.series[ind.code];
  for (const [iso, arr] of Object.entries(ser)) { const a = assess(ind, S.years, arr); cnt[a.status] = (cnt[a.status] || 0) + 1; }
  const pc = progressConvergence(ind, S.years, Object.entries(ser).map(([iso, arr]) => ({ r: reg[iso], arr })));
  console.log(ind.id, JSON.stringify(cnt), pc ? `conv slope ${pc.slope.toFixed(4)} p=${pc.p.toExponential(1)} n=${pc.n} lambda=${pc.sp ? (pc.sp.lambda * 100).toFixed(2) + '%' : 'none'}` : 'conv: n/a');
}
for (const [id, iso] of [['U5MR', 'IND'], ['U5MR', 'NGA'], ['ELEC', 'NGA'], ['WATER', 'IND'], ['POV', 'IND'], ['ELEC', 'NOR']]) {
  const ind = INDICATORS.find(i => i.id === id), a = assess(ind, S.years, S.series[ind.code][iso]); delete a.win; console.log(id, iso, JSON.stringify(a));
}
