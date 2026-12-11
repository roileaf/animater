// Animater's light looks: 27 animations in Foundry's own list (Light configuration → Animation Type), beside the electric
// ones (electric-looks.mjs). Walls, sight, colour, reach, Speed, Intensity and the way it faces are Foundry's; what is drawn
// is ours (light-look-shaders.mjs), and eleven of them can answer creatures (light-reactions.mjs). Mocks approved by Roi,
// 2026-12-11. A look lights the map and the air itself, in the light's colour layer, so it costs one shader, not two.

import { LOOK_HEADER, LOOK_BODIES } from './light-look-shaders.mjs';
import { REACTIVE, CREATURES, think, walkOf } from './light-reactions.mjs';

export const FANTASY = 'Animater: fantasy', SCIFI = 'Animater: sci-fi and modern';
const f = (look, label, color) => ({ look, label, color, group: FANTASY }), m = (look, label, color) => ({ look, label, color, group: SCIFI });
// `color`: what it shines in when the light is given none.
export const LIGHT_LOOKS = Object.freeze({
  animaterTorches: f('torches', 'Torch walk', 0x3f8cff),
  animaterCandles: f('candles', 'Candle cluster', 0xffb060),
  animaterRune: f('rune', 'Rune circle', 0x58b8ff),
  animaterHoly: f('holy', 'Holy light', 0xffd880),
  animaterPortal: f('portal', 'Portal', 0x8a5cff),
  animaterWitch: f('witch', 'Witchlight', 0xb048ff),
  animaterWisp: f('ghost', "Will-o'-wisp", 0x7affd0),
  animaterFairy: f('fairy', 'Fairy lights', 0xb8ff8a),
  animaterEyes: f('eyes', 'Watching eyes', 0xffcf3a),
  animaterHeart: f('heart', 'Heartbeat', 0xff3040),
  animaterStars: f('stars', 'Star map', 0xb8ccff),
  animaterPrism: f('prism', 'Prism', 0xffffff),
  animaterVeils: f('veils', 'Veils of light', 0x40ffb0),
  animaterWater: f('water', 'Water light', 0x7fd8ff),
  animaterGleam: f('gleam', 'Treasure gleam', 0xffd060),
  animaterMist: f('mist', 'Rolling mist', 0xb8c8d8),
  animaterScanner: m('scanner', 'Scanner', 0x38ffa8),
  animaterRadar: m('radar', 'Radar', 0x4dff9a),
  animaterDome: m('dome', 'Force dome', 0x48c0ff),
  animaterCoil: m('coil', 'Storm coil', 0x7aa8ff),
  animaterReactor: m('reactor', 'Reactor', 0x4ab8ff),
  animaterCircuit: m('circuit', 'Circuit floor', 0x35d6ff),
  animaterBeacon: m('beacon', 'Beacon', 0xff3018),
  animaterRunway: m('runway', 'Runway lights', 0xffb347),
  animaterPatrol: m('patrol', 'Patrol lights', 0xff2a2a),
  animaterWeld: m('weld', 'Welding', 0xa8d0ff),
  animaterBall: m('ball', 'Mirror ball', 0xffe0f0),
});
export const lightLookOf = (type) => (Object.hasOwn(LIGHT_LOOKS, type ?? '') ? LIGHT_LOOKS[type].look : null);
export const reactsLight = (type) => REACTIVE.includes(lightLookOf(type));
export const walksLight = (type) => ['torches', 'runway'].includes(lightLookOf(type));

// Look pixels to a square: the size the looks were drawn at.
export const SQUARE = 62;
// The way a light faces (pure), as Foundry's angled lights do: unturned, down the map.
export const facing = (rotation = 0) => { const a = ((Number(rotation) || 0) * Math.PI) / 180; return [-Math.sin(a), Math.cos(a)]; };
// A colour as the looks take it (pure): a little deeper than the picker shows it, or light of it reads pale.
export const deepen = (hex) => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255].map((v) => (v / 255) ** 1.35);
const ALARM = [1, 0.07, 0.03];

