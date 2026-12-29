// What the trap looks are drawn with: easing, chance that repeats, pictures painted once and shared, soft shadows and dust.
// The looks are drawn as if a square were always this wide; their layers are scaled to the scene's own grid.
import { turned, middleOf, aboveOf } from './trap-lie.mjs';
import { trapKind } from './trap-model.mjs';
import { wayOf } from './trap-way.mjs';
export const G = 100;
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const mix = (a, b, k) => a + (b - a) * k;
export const out3 = (x) => 1 - (1 - clamp(x)) ** 3;
export const over = (x) => { x = clamp(x); const c = 1.9; return 1 + (c + 1) * (x - 1) ** 3 + c * (x - 1) ** 2; };
export const bump = (x) => { x = clamp(x); return x < 0.55 ? (x / 0.55) ** 2 : 1 - Math.sin((x - 0.55) / 0.45 * Math.PI) * 0.09; };
export const seeded = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

// Pictures painted once, shared by every trap that uses them and freed with the last one.
const pictures = new Map();
/** A picture of the trap being built (`c`), `w` by `h` units, painted by `draw` at three pixels a unit (fewer for a huge one). */
export function tex(c, key, w, h, draw) { return keep(c, key, () => { const k = Math.min(3, 2048 / Math.max(w, h)), el = c.canvas(); el.width = Math.ceil(w * k); el.height = Math.ceil(h * k); const g = el.getContext('2d'); g.scale(k, k); draw(g, w, h); return c.PIXI.Texture.from(el, { resolution: k, mipmap: c.PIXI.MIPMAP_MODES.ON }); }); }
export function keep(c, key, make) {
  let p = pictures.get(key); if (!p || p.texture.destroyed) { p = { texture: make(), by: new Set() }; pictures.set(key, p); }
  p.by.add(c); (c.kept ??= new Set()).add(key); return p.texture;
}
export function letGo(c) { for (const key of c.kept ?? []) { const p = pictures.get(key); if (!p) continue; p.by.delete(c); if (!p.by.size) { pictures.delete(key); p.texture.destroy(true); } } c.kept = null; }
export const sprite = (PIXI, texture, ax = 0.5, ay = 0.5) => { const s = new PIXI.Sprite(texture); s.anchor.set(ax, ay); return s; };
// Scratches and grain, the kit's fine work: hairlines of the piece's own light and dark.
export function wear(g, w, h, rng, n, light, dark, dir = 0) {
  g.save(); g.globalCompositeOperation = 'source-atop'; g.lineWidth = 0.35;
  for (let i = 0; i < n; i++) { const x = rng() * w, y = rng() * h, a = dir + (rng() - 0.5) * 0.4, l = 2 + rng() * 9; g.globalAlpha = 0.08 + rng() * 0.22; g.strokeStyle = rng() < 0.5 ? light : dark; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
  g.restore();
}
export const softDisc = (c) => tex(c, 'soft', 64, 64, (g) => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(0,0,0,.95)'); r.addColorStop(0.45, 'rgba(0,0,0,.55)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); });
export const puffTex = (c) => tex(c, 'puff', 90, 90, (g) => { const rng = seeded(5); for (let i = 0; i < 46; i++) { const a = rng() * 6.28, d = rng() ** 0.7 * 26, x = 45 + Math.cos(a) * d, y = 45 + Math.sin(a) * d, r = 6 + rng() * 13, s = g.createRadialGradient(x, y, 0, x, y, r); const v = 112 + rng() * 46; s.addColorStop(0, `rgba(${v},${v * 0.94},${v * 0.84},.1)`); s.addColorStop(1, `rgba(${v},${v * 0.94},${v * 0.84},0)`); g.fillStyle = s; g.fillRect(0, 0, 90, 90); } });

// Dust thrown outward from a point: puffs that swell and thin.
export function dust(c, into, points, { size = 1, seed = 3 } = {}) {
  const { PIXI } = c;
  const rng = seeded(seed), list = points.flatMap(([x, y, at, n = 7]) => Array.from({ length: n }, () => { const s = sprite(PIXI, puffTex(c)); s.rotation = rng() * 6.28; into.addChild(s); const a = rng() * 6.28; return { s, x, y, at: at + rng() * 0.06, dx: Math.cos(a), dy: Math.sin(a), far: 24 + rng() * 52, big: (0.6 + rng() * 0.7) * size, life: 0.7 + rng() * 0.8 }; }));
  return (t, back = 0) => { for (const p of list) { const k = (t - p.at) / p.life; p.s.visible = k > 0 && k < 1 && back < 1; if (!p.s.visible) continue; const e = out3(k); p.s.position.set(p.x + p.dx * p.far * e * size, p.y + p.dy * p.far * e * size); p.s.scale.set(p.big * (0.5 + e)); p.s.alpha = 0.85 * (1 - k) ** 1.4 * (1 - back); } };
}

