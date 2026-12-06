// Plays one welcome tour chapter (tours/chapters.mjs) on a throwaway practice scene inside a sealed tour session:
// settings writes stay on this screen (tour-settings.mjs), the clock is the tour's own (tour-clock.mjs) and every
// document the chapter makes is practice (practice-docs.mjs). Whatever happens, the tour ends, the practice documents
// go, the GM is back on the scene they were viewing and the practice scene is deleted.
import { ID } from "../core/model.mjs";
import { beginTour, endTour, isTouring } from "./tour-session.mjs";
import { PRACTICE_OPS, PRACTICE_OWNER, clearPracticeScenes, isPractice } from "./cutscene-practice-scene.mjs";
import { makePractice, clearPracticeDocs } from "./practice-docs.mjs";
import { tourWrites, resetTourWrites } from "./tour-settings.mjs";
import { setTourClock, replaceTourClock, tourClock } from "./tour-clock.mjs";
import { runTour, Interrupted } from "../ui/tour-engine.mjs";
import { chapterById } from "../tours/chapters.mjs";
import { markWatched } from "../ui/welcome-tour.mjs";
import { hasJb2a, hasSequencer, captionStrip } from "../tours/tour-kit.mjs";
import { rowOf } from "../tours/tour-options.mjs";

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const warn = (message) => globalThis.ui?.notifications?.warn?.(message);

// What this world has, for a step's when(env) and a settings row's own when (the settings window's env, plus JB2A and
// Sequencer).
export function tourEnv() {
  const game = globalThis.game;
  const mods = game?.modules;
  return {
    isGM: game?.user?.isGM === true,
    systemId: game?.system?.id ?? "",
    modules: new Set([...(mods?.values?.() ?? mods ?? [])].filter((m) => m?.active).map((m) => m.id)),
    jb2a: hasJb2a(),
    sequencer: hasSequencer(),
  };
}

// A step plays only where it applies: its own when(env), and for an option step its settings row's when (a PF2e-only
// row is left out on dnd5e, as the settings window leaves it out).
const applies = (step, env) => {
  if (!(step.when?.(env) ?? true)) return false;
  if (step.kind !== "option") return true;
  return rowOf(step.row)?.when?.(env) ?? true;
};
// A mirror or checklist row has no setting of its own: its title and about, as the settings window shows them.
const rowCaption = (step) => {
  const row = step.field ? null : rowOf(step.row);
  return row?.mirror || row?.checklist ? { name: row.title, hint: row.about ?? "" } : null;
};

// The engine's steps: an option step is captioned by its setting's own name and hint: the field's (an extra under a
// row), else the row's.
// A row can be a menu (registerMenu), which game.settings.menus holds instead of the settings.
// An item that is no setting (a button, a tool) gives its own name and hint through caption(); a mirror or checklist
// row, its SETTINGS_TABS title and about. A step that needs a
// module (needs(active)) plays only when that module is active; otherwise it says what turns it on and only pauses (or,
// with showWithout, says so and still shows what it can).
// A step whose when(env) is false, or whose settings row's is, is left out. A step's own surface (an editor's hand
// primitives) gets the hand and the chapter context.
export function chapterSteps(chapter, settingsRegistry, ctx = {}, menus = null, { active = (id) => globalThis.game?.modules?.get?.(id)?.active === true, env = tourEnv() } = {}) {
  return (chapter?.steps ?? []).filter((step) => applies(step, env)).map((step) => {
    const key = step.kind === "option" ? step.field ?? step.row : null;
    const full = `${ID}.${key}`;
    // A caption() that throws (a list not loaded yet) falls back to the step's own words, not a chapter that won't start.
    const own = () => { try { return step.caption?.() ?? null; } catch { return null; } };
    const reg = (key ? settingsRegistry?.get?.(full) ?? menus?.get?.(full) : null) ?? own() ?? (key ? rowCaption(step) : null);
    let say = reg ? `<b>${esc(reg.name)}</b> — ${esc(reg.hint)}` : step.say ?? "";
    if (step.needs && !step.needs(active)) {
      if (step.without) say += ` <em>${esc(step.without)}</em>`;
      // showWithout: the step still has something to show without the module (it leaves out its own demo itself).
      if (!step.showWithout) return { say, show: (hand) => hand.pause(1200) };
    }
    return { say, show: (hand) => step.show?.(hand, ctx), surface: step.surface && ((hand) => step.surface(hand, ctx)) };
  });
}

