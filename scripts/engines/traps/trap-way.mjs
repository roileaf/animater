// The way a boulder rolls: the points the GM put on the map, the curve through them, and how long it takes.
// Pure: nothing here knows Foundry or draws.
import { turned, middleOf } from "./trap-lie.mjs";

export const MOST_POINTS = 12;
// At rest until START; then it gathers speed (units of a hundredth of a square each second) until it rolls at its fastest.
const START = 0.45, GATHERS = 520, FASTEST = 430, UP = FASTEST / GATHERS, RUN = GATHERS * UP * UP / 2, LEAST = 5;
export const rollStarts = START;
/** The points of its way on the map: the GM's (kept from the corner of the region's box, so they go where it goes), else straight across the region's longer side and a little past it. `from`: a hazard's own strike rolls from there, over its mark and on. */
export function wayOf(trap, box, grid, from = null) {
  if (from) { const m = middleOf(box), d = Math.hypot(m.x - from.x, m.y - from.y) || 1, on = 1 + 1.5 * grid / d; return [{ x: from.x, y: from.y }, { x: from.x + (m.x - from.x) * on, y: from.y + (m.y - from.y) * on }]; }
  if (trap?.way) return trap.way.map((p) => ({ x: box.x + p.x, y: box.y + p.y }));
  const b = box.tilt ?? box, m = middleOf(b), wide = b.w >= b.h, half = Math.max((wide ? b.w : b.h) + grid, LEAST * grid) / 2, ends = [-half, half].map((d) => (wide ? { x: m.x + d, y: m.y } : { x: m.x, y: m.y + d }));
  return box.tilt ? ends.map((p) => turned(p, middleOf(box), b.turn)) : ends;
}
const between = (P, i, t) => { const [a, b, d, e] = [P[i - 1] ?? P[i], P[i], P[i + 1], P[i + 2] ?? P[i + 1]], f = (j) => 0.5 * (2 * b[j] + (d[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * d[j] - e[j]) * t * t + (3 * b[j] - a[j] - 3 * d[j] + e[j]) * t ** 3); return [f("x"), f("y")]; };
/** The curve through these points: [[x, y], ...], each `step` along it from the last. */
export function curveOf(P, step) {
  const fine = []; for (let i = 0; i + 1 < P.length; i++) { const n = Math.max(8, Math.ceil(Math.hypot(P[i + 1].x - P[i].x, P[i + 1].y - P[i].y) / step)); for (let k = 0; k < n; k++) fine.push(between(P, i, k / n)); } fine.push([P.at(-1).x, P.at(-1).y]);
  const even = [fine[0]]; let left = step;
  for (let i = 1; i < fine.length; i++) { let [ax, ay] = fine[i - 1]; const [bx, by] = fine[i]; let d = Math.hypot(bx - ax, by - ay); while (d >= left && d > 0) { ax += (bx - ax) / d * left; ay += (by - ay) / d * left; d -= left; even.push([ax, ay]); left = step; } left -= d; }
  return even;
}
/** Halfway between each two points, on the curve: where a bend can be pulled out of it. */
export const midsOf = (P) => P.slice(1).map((_, i) => { const [x, y] = between(P, i, 0.5); return { x, y }; });
/** How far along its way it is, `t` seconds after it was let go, and when it gets so far. */
export const rolledBy = (t) => { const u = Math.max(0, t - START); return u < UP ? GATHERS * u * u / 2 : RUN + FASTEST * (u - UP); };
export const rollsPast = (d) => START + (d < RUN ? Math.sqrt(2 * Math.max(0, d) / GATHERS) : UP + (d - RUN) / FASTEST);
/** Seconds until it stops, on a way this long. */
export const rollEnds = (long) => rollsPast(long);
/** The same for a trap in its region. */
export const wayEnds = (trap, box, grid) => rollEnds((curveOf(wayOf(trap, box, grid), grid / 10).length - 1) * 10);
