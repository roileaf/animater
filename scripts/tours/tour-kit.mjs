// The step helpers every welcome tour chapter shares: finding things on screen, pointing the hand at them, changing a
// setting through the tour's settings layer, opening the Animater controls' windows and the workspace.
//
// Nothing here writes a real document or calls game.settings.set: settings go through ctx.set, windows a step opens are
// handed to ctx.track and windows the GM already had open to ctx.borrow (tour-chapter.mjs).
import { ID, validateRecipe } from "../core/model.mjs";
import { starterRecipes } from "../core/presets.mjs";
import { Interrupted, reachesPoint } from "../ui/tour-engine.mjs";
import { JB2A_MODULES } from "../engines/camera/lens-friend-hit.mjs";
import { TOUR_PRACTICE_ID, studioState, restoreStudio, stepSnapshot, restoreStep } from "../ui/finisher-tour.mjs";
import { PRACTICE_FLAG, PRACTICE_OWNER, PRACTICE_TOKENS } from "../shell/cutscene-practice-scene.mjs";
import { rememberedChoices, restoreChoices } from "../ui/decor-brush-bar.mjs";
import { hpPath, hpState } from "../systems/hp-state.mjs";
import { defeatedStatusId } from "../engines/playback/defeated-look.mjs";
import { houseFrom, planDocuments } from "../engines/mapbuild/map-plan.mjs";
import { windowSenses } from "../engines/motion/window-state.mjs";
import { WALL_THICK } from "../engines/motion/wall-paint.mjs";

export const doc = () => globalThis.document;
export const read = (key) => { try { return globalThis.game?.settings?.get?.(ID, key); } catch { return undefined; } };
export const SETTINGS = ".animater-settings";
export const control = (key) => `${SETTINGS} [data-setting="${key}"]`;

// An element on screen now, else null (a demo still plays without its window).
export const here = (selector) => doc()?.querySelector?.(selector) ?? null;
// Wait for something to appear (a window opening), a tenth of a second at a time; null if it never does.
export async function waitFor(hand, selector, tries = 30) {
  for (let i = 0; i < tries; i++) {
    const el = here(selector);
    if (el) return el;
    await hand.pause(100);
  }
  return null;
}
// An element (or a selector's) made visible where it sits: every <details> round it opened (the settings window keeps
// grouped extras folded under a heading), a settings row folded away by its own switch shown (the window is redrawn or
// closed when the tour ends), then scrolled to the middle of its window. The element, or null.
export function reveal(target) {
  const el = !target ? null : typeof target === "string" ? here(target) : target;
  if (!el) return null;
  const inExtras = !!el.closest?.(".an-set-extras");
  for (let p = el.parentElement; p; p = p.parentElement) {
    if (p.tagName === "DETAILS" && !p.open) p.open = true;
    if (inExtras && p.classList?.contains?.("an-set-folded")) p.classList.remove("an-set-folded");
  }
  el.scrollIntoView?.({ block: "center", inline: "nearest" });
  return el;
}
// Whether an element takes up room on screen (not inside something hidden).
const shown = (r) => !!r && (r.width > 0 || r.height > 0);
const middle = (r) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
// Where the hand rests when what a step points at is not there: the subject of the step (the middle of what the camera
// last framed, or the settings row an option step's caption is about). Left where it was, a missing target kept the
// hand in the corner of the screen on a fresh step, or on the last step's spot (seen live: "points at nothing").
let parked = null;
export function parkAt(p) { parked = p && Number.isFinite(p.x) && Number.isFinite(p.y) ? { x: p.x, y: p.y } : null; }
export const parking = () => parked;
async function park(hand) { if (parked) await hand.moveTo?.(parked, 500); }
// Whether the hand at `p` (screen pixels) lands on `el` (tour-engine reachesPoint: the hand's own click asks the same,
// so a toolbar button under a widget is never pressed on the widget either way).
export const reaches = reachesPoint;
// The hand goes to an element and presses it, without clicking: the value is set through ctx.set, not the window. The
// element is revealed first; one that still shows nowhere is not pointed at (the hand never presses empty space) and
// the hand parks on the step's subject instead. A window held hidden for a demo (onCanvas) is let back on screen for
// the press, a peek, and hidden again after it while the demo holds it. Measured again once the hand is there (the
// scene controls redraw after showTools or a group's click and the button moves: seen, the hand on the Text tool beside
// Blood), and nudged when it moved by more than 8 px. Then what is on top there is asked (reaches): something else over
// it is scrolled past once, and when it still covers the element the press is skipped.
export async function point(hand, selector) {
  const el = reveal(selector);
  if (!el) { await park(hand); return null; }
  const back = peek(el);
  try {
    await hand.pause?.(150);
    const r = el.getBoundingClientRect?.();
    if (r && !shown(r)) { await park(hand); return null; }
    if (r) {
      let at = middle(r);
      await hand.moveTo(at, 700);
      const moved = el.getBoundingClientRect?.();
      if (shown(moved) && Math.hypot(middle(moved).x - at.x, middle(moved).y - at.y) > 8) { at = middle(moved); await hand.moveTo(at, 250); }
      if (!reaches(el, at)) {
        el.scrollIntoView?.({ block: "center", inline: "nearest" });
        await hand.pause?.(150);
        const again = el.getBoundingClientRect?.();
        if (shown(again)) { at = middle(again); await hand.moveTo(at, 300); }
        if (!reaches(el, at)) return null;
      }
    }
    await hand.press();
    return el;
  } finally { back(); }
}

// ---- the settings window beside the field
// While a tour holds it aside, the settings window drops its topics down the side (the tour picks the tab itself), so
// the 540 px it is given hold the rows, not a 200 px list of topics beside a sliver of them.
export const ASIDE = "an-tour-aside";
const asideNoted = new WeakMap();
// The window's own look given back once the tour ends (a window the GM had open stays open, borrowed).
function noteAside(ctx, el) {
  if (!ctx) return;
  let seen = asideNoted.get(ctx);
  if (!seen) asideNoted.set(ctx, seen = new WeakSet());
  if (seen.has(el)) return;
  seen.add(el);
  ctx.track?.({ close: () => el.classList?.remove?.(ASIDE) });
}
// The next frame drawn (a fresh window lays itself out then), or a moment in a tab that draws nothing; at once without
// a window to wait for (node tests).
const nextFrame = () => new Promise((resolve) => {
  const raf = globalThis.requestAnimationFrame;
  if (typeof raf !== "function") { resolve(); return; }
  let done = false;
  const go = () => { if (!done) { done = true; resolve(); } };
  raf(go);
  setTimeout(go, 60);
});
// The left edge of the settings window where it sits beside the field, else the screen's width: none open, or held
// hidden for a demo (onCanvas: the whole width is the map's then).
export function settingsEdge() {
  const w = globalThis.innerWidth ?? 1600, el = here(SETTINGS);
  if (!el || el.style?.visibility === "hidden") return w;
  const left = el.getBoundingClientRect?.()?.left;
  return Number.isFinite(left) && left > 0 ? left : w;
}
// A settings tab, moved to the right so the practice field shows beside it: narrow, without its topics down the side
// (`nav: true` keeps them, for a step about the window itself). A fresh window first draws at its own 820 px, so it is
// placed again once drawn, and the edge is measured after that. The camera then frames the practice tokens and the
// step's `focus` (fieldBeside) in the open map left of it.
export async function settingsAside(ctx, tabId, { nav = false, focus = null } = {}) {
  const app = await ctx.openSettings?.(tabId);
  const w = globalThis.innerWidth ?? 1600, h = globalThis.innerHeight ?? 900;
  const left = Math.max(0, w - 560);
  const el = elementOf(app);
  if (el?.classList?.toggle) { el.classList.toggle(ASIDE, !nav); noteAside(ctx, el); }
  const put = () => { try { app?.setPosition?.({ left, top: 60, width: Math.min(540, w), height: Math.max(360, Math.min(680, h - 120)) }); } catch { /* where it is */ } };
  put();
  if (app) { await nextFrame(); put(); }
  // Where the window really is: it may keep a wider width of its own than asked.
  const edge = el?.getBoundingClientRect?.()?.left;
  await fieldBeside(ctx, Number.isFinite(edge) && edge > 0 ? edge : left, { focus });
  return app;
}
// Where the caption sits while the settings window is aside (decision 3: inside the open map, not over the demo or the
// window): the middle of the open map left of the window, as wide as that leaves less 16 px each side. Held hidden for
// a demo the window still counts, so the caption does not jump across the screen and back at each peek.
// With no settings window on the right, a window standing over the caption's place at the bottom of the screen (an
// editor, a workspace, a panel a step opened: seen live, the caption over the moments panel's Send button and the
// flash editor's layer rows) sends it into the widest gap beside it, when one is wide enough (captionGap); and while the
// Map painting bar is drawn (it covers up to the bottom 46% of the screen) the caption sits above it (`bottom`, px from
// the screen's bottom: seen live, over the bar's Density and Size row it was about). Null when none of this applies
// (centred, as the CSS has it).
export function captionStrip() {
  const w = globalThis.innerWidth ?? 1600, h = globalThis.innerHeight ?? 900, r = here(SETTINGS)?.getBoundingClientRect?.();
  const bar = here(BRUSH_BAR), top = bar?.style?.visibility === "hidden" ? null : bar?.getBoundingClientRect?.();
  const lift = top && top.height > 0 && top.top > h * 0.3 ? { bottom: Math.round(h - top.top + 12) } : {};
  if (r && r.width > 0 && r.left > w * 0.4) {
    const { start, end } = mapSpan(r.left);
    return { x: start + (end - start) / 2, width: Math.max(240, end - start - 32), ...lift };
  }
  const gap = captionGap({ w, h, bottom: lift.bottom ?? 28, rects: windowRects() });
  if (gap) return { ...gap, ...lift };
  return lift.bottom ? { x: w / 2, width: Math.min(760, w * 0.94), ...lift } : null;
}
// The screen boxes of the windows on screen now: framed applications (v2 and the older ui.windows) not hidden for a demo.
function windowRects() {
  const v2 = [...(globalThis.foundry?.applications?.instances?.values?.() ?? [])].filter((a) => a?.rendered && a.hasFrame !== false);
  const v1 = Object.values(globalThis.ui?.windows ?? {}).filter((a) => a?.rendered && a.options?.popOut !== false);
  return [...new Set([...v2, ...v1].map(elementOf).filter(Boolean))].filter((el) => el.style?.visibility !== "hidden")
    .map((el) => el.getBoundingClientRect?.()).filter((b) => b && b.width > 0 && b.height > 0);
}
// Where the caption goes beside the windows over its place (pure): the band it takes at the bottom of the screen (`height`
// px tall, `bottom` px up from the screen's bottom), and the widest stretch across it that no window in `rects` (screen
// boxes { left, right, top, bottom }) covers. { x, width } (its middle, and as wide as the stretch less 16 px each side),
// else null when no window lies over that band, or no stretch is `min` px wide (the caption then stays centred, capped).
export function captionGap({ w, h, bottom = 28, rects = [], height = 140, min = 360 }) {
  const y1 = h - bottom, y0 = y1 - height;
  const over = rects.filter((b) => b.top < y1 && b.bottom > y0 && b.right > 0 && b.left < w).map((b) => [Math.max(0, b.left), Math.min(w, b.right)]).sort((a, b) => a[0] - b[0]);
  if (!over.length) return null;
  let best = null, at = 0;
  for (const [l, r] of [...over, [w, w]]) {
    if (l - at > (best ? best[1] - best[0] : 0)) best = [at, l];
    at = Math.max(at, r);
  }
  if (!best || best[1] - best[0] < min) return null;
  return { x: best[0] + (best[1] - best[0]) / 2, width: best[1] - best[0] - 32 };
}
// The open stretch of map left of `right`, on a few rows through the middle of the screen: on each row the widest run
// where the map itself (#board) shows, between what covers it (the sidebar or a floated panel on the right, Foundry's
// controls or what another module floats on the left, such as a calendar). A row whose widest run is under a quarter
// of the way to `right` is skipped (a window still fading out over the map, such as the welcome tour's own as a
// chapter starts). Only the rows through the middle are read: a widget in a corner (Calendaria's at the bottom left)
// would otherwise take the whole left of the map from a row low down (seen: the open map from x 415 on a 900 px tall
// screen, tokens framed at 35 px).
// At least 200 px wide; { start: 0, end: right } where nothing can be measured.
export function mapSpan(right) {
  const at = globalThis.document?.elementFromPoint?.bind(globalThis.document);
  if (!at) return { start: 0, end: right };
  const h = globalThis.innerHeight ?? 900;
  let start = 0, end = right, seen = false;
  for (const y of [0.35, 0.5].map((f) => Math.round(h * f))) {
    let best = null, runEnd = null;
    for (let x = right - 16; x >= -16; x -= 16) {
      const board = x >= 0 && at(x, y)?.id === "board";
      if (board && runEnd === null) runEnd = x + 16;
      if (!board && runEnd !== null) {
        if (!best || runEnd - (x + 16) > best.end - best.start) best = { start: x + 16, end: runEnd };
        runEnd = null;
      }
    }
    if (!best || best.end - best.start < Math.max(150, right * 0.25)) continue;
    seen = true;
    start = Math.max(start, best.start);
    end = Math.min(end, best.end);
  }
  if (!seen) return { start: 0, end: right };
  return { start: Math.min(start, Math.max(0, end - 200)), end };
}
// Where the open map starts, left of `right`.
export const mapLeftEdge = (right) => mapSpan(right).start;
// The zoom the field is never framed below while the practice tokens are in the box: at the 0.38 a narrow strip gave,
// tokens were 35 px and a demo's piece a smudge. Past it the tokens are left out and only the step's focus is framed.
export const FIELD_FLOOR = 0.55;
// A focus as a box { x0, y0, x1, y1 } in scene pixels (pure): a point { x, y }, a rect { x, y, w, h } (or width and
// height), a box itself, or a list of any of these, joined. Null when nothing in it is a place.
export function focusBox(focus) {
  const list = Array.isArray(focus) ? focus.flat(Infinity) : [focus];
  let box = null;
  for (const f of list) {
    if (!f || typeof f !== "object") continue;
    const b = Number.isFinite(f.x0) && Number.isFinite(f.y0) ? { x0: f.x0, y0: f.y0, x1: f.x1 ?? f.x0, y1: f.y1 ?? f.y0 }
      : Number.isFinite(f.x) && Number.isFinite(f.y) ? { x0: f.x, y0: f.y, x1: f.x + (Number(f.w ?? f.width) || 0), y1: f.y + (Number(f.h ?? f.height) || 0) } : null;
    if (!b) continue;
    box = box ? { x0: Math.min(box.x0, b.x0), y0: Math.min(box.y0, b.y0), x1: Math.max(box.x1, b.x1), y1: Math.max(box.y1, b.y1) } : b;
  }
  return box;
}
// What the camera frames and how close (pure): the box round the practice tokens and the focus together, with a margin
// of two squares round it, close enough to fit `free` px wide and `h` tall and never past full size. With a focus that
// would come out under `floor`, the tokens are dropped and the focus framed alone (the demo's subject over the tokens).
// { box, scale }, else null when there is nothing to frame.
export function fieldFrame({ tokens = null, focus = null, grid = 100, free, h, floor = FIELD_FLOOR }) {
  const fit = (b) => Math.min(1, (free * 0.9) / (b.x1 - b.x0 + 4 * grid), (h * 0.8) / (b.y1 - b.y0 + 4 * grid));
  const f = focusBox(focus);
  if (!f) return tokens ? { box: tokens, scale: fit(tokens) } : null;
  if (tokens) {
    const both = focusBox([tokens, f]), scale = fit(both);
    if (scale >= floor) return { box: both, scale };
  }
  return { box: f, scale: fit(f) };
}
// The camera on the practice tokens and the step's `focus` (focusBox: points or rects in scene pixels, such as the
// practice room or the house a demo plays on), centred in the open map left of `left` (the settings window's edge, or
// the screen's width while it is hidden), zoomed so they fit there (fieldFrame). The hand's parking spot is the middle
// of what is framed. Only while this screen shows the practice scene.
export async function fieldBeside(ctx, left, { ms = 600, focus = null } = {}) {
  const canvas = globalThis.canvas;
  if (!canvas?.animatePan || !ctx?.scene || canvas.scene?.id !== ctx.scene.id) return null;
  const tokens = [...(ctx.scene.tokens ?? [])].filter((t) => !t.hidden);
  const grid = ctx.scene.grid?.size ?? 100;
  const xs = tokens.flatMap((t) => [t.x, t.x + (t.width ?? 1) * grid]), ys = tokens.flatMap((t) => [t.y, t.y + (t.height ?? 1) * grid]);
  const round = tokens.length ? { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) } : null;
  const w = globalThis.innerWidth ?? 1600, h = globalThis.innerHeight ?? 900;
  const { start, end } = mapSpan(left);
  const free = Math.max(200, end - start);
  const framed = fieldFrame({ tokens: round, focus, grid, free, h });
  if (!framed) return null;
  const { box: { x0, x1, y0, y1 }, scale } = framed;
  // The box's centre lands in the middle of the open stretch (start + free / 2 on screen), so the view's centre sits
  // that far from the screen's middle.
  const target = { x: (x0 + x1) / 2 + (w / 2 - (start + free / 2)) / scale, y: (y0 + y1) / 2, scale, duration: ms };
  parkAt({ x: start + free / 2, y: h / 2 });
  try { await canvas.animatePan(target); } catch (err) { if (err instanceof Interrupted) throw err; }
  return target;
}
// How an option step shows itself before its demo (tour-options optionStep does this, and a chapter's own option
// builder calls it in place of a bare settingsAside): the workspace a step before left open put away (windowsBack,
// unless `workspace: true`), the settings tab aside with the camera on the practice tokens and the step's `focus`, the
// chapter's `stage(hand, ctx)`, and, with a focus, the camera framed again after it (the stage may have made the pieces
// the focus names: a scout, a giant), then the hand waits over it (unless `hover: false`) and parks there whenever what
// it points at is missing. `focus` is a box as focusBox takes it, or a function of ctx giving one; one that throws (a
// piece not made yet) frames the tokens alone. `nav: true` keeps the window's topics (settingsAside). Returns the
// settings window, as settingsAside does (for a demo's onCanvas keep list).
export async function optionShow(ctx, tab, { hand = null, focus = null, stage = null, workspace = false, nav = false, hover = true } = {}) {
  const focusOf = () => {
    if (typeof focus !== "function") return focus ?? null;
    try { return focus(ctx) ?? null; } catch { return null; }
  };
  await windowsBack(ctx, { workspace });
  const app = await settingsAside(ctx, tab, { nav, focus: focusOf() });
  await stage?.(hand, ctx);
  if (focus) {
    await fieldBeside(ctx, settingsEdge(), { focus: focusOf() });
    const p = hover ? parking() : null;
    if (p) await hand?.moveTo?.(p, 400);
  }
  return app;
}
// The camera on a point of the practice scene (a piece the practice tokens are far from), in the middle of the open map
// left of the settings window (the whole width while it is hidden for a demo), at the zoom it has (or `scale`). With
// `panel: true` the open map ends where the region panel will dock (panelDock: left of the settings window, or at the
// screen's right edge), so a region framed for its panel is not under it. With `sheet` (true, or the sheet itself) it
// ends 12 px left of a sheet standing aside (sheetEdge: the sheet as drawn, else where asidePosition puts one), which is
// wider than the panel's dock (a 480 to 560 px sheet against the 312 px panel): the piece a sheet's row is about stays in
// view beside it. Only while this screen shows the practice scene.
export async function lookAt(ctx, p, { ms = 600, scale: zoom = null, panel = false, sheet = null } = {}) {
  const canvas = globalThis.canvas;
  if (!p || !canvas?.animatePan || !ctx?.scene || canvas.scene?.id !== ctx.scene.id) return null;
  const w = globalThis.innerWidth ?? 1600;
  const right = sheet ? Math.min(settingsEdge(), sheetEdge(sheet === true ? null : sheet, w) - 12) : panel ? panelDock(settingsEdge(), panelWidth()) : settingsEdge();
  const { start, end } = mapSpan(right), scale = zoom || canvas.stage?.scale?.x || 1;
  const target = { x: p.x + (w / 2 - (start + (end - start) / 2)) / scale, y: p.y, ...(zoom ? { scale: zoom } : {}), duration: ms };
  try { await canvas.animatePan(target); } catch (err) { if (err instanceof Interrupted) throw err; }
  return target;
}
// The camera on `focus` (with the practice tokens when they fit: fieldBeside) in the open map left of `right` (the
// settings window's edge unless said: a sheet's, sheetEdge), and the hand waiting over it (unless `hover: false`): for a
// step that is no option step (those frame through optionStep's focus), so the hand rests on what the step is about,
// not where the last step left it (seen live: on the pause icon).
export async function framed(hand, ctx, focus, { right = null, hover = true } = {}) {
  await fieldBeside(ctx, right ?? settingsEdge(), { focus });
  const p = hover ? parking() : null;
  if (p) await hand?.moveTo?.(p, 400);
}

