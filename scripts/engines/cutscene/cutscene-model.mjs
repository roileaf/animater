// The cutscene timeline: one camera track, one track of keys per token, clips (words, effects, pictures, sounds) and
// pause points, all on a single clock in seconds. Everything here is pure data in, data out: no Foundry globals, so it
// runs under plain node and the same numbers drive the editor, the preview and what the players see.

import { normalizeFragments, FRAGMENT_BEHAVIORS } from '../fragments/fragments.mjs';
import { FINISHER_PRESETS } from '../finishers/finisher-presets.mjs';
import { motionPose, combineMotionPoses } from '../motion/motion.mjs';
import { WEATHERS } from '../motion/sky-weather.mjs';
import { WIND_FROM } from '../motion/sky-light.mjs';

// ---- Small helpers ----
const ID_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
export function newId() {
  let out = '';
  const bytes = globalThis.crypto?.getRandomValues?.(new Uint8Array(16));
  for (let i = 0; i < 16; i++) out += ID_CHARS[(bytes ? bytes[i] : Math.floor(Math.random() * 256)) % ID_CHARS.length];
  return out;
}

const num = Number.isFinite;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const smooth = (u) => { const c = clamp(u, 0, 1); return c * c * (3 - 2 * c); };
const lerp = (a, b, u) => a + (b - a) * u;
const byT = (list) => [...list].sort((a, b) => a.t - b.t);

export const MIN_CLIP = 0.3;
export const MAX_TEXT = 500;
export const MAX_FILE = 512;
const MAX_LENGTH = 3600;
export const CLIP_TYPES = ['text', 'fx', 'img', 'sound', 'frag', 'prop', 'light', 'wx', 'fin'];
const FONTS = ['title', 'speech', 'hand', 'rune'];
const ANIMS = ['fade', 'type', 'pop'];
const SOURCES = ['animater', 'jb2a', 'file'];

// ---- Pieces: a token broken apart (the fragments engine), from its clip's start to the end of the cutscene ----
// A finisher's "drawn to the attacker" is drawn to a token the clip names (toward) here: a cutscene has no attacker.
export const FRAG_BEHAVIORS = { ...FRAGMENT_BEHAVIORS, absorb: 'Drawn to a token' };
// The Tokenshade looks the finishers lay over their pieces, offered by name (fragmentFx).
export const FRAG_OVERLAYS = ['Ethereal', 'Frozen Solid', 'Burn away', 'Derez'];
const FRAG_KEYS = ['pattern', 'pieces', 'spread', 'spin', 'fall', 'drift', 'fade', 'angle', 'seed', 'behavior', 'tint', 'fragmentFx'];
const tokenRef = (v) => (typeof v === 'string' && v && v.length <= 64 ? v : undefined);

// The clip's pieces settings, safe: every knob the fragments engine knows, plus the tokens a finisher's attacker stands
// for: the one the pieces fly into (toward) and the one whose blow the cut runs along (cutFrom; else the clip's angle).
export function cleanFrag(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const n = normalizeFragments({ ...r, cut: 'fixed' });
  const out = {};
  for (const k of FRAG_KEYS) if (n[k] !== undefined) out[k] = n[k];
  if (out.fragmentFx !== undefined && !FRAG_OVERLAYS.includes(out.fragmentFx)) delete out.fragmentFx;
  const toward = tokenRef(r.toward), cutFrom = tokenRef(r.cutFrom);
  if (out.behavior === 'absorb') { if (toward) out.toward = toward; else delete out.behavior; }
  if (cutFrom) out.cutFrom = cutFrom;
  if (!Number.isInteger(out.seed)) out.seed = Math.floor(Math.random() * 1e9);
  return out;
}

// The finishers that break their target into pieces, to start a clip from ("Like"): each one's pieces settings (no
// seed: the clip keeps its own) and how long the pieces fly, in seconds.
export function finisherPieces() {
  const out = [];
  for (const [id, p] of Object.entries(FINISHER_PRESETS)) {
    let stage = null;
    try { stage = (p.build().stages ?? []).find((q) => q.kind === 'motion' && q.motion === 'fragments'); } catch { stage = null; }
    if (!stage) continue;
    const n = normalizeFragments({ ...stage, cut: 'fixed' }), frag = {};
    for (const k of FRAG_KEYS) if (k !== 'seed' && n[k] !== undefined) frag[k] = n[k];
    out.push({ id, name: p.name, d: Math.round((Number(stage.duration) || 1400) / 100) / 10, frag });
  }
  return out;
}

