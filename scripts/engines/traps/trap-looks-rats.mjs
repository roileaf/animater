// Rats from straight above: dropped on whoever set them off, or packed at the bottom of a pit. They are the maps' own rats
// (engines/motion/vermin.mjs), in a few more coats; a tail lies where its rat has just been.
import { G, clamp, mix, out3, seeded, tex, sprite, dust } from './trap-paint.mjs';
import { lifter, caster, near, settle, shadowOf, lay, about, overHim, wayFor, roomiest } from './trap-moves.mjs';
import { follows } from './trap-looks-snakes.mjs';
import { drawRat, RAT_COAT } from '../motion/vermin.mjs';

const TAU = Math.PI * 2, W = 96, H = 48, STRIDE = 6, JOINTS = 8, STAY = 5, DOWN = 0.36;
const COATS = [RAT_COAT, ['#8d857c', '#5f5852', '#35302c'], ['#9a7a56', '#6d5238', '#3d2c1c'], ['#4b4744', '#2c2927', '#151312']];
const ratArt = (c, coat, f) => tex(c, `traprat${coat}-${f}`, W, H, (g) => drawRat(g, f / STRIDE, { coat: COATS[coat], shade: false }));
const between = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;
// They dash and stop, dash and stop.
const gone = (q, u) => q.from + q.fast * (u + 0.94 / q.beat * Math.sin(u * q.beat + q.phase));

/** Rats drawn in one layer: every shadow under every tail, every tail under every rat. */
function pack(c, into) {
  const { PIXI } = c, shades = new PIXI.Container(), tails = new PIXI.Graphics(), bodies = new PIXI.Container(); into.addChild(shades, tails, bodies);
  return {
    one(coat, tint = 0xffffff) { const s = sprite(PIXI, ratArt(c, coat, 0)); s.rat = true; s.tint = tint; bodies.addChild(s); const shade = shadowOf(c, shades); s.visible = shade.visible = false; return { s, shade }; },
    clear() { tails.clear(); },
    hide(q) { q.s.visible = q.shade.visible = false; },
    /** `past(d)`: where its tail lies, `d` behind its middle; `trail` 0 to 1 how much it lies there rather than straight out behind. */
    put(q, { x, y, turn, size, alpha, frame, shadeAt, shadeAlpha, squash = 0, past = null, trail = 0, wag = 0 }) {
      q.s.visible = alpha > 0.004; if (!q.s.visible) { q.shade.visible = false; return; }
      q.s.texture = ratArt(c, q.coat, ((frame % STRIDE) + STRIDE) % STRIDE); q.s.position.set(x, y); q.s.rotation = turn; q.s.scale.set(size * (1 + squash * 0.12), size * (1 + squash * 0.3)); q.s.alpha = alpha; lay(q.shade, shadeAt[0], shadeAt[1], 64 * size, 34 * size, shadeAlpha * alpha, turn);
      const ca = Math.cos(turn), sa = Math.sin(turn), pts = []; for (let i = 0; i <= JOINTS; i++) { const f = i / JOINTS, d = (17 + 32 * f) * size, w = Math.sin(f * 4 - wag) * 5 * f * size, sx = x - ca * d - sa * w, sy = y - sa * d + ca * w, k = clamp(f * 2) * trail; if (k > 0 && past) { const [px, py] = past(d); pts.push([mix(sx, px, k), mix(sy, py, k)]); } else pts.push([sx, sy]); }
      for (const [more, colour] of [[1.3, 0x1d1310], [0, q.coat === 3 ? 0x7d625c : 0xa98279]]) for (let i = 0; i < JOINTS; i++) tails.lineStyle({ width: (3.4 - 2.5 * i / JOINTS) * size + more * size, color: tintOf(colour, q.s.tint), alpha: alpha * 0.96, cap: 'round' }).moveTo(...pts[i]).lineTo(...pts[i + 1]);
    },
  };
}
const tintOf = (a, b) => [16, 8, 0].reduce((n, k) => n | (Math.round((a >> k & 255) * (b >> k & 255) / 255) << k), 0);

