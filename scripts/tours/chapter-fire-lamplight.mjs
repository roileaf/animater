// Chapter 17 of the welcome tour's The map, Fire and lamplight. The practice field at night with a torch, a brazier and
// a campfire burning as painted flames; then where a fire is set up (a light's own configuration, the Flames button in
// the lighting controls for many lights at once, a wall made a window), and every row the chapter claims, each live.
//
// The field gets its practice pieces once, by their tags (piece): the three fire lights, the house from the sun chapter
// (practiceBuilding: painted timber walls, a door, a glass window in the west wall, a painted roof and its roof region)
// and a lamp inside it, whose glow shows through the window by night. Each step frames what it is about (the fires, or
// the house); the rose window's daylight is seen from inside (Aria stands in the house and is held, so its roof fades:
// insideView), its night glow from outside (let go, the roof back). The Flames dialog sits at the right edge, off the
// fires it sets.
// What the chapter writes stays on this screen: settings through ctx.set, the hour and weather through ctx.clock, the
// darkness, the lights' flames and the window on the practice scene. The light and wall configurations are closed
// without saving. The Flames button sets every light of the scene on screen, so it is pressed only while that is the
// practice scene. Option steps carry no `say` (their caption is the setting's own).
import { ID } from "../core/model.mjs";
import { here, waitFor, point, tool, piece, inSheet, practiceBuilding, insideView, releaseAll, trackDialog, appOf, showTool, dark, controlsGroup, showField, CLEAR, WINDY, framed, dialogAside, removePiece, resetPracticeTokens, walkTo } from "./tour-kit.mjs";
import { demoKit, clickIf, chooseIf, ensure, onField } from "./tour-demo.mjs";
import { optionStep } from "./tour-options.mjs";
import { fullQuality } from "./chapter-catalogs.mjs";

const TAB = "light";
const FIELD = (key) => `[name="flags.${ID}.${key}"]`;
// The sun chapter's house (chapter-sun-shadows.mjs): each chapter has a practice scene of its own, so it is built here
// the same way.
const HOUSE = Object.freeze({ x: 1700, y: 400, w: 600, h: 400 });
// The three fires out of doors, as one focus (tour-kit focusBox): the torch, the brazier and the campfire.
const TORCH = Object.freeze({ x: 1000, y: 600 }), BRAZIER = Object.freeze({ x: 1300, y: 1000 }), CAMPFIRE = Object.freeze({ x: 1700, y: 1100 });
const FIRES = Object.freeze([TORCH, BRAZIER, CAMPFIRE]);
// The Flames dialog (main.mjs setFlamesAsk): a DialogV2 prompt whose form has a Fire select.
const FLAMES = '.application:has(select[name="fireKind"])';
const APPLY = `${FLAMES} [data-action="ok"]`;
// The chapter's turns, warnings and setting demos (tour-demo.mjs).
const kit = demoKit("Fire and lamplight");
const { safe, offOn, each } = kit;

// ---- the practice pieces, made once (Back and Replay find them again by their tags)
const light = (tag, x, y, type, color) => (ctx) => piece(ctx, "AmbientLight", tag, [{ x, y, config: { dim: 20, bright: 10, color, animation: { type } } }]);
const torch = light("torch", TORCH.x, TORCH.y, "torch", "#ff9a40");
const brazier = light("brazier", BRAZIER.x, BRAZIER.y, "fire", "#ff8030");
const campfire = light("campfire", CAMPFIRE.x, CAMPFIRE.y, "fire", "#ff7a28");
const lamp = light("lamp", 2000, 600, "torch", "#ffc070");
const house = (ctx) => practiceBuilding(ctx, "house", HOUSE, { material: "timber", door: true, window: { side: "w", kind: "glass" }, roof: true });
async function pieces(ctx) {
  for (const [what, make] of [["the torch", torch], ["the brazier", brazier], ["the campfire", campfire], ["the house", house], ["the lamp", lamp]]) await safe(what, () => make(ctx));
}
// The torch walk of the reactions step, on the open ground east of the fires, clear of their glow, running east: made and taken away by that step.
const WALK = Object.freeze({ x: 2600, y: 1400, reach: 500 });
const walkLight = (ctx) => piece(ctx, "AmbientLight", "walk", [{ x: WALK.x, y: WALK.y, rotation: 270, config: { dim: 25, bright: 12, color: "#3f8cff", animation: { type: "animaterTorches" } }, flags: { [ID]: { reactsTo: "all" } } }]);
const walkGone = async (ctx) => { await safe("the torch walk", () => removePiece(ctx, "AmbientLight", "walk")); await safe("the practice tokens", () => resetPracticeTokens(ctx, { animate: false })); };
const first = async (make, ctx) => [].concat((await safe("a practice piece", () => make(ctx))) ?? [])[0] ?? null;

