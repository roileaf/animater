// How crushing walls close, two that grind together or one that comes across: how far in they are at each moment, and where each creature they reach is pushed to.
// Pure: nothing here knows Foundry or draws. Measures are in squares of 100 unless they are said to be the map's.
import { laidOut } from "./trap-lie.mjs";

const G = 100, HALF = 44, SQUEEZED = 72, // half a creature a square wide, as the walls feel it; what one wall leaves of it against the far side
   LEAST = 250; // the shortest push (ms)
const clamp = (x) => Math.min(1, Math.max(0, x));

/** The walls' way in. `wide`: how many squares wide the creature they close on is (what is left between them goes by it). way(t) is how
 *  far in each wall's face is at `t` (the trap's own seconds), `tip` how far its spikes stand out before it. */
export function closingOf(trap, w, wide = 1) {
  const one = trap.walls === "one", tip = trap.form === "spikes" ? Math.min(26, w * 0.1) : 0, gap = one ? Math.min(SQUEEZED * wide, w * 0.9) : Math.min(92 * wide * 0.5, w * 0.45), takes = trap.closes * (trap.speed || 1), heaves = Math.min(40, Math.max(2, Math.round(trap.closes * 1.3))), full = one ? w - gap : (w - gap) / 2;
  // It goes in heaves: a grind, a stick, a grind.
  return { one, tip, takes, way: (t) => { const u = clamp(t / takes); return clamp(u ** 1.25 + Math.sin(u * Math.PI * 2 * heaves) * 0.076 / heaves * (1 - u)) * (full - tip * 0.7); } };
}
/** Whether a wall touches a creature whose middle is at `x`, between the walls' own two ends. */
export const wallReaches = ({ one, way, tip }, r, x, wide, t) => way(t) + tip > (one ? x - r.x : Math.min(x - r.x, r.x + r.w - x)) - wide * HALF;

/** One trap's walls on the map: `box` its region's (with its tilt), `grid` the map's square. */
export function pressOf(trap, box, grid, wide = 1) {
  const s = grid / G, lie = laidOut(trap, box, s, true); return { ...closingOf(trap, lie.r.w, wide), ...lie, s, speed: trap.speed || 1 };
}
/** Whom the walls reach at `t` that is not yet where they push it: [{ id, x, y: the middle it goes to on the map, ms: how long that takes }].
 *  `creatures`: { id, x, y: its middle on the map, w: its width there }. Those that would end up in one place stand side by side along the walls. */
export function pushedBy(press, creatures, t) {
  const { r, s, takes, speed, one } = press, mid = r.x + r.w / 2, out = []; if (t > takes) return out;
  const list = creatures.map((k) => ({ id: k.id, wide: Math.max(0.5, k.w / s / G), ...press.into(k.x / s, k.y / s) })), to = (k) => (one ? Math.max(mid, r.x + r.w - k.wide * G / 2) : mid), there = (k) => (one ? k.x > to(k) - 1 : Math.abs(k.x - mid) < 1);
  for (const k of list) {
    if (there(k) || k.x < r.x || k.x > r.x + r.w || k.y < r.y || k.y > r.y + r.h || !wallReaches(press, r, k.x, k.wide, t)) continue;
    const half = Math.min(k.wide * G / 2, r.h / 2) - 1, free = (y) => y - half >= r.y && y + half <= r.y + r.h && !list.some((q) => q !== k && there(q) && Math.abs(q.y - y) < (q.wide + k.wide) * G / 2 - 2);
    const y = [0, -1, 1, -2, 2, -3, 3].map((n) => k.y + n * G).find((v) => free(v)) ?? k.y;
    k.x = to(k); k.y = y; const p = press.out(k.x, y); out.push({ id: k.id, x: p.x * s, y: p.y * s, ms: Math.max(LEAST, (takes - t) / speed * 1000) });
  }
  return out;
}
/** How far along its push a creature is at `t`, 0 to 1: as far as the wall that pushes it has come. `push`: { from, to: its middle on the map before
 *  and after, w: its width there }. Those far smaller than what the walls stop at are brought the last bit as they do. */
export function carried({ r, s, takes, way, tip, into }, { from, to, w }, t) {
  if (t >= takes) return 1; if (t <= 0) return 0;
  const a = into(from.x / s, from.y / s), b = into(to.x / s, to.y / s), far = b.x - a.x, reach = way(t) + tip + Math.max(0.5, w / s / G) * HALF; if (Math.abs(far) < 1) return 1;
  return Math.max(clamp(((far > 0 ? r.x + reach : r.x + r.w - reach) - a.x) / far), (t / takes) ** 16);
}
