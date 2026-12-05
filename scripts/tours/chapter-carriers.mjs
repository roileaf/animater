// Chapter 14 of the welcome tour's Creatures, Carriers. Aria and Brute climb aboard a practice wagon and ride along
// with it; then the wagon's own sheet (what kind of carrier, its look, its seats, stowing), loading and unloading from
// its HUD and from the Carrier tool, getting off by being dragged clear, and every row the chapter claims, each live.
//
// The wagon is a Token made once on the practice scene (ctx.scene), with no actor: the only document this chapter
// makes. Loading, riding and unloading are plain token updates Animater makes itself (the acting GM's hooks): its
// `aboard` list on the wagon, `ridingOn` on each passenger, all on the practice scene, so nothing lands on a real token.
// Only Aria and Brute are ever selected, and only the wagon targeted, both let go by every stage and by a tracked closer
// (Stop). Every stage empties the wagon first (so moving its riders back is not a drop-off), puts Aria and Brute back
// (resetPracticeTokens drops ridingOn) and the wagon on its square as a plain wagon. Only the wagon's own sheet is
// ever submitted; closing a sheet never saves. Settings go through ctx.set; option steps carry no `say` (their caption
// is the setting's own).
import { ID } from "../core/model.mjs";
import { Interrupted } from "../ui/tour-engine.mjs";
import {
  read, here, waitFor, point, quietly, setting, SETTINGS, tool, animaterControls, onCanvas, appOf,
  practiceToken, resetPracticeTokens, selectOnly, releaseAll, tokenSheet, revealTab, tokenHud,
} from "./tour-kit.mjs";
import { optionStep } from "./tour-options.mjs";

const TAB = "scenes";
export const WAGON = "Animater practice wagon";
const HOME = Object.freeze({ x: 1200, y: 1100 });
const TOOL = "animaterCarry";
const CARRY = `#token-hud [data-action="${ID}-carry"]`;
const FIELD = (key) => `[name="flags.${ID}.${key}"]`;
const quiet = (what, error) => console.warn(`Animater | tour: a Carriers step went on without ${what}`, error);