// ---- the camera with the Map painting bar open: the bar covers the bottom of the screen (up to 46% of it, by tab),
// Foundry's scene list and a module's top bar (a calendar) the top. Strokes aimed at squares near the top of a frame
// landed under those, or off the view, and showed nothing (seen live: the Map painting show's cottage at rows 1 to 4
// never came, the bar still read "Nothing on this map yet"; Select's oak painted at the top edge, the tokens gone off
// screen; Decorations' trees laid at the bar's top edge, half behind it). So the squares a stroke goes through are
// framed first, in the open map between the top and the bar's top edge: the camera moves only when one of them is
// outside it.
const BAND_TOP = 130;
// Where to look (pure): null when every point of `screen` (the stroke's squares on screen, a box in client px) is inside
// the open map (`span` across, `band` down) with a margin; else the scene point to centre on, at the zoom it has or
// closer out so `scene` (the squares' box in scene px, a square's margin round it) fits, never under 0.3. The point is
// lowered so the box's middle lands in the middle of the band, not of the screen (lookAt centres on the screen's).
export function strokeView({ scene, screen = null, span, band, scale = 1, h = 900, grid = 100, margin = 48 }) {
  if (!scene) return null;
  if (screen && screen.x0 >= span.start + margin && screen.x1 <= span.end - margin && screen.y0 >= band.top + margin / 2 && screen.y1 <= band.bottom - margin / 2) return null;
  const w = scene.x1 - scene.x0 + 2 * grid, tall = scene.y1 - scene.y0 + 2 * grid;
  const fit = Math.min(scale, (span.end - span.start - 2 * margin) / w, (band.bottom - band.top - margin) / tall);
  const s = Math.max(0.3, Math.min(1, fit));
  return { x: (scene.x0 + scene.x1) / 2, y: (scene.y0 + scene.y1) / 2 + (h / 2 - (band.top + band.bottom) / 2) / s, scale: s };
}
// The open band down the screen: from below the top bars to the Map painting bar's top edge (the whole height when no
// bar is drawn, or it is held hidden for a demo).
export function openBand() {
  const h = globalThis.innerHeight ?? 900, el = here(BRUSH_BAR), r = el?.style?.visibility === "hidden" ? null : el?.getBoundingClientRect?.();
  const bottom = r && r.height > 0 && r.top > BAND_TOP + 200 ? r.top - 16 : h;
  return { top: BAND_TOP, bottom };
}
const pointsBox = (points) => (points.length ? { x0: Math.min(...points.map((p) => p.x)), y0: Math.min(...points.map((p) => p.y)), x1: Math.max(...points.map((p) => p.x)), y1: Math.max(...points.map((p) => p.y)) } : null);
// The camera on `squares` ([col, row] of the scene: spot), in the open band above the bar (strokeView), only on the
// practice scene; `whole: true` frames them even when in view (a step's opening look at all it will paint).
export async function inView(ctx, squares, { whole = false } = {}) {
  if (!onPractice(ctx) || !squares?.length) return;
  const points = squares.map(([col, row]) => spot(col, row));
  const shown = whole ? null : points.map(toScreen);
  const view = strokeView({
    scene: pointsBox(points), screen: shown && shown.every(Boolean) ? pointsBox(shown) : null,
    span: mapSpan(settingsEdge()), band: openBand(), scale: globalThis.canvas?.stage?.scale?.x || 0.7,
    h: globalThis.innerHeight ?? 900, grid: ctx.scene?.grid?.size ?? 100,
  });
  if (view) await lookAt(ctx, { x: view.x, y: view.y }, { scale: view.scale, ms: 500 });
}
// Whether this screen shows the practice scene, drawn: anything that acts on the scene on screen (a tool button, the
// brush, a gesture on the map) runs only then.
export const onPractice = (ctx) => !!globalThis.canvas?.ready && !!ctx?.scene && globalThis.canvas?.scene?.id === ctx.scene.id;
// Whether the chapter's play is still on (not stopped): the context's calls throw once Stop has ended it. A late finally
// that would act beyond the practice pieces (a send to everyone, the GM's active layer) runs only while this holds.
export function live(ctx) {
  if (!ctx?.hold) return true;
  try { ctx.hold("tour-live", null); return true; } catch { return false; }
}
// The centre of square (col, row) of the scene, counted from the scene rectangle's corner (past the padding).
export function spot(col, row) {
  const canvas = globalThis.canvas, rect = canvas?.dimensions?.sceneRect ?? { x: 0, y: 0 }, size = canvas?.dimensions?.size ?? 100;
  return { x: rect.x + (col + 0.5) * size, y: rect.y + (row + 0.5) * size };
}
// The camera on square (col, row) at `scale`, in the middle of the open map (lookAt).
export const frame = (ctx, col, row, scale = 0.8) => lookAt(ctx, spot(col, row), { scale, ms: 400 });
// A setting changed through ctx.set, and the window showing it as its own save would (every copy of the control, and
// the row's extras folding with its switch).
export async function quietly(ctx, key, value) {
  await ctx.set(key, value);
  for (const el of doc()?.querySelectorAll?.(control(key)) ?? []) {
    if (el.type === "checkbox") el.checked = value === true;
    else el.value = String(value);
  }
  // The row the control sits in folds by its own switch (the world's for a GM), whichever of its settings changed.
  for (const el of doc()?.querySelectorAll?.(control(key)) ?? []) {
    const row = el.closest?.("[data-fold]"), fold = row && doc().querySelector(control(row.dataset.fold));
    if (fold) row.classList.toggle("an-set-folded", fold.type === "checkbox" ? !fold.checked : false);
  }
}
// The same, with the hand pressing the setting's control first.
export async function setting(hand, ctx, key, value) {
  await point(hand, control(key));
  await quietly(ctx, key, value);
}
// Next, Back or Stop mid-way (Interrupted out of a pause) puts back the value a demo started from, straight through
// the layer: after a Stop ctx.set itself throws, and the layer drops the write anyway.
async function putBack(ctx, key, was) {
  if (was === undefined) return;
  try { await quietly(ctx, key, was); } catch { /* stopped: the layer restores it */ }
}
// Off, a look, then on again (a row's switch).
export async function offAndOn(hand, ctx, key, { off = 1800, on = 2200 } = {}) {
  const was = read(key);
  let done = false;
  try {
    await setting(hand, ctx, key, false);
    await hand.pause(off);
    await setting(hand, ctx, key, true);
    await hand.pause(on);
    done = true;
  } finally { if (!done) await putBack(ctx, key, was); }
}
// Each value in turn with a look at it, then back to what it was.
export async function values(hand, ctx, key, list, ms = 2200) {
  const was = read(key);
  let done = false;
  try {
    for (const value of list) { await setting(hand, ctx, key, value); await hand.pause(ms); }
    if (was !== undefined && was !== list.at(-1)) await setting(hand, ctx, key, was);
    done = true;
  } finally { if (!done) await putBack(ctx, key, was); }
}

