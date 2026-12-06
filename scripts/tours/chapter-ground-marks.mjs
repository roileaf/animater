// Chapter 28 of the welcome tour's The map, Ground marks and tracks. A fire or frost spell leaves a fading mark on the
// floor (engines/marks/ground-marks.mjs), a new mark reacts with an older one (reactions.mjs), and a mark changes what
// creatures walk on; every step a creature takes kicks up its floor, prints it and splashes, swims, flies or burrows
// (Animater's movement effects); a heard but unseen creature's steps are struck on the floor; a scene can keep old
// tracks that age by the game's clock (engines/motion/old-tracks.mjs); and a region moves through its steps
// (engines/motion/region-steps.mjs). The show lands a scorch and frost and walks Aria through mud; the setup step clears
// the marks from Tidy up; then every row of the Ground & tracks tab this chapter claims, and its extras.
//
// Aria walks by real moves of her practice token (ctx.scene's, updated with its movement action and elevation), so every
// movement effect follows them as it would a creature in play. Marks and heard steps come from Animater's debug api,
// which draws them on this screen only, and only while it shows the practice scene.
//
// What the chapter writes stays on the practice scene: nine floors in a row, a deep pond and a region with steps
// (practice pieces made once by their keys), Aria's moves, the scene's weather (rain for Weather on the ground, put back
// by every stage), its old tracks (written for the Old tracks step, turned off by every stage), and what the engine
// itself keeps of those moves (burrow holes). Settings go through ctx.set; the Clear ground marks button is shown through
// the layer. The Tidy up palette gets a closer with the runner before its press (its clear's message is muted on the
// practice scene, tour-local.mjs), and is pressed only on the practice scene, never over a palette the GM has open.
import { ID } from "../core/model.mjs";
import { here, waitFor, point, tool, animaterControls, showTools, frame, spot, onPractice, api, piece, dialogOpen, practiceToken, selectOnly, releaseAll, offAndOn, values, setting, showMarking, showField, fieldBeside, settingsEdge, cleanFloor, RAIN } from "./tour-kit.mjs";
import { demoKit, onField, ensure } from "./tour-demo.mjs";
import { fullQuality } from "./chapter-catalogs.mjs";
import { optionFor } from "./tour-options.mjs";
import { kindFlags } from "../ui/region-panel-model.mjs";
import { defaultSteps, waterKindFlags } from "../engines/motion/region-steps.mjs";
import { stepsAlong } from "../engines/motion/old-tracks.mjs";

// The chapter's turns, warnings and setting demos (tour-demo.mjs).
const kit = demoKit("Ground marks");
const { safe, keeping, offOn, each } = kit;

// Each claimed row's screen switch, where it has one of its own (Heard footsteps on my screen...): turned on for its
// demo. Kept here, since importing settings-window.mjs would make an import cycle through the welcome tour; the test
// holds it against SETTINGS_TABS. GM perceives movement is a screen setting itself.
export const LOCAL = Object.freeze({ groundMarks: "groundMarksLocal", elementReactions: "elementReactionsLocal", movementFeel: "movementFeelLocal", heardSteps: "heardStepsLocal", oldTracks: "oldTracksLocal", floorCover: "floorCoverLocal", regionSteps: "regionStepsLocal" });

// ---- the practice pieces, in squares of the scene (spot). Aria (square 7, 6) is moved to her own start by every stage;
// Brute (12, 6) stays, and everything here is two squares and more clear of him. The nine floors lie in a row along the
// top of the field, the deep pond beside their east end (so a swimmer comes out onto grass, and then stone), the region
// with steps below the tokens. Kept off the squares the practice room and the fire chapter's pond and field use.
const SIZE = () => globalThis.canvas?.dimensions?.size ?? 100;
const STRIP = Object.freeze({ left: 6, top: 0 });
const FLOORS = Object.freeze(["sand", "snow", "dirt", "wood", "water", "ice", "mud", "stone", "grass"]);
const DEEP = Object.freeze({ left: 24, top: 0, w: 6, h: 4 });
const STEPS_AT = Object.freeze({ left: 9, top: 12, w: 4, h: 4 });
const START = Object.freeze([4, 1]);
// Where the marks land (the show's two side by side, a reaction's on one spot), the heard steps fall, and the old
// trails run ([hours ago, row], from square 1 to 8 of the row).
const SCORCH = Object.freeze([6, 5]), FROST = Object.freeze([9, 5]), REACT = SCORCH;
const HEARD = Object.freeze([[3, 5], [4, 4], [5, 5]]);
const TRAILS = Object.freeze([[1, 8], [8, 9], [18, 10]]);
// The show and setup steps' views (a square and a zoom): the floors and the marks. Option steps frame their own focus.
const VIEW = Object.freeze({ floors: [14.5, 2, 0.55], marks: [7.5, 4, 0.8] });

