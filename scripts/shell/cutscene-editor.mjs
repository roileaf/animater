// The cutscene editor's window: four HTML panels docked around the live Foundry canvas (which is the stage), the editor
// state, the timeline gestures, the GM-only preview loop, Director/Player view, undo/redo and keys. The inspector's
// buttons and the panels' fields are in ./cutscene-editor-inspector.mjs.
//
// The panels' HTML comes from scripts/ui/cutscene-editor-html.mjs (pure); the maths and rules from
// ./cutscene-editor-timeline.mjs (pure). This file is the glue: Foundry, PIXI and the DOM are touched only inside
// functions, so it imports under plain node.
//
// Canvas framing: Foundry's canvas stays full-window (Canvas#_onResize resizes the renderer to the window on every
// resize, so shrinking it would be undone and would fight Foundry). The panels cover its edges and the view maths
// (viewFor) fits the camera frame into the middle rectangle, so Player view shows exactly the frame players will see.
//
// Hooks for the next steps:
// - setCanvasEdit(factory): the map gestures (frame box, token and clip drags, drops). factory(api) runs on open and
//   returns {destroy?, paint?(stage), hidden?(bool)}; paint runs every frame after the stage is painted.
// - setEditorLibrary(factory): the library data. factory(api) runs on open, fills api.state.lib and calls
//   api.render('lib'); it returns {destroy?, act?(act, val, el) -> true when handled, rendered?(panelEl, part)}.
import {
  newCutscene, cameraAt, addClip, splitClip, fitLength, setSunKey,
} from "../engines/cutscene/cutscene-model.mjs";
import { stageAt, createStage } from "./cutscene-stage.mjs";
import { canvasEdit } from "./cutscene-canvas-edit.mjs";
import { libraryFactory } from "./cutscene-library.mjs";
import { inspectorPart } from "./cutscene-editor-inspector.mjs";
import { presentCutscene, presenting, loadCutscenes, saveCutscene, deleteCutscene, initPresent, stopPresenting } from "./cutscene-present.mjs";
import { CUT_TOURS, CUT_TOUR_ID, tourCast, runCutsceneTour } from "../ui/cutscene-tour.mjs";
import { PRACTICE_OPS } from "./cutscene-practice-scene.mjs";
import { isTouring, beginTour, endTour } from "./tour-session.mjs";
import { playCutsceneRef, findAnyCutscene, cutsceneLink } from "./cutscene-journal.mjs";
import { EDITOR_CSS, editorHtml, topBarHtml, libraryHtml, inspectorHtml, timelineHtml, esc } from "../ui/cutscene-editor-html.mjs";
import {
  undoRedo, snapshotOf, restoreSnapshot, timeFromX, snapTime, dragClip, dragKey, dragWait, dragLength, playStep,
  editorKey, viewFor, libAct, clipFromPayload, dropHint, tokenInfo, EDITOR_INSETS, LANE_PAD, typesText, revealAfterPresent,
  paintSig, playersWatching, tokenDropSpot, deleteSelected, fitPicture,
} from "./cutscene-editor-timeline.mjs";

export {
  undoRedo, timeFromX, snapTime, dragClip, dragKey, dragWait, dragLength, playStep, editorKey, viewFor, libAct,
  clipFromPayload, tokenInfo, snapshotOf, restoreSnapshot, EDITOR_INSETS, DIRECTOR_ZOOM_OUT, typesText, revealAfterPresent,
  paintSig, playersWatching, tokenDropSpot, deleteSelected, attachFx, fitPicture,
} from "./cutscene-editor-timeline.mjs";

const SAVE_DELAY_MS = 400;
const HISTORY = 80;
const BODY_CLASS = "animater-cutscene-editing";
const HOST_ID = "animater-cutscene-editor";
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const byT = (list) => [...(list ?? [])].sort((a, b) => a.t - b.t);

// Foundry's own UI hides by a body class: nothing of Foundry's is touched, so a crash cannot leave it destroyed, and
// removing the class (or the editor's element, which holds this style) brings it all back.
const HIDE_CSS = `
body.${BODY_CLASS} #ui-left, body.${BODY_CLASS} #ui-right, body.${BODY_CLASS} #ui-bottom, body.${BODY_CLASS} #hotbar,
body.${BODY_CLASS} #players, body.${BODY_CLASS} #scene-navigation, body.${BODY_CLASS} #sidebar,
body.${BODY_CLASS} #camera-views { visibility: hidden !important; }
`;

let deps = { findRecipe: () => null, playLocal: () => null, listRecipes: () => [] };
const plugins = { canvasEdit: null, library: null };
let ed = null; // the open editor, null when closed

export const editorOpen = () => !!ed;
export const setCanvasEdit = (factory) => { plugins.canvasEdit = typeof factory === "function" ? factory : null; };
export const setEditorLibrary = (factory) => { plugins.library = typeof factory === "function" ? factory : null; };
// Editing on the map (Task 6) is built in: active whenever the editor opens.
setCanvasEdit(canvasEdit);
// The library's data and thumbnails (Task 7) are built in too.
setEditorLibrary(libraryFactory);

// main.mjs (Task 8) lends findRecipe, playLocal and listRecipes. The present module is told to step the editor aside
// while a cutscene is presented (its deps merge, so main.mjs's own initPresent call keeps its findRecipe/playLocal).
export function initCutsceneEditor(given = {}) {
  deps = { ...deps, ...given };
  initPresent({ onPresentStart: presentStarted, onPresentEnd: presentEnded });
}

// ---- Small Foundry reads ----
const cv = () => globalThis.canvas;
function screenDims() {
  const d = cv()?.screenDimensions;
  return Array.isArray(d) && d[0] > 0 && d[1] > 0 ? [d[0], d[1]] : [globalThis.innerWidth || 1920, globalThis.innerHeight || 1080];
}
const placeables = () => cv()?.tokens?.placeables ?? [];
const liveIds = () => new Set(placeables().map((tk) => tk.id));
const notify = (kind, text) => globalThis.ui?.notifications?.[kind]?.(text);
const hint = (text) => notify("info", text);

function recipeList() {
  try {
    return (deps.listRecipes?.() ?? []).map((r) => ({ id: String(r?.id ?? r?.name ?? ""), name: String(r?.name ?? ""), group: r?.group ? String(r.group) : "" })).filter((r) => r.id);
  } catch (error) { console.warn("Animater | cutscene recipes", error); return []; }
}

