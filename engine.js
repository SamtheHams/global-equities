// Calculation engine. The SAME file is used by the web page and by the pipeline scripts,
// so the live signal, the daily snapshot and the backtest can never use different maths.
// Pure functions only: no network, no page access. Missing input -> null (shown as NA).

export const ok = (x) => x != null && Number.isFinite(x);
const div = (a, b) => (ok(a) && ok(b) && b !== 0 ? a / b : null);
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/* ---------------- technical indicators ---------------- */
export function smaAt(c, i, n) {
  if (i + 1 < n) return null;
  let s = 0;
  for (let k = i - n + 1; k <= i; k++) s += c[k];
  return s / n;
}
export function smaSeries(c, n) {
  const out = new Array(c.length).fill(null);
  let s = 0;
  for (let i = 0; i < c.length; i++) { s += c[i]; if (i >= n) s -= c[i - n]; if (i >= n - 1) out[i] = s / n; }
  return out;
}
export function emaSeries(c, n) { // seeded with the simple average of the first n values
  const out = new Array(c.length).fill(null);
  const first = c.findIndex(ok);
  if (first < 0 || c.length - first < n) return out;
  let e = 0;
  for (let i = first; i < first + n; i++) e += c[i];
  e /= n; out[first + n - 1] = e;
  const k = 2 / (n + 1);
  for (let i = first + n; i < c.length; i++) { e = c[i] * k + e * (1 - k); out[i] = e; }
  return out;
}
export function rsiSeries(c, n = 14) { // Wilder smoothing
  const out = new Array(c.length).fill(null);
  if (c.length <= n) return out;
  let g = 0, l = 0;
  for (let i = 1; i <= n; i++) { const d = c[i] - c[i - 1]; if (d > 0) g += d; else l -= d; }
  g /= n; l /= n;
  const f = () => (l === 0 ? (g === 0 ? 50 : 100) : 100 - 100 / (1 + g / l));
  out[n] = f();
  for (let i = n + 1; i < c.length; i++) {
    const d = c[i] - c[i - 1];
    g = (g * (n - 1) + Math.max(d, 0)) / n; l = (l * (n - 1) + Math.max(-d, 0)) / n;
    out[i] = f();
  }
  return out;
}
export function macdSeries(c) {
  const a = emaSeries(c, 12), b = emaSeries(c, 26);
  const m = c.map((_, i) => (ok(a[i]) && ok(b[i]) ? a[i] - b[i] : null));
  const s = emaSeries(m, 9);
  return { macd: m, signal: s, hist: m.map((v, i) => (ok(v) && ok(s[i]) ? v - s[i] : null)) };
}
export function lastCross(s50, s200, upto) { // most recent 50D/200D cross at or before index upto
  for (let i = upto; i > 0; i--) {
    if (!ok(s50[i - 1]) || !ok(s200[i - 1])) return null;
    const a = s50[i] - s200[i], b = s50[i - 1] - s200[i - 1];
    if (a > 0 && b <= 0) return { type: "golden", i };
    if (a < 0 && b >= 0) return { type: "death", i };
  }
  return null;
}
export const pctRank = (v, arr) => { // share of values below v, ties count half (0-100)
  const a = arr.filter(ok);
  if (!ok(v) || a.length < 2) return null;
  let lo = 0, eq = 0;
  for (const x of a) { if (x < v) lo++; else if (x === v) eq++; }
  return ((lo + eq / 2) / a.length) * 100;
};
export const median = (arr) => {
  const a = arr.filter(ok).sort((x, y) => x - y);
  if (!a.length) return null;
  const m = a.length >> 1;
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
};
export const mean = (arr) => { const a = arr.filter(ok); return a.length ? a.reduce((x, y) => x + y, 0) / a.length : null; };
export const sd = (arr) => { const a = arr.filter(ok); if (a.length < 2) return null; const m = mean(a); return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1)); };

