// Pure helpers for the NSE Stock Tracker. Kept separate so they can be tested
// without a browser and reused by the UI.

export const NSE_LIVE_URL = 'https://mcp.nseindia.in/cmmkt/mcp';
export const NSE_BHAVCOPY_URL = 'https://mcp.nseindia.in/bhavcopy/cm/mcp';
export const STORAGE_KEY = 'nse_stock_tracker_v2';
export const LEGACY_STORAGE_KEY = 'nse_stock_tracker_v1.1_master';
export const SCHEMA_VERSION = 2;

// Default IPO verdict thresholds. scoreIpo() accepts an optional
// `thresholds` input so a build can change these without touching the logic.
export const IPO_SCORE_THRESHOLDS = Object.freeze({
  apply: 75,
  neutral: 50,
  minConfidenceForApply: 0.6
});

export const NSE_MASTER = {
  RELIANCE: { symbol: 'RELIANCE', name: 'Reliance Industries Limited', isin: 'INE002A01018', series: 'EQ', sector: 'Energy', industry: 'Refineries & Marketing', marketCap: '₹19.8L Cr' },
  TCS: { symbol: 'TCS', name: 'Tata Consultancy Services Limited', isin: 'INE467B01029', series: 'EQ', sector: 'Technology', industry: 'IT Consulting & Software', marketCap: '₹14.9L Cr' },
  HDFCBANK: { symbol: 'HDFCBANK', name: 'HDFC Bank Limited', isin: 'INE040A01034', series: 'EQ', sector: 'Financial Services', industry: 'Private Sector Bank', marketCap: '₹12.8L Cr' },
  ICICIBANK: { symbol: 'ICICIBANK', name: 'ICICI Bank Limited', isin: 'INE090A01021', series: 'EQ', sector: 'Financial Services', industry: 'Private Sector Bank', marketCap: '₹9.1L Cr' },
  INFY: { symbol: 'INFY', name: 'Infosys Limited', isin: 'INE009A01021', series: 'EQ', sector: 'Technology', industry: 'IT Consulting & Software', marketCap: '₹7.6L Cr' },
  BHARTIARTL: { symbol: 'BHARTIARTL', name: 'Bharti Airtel Limited', isin: 'INE397D01024', series: 'EQ', sector: 'Telecom', industry: 'Telecom Services', marketCap: '₹9.4L Cr' },
  SBIN: { symbol: 'SBIN', name: 'State Bank of India', isin: 'INE062A01020', series: 'EQ', sector: 'Financial Services', industry: 'Public Sector Bank', marketCap: '₹7.4L Cr' },
  ITC: { symbol: 'ITC', name: 'ITC Limited', isin: 'INE154A01025', series: 'EQ', sector: 'FMCG', industry: 'Diversified FMCG', marketCap: '₹6.1L Cr' },
  LT: { symbol: 'LT', name: 'Larsen & Toubro Limited', isin: 'INE018A01030', series: 'EQ', sector: 'Construction', industry: 'Civil Construction', marketCap: '₹5.0L Cr' },
  HINDUNILVR: { symbol: 'HINDUNILVR', name: 'Hindustan Unilever Limited', isin: 'INE030A01027', series: 'EQ', sector: 'FMCG', industry: 'Personal Products', marketCap: '₹5.8L Cr' },
  TATAMOTORS: { symbol: 'TATAMOTORS', name: 'Tata Motors Limited', isin: 'INE155A01022', series: 'EQ', sector: 'Automobile', industry: 'Passenger & Commercial Vehicles', marketCap: '₹3.4L Cr' },
  SUNPHARMA: { symbol: 'SUNPHARMA', name: 'Sun Pharmaceutical Industries Limited', isin: 'INE044A01036', series: 'EQ', sector: 'Healthcare', industry: 'Pharmaceuticals', marketCap: '₹4.3L Cr' },
  BAJFINANCE: { symbol: 'BAJFINANCE', name: 'Bajaj Finance Limited', isin: 'INE296A01024', series: 'EQ', sector: 'Financial Services', industry: 'NBFC', marketCap: '₹4.5L Cr' },
  MARUTI: { symbol: 'MARUTI', name: 'Maruti Suzuki India Limited', isin: 'INE585B01010', series: 'EQ', sector: 'Automobile', industry: 'Passenger Cars', marketCap: '₹3.9L Cr' },
  'M&M': { symbol: 'M&M', name: 'Mahindra & Mahindra Limited', isin: 'INE101A01026', series: 'EQ', sector: 'Automobile', industry: 'Automobiles & Tractors', marketCap: '₹3.6L Cr' },
  NTPC: { symbol: 'NTPC', name: 'NTPC Limited', isin: 'INE733E01010', series: 'EQ', sector: 'Power', industry: 'Power Generation', marketCap: '₹3.8L Cr' },
  AXISBANK: { symbol: 'AXISBANK', name: 'Axis Bank Limited', isin: 'INE238A01034', series: 'EQ', sector: 'Financial Services', industry: 'Private Sector Bank', marketCap: '₹3.7L Cr' },
  KOTAKBANK: { symbol: 'KOTAKBANK', name: 'Kotak Mahindra Bank Limited', isin: 'INE237A01028', series: 'EQ', sector: 'Financial Services', industry: 'Private Sector Bank', marketCap: '₹3.6L Cr' },
  TITAN: { symbol: 'TITAN', name: 'Titan Company Limited', isin: 'INE280A01028', series: 'EQ', sector: 'Consumer Durables', industry: 'Gems & Jewellery', marketCap: '₹3.1L Cr' },
  ULTRACEMCO: { symbol: 'ULTRACEMCO', name: 'UltraTech Cement Limited', isin: 'INE481G01011', series: 'EQ', sector: 'Materials', industry: 'Cement', marketCap: '₹3.3L Cr' },
  ADANIENT: { symbol: 'ADANIENT', name: 'Adani Enterprises Limited', isin: 'INE423A01024', series: 'EQ', sector: 'Metals & Mining', industry: 'Diversified Trading', marketCap: '₹3.4L Cr' },
  ADANIPORTS: { symbol: 'ADANIPORTS', name: 'Adani Ports and Special Economic Zone Limited', isin: 'INE742F01042', series: 'EQ', sector: 'Services', industry: 'Port & Port Services', marketCap: '₹3.0L Cr' },
  WIPRO: { symbol: 'WIPRO', name: 'Wipro Limited', isin: 'INE075A01022', series: 'EQ', sector: 'Technology', industry: 'IT Consulting & Software', marketCap: '₹2.9L Cr' },
  HCLTECH: { symbol: 'HCLTECH', name: 'HCL Technologies Limited', isin: 'INE860A01027', series: 'EQ', sector: 'Technology', industry: 'IT Consulting & Software', marketCap: '₹4.8L Cr' },
  POWERGRID: { symbol: 'POWERGRID', name: 'Power Grid Corporation of India Limited', isin: 'INE752E01010', series: 'EQ', sector: 'Power', industry: 'Power Transmission', marketCap: '₹3.0L Cr' },
  ONGC: { symbol: 'ONGC', name: 'Oil and Natural Gas Corporation Limited', isin: 'INE213A01029', series: 'EQ', sector: 'Energy', industry: 'Oil Exploration', marketCap: '₹3.4L Cr' },
  COALINDIA: { symbol: 'COALINDIA', name: 'Coal India Limited', isin: 'INE522F01014', series: 'EQ', sector: 'Energy', industry: 'Coal Mining', marketCap: '₹2.8L Cr' },
  TATASTEEL: { symbol: 'TATASTEEL', name: 'Tata Steel Limited', isin: 'INE081A01020', series: 'EQ', sector: 'Metals & Mining', industry: 'Iron & Steel', marketCap: '₹1.9L Cr' },
  JSWSTEEL: { symbol: 'JSWSTEEL', name: 'JSW Steel Limited', isin: 'INE019A01038', series: 'EQ', sector: 'Metals & Mining', industry: 'Iron & Steel', marketCap: '₹2.3L Cr' },
  HINDALCO: { symbol: 'HINDALCO', name: 'Hindalco Industries Limited', isin: 'INE038A01020', series: 'EQ', sector: 'Metals & Mining', industry: 'Aluminium', marketCap: '₹1.5L Cr' },
  TRENT: { symbol: 'TRENT', name: 'Trent Limited', isin: 'INE849A01020', series: 'EQ', sector: 'Consumer Services', industry: 'Speciality Retail', marketCap: '₹2.4L Cr' },
  BEL: { symbol: 'BEL', name: 'Bharat Electronics Limited', isin: 'INE263A01024', series: 'EQ', sector: 'Capital Goods', industry: 'Aerospace & Defense', marketCap: '₹2.1L Cr' },
  HAL: { symbol: 'HAL', name: 'Hindustan Aeronautics Limited', isin: 'INE066F01020', series: 'EQ', sector: 'Capital Goods', industry: 'Aerospace & Defense', marketCap: '₹2.9L Cr' },
  ETERNAL: { symbol: 'ETERNAL', name: 'Eternal Limited (Zomato)', isin: 'INE758T01015', series: 'EQ', sector: 'Consumer Services', industry: 'E-Retail / Food Tech', marketCap: '₹2.3L Cr' },
  BRITANNIA: { symbol: 'BRITANNIA', name: 'Britannia Industries Limited', isin: 'INE216A01030', series: 'EQ', sector: 'FMCG', industry: 'Packaged Foods', marketCap: '₹1.3L Cr' },
  IEX: { symbol: 'IEX', name: 'Indian Energy Exchange Limited', isin: 'INE022Q01020', series: 'EQ', sector: 'Financial Services', industry: 'Exchange & Data Platform', marketCap: '₹16,000 Cr' },
  ASIANPAINT: { symbol: 'ASIANPAINT', name: 'Asian Paints Limited', isin: 'INE021A01026', series: 'EQ', sector: 'Consumer Durables', industry: 'Paints', marketCap: '₹2.6L Cr' },
  TECHM: { symbol: 'TECHM', name: 'Tech Mahindra Limited', isin: 'INE669C01036', series: 'EQ', sector: 'Technology', industry: 'IT Consulting & Software', marketCap: '₹1.6L Cr' },
  DRREDDY: { symbol: 'DRREDDY', name: "Dr. Reddy's Laboratories Limited", isin: 'INE089A01031', series: 'EQ', sector: 'Healthcare', industry: 'Pharmaceuticals', marketCap: '₹1.1L Cr' },
  CIPLA: { symbol: 'CIPLA', name: 'Cipla Limited', isin: 'INE059A01026', series: 'EQ', sector: 'Healthcare', industry: 'Pharmaceuticals', marketCap: '₹1.2L Cr' },
  'BAJAJ-AUTO': { symbol: 'BAJAJ-AUTO', name: 'Bajaj Auto Limited', isin: 'INE917I01010', series: 'EQ', sector: 'Automobile', industry: '2/3 Wheelers', marketCap: '₹2.7L Cr' },
  EICHERMOT: { symbol: 'EICHERMOT', name: 'Eicher Motors Limited', isin: 'INE066A01021', series: 'EQ', sector: 'Automobile', industry: '2/3 Wheelers & Trucks', marketCap: '₹1.3L Cr' },
  IRCTC: { symbol: 'IRCTC', name: 'Indian Railway Catering and Tourism Corporation', isin: 'INE335Y01020', series: 'EQ', sector: 'Consumer Services', industry: 'Railways & Tourism', marketCap: '₹68,000 Cr' },
  SUZLON: { symbol: 'SUZLON', name: 'Suzlon Energy Limited', isin: 'INE040H01021', series: 'EQ', sector: 'Capital Goods', industry: 'Heavy Electrical Equipment', marketCap: '₹82,000 Cr' }
};

