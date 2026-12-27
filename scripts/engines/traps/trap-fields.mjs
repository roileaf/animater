// The trap looks that are energies, each a shader of its own (using one never compiles the others): a jet of flame, gas,
// lightning over a live floor and a haunt. Seen from straight above, soft and volumetric.
import { METALS, COLOURS } from './trap-model.mjs';
import { G, clamp, seeded, tex, sprite, wear, softDisc, trapContext, cutToRegion } from './trap-paint.mjs';
import { MORE_BODY, moreFields } from './trap-fields-more.mjs';

const VERT = 'attribute vec2 aVertexPosition; attribute vec2 aQ; uniform mat3 projectionMatrix, translationMatrix; varying vec2 vQ; void main(){ vQ = aQ; gl_Position = vec4((projectionMatrix * translationMatrix * vec3(aVertexPosition, 1.0)).xy, 0.0, 1.0); }';
const HEAD = `precision highp float; varying vec2 vQ;
uniform float uT, uNow, uAmt, uSeed, uCut, uPad; uniform vec2 uHalf, uDir; uniform vec3 uA, uB; uniform sampler2D uShape;
float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 6; i++) { s += a * n(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.3; a *= 0.5; } return s; }
float ss(float a, float b, float x){ return smoothstep(a, b, x); }
float box(vec2 p, vec2 b){ vec2 d = abs(p) - b; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }
vec3 fire(float k){ vec3 c = mix(vec3(0.22, 0.02, 0.0), vec3(0.85, 0.16, 0.02), ss(0.0, 0.3, k)); c = mix(c, vec3(1.0, 0.5, 0.08), ss(0.25, 0.6, k)); return mix(c, vec3(1.0, 0.93, 0.68), ss(0.55, 1.0, k)); }`;
const BODY = {
  ...MORE_BODY,
  jet: `vec4 jet(){ // x along the flame (0 the mouth, 1 its reach), y across, in lengths of it
  vec2 p = vQ; p.x += sqrt(max(uDir.x * uDir.x - p.y * p.y, 0.0)) * 0.8; float on = ss(0.0, 0.22, uT) * uAmt; // (uDir.x: how much wider than usual its mouth is; it fills all of it)
  if (p.x < -0.02) return vec4(0.0);
  float front = mix(0.1, 1.0, ss(0.0, 0.3, uT)), wide = 0.035 + uDir.x + 0.31 * pow(max(p.x, 0.0), 0.85);
  vec2 flow = vec2(p.x * 3.2 - uNow * 4.6, p.y / wide * 0.55); vec2 curl = vec2(fbm(flow * 1.3 + uSeed), fbm(flow * 1.3 + 9.0)) - 0.5;
  float body = fbm(flow + curl * 1.5), fine = fbm(flow * 2.7 + curl * 2.0 - vec2(uNow * 1.5, 0.0));
  float side = abs(p.y) / wide, along = p.x / front, lick = fbm(vec2(p.x * 6.5 - uNow * 6.4, p.y / wide * 1.5) + curl * 2.2);
  float heat = (1.0 - ss(0.15, 1.15, side + (body - 0.5) * 1.5)) * (1.0 - ss(0.45, 1.05, along + (body - 0.45) * 0.75 + (fine - 0.5) * 0.35));
  heat *= 0.12 + 1.25 * ss(0.22, 0.78, lick) * (1.0 - 0.35 * along); heat += (1.0 - ss(0.0, 0.3, p.x)) * (1.0 - ss(0.1, 0.8, side)) * 0.45; heat = clamp(heat, 0.0, 1.0) * on;
  float smoke = ss(0.35, 0.65, fbm(flow * 0.7 + 3.0)) * (1.0 - ss(0.5, 1.5, side)) * ss(0.45, 0.8, along) * (1.0 - ss(0.95, 1.25, along)) * on * 0.42;
  vec3 c = fire(heat); if (uA.b > uA.r * 0.5) c = mix(uA * heat, uB, ss(0.45, 1.0, heat));
  float a = ss(0.03, 0.42, heat); return vec4(c * a + vec3(0.05, 0.045, 0.04) * smoke * (1.0 - a), a * 0.8 + smoke * (1.0 - a));
}`,
  gas: `vec4 gas(){ // vQ in squares from the middle
  vec2 p = vQ; float grown = ss(0.0, 2.4, uT); float d = box(p, uHalf - 0.35) - 0.3; float r = length(p) / (length(uHalf) + 0.3);
  vec2 w = vec2(fbm(p * 0.9 + uNow * 0.09 + uSeed), fbm(p * 0.9 - uNow * 0.07 + 5.0)); vec2 q = p * 1.15 + (w - 0.5) * 2.4;
  float dens = fbm(q + vec2(uNow * 0.05, -uNow * 0.08)), up = fbm(q + vec2(-0.09, -0.09) + vec2(uNow * 0.05, -uNow * 0.08));
  float edge = 1.0 - ss(-0.3, 0.42, d + (dens - 0.5) * 1.1); float reach = 1.0 - ss(grown * 1.35 - 0.35, grown * 1.35, r + (dens - 0.5) * 0.35);
  float a = edge * reach * (0.3 + 0.7 * ss(0.28, 0.62, dens)) * uAmt; float lit = clamp(0.5 + (dens - up) * 5.0, 0.0, 1.0);
  vec3 c = mix(uA * 0.26, uA * 0.85, lit); c = mix(c, uB * 0.9, ss(0.62, 1.0, lit) * 0.5 * ss(0.4, 0.75, dens)); a = clamp(a * 0.86, 0.0, 0.88); return vec4(c * a, a);
}`,
  arcs: `float bolt(vec2 p, vec2 a, vec2 b, float seed){ vec2 d = b - a; float l = length(d); d /= l; vec2 q = p - a; float x = dot(q, d), y = dot(q, vec2(-d.y, d.x)); float k = clamp(x / l, 0.0, 1.0), pin = sin(k * 3.1416);
  float off = ((n(vec2(x * 3.2, seed)) - 0.5) * 0.62 + (n(vec2(x * 9.0, seed + 4.0)) - 0.5) * 0.26 + (n(vec2(x * 24.0, seed + 8.0)) - 0.5) * 0.09) * pin; float past = max(max(-x, x - l), 0.0); return length(vec2(y - off, past)); }
vec4 arcs(){ vec2 p = vQ; vec3 c = vec3(0.0); float core = 0.0;
  for (int i = 0; i < 10; i++) { float fi = float(i), beat = uNow * (2.6 + h(vec2(fi, 1.0)) * 2.2) + fi * 3.7, id = floor(beat), f = fract(beat); float sd = id * 7.0 + fi * 13.0 + uSeed;
    vec2 a = (vec2(h(vec2(sd, 1.3)), h(vec2(sd, 2.7))) - 0.5) * 1.8 * uHalf, b = (vec2(h(vec2(sd, 3.1)), h(vec2(sd, 4.9))) - 0.5) * 1.8 * uHalf; if (length(b - a) < 0.5) b = -a + 0.2;
    float jump = floor(uNow * 22.0), d = bolt(p, a, b, sd + jump * 0.73), life = ss(0.0, 0.06, f) * (1.0 - ss(0.3, 0.62, f)) * (0.6 + 0.4 * h(vec2(jump, fi)));
    core += life * exp(-d * d * 2600.0) * 1.5; c += uA * life * (exp(-d * 17.0) * 0.55 + exp(-d * 4.5) * 0.12);
    float e = bolt(p, mix(a, b, 0.45), mix(a, b, 0.45) + (vec2(h(vec2(sd, 6.0)), h(vec2(sd, 7.0))) - 0.5) * 1.1, sd + 31.0 + jump); core += life * exp(-e * e * 5200.0) * 0.8; c += uA * life * exp(-e * 24.0) * 0.3; }
  float inside = 1.0 - ss(-0.1, 0.12, box(p, uHalf)); c += uA * inside * (0.05 + 0.05 * sin(uNow * 31.0) * sin(uNow * 13.0)); c = c * (0.35 + 0.65 * inside) + mix(uB, vec3(1.0), 0.5) * core; return vec4(c * uAmt, clamp(core * 0.6, 0.0, 0.8) * uAmt); }`,
  haunt: `vec4 haunt(){ vec2 p = vQ; float grown = ss(0.0, 1.8, uT), r = length(p / (uHalf + 0.35)); float turn = 1.5 * exp(-r * 1.1) - uNow * 0.1; mat2 rot = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)); vec2 q0 = rot * p * 1.25; vec2 w = vec2(fbm(q0 + uNow * 0.1), fbm(q0 + 4.0 - uNow * 0.08)) - 0.5;
  float dens = fbm(q0 * 1.3 + w * 3.0), thread = pow(1.0 - abs(fbm(q0 * 1.9 + w * 3.6 + 9.0) * 2.0 - 1.0), 5.0); float dark = (1.0 - ss(0.45, 1.15, r + (dens - 0.5) * 1.0)) * grown * min(uAmt, 1.2); float al = clamp(dark * (0.5 + 0.55 * dens), 0.0, 0.86);
  vec3 c = mix(vec3(0.012, 0.018, 0.026), uA * 0.34, ss(0.4, 0.8, dens) * 0.6) + uA * thread * 0.4; vec4 o = vec4(c * al, al);
  for (int i = 0; i < 3; i++) { float fi = float(i), ph = uNow * (0.34 + 0.07 * fi) + fi * 2.0944 + uSeed, rad = 0.62 + 0.13 * sin(uNow * 0.5 + fi * 2.1); vec2 head = vec2(cos(ph), sin(ph)) * uHalf * rad, t = normalize(vec2(-sin(ph) * uHalf.x, cos(ph) * uHalf.y)), q = p - head; vec2 l = vec2(dot(q, t), dot(q, vec2(-t.y, t.x))); l.y += l.x * l.x * 0.42 / max(length(head), 0.3) * 1.2;
    float back = clamp(-l.x, 0.0, 1.5), wav = (fbm(vec2(l.x * 3.0 + uNow * 1.1, fi * 7.0)) - 0.5) * 0.5 * back; float width = 0.115 + back * 0.09 - back * back * 0.1; float torn = fbm(vec2(l.x * 2.2 + uNow * 1.3, l.y * 13.0 + fi * 5.0));
    float shroud = exp(-pow((l.y - wav) / max(width, 0.03), 2.0)) * ss(0.13, 0.02, l.x) * (1.0 - ss(0.5, 1.15, back)) * mix(1.0, ss(0.25, 0.7, torn) * 1.2, ss(0.05, 0.4, back)); float skull = 1.0 - ss(0.085, 0.13, length((l - vec2(0.03, 0.0)) * vec2(0.86, 1.12)));
    float eyes = 1.0 - ss(0.014, 0.034, length((vec2(l.x - 0.045, abs(l.y) - 0.044)) * vec2(0.8, 1.0))); float mouth = 1.0 - ss(0.012, 0.03, length((l + vec2(0.035, 0.0)) * vec2(0.55, 1.0)));
    float g = clamp(max(shroud * 0.62, skull * 0.95), 0.0, 1.0) * ss(0.7, 2.2, uT) * min(uAmt, 1.15) * (0.72 + 0.28 * sin(uNow * 1.3 + fi * 4.0)); float halo = exp(-dot(l, l) * 14.0) * 0.28 * ss(0.7, 2.2, uT); vec3 gc = mix(uA * 0.9, uB, ss(0.3, 1.0, g)); float cut = 1.0 - max(eyes, mouth) * 0.93; o.rgb = o.rgb * (1.0 - g * 0.8) + gc * g * cut + uA * halo * cut; o.a = max(o.a, g * 0.85); }
  return o * (1.0 - ss(0.2, 0.56, box(p, uHalf))); }`,
};
// (uCut: a region that is no plain box, its outline drawn soft in uShape.)
const MAIN = (kind) => `void main(){ vec4 c = ${kind}(); if (uCut > 0.5${kind === 'flood' ? ' && false' : ''}) c *= texture2D(uShape, vQ / (2.0 * (uHalf + uPad)) + 0.5).r; gl_FragColor = c; }`;
const programs = {};
const programOf = (PIXI, kind) => (programs[kind] ??= new PIXI.Program(VERT, `${HEAD}\n${BODY[kind]}\n${MAIN(kind)}`, `animater-trap-${kind}`));
/** The four programs, to compile ahead in the background. */
export const fieldPrograms = (PIXI) => Object.keys(BODY).map((kind) => programOf(PIXI, kind));

