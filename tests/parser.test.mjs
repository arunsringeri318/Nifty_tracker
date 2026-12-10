import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseRpcText,
  readToolResult,
  extractQuoteFromText,
  extractQuoteFromResult,
  sanitizeStock,
  validateBackup,
  parseCsv,
  csvRowsToStocks,
  stocksToCsv,
  calculateMetrics,
  escapeHtml,
  searchStocks,
  normalizeSymbol,
  getMarketStatus,
  parseNiftyConstituentsCsv,
  parseStockAnalysisDataJson,
  parseStockAnalysisForecast,
  stockAnalysisForecastUrl,
  computeNiftyMetrics,
  formatAnalystUpdated,
  masterFor,
  parseTrendlyneResearchReports,
  parseGoogleNewsRss,
  parseRecommendationHeadline,
  parseNseEquityListCsv,
  buildEquityIndex,
  findEquityByName,
  normalizeBrokerName,
  recommendationUpside
} from '../lib.js';

const relianceMaster = {
  symbol: 'RELIANCE',
  name: 'Reliance Industries Limited',
  isin: 'INE002A01018',
  series: 'EQ',
  sector: 'Energy',
  industry: 'Refineries & Marketing',
  marketCap: '₹19.8L Cr'
};

test('parses the live cm_get_stock_quote response (nested stock object)', () => {
  const payload = {
    jsonrpc: '2.0',
    id: 3,
    result: {
      content: [{
        type: 'text',
        text: JSON.stringify({
          updatedAt: '2026-12-09T20:03:26.830201872Z',
          stock: {
            type: 'CM', symbol: 'RELIANCE', series: 'EQ',
            openPrice: 1322.1, highPrice: 1326.4, lowPrice: 1298.1,
            preClosePrice: 1327.1, lastTradedPrice: 1324.9,
            indicativeClosePrice: 0, change: -2.2, perChange: -0.17,
            volume: 22520783, fiftyTwoWeekHigh: 1611.8,
            fiftyTwoWeekLow: 1152.2, latestTimestamp: '2026-12-09 16:00:28'
          }
        })
      }]
    }
  };

  const { quote, error } = extractQuoteFromResult(payload, 'RELIANCE', relianceMaster, 'NSE Live MCP');
  assert.equal(error, null);
  assert.ok(quote);
  assert.equal(quote.symbol, 'RELIANCE');
  assert.equal(quote.ltp, 1324.9);
  assert.equal(quote.open, 1322.1);
  assert.equal(quote.high, 1326.4);
  assert.equal(quote.low, 1298.1);
  assert.equal(quote.prevClose, 1327.1);
  assert.equal(quote.volume, 22520783);
  assert.equal(quote.high52, 1611.8);
  assert.equal(quote.low52, 1152.2);
  assert.equal(quote.change, -2.2);
  assert.equal(quote.changePct, -0.17);
  assert.equal(quote.source, 'NSE Live MCP');
});

test('parses a single-quote response without a symbol field', () => {
  const text = JSON.stringify({ lastPrice: 4100.5, open: 4050, high: 4120, low: 4010, prevClose: 4040 });
  const quote = extractQuoteFromText(text, 'TCS', null, 'test');
  assert.ok(quote);
  assert.equal(quote.symbol, 'TCS');
  assert.equal(quote.ltp, 4100.5);
});

test('finds the exact symbol in a list and never returns the first wrong row', () => {
  const rows = { data: [{ symbol: 'TCS', lastPrice: 4100 }, { symbol: 'RELIANCE', lastPrice: 1324.9 }] };
  const quote = extractQuoteFromText(JSON.stringify(rows), 'RELIANCE', relianceMaster, 'test');
  assert.ok(quote);
  assert.equal(quote.ltp, 1324.9);

  const wrong = extractQuoteFromText(JSON.stringify({ data: [{ symbol: 'TCS', lastPrice: 4100 }] }), 'RELIANCE', relianceMaster, 'test');
  assert.equal(wrong, null);
});

