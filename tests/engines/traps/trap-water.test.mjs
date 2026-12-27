// The water at the bottom of a pit and in a flood is the module's own moving water (engines/motion/water-engine.mjs), laid there.
import test from "node:test";
import assert from "node:assert/strict";
import { PIXI, fakeCanvas, layersNow } from "../../helpers/trap-fakes.mjs";
import { buildPaintedLook } from "../../../scripts/engines/traps/trap-looks.mjs";
import { createTrapWater } from "../../../scripts/engines/traps/trap-water.mjs";
import { buildFieldLook } from "../../../scripts/engines/traps/trap-fields.mjs";
import { trapDefaults } from "../../../scripts/engines/traps/trap-model.mjs";

const box = { x: 1000, y: 2000, w: 400, h: 300 };
const pit = (bottom, over = {}) => {
  const layers = layersNow(), asked = [], let_ = [];
  const pool = (o) => { asked.push(o); return { remove: () => let_.push(o.root.destroyed), shown: () => true }; };
  const look = buildPaintedLook({ PIXI, kind: "pit", trap: { ...trapDefaults("pit"), bottom }, box, layers, grid: 100, canvas: fakeCanvas, pool, ...over });
  return { look, layers, asked, gone: let_ };
};
// Where a point of a container lies on the scene.
const onScene = (node, [x, y]) => { for (let n = node; n; n = n.parent) { x = x * n.scale.x + n.position.x; y = y * n.scale.y + n.position.y; } return [x, y]; };

test("only a pit with water at the bottom asks for water, and lets it go before its own drawing goes", () => {
  for (const bottom of ["bare", "spikes"]) { const p = pit(bottom); assert.equal(p.asked.length, 0, bottom); p.look.destroy(); }
  const p = pit("water"); assert.equal(p.asked.length, 1); p.look.destroy(); assert.deepEqual(p.gone, [false]); assert.equal(PIXI.Texture.live.size, 0);
});
test("a pit with no water to ask for is still drawn", () => { const p = pit("water", { pool: undefined }); p.look.set(3, 0, 3); p.look.destroy(); });
test("the water lies on the pit's floor, in the scene's own measure, under the doors", () => {
  for (const grid of [50, 100, 200]) {
    const p = pit("water", { grid }), { root, areas: [a] } = p.asked[0], inset = 300 * 0.23;
    assert.ok(a.every((v, i) => Math.abs(v - [1000 + inset, 2000 + inset, 1400 - inset, 2000 + inset, 1400 - inset, 2300 - inset, 1000 + inset, 2300 - inset][i]) < 1e-6), `${grid}: ${a}`);
    const [x, y] = onScene(root, [1100, 2100]); assert.ok(Math.abs(x - 1100) < 1e-6 && Math.abs(y - 2100) < 1e-6, `${grid}`);
    const kids = root.parent.children; assert.ok(kids.indexOf(root) > 0 && kids.indexOf(root) < kids.length - 3); p.look.destroy();
  }
});

const engineNow = () => { const calls = []; return { calls, ticks: 0, list: [], sync(list, how) { this.list = list; calls.push([list.map((s) => s.id), how.quality]); }, tick() { this.ticks++; }, drawn(id) { return this.list.some((s) => s.id === id); }, clear() { this.list = []; } }; };
test("each pit's water is there until its pit goes, and nothing is worked out without one", () => {
  const engine = engineNow(), water = createTrapWater({ engine, quality: () => "full" });
  water.tick(0.1); assert.equal(engine.ticks, 0); assert.equal(engine.calls.length, 0);
  const root = {}, a = water.pool({ root, areas: [[0, 0, 1, 0, 1, 1]] }), b = water.pool({ root: {}, areas: [[0, 0, 1, 0, 1, 1]] });
  assert.equal(engine.list.length, 2); assert.equal(engine.list[0].root, root); assert.equal(engine.list[0].kind, "still"); water.tick(0.1); assert.equal(engine.ticks, 1);
  a.remove(); a.remove(); assert.equal(engine.list.length, 1); b.remove(); assert.equal(engine.list.length, 0); water.tick(0.1); assert.equal(engine.ticks, 1);
});
test("moving water turned off takes it out, turned on brings it back, and a change of quality is drawn", () => {
  let quality = "full"; const engine = engineNow(), water = createTrapWater({ engine, quality: () => quality }); const own = water.pool({ root: {}, areas: [] });
  assert.equal(own.shown(), true); quality = null; water.tick(0.1); assert.equal(own.shown(), false); assert.equal(engine.list.length, 0); assert.equal(engine.ticks, 0);
  quality = "simple"; water.tick(0.1); assert.equal(engine.list.length, 1); assert.equal(engine.calls.at(-1)[1], "simple");
  const many = engine.calls.length; water.tick(0.1); assert.equal(engine.calls.length, many);
});

