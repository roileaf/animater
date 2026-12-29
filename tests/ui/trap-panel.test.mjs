import test from "node:test";
import assert from "node:assert/strict";
import { regionKindOf, kindFlags, panelSections, moreSections, summaryOf } from "../../scripts/ui/region-panel-model.mjs";
import { TRAP_KINDS, FORM_NAMES, cleanTrap, trapDefaults, trapName, trapUpdate } from "../../scripts/engines/traps/trap-model.mjs";
import { trapSections, trapFoot } from "../../scripts/ui/trap-panel.mjs";

const make = (tag) => ({ tagName: tag.toUpperCase(), className: "", textContent: "", children: [], attrs: {}, listeners: {}, style: {}, append(...k) { for (const c of k) if (typeof c === "object") this.children.push(c); }, setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return this.attrs[k] ?? null; }, addEventListener(t, f) { (this.listeners[t] ??= []).push(f); } });
globalThis.document = { createElement: make };
const walk = function* (n) { yield n; for (const c of n.children ?? []) yield* walk(c); };
const all = (nodes) => nodes.flatMap((n) => [...walk(n)]), text = (nodes) => all(nodes).map((n) => n.textContent).join("|");
const by = (nodes, k, v) => all(nodes).find((n) => n.attrs[k] === v), click = (n) => { for (const f of n.listeners.click ?? []) f({ stopPropagation() {} }); };
const change = (n, v) => { n.value = v; for (const f of n.listeners.change ?? []) f(); };
const open = (trap, over = {}) => { const saved = [], mine = []; const parts = trapSections({ trap: trap ? cleanTrap(trap) : null, save: (t) => saved.push(t), mine: [], saveMine: (t) => mine.push(t), dropMine: (i) => mine.push(["drop", i]), pickFile: (type, was, done) => done(`pick.${type}`), recipes: [["r1", "Boom"]], thumb: () => null, ...over }); return { parts, saved, mine }; };

