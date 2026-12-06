// Chapter 21 of the welcome tour's The map, Floor regions (experimental). The Floor regions button reads the level's
// painted map and proposes its water and floors as regions; then the window it opens (Colour and Smart, the floor to
// add, an area's floor and kind, Create), and the chapter's row and its extra, each live.
//
// The practice scene has no map picture of its own, and the tool only warns on a level without one: the chapter puts
// the module's practice map on the practice scene's level (assets/tour/practice-pond.webp, a grass field with one blue
// pond), once per chapter play and only when it differs. The practice scene is the chapter play's own and is deleted
// when the tour ends, so no real scene ever gets it. What the chapter writes stays on this screen: settings through
// ctx.set, the map and the region Create makes on the practice scene (each step clears that region again). The window
// is closed forced: an unforced close asks about unsaved areas, which would hold the tour's own close. Smart mode is
// pointed at only (it downloads a model after the GM agrees). Option steps carry no `say` (their caption is the
// setting's own).
import { here, waitFor, point, tool, animaterControls, showTool, onCanvas } from "./tour-kit.mjs";
import { demoKit, clickIf, chooseIf, ensure, onField } from "./tour-demo.mjs";
import { optionStep } from "./tour-options.mjs";

const TAB = "ground";
export const PRACTICE_MAP = "modules/animater/assets/tour/practice-pond.webp";
// The Floor regions button (main.mjs, Animater controls) and the window it opens (floor-regions-ui.mjs).
const FLOORS = "animaterFloorRegions";
const WINDOW = "animater-floors-detect";
const ROOT = `#${WINDOW}`;
const MODE = (value) => `${ROOT} input[data-select-mode-option][value="${value}"]`;
const TOGGLE = `${ROOT} [data-floor-toggle]`;
const ROW = `${ROOT} .an-floors-row[data-id]`;
const CREATE = `${ROOT} [data-create]`;
// What the window marks the regions it makes with (floor-detect.mjs GENERATED_MARK, and the older water tool's).
const MADE_BY_WINDOW = new Set(["floor-detect", "water-detect"]);
// The chapter's turns, warnings and setting demos (tour-demo.mjs).
const kit = demoKit("Floor regions");
const { safe, offOn } = kit;

const floorsApp = () => globalThis.foundry?.applications?.instances?.get?.(WINDOW) ?? null;
// The plays that pressed the button with no floors window open: from then on the floors window on screen is theirs (it
// may come late, after a Stop or Next cut the read short). A play that found the GM's own open never presses it.
const pressed = new WeakSet();
// Closed without its unsaved-areas question (it would wait on the GM, and the tour's own close with it).
async function shutFloors(app) {
  if (!app?.rendered) return;
  try { await app.close?.({ force: true }); } catch { /* closed */ }
}
const shutOurs = (ctx) => (pressed.has(ctx) ? shutFloors(floorsApp()) : undefined);
// Whether this screen shows the practice scene: the button reads the map of the scene on screen and Create writes there.
const onPractice = (ctx) => !!ctx.scene && globalThis.canvas?.scene?.id === ctx.scene.id;

// The practice map on the practice scene's own level, once (Back and Replay find it there already), then waited for on
// the canvas, which redraws with it. True once the canvas shows it.
async function practiceMap(hand, ctx) {
  const level = ctx.scene?.levels?.contents?.[0];
  if (!level || !onPractice(ctx)) return false;
  if (level.background?.src !== PRACTICE_MAP) await safe("the practice map", () => level.update({ "background.src": PRACTICE_MAP }));
  for (let i = 0; i < 50; i++) {
    const canvas = globalThis.canvas;
    if (canvas?.ready && canvas.scene?.id === ctx.scene.id && canvas.level?.background?.src === PRACTICE_MAP) return true;
    await hand.pause(100);
  }
  return false;
}
// The regions an earlier run's Create made on the practice scene, cleared (Replay shows the pond found afresh).
async function clearMade(ctx) {
  const scene = ctx.scene;
  const ids = [...(scene?.regions ?? [])].filter((r) => MADE_BY_WINDOW.has(r?.flags?.animater?.generated)).map((r) => r.id);
  if (ids.length) await safe("the regions made before", () => scene.deleteEmbeddedDocuments?.("Region", ids));
}

// Every step starts a new turn: no floors window of this play left open (a step cut by Next or Back closes its own only
// while it is current, and by then this run is), the practice map on the field, no region from an earlier Create.
// True once the canvas shows the practice map.
async function stage(hand, ctx) {
  kit.begin(ctx);
  await shutOurs(ctx);
  // A workspace a step before left open put away (the show and the setup go through no option step, which would).
  await kit.windowsBack(ctx);
  const ready = await practiceMap(hand, ctx);
  await clearMade(ctx);
  return ready;
}
// The button there for the show and the setup: the experimental switch on and a hidden button shown, through the layer
// (the GM's choice comes back when the tour ends).
async function buttonOn(ctx) {
  await ensure(ctx, "experimentalWaterRegions");
  await showTool(ctx, "toolDetectWater");
}
// The window opened from the button, on the practice scene, and handed to the runner as a forced close. Null when the
// button or the window never came, or when the GM has a floors window of their own open (the button would replace it).
async function openFloors(hand, ctx) {
  if (!onPractice(ctx)) return null;
  if (floorsApp()?.rendered && !pressed.has(ctx)) return null;
  await animaterControls(hand, FLOORS);
  if (!here(tool(FLOORS))) return null;
  // Handed to the runner before the press: the window comes only after the map is read, and a Stop during the read
  // throws out of the wait. The closer shuts whichever floors window is on screen when it runs (none was before).
  if (!pressed.has(ctx)) {
    pressed.add(ctx);
    ctx.track?.({ close: () => shutFloors(floorsApp()) });
  }
  // The hand shows the button the caption names before the press (point: scrolled out from under anything over the
  // controls, a calendar widget there, and the hand kept off it if it stays covered). Seen live, the button was pressed
  // with the hand left in the screen's corner, and the window simply came.
  await point(hand, tool(FLOORS));
  if (!(await clickIf(hand, tool(FLOORS)))) return null;
  // It reads the map first: a moment.
  const el = await waitFor(hand, ROOT, 60);
  return el && floorsApp() ? ROOT : null;
}
// Whether the open window reads the practice scene (Create writes on the scene it was opened on).
const readsPractice = (ctx) => floorsApp()?.detect?.scene?.id === ctx.scene?.id;

