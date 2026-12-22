// Last gate before publishing. Stops the job if the page would be broken, stale-dated or contain analyst data.
import fs from "node:fs";
import { readJson, daysBetween } from "./lib.mjs";
const bad = [], warn = [], core = readJson("site/data/core.json"), u = readJson("site/data/u.json");
for (const f of ["index.html", "app.js", "engine.js", "style.css"]) if (!fs.existsSync(`site/${f}`)) bad.push(`site/${f} is missing`);
if (!core || !u) bad.push("core.json or u.json is missing or unreadable");
else {
  const sp = core.indices.find((x) => x.s === "^GSPC"); if (!(sp?.p > 0) || !sp.pd) bad.push("no S&P 500 close");
  const today = new Date().toISOString().slice(0, 10);
  for (const r of u) { if (!r.pd) bad.push(`${r.s}: price without a date`); if (r.pd > today) bad.push(`${r.s}: price dated in the future (${r.pd})`); if (r.pe != null && !r.fd) bad.push(`${r.s}: valuation without a statement date`); }
  if (daysBetween(core.us, today) > 5) warn.push(`latest US close is ${core.us}`);
  if (u.length < 500) warn.push(`only ${u.length} stocks have prices`);
  for (const v of core.verify?.rows || []) if (!v.agree) warn.push(`second source differs on ${v.item} (${v.d}): ${v.yahoo} vs ${v.other}`);
}
const banned = /target(Mean|High|Low|Median)Price|recommendation(Mean|Key|Trend)|numberOfAnalyst|forwardP|forwardEps|pegRatio|earningsAverage|revenueAverage|surprise|upgradeDowngrade|earningsTrend/i;
const walk = (d) => fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${d}/${e.name}`) : [`${d}/${e.name}`])) : [];
for (const f of [...walk("site/data"), ...walk("data")]) if (banned.test(fs.readFileSync(f, "utf8"))) bad.push(`analyst field found in ${f}`);
for (const w of warn) console.log(`WARNING ${w}`);
if (bad.length) { console.error("CHECK FAILED\n" + bad.slice(0, 30).join("\n")); process.exit(1); }
console.log(`check passed: ${u.length} stocks, US close ${core.us}, no analyst fields found`);
