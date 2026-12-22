// Longer reported history for US names from the SEC's own XBRL service (official, free, automated access allowed
// at up to 10 requests a second when a contact address is declared). Yahoo gives about 4-5 annual reports; the
// 5-year growth rates and 5-year valuation bands need more. Skipped cleanly if SEC_CONTACT_EMAIL is not set.
import fs from "node:fs";
import { pathToFileURL } from "node:url";
import { stocks } from "./universe.mjs";
import { safe, sleep, readJson, writeJson, ageDays, daysBetween, retry } from "./lib.mjs";

const T = {
  gp: ["GrossProfit"], ebit: ["OperatingIncomeLoss"], da: ["DepreciationDepletionAndAmortization", "DepreciationAmortizationAndAccretionNet", "DepreciationAndAmortization", "DepreciationAmortizationAndOther"],
  ni: ["NetIncomeLossAvailableToCommonStockholdersBasic", "NetIncomeLoss"], eps: ["EarningsPerShareDiluted", "EarningsPerShareBasicAndDiluted"], sh: ["WeightedAverageNumberOfDilutedSharesOutstanding", "WeightedAverageNumberOfShareOutstandingBasicAndDiluted"],
  cfo: ["NetCashProvidedByUsedInOperatingActivities", "NetCashProvidedByUsedInOperatingActivitiesContinuingOperations"], capex: ["PaymentsToAcquirePropertyPlantAndEquipment", "PaymentsToAcquireProductiveAssets"],
  int: ["InterestExpense", "InterestExpenseNonoperating"], tax: ["IncomeTaxExpenseBenefit"], pti: ["IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest", "IncomeLossFromContinuingOperationsBeforeIncomeTaxesMinorityInterestAndIncomeLossFromEquityMethodInvestments"],
  divp: ["PaymentsOfDividendsCommonStock", "PaymentsOfDividends"], buyb: ["PaymentsForRepurchaseOfCommonStock"], iss: ["ProceedsFromIssuanceOfCommonStock"],
  cogs: ["CostOfRevenue", "CostOfGoodsAndServicesSold"],
};
const VER = 2; // raise this to make every stored SEC file refresh on the next run
const REV = ["Revenues", "RevenueFromContractWithCustomerExcludingAssessedTax", "SalesRevenueNet"], REVBANK = ["RevenuesNetOfInterestExpense"], REVALT = ["RevenueFromContractWithCustomerIncludingAssessedTax"];
const I = { ta: ["Assets"], ca: ["AssetsCurrent"], cl: ["LiabilitiesCurrent"], tl: ["Liabilities"], re: ["RetainedEarningsAccumulatedDeficit"], eq: ["StockholdersEquity"], mi: ["MinorityInterest"], cash0: ["CashAndCashEquivalentsAtCarryingValue"],
  sti: ["ShortTermInvestments", "MarketableSecuritiesCurrent", "AvailableForSaleSecuritiesDebtSecuritiesCurrent"], ltd: ["LongTermDebtNoncurrent"], cpd: ["LongTermDebtCurrent", "DebtCurrent"], ltd2: ["LongTermDebt"], stb: ["CommercialPaper", "ShortTermBorrowings"] };

