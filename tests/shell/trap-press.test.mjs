import test from "node:test";
import assert from "node:assert/strict";
import { createTrapPress } from "../../scripts/shell/trap-press.mjs";

const stand = ({ trap = {}, acting = true, arrived = () => true, table = true, fail = false } = {}) => {
  let clock = 0; const timers = [], moves = [];
  const token = (id, x, y, over = {}) => { const src = { x, y, width: 1, height: 1 }; return { id, _source: src, width: 1, height: 1, ...over }; };
  const tokens = [token("a", 400, 100), token("b", 300, 200), token("away", 900, 900)], scene = { id: "s", grid: { size: 100 }, tokens, regions: [] };
  const region = { id: "r", uuid: "s.r", parent: scene, flags: { animater: { trap: { kind: "crush", closes: 4, when: "step", ...trap } } } }; scene.regions = [region];
  const press = createTrapPress({ id: "animater", actingGM: () => acting, tableOn: () => table, placeOf: () => ({ box: { x: 200, y: 100, w: 300, h: 300 } }), arrived, now: () => clock,
    move: async (doc, to) => { moves.push({ id: doc.id, at: clock, ...to }); if (fail) throw new Error("no"); doc._source.x = to.x; doc._source.y = to.y; },
    later: (fn, ms) => { timers.push({ fn, due: clock + ms }); return timers.length; }, cancel: (n) => { if (timers[n - 1]) timers[n - 1].off = true; } });
  const isIn = (r, t) => t._source.x < 600, state = (is, n) => { region.flags.animater.trapState = { is, n, token: "a" }; };
  const run = async (ms) => { const end = clock + ms; for (;;) { const t = timers.filter((q) => !q.off && !q.ran && q.due <= end).sort((p, q) => p.due - q.due)[0]; if (!t) break; clock = t.due; t.ran = true; t.fn(); await null; await null; } clock = end; };
  return { press, region, tokens, moves, state, run, isIn, go: (n = 1) => { state("sprung", n); press.match(region, { off: true, isIn }); } };
};

test("whoever the wall reaches is moved once, there and in time; the one in the middle and the one outside stay", async () => {
  const s = stand(); s.go(); await s.run(6000); assert.deepEqual(s.moves.map((m) => m.id), ["a"]); const [m] = s.moves; assert.deepEqual([m.x, m.y], [300, 100]); assert.ok(Math.abs(m.at + m.ms - 4000) < 150, `${m.at} ${m.ms}`);
});
test("it waits as the trap does, and for whoever set it off to be seen there", async () => {
  let here = false; const s = stand({ trap: { wait: 2 }, arrived: () => here }); s.go(); await s.run(900); here = true; await s.run(9000); assert.ok(s.moves[0].at > 2900 && s.moves[0].at < 4500, String(s.moves[0].at));
});
test("one that walks in while they close is pushed too", async () => {
  const s = stand(); s.go(); await s.run(2500); s.tokens[2]._source.x = 200; s.tokens[2]._source.y = 300; await s.run(3000); assert.deepEqual(s.moves.map((m) => m.id), ["a", "away"]); assert.deepEqual([s.moves[1].x, s.moves[1].y], [300, 300]);
});
test("reset, disarmed or gone, it stops at once", async () => {
  for (const stop of [(s) => { s.state("armed", 1); s.press.match(s.region, { isIn: s.isIn }); }, (s) => s.press.drop(s.region)]) { const s = stand(); s.go(); await s.run(50); stop(s); s.moves.length = 0; await s.run(6000); assert.equal(s.moves.length, 0); }
});
test("only crushing walls, only as they go off, only on the acting GM's screen, and not with traps off", async () => {
  for (const over of [{ trap: { kind: "spikes" } }, { acting: false }, { table: false }, { trap: { when: "always" } }]) { const s = stand(over); s.go(); await s.run(6000); assert.equal(s.moves.length, 0, JSON.stringify(over)); }
  const s = stand(); s.state("sprung", 1); s.press.match(s.region, { isIn: s.isIn }); await s.run(6000); assert.equal(s.moves.length, 0);
});
test("a locked creature stays; one that will not move is not asked for ever", async () => {
  const s = stand(); s.tokens[0].locked = true; s.go(); await s.run(6000); assert.equal(s.moves.length, 0);
  const f = stand({ fail: true }); f.go(); await f.run(6000); assert.ok(f.moves.length >= 1 && f.moves.length <= 3);
});