// A rectangle of squares (col, row its top left; w by h), in scene pixels.
function area(col, row, w, h) {
  const a = spot(col, row), half = SIZE() / 2;
  return { type: "rectangle", x: a.x - half, y: a.y - half, width: w * SIZE(), height: h * SIZE() };
}
const floorSquare = (kind) => [STRIP.left + 2 * FLOORS.indexOf(kind), STRIP.top];
// What each option step's demo plays on, in scene pixels, for the camera (optionFor's `focus`: framed with the practice
// tokens beside the settings window, or alone when that would be too small, tour-kit fieldFrame). Seen live: the camera
// stayed on the whole field beside the window, so Aria walked round a floor under the window or the calendar at 35 px,
// the pond was half under the window, and the spells' marks played where nobody looked.
const FOCUS = Object.freeze({
  // The show's two marks, a reaction's spot and the heard steps beside them.
  marks: () => area(2, 3, 9, 4),
  floor: (kind) => () => area(...floorSquare(kind), 2, 2),
  pond: () => area(DEEP.left, DEEP.top, DEEP.w, DEEP.h),
  trails: () => area(1, 8, 8, 3),
  steps: () => area(STEPS_AT.left, STEPS_AT.top, STEPS_AT.w, STEPS_AT.h),
});
// Most movement demos walk, fly or burrow on the dirt.
const DIRT = FOCUS.floor("dirt");
// The camera on `focus` in the open map (beside the settings window while it shows, the whole width while a demo holds
// it hidden), for a show or setup step.
const lookOn = (ctx, focus) => fieldBeside(ctx, settingsEdge(), { focus });
const floorFlags = (kind) => (kind === "water" ? kindFlags("water") : { ...kindFlags("ground"), floor: kind });
// The steps region: grass with its own list of steps, on the bloodied one; the demo moves it on to burnt (its own
// "Burnt" step, else ash, else the first look that burns).
const GRASS_STEPS = defaultSteps("grass");
const BLOOD = Math.max(0, GRASS_STEPS.findIndex((s) => s.look === "blood"));
const lookAt = (test) => GRASS_STEPS.findIndex(test);
const BURNT = [lookAt((s) => s.look === "burnt"), lookAt((s) => s.look === "ash"), lookAt((s) => s.look.includes("burn")), 0].find((i) => i >= 0);
const first = (docs) => [].concat(docs ?? [])[0] ?? null;

// The floors, the pond and the steps region, each made once by its key (Back and Replay find them again).
async function field(ctx) {
  for (const kind of FLOORS) {
    const [col, row] = floorSquare(kind);
    await safe(`the ${kind}`, () => piece(ctx, "Region", `floor-${kind}`, [{ name: `Practice ${kind}`, shapes: [area(col, row, 2, 2)], flags: { [ID]: floorFlags(kind) } }]));
  }
  await safe("the deep pond", () => piece(ctx, "Region", "deep", [{ name: "Practice deep pond", shapes: [area(DEEP.left, DEEP.top, DEEP.w, DEEP.h)], flags: { [ID]: { ...kindFlags("water"), ...waterKindFlags({}, "still"), waterDepth: "deep" } } }]));
  const steps = first(await safe("the steps region", () => piece(ctx, "Region", "steps", [{ name: "Practice steps", shapes: [area(STEPS_AT.left, STEPS_AT.top, STEPS_AT.w, STEPS_AT.h)], flags: { [ID]: { ...kindFlags("ground"), floor: "grass", steps: GRASS_STEPS, step: BLOOD } } }])));
  return { steps };
}

