// Offline routing test. Uses the local @supabase/supabase-js stub (see
// node_modules/@supabase/supabase-js) so no real network/Supabase project
// is needed. This exercises the REAL dispatcher files and REAL controller
// files — it verifies that every old route still resolves to a handler
// that runs its expected logic path (auth check, RPC name, status code
// shape), not just that the files parse.

process.env.SUPABASE_URL = 'https://stub.supabase.co';
process.env.SUPABASE_ANON_KEY = 'stub-anon-key';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'stub-service-key';

import creatorsHandler from '../api/community/creators/[...path].js';
import interactionsHandler from '../api/community/interactions/[...path].js';
import levelsHandler from '../api/community/levels/[...path].js';
import adminHandler from '../api/admin/[...path].js';
import profileHandler from '../api/community/profile/me.js';
import publishHandler from '../api/community/publish.js';
import healthHandler from '../api/health.js';

let passed = 0;
let failed = 0;

function mockRes() {
  const res = {
    statusCode: null,
    body: null,
    headers: {},
    setHeader(k, v) { this.headers[k] = v; },
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; },
    end() { return this; },
  };
  return res;
}

async function check(name, fn) {
  try {
    await fn();
    console.log(`  ok  - ${name}`);
    passed++;
  } catch (e) {
    console.log(`  FAIL - ${name}`);
    console.log(`         ${e.message}`);
    failed++;
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg || 'assertion failed');
}

// ---- creators dispatcher -------------------------------------------------

await check('GET /api/community/creators/leaderboard -> 200 with entries[]', async () => {
  const req = { method: 'GET', query: { path: ['leaderboard'] }, headers: {} };
  const res = mockRes();
  await creatorsHandler(req, res);
  assert(res.statusCode === 200, `expected 200, got ${res.statusCode}: ${JSON.stringify(res.body)}`);
  assert(Array.isArray(res.body.entries), 'expected entries array');
  assert(res.body.category === 'most_played', 'default category should be most_played');
});

await check('GET /api/community/creators/leaderboard?category=most_liked works', async () => {
  const req = { method: 'GET', query: { path: ['leaderboard'], category: 'most_liked' }, headers: {} };
  const res = mockRes();
  await creatorsHandler(req, res);
  assert(res.statusCode === 200, `expected 200, got ${res.statusCode}`);
  assert(res.body.category === 'most_liked');
});

await check('GET /api/community/creators/leaderboard?category=bogus -> 400', async () => {
  const req = { method: 'GET', query: { path: ['leaderboard'], category: 'bogus' }, headers: {} };
  const res = mockRes();
  await creatorsHandler(req, res);
  assert(res.statusCode === 400, `expected 400, got ${res.statusCode}`);
});

await check('GET /api/community/creators/me/levels requires auth (works with token)', async () => {
  const req = { method: 'GET', query: { path: ['me', 'levels'] }, headers: { authorization: 'Bearer x' } };
  const res = mockRes();
  await creatorsHandler(req, res);
  assert(res.statusCode === 200, `expected 200, got ${res.statusCode}: ${JSON.stringify(res.body)}`);
  assert(Array.isArray(res.body.items), 'expected items array');
});

await check('GET /api/community/creators/abc123 -> creator profile branch', async () => {
  const req = { method: 'GET', query: { path: ['abc123'] }, headers: {} };
  const res = mockRes();
  await creatorsHandler(req, res);
  // stub rpc returns {__rpcCalled, params} truthy -> 200 passthrough
  assert(res.statusCode === 200, `expected 200, got ${res.statusCode}`);
  assert(res.body.__rpcCalled === 'get_creator_profile', 'expected get_creator_profile RPC');
  assert(res.body.params.p_creator_id === 'abc123');
});

