// Chapter 5 of the welcome tour's Spells and attacks, Finishers. Two practice finishers played on the map, then the
// Finishers page's own "Show me" tours (flying and shattering) without their intro and outro, then the page around
// them: the default finisher, the presets, a finisher's settings, Available to (with PF2e Combater) and a catalog
// entry's Finisher dropdown.
//
// The Show me steps build on a practice draft (id tour-practice, never saved), entered through the kit's enterStudio on
// the Finishers page and held for Back and Replay; the GM's own studio comes back when the tour ends. The default
// finisher, a saved preset and a catalog link are settings (defaultFinisher, defaultFinisherEnding, recipes), written
// at once through game.settings.set, which the tour layers: Back and Replay put them back with the layer, and the
// layer drops them when the tour ends. A preset draft a step opened goes again; the weapon a step selected is put back.
//
// Without JB2A the practice finishers are entered and played with core art in place of JB2A's (tour-kit standInFor:
// seen live, every preview showed the workspace's grey "Missing asset" box where Brute should have been hit). The show
// frames Aria and Brute in the open map before the finishers play on them.
import { BY_DAMAGE_TYPE } from "../engines/finishers/finisher-presets.mjs";
import { ID, FINISHER_ENDINGS } from "../core/model.mjs";
import { TOUR_PRACTICE_ID, finisherSteps, practiceFinisher } from "../ui/finisher-tour.mjs";
import { FINISHER_PRESET_GROUPS } from "../ui/finisher-ui.mjs";
import { here, waitFor, point, workspaceAt, workspaceOf, WORKSPACE, enterStudio, previewRecipe, onCanvas, aim, standInFor, fieldBeside, settingsEdge, SEQUENCER_WITHOUT } from "./tour-kit.mjs";
import { recipeSurface } from "./chapter-recipe-studio.mjs";

const ws = (sel) => `${WORKSPACE} ${sel}`;
const act = (name, more = "") => ws(`[data-action="${name}"]${more}`);
const page = (id) => act("page", `[data-page="${id}"]`);
const DEFAULT = ws("select[data-finisher-default]");
const DEFAULT_ENDING = ws("select[data-finisher-default-ending]");
const PRESET = act("new-finisher", "[data-preset]");
const group = (name) => ws(`[data-preset-group="${name}"]`);
const field = (key, tag = "") => ws(`${tag}[data-field="finisher.${key}"]`);
const LINK = ws("select[data-finisher-link]");

// The hand a step gets from the engine carries the surface; called directly (tests), the surface is added here.
const withSurface = (hand, ctx) => (hand.scrubTo ? hand : { ...hand, ...recipeSurface(hand, ctx) });
// A select's nth offered value (the one after it when the nth is `avoid`, the value it already has); `fallback` when
// the element shows no options (tests).
async function chooseNth(hand, sel, n, fallback, avoid) {
  const el = await waitFor(hand, sel, 10);
  if (!el) return null;
  const offered = el.options ? [...el.options].filter((o) => !o.disabled).map((o) => o.value) : null;
  const value = offered ? (offered[n] === avoid && avoid !== undefined ? offered[n + 1] : offered[n]) : fallback;
  if (value === undefined) return null;
  await hand.choose(sel, value);
  return value;
}

// ---- the practice finisher in the studio
const inPractice = () => {
  const w = workspaceOf();
  return w?.selected === TOUR_PRACTICE_ID && w.page === "finishers" && (w.isStudio?.() ?? !!w.studio) && !!w.drafts?.has?.(TOUR_PRACTICE_ID);
};
// Which Show me tour this play's practice draft was last entered for (the page steps go on with it).
const entered = new WeakMap();
// The practice draft of the window when it is `which` tour's (told by its name: no step renames it), else null.
const draftOf = (w, which) => {
  const draft = w.drafts?.get?.(TOUR_PRACTICE_ID);
  return draft?.name === practiceFinisher(which).name ? draft : null;
};
// The practice finisher open in the studio on Finishers: entered afresh (`fresh`, the first step of a Show me tour),
// else kept while it is still on screen, so the steps build on each other. Entered again when the GM or a step took the
// window elsewhere, with the draft as it was when it is still this tour's (a Back across the tours finds the other one).
async function practice(hand, ctx, which, { fresh = false } = {}) {
  if (fresh || !inPractice()) {
    if (!(await workspaceAt(hand, ctx, "finishers"))) return null;
    const w = workspaceOf();
    if (!w) return null;
    const kept = fresh ? null : draftOf(w, which);
    // Its name is kept by the stand-in, so draftOf still knows it as this tour's.
    if (!enterStudio(ctx, "finishers", kept ?? standInFor(practiceFinisher(which)))) return null;
    entered.set(ctx, which);
  }
  return (await waitFor(hand, ws(".an-studio"), 20)) ? workspaceOf() : null;
}
// The Finishers page's list (the studio closed): its default finisher and presets.
async function finishersList(hand, ctx) {
  if (!(await workspaceAt(hand, ctx, "finishers"))) return null;
  // A page click leaves a studio open on another page: Finishers again closes it.
  if (workspaceOf()?.studio && here(page("finishers"))) await hand.click(page("finishers"));
  return (await waitFor(hand, PRESET, 20)) ? workspaceOf() : null;
}

