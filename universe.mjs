// Who is in the dashboard. S&P 500 members come from data/sp500.csv (refreshed weekly from the open
// "datasets/s-and-p-500-companies" list); everything else is listed here and can be edited by hand.
import fs from "node:fs";

export const INDICES = [
  // symbol, name, region, currency, Yahoo FX symbol, "quote is USD per 1 unit"?
  ["^GSPC", "S&P 500", "US", "USD", null, true],
  ["^IXIC", "Nasdaq Composite", "US", "USD", null, true],
  ["^DJI", "Dow Jones", "US", "USD", null, true],
  ["^RUT", "Russell 2000", "US", "USD", null, true],
  ["^VIX", "VIX", "US", "USD", null, true],
  ["^STOXX50E", "Euro Stoxx 50", "Europe", "EUR", "EURUSD=X", true],
  ["^FTSE", "FTSE 100", "Europe", "GBP", "GBPUSD=X", true],
  ["^GDAXI", "DAX", "Europe", "EUR", "EURUSD=X", true],
  ["^FCHI", "CAC 40", "Europe", "EUR", "EURUSD=X", true],
  ["^SSMI", "SMI", "Europe", "CHF", "CHF=X", false],
  ["^N225", "Nikkei 225", "Asia", "JPY", "JPY=X", false],
  ["^HSI", "Hang Seng", "Asia", "HKD", "HKD=X", false],
  ["^STI", "Straits Times", "Asia", "SGD", "SGD=X", false],
];
// Trade around the clock (or nearly): the last bar is "latest price", not an exchange close.
export const MACRO = [
  ["^TNX", "US 10Y yield", "%"], ["DX-Y.NYB", "US dollar index", ""], ["EURUSD=X", "EUR/USD", ""], ["JPY=X", "USD/JPY", ""],
  ["GC=F", "Gold", "US$/oz"], ["BZ=F", "Brent", "US$/bbl"], ["CL=F", "WTI", "US$/bbl"], ["BTC-USD", "Bitcoin", "US$"],
];
export const FX = ["GBPUSD=X", "CHF=X", "HKD=X", "SGD=X"];
export const ETFS = [
  ["XLK", "Information Technology"], ["XLF", "Financials"], ["XLV", "Health Care"], ["XLY", "Consumer Discretionary"], ["XLC", "Communication Services"],
  ["XLI", "Industrials"], ["XLP", "Consumer Staples"], ["XLE", "Energy"], ["XLU", "Utilities"], ["XLRE", "Real Estate"], ["XLB", "Materials"],
  ["SPY", "S&P 500 ETF"], ["QQQ", "Nasdaq-100 ETF"], ["IWM", "Russell 2000 ETF"],
];
export const SECTOR_ETF = Object.fromEntries(ETFS.slice(0, 11).map(([t, s]) => [s, t]));
export const MAG7 = ["AAPL", "MSFT", "NVDA", "GOOGL", "AMZN", "META", "TSLA"];

