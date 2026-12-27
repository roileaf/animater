import test from "node:test";
import assert from "node:assert/strict";
import { createFloatingText, hitNote, hudCover, isHarm } from "../../scripts/shell/floating-text.mjs";

const settle = () => new Promise((r) => setTimeout(r, 5));
function table({ settings = {}, core = true, modules = [], isGM = true, quality = "full", playerOwned = false, systemId = "pf2e", system = {}, drawable = true } = {}) {
  const values = { floatingText: true, floatingTextLocal: true, floatingTextMonsterDamage: "number", floatingTextMonsterConditions: true, floatingTextMisses: true, floatingTextStyles: {}, ...settings };
  const made = [], native = [], shown = [], sent = [], handlers = {};
  class Token { constructor() { Object.assign(this, { id: "t", document: { id: "t", isSecret: false, hidden: false }, isVisible: true, visible: true, actor: { hasPlayerOwner: playerOwned, system: { attributes: { hp: { value: 5, max: 40 } } } } }); } showFloatyText(arg) { native.push(arg); } }
  const token = new Token(), canvas = { ready: true, scene: { id: "s" }, interface: {}, tokens: { get: (id) => (id === "t" ? token : null) }, app: { renderer: {} } };
  const game = { system: { id: systemId }, user: { id: "me", isGM }, modules: { get: (id) => ({ active: modules.includes(id) }) }, settings: { get: (ns, k) => { if (k === "scrollingStatusText") return core; if (ns === systemId && k in system) return system[k]; throw new Error(`no setting ${k}`); } }, i18n: { localize: (k) => k }, socket: { emit: (...a) => sent.push(a) } };
  const hooks = { on: (n, f) => { (handlers[n] ??= []).push(f); return f; }, off() {} };
  const stage = { show: (v) => { if (drawable === "throws") throw new Error("lost"); if (drawable) shown.push(v); return drawable; }, dropToken: (id) => shown.push(`drop ${id}`), clear: () => shown.push("clear"), programs: () => [], count: () => 0 };
  const text = createFloatingText({ id: "animater", setting: (k) => values[k], quality: () => quality, game, hooks, CONFIG: { Token: { objectClass: Token } }, canvas: () => canvas, makeStage: (host) => { made.push(host); return stage; }, warm: () => {} });
  text.install();
  return { made, text, token, values, native, shown, sent, handlers, canvas };
}
const hit = async (t) => { t.token.showFloatyText(-7); await settle(); };

