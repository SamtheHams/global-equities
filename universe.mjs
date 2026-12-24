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
  // the ones below appear on the Europe and global page, not on the Command centre
  ["^STOXX", "STOXX Europe 600", "Europe", "EUR", "EURUSD=X", true, 1],
  ["000001.SS", "Shanghai Composite", "Asia", "CNY", "CNY=X", false, 1],
  ["^TWII", "TAIEX (Taiwan)", "Asia", "TWD", "TWD=X", false, 1],
  ["^KS11", "KOSPI (Korea)", "Asia", "KRW", "KRW=X", false, 1],
  ["^NSEI", "Nifty 50 (India)", "Asia", "INR", "INR=X", false, 1],
  ["^AXJO", "ASX 200 (Australia)", "Asia", "AUD", "AUDUSD=X", true, 1],
  ["^GSPTSE", "S&P/TSX (Canada)", "Other", "CAD", "CAD=X", false, 1],
  ["^BVSP", "Bovespa (Brazil)", "Other", "BRL", "BRL=X", false, 1],
];
// Trade around the clock (or nearly): the last bar is "latest price", not an exchange close.
export const MACRO = [
  ["^TNX", "US 10Y yield", "%"], ["DX-Y.NYB", "US dollar index", ""], ["EURUSD=X", "EUR/USD", ""], ["JPY=X", "USD/JPY", ""],
  ["GC=F", "Gold", "US$/oz"], ["BZ=F", "Brent", "US$/bbl"], ["CL=F", "WTI", "US$/bbl"], ["BTC-USD", "Bitcoin", "US$"],
];
export const FX = ["GBPUSD=X", "CHF=X", "HKD=X", "SGD=X", "CNY=X", "TWD=X", "KRW=X", "INR=X", "AUDUSD=X", "CAD=X", "BRL=X", "SAR=X", "DKK=X", "SEK=X", "NOK=X"];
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