test('parses Bhavcopy get_ltp_by_date scalar and get_price_performance', () => {
  const scalar = extractQuoteFromText('1324.9', 'RELIANCE', relianceMaster, 'NSE Bhavcopy (EOD)');
  assert.ok(scalar);
  assert.equal(scalar.ltp, 1324.9);
  assert.equal(scalar.source, 'NSE Bhavcopy (EOD)');

  const performance = extractQuoteFromText(JSON.stringify({
    symbol: 'RELIANCE',
    last_close: 1324.9,
    last_date: '2026-12-09',
    performance: { '1W': { return_pct: -0.81 } }
  }), 'RELIANCE', relianceMaster, 'NSE Bhavcopy (EOD)');
  assert.ok(performance);
  assert.equal(performance.ltp, 1324.9);
});

test('does not invent a price from a status-only response', () => {
  const quote = extractQuoteFromText(JSON.stringify({ status: 'ok', message: 'market closed' }), 'RELIANCE', relianceMaster, 'test');
  assert.equal(quote, null);
});

test('reads SSE responses and JSON-RPC errors', () => {
  const rpc = parseRpcText('event: message\ndata: {"jsonrpc":"2.0","id":1,"result":{"content":[{"type":"text","text":"1324.9"}]}}\n\n');
  assert.equal(rpc.result.content[0].text, '1324.9');

  const error = readToolResult({ jsonrpc: '2.0', error: { code: -32602, message: 'Unknown tool' } });
  assert.match(error.error, /Unknown tool/);

  const toolError = readToolResult({ jsonrpc: '2.0', result: { isError: true, content: [{ type: 'text', text: 'Symbol not found' }] } });
  assert.match(toolError.error, /Symbol not found/);
});

