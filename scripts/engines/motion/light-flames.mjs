// Flames on the map's fire lights: a torch, brazier or campfire light placed where the map draws no fire gets the held
// torch's own flame (held-torch.mjs: rising noise shaped and coloured by heat), flickering, with a faint warm halo and a
// glowing heart; it leans with the draft where the air moves (indoor-air.mjs). A brazier or a campfire burns as a bed of
// tongues across its bowl, the middle ones tallest, over glowing coals. Over the lighting (fire gives light), on this
// screen only.

import { flameMesh, flicker, flameTint, tintFlame } from './held-torch.mjs';

// Whether a tile drawn now covers a place (pure): flames are drawn over the darkness, so nothing else hides one under a roof or a tree. `tiles` [{ elevation, alpha, visible, covers(point), fixtureReach? }], by the tile's own picture so a gap in the leaves is open; a roof that has faded for someone inside hides nothing, nor does one below the fire.
// A map's foreground picture holds wall sconces as well as roofs, and a torch light stands right on its sconce. With `fixtureReach` (px) it hides a fire only if it also covers most of the ground around it, as a roof does and a sconce on a wall does not. A tile a GM has placed is taken at its word, however small.
const FIXTURE_AROUND = 6;
const coversAround = (t, { x, y }, reach) => { let n = 0; for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4; if (t.covers({ x: x + Math.cos(a) * reach, y: y + Math.sin(a) * reach })) n++; } return n >= FIXTURE_AROUND; };
export const underTile = (tiles, point, elevation = 0) => tiles.some((t) => t.visible !== false && Number(t.elevation) > Number(elevation) && (t.alpha ?? 1) >= 0.3 && t.covers(point) && (!(t.fixtureReach > 0) || coversAround(t, point, t.fixtureReach)));

// How much of a tile is drawn at a place (pure). Foundry fades a roof in its shader and leaves the tile's own alpha alone, so this reads what the shader does: `state` the tile's occlusion amounts { fade, radial, vision }, whole for a fade, and for the other two only where a creature below the tile reaches: `reaches` [{ elevation, radial(point), vision(point) }]. A roof opened by a region's surface (`state.surface`) is open where one opened now lies: `reaches` { elevation, surface(point) }; `sameHeight` false for a level's own picture, which a surface at its very height leaves alone.
export const tileDrawnAt = ({ alpha = 1, unoccludedAlpha = 1, occludedAlpha = 0, elevation = 0, state = {}, sameHeight = true } = {}, reaches = [], point = null) => {
  let occlusion = Number(state.fade) || 0;
  const radial = Number(state.radial) || 0, vision = Number(state.vision) || 0, surface = Number(state.surface) || 0;
  if (point && (radial > 0 || vision > 0 || surface > 0)) for (const r of reaches) {
    if (r.surface) { if (surface > 0 && (Number(r.elevation) < Number(elevation) || (sameHeight && Number(r.elevation) === Number(elevation))) && r.surface(point)) occlusion = Math.max(occlusion, surface); continue; }
    if (!(Number(r.elevation) < Number(elevation))) continue;
    if (radial > 0 && r.radial?.(point)) occlusion = Math.max(occlusion, radial);
    if (vision > 0 && r.vision?.(point)) occlusion = Math.max(occlusion, vision);
  }
  return (Number(alpha) || 0) * (unoccludedAlpha + (occludedAlpha - unoccludedAlpha) * Math.min(1, occlusion));
};

// How big a light's flame is (pure, px of the flame's height unit): by the fire's size (fire-smoke.mjs fireSize, 0.3–2.5),
// a torch's about a third of a square, a big brazier's half again as tall.
export const flameUnit = (size = 1, grid = 100) => grid * 0.22 * Math.sqrt(Math.min(2.5, Math.max(0.3, size)) * 2) * 0.75;