export const NIFTY50_FALLBACK = [
  { symbol: "ADANIENT", name: "Adani Enterprises Ltd.", industry: "Metals & Mining", series: "EQ", isin: "INE423A01024" },
  { symbol: "ADANIPORTS", name: "Adani Ports and Special Economic Zone Ltd.", industry: "Services", series: "EQ", isin: "INE742F01042" },
  { symbol: "APOLLOHOSP", name: "Apollo Hospitals Enterprise Ltd.", industry: "Healthcare", series: "EQ", isin: "INE437A01024" },
  { symbol: "ASIANPAINT", name: "Asian Paints Ltd.", industry: "Consumer Durables", series: "EQ", isin: "INE021A01026" },
  { symbol: "AXISBANK", name: "Axis Bank Ltd.", industry: "Financial Services", series: "EQ", isin: "INE238A01034" },
  { symbol: "BSE", name: "BSE Ltd.", industry: "Financial Services", series: "EQ", isin: "INE118H01025" },
  { symbol: "BAJAJ-AUTO", name: "Bajaj Auto Ltd.", industry: "Automobile and Auto Components", series: "EQ", isin: "INE917I01010" },
  { symbol: "BAJFINANCE", name: "Bajaj Finance Ltd.", industry: "Financial Services", series: "EQ", isin: "INE296A01032" },
  { symbol: "BAJAJFINSV", name: "Bajaj Finserv Ltd.", industry: "Financial Services", series: "EQ", isin: "INE918I01026" },
  { symbol: "BEL", name: "Bharat Electronics Ltd.", industry: "Capital Goods", series: "EQ", isin: "INE263A01024" },
  { symbol: "BHARTIARTL", name: "Bharti Airtel Ltd.", industry: "Telecommunication", series: "EQ", isin: "INE397D01024" },
  { symbol: "CIPLA", name: "Cipla Ltd.", industry: "Healthcare", series: "EQ", isin: "INE059A01026" },
  { symbol: "COALINDIA", name: "Coal India Ltd.", industry: "Oil Gas & Consumable Fuels", series: "EQ", isin: "INE522F01014" },
  { symbol: "DRREDDY", name: "Dr. Reddy's Laboratories Ltd.", industry: "Healthcare", series: "EQ", isin: "INE089A01031" },
  { symbol: "EICHERMOT", name: "Eicher Motors Ltd.", industry: "Automobile and Auto Components", series: "EQ", isin: "INE066A01021" },
  { symbol: "ETERNAL", name: "Eternal Ltd.", industry: "Consumer Services", series: "EQ", isin: "INE758T01015" },
  { symbol: "GRASIM", name: "Grasim Industries Ltd.", industry: "Construction Materials", series: "EQ", isin: "INE047A01021" },
  { symbol: "HCLTECH", name: "HCL Technologies Ltd.", industry: "Information Technology", series: "EQ", isin: "INE860A01027" },
  { symbol: "HDFCBANK", name: "HDFC Bank Ltd.", industry: "Financial Services", series: "EQ", isin: "INE040A01034" },
  { symbol: "HDFCLIFE", name: "HDFC Life Insurance Company Ltd.", industry: "Financial Services", series: "EQ", isin: "INE795G01014" },
  { symbol: "HINDALCO", name: "Hindalco Industries Ltd.", industry: "Metals & Mining", series: "EQ", isin: "INE038A01020" },
  { symbol: "HINDUNILVR", name: "Hindustan Unilever Ltd.", industry: "Fast Moving Consumer Goods", series: "EQ", isin: "INE030A01027" },
  { symbol: "ICICIBANK", name: "ICICI Bank Ltd.", industry: "Financial Services", series: "EQ", isin: "INE090A01021" },
  { symbol: "ITC", name: "ITC Ltd.", industry: "Fast Moving Consumer Goods", series: "EQ", isin: "INE154A01025" },
  { symbol: "INFY", name: "Infosys Ltd.", industry: "Information Technology", series: "EQ", isin: "INE009A01021" },
  { symbol: "INDIGO", name: "InterGlobe Aviation Ltd.", industry: "Services", series: "EQ", isin: "INE646L01027" },
  { symbol: "JSWSTEEL", name: "JSW Steel Ltd.", industry: "Metals & Mining", series: "EQ", isin: "INE019A01038" },
  { symbol: "JIOFIN", name: "Jio Financial Services Ltd.", industry: "Financial Services", series: "EQ", isin: "INE758E01017" },
  { symbol: "KOTAKBANK", name: "Kotak Mahindra Bank Ltd.", industry: "Financial Services", series: "EQ", isin: "INE237A01036" },
  { symbol: "LT", name: "Larsen & Toubro Ltd.", industry: "Construction", series: "EQ", isin: "INE018A01030" },
  { symbol: "M&M", name: "Mahindra & Mahindra Ltd.", industry: "Automobile and Auto Components", series: "EQ", isin: "INE101A01026" },
  { symbol: "MARUTI", name: "Maruti Suzuki India Ltd.", industry: "Automobile and Auto Components", series: "EQ", isin: "INE585B01010" },
  { symbol: "MAXHEALTH", name: "Max Healthcare Institute Ltd.", industry: "Healthcare", series: "EQ", isin: "INE027H01010" },
  { symbol: "NTPC", name: "NTPC Ltd.", industry: "Power", series: "EQ", isin: "INE733E01010" },
  { symbol: "NESTLEIND", name: "Nestle India Ltd.", industry: "Fast Moving Consumer Goods", series: "EQ", isin: "INE239A01024" },
  { symbol: "ONGC", name: "Oil & Natural Gas Corporation Ltd.", industry: "Oil Gas & Consumable Fuels", series: "EQ", isin: "INE213A01029" },
  { symbol: "POWERGRID", name: "Power Grid Corporation of India Ltd.", industry: "Power", series: "EQ", isin: "INE752E01010" },
  { symbol: "RELIANCE", name: "Reliance Industries Ltd.", industry: "Oil Gas & Consumable Fuels", series: "EQ", isin: "INE002A01018" },
  { symbol: "SBILIFE", name: "SBI Life Insurance Company Ltd.", industry: "Financial Services", series: "EQ", isin: "INE123W01016" },
  { symbol: "SHRIRAMFIN", name: "Shriram Finance Ltd.", industry: "Financial Services", series: "EQ", isin: "INE721A01047" },
  { symbol: "SBIN", name: "State Bank of India", industry: "Financial Services", series: "EQ", isin: "INE062A01020" },
  { symbol: "SUNPHARMA", name: "Sun Pharmaceutical Industries Ltd.", industry: "Healthcare", series: "EQ", isin: "INE044A01036" },
  { symbol: "TCS", name: "Tata Consultancy Services Ltd.", industry: "Information Technology", series: "EQ", isin: "INE467B01029" },
  { symbol: "TATACONSUM", name: "Tata Consumer Products Ltd.", industry: "Fast Moving Consumer Goods", series: "EQ", isin: "INE192A01025" },
  { symbol: "TMPV", name: "Tata Motors Passenger Vehicles Ltd.", industry: "Automobile and Auto Components", series: "EQ", isin: "INE155A01022" },
  { symbol: "TATASTEEL", name: "Tata Steel Ltd.", industry: "Metals & Mining", series: "EQ", isin: "INE081A01020" },
  { symbol: "TECHM", name: "Tech Mahindra Ltd.", industry: "Information Technology", series: "EQ", isin: "INE669C01036" },
  { symbol: "TITAN", name: "Titan Company Ltd.", industry: "Consumer Durables", series: "EQ", isin: "INE280A01028" },
  { symbol: "TRENT", name: "Trent Ltd.", industry: "Consumer Services", series: "EQ", isin: "INE849A01020" },
  { symbol: "ULTRACEMCO", name: "UltraTech Cement Ltd.", industry: "Construction Materials", series: "EQ", isin: "INE481G01011" },
];

const NIFTY_BY_SYMBOL = new Map(NIFTY50_FALLBACK.map(item => [item.symbol, item]));

const NUMERIC_FIELDS = new Set([
  'ltp', 'open', 'high', 'low', 'prevClose', 'volume', 'high52', 'low52',
  'vwap', 'change', 'changePct'
]);

export function normalizeSymbol(value) {
  let symbol = String(value ?? '').trim().toUpperCase();
  if (!symbol) return '';
  try {
    symbol = decodeURIComponent(symbol);
  } catch {
    // Keep the original if it is not valid percent-encoding.
  }
  return symbol.replace(/\s+/g, '');
}

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[ch]);
}

export function toNumber(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const cleaned = String(value).replace(/,/g, '').replace(/[₹\s]/g, '').trim();
  if (cleaned === '' || cleaned === '-' || cleaned.toLowerCase() === 'null') return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

export function firstNumber(values) {
  for (const value of values) {
    const n = toNumber(value);
    if (n !== null) return n;
  }
  return null;
}

export function pick(obj, keys) {
  if (!obj || typeof obj !== 'object') return undefined;
  for (const key of keys) {
    if (obj[key] !== undefined && obj[key] !== null && obj[key] !== '') return obj[key];
  }
  return undefined;
}

export function formatINR(val) {
  const n = toNumber(val);
  if (n === null) return '—';
  const sign = n < 0 ? '-' : '';
  return sign + '₹' + Math.abs(n).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

export function formatPct(val) {
  const n = toNumber(val);
  if (n === null) return '—';
  return `${n > 0 ? '+' : ''}${n.toFixed(2)}%`;
}

export function formatVolume(val) {
  const n = toNumber(val);
  if (n === null) return '—';
  if (n >= 1e7) return `${(n / 1e7).toFixed(2)} Cr`;
  if (n >= 1e5) return `${(n / 1e5).toFixed(2)} L`;
  return n.toLocaleString('en-IN');
}

export function formatDateDDMMYYYY(isoDate) {
  if (!isoDate) return '—';
  const match = String(isoDate).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return String(isoDate);
  return `${match[3]}-${match[2]}-${match[1]}`;
}

export function todayIST() {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit'
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

export function istParts(date = new Date()) {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata', weekday: 'short', year: 'numeric', month: '2-digit',
      day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false
    }).formatToParts(date);
    const map = Object.fromEntries(parts.map(p => [p.type, p.value]));
    return {
      weekday: map.weekday,
      year: Number(map.year),
      month: Number(map.month),
      day: Number(map.day),
      hour: Number(map.hour === '24' ? '0' : map.hour),
      minute: Number(map.minute)
    };
  } catch {
    return { weekday: '', year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate(), hour: date.getHours(), minute: date.getMinutes() };
  }
}

export function nowISTString() {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
    }).format(new Date());
  } catch {
    return new Date().toLocaleTimeString();
  }
}

export function getMarketStatus(date = new Date()) {
  const p = istParts(date);
  const minutes = p.hour * 60 + p.minute;
  const weekend = p.weekday === 'Sat' || p.weekday === 'Sun';
  const open = !weekend && minutes >= 555 && minutes < 930;
  const preOpen = !weekend && minutes >= 540 && minutes < 555;
  return {
    open,
    label: open ? 'Market Open' : weekend ? 'Weekend' : preOpen ? 'Market Pre-Open' : 'Market Closed',
    color: open ? 'bg-emerald-500' : 'bg-rose-500'
  };
}

