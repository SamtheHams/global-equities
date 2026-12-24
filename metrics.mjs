// Turns stored prices and reported statements into one row of metrics per stock, for ANY date.
// The live table, the daily snapshot and the 12-month backtest all call rowAt(), so they share one definition.
import { ok, smaSeries, rsiSeries, macdSeries, lastCross, pctRank, median, mean, sd } from "../site-src/engine.js";
import { multiplesOnly, STATEMENT_CCY } from "./universe.mjs";
import { addDays, addMonths, daysBetween } from "./lib.mjs";

const div = (a, b) => (ok(a) && ok(b) && b !== 0 ? a / b : null);
const pct = (a, b) => { const x = div(a, b); return x == null ? null : x * 100; };
const near = (a, b, n = 10) => Math.abs(daysBetween(a, b)) <= n;
export const FLOWS = ["rev", "gp", "ebit", "ebitda", "ni", "eps", "int", "tax", "pti", "da", "cfo", "capex", "fcf", "divp", "buyb", "iss"];
const BAL = ["cash", "debt", "eq", "ta", "ca", "cl", "tl", "re", "mi", "pref"];

export const idxAt = (d, date) => { let lo = 0, hi = d.length; while (lo < hi) { const m = (lo + hi) >> 1; if (d[m] <= date) lo = m + 1; else hi = m; } return lo - 1; };

/* ---------- merge Yahoo (base) and SEC (longer history) ---------- */
// SEC tags differ by company, so an SEC line is only trusted if it fits what Yahoo reports for the same periods.
// A line that fails is dropped for that company: Yahoo's figure is used, and years only the SEC had become NA.
export function vetSec(Y, X) {
  if (!X || !Y) return X;
  const q = (X.q || []).map((p) => ({ ...p })), a = (X.a || []).map((p) => ({ ...p })), drop = (ks) => { for (const p of [...q, ...a]) for (const k of ks) delete p[k]; };
  const pairs = (k) => (Y.a || []).map((p) => [a.find((o) => near(o.d, p.d))?.[k], p[k]]).filter(([x, y]) => ok(x) && ok(y) && y !== 0), off = (k, tol) => { const ps = pairs(k), last = ps.at(-1); return last && Math.abs(last[0] / last[1] - 1) > tol; };
  const yr = 4 * (median((Y.q || []).slice(-5).map((p) => p.rev)) || NaN), sr = a.at(-1)?.rev;
  if (ok(sr) && ok(yr) && Y.q.length >= 4 && Y.q.some((p, i) => i && daysBetween(Y.q[i - 1].d, p.d) < 105) && sr / yr < 0.7 && (pairs("rev").at(-1) ? pairs("rev").at(-1)[0] / pairs("rev").at(-1)[1] < 0.9 : true)) drop(["rev", "gp"]);
  for (const p of [...q, ...a]) if (ok(p.da) && ok(p.rev) && p.rev > 0 && p.da > p.rev) { delete p.da; delete p.ebitda; } // filing typed in the wrong scale
  if (off("capex", 0.1)) drop(["capex", "fcf"]);
  if (off("cash", 0.1)) drop(["cash"]);
  q.forEach((p, i) => { // a restated year minus unrestated quarters gives a nonsense fourth quarter
    if (!ok(p.rev)) return; const m = median(q.slice(Math.max(0, i - 3), i + 4).filter((o) => o !== p).map((o) => o.rev));
    if (p.rev < 0 || (ok(m) && m > 0 && a.some((o) => o.d === p.d) && (p.rev < 0.4 * m || p.rev > 2.5 * m))) for (const k of FLOWS) delete p[k];
  });
  return { ...X, q, a };
}
// Yahoo's yearly sales are sometimes on another basis than its quarters (Novo Nordisk: before US rebates). The quarters match what the
// company reports, so where the two differ by 40% or more the yearly lines are dropped and show as NA.
export function vetYahoo(Y) {
  const w = (Y?.q || []).slice(-4), t = Y?.t; if (!t || w.length < 4 || w[3].d !== t.d || !ok(t.rev) || !w.every((p) => ok(p.rev)) || w.some((p, i) => i && (daysBetween(w[i - 1].d, p.d) < 75 || daysBetween(w[i - 1].d, p.d) > 105))) return Y;
  const x = t.rev / w.reduce((s, p) => s + p.rev, 0); if (x > 0.7 && x < 1.4) return Y;
  const cut = (p) => { const o = { ...p }; for (const k of ["rev", "gp", "ebit", "ebitda"]) delete o[k]; return o; };
  return { ...Y, a: (Y.a || []).map(cut), t: cut(t) };
}
export function mergeFin(Y, X) {
  Y = vetYahoo(Y);
  X = vetSec(Y, X);
  const join = (y = [], x = []) => {
    const out = (x || []).map((p) => ({ ...p }));
    for (const p of y || []) { const m = out.find((o) => near(o.d, p.d)); if (!m) out.push({ ...p }); else for (const [k, v] of Object.entries(p)) if (m[k] == null || k === "debt") m[k] = v; }
    return out.sort((a, b) => (a.d < b.d ? -1 : 1));
  };
  return { q: join(Y?.q, X?.q), a: join(Y?.a, X?.a), t: Y?.t || null };
}
// When was a period public? The SEC filing date where known, otherwise a cautious lag after period end.
const known = (p, lag) => p.f || addDays(p.d, lag);

