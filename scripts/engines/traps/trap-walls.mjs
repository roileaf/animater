// Which real walls a trap puts on the map once it has landed: bars round a cage, one straight wall for a dividing one.
// Pure: nothing here knows Foundry or draws.
import { turned, middleOf } from "./trap-lie.mjs";

// Seconds from a cage or a dividing wall being let go to its landing.
export const LANDS = 0.34;
// The same for a dividing wall that does not drop: one that rises out of the floor, and one that slides across.
const RISES = 0.7, SLIDES = 0.9;
/** Seconds from this trap being let go to its walls standing. */
export const landsAt = (trap) => (trap?.kind !== "divider" || !trap.comes || trap.comes === "above" ? LANDS : trap.comes === "below" ? RISES : SLIDES);

/** An outline ([x, y, x, y, ...]) without the corners that lie on a straight side, and with none of its sides shorter than `least`
 *  (a round region is drawn as a hundred tiny ones). */
export function sidesOf(points, least = 0) {
  const all = []; for (let i = 0; i + 1 < points.length; i += 2) all.push([points[i], points[i + 1]]);
  const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  let kept = []; for (const p of all) if (!kept.length || far(kept.at(-1), p) >= Math.max(least, 1e-6)) kept.push(p);
  while (kept.length > 3 && far(kept[0], kept.at(-1)) < Math.max(least, 1e-6)) kept.pop();
  if (kept.length < 3) kept = all;
  const straight = (a, b, c) => { const long = far(a, c); return long > 0 && (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]) > 0 && Math.abs((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / long < 0.01; };
  const corners = kept.filter((p, i) => !straight(kept[(i + kept.length - 1) % kept.length], p, kept[(i + 1) % kept.length]));
  return (corners.length >= 3 ? corners : kept).map(([x, y]) => ({ x, y }));
}

/** Where a dividing wall falls: where the GM put its ends (measured from the corner of the region's box, so they go where it goes), else on a grid line across the middle of the region's longer side (a tilted one: square across its own middle). */
export function dividerEnds(trap, box, grid) {
  if (trap?.ends) return trap.ends.map((p) => ({ x: box.x + p.x, y: box.y + p.y }));
  if (box.tilt) {
    const t = box.tilt, m = middleOf(t), ends = t.w >= t.h ? [{ x: m.x, y: t.y }, { x: m.x, y: t.y + t.h }] : [{ x: t.x, y: m.y }, { x: t.x + t.w, y: m.y }];
    return ends.map((p) => turned(p, middleOf(box), t.turn));
  }
  const line = (from, long) => { const mid = from + long / 2, on = Math.round(mid / grid) * grid; return on > from && on < from + long ? on : mid; };
  if (box.w >= box.h) { const x = line(box.x, box.w); return [{ x, y: box.y }, { x, y: box.y + box.h }]; }
  const y = line(box.y, box.h); return [{ x: box.x, y }, { x: box.x + box.w, y }];
}

/** The walls of a sprung trap: [{ c, solid }], `solid` where sight, light and sound are stopped too and not only feet. */
export function trapWalls({ trap, areas, box, grid }) {
  const list = [], add = (a, b, solid) => { const c = [a.x, a.y, b.x, b.y].map(Math.round); if (c[0] !== c[2] || c[1] !== c[3]) list.push({ c, solid }); };
  if (trap?.kind === "cage") for (const area of areas) for (const ring of [area, ...(area.holes ?? [])]) { const p = sidesOf(ring, grid / 4); p.forEach((a, i) => add(a, p[(i + 1) % p.length], false)); }
  if (trap?.kind === "divider") { const [a, b] = dividerEnds(trap, box, grid); add(a, b, trap.form !== "portcullis"); }
  return list;
}
