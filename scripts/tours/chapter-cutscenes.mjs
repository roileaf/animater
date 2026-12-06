// Chapter 7 of the welcome tour's Spells and attacks, Cutscenes. A seeded cutscene played in the editor, the 🎬 list and
// a journal link, then the editor's own "Show me" tours (a first cutscene and a finishing blow) without their intro and
// outro, then the editor's library tabs.
//
// The Show me steps run inside the editor's own tour machinery (shell/cutscene-editor.mjs startCutsceneTour), lent a
// `run` that hands the chapter the editor's host and cast and waits until the chapter lets it go, and `ops` that keep it
// on the welcome tour's practice scene (make returns ctx.scene, drop does nothing: the welcome tour deletes the scene).
// startCutsceneTour leaves the welcome session alone (it begins a session only when none is running), and its goBack
// makes no scene switch (home is the practice scene). The editor first opens on the practice scene, which saves a new
// cutscene into that scene's flags (deleted with the scene), and the list and journal steps save the seeded cutscene
// there too, as "Watch the ambush"; the practice cutscene itself is never saved. Nothing here
// writes to any other scene: the editor is only opened while the canvas shows ctx.scene, and a step skips otherwise.
// The GM's own editor on their own scene was already closed (and saved) by the welcome tour's scene switch before any
// step runs; this chapter never touches it.
//
// The practice cutscene is held for Back and Replay (ctx.hold "cutscene"). Stop resolves the inner run, waits for its
// put-back and closes the editor (a tracked close). A step cut short by Next, Back or Replay wakes late, after the next
// step began: its put-back is skipped (begin/live).
import { CUT_TOUR_ID, cutTourSteps, cutSurface, tourCast } from "../ui/cutscene-tour.mjs";
import { Interrupted } from "../ui/tour-engine.mjs";
import { startCutsceneTour, openCutsceneEditor, closeCutsceneEditor, editorOpen, snapshotOf, clipFromPayload } from "../shell/cutscene-editor.mjs";
import { toggleCutsceneList, closeCutsceneList, cutsceneListOpen } from "../shell/cutscene-quick.mjs";
import { cutsceneLink } from "../shell/cutscene-journal.mjs";
import { loadCutscenes, saveCutscene } from "../shell/cutscene-present.mjs";
import { PRACTICE_TOKENS, viewScene } from "../shell/cutscene-practice-scene.mjs";
import { newCutscene, newId, setSunKey, addClip } from "../engines/cutscene/cutscene-model.mjs";
import { here, waitFor, point, animaterControls, tool, onCanvas } from "./tour-kit.mjs";

// Foundry-facing calls, through an object a test can replace.
export const deps = {
  startCutsceneTour, openCutsceneEditor, closeCutsceneEditor, editorOpen, toggleCutsceneList, closeCutsceneList, cutsceneListOpen,
  loadCutscenes, saveCutscene, viewScene,
};

const TOOL = tool("animaterCutscenes");
const LIST = "[data-cutscene-list]";
const ED = "#animater-cutscene-editor";
const PLAY = `${ED} [data-act="play"]`;
const libTab = (val) => `${ED} [data-act="lib-tab"][data-val="${val}"]`;
const LIB_TABS = ["fx", "text", "img", "sound", "frag"];
// The practice scene's tokens by name, as the editor's cast will name them (A, then B).
export const PRACTICE_CAST = Object.freeze({
  a: Object.freeze({ id: "", name: PRACTICE_TOKENS[0].name }),
  b: Object.freeze({ id: "", name: PRACTICE_TOKENS[1].name }),
});

const quiet = (what, error) => console.warn(`Animater | tour: a Cutscenes step went on without ${what}`, error);
const onPractice = (ctx) => !!ctx?.scene?.id && globalThis.canvas?.scene?.id === ctx.scene.id;

// ---- the inner Show me tour, per play: the running one (`current`: host, cast, which, done), its promise, a start
// under way (`lock`) and a snapshot Back or Replay brought for the other tour (`pending`).
const states = new WeakMap();
function stateOf(ctx) {
  let st = states.get(ctx);
  if (!st) states.set(ctx, st = { current: null, promise: null, lock: Promise.resolve(), pending: null, tracked: false });
  return st;
}
const hostOf = (ctx) => stateOf(ctx).current?.host ?? null;
const practising = (st) => { try { return !!st.current?.host?.practice?.(); } catch { return false; } };

