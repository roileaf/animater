// Chapter 12 of the welcome tour's Creatures, Movement and creature life. Aria breathes while she waits, a giant Brute's
// steps shake the view and Aria's rush leaves afterimages; then a token's own sheet (its movement sounds, its voice,
// where its breath shows, its shadow and how it holds its light), and every row of the Motion tab and its extras.
//
// Aria gets a practice NPC actor (ctx.doc): idle life, breathing, hover and breath vapour only take a creature. Brute
// stays actorless, so his footstep weight comes from his token's width (a 3x3 Brute steps as a Huge one). Every stage
// puts both back (tour-kit resetPracticeTokens: size, flying, light and the tour's token flags; here also the torch
// animation the light step gives Aria), clears the practice scene's cold, and closes both sheets without saving. Only
// the breath and light step submits a sheet: Aria's own (a practice token), whose actor breathes so her breath shows. Settings go through ctx.set; option steps carry no
// `say` (their caption is the setting's own).
import { Interrupted } from "../ui/tour-engine.mjs";
import { ID } from "../core/model.mjs";
import {
  read, here, waitFor, point, control, quietly, setting, SETTINGS, offAndOn, values, onCanvas, appOf,
  practiceCreature, practiceToken, resetPracticeTokens, walk, tokenSheet, revealTab, playHere, RUSH, practiceRegion,
} from "./tour-kit.mjs";
import { optionStep, rowOf } from "./tour-options.mjs";

const TAB = "motion";
const POND = "Animater practice pond";
const rect = (x, y, width, height) => ({ type: "rectangle", x, y, width, height });
const SOUNDS = "details.animater-movement-sounds";
const SOUND = (key) => `[name="flags.${ID}.movementSound.${key}"]`;
const FLAG = (key) => `[name="flags.${ID}.${key}"]`;
const quiet = (what, error) => console.warn(`Animater | tour: a Movement and creature life step went on without ${what}`, error);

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
// A field chosen only when it is on screen (the hand's choose on a missing one would end the step).
async function chooseIf(hand, sel, value) {
  if (!here(sel)) return false;
  await hand.choose(sel, value);
  return true;
}
// A setting a demo changed, put back through the layer when Next, Back or Stop cut it short (never clicked back), and
// only while no later run of the play has begun: a late put-back after Back or Replay would undo what the new run set.
async function keeping(ctx, key, fn) {
  const was = read(key);
  const mine = current.get(ctx);
  let done = false;
  try { await fn(was); done = true; } finally {
    if (!done && was !== undefined && (mine?.() ?? true)) { try { await quietly(ctx, key, was); } catch { /* stopped: the layer restores it */ } }
  }
}
// Off with a look, then on with a look, then back to what it was if it wasn't on.
const offOn = (hand, ctx, key, look) => keeping(ctx, key, async (was) => {
  await setting(hand, ctx, key, false);
  await look(false);
  await setting(hand, ctx, key, true);
  await look(true);
  if (was === false) await setting(hand, ctx, key, false);
});
// Each value with its own look, then back to what it was.
const each = (hand, ctx, key, list, look) => keeping(ctx, key, async (was) => {
  for (const value of list) { await setting(hand, ctx, key, value); await look(value); }
  if (was !== undefined && was !== list.at(-1)) await setting(hand, ctx, key, was);
});
// The settings window beside the field: the one window a canvas demo keeps on screen.
const keepers = () => [appOf(here(SETTINGS))].filter(Boolean);
const onField = (fn) => onCanvas(fn, { keep: keepers() });
// A row a demo depends on, its world and screen switches turned on through the layer when they are not on already.
async function ensureRow(ctx, key) {
  const row = rowOf(key);
  for (const k of [row?.world, row?.local]) if (k && read(k) !== true) await quietly(ctx, k, true);
}

// ---- the chapter's turns: Back and Replay start the next run while a cut-short one still sleeps in a pause; a run is
// stale once a later step of the same play has begun, and its late stop is skipped.
const turns = new WeakMap();
function begin(ctx) {
  const mine = (turns.get(ctx) ?? 0) + 1;
  turns.set(ctx, mine);
  return () => turns.get(ctx) === mine;
}
const current = new WeakMap();