// One change to a pieces clip from its inspector, as { frag } (and d, for a finisher's own length), or null for none.
// "like" fills it from a finisher (keeping its own cut); drawn to a token and cut from a token start on the first
// token that is not the broken one (tokenIds: the cutscene's tokens in the inspector's order); fade comes in seconds.
export function fragEdit(clip, key, value, tokenIds = []) {
  const own = clip?.frag ?? {}, other = tokenIds.find((id) => id && id !== clip?.on);
  if (key === 'like') {
    const f = finisherPieces().find((q) => q.id === value);
    if (!f) return null;
    const toward = f.frag.behavior === 'absorb' ? own.toward ?? other : undefined;
    return { frag: cleanFrag({ ...f.frag, seed: own.seed, cutFrom: own.cutFrom, toward }), d: f.d };
  }
  const next = { ...own };
  if (key === 'cutby') { if (value === 'token') next.cutFrom = own.cutFrom ?? other; else delete next.cutFrom; }
  else if (key === 'fade') next.fade = Math.round((Number(value) || 0) * 1000);
  else if (key === 'fragmentFx' && !value) delete next.fragmentFx;
  else {
    next[key] = value;
    if (key === 'pattern') delete next.pieces;
    if (key === 'behavior' && value === 'absorb' && !next.toward) next.toward = other;
  }
  return { frag: cleanFrag(next) };
}

// ---- Finishers: a token plays a finisher's own moves (its pieces finishers are on the Pieces row instead) ----
// Flung ones travel; in-place ones drop or go where they stand.
export const FIN_GROUPS = {
  Flung: ['launch', 'wall-slam', 'sky-launch', 'ragdoll-tumble', 'jolt', 'blast', 'skewer', 'struck-down'],
  'In place': ['ash', 'melt', 'ascend', 'unmade', 'soul-departs', 'fall', 'shaken-apart', 'pancake', 'cleave', 'shatter', 'vortex-spiral'],
};
const FIN_IDS = Object.values(FIN_GROUPS).flat();
const finMoves = (recipe) => (recipe?.stages ?? []).filter((q) => q.kind === 'motion' && (q.subject ?? 'targets') === 'targets');
// Knocked down stays down: a collapse stops at its deepest (the finisher's own lasting body look is not here).
const finStagePose = (st, ms, dir) => {
  const p = (ms - (Number(st.delay) || 0)) / (Number(st.duration) || 1200);
  if (!(p > 0)) return null;
  return motionPose(st, st.motion === 'collapse' ? Math.min(p, 0.5) : Math.min(1, p), dir, 1);
};
const restPose = () => ({ x: 0, y: 0, rotation: 0, scale: 1 });
const finInfoCache = new Map();

// One finisher as the track knows it: name, description, length in seconds (its last stage's end), how it ends ("body"
// or "vanish") and how many squares it carries the token (0 in place); null for one the track does not offer.
export function finisherInfo(id) {
  if (!FIN_IDS.includes(id) || !FINISHER_PRESETS[id]) return null;
  if (finInfoCache.has(id)) return finInfoCache.get(id);
  let recipe = null;
  try { recipe = FINISHER_PRESETS[id].build(); } catch { recipe = null; }
  if (!recipe || recipe.stages?.some((q) => q.motion === 'fragments')) return null;
  const ms = Math.max(0, ...recipe.stages.map((q) => (Number(q.delay) || 0) + (Number(q.duration) || 1200)));
  const ending = recipe.finisher?.ending === 'vanish' ? 'vanish' : 'body';
  // How far it travels: its paths' landing (a collapse's sag is not travel).
  const end = combineMotionPoses(finMoves(recipe).filter((st) => st.motion === 'path').map((st) => finStagePose(st, ms, { x: 1, y: 0 })).filter(Boolean));
  const info = { id, name: recipe.name, description: recipe.description ?? '', d: Math.round(ms / 100) / 10, ending,
    lands: ending === 'vanish' ? 0 : Math.round(Math.hypot(end.x, end.y) * 10) / 10, wall: !!recipe.finisher?.wall, recipe };
  finInfoCache.set(id, info);
  return info;
}

