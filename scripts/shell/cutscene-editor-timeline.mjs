// The cutscene editor's pure half: undo history, the timeline's pixel/time maths and drag rules, the play step, which
// keys the editor takes, how the GM's view frames the camera around the docked panels, the library's view state, and
// turning a library payload into a clip. No Foundry, PIXI or DOM globals, so all of it runs (and is tested) under node.
// cutscene-editor.mjs is the shell that wires these to the window and the canvas.
import { waitBetween, contentEnd, packCutscene, unpackCutscene, MIN_CLIP, cleanFrag, finisherInfo } from "../engines/cutscene/cutscene-model.mjs";
import { FRAGMENT_PATTERNS } from "../engines/fragments/fragments.mjs";
import { WEATHERS } from "../engines/motion/sky-weather.mjs";

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const MAX_LENGTH = 3600;

// ---- Undo / redo: snapshots (strings) of the packed cutscene ----
// push(snapshot of the state BEFORE an edit); undo(current) hands back the state to restore and keeps `current` for
// redo; redo(current) the reverse. A new push clears redo. At most `limit` undo steps; the oldest go first. pop() takes
// the last step back without keeping anything for redo (a cancelled gesture's own step).
export function undoRedo(limit = 80) {
  const undo = [];
  const redo = [];
  return {
    push(snap) { undo.push(snap); if (undo.length > limit) undo.shift(); redo.length = 0; },
    undo(current) {
      if (!undo.length) return null;
      redo.push(current);
      return undo.pop();
    },
    redo(current) {
      if (!redo.length) return null;
      undo.push(current);
      if (undo.length > limit) undo.shift();
      return redo.pop();
    },
    pop() { return undo.length ? undo.pop() : null; },
    clear() { undo.length = 0; redo.length = 0; },
    get canUndo() { return undo.length > 0; },
    get canRedo() { return redo.length > 0; },
    get size() { return undo.length; },
  };
}

export const snapshotOf = (cs) => JSON.stringify(packCutscene(cs));
export const restoreSnapshot = (snap) => unpackCutscene(JSON.parse(snap));

// ---- Timeline maths: X(t) = 10 + t * pps inside the lanes column ----
export const LANE_PAD = 10;
export const timeFromX = (x, pps, length) => clamp((x - LANE_PAD) / pps, 0, length);
// 0.1 s steps; Shift (free) turns snapping off. Rounded through integers so 0.3 stays 0.3.
export const snapTime = (t, free) => (free ? t : Math.round(t * 10) / 10);

// A clip drag from its start {t0, d0} by dt seconds. `kind`: 'move' | 'l' (left edge) | 'r' (right edge). The clip is
// clamped inside `len`, the cutscene's length when the drag began; a drag never grows the length (fitLength may still
// add its trailing second after the edit, once, as the clamp does not follow it).
export function dragClip(kind, { t0, d0 }, dt, len, free) {
  if (kind === 'l') {
    const end = t0 + d0;
    const t = clamp(snapTime(t0 + dt, free), 0, end - MIN_CLIP);
    return { t, d: end - t };
  }
  if (kind === 'r') return { t: t0, d: clamp(snapTime(d0 + dt, free), MIN_CLIP, Math.max(MIN_CLIP, len - t0)) };
  return { t: clamp(snapTime(t0 + dt, free), 0, Math.max(0, len - d0)), d: d0 };
}

export const dragKey = (t0, dt, len, free) => clamp(snapTime(t0 + dt, free), 0.1, len);
export const dragWait = (w0, dt, len, free) => clamp(snapTime(w0 + dt, free), 0.1, Math.max(0.1, len - 0.1));
// The ruler's end: the GM sets the length, but never shorter than what is on the timeline plus a second.
export const dragLength = (len0, dt, cs, free) => clamp(snapTime(len0 + dt, free), Math.max(1, contentEnd(cs) + 1), MAX_LENGTH);

// ---- Play: one step of the GM's preview clock ----
// A wait inside (t, t + dt] holds there (a wait at the length too, before ending); reaching the length ends. Waits are
// strictly after t, so continuing from a wait does not stop at it again.
export function playStep(cs, t, dt) {
  const next = t + dt;
  const wait = waitBetween(cs, t, next);
  if (wait != null) return { t: wait, held: true, playing: true };
  if (next >= cs.length) return { t: cs.length, held: false, playing: false };
  return { t: next, held: false, playing: true };
}

