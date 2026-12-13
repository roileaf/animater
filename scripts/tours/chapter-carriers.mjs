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
//
// Every step frames the wagon's road (seen live: the wagon was driven under the settings window and the token sheet
// covered the look it was given): the option steps take it as their focus, the show and setup steps frame it in the
// open map (beside the token sheet when one stands aside), the sheet is closed before the look, and the stage cleans
// the floor (tour-kit cleanFloor: the riders' footprints).
import { ID } from "../core/model.mjs";
import {
  read, here, waitFor, point, quietly, setting, tool, animaterControls, practiceToken, resetPracticeTokens, selectOnly, releaseAll, tokenSheet, revealTab, tokenHud, showField, cleanFloor, fieldBeside, settingsEdge, lookAt, toScreen, sheetEdge,
} from "./tour-kit.mjs";
import { demoKit, clickIf, chooseIf, ensure, onField, closeSheet } from "./tour-demo.mjs";
import { optionStep } from "./tour-options.mjs";

const TAB = "scenes";
export const WAGON = "Animater practice wagon";
const HOME = Object.freeze({ x: 1200, y: 1100 });
// The wagon's road, in scene pixels: Aria (x 1000) and Brute (x 1500) on row 8, the wagon from its square (x 1200, row
// 11) to where its rides take it (x 1800, two squares long), and where a rider is dragged off.
const ROAD = Object.freeze({ x: 1000, y: 800, w: 1100, h: 400 });
const view = (ctx, { right = settingsEdge() } = {}) => fieldBeside(ctx, right, { focus: ROAD });
// The open map's right edge while a token sheet stands aside (tour-kit asidePosition: 560 wide, 20 from the edge).
const TOOL = "animaterCarry";
const CARRY = `#token-hud [data-action="${ID}-carry"]`;
const FIELD = (key) => `[name="flags.${ID}.${key}"]`;
// The chapter's turns, warnings and setting demos (tour-demo.mjs).
const kit = demoKit("Carriers");
const { safe, keeping, offOn, each } = kit;
// The wagon's rumble heard on this screen: carriers on (without them the HUD has no people button and nothing loads),
// Animater's sounds and carrier sounds on, for everyone and here.
async function heard(ctx) {
  for (const key of ["carriers", "animaterSounds", "animaterSoundsLocal", "carrierSounds", "carrierSoundsLocal"]) await ensure(ctx, key);
}