// ---- the chapter's turns. Back and Replay start the next run while a cut-short one still sleeps in a pause: a run
// counts as stale once a later step of the same play has begun, and its late put-back is skipped.
const turns = new WeakMap();
function begin(ctx) {
  const mine = (turns.get(ctx) ?? 0) + 1;
  turns.set(ctx, mine);
  return () => turns.get(ctx) === mine;
}
// The studio's ▶ a Show me step pressed plays on after the step (its step ends with the press): stopped when a page
// step begins.
function stopStudioPreview() {
  const w = workspaceOf();
  if (!w?.studioPlaying) return;
  try { w.stopEditorPreview?.(); } catch { /* stopped */ }
  w.studioPlaying = false;
}
const step = (kind, say, run, more = {}) => ({
  kind, say, surface: recipeSurface, ...more,
  show: async (hand, ctx) => {
    const live = begin(ctx);
    stopStudioPreview();
    return run(withSurface(hand, ctx), ctx, live);
  },
});

// ---- the Show me tours, reused: their steps without the intro and outro (which say Press Next or Finish).
export function reuseFinisher(which) {
  return finisherSteps(which).slice(1, -1).map((s, i) => ({
    kind: "setup", say: s.say, reused: true, surface: recipeSurface,
    show: async (hand, ctx) => {
      begin(ctx);
      if (await practice(hand, ctx, which, { fresh: i === 0 })) await s.show(withSurface(hand, ctx));
    },
  }));
}

// A preset draft a step opened: gone again (unsaved, it is only the window's), and only that one.
function dropDraft(id) {
  const w = workspaceOf();
  if (!id || id === TOUR_PRACTICE_ID || !w?.drafts?.has?.(id)) return;
  w.drafts.delete(id);
  w.dirty?.delete?.(id);
  if (w.selected === id) w.selected = TOUR_PRACTICE_ID;
  try { w.render?.(); } catch { /* closed */ }
}
// The first preset pressed: its new draft's id, else null.
async function openPreset(hand) {
  if (!(await waitFor(hand, PRESET, 20))) return null;
  const before = new Set(workspaceOf()?.drafts?.keys?.() ?? []);
  await hand.click(PRESET);
  await hand.pause(700);
  const w = workspaceOf(), id = w?.selected;
  return id && id !== TOUR_PRACTICE_ID && !before.has(id) && w.drafts?.has?.(id) ? id : null;
}

// The weapon the catalog had selected, noted once per play (the first note wins) and put back after the step and when
// the tour ends.
const weapons = new WeakMap();
const WEAPON_VIEW = ["selectedWeapon", "weaponMode", "stageIndex"];
function noteWeapon(ctx, w) {
  let seen = weapons.get(ctx);
  if (!seen) weapons.set(ctx, seen = new WeakMap());
  if (seen.has(w)) return;
  seen.set(w, Object.fromEntries(WEAPON_VIEW.map((k) => [k, w[k]])));
  ctx.borrow?.(() => weaponBack(ctx, w));
}
function weaponBack(ctx, w) {
  const was = weapons.get(ctx)?.get(w);
  if (!was || workspaceOf() !== w || WEAPON_VIEW.every((k) => w[k] === was[k])) return;
  Object.assign(w, was);
  try { w.render?.(); } catch { /* closed */ }
}

// The catalogs loaded once a play (as the Catalogs chapter does); a failure leaves the pages with what they have.
const loaded = new WeakSet();
async function loadCatalogs(ctx) {
  if (loaded.has(ctx)) return;
  loaded.add(ctx);
  try { await globalThis.game?.modules?.get?.(ID)?.api?.loadCatalogs?.(); } catch { /* the pages show what they have */ }
}

// The practice finishers' impacts are JB2A art: without JB2A the same finisher plays with core art (tour-kit
// standInFor; the token is still moved). Without Sequencer the caption says what turns it on, and whatever plays
// without it still plays.
// Aria's square (x 1000) to three squares past Brute's (x 1500), where he is flung.
const FIELD = Object.freeze({ x: 1000, y: 600, w: 1100, h: 500 });
const SHOW = [
  step("show", "A finisher moves the beaten token for real: flung, cut down, broken apart.", async (hand, ctx) => {
    aim(ctx);
    await fieldBeside(ctx, settingsEdge(), { focus: FIELD });
    // Never awaited: a preview's promise ends with its effect.
    await onCanvas(async () => {
      void previewRecipe(standInFor(practiceFinisher("flying")));
      await hand.pause(3000);
      void previewRecipe(standInFor(practiceFinisher("shattering")));
      await hand.pause(3000);
    });
  }, { needs: (active) => active("sequencer"), showWithout: true, without: SEQUENCER_WITHOUT }),
];