function ltmFromQ(q, end) { // needs four consecutive quarters
  const w = q.slice(Math.max(0, end - 3), end + 1);
  if (w.length < 4) return null;
  for (let i = 1; i < 4; i++) { const g = daysBetween(w[i - 1].d, w[i].d); if (g < 75 || g > 105) return null; }
  const o = { d: w[3].d, sh: w[3].sh ?? null, per: "LTM" }; let n = 0;
  for (const k of FLOWS) if (w.every((p) => ok(p[k]))) { o[k] = w.reduce((s, p) => s + p[k], 0); n++; }
  return n >= 3 && (ok(o.rev) || ok(o.ni)) ? o : null;
}
const fill = (o, src) => { if (src && near(o.d, src.d)) for (const k of [...FLOWS, "sh"]) if (!ok(o[k]) && ok(src[k])) o[k] = src[k]; return o; };

export function finAt(F, date, latest) {
  const q = F.q.filter((p) => latest || known(p, 45) <= date), a = F.a.filter((p) => latest || known(p, 90) <= date);
  const lq = ltmFromQ(q, q.length - 1), la = a.at(-1) ? { ...a.at(-1), per: "FY" } : null, lt = latest && F.t ? { ...F.t, per: "LTM" } : null;
  const c = [lq, lt, la].filter(Boolean).sort((x, y) => (x.d === y.d || near(x.d, y.d) ? 0 : x.d < y.d ? 1 : -1));
  if (!c.length) return null;
  const L = { ...c[0] }; for (const o of c.slice(1)) fill(L, o);
  for (const [k, f] of [["ebitda", () => L.ebit + L.da], ["fcf", () => L.cfo - L.capex]]) if (!ok(L[k])) { const v = f(); if (ok(v)) L[k] = v; }
  { const s = [...q, ...a].filter((p) => ok(p.sh) && p.sh > 0 && Math.abs(daysBetween(p.d, L.d)) <= 400).sort((x, y) => (x.d < y.d ? -1 : 1)).at(-1); L.shl = s?.sh ?? null; } // last reported share count, used only when there is no current one
  let P = null; // the twelve months before that
  if (lq && near(lq.d, L.d)) P = ltmFromQ(q, q.length - 5);
  if (!P && la && near(la.d, L.d)) P = a.at(-2) || null;
  let yoyD = L.d, C = L; if (!P && a.length >= 2) { C = a.at(-1); P = a.at(-2); yoyD = C.d; }
  const bs = [...q, ...a].filter((p) => ok(p.ta) || ok(p.eq)).sort((x, y) => (x.d < y.d ? -1 : 1)); const b0 = bs.at(-1); let B = null;
  if (b0) { B = { d: b0.d }; for (const k of BAL) for (const p of bs.filter((p) => near(p.d, b0.d)).reverse()) if (ok(p[k])) { B[k] = p[k]; break; } }
  if (B && !(ok(B.debt) && ok(B.cash))) { const f = bs.filter((p) => ok(p.debt) && ok(p.cash) && daysBetween(p.d, B.d) < 280).at(-1); if (f) { B.debt = f.debt; B.cash = f.cash; B.nd = f.d; } } // half-year reports without a debt line: use the last balance sheet that has one
  return { L, P, C, yoyD, B, a };
}
const cagr = (a, k, yrs) => { // annual reports only; needs a positive start and end about `yrs` years apart
  const e = a.at(-1); if (!e) return null;
  const s = a.find((p) => Math.abs(daysBetween(p.d, e.d) - yrs * 365.25) < 40);
  return s && s[k] > 0 && e[k] > 0 ? ((e[k] / s[k]) ** (1 / yrs) - 1) * 100 : null;
};
export function fscore(a) {
  const [p, c] = a.slice(-2); if (!c || !near(addDays(p.d, 365), c.d, 25)) return { n: 0, s: null, tests: [] };
  const r = (x) => ({ roa: div(x.ni, x.ta), lev: div(x.debt ?? null, x.ta), cr: div(x.ca, x.cl), gm: div(x.gp, x.rev), at: div(x.rev, x.ta) }), C = r(c), P = r(p);
  const t = [["Positive net income", c.ni, (v) => v > 0], ["Positive operating cash flow", c.cfo, (v) => v > 0], ["Return on assets improved", ok(C.roa) && ok(P.roa) ? C.roa - P.roa : null, (v) => v > 0], ["Operating cash flow above net income", ok(c.cfo) && ok(c.ni) ? c.cfo - c.ni : null, (v) => v > 0],
    ["Debt to assets fell", ok(C.lev) && ok(P.lev) ? C.lev - P.lev : null, (v) => v <= 0], ["Current ratio improved", ok(C.cr) && ok(P.cr) ? C.cr - P.cr : null, (v) => v > 0], ["Share count did not rise", ok(c.sh) && ok(p.sh) ? c.sh / p.sh - 1 : null, (v) => v <= 0.001],
    ["Gross margin improved", ok(C.gm) && ok(P.gm) ? C.gm - P.gm : null, (v) => v > 0], ["Asset turnover improved", ok(C.at) && ok(P.at) ? C.at - P.at : null, (v) => v > 0]];
  const tests = t.map(([n, v, f]) => [n, ok(v) ? (f(v) ? 1 : 0) : null]), h = tests.filter((x) => x[1] != null);
  return { n: h.length, s: h.length >= 7 ? h.reduce((s, x) => s + x[1], 0) : null, tests, d: c.d };
}