const rest = () => ({ R: 250, T: 60, K: 1, lkPower: 1, uDir: [0, 1], lkPlace: [0, 0], C: [1, 1, 1], B: new Float32Array(CREATURES * 3), A: [-99, 0, 0, 0], W: [5, SQUARE * 1.25, 1, 0] });

const shadersFor = (shaders, entry) => ({
  // All of the light is in its colour layer: here it only leaves the dark as it was.
  illuminationShader: class LookIlluminationShader extends shaders.AdaptiveIlluminationShader {
    static _createFragmentShader() {
      return `${this.SHADER_HEADER}${this.PERCEIVED_BRIGHTNESS}
    void main() {
      ${this.FRAGMENT_BEGIN}
      depth = 0.0;
      ${this.FRAGMENT_END}
    }`;
    }
  },
  colorationShader: class LookColorationShader extends shaders.AdaptiveColorationShader {
    // On a graphics card that has never drawn this look, not until its shader is built in the background: the first light
    // of its kind comes a moment late instead of freezing the map.
    get isRequired() { return super.isRequired !== false && asks.drawable(this.program); }
    static forceDefaultColor = true;   // drawn though the light has no colour: it has one of its own
    static _createFragmentShader() {
      return `${this.SHADER_HEADER}${this.PERCEIVED_BRIGHTNESS}${LOOK_HEADER}${LOOK_BODIES[entry.look]}
    void main() {
      ${this.FRAGMENT_BEGIN}
      vec2 lkQ = (vUvs * 2.0 - 1.0) * R;
      float lkD = length(lkQ);
      if ( depth <= 0.0 || lkD >= R || lkPower <= 0.0 ) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
      vec3 onMap = vec3(0.0), inAir = vec3(0.0);
      look(lkQ, lkQ + lkPlace, lkD, onMap, inAir);
      vec3 under = texture2D(primaryTexture, vSamplerUvs).rgb;
      finalColor = (under * 3.2 * (1.0 - exp(-max(onMap, 0.0) * 0.75)) + max(inAir, 0.0)) * smoothstep(R, R * 0.96, lkD) * lkPower;
      ${this.ADJUSTMENTS}
      ${this.FRAGMENT_END}
    }`;
    }
    static get defaultUniforms() { return { ...super.defaultUniforms, ...rest() }; }
  },
});

// What the looks ask of the table: steady() (this screen wants no flashing), grid() px, scaleOf(source) (how big its details
// are), drawable(program) (its shader can be drawn without holding the frame), refresh() (draw the lights again), flagsOf(source), heeds(source) → { to, told, near: [{ id, x, y }] in map px, nearest first }.
const asks = { steady: () => false, drawable: () => true, refresh: () => {}, grid: () => 100, scaleOf: () => 1, flagsOf: () => ({}), heeds: () => ({ to: '', told: null, near: [] }) };
const memories = new WeakMap();
export const forgetLook = (source) => memories.delete(source);

// How bright a look is this moment, for the shadows creatures throw in it (pure).
export function lookLevel(look, { T = 0, power = 1, A = [] } = {}) {
  if (look === 'weld') { const u = ((T / 8) % 1) * 8; return power * (u < 0.2 || u > 5.2 ? 0 : Math.min(1, (u - 0.2) / 0.4, (5.2 - u) / 0.3)); }
  if (look === 'torches') return power * Math.max(0, Math.min(1, A[0] / 3));
  if (look === 'rune') return power * (A[0] < -50 ? 1 : Math.max(0, Math.min(1, A[0] / 5)));
  return power;
}

