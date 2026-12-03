// The cutscene director on the table: its window, where cutscenes are kept, and the GM's own preview of one.
//
// The model (engines/cutscene/cutscene-model.mjs) says what a cutscene looks like at any moment, the panel
// (ui/cutscene-panel.mjs) draws the window; this wires both to Foundry. Nothing here runs at import time, so the pure
// part (stageAt, the present reducer, undo) can be tested in node; everything that touches Foundry, PIXI or the page
// sits inside functions.
//
// The GM edits shots; Play and Present compile them (compileShots) into the timeline everything below plays.
// Play here is the GM's preview: only this screen pans, only this screen's token pictures walk, effects and sounds play
// locally. Tokens are stand-ins: their pictures are held where the cutscene says, every frame, and put back exactly
// afterwards. No document is ever written by a preview.

import { ID } from "../core/model.mjs";
import {
  newCutscene, newShot, cameraAt, tokenAt, lineAt, titleAt, startsBetween, beatBetween, appearsBetween, clockAt,
  REVEAL_FADE_S, packCutscene, unpackCutscene, packTimeline, unpackTimeline, compileShots, shotStarts, shotsLength,
  cutsceneNote,
} from "../engines/cutscene/cutscene-model.mjs";
import { cutscenePanelHtml, esc } from "../ui/cutscene-panel.mjs";

// ---- Pure: what the screen shows at time t ----

// `view.tokens`: the ids of the tokens on the scene now (a Set). A token with no keys is left out, so the real one stays
// as it is; one no longer on the scene is left out too. No camera keys gives camera null: the camera stays put.
export function stageAt(cs, t, view = {}) {
  const live = view?.tokens;
  const tokens = {};
  for (const id of Object.keys(cs?.tokens || {})) {
    if (live && !live.has(id)) continue;
    const at = tokenAt(cs, id, t);
    if (at) tokens[id] = at;
  }
  return { camera: cameraAt(cs, t), tokens, line: lineAt(cs, t), title: titleAt(cs, t) };
}

// Moving the playhead by hand (a scrub, or pressing an item) pauses there. lastT follows t, so the next frame fires
// only what starts after the new time: nothing in the skipped stretch goes off at once, and no beat is passed over.
export const seek = (state, to) => ({ ...state, t: to, lastT: to, playing: false, heldAtBeat: false });

// Which hidden tokens the directing screen unhides between two frames: at the start of their fade, REVEAL_FADE_S before
// the visible key, so players (who cannot see a hidden token at all) watch the same 0 to 1 fade the model draws.
// revealWindow gives the (lo, hi] stretch of visible-key times to check. Frame after frame the stretches tile with no
// gap and no overlap, and a clock standing still checks nothing. The first frame after a present starts (from any
// point) also takes everything up to it: a reveal already passed, or one whose fade began at or before the start, is
// unhidden then, once.
export const revealWindow = (lastT, t, first) => [first ? -Infinity : lastT + REVEAL_FADE_S, t + REVEAL_FADE_S];
// The (t0, t1] stretch a presenting frame fires effects and sounds over. A tab in the background gets no frames, and on
// its return the clock has run on: only the last second goes off, not every effect and sound of the gap at once.
export const FIRE_CATCH_UP_S = 1;
export const fireWindow = (lastT, at) => [Math.max(lastT, at - FIRE_CATCH_UP_S), at];

export function revealsBetween(cs, t0, t1, first = false) {
  const [lo, hi] = revealWindow(t0, t1, first);
  return appearsBetween(cs, lo, hi);
}

// ---- Pure: presenting, as every screen runs it ----
//
// One state per screen: null when nothing is presented, else { by, sceneId, cs, startedAt, from, held, gmGoneSince }
// (by: the presenting GM's user id), and
// `ended` (a reason) once it is over, until the shell has put everything back. Messages come from the socket (only a
// GM's count) plus a { type: "tick" } every frame, which is where the screen notices the GM gone or the scene changed.

export const NO_GM_GRACE_MS = 5000;

// The time this screen shows. Every screen stops at the next beat by itself, so none runs past it while the GM's
// "hold" is on its way; the GM's "go" restarts from the beat (beats count only after `from`).
export function presentTime(state, now) {
  const at = clockAt(state, now);
  if (state.held) return at;
  const beat = beatBetween(state.cs, state.from, Infinity);
  return beat && at > beat.t ? beat.t : at;
}

function startState(message, held, by) {
  return {
    by,
    sceneId: message.sceneId,
    cs: unpackTimeline(message.cs),
    startedAt: Number(message.startedAt) || 0,
    from: Number(message.from) || 0,
    held: !!held,
    gmGoneSince: null,
  };
}

export function presentReducer(state, message, ctx = {}) {
  const type = message?.type;
  if (type === "cutscene-present" || type === "cutscene-state") {
    // Only a known GM sender starts one, and `by` is that verified sender, never anything the message says.
    if (!ctx.senderIsGM || !ctx.senderId || message.sceneId !== ctx.sceneId || !message.cs) return state;
    return startState(message, type === "cutscene-state" && message.held, ctx.senderId);
  }
  if (!state || state.ended) return state;
  // The GM presenting it asks again only after a reload, and then it has lost the cutscene: nobody would ever send go or
  // stop, so every screen ends now instead of waiting framed at a beat.
  if (type === "cutscene-ask") return state.by && ctx.senderId === state.by ? { ...state, ended: "no-director" } : state;
  if (type === "cutscene-hold" || type === "cutscene-go" || type === "cutscene-stop") {
    if (!ctx.senderIsGM || !ctx.senderId) return state;
    if (type === "cutscene-stop") return { ...state, ended: "stopped" };
    if (type === "cutscene-hold") return { ...state, held: true, from: Number(message.at) || 0 };
    return { ...state, held: false, startedAt: Number(message.startedAt) || 0, from: Number(message.from) || 0 };
  }
  if (type !== "tick") return state;
  if (ctx.sceneId !== state.sceneId) return { ...state, ended: "scene" };
  // Keyed off the GM presenting it when known (another GM being online does not help: only that one sends go and stop).
  const online = state.by && Array.isArray(ctx.activeIds) ? ctx.activeIds.includes(state.by) : !!ctx.gmOnline;
  if (online) {
    if (state.gmGoneSince != null) state = { ...state, gmGoneSince: null };
  } else {
    const since = state.gmGoneSince ?? ctx.now;
    if (ctx.now - since >= NO_GM_GRACE_MS) return { ...state, ended: "no-gm" };
    if (state.gmGoneSince == null) state = { ...state, gmGoneSince: since };
  }
  if (!state.held && presentTime(state, ctx.now) >= state.cs.length) return { ...state, ended: "done" };
  return state;
}

// ---- Pure: editing ----

// Undo keeps whole snapshots (the shots as JSON): a cutscene is small, and a snapshot can't drift from what it saved.
// Past `limit` the oldest one is forgotten.
export function undoStack(limit = 50) {
  let items = [];
  return {
    push(json) {
      items.push(json);
      if (items.length > limit) items = items.slice(items.length - limit);
    },
    pop: () => (items.length ? items.pop() : null),
    get size() { return items.length; },
    clear() { items = []; },
  };
}

// Where every token stands now, from the scene's token documents (an array, a Collection or any iterable): what the
// shots compile from. A document with no position is left out.
export function startPositions(sceneTokens) {
  const docs = sceneTokens?.contents ?? (sceneTokens && typeof sceneTokens[Symbol.iterator] === "function" ? [...sceneTokens] : []);
  const out = {};
  for (const d of docs) {
    if (!d?.id || !Number.isFinite(d.x) || !Number.isFinite(d.y)) continue;
    out[d.id] = { x: d.x, y: d.y, hidden: !!d.hidden };
  }
  return out;
}

// The shot the playhead is in. Held at a wait beat (the end of a shot), it is still the shot that just ended, not the
// next one starting at the same moment.
export function shotAt(starts, at, held = false) {
  let i = 0;
  while (i + 1 < starts.length && (held ? starts[i + 1] < at - 1e-6 : starts[i + 1] <= at + 1e-9)) i++;
  return i;
}

// An undo entry is the shots and the selected shot as they were just before an edit; reading one back gives them
// with the selection clamped to the shots and the playhead at that shot's start.
export const undoEntry = (shots, cur) => JSON.stringify({ shots, cur });
export function readUndo(json) {
  let v;
  try { v = JSON.parse(json); } catch { return null; }
  if (!v || !Array.isArray(v.shots)) return null;
  const n = v.shots.length;
  const cur = Math.min(Math.max(0, Math.floor(Number.isFinite(v.cur) ? v.cur : 0)), Math.max(0, n - 1));
  return { shots: v.shots, cur, t: shotStarts(v.shots)[cur] ?? 0 };
}