// The inner tour let go and its put-back awaited (goBack reopens the editor on the cutscene it opened on).
async function endInner(st) {
  try { st.current?.done(); } catch { /* done */ }
  try { await st.promise; } catch { /* put back as far as it went */ }
}

// Held before anything starts: after Stop, ctx.hold throws Interrupted and nothing starts. A snapshot for the tour on
// screen is put back at once; one for the other tour waits for that tour's next step (pending).
function hold(ctx, st) {
  ctx.hold?.("cutscene", {
    snapshot: () => (st.current ? { which: st.current.which, s: st.current.host.snapshot() } : null),
    restore: (snap) => {
      if (!snap) return;
      if (st.current?.which === snap.which && practising(st)) { st.pending = null; st.current.host.restore(snap.s); }
      else st.pending = snap;
    },
  });
  if (st.tracked) return;
  // Stop: the inner run resolved, its put-back awaited, then the editor closed (on the practice scene only). Under the
  // lock: a start under way (its tour called, its run not yet given) first hands over `current`, so done reaches it.
  ctx.track?.({
    close: async () => {
      const turn = st.lock.then(async () => { await endInner(st); if (deps.editorOpen() && onPractice(ctx)) deps.closeCutsceneEditor(); });
      st.lock = turn.catch(() => null);
      await turn;
    },
  });
  st.tracked = true;
}

// `which` Show me tour running in the editor on the practice scene: its host, else null. The tour on screen is kept;
// the other one is let go first.
async function practice(ctx, which) {
  const st = stateOf(ctx);
  hold(ctx, st);
  if (st.current?.which === which && practising(st)) return st.current.host;
  const turn = st.lock.then(() => start(ctx, st, which));
  st.lock = turn.catch(() => null);
  return turn;
}
async function start(ctx, st, which) {
  if (st.current?.which === which && practising(st)) return st.current.host;
  if (st.current || st.promise) await endInner(st);
  // Only ever on the practice scene: the editor saves into the scene it opens on.
  if (!onPractice(ctx)) return null;
  if (!deps.editorOpen() && !deps.openCutsceneEditor(null)) return null;
  let ready;
  const came = new Promise((r) => { ready = r; });
  const run = (host, tour, cast) => new Promise((done) => {
    const cur = { host, cast, which, done: () => done() };
    // The editor closing (by the GM, or a scene switch) ends the inner tour too.
    host.signal?.addEventListener?.("abort", () => done(), { once: true });
    st.current = cur;
    st.cast = cast;
    ready(cur);
  });
  const ops = {
    make: async () => ctx.scene,
    go: deps.viewScene,
    drop: async () => {},
    scene: (id) => globalThis.game?.scenes?.get?.(id) ?? (id === ctx.scene?.id ? ctx.scene : null),
  };
  const promise = deps.startCutsceneTour(which, run, ops);
  if (!promise) return null;
  const mine = Promise.resolve(promise).finally(() => {
    if (st.promise === mine) { st.promise = null; st.current = null; }
    ready(null);
  });
  st.promise = mine;
  const cur = await came;
  return cur?.host ?? null;
}
// The editor closed for a step that needs the Foundry interface (the editor hides it): the inner tour let go, then the
// editor on the practice scene closed.
async function endPractice(ctx) {
  const st = stateOf(ctx);
  hold(ctx, st);
  const turn = st.lock.then(async () => {
    await endInner(st);
    if (deps.editorOpen() && onPractice(ctx)) deps.closeCutsceneEditor();
  });
  st.lock = turn.catch(() => null);
  await turn;
}

// The editor's hand (scrubbing, map drags, card drops, waiting for a play), made against the inner tour's host when each
// primitive runs: the engine makes a step's hand before its show has started the tour.
const SURFACE = ["grid", "tokenCentre", "frame", "boardDrag", "scrubTo", "dropCard", "dropOnTimeline", "typeWords", "pointAt", "waitPlayed"];
export function cutscenesSurface(hand, ctx) {
  const live = () => cutSurface(hostOf(ctx) ?? {}, hand);
  return Object.fromEntries(SURFACE.map((name) => [name, (...args) => live()[name](...args)]));
}
// The hand a step gets from the engine carries the surface; called directly (tests), the surface is added here.
const withSurface = (hand, ctx) => (hand.waitPlayed ? hand : { ...hand, ...cutscenesSurface(hand, ctx) });

