import {
  NSE_LIVE_URL,
  NSE_BHAVCOPY_URL,
  STORAGE_KEY,
  LEGACY_STORAGE_KEY,
  SCHEMA_VERSION,
  NSE_MASTER,
  NIFTY50_FALLBACK,
  normalizeSymbol,
  escapeHtml,
  toNumber,
  formatINR,
  formatPct,
  formatVolume,
  formatDateDDMMYYYY,
  formatAnalystUpdated,
  todayIST,
  nowISTString,
  getMarketStatus,
  recentTradingDates,
  searchStocks,
  masterFor,
  parseRpcText,
  readToolResult,
  extractQuoteFromResult,
  sanitizeStock,
  validateBackup,
  mergeStocks,
  parseCsv,
  csvRowsToStocks,
  stocksToCsv,
  calculateMetrics,
  computeNiftyMetrics,
  recommendationUpside,
  stockAnalysisForecastUrl,
  classifyIpoStatus,
  IPO_SCORE_THRESHOLDS
} from './lib.js';

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

const defaultPortfolio = [
  { id: '1', symbol: 'RELIANCE', name: 'Reliance Industries Limited', isin: 'INE002A01018', series: 'EQ', sector: 'Energy', dateAdded: '2026-02-01', addedPrice: 1290, cmp: null, quantity: 25, purchasePrice: 1280, ratingST: 'B', ratingLT: 'B', isFavorite: true, notes: 'Core long-term energy & retail compounder' },
  { id: '2', symbol: 'TCS', name: 'Tata Consultancy Services Limited', isin: 'INE467B01029', series: 'EQ', sector: 'Technology', dateAdded: '2026-02-10', addedPrice: 2750, cmp: null, quantity: 15, purchasePrice: 2700, ratingST: 'B', ratingLT: 'B', isFavorite: true, notes: 'Dividend & IT services leader' },
  { id: '3', symbol: 'INFY', name: 'Infosys Limited', isin: 'INE009A01021', series: 'EQ', sector: 'Technology', dateAdded: '2026-03-01', addedPrice: 1240, cmp: null, quantity: 20, purchasePrice: 1225, ratingST: 'B', ratingLT: 'B', isFavorite: false, notes: 'Large-cap IT services compounder' }
];

const prefersDark = typeof window !== 'undefined' && window.matchMedia
  ? window.matchMedia('(prefers-color-scheme: dark)').matches
  : false;

let appState = {
  schemaVersion: SCHEMA_VERSION,
  stocks: [],
  filter: 'all',
  searchQuery: '',
  sortField: 'fav_first',
  viewMode: 'tiles',
  theme: prefersDark ? 'dark' : 'light',
  lastUpdated: null,
  settings: {
    dataSourceMode: 'nse_mcp',
    mcpLiveUrl: NSE_LIVE_URL,
    mcpBhavcopyUrl: NSE_BHAVCOPY_URL,
    proxyMode: window.location.protocol.startsWith('http') ? 'same_origin' : 'direct',
    apiBaseUrl: ''
  }
};

const mcpState = {
  initialized: new Set(),
  ready: new Map(),
  tools: new Map(),
  sessions: new Map(),
  cache: new Map(),
  logs: []
};

const NIFTY_CACHE_KEY = 'nse_nifty_cache_v1';
const NIFTY_QUOTE_FRESH_MS = 3 * 60 * 1000;
const NIFTY_ANALYST_FRESH_MS = 4 * 60 * 60 * 1000;
let activeView = 'watchlist';

const niftyState = {
  constituents: NIFTY50_FALLBACK.map(item => ({ ...item })),
  quotes: {},
  analysts: {},
  viewMode: 'tiles',
  quotesFetchedAt: null,
  analystsFetchedAt: null,
  quotesSource: '',
  analystsSource: '',
  quotesWarnings: [],
  analystsWarnings: [],
  quotesError: null,
  analystsError: null,
  loadingQuotes: false,
  loadingAnalysts: false,
  quotesFallbackProgress: null,
  loadPromise: null,
  lastLoadAt: 0,
  filters: {
    search: '',
    sector: 'all',
    rating: 'all',
    below: 'all',
    upside: 'all',
    sort: 'symbol_asc'
  }
};

const CORE_QUOTE_TTL_MS = 60_000;
const REQUEST_TIMEOUT_MS = 20_000;

const RECS_CACHE_KEY = 'nse_recs_cache_v1';
const RECS_FRESH_MS = 5 * 60 * 1000;
const recsState = {
  items: [],
  sources: null,
  fetchedAt: null,
  loading: false,
  error: null,
  notes: [],
  liveQuotes: 0,
  lastLoadAt: 0,
  viewMode: 'tiles',
  loadPromise: null,
  filters: {
    search: '',
    broker: 'all',
    rating: 'all',
    source: 'all',
    universe: 'all',
    upside: 'all',
    sort: 'date_desc'
  }
};

let currentInspectedSymbol = null;
let detailRequestToken = 0;
let quotaWarningShown = false;

const $ = id => document.getElementById(id);
const $$ = selector => [...document.querySelectorAll(selector)];

// ---------------------------------------------------------------------------
// Storage
// ---------------------------------------------------------------------------

function seedDefaults() {
  appState.stocks = defaultPortfolio.map((stock, index) => sanitizeStock(stock, index)).filter(Boolean);
}

function loadState() {
  let raw = null;
  let migrated = false;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      raw = localStorage.getItem(LEGACY_STORAGE_KEY);
      migrated = Boolean(raw);
    }
  } catch {
    raw = null;
  }

  if (!raw) {
    seedDefaults();
    saveState();
    return;
  }

  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') throw new Error('Invalid state');

    appState.filter = ['all', 'gainers', 'losers', 'unchanged'].includes(parsed.filter) ? parsed.filter : 'all';
    appState.searchQuery = typeof parsed.searchQuery === 'string' ? parsed.searchQuery.slice(0, 100) : '';
    appState.sortField = ['fav_first', 'name_asc', 'pct_desc', 'pct_asc', 'cmp_desc', 'pl_desc'].includes(parsed.sortField) ? parsed.sortField : 'fav_first';
    appState.viewMode = ['tiles', 'table', 'cards'].includes(parsed.viewMode) ? parsed.viewMode : 'tiles';
    appState.theme = parsed.theme === 'dark' || parsed.theme === 'light' ? parsed.theme : appState.theme;
    appState.lastUpdated = typeof parsed.lastUpdated === 'string' ? parsed.lastUpdated : null;

    if (parsed.settings && typeof parsed.settings === 'object') {
      const saved = parsed.settings;
      appState.settings.dataSourceMode = saved.dataSourceMode === 'manual' ? 'manual' : 'nse_mcp';
      appState.settings.mcpLiveUrl = typeof saved.mcpLiveUrl === 'string' && saved.mcpLiveUrl.startsWith('https://') ? saved.mcpLiveUrl : NSE_LIVE_URL;
      appState.settings.mcpBhavcopyUrl = typeof saved.mcpBhavcopyUrl === 'string' && saved.mcpBhavcopyUrl.startsWith('https://') ? saved.mcpBhavcopyUrl : NSE_BHAVCOPY_URL;
      appState.settings.proxyMode = ['same_origin', 'custom', 'direct'].includes(saved.proxyMode)
        ? saved.proxyMode
        : (window.location.protocol.startsWith('http') ? 'same_origin' : 'direct');
      appState.settings.apiBaseUrl = typeof saved.apiBaseUrl === 'string' ? saved.apiBaseUrl : '';
    }

    if (Array.isArray(parsed.stocks)) {
      appState.stocks = parsed.stocks.map((stock, index) => sanitizeStock(stock, index)).filter(Boolean);
    } else {
      seedDefaults();
    }
    if (migrated) saveState();
  } catch (error) {
    console.warn('Could not load saved state:', error);
    const backupKey = `${STORAGE_KEY}_corrupt_${Date.now()}`;
    try { localStorage.setItem(backupKey, raw); } catch { /* ignore */ }
    seedDefaults();
    saveState();
    setTimeout(() => showToast('Saved data was unreadable. A backup copy was kept in this browser.', 'warning'), 0);
  }
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(appState));
  } catch (error) {
    if (!quotaWarningShown) {
      quotaWarningShown = true;
      showToast('Could not save data (browser storage is full or blocked).', 'error');
    }
    console.warn('Could not save state:', error);
  }
}

// ---------------------------------------------------------------------------
// MCP client
// ---------------------------------------------------------------------------

function mcpLog(message) {
  const line = `[${nowISTString()}] ${message}`;
  mcpState.logs.push(line);
  if (mcpState.logs.length > 60) mcpState.logs.shift();
  const logEl = $('mcpDiagnosticLog');
  if (logEl) {
    logEl.textContent = mcpState.logs.join('\n');
    logEl.scrollTop = logEl.scrollHeight;
  }
}

function resetMcpConnection() {
  mcpState.initialized.clear();
  mcpState.ready.clear();
  mcpState.tools.clear();
  mcpState.sessions.clear();
  mcpState.cache.clear();
}

// GitHub Pages, Netlify, Vercel and similar static hosts cannot run server.mjs,
// so /mcp/live returns an HTML 404/405 instead of an MCP response.
function isStaticHosting() {
  if (!window.location.protocol.startsWith('http')) return false;
  const host = window.location.hostname.toLowerCase();
  if (host === 'localhost' || host === '127.0.0.1' || host === '[::1]') return false;
  return /\.(github\.io|netlify\.app|vercel\.app|pages\.dev|web\.app|firebaseapp\.com|surge\.sh)$/.test(host);
}

// Static hosts cannot run server.mjs. The GitHub Actions workflow publishes
// JSON snapshots under /data, which the hosted app reads instead of /api/*.
const staticSnapshotCache = new Map();

function fetchStaticSnapshot(file, force = false) {
  if (force) staticSnapshotCache.delete(file);
  if (!staticSnapshotCache.has(file)) {
    const url = new URL(`./data/${file}`, window.location.href);
    url.searchParams.set('v', String(Math.floor(Date.now() / 60000)));
    const promise = fetch(url.href, { cache: 'no-store' })
      .then(response => {
        if (!response.ok) throw new Error(`snapshot HTTP ${response.status}`);
        return response.json();
      });
    staticSnapshotCache.set(file, promise);
  }
  return staticSnapshotCache.get(file);
}

async function fetchNiftySnapshot(path, force = false) {
  const data = await fetchStaticSnapshot('nifty.json', force);
  if (path === 'constituents') return data?.constituents || { constituents: [] };
  if (path === 'quotes') return data?.quotes || { quotes: {} };
  if (path === 'analysts') return data?.analysts || { analysts: {} };
  return data;
}

function useStaticQuotes(settings) {
  return isStaticHosting() && settings.proxyMode !== 'custom';
}

function resolveEndpoint(kind, settings) {
  const target = kind === 'live'
    ? (settings.mcpLiveUrl || NSE_LIVE_URL)
    : (settings.mcpBhavcopyUrl || NSE_BHAVCOPY_URL);

  let mode = settings.proxyMode || 'same_origin';
  if (mode === 'custom' && !settings.apiBaseUrl) mode = 'same_origin';

  if (mode === 'direct') {
    return { kind, target, url: target, mode: 'direct' };
  }

  if (mode === 'custom') {
    const base = String(settings.apiBaseUrl || '').trim().replace(/\/+$/, '');
    if (!base) return { kind, target, url: target, mode: 'direct' };
    const hasQuery = base.includes('?');
    return {
      kind,
      target,
      url: `${base}${hasQuery ? '&' : '?'}url=${encodeURIComponent(target)}`,
      mode: 'custom'
    };
  }

  // Same-origin mode: server.mjs exposes /mcp/live and /mcp/bhavcopy.
  if (window.location.protocol === 'http:' || window.location.protocol === 'https:') {
    return {
      kind,
      target,
      url: `${window.location.origin}/mcp/${kind}`,
      mode: 'same_origin'
    };
  }

  return { kind, target, url: target, mode: 'direct' };
}

function endpointLabel(info) {
  if (info.mode === 'same_origin') return 'local proxy';
  if (info.mode === 'custom') return 'custom proxy';
  return 'direct';
}

async function rpcRequest(info, body, { timeout = REQUEST_TIMEOUT_MS } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  const headers = {
    'Content-Type': 'application/json',
    'Accept': 'application/json, text/event-stream'
  };
  const sessionId = mcpState.sessions.get(info.target);
  if (sessionId) headers['mcp-session-id'] = sessionId;

  mcpLog(`POST ${body.method} → ${info.kind} (${endpointLabel(info)})`);
  const started = Date.now();
  try {
    const response = await fetch(info.url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
      cache: 'no-store'
    });
    const responseSession = response.headers.get('mcp-session-id');
    if (responseSession) {
      mcpState.sessions.set(info.target, responseSession);
      mcpLog(`Session acquired: ${responseSession.slice(0, 12)}…`);
    }

    const text = await response.text();
    if (!response.ok) {
      const looksHtml = /^\s*</.test(text);
      const detail = looksHtml ? '' : text.replace(/\s+/g, ' ').slice(0, 220);
      if (info.mode === 'same_origin' && (response.status === 404 || response.status === 405)) {
        throw new Error(
          `HTTP ${response.status} — /mcp/${info.kind} is not available on this host. ` +
          'Static hosting (e.g. GitHub Pages) cannot run server.mjs; add a Custom Worker proxy in Settings.'
        );
      }
      throw new Error(`HTTP ${response.status}${detail ? `: ${detail}` : ''}`);
    }
    const parsed = parseRpcText(text);
    if (parsed === null) throw new Error('Empty or invalid MCP response');
    mcpLog(`OK ${body.method} (${text.length} bytes, ${Date.now() - started} ms)`);
    return parsed;
  } catch (error) {
    if (error.name === 'AbortError') {
      throw new Error(`Timed out after ${Math.round(timeout / 1000)}s`);
    }
    mcpLog(`FAILED ${body.method}: ${error.message}`);
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

async function rpcNotify(info, body, { timeout = REQUEST_TIMEOUT_MS } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  const headers = {
    'Content-Type': 'application/json',
    'Accept': 'application/json, text/event-stream'
  };
  const sessionId = mcpState.sessions.get(info.target);
  if (sessionId) headers['mcp-session-id'] = sessionId;
  try {
    await fetch(info.url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
      cache: 'no-store'
    });
  } catch {
    // Notifications are best-effort.
  } finally {
    clearTimeout(timer);
  }
}

async function initializeEndpoint(info) {
  const key = info.target;
  if (!mcpState.initialized.has(key)) {
    const init = await rpcRequest(info, {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: { name: 'NSEStockTrackerPWA', version: '3.1.0' }
      }
    });
    if (init?.error) throw new Error(init.error.message || 'MCP initialize failed');
    mcpState.initialized.add(key);
    await rpcNotify(info, { jsonrpc: '2.0', method: 'notifications/initialized' });
  }

  if (!mcpState.tools.has(key)) {
    try {
      const listed = await rpcRequest(info, { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} });
      const tools = listed?.result?.tools;
      mcpState.tools.set(key, Array.isArray(tools) ? tools : []);
      if (Array.isArray(tools) && tools.length) {
        mcpLog(`Discovered ${tools.length} tools: ${tools.map(tool => tool.name).slice(0, 20).join(', ')}`);
      } else {
        mcpLog('tools/list returned no tools; trying known tool names.');
      }
    } catch (error) {
      mcpLog(`tools/list failed: ${error.message}`);
      mcpState.tools.set(key, []);
    }
  }
  return mcpState.tools.get(key) || [];
}

// Several stocks are refreshed in parallel. Share one initialize/tools/list
// per endpoint so concurrent callers never create duplicate MCP sessions.
function ensureEndpoint(info) {
  const key = info.target;
  if (!mcpState.ready.has(key)) {
    const pending = initializeEndpoint(info).catch(error => {
      mcpState.ready.delete(key);
      throw error;
    });
    mcpState.ready.set(key, pending);
  }
  return mcpState.ready.get(key);
}

function toolByName(tools, names) {
  for (const name of names) {
    const found = tools.find(tool => tool.name === name);
    if (found) return found;
  }
  return null;
}

function symbolArguments(tool, symbol) {
  const props = tool?.inputSchema?.properties || {};
  const key = ['symbol', 'ticker', 'scrip', 'stock', 'nseSymbol'].find(name => name in props);
  return { [key || 'symbol']: symbol };
}

async function callQuoteTool(info, name, args, symbol, label) {
  try {
    const response = await rpcRequest(info, {
      jsonrpc: '2.0',
      id: Date.now(),
      method: 'tools/call',
      params: { name, arguments: args }
    });
    const result = extractQuoteFromResult(response, symbol, masterFor(symbol), label);
    if (result.quote) return result.quote;
    mcpLog(`${name}: ${result.error}`);
  } catch (error) {
    mcpLog(`${name}: ${error.message}`);
  }
  return null;
}

function baseQuote(symbol, source, mcpSuccess = false) {
  const master = masterFor(symbol);
  return {
    symbol,
    name: master?.name || `${symbol} Equity`,
    isin: master?.isin || '—',
    series: master?.series || 'EQ',
    sector: master?.sector || 'NSE Equity',
    industry: master?.industry || 'Equities',
    marketCap: master?.marketCap || '—',
    ltp: null,
    open: null,
    high: null,
    low: null,
    prevClose: null,
    volume: null,
    high52: null,
    low52: null,
    vwap: null,
    change: null,
    changePct: null,
    updatedAt: null,
    source,
    mcpSuccess
  };
}

async function fetchLiveQuote(symbol, settings) {
  const info = resolveEndpoint('live', settings);
  const tools = await ensureEndpoint(info);
  const master = masterFor(symbol);
  const quoteTool = toolByName(tools, ['cm_get_stock_quote', 'get_stock_quote', 'get_equity_quote', 'get_quote', 'quote']);
  const listTool = toolByName(tools, ['cm_get_equity_stocks', 'get_equity_stocks']);
  const attempts = [];

  if (quoteTool) {
    attempts.push({ tool: quoteTool, args: symbolArguments(quoteTool, symbol), label: 'NSE Live MCP' });
  }
  if (listTool) {
    const props = listTool.inputSchema?.properties || {};
    const args = {};
    if ('limit' in props) args.limit = 500;
    if ('symbolFilter' in props) args.symbolFilter = symbol;
    if (!('symbolFilter' in props) && 'symbol' in props) args.symbol = symbol;
    attempts.push({ tool: listTool, args, label: 'NSE Live MCP' });
  }
  if (!tools.length) {
    attempts.push({ tool: { name: 'cm_get_stock_quote' }, args: { symbol }, label: 'NSE Live MCP' });
  }

  for (const attempt of attempts) {
    const quote = await callQuoteTool(info, attempt.tool.name, attempt.args, symbol, attempt.label);
    if (quote) return quote;
  }

  // Last-resort known tool when discovery failed.
  if (tools.length && !quoteTool) {
    const quote = await callQuoteTool(info, 'cm_get_stock_quote', { symbol }, symbol, 'NSE Live MCP');
    if (quote) return quote;
  }
  return null;
}

async function fetchBhavcopyQuote(symbol, settings) {
  const info = resolveEndpoint('bhavcopy', settings);
  const tools = await ensureEndpoint(info);
  const ltpTool = toolByName(tools, ['get_ltp_by_date']);
  const performanceTool = toolByName(tools, ['get_price_performance']);

  if (ltpTool || !tools.length) {
    const dates = recentTradingDates(3);
    for (const date of dates) {
      const quote = await callQuoteTool(info, 'get_ltp_by_date', { symbol, date }, symbol, 'NSE Bhavcopy (EOD)');
      if (quote) return quote;
    }
  }
  if (performanceTool) {
    const quote = await callQuoteTool(info, performanceTool.name, { symbol }, symbol, 'NSE Bhavcopy (EOD)');
    if (quote) return quote;
  }
  return null;
}

async function fetchQuote(symbol, settings, { force = false } = {}) {
  const normalized = normalizeSymbol(symbol);
  if (!normalized) return baseQuote('', 'Invalid symbol');
  const master = masterFor(normalized);

  if (settings.dataSourceMode === 'manual') {
    return { ...baseQuote(normalized, 'Manual Mode'), name: master?.name || `${normalized} Equity` };
  }

  if (useStaticQuotes(settings)) {
    try {
      const snapshot = await fetchStaticSnapshot('quotes.json');
      const raw = snapshot?.quotes?.[normalized];
      if (raw && Number(raw.ltp) > 0) {
        return {
          ...baseQuote(normalized, raw.source || 'NSE MCP static snapshot', true),
          ...raw,
          symbol: normalized,
          name: master?.name || raw.name || `${normalized} Equity`,
          source: raw.source || 'NSE MCP static snapshot',
          mcpSuccess: true,
          snapshotAsOf: snapshot.generatedAt || null
        };
      }
      return {
        ...baseQuote(normalized, 'Static snapshot has no quote'),
        errors: [`${normalized} is not in the static quote snapshot. Add a Custom Worker proxy in Settings for live prices.`]
      };
    } catch (error) {
      return {
        ...baseQuote(normalized, 'Static snapshot unavailable'),
        errors: [`Static quote snapshot unavailable (${error.message}). Add a Custom Worker proxy in Settings.`]
      };
    }
  }

  const cacheKey = `${normalized}|${settings.proxyMode}|${settings.apiBaseUrl}|${settings.mcpLiveUrl}|${settings.mcpBhavcopyUrl}`;
  const cached = mcpState.cache.get(cacheKey);
  if (!force && cached && Date.now() - cached.time < CORE_QUOTE_TTL_MS) {
    return cached.quote;
  }

  const errors = [];
  try {
    const quote = await fetchLiveQuote(normalized, settings);
    if (quote) {
      mcpState.cache.set(cacheKey, { quote, time: Date.now() });
      return quote;
    }
  } catch (error) {
    errors.push(`Live: ${error.message}`);
  }

  try {
    const quote = await fetchBhavcopyQuote(normalized, settings);
    if (quote) {
      mcpState.cache.set(cacheKey, { quote, time: Date.now() });
      return quote;
    }
  } catch (error) {
    errors.push(`Bhavcopy: ${error.message}`);
  }

  if (window.location.protocol !== 'http:' && window.location.protocol !== 'https:') {
    errors.push('Open the app through server.mjs or configure a proxy URL in Settings.');
  }

  // A worker may be configured but temporarily unreachable; on static hosting
  // fall back to the last published snapshot rather than showing no price.
  if (isStaticHosting()) {
    try {
      const snapshot = await fetchStaticSnapshot('quotes.json');
      const raw = snapshot?.quotes?.[normalized];
      if (raw && Number(raw.ltp) > 0) {
        const quote = {
          ...baseQuote(normalized, raw.source || 'NSE MCP static snapshot', true),
          ...raw,
          symbol: normalized,
          name: master?.name || raw.name || `${normalized} Equity`,
          source: raw.source || 'NSE MCP static snapshot',
          mcpSuccess: true,
          snapshotAsOf: snapshot.generatedAt || null
        };
        mcpState.cache.set(cacheKey, { quote, time: Date.now() });
        return quote;
      }
    } catch {
      // Fall through to the normal unavailable result.
    }
  }

  const source = errors.length ? 'MCP unavailable' : 'No matching quote';
  return { ...baseQuote(normalized, source), errors };
}

function applyQuoteToStock(stock, quote) {
  if (!stock || !quote || !quote.ltp) return;
  stock.cmp = quote.ltp;
  stock.lastQuote = {
    ltp: quote.ltp,
    open: quote.open,
    high: quote.high,
    low: quote.low,
    prevClose: quote.prevClose,
    volume: quote.volume,
    high52: quote.high52,
    low52: quote.low52,
    vwap: quote.vwap,
    change: quote.change,
    changePct: quote.changePct,
    source: quote.source,
    updatedAt: quote.updatedAt,
    name: quote.name,
    sector: quote.sector
  };
  stock.updatedAt = new Date().toISOString();
}

// ---------------------------------------------------------------------------
// Nifty 50 data
// ---------------------------------------------------------------------------

function sanitizeNiftyQuote(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const out = {};
  for (const key of ['ltp', 'change', 'changePct', 'open', 'high', 'low', 'prevClose', 'volume', 'high52', 'low52']) {
    const value = toNumber(raw[key]);
    if (value !== null) out[key] = value;
  }
  if (!(out.ltp > 0)) return null;
  for (const key of ['updatedAt', 'source']) {
    if (typeof raw[key] === 'string') out[key] = raw[key].slice(0, 80);
  }
  return out;
}

function sanitizeNiftyAnalyst(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const out = {};
  for (const key of ['target', 'low', 'high', 'median', 'count', 'targetCount', 'strongBuy', 'buy', 'hold', 'sell', 'strongSell']) {
    const value = toNumber(raw[key]);
    if (value !== null) out[key] = value;
  }
  for (const key of ['consensus', 'updated', 'source', 'currency']) {
    if (typeof raw[key] === 'string') out[key] = raw[key].slice(0, 80);
  }
  return out.target || out.consensus ? out : null;
}

function sanitizeQuoteMap(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [symbol, value] of Object.entries(raw)) {
    const normalized = normalizeSymbol(symbol);
    const quote = sanitizeNiftyQuote(value);
    if (normalized && quote) out[normalized] = quote;
  }
  return out;
}

function sanitizeAnalystMap(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [symbol, value] of Object.entries(raw)) {
    const normalized = normalizeSymbol(symbol);
    const analyst = sanitizeNiftyAnalyst(value);
    if (normalized && analyst) out[normalized] = analyst;
  }
  return out;
}

function sanitizeConstituents(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const symbol = normalizeSymbol(item.symbol);
    if (!symbol || seen.has(symbol)) continue;
    seen.add(symbol);
    out.push({
      symbol,
      name: typeof item.name === 'string' ? item.name.slice(0, 160) : `${symbol} Equity`,
      industry: typeof item.industry === 'string' ? item.industry.slice(0, 120) : 'NSE Equity',
      series: typeof item.series === 'string' ? item.series.slice(0, 20) : 'EQ',
      isin: typeof item.isin === 'string' ? item.isin.slice(0, 20) : '—'
    });
  }
  return out;
}

function loadNiftyCache() {
  try {
    const raw = localStorage.getItem(NIFTY_CACHE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return;
    const known = new Set(niftyState.constituents.map(item => item.symbol));
    const quotes = sanitizeQuoteMap(parsed.quotes);
    for (const [symbol, quote] of Object.entries(quotes)) {
      if (known.has(symbol)) niftyState.quotes[symbol] = quote;
    }
    const analysts = sanitizeAnalystMap(parsed.analysts);
    for (const [symbol, analyst] of Object.entries(analysts)) {
      if (known.has(symbol)) niftyState.analysts[symbol] = analyst;
    }
    niftyState.quotesFetchedAt = typeof parsed.quotesFetchedAt === 'string' ? parsed.quotesFetchedAt : null;
    niftyState.analystsFetchedAt = typeof parsed.analystsFetchedAt === 'string' ? parsed.analystsFetchedAt : null;
    niftyState.quotesSource = typeof parsed.quotesSource === 'string' ? parsed.quotesSource : '';
    niftyState.analystsSource = typeof parsed.analystsSource === 'string' ? parsed.analystsSource : '';
  } catch {
    // Ignore corrupted cache.
  }
}

function saveNiftyCache() {
  try {
    localStorage.setItem(NIFTY_CACHE_KEY, JSON.stringify({
      quotes: niftyState.quotes,
      analysts: niftyState.analysts,
      quotesFetchedAt: niftyState.quotesFetchedAt,
      analystsFetchedAt: niftyState.analystsFetchedAt,
      quotesSource: niftyState.quotesSource,
      analystsSource: niftyState.analystsSource
    }));
  } catch {
    // Nifty data is a cache; failing to persist it is not fatal.
  }
}

function niftyApiUrl(path, force) {
  if (!window.location.protocol.startsWith('http')) return '';
  const base = `${window.location.origin}/api/nifty${path ? `/${path}` : ''}`;
  return force ? `${base}?refresh=1` : base;
}

async function fetchNiftyApi(path, force) {
  if (isStaticHosting()) return fetchNiftySnapshot(path, force);
  const url = niftyApiUrl(path, force);
  if (!url) throw new Error('Nifty batch API requires the local server.');
  try {
    const response = await fetch(url, { cache: 'no-store' });
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      // Fall through to the status error.
    }
    if (!response.ok) {
      throw new Error(payload?.detail || payload?.error || `HTTP ${response.status}`);
    }
    return payload;
  } catch (error) {
    // Static hosts without server.mjs return HTML 404/405. Fall back to the
    // committed snapshots so the tabs still work.
    if (/HTTP (404|405)/.test(error.message)) {
      return fetchNiftySnapshot(path, force);
    }
    throw error;
  }
}

async function loadNiftyConstituents(force) {
  try {
    const data = await fetchNiftyApi('constituents', force);
    const constituents = sanitizeConstituents(data?.constituents);
    if (constituents.length >= 10) {
      niftyState.constituents = constituents;
      populateNiftySectors();
      renderNiftyTable();
      renderNiftySummary();
    }
  } catch {
    // The embedded list is always available.
  }
}

async function loadNiftyQuotesFallback() {
  if (appState.settings.dataSourceMode === 'manual') {
    niftyState.quotesError = 'Manual mode is on, so live Nifty quotes are disabled.';
    return false;
  }
  const symbols = niftyState.constituents.map(item => item.symbol);
  if (!symbols.length) return false;

  niftyState.quotesError = null;
  niftyState.quotesFallbackProgress = { done: 0, total: symbols.length };
  updateNiftyStatus();
  let ok = 0;
  await mapLimit(symbols, 4, async symbol => {
    try {
      const quote = await fetchQuote(symbol, appState.settings, { force: true });
      if (quote && quote.mcpSuccess && quote.ltp > 0) {
        niftyState.quotes[symbol] = {
          ltp: quote.ltp,
          change: quote.change,
          changePct: quote.changePct,
          open: quote.open,
          high: quote.high,
          low: quote.low,
          prevClose: quote.prevClose,
          volume: quote.volume,
          high52: quote.high52,
          low52: quote.low52,
          updatedAt: quote.updatedAt,
          source: 'NSE MCP direct fallback'
        };
        ok++;
      }
    } catch {
      // Individual failures are reported by the missing row data.
    }
    niftyState.quotesFallbackProgress.done++;
    updateNiftyStatus();
    if (niftyState.quotesFallbackProgress.done % 5 === 0
      || niftyState.quotesFallbackProgress.done === symbols.length) {
      renderNiftyTable();
      renderNiftySummary();
    }
  });
  niftyState.quotesFallbackProgress = null;
  niftyState.quotesFetchedAt = new Date().toISOString();
  niftyState.quotesSource = 'NSE MCP (direct browser fallback)';
  return ok > 0;
}

