// Chapter 6 of the welcome tour's Spells and attacks, Flash screens. One of the GM's screens previewed in the editor,
// then the Flash page's own "Show me" tours (a sliding title and a signature move) without their intro and outro, then
// the page around them: the library's groups and switches, Plays at, the kinds of layer, the inspector's tabs, the
// fill-in words and the Combat Tracker's ⚡ bar.
//
// The Show me steps build on a practice screen (id tour-practice, never saved), entered through enterFlashPractice and
// held for Back and Replay. The GM's own editor (selection, draft, unsaved flag, playhead, undo, tab and panels) is
// noted once per play at the first touch and comes back when the tour ends. A library switch is the flashDefaults
// setting, written through game.settings.set, which the tour layers; the step turns it on and off again. The tracker's
// per-combat menu writes a flag on a practice combat (ctx.doc), which the tour removes with its other documents; the
// tracker only views it (never activated) and the GM's tab and viewed combat come back. Previews are local.
import { flashSurface, flashTourSteps, enterFlashPractice } from "../ui/flash-tour.mjs";
import { Interrupted } from "../ui/tour-engine.mjs";
import { manualPrompts } from "../engines/flash/flash-model.mjs";
import { JB2A_MODULES } from "../engines/camera/lens-friend-hit.mjs";
import { doc, here, waitFor, point, read, quietly, workspaceAt, workspaceOf, windowsBack, WORKSPACE } from "./tour-kit.mjs";

const PRACTICE = "tour-practice";
const FLASH_TRACKER = "flashTrackerMenus";
const ws = (sel) => `${WORKSPACE} ${sel}`;
const act = (name, more = "") => ws(`[data-action="${name}"]${more}`);
const PAGE = ws(".an-flash-page");
const EVENT = ws('select[data-flash-field="event"]');
const field = (key) => ws(`select[data-flash-field="${key}"]`);
const GROUPS = ["initiated", "start", "moment", "turns", "end", "action"];
const BAR = "[data-animater-flash-bar]";
const PRACTICE_NAMES = { slide: "Practice: a sliding title", signature: "Practice: Dragon's Fury" };

const editorOf = () => workspaceOf()?.flashEditor ?? null;
const redraw = (e) => { try { e?.w?.render?.(); } catch { /* closed */ } };
const quiet = (what, error) => console.warn(`Animater | tour: a Flash screens step went on without ${what}`, error);

// The stage's hand (Flash's own: points on the 16:9 stage, its time slider, fields on the inspector's other tab), made
// against the editor on screen when each primitive runs: the engine makes a step's hand before its show has opened the
// workspace.
export function flashScreensSurface(hand) {
  const live = () => {
    const e = editorOf();
    return flashSurface(e ?? { time: 0 }, e?.w?.root ?? doc() ?? { querySelector: () => null })(hand);
  };
  return { at: (x, y) => live().at(x, y), scrubTo: (ms) => live().scrubTo(ms), find: (selector) => live().find(selector) };
}
// The hand a step gets from the engine carries the surface; called directly (tests), the surface is added here.
const withSurface = (hand) => (hand.scrubTo ? hand : { ...hand, ...flashScreensSurface(hand) });

// ---- the GM's own editor, noted once per play (the first note wins) at the first touch and put back when the tour
// ends; only an editor still on screen is put back.
const GM_FIELDS = ["editing", "selectedId", "draft", "dirty", "layerIndex", "time", "undoStack", "redoStack", "tab", "showHelp", "showEffects", "showGallery", "showTours"];
const gm = new WeakMap();
function noteGm(ctx, e = editorOf()) {
  if (!e) return;
  let seen = gm.get(ctx);
  if (!seen) gm.set(ctx, seen = new WeakMap());
  if (seen.has(e)) return;
  seen.set(e, Object.fromEntries(GM_FIELDS.map((k) => [k, e[k]])));
  ctx.borrow?.(() => gmBack(ctx, e));
}
function gmBack(ctx, e) {
  const was = gm.get(ctx)?.get(e);
  if (!was || editorOf() !== e) return;
  stopPreview(e, false);
  Object.assign(e, was);
  redraw(e);
}

// A preview the editor is playing (a step's ▶ plays on after it): stopped.
function stopPreview(e = editorOf(), render = true) {
  if (!e || (!e.playing && !e.preview)) return;
  try { e.preview?.stop?.(); } catch { /* stopped */ }
  e.playing = false;
  if (render) redraw(e);
}

