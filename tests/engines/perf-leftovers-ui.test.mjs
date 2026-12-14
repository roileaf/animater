// Perf leftovers 2026-12-14: the light-look picker only asks for frames while a tile moves or stills are left to draw,
// the hover tooltip only polls while its setting is on, the animals panel's refresh ends on every close, the beating
// bleed edge pulses by opacity instead of a whole-window filter, and a recipe's match names are normalized once.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHoverExplain, hoverView } from "../../scripts/ui/hover-explain.mjs";
import { animalsPanel } from "../../scripts/ui/animals-panel.mjs";
import { openLightLooks } from "../../scripts/ui/light-look-picker.mjs";
import { matchRecipe, matchNames } from "../../scripts/core/model.mjs";

// --- 1. The light-look picker ------------------------------------------------------------------------------------
test("the light-look picker sleeps on a 250 ms look when idle, wakes to frames on a pointed tile, and stops on close", () => {
  const made = [], frames = new Map(), timeouts = new Map(); let id = 0;
  const saved = { foundry: globalThis.foundry, raf: globalThis.requestAnimationFrame, caf: globalThis.cancelAnimationFrame, st: globalThis.setTimeout, ct: globalThis.clearTimeout };
  class FakeApp { constructor(options) { this.options = options; made.push(this); } render() { return this; } close() { this._onClose?.({}); } }
  globalThis.foundry = { applications: { api: { ApplicationV2: FakeApp } } };
  globalThis.requestAnimationFrame = (fn) => { frames.set(++id, fn); return id; };
  globalThis.cancelAnimationFrame = (i) => frames.delete(i);
  globalThis.setTimeout = (fn, ms) => { timeouts.set(++id, { fn, ms }); return id; };
  globalThis.clearTimeout = (i) => timeouts.delete(i);
  try {
    openLightLooks({ element: null, document: {} }, { view: () => ({ key: "k", photo: () => null }) });
    const picker = made[0];
    const tile = { isConnected: true, dataset: { lookType: "none" }, querySelector: () => null };
    picker.element = { isConnected: true, querySelectorAll: () => [], querySelector: () => ({}) };
    picker.tiles = { view() {}, want() {}, still: () => true, moving() {}, destroy() { this.gone = true; } };
    picker.queue = []; picker.last = 0;
    picker.tick(16);
    assert.equal(frames.size, 0, "nothing moving: no frame asked for");
    assert.equal(timeouts.size, 1, "but the light is still looked at");
    assert.equal([...timeouts.values()][0].ms, 250);
    picker.point(tile);
    assert.equal(timeouts.size, 0, "pointing at a tile wakes it");
    assert.equal(frames.size, 1, "and asks for frames");
    [...frames.values()][0](32); frames.clear();
    picker.frame = null;
    picker.tick(48);
    assert.equal(frames.size, 1, "frames go on while the tile moves");
    picker.point(null); picker.queue = [];
    frames.clear(); picker.frame = null;
    picker.tick(64);
    assert.equal(frames.size, 0); assert.equal(timeouts.size, 1, "idle again");
    const tiles = picker.tiles;
    picker._onClose({});
    assert.equal(timeouts.size, 0, "closing cancels the idle look");
    assert.equal(tiles.gone, true);
  } finally {
    globalThis.foundry = saved.foundry; globalThis.requestAnimationFrame = saved.raf; globalThis.cancelAnimationFrame = saved.caf; globalThis.setTimeout = saved.st; globalThis.clearTimeout = saved.ct;
  }
});

