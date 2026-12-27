import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SETTINGS_TABS } from "../../scripts/ui/settings-window.mjs";

// Floating text in main.mjs: its settings, the socket, attacks, and what an HP update carries to the other screens.
const main = readFileSync(new URL("../../scripts/main.mjs", import.meta.url), "utf8").replace(/\r\n/g, "\n");
const block = (from, to) => { const at = main.indexOf(from); assert.ok(at > 0, from); const end = main.indexOf(to, at); assert.ok(end > at, to); return main.slice(at, end); };

test("eight settings, on by default, with the monsters' numbers as Foundry shows them today", () => {
  for (const [key, scope, rest] of [
    ["floatingText", "world", "type: Boolean, default: true"], ["floatingTextLocal", "client", "type: Boolean, default: true"], ["floatingTextNumbers", "world", "type: Boolean, default: true"], ["floatingTextMonsterDamage", "world", 'default: "number"'],
    ["floatingTextMonsterConditions", "world", "type: Boolean, default: true"], ["floatingTextMisses", "world", "type: Boolean, default: true"], ["floatingTextConditionsAt", "world", 'default: "above"'], ["floatingTextStyles", "world", "config: false, type: Object, default: {}"],
  ]) { const s = block(`registerSetting("${key}"`, "\n  });"); assert.ok(s.includes(`scope: "${scope}"`), key); assert.ok(s.includes(rest), key); }
});
test("one row in the Combat tab", () => {
  const row = SETTINGS_TABS.find((t) => t.id === "combat").rows.find((r) => r.world === "floatingText");
  assert.equal(row.local, "floatingTextLocal"); assert.deepEqual(row.extras, ["floatingTextNumbers", "floatingTextMonsterDamage", "floatingTextMonsterConditions", "floatingTextConditionsAt", "floatingTextMisses"]);
  assert.ok(SETTINGS_TABS.find((t) => t.id === "combat").rows.some((r) => r.menu === "floatingTextMenu") && main.includes("registerMenu(ID,'floatingTextMenu'"));
});
test("the socket hands a packet over with the sender the server named", () => assert.ok(main.includes("if (data?.type === FLOAT_MESSAGE) { floatingText.heard(data, senderId); return; }")));
test("an attack is told of before the check that automatic playback is on, and after the dice", () => {
  const s = block("async function dispatchNow(event) {", "\n}\n");
  assert.ok(s.indexOf("floatingText.attack(event)") > 0 && s.indexOf("floatingText.attack(event)") < s.indexOf("acceptsEvents()"));
  assert.match(s, /afterDice\(event\)\.then\(\(\) => floatingText\.attack\(event\)\)/);
});
test("an HP update carries the hit, temporary HP too (isHarm), before the check on the HP value", () => {
  const s = block('Hooks.on("preUpdateActor", (actor, changes, options) => {', "\n  });");
  assert.ok(s.indexOf("options.animaterFloat") > 0 && s.indexOf("options.animaterFloat") < s.indexOf("options.animaterHpBefore"));
  assert.ok(main.includes('remember(damageOfNewMessage(message, game.system.id), rollPrivacy(message) !== "public")'));
});
test("installed once, when the world is ready", () => assert.equal(main.split("floatingText.install()").length, 2));
