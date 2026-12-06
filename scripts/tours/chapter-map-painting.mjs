// Chapter 23 of the welcome tour's The map, Map painting. The Map painting button in the Animater controls opens a bar
// of six tools, in the order a map is made (ui/decor-brush-bar.mjs; the brush itself is shell/map-painting.mjs): Select,
// Ground, Paths, Buildings, Decorate and Heights. The show paints a cottage, a road and a few trees onto the empty
// practice field; each setup step then takes one tool through its choices, painting live with the hand.
//
// The practice scene has no map picture, and the Ground brush and Heights' Raise stroke paint by reading one: ground is
// laid with Paths (a box of water), Ground's swatches and edges are clicked to show them, and Heights is shown on a
// raised region the chapter makes (the wheel over it and a crossing drag read no picture).
//
// What the chapter writes stays on this screen: the two switches the button needs through ctx.set (the layer gives the
// GM's back when the tour ends), and what the brush lays on the practice scene (walls, regions, the scene's roofs and
// cliff flag). Every step starts from a clean field: what the brush laid on an earlier run is taken off again, so Back
// and Replay paint afresh. The bar is handed to the runner once per play, before the button is pressed (left open after
// a Stop, the brush would paint on the GM's own scene), and put away in each step's finally while the run is current.
// Every press on the map, key and tool button runs only while this screen shows the practice scene. Never pressed: the
// Model edges (a 456 MB download kept in the browser), the "Yours" pictures (a file picker and a user flag), saving,
// setting down or forgetting a prefab (a user flag), Lift from map (an upload), Build a whole map and Read the whole map.
import { ID } from "../core/model.mjs";
import { here, waitFor, point, piece, frame, spot, gesture, keyTo, wheelAt, showTools, openBrushBar, closeBrushBar, brushBarOurs, onPractice, lookAt, mapSpan, settingsEdge, toScreen, BRUSH_BAR } from "./tour-kit.mjs";
import { demoKit, clickIf, chooseIf, onField } from "./tour-demo.mjs";
import { heightRegionData, heightName } from "../engines/regions/heights.mjs";
import { WALL_MATERIAL_CHOICES } from "../engines/motion/wall-paint.mjs";

// The chapter's turns and warnings (tour-demo.mjs).
const kit = demoKit("Map painting");
const { safe } = kit;

// ---- the bar (ui/decor-brush-bar.mjs) and the Select tool's actions floating beside what is picked (map-painting.mjs)
const inBar = (sel) => `${BRUSH_BAR} ${sel}`;
const TAB = (key) => inBar(`[data-tab="${key}"]`);
const TOOLS = Object.freeze(["select", "floors", "paths", "walls", "decor", "heights"]);
const FLOAT = (act) => `#an-map-float [data-select-act="${act}"]`;
// A control of the bar pressed only when it is there (the bar draws itself afresh after every choice).
const pick = (hand, sel) => clickIf(hand, inBar(sel), 10);
async function toTab(hand, key) {
  if (!(await clickIf(hand, TAB(key), 10))) return false;
  await hand.pause(400);
  return true;
}

