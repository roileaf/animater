import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { TRAP_SOUNDS, trapSound } from "../../../scripts/engines/traps/trap-sounds.mjs";
import { TRAP_KINDS, FORMS, trapDefaults } from "../../../scripts/engines/traps/trap-model.mjs";
import { bundledSounds } from "../../../scripts/engines/media/bundled-sounds.mjs";

const root = new URL("../../../", import.meta.url), disk = (file) => new URL(file.replace("modules/animater/", ""), root);
// (A rune has its burst's own; the GM's picture has the GM's sound.)
const SILENT = ["rune", "own"];
test("every look has a sound that ships and is in the media library", () => {
  const known = new Set(bundledSounds().map((s) => s.file));
  for (const { id } of TRAP_KINDS) for (const [form] of FORMS[id] ?? [[""]]) {
    const heard = [0, 0.5, 0.999].map((r) => trapSound({ ...trapDefaults(id), form }, () => r)); if (SILENT.includes(id)) { assert.deepEqual(heard, [null, null, null]); continue; }
    for (const h of heard) { assert.ok(h, `${id} ${form}`); assert.ok(existsSync(disk(h.file)), h.file); assert.ok(known.has(h.file), h.file); assert.ok(h.wait >= 0 && h.wait < (id === "tar" ? 4 : 1)); for (const one of h.also) { assert.ok(existsSync(disk(one.file)), one.file); assert.ok(known.has(one.file), one.file); } }
  }
});
test("the GM's own file is used instead, and none is silence", () => {
  assert.equal(trapSound({ ...trapDefaults("pit"), sound: "file", soundFile: "worlds/x/a.ogg" }).file, "worlds/x/a.ogg"); assert.equal(trapSound({ ...trapDefaults("pit"), sound: "file", soundFile: "" }), null); assert.equal(trapSound({ ...trapDefaults("pit"), sound: "none" }), null);
});
test("a hammer is heard when it lands, sooner on a fast one", () => {
  const one = trapSound(trapDefaults("hammer")).wait, two = trapSound({ ...trapDefaults("hammer"), speed: 2 }).wait; assert.ok(one > 0.2); assert.ok(Math.abs(two - one / 2) < 1e-9);
});
test("every file of the folder is credited", () => {
  const credits = readFileSync(disk("assets/sounds/traps/License.txt"), "utf8"); for (const s of bundledSounds().filter((q) => q.file.includes("/sounds/traps/"))) { assert.equal(s.category, "Traps"); assert.ok(credits.includes(s.file.split("/").pop()), s.file); }
  assert.ok(Object.values(TRAP_SOUNDS).flat().length);
});
test("a boulder is heard for as long as it rolls, and lands at both ends of its way", () => {
  const one = trapSound(trapDefaults("roll"), () => 0, 4), fast = trapSound({ ...trapDefaults("roll"), speed: 2 }, () => 0, 4); assert.equal(one.until, 4 - one.wait); assert.equal(fast.until, one.until / 2); assert.ok(one.also.some((a) => Math.abs(a.wait - 4) < 0.2)); assert.ok(one.also.some((a) => a.wait < 1)); assert.equal(trapSound(trapDefaults("pit")).until, null);
});
test("walls grind until they meet, however long the GM has them take, and then meet", () => {
  for (const closes of [1, 3, 20]) for (const speed of [1, 2]) { const s = trapSound({ ...trapDefaults("crush"), closes, speed }, () => 0), grinds = [s, ...s.also.filter((a) => a.file.includes("walls-grind"))]; assert.ok(Math.abs(Math.max(...grinds.map((g) => g.wait + g.until)) - closes) < 0.01, String(closes)); grinds.slice(1).forEach((g, i) => assert.ok(g.wait - grinds[i].wait < 6.2, "no silence between")); assert.ok(s.also.some((a) => a.file.includes("thud") && Math.abs(a.wait - closes) < 0.01)); }
});
test("tar bubbles until its spark, whenever that is, and then it burns", () => { const of = (form) => trapSound({ ...trapDefaults("tar"), form }, () => 0), soon = of("soon"), later = of("later"); assert.ok(later.wait > soon.wait + 1); for (const s of [soon, later]) { const [bubbles] = s.also; assert.equal(bubbles.wait, 0); assert.ok(bubbles.until >= s.wait); } });
test("a statue sounds of what it breathes", () => { const of = (form) => trapSound({ ...trapDefaults("statue"), form }, () => 0).file; assert.equal(new Set(["fire", "frost", "poison"].map(of)).size, 3); });
test("rats falling and a pit of them each have their own recordings", () => {
  const heard = (trap, of) => new Set([0, 0.34, 0.5, 0.67, 0.99].map((v) => of(trapSound({ ...trapDefaults(trap.kind), ...trap }, () => v)).split("/").at(-1))), names = (...n) => new Set(n.map((q) => `${q}.ogg`));
  assert.deepEqual(heard({ kind: "falls", form: "rats" }, (s) => s.file), names("rats-claws", "rats-squeaky")); assert.deepEqual(heard({ kind: "pit", bottom: "rats" }, (s) => s.also[0].file), names("rats-claws", "rats-deep", "rats-squeaky"));
});
test("a boulder on a very long way is heard to its end, without a silence", () => {
  for (const speed of [0.5, 1, 2]) { const s = trapSound({ ...trapDefaults("roll"), speed }, () => 0, 30), rumbles = [s, ...s.also.filter((a) => a.file.includes("boulder-roll"))]; rumbles.slice(1).forEach((r, i) => assert.ok(r.wait - rumbles[i].wait < 11.9)); for (const r of rumbles) assert.ok(Math.abs(r.wait + r.until - 30 / speed) < 0.01); assert.ok(30 / speed - rumbles.at(-1).wait < 12); }
});
test("a long roll and slow walls keep to the recording they began with", () => {
  for (const v of [0, 0.99]) { const files = (s, like) => new Set([s, ...s.also].map((a) => a.file).filter((f) => f.includes(like))); assert.equal(files(trapSound(trapDefaults("roll"), () => v, 40), "boulder-roll").size, 1); assert.equal(files(trapSound({ ...trapDefaults("crush"), closes: 20 }, () => v), "walls-grind").size, 1); }
});
test("a GM hears every trap sound from the selected token, and all of them with none selected", async () => {
  const { readFileSync } = await import("node:fs"), main = readFileSync(new URL("../../../scripts/main.mjs", import.meta.url), "utf8"), plays = [...main.matchAll(/playUnder\("trap", at, \{[^}]*\}/g)].map((m) => m[0]);
  assert.equal(plays.length, 3); for (const p of plays) assert.ok(p.includes("gmAlways: trapHeardByAll(), beside: true"), p);
  const body = /const trapHeardByAll = (.+);\r?\n/.exec(main)[1], heard = (listeners) => new Function("canvas", `return (${body})();`)({ sounds: { getListenerPositions: () => listeners } });
  assert.equal(heard([{ x: 0, y: 0 }]), false); assert.equal(heard([]), true);
});
test("a trap's volume holds for a GM too: Foundry plays at full what a listener stands exactly on", async () => {
  const { readFileSync } = await import("node:fs"), main = readFileSync(new URL("../../../scripts/main.mjs", import.meta.url), "utf8"), body = /const playUnder = ([\s\S]+?\r?\n\});/.exec(main)[1], asked = [];
  const canvas = { ready: true, dimensions: { distance: 5 }, sounds: { playAtPosition: async (file, at, reach, options) => { asked.push([at, options]); return null; } } };
  const play = new Function("canvas", "game", "soundsOn", "undergroundSound", "Hooks", "soundPlace", `return ${body};`)(canvas, { audio: {} }, () => true, () => null, { callAll() {} }, (p) => p);
  await play("trap", { x: 100, y: 50 }, { file: "a.ogg", volume: 0.4, gmAlways: true, beside: true }); await play("cave", { x: 100, y: 50 }, { file: "a.ogg", gmAlways: true });
  assert.equal(asked[0][1].volume, 0.4); assert.notEqual(asked[0][1].sourceData.x, asked[0][0].x); assert.ok(Math.abs(asked[0][1].sourceData.x - 100) <= 1); assert.equal(asked[1][1].sourceData, undefined);
});