// ---- the Animater controls' buttons and the windows they open
export const tool = (name) => `[data-tool="${name}"]`;
// A group of the scene controls opened (`name`, as its data-control), and one of its tools (`waitTool`) waited for. The
// controls redraw after the click, and on a scene just loaded the first click can be lost to a redraw already under
// way (seen live: the tools never came and the step showed nothing), so the tools are waited for and the click tried twice.
export async function controlsGroup(hand, name, waitTool) {
  const group = `[data-control="${name}"]`;
  for (let tries = 0; tries < 2 && here(group) && !here(tool(waitTool)); tries++) {
    await hand.click(group);
    await waitFor(hand, tool(waitTool), 20);
  }
}
export function animaterControls(hand, waitTool = "animaterWeather") { return controlsGroup(hand, "animater", waitTool); }
// A control button the GM hid ("Show the ... button") shown for the demo, through the layer (their choice comes back
// when the tour ends), and the controls drawn again so it is there.
export const showTool = (ctx, key) => showTools(ctx, [key]);
// The same for several switches a button needs (its own "Show the ... button" and a family switch such as mapMaking):
// each that reads false turned on, and the controls drawn again once when any changed.
export async function showTools(ctx, keys) {
  let changed = false;
  for (const key of keys) {
    if (read(key) !== false) continue;
    await quietly(ctx, key, true);
    changed = true;
  }
  if (!changed) return;
  try { await globalThis.ui?.controls?.render?.({ reset: true }); } catch { /* no controls */ }
}
// The Map painting bar (ui/decor-brush-bar.mjs) opened from its button in the Animater controls: its selector, else
// null. The runner gets a closer once per play, before the press: the bar's own close button, which puts the brush away
// (left open after a Stop, the brush would paint on the GM's own scene). The button is pressed only while no bar is
// there: pressed again it puts the brush away.
export const BRUSH_BAR = "#an-decor-brush";
const barTracked = new WeakSet();
export const closeBrushBar = () => here(`${BRUSH_BAR} .an-db-close`)?.click?.();
// The closer handed to the runner once per play, before anything opens the bar (its button, or a region panel's own brush):
// the bar's remembered choices (floor, wall material, kind...) are taken then, before the first bar opens, and put back by
// the same closer after the bar is closed (closing saves them again).
export function trackBrushBar(ctx) {
  if (!ctx || barTracked.has(ctx)) return;
  const choices = rememberedChoices();
  ctx.track?.({ close: () => { closeBrushBar(); restoreChoices(choices); } });
  barTracked.add(ctx);
}
export async function openBrushBar(hand, ctx) {
  trackBrushBar(ctx);
  if (here(BRUSH_BAR)) return BRUSH_BAR;
  await animaterControls(hand, "animaterDecorate");
  if (!here(tool("animaterDecorate"))) return null;
  await hand.click(tool("animaterDecorate"));
  return (await waitFor(hand, BRUSH_BAR, 20)) ? BRUSH_BAR : null;
}
// Whether this play opened the brush bar (a closer is with the runner).
export const brushBarOurs = (ctx) => barTracked.has(ctx);
// The practice scene's darkness (0 day to 1 night).
export const dark = (ctx, level) => ctx?.scene?.update?.({ "environment.darknessLevel": level });
const appById = (id) => globalThis.foundry?.applications?.instances?.get?.(id);
export const closeApp = async (id) => { try { await appById(id)?.close?.(); } catch { /* closed */ } };
// A window opened from the controls: waited for, and handed to the runner so it closes with the tour (left open after a
// Stop, it would act on the GM's own scene or on every scene).
export async function appOpen(hand, ctx, id) {
  const el = await waitFor(hand, `#${id}`);
  if (el) ctx.track?.(appById(id));
  return el;
}
// A document's own sheet, opened on its Animater tab.
export async function sheetTab(hand, sheet) {
  if (!sheet?.render) return null;
  await sheet.render({ force: true });
  const root = `[id="${sheet.id}"]`;
  if (!(await waitFor(hand, `${root} [data-tab="animater"]`))) return null;
  await hand.click(`${root} nav [data-tab="animater"]`);
  return root;
}

// ---- the Animater workspace
export const WORKSPACE = "#animater-workspace";
// The GM's own workspace as it was before this play first touched it (its page, studio, selection, drafts): saved once
// per play, put back and redrawn once the tour has ended (ctx.borrow). Saved at the first touch of any kind, a page
// click included: seen live, a chapter opening Recipes first closed the GM's studio (a Recipes click does that), and
// the studio saved after it came back closed. Saved per play, not per window: a second chapter play must save the
// GM's state as it is then. Chapters stay open and the GM may close the window meanwhile: only a workspace still on
// screen is put back.
const studioSaved = new WeakMap();
function keepGmWorkspace(ctx, w) {
  if (!w) return;
  let saved = studioSaved.get(ctx);
  if (!saved) studioSaved.set(ctx, saved = new WeakMap());
  if (saved.has(w)) return;
  // A workspace that can't be read as a studio is still redrawn.
  let state = null;
  try { state = studioState(w); } catch { /* redrawn only */ }
  saved.set(w, state);
  ctx.borrow?.(() => {
    if (workspaceOf() !== w) return;
    if (state) restoreStudio(w, state);
    w.render?.();
  });
}
// The workspace on one of its pages: its selector, or null if it never came. One the GM already had open is never
// closed and never rendered again as an AnimaterApp (that rebuilds .an-root and loses their unsaved drafts): only its
// workspace is put back and redrawn, once the tour has ended. Otherwise it is opened from the Animater button, or from
// the open key when the button is hidden (showControlButton), and closes with the tour.
export async function workspaceAt(hand, ctx, page) {
  const was = appById("animater-workspace");
  if (was?.rendered) {
    keepGmWorkspace(ctx, was.workspace);
    showGmWorkspace(elementOf(was));
  } else {
    await animaterControls(hand, "animater");
    if (here(tool("animater"))) await hand.click(tool("animater"));
    else { try { globalThis.game?.keybindings?.actions?.get?.("animater.open")?.onDown?.({}); } catch { /* not there */ } }
    const came = await waitFor(hand, `${WORKSPACE} .an-root`);
    // Tracked even when it came late, so it still closes with the tour.
    const app = appById("animater-workspace");
    ctx.track?.(app);
    if (app && ctx) tourOpened.set(ctx, app);
    if (!came) return null;
  }
  await hand.click(`${WORKSPACE} [data-action="page"][data-page="${page}"]`);
  return WORKSPACE;
}
// The workspace (or a showcase on one of its pages) a step left open, put away before the next step shows, unless that
// step wants it (`workspace: true`): seen live, the Damage showcase opened in one step sat over the map for the thirty
// steps after it, and a catalog window and a region sheet under the settings window. One this play opened is closed
// (workspaceAt opens it again for a step that asks for it; it is still tracked, so the tour's end closes it either way).
// The GM's own, once this play has used it (keepGmWorkspace), is hidden instead, never closed (their drafts): it comes
// back when a step asks for the workspace again, and when the tour ends. A workspace the play never touched is left
// as the GM has it (onCanvas still hides it while a demo plays).
const tourOpened = new WeakMap();
const gmHidden = new Map();
function showGmWorkspace(el) {
  if (!el || !gmHidden.has(el)) return;
  const own = gmHidden.get(el);
  gmHidden.delete(el);
  // A demo holding it now (onCanvas) shows it as it was when that demo lets go.
  if (held.has(el)) was.set(el, own); else el.style.visibility = own;
}
export async function windowsBack(ctx, { workspace = false } = {}) {
  if (workspace || !ctx) return;
  const app = appById("animater-workspace");
  if (!app?.rendered) return;
  if (tourOpened.get(ctx) === app) {
    // Forced, as the tour's end closes it: it holds only the tour's practice work, and a "discard?" confirm would stall.
    try { await app.close?.({ force: true }); } catch { /* closed */ }
    return;
  }
  const el = elementOf(app);
  if (!el || gmHidden.has(el) || !studioSaved.get(ctx)?.has?.(app.workspace)) return;
  gmHidden.set(el, held.has(el) ? (was.get(el) ?? "") : el.style.visibility);
  if (held.has(el)) was.set(el, "hidden"); else el.style.visibility = "hidden";
  ctx.borrow?.(() => showGmWorkspace(el));
}
// The workspace object of the open Animater window, else null.
export const workspaceOf = () => appById("animater-workspace")?.workspace ?? null;
// The system's status effects as a list: core keeps an array, PF2e an object keyed by id (a live run's .find threw there).
export function statusList() {
  const all = globalThis.CONFIG?.statusEffects;
  return Array.isArray(all) ? all : Object.values(all ?? {});
}
// The studio showing a practice draft (id tour-practice, which the workspace never saves, duplicates or deletes) on
// `page`. The GM's own studio (their drafts, page, selection) is kept as above (keepGmWorkspace); a workspace the tour
// opened itself closes with the tour. The practice draft is held for Back and Replay (ctx.hold). Null when no
// workspace is open.
export function enterStudio(ctx, page, draft) {
  const w = workspaceOf();
  if (!w) return null;
  keepGmWorkspace(ctx, w);
  // Held before anything changes: after Stop it throws Interrupted and the GM's studio is left as the tour put it back.
  ctx.hold?.("studio", { snapshot: () => stepSnapshot(w), restore: (s) => restoreStep(w, s, page) });
  w.stopEditorPreview?.();
  w.drafts.set(TOUR_PRACTICE_ID, draft);
  w.dirty.delete(TOUR_PRACTICE_ID);
  Object.assign(w, { page, studio: true, selected: TOUR_PRACTICE_ID, stageIndex: 0, studioTime: 0, keyframeIndex: 0, keyframeFocus: false, studioSettings: false, previewMode: "recipe", studioPlaying: false, message: "" });
  w.render();
  return w;
}

// ---- catalogs: one selector set per catalog page kind. Values without brackets are data-action names, used as
// `${WORKSPACE} [data-action="${v}"]`. PF2e has its own spell catalog; every other system (dnd5e, sf2e, Daggerheart,
// Draw Steel) uses the D&D catalog workspace.
export function catalogUi(systemId) {
  if (systemId === "pf2e") return { select: "select-spell", exclude: "catalog-exclude", include: "card-include", use: "use-spell", copy: "copy-spell", auto: "catalog-auto", pause: "catalog-pause", motion: "catalog-motion", sound: "catalog-sound", volume: "input[data-catalog-volume]", search: 'input[data-search="spells"]' };
  return { select: "dnd-select", exclude: "dnd-exclude", include: "dnd-include", use: "dnd-use", copy: "dnd-copy", auto: "dnd-auto", pause: null, motion: "dnd-motion", sound: "dnd-sound", volume: 'input[data-dnd-option="soundVolume"]', search: '[data-dnd-filter="search"]' };
}

