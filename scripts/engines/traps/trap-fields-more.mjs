// More shader looks (trap-fields.mjs): water that rushes through, sand that gives way, and a shriek. vQ is in squares from the middle.
import { COLOURS } from './trap-model.mjs';
import { clamp } from './trap-paint.mjs';

export const MORE_BODY = {
  flood: `vec4 flood(){ vec2 p = vQ, f = uDir, s = vec2(-f.y, f.x); float a = dot(p, f), b = dot(p, s), L = abs(f.x) * uHalf.x + abs(f.y) * uHalf.y;
  float run = clamp(uT / 0.95, 0.0, 1.0); float front = mix(-L - 0.5, L + 1.3, 1.0 - pow(1.0 - run, 1.6)) + (fbm(vec2(b * 1.5 + uSeed, uNow * 0.9)) - 0.5) * 1.1;
  vec2 q = vec2(a * 1.15 - uNow * 1.9, b * 1.45); vec2 w = vec2(fbm(q * 0.9 + uSeed), fbm(q * 0.9 + 6.0)) - 0.5; float body = fbm(q + w * 2.2), up = fbm(q + w * 2.2 + vec2(-0.1, -0.1));
  vec2 v = vec2(a * 1.5 - uNow * 2.7, b * 2.6) + w * 2.6; float cell = fbm(v), lace = 1.0 - abs(fbm(v * 1.35 + 3.0) * 2.0 - 1.0), fine = fbm(v * 3.1 - vec2(uNow * 1.2, 0.0));
  float d = box(p, uHalf - 0.42) - 0.42, rough = fbm(p * 2.4 + vec2(uNow * 0.5, uSeed)); float wet = 1.0 - ss(front - 0.14, front + 0.02, a), edge = 1.0 - ss(-0.12, 0.05, d + (rough - 0.5) * 0.42); float lip = exp(-pow((a - front + 0.24) / 0.27, 2.0)), shore = ss(-0.34, -0.04, d + (rough - 0.5) * 0.42);
  float foam = ss(0.8, 0.95, lace) * ss(0.36, 0.6, cell) * 0.9 + ss(0.56, 0.72, cell) * ss(0.36, 0.62, fine) * 0.8 + lip * ss(0.26, 0.5, fine) * 1.3 + shore * ss(0.36, 0.56, fine) * 0.8; foam = clamp(foam, 0.0, 1.0);
  float lit = clamp(0.5 + (body - up) * 5.0, 0.0, 1.0); vec3 deep = mix(uA, vec3(0.27, 0.4, 0.42), 0.58); vec3 c = mix(deep * 0.44, deep * 1.08, lit); c += uB * pow(lit, 6.0) * 0.16; c = mix(c, mix(uB, vec3(0.95, 0.97, 0.95), 0.65), foam * 0.92);
  float al = wet * edge * mix(0.82, 0.96, foam) * clamp(uAmt, 0.0, 1.0); return vec4(c * al, al); }`,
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
/** Their looks, made with the shader file's own overRegion. */
export const moreFields = (overRegion) => ({
  flood(c) { const { r, from, layers, cfg } = c, dx = r.x + r.w / 2 - from.x, dy = r.y + r.h / 2 - from.y, l = Math.hypot(dx, dy) || 1, mesh = overRegion(c, 'flood', COLOURS[cfg.colour], 0.5), stays = cfg.when === 'always' || cfg.after === 'stays', lasts = 4.5; mesh.shader.uniforms.uDir = [dx / l, dy / l]; layers.low.addChild(mesh);
    return { hit: 0.45, touch: 'jolt', again: cfg.when === 'always' ? 1.6 : 0, lasts: stays ? Infinity : lasts, set(t, back, now) { mesh.visible = t > 0 && back < 1 && c.ready(mesh.shader.program); const s = mesh.shader.uniforms; s.uT = t; s.uNow = now * [0.7, 1, 1.35][cfg.amount - 1]; s.uAmt = (1 - back) * (stays ? 1 : 1 - clamp((t - lasts) / 1.4)); } }; },
  quicksand(c) { const { layers, cfg } = c, mesh = overRegion(c, 'quicksand', COLOURS[cfg.colour], 0.2); layers.low.addChild(mesh);
    return { hit: 0.5, touch: 'fall', deep: 0.8, dark: [0xc8, 0xb4, 0x96], takes: 1.6, set(t, back, now) { mesh.visible = t > 0 && back < 1 && c.ready(mesh.shader.program); const s = mesh.shader.uniforms; s.uT = t; s.uNow = now; s.uAmt = 1 - back; } }; },
  shriek(c) { const { layers, cfg } = c, stays = cfg.when === 'always' || (cfg.after === 'stays' && !c.single), mesh = overRegion({ ...c, boxed: true }, 'shriek', COLOURS[cfg.colour], 1.2), lasts = 2; mesh.shader.uniforms.uDir = [stays ? 1 : 0, 0]; layers.glow.addChild(mesh);
    return { hit: 0.12, touch: 'jolt', again: stays ? 1.5 : 0, lasts: stays ? Infinity : lasts, set(t, back, now) { mesh.visible = t > 0 && back < 1 && (stays || t < lasts) && c.ready(mesh.shader.program); const s = mesh.shader.uniforms; s.uT = t; s.uNow = now; s.uAmt = [0.75, 1, 1.2][cfg.amount - 1] * (1 - back); } }; },
});