// Selection and targets let go when the tour stops: handed to ctx.track once per step (per turn) that selects or
// targets.
const tracking = new WeakMap();
function holdSelection(ctx) {
  const turn = kit.mine(ctx);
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
// Whether the wagon is on the canvas now: the HUD and the targets act on the canvas's own tokens.
const onScreen = (ctx, w) => !!w?.object && (globalThis.canvas?.scene ?? ctx.scene) === ctx.scene;
// Every step starts from the same field: the wagon empty first (its riders moved back are then nobody's drop-off), Aria
// and Brute on their squares with no ridingOn, the wagon on its square as a plain wagon, its sheet and the HUD closed,
// and nothing selected or targeted.
async function stage(hand, ctx) {
  kit.begin(ctx);
  releaseAll();
  hudOff();
  await cleanFloor(ctx);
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
// Aria, Brute and the wagon selected together, the wagon's HUD, and its people button: they climb aboard. Then the HUD
// closes. The wagon is in the selection as a GM's would be (Paulomat: a right-click on a token outside the selection
// lets go of everything else, so the riders and the carrier are Shift-picked together and the carrier right-clicked).
async function loadViaHud(hand, ctx) {
  const w = await wagon(ctx);
  if (!w) return false;
  holdSelection(ctx);
  if (!onScreen(ctx, w)) return false;
  selectOnly(aria(ctx), brute(ctx), w);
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
      await view(ctx);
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
      await view(ctx, { right: sheetEdge() - 12 });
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
      // The sheet closed before the look (seen live: it covered the boat it had just made), and the boat seen close.
      await closeSheet(w);
      await lookAt(ctx, { x: w.x + 100, y: w.y + 50 }, { scale: 1.2, ms: 500 });
      await onField(() => hand.pause(2500));
    } },
  { kind: "setup", say: "Select the riders and the carrier together (Shift+click each, or drag a box round them all), then right-click the carrier: the people button on its HUD takes them aboard, and lets them out again.",
    show: async (hand, ctx) => {
      await stage(hand, ctx);
      await view(ctx);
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
      await view(ctx);
      await ensure(ctx, "carriers");
      await ensure(ctx, "toolCarry");
      await loadViaHud(hand, ctx);
      const w = wagonHere(ctx);
      if (!onScreen(ctx, w)) return;
      holdSelection(ctx);
      const mine = kit.mine(ctx);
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
        if (mine()) { try { w.object?.setTarget?.(false, { releaseOthers: false, groupSelection: false }); } catch { /* gone */ } }
      }
    } },
  { kind: "setup", say: "Drag a rider off and it gets out.",
    show: async (hand, ctx) => {
      await stage(hand, ctx);
      await view(ctx);
      await ensure(ctx, "carriers");
      await loadViaHud(hand, ctx);
      const w = wagonHere(ctx), a = aria(ctx);
      if (!w || !a) return;
      await onField(async () => {
        // The hand takes her from the wagon and carries her clear as she moves (seen live: she only jumped, the hand
        // resting on the HUD).
        const from = toScreen({ x: a.x + 50, y: a.y + 50 });
        if (from) await hand.moveTo?.(from, 600);
        const off = safe("Aria's step off", () => a.update({ x: w.x + 500 }));
        const to = toScreen({ x: w.x + 550, y: a.y + 50 });
        if (to) await hand.moveTo?.(to, 900);
        await off;
        await hand.pause(2000);
      });
    } },
];

// Where a token is made a carrier, as the captions of Carriers and Carrier sounds say (Token configuration → Animater:
// carrier): the practice wagon's sheet, its carrier kind pointed at, closed unsaved.
const asCarrier = (hand, ctx) => showField(hand, ctx, wagonHere(ctx), { tab: "appearance", control: `select${FIELD("carrier")}`, mine: kit.mine(ctx) });
const opt = (row, field, demo, more = {}) => optionStep(TAB, row, field, async (hand, ctx) => {
  if (!field && (row === "carriers" || row === "carrierSounds")) await asCarrier(hand, ctx);
  await demo(hand, ctx);
}, { stage, focus: () => ROAD, ...more });

const OPTIONS = [
  // The people button on the wagon's HUD goes with the switch: the HUD shown without it (the hand presses nothing: the
  // buttons below move up into its place), then pointed at again once it is back.
  opt("carriers", null, (hand, ctx) => keeping(ctx, ["carriers"], async () => {
    const w = wagonHere(ctx);
    const was = read("carriers");
    if (was === false) await quietly(ctx, "carriers", true);
    if (await hudOn(hand, ctx, w)) await point(hand, CARRY);
    await setting(hand, ctx, "carriers", false);
    // Only a button that is really there is pointed at (it may linger until the HUD draws again).
    if (await hudOn(hand, ctx, w) && here(CARRY)) await point(hand, CARRY);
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
  // The number at the loaded wagon's corner: gone, then back.
  opt("carriers", "carrierBadge", async (hand, ctx) => {
    await ensure(ctx, "carriers");
    await loadViaHud(hand, ctx);
    await each(hand, ctx, "carrierBadge", [false, true], () => onField(() => hand.pause(1800)));
  }),
  opt("carrierSounds", null, async (hand, ctx) => {
    await heard(ctx);
    await loadViaHud(hand, ctx);
    let i = 0;
    await offOn(hand, ctx, "carrierSounds", () => ride(hand, ctx, i++));
  }),
];

export const CARRIERS_STEPS = Object.freeze([...SHOW, ...SETUP, ...OPTIONS].map((step) => Object.freeze(step)));
