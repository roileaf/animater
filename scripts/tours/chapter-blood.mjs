// Chapter 11 of the welcome tour's Creatures, Blood. Aria strikes Brute and he bleeds on the floor and drips as he
// walks, then the Blood palette in the Animater controls (Splat and Clear; Bake is only pointed at, since it saves a
// picture to the world's files), a token's own blood colour, and every row of the Blood tab and its extras, each live.
//
// Brute gets a practice NPC actor (ctx.doc) so his HP can drop through the real updateActor path: each hit draws its
// blood on this screen only (floor blood checks the viewed scene). Every stage puts him back (tour-kit
// resetPracticeTokens drops the blood colour the sheet step saves, restoreCreatures), wipes the floor blood this screen
// drew, and turns "Splatter decides" off through ctx.set where Splatter is active: with it on, Animater's own floor
// blood is off and Splat would call Splatter's unmuted code. Settings go through ctx.set, the rain through ctx.clock;
// option steps carry no `say` (their caption is the setting's own).
import { ID } from "../core/model.mjs";
import { Interrupted } from "../ui/tour-engine.mjs";
import { hpState } from "../systems/hp-state.mjs";
import { BLOOD_TYPES, DEFAULT_BLOOD, creatureBloodType } from "../engines/motion/blood-colors.mjs";
import { RAIN } from "./chapter-weather.mjs";
import {
  read, here, waitFor, point, control, quietly, setting, SETTINGS, tool, animaterControls, appOpen, closeApp, onCanvas, appOf, api,
  practiceCreature, practiceToken, setHp, restoreCreatures, resetPracticeTokens, selectOnly, releaseAll, walk, tokenSheet, revealTab,
  playHere, STRIKE, practiceRegion,
} from "./tour-kit.mjs";
import { optionStep } from "./tour-options.mjs";

const TAB = "blood";
const TOOL = "animaterBlood";
const PALETTE_TITLE = "Blood (Animater)";
const BUTTON = (action) => `button[data-action="${action}"]`;
const MENU = `${SETTINGS} [data-menu="bloodColorsMenu"]`;
const COLORS_ID = "animater-blood-colors";
const COLORS = `#${COLORS_ID}`;
const POND = "Animater practice pond";
const rect = (x, y, width, height) => ({ type: "rectangle", x, y, width, height });
const quiet = (what, error) => console.warn(`Animater | tour: a Blood step went on without ${what}`, error);

// Something optional that may not be there (another system, no canvas): Next, Back and Stop (Interrupted) still end
// the step, anything else is only noted.
async function safe(what, fn) {
  try { return await fn(); } catch (error) {
    if (error instanceof Interrupted) throw error;
    quiet(what, error);
    return undefined;
  }
}
// A click only on something on screen: a click on a missing element would end the step.
async function clickIf(hand, sel, tries = 10) {
  if (!(await waitFor(hand, sel, tries))) return false;
  await hand.click(sel);
  return true;
}
// A setting a demo changed, put back through the layer when Next, Back or Stop cut it short (never clicked back), and
// only while no later run of the play has begun: a late put-back after Back or Replay would undo what the new run set.
async function keeping(ctx, keys, fn) {
  const was = keys.map((key) => [key, read(key)]);
  const mine = current.get(ctx);
  let done = false;
  try { await fn(); done = true; } finally {
    if (!done && (mine?.() ?? true)) for (const [key, value] of was) if (value !== undefined) { try { await quietly(ctx, key, value); } catch { /* stopped: the layer restores it */ } }
  }
}
// Off with a look, then on with a look (`look(on)`), then back to what it was if it wasn't on.
async function offOn(hand, ctx, key, look) {
  await keeping(ctx, [key], async () => {
    const was = read(key);
    await setting(hand, ctx, key, false);
    await look(false);
    await setting(hand, ctx, key, true);
    await look(true);
    if (was === false) await setting(hand, ctx, key, false);
  });
}
// Each value with its own look, then back to what it was.
async function each(hand, ctx, key, list, look) {
  await keeping(ctx, [key], async () => {
    const was = read(key);
    for (const value of list) { await setting(hand, ctx, key, value); await look(value); }
    if (was !== undefined && was !== list.at(-1)) await setting(hand, ctx, key, was);
  });
}
// The settings window beside the field: the one window a canvas demo keeps on screen.
const keepers = () => [appOf(here(SETTINGS))].filter(Boolean);
const onField = (fn) => onCanvas(fn, { keep: keepers() });
// A setting a demo depends on, turned on through the layer when it is not on already.
async function ensure(ctx, key, value = true) {
  if (read(key) !== value) await quietly(ctx, key, value);
}