// ---- playing a demo recipe locally
export const hasJb2a = () => JB2A_MODULES.some((id) => globalThis.game?.modules?.get?.(id)?.active);
export const hasSequencer = () => globalThis.game?.modules?.get?.("sequencer")?.active === true;
// A one-stage practice recipe with core art (plays without JB2A): a cast plays on the source, anything else on the
// targets.
export function standIn(kind = "impact", art = "icons/svg/explosion.svg", extra = {}) {
  return validateRecipe({ id: "tour-practice-play", name: "Practice", trigger: "manual", stages: [{ stageId: "a", kind, subject: kind === "cast" ? "source" : "targets", assets: [art], duration: 1200, ...extra }] });
}
// The first spell a new GM sees (What Animater is, Ready for the table): the starter Ember shot, whose art is all JB2A,
// else the same cast, bolt and burst in core art, so the field is never blank without JB2A. Either plays through
// Sequencer: a step showing it says what turns Sequencer on (needs/without).
const EMBER_STAND_IN = validateRecipe({
  id: "tour-practice-play", name: "Practice: ember shot", trigger: "manual",
  stages: [
    { stageId: "cast", kind: "cast", subject: "source", assets: ["icons/svg/fire.svg"], duration: 600 },
    { stageId: "bolt", kind: "projectile", assets: ["icons/svg/fire.svg"], duration: 700, startMode: "after", afterStage: "cast", startRef: "cast", timingAnchor: "end", startOffset: 0 },
    { stageId: "burst", kind: "impact", subject: "targets", assets: ["icons/svg/explosion.svg"], duration: 900, startMode: "after", afterStage: "bolt", startRef: "bolt", timingAnchor: "end", startOffset: 0 },
  ],
});
export const SEQUENCER_WITHOUT = "Animater plays its animations through Sequencer; turn it on in Manage Modules to see this.";
export function emberShot() {
  return (hasJb2a() ? starterRecipes().find((r) => r.name === "Ember shot") : null) ?? EMBER_STAND_IN;
}
// Whether an asset is JB2A's art: a Sequencer database key (jb2a.impact.003.white) or a file in one of JB2A's modules.
export const isJb2aArt = (asset) => typeof asset === "string" && (/^jb2a\./i.test(asset) || /(^|\/)modules\/jb2a/i.test(asset));
// The core art a stage's JB2A art is swapped for, by the stage's kind: the cast and the bolt fire, anything else the
// burst (as the Ember shot's stand-in).
const CORE_ART = Object.freeze({ cast: "icons/svg/fire.svg", projectile: "icons/svg/fire.svg" });
export const coreArtFor = (kind) => CORE_ART[kind] ?? "icons/svg/explosion.svg";
// A recipe with its JB2A art swapped for core art (pure): every stage's JB2A asset (isJb2aArt) becomes its kind's core
// picture (coreArtFor), or `art` when given; everything else about it is kept (its id, name, finisher, motion, timing,
// and art that is not JB2A's). Seen live without JB2A: the finishers chapter's practice finisher showed the workspace's
// grey "Missing asset" box where its Brute should have been hit, in every preview. The same recipe when nothing changed.
export function withoutJb2a(recipe, { art = null } = {}) {
  if (!recipe?.stages?.some?.((s) => (s.assets ?? []).some(isJb2aArt))) return recipe;
  return { ...recipe, stages: recipe.stages.map((s) => ((s.assets ?? []).some(isJb2aArt) ? { ...s, assets: s.assets.map((a) => (isJb2aArt(a) ? art ?? coreArtFor(s.kind) : a)) } : s)) };
}
// A practice recipe (a finisher entered in the studio, a preview a catalog step plays) as this world can show it: as it
// is with JB2A on, else with core art in its place (withoutJb2a), so the field and the studio are never a "Missing
// asset" box, as emberShot and standIn do for the first spell.
export const standInFor = (recipe, opts) => (hasJb2a() ? recipe : withoutJb2a(recipe, opts));
// Local preview of a recipe on the controlled token and its targets (this screen only). Never throws: without the api,
// Sequencer or the art the demo simply goes on.
export async function previewRecipe(recipe) {
  try { await globalThis.game?.modules?.get?.(ID)?.api?.preview?.(recipe); } catch { /* the demo goes on without it */ }
}
// Animater's api, else null.
export const api = () => globalThis.game?.modules?.get?.(ID)?.api ?? null;
// A recipe played through the api on the practice scene. Never throws: the demo goes on without it.
export async function playHere(recipe, context) {
  try { return await api()?.play?.(recipe, context); } catch { return undefined; }
}
const frozen = (recipe) => Object.freeze({ ...recipe, stages: Object.freeze(recipe.stages.map((s) => Object.freeze({ ...s, assets: Object.freeze([...s.assets]) }))) });
// A hit on the target, and a rush with afterimages (engines/motion/afterimages.mjs), with no art of their own.
export const STRIKE = frozen({ id: "animater-tour-strike", name: "Strike", trigger: "manual", stages: [{ stageId: "strike-hit", kind: "impact", subject: "target", duration: 500, assets: ["icons/svg/explosion.svg"] }] });
export const RUSH = frozen({ id: "animater-tour-rush", name: "Rush", trigger: "manual", stages: [{ stageId: "rush", kind: "motion", motion: "rush", subject: "source", duration: 900, distance: 3, intensity: 0.8, afterimages: "always", assets: [] }] });

// ---- tokens on the practice scene
// A demo on the canvas with the windows over it hidden, the tour's and the GM's alike, all but `keep` (a window the demo
// points into, the settings beside it). Each comes back as it was however the demo ends: Next, Back and Stop throw
// Interrupted out of its pauses. Seen live: the workspace a step before had opened sat over the token, and the hover
// demo played unseen.
// Hidden, not minimized: Foundry's minimize animates through requestAnimationFrame, which stops in a tab that isn't
// drawing, and its minimize and maximize don't guard against each other. Seen live, twice: a late minimize finished
// after the maximize and the window came back 52px tall for good. visibility touches nothing of the window's own (its
// size, its drafts, its state), and a hidden window takes no clicks.
// Only framed windows: the registry also holds Foundry's own frameless interface (sidebar, hotbar, controls).
// Interrupted steps overlap (the step before ends while the next one's demo has begun), so a window is held by count,
// one hold per demo running, and shows again only when the last lets go.
const held = new Map(), was = new Map();
// Older windows (a system's item sheet, seen live with PF2e's) live in ui.windows, their element wrapped by jQuery.
const elementOf = (a) => { const el = a?.element?.[0] ?? a?.element; return el?.style ? el : null; };
// The Map painting bar (#an-decor-brush) is no window, but it covers up to the bottom 46% of the screen: hidden with them
// unless the demo is the bar's own (`bar: true`: a stroke painted with it). A press into it peeks it as into a window.
export async function onCanvas(fn, { keep = [], bar = false } = {}) {
  const v2 = [...(globalThis.foundry?.applications?.instances?.values?.() ?? [])].filter((a) => a?.rendered && a.hasFrame !== false);
  const v1 = Object.values(globalThis.ui?.windows ?? {}).filter((a) => a?.rendered && a.options?.popOut !== false);
  const brush = bar ? null : here(BRUSH_BAR);
  const els = [...new Set([...[...v2, ...v1].filter((a) => !keep.includes(a)).map(elementOf), brush?.style ? brush : null].filter(Boolean))];
  for (const el of els) {
    const n = held.get(el) ?? 0;
    if (!n) { was.set(el, el.style.visibility); el.style.visibility = "hidden"; }
    held.set(el, n + 1);
  }
  try {
    return await fn();
  } finally {
    for (const el of els) {
      const left = (held.get(el) ?? 1) - 1;
      if (left > 0) { held.set(el, left); continue; }
      held.delete(el);
      el.style.visibility = was.get(el) ?? "";
      was.delete(el);
    }
  }
}
// A window held hidden by a demo (onCanvas) let back on screen while the hand presses in it (decision 1: the settings
// window stays away while the effect plays and pops back only for the hand's press), as it was before the hold. Returns
// what hides it again, which does so only while a demo still holds it (a demo that ended meanwhile has shown it for good).
// Nothing to do, and a closer that does nothing, for an element in no held window.
export function peek(target) {
  const el = typeof target === "string" ? here(target) : target;
  if (!el) return () => {};
  const frame = [...held.keys()].find((w) => (held.get(w) ?? 0) > 0 && (w === el || !!w.contains?.(el)));
  if (!frame || frame.style.visibility !== "hidden") return () => {};
  const own = was.get(frame);
  frame.style.visibility = own && own !== "hidden" ? own : "";
  return () => { if ((held.get(frame) ?? 0) > 0) frame.style.visibility = "hidden"; };
}
// `fn` run with `target`'s window peeking (peek), however it ends.
export async function withPeek(target, fn) {
  const back = peek(target);
  try { return await fn(); } finally { back(); }
}
export const hover = (token, on) => { if (token?.object) globalThis.Hooks?.callAll?.("hoverToken", token.object, on); };
export const toScreen = (p) => globalThis.canvas?.clientCoordinatesFromCanvas?.(p) ?? null;
// A practice scene token by name, else null.
const tokenNamed = (ctx, name) => [...(ctx?.scene?.tokens ?? [])].find((t) => t.name === name) ?? null;
// Aria and Brute, the practice scene's two tokens.
export function pair(ctx) {
  return { aria: tokenNamed(ctx, "Aria"), brute: tokenNamed(ctx, "Brute") };
}
// One token selected, the other targeted: a preview plays from the one at the other.
export function aim(ctx, from = "Aria", to = "Brute") {
  const a = tokenNamed(ctx, from), b = tokenNamed(ctx, to);
  try { a?.object?.control?.({ releaseOthers: true }); } catch { /* not on the canvas */ }
  try { b?.object?.setTarget?.(true, { releaseOthers: true, groupSelection: false }); } catch { /* not on the canvas */ }
  return { from: a, to: b };
}
// A practice creature on the practice scene at grid square (x, y) (the grid is 100): a practice actor (ctx.doc) and its
// linked token, its name shown as Aria's and Brute's are (displayName 50, "always", as the practice scene makes them:
// seen live, the tokenshade chapter's unnamed "Practice scout" was taken for a stray token). Made once by name, so Back
// and Replay find the same one. Null if it could not be made.
export async function creature(ctx, { name, x, y, type } = {}) {
  const there = tokenNamed(ctx, name);
  if (there) return there;
  const types = globalThis.game?.system?.documentTypes?.Actor ?? {};
  // An actor made before a token that failed (a Replay since) is used again, not made twice. Only this GM's practice ones.
  const me = globalThis.game?.user?.id;
  const made = globalThis.game?.actors?.find?.((a) => a.name === name && a.flags?.[ID]?.[PRACTICE_FLAG] && a.flags[ID][PRACTICE_OWNER] === me);
  try {
    const actor = made ?? await ctx.doc("Actor", { name, type: type ?? (["npc", "character"].find((t) => t in types) ?? Object.keys(types)[0]), img: "icons/svg/mystery-man.svg" });
    if (!actor) return null;
    const [token] = await ctx.scene.createEmbeddedDocuments("Token", [{ name, actorId: actor.id, actorLink: true, x: x * 100, y: y * 100, displayName: 50, texture: { src: "icons/svg/mystery-man.svg" } }]);
    return token ?? null;
  } catch (err) {
    if (err instanceof Interrupted) throw err;
    return null;
  }
}

