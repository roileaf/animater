import test from "node:test";
import assert from "node:assert/strict";
import { createTraps } from "../../../scripts/engines/traps/traps.mjs";
import { trapDefaults } from "../../../scripts/engines/traps/trap-model.mjs";

const mesh = () => ({ scale: { x: 1, y: 1 }, tint: 0xffffff, destroyed: false });
const region = (id, trap, state = {}, more = {}) => ({ id, trap: { ...trapDefaults(trap.kind ?? "spikes"), ...trap }, state: { is: "armed", n: 0, token: null, ...state }, areas: [], box: { x: 0, y: 0, w: 200, h: 200 }, inside: (x, y) => x >= 0 && x < 200 && y >= 0 && y < 200, from: null, ...more });
const stand = (over = {}) => {
  const log = [], tokens = [], looks = [];
  const engine = createTraps({ layers: () => ({}), grid: () => 100, tokens: () => tokens, ready: () => true, blast: (...a) => log.push(["blast", ...a]), react: (touch, t, on) => log.push(["react", touch, t.id, on]),
    sound: (trap) => log.push(["sound", trap.kind]), shake: () => log.push(["shake"]), reducedMotion: () => false, warn: (e) => log.push(["warn", e.message]),
    build: ({ kind, blast }) => { const l = { kind, hit: 0.1, touch: { pit: "fall", gas: "choke", spikes: "jolt", rocks: "crush" }[kind] ?? "jolt", again: 0, lasts: kind === "gas" ? 7 : Infinity, settles: 2, shake: kind === "rocks" ? 1 : 0, sets: [], gone: false, set(t, back) { l.sets.push([t, back]); if (kind === "rune" && t > 0.85 && !l.fired) { l.fired = true; blast(1, 2, 3, "fire"); } }, destroy() { l.gone = true; } }; looks.push(l); return l; }, ...over });
  const run = (s) => { for (let i = 0; i < Math.round(s * 20); i++) engine.tick(0.05); };
  return { engine, log, tokens, looks, run, last: (i = 0) => looks[i].sets.at(-1), said: (what) => log.filter((l) => l[0] === what) };
};

