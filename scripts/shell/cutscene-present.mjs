// Presenting a cutscene to every connected screen.
//
// The GM's screen sends "present" with the packed cutscene and a start on the server clock; every screen (the GM's too)
// then runs the same timeline from its own server clock. Each one paints stageAt(cs, time) every frame through its own
// stage (cutscene-stage.mjs) and fires the effects and sounds that start. Players never build anything from editor
// state: they unpack what the GM packed. Only the directing screen writes anything: the hold at a wait, the unhide at a
// reveal, and the end positions when the tokens stay.
//
// The pure half (the reducer, the clock, reveals, kept positions) runs under plain node. Everything that touches Foundry,
// PIXI or the page sits inside functions.
//
// cutsceneHolds is re-exported from the stage: main.mjs may import it from here or from cutscene-stage.mjs (same function).

import { ID } from "../core/model.mjs";
import {
  clockAt, waitBetween, packCutscene, unpackCutscene, cutsceneNote, FADE_WINDOW, worldMoments, sunAt,
} from "../engines/cutscene/cutscene-model.mjs";
import { stageAt, createStage, cutsceneHolds } from "./cutscene-stage.mjs";

export { cutsceneHolds };

// ---- Pure: reveals and the stretch fired per frame ----

// The (t0, t1] stretch a presenting frame fires effects and sounds over. A tab in the background gets no frames, and on
// its return the clock has run on: only the last second goes off, not every effect and sound of the gap at once.
export const FIRE_CATCH_UP_S = 1;
export const fireWindow = (lastT, at) => [Math.max(lastT, at - FIRE_CATCH_UP_S), at];
// The real world changes (props broken, weather, lights) of the same stretch are never capped: a change the gap skipped
// would never be made at all.
export const writesBetween = (cs, lastT, at) => worldMoments(cs, lastT, at);

// When a hidden token's fade-in begins: FADE_WINDOW before its visible key (less when the keys are closer together).
// Players cannot see a hidden token at all, so the director unhides the document right then and they watch the same
// 0 to 1 fade the model draws.
function revealTimes(cs) {
  const out = [];
  for (const [id, list] of Object.entries(cs?.tokens ?? {})) {
    const keys = [...list].sort((a, b) => a.t - b.t);
    for (let i = 1; i < keys.length; i++) {
      if (keys[i - 1].hidden && !keys[i].hidden) {
        out.push({ id, at: keys[i].t - Math.min(FADE_WINDOW, keys[i].t - keys[i - 1].t) });
        break;
      }
    }
  }
  return out;
}

// Which hidden tokens the director unhides between two frames: those whose fade starts in (t0, t1]. Frame after frame the
// stretches tile with no gap and no overlap, and a clock standing still checks nothing. The first frame after a present
// starts (from any point) also takes everything up to it: a reveal already passed is unhidden then, once.
export function revealsBetween(cs, t0, t1, first = false) {
  const lo = first ? -Infinity : t0;
  return revealTimes(cs).filter((r) => r.at > lo && r.at <= t1).map((r) => r.id);
}

// ---- Pure: presenting, as every screen runs it ----
//
// One state per screen: null when nothing is presented, else { by, sceneId, cs, startedAt, from, held, gmGoneSince }
// (by: the presenting GM's user id), and `ended` (a reason) once it is over, until the shell has put everything back.
// Messages come from the socket (only a GM's count) plus a { type: "tick" } every frame, which is where the screen
// notices the GM gone or the scene changed.

export const NO_GM_GRACE_MS = 5000;
export const PRESENT_LEAD_MS = 1500;

// Still inside the lead before a present starts (the clock stands at `from`, nothing fires yet).
export const inLead = (state, now) => !!state && !state.held && Number.isFinite(state.startedAt) && now < state.startedAt;

// The time this screen shows. Every screen stops at the next wait by itself, so none runs past it while the GM's "hold"
// is on its way; the GM's "go" restarts from the wait (waits count only after `from`). A wait at the length counts.
export function presentTime(state, now) {
  const at = clockAt(state, now);
  if (state.held) return at;
  const wait = waitBetween(state.cs, state.from, Infinity);
  return wait != null && at > wait ? wait : at;
}

