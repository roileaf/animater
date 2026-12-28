import test from "node:test";
import assert from "node:assert/strict";
import { PIXI, fakeCanvas, layersNow } from "../../helpers/trap-fakes.mjs";
import { buildPaintedLook } from "../../../scripts/engines/traps/trap-looks.mjs";
import { trapContext } from "../../../scripts/engines/traps/trap-paint.mjs";
import { trapDefaults } from "../../../scripts/engines/traps/trap-model.mjs";
import { trapWalls, dividerEnds } from "../../../scripts/engines/traps/trap-walls.mjs";
import { trapPlace } from "../../../scripts/shell/trap-place.mjs";
import { trapSource } from "../../../scripts/shell/traps.mjs";

const rad = (d) => d * Math.PI / 180, near = (a, b, by = 1e-6) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);
const inside = (p, a) => { let on = false; for (let i = 0, j = a.length - 2; i < a.length; j = i, i += 2) if ((a[i + 1] > p.y) !== (a[j + 1] > p.y) && p.x < (a[j] - a[i]) * (p.y - a[i + 1]) / (a[j + 1] - a[i + 1]) + a[i]) on = !on; return on; };
// A rectangle turned about its own middle (1000, 1000), as Foundry gives it.
const rect = (w, h, turn = 0) => { const c = Math.cos(rad(turn)), s = Math.sin(rad(turn)); return [[-w, -h], [w, -h], [w, h], [-w, h]].flatMap(([x, y]) => [1000 + (x * c - y * s) / 2, 1000 + (x * s + y * c) / 2]); };
const place = (w, h, turn, shapes = [{ type: "rectangle", rotation: turn }]) => trapPlace([rect(w, h, turn)], inside, shapes);
const build = (kind, at, trap = {}) => { const layers = layersNow(), look = buildPaintedLook({ PIXI, kind, trap: { ...trapDefaults(kind), ...trap }, ...at, from: null, layers, grid: 100, seed: 3, canvas: fakeCanvas, paint: () => ({ canvas: fakeCanvas() }) }); return { look, layers }; };
// Where a point of something drawn is on the map.
const onMap = (n, x = 0, y = 0) => { for (let q = n; q; q = q.parent) { const c = Math.cos(q.rotation), s = Math.sin(q.rotation), a = x * q.scale.x, b = y * q.scale.y; x = a * c - b * s + q.x; y = a * s + b * c + q.y; } return { x, y }; };

