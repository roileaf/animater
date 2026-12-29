import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { asMeant } from "../../../scripts/engines/sound/as-meant.mjs";

const at = { x: 100, y: 50 };
test("what a GM hears as if beside it is heard at the volume asked for, also on the line of a wall", () => {
  const o = asMeant(at, { walls: true, gmAlways: true }, true);
  assert.equal(o.gmAlways, true); assert.ok(o.sourceData.x !== at.x && Math.abs(o.sourceData.x - at.x) <= 1, "not exactly where the listener is");
  assert.equal(o.sourceData.walls, false, "no wall comes between"); assert.equal(o.walls, true, "nor muffles it");
});
test("a player, and a GM who hears from a creature, hear it as ever", () => {
  assert.deepEqual(asMeant(at, { walls: true, gmAlways: true }, false), { walls: true, gmAlways: true }); assert.deepEqual(asMeant(at, { walls: false, gmAlways: false }, true), { walls: false, gmAlways: false });
});
test("every sound Animater plays for a GM as if beside it goes by this", () => {
  const plays = readFileSync(new URL("../../../scripts/main.mjs", import.meta.url), "utf8").split(/\r?\n/).filter((l) => /sounds\??\.playAtPosition/.test(l) && !l.includes("gmAlways: false")); assert.ok(plays.length >= 4); for (const l of plays) assert.ok(l.includes("...asMeant("), l.trim().slice(0, 120));
});
