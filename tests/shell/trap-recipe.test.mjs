import test from "node:test";
import assert from "node:assert/strict";
import { recipeAt } from "../../scripts/shell/trap-recipe.mjs";

const of = (...kinds) => ({ id: "r", stages: kinds.map((kind, i) => ({ stageId: `s${i}`, kind })) }), at = { x: 500, y: 700 };
test("with a creature the whole recipe plays on it", () => {
  const token = { id: "t" }, recipe = of("motion", "impact"), p = recipeAt({ recipe, source: token, targets: [token], at, grid: 100 }); assert.equal(p.recipe, recipe); assert.equal(p.context.source, token); assert.deepEqual(p.context.targets, [token]);
});
test("with none it plays at the trap's middle, without what only a creature can do", () => {
  const p = recipeAt({ recipe: of("motion", "impact", "tokenfx", "sound"), at, grid: 100 }); assert.deepEqual(p.recipe.stages.map((s) => s.kind), ["impact", "sound"]);
  assert.deepEqual(p.context.targets[0].center, at); assert.deepEqual(p.context.source.center, at); assert.equal(p.context.source.w, 100); assert.deepEqual([p.context.source.x, p.context.source.y], [500, 700], "a place is its middle, as the player reads it");
});
test("a projectile with no creature flies in from where the trap shoots", () => {
  const p = recipeAt({ recipe: of("projectile", "impact"), at, from: { x: 500, y: 300 }, grid: 100 }); assert.deepEqual(p.context.source.center, { x: 500, y: 300 }); assert.deepEqual(p.context.targets[0].center, at);
  assert.notDeepEqual(recipeAt({ recipe: of("travel"), at, grid: 100 }).context.source.center, at);
});
test("a recipe that is nothing without a creature is told apart", () => { assert.equal(recipeAt({ recipe: of("motion", "tokenfx"), at, grid: 100 }), null); });
test("a stage that waited for one left out starts by itself", () => {
  const recipe = { id: "r", stages: [{ stageId: "a", kind: "motion" }, { stageId: "b", kind: "impact", afterStage: "a" }, { stageId: "c", kind: "sound", afterStage: "b" }] }, p = recipeAt({ recipe, at, grid: 100 });
  assert.ok(!p.recipe.stages[0].afterStage); assert.equal(p.recipe.stages[1].afterStage, "b"); assert.equal(recipe.stages[1].afterStage, "a");
});
