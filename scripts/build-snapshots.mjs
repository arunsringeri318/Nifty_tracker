#!/usr/bin/env node
// Build static JSON snapshots for GitHub Pages / other static hosts.
//
// GitHub Pages cannot run server.mjs, so the hosted app reads these files
// instead of /api/nifty and /api/recommendations. Run locally with:
//
//   node scripts/build-snapshots.mjs
//
// The GitHub Actions workflow .github/workflows/refresh-data.yml runs it on a
// schedule and deploys the refreshed files with the site.

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseNiftyConstituentsCsv } from '../lib.js';
import {
  getConstituents,
  getQuotes,
  getAnalysts,
  getRecommendations,
  getIpoList,
  getIpoDetail,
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

async function readExisting(name) {
  try {
    return JSON.parse(await readFile(resolve(DATA_DIR, name), 'utf8'));
  } catch {
    return null;
  }
}

function recommendationKey(rec) {
  return rec.id || [rec.source, rec.symbol, rec.broker, rec.reportDate || '', rec.target].join('|');
}

function mergeRecommendations(existing, fresh) {
  if (!existing?.recommendations?.length) return fresh;
  const freshCount = Number(fresh.sources?.trendlyne?.count) || 0;
  const existingCount = Number(existing.sources?.trendlyne?.count) || 0;
  // Trendlyne blocks scheduled runners (HTTP 405). Keep the last successful
  // Trendlyne calls rather than silently dropping the whole source.
  if (freshCount >= Math.max(3, existingCount * 0.5) || existingCount === 0) return fresh;

  const byKey = new Map();
  for (const rec of existing.recommendations) {
    if (/trendlyne/i.test(rec.source || '')) byKey.set(recommendationKey(rec), rec);
  }
  for (const rec of fresh.recommendations || []) byKey.set(recommendationKey(rec), rec);

  const recommendations = [...byKey.values()]
    .sort((a, b) => String(b.reportDate || '').localeCompare(String(a.reportDate || '')) || (b.target || 0) - (a.target || 0))
    .slice(0, 250);
  const liveQuotes = recommendations.filter(rec => rec.ltpSource === 'NSE MCP live quote').length;

  return {
    ...fresh,
    recommendations,
    count: recommendations.length,
    liveQuotes,
    sources: {
      ...fresh.sources,
      trendlyne: {
        ...(existing.sources?.trendlyne || {}),
        stale: true,
        note: 'Trendlyne was unreachable from the scheduled runner; keeping the last successful snapshot.'
      }
    },
    note: `${fresh.note || ''} Trendlyne calls are from the last successful snapshot.`.trim()
  };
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

async function buildIpos() {
  const list = await getIpoList(false);
  const targets = (list.ipos || []).filter(item => item.status === 'open' || item.status === 'upcoming');
  const existing = await readExisting('ipos.json');
  const existingDetails = existing?.details || {};
  const details = {};
  const errors = [];

  const results = await mapLimit(targets, 3, async item => {
    try {
      return { id: item.id, detail: await getIpoDetail(item.id, false) };
    } catch (error) {
      return {
        id: item.id,
        error: String(error.message || error),
        stale: existingDetails[item.id] || null
      };
    }
  });

  for (const result of results) {
    if (!result) continue;
    if (result.detail) {
      details[result.id] = result.detail;
      continue;
    }
    // Keep the last successful analysis when a provider blocks the runner or
    // times out, instead of dropping the score from the hosted app.
    if (result.stale) {
      details[result.id] = {
        ...result.stale,
        stale: true,
        detailErrors: [
          ...(Array.isArray(result.stale.detailErrors) ? result.stale.detailErrors : []),
          { source: 'Snapshot refresh', error: result.error }
        ]
      };
    } else {
      errors.push({ id: result.id, error: result.error });
    }
  }

  return {
    ...list,
    generatedAt: new Date().toISOString(),
    details,
    detailErrors: errors,
    note: `${list.note || ''} Scores are precomputed for current and upcoming issues; older analyses are reused when a source is unavailable.`.trim()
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
    const fresh = await getRecommendations(false);
    const merged = mergeRecommendations(await readExisting('recommendations.json'), fresh);
    await writeJson('recommendations.json', merged);
    written++;
  } catch (error) {
    console.error(`recommendations.json skipped: ${error.message}`);
  }

  try {
    const ipos = await buildIpos();
    await writeJson('ipos.json', ipos);
    written++;
  } catch (error) {
    console.error(`ipos.json skipped: ${error.message}`);
  }

  if (!written) {
    console.error('No snapshot files were written.');
    process.exitCode = 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
}

export { mergeRecommendations, recommendationKey, buildUniverseQuotes, buildIpos };
