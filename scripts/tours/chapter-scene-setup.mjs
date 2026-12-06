// Chapter 15 of the welcome tour's The map, Setting up a scene. The practice scene arrives again with an entrance of its
// own; then where a scene is set up (its sheet's Animater tab: the place and the arrival), how a journal's handouts
// reach the players (the header button's "How this arrives" dialog, previewed and cancelled), a wall painted as brick
// from its own configuration, and every row the chapter claims, each live.
//
// The arrival is main.mjs's own playArrival, replayed through tourDemo (shell/tour-demos.mjs), which plays only while a
// tour runs: switching scenes would be the only other way, and it would leave the practice scene. It is replayed only
// while this screen shows the practice scene. What the chapter writes stays on this screen: settings through ctx.set,
// the scene's arrival flag on the practice scene, one practice wall made once by its tag (piece), and one practice
// journal through ctx.doc (both deleted with the tour). The scene sheet and the wall configuration are closed without
// saving; the handout dialog is only ever previewed and cancelled, never saved. Option steps carry no `say` (their
// caption is the setting's own).
import { ID } from "../core/model.mjs";
import { read, here, waitFor, point, quietly, tool, animaterControls, piece, openSheet, trackDialog, appOf, showField, fieldBeside, settingsEdge, parking } from "./tour-kit.mjs";
import { demoKit, clickIf, chooseIf, ensure, onField } from "./tour-demo.mjs";
import { optionStep } from "./tour-options.mjs";
import { tourDemo } from "../shell/tour-demos.mjs";
import { PRACTICE_FLAG, PRACTICE_OWNER } from "../shell/cutscene-practice-scene.mjs";

const TAB = "scenes";
const FIELD = (key) => `[name="flags.${ID}.${key}"]`;
const WALL = Object.freeze([700, 600, 1400, 600]);
// The wall with a square of ground each side of it, for the camera (tour-kit focusBox: a rect in scene pixels).
const WALL_VIEW = Object.freeze({ x: WALL[0], y: WALL[1] - 100, width: WALL[2] - WALL[0], height: 200 });
const HANDOUT = "Practice handout";
// The handout dialog (main.mjs handoutAsk): a DialogV2 whose content is .animater-handout-ask.
const ASK = ".application:has(.animater-handout-ask)";
const PREVIEW = `${ASK} [data-action="preview"]`, CANCEL = `${ASK} [data-action="cancel"]`;
// The chapter's turns, warnings and setting demos (tour-demo.mjs).
const kit = demoKit("Setting up a scene");
const { safe, offOn, each } = kit;

// Every step starts a new turn: a cut step's late finally then leaves this one's windows alone. A workspace a step
// before left open is put away (the show and the setup go through no option step, which would).
async function stage(hand, ctx) {
  kit.begin(ctx);
  await kit.windowsBack(ctx);
}
// The camera on `focus` (scene pixels) in the open map, beside the settings window while it shows.
const lookOn = (ctx, focus) => fieldBeside(ctx, settingsEdge(), { focus });
// Whether this screen shows the practice scene (the arrival plays on whatever map is drawn).
const onPractice = (ctx) => !!ctx.scene && (globalThis.canvas?.scene ?? ctx.scene)?.id === ctx.scene.id;
// The arrival overlay ended at once: it takes a press to end it early (main.mjs playArrival).
function endArrival() {
  try { here(".animater-arrival")?.dispatchEvent?.(new Event("pointerdown")); } catch { /* gone */ }
}
// The practice scene arriving again, as the party would see it on being pulled here, and a look. Next, Back or Stop
// mid-way ends the beat, unless a later step has begun (its own arrival is then the one on screen). The hand rests over
// the field the scene arrives on (its parking spot, the middle of what the camera last framed): seen live, it stayed
// on the last thing a step had pointed at, or in the screen's corner on a fresh step, pointing at nothing.
async function arrive(hand, ctx, ms) {
  if (!onPractice(ctx)) return;
  await ensure(ctx, "sceneArrivalLocal");
  const mine = kit.mine(ctx);
  let done = false;
  await onField(async () => {
    const rest = parking();
    if (rest) await hand.moveTo?.(rest, 400);
    try {
      tourDemo("arrival", ctx.scene);
      await hand.pause(ms);
      done = true;
    } finally { if (!done && mine()) endArrival(); }
  });
}
// The practice scene saying for itself how the party arrives ("" leaves it to the world setting).
const arrivalHere = (ctx, beat) => safe("the scene's arrival", () => ctx.scene?.update?.({ [`flags.${ID}.arrival`]: beat }));
// A sheet closed without saving (closing one never submits it).
async function shut(sheet) {
  if (!sheet?.rendered) return;
  try { await sheet.close?.(); } catch { /* closed */ }
}

