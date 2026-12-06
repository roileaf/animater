// Chapter 22 of the welcome tour's The map, Caves and underground. The practice field becomes a cave: an underground
// chamber of two rooms under deep dark, lit by two torches and a brazier, with mist, glowing fungus, crystals, cobwebs,
// wet walls, steam, bad air, lava, drips, a shaft open to the sky and a floor of pebbles. Then where a cave is set up (the
// scene's own configuration, a region's Cavern section, the Cave-in and Clear rubble buttons), and every row the chapter
// claims, each live.
//
// The field gets its practice pieces once, by their tags (piece): the chamber's walls (room: painted natural rock, open to
// the sky as a cave is) and an inner wall of the same rock between its two rooms with a painted door in it, the fire
// lights, a region for each cave effect, and a cave mouth (a region marked as opening outside), the way out the drafts
// run toward. Every region lies on the scene itself (none in its padding, where nothing is drawn). A step about mist,
// cobwebs, wet walls, steam, bad air or drips sets a lantern down in its region for that step alone (in the deep dark
// they would be drawn unseen); the next stage takes it up. Each option step frames what it is about (its region, the
// fires, Brute's walk), again after its region's panel has been shown. What the chapter writes stays on this screen: settings through
// ctx.set, the hour through ctx.clock, the scene's underground flags, darkness and rubble, the regions, the door, the
// lights and Aria and Brute on the practice scene. The region panel saves to the practice crystals, which every step
// puts back as they were made. The scene's configuration is closed without saving, the panel by its own Close button,
// the Tidy palette and its confirm answered or closed. The Cave-in and Clear rubble buttons act on the scene on screen,
// so they are pressed only while that is the practice scene. Option steps carry no `say` (their caption is the
// setting's own).
import { ID } from "../core/model.mjs";
import { caveKindFlags, caveMenu } from "../engines/motion/region-steps.mjs";
import { read, quietly, here, waitFor, point, piece, room, dark, walk, ends, lookAt, fieldBeside, settingsEdge, parking, asidePosition, toScreen, practiceToken, resetPracticeTokens, inSheet, panelOn, showMarking, showField, freshField, openSection, panelSeg, panelChoose, showTool, animaterControls, tool, trackDialog, appOf, clickOnMap, cancelAim, PANEL, CLEAR } from "./tour-kit.mjs";
import { demoKit, clickIf, ensure, onField } from "./tour-demo.mjs";
import { optionStep } from "./tour-options.mjs";
import { fullQuality } from "./chapter-catalogs.mjs";
import { doorFor } from "../engines/motion/door-paint.mjs";
import { WALL_THICK } from "../engines/motion/wall-paint.mjs";

const TAB = "caves";
const FIELD = (key) => `[name="flags.${ID}.${key}"]`;
// The chapter's turns, warnings and setting demos (tour-demo.mjs).
const kit = demoKit("Caves");
const { safe, offOn, each } = kit;

