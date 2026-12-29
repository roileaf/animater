import test from "node:test";
import assert from "node:assert/strict";
import { PIXI, fakeCanvas, layersNow, visible } from "../../helpers/trap-fakes.mjs";
import { buildPaintedLook } from "../../../scripts/engines/traps/trap-looks.mjs";
import { createTraps } from "../../../scripts/engines/traps/traps.mjs";
import { FORMS, cleanTrap, trapDefaults, trapEnds, trapToSave } from "../../../scripts/engines/traps/trap-model.mjs";
import { wayOf, curveOf, midsOf, rollEnds, MOST_POINTS } from "../../../scripts/engines/traps/trap-way.mjs";
import { trapPlace } from "../../../scripts/shell/trap-place.mjs";

const KINDS = ["roll", "crush", "collapse", "saws", "mimic", "hands", "statue", "web", "pillar", "mirror", "freeze", "tar"], BRIEF = ["saws", "mimic", "hands", "statue", "web", "pillar", "mirror", "freeze", "tar"];
const box = { x: 1000, y: 2000, w: 400, h: 400 }, hero = { id: "a", x: 1200, y: 2200, w: 100, mesh: { texture: new PIXI.Texture(200, 200), scale: { x: 0.5, y: 0.5 }, rotation: 0 } };
const inBox = (b) => (x, y) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h;
const build = (kind, over = {}, trap = {}) => {
  const layers = layersNow(), at = over.box ?? box, look = buildPaintedLook({ PIXI, kind, trap: { ...trapDefaults(kind), ...trap }, box: at, inside: inBox(at), from: null, layers, grid: 100, seed: 3, canvas: fakeCanvas, paint: () => ({ canvas: fakeCanvas() }), who: () => hero, here: () => [hero], ...over });
  return { look, layers };
};
const run = (look, to, step = 0.05) => { for (let t = 0; t <= to; t += step) look.set(t, 0, t); };
const nodes = (layers) => { let n = 0; const walk = (q) => { n++; q.children.forEach(walk); }; Object.values(layers).forEach(walk); return n; };
const finite = (layers) => { const bad = []; const walk = (q) => { for (const v of [q.x, q.y, q.scale.x, q.scale.y, q.rotation, q.alpha]) if (!Number.isFinite(v)) bad.push(q.constructor.name); q.children.forEach(walk); }; Object.values(layers).forEach(walk); return bad; };

for (const kind of KINDS) for (const [form] of FORMS[kind] ?? [[""]]) test(`${kind} ${form}: nothing before it goes off, something after, gone when put back, and nothing left behind`, () => {
  const before = PIXI.Texture.live.size, { look, layers } = build(kind, {}, { form, figure: false }); look.set(-1, 0, 0); assert.equal(visible(layers), 0);
  run(look, 3); assert.ok(visible(layers) > 0); assert.deepEqual(finite(layers), []); look.set(3, 1, 4); assert.equal(visible(layers), 0);
  look.destroy(); assert.equal(Object.values(layers).flatMap((l) => l.children).length, 0); assert.equal(PIXI.Texture.live.size, before);
});
test("one crushing wall comes from one side only, and reaches whoever it comes to in turn", () => {
  const { look, layers } = build("crush", {}, { walls: "one" }); run(look, 3); assert.deepEqual(finite(layers), []); const near = when(look, one(1060, 2200)); look.destroy(); const far = when(build("crush", {}, { walls: "one" }).look, one(1340, 2200)); assert.ok(near < 0.3 && far > 1.5, `${near} ${far}`);
});
test("crushing walls leave room for the largest creature inside, whoever set them off", () => {
  const big = { ...hero, id: "big", x: 1200, y: 2300, w: 200 }, at = { ...box, w: 800 }, end = (here, trap = {}) => { const { look, layers } = build("crush", { box: at, here: () => here }, { walls: "one", ...trap }); look.set(60, 0, 60); const deep = (q) => [q, ...q.children.flatMap(deep)], x = Math.max(...deep(layers.high).filter((q) => q.constructor.name === "Container").map((q) => q.x)); look.destroy(); return x - at.x; };
  assert.ok(end([hero]) > 700); assert.ok(end([hero, big]) < 680, String(end([hero, big])));
});
test("each works on one square, on a corridor, on a huge region and with nobody there", () => {
  for (const kind of KINDS) for (const [w, h, most] of [[100, 100, 1400], [1600, 200, 1600], [200, 1600, 1600], [6000, 6000, 1900]]) for (const there of [true, false]) {
    const at = { x: 0, y: 0, w, h }, one = { ...hero, x: w / 2, y: h / 2 }, { look, layers } = build(kind, { box: at, who: () => (there ? one : null), here: () => (there ? [one] : []) });
    run(look, 2.6, 0.2); assert.ok(visible(layers) > 0, `${kind} ${w}x${h}`); assert.deepEqual(finite(layers), [], `${kind} ${w}x${h} ${there}`); assert.ok(nodes(layers) < most, `${kind} ${w}x${h}: ${nodes(layers)}`); look.destroy();
  }
});
test("told to stay they go on; otherwise the ones that never rest are gone after a while", () => {
  for (const kind of BRIEF) for (const [after, there] of [["stays", true], ["once", false]]) { const { look, layers } = build(kind, {}, { after, figure: false }); assert.equal(Number.isFinite(look.lasts), !there, kind); run(look, 14, 0.1); assert.equal(visible(layers) > 0, there, `${kind} ${after}`); look.destroy(); }
});
test("seen only later, each is drawn at once as it has come to be", () => { for (const kind of KINDS) { const { look, layers } = build(kind); look.set(60, 0, 60); assert.ok(visible(layers) > 0, kind); assert.deepEqual(finite(layers), [], kind); look.destroy(); } });
test("in an L-shaped region the broken floor and the grasping hands keep to it", () => {
  const inside = (x, y) => inBox(box)(x, y) && (x < 1200 || y > 2200), areas = [Object.assign([1000, 2000, 1200, 2000, 1200, 2200, 1400, 2200, 1400, 2400, 1000, 2400], { holes: [] })], who = { ...hero, x: 1100, y: 2300 };
  const { look } = build("hands", { inside, areas, who: () => who, here: () => [who] }, { amount: 3 }); assert.ok(look.spots.length > 6); assert.ok(look.spots.every((p) => inside(p.x, p.y))); look.destroy();
  const floor = build("collapse", { inside, areas, who: () => who, here: () => [who] }).look; assert.ok(floor.spots.length > 10); assert.ok(!floor.spots.some((p) => p.x > 1290 && p.y < 2110)); floor.destroy();
});

