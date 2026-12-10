#!/usr/bin/env node
// Build static JSON snapshots for GitHub Pages / other static hosts.
//
// GitHub Pages cannot run server.mjs, so the hosted app reads these files
// instead of /api/nifty and /api/recommendations. Run locally with:
//
//   node scripts/build-snapshots.mjs
//
// The GitHub Actions workflow .github/workflows/refresh-data.yml runs it on a
// schedule and commits the refreshed files.

import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseNiftyConstituentsCsv } from '../lib.js';
import {
  getConstituents,
  getQuotes,
  getAnalysts,
  getRecommendations,
  fetchNseQuote,
  mapLimit
} from '../server.mjs';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const DATA_DIR = resolve(ROOT, 'data');
const NIFTY500_CSV_URL = 'https://archives.nseindia.com/content/indices/ind_nifty500list.csv';
const BROWSER_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125 Safari/537.36';
const QUOTE_CONCURRENCY = 6;

async function writeJson(name, payload) {
  const target = resolve(DATA_DIR, name);
  await writeFile(target, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  console.log(`wrote data/${name} (${JSON.stringify(payload).length} bytes)`);
}

async function buildNifty() {
  const [constituents, quotes, analysts] = await Promise.all([
    getConstituents(false),
    getQuotes(false),
    getAnalysts(false)
  ]);
  return {
    generatedAt: new Date().toISOString(),
    constituents,
    quotes,
    analysts
  };
}

async function buildUniverseQuotes(niftyQuotes) {
  const quotes = { ...(niftyQuotes?.quotes || {}) };
  const errors = [];
  let total = Object.keys(quotes).length;

  try {
    const response = await fetch(NIFTY500_CSV_URL, {
      headers: { 'User-Agent': BROWSER_UA, Accept: 'text/csv,text/plain,*/*' },
      signal: AbortSignal.timeout(20_000)
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const list = parseNiftyConstituentsCsv(await response.text());
    if (!list.length) throw new Error('Nifty 500 list was empty');
    total = Math.max(total, list.length);

    const missing = list.filter(item => !quotes[item.symbol]);
    const results = await mapLimit(missing, QUOTE_CONCURRENCY, async item => {
      try {
        return { symbol: item.symbol, quote: await fetchNseQuote(item.symbol) };
      } catch (error) {
        return { symbol: item.symbol, error: String(error.message || error) };
      }
    });

    for (const result of results) {
      if (result?.quote) quotes[result.symbol] = result.quote;
      else if (result?.error) errors.push({ symbol: result.symbol, error: result.error });
    }
  } catch (error) {
    errors.push({ symbol: '*', error: `Nifty 500 list unavailable: ${error.message}` });
  }

  return {
    generatedAt: new Date().toISOString(),
    source: 'NSE India MCP — cm_get_stock_quote (static snapshot)',
    note: 'Snapshot of Nifty 500 symbols plus the Nifty 50 quotes. Prices may be delayed.',
    total,
    ok: Object.keys(quotes).length,
    errors: errors.slice(0, 80),
    quotes
  };
}

async function main() {
  await mkdir(DATA_DIR, { recursive: true });
  let written = 0;

  try {
    const nifty = await buildNifty();
    await writeJson('nifty.json', nifty);
    written++;
    try {
      const universe = await buildUniverseQuotes(nifty.quotes);
      await writeJson('quotes.json', universe);
      written++;
    } catch (error) {
      console.error(`quotes.json skipped: ${error.message}`);
    }
  } catch (error) {
    console.error(`nifty.json skipped: ${error.message}`);
  }

  try {
    const recommendations = await getRecommendations(false);
    await writeJson('recommendations.json', recommendations);
    written++;
  } catch (error) {
    console.error(`recommendations.json skipped: ${error.message}`);
  }

  if (!written) {
    console.error('No snapshot files were written.');
    process.exitCode = 1;
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