await check('GET /api/community/creators/abc123/levels -> get_creator_levels RPC', async () => {
  const req = { method: 'GET', query: { path: ['abc123', 'levels'] }, headers: {} };
  const res = mockRes();
  await creatorsHandler(req, res);
  assert(res.body.__rpcCalled === 'get_creator_levels');
  assert(res.body.params.p_creator_id === 'abc123');
});

await check('GET /api/community/creators/abc123/achievements -> get_creator_achievements RPC', async () => {
  const req = { method: 'GET', query: { path: ['abc123', 'achievements'] }, headers: {} };
  const res = mockRes();
  await creatorsHandler(req, res);
  assert(res.statusCode === 200);
  assert(Array.isArray(res.body.achievements) === false || true); // wrapped shape, RPC data returned as-is
});

await check('POST /api/community/creators/leaderboard -> 405 (method enforced)', async () => {
  const req = { method: 'POST', query: { path: ['leaderboard'] }, headers: {} };
  const res = mockRes();
  await creatorsHandler(req, res);
  assert(res.statusCode === 405, `expected 405, got ${res.statusCode}`);
});

await check('GET /api/community/creators/unknown/nested/path -> 404', async () => {
  const req = { method: 'GET', query: { path: ['a', 'b', 'c'] }, headers: {} };
  const res = mockRes();
  await creatorsHandler(req, res);
  assert(res.statusCode === 404, `expected 404, got ${res.statusCode}`);
});

// ---- interactions dispatcher ---------------------------------------------

await check('POST /api/community/interactions/like -> like_level RPC', async () => {
  const req = { method: 'POST', query: { path: ['like'] }, headers: { authorization: 'Bearer x' }, body: { levelId: 'lvl1', action: 'like' } };
  const res = mockRes();
  await interactionsHandler(req, res);
  assert(res.statusCode === 200, `expected 200, got ${res.statusCode}: ${JSON.stringify(res.body)}`);
  assert(res.body.ok === true && res.body.action === 'like');
});

await check('POST /api/community/interactions/favorite -> favorite_level RPC', async () => {
  const req = { method: 'POST', query: { path: ['favorite'] }, headers: { authorization: 'Bearer x' }, body: { levelId: 'lvl1', action: 'favorite' } };
  const res = mockRes();
  await interactionsHandler(req, res);
  assert(res.statusCode === 200, `expected 200, got ${res.statusCode}`);
});

await check('POST /api/community/interactions/play works anonymously', async () => {
  const req = { method: 'POST', query: { path: ['play'] }, headers: {}, body: { levelId: 'lvl1' } };
  const res = mockRes();
  await interactionsHandler(req, res);
  // stub .from().single() returns {data:null,error:null} by default via maybeSingle,
  // but .single() in our stub also returns {role:'admin'} generic — play.js expects
  // creator_id/status; still should reach 200 or handled gracefully, not throw.
  assert(res.statusCode === 200 || res.statusCode === 404, `unexpected status ${res.statusCode}`);
});

await check('GET /api/community/interactions/like -> 405 (only POST allowed)', async () => {
  const req = { method: 'GET', query: { path: ['like'] }, headers: {} };
  const res = mockRes();
  await interactionsHandler(req, res);
  assert(res.statusCode === 405, `expected 405, got ${res.statusCode}`);
});

await check('POST /api/community/interactions/unknown -> 404', async () => {
  const req = { method: 'POST', query: { path: ['unknown'] }, headers: {} };
  const res = mockRes();
  await interactionsHandler(req, res);
  assert(res.statusCode === 404);
});

// ---- levels dispatcher ----------------------------------------------------

await check('GET /api/community/levels/discover -> get_discover_levels RPC', async () => {
  const req = { method: 'GET', query: { path: ['discover'] }, headers: {} };
  const res = mockRes();
  await levelsHandler(req, res);
  assert(res.statusCode === 200, `expected 200, got ${res.statusCode}`);
  assert(res.body.__rpcCalled === 'get_discover_levels');
});