// Which way the blow sends it: away from the striking token's centre (from) when the clip names one, else the clip's
// angle (degrees, 0 = east, clockwise as the map's y runs down). Centres in map px.
export function finDirection(clip, target, from) {
  if (clip?.from && from && target) {
    const x = target.x - from.x, y = target.y - from.y, l = Math.hypot(x, y);
    if (l > 1e-6) return { x: x / l, y: y / l };
  }
  const a = ((Number(clip?.angle) || 0) * Math.PI) / 180;
  return { x: Math.cos(a), y: Math.sin(a) };
}

// The token's pose from a finisher clip at time t, in squares (x, y; multiply by the grid), or null before it starts.
// It holds where the finisher leaves it; one that vanishes is gone (alpha 0) once it ends.
export function finPoseAt(clip, t, direction = { x: 1, y: 0 }) {
  const info = finisherInfo(clip?.finisher);
  if (!info || !(t >= clip.t)) return null;
  const ms = (t - clip.t) * 1000;
  const poses = finMoves(info.recipe).map((st) => finStagePose(st, ms, direction)).filter(Boolean);
  const pose = poses.length ? combineMotionPoses(poses) : restPose();
  if (info.ending === 'vanish' && t >= clip.t + info.d) pose.alpha = 0;
  return pose;
}

// The finisher's effects as a recipe to play when its clip starts, without its moves (the cutscene poses the token
// itself). centre: the token's centre then (map px); dir: the blow; grid: px per square. Hits sit on that centre, the
// landing and the wall crash where it lands; offsets drawn with +x along the blow turn with it. Null for no finisher.
export function finEffects(clip, centre, dir, grid = 100) {
  const info = finisherInfo(clip?.finisher);
  if (!info || !centre) return null;
  const end = finPoseAt({ ...clip, t: 0 }, info.d, dir) ?? restPose();
  const land = { x: centre.x + end.x * grid, y: centre.y + end.y * grid };
  const stages = info.recipe.stages.filter((q) => q.kind !== 'motion').map((q) => {
    const out = { ...q }, id = String(q.stageId ?? '');
    if (Number(q.offsetX) || Number(q.offsetY)) {
      const ox = Number(q.offsetX) || 0, oy = Number(q.offsetY) || 0;
      out.offsetX = ox * dir.x - oy * dir.y; out.offsetY = ox * dir.y + oy * dir.x;
    }
    if (q.kind !== 'impact' && q.kind !== 'aura') return out;
    out.atPoint = id === 'landing' ? land : id.startsWith('wall') ? { x: land.x + dir.x * 0.6 * grid, y: land.y + dir.y * 0.6 * grid } : { x: centre.x, y: centre.y };
    return out;
  });
  return { ...info.recipe, id: `cutscene-fin-${info.id}`, stages };
}

// The tokens broken by time t: a pieces clip that has started hides its token for the rest of the cutscene.
export const brokenAt = (cs, t) => new Set((cs?.clips ?? []).filter((c) => c.type === 'frag' && c.on && c.t <= t).map((c) => c.on));

// ---- The world: props broken, lights changed, the weather and the sun (real when presented, previews in the editor) ----
export const PROP_DAMAGE = ['bludgeoning', 'slashing', 'piercing', 'fire', 'cold', 'acid', 'electricity', 'force'];
export const LIGHT_TURNS = ['on', 'off', 'change'];
export const LIGHT_ANIMS = ['none', 'torch', 'pulse'];
const HEX = /^#[0-9a-f]{6}$/i;

// The sun's hour at time t: before the first key the first key; into a cut key the earlier one holds; into a glide key
// it sweeps forward from the earlier hour (through midnight when the later hour is smaller: 22 -> 2 passes 0).
export function sunAt(cs, t) {
  const keys = byT(cs?.sun ?? []);
  if (!keys.length) return null;
  let i = -1;
  for (let k = 0; k < keys.length; k++) if (keys[k].t <= t) i = k;
  if (i < 0) return keys[0].hour;
  const a = keys[i], b = keys[i + 1];
  if (!b || b.mode === 'cut' || b.t <= a.t) return a.hour;
  const ahead = ((b.hour - a.hour) % 24 + 24) % 24;
  return (a.hour + ahead * smooth((t - a.t) / (b.t - a.t))) % 24;
}