// ---- the practice creatures: Aria and Brute as real (practice) actors, and everything a demo did to them put back
export const practiceToken = tokenNamed;
const forget = (key) => {
  const Gone = globalThis.foundry?.data?.operators?.ForcedDeletion;
  return Gone ? [`flags.${ID}.${key}`, new Gone()] : [`flags.${ID}.-=${key}`, null];
};
// The token flags a creature chapter's demo may leave on Aria or Brute.
const TOUR_FLAGS = Object.freeze(["boss", "bossFallen", "voice", "movementSound", "bloodColor", "breathFrom", "noShadow", "torchHand", "lightAs", "ridingOn"]);
// Aria and Brute back where the practice scene put them (cutscene-practice-scene.mjs), one square, shown, walking and
// unlit, with no tour flags: a stage runs this so Back and Replay start from the same field. One update, only of what
// differs. `animate: false` puts them back at once (a token a demo pushed does not slide back across the field).
export async function resetPracticeTokens(ctx, { animate = true } = {}) {
  const updates = [];
  for (const { name, x, y } of PRACTICE_TOKENS) {
    const doc = tokenNamed(ctx, name);
    if (!doc) continue;
    const want = { x: x * 100, y: y * 100, width: 1, height: 1, hidden: false, movementAction: "walk", "light.dim": 0, "light.bright": 0 };
    const change = Object.fromEntries(Object.entries(want).filter(([k, v]) => (k.startsWith("light.") ? doc.light?.[k.slice(6)] : doc[k]) !== v));
    for (const key of TOUR_FLAGS) {
      if (doc.flags?.[ID]?.[key] === undefined) continue;
      const [path, gone] = forget(key);
      change[path] = gone;
    }
    if (Object.keys(change).length) updates.push({ _id: doc.id, ...change });
  }
  if (updates.length) await ctx.scene.updateEmbeddedDocuments("Token", updates, ...(animate ? [] : [{ animate: false }]));
}
// The actor type of an npc or a pc in this system.
export function actorType(kind, systemId) {
  if (kind === "pc") return systemId === "draw-steel" ? "hero" : "character";
  return systemId === "daggerheart" ? "adversary" : "npc";
}
const systemId = () => globalThis.game?.system?.id ?? "";
const isPracticeActor = (a) => !!a?.flags?.[ID]?.[PRACTICE_FLAG];
// The named practice token linked to a practice actor of this system (made through ctx.doc, so it goes with the tour),
// for the demos that need HP, statuses or an actor sheet. Back and Replay find the same actor: the token's own, else one
// this GM made before by that name. An npc gets `hp` hit points (a Daggerheart track starts unmarked); a pc keeps the
// system's own (PF2e derives it). Null if there is no such token or the actor could not be made.
export async function practiceCreature(ctx, name, { kind = "npc", hp = 40 } = {}) {
  const token = tokenNamed(ctx, name);
  if (!token) return null;
  if (isPracticeActor(token.actor)) return token.actor;
  const sys = systemId(), me = globalThis.game?.user?.id;
  try {
    let actor = globalThis.game?.actors?.find?.((a) => a.name === name && isPracticeActor(a) && a.flags[ID][PRACTICE_OWNER] === me) ?? null;
    if (!actor) {
      actor = await ctx.doc("Actor", { name, type: actorType(kind, sys), img: "icons/svg/mystery-man.svg" });
      if (!actor) return null;
      if (kind !== "pc") {
        const value = hpPath(actor, sys), max = value.replace(/\.value$/, ".max");
        await actor.update({ [max]: hp, [value]: sys === "daggerheart" ? 0 : hp });
      }
    }
    await token.update({ actorId: actor.id, actorLink: true });
    return actor;
  } catch (err) {
    if (err instanceof Interrupted) throw err;
    return null;
  }
}
// An actor's health set to a share (0 to 1) of its maximum: a marked track (Daggerheart) marks the rest.
export async function setHp(actor, left) {
  const sys = systemId(), state = hpState(actor, sys);
  if (!state || !Number.isFinite(state.max)) return null;
  const share = Math.min(1, Math.max(0, left));
  return actor.update({ [hpPath(actor, sys)]: Math.round(state.max * (state.marked ? 1 - share : share)) });
}
// Every practice actor on the practice scene back to full health and not defeated (a finisher may have dropped one).
export async function restoreCreatures(ctx) {
  const actors = new Set([...(ctx?.scene?.tokens ?? [])].map((t) => t.actor).filter(isPracticeActor));
  for (const actor of actors) {
    try {
      const state = hpState(actor, systemId());
      if (state && state.value !== (state.marked ? 0 : state.max)) await setHp(actor, 1);
      const dead = defeatedStatusId();
      if (actor.statuses?.has?.(dead)) await actor.toggleStatusEffect(dead, { active: false });
    } catch (err) {
      if (err instanceof Interrupted) throw err;
      console.warn(`Animater | tour: ${actor.name} was not put back`, err);
    }
  }
}
// The practice floor clean for a creature chapter's stage, as the blood chapter's stage cleans it: the floor blood drawn on
// this screen wiped, the ground marks (footprints, scorches) cleared on this screen only (`everyone: false`: nothing is
// sent, other screens are never told), and the blood Splat dressed the practice scene with, and any kept blood, emptied
// from the practice scene's own flags. Seen live: the speckles from a combat chapter's first hit round Brute in every
// later step, and footprints from earlier walks in a sound demo. Never throws but for Interrupted.
export async function cleanFloor(ctx) {
  try { api()?.debug?.floorBlood?.clear?.(); } catch { /* nothing drawn */ }
  try { api()?.clearGroundMarks?.({ everyone: false }); } catch { /* no marks */ }
  const own = ctx?.scene?.flags?.[ID] ?? {};
  if (!own.bloodDressed?.length && !own.bloodKept?.length) return;
  try { await ctx.scene.update({ [`flags.${ID}.bloodDressed`]: [], [`flags.${ID}.bloodKept`]: [] }); } catch (err) {
    if (err instanceof Interrupted) throw err;
    console.warn("Animater | tour: the practice floor's blood was not cleared", err);
  }
}
// A token moved by whole squares (the grid is 100). The pause after it is the caller's.
export const walk = (doc, dx, dy) => doc.update({ x: doc.x + dx * 100, y: doc.y + dy * 100 });
// Only these tokens selected, on this screen.
export function selectOnly(...docs) {
  try { globalThis.canvas?.tokens?.releaseAll?.(); } catch { /* no canvas */ }
  for (const d of docs) { try { d?.object?.control?.({ releaseOthers: false }); } catch { /* not on the canvas */ } }
}
// Nothing selected and nothing targeted, on this screen.
export function releaseAll() {
  try { globalThis.canvas?.tokens?.releaseAll?.(); } catch { /* no canvas */ }
  for (const t of [...(globalThis.game?.user?.targets ?? [])]) {
    try { t.setTarget(false, { releaseOthers: false, groupSelection: false }); } catch { /* gone */ }
  }
}
// A token's own sheet, opened on one of its tabs and closed with the tour: its root selector, else null.
export async function tokenSheet(hand, ctx, doc, tab) {
  const sheet = doc?.sheet;
  if (!sheet?.render) return null;
  // Aside, as openSheet opens one: the token it is about stays in view.
  await sheet.render({ force: true, position: asidePosition(sheet) });
  ctx.track?.(sheet);
  const root = `[id="${sheet.id}"]`;
  if (!(await waitFor(hand, `${root} [data-tab="${tab}"]`))) return null;
  keepAside(sheet);
  await hand.click(`${root} nav [data-tab="${tab}"]`);
  return root;
}
// The sheet tab holding a field, clicked: Animater's token fields land in whichever tab is active when the sheet draws.
export async function revealTab(hand, root, selector) {
  const tab = here(`${root} ${selector}`)?.closest?.(".tab[data-tab]")?.dataset?.tab;
  if (!tab) return null;
  await hand.click(`${root} nav [data-tab="${tab}"]`);
  return tab;
}
// The token HUD shown on a token, closed with the tour: "#token-hud", else null.
export async function tokenHud(hand, ctx, doc) {
  const hud = globalThis.canvas?.tokens?.hud;
  if (!hud?.bind || !doc?.object) return null;
  hud.bind(doc.object);
  ctx.track?.({ close: () => hud.close?.() });
  return (await waitFor(hand, "#token-hud")) ? "#token-hud" : null;
}
// A region on the practice scene by name, made once (Back and Replay run a step again).
export async function practiceRegion(ctx, name, data) {
  const found = [...(ctx.scene?.regions ?? [])].find((r) => r.name === name);
  if (found) return found;
  const [made] = (await ctx.scene?.createEmbeddedDocuments?.("Region", [{ name, ...data }])) ?? [];
  return made ?? null;
}
// The tour's one wall on the practice scene (c is [x0, y0, x1, y1]), made once: a painted wall of `material` (dressed
// stone unless said), since a wall with no material draws nothing on the token layer and the demo would show only
// what it does to the sound or the light, not the wall doing it.
export async function practiceWall(ctx, c, { material = "dressed" } = {}) {
  const found = [...(ctx.scene?.walls ?? [])].find((w) => w.flags?.[ID]?.tourWall === true);
  if (found) return found;
  const [made] = (await ctx.scene?.createEmbeddedDocuments?.("Wall", [{ c, flags: { [ID]: { tourWall: true, material, age: 0, thick: WALL_THICK } } }])) ?? [];
  return made ?? null;
}
// The practice scene's embedded documents of a type (a Wall, an AmbientLight, a Tile...), as a list.
const EMBEDDED = Object.freeze({ Wall: "walls", AmbientLight: "lights", AmbientSound: "sounds", Tile: "tiles", Region: "regions", Token: "tokens", Drawing: "drawings", Note: "notes" });
function embedded(scene, type) {
  const list = scene?.[EMBEDDED[type]] ?? scene?.getEmbeddedCollection?.(type);
  return list ? [...list] : [];
}
// A chapter's practice pieces on the practice scene, made once per tag (Back and Replay find them again by their
// `tourPiece` flag instead of stacking copies): `data` is the list of documents to make, the flag merged into each.
// Returns them in order; an empty list when there is no scene.
export async function piece(ctx, type, tag, data) {
  const scene = ctx?.scene;
  if (!scene) return [];
  const found = embedded(scene, type).filter((d) => d?.flags?.[ID]?.tourPiece === tag);
  if (found.length) return found;
  const tagged = data.map((d) => ({ ...d, flags: { ...d.flags, [ID]: { ...d.flags?.[ID], tourPiece: tag } } }));
  return (await scene.createEmbeddedDocuments?.(type, tagged)) ?? [];
}
// ---- the tour's buildings: closed, painted, roofed, built as the Map painting bar's one-drag house builds one
// (shell/map-painting.mjs houseLay: engines/mapbuild/map-plan.mjs houseFrom, then planDocuments with nothing marked as
// built). Bare walls draw nothing on the token layer, so a room made of them was a door icon standing in grass and a
// shadow with no wall; and with no roof region the smoke found no room to fill.
const SIDE_ROLES = Object.freeze(["n", "e", "s", "w"]);
const sideLength = (side, box) => (side === "n" || side === "s" ? box.w : box.h);
// A door or a window asked for as { side, at, size, kind }, made into the opening planDocuments takes: `at` is pixels
// from the side's west or north end to where the opening starts (the way the map reads), turned here into planDocuments'
// own count, clockwise from the side's first corner (so the south and west sides are counted from their other end).
// `size` a square wide unless said, never more than a third of the side; with no `at`, in the middle. Null: none.
export function openingOn(box, spec, { grid = 100, side: usual = "s" } = {}) {
  if (!spec) return null;
  const want = spec === true ? {} : typeof spec === "string" ? { kind: spec } : spec;
  const side = SIDE_ROLES.includes(want.side) ? want.side : usual, len = sideLength(side, box);
  const size = Math.max(1, Math.min(Number(want.size) > 0 ? Number(want.size) : grid, len / 3));
  const at = Math.max(0, Math.min(len - size, Number.isFinite(Number(want.at)) && want.at !== null ? Number(want.at) : (len - size) / 2));
  const from = side === "n" || side === "e" ? at : len - at - size;
  const kind = want.kind === "glass" ? "glassWindow" : typeof want.kind === "string" && want.kind ? want.kind : null;
  return { side, from: Math.round(from), to: Math.round(from + size), ...(kind ? { kind } : {}) };
}
// The building planDocuments makes for a practice box (pure): houseFrom's house of `material`, with only the door and the
// window asked for (houseFrom lets a window into every side long enough), its roof or none, and its id the tag's, so
// the roof it lays is found again by that id. Null when the box is under a square either way.
export function practiceHouse(box, tag, { grid = 100, material = "timber", age = 0, door = true, window = null, roof = true, name = "Practice building" } = {}) {
  const house = houseFrom(box, { grid, material, age, id: `tour-${tag}` });
  if (!house) return null;
  const d = openingOn(box, door, { grid, side: "s" }), w = openingOn(box, window, { grid, side: "e" });
  return { ...house, name, doors: d ? [d] : [], windows: w ? [w] : [], roof: roof ? (roof === true ? {} : roof) : false };
}
// Which part of a building a wall is (pure): "door" or "window" for its openings, else the side of the box it runs along
// ("n", "e", "s", "w"). A breach's split-off piece lies on the same side, so it is the same part.
export function wallRole(c, own, box) {
  if (own?.door) return "door";
  if (own?.window) return "window";
  const [x0, y0, x1, y1] = c ?? [];
  if (x0 === x1) return x0 <= box.x ? "w" : "e";
  if (y0 === y1) return y0 <= box.y ? "n" : "s";
  return null;
}
// The roofs list with a tour building's roof in it (pure): its own (same id) replaced where it differs, else added.
// Null when it is there already as it is, so a stage run again (Back, Replay) writes nothing and never stacks a second.
export function withRoof(roofs, roof) {
  const list = Array.isArray(roofs) ? roofs : [];
  const at = list.findIndex((r) => r?.id === roof.id);
  if (at < 0) return [...list, roof];
  if (JSON.stringify(list[at]) === JSON.stringify(roof)) return null;
  return list.map((r, i) => (i === at ? roof : r));
}
// The square to stand on inside a box, its top left corner (pure): the one holding the box's middle, so a token there is
// clear of the walls and under the roof.
export const insideSpot = (box, grid = 100) => ({ x: box.x + Math.max(0, Math.floor(box.w / 2 / grid)) * grid, y: box.y + Math.max(0, Math.floor(box.h / 2 / grid)) * grid });
const gridOf = (ctx) => ctx?.scene?.grid?.size ?? globalThis.canvas?.dimensions?.size ?? 100;