// ---- the practice handout: a journal with one picture page, made once (Back and Replay find it again)
const handouts = new WeakMap();
async function handout(ctx) {
  if (handouts.has(ctx)) return handouts.get(ctx);
  const me = globalThis.game?.user?.id;
  const found = globalThis.game?.journal?.find?.((j) => j.name === HANDOUT && j.flags?.[ID]?.[PRACTICE_FLAG] && j.flags[ID][PRACTICE_OWNER] === me);
  const made = found ?? await safe("the practice handout", () => ctx.doc("JournalEntry", { name: HANDOUT, pages: [{ name: "Map", type: "image", src: "icons/svg/village.svg" }] }));
  if (made) handouts.set(ctx, made);
  return made ?? null;
}
const firstPage = (journal) => journal?.pages?.contents?.[0]?.id ?? [...(journal?.pages ?? [])][0]?.id ?? null;
// The journal opened on its page, its "How this arrives" button, the dialog: `entry` chosen for the journal (null
// leaves it as it is, to the world setting), a preview on this screen alone, then Cancel when the dialog asks again.
// However the step ends, the dialogs it opened close (closing one answers nothing, so nothing is saved): they are
// its own, even when a later step has begun. The journal's sheet is shared with that later step, so it closes only
// while this run is current.
async function previewHandout(hand, ctx, entry) {
  const journal = await handout(ctx);
  if (!journal) return;
  const mine = kit.mine(ctx);
  const sheet = journal.sheet, page = firstPage(journal);
  const asks = new Set();
  const asked = async (selector) => {
    const el = await trackDialog(hand, ctx, selector);
    const app = appOf(el);
    if (app) asks.add(app);
    return el;
  };
  try {
    const root = await openSheet(hand, ctx, journal, { options: page ? { pageId: page } : {} });
    if (!root || !(await clickIf(hand, `${root} .animater-handout-button`))) return;
    if (!(await asked(PREVIEW))) return;
    if (entry !== null) await chooseIf(hand, `${ASK} select[name="entry"]`, entry);
    await hand.click(PREVIEW);
    // It plays over the journal, then the dialog asks again.
    await hand.pause(2600);
    if (await asked(CANCEL)) await hand.click(CANCEL);
  } finally {
    for (const app of asks) { try { await app.close?.(); } catch { /* closed */ } }
    if (mine()) await shut(sheet);
  }
}

// ---- the practice wall
async function wallHere(ctx) {
  const [wall] = (await safe("the practice wall", () => piece(ctx, "Wall", "scene-wall", [{ c: [...WALL] }]))) ?? [];
  return wall ?? null;
}
// Painted walls on, for everyone and on this screen.
async function painted(ctx) {
  for (const key of ["paintedWalls", "paintedWallsLocal"]) await ensure(ctx, key);
}
const paint = (wall, material) => safe("the wall's paint", () => wall.update({ [`flags.${ID}.material`]: material }));
// `fn` played with the Walls layer active on this screen, where Foundry draws its own wall lines, then the layer the GM
// had back. Put back only while the Walls layer is still the active one (a later step that chose another is left be),
// however it ends: a Stop must not leave the GM on the Walls layer. Off a drawn canvas `fn` simply plays.
export async function onWallsLayer(fn) {
  const canvas = globalThis.canvas, walls = canvas?.walls, was = canvas?.activeLayer ?? canvas?.tokens;
  if (!walls?.activate || was === walls) return fn();
  try { walls.activate(); } catch { return fn(); }
  try { return await fn(); } finally {
    if (canvas.activeLayer === walls) { try { (was?.activate ? was : canvas.tokens)?.activate?.(); } catch { /* left where it is */ } }
  }
}

// ---- the chapter
const SHOW = [
  { kind: "show", say: "Each scene can open with its own entrance.",
    show: async (hand, ctx) => {
      await stage(hand, ctx);
      // The field framed (the practice tokens), which also gives the hand its place to rest while the scene arrives.
      await lookOn(ctx, null);
      await arrivalHere(ctx, "sweep");
      await arrive(hand, ctx, 3200);
    } },
];

