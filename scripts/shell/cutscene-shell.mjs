// The cutscene director on the table: its window, where cutscenes are kept, and the GM's own preview of one.
//
// The model (engines/cutscene/cutscene-model.mjs) says what a cutscene looks like at any moment, the panel
// (ui/cutscene-panel.mjs) draws the window; this wires both to Foundry. Nothing here runs at import time, so the pure
// part (stageAt) can be tested in node; everything that touches Foundry, PIXI or the page sits inside functions.
//
// Play here is the GM's preview: only this screen pans, only this screen's token pictures walk, effects and sounds play
// locally. Tokens are stand-ins: their pictures are held where the cutscene says, every frame, and put back exactly
// afterwards. No document is ever written by a preview.

import { ID } from "../core/model.mjs";
import {
  newCutscene, cameraAt, tokenAt, lineAt, titleAt, startsBetween, beatBetween, appearsBetween, clockAt,
  takeStart, recordCamera, recordToken, takeEnd, REVEAL_FADE_S, slideTake, deleteTake, packCutscene, unpackCutscene,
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
    cs: unpackCutscene(message.cs),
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

// ---- What main.mjs lends the shell ----

let deps = { findRecipe: () => null, playLocal: () => null };

// Token pictures held by the cutscene right now. main.mjs's ConditionBody asks cutsceneHolds() and steps aside for
// these, or its breathing would write the picture back to the token's real spot every frame.
const held = new Map();
export const cutsceneHolds = (token) => held.has(token?.id) && held.get(token.id).token === token;

// ---- Storage: one scene flag, one entry per cutscene, recorded takes packed small ----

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

// The whole entry is replaced, not merged: a deleted take's token track would otherwise survive in the flag.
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
let list = {};            // id -> cutscene, for the scene on the canvas
let currentId = null;
let sel = null;
let open = true;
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
let placing = null;
let saveTimer = null;
let saveScene = null;
let inWindow = false;
let dragging = null;
// Recording: { rec (the model's take), touched (the GM moved the camera), drags (tokenId -> drag), lastSample }.
let recording = null;
let ownPan = false;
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
const tokenNames = () => {
  const out = {};
  for (const tk of globalThis.canvas?.tokens?.placeables ?? []) out[tk.id] = { name: tk.document?.name ?? tk.name ?? tk.id };
  return out;
};
const round1 = (n) => Math.round(n * 10) / 10;

function panelHtml() {
  return cutscenePanelHtml({ list: sortedList(), cs: current(), t, tokens: tokenNames(), open, sel, recording: !!recording, held: heldAtBeat, playing });
}

function redraw() {
  const content = app?.element?.querySelector?.(".window-content");
  if (!content) return;
  content.innerHTML = panelHtml();
}

// A text field edited: only the timeline is drawn again, so the inspector field the GM is clicking into survives.
function redrawRows() {
  const rows = app?.element?.querySelector?.(".animater-cutscene .rows");
  if (!rows) return;
  const box = globalThis.document.createElement("template");
  box.innerHTML = panelHtml();
  const fresh = box.content.querySelector(".rows");
  if (fresh) rows.replaceWith(fresh);
}

// Only the readout and the playhead move while playing; the rest is drawn when something changes.
function redrawClock() {
  const cs = current(), root = app?.element;
  if (!cs || !root) return;
  const time = root.querySelector(".animater-cutscene .time");
  if (time) time.textContent = `${t.toFixed(1)} / ${cs.length.toFixed(1)} s`;
  const head = root.querySelector(".animater-cutscene .head");
  if (head) head.style.left = `${Math.min(100, Math.max(0, (t / cs.length) * 100))}%`;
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
  sel = null;
  t = 0;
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
  const cs = current(), ticker = globalThis.canvas?.app?.ticker;
  if (!cs || !previewing) { stopPreview(); return; }
  if (playing) {
    let next = t + Math.min(0.1, (ticker?.deltaMS ?? 16) / 1000);
    // Recording runs past beats: the GM is acting against the clock, not presenting.
    const beat = recording ? null : beatBetween(cs, t, next);
    if (beat) { next = beat.t; playing = false; heldAtBeat = true; }
    fire(cs, lastT, next);
    lastT = next;
    t = next;
    if (recording) sampleTake(cs);
    // A take that keeps recording keeps pushing the end out (the model grows the length); one with nothing moving ends there.
    if (t >= cs.length) { t = cs.length; stopPreview(); redraw(); return; }
    if (beat) redraw();
  }
  const stage = stageAt(cs, t, { tokens: liveIds });
  // Once the GM pans or zooms in a take, the take owns the camera: old keys no longer pull it back.
  if (recording?.touched) stage.camera = null;
  ownPan = true;
  try { paint(stage); } finally { ownPan = false; }
  redrawClock();
}

// ---- Recording a take ----

// The GM is the only one who records, so only the GM's own drags are cancelled; keyboard moves still go through.
const cancelDrop = (doc, move) => (recording && move?.method === "dragging" ? false : undefined);

function onCanvasPan() {
  if (recording && !ownPan) recording.touched = true;
}

// Where each held token's drag preview is now: its top-left, the same corner stageAt and paint place a token by.
// (Foundry puts the preview under the pointer, so grabbing a stand-in where it stands drags it from there.)
// The first frames of a drag can repeat the start or a stale spot from the last drag: a token counts once it has moved.
function readDrags(r) {
  const dragged = globalThis.canvas?.tokens?._draggedToken;
  const contexts = dragged ? Object.values(dragged.mouseInteractionManager?.interactionData?.contexts ?? {}) : [];
  const seen = new Set();
  for (const ctx of contexts) {
    const id = ctx?.token?.id, doc = ctx?.clonedToken?.document;
    if (!id || !doc || !Number.isFinite(doc.x) || !Number.isFinite(doc.y)) continue;
    seen.add(id);
    let d = r.drags.get(id);
    if (!d) { d = { x0: doc.x, y0: doc.y, live: false }; r.drags.set(id, d); }
    if (!d.live && (doc.x !== d.x0 || doc.y !== d.y0)) d.live = true;
    d.x = doc.x;
    d.y = doc.y;
  }
  for (const [id, d] of [...r.drags]) {
    if (seen.has(id)) continue;
    r.drags.delete(id);
    // A dragged token stays controlled, which limits the GM's view to its vision and darkens the map: let go of it.
    if (d.live) { try { globalThis.canvas?.tokens?.get?.(id)?.release?.(); } catch { /* token gone */ } }
  }
}

// Samples go in at 10 per second: the camera from the moment it was touched, a token while it is held.
function sampleTake(cs) {
  const r = recording;
  readDrags(r);
  if (t - r.lastSample < 0.1 - 1e-6) return;
  r.lastSample = t;
  if (r.touched) {
    const pose = cameraNow();
    if (pose) recordCamera(cs, r.rec, t, pose);
  }
  for (const [id, d] of r.drags) if (d.live) recordToken(cs, r.rec, id, t, { x: Math.round(d.x), y: Math.round(d.y) }, { startsHidden: r.hiddenAtStart.has(id) });
}

function pressRecord() {
  const cs = current();
  if (!cs || !globalThis.game?.user?.isGM) return;
  if (recording) { stopPreview(); redraw(); return; }
  if (present) return;
  if (previewing) stopPreview();
  if (!startPreview()) return;
  // Tokens hidden on the map as the take starts: one dragged in this take starts hidden in the cutscene and shows up at
  // its first sample (the GM's screen unhides it then, when presented).
  const hiddenAtStart = new Set((globalThis.canvas?.scene?.tokens?.contents ?? []).filter((d) => d.hidden).map((d) => d.id));
  recording = { rec: takeStart(cs), touched: false, drags: new Map(), lastSample: -Infinity, hiddenAtStart };
  // A take rewrites key lists, so a picked key's index could point at a different key afterwards.
  sel = null;
  // Record starts the clock at the playhead and plays what is already there, so things right here go off too.
  lastT = t - 1e-6;
  playing = true;
  heldAtBeat = false;
  redraw();
}

// Says what the take kept. Called whenever recording ends: Stop, the end of the cutscene, closing, a scene change.
function finishTake(r) {
  const cs = current();
  if (!cs) return;
  const kept = takeEnd(cs, r.rec);
  const names = [
    ...(kept.camera ? ["camera"] : []),
    ...kept.tokens.map((id) => globalThis.canvas?.tokens?.get?.(id)?.document?.name ?? globalThis.canvas?.scene?.tokens?.get?.(id)?.name ?? id),
  ];
  globalThis.ui?.notifications?.info(names.length ? `Take ${r.rec.take} kept: ${names.join(", ")}` : "Nothing moved, so nothing was kept");
  if (names.length) scheduleSave();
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
  if (recording) { const r = recording; recording = null; finishTake(r); }
  if (!previewing) return;
  previewing = false;
  if (loop) { try { canvas?.app?.ticker?.remove(loop); } catch { /* canvas gone */ } loop = null; }
  releaseStage();
  stopSounds();
  if (savedView && canvas?.ready) { try { canvas.pan(savedView); } catch { /* canvas going away */ } }
  savedView = null;
  liveIds = null;
}

function pressPlay() {
  const cs = current();
  if (!cs || recording || present) return;
  if (heldAtBeat) { heldAtBeat = false; playing = true; lastT = t; redraw(); return; }
  if (playing) { playing = false; redraw(); return; }
  if (t >= cs.length - 0.05) t = 0;
  if (!previewing && !startPreview()) return;
  // Things placed right where Play starts go off too.
  lastT = t - 1e-6;
  playing = true;
  redraw();
}

function pressStop() {
  stopPreview();
  t = 0;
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
// A cutscene goes over the socket whole; long recorded takes can make it heavy for slow connections.
function warnIfBig(packed) {
  try {
    const size = JSON.stringify(packed).length;
    if (size > BIG_CUTSCENE_BYTES) console.warn(`Animater | cutscene "${packed?.name ?? ""}" is ${Math.round(size / 1024)} KB over the socket; long recorded takes make it heavy.`);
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
  emit({ type: "cutscene-state", to: senderId, sceneId: present.sceneId, cs: warnIfBig(packCutscene(present.cs)), startedAt: present.startedAt, from: present.from, held: present.held });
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
  stopPlacing();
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
// update, while they are still held there, and only then lets go of them, so nothing jumps back and forth.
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

// Where each token stands at the end, for "Tokens stay where the cutscene leaves them". A token still hidden in the
// cutscene at that moment (alpha 0) has not appeared yet, so it is left where it is.
function keptPositions(cs, endT, ids, scene) {
  const out = [];
  for (const [id, at] of Object.entries(stageAt(cs, endT, { tokens: ids ?? undefined }).tokens)) {
    if (!(at.alpha > 0)) continue;
    const doc = scene?.tokens?.get?.(id);
    const x = Math.round(at.x), y = Math.round(at.y);
    if (doc && (doc.x !== x || doc.y !== y)) out.push({ _id: id, x, y });
  }
  return out;
}

const KEEP_WAIT_MS = 3000;
const KEEP_NEAR_PX = 4;
// Resolves once every token's document has moved (the write landed; this screen's stop time can differ from the
// director's by a frame, so "moved" counts as well as "matches") or after `ms`.
function writesArrived(scene, updates, ms) {
  const start = new Map(updates.map((u) => { const d = scene?.tokens?.get?.(u._id); return [u._id, d ? { x: d.x, y: d.y } : null]; }));
  const landed = () => updates.every((u) => {
    const d = scene?.tokens?.get?.(u._id), s0 = start.get(u._id);
    if (!d || !s0) return true;
    const near = Math.abs(d.x - u.x) <= KEEP_NEAR_PX && Math.abs(d.y - u.y) <= KEEP_NEAR_PX;
    return near || d.x !== s0.x || d.y !== s0.y;
  });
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

function presentCutscene(cs) {
  const game = globalThis.game, canvas = globalThis.canvas;
  if (!game?.user?.isGM || !canvas?.ready || !canvas.scene || !cs) return false;
  stopPreview();
  if (app?.rendered) flushSave();
  if (present) applyPresent({ ...present, ended: "replaced" });
  directing = true;
  sendAndApply({ type: "cutscene-present", sceneId: canvas.scene.id, cs: warnIfBig(packCutscene(cs)), startedAt: serverNow(), from: 0 });
  if (!present) directing = false;
  return !!present;
}

// ---- Editing ----

function itemList(cs, s) {
  if (!s) return null;
  if (s.kind === "token") return cs.tokens?.[s.track] ?? null;
  return { camera: cs.camera, beat: cs.beats, effect: cs.effects, line: cs.lines, title: cs.titles, sound: cs.sounds }[s.kind] ?? null;
}

function selectedItem(cs) {
  const l = itemList(cs, sel);
  return l && sel.index != null ? l[sel.index] ?? null : null;
}

function removeSelected() {
  const cs = current();
  if (!cs || !sel) return;
  if (sel.kind === "take") deleteTake(cs, sel.track, sel.take);
  else {
    const l = itemList(cs, sel);
    if (l && sel.index != null && l[sel.index]) l.splice(sel.index, 1);
    if (sel.kind === "token" && cs.tokens?.[sel.track] && !cs.tokens[sel.track].length) delete cs.tokens[sel.track];
  }
  sel = null;
  scheduleSave();
  redraw();
}

function cameraNow() {
  const stage = globalThis.canvas?.stage;
  if (!stage) return null;
  return { x: Math.round(stage.pivot.x), y: Math.round(stage.pivot.y), scale: Math.round(stage.scale.x * 1000) / 1000 };
}

function addItem(kind) {
  const cs = current();
  if (!cs) return;
  const at = round1(t);
  let s = null;
  if (kind === "camera") {
    const pose = cameraNow();
    if (!pose) return;
    const index = cs.camera.findIndex((k) => k.take == null && Math.abs(k.t - t) < 0.15);
    if (index >= 0) Object.assign(cs.camera[index], { t: at, ...pose });
    else cs.camera.push({ t: at, ...pose });
    s = { kind: "camera", index: index >= 0 ? index : cs.camera.length - 1 };
  } else if (kind === "beat") {
    cs.beats.push({ t: at });
    s = { kind: "beat", index: cs.beats.length - 1 };
  } else if (kind === "line") {
    cs.lines.push({ t: at, d: 2.5, who: "", text: "" });
    s = { kind: "line", index: cs.lines.length - 1 };
  } else if (kind === "title") {
    cs.titles.push({ t: at, d: 2, text: "TITLE" });
    s = { kind: "title", index: cs.titles.length - 1 };
  } else if (kind === "effect") {
    startPlacing(at);
    return;
  } else if (kind === "sound") {
    pickSound(at);
    return;
  }
  if (!s) return;
  sel = s;
  scheduleSave();
  redraw();
}

function pickSound(at) {
  const Picker = globalThis.foundry?.applications?.apps?.FilePicker?.implementation ?? globalThis.FilePicker;
  if (!Picker) return;
  const forId = currentId;
  new Picker({
    type: "audio",
    current: "",
    callback: (path) => {
      const cs = current();
      if (!cs || cs.id !== forId || !path) return;
      cs.sounds.push({ t: at, d: 1.5, src: path, volume: 0.8 });
      sel = { kind: "sound", index: cs.sounds.length - 1 };
      scheduleSave();
      redraw();
    },
  }).render(true);
}

// "Effect": the next click on the map places it there, a click on a token attaches it, Escape (or a right-click) cancels.
function startPlacing(at) {
  stopPlacing();
  const canvas = globalThis.canvas;
  if (!canvas?.ready) return;
  const forId = currentId;
  const down = (event) => {
    if (event.target !== canvas.app.view) return;
    event.stopImmediatePropagation();
    event.preventDefault();
    if (event.button !== 0) { stopPlacing(); return; }
    const p = canvas.canvasCoordinatesFromClient({ x: event.clientX, y: event.clientY });
    const token = (canvas.tokens?.placeables ?? [])
      .filter((tk) => tk.visible && p.x >= tk.x && p.y >= tk.y && p.x <= tk.x + tk.w && p.y <= tk.y + tk.h)
      .sort((a, b) => (b.document.sort ?? 0) - (a.document.sort ?? 0))[0];
    stopPlacing();
    const cs = current();
    if (!cs || cs.id !== forId) return;
    const fx = token ? { t: at, d: 1.5, effect: "", attach: token.id } : { t: at, d: 1.5, effect: "", x: Math.round(p.x), y: Math.round(p.y) };
    cs.effects.push(fx);
    sel = { kind: "effect", index: cs.effects.length - 1 };
    globalThis.ui?.notifications?.info(token ? `Effect follows ${token.document?.name ?? "the token"}. Name the effect or recipe below.` : "Effect placed. Name the effect or recipe below.");
    scheduleSave();
    redraw();
  };
  const key = (event) => { if (event.key === "Escape") { event.stopImmediatePropagation(); event.preventDefault(); stopPlacing(); } };
  const menu = (event) => { if (event.target === canvas.app.view) event.preventDefault(); };
  placing = { down, key, menu };
  globalThis.addEventListener("pointerdown", down, true);
  globalThis.addEventListener("keydown", key, true);
  globalThis.addEventListener("contextmenu", menu, true);
  globalThis.ui?.notifications?.info("Click the map to place the effect, or click a token to attach it. Escape cancels.");
}

function stopPlacing() {
  if (!placing) return;
  globalThis.removeEventListener("pointerdown", placing.down, true);
  globalThis.removeEventListener("keydown", placing.key, true);
  globalThis.removeEventListener("contextmenu", placing.menu, true);
  placing = null;
}

async function newOne() {
  const scene = globalThis.canvas?.scene;
  if (!scene) return;
  flushSave();
  const cs = newCutscene(`Cutscene ${Object.keys(list).length + 1}`);
  list[cs.id] = cs;
  currentId = cs.id;
  sel = null;
  t = 0;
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
  clearTimeout(saveTimer);
  saveTimer = null;
  delete list[cs.id];
  currentId = sortedList()[0]?.id ?? null;
  sel = null;
  t = 0;
  redraw();
  try { await deleteCutscene(scene, cs.id); } catch (error) { console.warn("Animater | cutscene delete", error); }
}

function pick(id) {
  if (!list[id] || id === currentId) return;
  stopPreview();
  flushSave();
  currentId = id;
  sel = null;
  t = 0;
  redraw();
}

function rename() {
  if (!current()) return;
  sel = null;
  redraw();
  const input = app?.element?.querySelector?.('[data-field="name"]');
  input?.focus();
  input?.select?.();
}

function onField(input, done) {
  const cs = current();
  if (!cs) return;
  const field = input.dataset.field;
  if (!sel) {
    if (field === "name") cs.name = input.value;
    else if (field === "keepEnd") cs.keepEnd = input.checked;
    else if (field === "length") {
      // Applied when the GM is done typing ("change"), so typing 12 doesn't clamp to 1 at the first keystroke.
      if (!done) return;
      const n = Number(input.value);
      cs.length = Number.isFinite(n) ? Math.max(1, Math.round(n * 10) / 10) : cs.length;
      t = Math.min(t, cs.length);
      scheduleSave();
      redraw();
      return;
    }
  } else {
    const item = selectedItem(cs);
    if (!item || !["who", "text", "src", "effect"].includes(field)) return;
    item[field] = input.value;
  }
  scheduleSave();
  if (!done) return;
  if (input.type === "checkbox") redraw(); else redrawRows();
}

function toggleMenu(button) {
  const root = button.closest(".animater-cutscene"), menu = root?.querySelector(".menu");
  if (!menu) return;
  if (menu.classList.contains("open")) { menu.classList.remove("open"); return; }
  const r = button.getBoundingClientRect(), base = root.getBoundingClientRect();
  menu.style.left = `${Math.round(r.left - base.left)}px`;
  menu.style.top = `${Math.round(r.bottom - base.top + 2)}px`;
  menu.classList.add("open");
}

function onClick(event) {
  const target = event.target?.closest?.("[data-act]");
  const root = app?.element;
  if (!target || !root?.contains(target)) return;
  const act = target.dataset.act;
  if (act !== "add") root.querySelector(".animater-cutscene .menu.open")?.classList.remove("open");
  switch (act) {
    case "play": pressPlay(); break;
    case "stop": pressStop(); break;
    case "add": toggleMenu(target); break;
    case "add-camera": addItem("camera"); break;
    case "add-beat": addItem("beat"); break;
    case "add-effect": addItem("effect"); break;
    case "add-line": addItem("line"); break;
    case "add-title": addItem("title"); break;
    case "add-sound": addItem("sound"); break;
    case "fold": open = !open; redraw(); break;
    case "new": void newOne(); break;
    case "rename": rename(); break;
    case "delete-cutscene": void deleteOne(); break;
    case "delete": removeSelected(); break;
    case "record": pressRecord(); break;
    case "present": presentCutscene(current()); break;
    default: break;
  }
}

// Press on an item: pick it, move the playhead to it, and drag to slide it (or its right edge to lengthen a clip).
// Press on empty timeline: scrub.
function onPointerDown(event) {
  const root = app?.element;
  const cs = current();
  // A take's clock and a presented cutscene's clock are not the GM's to scrub.
  if (!cs || event.button !== 0 || recording || present) return;
  const rows = event.target?.closest?.(".animater-cutscene .rows");
  if (!rows || !root?.contains(rows) || event.target.closest(".lab")) return;
  const lane = rows.querySelector(".lane");
  const width = lane?.getBoundingClientRect().width || 1;
  const perSecond = width / cs.length;
  const el = event.target.closest("[data-kind]");
  event.preventDefault();
  if (!el) {
    const left = lane.getBoundingClientRect().left;
    const wasPlaying = playing || heldAtBeat;
    const scrub = (e) => {
      seekTo(Math.max(0, Math.min(cs.length, (e.clientX - left) / perSecond)));
      if (previewing) paint(stageAt(cs, t, { tokens: liveIds }));
      redrawClock();
    };
    scrub(event);
    if (sel || wasPlaying) { sel = null; redraw(); }
    track(scrub);
    return;
  }
  const kind = el.dataset.kind, index = el.dataset.index != null ? Number(el.dataset.index) : null;
  const trackId = el.dataset.track ?? null, take = el.dataset.take != null ? Number(el.dataset.take) : null;
  sel = kind === "take" ? { kind, track: trackId, take } : kind === "token" ? { kind, track: trackId, index } : { kind, index };
  const x0 = event.clientX;
  if (kind === "take") {
    const keys = (trackId === "camera" ? cs.camera : cs.tokens?.[trackId]) ?? [];
    const own = keys.filter((k) => k.take === take);
    seekTo(own.length ? Math.min(...own.map((k) => k.t)) : t);
    let moved = 0;
    redraw();
    track((e) => {
      const want = (e.clientX - x0) / perSecond;
      slideTake(cs, trackId, take, want - moved);
      const now = own.length ? Math.min(...own.map((k) => k.t)) : t;
      moved += now - t;
      seekTo(now);
      redraw();
    }, scheduleSave);
    return;
  }
  const item = selectedItem(cs);
  if (!item) { seekTo(t); redraw(); return; }
  const grip = !!event.target.closest("[data-grip]");
  const t0 = item.t, d0 = item.d;
  seekTo(item.t);
  redraw();
  track((e) => {
    const dt = (e.clientX - x0) / perSecond;
    if (grip && d0 != null) item.d = Math.max(0.3, round1(d0 + dt));
    else { item.t = Math.max(0, Math.min(cs.length - (item.d ?? 0), round1(t0 + dt))); seekTo(item.t); }
    redraw();
  }, scheduleSave);
}

function seekTo(to) {
  ({ t, lastT, playing, heldAtBeat } = seek({ t, lastT, playing, heldAtBeat }, to));
}

function track(move, done) {
  const end = () => {
    globalThis.removeEventListener("pointermove", move, true);
    globalThis.removeEventListener("pointerup", up, true);
    dragging = null;
    done?.();
  };
  const up = (e) => { move(e); end(); };
  dragging = end;
  globalThis.addEventListener("pointermove", move, true);
  globalThis.addEventListener("pointerup", up, true);
}

// Delete removes the picked item, but only when the GM's last press was in this window: on the map, Delete is Foundry's.
function onKey(event) {
  if (event.key !== "Delete" || !sel || !inWindow || !app?.rendered) return;
  if (event.target?.closest?.("input, textarea, select, [contenteditable]")) return;
  event.stopImmediatePropagation();
  event.preventDefault();
  removeSelected();
}

function onAnyPointer(event) {
  const root = app?.element;
  inWindow = !!root && root.contains(event.target);
  if (!event.target?.closest?.(".animater-cutscene .menu, [data-act=\"add\"]")) root?.querySelector?.(".animater-cutscene .menu.open")?.classList.remove("open");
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
      this.element.addEventListener("pointerdown", onPointerDown);
      this.element.addEventListener("input", (event) => { if (event.target?.dataset?.field && event.target.type !== "checkbox") onField(event.target, false); });
      this.element.addEventListener("change", (event) => {
        if (event.target?.dataset?.act === "pick") { pick(event.target.value); return; }
        if (event.target?.dataset?.field) onField(event.target, true);
      });
    }
    async close(options) {
      stopPreview();
      stopPlacing();
      dragging?.();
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
  void app.render({ force: true, position: { left: Math.max(8, Math.round((wide - 820) / 2)), top: Math.max(8, tall - 420) } });
}

// For api.cutscene: open the window, list this scene's cutscenes, preview one on this screen, present one to everyone,
// stop whichever is running.
export function cutsceneApi() {
  return {
    open: () => openCutsceneDirector(),
    list: () => Object.values(loadCutscenes(globalThis.canvas?.scene)).map((cs) => ({ id: cs.id, name: cs.name, length: cs.length })),
    present: (nameOrId) => presentCutscene(findCutscene(nameOrId).cs),
    preview: (nameOrId) => {
      if (!globalThis.game?.user?.isGM || present) return false;
      const { all, cs } = findCutscene(nameOrId);
      if (!cs) return false;
      stopPreview();
      if (app?.rendered) flushSave();
      list = all;
      currentId = cs.id;
      t = 0;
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
    stopPreview(); stopPlacing(); dragging?.(); flushSave();
  });
  Hooks?.on("canvasReady", () => {
    if (app?.rendered) { reload(); redraw(); }
    // Joined (or came back) while a cutscene may be running on this scene: ask the GM directing it where it is.
    if (!present && !directing) emit({ type: "cutscene-ask" });
  });
  // This runs from main.mjs's "ready", after a fresh page's first canvasReady: ask now too, so a page loaded (or
  // reloaded) mid-cutscene joins it, and a reloaded director ends the one it lost.
  if (globalThis.canvas?.ready && !present && !directing) emit({ type: "cutscene-ask" });
  Hooks?.on("preMoveToken", cancelDrop);
  Hooks?.on("canvasPan", onCanvasPan);
  Hooks?.on("updateScene", onSceneUpdate);
  globalThis.addEventListener?.("keydown", onKey, true);
  globalThis.addEventListener?.("pointerdown", onAnyPointer, true);
}
