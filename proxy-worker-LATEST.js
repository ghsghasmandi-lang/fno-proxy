/**
 * Generic CORS proxy + OAuth callback catcher + standalone connector page for
 * Calendar Spread Scanner. Deploy this as a Cloudflare Worker (free tier is plenty).
 *
 * HOW TO DEPLOY (no coding needed):
 *  1. Go to https://dash.cloudflare.com -> Workers & Pages -> Create -> Create Worker.
 *  2. Give it a name (e.g. "spread-scanner-proxy"), click Deploy.
 *  3. Click "Edit code", delete the sample code, paste this whole file in, click Deploy.
 *  4. Copy the worker URL shown at the top (ends in .workers.dev).
 *
 * This one Worker does THREE jobs, split by path/query:
 *
 *  A) PROXY  —  <workerUrl>/?url=<url-encoded target API URL>
 *     Forwards method/headers/body to that target and adds CORS headers to the
 *     response. Paste the worker URL into the app's "CORS Proxy URL" field.
 *
 *  B) CONNECT TOOL  —  <workerUrl>/connect
 *     ** Use this in your PHONE'S REGULAR BROWSER (Chrome etc.), not inside the
 *     packaged AppMint app. ** Some WebView-wrapper apps (AppMint included)
 *     refuse to navigate outside their own domain and show a generic
 *     "Oops! You're Offline" error the moment a broker's login page tries to
 *     redirect back. This page does the entire login -> callback -> token
 *     exchange dance in a normal browser tab instead, and hands you back one
 *     final access token to copy-paste into the app (plain typing into a
 *     field always works, no in-app navigation needed). Set THIS url as the
 *     Redirect URL/URI in your Fyers / Zerodha / Upstox developer app settings.
 *
 *  C) RAW CALLBACK CATCHER  —  <workerUrl>/  (no `url` param, not /connect)
 *     Fallback: prints whatever query params it received as plain copyable
 *     text. Not needed if you use the Connect tool above instead.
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

    if (url.pathname.replace(/\/+$/, '') === '/connect') {
      return new Response(renderConnectPage(), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'text/html; charset=utf-8' },
      });
    }

    // No ?url= param and not /connect -> plain fallback catcher.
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

function renderConnectPage() {
  return `<!DOCTYPE html>
<html><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Broker connect</title>
<style>
  :root{--bg:#0a0c11;--surface:#141822;--surface2:#1a1f2c;--border:#232938;--text:#e9ebf1;--dim:#9299ab;--accent:#4d8dff;--green:#2fd07f;--red:#ff5d6c;}
  *{box-sizing:border-box;}
  body{background:var(--bg); color:var(--text); font-family:-apple-system,Roboto,sans-serif; margin:0; padding:18px 14px 60px; max-width:520px; margin-left:auto; margin-right:auto;}
  h1{font-size:18px; margin:4px 0 2px;}
  p.sub{color:var(--dim); font-size:12.5px; margin:0 0 18px; line-height:1.6;}
  .tabs{display:flex; gap:6px; margin-bottom:14px;}
  .tab{flex:1; text-align:center; padding:9px 4px; border-radius:10px; background:var(--surface); border:1px solid var(--border); font-size:12.5px; font-weight:700; cursor:pointer; color:var(--dim);}
  .tab.active{background:var(--accent); color:#fff; border-color:var(--accent);}
  .panel{display:none;}
  .panel.active{display:block;}
  .field{margin-bottom:10px;}
  label{display:block; font-size:11px; color:var(--dim); font-weight:700; text-transform:uppercase; letter-spacing:.03em; margin-bottom:5px;}
  input{width:100%; background:#10131a; border:1px solid var(--border); border-radius:9px; padding:10px 11px; font-size:14px; color:var(--text); font-family:ui-monospace,monospace;}
  input:focus{outline:none; border-color:var(--accent);}
  .readonly{display:flex; gap:8px; align-items:center;}
  .readonly input{flex:1;}
  .minibtn{background:var(--surface2); border:1px solid var(--border); color:var(--text); border-radius:8px; padding:9px 12px; font-size:12px; font-weight:600; white-space:nowrap;}
  .btn{display:block; text-align:center; text-decoration:none; background:var(--accent); color:#fff; border:none; border-radius:9px; padding:12px; font-size:14px; font-weight:700; width:100%; margin-top:6px; cursor:pointer;}
  .btn:active{opacity:.85;}
  .hint{font-size:11px; color:#5b6373; line-height:1.6; margin:8px 0 16px;}
  .hint a{color:var(--accent);}
  .status{font-size:12.5px; margin-top:10px; min-height:16px;}
  .status.ok{color:var(--green);}
  .status.err{color:var(--red);}
  .result{margin-top:16px; background:var(--surface); border:1px solid var(--accent); border-radius:12px; padding:14px; display:none;}
  .result .k{font-size:11px; color:var(--dim); text-transform:uppercase; font-weight:700; margin-bottom:6px;}
  .result .v{font-family:ui-monospace,monospace; font-size:14.5px; word-break:break-all; user-select:all; -webkit-user-select:all; margin-bottom:10px;}
  hr{border:none; border-top:1px solid var(--border); margin:16px 0;}
</style></head>
<body>
  <h1>Broker connect</h1>
  <p class="sub">Do this here in your normal browser — not inside the app. When it's done, copy the final Access Token and paste it into the matching field in the scanner app.</p>

  <div class="tabs">
    <div class="tab active" data-p="fyers">Fyers</div>
    <div class="tab" data-p="zerodha">Zerodha</div>
    <div class="tab" data-p="upstox">Upstox</div>
  </div>

  <div class="panel active" id="p-fyers">
    <div class="field"><label>App ID</label><input id="fy-appid" placeholder="ABCDE1234-100"></div>
    <div class="field"><label>Secret key</label><input id="fy-secret" placeholder="secret"></div>
    <div class="field"><label>Redirect URL (paste this into your Fyers app settings)</label>
      <div class="readonly"><input id="fy-redirect" readonly><button class="minibtn" onclick="copyField('fy-redirect')">Copy</button></div>
    </div>
    <button class="btn" onclick="startLogin('fyers')">Login with Fyers</button>
    <div class="status" id="fy-status"></div>
    <div class="result" id="fy-result"><div class="k">Access token — paste into the app</div><div class="v" id="fy-token"></div><button class="minibtn" style="width:100%" onclick="copyResult('fy-token')">Copy access token</button></div>
  </div>

  <div class="panel" id="p-zerodha">
    <div class="field"><label>API key</label><input id="zd-apikey" placeholder="kite api_key"></div>
    <div class="field"><label>API secret</label><input id="zd-secret" placeholder="kite api_secret"></div>
    <div class="field"><label>Redirect URL (paste this into your Kite Connect app settings)</label>
      <div class="readonly"><input id="zd-redirect" readonly><button class="minibtn" onclick="copyField('zd-redirect')">Copy</button></div>
    </div>
    <button class="btn" onclick="startLogin('zerodha')">Login with Zerodha</button>
    <div class="status" id="zd-status"></div>
    <div class="result" id="zd-result"><div class="k">Access token — paste into the app</div><div class="v" id="zd-token"></div><button class="minibtn" style="width:100%" onclick="copyResult('zd-token')">Copy access token</button></div>
  </div>

  <div class="panel" id="p-upstox">
    <div class="field"><label>Client ID</label><input id="up-clientid" placeholder="client_id"></div>
    <div class="field"><label>Client secret</label><input id="up-secret" placeholder="client_secret"></div>
    <div class="field"><label>Redirect URI (paste this into your Upstox app settings)</label>
      <div class="readonly"><input id="up-redirect" readonly><button class="minibtn" onclick="copyField('up-redirect')">Copy</button></div>
    </div>
    <button class="btn" onclick="startLogin('upstox')">Login with Upstox</button>
    <div class="status" id="up-status"></div>
    <div class="result" id="up-result"><div class="k">Access token — paste into the app</div><div class="v" id="up-token"></div><button class="minibtn" style="width:100%" onclick="copyResult('up-token')">Copy access token</button></div>
  </div>

  <hr>
  <div class="hint">Angel One doesn't need this page — it logs in directly inside the app itself (client code + MPIN + TOTP), no redirect involved.</div>

<script>
const SELF_URL = location.origin + location.pathname.replace(/\\/+$/,'');
document.getElementById('fy-redirect').value = SELF_URL;
document.getElementById('zd-redirect').value = SELF_URL;
document.getElementById('up-redirect').value = SELF_URL;

document.querySelectorAll('.tab').forEach(t => t.addEventListener('click', () => {
  document.querySelectorAll('.tab').forEach(x=>x.classList.remove('active'));
  document.querySelectorAll('.panel').forEach(x=>x.classList.remove('active'));
  t.classList.add('active');
  document.getElementById('p-'+t.dataset.p).classList.add('active');
}));

function copyField(id){ const el=document.getElementById(id); el.select(); el.setSelectionRange(0,99999); navigator.clipboard?.writeText(el.value).catch(()=>document.execCommand('copy')); }
function copyResult(id){ const el=document.getElementById(id); const r=document.createRange(); r.selectNode(el); getSelection().removeAllRanges(); getSelection().addRange(r);
  if(navigator.clipboard && navigator.clipboard.writeText){ navigator.clipboard.writeText(el.textContent).catch(()=>document.execCommand('copy')); } else { document.execCommand('copy'); } }

async function sha256Hex(message){
  const enc = new TextEncoder().encode(message);
  const buf = await crypto.subtle.digest('SHA-256', enc);
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2,'0')).join('');
}
function proxied(target){ return SELF_URL.replace(/\\/connect$/,'') + '/?url=' + encodeURIComponent(target); }
function saveCfg(broker, cfg){ localStorage.setItem('cfg_'+broker, JSON.stringify(cfg)); }
function loadCfg(broker){ try{ return JSON.parse(localStorage.getItem('cfg_'+broker)) || {}; }catch(e){ return {}; } }

function fillFormsFromStorage(){
  const fy = loadCfg('fyers'); document.getElementById('fy-appid').value = fy.appId||''; document.getElementById('fy-secret').value = fy.secret||'';
  const zd = loadCfg('zerodha'); document.getElementById('zd-apikey').value = zd.apiKey||''; document.getElementById('zd-secret').value = zd.secret||'';
  const up = loadCfg('upstox'); document.getElementById('up-clientid').value = up.clientId||''; document.getElementById('up-secret').value = up.secret||'';
}
fillFormsFromStorage();

function startLogin(broker){
  let loginUrl;
  if(broker === 'fyers'){
    const cfg = {appId: document.getElementById('fy-appid').value.trim(), secret: document.getElementById('fy-secret').value.trim()};
    saveCfg('fyers', cfg);
    localStorage.setItem('pending_broker', 'fyers');
    const p = new URLSearchParams({client_id:cfg.appId, redirect_uri:SELF_URL, response_type:'code', state:'connect'});
    loginUrl = 'https://api-t1.fyers.in/api/v3/generate-authcode?' + p.toString();
  } else if(broker === 'zerodha'){
    const cfg = {apiKey: document.getElementById('zd-apikey').value.trim(), secret: document.getElementById('zd-secret').value.trim()};
    saveCfg('zerodha', cfg);
    localStorage.setItem('pending_broker', 'zerodha');
    loginUrl = 'https://kite.zerodha.com/connect/login?v=3&api_key=' + encodeURIComponent(cfg.apiKey);
  } else if(broker === 'upstox'){
    const cfg = {clientId: document.getElementById('up-clientid').value.trim(), secret: document.getElementById('up-secret').value.trim()};
    saveCfg('upstox', cfg);
    localStorage.setItem('pending_broker', 'upstox');
    const p = new URLSearchParams({response_type:'code', client_id:cfg.clientId, redirect_uri:SELF_URL});
    loginUrl = 'https://api.upstox.com/v2/login/authorization/dialog?' + p.toString();
  }
  location.href = loginUrl;
}

async function handleReturn(){
  const params = new URLSearchParams(location.search);
  const pending = localStorage.getItem('pending_broker');
  if(!pending) return;

  if(pending === 'zerodha' && params.get('request_token')){
    document.querySelector('.tab[data-p="zerodha"]').click();
    const statusEl = document.getElementById('zd-status');
    statusEl.textContent = 'Exchanging request_token for access_token...'; statusEl.className='status';
    const cfg = loadCfg('zerodha');
    try{
      const checksum = await sha256Hex(cfg.apiKey + params.get('request_token') + cfg.secret);
      const body = new URLSearchParams({api_key:cfg.apiKey, request_token:params.get('request_token'), checksum});
      const r = await fetch(proxied('https://api.kite.trade/session/token'), {method:'POST', headers:{'Content-Type':'application/x-www-form-urlencoded','X-Kite-Version':'3'}, body: body.toString()});
      const data = await r.json();
      if(data && data.data && data.data.access_token){
        document.getElementById('zd-token').textContent = data.data.access_token;
        document.getElementById('zd-result').style.display = 'block';
        statusEl.textContent = 'Success ✓ — copy the token below into the app.'; statusEl.className='status ok';
      } else { throw new Error((data && data.message) || 'exchange failed'); }
    }catch(e){ statusEl.textContent = 'Error: ' + e.message; statusEl.className='status err'; }
  }

  if(pending === 'fyers' && params.get('auth_code')){
    document.querySelector('.tab[data-p="fyers"]').click();
    const statusEl = document.getElementById('fy-status');
    statusEl.textContent = 'Exchanging auth_code for access_token...'; statusEl.className='status';
    const cfg = loadCfg('fyers');
    try{
      const appIdHash = await sha256Hex(cfg.appId + ':' + cfg.secret);
      const r = await fetch(proxied('https://api-t1.fyers.in/api/v3/validate-authcode'), {method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({grant_type:'authorization_code', appIdHash, code: params.get('auth_code')})});
      const data = await r.json();
      if(data && data.access_token){
        document.getElementById('fy-token').textContent = data.access_token;
        document.getElementById('fy-result').style.display = 'block';
        statusEl.textContent = 'Success ✓ — copy the token below into the app.'; statusEl.className='status ok';
      } else { throw new Error((data && data.message) || 'exchange failed'); }
    }catch(e){ statusEl.textContent = 'Error: ' + e.message; statusEl.className='status err'; }
  }

  if(pending === 'upstox' && params.get('code')){
    document.querySelector('.tab[data-p="upstox"]').click();
    const statusEl = document.getElementById('up-status');
    statusEl.textContent = 'Exchanging code for access_token...'; statusEl.className='status';
    const cfg = loadCfg('upstox');
    try{
      const body = new URLSearchParams({code:params.get('code'), client_id:cfg.clientId, client_secret:cfg.secret, redirect_uri:SELF_URL, grant_type:'authorization_code'});
      const r = await fetch(proxied('https://api.upstox.com/v2/login/authorization/token'), {method:'POST', headers:{'Content-Type':'application/x-www-form-urlencoded','Accept':'application/json'}, body: body.toString()});
      const data = await r.json();
      if(data && data.access_token){
        document.getElementById('up-token').textContent = data.access_token;
        document.getElementById('up-result').style.display = 'block';
        statusEl.textContent = 'Success ✓ — copy the token below into the app.'; statusEl.className='status ok';
      } else { throw new Error((data && data.error_description) || 'exchange failed'); }
    }catch(e){ statusEl.textContent = 'Error: ' + e.message; statusEl.className='status err'; }
  }

  localStorage.removeItem('pending_broker');
  history.replaceState(null, '', location.pathname);
}
handleReturn();
</script>
</body></html>`;
}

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
    : `<p class="empty">No parameters received yet. Log in on the broker's page — you'll land back here with a code to copy. Tip: try <a href="/connect" style="color:#4d8dff">/connect</a> instead for a one-tap flow that gives you the final access token directly.</p>`;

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