test("a region that stands straight is measured as it always was", () => {
  assert.deepEqual(place(400, 200, 0).box, { x: 800, y: 900, w: 400, h: 200 });
  assert.deepEqual(trapPlace([rect(400, 200)], inside).box, { x: 800, y: 900, w: 400, h: 200 });
});
test("a tilted region is measured along its own sides, not by the box round it", () => {
  const { box } = place(400, 200, 30); assert.ok(box.w > 440); near(box.tilt.turn, 30); near(box.tilt.w, 400); near(box.tilt.h, 200);
});
test("a tilted rectangle drawn corner by corner is measured along its sides too; other shapes stand straight", () => {
  const { box } = place(400, 200, 30, [{ type: "polygon" }]); near(box.tilt.turn, 30); near(box.tilt.w, 400);
  assert.equal(trapPlace([[0, 0, 200, 50, 260, 210, 20, 180]], inside, [{ type: "polygon" }]).box.tilt, undefined);
  assert.equal(place(400, 200, 0, [{ type: "polygon" }]).box.tilt, undefined);
});
test("shapes turned differently stand straight together; one that cuts a hole has no say", () => {
  assert.equal(trapPlace([rect(200, 200, 20), rect(300, 100, 50)], inside, [{ rotation: 20 }, { rotation: 50 }]).box.tilt, undefined);
  near(trapPlace([rect(200, 200, 20)], inside, [{ rotation: 20 }, { rotation: 0, hole: true }]).box.tilt.turn, 20);
});
test("the blades of a tilted region swing along its tilt and no farther than its own sides", () => {
  const { look, layers } = build("blade", place(200, 200, 45)); let far = 0, out = 0;
  for (let t = 0; t < 4; t += 0.02) { look.set(t, 0, t); for (const box of layers.high.children[0].children) for (const s of box.children) { if (!s.visible || s.calls !== undefined) continue; const p = onMap(s), x = p.x - 1000, y = p.y - 1000, c = Math.SQRT1_2; out = Math.max(out, Math.abs(x * c + y * c)); far = Math.max(far, Math.abs(-x * c + y * c)); } }
  assert.ok(far > 100 && far < 140, `it swings ${far}`); assert.ok(out <= 100, `it stands ${out} along`); look.destroy();
});
test("turned, blades on a square region swing the other way", () => {
  const swing = (turn) => { const { look, layers } = build("blade", place(200, 200, 0), { turn }), most = { x: 0, y: 0 }; for (let t = 0; t < 4; t += 0.02) { look.set(t, 0, t); const s = layers.high.children[0].children[0].children.at(-1), p = onMap(s); most.x = Math.max(most.x, Math.abs(p.x - 1000)); most.y = Math.max(most.y, Math.abs(p.y - 1000)); } look.destroy(); return most; };
  const was = swing(0), now = swing(90); near(now.x, was.y); near(now.y, was.x); assert.ok(was.y > was.x);
});
test("turned a quarter, blades on a long region swing along it", () => {
  const { look, layers } = build("blade", place(400, 200, 0), { turn: 90 }); let x = 0; for (let t = 0; t < 4; t += 0.02) { look.set(t, 0, t); x = Math.max(x, Math.abs(onMap(layers.high.children[0].children[0].children.at(-1)).x - 1000)); }
  assert.ok(x > 200 && x < 240, String(x)); look.destroy();
});
test("only a look with a direction of its own is turned by the setting", () => {
  const at = (kind, trap) => { const layers = layersNow(); return trapContext({ PIXI, trap: { ...trapDefaults(kind), ...trap }, ...place(200, 200, 0), layers, canvas: fakeCanvas }).layers.low.rotation; };
  near(at("hammer", { turn: 30 }), rad(30)); near(at("jaws", { turn: 30 }), rad(30)); near(at("own", { turn: 30 }), rad(30)); assert.equal(at("spikes", { turn: 30 }), 0);
});
test("a look without a direction turns as little as it can, so its light stays where it was", () => {
  const c = trapContext({ PIXI, trap: trapDefaults("pit"), ...place(400, 200, 80), layers: layersNow(), canvas: fakeCanvas }); near(c.layers.low.rotation, rad(-10)); near(c.r.w, 200); near(c.r.h, 400); assert.equal(c.boxed, true);
});
test("what a tilted trap asks and tells is where it is on the map", () => {
  const told = [], at = place(400, 200, 30), c = trapContext({ PIXI, trap: trapDefaults("darts"), ...at, layers: layersNow(), grid: 50, canvas: fakeCanvas, from: { x: 700, y: 640 }, blast: (...a) => told.push(a), who: () => ({ id: "a", x: 1100, y: 1040, w: 50 }) });
  const back = (p) => { const q = onMap(c.layers.low, p.x, p.y); return q; };
  near(back(c.from).x, 700); near(back(c.from).y, 640); assert.equal(c.inside(c.r.x + 5, c.r.y + 5), true); assert.equal(c.inside(c.r.x - 5, c.r.y + 5), false);
  c.blast(c.from.x, c.from.y, 10, "fire"); near(told[0][0], 700); near(told[0][1], 640); near(told[0][2], 5);
  const w = c.who(); near(back({ x: w.x / c.s, y: w.y / c.s }).x, 1100); c.spots.push({ ...c.from }); const spot = c.finish({}).spots[0]; near(spot.x, 700); near(spot.y, 640);
});
test("darts come from past the middle of a tilted region's own top edge", () => {
  const { box } = place(400, 200, 90), p = trapSource({ from: null }, box, 100); near(p.x, 1160); near(p.y, 1000);
});
test("a dividing wall falls square across a tilted region, drawn where its real wall stands", () => {
  const at = place(400, 200, 30), [a, b] = dividerEnds({}, at.box, 100); near(Math.hypot(a.x - b.x, a.y - b.y), 200); near(Math.atan2(b.y - a.y, b.x - a.x), rad(120)); near((a.x + b.x) / 2, 1000);
  assert.deepEqual(trapWalls({ trap: { kind: "divider", form: "stone" }, ...at, grid: 100 })[0].c, [a.x, a.y, b.x, b.y].map(Math.round));
  for (const ends of [null, [{ x: 20, y: 30 }, { x: 300, y: 90 }]]) { const [p, q] = dividerEnds({ ends }, at.box, 100), { look, layers } = build("divider", at, { ends }); look.set(1, 0, 1); const mids = layers.high.children[0].children.map((n) => onMap(n)); assert.ok(mids.some((m) => Math.hypot(m.x - (p.x + q.x) / 2, m.y - (p.y + q.y) / 2) < 30), "it is drawn there"); look.destroy(); }
});
test("water in a tilted pit is told where it is on the map", () => {
  const pools = [], at = place(400, 200, 30), { look, layers } = build("pit", at, { bottom: "water" }); look.destroy();
  const l = layersNow(), wet = buildPaintedLook({ PIXI, kind: "pit", trap: { ...trapDefaults("pit"), bottom: "water" }, ...at, layers: l, grid: 50, seed: 3, canvas: fakeCanvas, paint: () => ({ canvas: fakeCanvas() }), pool: (o) => { pools.push(o); return { remove() {} }; } });
  const [{ root, areas }] = pools; for (let i = 0; i < 8; i += 2) { assert.equal(at.inside(areas[0][i], areas[0][i + 1]), true); const p = onMap(root, areas[0][i], areas[0][i + 1]); near(p.x, areas[0][i]); near(p.y, areas[0][i + 1]); } wet.destroy(); assert.ok(layers);
});
test("however a trap is turned, its shadow falls down and to the right on the map", () => {
  for (const kind of ["blade", "hammer", "jaws"]) for (const turn of [0, 135, 180, 270]) {
    const { look, layers } = build(kind, place(200, 200, 0), { turn }), flat = (n) => (n.children.length ? n.children.flatMap(flat) : [n]); look.set(kind === "blade" ? 0.7 : 0.31, 0, 0);
    const shades = flat(layers.low).filter((n) => n.tint === 0 && n.visible && n.texture), solid = flat(layers.high).filter((n) => n.visible && n.texture && n.alpha > 0.5 && n.tint !== 0);
    const one = onMap(shades[0]), over = solid.map((n) => onMap(n)).sort((a, b) => Math.hypot(a.x - one.x, a.y - one.y) - Math.hypot(b.x - one.x, b.y - one.y))[0]; assert.ok(one.x > over.x && one.y > over.y, `${kind} ${turn}: ${one.x - over.x}, ${one.y - over.y}`); look.destroy();
  }
});
