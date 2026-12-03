// Cutscene model: what a cutscene is, and what it looks like at any moment.
//
// A cutscene is only data: a camera path, token paths, and things that start at a time (effects, lines, titles,
// sounds, beats). Recording writes into it, the window edits it, presenting reads it. All three need the same answer
// to "where is the camera at 3.2 seconds?", so that answer lives here once, with no Foundry, PIXI or DOM in sight.
//
// Keys are sorted on every call. A cutscene has a handful of them and the editor may append out of order, so sorting
// is cheaper than keeping the lists in order everywhere else.

const ID_CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789';

export function newCutscene(name) {
  let id = '';
  for (let i = 0; i < 16; i++) id += ID_CHARS[Math.floor(Math.random() * ID_CHARS.length)];
  return { id, name, length: 16, keepEnd: false, camera: [], beats: [], tokens: {}, effects: [], lines: [], titles: [], sounds: [] };
}

const byTime = (list) => [...list].sort((a, b) => a.t - b.t);
// Hand-placed keys glide in and out; keys from one recorded take are already a real path, so they stay linear.
const smooth = (u) => u * u * (3 - 2 * u);
const sameTake = (a, b) => a.take != null && a.take === b.take;
const span = (a, b) => (b.t - a.t) || 1;
// Token keys at the same time: a hidden one comes before a visible one, so the pair is a reveal at that time (a take
// that starts at 0 on a hidden token puts its hidden key and its first sample both at 0), and the visible one is in
// force at it.
const tokenKeys = (list) => [...list].sort((a, b) => a.t - b.t || (b.hidden ? 1 : 0) - (a.hidden ? 1 : 0));

export function cameraAt(cs, t) {
  const k = byTime(cs.camera || []);
  if (!k.length) return null;
  const pose = (key) => ({ x: key.x, y: key.y, scale: key.scale });
  if (t <= k[0].t) return pose(k[0]);
  for (let i = 0; i < k.length - 1; i++) {
    const a = k[i];
    const b = k[i + 1];
    if (t > b.t) continue;
    let u = (t - a.t) / span(a, b);
    if (!sameTake(a, b)) u = smooth(u);
    return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, scale: a.scale + (b.scale - a.scale) * u };
  }
  return pose(k[k.length - 1]);
}

// A hidden token shows up at its next key: it is invisible until this long before that key, then fades in to it.
export const REVEAL_FADE_S = 0.4;

export function tokenAt(cs, tokenId, t) {
  const list = cs.tokens?.[tokenId];
  if (!list?.length) return null;
  const k = tokenKeys(list);
  const rest = (key) => ({ x: key.x, y: key.y, alpha: key.hidden ? 0 : 1 });
  if (t < k[0].t) return rest(k[0]);
  for (let i = 0; i < k.length - 1; i++) {
    const a = k[i];
    const b = k[i + 1];
    if (t > b.t) continue;
    const u = (t - a.t) / span(a, b);
    let alpha = 1;
    if (a.hidden) {
      const fade = Math.min(REVEAL_FADE_S, span(a, b));
      alpha = b.hidden ? 0 : Math.max(0, Math.min(1, 1 - (b.t - t) / fade));
    }
    return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, alpha };
  }
  return rest(k[k.length - 1]);
}

const inWindow = (item, t) => t >= item.t && t < item.t + item.d;
export const lineAt = (cs, t) => (cs.lines || []).find((l) => inWindow(l, t)) ?? null;
export const titleAt = (cs, t) => (cs.titles || []).find((l) => inWindow(l, t)) ?? null;

// Playback calls these once per frame with last frame's time and this frame's, so each thing fires exactly once.
export const startsBetween = (list, t0, t1) => (list || []).filter((i) => i.t > t0 && i.t <= t1);
export const beatBetween = (cs, t0, t1) => byTime(cs.beats || []).find((b) => b.t > t0 && b.t <= t1) ?? null;

export function appearsBetween(cs, t0, t1) {
  const out = [];
  for (const [id, list] of Object.entries(cs.tokens || {})) {
    const k = tokenKeys(list);
    for (let i = 1; i < k.length; i++) {
      if (k[i - 1].hidden && !k[i].hidden && k[i].t > t0 && k[i].t <= t1) { out.push(id); break; }
    }
  }
  return out;
}

