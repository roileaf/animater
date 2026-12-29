import test from "node:test";
import assert from "node:assert/strict";
import { createTrapLoops } from "../../../scripts/engines/traps/trap-loops.mjs";
import { trapDefaults } from "../../../scripts/engines/traps/trap-model.mjs";

const settle = () => new Promise((r) => setImmediate(r));
const stand = (seconds = 2.3) => {
  let now = 0, timers = [], hears = true; const played = [], stopped = [];
  const loops = createTrapLoops({ play: async (trap, file) => { if (!hears) return null; const n = played.push({ at: now, file }); return { seconds, stop: (fade) => stopped.push([n, fade]) }; }, now: () => now, later: (fn, s) => { const t = { fn, at: now + s }; timers.push(t); return t; }, cancel: (t) => { timers = timers.filter((q) => q !== t); } });
  const run = async (s) => { const end = now + s; await settle(); for (;;) { const t = timers.filter((q) => q.at <= end).sort((a, b) => a.at - b.at)[0]; if (!t) break; timers = timers.filter((q) => q !== t); now = t.at; t.fn(); await settle(); } now = end; };
  return { loops, played, stopped, run, waiting: () => timers.length, deaf: (v) => { hears = !v; } };
};
test("each playing begins before the last has faded, with no gap", async () => {
  const s = stand(); s.loops.hum("a", trapDefaults("jet")); await s.run(10); assert.ok(s.played.length >= 5);
  s.played.slice(1).forEach((p, i) => { const gap = p.at - s.played[i].at; assert.ok(gap > 1 && gap < 2.3, String(gap)); });
});
test("a blade is heard in time with its swing, faster on a fast one", async () => {
  const gap = async (speed) => { const s = stand(0.5); s.loops.hum("a", { ...trapDefaults("blade"), speed }); await s.run(20); return (s.played.at(-1).at - s.played[0].at) / (s.played.length - 1); };
  assert.ok(Math.abs(await gap(1) - 2 * Math.PI / 5) < 1e-6); assert.ok(Math.abs(await gap(2) - Math.PI / 5) < 1e-6);
});
test("hushed, it fades and nothing more is played, even one still loading", async () => {
  const s = stand(); s.loops.hum("a", trapDefaults("gas")); await s.run(1); s.loops.hush("a"); assert.equal(s.stopped.length, 1); assert.ok(s.stopped[0][1] > 0); await s.run(20); assert.equal(s.played.length, 1); assert.equal(s.waiting(), 0);
  s.loops.hum("b", trapDefaults("gas")); s.loops.hush("b"); await s.run(5); assert.equal(s.played.length, 2); assert.equal(s.stopped.length, 2);
});
test("out of earshot it tries again, so it is heard on coming near", async () => { const s = stand(); s.deaf(true); s.loops.hum("a", trapDefaults("flood")); await s.run(6); assert.equal(s.played.length, 0); s.deaf(false); await s.run(3); assert.ok(s.played.length >= 1); });
test("no sound means none, and the GM's own file repeats end to end", async () => {
  const s = stand(); s.loops.hum("a", { ...trapDefaults("jet"), sound: "none" }); await s.run(5); assert.equal(s.played.length, 0); assert.equal(s.waiting(), 0);
  const own = stand(4); own.loops.hum("a", { ...trapDefaults("jet"), sound: "file", soundFile: "x.ogg" }); await own.run(9); assert.deepEqual([...new Set(own.played.map((p) => p.file))], ["x.ogg"]); assert.ok(own.played[1].at > 3.5 && own.played[1].at <= 4);
});
test("one that begins late is first heard then, with what comes before it; a screen that sees it later hears it at once and nothing before", async () => {
  const s = stand(); s.loops.hum("a", trapDefaults("tar")); await s.run(1); assert.equal(s.played.length, 1); assert.ok(/tar-bubbles/.test(s.played[0].file)); await s.run(5); assert.ok(s.played[1].at > 1.5); assert.ok(!/tar-bubbles/.test(s.played[1].file)); assert.equal(s.played.filter((p) => /tar-bubbles/.test(p.file)).length, 1);
  const late = stand(); late.loops.hum("a", trapDefaults("tar"), null, true); await late.run(1); assert.equal(late.played.length, 1); assert.ok(!/tar-bubbles/.test(late.played[0].file));
  const gone = stand(); gone.loops.hum("a", trapDefaults("tar")); await gone.run(0.5); gone.loops.hush("a"); await gone.run(9); assert.equal(gone.played.length, 1); assert.equal(gone.waiting(), 0);
});
test("a pillar, saws and a statue's breath go on being heard", async () => { for (const kind of ["pillar", "saws", "statue"]) { const s = stand(3); s.loops.hum("a", trapDefaults(kind)); await s.run(12); assert.ok(s.played.length >= 4, kind); } });