test('sanitizes imported stocks and rejects unsafe symbols', () => {
  assert.equal(sanitizeStock({ symbol: '<script>', name: 'Bad' }), null);
  assert.equal(sanitizeStock({ symbol: 'BAD SYMBOL', name: 'Bad' }), null);

  const good = sanitizeStock({
    symbol: 'm&m',
    name: 'Mahindra & Mahindra Limited',
    isin: 'ine101a01026',
    dateAdded: 'not-a-date',
    addedPrice: '1,250.50',
    cmp: 1300,
    quantity: 2,
    purchasePrice: 1200,
    ratingST: 'X',
    ratingLT: 'B',
    notes: 'Long term <b>core</b>'
  }, 0);
  assert.equal(good.symbol, 'M&M');
  assert.equal(good.isin, 'INE101A01026');
  assert.equal(good.addedPrice, 1250.5);
  assert.equal(good.ratingST, 'H');
  assert.equal(good.ratingLT, 'B');
  assert.match(good.dateAdded, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(escapeHtml(good.notes), 'Long term &lt;b&gt;core&lt;/b&gt;');
});

test('validates backups, removes duplicates and accepts a bare array', () => {
  const result = validateBackup([
    { symbol: 'TCS', name: 'TCS', addedPrice: 4000 },
    { symbol: 'TCS', name: 'TCS duplicate', addedPrice: 4100 },
    { symbol: 'BAD SYMBOL', name: 'nope' }
  ]);
  assert.equal(result.stocks.length, 1);
  assert.equal(result.stocks[0].name, 'TCS');
  assert.equal(result.invalid, 2);
  assert.equal(validateBackup({ nope: true }).error !== null, true);
});

test('CSV export/import round-trips commas, quotes and newlines', () => {
  const stock = sanitizeStock({
    symbol: 'ABC',
    name: 'Alpha, "Beta" Ltd',
    dateAdded: '2026-01-02',
    addedPrice: 100,
    cmp: 110,
    quantity: 2,
    purchasePrice: 90,
    notes: 'line one, with comma\nline two'
  }, 0);
  const csv = stocksToCsv([stock]);
  const rows = parseCsv(csv);
  assert.equal(rows[0][0], 'stockName');
  const imported = csvRowsToStocks(rows);
  assert.equal(imported.stocks.length, 1);
  assert.equal(imported.stocks[0].name, 'Alpha, "Beta" Ltd');
  assert.equal(imported.stocks[0].notes, 'line one, with comma line two');
  assert.equal(imported.stocks[0].addedPrice, 100);
});

test('calculates portfolio metrics', () => {
  const metrics = calculateMetrics({ addedPrice: 100, cmp: 120, quantity: 10, purchasePrice: 90 });
  assert.equal(metrics.absChange, 20);
  assert.equal(metrics.pctChange, 20);
  assert.equal(metrics.invested, 900);
  assert.equal(metrics.currentValue, 1200);
  assert.equal(metrics.pl, 300);
});

test('searches the master database and normalizes symbols', () => {
  assert.equal(normalizeSymbol(' m%26m '), 'M&M');
  const results = searchStocks('mahindra');
  assert.ok(results.some(item => item.symbol === 'M&M'));
  assert.ok(results.some(item => item.symbol === 'M&M' && item.name.includes('Mahindra')));
});

test('reports IST market hours without treating the whole night as pre-open', () => {
  // 2026-12-10 is a Thursday.
  assert.equal(getMarketStatus(new Date('2026-12-10T03:30:00Z')).label, 'Market Pre-Open'); // 09:00 IST
  assert.equal(getMarketStatus(new Date('2026-12-10T04:00:00Z')).label, 'Market Open');      // 09:30 IST
  assert.equal(getMarketStatus(new Date('2026-12-10T09:29:00Z')).label, 'Market Open');      // 14:59 IST
  assert.equal(getMarketStatus(new Date('2026-12-10T10:00:00Z')).label, 'Market Closed');    // 15:30 IST
  assert.equal(getMarketStatus(new Date('2026-12-10T20:30:00Z')).label, 'Market Closed');    // 02:00 IST next day
  assert.equal(getMarketStatus(new Date('2026-12-12T05:00:00Z')).label, 'Weekend');          // Saturday
});

test('parses the NSE Nifty 50 constituent CSV with quoted company names', () => {
  const csv = [
    'Company Name,Industry,Symbol,Series,ISIN Code',
    '"Adani Enterprises Ltd.","Metals & Mining",ADANIENT,EQ,INE423A01024',
    '"Mahindra & Mahindra Ltd.","Automobile and Auto Components",M&M,EQ,INE101A01026',
    '"Bajaj Auto Ltd.","Automobile and Auto Components",BAJAJ-AUTO,EQ,INE917I01010'
  ].join('\n');
  const rows = parseNiftyConstituentsCsv(csv);
  assert.equal(rows.length, 3);
  assert.deepEqual(rows[1], {
    symbol: 'M&M',
    name: 'Mahindra & Mahindra Ltd.',
    industry: 'Automobile and Auto Components',
    series: 'EQ',
    isin: 'INE101A01026'
  });
});

test('decodes StockAnalysis __data.json references without treating counts as pointers', () => {
  const data = [
    { priceTargets: 1, currentRatings: 2, trust: 3 },
    { avg: 4, low: 5, high: 6, median: 7, numPriceTargets: 8, updated: 9, currency: 10 },
    { consensus: 11, count: 12, strongBuy: 13, buy: 14, hold: 15, sell: 16, strongSell: 17 },
    { lastUpdated: 18 },
    1606.4, 1280, 1890, 1600, 25, '2026-11-02', 'INR', 'Strong Buy',
    27, 17, 7, 3, 0, 0, 1793601359007
  ];
  const parsed = parseStockAnalysisDataJson({ nodes: [{ type: 'data', data }, { type: 'data', data: [] }] });
  assert.equal(parsed.target, 1606.4);
  assert.equal(parsed.low, 1280);
  assert.equal(parsed.high, 1890);
  assert.equal(parsed.median, 1600);
  assert.equal(parsed.count, 27);
  assert.equal(parsed.targetCount, 25);
  assert.equal(parsed.consensus, 'Strong Buy');
  assert.equal(parsed.updated, '2026-11-02');
  assert.equal(parsed.currency, 'INR');
});

test('parses the StockAnalysis forecast summary text', () => {
  const html = `<p>According to 32 analysts polled by S&amp;P Global, Bharat Electronics stock has
    a consensus rating of "Strong Buy" and an average price target of ₹496.78. The average 1-year
    stock price forecast is 20.67% higher than the current stock price, while the lowest is
    ₹347.00 (-15.72%) and the highest is ₹550.00 (+33.59%).</p>
    <p>Last updated: Nov 4, 2026. Price targets, consensus ratings and financial forecasts are
    provided by S&amp;P Global Market Intelligence.</p>`;
  const parsed = parseStockAnalysisForecast(html);
  assert.equal(parsed.target, 496.78);
  assert.equal(parsed.low, 347);
  assert.equal(parsed.high, 550);
  assert.equal(parsed.consensus, 'Strong Buy');
  assert.equal(parsed.count, 32);
  assert.equal(parsed.updated, 'Nov 4, 2026');
});

test('computes distance from 52-week high and analyst upside', () => {
  const metrics = computeNiftyMetrics(
    { ltp: 900, high52: 1000, low52: 500 },
    { target: 990 }
  );
  assert.equal(metrics.belowHighPct, 10);
  assert.equal(metrics.upsidePct, 10);
  assert.equal(metrics.rangePositionPct, 80);
  assert.equal(computeNiftyMetrics({ ltp: 1200, high52: 1000, low52: 500 }, null).belowHighPct, 0);
  assert.equal(computeNiftyMetrics({ ltp: 0, high52: 1000, low52: 500 }, { target: 990 }).upsidePct, null);
});

test('builds safe StockAnalysis URLs and formats target dates', () => {
  assert.equal(stockAnalysisForecastUrl('BAJAJ-AUTO'), 'https://stockanalysis.com/quote/nse/BAJAJ_AUTO/forecast/');
  assert.equal(stockAnalysisForecastUrl('M&M'), 'https://stockanalysis.com/quote/nse/M%26M/forecast/');
  assert.equal(formatAnalystUpdated('2026-11-02'), '02-11-2026');
  assert.equal(formatAnalystUpdated(''), '—');
});

test('exposes Nifty 50 fallback names through masterFor and search', () => {
  const tmpv = masterFor('TMPV');
  assert.equal(tmpv.symbol, 'TMPV');
  assert.ok(tmpv.name.includes('Tata Motors'));
  assert.ok(searchStocks('tata motors passenger').some(item => item.symbol === 'TMPV'));
  assert.equal(masterFor('M&M').name.includes('Mahindra'), true);
});

test('parses Trendlyne research report rows with broker, target and report link', () => {
  const html = `
    <table>
      <tbody id='allreportsbody'>
        <tr class='Ltop'>
          <td>summary</td>
          <td>09 Dec 2026</td>
          <td><a href="/research-reports/stock/1234/HINDCOPPER/">Hindustan Copper</a></td>
          <td>Anand Rathi Reco</td>
          <td>612.40</td>
          <td>625</td>
          <td>590.00</td>
          <td>2.06%</td>
          <td>Buy</td>
          <td><a href="/posts/5978061/copper-update">Report</a></td>
        </tr>
        <tr class='Ltop'>
          <td>summary</td>
          <td>08 Dec 2026</td>
          <td>Arvind SmartSpaces</td>
          <td>ICICI Securities Limited</td>
          <td>668.45</td>
          <td>820</td>
          <td>660</td>
          <td>22.67%</td>
          <td>Buy</td>
          <td><a href="/posts/5978060/arvind">Report</a></td>
        </tr>
        <tr class='Ltop'>
          <td>summary</td>
          <td>08 Dec 2026</td>
          <td>Daily Note</td>
          <td>Axis Direct</td>
          <td>100</td>
          <td>110</td>
          <td>100</td>
          <td>10%</td>
          <td>Daily Note</td>
          <td></td>
        </tr>
      </tbody>
    </table>`;
  const rows = parseTrendlyneResearchReports(html);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].symbol, 'HINDCOPPER');
  assert.equal(rows[0].broker, 'Anand Rathi');
  assert.equal(rows[0].target, 625);
  assert.equal(rows[0].ltp, 612.4);
  assert.equal(rows[0].upsidePct, 2.06);
  assert.equal(rows[0].reportDate, '2026-12-09');
  assert.equal(rows[0].rating, 'Buy');
  assert.match(rows[0].url, /^https:\/\/trendlyne\.com\/posts\/5978061\//);
  assert.equal(rows[0].source, 'Trendlyne');
  assert.equal(parseTrendlyneResearchReports('<html>no table</html>').length, 0);
});

