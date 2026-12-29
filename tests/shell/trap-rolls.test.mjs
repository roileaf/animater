import test from "node:test";
import assert from "node:assert/strict";
import { createTrapCards, TRAP_SAVED } from "../../scripts/shell/trap-rolls.mjs";
import { cleanTrap } from "../../scripts/engines/traps/trap-model.mjs";
import { rollsStart } from "../../scripts/engines/traps/trap-rolls.mjs";

const make = (tag) => ({ tagName: tag.toUpperCase(), className: "", textContent: "", children: [], attrs: {}, on: {}, style: { setProperty() {} }, append(...k) { for (const c of k) if (typeof c === "object") this.children.push(c); }, replaceChildren(...k) { this.children = k; }, setAttribute(k, v) { this.attrs[k] = v; }, addEventListener(k, f) { this.on[k] = f; } });
globalThis.document = { createElement: make };
const walk = function* (n) { yield n; for (const c of n.children) yield* walk(c); };
const table = ({ picture, setting, system = "pf2e", gm = true, over = {}, asks = "both", show = "all", result = { total: 20, label: "Success", good: true }, spared } = {}) => {
  let clock = 0, timers = []; const docs = new Map(), messages = new Map(), sent = [], did = [];
  const token = (id, { pc = false, mine = false, hidden = false, name = id, type = "npc" } = {}) => { const t = { uuid: `T.${id}`, id, name, hidden, displayName: 0, texture: { src: `${id}.webp` }, actor: { type, hasPlayerOwner: pc, isOwner: gm || mine, testUserPermission: (u) => u.id === id } }; docs.set(t.uuid, t); return t; };
  const roller = { can: (a) => a.type !== "vehicle", save: async (o) => { did.push(["save", o]); return result; }, damage: async (o) => did.push(["damage", o]), hazard: async (o) => { did.push(["hazard", o]); return true; } };
  const cards = createTrapCards({ picture, setting, spared, id: "animater", systemId: system, isGM: () => gm, actingGM: () => gm, roller, gms: () => ["g"], find: (u) => docs.get(u) ?? null, message: (id) => messages.get(id), user: (id) => ({ id, isGM: id === "g" }), emit: (m) => sent.push(m), now: () => clock, later: (f, ms) => timers.push([clock + ms, f]), escape: (s) => s.replaceAll("<", "&lt;"),
    create: async (data) => { const m = { id: `m${messages.size}`, ...data, async update(u) { for (const [k, v] of Object.entries(u)) this.flags.animater.trapCard[k.split(".").at(-1)] = v; } }; messages.set(m.id, m); return m; } });
  const run = async (ms) => { clock += ms; const due = timers.filter(([at]) => at <= clock); timers = timers.filter(([at]) => at > clock); for (const [, f] of due) f(); for (let i = 0; i < 12; i++) await null; };
  const trap = cleanTrap({ kind: "jet", rolls: { ...rollsStart({ kind: "jet" }, system), asks, show, ...over } });
  const show_ = (i = 0) => { const m = messages.get(`m${i}`), box = make("div"); cards.render(m, { querySelector: () => box }); return [...walk(box)]; };
  return { cards, token, trap, run, messages, sent, did, docs, region: { id: "r", uuid: "R" }, nodes: show_, text: (i) => show_(i).map((n) => n.textContent).filter(Boolean).join("|"), press: async (word, i) => { const b = show_(i).find((n) => n.tagName === "BUTTON" && [...walk(n)].map((q) => q.textContent).join("").includes(word)); assert.ok(b, `no button ${word}`); await b.on.click({ preventDefault() {} }); await run(0); } };
};

