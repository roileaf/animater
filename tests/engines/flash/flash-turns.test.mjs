import test from "node:test";
import assert from "node:assert/strict";
import { flashScreens, nextCombatant, turnPerson } from "../../../scripts/engines/flash/flash-combat.mjs";
import { FLASH_EVENTS, MOMENT_EVENTS, TURN_EVENTS, PORTRAIT_SIDES, STARTER_FLASHES, validateFlash, portraitPeople, fillText, turnFits, turnAudience } from "../../../scripts/engines/flash/flash-model.mjs";
import { createFlash } from "../../../scripts/engines/flash/flash-render.mjs";

const ID = "animater";
const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms));

test("turn screens: Turn start and Up next are moments, off by default", () => {
  assert.deepEqual(TURN_EVENTS, ["turn", "upNext"]);
  assert.equal(FLASH_EVENTS.turn, "Turn start");
  assert.match(FLASH_EVENTS.upNext, /Up next/);
  for (const e of TURN_EVENTS) assert.ok(MOMENT_EVENTS.includes(e));
});

test("turn screens remember whose turns play them and who sees them", () => {
  const plain = validateFlash({ event: "turn" });
  assert.equal(plain.turnsOf, "party");
  assert.equal(plain.audience, "all");
  const set = validateFlash({ event: "upNext", turnsOf: "all", audience: "players" });
  assert.equal(set.turnsOf, "all");
  assert.equal(set.audience, "players");
  assert.equal(validateFlash({ turnsOf: "bogus", audience: "<x>" }).audience, "all");
});

test("turnFits: party-only screens skip enemies; 'everyone' plays for all", () => {
  const party = validateFlash({ event: "turn", turnsOf: "party" }), all = validateFlash({ event: "turn", turnsOf: "all" });
  assert.equal(turnFits(party, { side: "party" }), true);
  assert.equal(turnFits(party, { side: "enemies" }), false);
  assert.equal(turnFits(all, { side: "enemies" }), true);
  assert.equal(turnFits(all, null), false);
});

test("turnAudience: everyone, its players + GM, its players only; hidden never reaches players", () => {
  const who = { owners: ["p1", "gm"], gms: ["gm"] };
  assert.equal(turnAudience({ audience: "all" }, who), null);
  assert.deepEqual(turnAudience({ audience: "owners" }, who), ["p1", "gm"]);
  assert.deepEqual(turnAudience({ audience: "players" }, who), ["p1"]);
  assert.deepEqual(turnAudience({ audience: "players" }, { owners: ["gm"], gms: ["gm"] }), [], "an NPC's turn has no players to show");
  assert.deepEqual(turnAudience({ audience: "all" }, { ...who, hidden: true }), ["gm"]);
  assert.deepEqual(turnAudience({ audience: "players" }, { ...who, hidden: true }), []);
});

test("portraits can show whose turn it is or who is up next", () => {
  assert.ok(PORTRAIT_SIDES.turn && PORTRAIT_SIDES.next);
  const turn = { name: "Valeros" }, next = { name: "Kyra" };
  assert.deepEqual(portraitPeople({ side: "turn", max: 6 }, [], null, { turn, next }), [turn]);
  assert.deepEqual(portraitPeople({ side: "next", max: 6 }, [], null, { turn, next }), [next]);
  assert.deepEqual(portraitPeople({ side: "turn", max: 6 }, [], null), []);
});

test("{turn} and {next} fill in; the editor shows stand-ins", () => {
  assert.equal(fillText("{turn} then {next}", { turn: "Valeros", next: "Kyra" }), "Valeros then Kyra");
  assert.equal(fillText("{next}", {}), "");
  assert.equal(fillText("{turn}/{next}", { manualSample: true, name: "Ezren" }), "Ezren/Kyra");
});

test("built-in turn designs: three for Turn start and one for Up next, all showing the combatant", () => {
  const turns = STARTER_FLASHES.filter((s) => s.event === "turn"), next = STARTER_FLASHES.filter((s) => s.event === "upNext");
  assert.equal(turns.length, 3);
  assert.equal(next.length, 1);
  for (const s of turns) assert.ok(s.layers.some((l) => l.kind === "portraits" && l.side === "turn"), s.name);
  assert.ok(next[0].layers.some((l) => l.kind === "portraits" && l.side === "next"));
  assert.ok(next[0].layers.some((l) => /\{next\}/.test(l.text ?? "")));
  assert.equal(new Set(STARTER_FLASHES.map((s) => s.id)).size, STARTER_FLASHES.length, "starter ids are unique");
});

