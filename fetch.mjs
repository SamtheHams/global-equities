// Pulls Yahoo Finance data through the yahoo-finance2 library. Runs on GitHub Actions, not on your computer.
//   prices        every run
//   fundamentals, ownership, monthly history   when the stored copy is older than 6 days
// One ticker failing never stops the job: the error is written to data/_summary.json and the old file is kept.
import fs from "node:fs";
import { pathToFileURL } from "node:url";
import { INDICES, MACRO, FX, ETFS, stocks, readSp500, parseCsvLine } from "./universe.mjs";
import { safe, sleep, num, sig, toDate, iso, isoIn, addMonths, readJson, writeJson, ageDays, retry } from "./lib.mjs";

const OPT = [undefined, { validateResult: false }];
const REFRESH_DAYS = 6;

/* ---------- daily bars: keep only finished sessions ---------- */
export function cleanBars(r, now, roundTheClock) {
  const m = r.meta || {}, tz = m.exchangeTimezoneName || "UTC", by = new Map();
  for (const q of r.quotes || []) { const d = isoIn(q.date, tz); if (d && num(q.close) > 0) by.set(d, q); } // a repeated date keeps the later row
  let ds = [...by.keys()].sort();
  const start = toDate(m.currentTradingPeriod?.regular?.start), end = toDate(m.currentTradingPeriod?.regular?.end);
  let live = false;
  if (!roundTheClock && ds.length && start && end && now < end && isoIn(start, tz) === ds.at(-1)) { by.delete(ds.pop()); live = true; } // session still open: drop the unfinished bar
  const mt = toDate(m.regularMarketTime), md = mt && isoIn(mt, tz);
  if (!roundTheClock && !live && md && ds.length && md > ds.at(-1) && end && !(start && now >= start && now < end) && num(m.regularMarketPrice) > 0) { // Yahoo sometimes posts the closing quote before the daily bar
    const p = m.regularMarketPrice; by.set(md, { open: null, high: m.regularMarketDayHigh, low: m.regularMarketDayLow, close: p, adjclose: p, volume: m.regularMarketVolume }); ds.push(md);
  }
  const rows = ds.map((d) => { const q = by.get(d); return [d, sig(q.open) ?? "", sig(q.high) ?? "", sig(q.low) ?? "", sig(q.close), sig(q.adjclose) ?? sig(q.close), num(q.volume) ?? ""]; });
  const n = rows.length; if (!roundTheClock && n > 1 && !rows[n - 1][6] && rows[n - 1][4] === rows[n - 2][4]) rows.pop(); // a placeholder: no volume and the previous close repeated
  return { rows, asof: roundTheClock && mt ? mt.toISOString() : null };
}

/* ---------- fundamentals: reported fields only, renamed to one short schema ---------- */
const FLOW = { rev: ["totalRevenue", "operatingRevenue"], gp: ["grossProfit"], ebit: ["operatingIncome", "EBIT"], ebitda: ["EBITDA"], ni: ["netIncomeCommonStockholders", "netIncome"], eps: ["dilutedEPS", "basicEPS"],
  sh: ["dilutedAverageShares", "ordinarySharesNumber"], int: ["interestExpense"], tax: ["taxProvision"], pti: ["pretaxIncome"], da: ["reconciledDepreciation", "depreciationAndAmortization"], cfo: ["operatingCashFlow"], capex: ["capitalExpenditure"], fcf: ["freeCashFlow"],
  divp: ["cashDividendsPaid", "commonStockDividendPaid"], buyb: ["repurchaseOfCapitalStock"], iss: ["issuanceOfCapitalStock"] };