// The real writes a presenting GM makes in (t0, t1]: a prop breaks and the weather changes at their clip's start; a light
// is written as it ends up when its clip (its fade) ends.
export function worldMoments(cs, t0, t1) {
  const out = [];
  for (const c of byT(cs?.clips ?? [])) {
    if (c.type === 'prop' && c.t > t0 && c.t <= t1) out.push({ kind: 'prop', tile: c.tile, damage: c.damage });
    else if (c.type === 'wx' && c.t > t0 && c.t <= t1) out.push({ kind: 'wx', weather: c.weather, strength: c.strength, ...(c.windFrom ? { windFrom: c.windFrom } : {}) });
    else if (c.type === 'light' && c.t + c.d > t0 && c.t + c.d <= t1) {
      const { k, ...end } = worldAt({ clips: [c] }, c.t + c.d).lights[c.light];
      out.push({ kind: 'light', light: c.light, ...end });
    }
  }
  return out;
}

// What the world looks like at time t: the sun's hour, the latest weather started, each light by its latest clip (k: how
// far its fade has come, 0..1), and the props broken so far (tile id -> damage).
export function worldAt(cs, t) {
  const started = byT((cs?.clips ?? []).filter((c) => c.t <= t));
  let weather = null;
  const lights = {};
  const props = new Map();
  for (const c of started) {
    if (c.type === 'wx') weather = { weather: c.weather, strength: c.strength, ...(c.windFrom ? { windFrom: c.windFrom } : {}) };
    else if (c.type === 'prop') props.set(c.tile, c.damage);
    else if (c.type === 'light') {
      const out = { on: c.turn !== 'off', turn: c.turn };
      for (const f of ['color', 'bright', 'anim']) if (c.turn === 'change' && c[f] !== undefined) out[f] = c[f];
      out.k = c.d > 0 ? clamp((t - c.t) / c.d, 0, 1) : 1;
      lights[c.light] = out;
    }
  }
  return { sun: sunAt(cs, t), weather, lights, props };
}

// A light as a screen shows it under its clip's state w (worldAt's lights[id]), from how it really is (base: { on, color
// '#rrggbb', bright, dim (reach, px), anim }): off fades its reach to nothing, on grows it from nothing (a light already
// on stays), a change blends colour and brightness (a share of its reach) and takes the new flicker at once.
const mixHex = (a, b, u) => '#' + [1, 3, 5].map((i) => Math.round(lerp(parseInt(a.slice(i, i + 2), 16), parseInt(b.slice(i, i + 2), 16), u)).toString(16).padStart(2, '0')).join('');
export function lightBlend(base, w) {
  if (!base) return null;
  if (!w) return { ...base };
  const k = clamp(Number(w.k ?? 1) || 0, 0, 1);
  if (w.turn === 'off' || w.on === false) return base.on ? { ...base, on: k < 1, bright: base.bright * (1 - k), dim: base.dim * (1 - k) } : { ...base };
  if (w.turn !== 'change') return base.on ? { ...base } : { ...base, on: k > 0, bright: base.bright * k, dim: base.dim * k };
  const s = w.bright === undefined ? 1 : lerp(1, w.bright / 100, k);
  const color = w.color && HEX.test(w.color) ? mixHex(HEX.test(base.color ?? '') ? base.color : '#ffffff', w.color, k) : base.color;
  return { ...base, color, bright: base.bright * s, dim: base.dim * s, anim: w.anim !== undefined ? w.anim : base.anim };
}

// A light's own reach (bright, dim) before a cutscene changed it: the one kept with the last write while the light still
// has the written reach, else (never written, or changed by hand since) its reach now. Presenting twice scales from the
// same reach, not from the last present's.
export function lightOwnReach(now, kept) {
  const same = (a, b) => Math.abs((Number(a) || 0) - (Number(b) || 0)) < 1e-6;
  if (kept?.wrote && same(now?.bright, kept.wrote.bright) && same(now?.dim, kept.wrote.dim)) return { bright: Number(kept.bright) || 0, dim: Number(kept.dim) || 0 };
  return { bright: Number(now?.bright) || 0, dim: Number(now?.dim) || 0 };
}

// How far forward from now to a target on a clock of `period` (hours by default): never back, so an earlier target is the
// next day's; the same is no time at all.
export const aheadOf = (now, target, period = 24) => ((target - now) % period + period) % period;