// A field the keyboard belongs to (typing in it): the editor's keys stay out of it. Sliders, checkboxes and selects
// are not: focus stays on them after a click, and they must not swallow Space, Delete or Ctrl+Z.
const isField = (el) => typesText(el?.tagName, el?.type, !!el?.isContentEditable);
// For the inspector: any control with focus (a slider being dragged too) holds off re-rendering it.
const isControl = (el) => !!el?.closest?.("input, textarea, select") || !!el?.isContentEditable;

// ---- Open / close ----

// { fresh: true } opens it on a new cutscene (the 🎬 list's "+ New cutscene"); { practice } on a tour's practice
// cutscene alone (never saved).
export function openCutsceneEditor(id, { fresh: makeNew = false, practice = null } = {}) {
  const game = globalThis.game, canvas = cv(), doc = globalThis.document;
  if (!game?.user?.isGM || !canvas?.ready || !canvas.scene || !doc?.createElement || !canvas.app?.ticker) return false;
  if (ed) {
    // Hidden by a present that never told it it ended (its end threw): bring it back rather than stay lost.
    if (revealAfterPresent(ed.hidden, presenting())) presentEnded();
    if (makeNew) newOne();
    else if (id && ed.all[id]) switchTo(id);
    return true;
  }
  if (presenting()) { notify("warn", "A cutscene is playing: stop it first."); return false; }
  const scene = canvas.scene;
  const all = practice ? { [practice.id]: practice } : loadCutscenes(scene);
  let cs = practice ?? ((id && all[id]) || Object.values(all)[0]);
  let fresh = false;
  if (!cs || (makeNew && !practice)) { cs = newCutscene(`Cutscene ${Object.keys(all).length + 1}`); all[cs.id] = cs; fresh = true; }
  try {
    ed = {
      scene, all, cs, t: 0, playing: false, held: false, view: "dir", follow: true, sel: null, pps: 80,
      lib: { tab: "fx", fxSrc: "own", q: "", cat: "All", open: null, shown: 40, recipes: recipeList(), jb2a: null, images: [], sounds: [] },
      history: undoRedo(HISTORY), gesture: null, drag: null, dragOff: null, rdown: null,
      saveTimer: null, savePending: false, saving: null, stageReleased: false, lastFire: 0, lastPan: null, missingSize: 0, hidden: false, inspPending: false, holdView: false,
      rev: 0, paintSig: null, painted: null, pendingWas: 0,
      stage: createStage({ findRecipe: (n) => deps.findRecipe?.(n) ?? null, playLocal: (...a) => deps.playLocal?.(...a), silent: () => deps.silent?.() === true, world: deps.world, tokenshade: (n) => deps.tokenshade?.(n) ?? null, editing: true }),
      offs: [], host: null, panels: null, canvasEdit: null, library: null,
      priorView: { x: canvas.stage.pivot.x, y: canvas.stage.pivot.y, scale: canvas.stage.scale.x },
    };
    buildWindow(doc);
    wire(doc, canvas);
    if (fresh) scheduleSave();
    ed.canvasEdit = startPlugin(plugins.canvasEdit);
    ed.library = startPlugin(plugins.library);
  } catch (error) {
    console.error("Animater | cutscene editor failed to open", error);
    closeCutsceneEditor();
    ed = null;
    return false;
  }
  return true;
}

function startPlugin(factory) {
  if (!factory) return null;
  try { return factory(api) ?? null; } catch (error) { console.warn("Animater | cutscene editor plug-in", error); return null; }
}

function buildWindow(doc) {
  const host = doc.createElement("div");
  host.id = HOST_ID;
  host.innerHTML = `<style>${EDITOR_CSS}${HIDE_CSS}</style>${editorHtml(viewState())}`;
  doc.body.append(host);
  doc.body.classList.add(BODY_CLASS);
  const root = host.querySelector(".anim-cut-editor");
  ed.host = host;
  ed.panels = { root, top: root.querySelector(".ce-top"), lib: root.querySelector(".ce-lib"), insp: root.querySelector(".ce-insp"), tl: root.querySelector(".ce-tl") };
}

function on(target, type, fn, opts) {
  if (!target?.addEventListener) return;
  target.addEventListener(type, fn, opts);
  ed.offs.push(() => target.removeEventListener(type, fn, opts));
}

function wire(doc, canvas) {
  const win = globalThis.window ?? globalThis;
  const { root, tl, insp } = ed.panels;
  on(root, "click", guard(onClick));
  on(root, "input", guard(onInput));
  on(root, "change", guard(onChange));
  on(root, "focusout", guard(onFocusOut));
  on(root, "dragstart", guard(onDragStart));
  on(tl, "pointerdown", guard(onTimelineDown));
  on(tl, "dblclick", guard(onTimelineDouble));
  on(tl, "dragover", guard(onTimelineDragOver));
  on(tl, "drop", guard(onTimelineDrop));
  on(insp, "focusin", guard(onFocusIn));
  // Capture, so Foundry's own keys (Space pauses the game, Delete deletes tokens, Ctrl+Z undoes map edits) never see
  // the ones the editor takes.
  on(win, "keydown", guard(onKey), true);
  on(win, "beforeunload", () => { if (ed) { flushSave(ed); doc.body.classList.remove(BODY_CLASS); } });
  // Right-drag or the wheel on the map moves the view by hand: Director view stops following the camera.
  const view = canvas.app.view;
  on(view, "wheel", () => viewMovedByHand(), { passive: true });
  on(view, "pointerdown", (e) => { if (ed && e.button === 2) ed.rdown = { x: e.clientX, y: e.clientY }; });
  on(win, "pointermove", (e) => {
    if (!ed?.rdown || !(e.buttons & 2)) return;
    if (Math.hypot(e.clientX - ed.rdown.x, e.clientY - ed.rdown.y) > 4) { ed.rdown = null; viewMovedByHand(); }
  });
  on(win, "pointerup", (e) => {
    if (!ed) return;
    ed.rdown = null;
    // Player view always shows the camera: a hand pan snaps back once it ends.
    if (e.button === 2 && ed.view === "pl") ed.lastPan = null;
  });
  const ticker = canvas.app.ticker;
  ticker.add(tick, null, globalThis.PIXI?.UPDATE_PRIORITY?.NORMAL ?? 0);
  ed.offs.push(() => ticker.remove(tick, null));
  const Hooks = globalThis.Hooks;
  if (Hooks?.on) {
    const hookId = Hooks.on("canvasTearDown", () => closeCutsceneEditor({ tearDown: true }));
    ed.offs.push(() => Hooks.off("canvasTearDown", hookId));
  }
}

