import test from "node:test";
import assert from "node:assert/strict";
import { doesFor, doesNow, cleanChanges, breakPlan, holeOf, movedUpdate, movedBack, pickAt, pickable } from "../../../scripts/engines/traps/trap-switch.mjs";
import { cleanTrap, trapToSave, trapUpdate, trapDefaults } from "../../../scripts/engines/traps/trap-model.mjs";
import { readWallNote, wallRestoreUpdate } from "../../../scripts/engines/props/wall-break.mjs";

const wall = (over = {}) => ({ id: "w", c: [0, 0, 400, 0], door: 0, ds: 0, move: 20, sight: 20, light: 20, sound: 20, levels: [], flags: {}, ...over });
const scene = (on = true) => ({ flags: { animater: { breakableProps: on } } });

test("a trap keeps up to eight well-formed picks, one for each wall; none is the default and is not saved", () => {
  assert.deepEqual(trapDefaults("plate").changes, []); assert.deepEqual(trapToSave(trapDefaults("plate")), { kind: "plate" });
  const good = { wall: "a", does: "break", at: { x: 5, y: 6 } };
  assert.deepEqual(cleanTrap({ kind: "plate", changes: [good, { wall: "a", does: "slide" }, { wall: "", does: "break" }, { wall: "b", does: "melt" }, null, { wall: "c", does: "open", at: "x" }] }).changes, [good, { wall: "c", does: "open", at: null }]);
  assert.equal(cleanChanges(Array.from({ length: 12 }, (_, i) => ({ wall: `w${i}`, does: "slide" }))).length, 8);
  assert.deepEqual(trapUpdate({ kind: "plate", changes: [good] }, trapDefaults("plate")).changes, []);
});
test("a wall breaks or slides, a door opens, shuts or breaks; a choice that no longer fits falls back", () => {
  assert.deepEqual(doesFor(wall()).map(([id]) => id), ["break", "slide"]); assert.deepEqual(doesFor(wall({ door: 2 })).map(([id]) => id), ["open", "shut", "break"]);
  assert.equal(doesNow(wall({ door: 1 }), "slide"), "open"); assert.equal(doesNow(wall(), "shut"), "break"); assert.equal(doesNow(wall(), "slide"), "slide");
  // a broken door is still the door it was
  assert.equal(doesNow(wall({ flags: { animater: { breakWall: { broken: { seed: 1, cutAngle: 0, from: { x: 0, y: 0 }, kind: "door", material: "wood", mark: "dust", restore: { door: 1 } } } } } }), "shut"), "shut");
});
test("a picked wall breaks where it was clicked, without being marked breakable first, as stone unless the GM said what of", () => {
  const p = breakPlan(wall(), scene(), { at: { x: 200, y: 3 }, from: { x: 200, y: 200 }, seed: 7 });
  assert.deepEqual(p.split, { gap: [150, 0, 250, 0], parts: [[0, 0, 150, 0], [250, 0, 400, 0]] }); assert.equal(p.note.material, "stone"); assert.ok(readWallNote(p.note));
  assert.equal(breakPlan(wall({ flags: { animater: { breakWall: { wallMaterial: "brick" } } } }), scene(), { seed: 7 }).note.material, "brick");
});
test("a picked door or window breaks whole, even one set never to", () => {
  const d = breakPlan(wall({ door: 1, flags: { animater: { breakWall: { door: "never" } } } }), scene(), { from: { x: 0, y: 90 }, seed: 1 }); assert.equal(d.split, undefined); assert.equal(d.update.door, 0); assert.equal(d.update.move, 0);
  const w = breakPlan(wall({ flags: { animater: { window: "leaded" } } }), scene(), { seed: 1 }); assert.equal(w.note.kind, "window");
});
test("nothing breaks twice, or where the scene's props do not break", () => {
  assert.equal(breakPlan(wall(), scene(false), { seed: 1 }), null); assert.equal(breakPlan(wall({ flags: { animater: { breakWall: { broken: { seed: 1 } } } } }), scene(), { seed: 1 }), null);
  assert.equal(breakPlan(wall({ flags: { animater: { breakWall: { breachOf: "a" } } } }), scene(), { seed: 1 }), null);
});
test("a slid wall lets everything through and goes back just as it was", () => {
  const w = wall({ move: 20, sight: 10, light: 20, sound: 0 }), up = movedUpdate(w, "slide", "r");
  assert.deepEqual(up, { _id: "w", move: 0, sight: 0, light: 0, sound: 0, "flags.animater.trapMoved": { by: "r", does: "slide", was: { move: 20, sight: 10, light: 20, sound: 0 } } });
  const slid = wall({ move: 0, sight: 0, light: 0, sound: 0, flags: { animater: { trapMoved: up["flags.animater.trapMoved"] } } });
  assert.deepEqual(movedBack(slid), { _id: "w", move: 20, sight: 10, light: 20, sound: 0, "flags.animater.-=trapMoved": null }); assert.equal(movedUpdate(slid, "slide", "r"), null); assert.equal(movedBack(wall()), null);
});
test("a door opens and shuts, and is locked again after; one already so is left alone", () => {
  assert.deepEqual(movedUpdate(wall({ door: 1, ds: 2 }), "open", "r"), { _id: "w", ds: 1, "flags.animater.trapMoved": { by: "r", does: "open", was: { ds: 2 } } });
  assert.equal(movedUpdate(wall({ door: 1, ds: 1 }), "open", "r"), null); assert.equal(movedUpdate(wall({ door: 1, ds: 2 }), "shut", "r"), null); assert.equal(movedUpdate(wall({ door: 1, ds: 1 }), "shut", "r").ds, 0);
  assert.equal(movedUpdate(wall({ flags: { animater: { breakWall: { broken: { seed: 1 } } } } }), "slide", "r"), null);
});
test("a door one trap opened and another shuts goes back to how it was before both", () => {
  const w = wall({ door: 1, ds: 1, flags: { animater: { trapMoved: { by: "a", does: "open", was: { ds: 2 } } } } });
  assert.deepEqual(movedUpdate(w, "shut", "b")["flags.animater.trapMoved"], { by: "b", does: "shut", was: { ds: 2 } });
});
test("a slid wall broken meanwhile stays broken, and is repaired to what it was before it slid", () => {
  const note = { seed: 1, cutAngle: 0, from: { x: 0, y: 0 }, kind: "door", material: "wood", mark: "dust", restore: { door: 1, ds: 1, move: 20, sight: 20, light: 20, sound: 20 } };
  const w = wall({ door: 0, flags: { animater: { trapMoved: { by: "r", does: "open", was: { ds: 2 } }, breakWall: { broken: note } } } });
  assert.deepEqual(movedBack(w), { _id: "w", "flags.animater.breakWall.broken.restore.ds": 2, "flags.animater.-=trapMoved": null });
  assert.equal(wallRestoreUpdate(wall({ flags: { animater: { breakWall: { broken: { ...note, restore: { ...note.restore, ds: 2 } } } } } })).ds, 2);
});
test("the click picks the nearest wall within half a square, never a trap's own, a broken one or half of one", () => {
  const list = [wall(), wall({ id: "n", c: [0, 60, 400, 60] }), wall({ id: "cage", c: [0, 40, 400, 40], flags: { animater: { trapOf: "r" } } }), wall({ id: "half", c: [0, 41, 400, 41], flags: { animater: { breakWall: { breachOf: "q" } } } }), wall({ id: "up", c: [0, 42, 400, 42], levels: ["attic"] })];
  assert.deepEqual(pickable(list, "ground").map((w) => w.id), ["w", "n"]); const p = pickAt({ x: 100, y: 38 }, list, 100, "ground"); assert.equal(p.wall.id, "n"); assert.deepEqual(p.at, { x: 100, y: 60 }); assert.equal(pickAt({ x: 100, y: 180 }, list, 100, "ground"), null);
});
test("a wall breaks from end to end or in a hole of 1 to 3 squares; a pick from before there was a choice keeps its one square", () => {
  const at = { x: 200, y: 0 }, gap = (hole) => breakPlan(wall(), scene(), { at, hole, seed: 1 }).split.gap;
  assert.deepEqual(gap("whole"), [0, 0, 400, 0]); assert.deepEqual(gap(undefined), [150, 0, 250, 0]); assert.deepEqual(gap(2), [100, 0, 300, 0]); assert.deepEqual(gap(3), [50, 0, 350, 0]);
  for (const hole of ["whole", undefined, 1, 2, 3]) assert.deepEqual(holeOf(wall(), { does: "break", at, hole }, 100), gap(hole));
  const whole = breakPlan(wall(), scene(), { hole: "whole", seed: 1 }); assert.deepEqual([whole.split.parts, whole.update.move, whole.update.sight], [[], 0, 0]);
  assert.deepEqual(cleanChanges([{ wall: "a", does: "break", hole: "whole" }, { wall: "b", does: "break", hole: 9 }, { wall: "c", does: "break", hole: 2 }]).map((c) => c.hole), ["whole", undefined, 2]);
});
