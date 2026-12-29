import test from "node:test";
import assert from "node:assert/strict";
import { createHazardPlay } from "../../scripts/shell/hazard-play.mjs";
import { trapDefaults } from "../../scripts/engines/traps/trap-model.mjs";

const token = (id, x, y, more = {}) => ({ id, x, y, w: 100, h: 100, document: { id, hidden: false, level: "l", ...more } });
const stand = ({ gm = true, on = true, screen = true, targets = [token("t", 500, 0)], home = token("h", 0, 0), bound = [], yields = false, waits = null, level = "l" } = {}) => {
  const played = [], sent = [], recipes = [], timers = [];
  const hazards = createHazardPlay({ id: "animater", isGM: () => gm, senderIsGM: (id) => id === "gm", tableOn: () => on, screenOn: () => on && screen, sceneId: () => "s", levelId: () => level, engine: { playOnce: (o) => played.push(o) },
    lookFor: ({ item }) => (item.name === "Odd" ? null : { ...trapDefaults(item.name === "Pitfall" ? "pit" : "darts") }), homeOf: () => home, targetsOf: () => targets, areasOf: (doc) => doc.areas ?? [], boundTo: (item) => bound.includes(item.name), yields: () => yields,
    settled: () => waits, pointInPolygon: (p, a) => p.x >= a[0] && p.x < a[2] && p.y >= a[1] && p.y < a[5], emit: (m) => sent.push(JSON.parse(JSON.stringify(m))), playRecipe: (...a) => recipes.push(a), later: (fn, ms) => { timers.push(ms); fn(); } });
  return { hazards, played, sent, recipes, timers };
};
const item = (name, type = "action", more = {}) => ({ name, type, uuid: `Actor.a.Item.${name}`, actor: { type: "hazard", name: "Trap" }, flags: {}, system: { description: { value: "" } }, ...more });
const ev = (type, it, more = {}) => ({ type, item: it, actor: it.actor, ...more });

