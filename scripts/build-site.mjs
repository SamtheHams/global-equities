// Reads data/, computes everything, writes site/ (the web page) and today's data/snapshots/ file.
import fs from "node:fs";
import { INDICES, MACRO, ETFS, SECTOR_ETF, HOME_INDEX, REGIONS, MAG7, stocks } from "./universe.mjs";
import { readPx, readJson, writeJson, safe, sig, addDays, addMonths, daysBetween } from "./lib.mjs";
import { prepare, rowAt, sectorRanks, returns, idxAt } from "./metrics.mjs";
import { ok, ITEMS, median } from "../site-src/engine.js";

const OUT = "site"; fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(`${OUT}/data/s`, { recursive: true });
for (const f of fs.readdirSync("site-src")) fs.copyFileSync(`site-src/${f}`, `${OUT}/${f}`);
const sum = readJson("data/_summary.json", {}), tre = readJson("data/treasury.json"), ecb = readJson("data/ecb.json"), extra = readJson("data/extra_closes.json", {});
const round = (o, n = 5) => { for (const k in o) if (typeof o[k] === "number") o[k] = Number.isFinite(o[k]) ? sig(o[k], n) : null; return o; };
const pxc = {}, px = (s) => (s in pxc ? pxc[s] : (pxc[s] = readPx(s)));

/* currency: US dollars per 1 unit, at the latest close on or before a date */
const FXS = { EUR: ["EURUSD=X", 1], GBP: ["GBPUSD=X", 1], CHF: ["CHF=X", 0], JPY: ["JPY=X", 0], HKD: ["HKD=X", 0], SGD: ["SGD=X", 0], CNY: ["CNY=X", 0], TWD: ["TWD=X", 0], KRW: ["KRW=X", 0], INR: ["INR=X", 0], AUD: ["AUDUSD=X", 1], CAD: ["CAD=X", 0], BRL: ["BRL=X", 0], SAR: ["SAR=X", 0], DKK: ["DKK=X", 0], SEK: ["SEK=X", 0], NOK: ["NOK=X", 0] };
const usd = (c, d) => { if (c === "USD") return 1; const f = FXS[c], p = f && px(f[0]); if (!p) return null; const i = idxAt(p.d, d); if (i < 0) return null; return f[1] ? p.c[i] : 1 / p.c[i]; };
const spx = px("^GSPC"), spy = px("SPY"); if (!spx) { console.error("No S&P 500 history (data/px/_GSPC.csv). Site not built."); process.exit(1); }
const ref = { spx, rf: (d) => { const t = px("^TNX"), i = t ? idxAt(t.d, d) : -1; if (i >= 0) return t.c[i]; const y = tre?.rows?.filter((x) => x.d <= d).at(-1); return y ? y.y10 : null; }, home: (st) => px(st.reg === "US" ? SECTOR_ETF[st.sec] : HOME_INDEX[st.reg]) };

/* ---------- stocks ---------- */
const uni = stocks(), S = [], rows = [];
for (const st of uni) {
  const f = safe(st.s), p = px(st.s); if (!p) continue;
  const c = prepare(st, p, readJson(`data/fund/${f}.json`), readJson(`data/sec/${f}.json`), readJson(`data/mo/${f}.json`), readJson(`data/own/${f}.json`), usd);
  S.push(c); const r = rowAt(c, p.d.length - 1, true, ref); r.n = st.n; r.ind = st.ind; r.ccy = c.ccy; r.fc = c.fc; rows.push(r);
}
sectorRanks(rows);
const have = new Set(rows.map((r) => r.s)), missing = uni.filter((s) => !have.has(s.s)).map((s) => s.s);

/* Mega-cap contribution to the S&P 500 YTD return: full market-cap weights at the last close of the prior year, today's share count held constant */
const lastUS = spx.d.at(-1), y0 = `${+lastUS.slice(0, 4) - 1}-12-31`;
{ const seen = new Set(), mem = uni.filter((s) => s.reg === "US"); let tot = 0, n = 0; const w = {};
  for (const st of mem) { const c = S.find((x) => x.st === st), i = c ? idxAt(c.px.d, y0) : -1; if (i < 0 || !c.fund?.sh) continue; n++; if (seen.has(st.cik)) { w[st.s] = w["#" + st.cik]; continue; } seen.add(st.cik); const m = c.px.c[i] * c.fund.sh; tot += m; w[st.s] = w["#" + st.cik] = m; }
  if (n >= mem.length * 0.9) for (const r of rows) if (w[r.s] && ok(r.ytd)) { r.w0 = (w[r.s] / tot) * 100; r.ctr = (r.w0 * r.ytd) / 100; } }

