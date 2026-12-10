#!/usr/bin/env node
// Small dependency-free server for the NSE Stock Tracker.
//
// It serves the static PWA and proxies JSON-RPC POST requests to NSE's public
// MCP servers. NSE only allows its own origins, so a browser page needs a
// same-origin endpoint like this (or the Cloudflare Worker in worker.js).

import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  NIFTY50_FALLBACK,
  NSE_MASTER,
  parseNiftyConstituentsCsv,
  parseStockAnalysisDataJson,
  parseStockAnalysisForecast,
  parseTrendlyneResearchReports,
  parseGoogleNewsRss,
  parseRecommendationHeadline,
  parseNseEquityListCsv,
  buildEquityIndex,
  findEquityByName,
  recommendationUpside,
  readToolResult,
  extractQuoteFromText,
  TRENDLYNE_RESEARCH_URL,
  NSE_EQUITY_LIST_URL
} from './lib.js';

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)));
const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || '127.0.0.1';
const MAX_BODY = 1024 * 1024;
const TIMEOUT_MS = 25_000;

const NSE_MCP_URL = 'https://mcp.nseindia.in/cmmkt/mcp';
const NIFTY_CSV_URL = 'https://archives.nseindia.com/content/indices/ind_nifty50list.csv';
const STOCKANALYSIS_BASE = 'https://stockanalysis.com/quote/nse';
const BROWSER_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125 Safari/537.36';
const CONSTITUENT_TTL_MS = 12 * 60 * 60 * 1000;
const QUOTE_TTL_MS = 3 * 60 * 1000;
const ANALYST_TTL_MS = 4 * 60 * 60 * 1000;
const EQUITY_TTL_MS = 24 * 60 * 60 * 1000;
const TRENDLYNE_TTL_MS = 15 * 60 * 1000;
const NEWS_RECO_TTL_MS = 30 * 60 * 1000;
const RECO_COMBINED_TTL_MS = 5 * 60 * 1000;

const GOOGLE_NEWS_RSS = 'https://news.google.com/rss/search';
const TRENDLYNE_PAGES = [1, 2, 3, 4, 5];
const TRENDLYNE_BROKERS = ['Anand Rathi', 'Motilal Oswal'];
const NEWS_QUERIES = [
  { broker: 'Jefferies', query: '"Jefferies" India target price' },
  { broker: 'Morgan Stanley', query: '"Morgan Stanley" India target price' },
  { broker: '5paisa', query: '"5paisa" target price stock' },
  { broker: 'Angel One', query: '"Angel One" target price stock' },
  { broker: 'Anand Rathi', query: '"Anand Rathi" target price stock' },
  { broker: '', query: '"target of Rs" India broker' }
];
const NIFTY_SYMBOLS = new Set(NIFTY50_FALLBACK.map(item => item.symbol));


const PROXY_TARGETS = new Map([
  ['/mcp/live', 'https://mcp.nseindia.in/cmmkt/mcp'],
  ['/mcp/bhavcopy', 'https://mcp.nseindia.in/bhavcopy/cm/mcp']
]);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8'
};

function corsHeaders() {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Accept, Mcp-Session-Id, Mcp-Protocol-Version',
    'Access-Control-Expose-Headers': 'Mcp-Session-Id'
  };
}

function sendJson(response, status, payload) {
  const body = JSON.stringify(payload);
  response.writeHead(status, {
    ...corsHeaders(),
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store'
  });
  response.end(body);
}