/* ---------------- valuation ---------------- */
// Editable on the page. Every default is visible there.
export const DEFAULT_ASSUME = {
  r: 9, tg: 2.5, gCap: 25, gFloor: -10, coc: 9, basis: "rev", // % unless stated
  bull: { dg: 5, dm: 2, dr: -0.5, p: 25 }, base: { dg: 0, dm: 0, dr: 0, p: 50 }, bear: { dg: -7, dm: -3, dr: 1, p: 25 },
  risk: 1, stopVol: 2, // position-size guide: % of portfolio at risk, stop distance in monthly volatilities
};
// Five explicit years of FCF growth, then a Gordon terminal value. Per-share result in the quoted price unit.
export function dcf({ fcf, sh, nd, mu = 1 }, g, r, tg) {
  if (![fcf, sh, nd, g, r, tg].every(ok) || fcf <= 0 || sh <= 0 || r <= tg) return null;
  const G = g / 100, R = r / 100, T = tg / 100;
  let pv = 0, f = fcf; const flows = [];
  for (let y = 1; y <= 5; y++) { f *= 1 + G; const d = f / (1 + R) ** y; pv += d; flows.push({ y, f, d }); }
  const tv = (f * (1 + T)) / (R - T), pvt = tv / (1 + R) ** 5;
  return { ev: pv + pvt, pv, pvt, tvShare: pvt / (pv + pvt), eq: pv + pvt - nd, ps: ((pv + pvt - nd) / sh) * mu, flows };
}
export function defaultGrowth(row, A) { // the company's own reported history, capped at visible limits
  const order = A.basis === "fcf" ? [["f5", "5-yr FCF CAGR"], ["r5", "5-yr revenue CAGR"], ["r3", "3-yr revenue CAGR"]]
    : [["r5", "5-yr revenue CAGR"], ["r3", "3-yr revenue CAGR"], ["f5", "5-yr FCF CAGR"]];
  for (const [k, label] of order) if (ok(row[k])) { const g = clamp(row[k], A.gFloor, A.gCap); return { g, raw: row[k], label, capped: g !== row[k] }; }
  return null;
}
export function reverseDcf(row, r, tg) { // growth for years 1-5 that makes the DCF equal today's price
  if (!ok(row.p) || !dcf(row, 0, r, tg)) return null;
  let lo = -60, hi = 200;
  const f = (g) => dcf(row, g, r, tg).ps - row.p;
  if (f(lo) > 0 || f(hi) < 0) return null;
  for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (f(m) > 0) hi = m; else lo = m; }
  return (lo + hi) / 2;
}
// Revenue path x FCF margin (moves in a straight line from today's LTM margin to the target in year 5)
export function scenario(row, { g, m, r, tg }) {
  const { rev, fcf, sh, nd, mu = 1 } = row;
  if (![rev, fcf, sh, nd, g, m, r, tg].every(ok) || rev <= 0 || sh <= 0 || r <= tg) return null;
  const m0 = (fcf / rev) * 100, R = r / 100, T = tg / 100;
  let pv = 0, rv = rev, f = 0;
  for (let y = 1; y <= 5; y++) { rv *= 1 + g / 100; f = rv * (m0 + ((m - m0) * y) / 5) / 100; pv += f / (1 + R) ** y; }
  const tv = (f * (1 + T)) / (R - T) / (1 + R) ** 5;
  return ((pv + tv - nd) / sh) * mu;
}

