import test from "node:test";
import assert from "node:assert/strict";
import { carried, pressOf, pushedBy } from "../../../scripts/engines/traps/trap-press.mjs";
import { trapDefaults } from "../../../scripts/engines/traps/trap-model.mjs";

const crush = (over = {}) => ({ ...trapDefaults("crush"), closes: 6, ...over });
const box = { x: 200, y: 100, w: 300, h: 300 }, at = (id, x, y, w = 100) => ({ id, x, y, w });
const first = (press, k) => { for (let t = 0; t <= press.takes; t += 0.02) { const [m] = pushedBy(press, [k], t); if (m) return { t, ...m }; } return null; };

test("a wall leaves a creature alone until it reaches it, then takes it to the middle by the time the walls meet", () => {
  const press = pressOf(crush(), box, 100); assert.deepEqual(pushedBy(press, [at("a", 350, 250)], 5.9), []);
  const m = first(press, at("a", 450, 150)); assert.ok(m.t > 0.05, `at ${m.t}`); assert.deepEqual([m.x, m.y], [350, 150]); assert.ok(Math.abs(m.ms / 1000 + m.t - 6) < 0.05);
  const l = first(press, at("b", 250, 150)); assert.deepEqual([l.x, l.y], [350, 150]);
});
test("the creature keeps ahead of the wall all the way", () => {
  for (const [w, h, x] of [[300, 300, 450], [600, 300, 750], [1000, 200, 1150]]) {
    const press = pressOf(crush(), { x: 200, y: 100, w, h }, 100), m = first(press, at("a", x, 150)), mid = 200 + w / 2, span = press.takes - m.t;
    for (let t = m.t; t < press.takes; t += 0.05) { const k = (t - m.t) / span, now = x + (mid - x) * k, face = 200 + w - press.way(t); assert.ok(face - now > 10, `${w} wide, ${t.toFixed(2)} s: ${(face - now).toFixed(0)}`); }
  }
});
test("spikes reach it sooner, and the grid's size changes nothing", () => {
  const plain = first(pressOf(crush(), box, 100), at("a", 440, 150)), sharp = first(pressOf(crush({ form: "spikes" }), box, 100), at("a", 440, 150)); assert.ok(sharp.t < plain.t);
  const big = first(pressOf(crush(), { x: 400, y: 200, w: 600, h: 600 }, 200), at("a", 880, 300, 200)); assert.ok(Math.abs(big.t - plain.t) < 0.05); assert.deepEqual([big.x, big.y], [700, 300]);
});
test("turned walls push the way they close", () => {
  const m = first(pressOf(crush({ turn: 90 }), box, 100), at("a", 250, 350)); assert.ok(Math.abs(m.x - 250) < 1 && Math.abs(m.y - 250) < 1);
});
test("two that end up in one place stand side by side along the walls; with no room they share it", () => {
  const press = pressOf(crush(), box, 100), out = pushedBy(press, [at("a", 250, 250), at("b", 450, 250), at("c", 350, 250)], 5);
  assert.equal(new Set(out.map((m) => m.y)).size, 2); assert.ok(out.every((m) => m.x === 350 && m.y !== 250 && m.y >= 150 && m.y <= 350));
  const tight = pushedBy(pressOf(crush(), { ...box, h: 100 }, 100), [at("a", 250, 150), at("b", 350, 150)], 5); assert.deepEqual(tight.map((m) => [m.x, m.y]), [[350, 150]]);
});
test("one whose middle is outside is not dragged in, and nothing is pushed once the walls have met", () => {
  const press = pressOf(crush(), box, 100); assert.deepEqual(pushedBy(press, [at("a", 540, 150, 200)], 5), []); assert.deepEqual(pushedBy(press, [at("a", 450, 150)], 6.1), []);
});
test("one wall pushes everyone to the far side, whole and on the grid, and leaves whoever stands there", () => {
  const press = pressOf(crush({ walls: "one" }), box, 100), l = first(press, at("a", 250, 150)), m = first(press, at("b", 350, 250)); assert.deepEqual([l.x, l.y, m.x, m.y], [450, 150, 450, 250]); assert.ok(l.t < m.t);
  assert.ok(Math.abs(l.ms / 1000 + l.t - 6) < 0.05); assert.equal(first(press, at("c", 450, 150)), null); const big = first(press, at("d", 300, 200, 200)); assert.deepEqual([big.x, big.y], [400, 200]);
  assert.ok(press.way(6) > 200 && press.way(6) < 260, `it stops short of the far side: ${press.way(6)}`);
});
test("one wall keeps behind whom it pushes, and turned about it pushes the other way", () => {
  for (const w of [300, 800]) { const press = pressOf(crush({ walls: "one" }), { ...box, w }, 100), m = first(press, at("a", 250, 150)); for (let t = m.t; t < 6; t += 0.05) { const now = 250 + (200 + w - 50 - 250) * (t - m.t) / (6 - m.t); assert.ok(now - (200 + press.way(t)) > 10, `${w} wide, ${t.toFixed(2)} s`); } }
  const back = first(pressOf(crush({ walls: "one", turn: 180 }), box, 100), at("a", 450, 150)); assert.ok(Math.abs(back.x - 250) < 1); const down = first(pressOf(crush({ walls: "one", turn: 90 }), box, 100), at("a", 250, 150)); assert.ok(Math.abs(down.y - 350) < 1);
});
test("in one row, those one wall gathers stand side by side at the far side", () => {
  const out = pushedBy(pressOf(crush({ walls: "one" }), box, 100), [at("a", 250, 250), at("b", 350, 250), at("c", 450, 250)], 5.5); assert.deepEqual(out.map((m) => m.x), [450, 450]); assert.deepEqual(new Set(out.map((m) => m.y)), new Set([150, 350]));
});
test("how far along a pushed creature is goes by where the wall is, never by time: it touches the wall all the way", () => {
  for (const [trap, x, goal] of [[{}, 450, 350], [{}, 250, 350], [{ walls: "one" }, 250, 450], [{ walls: "one", form: "spikes" }, 350, 450]]) {
    const press = pressOf(crush(trap), box, 100), push = { from: { x, y: 150 }, to: { x: goal, y: 150 }, w: 100 }, right = goal < x; let last = 0, moved = 0;
    for (let t = 0; t <= 6; t += 0.05) { const p = carried(press, push, t), now = x + (goal - x) * p, face = right ? 500 - press.way(t) - press.tip : 200 + press.way(t) + press.tip; if (p > 0.02 && p < 0.98) { moved++; assert.ok(Math.abs(Math.abs(now - face) - 44) < 1, `${t}: ${now} ${face}`); } last = p; }
    assert.equal(last, 1); assert.ok(moved > 20, String(moved));
  }
  const press = pressOf(crush(), box, 100, 3); assert.equal(carried(press, { from: { x: 450, y: 150 }, to: { x: 350, y: 150 }, w: 100 }, 6), 1); assert.equal(carried(press, { from: { x: 350, y: 150 }, to: { x: 350, y: 150 }, w: 100 }, 1), 1);
});