// A throwing handler must not leave a gesture or the play loop half done.
function guard(fn) {
  return (event) => {
    if (!ed) return;
    try { fn(event); } catch (error) { console.error("Animater | cutscene editor", error); }
  };
}

// Closing mid-play and a canvas teardown (scene switch) both come here: every step runs even if one throws.
export function closeCutsceneEditor({ tearDown = false } = {}) {
  if (!ed) return;
  const e = ed;
  ed = null;
  const step = (what, fn) => { try { fn(); } catch (error) { console.warn(`Animater | cutscene editor close (${what})`, error); } };
  step("save", () => flushSave(e));
  step("tour", () => e.tourStop?.abort());
  step("drag", () => e.dragOff?.());
  for (const off of e.offs) step("listener", off);
  e.offs = [];
  step("canvas edit", () => e.canvasEdit?.destroy?.());
  step("library", () => e.library?.destroy?.());
  step("sounds", () => e.stage.stopSounds());
  // Already let go when a present began: the token holding is shared, so releasing again would drop the present's.
  step("stage", () => { if (!e.stageReleased) e.stage.release(); });
  step("window", () => e.host?.remove());
  step("ui", () => globalThis.document?.body?.classList?.remove(BODY_CLASS));
  step("view", () => { const c = cv(); if (!tearDown && c?.ready && e.priorView) c.pan(e.priorView); });
}

// ---- Present: the editor steps aside while the cutscene plays to everyone ----
export { presentStarted as editorPresentStarted, presentEnded as editorPresentEnded };

function presentStarted() {
  if (!ed) return;
  ed.playing = false;
  ed.held = false;
  ed.hidden = true;
  try { ed.stage.stopSounds(); ed.stage.release(); ed.stageReleased = true; } catch (error) { console.warn("Animater | cutscene editor hide", error); }
  if (ed.host) ed.host.style.display = "none";
  try { ed.canvasEdit?.hidden?.(true); } catch { /* plug-in */ }
}

function presentEnded() {
  // A present that replaced another ends the old one while the new one runs: stay hidden until nothing is presenting.
  if (!ed || !revealAfterPresent(ed.hidden, presenting())) return;
  ed.hidden = false;
  ed.lastPan = null;
  // The stage was released for the present: paint it (and the overlay) afresh.
  ed.paintSig = null;
  ed.painted = null;
  if (ed.host) ed.host.style.display = "";
  try { ed.canvasEdit?.hidden?.(false); } catch { /* plug-in */ }
  render();
}

function present() {
  if (!ed) return;
  flushSave(ed);
  pause();
  const sceneId = cv()?.scene?.id;
  if (!presentCutscene(ed.cs)) { notify("warn", "Could not present: the canvas is not ready."); return; }
  if (!playersWatching(globalThis.game?.users, sceneId)) notify("warn", "No player is viewing this scene: only you will see the cutscene.");
}

// ---- State for the panels ----
const safeList = (fn) => { try { const v = fn(); return Array.isArray(v) ? v : []; } catch { return []; } };
// The cutscene's tokens and the scene's (names, art; gone: in the cutscene, not on the map).
const tokensNow = () => tokenInfo(ed.cs, placeables().map((tk) => ({ id: tk.id, name: tk.document?.name ?? tk.name, img: tk.document?.texture?.src })));
function viewState() {
  const cs = ed.cs;
  return {
    cs,
    list: Object.values(ed.all).map((c) => ({ id: c.id, name: c.name })),
    t: ed.t, playing: ed.playing, held: ed.held, view: ed.view, follow: ed.follow, sel: ed.sel, pps: ed.pps,
    canUndo: ed.history.canUndo, canRedo: ed.history.canRedo,
    lib: ed.lib, tourMenu: !!ed.tourMenu, touring: !!ed.touring,
    tokens: tokensNow(),
    missing: ed.stage.missing,
    // The scene's props and lights a world clip can name (main.mjs lends them).
    props: safeList(() => deps.world?.props?.()),
    lights: safeList(() => deps.world?.lights?.()),
    clock: (() => { try { const h = deps.world?.clockHour?.(); return Number.isFinite(h) ? h : null; } catch { return null; } })(),
  };
}

const BUILDERS = { top: topBarHtml, lib: libraryHtml, insp: inspectorHtml, tl: timelineHtml };
const SCROLLERS = { lib: ".body", tl: ".tlbody" };

// Re-renders the named panels (all four when none are named), each by its own innerHTML. The inspector waits while one
// of its fields has focus, so typing keeps its caret; it catches up when the field loses focus.
function render(...parts) {
  if (!ed?.panels) return;
  const s = viewState();
  for (const part of parts.length ? parts : ["top", "lib", "insp", "tl"]) renderPanel(part, s);
}

function renderPanel(part, s) {
  const el = ed.panels[part];
  const build = BUILDERS[part];
  if (!el || !build) return;
  const doc = globalThis.document;
  const active = doc?.activeElement;
  if (part === "insp" && active && el.contains(active) && isControl(active)) { ed.inspPending = true; return; }
  if (part === "insp") ed.inspPending = false;
  const scroller = SCROLLERS[part] ? el.querySelector(SCROLLERS[part]) : el;
  const scroll = scroller ? [scroller.scrollLeft, scroller.scrollTop] : null;
  const focus = active && el.contains(active) && active.dataset?.field ? { field: active.dataset.field, a: active.selectionStart, b: active.selectionEnd } : null;
  const html = build(s);
  // The timeline swaps only its tracks: its toolbar (the zoom slider being dragged, say) stays the same element.
  const tracks = part === "tl" ? el.querySelector(".tlbody") : null;
  if (tracks && doc?.createElement) {
    const tpl = doc.createElement("template");
    tpl.innerHTML = html;
    const fresh = tpl.content.querySelector(".tlbody");
    if (fresh) tracks.replaceWith(fresh); else el.innerHTML = html;
  } else el.innerHTML = html;
  const again = SCROLLERS[part] ? el.querySelector(SCROLLERS[part]) : el;
  if (again && scroll) { again.scrollLeft = scroll[0]; again.scrollTop = scroll[1]; }
  if (focus) {
    const field = el.querySelector(`[data-field="${focus.field}"]`);
    if (field) {
      field.focus();
      try { if (focus.a != null) field.setSelectionRange(focus.a, focus.b); } catch { /* not a text field */ }
    }
  }
  if (part === "lib" || part === "insp") { try { ed.library?.rendered?.(el, part); } catch (error) { console.warn("Animater | cutscene library", error); } }
}