/** One light's look a moment on: its clock, its memory, its shader. `t` seconds. */
export function stepLook(source, entry, t, { speed = 5, intensity = 5, calm = false } = {}) {
  let s = memories.get(source); if (!s || s.look !== entry.look) memories.set(source, (s = { look: entry.look, T: 60 + ((Number(source.animation?.seed) || 0) % 600), at: t, mind: {} }));
  const real = Math.min(0.1, Math.max(0.001, t - s.at)), d = source.data; s.at = t;
  const S = SQUARE / (asks.grid() * asks.scaleOf(source)), R = Math.max(1, d.radius * S), flags = asks.flagsOf(source) ?? {}, dir = facing(d.rotation), walk = walkOf(flags), half = (walk.width / 2) * SQUARE / asks.scaleOf(source);
  const heed = asks.heeds(source), near = heed.near.map((n) => ({ id: n.id, x: (n.x - d.x) * S, y: (n.y - d.y) * S }));
  const out = think(entry.look, { s: s.mind, near, dt: real, R, T: s.T, dir, walk: { ...walk, half }, to: heed.to, told: heed.told });
  // Foundry's Speed at 0 stands it still; with flashing turned off on this screen it goes at a quarter of its pace.
  s.T += real * out.rate * Math.max(0, Number(speed) || 0) / 5 * (calm ? 0.25 : 1);
  source.animation.look = { level: lookLevel(entry.look, { T: s.T, power: out.power, A: out.A }) };
  const shader = source.layers?.coloration?.shader, u = shader?.uniforms;
  if (shader && source.layers.coloration.active === false && s.woke !== shader && shader.isRequired) { s.woke = shader; asks.refresh(); }
  if (!u?.uDir) return out;
  u.R = R; u.T = s.T; u.K = (Number(intensity) || 5) / 5; u.uDir[0] = dir[0]; u.uDir[1] = dir[1];
  // Foundry's colour intensity and luminosity, at their defaults as it was drawn.
  u.lkPower = out.power * Math.min(2, (Number(d.alpha ?? 0.5)) * 2) * Math.max(0, 0.5 + Number(d.luminosity ?? 0.5));
  u.lkPlace[0] = (d.x * S) % 900; u.lkPlace[1] = (d.y * S) % 900;
  const hex = d.color === null || d.color === undefined ? entry.color : Number(d.color);
  if (s.hex !== hex) { s.hex = hex; s.rgb = deepen(Number.isFinite(hex) ? hex : entry.color); }
  for (let i = 0; i < 3; i++) u.C[i] = s.rgb[i] + (ALARM[i] - s.rgb[i]) * out.alarm;
  for (let i = 0; i < 4; i++) u.A[i] = out.A[i];
  out.slots.forEach((c, i) => { u.B[i * 3] = c.x; u.B[i * 3 + 1] = c.y; u.B[i * 3 + 2] = c.z; });
  u.W[0] = walk.rows; u.W[1] = half; u.W[2] = walk.ring ? 1 : 0;
  return out;
}
// A light's look where Foundry animates no lights: at rest, but still heeding who is near.
export const stillLook = (source, t = performance.now() / 1000) => { const entry = LIGHT_LOOKS[source?.data?.animation?.type]; return entry ? stepLook(source, entry, t, { speed: 0, intensity: source.data.animation.intensity }) : null; };

/** The looks in Foundry's list: installLightLooks({ list: CONFIG.Canvas.lightAnimations, shaders: foundry.canvas.rendering.shaders, now() ms, steady(), grid(), scaleOf(source), flagsOf(source), heeds(source) }). */
export function installLightLooks({ list, shaders, now = () => performance.now(), ...rest }) {
  Object.assign(asks, rest);
  for (const [type, entry] of Object.entries(LIGHT_LOOKS)) {
    list[type] = {
      label: entry.label, group: entry.group, ...shadersFor(shaders, entry),
      animation(_dt, { speed = 5, intensity = 5 } = {}) { stepLook(this, entry, now() / 1000, { speed, intensity, calm: asks.steady() }); },
    };
  }
}