const STOCK = { cash: ["cashCashEquivalentsAndShortTermInvestments", "cashAndCashEquivalents"], debt: ["totalDebt"], eq: ["stockholdersEquity", "commonStockEquity"], ta: ["totalAssets"], ca: ["currentAssets"], cl: ["currentLiabilities"], tl: ["totalLiabilitiesNetMinorityInterest"], re: ["retainedEarnings"], mi: ["minorityInterest"], pref: ["preferredStock"] };
const ABS = new Set(["int", "capex", "divp", "buyb", "iss"]);
export function canon(row) {
  const o = { d: iso(row.date) };
  for (const [k, names] of Object.entries({ ...FLOW, ...STOCK })) for (const n of names) { const v = num(row[n]); if (v != null) { o[k] = ABS.has(k) ? Math.abs(v) : v; break; } }
  return o;
}
const canonAll = (a) => (Array.isArray(a) ? a.map(canon).filter((x) => x.d && Object.keys(x).length > 3).sort((x, y) => (x.d < y.d ? -1 : 1)) : []);

async function main() {
  const { default: Mod } = await import("yahoo-finance2");
  const yf = new (Mod.default || Mod)({ suppressNotices: ["yahooSurvey", "ripHistorical"] });
  await run(yf, { scope: process.env.RUN_SCOPE || "all", force: process.env.FORCE_REFRESH === "true", minutes: +(process.env.FUND_MINUTES || 120), pause: 250, now: new Date(), refreshList: true });
}