// Windows the tour opened itself, closed when it ends (they would show the tour's values afterwards).
const opened = new Set();
// Settings windows that were already open and that the tour brought forward: kept open, and redrawn once the tour has
// ended so they show the real values again (the tour's own edits went into their inputs).
const borrowed = new Set();
// Animater settings, the same window as Configure Settings opens (brought forward if open), on the given tab. A tab's
// button carries data-tab-button; its rows carry data-tab.
export async function openSettingsTab(tabId) {
  const Menu = globalThis.game?.settings?.menus?.get?.(`${ID}.settingsWindow`)?.type;
  if (!Menu) return null;
  let app = [...(globalThis.foundry?.applications?.instances?.values?.() ?? [])].find((a) => a instanceof Menu);
  if (app) { app.bringToFront?.(); if (!opened.has(app)) borrowed.add(app); }
  else { app = new Menu(); opened.add(app); await app.render({ force: true }); }
  if (tabId) app.element?.querySelector?.(`[data-tab-button="${tabId}"]`)?.click?.();
  return app;
}

// Called after endTour(): a redraw while the tour's settings layer is on would read the tour's values again.
async function redrawBorrowed() {
  for (const app of [...borrowed]) {
    borrowed.delete(app);
    try { await app.render?.(); } catch (err) { console.warn("Animater | tour: a window did not redraw", err); }
  }
}

async function closeOpened() {
  for (const app of [...opened]) {
    opened.delete(app);
    // Forced: a window the tour opened holds only the tour's own work (a practice draft), so a "discard unsaved
    // changes?" confirm would only stall the tour's end, with the tour left on (seen live: Finishers' practice draft).
    try { await app.close?.({ force: true }); } catch (err) { console.warn("Animater | tour: a window did not close", err); }
  }
}

// Each step quietly goes on if one of these fails, so a broken step never leaves the tour half put back.
const attempt = async (what, fn) => {
  try { return await fn(); } catch (err) { console.warn(`Animater | tour: ${what} failed`, err); return undefined; }
};

// A chapter on its way in (clearing leftovers, before the session begins): claimed at once, before any await, so a
// second start (a double click on a card, Play next while the hub fades) is refused instead of running unsealed beside
// the first.
let starting = false;

// The scene to come back to: the one on this screen, unless that is a practice scene (a reload in the middle of a
// chapter lands the GM back on it), then the active one, never a practice scene. With the practice scene left over, when
// it is this user's own (another GM's is theirs to clear).
export function returnScene(game = globalThis.game, viewing = globalThis.canvas?.scene ?? null) {
  const practice = isPractice(viewing);
  const me = game?.user?.id;
  const stale = practice && (viewing.flags[ID][PRACTICE_OWNER] ?? me) === me ? viewing : null;
  const active = game?.scenes?.active ?? null;
  const fallback = active && !isPractice(active) ? active.id : null;
  return { beforeId: viewing && !practice ? viewing.id : fallback, stale };
}

