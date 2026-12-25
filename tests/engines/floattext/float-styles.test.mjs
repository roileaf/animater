import test from "node:test";
import assert from "node:assert/strict";
import { STYLE_IDS, CONDITION_IDS, conditionStyleId, defaultStyle, describeFloat, lookOf, normalizeStyles, powerOf } from "../../../scripts/engines/floattext/float-styles.mjs";

const gm = { isGM: true, playerOwned: false, monsterDamage: "none", monsterConditions: false, misses: true, styles: normalizeStyles({}) };
const player = (over) => ({ ...gm, isGM: false, ...over });
const hit = { tokenId: "t", kind: "damage", amount: 40, type: "radiant", crit: true, max: 100 };

test("size follows the share of maximum HP", () => {
  assert.deepEqual([powerOf(9, 100), powerOf(10, 100), powerOf(30, 100), powerOf(31, 100), powerOf(5, 0)], [0, 1, 1, 2, 1]);
});
test("a system's own type name finds its look", () => {
  const v = describeFloat(hit, gm);
  assert.deepEqual([v.styleId, v.text, v.caption, v.power, v.list], ["vitality", "40", "Critical", 2, false]);
});
test("damage of no known type has its own plain look", () => {
  assert.equal(describeFloat({ ...hit, type: null }, gm).styleId, "untyped");
  assert.equal(describeFloat({ ...hit, type: "healing-surge" }, gm).styleId, "untyped");
});
test("monster damage reads as the table chose, for players only", () => {
  assert.equal(describeFloat(hit, player({ monsterDamage: "number" })).text, "40");
  assert.equal(describeFloat(hit, player({ monsterDamage: "word" })).text, "Crushed");
  assert.equal(describeFloat({ ...hit, amount: 5 }, player({ monsterDamage: "word" })).text, "Scratched");
  assert.equal(describeFloat(hit, player({ monsterDamage: "none" })), null);
  assert.equal(describeFloat(hit, player({ monsterDamage: "none", playerOwned: true })).text, "40");
});
test("healing and temporary HP", () => {
  assert.equal(describeFloat({ tokenId: "t", kind: "heal", amount: 8, max: 40 }, gm).text, "+8");
  assert.equal(describeFloat({ tokenId: "t", kind: "heal", amount: 8, max: 40 }, player({ monsterDamage: "word" })).text, "Healed");
  assert.equal(describeFloat({ tokenId: "t", kind: "temp", amount: 5, max: 40 }, gm).styleId, "temp");
  assert.equal(describeFloat({ tokenId: "t", kind: "heal", amount: 0, max: 40 }, gm), null);
});
test("misses and tiers", () => {
  assert.equal(describeFloat({ tokenId: "t", kind: "miss" }, gm).text, "Miss");
  assert.equal(describeFloat({ tokenId: "t", kind: "miss" }, { ...gm, misses: false }), null);
  assert.equal(describeFloat({ tokenId: "t", kind: "tier", tier: 2 }, gm).text, "Tier 2");
  assert.equal(describeFloat({ tokenId: "t", kind: "miss" }, player({ monsterDamage: "none" })).text, "Miss");
});
test("conditions keep the system's own name and find a look", () => {
  const c = { tokenId: "t", kind: "condition", slug: "grappled", name: "Grappled", event: "gain" };
  const v = describeFloat(c, gm);
  assert.deepEqual([v.styleId, v.text, v.list], ["grabbed", "Grappled", true]);
  assert.equal(describeFloat(c, player({})), null);
  assert.equal(describeFloat(c, player({ monsterConditions: true })).text, "Grappled");
  assert.equal(describeFloat({ ...c, slug: "persistent-damage", damageType: "fire" }, gm).styleId, "fire");
  assert.equal(describeFloat({ ...c, slug: "persistent-damage", damageType: "bleed" }, gm).styleId, "bleeding");
  assert.equal(describeFloat({ ...c, slug: "spell-effect-x", name: "Spell Effect: Haste" }, gm).text, "Haste");
  assert.equal(describeFloat({ ...c, slug: "x", name: "A very long effect name indeed" }, gm).text.length, 24);
  assert.equal(conditionStyleId("nothing-we-know"), "condition");
});
test("a value travels apart from the name, so the old digit can break and the new one land", () => {
  const v = describeFloat({ tokenId: "t", kind: "condition", slug: "frightened", name: "Frightened 3", event: "up", from: 2, to: 3 }, gm);
  assert.deepEqual([v.text, v.from, v.to, v.event], ["Frightened", 2, 3, "up"]);
});
test("saved styles are cleaned: bad values fall back, ranges are held", () => {
  const s = normalizeStyles({ fire: { size: 900, seconds: 0, color: "red", letter: "x", font: "Signika", effect: "a lot" }, nonsense: {} });
  assert.deepEqual([s.fire.size, s.fire.seconds, s.fire.color, s.fire.letter, s.fire.font, s.fire.effect], [170, 1, "#ff8a2b", "painted", "Signika", 100]);
  assert.equal("nonsense" in s, false);
  assert.deepEqual(normalizeStyles(null).cold, defaultStyle("cold"));
});
test("every style is complete", () => {
  assert.equal(STYLE_IDS.length, 32);
  assert.equal(CONDITION_IDS.length, 13);
  for (const id of STYLE_IDS) { assert.ok(lookOf(id), id); assert.match(defaultStyle(id).color, /^#[0-9a-f]{6}$/); }
  assert.deepEqual(["fire", "heal", "miss", "stunned"].map((id) => defaultStyle(id).move), ["knock", "rise", "drift", "list"]);
});
