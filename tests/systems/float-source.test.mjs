import test from "node:test";
import assert from "node:assert/strict";
import { installFloatSource } from "../../scripts/systems/float-source.mjs";

// Foundry in small: a hook bus, and documents whose update calls the system's own text and then the hook.
function world(systemId, build, over = {}) {
  const handlers = {}, facts = [], native = [], CONFIG = { Token: {}, Actor: { dataModels: {} }, ActiveEffect: {} };
  const hooks = { on: (n, f) => { (handlers[n] ??= []).push(f); return f; }, off: (n, f) => { handlers[n] = (handlers[n] ?? []).filter((g) => g !== f); } };
  const call = (n, ...args) => (handlers[n] ?? []).forEach((f) => f(...args));
  const made = build(CONFIG, native);
  const stop = installFloatSource({ systemId, CONFIG, hooks, localize: (k) => ({ "DAGGERHEART.GENERAL.HitPoints.plural": "Hit Points", "DAGGERHEART.GENERAL.stress": "Stress" })[k] ?? k,
    isGM: () => true, takesNumbers: () => true, takesConditions: () => true, hitOf: (actor, options) => options?.hit ?? null, emit: (f) => { facts.push(f); return true; }, ...over });
  return { ...made, CONFIG, call, facts, native, stop, handlers };
}
const settle = () => new Promise((r) => setTimeout(r));
const clean = (f) => Object.fromEntries(Object.entries(f).filter(([, v]) => v != null && v !== false));

/* PF2e and SF2e */
const pf2e = (CONFIG, native) => {
  class Token { constructor(id, actor) { Object.assign(this, { id, actor, isVisible: true, document: { id } }); } async showFloatyText(arg) { native.push(arg); } }
  CONFIG.Token.objectClass = Token;
  const actor = { system: { attributes: { hp: { value: 20, max: 40 } } }, hitPoints: { max: 40 } }, token = new Token("t", actor);
  return { Token, actor, token };
};
for (const id of ["pf2e", "sf2e"]) test(`${id}: a hit carries its type, critical and attacker from the same update`, async () => {
  const w = world(id, pf2e);
  w.token.showFloatyText(-12); w.call("updateActor", w.actor, {}, { hit: { type: "fire", crit: true, sourceTokenId: "a" } }); await settle();
  assert.deepEqual(w.facts, [{ tokenId: "t", kind: "damage", amount: 12, max: 40, type: "fire", crit: true, sourceTokenId: "a" }]);
  w.token.showFloatyText(5); await settle();
  assert.deepEqual(clean(w.facts[1]), { tokenId: "t", kind: "heal", amount: 5, max: 40 });
  assert.equal(w.native.length, 0);
});
const frightened = (value) => ({ type: "condition", slug: "frightened", name: `Frightened ${value}`, value, system: { slug: "frightened" } });
test("PF2e: a value that rises after a reload reads 2 to 3, not gained", async () => {
  const w = world("pf2e", pf2e), item = { ...frightened(3), actor: w.actor };
  w.token.showFloatyText({ create: item }); w.call("updateItem", item, {}, { conditionValue: 2 }); await settle();
  assert.deepEqual(clean(w.facts[0]), { tokenId: "t", kind: "condition", slug: "frightened", name: "Frightened 3", event: "up", from: 2, to: 3 });
});
test("PF2e: a value that drops is not an ending", async () => {
  const w = world("pf2e", pf2e), item = { ...frightened(1), actor: w.actor };
  w.token.showFloatyText({ delete: item }); w.call("updateItem", item, {}, { conditionValue: 2 }); await settle();
  assert.deepEqual([w.facts[0].event, w.facts[0].from, w.facts[0].to], ["down", 2, 1]);
});
test("PF2e: gained and ended conditions keep their slug, and a persistent damage its type", async () => {
  const w = world("pf2e", pf2e), prone = { type: "condition", slug: "prone", name: "Prone", actor: w.actor, system: {} };
  w.token.showFloatyText({ create: prone }); w.call("createItem", prone, {}); await settle();
  w.token.showFloatyText({ delete: { name: "Prone" } }); w.call("deleteItem", prone, {}); await settle();
  assert.deepEqual(w.facts.map(clean), [{ tokenId: "t", kind: "condition", slug: "prone", name: "Prone", event: "gain" }, { tokenId: "t", kind: "condition", slug: "prone", name: "Prone", event: "end" }]);
  const burn = { type: "condition", slug: "persistent-damage", name: "1d6 Persistent Fire", actor: w.actor, system: { persistent: { damageType: "fire" } } };
  w.token.showFloatyText({ create: burn }); w.call("createItem", burn, {}); await settle();
  assert.equal(w.facts[2].damageType, "fire");
});
test("PF2e: a player gets nothing for an unidentified effect, nor for a creature out of sight", async () => {
  const w = world("pf2e", pf2e, { isGM: () => false });
  w.token.showFloatyText({ create: { type: "effect", slug: "x", name: "Curse", system: { unidentified: true } } }); await settle();
  w.token.isVisible = false; w.token.showFloatyText(-3); await settle();
  assert.deepEqual([w.facts.length, w.native.length], [0, 0]);
});
for (const id of ["pf2e", "sf2e"]) test(`${id}: an effect coming or going says nothing, and the system's own text does not say it instead`, async () => {
  const w = world(id, pf2e), immune = { type: "effect", slug: "demoralize-immunity", name: "Demoralize Immunity 10 minutes", actor: w.actor, system: {} };
  w.token.showFloatyText({ create: immune }); w.call("createItem", immune, {}); await settle();
  w.token.showFloatyText({ delete: { name: immune.name } }); w.call("deleteItem", immune, {}); await settle();
  assert.deepEqual([w.facts, w.native], [[], []]);
});

