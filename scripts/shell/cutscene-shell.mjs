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
  newCutscene, cameraAt, tokenAt, lineAt, titleAt, startsBetween, beatBetween,
  slideTake, deleteTake, packCutscene, unpackCutscene,
} from "../engines/cutscene/cutscene-model.mjs";
import { cutscenePanelHtml } from "../ui/cutscene-panel.mjs";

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
  return scene.update({ [`flags.${ID}.cutscenes.${cs.id}`]: value });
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

const current = () => (currentId ? list[currentId] ?? null : null);
const sortedList = () => Object.values(list).sort((a, b) => String(a.name).localeCompare(String(b.name)));
const tokenNames = () => {
  const out = {};
  for (const tk of globalThis.canvas?.tokens?.placeables ?? []) out[tk.id] = { name: tk.document?.name ?? tk.name ?? tk.id };
  return out;
};
const round1 = (n) => Math.round(n * 10) / 10;

function panelHtml() {
  return cutscenePanelHtml({ list: sortedList(), cs: current(), t, tokens: tokenNames(), open, sel, recording: false, held: heldAtBeat, playing });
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
    token.mesh.alpha = h.alpha * alpha;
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
      h = { token, x: token.position.x, y: token.position.y, meshX: token.mesh.position.x, meshY: token.mesh.position.y, alpha: token.mesh.alpha, at };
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
    token.position.set(h.x, h.y);
    if (token.mesh && !token.mesh.destroyed) { token.mesh.position.set(h.meshX, h.meshY); token.mesh.alpha = h.alpha; }
    token.renderFlags?.set?.({ refreshPosition: true, refreshMesh: true });
  } catch { /* the token went away meanwhile */ }
}

const OVERLAY_CSS = `
#animater-cutscene-overlay { position: fixed; inset: 0; pointer-events: none; z-index: 99990; }
#animater-cutscene-overlay .an-cs-line { position: absolute; left: 50%; bottom: 14%; transform: translateX(-50%); max-width: 70%; text-align: center; font: 22px Georgia, serif; color: #f4ead6; text-shadow: 0 2px 6px #000; background: #000a; padding: 4px 12px; border-radius: 4px; opacity: 0; transition: opacity .35s; }
#animater-cutscene-overlay .an-cs-line b { color: #c9a26b; font-weight: normal; font-style: italic; }
#animater-cutscene-overlay .an-cs-title { position: absolute; left: 50%; top: 30%; transform: translate(-50%, -50%); font: 40px Georgia, serif; letter-spacing: 3px; color: #f4ead6; text-shadow: 0 3px 10px #000; opacity: 0; transition: opacity .6s; white-space: nowrap; }
#animater-cutscene-overlay .on { opacity: 1; }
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
  const box = app?.rendered && !app.minimized ? app.element?.getBoundingClientRect?.() : null;
  const tall = globalThis.innerHeight || 900;
  lineEl.style.bottom = box && box.top < tall * 0.9 ? `${Math.round(tall - box.top + 12)}px` : "";
  if (line) {
    const html = (line.who ? `<b>${esc(line.who)}:</b> ` : "") + esc(line.text);
    if (lineEl.innerHTML !== html) lineEl.innerHTML = html;
  }
  if (title && titleEl.textContent !== String(title.text ?? "")) titleEl.textContent = String(title.text ?? "");
}

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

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

function frame() {
  const cs = current(), ticker = globalThis.canvas?.app?.ticker;
  if (!cs || !previewing) { stopPreview(); return; }
  if (playing) {
    let next = t + Math.min(0.1, (ticker?.deltaMS ?? 16) / 1000);
    const beat = beatBetween(cs, t, next);
    if (beat) { next = beat.t; playing = false; heldAtBeat = true; }
    fire(cs, lastT, next);
    lastT = next;
    t = next;
    if (t >= cs.length) { t = cs.length; stopPreview(); redraw(); return; }
    if (beat) redraw();
  }
  paint(stageAt(cs, t, { tokens: liveIds }));
  redrawClock();
}

function startPreview() {
  const canvas = globalThis.canvas;
  if (previewing || !canvas?.ready || !canvas.app?.ticker) return false;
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

function pressPlay() {
  const cs = current();
  if (!cs) return;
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
    cs.lines.push({ t: at, d: 2.5, who: "", text: "New line…" });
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
  try { await scene.unsetFlag(ID, `cutscenes.${cs.id}`); } catch (error) { console.warn("Animater | cutscene delete", error); }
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
    // Recording and presenting to players come with the socket work; until then these buttons do nothing.
    case "record": case "present": break;
    default: break;
  }
}

// Press on an item: pick it, move the playhead to it, and drag to slide it (or its right edge to lengthen a clip).
// Press on empty timeline: scrub.
function onPointerDown(event) {
  const root = app?.element;
  const cs = current();
  if (!cs || event.button !== 0) return;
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

// For api.cutscene: open the window, list this scene's cutscenes, preview one on this screen, stop the preview.
export function cutsceneApi() {
  return {
    open: () => openCutsceneDirector(),
    list: () => Object.values(loadCutscenes(globalThis.canvas?.scene)).map((cs) => ({ id: cs.id, name: cs.name, length: cs.length })),
    preview: (nameOrId) => {
      if (!globalThis.game?.user?.isGM) return false;
      const all = app?.rendered ? list : loadCutscenes(globalThis.canvas?.scene);
      const wanted = String(nameOrId ?? "").trim().toLowerCase();
      const cs = all[nameOrId] ?? Object.values(all).find((c) => String(c.name).trim().toLowerCase() === wanted);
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
    stop: () => { stopPreview(); if (app?.rendered) redraw(); },
  };
}

let wired = false;
// main.mjs lends what only it has: `findRecipe(nameOrId)` and `playLocal(recipe, context)` (its playTest in preview mode).
export function initCutscenes(given = {}) {
  deps = { ...deps, ...given };
  if (wired) return;
  wired = true;
  const Hooks = globalThis.Hooks;
  Hooks?.on("canvasTearDown", () => { stopPreview(); stopPlacing(); dragging?.(); flushSave(); });
  Hooks?.on("canvasReady", () => { if (app?.rendered) { reload(); redraw(); } });
  globalThis.addEventListener?.("keydown", onKey, true);
  globalThis.addEventListener?.("pointerdown", onAnyPointer, true);
}