test("a hit is ours: drawn once, the system's own text not at all", async () => {
  const t = table(); await hit(t);
  assert.deepEqual([t.shown.map((v) => v.text), t.native.length], [["7"], 0]);
});
test("off, off on this screen, off in Foundry, or no visuals at all: nothing is taken over", async () => {
  for (const over of [{ settings: { floatingText: false } }, { settings: { floatingTextLocal: false } }, { core: false }, { quality: "off" }]) {
    const t = table(over); await hit(t); t.text.attack({ type: "attack", id: "x", sceneId: "s", targetOutcomes: { t: "failure" } });
    assert.deepEqual([t.shown.length, t.native.length], [0, 1], JSON.stringify(over));
  }
});
test("PF2e RPG Numbers keeps the numbers; conditions stay ours", async () => {
  const t = table({ modules: ["pf2e-rpg-numbers"] }); await hit(t); t.token.showFloatyText({ create: { type: "condition", slug: "prone", name: "Prone", system: {} } }); await settle();
  assert.deepEqual([t.shown.map((v) => v.text), t.native], [["Prone"], [-7]]);
});
test("a setting changed in play counts for the next text", async () => {
  const t = table({ isGM: false }); await hit(t); t.values.floatingTextMonsterDamage = "word"; await hit(t); t.values.floatingTextMonsterDamage = "none"; await hit(t);
  t.values.floatingTextStyles = { untyped: { size: 150 } }; t.values.floatingTextMonsterDamage = "number"; await hit(t);
  assert.deepEqual(t.shown.map((v) => v.text), ["7", "Wounded", "7"]); assert.equal(t.shown.at(-1).style.size, 150);
  assert.equal(t.native.length, 0, "a number kept from the players is not given away by the system's own text");
});
test("a player's own character shows its numbers whatever monsters show", async () => {
  const t = table({ isGM: false, playerOwned: true, settings: { floatingTextMonsterDamage: "none", floatingTextMonsterConditions: false } }); await hit(t);
  assert.equal(t.shown[0].text, "7");
});
test("numbers turned off for the table: nobody reads one, on any creature or from the system, and the rest still shows", async () => {
  for (const over of [{ isGM: true }, { isGM: true, playerOwned: true }, { isGM: false }, { isGM: false, playerOwned: true }]) for (const floatingTextLocal of [true, false]) {
    const t = table({ ...over, settings: { floatingTextNumbers: false, floatingTextLocal } }), why = JSON.stringify({ ...over, floatingTextLocal });
    await hit(t); t.token.showFloatyText(4); await settle();
    assert.deepEqual([t.shown.length, t.native], [0, []], why);
    t.token.showFloatyText({ create: { type: "condition", slug: "prone", name: "Prone", system: {} } }); await settle();
    t.text.attack({ type: "attack", id: "x", sceneId: "s", targetOutcomes: { t: "failure" } });
    assert.deepEqual(t.shown.map((v) => v.text), floatingTextLocal ? ["Prone", "Miss"] : [], why);
    assert.equal(t.native.length, floatingTextLocal ? 0 : 1, "conditions go back to the system on a screen without ours");
  }
  const off = table({ settings: { floatingText: false, floatingTextNumbers: false } }); await hit(off); assert.deepEqual(off.native, [-7], "floating text off: all the system's own");
  const styles = table({ settings: { floatingTextNumbers: false } }), fact = { kind: "damage", type: "fire", amount: 20, max: 40 };
  assert.deepEqual([styles.text.test("t", fact), styles.text.test("t", fact, undefined, { asPlayer: true })], [true, false], "the style window can still try one");
});
test("a miss shows here once and is sent to the others; a private one is not", () => {
  const t = table(), ev = { type: "attack", id: "chat:1", sceneId: "s", targetOutcomes: { t: "failure" } };
  t.text.attack(ev); t.text.attack(ev); t.text.attack({ ...ev, id: "chat:2", private: true });
  assert.deepEqual([t.shown.map((v) => v.text), t.sent.length, t.sent[0][0]], [["Miss"], 1, "module.animater"]);
});
test("a miss turned off for the table is neither shown nor sent; one on another scene is only sent", () => {
  const ev = { type: "attack", id: "chat:1", sceneId: "s", targetOutcomes: { t: "failure" } };
  const off = table({ settings: { floatingTextMisses: false } }); off.text.attack(ev); assert.deepEqual([off.shown.length, off.sent.length], [0, 0]);
  const away = table(); away.text.attack({ ...ev, sceneId: "z" }); assert.deepEqual([away.shown.length, away.sent.length], [0, 1]);
  const mute = table({ settings: { floatingTextLocal: false } }); mute.text.attack(ev); assert.deepEqual([mute.shown.length, mute.sent.length], [0, 1], "off on the roller's screen only");
});
test("another screen's miss plays here, and nothing plays for a token that is not here", () => {
  const t = table(), packet = { type: "float-text", id: "chat:9", userId: "u1", sceneId: "s", facts: [{ tokenId: "t", kind: "miss" }, { tokenId: "gone", kind: "miss" }] };
  t.text.heard(packet, "u1"); t.text.heard(packet, "u2"); assert.deepEqual(t.shown.map((v) => v.text), ["Miss"]);
});
test("a try can show what a player would read, on the GM's own screen", () => {
  const t = table({ settings: { floatingTextMonsterDamage: "word" } }), fact = { kind: "damage", type: "fire", amount: 20, max: 40 };
  assert.equal(t.text.test("t", fact), true); assert.equal(t.text.test("t", fact, undefined, { asPlayer: true }), true); t.values.floatingTextMonsterDamage = "none"; assert.equal(t.text.test("t", fact, undefined, { asPlayer: true }), false);
  assert.equal(t.shown.length, 2); assert.equal(t.shown[0].text, "20"); assert.notEqual(t.shown[1].text, "20");
});
test("a scene leaving clears, a token leaving takes its texts", () => {
  const t = table(); t.handlers.canvasTearDown[0](); t.handlers.deleteToken[0]({ id: "t" }); assert.deepEqual(t.shown, ["clear", "drop t"]);
});
test("what the update carries: type, critical and attacker, but never a private critical or a hidden attacker", () => {
  const now = Date.now(), roll = (over) => ({ at: now, type: "fire", crit: true, sourceTokenId: "a", tokenIds: new Set(["t"]), actorIds: new Set(), ...over }), ids = { actorId: "x", tokenId: "t" };
  assert.deepEqual(hitNote([roll()], ids, () => false), { type: "fire", crit: true, sourceTokenId: "a" });
  assert.deepEqual(hitNote([roll({ quiet: true })], ids, () => false), { type: "fire", crit: false, sourceTokenId: "a" });
  assert.deepEqual(hitNote([roll()], ids, (id) => id === "a"), { type: "fire", crit: true, sourceTokenId: null });
  // D&D 5e: the applied damage names the type, the roll the critical and the attacker.
  assert.deepEqual(hitNote([roll({ type: "cold" }), roll({ type: "fire", crit: false, sourceTokenId: null, at: now + 1, tokenIds: new Set(), actorIds: new Set(["x"]) })], ids, () => false), { type: "fire", crit: true, sourceTokenId: "a" });
  assert.equal(hitNote([], ids, () => false), null);
});
test("made while the module loads, before Foundry has its game: it is read when installed", async () => {
  const shown = [], handlers = {}, text = createFloatingText({ id: "animater", setting: (k) => ({ floatingText: true, floatingTextLocal: true, floatingTextStyles: {} })[k], hooks: { on: (n, f) => { (handlers[n] ??= []).push(f); return f; }, off() {} }, canvas: () => ({ ready: true, tokens: { get: () => token } }), makeStage: () => ({ show: (v) => shown.push(v.text), clear() {} }), warm: () => {} });
  class Token { constructor() { Object.assign(this, { id: "t", document: { id: "t" }, visible: true, isVisible: true, actor: { system: { attributes: { hp: { value: 5, max: 40 } } } } }); } showFloatyText() { shown.push("system"); } }
  const token = new Token(), was = { game: globalThis.game, CONFIG: globalThis.CONFIG };
  Object.assign(globalThis, { CONFIG: { Token: { objectClass: Token } }, game: { system: { id: "pf2e" }, user: { id: "me", isGM: true }, modules: { get() {} }, settings: { get: () => true }, i18n: { localize: (k) => k } } });
  try { text.install(); token.showFloatyText(-7); await settle(); assert.deepEqual(shown, ["7"]); } finally { Object.assign(globalThis, was); }
});
test("one roll is told once for each creature: a later hit is not called critical because of it", () => {
  const now = Date.now(), crit = { at: now, type: "slashing", types: ["slashing"], crit: true, sourceTokenId: "a", tokenIds: new Set(["t", "u"]), actorIds: new Set() }, ids = { actorId: "x", tokenId: "t" }, no = () => false;
  const log = [crit]; assert.equal(hitNote(log, ids, no).crit, true); assert.equal(hitNote(log, ids, no), null);
  assert.equal(hitNote(log, { actorId: "y", tokenId: "u" }, no).crit, true, "the other creature it hit still hears of it");
  // D&D 5e: cold from somewhere else, just after a slashing critical was rolled and not yet applied.
  const cold = { at: now + 1, type: "cold", types: ["cold"], tokenIds: new Set(), actorIds: new Set(["x"]) };
  assert.deepEqual(hitNote([{ ...crit }, cold], ids, no), { type: "cold", crit: false, sourceTokenId: null });
});
test("only a change that hurts uses up a roll", () => {
  const actor = { system: { attributes: { hp: { value: 10, temp: 4 } } } }, hp = (o) => ({ system: { attributes: { hp: o } } });
  assert.deepEqual([{ value: 5 }, { value: 10, temp: 0 }, { temp: 1 }, { value: 12 }, { value: 10, temp: 8 }, { temp: 8 }, { max: 50 }].map((o) => isHarm(actor, hp(o), "dnd5e")), [true, true, true, false, false, false, false]);
  const dh = { type: "character", system: { resources: { hitPoints: { value: 2, max: 6 } } } };
  assert.deepEqual([3, 1].map((value) => isHarm(dh, { system: { resources: { hitPoints: { value } } } }, "daggerheart")), [true, false]);
});
test("D&D 5e works the same damage out more than once: a hand edit after it borrows none of the copies", () => {
  const now = Date.now(), copy = (at) => ({ at, type: "slashing", types: ["slashing"], tokenIds: new Set(), actorIds: new Set(["x"]) }), ids = { actorId: "x", tokenId: "t" }, no = () => false;
  const log = [copy(now - 2), copy(now - 1), copy(now)];
  assert.equal(hitNote(log, ids, no).type, "slashing"); assert.equal(hitNote(log, ids, no), null);
  // Two real rolls waiting for the same creature are two hits.
  const roll = (at, type) => ({ at, type, types: [type], sourceTokenId: "a", tokenIds: new Set(["t"]), actorIds: new Set(["x"]) }), two = [roll(now - 1, "fire"), roll(now, "cold")];
  assert.deepEqual([hitNote(two, ids, no).type, hitNote(two, ids, no).type], ["cold", "fire"]);
});