const MIN_DUR = 0.5;
// A shot lasts at least half a second, and its glide in runs from half a second to the whole shot.
export function clampShot(sh) {
  sh.dur = Math.max(MIN_DUR, Number.isFinite(sh.dur) ? sh.dur : 3);
  sh.glide = Math.min(sh.dur, Math.max(MIN_DUR, Number.isFinite(sh.glide) ? sh.glide : 1.5));
  return sh;
}

// The whole scene on the screen: centred on its rectangle, at the zoom that fits it, inside Foundry's zoom limits.
export function wideCam(rect, screen, minZoom, maxZoom) {
  const fit = Math.min(screen.w / rect.w, screen.h / rect.h);
  const lo = Number.isFinite(minZoom) ? minZoom : 0, hi = Number.isFinite(maxZoom) ? maxZoom : Infinity;
  return { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2, scale: Math.min(hi, Math.max(lo, fit)) };
}

// Where each token stands at the end, for "Tokens stay where it ends". A token still hidden in the cutscene at that
// moment (alpha 0) is left where it is, unless its document is visible now: then it vanished during the cutscene, and
// it is written hidden at its end position, or it would be left standing in view.
export function keptPositions(cs, endT, ids, scene) {
  const out = [];
  for (const [id, at] of Object.entries(stageAt(cs, endT, { tokens: ids ?? undefined }).tokens)) {
    const doc = scene?.tokens?.get?.(id);
    const x = Math.round(at.x), y = Math.round(at.y);
    if (!(at.alpha > 0)) {
      if (doc && !doc.hidden) out.push({ _id: id, x, y, hidden: true });
      continue;
    }
    if (doc && (doc.x !== x || doc.y !== y)) out.push({ _id: id, x, y });
  }
  return out;
}

// Whether the director's keepEnd write has reached this screen: every token's document either matches it (near
// enough: this screen's stop time can differ from the director's by a frame) or has changed since `start` (id ->
// { x, y, hidden } before). A hidden write counts by hidden too, since its position may not change at all.
export const KEEP_NEAR_PX = 4;
export function writesLanded(updates, start, get) {
  return updates.every((u) => {
    const d = get(u._id), s0 = start.get(u._id);
    if (!d || !s0) return true;
    const near = Math.abs(d.x - u.x) <= KEEP_NEAR_PX && Math.abs(d.y - u.y) <= KEEP_NEAR_PX;
    const hiddenOk = u.hidden === undefined || !!d.hidden === !!u.hidden;
    if (near && hiddenOk) return true;
    if (u.hidden !== undefined) return !!d.hidden !== !!s0.hidden && !!d.hidden === !!u.hidden;
    return d.x !== s0.x || d.y !== s0.y;
  });
}

// ---- What main.mjs lends the shell ----

let deps = { findRecipe: () => null, playLocal: () => null };

// Token pictures held by the cutscene right now. main.mjs's ConditionBody asks cutsceneHolds() and steps aside for
// these, or its breathing would write the picture back to the token's real spot every frame.
const held = new Map();
export const cutsceneHolds = (token) => held.has(token?.id) && held.get(token.id).token === token;

// ---- Storage: one scene flag, one entry per cutscene, its shots packed small ----

export function loadCutscenes(scene) {
  const stored = scene?.flags?.[ID]?.cutscenes;
  if (!stored || typeof stored !== "object") return {};
  const live = new Set((scene.tokens?.contents ?? [...(scene.tokens ?? [])]).map((t) => t.id));
  const out = {};
  for (const [id, raw] of Object.entries(stored)) {
    if (!raw || typeof raw !== "object") continue;
    out[id] = { ...unpackCutscene(raw, live), id };
  }
  return out;
}

// The whole entry is replaced, not merged: a token dropped from a shot would otherwise survive in the flag.
export function saveCutscene(scene, cs) {
  if (!scene || !cs?.id) return Promise.resolve();
  const packed = packCutscene(cs);
  const Replace = globalThis.foundry?.data?.operators?.ForcedReplacement;
  const value = Replace ? Replace.create(packed) : packed;
  // Stamped with the cutscene note, so the map's rebuilds (quiet-writes.mjs) skip it on every client.
  return scene.update({ [`flags.${ID}.cutscenes.${cs.id}`]: value }, cutsceneNote());
}

// Deleting one is quiet too (unsetFlag takes no options, so the deletion is written the way it writes it).
export function deleteCutscene(scene, id) {
  if (!scene || !id) return Promise.resolve();
  const del = globalThis._del ?? (globalThis.foundry?.data?.operators?.ForcedDeletion ? new globalThis.foundry.data.operators.ForcedDeletion() : null);
  const changes = del ? { flags: { [ID]: { cutscenes: { [id]: del } } } } : { [`flags.${ID}.cutscenes.-=${id}`]: null };
  return scene.update(changes, cutsceneNote());
}

// ---- Window state ----

let app = null;
let list = {};            // id -> cutscene (its shots), for the scene on the canvas
let currentId = null;
let cur = 0;              // the selected shot, kept valid on every change
let t = 0;
let playing = false;
let heldAtBeat = false;
let previewing = false;
let lastT = 0;
let liveIds = null;
let savedView = null;
let loop = null;
let hold = null;
let overlay = null;
let sounds = [];
// A map pick waiting for its click: { kind: "fx" | "frame", down, key, menu }.
let picking = null;
let saveTimer = null;
let saveScene = null;
let inWindow = false;
// The timeline the preview plays, compiled from the shots when Play starts, and where each shot starts in it.
let compiled = null;
let compiledStarts = [];
// Undo for the open cutscene: cleared when another is picked, a new one made, one deleted, or the scene changes.
let undo = undoStack();
// Text fields already snapshotted in this focus (once per focus, not per keystroke).
let typedIn = new WeakSet();
// A press inside the window that has not yet become a click: a redraw then would swallow the click.
let pressing = false;
let pendingRedraw = null;
// Presenting: the reducer's state; `directing` on the screen that sent it (it holds at beats, reveals, keeps the end).
let present = null;
let directing = false;
let presentLoop = null;
let presentLastT = 0;
let presentFirstFrame = false;
let presentView = null;
let visionTruth = null;
let blockers = null;
let frameEl = null;
let tearingDown = false;
let minimizedForPresent = false;
let cursorsShown = null;

const current = () => (currentId ? list[currentId] ?? null : null);
const sortedList = () => Object.values(list).sort((a, b) => String(a.name).localeCompare(String(b.name)));
const tokenInfo = () => {
  const out = {};
  for (const tk of globalThis.canvas?.tokens?.placeables ?? []) out[tk.id] = { name: tk.document?.name ?? tk.name ?? tk.id, w: tk.w, h: tk.h };
  return out;
};
const sceneStart = () => startPositions(globalThis.canvas?.scene?.tokens);

function screenSize() {
  const dims = globalThis.canvas?.screenDimensions;
  const w = Array.isArray(dims) && dims[0] > 0 ? dims[0] : globalThis.innerWidth || 1600;
  const h = Array.isArray(dims) && dims[1] > 0 ? dims[1] : globalThis.innerHeight || 900;
  return { w, h };
}

function sceneInfo() {
  const canvas = globalThis.canvas;
  const r = canvas?.dimensions?.sceneRect;
  const rect = r ? { x: r.x, y: r.y, w: r.width ?? r.w, h: r.height ?? r.h } : null;
  return { src: canvas?.scene?.background?.src ?? null, rect, screen: screenSize() };
}

function fixCur() {
  const n = current()?.shots?.length ?? 0;
  cur = Math.min(Math.max(0, Math.floor(Number.isFinite(cur) ? cur : 0)), Math.max(0, n - 1));
}

function panelHtml() {
  fixCur();
  return cutscenePanelHtml({
    list: sortedList(), cs: current(), cur, t, tokens: tokenInfo(), scene: sceneInfo(), start: sceneStart(),
    playing, held: heldAtBeat, canUndo: undo.size > 0, picking: picking?.kind ?? null,
  });
}

// The whole window again. A field that had focus (a length just changed with Enter or the spinner) gets it back.
function redraw() {
  pendingRedraw = null;
  const content = app?.element?.querySelector?.(".window-content");
  if (!content) return;
  const had = globalThis.document?.activeElement;
  const field = had && content.contains(had) ? had.dataset?.field : null;
  const index = field ? had.dataset.index : null;
  content.innerHTML = panelHtml();
  if (!field) return;
  const sel = `[data-field="${field}"]` + (index != null ? `[data-index="${index}"]` : "");
  const again = content.querySelector(`.animater-cutscene ${sel}`);
  try { again?.focus?.({ preventScroll: true }); } catch { /* not focusable */ }
}