// ---- Aria's moves. `walk` puts her centre on a square by a real move of her practice token (the movement effects follow
// it), with a movement action and elevation, then a look; `place` sets her there at once, with no walk across the floors
// between. Only ctx.scene's own token is ever moved.
const aria = (ctx) => practiceToken(ctx, "Aria");
const brute = (ctx) => practiceToken(ctx, "Brute");
async function walk(hand, ctx, token, [col, row], { action = "walk", elevation = 0, ms = 900, place = false, hidden } = {}) {
  if (!token || !onPractice(ctx)) return hand.pause(place ? 150 : ms);
  const p = spot(col, row), half = SIZE() / 2;
  const change = { x: p.x - half, y: p.y - half, movementAction: action, elevation, ...(hidden === undefined ? {} : { hidden }) };
  await safe("Aria's move", () => token.update(change, place ? { animate: false } : {}));
  await hand.pause(place ? 150 : ms);
}
// Round a floor: set on its top left square, then along its top, down and back along its bottom.
async function round(hand, ctx, kind, opts = {}) {
  const [c, r] = floorSquare(kind), t = aria(ctx);
  await walk(hand, ctx, t, [c, r], { ...opts, place: true });
  for (const square of [[c + 1, r], [c + 1, r + 1], [c, r + 1]]) await walk(hand, ctx, t, square, opts);
}
// From one floor onto the next: along the first's top, then the second's top and down it.
async function across(hand, ctx, from, to, opts = {}) {
  const [a, r] = floorSquare(from), [b] = floorSquare(to), t = aria(ctx);
  await walk(hand, ctx, t, [a, r], { ...opts, place: true });
  for (const square of [[a + 1, r], [b, r], [b + 1, r], [b + 1, r + 1]]) await walk(hand, ctx, t, square, opts);
}
// A swim across the deep pond at `elevation` (0 on the surface, below it under the water).
async function swim(hand, ctx, elevation = 0) {
  const t = aria(ctx), opts = { action: "swim", elevation, ms: 1100 };
  await walk(hand, ctx, t, [DEEP.left + 1, DEEP.top + 1], { ...opts, place: true });
  for (const square of [[DEEP.left + 4, DEEP.top + 2], [DEEP.left + 1, DEEP.top + 2]]) await walk(hand, ctx, t, square, opts);
}
// In the pond under the surface, still.
const under = (hand, ctx) => walk(hand, ctx, aria(ctx), [DEEP.left + 2, DEEP.top + 1], { action: "swim", elevation: -5, place: true });
// Out of the pond: swimming west to a square of the floors (the swimmer comes out there).
async function swimOut(hand, ctx, kind) {
  const t = aria(ctx), [c, r] = floorSquare(kind);
  await walk(hand, ctx, t, [DEEP.left + 2, DEEP.top + 1], { action: "swim", place: true });
  await walk(hand, ctx, t, [c + 1, r + 1], { action: "swim", ms: 1800 });
  await hand.pause(1200);
}
// Down into the dirt, along under it, and up again. The play is noted (dug): the holes a burrow leaves are the
// engine's own, kept on this screen or with the scene, and the next stage takes them away.
const dug = new WeakSet();
async function burrow(hand, ctx) {
  const [c, r] = floorSquare("dirt"), t = aria(ctx);
  dug.add(ctx);
  await walk(hand, ctx, t, [c, r], { place: true });
  await walk(hand, ctx, t, [c, r], { action: "burrow", elevation: -5, ms: 900 });
  await walk(hand, ctx, t, [c + 1, r + 1], { action: "burrow", elevation: -5, ms: 1200 });
  await walk(hand, ctx, t, [c + 1, r + 1], { action: "walk", elevation: 0, ms: 1400 });
}
// Up off the dirt, across it in the air, and down again.
async function fly(hand, ctx) {
  const [c, r] = floorSquare("dirt"), t = aria(ctx);
  await walk(hand, ctx, t, [c, r], { place: true });
  await walk(hand, ctx, t, [c, r], { action: "fly", elevation: 20, ms: 1200 });
  await walk(hand, ctx, t, [c + 1, r + 1], { action: "fly", elevation: 20, ms: 1000 });
  await walk(hand, ctx, t, [c + 1, r + 1], { action: "fly", elevation: 0, ms: 1400 });
}
// Aria hidden while `fn` plays, shown again however it ends while the run is current.
async function unseen(ctx, mine, fn) {
  try { await fn(); } finally { if (mine() && aria(ctx)?.hidden) await safe("Aria shown again", () => aria(ctx).update({ hidden: false })); }
}

