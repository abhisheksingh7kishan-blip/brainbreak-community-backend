// Developer version of the game: password-gated page + the two write endpoints it uses.
import zlib from 'node:zlib';
import { DEV_GAME_GZ_B64 } from '../devGame.generated.js';
import { STATUS_HTML } from '../statusPage.js';
import { serviceClient } from '../../api/_lib/supabaseClients.js';
import { validateFloorDef, STORY_BASE_FLOOR } from '../../api/_lib/storyValidate.js';
import { devConfigured, passwordOk, makeToken, isDevSession, setSessionCookie, clearSessionCookie, sameOriginWrite, clientKey, lockState, recordFail, recordSuccess } from '../../api/_lib/devAuth.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function secure(res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
}
let gameCache = null;
function gameHtml() {
  if (gameCache) return gameCache;
  try { gameCache = zlib.gunzipSync(Buffer.from(DEV_GAME_GZ_B64, 'base64')); } catch (e) { console.error('dev game unreadable', e); }
  return gameCache;
}

const LOGIN_PAGE = (msg, next = '/dev', title = 'Developer version', sub = 'Enter the developer password to open the live level editor.') => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Developer Login · OPIS &amp; Co</title>
<style>:root{color-scheme:dark}body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;font-family:-apple-system,system-ui,sans-serif;background:#0b0d18;color:#eaf0ff}
.box{width:min(340px,90vw);background:#12152c;border:1px solid #23274a;border-radius:14px;padding:24px}h1{font-size:18px;margin:0 0 6px}p{color:#8892b0;font-size:12px;margin:0 0 16px}
input{width:100%;box-sizing:border-box;padding:12px;border-radius:8px;border:1px solid #2a2f4a;background:#10132a;color:#fff;font-size:15px;margin-bottom:10px}
button{width:100%;padding:12px;border:0;border-radius:8px;background:linear-gradient(90deg,#36D9FF,#8B5CFF);color:#04061a;font-weight:700;font-size:14px;cursor:pointer}
#e{color:#ff8a90;font-size:12px;min-height:16px;margin-bottom:8px}a{color:#8892b0;font-size:12px;display:block;text-align:center;margin-top:14px}</style></head>
<body><form class="box" id="f"><h1>${title}</h1><p>${sub}</p>
<input id="pw" type="password" placeholder="Password" autocomplete="current-password" autofocus><div id="e">${msg || ''}</div><button>Unlock</button><a href="/">← Back to OPIS &amp; Co</a></form>
<script>document.getElementById('f').addEventListener('submit',async function(ev){ev.preventDefault();var e=document.getElementById('e');e.textContent='';
try{var r=await fetch('/api/dev/login',{method:'POST',headers:{'Content-Type':'application/json','X-BB-Dev':'1'},body:JSON.stringify({password:document.getElementById('pw').value})});
var d=await r.json().catch(function(){return{}});if(r.ok){location.replace('${next}')}else{e.textContent=d.error||'Login failed.'}}catch(x){e.textContent='Could not reach the server.'}});</script></body></html>`;

export async function handle(req, res, seg) {
  secure(res);
  const [a, b] = seg;

  if (a === 'page' && req.method === 'GET') {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    if (!devConfigured()) return res.status(503).send(LOGIN_PAGE('Developer access is not set up yet: add a DEV_PASSWORD (8+ characters) in Vercel → Settings → Environment Variables, then redeploy.').replace('<button>Unlock</button>', ''));
    if (!isDevSession(req)) return res.status(200).send(LOGIN_PAGE(''));
    const html = gameHtml();
    if (!html) return res.status(500).send('The developer game is missing from this deployment (run scripts/build-dev-game.mjs).');
    return res.status(200).send(html);
  }

  if (a === 'status' && req.method === 'GET') {          // backend status page (password protected)
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    if (!devConfigured()) return res.status(503).send(LOGIN_PAGE('Developer access is not set up yet: add a DEV_PASSWORD (8+ characters) in Vercel → Settings → Environment Variables, then redeploy.', '/status', 'Backend status').replace('<button>Unlock</button>', ''));
    if (!isDevSession(req)) return res.status(200).send(LOGIN_PAGE('', '/status', 'Backend status', 'Enter the developer password to view the backend status.'));
    return res.status(200).send(STATUS_HTML);
  }

  if (a === 'login' && req.method === 'POST') {
    if (!sameOriginWrite(req)) return res.status(403).json({ error: 'Bad request.' });
    if (!devConfigured()) return res.status(503).json({ error: 'Developer access is not configured on the server.' });
    const key = clientKey(req);
    const st = await lockState(key);
    if (st.locked) return res.status(429).json({ error: `Too many wrong attempts. Try again in ${Math.ceil((st.until - Date.now()) / 60000)} min.` });
    if (!passwordOk((req.body || {}).password)) { await recordFail(key); await sleep(700); return res.status(401).json({ error: 'Wrong password.' }); }
    await recordSuccess(key);
    setSessionCookie(res, makeToken());
    return res.status(200).json({ ok: true });
  }

  if (a === 'logout' && req.method === 'POST') { clearSessionCookie(res); return res.status(200).json({ ok: true }); }

  // everything below needs a valid developer session
  if (!isDevSession(req)) return res.status(401).json({ error: 'Developer session expired — reload /dev and log in again.' });
  if (a === 'session' && req.method === 'GET') return res.status(200).json({ ok: true, base: STORY_BASE_FLOOR() });
  if (req.method !== 'POST' || !sameOriginWrite(req)) return res.status(403).json({ error: 'Bad request.' });

  const base = STORY_BASE_FLOOR();
  const sb = serviceClient();
  const body = req.body || {};
  const floor = parseInt(body.floor, 10);

  if (a === 'story' && b === 'save') {
    const v = validateFloorDef(body.level, floor);
    if (!v.ok) return res.status(400).json({ error: v.error });
    const { data, error } = await sb.rpc('story_save', { p_floor: floor, p_data: v.def, p_base: base });
    if (error) return res.status(400).json({ error: /built into|next free/.test(error.message) ? error.message : 'Could not save to the server.' });
    return res.status(200).json({ ok: true, floor, version: data });
  }

  if (a === 'story' && b === 'delete') {
    const { data: last } = await sb.from('story_levels').select('floor').order('floor', { ascending: false }).limit(1).maybeSingle();
    if (!last || floor !== last.floor) return res.status(400).json({ error: 'Only the LAST live floor can be deleted here. Use Admin → Story to move or remove others.' });
    const { error } = await sb.rpc('story_delete_shift', { p_floor: floor, p_base: base });
    if (error) return res.status(400).json({ error: 'Could not delete that floor.' });
    return res.status(200).json({ ok: true });
  }
  return res.status(404).json({ error: 'not_found' });
}
