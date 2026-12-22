import { simulate, lambdaOf, halfLife, steadyK } from '../src/solow.js';
const P = { s: .2, n: .01, g: .02, d: .05, a: 1 / 3 };
const lam = lambdaOf(P); console.log('lambda', lam.toFixed(4), 'analytic half-life', (Math.LN2 / lam).toFixed(1));
const o = simulate(P, { ratio: .1, sPoor: P.s }); console.log('poor after 100y', o.poor.at(-1).toFixed(1), 'steady', o.poorSteady.toFixed(1));
console.log('numerical half-life (ratio .1)', halfLife(P, { ratio: .1, sPoor: P.s }));
console.log('numerical half-life (ratio .8, near steady state)', halfLife(P, { ratio: .8, sPoor: P.s }), '~analytic');
const c = simulate(P, { ratio: .1, sPoor: .12 }); console.log('conditional steady (s .12 vs .2)', c.poorSteady.toFixed(1), 'closed-form', (Math.pow(.12 / .2, (1/3) / (1 - 1/3)) * 100).toFixed(1));