// ---- Whom they reach, and when.
const when = (look, k, to = 12) => { for (let t = look.hit; t < to; t += 0.02) if (look.touches(k, t)) return t; return null; };
const one = (x, y, w = 100) => ({ id: "b", x, y, w });
test("a boulder strikes who is on its way as it comes by, wherever that is, and misses who stands beside it", () => {
  const { look } = build("roll", {}, { way: [{ x: 0, y: 200 }, { x: 1200, y: 200 }] }), near = when(look, one(1200, 2200)), far = when(look, one(2000, 2210)); assert.equal(look.everywhere, true); assert.ok(near > 0.45 && far > near + 1, `${near} ${far}`); assert.equal(when(look, one(1600, 2420)), null); look.destroy();
  const small = build("roll", {}, { form: "small", way: [{ x: 0, y: 200 }, { x: 1200, y: 200 }] }).look, huge = build("roll", {}, { form: "huge", way: [{ x: 0, y: 200 }, { x: 1200, y: 200 }] }).look, beside = one(1600, 2310); assert.equal(when(small, beside), null); assert.ok(when(huge, beside)); small.destroy(); huge.destroy();
});
test("walls close on the nearest first, a floor gives way under the one who set it off first", () => {
  const walls = build("crush").look, mid = when(walls, one(1200, 2200)), edge = when(walls, one(1060, 2200)); assert.ok(edge < mid, `${edge} ${mid}`); walls.destroy();
  const floor = build("collapse").look, his = when(floor, one(1200, 2200)), other = when(floor, one(1050, 2050)); assert.ok(his < other); assert.equal(floor.touch, "fall"); assert.equal(floor.touches(one(1200, 2200), 30), true); floor.destroy();
});
test("saws and blades reach whom they pass and no one else; frost and fire as they spread", () => {
  const saw = build("saws", {}, { amount: 1 }).look; assert.ok(when(saw, one(1200, 2200))); assert.equal(when(saw, one(1200, 2020, 50)), null); saw.destroy();
  const pillar = build("pillar").look; assert.ok(when(pillar, one(1330, 2200))); assert.equal(when(pillar, one(1390, 2390, 50)), null); pillar.destroy();
  for (const kind of ["freeze", "tar"]) { const { look } = build(kind), a = when(look, kind === "tar" ? one(1350, 2060) : one(1200, 2200)), b = when(look, kind === "tar" ? one(1050, 2350) : one(1380, 2380)); assert.ok(a < b, `${kind} ${a} ${b}`); look.destroy(); }
});
test("a statue breathes ahead of it, and each breath takes a creature its own way", () => {
  for (const [form, touch] of [["fire", "burn"], ["frost", "chill"], ["poison", "choke"]]) { const { look } = build("statue", {}, { form, after: "once" }); assert.equal(look.touch, touch); const t = when(look, one(1250, 2200)); assert.ok(t > 0.8 && t < 1.6); assert.equal(when(look, one(1040, 2040, 50)), null); assert.equal(look.touches(one(1250, 2200), 4.4), false); look.destroy(); }
});
test("a statue already on the map can be left out", () => { const parts = (figure) => { const { look, layers } = build("statue", {}, { figure }); look.set(0.4, 0, 0.4); const n = visible(layers); look.destroy(); return n; }; assert.ok(parts(true) > parts(false)); });
test("what the mimic and the breaking floor are made of is the map's own floor, asked for once and freed", () => {
  for (const kind of ["mimic", "collapse"]) { const asked = [], texture = new PIXI.Texture(400, 400), { look } = build(kind, { photo: (m, w, h) => { asked.push([m, w, h]); return texture; } }); run(look, 1); assert.equal(asked.length, 1); assert.deepEqual(asked[0].slice(1), [400, 400]); assert.deepEqual([asked[0][0].tx, asked[0][0].ty], [-1000, -2000]); assert.equal(texture.destroyed, false); look.destroy(); assert.equal(texture.destroyed, true); }
});