// Every step starts a new turn from the same night: a workspace a step before left open put away, nobody held (the
// house's roof back), the pieces there, every light a plain fire again (so Replay and Back show the setups change them
// each time), Full quality (flames are not drawn below Balanced; the layer gives the GM's quality back when the tour
// ends), the practice scene dark, ten at night under a clear sky.
async function stage(hand, ctx) {
  kit.begin(ctx);
  await kit.windowsBack(ctx);
  releaseAll();
  await pieces(ctx);
  await plainLights(ctx);
  await fullQuality(ctx);
  await safe("the darkness", () => dark(ctx, 0.75));
  ctx.clock({ hour: 22, weather: CLEAR });
}
// The four practice lights with no fire kind or sparks of their own (only those that have one are written).
async function plainLights(ctx) {
  for (const make of [torch, brazier, campfire, lamp]) {
    const doc = await first(make, ctx);
    if (doc?.flags?.[ID]?.fireKind || doc?.flags?.[ID]?.sparks) await flamesOf(doc, { fireKind: "", sparks: "" });
  }
}
// Whether this screen shows the practice scene: the Flames button sets the lights of the scene on screen.
const onPractice = (ctx) => !!ctx.scene && globalThis.canvas?.scene?.id === ctx.scene.id;
// A light's Animater flags, written as its configuration's Save would.
const flamesOf = (doc, flags) => safe("the light's flame", () => doc.update(Object.fromEntries(Object.entries(flags).map(([k, v]) => [`flags.${ID}.${k}`, v]))));
// The scene controls back on the group the GM had open (the Flames button lives in the lighting group).
async function controlsBack(name) {
  if (!name || globalThis.ui?.controls?.control?.name === name) return;
  try { await globalThis.ui?.controls?.activate?.({ control: name }); } catch { /* where it is */ }
}
// The house's window: the painted glass pane in its west wall (practiceBuilding's window part), else none.
const windowOf = (built) => built?.parts?.window?.[0] ?? null;
// The glass the house is built with (the rose window step makes it a rose window).
const GLASS = "glassWindow";

// ---- the chapter
const SHOW = [
  { kind: "show", say: "Torches and fires burn as painted flames.",
    show: async (hand, ctx) => {
      await stage(hand, ctx);
      await framed(hand, ctx, [...FIRES, HOUSE]);
      await onField(() => hand.pause(2500));
    } },
];

const SETUP = [
  { kind: "setup", say: "A light's own configuration, on its Animation tab, says what kind of fire it is and what rises from it.",
    show: async (hand, ctx) => {
      await stage(hand, ctx);
      const fire = await first(torch, ctx);
      if (!fire) return;
      // The fires in view beside the configuration (it opens at the right edge).
      await framed(hand, ctx, FIRES);
      // The configuration previews the light as it changes: the flames show from the first click.
      await inSheet(hand, ctx, fire, { tab: "animation", mine: kit.mine(ctx) }, async (root) => {
        const kind = `${root} .animater-seg[aria-label="Fire"] button[data-seg="lantern"]`;
        if (!(await waitFor(hand, kind, 10))) return;
        await hand.click(kind);
        await hand.pause(700);
        await clickIf(hand, `${root} .animater-seg[aria-label="Sparks"] button[data-seg="true"]`, 3);
        await hand.pause(1200);
      });
      // What Save would have kept, on the practice light.
      await flamesOf(fire, { fireKind: "lantern", sparks: "true" });
      await onField(() => hand.pause(2200));
    } },
  { kind: "setup", say: "The <b>Flames</b> button in the lighting controls gives many lights the same fire at once: every light here when none is selected.",
    show: async (hand, ctx) => {
      await stage(hand, ctx);
      if (!onPractice(ctx)) return;
      await framed(hand, ctx, FIRES);
      // A GM who hid the button still sees it (the layer gives their choice back after the tour).
      await showTool(ctx, "toolFlames");
      const mine = kit.mine(ctx);
      const was = globalThis.ui?.controls?.control?.name;
      let dialog = null;
      try {
        await controlsGroup(hand, "lighting", "animaterFlames");
        if (!(await clickIf(hand, tool("animaterFlames")))) return;
        const el = await trackDialog(hand, ctx, APPLY);
        dialog = appOf(el);
        if (!el) return;
        // At the right edge, off the fires it is about to set.
        dialogAside(dialog);
        await chooseIf(hand, `${FLAMES} select[name="fireKind"]`, "brazier");
        await hand.pause(500);
        await chooseIf(hand, `${FLAMES} select[name="sparks"]`, "true");
        await hand.pause(900);
        // The tool sets the lights itself, on the scene on screen: only while that is still the practice scene.
        if (onPractice(ctx) && here(APPLY)) await hand.click(APPLY);
        await onField(() => hand.pause(2400));
      } finally {
        // The dialog is this run's own; closing it answers nothing.
        if (dialog?.rendered) { try { await dialog.close?.(); } catch { /* closed */ } }
        if (mine()) await controlsBack(was);
      }
    } },
  { kind: "setup", say: "A wall's configuration can make it a window: this one becomes a rose window, by day and by night.",
    show: async (hand, ctx) => {
      await stage(hand, ctx);
      const pane = windowOf(await safe("the house", () => house(ctx)));
      if (!pane) return;
      await framed(hand, ctx, HOUSE);
      // The light through it by day and its glow by night.
      for (const key of ["windowLight", "windowLightLocal", "windowGlow", "windowGlowLocal"]) await ensure(ctx, key);
      // Plain glass first, so Replay shows the change again.
      if (pane.flags?.[ID]?.window !== GLASS) await safe("the window", () => pane.update({ [`flags.${ID}.window`]: GLASS }));
      await inSheet(hand, ctx, pane, { mine: kit.mine(ctx) }, async (root) => {
        const pick = `${root} select${FIELD("window")}`;
        if (!(await waitFor(hand, pick, 10))) return;
        await point(hand, pick);
        await hand.choose(pick, "roseWindow");
        await hand.pause(1200);
      });
      await safe("the window", () => pane.update({ [`flags.${ID}.window`]: "roseWindow" }));
      // Two in the afternoon, the sun through it onto the floor, seen from inside (Aria in the house and held, its roof
      // faded); then ten at night, the lamp's glow out of it, seen from outside (let go, the roof back). However the step
      // ends she is let go while this run is current (the next stage lets go anyway).
      const mine = kit.mine(ctx);
      const release = await safe("the inside view", () => insideView(ctx, HOUSE, { hand, ms: 600 }));
      try {
        await safe("the daylight", () => dark(ctx, 0));
        ctx.clock({ hour: 14 });
        await onField(() => hand.pause(2400));
      } finally { if (release && mine()) await safe("the practice tokens", () => release({ back: true })); }
      await safe("the darkness", () => dark(ctx, 0.75));
      ctx.clock({ hour: 22 });
      await onField(() => hand.pause(2400));
    } },
];

