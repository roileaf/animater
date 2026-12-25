import test from "node:test";
import assert from "node:assert/strict";
import { defaultStyle, lookOf } from "../../../scripts/engines/floattext/float-styles.mjs";
import { createFloatStage } from "../../../scripts/engines/floattext/float-stage.mjs";

const view = (tokenId, styleId = "fire", over = {}) => ({ tokenId, styleId, look: lookOf(styleId), text: "12", caption: "", power: 1, list: false, event: "gain", from: null, to: null, style: defaultStyle(styleId), sourceTokenId: null, ...over });
function rig(over = {}) {
  class Container { constructor() { this.children = []; this.scale = { set: (x, y) => { this.sx = x; this.sy = y ?? x; } }; this.position = { set: (x, y) => { this.x = x; this.y = y; } }; }
    addChild(c) { c.parent = this; this.children.push(c); return c; } removeChild(c) { this.children = this.children.filter((x) => x !== c); c.parent = null; }
    destroy() { if (this.destroyed) throw new Error("destroyed twice"); this.destroyed = true; this.parent?.removeChild(this); } }
  const PIXI = {
    Container, Mesh: class extends Container { constructor(geometry, shader) { super(); this.geometry = geometry; this.shader = shader; } },
    Geometry: class { addAttribute() { return this; } addIndex() { return this; } }, Program: { from: (v, f, name) => ({ name }) },
    Shader: class { constructor(program, uniforms) { this.program = program; this.uniforms = uniforms; } }, BLEND_MODES: { NORMAL: 0 },
  };
  const ticks = new Set(), makeCanvas = () => ({ interface: new Container(), dimensions: { uiScale: 1 }, app: { ticker: { add: (f) => ticks.add(f), remove: (f) => ticks.delete(f) } } });
  const state = { canvas: makeCanvas(), time: 0, ready: () => true, tokens: { t: { id: "t", center: { x: 100, y: 100 }, w: 100, h: 100, visible: true }, a: { id: "a", center: { x: 0, y: 100 }, w: 100, h: 100, visible: true } } };
  const letters = { get: (text) => (state.strings[text] ??= { texture: { text }, w: 200, h: 258, inkWidth: 52, held: 0 }), destroy() {} }; state.strings = {};
  const stage = createFloatStage({ PIXI, letters, canvas: () => state.canvas, tokenOf: (id) => state.tokens[id] ?? null, visible: (t) => t.visible, drawable: (p) => state.ready(p), now: () => state.time, calm: () => false, plain: () => false, ...over });
  return { stage, state, ticks, makeCanvas, tick: (ms) => { state.time += ms; for (const f of [...ticks]) f(); }, meshes: () => state.canvas.interface.children.flatMap((c) => c.children).flatMap((b) => b.children) };
}

