import test from "node:test";
import assert from "node:assert/strict";
import { createFloatPreview } from "../../../scripts/engines/floattext/float-preview.mjs";

function rig() {
  const shown = [], timers = new Map(), put = []; let n = 0, live = 0, made = null;
  const context = { putImageData: (d) => put.push(d) }, element = { clientWidth: 300, clientHeight: 100, isConnected: true, getContext: () => context };
  class Container { addChild(c) { return c; } destroy() { this.destroyed = true; } }
  const PIXI = { Container, Graphics: class extends Container { beginFill() { return this; } drawRect() { return this; } endFill() { return this; } clear() { return this; } }, RenderTexture: { create: (o) => ({ ...o, destroy() { this.gone = true; } }) } };
  const renderer = { render() { renderer.count = (renderer.count ?? 0) + 1; }, extract: { pixels: (t) => new Uint8Array(t.width * t.height * 4) } };
  const p = createFloatPreview({ PIXI, element, renderer: () => renderer, makeStage: (o) => (made = o, { show: (v) => { shown.push(v); live = 1; return true; }, clear: () => { live = 0; }, count: () => live }), ImageData: class { constructor(d, w, h) { Object.assign(this, { d, w, h }); } }, every: (f, ms) => { timers.set(++n, f); return n; }, cancel: (id) => timers.delete(id) });
  return { p, shown, timers, put, renderer, element, made: () => made, finish: () => { live = 0; }, tick: () => { for (const f of [...timers.values()]) f(); } };
}
test("the style on show plays again and again, and a change shows at once", () => {
  const r = rig(); r.p.show({ kind: "damage", type: "fire", amount: 5, max: 10 }, {}); assert.equal(r.shown.length, 1); assert.equal(r.shown[0].styleId, "fire");
  r.tick(); assert.equal(r.shown.length, 1); r.finish(); r.tick(); assert.equal(r.shown.length, 2);
  r.p.show({ kind: "damage", type: "fire", amount: 5, max: 10 }, { fire: { size: 150 } }); assert.equal(r.shown.at(-1).style.size, 150);
  assert.equal(r.put.at(-1).w, r.put.at(-1).d.length / 4 / r.put.at(-1).h);
});
test("a text that runs down beside the creature starts high, one that rises starts low", () => {
  const r = rig(), place = () => r.made().tokenOf("preview").center.y;
  r.p.show({ kind: "damage", type: "fire", amount: 5, max: 10 }, {}); const low = place();
  r.p.show({ kind: "condition", slug: "prone", name: "Prone", event: "gain" }, {}); assert.ok(place() < low);
});
test("stopping, or the window going away, ends the drawing", () => {
  const r = rig(); r.p.show({ kind: "miss" }, {}); r.p.stop(); assert.equal(r.timers.size, 0); assert.doesNotThrow(() => r.p.stop());
  const gone = rig(); gone.p.show({ kind: "miss" }, {}); gone.element.isConnected = false; gone.tick(); assert.equal(gone.timers.size, 0);
});
test("a preview shown before its window is in the page waits for it, then draws", () => {
  const r = rig(); r.element.isConnected = false; r.p.show({ kind: "miss" }, {}); r.tick();
  assert.equal(r.renderer.count ?? 0, 0); assert.equal(r.timers.size, 1);
  r.element.isConnected = true; r.tick(); assert.equal(r.renderer.count, 1); assert.equal(r.shown.length, 1);
});
test("one that has been stopped draws nothing more", () => {
  const r = rig(); r.p.show({ kind: "miss" }, {}); r.p.stop(); const { count } = r.renderer;
  r.p.show({ kind: "miss" }, {}); assert.equal(r.timers.size, 0); assert.equal(r.renderer.count, count);
});