function startState(message, held, by, now) {
  const cs = unpackCutscene(message.cs);
  if (!cs) return null;
  const startedAt = Number(message.startedAt);
  return {
    by,
    sceneId: message.sceneId,
    cs,
    startedAt: Number.isFinite(startedAt) ? startedAt : now ?? 0,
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
    return startState(message, type === "cutscene-state" && message.held, ctx.senderId, ctx.now) ?? state;
  }
  if (!state || state.ended) return state;
  // The GM presenting it asks again only after a reload, and then it has lost the cutscene: nobody would ever send go or
  // stop, so every screen ends now instead of waiting framed at a wait.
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
  // A wait at the length: the clock stops there, and it ends only after the GM's Continue (a go from that wait, after
  // which no wait lies ahead). Any wait ahead holds the end back the same way.
  if (state.held) return state;
  const wait = waitBetween(state.cs, state.from, Infinity);
  if (wait != null && wait <= state.cs.length) return state;
  if (presentTime(state, ctx.now) >= state.cs.length) return { ...state, ended: "done" };
  return state;
}

// While a cutscene is presented a token shows no selection border and no tooltip (its elevation), on every screen.
// Everything drawn around a token that is not the token itself: border, tooltip (elevation), name plate, resource bars,
// status icons, target marks and the combat turn marker. Foundry's refresh puts each back (TOKEN_CHROME_REFRESH).
export const TOKEN_CHROME = ['border', 'tooltip', 'nameplate', 'bars', 'effects', 'targetArrows', 'targetPips', 'turnMarker'];
export const TOKEN_CHROME_REFRESH = { refreshState: true, refreshBorder: true, refreshTooltip: true, refreshNameplate: true, refreshBars: true, refreshEffects: true, refreshTarget: true, refreshTurnMarker: true };
export function hideTokenChrome(token) {
  if (!token || token.destroyed) return;
  for (const part of TOKEN_CHROME) {
    const obj = token[part];
    if (obj && typeof obj === 'object' && 'visible' in obj) obj.visible = false;
  }
}

