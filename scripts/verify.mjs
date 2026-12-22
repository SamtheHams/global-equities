// Compares headline Yahoo figures with a second, independent source on the SAME date.
//   US Treasury (official par yields) and ECB (official reference rates): no key needed
//   FRED (index closes) if the FRED_API_KEY secret exists; Alpha Vantage (key stock closes) if ALPHAVANTAGE_KEY exists
import fs from "node:fs";
import { pathToFileURL } from "node:url";
import { readPx, readJson, writeJson, sleep } from "./lib.mjs";
import { MAG7 } from "./universe.mjs";

export function parseTreasury(xml) {
  return xml.split(/<entry[\s>]/).slice(1).map((e) => { const g = (t) => e.match(new RegExp(`<d:${t}[^>]*>([^<]+)<`))?.[1]; return { d: g("NEW_DATE")?.slice(0, 10), y2: +g("BC_2YEAR"), y10: +g("BC_10YEAR") }; }).filter((x) => x.d && x.y2 > 0 && x.y10 > 0).sort((a, b) => (a.d < b.d ? -1 : 1));
}
export function parseEcb(xml) {
  const out = [];
  for (const b of xml.split(/<Cube\s+time=/).slice(1)) { const d = b.match(/^["'](\d{4}-\d\d-\d\d)/)?.[1], r = {}; for (const m of b.matchAll(/currency=["'](\w+)["']\s+rate=["']([\d.]+)/g)) r[m[1]] = +m[2]; if (d && r.USD) out.push({ d, ...r }); }
  return out.sort((a, b) => (a.d < b.d ? -1 : 1));
}
export function compare(item, sym, series, src, url, tol, unit = "%") { // latest date both sources have
  const p = readPx(sym); if (!p || !series?.length) return null;
  const m = new Map(series.map((x) => [x.d, x.v]));
  for (let i = p.d.length - 1; i >= Math.max(0, p.d.length - 10); i--) if (m.has(p.d[i])) {
    const o = m.get(p.d[i]), diff = unit === "pp" ? p.c[i] - o : (p.c[i] / o - 1) * 100;
    return { item, d: p.d[i], yahoo: p.c[i], other: o, src, url, diff: +diff.toFixed(3), unit, tol, agree: Math.abs(diff) <= tol };
  }
  return null;
}
async function text(u) { const r = await fetch(u, { headers: { "User-Agent": "Mozilla/5.0 (personal dashboard)" } }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.text(); }

async function main() {
  fs.mkdirSync("data", { recursive: true });
  const rows = [], notes = [], add = (x) => x && rows.push(x), tryIt = async (n, f) => { try { await f(); } catch (e) { notes.push(`${n}: ${String(e.message || e).slice(0, 120)}`); } };
  await tryIt("US Treasury", async () => {
    const y = new Date().getUTCFullYear(), base = "https://home.treasury.gov/resource-center/data-chart-center/interest-rates/pages/xml?data=daily_treasury_yield_curve&field_tdr_date_value=";
    let t = parseTreasury(await text(base + y)); t = [...parseTreasury(await text(base + (y - 1))), ...t];
    if (!t.length) throw new Error("no rows found");
    writeJson("data/treasury.json", { fetched_at: new Date().toISOString(), rows: t });
    add(compare("US 10Y yield", "^TNX", t.map((x) => ({ d: x.d, v: x.y10 })), "US Treasury", "https://home.treasury.gov/resource-center/data-chart-center/interest-rates/", 0.08, "pp"));
  });
  await tryIt("ECB", async () => {
    const t = parseEcb(await text("https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist-90d.xml")); if (!t.length) throw new Error("no rows found");
    writeJson("data/ecb.json", { fetched_at: new Date().toISOString(), rows: t });
    const u = "https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/";
    add(compare("EUR/USD", "EURUSD=X", t.map((x) => ({ d: x.d, v: x.USD })), "ECB reference rate", u, 1));
    add(compare("USD/JPY", "JPY=X", t.map((x) => ({ d: x.d, v: x.JPY / x.USD })), "ECB reference rate", u, 1));
  });
  const fk = process.env.FRED_API_KEY, ak = process.env.ALPHAVANTAGE_KEY;
  if (fk) for (const [n, s, id] of [["S&P 500", "^GSPC", "SP500"], ["Nasdaq Composite", "^IXIC", "NASDAQCOM"], ["Dow Jones", "^DJI", "DJIA"], ["VIX", "^VIX", "VIXCLS"]]) await tryIt(`FRED ${id}`, async () => {
    const j = JSON.parse(await text(`https://api.stlouisfed.org/fred/series/observations?series_id=${id}&api_key=${fk}&file_type=json&sort_order=desc&limit=10`));
    add(compare(n, s, j.observations.filter((o) => +o.value > 0).map((o) => ({ d: o.date, v: +o.value })), "FRED", `https://fred.stlouisfed.org/series/${id}`, 0.02)); await sleep(400);
  }); else notes.push("FRED index check not set up (optional FRED_API_KEY secret)");
  if (ak && process.env.RUN_SCOPE !== "europe") for (const s of ["SPY", ...MAG7]) await tryIt(`Alpha Vantage ${s}`, async () => {
    const q = JSON.parse(await text(`https://www.alphavantage.co/query?function=GLOBAL_QUOTE&symbol=${s}&apikey=${ak}`))["Global Quote"]; if (!q?.["05. price"]) throw new Error("no quote (daily limit?)");
    add(compare(`${s} close`, s, [{ d: q["07. latest trading day"], v: +q["05. price"] }], "Alpha Vantage", "https://www.alphavantage.co/", 0.05)); await sleep(1500);
  }); else if (!ak) notes.push("Alpha Vantage stock check not set up (optional ALPHAVANTAGE_KEY secret)");
  const prev = readJson("data/verify.json"); // on the European run keep the last US stock checks, with their dates
  for (const r of prev?.rows || []) if (!rows.some((x) => x.item === r.item)) rows.push(r);
  writeJson("data/verify.json", { fetched_at: new Date().toISOString(), rows, notes }, true);
  for (const r of rows) console.log(`${r.agree ? "agree " : "DIFFER"} ${r.item} ${r.d}: Yahoo ${r.yahoo} vs ${r.src} ${r.other} (${r.diff}${r.unit})`);
  if (notes.length) console.log(notes.join("\n"));
}
if (import.meta.url === pathToFileURL(process.argv[1] || "").href) await main();
