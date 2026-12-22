// Small shared helpers for the pipeline scripts.
import fs from "node:fs";

export const safe = (s) => s.replace(/[^A-Za-z0-9]/g, "_");
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const num = (x) => (typeof x === "number" && Number.isFinite(x) ? x : null);
export const sig = (x, n = 7) => (num(x) == null ? null : +x.toPrecision(n));
export const toDate = (x) => (x == null ? null : x instanceof Date ? x : typeof x === "number" ? new Date(x < 1e11 ? x * 1000 : x) : new Date(x));
export const iso = (x) => { const d = toDate(x); return d && !isNaN(d) ? d.toISOString().slice(0, 10) : null; };
const TZF = {}; // one formatter per time zone (building them is slow)
export const isoIn = (x, tz) => { const d = toDate(x); if (!d || isNaN(d)) return null; try { return (TZF[tz || "UTC"] ||= new Intl.DateTimeFormat("en-CA", { timeZone: tz || "UTC", year: "numeric", month: "2-digit", day: "2-digit" })).format(d); } catch { return iso(d); } };
export const addDays = (d, n) => new Date(Date.parse(d + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
export const daysBetween = (a, b) => (Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 864e5;
export const addMonths = (d, n) => { // clamps to month end: 31 Mar - 1 month = 28/29 Feb
  const [y, m, dd] = d.split("-").map(Number), t = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
  t.setUTCDate(Math.min(dd, last)); return t.toISOString().slice(0, 10);
};
export const readJson = (f, dflt = null) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return dflt; } };
export const writeJson = (f, o, pretty = false) => fs.writeFileSync(f, JSON.stringify(o, null, pretty ? 1 : 0) + "\n");
export const ageDays = (f, now = Date.now()) => { const t = Date.parse(readJson(f)?.fetched_at || ""); return isNaN(t) ? Infinity : (now - t) / 864e5; };

export function readPx(sym, dir = "data/px") { // column arrays, oldest first
  let t; try { t = fs.readFileSync(`${dir}/${safe(sym)}.csv`, "utf8"); } catch { return null; }
  const o = { d: [], o: [], h: [], l: [], c: [], a: [], v: [] };
  for (const ln of t.trim().split(/\r?\n/).slice(1)) {
    const p = ln.split(","), c = parseFloat(p[4]);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(p[0]) || !(c > 0)) continue;
    const f = (i, alt) => { const x = parseFloat(p[i]); return x > 0 ? x : alt; };
    if (o.d.length && o.d.at(-1) >= p[0]) continue;
    o.d.push(p[0]); o.o.push(f(1, c)); o.h.push(Math.max(f(2, c), c)); o.l.push(Math.min(f(3, c), c)); o.c.push(c); o.a.push(f(5, c)); o.v.push(parseFloat(p[6]) || 0);
  }
  return o.d.length ? o : null;
}
export async function retry(fn, tries = 3, base = 1500) {
  for (let i = 1; ; i++) {
    try { return await fn(); }
    catch (e) {
      const m = String(e?.message || e);
      if (i >= tries || /not found|delisted|No fundamentals|404/i.test(m)) throw e;
      await sleep(base * 2 ** (i - 1) * (/429|Too Many/i.test(m) ? 8 : 1));
    }
  }
}