export function parseFacts(j, splits = []) {
  const G = j?.facts?.["us-gaap"]; if (!G) return null;
  const adj = (k, v, filed) => { if (k !== "eps" && k !== "sh") return v; for (const [d, r] of splits) if (filed < d) v = k === "eps" ? v / r : v * r; return v; };
  const facts = (tag, k) => { // latest-filed value, first filing date
    const u = G[tag]?.units; if (!u) return new Map();
    const arr = u[k === "eps" ? "USD/shares" : k === "sh" ? "shares" : "USD"] || [], m = new Map();
    for (const f of arr) {
      if (!/^(10-K|10-Q|20-F|40-F)/.test(f.form || "") || !Number.isFinite(f.val)) continue;
      const key = (f.start || "") + "|" + f.end, o = m.get(key);
      if (!o) m.set(key, { s: f.start, e: f.end, v: adj(k, f.val, f.filed), first: f.filed, filed: f.filed, yr: !/^10-Q/.test(f.form) });
      else { if (f.filed >= o.filed) { o.v = adj(k, f.val, f.filed); o.filed = f.filed; } if (f.filed < o.first) o.first = f.filed; if (!/^10-Q/.test(f.form)) o.yr = true; }
    }
    return m;
  };
  const merge = (tags, k, pick) => { const out = new Map(); for (const t of tags) for (const [key, f] of facts(t, k)) { const o = out.get(key); if (!o) out.set(key, f); else if (pick === "max" && f.v > o.v) out.set(key, { ...f, first: f.first < o.first ? f.first : o.first }); } return out; };

  const A = new Map(), Q = new Map();
  const put = (M, k, e, v, first) => { const o = M.get(e) || { d: e, f: first }; if (o[k] == null) o[k] = v; if (first < o.f) o.f = first; M.set(e, o); };
  const flows = (k, m) => {
    const list = [...m.values()].filter((f) => f.s).map((f) => ({ ...f, n: daysBetween(f.s, f.e) })), byEnd = new Map();
    for (const f of list) if (f.n >= 75 && f.n <= 105) { put(Q, k, f.e, f.v, f.first); byEnd.set(f.e, f.v); }
    for (const f of list) if (f.n >= 340 && f.n <= 385 && f.yr) put(A, k, f.e, f.v, f.first);
    for (const f of list) if (f.n >= 150 && f.n <= 385 && !byEnd.has(f.e)) { // quarter = year-to-date now minus year-to-date one quarter earlier
      if (k === "sh") { if (f.n >= 340) put(Q, k, f.e, f.v, f.first); continue; }
      const p = list.find((g) => Math.abs(daysBetween(g.s, f.s)) <= 3 && daysBetween(g.e, f.e) >= 75 && daysBetween(g.e, f.e) <= 105);
      if (p) { put(Q, k, f.e, f.v - p.v, f.first); byEnd.set(f.e, f.v - p.v); }
      else if (f.n >= 340) { const q3 = list.filter((g) => g.n <= 105 && g.n >= 75 && g.s >= f.s.slice(0, 10) && g.e < f.e); if (q3.length === 3) put(Q, k, f.e, f.v - q3.reduce((s, g) => s + g.v, 0), f.first); }
    }
  };
  const bank = merge(REVBANK, "rev");
  let rev = bank.size ? bank : merge(REV, "rev", "max"); if (!rev.size) rev = merge(REVALT, "rev");
  flows("rev", rev);
  for (const [k, tags] of Object.entries(T)) flows(k, merge(tags, k));
  const inst = {};
  for (const [k, tags] of Object.entries(I)) { inst[k] = new Map(); for (const f of merge(tags, k).values()) if (!f.s) inst[k].set(f.e, f.v); }
  const finish = (o) => {
    const g = (k) => inst[k].get(o.d) ?? null, set = (k, v) => { if (v != null) o[k] = v; };
    for (const k of ["ta", "ca", "cl", "re", "eq", "mi"]) set(k, g(k));
    set("tl", g("tl") ?? (g("ta") != null && g("eq") != null ? g("ta") - g("eq") - (g("mi") || 0) : null));
    if (g("cash0") != null) o.cash = g("cash0") + (g("sti") || 0);
    if (g("ltd") != null) o.debt = g("ltd") + (g("cpd") || 0) + (g("stb") || 0); else if (g("ltd2") != null) o.debt = g("ltd2") + (g("stb") || 0);
    if (o.gp == null && o.rev != null && o.cogs != null) o.gp = o.rev - o.cogs;
    if (o.ebit != null && o.da != null) o.ebitda = o.ebit + o.da;
    if (o.cfo != null && o.capex != null) o.fcf = o.cfo - o.capex;
    delete o.cogs; return o;
  };
  const srt = (M, n) => [...M.values()].filter((o) => o.rev != null || o.ni != null).sort((a, b) => (a.d < b.d ? -1 : 1)).slice(-n).map(finish);
  return { q: srt(Q, 26), a: srt(A, 9) };
}

async function main() {
  const mail = process.env.SEC_CONTACT_EMAIL;
  fs.mkdirSync("data/sec", { recursive: true });
  if (!mail) { console.log("SEC step skipped: the SEC_CONTACT_EMAIL secret is not set."); writeJson("data/sec/_status.json", { fetched_at: null, note: "Not set up: add the SEC_CONTACT_EMAIL secret to get 5-year history" }); return; }
  const t0 = Date.now(), log = { fetched_at: new Date().toISOString(), ok: 0, errors: {} };
  let streak = 0;
  for (const x of stocks().filter((s) => s.cik)) {
    const f = `data/sec/${safe(x.s)}.json`;
    if ((ageDays(f) <= 6 && readJson(f)?.v === VER) || (Date.now() - t0) / 6e4 > 60 || streak >= 10) continue;
    try {
      const j = await retry(async () => { const r = await fetch(`https://data.sec.gov/api/xbrl/companyfacts/CIK${x.cik.padStart(10, "0")}.json`, { headers: { "User-Agent": `Personal equities dashboard ${mail}`, "Accept-Encoding": "gzip, deflate" } }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); }, 2);
      const p = parseFacts(j, readJson(`data/mo/${safe(x.s)}.json`)?.spl || []);
      if (!p?.a.length) throw new Error("no usable US-GAAP facts");
      writeJson(f, { v: VER, fetched_at: new Date().toISOString(), cik: x.cik, ...p }); log.ok++; streak = 0;
    } catch (e) { streak++; log.errors[x.s] = String(e.message || e).slice(0, 120); }
    await sleep(200); // about 3-4 requests a second at most
  }
  writeJson("data/sec/_status.json", log, true);
  console.log(`SEC: ${log.ok} refreshed, ${Object.keys(log.errors).length} errors`);
}
if (import.meta.url === pathToFileURL(process.argv[1] || "").href) await main();
