import test from "node:test";
import assert from "node:assert/strict";
import { composeField, createLetters, distanceField, needsShaping, toHalf } from "../../../scripts/engines/floattext/float-letters.mjs";

test("the field is positive inside, negative outside, in pixels", () => {
  const w = 20, a = new Uint8ClampedArray(w * w); for (let y = 5; y < 15; y++) for (let x = 5; x < 15; x++) a[y * w + x] = 255;
  const f = distanceField(a, w, w);
  assert.ok(f[10 * w + 10] >= 4 && f[10 * w + 10] <= 6); assert.ok(f[10 * w] <= -4 && f[10 * w] >= -6);
});
test("a string is the nearest of its glyphs at every pixel", () => {
  const one = { field: new Float32Array([-3, 1, -3]), w: 3, h: 1 };
  assert.deepEqual([...composeField([{ ...one, x: 0 }, { ...one, x: 2 }], 5, 1)], [-3, 1, -3, 1, -3]);
});
test("half floats", () => assert.deepEqual([...toHalf(new Float32Array([0, 1, -2, 0.5]))], [0, 0x3c00, 0xc000, 0x3800]));
test("joined and right-to-left scripts are drawn whole, never letter by letter", () => {
  assert.deepEqual(["Frightened", "Étourdi", "怯え", "مذعور", "מבוהל"].map(needsShaping), [false, false, false, true, true]);
});

// A canvas that draws every letter as a 20 pixel block, 30 wide, and counts what it was asked to draw.
function fakes() {
  const drawn = [], made = [], context = {
    font: "", measureText: (s) => ({ width: [...s].length * 30, actualBoundingBoxAscent: 70, actualBoundingBoxDescent: 0 }),
    fillText: (s) => drawn.push(s), clearRect() {}, getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4).fill(255, (h / 2) * w * 4, (h / 2) * w * 4 + 80) }),
  };
  const document = { createElement: () => ({ getContext: () => context, width: 0, height: 0 }), fonts: { check: () => true, load: async () => {} } };
  class BaseTexture { constructor(resource, options) { Object.assign(this, { resource, options }); } }
  class Texture { constructor(base) { this.base = base; made.push(this); } destroy() { this.gone = true; } }
  return { drawn, made, document, PIXI: { BaseTexture, Texture, BufferResource: class { constructor(data, size) { Object.assign(this, { data }, size); } }, FORMATS: { RED: 1 }, TYPES: { HALF_FLOAT: 2 }, SCALE_MODES: { LINEAR: 3 }, MIPMAP_MODES: { OFF: 4 }, ALPHA_MODES: { NPM: 5 }, WRAP_MODES: { CLAMP: 6 } } };
}
test("each letter is worked out once, and rows stay four byte aligned", () => {
  const { drawn, PIXI, document } = fakes(), letters = createLetters({ PIXI, document }), a = letters.get("1121", "Signika");
  assert.deepEqual(drawn, ["1", "2"]);
  assert.equal(a.w % 2, 0); assert.equal(a.inkWidth, 120); assert.equal(a.texture.base.resource.data.length, a.w * a.h);
  assert.equal(letters.get("1121", "Signika"), a);
  letters.get("12", "Signika"); assert.equal(drawn.length, 2);
  letters.get("12", "Amiri"); assert.equal(drawn.length, 4);
});
test("64 strings are kept; one still on screen is never thrown away", () => {
  const { made, PIXI, document } = fakes(), letters = createLetters({ PIXI, document }), first = letters.get("0", "Signika"); first.held = 1;
  for (let i = 1; i <= 70; i++) letters.get(String(i), "Signika");
  assert.ok(!first.texture.gone); assert.equal(letters.get("0", "Signika"), first);
  assert.equal(made.filter((t) => !t.gone).length, 64);
  letters.destroy(); assert.ok(made.every((t) => t.gone));
});