// Every screen derives the time from the same server clock, so they agree without sending ticks around.
export const clockAt = (state, serverNow) => (state.held ? state.from : state.from + (serverNow - state.startedAt) / 1000);

// ---- Takes: recording writes samples into the same key lists the hand-placed keys live in ----
//
// A take is one pass of recording. Its samples carry the take number, so they can be slid, deleted or kept apart from
// the hand keys and from other takes. Recording over time that already has keys replaces them, but only inside the
// stretch this take actually covers.

export function takeStart(cs) {
  let top = 0;
  const scan = (list) => { for (const k of list || []) if (k.take != null && k.take > top) top = k.take; };
  scan(cs.camera);
  for (const list of Object.values(cs.tokens || {})) scan(list);
  return { take: top + 1, cameraFrom: null, tokenFrom: {} };
}

const growTo = (cs, t) => { if (t > cs.length - 0.5) cs.length = Math.ceil(t + 2); };
const overwritten = (k, rec, from, t) => k.take !== rec.take && k.t > from && k.t <= t;

export function recordCamera(cs, rec, t, pose) {
  if (rec.cameraFrom == null) rec.cameraFrom = t;
  cs.camera = (cs.camera || []).filter((k) => !overwritten(k, rec, rec.cameraFrom, t));
  cs.camera.push({ t, x: pose.x, y: pose.y, scale: pose.scale, take: rec.take });
  growTo(cs, t);
}

// `startsHidden`: the token was hidden on the map when the take started. Unless the track already has keys before this
// take, it then gets a hidden key at 0 at the first sample's spot, so it shows up (fades in) at that first sample.
export function recordToken(cs, rec, tokenId, t, pos, { startsHidden = false } = {}) {
  const first = rec.tokenFrom[tokenId] == null;
  if (first) rec.tokenFrom[tokenId] = t;
  const from = rec.tokenFrom[tokenId];
  if (first && startsHidden && !(cs.tokens?.[tokenId] || []).some((k) => k.t < t)) {
    cs.tokens ||= {};
    (cs.tokens[tokenId] ||= []).push({ t: 0, x: pos.x, y: pos.y, hidden: true });
  }
  // A reveal (hidden key, then a visible one) swallowed by the overwrite needs no extra key: the hidden key stays and
  // the samples carry no `hidden`, so the first sample of this take is the visible one the token fades in towards.
  cs.tokens ||= {};
  cs.tokens[tokenId] = (cs.tokens[tokenId] || []).filter((k) => !overwritten(k, rec, from, t));
  cs.tokens[tokenId].push({ t, x: pos.x, y: pos.y, take: rec.take });
  growTo(cs, t);
}

export const takeEnd = (cs, rec) => ({ camera: rec.cameraFrom != null, tokens: Object.keys(rec.tokenFrom) });

export function takesOf(keys) {
  const by = new Map();
  for (const k of keys || []) {
    if (k.take == null) continue;
    const e = by.get(k.take) || { take: k.take, t0: k.t, t1: k.t, count: 0 };
    e.t0 = Math.min(e.t0, k.t);
    e.t1 = Math.max(e.t1, k.t);
    e.count++;
    by.set(k.take, e);
  }
  return [...by.values()].sort((a, b) => a.take - b.take);
}

const trackOf = (cs, track) => (track === 'camera' ? cs.camera : cs.tokens?.[track]) || [];

export function slideTake(cs, track, take, dt) {
  const own = trackOf(cs, track).filter((k) => k.take === take);
  if (!own.length) return;
  const d = Math.max(dt, -Math.min(...own.map((k) => k.t)));
  for (const k of own) k.t += d;
}

export function deleteTake(cs, track, take) {
  const rest = trackOf(cs, track).filter((k) => k.take !== take);
  if (track === 'camera') cs.camera = rest;
  else if (rest.length) cs.tokens[track] = rest;
  else if (cs.tokens) delete cs.tokens[track];
}

// ---- Storage: a recorded take is hundreds of samples, so it is stored as bare number rows ----

const r2 = (n) => Math.round(n * 100) / 100;
const r3 = (n) => Math.round(n * 1000) / 1000;
const r0 = Math.round;

function packKeys(list, row, round) {
  const k = byTime(list || []);
  const hand = k.filter((x) => x.take == null).map(round);
  const takes = takesOf(k).map(({ take }) => ({ take, s: k.filter((x) => x.take === take).map(row) }));
  return [...hand, ...takes];
}