export function addDaysISO(isoDate, delta) {
  const d = new Date(`${isoDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

export function recentTradingDates(count = 5) {
  const dates = [];
  let cursor = todayIST();
  for (let i = 0; i < 30 && dates.length < count; i++) {
    const day = new Date(`${cursor}T12:00:00Z`).getUTCDay();
    if (day !== 0 && day !== 6) dates.push(cursor);
    cursor = addDaysISO(cursor, -1);
  }
  return dates;
}

function masterEntries() {
  const bySymbol = new Map(NIFTY50_FALLBACK.map(item => [item.symbol, {
    ...item,
    sector: item.industry,
    marketCap: '—'
  }]));
  for (const data of Object.values(NSE_MASTER)) bySymbol.set(data.symbol, data);
  return [...bySymbol.values()];
}

export function searchStocks(query) {
  const q = String(query ?? '').trim().toLowerCase();
  if (!q) return [];
  const matches = [];
  for (const data of masterEntries()) {
    if (
      data.symbol.toLowerCase().includes(q) ||
      data.name.toLowerCase().includes(q) ||
      data.sector.toLowerCase().includes(q) ||
      data.isin.toLowerCase().includes(q) ||
      data.industry.toLowerCase().includes(q)
    ) {
      matches.push({ ...data, ltp: null });
    }
  }
  matches.sort((a, b) => {
    const aStarts = a.symbol.toLowerCase().startsWith(q) ? 0 : 1;
    const bStarts = b.symbol.toLowerCase().startsWith(q) ? 0 : 1;
    return aStarts - bStarts || a.symbol.localeCompare(b.symbol);
  });
  const upper = normalizeSymbol(query);
  if (q.length >= 2 && upper && !matches.some(m => m.symbol === upper)) {
    matches.unshift({
      symbol: upper,
      name: `${upper} (NSE Symbol)`,
      isin: '—',
      series: 'EQ',
      sector: 'NSE Equity',
      industry: 'Equities',
      ltp: null
    });
  }
  return matches;
}

export function masterFor(symbol) {
  const key = normalizeSymbol(symbol);
  if (NSE_MASTER[key]) return NSE_MASTER[key];
  const fallback = NIFTY_BY_SYMBOL.get(key);
  return fallback ? { ...fallback, sector: fallback.industry, marketCap: '—' } : null;
}

// ---------------------------------------------------------------------------
// MCP parsing
// ---------------------------------------------------------------------------

export function parseRpcText(rawText) {
  const text = String(rawText ?? '').trim();
  if (!text) return null;

  // A normal JSON response.
  try {
    return JSON.parse(text);
  } catch {
    // Continue with SSE / line-delimited parsing.
  }

  // SSE: collect data: lines, allowing multi-line JSON payloads.
  const lines = text.split(/\r?\n/);
  const events = [];
  let current = [];
  const flush = () => {
    if (!current.length) return;
    const payload = current.join('\n').trim();
    current = [];
    if (!payload || payload === '[DONE]') return;
    try {
      events.push(JSON.parse(payload));
    } catch {
      // Ignore keep-alive or non-JSON events.
    }
  };
  for (const line of lines) {
    if (line.startsWith('data:')) {
      current.push(line.slice(5).replace(/^\s/, ''));
    } else if (line.trim() === '') {
      flush();
    }
  }
  flush();
  if (events.length) return events[events.length - 1];

  // Last resort: find a JSON object embedded in surrounding text.
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start !== -1 && end > start) {
    try {
      return JSON.parse(text.slice(start, end + 1));
    } catch {
      // Ignore.
    }
  }
  return null;
}

export function readToolResult(rpcResponse) {
  if (!rpcResponse || typeof rpcResponse !== 'object') {
    return { error: 'Empty MCP response' };
  }
  if (rpcResponse.error) {
    const message = rpcResponse.error.message || JSON.stringify(rpcResponse.error);
    return { error: `MCP error: ${message}` };
  }
  const result = rpcResponse.result;
  if (!result || typeof result !== 'object') {
    return { error: 'MCP response has no result' };
  }
  const content = Array.isArray(result.content) ? result.content : [];
  const textItem = content.find(item => item && (item.type === 'text' || typeof item.text === 'string') && item.text !== undefined && item.text !== null);
  if (result.isError) {
    return { error: String(textItem?.text ?? 'MCP tool returned an error') };
  }
  if (textItem) return { value: textItem.text };
  if (result.structuredContent !== undefined) return { value: result.structuredContent };
  if (typeof result === 'string') return { value: result };
  return { error: 'MCP response has no text content' };
}

function parseToolText(text) {
  if (text === null || text === undefined) return { parsed: null, scalar: null };
  if (typeof text === 'object') return { parsed: text, scalar: null };
  const trimmed = String(text).trim();
  if (!trimmed) return { parsed: null, scalar: null };

  // NSE Bhavcopy's get_ltp_by_date returns a bare number, e.g. "1324.9".
  if (/^-?\d[\d,]*(?:\.\d+)?$/.test(trimmed)) {
    return { parsed: null, scalar: toNumber(trimmed) };
  }

  try {
    const parsed = JSON.parse(trimmed);
    if (parsed === null) return { parsed: null, scalar: null };
    if (typeof parsed === 'number' || typeof parsed === 'string') {
      return { parsed: null, scalar: toNumber(parsed) };
    }
    return { parsed, scalar: null };
  } catch {
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        return { parsed: JSON.parse(trimmed.slice(start, end + 1)), scalar: null };
      } catch {
        // Fall through to the regex extraction below.
      }
    }
  }

  const priceMatch = trimmed.match(/(?:lastTradedPrice|lastPrice|last_close|ltp|closePrice|close|price|cmp)\s*[:=]\s*"?₹?\s*(-?\d[\d,]*(?:\.\d+)?)/i);
  if (priceMatch) return { parsed: null, scalar: toNumber(priceMatch[1]) };
  return { parsed: null, scalar: null };
}

function candidateObjects(parsed) {
  if (Array.isArray(parsed)) return parsed.filter(x => x && typeof x === 'object');
  if (!parsed || typeof parsed !== 'object') return [];

  const out = [parsed];
  const queue = [parsed];
  const seen = new Set();
  while (queue.length) {
    const item = queue.shift();
    if (!item || typeof item !== 'object' || seen.has(item)) continue;
    seen.add(item);
    for (const key of ['stock', 'data', 'quote', 'record', 'result', 'response']) {
      const child = item[key];
      if (Array.isArray(child)) {
        child.forEach(x => {
          if (x && typeof x === 'object') {
            out.push(x);
            queue.push(x);
          }
        });
      } else if (child && typeof child === 'object') {
        out.push(child);
        queue.push(child);
      }
    }
    for (const key of ['stocks', 'records', 'results', 'items']) {
      const child = item[key];
      if (Array.isArray(child)) {
        child.forEach(x => {
          if (x && typeof x === 'object') {
            out.push(x);
            queue.push(x);
          }
        });
      }
    }
  }
  return out;
}

export function extractQuoteFromText(text, symbol, masterItem, sourceLabel = 'NSE MCP') {
  const target = normalizeSymbol(symbol);
  if (!target) return null;
  const { parsed, scalar } = parseToolText(text);
  const base = {
    symbol: target,
    name: masterItem?.name || `${target} Equity`,
    isin: masterItem?.isin || '—',
    series: masterItem?.series || 'EQ',
    sector: masterItem?.sector || 'NSE Equity',
    industry: masterItem?.industry || 'Equities',
    marketCap: masterItem?.marketCap || '—',
    source: sourceLabel,
    mcpSuccess: true
  };

  if (scalar !== null && scalar !== undefined) {
    if (!(scalar > 0)) return null;
    return {
      ...base,
      ltp: scalar,
      open: null, high: null, low: null, prevClose: null, volume: null,
      high52: null, low52: null, vwap: null, change: null, changePct: null,
      updatedAt: null
    };
  }

  if (!parsed) return null;
  const candidates = candidateObjects(parsed);

  for (const candidate of candidates) {
    const candidateSymbol = normalizeSymbol(pick(candidate, [
      'symbol', 'SYMBOL', 'Symbol', 'ticker', 'scrip', 'scripCode', 'nseSymbol'
    ]));

    // Never accept a row for a different stock. If a row has no symbol, only
    // accept it when it is the sole candidate (single-quote responses).
    if (candidateSymbol && candidateSymbol !== target) continue;
    if (!candidateSymbol && candidates.length > 1) continue;

    const ltp = firstNumber([
      candidate.lastTradedPrice, candidate.last_traded_price,
      candidate.lastPrice, candidate.last_price,
      candidate.ltp, candidate.LTP,
      candidate.last_close, candidate.lastClose,
      candidate.close, candidate.CLOSE, candidate.closePrice, candidate.close_price,
      candidate.price, candidate.last, candidate.cmp
    ]);
    if (ltp === null || ltp <= 0) continue;

    const prevClose = firstNumber([
      candidate.preClosePrice, candidate.pre_close_price,
      candidate.previousClose, candidate.prevClose, candidate.PREVCLOSE,
      candidate.prev_close, candidate.prevclose
    ]);
    const change = firstNumber([candidate.change, candidate.netChange, candidate.net_change]);
    const changePct = firstNumber([candidate.perChange, candidate.pChange, candidate.changePct, candidate.change_pct, candidate.pctChange]);

    return {
      ...base,
      symbol: candidateSymbol || target,
      name: pick(candidate, ['companyName', 'company_name', 'name', 'company']) || base.name,
      isin: pick(candidate, ['isin', 'ISIN']) || base.isin,
      series: pick(candidate, ['series', 'SERIES']) || base.series,
      sector: pick(candidate, ['sector', 'industry', 'INDUSTRY']) || base.sector,
      industry: pick(candidate, ['industry', 'INDUSTRY']) || base.industry,
      ltp,
      open: firstNumber([candidate.openPrice, candidate.open_price, candidate.open, candidate.OPEN]),
      high: firstNumber([candidate.highPrice, candidate.high_price, candidate.dayHigh, candidate.high, candidate.HIGH]),
      low: firstNumber([candidate.lowPrice, candidate.low_price, candidate.dayLow, candidate.low, candidate.LOW]),
      prevClose,
      volume: firstNumber([candidate.volume, candidate.totalTradedVolume, candidate.TOTTRDQTY, candidate.total_traded_volume]),
      high52: firstNumber([candidate.fiftyTwoWeekHigh, candidate.fifty_two_week_high, candidate.yearHigh, candidate.high52, candidate['52WeekHigh']]),
      low52: firstNumber([candidate.fiftyTwoWeekLow, candidate.fifty_two_week_low, candidate.yearLow, candidate.low52, candidate['52WeekLow']]),
      vwap: firstNumber([candidate.vwap, candidate.VWAP, candidate.averagePrice, candidate.average_price]),
      change: change !== null ? change : (prevClose ? ltp - prevClose : null),
      changePct: changePct !== null ? changePct : (prevClose ? ((ltp - prevClose) / prevClose) * 100 : null),
      updatedAt: pick(candidate, ['latestTimestamp', 'latest_timestamp', 'updatedAt', 'updated_at', 'timestamp']) || null
    };
  }

  return null;
}

export function extractQuoteFromResult(rpcResponse, symbol, masterItem, sourceLabel) {
  const result = readToolResult(rpcResponse);
  if (result.error) return { error: result.error, quote: null };
  const quote = extractQuoteFromText(result.value, symbol, masterItem, sourceLabel);
  return quote ? { quote, error: null } : { quote: null, error: 'MCP response did not contain a matching quote' };
}

// ---------------------------------------------------------------------------
// Validation, import and export
// ---------------------------------------------------------------------------

function cleanString(value, maxLength, fallback = '') {
  if (value === null || value === undefined) return fallback;
  const text = String(value).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  return (text || fallback).slice(0, maxLength);
}

export function sanitizeStock(raw, index = 0) {
  if (!raw || typeof raw !== 'object') return null;
  // Reject anything with embedded whitespace before normalizing: otherwise
  // "BAD SYMBOL" would silently become the (bogus) ticker "BADSYMBOL".
  if (/\s/.test(String(raw.symbol ?? '').trim())) return null;
  const symbol = normalizeSymbol(raw.symbol);
  if (!symbol || !/^[A-Z0-9][A-Z0-9&.\-]{0,23}$/.test(symbol)) return null;

  const name = cleanString(raw.name, 200, `${symbol} Equity`);
  const isin = /^[A-Z0-9]{12}$/.test(String(raw.isin || '').toUpperCase()) ? String(raw.isin).toUpperCase() : '—';
  const series = /^[A-Z0-9]{1,4}$/.test(String(raw.series || '').toUpperCase()) ? String(raw.series).toUpperCase() : 'EQ';
  const sector = cleanString(raw.sector, 80, 'NSE Equity');
  const industry = cleanString(raw.industry, 100, 'Equities');
  const notes = cleanString(raw.notes, 500, '');
  const dateAdded = /^\d{4}-\d{2}-\d{2}$/.test(String(raw.dateAdded || '')) ? String(raw.dateAdded) : todayIST();

  const addedPrice = firstNumber([raw.addedPrice]) ?? 0;
  const cmp = firstNumber([raw.cmp]);
  const quantity = firstNumber([raw.quantity]);
  const purchasePrice = firstNumber([raw.purchasePrice]);

  const id = /^[A-Za-z0-9_-]{1,64}$/.test(String(raw.id || '')) ? String(raw.id) : `stock_${Date.now()}_${index}_${Math.random().toString(36).slice(2, 6)}`;

  return {
    id,
    symbol,
    name,
    isin,
    series,
    sector,
    industry,
    dateAdded,
    addedPrice: addedPrice > 0 ? addedPrice : 0,
    cmp: cmp !== null && cmp > 0 ? cmp : null,
    quantity: quantity !== null && quantity > 0 ? quantity : null,
    purchasePrice: purchasePrice !== null && purchasePrice > 0 ? purchasePrice : null,
    ratingST: ['B', 'H', 'S'].includes(raw.ratingST) ? raw.ratingST : 'H',
    ratingLT: ['B', 'H', 'S'].includes(raw.ratingLT) ? raw.ratingLT : 'B',
    isFavorite: Boolean(raw.isFavorite),
    notes,
    lastQuote: sanitizeLastQuote(raw.lastQuote),
    updatedAt: typeof raw.updatedAt === 'string' && !Number.isNaN(Date.parse(raw.updatedAt)) ? raw.updatedAt : null
  };
}

export function sanitizeLastQuote(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const out = {};
  for (const key of NUMERIC_FIELDS) {
    const n = firstNumber([raw[key]]);
    if (n !== null) out[key] = n;
  }
  for (const key of ['source', 'updatedAt', 'name', 'sector', 'series']) {
    if (typeof raw[key] === 'string') out[key] = cleanString(raw[key], 120, '');
  }
  return Object.keys(out).length ? out : null;
}

export function validateBackup(data) {
  const source = Array.isArray(data) ? data : data?.stocks;
  if (!Array.isArray(source)) return { stocks: [], invalid: 0, error: 'Backup must contain a stocks array.' };
  const stocks = [];
  let invalid = 0;
  source.forEach((raw, index) => {
    const stock = sanitizeStock(raw, index);
    if (stock) stocks.push(stock);
    else invalid++;
  });
  const deduped = [];
  const seen = new Set();
  for (const stock of stocks) {
    if (seen.has(stock.symbol)) continue;
    seen.add(stock.symbol);
    deduped.push(stock);
  }
  return { stocks: deduped, invalid: invalid + (stocks.length - deduped.length), error: null };
}

export function mergeStocks(existing, incoming) {
  const bySymbol = new Map(existing.map(stock => [stock.symbol, stock]));
  for (const stock of incoming) {
    const current = bySymbol.get(stock.symbol);
    bySymbol.set(stock.symbol, current ? { ...current, ...stock, id: current.id } : stock);
  }
  return [...bySymbol.values()];
}

export function parseCsv(text) {
  const input = String(text ?? '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quoted) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      quoted = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch !== '\r') {
      field += ch;
    }
  }
  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter(row => row.some(cell => String(cell).trim() !== ''));
}

const HEADER_ALIASES = {
  stockname: 'name', name: 'name', company: 'name', companyname: 'name',
  nsesymbol: 'symbol', symbol: 'symbol', ticker: 'symbol',
  dateadded: 'dateAdded', addeddate: 'dateAdded', date: 'dateAdded',
  addedprice: 'addedPrice', price: 'addedPrice',
  cmp: 'cmp', ltp: 'cmp', currentprice: 'cmp',
  quantity: 'quantity', qty: 'quantity',
  purchaseprice: 'purchasePrice', buyprice: 'purchasePrice',
  notes: 'notes', note: 'notes'
};

function headerKey(value) {
  return String(value ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function csvRowsToStocks(rows) {
  if (!Array.isArray(rows) || rows.length === 0) return { stocks: [], invalid: 0 };
  const first = rows[0].map(headerKey);
  const hasHeader = first.some(cell => HEADER_ALIASES[cell]);
  const positional = ['name', 'symbol', 'dateAdded', 'addedPrice', 'cmp', 'quantity', 'purchasePrice', 'notes'];
  const mapping = hasHeader
    ? first.map(cell => HEADER_ALIASES[cell] || null)
    : positional;
  const dataRows = hasHeader ? rows.slice(1) : rows;

  const stocks = [];
  let invalid = 0;
  dataRows.forEach((row, index) => {
    const raw = {};
    mapping.forEach((key, col) => {
      if (key) raw[key] = row[col];
    });
    const stock = sanitizeStock(raw, index);
    if (stock) stocks.push(stock);
    else invalid++;
  });

  const deduped = [];
  const seen = new Set();
  for (const stock of stocks) {
    if (seen.has(stock.symbol)) continue;
    seen.add(stock.symbol);
    deduped.push(stock);
  }
  return { stocks: deduped, invalid: invalid + (stocks.length - deduped.length) };
}

export function stockToCsvRow(stock) {
  const quote = value => `"${String(value ?? '').replace(/"/g, '""')}"`;
  return [
    stock.name, stock.symbol, stock.dateAdded, stock.addedPrice, stock.cmp,
    stock.quantity, stock.purchasePrice, stock.notes
  ].map(quote).join(',');
}

