import test from "node:test";
import assert from "node:assert/strict";
import { PIXI } from "../helpers/trap-fakes.mjs";
import { createTrapThumbs } from "../../scripts/shell/trap-thumbs.mjs";
import { trapDefaults } from "../../scripts/engines/traps/trap-model.mjs";

const stand = ({ readyAfter = 0, throws = false } = {}) => {
  const frames = []; let built = 0, asked = 0, told = 0, gone = 0;
  const P = { ...PIXI, RenderTexture: { create: () => ({ destroy() {} }) } };
  const thumbs = createTrapThumbs({ PIXI: P, renderer: () => ({ render() {}, extract: { canvas: () => ({ toDataURL: () => "data:pic" }) } }), ready: () => ++asked > readyAfter, frame: (f) => frames.push(f),
    build: ({ ready }) => { built++; if (throws) throw new Error("no"); return { set() { ready({}); }, destroy() { gone++; } }; } });
  return { thumbs, frames, ask: (k) => thumbs.thumb(trapDefaults(k), () => told++), run: () => frames.shift()?.(), get built() { return built; }, get told() { return told; }, get gone() { return gone; } };
};
test("pictures are drawn one a frame, once each, and nothing is left behind", () => {
  const s = stand(); assert.equal(s.ask("pit"), null); assert.equal(s.ask("gas"), null); assert.equal(s.built, 0);
  s.run(); assert.equal(s.built, 1); assert.equal(s.told, 1); s.run(); assert.equal(s.built, 2); assert.equal(s.ask("pit"), "data:pic"); assert.equal(s.built, 2); assert.equal(s.gone, 2);
});
test("a look whose shader is not ready is tried again, and one that throws is given up", () => {
  const s = stand({ readyAfter: 24 }); s.ask("gas"); s.run(); assert.equal(s.told, 0); s.run(); s.run(); assert.equal(s.ask("gas"), "data:pic");
  const bad = stand({ throws: true }), was = console.warn; console.warn = () => {}; try { bad.ask("gas"); bad.run(); } finally { console.warn = was; } assert.equal(bad.told, 1); assert.equal(bad.ask("gas"), null); assert.equal(bad.built, 1);
});
test("a card's wide picture goes to each card that asked, and the picker's is another", () => {
  const s = stand(), got = [], jet = trapDefaults("jet"); assert.equal(s.thumbs.strip(jet, (p) => got.push(p)), null); s.thumbs.strip(jet, (p) => got.push(p)); s.run(); assert.deepEqual(got, ["data:pic", "data:pic"]); assert.equal(s.built, 1); assert.equal(s.thumbs.strip(jet, () => {}), "data:pic"); assert.equal(s.ask("jet"), null);
});
