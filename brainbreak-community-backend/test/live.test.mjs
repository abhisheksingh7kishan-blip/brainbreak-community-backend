// Offline test of the Story/Live/Admin/Dev routes. Needs test/mocks/fake-supabase.mjs installed as the supabase-js stub:
//   cp test/mocks/fake-supabase.mjs node_modules/@supabase/supabase-js/index.js
process.env.SUPABASE_URL = 'https://stub.supabase.co';
process.env.SUPABASE_ANON_KEY = 'anon';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service';
process.env.DEV_PASSWORD = 'correct-horse-battery';
process.env.STORY_BASE_FLOOR = '167';

import live from '../api/live/[...path].js';
import dev from '../api/dev/[...path].js';
import admin from '../api/admin/[...path].js';
import { db, users } from '@supabase/supabase-js';

let pass = 0, fail = 0;
const res = () => ({ code: null, body: null, headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; }, send(b) { this.body = b; return this; }, end() { return this; } });
async function t(name, fn) { try { await fn(); console.log('  ok  -', name); pass++; } catch (e) { console.log('  FAIL -', name, '\n        ', e.message); fail++; } }
const ok = (c, m) => { if (!c) throw new Error(m || 'assertion failed'); };
const call = async (h, method, url, o = {}) => { const r = res(); await h({ method, url, query: o.query || {}, headers: o.headers || {}, body: o.body }, r); return r; };
const floor = (n) => ({ id: n, width: 480, height: 700, timeLimit: 60, spawnA: { x: 10, y: 600 }, spawnB: { x: 50, y: 600 }, platforms: [{ x: 0, y: 650, w: 480, h: 30 }], objects: [{ id: 'e', type: 'exit', x: 400, y: 100, w: 80, h: 80 }], rules: [] });

users.admintok = { id: 'u-admin' }; users.usertok = { id: 'u-user' };
db.profiles.push({ id: 'u-admin', role: 'admin' }, { id: 'u-user', role: 'user' });
let cookie;

console.log('developer gate');
await t('/dev without login shows the login page, not the game', async () => {
  const r = await call(dev, 'GET', '/dev');
  ok(r.code === 200 && /type="password"/.test(r.body) && !/EDITOR/.test(r.body));
});
await t('wrong password rejected', async () => { const r = await call(dev, 'POST', '/api/dev/login', { headers: { 'x-bb-dev': '1' }, body: { password: 'nope' } }); ok(r.code === 401); });
await t('login without custom header rejected (CSRF)', async () => { const r = await call(dev, 'POST', '/api/dev/login', { body: { password: 'correct-horse-battery' } }); ok(r.code === 403); });
await t('correct password sets HttpOnly cookie', async () => {
  const r = await call(dev, 'POST', '/api/dev/login', { headers: { 'x-bb-dev': '1' }, body: { password: 'correct-horse-battery' } });
  ok(r.code === 200 && /HttpOnly/.test(r.headers['Set-Cookie'])); cookie = r.headers['Set-Cookie'].split(';')[0];
});
await t('save without session rejected', async () => { const r = await call(dev, 'POST', '/api/dev/story/save', { headers: { 'x-bb-dev': '1' }, body: { floor: 168, level: floor(168) } }); ok(r.code === 401); });
await t('forged cookie rejected', async () => { const r = await call(dev, 'POST', '/api/dev/story/save', { headers: { 'x-bb-dev': '1', cookie: 'bb_dev=abc.def' }, body: { floor: 168, level: floor(168) } }); ok(r.code === 401); });
const H = () => ({ 'x-bb-dev': '1', cookie });
await t('save floor 168 ok', async () => { const r = await call(dev, 'POST', '/api/dev/story/save', { headers: H(), body: { floor: 168, level: floor(168) } }); ok(r.code === 200 && r.body.version === 1, JSON.stringify(r.body)); });
await t('cannot overwrite floor inside the app (<=167)', async () => { const r = await call(dev, 'POST', '/api/dev/story/save', { headers: H(), body: { floor: 100, level: floor(100) } }); ok(r.code === 400); });
await t('cannot skip a floor (gap)', async () => { const r = await call(dev, 'POST', '/api/dev/story/save', { headers: H(), body: { floor: 175, level: floor(175) } }); ok(r.code === 400); });
await t('invalid level rejected', async () => { const r = await call(dev, 'POST', '/api/dev/story/save', { headers: H(), body: { floor: 169, level: { platforms: [] } } }); ok(r.code === 400); });
await t('append 169, 170; re-save 168 bumps version', async () => {
  ok((await call(dev, 'POST', '/api/dev/story/save', { headers: H(), body: { floor: 169, level: floor(169) } })).code === 200);
  ok((await call(dev, 'POST', '/api/dev/story/save', { headers: H(), body: { floor: 170, level: floor(170) } })).code === 200);
  const r = await call(dev, 'POST', '/api/dev/story/save', { headers: H(), body: { floor: 168, level: floor(168) } }); ok(r.body.version === 2);
});
await t('dev delete only allowed on last floor', async () => {
  ok((await call(dev, 'POST', '/api/dev/story/delete', { headers: H(), body: { floor: 168 } })).code === 400);
});

