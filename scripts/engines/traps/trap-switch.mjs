// What a trap that goes off does to walls and doors the GM picked: breaks them, slides them open, opens or shuts them. What is written
// for each, and what puts it back. Pure: nothing here knows Foundry or draws.
import { wallTraits, wallNote, wallBreakUpdate, wallMid, readWallNote } from "../props/wall-break.mjs";
import { breachSplit, projectOnWall, wallBreachUpdate } from "../props/wall-breach.mjs";
import { windowLike } from "../props/wall-break-bulk.mjs";
import { onLevel } from "../props/prop-pick.mjs";

export const MOST = 8;
/** How much of a wall breaks: all of it, or a hole this many squares wide. A pick from before there was a choice has none: one square. */
export const HOLES = Object.freeze([["whole", "Whole wall"], [1, "1 sq"], [2, "2 sq"], [3, "3 sq"]]);
export const holeSize = (change) => (HOLES.some(([id]) => id === change?.hole) ? change.hole : 1);
const squaresOf = (change) => (holeSize(change) === "whole" ? Infinity : holeSize(change));
const DOES = Object.freeze({ wall: Object.freeze([["break", "Breaks"], ["slide", "Slides open"]]), door: Object.freeze([["open", "Opens"], ["shut", "Shuts"], ["break", "Breaks"]]) });
const EVERY = new Set(Object.values(DOES).flat().map(([id]) => id)), PASSES = ["move", "sight", "light", "sound"], REACH = 0.5;
const point = (p) => (Number.isFinite(p?.x) && Number.isFinite(p?.y) ? { x: p.x, y: p.y } : null);
const own = (wall) => wall?.flags?.animater ?? {}, broken = (wall) => !!own(wall).breakWall?.broken;

/** The picks saved on a trap made whole: [{ wall: its id, does, at: where it was clicked or null, hole: HOLES, where it says }], one for each wall. */
export function cleanChanges(raw) {
  const out = [];
  for (const c of Array.isArray(raw) ? raw : []) if (typeof c?.wall === "string" && c.wall && EVERY.has(c.does) && !out.some((o) => o.wall === c.wall) && out.length < MOST) out.push({ wall: c.wall, does: c.does, at: point(c.at), ...(HOLES.some(([id]) => id === c.hole) ? { hole: c.hole } : {}) });
  return out;
}
/** "door" or "wall"; a broken door is still the door it was. */
export function switchKind(wall) { const door = Number(readWallNote(own(wall).breakWall?.broken)?.restore?.door ?? wall?.door); return door === 1 || door === 2 ? "door" : "wall"; }
/** What can be done to this wall: [[id, its name]]. */
export const doesFor = (wall) => DOES[switchKind(wall)];
export const doesOf = (kind) => DOES[kind];
/** What a pick does to it as it is now: its own choice, or the first there is when it no longer fits (a wall made a door since). */
export const doesNow = (wall, does) => (doesFor(wall).some(([id]) => id === does) ? does : doesFor(wall)[0][0]);

export const doesName = (does) => Object.values(DOES).flat().find(([id]) => id === does)?.[1] ?? "";
/** The hole a picked wall will break open: [x, y, x, y], or null for one that opens some other way. */
export const holeOf = (wall, { does, at, hole }, grid) => (holed(wall) && doesNow(wall, does) === "break" ? breachSplit(wall.c, at ?? wallMid(wall), { grid, squares: squaresOf({ hole }) }).gap : null);
/** Whether it breaks open in a hole: a door and a window break whole. */
export const holed = (wall) => switchKind(wall) === "wall" && !windowLike(wall);

/** The walls that can be picked: on this level, whole, and not made by a trap. */
export const pickable = (walls, level) => (walls ?? []).filter((w) => Array.isArray(w?.c) && !own(w).trapOf && !broken(w) && !own(w).breakWall?.breachOf && onLevel(w.levels, level));
/** The wall clicked at p and the place on it, or null. */
export function pickAt(p, walls, grid, level) {
  let best = null;
  for (const wall of pickable(walls, level)) { const q = projectOnWall(wall.c, p), far = Math.hypot(q.x - p.x, q.y - p.y); if (far < REACH * grid && (!best || far < best.far)) best = { wall, at: { x: q.x, y: q.y }, far }; }
  return best && { wall: best.wall, at: best.at };
}

/** How a picked wall breaks: { note, update } and, for a plain one, the { split } of its breach. Null where it cannot. The pick is the
 *  GM's word that this one may, whatever it is marked. */
export function breakPlan(wall, scene, { at = null, hole = 1, from = null, seed = 0, grid = 100 } = {}) {
  if (!wall || broken(wall)) return null;
  const said = own(wall).breakWall ?? {}, view = { ...wall, flags: { ...wall.flags, animater: { ...own(wall), breakWall: { ...said, wall: "yes", door: said.door === "never" ? undefined : said.door, wallMaterial: said.wallMaterial ?? "stone", ...(windowLike(wall) ? { window: "yes" } : {}) } } } };
  const traits = wallTraits(view, scene); if (!traits.kind) return null;
  const mid = wallMid(wall), hit = traits.kind === "wall" ? projectOnWall(wall.c, at ?? mid) : mid, [x1, y1, x2, y2] = wall.c, blow = from ?? hit, dx = hit.x - blow.x, dy = hit.y - blow.y;
  // (A blow from on the wall's own line runs straight across it.)
  const cutAngle = Math.hypot(dx, dy) > 1e-6 ? Math.atan2(dy, dx) : Math.atan2(x2 - x1, -(y2 - y1)), note = wallNote({ seed, cutAngle, from: blow, kind: traits.kind, material: traits.material });
  if (traits.kind !== "wall") return { note, update: wallBreakUpdate(wall, note) };
  const split = breachSplit(wall.c, hit, { grid, squares: squaresOf({ hole }) }), whole = { ...note, gap: split.gap };
  return { note: whole, split, update: wallBreachUpdate(wall, whole, split, null) };
}

/** What slides a wall open, or opens or shuts a door, with what it was kept on it (flags.animater.trapMoved). Null where it is so already. */
export function movedUpdate(wall, does, by) {
  if (!wall || broken(wall)) return null;
  const now = does === "slide" ? Object.fromEntries(PASSES.map((k) => [k, 0])) : { ds: does === "open" ? 1 : 0 };
  if (does === "slide" ? PASSES.every((k) => !wall[k]) : (wall.ds === 1) === (does === "open")) return null;
  const was = Object.fromEntries(Object.keys(now).map((k) => [k, wall[k]]));
  return { _id: wall.id, ...now, "flags.animater.trapMoved": { by, does, was: { ...was, ...(own(wall).trapMoved?.was ?? {}) } } };
}
/** What puts it back. One broken meanwhile stays so: it is what Repair makes of it that goes back. */
export function movedBack(wall) {
  const was = own(wall).trapMoved?.was; if (!was) return null;
  const at = broken(wall) ? "flags.animater.breakWall.broken.restore." : "";
  return { _id: wall.id, ...Object.fromEntries(["ds", ...PASSES].filter((k) => Number.isInteger(was[k])).map((k) => [at + k, was[k]])), "flags.animater.-=trapMoved": null };
}
