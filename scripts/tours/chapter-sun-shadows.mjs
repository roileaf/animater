// Chapter 16 of the welcome tour's The map, Sun, moon and shadows. The day goes by on the practice field and every
// shadow follows; then where the sun is set up (the Sun menu in the settings, the scene's own sun dial, a tile's
// Sunlight, a wall's shadow), and every Light & shadow row the chapter claims, each live.
//
// The field gets a small set of practice pieces, made once by their tags (piece): a closed painted house (practiceBuilding:
// timber walls, a door, a glass window facing the afternoon sun, a painted roof and the roof region under it), an oak
// tile, a still pond, a patch of sand, a torch beside Aria and a lamp inside the house (the window glow needs a lit
// room). The Roof shadows step alone lays a roof tile of its own (a shelter on the open ground: Roof shadows is about
// roof tiles, which the painted roof is not), and the next stage takes it up again. Each step frames what its caption
// is about (the oak, the house, the pond, the sand, the torch), and a step about the light inside the house stands Aria
// in it and holds her, so its roof fades as it does in play (insideView); every stage lets go of her again. What the chapter writes stays on this screen:
// settings through ctx.set, the hour and weather through ctx.clock, the sun on the practice scene. The sun menu, the
// scene sheet, the tile and the wall configuration are closed without saving. Option steps carry no `say` (their
// caption is the setting's own).
import { ID } from "../core/model.mjs";
import { kindFlags } from "../ui/region-panel-model.mjs";
import { waterKindFlags } from "../engines/motion/region-steps.mjs";
import { here, waitFor, point, control, settingsAside, settingsEdge, fieldBeside, parking, closeApp, appOpen, SETTINGS, piece, inSheet, practiceBuilding, insideView, releaseAll, walkTo, ends, active, resetPracticeTokens, showField, CLEAR, OVERCAST, WARM } from "./tour-kit.mjs";
import { demoKit, clickIf, ensure, onField } from "./tour-demo.mjs";
import { optionStep } from "./tour-options.mjs";
import { fullQuality } from "./chapter-catalogs.mjs";

const TAB = "light";
const SUN_ID = `${ID}-sun`, SUN = `#${SUN_ID}`;
const MENU = `${SETTINGS} [data-menu="sunMenu"]`;
const FIELD = (key) => `[name="flags.${ID}.${key}"]`;
// Aria's centre under the oak's edge, for a shadow falling on her.
const UNDER_OAK = Object.freeze({ x: 750, y: 850 });
const HOUSE = Object.freeze({ x: 1700, y: 400, w: 600, h: 400 });
// What the steps frame (tour-kit focusBox, scene pixels): the oak, the pond, the sand, the torch and the shelter.
const OAK = Object.freeze({ x: 600, y: 500, w: 300, h: 300 });
const POND = Object.freeze({ x: 250, y: 1150, w: 500, h: 300 });
const SAND = Object.freeze({ x: 2000, y: 1100, w: 700, h: 500 });
const TORCH = Object.freeze({ x: 1050, y: 1050 });
const SHELTER = Object.freeze({ x: 1250, y: 1050, w: 300, h: 250 });
const CALENDARS = (on) => on("calendaria") || on("foundryvtt-simple-calendar-reborn");
// The chapter's turns, warnings and setting demos (tour-demo.mjs).
const kit = demoKit("Sun, moon and shadows");
const { safe, offOn, each } = kit;