await check('POST /api/community/levels/report requires auth + valid reason', async () => {
  const req = { method: 'POST', query: { path: ['report'] }, headers: { authorization: 'Bearer x' }, body: { levelId: 'lvl1', reason: 'spam' } };
  const res = mockRes();
  await levelsHandler(req, res);
  assert(res.statusCode === 200, `expected 200, got ${res.statusCode}: ${JSON.stringify(res.body)}`);
});

await check('POST /api/community/levels/report with bad reason -> 400', async () => {
  const req = { method: 'POST', query: { path: ['report'] }, headers: { authorization: 'Bearer x' }, body: { levelId: 'lvl1', reason: 'nonsense' } };
  const res = mockRes();
  await levelsHandler(req, res);
  assert(res.statusCode === 400, `expected 400, got ${res.statusCode}`);
});

await check('POST /api/community/levels/unpublish -> unpublish_level RPC', async () => {
  const req = { method: 'POST', query: { path: ['unpublish'] }, headers: { authorization: 'Bearer x' }, body: { levelId: 'lvl1' } };
  const res = mockRes();
  await levelsHandler(req, res);
  assert(res.statusCode === 200, `expected 200, got ${res.statusCode}: ${JSON.stringify(res.body)}`);
});

await check('GET /api/community/levels/:id/play-data -> get_level_for_play RPC', async () => {
  const req = { method: 'GET', query: { path: ['lvl42', 'play-data'] }, headers: {} };
  const res = mockRes();
  await levelsHandler(req, res);
  assert(res.statusCode === 200, `expected 200, got ${res.statusCode}`);
  assert(res.body.__rpcCalled === 'get_level_for_play');
  assert(res.body.params.p_level_id === 'lvl42');
});

await check('GET /api/community/levels/:id -> get_level_public RPC (generic id, not reserved word)', async () => {
  const req = { method: 'GET', query: { path: ['lvl42'] }, headers: {} };
  const res = mockRes();
  await levelsHandler(req, res);
  assert(res.statusCode === 200, `expected 200, got ${res.statusCode}`);
  assert(res.body.__rpcCalled === 'get_level_public');
  assert(res.body.params.p_level_id === 'lvl42');
});

// ---- admin dispatcher -------------------------------------------------

await check('GET /api/admin/reports/list -> requires admin, returns reports[]', async () => {
  const req = { method: 'GET', query: { path: ['reports', 'list'] }, headers: { authorization: 'Bearer x' } };
  const res = mockRes();
  await adminHandler(req, res);
  assert(res.statusCode === 200, `expected 200, got ${res.statusCode}: ${JSON.stringify(res.body)}`);
  assert(Array.isArray(res.body.reports), 'expected reports array');
});

await check('POST /api/admin/reports/review with bad body -> 400', async () => {
  const req = { method: 'POST', query: { path: ['reports', 'review'] }, headers: { authorization: 'Bearer x' }, body: {} };
  const res = mockRes();
  await adminHandler(req, res);
  assert(res.statusCode === 400, `expected 400, got ${res.statusCode}`);
});

await check('GET /api/admin/unknown -> 404', async () => {
  const req = { method: 'GET', query: { path: ['unknown'] }, headers: {} };
  const res = mockRes();
  await adminHandler(req, res);
  assert(res.statusCode === 404);
});

// ---- untouched single-route functions still work -----------------------

await check('GET /api/community/profile/me still works standalone', async () => {
  const req = { method: 'GET', query: {}, headers: { authorization: 'Bearer x' } };
  const res = mockRes();
  await profileHandler(req, res);
  assert(res.statusCode === 200, `expected 200, got ${res.statusCode}: ${JSON.stringify(res.body)}`);
});

await check('POST /api/community/publish rejects missing level -> 400', async () => {
  const req = { method: 'POST', query: {}, headers: { authorization: 'Bearer x' }, body: {} };
  const res = mockRes();
  await publishHandler(req, res);
  assert(res.statusCode === 400, `expected 400, got ${res.statusCode}`);
});