async function loadNiftyQuotes(force = false) {
  const cachedFresh = niftyState.quotesFetchedAt
    && Date.now() - Date.parse(niftyState.quotesFetchedAt) < NIFTY_QUOTE_FRESH_MS
    && Object.keys(niftyState.quotes).length > 0;
  if (!force && cachedFresh) return;

  niftyState.loadingQuotes = true;
  niftyState.quotesError = null;
  updateNiftyStatus();
  renderNiftyTable();
  try {
    const data = await fetchNiftyApi('quotes', force);
    niftyState.quotes = sanitizeQuoteMap(data?.quotes);
    niftyState.quotesFetchedAt = typeof data?.fetchedAt === 'string' ? data.fetchedAt : new Date().toISOString();
    niftyState.quotesSource = typeof data?.source === 'string' ? data.source : '';
    if (isStaticHosting() && niftyState.quotesSource) niftyState.quotesSource += ' (static snapshot)';
    niftyState.quotesWarnings = Array.isArray(data?.errors) ? data.errors.slice(0, 60) : [];
    if (data?.stale) niftyState.quotesWarnings.push({ error: 'Server returned a cached snapshot.' });
  } catch (error) {
    niftyState.quotesError = `Batch quotes unavailable: ${error.message}`;
    const ok = await loadNiftyQuotesFallback();
    if (!ok) {
      niftyState.quotesError = isStaticHosting()
        ? 'No static quote snapshot is published yet. Run the Refresh data workflow (or add a Custom Worker proxy) for live prices.'
        : `${niftyState.quotesError} Start server.mjs or use the direct MCP fallback.`;
    }
  } finally {
    niftyState.loadingQuotes = false;
    niftyState.quotesFallbackProgress = null;
    updateNiftyStatus();
    renderNiftySummary();
    renderNiftyTable();
    saveNiftyCache();
  }
}

async function loadNiftyAnalysts(force = false) {
  const cachedFresh = niftyState.analystsFetchedAt
    && Date.now() - Date.parse(niftyState.analystsFetchedAt) < NIFTY_ANALYST_FRESH_MS
    && Object.keys(niftyState.analysts).length > 0;
  if (!force && cachedFresh) return;

  niftyState.loadingAnalysts = true;
  niftyState.analystsError = null;
  updateNiftyStatus();
  try {
    const data = await fetchNiftyApi('analysts', force);
    niftyState.analysts = sanitizeAnalystMap(data?.analysts);
    niftyState.analystsFetchedAt = typeof data?.fetchedAt === 'string' ? data.fetchedAt : new Date().toISOString();
    niftyState.analystsSource = typeof data?.source === 'string' ? data.source : '';
    if (isStaticHosting() && niftyState.analystsSource) niftyState.analystsSource += ' (static snapshot)';
    niftyState.analystsWarnings = Array.isArray(data?.errors) ? data.errors.slice(0, 60) : [];
    if (data?.stale) niftyState.analystsWarnings.push({ error: 'Server returned cached targets.' });
  } catch (error) {
    niftyState.analystsError = isStaticHosting()
      ? 'Analyst targets are not in the static snapshot yet. Run the Refresh data workflow or open Settings to add a proxy.'
      : 'Analyst targets need the local server because StockAnalysis blocks direct browser requests. Start server.mjs and refresh.';
  } finally {
    niftyState.loadingAnalysts = false;
    updateNiftyStatus();
    renderNiftySummary();
    renderNiftyTable();
    saveNiftyCache();
  }
}

function loadNiftyData(force = false) {
  if (niftyState.loadPromise) return niftyState.loadPromise;
  if (!force && niftyState.lastLoadAt
    && Date.now() - niftyState.lastLoadAt < 60_000
    && Object.keys(niftyState.quotes).length > 0) {
    renderNiftySummary();
    renderNiftyTable();
    updateNiftyStatus();
    return Promise.resolve();
  }

  const promise = (async () => {
    await Promise.allSettled([
      loadNiftyConstituents(force),
      loadNiftyQuotes(force),
      loadNiftyAnalysts(force)
    ]);
    niftyState.lastLoadAt = Date.now();
    updateNiftyStatus();
    renderNiftySummary();
    renderNiftyTable();
    saveNiftyCache();
  })();
  niftyState.loadPromise = promise.finally(() => {
    niftyState.loadPromise = null;
  });
  return niftyState.loadPromise;
}

function niftyRows() {
  return niftyState.constituents.map(item => {
    const quote = niftyState.quotes[item.symbol] || null;
    const analyst = niftyState.analysts[item.symbol] || null;
    return {
      ...item,
      quote,
      analyst,
      metrics: computeNiftyMetrics(quote, analyst),
      inWatchlist: appState.stocks.some(stock => stock.symbol === item.symbol)
    };
  });
}

function compareNullable(a, b, direction = 'desc') {
  const aNull = a === null || a === undefined || Number.isNaN(a);
  const bNull = b === null || b === undefined || Number.isNaN(b);
  if (aNull && bNull) return 0;
  if (aNull) return 1;
  if (bNull) return -1;
  return direction === 'asc' ? a - b : b - a;
}

function getFilteredNiftyRows() {
  const filters = niftyState.filters;
  const search = filters.search.trim().toLowerCase();
  const rows = niftyRows().filter(row => {
    if (search) {
      const haystack = `${row.symbol} ${row.name} ${row.industry}`.toLowerCase();
      if (!haystack.includes(search)) return false;
    }
    if (filters.sector !== 'all' && row.industry !== filters.sector) return false;

    const consensus = row.analyst?.consensus || '';
    if (filters.rating === 'none') {
      if (consensus) return false;
    } else if (filters.rating !== 'all' && consensus !== filters.rating) {
      return false;
    }

    const below = row.metrics.belowHighPct;
    if (filters.below === 'none') {
      if (below !== null) return false;
    } else if (filters.below !== 'all') {
      if (below === null) return false;
      if (filters.below === 'near' && below > 5) return false;
      if (filters.below === 'mid' && !(below > 5 && below <= 15)) return false;
      if (filters.below === 'far' && below <= 15) return false;
    }

    const upside = row.metrics.upsidePct;
    if (filters.upside === 'none') {
      if (upside !== null) return false;
    } else if (filters.upside !== 'all') {
      if (upside === null) return false;
      if (filters.upside === 'positive' && !(upside > 0)) return false;
      if (filters.upside === 'ten' && !(upside > 10)) return false;
      if (filters.upside === 'twentyfive' && !(upside > 25)) return false;
      if (filters.upside === 'negative' && !(upside < 0)) return false;
    }
    return true;
  });

  rows.sort((a, b) => {
    switch (filters.sort) {
      case 'cmp_desc': return compareNullable(a.metrics.cmp, b.metrics.cmp, 'desc');
      case 'change_desc': return compareNullable(a.quote?.changePct ?? null, b.quote?.changePct ?? null, 'desc');
      case 'change_asc': return compareNullable(a.quote?.changePct ?? null, b.quote?.changePct ?? null, 'asc');
      case 'below_desc': return compareNullable(a.metrics.belowHighPct, b.metrics.belowHighPct, 'desc');
      case 'below_asc': return compareNullable(a.metrics.belowHighPct, b.metrics.belowHighPct, 'asc');
      case 'upside_desc': return compareNullable(a.metrics.upsidePct, b.metrics.upsidePct, 'desc');
      case 'upside_asc': return compareNullable(a.metrics.upsidePct, b.metrics.upsidePct, 'asc');
      case 'target_desc': return compareNullable(a.metrics.target, b.metrics.target, 'desc');
      default: return a.symbol.localeCompare(b.symbol);
    }
  });
  return { rows, total: niftyState.constituents.length };
}

function niftyRatingClass(rating) {
  switch (rating) {
    case 'Strong Buy': return 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300';
    case 'Buy': return 'bg-teal-100 text-teal-700 dark:bg-teal-950 dark:text-teal-300';
    case 'Hold': return 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300';
    case 'Sell': return 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300';
    case 'Strong Sell': return 'bg-rose-200 text-rose-800 dark:bg-rose-950 dark:text-rose-200';
    default: return 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400';
  }
}

function setNiftyValue(id, text, tone = '') {
  const el = $(id);
  if (!el) return;
  el.textContent = text;
  el.classList.toggle('text-emerald-600', tone === 'good');
  el.classList.toggle('dark:text-emerald-400', tone === 'good');
  el.classList.toggle('text-rose-600', tone === 'bad');
  el.classList.toggle('dark:text-rose-400', tone === 'bad');
}

function renderNiftySummary() {
  const count = niftyState.constituents.length;
  const quotes = niftyState.constituents
    .map(item => niftyState.quotes[item.symbol])
    .filter(quote => quote && quote.ltp > 0);
  const advancers = quotes.filter(quote => toNumber(quote.changePct) > 0).length;
  const decliners = quotes.filter(quote => toNumber(quote.changePct) < 0).length;

  const belowValues = [];
  const upsides = [];
  for (const item of niftyState.constituents) {
    const metrics = computeNiftyMetrics(niftyState.quotes[item.symbol], niftyState.analysts[item.symbol]);
    if (metrics.belowHighPct !== null) belowValues.push(metrics.belowHighPct);
    if (metrics.upsidePct !== null) upsides.push(metrics.upsidePct);
  }
  upsides.sort((a, b) => a - b);
  const medianUpside = upsides.length
    ? (upsides.length % 2 ? upsides[(upsides.length - 1) / 2] : (upsides[upsides.length / 2 - 1] + upsides[upsides.length / 2]) / 2)
    : null;
  const avgBelow = belowValues.length
    ? belowValues.reduce((sum, value) => sum + value, 0) / belowValues.length
    : null;

  const countEl = $('niftyCount');
  if (countEl) countEl.textContent = String(count);
  const tabCountEl = $('tabNiftyCount');
  if (tabCountEl) tabCountEl.textContent = String(count);

  const advDecEl = $('niftyAdvDec');
  if (advDecEl) {
    advDecEl.innerHTML = quotes.length
      ? `<span class="adv">${advancers}▲</span><span class="adv-sep"> / </span><span class="dec">${decliners}▼</span>`
      : '—';
  }
  const advNote = $('niftyAdvDecNote');
  if (advNote) advNote.textContent = quotes.length ? `${quotes.length} live quotes` : 'Waiting for quotes…';

  setNiftyValue('niftyMedianUpside', medianUpside === null ? '—' : formatPct(medianUpside), medianUpside === null ? '' : (medianUpside >= 0 ? 'good' : 'bad'));
  const upsideNote = $('niftyMedianUpsideNote');
  if (upsideNote) upsideNote.textContent = upsides.length ? `${upsides.length} with analyst targets` : 'Waiting for targets…';

  setNiftyValue('niftyAvgBelow', avgBelow === null ? '—' : `${avgBelow.toFixed(2)}%`);
  const belowNote = $('niftyAvgBelowNote');
  if (belowNote) belowNote.textContent = belowValues.length ? `${belowValues.length} with 52W data` : 'Waiting for 52W data…';
}

function renderNiftyTable() {
  const body = $('niftyTableBody');
  if (!body) return;
  const { rows, total } = getFilteredNiftyRows();

  const empty = $('niftyEmptyState');
  const wrap = $('niftyTableWrap');
  if (empty) empty.classList.toggle('hidden', rows.length > 0);
  if (wrap) wrap.classList.toggle('hidden', niftyState.viewMode !== 'table' || (rows.length === 0 && total > 0));

  if (!rows.length) {
    body.innerHTML = '';
  } else {
    body.innerHTML = rows.map((row, index) => {
      const { quote, analyst, metrics } = row;
      const below = metrics.belowHighPct;
      const upside = metrics.upsidePct;
      const changePct = toNumber(quote?.changePct);
      const changeClass = changePct === null ? 'text-slate-400' : changePct > 0 ? 'text-emerald-600' : changePct < 0 ? 'text-rose-600' : 'text-slate-500';
      const upsideClass = upside === null ? 'text-slate-400' : upside > 0 ? 'text-emerald-600' : upside < 0 ? 'text-rose-600' : 'text-slate-500';
      const rangePosition = metrics.rangePositionPct;
      const barWidth = rangePosition === null ? 0 : Math.max(2, Math.min(100, rangePosition));
      const targetUrl = stockAnalysisForecastUrl(row.symbol);
      const targetCell = metrics.target === null
        ? '<span class="text-slate-400">—</span>'
        : `<a href="${escapeHtml(targetUrl)}" target="_blank" rel="noopener noreferrer" class="font-bold font-mono text-emerald-700 dark:text-emerald-400 hover:underline" title="StockAnalysis analyst forecast">${formatINR(metrics.target)}</a>`;
      const rangeCell = analyst?.low !== undefined && analyst?.low !== null
        ? `${formatINR(analyst.low)} – ${formatINR(analyst.high)}`
        : '<span class="text-slate-400">—</span>';
      const rating = analyst?.consensus || '';
      const analystCount = analyst?.count ?? analyst?.targetCount ?? null;
      const consensusCell = rating
        ? `<span class="inline-block px-2 py-0.5 rounded-md text-[10px] font-bold ${niftyRatingClass(rating)}">${escapeHtml(rating)}</span>
           ${analystCount ? `<span class="block text-[10px] text-slate-400 mt-0.5">${escapeHtml(String(Math.round(analystCount)))} analysts</span>` : ''}`
        : '<span class="text-slate-400">No rating</span>';
      const updatedCell = formatAnalystUpdated(analyst?.updated);
      const belowCell = below === null
        ? '<span class="text-slate-400">—</span>'
        : `<div class="font-mono font-semibold">${below.toFixed(2)}%</div>
           <div class="mt-1 h-1.5 w-16 ml-auto rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden" title="Position in 52-week range">
             <div class="h-full rounded-full ${below <= 5 ? 'bg-emerald-500' : below <= 15 ? 'bg-amber-500' : 'bg-rose-500'}" style="width:${barWidth}%"></div>
           </div>`;
      const action = row.inWatchlist
        ? '<span class="inline-flex w-7 h-7 items-center justify-center rounded-lg bg-emerald-50 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-300" title="Already in watchlist"><i class="ph-bold ph-check-circle"></i></span>'
        : `<button type="button" data-action="quick-add" data-symbol="${escapeHtml(row.symbol)}" class="inline-flex w-7 h-7 items-center justify-center rounded-lg bg-sky-50 dark:bg-sky-950 text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900" title="Add ${escapeHtml(row.symbol)} to watchlist"><i class="ph-bold ph-plus"></i></button>`;

      return `<tr class="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition align-top">
        <td class="py-2.5 px-3 cursor-pointer" data-action="row-nifty" data-symbol="${escapeHtml(row.symbol)}" title="Open all details for ${escapeHtml(row.symbol)}">
          <div class="flex items-start gap-2">
            <span class="text-[10px] text-slate-400 font-mono pt-0.5 w-5 text-right">${index + 1}</span>
            <div class="min-w-0">
              <div class="font-extrabold font-mono text-slate-900 dark:text-slate-100">${escapeHtml(row.symbol)}</div>
              <div class="text-[10px] text-slate-500 dark:text-slate-400 max-w-[190px] truncate" title="${escapeHtml(row.name)}">${escapeHtml(row.name)}</div>
            </div>
          </div>
        </td>
        <td class="py-2.5 px-2 text-[10px] text-slate-500 dark:text-slate-400">${escapeHtml(row.industry)}</td>
        <td class="py-2.5 px-2 text-right font-mono font-bold">${formatINR(metrics.cmp)}</td>
        <td class="py-2.5 px-2 text-right font-mono font-bold ${changeClass}">${quote ? formatPct(changePct) : '—'}</td>
        <td class="py-2.5 px-2 text-right font-mono text-emerald-600 dark:text-emerald-400">${formatINR(metrics.high52)}</td>
        <td class="py-2.5 px-2 text-right font-mono text-rose-600 dark:text-rose-400">${formatINR(metrics.low52)}</td>
        <td class="py-2.5 px-2 text-right">${belowCell}</td>
        <td class="py-2.5 px-2 text-right">${targetCell}</td>
        <td class="py-2.5 px-2 text-right font-mono font-bold ${upsideClass}">${upside === null ? '—' : formatPct(upside)}</td>
        <td class="py-2.5 px-2 text-right font-mono text-[10px] text-slate-500 dark:text-slate-400">${rangeCell}</td>
        <td class="py-2.5 px-2">${consensusCell}</td>
        <td class="py-2.5 px-2 text-[10px] font-mono text-slate-500 dark:text-slate-400">${escapeHtml(updatedCell)}</td>
        <td class="py-2.5 px-2 text-center no-print">
          <div class="inline-flex items-center gap-1">
            <button type="button" data-action="open-details" data-symbol="${escapeHtml(row.symbol)}" class="inline-flex w-7 h-7 items-center justify-center rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700" title="Open ${escapeHtml(row.symbol)} details"><i class="ph-bold ph-eye"></i></button>
            ${action}
          </div>
        </td>
      </tr>`;
    }).join('');
  }

  const rowCount = $('niftyRowCount');
  if (rowCount) {
    rowCount.textContent = rows.length === total
      ? `Showing all ${total} constituents`
      : `Showing ${rows.length} of ${total} constituents`;
  }

  renderNiftyAltViews(rows);
}

function niftyTileHtml(row) {
  const { quote, metrics } = row;
  const changePct = toNumber(quote?.changePct);
  const changeClass = changePct === null ? 'text-slate-400' : changePct > 0 ? 'text-emerald-600' : changePct < 0 ? 'text-rose-600' : 'text-slate-500';
  const upside = metrics.upsidePct;
  const upsideClass = upside === null ? 'text-slate-400' : upside > 0 ? 'text-emerald-600' : upside < 0 ? 'text-rose-600' : 'text-slate-500';
  return `<div class="cursor-pointer rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2 shadow-xs hover:shadow-md transition" data-action="row-nifty" data-symbol="${escapeHtml(row.symbol)}" title="Open all details for ${escapeHtml(row.symbol)}">
    <div class="flex items-start justify-between gap-1">
      <div class="min-w-0">
        <div class="font-extrabold font-mono text-[11px] truncate">${escapeHtml(row.symbol)}</div>
        <div class="text-[9px] text-slate-400 truncate">${escapeHtml(row.industry)}</div>
      </div>
      <span class="text-[9px] font-mono font-bold ${changeClass} flex-shrink-0">${quote ? formatPct(changePct) : '—'}</span>
    </div>
    <div class="mt-1 font-mono font-bold text-xs">${formatINR(metrics.cmp)}</div>
    <div class="flex items-center justify-between gap-1 text-[9px] font-mono mt-0.5">
      <span class="text-emerald-600 dark:text-emerald-400">T ${formatINR(metrics.target)}</span>
      <span class="${upsideClass}">${upside === null ? '—' : formatPct(upside)}</span>
    </div>
  </div>`;
}

function niftyCardHtml(row) {
  const { quote, analyst, metrics } = row;
  const changePct = toNumber(quote?.changePct);
  const changeClass = changePct === null ? 'text-slate-400' : changePct > 0 ? 'text-emerald-600' : changePct < 0 ? 'text-rose-600' : 'text-slate-500';
  const upside = metrics.upsidePct;
  const upsideClass = upside === null ? 'text-slate-400' : upside > 0 ? 'text-emerald-600' : upside < 0 ? 'text-rose-600' : 'text-slate-500';
  const consensus = analyst?.consensus;
  return `<div class="cursor-pointer rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 shadow-xs hover:shadow-md transition" data-action="row-nifty" data-symbol="${escapeHtml(row.symbol)}" title="Open all details for ${escapeHtml(row.symbol)}">
    <div class="flex items-start justify-between gap-2">
      <div class="min-w-0">
        <div class="font-extrabold font-mono text-sm truncate">${escapeHtml(row.symbol)}</div>
        <div class="text-[10px] text-slate-500 dark:text-slate-400 truncate" title="${escapeHtml(row.name)}">${escapeHtml(row.name)}</div>
      </div>
      <div class="text-right flex-shrink-0">
        <div class="font-mono font-bold text-sm">${formatINR(metrics.cmp)}</div>
        <div class="text-[10px] font-mono font-bold ${changeClass}">${quote ? formatPct(changePct) : '—'}</div>
      </div>
    </div>
    <div class="grid grid-cols-2 gap-x-3 gap-y-1 mt-2 text-[10px] font-mono">
      <span class="text-slate-400">52W high</span><span class="text-right font-semibold text-emerald-600 dark:text-emerald-400">${formatINR(metrics.high52)}</span>
      <span class="text-slate-400">52W low</span><span class="text-right font-semibold text-rose-600 dark:text-rose-400">${formatINR(metrics.low52)}</span>
      <span class="text-slate-400">Below 52W high</span><span class="text-right font-semibold">${metrics.belowHighPct === null ? '—' : `${metrics.belowHighPct.toFixed(2)}%`}</span>
      <span class="text-slate-400">Target range</span><span class="text-right font-semibold">${analyst?.low != null && analyst?.high != null ? `${formatINR(analyst.low)} – ${formatINR(analyst.high)}` : '—'}</span>
    </div>
    <div class="mt-2 pt-1.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-[10px]">
      <span class="font-bold text-emerald-600 dark:text-emerald-400">Target ${formatINR(metrics.target)}</span>
      <span class="font-mono font-bold ${upsideClass}">${upside === null ? 'No target' : `${formatPct(upside)} upside`}</span>
    </div>
    ${consensus ? `<div class="mt-1.5"><span class="inline-block px-2 py-0.5 rounded-md text-[9px] font-bold ${niftyRatingClass(consensus)}">${escapeHtml(consensus)}</span></div>` : ''}
  </div>`;
}

function renderNiftyAltViews(rows) {
  const tiles = $('niftyTiles');
  if (tiles) {
    tiles.innerHTML = rows.map(niftyTileHtml).join('');
    tiles.classList.toggle('hidden', niftyState.viewMode !== 'tiles' || rows.length === 0);
  }
  const cards = $('niftyCards');
  if (cards) {
    cards.innerHTML = rows.map(niftyCardHtml).join('');
    cards.classList.toggle('hidden', niftyState.viewMode !== 'cards' || rows.length === 0);
  }
}