// ---- the practice screen in the editor
const inPractice = () => {
  const w = workspaceOf(), e = w?.flashEditor;
  return w?.page === "flash" && !!e?.editing && e.selectedId === PRACTICE && e.draft?.id === PRACTICE;
};
// Which Show me tour this play's practice screen was last entered for (the page steps go on with it).
const entered = new WeakMap();
// `which` tour's practice screen, fresh, held for Back and Replay. A Back lands on the practice screen in the editor
// even when the GM or a step took it elsewhere meanwhile.
function enter(ctx, e, which) {
  noteGm(ctx, e);
  const slot = { pair: null };
  // Held before anything changes: after Stop it throws Interrupted and the editor is left as it was.
  ctx.hold?.("flash", {
    snapshot: () => slot.pair?.snapshot() ?? null,
    restore: (s) => {
      if (!s || !slot.pair) return;
      if (JSON.parse(s.draft)?.id === PRACTICE) {
        Object.assign(e, { selectedId: PRACTICE, editing: true });
        if (e.w && workspaceOf() === e.w) e.w.page = "flash";
      }
      slot.pair.restore(s);
    },
  });
  stopPreview(e, false);
  slot.pair = enterFlashPractice(e, which);
  entered.set(ctx, which);
  return e;
}
// The Flash page open in the workspace (its library or editor), with its editor; null if it never came.
async function flashPage(hand, ctx) {
  noteGm(ctx);
  if (!(await workspaceAt(hand, ctx, "flash"))) return null;
  if (!(await waitFor(hand, PAGE, 20))) return null;
  const e = editorOf();
  noteGm(ctx, e);
  return e;
}
// The practice screen open in the editor: entered afresh (`fresh`, a Show me tour's first step), else kept while it is
// still on screen, so the steps build on each other. When the GM or a step took the editor elsewhere, the screen comes
// back as it was if it is still this tour's (`which`; null: any tour's), else `which`'s is entered.
async function practice(hand, ctx, which, { fresh = false } = {}) {
  if (!fresh && inPractice()) return editorOf();
  // On Flash already, the page button closes the editor: it is opened again below.
  const e = await flashPage(hand, ctx);
  if (!e) return null;
  stopPreview(e, false);
  const ours = e.selectedId === PRACTICE && e.draft?.id === PRACTICE && (which === null || e.draft?.name === PRACTICE_NAMES[which]);
  if (fresh || !ours) enter(ctx, e, which ?? entered.get(ctx) ?? "signature");
  else { e.editing = true; redraw(e); }
  return (await waitFor(hand, EVENT, 20)) ? e : null;
}

// ---- the chapter's turns. Back and Replay start the next run while a cut-short one still sleeps in a pause: a run
// counts as stale once a later step of the same play has begun, and its late put-back is skipped.
const turns = new WeakMap();
function begin(ctx) {
  const mine = (turns.get(ctx) ?? 0) + 1;
  turns.set(ctx, mine);
  return () => turns.get(ctx) === mine;
}
// A failure inside a step (a background that isn't there without JB2A) ends only that step: Next, Back and Stop
// (Interrupted) still end it as the engine expects.
async function guarded(fn) {
  try { return await fn(); } catch (error) {
    if (error instanceof Interrupted) throw error;
    quiet("one of its parts", error);
    return undefined;
  }
}
const step = (kind, say, run) => ({
  kind, say,
  show: (hand, ctx) => guarded(() => {
    const live = begin(ctx);
    stopPreview();
    return run(withSurface(hand), ctx, live);
  }),
});

// ---- the Show me tours, reused: their steps without the intro and outro (which say Press Next or Finish), each
// played against the editor on screen when it runs. A step whose look is JB2A's art (the signature move's Ember fog
// backdrop) says so when no JB2A module is on, and still plays (the bars show without it).
const JB2A_ART = { needs: (active) => JB2A_MODULES.some((id) => active(id)), showWithout: true, without: "Animated backgrounds are JB2A's art; turn JB2A on in Manage Modules to see them." };
export function reuseFlash(which) {
  return flashTourSteps(null, null, which).slice(1, -1).map((s, i) => ({
    kind: "setup", say: s.say, reused: true, surface: flashScreensSurface, ...(s.jb2a ? JB2A_ART : {}),
    show: (hand, ctx) => guarded(async () => {
      begin(ctx);
      stopPreview();
      const e = await practice(hand, ctx, which, { fresh: i === 0 });
      if (!e) return;
      await flashTourSteps(e, e.w?.root ?? doc(), which)[i + 1].show(withSurface(hand));
    }),
  }));
}

// The layers a step added, by id (the effects go in at the bottom, the rest on top): removed again with their × buttons.
async function removeLayers(hand, e, ids) {
  for (const id of ids) {
    const i = e.draft?.layers?.findIndex((l) => l.id === id) ?? -1;
    if (i < 0) continue;
    const sel = act("flash-layer-remove", `[data-index="${i}"]`);
    if (!(await waitFor(hand, sel, 10))) return;
    await hand.click(sel);
    await hand.pause(300);
  }
}