// A sun key at time t (the key already there, moved to this hour), kept in time order.
export function setSunKey(cs, t, hour) {
  cs.sun ??= [];
  const h = clamp(Number(hour) || 0, 0, 24);
  const near = keyNear(cs.sun, t);
  if (near) { near.hour = h; return near; }
  return insertSorted(cs.sun, { id: newId(), t: inLength(cs, t), hour: h, mode: 'glide' });
}

function cleanSun(list, len) {
  return byT((Array.isArray(list) ? list : []).flatMap((k) => (k && num(k.t) && num(k.hour) ? [{ id: keepId(k.id), t: clamp(k.t, 0, len), hour: clamp(k.hour, 0, 24), mode: k.mode === 'cut' ? 'cut' : 'glide' }] : [])));
}

export function newCutscene(name) {
  return { id: newId(), name: String(name ?? 'Cutscene'), keepEnd: false, length: 10, cam: [], tokens: {}, clips: [], waits: [], sun: [] };
}

// ---- Camera ----
// Before the first key, the first key. Into a cut key, the earlier key holds and the cut lands on its time. Into a glide
// key, the earlier key holds until (key time - glide) and the camera eases to it; glide 0 means the whole gap.
export function cameraAt(cs, t) {
  const keys = byT(cs?.cam ?? []);
  if (!keys.length) return null;
  let i = -1;
  for (let k = 0; k < keys.length; k++) if (keys[k].t <= t) i = k;
  const pick = (k) => ({ x: k.x, y: k.y, scale: k.scale });
  if (i < 0) return pick(keys[0]);
  const a = keys[i];
  const b = keys[i + 1];
  if (!b || b.mode === 'cut') return pick(a);
  const gap = b.t - a.t;
  const g = Math.min(b.glide || gap, gap);
  const start = b.t - g;
  if (t < start || g <= 0) return pick(a);
  const u = smooth((t - start) / g);
  return { x: lerp(a.x, b.x, u), y: lerp(a.y, b.y, u), scale: lerp(a.scale, b.scale, u) };
}

// ---- Tokens ----
export const FADE_WINDOW = 0.5;

export function tokenAt(cs, tokenId, t) {
  const keys = byT(cs?.tokens?.[tokenId] ?? []);
  if (!keys.length) return null;
  let i = -1;
  for (let k = 0; k < keys.length; k++) if (keys[k].t <= t) i = k;
  if (i < 0) return { x: keys[0].x, y: keys[0].y, alpha: keys[0].hidden ? 0 : 1, hidden: !!keys[0].hidden };
  const a = keys[i];
  const b = keys[i + 1];
  let alpha = a.hidden ? 0 : 1;
  if (!b) return { x: a.x, y: a.y, alpha, hidden: !!a.hidden };
  const u = smooth((t - a.t) / (b.t - a.t));
  if (!!a.hidden !== !!b.hidden) {
    const w = Math.min(FADE_WINDOW, b.t - a.t);
    const f = clamp((t - (b.t - w)) / w, 0, 1);
    alpha = a.hidden ? f : 1 - f;
  }
  return { x: lerp(a.x, b.x, u), y: lerp(a.y, b.y, u), alpha, hidden: alpha === 0 };
}

// ---- Clips and waits ----
export const clipsAt = (cs, t) => (cs?.clips ?? []).filter((c) => c.t <= t && t < c.t + c.d);
export const startsBetween = (cs, t0, t1) => (cs?.clips ?? []).filter((c) => c.t > t0 && c.t <= t1);
export function waitBetween(cs, t0, t1) {
  const hit = [...(cs?.waits ?? [])].sort((a, b) => a - b).find((w) => w > t0 && w <= t1);
  return hit ?? null;
}

export const FADE_S = 0.35;
export function fadeAlpha(clip, t) {
  const inn = (t - clip.t) / FADE_S;
  const out = (clip.t + clip.d - t) / FADE_S;
  return clamp(Math.min(inn, out, 1), 0, 1);
}

export const TYPE_RATE = 22;
export const POP_S = 0.25;
export function textLook(clip, t) {
  const full = String(clip.text ?? '');
  const out = clamp((clip.t + clip.d - t) / FADE_S, 0, 1);
  if (clip.anim === 'type') {
    const n = clamp(Math.floor((t - clip.t) * TYPE_RATE), 0, full.length);
    return { text: full.slice(0, n), alpha: out, scale: 1 };
  }
  if (clip.anim === 'pop') {
    const u = clamp((t - clip.t) / POP_S, 0, 1);
    return { text: full, alpha: out, scale: lerp(0.6, 1, u) };
  }
  return { text: full, alpha: fadeAlpha(clip, t), scale: 1 };
}