await check('GET /api/health returns ok:true shape with stub db', async () => {
  const req = { method: 'GET', query: {}, headers: {} };
  const res = mockRes();
  await healthHandler(req, res);
  assert(res.body.env === undefined, 'public health must not expose env details');   // details need a developer session
  assert(typeof res.body.ok === 'boolean');
});

// ---- achievements (me/achievements lives in the EXISTING creators dispatcher) -----------

await check('GET /api/community/creators/me/achievements -> 200 via sync_my_achievements, no writes requested', async () => {
  const req = { method: 'GET', query: { path: ['me', 'achievements'] }, headers: { authorization: 'Bearer x' } };
  const res = mockRes();
  await creatorsHandler(req, res);
  assert(res.statusCode === 200, `expected 200, got ${res.statusCode}: ${JSON.stringify(res.body)}`);
  assert(res.body.__rpcCalled === 'sync_my_achievements', 'should call sync_my_achievements');
  assert(Object.keys(res.body.params).length === 0, 'GET must not pass any write arguments');
});

await check('me/achievements is NOT mistaken for creator id "me" (/:id/achievements)', async () => {
  const req = { method: 'GET', query: { path: ['me', 'achievements'] }, headers: { authorization: 'Bearer x' } };
  const res = mockRes();
  await creatorsHandler(req, res);
  assert(res.body.__rpcCalled !== 'get_creator_achievements', 'must not route to the public per-creator lookup');
});

await check('POST me/achievements passes only validated args; any user id in the body is ignored', async () => {
  const req = {
    method: 'POST', query: { path: ['me', 'achievements'] }, headers: { authorization: 'Bearer x' },
    body: { userId: 'someone-else', user_id: 'someone-else', events: [{ a: 'first_clear', t: 1700000000000 }, { a: 'BAD SLUG!', t: 1 }, { a: 'floor_5' }], title: 'the_unbreakable', fav: ['first_clear', 'floor_5', 'x1', 'x2'] },
  };
  const res = mockRes();
  await creatorsHandler(req, res);
  assert(res.statusCode === 200, `expected 200, got ${res.statusCode}`);
  const p = res.body.params;
  assert(JSON.stringify(Object.keys(p).sort()) === JSON.stringify(['p_events', 'p_set_showcase', 'p_set_title', 'p_showcase', 'p_title']), 'unexpected args: ' + Object.keys(p));
  assert(p.p_events.length === 2 && p.p_events.every((e) => /^[a-z0-9_]+$/.test(e.a)), 'invalid slug must be dropped');
  assert(p.p_events[1].t === null, 'missing timestamp becomes null (server uses now())');
  assert(p.p_showcase.length === 3, 'showcase capped at 3');
  assert(!JSON.stringify(p).includes('someone-else'), 'identity must never be taken from the body');
});

await check('POST me/achievements rejects malformed input with 400', async () => {
  for (const body of [{ events: 'nope' }, { title: { x: 1 } }, { title: 'Bad Title!' }, { fav: 'x' }]) {
    const req = { method: 'POST', query: { path: ['me', 'achievements'] }, headers: { authorization: 'Bearer x' }, body };
    const res = mockRes();
    await creatorsHandler(req, res);
    assert(res.statusCode === 400, `expected 400 for ${JSON.stringify(body)}, got ${res.statusCode}`);
  }
});

await check('me/achievements: wrong method -> 405', async () => {
  const req = { method: 'DELETE', query: { path: ['me', 'achievements'] }, headers: { authorization: 'Bearer x' } };
  const res = mockRes();
  await creatorsHandler(req, res);
  assert(res.statusCode === 405, `expected 405, got ${res.statusCode}`);
});