test("play waits for the creature to be seen inside, two seconds at most", () => {
  const s = stand(), t = { id: "a", x: -300, y: 50, w: 100, mesh: mesh() }; s.tokens.push(t);
  s.engine.sync([region("r", { kind: "spikes" })]); s.engine.sync([region("r", { kind: "spikes" }, { is: "sprung", n: 1, token: "a" })]);
  s.run(1); assert.equal(s.said("sound").length, 0); t.x = 50; s.run(0.2); assert.equal(s.said("sound").length, 1); assert.ok(s.last()[0] > 0);
  const late = stand(); late.tokens.push({ id: "a", x: -300, y: 50, w: 100, mesh: mesh() });
  late.engine.sync([region("r", { kind: "spikes" })]); late.engine.sync([region("r", { kind: "spikes" }, { is: "sprung", n: 1, token: "a" })]);
  late.run(1.8); assert.equal(late.said("sound").length, 0); late.run(0.4); assert.equal(late.said("sound").length, 1);
});
test("a trap waits as long as it was told to first", () => {
  const s = stand(); s.engine.sync([region("r", { wait: 1 })]); s.engine.sync([region("r", { wait: 1 }, { is: "sprung", n: 1 })]);
  s.run(0.8); assert.equal(s.said("sound").length, 0); s.run(0.4); assert.equal(s.said("sound").length, 1);
});
test("a trap first seen sprung is drawn settled: no sound, no blast, no shake", () => {
  for (const kind of ["rune", "rocks", "pit"]) { const s = stand(); s.engine.sync([region("r", { kind }, { is: "sprung", n: 4, token: "a" })]); s.run(1); assert.ok(s.last()[0] >= 2, kind); assert.deepEqual(s.log.filter((l) => l[0] !== "react"), []); }
});
test("a trap changed after it has gone off and settled is drawn again, at its end", () => {
  for (const [kind, change] of [["pit", { bottom: "bare" }], ["spikes", { metal: "bone" }], ["rocks", { amount: 3 }]]) {
    const s = stand(), on = (more) => region("r", { kind, ...more }, { is: "sprung", n: 1 });
    s.engine.sync([region("r", { kind })]); s.engine.sync([on({})]); s.run(5); s.engine.sync([on(change)]); s.run(1);
    assert.equal(s.looks.length, 2, kind); assert.equal(s.looks[0].gone, true, kind); assert.ok(s.last(1)?.[0] >= 2, kind); assert.equal(s.said("sound").length, 1, kind);
  }
});
test("the same n synced twice plays once, the next n again", () => {
  const s = stand(), on = (n) => region("r", { kind: "spikes" }, { is: "sprung", n });
  s.engine.sync([region("r", { kind: "spikes" })]); s.engine.sync([on(1)]); s.run(0.5); s.engine.sync([on(1)]); s.run(0.5); assert.equal(s.said("sound").length, 1);
  s.engine.sync([region("r", { kind: "spikes" }, { is: "armed", n: 1 })]); s.run(1.5); assert.equal(s.engine.busy, false); s.engine.sync([on(2)]); s.run(0.3); assert.equal(s.said("sound").length, 2);
});
test("who stands in it is struck once it reaches them; who stands outside is not", () => {
  const s = stand(); s.tokens.push({ id: "in", x: 50, y: 50, w: 100, mesh: mesh() }, { id: "out", x: 500, y: 50, w: 100, mesh: mesh() });
  s.engine.sync([region("r", { kind: "spikes" })]); s.engine.sync([region("r", { kind: "spikes" }, { is: "sprung", n: 1 })]); s.run(1);
  assert.deepEqual(s.said("react"), [["react", "jolt", "in", true]]);
});
test("gas takes who walks into it later, and lets go who walks out", () => {
  const s = stand(), t = { id: "a", x: 500, y: 50, w: 100, mesh: mesh() }; s.tokens.push(t);
  s.engine.sync([region("r", { kind: "gas" })]); s.engine.sync([region("r", { kind: "gas" }, { is: "sprung", n: 1 })]); s.run(1); assert.equal(s.said("react").length, 0);
  t.x = 50; s.run(0.2); t.x = 500; s.run(0.2); assert.deepEqual(s.said("react"), [["react", "choke", "a", true], ["react", "choke", "a", false]]);
});
test("the pit puts a creature's picture back on reset, on leaving, and on clear", () => {
  for (const how of ["reset", "leave", "clear"]) {
    const s = stand(), t = { id: "a", x: 50, y: 50, w: 100, mesh: mesh() }; t.mesh.scale.x = -1.5; t.mesh.tint = 0xffeedd; s.tokens.push(t);
    s.engine.sync([region("r", { kind: "pit" })]); s.engine.sync([region("r", { kind: "pit" }, { is: "sprung", n: 1 })]); s.run(2);
    assert.ok(Math.abs(t.mesh.scale.x + 1.5 * 0.54) < 1e-6); assert.notEqual(t.mesh.tint, 0xffeedd); assert.equal(s.engine.holds("a"), true);
    if (how === "reset") { s.engine.sync([region("r", { kind: "pit" }, { is: "armed", n: 1 })]); s.run(2); } else if (how === "leave") { t.x = 500; s.run(0.2); } else s.engine.clear();
    assert.deepEqual([t.mesh.scale.x, t.mesh.scale.y, t.mesh.tint], [-1.5, 1, 0xffeedd], how); assert.equal(s.engine.holds("a"), false);
  }
});
test("Foundry drawing the creature again in the pit never shrinks it twice", () => {
  const s = stand(), t = { id: "a", x: 50, y: 50, w: 100, mesh: mesh() }; s.tokens.push(t);
  s.engine.sync([region("r", { kind: "pit" })]); s.engine.sync([region("r", { kind: "pit" }, { is: "sprung", n: 1 })]); s.run(2);
  t.mesh.scale.x = 2; t.mesh.scale.y = 2; s.run(0.2); assert.ok(Math.abs(t.mesh.scale.x - 1.08) < 1e-6); s.engine.clear(); assert.equal(t.mesh.scale.x, 2);
});
test("a creature deleted in the pit raises nothing", () => {
  const s = stand(), t = { id: "a", x: 50, y: 50, w: 100, mesh: mesh() }; s.tokens.push(t);
  s.engine.sync([region("r", { kind: "pit" })]); s.engine.sync([region("r", { kind: "pit" }, { is: "sprung", n: 1 })]); s.run(1);
  t.mesh.destroyed = true; t.mesh.scale = null; s.tokens.length = 0; s.run(0.5); s.engine.clear(); assert.equal(s.said("warn").length, 0);
});
test("a look that throws stops alone and warns once", () => {
  const s = stand({ build: ({ kind }) => ({ hit: 0.1, touch: "jolt", settles: 2, lasts: Infinity, set(t) { if (kind === "net") throw new Error("torn"); s.seen = t; }, destroy() {} }) });
  s.engine.sync([region("r", { kind: "net" }), region("q", { kind: "spikes" })]); s.engine.sync([region("r", { kind: "net" }, { is: "sprung", n: 1 }), region("q", { kind: "spikes" }, { is: "sprung", n: 1 })]);
  s.run(1); assert.deepEqual(s.said("warn"), [["warn", "torn"]]); assert.ok(s.seen > 0.5);
});
test("reduced motion never shakes, nor does a trap told not to", () => {
  const play = (over, trap = {}) => { const s = stand(over); s.engine.sync([region("r", { kind: "rocks", ...trap })]); s.engine.sync([region("r", { kind: "rocks", ...trap }, { is: "sprung", n: 1 })]); s.run(1); return s.said("shake").length; };
  assert.equal(play({}), 1); assert.equal(play({ reducedMotion: () => true }), 0); assert.equal(play({}, { shake: false }), 0);
});
test("busy is false with no traps, and with only armed ones, and nothing is built for them", () => {
  const s = stand(); assert.equal(s.engine.busy, false); s.engine.sync([region("r", { kind: "gas" })]); s.run(0.5); assert.equal(s.engine.busy, false); assert.equal(s.looks.length, 0);
});
test("an always-on trap runs without being set off, until disarmed", () => {
  const s = stand(); s.engine.sync([region("r", { kind: "gas", when: "always" })]); s.run(1); assert.ok(s.last()[0] > 0.5);
  s.engine.sync([region("r", { kind: "gas", when: "always" }, { is: "off" })]); s.run(1.5); assert.equal(s.engine.busy, false); assert.equal(s.looks[0].gone, true);
});
test("a hazard sheet's trap plays once where it is told and takes itself away", () => {
  const s = stand(); s.tokens.push({ id: "a", x: 50, y: 50, w: 100, mesh: mesh() });
  s.engine.playOnce({ trap: { ...trapDefaults("spikes"), rest: 1 }, box: { x: 0, y: 0, w: 200, h: 200 }, inside: () => true }); s.run(0.5); assert.equal(s.said("react").length, 1);
  s.run(6); assert.equal(s.engine.busy, false); assert.equal(s.looks[0].gone, true);
});
test("a trap taken off its region goes at once, and its creatures are let go", () => {
  const s = stand(), t = { id: "a", x: 50, y: 50, w: 100, mesh: mesh() }; s.tokens.push(t);
  s.engine.sync([region("r", { kind: "pit" }, { is: "sprung", n: 1 })]); s.run(1); assert.ok(t.mesh.scale.x < 1); s.engine.sync([]); assert.equal(t.mesh.scale.x, 1); assert.equal(s.looks[0].gone, true);
});
test("a big creature is caught by any of the squares it stands on", () => {
  const s = stand(); s.tokens.push({ id: "big", x: 250, y: 100, w: 200, mesh: mesh(), cells: [{ x: 150, y: 50 }, { x: 250, y: 50 }] });
  s.engine.sync([region("r", { kind: "spikes" })]); s.engine.sync([region("r", { kind: "spikes" }, { is: "sprung", n: 1, token: "big" })]); s.run(0.5);
  assert.deepEqual(s.said("react"), [["react", "jolt", "big", true]]);
});