// A closed painted building on the practice scene round the box { x, y, w, h } (scene pixels), made once by its tag:
// walls of `material` (one of map painting's wall materials: timber, dressed, brick...), a painted door
// (`door`: true for the middle of the south side, false for none, or { side, at, size, kind } as openingOn takes it), a
// painted window (`window`: true, "glass", or { side, at, size, kind }; none unless asked), the floor that goes with
// the material (`floor`, on with a roof), a painted roof in the scene's flags.animater.roofs, and over it the
// "Practice roof" region with Suppress Weather, which is what makes it indoors to the smoke and the weather (a painted
// roof alone is not: shell/smoke.mjs counts only that behaviour, engines/regions/image-plane.mjs indoorPolygonsOf).
// `roof: false` leaves both out. `flags` merges more into a part's flags.animater: { door: { breakWall: {...} },
// window: {...}, w: {...} } (a side by its letter). Each wall is a tour piece tagged `pieceOf(part)` (the tag itself
// unless said), found again by it on a later stage: a part already there is never made twice, and the roof is
// written only when it is not there as it is. All of it goes with the practice scene (the roof is the scene's own flag).
// Returns { walls (in order round the box), parts: { part: [wall] }, region, floor, roof, box }; null without a scene
// or with a box under a square.
export async function practiceBuilding(ctx, tag, box, { material = "timber", age = 0, door = true, window = null, roof = true, floor = roof !== false, flags = {}, pieceOf = null } = {}) {
  const scene = ctx?.scene;
  if (!scene) return null;
  const grid = gridOf(ctx), at = { x: Math.round(box.x), y: Math.round(box.y), w: Math.round(box.w), h: Math.round(box.h) };
  const house = practiceHouse(at, tag, { grid, material, age, door, window, roof });
  if (!house) return null;
  const plan = planDocuments({ buildings: [{ ...house, floor: floor ? house.floor : null }] }, { grid, mark: false });
  const tagOf = (part) => (pieceOf ? pieceOf(part) : tag);
  // Each wall as planned, with what its part adds: a window's own senses on the wall too (glass lets light and sight
  // through while shut), and the caller's flags.
  const planned = plan.walls.map((data) => {
    const own = data.flags[ID], part = wallRole(data.c, own, at);
    const senses = part === "window" ? { ...windowSenses(own.window, false), move: 20 } : {};
    return { part, piece: tagOf(part), data: { ...data, ...senses, flags: { [ID]: { ...own, ...(flags[part] ?? {}), tourPiece: tagOf(part) } } } };
  });
  const tags = [...new Set(planned.map((p) => p.piece))];
  buildingTags.set(tag, tags);
  const there = embedded(scene, "Wall").filter((d) => tags.includes(d?.flags?.[ID]?.tourPiece));
  const missing = planned.filter((p) => !there.some((d) => d.flags[ID].tourPiece === p.piece));
  const made = missing.length ? ((await scene.createEmbeddedDocuments?.("Wall", missing.map((p) => p.data))) ?? []) : [];
  const walls = [...there, ...made].sort((a, b) => tags.indexOf(a.flags?.[ID]?.tourPiece) - tags.indexOf(b.flags?.[ID]?.tourPiece));
  const parts = {};
  for (const d of walls) (parts[wallRole(d.c, d.flags?.[ID], at) ?? "other"] ??= []).push(d);
  const [floorDoc = null] = floor && plan.regions.length ? await piece(ctx, "Region", `${tag}-floor`, plan.regions) : [];
  const [region = null] = roof !== false ? await piece(ctx, "Region", `${tag}-roof`, [{ name: "Practice roof", shapes: [{ type: "rectangle", x: at.x, y: at.y, width: at.w, height: at.h }], behaviors: [{ name: "Roof", type: "suppressWeather" }] }]) : [];
  const painted = plan.roofs[0] ?? null;
  if (painted) {
    const list = withRoof(scene.flags?.[ID]?.roofs, painted);
    if (list) await scene.update?.({ [`flags.${ID}.roofs`]: list });
  }
  return { walls, parts, region, floor: floorDoc, roof: painted, box: at };
}
// A room of practice walls round the box { x, y, w, h }, made once by its tag, as a practice building (practiceBuilding:
// painted walls of `material`, timber unless said): `door` puts a door in the middle of the south wall, `window: "glass"`
// a glass pane (stops movement, lets light and sight through: a window to the sun's shafts and the room's glow) in the
// middle of the east wall, and `roof` lays a painted roof over it and a region that keeps the weather out (a roof, to
// the sun's window light and the night's window glow). Every wall is tagged `tag`. Returns { walls, region } (region null
// without a roof).
export async function room(ctx, tag, box, { door = false, window = null, roof = false, material = "timber" } = {}) {
  const built = await practiceBuilding(ctx, tag, box, { material, door, window: window === "glass" ? { kind: "glass" } : window, roof });
  return { walls: built?.walls ?? [], region: built?.region ?? null };
}
// The breakables room (chapter 26, and the fire chapter after it), in squares counted from the scene rectangle: 8 across
// and 6 down, two squares and more clear of Aria (square 7, 6) and Brute (square 12, 6). The door is the square of the
// south wall from `door`, the glass window the square of the east wall from `window`.
export const PRACTICE_ROOM = Object.freeze({ left: 16, top: 3, right: 24, bottom: 9, door: 20, window: 6 });
// A square's top left corner, in scene pixels.
function corner(col, row) {
  const p = spot(col, row), half = (globalThis.canvas?.dimensions?.size ?? 100) / 2;
  return [p.x - half, p.y - half];
}
// The practice room's box in scene pixels, { x, y, w, h }.
export function practiceRoomBox() {
  const { left, top, right, bottom } = PRACTICE_ROOM;
  const [x0, y0] = corner(left, top), [x1, y1] = corner(right, bottom);
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
// The parts of the practice room each wall is tagged by: the keys the breakables and fire chapters know them by.
const ROOM_PIECES = Object.freeze({ n: "room-n", e: "room-e", s: "room-s", w: "room-w", door: "door", window: "window" });
// The practice room as a closed timber building with its roof (practiceBuilding), its walls on the square edges, each
// part made once by its key (Back and Replay find them again): `room-n`, `room-e` and `room-s` plain (the east and
// south ones in two pieces round their opening), `window` a breakable glass pane (light and sight pass), `door` a
// wooden door, `room-w` a breakable wooden wall. Its roof hides what is inside from outside, as a building's does in
// play: insideView stands a token in it for a step that shows the inside. `roof: false` builds it open to the sky.
// { key: wall } (the original, not the piece a breach split off it).
export async function practiceRoom(ctx, { roof = true } = {}) {
  const { left, top, door, window: pane } = PRACTICE_ROOM, grid = globalThis.canvas?.dimensions?.size ?? 100;
  const built = await practiceBuilding(ctx, "room", practiceRoomBox(), {
    material: "timber", roof,
    door: { side: "s", at: (door - left) * grid, size: grid },
    window: { side: "e", at: (pane - top) * grid, size: grid, kind: "glass" },
    flags: { door: { breakWall: { material: "wood" } }, window: { breakWall: { window: "yes", windowMaterial: "glass" } }, w: { breakWall: { wall: "yes", wallMaterial: "wood" } } },
    pieceOf: (part) => ROOM_PIECES[part] ?? "room",
  });
  const walls = {};
  for (const [part, key] of Object.entries(ROOM_PIECES)) {
    const docs = built?.parts?.[part] ?? [];
    walls[key] = docs.find((d) => !d?.flags?.[ID]?.breakWall?.breachOf) ?? docs[0] ?? null;
  }
  return walls;
}
// ---- a step-made piece, or a whole building, taken off the practice scene again
// The practice scene's own documents of `type` tagged `tag` (a tourPiece flag, or a list of them) deleted: a piece a
// step made for itself (a roof tile, a lantern, a pond) that would stand in every step after it. The ids deleted (an
// empty list when there were none, or no scene).
export async function removePiece(ctx, type, tag) {
  const scene = ctx?.scene, tags = [].concat(tag);
  const ids = embedded(scene, type).filter((d) => tags.includes(d?.flags?.[ID]?.tourPiece)).map((d) => d.id);
  if (ids.length) await scene.deleteEmbeddedDocuments?.(type, ids);
  return ids;
}
// The tags a building's walls carry, by its tag: practiceBuilding notes each it makes (its pieceOf may tag the parts
// apart: the practice room's room-n, door, window...), and the practice room's are known from the start, so a fresh
// play can take away a room an earlier stage of it built.
const buildingTags = new Map();
const tagsOf = (tag) => [...new Set([tag, ...(tag === "room" ? Object.values(ROOM_PIECES) : []), ...(buildingTags.get(tag) ?? [])])];
// A practice building (practiceBuilding, practiceRoom) taken off the field: its walls (every part it tagged, a breach's
// split-off piece too, which keeps its wall's tag), its floor and roof regions (`<tag>-floor`, `<tag>-roof`) and its
// painted roof (`tour-<tag>` in the scene's flags.animater.roofs). Seen live: the animals chapter's room, made for its
// vermin steps, laid its shadow across the field for the rest of the chapter. Only the practice scene's own.
export async function removeBuilding(ctx, tag) {
  const scene = ctx?.scene;
  if (!scene) return;
  await removePiece(ctx, "Wall", tagsOf(tag));
  await removePiece(ctx, "Region", [`${tag}-floor`, `${tag}-roof`]);
  const roofs = scene.flags?.[ID]?.roofs;
  if (Array.isArray(roofs) && roofs.some((r) => r?.id === `tour-${tag}`)) await scene.update?.({ [`flags.${ID}.roofs`]: roofs.filter((r) => r?.id !== `tour-${tag}`) });
}

// ---- standing in a building, as a creature walks in: through its door
// Whether a point lies inside a box { x, y, w, h } (not on its edge).
const insideBox = (box, p) => p.x > box.x && p.x < box.x + box.w && p.y > box.y && p.y < box.y + box.h;
// Whether the segment a-b passes through the inside of the box (its edges and what lies outside do not count).
function crossesBox(a, b, box) {
  const x0 = box.x + 1, x1 = box.x + box.w - 1, y0 = box.y + 1, y1 = box.y + box.h - 1;
  let t0 = 0, t1 = 1;
  const dx = b.x - a.x, dy = b.y - a.y;
  for (const [p, q] of [[-dx, a.x - x0], [dx, x1 - a.x], [-dy, a.y - y0], [dy, y1 - a.y]]) {
    if (p === 0) { if (q < 0) return false; continue; }
    const r = q / p;
    if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; }
  }
  return t0 < t1;
}
// The way a token's centre goes from `from` to `to` (scene pixels) round a box it must not cross (pure): straight when
// that clears the box, else past its corners, each half a square out from the walls (a token there stands just clear of
// them), the shortest way. The points after `from`, ending on `to`.
export function pathAround(box, from, to, grid = 100) {
  if (!crossesBox(from, to, box)) return [to];
  const m = grid / 2;
  const corners = [{ x: box.x - m, y: box.y - m }, { x: box.x + box.w + m, y: box.y - m }, { x: box.x + box.w + m, y: box.y + box.h + m }, { x: box.x - m, y: box.y + box.h + m }];
  const nodes = [from, ...corners, to], far = nodes.map(() => Infinity), prev = nodes.map(() => -1), done = nodes.map(() => false);
  far[0] = 0;
  for (;;) {
    let i = -1;
    for (let k = 0; k < nodes.length; k++) if (!done[k] && far[k] < Infinity && (i < 0 || far[k] < far[i])) i = k;
    if (i < 0 || i === nodes.length - 1) break;
    done[i] = true;
    for (let k = 0; k < nodes.length; k++) {
      if (done[k] || crossesBox(nodes[i], nodes[k], box)) continue;
      const d = far[i] + Math.hypot(nodes[k].x - nodes[i].x, nodes[k].y - nodes[i].y);
      if (d < far[k]) { far[k] = d; prev[k] = i; }
    }
  }
  if (prev[nodes.length - 1] < 0) return [to];
  const way = [];
  for (let k = nodes.length - 1; k > 0; k = prev[k]) way.unshift(nodes[k]);
  return way;
}
// Whether a wall's ends `c` [x0, y0, x1, y1] both lie on a box's edge.
const onBoxEdge = (c, box) => Array.isArray(c) && [[c[0], c[1]], [c[2], c[3]]].every(([x, y]) => ((x === box.x || x === box.x + box.w) && y >= box.y && y <= box.y + box.h) || ((y === box.y || y === box.y + box.h) && x >= box.x && x <= box.x + box.w));
// The two squares either side of a door in a box's wall (pure): `out` the centre of the one outside it, `into` the one
// inside, from the door wall's ends `c` [x0, y0, x1, y1]. Null for a wall that is not on the box's edge.
export function doorWay(box, c, grid = 100) {
  const side = wallRole(c, null, box);
  const normal = { n: [0, -1], s: [0, 1], w: [-1, 0], e: [1, 0] }[side];
  if (!normal || !onBoxEdge(c, box)) return null;
  const mid = { x: (c[0] + c[2]) / 2, y: (c[1] + c[3]) / 2 }, m = grid / 2;
  return { out: { x: mid.x + normal[0] * m, y: mid.y + normal[1] * m }, into: { x: mid.x - normal[0] * m, y: mid.y - normal[1] * m }, side };
}
// The door of a building: the one practiceBuilding listed, else a door wall of the practice scene lying on the box's edge
// (a building given as a plain box), never a breach's split-off piece.
function doorOf(ctx, place, box) {
  const listed = place?.parts?.door?.find?.((d) => !d?.flags?.[ID]?.breakWall?.breachOf) ?? place?.parts?.door?.[0];
  if (listed) return listed;
  return embedded(ctx?.scene, "Wall").find((d) => (d?.flags?.[ID]?.door || Number(d?.door) > 0) && !d.flags?.[ID]?.breakWall?.breachOf && onBoxEdge(d.c, box)) ?? null;
}
// How long the hand watches a token walk `d` scene pixels: about as long as the token's own move takes on the canvas.
const walkMs = (d, grid) => Math.max(300, Math.round((d / grid) * 220));
// A token walked along `way` (centres), a leg at a time: each move is drawn as a slide in a straight line, so the next
// waits until it has got there (with a hand: without one, a node test, the moves go at once).
async function walkAlong(hand, doc, way, grid) {
  const half = ((doc.width ?? 1) * grid) / 2;
  let at = { x: doc.x + half, y: doc.y + half };
  for (const p of way) {
    if (Math.abs(p.x - at.x) < 1 && Math.abs(p.y - at.y) < 1) continue;
    await doc.update({ x: Math.round(p.x - half), y: Math.round(p.y - half) });
    if (hand) await hand.pause(walkMs(Math.hypot(p.x - at.x, p.y - at.y), grid));
    at = p;
  }
}
// The way in through the door and the door's own moves, from where the token stands to `to` (its top left): round the
// building to the square outside the door, the door opened when it is shut (a locked one stays as it is; the token
// steps through it as a GM moves one), through it, the door shut behind, then to its square. Straight to `to` when it
// stands inside already or the building has no door. `back` walks it the other way, out of the door to `to`.
async function throughDoor(hand, ctx, doc, place, box, to, { back = false } = {}) {
  const grid = gridOf(ctx), half = ((doc.width ?? 1) * grid) / 2;
  const from = { x: doc.x + half, y: doc.y + half }, end = { x: to.x + half, y: to.y + half };
  const door = doorOf(ctx, place, box), way = door ? doorWay(box, door.c, grid) : null;
  if (!way || (back ? insideBox(box, end) : insideBox(box, from))) { await walkAlong(hand, doc, [end], grid); return; }
  const outside = back ? end : from;
  const reach = pathAround(box, outside, way.out, grid);
  const shut = Number(door.ds ?? 0) === 0;
  const open = async (on) => { if (shut) { try { await door.update?.({ ds: on ? 1 : 0 }); } catch (err) { if (err instanceof Interrupted) throw err; } } };
  if (!back) {
    await walkAlong(hand, doc, reach, grid);
    await open(true);
    await walkAlong(hand, doc, [way.into, end], grid);
    await open(false);
  } else {
    await walkAlong(hand, doc, [way.into], grid);
    await open(true);
    await walkAlong(hand, doc, [way.out], grid);
    await open(false);
    await walkAlong(hand, doc, [...reach.slice(0, -1).reverse(), end], grid);
  }
}
// A step that shows a building's inside: a practice token (Aria unless `name` says) walked in through the building's door
// (round the walls to the door, the door opened and shut behind it: seen live, she slid in through the west wall) to
// the square in its middle (insideSpot, or `at`, scene pixels of a square's top left), and taken hold of, so its painted
// roof fades as it does in play when the creature you hold stands under it (shell/painted-buildings.mjs covering: the
// roof answers the token you have selected). `place` is a building from practiceBuilding, or a box { x, y, w, h } (its
// door is then the scene's door wall on the box's edge). With `hand`, the walk is watched leg by leg and a pause follows
// it. Returns release(): lets go of the token, so the roof comes back for a step that shows the outside; with
// { back: true } it also walks back out of the door to where it stood. Null when there is no such token.
export async function insideView(ctx, place, { name = "Aria", at = null, hand = null, ms = 800 } = {}) {
  const doc = tokenNamed(ctx, name), box = place?.box ?? place;
  if (!doc || !box) return null;
  const was = { x: doc.x, y: doc.y }, to = at ?? insideSpot(box, gridOf(ctx));
  if (doc.x !== to.x || doc.y !== to.y) await throughDoor(hand, ctx, doc, place, box, to);
  if (hand) await hand.pause(ms);
  selectOnly(doc);
  return async ({ back = false } = {}) => {
    try { doc.object?.release?.(); } catch { /* not on the canvas */ }
    if (back && (doc.x !== was.x || doc.y !== was.y)) await throughDoor(hand, ctx, doc, place, box, was, { back: true });
  };
}
// A prop tile on the practice scene, made once by its key: `square` [col, row] its top left, `size` [w, h] in squares,
// `prop` its flags.animater.prop (the material always set: the picture's file name only guesses).
export async function practiceProp(ctx, key, [col, row], prop, [w, h] = [1, 1], { src = "icons/svg/barrel.svg" } = {}) {
  const [x, y] = corner(col, row), size = globalThis.canvas?.dimensions?.size ?? 100;
  const [doc = null] = await piece(ctx, "Tile", key, [{ texture: { src }, x, y, width: w * size, height: h * size, flags: { [ID]: { prop } } }]);
  return doc;
}
// A practice token walked so its centre lands on `to` (scene pixels), then a look. Only a token of the practice scene,
// found by name: one on the GM's own scene is never moved.
export async function walkTo(hand, ctx, name, to, ms = 1200) {
  const doc = tokenNamed(ctx, name);
  if (!doc || !to) return null;
  const grid = ctx.scene?.grid?.size ?? 100;
  await doc.update({ x: to.x - ((doc.width ?? 1) * grid) / 2, y: to.y - ((doc.height ?? 1) * grid) / 2 });
  await hand.pause(ms);
  return doc;
}
// [min, max] from a number setting's registered range, else the fallback.
export function ends(key, fallback) {
  const range = globalThis.game?.settings?.settings?.get?.(`${ID}.${key}`)?.range;
  return Number.isFinite(range?.min) && Number.isFinite(range?.max) ? [range.min, range.max] : fallback;
}
// Whether a module is active in this world.
export const active = (id) => globalThis.game?.modules?.get?.(id)?.active === true;