// During play only the time, the playhead and the stage change.
function showTime() {
  const { top, tl } = ed.panels ?? {};
  const head = tl?.querySelector(".playhead");
  if (head) head.style.left = `${LANE_PAD + ed.t * ed.pps}px`;
  const time = top?.querySelector(".time");
  if (time) time.textContent = `${ed.t.toFixed(1)} / ${ed.cs.length.toFixed(1)} s`;
}

function setTime(t) {
  if (!ed) return;
  const next = clamp(Number.isFinite(t) ? t : 0, 0, ed.cs.length);
  if (next === ed.t) return;
  ed.t = next;
  if (ed.playing) { ed.lastFire = next; ed.stage.stopSounds(); }
  showTime();
  // A selected token without a key shows what a drag would do at this moment.
  if (ed.sel?.kind === "tok") render("insp");
}

function select(sel) {
  if (!ed) return;
  ed.sel = sel ?? null;
  render("insp", "tl");
}

// ---- Edits: every change to the cutscene goes through here ----
// One undo step per gesture: `key` names the gesture (a drag, a focused text field, a slider being dragged); every
// edit with the same key after the first adds no step. Edits that change nothing add no step either.
function edit(fn, key = null, { parts = ["top", "insp", "tl"] } = {}) {
  if (!ed) return false;
  const cs = ed.cs;
  const before = snapshotOf(cs);
  fn(cs);
  fitLength(cs);
  if (snapshotOf(cs) === before) return false;
  ed.rev++;
  if (key == null || ed.gesture !== key) { ed.history.push(before); ed.gesture = key; }
  if (ed.t > cs.length) ed.t = cs.length;
  scheduleSave();
  render(...parts);
  return true;
}

const endGesture = (key) => { if (ed && (key == null || ed.gesture === key)) ed.gesture = null; };

function restore(snap, { keepSel = false } = {}) {
  const cs = restoreSnapshot(snap);
  if (!cs) return;
  cs.id = ed.cs.id;
  ed.cs = cs;
  ed.all[cs.id] = cs;
  ed.rev++;
  if (!keepSel) ed.sel = null;
  ed.gesture = null;
  ed.t = Math.min(ed.t, cs.length);
  scheduleSave();
  render("top", "insp", "tl");
}

function undo() { const snap = ed.history.undo(snapshotOf(ed.cs)); if (snap != null) restore(snap); }

// A gesture cancelled (Escape): if it made an edit, the step it pushed is taken back, leaving nothing to redo.
function dropGesture(key) {
  if (!ed || key == null) return false;
  const made = ed.gesture === key;
  ed.gesture = null;
  if (!made) return false;
  const snap = ed.history.pop();
  if (snap != null) restore(snap, { keepSel: true });
  return snap != null;
}
function redo() { const snap = ed.history.redo(snapshotOf(ed.cs)); if (snap != null) restore(snap); }

// ---- Saving: quiet, about 400 ms after the last edit; flushed on close, on switching and before Present ----
function scheduleSave() {
  const e = ed;
  if (!e || e.cs?.id === CUT_TOUR_ID) return;
  e.savePending = true;
  clearTimeout(e.saveTimer);
  e.saveTimer = setTimeout(() => flushSave(e), SAVE_DELAY_MS);
}

function flushSave(e) {
  if (!e) return;
  clearTimeout(e.saveTimer);
  e.saveTimer = null;
  if (!e.savePending) return;
  e.savePending = false;
  const cs = e.cs;
  if (cs?.id === CUT_TOUR_ID) return; // a tour's practice is never saved
  e.saving = Promise.resolve(e.saving).then(() => saveCutscene(e.scene, cs)).catch((error) => console.warn("Animater | cutscene save", error));
}

// ---- Cutscenes: switch, new, rename, delete ----
function switchTo(id) {
  if (!ed?.all[id] || ed.cs.id === id) return;
  flushSave(ed);
  pause();
  ed.cs = ed.all[id];
  ed.rev++;
  ed.history.clear();
  ed.gesture = null;
  ed.sel = null;
  ed.t = 0;
  ed.lastPan = null;
  render();
}

function newOne() {
  flushSave(ed);
  const cs = newCutscene(`Cutscene ${Object.keys(ed.all).length + 1}`);
  ed.all[cs.id] = cs;
  switchTo(cs.id);
  scheduleSave();
}

async function rename() {
  const e = ed;
  const DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;
  if (!DialogV2) return;
  const answer = await DialogV2.input({
    window: { title: "Rename cutscene" },
    content: `<input name="name" type="text" maxlength="200" value="${esc(e.cs.name)}" autofocus>`,
    rejectClose: false,
  });
  const name = String(answer?.name ?? "").trim().slice(0, 200);
  if (!name || ed !== e) return;
  edit((cs) => { cs.name = name; }, null, { parts: ["top"] });
}

async function remove() {
  const e = ed;
  const DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;
  if (!DialogV2) return;
  const sure = await DialogV2.confirm({ window: { title: "Delete cutscene" }, content: `<p>Delete <b>${esc(e.cs.name)}</b>? This cannot be undone.</p>`, rejectClose: false });
  if (sure !== true || ed !== e) return;
  const id = e.cs.id;
  clearTimeout(e.saveTimer);
  e.savePending = false;
  delete e.all[id];
  // After any save still in flight, or that save would write the cutscene back.
  e.saving = Promise.resolve(e.saving).then(() => deleteCutscene(e.scene, id)).catch((error) => console.warn("Animater | cutscene delete", error));
  const next = Object.keys(e.all)[0];
  if (next) { e.cs = { id: null }; switchTo(next); } else newOne();
}

// ---- Play: the GM's preview, on this screen only ----
function togglePlay() {
  if (!ed) return;
  if (ed.held) { carryOn(); return; }
  if (ed.playing) { pause(); render("top"); return; }
  if (ed.t >= ed.cs.length - 0.01) { ed.t = 0; showTime(); }
  ed.playing = true;
  // What starts right at the playhead fires too.
  ed.lastFire = ed.t - 1e-6;
  render("top");
}

// ■ Stop (and Home): no more playing or waiting, and the playhead back at the start.
function stopToStart() {
  if (!ed) return;
  pause();
  setTime(0);
  showTime();
  render("top");
}

function pause() {
  if (!ed) return;
  ed.playing = false;
  ed.held = false;
  ed.stage.stopSounds();
}

function carryOn() {
  if (!ed?.held) return;
  ed.held = false;
  render("top");
}