async function readBody(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_BODY) throw new Error('Request body too large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function proxy(request, response, target) {
  let body;
  try {
    body = await readBody(request);
  } catch (error) {
    sendJson(response, 413, { error: error.message });
    return;
  }

  const headers = {
    'Content-Type': 'application/json',
    'Accept': 'application/json, text/event-stream'
  };
  for (const name of ['mcp-session-id', 'mcp-protocol-version']) {
    const value = request.headers[name];
    if (value) headers[name] = value;
  }

  try {
    const upstream = await fetch(target, {
      method: 'POST',
      headers,
      body,
      signal: AbortSignal.timeout(TIMEOUT_MS)
    });
    const text = await upstream.text();
    const out = {
      ...corsHeaders(),
      'Content-Type': upstream.headers.get('content-type') || 'application/json',
      'Cache-Control': 'no-store',
      'Content-Length': Buffer.byteLength(text)
    };
    const session = upstream.headers.get('mcp-session-id');
    if (session) out['Mcp-Session-Id'] = session;
    response.writeHead(upstream.status, out);
    response.end(text);
  } catch (error) {
    const timedOut = error.name === 'TimeoutError' || error.name === 'AbortError';
    sendJson(response, timedOut ? 504 : 502, {
      error: timedOut ? 'NSE MCP request timed out' : 'NSE MCP request failed',
      detail: String(error.message || error)
    });
  }
}

// ---------------------------------------------------------------------------
// Nifty 50 API
// ---------------------------------------------------------------------------

const apiCache = new Map();
const apiInflight = new Map();

function flag(value) {
  return ['1', 'true', 'yes', 'force'].includes(String(value ?? '').toLowerCase());
}

async function cachedPayload(key, ttlMs, loader, { force = false } = {}) {
  const entry = apiCache.get(key);
  if (!force && entry && Date.now() - entry.at < ttlMs) {
    return { ...entry.payload, cached: true };
  }
  if (apiInflight.has(key)) return apiInflight.get(key);

  const promise = (async () => {
    try {
      const payload = await loader();
      const stamped = { ...payload, fetchedAt: payload.fetchedAt || new Date().toISOString() };
      apiCache.set(key, { at: Date.now(), payload: stamped });
      return stamped;
    } catch (error) {
      // Serve stale data rather than failing the whole table.
      if (entry) {
        return { ...entry.payload, stale: true, warning: String(error.message || error) };
      }
      throw error;
    } finally {
      apiInflight.delete(key);
    }
  })();
  apiInflight.set(key, promise);
  return promise;
}

async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const index = cursor++;
      if (index >= items.length) return;
      try {
        results[index] = await fn(items[index]);
      } catch (error) {
        results[index] = { error: String(error.message || error) };
      }
    }
  });
  await Promise.all(workers);
  return results;
}

async function loadConstituents() {
  try {
    const response = await fetch(NIFTY_CSV_URL, {
      headers: { 'User-Agent': BROWSER_UA, Accept: 'text/csv,text/plain,*/*' },
      signal: AbortSignal.timeout(15_000)
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const constituents = parseNiftyConstituentsCsv(await response.text());
    if (constituents.length < 45) throw new Error(`Only ${constituents.length} constituents parsed`);
    return {
      constituents,
      source: 'NSE Indices — ind_nifty50list.csv',
      sourceUrl: NIFTY_CSV_URL
    };
  } catch (error) {
    return {
      constituents: NIFTY50_FALLBACK.map(item => ({ ...item })),
      source: 'Embedded Nifty 50 fallback list',
      warning: `Live constituent list unavailable: ${error.message}`
    };
  }
}

async function fetchNseQuote(symbol) {
  const body = JSON.stringify({
    jsonrpc: '2.0',
    id: Date.now(),
    method: 'tools/call',
    params: { name: 'cm_get_stock_quote', arguments: { symbol } }
  });
  let lastError = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetch(NSE_MCP_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream'
        },
        body,
        signal: AbortSignal.timeout(15_000)
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const rpc = await response.json();
      const extracted = readToolResult(rpc);
      if (extracted.error) throw new Error(extracted.error);
      const quote = extractQuoteFromText(extracted.value, symbol, null, 'NSE Live MCP');
      if (!quote || !(quote.ltp > 0)) throw new Error('No quote data');
      return {
        symbol,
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
        updatedAt: quote.updatedAt
      };
    } catch (error) {
      lastError = error;
      if (attempt === 0) await new Promise(resolve => setTimeout(resolve, 500));
    }
  }
  throw lastError || new Error('Quote request failed');
}