// ---- the practice combat in the Combat Tracker: made once a play, viewed (never activated); the GM's sidebar tab and
// viewed combat noted once a play and put back when the tour ends.
const combats = new WeakMap();
async function practiceCombat(ctx) {
  const had = combats.get(ctx), all = globalThis.game?.combats;
  if (had && (!all?.get || all.get(had.id))) return had;
  const combat = await ctx.doc?.("Combat", { scene: ctx.scene?.id });
  if (combat) combats.set(ctx, combat);
  return combat ?? null;
}
const trackers = new WeakSet();
function noteTracker(ctx) {
  if (trackers.has(ctx)) return;
  trackers.add(ctx);
  const sidebar = globalThis.ui?.sidebar, tracker = globalThis.ui?.combat;
  const tab = sidebar?.tabGroups?.primary ?? sidebar?.activeTab ?? null, viewed = tracker?.viewed ?? null;
  const folded = sidebar?.expanded === false;
  ctx.borrow?.(() => {
    if (folded) { try { if (sidebar.expanded) (sidebar.collapse ?? (() => sidebar.toggleExpanded?.(false))).call(sidebar); } catch { /* as it is */ } }
    try { if (tracker && tracker.viewed !== viewed) { tracker.viewed = viewed; tracker.render?.(); } } catch { /* closed */ }
    try { if (tab && (sidebar.tabGroups?.primary ?? sidebar.activeTab) !== tab) sidebar.changeTab?.(tab, "primary"); } catch { /* as it is */ }
  });
}
// The sidebar opened out (Foundry folds it to its tab icons): the tracker's ⚡ bar shows only on an open sidebar.
function openSidebar() {
  const sidebar = globalThis.ui?.sidebar;
  if (!sidebar || sidebar.expanded !== false) return;
  try { (sidebar.expand ?? (() => sidebar.toggleExpanded?.(true))).call(sidebar); } catch { /* as it is */ }
}
// A screen the ▶ can play without asking for names (a {manual} word opens a dialog): the first offered one.
function playable(id) {
  const screens = editorOf()?.host?.flashScreens?.() ?? [];
  const screen = screens.find((s) => s.id === id);
  return !screen || manualPrompts(screen).length === 0;
}

const SHOW = [
  step("show", "A flash screen takes the whole screen for a moment: a title, a band, a burst.", async (hand, ctx, live) => {
    const e = await flashPage(hand, ctx);
    if (!e) return;
    // The practice screen first, so selecting a tile never asks about the GM's unsaved one; then the library.
    enter(ctx, e, "slide");
    e.editing = false;
    redraw(e);
    if (!(await waitFor(hand, act("flash-select"), 20))) return;
    await hand.click(act("flash-select"));
    if (!(await waitFor(hand, act("flash-preview"), 20))) return;
    try {
      await hand.click(act("flash-preview"));
      await hand.pause(3000);
    } finally {
      if (live()) stopPreview();
    }
  }),
];