test('normalizes broker suffixes and canonical names', () => {
  assert.equal(normalizeBrokerName('Anand Rathi Target'), 'Anand Rathi');
  assert.equal(normalizeBrokerName('Prabhudas Lilladher Reco'), 'Prabhudas Lilladher');
  assert.equal(normalizeBrokerName('ICICI Securities Limited'), 'ICICI Securities');
  assert.equal(normalizeBrokerName('Angel Broking'), 'Angel One');
  assert.equal(normalizeBrokerName('BOB Capital Markets Ltd.'), 'BOB Capital Markets');
});

test('parses Google News RSS items and headline broker calls', () => {
  const xml = `<?xml version="1.0"?><rss><channel>
    <item>
      <title><![CDATA[Buy Hindustan Copper; target of Rs 625: Anand Rathi - Moneycontrol.com]]></title>
      <link>https://news.google.com/rss/articles/abc</link>
      <pubDate>Wed, 09 Dec 2026 06:30:00 GMT</pubDate>
      <source url="https://www.moneycontrol.com">Moneycontrol.com</source>
    </item>
    <item>
      <title><![CDATA[Jefferies initiates coverage on Anthem Biosciences with a Rs 1,050 target - The Economic Times]]></title>
      <link>https://news.google.com/rss/articles/def</link>
      <pubDate>Tue, 08 Dec 2026 06:30:00 GMT</pubDate>
      <source url="https://economictimes.indiatimes.com">The Economic Times</source>
    </item>
  </channel></rss>`;
  const items = parseGoogleNewsRss(xml);
  assert.equal(items.length, 2);
  assert.equal(items[0].source, 'Moneycontrol.com');
  assert.match(items[0].title, /Hindustan Copper/);

  const strip = (title, source) => title.replace(` - ${source}`, '');
  const copper = parseRecommendationHeadline(strip(items[0].title, items[0].source));
  assert.equal(copper.stockName, 'Hindustan Copper');
  assert.equal(copper.broker, 'Anand Rathi');
  assert.equal(copper.rating, 'Buy');
  assert.equal(copper.target, 625);

  const anthem = parseRecommendationHeadline(strip(items[1].title, items[1].source));
  assert.equal(anthem.stockName, 'Anthem Biosciences');
  assert.equal(anthem.broker, 'Jefferies');
  assert.equal(anthem.target, 1050);

  const lincoln = parseRecommendationHeadline(
    'Angel One recommends Buy on Lincoln Pharmaceuticals Ltd with a Target Price of Rs. 845 per share, potential upside 39%'
  );
  assert.equal(lincoln.stockName, 'Lincoln Pharmaceuticals Ltd');
  assert.equal(lincoln.broker, 'Angel One');
  assert.equal(lincoln.target, 845);
  assert.equal(lincoln.upsidePct, 39);

  assert.equal(parseRecommendationHeadline('Morgan Stanley sees Sensex at 95,000 by Dec 2027'), null);
  assert.equal(parseRecommendationHeadline('Hindustan Copper rises 3% on volume spike'), null);
  assert.equal(parseRecommendationHeadline('Brokerage target of Rs 500 for a mystery stock'), null);
});

