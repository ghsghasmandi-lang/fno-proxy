/**
 * Generic CORS proxy + OAuth callback catcher for Calendar Spread Scanner.
 * Deploy this as a Cloudflare Worker (free tier is plenty).
 *
 * HOW TO DEPLOY (no coding needed):
 *  1. Go to https://dash.cloudflare.com -> Workers & Pages -> Create -> Create Worker.
 *  2. Give it a name (e.g. "spread-scanner-proxy"), click Deploy.
 *  3. Click "Edit code", delete the sample code, paste this whole file in, click Deploy.
 *  4. Copy the worker URL shown at the top (ends in .workers.dev).
 *
 * This one Worker does TWO jobs, split by whether a `?url=` param is present:
 *
 *  A) PROXY  —  <workerUrl>/?url=<url-encoded target API URL>
 *     Forwards method/headers/body to that target and adds CORS headers to the
 *     response. Paste the worker URL into the app's "CORS Proxy URL" field.
 *
 *  B) CALLBACK CATCHER  —  <workerUrl>/  (no `url` param)
 *     Set THIS as the Redirect URL / Redirect URI in your Fyers / Zerodha /
 *     Upstox developer app settings. After you log in on the broker's site,
 *     it redirects here with request_token / auth_code / code in the URL —
 *     this page reads its own query string and prints the value in big text
 *     on the page itself (not just the address bar), with a copy button. This
 *     matters because a packaged Android WebView (AppMint) has no visible
 *     address bar, so you can't otherwise see the URL to copy from it.
 *
 * Security note: the proxy half will forward a request to ANY url passed to
 * it. That's fine for personal use (only you know your worker's URL), but
 * don't publish the worker URL publicly.
 */
export default {
  async fetch(request) {
    const url = new URL(request.url);
    const target = url.searchParams.get('url');

    const corsHeaders = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
      'Access-Control-Allow-Headers': '*',
      'Access-Control-Expose-Headers': '*',
    };

    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: corsHeaders });
    }

    // No ?url= param -> this is a broker redirecting back after login. Show a
    // human-readable catcher page instead of trying to proxy anything.
    if (!target) {
      return new Response(renderCallbackPage(url), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'text/html; charset=utf-8' },
      });
    }

    const forwardHeaders = new Headers(request.headers);
    forwardHeaders.delete('host');
    forwardHeaders.delete('origin');
    forwardHeaders.delete('referer');
    forwardHeaders.delete('cf-connecting-ip');
    forwardHeaders.delete('cf-ipcountry');
    forwardHeaders.delete('cf-ray');
    forwardHeaders.delete('cf-visitor');

    const init = {
      method: request.method,
      headers: forwardHeaders,
    };
    if (!['GET', 'HEAD'].includes(request.method)) {
      init.body = await request.arrayBuffer();
    }

    try {
      const upstream = await fetch(target, init);
      const respHeaders = new Headers(upstream.headers);
      Object.entries(corsHeaders).forEach(([k, v]) => respHeaders.set(k, v));
      // Some broker endpoints redirect (e.g. gzip CDN) — let fetch follow by default.
      return new Response(upstream.body, { status: upstream.status, headers: respHeaders });
    } catch (err) {
      return new Response(JSON.stringify({ error: String(err) }), {
        status: 502,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
  },
};

function renderCallbackPage(url) {
  const params = Array.from(url.searchParams.entries());
  // These are the field names brokers commonly send back — surfaced first & biggest.
  const priorityKeys = ['request_token', 'auth_code', 'code', 'token'];
  params.sort((a, b) => {
    const ai = priorityKeys.indexOf(a[0]); const bi = priorityKeys.indexOf(b[0]);
    return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
  });

  const rowsHtml = params.length
    ? params.map(([k, v], i) => `
      <div class="row ${i === 0 ? 'main' : ''}">
        <div class="k">${escapeHtml(k)}</div>
        <div class="v" id="val${i}" onclick="copyVal(${i})">${escapeHtml(v)}</div>
        <button class="copybtn" onclick="copyVal(${i})">Copy</button>
      </div>`).join('')
    : `<p class="empty">No parameters received yet. Log in on the broker's page — you'll land back here with a code to copy.</p>`;

  return `<!DOCTYPE html>
<html><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Login callback</title>
<style>
  body{background:#0a0c11; color:#e9ebf1; font-family:-apple-system,Roboto,sans-serif; margin:0; padding:24px 16px;}
  h1{font-size:17px; margin:0 0 4px;}
  p.sub{color:#9299ab; font-size:13px; margin:0 0 22px;}
  .row{background:#141822; border:1px solid #232938; border-radius:12px; padding:14px; margin-bottom:12px;}
  .row.main{border-color:#4d8dff;}
  .k{font-size:11px; color:#9299ab; text-transform:uppercase; letter-spacing:.04em; margin-bottom:6px; font-weight:700;}
  .v{font-family:ui-monospace,"Roboto Mono",monospace; font-size:15px; word-break:break-all; line-height:1.5; user-select:all; -webkit-user-select:all;}
  .copybtn{margin-top:10px; background:#4d8dff; color:#fff; border:none; border-radius:8px; padding:9px 14px; font-size:13px; font-weight:600; width:100%;}
  .copybtn:active{opacity:.8;}
  .empty{color:#9299ab; font-size:13px; line-height:1.6;}
  .toast{position:fixed; bottom:24px; left:16px; right:16px; background:#2fd07f; color:#04170c; text-align:center; padding:10px; border-radius:10px; font-size:13px; font-weight:700; display:none;}
</style></head>
<body>
  <h1>Copy this back into the app</h1>
  <p class="sub">Login succeeded. Tap the value (or Copy) then switch back to the scanner app and paste it in.</p>
  ${rowsHtml}
  <div class="toast" id="toast">Copied ✓</div>
  <script>
    const values = ${JSON.stringify(params.map(p => p[1]))};
    function copyVal(i){
      const text = values[i];
      if(navigator.clipboard && navigator.clipboard.writeText){
        navigator.clipboard.writeText(text).then(showToast).catch(showToast);
      } else {
        const el = document.getElementById('val'+i);
        const range = document.createRange(); range.selectNode(el);
        window.getSelection().removeAllRanges(); window.getSelection().addRange(range);
        document.execCommand('copy');
        showToast();
      }
    }
    function showToast(){
      const t = document.getElementById('toast');
      t.style.display='block';
      setTimeout(()=>t.style.display='none', 1500);
    }
  </script>
</body></html>`;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
