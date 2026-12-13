import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseIpoInr,
  parseIpoCr,
  parseIpoLongDate,
  parseGmpCell,
  parseNseIpoIssues,
  parseNseIpoSubscription,
  parseGmpHistory,
  parseChittorgarhIpoDetail,
  estimateIpoListing,
  classifyIpoStatus,
  mergeIpoSources,
  scoreIpo,
  IPO_SCORE_THRESHOLDS
} from '../lib.js';

test('parses IPO money, crore and date formats', () => {
  assert.equal(parseIpoInr('₹ 1,234.50'), 1234.5);
  assert.equal(parseIpoInr('—'), null);
  assert.equal(parseIpoCr('₹56.75 Cr'), 56.75);
  assert.equal(parseIpoCr('₹2 lakh'), 0.02);
  assert.equal(parseIpoLongDate('Dec 10, 2026'), '2026-12-10');
  assert.equal(parseIpoLongDate('10 Dec 2026'), '2026-12-10');
  assert.equal(parseIpoLongDate('not a date'), '');
});

test('parses InvestorGain GMP cells and direction markers', () => {
  assert.deepEqual(parseGmpCell('₹60 (47.24%) 29↓ 83↑'), {
    gmp: 60,
    gmpPct: 47.24,
    down: 29,
    up: 83
  });
  assert.deepEqual(parseGmpCell('<span>₹4.50 (-2.51%)</span>'), {
    gmp: 4.5,
    gmpPct: -2.51,
    down: null,
    up: null
  });
  assert.deepEqual(parseGmpCell('—'), { gmp: null, gmpPct: null, down: null, up: null });
});

test('parses NSE current issue JSON without inventing missing fields', () => {
  const rows = parseNseIpoIssues([
    {
      companyName: 'Atomberg Technologies Limited',
      symbol: 'ATOMBERG',
      series: 'EQ',
      issuePrice: 'Rs. 120 to Rs. 127',
      issueStartDate: '11-Dec-2026',
      issueEndDate: '15-Dec-2026',
      issueSize: '1,23,45,678',
      issueType: 'Bookbuilding',
      status: 'Active'
    }
  ]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].name, 'Atomberg Technologies Limited');
  assert.equal(rows[0].symbol, 'ATOMBERG');
  assert.equal(rows[0].priceLow, 120);
  assert.equal(rows[0].priceHigh, 127);
  assert.equal(rows[0].openDate, '2026-12-11');
  assert.equal(rows[0].closeDate, '2026-12-15');
  assert.equal(rows[0].issueSizeShares, 12345678);
});

test('parses NSE category subscription rows', () => {
  const detail = parseNseIpoSubscription({
    bidDetails: [
      { category: 'Qualified Institutional Buyers(QIBs)', noOfTime: '0.357' },
      { category: 'Non Institutional Investors', noOfTime: '0.042' },
      { category: 'Retail Individual Investors(RIIs)', noOfTime: '0.037' },
      { category: 'Employees', noOfTime: '0.619' },
      { category: 'Shareholders', noOfTime: '1.25' },
      { category: 'Total', noOfTime: '0.13' }
    ]
  });
  assert.equal(detail.qib, 0.357);
  assert.equal(detail.nii, 0.042);
  assert.equal(detail.retail, 0.037);
  assert.equal(detail.employee, 0.619);
  assert.equal(detail.shareholder, 1.25);
  assert.equal(detail.total, 0.13);
});

test('parses GMP history rows, de-duplicates and keeps the latest 40', () => {
  const html = `<table>
    <tr><td>12-Dec 22:37</td><td>₹4.50</td><td>Stable</td></tr>
    <tr><td>12-Dec 22:37</td><td>₹4.50</td><td>Stable</td></tr>
    <tr><td>11-Dec 23:37</td><td>₹4.00</td><td>Down</td></tr>
    <tr><td>10-Dec 23:37</td><td>₹7.00</td><td>Up</td></tr>
  </table>`;
  const rows = parseGmpHistory(html);
  assert.equal(rows.length, 3);
  assert.deepEqual(rows[0], { gmp: 4.5, time: '12-Dec 22:37', trend: 'Stable' });
  assert.deepEqual(rows[1], { gmp: 4, time: '11-Dec 23:37', trend: 'Down' });
  assert.deepEqual(rows[2], { gmp: 7, time: '10-Dec 23:37', trend: 'Up' });
});

