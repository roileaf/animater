// The cutscene editor's window: four HTML panels docked around the live Foundry canvas (which is the stage), the editor
// state, the timeline gestures, the inspector, the GM-only preview loop, Director/Player view, undo/redo and keys.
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
  newCutscene, cameraAt, tokenAt, setTokenKey, removeKey, addClip, removeClip, splitClip, fitLength, keyNear,
} from "../engines/cutscene/cutscene-model.mjs";
import { stageAt, createStage } from "./cutscene-stage.mjs";
import { canvasEdit } from "./cutscene-canvas-edit.mjs";
import { libraryFactory } from "./cutscene-library.mjs";
import { presentCutscene, presenting, loadCutscenes, saveCutscene, deleteCutscene, initPresent, stopPresenting } from "./cutscene-present.mjs";
import { EDITOR_CSS, editorHtml, topBarHtml, libraryHtml, inspectorHtml, timelineHtml, esc } from "../ui/cutscene-editor-html.mjs";
import {
  undoRedo, snapshotOf, restoreSnapshot, timeFromX, snapTime, dragClip, dragKey, dragWait, dragLength, playStep,
  editorKey, viewFor, libAct, clipFromPayload, tokenInfo, EDITOR_INSETS, LANE_PAD, typesText, revealAfterPresent,
} from "./cutscene-editor-timeline.mjs";

export {
  undoRedo, timeFromX, snapTime, dragClip, dragKey, dragWait, dragLength, playStep, editorKey, viewFor, libAct,
  clipFromPayload, tokenInfo, snapshotOf, restoreSnapshot, EDITOR_INSETS, DIRECTOR_ZOOM_OUT, typesText, revealAfterPresent,
} from "./cutscene-editor-timeline.mjs";

const SAVE_DELAY_MS = 400;
const HISTORY = 80;
const BODY_CLASS = "animater-cutscene-editing";
const HOST_ID = "animater-cutscene-editor";
const FRAME_ON_SQUARES = 6;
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