// Words are sized against the camera frame, so they read the same at any zoom.
export const textPx = (clip, camWidth) => (clip.size * camWidth) / 1000;

// ---- Words and pictures that move ----
// A word or picture starts at its own x, y; clip.moves are later spots, t counted from the clip's start. It glides from
// one to the next as a token does, and stays at the last.
export const MOVES_OF = ['text', 'img'];
export const MAX_MOVES = 64;
export function clipPlace(clip, t) {
  const keys = [{ t: 0, x: clip.x, y: clip.y }, ...byT(clip.moves ?? [])];
  const at = t - clip.t;
  let i = 0;
  for (let k = 0; k < keys.length; k++) if (keys[k].t <= at) i = k;
  const a = keys[i];
  const b = keys[i + 1];
  if (!b || b.t <= a.t) return { x: a.x, y: a.y };
  const u = smooth((at - a.t) / (b.t - a.t));
  return { x: lerp(a.x, b.x, u), y: lerp(a.y, b.y, u) };
}

// Puts a word or picture at x, y at time t: at its start that is its own spot, later a move (one already near t is
// changed, not doubled). Other clips just take the spot.
export function setClipPlace(clip, t, { x, y }) {
  const at = t - clip.t;
  if (!MOVES_OF.includes(clip.type) || at <= 0.06) { clip.x = x; clip.y = y; return null; }
  const list = (clip.moves ??= []);
  const near = keyNear(list, at);
  if (near) { near.x = x; near.y = y; return near; }
  if (list.length >= MAX_MOVES) return null;
  return insertSorted(list, { id: newId(), t: Math.min(at, clip.d), x, y });
}

// ---- Keys ----
export function keyNear(list, t, eps = 0.06) {
  let best = null;
  for (const k of list ?? []) {
    const d = Math.abs(k.t - t);
    if (d <= eps && (!best || d < Math.abs(best.t - t))) best = k;
  }
  return best;
}

const insertSorted = (list, key) => { list.push(key); list.sort((a, b) => a.t - b.t); return key; };
const inLength = (cs, t) => clamp(num(t) ? t : 0, 0, cs.length);

export function setCamKey(cs, t, { x, y, scale }) {
  const near = keyNear(cs.cam, t);
  if (near) { Object.assign(near, { x, y, scale }); return near; }
  return insertSorted(cs.cam, { id: newId(), t: inLength(cs, t), x, y, scale, mode: 'glide', glide: 0 });
}

export function setTokenKey(cs, tokenId, t, patch = {}) {
  const list = (cs.tokens[tokenId] ??= []);
  const near = keyNear(list, t);
  const own = {};
  for (const f of ['x', 'y', 'hidden']) if (patch[f] !== undefined) own[f] = f === 'hidden' ? !!patch[f] : patch[f];
  if (near) { Object.assign(near, own); return near; }
  const here = tokenAt(cs, tokenId, t);
  const base = here ? { x: here.x, y: here.y, hidden: here.hidden } : { x: 0, y: 0, hidden: false };
  return insertSorted(list, { id: newId(), t: inLength(cs, t), ...base, ...own });
}

export function removeKey(cs, kind, id) {
  if (kind === 'cam') {
    const i = cs.cam.findIndex((k) => k.id === id);
    if (i < 0) return false;
    cs.cam.splice(i, 1);
    return true;
  }
  for (const [tid, list] of Object.entries(cs.tokens)) {
    const i = list.findIndex((k) => k.id === id);
    if (i < 0) continue;
    list.splice(i, 1);
    if (!list.length) delete cs.tokens[tid];
    return true;
  }
  return false;
}

export function addClip(cs, clip) {
  const made = { ...clip, id: newId(), t: inLength(cs, clip.t), d: Math.max(MIN_CLIP, num(clip.d) ? clip.d : MIN_CLIP) };
  insertSorted(cs.clips, made);
  return made;
}

export function removeClip(cs, id) {
  const i = cs.clips.findIndex((c) => c.id === id);
  if (i < 0) return false;
  cs.clips.splice(i, 1);
  return true;
}