// ---- the practice pieces, made once (Back and Replay find them again by their tags)
// The window in the west wall, toward the afternoon sun (south-west at three) and the practice tokens.
const house = (ctx) => practiceBuilding(ctx, "house", HOUSE, { material: "timber", door: true, window: { side: "w", kind: "glass" }, roof: true });
const tile = (tag, src, sunlight, box) => (ctx) => piece(ctx, "Tile", tag, [{ texture: { src }, ...box, elevation: 20, flags: { [ID]: { sunlight } } }]);
const oak = tile("oak", "icons/svg/oak.svg", "tree", { x: OAK.x, y: OAK.y, width: OAK.w, height: OAK.h });
// The Roof shadows step's own roof tile (its file name says roof to the sun), on open ground clear of the tokens.
const shelter = tile("shelter", "icons/svg/house.svg", "roof", { x: SHELTER.x, y: SHELTER.y, width: SHELTER.w, height: SHELTER.h });
const pond = (ctx) => piece(ctx, "Region", "pond", [{ name: "Practice pond", shapes: [{ type: "ellipse", x: 500, y: 1300, radiusX: 250, radiusY: 150, rotation: 0 }], flags: { [ID]: { ...kindFlags("water"), ...waterKindFlags({}, "still") } } }]);
const sand = (ctx) => piece(ctx, "Region", "sand", [{ name: "Practice sand", shapes: [{ type: "rectangle", x: 2000, y: 1100, width: 700, height: 500 }], flags: { [ID]: { ...kindFlags("ground"), floor: "sand" } } }]);
const light = (tag, x, y, color) => (ctx) => piece(ctx, "AmbientLight", tag, [{ x, y, config: { dim: 20, bright: 10, color, animation: { type: "torch" } } }]);
const torch = light("torch", 1050, 1050, "#ff9a40");
const lamp = light("lamp", 2000, 600, "#ffc070");
async function pieces(ctx) {
  for (const [what, make] of [["the house", house], ["the oak", oak], ["the pond", pond], ["the sand", sand], ["the torch", torch], ["the lamp", lamp]]) await safe(what, () => make(ctx));
}
// The shelter a Roof shadows run laid, taken up (no other step is about it).
async function noShelter(ctx) {
  const ids = [...(ctx.scene?.tiles ?? [])].filter((t) => t?.flags?.[ID]?.tourPiece === "shelter").map((t) => t.id);
  if (ids.length) await ctx.scene.deleteEmbeddedDocuments?.("Tile", ids);
}
// The camera on `focus` (with the practice tokens when they fit) in the open map, and the hand waiting over it: for a
// step that is no option step (those frame through optionStep's focus).
async function framed(hand, ctx, focus) {
  await fieldBeside(ctx, settingsEdge(), { focus });
  const p = parking();
  if (p) await hand.moveTo?.(p, 400);
}
const first = async (make, ctx) => [].concat((await safe("a practice piece", () => make(ctx))) ?? [])[0] ?? null;

// Every step starts a new turn from the same afternoon: a workspace a step before left open put away, nobody held (the
// house's roof back), the pieces there and no shelter, Aria and Brute home, the practice scene's sun following the
// clock at three in the afternoon under a clear sky.
async function stage(hand, ctx) {
  kit.begin(ctx);
  await kit.windowsBack(ctx);
  releaseAll();
  await pieces(ctx);
  await safe("the shelter", () => noShelter(ctx));
  await safe("the practice tokens", () => resetPracticeTokens(ctx));
  if (ctx.scene?.flags?.[ID]?.sun?.mode !== "time") await sunHere(ctx, { mode: "time" });
  ctx.clock({ hour: 15, weather: CLEAR });
}
const sunHere = (ctx, sun) => safe("the scene's sun", () => ctx.scene?.update?.({ [`flags.${ID}.sun`]: sun }));
// The hours from `from` to `to` in `steps` even steps over `ms`, as the clock would pass them.
async function hours(hand, ctx, from, to, ms, steps) {
  for (let i = 0; i <= steps; i++) {
    ctx.clock({ hour: from + ((to - from) * i) / steps });
    if (i < steps) await hand.pause(ms / steps);
  }
}
// The Sun menu from its settings row, a look inside (`look`), then closed unsaved, however the step ends (while this
// run is current: a later step may have opened it again).
async function sunMenu(hand, ctx, look) {
  const mine = kit.mine(ctx);
  try {
    if (!(await clickIf(hand, MENU))) return;
    if (!(await appOpen(hand, ctx, SUN_ID))) return;
    await look();
  } finally { if (mine()) await closeApp(SUN_ID); }
}

// ---- the chapter
const SHOW = [
  { kind: "show", say: "The sun moves with the clock, and every shadow follows.",
    show: async (hand, ctx) => {
      await stage(hand, ctx);
      await framed(hand, ctx, [OAK, HOUSE]);
      await onField(() => hours(hand, ctx, 10, 19, 4000, 18));
    } },
];

