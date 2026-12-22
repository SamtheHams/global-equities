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
  erp: 4.5, tg: 2.5, gCap: 25, gFloor: 0, coc: 9, wt: 50, peCap: 40, evCap: 25, esCap: 20, // % unless stated; caps are multiples
  bull: { dg: 5, dm: 2, dr: -0.5, p: 25 }, base: { dg: 0, dm: 0, dr: 0, p: 50 }, bear: { dg: -7, dm: -3, dr: 1, p: 25 },
  risk: 1, stopVol: 2, // position-size guide: % of portfolio at risk, stop distance in monthly volatilities
};
// Simple DCF on the latest free cash flow: five years of growth, then a terminal value. Kept for comparison.
export function dcf({ fcf, sh, nd, mu = 1 }, g, r, tg) {
  if (![fcf, sh, nd, g, r, tg].every(ok) || fcf <= 0 || sh <= 0 || r <= tg) return null;
  let pv = 0, f = fcf; for (let y = 1; y <= 5; y++) { f *= 1 + g / 100; pv += f / (1 + r / 100) ** y; }
  const tv = (f * (1 + tg / 100)) / ((r - tg) / 100) / (1 + r / 100) ** 5;
  return { ps: ((pv + tv - nd) / sh) * mu };
}
export const CYCLICAL = new Set(["Energy", "Materials"]);
// Discount rate: US 10-year yield + beta x equity risk premium for equity; blended with after-tax debt cost for the whole firm.
export function rates(row, A, ov = {}) {
  if (ok(ov.r)) return { ke: ov.r, w: ov.r, own: true };
  if (!ok(row.rf)) return { ke: null, w: null };
  const b = clamp(ok(row.beta) ? row.beta : 1, 0.6, 1.8), ke = row.rf + b * A.erp, D = row.db > 0 ? row.db : 0, eq = row.mcl > 0 ? row.mcl : null;
  const kd = clamp(D > 0 && row.it > 0 ? (row.it / D) * 100 : row.rf + 1.5, row.rf, 10) * (1 - (ok(row.tx) ? row.tx : 21) / 100);
  return { ke, w: eq ? (eq * ke + D * kd) / (eq + D) : ke, b, kd };
}
// Starting growth: the middle of the company's own latest, 3-year and 5-year revenue growth, inside visible limits.
export function defaultGrowth(row, A) {
  const x = [row.rg, row.r3, row.r5].filter(ok), raw = median(x); if (raw == null) return null;
  const cap = CYCLICAL.has(row.sec) ? Math.min(A.gCap, A.tg + 1.5) : A.gCap, g = clamp(raw, A.gFloor, cap);
  return { g, raw, n: x.length, capped: g !== raw, cyc: CYCLICAL.has(row.sec) };
}
// Normal free-cash-flow margin: five-year average when today's is abnormal, otherwise halfway between the two.
export function normalMargin(row) {
  const { um, uma } = row; if (!ok(um) || !ok(uma)) return null;
  if (CYCLICAL.has(row.sec)) return { m: uma, why: "five-year average, because this is a cyclical business" };
  if (um < 0.6 * uma) return { m: uma, why: "five-year average, because today's cash flow is unusually low", odd: 1 };
  if (um > 1.5 * uma) return { m: uma, why: "five-year average, because today's cash flow is unusually high", odd: 1 };
  return { m: (um + uma) / 2, why: "halfway between today's margin and the five-year average" };
}
// Ten-year DCF. Margin moves from today's to normal by year 5; growth holds for 5 years, then fades to terminal growth by year 10.
export function fadeDcf(row, g, m, r, tg) {
  const { rev, um, sh, nd, mu = 1 } = row; if (![rev, um, sh, nd, g, m, r, tg].every(ok) || rev <= 0 || sh <= 0 || r <= tg) return null;
  let v = rev, pv = 0, f = 0; const flows = [];
  for (let y = 1; y <= 10; y++) { v *= 1 + (y <= 5 ? g : g + ((tg - g) * (y - 5)) / 5) / 100; f = (v * (y >= 5 ? m : um + ((m - um) * y) / 5)) / 100; pv += f / (1 + r / 100) ** y; flows.push(f); }
  const pvt = (f * (1 + tg / 100)) / ((r - tg) / 100) / (1 + r / 100) ** 10;
  return { ps: ((pv + pvt - nd) / sh) * mu, pv, pvt, tvShare: pvt / (pv + pvt), f1: flows[0], f5: flows[4], f10: flows[9] };
}
// Book value plus the value of earning more (or less) than the cost of equity; the gap halves over ten years.
export function excessReturn(row, ke, tg) {
  const { eq, sh, mu = 1 } = row; if (!(eq > 0) || !(sh > 0) || !ok(ke) || ke <= tg || !ok(row.roea)) return null;
  const R = ok(row.roe) ? (row.roe + row.roea) / 2 : row.roea, grow = clamp((R * (ok(row.ret) ? row.ret : 50)) / 100, 0, 10); let b = eq, v = eq, x = 0;
  for (let y = 1; y <= 10; y++) { x = (b * (R + ((ke - R) * y) / 20 - ke)) / 100; v += x / (1 + ke / 100) ** y; b *= 1 + grow / 100; }
  v += (x * (1 + tg / 100)) / ((ke - tg) / 100) / (1 + ke / 100) ** 10;
  return { ps: (v / sh) * mu, R, grow };
}
export function dividendModel(row, ke, tg) {
  if (!(row.dps > 0) || !ok(ke) || ke <= tg) return null;
  const raw = median([row.r5, row.e5, row.r3].filter(ok)), g = clamp(raw ?? tg, 0, 5); let d = row.dps, v = 0;
  for (let y = 1; y <= 10; y++) { d *= 1 + (y <= 5 ? g : g + ((tg - g) * (y - 5)) / 5) / 100; v += d / (1 + ke / 100) ** y; }
  return { ps: v + (d * (1 + tg / 100)) / ((ke - tg) / 100) / (1 + ke / 100) ** 10, g };
}
const usual = (now, avg) => (ok(avg) && avg > 0 && ok(now) && (now < 0.6 * avg || now > 1.5 * avg) ? { m: avg, odd: 1 } : { m: now });
export function earningsMultiple(row, A) { // operating earnings after interest and tax (so one-off investment gains are left out) x the stock's own usual P/E
  const own = ok(row.mpe), mult = own ? row.mpe : row.qpe; if (!ok(mult) || !(row.sh > 0)) return null;
  const mu = row.mu || 1; let e, odd;
  if (row.fin || !ok(row.ebit) || !ok(row.om)) e = row.ni; else { const u = usual(row.om, row.oma); odd = u.odd; e = ((u.m / 100) * row.rev - (row.it || 0)) * (1 - (ok(row.tx) ? row.tx : 21) / 100); }
  return e > 0 ? { ps: (e / row.sh) * Math.min(mult, A.peCap) * mu, mult: Math.min(mult, A.peCap), capped: mult > A.peCap, own, eps: (e / row.sh) * mu, odd } : null;
}
export function ebitdaMultiple(row, A) {
  const own = ok(row.mevx), mult = own ? row.mevx : row.qevx; if (row.fin || !ok(mult) || !(row.sh > 0) || !ok(row.nd) || !(row.rev > 0) || !ok(row.ebitda)) return null;
  const u = usual((row.ebitda / row.rev) * 100, row.ema), e = (u.m / 100) * row.rev, k = Math.min(mult, A.evCap);
  return e > 0 ? { ps: ((e * k - row.nd) / row.sh) * (row.mu || 1), mult: k, capped: mult > A.evCap, own, odd: u.odd } : null;
}
export function salesMultiple(row, A) { // middle ground between the stock's own usual EV/Sales and what the market pays for similar growth and margins
  const xs = [row.mevs, row.pevs].filter(ok); if (row.fin || !xs.length || !(row.rev > 0) || !(row.sh > 0) || !ok(row.nd)) return null;
  const raw = mean(xs), mult = Math.min(raw, A.esCap); return { ps: ((row.rev * mult - row.nd) / row.sh) * (row.mu || 1), mult, capped: raw > A.esCap, own: true, a: row.mevs, b: row.pevs };
}
export const METHODS = { fade: "Cash-flow DCF, normal margins", xr: "Excess return on book value", ddm: "Dividend discount", pe: "Operating earnings × usual P/E", ev: "EBITDA × usual EV/EBITDA", evs: "Sales × EV/Sales of similar companies", ltm: "Simple DCF, latest cash flow" };
// Picks the method that suits the business, cross-checks it against the stock's own usual multiples, and says why.
export function fit(row, A, ov = {}) {
  const { ke, w, b, own } = rates(row, A, ov), tg = ok(ov.tg) ? ov.tg : A.tg, dg = defaultGrowth(row, A), g = ok(ov.g) ? ov.g : dg?.g ?? null, nm = normalMargin(row), m = ok(ov.m) ? ov.m : nm?.m ?? null;
  const M = { fade: row.fin ? null : fadeDcf(row, g, m, w, tg), xr: excessReturn(row, ke, tg), ddm: dividendModel(row, ke, tg), pe: earningsMultiple(row, A), ev: ebitdaMultiple(row, A), evs: salesMultiple(row, A), ltm: row.fin ? null : dcf(row, g, w, tg) };
  const good = (k) => ok(M[k]?.ps) && M[k].ps > 0, first = (...k) => k.find(good) || null; let main, why, cross;
  const pays = row.dps > 0 && row.ni > 0 && row.sh > 0 && ((row.dps / (row.mu || 1)) * row.sh) / row.ni >= 0.4; // a dividend model only fits companies that pay out a real share of profit
  if (row.mo) { main = null; cross = ["pe", "ev"]; }
  else if (row.fin) { main = first("xr"); why = "A bank, insurer or lender is worth what it earns on its book value. Its free cash flow is not meaningful."; cross = ["pe"]; }
  else if (row.sec === "Real Estate") { main = first("ddm", "fade"); why = "Property companies pay out most of their cash, so the dividend is the best guide to value."; cross = ["ev"]; }
  else if (row.sec === "Utilities" && !pays) { main = null; cross = ["pe", "ev"]; }
  else if (row.sec === "Utilities") { main = first("ddm", "xr"); why = "Utilities spend heavily on regulated assets, so free cash flow understates them. The dividend is steadier."; cross = ["pe"]; }
  else if (CYCLICAL.has(row.sec)) { main = first("fade"); why = "Profits here follow commodity prices, so the DCF uses average margins and low growth, not today's peak or trough."; cross = ["ev"]; }
  else { main = m > 0 ? first("fade") : null; why = nm?.odd ? `The DCF moves cash flow back to its five-year average margin by year 5, because today's is unusually ${row.um < row.uma ? "low, often a sign of heavy investment" : "high"}.` : "Cash flow is steady enough for a DCF."; cross = ["pe", "ev"]; }
  cross = cross.filter(good); if (main && main !== "fade" && row.sec === "Real Estate" && !cross.length) cross = ["pe"].filter(good);
  // Fast growers and companies without normal profits: bring in EV/Sales, and drop earnings multiples that rest on an unrepresentative average margin.
  const free = !row.fin && !row.mo && !CYCLICAL.has(row.sec) && !["Real Estate", "Utilities"].includes(row.sec), loss = free && (!(m > 0) || row.ni < 0 || !(row.om > 0)), fast = free && !loss && ((dg?.raw ?? 0) >= 20 || row.mpe > A.peCap);
  if ((loss || fast) && good("evs")) { cross = ["evs", ...["pe", "ev"].filter((k) => good(k) && !M[k].odd && M[k].own)]; if (loss) { main = "evs"; cross = [...(m > 0 && good("fade") ? ["fade"] : []), ...cross.slice(1)]; why = `It has no normal ${m > 0 ? "operating profit" : "profit or cash flow"} yet, so this rests mainly on sales, priced like companies with similar growth and margins.`; } else why += " It is growing fast or priced for growth, so EV/Sales is added as a check."; }
  else if (!main) { cross = ["pe", "ev"].filter(good); if (cross.length) why = row.mo ? "Customer deposits, claims or loans run through this company's cash flow, so a DCF would mislead. This rests on its usual multiples." : row.sec === "Utilities" ? "It pays out little of its profit as dividends, so a dividend model does not fit. This rests on its usual multiples." : "There is no reliable normal cash flow to discount, so this rests on the stock's usual multiples alone."; }
  if (cross.some((k) => M[k].own)) cross = cross.filter((k) => M[k].own || k === "fade"); // the stock's own history beats a sector average
  let iv = null, used = [], mid = false;
  if (ov.meth && ov.meth !== "auto") { if (good(ov.meth)) { iv = M[ov.meth].ps; used = [ov.meth]; } why = "You chose this method."; main = ov.meth; }
  else { const c = mean(cross.map((k) => M[k].ps)), p = main ? M[main].ps : null; used = [main, ...cross].filter(Boolean); iv = p != null && c != null ? p * (A.wt / 100) + c * (1 - A.wt / 100) : p ?? c;
    const all = used.map((k) => M[k].ps); if (all.length > 2 && (Math.max(...all) - Math.min(...all)) / iv >= 0.7) { iv = median(all); mid = true; } }
  const v = used.map((k) => M[k].ps), lo = v.length ? Math.min(...v) : null, hi = v.length ? Math.max(...v) : null, sp = v.length > 1 ? (hi - lo) / iv : null;
  // Does any of this suit the company? Plain reasons, shown on the page.
  const bad = [], care = [], up = iv != null && ok(row.p) ? (iv / row.p - 1) * 100 : null, rapid = dg && !dg.cyc && !ok(ov.g) && dg.raw > A.gCap && ["fade", "ltm"].includes(main);
  if (iv == null && ov.meth && ov.meth !== "auto") bad.push("The method you chose cannot be used for this company. Pick another, or go back to best fit.");
  else if (iv == null) bad.push("No method works on its reported figures, usually because it is making losses, has too short a history or reports in an unusual way.");
  else {
    if (v.length > 1 && hi / lo > 4) bad.push(`The methods give answers ${hi / lo > 10 ? "more than ten" : (hi / lo).toFixed(0)} times apart, so no single figure is meaningful.`);
    if (up < -75) bad.push(`The result is ${Math.abs(up).toFixed(0)}% below the price. The price rests on growth or profits that are not in its reported figures yet, which these methods cannot capture.`);
    if (up > 150) bad.push(`The result is ${up.toFixed(0)}% above the price. A gap that large more often means past profits are a poor guide to the future than a true bargain.`);
    if (!row.fin && row.ni < 0 && !(row.uma > 0) && !used.includes("evs")) bad.push("It has no record of steady profit or cash flow to base a value on.");
    if (!bad.length && sp >= 0.7) care.push("The methods are far apart, so treat the value as a rough guide.");
    if (used.length === 1 && !(ov.meth && ov.meth !== "auto")) care.push("Only one method could be used, so nothing cross-checks it.");
    if (rapid) care.push(`Its revenue has been growing about ${dg.raw.toFixed(0)}% a year, but the model allows ${A.gCap}% at most. The value may be too low if that pace lasts.`);
    if (used.some((k) => M[k].capped)) care.push("A multiple it usually trades on is very high, so it is held to my cap. The market has been paying for growth well beyond today's profit.");
    if (used.includes("fade") && nm?.odd && !ok(ov.m)) care.push(`Cash flow is unusually ${row.um < row.uma ? "low" : "high"} today. The value assumes it returns to its five-year average, which may not happen.`);
    if (used.some((k) => M[k].odd)) care.push("Profit margins are far from their average, so an average margin is used in place of today's.");
    if (used.includes("evs")) care.push("Part of the value comes from sales. That assumes those sales will in time earn the profits similar companies make.");
    if (row.ni < 0) care.push("It lost money over the last twelve months.");
    if (used.some((k) => (k === "pe" || k === "ev") && !M[k].own)) care.push("Its own multiple history is too short, so a sector average is used.");
    if (dg?.cyc) care.push("Its value depends heavily on commodity prices, which no method here forecasts.");
  }
  const mine = ["g", "m", "r", "tg"].some((k) => ok(ov[k])) || (ov.meth && ov.meth !== "auto"), suit = bad.length ? "Not suitable" : care.length ? "Use with care" : "Suitable";
  const tip = !bad.length ? "" : iv != null && up < -75 ? "Better guides: EV/Sales against growth, compared with peers, and your own scenarios." : iv != null && up > 150 ? "Check first: is the business shrinking, losing a key product or carrying hidden liabilities?" : row.fin ? "Better guides: P/B and P/E against peers." : "Better guides: EV/Sales against peers, cash left and debt due, and your own scenarios.";
  return { suit, bad, care, tip, mine, iv, lo, hi, mid, main, cross, used, why: iv == null ? "None of the methods has enough reported data, or all give a value below zero." : why, M, ke, w, b, own, tg, g, dg, m, nm, agree: iv == null ? null : sp == null ? "Single method" : sp < 0.3 ? "Close" : sp < 0.7 ? "Moderate" : "Wide" };
}
export function reverseDcf(row, m, r, tg) { // starting growth that makes the ten-year DCF equal today's price
  if (!ok(row.p) || !(m > 0) || !fadeDcf(row, 0, m, r, tg)) return null;
  let lo = -40, hi = 100; const f = (g) => fadeDcf(row, g, m, r, tg).ps - row.p; if (f(lo) > 0 || f(hi) < 0) return null;
  for (let i = 0; i < 50; i++) { const q = (lo + hi) / 2; if (f(q) > 0) hi = q; else lo = q; } return (lo + hi) / 2;
}