const flood = (over = {}, trap = {}, there = true) => {
  const layers = layersNow(), asked = [], fills = [];
  const pool = (o) => { asked.push(o); return { remove: () => asked.push("gone"), shown: () => there, fill: (f) => fills.push(f) }; };
  const look = buildFieldLook({ PIXI, kind: "flood", trap: { ...trapDefaults("flood"), ...trap }, box: { x: 0, y: 0, w: 200, h: 200 }, inside: (x, y) => x >= 0 && x < 200 && y >= 0 && y < 200, from: { x: 100, y: -300 }, layers, grid: 100, seed: 3, canvas: fakeCanvas, ready: () => true, pool, ...over });
  const find = (n) => (n instanceof PIXI.Mesh ? n : n.children.map(find).find(Boolean));
  return { look, asked, fills, u: find(layers.low).shader.uniforms };
};
test("a flood asks for water over its region and its stream, running its way, in its own colour", () => {
  for (const grid of [50, 100, 200]) {
    const k = grid / 100, f = flood({ grid, box: { x: 0, y: 0, w: 200 * k, h: 200 * k }, from: { x: 100 * k, y: -300 * k }, inside: (x, y) => x >= 0 && x < 200 * k && y >= 0 && y < 200 * k }), { root, areas, kind, angle } = f.asked[0], ys = areas.flatMap((a) => a.filter((_, i) => i % 2));
    assert.equal(kind, "river"); assert.ok(Math.abs(angle - Math.PI / 2) < 1e-9); assert.ok(areas.apart); assert.ok(Math.abs(Math.min(...ys) - -350 * k) < 1, "back to the circle"); assert.ok(Math.abs(Math.max(...ys) - 200 * k) < 1);
    const [x, y] = onScene(root, [30, 40]); assert.ok(Math.abs(x - 30) < 1e-6 && Math.abs(y - 40) < 1e-6); f.look.destroy(); assert.equal(f.asked.at(-1), "gone");
  }
  assert.notDeepEqual(flood({}, { colour: "red" }).asked[0].colour, flood({}, { colour: "blue" }).asked[0].colour);
});
test("the water follows the flood's front, never ahead of it, and is everywhere in the end", () => {
  const f = flood({}, { after: "stays" }), reach = f.u.uFan[2]; let was = -1;
  for (let t = 0.05; t < 6; t += 0.05) { f.look.set(t, 0, t); const { front } = f.fills.at(-1), run = Math.min(1, t / f.u.uFan[3]), edge = (reach + 0.8) * (1 - (1 - run) ** 1.6); assert.ok(front >= was); if (run < 1) assert.ok(front < edge); was = front; }
  assert.ok(was - 1.05 > reach); assert.equal(f.fills.at(-1).left, 1); assert.equal(f.u.uBody, 0);
});
test("a flood that drains takes its water with it", () => { const f = flood({}, { after: "reset" }); f.look.set(12, 0, 12); assert.equal(f.fills.at(-1).left, 0); });
test("where the water cannot be drawn, the flood draws all of itself", () => { for (const f of [flood({}, {}, false), flood({ pool: undefined })]) { f.look.set(3, 0, 3); assert.equal(f.u.uBody, 1); } });
test("a front reaches the engine as how far it has come, and draining as a fade", () => {
  const engine = engineNow(), water = createTrapWater({ engine, quality: () => "full", grid: () => 100, bed: (rgb) => ({ rgb }) }), own = water.pool({ root: {}, areas: [[0, 0, 1, 0, 1, 1]], kind: "river", angle: 0, colour: [0.1, 0.2, 0.3], from: { x: 5, y: 6 }, reach: 4 }), { fill, bed } = engine.list[0];
  assert.deepEqual(bed.texture.rgb, [0.1, 0.2, 0.3]); assert.deepEqual([fill.x, fill.y, fill.reach], [5, 6, 400]);
  own.fill({ front: 3, left: 1 }); assert.ok(Math.abs(fill.mix * (4 / 5 + 0.35) * 5 - 3) < 1e-9); assert.equal(fill.fade, false);
  own.fill({ front: 9, left: 0.4 }); assert.equal(fill.fade, true); assert.equal(fill.mix, 0.4);
});
