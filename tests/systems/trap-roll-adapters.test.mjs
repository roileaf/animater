import test from "node:test";
import assert from "node:assert/strict";
import { trapRoller } from "../../scripts/systems/trap-roll-adapters.mjs";
globalThis.Hooks ??= { on: () => 0, off() {} };
const rolls = (over = {}) => ({ system: "pf2e", asks: "both", kind: "reflex", dc: 18, dice: "2d6", type: "fire", half: true, show: "all", ...over });

test("PF2e: the creature's own save is rolled against the DC, and its degree is told", async () => {
  let asked = null; const actor = { saves: { reflex: { roll: async (o) => { asked = o; const roll = { total: 25 }; await o.callback(roll, "success"); return roll; } } } }, r = trapRoller("pf2e", {}), token = {};
  assert.equal(r.can(actor, rolls()), true); assert.equal(r.can({ saves: {} }, rolls()), false); assert.equal(r.can({ type: "vehicle" }, rolls()), false);
  assert.deepEqual(await r.save({ actor, token, rolls: rolls(), name: "Flame jet" }), { total: 25, label: "Success", good: true });
  assert.equal(asked.dc.value, 18); assert.equal(asked.token, token); assert.deepEqual(asked.extraRollOptions, ["damaging-effect"]); assert.ok(!("damaging" in asked), "a strike's own buttons are not wanted"); assert.ok(!("skipDialog" in asked)); assert.ok(!("messageMode" in asked));
  await r.save({ actor, token, rolls: rolls(), name: "x", fast: true, secret: true }); assert.equal(asked.skipDialog, true); assert.equal(asked.messageMode, "gm");
  actor.saves.reflex.roll = async () => null; assert.equal(await r.save({ actor, rolls: rolls(), name: "x" }), null, "a dialog closed is no result");
});
test("PF2e: damage is one message of the system's own, with its type over the whole of it", async () => {
  let made = null; class DamageRoll { constructor(f) { this.f = f; } async toMessage(data) { made = { f: this.f, data }; } }
  await trapRoller("pf2e", { CONFIG: { Dice: { rolls: [DamageRoll] } }, gms: () => ["gm"] }).damage({ rolls: rolls({ dice: "2d6+4", show: "gm" }), name: "Flame jet" });
  assert.equal(made.f, "(2d6+4)[fire]"); assert.ok(made.data.flavor.includes("Flame jet")); assert.ok(made.data.flavor.includes("basic Reflex save")); assert.deepEqual(made.data.whisper, ["gm"]);
});
test("D&D 5e: a saving throw against the DC, and its damage message", async () => {
  let asked = null, made = null; const actor = { system: { abilities: { dex: {} } }, rollSavingThrow: async (...a) => { asked = a; return [{ total: 9 }]; } };
  const r = trapRoller("dnd5e", { CONFIG: { Dice: { DamageRoll: { build: async (...a) => { made = a; return [{}]; } } } }, gms: () => ["gm"] }), mine = rolls({ kind: "dex", dc: 13 });
  assert.equal(r.can(actor, mine), true); assert.equal(r.can({ type: "group", system: {} }, mine), false);
  assert.deepEqual(await r.save({ actor, rolls: mine, name: "x", fast: true }), { total: 9, label: "Failure", good: false }); assert.deepEqual([asked[0].ability, asked[0].target, asked[1].configure], ["dex", 13, false]);
  await r.save({ actor, rolls: mine, name: "x", secret: true }); assert.equal(asked[2].rollMode, "gm"); await r.damage({ rolls: { ...mine, show: "gm" }, name: "x" }); assert.equal(made[2].rollMode, "gm");
  await r.damage({ rolls: mine, name: "Flame jet" }); assert.deepEqual(made[0].rolls[0], { parts: ["2d6"], options: { type: "fire", types: ["fire"] } }); assert.equal(made[2].data.type, "damage"); assert.ok(made[2].data.flavor.includes("Half on a success"));
});
test("Daggerheart: a reaction roll, which costs and gives nothing; an adversary's has no trait", async () => {
  let asked = null; const actor = { type: "character", diceRoll: async (c) => { asked = c; return { evaluated: { total: 12, isCritical: true } }; } }, mine = rolls({ kind: "agility", dc: 14 }), r = trapRoller("daggerheart", {});
  assert.deepEqual(await r.save({ actor, rolls: mine, name: "x", fast: true }), { total: 12, label: "Critical success", good: true });
  assert.deepEqual([asked.actionType, asked.roll.trait, asked.roll.difficulty, asked.skips.resources, asked.dialog.configure], ["reaction", "agility", 14, true, false]);
  await r.save({ actor: { ...actor, type: "adversary" }, rolls: mine, name: "x" }); assert.equal(asked.roll.trait, null); assert.equal(r.can({ type: "environment", diceRoll() {} }, mine), false);
});
test("Draw Steel: a test of its own difficulty, told by its tier", async () => {
  for (const [level, tier, good] of [["easy", 1, true], ["medium", 1, false], ["medium", 2, true], ["hard", 2, false], ["hard", 3, true]]) {
    let asked = null; const actor = { system: { characteristics: { agility: {} } }, rollCharacteristic: async (...a) => { asked = a; return { rolls: [{ total: 14, tier }] }; } };
    assert.deepEqual(await trapRoller("draw-steel", {}).save({ actor, rolls: rolls({ kind: "agility", dc: level }), name: "x" }), { total: 14, label: `Tier ${tier}`, good }); assert.deepEqual([asked[0], asked[1].difficulty], ["agility", level]);
  }
});
test("Crucible: the hazard rolls once against everyone caught", async () => {
  let asked = null; const r = trapRoller("crucible", { crucible: { api: { dice: { HazardDialog: { prompt: async (o) => { asked = o; return {}; } } } } } }), actors = [{}, {}];
  assert.equal(await r.hazard({ actors, rolls: rolls({ dc: 3 }), name: "Flame jet" }), true); assert.deepEqual([asked.danger, asked.defenseType, asked.damageType, asked.targets, asked.name], [3, "reflex", "fire", actors, "Flame jet"]);
});
test("any other system: plain dice", async () => { let made = null; class Roll { constructor(f) { this.f = f; } async toMessage(d) { made = [this.f, d]; } } const r = trapRoller("wfrp4e", { Roll }); assert.equal(r.can({}, rolls()), false); await r.damage({ rolls: rolls({ type: "" }), name: "Pit" }); assert.equal(made[0], "2d6"); });
test("a hidden creature's test is whispered where the system takes no word of it, and nothing after it is", async () => {
  const on = new Map(); let n = 0; const Hooks = { on: (_h, f) => { on.set(++n, f); return n; }, off: (_h, i) => on.delete(i) }, post = (rolls, actor = "gob") => { const m = { rolls, speaker: { actor }, whisper: [], updateSource(o) { Object.assign(this, o); } }; for (const f of on.values()) f(m); return m; };
  let made = null, other = null; const actor = { id: "gob", name: "Goblin", system: { characteristics: { agility: {} } }, rollCharacteristic: async () => { other = post([{}], "kyra"); return (made = post([{ total: 14, tier: 2 }])); } }, r = trapRoller("draw-steel", { Hooks, gms: () => ["gm"] }), mine = rolls({ system: "draw-steel", kind: "agility", dc: "easy" });
  await r.save({ actor, rolls: mine, name: "x", secret: true }); assert.deepEqual(made.whisper, ["gm"]); assert.deepEqual(other.whisper, [], "nor what another posts meanwhile"); assert.equal(on.size, 0); await r.save({ actor, rolls: mine, name: "x" }); assert.deepEqual(made.whisper, []);
  actor.rollCharacteristic = async () => { throw new Error("no"); }; await assert.rejects(r.save({ actor, rolls: mine, name: "x", secret: true })); assert.equal(on.size, 0);
});
test("Daggerheart: a roll is planned by the system itself, and its damage is asked for without a dialog", async () => {
  let planned = null, made = null; class Plan { constructor(d) { Object.assign(this, d); this.dialog = {}; } static async build(d, o) { planned = [d, o]; return new Plan(d); } }
  const game = { system: { api: { models: { actions: { MoveContext: Plan } } } } }, CONFIG = { Dice: { daggerheart: { DamageRoll: { build: async (c) => { made = c; } } } } }, r = trapRoller("daggerheart", { game, CONFIG }), mine = rolls({ system: "daggerheart", kind: "agility", dc: 14, type: "magical", dice: "2d8+3" });
  await r.damage({ rolls: mine, name: "Flame jet" }); assert.ok(made instanceof Plan); assert.equal(made.dialog.configure, false); assert.deepEqual([made.damageFormula.formula, made.damageFormula.damageTypes, made.damageFormula.applyTo, planned[1].actor], ["2d8+3", ["magical"], "hitPoints", null]);
  let rolled = null; const actor = { type: "character", diceRoll: async (c) => { rolled = c; return { evaluated: { total: 20 } }; } }; await r.save({ actor, rolls: mine, name: "x" }); assert.ok(rolled instanceof Plan); assert.equal(rolled.dialog.configure, undefined); assert.equal(planned[1].actor, actor);
});
test("Draw Steel: the dialog says who is tested and by what", async () => {
  let asked = null; const system = { characteristics: { agility: {} }, async rollCharacteristic(...a) { assert.equal(this, system); asked = a; return { rolls: [{ total: 14, tier: 2 }] }; } }, actor = { id: "gob", name: "Goblin", system, rollCharacteristic: () => assert.fail("the actor's own passes no title on") };
  await trapRoller("draw-steel", { gms: () => ["gm"] }).save({ actor, token: { name: "Goblin scout" }, rolls: rolls({ system: "draw-steel", kind: "agility", dc: "easy" }), name: "Flame jet" });
  assert.equal(asked[1].difficulty, "easy"); assert.match(asked[2].window.title, /^Goblin scout: Flame jet, .* test$/);
});
test("Draw Steel: the tier is the system's own, which it gives as text and as a number", async () => {
  const of = async (tier, dc) => { const system = { characteristics: { agility: {} }, rollCharacteristic: async () => ({ rolls: [{ total: 14, tier: `tier${tier}`, product: tier }] }) }; return trapRoller("draw-steel", { gms: () => ["gm"] }).save({ actor: { id: "a", name: "A", system }, rolls: rolls({ system: "draw-steel", kind: "agility", dc }), name: "x" }); };
  const two = await of(2, "medium"), three = await of(3, "hard"), short = await of(2, "hard");
  assert.deepEqual([two.label, two.good, three.label, three.good, short.label, short.good], ["Tier 2", true, "Tier 3", true, "Tier 2", false]);
});
test("Crucible: a hazard's roll is whispered when it is asked to be, and else is not", async () => {
  const on = new Map(); const Hooks = { on: (_h, f) => { on.set(1, f); return 1; }, off: (_h, i) => on.delete(i) }; let made = null;
  const crucible = { api: { dice: { HazardDialog: { prompt: async () => { made = { rolls: [{}], whisper: [], flags: { crucible: {} }, updateSource(o) { Object.assign(this, o); } }; for (const f of on.values()) f(made); return {}; } } } } };
  const r = trapRoller("crucible", { Hooks, crucible, gms: () => ["gm"] }), mine = rolls({ system: "crucible", kind: "reflex", dc: 3, type: "fire", show: "all" });
  for (const [secret, whisper] of [[false, []], [true, ["gm"]]]) { assert.equal(await r.hazard({ actors: [{}], rolls: mine, name: "x", secret }), true); assert.deepEqual(made.whisper, whisper); }
});
test("in every system a save kept from players is marked as such, and the next one is not", async () => {
  const on = new Map(); const Hooks = { on: (_h, f) => { on.set(1, f); return 1; }, off: (_h, i) => on.delete(i) }; let m = null;
  const post = () => { m = { rolls: [{}], speaker: { actor: "a" }, whisper: [], updateSource(o) { Object.assign(this, o); } }; for (const f of on.values()) f(m); return { total: 9 }; };
  const actor = { id: "a", name: "A", type: "adversary", system: { abilities: { dex: {} }, characteristics: { agility: {} } }, saves: { reflex: { roll: async () => post() } }, rollSavingThrow: async () => [post()], diceRoll: async () => ({ evaluated: post() }), rollCharacteristic: async () => ({ rolls: [post()] }) };
  for (const [system, kind, dc] of [["pf2e", "reflex", 18], ["sf2e", "reflex", 18], ["dnd5e", "dex", 13], ["daggerheart", "agility", 14], ["draw-steel", "agility", "easy"]]) {
    const r = trapRoller(system, { Hooks, game: null, gms: () => ["gm"] }), mine = rolls({ system, kind, dc });
    assert.ok(await r.save({ actor, rolls: mine, name: "x", fast: true, secret: true })); assert.deepEqual([m.whisper, m.flags?.animater?.trapSecret], [["gm"], true], system);
    await r.save({ actor, rolls: mine, name: "x", fast: true }); assert.deepEqual([m.whisper, m.flags], [[], undefined], system);
  }
});