test('parses Chittorgarh detail sections without scraping navigation text', () => {
  const html = `<html><head><title>Acme Ltd IPO Details</title></head><body>
    <p>IPO Open Dec 10, 2026 IPO Close Dec 14, 2026</p>
    <p>Listing Date Tue, Dec 16, 2026</p>
    <p>Market Cap ₹ 500 Cr</p>
    <p>Company Promoters: Acme Family.</p>
    <table>
      <tr><td>Price Band</td><td>₹90 to ₹100</td></tr>
      <tr><td>Lot Size</td><td>150</td></tr>
      <tr><td>Total Issue Size</td><td>₹45 Cr</td></tr>
    </table>
    <div id="about-company-section">
      <h2 class="section-title">About Acme Ltd.</h2>
      <div id="ipoSummary">
        <p>Incorporated in 2019, Acme makes widgets.</p>
        <p>It sells in India&mdash;and abroad.</p>
      </div>
    </div>
    <h2>Company Financials</h2>
    <div id="ipo-objectives-section">
      <p>The Company proposes to use the proceeds as follows:</p>
      <table id="ObjectiveIssue">
        <thead><tr><th>#</th><th>Issue Objects</th><th>Est Amt</th></tr></thead>
        <tbody>
          <tr><td>1</td><td>Expansion</td><td>₹12.5 Cr</td></tr>
          <tr><td>2</td><td>Working capital</td><td>20</td></tr>
          <tr><td></td><td>Total</td><td>32.5</td></tr>
        </tbody>
      </table>
    </div>
    <table>
      <tr><td>Period Ended</td><td>31 Mar 2025</td><td>31 Mar 2026</td></tr>
      <tr><td>Total Income</td><td>₹100 Cr</td><td>₹150 Cr</td></tr>
      <tr><td>Profit After Tax</td><td>10</td><td>20</td></tr>
      <tr><td>EBITDA</td><td>15</td><td>30</td></tr>
      <tr><td>Assets</td><td>80</td><td>110</td></tr>
      <tr><td>NET Worth</td><td>50</td><td>70</td></tr>
      <tr><td>Total Borrowing</td><td>10</td><td>5</td></tr>
    </table>
    <table>
      <tr><td>Company</td><td>Issue Type</td><td>Issue Size</td><td>Issue Price</td><td>PE Ratio</td><td>Extra</td><td>Listing Gain</td></tr>
      <tr><td>Peer One</td><td>Mainboard</td><td>₹100 Cr</td><td>200</td><td>25</td><td></td><td>12%</td></tr>
      <tr><td></td></tr>
    </table>
    <p>Objects of the Issue Key Performance Indicator</p>
  </body></html>`;

  const detail = parseChittorgarhIpoDetail(html);
  assert.equal(detail.companyName, 'Acme Ltd');
  assert.equal(detail.priceLow, 90);
  assert.equal(detail.priceHigh, 100);
  assert.equal(detail.lotSize, 150);
  assert.equal(detail.openDate, '2026-12-10');
  assert.equal(detail.closeDate, '2026-12-14');
  assert.equal(detail.listingDate, '2026-12-16');
  assert.equal(detail.marketCapCr, 500);
  assert.equal(detail.promoters, 'Acme Family');
  assert.match(detail.businessOverview, /Acme makes widgets/);
  assert.match(detail.businessOverview, /sells in India—and abroad/);
  assert.doesNotMatch(detail.businessOverview, /Company Financials/);
  assert.match(detail.objectives, /use the proceeds as follows/);
  assert.match(detail.objectives, /Expansion — ₹12.5 Cr/);
  assert.match(detail.objectives, /Working capital — ₹20 Cr/);
  assert.doesNotMatch(detail.objectives, /Total/);
  assert.equal(detail.financials.length, 2);
  assert.equal(detail.financials[0].period, '31 Mar 2025');
  assert.equal(detail.financials[0].revenue, 100);
  assert.equal(detail.financials[1].pat, 20);
  assert.equal(detail.peers.length, 1);
  assert.equal(detail.peers[0].name, 'Peer One');
  assert.equal(detail.peers[0].pe, 25);
  assert.equal(detail.peers[0].listingGainPct, 12);
});

test('estimates listing price only when both price and GMP exist', () => {
  assert.deepEqual(estimateIpoListing(120, 60), { price: 180, gainPct: 50 });
  assert.deepEqual(estimateIpoListing(120, null), { price: null, gainPct: null });
  assert.deepEqual(estimateIpoListing(null, 60), { price: null, gainPct: null });
});

test('classifies IPO status from the issue window and listing date', () => {
  const today = '2026-12-13';
  assert.equal(classifyIpoStatus({ openDate: '2026-12-10', closeDate: '2026-12-14' }, today), 'open');
  assert.equal(classifyIpoStatus({ openDate: '2026-12-20', closeDate: '2026-12-24' }, today), 'upcoming');
  assert.equal(classifyIpoStatus({ openDate: '2026-11-20', closeDate: '2026-12-01' }, today), 'closed');
  assert.equal(classifyIpoStatus({ openDate: '2026-11-20', closeDate: '2026-12-01', listingDate: '2026-12-05' }, today), 'listed');
  assert.equal(classifyIpoStatus({ statusCode: 'U' }, today), 'upcoming');
  assert.equal(classifyIpoStatus({ statusCode: 'O' }, today), 'open');
});

test('merges provider records without overwriting primary values', () => {
  const merged = mergeIpoSources(
    { name: 'Atomberg Technologies', priceHigh: 127, gmp: null },
    { name: 'Atomberg', priceHigh: 120, gmp: 60, lotSize: 100, chittorgarhUrl: 'https://example.com' }
  );
  assert.equal(merged.name, 'Atomberg Technologies');
  assert.equal(merged.priceHigh, 127);
  assert.equal(merged.gmp, 60);
  assert.equal(merged.lotSize, 100);
  assert.equal(merged.chittorgarhUrl, 'https://example.com');
});