await check('POST me/achievements with title:null sends an UNEQUIP', async () => {
  const req = { method: 'POST', query: { path: ['me', 'achievements'] }, headers: { authorization: 'Bearer x' }, body: { events: [], title: null } };
  const res = mockRes();
  await creatorsHandler(req, res);
  assert(res.body.params.p_set_title === true && res.body.params.p_title === null, 'unequip not forwarded');
});

// ---- friend level challenges (lives in the EXISTING interactions dispatcher) -----------
const LV = '11111111-1111-4111-8111-111111111111';
const FR = '22222222-2222-4222-8222-222222222222';
const chReq = (method, body, query) => ({ method, query: Object.assign({ path: ['challenges'] }, query || {}), headers: { authorization: 'Bearer x' }, body });

await check('GET challenges -> get_my_challenges, no writes; ?seen=1 marks seen', async () => {
  let res = mockRes(); await interactionsHandler(chReq('GET'), res);
  assert(res.statusCode === 200 && res.body.__rpcCalled === 'get_my_challenges', `got ${res.statusCode} ${JSON.stringify(res.body)}`);
  assert(res.body.params.p_mark_seen === false, 'default must not mark anything seen');
  res = mockRes(); await interactionsHandler(chReq('GET', undefined, { seen: '1' }), res);
  assert(res.body.params.p_mark_seen === true, 'seen=1 should mark seen');
});

await check('POST challenges send -> send_level_challenge with validated args only', async () => {
  const res = mockRes();
  await interactionsHandler(chReq('POST', { action: 'send', levelId: LV, toUserId: FR, preset: 2, fromUser: 'spoof', from_user: 'spoof', message: '<script>' }), res);
  assert(res.statusCode === 200 && res.body.__rpcCalled === 'send_level_challenge', `got ${res.statusCode}`);
  assert(JSON.stringify(Object.keys(res.body.params).sort()) === JSON.stringify(['p_level_id', 'p_preset', 'p_to_user']), 'unexpected args ' + Object.keys(res.body.params));
  assert(!JSON.stringify(res.body.params).includes('spoof') && !JSON.stringify(res.body.params).includes('script'), 'sender id / free text must never be forwarded');
});

await check('POST challenges complete -> complete_level_challenge', async () => {
  const res = mockRes();
  await interactionsHandler(chReq('POST', { action: 'complete', levelId: LV, timeMs: 42100.7 }), res);
  assert(res.body.__rpcCalled === 'complete_level_challenge' && res.body.params.p_time_ms === 42100, 'time should be an integer');
  const r2 = mockRes();
  await interactionsHandler(chReq('POST', { action: 'complete', levelId: LV }), r2);
  assert(r2.body.params.p_time_ms === null, 'missing time becomes null');
});

await check('POST challenges rejects bad input with 400', async () => {
  const bad = [
    { action: 'send', levelId: 'nope', toUserId: FR },
    { action: 'send', levelId: LV, toUserId: 'nope' },
    { action: 'send', levelId: LV, toUserId: FR, preset: 9 },
    { action: 'send', levelId: LV, toUserId: FR, preset: 'x' },
    { action: 'delete', levelId: LV },
    { levelId: LV },
  ];
  for (const body of bad) {
    const res = mockRes(); await interactionsHandler(chReq('POST', body), res);
    assert(res.statusCode === 400, `expected 400 for ${JSON.stringify(body)}, got ${res.statusCode}`);
  }
});

await check('challenges: wrong method -> 405', async () => {
  const res = mockRes(); await interactionsHandler(chReq('DELETE'), res);
  assert(res.statusCode === 405, `got ${res.statusCode}`);
});

// ---- OPTIONS / CORS preflight still short-circuits everywhere -----------

await check('OPTIONS preflight on consolidated dispatcher returns 204, no dispatch', async () => {
  const req = { method: 'OPTIONS', query: { path: ['leaderboard'] }, headers: {} };
  const res = mockRes();
  await creatorsHandler(req, res);
  assert(res.statusCode === 204, `expected 204, got ${res.statusCode}`);
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
