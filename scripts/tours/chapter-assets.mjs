// Chapter 3 of the welcome tour's Spells and attacks, Assets: the media library. Its tabs and an audition, search, the
// star and the collections, the filters, a JB2A effect's variants and the preview's view (both only with JB2A), the
// sources, Browse from a practice stage with Use for stage, and the Tokenshade tab.
//
// Everything stays on this screen. The library's own state (tab, search, filters, collection, selection, preview
// settings, the view and sources panels, favourites and recent picks) is noted once per play, the first time a step
// sees it, and put back after every step and once more when the tour ends; a library the tour itself made in the GM's
// own workspace goes with the tour, so it is made afresh from the real settings next time. The star and Use for stage
// save the library's preferences (the client setting mediaLibrary) a moment later through game.settings.set, which the
// tour layers; a save landing after Stop would reach the real setting, so the steps save at once through ctx.set and
// drop the window's delayed one. Browse files and Add folder open Foundry's file picker: only pointed at. Use for stage
// edits only the tour's practice draft (enterStudio), held for Back and Replay; the GM's studio comes back when the
// tour ends.
//
// The library opened from the sidebar shows as a GM opens it there: choosing for nothing. With a recipe selected the
// library reads as a picker for it ("Back to Ember shot", "Choosing for Source · stage 1", Use for its stage), and a
// teleport picker leaves its target; seen live, a recipe the window still had selected, then the practice draft of the
// Browse step, put every other step of the chapter in that mode. So every step but Browse shows the library with no
// recipe selected and no target (the GM's selection and target come back when the tour ends: tour-kit keepGmWorkspace
// and this chapter's own put-back).
import { validateRecipe } from "../core/model.mjs";
import { TOUR_PRACTICE_ID } from "../ui/finisher-tour.mjs";
import { doc, here, waitFor, point, workspaceAt, workspaceOf, WORKSPACE, enterStudio, standIn } from "./tour-kit.mjs";
import { recipeSurface } from "./chapter-recipe-studio.mjs";

const ws = (sel) => `${WORKSPACE} ${sel}`;
const act = (name, more = "") => ws(`[data-action="${name}"]${more}`);
const LIBRARY = ws("[data-media-library]");
const tab = (value) => act("media-type", `[data-value="${value}"]`);
const collection = (value) => act("media-collection", `[data-value="${value}"]`);
const SEARCH = ws('input[data-search="assets"]');
const filter = (key) => ws(`select[data-media-filter="${key}"]`);
const previewField = (key) => ws(`[data-media-preview="${key}"]`);
// The first card of the list (the cards come before the detail pane).
const CARD = act("media-inspect");
const CARD_STAR = ws('.an-media-card [data-action="media-favorite"]');
const star = (id) => ws(`.an-media-card [data-action="media-favorite"][data-id="${id}"]`);
const VIEW = ws("[data-media-view-panel]"), SOURCES = ws("[data-media-sources]");