// ---- the practice pieces, made once (Back and Replay find them again by their tags)
// The chamber, cut in two by an inner wall at x 1300 with a door between Aria's room (west) and Brute's (east).
const CHAMBER = Object.freeze({ x: 600, y: 400, w: 1400, h: 900 });
const rect = (x, y, width, height) => ({ type: "rectangle", x, y, width, height });
const centre = (s) => Object.freeze({ x: s.x + s.width / 2, y: s.y + s.height / 2 });
// Each region: its shape and the flags the engine reads. Crystals, cobwebs and wet walls grow from walls, so they sit in
// the chamber's corners and along its west wall; the rest lie on open floor round it, the fungus and the steam in the
// passages south of it (the scene's own squares start at x 300: west of the chamber they lay half in the padding).
const REGIONS = Object.freeze({
  crystals: { name: "Practice crystals", shape: rect(600, 400, 400, 300), flags: caveKindFlags({}, "crystals") },
  webs: { name: "Practice cobwebs", shape: rect(1600, 400, 400, 300), flags: caveKindFlags({}, "webs") },
  wet: { name: "Practice wet walls", shape: rect(600, 750, 150, 550), flags: caveKindFlags({}, "wet") },
  // Under Aria's walk (main.mjs kickPebble: a pebbles floor kicks a stone at 45% a step).
  pebbles: { name: "Practice pebbles", shape: rect(750, 750, 540, 200), flags: { floor: "pebbles" } },
  mist: { name: "Practice mist", shape: rect(800, 1000, 450, 250), flags: caveKindFlags({}, "mist") },
  drips: { name: "Practice drips", shape: rect(1350, 1000, 250, 250), flags: { drips: true } },
  skylight: { name: "Practice shaft", shape: rect(1650, 1050, 300, 200), flags: { openSky: true } },
  // The way out: main.mjs rebuildDraft seeds the air's openings from a region marked opensOutside (or a door at the map's
  // edge), so with none the drafts would have nowhere to run.
  mouth: { name: "Practice cave mouth", shape: rect(1850, 720, 150, 260), flags: { opensOutside: true } },
  fungus: { name: "Practice fungus", shape: rect(650, 1400, 550, 450), flags: caveKindFlags({}, "fungus") },
  steam: { name: "Practice steam", shape: rect(1300, 1400, 550, 450), flags: caveKindFlags({}, "steam") },
  foul: { name: "Practice bad air", shape: rect(2100, 300, 400, 600), flags: caveKindFlags({}, "foul") },
  lava: { name: "Practice lava", shape: rect(2100, 1000, 800, 650), flags: caveKindFlags({}, "lava") },
});
const regionOf = (tag) => (ctx) => piece(ctx, "Region", tag, [{ name: REGIONS[tag].name, shapes: [REGIONS[tag].shape], flags: { [ID]: REGIONS[tag].flags } }]);
const crystals = regionOf("crystals");
// Painted natural rock (a wall with no material draws nothing on the token layer), its door the one that goes with it.
const ROCK = Object.freeze({ material: "natural", age: 0, thick: WALL_THICK });
const chamber = (ctx) => room(ctx, "chamber", CHAMBER, { material: "natural" });
const inner = (ctx) => piece(ctx, "Wall", "inner", [
  { c: [1300, 400, 1300, 800], flags: { [ID]: { ...ROCK } } },
  { c: [1300, 800, 1300, 900], door: 1, ds: 0, flags: { [ID]: { ...ROCK, door: doorFor("natural"), hinge: "near", swing: "in" } } },
  { c: [1300, 900, 1300, 1300], flags: { [ID]: { ...ROCK } } },
]);
const light = (tag, at, type, color) => (ctx) => piece(ctx, "AmbientLight", tag, [{ x: at.x, y: at.y, config: { dim: 20, bright: 10, color, animation: { type } } }]);
// torchA against the north wall, torchB beside the inner door, the brazier in Brute's room.
const TORCH_A = Object.freeze({ x: 900, y: 420 }), TORCH_B = Object.freeze({ x: 1280, y: 780 }), BRAZIER = Object.freeze({ x: 1600, y: 900 });
// Where Brute stands as a 3x3 giant (his square at 1500, 800), the middle of his walk up and back.
const BRUTE_GIANT = Object.freeze({ x: 1650, y: 800 });
const PIECES = Object.freeze([
  ["the chamber", chamber], ["the inner wall", inner],
  ["the first torch", light("torchA", TORCH_A, "torch", "#ff9a40")], ["the second torch", light("torchB", TORCH_B, "torch", "#ff9a40")], ["the brazier", light("brazier", BRAZIER, "fire", "#ff8030")],
  ...Object.keys(REGIONS).map((tag) => [`the ${tag}`, regionOf(tag)]),
]);
const first = async (make, ctx) => [].concat((await safe("a practice piece", () => make(ctx))) ?? [])[0] ?? null;
// What the fire steps frame: the two torches and the brazier.
const FIRES = Object.freeze([TORCH_A, TORCH_B, BRAZIER]);
// A lantern set down in a region for its step (a plain light, no flame: the fire looks stay on the chamber's fires), and
// taken up by the next stage.
const lantern = (tag) => (ctx) => piece(ctx, "AmbientLight", "lantern", [{ ...centre(REGIONS[tag].shape), config: { dim: 20, bright: 8, color: "#ffe2b0" } }]);
async function noLantern(ctx) {
  const ids = [...(ctx.scene?.lights ?? [])].filter((l) => l?.flags?.[ID]?.tourPiece === "lantern").map((l) => l.id);
  if (ids.length) await ctx.scene.deleteEmbeddedDocuments?.("AmbientLight", ids);
}
// The camera on `focus` (with the practice tokens when they fit) in the open map, and the hand waiting over it.
async function framed(hand, ctx, focus) {
  await fieldBeside(ctx, settingsEdge(), { focus });
  const p = parking();
  if (p) await hand.moveTo?.(p, 400);
}
// A dialog some step opened, moved to the right edge, off the map it acts on.
const aside = (app) => { try { app?.setPosition?.(asidePosition(app)); } catch { /* where it is */ } };
// The inner wall's door (its door segment), else null.
const door = async (ctx) => [].concat((await safe("the inner wall", () => inner(ctx))) ?? []).find((w) => w.door === 1) ?? null;
async function setDoor(ctx, ds) {
  const d = await door(ctx);
  if (d && (d.ds ?? 0) !== ds) await safe("the door", () => d.update({ ds }));
}