// Only the toolbar again (Play/Pause, the clock, Undo); with `all` false just the Undo button's state.
function redrawTools(all = true) {
  const root = app?.element;
  if (!all) {
    const undoBtn = root?.querySelector?.('.animater-cutscene [data-act="undo"]');
    if (undoBtn) undoBtn.disabled = undo.size === 0;
    return;
  }
  const tools = root?.querySelector?.(".animater-cutscene .tools");
  const box = globalThis.document.createElement("template");
  box.innerHTML = panelHtml();
  const fresh = box.content.querySelector(".tools");
  if (tools && fresh) tools.replaceWith(fresh);
}

// Only the storyboard is drawn again (a card's caption after typing), so the inspector field being typed in survives.
function redrawBoard() {
  const root = app?.element;
  const board = root?.querySelector?.(".animater-cutscene .board");
  const undoBtn = root?.querySelector?.('.animater-cutscene [data-act="undo"]');
  const box = globalThis.document.createElement("template");
  box.innerHTML = panelHtml();
  const fresh = box.content.querySelector(".board");
  if (board && fresh) board.replaceWith(fresh);
  if (undoBtn) undoBtn.disabled = undo.size === 0;
}

// Drawn now, or once the press in the window has become its click (a field's change fires on the press that leaves it).
function redrawSoon(fn = redraw) {
  if (!pressing) { fn(); return; }
  if (pendingRedraw !== redraw) pendingRedraw = fn;
}

// Only the readout moves while playing; the rest is drawn when something changes.
function redrawClock() {
  const cs = current(), root = app?.element;
  if (!cs || !root) return;
  const time = root.querySelector(".animater-cutscene .time");
  const length = compiled && previewing ? compiled.length : shotsLength(cs.shots);
  if (time) time.textContent = `${t.toFixed(1)} / ${length.toFixed(1)} s`;
}

function scheduleSave() {
  const cs = current();
  if (!cs) return;
  saveScene = globalThis.canvas?.scene ?? null;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => flushSave(), 400);
}

function flushSave() {
  if (!saveTimer) return;
  clearTimeout(saveTimer);
  saveTimer = null;
  const scene = saveScene, cs = current();
  saveScene = null;
  if (!scene || !cs || scene !== globalThis.canvas?.scene) return;
  saveCutscene(scene, cs).catch((error) => console.warn("Animater | cutscene save", error));
}

function reload() {
  list = loadCutscenes(globalThis.canvas?.scene);
  if (!list[currentId]) currentId = sortedList()[0]?.id ?? null;
  cur = 0;
  t = 0;
  undo.clear();
}

// ---- The GM's preview ----

const applyHold = () => {
  for (const [id, h] of held) {
    const token = h.token;
    if (!token || token.destroyed || !token.mesh || token.mesh.destroyed) { held.delete(id); continue; }
    const { x, y, alpha } = h.at;
    token.position.set(x, y);
    token.mesh.position.set(x + token.w / 2, y + token.h / 2);
    // The cutscene's alpha is absolute (times the token's own configured opacity), not times the look the token had when
    // it was grabbed: a token grabbed while hidden (0 on a player, 0.5 on the GM) must still fade in fully.
    const own = Number.isFinite(token.document?.alpha) ? token.document.alpha : 1;
    token.mesh.alpha = own * alpha;
    // The picture is only the mesh: the nameplate, border, bars and effect icons live on the token itself, so a
    // stand-in that is not there yet fades and hides those too.
    token.alpha = alpha;
    token.renderable = h.renderable && alpha > 0;
  }
};

function holdTokens(tokens) {
  const canvas = globalThis.canvas;
  for (const id of [...held.keys()]) if (!(id in tokens)) releaseToken(id);
  for (const [id, at] of Object.entries(tokens)) {
    const token = canvas?.tokens?.get?.(id);
    if (!token?.mesh) continue;
    let h = held.get(id);
    if (!h || h.token !== token) {
      h = { token, x: token.position.x, y: token.position.y, meshX: token.mesh.position.x, meshY: token.mesh.position.y, alpha: token.mesh.alpha, tokenAlpha: token.alpha, renderable: token.renderable, docX: token.document?.x, docY: token.document?.y, hidden: !!token.document?.hidden, at };
      held.set(id, h);
    }
    h.at = at;
  }
  // Foundry and Animater's own body both write the picture back each frame; this runs after them and before the draw.
  if (held.size && !hold && canvas?.app?.ticker) {
    hold = applyHold;
    canvas.app.ticker.add(hold, null, globalThis.PIXI?.UPDATE_PRIORITY?.NORMAL ?? 0);
  }
  applyHold();
}

function releaseToken(id) {
  const h = held.get(id);
  held.delete(id);
  const token = h?.token;
  if (!token || token.destroyed) return;
  try {
    // Back where it stood, unless its document moved meanwhile (the cutscene's end written to it): then where the
    // document now is, or the old spot would show for a frame or two before Foundry's own refresh.
    const doc = token.document;
    const moved = doc && Number.isFinite(doc.x) && Number.isFinite(doc.y) && (doc.x !== h.docX || doc.y !== h.docY);
    const x = moved ? doc.x : h.x, y = moved ? doc.y : h.y;
    token.position.set(x, y);
    if (token.mesh && !token.mesh.destroyed) {
      if (moved) token.mesh.position.set(x + token.w / 2, y + token.h / 2); else token.mesh.position.set(h.meshX, h.meshY);
    }
    // The alphas saved at the grab were the hidden look if the cutscene revealed the token meanwhile: then Foundry's own
    // target alpha for it now, or it would blink out for a frame before the refresh.
    const revealed = h.hidden && !token.document?.hidden;
    token.alpha = revealed ? (token._getTargetAlpha?.() ?? 1) : h.tokenAlpha;
    if (token.mesh && !token.mesh.destroyed) token.mesh.alpha = revealed ? token.alpha * (token.document?.alpha ?? 1) : h.alpha;
    token.renderable = h.renderable;
    token.renderFlags?.set?.({ refreshPosition: true, refreshMesh: true, refreshState: true, refreshVisibility: true });
  } catch { /* the token went away meanwhile */ }
}

const OVERLAY_CSS = `
#animater-cutscene-overlay { position: fixed; inset: 0; pointer-events: none; z-index: 99990; }
#animater-cutscene-overlay .an-cs-line { position: absolute; left: 50%; bottom: 14%; transform: translateX(-50%); max-width: 70%; text-align: center; font: 22px Georgia, serif; color: #f4ead6; text-shadow: 0 2px 6px #000; background: #000a; padding: 4px 12px; border-radius: 4px; opacity: 0; transition: opacity .35s; }
#animater-cutscene-overlay .an-cs-line b { color: #c9a26b; font-weight: normal; font-style: italic; }
#animater-cutscene-overlay .an-cs-title { position: absolute; left: 50%; top: 30%; transform: translate(-50%, -50%); font: 40px Georgia, serif; letter-spacing: 3px; color: #f4ead6; text-shadow: 0 3px 10px #000; opacity: 0; transition: opacity .6s; white-space: nowrap; }
#animater-cutscene-overlay .on { opacity: 1; }
body.animater-cutscene-on #animater-cutscene-overlay .an-cs-line { bottom: 3.5vh; background: none; }
`;

function showOverlay(line, title) {
  const doc = globalThis.document;
  if (!doc?.createElement) return;
  if (!overlay) {
    if (!line && !title) return;
    overlay = doc.createElement("div");
    overlay.id = "animater-cutscene-overlay";
    overlay.innerHTML = `<style>${OVERLAY_CSS}</style><div class="an-cs-line"></div><div class="an-cs-title"></div>`;
    doc.body.append(overlay);
  }
  const lineEl = overlay.querySelector(".an-cs-line"), titleEl = overlay.querySelector(".an-cs-title");
  lineEl.classList.toggle("on", !!line);
  titleEl.classList.toggle("on", !!title);
  // In the GM's preview the director window sits low on the screen: the subtitle goes just above it, not under it.
  // Presenting, the line sits in the bottom bar instead (the window is hidden then).
  const box = !present && app?.rendered && !app.minimized ? app.element?.getBoundingClientRect?.() : null;
  const tall = globalThis.innerHeight || 900;
  lineEl.style.bottom = box && box.top < tall * 0.9 ? `${Math.round(tall - box.top + 12)}px` : "";
  if (line) {
    const html = (line.who ? `<b>${esc(line.who)}:</b> ` : "") + esc(line.text);
    if (lineEl.innerHTML !== html) lineEl.innerHTML = html;
  }
  if (title && titleEl.textContent !== String(title.text ?? "")) titleEl.textContent = String(title.text ?? "");
}

export function paint(stage) {
  const canvas = globalThis.canvas;
  if (stage.camera && canvas?.ready) {
    try { canvas.pan({ x: stage.camera.x, y: stage.camera.y, scale: stage.camera.scale }); } catch { /* canvas going away */ }
  }
  holdTokens(stage.tokens);
  showOverlay(stage.line, stage.title);
}

