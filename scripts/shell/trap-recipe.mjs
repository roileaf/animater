// A recipe that goes with a trap or a hazard, where there is no creature to play it from: at the trap itself.

// What only a creature can do: move, change its own picture, or be somewhere else.
const NEEDS_ONE = new Set(["motion", "tokenfx", "teleport", "sprite"]), FLIES = new Set(["travel", "projectile"]);
// (A bare place: its x and y are its middle, unlike a token's.)
const spot = (p, grid, id) => ({ id, name: "", x: p.x, y: p.y, w: grid, h: grid, center: { x: p.x, y: p.y } });

/** { recipe, context } to play: as it is with a creature, else what is left of it at `at` (what flies comes from `from`). Null when
 *  nothing is left without one. */
export function recipeAt({ recipe, source = null, targets = [], at, from = null, grid = 100 }) {
  if (source) return { recipe, context: { source, targets } };
  const stages = recipe.stages.filter((s) => !NEEDS_ONE.has(s.kind)), kept = new Set(stages.map((s) => s.stageId));
  if (!stages.length || !at) return null;
  const flies = stages.some((s) => FLIES.has(s.kind)), start = flies ? from ?? { x: at.x, y: at.y - grid * 3 } : at;
  return { recipe: { ...recipe, stages: stages.map((s) => (s.afterStage && !kept.has(s.afterStage) ? { ...s, afterStage: null } : s)) }, context: { source: spot(start, grid, "trap-from"), targets: targets.length ? targets : [spot(at, grid, "trap-at")] } };
}
