import test from "node:test";
import assert from "node:assert/strict";
import { defaultStyle, lookOf } from "../../../scripts/engines/floattext/float-styles.mjs";
import { blowDirection, createPlacer, layoutOf, poseOf } from "../../../scripts/engines/floattext/float-motion.mjs";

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

/* What is drawn for one text: which strings, in which look, where. Letters are 40 wide here. */
const width = (s) => s.length * 40;
const parts = (over, now, styleId = "fire") => { const i = createPlacer().add(view(styleId, over), 0, { dir: [1, 0] }); return layoutOf(i, poseOf(i, now, at), width, 1); };
test("a critical has its stroke behind the number and the word under it", () => {
  const p = parts({ caption: "Critical", power: 2 }, 900);
  assert.deepEqual(p.map((x) => [x.look, x.text]), [["brush", "12"], ["fire", "12"], ["miss", "Critical"]]);
  assert.ok(p[2].y > p[1].y && p[0].grow === 1);
  assert.deepEqual(parts({ caption: "Critical", power: 2 }, 80).map((x) => x.alpha > 0), [false, true, false], "the number lands first");
});
test("a condition's value stands beside its name, and the pair is centred", () => {
  const p = parts({ list: true, text: "Slowed", to: 2 }, 900, "slowed");
  assert.deepEqual(p.map((x) => x.text), ["Slowed", "2"]);
  const half = (x) => (width(x.text) * x.scale) / 2;
  assert.ok(Math.abs((p[0].x - half(p[0])) + (p[1].x + half(p[1]))) < 1e-6 && p[1].x - half(p[1]) > p[0].x + half(p[0]));
});
test("a changed value shows both digits in one place; an ended one goes hollow and says so", () => {
  const change = (now) => parts({ list: true, text: "Slowed", event: "up", from: 1, to: 2 }, now, "slowed");
  assert.deepEqual(change(300).map((x) => [x.text, x.alpha > 0]), [["Slowed", true], ["1", true], ["2", false]]);
  assert.deepEqual(change(1300).map((x) => [x.text, x.alpha > 0]), [["Slowed", true], ["1", false], ["2", true]]);
  assert.equal(change(1300)[1].x, change(1300)[2].x);
  const end = parts({ list: true, text: "Slowed", event: "end", to: 1 }, 900, "slowed");
  assert.deepEqual(end.map((x) => x.text), ["Slowed", "ended"]); assert.ok(end[0].hollow > 0.8);
});
test("the condition list stands where the GM wants it: under, above or on the creature", () => {
  const y = (place) => { const p = createPlacer(); return poseOf(p.add(view("prone", { list: true }), 0, { place }), 600, at).y; };
  assert.ok(y("under") > 50 && y("above") < -50 && Math.abs(y("on")) < 1);
});
test("above, the list still gives way to damage already flying there, and later damage gives way to it", () => {
  for (const dir of [[0, -1], null]) { const p = createPlacer(); p.add(view("fire"), 0, { dir }); assert.ok(poseOf(p.add(view("prone", { list: true }), 0, { place: "above" }), 600, at).y > 0, JSON.stringify(dir)); }
  const p = createPlacer(); p.add(view("fire"), 0, { dir: [0, 1] }); assert.ok(poseOf(p.add(view("prone", { list: true }), 0, { place: "above" }), 600, at).y < 0);
  const q = createPlacer(); q.add(view("prone", { list: true }), 0, { place: "above" }); assert.ok(poseOf(q.add(view("fire"), 100, { dir: [0, -1] }), 900, at).y > 0);
  const o = createPlacer(); o.add(view("prone", { list: true }), 0, { place: "on" }); assert.ok(Math.abs(poseOf(o.add(view("fire"), 100, { dir: null }), 1500, at).x) > 50, "a rising number steps aside from lines on the creature");
});
test("lines on the creature are centred on it together", () => {
  const p = createPlacer(), a = p.add(view("prone", { list: true, text: "A" }), 0, { place: "on" }), b = p.add(view("prone", { list: true, text: "B" }), 0, { place: "on" });
  p.settle(5000 / 60); for (let t = 0; t < 1500; t += 16) p.settle(t);
  const A = poseOf(a, 1500, at).y, B = poseOf(b, 1500, at).y; assert.ok(Math.abs(A + B) < 1 && Math.abs(B - A) > 40);
});
test("the lines left close up when one is done, smoothly, and a new one takes the end", () => {
  const p = createPlacer(), short = { ...defaultStyle("prone"), seconds: 1 }, line = (text, over) => view("prone", { list: true, text, ...over });
  p.add(line("A", { style: short }), 0, {}); const b = p.add(line("B"), 0, {}); p.settle(0);
  const y = (now) => { p.live(now); p.settle(now); return poseOf(b, now, at).y; }, before = y(900); let last = before, step = 0;
  for (let t = 916; t < 2400; t += 16) { const now = y(t); step = Math.max(step, Math.abs(now - last)); last = now; }
  assert.ok(before - last > 40, "it moved up into the empty line"); assert.ok(step < 15, "without a jump");
  const c = p.add(line("C"), 2400, {}); p.settle(2400); assert.ok(poseOf(c, 2410, at).y - poseOf(b, 2410, at).y > 40);
});