function populateNiftySectors() {
  const select = $('niftySector');
  if (!select) return;
  const sectors = [...new Set(niftyState.constituents.map(item => item.industry).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const current = niftyState.filters.sector;
  select.innerHTML = ['<option value="all">All sectors</option>']
    .concat(sectors.map(sector => `<option value="${escapeHtml(sector)}">${escapeHtml(sector)}</option>`))
    .join('');
  select.value = sectors.includes(current) ? current : 'all';
  niftyState.filters.sector = select.value;
}

function updateNiftyStatus() {
  const quoteEl = $('niftyQuoteStatus');
  const analystEl = $('niftyAnalystMeta');
  const quoteMeta = $('niftyQuoteMeta');
  const note = $('niftyDataNote');
  const quoteCount = Object.keys(niftyState.quotes).length;
  const analystCount = Object.keys(niftyState.analysts).length;
  const total = niftyState.constituents.length || 50;

  if (quoteEl) {
    if (niftyState.loadingQuotes) {
      const progress = niftyState.quotesFallbackProgress;
      quoteEl.textContent = progress
        ? `Fetching quotes ${progress.done}/${progress.total}…`
        : 'Fetching live NSE quotes…';
    } else if (quoteCount) {
      quoteEl.textContent = `${quoteCount}/${total} quotes · ${formatTimeIST(niftyState.quotesFetchedAt)} IST`;
    } else {
      quoteEl.textContent = 'Quotes unavailable';
    }
  }

  if (quoteMeta) {
    const label = quoteCount
      ? `Quotes: ${quoteCount}/${total}${niftyState.quotesError ? ' (cached)' : ''} · ${formatTimeIST(niftyState.quotesFetchedAt)} IST`
      : niftyState.quotesError ? 'Quotes: unavailable' : 'Quotes: not loaded';
    quoteMeta.innerHTML = `<span class="w-1.5 h-1.5 rounded-full ${quoteCount ? 'bg-emerald-500' : 'bg-slate-400'}"></span> ${escapeHtml(label)}`;
    if (niftyState.quotesSource) quoteMeta.title = niftyState.quotesSource;
  }

  if (analystEl) {
    const label = niftyState.loadingAnalysts
      ? 'Targets: fetching…'
      : analystCount
        ? `Targets: ${analystCount}/${total}${niftyState.analystsError ? ' (cached)' : ''} · fetched ${formatTimeIST(niftyState.analystsFetchedAt)} IST`
        : niftyState.analystsError ? 'Targets: server required' : 'Targets: not loaded';
    analystEl.innerHTML = `<span class="w-1.5 h-1.5 rounded-full ${analystCount ? 'bg-indigo-500' : 'bg-slate-400'}"></span> ${escapeHtml(label)}`;
    if (niftyState.analystsSource) analystEl.title = niftyState.analystsSource;
  }

  if (note) {
    const messages = [];
    if (niftyState.quotesError) messages.push(niftyState.quotesError);
    if (niftyState.analystsError) messages.push(niftyState.analystsError);
    const quoteWarnings = niftyState.quotesWarnings?.length || 0;
    const analystWarnings = niftyState.analystsWarnings?.length || 0;
    if (quoteWarnings || analystWarnings) {
      messages.push(`${quoteWarnings + analystWarnings} symbol(s) could not be refreshed.`);
    }
    if (messages.length) {
      note.textContent = messages.join(' ');
      note.classList.remove('hidden');
    } else {
      note.textContent = '';
      note.classList.add('hidden');
    }
  }
}

function resetNiftyFilters() {
  niftyState.filters = { search: '', sector: 'all', rating: 'all', below: 'all', upside: 'all', sort: 'symbol_asc' };
  ['niftySearch', 'niftySector', 'niftyRating', 'niftyBelow', 'niftyUpside', 'niftySort'].forEach(id => {
    const el = $(id);
    if (!el) return;
    el.value = id === 'niftySearch' ? '' : id === 'niftySort' ? 'symbol_asc' : ['niftySector', 'niftyRating', 'niftyBelow', 'niftyUpside'].includes(id) ? 'all' : el.value;
  });
  renderNiftyTable();
}

function setActiveView(view) {
  activeView = view === 'nifty' ? 'nifty' : view === 'recs' ? 'recs' : view === 'ipos' ? 'ipos' : 'watchlist';
  const watchlist = $('watchlistView');
  const nifty = $('niftyView');
  const recs = $('recsView');
  const ipos = $('ipoView');
  if (watchlist) watchlist.classList.toggle('hidden', activeView !== 'watchlist');
  if (nifty) nifty.classList.toggle('hidden', activeView !== 'nifty');
  if (recs) recs.classList.toggle('hidden', activeView !== 'recs');
  if (ipos) ipos.classList.toggle('hidden', activeView !== 'ipos');

  $$('.tab-btn').forEach(button => {
    const active = button.dataset.tab === activeView;
    button.setAttribute('aria-selected', String(active));
    button.classList.toggle('bg-white', active);
    button.classList.toggle('dark:bg-slate-900', active);
    button.classList.toggle('text-sky-700', active);
    button.classList.toggle('dark:text-sky-400', active);
    button.classList.toggle('shadow-xs', active);
    button.classList.toggle('text-slate-600', !active);
    button.classList.toggle('dark:text-slate-300', !active);
    button.classList.toggle('hover:text-slate-900', !active);
    button.classList.toggle('dark:hover:text-white', !active);
  });

  if (activeView === 'nifty') {
    populateNiftySectors();
    renderNiftySummary();
    renderNiftyTable();
    updateNiftyStatus();
    loadNiftyData(false);
  }
  if (activeView === 'recs') {
    populateRecsBrokers();
    renderRecommendations();
    loadRecommendations(false);
  }
  if (activeView === 'ipos') {
    renderIpos();
    loadIpos(false);
  }
}

function setupNiftyEvents() {
  $$('.tab-btn').forEach(button => {
    button.addEventListener('click', () => setActiveView(button.dataset.tab));
  });

  $('btnNiftyRefresh')?.addEventListener('click', () => {
    niftyState.lastLoadAt = 0;
    loadNiftyData(true);
  });

  $$('[data-nifty-view]').forEach(button => {
    button.addEventListener('click', () => {
      niftyState.viewMode = button.dataset.niftyView;
      $$('[data-nifty-view]').forEach(item => item.classList.toggle('sub-active', item === button));
      renderNiftyTable();
    });
  });

  $('niftySearch')?.addEventListener('input', event => {
    niftyState.filters.search = event.target.value.slice(0, 100);
    renderNiftyTable();
  });

  const selectFilters = {
    niftySector: 'sector',
    niftyRating: 'rating',
    niftyBelow: 'below',
    niftyUpside: 'upside',
    niftySort: 'sort'
  };
  for (const [id, key] of Object.entries(selectFilters)) {
    $(id)?.addEventListener('change', event => {
      niftyState.filters[key] = event.target.value;
      renderNiftyTable();
    });
  }

  $('btnNiftyReset')?.addEventListener('click', resetNiftyFilters);

  $$('[data-nifty-sort]').forEach(button => {
    button.addEventListener('click', () => {
      const sortMap = {
        symbol: 'symbol_asc',
        cmp: 'cmp_desc',
        change: 'change_desc',
        below: 'below_desc',
        target: 'target_desc',
        upside: 'upside_desc'
      };
      const value = sortMap[button.dataset.niftySort] || 'symbol_asc';
      niftyState.filters.sort = value;
      const select = $('niftySort');
      if (select) select.value = value;
      renderNiftyTable();
    });
  });
}

// ---------------------------------------------------------------------------
// Stock recommendations
// ---------------------------------------------------------------------------

function cleanText(value, maxLength, fallback = '') {
  const text = String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  return (text || fallback).slice(0, maxLength);
}

function safeHttpUrl(value) {
  try {
    const url = new URL(String(value ?? ''));
    return /^https?:$/.test(url.protocol) ? url.href : '';
  } catch {
    return '';
  }
}

function safeIpoUrl(value, base, hosts) {
  try {
    const url = new URL(String(value ?? ''), base);
    if (!/^https?:$/.test(url.protocol)) return '';
    const host = url.hostname.toLowerCase();
    return hosts.some(allowed => host === allowed || host.endsWith(`.${allowed}`)) ? url.href : '';
  } catch {
    return '';
  }
}

function sanitizeRecommendation(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const symbol = normalizeSymbol(raw.symbol);
  if (!symbol || !/^[A-Z0-9][A-Z0-9&.\-]{0,23}$/.test(symbol)) return null;
  const target = toNumber(raw.target);
  if (!(target > 0) || target > 1_000_000) return null;
  const ltp = toNumber(raw.ltp);
  const broker = cleanText(raw.broker, 80, '');
  if (!broker) return null;
  const reportLtp = toNumber(raw.reportLtp);
  const computedUpside = recommendationUpside(ltp, target);
  const suppliedUpside = toNumber(raw.upsidePct);
  const reportDate = /^\d{4}-\d{2}-\d{2}$/.test(String(raw.reportDate ?? '')) ? String(raw.reportDate) : '';
  const url = safeHttpUrl(raw.url);
  const source = cleanText(raw.source, 40, 'Broker');
  return {
    id: cleanText(raw.id, 160, `${source}:${symbol}:${broker}:${reportDate}:${target}`),
    symbol,
    name: cleanText(raw.name, 160, symbol),
    broker,
    rating: cleanText(raw.rating, 40, 'Mentioned'),
    ltp: ltp && ltp > 0 ? ltp : null,
    reportLtp: reportLtp && reportLtp > 0 ? reportLtp : null,
    target,
    upsidePct: computedUpside ?? (Number.isFinite(suppliedUpside) ? suppliedUpside : null),
    reportDate,
    url,
    source,
    publisher: cleanText(raw.publisher, 80, source),
    title: cleanText(raw.title, 240, ''),
    ltpSource: cleanText(raw.ltpSource, 60, ''),
    inNifty50: Boolean(raw.inNifty50) || niftyState.constituents.some(item => item.symbol === symbol)
  };
}

function sanitizeRecommendations(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    const rec = sanitizeRecommendation(item);
    if (!rec) continue;
    if (seen.has(rec.id)) continue;
    seen.add(rec.id);
    out.push(rec);
  }
  return out;
}

function loadRecsCache() {
  try {
    const raw = localStorage.getItem(RECS_CACHE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    recsState.items = sanitizeRecommendations(parsed?.items);
    recsState.sources = parsed?.sources && typeof parsed.sources === 'object' ? parsed.sources : null;
    recsState.fetchedAt = typeof parsed?.fetchedAt === 'string' ? parsed.fetchedAt : null;
    recsState.liveQuotes = Number(parsed?.liveQuotes) || 0;
    populateRecsBrokers();
    renderRecommendations();
    renderTopRecommendations();
  } catch {
    // Recommendations are a cache; unreadable data is ignored.
  }
}

function saveRecsCache() {
  try {
    localStorage.setItem(RECS_CACHE_KEY, JSON.stringify({
      items: recsState.items.slice(0, 300),
      sources: recsState.sources,
      fetchedAt: recsState.fetchedAt,
      liveQuotes: recsState.liveQuotes
    }));
  } catch {
    // Caching is best-effort.
  }
}

function recsApiUrl(force) {
  if (!window.location.protocol.startsWith('http')) return '';
  const base = `${window.location.origin}/api/recommendations`;
  return force ? `${base}?refresh=1` : base;
}

async function fetchRecsApi(force) {
  if (isStaticHosting()) {
    const data = await fetchStaticSnapshot('recommendations.json', force);
    if (!data || !Array.isArray(data.recommendations)) {
      throw new Error('Recommendations snapshot is not available yet.');
    }
    return data;
  }
  const url = recsApiUrl(force);
  if (!url) throw new Error('Recommendations need the local server.');
  try {
    const response = await fetch(url, { cache: 'no-store' });
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      // Fall through to the status error.
    }
    if (!response.ok) {
      throw new Error(payload?.detail || payload?.error || `HTTP ${response.status}`);
    }
    return payload;
  } catch (error) {
    if (/HTTP (404|405)/.test(error.message)) {
      return fetchStaticSnapshot('recommendations.json', force);
    }
    throw error;
  }
}

async function loadRecommendations(force = false) {
  if (recsState.loadPromise) return recsState.loadPromise;
  const fresh = recsState.fetchedAt
    && Date.now() - Date.parse(recsState.fetchedAt) < RECS_FRESH_MS
    && recsState.items.length > 0;
  if (!force && fresh) {
    renderRecommendations();
    return Promise.resolve();
  }

  recsState.loading = true;
  recsState.error = null;
  recsState.notes = [];
  renderRecommendations();

  const promise = (async () => {
    try {
      const data = await fetchRecsApi(force);
      recsState.items = sanitizeRecommendations(data?.recommendations);
      recsState.sources = data?.sources && typeof data.sources === 'object' ? data.sources : null;
      recsState.fetchedAt = typeof data?.fetchedAt === 'string' ? data.fetchedAt : new Date().toISOString();
      recsState.liveQuotes = Number(data?.liveQuotes) || 0;
      recsState.notes = Array.isArray(data?.quoteErrors) && data.quoteErrors.length
        ? [`${data.quoteErrors.length} symbol(s) had no live quote; report LTP is shown instead.`]
        : [];
      if (isStaticHosting()) recsState.notes.push('Static snapshot — refreshed by the scheduled data workflow.');
      populateRecsBrokers();
      saveRecsCache();
    } catch (error) {
      recsState.error = isStaticHosting()
        ? 'No recommendations snapshot is published yet. Run the Refresh data workflow or add a Custom Worker proxy in Settings.'
        : `${error.message} Start server.mjs, then refresh.`;
    } finally {
      recsState.loading = false;
      recsState.lastLoadAt = Date.now();
      renderRecommendations();
      renderTopRecommendations();
    }
  })();

  recsState.loadPromise = promise.finally(() => { recsState.loadPromise = null; });
  return recsState.loadPromise;
}

function recsRatingGroup(rating) {
  const text = String(rating || '').toLowerCase();
  if (/\b(strong buy|buy|accumulate|add|outperform|overweight)\b/.test(text)) return 'Buy';
  if (/\b(strong sell|sell|reduce|underperform|underweight)\b/.test(text)) return 'Sell';
  if (/\b(hold|neutral|market perform|equal weight|equalweight)\b/.test(text)) return 'Hold';
  return 'Other';
}

function recsRatingClass(rating) {
  const group = recsRatingGroup(rating);
  if (group === 'Buy') return 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300';
  if (group === 'Sell') return 'bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-300';
  if (group === 'Hold') return 'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300';
  return 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300';
}

function getFilteredRecommendations() {
  const filters = recsState.filters;
  const query = filters.search.trim().toLowerCase();
  const watchlist = new Set(appState.stocks.map(stock => stock.symbol));
  let list = recsState.items.filter(rec => {
    if (query) {
      const haystack = [rec.symbol, rec.name, rec.broker, rec.rating, rec.title].join(' ').toLowerCase();
      if (!haystack.includes(query)) return false;
    }
    if (filters.broker !== 'all' && rec.broker !== filters.broker) return false;
    if (filters.rating !== 'all' && recsRatingGroup(rec.rating) !== filters.rating) return false;
    if (filters.source === 'Trendlyne' && !/trendlyne/i.test(rec.source)) return false;
    if (filters.source === 'Google News' && !/news/i.test(rec.source)) return false;
    if (filters.universe === 'nifty' && !rec.inNifty50) return false;
    if (filters.universe === 'watchlist' && !watchlist.has(rec.symbol)) return false;
    if (filters.upside !== 'all') {
      if (filters.upside === 'none' && rec.upsidePct !== null) return false;
      if (filters.upside === 'positive' && !(rec.upsidePct > 0)) return false;
      if (filters.upside === 'ten' && !(rec.upsidePct > 10)) return false;
      if (filters.upside === 'twentyfive' && !(rec.upsidePct > 25)) return false;
      if (filters.upside === 'negative' && !(rec.upsidePct < 0)) return false;
    }
    return true;
  });

  const numeric = (value, fallback) => (Number.isFinite(value) ? value : fallback);
  list = [...list].sort((a, b) => {
    switch (filters.sort) {
      case 'upside_desc':
        return numeric(b.upsidePct, -99999) - numeric(a.upsidePct, -99999);
      case 'upside_asc':
        return numeric(a.upsidePct, 99999) - numeric(b.upsidePct, 99999);
      case 'target_desc':
        return (b.target || 0) - (a.target || 0);
      case 'symbol_asc':
        return a.symbol.localeCompare(b.symbol);
      case 'broker_asc':
        return a.broker.localeCompare(b.broker) || a.symbol.localeCompare(b.symbol);
      case 'date_desc':
      default:
        return String(b.reportDate || '').localeCompare(String(a.reportDate || ''))
          || b.target - a.target;
    }
  });
  return { rows: list, total: recsState.items.length };
}

function populateRecsBrokers() {
  const select = $('recsBroker');
  if (!select) return;
  const brokers = [...new Set(recsState.items.map(rec => rec.broker).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b));
  const current = recsState.filters.broker;
  select.innerHTML = ['<option value="all">All brokers</option>']
    .concat(brokers.map(broker => `<option value="${escapeHtml(broker)}">${escapeHtml(broker)}</option>`))
    .join('');
  select.value = brokers.includes(current) ? current : 'all';
  recsState.filters.broker = select.value;
}

function renderRecsSummary(rows) {
  const total = recsState.items.length;
  const brokers = new Set(recsState.items.map(rec => rec.broker).filter(Boolean));
  const upsides = recsState.items
    .map(rec => rec.upsidePct)
    .filter(value => Number.isFinite(value))
    .sort((a, b) => a - b);
  const median = upsides.length
    ? upsides[Math.floor((upsides.length - 1) / 2)]
    : null;
  const latest = recsState.items
    .map(rec => rec.reportDate)
    .filter(Boolean)
    .sort()
    .pop();

  const count = $('recsCount');
  if (count) count.textContent = String(total);
  const countNote = $('recsCountNote');
  if (countNote) {
    countNote.textContent = recsState.loading
      ? 'Fetching broker research…'
      : recsState.fetchedAt
        ? `Updated ${formatTimeIST(recsState.fetchedAt)} IST · ${rows.length} shown`
        : 'No data loaded yet';
  }
  const brokersEl = $('recsBrokers');
  if (brokersEl) brokersEl.textContent = String(brokers.size);
  const medianEl = $('recsMedianUpside');
  if (medianEl) medianEl.textContent = median === null ? '—' : `${median > 0 ? '+' : ''}${median.toFixed(1)}%`;
  const latestEl = $('recsLatest');
  if (latestEl) latestEl.textContent = latest ? formatDateDDMMYYYY(latest) : '—';

  const tabCount = $('tabRecsCount');
  if (tabCount) tabCount.textContent = total ? String(total) : '—';
}

function renderRecsStatus() {
  const trendlyne = recsState.sources?.trendlyne;
  const news = recsState.sources?.news;
  const trendlyneEl = $('recsTrendlyneMeta');
  const newsEl = $('recsNewsMeta');
  const note = $('recsDataNote');

  if (trendlyneEl) {
    const count = trendlyne?.count ?? recsState.items.filter(rec => /trendlyne/i.test(rec.source)).length;
    const stale = trendlyne?.stale ? ' · cached' : trendlyne?.cached ? ' · cached' : '';
    trendlyneEl.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-indigo-500"></span> Trendlyne: ${escapeHtml(String(count))}${escapeHtml(stale)}`;
    if (trendlyne?.source) trendlyneEl.title = trendlyne.source;
  }
  if (newsEl) {
    const count = news?.count ?? recsState.items.filter(rec => /news/i.test(rec.source)).length;
    const stale = news?.stale ? ' · cached' : news?.cached ? ' · cached' : '';
    newsEl.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-amber-500"></span> News: ${escapeHtml(String(count))}${escapeHtml(stale)}`;
    if (news?.source) newsEl.title = news.source;
  }

  if (!note) return;
  const messages = [...recsState.notes];
  if (recsState.liveQuotes) messages.unshift(`${recsState.liveQuotes} live NSE quotes merged; other CMPs use report LTP.`);
  if (recsState.error) messages.unshift(recsState.error);
  const failedSources = [trendlyne, news].filter(Boolean)
    .reduce((sum, source) => sum + (source.errors?.length || 0), 0);
  if (failedSources) messages.push(`${failedSources} source request(s) failed; cached data kept where possible.`);
  if (messages.length) {
    note.textContent = messages.join(' ');
    note.classList.remove('hidden');
  } else {
    note.textContent = '';
    note.classList.add('hidden');
  }
}

function renderRecommendations() {
  const body = $('recsTableBody');
  if (!body) return;
  const { rows, total } = getFilteredRecommendations();
  const empty = $('recsEmptyState');
  const wrap = $('recsTableWrap');
  const watchlist = new Set(appState.stocks.map(stock => stock.symbol));

  if (recsState.loading && !recsState.items.length) {
    body.innerHTML = `<tr><td colspan="9" class="py-10 px-4 text-center text-slate-500 dark:text-slate-400">
      <i class="ph-bold ph-spinner-gap inline-block animate-spin mr-1.5"></i> Loading broker recommendations from Trendlyne and news headlines…
      <div class="text-[10px] mt-1 text-slate-400">First load can take a little longer while NSE quotes are merged.</div>
    </td></tr>`;
  } else if (recsState.error && !recsState.items.length) {
    body.innerHTML = `<tr><td colspan="9" class="py-10 px-4 text-center text-rose-600 dark:text-rose-400">
      <i class="ph-bold ph-warning-circle inline-block mr-1.5"></i> ${escapeHtml(recsState.error)}
    </td></tr>`;
  } else if (!rows.length) {
    body.innerHTML = '';
  } else {
    body.innerHTML = rows.map((rec, index) => {
      const upside = rec.upsidePct;
      const upsideClass = upside === null ? 'text-slate-400' : upside > 0 ? 'text-emerald-600' : upside < 0 ? 'text-rose-600' : 'text-slate-500';
      const live = /NSE MCP/i.test(rec.ltpSource);
      const cmpCell = rec.ltp
        ? `<div class="font-mono font-bold">${formatINR(rec.ltp)}</div>
           <div class="text-[9px] ${live ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}" title="${escapeHtml(rec.ltpSource || 'LTP published with the report')}">
             ${live ? 'live NSE' : 'report LTP'}
           </div>`
        : '<span class="text-slate-400">—</span>';
      const targetCell = `<a href="${escapeHtml(rec.url || '#')}" target="_blank" rel="noopener noreferrer" class="font-mono font-bold text-emerald-700 dark:text-emerald-400 hover:underline" title="Open the source report or article">${formatINR(rec.target)}</a>`;
      const sourceCell = rec.url
        ? `<a href="${escapeHtml(rec.url)}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1 font-semibold ${/trendlyne/i.test(rec.source) ? 'text-indigo-600 dark:text-indigo-400' : 'text-amber-600 dark:text-amber-400'} hover:underline">
             ${escapeHtml(rec.publisher || rec.source)}
             <i class="ph-bold ph-arrow-up-right text-[10px]"></i>
           </a>`
        : `<span class="font-semibold">${escapeHtml(rec.publisher || rec.source)}</span>`;
      const action = watchlist.has(rec.symbol)
        ? '<span class="inline-flex w-7 h-7 items-center justify-center rounded-lg bg-emerald-50 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-300" title="Already in watchlist"><i class="ph-bold ph-check-circle"></i></span>'
        : `<button type="button" data-action="quick-add" data-symbol="${escapeHtml(rec.symbol)}" class="inline-flex w-7 h-7 items-center justify-center rounded-lg bg-sky-50 dark:bg-sky-950 text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900" title="Add ${escapeHtml(rec.symbol)} to watchlist"><i class="ph-bold ph-plus"></i></button>`;

      return `<tr class="hover:bg-amber-50/40 dark:hover:bg-slate-800/40 transition align-top">
        <td class="py-2.5 px-3 cursor-pointer" data-action="row-rec" data-rec-id="${escapeHtml(rec.id)}" title="Open all details for ${escapeHtml(rec.symbol)}">
          <div class="flex items-start gap-2">
            <span class="text-[10px] text-slate-400 font-mono pt-0.5 w-5 text-right">${index + 1}</span>
            <div class="min-w-0">
              <div class="font-extrabold font-mono text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                ${escapeHtml(rec.symbol)}
                ${rec.inNifty50 ? '<span class="px-1 py-0.5 rounded bg-sky-50 dark:bg-sky-950 text-sky-600 dark:text-sky-300 text-[8px] font-bold" title="Nifty 50 constituent">N50</span>' : ''}
              </div>
              <div class="text-[10px] text-slate-500 dark:text-slate-400 max-w-[190px] truncate" title="${escapeHtml(rec.name)}">${escapeHtml(rec.name)}</div>
            </div>
          </div>
        </td>
        <td class="py-2.5 px-2">
          <div class="font-bold text-[11px]">${escapeHtml(rec.broker)}</div>
          <div class="text-[9px] text-slate-400 truncate max-w-[140px]" title="${escapeHtml(rec.title)}">${escapeHtml(rec.source)}</div>
        </td>
        <td class="py-2.5 px-2"><span class="inline-block px-2 py-0.5 rounded-md text-[10px] font-bold ${recsRatingClass(rec.rating)}">${escapeHtml(rec.rating)}</span></td>
        <td class="py-2.5 px-2 text-right">${cmpCell}</td>
        <td class="py-2.5 px-2 text-right">${targetCell}</td>
        <td class="py-2.5 px-2 text-right font-mono font-bold ${upsideClass}">${upside === null ? '—' : formatPct(upside)}</td>
        <td class="py-2.5 px-2 text-[10px] font-mono text-slate-500 dark:text-slate-400">${escapeHtml(formatDateDDMMYYYY(rec.reportDate))}</td>
        <td class="py-2.5 px-2 text-[10px]">${sourceCell}</td>
        <td class="py-2.5 px-2 text-center no-print">
          <div class="inline-flex items-center gap-1">
            <button type="button" data-action="open-details" data-symbol="${escapeHtml(rec.symbol)}" class="inline-flex w-7 h-7 items-center justify-center rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700" title="Open ${escapeHtml(rec.symbol)} details"><i class="ph-bold ph-eye"></i></button>
            ${action}
          </div>
        </td>
      </tr>`;
    }).join('');
  }

  if (empty) empty.classList.toggle('hidden', rows.length > 0 || total === 0 || (recsState.loading && !recsState.items.length));
  if (wrap) wrap.classList.toggle('hidden', recsState.viewMode !== 'table' || (rows.length === 0 && total > 0));

  renderRecsAltViews(rows);
  renderRecsSummary(rows);
  renderRecsStatus();

  const rowCount = $('recsRowCount');
  if (rowCount) {
    rowCount.textContent = total
      ? rows.length === total
        ? `Showing all ${total} recommendations`
        : `Showing ${rows.length} of ${total} recommendations`
      : 'Showing 0 recommendations';
  }
}

function recsTileHtml(rec) {
  const upside = rec.upsidePct;
  const upsideClass = upside === null ? 'text-slate-400' : upside > 0 ? 'text-emerald-600' : upside < 0 ? 'text-rose-600' : 'text-slate-500';
  return `<div class="cursor-pointer rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2 shadow-xs hover:shadow-md transition" data-action="row-rec" data-rec-id="${escapeHtml(rec.id)}" title="Open all details for ${escapeHtml(rec.symbol)}">
    <div class="flex items-start justify-between gap-1">
      <span class="font-extrabold font-mono text-[11px] truncate">${escapeHtml(rec.symbol)}</span>
      <span class="inline-block px-1.5 py-0.5 rounded text-[8px] font-bold ${recsRatingClass(rec.rating)} flex-shrink-0">${escapeHtml(rec.rating)}</span>
    </div>
    <div class="text-[9px] text-slate-400 truncate">${escapeHtml(rec.broker)}</div>
    <div class="mt-1 flex items-center justify-between gap-1 text-[10px] font-mono">
      <span>${rec.ltp ? formatINR(rec.ltp) : '—'}</span>
      <span class="text-emerald-600 dark:text-emerald-400">T ${formatINR(rec.target)}</span>
    </div>
    <div class="text-[9px] font-mono font-bold ${upsideClass}">${upside === null ? 'No upside' : `${formatPct(upside)} upside`}</div>
  </div>`;
}

function recsCardHtml(rec) {
  const upside = rec.upsidePct;
  const upsideClass = upside === null ? 'text-slate-400' : upside > 0 ? 'text-emerald-600' : upside < 0 ? 'text-rose-600' : 'text-slate-500';
  return `<div class="cursor-pointer rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 shadow-xs hover:shadow-md transition" data-action="row-rec" data-rec-id="${escapeHtml(rec.id)}" title="Open all details for ${escapeHtml(rec.symbol)}">
    <div class="flex items-start justify-between gap-2">
      <div class="min-w-0">
        <div class="font-extrabold font-mono text-sm flex items-center gap-1.5">
          ${escapeHtml(rec.symbol)}
          ${rec.inNifty50 ? '<span class="px-1 py-0.5 rounded bg-sky-50 dark:bg-sky-950 text-sky-600 dark:text-sky-300 text-[8px] font-bold">N50</span>' : ''}
        </div>
        <div class="text-[10px] text-slate-500 dark:text-slate-400 truncate" title="${escapeHtml(rec.name)}">${escapeHtml(rec.name)}</div>
      </div>
      <span class="inline-block px-2 py-0.5 rounded-md text-[9px] font-bold ${recsRatingClass(rec.rating)} flex-shrink-0">${escapeHtml(rec.rating)}</span>
    </div>
    <div class="text-[10px] font-bold text-slate-600 dark:text-slate-300 mt-1 truncate">${escapeHtml(rec.broker)}</div>
    <div class="grid grid-cols-3 gap-1 mt-2 text-center font-mono text-[10px]">
      <div><div class="text-slate-400 text-[8px] uppercase">CMP</div><div class="font-bold">${rec.ltp ? formatINR(rec.ltp) : '—'}</div></div>
      <div><div class="text-slate-400 text-[8px] uppercase">Target</div><div class="font-bold text-emerald-600 dark:text-emerald-400">${formatINR(rec.target)}</div></div>
      <div><div class="text-slate-400 text-[8px] uppercase">Upside</div><div class="font-bold ${upsideClass}">${upside === null ? '—' : formatPct(upside)}</div></div>
    </div>
    <div class="mt-1.5 pt-1.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-[9px] text-slate-400 font-mono">
      <span>Report ${rec.reportDate ? formatDateDDMMYYYY(rec.reportDate) : 'n/a'}</span>
      <span class="truncate">${escapeHtml(rec.publisher || rec.source)}</span>
    </div>
  </div>`;
}

function renderRecsAltViews(rows) {
  const tiles = $('recsTiles');
  if (tiles) {
    tiles.innerHTML = rows.map(recsTileHtml).join('');
    tiles.classList.toggle('hidden', recsState.viewMode !== 'tiles' || rows.length === 0);
  }
  const cards = $('recsCards');
  if (cards) {
    cards.innerHTML = rows.map(recsCardHtml).join('');
    cards.classList.toggle('hidden', recsState.viewMode !== 'cards' || rows.length === 0);
  }
}

function resetRecsFilters() {
  recsState.filters = {
    search: '',
    broker: 'all',
    rating: 'all',
    source: 'all',
    universe: 'all',
    upside: 'all',
    sort: 'date_desc'
  };
  const values = {
    recsSearch: '',
    recsBroker: 'all',
    recsRating: 'all',
    recsSource: 'all',
    recsUniverse: 'all',
    recsUpside: 'all',
    recsSort: 'date_desc'
  };
  for (const [id, value] of Object.entries(values)) {
    const el = $(id);
    if (el) el.value = value;
  }
  renderRecommendations();
}

function setupRecsEvents() {
  $$('[data-recs-view]').forEach(button => {
    button.addEventListener('click', () => {
      recsState.viewMode = button.dataset.recsView;
      $$('[data-recs-view]').forEach(item => item.classList.toggle('sub-active', item === button));
      renderRecommendations();
    });
  });

  $('btnRecsRefresh')?.addEventListener('click', async event => {
    const icon = $('recsRefreshIcon');
    icon?.classList.add('animate-spin');
    try {
      await loadRecommendations(true);
      showToast('Recommendations refreshed.', 'success');
    } finally {
      icon?.classList.remove('animate-spin');
    }
  });

  $('recsSearch')?.addEventListener('input', event => {
    recsState.filters.search = event.target.value.slice(0, 100);
    renderRecommendations();
  });

  const selectFilters = {
    recsBroker: 'broker',
    recsRating: 'rating',
    recsSource: 'source',
    recsUniverse: 'universe',
    recsUpside: 'upside',
    recsSort: 'sort'
  };
  for (const [id, key] of Object.entries(selectFilters)) {
    $(id)?.addEventListener('change', event => {
      recsState.filters[key] = event.target.value;
      renderRecommendations();
    });
  }

  $('btnRecsReset')?.addEventListener('click', resetRecsFilters);

  const sortButtons = {
    symbol: 'symbol_asc',
    broker: 'broker_asc',
    target: 'target_desc',
    upside: 'upside_desc',
    date: 'date_desc'
  };
  $$('[data-recs-sort]').forEach(button => {
    button.addEventListener('click', () => {
      const value = sortButtons[button.dataset.recsSort] || 'date_desc';
      recsState.filters.sort = value;
      const select = $('recsSort');
      if (select) select.value = value;
      renderRecommendations();
    });
  });
}

// ---------------------------------------------------------------------------
// IPO tracker (NSE + InvestorGain + Chittorgarh)
// ---------------------------------------------------------------------------

const IPO_CACHE_KEY = 'nse_ipo_cache_v1';
const IPO_FRESH_MS = 5 * 60 * 1000;
const IPO_SCORE_CONCURRENCY = 3;

const ipoState = {
  items: [],
  counts: { open: 0, upcoming: 0, closed: 0, total: 0 },
  sources: null,
  fetchedAt: null,
  loading: false,
  error: null,
  notices: [],
  details: {},
  detailErrors: {},
  detailPromises: {},
  scoreQueue: [],
  scoreActive: 0,
  statusTab: 'current',
  verdictFilter: 'all',
  filters: { search: '', type: 'all', sort: 'close_asc' },
  recFilters: { gmp: 'all', sub: 'all', score: 'all' },
  lastLoadAt: 0,
  loadPromise: null
};

let ipoDetailToken = 0;
let ipoDetailId = null;

function ipoMoney(value) {
  const n = toNumber(value);
  if (n === null) return '—';
  return `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}

function ipoCr(value) {
  const n = toNumber(value);
  if (n === null) return '—';
  return `${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })} Cr`;
}

function ipoX(value) {
  const n = toNumber(value);
  if (n === null) return '—';
  return `${n.toFixed(2)}×`;
}

function ipoStatusPill(status) {
  const meta = {
    open: ['Open', 'ipo-status-open', 'ph-fire'],
    upcoming: ['Upcoming', 'ipo-status-upcoming', 'ph-calendar-plus'],
    listed: ['Listed', 'ipo-status-listed', 'ph-check-circle'],
    closed: ['Closed', 'ipo-status-closed', 'ph-archive'],
    unknown: ['Unknown', 'ipo-status-closed', 'ph-question']
  }[status] || ['Unknown', 'ipo-status-closed', 'ph-question'];
  return `<span class="ipo-status-pill ${meta[1]}"><i class="ph-bold ${meta[2]} mr-0.5"></i>${meta[0]}</span>`;
}

function ipoTypeBadge(type) {
  return `<span class="ipo-type-badge">${escapeHtml(type || 'Mainboard')}</span>`;
}

function ipoVerdictClass(verdict) {
  return verdict === 'APPLY' ? 'verdict-apply' : verdict === 'AVOID' ? 'verdict-avoid' : 'verdict-neutral';
}

function ipoVerdictColor(verdict) {
  if (verdict === 'APPLY') return '#16a34a';
  if (verdict === 'AVOID') return '#dc2626';
  return '#ea580c';
}

function ipoVerdictPill(score) {
  if (!score) return '<span class="text-slate-400">—</span>';
  if (score.score === null || score.score === undefined) {
    return `<span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-bold text-slate-500 dark:text-slate-400" style="background:#f1f5f9;border:1px solid #e2e8f0" title="Not enough financial or valuation data for a score">N/A${score.lowConfidence ? ' <i class="ph-bold ph-warning text-[9px]"></i>' : ''}</span>`;
  }
  const verdict = score.verdict || 'NEUTRAL';
  const cls = score.verdict === 'APPLY'
    ? 'background:#dcfce7;color:#065f46;border:1px solid #bbf7d0'
    : score.verdict === 'AVOID'
      ? 'background:#fee2e2;color:#b91c1c;border:1px solid #fecaca'
      : 'background:#fef3c7;color:#92400e;border:1px solid #fcd34d';
  const low = score.lowConfidence ? ' <i class="ph-bold ph-warning text-[9px]" title="Low confidence — critical data is missing"></i>' : '';
  return `<span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-bold" style="${cls}">${escapeHtml(verdict)}${score.score === null ? '' : ` ${score.score}`}${low}</span>`;
}

function ipoScoreFor(id) {
  return ipoState.details[id]?.score || null;
}

function ipoScoringTargets() {
  return ipoState.items.filter(item => item.status === 'open' || item.status === 'upcoming');
}

