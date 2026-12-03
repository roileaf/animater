// Cutscene model: what a cutscene is, and what it looks like at any moment.
//
// A cutscene is stored as shots (see below). They compile into a timeline: a camera path, token paths, and things
// that start at a time (effects, lines, titles, sounds, beats). The window edits the shots, presenting reads the timeline. All three need the same answer
// to "where is the camera at 3.2 seconds?", so that answer lives here once, with no Foundry, PIXI or DOM in sight.
//
// Keys are sorted on every call. A cutscene has a handful of them and the editor may append out of order, so sorting
// is cheaper than keeping the lists in order everywhere else.

const ID_CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789';

export function newCutscene(name) {
  let id = '';
  for (let i = 0; i < 16; i++) id += ID_CHARS[Math.floor(Math.random() * ID_CHARS.length)];
  return { id, name, keepEnd: false, shots: [] };
}

const byTime = (list) => [...list].sort((a, b) => a.t - b.t);
// Keys glide in and out.
const smooth = (u) => u * u * (3 - 2 * u);
const span = (a, b) => (b.t - a.t) || 1;
// Token keys at the same time: a hidden one comes before a visible one, so the pair is a reveal at that time, and the
// visible one is in force at it.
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
    const u = smooth((t - a.t) / span(a, b));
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

// ---- Shots: what the director edits. They compile into the timeline above, which is all playback ever reads ----

export const DRIFT = { none: 1, in: 1.18, out: 0.85 };
const ENTERS = ['cut', 'glide'];
const WHENS = ['start', 'middle', 'end'];
const MIN_DUR = 0.5;

export const newShot = (cam) => ({
  cam: { ...cam }, enter: 'glide', glide: 1.5, dur: 3, drift: 'none',
  moves: {}, show: {}, title: '', who: '', line: '', sound: null, fx: [], wait: false,
});

// The pose at u (0..1) through a shot: the zoom drifts from the framing's scale to scale x DRIFT.
export const driftPose = (shot, u) => ({
  x: shot.cam.x,
  y: shot.cam.y,
  scale: shot.cam.scale * (1 + ((DRIFT[shot.drift] ?? 1) - 1) * u),
});

export function shotStarts(shots) {
  let s = 0;
  return (shots || []).map((sh) => { const at = s; s += sh.dur; return at; });
}

export const shotsLength = (shots) => (shots || []).reduce((n, sh) => n + sh.dur, 0);

// Walks every named token through the shots. `start` is { tokenId: {x, y, hidden} } (document positions now); ids
// missing from it are skipped. Returns each token's keys and where each stood, and whether hidden, after every shot.
function walkTokens(shots, start) {
  const starts = shotStarts(shots);
  const named = new Set();
  for (const sh of shots) for (const id of [...Object.keys(sh.moves || {}), ...Object.keys(sh.show || {})]) named.add(id);
  const ids = [...named].filter((id) => start?.[id]);
  const cur = {};
  const tracks = {};
  for (const id of ids) {
    cur[id] = { x: start[id].x, y: start[id].y, hidden: !!start[id].hidden };
    tracks[id] = [];
  }
  // A key at the same time as the last one replaces it (the end of one shot is the start of the next).
  const put = (list, t, p, hidden) => {
    const key = hidden ? { t, x: p.x, y: p.y, hidden: true } : { t, x: p.x, y: p.y };
    if (list.length && list[list.length - 1].t === t) list[list.length - 1] = key;
    else list.push(key);
  };
  const ends = [];
  shots.forEach((sh, i) => {
    const s = starts[i];
    const e = s + sh.dur;
    for (const id of ids) {
      const c = cur[id];
      const list = tracks[id];
      const show = sh.show?.[id];
      const target = sh.moves?.[id];
      const from = { x: c.x, y: c.y };
      const to = target ? { x: target.x, y: target.y } : from;
      if (i === 0 && show === false) c.hidden = true;
      if (show === true && c.hidden) {
        put(list, s, from, true);
        put(list, Math.min(s + REVEAL_FADE_S, e), from, false);
        c.hidden = false;
        put(list, e, to, false);
      } else if (show === false && i > 0 && !c.hidden) {
        c.hidden = true;
        put(list, s, from, true);
        put(list, e, to, true);
      } else {
        put(list, s, from, c.hidden);
        put(list, e, to, c.hidden);
      }
      c.x = to.x;
      c.y = to.y;
    }
    ends.push(Object.fromEntries(ids.map((id) => [id, { x: cur[id].x, y: cur[id].y, hidden: cur[id].hidden }])));
  });
  const initial = Object.fromEntries(ids.map((id) => [id, { x: start[id].x, y: start[id].y, hidden: !!start[id].hidden }]));
  return { starts, tracks, ends, initial };
}