// ---- Animater's debug api: it draws on the scene on screen, so only while that is the practice scene
function debug(ctx, what, fn) {
  if (!onPractice(ctx)) return undefined;
  try { return fn(api()?.debug ?? {}); } catch (error) { kit.quiet(what, error); return undefined; }
}
const mark = (ctx, [col, row], element, radius = 150) => debug(ctx, `a ${element} mark`, (d) => d.landMark?.(spot(col, row), element, radius));
async function heard(hand, ctx, opts = {}) {
  for (const [col, row] of HEARD) {
    const p = spot(col, row);
    debug(ctx, "a heard step", (d) => d.heardStepHere?.(p.x, p.y, opts));
    await hand.pause(400);
  }
  await hand.pause(1200);
}

// ---- the practice scene's own switches: its weather (Weather on the ground reads the scene's, not the tour clock's)
// and its old tracks
async function sceneFlags(ctx, change) {
  if (Object.keys(change).length && onPractice(ctx)) await safe("the scene's own switches", () => ctx.scene.update(change));
}
async function sceneBack(ctx) {
  const change = {};
  if (ctx.scene?.weather) change.weather = "";
  const tracks = ctx.scene?.flags?.[ID]?.oldTracks;
  if (tracks !== undefined && tracks !== "off") change[`flags.${ID}.oldTracks`] = "off";
  if (ctx.scene?.flags?.[ID]?.floorCover) change[`flags.${ID}.floorCover`] = "";
  await sceneFlags(ctx, change);
}
// The three trails, an hour, eight hours and eighteen old by the game's clock, all on mud.
function trails() {
  const now = globalThis.game?.time?.worldTime ?? 0;
  return TRAILS.flatMap(([hours, row]) => stepsAlong(spot(1, row), spot(8, row), { grid: 100, worldTime: now - hours * 3600, floorAt: () => "mud" }).steps);
}

// ---- the Tidy up palette (a DialogV2 found by its title)
const TIDY = "Tidy up (Animater)";
const titled = (title) => [...(globalThis.foundry?.applications?.instances?.values?.() ?? [])].filter((a) => a?.options?.window?.title === title && a.rendered);
async function shutDialogs() { for (const app of titled(TIDY)) { try { await app.close?.(); } catch { /* closed */ } } }
// The plays that opened the palette themselves: a closer went to the runner before the press.
const asked = new WeakSet();
// Its Clear ground marks pressed, only on the practice scene while the run is current, and never over a palette the GM
// has open themselves; the palette put away however the step ends, while the run is current.
async function tidyClear(hand, ctx, mine) {
  if (!onPractice(ctx) || (!asked.has(ctx) && titled(TIDY).length)) return;
  await animaterControls(hand, "animaterTidy");
  if (!onPractice(ctx) || !here(tool("animaterTidy"))) return;
  if (!asked.has(ctx)) { asked.add(ctx); ctx.track?.({ close: shutDialogs }); }
  try {
    await hand.click(tool("animaterTidy"));
    const root = await dialogOpen(hand, ctx, TIDY);
    if (!root) return;
    await hand.pause(800);
    const clear = `${root} button[data-action="toolClearGroundMarks"]`;
    if (!(await waitFor(hand, clear, 10)) || !onPractice(ctx) || !mine()) return;
    await hand.click(clear);
    await hand.pause(1500);
  } finally { if (mine()) await shutDialogs(); }
}

// Brute selected for GM perceives movement: the plays that did, released by the next stage if a cut step left him.
const selected = new WeakSet();