// ---- the library's own state: noted once per play and workspace (the first note wins), put back after each step
const libOf = (w = workspaceOf()) => w?.mediaLibrary ?? null;
const viewOf = (lib) => ({
  filters: { ...lib.filters }, preview: { ...lib.preview }, selectedId: lib.selectedId ?? null, file: lib.file ?? null, page: lib.page ?? 0,
  target: lib.target ?? null, autoCategory: lib.autoCategory ?? null, favorites: [...(lib.prefs?.favorites ?? [])], recent: [...(lib.prefs?.recent ?? [])],
});
const panelsOpen = () => ({ view: !!here(VIEW)?.open, sources: !!here(SOURCES)?.open });
// A save the window put off (preferences) or a search still waiting out its pause: dropped, so neither lands later.
function dropTimers(lib) {
  clearTimeout(lib.persistTimer);
  clearTimeout(lib.searchTimer);
  lib.persistTimer = null;
  lib.searchTimer = null;
}
// The noted state put back on the library; true when anything differed.
function putBack(lib, view) {
  const differs = lib.target !== view.target || JSON.stringify(viewOf(lib)) !== JSON.stringify(view);
  Object.assign(lib, { filters: { ...view.filters }, preview: { ...view.preview }, selectedId: view.selectedId, file: view.file, page: view.page, target: view.target, autoCategory: view.autoCategory });
  if (lib.prefs) Object.assign(lib.prefs, { favorites: [...view.favorites], recent: [...view.recent] });
  return differs;
}
const notes = new WeakMap();
// The library of the open workspace noted for this play: whether the workspace had one when this play first saw it,
// and its state the first time there was one. Its end-of-tour put-back is handed over at that first sight, before the
// kit's own workspace put-back (which redraws the workspace after it).
function noteLibrary(ctx) {
  const w = workspaceOf();
  if (!w) return null;
  let seen = notes.get(ctx);
  if (!seen) notes.set(ctx, seen = new WeakMap());
  let note = seen.get(w);
  if (!note) {
    note = { had: !!w.mediaLibrary, lib: null, view: null, panels: panelsOpen() };
    seen.set(w, note);
    ctx.borrow?.(() => libraryEnd(w, note));
  }
  if (!note.lib && w.mediaLibrary) { note.lib = w.mediaLibrary; note.view = viewOf(note.lib); }
  return note;
}
// The View and Sources panels open or closed as noted; true when either changed.
function panelsBack(note) {
  let changed = false;
  for (const [sel, key] of [[VIEW, "view"], [SOURCES, "sources"]]) {
    const el = here(sel);
    if (el && !!el.open !== note.panels[key]) { el.open = note.panels[key]; changed = true; }
  }
  return changed;
}
// Before and after a step: the library and its two panels as noted, with no target (only the Browse step picks for a
// stage), redrawn when anything changed.
function libraryBack(ctx) {
  const w = workspaceOf(), note = w && notes.get(ctx)?.get(w), lib = libOf(w);
  if (!note?.lib || lib !== note.lib) return;
  dropTimers(lib);
  let changed = panelsBack(note);
  if (putBack(lib, { ...note.view, target: null })) changed = true;
  if (!changed) return;
  try { lib.render?.(); } catch { /* not on the page */ }
  const input = here(SEARCH);
  if (input && input.value !== lib.filters.search) input.value = lib.filters.search;
}
// The tour's end: a library the tour made goes (made afresh from the real settings next time), the GM's is put back.
function libraryEnd(w, note) {
  if (workspaceOf() !== w) return;
  const lib = libOf(w);
  if (!lib) return;
  dropTimers(lib);
  if (!note.had) {
    try { void lib.stopTokenPreview?.(); } catch { /* stopped */ }
    delete w.mediaLibrary;
    return;
  }
  if (lib !== note.lib) return;
  const panels = panelsBack(note);
  if (putBack(lib, note.view) || panels) { try { lib.render?.(); } catch { /* not on the page */ } }
}
// What the window would save a moment later, saved now through the tour's layer (ctx.set throws after Stop, so it
// never reaches the real setting), and the window's own delayed save dropped.
async function saveNow(hand, ctx) {
  await hand.pause(100);
  const lib = libOf();
  if (!lib?.prefs) return;
  dropTimers(lib);
  const p = lib.prefs;
  await ctx.set("mediaLibrary", { favorites: [...p.favorites], recent: [...p.recent], custom: p.custom ?? [], sources: p.sources ?? [] });
}
const stopAudio = () => {
  for (const audio of doc()?.querySelectorAll?.(`${WORKSPACE} audio`) ?? []) { try { audio.pause?.(); } catch { /* gone */ } }
};

// The library as the sidebar's Assets opens it: no recipe selected for it to choose for, no picker's target. Only on a
// window this play has seen (workspaceAt keeps the GM's own selection to put back when the tour ends).
function choosingNothing() {
  const w = workspaceOf();
  if (!w || (w.selected == null && !w.studio && !w.mediaLibrary?.target)) return;
  Object.assign(w, { selected: null, studio: false });
  if (w.mediaLibrary) w.mediaLibrary.target = null;
  try { w.render?.(); } catch { /* closed */ }
}
// The workspace on Assets, choosing for nothing, with the library on screen; null when either never came.
async function library(hand, ctx) {
  if (!(await workspaceAt(hand, ctx, "assets"))) return null;
  choosingNothing();
  noteLibrary(ctx);
  if (!(await waitFor(hand, LIBRARY))) return null;
  noteLibrary(ctx);
  return LIBRARY;
}
// A tab pressed, and the first card waited for; false when no card came.
async function firstCard(hand, value) {
  if (here(tab(value))) await hand.click(tab(value));
  return !!(await waitFor(hand, CARD, 20));
}
// A press, a look, and pressed again.
async function twice(hand, sel, ms = 900) {
  if (!here(sel)) return;
  await hand.click(sel);
  await hand.pause(ms);
  if (await waitFor(hand, sel, 10)) await hand.click(sel);
}
// A panel (details) opened by its summary, unless it already is.
async function openPanel(hand, sel) {
  const panel = await waitFor(hand, sel, 10);
  if (!panel) return false;
  if (!panel.open) await hand.click(`${sel} > summary`);
  await hand.pause(500);
  return true;
}