const WAIT_LEAD_S = 0.01;

export function compileShots(cs, start) {
  const shots = cs.shots || [];
  const { starts, tracks } = walkTokens(shots, start);
  const camera = [];
  const beats = [];
  const effects = [];
  const lines = [];
  const titles = [];
  const sounds = [];
  shots.forEach((sh, i) => {
    const s = starts[i];
    const e = s + sh.dur;
    const pose = (t, p) => camera.push({ t, x: p.x, y: p.y, scale: p.scale });
    if (i === 0) pose(0, sh.cam);
    else if (sh.enter === 'cut') pose(s, sh.cam);
    else {
      // A glide as long as the shot ends at the drifted pose, so it is the end key alone (no pop at e).
      const g = s + Math.min(sh.glide, sh.dur);
      if (g < e) pose(g, sh.cam);
    }
    pose(e, driftPose(sh, 1));
    // After a wait the clock stops at s, and everything due at s would fire during the hold, so start-timed items
    // start just after it instead.
    const lead = i > 0 && shots[i - 1].wait ? WAIT_LEAD_S : 0;
    if (sh.line) lines.push({ t: s + 0.2, d: Math.max(0.5, sh.dur - 0.3), who: sh.who, text: sh.line });
    if (sh.title) titles.push({ t: s + lead, d: Math.min(2.2, sh.dur), text: sh.title });
    if (sh.sound?.src) sounds.push({ t: s + lead, d: sh.dur, src: sh.sound.src, volume: sh.sound.volume });
    for (const f of sh.fx || []) {
      if (!f.effect) continue;
      const off = Math.max(lead, f.when === 'middle' ? sh.dur / 2 : f.when === 'end' ? Math.max(0, sh.dur - 1.5) : 0);
      effects.push(f.attach ? { t: s + off, d: 1.5, effect: f.effect, attach: f.attach } : { t: s + off, d: 1.5, effect: f.effect, x: f.x, y: f.y });
    }
    if (sh.wait) beats.push({ t: e });
  });
  return { id: cs.id, name: cs.name, keepEnd: !!cs.keepEnd, length: shotsLength(shots), camera, beats, tokens: tracks, effects, lines, titles, sounds };
}

// Where every named token stands, and whether hidden, at the end of shot i (i < 0: before the first shot), and the
// framing at the end of the shot (after its drift).
export function endState(cs, start, i) {
  const shots = cs.shots || [];
  const w = walkTokens(shots, start);
  const k = Math.min(i, shots.length - 1);
  const tokens = k < 0 ? w.initial : w.ends[k];
  return { tokens, cam: k < 0 ? null : driftPose(shots[k], 1) };
}

// ---- Storage ----

const r2 = (n) => Math.round(n * 100) / 100;
const r3 = (n) => Math.round(n * 1000) / 1000;
const r0 = Math.round;

const arr = (v) => (Array.isArray(v) ? v : []);
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const num = (v, fallback) => (Number.isFinite(v) ? v : fallback);
const str = (v) => (v == null ? '' : String(v));

export function packCutscene(cs) {
  return {
    id: cs.id,
    name: cs.name,
    keepEnd: !!cs.keepEnd,
    shots: (cs.shots || []).map((sh) => ({
      ...sh,
      cam: { x: r0(sh.cam.x), y: r0(sh.cam.y), scale: r3(sh.cam.scale) },
      glide: r2(sh.glide),
      dur: r2(sh.dur),
      moves: Object.fromEntries(Object.entries(sh.moves || {}).map(([id, p]) => [id, { x: r0(p.x), y: r0(p.y) }])),
      fx: (sh.fx || []).map((f) => (Number.isFinite(f.x) && Number.isFinite(f.y) ? { ...f, x: r0(f.x), y: r0(f.y) } : { ...f })),
    })),
  };
}

