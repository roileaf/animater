// More shader looks (trap-fields.mjs): water that rushes through, sand that gives way, and a shriek. vQ is in squares from the middle.
import { COLOURS } from './trap-model.mjs';
import { G, clamp, mix } from './trap-paint.mjs';

export const MORE_BODY = {
  // uSrc: the circle it pours out of, and its radius. uFan: where along the way the region begins, how wide the stream is by then (half),
  // how far the farthest corner is from the circle, and the seconds it takes to get there.
  // uBody: 0 where moving water lies under it (trap-water.mjs) as far as uSolid from the circle: then only its edges, its front and its foam are drawn.
  flood: `uniform vec3 uSrc; uniform vec4 uFan; uniform float uBody, uSolid; float cutAt(vec2 p){ return texture2D(uShape, p / (2.0 * (uHalf + uPad)) + 0.5).r; }
vec4 flood(){ vec2 p = vQ, f = uDir, s = vec2(-f.y, f.x); float a = dot(p, f), b = dot(p, s), start = dot(uSrc.xy, f), way = max(uFan.x - start, 0.001);
  float wide = mix(uSrc.z, uFan.y, ss(0.0, 1.0, (a - start) / way)), bb = b * uFan.y / wide, off = length(p - uSrc.xy);
  float run = clamp(uT / uFan.w, 0.0, 1.0); float front = (uFan.z + 0.8) * (1.0 - pow(1.0 - run, 1.6)) + (fbm(vec2(bb * 1.5 + uSeed, uNow * 0.9)) - 0.5) * 1.1 * ss(0.0, 0.15, run);
  vec2 q = vec2(a * 1.15 - uNow * 1.9, bb * 1.45); vec2 w = vec2(fbm(q * 0.9 + uSeed), fbm(q * 0.9 + 6.0)) - 0.5; float body = fbm(q + w * 2.2), up = fbm(q + w * 2.2 + vec2(-0.1, -0.1));
  vec2 v = vec2(a * 1.5 - uNow * 2.7, bb * 2.6) + w * 2.6; float cell = fbm(v), lace = 1.0 - abs(fbm(v * 1.35 + 3.0) * 2.0 - 1.0), fine = fbm(v * 3.1 - vec2(uNow * 1.2, 0.0));
  // The region, and the stream on its way there: a circle that widens, ending rounded a little inside.
  float rough = (fbm(p * 2.4 + vec2(uNow * 0.5, uSeed)) - 0.5) * 0.42, end = uFan.x + uFan.y * 0.5, d = box(p, uHalf - 0.42) - 0.42;
  float ds = a < start ? off - uSrc.z : a > end ? length(vec2((a - end) * 2.5, b)) - uFan.y : abs(b) - wide;
  float land = (1.0 - ss(-0.12, 0.05, d + rough)) * (uCut > 0.5 ? texture2D(uShape, p / (2.0 * (uHalf + uPad)) + 0.5).r : 1.0), calm = rough * ss(0.0, 1.0, (off - uSrc.z * 0.5) / 1.2) * 0.85, stream = 1.0 - ss(-0.1, 0.05, ds + calm), edge = max(land, stream);
  float wet = 1.0 - ss(front - 0.14, front + 0.02, off); float lip = exp(-pow((off - front + 0.24) / 0.27, 2.0)), shore = ss(-0.34, -0.04, min(d + rough, ds + calm)), gush = exp(-off * off / (uSrc.z * uSrc.z * 0.8)) * 0.5;
  float foam = ss(0.8, 0.95, lace) * ss(0.36, 0.6, cell) * 0.9 + ss(0.56, 0.72, cell) * ss(0.36, 0.62, fine) * 0.8 + lip * ss(0.26, 0.5, fine) * 1.3 + shore * ss(0.36, 0.56, fine) * 0.8 + gush * ss(0.3, 0.6, fine); foam = clamp(foam, 0.0, 1.0);
  float lit = clamp(0.5 + (body - up) * 5.0, 0.0, 1.0); vec3 deep = mix(uA, vec3(0.27, 0.4, 0.42), 0.58); vec3 c = mix(deep * 0.44, deep * 1.08, lit); c += uB * pow(lit, 6.0) * 0.16; c = mix(c, mix(uB, vec3(0.95, 0.97, 0.95), 0.65), foam * 0.92);
  float al = wet * edge * mix(0.82, 0.96, foam) * clamp(uAmt, 0.0, 1.0);
  if (uBody < 0.5) { float byLand = ss(-0.8, -0.45, d + rough); if (uCut > 0.5) byLand = max(byLand, 1.0 - min(cutAt(p), min(min(cutAt(p + vec2(0.45, 0.0)), cutAt(p - vec2(0.45, 0.0))), min(cutAt(p + vec2(0.0, 0.45)), cutAt(p - vec2(0.0, 0.45)))))); float by = max(min(byLand, ss(-0.8, -0.45, ds + calm)), ss(uSolid - 0.7, uSolid, off)); al *= max(by, foam); }
  return vec4(c * al, al); }`,
  quicksand: `vec4 quicksand(){ vec2 p = vQ; float grown = ss(0.0, 1.5, uT) * clamp(uAmt, 0.0, 1.0); vec2 e = p / uHalf; float r = length(e) + (fbm(p * 1.1 + uSeed) - 0.5) * 0.3, k = r / max(grown, 0.02); vec2 dir = p / max(length(p), 0.001);
  // The sand turns faster toward the middle. Two copies of it, each wound only a little and faded over the other, so it never winds up into threads.
  float v = 0.0, gl = 0.0; for (int i = 0; i < 2; i++) { float ph = fract(uNow / 7.0 + float(i) * 0.5), w = 1.0 - abs(ph * 2.0 - 1.0), turn = (ph - 0.5) * 1.5 / (r + 0.55) + 0.7 * exp(-r * 2.0); mat2 rot = mat2(cos(turn), sin(turn), -sin(turn), cos(turn));
    vec2 q = rot * p * (1.0 + ph * 0.3) + float(i) * 7.0; float bump = fbm(q * 2.3 + uSeed), low = fbm(q * 2.3 + uSeed + vec2(-0.1, -0.1)), step_ = fract(r * 4.2 + ph * 0.6 + (bump - 0.5) * 1.1); float terrace = ss(0.0, 0.16, step_) * (1.0 - ss(0.55, 1.0, step_) * 0.6);
    v += w * ((bump - low) * 1.5 + (terrace - 0.6) * 0.2 + (bump - 0.5) * 0.16); gl += w * ss(0.60, 0.72, bump); }
  float grain = h(floor((p + 9.0) * 58.0)), bowl = 1.0 - ss(0.0, 1.0, k), slope = -dot(dir, normalize(vec2(-0.7, -0.72))) * ss(0.02, 0.4, k) * (1.0 - ss(0.72, 1.02, k));
  vec3 sand = mix(uA, vec3(0.63, 0.53, 0.38), 0.86); vec3 c = sand * clamp(0.86 + v + slope * 0.26 + (grain - 0.5) * 0.09 - pow(bowl, 1.8) * 0.5, 0.1, 1.3);
  float damp = ss(0.3, 0.9, bowl); c = mix(c, c * vec3(0.74, 0.72, 0.7), damp); c += uB * gl * damp * 0.12; float al = 1.0 - ss(0.9, 1.0, k + (fbm(p * 4.0 + uSeed) - 0.5) * 0.12); al *= 1.0 - ss(0.0, 0.18, box(p, uHalf)); float rim = ss(0.74, 0.92, k); c *= 1.0 - rim * 0.36; return vec4(c * al * 0.98, al * 0.98); }`,
  shriek: `vec4 shriek(){ vec2 p = vQ; float d = length(p), far = max(uHalf.x, uHalf.y) + 0.9; vec2 u = p / max(d, 0.001); vec3 c = vec3(0.0); float al = 0.0;
  for (int i = 0; i < 6; i++) { float fi = float(i), t = uT - fi * 0.17; if (uDir.x > 0.5) t = mod(t, 1.5); if (t < 0.0) continue; float k = t / 0.95; if (k > 1.0) continue; float rad = 0.12 + far * (1.0 - pow(1.0 - k, 1.7));
    float tear = n(u * 2.1 + fi * 5.0 + 20.0), shiver = (n(u * 7.0 + vec2(fi * 3.0 + 40.0, uNow * 15.0)) - 0.5) * 0.085 * (0.5 + k); float x = d - rad - shiver, live = (1.0 - ss(0.4, 1.0, k)) * (0.12 + 0.88 * ss(0.3, 0.55, tear));
    float wide = 0.034 + 0.05 * k, core = exp(-x * x / (wide * wide)), second = exp(-pow((x + 0.13 + 0.05 * k) / (wide * 0.6), 2.0)) * 0.55, third = exp(-pow((x + 0.23 + 0.08 * k) / (wide * 0.45), 2.0)) * 0.3, glow = exp(-abs(x + 0.1) * 6.0) * 0.26, ink = exp(-pow((x + 0.065) / 0.05, 2.0)) * 0.4;
    float g = clamp(core + second + third + glow, 0.0, 1.0) * live; c = c * (1.0 - g) + mix(uA, uB, clamp(core + second * 0.8, 0.0, 1.0)) * g; al = al + (1.0 - al) * max(g, ink * live); }
  float on = uDir.x > 0.5 ? 1.0 : 1.0 - ss(0.8, 1.3, uT), eye = exp(-d * d * 10.0) * (0.55 + 0.45 * sin(uNow * 47.0)) * on; c = c * (1.0 - eye * 0.5) + mix(uA, uB, 0.7) * eye * 0.55; al = max(al, eye * 0.55); return vec4(c, al) * uAmt; }`,
};
// How a flood gets from its circle to the region, in squares from the region's middle and in seconds.
function floodWay({ r, from, inside, cfg }) {
  const mx = r.x + r.w / 2, my = r.y + r.h / 2, x = (from.x - mx) / G, y = (from.y - my) / G, off = Math.hypot(x, y), dir = off > 0.01 ? [(0 - x) / off, (0 - y) / off] : [0, 1], hx = r.w / 2 / G, hy = r.h / 2 / G, mouth = cfg.mouth / 2;
  // Where the region begins on the way to its middle (the middle itself may lie outside an odd shape: then the box round it).
  let go = 0; const steps = Math.ceil(off * 20); while (go < steps && !inside(mx + x * G * (1 - go / steps), my + y * G * (1 - go / steps))) go++;
  const box = Math.min(off, hx / Math.max(Math.abs(dir[0]), 1e-6), hy / Math.max(Math.abs(dir[1]), 1e-6)), begins = go < steps ? -off * (1 - go / steps) : -box;
  // It spreads as it runs, to most of the region's breadth at the most.
  const half = Math.abs(dir[1]) * hx + Math.abs(dir[0]) * hy, wide = Math.max(Math.min(mouth, half), Math.min(half * 0.8, mouth + (off + begins) * 0.6)), far = Math.hypot(Math.abs(x) + hx, Math.abs(y) + hy), takes = clamp(far * 0.24, 0.95, 2.4);
  return { x, y, r: mouth, dir, begins, wide, far, takes, hit: takes * (1 - (1 - Math.min(1, off / (far + 0.8))) ** (1 / 1.6)) };
}
// The moving water in a flood (trap-water.mjs): its region and the stream on its way there, drawn in a little, as the flood draws its own edges.
function floodPool(c, way) {
  if (!c.pool) return null;
  const { r, s } = c, m = [r.x + r.w / 2, r.y + r.h / 2], f = way.dir, at = (a, b) => [(m[0] + (f[0] * a - f[1] * b) * G) * s, (m[1] + (f[1] * a + f[0] * b) * G) * s], start = way.x * f[0] + way.y * f[1], end = way.begins + way.wide * 0.5, long = Math.max(way.begins - start, 0.001);
  const wide = (a) => { const k = clamp((a - start) / long); return mix(way.r, way.wide, k * k * (3 - 2 * k)); }, along = Array.from({ length: 13 }, (_, i) => start + Math.max(0, end - start) * i / 12);
  const circle = Array.from({ length: 24 }, (_, i) => [(m[0] + (way.x + Math.cos(i / 24 * 2 * Math.PI) * way.r) * G) * s, (m[1] + (way.y + Math.sin(i / 24 * 2 * Math.PI) * way.r) * G) * s]).flat();
  const region = c.boxed ? [[r.x, r.y, r.x + r.w, r.y, r.x + r.w, r.y + r.h, r.x, r.y + r.h].map((v) => v * s)] : c.areas.map((a) => Object.assign(Array.from(a, (v) => v * s), { holes: a.holes.map((h) => h.map((v) => v * s)) }));
  const areas = Object.assign([...region, circle, [...along.flatMap((a) => at(a, -wide(a))), ...[...along].reverse().flatMap((a) => at(a, wide(a)))]], { apart: true });
  const root = new c.PIXI.Container(); root.scale.set(1 / s); c.layers.low.addChild(root);
  const shade = [0.27, 0.4, 0.42], own = COLOURS[c.cfg.colour][0], colour = [1, 3, 5].map((i, n) => Math.round(mix(parseInt(own.slice(i, i + 2), 16) / 255, shade[n], 0.58) * 0.75 * 255) / 255);
  const pool = c.pool({ root, areas, inset: 0.25, kind: 'river', angle: Math.atan2(f[1], f[0]), current: 0.9, colour, from: { x: at(start, 0)[0], y: at(start, 0)[1] }, reach: way.far + 0.8 });
  c.leaving = pool.remove; return pool;
}
/** Their looks, made with the shader file's own overRegion. */
export const moreFields = (overRegion) => ({
  flood(c) { const { layers, cfg } = c, way = floodWay(c), pool = floodPool(c, way), mesh = overRegion(c, 'flood', COLOURS[cfg.colour], 0.5, { x: way.x, y: way.y, r: way.r + 0.6 }), stays = cfg.when === 'always' || cfg.after === 'stays', lasts = 4.5; Object.assign(mesh.shader.uniforms, { uDir: way.dir, uSrc: [way.x, way.y, way.r], uFan: [way.begins, way.wide, way.far, way.takes], uBody: 1, uSolid: 0 }); layers.low.addChild(mesh);
    return { hit: way.hit, touch: 'jolt', again: cfg.when === 'always' ? 1.6 : 0, lasts: stays ? Infinity : lasts, set(t, back, now) { mesh.visible = t > 0 && back < 1 && c.ready(mesh.shader.program); const s = mesh.shader.uniforms; s.uT = t; s.uNow = now * [0.7, 1, 1.35][cfg.amount - 1]; s.uAmt = (1 - back) * (stays ? 1 : 1 - clamp((t - lasts) / 1.4));
      // The moving water comes on behind the front, which hides its edge, and catches up once the flood is there.
      if (pool) { const front = (way.far + 0.8) * (1 - (1 - clamp(t / way.takes)) ** 1.6) - 1 + clamp((t - way.takes) / 0.6) * 3; pool.fill({ front: Math.max(0, front), left: t > 0 ? s.uAmt : 0 }); s.uBody = mesh.visible && pool.shown() ? 0 : 1; s.uSolid = front - 1.05; } } }; },
  quicksand(c) { const { layers, cfg } = c, mesh = overRegion(c, 'quicksand', COLOURS[cfg.colour], 0.2); layers.low.addChild(mesh);
    return { hit: 0.5, touch: 'fall', deep: 0.8, dark: [0xc8, 0xb4, 0x96], takes: 1.6, set(t, back, now) { mesh.visible = t > 0 && back < 1 && c.ready(mesh.shader.program); const s = mesh.shader.uniforms; s.uT = t; s.uNow = now; s.uAmt = 1 - back; } }; },
  shriek(c) { const { layers, cfg } = c, stays = cfg.when === 'always' || (cfg.after === 'stays' && !c.single), mesh = overRegion({ ...c, boxed: true }, 'shriek', COLOURS[cfg.colour], 1.2), lasts = 2; mesh.shader.uniforms.uDir = [stays ? 1 : 0, 0]; layers.glow.addChild(mesh);
    return { hit: 0.12, touch: 'jolt', again: stays ? 1.5 : 0, lasts: stays ? Infinity : lasts, set(t, back, now) { mesh.visible = t > 0 && back < 1 && (stays || t < lasts) && c.ready(mesh.shader.program); const s = mesh.shader.uniforms; s.uT = t; s.uNow = now; s.uAmt = [0.75, 1, 1.2][cfg.amount - 1] * (1 - back); } }; },
});