// ---- the ground on the tour clock
// The ground moving from one state to another over `ms`, as the game clock would move it over hours: every numeric key
// of `from` and `to` (wet, snow, ice), a key missing from one side counting as 0. Wet and snow are always given (0 when
// neither side names them): the tour clock's ground replaces the game clock's, so none of that shows through.
export async function ground(hand, ctx, from, to, ms = 2400, steps = 6) {
  const keys = [...new Set(["wet", "snow", ...Object.keys(from ?? {}), ...Object.keys(to ?? {})])].filter((k) => Number.isFinite(from?.[k] ?? 0) && Number.isFinite(to?.[k] ?? 0));
  for (let i = 1; i <= steps; i++) {
    await hand.pause(ms / steps);
    const at = {};
    for (const k of keys) at[k] = (from?.[k] ?? 0) + ((to?.[k] ?? 0) - (from?.[k] ?? 0)) * (i / steps);
    ctx.clock({ ground: at });
  }
}
// A pace setting shown twice over the same change on the ground: at its quick end the change is done in a moment, at its
// slow end it has barely begun in the same time (the game clock's hours pass in seconds). Then back to what it was.
export async function paced(hand, ctx, key, [quick, slow], from, done, barely) {
  const was = read(key);
  await setting(hand, ctx, key, quick);
  ctx.clock({ ground: { wet: 0, snow: 0, ...from } });
  await ground(hand, ctx, from, done, 1200, 4);
  await hand.pause(600);
  ctx.clock({ ground: { wet: 0, snow: 0, ...from } });
  await setting(hand, ctx, key, slow);
  await ground(hand, ctx, from, barely, 2400);
  if (was !== undefined && was !== slow) await setting(hand, ctx, key, was);
}

// ---- the region panel (ui/region-panel.mjs): a floated div, not a window, found by its aria-labels
export const PANEL = ".an-region-panel";
const PANEL_CLOSE = `${PANEL} .an-rp-close[aria-label="Close"]`;
// The panel's Close button pressed, if the panel is open (nothing otherwise: safe to call any time).
export const closePanel = () => here(PANEL_CLOSE)?.click?.();
// A panel control pressed only when it comes (the panel redraws after each save): a click on a missing one would end
// the step. True when pressed.
async function inPanel(hand, sel) {
  if (!(await waitFor(hand, sel, 10))) return false;
  await hand.click(sel);
  return true;
}
// A region's panel, opened as a GM opens it from the region's sheet (its Animater tab's button, which only shows for a
// region on the scene on screen), the sheet closed after it. The runner gets a closer that presses the panel's own
// Close button (a panel removed by hand would leave its listeners on the page), handed over once per play. The panel's
// element, else null.
const panelTracked = new WeakSet();
export async function regionPanel(hand, ctx, region) {
  const sheet = region?.sheet;
  try {
    const root = await openSheet(hand, ctx, region, { tab: "animater" });
    if (!root || !(await inPanel(hand, `${root} [data-animater-open-panel]`))) return null;
    if (ctx && !panelTracked.has(ctx)) { ctx.track?.({ close: closePanel }); panelTracked.add(ctx); }
    const el = await waitFor(hand, PANEL);
    if (el) dockPanel(el);
    return el;
  } finally { await shut(sheet); }
}
// Where the region panel sits while a step looks inside it. Opened from a region's sheet it puts its top left corner on
// the region's centre (main.mjs, "Open its panel"), so it always covered the right half of the region it is about (seen
// live: region panel steps 2 to 7, and the animals, weather, tokenshade and fire chapters' panels). The tour docks it
// instead at the right of the open map, against the settings window's left edge (or the screen's right edge while there
// is none, or it is held hidden), and frames the region in the map left of it (lookAt `panel: true`).
// Its width as styles/animater.css draws it (.an-region-panel, 312 px), until one has been measured on this screen.
export const PANEL_WIDTH = 312;
let panelSeen = PANEL_WIDTH;
// The panel's width: the open one's, else the last one measured, else PANEL_WIDTH.
export function panelWidth() {
  const w = here(PANEL)?.getBoundingClientRect?.()?.width;
  if (Number.isFinite(w) && w > 0) panelSeen = w;
  return panelSeen;
}
// The panel's left edge when docked (pure): `width` wide, `gap` px left of `right` (the settings window's left edge, or
// the screen's width), never off the screen's left.
export const panelDock = (right, width = PANEL_WIDTH, gap = 12) => Math.max(6, Math.round(right - width - gap));
// The open panel moved to its dock (panelDock), as a GM moves it: dragged by its heading, so the panel keeps that place
// through its redraws after each save (ui/region-panel.mjs follow: a drag is what sets where it sits). The drag's events
// are untrusted, so the tour's click-outside guard lets them by, and they start inside the panel, so its own
// click-outside close does not fire. Placed by its style when the drag did not move it (no heading drawn yet). The left
// edge it docked at, else null (no panel, or nothing measured: node tests).
export function dockPanel(el = here(PANEL)) {
  const r = el?.getBoundingClientRect?.();
  if (!r || !(r.width > 0)) return null;
  panelSeen = r.width;
  const left = panelDock(settingsEdge(), r.width);
  if (Math.abs(r.left - left) < 4) return left;
  const head = el.querySelector?.(".an-rp-head");
  const from = { clientX: Math.round(r.left + 24), clientY: Math.round(r.top + 12), button: 0, pointerId: 1 };
  const to = { ...from, clientX: from.clientX + (left - Math.round(r.left)) };
  try {
    head?.dispatchEvent?.(mapEvent("pointerdown", from));
    doc()?.dispatchEvent?.(mapEvent("pointermove", to));
    doc()?.dispatchEvent?.(mapEvent("pointerup", to));
  } catch { /* placed below */ }
  const now = el.getBoundingClientRect?.()?.left;
  if (el.style && (!Number.isFinite(now) || Math.abs(now - left) >= 4)) el.style.left = `${left}px`;
  return left;
}
// How the stage of a chapter with region panels starts: a new turn of the chapter's play (`kit` is its demoKit, passed in
// since tour-demo imports this file), no panel a cut step left open (its finally runs late and no longer counts as
// current), no workspace a step before left open (windowsBack; `workspace: true` keeps it for a step that uses it),
// then its practice pieces made or found again: [what, make(ctx)] pairs, one that fails noted and passed by.
export async function freshField(kit, ctx, pieces = [], { workspace = false } = {}) {
  kit.begin(ctx);
  closePanel();
  await kit.safe("putting the workspace away", () => windowsBack(ctx, { workspace }));
  for (const [what, make] of pieces) await kit.safe(what, () => make(ctx));
}
// A region's panel opened as regionPanel opens it (docked at the right of the open map, dockPanel), with the camera
// first on `at` when given, in the open map left of where the panel docks (lookAt `panel: true`: the region beside its
// panel, not under it; the region's sheet button only shows for a region on the scene on screen), a look inside
// (`look()`), then closed by its Close button however the step ends, while the run is current: `mine` is the chapter's
// turn check (demoKit's mine(ctx), taken at the step's start), since a later step may have opened a panel again.
export async function panelOn(hand, ctx, region, { mine = () => true, at = null } = {}, look) {
  try {
    if (!region) return;
    if (at) await lookAt(ctx, at, { panel: true });
    if (await regionPanel(hand, ctx, region)) await look();
  } finally { if (mine()) closePanel(); }
}
// A section of the panel opened by its title, unless it is open already. False when it is not there.
export async function openSection(hand, id) {
  const sec = `${PANEL} [data-section="${id}"]`;
  if (!(await waitFor(hand, sec, 10))) return false;
  if (here(`${sec}[data-open="true"]`)) return true;
  return inPanel(hand, `${sec} .an-rp-title`);
}
// Where a GM marks a region for an option step whose caption names the region panel: the region's panel opened as
// panelOn opens it (the camera on `at` first), `section` opened (by its data-section id) when one is named, then the hand
// points at `control`, a selector inside PANEL or a list tried in order, the first that shows, and rests on it so the
// region's own value can be read. When none shows yet and `more` names the section's More line (its data-more key), that
// line is unfolded first. Nothing is set: a missing section or control ends the moment quietly, with no press. The panel
// closes by its Close button however the step ends, while the run is current (`mine`).
export async function showMarking(hand, ctx, region, { section = null, control: wanted, more = null, at = null, mine = () => true } = {}) {
  const list = [].concat(wanted ?? []).filter(Boolean).map((sel) => `${PANEL} ${sel}`);
  if (!list.length) return;
  const found = async () => {
    for (let i = 0; i < 10; i++) {
      const sel = list.find((s) => here(s));
      if (sel) return sel;
      await hand.pause(100);
    }
    return null;
  };
  await panelOn(hand, ctx, region, { mine, at }, async () => {
    if (section && !(await openSection(hand, section))) return;
    let sel = list.find((s) => here(s)) ?? null;
    if (!sel && more) {
      const line = `${PANEL} ${section ? `[data-section="${section}"] ` : ""}.an-rp-more[data-more="${more}"][aria-expanded="false"]`;
      if (here(line)) await hand.click(line);
    }
    sel ??= await found();
    if (!sel) return;
    if (await point(hand, sel)) await hand.pause(900);
  });
}
// The same for a caption that names a document's configuration window (a scene's, token's, light's, tile's or wall's):
// its sheet opened on `tab` (Animater's, unless named), the hand pointing at `control` (a selector inside the sheet, or
// a list tried in order, the first that shows) and resting on it, then the sheet closed unsaved however the step ends,
// while the run is current (`mine`). A missing document, sheet or field ends it quietly, with no press.
export async function showField(hand, ctx, document, { tab = "animater", control: wanted, mine = () => true } = {}) {
  const list = [].concat(wanted ?? []).filter(Boolean);
  if (!document || !list.length) return;
  await inSheet(hand, ctx, document, { tab, mine }, async (root) => {
    let sel = null;
    for (let i = 0; i < 10 && !sel; i++) {
      sel = list.find((s) => here(`${root} ${s}`)) ?? null;
      if (!sel) await hand.pause(100);
    }
    if (!sel) return;
    // (Animater's token fields land in whichever tab is active when the sheet draws: the tab holding it is opened.)
    await revealTab(hand, root, sel);
    // A short rest: the sheet sits aside (openSheet), but the step is about the map, which shows for the rest of it.
    if (await point(hand, `${root} ${sel}`)) await hand.pause(500);
  });
}
// One of a row of buttons, by its value ("" for the default).
export const panelSeg = (hand, label, value) => inPanel(hand, `${PANEL} .an-rp-seg[aria-label="${label}"] button[data-value="${value}"]`);
// A switch, by its label.
export const panelSwitch = (hand, label) => inPanel(hand, `${PANEL} button[role="switch"][aria-label="${label}"]`);
// A choice, by its label.
export async function panelChoose(hand, label, value) {
  const sel = `${PANEL} select[aria-label="${label}"]`;
  if (!(await waitFor(hand, sel, 10))) return false;
  await hand.choose(sel, value);
  return true;
}