const PAGE_STEPS = [
  step("setup", "The library sorts screens by when they play; each event's switch turns its screen on or off.", async (hand, ctx) => {
    // The page button closes the editor: the library.
    const e = await flashPage(hand, ctx);
    if (!e) return;
    if (e.editing && here(act("flash-back"))) await hand.click(act("flash-back"));
    for (const key of GROUPS) await point(hand, ws(`[data-flash-group="${key}"]`));
    // On and off again: the flashDefaults setting, layered by the tour.
    const toggle = act("flash-moment-toggle");
    if (!(await waitFor(hand, toggle, 10))) return;
    await hand.click(toggle);
    await hand.pause(1200);
    if (await waitFor(hand, toggle, 10)) await hand.click(toggle);
  }),
  step("setup", "Plays at picks the moment; turns pick whose turn and who sees it.", async (hand, ctx) => {
    if (!(await practice(hand, ctx, null))) return;
    await hand.choose(EVENT, "turn");
    for (const key of ["turnsOf", "audience"]) if (await waitFor(hand, field(key), 10)) await point(hand, field(key));
    await hand.pause(600);
    if (await waitFor(hand, EVENT, 10)) await hand.choose(EVENT, "start");
  }),
  step("setup", "Seven kinds of layer, and five effects from the effects menu.", async (hand, ctx, live) => {
    const e = await practice(hand, ctx, null);
    if (!e) return;
    const before = new Set((e.draft?.layers ?? []).map((l) => l.id));
    const added = () => (e.draft?.layers ?? []).filter((l) => !before.has(l.id)).map((l) => l.id);
    try {
      for (const kind of ["image", "band", "shake"]) {
        const sel = act("flash-add", `[data-kind="${kind}"]`);
        if (!(await waitFor(hand, sel, 10))) return;
        await hand.click(sel);
        await hand.pause(400);
      }
      if (!(await waitFor(hand, act("flash-effects"), 10))) return;
      await hand.click(act("flash-effects"));
      const effect = ws('.an-flash-effects-menu [data-action="flash-add"]');
      if (!(await waitFor(hand, effect, 10))) return;
      await hand.click(effect);
      await hand.pause(900);
      await removeLayers(hand, e, added());
    } finally {
      // The effects menu left open by a cut-short run closes.
      if (live() && e.showEffects) { e.showEffects = false; redraw(e); }
    }
  }),
  step("setup", "Each layer has its look, place, timing and entrance; the Screen tab holds the backdrop and music.", async (hand, ctx) => {
    if (!(await practice(hand, ctx, null))) return;
    const layerTab = act("flash-tab", '[data-tab="layer"]'), screenTab = act("flash-tab", '[data-tab="screen"]');
    if (here(layerTab)) await hand.click(layerTab);
    const entrance = ws('select[data-flash-layer-field="enter"]');
    if (await waitFor(hand, entrance, 10)) { await point(hand, entrance); await hand.pause(700); }
    if (!(await waitFor(hand, screenTab, 10))) return;
    await hand.click(screenTab);
    const opacity = ws('input[data-flash-field="backdrop.opacity"]');
    if (await waitFor(hand, opacity, 10)) await hand.choose(opacity, "0.4");
    // The Screen tab held long enough to read: its backdrop picture and its music, pointed at (seen live: the step ended
    // as the tab came, and the next step opened on it).
    for (const key of ["backdrop.media", "sound.volume"]) {
      const sel = ws(`[data-flash-field="${key}"]`);
      if (here(sel)) { await point(hand, sel); await hand.pause(900); }
    }
    await hand.pause(600);
  }),
  step("setup", "Fill-in words put the actor's or the attack's name in the text.", async (hand, ctx, live) => {
    const e = await practice(hand, ctx, null);
    if (!e) return;
    try {
      if (!e.showHelp) await hand.click(act("flash-help"));
      if (await waitFor(hand, ws("[data-flash-help]"), 10)) { await point(hand, ws("[data-flash-help]")); await hand.pause(900); }
      // The words go into a text layer: one is picked (on the Layer tab) when none is selected.
      const chip = act("flash-insert-var", "[data-var]");
      if (!here(chip)) {
        const i = e.draft?.layers?.findIndex((l) => l.kind === "text") ?? -1;
        if (i >= 0 && here(act("flash-layer", `[data-index="${i}"]`))) await hand.click(act("flash-layer", `[data-index="${i}"]`));
        if (here(act("flash-tab", '[data-tab="layer"]'))) await hand.click(act("flash-tab", '[data-tab="layer"]'));
      }
      if (await waitFor(hand, chip, 10)) { await hand.click(chip); await hand.pause(700); }
      if (e.showHelp && here(act("flash-help"))) await hand.click(act("flash-help"));
    } finally {
      if (live() && e.showHelp) { e.showHelp = false; redraw(e); }
    }
  }),
  // The workspace put away first (windowsBack): it sat over the sidebar and the step showed the flash editor, never the
  // tracker (seen live). The sidebar is opened out when the GM had it folded, and folded again when the tour ends.
  step("setup", "In the Combat Tracker, the ⚡ bar picks this fight's start and end screens.", async (hand, ctx) => {
    // The bar shows with its setting on: turned on through the layer.
    if (read(FLASH_TRACKER) === false) await quietly(ctx, FLASH_TRACKER, true);
    const combat = await practiceCombat(ctx);
    if (!combat) return;
    await windowsBack(ctx);
    noteTracker(ctx);
    const tracker = globalThis.ui?.combat;
    try {
      if (tracker) tracker.viewed = combat;
      openSidebar();
      globalThis.ui?.sidebar?.changeTab?.("combat", "primary");
      await tracker?.render?.();
    } catch (error) { quiet("the Combat Tracker", error); }
    if (!(await waitFor(hand, BAR, 20))) return;
    await point(hand, BAR);
    // This combat's opening: the first screen offered (after Default, Random and None).
    const start = `${BAR} select[data-animater-flash="start"]`;
    const el = await waitFor(hand, start, 10);
    const offered = [...(el?.options ?? [])].map((o) => o.value).filter((v) => !["", "random", "none"].includes(v));
    const pick = offered.find(playable);
    if (pick) { await hand.choose(start, pick); await hand.pause(700); }
    // ▶ plays it on this screen only.
    if (pick && (await waitFor(hand, `${BAR} [data-animater-flash-test]`, 10))) {
      await hand.click(`${BAR} [data-animater-flash-test]`);
      await hand.pause(2500);
    }
  }),
];

export const FLASH_SCREENS_STEPS = Object.freeze([...SHOW, ...reuseFlash("slide"), ...reuseFlash("signature"), ...PAGE_STEPS].map((s) => Object.freeze(s)));