// Yahoo symbol | name | region | sector (GICS) | industry (GICS sub-industry style)
// EZ = Euro Stoxx 50 as from the 21 Sep 2026 review (Nokia and Engie in; Volkswagen and Wolters Kluwer out). UK / CH = largest names.
const EUROPE = `
ADS.DE|Adidas|EZ|Consumer Discretionary|Apparel, Accessories & Luxury Goods
ADYEN.AS|Adyen|EZ|Financials|Transaction & Payment Processing Services
AD.AS|Ahold Delhaize|EZ|Consumer Staples|Food Retail
AI.PA|Air Liquide|EZ|Materials|Industrial Gases
AIR.PA|Airbus|EZ|Industrials|Aerospace & Defense
ALV.DE|Allianz|EZ|Financials|Multi-line Insurance
ABI.BR|Anheuser-Busch InBev|EZ|Consumer Staples|Brewers
ARGX.BR|Argenx|EZ|Health Care|Biotechnology
ASML.AS|ASML|EZ|Information Technology|Semiconductor Materials & Equipment
CS.PA|AXA|EZ|Financials|Multi-line Insurance
BAS.DE|BASF|EZ|Materials|Diversified Chemicals
BAYN.DE|Bayer|EZ|Health Care|Pharmaceuticals
BBVA.MC|BBVA|EZ|Financials|Diversified Banks
SAN.MC|Banco Santander|EZ|Financials|Diversified Banks
BMW.DE|BMW|EZ|Consumer Discretionary|Automobile Manufacturers
BNP.PA|BNP Paribas|EZ|Financials|Diversified Banks
BN.PA|Danone|EZ|Consumer Staples|Packaged Foods & Meats
DBK.DE|Deutsche Bank|EZ|Financials|Diversified Banks
DB1.DE|Deutsche Boerse|EZ|Financials|Financial Exchanges & Data
DHL.DE|DHL Group|EZ|Industrials|Air Freight & Logistics
DTE.DE|Deutsche Telekom|EZ|Communication Services|Integrated Telecommunication Services
ENEL.MI|Enel|EZ|Utilities|Electric Utilities
ENGI.PA|Engie|EZ|Utilities|Multi-Utilities
ENI.MI|Eni|EZ|Energy|Integrated Oil & Gas
EL.PA|EssilorLuxottica|EZ|Health Care|Health Care Supplies
RACE.MI|Ferrari|EZ|Consumer Discretionary|Automobile Manufacturers
RMS.PA|Hermes|EZ|Consumer Discretionary|Apparel, Accessories & Luxury Goods
IBE.MC|Iberdrola|EZ|Utilities|Electric Utilities
ITX.MC|Inditex|EZ|Consumer Discretionary|Apparel Retail
IFX.DE|Infineon|EZ|Information Technology|Semiconductors
INGA.AS|ING Group|EZ|Financials|Diversified Banks
ISP.MI|Intesa Sanpaolo|EZ|Financials|Diversified Banks
OR.PA|L'Oreal|EZ|Consumer Staples|Personal Care Products
MC.PA|LVMH|EZ|Consumer Discretionary|Apparel, Accessories & Luxury Goods
MBG.DE|Mercedes-Benz|EZ|Consumer Discretionary|Automobile Manufacturers
MUV2.DE|Munich Re|EZ|Financials|Reinsurance
NOKIA.HE|Nokia|EZ|Information Technology|Communications Equipment
NDA-FI.HE|Nordea|EZ|Financials|Diversified Banks
PRX.AS|Prosus|EZ|Consumer Discretionary|Broadline Retail
RHM.DE|Rheinmetall|EZ|Industrials|Aerospace & Defense
SAF.PA|Safran|EZ|Industrials|Aerospace & Defense
SGO.PA|Saint-Gobain|EZ|Industrials|Building Products
SAN.PA|Sanofi|EZ|Health Care|Pharmaceuticals
SAP.DE|SAP|EZ|Information Technology|Application Software
SU.PA|Schneider Electric|EZ|Industrials|Electrical Components & Equipment
SIE.DE|Siemens|EZ|Industrials|Industrial Conglomerates
ENR.DE|Siemens Energy|EZ|Industrials|Heavy Electrical Equipment
TTE.PA|TotalEnergies|EZ|Energy|Integrated Oil & Gas
DG.PA|Vinci|EZ|Industrials|Construction & Engineering
UCG.MI|UniCredit|EZ|Financials|Diversified Banks
AZN.L|AstraZeneca|UK|Health Care|Pharmaceuticals
HSBA.L|HSBC|UK|Financials|Diversified Banks
SHEL.L|Shell|UK|Energy|Integrated Oil & Gas
ULVR.L|Unilever|UK|Consumer Staples|Personal Care Products
RR.L|Rolls-Royce|UK|Industrials|Aerospace & Defense
BATS.L|British American Tobacco|UK|Consumer Staples|Tobacco
GSK.L|GSK|UK|Health Care|Pharmaceuticals
BP.L|BP|UK|Energy|Integrated Oil & Gas
REL.L|RELX|UK|Industrials|Research & Consulting Services
RIO.L|Rio Tinto|UK|Materials|Diversified Metals & Mining
NG.L|National Grid|UK|Utilities|Multi-Utilities
LSEG.L|London Stock Exchange Group|UK|Financials|Financial Exchanges & Data
DGE.L|Diageo|UK|Consumer Staples|Distillers & Vintners
BARC.L|Barclays|UK|Financials|Diversified Banks
LLOY.L|Lloyds|UK|Financials|Diversified Banks
NWG.L|NatWest|UK|Financials|Diversified Banks
STAN.L|Standard Chartered|UK|Financials|Diversified Banks
CPG.L|Compass Group|UK|Consumer Discretionary|Restaurants
BA.L|BAE Systems|UK|Industrials|Aerospace & Defense
GLEN.L|Glencore|UK|Materials|Diversified Metals & Mining
AAL.L|Anglo American|UK|Materials|Diversified Metals & Mining
RKT.L|Reckitt|UK|Consumer Staples|Household Products
EXPN.L|Experian|UK|Industrials|Research & Consulting Services
HLN.L|Haleon|UK|Health Care|Pharmaceuticals
TSCO.L|Tesco|UK|Consumer Staples|Food Retail
PRU.L|Prudential plc|UK|Financials|Life & Health Insurance
NOVN.SW|Novartis|CH|Health Care|Pharmaceuticals
ROP.SW|Roche|CH|Health Care|Pharmaceuticals
NESN.SW|Nestle|CH|Consumer Staples|Packaged Foods & Meats
ABBN.SW|ABB|CH|Industrials|Electrical Components & Equipment
UBSG.SW|UBS|CH|Financials|Diversified Capital Markets
CFR.SW|Richemont|CH|Consumer Discretionary|Apparel, Accessories & Luxury Goods
ZURN.SW|Zurich Insurance|CH|Financials|Multi-line Insurance
HOLN.SW|Holcim|CH|Materials|Construction Materials
SREN.SW|Swiss Re|CH|Financials|Reinsurance
LONN.SW|Lonza|CH|Health Care|Life Sciences Tools & Services
SCMN.SW|Swisscom|CH|Communication Services|Integrated Telecommunication Services
GIVN.SW|Givaudan|CH|Materials|Specialty Chemicals
ALC.SW|Alcon|CH|Health Care|Health Care Supplies
SIKA.SW|Sika|CH|Materials|Specialty Chemicals`;

