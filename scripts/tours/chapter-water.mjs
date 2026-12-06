// Chapter 19 of the welcome tour's The map, Water. Regions on the practice field become a pond, a river, a waterfall and
// the sea; then where water is set up (a region's panel, its Water section and what folds under More, a tile's waves),
// and every Water row the chapter claims, each live.
//
// The field gets its practice pieces once, by their tags (piece): four water regions (a still pond, a swift river
// running east, a waterfall in it and the sea along the east edge, drawn as a coast) and two tiles in the sea, a rock the
// waves break on and a ship that rocks with them. What the chapter writes stays on this screen: settings through ctx.set,
// the hour, weather and ground ice through ctx.clock, the regions, tiles and Aria on the practice scene. The region
// panel saves to the practice pond, which every step puts back to plain still water. The panel is closed by its own
// Close button, the tile configuration without saving. Option steps carry no `say` (their caption is the setting's own).
import { ID } from "../core/model.mjs";
import { kindFlags } from "../ui/region-panel-model.mjs";
import { waterKindFlags } from "../engines/motion/region-steps.mjs";
import { here, waitFor, point, piece, fieldBeside, SETTINGS, inSheet, walkTo, ends, lookAt, practiceToken, resetPracticeTokens, panelOn, showMarking, showField, freshField, openSection, panelSeg, panelSwitch, panelChoose, paced, PANEL, CLEAR, RAIN, SNOW } from "./tour-kit.mjs";
import { demoKit, clickIf, ensure, onField } from "./tour-demo.mjs";
import { optionStep } from "./tour-options.mjs";
import { fullQuality } from "./chapter-catalogs.mjs";

const TAB = "water";
const FIELD = (key) => `[name="flags.${ID}.${key}"]`;
const SWITCH = (label) => `${PANEL} button[role="switch"][aria-label="${label}"]`;
// Where the camera looks for a piece far from the practice tokens (lookAt), and Aria's centre just above the pond, so
// still water below her mirrors her.
const POND_VIEW = Object.freeze({ x: 600, y: 1200 }), SEA_VIEW = Object.freeze({ x: 2600, y: 850 }), FALLS_VIEW = Object.freeze({ x: 1000, y: 450 });
const POND_EDGE = Object.freeze({ x: 500, y: 1100 });
// The whole practice field (3000 by 1800), for the show: every piece of water in view.
const FIELD_MIDDLE = Object.freeze({ x: 1500, y: 900 });
const wholeField = () => Math.min(1, ((globalThis.innerWidth ?? 1600) * 0.9) / 3000, ((globalThis.innerHeight ?? 900) * 0.9) / 1800);
// The plays whose camera the show left on the whole field: the next stage frames the practice tokens again.
const wide = new WeakSet();
// The chapter's turns, warnings and setting demos (tour-demo.mjs).
const kit = demoKit("Water");
const { safe, keeping, offOn, each } = kit;

// ---- the practice pieces, made once (Back and Replay find them again by their tags)
const rect = (x, y, width, height) => ({ type: "rectangle", x, y, width, height });
const water = (kind, own = {}) => ({ ...kindFlags("water"), ...waterKindFlags(own, kind) });
const region = (tag, name, shape, flags) => (ctx) => piece(ctx, "Region", tag, [{ name, shapes: [shape], flags: { [ID]: flags } }]);
const pond = region("pond", "Practice pond", { type: "ellipse", x: 500, y: 1300, radiusX: 250, radiusY: 150, rotation: 0 }, water("still"));
const river = region("river", "Practice river", rect(900, 0, 200, 1800), { ...water("river", { flowTo: "e" }), current: "swift" });
// The drawn coast and the drawn fall (main.mjs rebuildWater): a sea region marked `sea`, a falls region marked `waterfall`.
const sea = region("sea", "Practice sea", rect(2400, 0, 600, 1800), { ...water("sea"), sea: true });
const falls = region("falls", "Practice falls", rect(900, 200, 200, 200), { ...water("falls"), waterfall: true });
const tile = (tag, src, box, flags) => (ctx) => piece(ctx, "Tile", tag, [{ texture: { src }, ...box, flags: { [ID]: flags } }]);
const rock = tile("rock", "icons/svg/mountain.svg", { x: 2250, y: 800, width: 200, height: 200 }, { wavesBreak: true });
const ship = tile("ship", "icons/svg/anchor.svg", { x: 2550, y: 500, width: 300, height: 200 }, { rocksWithSea: true });
const PIECES = Object.freeze([["the pond", pond], ["the river", river], ["the sea", sea], ["the waterfall", falls], ["the rock", rock], ["the ship", ship]]);
const first = async (make, ctx) => [].concat((await safe("a practice piece", () => make(ctx))) ?? [])[0] ?? null;

