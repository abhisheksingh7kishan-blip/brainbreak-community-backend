// In-memory Supabase fake for the NEW routes (story/live/admin/dev). Test-only.
export const db = { story_levels: [], announcements: [], creator_bans: [], auth_throttle: [], levels: [], profiles: [], creator_stats: [], level_reports: [] };
export const users = {};          // token -> { id, role }
let seq = 1;
const rpcs = {
  story_save: (a) => {
    const max = Math.max(a.p_base, ...db.story_levels.map((r) => r.floor));
    if (a.p_floor <= a.p_base) return { error: { message: `floor ${a.p_floor} is built into the app` } };
    if (a.p_floor > max + 1) return { error: { message: `next free floor is ${max + 1}` } };
    const row = db.story_levels.find((r) => r.floor === a.p_floor);
    if (row) { row.level_data = a.p_data; row.version++; return { data: row.version }; }
    db.story_levels.push({ floor: a.p_floor, level_data: a.p_data, version: 1, updated_at: 'x' }); return { data: 1 };
  },
  story_delete_shift: (a) => {
    const i = db.story_levels.findIndex((r) => r.floor === a.p_floor); if (i < 0) return { error: { message: 'floor not found' } };
    db.story_levels.splice(i, 1); db.story_levels.filter((r) => r.floor > a.p_floor).sort((x, y) => x.floor - y.floor).forEach((r) => { r.floor--; r.version++; }); return { data: null };
  },
  story_swap: (a) => {
    const x = db.story_levels.find((r) => r.floor === a.p_a), y = db.story_levels.find((r) => r.floor === a.p_b);
    if (!x || !y) return { error: { message: 'floor not found' } };
    [x.level_data, y.level_data] = [y.level_data, x.level_data]; x.version++; y.version++; return { data: null };
  },
  admin_ban_creator: (a) => { db.creator_bans.push({ user_id: a.p_creator, reason: a.p_reason }); let n = 0; db.levels.filter((l) => l.creator_id === a.p_creator && l.status === 'published').forEach((l) => { l.status = 'removed'; n++; }); return { data: n }; },
  delete_user_data: (a) => { if (db.profiles.find((x) => x.id === a.p_user && x.role === 'admin')) return { error: { message: 'admin accounts cannot be deleted here' } }; db.deleted = (db.deleted || []).concat(a.p_user); db.levels = db.levels.filter((l) => l.creator_id !== a.p_user); db.profiles = db.profiles.filter((x) => x.id !== a.p_user); return { data: 3 }; },
  admin_remove_level: (a) => { const l = db.levels.find((x) => x.id === a.p_level_id); if (!l) return { error: { message: 'level not found' } }; l.status = 'removed'; return { data: null }; },
};
class Q {
  constructor(t) { this.t = t; this.f = []; this.op = 'select'; this.lim = null; this.ord = []; this.rng = null; this.head = false; }
  select(_c, o) { if (this.op === 'select' || !this.op) this.op = 'select'; if (o && o.head) this.head = true; this.wantCount = !!(o && o.count); return this; }
  insert(r) { this.op = 'insert'; this.row = r; return this; }
  update(r) { this.op = 'update'; this.row = r; return this; }
  upsert(r) { this.op = 'upsert'; this.row = r; return this; }
  delete() { this.op = 'delete'; return this; }
  eq(k, v) { this.f.push((r) => r[k] === v); return this; }
  gt(k, v) { this.f.push((r) => r[k] > v); return this; }
  in(k, vs) { this.f.push((r) => vs.includes(r[k])); return this; }
  ilike() { return this; } or() { return this; }
  order(k, o) { this.ord.push([k, !(o && o.ascending === false)]); return this; }
  limit(n) { this.lim = n; return this; } range(a, b) { this.rng = [a, b]; return this; }
  maybeSingle() { this.one = true; return this; } single() { this.one = true; return this; }
  then(ok, bad) { return Promise.resolve(this.run()).then(ok, bad); }
  run() {
    const rows = db[this.t] || (db[this.t] = []);
    const m = rows.filter((r) => this.f.every((fn) => fn(r)));
    if (this.op === 'insert') { rows.push({ id: 'id' + seq++, ...this.row }); return { data: null, error: null }; }
    if (this.op === 'update') { m.forEach((r) => Object.assign(r, this.row)); return { data: null, error: null }; }
    if (this.op === 'upsert') { const k = this.row.key; const e = rows.find((r) => r.key === k); if (e) Object.assign(e, this.row); else rows.push({ ...this.row }); return { data: null, error: null }; }
    if (this.op === 'delete') { db[this.t] = rows.filter((r) => !m.includes(r)); return { data: null, error: null }; }
    let out = m.slice();
    for (const [k, asc] of [...this.ord].reverse()) out.sort((a, b) => (a[k] > b[k] ? 1 : a[k] < b[k] ? -1 : 0) * (asc ? 1 : -1));
    if (this.rng) out = out.slice(this.rng[0], this.rng[1] + 1);
    if (this.lim != null) out = out.slice(0, this.lim);
    if (this.head) return { data: null, count: m.length, error: null };
    return { data: this.one ? (out[0] || null) : out, error: null };
  }
}
export function createClient(_u, _k, opts) {
  const auth = (opts && opts.global && opts.global.headers && opts.global.headers.Authorization) || '';
  const u = users[auth.replace('Bearer ', '')];
  return {
    from: (t) => new Q(t),
    rpc: async (n, a) => (rpcs[n] ? { data: null, error: null, ...rpcs[n](a || {}) } : { data: null, error: null }),
    auth: { getUser: async () => (u ? { data: { user: { id: u.id } }, error: null } : { data: null, error: { message: 'no' } }) },
  };
}