test("all it catches at once share a card, one caught soon after joins it, and one much later has a new one", async () => {
  const t = table(); t.cards.caught(t.region, t.trap, t.token("a")); t.cards.caught(t.region, t.trap, t.token("b")); await t.run(200); assert.equal(t.messages.size, 1); assert.ok(t.text(0).includes("a|") && t.text(0).includes("b|"));
  await t.run(3000); t.cards.caught(t.region, t.trap, t.token("c")); await t.run(200); assert.equal(t.messages.size, 1); assert.ok(t.text(0).includes("c|"));
  t.cards.caught(t.region, t.trap, t.docs.get("T.a")); await t.run(200); assert.equal(t.messages.size, 2, "caught a second time");
  await t.run(60000); t.cards.caught(t.region, t.trap, t.token("d")); await t.run(200); assert.equal(t.messages.size, 3);
});
test("what asks for nothing, and what is no creature, makes no card", async () => {
  const t = table({ asks: "none" }); t.cards.caught(t.region, t.trap, t.token("a")); await t.run(200); assert.equal(t.messages.size, 0);
  const u = table(); u.cards.caught(u.region, u.trap, u.token("chest", { type: "loot" })); u.cards.caught(u.region, u.trap, null); await u.run(200); assert.equal(u.messages.size, 0);
});
test("a player rolls for their own creature only, is not told the DC, and the GM's screen writes the result down", async () => {
  const t = table({ gm: false }); const kyra = t.token("kyra", { pc: true, mine: true }), val = t.token("val", { pc: true }), gob = t.token("gob"), hid = t.token("shade", { hidden: true });
  const host = table(); for (const [k, v] of t.docs) host.docs.set(k, v); for (const k of [kyra, val, gob, hid]) host.cards.caught(host.region, host.trap, k); await host.run(200); t.messages.set("m0", host.messages.get("m0"));
  const said = t.text(0); assert.ok(said.includes("Reflex save")); assert.ok(!said.includes("18")); assert.ok(!said.includes("Roll damage")); assert.ok(!said.includes("shade")); assert.ok(!said.includes("gob")); assert.ok(said.includes("A creature")); assert.equal(t.nodes(0).filter((n) => n.tagName === "BUTTON").length, 1);
  await t.press("Reflex save", 0); assert.equal(t.sent.length, 1); assert.equal(t.sent[0].type, TRAP_SAVED);
  host.cards.heard(t.sent[0], "somebody"); await host.run(0); assert.ok(!host.text(0).includes("Success"), "not theirs to roll"); host.cards.heard({ ...t.sent[0], result: { total: 21, label: "<img>", good: true } }, "kyra"); await host.run(0); assert.ok(host.text(0).includes("21|Success"));
  host.cards.heard({ ...t.sent[0], result: { total: 2, label: "Failure", good: false } }, "kyra"); await host.run(0); assert.ok(host.text(0).includes("21|Success"), "once");
});
test("the GM rolls for all the NPCs at once without dialogs; the hidden one in secret, a player's creature not", async () => {
  const t = table(); for (const k of [t.token("kyra", { pc: true }), t.token("gob"), t.token("shade", { hidden: true }), t.token("cart", { type: "vehicle" })]) t.cards.caught(t.region, t.trap, k); await t.run(200);
  assert.ok(t.text(0).includes("DC 18")); await t.press("Roll for NPCs", 0); const saves = t.did.map(([, o]) => o); assert.equal(saves.length, 2); assert.ok(saves.every((o) => o.fast)); assert.deepEqual(saves.map((o) => o.secret), [false, true]);
  assert.ok(!t.text(0).includes("Roll for NPCs")); await t.press("Reflex save", 0); assert.equal(t.did.length, 3); assert.equal(t.did[2][1].fast, false);
  await t.press("Roll damage2d6 fire", 0); assert.equal(t.did[3][0], "damage");
});
test("a save called off can be made again; nothing is rolled twice at once", async () => { const t = table({ result: null }); t.cards.caught(t.region, t.trap, t.token("a")); await t.run(200); await t.press("Reflex save", 0); assert.ok(t.text(0).includes("Reflex save")); });
test("damage alone has no saves, a card for the GM is whispered, and Crucible's hazard rolls for everyone", async () => {
  const d = table({ asks: "damage", show: "gm" }); d.cards.caught(d.region, d.trap, d.token("a")); await d.run(200); assert.ok(!d.text(0).includes("save")); assert.deepEqual(d.messages.get("m0").whisper, ["g"]);
  const c = table({ system: "crucible" }); c.cards.caught(c.region, c.trap, c.token("a")); c.cards.caught(c.region, c.trap, c.token("b", { pc: true })); await c.run(200); assert.ok(!c.text(0).includes("Roll damage")); await c.press("Roll for everyone caught", 0); assert.equal(c.did[0][1].actors.length, 2); assert.ok(!c.text(0).includes("Roll for everyone caught"));
});
test("a plain message is left alone", () => { const t = table(); t.cards.render({ flags: {} }, { querySelector: () => assert.fail() }); });
test("Crucible's one roll for everyone is for GMs only when someone hidden is among them", async () => {
  for (const hidden of [false, true]) { const c = table({ system: "crucible" }); c.cards.caught(c.region, c.trap, c.token("a", { pc: true })); c.cards.caught(c.region, c.trap, c.token("shade", { hidden })); await c.run(200); await c.press("Roll for everyone caught", 0); assert.equal(c.did[0][1].secret, hidden); }
});
test("a roll kept from players leaves nothing in their chat, until a GM shows it to them", () => {
  const shown = (gm, whisper) => { const html = { hidden: false, style: {}, querySelector: () => null }; table({ gm }).cards.render({ flags: { animater: { trapSecret: true } }, whisper }, html); return html.style.display !== "none"; };
  assert.deepEqual([shown(false, ["g"]), shown(true, ["g"]), shown(false, [])], [false, true, true]);
});
test("a trap of the welcome tour's practice scene puts no card in the table's chat", async () => {
  const t = table({ spared: (region) => region.id === "r" }); t.cards.caught(t.region, t.trap, t.token("a")); await t.run(200); assert.equal(t.messages.size, 0);
});
test("the card shows the trap as it was, drawn now or later, and the DC to the GM alone and once", async () => {
  const asked = []; let late; const t = table({ picture: (look, then) => { asked.push(look); late = then; return null; } }); for (const n of ["a", "b"]) t.cards.caught(t.region, { ...t.trap, colour: "violet" }, t.token(n)); await t.run(200);
  const nodes = t.nodes(0), pic = nodes.find((n) => n.className.includes("an-trap-card-pic")); assert.equal(asked[0].colour, "violet"); assert.ok(!("rolls" in asked[0]) && !("sets" in asked[0])); assert.ok(!pic.src); late("data:pic"); assert.equal(pic.src, "data:pic"); late(null); assert.equal(pic.src, "data:pic");
  assert.equal(nodes.filter((n) => n.textContent === "DC 18").length, 1); assert.equal(nodes.filter((n) => n.src?.endsWith?.(".webp")).length, 2);
});
test("a creature whose name is kept from players has its picture kept too", async () => {
  const host = table(), gob = host.token("gob"), kyra = host.token("kyra", { pc: true }); for (const k of [gob, kyra]) host.cards.caught(host.region, host.trap, k); await host.run(200);
  const t = table({ gm: false }); for (const [k, v] of host.docs) t.docs.set(k, v); t.messages.set("m0", host.messages.get("m0")); assert.deepEqual(t.nodes(0).filter((n) => n.src).map((n) => n.src), ["kyra.webp"]);
});
test("a player's card follows the system's own word on DCs and outcomes; the GM's shows all", async () => {
  const seen = async (system, set, gm = false) => { const host = table({ system }), kyra = host.token("kyra", { pc: true, mine: true }); host.cards.caught(host.region, host.trap, kyra); await host.run(200); host.messages.get("m0").flags.animater.trapCard.who[0].result = { total: 23, label: "Success", good: true };
    const t = table({ system, gm, setting: (key) => { if (!(key in set)) throw new Error("no such setting"); return set[key]; } }); t.docs.set(kyra.uuid, kyra); t.messages.set("m0", host.messages.get("m0")); const said = t.text(0), got = t.nodes(0).find((n) => n.className.includes("an-trap-card-got")); assert.ok(said.includes("23")); return [/DC \d/.test(said), said.includes("Success"), /an-good|an-poor/.test(got.className)]; };
  for (const system of ["pf2e", "sf2e"]) { assert.deepEqual(await seen(system, { metagame_showDC: false, metagame_showResults: false }), [false, false, false]); assert.deepEqual(await seen(system, { metagame_showDC: true, metagame_showResults: true }), [true, true, true]); assert.deepEqual(await seen(system, { metagame_showDC: false, metagame_showResults: false }, true), [true, true, true]); }
  assert.deepEqual(await seen("dnd5e", { challengeVisibility: "none" }), [false, false, false]); assert.deepEqual(await seen("dnd5e", { challengeVisibility: "player" }), [false, true, true]); assert.deepEqual(await seen("dnd5e", { challengeVisibility: "all" }), [true, true, true]);
});
test("a card drawn again has its picture at once", async () => {
  let asked = 0; const t = table({ picture: () => { asked++; return "data:pic"; } }); t.cards.caught(t.region, t.trap, t.token("a")); await t.run(200); const eye = globalThis.IntersectionObserver; t.nodes(0);
  globalThis.IntersectionObserver = class { observe() {} disconnect() {} }; try { assert.equal(t.nodes(0).find((n) => n.className.includes("an-trap-card-pic")).src, "data:pic"); assert.equal(asked, 1); } finally { globalThis.IntersectionObserver = eye; }
});
