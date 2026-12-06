// Chapter 17 of the welcome tour's The map, Fire and lamplight. The practice field at night with a torch, a brazier and
// a campfire burning as painted flames; then where a fire is set up (a light's own configuration, the Flames button in
// the lighting controls for many lights at once, a wall made a window), and every row the chapter claims, each live.
//
// The field gets its practice pieces once, by their tags (piece): the three fire lights, the house of walls from the
// sun chapter (room: a door, a glass window, a roof) and a lamp inside it, whose glow shows through the window by night.
// What the chapter writes stays on this screen: settings through ctx.set, the hour and weather through ctx.clock, the
// darkness, the lights' flames and the window on the practice scene. The light and wall configurations are closed
// without saving. The Flames button sets every light of the scene on screen, so it is pressed only while that is the
// practice scene. Option steps carry no `say` (their caption is the setting's own).
import { ID } from "../core/model.mjs";
import { here, waitFor, point, tool, piece, inSheet, room, trackDialog, appOf, showTool, dark, controlsGroup, showField, CLEAR, WINDY } from "./tour-kit.mjs";
import { demoKit, clickIf, chooseIf, ensure, onField } from "./tour-demo.mjs";
import { optionStep } from "./tour-options.mjs";
import { fullQuality } from "./chapter-catalogs.mjs";

const TAB = "light";
const FIELD = (key) => `[name="flags.${ID}.${key}"]`;
// The sun chapter's house (chapter-sun-shadows.mjs): each chapter has a practice scene of its own, so it is built here
// the same way.
const HOUSE = Object.freeze({ x: 1700, y: 400, w: 600, h: 400 });
// The Flames dialog (main.mjs setFlamesAsk): a DialogV2 prompt whose form has a Fire select.
const FLAMES = '.application:has(select[name="fireKind"])';
const APPLY = `${FLAMES} [data-action="ok"]`;
// The chapter's turns, warnings and setting demos (tour-demo.mjs).
const kit = demoKit("Fire and lamplight");
const { safe, offOn, each } = kit;

// ---- the practice pieces, made once (Back and Replay find them again by their tags)
const light = (tag, x, y, type, color) => (ctx) => piece(ctx, "AmbientLight", tag, [{ x, y, config: { dim: 20, bright: 10, color, animation: { type } } }]);
const torch = light("torch", 1000, 600, "torch", "#ff9a40");
const brazier = light("brazier", 1300, 1000, "fire", "#ff8030");
const campfire = light("campfire", 1700, 1100, "fire", "#ff7a28");
const lamp = light("lamp", 2000, 600, "torch", "#ffc070");
const house = (ctx) => room(ctx, "house", HOUSE, { door: true, window: "glass", roof: true });
async function pieces(ctx) {
  for (const [what, make] of [["the torch", torch], ["the brazier", brazier], ["the campfire", campfire], ["the house", house], ["the lamp", lamp]]) await safe(what, () => make(ctx));
}
const first = async (make, ctx) => [].concat((await safe("a practice piece", () => make(ctx))) ?? [])[0] ?? null;

// Every step starts a new turn from the same night: the pieces there, every light a plain fire again (so Replay and
// Back show the setups change them each time), Full quality (flames are not drawn below Balanced; the layer gives the
// GM's quality back when the tour ends), the practice scene dark, ten at night under a clear sky.
async function stage(hand, ctx) {
  kit.begin(ctx);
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
// The house's window: the glass pane in its east wall (room), else none.
const windowOf = (walls) => (walls ?? []).find((w) => w.sight === 0 && w.light === 0 && w.move === 20) ?? null;

// ---- the chapter
const SHOW = [
  { kind: "show", say: "Torches and fires burn as painted flames.",
    show: async (hand, ctx) => {
      await stage(hand, ctx);
      await onField(() => hand.pause(2500));
    } },
];

const SETUP = [
  { kind: "setup", say: "A light's own configuration, on its Animation tab, says what kind of fire it is and what rises from it.",
    show: async (hand, ctx) => {
      await stage(hand, ctx);
      const fire = await first(torch, ctx);
      if (!fire) return;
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
      const { walls } = (await safe("the house", () => house(ctx))) ?? {};
      const pane = windowOf(walls);
      if (!pane) return;
      // The light through it by day and its glow by night.
      for (const key of ["windowLight", "windowLightLocal", "windowGlow", "windowGlowLocal"]) await ensure(ctx, key);
      // Plain glass first, so Replay shows the change again.
      if (pane.flags?.[ID]?.window) await safe("the window", () => pane.update({ [`flags.${ID}.window`]: "" }));
      await inSheet(hand, ctx, pane, { mine: kit.mine(ctx) }, async (root) => {
        const pick = `${root} select${FIELD("window")}`;
        if (!(await waitFor(hand, pick, 10))) return;
        await point(hand, pick);
        await hand.choose(pick, "roseWindow");
        await hand.pause(1200);
      });
      await safe("the window", () => pane.update({ [`flags.${ID}.window`]: "roseWindow" }));
      // Two in the afternoon, the sun through it; then ten at night, the lamp's glow out of it.
      await safe("the daylight", () => dark(ctx, 0));
      ctx.clock({ hour: 14 });
      await onField(() => hand.pause(2400));
      await safe("the darkness", () => dark(ctx, 0.75));
      ctx.clock({ hour: 22 });
      await onField(() => hand.pause(2400));
    } },
];

// An option step: the Light tab beside the field, the night staged, then the clock as the demo asks and the demo on the
// field.
// (`mark(hand, ctx)`: where the caption says a GM sets it, shown first.)
const opt = (row, field, demo, { clock = null, mark = null, ...more } = {}) => optionStep(TAB, row, field, async (hand, ctx) => {
  if (mark) await mark(hand, ctx);
  if (clock) ctx.clock(clock);
  await onField(() => demo(hand, ctx));
}, { stage, ...more });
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
  // A strong wind from the west: the torch and the fires out of doors lean with it.
  opt("windFlames", null, flip("windFlames"), { clock: { weather: WINDY } }),
];

export const FIRE_LAMPLIGHT_STEPS = Object.freeze([...SHOW, ...SETUP, ...OPTIONS].map((step) => Object.freeze(step)));