export function releaseStage() {
  const ticker = globalThis.canvas?.app?.ticker;
  if (hold) { try { ticker?.remove(hold); } catch { /* canvas gone */ } hold = null; }
  for (const id of [...held.keys()]) releaseToken(id);
  try { overlay?.remove(); } catch { /* already gone */ }
  overlay = null;
}

// An effect names an Animater recipe (by id or name) or a file to play as one asset; either plays on this screen only.
function fireEffect(fx) {
  const canvas = globalThis.canvas;
  const token = fx.attach ? canvas?.tokens?.get?.(fx.attach) : null;
  if (fx.attach && !token) return;
  const spot = token ?? (Number.isFinite(fx.x) && Number.isFinite(fx.y) ? { x: fx.x, y: fx.y } : null);
  const name = String(fx.effect ?? "").trim();
  if (!spot || !name) return;
  const recipe = (() => { try { return deps.findRecipe(name); } catch { return null; } })();
  if (recipe) {
    try { Promise.resolve(deps.playLocal(recipe, { source: spot, targets: [spot] })).catch((error) => console.warn(`Animater | cutscene effect "${name}"`, error)); }
    catch (error) { console.warn(`Animater | cutscene effect "${name}"`, error); }
    return;
  }
  const Sequence = globalThis.Sequence;
  if (!Sequence || !/[./\\]/.test(name)) { console.warn(`Animater | cutscene effect "${name}": no such recipe or file`); return; }
  try {
    const effect = new Sequence({ moduleName: ID }).effect().file(name);
    if (token) effect.attachTo(token); else effect.atLocation(spot);
    effect.duration(Math.max(300, (Number(fx.d) || 1.5) * 1000));
    void effect.play({ local: true })?.catch?.((error) => console.warn(`Animater | cutscene effect "${name}"`, error));
  } catch (error) { console.warn(`Animater | cutscene effect "${name}"`, error); }
}

function fireSound(sound) {
  const src = String(sound.src ?? "").trim();
  const helper = globalThis.foundry?.audio?.AudioHelper;
  if (!src || !helper) return;
  try {
    const playing = helper.play({ src, volume: Number.isFinite(sound.volume) ? sound.volume : 0.8, loop: false }, false);
    sounds.push(playing);
    Promise.resolve(playing).catch((error) => console.warn(`Animater | cutscene sound "${src}"`, error));
  } catch (error) { console.warn(`Animater | cutscene sound "${src}"`, error); }
}

export function fire(cs, t0, t1) {
  for (const fx of startsBetween(cs.effects, t0, t1)) fireEffect(fx);
  for (const sound of startsBetween(cs.sounds, t0, t1)) fireSound(sound);
}

function stopSounds() {
  for (const p of sounds) Promise.resolve(p).then((s) => s?.stop?.()).catch(() => {});
  sounds = [];
}

// The preview's ticker callback: a throw stops the preview (see presentFrame) rather than the canvas.
function frame() {
  try { frameBody(); } catch (error) {
    console.error("Animater | cutscene preview frame failed; stopping the preview", error);
    try { stopPreview(); redraw(); } catch (again) {
      console.error("Animater | cutscene preview stop after a failed frame", again);
      if (loop) { try { globalThis.canvas?.app?.ticker?.remove(loop); } catch { /* canvas gone */ } loop = null; }
      previewing = false;
    }
  }
}


function frameBody() {
  const ticker = globalThis.canvas?.app?.ticker;
  if (!current() || !compiled || !previewing) { stopPreview(); return; }
  if (playing) {
    let next = t + Math.min(0.1, (ticker?.deltaMS ?? 16) / 1000);
    const beat = beatBetween(compiled, t, next);
    if (beat) { next = beat.t; playing = false; heldAtBeat = true; }
    fire(compiled, lastT, next);
    lastT = next;
    t = next;
    if (t >= compiled.length) { t = compiled.length; stopPreview(); redraw(); return; }
    // The selected shot follows the playhead; the window is drawn again only when it changes.
    const at = shotAt(compiledStarts, t, heldAtBeat);
    if (at !== cur) { cur = at; redraw(); } else if (beat) redraw();
  }
  paint(stageAt(compiled, t, { tokens: liveIds }));
  redrawClock();
}

function startPreview() {
  const canvas = globalThis.canvas;
  if (previewing || present || !canvas?.ready || !canvas.app?.ticker) return false;
  previewing = true;
  liveIds = new Set((canvas.tokens?.placeables ?? []).map((tk) => tk.id));
  savedView = { x: canvas.stage.pivot.x, y: canvas.stage.pivot.y, scale: canvas.stage.scale.x };
  loop = frame;
  canvas.app.ticker.add(loop, null, globalThis.PIXI?.UPDATE_PRIORITY?.NORMAL ?? 0);
  return true;
}

function stopPreview() {
  const canvas = globalThis.canvas;
  playing = false;
  heldAtBeat = false;
  if (!previewing) return;
  previewing = false;
  if (loop) { try { canvas?.app?.ticker?.remove(loop); } catch { /* canvas gone */ } loop = null; }
  releaseStage();
  stopSounds();
  if (savedView && canvas?.ready) { try { canvas.pan(savedView); } catch { /* canvas going away */ } }
  savedView = null;
  liveIds = null;
}

// Play compiles the shots as the tokens stand now and plays from the selected shot; Pause and Continue keep that.
function pressPlay() {
  const cs = current();
  if (!cs?.shots?.length || present) return;
  if (heldAtBeat) { heldAtBeat = false; playing = true; lastT = t; redraw(); return; }
  if (playing) { playing = false; redraw(); return; }
  if (!previewing) {
    stopPicking();
    fixCur();
    compiled = compileShots(cs, sceneStart());
    compiledStarts = shotStarts(cs.shots);
    t = compiledStarts[cur] ?? 0;
    if (!startPreview()) return;
  }
  // Things placed right where Play starts go off too.
  lastT = t - 1e-6;
  playing = true;
  redraw();
}

// Stop goes back to the start of the selected shot.
function pressStop() {
  stopPreview();
  fixCur();
  t = shotStarts(current()?.shots)[cur] ?? 0;
  redraw();
}

// ---- Presenting to everyone ----
//
// The GM's screen sends "present" with the start on the server clock; every screen (the GM's too) then runs the same
// timeline from its own server clock, with the same paint/fire/hold machinery as the preview. Only the directing screen
// writes anything: the hold at a beat, the unhide at a reveal, and the end positions when the tokens stay.

const PRESENT_TYPES = new Set(["cutscene-present", "cutscene-hold", "cutscene-go", "cutscene-stop", "cutscene-state"]);
const serverNow = () => globalThis.game?.time?.serverTime ?? Date.now();

// `senderId`: the user the socket says sent it (this client's own id for its own messages). No sender is never a GM.
function ctxFor(senderId) {
  const game = globalThis.game;
  return {
    senderId: senderId ?? null,
    senderIsGM: senderId ? !!game?.users?.get?.(senderId)?.isGM : false,
    gmOnline: !!game?.users?.activeGM,
    activeIds: (game?.users?.contents ?? [...(game?.users ?? [])]).filter((u) => u?.active).map((u) => u.id),
    sceneId: globalThis.canvas?.scene?.id ?? null,
    now: serverNow(),
  };
}

const BIG_CUTSCENE_BYTES = 300 * 1024;
// A cutscene goes over the socket whole, compiled; a very long one can be heavy for slow connections.
function warnIfBig(packed) {
  try {
    const size = JSON.stringify(packed).length;
    if (size > BIG_CUTSCENE_BYTES) console.warn(`Animater | cutscene "${packed?.name ?? ""}" is ${Math.round(size / 1024)} KB over the socket; a very long cutscene is heavy for slow connections.`);
  } catch { /* unmeasurable: send it anyway */ }
  return packed;
}

function emit(message) {
  try { globalThis.game?.socket?.emit(`module.${ID}`, message); } catch (error) { console.warn("Animater | cutscene message", error); }
}

// A message this screen sends goes to the others by socket and to itself here (the socket does not echo).
function sendAndApply(message) {
  emit(message);
  receive(message, globalThis.game?.user?.id ?? null);
}

function receive(message, senderId) {
  const ctx = ctxFor(senderId);
  // A new present while one runs: the old one ends first, then the new one starts clean.
  if (message.type === "cutscene-present" && present && ctx.senderIsGM && message.sceneId === ctx.sceneId) applyPresent({ ...present, ended: "replaced" });
  applyPresent(presentReducer(present, message, ctx), message.type === "cutscene-present");
}

// main.mjs hands every "cutscene-…" socket message here, with the sender's user id.
export function cutsceneHeard(data, senderId) {
  const type = data?.type;
  if (type === "cutscene-ask") {
    if (directing) answerAsk(senderId);
    else if (present) receive(data, senderId);
    return;
  }
  if (type === "cutscene-state" && data.to && data.to !== globalThis.game?.user?.id) return;
  if (!PRESENT_TYPES.has(type)) return;
  receive(data, senderId);
}