// ---- the chapter's turns: Back and Replay start the next run while a cut-short one still sleeps in a pause; a run is
// stale once a later step of the same play has begun, and its late put-back is skipped.
const turns = new WeakMap();
function begin(ctx) {
  const mine = (turns.get(ctx) ?? 0) + 1;
  turns.set(ctx, mine);
  return () => turns.get(ctx) === mine;
}
const current = new WeakMap();

// ---- Brute, his health and the floor
const brute = (ctx) => practiceToken(ctx, "Brute");
const aria = (ctx) => practiceToken(ctx, "Aria");
const floorBlood = () => { try { return api()?.debug?.floorBlood ?? null; } catch { return null; } };
const wipeFloor = () => { try { floorBlood()?.clear?.(); } catch { /* nothing drawn */ } };
// The rain the washing demo shows, dropped by the next stage (a step cut short by Next never puts it back itself).
const rained = new WeakSet();
function rain(ctx, on) {
  if (on) { rained.add(ctx); ctx.clock({ weather: RAIN }); return; }
  rained.delete(ctx);
  ctx.clock({ weather: null });
}
// The blood Splat dressed the practice scene with (and any kept blood), wiped as Clear wipes it but only from the
// practice scene's flags: nothing is sent, so other screens are never told.
async function clearDressed(ctx) {
  const own = ctx.scene?.flags?.[ID] ?? {};
  if (!own.bloodDressed?.length && !own.bloodKept?.length) return;
  await safe("the splatted blood", () => ctx.scene.update({ [`flags.${ID}.bloodDressed`]: [], [`flags.${ID}.bloodKept`]: [] }));
}
// Every step starts from the same field: Brute back with a practice NPC actor at full health, automatic play on, no
// floor blood drawn, Animater's own blood deciding, no rain and nothing selected.
async function stage(hand, ctx) {
  current.set(ctx, begin(ctx));
  await resetPracticeTokens(ctx);
  await practiceCreature(ctx, "Brute");
  await restoreCreatures(ctx);
  await quietly(ctx, "automatic", true);
  await clearDressed(ctx);
  wipeFloor();
  if (globalThis.game?.modules?.get?.("splatter")?.active && read("splatterSync")) await quietly(ctx, "splatterSync", false);
  if (rained.has(ctx)) rain(ctx, false);
  releaseAll();
}
// Brute's health as a share of his maximum, else null.
function shareOf(actor) {
  const state = hpState(actor, globalThis.game?.system?.id ?? "");
  if (!state || !(state.max > 0)) return null;
  return state.marked ? 1 - state.value / state.max : state.value / state.max;
}
// Brute's health set to a share of his maximum, through the real updateActor path.
const hurtTo = (ctx, left) => safe("Brute's health", () => setHp(brute(ctx)?.actor, left));
// A hit with no readable health does nothing: said once, so a demo that shows nothing can be traced.
let noHealthSaid = false;
// A hit: 15% of his health off. One that would drop him heals him first (the kill path is Combat drama's).
async function hit(ctx) {
  const actor = brute(ctx)?.actor, now = shareOf(actor);
  if (now === null) {
    if (!noHealthSaid) { noHealthSaid = true; console.warn("Animater | tour: Brute has no health the Blood chapter can read, so its hits draw no blood"); }
    return;
  }
  let from = now;
  if (from - 0.15 < 0.05) { await hurtTo(ctx, 1); from = 1; }
  await hurtTo(ctx, from - 0.15);
}
// A hit, and a look at the floor.
const hitLook = (hand, ctx, ms = 2000) => onField(async () => { await hit(ctx); await hand.pause(ms); });
// Drips need a wounded creature and "Wounded creatures drip blood" on outside combat.
const dripping = (ctx) => ensure(ctx, "bloodDrops", "always");
// Brute, wounded, back on his square and walking three squares.
async function bruteWalks(hand, ctx, ms = 3000) {
  await resetPracticeTokens(ctx);
  await onField(async () => {
    const b = brute(ctx);
    if (b) await safe("Brute's walk", () => walk(b, 3, 0));
    await hand.pause(ms);
  });
}