// Which way a look is drawn, and on what box. One with a direction of its own is turned with its region and by its own setting, and
// keeps its size however it is turned; any other only as little as fits the region, so its light stays where it was.
const laid = (trap, lie, about, s) => {
  const turn = trapKind(trap.kind)?.uses.includes('turn') ? (lie.turn + (trap.turn ?? 0)) % 360 : lie.turn - 90 * Math.round(lie.turn / 90), by = (turn - lie.turn) * Math.PI / 180, c = Math.cos(by) ** 2, w = (lie.w * c + lie.h * (1 - c)) / s, h = (lie.h * c + lie.w * (1 - c)) / s;
  if (!turn && !lie.turn) return { turn: 0, r: { x: lie.x / s, y: lie.y / s, w: lie.w / s, h: lie.h / s } };
  const m = turned({ x: (lie.x + lie.w / 2) / s, y: (lie.y + lie.h / 2) / s }, about, lie.turn - turn); return { turn, r: { x: m.x - w / 2, y: m.y - h / 2, w, h } };
};
/** The trap being built, in a square of 100: its layers are containers of its own, scaled to the scene's grid, on the ones given, and
 *  turned with its region: a look draws as if the region stood straight (`r`). `out` and `into` go between there and the map (both in
 *  squares of 100), `long` whether the region is wider than high as the look sees it, `size` the shorter side it has. */
export function trapContext({ PIXI, trap, box, inside = () => true, areas = null, from = null, layers, grid = 100, seed = 3, blast = null, who = null, here = null, thumb = false, canvas = () => document.createElement('canvas'), ...more }) {
  const s = grid / G, about = middleOf({ x: box.x / s, y: box.y / s, w: box.w / s, h: box.h / s }), lie = box.tilt ?? { turn: 0, ...box }, { turn, r } = laid(trap, lie, about, s), a0 = turn * Math.PI / 180;
  const out = turn ? (x, y) => turned({ x, y }, about, turn) : (x, y) => ({ x, y }), into = turn ? (x, y) => turned({ x, y }, about, -turn) : out;
  const o = out(0, 0), own = {}; for (const k of ['low', 'mid', 'high', 'glow']) { const n = own[k] = new PIXI.Container(); n.scale.set(s); n.rotation = a0; n.position.set(o.x * s, o.y * s); layers[k].addChild(n); }
  const flat = (a) => { const list = []; for (let i = 0; i + 1 < a.length; i += 2) { const p = into(a[i] / s, a[i + 1] / s); list.push(p.x, p.y); } return list; };
  const c = { ...more, PIXI, cfg: trap, r, s, layers: own, seed, canvas, ghost: thumb, spots: [], areas: (areas ?? []).map((a) => Object.assign(flat(a), { holes: (a.holes ?? []).map(flat) })),
    box, grid, out, into, turn: a0, long: lie.w >= lie.h, size: Math.min(lie.w, lie.h) / s, w0: lie.w / s, h0: lie.h / s,
    // Where darts and flame come from: the GM's point, else just past the middle of its top edge.
    from: ((p) => into(p.x / s, p.y / s))(from ?? aboveOf(box, grid)),
    inside: (x, y) => { const p = out(x, y); return inside(p.x * s, p.y * s); }, blast: blast ? (x, y, radius, energy) => { const p = out(x, y); blast(p.x * s, p.y * s, radius * s, energy); } : null,
    who: who ? () => { const w = who(); if (!w) return w; const p = into(w.x / s, w.y / s); return { ...w, x: p.x * s, y: p.y * s }; } : null,
    // Every creature standing in it now; one of the engine's own, and the way a boulder rolls, in the look's measure.
    here: () => (here?.() ?? []).map((w) => ({ ...w, ...into(w.x / s, w.y / s), wide: Math.max(0.5, (w.w || grid) / grid) })), seen: (w) => ({ ...into(w.x / s, w.y / s), wide: Math.max(0.5, (w.w || grid) / grid) }),
    way: trap.kind === 'roll' ? wayOf(trap, box, grid, more.single ? from : null).map((p) => into(p.x / s, p.y / s)) : null,
    // How far off a shadow lies, said as the map sees it (light falls from its upper left, however the trap is turned).
    cast: (x, y) => (turn ? turned({ x, y }, { x: 0, y: 0 }, -turn) : { x, y }),
    // Outlines from the look's own measure to the scene's, and something put on a layer (whose own corner is at `x`, `y`) to be drawn in the scene's.
    onMap: (list) => { const got = []; for (let i = 0; i + 1 < list.length; i += 2) { const p = out(list[i], list[i + 1]); got.push(p.x * s, p.y * s); } return got; },
    mapped: (n, x = 0, y = 0) => { const p = into(0, 0); n.scale.set(1 / s); n.rotation = -a0; n.position.set(p.x - x, p.y - y); return n; } };
  const near = turn ? Math.max(1, 1.5 / s) : 1; // (Foundry rounds the corners of a tilted one to whole pixels.)
  c.boxed = !c.areas.length || (c.areas.length === 1 && !c.areas[0].holes.length && c.areas[0].length === 8 && c.areas[0].every((v, i) => { const [a, b] = i % 2 ? [r.y, r.y + r.h] : [r.x, r.x + r.w]; return Math.abs(v - a) < near || Math.abs(v - b) < near; }));
  c.finish = (look) => ({ again: 0, lasts: Infinity, settles: Infinity, shake: 0, ...look, get spots() { return c.spots.map(({ x, y }) => { const p = out(x, y); return { x: p.x * s, y: p.y * s }; }); }, destroy() { if (c.gone) return; c.gone = true; c.leaving?.(); for (const l of Object.values(own)) l.destroy({ children: true }); c.freed?.(); letGo(c); } });
  return c;
}
/** The region's outline as a mask for one of its layers, or nothing where it is a plain box. */
export function cutToRegion(c, target, into) {
  if (c.boxed) return; const g = new c.PIXI.Graphics(); g.beginFill(0xffffff); for (const a of c.areas) { g.drawPolygon(a); for (const h of a.holes) { g.beginHole(); g.drawPolygon(h); g.endHole(); } } g.endFill(); into.addChild(g); target.mask = g;
}
