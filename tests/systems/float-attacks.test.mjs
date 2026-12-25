import test from "node:test";
import assert from "node:assert/strict";
import { FLOAT_MESSAGE, attackFacts, packAttack, receiveAttack } from "../../scripts/systems/float-attacks.mjs";

const ev = { type: "attack", id: "chat:1", sceneId: "s", targetOutcomes: { a: "failure", b: "success", c: "hidden" } };
const here = (userId, got, seen = new Set()) => ({ sceneId: "s", userId, play: (f) => got.push(f), seen });

test("only a known miss says Miss", () => assert.deepEqual(attackFacts(ev), [{ tokenId: "a", kind: "miss" }]));
test("one outcome covers its single target, and is not guessed for several", () => {
  assert.deepEqual(attackFacts({ type: "attack", outcome: "criticalFailure", targetUuids: ["Scene.s.Token.a"] }), [{ tokenId: "a", kind: "miss" }]);
  assert.deepEqual(attackFacts({ type: "attack", outcome: "failure", targetUuids: ["Scene.s.Token.a", "Scene.s.Token.b"] }), []);
  assert.deepEqual(attackFacts({ type: "damage", outcome: "failure", targetUuids: ["Scene.s.Token.a"] }), []);
});
test("Draw Steel shows tiers, never misses", () =>
  assert.deepEqual(attackFacts({ type: "attack", systemId: "draw-steel", targetTiers: { a: 1 }, targetOutcomes: { a: "failure" } }), [{ tokenId: "a", kind: "tier", tier: 1 }]));
test("hidden rolls say nothing", () => {
  for (const over of [{ private: true }, { skipped: "x" }, { outcome: "hidden", targetOutcomes: undefined, targetUuids: ["Scene.s.Token.a"] }]) assert.deepEqual(attackFacts({ ...ev, ...over }), []);
  assert.equal(packAttack({ ...ev, private: true }, "u1"), null); assert.equal(packAttack(null, "u1"), null);
});
test("a player's private roll reaches its audience only", () => {
  const packet = packAttack({ ...ev, audience: ["u1"] }, "u1"), got = [];
  assert.equal(packet.type, FLOAT_MESSAGE);
  assert.equal(receiveAttack(packet, "u1", here("u2", got)), false);
  assert.equal(receiveAttack(packet, "u1", here("u1", got)), true);
  assert.deepEqual(got, [{ tokenId: "a", kind: "miss" }]);
});
test("a packet from someone else, another scene, or seen before is ignored", () => {
  const packet = packAttack(ev, "u1"), got = [], seen = new Set();
  assert.equal(receiveAttack(packet, "u2", here("u3", got, seen)), false);
  assert.equal(receiveAttack({ ...packet, sceneId: "other" }, "u1", here("u3", got, seen)), false);
  assert.equal(receiveAttack({ ...packet, type: "x" }, "u1", here("u3", got, seen)), false);
  assert.equal(receiveAttack(packet, "u1", here("u3", got, seen)), true);
  assert.equal(receiveAttack(packet, "u1", here("u3", got, seen)), false);
  assert.equal(got.length, 1);
});
test("only fields we know get through, twenty at most", () => {
  const got = [], facts = [{ tokenId: "a", kind: "damage", amount: 99 }, { tokenId: "b", kind: "tier", tier: 9 }, { tokenId: 5, kind: "miss" }, { tokenId: "c", kind: "miss", text: "<b>hi</b>" }, ...Array.from({ length: 30 }, (_, i) => ({ tokenId: `t${i}`, kind: "miss" }))];
  receiveAttack({ type: FLOAT_MESSAGE, id: "x", userId: "u1", sceneId: "s", facts }, "u1", here("u2", got));
  assert.deepEqual(got[0], { tokenId: "c", kind: "miss" }); assert.ok(got.length <= 20 && got.length > 10);
});
test("the scene comes from the target when the roll names none", () =>
  assert.equal(packAttack({ type: "attack", id: "x", outcome: "failure", targetUuids: ["Scene.z.Token.a"] }, "u1").sceneId, "z"));
test("a GM's private roll is quiet in Daggerheart and Draw Steel too, though its animation plays", async () => {
  const dh = await import("../../scripts/systems/daggerheart.mjs"), ds = await import("../../scripts/systems/draw-steel.mjs");
  const dhf = await import("../fixtures/daggerheart-messages.mjs"), dsf = await import("../fixtures/draw-steel-messages.mjs");
  const roll = { ...dhf.rollMessage({ item: dhf.weapon("Longsword"), whisper: ["gm"] }), author: { id: "u", isGM: true } };
  const use = { ...dsf.abilityMessage(dsf.ability("Gouge", { damage: [[]] }), { targets: [{ uuid: "Scene.s.Token.gt.Actor.gob", natural: 12 }] }) };
  for (const [open, secret] of [[dh.daggerheartRollEvent({ ...roll, whisper: [] }, "u"), dh.daggerheartRollEvent(roll, "u")], [ds.drawSteelAbilityEvent(use, "u"), ds.drawSteelAbilityEvent({ ...use, whisper: ["gm"], author: { id: "u", isGM: true } }, "u")]]) {
    assert.equal(open.quiet, undefined); assert.equal(secret.type, "attack"); assert.equal(secret.quiet, true);
    assert.deepEqual(attackFacts({ ...secret, targetOutcomes: { a: "failure" }, targetTiers: { a: 1 } }), []);
  }
});
test("a PF2e and an SF2e Strike, read from its chat message, tells its miss", async () => {
  const { pf2eEvent, sf2eEvent } = await import("../../scripts/systems/adapters.mjs");
  for (const [sys, read] of [["pf2e", pf2eEvent], ["sf2e", sf2eEvent]]) {
    const message = (over = {}) => ({ id: "m1", author: { id: "u1", isGM: false }, isRoll: true, whisper: [], blind: false, speaker: { token: "g", scene: "s" }, item: { type: "melee", name: "Claw", system: {} },
      flags: { [sys]: { origin: { uuid: "x" }, context: { type: "attack-roll", outcome: "failure", target: { token: "Scene.s.Token.o" }, options: [] } } }, ...over });
    assert.deepEqual(packAttack(read(message(), "u1"), "u1")?.facts, [{ tokenId: "o", kind: "miss" }], sys);
  }
});