// ---- the chapter. Back and Replay start the next run while a cut-short one still sleeps in a pause: a run counts as
// stale once a later step of the same play has begun, and its late put-back is skipped (the later step puts back too).
const turns = new WeakMap();
const step = (kind, say, run, more = {}) => ({
  kind, say, ...more,
  show: async (hand, ctx) => {
    const mine = (turns.get(ctx) ?? 0) + 1;
    turns.set(ctx, mine);
    noteLibrary(ctx);
    // A step cut short may have left its filter or tab: each step starts from the noted library too.
    libraryBack(ctx);
    try { await run(hand, ctx); } finally {
      stopAudio();
      if (turns.get(ctx) === mine) libraryBack(ctx);
    }
  },
});

// The practice draft: a stand-in impact for art, and without JB2A a sound stage beside it, selected, for a sound.
const SOUND = "modules/animater/assets/sounds/surfaces/kenney/chop.ogg";
const practiceArt = () => ({ ...standIn("impact"), id: TOUR_PRACTICE_ID });
const practiceSound = () => validateRecipe({
  id: TOUR_PRACTICE_ID, name: "Practice", trigger: "manual",
  stages: [...standIn("impact").stages, { stageId: "s", kind: "sound", soundFile: SOUND, duration: 1200, startMode: "with", startRef: "a", startOffset: 0 }],
});
const BROWSE = "From a stage, Browse opens the library to pick its art; Use for stage puts it in.";
async function browse(hand, ctx, { sound }) {
  if (!(await workspaceAt(hand, ctx, "recipes"))) return;
  noteLibrary(ctx);
  const w = enterStudio(ctx, "recipes", sound ? practiceSound() : practiceArt());
  if (!w) return;
  if (sound) { w.stageIndex = 1; w.render(); }
  if (!(await waitFor(hand, ws(".an-studio"), 20))) return;
  // A sound stage's Browse opens the library on Sounds; an effect stage's art picker on Animations.
  const picker = sound ? act("browse-sound") : ws('button.an-asset-picker[data-action="browse"]');
  if (!(await recipeSurface(hand).find(picker))) return;
  await hand.click(picker);
  if (!(await waitFor(hand, LIBRARY, 20))) return;
  noteLibrary(ctx);
  if (!(await firstCard(hand, sound ? "audio" : "image"))) return;
  await hand.click(CARD);
  await hand.pause(1200);
  await point(hand, act("media-add"));
  // Use for stage puts it on the practice stage and goes back to the studio.
  if (here(act("media-apply"))) { await hand.click(act("media-apply")); await saveNow(hand, ctx); }
  await hand.pause(1500);
  if (here(act("media-back"))) await hand.click(act("media-back"));
}