// A screen that joins late asks; the screen directing it answers with where it is now.
export const ASK_REPLY_MS = 2000;
export const askAllowed = (last, senderId, now) => !(now - (last.get(senderId) ?? -Infinity) < ASK_REPLY_MS);
const lastAnswered = new Map();
function answerAsk(senderId) {
  if (!directing || !present || present.ended || !senderId) return;
  // At most one answer per asking user every ASK_REPLY_MS: a whole cutscene goes out with each one.
  const now = Date.now();
  if (!askAllowed(lastAnswered, senderId, now)) return;
  lastAnswered.set(senderId, now);
  emit({ type: "cutscene-state", to: senderId, sceneId: present.sceneId, cs: warnIfBig(packTimeline(present.cs)), startedAt: present.startedAt, from: present.from, held: present.held });
}

function applyPresent(next, fresh = false) {
  const was = present;
  if (next === was) return;
  present = next;
  if (!next) return;
  if (next.ended) { void finishPresent(next); return; }
  if (!presentLoop) beginPresent(next, fresh);
  else if (!was || was.held !== next.held) drawFrame();
}

const FRAME_CSS = `
body.animater-cutscene-on #ui-left, body.animater-cutscene-on #ui-right, body.animater-cutscene-on #hotbar,
body.animater-cutscene-on #players, body.animater-cutscene-on #sidebar, body.animater-cutscene-on #pause,
body.animater-cutscene-player #notifications, body.animater-cutscene-player #ui-top,
body.animater-cutscene-player .application, body.animater-cutscene-player .window-app { visibility: hidden !important; }
#animater-cutscene-frame { position: fixed; inset: 0; pointer-events: none; z-index: 99980; }
#animater-cutscene-frame .bar { position: absolute; left: 0; right: 0; height: 11vh; background: #000; }
#animater-cutscene-frame .bar.top { top: 0; display: flex; align-items: center; justify-content: center; }
#animater-cutscene-frame .bar.bottom { bottom: 0; }
#animater-cutscene-frame .wait { color: #f4ead6; font: 34px Georgia, serif; letter-spacing: 4px; opacity: 0; transition: opacity .3s; }
#animater-cutscene-frame.held .wait { opacity: .8; }
#animater-cutscene-frame .gm { position: absolute; right: 16px; top: 50%; transform: translateY(-50%); display: flex; gap: 6px; pointer-events: auto; }
#animater-cutscene-frame .gm button { background: #2a2c33; color: #ddd; border: 1px solid #45474f; border-radius: 6px; padding: 5px 12px; cursor: pointer; font: 13px system-ui, sans-serif; width: auto; line-height: normal; }
#animater-cutscene-frame .gm button.go { background: #6b4f2a; border-color: #a77b3f; color: #fff; display: none; }
#animater-cutscene-frame.held .gm button.go { display: inline-block; }
`;

function onFrameClick(event) {
  const act = event.target?.closest?.("[data-cs]")?.dataset?.cs;
  if (act === "go") pressContinue();
  else if (act === "stop") stopPresenting();
}

function drawFrame() {
  const doc = globalThis.document;
  if (!doc?.createElement) return;
  if (!frameEl) {
    frameEl = doc.createElement("div");
    frameEl.id = "animater-cutscene-frame";
    const gm = globalThis.game?.user?.isGM
      ? '<span class="gm"><button class="go" data-cs="go">▶ Continue</button><button data-cs="stop">■ Stop</button></span>' : "";
    frameEl.innerHTML = `<style>${FRAME_CSS}</style><div class="bar top"><span class="wait">…</span>${gm}</div><div class="bar bottom"></div>`;
    frameEl.addEventListener("click", onFrameClick);
    doc.body.append(frameEl);
    doc.body.classList.add("animater-cutscene-on");
    // Players' open windows (sheets, journals, a login dialog) would sit over the framed view.
    if (!globalThis.game?.user?.isGM) {
      doc.body.classList.add("animater-cutscene-player");
      // Other users' cursors (and their name labels) are drawn on the canvas, not in the page: hidden there.
      const cursors = globalThis.canvas?.controls?.cursors;
      if (cursors && cursorsShown == null) { cursorsShown = cursors.visible; cursors.visible = false; }
    }
  }
  frameEl.classList.toggle("held", !!present?.held);
}

function removeFrame() {
  try { frameEl?.remove(); } catch { /* already gone */ }
  frameEl = null;
  globalThis.document?.body?.classList?.remove("animater-cutscene-on", "animater-cutscene-player");
  if (cursorsShown != null) {
    const cursors = globalThis.canvas?.controls?.cursors;
    try { if (cursors && !cursors.destroyed) cursors.visible = cursorsShown; } catch { /* canvas gone */ }
    cursorsShown = null;
  }
}

// Player input does not move the camera while it runs: the board's wheel, presses and menu, and the pan/zoom keys.
function blockInput() {
  if (blockers) return;
  const canvas = globalThis.canvas;
  const onBoard = (e) => e.target === canvas?.app?.view || !!e.target?.closest?.("#board");
  const block = (e) => { if (onBoard(e)) { e.stopImmediatePropagation(); e.preventDefault(); } };
  const keys = new Set();
  for (const action of ["panUp", "panDown", "panLeft", "panRight", "zoomIn", "zoomOut"]) {
    let bound = [];
    try { bound = globalThis.game?.keybindings?.get?.("core", action) ?? []; } catch { /* no such binding */ }
    for (const b of bound) if (b?.key) keys.add(b.key);
  }
  const key = (e) => {
    if (e.target?.closest?.("input, textarea, select, [contenteditable]")) return;
    if (keys.has(e.code)) { e.stopImmediatePropagation(); e.preventDefault(); }
  };
  blockers = { block, key };
  for (const type of ["wheel", "pointerdown", "contextmenu"]) globalThis.addEventListener(type, block, { capture: true, passive: false });
  globalThis.addEventListener("keydown", key, true);
  globalThis.addEventListener("keyup", key, true);
}

function unblockInput() {
  if (!blockers) return;
  for (const type of ["wheel", "pointerdown", "contextmenu"]) globalThis.removeEventListener(type, blockers.block, { capture: true });
  globalThis.removeEventListener("keydown", blockers.key, true);
  globalThis.removeEventListener("keyup", blockers.key, true);
  blockers = null;
}

// Vision is suspended on this screen only (a source change, no database write): every token that isn't hidden shows,
// darkness does not black out the ground, and fog exploration pauses. `visionTruth.value` follows the scene's real
// setting: if the GM changes it meanwhile, the update hook notes the new value and suspends it again.
function refreshVision() {
  const canvas = globalThis.canvas;
  if (!canvas?.ready) return;
  try {
    canvas.perception.initialize();
    for (const token of canvas.tokens?.placeables ?? []) token.initializeVisionSource?.();
  } catch (error) { console.warn("Animater | cutscene vision", error); }
}

function suspendVision() {
  const scene = globalThis.canvas?.scene;
  if (!scene || visionTruth) return;
  visionTruth = { sceneId: scene.id, value: scene._source?.tokenVision };
  if (scene._source?.tokenVision === false) return;
  scene.updateSource({ tokenVision: false });
  refreshVision();
}

function restoreVision() {
  const truth = visionTruth;
  visionTruth = null;
  if (!truth) return;
  const scene = globalThis.game?.scenes?.get?.(truth.sceneId);
  if (!scene || scene._source?.tokenVision === truth.value) return;
  try { scene.updateSource({ tokenVision: truth.value }); } catch (error) { console.warn("Animater | cutscene vision", error); }
  if (!tearingDown && globalThis.canvas?.scene === scene) refreshVision();
}

function onSceneUpdate(scene, changes) {
  if (!visionTruth || scene?.id !== visionTruth.sceneId || !changes || !("tokenVision" in changes)) return;
  visionTruth.value = changes.tokenVision;
  if (scene._source?.tokenVision !== false) { scene.updateSource({ tokenVision: false }); refreshVision(); }
}

function beginPresent(state, fresh) {
  const canvas = globalThis.canvas;
  if (!canvas?.ready || !canvas.app?.ticker) { present = null; return; }
  stopPreview();
  stopPicking();
  liveIds = new Set((canvas.tokens?.placeables ?? []).map((tk) => tk.id));
  presentView = { x: canvas.stage.pivot.x, y: canvas.stage.pivot.y, scale: canvas.stage.scale.x };
  // A fresh present fires what sits right at its start; a late joiner fires only what is still ahead.
  presentLastT = (fresh ? state.from : presentTime(state, serverNow())) - 1e-6;
  presentFirstFrame = true;
  drawFrame();
  blockInput();
  suspendVision();
  presentLoop = presentFrame;
  canvas.app.ticker.add(presentLoop, null, globalThis.PIXI?.UPDATE_PRIORITY?.NORMAL ?? 0);
  if (app?.rendered) {
    redraw();
    // The director window folds to its header for the cutscene and comes back afterwards (if it was open).
    if (!app.minimized) { minimizedForPresent = true; void app.minimize?.()?.catch?.(() => {}); }
  }
}

