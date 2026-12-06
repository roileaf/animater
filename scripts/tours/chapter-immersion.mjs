// Chapter 3 of the welcome tour, Choose your immersion: the window that explains each immersion feature and shows it
// on the open scene. Examples first, then where it opens, the starts, a feature's example, the scene switches and
// Save, then its two rows on the Ground & tracks tab.
//
// Everything stays on this screen: the window's starts, ticks and scene switches are its own state until Save, which
// the tour only points at (it can raise a reload dialog). Its examples play locally and are stopped when the hand moves
// on. The window shares its id with the first-login prompt: a GM's own window already open when the tour began (hidden
// by tour-hold.mjs) is never replaced by a second one, clicked into or closed, so those steps then only point.
import { ID } from "../core/model.mjs";
import { here, waitFor, point, SETTINGS, settingsAside, offAndOn, closeApp, appOpen, onCanvas, fieldBeside, cleanFloor } from "./tour-kit.mjs";

const IMM_ID = `${ID}-immersion`;
const IMM = `#${IMM_ID}`;
const BUTTON = `${SETTINGS} [data-menu="immersionMenu"]`;
// The ones that show on an outdoor practice field.
const DEMOS = ["weather", "feet", "blood", "aftermath", "dayshift"];

const appById = (id) => globalThis.foundry?.applications?.instances?.get?.(id);
// The immersion windows this play opened itself; any other one on screen is the GM's.
const opened = new WeakMap();
const mine = (ctx) => { let set = opened.get(ctx); if (!set) opened.set(ctx, set = new WeakSet()); return set; };
const onScreen = () => { const app = appById(IMM_ID); return app?.rendered ? app : null; };
const gmWindow = (ctx) => { const app = onScreen(); return app && !mine(ctx).has(app) ? app : null; };
const ourWindow = (ctx) => { const app = onScreen(); return app && mine(ctx).has(app) ? app : null; };
async function closeOurs(ctx) { if (ourWindow(ctx)) await closeApp(IMM_ID); }
// The window example playing now, stopped (closing the window does this too).
function stopExample(ctx) { try { ourWindow(ctx)?.stop?.(); } catch { /* it was only an example */ } }

// The window just asked for: waited for, noted as ours and tracked, so it closes with the tour even when it came late.
async function came(hand, ctx) {
  const el = await appOpen(hand, ctx, IMM_ID);
  const app = appById(IMM_ID);
  if (app) { mine(ctx).add(app); if (!el) ctx.track?.(app); }
  return el ? IMM : null;
}
// Opened by code, as the menu's own class (the show step, before the settings are on screen).
async function openByCode(hand, ctx) {
  if (gmWindow(ctx)) return null;
  await closeOurs(ctx);
  const Menu = globalThis.game?.settings?.menus?.get?.(`${ID}.immersionMenu`)?.type;
  if (!Menu) return null;
  try { await new Menu().render({ force: true }); } catch { return null; }
  return came(hand, ctx);
}
// Opened from Animater settings, on the Ground & tracks topic. With the GM's own window open the button is only
// pointed at: a second window with its id would take its place.
async function openImmersion(hand, ctx) {
  await settingsAside(ctx, "ground");
  if (!(await waitFor(hand, BUTTON))) return null;
  if (gmWindow(ctx)) { await point(hand, BUTTON); return null; }
  await closeOurs(ctx);
  await hand.click(BUTTON);
  return came(hand, ctx);
}
// The window this play opened, or a fresh one (a step reached by Next before the previous one opened it).
async function ensure(hand, ctx) {
  if (gmWindow(ctx)) return null;
  if (ourWindow(ctx)) return here(IMM) ? IMM : null;
  return openImmersion(hand, ctx);
}