// The two Blood colours rows the menu demo edits: the type Brute bleeds (as the module reads it: his traits or type,
// then his name; a type with no row of its own is the "Anything else" row), and another row to bleed nothing.
export function colourRows(ctx) {
  let type = "default";
  try { type = creatureBloodType({ system: globalThis.game?.system?.id ?? "", actor: brute(ctx)?.actor ?? null, name: brute(ctx)?.name ?? "Brute" }); } catch { /* the default row */ }
  if (!Object.hasOwn(DEFAULT_BLOOD, type)) type = "default";
  const other = BLOOD_TYPES.map(({ key }) => key).find((key) => key !== type && key !== "default");
  return [type, other];
}
// ---- the Blood palette: a DialogV2 the control's button opens, found by its title and closed with the tour
const paletteApp = () => [...(globalThis.foundry?.applications?.instances?.values?.() ?? [])].find((a) => a?.rendered && a.options?.window?.title === PALETTE_TITLE) ?? null;
const closePalette = () => { try { void paletteApp()?.close?.(); } catch { /* closed */ } };
// The palette open (the one on screen, else opened from the controls): its root selector, else null.
async function palette(hand, ctx) {
  for (const key of ["toolSplatBlood", "toolClearBlood", "toolBakeBlood"]) if (read(key) === false) await quietly(ctx, key, true);
  if (!paletteApp()) {
    await animaterControls(hand, TOOL);
    if (!(await clickIf(hand, tool(TOOL), 20))) return null;
  }
  for (let i = 0; i < 30; i++) {
    const app = paletteApp();
    if (app) {
      ctx.track?.(app);
      const sel = `#${app.id}`;
      if (await waitFor(hand, sel, 10)) return sel;
      return null;
    }
    await hand.pause(100);
  }
  return null;
}

// ---- the chapter
const SHOW = [
  { kind: "show", say: "Each blow leaves blood on the floor, and a wounded Brute drips it as he walks.",
    show: async (hand, ctx) => {
      await stage(hand, ctx);
      await ensure(ctx, "bloodTrail");
      await dripping(ctx);
      await onField(async () => {
        await playHere(STRIKE, { source: aria(ctx), targets: [brute(ctx)] });
        await hand.pause(700);
        await hurtTo(ctx, 0.4);
        await hand.pause(1500);
        const b = brute(ctx);
        if (b) await safe("Brute's walk", () => walk(b, 3, 0));
        await hand.pause(3500);
      });
    } },
];

const SETUP = [
  { kind: "setup", say: "The <b>Blood</b> button splats blood around the selected tokens or clears it. Bake into the scene saves a picture to the world, so here it is only pointed at.",
    show: async (hand, ctx) => {
      await stage(hand, ctx);
      const b = brute(ctx);
      if (!b) return;
      await ensure(ctx, "bloodTrail");
      const mine = current.get(ctx);
      try {
        let sel = await palette(hand, ctx);
        if (!sel) return;
        // Bake uploads a picture to the world's files: pointed at, never clicked.
        await point(hand, `${sel} ${BUTTON("toolBakeBlood")}`);
        await hand.pause(1200);
        selectOnly(b);
        if (await clickIf(hand, `${sel} ${BUTTON("toolSplatBlood")}`, 5)) await onField(() => hand.pause(2000));
        sel = await palette(hand, ctx);
        if (sel && await clickIf(hand, `${sel} ${BUTTON("toolClearBlood")}`, 5)) await onField(() => hand.pause(1500));
      } finally {
        if (mine?.() ?? true) {
          closePalette();
          releaseAll();
          // Cut short between Splat and Clear: the splatted blood goes too (the next stage would wipe it as well).
          try { await clearDressed(ctx); } catch { /* stopped: the practice scene goes with the tour */ }
        }
      }
    } },
  { kind: "setup", say: "A token can bleed its own colour, set on its sheet.",
    show: async (hand, ctx) => {
      await stage(hand, ctx);
      const b = brute(ctx);
      if (!b) return;
      await ensure(ctx, "bloodTrail");
      const root = await tokenSheet(hand, ctx, b, "appearance");
      if (root) {
        const mode = `${root} select[data-animater-blood-mode]`, colour = `${root} input[data-animater-blood-color]`;
        if (await waitFor(hand, mode, 10)) {
          await revealTab(hand, root, "[data-animater-blood-mode]");
          await hand.choose(mode, "color");
          if (here(colour)) await hand.choose(colour, "#3355ff");
          // Saved on the practice token (flags.animater.bloodColor); the next stage drops it.
          await clickIf(hand, `${root} button[type="submit"]`, 5);
        }
      }
      await hitLook(hand, ctx, 2000);
    } },
];

const opt = (row, field, demo, more = {}) => optionStep(TAB, row, field, demo, { stage, ...more });
const explain = (row, field) => opt(row, field, async (hand) => { await point(hand, control(field)); await hand.pause(1500); }, { explainOnly: true });