// The crystals as they were made: amethyst, at their last stage, the size and number they come with. The panel step
// changes them; every step puts back only what differs (an unset key counts as plain).
const PLAIN_CRYSTALS = Object.freeze({ ...REGIONS.crystals.flags, caveStep: "", caveSize: "", caveAmount: "" });
async function plainCrystals(ctx) {
  const doc = await first(crystals, ctx), own = doc?.flags?.[ID];
  if (!own) return;
  const change = Object.entries(PLAIN_CRYSTALS).filter(([k, v]) => (own[k] ?? v) !== v);
  if (change.length) await doc.update(Object.fromEntries(change.map(([k, v]) => [`flags.${ID}.${k}`, v])));
}
// A scene flag taken off (Foundry's way to delete a key).
const unset = (key) => {
  const Gone = globalThis.foundry?.data?.operators?.ForcedDeletion;
  return Gone ? { [`flags.${ID}.${key}`]: new Gone() } : { [`flags.${ID}.-=${key}`]: null };
};
// The practice scene underground, with no global light and no eyes setting of its own (the eyes demo sets it).
async function underground(ctx) {
  const own = ctx.scene?.flags?.[ID] ?? {}, change = {};
  if (own.underground !== true) change[`flags.${ID}.underground`] = true;
  if (ctx.scene?.environment?.globalLight?.enabled !== false) change["environment.globalLight.enabled"] = false;
  if (own.eyes !== undefined) Object.assign(change, unset("eyes"));
  if (Object.keys(change).length) await ctx.scene.update(change);
}
// Aria's torch (the held-torch demo lights her): resetPracticeTokens puts back only its reach.
async function torchOut(ctx) {
  const aria = practiceToken(ctx, "Aria");
  if (aria?.light?.animation?.type) await aria.update({ "light.animation.type": null });
}

// Every step starts a new turn from the same cave: no panel left open, the pieces there and no lantern, Full quality (the cave's looks
// are drawn from Balanced up; the layer gives the GM's back when the tour ends), the scene underground and dark, the
// inner door shut, no rubble on the floor, the crystals plain, Aria and Brute home and unlit, three in the afternoon (the
// shaft's daylight).
async function stage(hand, ctx) {
  await freshField(kit, ctx, PIECES);
  await safe("the lantern", () => noLantern(ctx));
  await fullQuality(ctx);
  await safe("the underground", () => underground(ctx));
  await clearRubble(ctx);
  await safe("the darkness", () => dark(ctx, 0.9));
  await setDoor(ctx, 0);
  await safe("the crystals", () => plainCrystals(ctx));
  await safe("the practice tokens", () => resetPracticeTokens(ctx));
  await safe("Aria's torch", () => torchOut(ctx));
  ctx.clock({ hour: 15, weather: CLEAR });
}