export function rats(c) {
  const { r, layers, cfg } = c, rng = seeded(c.seed), lift = lifter(c), cast = caster(c), where = follows(c), m = { ...where() }, wide = clamp((m.w ?? G) / G, 0.6, 4), area = clamp(r.w * r.h / 40000, 0.7, 3), n = Math.min(40, Math.round([6, 11, 19][cfg.amount - 1] * area)), stays = !cfg.leaves, floor = pack(c, layers.low), him = pack(c, layers.mid), starts = [];
  const list = Array.from({ length: n }, (_, i) => {
    const on = !c.ghost && i < Math.min(3, Math.ceil(n / 4)), way = wayFor(c, rng, i, on, wide), coat = [0, 1, 2, 0, 3][i % 5], from = on ? rng() * 800 : roomiest(rng, way, starts);
    return { on, way, coat, from, by: on ? him : floor, ...(on ? him : floor).one(coat), size: (on ? 0.5 : 0.52 + rng() ** 1.6 * 0.26) * (c.ghost ? 1.7 : 1), late: i * (0.62 / n) + rng() * 0.1, fast: on ? 32 : 82 + rng() * 60, beat: 2 + rng() * 2, phase: rng() * TAU, out: rng() * 0.7 - 0.35, spin: (rng() < 0.5 ? -1 : 1) * (1.6 + rng() * 2.6), rest: 0.12 + rng() * 0.22 };
  });
  const puffs = dust(c, layers.low, list.filter((q, i) => !q.on && !(i % 2)).map((q) => { const [x, y] = q.way(gone(q, 0)); return [x, y, q.late + DOWN, 3]; }), { size: 0.45 });
  return { hit: 0.36, touch: 'jolt', shake: 0.2, settles: Infinity, lasts: stays ? Infinity : STAY + 2, grit: ['#b7b2a6', '#8f897c', '#5d5348'], marks: list.slice(0, 16).map((q) => { const [x, y] = q.way(gone(q, 0)); return { x: x + (q.on ? m.x : 0), y: y + (q.on ? m.y : 0), w: 44 * q.size * 1.4, h: 34 * q.size * 1.4, dark: 0.7 }; }), set(t, back) {
    puffs(t, back); floor.clear(); him.clear(); if (t > 0 && (stays || t < STAY)) { const at = where(); m.x = at.x; m.y = at.y; }
    for (const q of list) {
      const k = clamp((t - q.late) / DOWN); if (k <= 0 || t <= 0 || back >= 1) { q.by.hide(q); continue; }
      const later = Math.max(0, t - q.late - DOWN), leave = STAY + q.late * 0.4, away = stays ? 0 : Math.max(0, t - leave), about = Math.max(0, Math.min(t, stays ? Infinity : leave) - q.late - DOWN - q.rest), u = gone(q, about), ox = q.on ? m.x : 0, oy = q.on ? m.y : 0;
      let [x, y] = q.way(u); const [px, py] = q.way(u + 1.5), facing = Math.atan2(py - y, px - x); x += ox; y += oy; let turn = facing, walked = u;
      if (away > 0) { const a = Math.atan2(y - m.y, x - m.x) + q.out, far = away * 250 * clamp(away / 0.25); x += Math.cos(a) * far; y += Math.sin(a) * far; turn = between(facing, a, clamp(away / 0.18)); walked += far; }
      // Dropped, it comes down turning over itself with its feet going, lands with a bounce, gathers itself, and is off.
      const z = (1 - k * k) * 1.6 + settle(later, 9, 15) * 0.16, [lx, ly] = lift(z), alpha = clamp(k * 6) * (1 - clamp((away - 0.45) / 0.45)) * (1 - back), size = q.size * near(z * 0.7), [sx, sy] = cast(2.5 + z * 12, 3.5 + z * 14); turn += q.spin * (1 - out3(clamp((k + clamp(later / 0.12)) / 2)));
      q.by.put(q, { x: x + lx, y: y + ly, turn, size, alpha, frame: Math.floor(later <= q.rest ? (k < 1 ? t * 22 : 0) : walked / (4.4 * q.size * 1.6)), shadeAt: [x + sx, y + sy], shadeAlpha: mix(0.62, 0.18, clamp(z)), squash: k >= 1 ? Math.exp(-later * 12) : 0, past: (d) => { const [a, b] = q.way(u - d); return [a + ox, b + oy]; }, trail: clamp((later - q.rest) / 0.4) * (1 - clamp(away / 0.2)), wag: t * (k < 1 ? 16 : 5) + q.phase });
    }
  } };
}