function unpackShot(raw, live) {
  const s = obj(raw);
  const cam = obj(s.cam);
  const dur = Math.max(MIN_DUR, num(s.dur, 3));
  const moves = {};
  for (const [id, p] of Object.entries(obj(s.moves))) {
    if (live && !live.has(id)) continue;
    if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) moves[id] = { x: p.x, y: p.y };
  }
  const show = {};
  for (const [id, v] of Object.entries(obj(s.show))) {
    if (live && !live.has(id)) continue;
    if (typeof v === 'boolean') show[id] = v;
  }
  const fx = [];
  for (const f of arr(s.fx)) {
    if (!f || typeof f !== 'object') continue;
    const out = { effect: typeof f.effect === 'string' ? f.effect : '', when: WHENS.includes(f.when) ? f.when : 'start' };
    if (typeof f.attach === 'string' && f.attach && (!live || live.has(f.attach))) out.attach = f.attach;
    if (Number.isFinite(f.x) && Number.isFinite(f.y)) { out.x = f.x; out.y = f.y; }
    if (out.attach === undefined && out.x === undefined) continue;
    fx.push(out);
  }
  const snd = obj(s.sound);
  return {
    cam: { x: num(cam.x, 0), y: num(cam.y, 0), scale: Number.isFinite(cam.scale) && cam.scale > 0 ? cam.scale : 1 },
    enter: ENTERS.includes(s.enter) ? s.enter : 'glide',
    glide: Math.min(dur, Math.max(MIN_DUR, num(s.glide, 1.5))),
    dur,
    drift: Object.hasOwn(DRIFT, s.drift) ? s.drift : 'none',
    moves, show,
    title: str(s.title), who: str(s.who), line: str(s.line),
    sound: typeof snd.src === 'string' && snd.src ? { src: snd.src, volume: Math.min(1, Math.max(0, num(snd.volume, 1))) } : null,
    fx,
    wait: !!s.wait,
  };
}

export function unpackCutscene(stored, liveTokenIds) {
  const s = obj(stored);
  return {
    id: typeof s.id === 'string' ? s.id : '',
    name: typeof s.name === 'string' ? s.name : '',
    keepEnd: !!s.keepEnd,
    shots: arr(s.shots).map((sh) => unpackShot(sh, liveTokenIds)),
  };
}

// The compiled timeline, as it goes over the socket.
export function packTimeline(tl) {
  const keys = (list) => (list || []).map((k) => ({ ...k, t: r3(k.t), x: r0(k.x), y: r0(k.y) }));
  const tokens = {};
  for (const [id, list] of Object.entries(tl.tokens || {})) tokens[id] = keys(list);
  return { ...tl, camera: (tl.camera || []).map((k) => ({ t: r3(k.t), x: r0(k.x), y: r0(k.y), scale: r3(k.scale) })), tokens };
}

const finite = (o, fields) => fields.every((f) => Number.isFinite(o[f]));

// Things that start at a time: only objects with a finite t (and a finite d where the kind has one, or where one is
// given) are kept. Playback reads these every frame inside the canvas ticker, where one throw would stop the canvas.
const timed = (list, needD) => arr(list).filter((i) => i && typeof i === 'object' && Number.isFinite(i.t)
  && (needD ? Number.isFinite(i.d) : i.d === undefined || Number.isFinite(i.d)));

const unpackKeys = (list, fields) => arr(list)
  .filter((k) => k && typeof k === 'object' && finite(k, fields))
  .map((k) => ({ ...k }))
  .sort((a, b) => a.t - b.t);

export function unpackTimeline(stored, liveTokenIds) {
  const s = obj(stored);
  const tokens = {};
  for (const [id, list] of Object.entries(obj(s.tokens))) {
    if (liveTokenIds && !liveTokenIds.has(id)) continue;
    tokens[id] = unpackKeys(list, ['t', 'x', 'y']);
  }
  return {
    id: typeof s.id === 'string' ? s.id : '',
    name: typeof s.name === 'string' ? s.name : '',
    length: s.length >= 0 && Number.isFinite(s.length) ? s.length : 0,
    keepEnd: !!s.keepEnd,
    camera: unpackKeys(s.camera, ['t', 'x', 'y', 'scale']),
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