// A light's own flame size (Light configuration → Animater → Flame size), times what its light makes it (pure): a slider
// from FLAME_SCALE.min to FLAME_SCALE.max. Scenes saved with the old fixed sizes ("0.4" … "2", strings) read the same;
// empty, missing or nonsense is 1, as its light.
export const FLAME_SCALE = Object.freeze({ min: 0.25, max: 4, step: 0.05 });
export const flameScaleOf = (v) => {
  const n = Number(v);
  if (v === '' || v === null || v === undefined || !Number.isFinite(n) || n <= 0) return 1;
  return Math.min(FLAME_SCALE.max, Math.max(FLAME_SCALE.min, n));
};
// How much finer a big flame's licks are drawn (pure): its pattern is laid in its own radii, so a flame four times the size
// would show licks four times as coarse; a real big fire has more of them, not fatter ones. Only above 1.
export const flameDetail = (scale = 1) => Math.sqrt(Math.max(1, Number(scale) || 1));

// The kinds of fire (pure): a torch one tongue; a brazier a bed across a bowl about a square wide; a bonfire a wider,
// taller bed. Auto: one flame (maps light their candles and lanterns with Foundry's flame animation too); a bed is chosen.
// A lantern burns one tongue as a torch does, and a cooking pot a brazier's bed under the pot; each sounds its own (fire-sound.mjs).
export const FIRE_KINDS = ['torch', 'lantern', 'brazier', 'bonfire', 'pot'];
export const fireKindOf = (flag) => FIRE_KINDS.includes(flag) ? flag : 'torch';

// The tongues of a fire (pure): where each stands from the fire's middle (px) and how tall it is (times the unit). One for
// a torch; a brazier one big flame with two smaller pressed against it (they burn together as one fire), a bonfire a
// bigger one with four round it. The middle one tallest, the others drawn behind it.
export function fireTongues(kind = 'torch', grid = 100) {
  if (kind === 'brazier' || kind === 'pot') return [{ x: -grid * 0.08, y: -grid * 0.02, scale: 1.1 }, { x: grid * 0.08, y: -grid * 0.01, scale: 1.2 }, { x: 0, y: 0, scale: 1.7 }];
  if (kind === 'bonfire') return [{ x: -grid * 0.2, y: -grid * 0.03, scale: 1.2 }, { x: grid * 0.2, y: -grid * 0.02, scale: 1.3 }, { x: -grid * 0.1, y: grid * 0.02, scale: 1.6 }, { x: grid * 0.1, y: grid * 0.03, scale: 1.5 }, { x: 0, y: grid * 0.01, scale: 2.2 }];
  return [{ x: 0, y: 0, scale: 1 }];
}

// How a fire light is seen (pure): 'above', as the rest of the map is, or 'side', the held torch's tongues stood up on it.
// Only a creature's held torch is always seen side-on, being part of its art. (Roi, 2026-11-30: "besides our tokens,
// everything is drawn top down"; the side-on tongues on a bonfire were "kinda meh".)
export const FLAME_VIEWS = ['above', 'side'];
export const flameViewOf = (v) => (v === 'side' ? 'side' : 'above');

// How far a fire seen from above reaches from its middle (pure, px): by its flame's height unit and its kind. A torch or
// lantern a small burning knot, a brazier or a pot a bowl of flame, a bonfire a wide one. `hole` (0-1 of that): a pot
// covers the middle of its fire, so only a ring of flame licks out round it.
export function topFire(kind = 'torch', unit = 20) {
  const k = { torch: 0.9, lantern: 0.6, brazier: 1.9, pot: 2, bonfire: 2.3 }[kind] ?? 0.55;
  return { radius: Math.max(2, unit * k), hole: kind === 'pot' ? 0.4 : 0 };
}

// How fast a fire seen from above burns (pure): its clock's rate against real time, by its light's animation speed
// (Foundry's 1-10, 5 by default). At the default a campfire turns over slowly (it read as too quick at full rate, a
// flame flaring every quarter second); the light's Speed slider makes it calmer or livelier, up to twice the default.
export const TOP_PACE = 0.5;
export function topPace(speed) {
  const s = Number(speed);
  return TOP_PACE * (Number.isFinite(s) && s > 0 ? Math.min(10, s) : 5) / 5;
}