/* ---------------- signal rules ---------------- */
// Each input earns 0-100 points: 0 at "zero", 100 at "full", straight line between. zero > full means "lower is better".
// kind "band": 100 inside [zero, full], falling to 0 fifteen points outside it (used for RSI).
export const ITEMS = {
  V: {
    up:   ["Upside to my intrinsic value", "%", 20, -30, 30, "fd"],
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
export const NOT_FOR_FIN = new Set(["gap", "hevx", "sevx", "fy", "z", "fsc", "rcoc", "conv", "accr", "nde", "icov", "omd"]);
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
  const F = fit(row, A, ov), imp = row.fin ? null : reverseDcf(row, F.m, F.w, F.tg), own = F.dg?.raw ?? null;
  const use = F.suit !== "Not suitable" || F.mine; // an unsuitable value is shown for reference but does not move the signal, unless I set the inputs myself
  return { F, use, iv: F.iv, g: F.g, up: ok(F.iv) && ok(row.p) ? (F.iv / row.p - 1) * 100 : null, imp, gap: ok(own) && ok(imp) ? own - imp : null, rcoc: ok(row.roic) ? row.roic - A.coc : null };
}
export function signal(row, A, R, ov) {
  const x = derive(row, A, ov), items = [], out = { x };
  let need = 0, have = 0;
  for (const G of Object.keys(ITEMS)) {
    let s = 0, w = 0;
    for (const [k, def] of Object.entries(ITEMS[G])) {
      const c = R.items[G][k];
      if (!c || !(c.w > 0)) continue;
      if ((row.fin && NOT_FOR_FIN.has(k)) || (row.reg !== "US" && US_ONLY.has(k)) || (!x.use && (k === "up" || k === "gap"))) { items.push({ G, k, na: "n/a" }); continue; }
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