/* ---------- stock context ---------- */
export function prepare(st, px, fund, sec, mo, own, usd) {
  const S = { st, px, own, mo, fund, sec, usd };
  S.F = fund || sec ? mergeFin(fund, sec) : null;
  S.ccy = fund?.ccy || (st.reg === "US" ? "USD" : null); S.fc = STATEMENT_CCY[st.s] || fund?.fc || (st.reg === "US" ? "USD" : null);
  S.mu = /^(GBp|GBX)$/.test(S.ccy || "") ? 100 : 1; S.maj = S.mu === 100 ? "GBP" : S.ccy;
  if (px) { S.s50 = smaSeries(px.c, 50); S.s200 = smaSeries(px.c, 200); S.rsi = rsiSeries(px.c); S.macd = macdSeries(px.c); }
  S.mult = multiples(S);
  return S;
}
const fx = (S, date) => { if (!S.fc || !S.maj) return null; if (S.fc === S.maj) return 1; const a = S.usd(S.fc, date), b = S.usd(S.maj, date); return ok(a) && ok(b) ? a / b : null; };

function valueAt(S, price, date, latest) { // multiples from a price and what was reported by then
  const z = S.F && finAt(S.F, date, latest), k = z && fx(S, date); if (!z || !ok(k)) return { z };
  const { L, B } = z, now = S.fund?.sh || null, hist = L.sh;
  const sh = latest && now ? now : ok(hist) && (!now || (hist / now > 0.4 && hist / now < 2.5)) ? hist : now ?? L.shl;
  if (!ok(sh) || sh <= 0) return { z };
  const pm = price / S.mu, mc = pm * sh, c = (v) => (ok(v) ? v * k : null);
  let eps = L.eps; const e2 = div(L.ni, ok(hist) && Math.abs(hist / sh - 1) < 0.25 ? hist : sh);
  if (!ok(eps) || (ok(e2) && e2 !== 0 && (eps / e2 < 0.8 || eps / e2 > 1.25))) eps = e2; // share-class mismatch: use net income per share
  let nd = B && ok(B.debt) && ok(B.cash) ? B.debt - B.cash : null; if (ok(nd) && c(nd) < -mc) nd = null; // client money held as cash (clearing houses)
  const oth = (B?.mi || 0) + (B?.pref || 0), ev = !S.st.fin && ok(nd) ? mc + c(nd + oth) : null;
  const pos = (v) => (ok(v) && v > 0 ? v : null);
  return { z, k, sh, mc, ev, eps, nd: ok(nd) ? c(nd + oth) : null, pe: div(pm, pos(c(eps))), evs: ok(ev) && ev > 0 ? div(ev, pos(c(L.rev))) : null, evx: ok(ev) && ev > 0 ? div(ev, pos(c(L.ebitda))) : null, pb: div(mc, pos(c(B?.eq))), pfcf: S.st.fin ? null : div(mc, pos(c(L.fcf))) };
}
const ttmDiv = (S, date) => { if (!S.mo?.div) return null; const a = addDays(date, -365); return S.mo.div.filter((x) => x[0] > a && x[0] <= date).reduce((s, x) => s + x[1], 0); };
function multiples(S) { // month-end history, using only statements public at the time
  const m = new Map((S.mo?.m || []).map(([ym, c]) => [ym, [addDays(addMonths(ym + "-01", 1), -1), c]]));
  if (S.px) S.px.d.forEach((d, i) => { if (i + 1 < S.px.d.length && S.px.d[i + 1].slice(0, 7) !== d.slice(0, 7)) m.set(d.slice(0, 7), [d, S.px.c[i]]); });
  return [...m.keys()].sort().slice(-61).map((k) => { const [d, c] = m.get(k), v = valueAt(S, c, d, false), t = ttmDiv(S, d); return { d, pe: v.pe ?? null, evs: v.evs ?? null, evx: v.evx ?? null, pb: v.pb ?? null, pfcf: v.pfcf ?? null, dy: ok(t) ? (t / c) * 100 : null }; });
}