// ---- the creatures and the field
const brute = (ctx) => practiceToken(ctx, "Brute");
const aria = (ctx) => practiceToken(ctx, "Aria");
// The practice scene's own climate (Scene configuration's Animater climate), cold so breath shows.
const coldOn = (ctx) => safe("the cold", () => ctx.scene.update({ [`flags.${ID}.cold`]: "cold" }));
async function coldOff(ctx) {
  if (ctx.scene?.flags?.[ID]?.cold === undefined) return;
  const Gone = globalThis.foundry?.data?.operators?.ForcedDeletion;
  await ctx.scene.update(Gone ? { [`flags.${ID}.cold`]: new Gone() } : { [`flags.${ID}.-=cold`]: null });
}
// A practice token's sheet closed without saving (closing a token's sheet never submits it).
async function closeSheet(token) {
  const sheet = token?.sheet;
  if (sheet?.rendered) { try { await sheet.close?.(); } catch { /* closed */ } }
}
// Every step starts from the same field: both tokens back on one square, walking, unlit and without tour flags, Aria
// with a practice NPC actor, the scene not cold and both sheets closed.
async function stage(hand, ctx) {
  current.set(ctx, begin(ctx));
  await closeSheet(brute(ctx));
  await closeSheet(aria(ctx));
  await resetPracticeTokens(ctx);
  // The torch the light step gives Aria (resetPracticeTokens puts back only dim and bright).
  for (const t of [aria(ctx), brute(ctx)]) if (t?.light?.animation?.type) await t.update({ "light.animation.type": null });
  await practiceCreature(ctx, "Aria");
  await coldOff(ctx);
}
// Brute as a 3x3 giant on his own square: his steps weigh as a Huge creature's.
async function giant(ctx) {
  await resetPracticeTokens(ctx);
  const b = brute(ctx);
  if (b) await b.update({ width: 3, height: 3 });
  return b;
}
// The giant walking `squares` to the right, along the pond's top edge, and a look at the field.
const giantWalks = (hand, ctx, squares = 2, ms = 2500) => onField(async () => {
  const b = await giant(ctx);
  if (b) await safe("Brute's walk", () => walk(b, squares, 0));
  await hand.pause(ms);
});
// Aria back on her square and rushing, with a look at it.
const rush = (hand, ctx, ms = 2200) => onField(async () => {
  await resetPracticeTokens(ctx);
  await playHere(RUSH, { source: aria(ctx) });
  await hand.pause(ms);
});
const pond = (ctx) => safe("the practice pond", () => practiceRegion(ctx, POND, { shapes: [rect(1400, 1100, 600, 300)], flags: { [ID]: { floor: "water" } } }));

// ---- the chapter
const SHOW = [
  { kind: "show", say: "Creatures breathe while they wait, a giant's steps shake the view, and a dash leaves afterimages.",
    show: async (hand, ctx) => {
      await stage(hand, ctx);
      for (const key of ["idleLife", "idleBreathing", "cameraShake", "afterimages"]) await ensureRow(ctx, key);
      if (read("footfallTremor") !== true) await quietly(ctx, "footfallTremor", true);
      await onField(async () => {
        await hand.pause(2500);
        const b = await giant(ctx);
        if (b) await safe("Brute's walk", () => walk(b, 3, 0));
        await hand.pause(3000);
        await playHere(RUSH, { source: aria(ctx) });
        await hand.pause(2500);
      });
    } },
];