test('scores a strong IPO as APPLY using financials, valuation and demand', () => {
  const result = scoreIpo({
    financials: [
      { period: '31 Mar 2025', revenue: 100, pat: 20 },
      { period: '31 Mar 2026', revenue: 150, pat: 40 }
    ],
    netWorth: 200,
    borrowings: 10,
    peers: [
      { name: 'Peer A', pe: 30, listingGainPct: 20 },
      { name: 'Peer B', pe: 40, listingGainPct: 30 }
    ],
    peRatio: 10,
    peerMedianPe: 30,
    subscription: { total: 30, qib: 5 },
    gmpPct: 30,
    gmpTrend: 'Increasing',
    promoters: 'Promoter group',
    leadManagers: 'Lead manager'
  });
  assert.equal(result.verdict, 'APPLY');
  assert.ok(result.score >= 75, `expected >= 75, got ${result.score}`);
  assert.equal(result.lowConfidence, false);
  assert.ok(result.positives.some(text => /Revenue grew/.test(text)));
  assert.ok(result.positives.some(text => /P\/E/.test(text)));
  assert.ok(result.categories.find(category => category.key === 'gmp').max === 10);
});

test('scores a weak IPO as AVOID and explains the negatives', () => {
  const result = scoreIpo({
    financials: [
      { period: '31 Mar 2025', revenue: 100, pat: -10 },
      { period: '31 Mar 2026', revenue: 80, pat: -20 }
    ],
    netWorth: 50,
    borrowings: 150,
    peers: [{ name: 'Peer A', pe: 20, listingGainPct: -10 }],
    peRatio: 50,
    peerMedianPe: 20,
    subscription: { total: 0.1, qib: 0.05 },
    gmpPct: -10,
    gmpTrend: 'Decreasing'
  });
  assert.equal(result.verdict, 'AVOID');
  assert.ok(result.score < 50, `expected < 50, got ${result.score}`);
  assert.ok(result.negatives.some(text => /Revenue fell/.test(text)));
  assert.ok(result.negatives.some(text => /Company reported a loss/.test(text)));
});

test('a high GMP alone cannot produce an APPLY verdict', () => {
  const result = scoreIpo({
    gmpPct: 80,
    gmpTrend: 'Increasing',
    subscription: { total: 50, qib: 20 }
  });
  assert.equal(result.verdict, 'NEUTRAL');
  assert.equal(result.lowConfidence, true);
  assert.ok(result.risks.some(text => /no financial/i.test(text)) || result.risks.some(text => /No financial/i.test(text)));
});

test('valuation data alone cannot produce an APPLY verdict', () => {
  const result = scoreIpo({
    peers: [{ name: 'Peer A', pe: 40, listingGainPct: 20 }],
    peRatio: 10,
    peerMedianPe: 40
  });
  assert.equal(result.verdict, 'NEUTRAL');
  assert.equal(result.lowConfidence, true);
  assert.ok(result.risks.some(text => /Financial statements are missing/i.test(text)));
});

test('a strong score is capped at NEUTRAL when most categories are missing', () => {
  const result = scoreIpo({
    financials: [
      { period: '31 Mar 2025', revenue: 100, pat: 20 },
      { period: '31 Mar 2026', revenue: 200, pat: 60 }
    ],
    netWorth: 80
  });
  assert.ok(result.score >= 75);
  assert.equal(result.verdict, 'NEUTRAL');
  assert.equal(result.lowConfidence, true);
});

test('missing critical data lowers confidence instead of guessing', () => {
  const result = scoreIpo({
    financials: [{ period: '31 Mar 2026', revenue: 100, pat: 10 }],
    netWorth: 50,
    borrowings: 10
  });
  assert.equal(result.lowConfidence, true);
  assert.ok(result.confidence < 0.6);
  assert.ok(result.risks.length > 0);
});

test('uses the exported defaults and supports custom thresholds', () => {
  assert.equal(IPO_SCORE_THRESHOLDS.apply, 75);
  assert.equal(IPO_SCORE_THRESHOLDS.neutral, 50);
  const input = {
    financials: [
      { period: '31 Mar 2025', revenue: 100, pat: 20 },
      { period: '31 Mar 2026', revenue: 150, pat: 40 }
    ],
    netWorth: 200,
    peers: [{ name: 'Peer A', pe: 30, listingGainPct: 20 }],
    peRatio: 10,
    peerMedianPe: 30,
    subscription: { total: 30, qib: 5 },
    gmpPct: 30,
    gmpTrend: 'Increasing',
    promoters: 'Promoter group',
    leadManagers: 'Lead manager'
  };
  assert.equal(scoreIpo(input).verdict, 'APPLY');
  assert.equal(scoreIpo({ ...input, thresholds: { apply: 101 } }).verdict, 'NEUTRAL');
  assert.equal(scoreIpo({ ...input, thresholds: { apply: 101, neutral: 101 } }).verdict, 'AVOID');
});