test("a region with only a trap reads as a trap; a lava room with one stays lava", () => {
  assert.equal(regionKindOf({ trap: { kind: "pit" } }, undefined), "trap"); assert.equal(regionKindOf({ floor: "", trap: { kind: "pit" } }, "water"), "trap");
  assert.equal(regionKindOf({ floor: "lava", trap: { kind: "pit" } }, "lava"), "lava"); assert.equal(regionKindOf({ trap: { kind: "pit" } }, "water"), "water"); assert.equal(regionKindOf({ indoors: true, trap: { kind: "pit" } }), "indoors");
  assert.deepEqual(panelSections("trap", { trap: { kind: "pit" } }).map((s) => s.id), ["trap", "trapGoes", "trapRolls", "trapWall", "trapSets", "trapLook"]);
  assert.ok(panelSections("lava", { floor: "lava", trap: { kind: "pit" } }, "lava").some((s) => s.id === "trapGoes"));
});
test("None takes the trap off; going from trap to ground keeps it", () => {
  const own = { floor: "", trap: { kind: "pit" }, trapState: { is: "off", n: 0, token: null } };
  assert.equal(kindFlags("none", own)["-=trap"], null); assert.equal(kindFlags("none", own)["-=trapState"], null);
  assert.ok(!("trap" in kindFlags("ground", own))); assert.equal(regionKindOf({ ...own, ...kindFlags("ground", own) }, "grass"), "ground");
  const made = kindFlags("trap", { floor: "lava", cavern: "webs", indoors: true, overWater: true }); assert.deepEqual(made.trap, { kind: "spikes" }); assert.equal(regionKindOf(made, "grass"), "trap");
  assert.ok(!("trap" in kindFlags("trap", { floor: "grass", trap: { kind: "pit" } })));
});
test("other kinds are offered only the trap itself under More sections", () => {
  assert.deepEqual(moreSections("lava", { floor: "lava" }).map((s) => s.id).filter((id) => id.startsWith("trap")), ["trap"]);
  assert.equal(moreSections("lava", { floor: "lava", trap: { kind: "pit" } }).some((s) => s.id.startsWith("trap")), false);
});
test("the headings say what it is and when it goes off", () => {
  assert.equal(summaryOf("trap", { trap: { kind: "jet" } }), "Flame jet"); assert.equal(summaryOf("trapGoes", { trap: { kind: "jet", after: "reset" } }), "stepped on · resets");
  assert.equal(summaryOf("trapGoes", { trap: { kind: "jet", when: "always" } }), "always on"); assert.equal(summaryOf("trap", {}), "None");
});
test("each look shows only the settings it uses", () => {
  const names = { metal: "Made of", colour: "Colour", energy: "Bursts into", bottom: "At the bottom", from: "Drag the ring", comes: "The other end", art: "Picture", enter: "Appears", form: "Shape", liquid: "Liquid", leaves: "Then they", ends: "Falls along", turn: "Turned" }, stone = ["divider", "plate"];
  for (const k of TRAP_KINDS) { const said = text(open({ kind: k.id }).parts.custom); for (const [use, plain] of Object.entries(names)) { const name = use === "form" ? FORM_NAMES[k.id] ?? plain : plain; assert.equal(said.includes(name), k.uses.includes(use) && !(use === "metal" && stone.includes(k.id)) && !(use === "form" && k.id === "falls"), `${k.id}: ${name}`); } assert.equal(/How many|Strength/.test(said), k.uses.includes("amount"), k.id); }
});
test("a plant's jaws are made of no metal", () => { assert.ok(text(open({ kind: "jaws" }).parts.custom).includes("Made of")); assert.ok(!text(open({ kind: "jaws", form: "plant" }).parts.custom).includes("Made of")); });
test("always on hides who, waits and afterwards", () => {
  const step = text(open({ kind: "gas" }).parts.goes), always = text(open({ kind: "gas", when: "always" }).parts.goes);
  for (const word of ["Anyone", "Waits first", "Afterwards"]) { assert.ok(step.includes(word)); assert.ok(!always.includes(word)); }
  assert.ok(!step.includes("Resets after")); assert.ok(text(open({ kind: "gas", after: "reset" }).parts.goes).includes("Resets after")); assert.ok(!text(open({ kind: "gas", when: "say" }).parts.goes).includes("Anyone"));
});
test("picking a look starts it from that look's own settings, keeping when it goes off", () => {
  const { parts, saved } = open({ kind: "spikes", metal: "rust", after: "once", by: "pc" }); click(by(parts.trap, "data-trap", "gas"));
  assert.deepEqual(saved, [{ ...trapDefaults("gas"), after: "once", by: "pc" }]);
});
test("saving my trap stores it; picking it puts it on the region; deleting it does not pick it", () => {
  const a = open({ kind: "pit", metal: "rust" }); click(by(a.parts.custom, "data-do", "save")); assert.equal(a.mine[0].metal, "rust");
  const b = open({ kind: "spikes" }, { mine: [{ name: "Old pit", trap: { kind: "pit", metal: "rust", speed: 99 } }] }); click(by(b.parts.trap, "data-mine", "0")); assert.deepEqual(b.saved, [cleanTrap({ kind: "pit", metal: "rust", speed: 99 })]);
  click(by(b.parts.trap, "data-drop", "0")); assert.deepEqual(b.mine, [["drop", 0]]); assert.equal(b.saved.length, 1);
});
test("choosing a sound file asks for one, and it is shown", () => {
  const { parts, saved } = open({ kind: "pit" }); change(by(parts.custom, "aria-label", "Sound"), "file"); assert.equal(saved[0].sound, "file"); assert.equal(saved[0].soundFile, "pick.audio");
  assert.ok(text(open({ kind: "pit", sound: "file", soundFile: "worlds/x/boom.ogg" }).parts.custom).includes("boom.ogg"));
});
test("a hazard sheet's trap has no when, and a trapless region only the picker", () => {
  assert.deepEqual(open({ kind: "pit" }, { onSheet: true }).parts.goes, []); assert.ok(!text(open({ kind: "darts" }, { onSheet: true }).parts.custom).includes("Drag the ring")); const none = open(null); assert.ok(none.parts.trap.length); assert.deepEqual([none.parts.goes, none.parts.custom], [[], []]);
});
test("Reset is off until it has gone off; Disarm reads Arm once disarmed", () => {
  const foot = (is, trap = { kind: "pit" }) => { const did = [], nodes = trapFoot({ trap: cleanTrap(trap), state: { is }, act: (a) => did.push(a) }); return { did, nodes, get: (d) => by(nodes, "data-do", d) }; };
  assert.equal(foot("armed").get("reset").disabled, true); assert.equal(foot("sprung").get("reset").disabled, false); assert.equal(foot("sprung").get("setOff").disabled, true); assert.equal(foot("armed").get("setOff").disabled, false);
  const off = foot("off"); assert.ok(text(off.nodes).includes("Arm") && !text(off.nodes).includes("Disarm")); click(off.get("arm")); assert.deepEqual(off.did, ["arm"]);
  assert.equal(foot("armed", { kind: "gas", when: "always" }).get("setOff").disabled, true);
  assert.ok(text(foot("armed").nodes).includes("Players see nothing until it goes off. Someone reading Foundry's own data could still find it."));
});
test("a setting put back to its usual value is written, as Foundry only adds to what is saved", () => {
  assert.deepEqual(trapUpdate({ kind: "pit", metal: "rust", speed: 2 }, cleanTrap({ kind: "pit", speed: 1.5 })), { kind: "pit", metal: "dark", speed: 1.5 });
  assert.deepEqual(trapUpdate(undefined, cleanTrap({ kind: "pit" })), { kind: "pit" });
});
test("whether it goes on with nobody in it is asked only where a trap stays", () => {
  const word = "Keeps going when empty"; for (const [trap, shown] of [[{ kind: "jet" }, true], [{ kind: "jet", when: "say" }, true], [{ kind: "jet", after: "reset" }, false], [{ kind: "jet", after: "once" }, false], [{ kind: "jet", when: "always" }, false]]) assert.equal(text(open(trap).parts.goes).includes(word), shown, JSON.stringify(trap));
  assert.equal(cleanTrap({ kind: "jet" }).empty, true); assert.equal(cleanTrap({ kind: "jet", empty: false }).empty, false); const { parts, saved } = open({ kind: "spikes", empty: false }); click(by(parts.trap, "data-trap", "gas")); assert.equal(saved[0].empty, false);
});
test("the circle's size is set only where there is a circle, and not on a hazard's sheet", () => {
  for (const [trap, over, shown] of [[{ kind: "flood" }, {}, true], [{ kind: "jet" }, {}, true], [{ kind: "darts" }, {}, true], [{ kind: "gas" }, {}, false], [{ kind: "flood" }, { onSheet: true }, false]]) assert.equal(text(open(trap, over).parts.custom).includes("Circle size"), shown, JSON.stringify(trap));
  assert.equal(cleanTrap({ kind: "flood", mouth: 99 }).mouth, 6); assert.equal(trapDefaults("jet").mouth, 0.4); assert.equal(trapDefaults("flood").mouth, 1);
});
test("pausing the game is offered wherever a trap can go off, off at first, and kept from look to look", () => {
  const word = "Pause game when triggered"; for (const [trap, shown] of [[{ kind: "jet" }, true], [{ kind: "jet", when: "say" }, true], [{ kind: "jet", after: "reset" }, true], [{ kind: "jet", after: "once" }, true], [{ kind: "jet", when: "always" }, false]]) assert.equal(text(open(trap).parts.goes).includes(word), shown, JSON.stringify(trap));
  assert.equal(cleanTrap({ kind: "jet" }).pause, false); assert.equal(cleanTrap({ kind: "jet", pause: "yes" }).pause, false); const { parts, saved } = open({ kind: "spikes", pause: true }); click(by(parts.trap, "data-trap", "gas")); assert.equal(saved[0].pause, true);
});
test("only what is made of metal asks which; a huge boulder is one", () => {
  const says = (trap) => text(open(trap).parts.custom); assert.ok(says({ kind: "divider", form: "portcullis" }).includes("Made of")); assert.ok(says({ kind: "plate", form: "metal" }).includes("Made of")); assert.ok(says({ kind: "rocks" }).includes("How many")); assert.ok(!says({ kind: "rocks", form: "boulder" }).includes("How many"));
});
test("a cage and a dividing wall are never always on, and say nothing of being empty; a hazard's sheet has neither", () => {
  for (const kind of ["cage", "divider"]) { const goes = text(open({ kind }).parts.goes); assert.ok(!goes.includes("Always")); assert.ok(!goes.includes("Keeps going when empty")); assert.ok(goes.includes("Pause game when triggered")); }
  const has = (over) => ["cage", "divider"].filter((kind) => by(open({ kind: "spikes" }, over).parts.trap, "data-trap", kind)); assert.deepEqual(has({}), ["cage", "divider"]); assert.deepEqual(has({ onSheet: true }), []);
});
test("a named liquid is as thick as it should be; any other colour keeps what was chosen", () => {
  const { parts, saved } = open({ kind: "splash", thick: true }); click(by(parts.custom, "aria-label", "Water")); assert.deepEqual([saved[0].liquid, saved[0].thick], ["#4f8fb8", false]);
  change(by(parts.custom, "aria-label", "Any other colour"), "#ff00aa"); assert.deepEqual([saved[1].liquid, saved[1].thick], ["#ff00aa", true]);
});