test("a creature down a pit is left alone while a motion has it, and is whole again once both are over", () => {
  let moving = false; const let_go = [], s = stand({ moving: () => moving, before: (id) => let_go.push(id) }), t = { id: "a", x: 50, y: 50, w: 100, mesh: mesh() }; s.tokens.push(t);
  s.engine.sync([region("r", { kind: "pit" })]); s.engine.sync([region("r", { kind: "pit" }, { is: "sprung", n: 1 })]); s.run(2);
  const deep = t.mesh.scale.y; assert.ok(Math.abs(deep - 0.54) < 1e-6); assert.deepEqual(let_go, ["a"]); assert.equal(s.engine.holds("a"), true);
  // A hit stretches it from where it is, frame after frame, and puts it back as it found it.
  moving = true; for (let i = 0; i < 20; i++) { t.mesh.scale.y = deep * (1 + i / 40); s.run(0.05); assert.equal(t.mesh.scale.y, deep * (1 + i / 40)); }
  // Climbing out meanwhile waits for the hit to end.
  t.x = 500; s.run(0.2); t.mesh.scale.y = deep; moving = false; s.run(0.2); assert.equal(t.mesh.scale.y, 1); assert.equal(t.mesh.scale.x, 1); assert.equal(t.mesh.tint, 0xffffff); assert.equal(s.engine.holds("a"), false);
});
test("a creature sinks only as far, and as slowly, as the look says", () => {
  const sunk = (more) => { const s = stand({ build: () => ({ hit: 0.1, touch: "fall", again: 0, lasts: Infinity, settles: 2, shake: 0, set() {}, destroy() {}, ...more }) }), t = { id: "a", x: 50, y: 50, w: 100, mesh: mesh() }; s.tokens.push(t);
    s.engine.sync([region("r", { kind: "quicksand" })]); s.engine.sync([region("r", { kind: "quicksand" }, { is: "sprung", n: 1 })]); s.run(0.8); const soon = t.mesh.scale.x; s.run(3); return [soon, t.mesh.scale.x]; };
  const [soon, end] = sunk({ deep: 0.8, takes: 2 }), [pitSoon, pitEnd] = sunk({}); assert.ok(Math.abs(end - 0.8) < 1e-6); assert.ok(soon > 0.9); assert.ok(pitEnd < 0.8 && pitSoon < soon);
});
test("a look is told when it is a hazard's one action, not a trap of the map", () => {
  const told = [], s = stand({ build: (o) => { told.push(o.single); return { hit: 0.1, lasts: 1, settles: 1, set() {}, destroy() {} }; } });
  s.engine.sync([region("r", {})]); s.engine.sync([region("r", {}, { is: "sprung", n: 1 })]); s.run(0.2);
  s.engine.playOnce({ trap: trapDefaults("jet"), box: { x: 0, y: 0, w: 200, h: 200 } }); s.run(0.2); assert.deepEqual(told, [false, true]);
});
test("a trap that keeps going is heard for as long as it does; the rest once", () => {
  const heard = [], hums = { hum: (id, trap) => heard.push(["on", id, trap.kind]), hush: (id) => heard.push(["off", id]) };
  const s = stand(hums), at = (is, n, trap) => s.engine.sync([region("r", trap, { is, n })]), jet = { kind: "jet" };
  at("armed", 0, jet); at("sprung", 1, jet); s.run(3); assert.deepEqual(heard, [["on", "r", "jet"]]); assert.equal(s.said("sound").length, 0); at("armed", 1, jet); assert.deepEqual(heard.at(-1), ["off", "r"]); s.run(2); assert.equal(heard.length, 2);
  const seen = stand(hums); heard.length = 0; seen.engine.sync([region("r", jet, { is: "sprung", n: 4 })]); seen.run(0.2); assert.equal(heard.length, 1, "after a reload too"); seen.engine.clear(); assert.deepEqual(heard.at(-1), ["off", "r"]);
  const always = stand(hums); heard.length = 0; always.engine.sync([region("r", { kind: "gas", when: "always" })]); always.run(0.2); assert.equal(heard.length, 1);
  for (const trap of [{ kind: "rocks" }, { kind: "spikes" }, { kind: "freeze" }]) { const o = stand(hums); heard.length = 0; o.engine.sync([region("r", trap)]); o.engine.sync([region("r", trap, { is: "sprung", n: 1 })]); o.run(0.5); assert.equal(heard.length, 0); assert.equal(o.said("sound").length, 1); }
  const one = stand(hums); heard.length = 0; one.engine.playOnce({ trap: trapDefaults("jet"), box: { x: 0, y: 0, w: 200, h: 200 } }); one.run(0.5); assert.equal(heard.length, 1, "a hazard's own strike for as long as it is seen"); assert.equal(one.said("sound").length, 0);
});
test("snakes out of view are not worked out; an open pit of them still takes who walks in", () => {
  const far = { view: () => ({ x: 9000, y: 9000, w: 500, h: 500 }) };
  for (const trap of [{ kind: "falls", form: "snakes" }, { kind: "pit", bottom: "snakes" }]) { const s = stand(far); s.engine.sync([region("r", trap)]); s.engine.sync([region("r", trap, { is: "sprung", n: 1 })]); s.run(1); assert.equal(s.looks[0].sets.length, 0, trap.kind); }
  const spikes = stand(far); spikes.engine.sync([region("r", {})]); spikes.engine.sync([region("r", {}, { is: "sprung", n: 1 })]); spikes.run(1); assert.ok(spikes.looks[0].sets.length > 0);
});
test("a look is told who set it off, and one on the map is got ready once", () => {
  let who = null; const ready = [], s = stand({ prepare: (t) => ready.push(t.kind), build: (o) => { who = o.who; return { hit: 0.1, lasts: 1, settles: 1, set() {}, destroy() {} }; } }); s.tokens.push({ id: "a", x: 50, y: 50, w: 100, mesh: mesh() });
  s.engine.sync([region("r", { kind: "splash" })]); s.engine.sync([region("r", { kind: "splash" })]); assert.deepEqual(ready, ["splash"]); s.engine.sync([region("r", { kind: "splash" }, { is: "sprung", n: 1, token: "a" })]); s.run(0.2); assert.equal(who().id, "a"); s.tokens.length = 0; assert.equal(who(), null);
});

