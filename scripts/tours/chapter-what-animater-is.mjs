// Chapter 1 of the welcome tour, What Animater is, and where everything lives: a spell animating by itself on the
// practice scene, then where Animater keeps its things (its group in the scene controls, the workspace, an item's
// Animation button, the hover tooltip and its looks panel, the Activity page), then the Explain on hover row.
//
// Everything a demo changes stays on this screen: the preview and the practice glow play locally, settings go through
// ctx.set, the practice item through ctx.doc. The GM's own workspace, if it was open before the tour, is borrowed and
// never re-rendered: its item-sheet button (which re-renders the workspace window) is then only pointed at.
import { ID } from "../core/model.mjs";
import { tourSequence } from "../shell/tour-local.mjs";
import { doc, read, here, waitFor, point, optionShow, quietly, offAndOn, tool, animaterControls, workspaceAt, WORKSPACE, hover, toScreen, onCanvas, pair, aim, emberShot, fieldBeside, asidePosition, SEQUENCER_WITHOUT } from "./tour-kit.mjs";

const api = () => globalThis.game?.modules?.get?.(ID)?.api;
const appById = (id) => globalThis.foundry?.applications?.instances?.get?.(id);

// A stand-in for a lasting Animater play, so the hover tooltip has something to explain: a glow on the token, played
// on this screen only and tagged as Animater's, then a moment for it to appear. Nothing without Sequencer. Its play()
// is not awaited: Sequencer resolves it only once every section has settled, which for an effect is its end.
async function glowOn(hand, token, ms) {
  const Sequence = globalThis.Sequence;
  if (!Sequence || !token?.object) return;
  try {
    const playing = tourSequence(new Sequence({ moduleName: ID })).effect().file("icons/svg/aura.svg").attachTo(token.object).scaleToObject(1.6)
      .duration(ms).fadeIn(300).fadeOut(300).locally(true)
      .addOverride(async (_, data) => ({ ...data, animaterRecipe: { name: "Practice glow", by: globalThis.game?.user?.id } }))
      .play();
    void Promise.resolve(playing).catch(() => { /* the demo goes on without it */ });
  } catch { return; /* the demo goes on without it */ }
  await hand.pause(400);
}
// Shift as the document hears it, without bubbling, so Foundry's window listener never sees it.
function shift(type) {
  const Key = globalThis.KeyboardEvent;
  if (Key) doc()?.dispatchEvent?.(new Key(type, { key: "Shift", bubbles: false }));
}

// Whether the GM had the workspace open when this play began: noted by the first step that asks, which is the first
// step of the chapter, before the tour opens one itself.
const hadWorkspace = new WeakMap();
function gmWorkspace(ctx) {
  if (!hadWorkspace.has(ctx)) hadWorkspace.set(ctx, appById("animater-workspace")?.rendered === true);
  return hadWorkspace.get(ctx);
}
// The camera on the two practice tokens across the whole open map (the windows are hidden while a demo plays), `focus`
// a token to frame them round: the cast and the hover played with the tokens wherever the GM's camera was.
const onTokens = (ctx, focus = null) => fieldBeside(ctx, globalThis.innerWidth ?? 1600, { focus });
const tokenBox = (t) => (t ? { x: t.x, y: t.y, w: 100 * (t.width ?? 1), h: 100 * (t.height ?? 1) } : null);
const step = (kind, say, run, more = {}) => ({ kind, say, ...more, show: async (hand, ctx) => { gmWorkspace(ctx); await run(hand, ctx); } });

// ---- the chapter
const SHOW = [
  // Ember shot with JB2A, a core-art stand-in without it (tour-kit emberShot); without Sequencer nothing can play, and
  // the caption says what turns it on.
  step("show", "Aria casts at Brute and Animater plays it: spells, strikes and conditions animate by themselves.", async (hand, ctx) => {
    aim(ctx);
    // Windows the GM had open would hide the cast.
    await onCanvas(async () => {
      await onTokens(ctx);
      try { await api()?.preview?.(emberShot()); } catch { /* nothing to play it from */ }
      await hand.pause(2600);
    });
  }, { needs: (active) => active("sequencer"), without: SEQUENCER_WITHOUT }),
];