// ---- the chapter's turns. Back and Replay start the next run while a cut-short one still sleeps in a pause: a run
// counts as stale once a later step of the same play has begun, and its late put-back is skipped.
const turns = new WeakMap();
function begin(ctx) {
  const mine = (turns.get(ctx) ?? 0) + 1;
  turns.set(ctx, mine);
  return () => turns.get(ctx) === mine;
}
// The snapshot Back or Replay brought for a tour not on screen: taken by the step that begins now (only its own tour's).
function takePending(ctx) {
  const st = stateOf(ctx), snap = st.pending;
  st.pending = null;
  return snap;
}
// A failure inside a step ends only that step: Next, Back and Stop (Interrupted) still end it as the engine expects.
async function guarded(fn) {
  try { return await fn(); } catch (error) {
    if (error instanceof Interrupted) throw error;
    quiet("one of its parts", error);
    return undefined;
  }
}
// What a step before left on screen when it was cut short (its put-back skipped as stale): the 🎬 list and the practice
// journal's sheet, closed as the next step begins. Closing what is already closed does nothing.
async function tidy(ctx) {
  try { if (deps.cutsceneListOpen()) deps.closeCutsceneList(); } catch { /* closed */ }
  const sheet = journals.get(ctx)?.sheet;
  if (sheet?.rendered) { try { await sheet.close?.(); } catch { /* closed */ } }
}
const step = (kind, say, run) => ({
  kind, say, surface: cutscenesSurface,
  show: (hand, ctx) => guarded(async () => {
    const live = begin(ctx);
    takePending(ctx);
    await tidy(ctx);
    return run(withSurface(hand, ctx), ctx, live);
  }),
});

// A cutscene the step plays: dusk at 0, rain from 0.5 s and B launched from A at 1 s (what the finish tour builds).
export function seededCutscene(cast) {
  const cs = newCutscene("Practice");
  cs.id = CUT_TOUR_ID;
  setSunKey(cs, 0, 18);
  const rain = clipFromPayload("wx:rain", { t: 0.5 });
  if (rain) addClip(cs, rain);
  const launch = cast?.b?.id ? clipFromPayload("fin:launch", { t: 1, on: cast.b.id }) : null;
  if (launch) addClip(cs, cast.a?.id ? { ...launch, from: cast.a.id } : launch);
  return cs;
}
// The practice cutscene emptied (a tour's first step starts from nothing).
function blank(host) {
  const cs = newCutscene("Practice");
  cs.id = CUT_TOUR_ID;
  const now = host.snapshot();
  host.restore({ ...now, cs: snapshotOf(cs), t: 0, sel: null, lib: { ...now.lib, tab: "fx" } });
}

// ---- the Show me tours, reused: their steps without the intro and outro (which say Press Next or Finish). The words
// are the practice tokens'; each step runs the live tour's step at the same place, made from the editor's cast. A
// tour's first step brings the hand onto the editor's map first: the practice editor opens fresh there and the hand
// was left in the screen's corner (seen live: the finish tour's first step pointed at nothing at 0,0).
const editorMiddle = () => ({ x: (globalThis.innerWidth ?? 1600) / 2, y: (globalThis.innerHeight ?? 900) * 0.4 });
export function reuseCutscene(which) {
  return cutTourSteps(which, PRACTICE_CAST).slice(1, -1).map((s, i) => ({
    kind: "setup", say: s.say, reused: true, surface: cutscenesSurface,
    show: (hand, ctx) => guarded(async () => {
      begin(ctx);
      const snap = takePending(ctx);
      await tidy(ctx);
      const host = await practice(ctx, which);
      const cur = stateOf(ctx).current;
      if (!host || !cur) return;
      if (i === 0) { blank(host); await hand.moveTo?.(editorMiddle(), 400); }
      else if (snap?.which === which) host.restore(snap.s);
      await cutTourSteps(which, cur.cast)[i + 1].show(withSurface(hand, ctx));
    }),
  }));
}

// The seeded cutscene saved on the practice scene (its flags, deleted with it) as "Watch the ambush", once a play: the
// 🎬 list shows it and the journal links it. The cast is the inner tour's, else the practice tokens by name.
const AMBUSH = "Watch the ambush";
const ambushes = new WeakMap();
async function ambush(ctx) {
  if (!onPractice(ctx)) return null;
  const all = deps.loadCutscenes(ctx.scene) ?? {}, had = ambushes.get(ctx);
  if (had && all[had]) return all[had];
  const tokens = [...(ctx.scene?.tokens ?? [])].map((t) => ({ id: t.id, name: t.name }));
  const cs = seededCutscene(stateOf(ctx).cast ?? tourCast(tokens, 2));
  cs.id = newId();
  cs.name = AMBUSH;
  await deps.saveCutscene(ctx.scene, cs);
  ambushes.set(ctx, cs.id);
  return cs;
}