export async function run(yf, { scope, force, minutes, pause, now, refreshList }) {
  for (const d of ["px", "mo", "fund", "own"]) fs.mkdirSync(`data/${d}`, { recursive: true });
  const S = { generated_at: now.toISOString(), scope, source: "Yahoo Finance via yahoo-finance2", prices: {}, monthly: {}, fundamentals: {}, ownership: {}, notes: [] };
  const old = readJson("data/_summary.json", {});
  const E = (e) => String(e?.message || e).replace(/\s+/g, " ").slice(0, 160);

  /* S&P 500 membership, weekly */
  const LST = "data/sp500.meta.json";
  if (refreshList && (force || ageDays(LST) > REFRESH_DAYS)) {
    try {
      const r = await fetch("https://raw.githubusercontent.com/datasets/s-and-p-500-companies/main/data/constituents.csv");
      const t = await r.text(), ls = t.trim().split(/\r?\n/);
      if (!r.ok || ls.length < 480 || !parseCsvLine(ls[0]).includes("GICS Sub-Industry")) throw new Error(`unexpected list (${r.status}, ${ls.length} rows)`);
      fs.writeFileSync("data/sp500.csv", t); writeJson(LST, { fetched_at: now.toISOString(), members: ls.length - 1 });
    } catch (e) { S.notes.push(`S&P 500 list not refreshed, using the stored one: ${E(e)}`); }
  }
  readSp500();
  const known = new Set([...INDICES, ...MACRO, ...ETFS, ...stocks().map((x) => [x.s])].map((x) => x[0]).concat(FX)); // retired symbols leave the status list
  const all = stocks(), euro = (x) => x.reg !== "US";
  const clock = new Set([...MACRO.map((x) => x[0]), ...FX].filter((s) => s !== "^TNX"));
  const list = [...INDICES.filter((x) => scope !== "europe" || x[2] !== "US").map((x) => x[0]), ...MACRO.map((x) => x[0]), ...FX,
    ...(scope === "europe" ? [] : ETFS.map((x) => x[0])), ...all.filter((x) => scope !== "europe" || euro(x)).map((x) => x.s)];

  /* 1. daily prices */
  const from = addMonths(iso(now), -26), fxFrom = addMonths(iso(now), -63); let fail = 0; // currencies go back further, to convert older statements
  for (const s of list) {
    try {
      const r = await retry(() => yf.chart(s, { period1: /=X$/.test(s) ? fxFrom : from, interval: "1d" }, OPT[1]));
      const { rows, asof } = cleanBars(r, now, clock.has(s));
      if (!rows.length) throw new Error("no closes returned");
      fs.writeFileSync(`data/px/${safe(s)}.csv`, "date,open,high,low,close,adjclose,volume\n" + rows.map((x) => x.join(",")).join("\n") + "\n");
      S.prices[s] = { rows: rows.length, last: rows.at(-1)[0], ccy: r.meta?.currency || null, ...(asof ? { asof } : {}) };
    } catch (e) { fail++; S.prices[s] = { ...(old.prices?.[s] || {}), error: E(e) }; console.log(`FAIL price ${s}: ${E(e)}`); }
    await sleep(pause);
  }
  for (const [s, v] of Object.entries(old.prices || {})) if (!S.prices[s] && known.has(s)) S.prices[s] = v; // symbols outside this run keep their last status
  console.log(`prices: ${list.length - fail} ok, ${fail} failed`);

  /* 2. weekly items, oldest first, inside a time budget; whatever is left is done in the next run */
  const t0 = Date.now(), todo = all.map((x) => ({ x, age: Math.min(ageDays(`data/fund/${safe(x.s)}.json`, +now), 9e3) })).filter((q) => force || q.age > REFRESH_DAYS).sort((a, b) => b.age - a.age);
  let done = 0, streak = 0;
  for (const { x } of todo) {
    if ((Date.now() - t0) / 6e4 > minutes) { S.notes.push(`time budget reached: ${todo.length - done} stocks left for the next run`); break; }
    if (streak >= 12) { S.notes.push("12 fundamentals requests failed in a row, probably a Yahoo rate limit: stopped early, will continue next run"); break; }
    const s = x.s, f = safe(s), stamp = now.toISOString(), err = [];
    const grab = async (fn) => { try { return await retry(fn, 2); } catch (e) { err.push(E(e)); return null; } finally { await sleep(pause); } };

    const q = await grab(() => yf.quoteSummary(s, { modules: ["price", "summaryDetail", "defaultKeyStatistics", "financialData", "majorHoldersBreakdown", "institutionOwnership", "netSharePurchaseActivity", "insiderTransactions", "calendarEvents"] }, OPT[1]));
    const since = addMonths(iso(now), -72);
    const ann = await grab(() => yf.fundamentalsTimeSeries(s, { period1: since, type: "annual", module: "all" }, OPT[1]));
    const qtr = await grab(() => yf.fundamentalsTimeSeries(s, { period1: since, type: "quarterly", module: "all" }, OPT[1]));
    const ttm = await grab(() => yf.fundamentalsTimeSeries(s, { period1: addMonths(iso(now), -18), type: "trailing", module: "all" }, OPT[1]));
    const mo = await grab(() => yf.chart(s, { period1: since, interval: "1mo" }, OPT[1]));

    if (mo?.quotes?.length) {
      const tz = mo.meta?.exchangeTimezoneName, cur = iso(now).slice(0, 7);
      const rows = mo.quotes.filter((r) => num(r.close) > 0).map((r) => [isoIn(r.date, tz).slice(0, 7), sig(r.close)]).filter((r) => r[0] < cur);
      const ev = (e) => (Array.isArray(e) ? e : Object.values(e || {}));
      writeJson(`data/mo/${f}.json`, { fetched_at: stamp, m: [...new Map(rows)], div: ev(mo.events?.dividends).map((d) => [isoIn(d.date, tz), sig(d.amount)]).sort(), spl: ev(mo.events?.splits).map((d) => [isoIn(d.date, tz), d.numerator / d.denominator]).filter((d) => d[1] > 0).sort() });
      S.monthly[s] = { rows: rows.length, last: rows.at(-1)?.[0] || null };
    }
    if (q || ann?.length) {
      const k = q?.defaultKeyStatistics || {}, p = q?.price || {}, fd = q?.financialData || {};
      const px = num(p.regularMarketPrice), mc = num(p.marketCap), minor = /^(GBp|GBX|ZAc|ILA)$/.test(p.currency || "") ? 100 : 1;
      const fund = { fetched_at: stamp, ccy: p.currency || S.prices[s]?.ccy || null, fc: fd.financialCurrency || null, name: p.longName || null,
        sh: num(k.impliedSharesOutstanding) || (px && mc ? (mc * minor) / px : null) || num(k.sharesOutstanding), a: canonAll(ann), q: canonAll(qtr), t: canonAll(ttm).at(-1) || null };
      const prev = readJson(`data/fund/${f}.json`);
      if (prev) for (const z of ["a", "q", "t", "sh", "fc", "ccy"]) if (!fund[z] || (Array.isArray(fund[z]) && !fund[z].length)) fund[z] = prev[z]; // never overwrite good data with a gap
      writeJson(`data/fund/${f}.json`, fund);
      S.fundamentals[s] = { annual: fund.a?.length || 0, quarterly: fund.q?.length || 0, last: fund.t?.d || fund.q?.at(-1)?.d || fund.a?.at(-1)?.d || null };
      if (q) {
        const N = q.netSharePurchaseActivity || {}, M = q.majorHoldersBreakdown || {}, I = q.institutionOwnership?.ownershipList || [], C = q.calendarEvents?.earnings || {};
        const cut = addMonths(iso(now), -6), sale = new Set(), buy = new Set();
        for (const t of q.insiderTransactions?.transactions || []) { const d = iso(t.startDate); if (!d || d < cut) continue; if (/^sale/i.test(t.transactionText || "")) sale.add(t.filerName); if (/^purchase/i.test(t.transactionText || "")) buy.add(t.filerName); }
        let a = 0, b = 0; for (const h of I) { const pos = num(h.position), c = num(h.pctChange); if (pos > 0 && c != null && c > -1) { a += pos; b += pos / (1 + c); } }
        const ned = (C.earningsDate || []).map(iso).filter(Boolean).sort();
        writeJson(`data/own/${f}.json`, { fetched_at: stamp, // dates and counts only: Yahoo's estimate fields in these modules are deliberately not kept
          si: num(k.shortPercentOfFloat) != null ? k.shortPercentOfFloat * 100 : null, dtc: num(k.shortRatio), sid: iso(k.dateShortInterest), ss: num(k.sharesShort), ssp: num(k.sharesShortPriorMonth),
          ibs: num(N.buyInfoShares), iss: num(N.sellInfoShares), ins: num(N.netInfoShares), ibn: num(N.buyInfoCount), isn: num(N.sellInfoCount), buyers: buy.size, sellers: sale.size,
          inst: num(M.institutionsPercentHeld) != null ? M.institutionsPercentHeld * 100 : null, instc: b > 0 && a / b < 2 ? (a / b - 1) * 100 : null, instd: iso(I[0]?.reportDate), ned: ned[0] || null, nede: C.isEarningsDateEstimate ?? null });
        S.ownership[s] = { ok: true };
      }
      streak = 0; done++;
    } else { streak++; S.fundamentals[s] = { error: err[0] || "nothing returned" }; console.log(`FAIL fundamentals ${s}: ${err[0]}`); }
  }
  for (const k of ["monthly", "fundamentals", "ownership"]) for (const [s, v] of Object.entries(old[k] || {})) if (!S[k][s] && known.has(s)) S[k][s] = v;
  S.totals = { symbols: list.length, price_failures: fail, fundamentals_due: todo.length, fundamentals_refreshed: done, minutes: +((Date.now() - +now) / 6e4).toFixed(1) };
  writeJson("data/_summary.json", S, true);
  console.log("summary", JSON.stringify(S.totals), S.notes.join(" | "));
  if (fail > list.length * 0.4) { console.error("More than 40% of price downloads failed. Yesterday's site is left in place."); process.exitCode = 1; }
  return S;
}
if (import.meta.url === pathToFileURL(process.argv[1] || "").href) await main();
