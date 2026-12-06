// Chapter 24 of the welcome tour's The map, Build a whole map. The Build a map button in the Animater controls opens a
// dialog (shell/map-builder.mjs) that asks what to build, how wooded and a seed, then lays a whole map out on the scene
// on screen: ground, roads, water, buildings with doors, windows and roofs. The show builds a village on the empty
// practice field; the setup steps take the dialog through its choices, the nine kinds, the seed, the GM's own pictures
// and Clear.
//
// The chapter builds with a builder of its own (createMapBuilder), always on the practice scene and only while this
// screen shows it: its walls, regions, lights and the scene's roofs and builtMap flag go with the practice scene when the
// tour ends. The dialog is opened from its button only on the practice scene (it builds on the scene it was opened on),
// and only when the GM has no Build a map window of their own open (it would open a second beside it). A closer goes to
// the runner once per play before the press (the dialog comes a moment later, and left open after a Stop it could build
// on whatever scene the GM looks at next), the dialog itself when it comes, and each step closes it in its finally while
// the run is current. Build is pressed only while the dialog has no dress fieldset: with the GM's own pictures on it, a
// Build remembers their dress choices in a user flag (buildDress), so the chapter closes the dialog and builds the same
// map with its own builder instead. The two switches the button needs are turned on through ctx.set (the layer gives the
// GM's back when the tour ends).
import { here, waitFor, point, tool, animaterControls, showTools, frame, onPractice, dialogOpen } from "./tour-kit.mjs";
import { demoKit, clickIf, chooseIf, onField } from "./tour-demo.mjs";
import { createMapBuilder } from "../shell/map-builder.mjs";
import { MAP_PRESET_IDS } from "../engines/mapbuild/map-presets.mjs";
import { builtOf } from "../engines/mapbuild/map-plan.mjs";

// The chapter's turns and warnings (tour-demo.mjs).
const kit = demoKit("Build a map");
const { safe } = kit;

// ---- the dialog (shell/map-builder.mjs open(): a DialogV2.wait found by its title)
const TITLE = "Build a map (Animater)";
const BUTTON = "animaterBuildMap";
const PRESET = (root) => `${root} select[name="preset"]`;
const TREES = (root) => `${root} select[name="trees"]`;
const SEED = (root) => `${root} input[name="seed"]`;
const ACT = (root, action) => `${root} button[data-action="${action}"]`;
// The dress fieldset, there only when the GM has pictures of their own ("Yours" rows on the Map painting bar).
const DRESS = '[name="dress-much"]';
const dressed = (root) => !!(here(DRESS) || here(`${root} ${DRESS}`));

const builders = () => [...(globalThis.foundry?.applications?.instances?.values?.() ?? [])].filter((a) => a?.options?.window?.title === TITLE && a.rendered);
async function shutBuilders() {
  for (const app of builders()) { try { await app.close?.(); } catch { /* closed */ } }
}
// The plays that pressed the button with no Build a map window open: from then on the one on screen is theirs. A play
// that found the GM's own open never presses it, and never closes it.
const pressed = new WeakSet();
const shutOurs = (ctx) => (pressed.has(ctx) ? shutBuilders() : undefined);

// The dialog opened from its button, on the practice scene: its root selector, else null (off the practice scene, the
// GM's own window open, the button or the dialog never came).
async function openBuilder(hand, ctx) {
  if (!onPractice(ctx)) return null;
  if (builders().length && !pressed.has(ctx)) return null;
  await showTools(ctx, ["mapMaking", "toolDecorate"]);
  await animaterControls(hand, BUTTON);
  if (!onPractice(ctx) || !here(tool(BUTTON))) return null;
  // Handed to the runner before the press: the dialog comes a moment later, and a Stop in between throws out of the wait.
  if (!pressed.has(ctx)) {
    pressed.add(ctx);
    ctx.track?.({ close: shutBuilders });
  }
  if (!(await clickIf(hand, tool(BUTTON)))) return null;
  const root = await dialogOpen(hand, ctx, TITLE);
  if (!root || !(await waitFor(hand, PRESET(root), 20))) return null;
  aside();
  return root;
}
// The dialog moved to the right of the screen, under the top bar: it opens in the middle, over the map it builds (seen
// live: the village hidden while the choices changed).
function aside() {
  const w = globalThis.innerWidth ?? 1600;
  for (const app of builders()) {
    try { app.setPosition?.({ left: Math.max(0, w - (app.position?.width || 480) - 20), top: 60 }); } catch { /* where it is */ }
  }
}

// ---- the chapter's own builder, on the practice scene only
const builder = createMapBuilder({ notify: () => {} });
// A map built on the practice scene while this screen shows it and the run is current (a late run cut by Back or Replay
// builds nothing over the new one).
async function builtHere(ctx, choices, mine = () => true) {
  if (!onPractice(ctx) || !mine()) return null;
  return safe("the built map", () => builder.build(choices, ctx.scene));
}
// Whether the practice scene holds anything the builder made (the dialog shows Clear only then).
const anyBuilt = (ctx) => {
  const s = ctx.scene, all = (c) => c?.contents ?? [...(c ?? [])];
  const found = builtOf({ regions: all(s?.regions), walls: all(s?.walls), lights: all(s?.lights) });
  return found.regions.length + found.walls.length + found.lights.length > 0;
};

