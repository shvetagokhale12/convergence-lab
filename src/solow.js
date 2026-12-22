// Solow model in efficiency units: dk/dt = s k^a - (n+g+d) k ;  y = k^a
export function steadyK({ s, n, g, d, a }) { return Math.pow(s / (n + g + d), 1 / (1 - a)); }
export function lambdaOf({ n, g, d, a }) { return (1 - a) * (n + g + d); } // speed of convergence near the steady state

/** Simulate both economies for `years`. The rich one starts at its steady state; the poor one at `ratio` of rich income. */
export function simulate(P, { ratio, sPoor, years = 100, dt = 0.25 }) {
  const rich = { ...P }, poor = { ...P, s: sPoor ?? P.s };
  const kR = steadyK(rich), yRich = Math.pow(kR, P.a);
  let k = Math.pow(ratio, 1 / P.a) * kR, t = 0;
  const out = { t: [], poor: [], rich: [], poorSteady: Math.pow(steadyK(poor), P.a) / yRich * 100 };
  const push = () => { out.t.push(t); out.poor.push(Math.pow(k, P.a) / yRich * 100); out.rich.push(100); };
  push();
  for (let i = 0; i < years / dt; i++) {
    k += dt * (poor.s * Math.pow(k, P.a) - (P.n + P.g + P.d) * k); t += dt;
    if (Math.abs(t - Math.round(t)) < 1e-9) push();
  }
  return out;
}
/** Years until the poor economy closes half of the distance to its own steady state (numerical). */
export function halfLife(P, { ratio, sPoor }) {
  const o = simulate(P, { ratio, sPoor, years: 400 }), start = o.poor[0], target = (start + o.poorSteady) / 2;
  for (let i = 1; i < o.poor.length; i++) if ((o.poorSteady >= start ? o.poor[i] >= target : o.poor[i] <= target)) return o.t[i];
  return null;
}
