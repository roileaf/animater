// What an electric light shows over its own light (lighting/electric-looks.mjs), seen from straight above: a failing tube in
// its fitting, the lit letters of a neon sign, the flash at an alarm's glass, and a broken lamp's arc and the sparks it
// throws across the floor, cooling from white to red as they skid. No smoke. Over the lighting, on this screen only. All
// of it sprites made once and moved, never shapes redrawn each frame (that garbage stalled the canvas: light-flames.mjs).

import { chance, PIECES, TWIN_AT } from '../lighting/electric-looks.mjs';
import { fireGlowTexture } from './light-flames.mjs';

// The sparks of a burst: this many at Intensity 5, more the fiercer (the second spit about half as many).
export const SPARKS_MOST = 54;
export const sparksOf = (intensity = 5) => Math.min(SPARKS_MOST, Math.round(30 * (0.5 + 0.1 * (Number(intensity) || 5))));

// One spark of a burst (pure): which way it flies (radians), how fast, how long it lives (s), when it lands, and the way it
// skids off once it has.
const DRAG = 3.4;
export function sparkOf(burst, i, salt = 100) {
  const c = (n) => chance(burst * 131 + i, salt + n), lean = chance(burst, salt) * Math.PI * 2;
  return { angle: lean + (c(2) - 0.5) * (i % 3 ? 2.6 : Math.PI * 2), speed: 2.4 + 7 * c(3) ** 1.5, life: 0.35 + 1.15 * c(1) ** 1.6, kick: (c(4) - 0.5) * 1.5, land: 0.22 + 0.25 * c(5) };
}
// Where it is at `age` seconds (pure), in squares from the lamp.
export function sparkPlace(s, age) {
  const a = Math.max(0, age), far = (t) => (s.speed / DRAG) * (1 - Math.exp(-DRAG * t));
  const first = far(Math.min(a, s.land)), rest = a > s.land ? (far(a) - far(s.land)) * 0.7 : 0;
  return { x: Math.cos(s.angle) * first + Math.cos(s.angle + s.kick) * rest, y: Math.sin(s.angle) * first + Math.sin(s.angle + s.kick) * rest };
}
// Its colour as it cools (pure): `f` 0 to 1 through its life.
export const sparkHeat = (f) => (f < 0.18 ? 0xfff7e0 : f < 0.45 ? 0xffc752 : f < 0.75 ? 0xff731a : 0xbf290a);
// How long it may fly (pure, s) before it meets the edge of what its light reaches (`inside(x, y)`, squares from the lamp).
export function sparkStops(s, inside) {
  for (let t = 0.05; t < s.life; t += 0.1) { const p = sparkPlace(s, t); if (!inside(p.x, p.y)) return t - 0.05; }
  return s.life;
}

const mixHex = (r, g, b) => (Math.round(255 * Math.min(1, Math.max(0, r))) << 16) | (Math.round(255 * Math.min(1, Math.max(0, g))) << 8) | Math.round(255 * Math.min(1, Math.max(0, b)));
const rgbOf = (hex) => [(hex >> 16 & 255) / 255, (hex >> 8 & 255) / 255, (hex & 255) / 255];
// Glass lit by its gas (pure): nearly white where it burns, its own colour as it dims, grey when out.
export const glassTint = (hex, level) => { const l = Math.min(1, level); return mixHex(...rgbOf(hex).map((v) => 0.16 + 0.1 * v + l * (0.45 + 0.4 * v))); };

// A neon sign's letters (pure): uneven widths, as letters are, as shares of its length.
const LETTERS = [0.17, 0.125, 0.193, 0.148, 0.204, 0.16];
export const letterSpans = (half) => { let at = -half; return LETTERS.map((w) => { const from = at, wide = w * half * 2; at += wide; return { x: from + wide / 2, w: wide * 0.82 }; }); };

const ARCS = 2, JOINTS = 5;
// The tube's glass is drawn in finer slices than its light has pieces, so its worn end fades rather than steps.
const SLICES = 24;
export const levelAlong = (levels, share) => { const at = Math.max(0, Math.min(levels.length - 1, share * levels.length - 0.5)), i = Math.min(levels.length - 2, Math.floor(at)); return levels[i] + (levels[i + 1] - levels[i]) * (at - i); };

