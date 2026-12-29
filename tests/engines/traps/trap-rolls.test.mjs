import test from "node:test";
import assert from "node:assert/strict";
import { TRAP_KINDS, cleanTrap, trapToSave, trapUpdate } from "../../../scripts/engines/traps/trap-model.mjs";
import { ROLL_SYSTEMS, rollSystem, rollsStart, cleanRolls, rollsFor, rollsSummary, goodDice, asksOf, sayOf } from "../../../scripts/engines/traps/trap-rolls.mjs";

test("dice are read as a GM writes them", () => {
  for (const d of ["2d6", "3d8+4", "d4", "1d6 + 2d4 - 1", "12"]) assert.equal(goodDice(d), true, d);
  for (const d of ["", "2d", "fire", "2d6[fire]", "2d6+", "@level", "2d6;x", null, "9".repeat(80)]) assert.equal(goodDice(d), false, String(d));
});
test("every look starts, in every system, from a save, damage and dice that system has", () => {
  for (const [id, sys] of Object.entries(ROLL_SYSTEMS)) for (const { id: kind } of TRAP_KINDS) {
    const r = rollsStart({ kind }, id); assert.equal(r.asks, "none"); assert.deepEqual(cleanRolls(r), r, `${id} ${kind}`);
    if (sys.kinds) assert.ok(sys.kinds.some(([k]) => k === r.kind), `${id} ${kind} ${r.kind}`);
    if (sys.types) assert.ok(sys.types.some(([k]) => k === r.type), `${id} ${kind} ${r.type}`);
    assert.ok(sayOf(kind).length > 5, kind); assert.match(sayOf("falls", "snakes"), /Snakes/); assert.equal(sayOf("falls", "log"), sayOf("falls"));
  }
});
test("a look's own save and damage", () => {
  const of = (trap, id) => { const r = rollsStart(trap, id); return [r.kind, r.type]; };
  assert.deepEqual(of({ kind: "jet" }, "pf2e"), ["reflex", "fire"]); assert.deepEqual(of({ kind: "gas" }, "dnd5e"), ["con", "poison"]); assert.deepEqual(of({ kind: "arcs" }, "dnd5e"), ["dex", "lightning"]); assert.deepEqual(of({ kind: "arcs" }, "pf2e"), ["reflex", "electricity"]);
  assert.deepEqual(of({ kind: "roll" }, "daggerheart"), ["agility", "physical"]); assert.deepEqual(of({ kind: "jet" }, "daggerheart"), ["agility", "magical"]); assert.deepEqual(of({ kind: "roll" }, "draw-steel"), ["agility", ""]);
  assert.deepEqual(of({ kind: "statue", form: "frost" }, "pf2e"), ["reflex", "cold"]); assert.deepEqual(of({ kind: "statue", form: "fire" }, "crucible"), ["reflex", "fire"]);
});
test("a system without buttons of its own rolls damage only, and SF2e is PF2e's", () => { assert.equal(rollSystem("sf2e"), rollSystem("pf2e")); assert.deepEqual(asksOf("somewhere").map(([v]) => v), ["none", "damage"]); assert.deepEqual(asksOf("crucible").map(([v]) => v), ["none", "both"]); assert.deepEqual(asksOf("pf2e").map(([v]) => v), ["none", "save", "damage", "both"]); });
test("what is saved is kept with its trap; one without rolls saves nothing of them", () => {
  assert.equal(cleanTrap({ kind: "jet" }).rolls, null); assert.ok(!("rolls" in trapToSave({ kind: "jet" })));
  const rolls = { system: "pf2e", asks: "both", kind: "reflex", dc: 18, dice: "2d6", type: "fire", half: true, show: "all" };
  assert.deepEqual(cleanTrap({ kind: "jet", rolls }).rolls, rolls); assert.deepEqual(trapToSave({ kind: "jet", rolls }).rolls, rolls); assert.equal(trapUpdate({ kind: "jet", rolls }, { kind: "jet" }).rolls, null);
});
test("nonsense is put right", () => {
  const r = cleanRolls({ system: "pf2e", asks: "all of it", kind: "dodge", dc: 9000, dice: 7, type: "<b>", half: "yes", show: "me" });
  assert.deepEqual(r, { system: "pf2e", asks: "none", kind: "reflex", dc: 60, dice: "2d6", type: "bludgeoning", half: true, show: "all" }); assert.equal(cleanRolls("x"), null); assert.equal(cleanRolls(null), null);
});
test("only what is complete, and set for this system, asks for anything", () => {
  const trap = (rolls) => cleanTrap({ kind: "jet", rolls: { ...rollsStart({ kind: "jet" }, "pf2e"), ...rolls } });
  assert.equal(rollsFor(trap({}), "pf2e"), null); assert.equal(rollsFor(trap({ asks: "save" }), "pf2e").dc, 18); assert.equal(rollsFor(trap({ asks: "damage", dice: "2d" }), "pf2e"), null); assert.equal(rollsFor(trap({ asks: "save", dice: "2d" }), "pf2e").asks, "save");
  assert.equal(rollsFor(trap({ asks: "both", dice: "2d" }), "pf2e").asks, "save", "the save is still asked for");
  assert.equal(rollsFor(trap({ asks: "both" }), "dnd5e"), null, "made in another system"); assert.ok(rollsFor(trap({ asks: "both" }), "sf2e"));
});
test("the heading says what it asks for", () => {
  const say = (id, over) => rollsSummary({ kind: "jet", rolls: { ...rollsStart({ kind: "jet" }, id), ...over } }, id);
  assert.equal(say("pf2e", {}), "none"); assert.equal(say("pf2e", { asks: "both" }), "Reflex 18 · 2d6 fire"); assert.equal(say("dnd5e", { asks: "save" }), "Dexterity 13"); assert.equal(say("draw-steel", { asks: "save" }), "Agility medium"); assert.equal(say("crucible", { asks: "both" }), "danger 3 · Reflex · fire"); assert.equal(say("x", { asks: "damage" }), "2d6");
});
test("what players may know of a save is the system's own setting", async () => {
  const { playersSee } = await import("../../../scripts/engines/traps/trap-rolls.mjs"), none = () => { throw new Error("no such setting"); };
  assert.deepEqual(playersSee("daggerheart", () => ({ hideObserverPermissionInChat: true })), { dc: false, result: false }); assert.deepEqual(playersSee("daggerheart", () => ({ hideObserverPermissionInChat: false })), { dc: false, result: true });
  assert.deepEqual(playersSee("dnd5e", () => "player", false), { dc: false, result: false }); for (const s of ["pf2e", "dnd5e", "daggerheart", "draw-steel", "crucible", "other"]) assert.deepEqual(playersSee(s, none, true), { dc: false, result: true });
});