function tick() {
  if (!ed || ed.hidden) return;
  try { frame(); } catch (error) {
    // A throw in a ticker callback would stop the whole canvas: stop the preview instead and keep editing.
    console.error("Animater | cutscene editor frame", error);
    if (ed) { ed.playing = false; ed.held = false; }
  }
}

function frame() {
  const canvas = cv();
  if (!canvas?.ready) return;
  if (ed.playing && !ed.held) {
    const dt = Math.min(0.1, Math.max(0, (canvas.app.ticker.deltaMS ?? 16.7) / 1000));
    const step = playStep(ed.cs, ed.t, dt);
    ed.stage.fire(ed.cs, ed.lastFire, step.t);
    ed.lastFire = step.t;
    ed.t = step.t;
    if (step.held !== ed.held || step.playing !== ed.playing) {
      ed.held = step.held;
      ed.playing = step.playing;
      render("top");
    }
    showTime();
  }
  paint();
  if (ed.stage.missing.size !== ed.missingSize) { ed.missingSize = ed.stage.missing.size; render("tl"); }
}

// Paints the stage when something it shows changed: always while playing or while a file is still loading (so it
// shows up), otherwise only when the edit, the time, the view or the screen changed. Held tokens stay held by the
// stage's own ticker either way. Pans only when the target changes, as each pan runs Foundry's whole pan work.
function paint() {
  const screen = screenDims();
  const ids = liveIds();
  const sig = paintSig(ed, screen, ids.size);
  // The frame a last file finishes loading paints once more, so its video seeks and its picture shows.
  const pending = ed.stage.pending?.() ?? 0;
  if (pending === 0 && ed.pendingWas > 0) ed.paintSig = null;
  ed.pendingWas = pending;
  const still = !ed.playing && sig === ed.paintSig && ed.painted && !pending;
  if (still) {
    try { ed.canvasEdit?.paint?.(ed.painted); } catch (error) { console.warn("Animater | cutscene canvas edit", error); }
    return;
  }
  ed.paintSig = sig;
  const stage = stageAt(ed.cs, ed.t, { tokens: ids, gm: ed.view === "dir", placing: ed.view === "dir" && !ed.playing, screenWidth: screen[0] });
  ed.painted = stage;
  // A frame drag on the map holds the view still (holdView), or following would slide the map under the pointer.
  const target = !ed.holdView && (ed.view === "pl" || ed.follow) ? viewFor(stage.camera, { view: ed.view, screen }) : null;
  const key = target ? `${target.x.toFixed(2)}|${target.y.toFixed(2)}|${target.scale.toFixed(5)}|${screen.join("x")}` : null;
  const pan = key && key !== ed.lastPan ? target : null;
  if (pan) ed.lastPan = key;
  ed.stage.paint({ ...stage, camera: pan }, { playing: ed.playing && !ed.held });
  ed.stageReleased = false;
  try { ed.canvasEdit?.paint?.(stage); } catch (error) { console.warn("Animater | cutscene canvas edit", error); }
}

function viewMovedByHand() {
  if (!ed) return;
  if (ed.view === "pl") { ed.lastPan = null; return; } // Player view always shows the camera: it snaps back.
  if (ed.follow) { ed.follow = false; render("top"); }
}

// ---- Keys ----
function onKey(e) {
  if (ed.hidden) return;
  const doc = globalThis.document;
  const target = e.target;
  // Only for the editor, the canvas or the page itself; never inside another window (a dialog, a sheet).
  const ours = target === doc?.body || target === doc?.documentElement || ed.host?.contains(target) || target?.id === "board";
  if (!ours) return;
  const action = editorKey({ key: e.key, ctrlKey: e.ctrlKey, metaKey: e.metaKey, shiftKey: e.shiftKey, repeat: e.repeat, field: isField(target) || isField(doc?.activeElement) });
  if (!action) return;
  // Escape is only the editor's while a drag is going on: otherwise Foundry keeps it (closing windows and the like).
  if (action === "cancel" && !cancelDrags()) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  if (action === "undo") undo();
  else if (action === "redo") redo();
  else if (action === "play") togglePlay();
  else if (action === "stop") stopToStart();
  else if (action === "delete") deleteSelection();
}

// Escape mid-drag: a map gesture or a timeline drag ends as if it never happened. True when one was cancelled.
function cancelDrags() {
  let done = false;
  try { done = ed.canvasEdit?.cancelGesture?.() === true; } catch (error) { console.warn("Animater | cutscene canvas edit", error); }
  const d = ed.drag;
  if (d) {
    ed.drag = null;
    ed.dragOff?.();
    ed.dragOff = null;
    dropGesture(d);
    done = true;
  }
  return done;
}

// ---- Clicks ----
function onClick(e) {
  const el = e.target?.closest?.("[data-act]");
  if (!el || !ed.panels.root.contains(el) || el.disabled) return;
  const act = el.dataset.act;
  const val = el.dataset.val;
  // A button keeps focus after a click; Space would then press it as well as play.
  if (el.tagName === "BUTTON") el.blur?.();
  try { if (ed.library?.act?.(act, val, el, api) === true) return; } catch (error) { console.warn("Animater | cutscene library", error); return; }
  if (topAct(act, val) || libraryAct(act, val) || inspectorAct(act, val) || timelineAct(act)) return;
}

function topAct(act, val) {
  switch (act) {
    case "play": togglePlay(); return true;
    case "stop": stopToStart(); return true;
    case "continue": carryOn(); return true;
    case "follow": ed.follow = true; ed.lastPan = null; render("top"); return true;
    case "undo": undo(); return true;
    case "redo": redo(); return true;
    case "view":
      ed.view = val === "pl" ? "pl" : "dir";
      if (ed.view === "pl") ed.sel = null;
      ed.lastPan = null;
      render("top", "insp", "tl");
      return true;
    case "present": present(); return true;
    case "close": closeCutsceneEditor(); return true;
    case "tours": ed.tourMenu = !ed.tourMenu; render("top"); return true;
    case "tour": ed.tourMenu = false; render("top"); void startCutsceneTour(val); return true;
    case "cut-new": newOne(); return true;
    case "cut-rename": void rename(); return true;
    case "cut-delete": void remove(); return true;
    default: return false;
  }
}

function libraryAct(act, val) {
  if (["lib-tab", "lib-src", "lib-cat", "jb-open", "jb-back", "jb-more"].includes(act)) {
    ed.lib = libAct(ed.lib, act, val);
    render("lib");
    return true;
  }
  return false;
}

