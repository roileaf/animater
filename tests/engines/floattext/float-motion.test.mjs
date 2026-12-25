import test from "node:test";
import assert from "node:assert/strict";
import { defaultStyle, lookOf } from "../../../scripts/engines/floattext/float-styles.mjs";
import { blowDirection, createPlacer, poseOf } from "../../../scripts/engines/floattext/float-motion.mjs";

const view = (styleId, over) => ({ tokenId: "t", styleId, look: lookOf(styleId), text: "12", caption: "", power: 1, list: false, event: "gain", from: null, to: null, style: defaultStyle(styleId), ...over });
const at = { x: 0, y: 0, radius: 50, grid: 100 };

test("an attacker the viewer cannot see gives no direction", () => {
  assert.deepEqual(blowDirection({ x: 0, y: 0 }, { x: 10, y: 0 }, true), [1, 0]);
  assert.equal(blowDirection({ x: 0, y: 0 }, { x: 10, y: 0 }, false), null);
  assert.equal(blowDirection(null, { x: 10, y: 0 }, true), null);
  assert.equal(blowDirection({ x: 4, y: 4 }, { x: 4, y: 4 }, true), null);
});
test("two hits on one creature never sit on each other", () => {
  const p = createPlacer(), a = p.add(view("fire", { power: 2, caption: "Critical" }), 0, { dir: [1, 0] }), b = p.add(view("cold"), 0, { dir: [1, 0] });
  const A = poseOf(a, 1200, at), B = poseOf(b, 1200, at);
  assert.ok(Math.hypot(A.x - B.x, A.y - B.y) >= 90);
});
test("the condition list goes to the side away from the damage", () => {
  const p = createPlacer(); p.add(view("fire"), 0, { dir: [0, 1] });
  assert.ok(poseOf(p.add(view("prone", { list: true }), 0, {}), 600, at).y < 0);
  const q = createPlacer(), c = q.add(view("prone", { list: true }), 0, {}), n = q.add(view("fire"), 100, { dir: [0, 1] });
  assert.ok(poseOf(c, 600, at).y > 0 && poseOf(n, 900, at).y < 0, "a number that comes later gives way to the list");
});
test("another creature's list is its own", () => {
  const p = createPlacer(); p.add(view("fire"), 0, { dir: [0, 1] });
  assert.ok(poseOf(p.add(view("prone", { list: true, tokenId: "u" }), 0, {}), 600, at).y > 0);
});
test("the same condition again replaces its line; the list stops at five", () => {
  const p = createPlacer();
  p.add(view("frightened", { list: true, text: "Frightened" }), 0, {}); p.add(view("frightened", { list: true, text: "Frightened", event: "up" }), 100, {});
  assert.equal(p.live(200).length, 1);
  for (const n of ["A", "B", "C", "D", "E", "F"]) p.add(view("condition", { list: true, text: n }), 200, {});
  const lines = p.live(300).filter((i) => i.view.list);
  assert.equal(lines.length, 5);
  assert.equal(new Set(lines.map((i) => Math.round(poseOf(i, 1500, at).y))).size, 5, "each on its own line");
});
test("no direction rises instead of being knocked; a finished text has no pose", () => {
  const p = createPlacer(), i = p.add(view("fire"), 0, { dir: null }), mid = poseOf(i, 1000, at);
  assert.ok(Math.abs(mid.x) < 1 && mid.y < 0);
  assert.equal(poseOf(i, 60000, at), null);
  assert.deepEqual(p.live(60000), []);
});
test("a text waiting its turn is not seen yet, and breaking up starts at two thirds", () => {
  const p = createPlacer(); p.add(view("fire"), 0, { dir: [1, 0] });
  const b = p.add(view("fire"), 0, { dir: [1, 0] });
  assert.equal(poseOf(b, 100, at).alpha, 0);
  assert.equal(poseOf(b, 220 + 1500, at).end, 0);
  assert.ok(poseOf(b, 220 + 2400, at).end > 0.5);
});
test("a changed value breaks the old digit, then lands the new one", () => {
  const p = createPlacer(), i = p.add(view("frightened", { list: true, text: "Frightened", event: "up", from: 2, to: 3 }), 0, {});
  assert.deepEqual([poseOf(i, 500, at).oldValueEnd, poseOf(i, 500, at).newValue], [0, 0]);
  assert.deepEqual([poseOf(i, 1100, at).oldValueEnd, poseOf(i, 1100, at).newValue], [1, 1]);
});
test("distances follow the grid; a dropped creature takes its texts with it", () => {
  const p = createPlacer(), i = p.add(view("fire"), 0, { dir: [1, 0] });
  assert.ok(Math.abs(poseOf(i, 1000, { ...at, radius: 100, grid: 200 }).x - 2 * poseOf(i, 1000, at).x) < 1e-6);
  p.drop("t"); assert.equal(p.live(10).length, 0);
});
