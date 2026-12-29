// How a trap's region lies on the map: which way it is turned, and how big it is measured along its own sides and not the map's.
// Pure: nothing here knows Foundry or draws.
const RAD = Math.PI / 180, STRAIGHT = 0.5;
/** A point turned about another, by so many degrees. */
export const turned = (p, about, degrees) => { const c = Math.cos(degrees * RAD), s = Math.sin(degrees * RAD), x = p.x - about.x, y = p.y - about.y; return { x: about.x + x * c - y * s, y: about.y + x * s + y * c }; };
export const middleOf = (box) => ({ x: box.x + box.w / 2, y: box.y + box.h / 2 });

// The turn all the shapes of a region share (one that cuts a hole has no say); none where they differ.
const turnOf = (shapes) => { const all = [...(shapes ?? [])].filter((s) => !s.hole).map((s) => (((Number(s.rotation) || 0) % 360) + 360) % 360); return all.length && all.every((t) => t === all[0]) ? all[0] : 0; };
// A rectangle drawn corner by corner says no turn of its own: its sides do, the nearest way to standing straight.
const drawnTurn = (areas) => {
  if (areas.length !== 1 || areas[0].length !== 8) return 0;
  const a = areas[0], side = (i) => [a[(i + 2) % 8] - a[i], a[(i + 3) % 8] - a[i + 1]], [p, q, r, s] = [0, 2, 4, 6].map(side), long = (v) => Math.hypot(...v);
  if ([[p, q], [q, r], [r, s], [s, p]].some(([u, v]) => Math.abs(u[0] * v[0] + u[1] * v[1]) > 0.02 * long(u) * long(v))) return 0;
  const angle = Math.atan2(p[1], p[0]) / RAD; return angle - 90 * Math.round(angle / 90);
};
/** How a region lies that does not stand straight: { turn (degrees), x, y, w, h: its box as it was before it was turned about the middle of
 *  `box`, the straight box round it }. Null for one that stands straight. */
export function lieOf(areas, box, shapes = []) {
  const turn = turnOf(shapes) || drawnTurn(areas); if (Math.abs(turn) < STRAIGHT || turn > 360 - STRAIGHT) return null;
  const about = middleOf(box); let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const a of areas) for (let i = 0; i + 1 < a.length; i += 2) { const p = turned({ x: a[i], y: a[i + 1] }, about, -turn); x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
  return { turn, x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
/** Where darts and flame come from unless the GM says: just past the middle of the region's own top edge. */
export function aboveOf(box, grid) { const t = box.tilt ?? box, p = { x: t.x + t.w / 2, y: t.y - grid * 0.6 }; return box.tilt ? turned(p, middleOf(box), t.turn) : p; }
/** Which way a look is drawn, and on what box (`r`), in units of `s`. One with a direction of its own (`spun`) is turned with its region and
 *  by its own setting, and keeps its size however it is turned; any other only as little as fits the region, so its light stays where it
 *  was. `out` and `into` go between there and the map, `lie` the region as it lies. */
export function laidOut(trap, box, s, spun) {
  const about = middleOf({ x: box.x / s, y: box.y / s, w: box.w / s, h: box.h / s }), lie = box.tilt ?? { turn: 0, ...box }, turn = spun ? (lie.turn + (trap.turn ?? 0)) % 360 : lie.turn - 90 * Math.round(lie.turn / 90);
  const out = turn ? (x, y) => turned({ x, y }, about, turn) : (x, y) => ({ x, y }), into = turn ? (x, y) => turned({ x, y }, about, -turn) : out;
  if (!turn && !lie.turn) return { lie, turn: 0, r: { x: lie.x / s, y: lie.y / s, w: lie.w / s, h: lie.h / s }, out, into };
  const c = Math.cos((turn - lie.turn) * RAD) ** 2, w = (lie.w * c + lie.h * (1 - c)) / s, h = (lie.h * c + lie.w * (1 - c)) / s;
  const m = turned({ x: (lie.x + lie.w / 2) / s, y: (lie.y + lie.h / 2) / s }, about, lie.turn - turn); return { lie, turn, r: { x: m.x - w / 2, y: m.y - h / 2, w, h }, out, into };
}