async function loadQuotes() {
  const { constituents } = await getConstituents(false);
  const results = await mapLimit(constituents, 6, async item => {
    try {
      return { symbol: item.symbol, quote: await fetchNseQuote(item.symbol) };
    } catch (error) {
      return { symbol: item.symbol, error: String(error.message || error) };
    }
  });

  const quotes = {};
  const errors = [];
  for (const result of results) {
    if (result.quote) quotes[result.symbol] = result.quote;
    else if (result.error) errors.push({ symbol: result.symbol, error: result.error });
  }
  return {
    quotes,
    errors,
    total: constituents.length,
    ok: Object.keys(quotes).length,
    source: 'NSE India MCP — cm_get_stock_quote',
    note: 'Snapshot from NSE’s public MCP endpoint. Prices may be delayed during market hours.'
  };
}

async function fetchAnalystForecast(symbol) {
  const slugs = [...new Set([
    symbol.replace(/-/g, '_'),
    symbol,
    symbol.replace(/-/g, '')
  ])];
  let lastError = null;

  for (const slug of slugs) {
    try {
      const response = await fetch(`${STOCKANALYSIS_BASE}/${encodeURIComponent(slug)}/forecast/__data.json`, {
        headers: { 'User-Agent': BROWSER_UA, Accept: 'application/json' },
        signal: AbortSignal.timeout(15_000)
      });
      if (!response.ok) {
        lastError = new Error(`HTTP ${response.status}`);
        continue;
      }
      const parsed = parseStockAnalysisDataJson(await response.json());
      if (parsed && (parsed.target || parsed.consensus)) return parsed;
    } catch (error) {
      lastError = error;
    }
  }

  // Some symbols (e.g. BAJAJ-AUTO) have a different __data.json slug. The
  // forecast page still contains the same summary text, so parse that next.
  for (const slug of slugs) {
    try {
      const response = await fetch(`${STOCKANALYSIS_BASE}/${encodeURIComponent(slug)}/forecast/`, {
        headers: { 'User-Agent': BROWSER_UA, Accept: 'text/html' },
        signal: AbortSignal.timeout(20_000)
      });
      if (!response.ok) {
        lastError = new Error(`HTTP ${response.status}`);
        continue;
      }
      const parsed = parseStockAnalysisForecast(await response.text());
      if (parsed && (parsed.target || parsed.consensus)) return parsed;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError || new Error('No analyst forecast found');
}

async function loadAnalysts() {
  const { constituents } = await getConstituents(false);
  const results = await mapLimit(constituents, 6, async item => {
    try {
      return { symbol: item.symbol, data: await fetchAnalystForecast(item.symbol) };
    } catch (error) {
      return { symbol: item.symbol, error: String(error.message || error) };
    }
  });

  const analysts = {};
  const errors = [];
  for (const result of results) {
    if (result.data) analysts[result.symbol] = result.data;
    else if (result.error) errors.push({ symbol: result.symbol, error: result.error });
  }
  return {
    analysts,
    errors,
    total: constituents.length,
    ok: Object.keys(analysts).length,
    source: 'StockAnalysis.com — S&P Global Market Intelligence / TipRanks',
    sourceUrl: 'https://stockanalysis.com/quote/nse/RELIANCE/forecast/',
    note: 'Consensus targets update every hour to every three days; individual analyst actions update near real-time. Targets are third-party estimates, not NSE data.'
  };
}

function getConstituents(force) {
  return cachedPayload('nifty:constituents', CONSTITUENT_TTL_MS, loadConstituents, { force });
}

function getQuotes(force) {
  return cachedPayload('nifty:quotes', QUOTE_TTL_MS, loadQuotes, { force });
}

function getAnalysts(force) {
  return cachedPayload('nifty:analysts', ANALYST_TTL_MS, loadAnalysts, { force });
}

export { getConstituents, getQuotes, getAnalysts, getRecommendations, fetchNseQuote, mapLimit };

async function handleNiftyApi(response, url) {
  const force = flag(url.searchParams.get('refresh'));
  try {
    if (url.pathname === '/api/nifty/constituents') {
      sendJson(response, 200, await getConstituents(force));
      return;
    }
    if (url.pathname === '/api/nifty/quotes') {
      sendJson(response, 200, await getQuotes(force));
      return;
    }
    if (url.pathname === '/api/nifty/analysts') {
      sendJson(response, 200, await getAnalysts(force));
      return;
    }
    if (url.pathname === '/api/nifty') {
      const [constituents, quotes, analysts] = await Promise.all([
        getConstituents(force), getQuotes(force), getAnalysts(force)
      ]);
      sendJson(response, 200, {
        constituents,
        quotes,
        analysts,
        generatedAt: new Date().toISOString()
      });
      return;
    }
    sendJson(response, 404, { error: 'Unknown Nifty API endpoint' });
  } catch (error) {
    sendJson(response, 502, {
      error: 'Nifty data unavailable',
      detail: String(error.message || error)
    });
  }
}

// ---------------------------------------------------------------------------
// Stock recommendations API
// ---------------------------------------------------------------------------

async function fetchText(url, accept = 'text/html') {
  const response = await fetch(url, {
    headers: {
      'User-Agent': BROWSER_UA,
      Accept: accept,
      'Accept-Language': 'en-IN,en;q=0.9'
    },
    signal: AbortSignal.timeout(20_000)
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.text();
}

async function loadEquityList() {
  try {
    const rows = parseNseEquityListCsv(await fetchText(NSE_EQUITY_LIST_URL, 'text/csv,text/plain,*/*'));
    if (rows.length < 500) throw new Error(`Only ${rows.length} equities parsed`);
    return {
      rows,
      source: 'NSE EQUITY_L.csv',
      sourceUrl: NSE_EQUITY_LIST_URL
    };
  } catch (error) {
    const rows = [];
    const seen = new Set();
    for (const item of [...Object.values(NSE_MASTER), ...NIFTY50_FALLBACK]) {
      if (!item?.symbol || seen.has(item.symbol)) continue;
      seen.add(item.symbol);
      rows.push({ symbol: item.symbol, name: item.name, series: item.series || 'EQ' });
    }
    return {
      rows,
      source: 'Embedded NSE symbol fallback',
      warning: `Live equity list unavailable: ${error.message}`
    };
  }
}

function stripPublisher(title, publisher) {
  const text = String(title ?? '').trim();
  const suffix = publisher ? ` - ${publisher}` : '';
  return suffix && text.endsWith(suffix) ? text.slice(0, -suffix.length).trim() : text;
}

async function loadTrendlyneReports() {
  const urls = [
    ...TRENDLYNE_PAGES.map(page => `${TRENDLYNE_RESEARCH_URL}?page=${page}`),
    ...TRENDLYNE_BROKERS.map(broker => `${TRENDLYNE_RESEARCH_URL}broker/${encodeURIComponent(broker)}/`)
  ];
  const results = await mapLimit(urls, 3, async url => parseTrendlyneResearchReports(await fetchText(url)));

  const recommendations = [];
  const errors = [];
  let okRequests = 0;
  for (const result of results) {
    if (Array.isArray(result)) {
      okRequests++;
      recommendations.push(...result);
    } else if (result?.error) {
      errors.push(result.error);
    }
  }
  return {
    recommendations,
    totalRequests: urls.length,
    okRequests,
    errors,
    source: 'Trendlyne research reports',
    sourceUrl: TRENDLYNE_RESEARCH_URL,
    note: 'Broker research calls scraped from Trendlyne. Report dates and LTPs are as published; verify on the linked report.'
  };
}

async function loadNewsRecommendations(equityRows) {
  const index = buildEquityIndex(equityRows);
  const results = await mapLimit(NEWS_QUERIES, 2, async ({ broker, query }) => {
    const url = new URL(GOOGLE_NEWS_RSS);
    url.searchParams.set('q', query);
    url.searchParams.set('hl', 'en-IN');
    url.searchParams.set('gl', 'IN');
    url.searchParams.set('ceid', 'IN:en');
    const items = parseGoogleNewsRss(await fetchText(url.toString(), 'application/rss+xml, application/xml, text/xml, */*'));
    return { broker, items: items.slice(0, 30) };
  });

  const recommendations = [];
  const errors = [];
  const seen = new Set();
  let okRequests = 0;
  for (const result of results) {
    if (!Array.isArray(result.items)) {
      if (result.error) errors.push(result.error);
      continue;
    }
    okRequests++;
    for (const item of result.items) {
      const title = stripPublisher(item.title, item.source);
      const parsed = parseRecommendationHeadline(title, { brokerHint: result.broker });
      if (!parsed) continue;
      const equity = findEquityByName(parsed.stockName, index);
      if (!equity) continue;
      const published = item.pubDate ? new Date(item.pubDate) : null;
      const reportDate = published && !Number.isNaN(published.getTime())
        ? published.toISOString().slice(0, 10)
        : null;
      const id = `news:${equity.symbol}:${parsed.broker}:${reportDate || ''}:${parsed.target}`;
      if (seen.has(id)) continue;
      seen.add(id);
      recommendations.push({
        id,
        symbol: equity.symbol,
        name: equity.name,
        broker: parsed.broker,
        rating: parsed.rating,
        ltp: null,
        target: parsed.target,
        upsidePct: parsed.upsidePct,
        reportDate,
        url: item.link,
        source: 'Google News',
        publisher: item.source || 'Google News',
        title,
        newsQuery: result.broker || 'Broker headlines'
      });
    }
  }

  return {
    recommendations,
    totalRequests: NEWS_QUERIES.length,
    okRequests,
    errors,
    source: 'Google News RSS — brokerage headlines',
    sourceUrl: 'https://news.google.com/',
    note: 'Headline-derived broker calls. Targets and ratings are extracted from the headline; open the article to verify the full report.'
  };
}

function decorateRecommendations(list) {
  const seen = new Set();
  const out = [];
  for (const rec of list) {
    if (!rec || !rec.symbol || !(rec.target > 0)) continue;
    const id = rec.id || `${rec.source}:${rec.symbol}:${rec.broker}:${rec.reportDate || ''}:${rec.target}`;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({ ...rec, id, inNifty50: NIFTY_SYMBOLS.has(rec.symbol) });
  }

  // A broker report's published LTP is the best CMP proxy for headline-only
  // calls about the same stock. Live NSE quotes are merged in the browser.
  const ltpBySymbol = new Map();
  for (const rec of out) {
    if (!(rec.ltp > 0)) continue;
    const previous = ltpBySymbol.get(rec.symbol);
    if (!previous || String(rec.reportDate || '') > String(previous.reportDate || '')) {
      ltpBySymbol.set(rec.symbol, rec);
    }
  }
  for (const rec of out) {
    if (!(rec.ltp > 0) && ltpBySymbol.has(rec.symbol)) {
      const source = ltpBySymbol.get(rec.symbol);
      rec.ltp = source.ltp;
      rec.ltpAsOf = source.reportDate;
      rec.ltpSource = 'Trendlyne report LTP';
    }
    if (rec.upsidePct === null || rec.upsidePct === undefined) {
      rec.upsidePct = recommendationUpside(rec.ltp, rec.target);
    }
  }

  out.sort((a, b) => {
    const dateCompare = String(b.reportDate || '').localeCompare(String(a.reportDate || ''));
    if (dateCompare) return dateCompare;
    return (b.target || 0) - (a.target || 0);
  });
  return out.slice(0, 250);
}

const recQuoteCache = new Map();

async function enrichRecommendationQuotes(recommendations) {
  const symbols = [...new Set(
    recommendations
      .map(rec => rec.symbol)
      .filter(symbol => symbol && symbol.length <= 24)
  )].slice(0, 90);
  const quotes = {};
  const errors = [];

  await mapLimit(symbols, 6, async symbol => {
    const cached = recQuoteCache.get(symbol);
    if (cached && Date.now() - cached.at < QUOTE_TTL_MS) {
      quotes[symbol] = cached.quote;
      return;
    }
    try {
      const quote = await fetchNseQuote(symbol);
      recQuoteCache.set(symbol, { at: Date.now(), quote });
      quotes[symbol] = quote;
    } catch (error) {
      errors.push({ symbol, error: String(error.message || error) });
    }
  });

  for (const rec of recommendations) {
    const quote = quotes[rec.symbol];
    if (!quote || !(quote.ltp > 0)) continue;
    if (!rec.reportLtp && rec.ltp > 0) rec.reportLtp = rec.ltp;
    rec.ltp = quote.ltp;
    rec.ltpAsOf = quote.updatedAt || new Date().toISOString();
    rec.ltpSource = 'NSE MCP live quote';
    rec.changePct = quote.changePct;
    rec.upsidePct = recommendationUpside(rec.ltp, rec.target);
  }
  return {
    quotes: quotes,
    errors,
    liveQuotes: Object.keys(quotes).length,
    totalSymbols: symbols.length
  };
}

function getEquityList(force) {
  return cachedPayload('recs:equities', EQUITY_TTL_MS, loadEquityList, { force });
}

function getTrendlyneRecommendations(force) {
  return cachedPayload('recs:trendlyne', TRENDLYNE_TTL_MS, async () => {
    const result = await loadTrendlyneReports();
    return {
      ...result,
      recommendations: decorateRecommendations(result.recommendations),
      fetchedAt: new Date().toISOString()
    };
  }, { force });
}

function getNewsRecommendations(force) {
  return cachedPayload('recs:news', NEWS_RECO_TTL_MS, async () => {
    const equity = await getEquityList(false);
    const result = await loadNewsRecommendations(equity.rows);
    return {
      ...result,
      recommendations: decorateRecommendations(result.recommendations),
      fetchedAt: new Date().toISOString()
    };
  }, { force });
}

function getRecommendations(force) {
  return cachedPayload('recs:all', RECO_COMBINED_TTL_MS, async () => {
    const [trendlyne, news] = await Promise.all([
      getTrendlyneRecommendations(force),
      getNewsRecommendations(force)
    ]);
    const recommendations = decorateRecommendations([
      ...(trendlyne.recommendations || []),
      ...(news.recommendations || [])
    ]);
    const live = await enrichRecommendationQuotes(recommendations);
    return {
      recommendations,
      count: recommendations.length,
      liveQuotes: live.liveQuotes,
      quoteErrors: live.errors.slice(0, 40),
      sources: {
        trendlyne: {
          count: trendlyne.recommendations?.length || 0,
          totalRequests: trendlyne.totalRequests,
          okRequests: trendlyne.okRequests,
          errors: trendlyne.errors || [],
          cached: Boolean(trendlyne.cached),
          stale: Boolean(trendlyne.stale),
          source: trendlyne.source,
          sourceUrl: trendlyne.sourceUrl
        },
        news: {
          count: news.recommendations?.length || 0,
          totalRequests: news.totalRequests,
          okRequests: news.okRequests,
          errors: news.errors || [],
          cached: Boolean(news.cached),
          stale: Boolean(news.stale),
          source: news.source,
          sourceUrl: news.sourceUrl
        }
      },
      fetchedAt: new Date().toISOString(),
      note: 'Broker calls are third-party opinions, not investment advice. CMP uses live NSE quotes when available and otherwise the LTP published with the report. Headline-only calls may be incomplete — open the source link.'
    };
  }, { force });
}

async function handleRecommendationsApi(response, url) {
  const force = flag(url.searchParams.get('refresh'));
  try {
    if (url.pathname === '/api/recommendations/trendlyne') {
      sendJson(response, 200, await getTrendlyneRecommendations(force));
      return;
    }
    if (url.pathname === '/api/recommendations/news') {
      sendJson(response, 200, await getNewsRecommendations(force));
      return;
    }
    if (url.pathname === '/api/recommendations') {
      sendJson(response, 200, await getRecommendations(force));
      return;
    }
    sendJson(response, 404, { error: 'Unknown recommendations API endpoint' });
  } catch (error) {
    sendJson(response, 502, {
      error: 'Recommendations unavailable',
      detail: String(error.message || error)
    });
  }
}

async function serveStatic(request, response) {
  const url = new URL(request.url, `http://${request.headers.host || 'localhost'}`);
  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    response.writeHead(400);
    response.end('Bad request');
    return;
  }
  if (pathname === '/') pathname = '/index.html';

  const relative = normalize(pathname).replace(/^([/\\])+/, '');
  const filePath = resolve(join(ROOT, relative));
  if (filePath !== ROOT && !filePath.startsWith(ROOT + sep)) {
    response.writeHead(403);
    response.end('Forbidden');
    return;
  }

  try {
    const info = await stat(filePath);
    if (!info.isFile()) throw new Error('Not a file');
    const data = await readFile(filePath);
    const type = MIME[extname(filePath).toLowerCase()] || 'application/octet-stream';
    response.writeHead(200, {
      'Content-Type': type,
      'Content-Length': data.length,
      'Cache-Control': extname(filePath) === '.html' ? 'no-cache' : 'public, max-age=0, must-revalidate'
    });
    response.end(request.method === 'HEAD' ? undefined : data);
  } catch {
    // Single-page app fallback for extension-less paths.
    if (!extname(pathname)) {
      try {
        const data = await readFile(join(ROOT, 'index.html'));
        response.writeHead(200, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-cache' });
        response.end(data);
        return;
      } catch {
        // Fall through.
      }
    }
    response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    response.end('Not found');
  }
}

const server = http.createServer(async (request, response) => {
  try {
    if (request.method === 'OPTIONS') {
      response.writeHead(204, corsHeaders());
      response.end();
      return;
    }

    const url = new URL(request.url, `http://${request.headers.host || 'localhost'}`);
    if (request.method === 'POST' && PROXY_TARGETS.has(url.pathname)) {
      await proxy(request, response, PROXY_TARGETS.get(url.pathname));
      return;
    }
    if (request.method === 'GET' && url.pathname.startsWith('/api/nifty')) {
      await handleNiftyApi(response, url);
      return;
    }
    if (request.method === 'GET' && url.pathname.startsWith('/api/recommendations')) {
      await handleRecommendationsApi(response, url);
      return;
    }
    if (url.pathname === '/api/health') {
      sendJson(response, 200, {
        ok: true,
        service: 'nse-stock-tracker',
        targets: [...PROXY_TARGETS.keys()],
        niftyEndpoints: ['/api/nifty', '/api/nifty/constituents', '/api/nifty/quotes', '/api/nifty/analysts'],
        recommendationEndpoints: ['/api/recommendations', '/api/recommendations/trendlyne', '/api/recommendations/news']
      });
      return;
    }
    if (request.method === 'GET' || request.method === 'HEAD') {
      await serveStatic(request, response);
      return;
    }
    response.writeHead(405, { Allow: 'GET, HEAD, POST, OPTIONS' });
    response.end('Method not allowed');
  } catch (error) {
    console.error('Request failed:', error);
    if (!response.headersSent) sendJson(response, 500, { error: 'Internal server error' });
    else response.end();
  }
});

const invokedDirectly = process.argv[1]
  && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  server.listen(PORT, HOST, () => {
    const label = HOST === '0.0.0.0' ? 'localhost' : HOST;
    console.log(`NSE Stock Tracker running at http://${label}:${PORT}`);
    console.log(`Proxy endpoints: /mcp/live and /mcp/bhavcopy`);
    console.log(`Nifty 50 API: /api/nifty (quotes + analyst targets)`);
    console.log(`Recommendations API: /api/recommendations (Trendlyne + broker headlines)`);
    console.log('Press Ctrl+C to stop.');
  });
}
