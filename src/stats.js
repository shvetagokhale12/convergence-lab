// OLS, Student-t p-values and the convergence maths. No dependencies.

function lgamma(x) {
  const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  let y = x, t = x + 5.5; t -= (x + 0.5) * Math.log(t);
  let s = 1.000000000190015;
  for (let j = 0; j < 6; j++) s += c[j] / ++y;
  return -t + Math.log(2.5066282746310005 * s / x);
}
function betacf(a, b, x) {
  const T = 1e-14, FP = 1e-300; let qab = a + b, qap = a + 1, qam = a - 1, c = 1, d = 1 - qab * x / qap;
  if (Math.abs(d) < FP) d = FP; d = 1 / d; let h = d;
  for (let m = 1; m <= 300; m++) {
    const m2 = 2 * m; let aa = m * (b - m) * x / ((qam + m2) * (a + m2));
    d = 1 + aa * d; if (Math.abs(d) < FP) d = FP; c = 1 + aa / c; if (Math.abs(c) < FP) c = FP; d = 1 / d; h *= d * c;
    aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
    d = 1 + aa * d; if (Math.abs(d) < FP) d = FP; c = 1 + aa / c; if (Math.abs(c) < FP) c = FP; d = 1 / d;
    const del = d * c; h *= del; if (Math.abs(del - 1) < T) break;
  }
  return h;
}
function ibeta(x, a, b) {
  if (x <= 0) return 0; if (x >= 1) return 1;
  const bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  return x < (a + 1) / (a + b + 2) ? bt * betacf(a, b, x) / a : 1 - bt * betacf(b, a, 1 - x) / b;
}
/** two-sided p-value for a t statistic with df degrees of freedom */
export function tPValue(t, df) { return df > 0 ? ibeta(df / (df + t * t), df / 2, 0.5) : NaN; }

/** Simple OLS of y on x. Returns slope, intercept, se, t, p, r2, n. */
export function ols(xs, ys) {
  const n = xs.length; if (n < 3) return null;
  let mx = 0, my = 0; for (let i = 0; i < n; i++) { mx += xs[i]; my += ys[i]; } mx /= n; my /= n;
  let sxx = 0, sxy = 0, syy = 0;
  for (let i = 0; i < n; i++) { const dx = xs[i] - mx, dy = ys[i] - my; sxx += dx * dx; sxy += dx * dy; syy += dy * dy; }
  if (sxx === 0) return null;
  const slope = sxy / sxx, intercept = my - slope * mx;
  let sse = 0; for (let i = 0; i < n; i++) { const e = ys[i] - intercept - slope * xs[i]; sse += e * e; }
  const df = n - 2, s2 = sse / df, se = Math.sqrt(s2 / sxx), t = slope / se;
  return { slope, intercept, se, t, p: tPValue(t, df), r2: syy ? 1 - sse / syy : 0, n, sigma: Math.sqrt(s2) };
}

/** Barro / Sala-i-Martin speed of convergence from the cross-section slope b over T years: b = -(1-e^{-lambda T})/T */
export function speed(b, T) {
  if (!(b < 0) || 1 + b * T <= 0) return null;
  const lambda = -Math.log(1 + b * T) / T;
  return { lambda, halfLife: Math.LN2 / lambda };
}

export const mean = a => a.reduce((s, v) => s + v, 0) / a.length;
export const sd = a => { const m = mean(a); return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / (a.length - 1)); };
export function quantile(sorted, q) {
  const i = (sorted.length - 1) * q, lo = Math.floor(i), hi = Math.ceil(i);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
}
export const median = a => quantile([...a].sort((x, y) => x - y), 0.5);

// ---- Multiple regression (conditional convergence) ----
function solveSPD(A, B) { // solve A X = B for symmetric positive-definite A (Gauss-Jordan with pivoting), B is n x m
  const n = A.length, m = B[0].length, M = A.map((r, i) => [...r, ...B[i]]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-12) return null;
    [M[c], M[p]] = [M[p], M[c]];
    const d = M[c][c]; for (let j = c; j < n + m; j++) M[c][j] /= d;
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c]; if (f) for (let j = c; j < n + m; j++) M[r][j] -= f * M[c][j]; }
  }
  return M.map(r => r.slice(n));
}
/**
 * OLS with an intercept. X is an array of rows (regressors without the constant), y the outcome.
 * Returns coefficients [intercept, ...], standard errors, t, p, r2, adjR2, n, k and fitted values.
 */
export function olsMulti(X, y) {
  const n = y.length, k = (X[0] || []).length + 1; if (n <= k + 1) return null;
  const Z = X.map(r => [1, ...r]);
  const XtX = Array.from({ length: k }, () => new Array(k).fill(0)), Xty = new Array(k).fill(0);
  for (let i = 0; i < n; i++) for (let a = 0; a < k; a++) { Xty[a] += Z[i][a] * y[i]; for (let b = 0; b < k; b++) XtX[a][b] += Z[i][a] * Z[i][b]; }
  const I = Array.from({ length: k }, (_, i) => Array.from({ length: k }, (_, j) => (i === j ? 1 : 0)));
  const inv = solveSPD(XtX, I); if (!inv) return null;
  const beta = inv.map(r => r.reduce((s, v, j) => s + v * Xty[j], 0));
  const fitted = Z.map(r => r.reduce((s, v, j) => s + v * beta[j], 0));
  let sse = 0, sst = 0; const my = mean(y);
  for (let i = 0; i < n; i++) { sse += (y[i] - fitted[i]) ** 2; sst += (y[i] - my) ** 2; }
  const df = n - k, s2 = sse / df;
  const se = beta.map((_, j) => Math.sqrt(s2 * inv[j][j])), t = beta.map((b, j) => b / se[j]);
  return { beta, se, t, p: t.map(v => tPValue(v, df)), r2: sst ? 1 - sse / sst : 0, adjR2: sst ? 1 - (sse / df) / (sst / (n - 1)) : 0, n, k, df, fitted, resid: y.map((v, i) => v - fitted[i]) };
}
