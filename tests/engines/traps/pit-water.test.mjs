// The water at the bottom of a pit is the module's own moving water (engines/motion/water-engine.mjs), laid in the pit.
import test from "node:test";
import assert from "node:assert/strict";
import { PIXI, fakeCanvas, layersNow } from "../../helpers/trap-fakes.mjs";
import { buildPaintedLook } from "../../../scripts/engines/traps/trap-looks.mjs";
import { createPitWater } from "../../../scripts/engines/traps/pit-water.mjs";
import { trapDefaults } from "../../../scripts/engines/traps/trap-model.mjs";

const box = { x: 1000, y: 2000, w: 400, h: 300 };
const pit = (bottom, over = {}) => {
  const layers = layersNow(), asked = [], let_ = [];
  const pool = (o) => { asked.push(o); return () => let_.push(o.root.destroyed); };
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

const engineNow = () => { const calls = []; return { calls, ticks: 0, list: [], sync(list, how) { this.list = list; calls.push([list.map((s) => s.id), how.quality]); }, tick() { this.ticks++; }, clear() { this.list = []; } }; };
test("each pit's water is there until its pit goes, and nothing is worked out without one", () => {
  const engine = engineNow(), water = createPitWater({ engine, quality: () => "full" });
  water.tick(0.1); assert.equal(engine.ticks, 0); assert.equal(engine.calls.length, 0);
  const root = {}, a = water.pool({ root, areas: [[0, 0, 1, 0, 1, 1]] }), b = water.pool({ root: {}, areas: [[0, 0, 1, 0, 1, 1]] });
  assert.equal(engine.list.length, 2); assert.equal(engine.list[0].root, root); assert.equal(engine.list[0].kind, "still"); water.tick(0.1); assert.equal(engine.ticks, 1);
  a(); a(); assert.equal(engine.list.length, 1); b(); assert.equal(engine.list.length, 0); water.tick(0.1); assert.equal(engine.ticks, 1);
});
test("moving water turned off takes it out, turned on brings it back, and a change of quality is drawn", () => {
  let quality = "full"; const engine = engineNow(), water = createPitWater({ engine, quality: () => quality }); water.pool({ root: {}, areas: [] });
  quality = null; water.tick(0.1); assert.equal(engine.list.length, 0); assert.equal(engine.ticks, 0);
  quality = "simple"; water.tick(0.1); assert.equal(engine.list.length, 1); assert.equal(engine.calls.at(-1)[1], "simple");
  const many = engine.calls.length; water.tick(0.1); assert.equal(engine.calls.length, many);
});
