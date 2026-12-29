// The signs that come before something falls, drawn while its trap waits: its shadow gathering on the floor where it will land, and
// crumbs of it coming down first. They keep their own time (`t`: seconds since the trap was set off), however fast the trap is.
import { clamp, mix, out3, seeded, dust } from './trap-paint.mjs';
import { lifter, caster, near, settle, shadowOf, lay } from './trap-looks-falls.mjs';
const TAU = Math.PI * 2;

/** What draws the signs of a look that has `marks` [{ x, y, w, h }] (where it lands; `dark`: how deep its shadow is, 1 when left out) and `grit` (the colours of its crumbs). */
export function trapSigns(c, look) {
  const { warn, wait } = c.cfg, shadow = warn === 'shadow' || warn === 'both', crumbly = warn === 'crumbs' || warn === 'both'; if (!(wait > 0) || (!shadow && !crumbly) || !look.marks.length) return () => {};
  const { PIXI, layers } = c, lift = lifter(c), cast = caster(c), rng = seeded(c.seed + 99), under = new PIXI.Container(), crumbs = new PIXI.Container(); layers.low.addChildAt(under, 0); layers.high.addChild(crumbs);
  const pools = shadow ? look.marks.map((q) => ({ ...q, s: shadowOf(c, under), core: shadowOf(c, under) })) : [];
  const spots = look.marks, bits = crumbly ? Array.from({ length: Math.round(26 + wait * 38) }, (_, i) => { const q = spots[Math.floor(rng() * spots.length)], col = look.grit[i % look.grit.length], g = new PIXI.Graphics().lineStyle(0.3, 0x15110c, 0.6).beginFill(parseInt(col.slice(1), 16)).drawPolygon(Array.from({ length: 5 + i % 3 }, (_, j, a = (j + rng() * 0.7) / (5 + i % 3) * TAU, d = 0.9 + rng() * 1.5) => [Math.cos(a) * d * 1.25, Math.sin(a) * d]).flat()).endFill(), dark = shadowOf(c, under); crumbs.addChild(g); const a = rng() * TAU, d = Math.sqrt(rng()) * 0.5; return { g, dark, x: q.x + Math.cos(a) * d * q.w, y: q.y + Math.sin(a) * d * q.h, at: wait * rng() ** 0.72 - 0.3, big: 0.4 + rng() ** 2.4 * 1.05, turn: rng() * TAU, hop: rng() * TAU, far: 4 + rng() * 12 }; }) : [];
  const puffs = crumbly ? dust(c, crumbs, Array.from({ length: Math.round(3 + wait * 3) }, () => { const q = spots[Math.floor(rng() * spots.length)]; return [q.x + (rng() - 0.5) * q.w * 0.7, q.y + (rng() - 0.5) * q.h * 0.7, rng() * wait, 2]; }), { size: 0.5 }) : () => {};
  return (t, back) => {
    const on = t > 0 && back < 1, k = clamp(t / wait), after = Math.max(0, t - wait); under.visible = crumbs.visible = on; if (!on) return; puffs(t, back);
    for (const p of pools) { const [sx, sy] = cast(14 * (1 - k), 16 * (1 - k)), deep = k ** 1.1, tremble = 1 + Math.sin(t * 21) * 0.012 * k; lay(p.s, p.x + sx, p.y + sy, p.w * mix(0.5, 1.06, k) * tremble * 1.15, p.h * mix(0.5, 1.06, k) * tremble * 1.15, 0.9 * (p.dark ?? 1) * deep * (1 - clamp(after / 0.35)) * (1 - back)); lay(p.core, p.x + sx, p.y + sy, p.w * mix(0.3, 0.9, k) * tremble, p.h * mix(0.3, 0.9, k) * tremble, 0.75 * (p.dark ?? 1) * deep * (1 - clamp(after / 0.35)) * (1 - back)); }
    for (const p of bits) { const u = (t - Math.max(0, p.at)) / 0.32; p.g.visible = p.dark.visible = u > 0 && back < 1; if (!p.g.visible) continue; const home = u < 1.6 ? crumbs : under; if (p.g.parent !== home) home.addChild(p.g); const f = clamp(u), z = (1 - f * f) * 1.6, e = out3((u - 1) / 1.2), [lx, ly] = lift(z + settle(Math.max(0, (u - 1) * 0.32), 12, 20) * 0.12), x = p.x + Math.cos(p.hop) * p.far * e, y = p.y + Math.sin(p.hop) * p.far * e; p.g.position.set(x + lx, y + ly); p.g.scale.set(p.big * near(z)); p.g.rotation = p.turn + u * 2 * (u < 3 ? 1 : 0) + (u >= 3 ? 6 : 0); p.g.alpha = clamp(u * 5) * (1 - back); const [sx, sy] = cast(1.5 + z * 9, 2 + z * 10); lay(p.dark, x + sx, y + sy, 8 * p.big, 7 * p.big, 0.45 * f * (1 - back)); }
  };
}
