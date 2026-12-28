import { lieOf } from "../engines/traps/trap-lie.mjs";

/** One trap's region measured: the box round it (with its `tilt`, where it does not stand straight: trap-lie.mjs), and whether a point
 *  lies in it (its holes left out). `shapes`: the region's own, which say how they are turned. */
export function trapPlace(areas, pointInPolygon, shapes = []) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const a of areas) for (let i = 0; i + 1 < a.length; i += 2) { x0 = Math.min(x0, a[i]); x1 = Math.max(x1, a[i]); y0 = Math.min(y0, a[i + 1]); y1 = Math.max(y1, a[i + 1]); }
  if (!(x1 > x0) || !(y1 > y0)) return null;
  const box = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, tilt = lieOf(areas, box, shapes);
  return { areas, box: tilt ? { ...box, tilt } : box, inside: (x, y) => areas.some((a) => pointInPolygon({ x, y }, a) && !(a.holes ?? []).some((h) => pointInPolygon({ x, y }, h))) };
}
