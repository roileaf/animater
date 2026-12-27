// A splash of anything wet, from straight above: it bursts up out of the middle, throws drops and leaves a pool. Painted without a
// colour, its body and its shine apart, so any colour laid over it stays shaded and glossy.
import { clamp, mix, out3, seeded, tex, keep, sprite, softDisc } from './trap-paint.mjs';

const TAU = Math.PI * 2;
// Wet stuff draws itself together: a pool is many drops run into one another, [x, y, radius] in parts of its half width.
const splat = (rng, rays, mist) => {
  const out = [[0, 0, 0.42]]; for (let i = 0; i < 11; i++) { const a = i / 11 * TAU + rng() * 0.5, d = 0.2 + rng() * 0.2; out.push([Math.cos(a) * d, Math.sin(a) * d, 0.2 + rng() * 0.15]); }
  // Streaks thrown outward: a neck that thins, breaks into beads, and ends in a fatter drop.
  for (let i = 0; i < rays; i++) { const a = (i + rng() * 0.8) / rays * TAU, far = 0.6 + rng() * 0.33, w = 0.045 + rng() * 0.055, n = 8, stops = 0.45 + rng() * 0.5; for (let j = 0; j <= n; j++) { const k = j / n, d = mix(0.36, far, k), bend = a + (rng() - 0.5) * 0.03; if (k > stops && j < n && rng() < 0.6) continue; out.push([Math.cos(bend) * d, Math.sin(bend) * d, j === n ? w * (0.7 + rng() * 0.5) : w * (1.15 - k * 0.75)]); } }
  for (let i = 0; i < mist; i++) { const a = rng() * TAU, d = 0.5 + rng() ** 0.7 * 0.47; out.push([Math.cos(a) * d, Math.sin(a) * d, 0.007 + rng() ** 3 * 0.035]); } return out;
};
// Its thickness at every point, and from that how it takes the light: the body in greys (to be coloured) and the shine alone.
const wet = new Map();
const wetPicture = (px, seed, rays, mist) => {
  const key = [px, seed, rays, mist].join(), had = wet.get(key); if (had) return had; const rng = seeded(seed), H = px / 2, field = new Float32Array(px * px), body = new Uint8ClampedArray(px * px * 4), shine = new Uint8ClampedArray(px * px * 4), shade = new Uint8ClampedArray(px * px * 4), thin = new Uint8ClampedArray(px * px * 4);
  for (const [bx, by, br] of rays ? splat(rng, rays, mist) : [[0, 0, 0.62], [rng() * 0.3, rng() * 0.3, 0.36], [-rng() * 0.36, rng() * 0.2, 0.3]]) { const x = H + bx * H, y = H + by * H, R = br * H * 1.55; for (let j = Math.max(0, Math.floor(y - R)); j <= Math.min(px - 1, y + R); j++) for (let i = Math.max(0, Math.floor(x - R)); i <= Math.min(px - 1, x + R); i++) { const q = 1 - ((i - x) ** 2 + (j - y) ** 2) / (R * R); if (q > 0) field[j * px + i] += q * q; } }
  const T = 0.34, high = (i, j) => { const v = field[Math.min(px - 1, Math.max(0, j)) * px + Math.min(px - 1, Math.max(0, i))]; return v <= T ? 0 : 1 - Math.exp(-(v - T) * 2.6); }, slope = px * (rays ? 0.019 : 0.03), wave = (i, j) => Math.sin(i / px * 19 + Math.sin(j / px * 13) * 1.6) * Math.sin(j / px * 17 + Math.sin(i / px * 11) * 1.8);
  for (let j = 0; j < px; j++) for (let i = 0; i < px; i++) { const p = j * px + i, v = field[p]; if (v < T * 0.6) continue; const o = p * 4, h = high(i, j), gx = (high(i - 1, j) - high(i + 1, j)) * slope, gy = (high(i, j - 1) - high(i, j + 1)) * slope, l = 1 / Math.hypot(gx, gy, 1), nx = gx * l, ny = gy * l, nz = l;
    const lit = nx * -0.5 + ny * -0.56 + nz * 0.66, edge = clamp((v - T) / 0.05), grey = (0.36 + 0.42 * clamp(lit)) * (0.72 + 0.28 * h) + (rays ? 0.05 * h * wave(i, j) : 0) + 0.06 * h; body[o] = body[o + 1] = body[o + 2] = clamp(grey) * 255; body[o + 3] = edge * 255; const s = clamp(nx * -0.29 + ny * -0.33 + nz * 0.9) ** 60 * (1 - clamp((nz - 0.985) / 0.012)); shine[o] = shine[o + 1] = shine[o + 2] = 255; shine[o + 3] = edge * s * 235; for (const w of [0, 1, 2]) thin[o + w] = clamp(grey * 1.25 + 0.05) * 255; thin[o + 3] = edge * mix(0.86, 0.3, clamp(h * 1.15 - 0.1 + (rays ? 0.08 * wave(i, j) : 0))) * 255; shade[o + 3] = clamp((v - T * 0.6) / (T * 0.5)) * 150; }
  const made = { body, shine, shade, thin }; wet.set(key, made); return made;
};
// [how wide a pool is painted, its chance, its streaks]: the big one, the burst, and the spots its drops leave.
const POOL = [300, 11, 22], BURST = [200, 23, 30], SPOTS = Array.from({ length: 6 }, (_, i) => [60, 40 + i, 0]);
const finely = (S) => (S >= 300 ? 512 : S > 100 ? 320 : 96), wetOf = ([S, seed, rays]) => wetPicture(finely(S), seed, S > 100 ? rays : 0, S > 100 ? 90 : 0);
/** Works the pictures of a splash out ahead, one each time `idle` finds a moment: all at once they are a tenth of a second. */
export function warmSplash(idle) { const left = [POOL, BURST, ...SPOTS], next = () => { const one = left.shift(); if (!one) return; wetOf(one); idle(next); }; if (!warm) { warm = true; idle(next); } }
let warm = false;
const poolTex = (c, part, S, seed, rays) => keep(c, `pool${part}${S}${seed}`, () => { const px = finely(S), el = c.canvas(); el.width = el.height = px; const g = el.getContext('2d'), data = g.createImageData(px, px); data.data.set(wetOf([S, seed, rays])[part]); g.putImageData(data, 0, 0); return c.PIXI.Texture.from(el, { resolution: px / S, mipmap: c.PIXI.MIPMAP_MODES.ON }); });
const dropTex = (c, part) => tex(c, `drop${part}`, 40, 20, (g) => { if (part === 'body') { const l = g.createRadialGradient(25, 8, 1, 24, 10, 15); l.addColorStop(0, '#dcdcdc'); l.addColorStop(0.6, '#9c9c9c'); l.addColorStop(1, '#5c5c5c'); g.fillStyle = l; g.beginPath(); g.moveTo(1, 10); g.quadraticCurveTo(16, 2, 27, 2.6); g.arc(28, 10, 7.4, -Math.PI / 2, Math.PI / 2); g.quadraticCurveTo(16, 18, 1, 10); g.fill(); } else { g.fillStyle = 'rgba(255,255,255,.5)'; g.beginPath(); g.ellipse(28, 7, 3.4, 1.6, -0.2, 0, TAU); g.fill(); } });
export const SPLASH_LOOKS = {
  splash(c) {
    const { PIXI, r, layers, cfg } = c, rng = seeded(c.seed), at = { x: r.x + r.w / 2, y: r.y + r.h / 2 }, thick = cfg.thick, colour = parseInt(cfg.liquid.slice(1), 16), strong = [0.72, 0.95, 1.2][cfg.amount - 1], solid = thick ? 0.97 : 0.92, hit = 0.14, few = [26, 44, 70][cfg.amount - 1];
    // A pool: its shade on the floor, its body in the colour asked for, its shine.
    const pool = (into, S, seed, tongues) => { const box = new PIXI.Container(), parts = ['shade', thick ? 'body' : 'thin', 'shine'].map((p) => sprite(PIXI, poolTex(c, p, S, seed, tongues))); parts[0].position.set(S * 0.012, S * 0.016); parts[0].alpha = thick ? 0.7 : 0.22; parts[1].tint = colour; parts[1].alpha = solid; parts[2].alpha = thick ? 0.55 : 0.95; box.addChild(...parts); into.addChild(box); return box; };
    const main = pool(layers.low, ...POOL), wide = { x: r.w * strong / 300 * 1.12, y: r.h * strong / 300 * 1.12 }; main.position.set(at.x, at.y);
    const drops = Array.from({ length: few }, (_, i) => { const a = i / few * TAU + (rng() - 0.5) * 0.5, d = 0.5 + rng() ** 0.9 * 0.42, x = at.x + Math.cos(a) * d * r.w * 0.62 * strong, y = at.y + Math.sin(a) * d * r.h * 0.62 * strong, big = 0.45 + rng() ** 2 * 1.1, spot = pool(layers.low, ...SPOTS[i % 6]), box = new PIXI.Container(), body = sprite(PIXI, dropTex(c, 'body'), 0.62, 0.5), shine = sprite(PIXI, dropTex(c, 'shine'), 0.62, 0.5), shade = sprite(PIXI, softDisc(c));
      body.tint = colour; body.alpha = thick ? 1 : 0.8; box.addChild(body, shine); layers.low.addChild(shade); layers.high.addChild(box); spot.position.set(x, y); spot.rotation = rng() * TAU; return { spot, box, shade, x, y, a, big, up: 0.5 + rng() * 0.9, at: hit * 0.5 + rng() * 0.1, takes: 0.26 + d * 0.32 }; });
    // The burst itself, thrown up toward the eye, and rings that run out over the pool.
    const burst = pool(layers.high, ...BURST), rings = new PIXI.Graphics(); layers.low.addChild(rings);
    return { settles: 2.4, hit, touch: 'jolt', shake: 0.25, set(t, back) {
      const on = t > 0 && back < 1, fade = 1 - back, k = clamp((t - 0.05) / 0.45), spread = out3(k) * (1 + Math.sin(k * Math.PI) * 0.06); main.visible = on && k > 0; main.scale.set(wide.x * spread * (1 - back * 0.25), wide.y * spread * (1 - back * 0.25)); main.alpha = fade;
      const b = clamp(t / 0.34), up = Math.sin(b * Math.PI); burst.visible = on && b < 1; burst.position.set(at.x, at.y - up * 16); burst.scale.set(Math.min(r.w, r.h) / 200 * strong * (0.25 + 0.6 * out3(b))); burst.rotation = b * 0.25; burst.alpha = clamp(t * 20) * (1 - clamp((b - 0.4) / 0.6)) * fade;
      rings.clear(); for (const late of [0.25, 0.5, 0.8]) { const w = clamp((t - late) / 0.9); if (w > 0 && w < 1 && on) rings.lineStyle(2.6 * (1 - w), 0xffffff, 0.3 * (1 - w) * fade).drawEllipse(at.x, at.y, r.w * 0.3 * strong * out3(w), r.h * 0.3 * strong * out3(w)); }
      for (const d of drops) { const q = (t - d.at) / d.takes, fly = on && q > 0 && q < 1, air = Math.sin(clamp(q) * Math.PI) * d.up; d.box.visible = d.shade.visible = fly; d.spot.visible = on && q >= 1; if (fly) { const x = mix(at.x, d.x, 0.2 + q * 0.8), y = mix(at.y, d.y, 0.2 + q * 0.8); d.box.position.set(x - air * 6, y - air * 26); d.box.rotation = Math.atan2(d.y - at.y - Math.cos(q * Math.PI) * d.up * 26 * Math.PI, d.x - at.x); d.box.scale.set(d.big * 0.62 * (1 + air * 0.7) * (1.25 - q * 0.4), d.big * 0.62 * (1 + air * 0.7)); d.box.alpha = clamp(q * 8) * fade; d.shade.position.set(x + 4 + air * 14, y + 5 + air * 18); d.shade.scale.set(d.big * 0.3); d.shade.alpha = 0.4 * (1 - air * 0.4) * fade; } if (d.spot.visible) { const pop = 1 + Math.exp(-(q - 1) * 9) * 0.35; d.spot.scale.set(d.big * 0.42 * pop); d.spot.alpha = fade; } }
    } };
  },
};