// Cuts a clip in two at t; the halves cover exactly what the whole did. Null unless both halves stay at least MIN_CLIP long (unpack would stretch shorter ones).
export function splitClip(cs, clipId, t) {
  const c = cs.clips.find((k) => k.id === clipId);
  if (!c || !(t - c.t >= MIN_CLIP - 1e-9 && c.t + c.d - t >= MIN_CLIP - 1e-9)) return null;
  const end = c.t + c.d;
  c.d = t - c.t;
  return insertSorted(cs.clips, { ...c, id: newId(), t, d: end - t });
}

// ---- Length ----
export function contentEnd(cs) {
  let end = 0;
  for (const c of cs.clips ?? []) end = Math.max(end, c.t + c.d);
  for (const k of cs.cam ?? []) end = Math.max(end, k.t);
  for (const list of Object.values(cs.tokens ?? {})) for (const k of list) end = Math.max(end, k.t);
  for (const w of cs.waits ?? []) end = Math.max(end, w);
  return end;
}

export function fitLength(cs) {
  cs.length = Math.max(cs.length, contentEnd(cs) + 1);
  return cs.length;
}

export function endState(cs) {
  const tokens = {};
  for (const [id, list] of Object.entries(cs.tokens ?? {})) {
    if (!list.length) continue;
    const at = tokenAt(cs, id, Math.max(cs.length, ...list.map((k) => k.t)));
    tokens[id] = { x: at.x, y: at.y, hidden: !!byT(list).at(-1).hidden };
  }
  return { tokens };
}

// ---- Storing and loading ----
const str = (v, max, fallback = '') => (typeof v === 'string' ? v.slice(0, max) : fallback);
const keepId = (v) => (typeof v === 'string' && v.length > 0 && v.length <= 64 ? v : newId());
const pos = (v, fallback) => (num(v) && v > 0 ? v : fallback);

function cleanCam(list, len) {
  return byT((Array.isArray(list) ? list : []).flatMap((k) => {
    if (!k || ![k.t, k.x, k.y].every(num)) return [];
    return [{ id: keepId(k.id), t: clamp(k.t, 0, len), x: k.x, y: k.y, scale: pos(k.scale, 1), mode: k.mode === 'cut' ? 'cut' : 'glide', glide: num(k.glide) && k.glide > 0 ? k.glide : 0 }];
  }));
}

function cleanTokens(map, len) {
  const out = {};
  if (!map || typeof map !== 'object' || Array.isArray(map)) return out;
  for (const [tid, list] of Object.entries(map)) {
    if (!Array.isArray(list)) continue;
    const keys = byT(list.flatMap((k) => (k && [k.t, k.x, k.y].every(num) ? [{ id: keepId(k.id), t: clamp(k.t, 0, len), x: k.x, y: k.y, hidden: !!k.hidden }] : [])));
    if (keys.length) out[tid] = keys;
  }
  return out;
}

function cleanMoves(list, d) {
  const out = byT((Array.isArray(list) ? list : []).flatMap((k) => (k && [k.t, k.x, k.y].every(num) && k.t > 0 ? [{ id: keepId(k.id), t: Math.min(k.t, d), x: k.x, y: k.y }] : []))).slice(0, MAX_MOVES);
  return out.length ? out : null;
}

function cleanClip(c, len) {
  const out = cleanClipBase(c, len);
  if (out && MOVES_OF.includes(out.type)) { const moves = cleanMoves(c.moves, out.d); if (moves) out.moves = moves; }
  return out;
}