function sanitizeIpoRecord(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const name = String(raw.name || '').trim().slice(0, 180);
  if (!name) return null;
  const id = String(raw.id || name).trim().slice(0, 120) || 'ipo';
  const classified = classifyIpoStatus(raw, todayIST());
  const status = classified === 'unknown' && ['open', 'upcoming', 'closed', 'listed', 'unknown'].includes(raw.status)
    ? raw.status
    : classified;
  return {
    id,
    name,
    companyName: String(raw.companyName || '').slice(0, 180),
    symbol: String(raw.symbol || '').toUpperCase().slice(0, 24),
    series: String(raw.series || '').slice(0, 12),
    type: raw.type === 'SME' ? 'SME' : 'Mainboard',
    status,
    statusCode: String(raw.statusCode || '').slice(0, 4),
    statusText: String(raw.statusText || '').slice(0, 60),
    openDate: String(raw.openDate || '').slice(0, 10),
    closeDate: String(raw.closeDate || '').slice(0, 10),
    boaDate: String(raw.boaDate || '').slice(0, 10),
    listingDate: String(raw.listingDate || '').slice(0, 10),
    priceLow: toNumber(raw.priceLow),
    priceHigh: toNumber(raw.priceHigh ?? raw.price),
    lotSize: toNumber(raw.lotSize),
    issueSizeCr: toNumber(raw.issueSizeCr),
    issueSizeShares: toNumber(raw.issueSizeShares),
    issueType: String(raw.issueType || '').slice(0, 80),
    gmp: toNumber(raw.gmp),
    gmpPct: toNumber(raw.gmpPct),
    gmpTrend: String(raw.gmpTrend || '').slice(0, 20),
    gmpDown: toNumber(raw.gmpDown),
    gmpUp: toNumber(raw.gmpUp),
    subscription: toNumber(raw.subscription),
    rating: toNumber(raw.rating),
    anchor: Boolean(raw.anchor),
    updatedOn: String(raw.updatedOn || '').slice(0, 40),
    gmpUrl: safeIpoUrl(raw.gmpUrl, 'https://www.investorgain.com', ['investorgain.com']),
    chittorgarhUrl: safeIpoUrl(raw.chittorgarhUrl, 'https://www.chittorgarh.com', ['chittorgarh.com']),
    estimatedListingPrice: toNumber(raw.estimatedListingPrice),
    estimatedGainPct: toNumber(raw.estimatedGainPct)
  };
}

function sanitizeIpoDetail(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const base = sanitizeIpoRecord(raw);
  if (!base) return null;
  const detail = {
    ...base,
    companyName: String(raw.companyName || base.name).slice(0, 180),
    freshIssueCr: toNumber(raw.freshIssueCr),
    ofsCr: toNumber(raw.ofsCr),
    marketCapCr: toNumber(raw.marketCapCr),
    registrar: String(raw.registrar || '').slice(0, 180),
    leadManagers: String(raw.leadManagers || '').slice(0, 300),
    promoters: String(raw.promoters || '').slice(0, 300),
    businessOverview: String(raw.businessOverview || '').slice(0, 4000),
    objectives: String(raw.objectives || '').slice(0, 4000),
    saleType: String(raw.saleType || '').slice(0, 80),
    listingAt: String(raw.listingAt || '').slice(0, 80),
    shareholding: raw.shareholding && typeof raw.shareholding === 'object' ? {
      promoterPre: String(raw.shareholding.promoterPre || '').slice(0, 12),
      promoterPost: String(raw.shareholding.promoterPost || '').slice(0, 12),
      publicPost: String(raw.shareholding.publicPost || '').slice(0, 12)
    } : null,
    financials: (Array.isArray(raw.financials) ? raw.financials : []).slice(0, 8).map(item => ({
      period: String(item?.period || '').slice(0, 40),
      revenue: toNumber(item?.revenue),
      pat: toNumber(item?.pat),
      ebitda: toNumber(item?.ebitda),
      assets: toNumber(item?.assets),
      netWorth: toNumber(item?.netWorth),
      borrowings: toNumber(item?.borrowings)
    })),
    peers: (Array.isArray(raw.peers) ? raw.peers : []).slice(0, 20).map(peer => ({
      name: String(peer?.name || '').slice(0, 140),
      issueType: String(peer?.issueType || '').slice(0, 30),
      issueSize: String(peer?.issueSize || '').slice(0, 40),
      issuePrice: toNumber(peer?.issuePrice),
      pe: toNumber(peer?.pe),
      listingGainPct: toNumber(peer?.listingGainPct)
    })),
    gmpHistory: (Array.isArray(raw.gmpHistory) ? raw.gmpHistory : []).slice(0, 120).map(item => ({
      gmp: toNumber(item?.gmp),
      time: String(item?.time || '').slice(0, 60),
      trend: String(item?.trend || '').slice(0, 20)
    })),
    subscriptionDetail: raw.subscriptionDetail && typeof raw.subscriptionDetail === 'object' ? {
      qib: toNumber(raw.subscriptionDetail.qib),
      nii: toNumber(raw.subscriptionDetail.nii),
      retail: toNumber(raw.subscriptionDetail.retail),
      employee: toNumber(raw.subscriptionDetail.employee),
      shareholder: toNumber(raw.subscriptionDetail.shareholder),
      total: toNumber(raw.subscriptionDetail.total)
    } : null,
    valuation: raw.valuation && typeof raw.valuation === 'object' ? {
      peRatio: toNumber(raw.valuation.peRatio),
      pbRatio: toNumber(raw.valuation.pbRatio),
      peerMedianPe: toNumber(raw.valuation.peerMedianPe)
    } : null,
    score: raw.score && typeof raw.score === 'object' ? raw.score : null,
    detailSources: raw.detailSources && typeof raw.detailSources === 'object' ? raw.detailSources : {},
    detailErrors: Array.isArray(raw.detailErrors) ? raw.detailErrors.slice(0, 20).map(error => ({
      source: String(error?.source || 'Source').slice(0, 60),
      error: String(error?.error || '').slice(0, 240)
    })) : [],
    fetchedAt: String(raw.fetchedAt || '').slice(0, 40)
  };
  return detail;
}

function loadIpoCache() {
  try {
    const raw = localStorage.getItem(IPO_CACHE_KEY);
    if (!raw) return;
    const cached = JSON.parse(raw);
    if (!Array.isArray(cached?.items) || !cached.items.length) return;
    const fetchedAt = cached.fetchedAt || null;
    if (fetchedAt && Date.now() - Date.parse(fetchedAt) > 24 * 60 * 60 * 1000) return;
    ipoState.items = cached.items.map(sanitizeIpoRecord).filter(Boolean);
    ipoState.fetchedAt = fetchedAt;
    ipoState.sources = cached.sources && typeof cached.sources === 'object' ? cached.sources : null;
    const counts = cached.counts && typeof cached.counts === 'object' ? cached.counts : {};
    ipoState.counts = {
      open: Number(counts.open) || ipoState.items.filter(item => item.status === 'open').length,
      upcoming: Number(counts.upcoming) || ipoState.items.filter(item => item.status === 'upcoming').length,
      closed: Number(counts.closed) || ipoState.items.filter(item => item.status === 'closed' || item.status === 'listed').length,
      total: Number(counts.total) || ipoState.items.length
    };
    if (cached.details && typeof cached.details === 'object') {
      for (const [id, detail] of Object.entries(cached.details)) {
        const clean = sanitizeIpoDetail(detail);
        if (clean) ipoState.details[id] = clean;
      }
    }
  } catch {
    // Cache is best-effort.
  }
}

function saveIpoCache() {
  try {
    const details = {};
    for (const [id, detail] of Object.entries(ipoState.details)) {
      if (ipoState.items.some(item => item.id === id)) details[id] = detail;
    }
    localStorage.setItem(IPO_CACHE_KEY, JSON.stringify({
      items: ipoState.items,
      counts: ipoState.counts,
      sources: ipoState.sources,
      fetchedAt: ipoState.fetchedAt,
      details
    }));
  } catch {
    // Cache is best-effort.
  }
}

function ipoApiUrl(id, force) {
  if (!window.location.protocol.startsWith('http')) return '';
  const base = id
    ? `${window.location.origin}/api/ipos/${encodeURIComponent(id)}`
    : `${window.location.origin}/api/ipos`;
  return force ? `${base}?refresh=1` : base;
}

async function fetchIpoList(force = false) {
  if (isStaticHosting()) {
    const data = await fetchStaticSnapshot('ipos.json', force);
    if (!data || !Array.isArray(data.ipos)) throw new Error('IPO snapshot is not available yet.');
    return data;
  }
  const url = ipoApiUrl('', force);
  if (!url) throw new Error('IPO data needs the local server.');
  try {
    const response = await fetch(url, { cache: 'no-store' });
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      // Fall through to the status error.
    }
    if (!response.ok) throw new Error(payload?.detail || payload?.error || `HTTP ${response.status}`);
    return payload;
  } catch (error) {
    if (/HTTP (404|405)/.test(error.message)) {
      const data = await fetchStaticSnapshot('ipos.json', force);
      if (data && Array.isArray(data.ipos)) return data;
    }
    throw error;
  }
}

async function fetchIpoDetailApi(id, force = false) {
  if (isStaticHosting()) {
    const data = await fetchStaticSnapshot('ipos.json', force);
    const detail = data?.details?.[id];
    if (!detail) throw new Error('No saved analysis for this IPO yet.');
    return detail;
  }
  const url = ipoApiUrl(id, force);
  if (!url) throw new Error('IPO details need the local server.');
  try {
    const response = await fetch(url, { cache: 'no-store' });
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      // Fall through to the status error.
    }
    if (!response.ok) throw new Error(payload?.detail || payload?.error || `HTTP ${response.status}`);
    return payload;
  } catch (error) {
    if (/HTTP (404|405)/.test(error.message)) {
      const data = await fetchStaticSnapshot('ipos.json', force);
      if (data?.details?.[id]) return data.details[id];
    }
    throw error;
  }
}

async function loadIpos(force = false) {
  if (ipoState.loadPromise) return ipoState.loadPromise;
  const fresh = ipoState.fetchedAt
    && Date.now() - Date.parse(ipoState.fetchedAt) < IPO_FRESH_MS
    && ipoState.items.length > 0;
  if (!force && fresh) {
    renderIpos();
    scheduleIpoScoring();
    return Promise.resolve();
  }

  ipoState.loading = true;
  ipoState.error = null;
  ipoState.notices = [];
  renderIpos();

  const promise = (async () => {
    try {
      const data = await fetchIpoList(force);
      ipoState.items = (Array.isArray(data.ipos) ? data.ipos : [])
        .map(sanitizeIpoRecord)
        .filter(Boolean)
        .sort((a, b) => {
          const order = { open: 0, upcoming: 1, listed: 2, closed: 3, unknown: 4 };
          return (order[a.status] ?? 9) - (order[b.status] ?? 9)
            || String(a.closeDate || '9999').localeCompare(String(b.closeDate || '9999'))
            || a.name.localeCompare(b.name);
        });
      const computed = {
        open: ipoState.items.filter(item => item.status === 'open').length,
        upcoming: ipoState.items.filter(item => item.status === 'upcoming').length,
        closed: ipoState.items.filter(item => item.status === 'closed' || item.status === 'listed').length,
        total: ipoState.items.length
      };
      ipoState.counts = computed;
      ipoState.sources = data.sources && typeof data.sources === 'object' ? data.sources : null;
      ipoState.fetchedAt = typeof data.fetchedAt === 'string' ? data.fetchedAt : new Date().toISOString();
      ipoState.notices = Array.isArray(data.errors) && data.errors.length
        ? [`${data.errors.length} source request(s) failed: ${data.errors.slice(0, 2).map(error => error.source || 'source').join(', ')}.`]
        : [];
      if (isStaticHosting()) ipoState.notices.push('Static snapshot — refreshed by the scheduled data workflow.');
      if (data.details && typeof data.details === 'object') {
        for (const [id, detail] of Object.entries(data.details)) {
          const clean = sanitizeIpoDetail(detail);
          if (clean) ipoState.details[id] = clean;
        }
      }
      saveIpoCache();
    } catch (error) {
      ipoState.error = isStaticHosting()
        ? 'No IPO snapshot is published yet. Run the Refresh data workflow or open Settings to add a proxy.'
        : `${error.message} Start server.mjs, then refresh.`;
    } finally {
      ipoState.loading = false;
      ipoState.lastLoadAt = Date.now();
      renderIpos();
      scheduleIpoScoring();
    }
  })();

  ipoState.loadPromise = promise.finally(() => { ipoState.loadPromise = null; });
  return ipoState.loadPromise;
}

function scheduleIpoScoring() {
  const queued = new Set(ipoState.scoreQueue);
  for (const item of ipoScoringTargets()) {
    if (ipoState.details[item.id] || ipoState.detailErrors[item.id] || ipoState.detailPromises[item.id] || queued.has(item.id)) continue;
    ipoState.scoreQueue.push(item.id);
    queued.add(item.id);
  }
  pumpIpoScoring();
}

function pumpIpoScoring() {
  while (ipoState.scoreActive < IPO_SCORE_CONCURRENCY && ipoState.scoreQueue.length) {
    const id = ipoState.scoreQueue.shift();
    if (!id || ipoState.details[id] || ipoState.detailErrors[id]) continue;
    ipoState.scoreActive++;
    loadIpoDetail(id, false)
      .catch(() => {})
      .finally(() => {
        ipoState.scoreActive--;
        pumpIpoScoring();
      });
  }
}

async function loadIpoDetail(id, force = false) {
  if (!id) throw new Error('Missing IPO identifier.');
  if (!force && ipoState.details[id]) return ipoState.details[id];
  if (ipoState.detailPromises[id]) return ipoState.detailPromises[id];
  const promise = (async () => {
    if (force) {
      delete ipoState.detailErrors[id];
      delete ipoState.details[id];
    }
    try {
      const data = await fetchIpoDetailApi(id, force);
      const detail = sanitizeIpoDetail(data);
      if (!detail) throw new Error('IPO analysis response was empty.');
      ipoState.details[id] = detail;
      delete ipoState.detailErrors[id];
      saveIpoCache();
      renderIpos();
      return detail;
    } catch (error) {
      ipoState.detailErrors[id] = String(error.message || error);
      ipoState.notices = [...new Set([...ipoState.notices, `Could not score ${id}: ${String(error.message || error)}`])];
      renderIpos();
      throw error;
    } finally {
      delete ipoState.detailPromises[id];
    }
  })();
  ipoState.detailPromises[id] = promise;
  return promise;
}

function ipoRowsForStatus() {
  if (ipoState.statusTab === 'current') return ipoState.items.filter(item => item.status === 'open');
  if (ipoState.statusTab === 'upcoming') return ipoState.items.filter(item => item.status === 'upcoming');
  return ipoState.items.filter(item => item.status === 'closed' || item.status === 'listed');
}

function filteredIpoRows() {
  const { search, type, sort } = ipoState.filters;
  const needle = search.trim().toLowerCase();
  const rows = ipoRowsForStatus().filter(item => {
    if (type !== 'all' && item.type !== type) return false;
    if (!needle) return true;
    return `${item.name} ${item.companyName} ${item.symbol}`.toLowerCase().includes(needle);
  });

  const byDate = (a, b) => String(a || '9999-12-31').localeCompare(String(b || '9999-12-31'));
  rows.sort((a, b) => {
    if (sort === 'gmp_desc') return (b.gmpPct ?? -Infinity) - (a.gmpPct ?? -Infinity) || a.name.localeCompare(b.name);
    if (sort === 'sub_desc') return (b.subscription ?? -Infinity) - (a.subscription ?? -Infinity) || a.name.localeCompare(b.name);
    if (sort === 'score_desc') {
      const sa = ipoScoreFor(a.id)?.score ?? -Infinity;
      const sb = ipoScoreFor(b.id)?.score ?? -Infinity;
      return sb - sa || a.name.localeCompare(b.name);
    }
    if (sort === 'name_asc') return a.name.localeCompare(b.name);
    if (sort === 'open_asc') return byDate(a.openDate, b.openDate) || a.name.localeCompare(b.name);
    return byDate(a.closeDate, b.closeDate) || a.name.localeCompare(b.name);
  });
  return rows;
}

function renderIpoSummary() {
  const open = ipoState.counts.open || ipoState.items.filter(item => item.status === 'open').length;
  const upcoming = ipoState.counts.upcoming || ipoState.items.filter(item => item.status === 'upcoming').length;
  const active = ipoScoringTargets();
  const analysed = active.filter(item => ipoState.details[item.id]);
  const scored = active.filter(item => {
    const score = ipoScoreFor(item.id);
    return score && score.score !== null && score.score !== undefined;
  });
  const applies = scored.filter(item => ipoScoreFor(item.id)?.verdict === 'APPLY').length;
  const avoids = scored.filter(item => ipoScoreFor(item.id)?.verdict === 'AVOID').length;
  const gmpRows = (active.length ? active : ipoState.items).filter(item => item.gmpPct !== null);
  const subRows = (active.length ? active : ipoState.items).filter(item => item.subscription !== null);
  const topGmp = gmpRows.slice().sort((a, b) => b.gmpPct - a.gmpPct)[0] || null;
  const topSub = subRows.slice().sort((a, b) => b.subscription - a.subscription)[0] || null;
  const scoredNote = scored.length
    ? `of ${scored.length} scored`
    : active.length
      ? (analysed.length === active.length ? 'Not enough data' : 'Scoring IPOs…')
      : 'No current IPOs';

  const set = (id, text) => {
    const el = $(id);
    if (el) el.textContent = text;
  };
  set('ipoSumOpen', String(open));
  set('ipoSumOpenNote', open ? 'Bidding now' : 'No open issues');
  set('ipoSumUpcoming', String(upcoming));
  set('ipoSumUpcomingNote', upcoming ? 'Opening soon' : 'Nothing scheduled');
  set('ipoSumGmp', topGmp ? ipoMoney(topGmp.gmp) : '—');
  set('ipoSumGmpNote', topGmp ? `${topGmp.name} · ${formatPct(topGmp.gmpPct)}` : 'Grey market premium');
  set('ipoSumSub', topSub ? ipoX(topSub.subscription) : '—');
  set('ipoSumSubNote', topSub ? topSub.name : 'Overall bids');
  set('ipoSumApply', scored.length ? String(applies) : '—');
  set('ipoSumApplyNote', scoredNote);
  set('ipoSumAvoid', scored.length ? String(avoids) : '—');
  set('ipoSumAvoidNote', scoredNote);

  set('ipoTabCurrentCount', String(ipoState.counts.open || 0));
  set('ipoTabUpcomingCount', String(ipoState.counts.upcoming || 0));
  set('ipoTabClosedCount', String(ipoState.counts.closed || 0));
  set('tabIposCount', open ? String(open) : upcoming ? String(upcoming) : String(ipoState.counts.total || 0));
}

function renderIpoStatus() {
  const sources = ipoState.sources;
  const sourceEl = $('ipoSourcesMeta');
  if (sourceEl) {
    const bits = [];
    if (sources) {
      if (sources.nse) bits.push(['NSE', sources.nse.ok]);
      if (sources.investorgain) bits.push(['InvestorGain', sources.investorgain.ok]);
      if (sources.chittorgarh) bits.push(['Chittorgarh', sources.chittorgarh.ok]);
    }
    sourceEl.innerHTML = bits.length
      ? `<i class="ph-bold ph-database text-[10px]"></i> ${bits.map(([name, ok]) => `<span class="${ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}">${escapeHtml(name)} ${ok ? '✓' : '✕'}</span>`).join(' · ')}`
      : '<span class="w-1.5 h-1.5 rounded-full bg-slate-400"></span> Sources: waiting for data';
  }
  const updatedEl = $('ipoUpdatedMeta');
  if (updatedEl) {
    updatedEl.innerHTML = `<i class="ph-bold ph-clock"></i> Updated: ${escapeHtml(ipoState.loading ? 'loading…' : ipoState.fetchedAt ? `${formatTimeIST(ipoState.fetchedAt)} IST` : '—')}`;
  }
  const note = $('ipoDataNote');
  if (note) {
    const messages = [...ipoState.notices];
    if (ipoState.error) messages.unshift(ipoState.error);
    if (!ipoState.items.length && !ipoState.loading && !ipoState.error) {
      messages.push('No IPO records returned. Try Refresh IPO Data.');
    }
    note.textContent = messages.join(' ');
    note.classList.toggle('hidden', !messages.length);
  }
}

function renderIpos() {
  renderIpoSummary();
  renderIpoStatus();
  renderIpoTable();
  renderIpoCards();
  renderIpoRecommendations();
}

function renderIpoTable() {
  const body = $('ipoTableBody');
  if (!body) return;
  const rows = filteredIpoRows();
  const empty = $('ipoEmptyState');

  if (ipoState.loading && !ipoState.items.length) {
    body.innerHTML = `<tr><td colspan="16" class="py-10 px-4 text-center text-slate-500 dark:text-slate-400">
      <i class="ph-bold ph-spinner-gap inline-block animate-spin mr-1.5"></i> Loading IPO issues from NSE, InvestorGain and Chittorgarh…
      <div class="text-[10px] mt-1 text-slate-400">Scores are computed from company financials, valuation, demand and GMP.</div>
    </td></tr>`;
  } else if (ipoState.error && !ipoState.items.length) {
    body.innerHTML = `<tr><td colspan="16" class="py-10 px-4 text-center text-rose-600 dark:text-rose-400">
      <i class="ph-bold ph-warning-circle inline-block mr-1.5"></i> ${escapeHtml(ipoState.error)}
    </td></tr>`;
  } else if (!rows.length) {
    body.innerHTML = '';
  } else {
    body.innerHTML = rows.map(item => {
      const detail = ipoState.details[item.id] || null;
      const score = detail?.score || null;
      const sub = detail?.subscriptionDetail || {};
      const scoreCell = score
        ? ipoVerdictPill(score)
        : ipoState.detailErrors[item.id]
          ? `<button type="button" data-action="retry-ipo-detail" data-ipo-id="${escapeHtml(item.id)}" class="text-[10px] font-bold text-rose-600 hover:underline" title="${escapeHtml(ipoState.detailErrors[item.id])}">Retry</button>`
          : (item.status === 'open' || item.status === 'upcoming')
            ? '<span class="text-[10px] text-slate-400"><i class="ph-bold ph-spinner-gap inline-block animate-spin"></i> scoring</span>'
            : '<span class="text-slate-400">—</span>';
      const gmpClass = item.gmp === null && item.gmpPct === null ? 'text-slate-400' : 'ipo-gmp';
      const subClass = item.subscription === null ? 'text-slate-400' : item.subscription >= 1 ? 'ipo-sub-up' : 'ipo-sub-down';
      const investment = item.priceHigh && item.lotSize ? item.priceHigh * item.lotSize : null;
      return `<tr class="hover:bg-emerald-50/40 dark:hover:bg-slate-800/40 focus:bg-emerald-50/60 dark:focus:bg-slate-800/60 transition align-top cursor-pointer outline-none" data-action="open-ipo" data-ipo-id="${escapeHtml(item.id)}" tabindex="0" aria-label="Open ${escapeHtml(item.name)} details">
        <td class="py-2.5 px-3">
          <button type="button" data-action="open-ipo" data-ipo-id="${escapeHtml(item.id)}" class="text-left group">
            <div class="font-extrabold text-[12px] text-slate-900 dark:text-slate-100 group-hover:text-emerald-700 dark:group-hover:text-emerald-400 flex items-center gap-1.5">
              ${escapeHtml(item.name)}
              ${item.symbol ? `<span class="text-[9px] font-mono text-slate-400">${escapeHtml(item.symbol)}</span>` : ''}
            </div>
            <div class="mt-0.5 flex items-center gap-1.5 flex-wrap">
              ${ipoStatusPill(item.status)}
              ${item.issueType ? `<span class="text-[9px] text-slate-400">${escapeHtml(item.issueType)}</span>` : ''}
            </div>
          </button>
        </td>
        <td class="py-2.5 px-2">${ipoTypeBadge(item.type)}</td>
        <td class="py-2.5 px-2 font-mono text-[10px]">${escapeHtml(formatDateDDMMYYYY(item.openDate))}</td>
        <td class="py-2.5 px-2 font-mono text-[10px]">${escapeHtml(formatDateDDMMYYYY(item.closeDate))}</td>
        <td class="py-2.5 px-2 text-right font-mono text-[10px]">${item.priceLow || item.priceHigh ? `${ipoMoney(item.priceLow)} – ${ipoMoney(item.priceHigh)}` : '—'}</td>
        <td class="py-2.5 px-2 text-right font-mono text-[10px]">${item.lotSize ? item.lotSize.toLocaleString('en-IN') : '—'}</td>
        <td class="py-2.5 px-2 text-right font-mono text-[10px]">${investment ? ipoMoney(investment) : '—'}</td>
        <td class="py-2.5 px-2 text-right font-mono text-[10px] ${gmpClass}">${ipoMoney(item.gmp)}</td>
        <td class="py-2.5 px-2 text-right font-mono text-[10px] ${gmpClass}">${item.gmpPct === null ? '—' : formatPct(item.gmpPct)}</td>
        <td class="py-2.5 px-2 text-right font-mono text-[10px] ${subClass}">${ipoX(item.subscription)}</td>
        <td class="py-2.5 px-2 text-right font-mono text-[10px]">${sub.qib === undefined || sub.qib === null ? '—' : ipoX(sub.qib)}</td>
        <td class="py-2.5 px-2 text-right font-mono text-[10px]">${sub.nii === undefined || sub.nii === null ? '—' : ipoX(sub.nii)}</td>
        <td class="py-2.5 px-2 text-right font-mono text-[10px]">${sub.retail === undefined || sub.retail === null ? '—' : ipoX(sub.retail)}</td>
        <td class="py-2.5 px-2 text-[10px]">${item.listingDate ? escapeHtml(formatDateDDMMYYYY(item.listingDate)) : escapeHtml(item.statusText || '—')}</td>
        <td class="py-2.5 px-2 text-right text-[10px] font-mono">
          ${item.estimatedListingPrice ? `<div class="font-bold">${ipoMoney(item.estimatedListingPrice)}</div><div class="${item.estimatedGainPct !== null && item.estimatedGainPct >= 0 ? 'text-emerald-600' : 'text-rose-600'} text-[9px]">${item.estimatedGainPct === null ? '' : formatPct(item.estimatedGainPct)}</div>` : '—'}
        </td>
        <td class="py-2.5 px-2 text-center">${scoreCell}</td>
      </tr>`;
    }).join('');
  }

  if (empty) {
    empty.classList.toggle('hidden', rows.length > 0
      || (ipoState.loading && !ipoState.items.length)
      || (ipoState.error && !ipoState.items.length));
  }
  const rowCount = $('ipoRowCount');
  if (rowCount) {
    const total = ipoRowsForStatus().length;
    rowCount.textContent = total
      ? rows.length === total
        ? `Showing all ${total} IPOs`
        : `Showing ${rows.length} of ${total} IPOs`
      : 'Showing 0 IPOs';
  }
}

function ipoCardHtml(item) {
  const detail = ipoState.details[item.id] || null;
  const score = detail?.score || null;
  const gmpClass = item.gmp === null && item.gmpPct === null ? 'text-slate-400' : 'ipo-gmp';
  const investment = item.priceHigh && item.lotSize ? item.priceHigh * item.lotSize : null;
  return `<div class="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 shadow-xs hover:shadow-md focus:ring-2 focus:ring-emerald-400 transition cursor-pointer outline-none" data-action="open-ipo" data-ipo-id="${escapeHtml(item.id)}" role="button" tabindex="0" aria-label="Open ${escapeHtml(item.name)} details" title="Open ${escapeHtml(item.name)} analysis">
    <div class="flex items-start justify-between gap-2">
      <div class="min-w-0">
        <div class="font-extrabold text-[12px] truncate">${escapeHtml(item.name)}</div>
        <div class="text-[9px] text-slate-400 font-mono">${escapeHtml(item.symbol || '—')} · ${escapeHtml(item.type)}</div>
      </div>
      ${ipoStatusPill(item.status)}
    </div>
    <div class="grid grid-cols-3 gap-1 mt-2 text-center font-mono text-[10px]">
      <div><div class="text-slate-400 text-[8px] uppercase">Band</div><div class="font-bold">${item.priceHigh ? ipoMoney(item.priceHigh) : '—'}</div></div>
      <div><div class="text-slate-400 text-[8px] uppercase">GMP</div><div class="font-bold ${gmpClass}">${item.gmp === null ? '—' : ipoMoney(item.gmp)}</div></div>
      <div><div class="text-slate-400 text-[8px] uppercase">Sub.</div><div class="font-bold">${ipoX(item.subscription)}</div></div>
    </div>
    <div class="mt-2 flex items-center justify-between gap-2 text-[9px] text-slate-500 dark:text-slate-400 font-mono">
      <span>${escapeHtml(formatDateDDMMYYYY(item.openDate))} → ${escapeHtml(formatDateDDMMYYYY(item.closeDate))}</span>
      <span>${investment ? ipoMoney(investment) : '—'}</span>
    </div>
    <div class="mt-2 pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
      <span class="text-[9px] ${gmpClass}">${item.gmpPct === null ? 'GMP n/a' : `${formatPct(item.gmpPct)} GMP`}</span>
      ${score ? ipoVerdictPill(score) : '<span class="text-[9px] text-slate-400">Tap for score</span>'}
    </div>
  </div>`;
}

function renderIpoCards() {
  const wrap = $('ipoCards');
  if (!wrap) return;
  const rows = filteredIpoRows();
  wrap.innerHTML = rows.map(ipoCardHtml).join('');
}

