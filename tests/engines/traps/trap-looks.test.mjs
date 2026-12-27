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

for (const kind of ["spikes", "darts", "blade", "rocks", "pit", "net", "rune", "own"]) {
  test(`${kind}: nothing shows before it goes off, something after, nothing left behind`, () => {
    const { look, layers } = build(kind);
    look.set(-1, 0, 0); assert.equal(visible(layers), 0);
    for (let t = 0; t <= (kind === "rune" ? 0.7 : 1); t += 0.05) look.set(t, 0, t); if (kind !== "own") assert.ok(visible(layers) > 0);
    look.destroy(); assert.equal(Object.values(layers).flatMap((l) => l.children).length, 0);
    assert.equal(PIXI.Texture.live.size, 0);
  });
}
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
});