// ---- the weathers the demos show, as Calendaria hands them over (sky-weather.mjs reads these)
export const sky = (id, label, { rain = null, wind = 1, from = 300, degrees = 15 } = {}) => Object.freeze({
  id, label, temperature: degrees, wind: { speed: wind, direction: from },
  ...(rain ? { precipitation: { type: rain[0], intensity: rain[1] } } : {}),
});
export const CLEAR = sky("clear", "Clear", { degrees: 18 });
export const RAIN = sky("rain", "Rain", { rain: ["rain", 0.8], wind: 2, degrees: 12 });
export const STORM = sky("thunderstorm", "Thunderstorm", { rain: ["rain", 1], wind: 4, from: 270, degrees: 14 });
export const SNOW = sky("snow", "Snow", { rain: ["snow", 0.8], wind: 1, from: 0, degrees: -4 });
export const OVERCAST = sky("overcast", "Overcast", { wind: 3, degrees: 10 });
export const WINDY = sky("windy", "Windy", { wind: 5, from: 270, degrees: 14 });
export const BREEZE = sky("partly-cloudy", "Partly Cloudy", { wind: 2, degrees: 14 });
export const WARM = sky("clear", "Clear", { degrees: 8 });

// A document's own sheet (a scene, wall, light, tile, region or journal sheet) opened with `options`, handed to the
// runner at once (so one that comes late still closes with the tour), and on its `tab` when one is named: its root
// selector, else null when it never came. It opens aside (asidePosition), not over the middle of the map, unless
// `options.position` says where.
export async function openSheet(hand, ctx, document, { tab, options = {} } = {}) {
  const sheet = document?.sheet;
  if (!sheet?.render) return null;
  const own = !!options.position;
  await sheet.render({ force: true, ...(own ? {} : { position: asidePosition(sheet) }), ...options });
  ctx.track?.(sheet);
  const root = `[id="${sheet.id}"]`;
  if (!(await waitFor(hand, root))) return null;
  if (!own) keepAside(sheet);
  if (tab) {
    if (!(await waitFor(hand, `${root} [data-tab="${tab}"]`, 10))) return root;
    await hand.click(`${root} nav [data-tab="${tab}"]`);
  }
  return root;
}
// Where a sheet a step opens to show a field sits (pure but for the screen size): at the right edge, over where the
// settings window sits, 60 px down, so the map the step is about stays in view (centred, the sheet covered the demo for
// the 2 to 4 s it was open, and its close animation left an empty dark shell in the middle). Its own width when it has
// one, else 560.
export function asidePosition(sheet, w = globalThis.innerWidth ?? 1600) {
  const width = Number(sheet?.position?.width) > 0 ? Number(sheet.position.width) : 560;
  return { left: Math.max(0, Math.round(w - width - 20)), top: 60 };
}
// The left edge of a sheet standing aside (asidePosition), in screen pixels: the sheet's own where it is drawn, else where
// asidePosition puts one of its width (560 unless it has one). A step frames what the sheet is about in the open map left
// of it (lookAt `sheet`, fieldBeside's `left`).
export function sheetEdge(sheet = null, w = globalThis.innerWidth ?? 1600) {
  const left = elementOf(sheet)?.getBoundingClientRect?.()?.left;
  return Number.isFinite(left) && left > 0 ? left : asidePosition(sheet, w).left;
}
// A dialog or a window a step opened (an app, an element in it, or a selector) moved aside, as a sheet a step opens sits
// (asidePosition: at the right edge, 60 px down), off the map it acts on: seen live, a Flames dialog over the fires it set,
// the cave Tidy palette, the blast kind picker and the map builder over the field. `right` and `top` place it elsewhere
// (beside a panel standing at the right edge). The app, else null when there is none that can be placed.
export function dialogAside(target, { right = null, top = 60 } = {}) {
  const app = typeof target === "string" ? appOf(here(target)) : typeof target?.setPosition === "function" ? target : appOf(target);
  if (typeof app?.setPosition !== "function") return null;
  const at = right === null ? asidePosition(app) : { left: Math.max(0, Math.round(right - (Number(app.position?.width) > 0 ? Number(app.position.width) : 560))), top };
  try { app.setPosition({ ...at, top }); } catch { /* where it is */ }
  return app;
}
// A sheet that drew wider than its width said, moved back in so its right edge stays on screen.
function keepAside(sheet) {
  const r = elementOf(sheet)?.getBoundingClientRect?.(), w = globalThis.innerWidth ?? 1600;
  if (!r || !(r.width > 0) || r.right <= w) return;
  try { sheet.setPosition?.({ left: Math.max(0, Math.round(w - r.width - 20)), top: 60 }); } catch { /* where it is */ }
}
// A sheet closed without saving (closing one never submits it).
export async function shut(sheet) {
  if (!sheet?.rendered) return;
  try { await sheet.close?.(); } catch { /* closed */ }
}
// A document's sheet opened as openSheet does (`tab`, `options`), a look inside (`look(root)`), then closed unsaved
// however the step ends, while the run is current: `mine` is the chapter's turn check (demoKit's mine(ctx), taken at
// the step's start), since a later step may have opened the same sheet again.
export async function inSheet(hand, ctx, document, { mine = () => true, ...open } = {}, look) {
  const sheet = document?.sheet;
  try {
    const root = await openSheet(hand, ctx, document, open);
    if (root) await look(root);
  } finally { if (mine()) await shut(sheet); }
}
// The hand only moves an overlay and never makes hover events: these go to the element itself (a card's hover look).
export function hoverEl(el, on) {
  if (!el?.dispatchEvent) return;
  const Ctor = globalThis.PointerEvent ?? Event;
  // over/out bubble; enter/leave don't, as a real pointer's.
  for (const type of on ? ["pointerover", "pointerenter"] : ["pointerout", "pointerleave"]) el.dispatchEvent(new Ctor(type, { bubbles: type === "pointerover" || type === "pointerout" }));
}

// ---- dialogs and the map
// The ApplicationV2 window an element sits in, else null.
export function appOf(el) {
  const frame = el?.closest?.(".application");
  if (!frame) return null;
  return [...(globalThis.foundry?.applications?.instances?.values?.() ?? [])].find((a) => a?.element === frame) ?? null;
}
// A dialog some step opened: waited for and handed to the runner so it closes with the tour. Null if it never came.
export async function trackDialog(hand, ctx, selector, tries = 30) {
  const el = await waitFor(hand, selector, tries);
  if (!el) return null;
  const app = appOf(el);
  if (app) ctx.track?.(app);
  return el;
}
// The same for a dialog found by its window title (a DialogV2.wait has no id of its own), once rendered: handed to the
// runner, and its root selector returned. Null if it never came.
export async function dialogOpen(hand, ctx, title, tries = 30) {
  const find = () => [...(globalThis.foundry?.applications?.instances?.values?.() ?? [])].find((a) => a?.options?.window?.title === title && a.rendered);
  for (let i = 0; i < tries; i++) {
    const app = find();
    if (app) { ctx?.track?.(app); return `[id="${app.id}"]`; }
    await hand.pause(100);
  }
  return null;
}

// A synthetic pointer or wheel event: the real constructor when there is one, else a plain Event with the fields
// assigned (node tests). Untrusted, so the tour's click-outside guard ignores it.
function mapEvent(type, fields) {
  const Ctor = type === "wheel" ? globalThis.WheelEvent : globalThis.PointerEvent;
  if (Ctor) return new Ctor(type, { bubbles: true, cancelable: true, ...fields });
  const e = new Event(type, { bubbles: true, cancelable: true });
  return Object.assign(e, fields);
}
const viewOf = () => globalThis.canvas?.app?.view;
const atPoint = (p) => { const s = toScreen(p); return s ? { clientX: s.x, clientY: s.y } : null; };
// The hand presses on the map and the press reaches the module's own pointer handlers (aimOnMap listens on window in the
// capture phase and checks the target is the canvas view).
export async function clickOnMap(hand, p) {
  const s = toScreen(p);
  if (!s) return;
  await hand.moveTo(s, 700);
  await hand.press();
  const at = { clientX: s.x, clientY: s.y, button: 0 };
  viewOf()?.dispatchEvent?.(mapEvent("pointermove", at));
  viewOf()?.dispatchEvent?.(mapEvent("pointerdown", at));
  globalThis.window?.dispatchEvent?.(mapEvent("pointerup", at));
}
// A press at `from`, a drag to `to` in 20 moves over `ms`, then the release on window (the flyover's aim lifts there).
export async function dragOnMap(hand, from, to, ms = 1200) {
  const a = toScreen(from), b = toScreen(to);
  if (!a || !b) return;
  await hand.moveTo(a, 500);
  await hand.press();
  viewOf()?.dispatchEvent?.(mapEvent("pointerdown", { clientX: a.x, clientY: a.y, button: 0 }));
  const steps = 20;
  // The hand follows the drag, held down; Next, Back or Stop mid-drag (Interrupted out of a pause) still lets go where
  // it got to, so no aim is left hanging on the pointer.
  let at = a;
  hand.setDown?.(true);
  try {
    for (let i = 1; i <= steps; i++) {
      const k = i / steps;
      at = { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
      hand.place?.(at, ms / steps);
      globalThis.window?.dispatchEvent?.(mapEvent("pointermove", { clientX: at.x, clientY: at.y, button: 0 }));
      await hand.pause(ms / steps);
    }
  } finally {
    hand.setDown?.(false);
    globalThis.window?.dispatchEvent?.(mapEvent("pointerup", { clientX: at.x, clientY: at.y, button: 0 }));
  }
}
// A wheel turn over the map (the aim ring's size).
export function scrollOnMap(p, deltaY) {
  const at = atPoint(p);
  if (at) viewOf()?.dispatchEvent?.(mapEvent("wheel", { ...at, deltaY }));
}
// The same with the hand over the spot first, and a moment after.
export async function wheelAt(hand, p, deltaY) {
  const s = toScreen(p);
  if (!s || !viewOf()) return;
  await hand.moveTo(s, 400);
  scrollOnMap(p, deltaY);
  await hand.pause(300);
}
// A press and a stroke on the map through `points` (scene coordinates), every event on the canvas view itself: the
// map painting brush takes a press only when its target is the view, and while Select or a path holds the pointer it
// reads only the moves over the view (shell/map-painting.mjs down/move/up; up and move listen on window in the capture
// phase, which a dispatch on the view passes through). A hover over the first point, the press, 8 moves along each leg
// with the hand following, then the release; one point is a click. Next, Back or Stop mid-stroke (Interrupted out of a
// pause) still lets go where it got to, so no stroke is left held. Modifiers as the brush reads them (Shift rubs out or
// keeps to the grid, Ctrl mixes). With no hand (a closer cancelling an aim with a right press) the events go out at once.
// `onlyIf`, asked once the hand is over the first point, can still call the press off (the scene changed meanwhile).
// True when the press went out.
export async function gesture(hand, points, { button = 0, shiftKey = false, ctrlKey = false, ms = 900, onlyIf = null } = {}) {
  const view = viewOf();
  if (!view || !points?.length) return false;
  const screen = points.map(toScreen);
  if (screen.some((s) => !s)) return false;
  const fields = (s) => ({ button, buttons: button === 2 ? 2 : 1, pointerId: 1, clientX: s.x, clientY: s.y, shiftKey, ctrlKey });
  const [a] = screen;
  await hand?.moveTo?.(a, 500);
  if (onlyIf && !onlyIf()) return false;
  view.dispatchEvent?.(mapEvent("pointermove", { ...fields(a), buttons: 0 }));
  view.dispatchEvent?.(mapEvent("pointerdown", fields(a)));
  let at = a;
  hand?.setDown?.(true);
  try {
    if (screen.length === 1) await hand?.pause?.(120);
    for (let i = 1; i < screen.length; i++) {
      const from = screen[i - 1], to = screen[i];
      for (let k = 1; k <= 8; k++) {
        at = { x: from.x + ((to.x - from.x) * k) / 8, y: from.y + ((to.y - from.y) * k) / 8 };
        hand?.place?.(at, ms / 8);
        view.dispatchEvent?.(mapEvent("pointermove", fields(at)));
        await hand?.pause?.(ms / 8);
      }
    }
  } finally {
    hand?.setDown?.(false);
    view.dispatchEvent?.(mapEvent("pointerup", { ...fields(at), buttons: 0 }));
  }
  return true;
}
// An aim on the map (main.mjs aimOnMap: a cave-in, a blast, Breach wall) called off the way a GM does, with a right press
// on the map, which the aim takes before Foundry sees it. Only while this screen shows the practice scene: a scene change
// tears the aim down by itself, and a press there would land on the GM's own map. Never Escape, which would reach
// Foundry's dismiss (every window closed, or the main menu) once nothing is armed. True when the press went out.
export async function cancelAim(ctx) {
  if (!onPractice(ctx)) return false;
  try { return await gesture(null, [spot(1, 1)], { button: 2 }); } catch { return false; }
}
// A key pressed on the page (the brush's keys: Enter lays a path, 1 to 6 change its tools), or on `target` (a field's own
// keys, such as Enter in the brush bar's search, which listens on the field). Never Escape: the tour engine takes that as
// Stop.
export function keyTo(key, opts = {}, target = globalThis.window) {
  if (key === "Escape") throw new Error("keyTo never sends Escape: the tour reads it as Stop");
  const Key = globalThis.KeyboardEvent;
  const e = Key ? new Key("keydown", { key, bubbles: true, cancelable: true, ...opts }) : Object.assign(new Event("keydown", { bubbles: true, cancelable: true }), { key, ...opts });
  target?.dispatchEvent?.(e);
}
