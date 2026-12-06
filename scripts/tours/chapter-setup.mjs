// Chapter 2 of the welcome tour, Ready for the table: the workspace's Setup page. The dependency checks, turning every
// catalog on, putting back the starter recipes, the two catalog effect switches and playing your own recipes.
//
// Its buttons write through game.settings.set, which the tour's settings layer catches, so the clicks stay inside the
// tour. A disabled button (a demo world, Animater not ready, every catalog already on) is pointed at, never clicked.
// While the GM reviews a player's animations, Add missing starter recipes would save into that player's user flags,
// so it is only pointed at.
import { ID } from "../core/model.mjs";
import { here, waitFor, point, read, quietly, workspaceAt, workspaceOf, WORKSPACE, onCanvas, fieldBeside, emberShot, hasSequencer, SEQUENCER_WITHOUT } from "./tour-kit.mjs";

const api = () => globalThis.game?.modules?.get?.(ID)?.api;
const appById = (id) => globalThis.foundry?.applications?.instances?.get?.(id);

// Aria selected, Brute targeted: a preview plays from the one at the other.
function aim(ctx) {
  const tokens = [...(ctx.scene?.tokens ?? [])];
  const aria = tokens.find((t) => t.name === "Aria"), brute = tokens.find((t) => t.name === "Brute");
  try { aria?.object?.control?.({ releaseOthers: true }); } catch { /* not on the canvas */ }
  try { brute?.object?.setTarget?.(true, { releaseOthers: true, groupSelection: false }); } catch { /* not on the canvas */ }
}
// Clicked when it is on screen and enabled (true); otherwise the hand only points at it.
async function press(hand, selector) {
  const el = here(selector);
  if (el && !el.disabled) { await hand.click(selector); return true; }
  await point(hand, selector);
  return false;
}
// A switch pressed off, a look, then back on. Next, Back or Stop between the presses (Interrupted out of a pause) puts
// its setting (`key`) back through the settings layer, never with a click: after Stop the layer is gone, and a click on
// the GM's own workspace would save the flip for real. After Stop ctx.set throws, and the layer has put the real value
// back already.
async function twice(hand, ctx, selector, key, ms) {
  const was = read(key);
  let clicks = 0;
  try {
    if (await press(hand, selector)) clicks++;
    await hand.pause(ms);
    if (await press(hand, selector)) clicks++;
    await hand.pause(ms);
  } finally {
    if (clicks % 2 && was !== undefined) {
      try {
        await quietly(ctx, key, was);
        workspaceOf()?.render?.();
      } catch { /* stopped: the layer restores it */ }
    }
  }
}

const at = (selector) => `${WORKSPACE} ${selector}`;
const DEPS = at('[data-setup="dependencies"]');
const page = (name) => at(`[data-action="page"][data-page="${name}"]`);
const fx = (key) => at(`[data-action="catalog-fx-toggle"][data-setting="${key}"]`);
// The Setup page, opened (or the GM's own workspace borrowed) and rendered.
async function setupPage(hand, ctx) {
  if (!(await workspaceAt(hand, ctx, "setup"))) return false;
  return !!(await waitFor(hand, DEPS));
}

const step = (kind, say, show, more = {}) => ({ kind, say, ...more, show });

const SHOW = [
  // Ember shot with JB2A, a core-art stand-in without it (tour-kit emberShot). Without Sequencer the caption says what
  // turns it on and the step still points at the checks, with no cast.
  step("show", "The Setup page gets Animater ready, and then spells animate the moment they are cast.", async (hand, ctx) => {
    if (!(await setupPage(hand, ctx))) return;
    await point(hand, DEPS);
    if (!hasSequencer()) { await hand.pause(1200); return; }
    aim(ctx);
    // The workspace would hide the cast: hidden for it, then back, the camera on the two tokens across the whole map.
    await onCanvas(async () => {
      await fieldBeside(ctx, globalThis.innerWidth ?? 1600);
      try { await api()?.preview?.(emberShot()); } catch { /* nothing to play it from */ }
      await hand.pause(2600);
    });
  }, { needs: (active) => active("sequencer"), showWithout: true, without: SEQUENCER_WITHOUT }),
];

const SETUP = [
  step("setup", "Each check shows what Animater needs, Sequencer and JB2A, with a tick when it's there.", async (hand, ctx) => {
    if (!(await setupPage(hand, ctx))) return;
    const n = globalThis.document?.querySelectorAll?.(`${DEPS} .an-dependency`)?.length ?? 0;
    for (let i = 1; i <= n; i++) await point(hand, `${DEPS} .an-dependency:nth-child(${i})`);
  }),
  step("setup", "One click turns every catalog on: everything animates when used.", async (hand, ctx) => {
    if (!(await setupPage(hand, ctx))) return;
    await press(hand, at('[data-action="use-every-catalog"]'));
    await hand.pause(1800);
  }),
  step("setup", "Add missing starter recipes puts back the ready-made ones without touching your edits.", async (hand, ctx) => {
    if (!(await setupPage(hand, ctx))) return;
    const restore = at('[data-action="restore-starters"]');
    if (appById("animater-workspace")?.workspace?.host?.reviewing?.()) { await point(hand, restore); return; }
    await press(hand, restore);
    await hand.click(page("recipes"));
    // The Recipes page renders after the click: its New recipe button says it came.
    await waitFor(hand, at('[data-action="new"]'));
    await hand.pause(1800);
    await hand.click(page("setup"));
    await waitFor(hand, DEPS);
  }),
  // FXMaster's switch is on the Setup page only while FXMaster is active, so the caption names it only then.
  step("setup", "Tokenshade filters can join catalog animations, with a switch of their own.", async (hand, ctx) => {
    if (!(await setupPage(hand, ctx))) return;
    await twice(hand, ctx, fx("catalogTokenFx"), "catalogTokenFx", 900);
  }, { when: (env) => !env?.modules?.has?.("fxmaster") }),
  step("setup", "Tokenshade filters and FXMaster scene effects can join catalog animations, each with its own switch.", async (hand, ctx) => {
    if (!(await setupPage(hand, ctx))) return;
    for (const key of ["catalogTokenFx", "catalogSceneFx"]) await twice(hand, ctx, fx(key), key, 900);
  }, { when: (env) => !!env?.modules?.has?.("fxmaster") }),
  step("setup", "Your own recipes can play automatically too, beside the catalogs.", async (hand, ctx) => {
    if (!(await setupPage(hand, ctx))) return;
    await twice(hand, ctx, at('[data-action="automation"]'), "automatic", 1200);
  }),
];

export const SETUP_STEPS = Object.freeze([...SHOW, ...SETUP].map((s) => Object.freeze(s)));