// A throw inside a ticker callback stops the whole canvas: a frame that throws ends the present (or the preview) instead,
// putting everything back the way any other end does. The ticker callback is removed by that end, so it logs once.
function presentFrame() {
  try { presentFrameBody(); } catch (error) {
    console.error("Animater | cutscene frame failed; ending the cutscene", error);
    try {
      if (directing) emit({ type: "cutscene-stop" });
      if (present && !present.ended) applyPresent({ ...present, ended: "error" });
      else if (presentLoop) { globalThis.canvas?.app?.ticker?.remove(presentLoop); presentLoop = null; }
    } catch (again) { console.error("Animater | cutscene end after a failed frame", again); }
  }
}

function presentFrameBody() {
  if (!present) return;
  const now = serverNow();
  const next = presentReducer(present, { type: "tick" }, ctxFor(null));
  // Reaching the end still plays the stretch up to it (fire, reveal, paint at the length) before it finishes.
  const done = next?.ended === "done";
  if (!done) {
    applyPresent(next);
    if (!present || present.ended) return;
  }
  const s = present;
  const at = Math.min(presentTime(s, now), s.cs.length);
  if (directing) {
    for (const id of revealsBetween(s.cs, presentLastT, at, presentFirstFrame)) reveal(id);
    presentFirstFrame = false;
    if (!s.held && !done) {
      const beat = beatBetween(s.cs, s.from, Infinity);
      if (beat && clockAt(s, now) >= beat.t) sendAndApply({ type: "cutscene-hold", at: beat.t });
    }
  }
  fire(s.cs, ...fireWindow(presentLastT, at));
  presentLastT = Math.max(presentLastT, at);
  paint(stageAt(s.cs, at, { tokens: liveIds }));
  if (done) applyPresent(next);
}

// The one real change a cutscene always makes: a hidden token that fades in is unhidden for good.
function reveal(id) {
  const doc = globalThis.canvas?.scene?.tokens?.get?.(id);
  if (!doc?.hidden) return;
  // No Foundry fade: it animates the token's alpha over a second at a priority after the hold, and the cutscene has
  // already faded it in (checked live: without this the player saw a second fade from 0 after the reveal).
  doc.update({ hidden: false }, { animate: false }).catch((error) => console.warn("Animater | cutscene reveal", error));
}

function pressContinue() {
  if (!present?.held || !globalThis.game?.user?.isGM) return;
  sendAndApply({ type: "cutscene-go", startedAt: serverNow(), from: present.from });
}

// A GM's Stop always goes out, even from a screen that has no cutscene running (say, after a reload): screens still
// framed by a cutscene this one lost track of end on it.
function stopPresenting() {
  if (!globalThis.game?.user?.isGM) return;
  if (present) sendAndApply({ type: "cutscene-stop" });
  else emit({ type: "cutscene-stop" });
}

// Ends on every screen the same way: bars and UI back, vision back, camera back, stand-ins back. When the tokens stay,
// the directing screen writes where they are at the moment it ended (the end, or wherever Stop caught them) in one
// update, while they are still held there, and only then lets go of them, so nothing jumps back and forth. A token that
// vanished in the cutscene is written hidden in that same update.
async function finishPresent(state) {
  const canvas = globalThis.canvas;
  const director = directing;
  directing = false;
  present = null;
  if (presentLoop) { try { canvas?.app?.ticker?.remove(presentLoop); } catch { /* canvas gone */ } presentLoop = null; }
  const endT = state.ended === "done" ? state.cs.length : Math.max(0, presentLastT);
  const ids = liveIds;
  liveIds = null;
  unblockInput();
  removeFrame();
  restoreVision();
  stopSounds();
  if (presentView && canvas?.ready && !tearingDown) { try { canvas.pan(presentView); } catch { /* canvas going away */ } }
  presentView = null;
  const scene = globalThis.game?.scenes?.get?.(state.sceneId);
  const updates = state.cs.keepEnd ? keptPositions(state.cs, endT, ids, scene) : [];
  if (director && updates.length) {
    // The GM staged the path, walls and all: without these Foundry v14 stops the move at the first wall (checked live).
    const options = { animate: false, teleport: true, constrainOptions: { ignoreWalls: true, ignoreCost: true } };
    try { await scene.updateEmbeddedDocuments("Token", updates, options); } catch (error) { console.warn("Animater | cutscene keep end", error); }
  } else if (updates.length && !tearingDown && state.ended !== "no-director" && state.ended !== "no-gm") {
    // Every other screen keeps holding until the director's write reaches it (or 3 s pass), so the stand-ins do not snap
    // back to their documents and then jump to the end when the write arrives.
    await writesArrived(scene, updates, KEEP_WAIT_MS);
  }
  if (!present && !previewing) releaseStage();
  if (director) globalThis.ui?.notifications?.info(state.cs.keepEnd ? "Tokens stay where the cutscene left them" : "Tokens back where they stood");
  if (app?.rendered) {
    redraw();
    if (minimizedForPresent && app.minimized && !present) void app.maximize?.()?.catch?.(() => {});
  }
  if (!present) minimizedForPresent = false;
}

const KEEP_WAIT_MS = 3000;
// Resolves once the director's write has landed on this screen (writesLanded) or after `ms`.
function writesArrived(scene, updates, ms) {
  const get = (id) => scene?.tokens?.get?.(id);
  const start = new Map(updates.map((u) => { const d = get(u._id); return [u._id, d ? { x: d.x, y: d.y, hidden: !!d.hidden } : null]; }));
  const landed = () => writesLanded(updates, start, get);
  return new Promise((resolve) => {
    // Already there (the write beat this screen's own end): no waiting on an update that has come and gone.
    if (landed()) { resolve(); return; }
    const Hooks = globalThis.Hooks;
    let hook = null, timer = null;
    const done = () => { if (hook != null) Hooks?.off?.("updateToken", hook); clearTimeout(timer); resolve(); };
    hook = Hooks?.on?.("updateToken", () => { if (landed()) done(); }) ?? null;
    timer = setTimeout(done, ms);
  });
}

function findCutscene(nameOrId) {
  const all = app?.rendered ? list : loadCutscenes(globalThis.canvas?.scene);
  const wanted = String(nameOrId ?? "").trim().toLowerCase();
  const cs = all[nameOrId] ?? Object.values(all).find((c) => String(c.name).trim().toLowerCase() === wanted);
  return { all, cs: cs ?? null };
}

// Compiled from the shots as the tokens stand now, and sent compiled: every screen plays the same timeline.
function presentCutscene(cs) {
  const game = globalThis.game, canvas = globalThis.canvas;
  if (!game?.user?.isGM || !canvas?.ready || !canvas.scene || !cs?.shots?.length) return false;
  stopPreview();
  stopPicking();
  if (app?.rendered) flushSave();
  if (present) applyPresent({ ...present, ended: "replaced" });
  const timeline = compileShots(cs, sceneStart());
  directing = true;
  sendAndApply({ type: "cutscene-present", sceneId: canvas.scene.id, cs: warnIfBig(packTimeline(timeline)), startedAt: serverNow(), from: 0 });
  if (!present) directing = false;
  return !!present;
}

// ---- Editing ----

const editable = () => !present;
const zoomLimits = () => {
  const c = globalThis.CONFIG?.Canvas;
  return [Number.isFinite(c?.minZoom) ? c.minZoom : 0.1, Number.isFinite(c?.maxZoom) ? c.maxZoom : 3];
};
const clampZoom = (s) => { const [lo, hi] = zoomLimits(); return Math.min(hi, Math.max(lo, s)); };

function cameraNow() {
  const stage = globalThis.canvas?.stage;
  if (!stage) return null;
  return { x: Math.round(stage.pivot.x), y: Math.round(stage.pivot.y), scale: Math.round(stage.scale.x * 1000) / 1000 };
}

function snapshot() {
  const cs = current();
  if (cs) undo.push(undoEntry(cs.shots, cur));
}

// Every edit goes through here: the change to shot `i` (the selected one unless given), then, only if something did
// change, the snapshot of how it was, the clamps, a save, and the preview stopped (it plays a compiled copy). `fn`
// returns false to change nothing after all; a change that leaves the shots as they were counts as nothing too.
function edit(fn, { i = cur, draw = redraw } = {}) {
  const cs = current();
  if (!cs || !editable()) return;
  const sh = cs.shots[i] ?? null;
  const before = undoEntry(cs.shots, cur), curBefore = cur;
  if (fn(cs, sh) === false) return;
  for (const s of cs.shots) clampShot(s);
  fixCur();
  if (undoEntry(cs.shots, curBefore) === before) { cur = curBefore; return; }
  undo.push(before);
  const stopped = previewing;
  stopPreview();
  scheduleSave();
  redrawSoon(draw);
  if (stopped && draw !== redraw) redrawSoon();
}

