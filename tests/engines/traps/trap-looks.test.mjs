import test from "node:test";
import assert from "node:assert/strict";
import { PIXI, fakeCanvas, layersNow, visible } from "../../helpers/trap-fakes.mjs";
import { buildPaintedLook } from "../../../scripts/engines/traps/trap-looks.mjs";
import { trapDefaults } from "../../../scripts/engines/traps/trap-model.mjs";

const box = { x: 1000, y: 2000, w: 400, h: 400 };
const build = (kind, over = {}, trap = {}) => {
  const layers = layersNow(), blasts = [];
  const look = buildPaintedLook({ PIXI, kind, trap: { ...trapDefaults(kind), ...trap }, box, inside: () => true, from: null, layers, grid: 100, seed: 3,
    canvas: fakeCanvas, paint: () => ({ canvas: fakeCanvas() }), blast: (...a) => blasts.push(a), ...over });
  return { look, layers, blasts };
};
const leaves = (n, out = []) => { if (n.children.length) n.children.forEach((c) => leaves(c, out)); else out.push(n); return out; };

for (const kind of ["spikes", "darts", "blade", "rocks", "pit", "net", "hammer", "jaws", "swarm", "time", "rune", "own"]) {
  test(`${kind}: nothing shows before it goes off, something after, nothing left behind`, () => {
    const { look, layers } = build(kind);
    look.set(-1, 0, 0); assert.equal(visible(layers), 0);
    for (let t = 0; t <= (kind === "rune" ? 0.7 : 1); t += 0.05) look.set(t, 0, t); if (kind !== "own") assert.ok(visible(layers) > 0);
    look.destroy(); assert.equal(Object.values(layers).flatMap((l) => l.children).length, 0);
    assert.equal(PIXI.Texture.live.size, 0);
  });
}
for (const [kind, form] of [["hammer", "fist"], ["jaws", "plant"], ["swarm", "insects"]]) test(`${kind} as ${form}: shows, and leaves nothing behind`, () => {
  const { look, layers } = build(kind, {}, { form }); look.set(-1, 0, 0); assert.equal(visible(layers), 0); for (let t = 0; t <= 2; t += 0.05) look.set(t, 0, t); assert.ok(visible(layers) > 0);
  look.destroy(); assert.equal(Object.values(layers).flatMap((l) => l.children).length, 0); assert.equal(PIXI.Texture.live.size, 0);
});
test("a hammer lifts off whoever it struck, and only the broken floor stays", () => {
  const { look, layers } = build("hammer"); for (let t = 0; t <= 0.6; t += 0.05) look.set(t, 0, t); assert.ok(visible({ high: layers.high }) > 0);
  look.set(3, 0, 3); assert.equal(visible({ high: layers.high }), 0); assert.ok(visible({ low: layers.low }) > 0); look.destroy();
});
test("a swarm and stopped time that reset are gone after a while, and stay when told to", () => {
  for (const kind of ["swarm", "time"]) for (const [after, there] of [["reset", false], ["stays", true]]) { const { look, layers } = build(kind, {}, { after }); for (let t = 0; t <= 9; t += 0.1) look.set(t, 0, t); assert.equal(visible(layers) > 0, there, `${kind} ${after}`); look.destroy(); }
});
test("two traps of one look share their pictures, and the last one to go frees them", () => {
  const a = build("darts"), many = PIXI.Texture.live.size, b = build("darts");
  assert.equal(PIXI.Texture.live.size, many); a.look.destroy(); assert.equal(PIXI.Texture.live.size, many); b.look.destroy(); assert.equal(PIXI.Texture.live.size, 0);
});
test("spikes, darts and rocks stay inside an L-shaped region", () => {
  const inside = (x, y) => x < 1200 || y > 2200;
  for (const kind of ["spikes", "darts", "rocks"]) for (const grid of [50, 100, 200]) {
    const { look } = build(kind, { inside, grid }); assert.ok(look.spots.length > 2); assert.ok(look.spots.every((p) => inside(p.x, p.y)), `${kind} at ${grid}`); look.destroy();
  }
});
test("a rune bursts once, in its own energy, and again only after it is set off again", () => {
  const { look, blasts } = build("rune", {}, { energy: "acid" });
  for (const t of [0.5, 0.9, 1, 1.5]) look.set(t, 0, t);
  assert.deepEqual(blasts, [[1200, 2200, 400 * 0.94 * 0.62, "acid"]]);
  look.set(-1, 0, 2); look.set(0.9, 0, 3); assert.equal(blasts.length, 2); look.destroy();
});
test("a big region never asks for hundreds of pieces a frame", () => {
  const { look, layers } = build("rocks", { box: { x: 0, y: 0, w: 4000, h: 4000 } }, { amount: 3 });
  assert.ok(leaves(layers.mid).length < 200); look.destroy();
  for (const form of ["things", "insects"]) { const s = build("swarm", { box: { x: 0, y: 0, w: 4000, h: 4000 } }, { amount: 3, form }); assert.ok(leaves(s.layers.high).length <= 420); s.look.destroy(); }
});
test("a blade that stays keeps swinging; one that resets comes to rest", () => {
  const widest = (after) => { const { look, layers } = build("blade", {}, { after }), blade = layers.high.children[0].children[0].children.at(-1); let far = 0; for (let t = 40; t < 42; t += 0.05) { look.set(t, 0, t); far = Math.max(far, Math.abs(blade.position.y)); } return far; };
  assert.ok(widest("stays") > 100); assert.ok(widest("reset") < 1);
});
test("darts leave from across the whole circle", () => {
  const span = (mouth) => { const { look, layers } = build("darts", { from: { x: 1200, y: 1500 } }, { mouth, amount: 3 }); look.set(0.001, 0, 0); const xs = layers.low.children[0].children.filter((q) => Math.abs(q.position.y - 1500) < 1e-6).map((q) => q.position.x); return Math.max(...xs) - Math.min(...xs); };
  assert.ok(Math.abs(span(0.4) - 40) < 1e-6); assert.ok(Math.abs(span(2) - 200) < 1e-6);
});