const SETUP = [
  { kind: "setup", say: "The scene's own sheet, on its Animater tab, says what kind of place it is and how the party gets there.",
    show: async (hand, ctx) => {
      await stage(hand, ctx);
      const mine = kit.mine(ctx);
      const sheet = ctx.scene?.sheet;
      try {
        const root = await openSheet(hand, ctx, ctx.scene, { tab: "animater" });
        if (root) {
          const place = `${root} [data-scene-group="place"]`;
          if (await waitFor(hand, place, 10)) {
            await point(hand, place);
            const under = `${root} input${FIELD("underground")}`;
            if (here(under)) {
              await hand.tick(under);
              await hand.pause(700);
              await hand.tick(under);
            }
            await chooseIf(hand, `${root} select${FIELD("acoustics")}`, "hall");
          }
          const arrival = `${root} [data-scene-group="arrival"]`;
          if (here(arrival)) await point(hand, arrival);
          await chooseIf(hand, `${root} select${FIELD("arrival")}`, "dawn");
          await hand.pause(1200);
        }
      } finally { if (mine()) await shut(sheet); }
      // What Save would have kept, on the practice scene, and the party arriving at dawn.
      await arrivalHere(ctx, "dawn");
      await arrive(hand, ctx, 3800);
    } },
  { kind: "setup", say: "The scroll button on a journal's title bar chooses how its pages reach the players. Preview tries one on your screen only.",
    show: async (hand, ctx) => {
      await stage(hand, ctx);
      await ensure(ctx, "handoutArrivalLocal");
      await previewHandout(hand, ctx, "unroll");
    } },
  { kind: "setup", say: "A wall's own configuration says what it is built of: this one becomes brick.",
    show: async (hand, ctx) => {
      await stage(hand, ctx);
      await painted(ctx);
      const wall = await wallHere(ctx);
      if (!wall) return;
      // The camera on the wall (its sheet opens aside, at the right edge), so it is seen bare and then brick.
      await lookOn(ctx, WALL_VIEW);
      // Bare first, so Replay shows it painted again.
      if (wall.flags?.[ID]?.material) await paint(wall, "");
      const mine = kit.mine(ctx);
      const sheet = wall.sheet;
      try {
        const root = await openSheet(hand, ctx, wall);
        const made = `${root} select${FIELD("material")}`;
        if (root && await waitFor(hand, made, 10)) {
          await point(hand, made);
          await hand.choose(made, "brick");
          await hand.pause(1000);
        }
      } finally { if (mine()) await shut(sheet); }
      await paint(wall, "brick");
      await onField(() => hand.pause(2600));
    } },
];

const opt = (row, field, demo, more = {}) => optionStep(TAB, row, field, demo, { stage, ...more });

const OPTIONS = [
  // A scene that says nothing for itself takes the world's arrival: two of them, each played, then the GM's back.
  // First where a scene says it for itself (the caption's "on its own Animater tab"): Scene configuration → Animater →
  // Arrival, pointed at, closed unsaved.
  opt("sceneArrival", null, async (hand, ctx) => {
    await showField(hand, ctx, ctx.scene, { control: [`select${FIELD("arrival")}`, `[data-scene-row="arrival"]`], mine: kit.mine(ctx) });
    await arrivalHere(ctx, "");
    await each(hand, ctx, "sceneArrival", ["settle", "storm"], () => arrive(hand, ctx, 3000));
  }),
  // The world's arrival for handouts, with the journal choosing none: the preview pins the page up.
  // First where a scene says it for itself (the caption's Scene configuration → Animater): its Handouts, pointed at,
  // closed unsaved.
  opt("handoutArrival", null, async (hand, ctx) => {
    await showField(hand, ctx, ctx.scene, { control: `select${FIELD("handout")}`, mine: kit.mine(ctx) });
    await each(hand, ctx, "handoutArrival", ["pinned"], () => previewHandout(hand, ctx, ""));
  }),
  // The Map painting button goes with the switch: the hand points at it, then it is gone, then back.
  opt("mapMaking", null, async (hand, ctx) => {
    // A GM who hid the brush's button still sees it come and go (the layer gives their choice back after the tour).
    if (read("toolDecorate") === false) await quietly(ctx, "toolDecorate", true);
    await animaterControls(hand, "animaterTidy");
    if (await waitFor(hand, tool("animaterDecorate"), 10)) await point(hand, tool("animaterDecorate"));
    await offOn(hand, ctx, "mapMaking", async (on) => {
      if (on) {
        // The controls redraw with the switch: the group may need opening again.
        await animaterControls(hand, "animaterDecorate");
        if (await waitFor(hand, tool("animaterDecorate"), 10)) await point(hand, tool("animaterDecorate"));
      }
      await hand.pause(on ? 2200 : 1800);
    });
  }),
  // The brick wall, painted and then plain. First where its material is set (the caption's "a wall's own
  // configuration"): the wall's sheet, its Material pointed at, closed unsaved. Off, the wall is as Foundry draws it,
  // which is only on the Walls layer (on the token layer a wall without paint draws nothing: seen live, the wall simply
  // vanished, though the caption says such walls "stay as Foundry draws them"), so the Walls layer is shown for that look.
  opt("paintedWalls", null, async (hand, ctx) => {
    const wall = await wallHere(ctx);
    if (wall && wall.flags?.[ID]?.material !== "brick") await paint(wall, "brick");
    await showField(hand, ctx, wall, { tab: null, control: `select${FIELD("material")}`, mine: kit.mine(ctx) });
    await offOn(hand, ctx, "paintedWalls", (on) => onField(() => (on ? hand.pause(2600) : onWallsLayer(() => hand.pause(2400)))));
  }, { focus: () => WALL_VIEW }),
];

export const SCENE_SETUP_STEPS = Object.freeze([...SHOW, ...SETUP, ...OPTIONS].map((step) => Object.freeze(step)));