export async function playChapter(id, ops = PRACTICE_OPS, { find = chapterById, run = runTour } = {}) {
  const chapter = find(id);
  const game = globalThis.game;
  // The tour is the GM's: a player is never offered it, and cannot start one.
  if (game?.user?.isGM !== true || !chapter?.steps?.length || isTouring() || starting) return "stopped";
  starting = true;
  let beforeId = null, stale = null, env = null;
  try {
    await attempt("clearing old practice scenes", () => clearPracticeScenes());
    await attempt("clearing old practice documents", () => clearPracticeDocs());
    ({ beforeId, stale } = returnScene(game));
    env = tourEnv();
    beginTour(game.user.id);
  } finally { starting = false; }
  let practice = null, result = "stopped", stage = "make", live = false;
  // Redraws of windows the GM already had open (a workspace), run once the tour has ended.
  const redraws = [];
  // Editors a step holds (ctx.hold): snapshotted before each step with the settings and clock, put back by Back/Replay.
  const holds = new Map();
  try {
    practice = await ops.make();
    stage = "go";
    if (!(await ops.go(practice))) throw new Error("the practice scene could not be shown");
    stage = "play";
    // A step goes on after Stop until it next touches the hand; once this play has stopped, whatever it asks of the
    // context throws Interrupted, so a late write never reaches the real settings, clock or documents.
    live = true;
    const alive = (fn) => (...args) => { if (!live || !isTouring()) throw new Interrupted(); return fn(...args); };
    const ctx = {
      scene: practice,
      set: alive((key, value, namespace = ID) => game.settings.set(namespace, key, value)),
      clock: alive(setTourClock),
      doc: alive(makePractice),
      openSettings: alive(openSettingsTab),
      // A window a step opened some other way (a panel from the controls): closed with the tour, like the settings window
      // (at once, when the step only gets to it after Stop).
      track: (app) => {
        if (live && isTouring()) { if (app?.close) opened.add(app); return app; }
        void attempt("closing a window", () => app?.close?.());
        throw new Interrupted();
      },
      // A window the GM already had open: never closed, redrawn once after the tour (like a borrowed settings window).
      borrow: (redraw) => {
        if (live && isTouring()) { redraws.push(redraw); return; }
        void attempt("redrawing a window", redraw);
        throw new Interrupted();
      },
      // An editor's own snapshot and restore (a practice draft in the studio), under a key; null lets it go. Only a
      // holder registered before a step's snapshot is put back when Back or Replay returns to that step.
      hold: alive((key, holder) => { if (holder) holds.set(key, holder); else holds.delete(key); }),
      env,
    };
    // The tour moves windows out of a demo's way itself (onCanvas): a preview's own tuck (minimize, then maximize when it
    // ends) raced a cut step's Stop in a live run and left the GM's workspace folded to its title bar. Off on this screen
    // for the tour, through the layer.
    if (game.settings.settings?.has?.(`${ID}.tuckDuringPlayback`)) await attempt("keeping windows up", () => ctx.set("tuckDuringPlayback", false));
    result = await run({
      root: document.body,
      stayOpen: true, // only Stop ends a chapter: the GM may try things beside it
      // The caption inside the open map while the settings window sits aside (decision 3), not over the demo.
      dock: captionStrip,

      steps: chapterSteps(chapter, game.settings.settings, ctx, game.settings.menus, { env }),
      snapshot: () => ({
        writes: tourWrites(), clock: tourClock(),
        held: [...holds].flatMap(([k, h]) => { try { return [[k, h.snapshot()]]; } catch (err) { console.warn("Animater | tour: a snapshot failed", err); return []; } }),
      }),
      restore: (snap) => {
        resetTourWrites(snap?.writes ?? []);
        replaceTourClock(snap?.clock ?? null);
        for (const [k, s] of snap?.held ?? []) void attempt("putting an editor back", () => holds.get(k)?.restore(s));
      },
      cleanup: () => { live = false; holds.clear(); return closeOpened(); },
      lead: 700,
    }) === "finished" ? "finished" : "stopped";
  } catch (err) {
    console.warn("Animater | tour: the chapter could not play", err);
    warn({
      make: "Animater: the tour's practice scene could not be made, so the chapter stopped.",
      go: "Animater: the tour's practice scene could not be shown, so the chapter stopped.",
    }[stage] ?? "Animater: something went wrong in this tour chapter, so it stopped.");
    result = "stopped";
    await closeOpened();
  } finally {
    live = false;
    holds.clear();
    // The order matters: the tour session ends first (dropping its settings layer and clock and replaying the real
    // values), then its documents go, then the GM is put back on their scene before the practice scene is deleted.
    endTour();
    await redrawBorrowed();
    for (const redraw of redraws.splice(0)) await attempt("redrawing a window", redraw);
    await attempt("clearing the practice documents", () => clearPracticeDocs());
    const before = beforeId ? ops.scene(beforeId) : null;
    if (before && before.id !== practice?.id) await attempt("returning to the scene", () => ops.go(before));
    if (practice) await attempt("deleting the practice scene", () => ops.drop(practice));
    // A practice scene left by a reload, which the GM stood on at the start: deleted once this screen is off it.
    if (stale && stale.id !== practice?.id && globalThis.canvas?.scene?.id !== stale.id) await attempt("deleting an old practice scene", () => ops.drop(stale));
    // The weather's ground state is kept per scene on this screen: the practice scene's goes with it.
    if (practice?.id) await attempt("forgetting the practice ground", () => globalThis.localStorage?.removeItem?.(`${ID}.ground.${game.world?.id}.${practice.id}`));
  }
  // Only once the tour is over: the tour's settings layer would swallow the write.
  if (result === "finished") await attempt("marking the chapter watched", () => markWatched(id));
  return result;
}