// What a system hides, and what the GM keeps back, stays hidden.
const missOf = (id) => ({ type: "attack", id, sceneId: "s", targetOutcomes: { t: "failure" } });
test("a miss the system hides from players shows on a GM's screen only", () => {
  for (const [systemId, hides] of [["dnd5e", { attackRollVisibility: "none" }], ["pf2e", { metagame_showResults: false }], ["sf2e", { metagame_showResults: false }]]) {
    const words = (over) => { const t = table({ systemId, system: hides, ...over }); t.text.attack(missOf("chat:1")); return t.shown.map((v) => v.text); };
    assert.deepEqual([words({ isGM: true }), words({ isGM: false })], [["Miss"], []], systemId);
    // PF2e's setting is about creatures no player owns; D&D 5e's about every attack.
    assert.deepEqual(words({ isGM: false, playerOwned: true }), systemId === "dnd5e" ? [] : ["Miss"], systemId);
  }
  for (const [systemId, system] of [["dnd5e", { attackRollVisibility: "hideAC" }], ["pf2e", { metagame_showResults: true }]]) { const t = table({ systemId, system, isGM: false }); t.text.attack(missOf("chat:1")); assert.equal(t.shown.length, 1, systemId); }
});
test("a number the GM keeps from players never falls back to the system's own text", async () => {
  const prone = { create: { type: "condition", slug: "prone", name: "Prone", system: {} } };
  for (const [name, over] of [["off on their screen", { settings: { floatingTextLocal: false } }], ["no visuals", { quality: "off" }], ["not drawable yet", { drawable: false }], ["a drawing error", { drawable: "throws" }]]) for (const kept of ["word", "none"]) {
    const t = table({ ...over, isGM: false, settings: { ...over.settings, floatingTextMonsterDamage: kept, floatingTextMonsterConditions: false } });
    await hit(t); t.token.showFloatyText(prone); await settle(); assert.deepEqual(t.native, [], `${name}, ${kept}`);
  }
  // Nothing is kept from a GM, from the creature's own player, or while the table has no floating text.
  for (const over of [{ isGM: true }, { isGM: false, playerOwned: true }]) { const t = table({ ...over, settings: { floatingTextLocal: false, floatingTextMonsterDamage: "none" } }); await hit(t); assert.deepEqual(t.native, [-7]); }
  const off = table({ isGM: false, settings: { floatingText: false, floatingTextMonsterDamage: "none" } }); await hit(off); assert.deepEqual(off.native, [-7]);
  // Numbers players may read still fall back.
  const open = table({ isGM: false, drawable: false }); await hit(open); assert.deepEqual(open.native, [-7]);
});
test("a blow aimed at one goblin is not told of another goblin of the same kind", () => {
  const now = Date.now(), no = () => false, crit = { at: now, type: "slashing", types: ["slashing"], crit: true, sourceTokenId: "f", tokenIds: new Set(["a"]), actorIds: new Set(["gob"]) };
  const fire = { at: now + 1, type: "fire", types: ["fire"], crit: false, sourceTokenId: "w", tokenIds: new Set(), actorIds: new Set() };
  assert.deepEqual(hitNote([crit, fire], { actorId: "gob", tokenId: "b" }, no), { type: "fire", crit: false, sourceTokenId: "w" });
  assert.equal(hitNote([crit], { actorId: "gob", tokenId: "b" }, no), null);
  // A linked actor is one creature, whichever of its tokens was targeted.
  assert.equal(hitNote([{ ...crit }], { actorId: "gob", tokenId: "b", linked: true }, no).crit, true);
});
test("PF2e names one target of a spell with a save: the others it catches hear of it too", () => {
  const now = Date.now(), no = () => false, fire = { at: now, type: "fire", types: ["fire"], crit: false, area: true, sourceTokenId: "w", tokenIds: new Set(["o"]), actorIds: new Set(["ogre"]) }, log = [fire];
  const want = { type: "fire", crit: false, sourceTokenId: "w" };
  for (const [actorId, tokenId] of [["ogre", "o"], ["gob", "a"], ["gob", "b"]]) assert.deepEqual(hitNote(log, { actorId, tokenId }, no), want, tokenId);
  assert.equal(hitNote(log, { actorId: "gob", tokenId: "a" }, no), null, "once each");
  // A creature with a blow of its own hears of that one.
  const blow = { ...fire, at: now - 5, area: false, type: "cold", types: ["cold"], sourceTokenId: "f", tokenIds: new Set(["c"]), actorIds: new Set(["gob"]) };
  assert.equal(hitNote([blow, { ...fire }], { actorId: "gob", tokenId: "c" }, no).type, "cold");
});
test("harm that only Stamina points or temporary Stamina take is harm", () => {
  const pf = { system: { attributes: { hp: { value: 10, temp: 0, sp: { value: 6 } } } } }, sp = (value) => ({ system: { attributes: { hp: { sp: { value } } } } });
  assert.deepEqual([isHarm(pf, sp(2), "sf2e"), isHarm(pf, sp(6), "sf2e"), isHarm(pf, sp(9), "pf2e")], [true, false, false]);
  const ds = { system: { stamina: { value: 10, temporary: 5 } } }, tmp = (temporary) => ({ system: { stamina: { temporary } } });
  assert.deepEqual([isHarm(ds, tmp(1), "draw-steel"), isHarm(ds, tmp(8), "draw-steel")], [true, false]);
});
test("what the token HUD covers is measured from its bars, whatever the zoom", () => {
  const box = (top, bottom) => ({ getBoundingClientRect: () => ({ top, bottom, height: bottom - top }), closest: () => null });
  const token = {}, bars = { bar1: box(330, 400), bar2: box(40, 90) };
  const buttons = [box(60, 90), box(420, 440), box(0, 0)];
  const element = { ...box(100, 300), offsetHeight: 100, offsetWidth: 200, querySelectorAll: () => buttons, querySelector: (q) => bars[q.match(/bar\d/)[0]] ?? null };
  const hud = { rendered: true, object: token, element };
  assert.deepEqual(hudCover(hud, token), { below: 50, above: 30 }); // drawn at twice its size
  assert.equal(hudCover(hud, {}), null); assert.equal(hudCover({ ...hud, rendered: false }, token), null); assert.equal(hudCover(undefined, token), null);
  element.offsetWidth = 100; assert.deepEqual(hudCover(hud, token), { below: 70, above: 30 }, "on a small creature a line reaches under the buttons beside it"); element.offsetWidth = 200;
  bars.bar1 = bars.bar2 = null; assert.deepEqual(hudCover(hud, token), { below: 0, above: 0 }, "a token without bars");
});
test("the stage is told where the GM wants conditions, as it stands at that moment", () => {
  const t = table(), at = t.made[0].conditionsAt; assert.equal(at(), "above");
  t.values.floatingTextConditionsAt = "on"; assert.equal(at(), "on");
});