const wallsHere = (over = {}) => { const said = []; return { said, find: (id) => ({ a: { kind: "wall" }, d: { kind: "door" }, b: { kind: "wall", broken: true } })[id] ?? null, picking: false, pick: () => said.push("pick"), light: (id) => said.push(["light", id]), breaks: true, turnOn: () => said.push("on"), ...over }; };
test("Changes a wall comes with every trap, says what it does, and is not offered by itself", () => {
  assert.deepEqual(panelSections("trap", { trap: { kind: "pit" } }).map((s) => s.id), ["trap", "trapGoes", "trapRolls", "trapWall", "trapSets", "trapLook"]); assert.ok(panelSections("lava", { floor: "lava", trap: { kind: "pit" } }, "lava").some((s) => s.id === "trapWall"));
  assert.equal(moreSections("lava", { floor: "lava" }).some((s) => s.id === "trapWall"), false);
  assert.equal(summaryOf("trapWall", { trap: { kind: "pit" } }), "none"); assert.equal(summaryOf("trapWall", { trap: { kind: "pit", changes: [{ wall: "a", does: "slide" }, { wall: "d", does: "open" }] } }), "slides open · opens"); assert.equal(summaryOf("trapWall", { trap: { kind: "pit", changes: ["a", "b", "c"].map((wall) => ({ wall, does: "slide" })) } }), "3 walls");
});
test("each picked wall has its own choices and can be left alone again", () => {
  const walls = wallsHere(), { parts, saved } = open({ kind: "plate", changes: [{ wall: "a", does: "break" }, { wall: "d", does: "open" }] }, { walls });
  const cards = all(parts.wall).filter((n) => n.attrs["data-wall"]); assert.equal(cards.length, 2); assert.ok(text([cards[0]]).includes("Slides open") && !text([cards[0]]).includes("Shuts")); assert.ok(text([cards[1]]).includes("Shuts") && !text([cards[1]]).includes("Slides open"));
  click(all([cards[0]]).find((n) => n.textContent === "Slides open")); assert.deepEqual(saved.at(-1).changes.map((c) => c.does), ["slide", "open"]);
  click(by([cards[0]], "data-do", "leave")); assert.deepEqual(saved.at(-1).changes.map((c) => c.wall), ["d"]);
  click(by(parts.wall, "data-do", "pick")); assert.equal(walls.said.at(-1), "pick");
});
test("it says what a broken or a deleted wall is, offers Breakable props only when something is to break, and says so while picking", () => {
  const off = wallsHere({ breaks: false }), slides = open({ kind: "plate", changes: [{ wall: "a", does: "slide" }] }, { walls: off }), breaks = open({ kind: "plate", changes: [{ wall: "a", does: "break" }] }, { walls: off });
  assert.equal(by(slides.parts.wall, "data-do", "breakable"), undefined); click(by(breaks.parts.wall, "data-do", "breakable")); assert.deepEqual(off.said, ["on"]);
  const odd = text(open({ kind: "plate", changes: [{ wall: "gone", does: "slide" }, { wall: "b", does: "break" }] }, { walls: wallsHere() }).parts.wall); assert.ok(odd.includes("Deleted wall")); assert.ok(odd.includes("Broken"));
  assert.ok(text(open({ kind: "plate" }, { walls: wallsHere({ picking: true }) }).parts.wall).includes("Click it on the map"));
});
test("a full list picks no more, and one that is always on changes nothing", () => {
  const full = open({ kind: "plate", changes: Array.from({ length: 8 }, (_, i) => ({ wall: `w${i}`, does: "slide" })) }, { walls: wallsHere() }); assert.equal(by(full.parts.wall, "data-do", "pick"), undefined);
  const always = open({ kind: "gas", when: "always" }, { walls: wallsHere() }); assert.equal(by(always.parts.wall, "data-do", "pick"), undefined); assert.ok(text(always.parts.wall).includes("never goes off"));
});
test("its walls stay when the look changes, and one of the GM's own is still known as such", () => {
  const changes = [{ wall: "a", does: "slide", at: null }], { parts, saved } = open({ kind: "plate", changes }, { walls: wallsHere(), mine: [{ name: "M", trap: { kind: "pit" } }] });
  click(by(parts.trap, "data-trap", "darts")); assert.deepEqual(saved.at(-1).changes, changes); click(by(parts.trap, "data-mine", "0")); assert.deepEqual(saved.at(-1).changes, changes);
  assert.equal(by(open({ kind: "pit", changes }, { mine: [{ name: "M", trap: { kind: "pit" } }] }).parts.trap, "data-mine", "0").attrs["aria-pressed"], "true");
});
test("a wall that breaks says how much of it, and one switched to breaking starts with all of it", () => {
  const find = (id) => ({ a: { kind: "wall", holed: true }, w: { kind: "wall", holed: false }, d: { kind: "door", holed: false } })[id] ?? null, walls = wallsHere({ find });
  const { parts, saved } = open({ kind: "plate", changes: [{ wall: "a", does: "break", hole: "whole" }, { wall: "w", does: "break" }, { wall: "d", does: "break" }] }, { walls });
  const cards = all(parts.wall).filter((n) => n.attrs["data-wall"]); assert.deepEqual(cards.map((c) => text([c]).includes("Whole wall")), [true, false, false]); assert.ok(!text(parts.wall).includes("where you clicked"));
  click(all([cards[0]]).find((n) => n.textContent === "2 sq")); assert.deepEqual(saved.at(-1).changes[0], { wall: "a", does: "break", at: null, hole: 2 });
  const slides = open({ kind: "plate", changes: [{ wall: "a", does: "slide" }] }, { walls }); assert.ok(!text(slides.parts.wall).includes("Whole wall"));
  click(all(slides.parts.wall).find((n) => n.textContent === "Breaks")); assert.equal(slides.saved.at(-1).changes[0].hole, "whole");
  assert.ok(text(open({ kind: "plate", changes: [{ wall: "a", does: "break" }] }, { walls }).parts.wall).includes("where you clicked"));
});