const SETUP = [
  { kind: "setup", say: "The <b>Sun</b> button in these settings sets the sun every scene starts with, and which calendar tells the time.",
    show: async (hand, ctx) => {
      await settingsAside(ctx, TAB);
      await stage(hand, ctx);
      await sunMenu(hand, ctx, async () => {
        await clickIf(hand, `${SUN} [data-mode="fixed"]`);
        await hand.pause(800);
        if (await waitFor(hand, `${SUN} select[name="clock"]`, 10)) await point(hand, `${SUN} select[name="clock"]`);
        await hand.pause(1400);
      });
    } },
  { kind: "setup", say: "A scene can keep a sun of its own on its sheet's Animater tab: here it is fixed, then moved round.",
    show: async (hand, ctx) => {
      await stage(hand, ctx);
      await inSheet(hand, ctx, ctx.scene, { tab: "animater", mine: kit.mine(ctx) }, async (root) => {
        const group = `${root} fieldset.animater-sun[data-scene-group="sun"]`;
        if (!(await waitFor(hand, group, 10))) return;
        // The dial is dragged with pointer capture, which no made-up pointer can take: the hand shows it, and the sun is
        // then written to the practice scene as the dial would set it.
        if (here(`${group} .an-sun-dial`)) await point(hand, `${group} .an-sun-dial`);
        await clickIf(hand, `${group} [data-mode="fixed"]`, 3);
        await hand.pause(1200);
      });
      await framed(hand, ctx, [OAK, HOUSE]);
      for (const from of [225, 315]) {
        await sunHere(ctx, { mode: "fixed", from });
        await onField(() => hand.pause(2000));
      }
    } },
  { kind: "setup", say: "A tile's configuration says how the sun treats it: this oak casts a tree's dappled shade.",
    show: async (hand, ctx) => {
      await stage(hand, ctx);
      const tree = await first(oak, ctx);
      if (!tree) return;
      // The oak in view beside the sheet (it opens at the right edge).
      await framed(hand, ctx, OAK);
      await inSheet(hand, ctx, tree, { tab: "overhead", mine: kit.mine(ctx) }, async (root) => {
        // Older cores keep the field on the Appearance tab.
        if (!here(`${root} .tab[data-tab="overhead"]`)) await clickIf(hand, `${root} nav [data-tab="appearance"]`, 3);
        const pick = `${root} select${FIELD("sunlight")}`;
        if (!(await waitFor(hand, pick, 10))) return;
        await point(hand, pick);
        await hand.choose(pick, "tree");
        await hand.pause(1200);
      });
      await onField(() => hand.pause(2000));
    } },
  { kind: "setup", say: "A wall's configuration can keep it out of the sun's shadows, or say how tall it stands for them.",
    show: async (hand, ctx) => {
      await stage(hand, ctx);
      const { walls, parts } = (await safe("the house", () => house(ctx))) ?? {};
      // Its north wall, whose shadow falls on the open ground.
      const wall = parts?.n?.[0] ?? walls?.[0];
      if (!wall) return;
      await framed(hand, ctx, HOUSE);
      await inSheet(hand, ctx, wall, { mine: kit.mine(ctx) }, async (root) => {
        const off = `${root} input${FIELD("noShadow")}`;
        if (!(await waitFor(hand, off, 10))) return;
        await point(hand, off);
        // With the Wall Height module its own top and bottom stand in for these.
        if (!active("wall-height")) {
          for (const key of ["shadowTop", "shadowBottom"]) if (here(`${root} input${FIELD(key)}`)) await point(hand, `${root} input${FIELD(key)}`);
        }
        await hand.pause(1200);
      });
    } },
];

// An option step: the Light tab beside the field, the afternoon staged, the camera on what the step names (`focus`, a
// box as tour-kit focusBox takes it), then the clock as the demo asks and the demo on the field. A step that `needs` a module plays nothing without it (the runner pauses on it and says what turns it on).
// Where a GM sets it, when the caption names a configuration window (Tile configuration → Animater → Sunlight, Scene
// configuration → Animater → Sun): the practice piece's sheet, the field pointed at, closed unsaved, before the demo.
const MARKS = Object.freeze({
  canopyLight: { doc: (ctx) => first(oak, ctx), tab: "overhead", control: `select${FIELD("sunlight")}` },
  roofLight: { doc: (ctx) => first(shelter, ctx), tab: "overhead", control: `select${FIELD("sunlight")}` },
  sunMenu: { doc: (ctx) => ctx.scene, tab: "animater", control: 'fieldset.animater-sun[data-scene-group="sun"]' },
  // "A scene can say otherwise in its configuration": Scene configuration → Animater → Sunrise and sunset colour.
  sunColor: { doc: (ctx) => ctx.scene, tab: "animater", control: [`select${FIELD("skyColour")}`, '[data-scene-row="skyColour"]'] },
});
const marked = async (hand, ctx, { doc, ...where }) => showField(hand, ctx, await doc(ctx), { ...where, mine: kit.mine(ctx) });
const opt = (row, field, demo, { clock = null, needs = null, without = null, focus = null, ...more } = {}) => ({
  ...optionStep(TAB, row, field, async (hand, ctx) => {
    if (needs && !needs(active)) { await hand.pause(1200); return; }
    if (!field && MARKS[row]) await marked(hand, ctx, MARKS[row]);
    if (clock) ctx.clock(clock);
    await onField(() => demo(hand, ctx));
  }, { stage, ...(focus ? { focus: () => focus } : {}), ...more }),
  ...(needs ? { needs, without } : {}),
});
// Off with a look, then on with a look, then back to what it was.
const flip = (key, { off = 1800, on = 2200 } = {}) => (hand, ctx) => offOn(hand, ctx, key, (lit) => hand.pause(lit ? on : off));
// Each value with a look, then back to what it was.
const through = (key, list, ms = 2200) => (hand, ctx) => each(hand, ctx, key, list, () => hand.pause(ms));