/* ---------- market data ---------- */
const series = {}, pack = (s, extraC) => { const p = px(s); if (!p) return; const d0 = p.d[0]; series[s] = { d0, o: p.d.map((d) => daysBetween(d0, d)), c: p.c.map((x) => sig(x, 6)), ...(extraC ? { u: extraC(p) } : {}) }; };
const quote = (s, usdf) => { const p = px(s); if (!p) { const e = extra[s]; return e ? { ...e } : { p: null }; } const i = p.d.length - 1, o = { p: p.c[i], pd: p.d[i], asof: sum.prices?.[s]?.asof || null, ...returns(p, i), spark: p.c.slice(-60).map((x) => sig(x, 5)) };
  if (usdf) { const q = { d: p.d, c: p.d.map((d, k) => { const r = usdf(d); return r ? p.c[k] * r : null; }) }; if (q.c.every(ok)) { const u = returns(q, i); Object.assign(o, { u1m: u.m1, u6m: u.m6, u12m: u.m12, uytd: u.ytd }); } } return round(o, 7); };
const indices = INDICES.map(([s, n, reg, ccy, , , minor]) => { const f = ccy === "USD" ? null : (d) => usd(ccy, d), u = f && px(FXS[ccy][0]) ? f : null; pack(s, ccy === "USD" ? null : (p) => (u ? p.d.map((d, i) => sig(p.c[i] * (u(d) || NaN), 6)) : null)); const q = quote(s, u); if (ccy === "USD") Object.assign(q, { u1m: q.m1, u6m: q.m6, u12m: q.m12, uytd: q.ytd }); return { s, n, reg, ccy, minor: minor || 0, ...q }; });
const macro = MACRO.map(([s, n, unit]) => { pack(s); return { s, n, unit, ...quote(s) }; });
const chg = (a, k, y) => { const l = a.at(-1), p = a.at(-2); const b = a.filter((x) => x.d < l.d.slice(0, 4) + "-01-01").at(-1); return { p: l[k], pd: l.d, d1: p ? (y ? l[k] - p[k] : (l[k] / p[k] - 1) * 100) : null, ytd: b ? (y ? l[k] - b[k] : (l[k] / b[k] - 1) * 100) : null, spark: a.length > 5 ? a.slice(-60).map((x) => x[k]) : undefined }; };
if (tre?.rows?.length) { macro.unshift({ s: "UST2Y", n: "US 2Y yield", unit: "%", pp: 1, src: "US Treasury (official par yield)", ...round(chg(tre.rows, "y2", 1)) }); const t = macro.find((m) => m.s === "^TNX"); if (t.p == null) Object.assign(t, { src: "US Treasury (official par yield)", ...round(chg(tre.rows, "y10", 1)) }); }
else macro.unshift({ s: "UST2Y", n: "US 2Y yield", unit: "%", pp: 1, p: null });
{ const t = macro.find((m) => m.s === "^TNX"); t.pp = 1; const p = px("^TNX"); if (p) { const i = p.c.length - 1, j = idxAt(p.d, y0); t.d1 = i ? sig(p.c[i] - p.c[i - 1]) : null; t.ytd = j >= 0 ? sig(p.c[i] - p.c[j]) : null; } }
if (ecb?.rows?.length) { const e = ecb.rows.map((x) => ({ d: x.d, a: x.USD, b: x.JPY / x.USD })); for (const [s, k] of [["EURUSD=X", "a"], ["JPY=X", "b"]]) { const t = macro.find((m) => m.s === s); if (t.p == null) Object.assign(t, { src: "ECB reference rate", ...round(chg(e, k)) }); } }
const etfs = ETFS.map(([s, n]) => { pack(s); return { s, n, ...quote(s) }; });