export function stocksToCsv(stocks) {
  const headers = ['stockName', 'nseSymbol', 'dateAdded', 'addedPrice', 'cmp', 'quantity', 'purchasePrice', 'notes'];
  return [headers.join(','), ...stocks.map(stockToCsvRow)].join('\n');
}

export function calculateMetrics(stock) {
  const added = toNumber(stock.addedPrice) ?? 0;
  const cmp = toNumber(stock.cmp);
  const qty = toNumber(stock.quantity) ?? 0;
  const purchase = toNumber(stock.purchasePrice) ?? 0;

  const absChange = cmp !== null && cmp > 0 && added > 0 ? cmp - added : null;
  const pctChange = cmp !== null && cmp > 0 && added > 0 ? ((cmp - added) / added) * 100 : null;
  const invested = qty > 0 && purchase > 0 ? qty * purchase : null;
  const currentValue = qty > 0 && cmp !== null ? qty * cmp : null;
  const pl = invested !== null && currentValue !== null ? currentValue - invested : null;
  const plPct = invested && pl !== null ? (pl / invested) * 100 : null;

  return { absChange, pctChange, invested, currentValue, pl, plPct };
}

// ---------------------------------------------------------------------------
// Nifty 50 and analyst forecast helpers
// ---------------------------------------------------------------------------

export function parseNiftyConstituentsCsv(text) {
  const rows = parseCsv(text);
  if (!rows.length) return [];
  const header = rows[0].map(cell => String(cell ?? '').toLowerCase().replace(/[^a-z0-9]/g, ''));
  const aliases = {
    companyname: 'name', name: 'name',
    industry: 'industry', sector: 'industry',
    nsesymbol: 'symbol', symbol: 'symbol',
    series: 'series',
    isincode: 'isin', isin: 'isin'
  };
  const hasHeader = header.includes('symbol') || header.includes('nsesymbol');
  const mapping = hasHeader ? header.map(cell => aliases[cell] || null) : ['name', 'industry', 'symbol', 'series', 'isin'];
  const dataRows = hasHeader ? rows.slice(1) : rows;
  const out = [];
  const seen = new Set();
  for (const row of dataRows) {
    const raw = {};
    mapping.forEach((key, col) => { if (key) raw[key] = row[col]; });
    const symbol = normalizeSymbol(raw.symbol);
    if (!symbol || seen.has(symbol)) continue;
    seen.add(symbol);
    out.push({
      symbol,
      name: cleanString(raw.name, 160, `${symbol} Equity`),
      industry: cleanString(raw.industry, 120, 'NSE Equity'),
      series: cleanString(raw.series, 20, 'EQ'),
      isin: cleanString(raw.isin, 20, '—')
    });
  }
  return out;
}

// SvelteKit's __data.json flattens values into a per-node data array. Object
// members that are integers point at another index in the same array, while
// values reached through a reference are used as-is. Resolving one level at a
// time (instead of treating every number as a pointer) is important: counts
// such as 25 would otherwise resolve to data[25].
function resolveDevalueRef(index, data, depth = 0) {
  if (!Number.isInteger(index) || index < 0 || index >= data.length || depth > 30) return undefined;
  return resolveDevalueValue(data[index], data, depth + 1);
}

function resolveDevalueValue(value, data, depth) {
  if (depth > 30) return undefined;
  if (Array.isArray(value)) {
    return value.map(item => {
      if (typeof item === 'number') return resolveDevalueRef(item, data, depth + 1);
      if (item && typeof item === 'object') return resolveDevalueObject(item, data, depth + 1);
      return item;
    });
  }
  if (value && typeof value === 'object') return resolveDevalueObject(value, data, depth + 1);
  return value;
}

function resolveDevalueObject(obj, data, depth) {
  if (depth > 30) return null;
  const out = {};
  for (const [key, value] of Object.entries(obj)) {
    if (typeof value === 'number') out[key] = resolveDevalueRef(value, data, depth + 1);
    else if (Array.isArray(value)) out[key] = resolveDevalueValue(value, data, depth + 1);
    else if (value && typeof value === 'object') out[key] = resolveDevalueObject(value, data, depth + 1);
    else out[key] = value;
  }
  return out;
}

export function parseStockAnalysisDataJson(payload) {
  const nodes = Array.isArray(payload?.nodes) ? payload.nodes : [];
  let found = null;
  for (const node of nodes) {
    const data = node?.data;
    if (!Array.isArray(data)) continue;
    const item = data.find(entry => entry && typeof entry === 'object' && !Array.isArray(entry)
      && 'priceTargets' in entry && 'currentRatings' in entry);
    if (item) {
      found = { item, data };
      break;
    }
  }
  if (!found) return null;

  const targets = resolveDevalueRef(found.item.priceTargets, found.data) || {};
  const ratings = resolveDevalueRef(found.item.currentRatings, found.data) || {};
  let trust = null;
  if (found.item.trust !== undefined) {
    const resolved = resolveDevalueRef(found.item.trust, found.data);
    if (resolved && typeof resolved === 'object') trust = resolved;
  }

  const target = toNumber(targets.avg);
  const consensus = typeof ratings.consensus === 'string' ? ratings.consensus : null;
  if (target === null && !consensus) return null;

  const trustUpdated = trust && Number.isFinite(Number(trust.lastUpdated))
    ? new Date(Number(trust.lastUpdated)).toISOString()
    : null;
  const updated = typeof targets.updated === 'string' && targets.updated
    ? targets.updated
    : trustUpdated;

  return {
    target,
    low: toNumber(targets.low),
    high: toNumber(targets.high),
    median: toNumber(targets.median),
    count: toNumber(ratings.count) ?? toNumber(targets.numPriceTargets),
    targetCount: toNumber(targets.numPriceTargets),
    consensus,
    strongBuy: toNumber(ratings.strongBuy),
    buy: toNumber(ratings.buy),
    hold: toNumber(ratings.hold),
    sell: toNumber(ratings.sell),
    strongSell: toNumber(ratings.strongSell),
    updated,
    currency: typeof targets.currency === 'string' ? targets.currency : 'INR',
    source: 'StockAnalysis / S&P Global'
  };
}