/** The layer: sync([{ key, look, source, x, y, color, visible, lamp, sparks, scale, grid, turn, intensity }]) keeps one lamp a light (`lamp`: draw the tube or the sign itself; `sparks`: throw them); tick() draws each as its light's animation left it (source.animation.electric); clear(). */
export function createElectricLamps({ PIXI, root }) {
  const lamps = new Map();
  let glowTex = null;
  const glow = () => (glowTex && !glowTex.baseTexture?.destroyed ? glowTex : (glowTex = fireGlowTexture(PIXI)));
  const ADD = () => PIXI.BLEND_MODES?.ADD ?? 1;
  const sprite = (box, texture, add = true) => { const s = new PIXI.Sprite(texture); s.anchor.set(0.5); s.eventMode = 'none'; if (add) s.blendMode = ADD(); box.addChild(s); return s; };
  const size = (s, w, h = w) => { s.width = w; s.height = h; };
  const drop = (l) => { try { l.box.destroy({ children: true }); } catch { /* gone */ } };
  const build = (spec) => {
    const box = new PIXI.Container(), g = spec.grid * spec.scale, l = { box, look: spec.look };
    box.eventMode = 'none';
    if (spec.look === 'tube' && spec.lamp) {
      // The fitting, inked as the maps are, then the glass, a glow along it and one at either end.
      const half = g * 0.95, w = g * 0.12, body = l.body = new PIXI.Graphics();
      body.lineStyle(Math.max(1, g * 0.03), 0x08090a, 1).beginFill(0xffffff).drawRoundedRect(-half - g * 0.09, -w, half * 2 + g * 0.18, w * 2, g * 0.035).endFill();
      box.addChild(body);
      l.glass = Array.from({ length: SLICES }, (_, i) => { const s = sprite(box, PIXI.Texture.WHITE, false); s.x = half * ((i + 0.5) / (SLICES / 2) - 1); size(s, half * 2 / SLICES + 0.5, g * 0.085); return s; });
      l.glows = Array.from({ length: PIECES }, (_, i) => { const s = sprite(box, glow()); s.x = half * ((i + 0.5) / (PIECES / 2) - 1); size(s, g * 1.1); return s; });
      l.ends = [-1, 1].map((side) => { const s = sprite(box, glow()); s.x = side * half; s.tint = 0xff7326; size(s, g * 0.5); return s; });
    } else if (spec.look === 'neon' && spec.lamp) {
      const spans = letterSpans(g * 1.1);
      l.backs = spans.map(({ x, w }) => { const s = sprite(box, PIXI.Texture.WHITE, false); s.x = x; s.tint = 0x0a0608; size(s, w + g * 0.05, g * 0.1); return s; });
      l.glass = spans.map(({ x, w }) => { const s = sprite(box, PIXI.Texture.WHITE, false); s.x = x; size(s, w, g * 0.045); return s; });
      l.glows = spans.map(({ x }) => { const s = sprite(box, glow()); s.x = x; size(s, g * 0.75); return s; });
    } else if (spec.look === 'strobe') { l.wide = sprite(box, glow()); size(l.wide, g * 2.2); l.heart = sprite(box, glow()); size(l.heart, g * 0.55); }
    else if (spec.look === 'sparking') {
      l.wide = sprite(box, glow()); size(l.wide, g * 3); l.heart = sprite(box, glow()); size(l.heart, g * 0.6);
      l.arcs = Array.from({ length: ARCS * JOINTS }, () => sprite(box, PIXI.Texture.WHITE));
      l.sparks = []; l.spits = [];
    }
    root().addChild(box);
    return l;
  };
  const between = (s, ax, ay, bx, by, thick) => { s.position.set((ax + bx) / 2, (ay + by) / 2); s.rotation = Math.atan2(by - ay, bx - ax); size(s, Math.max(thick, Math.hypot(bx - ax, by - ay)), thick); };
  // The arc: a crooked path or two from the lamp, a new one each moment it burns.
  const drawArc = (l, st, g) => {
    const frame = Math.floor(st.t * 24), on = st.arc > 0.06;
    for (let i = 0; i < ARCS; i++) {
      const way = chance(frame, i) * Math.PI * 2; let x = 0, y = 0;
      for (let j = 0; j < JOINTS; j++) {
        const s = l.arcs[i * JOINTS + j]; s.visible = on; if (!on) continue;
        const a = way + (chance(frame * 7 + j, i + 3) - 0.5) * 2.2;
        const nx = x + Math.cos(a) * g * 0.15, ny = y + Math.sin(a) * g * 0.15;
        between(s, x, y, nx, ny, g * 0.02); s.tint = 0xdcebff; s.alpha = Math.min(1, st.arc); x = nx; y = ny;
      }
    }
  };
  const drawSparks = (l, spec, st, g) => {
    let used = 0;
    const b = spec.sparks ? st.burst : null;
    for (const twin of b ? [false, true] : []) {
      if (twin && !b.twin) continue;
      const age = b.age - (twin ? TWIN_AT + 0.01 : 0.02); if (age < 0 || age > 1.5) continue;
      // A spit's sparks are worked out once, as it begins: where each would meet a wall it dies.
      const id = `${b.n}:${twin}`; let spit = l.spits[+twin];
      if (spit?.id !== id) {
        const shape = spec.source.shape, { x, y } = spec.source.data, inside = (dx, dy) => { try { return shape?.contains ? shape.contains(x + dx * g, y + dy * g) : true; } catch { return true; } };
        const n = sparksOf(spec.intensity);
        spit = l.spits[+twin] = { id, list: Array.from({ length: twin ? Math.round(n * 0.55) : n }, (_, i) => { const s = sparkOf(b.n, i, twin ? 200 : 100); s.stops = sparkStops(s, inside); return s; }) };
      }
      for (const s of spit.list) {
        if (age > s.stops) continue;
        const at = used++; if (!l.sparks[at]) l.sparks[at] = { halo: sprite(l.box, glow()), line: sprite(l.box, PIXI.Texture.WHITE) };
        const { halo, line } = l.sparks[at], f = age / s.life, p = sparkPlace(s, age), q = sparkPlace(s, age - 0.035);
        halo.visible = line.visible = true;
        between(line, q.x * g, q.y * g, p.x * g, p.y * g, g * (0.042 - 0.019 * f));
        line.tint = sparkHeat(f); line.alpha = f < 0.75 ? 1 : (1 - f) * 4;
        halo.position.set(p.x * g, p.y * g); size(halo, g * 0.4); halo.tint = 0xff8026; halo.alpha = 0.3 * (1 - f) * line.alpha;
      }
    }
    for (let i = used; i < l.sparks.length; i++) l.sparks[i].halo.visible = l.sparks[i].line.visible = false;
  };
  return {
    sync(list = []) {
      const want = new Set();
      for (const spec of list) {
        want.add(spec.key);
        const made = `${spec.look}|${spec.lamp}|${spec.scale}|${spec.grid}`;
        let l = lamps.get(spec.key);
        if (l && (l.made !== made || l.box.destroyed)) { drop(l); lamps.delete(spec.key); l = null; }
        if (!l) { l = build(spec); l.made = made; lamps.set(spec.key, l); }
        l.spec = spec; l.box.visible = spec.visible !== false;
      }
      for (const [key, l] of lamps) if (!want.has(key)) { drop(l); lamps.delete(key); }
    },
    tick() {
      for (const l of lamps.values()) {
        if (!l.box.visible) continue;
        try {
          const { spec } = l, { source } = spec, st = source.animation?.electric, g = spec.grid * spec.scale, color = spec.color ?? 0xffffff;
          if (!st || !source.data) continue;
          l.box.position.set(source.data.x, source.data.y);
          if (l.glass) l.box.rotation = spec.turn;
          if (l.body) l.body.tint = mixHex(0.1 + 0.2 * st.level, 0.11 + 0.21 * st.level, 0.12 + 0.22 * st.level);
          l.glass?.forEach((s, i) => { s.tint = glassTint(color, l.look === 'tube' ? levelAlong(st.levels, (i + 0.5) / SLICES) : st.levels[i]); });
          l.glows?.forEach((s, i) => { s.tint = color; s.alpha = st.levels[i] * (l.look === 'neon' ? 0.5 : 0.25); });
          l.ends?.forEach((s) => { s.alpha = st.ends * 0.75; });
          if (l.look === 'strobe') { l.wide.tint = color; l.wide.alpha = Math.min(1, st.level) * 0.5; l.heart.tint = glassTint(color, 1); l.heart.alpha = Math.min(1, st.level); }
          if (l.look === 'sparking') {
            l.wide.tint = color; l.wide.alpha = Math.min(1, st.arc) * 0.5;
            l.heart.tint = st.arc > 0.06 ? 0xf2faff : 0xff8c40; l.heart.alpha = Math.min(1, Math.max(st.arc, st.level * 0.8));
            drawArc(l, st, g); drawSparks(l, spec, st, g);
          }
        } catch { /* mid-teardown: the next sync drops it */ }
      }
    },
    clear() { for (const l of lamps.values()) drop(l); lamps.clear(); },
    get count() { return lamps.size; },
  };
}