const OPTIONS = [
  // The menu: the colour of the row Brute bleeds changed and another row bleeding nothing, saved (the layer keeps it on
  // this screen); the hit after it bleeds the new colour.
  opt("bloodColorsMenu", null, async (hand, ctx) => {
    const mine = current.get(ctx);
    try {
      if (!(await clickIf(hand, MENU))) return;
      if (!(await appOpen(hand, ctx, COLORS_ID))) return;
      const [first, second] = colourRows(ctx);
      const colour = `${COLORS} .an-blood-row[data-blood-type="${first}"] input[name="color-${first}"]`;
      const none = `${COLORS} .an-blood-row[data-blood-type="${second}"] input[name="none-${second}"]`;
      if (here(colour)) await hand.choose(colour, "#2f6bd8");
      if (here(none) && !here(none).checked) await hand.tick(none);
      await clickIf(hand, `${COLORS} button[type="submit"]`, 5);
    } finally {
      if (mine?.() ?? true) await closeApp(COLORS_ID);
    }
    await hitLook(hand, ctx, 2200);
  }),
  opt("bloodTrail", null, (hand, ctx) => offOn(hand, ctx, "bloodTrail", () => hitLook(hand, ctx, 1800))),
  opt("bloodTrail", "bloodDrops", async (hand, ctx) => {
    await hurtTo(ctx, 0.3);
    await each(hand, ctx, "bloodDrops", ["never", "always"], () => bruteWalks(hand, ctx));
  }),
  opt("bloodTrail", "floorBloodAmount", (hand, ctx) => each(hand, ctx, "floorBloodAmount", [0.3, 2], async () => { wipeFloor(); await hitLook(hand, ctx, 2000); })),
  opt("bloodTrail", "bloodDripAmount", async (hand, ctx) => {
    await dripping(ctx);
    await hurtTo(ctx, 0.3);
    await each(hand, ctx, "bloodDripAmount", [0.3, 2], async () => { wipeFloor(); await bruteWalks(hand, ctx); });
  }),
  // Twenty seconds: the hit's blood starts fading within the look.
  opt("bloodTrail", "floorBloodSeconds", (hand, ctx) => each(hand, ctx, "floorBloodSeconds", [20], () => hitLook(hand, ctx, 6000))),
  explain("bloodTrail", "floorBloodForever"),
  opt("bloodTrail", "bloodWashes", async (hand, ctx) => {
    // The rain shows and comes in fast.
    await ensure(ctx, "weatherOnMap");
    if (Number(read("weatherFade")) !== 1) await quietly(ctx, "weatherFade", 1);
    const mine = current.get(ctx);
    try {
      await each(hand, ctx, "bloodWashes", [true, false], () => onField(async () => {
        wipeFloor();
        await hit(ctx);
        await hand.pause(800);
        rain(ctx, true);
        await hand.pause(4000);
        rain(ctx, false);
      }));
    } finally {
      if ((mine?.() ?? true) && rained.has(ctx)) { try { rain(ctx, false); } catch { /* stopped: the clock goes with the tour */ } }
    }
  }),
  // Brute stands in the practice pond: his blood clouds the water.
  opt("bloodTrail", "bloodInWater", async (hand, ctx) => {
    await safe("the practice pond", () => practiceRegion(ctx, POND, { shapes: [rect(1400, 700, 400, 300)], flags: { animater: { floor: "water" } } }));
    await offOn(hand, ctx, "bloodInWater", async () => { wipeFloor(); await hitLook(hand, ctx, 2200); });
  }),
  // Wet blood on Aria's next square, and Aria walking through it.
  opt("bloodTrail", "bloodFootprints", (hand, ctx) => each(hand, ctx, "bloodFootprints", [true, false], async () => {
    await resetPracticeTokens(ctx);
    wipeFloor();
    const a = aria(ctx);
    if (!a) return;
    await onField(async () => {
      try { floorBlood()?.hit?.({ at: { x: a.x + 150, y: a.y + 50 }, type: "slashing", share: 0.6 }); } catch (error) { quiet("the blood to step in", error); }
      await hand.pause(800);
      await safe("Aria's walk", () => walk(a, 3, 0));
      await hand.pause(2800);
    });
  })),
  opt("woundBloodAmount", null, async (hand, ctx) => {
    await hurtTo(ctx, 0.3);
    await each(hand, ctx, "woundBloodAmount", [0.3, 2], () => onField(() => hand.pause(2200)));
  }),
  // The wounded look on Brute's sheet portrait.
  opt("bloodOnPortraits", null, async (hand, ctx) => {
    await hurtTo(ctx, 0.3);
    const sheet = brute(ctx)?.actor?.sheet ?? null;
    const mine = current.get(ctx);
    try {
      if (sheet?.render) {
        await safe("Brute's sheet", () => sheet.render({ force: true }));
        ctx.track?.(sheet);
      }
      // The sheet draws its portrait again with each change.
      await offOn(hand, ctx, "bloodOnPortraits", async () => { if (sheet?.rendered) await safe("Brute's sheet", () => sheet.render()); await hand.pause(2200); });
    } finally {
      if ((mine?.() ?? true) && sheet?.rendered) { try { await sheet.close?.(); } catch { /* closed */ } }
    }
  }),
];

export const BLOOD_STEPS = Object.freeze([...SHOW, ...SETUP, ...OPTIONS].map((step) => Object.freeze(step)));