// Every step starts a new turn: no palette or selection a cut step left (its finally runs late and no longer counts as
// current), no workspace a step before left open, then, on the practice scene, Full quality and the screen switches the
// show and setup need (ground marks and movement effects on this screen, movement effects for everyone) through the
// layer, the floor clean (tour-kit cleanFloor: the marks and prints left on this screen, and any blood), the burrow holes
// an earlier step dug taken away (seen live: a hole from the burrowing steps sat in the heard footsteps steps), the
// pieces made or found, the steps region on its blood step, the scene dry and without old tracks, Aria on her start
// (walking, on the ground, shown), a quiet summer afternoon and the camera on `view` (none for an option step: its focus
// frames it). False off the practice scene.
async function stage(hand, ctx, view = VIEW.floors) {
  kit.begin(ctx);
  if (asked.has(ctx)) await shutDialogs();
  if (selected.has(ctx)) { selected.delete(ctx); releaseAll(); }
  await kit.windowsBack(ctx);
  if (!onPractice(ctx)) return false;
  await fullQuality(ctx);
  for (const key of ["groundMarksLocal", "movementFeelLocal", "movementFeel"]) await ensure(ctx, key);
  // This screen only (everyone: false sends nothing), and only while it shows the practice scene.
  if (onPractice(ctx)) await cleanFloor(ctx);
  // The rubble clear takes the burrow holes (main.mjs clearRubble): the scene on screen, so only on the practice scene.
  if (onPractice(ctx) && (dug.has(ctx) || ctx.scene?.flags?.[ID]?.burrowHoles !== undefined)) {
    dug.delete(ctx);
    try { await api()?.debug?.clearRubble?.(); } catch (error) { kit.quiet("the burrow holes cleared", error); }
  }
  const { steps } = await field(ctx);
  if (steps && steps.flags?.[ID]?.step !== BLOOD) await safe("the steps region", () => steps.update({ [`flags.${ID}.step`]: BLOOD, [`flags.${ID}.stepAt`]: null }));
  await sceneBack(ctx);
  const t = aria(ctx), p = spot(...START), half = SIZE() / 2;
  const want = { x: p.x - half, y: p.y - half, movementAction: "walk", elevation: 0, hidden: false };
  if (t && Object.entries(want).some(([k, v]) => (t[k] ?? (k === "elevation" ? 0 : undefined)) !== v)) await safe("Aria on her start", () => t.update(want, { animate: false }));
  ctx.clock({ hour: 13, season: "summer", weather: null, ground: { wet: 0, snow: 0 } });
  if (view) await frame(ctx, ...view);
  return true;
}
// A show or setup step: staged, then `look(hand, ctx, mine)`. Off the practice scene the caption still gets its moment.
const step = (kind, say, look, view) => ({ kind, say,
  show: async (hand, ctx) => {
    if (!(await stage(hand, ctx, view))) return hand.pause(2500);
    await look(hand, ctx, kit.mine(ctx));
  } });
// An option step on the Ground & tracks tab: staged, the screen switch on, the camera on its `focus` (FOCUS: what the
// demo plays on, framed beside the settings window by optionStep, after the stage), then the demo on the field with every
// window over it hidden, the settings window too (onField: it comes back for each press on a row). Off the practice
// scene the caption still gets its moment.
const option = optionFor({ tab: "ground", locals: LOCAL, stage: (hand, ctx) => stage(hand, ctx, null) });
const opt = (row, field, demo, more = {}) => option(row, field, async (hand, ctx) => {
  if (!onPractice(ctx)) return hand.pause(2500);
  await onField(() => demo(hand, ctx, kit.mine(ctx)));
}, more);
// A switch on with a look (`on()`), off with another (`off()`), then back on unless it was off to start with.
const onThenOff = (hand, ctx, key, on, off) => keeping(ctx, key, async (was) => {
  await setting(hand, ctx, key, true);
  await on();
  await setting(hand, ctx, key, false);
  await off();
  if (was !== false) await setting(hand, ctx, key, true);
});

// ---- the chapter
const SHOW = [
  step("show", "A fire spell scorches the floor, frost lands beside it, and footprints cross the mud.", (hand, ctx) => onField(async () => {
    mark(ctx, SCORCH, "fire");
    await hand.pause(900);
    mark(ctx, FROST, "cold");
    await hand.pause(1500);
    // Close on the mud, so the prints crossing it can be seen (at the whole strip's zoom they were a few specks).
    await lookOn(ctx, FOCUS.floor("mud")());
    await round(hand, ctx, "mud");
  }), VIEW.marks),
];