// The inspector's buttons and every panel's fields live in cutscene-editor-inspector.mjs.
const insp = inspectorPart({
  get state() { return ed; },
  edit, select, render, endGesture, switchTo, hint, screenDims, isField, setTime: (t) => setTime(t), tokens: () => tokensNow(),
  deleteSelection: () => deleteSelection(),
});
const { inspectorAct, onFocusIn, onFocusOut, onInput, onChange, selClip, tokenSpot } = insp;

function timelineAct(act) {
  if (act === "wait-add") {
    if (ed.cs.waits.some((w) => Math.abs(w - ed.t) < 0.05)) return true;
    edit((cs) => { cs.waits.push(Math.round(ed.t * 10) / 10); cs.waits.sort((a, b) => a - b); });
    return true;
  }
  if (act === "split") {
    const c = selClip();
    if (!c || !(c.t < ed.t && ed.t < c.t + c.d)) { hint("Select a clip under the playhead to split it."); return true; }
    let made = null;
    edit((cs) => { made = splitClip(cs, c.id, ed.t); });
    if (!made) hint("Too close to the clip's end to split.");
    return true;
  }
  if (act === "delete-selection") { deleteSelection(); return true; }
  return false;
}

function deleteSelection() {
  const sel = ed.sel;
  if (!sel) return;
  edit((cs) => { deleteSelected(cs, sel); });
  select(null);
}

// ---- Timeline gestures: scrub, clip move and ends, key drag, wait drag and double-click, length drag ----
function lanesX(clientX) {
  const lanes = ed.panels.tl.querySelector(".lanes");
  return lanes ? clientX - lanes.getBoundingClientRect().left : 0;
}

function onTimelineDown(e) {
  if (e.button !== 0 || ed.drag) return;
  const lanes = ed.panels.tl.querySelector(".lanes");
  if (!lanes?.contains(e.target)) return;
  const x = lanesX(e.clientX);
  const cs = ed.cs;
  const len = cs.length;
  const clipEl = e.target.closest(".clip[data-clip]");
  const keyEl = e.target.closest(".key[data-key]");
  const waitEl = e.target.closest(".wait[data-wait]");
  const lenEl = e.target.closest(".lenend");
  let drag = null;
  let sel = ed.sel;
  if (clipEl) {
    const c = cs.clips.find((q) => q.id === clipEl.dataset.clip);
    if (!c) return;
    sel = { kind: "clip", id: c.id };
    drag = { type: e.target.closest("[data-edge]")?.dataset.edge || "move", id: c.id, x0: x, t0: c.t, d0: c.d, len };
  } else if (keyEl) {
    const [track, a, b] = keyEl.dataset.key.split(":");
    const own = track === "cam" || track === "sun";
    const list = track === "cam" ? cs.cam : track === "sun" ? cs.sun ?? [] : cs.tokens[a] ?? [];
    const k = list.find((q) => q.id === (own ? a : b));
    if (!k) return;
    sel = own ? { kind: track, id: k.id } : { kind: "tokkey", tok: a, id: k.id };
    // (The first camera key opens the cutscene and stays at 0; the first sun key can move.)
    drag = { type: "key", track, tok: own ? null : a, id: k.id, x0: x, t0: k.t, len, first: track !== "sun" && byT(list)[0] === k };
    setTime(k.t);
  } else if (lenEl) {
    drag = { type: "len", x0: x, len0: len };
  } else if (waitEl) {
    const w = Number(waitEl.dataset.wait);
    sel = { kind: "wait", t: w };
    drag = { type: "wait", w, cur: null, x0: x, len };
  } else {
    drag = { type: "scrub" };
    setTime(snapTime(timeFromX(x, ed.pps, len), e.shiftKey));
  }
  ed.drag = drag;
  ed.gesture = null;
  const win = globalThis.window ?? globalThis;
  const move = guard(onTimelineMove);
  const up = guard(onTimelineUp);
  win.addEventListener("pointermove", move);
  win.addEventListener("pointerup", up);
  win.addEventListener("pointercancel", up);
  ed.dragOff = () => {
    win.removeEventListener("pointermove", move);
    win.removeEventListener("pointerup", up);
    win.removeEventListener("pointercancel", up);
  };
  if (sel !== ed.sel) select(sel);
}

function onTimelineMove(e) {
  const d = ed.drag;
  if (!d) return;
  const x = lanesX(e.clientX);
  const dt = (x - (d.x0 ?? x)) / ed.pps;
  const free = !!e.shiftKey;
  if (d.type === "scrub") { setTime(snapTime(timeFromX(x, ed.pps, ed.cs.length), free)); return; }
  if (d.type === "move" || d.type === "l" || d.type === "r") {
    edit((cs) => { const c = cs.clips.find((q) => q.id === d.id); if (c) Object.assign(c, dragClip(d.type, d, dt, d.len, free)); }, d);
    return;
  }
  if (d.type === "key") {
    if (d.first) return;
    let t = null;
    edit((cs) => {
      const list = d.track === "cam" ? cs.cam : d.track === "sun" ? cs.sun ?? [] : cs.tokens[d.tok] ?? [];
      const k = list.find((q) => q.id === d.id);
      if (k) { k.t = dragKey(d.t0, dt, d.len, free); t = k.t; }
    }, d);
    if (t != null) setTime(t);
    return;
  }
  if (d.type === "wait") {
    edit((cs) => {
      const now = d.cur ?? d.w;
      const i = cs.waits.indexOf(now);
      if (i < 0) return;
      cs.waits[i] = dragWait(d.w, dt, d.len, free);
      d.cur = cs.waits[i];
    }, d);
    return;
  }
  if (d.type === "len") edit((cs) => { cs.length = dragLength(d.len0, dt, cs, free); }, d);
}

function onTimelineUp() {
  const d = ed.drag;
  ed.drag = null;
  ed.dragOff?.();
  ed.dragOff = null;
  endGesture(d);
  // Lists stay in time order (readers sort anyway; this keeps the stored order tidy).
  const cs = ed.cs;
  cs.cam.sort((a, b) => a.t - b.t);
  for (const list of Object.values(cs.tokens)) list.sort((a, b) => a.t - b.t);
  cs.waits.sort((a, b) => a - b);
  cs.clips.sort((a, b) => a.t - b.t);
  // A dragged wait stays selected at its new time.
  if (d?.type === "wait" && d.cur != null && ed.sel?.kind === "wait") select({ kind: "wait", t: d.cur });
}

function onTimelineDouble(e) {
  const waitEl = e.target?.closest?.(".wait[data-wait]");
  if (!waitEl) return;
  const w = Number(waitEl.dataset.wait);
  edit((cs) => { cs.waits = cs.waits.filter((q) => q !== w); });
  if (ed.sel?.kind === "wait") select(null);
}