function renderIpoRecommendations() {
  const body = $('ipoRecTableBody');
  if (!body) return;
  const targets = ipoScoringTargets();
  const analysed = targets.filter(item => ipoState.details[item.id]);
  const scored = analysed.filter(item => {
    const score = ipoScoreFor(item.id);
    return score && score.score !== null && score.score !== undefined;
  });
  const pending = targets.length - analysed.length;
  const noData = analysed.length - scored.length;
  const progress = $('ipoScoreProgress');
  if (progress) {
    if (targets.length) {
      progress.textContent = pending
        ? `Analysing ${analysed.length}/${targets.length}…`
        : noData
          ? `${scored.length} scored · ${noData} without enough data`
          : `${scored.length} IPOs scored`;
      progress.classList.remove('hidden');
    } else {
      progress.classList.add('hidden');
    }
  }

  const rows = scored.filter(item => {
    const score = ipoScoreFor(item.id);
    if (ipoState.verdictFilter !== 'all' && score.verdict !== ipoState.verdictFilter) return false;
    if (ipoState.recFilters.gmp !== 'all' && (item.gmpPct === null || item.gmpPct < Number(ipoState.recFilters.gmp))) return false;
    if (ipoState.recFilters.sub !== 'all' && (item.subscription === null || item.subscription < Number(ipoState.recFilters.sub))) return false;
    if (ipoState.recFilters.score !== 'all' && (score.score === null || score.score < Number(ipoState.recFilters.score))) return false;
    return true;
  }).sort((a, b) => (ipoScoreFor(b.id)?.score ?? -1) - (ipoScoreFor(a.id)?.score ?? -1));

  const empty = $('ipoRecEmpty');
  if (!rows.length) {
    body.innerHTML = '';
    if (empty) {
      empty.classList.remove('hidden');
      empty.innerHTML = scored.length
        ? 'No scored IPOs match these filters. Clear a filter to see the rest.'
        : pending
          ? `<i class="ph-bold ph-spinner-gap inline-block animate-spin mr-1.5"></i> Analysing ${targets.length} current and upcoming IPOs. This can take a few seconds on a local server.`
          : analysed.length
            ? 'No IPO has enough financial and valuation data for a numeric score yet. Open an issue to see what is missing.'
            : 'No scored IPOs yet. Open an IPO’s details to run the fundamental score.';
    }
    return;
  }
  if (empty) empty.classList.add('hidden');

  body.innerHTML = rows.map(item => {
    const detail = ipoState.details[item.id];
    const score = detail.score;
    const gmpClass = item.gmp === null && item.gmpPct === null ? 'text-slate-400' : 'ipo-gmp';
    const subClass = item.subscription === null ? 'text-slate-400' : item.subscription >= 1 ? 'ipo-sub-up' : 'ipo-sub-down';
    const fill = score.verdict === 'APPLY' ? 'score-fill-apply' : score.verdict === 'AVOID' ? 'score-fill-avoid' : 'score-fill-neutral';
    return `<tr class="hover:bg-amber-50/40 dark:hover:bg-slate-800/40 focus:bg-amber-50/60 dark:focus:bg-slate-800/60 transition cursor-pointer outline-none" data-action="open-ipo" data-ipo-id="${escapeHtml(item.id)}" tabindex="0" aria-label="Open ${escapeHtml(item.name)} analysis">
      <td class="py-2.5 px-3">
        <button type="button" data-action="open-ipo" data-ipo-id="${escapeHtml(item.id)}" class="text-left group">
          <div class="font-extrabold text-[11px] group-hover:text-emerald-700 dark:group-hover:text-emerald-400">${escapeHtml(item.name)}</div>
          <div class="text-[9px] text-slate-400 font-mono">${escapeHtml(item.symbol || item.type)} · closes ${escapeHtml(formatDateDDMMYYYY(item.closeDate))}</div>
        </button>
      </td>
      <td class="py-2.5 px-2 text-right font-mono text-[10px] ${gmpClass}">${item.gmp === null ? '—' : `${ipoMoney(item.gmp)}`}<div class="text-[9px]">${item.gmpPct === null ? '' : formatPct(item.gmpPct)}</div></td>
      <td class="py-2.5 px-2 text-right font-mono text-[10px] ${subClass}">${ipoX(item.subscription)}</td>
      <td class="py-2.5 px-2 text-right">
        <div class="font-mono font-extrabold text-[12px]">${score.score === null ? '—' : score.score}<span class="text-[9px] text-slate-400">/100</span></div>
        <div class="score-bar mt-0.5"><div class="score-fill ${fill}" style="width:${score.score === null ? 0 : score.score}%"></div></div>
      </td>
      <td class="py-2.5 px-2">${ipoVerdictPill(score)}${score.lowConfidence ? '<div class="text-[8px] text-amber-600 dark:text-amber-400 font-bold mt-0.5">LOW CONFIDENCE</div>' : ''}</td>
      <td class="py-2.5 px-2 text-center">
        <button type="button" data-action="open-ipo" data-ipo-id="${escapeHtml(item.id)}" class="inline-flex w-7 h-7 items-center justify-center rounded-lg bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900" title="Open full analysis"><i class="ph-bold ph-eye"></i></button>
      </td>
    </tr>`;
  }).join('');
}

function resetIpoFilters() {
  ipoState.filters = { search: '', type: 'all', sort: 'close_asc' };
  ['ipoSearch', 'ipoType', 'ipoSort'].forEach(id => {
    const el = $(id);
    if (!el) return;
    el.value = id === 'ipoSearch' ? '' : id === 'ipoSort' ? 'close_asc' : 'all';
  });
  renderIpos();
}

function setupIpoEvents() {
  $$('[data-action="ipo-summary"]').forEach(tile => {
    tile.addEventListener('keydown', event => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      openIpoSummaryModal(tile.dataset.ipoSummary);
    });
  });

  $$('[data-ipo-tab]').forEach(button => {
    button.addEventListener('click', () => {
      ipoState.statusTab = button.dataset.ipoTab;
      $$('[data-ipo-tab]').forEach(item => item.classList.toggle('sub-active', item === button));
      renderIpos();
    });
  });

  $$('[data-ipo-verdict]').forEach(button => {
    button.addEventListener('click', () => {
      ipoState.verdictFilter = button.dataset.ipoVerdict;
      $$('[data-ipo-verdict]').forEach(item => item.classList.toggle('sub-active', item === button));
      renderIpoRecommendations();
    });
  });

  $('btnIposRefresh')?.addEventListener('click', async () => {
    const icon = $('iposRefreshIcon');
    icon?.classList.add('animate-spin');
    try {
      await loadIpos(true);
      showToast(ipoState.error ? ipoState.error : 'IPO data refreshed.', ipoState.error ? 'warning' : 'success');
    } finally {
      icon?.classList.remove('animate-spin');
    }
  });

  $('ipoSearch')?.addEventListener('input', event => {
    ipoState.filters.search = event.target.value.slice(0, 100);
    renderIpoTable();
    renderIpoCards();
  });

  $('ipoType')?.addEventListener('change', event => {
    ipoState.filters.type = event.target.value;
    renderIpoTable();
    renderIpoCards();
  });

  $('ipoSort')?.addEventListener('change', event => {
    ipoState.filters.sort = event.target.value;
    renderIpoTable();
    renderIpoCards();
  });

  $('btnIpoReset')?.addEventListener('click', resetIpoFilters);

  const recSelects = {
    ipoRecMinGmp: 'gmp',
    ipoRecMinSub: 'sub',
    ipoRecMinScore: 'score'
  };
  for (const [id, key] of Object.entries(recSelects)) {
    $(id)?.addEventListener('change', event => {
      ipoState.recFilters[key] = event.target.value;
      renderIpoRecommendations();
    });
  }
}

function ipoDetailItem(label, value, tone = '') {
  return `<div class="modal-detail-item"><span class="k">${escapeHtml(label)}</span><span class="v ${tone}">${value}</span></div>`;
}

function ipoDetailSection(title, icon, inner, tone = 'slate') {
  return `<section class="rounded-xl border border-${tone}-200 dark:border-${tone}-900/40 bg-${tone}-50/40 dark:bg-${tone}-950/10 p-3">
    <h4 class="text-[10px] font-extrabold uppercase tracking-wide text-${tone}-700 dark:text-${tone}-300 mb-2 flex items-center gap-1.5"><i class="ph-bold ${icon}"></i> ${escapeHtml(title)}</h4>
    ${inner}
  </section>`;
}

function ipoSparkline(values, color) {
  const list = (Array.isArray(values) ? values : []).filter(value => Number.isFinite(value));
  if (list.length < 2) return '<div class="text-[10px] text-slate-400 py-4 text-center">Not enough GMP history to draw a chart.</div>';
  const width = 320;
  const height = 76;
  const pad = 6;
  const min = Math.min(...list);
  const max = Math.max(...list);
  const span = max - min || 1;
  const points = list.map((value, index) => {
    const x = pad + (index / (list.length - 1)) * (width - pad * 2);
    const y = pad + (1 - (value - min) / span) * (height - pad * 2);
    return [x, y];
  });
  const line = points.map(point => `${point[0].toFixed(1)},${point[1].toFixed(1)}`).join(' ');
  const area = `${pad},${height - pad} ${line} ${width - pad},${height - pad}`;
  return `<svg viewBox="0 0 ${width} ${height}" class="w-full h-20" preserveAspectRatio="none" role="img" aria-label="GMP history chart">
    <polygon points="${area}" fill="${color}" opacity="0.13"></polygon>
    <polyline points="${line}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"></polyline>
  </svg>
  <div class="flex justify-between text-[9px] text-slate-400 font-mono mt-0.5"><span>Low ${ipoMoney(min)}</span><span>Latest ${ipoMoney(list[list.length - 1])}</span><span>High ${ipoMoney(max)}</span></div>`;
}

function ipoSubscriptionBars(detail) {
  const sub = detail.subscriptionDetail || {};
  const entries = [
    ['QIB', sub.qib],
    ['NII / HNI', sub.nii],
    ['Retail', sub.retail],
    ['Employee', sub.employee],
    ['Shareholder', sub.shareholder],
    ['Overall', sub.total]
  ].filter(([, value]) => value !== null && value !== undefined && Number.isFinite(Number(value)));
  if (!entries.length) return '<div class="text-[10px] text-slate-400">No category-wise subscription data yet.</div>';
  const max = Math.max(...entries.map(([, value]) => Number(value)), 1);
  return entries.map(([label, raw]) => {
    const value = Number(raw);
    const width = Math.max(3, Math.min(100, (value / Math.max(max, 1)) * 100));
    const color = value >= 1 ? '#10b981' : value >= 0.5 ? '#f59e0b' : '#ef4444';
    return `<div class="mb-1.5 last:mb-0">
      <div class="flex items-center justify-between text-[10px] font-mono mb-0.5"><span class="font-bold">${escapeHtml(label)}</span><span style="color:${color}">${ipoX(value)}</span></div>
      <div class="h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden"><div style="width:${width.toFixed(1)}%;background:${color}" class="h-full rounded-full"></div></div>
    </div>`;
  }).join('');
}

function ipoReasonsList(title, items, type) {
  if (!Array.isArray(items) || !items.length) return '';
  const icon = type === 'positive' ? 'ph-check-circle text-emerald-500' : type === 'negative' ? 'ph-x-circle text-rose-500' : 'ph-warning text-amber-500';
  return `<div class="mt-2">
    <div class="text-[9px] font-extrabold uppercase tracking-wide text-slate-400 mb-1">${escapeHtml(title)}</div>
    <ul class="space-y-1 text-[11px]">${items.map(text => `<li class="flex items-start gap-1.5"><i class="ph-bold ${icon} text-[11px] mt-0.5 flex-shrink-0"></i><span>${escapeHtml(text)}</span></li>`).join('')}</ul>
  </div>`;
}

function ipoDetailLoadingHtml(item) {
  return `<div class="space-y-3">
    <div class="skeleton h-5 w-2/3"></div>
    <div class="skeleton h-24 w-full"></div>
    <div class="skeleton h-40 w-full"></div>
    <div class="text-center text-[11px] text-slate-500 dark:text-slate-400 py-2">
      <i class="ph-bold ph-spinner-gap inline-block animate-spin mr-1.5"></i>
      Scoring ${escapeHtml(item?.name || 'IPO')} from financials, valuation, demand, GMP and management data…
    </div>
  </div>`;
}

function renderIpoDetailBody(detail, item) {
  const score = detail.score;
  const valuation = detail.valuation || {};
  const financials = (detail.financials || []).slice();
  const annual = financials.filter(entry => /mar/i.test(entry.period));
  const ordered = (annual.length >= 2 ? annual : financials).slice().sort((a, b) => {
    const ta = Date.parse(a.period.replace(/(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})/, '$2 $1 $3'));
    const tb = Date.parse(b.period.replace(/(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})/, '$2 $1 $3'));
    return (Number.isFinite(ta) ? ta : 0) - (Number.isFinite(tb) ? tb : 0);
  });
  const history = (detail.gmpHistory || []).slice().reverse().filter(row => row.gmp !== null);
  const trendColor = detail.gmpTrend === 'Increasing' ? '#059669' : detail.gmpTrend === 'Decreasing' ? '#dc2626' : '#64748b';
  const issueBits = [
    ipoDetailItem('Price band', detail.priceLow || detail.priceHigh ? `${ipoMoney(detail.priceLow)} – ${ipoMoney(detail.priceHigh)}` : '—'),
    ipoDetailItem('Lot size', detail.lotSize ? detail.lotSize.toLocaleString('en-IN') : '—'),
    ipoDetailItem('Min investment', detail.lotSize && detail.priceHigh ? ipoMoney(detail.lotSize * detail.priceHigh) : '—'),
    ipoDetailItem('Issue size', ipoCr(detail.issueSizeCr)),
    ipoDetailItem('Fresh issue', ipoCr(detail.freshIssueCr)),
    ipoDetailItem('Offer for sale', ipoCr(detail.ofsCr)),
    ipoDetailItem('Market cap', ipoCr(detail.marketCapCr)),
    ipoDetailItem('Registrar', escapeHtml(detail.registrar || '—')),
    ipoDetailItem('Open / close', `${escapeHtml(formatDateDDMMYYYY(detail.openDate))} → ${escapeHtml(formatDateDDMMYYYY(detail.closeDate))}`),
    ipoDetailItem('Allotment / listing', `${escapeHtml(formatDateDDMMYYYY(detail.boaDate))} / ${escapeHtml(formatDateDDMMYYYY(detail.listingDate))}`),
    ipoDetailItem('Listing at', escapeHtml(detail.listingAt || '—')),
    ipoDetailItem('Anchor investor', detail.anchor ? 'Yes' : 'No / not disclosed')
  ].join('');

  const shareholderBits = detail.shareholding
    ? ipoDetailItem('Promoter pre-issue', escapeHtml(detail.shareholding.promoterPre || '—'))
      + ipoDetailItem('Promoter post-issue', escapeHtml(detail.shareholding.promoterPost || '—'))
      + ipoDetailItem('Public post-issue', escapeHtml(detail.shareholding.publicPost || '—'))
    : '';

  const scoreCategories = score?.categories?.length
    ? score.categories.map(category => {
      const pct = category.available && category.score !== null ? Math.round((category.score / category.max) * 100) : 0;
      const color = pct >= 75 ? '#22c55e' : pct >= 50 ? '#f59e0b' : '#ef4444';
      return `<div class="mb-1.5 last:mb-0">
        <div class="flex items-center justify-between text-[10px] font-mono"><span class="font-bold">${escapeHtml(category.label)}</span><span>${category.available ? `${category.score}/${category.max}` : 'N/A'}</span></div>
        <div class="h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden mt-0.5"><div style="width:${pct}%;background:${color}" class="h-full rounded-full"></div></div>
      </div>`;
    }).join('')
    : '<div class="text-[10px] text-slate-400">Score breakdown unavailable.</div>';

  const scoreBlock = score ? `<div class="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
    <div class="flex items-center justify-between gap-2 flex-wrap">
      <div class="flex items-baseline gap-1.5">
        <span class="text-2xl font-extrabold font-mono" style="color:${ipoVerdictColor(score.verdict)}">${score.score === null ? '—' : score.score}</span>
        <span class="text-[10px] text-slate-400 font-mono">/100</span>
        <span class="ml-1 text-xs font-extrabold ${ipoVerdictClass(score.verdict)}">${escapeHtml(score.verdict)}</span>
      </div>
      <div class="text-[9px] text-slate-500 dark:text-slate-400 text-right">
        <div>Confidence ${Math.round((score.confidence || 0) * 100)}%</div>
        <div>Thresholds: ${IPO_SCORE_THRESHOLDS.apply}+ APPLY · ${IPO_SCORE_THRESHOLDS.neutral}–${IPO_SCORE_THRESHOLDS.apply - 1} NEUTRAL · &lt;${IPO_SCORE_THRESHOLDS.neutral} AVOID</div>
      </div>
    </div>
    ${score.lowConfidence ? '<div class="mt-2 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 px-2 py-1.5 text-[10px] font-bold text-amber-700 dark:text-amber-300"><i class="ph-bold ph-warning mr-1"></i>LOW CONFIDENCE — critical financial, valuation or demand data is missing. Treat this verdict as indicative only.</div>' : ''}
    <div class="mt-2.5">${scoreCategories}</div>
    ${ipoReasonsList('Positives', score.positives, 'positive')}
    ${ipoReasonsList('Negatives', score.negatives, 'negative')}
    ${ipoReasonsList('Risks & missing data', score.risks, 'risk')}
    <div class="mt-2 text-[9px] text-slate-400">GMP is capped at 10 of 100 points and never decides the verdict on its own.</div>
  </div>` : '<div class="text-[11px] text-slate-400">Score unavailable for this issue.</div>';

  const financialTable = ordered.length
    ? `<div class="overflow-x-auto custom-scrollbar"><table class="w-full data-table text-left border-collapse text-[10px]">
        <thead class="bg-slate-100 dark:bg-slate-800/80 text-slate-500 dark:text-slate-400 uppercase text-[9px] tracking-wide"><tr>
          <th class="py-1.5 px-2">Period</th><th class="py-1.5 px-2 text-right">Revenue</th><th class="py-1.5 px-2 text-right">EBITDA</th><th class="py-1.5 px-2 text-right">PAT</th><th class="py-1.5 px-2 text-right">Net worth</th><th class="py-1.5 px-2 text-right">Borrowings</th>
        </tr></thead>
        <tbody class="divide-y divide-slate-100 dark:divide-slate-800">${ordered.slice().reverse().map(entry => `<tr>
          <td class="py-1.5 px-2 font-mono font-bold">${escapeHtml(entry.period || '—')}</td>
          <td class="py-1.5 px-2 text-right font-mono">${ipoCr(entry.revenue)}</td>
          <td class="py-1.5 px-2 text-right font-mono">${ipoCr(entry.ebitda)}</td>
          <td class="py-1.5 px-2 text-right font-mono ${entry.pat < 0 ? 'text-rose-600' : ''}">${ipoCr(entry.pat)}</td>
          <td class="py-1.5 px-2 text-right font-mono">${ipoCr(entry.netWorth)}</td>
          <td class="py-1.5 px-2 text-right font-mono">${ipoCr(entry.borrowings)}</td>
        </tr>`).join('')}</tbody></table></div>
      <div class="text-[9px] text-slate-400 mt-1">₹ crore. Annual (March) periods are used for growth and valuation when available.</div>`
    : '<div class="text-[10px] text-slate-400">Financial statements are not published on the linked source yet.</div>';

  const peerRows = (detail.peers || []).length
    ? `<div class="overflow-x-auto custom-scrollbar mt-2"><table class="w-full data-table text-left border-collapse text-[10px]">
        <thead class="bg-slate-100 dark:bg-slate-800/80 text-slate-500 dark:text-slate-400 uppercase text-[9px]"><tr><th class="py-1.5 px-2">Peer</th><th class="py-1.5 px-2 text-right">P/E</th><th class="py-1.5 px-2 text-right">Listing gain</th></tr></thead>
        <tbody class="divide-y divide-slate-100 dark:divide-slate-800">${detail.peers.map(peer => `<tr>
          <td class="py-1.5 px-2"><span class="font-bold">${escapeHtml(peer.name || '—')}</span><span class="text-[9px] text-slate-400 ml-1">${escapeHtml(peer.issueType || '')}</span></td>
          <td class="py-1.5 px-2 text-right font-mono">${peer.pe === null ? '—' : peer.pe.toFixed(2)}×</td>
          <td class="py-1.5 px-2 text-right font-mono ${peer.listingGainPct < 0 ? 'text-rose-600' : 'text-emerald-600'}">${peer.listingGainPct === null ? '—' : formatPct(peer.listingGainPct)}</td>
        </tr>`).join('')}</tbody></table></div>`
    : '<div class="text-[10px] text-slate-400 mt-1">No listed peer comparison found.</div>';

  const gmpTable = history.length
    ? `<div class="mt-2 max-h-40 overflow-y-auto custom-scrollbar"><table class="w-full text-left text-[10px]"><thead class="text-slate-400 uppercase text-[8px]"><tr><th class="py-1">Time</th><th class="py-1 text-right">GMP</th><th class="py-1 text-right">Trend</th></tr></thead><tbody>${history.slice(-12).reverse().map(row => `<tr class="border-t border-slate-100 dark:border-slate-800"><td class="py-1 font-mono text-slate-500">${escapeHtml(row.time || '—')}</td><td class="py-1 text-right font-mono font-bold ipo-gmp">${ipoMoney(row.gmp)}</td><td class="py-1 text-right text-slate-500">${escapeHtml(row.trend || '—')}</td></tr>`).join('')}</tbody></table></div>`
    : '';

  const sourceBits = Object.entries(detail.detailSources || {})
    .filter(([, value]) => value)
    .map(([key, value]) => `${escapeHtml({ list: 'List', company: 'Company', gmp: 'GMP', subscription: 'Subscription' }[key] || key)}: ${escapeHtml(value)}`);
  const sourceLine = sourceBits.length ? sourceBits.join(' · ') : 'InvestorGain + NSE India + Chittorgarh';
  const errorLine = (detail.detailErrors || []).length
    ? `<div class="mt-1 text-[9px] text-rose-600 dark:text-rose-400">${detail.detailErrors.map(error => `${escapeHtml(error.source)}: ${escapeHtml(error.error)}`).join(' · ')}</div>`
    : '';

  return `<div class="space-y-3">
    <div class="rounded-xl border border-emerald-200 dark:border-emerald-900/40 bg-emerald-50/50 dark:bg-emerald-950/10 p-3">
      <div class="flex flex-wrap items-center gap-2">
        ${ipoStatusPill(detail.status)}
        ${ipoTypeBadge(detail.type)}
        ${detail.symbol ? `<span class="text-[10px] font-mono font-bold text-slate-500">${escapeHtml(detail.symbol)}</span>` : ''}
        ${detail.updatedOn ? `<span class="text-[9px] text-slate-400 font-mono">source updated ${escapeHtml(detail.updatedOn)}</span>` : ''}
      </div>
      <div class="text-[11px] text-slate-600 dark:text-slate-300 mt-1.5">
        ${detail.businessOverview ? `<p class="leading-relaxed">${escapeHtml(detail.businessOverview)}</p>` : '<p class="text-slate-400">Business description is not published on the linked sources yet.</p>'}
      </div>
    </div>

    ${ipoDetailSection('Issue details', 'ph-info', `<div class="modal-detail-grid">${issueBits}</div>${detail.leadManagers ? `<div class="mt-2 text-[10px] text-slate-500 dark:text-slate-400"><span class="font-bold text-slate-400 uppercase text-[8px]">Lead managers</span><br>${escapeHtml(detail.leadManagers)}</div>` : ''}${detail.promoters ? `<div class="mt-1 text-[10px] text-slate-500 dark:text-slate-400"><span class="font-bold text-slate-400 uppercase text-[8px]">Promoters</span><br>${escapeHtml(detail.promoters)}</div>` : ''}${shareholderBits ? `<div class="modal-detail-grid mt-2">${shareholderBits}</div>` : ''}`, 'sky')}

    ${ipoDetailSection('AI-style score & verdict', 'ph-gauge', scoreBlock, 'emerald')}

    ${ipoDetailSection('Grey market premium (GMP)', 'ph-chart-line-up', `<div class="flex flex-wrap items-end justify-between gap-2">
      <div><div class="text-[9px] uppercase text-slate-400 font-bold">Latest GMP</div><div class="text-xl font-extrabold font-mono ${detail.gmp === null ? 'text-slate-400' : 'ipo-gmp'}">${ipoMoney(detail.gmp)} <span class="text-[11px]">${detail.gmpPct === null ? '' : formatPct(detail.gmpPct)}</span></div></div>
      <div class="text-right text-[10px] text-slate-500 dark:text-slate-400"><div>Trend: <b style="color:${trendColor}">${escapeHtml(detail.gmpTrend || 'Stable')}</b></div><div>Est. listing ${ipoMoney(detail.estimatedListingPrice)} (${detail.estimatedGainPct === null ? '—' : formatPct(detail.estimatedGainPct)})</div></div>
    </div>
    <div class="mt-2">${ipoSparkline(history.map(row => row.gmp), trendColor)}</div>
    ${gmpTable}
    <div class="text-[9px] text-slate-400 mt-1">GMP is unofficial and speculative. Source: InvestorGain GMP history. It is not a guarantee of listing gains.</div>`, 'purple')}

    ${ipoDetailSection('Subscription demand', 'ph-users-three', `${ipoSubscriptionBars(detail)}<div class="text-[9px] text-slate-400 mt-2">Source: NSE India bid details. 1× means the category is fully subscribed.</div>`, 'teal')}

    ${ipoDetailSection('Financial performance (₹ Cr)', 'ph-chart-bar', financialTable, 'amber')}

    ${ipoDetailSection('Valuation & peers', 'ph-scales', `<div class="modal-detail-grid">
      ${ipoDetailItem('P/E (annual PAT)', valuation.peRatio ? `${valuation.peRatio.toFixed(2)}×` : '—')}
      ${ipoDetailItem('P/B (latest net worth)', valuation.pbRatio ? `${valuation.pbRatio.toFixed(2)}×` : '—')}
      ${ipoDetailItem('Peer median P/E', valuation.peerMedianPe ? `${valuation.peerMedianPe.toFixed(2)}×` : '—')}
      ${ipoDetailItem('Market cap', ipoCr(detail.marketCapCr))}
    </div>${peerRows}`, 'indigo')}

    ${detail.objectives ? ipoDetailSection('Objects of the issue', 'ph-target', `<p class="text-[10px] leading-relaxed whitespace-pre-wrap max-h-40 overflow-y-auto custom-scrollbar">${escapeHtml(detail.objectives)}</p>`, 'slate') : ''}

    <div class="text-[9px] text-slate-400 border-t border-slate-200 dark:border-slate-800 pt-2">
      <div><b>Sources:</b> ${sourceLine}</div>
      <div>Analysis generated ${escapeHtml(detail.fetchedAt ? `${formatDateDDMMYYYY(detail.fetchedAt)} ${formatTimeIST(detail.fetchedAt)} IST` : 'just now')}. GMP and subscription change frequently; verify on the linked source before applying.</div>
      ${errorLine}
      <div class="mt-1 flex flex-wrap gap-2">
        ${detail.chittorgarhUrl ? `<a href="${escapeHtml(detail.chittorgarhUrl)}" target="_blank" rel="noopener noreferrer" class="font-bold text-blue-600 dark:text-blue-400 hover:underline">Chittorgarh details ↗</a>` : ''}
        ${detail.gmpUrl ? `<a href="${escapeHtml(detail.gmpUrl)}" target="_blank" rel="noopener noreferrer" class="font-bold text-blue-600 dark:text-blue-400 hover:underline">InvestorGain GMP ↗</a>` : ''}
        <button type="button" data-action="refresh-ipo-detail" data-ipo-id="${escapeHtml(detail.id)}" class="font-bold text-emerald-600 dark:text-emerald-400 hover:underline"><i class="ph-bold ph-arrows-clockwise"></i> Refresh analysis</button>
      </div>
    </div>
  </div>`;
}

async function openIpoDetails(id) {
  const item = ipoState.items.find(entry => entry.id === id);
  if (!item) {
    showToast('That IPO is no longer in the list. Refresh the IPO data.', 'warning');
    return;
  }
  if ($('modalSummary') && !$('modalSummary').classList.contains('hidden')) closeSummaryModal();
  ipoDetailId = id;
  const token = ++ipoDetailToken;
  const nameEl = $('ipoDetailName');
  const subEl = $('ipoDetailSub');
  const verdictEl = $('ipoDetailVerdict');
  const body = $('ipoDetailBody');
  if (nameEl) nameEl.textContent = item.name;
  if (subEl) subEl.textContent = `${item.type} · ${item.statusText || item.status} · ${item.symbol || 'symbol n/a'}`;
  if (verdictEl) {
    verdictEl.classList.add('hidden');
    verdictEl.className = 'hidden px-2 py-0.5 rounded-md text-[10px] font-bold';
  }
  if (body) body.innerHTML = ipoDetailLoadingHtml(item);
  openModal('modalIpoDetails');

  try {
    const detail = await loadIpoDetail(id, false);
    if (token !== ipoDetailToken || ipoDetailId !== id) return;
    if (verdictEl && detail.score) {
      verdictEl.className = `px-2 py-0.5 rounded-md text-[10px] font-bold ${detail.score.verdict === 'APPLY' ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300' : detail.score.verdict === 'AVOID' ? 'bg-rose-100 text-rose-700 dark:bg-rose-900/50 dark:text-rose-300' : 'bg-amber-100 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300'}`;
      verdictEl.textContent = `${detail.score.verdict} ${detail.score.score ?? ''}`.trim();
      verdictEl.classList.remove('hidden');
    }
    if (body) body.innerHTML = renderIpoDetailBody(detail, item);
  } catch (error) {
    if (token !== ipoDetailToken) return;
    if (body) {
      body.innerHTML = `<div class="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/20 p-4 text-center">
        <div class="text-2xl text-rose-500 mb-1"><i class="ph-bold ph-warning-circle"></i></div>
        <h4 class="text-sm font-extrabold">Could not score this IPO</h4>
        <p class="text-[11px] text-slate-500 dark:text-slate-400 mt-1">${escapeHtml(String(error.message || error))}${isStaticHosting() ? ' The static snapshot may not include this issue yet.' : ' Check your connection and try again.'}</p>
        <button type="button" data-action="retry-ipo-detail" data-ipo-id="${escapeHtml(id)}" class="mt-2 px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-bold hover:bg-rose-700"><i class="ph-bold ph-arrows-clockwise mr-1"></i>Retry</button>
      </div>`;
    }
  }
}

// ---------------------------------------------------------------------------
// High-fidelity custom dropdowns (progressive enhancement for <select>)
// ---------------------------------------------------------------------------

const customDropdowns = new Map();
let activeDropdown = null;
let dropdownIdCounter = 0;

function dropdownTitle(select) {
  const explicit = select.getAttribute('aria-label') || select.getAttribute('title');
  if (explicit) return explicit;
  const parent = select.closest('div, fieldset, label');
  const label = parent?.querySelector('label');
  const text = label?.textContent?.trim();
  if (text) return text.replace(/\s+/g, ' ').slice(0, 60);
  return 'Choose an option';
}

function dropdownLabel(select) {
  const option = select.selectedIndex >= 0 ? select.options[select.selectedIndex] : null;
  const text = option?.textContent?.replace(/\s+/g, ' ').trim();
  return text || 'Select…';
}

function visibleDropdownOptions(select) {
  return [...select.options]
    .filter(option => !option.hidden && option.style.display !== 'none')
    .map(option => ({ option, index: option.index, label: option.textContent.replace(/\s+/g, ' ').trim() }));
}

