// Chapter 4 of the welcome tour, Finding any setting: the Animater settings window itself. The search, the topics down
// the side, a topic narrowing a search, the two switches of a row, a row's extras folding, a Preview button, and the
// Reset and Tours buttons in the footer.
//
// It claims no rows: every row in the window belongs to a topic chapter, so this one only shows and sets up. Reset and
// Tours are pointed at, never clicked (Reset asks, downloads a backup, and after a Stop would reset for real). The
// window keeps its search across redraws, so a step that types one clears it at the start and in a finally: a window
// the GM already had open (borrowed, redrawn after the tour) never keeps the tour's search.
import { here, waitFor, point, reveal, setting, SETTINGS, control, settingsAside, quietly, read } from "./tour-kit.mjs";
import { onField, clickIf } from "./tour-demo.mjs";

const SEARCH = `${SETTINGS} [data-settings-search]`;
const topic = (tab) => `${SETTINGS} [data-tab-button="${tab}"]`;

// The search emptied as typing would empty it: the window filters on input events (a plain value change it never hears).
function clearSearch() {
  const el = here(SEARCH);
  if (!el) return;
  el.value = "";
  try { el.dispatchEvent?.(new globalThis.Event("input", { bubbles: true })); } catch { /* the window is gone */ }
}
// Words typed into the search, from empty; false when the window isn't there.
async function search(hand, words) {
  if (!(await waitFor(hand, SEARCH))) return false;
  clearSearch();
  await hand.type(SEARCH, words);
  return true;
}
// The topics a search found, each heading in turn scrolled into view and pointed at (up to `most`): the matches of every
// topic stack down the window, and only the first showed (seen live: "rain" seemed to find only Look & light).
async function hits(hand, most = 3) {
  const heads = [...(globalThis.document?.querySelectorAll?.(`${SETTINGS} .an-set-panel.an-set-has-hits .an-set-panel-head`) ?? [])].slice(0, most);
  for (const head of heads) { if (await point(hand, head)) await hand.pause(700); }
}
// A topic picked from the side, once it's on screen: scrolled to first (the list runs past the window's height; seen
// live, Blood was below the fold and the click missed it).
async function pick(hand, tab, ms) {
  if (!(await waitFor(hand, topic(tab), 10))) return false;
  reveal(topic(tab));
  await hand.click(topic(tab));
  await hand.pause(ms);
  return true;
}

// The window beside the field with its topics down the side kept (settingsAside drops them while the tour drives the
// tabs): this chapter is about the window itself, and points at and picks those topics.
const aside = (ctx, tab) => settingsAside(ctx, tab, { nav: true });
const step = (kind, say, show) => ({ kind, say, show });

const SHOW = [
  step("show", "Type a word and every matching setting comes up, from every topic at once.", async (hand, ctx) => {
    await aside(ctx, "look");
    try {
      if (!(await search(hand, "rain"))) return;
      await hand.pause(900);
      await hits(hand);
      await hand.pause(900);
    } finally { clearSearch(); }
  }),
];

const SETUP = [
  step("setup", "Settings sit under topics down the side, grouped like this tour's chapters.", async (hand, ctx) => {
    await aside(ctx, "look");
    for (const tab of ["combat", "weather", "interface"]) if (!(await pick(hand, tab, 1000))) return;
  }),
  step("setup", "Picking a topic while searching narrows the matches to that topic.", async (hand, ctx) => {
    await aside(ctx, "look");
    try {
      if (!(await search(hand, "blood"))) return;
      await hand.pause(900);
      await hits(hand, 2);
      await pick(hand, "blood", 1500);
    } finally { clearSearch(); }
  }),
  step("setup", "Everyone is your switch for the whole table; My screen changes only this device.", async (hand, ctx) => {
    await aside(ctx, "ground");
    if (!(await waitFor(hand, control("groundMarks")))) return;
    // The two columns of the row, by their captions (seen live: the hand rested on blank text between rows).
    for (const [cell, key] of [["an-set-world", "groundMarks"], ["an-set-local", "groundMarksLocal"]]) {
      const captioned = `${SETTINGS} .${cell}:has([data-setting="${key}"])`;
      let found = null;
      try { found = here(captioned); } catch { /* no :has here */ }
      await point(hand, found ? captioned : control(key));
      await hand.pause(900);
    }
  }),
  step("setup", "A feature's extra choices sit under it, and fold away while it's off.", async (hand, ctx) => {
    await aside(ctx, "ground");
    if (!(await waitFor(hand, control("groundMarks")))) return;
    // On first, so its extras show before they fold.
    if (read("groundMarks") !== true) await quietly(ctx, "groundMarks", true);
    await point(hand, control("groundMarkMinutes"));
    await hand.pause(600);
    // The hand presses the row's switch each time, so the fold is seen to follow it.
    let done = false;
    try {
      await setting(hand, ctx, "groundMarks", false);
      await hand.pause(1800);
      await setting(hand, ctx, "groundMarks", true);
      await hand.pause(1500);
      done = true;
    } finally {
      // Next, Back or Stop while folded: unfolded again (after a Stop ctx.set throws and the layer restores it).
      if (!done) { try { await quietly(ctx, "groundMarks", true); } catch { /* stopped */ } }
    }
  }),
  step("setup", "A Preview button plays the feature here, as it's set now.", async (hand, ctx) => {
    await aside(ctx, "combat");
    const preview = `${SETTINGS} [data-preview="killCam"]`;
    if (!(await waitFor(hand, preview, 10))) return;
    // Revealed first (it sits under the kill-cam row, folded or below the fold: seen live, the hand went to the screen's
    // corner and nothing played), then pressed, and the window hidden while the preview plays on the map (a peek for the
    // press, decision 1).
    reveal(preview);
    await onField(async () => {
      if (await clickIf(hand, preview, 5)) await hand.pause(2500);
    });
  }),
  step("setup", "Reset puts one topic, or all of them, back to defaults after saving a backup; Tours brings this guide back.", async (hand, ctx) => {
    await aside(ctx, "combat");
    // Pointed at only: a click would ask, download a backup, and reset for real after a Stop.
    if (!(await waitFor(hand, `${SETTINGS} [data-reset-all]`))) return;
    await point(hand, `${SETTINGS} [data-reset-tab="combat"]`);
    await point(hand, `${SETTINGS} [data-reset-all]`);
    await point(hand, `${SETTINGS} [data-action="tours"]`);
  }),
];

export const FIND_SETTINGS_STEPS = Object.freeze([...SHOW, ...SETUP].map((s) => Object.freeze(s)));