const STEPS = [
  step("show", "Every animation, sound and picture Animater can use, in one library.", async (hand, ctx) => {
    if (!(await library(hand, ctx))) return;
    for (const value of ["animation", "audio", "image", "all"]) {
      if (!here(tab(value))) continue;
      await hand.click(tab(value));
      await hand.pause(900);
    }
    // A sound card auditions when inspected (on this screen only).
    if (!(await firstCard(hand, "audio"))) return;
    await hand.click(CARD);
    await hand.pause(2000);
  }),
  step("setup", "Search and filters find one quickly; the star keeps it under Favourites.", async (hand, ctx) => {
    if (!(await library(hand, ctx))) return;
    if (here(tab("audio"))) await hand.click(tab("audio"));
    if (!(await waitFor(hand, SEARCH, 10))) return;
    await hand.type(SEARCH, "hit");
    await hand.pause(500);
    const id = (await waitFor(hand, CARD_STAR, 20))?.dataset?.id;
    if (!id) return;
    await hand.click(star(id));
    await saveNow(hand, ctx);
    await hand.pause(700);
    await hand.click(collection("favorites"));
    await hand.pause(1400);
    await hand.click(collection("all"));
    await hand.pause(700);
    // The same star again: unstarred.
    if (await waitFor(hand, star(id), 20)) {
      await hand.click(star(id));
      await saveNow(hand, ctx);
      await hand.pause(700);
    }
    await hand.click(collection("recent"));
    await hand.pause(1400);
  }),
  step("setup", "Filters sort by source, category, colour and length.", async (hand, ctx) => {
    if (!(await library(hand, ctx))) return;
    // Sounds list Animater's own even without JB2A.
    if (here(tab("audio"))) await hand.click(tab("audio"));
    const el = await waitFor(hand, filter("category"), 10);
    const value = el?.options ? [...el.options][1]?.value : undefined;
    if (value === undefined) return;
    await hand.choose(filter("category"), value);
    await hand.pause(1500);
    if (await waitFor(hand, act("media-clear"), 10)) await hand.click(act("media-clear"));
    await hand.pause(700);
  }),
  step("setup", "One effect comes in colours and sizes: pick a variant.", async (hand, ctx) => {
    if (!(await library(hand, ctx)) || !(await firstCard(hand, "animation"))) return;
    await hand.click(CARD);
    await hand.pause(900);
    // Another colour and another variant than the one shown.
    for (const sel of [act("media-group"), act("media-color", '[aria-pressed="false"]:not([disabled])'), act("media-variant", '[aria-pressed="false"]:not([disabled])')]) {
      if (!(await waitFor(hand, sel, 10))) continue;
      await hand.click(sel);
      await hand.pause(1000);
    }
  }, { when: (env) => env.jb2a }),
  step("setup", "The view sets the background, zoom, speed and looping of the preview.", async (hand, ctx) => {
    if (!(await library(hand, ctx)) || !(await firstCard(hand, "animation"))) return;
    await hand.click(CARD);
    await hand.pause(600);
    if (!(await openPanel(hand, VIEW))) return;
    const background = here(previewField("background"))?.value === "light" ? "dark" : "light";
    // Zoom is in percent: 1.5 times is 150.
    for (const [key, value] of [["background", background], ["size", "150"], ["rate", "0.5"]]) {
      if (!here(previewField(key))) continue;
      await hand.choose(previewField(key), value);
      await hand.pause(900);
    }
    await twice(hand, act("media-preview-loop"));
  }, { when: (env) => env.jb2a }),
  step("setup", "Sources are where the library looks: your own folders join JB2A and the sound packs.", async (hand, ctx) => {
    if (!(await library(hand, ctx))) return;
    // Browse files is not offered on the Tokenshade tab.
    if (!here(act("media-import")) && here(tab("audio"))) await hand.click(tab("audio"));
    if (!(await openPanel(hand, SOURCES))) return;
    // Both open Foundry's file picker: pointed at, never pressed.
    await point(hand, act("media-import"));
    await point(hand, act("media-source-add"));
    if (here(act("media-refresh"))) await hand.click(act("media-refresh"));
    await hand.pause(1500);
  }),
  step("setup", BROWSE, (hand, ctx) => browse(hand, ctx, { sound: false }), { when: (env) => env.jb2a }),
  step("setup", BROWSE, (hand, ctx) => browse(hand, ctx, { sound: true }), { when: (env) => !env.jb2a }),
  step("setup", "The Tokenshade tab lists looks for tokens, previewed on the stand-in.", async (hand, ctx) => {
    if (!(await library(hand, ctx)) || !(await firstCard(hand, "tokenfx"))) return;
    await hand.click(CARD);
    await hand.pause(1500);
    // Preview on canvas plays on the GM's selected token: pointed at.
    await point(hand, act("media-fx-canvas"));
    await hand.pause(900);
  }),
];

export const ASSETS_STEPS = Object.freeze(STEPS.map((s) => Object.freeze(s)));