export function openCutsceneEditor(id) {
  const game = globalThis.game, canvas = cv(), doc = globalThis.document;
  if (!game?.user?.isGM || !canvas?.ready || !canvas.scene || !doc?.createElement || !canvas.app?.ticker) return false;
  if (ed) {
    // Hidden by a present that never told it it ended (its end threw): bring it back rather than stay lost.
    if (revealAfterPresent(ed.hidden, presenting())) presentEnded();
    if (id && ed.all[id]) switchTo(id);
    return true;
  }
  if (presenting()) { notify("warn", "A cutscene is playing: stop it first."); return false; }
  const scene = canvas.scene;
  const all = loadCutscenes(scene);
  let cs = (id && all[id]) || Object.values(all)[0];
  let fresh = false;
  if (!cs) { cs = newCutscene("Cutscene 1"); all[cs.id] = cs; fresh = true; }
  try {
    ed = {
      scene, all, cs, t: 0, playing: false, held: false, view: "dir", follow: true, sel: null, pps: 80,
      lib: { tab: "fx", fxSrc: "own", q: "", cat: "All", open: null, shown: 40, recipes: recipeList(), jb2a: null, images: [], sounds: [] },
      history: undoRedo(HISTORY), gesture: null, drag: null, dragOff: null, rdown: null,
      saveTimer: null, savePending: false, saving: null, stageReleased: false, lastFire: 0, lastPan: null, missingSize: 0, hidden: false, inspPending: false, holdView: false,
      stage: createStage({ findRecipe: (n) => deps.findRecipe?.(n) ?? null, playLocal: (...a) => deps.playLocal?.(...a) }),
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
  if (ed.host) ed.host.style.display = "";
  try { ed.canvasEdit?.hidden?.(false); } catch { /* plug-in */ }
  render();
}

function present() {
  if (!ed) return;
  flushSave(ed);
  pause();
  if (!presentCutscene(ed.cs)) notify("warn", "Could not present: the canvas is not ready.");
}

// ---- State for the panels ----
function viewState() {
  const cs = ed.cs;
  return {
    cs,
    list: Object.values(ed.all).map((c) => ({ id: c.id, name: c.name })),
    t: ed.t, playing: ed.playing, held: ed.held, view: ed.view, follow: ed.follow, sel: ed.sel, pps: ed.pps,
    canUndo: ed.history.canUndo, canRedo: ed.history.canRedo,
    lib: ed.lib,
    tokens: tokenInfo(cs, placeables().map((tk) => ({ id: tk.id, name: tk.document?.name ?? tk.name, img: tk.document?.texture?.src }))),
    missing: ed.stage.missing,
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
  if (key == null || ed.gesture !== key) { ed.history.push(before); ed.gesture = key; }
  if (ed.t > cs.length) ed.t = cs.length;
  scheduleSave();
  render(...parts);
  return true;
}

const endGesture = (key) => { if (ed && (key == null || ed.gesture === key)) ed.gesture = null; };

function restore(snap) {
  const cs = restoreSnapshot(snap);
  if (!cs) return;
  cs.id = ed.cs.id;
  ed.cs = cs;
  ed.all[cs.id] = cs;
  ed.sel = null;
  ed.gesture = null;
  ed.t = Math.min(ed.t, cs.length);
  scheduleSave();
  render("top", "insp", "tl");
}

function undo() { const snap = ed.history.undo(snapshotOf(ed.cs)); if (snap != null) restore(snap); }
function redo() { const snap = ed.history.redo(snapshotOf(ed.cs)); if (snap != null) restore(snap); }

// ---- Saving: quiet, about 400 ms after the last edit; flushed on close, on switching and before Present ----
function scheduleSave() {
  const e = ed;
  if (!e) return;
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
  e.saving = Promise.resolve(e.saving).then(() => saveCutscene(e.scene, cs)).catch((error) => console.warn("Animater | cutscene save", error));
}

// ---- Cutscenes: switch, new, rename, delete ----
function switchTo(id) {
  if (!ed?.all[id] || ed.cs.id === id) return;
  flushSave(ed);
  pause();
  ed.cs = ed.all[id];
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

// Paints the stage every frame (videos that finish loading show up, held tokens stay held); pans only when the target
// changes, as each pan runs Foundry's whole pan work.
function paint() {
  const screen = screenDims();
  const stage = stageAt(ed.cs, ed.t, { tokens: liveIds(), gm: ed.view === "dir", screenWidth: screen[0] });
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
  e.preventDefault();
  e.stopImmediatePropagation();
  if (action === "undo") undo();
  else if (action === "redo") redo();
  else if (action === "play") togglePlay();
  else if (action === "delete") deleteSelection();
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
  if (act === "sound-preview") {
    const helper = globalThis.foundry?.audio?.AudioHelper;
    if (val && helper) Promise.resolve(helper.play({ src: val, volume: 0.8, loop: false }, false)).catch(() => {});
    return true;
  }
  if (act === "pick-image" || act === "pick-sound") { hint("Picking files is not available yet."); return true; }
  return false;
}

const selClip = () => (ed.sel?.kind === "clip" ? ed.cs.clips.find((c) => c.id === ed.sel.id) : null);
const selCamKey = (cs = ed.cs) => (ed.sel?.kind === "cam" ? cs.cam.find((k) => k.id === ed.sel.id) : null);
function selTokKey(cs = ed.cs) {
  const sel = ed.sel;
  if (sel?.kind !== "tok" && sel?.kind !== "tokkey") return null;
  const keys = cs.tokens[sel.tok] ?? [];
  return sel.kind === "tokkey" ? keys.find((k) => k.id === sel.id) ?? null : keyNear(keys, ed.t);
}

// Where a token is at time t: its cutscene position, or (with no keys yet) where it stands on the scene.
function tokenSpot(id, t) {
  const at = tokenAt(ed.cs, id, t);
  if (at) return { x: at.x, y: at.y };
  const doc = cv()?.tokens?.get?.(id)?.document;
  return doc && Number.isFinite(doc.x) ? { x: doc.x, y: doc.y } : null;
}

function inspectorAct(act, val) {
  const sel = ed.sel;
  switch (act) {
    case "cam-mode": edit((cs) => { const k = selCamKey(cs); if (k) k.mode = val === "cut" ? "cut" : "glide"; }); return true;
    case "cam-zoom": {
      const f = Number(val);
      const lim = cv()?.dimensions?.scale ?? { min: 0.1, max: 3 };
      edit((cs) => { const k = selCamKey(cs); if (k && f > 0) k.scale = clamp((k.scale || 1) * f, lim.min, lim.max); });
      return true;
    }
    case "cam-frame": {
      const token = cv()?.tokens?.get?.(val);
      const grid = cv()?.dimensions?.size ?? 100;
      const lim = cv()?.dimensions?.scale ?? { min: 0.1, max: 3 };
      edit((cs) => {
        const k = selCamKey(cs);
        const spot = k && tokenSpot(val, k.t);
        if (!spot) return;
        Object.assign(k, { x: spot.x + (token?.w ?? grid) / 2, y: spot.y + (token?.h ?? grid) / 2, scale: clamp(screenDims()[0] / (grid * FRAME_ON_SQUARES), lim.min, lim.max) });
      });
      return true;
    }
    case "key-delete":
      edit((cs) => {
        if (sel?.kind === "cam") removeKey(cs, "cam", sel.id);
        else { const k = selTokKey(cs); if (k) removeKey(cs, "tok", k.id); }
      });
      if (sel?.kind === "cam" || sel?.kind === "tokkey") select(sel.kind === "tokkey" ? { kind: "tok", tok: sel.tok } : null);
      return true;
    case "tok-vis": edit((cs) => { const k = selTokKey(cs); if (k) k.hidden = val === "0"; }); return true;
    case "tok-appear":
    case "tok-vanish": {
      const id = sel?.tok;
      const spot = id && tokenSpot(id, ed.t);
      if (!spot) return true;
      let made = null;
      edit((cs) => { made = setTokenKey(cs, id, ed.t, { ...spot, hidden: act === "tok-vanish" }); });
      if (made) select({ kind: "tokkey", tok: id, id: made.id });
      return true;
    }
    case "tok-fx":
      ed.lib = { ...ed.lib, tab: "fx" };
      render("lib");
      hint("Drag an effect from the left onto the token.");
      return true;
    case "text-color": edit(() => { const c = selClip(); if (c && /^#[0-9a-f]{6}$/i.test(String(val))) c.color = val; }); return true;
    case "text-anim": edit(() => { const c = selClip(); if (c && ["fade", "type", "pop"].includes(val)) c.anim = val; }); return true;
    case "fx-loop": edit(() => { const c = selClip(); if (c) c.loop = val === "1"; }); return true;
    case "fx-other":
      ed.lib = { ...libAct({ ...ed.lib, tab: "fx" }, "lib-src", "jb2a"), open: null };
      render("lib");
      hint("Drag another JB2A effect in; delete this one if you are swapping it.");
      return true;
    case "clip-dup": {
      const c = selClip();
      if (!c) return true;
      let made = null;
      edit((cs) => { made = addClip(cs, { ...c, t: Math.min(c.t + c.d, Math.max(0, cs.length - c.d)) }); });
      if (made) select({ kind: "clip", id: made.id });
      return true;
    }
    case "clip-delete": deleteSelection(); return true;
    default: return false;
  }
}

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

// The first camera key and a token's first key stay: they are where the cutscene opens.
function deleteSelection() {
  const sel = ed.sel;
  if (!sel) return;
  edit((cs) => {
    if (sel.kind === "clip") removeClip(cs, sel.id);
    else if (sel.kind === "cam" && byT(cs.cam)[0]?.id !== sel.id) removeKey(cs, "cam", sel.id);
    else if (sel.kind === "tokkey" && byT(cs.tokens[sel.tok])[0]?.id !== sel.id) removeKey(cs, "tok", sel.id);
  });
  select(null);
}

// ---- Fields ----
function onFocusIn(e) {
  // A text field is one gesture per focus: a fresh focus starts a fresh undo step.
  if (isField(e.target)) endGesture();
}

function onFocusOut(e) {
  endGesture(e.target);
  if (!ed.panels.insp.contains(e.target)) return;
  // Focus moves after focusout: look once it has landed.
  setTimeout(() => { if (ed?.inspPending) render("insp"); }, 0);
}

function onInput(e) {
  const el = e.target?.closest?.("[data-field]");
  if (!el) return;
  const field = el.dataset.field;
  const v = el.value;
  const n = Number(v);
  if (field === "lib-q") { ed.lib = libAct(ed.lib, "lib-q", v); render("lib"); return; }
  if (field === "pps") { ed.pps = clamp(n || 80, 40, 160); render("tl"); return; }
  if (el.type !== "range" && el.tagName !== "TEXTAREA" && el.type !== "text") return;
  const c = selClip();
  switch (field) {
    case "text": if (c) edit(() => { c.text = String(v).slice(0, 500); }, el, { parts: ["top", "tl"] }); break;
    case "size": if (c && n > 0) edit(() => { c.size = n; }, el, { parts: ["top", "tl"] }); break;
    case "fx-scale":
    case "img-scale": if (c && n > 0) edit(() => { c.scale = n; }, el, { parts: ["top", "tl"] }); break;
    case "volume": if (c && Number.isFinite(n)) edit(() => { c.volume = clamp(n, 0, 1); }, el, { parts: ["top"] }); break;
    case "glide":
      if (Number.isFinite(n)) edit((cs) => { const k = selCamKey(cs); if (k) k.glide = Math.max(0, n); }, el, { parts: ["top", "tl"] });
      if (el.nextElementSibling) el.nextElementSibling.textContent = `${n.toFixed(1)}s`;
      break;
    default: break;
  }
}

function onChange(e) {
  const el = e.target?.closest?.("[data-field]");
  if (!el) return;
  const field = el.dataset.field;
  // A slider's release ends its gesture; its value already went in on input.
  if (el.type === "range") { endGesture(el); if (!ed.panels.insp.contains(globalThis.document?.activeElement)) render("insp"); return; }
  if (el.tagName === "TEXTAREA" || el.type === "text") return;
  const v = el.value;
  const n = Number(v);
  const c = selClip();
  switch (field) {
    case "cut": switchTo(v); break;
    case "keepEnd": edit((cs) => { cs.keepEnd = !!el.checked; }, null, { parts: ["top"] }); break;
    case "lib-cat": ed.lib = libAct(ed.lib, "lib-cat", v); render("lib"); break;
    case "font": if (c && ["title", "speech", "hand", "rune"].includes(v)) edit(() => { c.font = v; }); break;
    case "who": if (c) edit(() => { if (v) c.who = v; else delete c.who; }); break;
    case "fx-recipe": if (c && v) edit(() => { c.recipe = v; }); break;
    case "jb-look":
      if (c && v) {
        const label = (ed.lib.jb2a ?? []).find((g) => g.key === c.key)?.files?.find((f) => f.file === v)?.label;
        edit(() => { c.file = v; if (label) c.look = label; });
      }
      break;
    case "fadeOut": if (c && Number.isFinite(n)) edit(() => { c.fadeOut = Math.max(0, n); }); break;
    case "t": if (c && Number.isFinite(n)) edit((cs) => { c.t = clamp(n, 0, Math.max(0, cs.length - c.d)); }); break;
    case "d": if (c && Number.isFinite(n)) edit((cs) => { c.d = clamp(n, 0.3, Math.max(0.3, cs.length - c.t)); }); break;
    default: break;
  }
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
    const list = track === "cam" ? cs.cam : cs.tokens[a] ?? [];
    const k = list.find((q) => q.id === (track === "cam" ? a : b));
    if (!k) return;
    sel = track === "cam" ? { kind: "cam", id: k.id } : { kind: "tokkey", tok: a, id: k.id };
    drag = { type: "key", track, tok: track === "cam" ? null : a, id: k.id, x0: x, t0: k.t, len, first: byT(list)[0] === k };
    setTime(k.t);
  } else if (lenEl) {
    drag = { type: "len", x0: x, len0: len };
  } else if (waitEl) {
    drag = { type: "wait", w: Number(waitEl.dataset.wait), cur: null, x0: x, len };
  } else {
    drag = { type: "scrub" };
    setTime(timeFromX(x, ed.pps, len));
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
  if (d.type === "scrub") { setTime(timeFromX(x, ed.pps, ed.cs.length)); return; }
  if (d.type === "move" || d.type === "l" || d.type === "r") {
    edit((cs) => { const c = cs.clips.find((q) => q.id === d.id); if (c) Object.assign(c, dragClip(d.type, d, dt, d.len, free)); }, d);
    return;
  }
  if (d.type === "key") {
    if (d.first) return;
    let t = null;
    edit((cs) => {
      const list = d.track === "cam" ? cs.cam : cs.tokens[d.tok] ?? [];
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
}

function onTimelineDouble(e) {
  const waitEl = e.target?.closest?.(".wait[data-wait]");
  if (!waitEl) return;
  const w = Number(waitEl.dataset.wait);
  edit((cs) => { cs.waits = cs.waits.filter((q) => q !== w); });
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
  if (!made) hint("Drop effects, words, pictures and sounds from the library.");
}

// Adds the clip a library payload describes. `at`: {t, x?, y?, on?}; x/y default to the camera's centre at t (or the
// middle of the view). Returns the new clip, selected, or null. Task 6 calls this for drops on the map.
function addClipFromPayload(payload, at = {}) {
  if (!ed) return null;
  const t = clamp(Number.isFinite(at.t) ? at.t : ed.t, 0, ed.cs.length);
  const cam = cameraAt(ed.cs, t);
  const pivot = cv()?.stage?.pivot;
  const x = Number.isFinite(at.x) ? at.x : cam?.x ?? pivot?.x ?? 0;
  const y = Number.isFinite(at.y) ? at.y : cam?.y ?? pivot?.y ?? 0;
  let label;
  if (typeof payload === "string" && payload.startsWith("jb2a|")) {
    const [, key, ...rest] = payload.split("|");
    label = (ed.lib.jb2a ?? []).find((g) => g.key === key)?.files?.find((f) => f.file === rest.join("|"))?.label;
  }
  const clip = clipFromPayload(payload, { t, x, y, on: at.on }, { label });
  if (!clip) return null;
  let made = null;
  edit((cs) => { made = addClip(cs, clip); });
  if (made) select({ kind: "clip", id: made.id });
  return made;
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
};

// The macro API (main.mjs hangs it on the module's api as `cutscene`): open the editor, list this scene's cutscenes,
// present one by id or name (case-insensitive) to every screen, or stop. present() is false when none matches.
export function cutsceneApi() {
  const mine = () => Object.values(loadCutscenes(globalThis.canvas?.scene));
  return {
    open: (id) => openCutsceneEditor(id),
    list: () => mine().map((cs) => ({ id: cs.id, name: cs.name })),
    present: (nameOrId) => {
      const key = String(nameOrId ?? "").trim().toLowerCase();
      if (!key) return false;
      const all = mine();
      const cs = all.find((c) => c.id === nameOrId) ?? all.find((c) => String(c.name ?? "").trim().toLowerCase() === key);
      return cs ? presentCutscene(cs) : false;
    },
    stop: () => stopPresenting(),
  };
}
