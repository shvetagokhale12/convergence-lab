import { olsMulti } from '../src/stats.js';
import fs from 'node:fs';
const d = JSON.parse(fs.readFileSync(new URL('../src/data/gdp.json', import.meta.url)));
const Y = d.years, a = 2000, b = 2023, R = ['Africa','Europe','North America','South America','Oceania']; // Asia = base
const X = [], y = [];
for (const c of d.countries) { const v0 = c.v[Y.indexOf(a)], v1 = c.v[Y.indexOf(b)]; if (!v0 || !v1) continue;
  X.push([Math.log(v0), ...R.map(r => (c.r === r ? 1 : 0))]); y.push(100 * (Math.log(v1) - Math.log(v0)) / (b - a)); }
const m = olsMulti(X, y);
console.log(JSON.stringify({ n: m.n, b_lny0: m.beta[1], se: m.se[1], p: m.p[1], r2: m.r2 }));