/* D&D 5e */
const dnd = (CONFIG, native) => {
  class Actor { constructor() { this.system = { attributes: { hp: { value: 20, max: 40 } } }; } getActiveTokens() { return this.tokens; } _displayTokenEffect(c) { native.push(c); } }
  class ActiveEffect { _displayScrollingStatus(on) { native.push(on); } }
  class DndEffect extends ActiveEffect { _displayScrollingStatus(on) { if (this.isConcealed) return; super._displayScrollingStatus(on); } }
  CONFIG.Actor.documentClass = Actor; CONFIG.ActiveEffect.documentClass = DndEffect;
  const rings = [], actor = new Actor(), doc = { id: "t", hasDynamicRing: true, flashRing: (k) => rings.push(k), isSecret: false }, object = { id: "t", visible: true, document: doc };
  doc.object = object; actor.tokens = [doc];
  const effect = Object.assign(new DndEffect(), { name: "Prone", statuses: new Set(["prone"]), system: { changes: [] }, target: { getActiveTokens: () => [object] } });
  return { actor, rings, effect, doc, object, DndEffect };
};
test("D&D: damage, healing and temporary HP, and the ring still flashes", async () => {
  const w = world("dnd5e", dnd);
  for (const c of [{ hp: -5, temp: -2, total: -7 }, { hp: 5, temp: 0, total: 5 }, { hp: 0, temp: 8, total: 8 }, { hp: 0, temp: -3, total: -3 }]) { w.actor._displayTokenEffect(c); w.call("updateActor", w.actor, {}, {}); }
  await settle();
  assert.deepEqual(w.facts.map((f) => [f.kind, f.amount, f.max]), [["damage", 7, 40], ["heal", 5, 40], ["temp", 8, 40], ["damage", 3, 40]]);
  assert.deepEqual(w.rings, ["damage", "healing", "temp", "temp"]);
  assert.equal(w.native.length, 0);
});
test("D&D: the original flashes the ring itself when it takes over again", async () => {
  const w = world("dnd5e", dnd, { emit: () => false }); w.actor._displayTokenEffect({ hp: -5, temp: 0, total: -5 }); await settle();
  assert.deepEqual([w.native.length, w.rings.length], [1, 0]);
});
test("D&D: exhaustion rising from 1 to 2 is a rise", async () => {
  const w = world("dnd5e", dnd); Object.assign(w.effect, { name: "Exhaustion 2", statuses: new Set(["exhaustion"]), system: { level: 2, changes: [] } });
  w.effect._displayScrollingStatus(true); w.call("updateActiveEffect", w.effect, {}, { dnd5e: { originalLevel: 1 } }); await settle();
  assert.deepEqual(clean(w.facts[0]), { tokenId: "t", kind: "condition", slug: "exhaustion", name: "Exhaustion", event: "up", from: 1, to: 2 });
});
test("an effect that is secret, concealed, out of sight or gives no condition emits nothing", async () => {
  const w = world("dnd5e", dnd), tell = async () => { w.effect._displayScrollingStatus(true); w.call("createActiveEffect", w.effect, {}); await settle(); };
  w.effect.isConcealed = true; await tell(); w.effect.isConcealed = false;
  w.doc.isSecret = true; await tell(); w.doc.isSecret = false;
  w.object.visible = false; await tell(); w.object.visible = true;
  w.effect.statuses = new Set(); await tell(); w.effect.system.changes = [{ key: "system.attributes.ac.bonus" }]; await tell();
  assert.deepEqual([w.facts.length, w.native.length], [0, 0]);
  w.effect.statuses = new Set(["prone"]); await tell(); assert.equal(w.facts[0].event, "gain");
});