const last = (g) => { const c = {}; for (const r of rows) if (REGIONS[g].includes(r.reg)) c[r.pd] = (c[r.pd] || 0) + 1; return Object.entries(c).sort((a, b) => b[1] - a[1])[0]?.[0] || null; }; // the date most stocks of that region share
/* breadth: today and the last 130 sessions */
const breadth = (reg, cal) => { const inR = (x) => REGIONS[reg].includes(x.reg), g = S.filter((c) => inR(c.st)); if (g.length < 20 || !cal) return null; const day = last(reg), R = rows.filter((r) => inR(r) && r.pd === day), n = (f) => R.filter(f).length, share = (k) => { const a = R.filter((r) => ok(r[k])); return a.length ? (a.filter((r) => r[k] > 0).length / a.length) * 100 : null; };
  const hist = cal.d.slice(-130).map((d) => { let a = 0, na = 0, b = 0, nb = 0; for (const c of g) { const i = idxAt(c.px.d, d); if (i < 0) continue; if (ok(c.s50[i])) { na++; if (c.px.c[i] > c.s50[i]) a++; } if (ok(c.s200[i])) { nb++; if (c.px.c[i] > c.s200[i]) b++; } } return [d, na > 20 ? sig((a / na) * 100, 3) : null, nb > 20 ? sig((b / nb) * 100, 3) : null]; });
  return { d: day, n: R.length, of: uni.filter(inR).length, adv: n((r) => r.d1 > 0), dec: n((r) => r.d1 < 0), unch: n((r) => r.d1 === 0), a50: sig(share("a50"), 3), a200: sig(share("a200"), 3), nh: n((r) => r.nh), nl: n((r) => r.nl), med: sig(median(R.map((r) => r.d1)), 3), hist }; };

/* ---------- backtest inputs: one point-in-time row per stock per month-end ---------- */
const KEYS = [...new Set([...Object.values(ITEMS).flatMap((g) => Object.keys(g)).filter((k) => !["up", "gap", "rcoc"].includes(k)), "p", "sh", "nd", "mu", "fcf", "rev", "r5", "f5", "roic", "mo", "rg", "sec", "rf", "beta", "mcl", "db", "it", "tx", "um", "uma", "oma", "ema", "om", "ebit", "ebitda", "ni", "eq", "roea", "ret", "dps", "e5", "mpe", "mevx", "mevs", "pevs", "qpe", "qevx", "reg", "fin"])];
const fwd = (p, d, n) => { const i = idxAt(p.d, d); return i < 0 || i + n >= p.a.length ? null : sig((p.a[i + n] / p.a[i] - 1) * 100, 4); };
const slim = (r) => KEYS.map((k) => (typeof r[k] === "number" ? sig(r[k], 4) : r[k] ?? null));
const ends = spx.d.filter((d, i) => i + 1 < spx.d.length && spx.d[i + 1].slice(0, 7) !== d.slice(0, 7)).slice(-13), bench = spy || spx;
const bt = { keys: [...KEYS, "s", "f1", "f3"], recs: [] };
for (const d of ends) { const rs = []; for (const c of S) { const i = idxAt(c.px.d, d); if (i < 60 || daysBetween(c.px.d[i], d) > 7) continue; const r = rowAt(c, i, false, ref); r._c = c; rs.push(r); } if (!rs.length) continue; sectorRanks(rs); bt.recs.push({ d, b1: fwd(bench, d, 21), b3: fwd(bench, d, 63), rows: rs.map((r) => [...slim(r), r.s, fwd(r._c.px, d, 21), fwd(r._c.px, d, 63)]) }); }
writeJson(`${OUT}/data/bt.json`, bt);

/* ---------- daily snapshot, and the forward test built from stored snapshots ---------- */
fs.mkdirSync("data/snapshots", { recursive: true });
const SK = ["s", "pd", "fd", ...KEYS, "mc", "pe", "evs", "evx", "pb", "pfcf", "dy", "ytd"], day = rows.map((r) => r.pd).sort().at(-1);
if (day) fs.writeFileSync(`data/snapshots/${day}.csv`, SK.join(",") + "\n" + rows.map((r) => SK.map((k) => (typeof r[k] === "number" ? sig(r[k], 5) : r[k] ?? "")).join(",")).join("\n") + "\n");
const snap = { keys: bt.keys, recs: [], stored: 0, first: null }, byS = new Map(S.map((c) => [c.st.s, c])); let lastD = null;
for (const f of fs.readdirSync("data/snapshots").filter((f) => /^\d{4}-\d\d-\d\d\.csv$/.test(f)).sort()) { const d = f.slice(0, 10); snap.stored++; snap.first ||= d; if (lastD && daysBetween(lastD, d) < 7) continue; const b1 = fwd(bench, d, 21); if (b1 == null) continue; lastD = d;
  const [h, ...ls] = fs.readFileSync(`data/snapshots/${f}`, "utf8").trim().split("\n"), H = h.split(","); snap.recs.push({ d, b1, b3: fwd(bench, d, 63), rows: ls.map((l) => { const c = l.split(","), o = Object.fromEntries(H.map((k, i) => [k, c[i] === "" ? null : isNaN(+c[i]) ? c[i] : +c[i]])), p = byS.get(o.s)?.px; return p ? [...slim(o), o.s, fwd(p, o.pd, 21), fwd(p, o.pd, 63)] : null; }).filter(Boolean) }); }