// ---- the chapter
const SHOW = [
  { kind: "show", say: "It reads the painted map and finds its water and floors.",
    show: async (hand, ctx) => {
      // Off the practice scene (or with no map there) the caption still gets its moment.
      if (!(await stage(hand, ctx))) return hand.pause(2500);
      await buttonOn(ctx);
      if (!(await openFloors(hand, ctx))) return;
      await hand.pause(2500);
    } },
];

const SETUP = [
  { kind: "setup", say: "Colour follows the colour you click, and Smart traces by shape after a one-time model download you agree to. Each area picks its floor and kind, and <b>Create</b> makes the regions.",
    show: async (hand, ctx) => {
      if (!(await stage(hand, ctx))) return hand.pause(3000);
      await buttonOn(ctx);
      const mine = kit.mine(ctx);
      try {
        if (!(await openFloors(hand, ctx))) return;
        // Colour, clicked only where it is already the choice: a click that changes it would change the GM's own pick.
        if (await waitFor(hand, MODE("colour"), 10)) {
          if (here(`${MODE("colour")}:checked`)) await hand.click(MODE("colour"));
          else await point(hand, MODE("colour"));
        }
        // Smart downloads a model after the GM agrees: pointed at only.
        await point(hand, MODE("smart"));
        await hand.pause(900);
        // The floor the next click adds: the menu opened, water shown, the menu shut again (a pick would be saved).
        if (await clickIf(hand, TOGGLE, 5)) {
          await hand.pause(500);
          await point(hand, `${ROOT} input[data-add-floor-option][value="water"]`);
          await hand.pause(700);
          await clickIf(hand, TOGGLE, 3);
        }
        await point(hand, `${ROOT} [data-auto-mark]`);
        // The pond, found by itself: its row selected (the inspector shows for the selected area), its floor and kind.
        const row = await waitFor(hand, ROW, 30);
        const id = row?.dataset?.id;
        if (!id) return;
        if (!here(`${ROOT} .an-floors-row.sel[data-id="${id}"]`)) await clickIf(hand, `${ROOT} .an-floors-row[data-id="${id}"] .an-row-name`, 5);
        if (await waitFor(hand, `${ROOT} select[data-floor="${id}"]`, 10)) await chooseIf(hand, `${ROOT} select[data-floor="${id}"]`, "water");
        await hand.pause(500);
        if (await waitFor(hand, `${ROOT} select[data-kind="${id}"]`, 10)) await chooseIf(hand, `${ROOT} select[data-kind="${id}"]`, "still");
        await hand.pause(800);
        // Create writes on the scene the window read: only the practice scene.
        if (readsPractice(ctx) && here(CREATE) && !here(`${CREATE}[disabled]`)) await hand.click(CREATE);
        else await point(hand, CREATE);
        await hand.pause(1200);
        // The new region on the field, with the window out of the way.
        await shutOurs(ctx);
        await onCanvas(() => hand.pause(2000));
      } finally { if (mine()) await shutOurs(ctx); }
    } },
];

// An option step: the Ground tab beside the field, the turn staged, then the switch off and on with the Animater
// controls open: the button comes and goes with it, and is pointed at while it shows. The controls draw again when
// either switch changes, so they are opened again for each look. The settings window is held hidden meanwhile (onField:
// it comes back for each press on its switch), so the controls and the map are clear while the button comes and goes.
const look = (hand) => async (lit) => {
  await animaterControls(hand, lit ? FLOORS : "animaterWeather");
  if (lit && here(tool(FLOORS))) await point(hand, tool(FLOORS));
  await hand.pause(lit ? 2000 : 1600);
};
const opt = (row, field, demo) => optionStep(TAB, row, field, (hand, ctx) => onField(() => demo(hand, ctx)), { stage });

const OPTIONS = [
  // The button needs its own screen's switch too: a GM who hid it still sees it come and go.
  opt("experimentalWaterRegions", null, async (hand, ctx) => {
    await showTool(ctx, "toolDetectWater");
    await offOn(hand, ctx, "experimentalWaterRegions", look(hand));
  }),
  // The world's switch is on for it (optionStep turns an extra's row on).
  opt("experimentalWaterRegions", "toolDetectWater", (hand, ctx) => offOn(hand, ctx, "toolDetectWater", look(hand))),
];

export const FLOOR_REGIONS_STEPS = Object.freeze([...SHOW, ...SETUP, ...OPTIONS].map((step) => Object.freeze(step)));