// The pond as it was made: still water, no depth, way or current of its own, reflecting, no drips. The panel steps
// change it; every step puts back only what differs.
const PLAIN_POND = Object.freeze({ waterKind: "still", flowTo: "", current: "", waterDepth: "", reflections: "", drips: false, dripPace: "", dripDepth: "" });
async function plainPond(ctx) {
  const doc = await first(pond, ctx), own = doc?.flags?.[ID];
  if (!own) return;
  const change = Object.entries(PLAIN_POND).filter(([k, v]) => (k === "waterKind" ? own[k] : own[k] ?? v) !== v);
  if (change.length) await doc.update(Object.fromEntries(change.map(([k, v]) => [`flags.${ID}.${k}`, v])));
}
// Aria without Foundry's dynamic ring (the rings demo gives her one).
async function ringOff(ctx) {
  const aria = practiceToken(ctx, "Aria");
  if (aria?.ring?.enabled) await aria.update({ "ring.enabled": false });
}

// Every step starts a new turn from the same late morning: no region panel left open (a step cut by Next or Back closes
// its own only while it is current, and by then this run is), the pieces there, the camera back on the practice tokens
// after the show's whole-field view, the pond plain, Aria and Brute home, eleven
// o'clock under a clear sky with no wet, snow or ice on the ground. Every water look is drawn from Balanced quality up:
// Full for the chapter, through the layer.
async function stage(hand, ctx) {
  await freshField(kit, ctx, PIECES);
  if (wide.has(ctx)) {
    wide.delete(ctx);
    const edge = here(SETTINGS)?.getBoundingClientRect?.()?.left;
    await fieldBeside(ctx, Number.isFinite(edge) && edge > 0 ? edge : globalThis.innerWidth ?? 1600);
  }
  await fullQuality(ctx);
  await safe("the pond", () => plainPond(ctx));
  await safe("the practice tokens", () => resetPracticeTokens(ctx));
  await safe("Aria's ring", () => ringOff(ctx));
  ctx.clock({ hour: 11, weather: CLEAR, ground: { wet: 0, snow: 0, ice: 0 } });
}

// ---- the chapter
const SHOW = [
  { kind: "show", say: "Regions become water: ponds, rivers, falls and sea.",
    show: async (hand, ctx) => {
      await stage(hand, ctx);
      // The pond, the river and its fall, and the sea, all in view (the next stage frames the tokens again).
      if (await lookAt(ctx, FIELD_MIDDLE, { scale: wholeField() })) wide.add(ctx);
      await onField(() => hand.pause(3000));
    } },
];

const SETUP = [
  { kind: "setup", say: "A region's panel, opened from its sheet, says what water it is: this pond becomes a deep river running north-east.",
    show: async (hand, ctx) => {
      await stage(hand, ctx);
      await panelOn(hand, ctx, await first(pond, ctx), { mine: kit.mine(ctx) }, async () => {
        if (!(await openSection(hand, "water"))) return;
        await panelSeg(hand, "Kind of water", "river");
        await clickIf(hand, `${PANEL} .an-rp-compass[aria-label="Flows toward"] button[aria-label="North-east"]`);
        await panelSeg(hand, "Current", "swift");
        await panelChoose(hand, "How deep the water is", "deep");
        await panelSwitch(hand, "Reflections");
        await hand.pause(800);
        await panelSwitch(hand, "Reflections");
        await hand.pause(1500);
      });
    } },
  // A water region holds its drips inside its Water section, under More (region-panel-model.mjs HELD): no Drips section
  // of its own to open.
  { kind: "setup", say: "Under More, the same panel lets water drip from above, and marks a coast or a waterfall.",
    show: async (hand, ctx) => {
      await stage(hand, ctx);
      await panelOn(hand, ctx, await first(pond, ctx), { mine: kit.mine(ctx) }, async () => {
        if (!(await openSection(hand, "water"))) return;
        if (!(await clickIf(hand, `${PANEL} [data-section="water"] .an-rp-more[aria-expanded="false"]`))) return;
        for (const label of ["Coast waves and tide", "Waterfall spray"]) if (await waitFor(hand, SWITCH(label), 10)) await point(hand, SWITCH(label));
        await panelSwitch(hand, "Drips from the ceiling");
        await panelSeg(hand, "Drip pace", "fast");
        await panelSeg(hand, "Pool depth", "pool");
        await hand.pause(1500);
      });
    } },
  { kind: "setup", say: "A tile's configuration can have the waves break on it, like this rock, or let it ride the swell like a ship.",
    show: async (hand, ctx) => {
      await stage(hand, ctx);
      const stone = await first(rock, ctx);
      if (!stone) return;
      await inSheet(hand, ctx, stone, { tab: "appearance", mine: kit.mine(ctx) }, async (root) => {
        const waves = `${root} input${FIELD("wavesBreak")}`;
        if (!(await waitFor(hand, waves, 10))) return;
        await point(hand, waves);
        if (here(`${root} input${FIELD("rocksWithSea")}`)) await point(hand, `${root} input${FIELD("rocksWithSea")}`);
        await hand.pause(1200);
      });
      await lookAt(ctx, SEA_VIEW);
      await onField(() => hand.pause(2400));
    } },
];