// ---- Keys: what the editor takes, only outside text fields ----
// A text field is where typing goes: textareas, contenteditable, and inputs that take text. Sliders, checkboxes, radios,
// buttons and selects keep focus after a click but are not typed into, so the editor's keys still work there.
const NOT_TEXT = new Set(['range', 'checkbox', 'radio', 'button', 'submit', 'reset', 'color', 'file', 'image']);
export function typesText(tagName, type, editable = false) {
  if (editable) return true;
  const tag = String(tagName ?? '').toUpperCase();
  if (tag === 'TEXTAREA') return true;
  if (tag !== 'INPUT') return false;
  return !NOT_TEXT.has(String(type ?? 'text').toLowerCase());
}

// After a present ends the hidden editor comes back, but only once nothing is presenting (a present that replaced
// another ends the old one while the new one runs).
export const revealAfterPresent = (hidden, presentingNow) => !!hidden && !presentingNow;

export function editorKey({ key, ctrlKey, metaKey, shiftKey, repeat, field } = {}) {
  if (field) return null;
  const k = String(key ?? '');
  if (ctrlKey || metaKey) {
    if (k.toLowerCase() === 'z') return shiftKey ? 'redo' : 'undo';
    if (k.toLowerCase() === 'y') return 'redo';
    return null;
  }
  if (k === ' ' || k === 'Spacebar') return repeat ? null : 'play';
  if (k === 'Delete' || k === 'Backspace') return 'delete';
  if (k === 'Home') return 'stop';
  // Cancels a drag in progress; the shell takes it only while one is going on.
  if (k === 'Escape' || k === 'Esc') return 'cancel';
  return null;
}

// ---- Views: the GM's canvas stays full-window; the panels cover its edges ----
// The camera key {x, y, scale} is what a player's whole screen shows. On the GM's screen the same frame fits the middle
// rectangle between the panels, centred in it (Player view), or that zoomed out by 1.75 (Director view). Returns the
// canvas.pan target: the pivot sits at the screen centre, so it is shifted by the middle rectangle's offset.
export const EDITOR_INSETS = Object.freeze({ top: 44, left: 250, right: 250, bottom: 300 });
export const DIRECTOR_ZOOM_OUT = 1.75;

export function viewFor(cam, { view = 'dir', screen = [1920, 1080], insets = EDITOR_INSETS } = {}) {
  if (!cam || !Number.isFinite(cam.x) || !Number.isFinite(cam.y)) return null;
  const [W, H] = screen;
  const midW = Math.max(1, W - insets.left - insets.right);
  const midH = Math.max(1, H - insets.top - insets.bottom);
  const fit = Math.min(midW / W, midH / H);
  const scale = (cam.scale > 0 ? cam.scale : 1) * fit / (view === 'pl' ? 1 : DIRECTOR_ZOOM_OUT);
  const dx = insets.left + midW / 2 - W / 2;
  const dy = insets.top + midH / 2 - H / 2;
  return { x: cam.x - dx / scale, y: cam.y - dy / scale, scale };
}

// ---- Library view state: tabs, the Animater | JB2A switch, categories, the open JB2A entry, paging, search ----
const PAGE = 40;
export function libAct(lib, act, val) {
  switch (act) {
    case 'lib-tab': return { ...lib, tab: val };
    // Each source has its own categories: a JB2A folder means nothing to Animater's groups, and back.
    case 'lib-src': return lib.fxSrc === val ? lib : { ...lib, fxSrc: val, cat: 'All', open: null, shown: PAGE };
    case 'lib-cat': return { ...lib, cat: val || 'All', open: null, shown: PAGE };
    case 'jb-open': return { ...lib, open: val };
    case 'jb-back': return { ...lib, open: null };
    case 'jb-more': return { ...lib, shown: (lib.shown > 0 ? lib.shown : PAGE) + PAGE };
    case 'lib-q': return { ...lib, q: String(val ?? ''), shown: PAGE };
    default: return lib;
  }
}

