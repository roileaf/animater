// How things in a trap fall and lie, and how small creatures get about on its floor: shared by the looks that need it.
import { clamp, mix, sprite, softDisc } from './trap-paint.mjs';

const TAU = Math.PI * 2;
/** Where something `z` above the floor is seen: high things lean up and to the left on the map, however the trap is turned. */
export const lifter = (c) => { const p = c.cast(-22, -62); return (z) => [p.x * z, p.y * z]; };
/** How far off a shadow lies, as the map sees it. */
export const caster = (c) => { const a = c.cast(1, 0), b = c.cast(0, 1); return (x, y) => [a.x * x + b.x * y, a.y * x + b.y * y]; };
export const near = (z) => 1 + z * 0.72;
/** The little hops of something that has landed, `later` seconds after. */
export const settle = (later, rate = 8, beat = 14) => Math.exp(-later * rate) * Math.abs(Math.sin(later * beat));
export const shadowOf = (c, into) => { const s = sprite(c.PIXI, softDisc(c)); into.addChild(s); return s; };
export const lay = (s, x, y, w, h, alpha, turn = 0) => { s.position.set(x, y); s.scale.set(w / 50, h / 50); s.rotation = turn; s.alpha = alpha; s.visible = alpha > 0.004; };

// A way about the floor that comes back to its start, measured by the distance along it.
export const about = (rng, x, y, w, h) => {
  const k = Math.min(0.5, 70 / Math.max(w, h)) + rng() * 0.4, ox = x + (rng() - 0.5) * 2 * w * (1 - k), oy = y + (rng() - 0.5) * 2 * h * (1 - k), [a, b, d] = [rng() * TAU, rng() * TAU, rng() * TAU], turn = rng() < 0.5 ? 1 : -1, n = 2 + Math.floor(rng() * 2), at = (q) => [ox + w * k * (0.72 * Math.cos(q * turn + a) + 0.28 * Math.sin(q * n + b)), oy + h * k * (0.72 * Math.sin(q * turn + a) + 0.28 * Math.cos(q * n + d))];
  const pts = Array.from({ length: 361 }, (_, i) => at(i / 360 * TAU)), run = [0]; for (let i = 1; i < 361; i++) run.push(run[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); const long = run[360];
  return (u) => { const v = ((u % long) + long) % long; let lo = 0, hi = 360; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (run[m] <= v) lo = m; else hi = m; } const f = (v - run[lo]) / (run[hi] - run[lo] || 1); return [mix(pts[lo][0], pts[hi][0], f), mix(pts[lo][1], pts[hi][1], f)]; };
};
// On a creature they go round and over it, now nearer its middle, now nearer its edge.
export const overHim = (rng, i, wide) => { const a = rng() * TAU, turn = i % 2 ? 1 : -1; return (u) => { const k = u / 30 / wide * turn + a, q = (24 + 13 * Math.sin(u / 47 + i * 2)) * wide; return [Math.cos(k) * q, Math.sin(k) * q * 0.92]; }; };
/** A creature's own way: over whoever set it off (`on`), or about the region, kept inside it. */
export function wayFor(c, rng, i, on, wide) {
  if (on) return overHim(rng, i, wide);
  const { r } = c; if (c.boxed) return about(rng, r.x + r.w / 2, r.y + r.h / 2, r.w * 0.46, r.h * 0.46);
  let way = null; for (let go = 0; go < 30; go++) { const k = mix(0.3, 0.12, go / 30); way = about(rng, r.x + rng() * r.w, r.y + rng() * r.h, r.w * k, r.h * k); let good = true; for (let u = 0; u < 900 && good; u += 25) good = c.inside(...way(u)); if (good) break; }
  return way;
}
/** Where along its way one starts: there where most room is left between the others (`starts`, added to). */
export function roomiest(rng, way, starts) {
  let best = -1, from = 0; for (let go = 0; go < 12; go++) { const u = rng() * 800, [x, y] = way(u), d = Math.min(1e6, ...starts.map(([a, b]) => Math.hypot(a - x, b - y))); if (d > best) { best = d; from = u; } }
  starts.push(way(from)); return from;
}