const SETUP = [
  { kind: "setup", say: "A token's sheet holds its movement sounds: gait, body, weight and tremor, with four steps to try.",
    show: async (hand, ctx) => {
      await stage(hand, ctx);
      const b = brute(ctx);
      if (!b) return;
      const root = await tokenSheet(hand, ctx, b, "appearance");
      if (!root) return;
      const box = `${root} ${SOUNDS}`;
      if (!(await waitFor(hand, box, 10))) return;
      await revealTab(hand, root, SOUNDS);
      if (!here(box)?.open) await clickIf(hand, `${box} > summary`, 5);
      await chooseIf(hand, `${box} ${SOUND("gait")}`, "hooves");
      await chooseIf(hand, `${box} ${SOUND("body")}`, "metal");
      await chooseIf(hand, `${box} ${SOUND("weight")}`, "1.6");
      await chooseIf(hand, `${box} ${SOUND("tremor")}`, "1.5");
      await chooseIf(hand, `${box} select[data-movement-floor]`, "stone");
      const stop = `${box} button[data-movement-stop]`;
      const mine = current.get(ctx);
      let done = false;
      try {
        // Four steps at the view's centre, on this screen only, from the unsaved choices.
        if (await clickIf(hand, `${box} button[data-movement-preview]`, 5)) {
          await hand.pause(3500);
          await clickIf(hand, stop, 5);
        }
        done = true;
      } finally {
        // Cut short, the preview stops (only while no later step has begun).
        if (!done && (mine?.() ?? true)) { try { here(stop)?.click?.(); } catch { /* gone */ } }
      }
      await closeSheet(b);
    } },
  { kind: "setup", say: "Its voice is picked there too.",
    show: async (hand, ctx) => {
      await stage(hand, ctx);
      const b = brute(ctx);
      if (!b) return;
      const root = await tokenSheet(hand, ctx, b, "appearance");
      if (!root) return;
      const voice = `${root} select${FLAG("voice")}`;
      if (!(await waitFor(hand, voice, 10))) return;
      await revealTab(hand, root, `select${FLAG("voice")}`);
      await hand.choose(voice, "brute");
      // A take of the cry on this screen only: a short one-shot (AudioHelper.play) the sheet keeps no handle to, so there
      // is nothing to stop if the step is cut short.
      if (await clickIf(hand, `${root} button[data-animater-voice-preview="hurt"]`, 5)) await hand.pause(1500);
      if (await clickIf(hand, `${root} button[data-animater-voice-preview="death"]`, 5)) await hand.pause(1800);
      await closeSheet(b);
    } },
  { kind: "setup", say: "Where its breath shows in the cold, whether it casts a shadow, and how it holds its light.",
    show: async (hand, ctx) => {
      await stage(hand, ctx);
      // Aria's sheet: her practice actor breathes, so the breath she is given shows in the cold.
      const a = aria(ctx);
      if (!a) return;
      // The light fields show only for a token with a light, with held torches on.
      await a.update({ light: { dim: 4, bright: 2, animation: { type: "torch" } } });
      await quietly(ctx, "heldTorches", true);
      const root = await tokenSheet(hand, ctx, a, "appearance");
      if (!root) return;
      const breath = `${root} select${FLAG("breathFrom")}`, shadow = `${root} input${FLAG("noShadow")}`;
      if (await waitFor(hand, breath, 10)) {
        await revealTab(hand, root, `select${FLAG("breathFrom")}`);
        await hand.choose(breath, "left");
      }
      if (here(shadow) && !here(shadow).checked) await hand.tick(shadow);
      const lightAs = `${root} select${FLAG("lightAs")}`, held = `${root} select${FLAG("torchHand")}`;
      if (here(lightAs)) {
        await revealTab(hand, root, `select${FLAG("lightAs")}`);
        await hand.choose(lightAs, "lantern");
        await chooseIf(hand, held, "left");
      }
      // Saved on the practice token only; the next stage drops the flags and the light.
      await clickIf(hand, `${root} button[type="submit"]`, 5);
      await coldOn(ctx);
      await onField(() => hand.pause(3000));
      await closeSheet(a);
    } },
];

const opt = (row, field, demo, more = {}) => optionStep(TAB, row, field, demo, { stage, ...more });
const explain = (row, field) => opt(row, field, async (hand) => { await point(hand, control(field ?? row)); await hand.pause(1500); }, { explainOnly: true });

const OPTIONS = [
  explain("motionPriority", null),
  opt("afterimages", null, (hand, ctx) => offOn(hand, ctx, "afterimages", () => rush(hand, ctx))),
  opt("idleLife", null, (hand, ctx) => onField(() => offAndOn(hand, ctx, "idleLife", { off: 2000, on: 3000 }))),
  opt("idleLife", "idleLifeStrength", (hand, ctx) => onField(() => values(hand, ctx, "idleLifeStrength", [0.5, 2]))),
  opt("idleLife", "breathVapor", async (hand, ctx) => {
    await coldOn(ctx);
    await onField(() => offAndOn(hand, ctx, "breathVapor"));
  }),
  opt("idleBreathing", null, (hand, ctx) => onField(() => offAndOn(hand, ctx, "idleBreathing"))),
  opt("idleHover", null, async (hand, ctx) => {
    const a = aria(ctx);
    if (a) await safe("Aria's flight", () => a.update({ movementAction: "fly" }));
    await onField(() => offAndOn(hand, ctx, "idleHover"));
  }),
  opt("cameraShake", null, (hand, ctx) => offOn(hand, ctx, "cameraShake", () => giantWalks(hand, ctx, 2))),
  opt("cameraShake", "cameraShakeStrength", (hand, ctx) => each(hand, ctx, "cameraShakeStrength", [0.5, 3], () => giantWalks(hand, ctx, 2))),
  opt("cameraShake", "footfallTremor", (hand, ctx) => offOn(hand, ctx, "footfallTremor", () => giantWalks(hand, ctx, 2))),
  opt("cameraShake", "giantRipples", async (hand, ctx) => {
    await pond(ctx);
    await offOn(hand, ctx, "giantRipples", () => giantWalks(hand, ctx, 3, 3000));
  }),
  explain("cameraShake", "earthSpells"),
];

export const MOVEMENT_LIFE_STEPS = Object.freeze([...SHOW, ...SETUP, ...OPTIONS].map((step) => Object.freeze(step)));