function decodeHtmlEntities(text) {
  return String(text ?? '')
    .replace(/&#x27;|&#39;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/&amp;/gi, '&')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&mdash;/gi, '—')
    .replace(/&ndash;/gi, '–')
    .replace(/&lsquo;/gi, '‘')
    .replace(/&rsquo;/gi, '’')
    .replace(/&ldquo;/gi, '“')
    .replace(/&rdquo;/gi, '”')
    .replace(/&hellip;/gi, '…')
    .replace(/&bull;/gi, '•')
    .replace(/&#(\d+);/g, (_, code) => {
      const value = Number(code);
      return Number.isFinite(value) ? String.fromCodePoint(value) : _;
    });
}

export function parseStockAnalysisForecast(html) {
  const text = decodeHtmlEntities(String(html ?? '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ');
  const average = text.match(/average price target of ₹([\d,]+(?:\.\d+)?)/i);
  const consensus = text.match(/consensus rating of "([^"]+)"/i);
  const count = text.match(/According to ([\d,]+) analysts/i);
  const low = text.match(/while the lowest is ₹([\d,]+(?:\.\d+)?)/i);
  const high = text.match(/and the highest is ₹([\d,]+(?:\.\d+)?)/i);
  const updated = text.match(/Price targets were last updated on ([A-Za-z]+ \d{1,2}, \d{4})/i)
    || text.match(/Last updated:\s*([A-Za-z]+ \d{1,2}, \d{4})/i);

  const target = average ? toNumber(average[1]) : null;
  if (target === null && !consensus && !count) return null;

  return {
    target,
    low: low ? toNumber(low[1]) : null,
    high: high ? toNumber(high[1]) : null,
    median: null,
    count: count ? toNumber(count[1]) : null,
    targetCount: count ? toNumber(count[1]) : null,
    consensus: consensus ? consensus[1].slice(0, 40) : null,
    updated: updated ? updated[1] : null,
    currency: 'INR',
    source: 'StockAnalysis / S&P Global'
  };
}

export function stockAnalysisForecastUrl(symbol) {
  const slug = normalizeSymbol(symbol).replace(/-/g, '_');
  return `https://stockanalysis.com/quote/nse/${encodeURIComponent(slug)}/forecast/`;
}

export function computeNiftyMetrics(quote, analyst) {
  const cmp = toNumber(quote?.ltp) ?? toNumber(quote?.cmp);
  const high52 = toNumber(quote?.high52);
  const low52 = toNumber(quote?.low52);
  const target = toNumber(analyst?.target);
  const belowHighPct = cmp > 0 && high52 > 0
    ? Math.max(0, ((high52 - cmp) / high52) * 100)
    : null;
  const upsidePct = cmp > 0 && target > 0 ? ((target - cmp) / cmp) * 100 : null;
  const rangePositionPct = cmp > 0 && high52 > low52
    ? Math.max(0, Math.min(100, ((cmp - low52) / (high52 - low52)) * 100))
    : null;
  return { cmp, high52, low52, target, belowHighPct, upsidePct, rangePositionPct };
}

export function formatAnalystUpdated(value) {
  if (!value) return '—';
  const text = String(value);
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return formatDateDDMMYYYY(text);
  return text.slice(0, 40);
}

// ---------------------------------------------------------------------------
// Broker recommendations helpers
// ---------------------------------------------------------------------------

export const TRENDLYNE_RESEARCH_URL = 'https://trendlyne.com/research-reports/';
export const NSE_EQUITY_LIST_URL = 'https://archives.nseindia.com/content/equities/EQUITY_L.csv';

export const RECOMMENDATION_BROKERS = [
  'Choice Institutional Equities', 'Bank of America', 'Prabhudas Lilladher',
  'ICICI Securities', 'HDFC Securities', 'Kotak Securities', 'Motilal Oswal',
  'Morgan Stanley', 'Goldman Sachs', 'Anand Rathi', 'Angel Broking', 'Angel One',
  'Axis Direct', 'SBI Securities', 'IDBI Capital', 'BOB Capital Markets',
  'JM Financial', 'Elara Capital', 'Nuvama', 'Sharekhan', 'Religare', 'Geojit',
  'Jefferies', 'JPMorgan', 'Macquarie', 'Nomura', 'CLSA', 'UBS', 'Citi', 'HSBC',
  'Emkay', 'Ventura', '5Paisa', '5paisa'
];

const RECOMMENDATION_MONTHS = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12
};

const RECOMMENDATION_INDEX_WORDS = /^(sensex|nifty|bank nifty|nifty 50|nifty50|indices|index|market|stock market|indian market)$/i;

const EQUITY_ALIASES = {
  'm&m': 'M&M',
  'm and m': 'M&M',
  'mahindra and mahindra': 'M&M',
  'l&t': 'LT',
  'l and t': 'LT',
  'larsen and toubro': 'LT',
  'sbi': 'SBIN',
  'state bank of india': 'SBIN',
  'tcs': 'TCS',
  'infosys': 'INFY',
  'indigo': 'INDIGO',
  'interglobe aviation': 'INDIGO',
  'sail': 'SAIL',
  'steel authority of india': 'SAIL'
};