test("a strike plays once, not again for its damage", () => {
  const s = stand(), dart = item("Dart", "melee");
  assert.equal(s.hazards.hazard(ev("attack", dart)), true); assert.equal(s.hazards.hazard(ev("damage", dart)), true, "nor does anything else play for its damage");
  assert.equal(s.played.length, 1); assert.equal(s.sent.length, 1); assert.deepEqual(s.played[0].box, { x: 500, y: 0, w: 100, h: 100 });
  assert.deepEqual(s.played[0].from, { x: 50, y: 50 }, "from the hazard's own token"); assert.equal(s.played[0].inside(550, 50), true); assert.equal(s.played[0].inside(450, 50), false);
});
test("a recipe bound to the item wins; a general weapon recipe does not", () => {
  const s = stand({ bound: ["Dart"] }); assert.equal(s.hazards.hazard(ev("attack", item("Dart", "melee"))), false); assert.equal(s.played.length, 0);
  assert.equal(stand().hazards.hazard(ev("attack", item("Dart", "melee"))), true);
});
test("an action with a template waits for it and plays there", () => {
  const s = stand(), gas = item("Cloud", "action", { system: { description: { value: "<p>A @Template[cone|distance:30] of it.</p>" } } });
  assert.equal(s.hazards.hazard(ev("use", gas)), true); assert.equal(s.played.length, 0);
  assert.equal(s.hazards.hazard(ev("template", gas, { template: { areas: [[100, 100, 400, 100, 400, 300, 100, 300]] } })), true);
  assert.deepEqual(s.played[0].box, { x: 100, y: 100, w: 300, h: 200 });
  const pit = item("Pitfall"); s.hazards.hazard(ev("use", pit)); s.hazards.hazard(ev("template", pit, { template: { areas: [[0, 0, 100, 0, 100, 100, 0, 100]] } })); assert.equal(s.played.length, 2, "one that played at once does not play again for an area");
});
test("the GM's own choice wins, and None is silent", () => {
  const s = stand(), own = item("Dart", "melee", { flags: { animater: { hazardLook: { kind: "gas", colour: "red" } } } });
  s.hazards.hazard(ev("attack", own)); assert.equal(s.played[0].trap.kind, "gas"); assert.equal(s.played[0].trap.colour, "red"); assert.equal(s.played[0].trap.speed, 1, "made whole");
  assert.equal(s.hazards.hazard(ev("attack", item("Dart", "melee", { flags: { animater: { hazardLook: { kind: "none" } } } }))), true); assert.equal(s.played.length, 1);
  assert.equal(s.hazards.hazard(ev("use", item("Odd"))), false, "no look: whatever would have played, plays");
});
test("a trap of the GM's own keeps neither where it stood nor that it always ran", () => {
  const s = stand(); s.hazards.hazard(ev("attack", item("Dart", "melee", { flags: { animater: { hazardLook: { kind: "jet", when: "always", from: { x: 9000, y: 9000 } } } } })));
  assert.equal(s.played[0].trap.from, null); assert.equal(s.played[0].trap.when, "step");
});
test("a hidden hazard plays for GMs only", () => {
  const s = stand({ home: token("h", 0, 0, { hidden: true }) }); s.hazards.hazard(ev("attack", item("Dart", "melee"))); assert.equal(s.sent[0].gmOnly, true);
  const player = stand({ gm: false }); player.hazards.heard(s.sent[0], "gm"); assert.equal(player.played.length, 0);
  const other = stand(); other.hazards.heard(s.sent[0], "gm"); assert.equal(other.played.length, 1);
});
test("a message from a player, or for another scene, is ignored", () => {
  const s = stand(); s.hazards.hazard(ev("attack", item("Dart", "melee"))); const m = s.sent[0];
  const hear = (message, sender = "gm", more = {}) => { const p = stand({ gm: false, ...more }); p.hazards.heard(message, sender); return p.played.length; };
  assert.equal(hear(m), 1); assert.equal(hear(m, "pia"), 0); assert.equal(hear({ ...m, sceneId: "other" }), 0); assert.equal(hear(m, "gm", { level: "cellar" }), 0); assert.equal(hear(m, "gm", { screen: false }), 0);
  assert.equal(hear({ ...m, trap: { kind: "nonsense" } }), 0); assert.equal(hear({ ...m, box: { x: "a" } }), 0); assert.equal(hear({ ...m, areas: "no" }), 0);
});
test("with nobody targeted it plays on the hazard's own squares, and with several on each", () => {
  const s = stand({ targets: [] }); s.hazards.hazard(ev("use", item("Pitfall"))); assert.deepEqual(s.played[0].box, { x: 0, y: 0, w: 100, h: 100 }); assert.equal(s.played[0].from, null, "it does not shoot itself");
  const many = stand({ targets: [token("a", 0, 0), token("b", 900, 0)] }); many.hazards.hazard(ev("use", item("Pitfall"))); assert.deepEqual(many.played.map((p) => p.box.x), [0, 900]);
  const nowhere = stand({ targets: [], home: null }); assert.equal(nowhere.hazards.hazard(ev("use", item("Pitfall"))), false);
});
test("it leaves alone what is not its own: another creature, a hidden roll, Automated Animations, a player, the switch off", () => {
  const dart = item("Dart", "melee");
  assert.equal(stand().hazards.hazard(ev("attack", { ...dart, actor: { type: "npc" } })), false); assert.equal(stand().hazards.hazard({ skipped: "a hidden roll" }), false); assert.equal(stand().hazards.hazard(null), false);
  assert.equal(stand({ yields: true }).hazards.hazard(ev("attack", dart)), false); assert.equal(stand({ gm: false }).hazards.hazard(ev("attack", dart)), false); assert.equal(stand({ on: false }).hazards.hazard(ev("attack", dart)), false);
});
test("it waits for the dice, and its own recipe plays with it", async () => {
  let land; const s = stand({ waits: new Promise((r) => { land = r; }) });
  assert.equal(s.hazards.hazard(ev("attack", item("Dart", "melee", { flags: { animater: { hazardLook: { kind: "darts", recipe: "r1", wait: 2 } } } }))), true); assert.equal(s.played.length, 0);
  land(); await new Promise((r) => setImmediate(r)); assert.equal(s.played.length, 1); assert.deepEqual(s.recipes[0][0], "r1"); assert.deepEqual(s.timers, [2000]); assert.equal(s.recipes[0][1].source.id, "h"); assert.equal(s.recipes[0][1].targets[0].id, "t");
});
test("a strike at a hidden creature tells players nothing of where it is", () => {
  const s = stand({ targets: [token("t", 500, 0), token("x", 900, 0, { hidden: true })] }); s.hazards.hazard(ev("attack", item("Dart", "melee", { flags: { animater: { hazardLook: { kind: "darts", recipe: "r1" } } } })));
  assert.deepEqual(s.sent.map((m) => [m.box.x, m.gmOnly === true]), [[500, false], [900, true]]); assert.deepEqual(s.recipes[0][1].targets.map((t) => t.id), ["t"]); assert.equal(s.recipes[0][1].gmOnly, false);
});
test("a hazard with no token still says where its recipe plays", () => {
  const s = stand({ home: null }); s.hazards.hazard(ev("attack", item("Dart", "melee", { flags: { animater: { hazardLook: { kind: "darts", recipe: "r1" } } } }))); assert.deepEqual(s.recipes[0][1].at, { x: 550, y: 50 }); assert.equal(s.recipes[0][1].source, null);
});
test("what falls from a sheet's strike comes at once: the dice have already said it hit", () => {
  const s = stand(), own = item("Chandelier", "melee", { flags: { animater: { hazardLook: { kind: "falls", form: "chandelier" } } } }); s.hazards.hazard(ev("attack", own));
  assert.equal(s.played[0].trap.form, "chandelier"); assert.equal(s.played[0].trap.wait, 0); assert.equal(s.sent[0].trap.wait, 0);
});
