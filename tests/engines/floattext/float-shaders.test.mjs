import test from "node:test";
import assert from "node:assert/strict";
import { STYLE_IDS, lookOf } from "../../../scripts/engines/floattext/float-styles.mjs";
import { LOOKS, VERTEX, fragmentFor } from "../../../scripts/engines/floattext/float-shaders.mjs";
import { attributeNames } from "../../../scripts/engines/tokenshade/warmup.mjs";

test("every style has a shader, and each carries only its own look", () => {
  for (const id of STYLE_IDS) assert.ok(LOOKS.includes(lookOf(id)), id);
  for (const look of [...LOOKS, "brush"]) { const s = fragmentFor(look); assert.ok(s.startsWith("#version 300 es"), look); assert.equal(s.includes("uKind"), false, look); }
  assert.ok(fragmentFor("miss").length < fragmentFor("cold").length);
  assert.equal(new Set(LOOKS.map(fragmentFor)).size, LOOKS.length);
});
test("an unknown look falls back to the plain painted one", () => assert.equal(fragmentFor("nothing"), fragmentFor("painted")));
test("the background compiler can read the vertex shader's attributes", () => {
  assert.ok(VERTEX.startsWith("#version 300 es")); assert.deepEqual(attributeNames(VERTEX), ["aVertexPosition"]);
});
test("braces and parentheses balance in every shader", () => {
  for (const look of [...LOOKS, "brush"]) for (const [open, close] of ["{}", "()"]) assert.equal(fragmentFor(look).split(open).length, fragmentFor(look).split(close).length, look);
});
