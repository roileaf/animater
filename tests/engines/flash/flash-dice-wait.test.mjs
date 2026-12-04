import test from "node:test";
import assert from "node:assert/strict";
import { diceLanded } from "../../../scripts/engines/flash/dice-wait.mjs";
import { flashScreens } from "../../../scripts/engines/flash/flash-combat.mjs";
import { validateFlash } from "../../../scripts/engines/flash/flash-model.mjs";

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// A 3D dice module whose animation for each message ends when the test says so.
function dice() {
  const pending = new Map(), asked = [];
  return {
    asked, land: (id) => pending.get(id)?.(),
    api: { waitFor3DAnimationByMessageID: (id) => { asked.push(id); return new Promise((r) => pending.set(id, r)); } },
  };
}

test("without a 3D dice module there is nothing to wait for", async () => {
  assert.equal(await diceLanded("m1", { dice3d: undefined }), false);
  assert.equal(await diceLanded("m1", { dice3d: {} }), false);
  assert.equal(await diceLanded("", { dice3d: dice().api }), false, "no message, no wait");
});

test("waits for the dice to land, asking only after the hooks that mark the message have run", async () => {
  const d = dice();
  let landed = null;
  void diceLanded("m1", { dice3d: d.api }).then((v) => { landed = v; });
  assert.deepEqual(d.asked, [], "not asked in the same task as the chat message hook");
  await wait(5);
  assert.deepEqual(d.asked, ["m1"]);
  assert.equal(landed, null, "still rolling");
  d.land("m1");
  await wait(0);
  assert.equal(landed, true);
});

test("never waits past its limit, and a failing wait does not hold the moment back", async () => {
  const d = dice();
  assert.equal(await diceLanded("m1", { dice3d: d.api, limit: 20 }), false, "a lost animation times out");
  const broken = { waitFor3DAnimationByMessageID: () => Promise.reject(new Error("gone")) };
  assert.equal(await diceLanded("m1", { dice3d: broken }), false);
  const throws = { waitFor3DAnimationByMessageID: () => { throw new Error("gone"); } };
  assert.equal(await diceLanded("m1", { dice3d: throws }), false);
});

// A GM client in a started combat with a crit screen switched on.
function table(system, dice3d) {
  const hooks = {}, sent = [];
  const settings = { flashScreens: { schema: 1, screens: [validateFlash({ id: "crit", name: "Critical!", event: "crit" })] }, flashDefaults: { start: "none", end: "none", crit: "crit" } };
  const combat = { id: "c1", started: true, round: 1, combatants: [], scene: { id: "s1" }, getFlag: () => undefined };
  globalThis.Hooks = { on: (name, fn) => (hooks[name] ??= []).push(fn) };
  globalThis.canvas = { scene: { id: "s1", name: "Crypt" } };
  globalThis.ui = {};
  globalThis.game = {
    system: { id: system }, user: { id: "gm", isGM: true }, users: { activeGM: { isSelf: true } },
    combats: [combat], combat, dice3d,
    settings: { get: (_, key) => settings[key], set: async () => {} },
    socket: { emit: (_, data) => sent.push(data) },
  };
  flashScreens({ ID: "animater", clientId: "gm", quietHere: () => true, resolveMedia: (s) => s, trace: () => {} });
  return { fire: (name, ...args) => (hooks[name] ?? []).forEach((fn) => fn(...args)), played: () => sent.filter((s) => s.type === "flash").map((s) => s.screen.id) };
}

test("a PF2e critical hit's screen waits for its 3D dice", async () => {
  const d = dice(), t = table("pf2e", d.api);
  t.fire("createChatMessage", { id: "m7", author: { id: "gm" }, speaker: { alias: "Valeros" }, flags: { pf2e: { context: { type: "attack-roll", outcome: "criticalSuccess" } } } });
  await wait(10);
  assert.deepEqual(t.played(), [], "nothing while the dice roll");
  assert.deepEqual(d.asked, ["m7"]);
  d.land("m7");
  await wait(5);
  assert.deepEqual(t.played(), ["crit"]);
});

test("a D&D 5e critical hit waits on the message its roll was posted in", async () => {
  const d = dice(), t = table("dnd5e", d.api);
  t.fire("dnd5e.rollAttackV2", [{ isCritical: true, parent: { id: "m9" } }], { subject: { actor: { name: "Valeros" } } });
  await wait(10);
  assert.deepEqual(t.played(), []);
  d.land("m9");
  await wait(5);
  assert.deepEqual(t.played(), ["crit"]);
});

test("without 3D dice a critical hit's screen plays as soon as the roll is in", async () => {
  const t = table("pf2e", undefined);
  t.fire("createChatMessage", { id: "m1", author: { id: "gm" }, speaker: { alias: "Valeros" }, flags: { pf2e: { context: { type: "attack-roll", outcome: "criticalSuccess" } } } });
  await wait(0);
  assert.deepEqual(t.played(), ["crit"]);
});