// Every step starts a new turn: no dialog of this play left open (a step cut by Next or Back closes its own only while
// it is current, and by then this run is). True on the practice scene.
async function stage(ctx) {
  kit.begin(ctx);
  await shutOurs(ctx);
  return onPractice(ctx);
}
// A step: staged, `look` played, the dialog closed however it ends, while the run is current. Off the practice scene the
// caption still gets its moment.
const step = (kind, say, look) => ({ kind, say,
  show: async (hand, ctx) => {
    if (!(await stage(ctx))) return hand.pause(2500);
    const mine = kit.mine(ctx);
    try { await look(hand, ctx, mine); } finally { if (mine()) await shutOurs(ctx); }
  } });
// A built map looked at on the field, the GM's windows out of the way.
const onMap = (hand, ms) => onField(() => hand.pause(ms));

// ---- the chapter
const VILLAGE = Object.freeze({ preset: "village", seed: 4242, trees: "usual" });
const INN = Object.freeze({ preset: "inn", seed: 1234, trees: "thick" });

// The show starts on the empty field (what an earlier run built cleared first), so the village is seen coming.
const SHOW = [
  step("show", "A whole village laid out on the empty field at once.", async (hand, ctx, mine) => {
    await frame(ctx, 15, 9, 0.45);
    if (anyBuilt(ctx) && onPractice(ctx) && mine()) await safe("clearing the built map", () => builder.clear(ctx.scene));
    await onMap(hand, 900);
    await builtHere(ctx, VILLAGE, mine);
    await onMap(hand, 2500);
  }),
];

const SETUP = [
  step("setup", "<b>Build a map</b> asks what to build, how wooded, and a seed.", async (hand, ctx, mine) => {
    await frame(ctx, 15, 9, 0.45);
    const root = await openBuilder(hand, ctx);
    let built = false;
    if (root) {
      // The map framed again in the open stretch left of the dialog (aside), so the built map shows beside it.
      await frame(ctx, 15, 9, 0.4);
      await chooseIf(hand, PRESET(root), INN.preset);
      await chooseIf(hand, TREES(root), INN.trees);
      if (here(SEED(root))) await hand.type(SEED(root), String(INN.seed));
      // Build only with no dress fieldset on the form (with it, Build writes the GM's buildDress flag), on the practice
      // scene, while the run is current.
      if (!dressed(root) && onPractice(ctx) && mine() && here(ACT(root, "build"))) {
        await hand.click(ACT(root, "build"));
        built = true;
      } else await clickIf(hand, ACT(root, "cancel"), 5);
    }
    if (!built) await builtHere(ctx, INN, mine);
    await onMap(hand, 2000);
  }),
  step("setup", "Nine kinds, from a village to a cave.", async (hand, ctx, mine) => {
    await frame(ctx, 15, 9, 0.45);
    await onField(async () => {
      for (const preset of MAP_PRESET_IDS) {
        await builtHere(ctx, { preset, seed: 77, trees: "usual" }, mine);
        await hand.pause(1300);
      }
    });
  }),
  step("setup", "The same seed builds the same map: here without trees, then thickly wooded.", async (hand, ctx, mine) => {
    await frame(ctx, 15, 9, 0.45);
    await onField(async () => {
      for (const trees of ["none", "thick"]) {
        await builtHere(ctx, { ...VILLAGE, trees }, mine);
        await hand.pause(1800);
      }
    });
  }),
  step("setup", "With pictures of your own on the bar, the builder can dress buildings in them.", async (hand, ctx) => {
    const root = await openBuilder(hand, ctx);
    if (!root) return hand.pause(2500);
    // Pointed at only: a Build with it would remember the choices in the GM's user flag. Without pictures of their own,
    // the line that says where to pick them.
    if (here(`${root} ${DRESS}`)) await point(hand, `${root} ${DRESS}`);
    else await point(hand, `${root} .animater-map-builder > p.hint`);
    await hand.pause(2200);
    await clickIf(hand, ACT(root, "cancel"), 5);
  }),
  step("setup", "Build again replaces only what was built; Clear takes it away and leaves your own work.", async (hand, ctx, mine) => {
    await frame(ctx, 15, 9, 0.45);
    // Something built to clear (Back or Replay may come here after a Clear).
    if (!anyBuilt(ctx)) await builtHere(ctx, VILLAGE, mine);
    const root = await openBuilder(hand, ctx);
    if (root && onPractice(ctx) && mine() && (await waitFor(hand, ACT(root, "clear"), 5))) await hand.click(ACT(root, "clear"));
    else if (root) await clickIf(hand, ACT(root, "cancel"), 5);
    else if (onPractice(ctx) && mine()) await safe("clearing the built map", () => builder.clear(ctx.scene));
    await onMap(hand, 1500);
  }),
];

export const BUILD_MAP_STEPS = Object.freeze([...SHOW, ...SETUP].map((s) => Object.freeze(s)));