function doUndo() {
  const cs = current();
  if (!cs || !editable()) return;
  const json = undo.pop();
  if (json == null) return;
  const back = readUndo(json);
  if (!back) return;
  stopPreview();
  stopPicking();
  cs.shots = back.shots;
  cur = back.cur;
  t = back.t;
  scheduleSave();
  redraw();
}

function insertShot(cam) {
  if (!cam) return;
  edit((cs) => {
    const at = cs.shots.length ? cur + 1 : 0;
    cs.shots.splice(at, 0, newShot(cam));
    cur = at;
  }, { i: -1 });
}

// Selecting a shot also shows the GM its framing with some room around it.
function selectShot(i) {
  const cs = current();
  if (!cs?.shots?.[i]) return;
  stopPreview();
  stopPicking();
  cur = i;
  t = shotStarts(cs.shots)[i] ?? 0;
  const cam = cs.shots[i].cam, canvas = globalThis.canvas;
  if (canvas?.ready) { try { canvas.pan({ x: cam.x, y: cam.y, scale: clampZoom(cam.scale * 0.62) }); } catch { /* canvas going away */ } }
  redrawSoon();
}

function pickSound() {
  const Picker = globalThis.foundry?.applications?.apps?.FilePicker?.implementation ?? globalThis.FilePicker;
  const cs = current();
  if (!Picker || !cs?.shots?.[cur]) return;
  const forId = currentId, forShot = cs.shots[cur];
  new Picker({
    type: "audio",
    current: "",
    callback: (path) => {
      const now = current();
      const i = now && now.id === forId ? now.shots.indexOf(forShot) : -1;
      if (!path) return;
      if (i < 0) { globalThis.ui?.notifications?.warn("That shot is gone, so the sound was not added."); return; }
      edit((c, sh) => { sh.sound = { src: path, volume: 0.8 }; }, { i });
    },
  }).render(true);
}

// "+ Effect" and "Frame a token…": the next click on the map is the answer, Escape (or a right-click) cancels.
// (Minimal for now; editing on the map replaces it.)
function startPicking(kind) {
  stopPicking();
  const canvas = globalThis.canvas;
  const cs = current();
  if (!canvas?.ready || !cs?.shots?.[cur]) return;
  const forId = currentId, forShot = cs.shots[cur];
  const down = (event) => {
    if (event.target !== canvas.app.view) return;
    event.stopImmediatePropagation();
    event.preventDefault();
    if (event.button !== 0) { stopPicking(); redraw(); return; }
    const p = canvas.canvasCoordinatesFromClient({ x: event.clientX, y: event.clientY });
    const token = (canvas.tokens?.placeables ?? [])
      .filter((tk) => tk.visible && p.x >= tk.x && p.y >= tk.y && p.x <= tk.x + tk.w && p.y <= tk.y + tk.h)
      .sort((a, b) => (b.document.sort ?? 0) - (a.document.sort ?? 0))[0];
    if (kind === "frame" && !token) return;
    stopPicking();
    const now = current();
    const i = now && now.id === forId ? now.shots.indexOf(forShot) : -1;
    if (i < 0) { redraw(); return; }
    if (kind === "frame") {
      edit((c, sh) => { sh.cam = { x: Math.round(token.x + token.w / 2), y: Math.round(token.y + token.h / 2), scale: 1.6 }; }, { i });
      return;
    }
    edit((c, sh) => {
      sh.fx.push(token ? { effect: "", when: "middle", attach: token.id } : { effect: "", when: "middle", x: Math.round(p.x), y: Math.round(p.y) });
    }, { i });
    globalThis.ui?.notifications?.info(token ? `Effect on ${token.document?.name ?? "the token"}. Name the effect or recipe in the window.` : "Effect placed. Name the effect or recipe in the window.");
  };
  const key = (event) => { if (event.key === "Escape") { event.stopImmediatePropagation(); event.preventDefault(); stopPicking(); redraw(); } };
  const menu = (event) => { if (event.target === canvas.app.view) event.preventDefault(); };
  picking = { kind, down, key, menu };
  globalThis.addEventListener("pointerdown", down, true);
  globalThis.addEventListener("keydown", key, true);
  globalThis.addEventListener("contextmenu", menu, true);
  redraw();
}

function stopPicking() {
  if (!picking) return;
  globalThis.removeEventListener("pointerdown", picking.down, true);
  globalThis.removeEventListener("keydown", picking.key, true);
  globalThis.removeEventListener("contextmenu", picking.menu, true);
  picking = null;
}

async function newOne() {
  const scene = globalThis.canvas?.scene;
  if (!scene) return;
  stopPreview();
  stopPicking();
  flushSave();
  const cs = newCutscene(`Cutscene ${Object.keys(list).length + 1}`);
  list[cs.id] = cs;
  currentId = cs.id;
  cur = 0;
  t = 0;
  undo.clear();
  redraw();
  try { await saveCutscene(scene, cs); } catch (error) { console.warn("Animater | cutscene save", error); }
}

async function deleteOne() {
  const cs = current(), scene = globalThis.canvas?.scene;
  if (!cs || !scene) return;
  const confirm = globalThis.foundry?.applications?.api?.DialogV2?.confirm;
  const yes = confirm ? await confirm({ window: { title: "Delete cutscene" }, content: `<p>Delete the cutscene “${esc(cs.name)}”? This can't be undone.</p>`, rejectClose: false }) : false;
  if (!yes) return;
  stopPreview();
  stopPicking();
  clearTimeout(saveTimer);
  saveTimer = null;
  delete list[cs.id];
  currentId = sortedList()[0]?.id ?? null;
  cur = 0;
  t = 0;
  undo.clear();
  redraw();
  try { await deleteCutscene(scene, cs.id); } catch (error) { console.warn("Animater | cutscene delete", error); }
}

function pick(id) {
  if (!list[id] || id === currentId) return;
  stopPreview();
  stopPicking();
  flushSave();
  currentId = id;
  cur = 0;
  t = 0;
  undo.clear();
  redraw();
}

function rename() {
  const input = app?.element?.querySelector?.('[data-field="name"]');
  input?.focus();
  input?.select?.();
}

const TEXT_FIELDS = new Set(["who", "line", "title"]);

// A field typed in: text is kept as it is typed (one undo snapshot per focus); numbers wait for "change", so typing 12
// does not clamp to 1 at the first keystroke.
function onField(input, done) {
  const cs = current();
  if (!cs || !editable()) return;
  const field = input.dataset.field;
  if (field === "name") {
    cs.name = input.value;
    scheduleSave();
    if (done) {
      const opts = app?.element?.querySelectorAll?.('.animater-cutscene [data-act="pick"] option') ?? [];
      for (const opt of opts) if (opt.value === cs.id) opt.textContent = cs.name;
    }
    return;
  }
  const sh = cs.shots[cur];
  if (!sh) return;
  if (TEXT_FIELDS.has(field) || field === "fx-effect") {
    if (done) { typedIn.delete(input); redrawSoon(redrawBoard); return; }
    if (!typedIn.has(input)) {
      const stopped = previewing;
      stopPreview();
      snapshot();
      typedIn.add(input);
      // The toolbar shows Play again (if a preview stopped) and Undo enabled; the field being typed in is left alone.
      redrawTools(stopped);
    }
    if (field === "fx-effect") {
      const f = sh.fx[Number(input.dataset.index)];
      if (f) f.effect = input.value;
    } else sh[field] = input.value;
    scheduleSave();
    return;
  }
  if (!done) return;
  if (field === "wait") { edit((c, s) => { s.wait = !!input.checked; }); return; }
  if (field === "dur" || field === "glide") {
    const n = Math.round(Number(input.value) * 10) / 10;
    if (!Number.isFinite(n) || input.value === "") { redrawSoon(); return; }
    edit((c, s) => {
      if (s[field] === n) return false;
      s[field] = n;
      // A shorter shot pulls its glide in with it; a longer glide asks for a longer shot only up to the shot.
      clampShot(s);
    });
  }
}

function onChange(event) {
  const el = event.target;
  const act = el?.dataset?.act;
  if (act === "pick") { pick(el.value); return; }
  if (act === "keep") {
    const cs = current();
    if (cs) { cs.keepEnd = !!el.checked; scheduleSave(); }
    return;
  }
  if (act === "fx-when") {
    const k = Number(el.dataset.index), when = el.value;
    edit((c, sh) => { if (!sh?.fx?.[k] || sh.fx[k].when === when) return false; sh.fx[k].when = when; });
    return;
  }
  if (el?.dataset?.field) onField(el, true);
}