// ---- Drops: a library payload (see cutscene-editor-html.mjs) becomes a clip at {t, x, y, on?} ----
// `extra.label`: a JB2A look's readable name. Null for anything unknown. The model's addClip gives it its id.
const TEXT_FONTS = new Set(['title', 'speech', 'hand', 'rune']);
const TEXT_SIZE = { title: 64, speech: 34, hand: 40, rune: 44 };

// What to tell the GM when a drop made nothing.
const HINTS = { frag: 'Drop pieces on a token: it breaks apart there.', fin: 'Drop a finisher on a token: it plays there.', 'world:prop': 'Drop it on a breakable prop on the map.', 'world:light': 'Drop it on a light on the map.' };
export const dropHint = (payload) => {
  const p = String(payload ?? '');
  return HINTS[p] ?? (p.startsWith('frag:') ? HINTS.frag : p.startsWith('fin:') ? HINTS.fin : 'Drop effects, words, pictures and sounds from the library.');
};

export function clipFromPayload(payload, { t = 0, x = 0, y = 0, on, tile, light } = {}, extra = {}) {
  if (typeof payload !== 'string') return null;
  const at = { t, x, y };
  const own = on ? { on } : {};
  if (payload.startsWith('jb2a|')) {
    const [, key, ...rest] = payload.split('|');
    const file = rest.join('|');
    if (!key || !file) return null;
    return { type: 'fx', ...at, d: 3, source: 'jb2a', key, file, look: extra.label ?? undefined, scale: 1, loop: true, ...own };
  }
  const colon = payload.indexOf(':');
  if (colon < 0) return null;
  const kind = payload.slice(0, colon);
  const value = payload.slice(colon + 1);
  if (!value) return null;
  if (kind === 'text') {
    if (!TEXT_FONTS.has(value)) return null;
    // Words dropped on a token are that token's: it is the speaker (they stay where they are put, they do not follow).
    return { type: 'text', ...at, d: 3, text: 'Your words', font: value, size: TEXT_SIZE[value], color: '#ffffff', anim: value === 'speech' ? 'type' : 'fade', ...(on ? { who: on } : {}) };
  }
  if (kind === 'fx') return { type: 'fx', ...at, d: 2, source: 'animater', recipe: value, scale: 1, loop: false, ...own };
  if (kind === 'img') return { type: 'img', ...at, d: 4, file: value, scale: 1 };
  if (kind === 'sound') return { type: 'sound', t, d: 3, file: value, volume: 0.8, fadeOut: 0 };
  // World: a prop or a light needs the one it was dropped on; a weather needs to be one the sky knows.
  if (payload === 'world:prop') return tile ? { type: 'prop', t, d: 1.2, tile, damage: 'bludgeoning' } : null;
  if (payload === 'world:light') return light ? { type: 'light', t, d: 1.5, light, turn: 'off' } : null;
  if (kind === 'wx') return WEATHERS.includes(value) ? { type: 'wx', t, d: 6, weather: value, strength: 0.7 } : null;
  // Pieces break a token: nothing to break without one.
  if (kind === 'frag') return FRAGMENT_PATTERNS[value] && on ? { type: 'frag', t, d: 1.5, on, frag: cleanFrag({ pattern: value }) } : null;
  // A finisher plays on a token, for its own length.
  if (kind === 'fin') { const f = finisherInfo(value); return f && on ? { type: 'fin', t, d: f.d, on, finisher: f.id, angle: 0, effects: true } : null; }
  return null;
}

// Where a payload dropped on a token lands, from the token's box {x, y, w, h} (map px): words just above its head,
// centred; pictures and effects at its centre. `grid`: the scene's square size, for the gap above the head. Null for
// a payload that does not place anything (a sound) or a box that is not a box.
export function tokenDropSpot(payload, box, grid = 100) {
  if (typeof payload !== 'string' || !box || !Number.isFinite(box.x) || !Number.isFinite(box.y)) return null;
  const w = Number.isFinite(box.w) ? box.w : 0, h = Number.isFinite(box.h) ? box.h : 0;
  const cx = box.x + w / 2;
  if (payload.startsWith('text:')) return { x: cx, y: box.y - (Number.isFinite(grid) && grid > 0 ? grid : 100) * 0.35 };
  if (payload.startsWith('sound:')) return null;
  return { x: cx, y: box.y + h / 2 };
}