// A fire seen from straight above, as photographs of one from above show it: a dense mass of fine curling flame, ragged
// and wispy at its edge, with dark gaps between the licks, hot yellow-white where the fuel is, orange through most of
// it, deep red at the fringe; coals glowing round its foot and a warm light on the ground. The licks stream outward from
// the heart as they rise. In the wind it leans over its fuel without leaving it (drawn out downwind, pressed short on
// the side the wind comes from) and its smoke and sparks blow away downwind; in still air the smoke is a thin haze over
// it and the sparks drift out a little. A pot over it covers a round gap that stays put in the wind. Sparks are a fixed
// size whatever the fire's (`uSpark`). Designed against reference photographs (Roi, 2026-11-30; mock:
// tools/fx-gallery/campfire-topdown-mock.html). vUv runs 0-1 over a quad TOP_SPAN times the fire's radius across, room
// for its smoke.
export const TOP_SPAN = 6;
const TOP_FRAG = `
precision highp float;
varying vec2 vUv;
uniform float uTime;
uniform float uSeed;
uniform vec2 uWind;
uniform float uAlpha;
uniform float uHole;
uniform float uSpark;
uniform vec3 uTint;
uniform float uTinted;
uniform float uDetail;
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), u.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; } return v; }
// Ridged noise: thin bright lines where the noise crosses its middle, the way flame breaks into filaments.
float ridge(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { float n = noise(p); v += a * (1.0 - abs(n * 2.0 - 1.0)); p = p * 2.07 + vec2(3.1, 7.7); a *= 0.5; } return v; }
// A coloured light's fire: the same heat, in its colour, still pale at the hottest heart.
vec3 inTint(vec3 c) {
  if (uTinted < 0.5) return c;
  float lum = dot(c, vec3(0.299, 0.587, 0.114));
  return mix(uTint * min(1.5, 0.35 + lum * 1.6), mix(uTint, vec3(1.0), 0.75), smoothstep(0.62, 0.95, lum));
}
void main() {
  vec2 p = (vUv - 0.5) * ${TOP_SPAN.toFixed(1)};   // 1.0 is the fire's radius
  float t = uTime + uSeed * 13.0;
  float r0 = length(p);
  float wk = min(1.0, length(uWind));
  vec2 wn = wk > 0.001 ? uWind / wk : vec2(1.0, 0.0), wp = vec2(-wn.y, wn.x);
  vec2 q = p - uWind * 0.15 * smoothstep(1.1, 0.0, r0);
  vec4 col = vec4(0.0);
  // The warm light it throws on the ground round it, breathing.
  float glow = exp(-r0 * r0 * 1.3) * 0.30 * (0.9 + 0.06 * sin(t * 4.1) + 0.04 * sin(t * 9.7));
  col.rgb += inTint(vec3(1.0, 0.5, 0.15)) * glow; col.a += glow * 0.55;
  // A few embers glowing round the foot of the flame.
  float e = noise(p * 9.0 * uDetail + 3.1 + uSeed);
  float coal = smoothstep(0.62, 0.8, e) * smoothstep(1.0, 0.6, r0) * smoothstep(0.3, 0.55, r0) * (0.6 + 0.4 * sin(t * 1.7 + e * 20.0));
  col.rgb += inTint(vec3(0.9, 0.25, 0.05)) * coal * 0.7; col.a += coal * 0.5;
  // The flame, blown over in the wind.
  float al = dot(q, wn), ac = dot(q, wp);
  float alS = al > 0.0 ? al / (1.0 + wk) : al * (1.0 + 0.45 * wk);
  vec2 qs = wn * alS + wp * ac * (1.0 + 0.3 * wk);
  float r = length(qs); vec2 dir = qs / max(r, 0.001);
  vec2 pw = (qs - wn * t * 0.4 * wk) * uDetail + uSeed;   // a big flame: more licks, not fatter ones (flameDetail)
  vec2 warp = 0.9 * vec2(fbm(pw * 2.0 + vec2(0.0, -t * 0.9)), fbm(pw * 2.0 + vec2(4.3, -t * 0.8))) - 0.45;
  // The pattern grows out from the middle: two copies half a cycle apart crossfading, so it never jumps.
  float ph = fract(t * 0.22), ph2 = fract(ph + 0.5);
  float f1 = ridge(pw * 3.2 * pow(0.55, ph) + warp + vec2(1.7, 4.2) * floor(t * 0.22));
  float f2 = ridge(pw * 3.2 * pow(0.55, ph2) + warp + vec2(5.3, 2.9) * floor(t * 0.22 + 0.5));
  float f = pow(mix(f1, f2, abs(ph * 2.0 - 1.0)), 2.4) * 2.1;
  float edge = 0.85 + 0.5 * (fbm(dir * 2.3 + vec2(t * 0.35, -t * 0.25)) - 0.5);
  float m = smoothstep(edge, edge * 0.3, r);
  float pot = uHole > 0.0 ? smoothstep(uHole - 0.01, uHole + 0.08, r0) : 1.0;
  if (uHole > 0.0) m = max(m, smoothstep(uHole + 0.55, uHole + 0.1, r0) * 0.9);
  float I = (f * m * 1.25 + 0.3 * m * m + (uHole > 0.0 ? 0.25 * m : 0.0)) * pot;
  float fa = smoothstep(0.12, 0.55, I);
  vec3 fc = mix(vec3(0.45, 0.05, 0.01), vec3(0.92, 0.28, 0.03), smoothstep(0.12, 0.4, I));
  fc = mix(fc, vec3(1.0, 0.58, 0.1), smoothstep(0.4, 0.75, I));
  fc = mix(fc, vec3(1.0, 0.86, 0.38), smoothstep(0.75, 1.05, I));
  fc = mix(fc, vec3(1.0, 0.97, 0.82), smoothstep(1.05, 1.4, I));
  fc = inTint(fc);
  col.rgb = fc * fa + col.rgb * (1.0 - fa); col.a = fa + col.a * (1.0 - fa);
  // Smoke: a thin haze over it in still air, a widening billowing trail away downwind when it blows.
  float al2 = dot(p, wn), ac2 = dot(p, wp);
  float width = 0.35 + 0.4 * max(al2, 0.0);
  float billow = fbm(vec2(al2 * 1.6 - t * (0.3 + 0.45 * wk), ac2 * 2.2 + t * 0.15) + uSeed);
  float trail = exp(-pow(ac2 / width, 2.0)) * smoothstep(0.35, 1.05, al2) * exp(-max(al2, 0.0) * 0.35) * wk;
  float haze = exp(-r0 * r0 * 1.4) * (1.0 - wk) * 0.35;
  float smoke = min(1.0, (trail + haze) * (0.35 + smoothstep(0.25, 0.7, billow)) * 1.1) * 0.7;
  smoke *= smoothstep(${(TOP_SPAN / 2).toFixed(1)}, ${(TOP_SPAN / 2 - 0.8).toFixed(1)}, max(abs(p.x), abs(p.y)));   // gone before the quad's edge
  vec3 sc = mix(vec3(0.4, 0.38, 0.37), vec3(0.55, 0.53, 0.52), billow);
  col.rgb = sc * smoke + col.rgb * (1.0 - smoke); col.a = smoke + col.a * (1.0 - smoke);
  // Sparks: carried downwind and spreading a little; in still air only drifting out a short way as they rise.
  for (int i = 0; i < 14; i++) {
    float fi = float(i), cyc = t * (0.3 + 0.15 * h21(vec2(fi, 1.1))) + h21(vec2(fi, 3.7));
    float life = fract(cyc), gen = floor(cyc);
    // From the flame: anywhere over a fire's middle, or out in the ring of flame round a pot (never off the pot's lid).
    float fa0 = h21(vec2(fi, gen)) * 6.2832;
    vec2 from = uHole > 0.0 ? vec2(cos(fa0), sin(fa0)) * (uHole + 0.08 + 0.25 * h21(vec2(gen, fi))) : (vec2(h21(vec2(fi, gen)), h21(vec2(gen, fi))) - 0.5) * 0.5;
    float sa = h21(vec2(fi + 9.1, gen)) * 6.2832;
    vec2 sp = from + wn * life * 1.6 * wk + wp * (h21(vec2(fi, gen + 5.0)) - 0.5) * life * 0.6 * wk + vec2(cos(sa), sin(sa)) * life * 0.35 * (1.0 - wk);
    sp += 0.03 * vec2(sin(t * 4.0 + fi * 3.0), cos(t * 3.3 + fi * 2.0));
    float d = length(p - sp), size = uSpark * (1.0 - life * 0.5);
    float sk = smoothstep(size, size * 0.2, d) * (1.0 - life * 0.7) * step(0.05, life);
    col.rgb += inTint(mix(vec3(1.0, 0.85, 0.45), vec3(1.0, 0.35, 0.08), life)) * sk; col.a += sk;
  }
  col.a = clamp(col.a, 0.0, 1.0) * uAlpha;
  gl_FragColor = vec4(min(col.rgb, vec3(1.0)) * uAlpha, col.a);
}`;
const TOP_VERT = `
precision highp float;
attribute vec2 aVertexPosition;
attribute vec2 aUvs;
uniform mat3 translationMatrix;
uniform mat3 projectionMatrix;
varying vec2 vUv;
void main() {
  vUv = aUvs;
  gl_Position = vec4((projectionMatrix * translationMatrix * vec3(aVertexPosition, 1.0)).xy, 0.0, 1.0);
}`;