// ---- How long one that keeps going is heard
const heard = (trap, first = {}) => { const said = [], s = stand({ hum: (id) => said.push("hum"), hush: () => said.push("hush"), sound: () => said.push("once"), build: ({ kind }) => ({ kind, hit: 0.1, touch: "jolt", again: 0, lasts: Infinity, settles: Infinity, shake: 0, set() {}, destroy() {} }) }); s.engine.sync([region("r", trap, first)]); return { ...s, said, off: () => s.engine.sync([region("r", trap, { is: "sprung", n: 1 })]) }; };
test("heard once, a trap that keeps going plays its sound a single time", () => { for (const kind of ["blade", "jet", "gas", "arcs", "haunt", "flood", "swarm", "quicksand", "shriek"]) { const s = heard({ kind, heard: "once" }); s.off(); s.run(20); assert.deepEqual(s.said, ["once"], kind); assert.equal(s.engine.busy, true, `${kind} keeps going`); } });
test("heard for some seconds, it falls silent then and keeps going", () => {
  const s = heard({ kind: "blade", heard: "for", heardFor: 5 }); s.off(); s.run(4.8); assert.deepEqual(s.said, ["hum"]); s.run(0.5); assert.deepEqual(s.said, ["hum", "hush"]); s.run(10); assert.deepEqual(s.said, ["hum", "hush"]); assert.equal(s.engine.busy, true);
  s.engine.sync([region("r", { kind: "blade", heard: "for", heardFor: 5 }, { is: "armed", n: 1 })]); s.run(2); s.engine.sync([region("r", { kind: "blade", heard: "for", heardFor: 5 }, { is: "sprung", n: 2 })]); s.run(1); assert.equal(s.said.at(-1), "hum", "the next time it is heard again");
});
test("the seconds are real ones, whatever its speed, and begin when it goes off", () => { const s = heard({ kind: "blade", heard: "for", heardFor: 4, speed: 2, wait: 2 }); s.off(); s.run(5.5); assert.deepEqual(s.said, ["hum"]); s.run(1); assert.deepEqual(s.said, ["hum", "hush"]); });
test("one that went off before this screen saw it is silent, unless it is heard all the time", () => { for (const [how, want] of [["once", []], ["for", []], ["always", ["hum"]]]) { const s = heard({ kind: "blade", heard: how, heardFor: 60, speed: 2 }, { is: "sprung", n: 1 }); s.run(2); assert.deepEqual(s.said, want, how); } });
test("one that is always on is heard so as the scene opens", () => { for (const [how, want] of [["once", ["once"]], ["for", ["hum", "hush"]], ["always", ["hum"]]]) { const s = heard({ kind: "gas", when: "always", heard: how, heardFor: 3 }); s.run(5); assert.deepEqual(s.said, want, how); } });
test("one that does not stay is heard only until it is still, whatever was once chosen for one that does", () => {
  const got = []; for (const how of ["always", "once", "for"]) { const s = stand({ hum: (...a) => got.push(a[4]), sound: () => got.push("once"), build: () => ({ hit: 0.1, touch: "jolt", again: 0, lasts: 8, settles: 12, shake: 0, set() {}, destroy() {} }) }), trap = { kind: "saws", after: "once", heard: how, heardFor: 1, speed: 2 }; s.engine.sync([region("r", trap)]); s.engine.sync([region("r", trap, { is: "sprung", n: 1 })]); s.run(3); }
  assert.equal(got.length, 3); assert.ok(got.every((n) => n > 3.8 && n <= 4), String(got));
});
// ---- Whom it tells of, for the rolls it asks for
const ROLLS = { system: "pf2e", asks: "save" };
const told = (trap, first, over = {}) => { const list = [], s = stand({ caught: (region, token) => list.push(`${region}:${token}`), build: () => ({ hit: 0.1, touch: trap.kind === "jet" ? "burn" : "jolt", again: trap.kind === "blade" ? 1 : 0, lasts: Infinity, settles: trap.kind === "spikes" ? 2 : Infinity, shake: 0, set() {}, destroy() {} }), ...over }); s.tokens.push({ id: "a", x: 50, y: 50, w: 100, mesh: mesh() }); s.engine.sync([region("r", { rolls: ROLLS, ...trap }, first)]); return { ...s, list, off: (n = 1, is = "sprung") => s.engine.sync([region("r", { rolls: ROLLS, ...trap }, { is, n })]) }; };
test("whoever a trap catches is told of once, and again when it walks back in", () => {
  const s = told({ kind: "jet" }); s.off(); s.run(6); assert.deepEqual(s.list, ["r:a"]); s.tokens[0].x = 5000; s.run(0.5); s.tokens[0].x = 50; s.run(1); assert.deepEqual(s.list, ["r:a", "r:a"]);
  const blade = told({ kind: "blade" }); blade.off(); blade.run(12); assert.equal(blade.list.length, 1, "not at every swing");
  const again = told({ kind: "spikes" }); again.off(); again.run(1); again.off(1, "armed"); again.run(2); again.off(2); again.run(1); assert.equal(again.list.length, 2, "each time it goes off");
});
test("who already stood in one as the scene opened is not told of; one who walks in later is", () => {
  for (const [trap, first] of [[{ kind: "jet", when: "always" }, undefined], [{ kind: "jet" }, { is: "sprung", n: 3 }]]) { const s = told(trap, first); s.run(3); assert.deepEqual(s.list, []); s.tokens.push({ id: "b", x: 60, y: 60, w: 100, mesh: mesh() }); s.run(1); assert.deepEqual(s.list, ["r:b"]); }
});
test("a trap that asks for nothing, and a hazard's own strike, tell of nobody", () => {
  const s = told({ kind: "spikes", rolls: null }); s.off(); s.run(1); assert.deepEqual(s.list, []);
  const one = told({ kind: "spikes" }); one.engine.playOnce({ trap: { ...trapDefaults("spikes"), rolls: ROLLS }, box: { x: 0, y: 0, w: 200, h: 200 } }); one.run(1); assert.deepEqual(one.list, []);
});
test("a statue is on the map while its trap waits, all through it, and after; other traps are not", () => {
  const s = stand(), on = (state, more = {}) => s.engine.sync([region("r", { kind: "statue", after: "reset", ...more }, state)]), there = () => s.looks.filter((l) => !l.gone).length;
  on({}); assert.equal(s.engine.busy, true); s.run(0.1); assert.equal(there(), 1); assert.equal(s.engine.busy, false, "it takes no work to stand"); assert.ok(s.last()[0] < 0); assert.equal(s.log.length, 0);
  on({ is: "sprung", n: 1 }); s.run(0.05); assert.equal(there(), 1); assert.equal(s.looks.length, 1, "the same one breathes"); s.run(1); on({ is: "armed", n: 1 }); for (let i = 0; i < 40; i++) { s.engine.tick(0.05); assert.equal(there(), 1); }
  on({ is: "off", n: 1 }); s.run(0.2); assert.equal(there(), 1); on({ is: "off", n: 1 }, { figure: false }); s.run(0.2); assert.equal(there(), 0); s.engine.sync([]); assert.equal(there(), 0);
  const p = stand(); p.engine.sync([region("r", { kind: "pit" })]); p.run(0.2); assert.equal(p.looks.length, 0);
});
test("a statue that waits a moment first is not gone meanwhile", () => { const s = stand(); s.engine.sync([region("r", { kind: "statue", wait: 1 })]); s.run(0.1); s.engine.sync([region("r", { kind: "statue", wait: 1 }, { is: "sprung", n: 1 })]); s.run(0.5); assert.equal(s.looks.filter((l) => !l.gone).length, 1); });
test("a trap has one voice, the same each time and on every screen, and another trap its own", () => {
  const voices = (id, kind = "rocks") => { const heard = [], s = stand({ sound: (_t, _at, _l, voice) => heard.push(voice), hum: (_id, _t, _at, _late, _ends, voice) => heard.push(voice) }); for (let n = 1; n < 4; n++) { s.engine.sync([region(id, { kind }, { is: "armed", n: n - 1 })]); s.run(1); s.engine.sync([region(id, { kind }, { is: "sprung", n })]); s.run(1); } return heard; };
  for (const kind of ["rocks", "jet"]) { const a = voices("abc", kind); assert.equal(a.length, 3); assert.equal(new Set(a).size, 1); assert.deepEqual(voices("abc", kind), a); assert.ok(a[0] >= 0 && a[0] < 1); }
  const many = Array.from({ length: 40 }, (_, i) => voices(`region${i}`)[0]); assert.ok(many.some((v) => v < 1 / 3) && many.some((v) => v > 2 / 3) && new Set(many).size > 30);
  const strikes = []; const h = stand({ sound: (_t, _at, _l, voice) => strikes.push(voice) }); for (let i = 0; i < 3; i++) { h.engine.playOnce({ trap: trapDefaults("rocks"), box: { x: 0, y: 0, w: 100, h: 100 } }); h.run(1); } assert.equal(strikes.length, 3); assert.equal(new Set(strikes).size, 1);
});
test("a trap of snakes that stays set off is quiet once they have slithered away, and heard on while they stay", () => {
  for (const [leaves, most] of [[true, 7], [false, Infinity]]) { const got = [], s = stand({ hum: (...a) => got.push(a[4]), build: () => ({ hit: 0.1, touch: "jolt", again: 0, lasts: leaves ? 6.6 : Infinity, settles: Infinity, shake: 0, set() {}, destroy() {} }) }), trap = { kind: "falls", form: "snakes", leaves, wait: 0, after: "stays" }; s.engine.sync([region("r", trap)]); s.engine.sync([region("r", trap, { is: "sprung", n: 1 })]); s.run(1); assert.equal(got.length, 1); assert.ok(got[0] > 5 && got[0] <= most); assert.equal(Number.isFinite(got[0]), leaves); }
});