/* ---------------- signal rules ---------------- */
// Each input earns 0-100 points: 0 at "zero", 100 at "full", straight line between. zero > full means "lower is better".
// kind "band": 100 inside [zero, full], falling to 0 fifteen points outside it (used for RSI).
export const ITEMS = {
  V: {
    up:   ["Upside to DCF value", "%", 20, -30, 30, "fd"],
    gap:  ["Own growth minus implied growth", "pp", 10, -15, 10, "fd"],
    hpe:  ["P/E percentile vs own history", "pct", 12, 90, 10, "pd"],
    hevx: ["EV/EBITDA percentile vs own history", "pct", 10, 90, 10, "pd"],
    spe:  ["P/E percentile vs sector", "pct", 12, 90, 10, "pd"],
    sevx: ["EV/EBITDA percentile vs sector", "pct", 10, 90, 10, "pd"],
    spb:  ["P/B percentile vs sector", "pct", 6, 90, 10, "pd"],
    peg3: ["PEG (3-yr historical EPS growth)", "x", 8, 3, 1, "fd"],
    fy:   ["FCF yield", "%", 8, 0, 7, "fd"],
    shy:  ["Shareholder yield", "%", 4, 0, 6, "fd"],
  },
  Q: {
    fsc:  ["Piotroski F-score", "", 14, 2, 8, "ad"],
    z:    ["Altman Z-score", "", 8, 1.8, 4, "ad"],
    rcoc: ["ROIC minus my cost of capital", "pp", 14, -5, 12, "fd"],
    roe:  ["ROE", "%", 8, 5, 22, "fd"],
    conv: ["FCF conversion (FCF / net income)", "%", 8, 40, 100, "fd"],
    accr: ["Accruals ratio", "%", 6, 8, -5, "fd"],
    nde:  ["Net debt / EBITDA", "x", 8, 4, 0, "fd"],
    icov: ["Interest cover", "x", 6, 2, 12, "fd"],
    r3:   ["Revenue CAGR, 3-yr", "%", 10, 0, 15, "ad"],
    e3:   ["EPS CAGR, 3-yr", "%", 10, 0, 20, "ad"],
    omd:  ["Operating margin change, YoY", "pp", 8, -3, 3, "fd"],
  },
  T: {
    a200: ["Price vs 200-day average", "%", 18, -10, 10, "pd"],
    a50:  ["Price vs 50-day average", "%", 10, -5, 5, "pd"],
    gx:   ["50-day vs 200-day average", "%", 14, -5, 5, "pd"],
    rsi:  ["RSI (14) in healthy band", "", 8, 45, 65, "pd", "band"],
    mach: ["MACD histogram, % of price", "%", 8, -0.5, 0.5, "pd"],
    m6:   ["6-month return", "%", 10, -15, 25, "pd"],
    m12:  ["12-month return", "%", 8, -20, 35, "pd"],
    rs6:  ["6-month return vs S&P 500", "pp", 10, -15, 15, "pd"],
    rss6: ["6-month return vs its sector ETF / home index", "pp", 6, -12, 12, "pd"],
    dh:   ["Distance from 52-week high", "%", 5, -35, -3, "pd"],
    si:   ["Short interest, % of float", "%", 3, 12, 2, "sid"],
  },
};
export const GROUPS = { V: "Valuation", Q: "Quality / Growth", T: "Technicals" };
// Not meaningful for banks, insurers and similar balance-sheet businesses: left out, not counted as missing.
export const NOT_FOR_FIN = new Set(["up", "gap", "hevx", "sevx", "fy", "z", "fsc", "rcoc", "conv", "accr", "nde", "icov", "omd"]);
// Short interest is only published for US listings.
export const US_ONLY = new Set(["si"]);

