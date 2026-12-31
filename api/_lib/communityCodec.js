// /api/_lib/communityCodec.js
// GENERATED COPY of COMMUNITY_CODEC from the game file (it is a pure module by design, so the server
// decodes level data with exactly the code the client encoded it with). Do not edit by hand.
const COMMUNITY_CODEC = (() => {
  'use strict';

  const FORMAT_VERSION = 1;
  const STORAGE_VERSION = 2;
  const PACKAGE_SCHEMA_VERSION = 1;

  // Hard safety caps for DECODING untrusted data (not gameplay limits — the
  // validator enforces those). They only stop pathological payloads.
  const HARD = { objects: 5000, platforms: 5000, rules: 64, depth: 8, coord: 1e7, str: 4000 };

  class CodecError extends Error {
    constructor(code, msg) { super(msg || code); this.name = 'CodecError'; this.code = code; }
  }

  /* ---------------- frozen v1 dictionaries (append-only) ---------------- */
  // Object types = every type the engine registers (registerObjectType), alphabetical at v1.
  const TYPES_V1 = [
    "ambushDrone", "blinkPlatform", "bridge", "ceilingSpike", "chaserSpike", "clonePlatform", "cloudDriftPlatform",
    "coinArmedSpike", "colorTile", "confidencePlatform", "conveyorPlatform", "countedCrumblePlatform", "crumblePlatform",
    "crusher", "dangerousDecoration", "deathPlatform", "delayedAppearPlatform", "delayedPlatform", "door",
    "dormantSpike", "earthquakeZone", "elasticPlatform", "elevatorMultiStop", "escapeSequenceZone", "exit",
    "explodingBarrel", "fakeCheckpoint", "fakeExit", "fakeSafeZone", "fakeSignPlatform", "fakeSpike", "fakeVictory",
    "fallingRock", "fireJet", "floodRoomWater", "floorWave", "gravityFlipLine", "gravityZone", "growShrinkPlatform",
    "hiddenMovingWall", "hiddenSpike", "hingedSwingPlatform", "hunterCeiling", "hunterLaser", "icePlatform",
    "invisiblePlatform", "invisibleTrigger", "jumpArmedSpike", "key", "laserGate", "lock", "magneticPlatform",
    "memoryPlatform", "mirrorEnemy", "movingCheckpoint", "movingExit", "movingWall", "oneWayPlatform", "orbitPlatform",
    "panicRoomZone", "phantomMirrorPlatform", "pistonPlatform", "pistonWall", "plate", "predictionSpike",
    "proximityTrap", "quantumTile", "reverseTrapPlatform", "risingHazard", "rollingBoulder", "rollingPress",
    "rotatingPlatform", "sawBlade", "scissorWall", "shadowBlock", "shiftOnContactPlatform", "smartMemoryPlatform",
    "speedReactivePlatform", "spike", "spikeWheel", "stickyPlatform", "stillnessCollapsePlatform", "swapExit",
    "swingingPendulum", "switch", "symbolTile", "teleport", "teleportBehindTrap", "telescopicBridge", "trapSwitch",
    "trollCollectible", "vanishOnApproach", "wallSpike", "weatherHazard", "weightTrigger", "windZone",
  ];
  // Positional params per type. Only the order matters; NEVER reorder or remove within v1.
  const OBJ_FIELDS_V1 = {
    ambushDrone: ['wakeDist', 'chargeSpeed'],
    blinkPlatform: ['onDuration', 'offDuration'],
    cloudDriftPlatform: ['driftVX'],
    colorTile: ['color'],
    confidencePlatform: ['seq'],
    conveyorPlatform: ['baseSpeed', 'reversesEvery'],
    countedCrumblePlatform: ['surviveCount'],
    crumblePlatform: ['crumbleDelay', 'skin'],
    crusher: ['period', 'downFraction'],
    dangerousDecoration: ['emoji'],
    deathPlatform: ['killMessage'],
    delayedAppearPlatform: ['appearAfter', 'disappearAfter'],
    delayedPlatform: ['delay', 'launchForce'],
    door: ['linkIds'],
    earthquakeZone: ['rockInterval'],
    escapeSequenceZone: ['keyId', 'collapseSpeed'],
    fakeSignPlatform: ['trapIsTrue', 'label', 'crumbleDelay'],
    floodRoomWater: ['riseSpeed', 'riseDist', 'grace'],
    floorWave: ['amplitude', 'waveSpeed', 'phaseOffset'],
    growShrinkPlatform: ['period', 'minScale'],
    hiddenMovingWall: ['baseX', 'baseY', 'axis', 'range', 'speed', 'triggerDist'],
    hingedSwingPlatform: ['swingSpeed', 'swingAmp'],
    hunterCeiling: ['zoneWidth', 'dropDist', 'dropSpeed', 'retractSpeed'],
    hunterLaser: ['turnSpeed', 'beamLength', 'beamWidth'],
    invisibleTrigger: ['effect'],
    key: ['keyId'],
    lock: ['keyId'],
    magneticPlatform: ['pull'],
    mirrorEnemy: ['tracks', 'mirrorDelay'],
    movingCheckpoint: ['axis', 'range', 'speed'],
    movingExit: ['moveAxis', 'moveRange', 'moveSpeed', 'repeatMove'],
    movingWall: ['baseX', 'baseY', 'axis', 'range', 'speed'],
    orbitPlatform: ['orbitSpeed', 'orbitRadius'],
    panicRoomZone: ['closeTime'],
    phantomMirrorPlatform: ['tracks', 'delaySeconds', 'driftRange'],
    pistonWall: ['detectRange', 'travel', 'speed', 'retractSpeed', 'dir'],
    plate: ['linkIds', 'latch'],
    predictionSpike: ['predictRange', 'riseSpeed'],
    proximityTrap: ['mode', 'threshold', 'killMessage'],
    quantumTile: ['dangerChance'],
    reverseTrapPlatform: ['armsId'],
    risingHazard: ['riseSpeed'],
    rollingPress: ['speed', 'dir'],
    rotatingPlatform: ['rotSpeed'],
    scissorWall: ['dir', 'travel', 'closeTime', 'holdTime', 'openTime'],
    shiftOnContactPlatform: ['shiftX', 'shiftY', 'shiftDuration'],
    stillnessCollapsePlatform: ['mode'],
    swapExit: ['swapInterval', 'swapParity'],
    switch: ['linkIds'],
    symbolTile: ['symbol'],
    teleport: ['pairId', 'targetX', 'targetY'],
    teleportBehindTrap: ['behindDist'],
    trapSwitch: ['linkIds', 'armsId'],
    trollCollectible: ['kind', 'disguise', 'disguiseOn'],
    weightTrigger: ['standTime'],
  };
  const ENUMS_V1 = {
    'symbolTile.symbol': ['star', 'triangle', 'square', 'circle', 'moon', 'diamond'],
    'colorTile.color': ['red', 'green', 'purple', 'amber'],
    'movingWall.axis': ['x', 'y'], 'hiddenMovingWall.axis': ['x', 'y'], 'movingCheckpoint.axis': ['x', 'y'],
    'movingExit.moveAxis': ['x', 'y'],
    'trollCollectible.disguise': ['coin', 'key', 'switch'],
    'invisibleTrigger.effect': ['kill', 'alarm', 'toast'],
    'proximityTrap.mode': ['close', 'far'],
    'phantomMirrorPlatform.tracks': ['A', 'B'], 'mirrorEnemy.tracks': ['A', 'B'],
  };
  const BOOLS_V1 = ['fakeSignPlatform.trapIsTrue', 'trollCollectible.disguiseOn', 'movingExit.repeatMove', 'plate.latch'];
  // Fields that point at ANOTHER OBJECT'S id (verified against every `.id ===` lookup in the engine).
  const REF_FIELDS_V1 = { linkIds: 'list', pairId: 'one', armsId: 'one', revealSwitchId: 'one' };
  // Rules (the 14 engine rule types). Params positional, same conventions as objects.
  const RULE_TYPES_V1 = ['visualMeaning', 'symbolMeaning', 'clock', 'sound', 'oddEven', 'controlSwap', 'littleSight',
    'mirror', 'delay', 'moonOverride', 'gravityPulse', 'cameraChaos', 'windGlobal', 'timeWarp'];
  const RULE_FIELDS_V1 = {
    visualMeaning: ['colors'], symbolMeaning: ['symbols'], clock: ['period', 'greenFraction'],
    sound: ['period', 'bellPeriod', 'bellDuration'], oddEven: ['oddSymbols', 'evenSymbols', 'oddColors', 'evenColors'],
    controlSwap: ['everySeconds', 'swapDuration', 'period'], littleSight: ['tier'], mirror: [], delay: ['seconds'],
    moonOverride: ['cancelsDangerFloorWide'], gravityPulse: ['period', 'flipFraction'],
    cameraChaos: ['period', 'flips', 'flipFraction', 'shakesEverySeconds', 'shakeMag', 'shakeDur'],
    windGlobal: ['period', 'gustFraction', 'strength', 'direction'],
    timeWarp: ['period', 'slowMultiplier', 'fastMultiplier', 'fastFraction'],
  };

  const TYPE_INDEX = Object.create(null);
  TYPES_V1.forEach((t, i) => { TYPE_INDEX[t] = i; });
  const RULE_INDEX = Object.create(null);
  RULE_TYPES_V1.forEach((t, i) => { RULE_INDEX[t] = i; });
  const BOOL_SET = new Set(BOOLS_V1);
  const NO_FIELDS = Object.freeze([]);
  const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
  const OBJ_RESERVED = new Set(['id', 'type', 'x', 'y', 'w', 'h']);
  const TOP_KNOWN = new Set(['width', 'height', 'timeLimit', 'exitRequiresBoth', 'spawnA', 'spawnB', 'platforms', 'objects', 'rules']);

  /* ---------------- helpers ---------------- */
  const isNum = n => typeof n === 'number' && Number.isFinite(n);
  // realm-independent "plain object" test (an iframe / vm object is still plain; class instances are not)
  const isPlain = o => {
    if (o === null || typeof o !== 'object' || Array.isArray(o)) return false;
    const p = Object.getPrototypeOf(o);
    return p === null || Object.getPrototypeOf(p) === null;
  };
  const isInt = n => Number.isInteger(n);
  function kindOf(type, field) {
    if (REF_FIELDS_V1[field]) return 'ref';
    const k = type + '.' + field;
    if (ENUMS_V1[k]) return 'enum';
    if (BOOL_SET.has(k)) return 'bool';
    return 'raw';
  }
  function checkKey(k, path) { if (FORBIDDEN_KEYS.has(k)) throw new CodecError('bad-key', 'forbidden key "' + k + '" at ' + path); }

  // Deep-clones a JSON value, rejecting anything JSON.stringify would silently corrupt
  // (NaN/Infinity/undefined-in-array/functions/forbidden keys). undefined-valued object keys are dropped.
  function cleanJson(v, path, depth) {
    depth = depth || 0;
    if (depth > HARD.depth) throw new CodecError('too-deep', 'nesting too deep at ' + path);
    if (v === null || typeof v === 'boolean') return v;
    if (typeof v === 'number') { if (!Number.isFinite(v)) throw new CodecError('nonfinite', 'non-finite number at ' + path); return v; }
    if (typeof v === 'string') { if (v.length > HARD.str) throw new CodecError('too-long', 'string too long at ' + path); return v; }
    if (Array.isArray(v)) return v.map((e, i) => {
      if (e === undefined) throw new CodecError('bad-value', 'undefined in array at ' + path + '[' + i + ']');
      return cleanJson(e, path + '[' + i + ']', depth + 1);
    });
    if (isPlain(v)) {
      const out = {};
      for (const k of Object.keys(v)) {
        checkKey(k, path);
        if (v[k] === undefined) continue;
        out[k] = cleanJson(v[k], path + '.' + k, depth + 1);
      }
      return out;
    }
    throw new CodecError('bad-value', 'unsupported value at ' + path);
  }
  const cloneJson = v => (v !== null && typeof v === 'object') ? JSON.parse(JSON.stringify(v)) : v;
  function needNum(v, path) { if (!isNum(v)) throw new CodecError('nonfinite', 'expected a finite number at ' + path); return v; }
  function needCoord(v, path) {
    needNum(v, path);
    if (Math.abs(v) > HARD.coord) throw new CodecError('range', 'number out of range at ' + path);
    return v;
  }
  function utf8Bytes(str) {
    let n = 0;
    for (let i = 0; i < str.length; i++) {
      const c = str.charCodeAt(i);
      if (c < 0x80) n += 1; else if (c < 0x800) n += 2;
      else if (c >= 0xd800 && c <= 0xdbff) { n += 4; i++; } else n += 3;
    }
    return n;
  }
  function stableStringify(v) {
    if (v === undefined) return 'undefined';
    if (v === null || typeof v !== 'object') return JSON.stringify(v);
    if (Array.isArray(v)) return '[' + v.map(stableStringify).join(',') + ']';
    return '{' + Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + stableStringify(v[k])).join(',') + '}';
  }

  /* ---------------- references ---------------- */
  function encodeRefValue(field, v, refIndex, path) {
    const one = s => { const i = refIndex.get(s); return i === undefined ? s : i; };
    if (REF_FIELDS_V1[field] === 'list') {
      if (!Array.isArray(v) || !v.every(e => typeof e === 'string')) throw new CodecError('bad-ref', 'reference list must be strings at ' + path);
      return v.map(one);
    }
    if (typeof v !== 'string') throw new CodecError('bad-ref', 'reference must be a string at ' + path);
    return one(v);
  }
  function decodeRefValue(field, v, ids, path) {
    const one = e => {
      if (typeof e === 'string') return e;
      if (isInt(e) && e >= 0 && e < ids.length) return ids[e];
      throw new CodecError('bad-ref', 'broken object reference at ' + path);
    };
    if (REF_FIELDS_V1[field] === 'list') {
      if (!Array.isArray(v)) throw new CodecError('bad-ref', 'reference list expected at ' + path);
      return v.map(one);
    }
    return one(v);
  }

  /* ---------------- objects ---------------- */
  function encodeObject(o, refIndex, path) {
    if (!isPlain(o)) throw new CodecError('shape', 'object must be a plain object at ' + path);
    const type = o.type;
    const T = (typeof type === 'string') ? TYPE_INDEX[type] : undefined;
    if (T === undefined) throw new CodecError('unknown-type', 'unknown object type ' + JSON.stringify(type) + ' at ' + path);
    const fields = OBJ_FIELDS_V1[type] || NO_FIELDS;
    let overflow = null;
    const over = (k, v) => { (overflow || (overflow = {}))[k] = v; };
    const tuple = [T, needCoord(o.x, path + '.x'), needCoord(o.y, path + '.y'), null, null];
    for (const k of ['w', 'h']) {
      const v = o[k], slot = k === 'w' ? 3 : 4;
      if (v === undefined) continue;
      if (v === null) { over(k, null); continue; }
      tuple[slot] = needCoord(v, path + '.' + k);
    }
    const inFields = new Set(fields);
    fields.forEach((f, j) => {
      const v = o[f];
      if (v === undefined) { tuple.push(null); return; }
      if (v === null) { tuple.push(null); over(f, null); return; }
      const kind = kindOf(type, f);
      if (kind === 'ref') { tuple.push(encodeRefValue(f, v, refIndex, path + '.' + f)); return; }
      if (kind === 'enum') {
        const ix = ENUMS_V1[type + '.' + f].indexOf(v);
        if (ix >= 0) { tuple.push(ix); return; }
        tuple.push(null); over(f, cleanJson(v, path + '.' + f)); return;
      }
      if (kind === 'bool') {
        if (v === true) { tuple.push(1); return; }
        if (v === false) { tuple.push(0); return; }
        tuple.push(null); over(f, cleanJson(v, path + '.' + f)); return;
      }
      tuple.push(cleanJson(v, path + '.' + f));
    });
    for (const k of Object.keys(o)) {
      if (OBJ_RESERVED.has(k) || inFields.has(k) || k.charAt(0) === '_' || o[k] === undefined) continue;
      checkKey(k, path);
      if (o[k] === null) { over(k, null); continue; }
      over(k, REF_FIELDS_V1[k] ? encodeRefValue(k, o[k], refIndex, path + '.' + k) : cleanJson(o[k], path + '.' + k));
    }
    if (overflow) tuple.push(overflow);
    else while (tuple.length > 3 && tuple[tuple.length - 1] === null) tuple.pop();
    return tuple;
  }

  function decodeObject(t, i, ids, path) {
    if (!Array.isArray(t) || t.length < 3) throw new CodecError('shape', 'object tuple expected at ' + path);
    const T = t[0];
    if (!isInt(T) || T < 0 || T >= TYPES_V1.length) throw new CodecError('unknown-type', 'unknown object type code ' + JSON.stringify(T) + ' at ' + path);
    const type = TYPES_V1[T];
    const fields = OBJ_FIELDS_V1[type] || NO_FIELDS;
    if (t.length > 5 + fields.length + 1) throw new CodecError('shape', 'object tuple too long at ' + path);
    const o = { id: ids[i], type, x: needCoord(t[1], path + '.x'), y: needCoord(t[2], path + '.y') };
    if (t[3] != null) o.w = needCoord(t[3], path + '.w');
    if (t[4] != null) o.h = needCoord(t[4], path + '.h');
    fields.forEach((f, j) => {
      const v = t[5 + j];
      if (v === null || v === undefined) return;
      const kind = kindOf(type, f), p = path + '.' + f;
      if (kind === 'ref') o[f] = decodeRefValue(f, v, ids, p);
      else if (kind === 'enum') {
        const list = ENUMS_V1[type + '.' + f];
        if (!isInt(v) || v < 0 || v >= list.length) throw new CodecError('bad-enum', 'bad enum value at ' + p);
        o[f] = list[v];
      } else if (kind === 'bool') {
        if (v !== 0 && v !== 1) throw new CodecError('bad-bool', 'bad boolean at ' + p);
        o[f] = v === 1;
      } else o[f] = cleanJson(v, p);
    });
    const ov = t[5 + fields.length];
    if (ov !== undefined) {
      if (!isPlain(ov)) throw new CodecError('shape', 'overflow must be an object at ' + path);
      for (const k of Object.keys(ov)) {
        checkKey(k, path);
        if (OBJ_RESERVED.has(k) && k !== 'w' && k !== 'h') throw new CodecError('bad-key', 'reserved key "' + k + '" in overflow at ' + path);
        o[k] = (ov[k] !== null && REF_FIELDS_V1[k]) ? decodeRefValue(k, ov[k], ids, path + '.' + k) : cleanJson(ov[k], path + '.' + k);
      }
    }
    return o;
  }

  /* ---------------- rules ---------------- */
  function encodeRule(r, path) {
    if (!isPlain(r)) throw new CodecError('shape', 'rule must be a plain object at ' + path);
    const R = (typeof r.type === 'string') ? RULE_INDEX[r.type] : undefined;
    if (R === undefined) throw new CodecError('unknown-rule', 'unknown rule type ' + JSON.stringify(r.type) + ' at ' + path);
    const fields = RULE_FIELDS_V1[r.type];
    const tuple = [R];
    let overflow = null;
    const over = (k, v) => { (overflow || (overflow = {}))[k] = v; };
    fields.forEach(f => {
      const v = r[f];
      if (v === undefined) { tuple.push(null); return; }
      if (v === null) { tuple.push(null); over(f, null); return; }
      tuple.push(cleanJson(v, path + '.' + f));
    });
    for (const k of Object.keys(r)) {
      if (k === 'type' || fields.includes(k) || k.charAt(0) === '_' || r[k] === undefined) continue;
      checkKey(k, path);
      over(k, cleanJson(r[k], path + '.' + k));
    }
    if (overflow) tuple.push(overflow);
    else while (tuple.length > 1 && tuple[tuple.length - 1] === null) tuple.pop();
    return tuple;
  }
  function decodeRule(t, path) {
    if (!Array.isArray(t) || t.length < 1) throw new CodecError('shape', 'rule tuple expected at ' + path);
    const R = t[0];
    if (!isInt(R) || R < 0 || R >= RULE_TYPES_V1.length) throw new CodecError('unknown-rule', 'unknown rule code ' + JSON.stringify(R) + ' at ' + path);
    const type = RULE_TYPES_V1[R], fields = RULE_FIELDS_V1[type];
    if (t.length > 1 + fields.length + 1) throw new CodecError('shape', 'rule tuple too long at ' + path);
    const r = { type };
    fields.forEach((f, j) => { const v = t[1 + j]; if (v !== null && v !== undefined) r[f] = cleanJson(v, path + '.' + f); });
    const ov = t[1 + fields.length];
    if (ov !== undefined) {
      if (!isPlain(ov)) throw new CodecError('shape', 'overflow must be an object at ' + path);
      for (const k of Object.keys(ov)) {
        checkKey(k, path);
        if (k === 'type') throw new CodecError('bad-key', 'reserved key in overflow at ' + path);
        r[k] = cleanJson(ov[k], path + '.' + k);
      }
    }
    return r;
  }

  /* ---------------- gameplay ---------------- */
  function encodeGameplay(gp) {
    if (!isPlain(gp)) throw new CodecError('shape', 'gameplay must be an object');
    const w = needCoord(gp.width, 'width'), h = needCoord(gp.height, 'height');
    if (w <= 0 || h <= 0) throw new CodecError('range', 'width/height must be positive');
    const c = { v: FORMAT_VERSION, d: [w, h] };
    if (gp.timeLimit !== undefined && gp.timeLimit !== null) {
      if (!isNum(gp.timeLimit) || gp.timeLimit < 0) throw new CodecError('shape', 'timeLimit must be a non-negative number or null');
      c.t = gp.timeLimit;
    }
    if (gp.exitRequiresBoth === false) c.b = 0;
    else if (gp.exitRequiresBoth !== undefined && gp.exitRequiresBoth !== true) throw new CodecError('shape', 'exitRequiresBoth must be a boolean');
    for (const k of ['spawnA', 'spawnB']) {
      const s = gp[k];
      if (!isPlain(s)) throw new CodecError('shape', k + ' missing');
      const extra = Object.keys(s).filter(z => z !== 'x' && z !== 'y' && s[z] !== undefined);
      if (extra.length) throw new CodecError('shape', k + ' has unsupported fields: ' + extra.join(','));
    }
    c.s = [needCoord(gp.spawnA.x, 'spawnA.x'), needCoord(gp.spawnA.y, 'spawnA.y'), needCoord(gp.spawnB.x, 'spawnB.x'), needCoord(gp.spawnB.y, 'spawnB.y')];

    const plats = gp.platforms === undefined ? [] : gp.platforms;
    if (!Array.isArray(plats)) throw new CodecError('shape', 'platforms must be an array');
    if (plats.length) {
      c.p = plats.map((p, i) => {
        const path = 'platforms[' + i + ']';
        if (!isPlain(p)) throw new CodecError('shape', 'platform must be an object at ' + path);
        const t = [needCoord(p.x, path + '.x'), needCoord(p.y, path + '.y'), needCoord(p.w, path + '.w'), needCoord(p.h, path + '.h')];
        const ex = {};
        let any = false;
        for (const k of Object.keys(p)) {
          if (k === 'x' || k === 'y' || k === 'w' || k === 'h' || k.charAt(0) === '_' || p[k] === undefined) continue;
          checkKey(k, path); ex[k] = cleanJson(p[k], path + '.' + k); any = true;
        }
        if (any) t.push(ex);
        return t;
      });
    }
    const objs = gp.objects === undefined ? [] : gp.objects;
    if (!Array.isArray(objs)) throw new CodecError('shape', 'objects must be an array');
    if (objs.length) {
      // first object carrying an id wins — same as the engine's `.find(o => o.id === ref)`
      const refIndex = new Map();
      objs.forEach((o, i) => { if (isPlain(o) && typeof o.id === 'string' && !refIndex.has(o.id)) refIndex.set(o.id, i); });
      c.o = objs.map((o, i) => encodeObject(o, refIndex, 'objects[' + i + ']'));
    }
    const rules = gp.rules === undefined ? [] : gp.rules;
    if (!Array.isArray(rules)) throw new CodecError('shape', 'rules must be an array');
    if (rules.length) c.r = rules.map((r, i) => encodeRule(r, 'rules[' + i + ']'));
    let ex = null;
    for (const k of Object.keys(gp)) {
      if (TOP_KNOWN.has(k) || k.charAt(0) === '_' || gp[k] === undefined) continue;
      checkKey(k, 'gameplay');
      (ex || (ex = {}))[k] = cleanJson(gp[k], 'gameplay.' + k);
    }
    if (ex) c.x = ex;
    return c;
  }

  const COMPACT_KEYS = new Set(['v', 'd', 't', 'b', 's', 'p', 'o', 'r', 'x']);
  function isCompact(c) { return isPlain(c) && typeof c.v === 'number'; }

  function decodeGameplay(c) {
    if (!isPlain(c)) throw new CodecError('shape', 'compact level must be an object');
    if (c.v !== FORMAT_VERSION) throw new CodecError('unsupported-version', 'unsupported compact level version: ' + JSON.stringify(c.v));
    for (const k of Object.keys(c)) if (!COMPACT_KEYS.has(k)) throw new CodecError('unknown-field', 'unknown compact field "' + k + '"');
    if (!Array.isArray(c.d) || c.d.length !== 2) throw new CodecError('shape', 'd must be [width,height]');
    const width = needCoord(c.d[0], 'd[0]'), height = needCoord(c.d[1], 'd[1]');
    if (width <= 0 || height <= 0) throw new CodecError('range', 'width/height must be positive');
    if (!Array.isArray(c.s) || c.s.length !== 4) throw new CodecError('shape', 's must be [ax,ay,bx,by]');
    const s = c.s.map((n, i) => needCoord(n, 's[' + i + ']'));
    let timeLimit = null;
    if (c.t !== undefined) { needNum(c.t, 't'); if (c.t < 0) throw new CodecError('range', 't must not be negative'); timeLimit = c.t; }
    if (c.b !== undefined && c.b !== 0) throw new CodecError('shape', 'b must be 0 when present');
    const gp = { width, height, timeLimit, exitRequiresBoth: c.b !== 0, spawnA: { x: s[0], y: s[1] }, spawnB: { x: s[2], y: s[3] }, platforms: [], objects: [], rules: [] };
    if (c.p !== undefined) {
      if (!Array.isArray(c.p) || c.p.length > HARD.platforms) throw new CodecError('shape', 'p must be an array (max ' + HARD.platforms + ')');
      gp.platforms = c.p.map((t, i) => {
        const path = 'p[' + i + ']';
        if (!Array.isArray(t) || (t.length !== 4 && t.length !== 5)) throw new CodecError('shape', 'platform tuple expected at ' + path);
        const p = { x: needCoord(t[0], path + '[0]'), y: needCoord(t[1], path + '[1]'), w: needCoord(t[2], path + '[2]'), h: needCoord(t[3], path + '[3]') };
        if (t.length === 5) {
          if (!isPlain(t[4])) throw new CodecError('shape', 'platform extras must be an object at ' + path);
          for (const k of Object.keys(t[4])) {
            checkKey(k, path);
            if (k === 'x' || k === 'y' || k === 'w' || k === 'h') throw new CodecError('bad-key', 'reserved key in platform extras at ' + path);
            p[k] = cleanJson(t[4][k], path + '.' + k);
          }
        }
        return p;
      });
    }
    if (c.o !== undefined) {
      if (!Array.isArray(c.o) || c.o.length > HARD.objects) throw new CodecError('shape', 'o must be an array (max ' + HARD.objects + ')');
      const ids = c.o.map((t, i) => {
        const T = Array.isArray(t) ? t[0] : undefined;
        if (!isInt(T) || T < 0 || T >= TYPES_V1.length) throw new CodecError('unknown-type', 'unknown object type code ' + JSON.stringify(T) + ' at o[' + i + ']');
        return TYPES_V1[T] + '_c' + i;
      });
      gp.objects = c.o.map((t, i) => decodeObject(t, i, ids, 'o[' + i + ']'));
    }
    if (c.r !== undefined) {
      if (!Array.isArray(c.r) || c.r.length > HARD.rules) throw new CodecError('shape', 'r must be an array (max ' + HARD.rules + ')');
      gp.rules = c.r.map((t, i) => decodeRule(t, 'r[' + i + ']'));
    }
    if (c.x !== undefined) {
      if (!isPlain(c.x)) throw new CodecError('shape', 'x must be an object');
      for (const k of Object.keys(c.x)) {
        checkKey(k, 'x');
        if (TOP_KNOWN.has(k)) throw new CodecError('bad-key', 'structural key "' + k + '" in x');
        gp[k] = cleanJson(c.x[k], 'x.' + k);
      }
    }
    return gp;
  }

  // Accepts a compact level OR a legacy normal-format level (old drafts / old server rows).
  // Legacy data is only validated + deep-cloned; it is never rewritten by reading it.
  function decodeAny(data) {
    if (isCompact(data)) return decodeGameplay(data);
    if (isPlain(data) && Array.isArray(data.platforms) && isPlain(data.spawnA)) return cleanJson(data, 'gameplay');
    throw new CodecError('unsupported-format', 'not a recognised Community level');
  }

  /* ---------------- structural validation of a DECODED level (server-safe) ---------------- */
  // Returns {ok, errors[], warnings[]}. Never throws. `limits` are gameplay limits (the
  // hard decode caps above only stop pathological data; these are the real product limits).
  function validateGameplay(gp, limits) {
    const L = Object.assign({ objects: 400, platforms: 400, rules: 32, maxSize: 20000 }, limits || {});
    const errors = [], warnings = [];
    try {
      if (!isPlain(gp)) return { ok: false, errors: ['level is not an object'], warnings };
      if (!isNum(gp.width) || gp.width <= 0 || gp.width > L.maxSize) errors.push('bad width');
      if (!isNum(gp.height) || gp.height <= 0 || gp.height > L.maxSize) errors.push('bad height');
      for (const k of ['spawnA', 'spawnB']) if (!isPlain(gp[k]) || !isNum(gp[k].x) || !isNum(gp[k].y)) errors.push(k + ' missing or invalid');
      if (!Array.isArray(gp.platforms)) errors.push('platforms missing');
      else {
        if (gp.platforms.length > L.platforms) errors.push('too many platforms (' + gp.platforms.length + ')');
        gp.platforms.forEach((p, i) => { if (!isPlain(p) || !['x', 'y', 'w', 'h'].every(k => isNum(p[k])) || p.w < 0 || p.h < 0) errors.push('platform ' + i + ' invalid'); });
      }
      const objs = Array.isArray(gp.objects) ? gp.objects : (errors.push('objects missing'), []);
      if (objs.length > L.objects) errors.push('too many objects (' + objs.length + ')');
      const idSet = new Set();
      objs.forEach(o => { if (isPlain(o) && typeof o.id === 'string') idSet.add(o.id); });
      objs.forEach((o, i) => {
        if (!isPlain(o)) { errors.push('object ' + i + ' invalid'); return; }
        if (typeof o.type !== 'string' || TYPE_INDEX[o.type] === undefined) errors.push('object ' + i + ' has unknown type');
        if (!isNum(o.x) || !isNum(o.y)) errors.push('object ' + i + ' has invalid position');
        for (const k of ['w', 'h']) if (o[k] != null && (!isNum(o[k]) || o[k] < 0)) errors.push('object ' + i + ' has invalid ' + k);
        for (const f of Object.keys(REF_FIELDS_V1)) {
          if (o[f] == null) continue;
          const list = Array.isArray(o[f]) ? o[f] : [o[f]];
          list.forEach(r => { if (typeof r !== 'string') errors.push('object ' + i + ' has invalid ' + f); else if (r !== '' && !idSet.has(r)) warnings.push('object ' + i + ' ' + f + ' points at a missing object'); });
        }
      });
      const rules = Array.isArray(gp.rules) ? gp.rules : [];
      if (rules.length > L.rules) errors.push('too many rules');
      rules.forEach((r, i) => { if (!isPlain(r) || RULE_INDEX[r.type] === undefined) errors.push('rule ' + i + ' has unknown type'); });
      if (gp.timeLimit != null && (!isNum(gp.timeLimit) || gp.timeLimit < 0)) errors.push('bad timeLimit');
    } catch (e) { errors.push('validation crashed: ' + e.message); }
    return { ok: errors.length === 0, errors, warnings };
  }

  /* ---------------- equivalence (independent of the encoder) ---------------- */
  // Canonical, id-free description of a level: object ids are replaced by index relationships.
  // decode(encode(x)) must give describe() equal to describe(x).
  function describeGameplay(gp) {
    const objs = Array.isArray(gp.objects) ? gp.objects : [];
    const first = new Map();
    objs.forEach((o, i) => { if (typeof o.id === 'string' && !first.has(o.id)) first.set(o.id, i); });
    const refOf = s => (first.has(s) ? '#' + first.get(s) : '$' + s);
    const strip = (o, isObj) => {
      const out = {};
      for (const k of Object.keys(o)) {
        if (o[k] === undefined || k.charAt(0) === '_' || (isObj && k === 'id')) continue;
        if (isObj && REF_FIELDS_V1[k] && o[k] !== null) out[k] = Array.isArray(o[k]) ? o[k].map(refOf) : refOf(o[k]);
        else out[k] = o[k];
      }
      return out;
    };
    const top = {};
    for (const k of Object.keys(gp)) if (!TOP_KNOWN.has(k) && k.charAt(0) !== '_' && gp[k] !== undefined) top[k] = gp[k];
    return stableStringify({
      width: gp.width, height: gp.height,
      timeLimit: (gp.timeLimit === undefined || gp.timeLimit === null) ? null : gp.timeLimit,
      exitRequiresBoth: gp.exitRequiresBoth !== false,
      spawnA: gp.spawnA, spawnB: gp.spawnB,
      platforms: (gp.platforms || []).map(p => strip(p, false)),
      objects: objs.map(o => strip(o, true)),
      rules: (gp.rules || []).map(r => strip(r, false)),
      extra: top,
    });
  }
  const equivalentGameplay = (a, b) => describeGameplay(a) === describeGameplay(b);

  /* ---------------- stored envelope (localStorage draft) sv:2 ---------------- */
  // Sub-objects are stored as small arrays and omitted when they hold their defaults. Anything
  // unexpected (extra keys, odd types) falls back to verbatim storage under x.<name>.
  const SECTION_DEFAULTS = {
    creator: () => ({ name: 'Player', avatar: null }),
    presentation: () => ({ thumbnail: null, theme: 'default' }),
    status: () => ({ draft: true, published: false, archived: false }),
    versions: () => ({ publishedVersion: 0, draftVersion: 1, nextVersion: 1 }),
    testing: () => ({ creatorCleared: false, lastTestedAt: null }),
    stats: () => ({ plays: 0, likes: 0, favorites: 0 }),
  };
  const PKG_KNOWN = new Set(['schemaVersion', 'level', 'creator', 'presentation', 'status', 'versions', 'testing', 'stats', 'timestamps']);
  const hasOnly = (o, keys) => isPlain(o) && Object.keys(o).every(k => keys.includes(k) || o[k] === undefined);
  const intOrNull = n => n === null || (isNum(n));

  function encodePackage(pkg) {
    if (!isPlain(pkg) || pkg.schemaVersion !== PACKAGE_SCHEMA_VERSION || !isPlain(pkg.level)) throw new CodecError('shape', 'not a Community package');
    const L = pkg.level;
    if (typeof L.id !== 'string' || !L.id) throw new CodecError('shape', 'level id missing');
    if (typeof L.name !== 'string') throw new CodecError('shape', 'level name missing');
    const st = { sv: STORAGE_VERSION, i: L.id, n: L.name, g: encodeGameplay(L.gameplay) };
    if (L.description) { if (typeof L.description !== 'string') throw new CodecError('shape', 'description must be text'); st.d = L.description; }
    const lx = {};
    for (const k of Object.keys(L)) if (!['id', 'name', 'description', 'gameplay'].includes(k) && L[k] !== undefined) { checkKey(k, 'level'); lx[k] = cleanJson(L[k], 'level.' + k); }
    if (Object.keys(lx).length) st.lx = lx;
    const x = {};
    const verbatim = (name) => { x[name] = cleanJson(pkg[name], name); };
    // creator
    { const c = pkg.creator;
      if (c === undefined) { /* absent */ }
      else if (hasOnly(c, ['name', 'avatar']) && typeof c.name === 'string' && (c.avatar == null || typeof c.avatar === 'string')) {
        if (c.name !== 'Player') st.c = c.name;
        if (c.avatar != null) st.a = c.avatar;
      } else verbatim('creator'); }
    // presentation
    { const p = pkg.presentation;
      if (p === undefined) { }
      else if (hasOnly(p, ['thumbnail', 'theme']) && (p.thumbnail == null || typeof p.thumbnail === 'string') && (p.theme == null || typeof p.theme === 'string')) {
        const th = p.theme === undefined ? 'default' : p.theme, tn = p.thumbnail === undefined ? null : p.thumbnail;
        if (th !== 'default' || tn !== null) st.pr = [tn, th];
      } else verbatim('presentation'); }
    // status  (bitmask draft=1 published=2 archived=4; default = draft only = 1)
    { const s = pkg.status;
      if (s === undefined) { }
      else if (hasOnly(s, ['draft', 'published', 'archived']) && ['draft', 'published', 'archived'].every(k => typeof s[k] === 'boolean')) {
        const m = (s.draft ? 1 : 0) | (s.published ? 2 : 0) | (s.archived ? 4 : 0);
        if (m !== 1) st.s = m;
      } else verbatim('status'); }
    // versions
    { const v = pkg.versions;
      if (v === undefined) { }
      else if (hasOnly(v, ['publishedVersion', 'draftVersion', 'nextVersion']) && ['publishedVersion', 'draftVersion', 'nextVersion'].every(k => isInt(v[k]))) {
        if (v.publishedVersion !== 0 || v.draftVersion !== 1 || v.nextVersion !== 1) st.vr = [v.publishedVersion, v.draftVersion, v.nextVersion];
      } else verbatim('versions'); }
    // testing
    { const t = pkg.testing;
      if (t === undefined) { }
      else if (hasOnly(t, ['creatorCleared', 'lastTestedAt']) && typeof t.creatorCleared === 'boolean' && intOrNull(t.lastTestedAt === undefined ? null : t.lastTestedAt)) {
        if (t.creatorCleared || (t.lastTestedAt != null)) st.tc = [t.creatorCleared ? 1 : 0, t.lastTestedAt == null ? null : t.lastTestedAt];
      } else verbatim('testing'); }
    // stats
    { const t = pkg.stats;
      if (t === undefined) { }
      else if (hasOnly(t, ['plays', 'likes', 'favorites']) && ['plays', 'likes', 'favorites'].every(k => isNum(t[k]))) {
        if (t.plays || t.likes || t.favorites) st.st = [t.plays, t.likes, t.favorites];
      } else verbatim('stats'); }
    // timestamps (always present)
    { const t = pkg.timestamps;
      if (hasOnly(t, ['createdAt', 'updatedAt', 'publishedAt']) && isNum(t.createdAt) && isNum(t.updatedAt) && intOrNull(t.publishedAt === undefined ? null : t.publishedAt)) {
        st.ts = [t.createdAt, t.updatedAt, t.publishedAt == null ? null : t.publishedAt];
      } else if (t !== undefined) verbatim('timestamps'); }
    for (const k of Object.keys(pkg)) if (!PKG_KNOWN.has(k) && pkg[k] !== undefined) { checkKey(k, 'package'); x[k] = cleanJson(pkg[k], k); }
    if (Object.keys(x).length) st.x = x;
    return st;
  }

  function decodePackage(st) {
    if (!isPlain(st)) throw new CodecError('shape', 'stored level must be an object');
    if (st.sv !== STORAGE_VERSION) throw new CodecError('unsupported-version', 'unsupported stored level version: ' + JSON.stringify(st.sv));
    if (typeof st.i !== 'string' || !st.i) throw new CodecError('shape', 'stored level id missing');
    if (typeof st.n !== 'string') throw new CodecError('shape', 'stored level name missing');
    const level = { id: st.i, name: st.n, description: typeof st.d === 'string' ? st.d : '', gameplay: decodeGameplay(st.g) };
    if (st.lx !== undefined) { if (!isPlain(st.lx)) throw new CodecError('shape', 'lx must be an object'); for (const k of Object.keys(st.lx)) { checkKey(k, 'lx'); if (k in level) throw new CodecError('bad-key', 'reserved key in lx'); level[k] = cleanJson(st.lx[k], 'lx.' + k); } }
    const pkg = { schemaVersion: PACKAGE_SCHEMA_VERSION, level };
    pkg.creator = { name: 'Player', avatar: null };
    if (st.c !== undefined) { if (typeof st.c !== 'string') throw new CodecError('shape', 'c must be text'); pkg.creator.name = st.c; }
    if (st.a !== undefined) { if (typeof st.a !== 'string') throw new CodecError('shape', 'a must be text'); pkg.creator.avatar = st.a; }
    pkg.presentation = { thumbnail: null, theme: 'default' };
    if (st.pr !== undefined) { if (!Array.isArray(st.pr) || st.pr.length !== 2) throw new CodecError('shape', 'pr invalid'); pkg.presentation = { thumbnail: st.pr[0], theme: st.pr[1] }; }
    pkg.status = { draft: true, published: false, archived: false };
    if (st.s !== undefined) { if (!isInt(st.s) || st.s < 0 || st.s > 7) throw new CodecError('shape', 's invalid'); pkg.status = { draft: !!(st.s & 1), published: !!(st.s & 2), archived: !!(st.s & 4) }; }
    pkg.versions = { publishedVersion: 0, draftVersion: 1, nextVersion: 1 };
    if (st.vr !== undefined) { if (!Array.isArray(st.vr) || st.vr.length !== 3 || !st.vr.every(isInt)) throw new CodecError('shape', 'vr invalid'); pkg.versions = { publishedVersion: st.vr[0], draftVersion: st.vr[1], nextVersion: st.vr[2] }; }
    pkg.testing = { creatorCleared: false, lastTestedAt: null };
    if (st.tc !== undefined) { if (!Array.isArray(st.tc) || st.tc.length !== 2) throw new CodecError('shape', 'tc invalid'); pkg.testing = { creatorCleared: st.tc[0] === 1, lastTestedAt: st.tc[1] }; }
    pkg.stats = { plays: 0, likes: 0, favorites: 0 };
    if (st.st !== undefined) { if (!Array.isArray(st.st) || st.st.length !== 3 || !st.st.every(isNum)) throw new CodecError('shape', 'st invalid'); pkg.stats = { plays: st.st[0], likes: st.st[1], favorites: st.st[2] }; }
    if (!Array.isArray(st.ts) || st.ts.length !== 3 || !isNum(st.ts[0]) || !isNum(st.ts[1]) || !intOrNull(st.ts[2])) throw new CodecError('shape', 'timestamps missing');
    pkg.timestamps = { createdAt: st.ts[0], updatedAt: st.ts[1], publishedAt: st.ts[2] };
    if (st.x !== undefined) {
      if (!isPlain(st.x)) throw new CodecError('shape', 'x must be an object');
      for (const k of Object.keys(st.x)) { checkKey(k, 'x'); if (k === 'schemaVersion' || k === 'level') throw new CodecError('bad-key', 'reserved key in x'); pkg[k] = cleanJson(st.x[k], 'x.' + k); }
    }
    const ALLOWED = new Set(['sv', 'i', 'n', 'd', 'g', 'lx', 'c', 'a', 'pr', 's', 'vr', 'tc', 'st', 'ts', 'x']);
    for (const k of Object.keys(st)) if (!ALLOWED.has(k)) throw new CodecError('unknown-field', 'unknown stored field "' + k + '"');
    return pkg;
  }
  const isStoredEnvelope = st => isPlain(st) && typeof st.sv === 'number';

  /* ---------------- measurement / dev helpers ---------------- */
  function measureLevelSize(gp) {
    const originalBytes = utf8Bytes(JSON.stringify(gp));
    const compactBytes = utf8Bytes(JSON.stringify(encodeGameplay(gp)));
    return { originalBytes, compactBytes, savedBytes: originalBytes - compactBytes,
      reductionPercent: originalBytes ? Math.round(1000 * (originalBytes - compactBytes) / originalBytes) / 10 : 0 };
  }
  // Developer console helper — never wired to any player UI.
  function debugView(gp) {
    const compact = encodeGameplay(gp);
    return { normal: JSON.stringify(gp, null, 1), compact: JSON.stringify(compact), decoded: JSON.stringify(decodeGameplay(compact), null, 1) };
  }

  return {
    FORMAT_VERSION, STORAGE_VERSION, PACKAGE_SCHEMA_VERSION, CodecError,
    TYPES_V1, OBJ_FIELDS_V1, ENUMS_V1, BOOLS_V1, REF_FIELDS_V1, RULE_TYPES_V1, RULE_FIELDS_V1, HARD,
    encodeGameplay, decodeGameplay, decodeAny, isCompact, validateGameplay,
    encodePackage, decodePackage, isStoredEnvelope,
    describeGameplay, equivalentGameplay, measureLevelSize, debugView, utf8Bytes,
    // aliases matching the requested public names
    encodeCommunityLevel: encodeGameplay, decodeCommunityLevel: decodeGameplay,
    validateCommunityCompactData: c => { try { decodeGameplay(c); return { ok: true }; } catch (e) { return { ok: false, code: e.code || 'error', error: e.message }; } },
    validateCommunityGameplayData: validateGameplay,
    measureCommunityLevelSize: measureLevelSize,
  };
})();
export { COMMUNITY_CODEC };