function cleanClipBase(c, len) {
  if (!c || !CLIP_TYPES.includes(c.type) || !num(c.t)) return null;
  const base = { id: keepId(c.id), type: c.type, t: clamp(c.t, 0, len), d: Math.max(MIN_CLIP, num(c.d) ? c.d : 3) };
  const xy = num(c.x) && num(c.y);
  if (c.type === 'text') {
    if (!xy) return null;
    const out = { ...base, text: str(c.text, MAX_TEXT), x: c.x, y: c.y, font: FONTS.includes(c.font) ? c.font : 'title', size: pos(c.size, 48), color: str(c.color, 32, '#ffffff'), anim: ANIMS.includes(c.anim) ? c.anim : 'fade' };
    if (typeof c.who === 'string' && c.who) out.who = c.who.slice(0, 100);
    return out;
  }
  if (c.type === 'fx') {
    const on = typeof c.on === 'string' && c.on ? c.on.slice(0, 64) : undefined;
    if (!xy && !on) return null;
    const out = { ...base, source: SOURCES.includes(c.source) ? c.source : 'animater', x: xy ? c.x : 0, y: xy ? c.y : 0, scale: pos(c.scale, 1), loop: !!c.loop };
    for (const [f, max] of [['recipe', 100], ['file', MAX_FILE], ['key', 200], ['look', 100]]) if (typeof c[f] === 'string' && c[f]) out[f] = c[f].slice(0, max);
    if (on) out.on = on;
    return out;
  }
  if (c.type === 'frag') {
    const on = typeof c.on === 'string' && c.on ? c.on.slice(0, 64) : null;
    if (!on) return null;
    return { ...base, on, frag: cleanFrag(c.frag) };
  }
  if (c.type === 'fin') {
    const on = tokenRef(c.on), info = finisherInfo(c.finisher);
    if (!on || !info) return null;
    const out = { ...base, d: Math.max(MIN_CLIP, info.d), on, finisher: info.id, angle: num(c.angle) ? clamp(Math.round(c.angle), 0, 355) : 0, effects: c.effects !== false };
    const from = tokenRef(c.from);
    if (from && from !== on) out.from = from;
    return out;
  }
  const target = (v) => (typeof v === 'string' && v ? v.slice(0, 64) : null);
  if (c.type === 'prop') {
    const tile = target(c.tile);
    return tile ? { ...base, tile, damage: PROP_DAMAGE.includes(c.damage) ? c.damage : 'bludgeoning' } : null;
  }
  if (c.type === 'light') {
    const light = target(c.light);
    if (!light) return null;
    const out = { ...base, light, turn: LIGHT_TURNS.includes(c.turn) ? c.turn : 'off' };
    if (out.turn === 'change') {
      if (HEX.test(String(c.color ?? ''))) out.color = c.color;
      if (num(c.bright)) out.bright = clamp(Math.round(c.bright), 10, 200);
      if (LIGHT_ANIMS.includes(c.anim)) out.anim = c.anim;
    }
    return out;
  }
  if (c.type === 'wx') {
    if (!WEATHERS.includes(c.weather)) return null;
    const out = { ...base, weather: c.weather, strength: num(c.strength) ? clamp(c.strength, 0, 1) : 0.7 };
    if (c.windFrom in WIND_FROM) out.windFrom = c.windFrom;
    return out;
  }
  if (c.type === 'img') {
    const file = str(c.file, MAX_FILE);
    if (!xy || !file) return null;
    return { ...base, file, x: c.x, y: c.y, scale: pos(c.scale, 1) };
  }
  const file = str(c.file, MAX_FILE);
  if (!file) return null;
  return { ...base, file, volume: num(c.volume) ? clamp(c.volume, 0, 1) : 1, fadeOut: num(c.fadeOut) && c.fadeOut > 0 ? c.fadeOut : 0 };
}

// What goes into the scene flag: a clean plain copy.
export const packCutscene = (cs) => unpackCutscene(cs) ?? null;

// What comes out of the flag: whatever is stored, made safe. Anything without cam and clips arrays loads empty.
export function unpackCutscene(stored) {
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return null;
  const base = { id: keepId(stored.id), name: str(stored.name, 200, 'Cutscene'), keepEnd: !!stored.keepEnd };
  if (!Array.isArray(stored.cam) || !Array.isArray(stored.clips)) {
    return { ...base, length: 10, cam: [], tokens: {}, clips: [], waits: [], sun: [] };
  }
  const length = num(stored.length) ? clamp(stored.length, 1, MAX_LENGTH) : 10;
  return {
    ...base,
    length,
    cam: cleanCam(stored.cam, length),
    tokens: cleanTokens(stored.tokens, length),
    clips: byT(stored.clips.map((c) => cleanClip(c, length)).filter(Boolean)),
    waits: (Array.isArray(stored.waits) ? stored.waits : []).filter(num).map((w) => clamp(w, 0, length)).sort((a, b) => a - b),
    sun: cleanSun(stored.sun, length),
  };
}

// ---- Shared clock ----
// Every screen derives the time from the same server clock, so they agree without sending ticks around. A start still
// in the future (the lead a present gives every screen to load) holds the clock at `from`: it never runs backwards.
export const clockAt = (state, serverNow) => (state.held ? state.from : state.from + Math.max(0, (serverNow - state.startedAt) / 1000));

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