const roundHandCamera = (k) => ({ ...k, t: r2(k.t), x: r0(k.x), y: r0(k.y), scale: r3(k.scale) });
const roundHandToken = (k) => ({ ...k, t: r2(k.t), x: r0(k.x), y: r0(k.y) });

export function packCutscene(cs) {
  const tokens = {};
  for (const [id, list] of Object.entries(cs.tokens || {})) {
    tokens[id] = packKeys(list, (k) => [r2(k.t), r0(k.x), r0(k.y)], roundHandToken);
  }
  return {
    ...cs,
    camera: packKeys(cs.camera, (k) => [r2(k.t), r0(k.x), r0(k.y), r3(k.scale)], roundHandCamera),
    tokens,
  };
}

const arr = (v) => (Array.isArray(v) ? v : []);
const finite = (o, fields) => fields.every((f) => Number.isFinite(o[f]));

// Things that start at a time: only objects with a finite t (and a finite d where the kind has one, or where one is
// given) are kept. Playback reads these every frame inside the canvas ticker, where one throw would stop the canvas.
const timed = (list, needD) => arr(list).filter((i) => i && typeof i === 'object' && Number.isFinite(i.t)
  && (needD ? Number.isFinite(i.d) : i.d === undefined || Number.isFinite(i.d)));

function unpackKeys(list, make, fields) {
  const out = [];
  for (const e of arr(list)) {
    if (!e || typeof e !== 'object') continue;
    if (Array.isArray(e.s)) {
      for (const row of e.s) {
        if (!Array.isArray(row)) continue;
        const key = make(row);
        if (finite(key, fields)) out.push({ ...key, take: e.take });
      }
    } else {
      if (finite(e, fields)) out.push({ ...e });
    }
  }
  return out.sort((a, b) => a.t - b.t);
}

export function unpackCutscene(stored, liveTokenIds) {
  const s = stored && typeof stored === 'object' ? stored : {};
  const tokens = {};
  const src = s.tokens && typeof s.tokens === 'object' && !Array.isArray(s.tokens) ? s.tokens : {};
  for (const [id, list] of Object.entries(src)) {
    if (liveTokenIds && !liveTokenIds.has(id)) continue;
    tokens[id] = unpackKeys(list, ([t, x, y]) => ({ t, x, y }), ['t', 'x', 'y']);
  }
  return {
    ...s,
    id: typeof s.id === 'string' ? s.id : '',
    name: typeof s.name === 'string' ? s.name : '',
    length: s.length > 0 && Number.isFinite(s.length) ? s.length : 16,
    keepEnd: !!s.keepEnd,
    camera: unpackKeys(s.camera, ([t, x, y, scale]) => ({ t, x, y, scale }), ['t', 'x', 'y', 'scale']),
    beats: timed(s.beats, false),
    tokens,
    effects: timed(s.effects, false),
    lines: timed(s.lines, true),
    titles: timed(s.titles, true),
    sounds: timed(s.sounds, false),
  };
}

// ---- Quiet saves: the director writing its own flag is not a map edit ----
//
// The note every cutscene write is stamped with (hand Foundry a fresh one: it writes into options objects), and the
// reader quiet-writes.mjs asks: true when the note is there AND the only change is under flags.animater.cutscenes, so
// the map's rebuilds skip it. Anything else riding along in the same update is a real edit. Pure.
export const CUTSCENE_MARK = 'cutscenes';
export const cutsceneNote = () => ({ animater: { [CUTSCENE_MARK]: true } });
const CUTSCENE_OWN = new Set(['cutscenes', '-=cutscenes']);

export function cutsceneOnlySave(changes, options) {
  if (options?.animater?.[CUTSCENE_MARK] !== true) return false;
  const keys = Object.keys(changes ?? {}).filter((k) => k !== '_id' && k !== '_stats');
  if (!keys.length) return false;
  if (keys.length === 1 && keys[0] === 'flags') {
    const scopes = Object.keys(changes.flags ?? {});
    if (scopes.length !== 1 || scopes[0] !== 'animater') return false;
    const own = Object.keys(changes.flags.animater ?? {});
    return own.length > 0 && own.every((k) => CUTSCENE_OWN.has(k));
  }
  return keys.every((k) => k.startsWith('flags.animater.') && CUTSCENE_OWN.has(k.slice('flags.animater.'.length).split('.')[0]));
}
