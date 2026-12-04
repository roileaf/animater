// Editing the cutscene on the map: the camera frame (draw a box, slide it by its edge or label, size it by a corner),
// token walks (drag a token: a key at the playhead), placed clips (drag words, pictures and effect markers), words edited
// in place (double-click), and drops from the library onto the map. Plugs into the editor shell through
// setCanvasEdit(canvasEdit): the shell calls canvasEdit(api) when it opens and paint(stage) every frame after the stage.
//
// The pure half (hit order, frame maths) is exported and tested under node. The Foundry half touches canvas, PIXI and
// the DOM only inside functions, so the file imports under plain node.
//
// Frame convention (the same as the shell's viewFor): a camera key {x, y, scale} is what a player's whole screen shows,
// so on the map the frame is screenW / scale wide and screenH / scale high, centred on (x, y), where [screenW, screenH]
// is canvas.screenDimensions. Player view fits exactly that rectangle into the middle between the editor's panels
// (middleWidth / viewScale on its limiting side); Director view shows it 1.75 times smaller.
import { cameraAt, clipsAt, keyNear, setCamKey, setTokenKey, textPx, clipPlace, setClipPlace } from "../engines/cutscene/cutscene-model.mjs";
import { viewFor, clipFromPayload, dropHint, EDITOR_INSETS, DIRECTOR_ZOOM_OUT } from "./cutscene-editor-timeline.mjs";

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const num = Number.isFinite;

// Screen pixels: the overlay keeps these sizes at any zoom.
export const HANDLE_PX = 11;   // a corner handle's reach (its square is 18 px)
export const EDGE_PX = 9;      // the edge band, on either side of the frame line
export const MOVE_PX = 4;      // a press that moves less is a click
export const BOX_PX = 12;      // a box needs more than this on each side, or it is a slip of the hand
export const MARKER_PX = 20;   // an effect marker's radius
const DIM_ALPHA = 0.6;
const CAM_INK = 0xff6a3d;
const TOK_INK = 0x7fb0ff;
const FX_INK = 0xc58cff;
const WARN_INK = 0xffc94d;
const TEXT_INK = "#f0d27a";

// ---- Pure: frame maths ----
const dims = (screen) => (Array.isArray(screen) ? [screen[0] || 1920, screen[1] || 1080] : [screen?.w || 1920, screen?.h || 1080]);
const inside = (p, r) => !!p && !!r && p.x >= r.x && p.y >= r.y && p.x <= r.x + r.w && p.y <= r.y + r.h;

// The frame a camera key shows, as a rectangle on the map {x, y (top-left), w, h}.
export function frameRect(cam, screen) {
  const [W, H] = dims(screen);
  const s = cam?.scale > 0 ? cam.scale : 1;
  const w = W / s, h = H / s;
  return { x: cam.x - w / 2, y: cam.y - h / 2, w, h };
}

// The camera key that shows a rectangle (its width decides; the rectangle has the screen's aspect).
export function camFromRect(r, screen) {
  const [W] = dims(screen);
  return { x: r.x + r.w / 2, y: r.y + r.h / 2, scale: W / Math.max(1e-6, r.w) };
}

// The camera key the GM's view shows now: viewFor undone. With no camera keys yet, the frame is what this view would
// frame, so sliding or sizing it makes the first key from there.
export function camFromView(v, { view = "dir", screen = [1920, 1080], insets = EDITOR_INSETS } = {}) {
  if (!v || !num(v.x) || !num(v.y) || !(v.scale > 0)) return null;
  const [W, H] = dims(screen);
  const midW = Math.max(1, W - insets.left - insets.right);
  const midH = Math.max(1, H - insets.top - insets.bottom);
  const fit = Math.min(midW / W, midH / H);
  const scale = (v.scale * (view === "pl" ? 1 : DIRECTOR_ZOOM_OUT)) / fit;
  const dx = insets.left + midW / 2 - W / 2;
  const dy = insets.top + midH / 2 - H / 2;
  return { x: v.x + dx / v.scale, y: v.y + dy / v.scale, scale };
}

const zoomClamp = (s, zoom) => clamp(s, num(zoom?.min) ? zoom.min : 0, num(zoom?.max) ? zoom.max : Infinity);

// A box drawn on the map (corners in map px, either order) becomes a camera key: its centre, and the zoom that fits
// its larger side (measured by the screen's aspect), inside the zoom limits.
export function frameFromBox(a, b, screen, zoom = {}) {
  const [W, H] = dims(screen);
  const bw = Math.abs(b.x - a.x), bh = Math.abs(b.y - a.y);
  const w = Math.max(bw, bh * (W / H));
  const scale = zoomClamp(w > 0 ? W / w : Infinity, zoom);
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, scale: num(scale) ? scale : 1 };
}