test("nextCombatant: Foundry's own answer, else the next in turn order", () => {
  assert.equal(nextCombatant({ nextCombatant: "n" }), "n");
  assert.equal(nextCombatant({ turns: ["a", "b", "c"], turn: 2 }), "a");
  assert.equal(nextCombatant({ turns: [], turn: 0 }), null);
  assert.equal(turnPerson(null), null);
  assert.deepEqual(turnPerson({ name: "Kyra", token: { texture: { src: "k.webp" }, disposition: 1 }, actor: { img: "kp.webp" } }), { name: "Kyra", img: "k.webp", portrait: "kp.webp", side: "party" });
});

// A GM client with a party member (owned by player p1) and a goblin, in a started combat.
function table({ defaults = {}, screens = [], gm = true } = {}) {
  const hooks = {}, sent = [];
  const settings = { flashScreens: { schema: 1, screens: screens.map(validateFlash) }, flashDefaults: { start: "none", end: "none", ...defaults } };
  const users = [{ id: "gm", isGM: true }, { id: "p1", isGM: false }, { id: "p2", isGM: false }];
  globalThis.Hooks = { on: (name, fn) => (hooks[name] ??= []).push(fn) };
  globalThis.canvas = { scene: { name: "Crypt" } };
  globalThis.ui = {};
  globalThis.game = {
    system: { id: "pf2e" }, user: { id: "gm", isGM: gm }, combats: [],
    users: Object.assign(users, { activeGM: { isSelf: gm } }),
    settings: { get: (_, key) => settings[key], set: async (_, key, value) => { settings[key] = value; } },
    socket: { emit: (_, data) => sent.push(data) },
  };
  const api = flashScreens({ ID, clientId: "gm", quietHere: () => true, resolveMedia: (s) => s, trace: () => {} });
  const fire = (name, ...args) => (hooks[name] ?? []).forEach((fn) => fn(...args));
  const owned = (id) => ({ testUserPermission: (u) => u.isGM || u.id === id, img: `${id}.webp` });
  const hero = { id: "hero", name: "Valeros", token: { disposition: 1, texture: { src: "v.webp" } }, actor: { ...owned("p1"), hasPlayerOwner: true } };
  const goblin = { id: "gob", name: "Goblin", token: { disposition: -1, texture: { src: "g.webp" } }, actor: owned("none") };
  const combat = { id: "c1", started: true, round: 1, turn: 0, turns: [hero, goblin], getFlag: () => undefined, setFlag: async () => {} };
  Object.defineProperty(combat, "combatant", { get: () => combat.turns[combat.turn] });
  const flashes = () => sent.filter((d) => d.type === "flash");
  return { fire, api, combat, hero, goblin, flashes };
}

test("Turn start plays for its owners and the GM, carrying the combatant's portrait and name", async () => {
  const t = table({ defaults: { turn: "yours" }, screens: [{ id: "yours", name: "Your Turn", event: "turn", audience: "owners", duration: 1000 }] });
  t.fire("updateCombat", t.combat, { turn: 0 });
  await tick();
  const [msg] = t.flashes();
  assert.equal(msg.screen.id, "yours");
  assert.deepEqual(msg.audience, ["p1", "gm"]);
  assert.equal(msg.vars.name, "Valeros");
  assert.equal(msg.vars.turnActor.portrait, "p1.webp");
  assert.equal(msg.vars.next, "Goblin");
});

test("party-only turn screens stay quiet on an enemy's turn", async () => {
  const t = table({ defaults: { turn: "yours" }, screens: [{ id: "yours", event: "turn", duration: 1000 }] });
  t.combat.turn = 1;
  t.fire("updateCombat", t.combat, { turn: 1 });
  await tick();
  assert.deepEqual(t.flashes(), []);
});

test("Up next warns the next combatant's players only, one turn before", async () => {
  const t = table({ defaults: { upNext: "soon" }, screens: [{ id: "soon", event: "upNext", audience: "players", duration: 1000 }] });
  t.combat.turn = 1;
  t.fire("updateCombat", t.combat, { turn: 1 });
  await tick();
  const [msg] = t.flashes();
  assert.equal(msg.screen.id, "soon");
  assert.deepEqual(msg.audience, ["p1"], "the GM is not in it");
  assert.equal(msg.vars.name, "Valeros");
  assert.equal(msg.vars.nextActor.name, "Valeros");
  assert.equal(msg.vars.turn, "Goblin");
});

test("a turn screen waits for one already playing, and drops if the turn moved on", async () => {
  const t = table({ defaults: { turn: "yours" }, screens: [{ id: "yours", event: "turn", turnsOf: "all", duration: 1000 }] });
  t.fire("updateCombat", t.combat, { turn: 0 });
  await tick();
  assert.equal(t.flashes().length, 1);
  t.combat.turn = 1;
  t.fire("updateCombat", t.combat, { turn: 1 });
  await tick();
  assert.equal(t.flashes().length, 1, "queued behind the first screen");
  t.combat.turn = 0; t.combat.round = 2;
  t.fire("updateCombat", t.combat, { turn: 0, round: 2 });
  await tick(1100);
  assert.deepEqual(t.flashes().map((m) => m.vars.name), ["Valeros", "Valeros"], "the goblin's turn passed while it waited");
});