const vec = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
function field(c, kind, points, qs, half, colours, cut = null, pad = 0) {
  const { PIXI } = c, g = new PIXI.Geometry().addAttribute('aVertexPosition', points, 2).addAttribute('aQ', qs, 2).addIndex([0, 1, 2, 0, 2, 3]);
  const m = new PIXI.Mesh(g, new PIXI.Shader(programOf(PIXI, kind), { uT: 0, uNow: 0, uAmt: 1, uSeed: 3.7 + (c.seed % 50), uHalf: half, uDir: [0, 1], uA: vec(colours[0]), uB: vec(colours[1]), uCut: cut ? 1 : 0, uPad: pad, uShape: cut ?? PIXI.Texture.WHITE })); m.eventMode = 'none'; return m;
}
// The region's outline, white on black and softened by a quarter square, over the same box the field is drawn on.
const shapeOf = (c, pad) => { if (c.boxed) return null; const { r } = c, w = r.w + pad * 2 * G, h = r.h + pad * 2 * G, k = Math.min(0.24, 512 / Math.max(w, h));
  return tex(c, `shape${c.areas.map((a) => [...a, ...a.holes.flat()].map(Math.round).join()).join('|')}/${pad}`, w * k, h * k, (g) => { g.fillStyle = '#000'; g.fillRect(0, 0, w * k, h * k); g.filter = `blur(${G * 0.12 * k * 3}px)`; g.fillStyle = '#fff'; g.beginPath(); for (const a of c.areas) for (const p of [a, ...a.holes]) { for (let i = 0; i < p.length; i += 2) { const x = (p[i] - r.x + pad * G) * k, y = (p[i + 1] - r.y + pad * G) * k; if (i) g.lineTo(x, y); else g.moveTo(x, y); } g.closePath(); } g.fill('evenodd'); }); };