// A fire seen from above, its own mesh centred on (0, 0); null where shaders are unavailable. Uniforms `uTime`, `uWind`
// ([x, y], each -1..1, canvas axes), `uSpark` (a spark's radius, in the fire's radii), `uAlpha` (colour: tintFlame).
export function topFlameMesh(PIXI, kind, unit, seed = 0, detail = 1) {
  if (typeof PIXI?.Mesh !== 'function' || typeof PIXI?.Shader?.from !== 'function') return null;
  try {
    const { radius, hole } = topFire(kind, unit), s = radius * TOP_SPAN / 2;
    const shader = PIXI.Shader.from(TOP_VERT, TOP_FRAG, { uTime: 0, uSeed: seed, uWind: new Float32Array(2), uAlpha: 1, uHole: hole, uSpark: 0.05, uTint: [1, 1, 1], uTinted: 0, uDetail: Math.max(1, Number(detail) || 1) });
    const geometry = new PIXI.Geometry()
      .addAttribute('aVertexPosition', [-s, -s, s, -s, s, s, -s, s], 2)
      .addAttribute('aUvs', [0, 0, 1, 0, 1, 1, 0, 1], 2)
      .addIndex([0, 1, 2, 0, 2, 3]);
    return { shader, mesh: new PIXI.Mesh(geometry, shader), radius };
  } catch { return null; }
}