function renderDropdownMenu(dd, query = '') {
  const select = dd.select;
  const options = visibleDropdownOptions(select);
  const searchable = options.length > 7;
  dd.searchWrap.classList.toggle('hidden', !searchable);
  if (dd.search.value !== query) dd.search.value = query;

  const needle = query.trim().toLowerCase();
  const matched = options.filter(item => !needle || item.label.toLowerCase().includes(needle));
  let html = '';
  let openGroup = null;

  for (const item of matched) {
    const group = item.option.parentElement?.tagName === 'OPTGROUP'
      ? item.option.parentElement.label
      : null;
    if (group && group !== openGroup) {
      html += `<div class="px-2.5 pt-2 pb-1 text-[9px] font-extrabold uppercase tracking-widest text-slate-400 dark:text-slate-500">${escapeHtml(group)}</div>`;
    }
    openGroup = group;
    const selected = item.option.selected;
    const disabled = item.option.disabled;
    html += `<button type="button" role="option" id="${dd.menuId}-opt-${item.index}" data-option-index="${item.index}" aria-selected="${selected ? 'true' : 'false'}" ${disabled ? 'aria-disabled="true" disabled' : ''} class="custom-select-option w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl text-left text-xs font-semibold transition-colors duration-100 ${
      selected
        ? 'selected bg-sky-50 dark:bg-sky-950/60 text-sky-800 dark:text-sky-200'
        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
    } ${disabled ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'}">
      <span class="min-w-0 flex-1 truncate">${escapeHtml(item.label)}</span>
      ${selected ? '<i class="ph-bold ph-check text-sm text-sky-600 dark:text-sky-300 shrink-0"></i>' : ''}
    </button>`;
  }

  dd.optionsEl.innerHTML = html || `<div class="px-3 py-6 text-center text-xs text-slate-400 dark:text-slate-500">
    <i class="ph-bold ph-magnifying-glass mr-1"></i> No matching options
  </div>`;
  dd.highlight = -1;
  dd.optionsEl.setAttribute('aria-activedescendant', '');
}

function refreshDropdown(dd) {
  if (!dd) return;
  dd.labelEl.textContent = dropdownLabel(dd.select);
  dd.trigger.title = `${dropdownTitle(dd.select)}: ${dropdownLabel(dd.select)}`;
  dd.trigger.disabled = dd.select.disabled;
  dd.trigger.classList.toggle('opacity-50', dd.select.disabled);
  dd.trigger.classList.toggle('cursor-not-allowed', dd.select.disabled);
  if (!dd.menu.classList.contains('hidden')) {
    renderDropdownMenu(dd, dd.search.value);
    positionDropdownMenu(dd);
  }
}

function positionDropdownMenu(dd) {
  if (dd.menu.classList.contains('hidden')) return;
  const rect = dd.trigger.getBoundingClientRect();
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  const width = Math.min(Math.max(rect.width || 220, 200), Math.max(160, viewportWidth - 16));
  const left = Math.max(8, Math.min(rect.left, viewportWidth - width - 8));
  const headerHeight = dd.menuHeader ? dd.menuHeader.offsetHeight : 0;
  const searchHeight = dd.searchWrap.classList.contains('hidden') ? 0 : 52;
  const footerHeight = dd.menuFooter ? dd.menuFooter.offsetHeight : 0;
  const spaceBelow = viewportHeight - rect.bottom - 12;
  const spaceAbove = rect.top - 12;
  const openUp = spaceBelow < 250 && spaceAbove > spaceBelow;
  const available = Math.max(180, Math.min(440, openUp ? spaceAbove : spaceBelow));
  const optionHeight = Math.max(120, available - headerHeight - searchHeight - footerHeight);

  dd.menu.style.width = `${width}px`;
  dd.menu.style.left = `${left}px`;
  dd.menu.style.maxHeight = `${available}px`;
  dd.optionsEl.style.maxHeight = `${optionHeight}px`;

  // Measure after sizing, then flip above the trigger if there is more room.
  dd.menu.style.top = '0px';
  const measured = Math.min(available, dd.menu.getBoundingClientRect().height || available);
  const top = openUp ? Math.max(8, rect.top - measured - 6) : Math.min(rect.bottom + 6, viewportHeight - measured - 8);
  dd.menu.style.top = `${top}px`;
}

function setDropdownHighlight(dd, index) {
  const buttons = [...dd.optionsEl.querySelectorAll('.custom-select-option:not([disabled])')];
  buttons.forEach(button => button.classList.remove('is-active'));
  if (index < 0 || index >= buttons.length) {
    dd.highlight = -1;
    dd.optionsEl.setAttribute('aria-activedescendant', '');
    return;
  }
  dd.highlight = index;
  const button = buttons[index];
  button.classList.add('is-active');
  dd.optionsEl.setAttribute('aria-activedescendant', button.id);
  if (typeof button.scrollIntoView === 'function') button.scrollIntoView({ block: 'nearest' });
}

function openDropdown(dd) {
  if (!dd || dd.select.disabled) return;
  if (activeDropdown && activeDropdown !== dd) closeDropdown(activeDropdown, false);
  activeDropdown = dd;
  dd.menu.classList.remove('hidden');
  dd.trigger.setAttribute('aria-expanded', 'true');
  dd.trigger.classList.add('is-open');
  dd.search.value = '';
  renderDropdownMenu(dd, '');
  positionDropdownMenu(dd);
  const selected = [...dd.optionsEl.querySelectorAll('.custom-select-option')]
    .findIndex(button => button.getAttribute('aria-selected') === 'true');
  setDropdownHighlight(dd, selected >= 0 ? selected : 0);
  if (!dd.searchWrap.classList.contains('hidden')) {
    dd.search.focus({ preventScroll: true });
  } else {
    dd.optionsEl.focus({ preventScroll: true });
  }
}

function closeDropdown(dd, restoreFocus = true) {
  if (!dd) return;
  dd.menu.classList.add('hidden');
  dd.trigger.setAttribute('aria-expanded', 'false');
  dd.trigger.classList.remove('is-open');
  dd.optionsEl.setAttribute('aria-activedescendant', '');
  dd.highlight = -1;
  if (activeDropdown === dd) activeDropdown = null;
  if (restoreFocus) dd.trigger.focus({ preventScroll: true });
}

function chooseDropdownOption(dd, index) {
  const option = dd.select.options[index];
  if (!option || option.disabled) return;
  dd.select.selectedIndex = index;
  dd.select.dispatchEvent(new Event('change', { bubbles: true }));
  refreshDropdown(dd);
  closeDropdown(dd);
}

