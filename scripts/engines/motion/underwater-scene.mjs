// An underwater scene: the whole map seen through water. One screen pass over the map, its creatures and its lighting
// (canvas.environment; fog of war and the controls are outside it), the light of the surface moving on the seabed, and
// bubbles between the map and the fog. Off on every scene until its GM picks a kind of water (Scene configuration →
// Animater). Foundry is reached only through the options (main.mjs); nothing is written anywhere.
//
// Lengths here are in hundredths of a grid square ("px"), whatever the scene's grid.
import { attachFilter, detachFilter } from '../distortion/distortion-host.mjs';
import { qualityRank } from '../../core/quality.mjs';

// `take`: how fast the water takes red, green and blue. `haze`: its own colour. `fog`: how soon that hides things.
// `murk`: how cloudy. `lit`: how bright things are in it.
export const UNDERWATER_KINDS = Object.freeze({
  shallows: Object.freeze({ name: 'Sunlit shallows', hint: 'clear water, bright moving light', depth: 30, light: 60, sway: 40, motes: 30, take: [1.15, 0.22, 0.10], haze: [0.20, 0.56, 0.60], fog: 0.42, murk: 0.10, lit: 1.04 }),
  sea: Object.freeze({ name: 'Open sea', hint: 'blue, with the light fading', depth: 55, light: 45, sway: 45, motes: 45, take: [1.75, 0.48, 0.16], haze: [0.06, 0.27, 0.42], fog: 0.62, murk: 0.18, lit: 0.90 }),
  murk: Object.freeze({ name: 'Murky lake', hint: 'green, cloudy, hard to see far', depth: 50, light: 20, sway: 30, motes: 75, take: [1.0, 0.36, 1.15], haze: [0.19, 0.235, 0.13], fog: 0.92, murk: 0.85, lit: 0.82 }),
  deep: Object.freeze({ name: 'The deep', hint: 'no sun, lights matter here', depth: 85, light: 0, sway: 35, motes: 60, take: [2.3, 1.05, 0.52], haze: [0.012, 0.055, 0.105], fog: 0.85, murk: 0.22, lit: 0.48 }),
});
export const UNDERWATER_SLIDERS = Object.freeze([
  { key: 'depth', flag: 'underwaterDepth', name: 'Depth', hint: 'How much of the map\'s colour the water takes, and how soon it hides things.' },
  { key: 'light', flag: 'underwaterLight', name: 'Light on the seabed', hint: 'The moving net of light from the surface. It follows the sun and the moon.' },
  { key: 'sway', flag: 'underwaterSway', name: 'Sway', hint: 'How much the picture leans with the water.' },
  { key: 'motes', flag: 'underwaterMotes', name: 'Specks and bubbles', hint: 'What drifts in the water, and how often creatures and the floor let out bubbles.' },
]);

const clamp01 = (v) => Math.min(1, Math.max(0, v));
/** The water of a scene with these Animater flags, its four amounts 0–1, or null where it is dry. */
export function underwaterOf(flags) {
  const id = flags?.underwater;
  if (!id || !Object.hasOwn(UNDERWATER_KINDS, id)) return null;
  const kind = UNDERWATER_KINDS[id], out = { id, kind };
  for (const { key, flag } of UNDERWATER_SLIDERS) {
    const own = flags[flag], n = own === null || own === undefined || own === '' ? NaN : Number(own);
    out[key] = clamp01((Number.isFinite(n) ? n : kind[key]) / 100);
  }
  return out;
}

/**
 * What the sky sends down. `strength` 0–1 and `color` of the light on the seabed; `slant` [x, y, by how much]: a low sun
 * comes in aslant and its net lies stretched along its way; `day`: how bright the water's own haze is. A map that is bright
 * has light from above whatever the clock says (a world that never sets its clock stands at midnight); `off`: unless its
 * scene says it has no sun.
 */
export function seabedSun({ sun = null, color = [1, 1, 1], darkness = 0, underground = false, off = false } = {}) {
  const dark = clamp01(Number(darkness) || 0), day = 1 - 0.75 * dark;
  if (off || underground) return { strength: 0, color: [1, 1, 1], slant: [1, 0, 1], day };
  const bright = !sun || sun.moon ? 0.9 * clamp01(1 - 1.6 * dark) : 0;
  if (!sun || bright > 0.3) return { strength: bright, color: [1, 1, 1], slant: [1, 0, 1], day };
  const height = Math.min(90, Math.max(2, Number(sun.height) || 45)), up = Math.sin((height * Math.PI) / 180), own = Number.isFinite(Number(sun.strength)) ? clamp01(Number(sun.strength)) : 1;
  const strength = clamp01(own * Math.min(1, 0.35 + up * 0.8) * (sun.moon ? 0.34 : 1 - 0.8 * dark));
  const rgb = [0, 1, 2].map((i) => Math.max(0, Number(color?.[i] ?? 1))), top = Math.max(...rgb, 1e-3), way = ((Number(sun.angle) || 0) * Math.PI) / 180;
  return { strength, color: rgb.map((c) => c / top), slant: [Math.cos(way), Math.sin(way), Math.min(1.9, 1 / Math.max(up, 0.3) ** 0.55)], day };
}