// One soft round glow (white at its middle, fading to nothing at its edge), drawn once and shared by each user: a
// flame's halo and heart are this, tinted, sized and faded each frame. (Redrawing them as shapes every frame for every
// fire light made the garbage that stalled the canvas.)
export const fireGlowTexture = (PIXI) => {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  // Even steps of alpha, as the stacked circles gave: densest at the middle, nothing at the rim.
  grad.addColorStop(0, 'rgba(255,255,255,1)'); grad.addColorStop(0.45, 'rgba(255,255,255,0.55)'); grad.addColorStop(0.8, 'rgba(255,255,255,0.15)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
  return PIXI.Texture.from(c);
};

// A fire's halo and heart (pure): `unit` its flame's height unit, `spread` how far its bed reaches from the middle (0 for
// one tongue), `tall` its tongues' mean flicker height, `heat` 0-1 how strongly it burns (a fire dying down fades them).
// halo: a faint warm glow round it, `y` above the root, `size` across; heart: a soft glow at the root, `w` by `h`.
export const fireGlow = ({ unit, spread = 0, tall = 1, heat = 1 }) => {
  const r = (unit + spread) * (0.9 + 0.1 * (tall - 1));
  return {
    halo: { y: -r * 0.3, size: r * 2, alpha: 0.16 * heat },
    heart: { w: (unit * 0.2 + spread * 0.6) * 2, h: (unit * 0.08 + spread * 0.3) * 2, alpha: Math.min(1, (0.07 + 0.03 * (tall - 1)) * 5) * heat },
  };
};

// One tongue's frame at `t` seconds: its flicker (held-torch.mjs) sizes it and sways it with `lean` (-1..1); `alpha` and
// `size` (0-1) let a fire catch and die down. Returns its height factor (about 1).
export const burnTongue = (tongue, t, lean = 0, { alpha = 1, size = 1 } = {}) => {
  const k = flicker(tongue.key, t), u = tongue.shader.uniforms;
  u.uTime = t; u.uLean = (lean + k.sway) * 2.5; u.uAlpha = alpha;
  tongue.mesh.scale.set(k.width * size, k.height * size);
  return k.height;
};

/** The layer: sync([{ key, x, y, unit, color, kind, grid, visible, view, scale }]) (`scale` its Flame size: flameScaleOf) keeps one fire a light (`view` 'above', the default, or 'side': flameViewOf); look(lean(key) -> -1..1) leans them; tick(t); clear(). */
export function createLightFlames({ PIXI, root }) {
  const flames = new Map();
  let glowTex = null;
  const glow = () => (glowTex && !glowTex.baseTexture?.destroyed ? glowTex : (glowTex = fireGlowTexture(PIXI)));
  const glowSprite = () => { const s = new PIXI.Sprite(glow()); s.anchor.set(0.5); s.eventMode = 'none'; return s; };
  const drop = (f) => { try { f.box.destroy({ children: true }); } catch { /* gone */ } };
  return {
    sync(list = []) {
      const want = new Set();
      for (const spec of list) {
        want.add(spec.key);
        const kind = spec.kind ?? 'torch', view = flameViewOf(spec.view);
        let f = flames.get(spec.key);
        if (f && (f.unit !== spec.unit || f.kind !== kind || f.view !== view || (f.scale ?? 1) !== (spec.scale ?? 1))) { drop(f); flames.delete(spec.key); f = null; }
        if (!f && view === 'above') {
          const made = topFlameMesh(PIXI, kind, spec.unit, (flames.size * 7.31) % 97, flameDetail(spec.scale));
          if (!made) continue;
          const box = new PIXI.Container(), halo = glowSprite();
          box.eventMode = 'none'; box.addChild(halo, made.mesh);
          root().addChild(box);
          f = { box, halo, top: made, key: spec.key, unit: spec.unit, scale: spec.scale ?? 1, kind, view, lean: 0, wind: { x: 0, y: 0 }, grid: spec.grid ?? spec.unit * 4 };
          flames.set(spec.key, f);
        }
        if (!f) {
          const box = new PIXI.Container(), halo = glowSprite(), heart = glowSprite(), tongues = [];
          box.eventMode = 'none'; box.addChild(halo, heart);
          fireTongues(kind, spec.grid ?? spec.unit * 4).forEach((t, i) => {
            const made = flameMesh(PIXI, Math.max(2, Math.round(spec.unit * t.scale)), (flames.size * 7.31 + i * 13.7) % 97);
            if (!made) return;
            made.mesh.position.set(t.x, t.y); box.addChild(made.mesh); tongues.push({ ...made, key: i ? `${spec.key}:${i}` : spec.key });
          });
          if (!tongues.length) { box.destroy({ children: true }); continue; }
          root().addChild(box);
          f = { box, halo, heart, tongues, unit: spec.unit, scale: spec.scale ?? 1, kind, view, spread: kind === 'torch' ? 0 : Math.max(...fireTongues(kind, spec.grid ?? spec.unit * 4).map((t) => Math.hypot(t.x, t.y))), lean: 0 };
          flames.set(spec.key, f);
        }
        f.speed = spec.speed;
        f.box.position.set(spec.x, spec.y);
        f.box.visible = spec.visible !== false;
        f.tint = flameTint(spec.color);
        if (f.top) tintFlame(f.top.shader, f.tint);
        else for (const t of f.tongues) tintFlame(t.shader, f.tint);
      }
      for (const [key, f] of flames) if (!want.has(key)) { drop(f); flames.delete(key); }
    },
    // `lean(key)`: -1..1 across the map (a side-on flame leans only that way), or { x, y } the way the air moves there,
    // each -1..1 (a fire seen from above is blown that way; a number is taken as across the map).
    look(lean = () => 0) {
      for (const [key, f] of flames) {
        const v = lean(key), x = typeof v === 'object' && v ? Number(v.x) || 0 : Number(v) || 0, y = typeof v === 'object' && v ? Number(v.y) || 0 : 0;
        f.aim = x; f.aimWind = { x, y };
      }
    },
    tick(t) {
      for (const [, f] of flames) {
        if (!f.box.visible) continue;
        try {
          f.lean += ((f.aim ?? 0) - f.lean) * 0.08;
          if (f.top) {
            // From above: one fire, breathing a little, blown the way the air moves; its halo the warm light on the
            // ground round it. Its sparks a fixed size, whatever the fire's.
            // Its own clock, run at the light's animation speed (topPace): a campfire burns slowly unless its light
            // says faster.
            const dt = f.at === undefined ? 0 : Math.max(0, Math.min(0.25, t - f.at)); f.at = t;
            f.clock = (f.clock ?? 0) + dt * topPace(f.speed);
            const k = flicker(f.key, f.clock), u = f.top.shader.uniforms, r = f.top.radius, aim = f.aimWind ?? { x: 0, y: 0 };
            f.wind.x += (aim.x - f.wind.x) * 0.05; f.wind.y += (aim.y - f.wind.y) * 0.05;
            u.uTime = f.clock; u.uWind[0] = f.wind.x; u.uWind[1] = f.wind.y; u.uSpark = (f.grid * 0.032) / r;
            f.top.mesh.scale.set(0.96 + 0.04 * k.width);
            f.halo.tint = f.tint ? f.tint.hex : 0xff8a30; f.halo.position.set(0, 0); f.halo.width = f.halo.height = r * 3.4; f.halo.alpha = 0.18 * (0.9 + 0.1 * k.height);
            continue;
          }
          let tall = 0;
          for (const tongue of f.tongues) tall += burnTongue(tongue, t, f.lean) / f.tongues.length;
          // The heart where it burns (a bed of coals under a brazier's), and a faint warm halo round it.
          const { halo, heart } = fireGlow({ unit: f.unit, spread: f.spread, tall });
          f.halo.tint = f.tint ? f.tint.hex : 0xff8a30; f.halo.position.set(0, halo.y); f.halo.width = f.halo.height = halo.size; f.halo.alpha = halo.alpha;
          // The heart: a soft warm glow at the flame's root, fading out to nothing (no rim: a solid one read as a coin).
          f.heart.tint = f.tint ? f.tint.hex : 0xff5a10; f.heart.width = heart.w; f.heart.height = heart.h; f.heart.alpha = heart.alpha;
        } catch { /* mid-teardown: the next sync drops it */ }
      }
    },
    clear() { for (const f of flames.values()) drop(f); flames.clear(); },
    get count() { return flames.size; },
  };
}