test("turn screens are the active GM's to send; players never ask for them", async () => {
  const t = table({ gm: false, defaults: { turn: "yours" }, screens: [{ id: "yours", event: "turn", duration: 1000 }] });
  t.fire("updateCombat", t.combat, { turn: 0 });
  await tick();
  assert.deepEqual(t.flashes(), []);
  const g = table({ defaults: { turn: "yours" }, screens: [{ id: "yours", event: "turn", duration: 1000 }] });
  g.api.receive({ type: "flash-moment", event: "turn", extra: {}, combatId: "c1" });
  await tick();
  assert.deepEqual(g.flashes(), []);
});

test("the editor's stand-in fills a turn portrait; at a turn the combatant does", () => {
  const screen = validateFlash({ layers: [{ kind: "portraits", side: "turn" }] });
  const drawn = (vars) => {
    const saved = globalThis.document, stop = new Error("drawn");
    globalThis.document = { createElement: () => ({ innerHTML: "" }) };
    let el;
    try { createFlash({ append: (node) => { el = node; throw stop; } }, screen, { vars, editing: true }); }
    catch (error) { if (error !== stop) throw error; }
    finally { globalThis.document = saved; }
    return el.innerHTML;
  };
  assert.match(drawn({ actor: { name: "Stand", img: "s.webp", portrait: "s.webp" } }), /s.webp/);
  const atTurn = drawn({ actor: { name: "Stand", img: "s.webp" }, turnActor: { name: "Valeros", img: "v.webp", portrait: "v.webp" }, nextActor: null });
  assert.match(atTurn, /v.webp/);
  assert.doesNotMatch(atTurn, /s.webp/);
});

test("editor: a turn screen asks whose turns and who sees it; the library groups turn screens", async () => {
  const { FlashEditor } = await import("../../../scripts/ui/flash-editor.mjs");
  const screens = [validateFlash({ id: "t", name: "Your Turn", event: "turn", layers: [{ kind: "portraits", side: "turn" }] }), validateFlash({ id: "r", name: "Round", event: "round" })];
  const host = { flashScreens: () => screens, flashDefaults: () => ({}), flashFonts: () => ["Signika"], flashVars: () => ({}) };
  const ed = new FlashEditor({ host, page: "recipes", root: null, render() {} });
  const library = ed.html();
  assert.match(library, /Turns<\/span>/);
  ed.editing = true;
  ed.select?.("t");
  ed.selectedId = "t";
  const html = ed.html();
  assert.match(html, /data-flash-field="turnsOf"/);
  assert.match(html, /data-flash-field="audience"/);
  assert.match(html, /Its players \+ GM/);
  ed.selectedId = "r"; ed.draft = null;
  assert.doesNotMatch(ed.html(), /data-flash-field="audience"/, "other screens do not ask");
});

test("an existing world gets the built-in turn screens once, switched off", async () => {
  const { addStarters, TURN_STARTER_IDS } = await import("../../../scripts/engines/flash/flash-model.mjs");
  assert.deepEqual(TURN_STARTER_IDS, ["turn-yours", "turn-cutin", "turn-spotlight", "turn-up-next"]);
  const mine = [validateFlash({ id: "mine", name: "Mine", event: "start" }), validateFlash({ id: "turn-yours", name: "Edited", event: "turn" })];
  const { screens, added } = addStarters(mine, TURN_STARTER_IDS);
  assert.equal(added, 3, "the one it already has stays as it is");
  assert.equal(screens.find((s) => s.id === "turn-yours").name, "Edited");
  assert.equal(addStarters(Array.from({ length: 39 }, (_, i) => ({ id: `s${i}` })), TURN_STARTER_IDS).added, 1, "a full library takes what fits");

  const t = table({ screens: [{ id: "mine", event: "start" }] });
  globalThis.game.users.activeGM = { isSelf: true };
  await t.api.tidy();
  const saved = () => globalThis.game.settings.get("animater", "flashScreens").screens.map((s) => s.id);
  assert.deepEqual(saved(), ["mine", ...TURN_STARTER_IDS]);
  assert.equal(globalThis.game.settings.get("animater", "flashDefaults").turn, undefined, "not switched on");
  await t.api.save([validateFlash({ id: "mine", event: "start" })]);
  await t.api.tidy();
  assert.deepEqual(saved(), ["mine"], "deleted ones stay gone");
});
