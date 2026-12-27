import test from "node:test";
import assert from "node:assert/strict";
import { hazardRows, hazardItems, offersHazard, savedLook } from "../../scripts/ui/hazard-window.mjs";
import { cleanTrap, trapDefaults } from "../../scripts/engines/traps/trap-model.mjs";

const make = (tag) => ({ tagName: tag.toUpperCase(), className: "", textContent: "", children: [], attrs: {}, listeners: {}, style: {}, append(...k) { for (const c of k) if (c && typeof c === "object") this.children.push(c); }, setAttribute(k, v) { this.attrs[k] = v; }, addEventListener(n, f) { (this.listeners[n] ??= []).push(f); }, classList: { add() {}, toggle() {} }, dataset: {} });
globalThis.document = { createElement: make };
const walk = function* (n) { yield n; for (const c of n.children ?? []) yield* walk(c); };
const all = (nodes) => [nodes].flat().flatMap((n) => [...walk(n)]), by = (nodes, k, v) => all(nodes).find((n) => n.attrs[k] === v);
const click = (n) => { for (const f of n.listeners.click ?? []) f({ stopPropagation() {} }); }, change = (n, v) => { n.value = v; for (const f of n.listeners.change ?? []) f(); };
const item = (id, name, type, look, sort = 0) => ({ id, name, type, sort, flags: look ? { animater: { hazardLook: look } } : {} });
const actor = { type: "hazard", name: "Dart Hall", items: [item("e", "Wand", "equipment"), item("b", "Volley", "action", null, 2), item("a", "Dart", "melee", { kind: "net", metal: "rust" }, 1), item("c", "Speed", "action", { kind: "none" }, 3)] };
const auto = (i) => (i.name === "Volley" ? trapDefaults("darts") : null);
const open = (over = {}) => {
  const saved = [], played = [], shut = [];
  const rows = hazardRows({ actor, lookOf: (i) => { const mine = i.flags.animater?.hazardLook; return mine?.kind === "none" ? { trap: null, own: true } : mine ? { trap: cleanTrap(mine), own: true } : { trap: auto(i), own: false }; }, autoOf: auto, opened: new Set(), toggle: (id) => shut.push(id), save: (i, look) => saved.push([i.id, look]), play: (i, trap) => played.push([i.id, trap.kind]), controls: { mine: [{ name: "Old faithful", trap: { kind: "jet", colour: "blue" } }], recipes: [] }, ...over });
  return { rows, saved, played, shut };
};

test("lists every strike and action", () => {
  assert.deepEqual(hazardItems(actor).map((i) => i.name), ["Dart", "Volley", "Speed"]);
  const { rows } = open(); assert.equal(rows.length, 3); const said = all(rows).map((n) => n.textContent).join("|");
  assert.match(said, /Dart\|Strike/); assert.match(said, /Volley\|Action/);
  assert.equal(all(by(rows, "aria-label", "Look of Volley")).find((o) => o.value === "auto").textContent, "Darts (auto)"); assert.equal(all(by(rows, "aria-label", "Look of Speed")).find((o) => o.value === "auto").textContent, "None (auto)");
  const chosen = (name) => all(by(rows, "aria-label", `Look of ${name}`)).find((o) => o.selected)?.value; assert.equal(chosen("Volley"), "auto"); assert.equal(chosen("Dart"), "net"); assert.equal(chosen("Speed"), "none");
});
test("Auto clears the saved choice", () => {
  const { rows, saved } = open(); change(by(rows, "aria-label", "Look of Dart"), "auto"); assert.deepEqual(saved, [["a", null]]);
  change(by(rows, "aria-label", "Look of Volley"), "none"); assert.deepEqual(saved[1], ["b", { kind: "none" }]);
  change(by(rows, "aria-label", "Look of Volley"), "pit"); assert.deepEqual(saved[2], ["b", trapDefaults("pit")]);
  change(by(rows, "aria-label", "Look of Volley"), "mine:0"); assert.equal(saved[3][1].kind, "jet"); assert.equal(saved[3][1].colour, "blue");
});
test("a saved look leaves nothing of the one before it, since Foundry only ever adds", () => {
  assert.deepEqual(savedLook({ kind: "net", metal: "rust" }, trapDefaults("net")), { kind: "net", metal: "wood" });
  assert.deepEqual(savedLook({ kind: "net", metal: "rust" }, { kind: "none" }), { kind: "none" });
});
test("only a GM gets the button, and only on a hazard", () => {
  assert.equal(offersHazard({ type: "hazard" }, true), true); assert.equal(offersHazard({ type: "hazard" }, false), false); assert.equal(offersHazard({ type: "npc" }, true), false); assert.equal(offersHazard(null, true), false);
});
test("Play shows it without rolling", () => {
  const { rows, played, saved } = open(); click(by(rows, "aria-label", "Play Dart")); assert.deepEqual(played, [["a", "net"]]); assert.equal(saved.length, 0);
  assert.equal(by(rows, "aria-label", "Play Speed").disabled, true, "nothing to play"); assert.equal(by(rows, "aria-label", "Customize Speed").disabled, true);
});
test("Customize opens the look's own settings, without when it goes off", () => {
  const { rows, shut } = open(); assert.equal(by(rows, "aria-label", "Made of"), undefined); click(by(rows, "aria-label", "Customize Dart")); assert.deepEqual(shut, ["a"]);
  const wide = open({ opened: new Set(["a"]) }); assert.ok(by(wide.rows, "aria-label", "Made of")); assert.equal(by(wide.rows, "aria-label", "When"), undefined);
  change(by(wide.rows, "aria-label", "Made of"), "bronze"); assert.equal(wide.saved[0][0], "a"); assert.equal(wide.saved[0][1].metal, "bronze");
});
test("a cage and a dividing wall are not offered: they are real walls, and a sheet has no place for them", async () => {
  const { TRAP_KINDS } = await import("../../scripts/engines/traps/trap-model.mjs"), { hazardRows } = await import("../../scripts/ui/hazard-window.mjs");
  const rows = hazardRows({ actor, lookOf: () => ({ trap: null, own: false }), autoOf: () => null, opened: new Set(), toggle() {}, save() {}, play() {}, controls: { mine: [{ name: "My cage", trap: { kind: "cage" } }, { name: "My pit", trap: { kind: "pit" } }] } }), names = all(rows).map((n) => n.textContent);
  assert.ok(names.includes("Falling snakes")); assert.ok(names.includes("My pit")); for (const gone of ["Cage", "Dividing wall", "My cage"]) assert.ok(!names.includes(gone), gone); assert.equal(TRAP_KINDS.filter((k) => names.includes(k.name)).length, TRAP_KINDS.length - 2);
});