// ---- the camera on what is painted
// The bar covers the bottom of the screen (up to 46% of it, by tab), Foundry's scene list and a module's top bar (a
// calendar) the top. Strokes aimed at squares near the top of a frame landed under those, or off the view, and showed
// nothing (seen live: the show's cottage at rows 1 to 4 never came, the bar still read "Nothing on this map yet"; Select's
// oak painted at the top edge, the tokens gone off screen). So the squares a stroke goes through are framed first, in
// the open map between the top and the bar's top edge: the camera moves only when one of them is outside it.
const TOP = 130;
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
// The open band down the screen: from below the top bars to the bar's top edge (the whole height when no bar is drawn).
function openBand() {
  const h = globalThis.innerHeight ?? 900, r = here(BRUSH_BAR)?.getBoundingClientRect?.();
  const bottom = r && r.height > 0 && r.top > TOP + 200 ? r.top - 16 : h;
  return { top: TOP, bottom };
}
const boxOf = (points) => (points.length ? { x0: Math.min(...points.map((p) => p.x)), y0: Math.min(...points.map((p) => p.y)), x1: Math.max(...points.map((p) => p.x)), y1: Math.max(...points.map((p) => p.y)) } : null);
// The camera on `squares` (strokeView), only on the practice scene; `whole: true` frames them even when in view (a
// step's opening look at all it will paint).
async function inView(ctx, squares, { whole = false } = {}) {
  if (!onPractice(ctx) || !squares?.length) return;
  const points = squares.map(([col, row]) => spot(col, row));
  const shown = whole ? null : points.map(toScreen);
  const view = strokeView({
    scene: boxOf(points), screen: shown && shown.every(Boolean) ? boxOf(shown) : null,
    span: mapSpan(settingsEdge()), band: openBand(), scale: globalThis.canvas?.stage?.scale?.x || 0.7,
    h: globalThis.innerHeight ?? 900, grid: ctx.scene?.grid?.size ?? 100,
  });
  if (view) await lookAt(ctx, { x: view.x, y: view.y }, { scale: view.scale, ms: 500 });
}

// ---- the map, only while it is the practice scene's
// A press and a stroke through squares of the scene (spot), framed first (inView), then a moment for the brush to save it.
async function stroke(hand, ctx, squares, opts = {}) {
  if (!onPractice(ctx)) return false;
  await inView(ctx, squares);
  await gesture(hand, squares.map(([col, row]) => spot(col, row)), opts);
  await hand.pause(500);
  return true;
}
// Single clicks at each square in turn (a path's points), all of them framed first, then Enter lays them.
async function points(hand, ctx, squares) {
  await inView(ctx, squares);
  for (const square of squares) await stroke(hand, ctx, [square]);
  if (!onPractice(ctx)) return;
  keyTo("Enter");
  await hand.pause(800);
}
// Decorations of one kind laid along a stroke: Lay (not Lift), outdoors, the kind picked.
async function lay(hand, ctx, kind, from, to) {
  if (!(await toTab(hand, "decor"))) return;
  await pick(hand, '[data-decor-mode="lay"]');
  const place = inBar("[data-place]");
  if (here(place) && here(place).value !== "surface") await chooseIf(hand, place, "surface");
  if (!(await pick(hand, `[data-kind="${kind}"]`))) return;
  await stroke(hand, ctx, [from, to], { ms: 1400 });
}

// ---- the practice pieces
// What the tour made itself (by tag), which the clean field keeps: everything else on the practice scene was laid by the
// brush on an earlier run. The Heights step's raised ground is the tour's too, but only that step wants it: left, it sat
// at the top left of the next step's field (seen live), so the clean field takes it as well and Heights makes it again.
const tourMade = (d) => (d?.flags?.[ID]?.tourPiece !== undefined && d.flags[ID].tourPiece !== "heights") || d?.flags?.[ID]?.tourWall === true;
async function cleanField(ctx) {
  const scene = ctx.scene;
  if (!scene) return;
  for (const [type, key] of [["Wall", "walls"], ["Region", "regions"], ["Tile", "tiles"]]) {
    const ids = [...(scene[key] ?? [])].filter((d) => !tourMade(d)).map((d) => d.id);
    if (ids.length) await scene.deleteEmbeddedDocuments?.(type, ids);
  }
  // The painted roofs live on the scene (map-painting.mjs houseLay and the Roof mode).
  if ((scene.flags?.[ID]?.roofs ?? []).length) await scene.update({ [`flags.${ID}.roofs`]: [] });
}
// The raised ground the Heights step shows: squares 2 to 6 at 10 ft, made once and put back to 10 ft (the wheel raised it
// on the last run).
const RAISED = 10;
async function raised(ctx) {
  const a = spot(2, 2), b = spot(6, 6);
  const shapes = [{ type: "rectangle", x: a.x, y: a.y, width: b.x - a.x, height: b.y - a.y }];
  const [doc = null] = await piece(ctx, "Region", "heights", [heightRegionData({ shapes, height: RAISED, levelId: globalThis.canvas?.level?.id ?? null })]);
  if (doc && doc.flags?.[ID]?.height !== RAISED) await doc.update({ [`flags.${ID}.height`]: RAISED, name: heightName(RAISED) });
  return doc;
}