// A corner dragged to `point`: the opposite corner stays where it is, the aspect stays, and the frame grows to reach
// the pointer on whichever side is further (so a straight up or down drag sizes it too). It never flips past that
// corner, nor shrinks to nothing.
export function resizeFrame(frame, corner, point, aspect) {
  const west = String(corner).includes("w"), north = String(corner).includes("n");
  const ax = west ? frame.x + frame.w : frame.x;
  const ay = north ? frame.y + frame.h : frame.y;
  const a = aspect > 0 ? aspect : frame.w / frame.h || 1;
  const w = Math.max(Math.abs(point.x - ax), Math.abs(point.y - ay) * a, 1);
  const h = w / a;
  return { x: west ? ax - w : ax, y: north ? ay - h : ay, w, h };
}

// ---- Pure: what a press on the map is on ----
// Hit order: a frame corner handle, the frame's edge band or its label, a token, a placed clip, empty map. `point`,
// the frame, the label and the boxes are in map px; handlesPx and edgePx are screen px (divided by the view `scale`).
// tokens: [{id, x, y, w, h}] and objects: [{id, x, y, w, h} | {id, x, y, r}] run bottom to top.
const CORNERS = [["nw", 0, 0], ["ne", 1, 0], ["sw", 0, 1], ["se", 1, 1]];

export function hitTest(point, { frame = null, handlesPx = HANDLE_PX, edgePx = EDGE_PX, labelRect = null, tokens = [], objects = [] } = {}, scale = 1) {
  const s = scale > 0 ? scale : 1;
  if (frame && point) {
    const reach = handlesPx / s;
    for (const [corner, u, v] of CORNERS) {
      const cx = frame.x + u * frame.w, cy = frame.y + v * frame.h;
      if (Math.abs(point.x - cx) <= reach && Math.abs(point.y - cy) <= reach) return { kind: "handle", corner };
    }
    if (inside(point, labelRect) || onEdge(point, frame, edgePx / s)) return { kind: "edge" };
  }
  const hits = (o) => (num(o.r) ? Math.hypot(point.x - o.x, point.y - o.y) <= o.r : inside(point, o));
  // Markers of effects on a token sit on the token's edge: they come before the token they sit on.
  for (let i = (objects?.length ?? 0) - 1; i >= 0; i--) if (objects[i].top && hits(objects[i])) return { kind: "clip", id: objects[i].id };
  for (let i = (tokens?.length ?? 0) - 1; i >= 0; i--) if (inside(point, tokens[i])) return { kind: "token", id: tokens[i].id };
  for (let i = (objects?.length ?? 0) - 1; i >= 0; i--) if (hits(objects[i])) return { kind: "clip", id: objects[i].id };
  return { kind: "empty" };
}

function onEdge(p, f, band) {
  if (!inside(p, { x: f.x - band, y: f.y - band, w: f.w + 2 * band, h: f.h + 2 * band })) return false;
  return !(p.x > f.x + band && p.y > f.y + band && p.x < f.x + f.w - band && p.y < f.y + f.h - band);
}

// ---- Pure: the pointer over the map says what a press would do ----
// The cursor for a hit: corners size (diagonal arrows), the frame's edge and label slide it, tokens and clips are
// grabbed (grabbing while dragged), and empty map draws a box.
export function cursorFor(hit, dragging = false) {
  switch (hit?.kind) {
    case "handle": return hit.corner === "ne" || hit.corner === "sw" ? "nesw-resize" : "nwse-resize";
    case "edge": return "move";
    case "token":
    case "clip": return dragging ? "grabbing" : "grab";
    default: return "crosshair";
  }
}

// ---- Pure: small rules ----
export function frameLabel(cs, t) {
  const k = keyNear(cs?.cam ?? [], t);
  return k ? `🎥 Camera key at ${k.t.toFixed(1)}s` : `🎥 Camera at ${(Number(t) || 0).toFixed(1)}s (drag to add a key)`;
}

export const movedEnough = (a, b, px = MOVE_PX) => Math.hypot(b.x - a.x, b.y - a.y) >= px;
export const boxBigEnough = (a, b, scale, px = BOX_PX) => Math.abs(b.x - a.x) * scale > px && Math.abs(b.y - a.y) * scale > px;

const roundCam = (c) => ({ x: Math.round(c.x), y: Math.round(c.y), scale: Math.round(c.scale * 10000) / 10000 });

// ---- PIXI drawing helpers (own: PIXI draws no dashed lines) ----
function dashLine(g, a, b, dash, gap) {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  if (!(len > 0)) return;
  const ux = (b.x - a.x) / len, uy = (b.y - a.y) / len;
  for (let s = 0; s < len; s += dash + gap) {
    const e = Math.min(len, s + dash);
    g.moveTo(a.x + ux * s, a.y + uy * s);
    g.lineTo(a.x + ux * e, a.y + uy * e);
  }
}

function dashRect(g, r, dash, gap) {
  const a = { x: r.x, y: r.y }, b = { x: r.x + r.w, y: r.y }, c = { x: r.x + r.w, y: r.y + r.h }, d = { x: r.x, y: r.y + r.h };
  dashLine(g, a, b, dash, gap); dashLine(g, b, c, dash, gap); dashLine(g, c, d, dash, gap); dashLine(g, d, a, dash, gap);
}