/** What this screen draws of it. Null at Off. `calm`: the viewer asked for less motion. */
export function underwaterDetail(quality, calm = false) {
  const rank = qualityRank(quality);
  if (rank <= 0) return null;
  const level = quality === 'light' ? { net: 512, mesh: 180, specks: 2 } : rank >= 3 ? { net: 768, mesh: 260, specks: 3 } : rank === 2 ? { net: 384, mesh: 130, specks: 1 } : { net: 0, mesh: 0, specks: 0 };
  return { ...level, sway: rank >= 2 && !calm ? 1 : 0, pace: calm ? 0.45 : 1, bubbles: rank >= 2 };
}

/** How far a lamp gives things their own colours back: the more the deeper it is. */
export const lampGlow = (deep) => Math.min(1, 0.05 + deep * 1.2);

// The surface: 14 waves, each a whole number of times across the tile, so the light under them repeats without a seam.
// [x, y, height, where it starts].
export function netWaves() {
  let s = 7;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647, out = [];
  while (out.length < 14) {
    const a = r() * 6.283, n = 2.2 + 6.5 * r() ** 1.3, x = Math.round(Math.cos(a) * n), y = Math.round(Math.sin(a) * n), k = Math.hypot(x, y);
    if (k < 2 || out.some((w) => Math.abs(w[0]) === Math.abs(x) && w[1] === y)) continue;
    out.push([x, y, 1 / k ** 1.75, r() * 6.283]);
  }
  return out;
}

/** A square of soft noise that repeats, `cells` across: red and green two cloudy ones, blue a finer single one. */
export function tilingNoise(size = 256, cells = 12) {
  const hash = (x, y, seed) => { let h = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263) ^ Math.imul(seed + 1, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
  const noise = (x, y, n, seed) => {
    const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v), i1 = (i + 1) % n, j1 = (j + 1) % n;
    return (hash(i, j, seed) * (1 - a) + hash(i1, j, seed) * a) * (1 - b) + (hash(i, j1, seed) * (1 - a) + hash(i1, j1, seed) * a) * b;
  };
  const out = new Uint8Array(size * size * 4);
  for (let y = 0, p = 0; y < size; y++) for (let x = 0; x < size; x++, p += 4) {
    const fx = (x / size) * cells, fy = (y / size) * cells;
    for (let c = 0; c < 2; c++) { let sum = 0, amp = 0.5, k = 1; for (let o = 0; o < 4; o++) { sum += amp * noise(fx * k, fy * k, cells * k, c * 8 + o); amp /= 2; k *= 2; } out[p + c] = Math.round((sum / 0.9375) * 255); }
    out[p + 2] = Math.round(noise(fx * 3, fy * 3, cells * 3, 31) * 255); out[p + 3] = 255;
  }
  return out;
}

// Bubbles: a handful at a time from a creature or a spot on the floor, each on its own way up, growing as it comes.
const FLOOR_SPOTS = 3, MOST_BUBBLES = 160;
export function createBubbles({ rand = Math.random } = {}) {
  const between = (a, b) => a + rand() * (b - a), due = new Map();
  let list = [];
  const puff = (t, x, y, n) => { for (let i = 0; i < n && list.length < MOST_BUBBLES; i++) list.push({ x: x + between(-9, 9), y: y + between(-9, 9), ax: between(-34, 34), ay: between(-26, 26), from: t + i * between(0.18, 0.4), life: between(2.4, 4.6), size: i % 4 ? between(1.6, 4.2) : between(4.5, 7.5), seed: between(0, 6.28) }); };
  // Each in its own time: the first comes somewhere within one wait, so they never all breathe together.
  const turn = (t, key, gap) => { const at = due.get(key); if (at === undefined) { due.set(key, t + between(0.1, 1) * gap); return false; } if (t < at) return false; due.set(key, t + gap * between(0.7, 1.4)); return true; };
  return {
    get list() { return list; },
    /** `breathers` [{ key, x, y }]; `floor` [x, y, width, height] in view, or null. */
    step(t, { motes = 0, breathers = [], floor = null } = {}) {
      list = list.filter((b) => t - b.from < b.life);
      if (motes <= 0.02) return;
      for (const b of breathers) if (turn(t, b.key, 3.8)) puff(t, b.x, b.y, 3 + Math.round(motes * 6));
      if (floor) for (let i = 0; i < FLOOR_SPOTS; i++) if (turn(t, `floor:${i}`, 5.5 - motes * 2)) puff(t, floor[0] + rand() * floor[2], floor[1] + rand() * floor[3], 2 + Math.round(motes * 7));
      if (due.size > 400) due.clear();
    },
    at(b, t) {
      const a = (t - b.from) / b.life;
      if (a < 0 || a > 1) return null;
      return { x: b.x + a * b.ax + a * a * 36 + Math.sin(t * 4.2 + b.seed) * 3.5 * a, y: b.y + a * b.ay + a * a * 14 + Math.cos(t * 3.7 + b.seed) * 3.5 * a, size: b.size * (0.7 + 1.5 * a * a) * 2, alpha: Math.min(1, a * 8) * Math.min(1, (1 - a) * 6) * 0.9 };
    },
    clear() { list = []; due.clear(); },
  };
}