// Every step starts a new turn: no bar of this play left open (a step cut by Next or Back puts its own away only while it
// is current, and by then this run is), then, on the practice scene, the button there (map making on and the button
// shown, through the layer), the field clean and the camera on it. True when on the practice scene.
async function stage(hand, ctx) {
  kit.begin(ctx);
  if (brushBarOurs(ctx)) closeBrushBar();
  if (!onPractice(ctx)) return false;
  await showTools(ctx, ["mapMaking", "toolDecorate"]);
  await safe("a clean field", () => cleanField(ctx));
  await frame(ctx, 10, 6, 0.7);
  return true;
}
// A step: staged, the bar opened from its button, `look` played on the field (the GM's windows out of the way), and the
// bar put away however it ends, while the run is current. Off the practice scene the caption still gets its moment.
const step = (kind, say, look) => ({ kind, say,
  show: async (hand, ctx) => {
    if (!(await stage(hand, ctx))) return hand.pause(2500);
    const mine = kit.mine(ctx);
    try {
      if (!(await openBrushBar(hand, ctx))) return;
      await onField(() => look(hand, ctx));
    } finally { if (mine()) closeBrushBar(); }
  } });

// ---- the chapter
// Aria stands on square (7, 6) and Brute on (12, 6). What a step paints sits round them, and each step first frames all
// it will paint with the tokens (inView, whole): the cottage left of Aria, the oaks up between them and the right, the
// road below them.
const TOKENS = [[7, 6], [12, 6]];
const OAKS = [[15, 2], [19, 4]];
const SHOW = [
  step("show", "A cottage, a road and a few trees painted onto the empty practice field.", async (hand, ctx) => {
    await inView(ctx, [[2, 2], [6, 5], [2, 9], [18, 10], ...OAKS, ...TOKENS], { whole: true });
    if (await toTab(hand, "walls") && await pick(hand, '[data-wall-mode="house"]')) await stroke(hand, ctx, [[2, 2], [6, 5]]);
    if (await toTab(hand, "paths")) {
      await pick(hand, '[data-path-shape="line"]');
      if (await pick(hand, '[data-path="road"]')) await points(hand, ctx, [[2, 9], [10, 9], [18, 10]]);
    }
    await lay(hand, ctx, "oak", ...OAKS);
    await hand.pause(1500);
  }),
];