const OPTIONS = [
  opt("groundShadows", null, flip("groundShadows"), { clock: { hour: 16 }, focus: OAK }),
  // Aria under the oak's shade, then home again however the step ends (while this run is current).
  opt("shadowsOverTokens", null, async (hand, ctx) => {
    const mine = kit.mine(ctx);
    try {
      await walkTo(hand, ctx, "Aria", UNDER_OAK);
      await flip("shadowsOverTokens")(hand, ctx);
    } finally { if (mine()) await safe("the practice tokens", () => resetPracticeTokens(ctx)); }
  }, { focus: OAK }),
  opt("shadowShapes", null, flip("shadowShapes"), { clock: { hour: 16 } }),
  // Night, and the torch beside Aria throwing her shadow.
  opt("lightShadows", null, flip("lightShadows"), { clock: { hour: 22 }, focus: TORCH }),
  opt("wallShadows", null, flip("wallShadows"), { focus: HOUSE }),
  opt("wallShadows", "wallShadowHeight", through("wallShadowHeight", [1, 6]), { focus: HOUSE }),
  // The sun through the west window onto the floor inside: Aria stands in the house and is held, so its roof fades, then
  // is let go and walks home however the step ends (while this run is current; the next stage lets go anyway).
  opt("windowLight", null, async (hand, ctx) => {
    const mine = kit.mine(ctx);
    const release = await safe("the inside view", () => insideView(ctx, HOUSE, { hand, ms: 600 }));
    try { await flip("windowLight")(hand, ctx); } finally { if (release && mine()) await safe("the practice tokens", () => release({ back: true })); }
  }, { clock: { hour: 15 }, focus: HOUSE }),
  opt("canopyLight", null, flip("canopyLight"), { clock: { hour: 13 }, focus: OAK }),
  opt("roofLight", null, flip("roofLight"), { clock: { hour: 15 }, focus: SHELTER }),
  opt("cloudShadows", null, async (hand, ctx) => {
    // The clouds come in quickly ("Weather changes take" would fade them in over ten seconds).
    await ensure(ctx, "weatherFade", 1);
    await flip("cloudShadows")(hand, ctx);
  }, { clock: { weather: OVERCAST } }),
  // Noon over the pond.
  opt("surfaceGlints", null, flip("surfaceGlints"), { clock: { hour: 12 }, focus: POND }),
  // Midday over the sand. It is drawn at Full quality with map distortion on: both on for the demo, through the layer.
  opt("heatShimmer", null, async (hand, ctx) => {
    await fullQuality(ctx);
    await ensure(ctx, "mapDistortion");
    await flip("heatShimmer")(hand, ctx);
  }, { clock: { weather: WARM, hour: 14 }, focus: SAND }),
  // Night, and the lamp in the house lighting its window and door from outside (the roof on: seen from outside).
  opt("windowGlow", null, flip("windowGlow"), { clock: { hour: 21 }, focus: HOUSE }),
  opt("sunMenu", null, (hand, ctx) => sunMenu(hand, ctx, () => hand.pause(2400))),
  opt("sunColor", null, flip("sunColor"), { clock: { hour: 18.8 } }),
  opt("sunColor", "sunColorStrength", (hand, ctx) => through("sunColorStrength", ends("sunColorStrength", [0.1, 1]))(hand, ctx), { clock: { hour: 18.8 } }),
  // Late afternoon into night: the map coloured as the day goes.
  opt("sunColor", "timeOfDayColor", async (hand, ctx) => {
    await point(hand, control("timeOfDayColor"));
    await ensure(ctx, "timeOfDayColor");
    await hours(hand, ctx, 17, 20, 4000, 12);
  }),
  // The darkness-by-sun timer stands still while a tour runs (main.mjs, isTouring), so the darkness would not follow:
  // the setting is only shown.
  opt("sunColor", "darknessBySun", async (hand) => {
    await point(hand, control("darknessBySun"));
    await hand.pause(2400);
  }, { explainOnly: true }),
  opt("sunColor", "moonLight", flip("moonLight"), { clock: { hour: 23 }, needs: CALENDARS, without: "Moon phases come from Calendaria or Simple Calendar Reborn." }),
];

export const SUN_SHADOWS_STEPS = Object.freeze([...SHOW, ...SETUP, ...OPTIONS].map((step) => Object.freeze(step)));
