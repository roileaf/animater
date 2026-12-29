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

for (const kind of ["spikes", "darts", "blade", "rocks", "pit", "net", "hammer", "jaws", "swarm", "time", "rune", "own", "cage", "divider", "splash", "plate"]) {
  test(`${kind}: nothing shows before it goes off, something after, nothing left behind`, () => {
    const { look, layers } = build(kind);
    look.set(-1, 0, 0); assert.equal(visible(layers), 0);
    for (let t = 0; t <= (kind === "rune" ? 0.7 : 1); t += 0.05) look.set(t, 0, t); if (kind !== "own") assert.ok(visible(layers) > 0);
    look.destroy(); assert.equal(Object.values(layers).flatMap((l) => l.children).length, 0);
    assert.equal(PIXI.Texture.live.size, 0);
  });
}
for (const [kind, form] of [["hammer", "fist"], ["jaws", "plant"], ["swarm", "insects"], ["rocks", "boulder"], ["divider", "portcullis"], ["plate", "metal"]]) test(`${kind} as ${form}: shows, and leaves nothing behind`, () => {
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
test("a cage, a wall, a splash and a plate stay put once they have landed, and lift away on reset", () => {
  for (const kind of ["cage", "divider", "splash", "plate"]) { const { look, layers } = build(kind); for (let t = 0; t <= 4; t += 0.05) look.set(t, 0, t); assert.ok(visible(layers) > 0, kind); look.set(4, 1, 5); assert.equal(visible(layers), 0, kind); look.destroy(); }
});
test("a huge boulder breaks up: whole as it falls, only pieces after", () => {
  const { look, layers } = build("rocks", {}, { form: "boulder" }); for (let t = 0; t <= 0.55; t += 0.05) look.set(t, 0, t); assert.ok(visible({ high: layers.high }) > 0); for (let t = 0.6; t <= 3; t += 0.05) look.set(t, 0, t); assert.equal(visible({ high: layers.high }), 0); assert.ok(visible({ mid: layers.mid }) > 10); look.destroy();
});
test("snakes slither off and leave nothing, or stay for as long as they are told to", () => {
  for (const leaves of [true, false]) { const { look, layers } = build("falls", {}, { form: "snakes", leaves }); assert.equal(Number.isFinite(look.lasts), leaves); for (let t = 0; t <= 8; t += 0.05) look.set(t, 0, t); assert.equal(visible(layers) > 0, !leaves); look.destroy(); }
});
const ropes = (n, out = []) => { if (n instanceof PIXI.SimpleRope) out.push(n); n.children.forEach((c) => ropes(c, out)); return out; };
test("snakes wind about whoever set them off, wherever in the trap that is, and go with them while they are in it", () => {
  let at = { x: 1050, y: 2350, w: 100 }; const { look, layers } = build("falls", { who: () => at, inside: (x, y) => x >= 1000 && x < 1400 && y >= 2000 && y < 2400 }, { form: "snakes", leaves: false }), held = () => layers.high.children[0].children[0];
  look.set(2, 0, 2); assert.deepEqual([held().x, held().y], [1050, 2350]); at = { x: 1350, y: 2050, w: 100 }; look.set(3, 0, 3); assert.deepEqual([held().x, held().y], [1350, 2050]); at = { x: 9000, y: 0, w: 100 }; look.set(4, 0, 4); assert.deepEqual([held().x, held().y], [1350, 2050]); look.destroy();
});
test("in an L-shaped region snakes keep to it", () => {
  const inside = (x, y) => x >= 1000 && x < 1400 && y >= 2000 && y < 2400 && (x < 1200 || y > 2200), areas = [Object.assign([1000, 2000, 1200, 2000, 1200, 2200, 1400, 2200, 1400, 2400, 1000, 2400], { holes: [] })];
  for (const seed of [1, 2, 3, 4]) { const { look, layers } = build("falls", { inside, areas, seed }, { form: "snakes", leaves: false }); let out = 0, all = 0; for (let t = 2; t < 20; t += 1) { look.set(t, 0, t); for (const s of ropes(layers.low)) if (s.tint !== 0) { all++; if (!inside(s.points[0].x, s.points[0].y) && !inside(s.points[0].x - 9, s.points[0].y) && !inside(s.points[0].x, s.points[0].y + 9)) out++; } } assert.ok(all > 50); assert.ok(out <= all * 0.02, `${seed}: ${out} of ${all}`); look.destroy(); }
});
test("a snake never folds: its body bends no tighter than it can", () => {
  const { look, layers } = build("falls", {}, { form: "snakes", leaves: false, amount: 3 }); let worst = 0;
  for (let t = 2; t < 12; t += 0.5) { look.set(t, 0, t); for (const s of ropes(layers.low)) for (let i = 1; i < s.points.length - 1; i++) { const [a, b, c] = s.points.slice(i - 1, i + 2), one = Math.atan2(b.y - a.y, b.x - a.x), two = Math.atan2(c.y - b.y, c.x - b.x); worst = Math.max(worst, Math.abs(Math.atan2(Math.sin(two - one), Math.cos(two - one)))); } }
  assert.ok(worst < 0.9, String(worst)); look.destroy();
});
test("a pit of snakes goes on moving; any other pit comes to rest", () => {
  for (const [bottom, still] of [["snakes", false], ["bare", true], ["spikes", true]]) { const { look, layers } = build("pit", {}, { bottom }); assert.equal(Number.isFinite(look.settles), still); assert.equal(ropes({ children: Object.values(layers) }).length > 0, !still); look.destroy(); }
});
test("another colour of splash is the same pictures", () => {
  const before = PIXI.Texture.live.size, a = build("splash", {}, { liquid: "#8e1414" }), many = PIXI.Texture.live.size, b = build("splash", {}, { liquid: "#5f9a1e" }); assert.equal(PIXI.Texture.live.size, many); a.look.destroy(); b.look.destroy(); assert.equal(PIXI.Texture.live.size, before);
});
test("a huge region is not paved with thousands of plates or bars", () => {
  for (const kind of ["plate", "cage", "splash", "falls"]) { const { look, layers } = build(kind, { box: { x: 0, y: 0, w: 6000, h: 6000 } }, kind === "cage" ? {} : { amount: 3, ...(kind === "falls" ? { form: "snakes" } : {}) }); const n = Object.values(layers).reduce((s, l) => s + leaves(l).length, 0); assert.ok(n < 9000, `${kind} ${n}`); if (kind !== "cage") assert.ok(n < 800, `${kind} ${n}`); look.destroy(); }
});
test("a splash's pictures are got ready one at a time", async () => {
  const { warmSplash } = await import("../../../scripts/engines/traps/trap-looks-splash.mjs"), queue = []; warmSplash((f) => queue.push(f)); assert.equal(queue.length, 1); let ran = 0; while (queue.length && ran < 50) { queue.shift()(); ran++; } assert.equal(ran, 9); warmSplash((f) => queue.push(f)); assert.equal(queue.length, 0);
});
for (const comes of ["below", "start", "end", "both"]) for (const form of ["stone", "portcullis"]) test(`a dividing wall (${form}) that comes from ${comes}: arrives when it lands, goes back, and leaves nothing behind`, () => {
  const before = PIXI.Texture.live.size, { look, layers } = build("divider", {}, { form, comes }), hit = look.hit; look.set(-1, 0, 0); assert.equal(visible(layers), 0);
  const moved = () => layers.high.children[0].children[0].children.filter((n) => !n.masks).map((n) => [n.position.x, n.position.y, n.scale.x].map((v) => Math.round(v * 100) / 100).join());
  look.set(hit * 0.5, 0, 1); assert.ok(visible(layers) > 0); const half = moved(); look.set(hit, 0, 1); const there = moved(); assert.notDeepEqual(half, there); look.set(hit + 1.5, 0, 2); assert.deepEqual(moved(), there, "it stays where it landed");
  look.set(4, 0.5, 5); assert.notDeepEqual(moved(), there, "it goes back the way it came"); look.set(4, 1, 5); assert.equal(visible(layers), 0);
  look.destroy(); assert.equal(Object.values(layers).flatMap((l) => l.children).length, 0); assert.equal(PIXI.Texture.live.size, before);
});
test("a wall from one end starts at that end, and one from both meets in the middle", () => {
  // The region's middle line runs from its top edge (y 0) down to y 400, in the look's own squares of 100.
  const where = (comes) => { const { look, layers } = build("divider", {}, { comes }); look.set(look.hit * 0.3, 0, 1); const box = layers.high.children[0].children[0], out = box.children.filter((n) => !n.masks && n.children.length).map((n) => Math.round(n.position.y - n.pivot.y)); look.destroy(); return out; };
  const [start] = where("start"), [end] = where("end"), both = where("both"); assert.ok(start < 0); assert.ok(end > 0); assert.equal(both.length, 2); assert.ok(both[0] < 0 && both[1] > 0);
});