// Something optional that may not be there (no canvas): Next, Back and Stop (Interrupted) still end the step, anything
// else is only noted.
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
    for (const [i, value] of list.entries()) { await setting(hand, ctx, key, value); await look(value, i); }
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
// The wagon's rumble heard on this screen: carriers on (without them the HUD has no people button and nothing loads),
// Animater's sounds and carrier sounds on, for everyone and here.
async function heard(ctx) {
  for (const key of ["carriers", "animaterSounds", "animaterSoundsLocal", "carrierSounds", "carrierSoundsLocal"]) await ensure(ctx, key);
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
// Selection and targets let go when the tour stops: handed to ctx.track once per step that selects or targets.
const tracking = new WeakMap();
function holdSelection(ctx) {
  const turn = turns.get(ctx);
  if (tracking.get(ctx) === turn) return;
  tracking.set(ctx, turn);
  ctx.track?.({ close: releaseAll });
}

// ---- the wagon and its riders
const aria = (ctx) => practiceToken(ctx, "Aria");
const brute = (ctx) => practiceToken(ctx, "Brute");
const wagonHere = (ctx) => practiceToken(ctx, WAGON);
const forget = (key) => {
  const Gone = globalThis.foundry?.data?.operators?.ForcedDeletion;
  return Gone ? [`flags.${ID}.${key}`, new Gone()] : [`flags.${ID}.-=${key}`, null];
};
// The practice wagon on the practice scene, made once by name (Back and Replay find the same one): a two-square token
// with no actor, marked a wagon that wears the wagon look. Null if it could not be made.
async function wagon(ctx) {
  const found = wagonHere(ctx);
  if (found) return found;
  const [made] = (await safe("the practice wagon", () => ctx.scene?.createEmbeddedDocuments?.("Token", [{
    name: WAGON, x: HOME.x, y: HOME.y, width: 2, height: 1, texture: { src: "icons/svg/mystery-man.svg" }, actorLink: false,
    flags: { [ID]: { carrier: "wagon", carrierLook: "wagon" } },
  }]))) ?? [];
  return made ?? null;
}
const aboardOf = (w) => w?.flags?.[ID]?.aboard ?? [];
// The token HUD closed (it follows the token it is bound to, over the ride).
const hudOff = () => { try { globalThis.canvas?.tokens?.hud?.close?.(); } catch { /* closed */ } };
// A practice token's sheet closed without saving (closing a token's sheet never submits it).
async function closeSheet(token) {
  const sheet = token?.sheet;
  if (sheet?.rendered) { try { await sheet.close?.(); } catch { /* closed */ } }
}
// Whether the wagon is on the canvas now: the HUD and the targets act on the canvas's own tokens.
const onScreen = (ctx, w) => !!w?.object && (globalThis.canvas?.scene ?? ctx.scene) === ctx.scene;
// Every step starts from the same field: the wagon empty first (its riders moved back are then nobody's drop-off), Aria
// and Brute on their squares with no ridingOn, the wagon on its square as a plain wagon, its sheet and the HUD closed,
// and nothing selected or targeted.
async function stage(hand, ctx) {
  current.set(ctx, begin(ctx));
  releaseAll();
  hudOff();
  const w = await wagon(ctx);
  await closeSheet(w);
  if (w && aboardOf(w).length) await safe("the wagon's list", () => w.update(Object.fromEntries([forget("aboard")])));
  await resetPracticeTokens(ctx);
  if (!w) return;
  const change = {};
  if (w.x !== HOME.x) change.x = HOME.x;
  if (w.y !== HOME.y) change.y = HOME.y;
  if (w.width !== 2) change.width = 2;
  if (w.height !== 1) change.height = 1;
  if (w.hidden) change.hidden = false;
  const own = w.flags?.[ID] ?? {};
  if (own.carrier !== "wagon") change[`flags.${ID}.carrier`] = "wagon";
  if (own.carrierLook !== "wagon") change[`flags.${ID}.carrierLook`] = "wagon";
  for (const key of ["aboard", "carrierSeats", "carrierStow"]) {
    if (own[key] === undefined) continue;
    const [path, gone] = forget(key);
    change[path] = gone;
  }
  if (Object.keys(change).length) await safe("the wagon's place", () => w.update(change));
}
// Wait until the wagon's list says `loaded` (Animater writes it a moment after the click). False if it never does.
async function settle(hand, w, loaded, tries = 20) {
  for (let i = 0; i < tries; i++) {
    if ((aboardOf(w).length > 0) === loaded) return true;
    await hand.pause(100);
  }
  return false;
}
// The HUD shown on the wagon: its root selector, else null.
async function hudOn(hand, ctx, w) {
  if (!onScreen(ctx, w)) return null;
  return tokenHud(hand, ctx, w);
}
// Aria and Brute selected, the wagon's HUD, and its people button: they climb aboard. Then the HUD closes.
async function loadViaHud(hand, ctx) {
  const w = await wagon(ctx);
  if (!w) return false;
  holdSelection(ctx);
  if (!onScreen(ctx, w)) return false;
  selectOnly(aria(ctx), brute(ctx));
  if (!(await hudOn(hand, ctx, w))) return false;
  const clicked = await clickIf(hand, CARRY, 10);
  if (clicked) await settle(hand, w, true);
  hudOff();
  return clicked;
}
// The wagon's HUD again, and its button: they get out.
async function unloadViaHud(hand, ctx, w) {
  if (!(await hudOn(hand, ctx, w))) return false;
  const clicked = await clickIf(hand, CARRY, 10);
  if (clicked) await settle(hand, w, false);
  hudOff();
  return clicked;
}
// The wagon rolling `squares` to the right (left when negative); its riders follow.
const roll = (ctx, w, squares) => safe("the wagon's ride", () => w.update({ x: w.x + squares * 100 }));
// A loaded wagon rolling three squares, out on even looks and back on odd ones, and a listen.
async function ride(hand, ctx, i = 0, ms = 2500) {
  const w = wagonHere(ctx);
  if (!w) return;
  await onField(async () => {
    await roll(ctx, w, i % 2 ? -3 : 3);
    await hand.pause(ms);
  });
}

// ---- the chapter
const SHOW = [
  { kind: "show", say: "Aria and Brute climb aboard the wagon and ride along with it.",
    show: async (hand, ctx) => {
      await stage(hand, ctx);
      await ensure(ctx, "carriers");
      await loadViaHud(hand, ctx);
      const w = wagonHere(ctx);
      if (!w) return;
      await onField(async () => {
        await safe("the wagon's ride", () => w.update({ x: 1800 }));
        await hand.pause(3000);
      });
    } },
];

const SETUP = [
  { kind: "setup", say: "A token's sheet makes it a carrier: what kind, how it looks, how many fit, and whether riders ride out of sight.",
    show: async (hand, ctx) => {
      await stage(hand, ctx);
      await ensure(ctx, "carriers");
      const w = wagonHere(ctx);
      if (!w) return;
      const root = await tokenSheet(hand, ctx, w, "appearance");
      if (!root) return;
      const kind = `${root} select${FIELD("carrier")}`;
      if (!(await waitFor(hand, kind, 10))) return;
      await revealTab(hand, root, `select${FIELD("carrier")}`);
      await chooseIf(hand, kind, "boat");
      await chooseIf(hand, `${root} select${FIELD("carrierLook")}`, "boat");
      await chooseIf(hand, `${root} input${FIELD("carrierSeats")}`, "2");
      const stow = `${root} input${FIELD("carrierStow")}`;
      if (here(stow) && !here(stow).checked) await hand.tick(stow);
      // Saved on the practice wagon only; the next stage makes it a plain wagon again.
      await clickIf(hand, `${root} button[type="submit"]`, 5);
      await onField(() => hand.pause(2500));
      await closeSheet(w);
    } },
  { kind: "setup", say: "With riders selected, the people button on the carrier's HUD takes them aboard, and lets them out again.",
    show: async (hand, ctx) => {
      await stage(hand, ctx);
      await ensure(ctx, "carriers");
      await loadViaHud(hand, ctx);
      const w = wagonHere(ctx);
      if (!w) return;
      await onField(async () => {
        await roll(ctx, w, 4);
        await hand.pause(2500);
      });
      await unloadViaHud(hand, ctx, w);
      await onField(() => hand.pause(2000));
    } },
  { kind: "setup", say: "The <b>Carrier</b> button in the Animater controls works on the token you have targeted.",
    show: async (hand, ctx) => {
      await stage(hand, ctx);
      await ensure(ctx, "carriers");
      await ensure(ctx, "toolCarry");
      await loadViaHud(hand, ctx);
      const w = wagonHere(ctx);
      if (!onScreen(ctx, w)) return;
      holdSelection(ctx);
      const mine = current.get(ctx);
      try {
        releaseAll();
        w.object.setTarget(true, { releaseOthers: true, groupSelection: false });
        await animaterControls(hand, TOOL);
        // Only with the wagon the one target: the tool acts on whatever is targeted.
        const only = [...(globalThis.game?.user?.targets ?? [])];
        if (only.length === 1 && only[0] === w.object && await clickIf(hand, tool(TOOL), 20)) {
          await settle(hand, w, false);
          await onField(() => hand.pause(2000));
        }
      } finally {
        if (mine?.() ?? true) { try { w.object?.setTarget?.(false, { releaseOthers: false, groupSelection: false }); } catch { /* gone */ } }
      }
    } },
  { kind: "setup", say: "Drag a rider off and it gets out.",
    show: async (hand, ctx) => {
      await stage(hand, ctx);
      await ensure(ctx, "carriers");
      await loadViaHud(hand, ctx);
      const w = wagonHere(ctx), a = aria(ctx);
      if (!w || !a) return;
      await onField(async () => {
        await safe("Aria's step off", () => a.update({ x: w.x + 500 }));
        await hand.pause(2000);
      });
    } },
];

const opt = (row, field, demo, more = {}) => optionStep(TAB, row, field, demo, { stage, ...more });

const OPTIONS = [
  // The people button on the wagon's HUD goes with the switch: the hand points where it was, then at it again.
  opt("carriers", null, (hand, ctx) => keeping(ctx, ["carriers"], async () => {
    const w = wagonHere(ctx);
    const was = read("carriers");
    if (was === false) await quietly(ctx, "carriers", true);
    let spot = null;
    if (await hudOn(hand, ctx, w)) {
      const r = here(CARRY)?.getBoundingClientRect?.();
      if (r) spot = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }
    await setting(hand, ctx, "carriers", false);
    if (await hudOn(hand, ctx, w) && spot) { await hand.moveTo(spot, 700); await hand.press(); }
    await hand.pause(1800);
    await setting(hand, ctx, "carriers", true);
    if (await hudOn(hand, ctx, w)) await point(hand, CARRY);
    await hand.pause(2200);
    hudOff();
    if (was === false) await setting(hand, ctx, "carriers", false);
  })),
  opt("carriers", "carrierVolume", async (hand, ctx) => {
    await heard(ctx);
    await loadViaHud(hand, ctx);
    await each(hand, ctx, "carrierVolume", [0.3, 2], (value, i) => ride(hand, ctx, i));
  }),
  opt("carrierSounds", null, async (hand, ctx) => {
    await heard(ctx);
    await loadViaHud(hand, ctx);
    let i = 0;
    await offOn(hand, ctx, "carrierSounds", () => ride(hand, ctx, i++));
  }),
];

export const CARRIERS_STEPS = Object.freeze([...SHOW, ...SETUP, ...OPTIONS].map((step) => Object.freeze(step)));