const others = (over = {}) => { const said = []; return { said, find: (id) => ({ b: { name: "Blades", look: "Swinging blade" }, w: { name: "Fog", look: "Gas", always: true } })[id] ?? null, picking: false, pick: () => said.push("pick"), light: (id) => said.push(["light", id]), ...over }; };
test("Sets off others lists the traps picked, each with its letter, and lets one go again", () => {
  const traps = others(), { parts, saved } = open({ kind: "plate", sets: ["b", "gone", "w"] }, { traps }), cards = all(parts.sets).filter((n) => n.attrs["data-sets"]); assert.equal(cards.length, 3);
  assert.ok(text([cards[0]]).includes("A") && text([cards[0]]).includes("Blades") && text([cards[0]]).includes("Swinging blade")); assert.ok(text([cards[1]]).includes("Deleted trap")); assert.ok(text([cards[2]]).includes("always on"));
  click(by([cards[0]], "data-do", "unset")); assert.deepEqual(saved.at(-1).sets, ["gone", "w"]); click(by(parts.sets, "data-do", "pickTrap")); assert.equal(traps.said.at(-1), "pick");
  assert.ok(text(open({ kind: "plate" }, { traps: others({ picking: true }) }).parts.sets).includes("Click it on the map"));
});
test("a full list picks no more, one always on sets nothing off, and a hazard's sheet has none of it", () => {
  assert.equal(by(open({ kind: "plate", sets: [..."abcdefgh"] }, { traps: others() }).parts.sets, "data-do", "pickTrap"), undefined); assert.ok(text(open({ kind: "gas", when: "always" }, { traps: others() }).parts.sets).includes("never goes off")); assert.deepEqual(open({ kind: "plate" }, { traps: others(), onSheet: true }).parts.sets, []);
  assert.equal(summaryOf("trapSets", { trap: { kind: "pit" } }), "none"); assert.equal(summaryOf("trapSets", { trap: { kind: "pit", sets: ["a"] } }), "1 trap"); assert.equal(summaryOf("trapSets", { trap: { kind: "pit", sets: ["a", "b"] } }), "2 traps");
});
test("the traps it sets off stay when the look changes, and one of the GM's own is still known as such", () => {
  const { parts, saved } = open({ kind: "pit", sets: ["b"], heard: "once" }); click(by(parts.trap, "data-trap", "blade")); assert.deepEqual(saved[0].sets, ["b"]); assert.equal(saved[0].heard, "once");
  const mine = open({ kind: "pit", metal: "rust", sets: ["b"] }, { mine: [{ name: "Old", trap: { kind: "pit", metal: "rust" } }] }); assert.equal(by(mine.parts.trap, "data-mine", "0").attrs["aria-pressed"], "true");
});
test("how long it is heard is asked only of a trap whose sound goes on", () => {
  const said = (trap, over) => text(open(trap, over).parts.custom); assert.ok(said({ kind: "blade" }).includes("Heard")); assert.ok(said({ kind: "gas", when: "always" }).includes("Heard"));
  for (const t of [{ kind: "spikes" }, { kind: "blade", after: "once" }, { kind: "blade", sound: "none" }]) assert.ok(!said(t).includes("Heard"), JSON.stringify(t)); assert.ok(!said({ kind: "blade" }, { onSheet: true }).includes("Heard"));
  assert.ok(!said({ kind: "blade" }).includes("Falls silent after")); assert.ok(said({ kind: "blade", heard: "for" }).includes("Falls silent after"));
});
test("falling things are picked by picture, and each shows only what it can change", () => {
  const { parts, saved } = open({ kind: "falls" }, { thumb: (t) => `pic.${t.form}` }), said = text(parts.custom); assert.ok(said.includes("What falls")); for (const name of ["Spiders", "Snakes", "Log", "Chandelier", "Icicles", "Sand", "Bones"]) assert.ok(said.includes(name), name);
  const sand = by(parts.custom, "data-falls", "sand"); assert.equal(sand.children[0].src, "pic.sand"); click(sand); assert.equal(saved[0].form, "sand"); assert.equal(by(parts.custom, "data-falls", "spiders").attrs["aria-pressed"], "true");
  const has = (form, word) => text(open({ kind: "falls", form }).parts.custom).includes(word); assert.ok(has("spiders", "Run off")); assert.ok(!has("log", "Run off")); assert.ok(!has("chandelier", "How many")); assert.ok(has("sand", "How much")); assert.ok(!has("sand", "How many")); assert.ok(has("log", "Three"));
  assert.ok(has("snakes", "Slither off")); assert.equal(by(open({ kind: "snakes" }).parts.custom, "data-falls", "snakes").attrs["aria-pressed"], "true"); assert.equal(by(open({ kind: "snakes" }).parts.trap, "data-trap", "falls").attrs["aria-pressed"], "true"); assert.equal(summaryOf("trap", { trap: { kind: "snakes" } }), "Falling things");
});
test("what falls can warn first, and says so when it has no time to", () => {
  const goes = (trap) => text(open(trap).parts.goes); for (const kind of ["falls", "rocks", "snakes"]) assert.ok(goes({ kind }).includes("Warning"), kind); assert.ok(!goes({ kind: "spikes" }).includes("Warning")); assert.ok(!goes({ kind: "falls", when: "always" }).includes("Warning"));
  const { parts, saved } = open({ kind: "falls" }); click(all(parts.goes).find((n) => n.textContent === "Shadow")); assert.equal(saved[0].warn, "shadow");
  const none = open({ kind: "falls", wait: 0 }); assert.ok(JSON.stringify(all(none.parts.goes).map((n) => [n.textContent, n.attrs])).includes("Waits first")); assert.ok(goes({ kind: "falls", wait: 0 }).includes("no time to show")); assert.ok(!goes({ kind: "falls" }).includes("no time to show"));
  const rocks = open({ kind: "rocks" }); click(all(rocks.parts.goes).find((n) => n.textContent === "Both")); assert.equal(rocks.saved[0].warn, "both"); assert.ok(rocks.saved[0].wait >= 1, "a warning is given time to be seen");
});
test("falling things bring their own wait, unless the GM has chosen one", () => {
  const to = (was, kind) => { const { parts, saved } = open(was); click(by(parts.trap, "data-trap", kind)); return saved[0].wait; };
  assert.equal(to({ kind: "spikes" }, "falls"), 1.5); assert.equal(to({ kind: "spikes", wait: 0.5 }, "falls"), 0.5); assert.equal(to({ kind: "falls" }, "spikes"), 0); assert.equal(to({ kind: "falls", wait: 3 }, "spikes"), 3);
});
test("a boulder's way is drawn on the map, and can be put straight again", () => {
  const said = text(open({ kind: "roll" }).parts.custom); assert.ok(said.includes("Its path")); assert.ok(said.includes("Size")); assert.ok(!said.includes("Straight again")); assert.ok(!text(open({ kind: "roll" }, { onSheet: true }).parts.custom).includes("Its path"));
  const { parts, saved } = open({ kind: "roll", way: [{ x: 0, y: 0 }, { x: 9, y: 9 }] }); click(by(parts.custom, "data-do", "straight")); assert.equal(saved[0].way, null);
});
test("a statue already on the map can be left out of the look", () => { const { parts } = open({ kind: "statue" }), said = text(parts.custom); assert.ok(said.includes("Draws the statue")); assert.ok(said.includes("Breathes")); assert.ok(!text(open({ kind: "pillar" }).parts.custom).includes("Draws the statue")); });
test("the new looks say how many of what, in their own words", () => { const said = (kind) => text(open({ kind }).parts.custom); assert.ok(said("saws").includes("Three")); assert.ok(said("mirror").includes("Four")); assert.ok(said("hands").includes("Many")); assert.ok(said("web").includes("Spider")); assert.ok(said("tar").includes("The spark comes")); });
test("crushing walls say how long they take to close, in place of a speed", () => { const said = (kind) => text(open({ kind }).parts.custom); assert.ok(said("crush").includes("Closes in")); assert.ok(!said("crush").includes("Speed")); assert.ok(!said("saws").includes("Closes in")); assert.ok(said("saws").includes("Speed")); });
test("crushing walls can be both or only one", () => {
  const { parts, saved } = open({ kind: "crush" }), said = text(parts.custom); assert.ok(said.includes("Both sides")); assert.ok(said.includes("One side")); assert.ok(!text(open({ kind: "saws" }).parts.custom).includes("One side"));
  assert.equal(cleanTrap({ kind: "crush" }).walls, "both"); assert.equal(cleanTrap({ kind: "crush", walls: "one" }).walls, "one"); assert.equal(cleanTrap({ kind: "crush", walls: 3 }).walls, "both"); assert.equal(trapName(cleanTrap({ kind: "crush", walls: "one" })), "Crushing wall"); assert.equal(trapName(cleanTrap({ kind: "crush" })), "Crushing walls"); assert.equal(saved.length, 0);
});
// ---- Rolls
const rollsIn = (systemId, rolls, over) => { const o = open({ kind: "jet", ...(rolls ? { rolls: { system: systemId, ...rolls } } : {}) }, { systemId, ...over }); return { ...o, said: text(o.parts.rolls) }; };
test("rolls ask for nothing until told to, then start from the look", () => {
  const o = rollsIn("pf2e"); assert.ok(o.said.includes("Nothing")); assert.ok(!o.said.includes("Basic save")); click(by(o.parts.rolls, "data-value", "both")); assert.deepEqual(o.saved[0].rolls, { system: "pf2e", asks: "both", kind: "reflex", dc: 18, dice: "2d6", type: "fire", half: true, show: "all" });
});
test("each system has its own words", () => {
  for (const [id, has, not] of [["pf2e", ["Basic save", "DC"], ["Difficulty"]], ["dnd5e", ["Half damage on a success", "Dexterity"], []], ["daggerheart", ["Reaction roll", "Difficulty", "Magical"], ["Fire"]], ["draw-steel", ["Test", "Medium", "Untyped"], ["Half", "Basic"]], ["crucible", ["Hazard roll", "Danger", "Willpower"], ["Half", "Basic"]]]) { const { said } = rollsIn(id, { asks: "both" }); for (const w of has) assert.ok(said.includes(w), `${id} ${w}`); for (const w of not) assert.ok(!said.includes(w), `${id} ${w}`); }
  assert.ok(rollsIn("wfrp4e", { asks: "damage" }).said.includes("no save buttons"));
});
test("dice that cannot be rolled are said to be wrong, and kept to be put right", () => {
  const o = rollsIn("pf2e", { asks: "damage" }); change(by(o.parts.rolls, "aria-label", "Damage dice"), "2d"); assert.equal(o.saved[0].rolls.dice, "2d"); assert.ok(rollsIn("pf2e", { asks: "damage", dice: "2d" }).said.includes("Write dice such as")); assert.ok(!o.said.includes("Write dice such as"));
  change(by(rollsIn("pf2e", { asks: "save" }).parts.rolls, "aria-label", "DC"), "25");
});
test("another look keeps the rolls that were set, and a hazard's own sheet has none", () => {
  const o = rollsIn("pf2e", { asks: "save", dc: 30 }); click(by(o.parts.trap, "data-trap", "gas")); assert.equal(o.saved[0].rolls.dc, 30); const n = rollsIn("pf2e", { asks: "none", dc: 30 }); click(by(n.parts.trap, "data-trap", "gas")); assert.equal(n.saved[0].rolls, null);
  assert.deepEqual(open({ kind: "jet" }, { onSheet: true, systemId: "pf2e" }).parts.rolls, []);
});
test("the foot says that a statue is seen by all, and what is not", () => { const said = (trap) => text(trapFoot({ trap: { ...trapDefaults(trap.kind), ...trap }, state: { is: "armed" }, act() {} })); assert.ok(said({ kind: "statue" }).includes("Everyone sees the statue")); assert.ok(said({ kind: "statue", figure: false }).includes("Players see nothing")); });
test("a dividing wall says where it comes from, and only one that drops falls along its line", () => {
  const { parts, saved } = open({ kind: "divider" }); change(by(parts.custom, "aria-label", "Comes from"), "both"); assert.equal(saved[0].comes, "both");
  assert.ok(text(parts.custom).includes("Falls along")); const slid = text(open({ kind: "divider", comes: "start" }).parts.custom); assert.ok(!slid.includes("Falls along")); assert.ok(slid.includes("Stands along"));
});