test("a look still compiling is refused, so the system's text shows", () => {
  const r = rig(); r.state.ready = () => false;
  assert.equal(r.stage.show(view("t")), false); assert.deepEqual([r.stage.count(), r.meshes().length, r.ticks.size], [0, 0, 0]);
});
test("a stroke or a caption still compiling is only left out", () => {
  const r = rig(); r.state.ready = (p) => p.name.endsWith("fire");
  assert.equal(r.stage.show(view("t", "fire", { caption: "Critical", power: 2 })), true); r.tick(500);
  assert.equal(r.meshes().filter((m) => m.visible).length, 1);
  r.state.ready = () => true; r.tick(20); assert.equal(r.meshes().filter((m) => m.visible).length, 3);
});
test("a creature out of sight or not on the map is refused", () => {
  const r = rig(); r.state.tokens.t.visible = false;
  assert.equal(r.stage.show(view("t")), false); assert.equal(r.stage.show(view("gone")), false);
});
test("a creature that hides takes its text out of sight with it", () => {
  const r = rig(); r.stage.show(view("t")); r.tick(300); assert.ok(r.meshes()[0].visible);
  r.state.tokens.t.visible = false; r.tick(20); assert.equal(r.meshes()[0].visible, false);
});
test("finished texts leave nothing behind, and the ticker stops when idle", () => {
  const r = rig(); r.stage.show(view("t")); assert.equal(r.ticks.size, 1); r.tick(300); assert.equal(r.meshes().length, 1); assert.equal(r.state.strings["12"].held, 1);
  r.tick(5000); assert.deepEqual([r.stage.count(), r.meshes().length, r.ticks.size, r.state.strings["12"].held], [0, 0, 0, 0]);
});
test("a deleted token or a cleared scene mid-text draws no more and throws nothing", () => {
  const r = rig(); r.stage.show(view("t")); r.stage.show(view("a")); r.tick(300);
  delete r.state.tokens.t; r.stage.dropToken("t"); r.tick(20); assert.equal(r.stage.count(), 1);
  delete r.state.tokens.a; r.tick(20); assert.equal(r.stage.count(), 0, "gone without anyone saying so");
  r.state.tokens.t = { id: "t", center: { x: 0, y: 0 }, w: 100, h: 100, visible: true }; r.stage.show(view("t")); r.tick(100);
  r.stage.clear(); r.state.canvas = r.makeCanvas(); r.tick(20);
  assert.deepEqual([r.stage.count(), r.ticks.size, r.meshes().length], [0, 0, 0]);
  assert.equal(r.stage.show(view("t")), true); r.tick(100); assert.equal(r.meshes().length, 1, "and the next scene draws again");
});
test("the canvas torn down without a word does not throw either", () => {
  const r = rig(); r.stage.show(view("t")); r.tick(100); r.state.canvas = null; assert.doesNotThrow(() => r.tick(20)); assert.equal(r.stage.show(view("t")), false);
});
test("at most 40 texts live; the oldest go first", () => {
  const r = rig(); for (let i = 0; i < 45; i++) { r.state.tokens[`k${i}`] = { id: `k${i}`, center: { x: i, y: 0 }, w: 100, h: 100, visible: true }; r.stage.show(view(`k${i}`)); r.tick(1); }
  assert.equal(r.stage.count(), 40); assert.equal(r.meshes().length, 40);
});
test("the text follows a moving creature", () => {
  const r = rig(); r.stage.show(view("t", "fire", { style: { ...defaultStyle("fire"), move: "hold" } })); r.tick(1000); const before = r.meshes()[0].x;
  r.state.tokens.t.center = { x: 400, y: 100 }; r.tick(0); assert.equal(Math.round(r.meshes()[0].x - before), 300);
});
test("the blow comes from the attacker, unless this viewer cannot see them", () => {
  const seen = rig(); seen.stage.show(view("t", "fire", { sourceTokenId: "a" })); seen.tick(1000); assert.ok(seen.meshes()[0].x > 150);
  const unseen = rig(); unseen.state.tokens.a.visible = false; unseen.stage.show(view("t", "fire", { sourceTokenId: "a" })); unseen.tick(1000); assert.equal(Math.round(unseen.meshes()[0].x), 100);
});
test("the calm mode holds the flashing looks down; plain quality draws no effect at all", () => {
  const amount = (over, styleId) => { const r = rig(over); r.stage.show(view("t", styleId)); r.tick(300); return r.meshes()[0].shader.uniforms.uAmt; };
  assert.deepEqual([amount({}, "electricity"), amount({ calm: () => true }, "electricity"), amount({ calm: () => true }, "cold"), amount({ plain: () => true }, "cold")], [1, 0.3, 1, 0]);
});
test("conditions stand clear of the token HUD's bars, together, and stay there once it closes", () => {
  const line = (text) => view("t", "frightened", { list: true, text }), hud = { below: 0, above: 0 }, r = rig({ covered: (t) => (t.id === "t" ? hud : null) });
  r.stage.show(line("Frightened")); r.tick(400); const [first] = r.meshes(), free = first.y;
  hud.below = 50; r.tick(20); assert.equal(Math.round(first.y - free), 50);
  hud.below = 0; r.stage.show(line("Prone")); r.tick(400);
  assert.equal(Math.round(first.y - free), 50, "no jump as the HUD closes"); assert.equal(Math.round(r.meshes()[1].y - first.y), 49, "a later line keeps its place in the list");
  r.tick(9000); r.stage.show(line("Frightened")); r.tick(400); assert.equal(Math.round(r.meshes()[0].y), Math.round(free), "the next list starts where it always did");
});
test("a damage number is not moved by the HUD", () => {
  const at = (covered) => { const r = rig({ covered }); r.stage.show(view("t", "fire")); r.tick(500); return r.meshes()[0].y; };
  assert.equal(at(() => ({ below: 50, above: 50 })), at(() => null));
});
test("the list's place is asked for with each text", () => {
  let place = "above"; const r = rig({ conditionsAt: () => place }), line = (id) => view(id, "frightened", { list: true, text: "Frightened" });
  r.stage.show(line("t")); r.tick(400); assert.ok(r.meshes()[0].y < 50);
  place = "on"; r.stage.show(line("a")); r.tick(400); assert.equal(Math.round(r.meshes()[1].y), 100);
});
test("lines on the creature are not moved by the HUD", () => {
  const r = rig({ conditionsAt: () => "on", covered: () => ({ below: 50, above: 50 }) }); r.stage.show(view("t", "frightened", { list: true, text: "Frightened" })); r.tick(400); assert.equal(Math.round(r.meshes()[0].y), 100);
});