function escapeRegExp(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function parseLooseDate(value) {
  const text = String(value ?? '').trim();
  let match = text.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (match) return `${match[1]}-${match[2]}-${match[3]}`;
  match = text.match(/(\d{1,2})\s+([A-Za-z]{3,9})[,\s]+(\d{4})/);
  if (match) {
    const month = RECOMMENDATION_MONTHS[match[2].slice(0, 3).toLowerCase()];
    if (month) return `${match[3]}-${String(month).padStart(2, '0')}-${match[1].padStart(2, '0')}`;
  }
  const parsed = Date.parse(text);
  if (!Number.isNaN(parsed)) return new Date(parsed).toISOString().slice(0, 10);
  return null;
}

const BROKER_CANONICAL = {
  'prabhudas lilladher reco': 'Prabhudas Lilladher',
  'prabhudas lilladher research': 'Prabhudas Lilladher',
  'icici securities limited': 'ICICI Securities',
  'icici securities ltd': 'ICICI Securities',
  'bob capital markets ltd.': 'BOB Capital Markets',
  'bob capital markets ltd': 'BOB Capital Markets',
  'angel broking': 'Angel One',
  'anand rathi share and stock brokers': 'Anand Rathi'
};

export function normalizeBrokerName(value) {
  const cleaned = cleanString(decodeHtmlEntities(String(value ?? '').replace(/<[^>]+>/g, ' '))
    .replace(/\s+(?:target|reco|recommendation)\s*$/i, ''), 80, '');
  const key = cleaned.toLowerCase();
  return BROKER_CANONICAL[key] || cleaned;
}

export function parseTrendlyneResearchReports(html) {
  const source = String(html ?? '');
  const start = source.search(/<tbody[^>]*id=['"]allreportsbody['"]/i);
  if (start < 0) return [];
  const end = source.indexOf('</tbody>', start);
  const block = source.slice(start, end < 0 ? undefined : end);
  const out = [];
  const seen = new Set();

  for (const rowMatch of block.matchAll(/<tr class=['"]Ltop['"]>([\s\S]*?)<\/tr>/gi)) {
    const raw = rowMatch[1];
    const clean = raw.replace(/<script[\s\S]*?<\/script>/gi, ' ');
    const cells = [...clean.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(match => match[1]);
    if (cells.length < 9) continue;

    const strip = cell => decodeHtmlEntities(String(cell).replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
    const reportDate = parseLooseDate(strip(cells[1]));
    const name = cleanString(strip(cells[2]), 160, '');
    const broker = normalizeBrokerName(strip(cells[3]));
    const ltp = toNumber(strip(cells[4]).replace(/[^\d.\-]/g, ''));
    const target = toNumber(strip(cells[5]).replace(/[^\d.\-]/g, ''));
    const upsidePct = toNumber(strip(cells[7]).replace(/[^\d.\-]/g, ''));
    const rating = cleanString(strip(cells[8]), 40, '');
    if (!name || !broker || !(target > 0)) continue;
    if (/^(daily note|strategy note|sector update|economy update|ipo note|market movement)$/i.test(rating)) continue;

    const stockMatch = raw.match(/research-reports\/stock\/\d+\/([^\/'"?#]+)\//i);
    let symbol = stockMatch ? normalizeSymbol(decodeURIComponent(stockMatch[1])) : '';
    symbol = symbol.replace(/[^A-Z0-9&.\-]/g, '');
    if (!symbol) continue;

    const postMatch = raw.match(/href=['"]([^'"]*\/posts\/[^'"]*)['"]/i);
    const url = postMatch
      ? (postMatch[1].startsWith('http') ? postMatch[1] : `https://trendlyne.com${postMatch[1]}`)
      : `https://trendlyne.com/research-reports/stock/${symbol}/`;
    const id = `tl:${symbol}:${broker}:${reportDate || ''}:${target}`;
    if (seen.has(id)) continue;
    seen.add(id);

    out.push({
      id,
      symbol,
      name,
      broker,
      rating,
      ltp,
      target,
      upsidePct,
      reportDate,
      url,
      source: 'Trendlyne',
      publisher: 'Trendlyne',
      title: `${broker} · ${rating || 'Broker call'} · ${name}`
    });
  }
  return out;
}

function xmlTag(block, tag) {
  const match = String(block).match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i'));
  if (!match) return '';
  return decodeHtmlEntities(match[1].replace(/^<!\[CDATA\[|\]\]>$/g, '').trim());
}

export function parseGoogleNewsRss(xml) {
  const items = [];
  for (const match of String(xml ?? '').matchAll(/<item>([\s\S]*?)<\/item>/gi)) {
    const title = xmlTag(match[1], 'title');
    const link = xmlTag(match[1], 'link');
    const pubDate = xmlTag(match[1], 'pubDate');
    const source = xmlTag(match[1], 'source');
    if (!title || !link) continue;
    items.push({ title, link, pubDate, source });
  }
  return items;
}

function cleanHeadlineStock(value) {
  let text = decodeHtmlEntities(String(value ?? ''))
    .replace(/\b(?:share price target|share target|stock target|price target|highest|lowest|latest|shares?|stock|scrip|counter)\b/gi, ' ')
    .replace(/\b(?:rise|rises|fall|falls|surge|surges|jump|jumps|gain|gains|up|down|by|as|after|ahead|amid|on|in)\b\s*$/i, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  text = text.replace(/[\s:;,\-–]+$/, '').trim();
  return /[a-z]/i.test(text) ? text.slice(0, 80) : '';
}

function extractHeadlineStock(title) {
  const patterns = [
    /^(?:buy|sell|hold|accumulate|reduce|add|overweight|underweight|outperform|underperform)\s+(.+?)\s*[;:,]\s*(?:target|with|sees|maintains)/i,
    /^(?:buy|sell|hold|accumulate|reduce|add|overweight|underweight|outperform|underperform)\s+on\s+(.+?)\s+(?:with|at|for)\b/i,
    /\b(?:recommends?|initiates?|maintains?|retains?|upgrades?|downgrades?)\s+(?:a\s+)?(?:coverage|initiation|research)?\s*(?:buy|sell|hold|accumulate|reduce|add|overweight|underweight|outperform|underperform)?\s*on\s+(.+?)\s+(?:with|at|for)\b/i,
    /^(.+?)\s+(?:share price target|share target|stock target|price target)\b/i,
    /^(.+?)\s+shares?\b/i,
    /^(.+?)\s*[:\-–]\s*(?:target|broker)\b/i
  ];
  for (const pattern of patterns) {
    const match = String(title).match(pattern);
    if (!match) continue;
    const cleaned = cleanHeadlineStock(match[1]);
    if (cleaned) return cleaned;
  }
  return '';
}

function extractHeadlineTarget(title) {
  const text = String(title).replace(/,/g, '');
  let match = text.match(/(?:target(?:\s+price)?|price target)\s*(?:of|at|to|is|:)?\s*(?:rs\.?|inr|₹)\s*([0-9]+(?:\.[0-9]+)?)/i);
  if (match) return Number(match[1]);
  match = text.match(/(?:rs\.?|inr|₹)\s*([0-9]+(?:\.[0-9]+)?)\s*(?:target|price target)/i);
  if (match) return Number(match[1]);
  if (/\btarget\b/i.test(text)) {
    match = text.match(/(?:rs\.?|inr|₹)\s*([0-9]+(?:\.[0-9]+)?)/i);
    if (match) return Number(match[1]);
  }
  match = text.match(/(?:sees?|sets?|raises?|cuts?)\s+[^.]{0,40}?(?:rs\.?|inr|₹)\s*([0-9]+(?:\.[0-9]+)?)/i);
  if (match) return Number(match[1]);
  return null;
}

function detectHeadlineBroker(title, brokerHint) {
  const brokers = [...RECOMMENDATION_BROKERS].sort((a, b) => b.length - a.length);
  if (brokerHint) {
    const normalized = normalizeBrokerName(brokerHint);
    if (normalized && new RegExp(`\\b${escapeRegExp(normalized)}\\b`, 'i').test(title)) return normalized;
  }
  for (const broker of brokers) {
    if (new RegExp(`\\b${escapeRegExp(broker)}\\b`, 'i').test(title)) return normalizeBrokerName(broker);
  }
  return '';
}

function detectHeadlineAction(title) {
  const match = String(title).match(/\b(strong buy|strong sell|buy|sell|hold|accumulate|reduce|add|overweight|underweight|outperform|underperform|neutral|subscribe)\b/i);
  if (!match) return 'Mentioned';
  return match[1].toLowerCase().replace(/\b\w/g, ch => ch.toUpperCase());
}

export function parseRecommendationHeadline(title, { brokerHint = '' } = {}) {
  const headline = decodeHtmlEntities(String(title ?? '')).replace(/\s+/g, ' ').trim();
  if (!headline) return null;
  const stockName = extractHeadlineStock(headline);
  if (!stockName || RECOMMENDATION_INDEX_WORDS.test(stockName)) return null;
  const target = extractHeadlineTarget(headline);
  if (!(target >= 1) || target > 1_000_000) return null;
  const broker = detectHeadlineBroker(headline, brokerHint);
  if (!broker) return null;
  if (stockName.toLowerCase().includes(broker.toLowerCase())) return null;
  if (/\b(?:brokers?|securities|share and stock)\b/i.test(stockName)) return null;
  const upsideMatch = headline.match(/([0-9]+(?:\.[0-9]+)?)\s*%\s*(?:upside|downside)/i)
    || headline.match(/(?:upside|downside)\s*(?:of|at)?\s*([0-9]+(?:\.[0-9]+)?)\s*%/i);
  return {
    stockName,
    broker,
    rating: detectHeadlineAction(headline),
    target,
    upsidePct: upsideMatch ? Number(upsideMatch[1]) : null,
    title: headline
  };
}

export function parseNseEquityListCsv(text) {
  const rows = parseCsv(text);
  if (!rows.length) return [];
  const header = rows[0].map(cell => String(cell ?? '').replace(/^\uFEFF/, '').trim().toLowerCase());
  const symbolIndex = header.findIndex(cell => cell === 'symbol');
  const nameIndex = header.findIndex(cell => cell === 'name of company' || cell === 'company name' || cell === 'name');
  if (symbolIndex < 0 || nameIndex < 0) return [];

  const seriesIndex = header.findIndex(cell => cell === 'series');
  const out = [];
  const seen = new Set();
  for (const row of rows.slice(1)) {
    const symbol = normalizeSymbol(row[symbolIndex]).replace(/[^A-Z0-9&.\-]/g, '');
    const name = cleanString(row[nameIndex], 160, '');
    if (!symbol || !name || seen.has(symbol)) continue;
    seen.add(symbol);
    out.push({
      symbol,
      name,
      series: seriesIndex >= 0 ? cleanString(row[seriesIndex], 20, 'EQ') : 'EQ'
    });
  }
  return out;
}

function normalizeEquityName(value) {
  return decodeHtmlEntities(String(value ?? ''))
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/\b(?:limited|ltd|corporation|corp|company|co|inc|plc)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildEquityIndex(rows) {
  const index = new Map();
  for (const row of rows || []) {
    if (!row || !row.symbol || !row.name) continue;
    const key = normalizeEquityName(row.name);
    if (key && !index.has(key)) index.set(key, row);
  }
  for (const [alias, symbol] of Object.entries(EQUITY_ALIASES)) {
    if (index.has(alias)) continue;
    const row = (rows || []).find(item => item.symbol === symbol);
    if (row) index.set(alias, row);
  }
  return index;
}

export function findEquityByName(name, index) {
  const key = normalizeEquityName(name);
  if (!key || !(index instanceof Map)) return null;
  if (index.has(key)) return index.get(key);
  const candidates = [];
  for (const [candidateKey, row] of index) {
    if (candidateKey.startsWith(`${key} `) || key.startsWith(`${candidateKey} `)) {
      candidates.push({ row, distance: Math.abs(candidateKey.length - key.length) });
    }
  }
  candidates.sort((a, b) => a.distance - b.distance);
  return candidates.length ? candidates[0].row : null;
}

export function recommendationUpside(cmp, target) {
  const price = toNumber(cmp);
  const goal = toNumber(target);
  if (!(price > 0) || !(goal > 0)) return null;
  return ((goal - price) / price) * 100;
}

// ---------------------------------------------------------------------------
// IPO Tracker
// ---------------------------------------------------------------------------

const IPO_MONTHS = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
  jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11
};

export function normalizeIpoName(value) {
  return decodeHtmlEntities(String(value ?? ''))
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/\b(ipo|limited|ltd|pvt|private|invit)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function parseIpoInr(value) {
  const text = decodeHtmlEntities(String(value ?? '')).replace(/,/g, '');
  const match = text.match(/-?\d+(?:\.\d+)?/);
  if (!match) return null;
  const number = Number(match[0]);
  return Number.isFinite(number) ? number : null;
}

export function parseIpoCr(value) {
  const text = decodeHtmlEntities(String(value ?? '')).replace(/,/g, '');
  const crore = text.match(/(\d+(?:\.\d+)?)\s*(?:cr|crore)\b/i);
  if (crore) return Number(crore[1]);
  const lakh = text.match(/(\d+(?:\.\d+)?)\s*lakh/i);
  if (lakh) return Number(lakh[1]) / 100;
  const number = text.match(/-?\d+(?:\.\d+)?/);
  if (!number) return null;
  const parsed = Number(number[0]);
  return Number.isFinite(parsed) ? parsed : null;
}

export function parseIpoLongDate(value) {
  const text = String(value ?? '');
  let day = null;
  let monthName = '';
  let year = '';
  const monthFirst = text.match(/([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})/);
  if (monthFirst) {
    monthName = monthFirst[1];
    day = monthFirst[2];
    year = monthFirst[3];
  } else {
    const dayFirst = text.match(/(\d{1,2})[\s-]([A-Za-z]{3,9})[,\s-]+(\d{4})/);
    if (dayFirst) {
      day = dayFirst[1];
      monthName = dayFirst[2];
      year = dayFirst[3];
    }
  }
  const month = IPO_MONTHS[String(monthName).slice(0, 3).toLowerCase()];
  if (month === undefined || !day) return '';
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function parseIpoShortDate(value, reference = new Date()) {
  const text = String(value ?? '');
  const match = text.match(/(\d{1,2})-([A-Za-z]{3})/);
  if (!match) return '';
  const month = IPO_MONTHS[match[2].toLowerCase()];
  if (month === undefined) return '';
  const day = Number(match[1]);
  const refYear = reference.getUTCFullYear();
  for (const year of [refYear, refYear + 1, refYear - 1]) {
    const candidate = Date.UTC(year, month, day);
    const diff = candidate - reference.getTime();
    if (diff > -90 * 86400000 && diff < 300 * 86400000) {
      return new Date(candidate).toISOString().slice(0, 10);
    }
  }
  return new Date(Date.UTC(refYear, month, day)).toISOString().slice(0, 10);
}

export function parseGmpCell(value) {
  const text = decodeHtmlEntities(String(value ?? '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
  const match = text.match(/₹\s*(-?\d+(?:\.\d+)?)\s*\(([-+]?\d+(?:\.\d+)?)%\)/);
  const down = text.match(/([\d.]+)\s*↓/);
  const up = text.match(/([\d.]+)\s*↑/);
  if (!match) return { gmp: null, gmpPct: null, down: null, up: null };
  return {
    gmp: Number(match[1]),
    gmpPct: Number(match[2]),
    down: down ? Number(down[1]) : null,
    up: up ? Number(up[1]) : null
  };
}

export function parseInvestorGainIpoList(html) {
  const tableMatch = String(html ?? '').match(/<table[^>]*id="reportTable"[\s\S]*?<\/table>/i);
  if (!tableMatch) return [];
  const rows = [];
  const trs = tableMatch[0].match(/<tr[^>]*>[\s\S]*?<\/tr>/gi) || [];
  for (const tr of trs) {
    const tds = [...tr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map(match => match[1]);
    if (tds.length < 12) continue;
    const cell = index => tds[index] ?? '';
    const anchor = cell(0).match(/<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
    if (!anchor) continue;
    const name = decodeHtmlEntities(anchor[2].replace(/<[^>]+>/g, '')).trim();
    if (!name) continue;
    const badges = [...cell(0).matchAll(/<span class="badge[^"]*">([\s\S]*?)<\/span>/gi)]
      .map(match => decodeHtmlEntities(match[1].replace(/<[^>]+>/g, '')).trim());
    const statusCode = badges.find(badge => /^[UOCL]$/.test(badge)) || '';
    const segment = badges.find(badge => /sme|mainboard/i.test(badge)) || '';
    const gmp = parseGmpCell(cell(1));
    const rating = (decodeHtmlEntities(cell(2)).match(/🔥/g) || []).length;
    const subText = decodeHtmlEntities(cell(3).replace(/<[^>]+>/g, '')).trim();
    const subMatch = subText.match(/([\d.]+)\s*x/i);
    const priceText = decodeHtmlEntities(cell(4).replace(/<[^>]+>/g, '')).trim();
    const sizeText = decodeHtmlEntities(cell(5).replace(/<[^>]+>/g, '')).trim();
    const lotText = decodeHtmlEntities(cell(6).replace(/<[^>]+>/g, '')).trim();
    const updatedText = decodeHtmlEntities(cell(11).replace(/<[^>]+>/g, '')).trim();
    rows.push({
      name,
      gmpUrl: anchor[1],
      statusCode,
      segment,
      gmp: gmp.gmp,
      gmpPct: gmp.gmpPct,
      gmpDown: gmp.down,
      gmpUp: gmp.up,
      rating,
      subscription: subMatch ? Number(subMatch[1]) : null,
      price: parseIpoInr(priceText) || null,
      issueSizeCr: parseIpoCr(sizeText),
      lotSize: parseIpoInr(lotText),
      openDate: parseIpoShortDate(cell(7)),
      closeDate: parseIpoShortDate(cell(8)),
      boaDate: parseIpoShortDate(cell(9)),
      listingDate: parseIpoShortDate(cell(10)),
      updatedOn: updatedText,
      anchor: /✅/.test(decodeHtmlEntities(cell(12)))
    });
  }
  return rows;
}

export function parseNseIpoIssues(json) {
  const list = Array.isArray(json) ? json : [];
  return list.map(item => {
    if (!item || typeof item !== 'object') return null;
    const priceText = String(item.issuePrice || '').replace(/,/g, '');
    const band = priceText.match(/(\d+(?:\.\d+)?)\s*to\s*(?:Rs\.?\s*)?(\d+(?:\.\d+)?)/i);
    const symbol = normalizeSymbol(item.symbol);
    return {
      name: cleanString(decodeHtmlEntities(item.companyName), 160, 'IPO'),
      symbol,
      series: String(item.series || '').toUpperCase(),
      type: /sme/i.test(String(item.series || '')) ? 'SME' : 'Mainboard',
      openDate: parseIpoLongDate(item.issueStartDate),
      closeDate: parseIpoLongDate(item.issueEndDate),
      priceLow: band ? Number(band[1]) : null,
      priceHigh: band ? Number(band[2]) : null,
      issueSizeShares: parseIpoInr(item.issueSize),
      issueType: cleanString(item.issueType, 80, ''),
      statusText: cleanString(item.status, 40, '')
    };
  }).filter(Boolean);
}

export function parseNseIpoSubscription(json) {
  const rows = Array.isArray(json?.bidDetails) ? json.bidDetails : [];
  const pick = name => rows.find(row => String(row.category || '').trim() === name) || null;
  const times = row => {
    const value = toNumber(row?.noOfTime);
    return value !== null && value >= 0 ? value : null;
  };
  const shareholderRow = rows.find(row => /share\s*holders?/i.test(String(row.category || '')));
  const employeeRow = pick('Employees') || rows.find(row => /^employees?/i.test(String(row.category || '')));
  return {
    qib: times(pick('Qualified Institutional Buyers(QIBs)')),
    nii: times(pick('Non Institutional Investors')),
    retail: times(pick('Retail Individual Investors(RIIs)')),
    employee: times(employeeRow),
    shareholder: times(shareholderRow),
    total: times(pick('Total'))
  };
}

export function parseGmpHistory(html) {
  const rows = [];
  const seen = new Set();
  const trs = String(html ?? '').match(/<tr[^>]*>[\s\S]*?<\/tr>/gi) || [];
  for (const tr of trs) {
    const tds = [...tr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)]
      .map(match => decodeHtmlEntities(match[1].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim());
    if (tds.length < 3) continue;
    const time = tds.find(cell => /\d{1,2}:\d{2}/.test(cell));
    const gmpCell = tds.find(cell => /₹/.test(cell) && /\d/.test(cell));
    if (!time || !gmpCell) continue;
    const gmp = parseIpoInr(gmpCell);
    if (gmp === null || seen.has(`${time}|${gmp}`)) continue;
    seen.add(`${time}|${gmp}`);
    const trendText = tds[tds.length - 1] || '';
    rows.push({
      gmp,
      time,
      trend: /up/i.test(trendText) ? 'Up' : /down/i.test(trendText) ? 'Down' : 'Stable'
    });
  }
  return rows.slice(0, 40);
}

function htmlTableRows(html) {
  const tables = String(html ?? '').match(/<table[^>]*>[\s\S]*?<\/table>/gi) || [];
  const rows = [];
  for (const table of tables) {
    const trs = table.match(/<tr[^>]*>[\s\S]*?<\/tr>/gi) || [];
    for (const tr of trs) {
      const cells = [...tr.matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)]
        .map(match => decodeHtmlEntities(match[1].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim());
      if (cells.length) rows.push(cells);
    }
  }
  return rows;
}

export function parseChittorgarhIpoDetail(html) {
  const source = String(html ?? '');
  const plain = decodeHtmlEntities(
    source.replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
  ).replace(/\s+/g, ' ');
  const rows = htmlTableRows(source);
  const rowFor = label => rows.find(row => row[0] && row[0].toLowerCase().startsWith(label.toLowerCase()));
  const grab = regex => {
    const match = plain.match(regex);
    return match ? match[1].trim() : '';
  };

  const bandRow = rowFor('Price Band');
  const bandMatch = bandRow ? bandRow.join(' ').match(/(\d[\d,.]*)\s*to\s*₹?\s*(\d[\d,.]*)/) : null;
  const lotRow = rowFor('Lot Size');
  const issueRow = rowFor('Total Issue Size');
  const freshRow = rowFor('Fresh Issue');
  const ofsRow = rowFor('Offer for Sale');
  const openClose = grab(/IPO Open\s+([A-Za-z]{3},?\s+\d{1,2},?\s+\d{4})\s+IPO Close\s+([A-Za-z]{3},?\s+\d{1,2},?\s+\d{4})/);
  const openMatch = plain.match(/IPO Open\s+(?:[A-Za-z]{3},?\s+)?([A-Za-z]{3}\s+\d{1,2},\s+\d{4})/);
  const closeMatch = plain.match(/IPO Close\s+(?:[A-Za-z]{3},?\s+)?([A-Za-z]{3}\s+\d{1,2},\s+\d{4})/);
  const listingMatch = plain.match(/Listing Date\s+(?:[A-Za-z]{3},?\s+)?([A-Za-z]{3}\s+\d{1,2},\s+\d{4})/);
  const marketCapMatch = plain.match(/Market Cap[^₹]*₹\s*([\d,.]+)\s*Cr/i);
  const titleMatch = source.match(/<title>\s*(.+?)\s*<\/title>/i);
  const companyName = titleMatch
    ? decodeHtmlEntities(titleMatch[1]).replace(/\s+IPO.*$/i, '').trim()
    : '';
  const registrar = grab(/IPO Registrar\s+(.+?)\s+(?:\d{2,}|Visit Website)/);
  const leadManagers = grab(/IPO Lead Manager\(s\)\s+(.+?)\s+Lead Manager Reports/);
  const promoters = grab(/Company Promoters:\s*(.+?)\.\s/);

  const cleanText = value => decodeHtmlEntities(String(value || '').replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .replace(/\s+([.,;:!?])/g, '$1')
    .trim();
  const textFromHtml = (fragment, separator = ' ') => [...String(fragment || '')
    .matchAll(/<(p|li)[^>]*>([\s\S]*?)<\/\1>/gi)]
    .map(match => cleanText(match[2]))
    .filter(Boolean)
    .join(separator);

  // Chittorgarh renders the company profile in a React card. Take the section
  // between the "About ..." heading and the next heading, then keep its
  // paragraphs and list items.
  let aboutBusiness = '';
  const aboutIndex = source.search(/id="about-company-section"/i);
  if (aboutIndex >= 0) {
    const after = source.slice(aboutIndex);
    const firstHeading = after.search(/<h2/i);
    const nextHeading = firstHeading >= 0 ? after.slice(firstHeading + 4).search(/<h2/i) : -1;
    const scoped = nextHeading >= 0
      ? after.slice(0, firstHeading + 4 + nextHeading)
      : after.slice(0, 30000);
    aboutBusiness = textFromHtml(scoped);
  }
  const business = aboutBusiness
    || grab(/Business Model\s+(.+?)\s+(?:Objects of the Issue|Key Performance|IPO Details)/);

  const objectiveTable = (source.match(/<table[^>]*id=['"]ObjectiveIssue['"][\s\S]*?<\/table>/i) || [])[0] || '';
  const objectiveRows = [...objectiveTable.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)]
    .map(row => [...row[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)]
      .map(cell => cleanText(cell[1])))
    .filter(cells => cells.length >= 3 && cells[1] && !/^(#|Issue Objects|Total)$/i.test(cells[1]));
  const objectiveIntro = (source.match(/id="ipo-objectives-section"[^>]*>\s*<p[^>]*>([\s\S]*?)<\/p>/i) || [])[1];
  const objectiveLines = objectiveRows.map(cells => {
    const amount = cells[2] ? parseIpoCr(cells[2]) : null;
    return amount === null ? cells[1] : `${cells[1]} — ₹${amount} Cr`;
  });
  const objects = [objectiveIntro ? cleanText(objectiveIntro) : '', ...objectiveLines]
    .filter(Boolean).join('\n')
    || grab(/Objects of the Issue\s+(.+?)\s+Key Performance Indicator/);
  const shareholdingMatch = plain.match(/Promoter and Promoter Group\s+([\d.]+%)\s+([\d.]+%)\s+Public\s+([\d.]+%)/);
  const issueType = grab(/Issue Type\s+(\w+)/);
  const saleType = grab(/Sale Type\s+(.+?)\s+Issue Type/);
  const listingAt = grab(/Listing At\s+([A-Za-z ]+?)\s+\|/);

  const financialRow = rows.find(row => row[0] === 'Period Ended');
  const financials = [];
  if (financialRow) {
    const periods = financialRow.slice(1).filter(Boolean);
    const get = label => (rows.find(row => row[0] === label) || []).slice(1);
    const income = get('Total Income');
    const profit = get('Profit After Tax');
    const ebitda = get('EBITDA');
    const assets = get('Assets');
    const netWorth = get('NET Worth');
    const borrowings = get('Total Borrowing');
    periods.forEach((period, index) => {
      financials.push({
        period,
        revenue: parseIpoCr(income[index]),
        pat: parseIpoCr(profit[index]),
        ebitda: parseIpoCr(ebitda[index]),
        assets: parseIpoCr(assets[index]),
        netWorth: parseIpoCr(netWorth[index]),
        borrowings: parseIpoCr(borrowings[index])
      });
    });
  }

  const peers = [];
  const peerHeader = rows.find(row => row[0] === 'Company' && row.some(cell => /PE Ratio/i.test(cell)));
  if (peerHeader) {
    const start = rows.indexOf(peerHeader);
    for (const row of rows.slice(start + 1)) {
      if (!row[0] || row[0] === 'Company' || row[0] === '#') break;
      if (!row[3] && !row[4]) continue;
      peers.push({
        name: row[0],
        issueType: row[1] || '',
        issueSize: row[2] || '',
        issuePrice: parseIpoInr(row[3]),
        pe: parseIpoInr(row[4]),
        listingGainPct: row[6] ? parseIpoInr(row[6]) : null
      });
    }
  }

  return {
    companyName,
    priceLow: bandMatch ? Number(bandMatch[1].replace(/,/g, '')) : null,
    priceHigh: bandMatch ? Number(bandMatch[2].replace(/,/g, '')) : null,
    lotSize: lotRow ? parseIpoInr(lotRow[1]) : null,
    openDate: openMatch ? parseIpoLongDate(openMatch[1]) : '',
    closeDate: closeMatch ? parseIpoLongDate(closeMatch[1]) : '',
    listingDate: listingMatch ? parseIpoLongDate(listingMatch[1]) : '',
    issueSizeCr: issueRow ? parseIpoCr(issueRow[1]) : null,
    freshIssueCr: freshRow ? parseIpoCr(freshRow[1]) : null,
    ofsCr: ofsRow ? parseIpoCr(ofsRow[1]) : null,
    marketCapCr: marketCapMatch ? Number(marketCapMatch[1].replace(/,/g, '')) : null,
    registrar,
    leadManagers,
    promoters,
    businessOverview: business,
    objectives: objects,
    issueType,
    saleType,
    listingAt,
    shareholding: shareholdingMatch
      ? { promoterPre: shareholdingMatch[1], promoterPost: shareholdingMatch[2], publicPost: shareholdingMatch[3] }
      : null,
    financials,
    peers
  };
}

export function estimateIpoListing(priceHigh, gmp) {
  const price = toNumber(priceHigh);
  const premium = toNumber(gmp);
  if (!(price > 0) || premium === null) return { price: null, gainPct: null };
  const listing = price + premium;
  return { price: listing, gainPct: (premium / price) * 100 };
}

export function classifyIpoStatus(ipo, todayIso) {
  const open = ipo?.openDate || '';
  const close = ipo?.closeDate || '';
  const today = todayIso || todayIST();
  if (open && today < open) return 'upcoming';
  if (open && close && today >= open && today <= close) return 'open';
  if (close && today > close) return ipo?.listingDate && today >= ipo.listingDate ? 'listed' : 'closed';
  if (ipo?.statusCode === 'U') return 'upcoming';
  if (ipo?.statusCode === 'O') return 'open';
  if (ipo?.statusCode === 'L') return 'listed';
  if (ipo?.statusCode === 'C') return 'closed';
  return open ? 'upcoming' : 'unknown';
}

export function mergeIpoSources(primary, secondary, { prefer = [] } = {}) {
  const merged = { ...(secondary || {}), ...(primary || {}) };
  const list = secondary || {};
  for (const [key, value] of Object.entries(list)) {
    const mine = merged[key];
    const empty = mine === null || mine === undefined || mine === '' || (Array.isArray(mine) && !mine.length);
    if (empty && value !== null && value !== undefined) merged[key] = value;
  }
  for (const key of prefer) {
    if (primary?.[key] !== null && primary?.[key] !== undefined && primary?.[key] !== '') merged[key] = primary[key];
  }
  return merged;
}

export function scoreIpo(input = {}) {
  const categories = [];
  const reason = (type, text) => ({ type, text });

  const add = (key, label, max, ratio, reasons = []) => {
    const available = ratio !== null && Number.isFinite(ratio);
    const score = available ? Math.round(Math.max(0, Math.min(1, ratio)) * max * 10) / 10 : null;
    categories.push({ key, label, max, score, available, reasons });
  };

  const periodTime = text => {
    const match = String(text || '').match(/(\d{1,2})?\s*([A-Za-z]{3,9})\s+(\d{4})/);
    if (!match) return 0;
    const month = IPO_MONTHS[match[2].slice(0, 3).toLowerCase()];
    return month === undefined ? 0 : Date.UTC(Number(match[3]), month, Number(match[1] || 1));
  };
  const allFinancials = (Array.isArray(input.financials) ? input.financials : [])
    .filter(item => item && (toNumber(item.revenue) !== null || toNumber(item.pat) !== null))
    .slice()
    .sort((a, b) => periodTime(a.period) - periodTime(b.period));
  const annualFinancials = allFinancials.filter(item => /mar/i.test(String(item.period || '')));
  const financials = annualFinancials.length >= 2 ? annualFinancials : allFinancials;
  const latest = financials[financials.length - 1] || null;
  const previous = financials[financials.length - 2] || null;
  const latestRevenue = toNumber(latest?.revenue);
  const previousRevenue = toNumber(previous?.revenue);
  const latestPat = toNumber(latest?.pat);
  const previousPat = toNumber(previous?.pat);
  const revenueGrowth = latestRevenue > 0 && previousRevenue > 0
    ? ((latestRevenue - previousRevenue) / previousRevenue) * 100
    : null;
  const profitGrowth = latestPat !== null && previousPat !== null && previousPat !== 0
    ? ((latestPat - previousPat) / Math.abs(previousPat)) * 100
    : null;
  const patMargin = latestRevenue > 0 && latestPat !== null ? (latestPat / latestRevenue) * 100 : null;
  const debtToEquity = input.borrowings > 0 && input.netWorth > 0 ? input.borrowings / input.netWorth : null;

  const finReasons = [];
  let finPoints = 0;
  let finMax = 0;
  if (revenueGrowth !== null) {
    finMax += 35;
    finPoints += revenueGrowth >= 25 ? 35 : revenueGrowth >= 10 ? 26 : revenueGrowth >= 0 ? 17 : 6;
    finReasons.push(reason(revenueGrowth >= 10 ? 'positive' : revenueGrowth < 0 ? 'negative' : 'neutral',
      `Revenue ${revenueGrowth >= 0 ? 'grew' : 'fell'} ${Math.abs(revenueGrowth).toFixed(1)}% year on year`));
  }
  if (profitGrowth !== null) {
    finMax += 35;
    finPoints += profitGrowth >= 25 ? 35 : profitGrowth >= 10 ? 26 : profitGrowth >= 0 ? 17 : 6;
    finReasons.push(reason(profitGrowth >= 10 ? 'positive' : profitGrowth < 0 ? 'negative' : 'neutral',
      `Profit ${profitGrowth >= 0 ? 'grew' : 'fell'} ${Math.abs(profitGrowth).toFixed(1)}% year on year`));
  }
  if (patMargin !== null) {
    finMax += 20;
    finPoints += patMargin >= 15 ? 20 : patMargin >= 8 ? 14 : patMargin >= 0 ? 8 : 2;
    finReasons.push(reason(patMargin >= 8 ? 'positive' : patMargin < 0 ? 'negative' : 'neutral',
      `Net profit margin ${patMargin.toFixed(1)}%`));
  }
  if (debtToEquity !== null) {
    finMax += 10;
    finPoints += debtToEquity <= 0.3 ? 10 : debtToEquity <= 1 ? 7 : debtToEquity <= 2 ? 4 : 1;
    finReasons.push(reason(debtToEquity <= 1 ? 'positive' : 'negative',
      `Borrowings are ${debtToEquity.toFixed(2)}× net worth`));
  }
  add('financial', 'Financial performance', 25, finMax ? finPoints / finMax : null, finReasons);

  // Fundamentals
  const fundReasons = [];
  let fundPoints = 0;
  let fundMax = 0;
  if (latest) {
    fundMax += 40;
    fundPoints += latestPat > 0 ? 40 : latestPat === 0 ? 12 : 0;
    fundReasons.push(reason(latestPat > 0 ? 'positive' : 'negative',
      latestPat > 0 ? 'Company is profitable' : latestPat === 0 ? 'Company is at break-even' : 'Company reported a loss'));
  }
  if (debtToEquity !== null) {
    fundMax += 25;
    fundPoints += debtToEquity <= 0.5 ? 25 : debtToEquity <= 1.5 ? 16 : 6;
  }
  if (input.netWorth > 0) {
    fundMax += 20;
    fundPoints += 20;
    fundReasons.push(reason('positive', 'Positive net worth'));
  }
  if (input.establishedYear) {
    const age = new Date().getFullYear() - Number(input.establishedYear);
    if (age > 0) {
      fundMax += 15;
      fundPoints += age >= 10 ? 15 : age >= 5 ? 10 : 5;
    }
  }
  add('fundamentals', 'Company fundamentals', 20, fundMax ? fundPoints / fundMax : null, fundReasons);

  // Valuation
  const pe = toNumber(input.peRatio);
  const peerPe = toNumber(input.peerMedianPe);
  let valuationRatio = null;
  const valReasons = [];
  if (pe > 0 && peerPe > 0) {
    valuationRatio = pe <= peerPe * 0.7 ? 1 : pe <= peerPe ? 0.75 : pe <= peerPe * 1.4 ? 0.45 : 0.15;
    valReasons.push(reason(pe <= peerPe ? 'positive' : 'negative',
      `P/E ${pe.toFixed(1)}× vs peer median ${peerPe.toFixed(1)}×`));
  } else if (pe > 0) {
    valuationRatio = 0.5;
    valReasons.push(reason('neutral', `P/E ${pe.toFixed(1)}× (no peer comparison available)`));
  }
  add('valuation', 'Valuation', 20, valuationRatio, valReasons);

  // Industry outlook: peer listing momentum when available.
  const peerGains = (Array.isArray(input.peers) ? input.peers : [])
    .map(peer => toNumber(peer.listingGainPct)).filter(value => value !== null);
  let industryRatio = null;
  const indReasons = [];
  if (peerGains.length) {
    const median = peerGains.slice().sort((a, b) => a - b)[Math.floor(peerGains.length / 2)];
    industryRatio = median >= 25 ? 1 : median >= 10 ? 0.75 : median >= 0 ? 0.5 : 0.25;
    indReasons.push(reason(median >= 10 ? 'positive' : median < 0 ? 'negative' : 'neutral',
      `Peer median listing gain ${median.toFixed(1)}% (${peerGains.length} peers)`));
  }
  add('industry', 'Industry outlook', 10, industryRatio, indReasons);

  // Subscription demand
  const totalSub = toNumber(input.subscription?.total);
  const qibSub = toNumber(input.subscription?.qib);
  let subRatio = null;
  const subReasons = [];
  if (totalSub !== null) {
    subRatio = totalSub >= 25 ? 1 : totalSub >= 10 ? 0.8 : totalSub >= 3 ? 0.6 : totalSub >= 1 ? 0.4 : 0.2;
    subReasons.push(reason(totalSub >= 1 ? 'positive' : 'negative', `Overall subscription ${totalSub.toFixed(2)}×`));
  }
  if (qibSub !== null && totalSub !== null) {
    subRatio = Math.min(1, (subRatio + (qibSub >= 1 ? 0.9 : qibSub >= 0.3 ? 0.6 : 0.3)) / 2);
    subReasons.push(reason(qibSub >= 1 ? 'positive' : 'neutral', `QIB ${qibSub.toFixed(2)}×`));
  }
  add('subscription', 'Subscription demand', 10, subRatio, subReasons);

  // GMP trend
  const gmpPct = toNumber(input.gmpPct);
  const gmpTrend = String(input.gmpTrend || '').toLowerCase();
  let gmpRatio = null;
  const gmpReasons = [];
  if (gmpPct !== null) {
    let base = gmpPct >= 25 ? 0.9 : gmpPct >= 10 ? 0.7 : gmpPct >= 0 ? 0.5 : 0.2;
    if (gmpTrend.includes('up') || gmpTrend.includes('increas')) base = Math.min(1, base + 0.1);
    if (gmpTrend.includes('down') || gmpTrend.includes('decreas')) base = Math.max(0, base - 0.15);
    gmpRatio = base;
    gmpReasons.push(reason(gmpPct >= 0 ? 'positive' : 'negative', `GMP ${gmpPct.toFixed(1)}% (${gmpTrend || 'trend n/a'})`));
  }
  add('gmp', 'GMP trend', 10, gmpRatio, gmpReasons);

  // Promoter / management
  const promoterReasons = [];
  let promoterPoints = 0;
  let promoterMax = 0;
  if (input.promoters) {
    promoterMax += 3;
    promoterPoints += 3;
    promoterReasons.push(reason('positive', 'Promoter details published'));
  }
  if (Array.isArray(input.leadManagers) ? input.leadManagers.length : input.leadManagers) {
    promoterMax += 2;
    promoterPoints += 2;
    promoterReasons.push(reason('positive', 'Lead managers identified'));
  }
  add('promoter', 'Promoter & management', 5, promoterMax ? promoterPoints / promoterMax : null, promoterReasons);

  const availableMax = categories.filter(cat => cat.available).reduce((sum, cat) => sum + cat.max, 0);
  const earned = categories.filter(cat => cat.available).reduce((sum, cat) => sum + cat.score, 0);
  const confidence = availableMax / 100;
  const score = availableMax >= 30 ? Math.round((earned / availableMax) * 100) : null;

  const hasCore = ['financial', 'fundamentals', 'valuation'].some(key =>
    categories.find(cat => cat.key === key)?.available);
  const hasFinancials = categories.find(cat => cat.key === 'financial')?.available === true;
  const thresholds = { ...IPO_SCORE_THRESHOLDS, ...(input.thresholds || {}) };
  let verdict = score === null
    ? 'NEUTRAL'
    : score >= thresholds.apply
      ? 'APPLY'
      : score >= thresholds.neutral ? 'NEUTRAL' : 'AVOID';
  // An APPLY verdict needs actual financial statements and most of the score
  // weight. Otherwise a single strong ratio could look like a full analysis.
  if (verdict === 'APPLY' && (!hasFinancials || confidence < thresholds.minConfidenceForApply)) verdict = 'NEUTRAL';

  const positives = categories.flatMap(cat => cat.reasons.filter(item => item.type === 'positive').map(item => item.text));
  const negatives = categories.flatMap(cat => cat.reasons.filter(item => item.type === 'negative').map(item => item.text));
  const risks = [];
  if (!hasCore) risks.push('No financial, fundamental or valuation data, so the verdict is low confidence.');
  if (!hasFinancials) risks.push('Financial statements are missing, so an APPLY verdict is blocked.');
  if (!categories.find(cat => cat.key === 'valuation')?.available) risks.push('Valuation could not be compared with listed peers.');
  if (!categories.find(cat => cat.key === 'industry')?.available) risks.push('Industry outlook is not scored (no peer data).');
  if (input.gmpOnly) risks.push('GMP is speculative and is not a guarantee of listing gains.');

  return {
    score,
    verdict,
    confidence: Math.round(confidence * 100) / 100,
    lowConfidence: confidence < 0.6,
    categories,
    positives: [...new Set(positives)],
    negatives: [...new Set(negatives)],
    risks: [...new Set(risks)]
  };
}