function enhanceSelect(select) {
  if (!(select instanceof HTMLSelectElement)) return;
  if (customDropdowns.has(select)) {
    refreshDropdown(customDropdowns.get(select));
    return;
  }

  const menuId = `customSelectMenu${++dropdownIdCounter}`;
  const originalClass = select.className;
  select.classList.add('custom-select-native');
  select.setAttribute('tabindex', '-1');
  select.setAttribute('aria-hidden', 'true');

  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = `${originalClass} custom-select-trigger flex items-center justify-between gap-2 min-w-0 text-left cursor-pointer transition-colors duration-150 hover:border-sky-400/80 focus:outline-none focus:ring-2 focus:ring-sky-500/40`;
  trigger.setAttribute('aria-haspopup', 'listbox');
  trigger.setAttribute('aria-expanded', 'false');
  trigger.setAttribute('aria-controls', `${menuId}-listbox`);
  trigger.innerHTML = `<span class="custom-select-value min-w-0 flex-1 truncate"></span><i class="ph-bold ph-caret-down custom-select-chevron text-[11px] opacity-60 shrink-0"></i>`;
  trigger.classList.remove('hidden');

  const menu = document.createElement('div');
  menu.id = menuId;
  menu.className = 'custom-select-menu fixed z-[9999] hidden';
  menu.setAttribute('role', 'presentation');
  menu.setAttribute('aria-label', dropdownTitle(select));
  menu.innerHTML = `
    <div class="custom-select-panel flex max-h-full flex-col overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl shadow-slate-950/20 ring-1 ring-slate-950/5 dark:ring-black/40">
      <div class="custom-select-header shrink-0 px-3 pt-2.5 pb-1.5 text-[9px] font-extrabold uppercase tracking-widest text-slate-400 dark:text-slate-500">${escapeHtml(dropdownTitle(select))}</div>
      <div class="custom-select-search-wrap shrink-0 hidden border-b border-slate-100 dark:border-slate-800 px-2 pb-2">
        <div class="relative">
          <i class="ph ph-magnifying-glass absolute left-2.5 top-2 text-slate-400 text-xs"></i>
          <input type="text" autocomplete="off" spellcheck="false" placeholder="Search options…" class="custom-select-search w-full pl-7 pr-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500/40">
        </div>
      </div>
      <div class="custom-select-options min-h-0 flex-1 overflow-y-auto custom-scrollbar p-1.5" id="${menuId}-listbox" tabindex="-1" role="listbox" aria-label="${escapeHtml(dropdownTitle(select))}"></div>
      <div class="custom-select-footer shrink-0 hidden sm:flex items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800 px-3 py-1.5 text-[9px] font-semibold text-slate-400 dark:text-slate-500">
        <span><kbd class="font-mono">↑↓</kbd> Navigate</span>
        <span><kbd class="font-mono">↵</kbd> Select</span>
        <span><kbd class="font-mono">Esc</kbd> Close</span>
      </div>
    </div>`;
  document.body.appendChild(menu);

  const dd = {
    select,
    trigger,
    menu,
    menuId,
    labelEl: trigger.querySelector('.custom-select-value'),
    searchWrap: menu.querySelector('.custom-select-search-wrap'),
    search: menu.querySelector('.custom-select-search'),
    optionsEl: menu.querySelector('.custom-select-options'),
    menuHeader: menu.querySelector('.custom-select-header'),
    menuFooter: menu.querySelector('.custom-select-footer'),
    highlight: -1,
    observer: null
  };
  customDropdowns.set(select, dd);

  // Let programmatic `select.value = ...` / `selectedIndex = ...` refresh the
  // custom trigger without requiring every caller to know about this layer.
  const proto = Object.getPrototypeOf(select);
  for (const prop of ['value', 'selectedIndex']) {
    const descriptor = Object.getOwnPropertyDescriptor(proto, prop);
    if (!descriptor?.get || !descriptor?.set) continue;
    Object.defineProperty(select, prop, {
      configurable: true,
      enumerable: descriptor.enumerable,
      get() { return descriptor.get.call(select); },
      set(next) {
        descriptor.set.call(select, next);
        refreshDropdown(dd);
      }
    });
  }

  select.after(trigger);
  refreshDropdown(dd);

  trigger.addEventListener('click', () => {
    if (dd.menu.classList.contains('hidden')) openDropdown(dd);
    else closeDropdown(dd);
  });

  trigger.addEventListener('keydown', event => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (dd.menu.classList.contains('hidden')) openDropdown(dd);
    } else if (event.key === 'Escape') {
      closeDropdown(dd);
    }
  });

  menu.addEventListener('click', event => {
    const option = event.target.closest('[data-option-index]');
    if (!option) return;
    chooseDropdownOption(dd, Number(option.dataset.optionIndex));
  });

  menu.addEventListener('mousemove', event => {
    const option = event.target.closest('[data-option-index]');
    if (!option || option.disabled) return;
    const buttons = [...dd.optionsEl.querySelectorAll('.custom-select-option:not([disabled])')];
    const index = buttons.indexOf(option);
    if (index >= 0 && index !== dd.highlight) setDropdownHighlight(dd, index);
  });

  dd.search.addEventListener('input', () => {
    renderDropdownMenu(dd, dd.search.value);
    const first = dd.optionsEl.querySelector('.custom-select-option:not([disabled])');
    if (first) setDropdownHighlight(dd, 0);
    positionDropdownMenu(dd);
  });

  const keyHandler = event => {
    const buttons = [...dd.optionsEl.querySelectorAll('.custom-select-option:not([disabled])')];
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setDropdownHighlight(dd, Math.min(buttons.length - 1, dd.highlight + 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setDropdownHighlight(dd, Math.max(0, dd.highlight - 1));
    } else if (event.key === 'Home') {
      event.preventDefault();
      setDropdownHighlight(dd, 0);
    } else if (event.key === 'End') {
      event.preventDefault();
      setDropdownHighlight(dd, buttons.length - 1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const chosen = buttons[dd.highlight >= 0 ? dd.highlight : 0];
      if (chosen) chooseDropdownOption(dd, Number(chosen.dataset.optionIndex));
    } else if (event.key === 'Escape' || event.key === 'Tab') {
      if (event.key === 'Escape') event.preventDefault();
      closeDropdown(dd, event.key === 'Escape');
    }
  };
  menu.addEventListener('keydown', keyHandler);
  dd.search.addEventListener('keydown', keyHandler);

  dd.observer = new MutationObserver(() => refreshDropdown(dd));
  dd.observer.observe(select, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled'] });
  select.addEventListener('change', () => refreshDropdown(dd));
}

function setupCustomDropdowns(root = document) {
  root.querySelectorAll('select').forEach(enhanceSelect);
}

document.addEventListener('pointerdown', event => {
  if (!activeDropdown) return;
  if (activeDropdown.trigger.contains(event.target) || activeDropdown.menu.contains(event.target)) return;
  closeDropdown(activeDropdown, false);
}, true);

window.addEventListener('resize', () => {
  if (activeDropdown) positionDropdownMenu(activeDropdown);
});
window.addEventListener('scroll', () => {
  if (activeDropdown) positionDropdownMenu(activeDropdown);
}, true);

// ---------------------------------------------------------------------------
// Formatting and rendering
// ---------------------------------------------------------------------------

function stockHasPrice(stock) {
  return stock.cmp !== null && stock.cmp !== undefined && toNumber(stock.cmp) > 0;
}

function getFilteredAndSortedStocks() {
  let list = [...appState.stocks];
  const query = appState.searchQuery.trim().toLowerCase();
  if (query) {
    list = list.filter(stock =>
      stock.symbol.toLowerCase().includes(query) ||
      stock.name.toLowerCase().includes(query) ||
      (stock.sector || '').toLowerCase().includes(query)
    );
  }

  if (appState.filter !== 'all') {
    list = list.filter(stock => {
      const metrics = calculateMetrics(stock);
      if (appState.filter === 'gainers') return metrics.pctChange !== null && metrics.pctChange > 0.001;
      if (appState.filter === 'losers') return metrics.pctChange !== null && metrics.pctChange < -0.001;
      if (appState.filter === 'unchanged') return metrics.pctChange === null || Math.abs(metrics.pctChange) <= 0.001;
      return true;
    });
  }

  list.sort((a, b) => {
    const ma = calculateMetrics(a);
    const mb = calculateMetrics(b);
    switch (appState.sortField) {
      case 'fav_first':
        if (a.isFavorite !== b.isFavorite) return a.isFavorite ? -1 : 1;
        return a.symbol.localeCompare(b.symbol);
      case 'name_asc':
        return a.symbol.localeCompare(b.symbol);
      case 'pct_desc':
        return (mb.pctChange ?? -999999) - (ma.pctChange ?? -999999);
      case 'pct_asc':
        return (ma.pctChange ?? 999999) - (mb.pctChange ?? 999999);
      case 'cmp_desc':
        return (toNumber(b.cmp) ?? -1) - (toNumber(a.cmp) ?? -1);
      case 'pl_desc':
        return (mb.pl ?? -999999999) - (ma.pl ?? -999999999);
      default:
        return 0;
    }
  });

  return list;
}

function renderSummaryCards() {
  let totalInvested = 0;
  let totalCurrent = 0;
  let completeHoldings = 0;
  let partialHoldings = 0;

  for (const stock of appState.stocks) {
    const metrics = calculateMetrics(stock);
    if (metrics.invested !== null && metrics.currentValue !== null) {
      totalInvested += metrics.invested;
      totalCurrent += metrics.currentValue;
      completeHoldings++;
    } else if (stock.quantity || stock.purchasePrice) {
      partialHoldings++;
    }
  }

  const hasPortfolio = completeHoldings > 0;
  const investedEl = $('sumInvested');
  const currentEl = $('sumCurrentVal');
  if (investedEl) {
    investedEl.textContent = hasPortfolio ? formatINR(totalInvested) : '—';
    investedEl.title = partialHoldings ? `${partialHoldings} holding(s) missing quantity, buy price or CMP are excluded` : '';
  }
  if (currentEl) {
    currentEl.textContent = hasPortfolio ? formatINR(totalCurrent) : '—';
    currentEl.title = partialHoldings ? `${partialHoldings} holding(s) missing quantity, buy price or CMP are excluded` : '';
  }

  const plEl = $('sumTotalPl');
  const plPctEl = $('sumTotalPlPct');
  if (plEl && plPctEl) {
    if (hasPortfolio) {
      const net = totalCurrent - totalInvested;
      const pct = totalInvested > 0 ? (net / totalInvested) * 100 : 0;
      plEl.textContent = formatINR(net);
      plEl.className = `text-base sm:text-lg font-extrabold font-mono mt-0.5 truncate ${net > 0 ? 'text-emerald-600' : net < 0 ? 'text-rose-600' : ''}`;
      plPctEl.textContent = `${formatPct(pct)}${partialHoldings ? ` • ${partialHoldings} partial` : ''}`;
      plPctEl.className = `text-[10px] font-mono mt-1 ${net > 0 ? 'text-emerald-600' : net < 0 ? 'text-rose-600' : 'text-slate-400'}`;
    } else {
      plEl.textContent = '—';
      plEl.className = 'text-base sm:text-lg font-extrabold font-mono mt-0.5 truncate';
      plPctEl.textContent = partialHoldings ? `${partialHoldings} holding(s) need qty/buy price` : 'Add qty & buy price';
      plPctEl.className = 'text-[10px] font-mono text-slate-400 mt-1';
    }
  }
}

function topRecommendationRows(niftyOnly, limit = 5) {
  const best = new Map();
  for (const rec of recsState.items) {
    if (niftyOnly && !rec.inNifty50) continue;
    if (!Number.isFinite(rec.upsidePct)) continue;
    const previous = best.get(rec.symbol);
    if (!previous || rec.upsidePct > previous.upsidePct) best.set(rec.symbol, rec);
  }
  return [...best.values()]
    .sort((a, b) => b.upsidePct - a.upsidePct)
    .slice(0, limit);
}

function renderTopRecommendations() {
  const paint = (id, niftyOnly) => {
    const list = $(id);
    if (!list) return;
    const rows = topRecommendationRows(niftyOnly);
    if (!rows.length) {
      list.innerHTML = `<li class="dash-recs-empty">${recsState.loading ? 'Loading broker calls…' : 'Open Recommendations'}</li>`;
      return;
    }
    list.innerHTML = rows.map(rec => {
      const pct = `${rec.upsidePct > 0 ? '+' : ''}${rec.upsidePct.toFixed(1)}%`;
      const title = [rec.symbol, rec.broker, rec.rating, rec.target > 0 ? `₹${rec.target}` : ''].filter(Boolean).join(' • ');
      return `<li title="${escapeHtml(title)}"><span class="sym">${escapeHtml(rec.symbol)}</span><span class="${rec.upsidePct >= 0 ? 'up' : 'down'}">${pct}</span></li>`;
    }).join('');
  };
  paint('sumTopRecs', false);
  paint('sumTopNiftyRecs', true);
  if (summaryModalKind) paintSummaryModal();
}

let summaryModalKind = null;

const IPO_SUMMARY_COPY = {
  open: ['Open IPOs', 'Issues accepting bids now. Tap one for the full analysis.'],
  upcoming: ['Upcoming IPOs', 'Issues opening soon. Tap one for dates, GMP and scoring.'],
  gmp: ['IPOs by GMP', 'Unofficial grey market premium, sorted high to low. GMP is speculative, not a listing guarantee.'],
  sub: ['IPOs by subscription', 'Overall bids across all investor categories, sorted high to low.'],
  apply: ['APPLY verdicts', 'Issues scoring 75+ with enough financial and valuation data.'],
  avoid: ['AVOID verdicts', 'Issues scoring below 50.']
};

function ipoSummaryRows(kind) {
  const rows = ipoState.items.slice();
  const scoreOf = item => ipoScoreFor(item.id);
  const byDate = key => (a, b) => String(a[key] || '').localeCompare(String(b[key] || ''));
  if (kind === 'open') return rows.filter(item => item.status === 'open').sort(byDate('closeDate'));
  if (kind === 'upcoming') return rows.filter(item => item.status === 'upcoming').sort(byDate('openDate'));
  if (kind === 'gmp') return rows.filter(item => item.gmp !== null || item.gmpPct !== null).sort((a, b) => (b.gmpPct ?? -Infinity) - (a.gmpPct ?? -Infinity));
  if (kind === 'sub') return rows.filter(item => item.subscription !== null).sort((a, b) => b.subscription - a.subscription);
  if (kind === 'apply' || kind === 'avoid') {
    return rows
      .filter(item => {
        const score = scoreOf(item);
        return score && score.score !== null && score.score !== undefined && score.verdict === (kind === 'apply' ? 'APPLY' : 'AVOID');
      })
      .sort((a, b) => (scoreOf(b)?.score ?? -1) - (scoreOf(a)?.score ?? -1));
  }
  return [];
}

function paintIpoSummaryModal(kind) {
  const [titleText, subtitleText] = IPO_SUMMARY_COPY[kind] || ['IPO details', ''];
  const title = $('summaryModalTitle');
  const subtitle = $('summaryModalSubtitle');
  const body = $('summaryModalBody');
  if (title) title.textContent = titleText;
  if (subtitle) subtitle.textContent = subtitleText;
  if (!body) return;

  const rows = ipoSummaryRows(kind);
  if (!rows.length) {
    const pending = ipoScoringTargets().length && (kind === 'apply' || kind === 'avoid');
    body.innerHTML = `<div class="p-3 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-xs text-slate-500 dark:text-slate-400">
      ${ipoState.loading && !ipoState.items.length
        ? 'Loading IPO data…'
        : pending
          ? 'IPO scoring is still running. Open this again in a moment.'
          : 'No IPOs in this group right now.'}
    </div>`;
    return;
  }

  body.innerHTML = rows.slice(0, 25).map(item => {
    const score = ipoScoreFor(item.id);
    const gmpKnown = item.gmp !== null || item.gmpPct !== null;
    const gmp = item.gmp === null
      ? (item.gmpPct === null ? 'GMP —' : `${formatPct(item.gmpPct)} GMP`)
      : `${ipoMoney(item.gmp)}${item.gmpPct === null ? '' : ` · ${formatPct(item.gmpPct)}`}`;
    const band = item.priceLow || item.priceHigh
      ? `${ipoMoney(item.priceLow)} – ${ipoMoney(item.priceHigh)}`
      : 'Band —';
    return `<button type="button" data-action="open-ipo" data-ipo-id="${escapeHtml(item.id)}" class="w-full text-left p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 hover:border-emerald-400 hover:bg-emerald-50/40 dark:hover:bg-slate-800 transition focus:outline-none focus:ring-2 focus:ring-emerald-400">
      <div class="flex items-start justify-between gap-2">
        <div class="min-w-0">
          <div class="font-extrabold text-[12px] text-slate-900 dark:text-slate-100 truncate">${escapeHtml(item.name)}</div>
          <div class="text-[9px] text-slate-500 dark:text-slate-400 font-mono mt-0.5">${escapeHtml(item.symbol || item.type)} · closes ${escapeHtml(formatDateDDMMYYYY(item.closeDate))}</div>
        </div>
        <div class="text-right shrink-0">
          <div class="font-mono text-[11px] ${gmpKnown ? 'ipo-gmp' : 'text-slate-400'}">${escapeHtml(gmp)}</div>
          ${score ? `<div class="mt-1">${ipoVerdictPill(score)}</div>` : ''}
        </div>
      </div>
      <div class="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[9px] text-slate-500 dark:text-slate-400 font-mono">
        <span>${ipoStatusPill(item.status)}</span>
        <span>${escapeHtml(band)}</span>
        <span>Sub ${ipoX(item.subscription)}</span>
        ${score ? `<span>Score ${score.score === null ? 'N/A' : score.score}/100</span>` : ''}
      </div>
    </button>`;
  }).join('');
}

function paintSummaryModal() {
  if (!summaryModalKind) return;
  if (summaryModalKind.startsWith('ipo-')) {
    paintIpoSummaryModal(summaryModalKind.slice(4));
    return;
  }
  const niftyOnly = summaryModalKind === 'nifty-recs';
  const rows = topRecommendationRows(niftyOnly);
  const title = $('summaryModalTitle');
  const subtitle = $('summaryModalSubtitle');
  const body = $('summaryModalBody');
  if (title) title.textContent = niftyOnly ? 'Top 5 from Nifty 50' : 'Top 5 Recommendations';
  if (subtitle) {
    subtitle.textContent = niftyOnly
      ? 'Highest implied upside among Nifty 50 broker calls'
      : 'Highest implied upside across all broker calls';
  }
  if (!body) return;
  if (!rows.length) {
    body.innerHTML = `<div class="p-3 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-xs text-slate-500 dark:text-slate-400">
      ${recsState.loading ? 'Loading broker calls…' : 'No recommendations loaded yet. Open the Recommendations tab to fetch broker calls.'}
    </div>`;
    return;
  }
  body.innerHTML = rows.map((rec, index) => {
    const upside = Number.isFinite(rec.upsidePct)
      ? `${rec.upsidePct > 0 ? '+' : ''}${rec.upsidePct.toFixed(2)}%`
      : '—';
    const upsideClass = rec.upsidePct >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400';
    const meta = [
      rec.broker,
      rec.rating,
      rec.target > 0 ? `Target ${formatINR(rec.target)}` : '',
      rec.ltp > 0 ? `CMP ${formatINR(rec.ltp)}` : ''
    ].filter(Boolean).join(' • ');
    const link = rec.url
      ? ` • <a href="${escapeHtml(rec.url)}" target="_blank" rel="noopener" class="text-blue-600 dark:text-blue-400 underline">Source</a>`
      : '';
    return `<div class="p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60">
      <div class="flex items-center justify-between gap-2">
        <strong class="font-mono text-blue-700 dark:text-blue-400">${index + 1}. ${escapeHtml(rec.symbol)}</strong>
        <span class="font-mono font-bold ${upsideClass}">${upside}</span>
      </div>
      <div class="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">${escapeHtml(meta)}</div>
      <div class="text-[10px] text-slate-400 mt-0.5">${rec.reportDate ? `Report ${formatDateDDMMYYYY(rec.reportDate)}` : 'Report date n/a'}${link}</div>
    </div>`;
  }).join('');
}

function openSummaryModal(kind) {
  summaryModalKind = kind;
  paintSummaryModal();
  openModal('modalSummary');
}

function openIpoSummaryModal(kind) {
  if (!IPO_SUMMARY_COPY[kind]) return;
  summaryModalKind = `ipo-${kind}`;
  paintSummaryModal();
  openModal('modalSummary');
}

function closeSummaryModal() {
  closeModal('modalSummary');
  summaryModalKind = null;
}

function detailRow(label, value, valueClass = '') {
  return `<div class="flex items-start justify-between gap-3 py-1.5 border-b border-slate-100 dark:border-slate-800 last:border-0">
    <span class="text-[10px] uppercase tracking-wide font-bold text-slate-400 shrink-0">${escapeHtml(label)}</span>
    <span class="text-right font-mono text-[11px] font-semibold text-slate-700 dark:text-slate-200 ${valueClass}">${value}</span>
  </div>`;
}

function openRowDetails(title, subtitle) {
  const titleEl = $('rowDetailsTitle');
  const subtitleEl = $('rowDetailsSubtitle');
  if (titleEl) titleEl.textContent = title;
  if (subtitleEl) {
    subtitleEl.textContent = subtitle;
    subtitleEl.title = subtitle;
  }
  openModal('modalRowDetails');
}

function openNiftyRowDetails(symbol) {
  const row = niftyRows().find(item => item.symbol === symbol);
  if (!row) return;
  const { quote, analyst, metrics } = row;
  const targetUrl = stockAnalysisForecastUrl(row.symbol);
  const body = $('rowDetailsBody');
  if (!body) return;
  body.innerHTML = [
    detailRow('Company', escapeHtml(row.name)),
    detailRow('Sector', escapeHtml(row.industry)),
    detailRow('Series / ISIN', `${escapeHtml(row.series || 'EQ')} • ${escapeHtml(row.isin || '—')}`),
    detailRow('CMP', formatINR(metrics.cmp), 'text-[13px] font-bold'),
    detailRow('Day change', quote ? formatPct(quote.changePct) : '—'),
    detailRow('Open / Prev close', `${formatINR(quote?.open)} / ${formatINR(quote?.prevClose)}`),
    detailRow('Day high / low', `${formatINR(quote?.high)} / ${formatINR(quote?.low)}`),
    detailRow('Volume', formatVolume(quote?.volume)),
    detailRow('52-week high', formatINR(metrics.high52), 'text-emerald-600 dark:text-emerald-400'),
    detailRow('52-week low', formatINR(metrics.low52), 'text-rose-600 dark:text-rose-400'),
    detailRow('Below 52W high', metrics.belowHighPct === null ? '—' : `${metrics.belowHighPct.toFixed(2)}%`),
    detailRow('Position in 52W range', metrics.rangePositionPct === null ? '—' : `${metrics.rangePositionPct.toFixed(1)}%`),
    detailRow('Analyst target', metrics.target === null ? '—' : `<a href="${escapeHtml(targetUrl)}" target="_blank" rel="noopener noreferrer" class="text-emerald-600 dark:text-emerald-400 underline">${formatINR(metrics.target)}</a>`, 'text-emerald-600 dark:text-emerald-400'),
    detailRow('Implied upside', metrics.upsidePct === null ? '—' : formatPct(metrics.upsidePct)),
    detailRow('Target range', analyst?.low != null && analyst?.high != null ? `${formatINR(analyst.low)} – ${formatINR(analyst.high)}` : '—'),
    detailRow('Consensus', analyst?.consensus ? escapeHtml(analyst.consensus) : 'No rating'),
    detailRow('Analysts', analyst?.count ?? analyst?.targetCount ?? '—'),
    detailRow('Rating split', analyst
      ? `Strong Buy ${analyst.strongBuy ?? 0} • Buy ${analyst.buy ?? 0} • Hold ${analyst.hold ?? 0} • Sell ${analyst.sell ?? 0} • Strong Sell ${analyst.strongSell ?? 0}`
      : '—'),
    detailRow('Target as of', escapeHtml(formatAnalystUpdated(analyst?.updated))),
    detailRow('Quote updated', quote?.updatedAt ? escapeHtml(String(quote.updatedAt)) : '—'),
    detailRow('Quote source', escapeHtml(quote?.source || 'NSE MCP')),
    detailRow('Target source', escapeHtml(analyst?.source || 'StockAnalysis / S&P Global'))
  ].join('');
  openRowDetails(row.symbol, `${row.name} • ${row.industry}`);
}

function openRecRowDetails(id) {
  const rec = recsState.items.find(item => item.id === id);
  if (!rec) return;
  const body = $('rowDetailsBody');
  if (!body) return;
  const link = rec.url
    ? `<a href="${escapeHtml(rec.url)}" target="_blank" rel="noopener noreferrer" class="text-blue-600 dark:text-blue-400 underline">Open source</a>`
    : '—';
  body.innerHTML = [
    detailRow('Company', escapeHtml(rec.name)),
    detailRow('Broker / Analyst', escapeHtml(rec.broker)),
    detailRow('Call / Rating', escapeHtml(rec.rating)),
    detailRow('CMP', rec.ltp ? `${formatINR(rec.ltp)} <span class="text-[9px] text-slate-400">(${escapeHtml(rec.ltpSource || 'report LTP')})</span>` : '—'),
    detailRow('Target price', formatINR(rec.target), 'text-[13px] font-bold text-emerald-600 dark:text-emerald-400'),
    detailRow('Implied upside', rec.upsidePct === null ? '—' : formatPct(rec.upsidePct)),
    detailRow('Report date', rec.reportDate ? formatDateDDMMYYYY(rec.reportDate) : '—'),
    detailRow('Nifty 50', rec.inNifty50 ? 'Yes' : 'No'),
    detailRow('Source', escapeHtml(rec.source)),
    detailRow('Publisher', escapeHtml(rec.publisher || rec.source)),
    detailRow('Headline', escapeHtml(rec.title || '—')),
    detailRow('Link', link)
  ].join('');
  openRowDetails(rec.symbol, `${rec.name} • ${rec.broker}`);
}

function renderTiles(stocks) {
  const html = stocks.map(stock => {
    const metrics = calculateMetrics(stock);
    const hasCmp = stockHasPrice(stock);
    const pct = metrics.pctChange ?? 0;
    const changeColor = !hasCmp ? 'text-slate-400' : pct > 0.001 ? 'text-teal-700 dark:text-teal-400' : pct < -0.001 ? 'text-rose-600' : 'text-slate-500';
    const borderColor = !hasCmp ? 'border-b-slate-300 dark:border-b-slate-700' : pct > 0 ? 'border-b-teal-600' : pct < 0 ? 'border-b-rose-600' : 'border-b-slate-400';
    const st = stock.ratingST || 'H';
    const lt = stock.ratingLT || 'B';
    const stColor = st === 'B' ? 'text-teal-600' : st === 'S' ? 'text-rose-600' : 'text-amber-600';
    const ltColor = lt === 'B' ? 'text-teal-600' : lt === 'S' ? 'text-rose-600' : 'text-amber-600';

    return `
      <div data-action="open-details" data-symbol="${escapeHtml(stock.symbol)}" class="cursor-pointer hover:shadow-md transition bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-2.5 sm:p-3 shadow-xs flex flex-col justify-between border-b-4 ${borderColor}">
        <div class="flex items-start justify-between gap-1">
          <div class="truncate min-w-0">
            <div class="text-xs sm:text-sm font-extrabold truncate hover:text-sky-600">${escapeHtml(stock.symbol)}</div>
            <div class="text-[9px] text-slate-400 truncate">${escapeHtml(stock.sector || 'NSE')}</div>
          </div>
          <div class="flex flex-col items-end font-mono font-bold text-[9px] sm:text-[10px] leading-tight flex-shrink-0">
            <span class="${stColor}" title="Short-Term: ${escapeHtml(st)}">ST:${escapeHtml(st)}</span>
            <span class="${ltColor}" title="Long-Term: ${escapeHtml(lt)}">LT:${escapeHtml(lt)}</span>
          </div>
        </div>
        <div class="my-1.5">
          <div class="text-sm sm:text-base font-bold font-mono">${hasCmp ? formatINR(stock.cmp) : 'N/A (MCP)'}</div>
          <div class="text-[10px] font-mono ${changeColor}">${hasCmp ? formatPct(metrics.pctChange) : 'Awaiting MCP'}</div>
        </div>
        <div class="pt-1 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[9px] text-slate-400">
          <span>Added: ${stock.addedPrice ? formatINR(stock.addedPrice) : '—'}</span>
          <button type="button" data-action="toggle-favorite" data-id="${escapeHtml(stock.id)}" class="text-xs p-0.5" aria-label="Toggle favorite ${escapeHtml(stock.symbol)}">
            <i class="${stock.isFavorite ? 'ph-fill ph-star text-amber-400' : 'ph ph-star'}"></i>
          </button>
        </div>
      </div>
    `;
  }).join('');
  $('tilesContainer').innerHTML = html;
}

function renderTable(stocks) {
  const html = stocks.map((stock, index) => {
    const metrics = calculateMetrics(stock);
    const hasCmp = stockHasPrice(stock);
    const absClass = (metrics.absChange ?? 0) > 0 ? 'text-emerald-600' : (metrics.absChange ?? 0) < 0 ? 'text-rose-600' : '';
    const plClass = (metrics.pl ?? 0) > 0 ? 'text-emerald-600' : (metrics.pl ?? 0) < 0 ? 'text-rose-600' : '';
    return `
      <tr class="hover:bg-slate-50 dark:hover:bg-slate-800/40">
        <td class="py-3 px-3 text-center font-mono">${index + 1}</td>
        <td class="py-3 px-2 text-center">
          <button type="button" data-action="toggle-favorite" data-id="${escapeHtml(stock.id)}" aria-label="Toggle favorite ${escapeHtml(stock.symbol)}">
            <i class="${stock.isFavorite ? 'ph-fill ph-star text-amber-400' : 'ph ph-star'}"></i>
          </button>
        </td>
        <td class="py-3 px-3 font-bold cursor-pointer hover:text-sky-600" data-action="open-details" data-symbol="${escapeHtml(stock.symbol)}">
          ${escapeHtml(stock.symbol)}
          <div class="text-[10px] text-slate-400 font-normal truncate max-w-[160px]">${escapeHtml(stock.name)} &bull; <span class="font-mono">${escapeHtml(stock.isin || '')}</span></div>
        </td>
        <td class="py-3 px-3 text-slate-600 dark:text-slate-300">${escapeHtml(stock.sector || '—')}</td>
        <td class="py-3 px-3 text-right font-mono">${stock.addedPrice ? formatINR(stock.addedPrice) : '—'}</td>
        <td class="py-3 px-3 text-right font-mono font-bold">${hasCmp ? formatINR(stock.cmp) : 'N/A'}</td>
        <td class="py-3 px-3 text-right font-mono ${absClass}">${hasCmp ? formatINR(metrics.absChange) : '—'}</td>
        <td class="py-3 px-3 text-right font-mono ${absClass}">${hasCmp ? formatPct(metrics.pctChange) : '—'}</td>
        <td class="py-3 px-3 text-right font-mono">${stock.quantity ?? '—'}</td>
        <td class="py-3 px-3 text-right font-mono">${formatINR(metrics.invested)}</td>
        <td class="py-3 px-3 text-right font-mono">${formatINR(metrics.currentValue)}</td>
        <td class="py-3 px-3 text-right font-mono ${plClass}">${formatINR(metrics.pl)}</td>
        <td class="py-3 px-3 text-center font-mono font-bold"><span class="text-indigo-600">ST:${escapeHtml(stock.ratingST || 'H')}</span> / <span class="text-sky-600">LT:${escapeHtml(stock.ratingLT || 'B')}</span></td>
        <td class="py-3 px-3 text-center no-print">
          <div class="inline-flex items-center gap-1">
            <button type="button" data-action="edit-stock" data-id="${escapeHtml(stock.id)}" class="p-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 text-sky-600" title="Edit" aria-label="Edit ${escapeHtml(stock.symbol)}"><i class="ph-bold ph-pencil-simple"></i></button>
            <button type="button" data-action="delete-stock" data-id="${escapeHtml(stock.id)}" class="p-1.5 rounded-lg hover:bg-rose-100 dark:hover:bg-rose-950 text-rose-600" title="Delete" aria-label="Delete ${escapeHtml(stock.symbol)}"><i class="ph-bold ph-trash"></i></button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
  $('stockTableBody').innerHTML = html;
}

function renderCards(stocks) {
  const html = stocks.map(stock => {
    const metrics = calculateMetrics(stock);
    const hasCmp = stockHasPrice(stock);
    const pctClass = (metrics.pctChange ?? 0) > 0 ? 'text-emerald-600' : (metrics.pctChange ?? 0) < 0 ? 'text-rose-600' : '';
    const plClass = (metrics.pl ?? 0) > 0 ? 'text-emerald-600' : (metrics.pl ?? 0) < 0 ? 'text-rose-600' : '';
    return `
      <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs flex flex-col justify-between space-y-3">
        <div class="flex items-start justify-between gap-2">
          <div class="cursor-pointer min-w-0" data-action="open-details" data-symbol="${escapeHtml(stock.symbol)}">
            <div class="flex items-center gap-2">
              <span class="font-extrabold text-base hover:text-sky-600">${escapeHtml(stock.symbol)}</span>
              <span class="px-1.5 py-0.5 text-[10px] rounded bg-slate-100 dark:bg-slate-800 text-slate-500 truncate">${escapeHtml(stock.sector || 'NSE')}</span>
            </div>
            <p class="text-xs text-slate-500 truncate max-w-[220px]">${escapeHtml(stock.name)}</p>
          </div>
          <div class="flex items-center gap-1 flex-shrink-0">
            <button type="button" data-action="toggle-favorite" data-id="${escapeHtml(stock.id)}" class="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800" aria-label="Toggle favorite ${escapeHtml(stock.symbol)}">
              <i class="${stock.isFavorite ? 'ph-fill ph-star text-amber-400' : 'ph ph-star'}"></i>
            </button>
            <button type="button" data-action="edit-stock" data-id="${escapeHtml(stock.id)}" class="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-sky-600" aria-label="Edit ${escapeHtml(stock.symbol)}">
              <i class="ph-bold ph-pencil-simple"></i>
            </button>
            <button type="button" data-action="delete-stock" data-id="${escapeHtml(stock.id)}" class="p-1.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950 text-rose-600" aria-label="Delete ${escapeHtml(stock.symbol)}">
              <i class="ph-bold ph-trash"></i>
            </button>
          </div>
        </div>

        <div class="grid grid-cols-3 gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 text-xs">
          <div>
            <div class="text-[10px] text-slate-400">Added (${formatDateDDMMYYYY(stock.dateAdded)})</div>
            <div class="font-bold font-mono">${stock.addedPrice ? formatINR(stock.addedPrice) : '—'}</div>
          </div>
          <div>
            <div class="text-[10px] text-slate-400">MCP CMP</div>
            <div class="font-bold font-mono">${hasCmp ? formatINR(stock.cmp) : 'N/A'}</div>
          </div>
          <div>
            <div class="text-[10px] text-slate-400">Change</div>
            <div class="font-bold font-mono ${pctClass}">${hasCmp ? formatPct(metrics.pctChange) : '—'}</div>
          </div>
        </div>

        <div class="flex items-center justify-between text-[11px] text-slate-500">
          <span>Invested: <strong class="font-mono text-slate-700 dark:text-slate-200">${formatINR(metrics.invested)}</strong></span>
          <span>P&amp;L: <strong class="font-mono ${plClass}">${formatINR(metrics.pl)}</strong></span>
        </div>
      </div>
    `;
  }).join('');
  $('cardsContainer').innerHTML = html;
}

function syncControls() {
  const search = $('watchlistSearch');
  if (search && search.value !== appState.searchQuery) search.value = appState.searchQuery;
  const sort = $('sortSelect');
  if (sort && sort.value !== appState.sortField) sort.value = appState.sortField;

  $$('.filter-pill').forEach(button => {
    const active = button.dataset.filter === appState.filter;
    button.className = `filter-pill px-2.5 py-1 rounded-lg ${active ? 'bg-sky-700 text-white font-bold' : 'font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'}`;
    button.setAttribute('aria-pressed', String(active));
  });

  $$('.view-toggle-btn').forEach(button => {
    const active = button.dataset.view === appState.viewMode;
    button.className = `view-toggle-btn px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1 ${
      active ? 'bg-white dark:bg-slate-900 text-sky-700 dark:text-sky-400 shadow-xs' : 'text-slate-600 dark:text-slate-300'
    }`;
    button.setAttribute('aria-pressed', String(active));
  });

  const badge = $('activeSourceBadge');
  if (badge) {
    if (appState.settings.dataSourceMode === 'manual') {
      badge.textContent = 'Manual Entry';
    } else if (appState.settings.proxyMode === 'same_origin') {
      if (!window.location.protocol.startsWith('http')) {
        badge.textContent = 'NSE MCP • Start server.mjs';
      } else if (isStaticHosting()) {
        badge.textContent = 'NSE MCP • Static snapshot';
      } else {
        badge.textContent = 'NSE MCP • Local proxy';
      }
    } else if (appState.settings.proxyMode === 'custom') {
      badge.textContent = 'NSE MCP • Custom proxy';
    } else {
      badge.textContent = 'NSE MCP • Direct';
    }
  }
}

function renderAll() {
  renderSummaryCards();
  renderTopRecommendations();
  const tabCount = $('tabWatchlistCount');
  if (tabCount) tabCount.textContent = String(appState.stocks.length);
  renderNiftyTable();
  if (activeView === 'recs') renderRecommendations();
  const stocks = getFilteredAndSortedStocks();
  const empty = $('emptyState');
  const tiles = $('tilesContainer');
  const table = $('tableContainer');
  const cards = $('cardsContainer');

  syncControls();
  tiles.classList.toggle('hidden', appState.viewMode !== 'tiles' || stocks.length === 0);
  table.classList.toggle('hidden', appState.viewMode !== 'table' || stocks.length === 0);
  cards.classList.toggle('hidden', appState.viewMode !== 'cards' || stocks.length === 0);
  empty.classList.toggle('hidden', stocks.length > 0);

  if (stocks.length === 0) {
    const heading = empty.querySelector('h3');
    const text = empty.querySelector('p');
    const isFiltered = appState.stocks.length > 0;
    if (heading) heading.textContent = isFiltered ? 'No stocks match your watchlist filter' : 'Your watchlist is empty';
    if (text) text.innerHTML = isFiltered
      ? 'Try clearing the search or filter, or add another NSE stock.'
      : 'Search any NSE stock above or click <strong>+ Add Stock</strong> to start tracking prices and portfolio performance.';
    return;
  }

  renderTiles(stocks);
  renderTable(stocks);
  renderCards(stocks);
}

// ---------------------------------------------------------------------------
// Toasts, confirmation, modals
// ---------------------------------------------------------------------------

function showToast(message, type = 'info') {
  const container = $('toastContainer');
  if (!container) return;
  const colors = {
    success: 'bg-emerald-700 text-white',
    error: 'bg-rose-700 text-white',
    warning: 'bg-amber-500 text-slate-950',
    info: 'bg-slate-800 text-white'
  };
  const el = document.createElement('div');
  el.className = `${colors[type] || colors.info} px-3.5 py-2.5 rounded-xl shadow-lg text-xs font-semibold pointer-events-auto transition-all`;
  el.setAttribute('role', 'status');
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => el.remove(), 4500);
}

function openModal(id) {
  const modal = $(id);
  if (!modal) return;
  modal.classList.remove('hidden');
  modal.setAttribute('aria-hidden', 'false');
  const focusable = modal.querySelector('input:not([type="hidden"]), select, button');
  if (focusable) setTimeout(() => focusable.focus(), 30);
}

function closeModal(id) {
  const modal = $(id);
  if (!modal) return;
  modal.classList.add('hidden');
  modal.setAttribute('aria-hidden', 'true');
}

function anyModalOpen() {
  return $$('[role="dialog"]').some(modal => !modal.classList.contains('hidden'));
}

function closeTopModal() {
  const open = $$('[role="dialog"]').filter(modal => !modal.classList.contains('hidden'));
  if (open.length) closeModal(open[open.length - 1].id);
}

function setHeaderMenuOpen(open) {
  const menu = $('headerActionMenu');
  const trigger = $('btnHeaderMenu');
  if (!menu || !trigger) return;
  menu.classList.toggle('hidden', !open);
  trigger.setAttribute('aria-expanded', String(open));
}

function headerMenuIsOpen() {
  const menu = $('headerActionMenu');
  return Boolean(menu && !menu.classList.contains('hidden'));
}

function askConfirmation(title, message, onConfirm, options = {}) {
  const modal = $('modalConfirm');
  $('confirmTitle').textContent = title;
  $('confirmMessage').textContent = message;
  const ok = $('btnConfirmOk');
  const cancel = $('btnConfirmCancel');
  const extra = $('btnConfirmExtra');
  const cleanup = () => closeModal('modalConfirm');

  ok.textContent = options.okLabel || 'Delete';
  ok.className = `px-4 py-1.5 text-xs font-bold text-white ${options.okClass || 'bg-rose-600 hover:bg-rose-700'} rounded-lg`;
  ok.onclick = () => { cleanup(); onConfirm(); };
  cancel.onclick = cleanup;
  cancel.textContent = options.cancelLabel || 'Cancel';

  if (extra) {
    if (options.extraLabel && options.onExtra) {
      extra.textContent = options.extraLabel;
      extra.className = `px-4 py-1.5 text-xs font-bold text-white ${options.extraClass || 'bg-emerald-600 hover:bg-emerald-700'} rounded-lg`;
      extra.classList.remove('hidden');
      extra.onclick = () => { cleanup(); options.onExtra(); };
    } else {
      extra.classList.add('hidden');
      extra.onclick = null;
    }
  }
  openModal('modalConfirm');
}

function updateOnlineBanner() {
  const banner = $('offlineBanner');
  if (!banner) return;
  if (navigator.onLine) {
    banner.classList.add('hidden');
  } else {
    const stamp = appState.lastUpdated ? ` • cached ${formatTimeIST(appState.lastUpdated)}` : '';
    banner.textContent = `Offline — showing data cached on this device${stamp}`;
    banner.classList.remove('hidden');
  }
}

function formatTimeIST(iso) {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  try {
    return date.toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' });
  } catch {
    return date.toLocaleTimeString();
  }
}

function updateMarketStatus() {
  const status = getMarketStatus();
  ['marketStatusDot', 'marketStatusDotMob'].forEach(id => {
    const el = $(id);
    if (el) el.className = `w-2 h-2 rounded-full ${status.color}`;
  });
  ['marketStatusText', 'marketStatusTextMob'].forEach(id => {
    const el = $(id);
    if (el) {
      el.textContent = status.label;
      el.title = 'NSE cash market hours are 09:15–15:30 IST, Monday to Friday. Exchange holidays are not detected.';
    }
  });
}

function updateHeaderClock() {
  const text = nowISTString();
  ['headerClock', 'headerClockMob'].forEach(id => {
    const el = $(id);
    if (el) el.textContent = text;
  });
}

function startHeaderClock() {
  updateHeaderClock();
  setInterval(updateHeaderClock, 1000);
}

// ---------------------------------------------------------------------------
// Stock details
// ---------------------------------------------------------------------------

function setDetailText(id, value) {
  const el = $(id);
  if (el) el.textContent = value;
}

function renderStockDetails(symbol, quote, savedStock) {
  const master = masterFor(symbol);
  const stock = savedStock || null;
  const name = stock?.name || quote?.name || master?.name || `${symbol} Equity`;
  const sector = stock?.sector || quote?.sector || master?.sector || 'NSE Equity';
  const series = stock?.series || quote?.series || master?.series || 'EQ';
  const isin = stock?.isin || quote?.isin || master?.isin || '—';

  setDetailText('detailSymbol', symbol);
  setDetailText('detailSeries', series);
  setDetailText('detailSector', sector);
  setDetailText('detailName', name);
  setDetailText('detailIsin', `ISIN: ${isin}`);
  setDetailText('detailNotesText', stock?.notes || 'No personal notes recorded for this stock yet.');

  const signals = $('detailSignalsBadge');
  if (signals) {
    signals.innerHTML = `ST: <span class="text-sky-600">${escapeHtml(stock?.ratingST || 'H')}</span> &bull; LT: <span class="text-teal-600">${escapeHtml(stock?.ratingLT || 'B')}</span>`;
  }

  const ltp = quote?.ltp ?? stock?.cmp ?? stock?.lastQuote?.ltp ?? null;
  setDetailText('detailLtp', ltp ? formatINR(ltp) : 'N/A (MCP)');

  const prevClose = quote?.prevClose ?? stock?.lastQuote?.prevClose ?? null;
  const change = quote?.change ?? stock?.lastQuote?.change ?? (ltp && prevClose ? ltp - prevClose : null);
  const changePct = quote?.changePct ?? stock?.lastQuote?.changePct
    ?? (ltp && prevClose ? ((ltp - prevClose) / prevClose) * 100 : null);
  const changeEl = $('detailDayChange');
  if (changeEl) {
    if (change !== null && change !== undefined) {
      changeEl.textContent = `${change >= 0 ? '+' : ''}${change.toFixed(2)}${changePct !== null && changePct !== undefined ? ` (${formatPct(changePct)})` : ''}`;
      changeEl.className = `text-xs sm:text-sm font-bold font-mono ${change >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`;
    } else {
      changeEl.textContent = quote ? '—' : 'No cached quote';
      changeEl.className = 'text-xs font-mono text-slate-500';
    }
  }

  const sourceEl = $('detailSourceTimestamp');
  if (sourceEl) {
    sourceEl.classList.remove('text-rose-500');
    const source = quote?.source || stock?.lastQuote?.source || 'No live source';
    const stamp = quote?.updatedAt || stock?.lastQuote?.updatedAt;
    sourceEl.textContent = `Source: ${source}${stamp ? ` • ${stamp}` : ` • IST ${nowISTString()}`}`;
  }

  const open = quote?.open ?? stock?.lastQuote?.open ?? null;
  const high = quote?.high ?? stock?.lastQuote?.high ?? null;
  const low = quote?.low ?? stock?.lastQuote?.low ?? null;
  const volume = quote?.volume ?? stock?.lastQuote?.volume ?? null;
  const vwap = quote?.vwap ?? stock?.lastQuote?.vwap ?? null;
  const high52 = quote?.high52 ?? stock?.lastQuote?.high52 ?? null;
  const low52 = quote?.low52 ?? stock?.lastQuote?.low52 ?? null;

  setDetailText('detailOpen', open ? formatINR(open) : '—');
  setDetailText('detailPrevClose', prevClose ? formatINR(prevClose) : '—');
  setDetailText('detailDayRange', high && low ? `${formatINR(low)} – ${formatINR(high)}` : '—');
  setDetailText('detailVwapVol', [vwap ? `VWAP ${formatINR(vwap)}` : null, volume ? `Vol ${formatVolume(volume)}` : null].filter(Boolean).join(' • ') || '—');

  const rangePct = ltp && high52 && low52 && high52 > low52
    ? Math.min(100, Math.max(0, ((ltp - low52) / (high52 - low52)) * 100))
    : 0;
  setDetailText('detail52Low', low52 ? formatINR(low52) : 'N/A');
  setDetailText('detail52High', high52 ? formatINR(high52) : 'N/A');
  const bar = $('detail52Bar');
  if (bar) bar.style.width = `${rangePct.toFixed(1)}%`;
  setDetailText('detail52PctText', low52 && high52 ? `${rangePct.toFixed(0)}% of 52W range` : 'Awaiting MCP 52W range');

  const addButton = $('btnDetailAddWatchlist');
  if (addButton) {
    addButton.classList.toggle('hidden', Boolean(stock));
    addButton.textContent = '+ Add to Watchlist';
  }
}

async function openStockDetails(symbol) {
  const normalized = normalizeSymbol(symbol);
  if (!normalized) return;
  currentInspectedSymbol = normalized;
  const savedStock = appState.stocks.find(stock => stock.symbol === normalized);
  renderStockDetails(normalized, null, savedStock);
  openModal('modalStockDetails');

  const token = ++detailRequestToken;
  const sourceEl = $('detailSourceTimestamp');
  if (sourceEl) sourceEl.textContent = 'Fetching from NSE MCP…';

  const quote = await fetchQuote(normalized, appState.settings, { force: true });
  if (token !== detailRequestToken) return;

  if (quote.mcpSuccess && quote.ltp) {
    if (savedStock) {
      applyQuoteToStock(savedStock, quote);
      saveState();
      renderAll();
    }
    renderStockDetails(normalized, quote, savedStock);
    const addButton = $('btnDetailAddWatchlist');
    if (addButton && savedStock) addButton.classList.add('hidden');
  } else {
    renderStockDetails(normalized, null, savedStock || { name: quote.name, sector: quote.sector, series: quote.series, isin: quote.isin });
    if (sourceEl) {
      sourceEl.textContent = quote.errors?.length ? quote.errors.join(' • ') : 'No matching NSE quote found.';
      sourceEl.classList.add('text-rose-500');
    }
    showToast('Could not fetch a live quote. Check the proxy in Settings.', 'warning');
  }
}

// ---------------------------------------------------------------------------
// Add / edit / delete
// ---------------------------------------------------------------------------

function populateStockForm(item) {
  $('formSymbol').value = item.symbol || '';
  $('formName').value = item.name || '';
  $('formIsin').value = item.isin || '—';
  $('formSeries').value = item.series || 'EQ';
  $('formSector').value = item.sector || 'NSE Equity';
  $('formAddedPrice').value = item.ltp ? Number(item.ltp).toFixed(2) : '';
  $('formCmp').value = item.ltp ? Number(item.ltp).toFixed(2) : '';
  const quick = $('modalQuickSearchInput');
  if (quick) quick.value = item.name || item.symbol || '';
}

function openAddStockModal(prefill = null) {
  $('modalStockTitle').textContent = 'Add NSE Stock to Watchlist';
  $('stockForm').reset();
  $('editStockId').value = '';
  $('formDateAdded').value = todayIST();
  $('formSeries').value = 'EQ';
  $('formRatingST').value = 'AUTO';
  $('formRatingLT').value = 'AUTO';
  ['quickSearchSuggestionsList', 'symbolSuggestionsList', 'stockSuggestionsList'].forEach(id => $(id)?.classList.add('hidden'));
  if (prefill) populateStockForm(prefill);
  openModal('modalAddStock');
}

function openEditStockModal(id) {
  const stock = appState.stocks.find(item => item.id === id);
  if (!stock) return;
  $('modalStockTitle').textContent = `Edit ${stock.symbol}`;
  $('editStockId').value = stock.id;
  $('formSymbol').value = stock.symbol;
  $('formName').value = stock.name;
  $('formIsin').value = stock.isin || '—';
  $('formSeries').value = stock.series || 'EQ';
  $('formSector').value = stock.sector || '';
  $('formDateAdded').value = stock.dateAdded;
  $('formAddedPrice').value = stock.addedPrice;
  $('formCmp').value = stock.cmp ?? '';
  $('formQuantity').value = stock.quantity ?? '';
  $('formPurchasePrice').value = stock.purchasePrice ?? '';
  $('formRatingST').value = ['B', 'H', 'S'].includes(stock.ratingST) ? stock.ratingST : 'AUTO';
  $('formRatingLT').value = ['B', 'H', 'S'].includes(stock.ratingLT) ? stock.ratingLT : 'AUTO';
  $('formNotes').value = stock.notes || '';
  openModal('modalAddStock');
}

async function handleSaveStock(event) {
  event.preventDefault();
  const editId = $('editStockId').value;
  const symbol = normalizeSymbol($('formSymbol').value);
  const name = $('formName').value.trim();
  const isin = $('formIsin').value.trim();
  const series = $('formSeries').value.trim();
  const sector = $('formSector').value.trim();
  const dateAdded = $('formDateAdded').value || todayIST();
  const addedPrice = toNumber($('formAddedPrice').value);
  const manualCmpText = $('formCmp').value.trim();
  const manualCmp = manualCmpText === '' ? null : toNumber(manualCmpText);
  const quantity = toNumber($('formQuantity').value);
  const purchasePrice = toNumber($('formPurchasePrice').value);
  const ratingST = $('formRatingST').value;
  const ratingLT = $('formRatingLT').value;
  const notes = $('formNotes').value.trim();

  if (!symbol || !/^[A-Z0-9][A-Z0-9&.\-]{0,23}$/.test(symbol)) {
    showToast('Enter a valid NSE symbol (letters, numbers, &, ., -).', 'error');
    return;
  }
  if (!name) {
    showToast('Enter a company name.', 'error');
    return;
  }
  if (addedPrice === null || addedPrice <= 0) {
    showToast('Added price must be greater than zero.', 'error');
    return;
  }
  if (manualCmpText !== '' && (manualCmp === null || manualCmp <= 0)) {
    showToast('Current price must be empty or greater than zero.', 'error');
    return;
  }

  const duplicate = appState.stocks.find(stock => stock.symbol === symbol && stock.id !== editId);
  if (duplicate) {
    showToast(`${symbol} is already in your watchlist.`, 'error');
    return;
  }

  const existing = editId ? appState.stocks.find(stock => stock.id === editId) : null;
  let cmp = manualCmp;
  let quote = null;
  if (cmp === null) {
    quote = await fetchQuote(symbol, appState.settings, { force: true });
    if (quote.mcpSuccess && quote.ltp) cmp = quote.ltp;
    else if (existing?.cmp) cmp = existing.cmp;
  }

  const stFinal = ratingST === 'AUTO'
    ? (cmp !== null && cmp !== undefined && cmp >= addedPrice ? 'B' : 'H')
    : ratingST;
  const ltFinal = ratingLT === 'AUTO' ? 'B' : ratingLT;

  const raw = {
    id: existing?.id,
    symbol,
    name,
    isin,
    series,
    sector,
    dateAdded,
    addedPrice,
    cmp,
    quantity,
    purchasePrice,
    ratingST: stFinal,
    ratingLT: ltFinal,
    isFavorite: existing?.isFavorite || false,
    notes,
    lastQuote: existing?.lastQuote || null,
    updatedAt: existing?.updatedAt || null
  };
  if (quote?.mcpSuccess && quote.ltp) {
    raw.lastQuote = {
      ltp: quote.ltp,
      open: quote.open,
      high: quote.high,
      low: quote.low,
      prevClose: quote.prevClose,
      volume: quote.volume,
      high52: quote.high52,
      low52: quote.low52,
      vwap: quote.vwap,
      change: quote.change,
      changePct: quote.changePct,
      source: quote.source,
      updatedAt: quote.updatedAt
    };
  }

  const stock = sanitizeStock(raw, appState.stocks.length);
  if (!stock) {
    showToast('Could not save this stock. Check the values.', 'error');
    return;
  }

  if (existing) {
    appState.stocks = appState.stocks.map(item => item.id === existing.id ? stock : item);
    showToast(`${symbol} updated.`, 'success');
  } else {
    appState.stocks.unshift(stock);
    showToast(`${symbol} added to the watchlist.`, 'success');
    if (quote && !quote.mcpSuccess) {
      showToast('Live price unavailable; saved without a CMP.', 'warning');
    }
  }

  saveState();
  renderAll();
  closeModal('modalAddStock');
}

async function quickAddStockToWatchlist(symbol) {
  const normalized = normalizeSymbol(symbol);
  if (!normalized) return;
  if (appState.stocks.some(stock => stock.symbol === normalized)) {
    showToast(`${normalized} is already in your watchlist.`, 'info');
    return;
  }

  showToast(`Fetching ${normalized} from NSE MCP…`, 'info');
  const quote = await fetchQuote(normalized, appState.settings, { force: true });
  if (!quote.mcpSuccess || !quote.ltp) {
    openAddStockModal({
      symbol: normalized,
      name: quote.name || `${normalized} Equity`,
      isin: quote.isin,
      series: quote.series,
      sector: quote.sector
    });
    showToast('No live price found. Enter the added price to save this stock.', 'warning');
    return;
  }

  const stock = sanitizeStock({
    symbol: normalized,
    name: quote.name,
    isin: quote.isin,
    series: quote.series,
    sector: quote.sector,
    industry: quote.industry,
    dateAdded: todayIST(),
    addedPrice: quote.ltp,
    cmp: quote.ltp,
    quantity: null,
    purchasePrice: null,
    ratingST: quote.prevClose ? (quote.ltp >= quote.prevClose ? 'B' : 'H') : 'B',
    ratingLT: 'B',
    isFavorite: false,
    notes: '',
    lastQuote: quote,
    updatedAt: new Date().toISOString()
  }, 0);
  if (!stock) {
    showToast('Could not add this stock.', 'error');
    return;
  }

  appState.stocks.unshift(stock);
  saveState();
  renderAll();
  showToast(`${normalized} added at ${formatINR(quote.ltp)}.`, 'success');
}

function toggleFavorite(id) {
  const stock = appState.stocks.find(item => item.id === id);
  if (!stock) return;
  stock.isFavorite = !stock.isFavorite;
  saveState();
  renderAll();
}

function deleteStock(id) {
  const stock = appState.stocks.find(item => item.id === id);
  if (!stock) return;
  askConfirmation(
    `Delete ${stock.symbol}?`,
    `Remove ${stock.name} (${stock.symbol}) from your watchlist? This cannot be undone.`,
    () => {
      appState.stocks = appState.stocks.filter(item => item.id !== id);
      saveState();
      renderAll();
      showToast(`${stock.symbol} removed.`, 'info');
    }
  );
}

// ---------------------------------------------------------------------------
// Refresh all
// ---------------------------------------------------------------------------

async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const index = next++;
      if (index >= items.length) return;
      results[index] = await fn(items[index], index);
    }
  });
  await Promise.all(workers);
  return results;
}

async function refreshAll() {
  if (!appState.stocks.length) {
    showToast('Add a stock before refreshing.', 'info');
    return;
  }
  if (appState.settings.dataSourceMode === 'manual') {
    showToast('Data source is set to Manual Entry. Enable NSE MCP in Settings.', 'info');
    return;
  }

  const button = $('btnRefreshAll');
  const icon = $('refreshIcon');
  const header = $('lastUpdatedHeader');
  if (icon) icon.classList.add('animate-spin');
  if (button) button.disabled = true;

  const stocks = [...appState.stocks];
  let done = 0;
  let updated = 0;
  let failed = 0;
  const errors = [];

  if (header) header.textContent = `Refreshing 0/${stocks.length}…`;

  await mapLimit(stocks, 3, async stock => {
    const quote = await fetchQuote(stock.symbol, appState.settings, { force: true });
    if (quote.mcpSuccess && quote.ltp) {
      applyQuoteToStock(stock, quote);
      updated++;
    } else {
      failed++;
      if (quote.errors?.length) errors.push(`${stock.symbol}: ${quote.errors[0]}`);
    }
    done++;
    if (header) header.textContent = `Refreshing ${done}/${stocks.length}…`;
  });

  const stamp = new Date().toISOString();
  appState.lastUpdated = stamp;
  saveState();
  renderAll();
  updateOnlineBanner();

  const time = formatTimeIST(stamp);
  const headerEl = $('lastUpdatedHeader');
  const mobileEl = $('lastUpdatedHeaderMob');
  if (headerEl) headerEl.textContent = time;
  if (mobileEl) mobileEl.textContent = time;
  if (icon) icon.classList.remove('animate-spin');
  if (button) button.disabled = false;

  if (updated > 0) {
    const prefix = useStaticQuotes(appState.settings) ? 'Updated from static snapshot:' : 'Updated';
    showToast(`${prefix} ${updated} stock(s)${failed ? `, ${failed} failed` : ''}.`, failed ? 'warning' : 'success');
  } else if (useStaticQuotes(appState.settings)) {
    showToast('No snapshot quotes matched your watchlist. Run the Refresh data workflow, or add a Custom Worker proxy in Settings.', 'warning');
  } else {
    showToast('No live quotes were returned. Check the proxy in Settings.', 'warning');
  }
  if (errors.length) mcpLog(`Refresh errors: ${errors.slice(0, 8).join(' | ')}`);
}

// ---------------------------------------------------------------------------
// Search and autocomplete
// ---------------------------------------------------------------------------

function renderGlobalSearchResults(query) {
  const dropdown = $('globalSearchDropdown');
  if (!dropdown) return;
  if (!query.trim()) {
    dropdown.classList.add('hidden');
    return;
  }
  const matches = searchStocks(query).slice(0, 15);
  if (!matches.length) {
    dropdown.innerHTML = '<div class="p-4 text-xs text-slate-500">No matching NSE symbols.</div>';
    dropdown.classList.remove('hidden');
    return;
  }

  dropdown.innerHTML = matches.map(match => {
    const saved = appState.stocks.some(stock => stock.symbol === match.symbol);
    return `
      <div class="p-3 hover:bg-sky-50/80 dark:hover:bg-slate-800 border-b last:border-0 border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
        <div class="min-w-0 flex-1 cursor-pointer" data-action="inspect" data-symbol="${escapeHtml(match.symbol)}">
          <div class="flex items-center gap-2">
            <span class="font-black font-mono text-sm text-sky-700 dark:text-sky-400">${escapeHtml(match.symbol)}</span>
            <span class="px-1.5 py-0.5 text-[10px] rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 truncate">${escapeHtml(match.sector)}</span>
            ${saved ? '<span class="px-1.5 py-0.5 text-[9px] font-bold rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300">Saved</span>' : ''}
          </div>
          <div class="text-xs font-medium text-slate-700 dark:text-slate-200 truncate mt-0.5">${escapeHtml(match.name)}</div>
          <div class="text-[10px] font-mono text-slate-400">ISIN: ${escapeHtml(match.isin)} • Click to fetch from NSE MCP</div>
        </div>
        <div class="flex items-center gap-2 flex-shrink-0">
          <button type="button" data-action="inspect" data-symbol="${escapeHtml(match.symbol)}" class="px-2.5 py-1.5 text-[11px] font-semibold bg-indigo-50 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 rounded-lg transition">Fetch MCP</button>
          <button type="button" data-action="quick-add" data-symbol="${escapeHtml(match.symbol)}" class="px-2.5 py-1.5 text-[11px] font-semibold ${saved ? 'bg-slate-100 dark:bg-slate-800 text-slate-500' : 'bg-sky-600 hover:bg-sky-700 text-white'} rounded-lg transition">${saved ? 'In List' : '+ Watchlist'}</button>
        </div>
      </div>
    `;
  }).join('');
  dropdown.classList.remove('hidden');
}

function setupGlobalExplorerSearch() {
  const input = $('globalStockSearch');
  const dropdown = $('globalSearchDropdown');
  const clear = $('btnClearGlobalSearch');
  if (!input || !dropdown) return;

  input.addEventListener('input', () => {
    const query = input.value.trim();
    clear?.classList.toggle('hidden', query.length === 0);
    renderGlobalSearchResults(query);
  });

  clear?.addEventListener('click', () => {
    input.value = '';
    clear.classList.add('hidden');
    dropdown.classList.add('hidden');
  });

  document.addEventListener('click', event => {
    if (!input.contains(event.target) && !dropdown.contains(event.target)) {
      dropdown.classList.add('hidden');
    }
  });
}

function setupAutocompleteField(inputId, listId) {
  const input = $(inputId);
  const list = $(listId);
  if (!input || !list) return;

  input.addEventListener('input', () => {
    const query = input.value.trim();
    if (!query) {
      list.classList.add('hidden');
      return;
    }
    const matches = searchStocks(query).slice(0, 20);
    list.innerHTML = matches.map(match => `
      <div class="p-2.5 hover:bg-sky-50 dark:hover:bg-slate-700 cursor-pointer border-b last:border-0 border-slate-100 dark:border-slate-700 flex justify-between items-center" data-suggestion-symbol="${escapeHtml(match.symbol)}">
        <div class="min-w-0">
          <div class="flex items-center gap-2">
            <span class="font-bold font-mono text-sky-700 dark:text-sky-300">${escapeHtml(match.symbol)}</span>
            <span class="px-1 py-0.5 text-[9px] rounded bg-slate-100 dark:bg-slate-800 text-slate-500 truncate">${escapeHtml(match.sector)}</span>
          </div>
          <div class="text-[11px] text-slate-600 dark:text-slate-300 truncate">${escapeHtml(match.name)}</div>
          <div class="text-[9px] text-slate-400 font-mono">ISIN: ${escapeHtml(match.isin)}</div>
        </div>
        <div class="text-right font-mono text-[10px] font-semibold text-indigo-600 dark:text-indigo-400 flex-shrink-0">Fetch MCP</div>
      </div>
    `).join('');
    list.classList.remove('hidden');
  });

  input.addEventListener('blur', () => {
    setTimeout(() => list.classList.add('hidden'), 180);
  });
}

async function handleSuggestionPick(symbol) {
  ['quickSearchSuggestionsList', 'symbolSuggestionsList', 'stockSuggestionsList'].forEach(id => $(id)?.classList.add('hidden'));
  showToast(`Querying NSE MCP for ${symbol}…`, 'info');
  const quote = await fetchQuote(symbol, appState.settings, { force: true });
  populateStockForm(quote);
  if (quote.mcpSuccess && quote.ltp) {
    showToast(`Fetched ${symbol} at ${formatINR(quote.ltp)}.`, 'success');
  } else {
    showToast('Could not fetch a live price. Enter it manually or check the proxy.', 'warning');
  }
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

function updateProxyModeUI() {
  const mode = $('cfgProxyMode')?.value;
  const wrapper = $('customProxyWrapper');
  if (wrapper) wrapper.classList.toggle('hidden', mode !== 'custom');
  const hint = $('proxyModeHint');
  if (hint) {
    if (mode === 'same_origin') {
      if (!window.location.protocol.startsWith('http')) {
        hint.textContent = 'Same-origin proxy needs the app to be opened through server.mjs. Add a worker URL instead.';
      } else if (isStaticHosting()) {
        hint.textContent = 'Static hosting reads data/nifty.json, data/quotes.json and data/recommendations.json. For live prices, deploy worker.js and choose Custom Worker / Proxy URL.';
      } else {
        hint.textContent = `Using this app's own server at ${window.location.origin}/mcp/live. Start it with "node server.mjs".`;
      }
    } else if (mode === 'custom') {
      hint.textContent = 'Use a Cloudflare Worker or another proxy that accepts ?url=… and forwards POST requests.';
    } else {
      hint.textContent = 'Direct browser calls usually fail because NSE only allows its own origins.';
    }
  }
}

function openSettingsModal() {
  $('cfgDataSourceMode').value = appState.settings.dataSourceMode;
  $('cfgMcpLiveUrl').value = appState.settings.mcpLiveUrl || NSE_LIVE_URL;
  $('cfgMcpBhavcopyUrl').value = appState.settings.mcpBhavcopyUrl || NSE_BHAVCOPY_URL;
  $('cfgProxyMode').value = appState.settings.proxyMode;
  $('cfgApiBaseUrl').value = appState.settings.apiBaseUrl || '';
  updateProxyModeUI();
  openModal('modalSettings');
}

function saveSettings() {
  const mode = $('cfgProxyMode').value;
  const apiBaseUrl = $('cfgApiBaseUrl').value.trim();
  if (mode === 'custom') {
    try {
      const parsed = new URL(apiBaseUrl);
      if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('bad protocol');
    } catch {
      showToast('Enter a valid http(s) proxy URL.', 'error');
      return;
    }
  }

  appState.settings.dataSourceMode = $('cfgDataSourceMode').value;
  appState.settings.mcpLiveUrl = $('cfgMcpLiveUrl').value.trim() || NSE_LIVE_URL;
  appState.settings.mcpBhavcopyUrl = $('cfgMcpBhavcopyUrl').value.trim() || NSE_BHAVCOPY_URL;
  appState.settings.proxyMode = mode;
  appState.settings.apiBaseUrl = apiBaseUrl;
  resetMcpConnection();
  saveState();
  renderAll();
  closeModal('modalSettings');
  showToast('NSE MCP settings saved.', 'success');
  if (mode === 'same_origin' && !window.location.protocol.startsWith('http')) {
    showToast('Open the app through server.mjs for the local proxy to work.', 'warning');
  }
}

async function testMcpConnection() {
  const status = $('mcpTestStatus');
  if (!status) return;
  const settings = {
    dataSourceMode: $('cfgDataSourceMode').value,
    mcpLiveUrl: $('cfgMcpLiveUrl').value.trim() || NSE_LIVE_URL,
    mcpBhavcopyUrl: $('cfgMcpBhavcopyUrl').value.trim() || NSE_BHAVCOPY_URL,
    proxyMode: $('cfgProxyMode').value,
    apiBaseUrl: $('cfgApiBaseUrl').value.trim()
  };
  resetMcpConnection();
  status.textContent = 'Testing RELIANCE…';
  status.className = 'text-[11px] font-mono text-sky-600';
  const quote = await fetchQuote('RELIANCE', settings, { force: true });
  if (quote.mcpSuccess && quote.ltp) {
    status.textContent = `Connected — RELIANCE ${formatINR(quote.ltp)} (${quote.source})`;
    status.className = 'text-[11px] font-mono text-emerald-600 font-bold';
    mcpLog(`Test succeeded: RELIANCE ${quote.ltp} via ${quote.source}`);
  } else {
    status.textContent = quote.errors?.length ? `Failed: ${quote.errors.join(' | ')}` : 'No matching quote returned. See the trace below.';
    status.className = 'text-[11px] font-mono text-rose-600 font-bold';
  }
}

const WORKER_CODE = `export default {
  async fetch(request) {
    const cors = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Accept, Mcp-Session-Id, Mcp-Protocol-Version",
      "Access-Control-Expose-Headers": "Mcp-Session-Id"
    };
    if (request.method === "OPTIONS") return new Response(null, { headers: cors });
    if (request.method !== "POST") return new Response("Method not allowed", { status: 405, headers: cors });

    const url = new URL(request.url);
    const allowed = {
      "/mcp/live": "https://mcp.nseindia.in/cmmkt/mcp",
      "/mcp/bhavcopy": "https://mcp.nseindia.in/bhavcopy/cm/mcp"
    };
    const fromQuery = url.searchParams.get("url");
    const target = allowed[url.pathname] || fromQuery;
    if (!target || !["https://mcp.nseindia.in/cmmkt/mcp", "https://mcp.nseindia.in/bhavcopy/cm/mcp"].includes(target)) {
      return new Response("Blocked target", { status: 403, headers: cors });
    }

    const headers = { "Content-Type": "application/json", "Accept": "application/json, text/event-stream" };
    for (const name of ["mcp-session-id", "mcp-protocol-version"]) {
      const value = request.headers.get(name);
      if (value) headers[name] = value;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25000);
    try {
      const response = await fetch(target, { method: "POST", headers, body: await request.text(), signal: controller.signal });
      const out = new Headers(cors);
      out.set("Content-Type", response.headers.get("content-type") || "application/json");
      const session = response.headers.get("mcp-session-id");
      if (session) out.set("Mcp-Session-Id", session);
      out.set("Cache-Control", "no-store");
      return new Response(await response.text(), { status: response.status, headers: out });
    } catch (error) {
      return new Response(JSON.stringify({ error: "Proxy failed", detail: String(error) }), {
        status: 502, headers: { ...cors, "Content-Type": "application/json" }
      });
    } finally {
      clearTimeout(timer);
    }
  }
};`;

async function copyWorkerCode() {
  try {
    await navigator.clipboard.writeText(WORKER_CODE);
    showToast('Cloudflare Worker script copied.', 'success');
  } catch {
    const textarea = document.createElement('textarea');
    textarea.value = WORKER_CODE;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    try { document.execCommand('copy'); showToast('Worker script copied.', 'success'); }
    catch { showToast('Could not copy automatically. Select the worker.js file instead.', 'warning'); }
    document.body.removeChild(textarea);
  }
}

// ---------------------------------------------------------------------------
// Import / export
// ---------------------------------------------------------------------------

function downloadFile(content, filename, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportCsv() {
  if (!appState.stocks.length) {
    showToast('There is nothing to export yet.', 'info');
    return;
  }
  downloadFile(stocksToCsv(appState.stocks), `nse-watchlist-${todayIST()}.csv`, 'text/csv;charset=utf-8');
  closeModal('modalDataTransfer');
  showToast('CSV exported.', 'success');
}

function exportJson() {
  const backup = {
    schemaVersion: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    settings: appState.settings,
    stocks: appState.stocks
  };
  downloadFile(JSON.stringify(backup, null, 2), `nse-tracker-backup-${todayIST()}.json`, 'application/json');
  closeModal('modalDataTransfer');
  showToast('JSON backup exported.', 'success');
}

function applyImportedStocks(stocks, mode) {
  if (mode === 'merge') {
    appState.stocks = mergeStocks(appState.stocks, stocks);
  } else {
    appState.stocks = stocks;
  }
  saveState();
  renderAll();
  closeModal('modalDataTransfer');
  showToast(`${stocks.length} stock(s) ${mode === 'merge' ? 'merged' : 'imported'}.`, 'success');
}

function offerImport(stocks, invalid, sourceLabel) {
  const skipped = invalid ? ` ${invalid} invalid row(s) were skipped.` : '';
  askConfirmation(
    `Import ${stocks.length} stock(s)?`,
    `${sourceLabel}: found ${stocks.length} valid stock(s).${skipped} Merge keeps your current watchlist; replace removes it first.`,
    () => applyImportedStocks(stocks, 'replace'),
    {
      okLabel: 'Replace',
      okClass: 'bg-rose-600 hover:bg-rose-700',
      extraLabel: stocks.length ? 'Merge' : null,
      extraClass: 'bg-emerald-600 hover:bg-emerald-700',
      onExtra: stocks.length ? () => applyImportedStocks(stocks, 'merge') : null
    }
  );
}

function handleImportFile(event) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) return;
  if (file.size > 5 * 1024 * 1024) {
    showToast('Backup file is too large (max 5 MB).', 'error');
    return;
  }
  const reader = new FileReader();
  reader.onload = loadEvent => {
    const text = String(loadEvent.target?.result || '');
    const name = file.name.toLowerCase();
    try {
      if (name.endsWith('.json')) {
        const parsed = JSON.parse(text);
        const result = validateBackup(parsed);
        if (result.error) {
          showToast(result.error, 'error');
          return;
        }
        if (!result.stocks.length) {
          showToast('No valid stocks found in this backup.', 'error');
          return;
        }
        offerImport(result.stocks, result.invalid, 'JSON backup');
      } else {
        const rows = parseCsv(text);
        const result = csvRowsToStocks(rows);
        if (!result.stocks.length) {
          showToast('No valid stocks found in this CSV.', 'error');
          return;
        }
        offerImport(result.stocks, result.invalid, 'CSV file');
      }
    } catch (error) {
      showToast(`Could not read the file: ${error.message}`, 'error');
    }
  };
  reader.onerror = () => showToast('Could not read the file.', 'error');
  reader.readAsText(file);
}

// ---------------------------------------------------------------------------
// Theme and PWA
// ---------------------------------------------------------------------------

function applyTheme(theme) {
  appState.theme = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.classList.toggle('dark', appState.theme === 'dark');
  const icon = $('themeIcon');
  if (icon) icon.className = `ph-bold ${appState.theme === 'dark' ? 'ph-sun' : 'ph-moon'} text-base`;
}

function initPwa() {
  if ('serviceWorker' in navigator && window.location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js').catch(error => console.warn('Service worker registration failed:', error));
  }

  let deferredPrompt = null;
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    deferredPrompt = event;
    const button = $('btnInstallPwa');
    if (!button) return;
    button.classList.remove('hidden');
    button.classList.add('flex');
    button.onclick = async () => {
      if (!deferredPrompt) return;
      deferredPrompt.prompt();
      await deferredPrompt.userChoice;
      deferredPrompt = null;
      setHeaderMenuOpen(false);
      button.classList.add('hidden');
      button.classList.remove('flex');
    };
  });

  window.addEventListener('appinstalled', () => {
    showToast('App installed.', 'success');
    const button = $('btnInstallPwa');
    if (!button) return;
    button.classList.add('hidden');
    button.classList.remove('flex');
  });
}

