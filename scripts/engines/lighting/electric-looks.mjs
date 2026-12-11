// Looks for electric lights (Light configuration → Animation Type → Animater): a failing tube, an alarm strobe, a neon
// sign and a sparking lamp. Each is an entry in Foundry's own list of light animations, so walls, sight, colour, Speed and
// Intensity are Foundry's; only how bright each piece of the lamp is, moment to moment, and the shape of its light are
// ours. What is drawn over the light (the tube, the sign, the sparks) is in motion/electric-lamps.mjs. Designed on
// tools/fx-gallery/electric-lights-mock.html (Roi, 2026-12-11). A light with one of these is never a fire (fire-haze.mjs).

export const ELECTRIC_LOOKS = Object.freeze({
  animaterTube: { look: 'tube', label: 'Failing tube', shape: 1, length: 0.95 },
  animaterStrobe: { look: 'strobe', label: 'Alarm strobe', shape: 0, length: 0 },
  animaterNeon: { look: 'neon', label: 'Neon sign', shape: 2, length: 1.1 },
  animaterSparking: { look: 'sparking', label: 'Sparking lamp', shape: 0, length: 0 },
});
// The look of a light's animation type ('tube', 'strobe', 'neon', 'sparking'), or null.
export const electricLookOf = (type) => (Object.hasOwn(ELECTRIC_LOOKS, type ?? '') ? ELECTRIC_LOOKS[type].look : null);

// A tube or a sign is six pieces along its length, each with its own brightness.
export const PIECES = 6;