/* Daggerheart */
const dagger = (resources) => (CONFIG, native) => {
  class Actor { getActiveTokens() { return [{ id: "t", visible: true, document: { id: "t" } }]; } queueScrollText(e) { native.push(...e); } }
  class ActiveEffect { _displayScrollingStatus(on) { native.push(on); } }
  CONFIG.Actor.documentClass = Actor; CONFIG.ActiveEffect.documentClass = ActiveEffect;
  return { actor: Object.assign(new Actor(), { type: resources.hitPoints ? "adversary" : "companion", system: { resources } }) };
};
const HP = { hitPoints: { value: 2, max: 6, label: "DAGGERHEART.GENERAL.HitPoints.plural" }, stress: { value: 0, max: 6, label: "DAGGERHEART.GENERAL.stress" } };
test("Daggerheart: HP is ours, hope stays the system's", async () => {
  const w = world("daggerheart", dagger(HP)), hope = { text: "Hope +1" }, stress = { text: "Stress +1" };
  w.actor.queueScrollText([{ text: "Hit Points +2" }, hope, stress]); w.call("updateActor", w.actor, {}, {}); await settle();
  assert.deepEqual(w.facts.map((f) => [f.kind, f.amount, f.max]), [["damage", 2, 6]]);
  assert.deepEqual(w.native, [hope, stress]);
});
test("Daggerheart: clearing HP heals, with either minus sign; a companion marks stress", async () => {
  const w = world("daggerheart", dagger(HP));
  w.actor.queueScrollText([{ text: "Hit Points −1" }]); w.actor.queueScrollText([{ text: "Hit Points -1" }]); await settle();
  assert.deepEqual(w.facts.map((f) => [f.kind, f.amount]), [["heal", 1], ["heal", 1]]);
  const c = world("daggerheart", dagger({ stress: HP.stress })); c.actor.queueScrollText([{ text: "Stress +1" }]); await settle();
  assert.deepEqual(c.facts.map((f) => [f.kind, f.amount]), [["damage", 1]]);
});
test("Daggerheart: an effect that gives no condition says nothing; one that does is named", async () => {
  const w = world("daggerheart", dagger(HP)), Effect = w.CONFIG.ActiveEffect.documentClass, target = { getActiveTokens: () => w.actor.getActiveTokens() };
  Object.assign(new Effect(), { name: "Rally", statuses: new Set(), target })._displayScrollingStatus(true); await settle();
  assert.deepEqual([w.facts, w.native], [[], []]);
  Object.assign(new Effect(), { name: "Vulnerable", statuses: new Set(["vulnerable"]), target })._displayScrollingStatus(true); await settle();
  assert.deepEqual(w.facts.map((f) => [f.name, f.event]), [["Vulnerable", "gain"]]);
});