// ---- The way a boulder rolls.
test("a boulder rolls across its region until the GM draws its way, which goes where the region goes", () => {
  const [a, b] = wayOf({}, { x: 100, y: 100, w: 800, h: 300 }, 100); assert.deepEqual([a.y, b.y], [250, 250]); assert.ok(a.x < 100 && b.x > 900);
  const [c, d] = wayOf({}, { x: 100, y: 100, w: 100, h: 200 }, 100); assert.equal(c.x, 150); assert.ok(d.y - c.y >= 500);
  assert.deepEqual(wayOf({ way: [{ x: 1, y: 2 }, { x: 3, y: 4 }] }, { x: 100, y: 200, w: 1, h: 1 }, 100), [{ x: 101, y: 202 }, { x: 103, y: 204 }]);
});
test("a hazard's boulder comes from the hazard, over its mark and on past it, and nothing a hazard does goes on for ever", () => {
  const at = { x: 1000, y: 2000, w: 100, h: 100 }, [a, b] = wayOf({ way: [{ x: 0, y: 0 }, { x: 9, y: 9 }] }, at, 100, { x: 550, y: 2050 }); assert.deepEqual(a, { x: 550, y: 2050 }); assert.deepEqual([b.x, b.y], [1200, 2050]);
  const mark = { ...hero, x: 1050, y: 2050 }, { look } = build("roll", { box: at, single: true, from: { x: 550, y: 2050 }, who: () => null, here: () => [mark] }), t = when(look, one(1050, 2050)); assert.ok(t > 1); assert.equal(when(look, one(1050, 2400)), null); look.destroy();
  for (const kind of BRIEF) { const one = build(kind, { single: true }, { after: "stays" }).look; assert.ok(Number.isFinite(one.lasts), kind); one.destroy(); }
});
test("its way is a curve through every point, in even steps", () => {
  const P = [{ x: 0, y: 0 }, { x: 300, y: 0 }, { x: 300, y: 300 }], line = curveOf(P, 3); for (const p of P) assert.ok(line.some(([x, y]) => Math.hypot(x - p.x, y - p.y) < 3)); for (let i = 1; i < line.length; i++) assert.ok(Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]) < 3.01);
  const mids = midsOf(P); assert.equal(mids.length, 2); assert.ok(line.some(([x, y]) => Math.hypot(x - mids[0].x, y - mids[0].y) < 3)); assert.ok(rollEnds(2000) > rollEnds(500)); assert.equal(curveOf([{ x: 5, y: 5 }, { x: 5, y: 5 }], 3).length >= 1, true);
});
test("a way of fewer than two good points is none, and a long one is cut", () => {
  const way = (v) => cleanTrap({ kind: "roll", way: v }).way; assert.equal(way([{ x: 1, y: 1 }]), null); assert.equal(way([{ x: 1, y: 1 }, { x: "a" }]), null); assert.equal(way("x"), null); assert.equal(way(Array.from({ length: 40 }, (_, i) => ({ x: i, y: 0 }))).length, MOST_POINTS); assert.deepEqual(trapToSave({ ...trapDefaults("roll"), way: [{ x: 1, y: 2, z: 3 }, { x: 5, y: 6 }] }), { kind: "roll", way: [{ x: 1, y: 2 }, { x: 5, y: 6 }] });
});
test("a trap that resets waits for the boulder to reach the end of its way", () => {
  const at = { box: { x: 0, y: 0, w: 400, h: 400 }, grid: 100 }, short = trapEnds(trapDefaults("roll"), at), long = trapEnds({ ...trapDefaults("roll"), way: [{ x: 0, y: 0 }, { x: 4000, y: 0 }] }, at); assert.ok(long > short + 5, `${short} ${long}`); assert.ok(Number.isFinite(trapEnds(trapDefaults("roll"))));
});