// The light on the seabed: a fine sheet of sunlight goes down through the rippling surface, each corner of it bent by the
// slope of the water over it. Where the sheet bunches up it is bright, where it spreads dim, where it folds the two add up.
const NET_VERTEX = `#version 300 es
precision highp float;
in vec2 aVertexPosition; uniform vec4 uW[14]; uniform float uT, uFar; out vec2 vFrom, vTo;
void main() {
  vec2 p = aVertexPosition * 1.24 - 0.12, d = vec2(0.0);
  for (int i = 0; i < 14; i++) { float k = length(uW[i].xy), g = dot(uW[i].xy, p) * 6.2831853 + uW[i].w - sqrt(k) * uT * 0.5; d += uW[i].xy * uW[i].z * cos(g); }
  vFrom = p; vTo = p + d * uFar; gl_Position = vec4(vTo * 2.0 - 1.0, 0.0, 1.0);
}`;
const NET_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vFrom, vTo; out vec4 o;
void main() {
  vec2 ax = dFdx(vFrom), ay = dFdy(vFrom), bx = dFdx(vTo), by = dFdy(vTo);
  o = vec4(min(abs(ax.x * ay.y - ax.y * ay.x) / max(abs(bx.x * by.y - bx.y * by.x), 1e-9), 14.0));
}`;

const WATER_VERTEX = `#version 300 es
precision highp float;
in vec2 aVertexPosition; uniform mat3 projectionMatrix; uniform vec4 inputSize, outputFrame; out vec2 vUv;
void main() {
  vec2 p = aVertexPosition * max(outputFrame.zw, vec2(0.0)) + outputFrame.xy;
  gl_Position = vec4((projectionMatrix * vec3(p, 1.0)).xy, 0.0, 1.0);
  vUv = aVertexPosition * (outputFrame.zw * inputSize.zw);
}`;
// uView: the map's zoom and place on screen; uRect: the scene; uMask: red the creatures, green their shadows on the floor,
// blue the lamplight; uNoise: tilingNoise.
const WATER_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uSampler, uMask, uNet, uNoise; uniform vec4 inputSize, inputClamp, outputFrame;
uniform vec4 uView, uRect, uSlant; uniform vec3 uTake, uHaze, uSun; uniform vec2 uScreen;
uniform float uT, uDepth, uNetK, uSway, uMotes, uFog, uMurk, uLit, uGlow, uDay, uSpecks;
float hash(vec2 p) { p = fract(p * vec2(0.1031, 0.1130)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.13); }
float cloud(vec2 p) { return texture(uNoise, p / 12.0).r; }
float cloud2(vec2 p) { return texture(uNoise, p / 12.0 + 0.37).g; }
// Specks: small torn flakes carried by the current, each turning over slowly so it glimmers and dulls.
float specks(vec2 px, vec2 eddy, float cell, float speed, float size, float seed, float many) {
  float sum = 0.0; vec2 q = (px - uT * vec2(9.0, 4.0) * speed + eddy) / cell, c = floor(q);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = c + vec2(x, y), r = vec2(hash(g + seed), hash(g + seed + 41.7)); vec2 d = (q - g - 0.15 - 0.7 * r) * cell;
    if (dot(d, d) > size * size * 4.0 || hash(g + seed * 3.1) > many) continue;
    float a = r.x * 6.28 + uT * (r.y - 0.5) * 0.9; d = mat2(cos(a), sin(a), -sin(a), cos(a)) * d; d.y *= 1.5 + r.x;
    float s = size * (0.5 + r.y), edge = s * (0.75 + 0.5 * texture(uNoise, (d * 1.7 + r * 30.0) / 36.0).b);
    sum += (1.0 - smoothstep(edge * 0.45, edge, length(d))) * (0.35 + 0.65 * abs(sin(uT * (0.25 + r.y * 0.4) + r.x * 20.0)));
  }
  return sum;
}
void main() {
  vec2 s = vUv * inputSize.xy + outputFrame.xy, world = (s - uView.yz) / uView.x; vec4 plain = texture(uSampler, vUv);
  if (plain.a <= 0.0 || any(lessThan(world, uRect.xy)) || any(greaterThan(world, uRect.zw))) { o = plain; return; }
  vec2 px = (world - uRect.xy) / uView.w; float zoom = uView.x * uView.w;
  // The sway: looking down through moving water, the whole picture leans this way and that, slowly and in broad pieces.
  vec2 lean = vec2(sin(px.y / 130.0 + uT * 0.71) + 0.6 * sin(px.x / 210.0 - px.y / 90.0 + uT * 1.03), cos(px.x / 150.0 + uT * 0.63) + 0.6 * sin(px.y / 190.0 + px.x / 100.0 - uT * 0.94));
  vec2 at = (clamp(world + lean * uSway * 3.6 * uView.w, uRect.xy + 1.0, uRect.zw - 1.0) * uView.x + uView.yz);
  vec4 src = texture(uSampler, clamp((at - outputFrame.xy) * inputSize.zw, inputClamp.xy, inputClamp.zw)); vec3 col = src.rgb / max(src.a, 1e-4);
  vec2 m = at / uScreen; vec4 mask = texture(uMask, m); float body = min(mask.r, 1.0);
  // Floating, a creature's shadow lies soft on the floor below it.
  vec2 soft = 4.5 * zoom / uScreen; float shade = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) shade += texture(uMask, m + vec2(x, y) * soft).g;
  col *= 1.0 - min(shade / 9.0, 0.5) * (1.0 - body);
  vec2 mq = (px - uT * vec2(9.0, 4.0) * 0.6) / 360.0; float murk = smoothstep(0.14, 0.86, cloud(mq + 1.1 * vec2(cloud2(mq * 0.8 + uT * 0.02), cloud(mq * 0.8 + 5.2 - uT * 0.017))));
  // By a lamp, light has only a little water to cross: things keep their own colours.
  float glow = min(mask.b, 1.0) * uGlow * (0.96 + 0.04 * sin(uT * 7.0) * sin(uT * 4.3));
  float broad = smoothstep(0.25, 0.75, cloud(px / 520.0 + vec2(uT * 0.035, -uT * 0.022))); vec3 sun = vec3(1.0);
  if (uNetK > 0.0) {
    // The surface's light on whatever it lands on: the paint is lit, never painted over. Higher on a creature's back.
    vec2 np = px / 620.0 + body * 0.05 + lean * 0.004; np -= uSlant.xy * dot(np, uSlant.xy) * (1.0 - 1.0 / uSlant.z);
    float spread = 0.0016 * uNetK; vec3 net = vec3(texture(uNet, np - spread).r, texture(uNet, np).r, texture(uNet, np + spread).r);
    sun = 1.0 + ((min(net, 4.2) - 1.0) * mix(0.5, 1.0, broad) * 0.55 + (broad - 0.5) * 0.3) * uNetK * mix(vec3(1.0), uSun, 0.8);
  }
  // What the water takes: red first, then green. Then its own haze laid between, thicker where it is cloudy.
  float deep = uDepth * (1.0 - 0.22 * body); vec3 haze = uHaze * uDay; float fog = clamp((1.0 - exp(-uFog * deep * 1.5)) * mix(1.0, 0.38 + 1.15 * murk, uMurk), 0.0, 0.94);
  vec3 wet = mix(col, vec3(dot(col, vec3(0.3, 0.59, 0.11))), 0.14 * deep) * exp(-uTake * deep * 1.15) * uLit * max(sun, 0.25);
  wet += haze * max(sun - 1.15, 0.0) * 0.16 * (1.0 - fog);
  vec3 silt = mix(haze, haze * vec3(1.14, 1.0, 1.05) + vec3(0.016, 0.01, 0.008) * uDay, uMurk * smoothstep(0.2, 0.95, murk));
  wet = mix(wet, silt * (0.9 + 0.1 * broad) * mix(1.0, 0.6 + 0.9 * murk, 0.35 + uMurk), fog);
  wet = mix(wet, max(wet, col * 1.05 * exp(-uTake * deep * 0.16)), clamp(glow, 0.0, 0.88)); wet += col / max(max(col.r, max(col.g, col.b)), 0.05) * 0.07 * glow * (0.5 + murk);
  if (uSpecks > 0.0 && uMotes > 0.0) {
    vec2 eddy = vec2(cloud(px / 420.0 + uT * 0.03) - 0.5, cloud2(px / 420.0 - uT * 0.03) - 0.5) * 60.0;
    float fl = specks(px, eddy, 74.0, 1.0, 1.9, 3.0, 0.62 * uMotes) * 0.8;
    if (uSpecks > 1.5) fl += specks(px, eddy, 130.0, 1.7, 3.1, 11.0, 0.5 * uMotes) * 0.5;
    if (uSpecks > 2.5) fl += specks(px, eddy, 43.0, 0.6, 1.15, 23.0, 0.7 * uMotes) * 0.7;
    wet = mix(wet, mix((uHaze * 1.9 + 0.13) * uDay, vec3(0.95, 0.86, 0.66), clamp(glow * 1.2, 0.0, 1.0)), clamp(fl, 0.0, 1.0) * mix(0.55, 0.8, glow) * smoothstep(0.22, 0.5, zoom));
  }
  o = vec4(max(wet, 0.0) * src.a, src.a);
}`;
// A creature's outline in one colour, whatever its art's own: dark art is as solid as bright.
const OUTLINE_VERTEX = `#version 300 es
precision highp float;
in vec2 aVertexPosition; uniform mat3 projectionMatrix, translationMatrix, uTextureMatrix; out vec2 vUv;
void main() { gl_Position = vec4((projectionMatrix * translationMatrix * vec3(aVertexPosition, 1.0)).xy, 0.0, 1.0); vUv = (uTextureMatrix * vec3(aVertexPosition, 1.0)).xy; }`;
const OUTLINE_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vUv; uniform sampler2D uSampler; uniform vec4 uColor; out vec4 o;
void main() { o = uColor * texture(uSampler, vUv).a; }`;
// Each [vertex, fragment], for warming them before they are drawn.
export const UNDERWATER_SHADER_SOURCES = Object.freeze([[WATER_VERTEX, WATER_FRAGMENT], [NET_VERTEX, NET_FRAGMENT], [OUTLINE_VERTEX, OUTLINE_FRAGMENT]]);
export const underwaterPrograms = (PIXI) => UNDERWATER_SHADER_SOURCES.map(([v, f]) => PIXI.Program.from(v, f));

// A bubble from above: a thin bright rim, a clear middle, the sky caught in it on one side.
const BUBBLE_PX = 64;
function paintBubble(context) {
  const c = BUBBLE_PX / 2, image = context.createImageData(BUBBLE_PX, BUBBLE_PX), step = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  for (let y = 0, p = 0; y < BUBBLE_PX; y++) for (let x = 0; x < BUBBLE_PX; x++, p += 4) {
    const u = (x + 0.5 - c) / (c - 1), v = (y + 0.5 - c) / (c - 1), a = Math.atan2(v, u), r = Math.hypot(u, v) * (1.03 + 0.05 * Math.sin(a * 2 + 1) + 0.03 * Math.sin(a * 3 - 1.7));
    const rim = step(0.62, 0.9, r) * (1 - step(0.92, 1, r)), lit = 0.45 + 0.55 * Math.max(0, (-u * 0.6 - v * 0.8) / Math.max(r, 1e-3)), spot = 1 - step(0.1, 0.24, Math.hypot(u + 0.34, (v + 0.42) * 1.35));
    image.data[p] = image.data[p + 1] = image.data[p + 2] = 255; image.data[p + 3] = r > 1 ? 0 : Math.round(255 * Math.min(1, rim * lit * 0.85 + spot * 0.9 + 0.07));
  }
  context.putImageData(image, 0, 0);
}
// A lamp's reach, for filling its lit shape: full in the middle, nothing at its edge.
const GLOW_PX = 128;
function paintGlow(context) {
  const c = GLOW_PX / 2, image = context.createImageData(GLOW_PX, GLOW_PX);
  for (let y = 0, p = 0; y < GLOW_PX; y++) for (let x = 0; x < GLOW_PX; x++, p += 4) { const r = Math.hypot(x + 0.5 - c, y + 0.5 - c) / c, v = r >= 1 ? 0 : Math.exp(-(r * r) / 0.2) * (1 - r * r * r); image.data[p] = image.data[p + 1] = image.data[p + 2] = 255; image.data[p + 3] = Math.round(255 * v); }
  context.putImageData(image, 0, 0);
}
const canvasPicture = (size, paint) => { const c = document.createElement('canvas'); c.width = c.height = size; paint(c.getContext('2d')); return c; };

const MASK_SCALE = 0.5;
/**
 * Where a creature's shadow lies on the seabed, from its middle. One floating (`floating`: swimming, or above the floor)
 * throws it as a flier does on the ground (movement-feel.mjs shadowGeometry `fall`): further the bigger and the higher it
 * is, a square up at least. One walking there keeps it close. `lift` and `width` in squares.
 */
export function seabedShadow({ lift = 0, width = 1, floating = false } = {}) {
  if (!floating) return { x: 10, y: 17 };
  const up = Math.min(12, Math.max(1, Number(lift) || 0)), w = 100 * (Number(width) || 1);
  return { x: w * 0.1 * up, y: w * (0.35 + 0.1 * up) };
}
/**
 * `water()` an underwaterOf() or null; `sun()` what seabedSun takes; `group()` the group the water lies over, `above()` its
 * parent, `roofs()` a container drawn over the lighting that is under the water too, or null; `tokens()` [{ key, mesh,
 * lift, width, floating, x, y, breathes }], only those this screen shows; `lights()` [{ shape: [x, y, …], x, y, radius }];
 * `ready(program)` whether it can be drawn without holding the frame.
 */
export function createUnderwaterScene({ PIXI, renderer, stage, group, above, roofs = () => null, rect, grid, water, quality, calm = () => false, sun, tokens, lights, ready = () => true, picture = canvasPicture, now = () => performance.now() }) {
  const bubbles = createBubbles();
  let made = null, attached = null, roofed = null, broken = false, began = 0, last = 0, clock = 0, frame = 0;

  const make = () => {
    const programs = underwaterPrograms(PIXI), noise = PIXI.Texture.fromBuffer(tilingNoise(256, 12), 256, 256, { wrapMode: PIXI.WRAP_MODES.REPEAT, scaleMode: PIXI.SCALE_MODES.LINEAR, format: PIXI.FORMATS.RGBA });
    const filter = new PIXI.Filter(WATER_VERTEX, WATER_FRAGMENT, {
      uMask: PIXI.Texture.EMPTY, uNet: PIXI.Texture.WHITE, uNoise: noise, uView: new Float32Array(4), uRect: new Float32Array(4), uSlant: new Float32Array(4), uTake: new Float32Array(3), uHaze: new Float32Array(3), uSun: new Float32Array(3), uScreen: new Float32Array(2),
      uT: 0, uDepth: 0, uNetK: 0, uSway: 0, uMotes: 0, uFog: 0, uMurk: 0, uLit: 1, uGlow: 0, uDay: 1, uSpecks: 0 });
    made = { programs, noise, filter, net: null, netSize: 0, mask: null, maskRoot: new PIXI.Container(), matrix: new PIXI.Matrix(), creatures: new Map(), lamps: new Map(), glow: PIXI.Texture.from(picture(GLOW_PX, paintGlow)), bubble: PIXI.Texture.from(picture(BUBBLE_PX, paintBubble)), rising: null, pool: [] };
  };

  // The seabed's light, drawn on a square that repeats.
  const netOf = (detail) => {
    if (made.netSize === detail.net) return made.net;
    dropNet(); made.netSize = detail.net;
    const gl = renderer().gl;
    if (!detail.net || !(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'))) return null;
    const n = detail.mesh, points = new Float32Array((n + 1) ** 2 * 2), index = new Uint32Array(n * n * 6);
    for (let y = 0, p = 0; y <= n; y++) for (let x = 0; x <= n; x++) { points[p++] = x / n; points[p++] = y / n; }
    for (let y = 0, p = 0; y < n; y++) for (let x = 0; x < n; x++, p += 6) { const q = y * (n + 1) + x; index.set([q, q + 1, q + n + 1, q + 1, q + n + 2, q + n + 1], p); }
    const mesh = new PIXI.Mesh(new PIXI.Geometry().addAttribute('aVertexPosition', points, 2).addIndex(index), new PIXI.Shader(made.programs[1], { uW: new Float32Array(netWaves().flat()), uT: 0, uFar: 0.027 }));
    mesh.blendMode = PIXI.BLEND_MODES.ADD;
    const texture = PIXI.RenderTexture.create({ width: detail.net, height: detail.net, resolution: 1, type: PIXI.TYPES.HALF_FLOAT, scaleMode: PIXI.SCALE_MODES.LINEAR });
    // Smaller copies of it for a map seen from far off, where its threads would flicker: made after each drawing.
    texture.baseTexture.wrapMode = PIXI.WRAP_MODES.REPEAT; texture.baseTexture.mipmap = PIXI.MIPMAP_MODES.ON_MANUAL;
    return (made.net = { mesh, texture });
  };
  const dropNet = () => { if (!made?.net) return; try { made.net.mesh.destroy(); made.net.texture.destroy(true); } catch { /* gone */ } made.net = null; };
  const drawNet = (detail) => {
    const net = netOf(detail);
    if (!net) return null;
    // Every other frame on a screen that asked for less.
    if (!net.drawn || detail.net >= 768 || frame % 2 === 0) {
      net.drawn = true;
      const r = renderer();
      net.mesh.shader.uniforms.uT = clock; r.render(net.mesh, { renderTexture: net.texture, clear: true });
      r.texture.bind(net.texture.baseTexture, 0); r.gl.generateMipmap(r.gl.TEXTURE_2D);
    }
    return net.texture;
  };

  // The creatures, their shadows and the lamps' light, each in a colour of its own, at half the screen's size.
  const drawMask = (view, unit, list) => {
    const r = renderer(), w = Math.max(1, Math.ceil(r.screen.width * MASK_SCALE)), h = Math.max(1, Math.ceil(r.screen.height * MASK_SCALE));
    if (!made.mask || made.mask.width !== w || made.mask.height !== h) { made.mask?.destroy(true); made.mask = PIXI.RenderTexture.create({ width: w, height: h, resolution: 1, scaleMode: PIXI.SCALE_MODES.LINEAR }); }
    // (A square from 0 to 1, moved and sized as the creature's own picture is.)
    made.square ??= new PIXI.Geometry().addAttribute('aVertexPosition', new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2).addIndex(new Uint16Array([0, 1, 2, 0, 2, 3]));
    const outline = (tint) => { const s = new PIXI.Mesh(made.square, new PIXI.MeshMaterial(PIXI.Texture.WHITE, { program: made.programs[2], tint })); s.blendMode = PIXI.BLEND_MODES.ADD; return made.maskRoot.addChild(s); };
    const seen = new Set();
    for (const { key, mesh, lift, width, floating } of list) {
      seen.add(key);
      let pair = made.creatures.get(key);
      if (!pair) made.creatures.set(key, (pair = { shadow: outline(0x00ff00), body: outline(0xff0000) }));
      // It slides out as the creature leaves the floor, and back as it lands.
      const aim = seabedShadow({ lift, width, floating }), ease = pair.fall ? 0.12 : 1, fall = (pair.fall ??= { x: 0, y: 0 });
      fall.x += (aim.x - fall.x) * ease; fall.y += (aim.y - fall.y) * ease;
      for (const s of [pair.shadow, pair.body]) { const off = s === pair.shadow ? unit : 0; s.shader.texture = mesh.texture; s.pivot.set(mesh.anchor.x, mesh.anchor.y); s.scale.set(mesh.scale.x * mesh.texture.orig.width, mesh.scale.y * mesh.texture.orig.height); s.rotation = mesh.rotation; s.position.set(mesh.position.x + off * fall.x, mesh.position.y + off * fall.y); }
      pair.shadow.alpha = 0.42 * mesh.alpha; pair.body.alpha = mesh.alpha;
    }
    for (const [key, pair] of made.creatures) if (!seen.has(key)) { pair.shadow.destroy(); pair.body.destroy(); made.creatures.delete(key); }
    const lit = new Set();
    for (const light of lights()) {
      lit.add(light.key);
      let lamp = made.lamps.get(light.key);
      // (A source makes a new shape each time it moves or a door opens: the same shape is the same light.)
      if (lamp && lamp.shape === light.shape && lamp.radius === light.radius) continue;
      if (!lamp) { const g = made.maskRoot.addChild(new PIXI.Graphics()); g.blendMode = PIXI.BLEND_MODES.ADD; made.lamps.set(light.key, (lamp = { g })); }
      lamp.shape = light.shape; lamp.radius = light.radius;
      const k = (light.radius * 2) / GLOW_PX;
      lamp.g.clear(); lamp.g.beginTextureFill({ texture: made.glow, color: 0x0000ff, matrix: new PIXI.Matrix(k, 0, 0, k, light.x - light.radius, light.y - light.radius) }); lamp.g.drawPolygon(light.shape); lamp.g.endFill();
    }
    for (const [key, lamp] of made.lamps) if (!lit.has(key)) { lamp.g.destroy(); made.lamps.delete(key); }
    made.matrix.set(view.a * MASK_SCALE, 0, 0, view.d * MASK_SCALE, view.tx * MASK_SCALE, view.ty * MASK_SCALE);
    r.render(made.maskRoot, { renderTexture: made.mask, clear: true, transform: made.matrix });
    return made.mask;
  };

  const drawBubbles = (w, detail, view, scene, unit, list, day) => {
    const r = renderer(), x0 = Math.max(scene.x, -view.tx / view.a), y0 = Math.max(scene.y, -view.ty / view.d), x1 = Math.min(scene.x + scene.width, (r.screen.width - view.tx) / view.a), y1 = Math.min(scene.y + scene.height, (r.screen.height - view.ty) / view.d);
    const own = (x, y) => [(x - scene.x) / unit, (y - scene.y) / unit], t = (now() - began) / 1000;
    const breathers = list.filter((c) => c.breathes && c.x > x0 && c.x < x1 && c.y > y0 && c.y < y1).map((c) => { const [x, y] = own(c.x, c.y); return { key: c.key, x, y: y - 20 }; });
    bubbles.step(t, { motes: detail.bubbles ? w.motes : 0, breathers, floor: x1 > x0 && y1 > y0 ? [...own(x0, y0), (x1 - x0) / unit, (y1 - y0) / unit] : null });
    if (!made.rising || made.rising.destroyed) {
      const root = above(), under = group();
      made.rising = new PIXI.Container(); made.rising.eventMode = 'none'; made.rising.name = 'animater.bubbles'; made.rising.zIndex = under.zIndex ?? 0; made.pool = [];
      root.addChildAt(made.rising, root.getChildIndex(under) + 1);
    }
    const haze = w.kind.haze, tint = [haze[0] * 1.2 + 0.42, haze[1] * 0.9 + 0.5, haze[2] * 0.8 + 0.54].reduce((n, c) => n * 256 + Math.round(255 * clamp01(c * (0.35 + 0.65 * day))), 0);
    let used = 0;
    for (const b of bubbles.list) {
      const at = bubbles.at(b, t);
      if (!at) continue;
      let s = made.pool[used];
      if (!s) { s = new PIXI.Sprite(made.bubble); s.anchor.set(0.5); made.pool.push(made.rising.addChild(s)); }
      used++; s.visible = true; s.tint = tint; s.alpha = at.alpha; s.rotation = Math.sin(b.seed + t * 3) * 0.25; s.position.set(scene.x + at.x * unit, scene.y + at.y * unit); s.scale.set((at.size * unit) / BUBBLE_PX);
    }
    for (let i = used; i < made.pool.length; i++) made.pool[i].visible = false;
  };

  const letGo = () => {
    if (attached) { detachFilter(attached, made?.filter); attached = null; }
    if (roofed) { detachFilter(roofed, made?.filter); roofed = null; }
    if (made?.rising) { try { made.rising.destroy({ children: true }); } catch { /* gone with the canvas */ } made.rising = null; made.pool = []; }
    bubbles.clear();
  };

  const host = {
    get active() { return !!attached; },
    // On the PIXI ticker, where a throw would stop the canvas: it never throws.
    tick() {
      if (broken) return;
      try {
        const w = water(), detail = w ? underwaterDetail(quality(), calm()) : null;
        if (!detail) { if (made) host.clear(); return; }
        if (!made) { if (!underwaterPrograms(PIXI).map((p) => ready(p)).every(Boolean)) return; make(); began = last = now(); clock = 0; }
        const t = now(); clock = (clock + Math.min(0.25, Math.max(0, (t - last) / 1000)) * detail.pace) % 7200; last = t; frame++;
        const view = stage(), scene = rect(), unit = (grid() || 100) / 100, screen = renderer().screen, sky = seabedSun(sun()), list = tokens(), u = made.filter.uniforms, kind = w.kind;
        const deep = w.depth * 1.25, netK = detail.net ? w.light * 1.15 * sky.strength : 0, net = netK > 0 ? drawNet(detail) : null;
        u.uMask = drawMask(view, unit, list); u.uNet = net ?? PIXI.Texture.WHITE;
        u.uView.set([view.a, view.tx, view.ty, unit]); u.uRect.set([scene.x, scene.y, scene.x + scene.width, scene.y + scene.height]); u.uSlant.set([...sky.slant, 0]); u.uScreen.set([screen.width, screen.height]);
        u.uTake.set(kind.take); u.uHaze.set(kind.haze); u.uSun.set(sky.color);
        Object.assign(u, { uT: clock, uDepth: deep, uNetK: net ? netK : 0, uSway: w.sway * detail.sway, uMotes: w.motes, uFog: kind.fog, uMurk: kind.murk, uLit: kind.lit, uGlow: lampGlow(deep), uDay: sky.day, uSpecks: detail.specks });
        drawBubbles(w, detail, view, scene, unit, list, sky.day);
        const under = group();
        if (attached !== under || !under.filters?.includes(made.filter)) { attachFilter(under, made.filter, screen); attached = under; }
        const roof = roofs();
        if (roofed && roofed !== roof) { detachFilter(roofed, made.filter); roofed = null; }
        if (roof && !roof.filters?.includes(made.filter)) { attachFilter(roof, made.filter, screen); roofed = roof; }
      } catch (error) {
        console.warn('Animater | the underwater look is off on this scene', error); host.clear(); broken = true;
      }
    },
    clear() {
      broken = false;
      letGo();
      if (!made) return;
      const m = made; dropNet(); made = null;
      for (const thing of [m.maskRoot, m.filter, m.mask, m.noise, m.glow, m.bubble]) { try { thing?.destroy?.(thing === m.maskRoot ? { children: true } : true); } catch { /* gone */ } }
    },
  };
  return host;
}