function dashCircle(g, cx, cy, r, dash, gap) {
  const n = Math.max(6, Math.floor((2 * Math.PI * r) / (dash + gap)));
  const step = (2 * Math.PI) / n, on = step * (dash / (dash + gap));
  for (let i = 0; i < n; i++) {
    const a0 = i * step;
    g.moveTo(cx + r * Math.cos(a0), cy + r * Math.sin(a0));
    g.arc(cx, cy, r, a0, a0 + on);
  }
}

const WORD_FONTS = { title: 'Georgia, "Times New Roman", serif', speech: '"Segoe UI", Arial, sans-serif', hand: '"Segoe Script", "Comic Sans MS", cursive', rune: 'Papyrus, Copperplate, fantasy' };

// ---- The Foundry half: the plug-in ----
export function canvasEdit(api) {
  const cvs = () => globalThis.canvas;
  const win = globalThis.window ?? globalThis;
  const offs = [];
  let gfx = null;        // the overlay: made once, redrawn every frame
  let gesture = null;    // the press being dragged
  let off = false;       // hidden while a cutscene is presented
  let words = null;      // the open in-place word editor
  let lastStage = null;  // the stage painted last (where held tokens stand)
  let paintedSig = null; // what the overlay was last drawn from: the same again draws nothing
  let cursorSet = false; // the board's cursor is ours (cleared when the editor hides or goes to Player view)

  const listen = (target, type, fn, opts) => {
    if (!target?.addEventListener) return;
    target.addEventListener(type, fn, opts);
    offs.push(() => target.removeEventListener(type, fn, opts));
  };
  const guard = (fn) => (event) => { try { fn(event); } catch (error) { console.error("Animater | cutscene map edit", error); } };

  const boardView = () => cvs()?.app?.view ?? null;
  const ed = () => api?.state ?? null;
  const viewScale = () => cvs()?.stage?.scale?.x || 1;
  const directing = () => {
    const e = ed();
    return !!e && !off && !e.hidden && e.view === "dir" && !!cvs()?.ready;
  };
  function screen() {
    const d = cvs()?.screenDimensions;
    return Array.isArray(d) && d[0] > 0 && d[1] > 0 ? [d[0], d[1]] : [globalThis.innerWidth || 1920, globalThis.innerHeight || 1080];
  }
  const zoom = () => cvs()?.dimensions?.scale ?? { min: 0.1, max: 3 };
  const toMap = (event) => cvs().canvasCoordinatesFromClient({ x: event.clientX, y: event.clientY });
  const consume = (event) => { event.stopImmediatePropagation(); event.preventDefault(); };

  // The camera at the playhead, or what the GM's view frames when there is no key yet.
  function frameCam() {
    const e = ed();
    const cam = e ? cameraAt(e.cs, e.t) : null;
    if (cam) return cam;
    const stage = cvs()?.stage;
    if (!stage) return null;
    return camFromView({ x: stage.pivot.x, y: stage.pivot.y, scale: stage.scale.x }, { view: e?.view ?? "dir", screen: screen(), insets: api.insets ?? EDITOR_INSETS });
  }

  // Tokens where they stand on the stage (held at the playhead) or on the scene, bottom to top.
  function tokenBoxes() {
    const st = lastStage?.tokens ?? {};
    const out = [];
    for (const tk of cvs()?.tokens?.placeables ?? []) {
      const doc = tk?.document;
      if (!doc) continue;
      const at = st[tk.id];
      if (!at && !tk.visible) continue;
      const x = at ? at.x : doc.x, y = at ? at.y : doc.y;
      if (!num(x) || !num(y)) continue;
      out.push({ id: tk.id, x, y, w: tk.w, h: tk.h, sort: doc.sort ?? 0 });
    }
    return out.sort((a, b) => a.sort - b.sort);
  }

  // Where a placed clip shows: on its token (centre, where the stage holds it) or at its own spot.
  // A held token's spot, or null for one that keeps its own (a broken token with no keys).
  const placed = (at) => (at && !at.stay ? at : null);

  function clipSpot(clip) {
    if (!clip.on) return num(clip.x) && num(clip.y) ? clipPlace(clip, ed()?.t ?? clip.t) : null;
    const tk = cvs()?.tokens?.get?.(clip.on);
    if (!tk) return null;
    const at = placed(lastStage?.tokens?.[clip.on]);
    const x = at ? at.x : tk.document?.x, y = at ? at.y : tk.document?.y;
    return num(x) && num(y) ? { x: x + tk.w / 2, y: y + tk.h / 2 } : null;
  }

  // A token's box where it stands now (held at the playhead, or on the scene).
  function tokenBox(id) {
    const tk = cvs()?.tokens?.get?.(id);
    if (!tk) return null;
    const at = placed(lastStage?.tokens?.[id]);
    const x = at ? at.x : tk.document?.x, y = at ? at.y : tk.document?.y;
    return num(x) && num(y) ? { x, y, w: tk.w, h: tk.h } : null;
  }

  // The token under a map point, topmost first, or null.
  function tokenUnder(p) {
    const boxes = tokenBoxes();
    for (let i = boxes.length - 1; i >= 0; i--) {
      const b = boxes[i];
      if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) return b.id;
    }
    return null;
  }

  // Effect markers for the effects on screen at the playhead (Animater recipes have nothing else to grab). An effect on
  // a token has its marker on the token's top-right edge: the token itself stays grabbable, and the effect too.
  function markers() {
    const e = ed();
    if (!e) return [];
    const out = [];
    for (const clip of clipsAt(e.cs, e.t)) {
      if (clip.type !== "fx") continue;
      if (clip.on) {
        const b = tokenBox(clip.on);
        if (b) out.push({ id: clip.id, x: b.x + b.w * 0.85, y: b.y + b.h * 0.15, on: clip.on, box: b });
        continue;
      }
      const at = clipSpot(clip);
      if (at) out.push({ id: clip.id, ...at });
    }
    return out;
  }

  function objectBoxes(event, p) {
    const out = [];
    const id = api.stage?.()?.objectAt?.({ x: event.clientX, y: event.clientY });
    // Words and pictures are drawn above the tokens: a press on one takes it, not the token under it.
    if (id) out.push({ id, x: p.x, y: p.y, w: 0, h: 0, top: true });
    const r = MARKER_PX / viewScale();
    for (const m of markers()) out.push({ id: m.id, x: m.x, y: m.y, r, top: !!m.on });
    return out;
  }

  function hitAt(event, p) {
    const cam = frameCam();
    const frame = cam ? frameRect(cam, screen()) : null;
    return { cam, frame, hit: hitTest(p, { frame, labelRect: gfx?.labelRect, tokens: tokenBoxes(), objects: objectBoxes(event, p) }, viewScale()) };
  }

  // ---- The cursor over the board ----
  function setCursor(value) {
    const view = boardView();
    if (!view?.style) return;
    if (view.style.cursor !== value) view.style.cursor = value;
    cursorSet = true;
  }
  function clearCursor() {
    if (!cursorSet) return;
    cursorSet = false;
    const view = boardView();
    if (view?.style) view.style.cursor = "";
  }

  // A pointer moving over the board with no button down shows what a press there would do.
  function onHover(event) {
    if (gesture || event.buttons) return;
    if (event.target !== boardView() || !directing()) { clearCursor(); return; }
    const { hit } = hitAt(event, toMap(event));
    setCursor(cursorFor(hit));
  }

  // ---- Presses ----
  function onDown(event) {
    if (event.target !== boardView() || event.button !== 0 || !directing()) return;
    if (gesture) finish(gesture, true);
    if (words) closeWords(true);
    consume(event);
    // Stopping the press also stops focus moving: a panel field that had it would keep the editor's keys.
    const had = globalThis.document?.activeElement;
    if (had && ed()?.host?.contains?.(had)) { try { had.blur(); } catch { /* not blurrable */ } }
    const p = toMap(event);
    const { cam, frame, hit } = hitAt(event, p);
    const g = { hit, pointerId: event.pointerId, c0: { x: event.clientX, y: event.clientY }, p0: p, p1: p, moved: false, cam0: cam, frame0: frame };
    if (hit.kind === "token") {
      const box = tokenBoxes().find((b) => b.id === hit.id);
      g.grab = box ? { x: p.x - box.x, y: p.y - box.y } : { x: 0, y: 0 };
      g.token = cvs()?.tokens?.get?.(hit.id) ?? null;
      const sel = ed().sel;
      if (!((sel?.kind === "tok" || sel?.kind === "tokkey") && sel.tok === hit.id)) api.select({ kind: "tok", tok: hit.id });
    } else if (hit.kind === "clip") {
      const clip = ed().cs.clips.find((c) => c.id === hit.id);
      // An effect on a token is dragged from where it shows (the token's middle); letting go on a token attaches it.
      const from = clip ? clipSpot(clip) ?? clip : null;
      g.x0 = from?.x;
      g.y0 = from?.y;
      g.fx = clip?.type === "fx";
      if (!(ed().sel?.kind === "clip" && ed().sel.id === hit.id)) api.select({ kind: "clip", id: hit.id });
    }
    begin(g);
  }

  function begin(g) {
    gesture = g;
    setCursor(cursorFor(g.hit, true));
    g.move = guard((event) => {
      // The release never reached the page (let go outside the browser): end as a release at the last point.
      if ((event.buttons & 1) === 0 || event.pointerId !== g.pointerId) { if (gesture === g) finish(g, false); return; }
      event.stopImmediatePropagation();
      onMove(g, event);
    });
    g.up = guard((event) => { if (event.pointerId === g.pointerId && gesture === g) { event.stopImmediatePropagation(); finish(g, false); } });
    g.cancel = guard(() => { if (gesture === g) finish(g, true); });
    win.addEventListener("pointermove", g.move, true);
    win.addEventListener("pointerup", g.up, true);
    win.addEventListener("pointercancel", g.cancel, true);
    try { boardView()?.setPointerCapture?.(g.pointerId); } catch { /* pointer gone */ }
    // The view holds still under a frame drag, or following the camera would slide the map under the pointer.
    api.holdView?.(true);
  }

  function setCam(cam, key) {
    const lim = zoom();
    const c = roundCam({ ...cam, scale: zoomClamp(cam.scale, lim) });
    let made = null;
    api.edit((cs) => { made = setCamKey(cs, ed().t, c); }, key);
    const sel = ed()?.sel;
    if (made && !(sel?.kind === "cam" && sel.id === made.id)) api.select({ kind: "cam", id: made.id });
  }

  function onMove(g, event) {
    if (!directing()) { finish(g, true); return; }
    const p = toMap(event);
    g.p1 = p;
    if (!g.moved && !movedEnough(g.c0, { x: event.clientX, y: event.clientY })) return;
    g.moved = true;
    const { hit } = g;
    if (hit.kind === "handle" && g.frame0) {
      const [W, H] = screen();
      setCam(camFromRect(resizeFrame(g.frame0, hit.corner, p, W / H), screen()), g);
    } else if (hit.kind === "edge" && g.cam0) {
      setCam({ x: g.cam0.x + p.x - g.p0.x, y: g.cam0.y + p.y - g.p0.y, scale: g.cam0.scale }, g);
    } else if (hit.kind === "token") {
      const raw = { x: p.x - g.grab.x, y: p.y - g.grab.y };
      let at = raw;
      if (!event.shiftKey && typeof g.token?.getSnappedPosition === "function") {
        try { const q = g.token.getSnappedPosition(raw); if (num(q?.x) && num(q?.y)) at = q; } catch { /* free */ }
      }
      const x = Math.round(at.x), y = Math.round(at.y);
      api.edit((cs) => { setTokenKey(cs, hit.id, ed().t, { x, y }); }, g);
    } else if (hit.kind === "clip" && num(g.x0) && num(g.y0)) {
      const x = Math.round(g.x0 + p.x - g.p0.x), y = Math.round(g.y0 + p.y - g.p0.y);
      // Dragging an effect off its token leaves it at a spot; over a token it is shown where it would attach.
      api.edit((cs) => { const c = cs.clips.find((q) => q.id === hit.id); if (!c || !(g.fx || !c.on)) return; if (g.fx) { c.x = x; c.y = y; delete c.on; } else setClipPlace(c, ed().t, { x, y }); }, g);
      if (g.fx) g.over = tokenUnder(p);
    }
    // Empty map: the box is drawn by paint from the gesture.
  }

  function finish(g, lost) {
    if (gesture === g) gesture = null;
    win.removeEventListener("pointermove", g.move, true);
    win.removeEventListener("pointerup", g.up, true);
    win.removeEventListener("pointercancel", g.cancel, true);
    try { const v = boardView(); if (v?.hasPointerCapture?.(g.pointerId)) v.releasePointerCapture(g.pointerId); } catch { /* gone */ }
    api.holdView?.(false);
    // A lost gesture (cancelled, or the pointer taken away) draws no frame from its box.
    if (!lost && g.hit.kind === "empty" && g.moved && directing() && boxBigEnough(g.p0, g.p1, viewScale())) {
      setCam(frameFromBox(g.p0, g.p1, screen(), zoom()), g);
    }
    // An effect let go on a token attaches to it (the same undo step as the drag).
    if (!lost && g.hit.kind === "clip" && g.fx && g.moved && g.over) {
      api.edit((cs) => { const c = cs.clips.find((q) => q.id === g.hit.id); if (c) c.on = g.over; }, g);
    }
    api.endGesture?.(g);
    if (cursorSet) setCursor(cursorFor(g.hit));
  }

  // Escape mid-drag: the gesture ends as lost and the edit it made so far is taken back. True when there was one.
  function cancelGesture() {
    const g = gesture;
    if (!g) return false;
    // Before finish: its endGesture would forget which undo step this gesture pushed.
    api.dropGesture?.(g);
    finish(g, true);
    return true;
  }

  // ---- Words: a double-click edits them in place ----
  function onDouble(event) {
    if (event.target !== boardView() || !directing()) return;
    const p = toMap(event);
    const { hit } = hitAt(event, p);
    if (hit.kind !== "clip") return;
    const clip = ed().cs.clips.find((c) => c.id === hit.id);
    if (clip?.type !== "text") return;
    consume(event);
    openWords(clip.id);
  }

  function openWords(id) {
    closeWords(true);
    const doc = globalThis.document, canvas = cvs(), e = ed();
    const clip = e?.cs?.clips?.find((c) => c.id === id);
    if (!doc?.createElement || !canvas?.ready || !clip) return;
    const at = canvas.clientCoordinatesFromCanvas(clipPlace(clip, e.t));
    const cam = frameCam();
    const px = clamp(textPx(clip, screen()[0] / (cam?.scale || 1)) * viewScale(), 12, 96);
    const input = doc.createElement("input");
    input.type = "text";
    input.maxLength = 500;
    input.value = clip.text ?? "";
    input.className = "animater-cutscene-word-edit";
    Object.assign(input.style, {
      position: "fixed", left: `${at.x}px`, top: `${at.y}px`, transform: "translate(-50%, -50%)", zIndex: "100",
      fontSize: `${px}px`, fontFamily: WORD_FONTS[clip.font] ?? WORD_FONTS.title, color: clip.color || "#ffffff",
      background: "#000000cc", border: `2px dashed ${TEXT_INK}`, borderRadius: "4px", padding: "2px 6px", outline: "none",
      textAlign: "center", width: `${Math.max(160, (input.value.length + 2) * px * 0.6)}px`, maxWidth: "80vw", height: "auto",
    });
    const w = { id, input, done: false };
    input.addEventListener("keydown", (ev) => {
      ev.stopPropagation();
      if (ev.key === "Enter") { ev.preventDefault(); closeWords(true); }
      else if (ev.key === "Escape") { ev.preventDefault(); closeWords(false); }
    });
    input.addEventListener("blur", () => { if (words === w) closeWords(true); });
    words = w;
    doc.body.append(input);
    input.focus();
    input.select();
  }

  // `keep`: commit what was typed (Enter, blur, a press elsewhere), as one undo step; false cancels (Escape).
  function closeWords(keep) {
    const w = words;
    if (!w || w.done) return;
    w.done = true;
    words = null;
    const text = String(w.input.value ?? "").trim().slice(0, 500);
    try { w.input.remove(); } catch { /* gone */ }
    if (!keep || !text || !ed()) return;
    api.edit((cs) => { const c = cs.clips.find((q) => q.id === w.id); if (c && c.type === "text") c.text = text; }, null);
  }

  // ---- Drops from the library onto the map ----
  // Foundry's own drags carry text/plain too (JSON): only the library's payloads are taken, the rest go to Foundry.
  // Pieces, props and lights need something to land on, so they count as ours before the drop finds it.
  const ours = (payload) => !!clipFromPayload(payload) || /^(frag:.|fin:.|world:)/.test(String(payload ?? ""));

  function onDragOver(event) {
    if (event.target !== boardView() || !ed() || off || ed().hidden) return;
    if (!Array.from(event.dataTransfer?.types ?? []).includes("text/plain")) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
  }

  function onDrop(event) {
    if (event.target !== boardView() || !ed() || off || ed().hidden || !cvs()?.ready) return;
    const payload = event.dataTransfer?.getData?.("text/plain");
    if (!ours(payload)) return;
    consume(event);
    const p = toMap(event);
    const boxes = tokenBoxes();
    let on;
    for (let i = boxes.length - 1; i >= 0; i--) if (inside(p, boxes[i])) { on = boxes[i].id; break; }
    // A prop or a light is the one under the drop.
    const world = api.deps?.world;
    const tile = payload === "world:prop" ? world?.propAt?.(p) ?? undefined : undefined;
    const light = payload === "world:light" ? world?.lightAt?.(p) ?? undefined : undefined;
    const made = api.addClipFromPayload(payload, { t: ed().t, x: Math.round(p.x), y: Math.round(p.y), on, ...(tile ? { tile } : {}), ...(light ? { light } : {}) });
    if (!made) {
      const flat = payload === "world:prop" && world?.breakableHere?.() === false;
      api.hint?.(flat ? "This scene's props are not breakable (Scene config → Animater)." : dropHint(payload));
      return;
    }
    // New words open for typing straight away.
    if (made.type === "text") setTimeout(() => { if (ed() && !off && ed().cs.clips.some((c) => c.id === made.id)) openWords(made.id); }, 30);
  }

  // ---- The overlay ----
  function ensureGfx() {
    const PIXI = globalThis.PIXI, layer = cvs()?.controls;
    if (!PIXI?.Graphics || !PIXI?.Container || !layer?.addChild) return null;
    if (gfx && !gfx.root.destroyed && gfx.root.parent === layer) return gfx;
    dropGfx();
    const root = new PIXI.Container();
    root.eventMode = "none";
    root.interactiveChildren = false;
    const g = new PIXI.Graphics();
    const labels = new PIXI.Container();
    root.addChild(g, labels);
    layer.addChild(root);
    gfx = { root, g, labels, pool: [], labelRect: null };
    return gfx;
  }

  function dropGfx() {
    const old = gfx;
    gfx = null;
    if (!old) return;
    try { old.root.parent?.removeChild(old.root); } catch { /* layer gone */ }
    try { if (!old.root.destroyed) old.root.destroy({ children: true }); } catch { /* already gone */ }
  }

  // A text from the pool (made once, reused every frame).
  function label(k, text, fill, size, bold = true) {
    let t = gfx.pool[k];
    if (!t || t.destroyed) {
      const Text = globalThis.foundry?.canvas?.containers?.PreciseText ?? globalThis.PIXI.Text;
      t = new Text("", { fontFamily: "system-ui, 'Segoe UI', sans-serif", fontSize: size, fontWeight: bold ? "700" : "400", fill });
      gfx.pool[k] = t;
      gfx.labels.addChild(t);
    }
    // Pooled labels are shared by position: each use sets its own colour, size and weight (the 🔗 before the frame's
    // label would otherwise paint the frame label purple).
    const weight = bold ? "700" : "400";
    if (t.style.fill !== fill) t.style.fill = fill;
    if (t.style.fontSize !== size) t.style.fontSize = size;
    if (t.style.fontWeight !== weight) t.style.fontWeight = weight;
    if (t.text !== text) t.text = text;
    t.visible = true;
    return t;
  }

  // What the overlay shows depends on: the edit, the time, the selection, the view, the board's zoom and pan, the box
  // being drawn, the files missing or still loading. The same again (an idle frame) draws nothing.
  function overlaySig(e) {
    const st = cvs()?.stage;
    const box = gesture ? `${gesture.hit.kind}:${gesture.moved ? 1 : 0}:${gesture.p1?.x}:${gesture.p1?.y}` : "-";
    const sel = e.sel ? `${e.sel.kind}:${e.sel.id ?? ""}:${e.sel.tok ?? ""}` : "-";
    const stage = api.stage?.();
    return [e.rev ?? 0, e.t, sel, e.view, st?.scale?.x, st?.pivot?.x, st?.pivot?.y, box, stage?.missing?.size ?? 0, stage?.pending?.() ?? 0, screen().join("x")].join("|");
  }

  function paint(stage) {
    lastStage = stage ?? null;
    const canvas = cvs();
    if (!directing()) {
      if (gfx) gfx.root.visible = false;
      paintedSig = null;
      clearCursor();
      return;
    }
    const e = ed();
    const sig = overlaySig(e);
    if (sig === paintedSig && gfx && !gfx.root.destroyed && gfx.root.parent === canvas?.controls) { gfx.root.visible = true; return; }
    const o = ensureGfx();
    if (!o) return;
    paintedSig = sig;
    const { g } = o;
    const k = 1 / viewScale();
    o.root.visible = true;
    g.clear();
    for (const t of o.pool) if (t && !t.destroyed) t.visible = false;
    let used = 0;

    const cam = frameCam();
    const f = cam ? frameRect(cam, screen()) : null;

    // Outside the frame dimmed, over the whole canvas: four bands around it.
    const d = canvas.dimensions?.rect;
    if (f && d) {
      const x0 = d.x, y0 = d.y, x1 = d.x + (d.width ?? d.w), y1 = d.y + (d.height ?? d.h);
      const fx0 = clamp(f.x, x0, x1), fy0 = clamp(f.y, y0, y1), fx1 = clamp(f.x + f.w, x0, x1), fy1 = clamp(f.y + f.h, y0, y1);
      g.lineStyle(0);
      g.beginFill(0x000000, DIM_ALPHA);
      if (fy0 > y0) g.drawRect(x0, y0, x1 - x0, fy0 - y0);
      if (y1 > fy1) g.drawRect(x0, fy1, x1 - x0, y1 - fy1);
      if (fx0 > x0 && fy1 > fy0) g.drawRect(x0, fy0, fx0 - x0, fy1 - fy0);
      if (x1 > fx1 && fy1 > fy0) g.drawRect(fx1, fy0, x1 - fx1, fy1 - fy0);
      g.endFill();
    }

    // Each token the cutscene moves: its walk, dashed, with a dot at each key (centre to centre).
    const sel = e.sel;
    for (const [id, list] of Object.entries(e.cs.tokens ?? {})) {
      const tk = canvas.tokens?.get?.(id);
      if (!tk || !list?.length) continue;
      const pts = [...list].sort((a, b) => a.t - b.t).map((q) => ({ x: q.x + tk.w / 2, y: q.y + tk.h / 2 }));
      const on = (sel?.kind === "tok" || sel?.kind === "tokkey") && sel.tok === id;
      g.lineStyle(3 * k, TOK_INK, on ? 0.9 : 0.35);
      for (let i = 1; i < pts.length; i++) dashLine(g, pts[i - 1], pts[i], 10 * k, 7 * k);
      g.lineStyle(0);
      g.beginFill(TOK_INK, on ? 1 : 0.4);
      for (const q of pts) g.drawCircle(q.x, q.y, 5 * k);
      g.endFill();
    }

    // A token an effect being dragged would attach to.
    const over = gesture?.fx && gesture.over ? tokenBox(gesture.over) : null;
    if (over) {
      g.lineStyle(4 * k, FX_INK, 0.9);
      g.drawCircle(over.x + over.w / 2, over.y + over.h / 2, Math.max(over.w, over.h) / 2 + 8 * k);
    }

    // Effects on a token: a dashed ring around the token and a 🔗 in the marker on its edge.
    for (const m of markers()) {
      if (!m.on) continue;
      const picked = sel?.kind === "clip" && sel.id === m.id;
      g.lineStyle(3 * k, FX_INK, picked ? 1 : 0.7);
      dashCircle(g, m.box.x + m.box.w / 2, m.box.y + m.box.h / 2, Math.max(m.box.w, m.box.h) / 2 + 6 * k, 9 * k, 6 * k);
      g.lineStyle(0);
      g.beginFill(0x1d1f25, 0.9);
      g.drawCircle(m.x, m.y, MARKER_PX * k);
      g.endFill();
      const t = label(used++, "🔗", FX_INK, 18);
      t.anchor?.set?.(0.5, 0.5);
      t.scale.set(k);
      t.position.set(m.x, m.y);
    }

    // Effect markers: dashed circles (solid when selected).
    for (const m of markers()) {
      const picked = sel?.kind === "clip" && sel.id === m.id;
      if (picked) {
        g.lineStyle(3 * k, FX_INK, 0.33);
        g.drawCircle(m.x, m.y, (MARKER_PX + 3) * k);
        g.lineStyle(2 * k, FX_INK, 1);
        g.drawCircle(m.x, m.y, MARKER_PX * k);
      } else {
        g.lineStyle(2 * k, FX_INK, 1);
        dashCircle(g, m.x, m.y, MARKER_PX * k, 5 * k, 4 * k);
      }
    }

    // The selected words or picture: a dashed outline around what shows on the map.
    const picked = sel?.kind === "clip" ? e.cs.clips.find((c) => c.id === sel.id) : null;
    if (picked && (picked.type === "text" || picked.type === "img")) {
      const b = api.stage?.()?.boundsOf?.(picked.id);
      if (b) {
        const pad = 4 * k;
        g.lineStyle(2 * k, picked.type === "text" ? 0xf0d27a : 0x6fd3a8, 1);
        dashRect(g, { x: b.x - pad, y: b.y - pad, w: b.w + 2 * pad, h: b.h + 2 * pad }, 7 * k, 5 * k);
      }
    }

    // Clips whose file did not load: a warning sign where they would be.
    const missing = api.stage?.()?.missing;
    if (missing?.size) {
      for (const clip of clipsAt(e.cs, e.t)) {
        if (!missing.has(clip.id)) continue;
        const at = clipSpot(clip);
        if (!at) continue;
        const t = label(used++, "⚠", WARN_INK, 26);
        t.anchor?.set?.(0.5, 0.5);
        t.scale.set(k);
        t.position.set(at.x, at.y);
      }
    }

    // The frame, its label and its corner handles.
    o.labelRect = null;
    if (f) {
      g.lineStyle(3 * k, CAM_INK, 1);
      g.drawRect(f.x, f.y, f.w, f.h);
      const t = label(used++, frameLabel(e.cs, e.t), 0x000000, 13);
      t.anchor?.set?.(0, 0);
      t.scale.set(k);
      const padX = 8 * k, padY = 2 * k;
      const box = { x: f.x, y: f.y - t.height - 2 * padY, w: t.width + 2 * padX, h: t.height + 2 * padY };
      g.lineStyle(0);
      g.beginFill(CAM_INK, 1);
      g.drawRect(box.x, box.y, box.w, box.h);
      g.endFill();
      t.position.set(box.x + padX, box.y + padY);
      o.labelRect = box;
      g.lineStyle(2 * k, 0x000000, 1);
      g.beginFill(CAM_INK, 1);
      for (const [, u, v] of CORNERS) g.drawRect(f.x + u * f.w - 9 * k, f.y + v * f.h - 9 * k, 18 * k, 18 * k);
      g.endFill();
    }

    // The box being drawn.
    if (gesture?.hit.kind === "empty" && gesture.moved) {
      const a = gesture.p0, b = gesture.p1;
      const r = { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) };
      g.lineStyle(0);
      g.beginFill(CAM_INK, 0.094);
      g.drawRect(r.x, r.y, r.w, r.h);
      g.endFill();
      g.lineStyle(2 * k, CAM_INK, 1);
      dashRect(g, r, 8 * k, 6 * k);
    }
  }

  function setHidden(on) {
    off = !!on;
    // Shown again (after a present): the next paint redraws the overlay whatever its signature.
    paintedSig = null;
    if (off) {
      if (gesture) finish(gesture, true);
      closeWords(false);
      if (gfx) gfx.root.visible = false;
      clearCursor();
    }
  }

  function destroy() {
    if (gesture) finish(gesture, true);
    closeWords(false);
    clearCursor();
    for (const fn of offs.splice(0)) { try { fn(); } catch { /* gone */ } }
    dropGfx();
    lastStage = null;
  }

  // Window, capture phase: PIXI's own capture listener sits on the board element, so a listener there would run after
  // it. Only events whose target is the board count, so HTML over the map (the HUD, the panels) is left alone.
  if (boardView()) {
    listen(win, "pointerdown", guard(onDown), true);
    // Bubble phase, so it runs after PIXI's own pointer handling, which sets the board's cursor when what is under
    // the pointer changes: ours is the last word.
    listen(win, "pointermove", guard(onHover), false);
    listen(win, "dblclick", guard(onDouble), true);
    listen(win, "dragover", guard(onDragOver), true);
    listen(win, "drop", guard(onDrop), true);
  }

  // closeWords: the tour putting a step back drops words still open for typing.
  return { paint: guard(paint), hidden: setHidden, destroy, cancelGesture, closeWords };
}