const SETUP = [
  step("setup", "Animater's tools live in their own group in the scene controls. The A button opens the workspace, as does Alt+Shift+A.", async (hand, ctx) => {
    await animaterControls(hand, "animater");
    for (const name of ["animaterWeather", "animaterAnimals", "animaterMoments"]) if (here(tool(name))) await point(hand, tool(name));
    await workspaceAt(hand, ctx, "recipes");
  }),
  step("setup", "An item's sheet has an <b>Animation</b> button that opens its animation in the workspace.", async (hand, ctx) => {
    const kinds = globalThis.game?.system?.documentTypes?.Item ?? {};
    const type = ["spell", "weapon"].find((t) => t in kinds) ?? Object.keys(kinds)[0];
    if (!type) return;
    const item = await ctx.doc("Item", { name: "Fireball", type });
    const sheet = item?.sheet;
    if (!sheet?.render) return;
    ctx.track?.(sheet);
    // Opened at the right of the screen, as the tour opens its sheets (seen live: over the workspace's middle).
    await sheet.render({ force: true, position: asidePosition(sheet) });
    const root = `[id="${sheet.id}"]`;
    if (!(await waitFor(hand, root))) return;
    const v1 = `${root} .animater-open`, v2 = `${root} [data-action="animaterOpen"]`;
    // The button re-renders the whole workspace window: the GM's own, with their drafts, is only pointed at.
    if (gmWorkspace(ctx)) {
      if (here(v1)) await point(hand, v1);
      else await point(hand, `${root} [data-action="toggleControls"]`);
      await hand.pause(1500);
      return;
    }
    if (here(v1)) await hand.click(v1);
    else {
      await hand.click(`${root} [data-action="toggleControls"]`);
      if (!(await waitFor(hand, v2, 10))) return;
      await hand.click(v2);
    }
    // The workspace it opens closes with the tour.
    if (await waitFor(hand, `${WORKSPACE} .an-root`)) ctx.track?.(appById("animater-workspace"));
    await hand.pause(1800);
  }),
  step("setup", "Hover a creature to see what Animater plays on it, and why; hold Shift for its looks panel.", async (hand, ctx) => {
    const { aria } = pair(ctx);
    // The tooltip is a setting of this screen's: on for the demo, through the tour's layer.
    if (read("hoverExplain") === false) await quietly(ctx, "hoverExplain", true);
    // The workspace and the sheet the steps before opened would hide the token.
    await onCanvas(async () => {
      await onTokens(ctx, tokenBox(aria));
      await glowOn(hand, aria, 7000);
      const at = aria?.object?.center && toScreen(aria.object.center);
      if (at) await hand.moveTo(at, 700);
      // Next, Back or Stop during a pause interrupts the step: the Shift is let go and the hover ends all the same, so
      // neither the tooltip nor the looks panel sits over the next step.
      let held = false;
      try {
        hover(aria, true);
        await hand.pause(2200);
        shift("keydown");
        held = true;
        await hand.pause(2000);
      } finally {
        if (held) shift("keyup");
        hover(aria, false);
      }
    });
  }),
  step("setup", "Activity lists every automatic play on this screen: what played, what didn't, and the fix.", async (hand, ctx) => {
    if (!(await workspaceAt(hand, ctx, "activity"))) return;
    // The page renders after the click: waited for, so a slow render doesn't leave the filters unfound.
    if (!(await waitFor(hand, `${WORKSPACE} [data-activity="now"]`))) return;
    await point(hand, `${WORKSPACE} [data-activity="now"]`);
    await point(hand, `${WORKSPACE} [data-activity="history"]`);
    const filter = (f) => `${WORKSPACE} [data-action="activity-filter"][data-filter="${f}"]`;
    await hand.click(filter("blocked"));
    await hand.pause(1200);
    await hand.click(filter("all"));
    // Fix is pointed at, and Exclude never touched: either would change the world.
    await point(hand, `${WORKSPACE} [data-action="activity-fix"]`);
  }),
];

const OPTIONS = [
  { kind: "option", row: "hoverExplain", show: async (hand, ctx) => {
    gmWorkspace(ctx);
    const { aria } = pair(ctx);
    // The workspace the steps before opened put away, the tab aside, Aria framed beside it (optionShow); then the
    // window hidden too while the tooltip goes off and on (decision 1), peeking for the hand's presses on its switch.
    await optionShow(ctx, "interface", { hand, focus: tokenBox(aria) });
    await onCanvas(async () => {
      await glowOn(hand, aria, 8000);
      try {
        hover(aria, true);
        await offAndOn(hand, ctx, "hoverExplain", { off: 1800, on: 2200 });
      } finally { hover(aria, false); }
    });
  } },
];

export const WHAT_ANIMATER_IS_STEPS = Object.freeze([...SHOW, ...SETUP, ...OPTIONS].map((s) => Object.freeze(s)));