snap.recs = snap.recs.slice(-60); writeJson(`${OUT}/data/snap.json`, snap);

/* ---------- per-stock files ---------- */
const chk = { rev: [0, 0], ni: [0, 0], differ: [] };
for (const c of S) { const p = c.px, d0 = p.d[0], F = c.F || { q: [], a: [], t: null }, g = (x) => round({ ...x }, 6), i0 = Math.max(0, p.d.length - 545);
  if (c.sec && c.fund?.a?.length) { const y = c.fund.a.at(-1), x = c.sec.a.find((q) => Math.abs(daysBetween(q.d, y.d)) <= 10); if (x) for (const k of ["rev", "ni"]) if (ok(x[k]) && ok(y[k]) && y[k] !== 0) { chk[k][1]++; if (Math.abs(x[k] / y[k] - 1) <= 0.02) chk[k][0]++; else chk.differ.push(`${c.st.s} ${k === "rev" ? "revenue" : "net income"} FY ${y.d}`); } }
  writeJson(`${OUT}/data/s/${safe(c.st.s)}.json`, { s: c.st.s, src: c.fund?.src || "Yahoo Finance", sec: c.sec ? 1 : 0, fund_at: c.fund?.fetched_at || null, px: { d0, o: p.d.slice(i0).map((d) => daysBetween(d0, d)), op: p.o.slice(i0), h: p.h.slice(i0), l: p.l.slice(i0), c: p.c.slice(i0), v: p.v.slice(i0) }, q: F.q.slice(-24).map(g), a: F.a.slice(-8).map(g), mult: c.mult.map((m) => round({ ...m }, 4)), div: (c.mo?.div || []).slice(-24), fs: c.fs || null }); }

for (const r of rows) round(r, 6);
const all = (o) => Object.values(o || {}), errs = Object.entries(sum.prices || {}).filter(([, v]) => v.error).map(([s, v]) => [s, v.error]);
const core = { built: new Date().toISOString(), fetched: sum.generated_at || null, us: lastUS, eu: last("EU"), as: last("AS"), ot: last("OT"), mode: process.env.SITE_NOTE || null,
  indices, macro, etfs, breadth: { US: breadth("US", spx), EU: breadth("EU", px("^STOXX50E")), AS: breadth("AS", px("^HSI")) }, mag7: MAG7, verify: readJson("data/verify.json"), chk, missing,
  status: { prices: [all(sum.prices).filter((v) => !v.error).length, all(sum.prices).length], fund: [S.filter((c) => c.fund).length, uni.length], fundOldest: S.map((c) => c.fund?.fetched_at).filter(Boolean).sort()[0] || null, sec: [S.filter((c) => c.sec).length, uni.filter((s) => s.cik).length], own: [S.filter((c) => c.own).length, uni.length], sp500: readJson("data/sp500.meta.json"), treasury: tre?.rows?.at(-1)?.d || null, ecb: ecb?.rows?.at(-1)?.d || null, snapshots: snap.stored, firstSnap: snap.first, errs: errs.slice(0, 60), notes: sum.notes || [], fundSrc: S.find((c) => c.fund?.src)?.fund.src || "Yahoo Finance" } };
writeJson(`${OUT}/data/core.json`, core); writeJson(`${OUT}/data/u.json`, rows); writeJson(`${OUT}/data/series.json`, series);
console.log(`site built: ${rows.length} stocks (${missing.length} without prices), US close ${core.us}, Europe close ${core.eu}, ${bt.recs.length} backtest months, ${snap.stored} snapshots`);