export function defaultRules() {
  const g = {};
  for (const G of Object.keys(ITEMS)) { g[G] = {}; for (const [k, a] of Object.entries(ITEMS[G])) g[G][k] = { w: a[2], lo: a[3], hi: a[4] }; }
  return { items: g, mix: { V: 40, Q: 35, T: 25 }, cut: { buy: 68, acc: 58, hold: 45, red: 35 }, minCov: 70, fire: 75 };
}
export function points(v, lo, hi, kind) {
  if (!ok(v) || !ok(lo) || !ok(hi)) return null;
  if (kind === "band") { if (v >= lo && v <= hi) return 100; const d = v < lo ? lo - v : v - hi; return clamp(100 - (d / 15) * 100, 0, 100); }
  if (lo === hi) return v >= hi ? 100 : 0;
  return clamp(((v - lo) / (hi - lo)) * 100, 0, 100);
}
// Values that depend on my assumptions, added on top of the sourced row.
export function derive(row, A, ov = {}) {
  const dg = defaultGrowth(row, A);
  const g = ok(ov.g) ? ov.g : dg?.g ?? null, r = ok(ov.r) ? ov.r : A.r, tg = ok(ov.tg) ? ov.tg : A.tg;
  const d = row.fin ? null : dcf(row, g, r, tg);
  const iv = d && d.ps > 0 ? d.ps : null;
  const imp = row.fin ? null : reverseDcf(row, r, tg);
  const own = dg?.raw ?? null;
  return { g, r, tg, dg, d, iv, up: ok(iv) && ok(row.p) ? (iv / row.p - 1) * 100 : null, imp, gap: ok(own) && ok(imp) ? own - imp : null, rcoc: ok(row.roic) ? row.roic - A.coc : null };
}
export function signal(row, A, R, ov) {
  const x = derive(row, A, ov), items = [], out = { x };
  let need = 0, have = 0;
  for (const G of Object.keys(ITEMS)) {
    let s = 0, w = 0;
    for (const [k, def] of Object.entries(ITEMS[G])) {
      const c = R.items[G][k];
      if (!c || !(c.w > 0)) continue;
      if ((row.fin && NOT_FOR_FIN.has(k)) || (row.reg !== "US" && US_ONLY.has(k))) { items.push({ G, k, na: "n/a" }); continue; }
      need++;
      const v = k in x ? x[k] : row[k];
      const p = points(v, c.lo, c.hi, def[6]);
      items.push({ G, k, v: ok(v) ? v : null, p, w: c.w, d: row[def[5]] || null });
      if (p == null) continue;
      have++; s += p * c.w; w += c.w;
    }
    out[G] = w ? s / w : null;
  }
  out.cov = need ? (have / need) * 100 : 0;
  let s = 0, w = 0;
  for (const G of Object.keys(ITEMS)) if (ok(out[G]) && R.mix[G] > 0) { s += out[G] * R.mix[G]; w += R.mix[G]; }
  out.comp = w ? s / w : null;
  out.sig = out.cov < R.minCov || !ok(out.comp) ? "Insufficient data"
    : out.comp >= R.cut.buy ? "Buy" : out.comp >= R.cut.acc ? "Accumulate" : out.comp >= R.cut.hold ? "Hold" : out.comp >= R.cut.red ? "Reduce" : "Sell";
  out.items = items;
  return out;
}
export const SIGNALS = ["Buy", "Accumulate", "Hold", "Reduce", "Sell", "Insufficient data"];

/* ---------------- red flags (facts from reported data and prices) ---------------- */
export function redFlags(r, A) {
  const f = [], add = (t, v, d) => f.push({ t, v, d });
  if (!r.fin) {
    if (ok(r.z) && r.z < 1.8) add("Altman Z-score in distress zone (< 1.8)", r.z.toFixed(2), r.ad);
    if (ok(r.fcf) && r.fcf < 0) add("Negative LTM free cash flow", null, r.fd);
    if (ok(r.nde) && r.nde > 4) add("Net debt above 4x EBITDA", r.nde.toFixed(1) + "x", r.fd);
    if (ok(r.icov) && r.icov < 2) add("Interest cover below 2x", r.icov.toFixed(1) + "x", r.fd);
    if (ok(r.accr) && r.accr > 8) add("High accruals (earnings well ahead of cash)", r.accr.toFixed(1) + "%", r.fd);
    if (ok(r.conv) && r.conv < 50 && r.ni > 0) add("Less than half of net income converts to free cash flow", r.conv.toFixed(0) + "%", r.fd);
    if (ok(r.roic) && r.roic < A.coc) add("ROIC below my cost of capital", r.roic.toFixed(1) + "% vs " + A.coc + "%", r.fd);
  }
  if (ok(r.fsc) && r.fscn >= 7 && r.fsc <= 3) add("Weak Piotroski F-score", r.fsc + " of " + r.fscn, r.ad);
  if (ok(r.ni) && r.ni < 0) add("Loss-making over the last twelve months", null, r.fd);
  if (ok(r.eq) && r.eq < 0) add("Negative shareholders' equity", null, r.fd);
  if (ok(r.pay) && r.pay > 100) add("Dividends exceed free cash flow", r.pay.toFixed(0) + "%", r.fd);
  if (ok(r.si) && r.si > 10) add("Short interest above 10% of float", r.si.toFixed(1) + "%", r.sid);
  if (ok(r.mdd) && r.mdd < -40) add("Drawdown of more than 40% in the past year", r.mdd.toFixed(0) + "%", r.pd);
  if (r.cross?.[0] === "death" && r.gx < 0) add("50-day average below 200-day (death cross)", r.cross[1], r.pd);
  return f;
}