const SETUP = [
  step("setup", "<b>Tidy up → Clear ground marks</b> wipes them all; marks also fade by themselves, and it has a key of its own.", async (hand, ctx, mine) => {
    await showTools(ctx, ["toolClearGroundMarks"]);
    await onField(async () => {
      mark(ctx, SCORCH, "fire");
      await hand.pause(500);
      mark(ctx, FROST, "cold");
      await hand.pause(1200);
    });
    await tidyClear(hand, ctx, mine);
  }, VIEW.marks),
];

// The footprint lifetime of each floor, in the window's order: the setting, and the floor it is for.
const footprints = ["sand", "mud", "snow", "dirt", "grass", "stone", "wood", "water", "ice"].map((kind) => [`movementFootprint${kind[0].toUpperCase()}${kind.slice(1)}Seconds`, kind]);

// One step per claimed row of the Ground & tracks tab and per extra, in the window's order.
const OPTIONS = [
  // A mark asked for through the debug api lands whatever the world switch says: so off, nothing is landed (a spell
  // would leave nothing); on, a scorch lands.
  opt("groundMarks", null, (hand, ctx) => offOn(hand, ctx, "groundMarks", async (on) => {
    if (on) mark(ctx, SCORCH, "fire");
    await hand.pause(on ? 2200 : 1800);
  }), { focus: FOCUS.marks }),
  // Minutes can't be shown in seconds: the setting is changed beside a fresh mark.
  opt("groundMarks", "groundMarkMinutes", async (hand, ctx) => {
    mark(ctx, SCORCH, "fire");
    await values(hand, ctx, "groundMarkMinutes", [1, 60]);
  }, { focus: FOCUS.marks, explainOnly: true }),
  // Off: fire, then frost on the same spot, and nothing happens; on, the same hisses out in smoke.
  opt("elementReactions", null, (hand, ctx) => offOn(hand, ctx, "elementReactions", async () => {
    mark(ctx, REACT, "fire");
    await hand.pause(900);
    mark(ctx, REACT, "cold");
    await hand.pause(1600);
  }), { focus: FOCUS.marks }),
  // Frost on the grass is ice underfoot: icy prints across it; off, the grass's own prints back.
  opt("marksChangeFloor", null, (hand, ctx) => {
    const [c, r] = floorSquare("grass");
    return onThenOff(hand, ctx, "marksChangeFloor", async () => {
      mark(ctx, [c + 0.5, r + 0.5], "cold");
      await hand.pause(800);
      await round(hand, ctx, "grass");
    }, () => round(hand, ctx, "grass"));
  }, { focus: FOCUS.floor("grass") }),
  // First where a scene's floor is set (the caption's "Set each scene's floor in its configuration"): Scene
  // configuration → Animater → Floor, pointed at, closed unsaved.
  opt("movementFeel", null, async (hand, ctx, mine) => {
    await showField(hand, ctx, ctx.scene, { control: [`[data-scene-row="floor"] select`, `[data-scene-row="floor"]`], mine });
    await onThenOff(hand, ctx, "movementFeel", () => round(hand, ctx, "dirt"), () => round(hand, ctx, "dirt"));
  }, { focus: DIRT }),
  opt("movementFeel", "stepKickAmount", (hand, ctx) => each(hand, ctx, "stepKickAmount", [0, 1.5], () => round(hand, ctx, "dirt")), { focus: DIRT }),
  opt("movementFeel", "trackedPrints", (hand, ctx) => offOn(hand, ctx, "trackedPrints", () => across(hand, ctx, "mud", "stone")), { focus: () => [FOCUS.floor("mud")(), FOCUS.floor("stone")()] }),
  // Rain on the practice scene itself (what the setting reads) and in the sky; dry again however it ends.
  opt("movementFeel", "weatherOnGround", async (hand, ctx, mine) => {
    try {
      await sceneFlags(ctx, { weather: "rain" });
      ctx.clock({ weather: RAIN });
      await offOn(hand, ctx, "weatherOnGround", () => round(hand, ctx, "dirt"));
    } finally {
      // After a Stop the clock refuses (and the tour drops it anyway).
      if (mine()) { await sceneBack(ctx); try { ctx.clock({ weather: null }); } catch { /* stopped */ } }
    }
  }, { focus: DIRT }),
  opt("movementFeel", "walkedPathHighlight", (hand, ctx) => each(hand, ctx, "walkedPathHighlight", ["hide", "off", "fade"], () => round(hand, ctx, "dirt")), { focus: DIRT }),
  opt("movementFeel", "flightDust", (hand, ctx) => offOn(hand, ctx, "flightDust", () => fly(hand, ctx)), { focus: DIRT }),
  // Stealth is a matter of who perceives what: the GM sees everything, so it is shown on a hidden walk, not proven.
  opt("movementFeel", "movementStealth", (hand, ctx, mine) => unseen(ctx, mine, () => offOn(hand, ctx, "movementStealth", () => round(hand, ctx, "dirt", { hidden: true }))), { focus: DIRT, explainOnly: true }),
  ...footprints.map(([key, kind]) => opt("movementFeel", key, (hand, ctx) => each(hand, ctx, key, [2, 0], async () => {
    await round(hand, ctx, kind);
    await hand.pause(2500);
  }), { focus: FOCUS.floor(kind) })),
  opt("movementFeel", "swimWakeSeconds", (hand, ctx) => each(hand, ctx, "swimWakeSeconds", [0.5, 0], async () => { await swim(hand, ctx, 0); await swim(hand, ctx, -5); }), { focus: FOCUS.pond }),
  opt("movementFeel", "underwaterBubbleSeconds", (hand, ctx) => each(hand, ctx, "underwaterBubbleSeconds", [0.5, 0], async () => { await swim(hand, ctx, 0); await swim(hand, ctx, -5); }), { focus: FOCUS.pond }),
  opt("movementFeel", "underwaterLooks", async (hand, ctx) => {
    await under(hand, ctx);
    await offOn(hand, ctx, "underwaterLooks", () => hand.pause(1800));
  }, { focus: FOCUS.pond }),
  opt("movementFeel", "underwaterOpacity", async (hand, ctx) => {
    await under(hand, ctx);
    await each(hand, ctx, "underwaterOpacity", [0.1, 0.8], () => hand.pause(1800));
  }, { focus: FOCUS.pond }),
  opt("movementFeel", "swimOutOnLand", (hand, ctx) => offOn(hand, ctx, "swimOutOnLand", () => swimOut(hand, ctx, "grass")), { focus: () => [FOCUS.pond(), FOCUS.floor("grass")()] }),
  opt("movementFeel", "dripAfterSwimming", (hand, ctx) => offOn(hand, ctx, "dripAfterSwimming", () => swimOut(hand, ctx, "stone")), { focus: () => [FOCUS.pond(), FOCUS.floor("stone")()] }),
  opt("movementFeel", "burrowTrailSeconds", (hand, ctx) => each(hand, ctx, "burrowTrailSeconds", [1, 0], () => burrow(hand, ctx)), { focus: DIRT }),
  // 0 hides every path under the floor; at the usual -10 a burrow 5 down still shows.
  opt("movementFeel", "burrowTrailDepth", (hand, ctx) => each(hand, ctx, "burrowTrailDepth", [0, -10], () => burrow(hand, ctx)), { focus: DIRT }),
  opt("movementFeel", "burrowHoles", (hand, ctx) => offOn(hand, ctx, "burrowHoles", () => burrow(hand, ctx)), { focus: DIRT }),
  // The caption's Clear rubble button in the Animater controls: shown (through the layer), its Tidy up group pointed at,
  // nothing pressed.
  opt("movementFeel", "burrowHolesStay", async (hand, ctx) => {
    await showTools(ctx, ["toolClearRubble"]);
    await animaterControls(hand, "animaterTidy");
    if (await point(hand, tool("animaterTidy"))) await hand.pause(900);
    await offOn(hand, ctx, "burrowHolesStay", () => burrow(hand, ctx));
  }, { focus: DIRT }),
  opt("movementFeel", "burrowSink", (hand, ctx) => offOn(hand, ctx, "burrowSink", () => burrow(hand, ctx)), { focus: DIRT }),
  // Brute selected and Aria hidden: as Brute, her walk gives nothing away; perceiving everything, it shows.
  opt("movementGmPerception", null, async (hand, ctx, mine) => {
    selected.add(ctx);
    try {
      selectOnly(brute(ctx));
      await unseen(ctx, mine, () => each(hand, ctx, "movementGmPerception", ["token", "all"], () => round(hand, ctx, "dirt", { hidden: true })));
    } finally { if (mine()) { selected.delete(ctx); releaseAll(); } }
  }, { focus: DIRT }),
  // Sneaking is a system's own action, which the tour does not take.
  opt("quietSneaking", null, (hand, ctx) => offAndOn(hand, ctx, "quietSneaking"), { explainOnly: true }),
  // Three heard steps, then off (they go) and on with three more.
  opt("heardSteps", null, async (hand, ctx) => {
    await heard(hand, ctx);
    await offOn(hand, ctx, "heardSteps", async (on) => { if (on) await heard(hand, ctx); else await hand.pause(1500); });
  }, { focus: FOCUS.marks }),
  opt("heardSteps", "heardStepsPlace", (hand, ctx) => each(hand, ctx, "heardStepsPlace", ["vague", "exact"], (value) => heard(hand, ctx, { vague: value === "vague" })), { focus: FOCUS.marks }),
  // Three trails written to the practice scene for the GM's eyes, off and on, then the scene's old tracks off again.
  opt("oldTracks", null, async (hand, ctx, mine) => {
    try {
      await sceneFlags(ctx, { [`flags.${ID}.oldTracks`]: "gm", [`flags.${ID}.oldTrackHours`]: 24, [`flags.${ID}.tracks`]: trails() });
      // Where a scene asks for them (the caption's Scene configuration → Animater → Old tracks), now that this one does.
      await showField(hand, ctx, ctx.scene, { control: `select[name="flags.${ID}.oldTracks"]`, mine });
      await hand.pause(1500);
      await offAndOn(hand, ctx, "oldTracks");
    } finally { if (mine()) await sceneFlags(ctx, { [`flags.${ID}.oldTracks`]: "off" }); }
  }, { focus: FOCUS.trails }),
  // Where a scene asks for it (the caption's Scene configuration → Animater → Floor cover), pointed at, then the practice
  // floors covered: Aria walks a round through the grass, which parts round her, off and on; the scene bare again after.
  opt("floorCover", null, async (hand, ctx, mine) => {
    try {
      await showField(hand, ctx, ctx.scene, { control: [`[data-scene-row="floorCover"] select`, `[data-scene-row="floorCover"]`], mine });
      await sceneFlags(ctx, { [`flags.${ID}.floorCover`]: "on" });
      await offOn(hand, ctx, "floorCover", () => round(hand, ctx, "grass"));
    } finally { if (mine()) await sceneBack(ctx); }
  }, { focus: FOCUS.floor("grass") }),
  // The region bloodied, then burnt, then the switch off and on.
  // First where the GM moves it (the caption's "its panel's Steps"): the steps region's panel, its Steps section, the
  // step it is on pointed at.
  opt("regionSteps", null, async (hand, ctx) => {
    const steps = [...(ctx.scene?.regions ?? [])].find((r) => r?.flags?.[ID]?.tourPiece === "steps") ?? null;
    // The camera on the region beside where its panel docks (showMarking's `at`), not under the panel.
    const box = FOCUS.steps(), at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await showMarking(hand, ctx, steps, { section: "steps", control: [".an-rp-steps button.an-rp-on", ".an-rp-steps"], at, mine: kit.mine(ctx) });
    await hand.pause(1800);
    if (steps && onPractice(ctx)) await safe("the steps region burnt", () => steps.update({ [`flags.${ID}.step`]: BURNT, [`flags.${ID}.stepAt`]: null }));
    await hand.pause(2500);
    await offAndOn(hand, ctx, "regionSteps");
  }, { focus: FOCUS.steps }),
];

export const GROUND_MARKS_STEPS = Object.freeze([...SHOW, ...SETUP, ...OPTIONS].map((s) => Object.freeze(s)));