const retTo = (p, i, date) => { const j = idxAt(p.d, date); return j < 0 || j >= i ? null : (p.c[i] / p.c[j] - 1) * 100; };
export function returns(p, i) {
  const d = p.d[i], j = idxAt(p.d, `${+d.slice(0, 4) - 1}-12-31`);
  const back = (n) => { const t = addMonths(d, -n); return p.d[0] <= addDays(t, 5) ? retTo(p, i, t) : null; };
  return { d1: i ? (p.c[i] / p.c[i - 1] - 1) * 100 : null, w1: retTo(p, i, addDays(d, -7)), m1: back(1), m3: back(3), m6: back(6), m12: back(12), ytd: j >= 0 ? (p.c[i] / p.c[j] - 1) * 100 : null };
}
function beta(p, i, b) { // weekly returns, up to two years, at least 50 weeks
  if (!b) return null; const x = [], y = []; let e = p.d[i];
  for (let w = 0; w < 104; w++) { const s = addDays(e, -7), a1 = idxAt(p.d, e), a0 = idxAt(p.d, s), b1 = idxAt(b.d, e), b0 = idxAt(b.d, s); if (a0 < 0 || b0 < 0) break; if (a1 > a0 && b1 > b0) { x.push(b.a[b1] / b.a[b0] - 1); y.push(p.a[a1] / p.a[a0] - 1); } e = s; }
  if (x.length < 50) return null; const mx = mean(x), my = mean(y); let c = 0, v = 0; x.forEach((q, n) => { c += (q - mx) * (y[n] - my); v += (q - mx) ** 2; }); return div(c, v);
}

