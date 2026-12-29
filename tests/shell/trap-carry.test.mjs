import test from "node:test";
import assert from "node:assert/strict";
import { createTrapCarry } from "../../scripts/shell/trap-carry.mjs";

// A token's animation, by Foundry's own rules: its time goes on by itself, easing says how far along that is, and the token keeps the duration it
// was begun with (reached, it is at its end whatever else is said).
const stand = () => {
  const anims = new Map(); let p = 0; const carry = createTrapCarry({ animationOf: (id) => anims.get(id) ?? null, progress: () => p });
  const put = (id = "a", duration = 3000) => { const a = { time: 0, duration, easing: undefined, share: 0, over: false, frame(ms) { if (a.over) return; a.time += ms; const pt = a.time >= a.duration ? 1 : a.time / a.duration; a.share = a.easing ? a.easing(pt) : pt; if (a.time >= duration) { a.share = 1; a.over = true; anims.delete(id); } } }; anims.set(id, a); return a; };
  return { anims, carry, put, at: (v) => { p = v; } };
};
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);

test("the token stands where the wall says, however much time goes by between frames, and however short its own move is", () => {
  for (const duration of [3000, 250]) for (const ms of [16, 100, 900]) { const s = stand(), a = s.put("a", duration); s.carry.start("a", {}); for (let i = 0; i <= 40; i++) { s.at(i / 50); s.carry.tick(); a.frame(ms); near(a.share, i / 50); assert.equal(a.over, false); } }
});
test("it never goes back, ends as the wall has it there, and is let go", () => { const s = stand(), a = s.put(); s.carry.start("a", {}); s.at(0.5); s.carry.tick(); a.frame(16); s.at(0.48); s.carry.tick(); a.frame(16); near(a.share, 0.5); s.at(1); s.carry.tick(); a.frame(16); assert.ok(a.over); assert.equal(a.share, 1); assert.equal(s.carry.busy, false); });
test("put back halfway, it walks the rest at once, without a jump, and does not hang", () => {
  const s = stand(), a = s.put(); s.carry.start("a", {}); s.at(0.5); s.carry.tick(); a.frame(16); s.at(null); s.carry.tick(); assert.equal(s.carry.busy, false); let last = a.share, n = 0; while (!a.over && n++ < 60) { a.frame(16); assert.ok(a.share >= last && (a.over || a.share - last < 0.05)); last = a.share; } assert.ok(n > 15 && n < 30, String(n));
});
test("moved by someone else, it is left to that; with no animation at all it is given up", () => {
  const s = stand(); s.put(); s.carry.start("a", {}); s.at(0.3); s.carry.tick(); const other = s.put(); s.carry.tick(); assert.deepEqual([other.time, other.easing], [0, undefined]); assert.equal(s.carry.busy, false);
  s.anims.clear(); s.carry.start("b", {}); for (let i = 0; i < 40; i++) s.carry.tick(); assert.equal(s.carry.busy, false);
});
test("a trap that is not drawn on this screen leaves the token to Foundry", () => { const s = stand(), a = s.put(); s.at(null); s.carry.start("a", {}); s.carry.tick(); assert.deepEqual([a.time, a.easing], [0, undefined]); assert.equal(s.carry.busy, false); });
