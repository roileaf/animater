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
//
// Every step frames what it shows (seen live: breathing, idle life and hover were tried on 35 px tokens beside the
// settings window, and the giant walked off under it): the giant's walk and the pond are the option steps' focus, the
// small looks on Aria are seen close, the stage cleans the floor (tour-kit cleanFloor: the giant's footprints) and takes
// the practice pond away again.
import { ID } from "../core/model.mjs";
import {
  read, here, waitFor, point, control, quietly, offAndOn, values,
  practiceCreature, practiceToken, resetPracticeTokens, walk, tokenSheet, revealTab, playHere, RUSH, practiceRegion,
  cleanFloor, fieldBeside, settingsEdge, lookAt,
} from "./tour-kit.mjs";
import { demoKit, clickIf, chooseIf, ensure, onField, closeSheet } from "./tour-demo.mjs";
import { optionStep, rowOf } from "./tour-options.mjs";

const TAB = "motion";
const POND = "Animater practice pond";
const rect = (x, y, width, height) => ({ type: "rectangle", x, y, width, height });
// What the chapter's steps play on, in scene pixels: Aria's square (x 1000), her rush, and Brute's square (x 1500)
// grown to a 3x3 giant walking up to three squares east, with the pond under his walk.
const FIELD = Object.freeze({ x: 1000, y: 800, w: 1400, h: 600 });
const view = (ctx, { right = settingsEdge() } = {}) => fieldBeside(ctx, right, { focus: FIELD });
// The open map's right edge while a token sheet stands aside (tour-kit asidePosition: 560 wide, 20 from the edge).
const besideSheet = () => (globalThis.innerWidth ?? 1600) - 600;
// The camera close on a token: breathing, idle life, hover and breath are a few pixels on a token seen whole-field.
const closeOn = (ctx, token, scale = 1.6) => (token ? lookAt(ctx, { x: token.x + 50 * (token.width ?? 1), y: token.y + 50 * (token.height ?? 1) }, { scale, ms: 500 }) : null);
const SOUNDS = "details.animater-movement-sounds";
const SOUND = (key) => `[name="flags.${ID}.movementSound.${key}"]`;
const FLAG = (key) => `[name="flags.${ID}.${key}"]`;
// The chapter's turns, warnings and setting demos (tour-demo.mjs).
const kit = demoKit("Movement and creature life");
const { safe, offOn, each } = kit;
// A row a demo depends on, its world and screen switches turned on through the layer when they are not on already.
async function ensureRow(ctx, key) {
  const row = rowOf(key);
  for (const k of [row?.world, row?.local]) if (k && read(k) !== true) await quietly(ctx, k, true);
}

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
// The practice pond the ripples step makes under the giant's walk, gone again (left, it lay on the field for the
// earth spells step after it).
async function dropPond(ctx) {
  const ids = [...(ctx.scene?.regions ?? [])].filter((r) => r.name === POND).map((r) => r.id);
  if (ids.length) await safe("taking the practice pond away", () => ctx.scene.deleteEmbeddedDocuments?.("Region", ids));
}
// Every step starts from the same field: both tokens back on one square, walking, unlit and without tour flags, Aria
// with a practice NPC actor, the scene not cold, both sheets closed, a clean floor and no pond.
async function stage(hand, ctx) {
  kit.begin(ctx);
  await cleanFloor(ctx);
  await dropPond(ctx);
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
      await view(ctx);
      for (const key of ["idleLife", "idleBreathing", "cameraShake", "afterimages"]) await ensureRow(ctx, key);
      await ensure(ctx, "footfallTremor");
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
      await view(ctx, { right: besideSheet() });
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
      const mine = kit.mine(ctx);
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
        if (!done && mine()) { try { here(stop)?.click?.(); } catch { /* gone */ } }
      }
      await closeSheet(b);
    } },
  { kind: "setup", say: "Its voice is picked there too.",
    show: async (hand, ctx) => {
      await stage(hand, ctx);
      await view(ctx, { right: besideSheet() });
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
      // Her breath on the left, no shadow and the lantern: seen close, with the sheet out of the way.
      await closeOn(ctx, a);
      await onField(() => hand.pause(3000));
      await closeSheet(a);
    } },
];

const opt = (row, field, demo, more = {}) => optionStep(TAB, row, field, demo, { stage, focus: () => FIELD, ...more });
const explain = (row, field) => opt(row, field, async (hand) => { await point(hand, control(field ?? row)); await hand.pause(1500); }, { explainOnly: true });

const OPTIONS = [
  explain("motionPriority", null),
  opt("afterimages", null, (hand, ctx) => offOn(hand, ctx, "afterimages", () => rush(hand, ctx))),
  // Idle life, breath and hover are small: each is seen close on Aria.
  opt("idleLife", null, async (hand, ctx) => { await closeOn(ctx, aria(ctx)); await onField(() => offAndOn(hand, ctx, "idleLife", { off: 2000, on: 3000 })); }),
  opt("idleLife", "idleLifeStrength", async (hand, ctx) => { await closeOn(ctx, aria(ctx)); await onField(() => values(hand, ctx, "idleLifeStrength", [0.5, 2])); }),
  opt("idleLife", "breathVapor", async (hand, ctx) => {
    await coldOn(ctx);
    await closeOn(ctx, aria(ctx));
    await onField(() => offAndOn(hand, ctx, "breathVapor"));
  }),
  opt("idleBreathing", null, async (hand, ctx) => { await closeOn(ctx, aria(ctx)); await onField(() => offAndOn(hand, ctx, "idleBreathing")); }),
  opt("idleHover", null, async (hand, ctx) => {
    const a = aria(ctx);
    if (a) await safe("Aria's flight", () => a.update({ movementAction: "fly" }));
    await closeOn(ctx, a);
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
