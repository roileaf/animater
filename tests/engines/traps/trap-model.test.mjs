import test from "node:test";
import assert from "node:assert/strict";
import { TRAP_KINDS, FORMS, trapUpdate, trapDefaults, cleanTrap, trapToSave, trapStateOf, nextState } from "../../../scripts/engines/traps/trap-model.mjs";

test("a trap keeps only what differs from its look's defaults", () => {
  assert.deepEqual(trapToSave({ ...trapDefaults("net"), amount: 3 }), { kind: "net", amount: 3 });
  assert.deepEqual(cleanTrap({ kind: "net", amount: 3 }), { ...trapDefaults("net"), amount: 3 });
  for (const { id } of TRAP_KINDS) assert.deepEqual(cleanTrap(trapToSave(trapDefaults(id))), trapDefaults(id));
});
test("bad saved values fall back, an unknown kind is no trap", () => {
  const t = cleanTrap({ kind: "spikes", metal: "cheese", speed: 99, wait: -4, from: { x: "a" }, amount: "many", energy: "cheese" });
  assert.equal(t.metal, "steel"); assert.equal(t.speed, 2); assert.equal(t.wait, 0); assert.equal(t.from, null);
  assert.equal(t.amount, 2); assert.equal(t.energy, "fire");
  assert.deepEqual(cleanTrap({ kind: "darts", from: { x: 10, y: 20, z: 3 } }).from, { x: 10, y: 20 });
  for (const bad of [{ kind: "dragon" }, undefined, null, "pit", {}, { kind: "constructor" }]) assert.equal(cleanTrap(bad), null);
});
test("a look with shapes keeps one of its own, and any other look has none", () => {
  assert.equal(cleanTrap({ kind: "hammer", form: "fist" }).form, "fist"); assert.equal(cleanTrap({ kind: "hammer", form: "plant" }).form, "hammer"); assert.equal(cleanTrap({ kind: "spikes", form: "fist" }).form, "");
  assert.deepEqual(trapToSave(cleanTrap({ kind: "jaws", form: "plant" })), { kind: "jaws", form: "plant" }); assert.deepEqual(trapUpdate({ kind: "jaws", form: "plant" }, trapDefaults("jaws")), { kind: "jaws", form: "iron" });
  for (const k of TRAP_KINDS) assert.equal(k.uses.includes("form"), k.id in FORMS, k.id);
});
test("setting off counts up; a spent or disarmed trap does nothing", () => {
  const armed = trapStateOf({}), stays = trapDefaults("pit"), once = { ...stays, after: "once" };
  assert.deepEqual(armed, { is: "armed", n: 0, token: null });
  assert.deepEqual(nextState(armed, "setOff", stays, "t1"), { is: "sprung", n: 1, token: "t1" });
  assert.equal(nextState({ is: "sprung", n: 1, token: "t1" }, "setOff", stays, "t2"), null);
  assert.equal(nextState({ is: "off", n: 1, token: null }, "setOff", stays, "t2"), null);
  assert.equal(nextState({ is: "sprung", n: 1, token: "t1" }, "reset", stays).is, "armed");
  assert.equal(nextState({ is: "sprung", n: 1, token: "t1" }, "reset", stays).n, 1);
  assert.equal(nextState(armed, "disarm", stays).is, "off");
  assert.equal(nextState({ is: "off", n: 1, token: null }, "arm", stays).is, "armed");
  assert.equal(nextState(armed, "setOff", once, "t1").is, "spent");
  assert.equal(nextState({ is: "spent", n: 1, token: "t1" }, "setOff", once, "t2"), null);
  assert.equal(nextState({ is: "spent", n: 1, token: "t1" }, "reset", once).is, "armed");
  assert.equal(nextState(armed, "reset", stays), null);
});
test("a broken saved state reads as armed", () => {
  assert.deepEqual(trapStateOf({ trapState: { is: "melted", n: "x", token: 5 } }), { is: "armed", n: 0, token: null });
  assert.deepEqual(trapStateOf(undefined), { is: "armed", n: 0, token: null });
});
test("a turn, how long it is heard and the traps it sets off are kept within bounds, and an old trap has none of them", () => {
  const old = cleanTrap({ kind: "blade" }); assert.deepEqual([old.turn, old.heard, old.heardFor, old.sets], [0, "always", 5, []]);
  const t = cleanTrap({ kind: "blade", turn: 999, heard: "loud", heardFor: 0, sets: ["a", "a", 7, "", null, ..."bcdefghijk"] }); assert.equal(t.turn, 360); assert.equal(t.heard, "always"); assert.equal(t.heardFor, 1); assert.deepEqual(t.sets, [..."abcdefgh"]);
  assert.deepEqual(trapToSave({ ...old, turn: 90, heard: "for", heardFor: 12, sets: ["a"] }), { kind: "blade", turn: 90, heard: "for", heardFor: 12, sets: ["a"] }); assert.deepEqual(cleanTrap({ kind: "blade", sets: { 0: "a" } }).sets, []);
});