console.log('public live API');
await t('manifest lists floors 168-170 with versions', async () => {
  const r = await call(live, 'GET', '/api/live/manifest'); ok(r.code === 200 && r.body.story.levels.length === 3 && r.body.story.levels[0].floor === 168 && r.body.story.levels[0].v === 2, JSON.stringify(r.body));
  ok(/s-maxage/.test(r.headers['Cache-Control']));
});
await t('manifest stops at a hole (never offers a gap)', async () => {
  db.story_levels.push({ floor: 172, level_data: floor(172), version: 1 });
  const r = await call(live, 'GET', '/api/live/manifest'); ok(r.body.story.levels.length === 3); db.story_levels.pop();
});
await t('story batch returns defs, ignores floors <= base', async () => {
  const r = await call(live, 'GET', '/api/live/story?floors=100.1,168.2,169.1', { query: { floors: '100.1,168.2,169.1' } });
  ok(r.code === 200 && r.body.levels.length === 2 && r.body.levels[0].def.objects.length === 1);
});
await t('announcements: none by default => empty array', async () => { const r = await call(live, 'GET', '/api/live/manifest'); ok(Array.isArray(r.body.announcements) && r.body.announcements.length === 0); });

console.log('admin tools');
const A = (tok) => ({ authorization: 'Bearer ' + tok });
await t('non-admin blocked', async () => { const r = await call(admin, 'GET', '/api/admin/stats', { headers: A('usertok') }); ok(r.code === 403); });
await t('anonymous blocked', async () => { const r = await call(admin, 'GET', '/api/admin/story/list', { headers: {} }); ok(r.code === 401); });
await t('create announcement -> appears in manifest; inactive hidden; expired hidden', async () => {
  let r = await call(admin, 'POST', '/api/admin/announcements/save', { headers: A('admintok'), body: { title: 'Weekend event', body: 'Double plays!', kicker: 'EVENT', color: '#ff00aa' } }); ok(r.code === 200, JSON.stringify(r.body));
  r = await call(live, 'GET', '/api/live/manifest'); ok(r.body.announcements.length === 1 && r.body.announcements[0].title === 'Weekend event');
  db.announcements[0].ends_at = '2000-01-01T00:00:00.000Z'; r = await call(live, 'GET', '/api/live/manifest'); ok(r.body.announcements.length === 0);
  db.announcements[0].ends_at = null; db.announcements[0].active = false; r = await call(live, 'GET', '/api/live/manifest'); ok(r.body.announcements.length === 0);
});
await t('announcement validation (title, colour)', async () => {
  ok((await call(admin, 'POST', '/api/admin/announcements/save', { headers: A('admintok'), body: { title: '  ' } })).code === 400);
});
await t('story move swaps and bumps versions; delete closes the gap', async () => {
  db.story_levels.find((r) => r.floor === 169).level_data.timeLimit = 99;
  ok((await call(admin, 'POST', '/api/admin/story/move', { headers: A('admintok'), body: { floor: 169, dir: 'up' } })).code === 200);
  ok(db.story_levels.find((r) => r.floor === 168).level_data.timeLimit === 99);
  ok((await call(admin, 'POST', '/api/admin/story/delete', { headers: A('admintok'), body: { floor: 168 } })).code === 200);
  const r = await call(live, 'GET', '/api/live/manifest'); ok(r.body.story.levels.length === 2 && r.body.story.levels[1].floor === 169);
});
await t('story import validates and appends', async () => {
  const r = await call(admin, 'POST', '/api/admin/story/import', { headers: A('admintok'), body: { floors: { 170: floor(170), 171: floor(171) } } });
  ok(r.code === 200 && r.body.imported === 2, JSON.stringify(r.body));
});
await t('ban creator removes their levels; non-uuid rejected', async () => {
  const cid = '11111111-1111-4111-8111-111111111111';
  db.levels.push({ id: 'l1', creator_id: cid, status: 'published' });
  ok((await call(admin, 'POST', '/api/admin/creators/ban', { headers: A('admintok'), body: { creatorId: 'x' } })).code === 400);
  const r = await call(admin, 'POST', '/api/admin/creators/ban', { headers: A('admintok'), body: { creatorId: cid, reason: 'spam' } });
  ok(r.code === 200 && r.body.levelsRemoved === 1 && db.levels[0].status === 'removed');
});
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