// Where a GM marks a piece for an effect, as the caption says: a region's panel ("the region's right-click panel →
// Water"), the section and the control showing its kind; or a tile's configuration and its field.
const kindOf = (value) => `.an-rp-seg[aria-label="Kind of water"] button[data-value="${value}"]`;
export const MARKS = Object.freeze({
  coast: { panel: sea, at: { x: 2700, y: 900 }, section: "water", control: kindOf("sea") },
  waterfalls: { panel: falls, at: { x: 1000, y: 300 }, section: "water", control: kindOf("falls") },
  riverSounds: { panel: river, at: { x: 1000, y: 900 }, section: "water", control: '.an-rp-compass[aria-label="Flows toward"]' },
  frozenWater: { panel: pond, at: { x: 500, y: 1300 }, section: "water", control: 'button[role="switch"][aria-label="Freezes in the cold"]' },
  shipRocking: { sheet: ship, tab: "appearance", control: `input${FIELD("rocksWithSea")}` },
});
async function marked(hand, ctx, { panel, sheet, at, ...where }) {
  const mine = kit.mine(ctx);
  if (panel) await showMarking(hand, ctx, await first(panel, ctx), { ...where, at, mine });
  else await showField(hand, ctx, await first(sheet, ctx), { ...where, mine });
}
// An option step: the Water tab beside the field, the morning staged, where its piece is marked when the caption names
// the region panel or a tile's configuration (MARKS), then the clock as the demo asks, the camera on the piece it shows
// (`at`) and the demo on the field.
const opt = (row, field, demo, { clock = null, at = null, ...more } = {}) => optionStep(TAB, row, field, async (hand, ctx) => {
  if (!field && MARKS[row]) await marked(hand, ctx, MARKS[row]);
  if (clock) ctx.clock(clock);
  if (at) await lookAt(ctx, at);
  await onField(() => demo(hand, ctx));
}, { stage, ...more });
// Off with a look, then on with a look, then back to what it was.
const flip = (key, { off = 1800, on = 2200 } = {}) => (hand, ctx) => offOn(hand, ctx, key, (lit) => hand.pause(lit ? on : off));
// Each value with a look, then back to what it was.
const through = (key, list, ms = 2200) => (hand, ctx) => each(hand, ctx, key, list, () => hand.pause(ms));
// Aria just above the pond for the demo, then home again however the step ends (while this run is current).
const byThePond = (demo) => async (hand, ctx) => {
  const mine = kit.mine(ctx);
  try {
    await walkTo(hand, ctx, "Aria", POND_EDGE);
    await demo(hand, ctx);
  } finally { if (mine()) await safe("the practice tokens", () => resetPracticeTokens(ctx)); }
};
// A freezing pace across its whole range (its registered ends): the pond frozen over at once, then barely begun.
const icePace = (key) => (hand, ctx) => keeping(ctx, key, () => paced(hand, ctx, key, ends(key, [1, 240]), { ice: 0 }, { ice: 1 }, { ice: 0.1 }));
// The waterfall is heard while River sounds are on (its hint): on for the demo, through the layer.
const heard = async (ctx) => { await ensure(ctx, "riverSounds"); await ensure(ctx, "riverSoundsLocal"); };

const OPTIONS = [
  opt("coast", null, flip("coast"), { at: SEA_VIEW }),
  opt("movingWater", null, flip("movingWater")),
  opt("waterMirror", null, byThePond(flip("waterMirror")), { at: POND_VIEW }),
  // Foundry's own dynamic ring on Aria (water-mirror.mjs reads the token's ring.enabled); the next stage takes it off.
  opt("waterMirror", "waterMirrorRings", byThePond(async (hand, ctx) => {
    const aria = practiceToken(ctx, "Aria");
    if (aria && !aria.ring?.enabled) await safe("Aria's ring", () => aria.update({ "ring.enabled": true }));
    await through("waterMirrorRings", [false, true])(hand, ctx);
  }), { at: POND_VIEW }),
  opt("rainRings", null, flip("rainRings"), { clock: { weather: RAIN } }),
  // The pond and river frozen over: ice on the tour clock's ground, which main.mjs lays over the game clock's.
  opt("frozenWater", null, flip("frozenWater"), { clock: { weather: SNOW, ground: { wet: 0, snow: 0, ice: 1 } } }),
  opt("frozenWater", "iceHoursLeast", icePace("iceHoursLeast"), { clock: { weather: SNOW } }),
  opt("frozenWater", "iceHoursMost", icePace("iceHoursMost"), { clock: { weather: SNOW } }),
  opt("waterfalls", null, flip("waterfalls"), { at: FALLS_VIEW }),
  opt("waterfalls", "waterfallVolume", async (hand, ctx) => {
    await heard(ctx);
    await through("waterfallVolume", [0.3, 2])(hand, ctx);
  }, { at: FALLS_VIEW }),
  opt("riverSounds", null, flip("riverSounds")),
  opt("riverSounds", "riverVolume", through("riverVolume", [0.3, 2])),
  opt("shipRocking", null, flip("shipRocking"), { at: SEA_VIEW }),
];

export const WATER_STEPS = Object.freeze([...SHOW, ...SETUP, ...OPTIONS].map((step) => Object.freeze(step)));