function onClick(event) {
  const target = event.target?.closest?.("[data-act]");
  const root = app?.element;
  if (!target || !root?.contains(target) || target.disabled) { flushPending(); return; }
  const act = target.dataset.act, v = target.dataset.v, id = target.dataset.id;
  const index = target.dataset.index != null ? Number(target.dataset.index) : null;
  switch (act) {
    case "play": pressPlay(); break;
    case "stop": pressStop(); break;
    case "undo": doUndo(); break;
    case "new": void newOne(); break;
    case "rename": rename(); break;
    case "delete-cutscene": void deleteOne(); break;
    case "present": presentCutscene(current()); break;
    case "shot": selectShot(index); break;
    case "join": edit((c, sh) => { if (!sh) return false; sh.enter = sh.enter === "cut" ? "glide" : "cut"; }, { i: index }); break;
    case "new-shot": case "first-shot": insertShot(cameraNow()); break;
    case "myview": { const cam = cameraNow(); if (cam) edit((c, sh) => { if (!sh) return false; sh.cam = cam; }); break; }
    case "wide": {
      const { rect, screen } = sceneInfo();
      if (rect?.w > 0 && rect?.h > 0) edit((c, sh) => { if (!sh) return false; sh.cam = wideCam(rect, screen, ...zoomLimits()); });
      break;
    }
    case "frametok": startPicking("frame"); break;
    case "add-fx": startPicking("fx"); break;
    case "enter": edit((c, sh) => { if (!sh || sh.enter === v) return false; sh.enter = v; }); break;
    case "drift": edit((c, sh) => { if (!sh || sh.drift === v) return false; sh.drift = v; }); break;
    case "unmove": edit((c, sh) => { if (!sh?.moves || !(id in sh.moves)) return false; delete sh.moves[id]; }); break;
    case "unshow": edit((c, sh) => { if (!sh?.show || !(id in sh.show)) return false; delete sh.show[id]; }); break;
    case "unfx": edit((c, sh) => { if (!sh?.fx?.[index]) return false; sh.fx.splice(index, 1); }); break;
    case "pick-sound": pickSound(); break;
    case "clear-sound": edit((c, sh) => { if (!sh?.sound) return false; sh.sound = null; }); break;
    case "dup": edit((c, sh) => { if (!sh) return false; c.shots.splice(cur + 1, 0, JSON.parse(JSON.stringify(sh))); cur += 1; }); break;
    case "left": edit((c) => { if (cur < 1) return false; [c.shots[cur - 1], c.shots[cur]] = [c.shots[cur], c.shots[cur - 1]]; cur -= 1; }); break;
    case "right": edit((c) => { if (cur >= c.shots.length - 1) return false; [c.shots[cur + 1], c.shots[cur]] = [c.shots[cur], c.shots[cur + 1]]; cur += 1; }); break;
    case "del-shot": edit((c) => { if (!c.shots[cur]) return false; c.shots.splice(cur, 1); cur = Math.min(cur, c.shots.length - 1); }); break;
    default: break;
  }
  flushPending();
}

function flushPending() {
  const fn = pendingRedraw;
  pendingRedraw = null;
  fn?.();
}

// Ctrl+Z undoes a director edit, but only when the GM's last press was in this window: elsewhere it is Foundry's.
// A text field keeps its own typing undo. (KeyZ too: on another keyboard layout the key may not say "z".)
function onKey(event) {
  if (pendingRedraw) { pressing = false; flushPending(); }
  if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey) return;
  if (event.code !== "KeyZ" && String(event.key).toLowerCase() !== "z") return;
  if (!inWindow || !app?.rendered || app.minimized) return;
  if (event.target?.closest?.("input:not([type=checkbox]), textarea, [contenteditable]")) return;
  event.stopImmediatePropagation();
  event.preventDefault();
  doUndo();
}

function onAnyPointer(event) {
  const root = app?.element;
  inWindow = !!root && root.contains(event.target);
  pressing = inWindow;
  // A press whose release never reached the page (a native select's popup, a cancelled touch) left a redraw waiting.
  if (!inWindow && pendingRedraw) flushPending();
}

function onAnyPointerUp() {
  if (!pressing) return;
  pressing = false;
  // A press that never became a click (released somewhere else): what it held back is drawn after the click would have run.
  if (pendingRedraw) setTimeout(() => { if (!pressing) flushPending(); }, 0);
}

// ---- The window ----

function windowClass() {
  const { ApplicationV2 } = globalThis.foundry.applications.api;
  return class CutsceneDirector extends ApplicationV2 {
    static DEFAULT_OPTIONS = {
      id: `${ID}-cutscenes`,
      classes: ["animater-cutscene-window"],
      window: { title: "Cutscenes", icon: "fa-solid fa-clapperboard", resizable: true, minimizable: true },
      position: { width: 820, height: "auto" },
    };
    async _renderHTML() { return panelHtml(); }
    _replaceHTML(html, content) { content.innerHTML = html; }
    _onFirstRender(context, options) {
      super._onFirstRender?.(context, options);
      this.element.addEventListener("click", onClick);
      this.element.addEventListener("input", (event) => {
        const el = event.target;
        if (el?.dataset?.field && el.type !== "checkbox" && el.type !== "number") onField(el, false);
      });
      this.element.addEventListener("change", onChange);
      this.element.addEventListener("focusout", (event) => { if (event.target) typedIn.delete(event.target); });
    }
    async close(options) {
      stopPreview();
      stopPicking();
      flushSave();
      return super.close(options);
    }
  };
}

export function openCutsceneDirector() {
  const game = globalThis.game;
  if (!game?.user?.isGM) return;
  if (app?.rendered) { app.bringToFront?.(); return; }
  reload();
  app ??= new (windowClass())();
  const wide = globalThis.innerWidth || 1600, tall = globalThis.innerHeight || 900;
  void app.render({ force: true, position: { left: Math.max(8, Math.round((wide - 820) / 2)), top: Math.max(8, tall - 480) } });
}

// For api.cutscene: open the window, list this scene's cutscenes, preview one on this screen, present one to everyone,
// stop whichever is running. Preview and present compile the shots first.
export function cutsceneApi() {
  return {
    open: () => openCutsceneDirector(),
    list: () => Object.values(loadCutscenes(globalThis.canvas?.scene)).map((cs) => ({ id: cs.id, name: cs.name, length: shotsLength(cs.shots) })),
    present: (nameOrId) => presentCutscene(findCutscene(nameOrId).cs),
    preview: (nameOrId) => {
      if (!globalThis.game?.user?.isGM || present) return false;
      const { all, cs } = findCutscene(nameOrId);
      if (!cs?.shots?.length) return false;
      stopPreview();
      if (app?.rendered) flushSave();
      if (list !== all || currentId !== cs.id) undo.clear();
      list = all;
      currentId = cs.id;
      cur = 0;
      pressPlay();
      if (app?.rendered) redraw();
      return previewing;
    },
    stop: () => { stopPreview(); stopPresenting(); if (app?.rendered) redraw(); },
  };
}

let wired = false;
// main.mjs lends what only it has: `findRecipe(nameOrId)` and `playLocal(recipe, context)` (its playTest in preview mode).
export function initCutscenes(given = {}) {
  deps = { ...deps, ...given };
  if (wired) return;
  wired = true;
  const Hooks = globalThis.Hooks;
  Hooks?.on("canvasTearDown", () => {
    // Leaving the scene ends a presented cutscene everywhere: the directing GM tells the others, every screen ends its own.
    if (present) {
      tearingDown = true;
      try {
        if (directing) emit({ type: "cutscene-stop" });
        applyPresent({ ...present, ended: "scene" });
      } finally { tearingDown = false; }
    }
    stopPreview(); stopPicking(); flushSave();
  });
  Hooks?.on("canvasReady", () => {
    if (app?.rendered) { reload(); redraw(); }
    else undo.clear();
    // Joined (or came back) while a cutscene may be running on this scene: ask the GM directing it where it is.
    if (!present && !directing) emit({ type: "cutscene-ask" });
  });
  // This runs from main.mjs's "ready", after a fresh page's first canvasReady: ask now too, so a page loaded (or
  // reloaded) mid-cutscene joins it, and a reloaded director ends the one it lost.
  if (globalThis.canvas?.ready && !present && !directing) emit({ type: "cutscene-ask" });
  Hooks?.on("updateScene", onSceneUpdate);
  globalThis.addEventListener?.("keydown", onKey, true);
  globalThis.addEventListener?.("pointerdown", onAnyPointer, true);
  globalThis.addEventListener?.("pointerup", onAnyPointerUp, true);
  globalThis.addEventListener?.("pointercancel", onAnyPointerUp, true);
}