// ---- Drag and drop from the library onto a timeline row: at that time, at the camera's centre ----
function onDragStart(e) {
  const el = e.target?.closest?.("[data-drag]");
  if (!el || !e.dataTransfer) return;
  e.dataTransfer.setData("text/plain", el.dataset.drag);
  e.dataTransfer.effectAllowed = "copy";
}

function onTimelineDragOver(e) {
  if (!e.target?.closest?.(".lane[data-row]")) return;
  e.preventDefault();
  if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
}

function onTimelineDrop(e) {
  const lane = e.target?.closest?.(".lane[data-row]");
  if (!lane) return;
  e.preventDefault();
  const payload = e.dataTransfer?.getData("text/plain");
  const t = snapTime(timeFromX(lanesX(e.clientX), ed.pps, ed.cs.length), !!e.shiftKey);
  const row = lane.dataset.row;
  const made = addClipFromPayload(payload, { t, on: row.startsWith("tok:") ? row.slice(4) : undefined });
  if (!made) hint(dropHint(payload));
}

// A sun key at the hour at time t (default the playhead), selected; returns it.
function addSunKey(hour, t = ed?.t ?? 0) {
  if (!ed) return null;
  let made = null;
  edit((cs) => { made = setSunKey(cs, clamp(t, 0, cs.length), hour); });
  if (made) select({ kind: "sun", id: made.id });
  return made ? { type: "sun", ...made } : null;
}

// Adds the clip a library payload describes. `at`: {t, x?, y?, on?}; x/y default to the camera's centre at t (or the
// middle of the view). Returns the new clip, selected, or null. Task 6 calls this for drops on the map.
function addClipFromPayload(payload, at = {}) {
  if (!ed) return null;
  const t = clamp(Number.isFinite(at.t) ? at.t : ed.t, 0, ed.cs.length);
  // A sun card: a key of the Sun row at that time (wherever it is dropped).
  const sunHour = typeof payload === "string" && /^world:sun:/.test(payload) ? Number(payload.slice(10)) : NaN;
  if (Number.isFinite(sunHour)) return addSunKey(sunHour, t);
  const cam = cameraAt(ed.cs, t);
  const pivot = cv()?.stage?.pivot;
  const x = Number.isFinite(at.x) ? at.x : cam?.x ?? pivot?.x ?? 0;
  const y = Number.isFinite(at.y) ? at.y : cam?.y ?? pivot?.y ?? 0;
  let label;
  if (typeof payload === "string" && payload.startsWith("jb2a|")) {
    const [, key, ...rest] = payload.split("|");
    label = (ed.lib.jb2a ?? []).find((g) => g.key === key)?.files?.find((f) => f.file === rest.join("|"))?.label;
  }
  // Dropped on a token: words go above its head (spoken by it), pictures and effects at its centre.
  const token = at.on ? cv()?.tokens?.get?.(at.on) : null;
  const spot = token ? tokenSpot(at.on, t) : null;
  const box = spot ? { x: spot.x, y: spot.y, w: token.w ?? 0, h: token.h ?? 0 } : null;
  const place = (box && tokenDropSpot(payload, box, cv()?.dimensions?.size)) ?? { x, y };
  const clip = clipFromPayload(payload, { t, x: Math.round(place.x), y: Math.round(place.y), on: at.on, tile: at.tile, light: at.light }, { label });
  if (!clip) return null;
  // A picture starts fitted to the camera frame (its library thumbnail already knows its size).
  if (clip.type === "img") {
    const [W, H] = screenDims();
    const zoom = cam?.scale || cv()?.stage?.scale?.x || 1;
    clip.scale = fitPicture(mediaSize(clip.file), { w: W / zoom, h: H / zoom });
  }
  let made = null;
  edit((cs) => { made = addClip(cs, clip); });
  if (made) select({ kind: "clip", id: made.id });
  return made;
}

// A picture's own size from its thumbnail in the library, or null while it has not loaded.
function mediaSize(file) {
  const tiles = ed?.panels?.lib?.querySelectorAll?.("[data-drag]") ?? [];
  for (const tile of tiles) {
    if (tile.dataset.drag !== `img:${file}`) continue;
    const m = tile.querySelector("img, video");
    const w = m?.naturalWidth || m?.videoWidth, h = m?.naturalHeight || m?.videoHeight;
    return w && h ? { w, h } : null;
  }
  return null;
}

// ---- "Show me": a guided tour on a made-up scene (./cutscene-practice-scene.mjs, ../ui/cutscene-tour.mjs) ----
// The tour never touches the GM's own scenes or tokens: it makes a temporary scene with two made-up tokens, shows it on
// this screen only, and opens the editor there on a practice cutscene with its own undo, never saved (scheduleSave and
// flushSave skip its id). When the tour ends (Finish, Stop, Esc, a real click elsewhere, an error, or the editor
// closing), the GM's scene comes back with the editor on their cutscene, its playhead, selection, library tab, view and
// undo steps, and the made-up scene is deleted. `run` is the tour and `ops` the scene work (a test lends its own).
// Returns the tour's promise, or null when it cannot start (one already running).
let touringNow = false;
const liveTokens = () => placeables().filter((tk) => tk?.id && tk.visible !== false).map((tk) => ({ id: tk.id, name: tk.document?.name ?? tk.name }));
export function startCutsceneTour(which, run = runCutsceneTour, ops = PRACTICE_OPS) {
  const was = ed;
  if (!was || was.touring || was.hidden || touringNow) return null;
  touringNow = true;
  const tour = Object.hasOwn(CUT_TOURS, which) ? which : "first";
  flushSave(was);
  pause();
  was.stage.stopSounds();
  was.tourMenu = false;
  was.touring = true;
  render("top");
  const back = { scene: was.scene, id: was.cs.id, t: was.t, sel: was.sel, view: was.view, follow: was.follow, lib: was.lib, history: was.history };
  return (async () => {
    let scene = null, session = false;
    try {
      try { scene = await ops.make(); } catch (error) { notify("warn", "Could not make the practice scene for the tour."); throw error; }
      // A tour session (./tour-session.mjs) while the practice scene stands: this screen does its GM work itself
      // (./tour-acting.mjs), and ends it once the scene is gone. A session already running (a welcome tour) is left be.
      if (!isTouring()) { beginTour(globalThis.game?.user?.id ?? null); session = true; }
      closeCutsceneEditor();
      if (!(await ops.go(scene))) throw new Error("the practice scene did not show");
      const practice = newCutscene("Practice");
      practice.id = CUT_TOUR_ID;
      if (!openCutsceneEditor(null, { practice })) throw new Error("the editor did not open on the practice scene");
      const cast = tourCast(liveTokens(), CUT_TOURS[tour].tokens);
      if (!cast) throw new Error("the practice scene has no tokens");
      await practiceTour(ed, tour, cast, run);
    } catch (error) {
      console.error("Animater | cutscene tour", error);
    } finally {
      try { await goBack(back, scene, ops); } finally { if (session) endTour(); touringNow = false; }
    }
  })();
}