const SETUP = [
  // Each tab opened in turn, so the bar shows what each tool holds.
  step("setup", "The <b>Map painting</b> button opens this bar: six tools, in the order a map is made.", async (hand) => {
    for (const key of TOOLS) {
      await toTab(hand, key);
      await hand.pause(300);
    }
    await hand.pause(800);
  }),
  step("setup", "Select picks up what was painted: drag it, turn it, mirror or copy it.", async (hand, ctx) => {
    await inView(ctx, [...OAKS, ...TOKENS], { whole: true });
    await lay(hand, ctx, "oak", ...OAKS);
    if (!(await toTab(hand, "select"))) return;
    await stroke(hand, ctx, [[17, 3]]);
    // The things to do to what is picked float beside it on the map.
    if (await clickIf(hand, FLOAT("flip"), 10)) await hand.pause(800);
    if (await clickIf(hand, FLOAT("copy"), 5)) await hand.pause(900);
    // Keeping it as a prefab writes the GM's own list: pointed at only.
    if (here(FLOAT("savePrefab"))) { await point(hand, FLOAT("savePrefab")); await hand.pause(600); }
    if (await clickIf(hand, FLOAT("remove"), 5)) await hand.pause(900);
  }),
  // The swatches clicked through, then ground laid the way the caption says this field takes it: a box of it with Paths.
  step("setup", "Ground swatches and their edges; this brush follows the map's own picture, so on a map like this one the ground is laid with Paths.", async (hand, ctx) => {
    if (!(await toTab(hand, "floors"))) return;
    for (const floor of ["grass", "water", "cavern"]) { await pick(hand, `[data-floor="${floor}"]`); await hand.pause(600); }
    // Cave growth: what it holds (the first kind).
    if (await pick(hand, "[data-cave-kind]")) await hand.pause(600);
    for (const edges of ["colour", "off"]) { await pick(hand, `[data-edges="${edges}"]`); await hand.pause(600); }
    // Model downloads the smart model (456 MB, kept in the browser): pointed at only.
    await point(hand, inBar('[data-edges="model"]'));
    await hand.pause(700);
    if (await toTab(hand, "paths") && await pick(hand, '[data-path-shape="box"]') && await pick(hand, '[data-area-floor="sand"]')) {
      await stroke(hand, ctx, [[8, 8], [12, 11]]);
      await hand.pause(900);
    }
  }),
  step("setup", "Roads, streams, fences and hedges along a line, or ground filled in a box.", async (hand, ctx) => {
    await inView(ctx, [[3, 10], [21, 13], ...TOKENS], { whole: true });
    if (!(await toTab(hand, "paths"))) return;
    await pick(hand, '[data-path-shape="line"]');
    if (await pick(hand, '[data-path="fence"]')) await points(hand, ctx, [[3, 11], [9, 10], [15, 12]]);
    if (await pick(hand, '[data-path-shape="box"]') && await pick(hand, '[data-area-floor="water"]')) await stroke(hand, ctx, [[17, 10], [21, 13]]);
    // The fence taken hold of, its middle point dragged, and laid again along its new line.
    if (await pick(hand, '[data-path-shape="edit"]')) {
      await stroke(hand, ctx, [[9, 10]]);
      await stroke(hand, ctx, [[9, 10], [9, 13]]);
      if (onPractice(ctx)) keyTo("Enter");
      await hand.pause(1200);
    }
  }),
  step("setup", "Whole houses, rooms, round towers and single walls, in any material.", async (hand, ctx) => {
    await inView(ctx, [[2, 1], [17, 11], ...TOKENS], { whole: true });
    if (!(await toTab(hand, "walls"))) return;
    if (await pick(hand, '[data-wall-mode="rect"]')) {
      const material = WALL_MATERIAL_CHOICES[1]?.id;
      if (material) await pick(hand, `[data-wall-material="${material}"]`);
      await stroke(hand, ctx, [[2, 1], [5, 4]]);
    }
    if (await pick(hand, '[data-wall-mode="round"]')) await stroke(hand, ctx, [[15, 3], [17, 3]]);
    if (await pick(hand, '[data-wall-mode="draw"]')) await stroke(hand, ctx, [[3, 9], [9, 9], [9, 11]]);
    await hand.pause(1200);
  }),
  step("setup", "Then doors, windows, a roof and furniture go in, and a building can be moved, made a region or rubbed out.", async (hand, ctx) => {
    if (!(await toTab(hand, "walls"))) return;
    // The room and the single wall to work on (the field starts clean), both in one frame with the tokens.
    await inView(ctx, [[14, 1], [20, 6], [3, 9], [9, 9], ...TOKENS], { whole: true });
    if (await pick(hand, '[data-wall-mode="rect"]')) await stroke(hand, ctx, [[15, 1], [19, 5]], { ms: 600 });
    if (await pick(hand, '[data-wall-mode="draw"]')) await stroke(hand, ctx, [[3, 9], [9, 9]], { ms: 600 });
    const at = async (mode, squares) => { if (await pick(hand, `[data-wall-mode="${mode}"]`)) { await stroke(hand, ctx, squares); await hand.pause(500); } };
    await at("door", [[17, 5]]);
    await at("window", [[15, 3]]);
    await at("roof", [[17, 3]]);
    if (await pick(hand, '[data-wall-mode="furnish"]') && await pick(hand, '[data-furnish="kitchen"]')) { await stroke(hand, ctx, [[17, 3]]); await hand.pause(500); }
    await at("move", [[17, 3], [17, 4]]);
    await at("region", [[17, 4]]);
    await at("erase", [[3, 9], [9, 9]]);
  }),
  // Scattered in the open field below the tokens, not at the bar's edge.
  step("setup", "Decorate scatters trees, rocks and clutter with a brush; its choices have a chapter of their own.", async (hand, ctx) => {
    await inView(ctx, [[7, 9], [13, 11], ...TOKENS], { whole: true });
    await lay(hand, ctx, "boulder", [7, 9], [13, 11]);
    await hand.pause(1200);
  }),
  step("setup", "Raised ground, its height changed with the wheel, and a ramp, ladder or bridge up its edge.", async (hand, ctx) => {
    await safe("the raised ground", () => raised(ctx));
    if (!(await toTab(hand, "heights"))) return;
    await inView(ctx, [[1, 1], [7, 9], [7, 6]], { whole: true });
    if (await pick(hand, '[data-height-mode="raise"]')) {
      for (let i = 0; i < 2; i++) { if (onPractice(ctx)) await wheelAt(hand, spot(4, 4), -100); await hand.pause(700); }
    }
    if (await pick(hand, '[data-height-mode="ramp"]') && await pick(hand, '[data-cross-kind="ramp"]')) await stroke(hand, ctx, [[4, 8], [4, 5]]);
    if (await pick(hand, '[data-cross-kind="bridge"]')) await hand.pause(600);
    // Cliff edges block movement, under More: ticked off and on again (the practice scene's own flag).
    const opened = await pick(hand, '[data-more][aria-expanded="false"]');
    const tick = inBar('[data-scene-tick="walls"]');
    for (let i = 0; i < 2; i++) {
      if (!onPractice(ctx) || !(await waitFor(hand, tick, 10))) break;
      await hand.tick(tick);
      await hand.pause(700);
    }
    if (opened) await pick(hand, '[data-more][aria-expanded="true"]');
  }),
  // The Buildings tab's Yours row pointed at (adding opens a file picker), then the stroke laid before it taken back by
  // Undo and laid again by Redo, the hand on each.
  step("setup", "Your own pictures can join any row, kept with you, and Undo takes a stroke back.", async (hand, ctx) => {
    // A stroke to take back (the field starts clean).
    await inView(ctx, [[8, 9], [11, 10], ...TOKENS], { whole: true });
    await lay(hand, ctx, "boulder", [8, 9], [11, 10]);
    if (await toTab(hand, "walls")) {
      await pick(hand, '[data-wall-mode="draw"]');
      // Adding one opens a file picker and keeps it in the GM's own flag: pointed at only.
      if (here(inBar("[data-own-add]"))) { await point(hand, inBar("[data-own-add]")); await hand.pause(900); }
    }
    if (onPractice(ctx) && await pick(hand, "[data-undo]:not([disabled])")) await hand.pause(1200);
    if (onPractice(ctx) && await pick(hand, "[data-redo]:not([disabled])")) await hand.pause(1200);
    await pick(hand, ".an-db-close");
    await hand.pause(600);
  }),
];

export const MAP_PAINTING_STEPS = Object.freeze([...SHOW, ...SETUP].map((s) => Object.freeze(s)));
