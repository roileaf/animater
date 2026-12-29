import test from "node:test";
import assert from "node:assert/strict";
import { cleanTrap, trapDefaults, trapToSave, trapEnds, makesWalls, metalFree, liquidRuns, TRAP_KINDS } from "../../../scripts/engines/traps/trap-model.mjs";
import { trapWalls, dividerEnds, sidesOf, landsAt, LANDS } from "../../../scripts/engines/traps/trap-walls.mjs";

const area = (x, y, w, h, holes = []) => Object.assign([x, y, x + w, y, x + w, y + h, x, y + h], { holes });
const walls = (trap, areas, box) => trapWalls({ trap: cleanTrap(trap), areas, box, grid: 100 });

test("a dividing wall starts on a grid line across the middle of the longer side", () => {
  assert.deepEqual(dividerEnds({}, { x: 0, y: 0, w: 400, h: 200 }, 100), [{ x: 200, y: 0 }, { x: 200, y: 200 }]);
  assert.deepEqual(dividerEnds({}, { x: 0, y: 0, w: 200, h: 500 }, 100), [{ x: 0, y: 300 }, { x: 200, y: 300 }]);
  assert.deepEqual(dividerEnds({}, { x: 100, y: 100, w: 200, h: 200 }, 100), [{ x: 200, y: 100 }, { x: 200, y: 300 }]);
  assert.deepEqual(dividerEnds({}, { x: 100, y: 100, w: 100, h: 100 }, 100), [{ x: 150, y: 100 }, { x: 150, y: 200 }], "one square: no line runs through it, so its middle");
  const put = [{ x: 7, y: 8 }, { x: 900, y: 40 }]; assert.deepEqual(dividerEnds({ ends: put }, { x: 0, y: 0, w: 200, h: 200 }, 100), put); assert.deepEqual(dividerEnds({ ends: put }, { x: 100, y: 200, w: 200, h: 200 }, 100), [{ x: 107, y: 208 }, { x: 1000, y: 240 }], "they go where the region goes");
});
test("stone stops feet, sight, light and sound; a portcullis and bars only feet", () => {
  const box = { x: 0, y: 0, w: 400, h: 200 }, a = [area(0, 0, 400, 200)];
  assert.deepEqual(walls({ kind: "divider" }, a, box), [{ c: [200, 0, 200, 200], solid: true }]); assert.deepEqual(walls({ kind: "divider", form: "portcullis" }, a, box), [{ c: [200, 0, 200, 200], solid: false }]);
  assert.ok(walls({ kind: "cage" }, a, box).every((w) => w.solid === false)); assert.deepEqual(walls({ kind: "spikes" }, a, box), []);
  assert.deepEqual(walls({ kind: "divider", ends: [{ x: 5, y: 5 }, { x: 5, y: 5 }] }, a, box), [], "no wall without a length");
});
test("a cage goes round every outline, holes too, one wall to a side", () => {
  const box = { x: 0, y: 0, w: 400, h: 400 };
  assert.deepEqual(walls({ kind: "cage" }, [area(0, 0, 400, 400)], box).map((w) => w.c), [[0, 0, 400, 0], [400, 0, 400, 400], [400, 400, 0, 400], [0, 400, 0, 0]]);
  assert.equal(walls({ kind: "cage" }, [area(0, 0, 400, 400, [[100, 100, 200, 100, 200, 200, 100, 200]])], box).length, 8);
  assert.equal(walls({ kind: "cage" }, [area(0, 0, 100, 100), area(300, 300, 100, 100)], box).length, 8);
  assert.equal(walls({ kind: "cage" }, [Object.assign([0, 0, 200, 0, 400, 0, 400, 400, 0, 400], { holes: [] })], box).length, 4, "a corner on a straight side is none");
});
test("a round region gets a wall every quarter square or so, closed", () => {
  const round = Array.from({ length: 180 }, (_, i) => [200 + Math.cos(i / 90 * Math.PI) * 150, 200 + Math.sin(i / 90 * Math.PI) * 150]).flat(), list = walls({ kind: "cage" }, [Object.assign(round, { holes: [] })], { x: 50, y: 50, w: 300, h: 300 });
  assert.ok(list.length > 12 && list.length < 45, String(list.length)); list.forEach((w, i) => assert.deepEqual(w.c.slice(2), list[(i + 1) % list.length].c.slice(0, 2)));
  assert.equal(sidesOf([0, 0, 10, 0, 10, 10], 100).length, 3, "a tiny one keeps its corners");
});
test("a trap that makes walls is never always on, and never stops for being empty", () => {
  for (const kind of ["cage", "divider"]) { assert.equal(makesWalls(kind), true); const t = cleanTrap({ kind, when: "always", empty: false }); assert.equal(t.when, "step"); assert.equal(t.empty, true); }
  assert.equal(makesWalls("spikes"), false); assert.equal(cleanTrap({ kind: "gas", when: "always" }).when, "always");
});
test("the ends of a wall are two whole points or none", () => {
  const ends = [{ x: 1, y: 2 }, { x: 3, y: 4 }]; assert.deepEqual(cleanTrap({ kind: "divider", ends: [{ ...ends[0], z: 9 }, ends[1]] }).ends, ends); assert.deepEqual(trapToSave(cleanTrap({ kind: "divider", ends })), { kind: "divider", ends });
  for (const bad of [[ends[0]], "here", [{ x: 1 }, ends[1]], [...ends, ends[0]], null]) assert.equal(cleanTrap({ kind: "divider", ends: bad }).ends, null);
});
test("a splash is any colour written as one, and a named liquid says how it runs", () => {
  assert.equal(cleanTrap({ kind: "splash", liquid: "#AbCdEf" }).liquid, "#abcdef"); for (const bad of ["red", "#fff", 5, "#12345g"]) assert.equal(cleanTrap({ kind: "splash", liquid: bad }).liquid, trapDefaults("splash").liquid);
  assert.equal(liquidRuns("#4f8fb8"), false); assert.equal(liquidRuns("#8e1414"), true); assert.equal(liquidRuns("#123456"), null);
});
test("rocks saved before stay many; snakes leave by themselves unless told to stay", () => {
  assert.equal(cleanTrap({ kind: "rocks", amount: 3 }).form, "many"); assert.equal(cleanTrap({ kind: "pit", bottom: "snakes" }).bottom, "snakes"); assert.equal(cleanTrap({ kind: "pit", bottom: "eels" }).bottom, "spikes");
  assert.ok(trapEnds(cleanTrap({ kind: "snakes" })) > 5); assert.equal(trapEnds({ ...cleanTrap({ kind: "snakes" }), leaves: false }), 0);
});
test("what is made of no metal says so", () => {
  for (const [kind, form, free] of [["jaws", "plant", true], ["jaws", "iron", false], ["divider", "stone", true], ["divider", "portcullis", false], ["plate", "stone", true], ["plate", "metal", false], ["cage", "", false]]) assert.equal(metalFree({ kind, form }), free, `${kind} ${form}`);
  for (const id of ["cage", "divider", "splash", "falls", "plate"]) assert.ok(TRAP_KINDS.some((k) => k.id === id), id);
});
test("a dividing wall comes from above unless told otherwise, and takes longer any other way", () => {
  assert.equal(cleanTrap({ kind: "divider" }).comes, "above"); assert.equal(cleanTrap({ kind: "divider", comes: "sky" }).comes, "above"); assert.deepEqual(trapToSave(cleanTrap({ kind: "divider", comes: "both" })), { kind: "divider", comes: "both" });
  assert.equal(landsAt(cleanTrap({ kind: "divider" })), LANDS); for (const comes of ["below", "start", "end", "both"]) assert.ok(landsAt(cleanTrap({ kind: "divider", comes })) > LANDS, comes);
  assert.equal(landsAt(cleanTrap({ kind: "cage", comes: "both" })), LANDS, "a cage only ever drops");
});