// Where each token stands at the end, for "Tokens stay where it ends". A token still hidden in the cutscene at that
// moment (alpha 0) is written `hidden: true` at its end position if its document is visible now (it vanished during the
// cutscene, and would be left standing in view), and only moved if its document is hidden (hidden all the way through,
// it may have walked somewhere for a later scene). A token broken into pieces is gone the same way.
export function keptPositions(cs, endT, ids, scene) {
  const out = [];
  // The token boxes from the scene's documents (not this screen's canvas), for where a finisher is struck from.
  const grid = scene?.grid?.size ?? 100;
  const spot = (id) => { const d = scene?.tokens?.get?.(id); return d ? { x: d.x, y: d.y, w: (d.width ?? 1) * grid, h: (d.height ?? 1) * grid, hidden: !!d.hidden } : null; };
  for (const [id, at] of Object.entries(stageAt(cs, endT, { tokens: ids ?? undefined, spot }).tokens)) {
    const doc = scene?.tokens?.get?.(id);
    // A token with no keys never moved: where its document stands (plus a finisher's landing).
    if (at.stay && !doc) continue;
    let x = Math.round(at.stay ? doc.x : at.x), y = Math.round(at.stay ? doc.y : at.y);
    // A finisher's landing ends on a square; one that vanished is gone (alpha 0).
    if (at.pose) { x = Math.round((x + at.pose.x * grid) / grid) * grid; y = Math.round((y + at.pose.y * grid) / grid) * grid; }
    if (!(at.alpha * (at.pose?.alpha ?? 1) > 0)) {
      if (doc && !doc.hidden) out.push({ _id: id, x, y, hidden: true });
      else if (doc && (doc.x !== x || doc.y !== y)) out.push({ _id: id, x, y });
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

// A late screen is answered at most once per asking user every ASK_REPLY_MS: a whole cutscene goes out with each answer.
export const ASK_REPLY_MS = 2000;
export const askAllowed = (last, senderId, now) => !(now - (last.get(senderId) ?? -Infinity) < ASK_REPLY_MS);

// ---- Storage: one scene flag, one entry per cutscene; saves are quiet (the map's rebuilds skip them) ----

export function loadCutscenes(scene) {
  const stored = scene?.flags?.[ID]?.cutscenes;
  if (!stored || typeof stored !== "object") return {};
  const out = {};
  for (const [id, raw] of Object.entries(stored)) {
    const cs = unpackCutscene(raw);
    if (cs) out[id] = { ...cs, id };
  }
  return out;
}

// The whole entry is replaced, not merged: a token dropped from a cutscene would otherwise survive in the flag.
export function saveCutscene(scene, cs) {
  if (!scene || !cs?.id) return Promise.resolve();
  const packed = packCutscene(cs);
  const Replace = globalThis.foundry?.data?.operators?.ForcedReplacement;
  const value = Replace ? Replace.create(packed) : packed;
  return scene.update({ [`flags.${ID}.cutscenes.${cs.id}`]: value }, cutsceneNote());
}

// Deleting one is quiet too (unsetFlag takes no options, so the deletion is written the way it writes it).
export function deleteCutscene(scene, id) {
  if (!scene || !id) return Promise.resolve();
  const del = globalThis._del ?? (globalThis.foundry?.data?.operators?.ForcedDeletion ? new globalThis.foundry.data.operators.ForcedDeletion() : null);
  const changes = del ? { flags: { [ID]: { cutscenes: { [id]: del } } } } : { [`flags.${ID}.cutscenes.-=${id}`]: null };
  return scene.update(changes, cutsceneNote());
}

// ---- Foundry part ----

// What main.mjs and the editor lend: findRecipe(nameOrId), playLocal(recipe, context) (for Animater recipe clips), and
// optionally onPresentStart() / onPresentEnd(state) so the editor can step aside while a cutscene runs.
let deps = { findRecipe: () => null, playLocal: () => null };

let present = null;       // the reducer's state
let directing = false;    // this screen sent it: it holds at waits, reveals, keeps the end
let stage = null;
let presentLoop = null;
let presentLastT = 0;
let presentFirstFrame = false;
let presentView = null;
let liveIds = null;
let visionTruth = null;
let blockers = null;
let frameEl = null;
let tearingDown = false;
let cursorsShown = null;
let wired = false;

export const presenting = () => !!present && !present.ended;

const PRESENT_TYPES = new Set(["cutscene-present", "cutscene-hold", "cutscene-go", "cutscene-stop", "cutscene-state"]);
const serverNow = () => globalThis.game?.time?.serverTime ?? Date.now();

function screenWidth() {
  const dims = globalThis.canvas?.screenDimensions;
  return Array.isArray(dims) && dims[0] > 0 ? dims[0] : globalThis.innerWidth || 1920;
}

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
// A cutscene goes over the socket whole; a very long one can be heavy for slow connections.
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
  const next = presentReducer(present, message, ctx);
  // A new present while one runs: the old one ends first, then the new one starts clean. Only a present that really
  // starts (its cutscene unpacked) ends the old one: a bad payload leaves the running one alone.
  if (startsFresh(message, present, next)) applyPresent({ ...present, ended: "replaced" });
  applyPresent(next, message.type === "cutscene-present");
}

// Whether a "cutscene-present" replaces the one running: the reducer gave a new, started state. Pure.
export const startsFresh = (message, before, next) => message?.type === "cutscene-present" && !!before && !!next && next !== before && !next.ended;

// main.mjs hands every "cutscene-..." socket message here, with the sender's user id.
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

// A screen that joins late asks; the screen directing it answers with where it is now. `t` is that moment: the late
// screen paints at it (from the same server clock) and fires nothing that is already past.
const lastAnswered = new Map();
function answerAsk(senderId) {
  if (!directing || !present || present.ended || !senderId) return;
  const now = Date.now();
  if (!askAllowed(lastAnswered, senderId, now)) return;
  lastAnswered.set(senderId, now);
  emit({
    type: "cutscene-state", to: senderId, sceneId: present.sceneId, cs: warnIfBig(packCutscene(present.cs)),
    startedAt: present.startedAt, from: present.from, held: present.held, t: presentTime(present, serverNow()),
  });
}

function applyPresent(next, fresh = false) {
  const was = present;
  if (next === was) return;
  present = next;
  if (!next) return;
  if (next.ended) { finishPresent(next).catch((error) => console.error("Animater | cutscene end", error)); return; }
  if (!presentLoop) beginPresent(next, fresh);
  else if (!was || was.held !== next.held) drawFrame();
}

const FRAME_CSS = `
body.animater-cutscene-on > :not(#board):not(#animater-cutscene-frame):not(script):not(style):not(link) { visibility: hidden !important; opacity: 0 !important; pointer-events: none !important; }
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

// The letterbox bars, the GM's Continue/Stop, and Foundry's own UI hidden.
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
  try { deps.onPresentStart?.(); } catch (error) { console.warn("Animater | cutscene start hook", error); }
  liveIds = new Set((canvas.tokens?.placeables ?? []).map((tk) => tk.id));
  presentView = { x: canvas.stage.pivot.x, y: canvas.stage.pivot.y, scale: canvas.stage.scale.x };
  // A fresh present fires what sits right at its start; a late joiner fires only what is still ahead.
  presentLastT = (fresh ? state.from : presentTime(state, serverNow())) - 1e-6;
  presentFirstFrame = true;
  stage ??= createStage({ findRecipe: (n) => deps.findRecipe?.(n) ?? null, playLocal: (...a) => deps.playLocal?.(...a), silent: () => deps.silent?.() === true, world: deps.world, tokenshade: (n) => deps.tokenshade?.(n) ?? null });
  // Pictures, videos and sounds start loading now, inside the lead a fresh present gives every screen.
  try { void stage.preload(state.cs); } catch (error) { console.warn("Animater | cutscene preload", error); }
  drawFrame();
  blockInput();
  suspendVision();
  // Token chrome off now; the refreshToken hook keeps it off through every Foundry refresh until it ends.
  for (const token of canvas.tokens?.placeables ?? []) hideTokenChrome(token);
  presentLoop = presentFrame;
  canvas.app.ticker.add(presentLoop, null, globalThis.PIXI?.UPDATE_PRIORITY?.NORMAL ?? 0);
}

// A throw inside a ticker callback stops the whole canvas: a frame that throws ends the present instead, putting
// everything back the way any other end does. The ticker callback is removed by that end, so it logs once.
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
  // The lead before the start: the letterbox is up and the opening frame shows, still, while files load. Nothing fires,
  // nothing is revealed, and the stretch fired later still starts at the beginning.
  if (inLead(s, now)) {
    stage?.paint(stageAt(s.cs, s.from, { tokens: liveIds, screenWidth: screenWidth() }), { playing: false });
    return;
  }
  const at = Math.min(presentTime(s, now), s.cs.length);
  if (directing) {
    for (const id of revealsBetween(s.cs, presentLastT, at, presentFirstFrame)) reveal(id);
    presentFirstFrame = false;
    if (!s.held && !done) {
      const wait = waitBetween(s.cs, s.from, Infinity);
      if (wait != null && clockAt(s, now) >= wait) sendAndApply({ type: "cutscene-hold", at: wait });
    }
  }
  stage?.fire(s.cs, ...fireWindow(presentLastT, at));
  if (directing) for (const m of writesBetween(s.cs, presentLastT, at)) writeWorld(m);
  presentLastT = Math.max(presentLastT, at);
  stage?.paint(stageAt(s.cs, at, { tokens: liveIds, screenWidth: screenWidth() }), { playing: !s.held && !done });
  if (done) {
    // The sun's last key becomes the game's time of day (forward only), set by the directing GM as it ends.
    const hour = directing ? sunAt(s.cs, Infinity) : null;
    if (hour !== null) writeWorld({ kind: "clock", hour });
    applyPresent(next);
  }
}

// The world changes a presented cutscene makes for real, written by the directing GM through main.mjs (deps.world).
function writeWorld(m) {
  const w = deps.world;
  try {
    const done = m.kind === 'prop' ? w?.breakProp?.(m.tile, m.damage) : m.kind === 'wx' ? w?.setWeather?.(m) : m.kind === 'light' ? w?.setLight?.(m.light, m) : m.kind === 'clock' ? w?.clockTo?.(m.hour) : null;
    Promise.resolve(done).catch((error) => console.warn(`Animater | cutscene ${m.kind}`, error?.message ?? error));
  } catch (error) { console.warn(`Animater | cutscene ${m.kind}`, error?.message ?? error); }
}

// The one real change a cutscene always makes: a hidden token that fades in is unhidden for good.
function reveal(id) {
  const doc = globalThis.canvas?.scene?.tokens?.get?.(id);
  if (!doc?.hidden) return;
  // No Foundry fade: it animates the token's alpha over a second at a priority after the hold, and the cutscene has
  // already faded it in (without this the player saw a second fade from 0 after the reveal).
  doc.update({ hidden: false }, { animate: false }).catch((error) => console.warn("Animater | cutscene reveal", error));
}

export function pressContinue() {
  if (!present?.held || !globalThis.game?.user?.isGM) return;
  sendAndApply({ type: "cutscene-go", startedAt: serverNow(), from: present.from });
}

// A GM's Stop always goes out, even from a screen that has no cutscene running (say, after a reload): screens still
// framed by a cutscene this one lost track of end on it.
export function stopPresenting() {
  if (!globalThis.game?.user?.isGM) return;
  if (present) sendAndApply({ type: "cutscene-stop" });
  else emit({ type: "cutscene-stop" });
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
  // Whatever throws on the way, the stage is let go (when nothing else is presenting) and the editor is told.
  try { await putBack(state, { canvas, director, endT, ids }); } finally {
    // A new present may have started during the wait: it reuses the stage, so only a screen with nothing running lets go.
    if (!present && stage) { try { stage.release(); } catch (error) { console.warn("Animater | cutscene release", error); } stage = null; }
    try { deps.onPresentEnd?.(state); } catch (error) { console.warn("Animater | cutscene end hook", error); }
  }
}

async function putBack(state, { canvas, director, endT, ids }) {
  unblockInput();
  removeFrame();
  // Foundry's own refresh puts everything around each token back as it should be (present is null: no hook hides).
  if (!tearingDown) {
    for (const token of canvas?.tokens?.placeables ?? []) {
      try { if (!token.destroyed) token.renderFlags?.set?.(TOKEN_CHROME_REFRESH); } catch { /* token going away */ }
    }
  }
  restoreVision();
  stage?.stopSounds();
  if (presentView && canvas?.ready && !tearingDown) { try { canvas.pan(presentView); } catch { /* canvas going away */ } }
  presentView = null;
  const scene = globalThis.game?.scenes?.get?.(state.sceneId);
  const updates = state.cs.keepEnd ? keptPositions(state.cs, endT, ids, scene) : [];
  if (director && updates.length) {
    // The GM staged the path, walls and all: without these Foundry v14 stops the move at the first wall.
    const options = { animate: false, teleport: true, constrainOptions: { ignoreWalls: true, ignoreCost: true } };
    try { await scene.updateEmbeddedDocuments("Token", updates, options); } catch (error) { console.warn("Animater | cutscene keep end", error); }
  } else if (updates.length && !tearingDown && state.ended !== "no-director" && state.ended !== "no-gm") {
    // Every other screen keeps holding until the director's write reaches it (or 3 s pass), so the stand-ins do not snap
    // back to their documents and then jump to the end when the write arrives.
    await writesArrived(scene, updates, KEEP_WAIT_MS);
  }
  if (director) globalThis.ui?.notifications?.info(state.cs.keepEnd ? "Tokens stay where the cutscene left them" : "Tokens back where they stood");
}

// Sent packed: every screen unpacks the same cutscene, and nothing is built from the director's editor state. It starts
// PRESENT_LEAD_MS from now on the server clock, so every screen has that long to load its files behind the letterbox.
export function presentCutscene(cs) {
  const game = globalThis.game, canvas = globalThis.canvas;
  if (!game?.user?.isGM || !canvas?.ready || !canvas.scene || !cs) return false;
  const packed = packCutscene(cs);
  if (!packed) return false;
  if (present) applyPresent({ ...present, ended: "replaced" });
  directing = true;
  sendAndApply({ type: "cutscene-present", sceneId: canvas.scene.id, cs: warnIfBig(packed), startedAt: serverNow() + PRESENT_LEAD_MS, from: 0 });
  if (!present) directing = false;
  return !!present;
}

// main.mjs lends what only it has (findRecipe, playLocal); Task 8 calls this from "ready".
export function initPresent(given = {}) {
  deps = { ...deps, ...given };
  if (wired) return;
  wired = true;
  const Hooks = globalThis.Hooks;
  Hooks?.on("canvasTearDown", () => {
    // Leaving the scene ends a presented cutscene everywhere: the directing GM tells the others, every screen ends its own.
    if (!present) return;
    tearingDown = true;
    try {
      if (directing) emit({ type: "cutscene-stop" });
      applyPresent({ ...present, ended: "scene" });
    } finally { tearingDown = false; }
  });
  // Called after each refresh of a token: while presented, its border and tooltip stay hidden.
  Hooks?.on("refreshToken", (token) => { if (present && !present.ended) hideTokenChrome(token); });
  Hooks?.on("canvasReady", () => {
    // Joined (or came back) while a cutscene may be running on this scene: ask the GM directing it where it is.
    if (!present && !directing) emit({ type: "cutscene-ask" });
  });
  // Runs from main.mjs's "ready", after a fresh page's first canvasReady: ask now too, so a page loaded (or reloaded)
  // mid-cutscene joins it, and a reloaded director ends the one it lost.
  if (globalThis.canvas?.ready && !present && !directing) emit({ type: "cutscene-ask" });
  Hooks?.on("updateScene", onSceneUpdate);
}