test('maps NSE company names to symbols, including aliases', () => {
  const csv = `\uFEFFSYMBOL,NAME OF COMPANY,SERIES,DATE OF LISTING
M&M,Mahindra & Mahindra Limited,EQ,01-JAN-2000
LT,Larsen & Toubro Limited,EQ,01-JAN-2000
HINDCOPPER,Hindustan Copper Limited,EQ,01-JAN-2000
INDIGO,InterGlobe Aviation Limited,EQ,01-JAN-2000
SBIN,State Bank of India,EQ,01-JAN-2000`;
  const rows = parseNseEquityListCsv(csv);
  assert.equal(rows.length, 5);
  assert.deepEqual(rows[0], { symbol: 'M&M', name: 'Mahindra & Mahindra Limited', series: 'EQ' });

  const index = buildEquityIndex(rows);
  assert.equal(findEquityByName('Hindustan Copper', index).symbol, 'HINDCOPPER');
  assert.equal(findEquityByName('Hindustan Copper Ltd', index).symbol, 'HINDCOPPER');
  assert.equal(findEquityByName('InterGlobe Aviation', index).symbol, 'INDIGO');
  assert.equal(findEquityByName('Mahindra and Mahindra', index).symbol, 'M&M');
  assert.equal(findEquityByName('Larsen and Toubro', index).symbol, 'LT');
  assert.equal(findEquityByName('State Bank of India', index).symbol, 'SBIN');
  assert.equal(findEquityByName('Not A Real Company', index), null);
  assert.equal(parseNseEquityListCsv('nonsense').length, 0);
});

test('computes recommendation upside safely', () => {
  assert.equal(recommendationUpside(100, 125), 25);
  assert.equal(recommendationUpside(200, 150), -25);
  assert.equal(recommendationUpside(null, 100), null);
  assert.equal(recommendationUpside(100, 0), null);
  assert.equal(recommendationUpside(100, '125'), 25);
});