// ---- the cave-in and the rubble (main.mjs aimOnMap, bringCeilingDown, clearRubbleAsk)
// Whether this screen shows the practice scene: both buttons act on the scene on screen.
const onPractice = (ctx) => !!ctx.scene && globalThis.canvas?.scene?.id === ctx.scene.id;
const rubbleOf = (ctx) => ctx.scene?.flags?.[ID]?.rubble;
const CAVE_AT = Object.freeze({ x: 1000, y: 700 });
// Any cave-in's rubble taken off the practice scene (a fall a step before left, or a cut run's).
async function clearRubble(ctx) {
  if (rubbleOf(ctx) !== undefined) await safe("the old rubble", () => ctx.scene.update(unset("rubble")));
}
// The ceiling brought down at CAVE_AT as a GM does: the rubble a run before left cleared first (Replay never piles it
// up), the button shown if the GM hid it (the layer gives their choice back), pressed in the Animater controls, then a
// click on the map. An aim left armed by Next, Back or Stop is let go with a right press (tour-kit cancelAim, only on
// the practice scene and while the run is current: a late one would cancel the next run's aim). True when it came down.
async function caveIn(hand, ctx) {
  if (!onPractice(ctx)) return false;
  const mine = kit.mine(ctx);
  await clearRubble(ctx);
  await showTool(ctx, "toolCaveIn");
  // The spot on screen (the show may have left the camera across the chamber).
  await lookAt(ctx, CAVE_AT);
  let armed = false;
  try {
    await animaterControls(hand, "animaterCaveIn");
    if (!(await clickIf(hand, tool("animaterCaveIn")))) return false;
    armed = true;
    const lands = !!toScreen(CAVE_AT);
    await clickOnMap(hand, CAVE_AT);
    armed = !lands;
    return lands;
  } finally { if (armed && mine()) await cancelAim(ctx); }
}

// ---- the chapter
const SHOW = [
  { kind: "show", say: "Underground maps get their own air, light and life.",
    show: async (hand, ctx) => {
      await stage(hand, ctx);
      // The chamber framed, then across it: Aria's room, then Brute's.
      await framed(hand, ctx, CHAMBER);
      await onField(async () => {
        await lookAt(ctx, { x: 900, y: 850 }, { ms: 900 });
        await hand.pause(1500);
        await lookAt(ctx, { x: 1700, y: 850 }, { ms: 900 });
        await hand.pause(1500);
      });
    } },
];

const SETUP = [
  { kind: "setup", say: "The scene's own configuration makes a whole map underground, and says how often something watches from the dark.",
    show: async (hand, ctx) => {
      await stage(hand, ctx);
      if (!ctx.scene) return;
      await inSheet(hand, ctx, ctx.scene, { tab: "animater", mine: kit.mine(ctx) }, async (root) => {
        const under = `${root} input${FIELD("underground")}`;
        if (!(await waitFor(hand, under, 10))) return;
        await point(hand, under);
        await hand.pause(600);
        const eyes = `${root} select${FIELD("eyes")}`;
        if (await waitFor(hand, eyes, 5)) {
          await point(hand, eyes);
          await hand.choose(eyes, "often");
        }
        await hand.pause(1500);
      });
    } },
  { kind: "setup", say: "A region's Cavern section says what grows there, in what stone or colour, how far along and how big; More holds cobwebs, steam and bad air.",
    show: async (hand, ctx) => {
      await stage(hand, ctx);
      // The crystals' stone row and size slider, as the panel draws them (region-steps.mjs caveMenu).
      const menu = caveMenu(PLAIN_CRYSTALS, "cavern");
      await panelOn(hand, ctx, await first(crystals, ctx), { mine: kit.mine(ctx), at: centre(REGIONS.crystals.shape) }, async () => {
        if (!(await openSection(hand, "cavern"))) return;
        await panelSeg(hand, "What's here", "mist");
        await hand.pause(900);
        await panelSeg(hand, "What's here", "crystals");
        await hand.pause(700);
        const stone = menu?.tones?.[1]?.[0];
        if (stone) { await panelSeg(hand, menu.toneLabel, stone); await hand.pause(700); }
        await panelSeg(hand, "Stage", "0");
        await hand.pause(800);
        await panelSeg(hand, "Stage", "2");
        await hand.pause(800);
        // The slider saves when let go (region-panel-sections.mjs range): its input, then its change.
        const size = `${PANEL} input[type="range"][aria-label="Size"]`;
        const slider = await waitFor(hand, size, 10);
        if (slider) {
          await point(hand, size);
          slider.value = String(menu?.sizeRange?.max ?? 1.5);
          for (const type of ["input", "change"]) slider.dispatchEvent?.(new Event(type, { bubbles: true }));
          await hand.pause(1200);
        }
        // More folds open once and stays open while the panel lives: pressed only when shut.
        const more = `${PANEL} [data-section="cavern"] .an-rp-more[aria-expanded="false"]`;
        if (here(more)) await clickIf(hand, more);
        await panelChoose(hand, "Cavern", "steam");
        await hand.pause(1500);
      });
    } },
  { kind: "setup", say: "The <b>Cave-in</b> button in the Animater controls brings a ceiling down wherever you click.",
    show: async (hand, ctx) => {
      await stage(hand, ctx);
      if (await caveIn(hand, ctx)) await onField(() => hand.pause(2500));
    } },
  { kind: "setup", say: "The <b>Tidy up</b> button takes the rubble away again, after asking.",
    show: async (hand, ctx) => {
      await stage(hand, ctx);
      if (!onPractice(ctx)) return;
      // Something to clear: a fall's rubble, as bringCeilingDown saves it, when no cave-in has left any.
      if (!rubbleOf(ctx)?.length) await safe("the rubble", () => ctx.scene.update({ [`flags.${ID}.rubble`]: [{ ...CAVE_AT, radius: 150, seed: Math.floor(Math.random() * 1e9), at: Date.now() }] }));
      await showTool(ctx, "toolClearRubble");
      await lookAt(ctx, CAVE_AT);
      const PICK = '[data-action="toolClearRubble"]', YES = '[data-action="yes"]';
      let palette = null, confirm = null;
      try {
        await animaterControls(hand, "animaterTidy");
        if (!(await clickIf(hand, tool("animaterTidy")))) return;
        const pick = await trackDialog(hand, ctx, PICK);
        palette = appOf(pick);
        if (!pick) return;
        aside(palette);
        await hand.pause(900);
        await hand.click(PICK);
        const yes = await trackDialog(hand, ctx, YES);
        confirm = appOf(yes);
        if (!yes) return;
        aside(confirm);
        await hand.pause(700);
        // Clear rubble clears the scene on screen: only while that is still the practice scene.
        if (onPractice(ctx) && here(YES)) await hand.click(YES);
        await onField(() => hand.pause(1800));
      } finally {
        // The dialogs are this run's own; closing one answers nothing.
        for (const app of [confirm, palette]) if (app?.rendered) { try { await app.close?.(); } catch { /* closed */ } }
      }
    } },
];