// ---- The editor's idle frame: what the stage paint depends on ----
// The same string twice means nothing the stage shows changed: the edit (rev), the time, playing or paused (videos play
// or stop), the view and following, the
// pan target being forgotten (lastPan null asks for a pan), the screen, and how many tokens are on the scene.
export const paintSig = (e, screen, tokenCount) =>
  [e?.rev ?? 0, e?.t ?? 0, e?.playing ? 1 : 0, e?.held ? 1 : 0, e?.view, e?.follow ? 1 : 0, e?.holdView ? 1 : 0, e?.lastPan ?? '-', (screen ?? []).join('x'), tokenCount ?? 0].join('|');

// Whether a player (an active, non-GM user) is looking at the scene. `users`: game.users (or any iterable of users).
export function playersWatching(users, sceneId) {
  if (!sceneId) return false;
  const list = users?.contents ?? (users && typeof users[Symbol.iterator] === 'function' ? [...users] : []);
  return list.some((u) => u?.active && !u.isGM && u.viewedScene === sceneId);
}

// ---- Tokens: names for the rows; one the cutscene uses that is not on the scene is gone ----
// `placeables`: [{id, name, img}] for the tokens on the scene now.
export function tokenInfo(cs, placeables) {
  const out = {};
  for (const p of placeables ?? []) if (p?.id) out[p.id] = { name: String(p.name ?? ''), img: String(p.img ?? ''), gone: false };
  for (const id of Object.keys(cs?.tokens ?? {})) if (!out[id]) out[id] = { name: '', img: '', gone: true };
  return out;
}

// ---- Delete: whatever is selected comes out of the cutscene ----
// Any key goes, the first one too: the next key then opens the track. A token's last key takes the token out of
// the cutscene; with no camera key left, the cutscene keeps the view the players already have. True when one went.
export function deleteSelected(cs, sel) {
  if (!cs || !sel) return false;
  if (sel.kind === 'clip') {
    const i = cs.clips.findIndex((c) => c.id === sel.id);
    if (i < 0) return false;
    cs.clips.splice(i, 1);
    return true;
  }
  if (sel.kind === 'wait') {
    const before = cs.waits.length;
    cs.waits = cs.waits.filter((w) => w !== sel.t);
    return cs.waits.length !== before;
  }
  const list = sel.kind === 'cam' ? cs.cam : sel.kind === 'sun' ? cs.sun : sel.kind === 'tokkey' ? cs.tokens?.[sel.tok] : null;
  const i = list ? list.findIndex((k) => k.id === sel.id) : -1;
  if (i < 0) return false;
  list.splice(i, 1);
  if (sel.kind === 'tokkey' && !list.length) delete cs.tokens[sel.tok];
  return true;
}

// ---- Effects on tokens: attach one to a token, or leave it at a spot ----
// With a token id the effect follows that token. Without one it stays where it shows now (`centre`, the token's middle
// at the playhead), so detaching never makes it jump. True when the clip changed.
export function attachFx(clip, tokenId, centre) {
  if (!clip || clip.type !== 'fx') return false;
  const id = typeof tokenId === 'string' ? tokenId.trim() : '';
  if (id) {
    if (clip.on === id) return false;
    clip.on = id;
    return true;
  }
  if (!clip.on) return false;
  if (centre && Number.isFinite(centre.x) && Number.isFinite(centre.y)) { clip.x = Math.round(centre.x); clip.y = Math.round(centre.y); }
  delete clip.on;
  return true;
}

// ---- Pictures: a dropped picture fits the camera frame ----
// The size a picture of `media` {w, h} (its own pixels) gets so it takes at most `share` of the camera frame
// {w, h} (map px) either way; never enlarged past its own size. 1 when a size is unknown.
export const PICTURE_SHARE = 0.6;
export const PICTURE_MIN_SCALE = 0.05;
export function fitPicture(media, frame, share = PICTURE_SHARE) {
  const ok = (v) => Number.isFinite(v) && v > 0;
  if (!ok(media?.w) || !ok(media?.h) || !ok(frame?.w) || !ok(frame?.h)) return 1;
  const fit = Math.min(1, (frame.w * share) / media.w, (frame.h * share) / media.h);
  return Math.max(PICTURE_MIN_SCALE, Math.round(fit * 100) / 100);
}