/* Draw Steel */
const steel = (CONFIG, native) => {
  class Base { displayStaminaChange(d, t) { native.push([d, t]); } }
  class Hero extends Base {} class Npc extends Base {}
  class ActiveEffect { _displayScrollingStatus(on) { native.push(on); } }
  CONFIG.Actor = { documentClass: class {}, dataModels: { hero: Hero, npc: Npc } }; CONFIG.ActiveEffect.documentClass = ActiveEffect;
  const system = Object.assign(new Npc(), { stamina: { value: 10, max: 30 } }); system.parent = { system, getActiveTokens: () => [{ id: "t", visible: true, document: { id: "t" } }] };
  return { system };
};
test("Draw Steel: stamina with its type; two actor types sharing one method wrap once", async () => {
  const w = world("draw-steel", steel); w.system.displayStaminaChange(9, "fire"); w.system.displayStaminaChange(-4); await settle();
  assert.deepEqual(w.facts.map((f) => [f.kind, f.amount, f.type ?? null]), [["damage", 9, "fire"], ["heal", 4, null]]);
});

/* Falling back */
test("the original runs when ours cannot draw, throws, or is switched off", async () => {
  for (const over of [{ emit: () => false }, { emit: () => { throw new Error("no"); } }, { takesNumbers: () => false }]) {
    const w = world("pf2e", pf2e, over); w.token.showFloatyText(-3); await settle(); assert.deepEqual(w.native, [-3], JSON.stringify(Object.keys(over)));
  }
  const w = world("pf2e", pf2e, { takesNumbers: () => false }); w.token.showFloatyText({ create: { type: "condition", slug: "prone", name: "Prone", system: {} } }); await settle();
  assert.deepEqual([w.facts.length, w.native.length], [1, 0], "conditions stay ours when only the numbers are left to someone else");
});
test("uninstalling puts every original back", () => {
  for (const [id, build] of [["pf2e", pf2e], ["dnd5e", dnd], ["daggerheart", dagger(HP)], ["draw-steel", steel]]) {
    const seen = []; const w = world(id, (C, n) => { const made = build(C, n); for (const k of ["Token", "Actor", "ActiveEffect"]) { const p = (C[k].objectClass ?? C[k].documentClass)?.prototype; if (p) seen.push([p, Object.getOwnPropertyNames(p).map((x) => [x, p[x]])]); } return made; });
    w.stop();
    for (const [p, before] of seen) assert.deepEqual(Object.getOwnPropertyNames(p).map((x) => [x, p[x]]), before, id);
    assert.ok(Object.values(w.handlers).every((l) => !l.length));
  }
});
test("a system we do not support is left alone", () => { const w = world("crucible", () => ({})); assert.equal(Object.keys(w.handlers).length, 0); w.stop(); });
test("D&D 5e on the screen that applied the damage: the text comes after the hook, and still knows its type", async () => {
  const w = world("dnd5e", dnd), hit = { hit: { type: "fire", crit: true, sourceTokenId: "a" } }, hurt = () => w.actor._displayTokenEffect({ hp: -5, temp: 0, total: -5 });
  const hp = { system: { attributes: { hp: { value: 1 } } } };
  w.call("updateActor", w.actor, hp, hit); await settle(); hurt(); await settle();
  assert.equal(w.facts.at(-1).type, "fire"); assert.equal(w.facts.at(-1).crit, true);
  // An HP change nobody rolled for forgets it; one that is not about HP does not.
  w.call("updateActor", w.actor, hp, hit); w.call("updateActor", w.actor, { name: "x" }, {}); hurt(); await settle(); assert.equal(w.facts.at(-1).type, "fire");
  w.call("updateActor", w.actor, hp, hit); w.call("updateActor", w.actor, hp, {}); hurt(); await settle(); assert.equal(w.facts.at(-1).type, null);
});
test("D&D 5e writes the level into the name: it is not said twice, and an ended one has none", async () => {
  const w = world("dnd5e", dnd); Object.assign(w.effect, { name: "Exhaustion (2)", system: { level: 2, changes: [] } }); w.effect._displayScrollingStatus(true); await settle();
  assert.equal(w.facts.at(-1).name, "Exhaustion"); assert.equal(w.facts.at(-1).to, 2);
  w.effect._displayScrollingStatus(false); await settle(); assert.equal(w.facts.at(-1).to, null);
});
test("D&D 5e lends an effect another name only while it asks: that name is the one shown", async () => {
  const w = world("dnd5e", dnd); w.effect.name = "Heavily Encumbered"; w.effect._displayScrollingStatus(false); w.effect.name = "Encumbered";
  w.call("updateActiveEffect", w.effect, {}, {}); await settle(); assert.equal(w.facts[0].name, "Heavily Encumbered");
});