/** The rats of a pit: packed on its floor under the shadow of its mouth, and a few up whoever fell in. Gives what draws them. */
export function pitRats(c, box) {
  const { PIXI, r, layers } = c, rng = seeded(c.seed), PW = r.w, PH = r.h, d = Math.min(PW, PH) * 0.23, floor = new PIXI.Container(), climb = new PIXI.Container(), where = follows(c), cast = caster(c);
  const dark = sprite(PIXI, tex(c, `ratshade${PW}x${PH}`, PW, PH, (g) => { const l = g.createLinearGradient(0, 0, PW * 0.75, PH * 0.75); l.addColorStop(0, 'rgba(0,0,0,.66)'); l.addColorStop(0.5, 'rgba(0,0,0,.14)'); l.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = l; g.fillRect(0, 0, PW, PH); }), 0, 0);
  box.addChild(floor, dark); layers.mid.addChild(climb);
  // Two deep where there is no more floor: those underneath darker.
  const n = Math.round(clamp((PW - d * 2) * (PH - d * 2) / 320, 14, 70)), size = clamp((Math.min(PW, PH) - d * 2) / 108, 0.55, 1.2) * 0.46, room = 17 * size, wide = [PW / 2 - d - room, PH / 2 - d - room].map((v) => Math.max(2, v)), under = pack(c, floor), upper = pack(c, floor), him = pack(c, climb);
  // Each keeps to a part of the floor, the corners in turn, so that they fill it to its walls.
  const nook = (i) => { const k = 0.42 + rng() * 0.3, sx = i % 2 ? 1 : -1, sy = i % 4 < 2 ? 1 : -1, out = (1 - k) * (i % 5 === 4 ? rng() * 0.4 : 0.75 + rng() * 0.25); return about(rng, PW / 2 + sx * wide[0] * out, PH / 2 + sy * wide[1] * out, wide[0] * k, wide[1] * k); };
  const list = Array.from({ length: n }, (_, i) => { const low = i < n * 0.6, coat = [0, 1, 2, 0, 3][i % 5], by = low ? under : upper; return { by, coat, ...by.one(coat, low ? 0xb8afa2 : 0xf2eadd), way: nook(i), from: rng() * 900, size: size * (0.86 + rng() * 0.3), fast: 24 + rng() * 40, beat: 1.6 + rng() * 2, phase: rng() * TAU }; });
  const over = Array.from({ length: 3 }, (_, i) => ({ by: him, coat: [0, 2, 1][i], ...him.one([0, 2, 1][i], 0xe2dacd), way: overHim(rng, i, 0.55), from: rng() * 300, size: size * 0.86, fast: 22 + i * 6, beat: 2 + i * 0.6, phase: rng() * TAU, late: 0.6 + i * 0.45 }));
  return (t, back, now) => {
    const on = t > 0, at = where(); floor.visible = dark.visible = on; climb.position.set(at.x, at.y); for (const p of [under, upper, him]) p.clear(); if (!on) { for (const q of over) him.hide(q); return; }
    for (const q of [...list, ...over]) { const u = gone(q, now), [x, y] = q.way(u), [px, py] = q.way(u + 1.5), [sx, sy] = cast(2, 3); q.by.put(q, { x, y, turn: Math.atan2(py - y, px - x), size: q.size, alpha: q.late === undefined ? 1 : clamp((t - q.late) / 0.4) * (1 - clamp(back * 2)), frame: Math.floor(u / (7 * q.size)), shadeAt: [x + sx, y + sy], shadeAlpha: 0.7, past: (e) => q.way(u - e), trail: 1, wag: now * 5 + q.phase }); }
  };
}