// The tour itself, in the editor open on the practice cutscene.
function practiceTour(e, tour, cast, run) {
  Object.assign(e, { touring: true, tourMenu: false, tourStop: new AbortController(), t: 0, sel: null, view: "dir", follow: true, lib: { ...e.lib, tab: "fx" }, history: undoRedo(HISTORY) });
  render();
  const quiet = () => { try { e.canvasEdit?.cancelGesture?.(); e.canvasEdit?.closeWords?.(false); } catch (error) { console.warn("Animater | cutscene tour", error); } };
  const host = {
    get root() { return e.panels?.root ?? null; },
    signal: e.tourStop.signal,
    practice: () => ed === e && e.cs.id === CUT_TOUR_ID,
    board: () => cv()?.app?.view ?? null,
    toClient: (p) => { const c = cv()?.clientCoordinatesFromCanvas?.(p); return c ? { x: c.x, y: c.y } : { x: p.x, y: p.y }; },
    grid: () => cv()?.dimensions?.size ?? 100,
    t: () => e.t,
    playing: () => ed === e && e.playing,
    tokenBox: (id) => { const tk = cv()?.tokens?.get?.(id), spot = tokenSpot(id, e.t); return tk && spot ? { x: spot.x, y: spot.y, w: tk.w ?? 0, h: tk.h ?? 0 } : null; },
    frame: () => { const cam = cameraAt(e.cs, e.t); if (!cam) return null; const [W, H] = screenDims(), w = W / cam.scale, h = H / cam.scale; return { x: cam.x - w / 2, y: cam.y - h / 2, w, h }; },
    laneX: (t) => { const lanes = e.panels?.tl?.querySelector(".lanes"); return (lanes?.getBoundingClientRect().left ?? 0) + LANE_PAD + t * e.pps; },
    snapshot: () => ({ cs: snapshotOf(e.cs), t: e.t, sel: e.sel, lib: { ...e.lib }, view: e.view, follow: e.follow }),
    restore: (snap) => {
      if (!host.practice()) return;
      quiet();
      pause();
      e.stage.stopSounds();
      const cs = restoreSnapshot(snap.cs);
      if (!cs) return;
      cs.id = CUT_TOUR_ID;
      e.all[CUT_TOUR_ID] = cs;
      Object.assign(e, { cs, t: snap.t, sel: snap.sel, lib: snap.lib, view: snap.view, follow: snap.follow, gesture: null, lastPan: null });
      e.rev++;
      render();
    },
  };
  return Promise.resolve().then(() => run(host, tour, cast)).finally(() => { if (ed === e) quiet(); });
}

// Back to the GM's scene and their cutscene as they left it; the made-up scene is deleted. Each step runs even if one
// throws.
async function goBack(back, scene, ops) {
  const step = async (what, fn) => { try { await fn(); } catch (error) { console.warn(`Animater | cutscene tour (${what})`, error); } };
  if (ed?.cs?.id === CUT_TOUR_ID) await step("close", () => closeCutsceneEditor());
  const home = ops.scene?.(back.scene?.id) ?? back.scene;
  if (scene && cv()?.scene?.id !== home?.id) await step("scene", () => ops.go(home));
  await step("editor", () => {
    if (!ed) openCutsceneEditor(back.id);
    const e = ed;
    if (!e) return;
    e.touring = false;
    e.tourStop = null;
    if (e.cs.id !== back.id && e.all[back.id]) switchTo(back.id);
    if (e.cs.id === back.id) Object.assign(e, { t: Math.min(back.t, e.cs.length), sel: back.sel, history: back.history });
    Object.assign(e, { view: back.view, follow: back.follow, lib: { ...back.lib, recipes: e.lib.recipes, jb2a: e.lib.jb2a ?? back.lib.jb2a, images: e.lib.images?.length ? e.lib.images : back.lib.images, sounds: e.lib.sounds?.length ? e.lib.sounds : back.lib.sounds }, lastPan: null });
    e.rev++;
    render();
  });
  if (scene) await step("drop", () => ops.drop(scene));
}

// ---- What the plug-ins (map editing, library) get ----
const api = {
  get state() { return ed; },
  get cs() { return ed?.cs ?? null; },
  get insets() { return EDITOR_INSETS; },
  // The deps main.mjs lent (findRecipe, playLocal, listRecipes, and optionally mediaLoader: the shared MediaLibraryLoader).
  get deps() { return deps; },
  stage: () => ed?.stage ?? null,
  edit,
  endGesture,
  select,
  render,
  setTime,
  hint,
  viewState: () => (ed ? viewState() : null),
  addClipFromPayload,
  holdView: (on) => { if (ed) ed.holdView = !!on; },
  // A cancelled gesture's edit is taken back (canvas-edit calls this on Escape and other cancels).
  dropGesture,
};

// The macro API (main.mjs hangs it on the module's api as `cutscene`): open the editor, list this scene's cutscenes,
// present one by id or name (case-insensitive) to every screen, link() one for a journal, or stop.
// present(nameOrId, { scene }) looks on this scene first, then on every scene (or only on `scene`, an id or a name);
// a cutscene on another scene activates that scene for everyone first. It resolves true once the cutscene plays.
export function cutsceneApi() {
  const mine = () => Object.values(loadCutscenes(globalThis.canvas?.scene));
  return {
    open: (id) => openCutsceneEditor(id),
    list: () => mine().map((cs) => ({ id: cs.id, name: cs.name })),
    present: async (nameOrId, { scene } = {}) => (String(nameOrId ?? "").trim() ? playCutsceneRef(String(nameOrId).trim(), scene) : false),
    // The journal link to a cutscene ("@Cutscene[sceneId.id]{name}"), or null.
    link: (nameOrId, { scene } = {}) => { const f = findAnyCutscene(String(nameOrId ?? ""), scene); return f ? cutsceneLink({ sceneId: f.sceneId, id: f.cs.id, name: f.cs.name }) : null; },
    stop: () => stopPresenting(),
  };
}