// A feature ticked if it isn't, its name clicked to play its example on this scene, a look, and the example stopped.
async function demo(hand, ctx, id, ms = 2600) {
  const row = `${IMM} [data-feature="${id}"]`;
  if (!here(row)) return;
  try {
    const box = `${IMM} [data-tick="${id}"]`;
    if (here(box) && !here(box).checked) await hand.tick(box);
    const name = `${row} .an-imm-name`;
    if (!(await waitFor(hand, name, 10))) return;
    await hand.click(name);
    await hand.pause(ms);
  } finally { stopExample(ctx); }
}
// Several examples in a row, on a field the other windows (the workspace, the settings) no longer cover: only the
// immersion window stays up.
// The examples play in the middle of the view, so this play's own window moves to the right edge (the GM's own is
// never moved), and the camera frames the practice tokens in the open map left of it (seen live: the examples played
// where the camera was, half under the window, the animals tiny specks).
async function demos(hand, ctx, ids) {
  const ours = ourWindow(ctx);
  const w = globalThis.innerWidth ?? 1600;
  let left = w;
  try {
    const width = ours?.element?.getBoundingClientRect?.().width ?? 0;
    if (ours && width) { left = Math.max(0, w - width - 70); ours.setPosition?.({ left }); }
  } catch { /* where it is */ }
  await onCanvas(async () => {
    await fieldBeside(ctx, left);
    for (const id of ids) await demo(hand, ctx, id);
  }, { keep: [appById(IMM_ID)].filter(Boolean) });
}
// A feature opened by its name and its switch for this scene set (window state until Save).
async function sceneSwitch(hand, ctx, id, value, ms) {
  const name = `${IMM} [data-feature="${id}"] .an-imm-name`;
  if (!here(name)) return;
  try {
    await hand.click(name);
    const select = `${IMM} select[data-scene="${id}"]`;
    if (!(await waitFor(hand, select, 10))) return;
    await hand.choose(select, value);
    if (ms) await hand.pause(ms);
  } finally { stopExample(ctx); }
}

// Every step starts on a clean floor: the blood and footprints an example left (the feet and blood examples mark the
// floor) cleared from this screen (seen live: a splatter from the examples still on the field two steps later).
const fresh = (show) => async (hand, ctx) => { await cleanFloor(ctx); return show(hand, ctx); };
const step = (kind, say, show) => ({ kind, say, show: fresh(show) });

// ---- the chapter
const SHOW = [
  step("show", "Weather, footprints and blood, each shown on this field before you pick it.", async (hand, ctx) => {
    if (!(await openByCode(hand, ctx))) return;
    try {
      await demos(hand, ctx, ["weather", "feet", "blood"]);
    } finally { await closeOurs(ctx); }
  }),
];

const SETUP = [
  step("setup", "It opens from Animater settings, on the Ground & tracks topic.", async (hand, ctx) => {
    await openImmersion(hand, ctx);
  }),
  step("setup", "A start ticks a set for you; press more than one and they add up.", async (hand, ctx) => {
    if (!(await ensure(hand, ctx))) return;
    for (const [profile, ms] of [["animations", 1400], ["drama", 1400], ["drama", 1000], ["everything", 1400]]) {
      const button = `${IMM} [data-profile="${profile}"]`;
      if (!(await waitFor(hand, button, 10))) return;
      await hand.click(button);
      await hand.pause(ms);
    }
  }),
  step("setup", "Click a feature's name to watch it here, on your screen only.", async (hand, ctx) => {
    if (!(await ensure(hand, ctx))) return;
    await demos(hand, ctx, DEMOS);
  }),
  step("setup", "Some features also have a switch for this scene, kept with your choices.", async (hand, ctx) => {
    if (!(await ensure(hand, ctx))) return;
    await sceneSwitch(hand, ctx, "outdoors", "on", 1500);
    await sceneSwitch(hand, ctx, "tracks", "gm", 0);
  }),
  step("setup", "Nothing is kept until Save my choices.", async (hand, ctx) => {
    if (!(await ensure(hand, ctx))) return;
    // Pointed at, never clicked: Save may raise a reload dialog.
    await point(hand, `${IMM} [data-save]`);
    await closeOurs(ctx);
  }),
];

const OPTIONS = [
  { kind: "option", row: "immersionMenu", show: fresh(async (hand, ctx) => {
    if (!(await openImmersion(hand, ctx))) return;
    try { await hand.pause(2000); } finally { await closeOurs(ctx); }
  }) },
  // A player's screen can't be shown from the GM's.
  { kind: "option", row: "immersionForPlayers", explainOnly: true, show: fresh(async (hand, ctx) => {
    await settingsAside(ctx, "ground");
    await offAndOn(hand, ctx, "immersionForPlayers", { off: 900, on: 900 });
  }) },
];

export const IMMERSION_STEPS = Object.freeze([...SHOW, ...SETUP, ...OPTIONS].map((s) => Object.freeze(s)));