// ---------------------------------------------------------------------------
// Event wiring and init
// ---------------------------------------------------------------------------

function setupEventListeners() {
  $('btnOpenAddModal')?.addEventListener('click', () => openAddStockModal());
  $('btnOpenSettings')?.addEventListener('click', openSettingsModal);
  $('btnOpenAbout')?.addEventListener('click', () => openModal('modalAbout'));
  $('btnOpenDataModal')?.addEventListener('click', () => openModal('modalDataTransfer'));
  $('stockForm')?.addEventListener('submit', handleSaveStock);
  $('btnRefreshAll')?.addEventListener('click', refreshAll);

  const dashboardCards = $('dashboardCards');
  if (dashboardCards) {
    dashboardCards.addEventListener('click', event => {
      const card = event.target.closest('[data-summary]');
      if (card) openSummaryModal(card.dataset.summary);
    });
    dashboardCards.addEventListener('keydown', event => {
      const card = event.target.closest('[data-summary]');
      if (!card) return;
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        openSummaryModal(card.dataset.summary);
      }
    });
  }

  $('btnThemeToggle')?.addEventListener('click', () => {
    applyTheme(appState.theme === 'dark' ? 'light' : 'dark');
    saveState();
  });

  $$('.view-toggle-btn').forEach(button => {
    button.addEventListener('click', () => {
      appState.viewMode = button.dataset.view;
      saveState();
      renderAll();
    });
  });

  $$('.filter-pill').forEach(button => {
    button.addEventListener('click', () => {
      appState.filter = button.dataset.filter;
      saveState();
      renderAll();
    });
  });

  $('watchlistSearch')?.addEventListener('input', event => {
    appState.searchQuery = event.target.value.slice(0, 100);
    saveState();
    renderAll();
  });

  $('sortSelect')?.addEventListener('change', event => {
    appState.sortField = event.target.value;
    saveState();
    renderAll();
  });

  $('btnDetailRefreshMcp')?.addEventListener('click', () => {
    if (currentInspectedSymbol) openStockDetails(currentInspectedSymbol);
  });

  $('btnDetailAddWatchlist')?.addEventListener('click', async () => {
    if (!currentInspectedSymbol) return;
    closeModal('modalStockDetails');
    await quickAddStockToWatchlist(currentInspectedSymbol);
  });

  $('cfgProxyMode')?.addEventListener('change', updateProxyModeUI);
  $('btnTestMcpConnection')?.addEventListener('click', testMcpConnection);
  $('btnCopyWorkerCode')?.addEventListener('click', copyWorkerCode);
  $('importFileInput')?.addEventListener('change', handleImportFile);

  // Header actions live in a compact "three dots" menu.
  const headerMenuTrigger = $('btnHeaderMenu');
  const headerMenu = $('headerActionMenu');
  headerMenuTrigger?.addEventListener('click', event => {
    event.stopPropagation();
    setHeaderMenuOpen(!headerMenuIsOpen());
  });
  headerMenu?.addEventListener('click', event => {
    if (event.target.closest('button')) setHeaderMenuOpen(false);
  });
  document.addEventListener('click', event => {
    if (!headerMenuIsOpen()) return;
    if (headerMenu?.contains(event.target) || headerMenuTrigger?.contains(event.target)) return;
    setHeaderMenuOpen(false);
  });

  // Static controls use data-action so no inline handlers are needed.
  document.addEventListener('click', event => {
    const target = event.target.closest('[data-action]');
    if (!target) return;
    const action = target.dataset.action;
    if (action === 'open-details') {
      $('globalSearchDropdown')?.classList.add('hidden');
      openStockDetails(target.dataset.symbol);
    } else if (action === 'toggle-favorite') {
      toggleFavorite(target.dataset.id);
    } else if (action === 'edit-stock') {
      openEditStockModal(target.dataset.id);
    } else if (action === 'delete-stock') {
      deleteStock(target.dataset.id);
    } else if (action === 'inspect') {
      $('globalSearchDropdown')?.classList.add('hidden');
      openStockDetails(target.dataset.symbol);
    } else if (action === 'quick-add') {
      $('globalSearchDropdown')?.classList.add('hidden');
      quickAddStockToWatchlist(target.dataset.symbol);
    } else if (action === 'close-add') {
      closeModal('modalAddStock');
    } else if (action === 'close-details') {
      closeModal('modalStockDetails');
    } else if (action === 'close-settings') {
      closeModal('modalSettings');
    } else if (action === 'close-data') {
      closeModal('modalDataTransfer');
    } else if (action === 'close-summary') {
      closeSummaryModal();
    } else if (action === 'row-nifty') {
      openNiftyRowDetails(target.dataset.symbol);
    } else if (action === 'row-rec') {
      openRecRowDetails(target.dataset.recId);
    } else if (action === 'open-ipo') {
      openIpoDetails(target.dataset.ipoId);
    } else if (action === 'ipo-summary') {
      openIpoSummaryModal(target.dataset.ipoSummary);
    } else if (action === 'close-ipo-details') {
      closeModal('modalIpoDetails');
    } else if (action === 'retry-ipo-detail' || action === 'refresh-ipo-detail') {
      const id = target.dataset.ipoId;
      loadIpoDetail(id, true)
        .then(detail => {
          if (ipoDetailId === id) {
            if ($('ipoDetailBody')) $('ipoDetailBody').innerHTML = renderIpoDetailBody(detail, ipoState.items.find(item => item.id === id));
            showToast('IPO analysis refreshed.', 'success');
          }
        })
        .catch(error => showToast(String(error.message || error), 'warning'));
    } else if (action === 'close-row-details') {
      closeModal('modalRowDetails');
    } else if (action === 'close-about') {
      closeModal('modalAbout');
    } else if (action === 'save-settings') {
      saveSettings();
    } else if (action === 'export-csv') {
      exportCsv();
    } else if (action === 'export-json') {
      exportJson();
    } else if (action === 'print') {
      window.print();
    }
  });

  document.addEventListener('mousedown', event => {
    const suggestion = event.target.closest('[data-suggestion-symbol]');
    if (!suggestion) return;
    event.preventDefault();
    handleSuggestionPick(suggestion.dataset.suggestionSymbol);
  });

  document.addEventListener('keydown', event => {
    if (event.key === 'Enter' || event.key === ' ') {
      const ipoTarget = event.target.closest('[data-action="open-ipo"][data-ipo-id]');
      if (ipoTarget && event.target.tagName !== 'BUTTON' && event.target.tagName !== 'A') {
        event.preventDefault();
        openIpoDetails(ipoTarget.dataset.ipoId);
        return;
      }
    }
    if (event.key !== 'Escape') return;
    if (headerMenuIsOpen()) {
      setHeaderMenuOpen(false);
      $('btnHeaderMenu')?.focus();
      return;
    }
    if (anyModalOpen()) closeTopModal();
  });

  window.addEventListener('online', updateOnlineBanner);
  window.addEventListener('offline', updateOnlineBanner);

  setupGlobalExplorerSearch();
  setupNiftyEvents();
  setupRecsEvents();
  setupIpoEvents();
  setupCustomDropdowns();
  setupAutocompleteField('modalQuickSearchInput', 'quickSearchSuggestionsList');
  setupAutocompleteField('formSymbol', 'symbolSuggestionsList');
  setupAutocompleteField('formName', 'stockSuggestionsList');

  setInterval(updateMarketStatus, 60_000);
  startHeaderClock();
}

function setLastUpdatedDisplay() {
  const value = appState.lastUpdated ? formatTimeIST(appState.lastUpdated) : '—';
  const header = $('lastUpdatedHeader');
  const mobile = $('lastUpdatedHeaderMob');
  if (header) header.textContent = value;
  if (mobile) mobile.textContent = value;
}

function init() {
  loadState();
  loadNiftyCache();
  loadRecsCache();
  loadIpoCache();
  applyTheme(appState.theme);
  updateMarketStatus();
  setupEventListeners();
  populateNiftySectors();
  initPwa();
  updateOnlineBanner();
  setLastUpdatedDisplay();
  renderAll();
  renderNiftySummary();
  renderIpos();
  updateNiftyStatus();

  if (!window.location.protocol.startsWith('http')) {
    setTimeout(() => showToast('Open this app through "node server.mjs" (or set a proxy URL) so live NSE data can load.', 'warning'), 500);
  }
}

init();