// (`also`: a circle beside the region that it is drawn as far as, in squares from the region's middle.)
const overRegion = (c, kind, colours, pad = 0.5, also = null) => { const { r } = c, hx = r.w / 2 / G, hy = r.h / 2 / G, a = hx + pad, b = hy + pad, x = r.x + r.w / 2, y = r.y + r.h / 2, q = also ?? { x: 0, y: 0, r: 0 }, x0 = Math.min(-a, q.x - q.r), x1 = Math.max(a, q.x + q.r), y0 = Math.min(-b, q.y - q.r), y1 = Math.max(b, q.y + q.r); return field(c, kind, [x + x0 * G, y + y0 * G, x + x1 * G, y + y0 * G, x + x1 * G, y + y1 * G, x + x0 * G, y + y1 * G], [x0, y0, x1, y0, x1, y1, x0, y1], [hx, hy], colours, shapeOf(c, pad), pad); };

// (Gas lies in the room and takes its light; flame, lightning and spirits give their own.)
const LOOKS = {
  ...moreFields(overRegion),
  jet(c) {
    const { PIXI, r, from, layers, cfg } = c, mid = { x: r.x + r.w / 2, y: r.y + r.h / 2 }, dx = mid.x - from.x, dy = mid.y - from.y, aim = Math.atan2(dy, dx), len = Math.max(150, Math.hypot(dx, dy) + Math.min(r.w, r.h) * 0.62) * [0.8, 1, 1.25][cfg.amount - 1], u = [Math.cos(aim), Math.sin(aim)], v = [-u[1], u[0]], wider = Math.max(0, (cfg.mouth - 0.4) / 2 * G / len), half = 0.55 + wider, back0 = -0.05 - wider, P = (a, b) => [from.x + u[0] * a * len + v[0] * b * len, from.y + u[1] * a * len + v[1] * b * len];
    const mesh = field(c, 'jet', [...P(back0, -half), ...P(1.3, -half), ...P(1.3, half), ...P(back0, half)], [back0, -half, 1.3, -half, 1.3, half, back0, half], [1, 1], COLOURS[cfg.colour]); mesh.shader.uniforms.uDir = [wider, 0]; const warm = sprite(PIXI, tex(c, 'warm', 128, 128, (g) => { const s = g.createRadialGradient(64, 64, 0, 64, 64, 64); s.addColorStop(0, 'rgba(255,255,255,.5)'); s.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = s; g.fillRect(0, 0, 128, 128); })); warm.blendMode = PIXI.BLEND_MODES.ADD; warm.tint = parseInt(COLOURS[cfg.colour][0].slice(1), 16); warm.position.set(...P(0.55, 0)); warm.scale.set(len / 72); layers.low.addChild(warm);
    const scorch = sprite(PIXI, softDisc(c)); scorch.position.set(...P(0.66, 0)); scorch.rotation = aim; scorch.scale.set(len / 74, len / 130); layers.low.addChild(scorch); layers.glow.addChild(mesh);
    const mouth = sprite(PIXI, tex(c, 'mouth', 40, 40, (g) => { g.fillStyle = '#0d0b09'; g.beginPath(); g.arc(20, 20, 13, 0, 7); g.fill(); g.lineWidth = 3.4; g.strokeStyle = '#4c3517'; g.stroke(); g.lineWidth = 1.6; g.strokeStyle = '#b28a44'; g.beginPath(); g.arc(19.6, 19.6, 13, 2.6, 5.6); g.stroke(); g.fillStyle = '#030202'; g.beginPath(); g.arc(20, 20.6, 8, 0, 7); g.fill(); })); mouth.position.set(from.x, from.y); mouth.scale.set(cfg.mouth / 0.4); layers.low.addChild(mouth);
    const lasts = 1.9, stays = cfg.when === 'always' || (cfg.after === 'stays' && !c.single); return { hit: 0.18, touch: 'burn', again: stays ? 0.8 : 0, lasts: stays ? Infinity : lasts, set(t, back, now) { const on = t > 0 && (stays || t < lasts + 0.5), k = stays ? 1 : 1 - clamp((t - lasts) / 0.45); mouth.visible = t > 0 || c.ghost; warm.visible = on; mesh.visible = on && c.ready(mesh.shader.program); const s = mesh.shader.uniforms; s.uT = t; s.uNow = now; s.uAmt = k * (1 - back); warm.alpha = k * clamp(t * 5) * (0.42 + 0.06 * Math.sin(now * 23)) * (1 - back); scorch.visible = t > 0.1; scorch.alpha = 0.62 * clamp((t - 0.1) * 1.4) * (1 - back); } };
  },
  gas(c) { const { PIXI, r, layers, cfg } = c, mesh = overRegion(c, 'gas', COLOURS[cfg.colour], 0.7), lasts = 7, stays = cfg.when === 'always' || cfg.after === 'stays'; layers.high.addChild(mesh); return { hit: 0.7, touch: 'choke', lasts: stays ? Infinity : lasts, set(t, back, now) { mesh.visible = (t > 0 && back < 1) && c.ready(mesh.shader.program); const s = mesh.shader.uniforms; s.uT = t; s.uNow = now; s.uAmt = [0.72, 1.05, 1.45][cfg.amount - 1] * (1 - back) * (stays ? 1 : 1 - clamp((t - lasts) / 2)); } }; },
  arcs(c) {
    const { PIXI, r, layers, cfg } = c, m = METALS[cfg.metal], mesh = overRegion(c, 'arcs', COLOURS[cfg.colour], 0.3), stays = cfg.when === 'always' || cfg.after === 'stays', lasts = 2.6;
    const plate = sprite(PIXI, tex(c, `plate${r.w}x${r.h}${cfg.metal}`, r.w, r.h, (g, w, h) => { const rng = seeded(6), nx = Math.max(1, Math.round(w / G)), ny = Math.max(1, Math.round(h / G)); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const x = i * G + 3, y = j * G + 3, s = G - 6; g.fillStyle = m.edge; g.fillRect(x - 1.6, y - 1.6, s + 3.2, s + 3.2); const l = g.createLinearGradient(x, y, x + s, y + s); l.addColorStop(0, m.mid); l.addColorStop(1, m.dark); g.fillStyle = l; g.fillRect(x, y, s, s); g.fillStyle = m.light; g.globalAlpha = 0.55; g.fillRect(x, y, s, 1); g.fillRect(x, y, 1, s); g.globalAlpha = 1; g.strokeStyle = m.edge; g.lineWidth = 2.2; g.beginPath(); g.arc(x + s / 2, y + s / 2, 27, 0, 7); g.stroke(); g.beginPath(); g.arc(x + s / 2, y + s / 2, 15, 0, 7); g.stroke(); g.lineWidth = 0.7; g.strokeStyle = m.light; g.globalAlpha = 0.5; g.beginPath(); g.arc(x + s / 2 + 0.8, y + s / 2 + 0.8, 28, 0.1, 1.6); g.stroke(); g.globalAlpha = 1; for (const [a, b] of [[8, 8], [s - 8, 8], [8, s - 8], [s - 8, s - 8]]) { g.fillStyle = m.edge; g.beginPath(); g.arc(x + a + 0.6, y + b + 0.7, 3.4, 0, 7); g.fill(); g.fillStyle = m.light; g.beginPath(); g.arc(x + a, y + b, 2.4, 0, 7); g.fill(); } } wear(g, w, h, rng, 900, m.light, m.edge); }), 0, 0); plate.position.set(r.x, r.y); layers.low.addChild(plate); cutToRegion(c, plate, layers.low); layers.glow.addChild(mesh);
    return { hit: 0.05, touch: 'shock', again: 0.5, lasts: stays ? Infinity : lasts, set(t, back, now) { plate.visible = t > 0 || c.ghost; plate.alpha = clamp(t * 8 + (c.ghost ? 1 : 0)) * (cfg.after === 'reset' ? 1 - back : 1); const k = (stays ? 1 : 1 - clamp((t - lasts) / 0.4)) * (1 - back); mesh.visible = (t > 0 && k > 0) && c.ready(mesh.shader.program); const s = mesh.shader.uniforms; s.uT = t; s.uNow = now * [0.7, 1, 1.5][cfg.amount - 1]; s.uAmt = k * [0.7, 1, 1.35][cfg.amount - 1]; } };
  },
  haunt(c) { const { PIXI, r, layers, cfg } = c, mesh = overRegion(c, 'haunt', COLOURS[cfg.colour], 0.6), stays = cfg.when === 'always' || cfg.after === 'stays', lasts = 6; layers.glow.addChild(mesh); return { hit: 0.9, touch: 'chill', lasts: stays ? Infinity : lasts, set(t, back, now) { mesh.visible = (t > 0 && back < 1) && c.ready(mesh.shader.program); const s = mesh.shader.uniforms; s.uT = t; s.uNow = now; s.uAmt = [0.7, 1, 1.3][cfg.amount - 1] * (1 - back) * (stays ? 1 : 1 - clamp((t - lasts) / 1.5)); } }; },
};
/** An energy look on a region, as trap-looks.mjs buildPaintedLook; `ready(program)` whether its shader can be drawn now. */
export function buildFieldLook({ kind, ready = () => true, ...given }) { const c = trapContext({ ...given, ready }), look = c.finish(LOOKS[kind](c)); look.set(-1, 0, 0); return look; }