/* ---------------- factor rankings ---------------- */
export const FACTORS = {
  Value: [["pe", -1], ["evx", -1], ["pfcf", -1], ["pb", -1]],
  Quality: [["roe", 1], ["roic", 1], ["fsc", 1], ["om", 1]],
  Growth: [["rg", 1], ["r3", 1], ["e3", 1]],
  Dividend: [["dy", 1], ["shy", 1]],
  Momentum: [["m6", 1], ["m12", 1], ["a200", 1]],
};
export function factorScores(rows) {
  const cols = {};
  for (const f of Object.values(FACTORS)) for (const [k] of f) if (!cols[k]) {
    const a = rows.map((r) => r[k]).filter(ok).sort((x, y) => x - y);
    cols[k] = (v) => { if (!ok(v) || a.length < 5) return null; let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] < v) lo = m + 1; else hi = m; } let e = lo; while (e < a.length && a[e] === v) e++; return ((lo + (e - lo) / 2) / a.length) * 100; };
  }
  return rows.map((r) => {
    const o = { s: r.s };
    for (const [f, ks] of Object.entries(FACTORS)) {
      const xs = ks.map(([k, sgn]) => { const q = cols[k](r[k]); return q == null ? null : sgn > 0 ? q : 100 - q; }).filter(ok);
      o[f] = xs.length >= Math.min(2, ks.length) ? mean(xs) : null;
    }
    const fs = Object.keys(FACTORS).map((f) => o[f]).filter(ok);
    o.n = fs.length; o.all = fs.length >= 3 ? mean(fs) : null;
    return o;
  });
}

/* ---------------- backtest ---------------- */
// recs: [{date, rows:[row + f1,f3 forward returns %], b1, b3 S&P forward returns %}]
export function backtest(recs, A, R) {
  const acc = {};
  for (const s of SIGNALS) acc[s] = { n1: 0, r1: 0, x1: 0, h1: 0, n3: 0, r3: 0, x3: 0, h3: 0 };
  for (const rec of recs) for (const row of rec.rows) {
    const a = acc[signal(row, A, R).sig];
    if (ok(row.f1) && ok(rec.b1)) { a.n1++; a.r1 += row.f1; a.x1 += row.f1 - rec.b1; if (row.f1 > rec.b1) a.h1++; }
    if (ok(row.f3) && ok(rec.b3)) { a.n3++; a.r3 += row.f3; a.x3 += row.f3 - rec.b3; if (row.f3 > rec.b3) a.h3++; }
  }
  return SIGNALS.map((s) => { const a = acc[s]; return { s, n1: a.n1, n3: a.n3, r1: div(a.r1, a.n1), x1: div(a.x1, a.n1), h1: a.n1 ? (a.h1 / a.n1) * 100 : null, r3: div(a.r3, a.n3), x3: div(a.x3, a.n3), h3: a.n3 ? (a.h3 / a.n3) * 100 : null }; });
}
