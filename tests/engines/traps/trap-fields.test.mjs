import test from "node:test";
import assert from "node:assert/strict";
import { PIXI, fakeCanvas, layersNow, visible } from "../../helpers/trap-fakes.mjs";
import { buildFieldLook, fieldPrograms } from "../../../scripts/engines/traps/trap-fields.mjs";
import { trapDefaults } from "../../../scripts/engines/traps/trap-model.mjs";

const box = { x: 0, y: 0, w: 200, h: 200 };
const build = (kind, over = {}, trap = {}) => {
  const layers = layersNow(), look = buildFieldLook({ PIXI, kind, trap: { ...trapDefaults(kind), ...trap }, box, inside: () => true, layers, grid: 100, seed: 3, canvas: fakeCanvas, ready: () => true, ...over });
  const find = (n) => (n instanceof PIXI.Mesh ? n : n.children.map(find).find(Boolean)), mesh = Object.values(layers).map(find).find(Boolean);
  return { look, layers, mesh };
};
test("each field has its own program", () => {
  const programs = ["jet", "gas", "arcs", "haunt", "flood", "quicksand", "shriek"].map((k) => build(k).mesh.shader.program);
  assert.equal(new Set(programs).size, 7); assert.equal(build("gas").mesh.shader.program, programs[1]); assert.equal(fieldPrograms(PIXI).length, 7);
});
for (const kind of ["jet", "gas", "arcs", "haunt", "flood", "quicksand", "shriek"]) test(`${kind}: nothing before, something after, nothing left behind`, () => {
  const { look, layers } = build(kind); assert.equal(visible(layers), 0);
  look.set(1, 0, 1); assert.ok(visible(layers) > 0); look.destroy(); assert.equal(Object.values(layers).flatMap((l) => l.children).length, 0);
});
test("a shader still compiling is not drawn, and is once ready", () => {
  let ready = false; const { look, mesh } = build("gas", { ready: () => ready });
  look.set(1, 0, 1); assert.equal(mesh.visible, false); ready = true; look.set(1.1, 0, 1.1); assert.equal(mesh.visible, true);
});
test("gas that resets thins out, gas that stays does not", () => {
  const amountAt = (after, t) => { const { look, mesh } = build("gas", {}, { after }); look.set(t, 0, t); return mesh.shader.uniforms.uAmt; };
  assert.equal(amountAt("reset", 20), 0); assert.ok(amountAt("stays", 20) > 0);
});
test("gas, live floor and haunt keep to a region that is no plain box; flame reaches it from outside", () => {
  const areas = [Object.assign([0, 0, 200, 0, 200, 100, 100, 100, 100, 200, 0, 200], { holes: [] })], plain = [Object.assign([0, 0, 200, 0, 200, 200, 0, 200], { holes: [] })];
  for (const kind of ["gas", "arcs", "haunt", "flood", "quicksand"]) { assert.equal(build(kind, { areas }).mesh.shader.uniforms.uCut, 1); assert.equal(build(kind, { areas: plain }).mesh.shader.uniforms.uCut, 0); }
  assert.equal(build("jet", { areas }).mesh.shader.uniforms.uCut, 0); assert.equal(build("shriek", { areas }).mesh.shader.uniforms.uCut, 0, "a shriek is heard outside too");
});
test("a flood runs away from where it comes from, under the creatures, and drains away unless it stays", () => {
  const { look, mesh, layers } = build("flood", { from: { x: -300, y: 100 } }); assert.deepEqual(mesh.shader.uniforms.uDir, [1, 0]); look.set(1, 0, 1); assert.ok(visible({ low: layers.low }) > 0); assert.equal(visible({ mid: layers.mid, high: layers.high, glow: layers.glow }), 0);
  const amount = (after) => { const { look: l, mesh: m } = build("flood", {}, { after }); l.set(12, 0, 12); return m.shader.uniforms.uAmt; }; assert.equal(amount("reset"), 0); assert.equal(amount("stays"), 1);
});
for (const kind of ["jet", "shriek"]) test(`${kind}: over in a moment, but goes on where it stays or is always on`, () => {
  const shown = (trap, over = {}) => { const { look, mesh } = build(kind, over, trap); look.set(60, 0, 60); return [mesh.visible, look.lasts === Infinity]; };
  for (const after of ["reset", "once"]) assert.deepEqual(shown({ after }), [false, false]);
  assert.deepEqual(shown({ after: "stays" }), [true, true]); assert.equal(shown({ after: "reset", when: "always" })[0], true);
  assert.deepEqual(shown({ after: "stays" }, { single: true }), [false, false], "a hazard's one action is over by itself");
});
test("a flood pours out of its circle, as wide as the circle, and its picture reaches back to it", () => {
  const far = { from: { x: 100, y: -300 }, inside: (x, y) => x >= 0 && x < 200 && y >= 0 && y < 200 }, at = (trap, over = far) => { const { mesh, look } = build("flood", over, trap); return { u: mesh.shader.uniforms, look, ys: mesh.geometry.got.aVertexPosition.filter((_, i) => i % 2), xs: mesh.geometry.got.aVertexPosition.filter((_, i) => i % 2 === 0) }; };
  const small = at({ mouth: 1 }), big = at({ mouth: 3 }); assert.deepEqual(small.u.uSrc.slice(0, 3), [0, -4, 0.5]); assert.equal(big.u.uSrc[2], 1.5);
  assert.ok(Math.min(...small.ys) < -350, "drawn as far as the circle"); assert.ok(Math.min(...big.xs) < -50); assert.ok(Math.abs(small.u.uFan[0] + 1) < 0.06, "the stream ends where the region begins"); assert.ok(small.u.uFan[1] > 0.5 && small.u.uFan[1] <= 1);
  assert.ok(small.look.hit > at({}, { ...far, from: { x: 100, y: -60 } }).look.hit, "further off, it is felt later"); assert.ok(small.look.hit < small.u.uFan[3]);
  const within = at({}, { ...far, from: { x: 100, y: 100 } }); assert.ok([...within.u.uDir, ...within.u.uFan, within.look.hit].every(Number.isFinite)); assert.ok(Math.hypot(...within.u.uDir) > 0.99);
});
test("a wide circle makes a wide jet of flame, and the usual one is as it was", () => { const w = (mouth) => build("jet", {}, { mouth }).mesh.shader.uniforms.uDir[0]; assert.ok(Math.abs(w(0.4)) < 1e-9); assert.ok(w(2) > w(1) && w(1) > 0); });