// ---- In the engine.
const world = (kind, trap, people, over = {}) => { const got = [], shook = [], heard = [], layers = layersNow(), t = createTraps({ PIXI, layers: () => layers, grid: () => 100, tokens: () => people, canvas: fakeCanvas, react: (touch, k, on) => got.push([k.id, touch, on]), shake: (by, at) => shook.push([by, at]), sound: (q, at, look) => heard.push(look?.ends), ready: () => true, ...over });
  const place = trapPlace([[1000, 2000, 1400, 2000, 1400, 2400, 1000, 2400]], (p) => inBox(box)(p.x, p.y)), spec = (n) => [{ id: "r", trap: { ...trapDefaults(kind), ...trap }, state: { is: n ? "sprung" : "armed", n, token: null }, from: null, ...place }]; t.sync(spec(0)); t.sync(spec(1)); return { t, got, shook, heard, go: (s) => { for (let i = 0; i < s / 0.05; i++) t.tick(0.05); } }; };
test("the engine strikes each creature as it is reached, also outside the region for a boulder", () => {
  const w = world("roll", { way: [{ x: 0, y: 200 }, { x: 1200, y: 200 }] }, [one(1200, 2200), { ...one(2000, 2200), id: "out" }, { ...one(1600, 2700), id: "safe" }]); w.go(1.4); assert.deepEqual(w.got, [["b", "crush", true]]); w.go(4); assert.deepEqual(w.got.map(([id]) => id), ["b", "out"]); assert.ok(w.shook.length >= 2, "it lands and it stops"); assert.ok(w.heard[0] > 2);
});
test("a blade that comes by again strikes again, but not in every frame", () => { const w = world("pillar", {}, [one(1330, 2200)]); w.go(6); assert.ok(w.got.length >= 3 && w.got.length <= 7, String(w.got.length)); });
test("one who walks out of the flames is let go of", () => { const k = one(1200, 2200), w = world("tar", {}, [k]); w.go(5); assert.deepEqual(w.got.at(-1), ["b", "burn", true]); k.x = 5000; w.go(0.2); assert.deepEqual(w.got.at(-1), ["b", "burn", false]); });
// ---- How fast the walls close.
test("walls take as long to close as the GM says, at any speed kept from another look", () => {
  assert.equal(trapDefaults("crush").closes, 3); assert.equal(cleanTrap({ kind: "crush", closes: 99 }).closes, 30); assert.equal(cleanTrap({ kind: "crush", closes: "x" }).closes, 3);
  const met = (closes, speed = 1) => { const { look } = build("crush", {}, { closes, speed }), t = look.shakes.at(-1).at / speed; assert.ok(trapEnds({ ...trapDefaults("crush"), closes, speed }) > t); look.destroy(); return t; };
  assert.equal(met(1), 1); assert.equal(met(12), 12); assert.equal(met(12, 2), 12);
  const first = (closes) => { const { look } = build("crush", {}, { closes }), t = when(look, one(1200, 2200), 40); look.destroy(); return t; }; assert.ok(first(20) > first(2) * 5);
});
test("a statue stands there from the start and is left standing, and only its breath comes and goes", () => {
  const { look, layers } = build("statue", {}, { form: "fire", after: "reset" }), one = visible(layers), solid = () => Object.values(layers).flatMap((l) => l.children).filter((c) => visible({ c }) > 0 && c.alpha === 1).length; assert.ok(one > 0 && one < 12, `${one}`);
  run(look, 2); assert.ok(visible(layers) > one + 20); look.set(2, 1, 3); assert.equal(visible(layers), one, "put back"); assert.ok(solid() > 0); look.set(look.lasts + 1, 0, 9); assert.equal(visible(layers), one, "done"); assert.ok(solid() > 0); look.destroy();
  const thrown = build("statue", { single: true }); assert.equal(visible(thrown.layers), 0, "a hazard's own is there only for its breath"); thrown.look.destroy();
});
