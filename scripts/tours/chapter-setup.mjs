// Chapter 2 of the welcome tour, Ready for the table: the workspace's Setup page. The dependency checks, turning every
// catalog on, putting back the starter recipes, the two catalog effect switches and playing your own recipes.
//
// Its buttons write through game.settings.set, which the tour's settings layer catches, so the clicks stay inside the
// tour. A disabled button (a demo world, Animater not ready, every catalog already on) is pointed at, never clicked.
// While the GM reviews a player's animations, Add missing starter recipes would save into that player's user flags,
// so it is only pointed at.
import { ID } from "../core/model.mjs";
import { starterRecipes } from "../core/presets.mjs";
import { here, waitFor, point, workspaceAt, WORKSPACE } from "./tour-kit.mjs";

const api = () => globalThis.game?.modules?.get?.(ID)?.api;
const appById = (id) => globalThis.foundry?.applications?.instances?.get?.(id);

// Aria selected, Brute targeted: a preview plays from the one at the other.
function aim(ctx) {
  const tokens = [...(ctx.scene?.tokens ?? [])];
  const aria = tokens.find((t) => t.name === "Aria"), brute = tokens.find((t) => t.name === "Brute");
  try { aria?.object?.control?.({ releaseOthers: true }); } catch { /* not on the canvas */ }
  try { brute?.object?.setTarget?.(true, { releaseOthers: true, groupSelection: false }); } catch { /* not on the canvas */ }
}
// Clicked when it is on screen and enabled; otherwise the hand only points at it.
async function press(hand, selector) {
  const el = here(selector);
  if (el && !el.disabled) await hand.click(selector);
  else await point(hand, selector);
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

const step = (kind, say, show) => ({ kind, say, show });

const SHOW = [
  step("show", "The Setup page gets Animater ready, and then spells animate the moment they are cast.", async (hand, ctx) => {
    if (await setupPage(hand, ctx)) await point(hand, DEPS);
    aim(ctx);
    const ember = starterRecipes().find((r) => r.name === "Ember shot");
    try { if (ember) await api()?.preview?.(ember); } catch { /* no JB2A, or nothing to play it from */ }
    await hand.pause(2600);
  }),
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
    await hand.pause(1800);
    await hand.click(page("setup"));
    await waitFor(hand, DEPS);
  }),
  step("setup", "Tokenshade filters and FXMaster scene effects can join catalog animations, each with its own switch.", async (hand, ctx) => {
    if (!(await setupPage(hand, ctx))) return;
    for (const key of ["catalogTokenFx", "catalogSceneFx"]) {
      await press(hand, fx(key));
      await hand.pause(900);
      await press(hand, fx(key));
      await hand.pause(900);
    }
  }),
  step("setup", "Your own recipes can play automatically too, beside the catalogs.", async (hand, ctx) => {
    if (!(await setupPage(hand, ctx))) return;
    await press(hand, at('[data-action="automation"]'));
    await hand.pause(1200);
    await press(hand, at('[data-action="automation"]'));
    await hand.pause(1200);
  }),
];

export const SETUP_STEPS = Object.freeze([...SHOW, ...SETUP].map((s) => Object.freeze(s)));