export const HOME_INDEX = { EZ: "^STOXX50E", UK: "^FTSE", CH: "^SSMI" };
// Balance-sheet businesses, for which EV, EBITDA, FCF, Altman Z and ROIC are not meaningful.
export const isFin = (sector, ind) => sector === "Financials" && /bank|insur|consumer finance|mortgage|asset management|brokerage|capital markets|multi-sector/i.test(ind) && !/insurance brokers/i.test(ind);

// Customer money, claims or fund assets run through the accounts, so neither free cash flow nor book value is a fair guide.
export const multiplesOnly = (ind) => /automobile manufacturers|managed health care|asset management/i.test(ind);

export function parseCsvLine(l) { // handles quoted fields
  const out = []; let cur = "", q = false;
  for (let i = 0; i < l.length; i++) {
    const c = l[i];
    if (q) { if (c === '"') { if (l[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true; else if (c === ",") { out.push(cur); cur = ""; } else cur += c;
  }
  out.push(cur); return out;
}
export function readSp500(file = "data/sp500.csv") {
  const [h, ...ls] = fs.readFileSync(file, "utf8").trim().split(/\r?\n/);
  const H = parseCsvLine(h), ix = (n) => H.indexOf(n);
  return ls.map(parseCsvLine).map((r) => { const sector = r[ix("GICS Sector")], ind = r[ix("GICS Sub-Industry")];
    return { s: r[ix("Symbol")].replace(/\./g, "-"), n: r[ix("Security")], reg: "US", sec: sector, ind, cik: r[ix("CIK")] || null, fin: isFin(sector, ind) }; });
}
export function stocks() {
  const eu = EUROPE.trim().split("\n").map((l) => { const [s, n, reg, sec, ind] = l.split("|"); return { s, n, reg, sec, ind, cik: null, fin: isFin(sec, ind) }; });
  return [...readSp500(), ...eu];
}
