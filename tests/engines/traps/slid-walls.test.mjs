import test from "node:test";
import assert from "node:assert/strict";
import { wallPainted } from "../../../scripts/engines/motion/wall-looks.mjs";
import { createSlidWalls, slidesFor, slabAt } from "../../../scripts/engines/traps/slid-walls.mjs";

test("a slab starts and stops gently and never goes past its end", () => {
  const go = (t) => slabAt({ from: 0, to: 1, t, takes: 2 }); assert.equal(go(0), 0); assert.equal(go(1), 0.5); assert.equal(go(2), 1); assert.equal(go(9), 1); assert.ok(go(0.2) < 0.05);
});
test("one turned round half way goes on from where it is", () => { assert.equal(slabAt({ from: 0.4, to: 0, t: 0, takes: 2 }), 0.4); assert.equal(slabAt({ from: 0.4, to: 0, t: 2, takes: 2 }), 0); });
test("a long wall takes longer, within reason", () => { assert.ok(slidesFor(6) > slidesFor(2)); assert.equal(slidesFor(1), 1.15); assert.equal(slidesFor(90), 2.6); });
test("a wall is off its place from when it goes until it is shut again, and its slab waits under the painted wall coming back", () => {
  const home = [], sets = []; let gone = 0;
  const slid = createSlidWalls({ grid: () => 100, home: (id) => home.push([id, slid.has(id)]), look: () => ({ long: 200, set: (k) => sets.push(k), destroy: () => gone++ }) });
  slid.open("a", [0, 0, 200, 0], { moving: true }); assert.equal(slid.has("a"), true); slid.tick(3); assert.equal(sets.at(-1), 1);
  slid.shut("a", { moving: true }); slid.tick(0.5); assert.equal(slid.has("a"), true, "still on its way"); assert.deepEqual(home, []);
  slid.tick(2); assert.deepEqual(home, [["a", false]]); assert.equal(sets.at(-1), 0); assert.equal(gone, 0, "it stays under the painted wall");
  slid.tick(0.7); assert.equal(gone, 1); assert.equal(slid.size, 0); assert.equal(home.length, 1);
});
test("a painted wall broken from end to end is not painted; one with a hole in it still is, either side", () => {
  const painted = (over) => wallPainted({ c: [0, 0, 400, 0], door: 0, animater: { material: "brick", ...over } });
  assert.equal(painted({}), true); assert.equal(painted({ breakWall: { broken: { gap: [0, 0, 400, 0] } } }), false); assert.equal(painted({ breakWall: { broken: { gap: [400, 0, 500, 0] } } }), true);
});
