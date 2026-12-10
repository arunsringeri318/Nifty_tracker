// Cloudflare Worker proxy for the NSE Stock Tracker.
//
// Deploy as a Worker (e.g. https://nse-tracker-proxy.your-name.workers.dev) and
// paste that URL into Settings → Custom Worker / Proxy URL. The app calls
// `<worker>?url=<encoded NSE endpoint>`.
//
// Only the two NSE MCP endpoints below are allowed; this is not an open proxy.

const ALLOWED = new Set([
  'https://mcp.nseindia.in/cmmkt/mcp',
  'https://mcp.nseindia.in/bhavcopy/cm/mcp'
]);

const BY_PATH = {
  '/mcp/live': 'https://mcp.nseindia.in/cmmkt/mcp',
  '/mcp/bhavcopy': 'https://mcp.nseindia.in/bhavcopy/cm/mcp'
};

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Accept, Mcp-Session-Id, Mcp-Protocol-Version',
  'Access-Control-Expose-Headers': 'Mcp-Session-Id'
};

function textResponse(body, status, extraHeaders = {}) {
  return new Response(body, {
    status,
    headers: { ...CORS, 'Content-Type': 'text/plain; charset=utf-8', ...extraHeaders }
  });
}

export default {
  async fetch(request) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    if (request.method !== 'POST') return textResponse('Method not allowed', 405);

    const url = new URL(request.url);
    const fromQuery = url.searchParams.get('url');
    const target = BY_PATH[url.pathname] || fromQuery || '';
    if (!ALLOWED.has(target)) return textResponse('Blocked target', 403);

    const headers = {
      'Content-Type': 'application/json',
      'Accept': 'application/json, text/event-stream'
    };
    for (const name of ['mcp-session-id', 'mcp-protocol-version']) {
      const value = request.headers.get(name);
      if (value) headers[name] = value;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25_000);
    try {
      const upstream = await fetch(target, {
        method: 'POST',
        headers,
        body: await request.text(),
        signal: controller.signal
      });
      const outHeaders = new Headers(CORS);
      outHeaders.set('Content-Type', upstream.headers.get('content-type') || 'application/json');
      outHeaders.set('Cache-Control', 'no-store');
      const session = upstream.headers.get('mcp-session-id');
      if (session) outHeaders.set('Mcp-Session-Id', session);
      return new Response(await upstream.text(), { status: upstream.status, headers: outHeaders });
    } catch (error) {
      return new Response(JSON.stringify({
        error: 'Proxy request failed',
        detail: String(error.message || error)
      }), {
        status: 502,
        headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8' }
      });
    } finally {
      clearTimeout(timer);
    }
  }
};
