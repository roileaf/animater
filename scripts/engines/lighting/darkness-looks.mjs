// Animater's darkness looks: eight animations in Foundry's own list for a light turned into darkness (Light configuration →
// Animation Type, with Darkness ticked), beside Foundry's four. Walls, sight, colour, reach, Speed and Intensity are
// Foundry's; what is drawn is ours (darkness-look-shaders.mjs). Mock approved by Roi, 2026-12-12.
// A darkness light darkens the map before the lighting falls on it: each look says how dark each spot is, and may glow.

import { LOOK_HEADER } from './light-look-shaders.mjs';
import { DARK_HEADER, DARK_BODIES } from './darkness-look-shaders.mjs';
import { FANTASY, SCIFI, SQUARE, facing, deepen } from './light-looks.mjs';

const f = (look, label, color) => ({ look, label, color, group: FANTASY }), m = (look, label, color) => ({ look, label, color, group: SCIFI });
// `color`: what it is tinted when the light is given none.
export const DARK_LOOKS = Object.freeze({
  animaterTendrils: f('tendrils', 'Shadow tendrils', 0x2a1640),
  animaterEclipse: f('eclipse', 'Eclipse', 0xff9a3c),
  animaterRot: f('rot', 'Creeping rot', 0x7ac13a),
  animaterRift: f('rift', 'Void rift', 0xb48cff),
  animaterInk: f('ink', 'Ink in water', 0x14203a),
  animaterDarkEyes: f('darkEyes', 'Eyes in the dark', 0xffcf3a),
  animaterSwarm: f('swarm', 'Shadow swarm', 0x3a2a4a),
  animaterBlackout: m('blackout', 'Blackout', 0x101418),
});
export const darkLookOf = (type) => (Object.hasOwn(DARK_LOOKS, type ?? '') ? DARK_LOOKS[type].look : null);

const rest = () => ({ R: 250, T: 60, K: 1, lkPower: 1, uDir: [0, 1], lkPlace: [0, 0], C: [0.1, 0.05, 0.2] });

// What the looks ask of the table: steady() (this screen wants no flashing), grid() px, drawable(program).
const asks = { steady: () => false, drawable: () => true, grid: () => 100 };

// The shader of one look: the map as dark as the scene is round it (Foundry leaves the ground inside a darkness unlit by
// the scene's own darkness: its shader says how it looks), darker by `k`, a little of the colour in its half-dark, and its
// glow. `vUvs` spans the reach and Foundry's padding round it; `borderDistance` is where the reach ends.
export const darkFragment = (head, begin, end, look) => `${head}${LOOK_HEADER}${DARK_HEADER}${DARK_BODIES[look]}
    void main() {
      ${begin}
      vec2 lkQ = (vUvs * 2.0 - 1.0) * R / max(borderDistance, 0.001);
      float lkD = length(lkQ), lkK = 0.0;
      vec3 lkG = vec3(0.0);
      if ( lkD < R && lkPower > 0.0 ) look(lkQ, lkQ + lkPlace, lkD, lkK, lkG);
      lkK = (1.0 - pow(1.0 - clamp(lkK, 0.0, 1.0), K)) * min(lkPower, 1.0);
      finalColor = finalColor * mix(ambientDaylight, ambientDarkness, darknessLevel) * (1.0 - lkK) + C * 0.28 * lkK * (1.0 - lkK) + max(lkG, 0.0) * lkPower;
      ${end}
    }`;

const shaderFor = (shaders, entry) => class LookDarknessShader extends shaders.AdaptiveDarknessShader {
  // On a graphics card that has never drawn this look, not until its shader is built in the background.
  get isRequired() { return super.isRequired !== false && asks.drawable(this.program); }
  static _createFragmentShader() { return darkFragment(`${this.SHADER_HEADER}${this.PERCEIVED_BRIGHTNESS}`, this.FRAGMENT_BEGIN, this.FRAGMENT_END, entry.look); }
  static get defaultUniforms() { return { ...super.defaultUniforms, ...rest() }; }
};

const clocks = new WeakMap();
/** One darkness's look a moment on: its clock and its shader's uniforms. `t` seconds. */
export function stepDark(source, entry, t, { speed = 5, intensity = 5, calm = false } = {}) {
  let s = clocks.get(source); if (!s) clocks.set(source, (s = { T: 60 + ((Number(source.animation?.seed) || 0) % 600), at: t }));
  const real = Math.min(0.1, Math.max(0.001, t - s.at)), d = source.data; s.at = t;
  s.T += real * Math.max(0, Number(speed) || 0) / 5 * (calm ? 0.25 : 1);
  const u = source.layers?.darkness?.shader?.uniforms; if (!u?.uDir) return s.T;
  const S = SQUARE / asks.grid(), dir = facing(d.rotation);
  u.R = Math.max(1, d.radius * S); u.T = s.T; u.K = (Number(intensity) || 5) / 5; u.uDir[0] = dir[0]; u.uDir[1] = dir[1];
  u.lkPower = Math.min(2, Number(d.alpha ?? 0.5) * 2);
  u.lkPlace[0] = (d.x * S) % 900; u.lkPlace[1] = (d.y * S) % 900;
  const hex = d.color === null || d.color === undefined ? entry.color : Number(d.color);
  if (s.hex !== hex) { s.hex = hex; s.rgb = deepen(Number.isFinite(hex) ? hex : entry.color); }
  for (let i = 0; i < 3; i++) u.C[i] = s.rgb[i];
  return s.T;
}

/** The looks in Foundry's darkness list: installDarkLooks({ list: CONFIG.Canvas.darknessAnimations, shaders, now() ms, steady(), grid(), drawable(program) }). */
export function installDarkLooks({ list, shaders, now = () => performance.now(), ...rest }) {
  Object.assign(asks, rest);
  for (const [type, entry] of Object.entries(DARK_LOOKS)) {
    list[type] = {
      label: entry.label, group: entry.group, darknessShader: shaderFor(shaders, entry),
      animation(_dt, { speed = 5, intensity = 5 } = {}) { stepDark(this, entry, now() / 1000, { speed, intensity, calm: asks.steady() }); },
    };
  }
}