// HK = all 95 Hang Seng Index members (official list in the 20 Nov 2026 review announcement). 
// To add a stock, copy a line and change it: Yahoo symbol|name|region|sector|industry
const ASIA = `
0005.HK|HSBC (Hong Kong line)|HK|Financials|Diversified Banks
0939.HK|China Construction Bank|HK|Financials|Diversified Banks
1299.HK|AIA Group|HK|Financials|Life & Health Insurance
1398.HK|ICBC|HK|Financials|Diversified Banks
0388.HK|Hong Kong Exchanges|HK|Financials|Financial Exchanges & Data
3988.HK|Bank of China|HK|Financials|Diversified Banks
2318.HK|Ping An Insurance|HK|Financials|Multi-line Insurance
3968.HK|China Merchants Bank|HK|Financials|Diversified Banks
2388.HK|BOC Hong Kong|HK|Financials|Diversified Banks
2628.HK|China Life|HK|Financials|Life & Health Insurance
9988.HK|Alibaba|HK|Consumer Discretionary|Broadline Retail
3690.HK|Meituan|HK|Consumer Discretionary|Hotels, Resorts & Cruise Lines
1211.HK|BYD|HK|Consumer Discretionary|Automobile Manufacturers
0669.HK|Techtronic Industries|HK|Industrials|Industrial Machinery & Supplies & Components
9888.HK|Baidu|HK|Communication Services|Interactive Media & Services
9618.HK|JD.com|HK|Consumer Discretionary|Broadline Retail
9961.HK|Trip.com|HK|Consumer Discretionary|Hotels, Resorts & Cruise Lines
2020.HK|Anta Sports|HK|Consumer Discretionary|Apparel, Accessories & Luxury Goods
9992.HK|Pop Mart|HK|Consumer Discretionary|Leisure Products
9633.HK|Nongfu Spring|HK|Consumer Staples|Soft Drinks & Non-alcoholic Beverages
0175.HK|Geely Auto|HK|Consumer Discretionary|Automobile Manufacturers
1024.HK|Kuaishou|HK|Communication Services|Interactive Media & Services
0027.HK|Galaxy Entertainment|HK|Consumer Discretionary|Casinos & Gaming
2319.HK|Mengniu Dairy|HK|Consumer Staples|Packaged Foods & Meats
0300.HK|Midea Group|HK|Consumer Discretionary|Household Appliances
0066.HK|MTR Corporation|HK|Industrials|Passenger Ground Transportation
0288.HK|WH Group|HK|Consumer Staples|Packaged Foods & Meats
2015.HK|Li Auto|HK|Consumer Discretionary|Automobile Manufacturers
6690.HK|Haier Smart Home|HK|Consumer Discretionary|Household Appliances
9901.HK|New Oriental|HK|Consumer Discretionary|Education Services
2313.HK|Shenzhou International|HK|Consumer Discretionary|Apparel, Accessories & Luxury Goods
0291.HK|China Resources Beer|HK|Consumer Staples|Brewers
0322.HK|Tingyi|HK|Consumer Staples|Packaged Foods & Meats
2331.HK|Li Ning|HK|Consumer Discretionary|Apparel, Accessories & Luxury Goods
6862.HK|Haidilao|HK|Consumer Discretionary|Restaurants
1929.HK|Chow Tai Fook|HK|Consumer Discretionary|Apparel, Accessories & Luxury Goods
1928.HK|Sands China|HK|Consumer Discretionary|Casinos & Gaming
6181.HK|Laopu Gold|HK|Consumer Discretionary|Apparel, Accessories & Luxury Goods
1044.HK|Hengan International|HK|Consumer Staples|Personal Care Products
1876.HK|Budweiser APAC|HK|Consumer Staples|Brewers
0700.HK|Tencent|HK|Communication Services|Interactive Media & Services
1810.HK|Xiaomi|HK|Information Technology|Technology Hardware, Storage & Peripherals
9999.HK|NetEase|HK|Communication Services|Interactive Home Entertainment
0981.HK|SMIC|HK|Information Technology|Semiconductors
0992.HK|Lenovo|HK|Information Technology|Technology Hardware, Storage & Peripherals
1347.HK|Hua Hong Semiconductor|HK|Information Technology|Semiconductors
2382.HK|Sunny Optical|HK|Information Technology|Electronic Components
0285.HK|BYD Electronic|HK|Information Technology|Electronic Manufacturing Services
0883.HK|CNOOC|HK|Energy|Oil & Gas Exploration & Production
0857.HK|PetroChina|HK|Energy|Integrated Oil & Gas
0001.HK|CK Hutchison|HK|Industrials|Industrial Conglomerates
2899.HK|Zijin Mining|HK|Materials|Gold
1088.HK|China Shenhua|HK|Energy|Coal & Consumable Fuels
0386.HK|Sinopec|HK|Energy|Integrated Oil & Gas
3750.HK|CATL|HK|Industrials|Electrical Components & Equipment
0267.HK|CITIC|HK|Industrials|Industrial Conglomerates
2057.HK|ZTO Express|HK|Industrials|Air Freight & Logistics
1378.HK|China Hongqiao|HK|Materials|Aluminum
1519.HK|J&T Express|HK|Industrials|Air Freight & Logistics
2338.HK|Weichai Power|HK|Industrials|Construction Machinery & Heavy Transportation Equipment
3993.HK|CMOC|HK|Materials|Diversified Metals & Mining
2618.HK|JD Logistics|HK|Industrials|Air Freight & Logistics
2600.HK|Chalco|HK|Materials|Aluminum
0316.HK|Orient Overseas (OOIL)|HK|Industrials|Marine Transportation
0868.HK|Xinyi Glass|HK|Consumer Discretionary|Automotive Parts & Equipment
0968.HK|Xinyi Solar|HK|Information Technology|Semiconductor Materials & Equipment
0941.HK|China Mobile|HK|Communication Services|Wireless Telecommunication Services
0002.HK|CLP Holdings|HK|Utilities|Electric Utilities
0006.HK|Power Assets|HK|Utilities|Electric Utilities
0003.HK|HK & China Gas|HK|Utilities|Gas Utilities
0728.HK|China Telecom|HK|Communication Services|Integrated Telecommunication Services
1038.HK|CK Infrastructure|HK|Utilities|Electric Utilities
0836.HK|China Resources Power|HK|Utilities|Independent Power Producers & Energy Traders
0762.HK|China Unicom|HK|Communication Services|Integrated Telecommunication Services
2688.HK|ENN Energy|HK|Utilities|Gas Utilities
6160.HK|BeOne Medicines|HK|Health Care|Biotechnology
2269.HK|WuXi Biologics|HK|Health Care|Life Sciences Tools & Services
1801.HK|Innovent Biologics|HK|Health Care|Biotechnology
2359.HK|WuXi AppTec|HK|Health Care|Life Sciences Tools & Services
1093.HK|CSPC Pharmaceutical|HK|Health Care|Pharmaceuticals
1177.HK|Sino Biopharmaceutical|HK|Health Care|Pharmaceuticals
3692.HK|Hansoh Pharmaceutical|HK|Health Care|Pharmaceuticals
6618.HK|JD Health|HK|Consumer Staples|Drug Retail
1099.HK|Sinopharm|HK|Health Care|Health Care Distributors
0241.HK|Alibaba Health|HK|Consumer Staples|Drug Retail
0016.HK|Sun Hung Kai Properties|HK|Real Estate|Diversified Real Estate Activities
0823.HK|Link REIT|HK|Real Estate|Retail REITs
1113.HK|CK Asset|HK|Real Estate|Diversified Real Estate Activities
1109.HK|China Resources Land|HK|Real Estate|Real Estate Development
1997.HK|Wharf REIC|HK|Real Estate|Real Estate Operating Companies
0688.HK|China Overseas Land|HK|Real Estate|Real Estate Development
0012.HK|Henderson Land|HK|Real Estate|Diversified Real Estate Activities
1209.HK|China Resources Mixc|HK|Real Estate|Real Estate Services
0101.HK|Hang Lung Properties|HK|Real Estate|Real Estate Operating Companies
0960.HK|Longfor Group|HK|Real Estate|Real Estate Development`;