// A number 0-1 from two whole numbers (pure, always the same for the same two), and a smooth wander between them.
export const chance = (a, b = 0) => {
  let h = Math.imul((a | 0) + 374761393, 668265263) ^ Math.imul((b | 0) + 1274126177, 2246822519);
  h = Math.imul(h ^ (h >>> 15), 2246822519); h = Math.imul(h ^ (h >>> 13), 3266489917);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const wander = (t, salt = 0) => { const i = Math.floor(t), f = t - i, u = f * f * (3 - 2 * f); return chance(i, salt) * (1 - u) + chance(i + 1, salt) * u; };

// The burst a sparking lamp is in (pure): its number, how long ago it began (s), whether it spits a second time.
export const TWIN_AT = 0.42;
export function burstAt(t, s = 1) {
  const D = Math.max(1.5, 2.7 / s), begins = (n) => n * D + chance(n, 6) * D * 0.45;
  let n = Math.floor(t / D);
  if (t < begins(n)) n--;
  return { n, age: t - begins(n), twin: chance(n, 7) < 0.45 };
}

// Each look this moment (pure): fills `out.levels` (PIECES of them, 0 dark to about 1). `t` seconds, `s` speed and `k`
// intensity (1 at Foundry's 5), `calm` no flashing. No look flashes more than three times in any second, whatever the
// sliders say (more is dangerous to people with photosensitive epilepsy): the shortest gaps below are held to that.
const TIMING = {
  tube(t, s, k, calm, out) {
    let v = calm ? 0.85 : 0.96 + 0.04 * wander(t * 11, 2), ends = 0;
    const D = Math.max(3.6, 4.2 / s), n = Math.floor(t / D), u = t - n * D - 0.3 - chance(n, 1) * 0.8;
    if (!calm && u >= 0) {
      if (chance(n, 2) < 0.4 + 0.2 * k) {          // drops out, then strikes twice before it catches, its ends glowing
        const off = 0.22 + 0.3 * k * (0.5 + chance(n, 3)), r = u - off;
        if (r < 0) { v = 0.015; ends = 0.7 * u / off; }
        else if (r < 0.07) { v = 0.5; ends = 1; } else if (r < 0.24) { v = 0.03; ends = 0.9; }
        else if (r < 0.32) { v = 0.65; ends = 1; } else if (r < 0.5) { v = 0.06; ends = 0.9; }
        else { const w = r - 0.5; v *= 1.1 - 0.35 * Math.exp(-w * 3.2) - 0.1 * (1 - Math.exp(-w * 1.5)); ends = 0.6 * Math.exp(-w * 2.5); }
      } else if (u < 0.06) v = 0.3; else if (u >= 0.2 && u < 0.28) v = 0.45;   // a stutter
    }
    // One end is wearing out: always duller, its glow crawling.
    for (let i = 0; i < PIECES; i++) out.levels[i] = v * (i < 2 ? (i ? 0.8 : 0.45) + 0.2 * wander(t * (calm ? 0.5 : 3), 5) : 1);
    out.ends = ends;
  },
  strobe(t, s, k, calm, out) {
    if (calm) { out.levels.fill(0.3 + 0.22 * Math.sin(t * 2)); return; }
    const P = Math.max(1, 1.6 / s), u = ((t % P) + P) % P;   // two hard flashes, then dark
    const hit = (at) => (u < at ? 0 : u < at + 0.045 ? 1 : Math.exp(-(u - at - 0.045) / 0.055));
    out.levels.fill(0.025 + Math.min(1, hit(0) + hit(0.21)) * Math.min(1.2, 0.7 + 0.3 * k));
  },
  neon(t, s, k, calm, out) {
    for (let i = 0; i < PIECES; i++) out.levels[i] = calm ? 0.97 : 0.95 + 0.05 * wander(t * 7, i + 40);
    if (calm) { out.levels[3] = 0.25; return; }
    // One letter's tube is loose: it buzzes, and now and then goes out, its neighbours sagging while it strikes.
    const D = Math.max(2.2, 3.6 / s), n = Math.floor(t / D), u = t - n * D, off = 0.5 + 0.9 * chance(n, 4) * k;
    if (chance(n, 5) >= 0.25 + 0.2 * k) { out.levels[3] = 0.78 + 0.2 * wander(t * 14, 46); return; }
    out.levels[3] = u < 0.06 ? 0.9 : u < 0.22 ? 0.12 : u < 0.28 ? 0.7 : u < 0.28 + off ? 0.07 : u < 0.36 + off ? 0.8 : u < 0.5 + off ? 0.15 : 0.95;
    if (u < 0.5) { out.levels[2] *= 0.88; out.levels[4] *= 0.88; }
  },
  sparking(t, s, k, calm, out) {
    const b = out.burst = burstAt(t, s), glow = 0.05 + 0.06 * wander(t * 2.2, 60);
    if (calm) { out.levels.fill(glow + 0.08); return; }     // it still throws its sparks, without the flash
    const snap = (a, hold, size) => (a < 0 ? 0 : a < hold ? size : size * Math.exp(-(a - hold) / 0.06));
    out.arc = Math.min(1.25, 0.6 + 0.4 * k) * Math.max(snap(b.age, 0.1, 1), b.twin ? snap(b.age - TWIN_AT, 0.04, 0.7) : 0);
    out.levels.fill(glow * (out.arc > 0.05 ? 0.3 : 1) + out.arc);
  },
};
export const blankState = () => ({ t: 0, levels: new Array(PIECES).fill(0), ends: 0, arc: 0, burst: null, level: 1 });
// Foundry's Speed at 0 stops an animation: the light then stands still, calm.
export function electricAt(look, t, { speed = 5, intensity = 5, calm = false } = {}, out = blankState()) {
  const still = !(Number(speed) > 0);
  out.t = still ? 0 : t; out.ends = 0; out.arc = 0; out.burst = null;
  TIMING[look](out.t, still ? 1 : speed / 5, (Number(intensity) || 5) / 5, calm || still, out);
  if (still) out.burst = null;
  let sum = 0; for (const v of out.levels) sum += v;
  out.level = sum / PIECES;
  return out;
}

// How long a lamp is from its middle (pure), as a share of its light's reach: never so long that no light is left past it.
export const halfOf = (length, scale, grid, radius) => Math.min(0.6, (length * scale * grid) / Math.max(1, radius));

// The light's shape, in Foundry's own light shaders: a bar's light is measured from the bar, not from its middle, so it
// falls off as a long pool; each stretch of it is as bright as the pieces nearest. A sign lights only the side it faces
// (its light's Rotation; unturned, down the map, as Foundry's own angled lights face).
const HEADER = `
  uniform float elLevel[${PIECES}];
  uniform float elHalf;
  uniform float elShape;
  uniform vec2 elAlong;
  float electric(inout float dist) {
    if ( elShape < 0.5 ) return elLevel[0];
    vec2 q = vUvs * 2.0 - 1.0;
    float a = dot(q, elAlong), c = dot(q, vec2(-elAlong.y, elAlong.x));
    dist = length(vec2(a - clamp(a, -elHalf, elHalf), c)) / (1.0 - elHalf);
    float spread = elHalf * 0.2 + abs(c) * 0.5, sum = 0.0, all = 0.0;
    for ( int i = 0; i < ${PIECES}; i++ ) {
      float away = (clamp(a, -elHalf, elHalf) - elHalf * ((float(i) + 0.5) / ${(PIECES / 2).toFixed(1)} - 1.0)) / spread;
      float w = exp(-0.5 * away * away) + 0.0001;
      sum += elLevel[i] * w; all += w;
    }
    return sum / all * (elShape > 1.5 ? smoothstep(-0.03, 0.05, c) : 1.0);
  }`;

const shadersFor = (shaders, entry) => {
  // Where nothing animates them (Foundry's "Animate Lights" off) they show the look at rest until stillElectric sets them.
  const rest = () => ({ elLevel: [...electricAt(entry.look, 0, { calm: true }).levels], elHalf: 0.2, elShape: entry.shape, elAlong: [1, 0] });
  return {
    illuminationShader: class ElectricIlluminationShader extends shaders.AdaptiveIlluminationShader {
      static _createFragmentShader() {
        return `${this.SHADER_HEADER}${HEADER}${this.PERCEIVED_BRIGHTNESS}
    void main() {
      ${this.FRAGMENT_BEGIN}
      float lit = electric(dist);
      ${this.TRANSITION}
      ${this.ILLUMINATION_TECHNIQUES}
      ${this.ADJUSTMENTS}
      ${this.FALLOFF}
      depth *= clamp(lit, 0.0, 1.0);
      ${this.FRAGMENT_END}
    }`;
      }
      static get defaultUniforms() { return { ...super.defaultUniforms, ...rest() }; }
    },
    colorationShader: class ElectricColorationShader extends shaders.AdaptiveColorationShader {
      static _createFragmentShader() {
        return `${this.SHADER_HEADER}${HEADER}${this.PERCEIVED_BRIGHTNESS}
    void main() {
      ${this.FRAGMENT_BEGIN}
      float lit = electric(dist);
      finalColor = color * colorationAlpha * lit;
      ${this.COLORATION_TECHNIQUES}
      ${this.ADJUSTMENTS}
      ${this.FALLOFF}
      ${this.FRAGMENT_END}
    }`;
      }
      static get defaultUniforms() { return { ...super.defaultUniforms, ...rest() }; }
    },
  };
};

// What the looks ask of the table: steady() (this screen wants no flashing), grid() px, scaleOf(source) (the lamp's size).
const asks = { steady: () => false, grid: () => 100, scaleOf: () => 1 };

// One light source's look at `t` seconds: its shaders set, and its state left on `source.animation.electric` for its
// shadows (surrounding-light.mjs) and the lamp drawn over it.
function step(source, entry, t, options) {
  const st = electricAt(entry.look, t, options, source.animation.electric ?? blankState()), turn = ((Number(source.data.rotation) || 0) * Math.PI) / 180;
  source.animation.electric = st;
  st.half = entry.length ? halfOf(entry.length, asks.scaleOf(source), asks.grid(), source.data.radius) : 0;
  for (const name of ['illumination', 'coloration']) {
    const u = source.layers[name]?.shader?.uniforms;
    if (!u?.elLevel) continue;
    for (let i = 0; i < PIECES; i++) u.elLevel[i] = st.levels[i];
    u.elHalf = st.half; u.elAlong[0] = Math.cos(turn); u.elAlong[1] = Math.sin(turn);
  }
  return st;
}
// A light at rest, for when Foundry animates none.
export const stillElectric = (source) => {
  const entry = ELECTRIC_LOOKS[source?.data?.animation?.type];
  return entry ? step(source, entry, 0, { speed: 0, calm: true }) : null;
};

/** The looks in Foundry's list of light animations, under their own heading: installElectricLooks({ list: CONFIG.Canvas.lightAnimations, shaders: foundry.canvas.rendering.shaders, now() ms, steady(), grid(), scaleOf(source) }). */
export function installElectricLooks({ list, shaders, now = () => performance.now(), ...rest }) {
  Object.assign(asks, rest);
  for (const [type, entry] of Object.entries(ELECTRIC_LOOKS)) {
    list[type] = {
      label: entry.label, group: 'Animater: sci-fi and modern', ...shadersFor(shaders, entry),
      animation(_dt, { speed = 5, intensity = 5 } = {}) {
        // Each light on its own clock, by its seed, so two tubes in one corridor never stutter together.
        step(this, entry, now() / 1000 + (Number(this.animation.seed) || 0) % 997, { speed, intensity, calm: asks.steady() });
      },
    };
  }
}