// The practice journal, made once a play (a Replay finds the same one).
const journals = new WeakMap();
async function practiceJournal(ctx) {
  const had = journals.get(ctx), all = globalThis.game?.journal;
  if (had && (!all?.get || all.get(had.id))) return had;
  const cs = (await ambush(ctx)) ?? Object.values(deps.loadCutscenes(ctx.scene) ?? {})[0];
  if (!cs) return null;
  const content = cutsceneLink({ sceneId: ctx.scene.id, id: cs.id, name: cs.name }, AMBUSH);
  const journal = await ctx.doc?.("JournalEntry", { name: "Practice notes", pages: [{ name: "Scene", type: "text", text: { content } }] });
  if (journal) journals.set(ctx, journal);
  return journal ?? null;
}

const SHOW = [
  step("show", "A cutscene takes over the screen: the camera moves, the light turns, tokens act.", async (hand, ctx, live) => {
    const host = await practice(ctx, "finish");
    const cur = stateOf(ctx).current;
    if (!host || !cur) return;
    const empty = host.snapshot();
    host.restore({ ...empty, cs: snapshotOf(seededCutscene(cur.cast)), t: 0, sel: null });
    // On the map: windows over it hidden (the editor is no window: it stays).
    await onCanvas(async () => {
      try {
        if (!(await waitFor(hand, PLAY, 20))) return;
        await hand.click(PLAY);
        // Bounded: the play ends by itself, or the step goes on after 6 s.
        await hand.waitPlayed(6000);
      } finally {
        if (live() && stateOf(ctx).current === cur) host.restore(empty);
      }
    });
  }),
];

const AROUND = [
  step("setup", "The 🎬 button lists this scene's cutscenes: show one, edit it, or drag it to the hotbar.", async (hand, ctx, live) => {
    // The editor hides Foundry's controls: closed first.
    await endPractice(ctx);
    if (!onPractice(ctx)) return;
    await ambush(ctx);
    await animaterControls(hand, "animaterCutscenes");
    if (!(await waitFor(hand, TOOL, 20))) return;
    try {
      if (!deps.cutsceneListOpen()) await hand.click(TOOL);
      if (!(await waitFor(hand, LIST, 20))) return;
      // Pointed at only: Show plays to everyone, and a dropped grip makes a macro.
      for (const sel of ['[data-q="show"]', '[data-q="edit"]', "[data-drag-cs]"]) {
        if (here(`${LIST} ${sel}`)) { await point(hand, `${LIST} ${sel}`); await hand.pause(500); }
      }
      if (deps.cutsceneListOpen() && here(TOOL)) await hand.click(TOOL);
    } finally {
      if (live() && deps.cutsceneListOpen()) deps.closeCutsceneList();
    }
  }),
  step("setup", "A journal can link a cutscene; the link plays it.", async (hand, ctx, live) => {
    await endPractice(ctx);
    if (!onPractice(ctx)) return;
    const journal = await practiceJournal(ctx);
    const sheet = journal?.sheet;
    if (!sheet?.render) return;
    try {
      await sheet.render({ force: true });
      ctx.track?.(sheet);
      const link = `[id="${sheet.id}"] .animater-cutscene-link`;
      // Pointed at only: the link plays the cutscene for everyone.
      if (await waitFor(hand, link, 30)) { await point(hand, link); await hand.pause(1200); }
    } finally {
      if (live()) { try { await sheet.close?.(); } catch { /* closed */ } }
    }
  }),
];

const LIBRARY = [
  step("setup", "The library has effects, words, pictures, sounds and the World: light, weather and finishers.", async (hand, ctx) => {
    const st = stateOf(ctx);
    const host = await practice(ctx, st.current?.which ?? "finish");
    if (!host) return;
    for (const val of LIB_TABS) {
      if (!(await waitFor(hand, libTab(val), 10))) continue;
      await hand.click(libTab(val));
      await hand.pause(700);
    }
  }),
];

export const CUTSCENES_STEPS = Object.freeze([...SHOW, ...AROUND, ...reuseCutscene("first"), ...reuseCutscene("finish"), ...LIBRARY].map((s) => Object.freeze(s)));