const PAGE = [
  step("setup", "The default finisher plays on kills no finisher claims, and says how they end.", async (hand, ctx) => {
    const w = await finishersList(hand, ctx);
    if (!w || !(await waitFor(hand, DEFAULT, 10))) return;
    const was = w.host?.defaultFinisher?.() ?? here(DEFAULT)?.value ?? "";
    const wasEnding = w.host?.defaultFinisherEnding?.() ?? "";
    // The ending shows once there is a default: a default first, then its ending, then both as they were.
    await chooseNth(hand, DEFAULT, 1, BY_DAMAGE_TYPE, was);
    await hand.pause(900);
    if (await chooseNth(hand, DEFAULT_ENDING, 1, Object.keys(FINISHER_ENDINGS)[0], wasEnding) !== null) {
      await hand.pause(1200);
      if (await waitFor(hand, DEFAULT_ENDING, 10)) await hand.choose(DEFAULT_ENDING, wasEnding);
    }
    if (await waitFor(hand, DEFAULT, 10)) await hand.choose(DEFAULT, was);
  }),
  step("setup", "Presets start a finisher already flung, in place or in pieces.", async (hand, ctx) => {
    if (!(await finishersList(hand, ctx))) return;
    for (const name of Object.keys(FINISHER_PRESET_GROUPS)) await point(hand, group(name));
    let id = null;
    try {
      id = await openPreset(hand);
      if (!id) return;
      await hand.pause(1500);
    } finally {
      dropDraft(id);
    }
    // Back to the practice finisher, as the steps before left it.
    await practice(hand, ctx, entered.get(ctx) ?? "shattering");
  }),
  step("setup", "In its settings: what it needs to play, a knockback, and how it ends.", async (hand, ctx) => {
    if (!(await practice(hand, ctx, entered.get(ctx) ?? "shattering"))) return;
    await hand.openSettings();
    if (!(await waitFor(hand, ws("[data-st-settings]"), 20))) return;
    // Needs shows only for a use or a killing blow; Knockback only without a held path.
    if (here(field("success", "select"))) await chooseNth(hand, field("success", "select"), 1, "critical");
    if (here(field("knockback", "input"))) await hand.choose(field("knockback", "input"), "2");
    await chooseNth(hand, field("ending", "select"), 1, "body");
    if (await waitFor(hand, ws("input[data-finisher-add]"), 10)) await hand.type(ws("input[data-finisher-add]"), "Longsword");
    await hand.pause(900);
    await hand.closeSettings();
  }),
  step("setup", "With PF2e Combater, players can pick finishers for their own strikes.", async (hand, ctx) => {
    if (!(await practice(hand, ctx, entered.get(ctx) ?? "shattering"))) return;
    await hand.openSettings();
    if (!(await waitFor(hand, ws("[data-finisher-players]"), 20))) return;
    await point(hand, ws("[data-finisher-players]"));
    await hand.pause(1200);
    await hand.closeSettings();
  }, { when: (env) => env.modules?.has?.("pf2e-combater") === true }),
  // PF2e's catalogs (spells, feats, weapons) carry the Finisher dropdown.
  step("setup", "A catalog entry can play a finisher on its kills.", async (hand, ctx, live) => {
    // The catalogs loaded first (once a play): a first visit would find the weapons page empty after the save.
    await loadCatalogs(ctx);
    if (!(await finishersList(hand, ctx))) return;
    let id = null, w = null;
    try {
      id = await openPreset(hand);
      if (!id || !(await waitFor(hand, act("save"), 20))) return;
      // Saved into the recipes setting, which the tour layers.
      await hand.click(act("save"));
      await hand.pause(900);
      if (workspaceOf()?.drafts?.has?.(id)) return;
      const saved = id;
      id = null;
      if (!(await workspaceAt(hand, ctx, "weapons"))) return;
      w = workspaceOf();
      if (w) noteWeapon(ctx, w);
      if (!(await waitFor(hand, act("select-weapon"), 20))) return;
      await hand.click(act("select-weapon"));
      if (!(await waitFor(hand, LINK, 20))) return;
      await hand.choose(LINK, saved);
      await hand.pause(1500);
      if (await waitFor(hand, LINK, 10)) await hand.choose(LINK, "");
    } finally {
      dropDraft(id);
      if (w && live()) weaponBack(ctx, w);
    }
  }, { when: (env) => env.systemId === "pf2e" }),
];

export const FINISHERS_STEPS = Object.freeze([...SHOW, ...reuseFinisher("flying"), ...reuseFinisher("shattering"), ...PAGE].map((s) => Object.freeze(s)));
