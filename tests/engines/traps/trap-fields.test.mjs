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
  const programs = ["jet", "gas", "arcs", "haunt"].map((k) => build(k).mesh.shader.program);
  assert.equal(new Set(programs).size, 4); assert.equal(build("gas").mesh.shader.program, programs[1]); assert.equal(fieldPrograms(PIXI).length, 4);
});
for (const kind of ["jet", "gas", "arcs", "haunt"]) test(`${kind}: nothing before, something after, nothing left behind`, () => {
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
  for (const kind of ["gas", "arcs", "haunt"]) { assert.equal(build(kind, { areas }).mesh.shader.uniforms.uCut, 1); assert.equal(build(kind, { areas: plain }).mesh.shader.uniforms.uCut, 0); }
  assert.equal(build("jet", { areas }).mesh.shader.uniforms.uCut, 0);
});