// An option step: the Caves tab beside the field, the cave staged, the camera on what the demo shows (`focus`, a box as
// tour-kit focusBox takes it: its region, the fires), a lantern in its region when it is one the dark would hide
// (`lit`), where its region is marked when the caption names the region panel (MARKS), then the camera back on the
// focus (the panel framed it beside itself) and the demo on the field.
const opt = (row, field, demo, { focus = null, lit = null, ...more } = {}) => optionStep(TAB, row, field, async (hand, ctx) => {
  if (lit) await safe("the lantern", () => lantern(lit)(ctx));
  if (!field && MARKS[row]) {
    await marked(hand, ctx, MARKS[row]);
    if (focus) await fieldBeside(ctx, settingsEdge(), { focus });
  }
  await onField(() => demo(hand, ctx));
}, { stage, ...(focus ? { focus: () => focus } : {}), ...more });
// Off with a look, then on with a look, then back to what it was.
const flip = (key, { off = 1800, on = 2200 } = {}) => (hand, ctx) => offOn(hand, ctx, key, (lit) => hand.pause(lit ? on : off));
// Each value with a look, then back to what it was.
const through = (key, list, ms = 2200) => (hand, ctx) => each(hand, ctx, key, typeof list === "function" ? list() : list, () => hand.pause(ms));
const at = (tag) => centre(REGIONS[tag].shape);
// A region's shape, to frame.
const area = (tag) => REGIONS[tag].shape;
// Where a GM marks a region for an effect, as the caption says ("the region's right-click panel → ..."): the effect's
// practice region, its panel's section and the control showing its kind. (Cobwebs, wet walls, steam and bad air are
// More's Cavern choice; a region's Holds row shows only on a cavern floor, so the choice is the fallback.)
const holds = (kind) => ({ tag: kind, section: "cavern", control: [`.an-rp-seg[aria-label="What's here"] button[data-value="${kind}"]`, 'select[aria-label="Cavern"]'], more: "cavern" });
const dressed = (kind) => ({ tag: kind, section: "cavern", control: 'select[aria-label="Cavern"]', more: "cavern" });
export const MARKS = Object.freeze({
  caveMist: holds("mist"), caveFungus: holds("fungus"), caveCrystals: holds("crystals"),
  caveWebs: dressed("webs"), caveWet: dressed("wet"), caveSteam: dressed("steam"), caveFoul: dressed("foul"),
  // Lava is a kind of region of its own: its button among the kinds at the panel's top.
  caveLava: { tag: "lava", control: '.an-rp-kind[aria-label="Lava"]' },
  caveSkylight: { tag: "skylight", section: "air", control: 'button[role="switch"][aria-label="Open to the sky"]', more: "air" },
  drips: { tag: "drips", section: "drips", control: 'button[role="switch"][aria-label="Drips from the ceiling"]' },
  // Light configuration → Animater (its Animation tab's Animater group, main.mjs renderAmbientLightConfig): the first
  // torch's Moths and Fire buttons.
  caveMoths: { light: "torchA", control: '.animater-seg[aria-label="Moths"]' },
  fireSounds: { light: "torchA", control: '.animater-seg[aria-label="Fire"]' },
});
const TORCH_A_LIGHT = light("torchA", TORCH_A, "torch", "#ff9a40");
async function marked(hand, ctx, { tag, light: lamp, ...where }) {
  if (lamp) return showField(hand, ctx, await first(TORCH_A_LIGHT, ctx), { ...where, tab: "animation", mine: kit.mine(ctx) });
  return showMarking(hand, ctx, await first(regionOf(tag), ctx), { ...where, at: at(tag), mine: kit.mine(ctx) });
}
// The air stands still till a door opens on the way out: shut while it is off, opened as it comes on, shut again after
// (while this run is current; the next stage shuts it anyway).
const draft = (key) => async (hand, ctx) => {
  const mine = kit.mine(ctx);
  try {
    await offOn(hand, ctx, key, async (lit) => {
      await setDoor(ctx, lit ? 1 : 0);
      await hand.pause(lit ? 2800 : 1600);
    });
  } finally { if (mine()) await setDoor(ctx, 0); }
};
// Steps felt on the floor: movement feel on, for everyone and here (main.mjs kicks pebbles inside its tick).
const feel = async (ctx) => { for (const key of ["movementFeel", "movementFeelLocal"]) await ensure(ctx, key); };
// Footsteps heard on this screen, as chapter-sound.mjs's heard(): Animater's sounds and footsteps on, for everyone and
// here, and not off outside combat (a heavy step's dust falls with its footstep), and the steps felt.
async function heard(ctx) {
  for (const key of ["animaterSounds", "animaterSoundsLocal", "footstepSounds", "footstepSoundsLocal"]) await ensure(ctx, key);
  if (read("footstepsOutsideCombat") === "off") await quietly(ctx, "footstepsOutsideCombat", "normal");
  await feel(ctx);
}
// A token's walk, a square at a time.
const steps = async (hand, doc, dx, n) => {
  for (let i = 0; i < n; i++) {
    await safe("a step", () => walk(doc, dx, 0));
    await hand.pause(450);
  }
};