// Largest and best-known companies in other markets, chosen by hand. US-listed names have no suffix.
const WORLD = `
7203.T|Toyota|JP|Consumer Discretionary|Automobile Manufacturers
8306.T|Mitsubishi UFJ|JP|Financials|Diversified Banks
6758.T|Sony Group|JP|Consumer Discretionary|Consumer Electronics
6501.T|Hitachi|JP|Industrials|Industrial Conglomerates
9984.T|SoftBank Group|JP|Communication Services|Wireless Telecommunication Services
8316.T|Sumitomo Mitsui Financial|JP|Financials|Diversified Banks
9983.T|Fast Retailing|JP|Consumer Discretionary|Apparel Retail
7974.T|Nintendo|JP|Communication Services|Interactive Home Entertainment
8035.T|Tokyo Electron|JP|Information Technology|Semiconductor Materials & Equipment
6857.T|Advantest|JP|Information Technology|Semiconductor Materials & Equipment
6861.T|Keyence|JP|Information Technology|Electronic Equipment & Instruments
8058.T|Mitsubishi Corp|JP|Industrials|Trading Companies & Distributors
8031.T|Mitsui & Co|JP|Industrials|Trading Companies & Distributors
8001.T|Itochu|JP|Industrials|Trading Companies & Distributors
8002.T|Marubeni|JP|Industrials|Trading Companies & Distributors
8053.T|Sumitomo Corp|JP|Industrials|Trading Companies & Distributors
8411.T|Mizuho Financial|JP|Financials|Diversified Banks
4063.T|Shin-Etsu Chemical|JP|Materials|Specialty Chemicals
9432.T|NTT|JP|Communication Services|Integrated Telecommunication Services
9433.T|KDDI|JP|Communication Services|Wireless Telecommunication Services
9434.T|SoftBank Corp|JP|Communication Services|Wireless Telecommunication Services
6098.T|Recruit|JP|Industrials|Human Resource & Employment Services
7011.T|Mitsubishi Heavy|JP|Industrials|Aerospace & Defense
8766.T|Tokio Marine|JP|Financials|Property & Casualty Insurance
4519.T|Chugai Pharmaceutical|JP|Health Care|Pharmaceuticals
4568.T|Daiichi Sankyo|JP|Health Care|Pharmaceuticals
4502.T|Takeda|JP|Health Care|Pharmaceuticals
7267.T|Honda|JP|Consumer Discretionary|Automobile Manufacturers
6902.T|Denso|JP|Consumer Discretionary|Automotive Parts & Equipment
6503.T|Mitsubishi Electric|JP|Industrials|Electrical Components & Equipment
6702.T|Fujitsu|JP|Information Technology|IT Consulting & Other Services
6701.T|NEC|JP|Information Technology|IT Consulting & Other Services
7741.T|Hoya|JP|Health Care|Health Care Supplies
6367.T|Daikin|JP|Industrials|Building Products
6981.T|Murata Manufacturing|JP|Information Technology|Electronic Components
6146.T|Disco|JP|Information Technology|Semiconductor Materials & Equipment
6920.T|Lasertec|JP|Information Technology|Semiconductor Materials & Equipment
6723.T|Renesas|JP|Information Technology|Semiconductors
285A.T|Kioxia|JP|Information Technology|Semiconductors
5803.T|Fujikura|JP|Industrials|Electrical Components & Equipment
2914.T|Japan Tobacco|JP|Consumer Staples|Tobacco
6954.T|Fanuc|JP|Industrials|Industrial Machinery & Supplies & Components
3382.T|Seven & i|JP|Consumer Staples|Food Retail
9022.T|Central Japan Railway|JP|Industrials|Passenger Ground Transportation
7751.T|Canon|JP|Information Technology|Technology Hardware, Storage & Peripherals
005930.KS|Samsung Electronics|KR|Information Technology|Technology Hardware, Storage & Peripherals
000660.KS|SK Hynix|KR|Information Technology|Semiconductors
005380.KS|Hyundai Motor|KR|Consumer Discretionary|Automobile Manufacturers
000270.KS|Kia|KR|Consumer Discretionary|Automobile Manufacturers
373220.KS|LG Energy Solution|KR|Industrials|Electrical Components & Equipment
207940.KS|Samsung Biologics|KR|Health Care|Life Sciences Tools & Services
012450.KS|Hanwha Aerospace|KR|Industrials|Aerospace & Defense
329180.KS|HD Hyundai Heavy|KR|Industrials|Construction Machinery & Heavy Transportation Equipment
034020.KS|Doosan Enerbility|KR|Industrials|Heavy Electrical Equipment
105560.KS|KB Financial|KR|Financials|Diversified Banks
055550.KS|Shinhan Financial|KR|Financials|Diversified Banks
035420.KS|Naver|KR|Communication Services|Interactive Media & Services
068270.KS|Celltrion|KR|Health Care|Biotechnology
2330.TW|TSMC|TW|Information Technology|Semiconductors
2317.TW|Hon Hai (Foxconn)|TW|Information Technology|Electronic Manufacturing Services
2454.TW|MediaTek|TW|Information Technology|Semiconductors
2308.TW|Delta Electronics|TW|Information Technology|Electronic Components
2382.TW|Quanta Computer|TW|Information Technology|Technology Hardware, Storage & Peripherals
3711.TW|ASE Technology|TW|Information Technology|Semiconductors
2303.TW|UMC|TW|Information Technology|Semiconductors
2412.TW|Chunghwa Telecom|TW|Communication Services|Integrated Telecommunication Services
2881.TW|Fubon Financial|TW|Financials|Life & Health Insurance
2882.TW|Cathay Financial|TW|Financials|Life & Health Insurance
600519.SS|Kweichow Moutai|CN|Consumer Staples|Distillers & Vintners
000858.SZ|Wuliangye|CN|Consumer Staples|Distillers & Vintners
601288.SS|Agricultural Bank of China|CN|Financials|Diversified Banks
600900.SS|China Yangtze Power|CN|Utilities|Renewable Electricity
601138.SS|Foxconn Industrial Internet|CN|Information Technology|Electronic Manufacturing Services
688256.SS|Cambricon|CN|Information Technology|Semiconductors
688041.SS|Hygon|CN|Information Technology|Semiconductors
300308.SZ|Zhongji Innolight|CN|Information Technology|Communications Equipment
002475.SZ|Luxshare|CN|Information Technology|Electronic Components
300760.SZ|Mindray|CN|Health Care|Health Care Equipment
PDD|PDD Holdings (US-listed)|CN|Consumer Discretionary|Broadline Retail
RELIANCE.NS|Reliance Industries|IN|Energy|Oil & Gas Refining & Marketing
HDFCBANK.NS|HDFC Bank|IN|Financials|Diversified Banks
ICICIBANK.NS|ICICI Bank|IN|Financials|Diversified Banks
SBIN.NS|State Bank of India|IN|Financials|Diversified Banks
AXISBANK.NS|Axis Bank|IN|Financials|Diversified Banks
KOTAKBANK.NS|Kotak Mahindra Bank|IN|Financials|Diversified Banks
BAJFINANCE.NS|Bajaj Finance|IN|Financials|Consumer Finance
BHARTIARTL.NS|Bharti Airtel|IN|Communication Services|Wireless Telecommunication Services
TCS.NS|Tata Consultancy Services|IN|Information Technology|IT Consulting & Other Services
INFY.NS|Infosys|IN|Information Technology|IT Consulting & Other Services
HCLTECH.NS|HCL Technologies|IN|Information Technology|IT Consulting & Other Services
HINDUNILVR.NS|Hindustan Unilever|IN|Consumer Staples|Household Products
ITC.NS|ITC Ltd|IN|Consumer Staples|Tobacco
LT.NS|Larsen & Toubro|IN|Industrials|Construction & Engineering
SUNPHARMA.NS|Sun Pharmaceutical|IN|Health Care|Pharmaceuticals
MARUTI.NS|Maruti Suzuki|IN|Consumer Discretionary|Automobile Manufacturers
TITAN.NS|Titan Company|IN|Consumer Discretionary|Apparel, Accessories & Luxury Goods
NTPC.NS|NTPC|IN|Utilities|Independent Power Producers & Energy Traders
ADANIPORTS.NS|Adani Ports|IN|Industrials|Marine Ports & Services
ETERNAL.NS|Eternal (Zomato)|IN|Consumer Discretionary|Broadline Retail
D05.SI|DBS|SG|Financials|Diversified Banks
O39.SI|OCBC|SG|Financials|Diversified Banks
U11.SI|UOB|SG|Financials|Diversified Banks
Z74.SI|Singtel|SG|Communication Services|Integrated Telecommunication Services
S63.SI|ST Engineering|SG|Industrials|Aerospace & Defense
C6L.SI|Singapore Airlines|SG|Industrials|Passenger Airlines
BN4.SI|Keppel|SG|Industrials|Industrial Conglomerates
S68.SI|Singapore Exchange|SG|Financials|Financial Exchanges & Data
C38U.SI|CapitaLand Integrated Commercial Trust|SG|Real Estate|Retail REITs
SE|Sea Ltd (US-listed)|SG|Consumer Discretionary|Broadline Retail
GRAB|Grab (US-listed)|SG|Industrials|Passenger Ground Transportation
CBA.AX|Commonwealth Bank|AU|Financials|Diversified Banks
BHP.AX|BHP|AU|Materials|Diversified Metals & Mining
NAB.AX|National Australia Bank|AU|Financials|Diversified Banks
WBC.AX|Westpac|AU|Financials|Diversified Banks
ANZ.AX|ANZ|AU|Financials|Diversified Banks
CSL.AX|CSL|AU|Health Care|Biotechnology
MQG.AX|Macquarie|AU|Financials|Diversified Capital Markets
WES.AX|Wesfarmers|AU|Consumer Discretionary|Broadline Retail
GMG.AX|Goodman Group|AU|Real Estate|Industrial REITs
FMG.AX|Fortescue|AU|Materials|Steel
TLS.AX|Telstra|AU|Communication Services|Integrated Telecommunication Services
WOW.AX|Woolworths Group|AU|Consumer Staples|Food Retail
WDS.AX|Woodside Energy|AU|Energy|Oil & Gas Exploration & Production
TCL.AX|Transurban|AU|Industrials|Highways & Railtracks
RY.TO|Royal Bank of Canada|CA|Financials|Diversified Banks
TD.TO|Toronto-Dominion Bank|CA|Financials|Diversified Banks
BMO.TO|Bank of Montreal|CA|Financials|Diversified Banks
BNS.TO|Scotiabank|CA|Financials|Diversified Banks
CM.TO|CIBC|CA|Financials|Diversified Banks
MFC.TO|Manulife|CA|Financials|Life & Health Insurance
SHOP.TO|Shopify|CA|Information Technology|Internet Services & Infrastructure
CSU.TO|Constellation Software|CA|Information Technology|Application Software
ENB.TO|Enbridge|CA|Energy|Oil & Gas Storage & Transportation
TRP.TO|TC Energy|CA|Energy|Oil & Gas Storage & Transportation
CNQ.TO|Canadian Natural Resources|CA|Energy|Oil & Gas Exploration & Production
SU.TO|Suncor|CA|Energy|Integrated Oil & Gas
CNR.TO|Canadian National Railway|CA|Industrials|Rail Transportation
CP.TO|Canadian Pacific Kansas City|CA|Industrials|Rail Transportation
TRI.TO|Thomson Reuters|CA|Industrials|Research & Consulting Services
BN.TO|Brookfield|CA|Financials|Asset Management & Custody Banks
ATD.TO|Alimentation Couche-Tard|CA|Consumer Staples|Food Retail
AEM.TO|Agnico Eagle|CA|Materials|Gold
PETR4.SA|Petrobras|BR|Energy|Integrated Oil & Gas
VALE3.SA|Vale|BR|Materials|Steel
ITUB4.SA|Itau Unibanco|BR|Financials|Diversified Banks
BBDC4.SA|Bradesco|BR|Financials|Diversified Banks
WEGE3.SA|WEG|BR|Industrials|Electrical Components & Equipment
ABEV3.SA|Ambev|BR|Consumer Staples|Brewers
NU|Nu Holdings (US-listed)|BR|Financials|Diversified Banks
MELI|MercadoLibre (US-listed)|BR|Consumer Discretionary|Broadline Retail
2222.SR|Saudi Aramco|SA|Energy|Integrated Oil & Gas
1120.SR|Al Rajhi Bank|SA|Financials|Diversified Banks
NOVO-B.CO|Novo Nordisk|ND|Health Care|Pharmaceuticals
DSV.CO|DSV|ND|Industrials|Air Freight & Logistics
EQNR.OL|Equinor|ND|Energy|Integrated Oil & Gas
DNB.OL|DNB Bank|ND|Financials|Diversified Banks
INVE-B.ST|Investor AB|ND|Financials|Multi-Sector Holdings
VOLV-B.ST|Volvo|ND|Industrials|Construction Machinery & Heavy Transportation Equipment
ATCO-A.ST|Atlas Copco|ND|Industrials|Industrial Machinery & Supplies & Components
ASSA-B.ST|Assa Abloy|ND|Industrials|Building Products
SEB-A.ST|SEB|ND|Financials|Diversified Banks
ERIC-B.ST|Ericsson|ND|Information Technology|Communications Equipment
SPOT|Spotify (US-listed)|ND|Communication Services|Movies & Entertainment
ARM|Arm Holdings (US-listed)|UK|Information Technology|Semiconductors
VOW3.DE|Volkswagen|EZ|Consumer Discretionary|Automobile Manufacturers
EOAN.DE|E.ON|EZ|Utilities|Multi-Utilities
RWE.DE|RWE|EZ|Utilities|Independent Power Producers & Energy Traders
HEIA.AS|Heineken|EZ|Consumer Staples|Brewers
KER.PA|Kering|EZ|Consumer Discretionary|Apparel, Accessories & Luxury Goods
RI.PA|Pernod Ricard|EZ|Consumer Staples|Distillers & Vintners
STLAM.MI|Stellantis|EZ|Consumer Discretionary|Automobile Manufacturers
STMMI.MI|STMicroelectronics|EZ|Information Technology|Semiconductors
G.MI|Generali|EZ|Financials|Multi-line Insurance`;
export const REGIONS = { US: ["US"], EU: ["EZ", "UK", "CH", "ND"], AS: ["JP", "HK", "CN", "TW", "KR", "IN", "SG", "AU"], OT: ["CA", "BR", "SA"] };

export const HOME_INDEX = { EZ: "^STOXX50E", UK: "^FTSE", CH: "^SSMI", ND: "^STOXX", HK: "^HSI", TW: "^TWII", JP: "^N225", KR: "^KS11", CN: "000001.SS", IN: "^NSEI", SG: "^STI", AU: "^AXJO", CA: "^GSPTSE", BR: "^BVSP" };
// The currency the stored accounts are really in, where Yahoo's label is wrong or missing (checked against each company's reported revenue).
export const STATEMENT_CCY = { "HCLTECH.NS": "INR", "PETR4.SA": "USD", "VALE3.SA": "USD", "MQG.AX": "AUD" };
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
  const eu = (EUROPE + ASIA + WORLD).trim().split("\n").map((l) => { const [s, n, reg, sec, ind] = l.split("|"); return { s, n, reg, sec, ind, cik: null, fin: isFin(sec, ind) }; });
  return [...readSp500(), ...eu];
}
