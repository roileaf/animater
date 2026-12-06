// The small demo helpers the creature chapters share (Combat drama, Boss entrance, Blood, Movement and creature life,
// Sound, Carriers, and the chapters after them): a chapter imports these, it never copies them.
//
// Turns. Back and Replay start the next run of a step while the cut-short run still sleeps in a pause (its finally runs
// when the pause wakes, after the next step began). A run is stale once a later step of the same play has begun, and a
// stale run skips its late put-back or stop. Each chapter makes its own guard, once, at module level: `turns()`, or
// `demoKit(name)`, which holds one. A guard keys its WeakMaps on the play's ctx, so two plays never share a turn, and
// two chapters never do either (each guard has its own maps). The chapter's stage calls `begin(ctx)` first; a step that
// needs to know later whether it is still current takes `const mine = kit.mine(ctx)` at its start and asks `mine()` in
// its finally. Before any stage has run, a run counts as current.
//
// Settings a demo changes come back only through the settings layer (tour-kit quietly, never by clicking), and only
// while the run's turn is still current: a late put-back after Back or Replay would undo what the new run set.
//
// Imports only tour-kit and tour-engine: never tour-options or settings-window (settings-window imports the welcome
// tour, which imports the chapters).
import { Interrupted } from "../ui/tour-engine.mjs";
import { read, here, waitFor, quietly, setting, SETTINGS, onCanvas, appOf, withPeek, windowsBack } from "./tour-kit.mjs";

export { windowsBack };

const ALWAYS = () => true;

// One chapter's turn guard.
export function turns() {
  const count = new WeakMap(), current = new WeakMap();
  return {
    // A new run of this chapter's play begins (the stage): the runs before it go stale. Returns the new run's check.
    begin(ctx) {
      const n = (count.get(ctx) ?? 0) + 1;
      count.set(ctx, n);
      const mine = () => count.get(ctx) === n;
      current.set(ctx, mine);
      return mine;
    },
    // The check of the run going on now (taken at a step's start, asked in its finally): true while no later run began.
    mine(ctx) { return current.get(ctx) ?? ALWAYS; },
  };
}

// A click only on something on screen: a click on a missing element would end the step. In a window a demo holds
// hidden (onField), the window peeks for the click (tour-kit peek).
export async function clickIf(hand, sel, tries = 10) {
  if (!(await waitFor(hand, sel, tries))) return false;
  await withPeek(sel, () => hand.click(sel));
  return true;
}
// A field chosen only when it is on screen (the hand's choose on a missing one would end the step), peeking as clickIf.
export async function chooseIf(hand, sel, value) {
  if (!here(sel)) return false;
  await withPeek(sel, () => hand.choose(sel, value));
  return true;
}
// A setting a demo depends on, turned on (or to `value`) through the layer when it is not so already.
export async function ensure(ctx, key, value = true) {
  if (read(key) !== value) await quietly(ctx, key, value);
}
// The windows a canvas demo keeps on screen: the settings window beside the field, and any other it points into.
export const keepers = (...more) => [appOf(here(SETTINGS)), ...more].filter(Boolean);
// A demo on the field (onCanvas): every window over the map hidden while it plays, the settings window too (decision 1:
// the effect plays on a clear map; the hand's press on a row lets the window peek for it, tour-kit point and peek).
// `more` are windows the demo points into, kept on screen. A last `{ keepSettings: true }` keeps the settings window too,
// for a demo that shows the window itself changing; `{ keepBar: true }` keeps the Map painting bar, which is otherwise
// hidden with the windows (onCanvas), for a demo painted with the bar.
const OPTION_KEYS = Object.freeze(["keepSettings", "keepBar"]);
export function onField(fn, ...more) {
  const last = more.at(-1);
  const opts = last && typeof last === "object" && !Array.isArray(last) && OPTION_KEYS.some((k) => k in last) ? more.pop() : {};
  return onCanvas(fn, { keep: opts.keepSettings ? keepers(...more) : more.filter(Boolean), bar: !!opts.keepBar });
}
// A practice token's sheet closed without saving (closing a token's sheet never submits it).
export async function closeSheet(token) {
  const sheet = token?.sheet;
  if (sheet?.rendered) { try { await sheet.close?.(); } catch { /* closed */ } }
}

// One chapter's kit: its turn guard, its warnings (named after the chapter) and the setting demos bound to that guard.
// Made once per chapter module: `const { begin, mine, quiet, safe, keeping, offOn, each } = demoKit("Blood");`.
export function demoKit(chapter) {
  const { begin, mine } = turns();
  const quiet = (what, error) => console.warn(`Animater | tour: a ${chapter} step went on without ${what}`, error);
  // Something optional that may not be there (another system, no canvas): Next, Back and Stop (Interrupted) still end
  // the step, anything else is only noted.
  async function safe(what, fn) {
    try { return await fn(); } catch (error) {
      if (error instanceof Interrupted) throw error;
      quiet(what, error);
      return undefined;
    }
  }
  // `keys` (one key or a list) as the demo found them, put back through the layer when Next, Back or Stop cut it short,
  // only while its run is current. A demo that ends puts back what it means to itself. `fn` gets the value it started
  // from (a list of them for a list of keys).
  async function keeping(ctx, keys, fn) {
    const list = Array.isArray(keys) ? keys : [keys];
    const was = list.map((key) => [key, read(key)]);
    const ours = mine(ctx);
    let done = false;
    try {
      await fn(Array.isArray(keys) ? was.map(([, value]) => value) : was[0][1]);
      done = true;
    } finally {
      if (!done && ours()) for (const [key, value] of was) if (value !== undefined) { try { await quietly(ctx, key, value); } catch { /* stopped: the layer restores it */ } }
    }
  }
  // Off with a look, then on with a look (`look(on)`), then back to what it was if it wasn't on.
  const offOn = (hand, ctx, key, look) => keeping(ctx, key, async (was) => {
    await setting(hand, ctx, key, false);
    await look(false);
    await setting(hand, ctx, key, true);
    await look(true);
    if (was === false) await setting(hand, ctx, key, false);
  });
  // Each value with its own look (`look(value, index)`), then back to what it was.
  const each = (hand, ctx, key, list, look) => keeping(ctx, key, async (was) => {
    for (const [i, value] of list.entries()) { await setting(hand, ctx, key, value); await look(value, i); }
    if (was !== undefined && was !== list.at(-1)) await setting(hand, ctx, key, was);
  });
  // The workspace a step before left open put away (tour-kit windowsBack), for a stage to call; `{ workspace: true }`
  // keeps it for a step that uses it.
  const back = (ctx, opts) => safe("putting the workspace away", () => windowsBack(ctx, opts));
  return { begin, mine, quiet, safe, keeping, offOn, each, windowsBack: back };
}