// (The fungus glows and the lava burns by their own light; the crystals catch the first torch's.)
const OPTIONS = [
  opt("caveMist", null, flip("caveMist"), { focus: area("mist"), lit: "mist" }),
  opt("caveFungus", null, flip("caveFungus"), { focus: area("fungus") }),
  opt("caveCrystals", null, flip("caveCrystals"), { focus: [area("crystals"), TORCH_A] }),
  opt("caveLava", null, flip("caveLava"), { focus: area("lava") }),
  opt("caveWebs", null, flip("caveWebs"), { focus: area("webs"), lit: "webs" }),
  opt("caveWet", null, flip("caveWet"), { focus: area("wet"), lit: "wet" }),
  opt("caveSteam", null, flip("caveSteam"), { focus: area("steam"), lit: "steam" }),
  opt("caveFoul", null, flip("caveFoul"), { focus: area("foul"), lit: "foul" }),
  // Soot on the walls behind the fires.
  opt("caveSoot", null, flip("caveSoot"), { focus: FIRES }),
  // Encouraged by the scene's own "often" (main.mjs eyeRate); they may still not come in a few seconds.
  opt("caveEyes", null, async (hand, ctx) => {
    if (ctx.scene?.flags?.[ID]?.eyes !== "often") await safe("the eyes", () => ctx.scene.update({ [`flags.${ID}.eyes`]: "often" }));
    await flip("caveEyes", { off: 4000, on: 4000 })(hand, ctx);
  }, { focus: CHAMBER }),
  opt("caveMoths", null, flip("caveMoths"), { focus: FIRES }),
  // Two steps with it off; with it on, eight over the pebbles (two out and back, twice, inside the band and clear of the
  // inner door): a kick is all but certain.
  opt("cavePebbles", null, async (hand, ctx) => {
    const aria = practiceToken(ctx, "Aria");
    if (!aria) return;
    await feel(ctx);
    await offOn(hand, ctx, "cavePebbles", async (lit) => {
      if (lit) for (let i = 0; i < 2; i++) { await steps(hand, aria, -1, 2); await steps(hand, aria, 1, 2); } else { await steps(hand, aria, -1, 1); await steps(hand, aria, 1, 1); }
      await hand.pause(800);
    });
  }, { focus: area("pebbles") }),
  opt("caveRubble", null, async (hand, ctx) => {
    await caveIn(hand, ctx);
    await hand.pause(1500);
    await flip("caveRubble")(hand, ctx);
  }, { focus: { x: CAVE_AT.x - 150, y: CAVE_AT.y - 150, w: 300, h: 300 } }),
  opt("caveSkylight", null, flip("caveSkylight"), { focus: area("skylight") }),
  // A heat haze bends the map: Map distortion on for it, through the layer.
  opt("fireHaze", null, async (hand, ctx) => {
    for (const key of ["mapDistortion", "mapDistortionLocal"]) await ensure(ctx, key);
    await flip("fireHaze")(hand, ctx);
  }, { focus: FIRES }),
  opt("fireSmoke", null, flip("fireSmoke"), { focus: FIRES }),
  opt("fireSmoke", "fireSmokeAmount", through("fireSmokeAmount", () => ends("fireSmokeAmount", [0.25, 2])), { focus: FIRES }),
  opt("roomSmoke", null, flip("roomSmoke", { off: 2000, on: 3000 }), { focus: FIRES }),
  opt("lampEmbers", null, flip("lampEmbers"), { focus: FIRES }),
  // The flames leaning toward the opened door and the cave mouth beyond it.
  opt("torchDraft", null, draft("torchDraft"), { focus: [FIRES, area("mouth")] }),
  opt("fireSounds", null, flip("fireSounds"), { focus: FIRES }),
  opt("fireSounds", "fireVolume", through("fireVolume", [0.3, 2]), { focus: FIRES }),
  // Aria holding a torch: her own fire light (main.mjs lightKindOf reads a token's torch light as held).
  opt("fireSounds", "heldFireSounds", async (hand, ctx) => {
    const aria = practiceToken(ctx, "Aria");
    if (aria) await safe("Aria's torch", () => aria.update({ light: { dim: 4, bright: 2, animation: { type: "torch" } } }));
    await flip("heldFireSounds")(hand, ctx);
  }),
  opt("lampMotes", null, flip("lampMotes"), { focus: FIRES }),
  // Brute as a 3x3 giant (a Huge creature's steps shake the ceiling): up three squares with it off, back with it on.
  opt("ceilingDust", null, async (hand, ctx) => {
    const brute = practiceToken(ctx, "Brute");
    if (!brute) return;
    await heard(ctx);
    await safe("Brute's size", () => brute.update({ width: 3, height: 3 }));
    await offOn(hand, ctx, "ceilingDust", async (lit) => {
      await safe("Brute's walk", () => walk(brute, 0, lit ? 3 : -3));
      await hand.pause(2200);
    });
  }, { focus: { x: BRUTE_GIANT.x - 150, y: BRUTE_GIANT.y - 300, w: 300, h: 600 } }),
  opt("drips", null, flip("drips"), { focus: area("drips"), lit: "drips" }),
  opt("drafts", null, draft("drafts"), { focus: [FIRES, area("mouth")] }),
];

export const CAVES_STEPS = Object.freeze([...SHOW, ...SETUP, ...OPTIONS].map((step) => Object.freeze(step)));