// --- 2. The hover tooltip ----------------------------------------------------------------------------------------
function fakeDocument() {
  return {
    body: { children: [], append(el) { this.children.push(el); el.parentNode = this; } },
    createElement: (tag) => ({ tag, className: "", innerHTML: "", hidden: true, style: {}, setAttribute() {}, remove() {} }),
  };
}
function fakeTimers() {
  const timers = new Map(); let id = 0;
  return { timers, setInterval: (fn) => { timers.set(++id, fn); return id; }, clearInterval: (i) => timers.delete(i) };
}
test("the hover tooltip does not poll while its setting is off, and starts when it is turned on", () => {
  const t = fakeTimers(); let on = false;
  const hover = createHoverExplain({ document: fakeDocument(), enabled: () => on, isGM: () => true, rowsFor: () => [{ name: "A" }], view: (r) => hoverView(r, {}), toScreen: (p) => p, setInterval: t.setInterval, clearInterval: t.clearInterval });
  const token = { id: "T1", x: 0, y: 0, w: 1, visible: true, document: {} };
  hover.hover(token, true);
  assert.equal(t.timers.size, 0, "off: no poll");
  on = true; hover.refresh();   // what the setting's onChange does
  assert.equal(t.timers.size, 1, "on: the poll starts");
  assert.equal(hover.shown(), token);
  hover.hover(token, true);
  assert.equal(t.timers.size, 1, "never two");
  on = false; hover.refresh();
  assert.equal(t.timers.size, 0, "off again: it stops");
  assert.equal(hover.shown(), null);
  on = true; hover.refresh(); hover.hover(token, false);
  assert.equal(t.timers.size, 0, "unhovered: stopped");
});

// --- 3. The animals panel ----------------------------------------------------------------------------------------
test("the animals panel's two-second refresh is cleared in _onClose, whichever way it closes", () => {
  let base = 0;
  class FakeApp { _onClose() { base++; } }
  const Panel = animalsPanel(FakeApp, { id: "animater", flags: () => ({}), save: async () => {} });
  const panel = new Panel();
  panel._countsTimer = setInterval(() => assert.fail("still refreshing"), 5);
  panel._onClose({});
  assert.equal(panel._countsTimer, null);
  assert.equal(base, 1, "and Foundry's own _onClose still runs");
});

// --- 4. The beating bleed edge -----------------------------------------------------------------------------------
test("the bleed edge beats by opacity on its own layers, never by filtering the whole window, and rests under reduced motion", () => {
  const css = readFileSync(new URL("../../styles/animater.css", import.meta.url), "utf8");
  const frames = (name) => css.match(new RegExp(`@keyframes ${name} \\{[\\s\\S]*?\\n\\}`))?.[0] ?? "";
  for (const name of ["animater-bleed-beat", "animater-bleed-beat-bright"]) {
    assert.ok(frames(name), name);
    assert.doesNotMatch(frames(name), /filter/, `${name} animates no filter`);
    assert.match(frames(name), /opacity/);
  }
  assert.match(css, /\.animater-bleed-edge\.animater-beating::after \{[^}]*mix-blend-mode: plus-lighter;/);
  const calm = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce)"));
  assert.match(calm, /\.animater-bleed-edge\.animater-beating::before \{ animation: none; opacity: 1; \}/);
  assert.match(calm, /\.animater-bleed-edge\.animater-beating::after \{ animation: none; opacity: 0; \}/);
});

// --- 5. Match names ----------------------------------------------------------------------------------------------
test("a recipe's match names are normalized once, again only when its match changes, and match as before", () => {
  const recipe = { id: "r", enabled: true, trigger: "use", match: " Fire_Ball , , Magic-Missile", stages: [] };
  const first = matchNames(recipe);
  assert.deepEqual(first, ["fire ball", "magic missile"]);
  assert.equal(matchNames(recipe), first, "the same list, not normalized again");
  const use = (name) => matchRecipe([recipe], { type: "use", item: { name } })?.id ?? null;
  assert.equal(use("Fire Ball"), "r");
  assert.equal(use("magic missile"), "r");
  assert.equal(use("Shield"), null);
  recipe.match = "Shield";
  assert.deepEqual(matchNames(recipe), ["shield"], "an edited match is read afresh");
  assert.equal(use("Shield"), "r");
  assert.equal(use("Fire Ball"), null);
  assert.deepEqual(matchNames({}), []);
  assert.deepEqual(matchNames(null), []);
});