// An option step: the Light tab beside the field, the night staged, the camera on the three fires, then the clock as the
// demo asks and the demo on the field.
// (`mark(hand, ctx)`: where the caption says a GM sets it, shown first.)
const opt = (row, field, demo, { clock = null, mark = null, ...more } = {}) => optionStep(TAB, row, field, async (hand, ctx) => {
  if (mark) await mark(hand, ctx);
  if (clock) ctx.clock(clock);
  await onField(() => demo(hand, ctx));
}, { stage, focus: () => FIRES, ...more });
// Off with a look, then on with a look, then back to what it was.
const flip = (key, { off = 1800, on = 2200 } = {}) => (hand, ctx) => offOn(hand, ctx, key, (lit) => hand.pause(lit ? on : off));
// Each value with a look, then back to what it was.
const through = (key, list, ms = 2200) => (hand, ctx) => each(hand, ctx, key, list, () => hand.pause(ms));

const OPTIONS = [
  // First where one light is set apart (the caption's Light configuration → Animater → Flame): the torch's own sheet,
  // its Flame buttons pointed at, closed unsaved.
  opt("lightFlames", null, flip("lightFlames"), { mark: async (hand, ctx) => showField(hand, ctx, await first(torch, ctx), { tab: "animation", control: '.animater-seg[aria-label="Flame"]', mine: kit.mine(ctx) }) }),
  // A choice, not a switch: side-on tongues, then seen from overhead.
  opt("lightFlames", "lightFlamesView", through("lightFlamesView", ["side", "above"])),
  // Off: the torches all burn whoever is near. On: dark until Aria walks in, then two by two ahead of her, and a ring.
  opt("lightReactions", null, async (hand, ctx) => {
    const mine = kit.mine(ctx);
    try {
      await offOn(hand, ctx, "lightReactions", async (on) => {
        await walkTo(hand, ctx, "Aria", { x: WALK.x - WALK.reach - 150, y: WALK.y }, on ? 3600 : 1800);
        await walkTo(hand, ctx, "Aria", { x: WALK.x + (on ? 100 : -250), y: WALK.y }, on ? 7500 : 1500);
      });
    } finally { if (mine()) await walkGone(ctx); }
  }, { focus: () => [{ x: WALK.x, y: WALK.y }, { x: WALK.x - WALK.reach, y: WALK.y }, { x: WALK.x + WALK.reach, y: WALK.y }],
    mark: async (hand, ctx) => { await walkGone(ctx); await showField(hand, ctx, await first(walkLight, ctx), { tab: "animation", control: '.animater-seg[aria-label="Reacts to"]', mine: kit.mine(ctx) }); } }),
  // A strong wind from the west: the torch and the fires out of doors lean with it.
  opt("windFlames", null, flip("windFlames"), { clock: { weather: WINDY } }),
];

export const FIRE_LAMPLIGHT_STEPS = Object.freeze([...SHOW, ...SETUP, ...OPTIONS].map((step) => Object.freeze(step)));