export function rowAt(S, i, latest, ref) {
  const { st, px: p } = S, d = p.d[i], c = p.c[i], r = { s: st.s, reg: st.reg, sec: st.sec, fin: st.fin ? 1 : 0, mo: multiplesOnly(st.ind || "") ? 1 : 0, p: c, pd: d, ...returns(p, i) };
  const y0 = Math.max(0, idxAt(p.d, addMonths(d, -12)) + 1), full = p.d[0] <= addDays(addMonths(d, -12), 5);
  if (full) { let hi = -1, lo = 1e99, ch = -1, cl = 1e99; for (let k = y0; k <= i; k++) { hi = Math.max(hi, p.h[k]); lo = Math.min(lo, p.l[k]); if (k < i) { ch = Math.max(ch, p.c[k]); cl = Math.min(cl, p.c[k]); } }
    Object.assign(r, { hi, lo, dh: (c / hi - 1) * 100, dl: (c / lo - 1) * 100, nh: c > ch ? 1 : 0, nl: c < cl ? 1 : 0 }); }
  const s5 = S.s50[i], s2 = S.s200[i];
  r.s50 = s5; r.s200 = s2; r.a50 = ok(s5) ? (c / s5 - 1) * 100 : null; r.a200 = ok(s2) ? (c / s2 - 1) * 100 : null; r.gx = ok(s5) && ok(s2) ? (s5 / s2 - 1) * 100 : null;
  r.rsi = S.rsi[i]; r.macd = S.macd.macd[i]; r.macs = S.macd.signal[i]; r.mach = ok(S.macd.hist[i]) ? (S.macd.hist[i] / c) * 100 : null;
  const x = lastCross(S.s50, S.s200, i); r.cross = x ? [x.type, p.d[x.i]] : null;
  r.trend = !ok(s2) ? null : c > s5 && s5 > s2 ? "Uptrend" : c < s5 && s5 < s2 ? "Downtrend" : "Mixed";
  if (i >= 200) { const a = Math.max(1, i - 251), rr = []; let pk = p.a[a - 1], dd = 0; for (let k = a; k <= i; k++) { rr.push(Math.log(p.a[k] / p.a[k - 1])); pk = Math.max(pk, p.a[k]); dd = Math.min(dd, p.a[k] / pk - 1); } r.vol = sd(rr) * Math.sqrt(252) * 100; r.mdd = dd * 100; }
  r.beta = beta(p, i, ref.spx);
  const rel = (b, n) => { if (!b) return null; const j = idxAt(b.d, d); if (j < 0) return null; const q = returns(b, j)["m" + n]; return ok(q) && ok(r["m" + n]) ? r["m" + n] - q : null; };
  const home = ref.home(st); for (const n of [1, 3, 6, 12]) { r["rs" + n] = rel(ref.spx, n); r["rss" + n] = rel(home, n); }

  const v = valueAt(S, c, d, latest), z = v.z;
  if (z) {
    const { L, P, C, B, a } = z, k = v.k, m = (q) => (ok(q) && ok(k) ? q * k : null);
    Object.assign(r, { fd: L.d, per: L.per, ad: a.at(-1)?.d || null, bd: B?.nd || B?.d || null, sh: v.sh ?? null, mu: S.mu, nd: v.nd ?? null, pe: v.pe, evs: v.evs, evx: v.evx, pb: v.pb, pfcf: v.pfcf, eps: v.eps ?? null });
    for (const f of ["rev", "ebit", "ebitda", "ni", "cfo", "capex", "fcf"]) r[f] = m(L[f]);
    if (st.fin) r.fcf = null;
    r.eq = m(B?.eq); r.mcl = v.mc ?? null; r.ev = v.ev ?? null; const u = S.maj && S.usd(S.maj, d); r.mc = ok(v.mc) && ok(u) ? (v.mc * u) / 1e9 : null;
    r.gm = st.fin ? null : pct(L.gp, L.rev); r.om = st.fin ? null : pct(L.ebit, L.rev); r.nm = pct(L.ni, L.rev); r.fm = st.fin ? null : pct(L.fcf, L.rev);
    r.rg = P && P.rev > 0 && ok(C.rev) ? (C.rev / P.rev - 1) * 100 : null; if (!ok(r.rg) && a.length > 1 && a.at(-2).rev > 0 && ok(a.at(-1).rev) && daysBetween(a.at(-2).d, a.at(-1).d) < 380) { r.rg = (a.at(-1).rev / a.at(-2).rev - 1) * 100; z.yoyD = a.at(-1).d; } r.eg = P && P.eps > 0 && ok(C.eps) ? (C.eps / P.eps - 1) * 100 : P && !ok(C.eps) && P.ni > 0 && ok(C.ni) ? (C.ni / P.ni - 1) * 100 : null; r.yd = z.yoyD;
    const om0 = P && !st.fin ? pct(P.ebit, P.rev) : null, om1 = st.fin ? null : pct(C.ebit, C.rev); r.omd = ok(om0) && ok(om1) ? om1 - om0 : null;
    const ea = a.map((q) => ({ ...q, eps: ok(q.eps) ? q.eps : div(q.ni, q.sh) }));
    r.r3 = cagr(a, "rev", 3); r.r5 = cagr(a, "rev", 5); r.e3 = cagr(ea, "eps", 3); r.e5 = cagr(ea, "eps", 5); r.f5 = st.fin ? null : cagr(a, "fcf", 5);
    r.peg3 = r.pe && r.e3 > 0 ? r.pe / r.e3 : null; r.peg5 = r.pe && r.e5 > 0 ? r.pe / r.e5 : null;
    r.roe = B?.eq > 0 ? pct(L.ni, B.eq) : null;
    if (!st.fin) {
      const ic = B && ok(B.eq) && ok(B.debt) && ok(B.cash) ? B.eq + (B.mi || 0) + B.debt - B.cash : null, tx = L.pti > 0 && ok(L.tax) ? Math.min(0.35, Math.max(0, L.tax / L.pti)) : ok(L.pti) && L.pti <= 0 ? 0 : null;
      r.roic = ic > 0 && ok(tx) && ok(L.ebit) ? ((L.ebit * (1 - tx)) / ic) * 100 : null;
      r.fy = v.mc && ok(r.fcf) ? (r.fcf / v.mc) * 100 : null; r.conv = L.ni > 0 ? pct(L.fcf, L.ni) : null; r.accr = ok(L.ni) && ok(L.cfo) ? pct(L.ni - L.cfo, B?.ta) : null;
      r.nde = L.ebitda > 0 && B && ok(B.debt) && ok(B.cash) ? (B.debt - B.cash) / L.ebitda : null; r.icov = L.int > 0 ? div(L.ebit, L.int) : null; r.cr = div(B?.ca, B?.cl);
      const zs = B && [[1.2, B.ca - B.cl, B.ta], [1.4, B.re, B.ta], [3.3, L.ebit, B.ta], [0.6, ok(k) ? v.mc / k : null, B.tl], [1, L.rev, B.ta]].map(([w, n, q]) => { const t = div(n, q); return t == null ? null : w * t; });
      r.z = zs && zs.every(ok) ? zs.reduce((s, t) => s + t, 0) : null; r.pay = L.fcf > 0 ? pct(L.divp, L.fcf) : null;
      const fs = fscore(a); r.fsc = fs.s; r.fscn = fs.n; if (latest) S.fs = fs;
    }
    // inputs for the best-fit intrinsic value: normal levels from up to five annual reports
    const yrs = a.slice(-5), avg = (f, min) => { const x = yrs.map(f).filter(ok); return x.length >= min ? mean(x) : null; }, tr = (q) => (q.pti > 0 && ok(q.tax) ? Math.min(0.35, Math.max(0, q.tax / q.pti)) : 0.21);
    const fcff = (q) => (ok(q.fcf) && q.rev > 0 ? ((q.fcf + (ok(q.int) ? q.int * (1 - tr(q)) : 0)) / q.rev) * 100 : null);
    r.tx = tr(L) * 100; r.db = m(B?.debt); r.it = m(L.int); r.dps = null;
    r.um = st.fin ? null : fcff(L); r.uma = st.fin ? null : avg(fcff, 3); r.oma = st.fin ? null : avg((q) => (q.rev > 0 ? pct(q.ebit, q.rev) : null), 3); r.ema = st.fin ? null : avg((q) => (q.rev > 0 && ok(q.ebit) && ok(q.da) ? ((q.ebit + q.da) / q.rev) * 100 : null), 3); r.roea = avg((q) => (q.eq > 0 ? pct(q.ni, q.eq) : null), 3);
    r.ret = L.ni > 0 ? Math.max(0, Math.min(1, 1 - ((L.divp || 0) + Math.max(0, (L.buyb || 0) - (L.iss || 0))) / L.ni)) * 100 : null;
    r.shy = v.mc && ok(k) && (ok(L.divp) || ok(L.buyb)) ? ((((L.divp || 0) + (L.buyb || 0) - (L.iss || 0)) * k) / v.mc) * 100 : null;
  }
  const t = ttmDiv(S, d); r.dy = ok(t) && t / c < 0.25 ? (t / c) * 100 : null;
  if (r.dy != null && t > 0 && z?.L?.divp > 0 && ok(v.k) && v.sh > 0) { const q = ((t / S.mu) * v.sh) / (z.L.divp * v.k); if (q > 2.8 || q < 0.3) r.dy = null; } // dividends listed in another currency or share class
  r.dps = ok(t) && r.dy != null ? t : null; if (ref.rf) r.rf = ref.rf(d);
  const h = S.mult.filter((q) => q.d <= d); // own-history percentile needs at least 24 month-ends
  for (const q of ["pe", "evs", "evx", "pb", "pfcf", "dy"]) { const g = h.map((w) => w[q]).filter(ok); r["h" + q] = g.length >= 24 ? pctRank(r[q], g) : null; r["m" + q] = g.length >= 24 ? median(g) : null; if (latest) { r["n" + q] = g.length; } }
  const o = S.own; if (o && (latest || o.sid <= d)) if (latest) Object.assign(r, { si: o.si, dtc: o.dtc, sid: o.sid, ins: o.ins, ibs: o.ibs, iss: o.iss, ibn: o.ibn, isn: o.isn, buyers: o.buyers, sellers: o.sellers, inst: o.inst, instc: o.instc, instd: o.instd, ned: o.ned, nede: o.nede, od: o.fetched_at?.slice(0, 10) });
  return r;
}
// EV/Sales only means something next to companies with similar growth and margins: median of the ten closest, from any sector where the ratio is used.
function salesPeers(rows) {
  const lim = (x, a, b) => Math.max(a, Math.min(b, x)), P = rows.filter((r) => !r.fin && !r.mo && !["Real Estate", "Utilities", "Energy", "Materials"].includes(r.sec) && ok(r.evs) && ok(r.rg) && ok(r.om));
  const xy = (r) => [lim(r.rg, -20, 60) / 10, lim(r.om, -40, 50) / 12, lim(ok(r.gm) ? r.gm : 45, 0, 90) / 25]; for (const r of P) r._x = xy(r);
  for (const r of rows) { r.pevs = null; if (P.length < 40 || r.fin || !ok(r.rg) || !ok(r.om)) continue; const x = r._x || xy(r);
    r.pevs = median(P.filter((q) => q !== r && q.s.slice(0, 3) + q.sec !== r.s.slice(0, 3) + r.sec).map((q) => [q._x.reduce((s, v, i) => s + (v - x[i]) ** 2, 0), q.evs]).sort((a, b) => a[0] - b[0]).slice(0, 10).map((q) => q[1])); }
  for (const r of P) delete r._x;
}
export function sectorRanks(rows) {
  salesPeers(rows); // percentile inside the stock's sector, over the whole universe
  const by = {}; for (const r of rows) (by[r.sec] ||= []).push(r);
  for (const g of Object.values(by)) for (const k of ["pe", "evs", "evx", "pb", "pfcf", "dy"]) { const a = g.map((r) => r[k]).filter(ok), m = median(a); for (const r of g) { r["s" + k] = a.length >= 5 ? pctRank(r[k], a) : null; r["q" + k] = a.length >= 5 ? m : null; } }
}
