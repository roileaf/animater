// Moving water: a live surface on a water region. Waves run along its current and before the wind, the map seen through them bends, and the
// sun, the moon and any flame near glint on them. It lies on the map under the floor layers, so what a region paints (floor-looks.mjs) covers it,
// and the shadows, the creatures and the darkness all fall on it as on the map. One quad a region, drawn only while it is in view.

import { OVER_SHADOWS as OVER_SHADOW_CODES } from './region-steps.mjs';
import { createLightFade, floorLights, MOST_FLOOR_LIGHTS, glareAt, SHORE_LINE, skyForFloors, SUN_REACH, sunUniforms } from './floor-looks.mjs';
import { FRAME, ROCK_REACH, outlinedApart, rockKey, rockNear, rockRun, rockShapes, rocksBreak, smoothOutline, softEdge } from './river-rocks.mjs';
// How long the rock foam's clock runs before it goes round, in seconds (see rockFoamFlow).
const ROCK_LOOP = 600;

// How each kind of water moves: rough how big its waves, pace how fast it runs, foam how white it breaks, swell how long its waves, streak (a fall) drawn out the way it falls.
export const WATER_MOTION = Object.freeze({
  still: { rough: 1, pace: 0, foam: 0, swell: 1, streak: 0 },
  river: { rough: 1, pace: 1, foam: 0, swell: 1, streak: 0 },
  rapids: { rough: 2.1, pace: 2.2, foam: 0.75, swell: 0.75, streak: 0, rapids: 1 },
  falls: { rough: 1.5, pace: 4.5, foam: 1, swell: 1, streak: 1, rapids: 1 },
  sea: { rough: 1.2, pace: 0, foam: 0.8, swell: 1.4, streak: 0, sea: 1 },
});
// How much foam water carries (pure): by its kind, as its stream is strong (`current` 0–1). A river only breaks when it runs hard.
export function waterFoam(kind, current = 0.4) {
  const c = Math.min(1, Math.max(0, Number.isFinite(Number(current)) ? Number(current) : 0.4)), base = (WATER_MOTION[kind] ?? WATER_MOTION.still).foam;
  if (kind === 'river') return Math.max(0, c - 0.5) * 0.3;
  return base * (kind === 'sea' ? 1 : 0.35 + 0.65 * c);
}
// How long the wave pattern slides before it fades into a fresh one, seconds.
const FLOW_CYCLE = 1.6;
// How each place's part of that cycle differs from its neighbours': over this many squares, by this part of a cycle.
const FLOW_PHASE = Object.freeze({ span: 7, amount: 0.5 });
// How much the timing bends the pattern (pure): the stretch across it at the fastest it runs, 0 none. Much over a quarter draws arcs in the water.
export const flowBend = (current = 1) => (FLOW_PHASE.amount / FLOW_PHASE.span) * current * 1.4 * 0.9 * FLOW_CYCLE * 1.5;
const MOST_FISH = 14, MOST_LIGHTS = MOST_FLOOR_LIGHTS, MOST_RINGS = 16, RING_LIFE = 3, SKY_EVERY = 0.5, LIGHTS_EVERY = 0.2;

const VERT = `precision highp float;
attribute vec2 aVertexPosition;
uniform mat3 projectionMatrix, translationMatrix;
varying vec2 vWorld;
void main(){ vWorld = aVertexPosition; gl_Position = vec4((projectionMatrix * translationMatrix * vec3(aVertexPosition, 1.0)).xy, 0.0, 1.0); }`;

const LIGHT_THROUGH = Object.freeze(['stained', 'frosted', 'leaded']);
export const OVER_PATTERNS = `// How much of what stands over the water stops the sun at a point of it (1 all, 0 none): solid, or the gaps it is built with. kind: its place in OVER_SHADOWS; across: 1 where its boards follow one another across the map.
float overBar(float x, float wide){ return 1.0 - smoothstep(wide, wide + 0.05 + uOverSoft, abs(fract(x) - 0.5)); }
float overPattern(vec2 at, float kind, float across){
  if (kind < 0.5) return 1.0;
  vec2 way = across > 0.5 ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  float along = dot(at, way) / uGrid, side = dot(at, vec2(-way.y, way.x)) / uGrid;
  if (kind < 1.5) return 1.0 - overBar(along * 3.0, 0.05) * (0.55 + 0.45 * noise(vec2(floor(along * 3.0) * 7.0, 2.0)));
  if (kind < 2.5) return 1.0 - overBar(along * 1.6 + (noise(vec2(along * 0.6, 3.0)) - 0.5) * 0.25, 0.14 + 0.06 * noise(vec2(floor(along * 1.6) * 5.0, 4.0)));
  if (kind < 3.5) return max(overBar(along * 0.75, 0.12), overBar(side * 0.9 + 0.5, 0.1));
  if (kind < 4.5) return smoothstep(0.34 - uOverSoft, 0.6 + uOverSoft, noise(at / (uGrid * 0.42) + uTime * 0.03) * 0.7 + noise(at / (uGrid * 0.14) - uTime * 0.05) * 0.3);
  if (kind < 5.5) return smoothstep(0.3, 0.36 + uOverSoft, length(vec2(fract(along * 0.5) - 0.5, (fract(side * 0.33) - 0.5) * 1.4)));
  if (kind < 6.5) return max(overBar(along * 4.0, 0.11), overBar(side * 4.0, 0.11));
  if (kind < 7.5) return 0.8;
  if (kind < 8.5) return 0.34 + 0.16 * noise(at / (uGrid * 0.2));
  if (kind < 9.5) return max(0.22, max(overBar(along * 1.5, 0.035), overBar(side * 1.5, 0.035)));
  if (kind < 10.5) return 0.32;
  return 0.26 + 0.74 * (1.0 - smoothstep(0.0, 0.025 + uOverSoft * 0.1, abs(noise(at / (uGrid * 0.55)) + noise(at / (uGrid * 0.2)) * 0.25 - 0.62)));
}`;

// `full`: three sizes of wave, the rings of what steps in it, and small water at the bank. Otherwise two sizes, and no more.
const fragOf = (full) => `precision highp float;
#define FULL ${full ? 1 : 0}
varying vec2 vWorld;
uniform sampler2D uSand; // the beach: the sand floor's own painted tile
uniform float uSandSize;
uniform float uPeak; // the most of the region's shape any point holds, as a narrow stream never reaches full
uniform float uAimed; // 1: its waves come from one side, told or because it is too small to have an open sea of its own; 0: they come in on every shore
uniform float uWaveClock, uWaveGap; // waves from one side: how many have gone by, and how many squares lie between them
uniform float uSeaState, uSwellLong, uSwellClock; // and how rough the sea has grown, 0 to 1, how long its swells are, and how far they have moved
uniform float uBreakSize; // and how far foam reaches for the size of the water, 1 on wide water
uniform sampler2D uCells; // foam's cells, one tile (foamCells): red how far from a cell's middle, green how far from its wall
uniform sampler2D uOver; // what stands over the water: red its shape, as dark as its shadow is; green more softly, for the dark right under it; blue which shadow it throws, and which way its boards go
uniform float uOverOn, uOverLift; // how far (px) its shadow falls with the sun well up
uniform float uOverWatery; // 1: shade on water is a deeper blue with the waves still in it, as water mostly shows the sky
uniform float uOverSoft; // how soft the patterns in its shadow are
uniform sampler2D uHull; // a tile the waves break on, a ship's hull: red how near it is, spread out over about a square past its edge
uniform float uHullOn;
uniform sampler2D uStream; uniform vec2 uStreamSize; uniform vec4 uStreamRange; // rapids: where each place lies down the river and across it (streamPicture)
uniform sampler2D uRock; // running water breaking on rocks (river-rocks.mjs), two high: top red how near a rock is, green its V, blue the rock; bottom red its lee pocket, green eddies, blue the bulge (on the rock, its wet band)
uniform float uRapids; // 1: white water, churning in place round standing waves, its foam streaming down through them
uniform float uRockOn, uRockRun; // and how hard it breaks, 0 to 1, by the current
uniform sampler2D uMap, uMask, uFlow, uWaves, uBed; // uBed: a painted floor seen through it instead of the map, one every uBedSize px
uniform vec4 uMapRect, uBox;
uniform float uPix; // how many screen pixels a grid square is right now
uniform vec4 uFish[${MOST_FISH}]; // x, y, heading, world pixels to one unit of a fish
uniform float uFishSwing[${MOST_FISH}], uFishCount, uFishDim;
uniform sampler2D uFishLook; uniform float uFishLookOn; // the fish's own picture (wildlife's, in the painted look), when there is one
uniform float uSeaFloor; // the least a sea swells, wind or none
uniform float uTime, uWind, uGrid, uCurrent, uSun, uFrozen, uLightCount, uStill, uRough, uFoam, uSwell, uStreak, uBedSize, uStrength, uSea, uBeach, uSoft, uBedColour, uDepthHold, uDepthDark, uDepthTint;
uniform vec2 uWindDir, uSwellDir, uToSun, uGlare, uDown, uRun; // uRun: where a fall starts and ends, along uDown
uniform vec3 uSunColor;
uniform vec4 uLights[${MOST_LIGHTS}];
uniform vec3 uLightColors[${MOST_LIGHTS}];
uniform float uFillOn, uFill, uFillReach, uFillFade; // water a step turns on (1) or off (-1), uFill of the way along its front (waterFill)
uniform vec2 uFillSrc;
#if FULL
uniform vec4 uRings[${MOST_RINGS}];
#endif
float noise(vec2 p){ vec2 i = floor(p), f = p - i; f = f * f * (3.0 - 2.0 * f); float a = fract(sin(dot(i, vec2(127.1, 311.7))) * 43758.5), b = fract(sin(dot(i + vec2(1.0, 0.0), vec2(127.1, 311.7))) * 43758.5), c = fract(sin(dot(i + vec2(0.0, 1.0), vec2(127.1, 311.7))) * 43758.5), d = fract(sin(dot(i + vec2(1.0, 1.0), vec2(127.1, 311.7))) * 43758.5); return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }
// Bubbles packed together, each jostling about its own place: how far from the nearest one's middle, and how near the wall between it and the next.
vec2 bubbles(vec2 p, float t){
  vec2 cell = floor(p), inner = fract(p); float near = 8.0, next = 8.0;
  for (float j = -1.0; j <= 1.0; j += 1.0) for (float i = -1.0; i <= 1.0; i += 1.0) {
    vec2 g = vec2(i, j), c = cell + g, h = vec2(fract(sin(dot(c, vec2(127.1, 311.7))) * 43758.5), fract(sin(dot(c, vec2(269.5, 183.3))) * 43758.5));
    vec2 r = g + 0.5 + 0.42 * sin(t * (0.5 + h.yx) + h * 6.283) - inner;
    float d = dot(r, r); if (d < near) { next = near; near = d; } else if (d < next) next = d;
  }
  near = sqrt(near);
  return vec2(near, sqrt(next) - near);
}
${SHORE_LINE}
${SUN_REACH}
// The rock foam's own noise, hashed without sin: its foam drifts with the clock, so its coordinates grow all session, and a sin hash
// of large numbers loses its precision on the GPU and draws fine parallel stripes (hatching) through every clump.
float rockHash(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 rockHash2(vec2 p){ vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
float rockNoise(vec2 p){ vec2 i = floor(p), f = p - i; f = f * f * (3.0 - 2.0 * f); return mix(mix(rockHash(i), rockHash(i + vec2(1.0, 0.0)), f.x), mix(rockHash(i + vec2(0.0, 1.0)), rockHash(i + vec2(1.0, 1.0)), f.x), f.y); }
float rockFbm(vec2 p){ return rockNoise(p) * 0.5 + rockNoise(p * 2.03 + 5.1) * 0.3 + rockNoise(p * 4.1 + 9.7) * 0.2; }
// Bubbles that swell and burst: each cell's bubble grows from nothing and is gone, on its own beat; how much of here one covers,
// 0 to 1. most: its largest radius, in cells.
float rockBoil(vec2 p, float t, float most){
  vec2 cell = floor(p), inner = p - cell; float cover = 0.0;
  for (float j = -1.0; j <= 1.0; j += 1.0) for (float i = -1.0; i <= 1.0; i += 1.0) {
    vec2 g = vec2(i, j), h = rockHash2(cell + g); float life = fract(t * (0.5 + 0.9 * h.x) + h.y), r = most * sin(3.14159 * pow(life, 0.7));
    cover = max(cover, 1.0 - smoothstep(r - 0.1, r, length(g + 0.2 + 0.6 * h - inner)));
  }
  return cover;
}
// Bubbles as bubbles() lays them, by the same hash.
vec2 rockBubbles(vec2 p, float t){
  vec2 cell = floor(p), inner = p - cell; float near = 8.0, next = 8.0;
  for (float j = -1.0; j <= 1.0; j += 1.0) for (float i = -1.0; i <= 1.0; i += 1.0) {
    vec2 g = vec2(i, j), h = rockHash2(cell + g), r = g + 0.5 + 0.42 * sin(t * (0.5 + h.yx) + h * 6.283) - inner;
    float d = dot(r, r); if (d < near) { next = near; near = d; } else if (d < next) next = d;
  }
  near = sqrt(near);
  return vec2(near, sqrt(next) - near);
}
// Foam carried down off a rock, q along the current and across it: white crests drawn out along it that tear and re-form all the
// time, bubbles packing into white where thick. Back as how much foam (x) and how bright its crests (y), both 0 to 1.
vec2 rockFoamAt(vec2 q, float thick, float boil, float t){
  if (thick < 0.02) return vec2(0.0);
  // Drawn out along the current (q.x) about three times its width; the warp churns fast, so no clot keeps its shape for long.
  vec2 drawn = q * vec2(0.34, 1.0);
  vec2 warp = vec2(rockFbm(drawn * 1.1 + vec2(t * 0.35, 0.0)), rockFbm(drawn * 1.1 + 3.3 - vec2(0.0, t * 0.3))) - 0.5;
  // Where it lies: streaks along the water that keep tearing apart and joining; packed solid where it boils.
  float cut = 0.78 - 0.62 * thick, lies = max(smoothstep(cut - 0.3, cut + 0.3, rockFbm(drawn * 0.9 + warp * 1.2)), min(1.0, boil * 1.2));
  // What it is made of: bubbles jostling, and among them bubbles that swell and burst, so it is never still.
  vec2 bub = rockBubbles(q * vec2(1.8, 3.6) + warp * 2.0, t);
  float size = 0.1 + 0.48 * thick, specks = 1.0 - smoothstep(size - 0.2, size + 0.12, bub.x) * 0.75;
  // (One pace everywhere: a pace that changes from place to place, times a clock of hundreds of seconds, puts neighbouring pixels at
  // unrelated moments of their bubbles' lives, and the foam turns to salt-and-pepper.)
  specks = max(specks, rockBoil(q * vec2(1.4, 2.4) + warp, t * 2.4, 0.32 + 0.3 * thick));
  // (No finer fizz: from above, at the map's scale, bubbles that small read as speckled pixels, not bubbles.)
  // Packed, it is never a flat sheet: small holes keep opening in it and closing, as bubbles burst.
  float holes = rockBoil(q * 6.0 + 3.0, t * 2.2, 0.22) * smoothstep(0.35, 0.8, thick) * (1.0 - boil * 0.6);
  float foam = clamp(specks * lies * (1.0 - holes * 0.35), 0.0, 1.0);
  // Never a flat sheet: fine striations run along the water through it, thin strings of white and the water between.
  float striae = smoothstep(0.38, 0.68, rockFbm(q * vec2(0.45, 4.5) + warp * vec2(1.0, 3.0) + vec2(t * 0.6, 0.0)));
  // Crests: thin bright strings along the current where it tumbles, flickering as they break.
  float strings = smoothstep(0.5, 0.72, rockFbm(q * vec2(0.3, 3.2) + warp * 2.0 + vec2(t * 0.4, t * 0.15) + 5.0));
  float crest = foam * strings * (0.5 + 0.5 * rockBoil(q * vec2(0.8, 3.0) + 11.0, t * 3.0, 0.45)) * smoothstep(0.2, 0.6, thick + boil);
  return vec2(foam * mix(0.3 + 0.7 * striae, 1.0, boil * 0.5) * smoothstep(0.0, 0.7, thick), crest);
}
// The rock foam as it is at one moment of its own clock: how much (x), how bright its crests (y), and how far the eddies' whirls
// move what is seen through them (zw). Its clock goes round (rockClock): run on the session's own, the foam's place down the
// wake grows all session, and after some hours the GPU's numbers can no longer tell its bubbles apart: it breaks up into blocks.
vec4 rockFoamFlow(float clock, float framed, vec2 wake, vec2 rw, float run, float power, float upstream, float off, float shed, float arm, float eddy, float bank, float rockSolid, float seam){
  vec2 at = framed > 0.5 ? vec2(wake.x - clock * (0.35 + 1.9 * run), wake.y) : rw + vec2(clock * 0.08, 0.0);
  // The face: a ragged rim of clumps and gaps on top of the bulge, never a smooth arc, the clumps driven into the rock and round it
  // as the water comes on (slower than it runs past: it piles up there).
  vec2 piled = framed > 0.5 ? vec2(wake.x - clock * (0.2 + 0.8 * run), wake.y) : at;
  float clumps = 0.3 + 0.7 * smoothstep(0.2, 0.68, rockFbm(piled * vec2(0.45, 1.0) / 0.16));
  float rim = (0.12 + 0.27 * power) * (0.6 + 0.8 * rockFbm(piled / 0.1 + 3.0));
  float face = upstream * (1.0 - smoothstep(rim * 0.2, rim * 1.3, off)) * clumps, still = face * (0.75 + 0.6 * power) + bank * 0.5;
  // Whirls in the eddies, turning opposite ways by turns.
  vec2 whirlSize = vec2(0.7, 0.6), whirlCell = floor(at / whirlSize), local = (fract(at / whirlSize) - 0.5) * whirlSize;
  float spin = (mod(whirlCell.x + whirlCell.y, 2.0) < 1.0 ? 1.0 : -1.0) * (2.6 + sin(clock * 0.7 + rockHash(whirlCell) * 6.0));
  float twist = spin * pow(max(0.0, 1.0 - length(local) / 0.29), 2.0) * eddy;
  vec2 whirled = vec2(cos(twist) * local.x - sin(twist) * local.y, sin(twist) * local.x + cos(twist) * local.y) + (whirlCell + 0.5) * whirlSize;
  // Round the flanks it peels off into the two arms of the V; the arms stream down in clots and strings.
  float sides = shed * (0.3 + 0.7 * smoothstep(0.22, 0.7, rockFbm(at * vec2(1.1, 2.2) + 4.0))), armFoam = arm * (0.3 + 0.7 * smoothstep(0.15, 0.62, rockFbm(at * vec2(1.0, 2.2))));
  float thick = still + sides * (0.3 + 0.8 * power) + armFoam * (0.35 + 1.1 * power);
  thick += eddy * smoothstep(0.6, 0.8, rockFbm(whirled * 1.8)) * (0.1 + 0.4 * power);
  thick *= smoothstep(0.1, 0.6, run + 0.15);
  // Only on the water side of the waterline, never over the rock's inked edge.
  thick *= smoothstep(0.03, 0.07, off) * (1.0 - rockSolid);
  thick *= 1.0 - seam;
  // Where it strikes, it boils: bubbles swelling and bursting all the time, faster the harder it runs.
  float boil = face * (0.5 + 0.5 * power);
  vec2 foamed = rockFoamAt(mix(at, whirled, eddy) * 2.5 + 13.0, clamp(thick + boil * 0.3, 0.0, 1.0), boil, clock * (0.6 + run));
  float foam = foamed.x, crest = foamed.y * (0.4 + 0.6 * power);
  // Swift water throws a few specks off the face, in and out in a blink.
  if (run > 0.6) { vec2 dropAt = vWorld / (uGrid * 0.07), sc = floor(dropAt); float h = rockHash(sc), life = fract(clock * 2.3 + h), id = floor(clock * 2.3 + h); vec2 dh = rockHash2(sc + id * 3.1); float drop = 1.0 - smoothstep(0.12 + 0.18 * (1.0 - life), 0.2 + 0.18 * (1.0 - life), length(fract(dropAt) - 0.25 - 0.5 * dh)); foam = max(foam, step(0.9, rockHash(sc + id * 3.1)) * drop * (1.0 - life) * upstream * (1.0 - smoothstep(0.08, 0.3, off)) * smoothstep(0.08, 0.14, off) * smoothstep(0.6, 1.0, run) * 0.75); }
  return vec4(foam, crest, whirled - at);
}
// Sea foam, one field from new to old. Fresh it is a dense white rope, its edge broken up by the bubbles; as it ages it draws back into clumps and strings, then threads around wide patches of dark water, then nothing. It goes by getting thinner, never by going see-through, so there is no grey film. Three sizes of bubble, bent so no wall runs straight, carried slowly along and always jostling.
vec2 foamWeb(vec2 w, float fresh){
  vec2 at = vec2(dot(w, vec2(-uSwellDir.y, uSwellDir.x)), dot(w, uSwellDir) * 0.8 - uTime * 0.07);
  vec2 bend = vec2(noise(at * 1.1 + uTime * 0.04), noise(at * 1.1 + 9.0 - uTime * 0.03)) - 0.5, curl = vec2(noise(at * 4.1 + 2.0), noise(at * 4.1 + 17.0)) - 0.5, wob = vec2(noise(at * 11.0 + 5.0), noise(at * 11.0 + 29.0)) - 0.5;
  vec2 hair = vec2(noise(at * 27.0 + 3.0), noise(at * 27.0 + 37.0)) - 0.5;
  vec2 p = at + bend * 0.5 + curl * 0.11 + wob * 0.055 + hair * 0.014;
  // How thick it is here: new foam is thick all over, old foam only in clumps and strings, and with next to none left there is nothing to clump.
  vec2 q = at * 1.9 + bend * 1.2 + 31.0;
  float lumps = noise(q) * 0.5 + noise(q * 2.1 + 3.1) * 0.3 + noise(q * 4.3 + 7.7) * 0.2;
  float thick = clamp(fresh * 1.2 + (lumps - 0.5) * 1.5 * (1.0 - 0.45 * fresh) * smoothstep(0.0, 0.3, fresh) - 0.12, 0.0, 1.0);
  if (thick <= 0.0) return vec2(0.0, 1.0);
  // Each size of thread gets at least a pixel's softness, and goes altogether once its bubbles are too small to see, or it would shimmer as the view moves.
  float px = 1.0 / max(uPix, 1.0), fill = thick * thick;
  float wide = bubbles(p * 5.5, uTime * 0.3).y, small = bubbles(p * 15.0 + 3.0, uTime * 0.5).y;
  float wideAt = 0.015 + 0.95 * fill, smallAt = 0.02 + 0.8 * fill;
  float big = (1.0 - smoothstep(wideAt, wideAt + max(0.045 + 0.05 * fill, 8.0 * px), wide)) * smoothstep(0.015, 0.2, thick) * smoothstep(0.2, 0.48, noise(p * 8.0 + 41.0) + thick * 1.2);
  float mid = (1.0 - smoothstep(smallAt, smallAt + max(0.07, 22.0 * px), small)) * smoothstep(0.03, 0.3, thick) * 0.8 * smoothstep(0.22, 0.5, noise(p * 19.0 + 13.0) + thick * 1.2) * (1.0 - smoothstep(0.2, 0.45, 15.0 * px));
  float cover = max(big, mid), glint = 0.0;
#if FULL
  float seen = 1.0 - smoothstep(0.2, 0.45, 37.0 * px);
  if (seen > 0.0) {
    float tiny = bubbles(p * 37.0 + 8.0, uTime * 0.7).y;
    cover = max(cover, (1.0 - smoothstep(0.05 + 0.7 * fill, 0.16 + 0.7 * fill, tiny)) * smoothstep(0.2, 0.6, thick) * 0.55 * seen);
    glint = 0.06 * smoothstep(0.0, 0.3, tiny) * seen;
  }
#endif
  cover = max(cover, smoothstep(0.6, 0.86, thick + (small - 0.25) * 0.35));
  // How it catches the light: billows tumbling along with the wave, churned by others going another way, with soft shade between them.
  vec2 b = p * 6.0 + 21.0 + vec2(0.0, -uTime * 1.1), c = p * 13.0 + 4.0 + uTime * vec2(0.5, 0.75);
  float billow = noise(b) * 0.6 + noise(b * 2.1 + 3.1) * 0.4, churn = noise(c);
  return vec2(cover, 0.78 + 0.2 * smoothstep(0.25, 0.75, billow) + 0.09 * smoothstep(0.3, 0.7, churn) + glint);
}
// Two wave fronts, as one: the nearer shore wins, and they run together smoothly where they meet.
float waveJoin(float a, float b, float k){ float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0); return mix(b, a, h) - k * h * (1.0 - h); }
// How far up its run a wave is over its life, 0-1: in quickly, then a long slow draw back.
float swashRun(float u){ if (u < 0.4) { float k = u / 0.4; return k * (2.0 - k); } float k = (u - 0.4) / 0.6; return 1.0 - k * k * (3.0 - 2.0 * k); }
// How much foam it still has: all of it coming in, thinning away going back.
float swashFoam(float u){ return min(1.0, u / 0.08) * (u < 0.4 ? 1.0 : pow(1.0 - (u - 0.4) / 0.6, 1.4)); }
// One size of wave: the sheet slid along the way the water goes, twice, each fading out before it has slid too far, so it never stretches.
vec2 waves(float size, vec2 drift, float pa, float pb, float wa, float wb, float seed){
  vec2 base, run;
  if (uStreak > 0.5) { base = vec2(dot(vWorld, vec2(-uDown.y, uDown.x)) / (uGrid * size * 0.3), dot(vWorld, uDown) / (uGrid * size * 2.6)) + seed; run = vec2(0.0, length(drift) / (uGrid * size * 2.6)); }
  else { base = vWorld / (uGrid * size) + seed; run = drift / (uGrid * size); }
  return (texture2D(uWaves, base - run * pa).xy * 2.0 - 1.0) * wa + (texture2D(uWaves, base - run * pb + 0.37).xy * 2.0 - 1.0) * wb;
}
// The shape of a fish at off from it, heading z, one unit w world pixels. Its body stops at its nose and tail: past them it has no width, and the soft edge alone would still draw a line.
float fishShape(vec2 off, vec4 fish, float swing, float soft){
  float turnC = cos(fish.z), turnS = sin(fish.z); vec2 q = vec2(turnC * off.x + turnS * off.y, turnC * off.y - turnS * off.x) / fish.w;
  float bendAt = max(q.y + 20.0, 0.0) / 52.0; q.x -= swing * bendAt * bendAt * 7.0;
  float along = (q.y + 4.0) / (q.y < -4.0 ? 16.0 : 24.0), wide = 5.4 * sqrt(max(0.0, 1.0 - along * along)), fin = clamp((q.y - 18.0) / 14.0, 0.0, 1.0);
  float body = (1.0 - smoothstep(wide - soft, wide + soft, abs(q.x))) * (1.0 - smoothstep(0.9, 1.05, abs(along))), tail = (1.0 - smoothstep(1.4 + 4.4 * fin * fin - soft, 1.4 + 4.4 * fin * fin + soft, abs(q.x))) * smoothstep(15.0, 18.0, q.y) * (1.0 - smoothstep(30.0, 33.0, q.y));
  return max(body, tail);
}
// The fish's own picture at off from it, bent as fishShape bends it: wildlife's frame is 40 x 72 of its units, nose up, its middle the fish's place.
vec4 fishLookAt(vec2 off, vec4 fish, float swing){
  float turnC = cos(fish.z), turnS = sin(fish.z); vec2 q = vec2(turnC * off.x + turnS * off.y, turnC * off.y - turnS * off.x) / fish.w;
  float bendAt = max(q.y + 20.0, 0.0) / 52.0; q.x -= swing * bendAt * bendAt * 7.0;
  vec2 uv = vec2((q.x + 20.0) / 40.0, (q.y + 36.0) / 72.0);
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return vec4(0.0);
  return texture2D(uFishLook, uv);
}
${OVER_PATTERNS}
// The rapids' foam where it has been carried to p (squares): where it lies (x), clots a little drawn out down the region's way, and
// how high it heaps there (y): rounded lumps, big billows with smaller ones on and between them, as foam tumbles up into from above.
float rapidsDome(float r){ float k = clamp(r / 0.42, 0.0, 1.0); return sqrt(1.0 - k * k); }
vec2 rapidsFoam(vec2 lying){
  vec2 drawn = lying * vec2(1.0, 0.7), thread = lying * vec2(1.0, 0.17);
  // (Its lace: how far into a hole torn in it, two sizes of cells drawn out down the current and bent, so it reads as white water
  // marbled with dark holes, not cells. 0 on the white, higher deeper into a hole.)
  vec2 laced = lying * vec2(1.0, 0.32) + (vec2(noise(drawn * 1.3 + 3.0), noise(drawn * 1.3 + 13.0)) - 0.5) * vec2(0.3, 0.15);
  float make = mix(texture2D(uCells, laced * 0.42 + 0.3).g, texture2D(uCells, laced * 0.95 + 0.7).g, 0.4) + (noise(laced * 6.0 + 2.0) - 0.5) * 0.06;
  // (Now and then a big torn gap, and long strands where the small holes thin out, so the holes are no one size.)
  float gap = texture2D(uCells, laced * vec2(0.2, 0.14) + 0.55).g;
  make = max(make * (0.75 + 0.5 * noise(lying * vec2(0.8, 0.3) + 27.0)), gap * 1.1 - 0.2);
  // (The cells bent a little by noise, so no two lumps are the same round.)
  vec2 wob = (vec2(noise(drawn * 2.3 + 1.0), noise(drawn * 2.3 + 8.0)) - 0.5) * 0.35;
  float big = rapidsDome(texture2D(uCells, (thread + wob) * 0.09 + 0.2).r), mid = rapidsDome(texture2D(uCells, (thread * vec2(1.0, 0.8) + wob * 0.6) * 0.2 + 0.6).r);
  return vec2(make, big * 0.7 + mid * 0.3);
}
// Where the rapids break, standing still, at lying (squares across the current, along it), w the map's place for the wobble:
// x how hard it churns there (in ragged bands across the river, as it breaks over ledges; torn across even a narrow creek, or each band's ends are straight cuts and it reads as blocks), y a standing wave's crest across the
// current, bent and broken by a little noise or they would be ruled lines; z, w slow noises for the white's tone and the threads.
// Where this place lies across the river and down it, in squares (uStream), read between its cells by hand: a picture blending
// its bytes would tear the 16-bit numbers apart.
vec2 streamCell(vec2 at){ vec4 t = texture2D(uStream, at / uStreamSize); return uStreamRange.yx + vec2(t.b * 65280.0 + t.a * 255.0, t.r * 65280.0 + t.g * 255.0) / 65535.0 * uStreamRange.wz; }
vec2 streamAt(vec2 uv){
  vec2 t = clamp(uv, 0.0, 1.0) * uStreamSize - 0.5, i = floor(t), f = t - i;
  return mix(mix(streamCell(i + 0.5), streamCell(i + vec2(1.5, 0.5)), f.x), mix(streamCell(i + vec2(0.5, 1.5)), streamCell(i + 1.5), f.x), f.y);
}
vec4 rapidsStill(vec2 lying, vec2 w){
  vec2 banded = lying + vec2(0.0, (noise(lying * vec2(0.25, 0.4) + 17.0) - 0.5) * 1.6 + (noise(lying * vec2(1.1, 0.5) + 23.0) - 0.5) * 1.4);
  // (Across it, a change every couple of squares: slower, a narrow river read one thin slice of it, and where that slice ran low
  // it had no white for squares on end, only round its rocks.)
  float churn = noise(banded * vec2(0.45, 0.7) + 3.0) * 0.7 + noise(lying * vec2(0.5, 0.5) + 9.0) * 0.18 + noise(lying * 2.6 + 1.0) * 0.12;
  vec2 bent = lying + (vec2(noise(w * 1.3 + 5.0), noise(w * 1.3 + 15.0)) - 0.5) * vec2(0.4, 0.5);
  float crestN = noise(vec2(bent.x * 0.7, bent.y * 2.6) + 21.0) * 0.7 + noise(vec2(bent.x * 1.6, bent.y * 5.0) + 4.0) * 0.3;
  float crest = smoothstep(0.5, 0.64, crestN) * (1.0 - smoothstep(0.66, 0.82, crestN)) * smoothstep(0.3, 0.6, noise(bent * vec2(2.0, 0.6) + 33.0));
  return vec4(churn, crest, noise(lying * vec2(1.6, 0.6) + 61.0), noise(lying * vec2(2.0, 0.5) + 71.0));
}
// One set of waves from one side where they break. dense how thick the foam, thinning behind each front; line the bright edge of a front; dark the shade just ahead of a crest; milk the pale water it leaves. Fronts wander and join, breaking in stretches at first and all along them nearer the shore. No backticks in here.
void breaker(vec2 w, float from, vec2 dir, float gap, float clock, float seed, float near, inout float dense, inout float line, inout float dark, inout float milk) {
  vec2 side = vec2(-dir.y, dir.x);
  float across = dot(w, side), bend = (noise(w * 0.1 + seed) - 0.5) * 3.2 + (noise(w * 0.33 + seed * 2.0) - 0.5) * 0.9 + (noise(w * 1.3 + seed) - 0.5) * 0.22;
  float passed = clock - (from + bend) / gap, index = floor(passed), part = passed - index, since = part * gap, toCome = (1.0 - part) * gap, own = fract(sin((index + seed * 7.0) * 12.9898) * 43758.5453);
  float stretches = smoothstep(0.28, 0.6, noise(vec2(across * 0.3 + own * 37.0, index * 3.1 + seed)));
  float breaks = near * mix(stretches, 1.0, smoothstep(0.35, 0.85, near) * smoothstep(0.25, 0.7, uSeaState)) * (0.6 + 0.4 * own) * smoothstep(0.03, 0.3, uSeaState);
  float reach = mix(0.16, 2.0, pow(uSeaState, 1.5)) * uBreakSize * (0.45 + 1.1 * noise(vec2(across * 0.55 + own * 11.0, own * 5.0))) * (0.55 + 0.75 * near);
  float rough = (noise(vec2(across * 2.6, own * 9.0)) - 0.5) * 0.24 + (noise(vec2(across * 8.0, own * 4.0)) - 0.5) * 0.11 + (noise(vec2(across * 23.0, own * 3.0)) - 0.5) * 0.06 + 0.3, behind = max(since - rough, 0.0);
  float combed = reach * (0.72 + 0.34 * noise(vec2(across * 5.0, own * 7.0)) + 0.2 * noise(vec2(across * 16.0, own * 2.0))), head = step(rough, since);
  dense = max(dense, breaks * head * (exp(-behind / combed) * 0.86 + 0.14 * exp(-behind / (reach * 3.5))));
  line = max(line, breaks * head * exp(-behind / 0.05));
  dark = max(dark, (0.3 + 0.7 * near) * max(exp(-toCome / 0.75), exp(-since / 0.3)) * (0.3 + 0.7 * uSeaState));
  milk = max(milk, breaks * head * exp(-behind / (reach * 2.8)));
}
// How much of the water is here while a step turns it on or off: the same front as the step's look (floor-looks.mjs SPREAD_FRAG),
// from where it starts out over the region, its edge ragged; or all of it at once for a step that fades.
float filled(){
  if (uFillOn == 0.0) return 1.0;
  float front = uFillFade > 0.5 ? uFill : smoothstep(0.0, 0.1, uFill * (uFillReach + 0.35) - (distance(vWorld, uFillSrc) / (uGrid * 5.0) + (noise(vWorld / (uGrid * 5.0) * 7.0) * 0.6 + noise(vWorld / (uGrid * 5.0) * 19.0) * 0.4 - 0.5) * 0.22));
  return uFillOn > 0.0 ? front : 1.0 - front;
}
void main(){
  vec2 uv = (vWorld - uBox.xy) / uBox.zw;
  vec4 mask = texture2D(uMask, uv);
  float fill = filled();
  if (mask.r < 0.004 || fill < 0.004) { gl_FragColor = vec4(0.0); return; }
  float deep = min(1.0, mask.g * uDepthHold), calm = 1.0 - uFrozen;
  vec3 flowed = texture2D(uFlow, uv).rgb;
  // Along the current, before the wind. A river slower than its usual slows everything on it.
  vec2 along = (flowed.xy * 2.0 - 1.0) * flowed.z;
  // (A short cycle and a small slide: it never goes far enough for a bend in the river to shear the pattern. Each place has its own part of the cycle, so nothing pulses.)
  // (The sea is never still, wind or none, and its waves may go their own way.)
  float windy = uSea > 0.5 ? max(uWind, uSeaFloor) : uWind;
  vec2 drift = (along * uCurrent * uGrid * 0.9 + (uSea > 0.5 ? uSwellDir : uWindDir) * uGrid * (0.04 + 0.3 * windy) * uStill) * ${FLOW_CYCLE.toFixed(2)};
  float phase = noise(vWorld / (uGrid * ${FLOW_PHASE.span.toFixed(1)})) * ${FLOW_PHASE.amount.toFixed(2)}, pa = fract(uTime / ${FLOW_CYCLE.toFixed(2)} + phase), pb = fract(pa + 0.5), wa = 1.0 - abs(2.0 * pa - 1.0), wb = 1.0 - wa;
  // A fall: it comes down to the line where it lands, near its foot, a strong one thrown a little further out; below that is the pool it lands in.
  float land = mix(0.78, 0.86, uStrength), way = 0.0, landed = 0.0;
  if (uStreak > 0.5) { way = clamp((dot(vWorld, uDown) - uRun.x) / max(1.0, uRun.y - uRun.x), 0.0, 1.0) + (noise(vWorld / (uGrid * 0.7)) - 0.5) * 0.06; landed = smoothstep(land - 0.025, land + 0.05, way); }
  vec2 slope = waves(4.6 * uSwell, drift * 0.55, pa, pb, wa, wb, 0.0) * (0.035 + 0.09 * windy) + waves(1.5 * uSwell, drift, pa, pb, wa, wb, 0.61) * (0.05 + 0.16 * windy);
#if FULL
  slope += waves(0.48 * uSwell, drift * 1.5, pa, pb, wa, wb, 0.23) * (0.025 + 0.2 * windy);
#endif
  if (landed > 0.0) {
    // The pool's own waves, round and slow, carried gently on from where it lands.
    vec2 roll = uDown * uGrid * (0.25 + 0.35 * uStrength) * ${FLOW_CYCLE.toFixed(2)};
    vec2 big = vWorld / (uGrid * 1.5) + 0.61, fine = vWorld / (uGrid * 0.48) + 0.23;
    vec2 pool = ((texture2D(uWaves, big - roll * pa / (uGrid * 1.5)).xy * 2.0 - 1.0) * wa + (texture2D(uWaves, big - roll * pb / (uGrid * 1.5) + 0.37).xy * 2.0 - 1.0) * wb) * 0.11
      + ((texture2D(uWaves, fine - roll * pa / (uGrid * 0.48)).xy * 2.0 - 1.0) * wa + (texture2D(uWaves, fine - roll * pb / (uGrid * 0.48) + 0.37).xy * 2.0 - 1.0) * wb) * 0.09;
    slope = mix(slope, pool, landed);
  }
  slope *= (1.0 + 0.7 * flowed.z * min(uCurrent, 2.0) * (1.0 - landed)) * (0.45 + 0.55 * smoothstep(0.0, 0.5, deep)) * calm * uRough;
  float rough = length(slope), crest = 0.0, swell = 0.0;
  float depth = flowed.x, bore = 0.0, spray = 0.0, surfCrest = 0.0, facing = 1.0;
  vec2 heave = vec2(0.0); // a swell's tilt: it shades the water and bends what is under it, but is too broad to glint, or a whole crest would flash
  if (uSea > 0.5) {
    // The sea: long swells rolling before the wind, shorter ones crossing them, their lines bent a little so none runs straight. Each only ever moves its own way, so nothing shears.
    vec2 w = vWorld / uGrid, one = uSwellDir, two = normalize(uSwellDir + vec2(0.7, -0.4)), three = normalize(uSwellDir + vec2(-0.5, 0.6));
    float bent = noise(w * 0.35) * 3.5, lift = (0.09 + 0.16 * windy) * calm * mix(1.0, 0.4 + 1.1 * uSeaState, uAimed), swellLong = mix(1.0, uSwellLong, uAimed), swellTime = mix(uTime, uSwellClock, uAimed);
    float a1 = dot(w, one) * 1.1 / swellLong - swellTime * 1.05 + bent, a2 = dot(w, two) * 1.9 / swellLong - swellTime * 1.4 + bent * 0.7, a3 = dot(w, three) * 3.1 / swellLong - swellTime * 1.8 + bent * 0.4;
    heave = (one * cos(a1) + two * cos(a2) * 0.6 + three * cos(a3) * 0.35) * lift * (0.35 + 0.65 * smoothstep(0.0, 0.8, mask.b));
    swell = pow(0.5 + 0.5 * sin(a1), 8.0) + 0.5 * pow(0.5 + 0.5 * sin(a2), 10.0);
    // Coming in over the shallows, as real waves do. Slowed by them, the crests swing round to lie along the shore. They crowd and steepen as it shoals, in sets, one surface, so where they meet they are simply one.
    vec2 e = vec2(uGrid * 0.3) / uBox.zw, toDeep = vec2(texture2D(uFlow, uv + vec2(e.x, 0.0)).r - texture2D(uFlow, uv - vec2(e.x, 0.0)).r, texture2D(uFlow, uv + vec2(0.0, e.y)).r - texture2D(uFlow, uv - vec2(0.0, e.y)).r);
    float grade = length(toDeep), surf = (1.0 - smoothstep(0.55, 0.95, depth)) * smoothstep(0.002, 0.02, grade); toDeep /= max(grade, 0.001);
    // Waves from one side break on the shore they run into, and hardly lap the one they left.
    facing = mix(1.0, mix(0.1, 1.0, smoothstep(-0.25, 0.55, -dot(uSwellDir, toDeep))), uAimed);
    heave *= 1.0 - surf;
    // (All of this turned off the grid and bent: noise on the grid runs in straight lines, which would cut a wave off square.)
    vec2 turnA = vec2(w.x * 0.8 - w.y * 0.6, w.x * 0.6 + w.y * 0.8), turnB = vec2(w.x * 0.38 + w.y * 0.92, w.y * 0.38 - w.x * 0.92), bentA = turnA + (noise(turnB * 1.1) - 0.5) * 0.6;
    float shoal = sqrt(depth + 0.02), wander = noise(turnA * 0.22) * 2.2 + noise(turnB * 0.7 + 4.0) * 0.6, phase = mix(shoal * 26.0 + uTime * 1.25, 6.28318 * (uWaveClock - dot(w, one) / uWaveGap), uAimed) + wander;
    float sets = 0.55 + 0.45 * sin(uTime * 0.19 - shoal * 2.0 + noise(w * 0.16) * 4.0), rip = smoothstep(0.2, 0.62, noise(vec2(w.x * 0.8 - w.y * 0.6, w.x * 0.6 + w.y * 0.8) * 0.28 + 7.0));
    heave -= toDeep * sin(phase) * (0.05 + 0.13 * (1.0 - depth)) * (0.6 + 0.4 * windy) * surf * sets * calm * facing;
    surfCrest = pow(0.5 + 0.5 * cos(phase), 1.0 + 3.0 * (1.0 - depth)) * surf * sets * facing;
    // Where it gets too shallow they break: foam along the wave's front, running in with it, trailing away behind.
    float behind = fract((phase + (noise(bentA * 2.4) - 0.5) * 0.85 + (noise(turnB * 6.5 + bentA) - 0.5) * 0.5 + (noise(bentA * 17.0) - 0.5) * 0.28) / 6.28318), breaking = (1.0 - smoothstep(0.34, 0.62, depth)) * smoothstep(0.02, 0.1, depth);
    bore = max(pow(1.0 - smoothstep(0.0, 0.72, behind), 1.5), smoothstep(0.965, 1.0, behind)) * breaking * (0.45 + 0.55 * sets) * (0.5 + 0.5 * rip) * calm * (1.0 - uAimed);
    // Spray torn off the crest, on whichever side of it the wind blows to: seawards behind it, or ashore ahead of it.
    float blown = dot(uWindDir, toDeep);
    spray = max(exp(-behind * 5.0) * max(blown, 0.25), smoothstep(0.86, 0.985, behind) * max(-blown, 0.25)) * breaking * (0.45 + 0.55 * sets) * (0.5 + 0.5 * rip) * calm * (1.0 - uAimed) * (0.35 + 0.65 * windy);
  }
#if FULL
  if (landed > 0.0) {
    // Where it hits, each stretch of the fall throws out rings across the pool, in the water's real surface, so they bend what is under them and catch the light.
    float side = dot(vWorld, vec2(-uDown.y, uDown.x)) / uGrid, from = (dot(vWorld, uDown) - (uRun.x + (uRun.y - uRun.x) * land)) / uGrid, row = floor(side / 0.9);
    for (float i = -1.0; i <= 1.0; i += 1.0) for (float n = 0.0; n < 2.0; n += 1.0) {
      float c = row + i, h = fract(sin(c * 127.1 + n * 61.7) * 43758.5), age = fract(uTime * (0.32 + 0.2 * h) + h * 3.7 + n * 0.5);
      vec2 p = vec2(side - (c + 0.2 + 0.6 * h) * 0.9, from - (h - 0.5) * 0.12);
      float d = length(p), out_ = d - age * 1.5, ring = exp(-out_ * out_ / 0.012) * (1.0 - age) * (1.0 - age) * landed;
      crest = max(crest, ring); slope += ring * sin(out_ * 30.0) * 0.35 * p / max(d, 0.01);
    }
  }
#endif
#if FULL
  for (int i = 0; i < ${MOST_RINGS}; i++) {
    vec4 r = uRings[i]; float s = uTime - r.z; if (s < 0.0 || s > ${RING_LIFE.toFixed(1)}) continue;
    vec2 p = vWorld - r.xy; float d = length(p), g = uGrid * r.w, off = d - s * g * 0.95, wid = g * 0.34;
    if (off > g * 0.4 || off < -wid * 3.0) continue;
    slope += exp(-pow((off + g * 0.25) / wid, 2.0)) * exp(-s * 1.2) * sin(off * 26.0 / g) * 0.5 * p / max(d, 0.001);
  }
#endif
  // Breaking on rocks, seen from above: a smooth, lighter bulge piled up ahead of each, muted foam breaking in ragged clumps on
  // its face, peeling off its flanks into a V that spreads and soon fades, slack darker water right behind it, eddies where the two
  // sides close. Harder, wider and longer as it runs faster. Never over the rock: there only a darker wet band where the water hits.
  float rockPale = 0.0, rockDark = 0.0, rockFoam = 0.0, rockCrest = 0.0, rockSolid = 0.0, rockBand = 0.0, rockHug = 0.0;
  if (uRockOn > 0.5) {
    vec2 rockTop = vec2(uv.x, uv.y * 0.5), rockLow = rockTop + vec2(0.0, 0.5);
    vec4 rock = texture2D(uRock, rockTop), lee = texture2D(uRock, rockLow);
    vec2 re = vec2(uGrid * 0.12) / uBox.zw * vec2(1.0, 0.5), rockWay = length(along) > 0.01 ? normalize(along) : vec2(0.0), rockSide = vec2(-rockWay.y, rockWay.x);
    vec2 toRock = vec2(texture2D(uRock, rockTop + vec2(re.x, 0.0)).r - texture2D(uRock, rockTop - vec2(re.x, 0.0)).r, texture2D(uRock, rockTop + vec2(0.0, re.y)).r - texture2D(uRock, rockTop - vec2(0.0, re.y)).r);
    float toLength = length(toRock); toRock = toLength > 0.0005 ? toRock / toLength : vec2(0.0);
    // (Above 0 the rock lies downstream of here: the water runs into it.)
    float rockFacing = dot(toRock, rockWay), run = uRockRun, power = smoothstep(0.05, 1.0, run), near = rock.r, upstream = smoothstep(0.0, 0.45, rockFacing) * step(0.002, near);
    float off = 0.9 * (1.0 - sqrt(near)); // squares from the rock
    rockSolid = smoothstep(0.32, 0.68, rock.b);
    rockBand = lee.b * rockSolid * (0.3 + 0.2 * power) * calm;
    float arm = rock.g, pocket = lee.r, eddy = lee.g, bulge = lee.b * (1.0 - rockSolid) * (0.55 + 0.45 * power);
    vec2 rw = vWorld / uGrid;
    // A bank the current runs into breaks it too, a little: only at the water's edge, only where it turns into it.
    vec2 me = vec2(uGrid * 0.2) / uBox.zw, inward = vec2(texture2D(uMask, uv + vec2(me.x, 0.0)).g - texture2D(uMask, uv - vec2(me.x, 0.0)).g, texture2D(uMask, uv + vec2(0.0, me.y)).g - texture2D(uMask, uv - vec2(0.0, me.y)).g);
    float bank = length(inward) > 0.002 ? smoothstep(0.15, 0.55, -dot(normalize(inward), rockWay)) * (1.0 - smoothstep(0.0, 0.35, mask.g)) * smoothstep(0.3, 1.0, run) * 0.6 : 0.0;
    slope *= 1.0 - pocket * 0.85;
    rockPale = bulge * 0.85 * calm;
    rockDark = pocket * (0.17 + 0.15 * power) * calm;
    float shed = (1.0 - abs(rockFacing)) * (1.0 - smoothstep(0.04, 0.22, off)) * step(0.002, near);
    // The foam is carried down each rock's own wake: its place there (squares down the way the water runs past that rock, and off
    // its middle line) comes with the picture, so it streams straight down the wake and never shears where the river bends.
    // Water no rock's wake reaches (a bank) has the map's own place, drifting slowly.
    float framed = step(0.003, rock.a);
    // (Where two rocks' wakes meet, or a wake ends, its place jumps; read across the jump it would squeeze the foam into squiggles,
    // so the foam fades out there instead: a fifth of a square either way, it should move a fifth at most.)
    vec2 seamStep = vec2(uGrid * 0.1) / uBox.zw * vec2(1.0, 0.5);
    float seamJump = max(max(abs(texture2D(uRock, rockTop + vec2(seamStep.x, 0.0)).a - texture2D(uRock, rockTop - vec2(seamStep.x, 0.0)).a), abs(texture2D(uRock, rockTop + vec2(0.0, seamStep.y)).a - texture2D(uRock, rockTop - vec2(0.0, seamStep.y)).a)) * ${(255 * FRAME.span / 254).toFixed(3)}, max(abs(texture2D(uRock, rockLow + vec2(seamStep.x, 0.0)).a - texture2D(uRock, rockLow - vec2(seamStep.x, 0.0)).a), abs(texture2D(uRock, rockLow + vec2(0.0, seamStep.y)).a - texture2D(uRock, rockLow - vec2(0.0, seamStep.y)).a)) * ${FRAME.side.toFixed(1)});
    float seam = smoothstep(0.32, 0.55, seamJump);
    vec2 wake = vec2((rock.a * 255.0 - 1.0) / 254.0 * ${FRAME.span.toFixed(1)} + ${FRAME.from.toFixed(1)}, (lee.a - 0.5) * ${FRAME.side.toFixed(1)});
    // (Its clock goes round every ${ROCK_LOOP} s; for the first two seconds of a round it fades in over the end of the last, so the foam never jumps.)
    float rockClock = mod(uTime, ${ROCK_LOOP.toFixed(1)});
    vec4 flowing = rockFoamFlow(rockClock, framed, wake, rw, run, power, upstream, off, shed, arm, eddy, bank, rockSolid, seam);
    if (rockClock < 2.0) flowing = mix(rockFoamFlow(rockClock + ${ROCK_LOOP.toFixed(1)}, framed, wake, rw, run, power, upstream, off, shed, arm, eddy, bank, rockSolid, seam), flowing, rockClock / 2.0);
    rockFoam = flowing.x; rockCrest = flowing.y;
    // (The whirls twist what is seen through them; the lee is calm. The bulge bends nothing: bent, the water's glints read as glass.)
    slope += flowing.zw * 0.1 * eddy * calm * (1.0 - uRapids * 0.8);
    rockFoam *= calm * (1.0 - rockSolid); rockCrest *= calm * (1.0 - rockSolid);
    // In rapids the rocks' own streaks and whirls would be a second, different foam over the rapids' own: none of it stays, and
    // the rock heaps no white of its own either (Roi: "just remove the foam around the rocks"). Only how near it is (rockHug), so the
    // white's fade at the region's edge leaves no dark moat round a rock cut out of the region.
    if (uRapids > 0.5) {
      float hug = 1.0 - smoothstep(0.08, 0.32, off + (noise(rw * 3.0) - 0.5) * 0.2);
      rockHug = hug * step(0.002, near) * (1.0 - rockSolid);
      rockFoam = 0.0; rockCrest = 0.0;
    }
  }
  // The map seen through it, bent; deep water holds less of its bed and more of its own colour.
  vec2 seen = vWorld + (slope + heave) * uGrid * 0.55 * (0.4 + 0.6 * deep);
  vec3 col;
  if (uBedSize > 0.0) {
    // Its painted floor, sampled twice so it does not read as a repeat. A painted water floor gives only its colour (the blurred picture): its waves are drawn in it, and these are the real ones. A floor under the water keeps its detail.
    vec2 tile = seen / uBedSize; float blur = uBedColour > 0.5 ? 7.0 : 0.0;
    col = mix(texture2D(uBed, tile, blur).rgb, texture2D(uBed, vec2(tile.y, -tile.x) * 0.93 + 0.37, blur).rgb, smoothstep(0.38, 0.62, noise(seen / (uGrid * 3.0))));
  } else {
    col = texture2D(uMap, clamp((seen - uMapRect.xy) / uMapRect.zw, 0.0, 1.0)).rgb;
    col = mix(col, col * vec3(0.72, 0.86, 0.9) + vec3(0.004, 0.016, 0.022), deep * 0.55 * calm);
  }
  if (uDepthTint > 0.5) {
    // A clear sea: pale turquoise over the shallows to deep blue offshore, unevenly over the bottom.
    vec2 w = vWorld / uGrid;
    float clear = clamp((uSea > 0.5 ? depth : deep) * 1.15 + (noise(w * 0.3 + 3.0) * 0.6 + noise(w * 0.9) * 0.25 - 0.42) * 0.42, 0.0, 1.0);
    col = mix(col, mix(mix(vec3(0.42, 0.78, 0.76), vec3(0.06, 0.5, 0.56), smoothstep(0.0, 0.5, clear)), vec3(0.025, 0.25, 0.37), smoothstep(0.42, 1.0, clear)), 0.92 * calm);
  }
  if (uSea > 0.5) {
    // Sea water: its own colour over what lies under it, paler over the shallows, dark in its troughs and lit along its crests.
    float shallow = 1.0 - smoothstep(0.08, 0.85, depth);
    col = mix(col, mix(vec3(0.02, 0.11, 0.17), vec3(0.09, 0.4, 0.41), shallow * shallow), 0.62 * min(1.0, uDepthHold) * calm * (1.0 - uDepthTint));
    col *= 1.0 + (min(swell, 1.0) * mix(0.28, 0.1 + 0.42 * uSeaState, uAimed) * (1.0 - shallow) - 0.06 + surfCrest * 0.2) * calm;
    // Air on the water, however light, the way the waves go: fine ripples across it, soft bands in time with the waves, and gusts drifting over as darker, ruffled patches. All of it slow.
    if (uAimed > 0.5) {
      vec2 air = vWorld / uGrid - (uBox.xy + uBox.zw * 0.5) / uGrid;
      float airGrain = clamp(uGrid / 70.0, 1.0, 3.0), airAlong = dot(air, uSwellDir), airAcross = dot(air, vec2(-uSwellDir.y, uSwellDir.x));
      float ripples = noise(vec2(airAcross * 3.0 * airGrain, airAlong * 9.0 * airGrain - uTime * 0.7)) * 0.6 + noise(vec2(airAcross * 7.0 * airGrain + uTime * 0.2, airAlong * 19.0 * airGrain - uTime * 1.1)) * 0.4;
      float gust = smoothstep(0.5, 0.74, noise(vec2(airAcross * 0.42 + 3.0, airAlong * 0.3 - uTime * 0.12)) * 0.7 + noise(vec2(airAcross * 1.1 + 8.0, airAlong * 0.8 - uTime * 0.3)) * 0.3);
      float band = sin(6.28318 * (uWaveClock - (airAlong + (noise(air * 0.1 + 1.0) - 0.5) * 3.2) / uWaveGap));
      col *= 1.0 + (band * (0.04 + 0.03 * uSeaState) + (ripples - 0.5) * (0.11 + 0.1 * uSeaState) * (1.0 + 0.9 * gust) - gust * 0.09 * (1.0 - 0.5 * uSeaState)) * calm;
    }
  }
  // Fish, under it all: bent by the waves as the bed is, soft, fainter the deeper, each with its shadow on the bed just off it; the light, the glare and the foam all go over them.
  for (int i = 0; i < ${MOST_FISH}; i++) {
    if (float(i) >= uFishCount) break;
    vec4 fish = uFish[i]; vec2 off = seen - fish.xy;
    if (dot(off, off) > fish.w * fish.w * 2300.0) continue;
    float hazy = uSea > 0.5 ? depth : deep, soft = 1.2 + 1.6 * hazy;
    if (uFishLookOn > 0.5) {
      // its painted picture seen through the water: its shadow on the bed, then the fish itself, its colours sunk toward the water's
      col *= 1.0 - 0.34 * fishLookAt(off - vec2(0.055, 0.075) * uGrid, fish, uFishSwing[i]).a * uFishDim * calm;
      vec4 look = fishLookAt(off, fish, uFishSwing[i]); vec3 own = look.rgb / max(look.a, 0.001);
      col = mix(col, own * mix(vec3(0.82, 0.9, 0.9), vec3(0.4, 0.52, 0.54), 0.3 + 0.5 * hazy) * (col / max(0.001, dot(col, vec3(0.33))) * 0.12 + 0.78), look.a * uFishDim * (1.0 - 0.45 * hazy) * calm);
    } else {
      col *= 1.0 - 0.34 * fishShape(off - vec2(0.055, 0.075) * uGrid, fish, uFishSwing[i], soft + 2.6) * uFishDim * calm;
      col = mix(col, col * vec3(0.24, 0.3, 0.32), fishShape(off, fish, uFishSwing[i], soft) * uFishDim * (1.0 - 0.45 * hazy) * calm);
    }
  }
  // Deep water: its own dark, thickest away from the bank, between the eye and the bed and fish; its light and foam go over it.
  col = mix(col, vec3(0.012, 0.055, 0.075), uDepthDark * smoothstep(0.0, 0.6, mask.g) * calm);
  // How much sun or moon gets here, past walls, roofs and trees.
  float sunHere = uSun * sunReach(vWorld);
  // A low sun's sky lying on the water: warmer the lower it stands.
  float evening = clamp((0.62 - uSunColor.b) / 0.45, 0.0, 1.0) * sunHere;
  col = mix(col, col * vec3(1.3, 0.95, 0.74) + vec3(0.075, 0.03, 0.0), evening * 0.4);
  // What stands over the water: its shadow lies away from the sun, longer as the sun gets low, trembling with the waves, and takes the sun off what is under it, glitter and all; and it is dark right under it, whatever the sun does.
  float overShade = 0.0, overUnder = 0.0, overStained = 0.0; vec2 overAt = vWorld;
  if (uOverOn > 0.5) {
    vec2 toward = uToSun * uOverLift * (1.0 + 1.6 * clamp((0.62 - uSunColor.b) / 0.45, 0.0, 1.0)) + (slope + heave) * uGrid * 0.14;
    vec4 over = texture2D(uOver, (vWorld + toward - uBox.xy) / uBox.zw);
    float code = floor(over.b * 255.0 / 8.0 + 0.5), overKind = floor(code / 2.0);
    overAt = vWorld + toward;
    overShade = over.r * overPattern(overAt, overKind, code - overKind * 2.0) * (0.25 + 0.75 * uSun);
    if (overKind > 6.5 && overKind < 7.5) overStained = over.r;
    overUnder = max(texture2D(uOver, uv).g * 0.6, texture2D(uOver, uv + uToSun * uGrid * 0.24 / uBox.zw).g * 0.75);
    sunHere *= 1.0 - min(1.0, overShade * 2.2) * 0.92;
  }
  // The sky on what tilts away from the eye.
  vec3 n = normalize(vec3(-slope, 1.0));
  col += mix(vec3(0.4, 0.46, 0.5), uSunColor, 0.35) * smoothstep(0.02, 0.24, rough) * 0.1 * (0.25 + 0.75 * sunHere);
  // Each wave lit on the side toward the light and dark on the other, so it can be seen moving wherever the glare is not.
  col *= 1.0 + clamp(dot(slope + heave * (uSea > 0.5 ? 0.55 : 1.6), uToSun) * 2.4, -0.34, 0.34) * (0.3 + 0.7 * sunHere) * (uStreak > 0.5 ? 0.3 : 1.0);
  // Glare: a long path lying toward the light, tightest across it; what the waves tilt into that path flashes.
  vec2 rel = (vWorld - uGlare) / (uGrid * 5.0), across = vec2(-uToSun.y, uToSun.x);
  float face = normalize(vec3(-slope * 1.5 - uToSun * dot(rel, uToSun) * 0.28 - across * dot(rel, across) * (uSea > 0.5 ? 2.6 : 1.4), 1.0)).z;
  // (Falling water is too broken to hold a long glare.)
  if (uSea > 0.5) {
    // Glitter is the waves themselves: a wavelet flashes while it is tilted just so, sending the sun to the eye. Wavelets lie across the way to the sun, so the flashes are slivers lying across its path, of every size. Mid-path most faces do it and they run together into one bright sheet; further out only the steep ones, so it breaks into ribbons, then single flecks. Calm gathers it tight, a gale throws it wide.
    float gust = clamp(uWind, 0.0, 1.0);
    vec2 away = uToSun * dot(rel, uToSun) * 0.22 + across * dot(rel, across) * (1.6 - 0.5 * gust);
    if (length(away) < 1.2 + gust && sunHere > 0.0) {
    vec2 lying = vec2(dot(vWorld, uToSun), dot(vWorld, across)) / uGrid, drifted = vec2(dot(uWindDir, uToSun), dot(uWindDir, across)) * uTime;
    // (Bent, and at sizes that never line up, or the wave map's repeats show as rows.)
    vec2 bent_ = lying + (vec2(noise(lying * 0.7), noise(lying * 0.7 + 9.0)) - 0.5) * 0.55 + (vec2(noise(lying * 2.3 + 4.0), noise(lying * 2.3 + 13.0)) - 0.5) * 0.12;
    vec2 broad = bent_ * vec2(1.9, 0.83) + drifted * vec2(0.8, 0.3), fine_ = bent_ * vec2(5.1, 2.2) - drifted * vec2(1.6, 0.6) + 0.37;
    vec2 wavelet = ((texture2D(uWaves, broad).xy * 2.0 - 1.0) + (texture2D(uWaves, fine_).xy * 2.0 - 1.0) * 0.6) * (0.5 + 0.75 * gust) * calm;
    float core = 1.0 - smoothstep(0.0, 0.3 + 0.2 * gust, length(away));
    // Some stretches of water are catching it and some not, so it comes in drifts.
    float catching = smoothstep(0.3, 0.7, noise(lying * 0.9 + drifted * 0.08) * 0.6 + noise(lying * 2.7 - drifted * 0.15) * 0.4);
    float reach = (0.036 + 0.075 * catching + 0.13 * core * core) * (1.0 + 0.6 * gust);
    float miss = length(slope * (1.3 - 0.7 * gust) + heave * 0.55 + wavelet + away), flash = smoothstep(reach, reach * 0.15, miss); flash *= sqrt(flash);
    // White where it burns, the sun's own colour as it thins, so a low sun lays down gold. Soft to its bright middle, not cut out.
    col = mix(col, mix(uSunColor, vec3(1.0), (0.1 + 0.55 * core) * uSunColor.b), min(1.0, flash * (0.8 + 0.35 * core) * sqrt(sunHere)));
    }
    col += mix(uSunColor, vec3(0.62, 0.8, 1.0), 0.45 * uSunColor.b) * (pow(face, 60.0) * 0.11 + pow(face, 27.0) * 0.035) * sunHere;
  } else col += uSunColor * (pow(face, 520.0) * 0.28 + pow(face, 27.0) * 0.012) * sunHere * (uStreak > 0.5 ? 0.35 : 1.0);
  // A flame near: glints on the waves, the way it lies.
  for (int i = 0; i < ${MOST_LIGHTS}; i++) {
    if (float(i) >= uLightCount) break;
    vec2 off = uLights[i].xy - vWorld; float dist = length(off), far = dist / uLights[i].z;
    if (far >= 1.0) continue;
    float faces = normalize(vec3(-slope * 1.5 - off / max(dist, 1.0) * min(0.45, far * 1.3), 1.0)).z, near = (1.0 - far) * (1.0 - far) * uLights[i].w;
    col += uLightColors[i] * (pow(faces, 300.0) * 2.4 + pow(faces, 30.0) * 0.12) * near;
  }
#if FULL
  // Small water lapping at the bank.
  float lap = (sin(deep * 26.0 + uTime * (1.1 + 1.6 * uWind) + noise(vWorld / (uGrid * 0.5)) * 9.0) * 0.5 + 0.5) * smoothstep(0.45, 0.7, noise(vWorld / (uGrid * 0.7) + uTime * 0.05));
  col += vec3(0.5, 0.54, 0.55) * smoothstep(0.7, 1.0, lap) * (1.0 - smoothstep(0.1, 0.75, deep)) * mask.r * 0.07 * (0.25 + 0.75 * max(sunHere, min(1.0, uLightCount))) * calm;
#endif
  // The sea's own shore. With a beach: a waterline that wanders in from the region's edge, so no straight side of the region shows, with a tide that breathes a little, and sand up to it, darkening as it nears the water. Without one the region's edge is its shore, and the water goes all the way to it.
  float seaEdge = 1.0, afloat = 1.0, offshore = 1.0, swashed = 1.0, waterline = 0.04;
  if (uSea > 0.5) {
    vec2 w = vWorld / uGrid;
    float line = uBeach > 0.5 ? shoreLine(w, mask.b) : mask.g, tide = uBeach > 0.5 ? 0.19 + sin(uTime * 0.22) * 0.012 : 0.02;
    float lap = tide + sin(uTime * 0.7 + noise(w * 1.1) * 6.0) * 0.012, under = smoothstep(lap, lap + 0.2, line);
    // What foam may be where. Breakers and spray only on the water, whitecaps only out past the shallows; only a wave already running in goes on up the wet sand, and never onto the dry.
    waterline = lap; afloat = smoothstep(lap, lap + 0.05, line); offshore = smoothstep(lap + 0.25, lap + 0.55, line); swashed = smoothstep(lap - 0.08, lap - 0.03, line);
    if (uBeach > 0.5) {
    // Dry sand: soft drifts of paler and darker, with only the faintest fine grain, turned off the grid so it can't weave.
    vec2 turned = vec2(w.x * 0.8 - w.y * 0.6, w.x * 0.6 + w.y * 0.8);
    float drift = noise(turned * 0.9) * 0.5 + noise(turned * 2.6 + 4.0) * 0.32 + noise(turned * 7.0 + 9.0) * 0.18, fineSand = noise(turned * 17.0) * 0.6 + noise(turned.yx * 39.0 + 2.0) * 0.4;
    vec3 sand = mix(vec3(0.54, 0.46, 0.33), vec3(0.73, 0.64, 0.47), drift) * (0.965 + 0.07 * fineSand);
    if (uSandSize > 0.0) { vec2 tile = vWorld / uSandSize; sand = mix(texture2D(uSand, tile).rgb, texture2D(uSand, vec2(tile.y, -tile.x) * 0.93 + 0.37).rgb, smoothstep(0.38, 0.62, noise(turned * 0.8))) * (0.86 + 0.28 * drift); }
    // Wet near the water: dark and a little glossy, the sky's blue in it.
    float wet = smoothstep(tide + 0.0, tide - 0.1 - 0.05 * noise(w * 2.2), line);
    sand = mix(sand * vec3(0.5, 0.49, 0.47) + vec3(0.01, 0.018, 0.025), sand, wet);
    // Over the shallows the sand shows through, fading out as the water deepens.
    vec3 shallows = mix(sand * vec3(0.72, 0.9, 0.9) + vec3(0.01, 0.04, 0.045), col, under);
    col = mix(sand, shallows, smoothstep(lap - 0.008, lap + 0.012, line));
    }
    // The thin lip of the water, always coming and going.
    col = mix(col, vec3(0.84, 0.88, 0.88), (1.0 - smoothstep(0.0, 0.011, abs(line - lap - 0.005))) * (0.35 + 0.5 * smoothstep(0.3, 0.6, noise(w * 7.0 + uTime * 0.25))) * calm);
    // Into the land: broken up, not a line.
    if (uBeach > 0.5) { vec2 turned = vec2(w.x * 0.8 - w.y * 0.6, w.x * 0.6 + w.y * 0.8); seaEdge = smoothstep(0.0, (0.06 + 0.09 * uSoft) * (0.65 + 0.7 * noise(turned * 1.4)), mask.b + mask.b * (noise(turned * 6.0) - 0.5) * 0.5); }
  }
  // (A screen lift, not a multiply: the water's own glints under it stay as they were instead of burning into white shards.)
  col = mix(col, 1.0 - (1.0 - col) * vec3(0.8, 0.74, 0.76), rockPale) * (1.0 - rockDark);
  // Where it runs hard it breaks white: flat on top of the water, after its light, as foam has no waves of its own.
  if (uFoam > 0.0) {
    // Foam: soft clots of bubbles. A fall has it only at its foot, where it lands, boiling in place; the stronger the stream the further up it reaches.
    float clots, foam = 0.0, foamTone = 1.0;
    if (uStreak > 0.5) {
      vec2 at = vWorld / (uGrid * 0.22);
      clots = noise(at + uTime * vec2(0.3, 0.2)) * 0.55 + noise(at * 2.2 + 11.0 - uTime * vec2(0.25, 0.4)) * 0.3 + noise(at * 4.9 + 23.0 + uTime * vec2(-0.4, 0.3)) * 0.15;
      // Where the water hits it churns white; from there it rides out on the rings and thins away down the pool.
      float wide = 0.025 + 0.035 * uStrength + (noise(vWorld / (uGrid * 0.55)) - 0.5) * 0.04, band = way < land ? exp(-pow((way - land) / 0.012, 2.0)) : exp(-pow((way - land) / max(0.01, wide), 2.0));
      float thick = (band * (0.9 + 0.4 * uStrength) + crest * 0.8 + landed * 0.05) * (0.3 + 2.2 * (clots - 0.35)) * uFoam;
      foam = 0.0;
      if (thick > 0.01) {
        // Bubbles as specks of two sizes, soft and filled, packing together into white where it is thick, with a few gaps left.
        vec2 wander = (vec2(noise(vWorld / (uGrid * 0.3)), noise(vWorld / (uGrid * 0.3) + 17.0)) - 0.5) * 0.5;
        vec2 big = bubbles(vWorld / (uGrid * 0.075) + wander, uTime);
        float specks = smoothstep(0.34, 0.14, big.x);
#if FULL
        vec2 small = bubbles(vWorld / (uGrid * 0.032) + wander * 2.0 + 5.0, uTime * 1.3);
        specks = max(specks, smoothstep(0.36, 0.16, small.x) * 0.85);
        foam = mix(specks * smoothstep(0.04, 0.4, thick), 1.0 - smoothstep(0.2, 0.08, small.x) * 0.35 * (1.0 - smoothstep(0.7, 1.2, thick)), smoothstep(0.45, 0.95, thick));
#else
        foam = mix(specks * smoothstep(0.04, 0.4, thick), 0.9, smoothstep(0.45, 0.95, thick));
#endif
      }
    } else {
      vec2 at = vWorld / (uGrid * 0.2), byA = at - drift * pa / (uGrid * 0.2), byB = at - drift * pb / (uGrid * 0.2) + 7.3;
      clots = (noise(byA) * 0.6 + noise(byA * 2.3 + 11.0) * 0.4) * wa + (noise(byB) * 0.6 + noise(byB * 2.3 + 11.0) * 0.4) * wb;
      if (uSea > 0.5) {
        // Surf: lines running in to the shore, breaking as they come, and whitecaps on the swells as the wind rises.
        float surf = sin(mask.b * 20.0 + uTime * (1.0 + 0.8 * windy) + noise(vWorld / (uGrid * 1.3)) * 6.0) * 0.5 + 0.5;
        vec2 w = vWorld / uGrid; float run = dot(w, uSwellDir), wide = dot(w, vec2(-uSwellDir.y, uSwellDir.x));
        // Whitecaps: short streaks along the crests, here and there.
        float streak = noise(vec2(run * 9.0 - uTime * 1.2, wide * 1.9)), here = smoothstep(0.5, 0.68, noise(vec2(wide * 0.9 + 3.0, run * 0.5 - uTime * 0.15)));
        float caps = smoothstep(0.7, 0.86, streak) * here * smoothstep(0.55, 1.05, swell) * (0.1 + 0.2 * uWind);
        // Waves up the shore: each comes in whole and draws back, a stretch of shore at a time, its foam going with it, breaking up into lace behind its front. The distance from the shore wanders, so no line follows the region's edge.
        float shoreAway = uBeach > 0.5 ? shoreLine(w, mask.b) : mask.b, merged = 1.25, power = 0.0, strike = 0.0;
        // All the waves make one surface: where they meet, their fronts run together into one line, and so does their foam, nothing drawn over anything.
        if (uAimed < 0.5) for (float i = 0.0; i < 2.5; i += 1.0) {
          float every = (9.0 + i * 4.0) / (0.75 + 0.5 * uWind), at = uTime / every + i * 0.37, u = fract(at), seed = floor(at) + i * 7.0, size = 0.55 + 0.45 * fract(sin(seed * 12.9) * 437.5), left = swashFoam(u);
          float lobe = smoothstep(0.22, 0.78, noise(w * 0.42 + seed * 3.1)), front = mix(1.25, mix(1.0, 0.12, swashRun(u) * size * (0.35 + 0.65 * lobe)), smoothstep(0.0, 0.25, left));
          merged = waveJoin(merged, front, 0.16);
          power = 1.0 - (1.0 - power) * (1.0 - left * exp(-pow((shoreAway - front) / 0.32, 2.0)));
          // Where a wave reaches the shore it strikes: late in its run, along its front, in bursts here and there, different ones each wave.
          float rush = smoothstep(0.12, 0.3, u) * (1.0 - smoothstep(0.42, 0.6, u)) * smoothstep(0.35, 0.65, noise(vec2(w.x * 0.8 - w.y * 0.6, w.x * 0.6 + w.y * 0.8) * 1.3 + seed * 5.3));
          strike = max(strike, rush * size * exp(-pow((shoreAway - front) / 0.08, 2.0)));
        }
        float off = shoreAway - merged, wash = 0.0;
        if (off >= -0.03 && power > 0.002) {
          float gaps = smoothstep(0.3, 0.62, noise(w * 1.1 + uTime * vec2(0.03, -0.02)) + 0.2 * power), reach = noise(w * 0.42 + 9.0);
          // (Well out, the distance from the shore stops counting: no wash there, only near land.)
          wash = power * gaps * smoothstep(-0.03, 0.0, off) * pow(1.0 - smoothstep(0.0, 0.26 + 0.24 * reach, off), 1.4) * (1.0 - smoothstep(0.62, 0.86, mask.b));
        }
        // All of it is one foam: however many waves made it, it is one web, only as new as the newest of them. The water it has just churned stays paler for a while.
        caps *= offshore; wash *= swashed; bore *= afloat; spray *= afloat;
        // Only at the very waterline: out on the water nothing has hit anything yet.
        strike *= (1.0 - smoothstep(waterline + 0.02, waterline + 0.15, shoreAway)) * smoothstep(waterline - 0.15, waterline - 0.07, shoreAway);
        spray = max(spray, strike * 0.3);
        // Against a tile the waves break on, a ship's hull: on the side they come from each wave bursts white along it, a stretch at a time, and churned water clings there between them. Its lee, the far side, stays calm.
        float hullBreak = 0.0, hullHit = 0.0;
        if (uHullOn > 0.5) {
          vec2 he = vec2(uGrid * 0.3) / uBox.zw, hullSide = vec2(-uSwellDir.y, uSwellDir.x);
          float hull = texture2D(uHull, uv).r;
          vec2 rise = vec2(texture2D(uHull, uv + vec2(he.x, 0.0)).r - texture2D(uHull, uv - vec2(he.x, 0.0)).r, texture2D(uHull, uv + vec2(0.0, he.y)).r - texture2D(uHull, uv - vec2(0.0, he.y)).r);
          // (Its side faces the waves where the way out from it runs against the way they go.)
          float hullFacing = length(rise) > 0.0005 ? smoothstep(0.0, 0.55, dot(normalize(rise), uSwellDir)) : 0.0;
          float band = smoothstep(0.04, 0.3, hull) * (1.0 - smoothstep(0.62, 0.8, hull));
          hullBreak = band * hullFacing;
          float hullRun = dot(w, uSwellDir) / 2.4 - uTime * (0.22 + 0.18 * windy) + noise(w * 0.6) * 0.35, arrive = fract(hullRun);
          float burst = exp(-arrive * 5.0) * smoothstep(0.3, 0.7, noise(vec2(dot(w, hullSide) * 1.1, floor(hullRun) * 3.7)));
          hullHit = hullBreak * (0.3 + 0.7 * burst) * (0.5 + 0.5 * smoothstep(0.03, 0.4, uSeaState + uWind * 0.5)) * calm;
          spray = max(spray, hullHit * 0.4);
        }
        float fresh = 1.0 - (1.0 - min(caps, 1.0)) * (1.0 - min(wash, 1.0)) * (1.0 - min(bore, 1.0)) * (1.0 - min(strike, 1.0) * 0.5) * (1.0 - min(hullHit, 1.0));
        if (fresh > 0.01) { col = mix(col, col * 0.7 + vec3(0.16, 0.2, 0.2), fresh * 0.5 * min(uFoam, 1.0) * calm); vec2 web = foamWeb(w, fresh); foam = web.x * 0.97 * uFoam; foamTone = web.y; }
        // Waves from one side, as photographs of them show: a sharp bright front, thick foam behind it that ages into lace with holes in it, combed the way it runs, a dark band ahead of the crest and pale water behind. They break on a shore that lies ahead of them, and nowhere else.
        if (uAimed > 0.5) {
          vec2 boxMiddle = (uBox.xy + uBox.zw * 0.5) / uGrid, way = uSwellDir, side = vec2(-way.y, way.x), from = w - boxMiddle;
          float crossing = (abs(way.x) * uBox.z + abs(way.y) * uBox.w) / uGrid, travelled = dot(from, way), toShore = max(0.0, crossing * 0.5 - travelled);
          float shoreAhead = 1.0 - smoothstep(0.5, 0.85, texture2D(uFlow, (vWorld + way * uGrid * max(toShore - 0.15, 0.0) - uBox.xy) / uBox.zw).r);
          float near = max(shoreAhead * (1.0 - smoothstep(0.22, 0.82, toShore / min(crossing * 0.8, 6.5))), (1.0 - smoothstep(0.12, 0.6, depth)) * smoothstep(0.1, 0.7, (facing - 0.1) / 0.9));
          near = max(near, hullBreak);
          float dense = 0.0, front = 0.0, dark = 0.0, milk = 0.0;
          breaker(w, travelled, way, uWaveGap, uWaveClock, 1.0, near, dense, front, dark, milk);
#if FULL
          vec2 slanted = normalize(way + side * 0.13);
          breaker(w, dot(from, slanted), slanted, uWaveGap * 1.43, uWaveClock * 0.71 + 0.4, 4.3, near, dense, front, dark, milk);
#endif
          col *= 1.0 - dark * 0.42 * calm;
          col = mix(col, col * 0.6 + vec3(0.3, 0.42, 0.42), min(1.0, milk) * 0.62 * afloat * calm);
          // The wash on the shore itself, up and back with each wave.
          float washed = 0.5 + 0.5 * sin(uWaveClock * 3.14159 + noise(vec2(dot(w, side) * 0.25, 2.0)) * 5.0), shoreLip = (1.0 - smoothstep(0.0, 0.05 + 0.04 * noise(w * 3.0), abs(shoreAway - waterline - 0.03 - washed * 0.09))) * facing * swashed * uBeach;
          if (dense > 0.003 || front > 0.003 || shoreLip > 0.003) {
            float grain = clamp(uGrid / 70.0, 1.0, 3.0); vec2 grained = w * grain, lying = (vec2(dot(w, side), dot(w, way)) - vec2(0.0, uTime * 0.1)) * grain, turned = lying + (vec2(noise(grained * 1.4 + 3.0), noise(grained * 1.4 + 9.0)) - 0.5) * 0.55 + (vec2(noise(grained * 4.5 + 5.0), noise(grained * 4.5 + 13.0)) - 0.5) * 0.22;
            float cellsLarge = texture2D(uCells, vec2(turned.x * 0.15, turned.y * 0.08)).g, cellsSmall = texture2D(uCells, vec2(turned.x * 0.46 + 0.3, turned.y * 0.27)).g;
            float mottle = noise(turned * 6.0) * 0.55 + noise(turned * 15.0) * 0.45, comb = noise(vec2(lying.x * 9.0, lying.y * 0.9)) * 0.6 + noise(vec2(lying.x * 24.0, lying.y * 2.2)) * 0.4;
            float thick = clamp(min(dense, 1.0) * (0.82 + 0.36 * comb), 0.0, 1.0) * afloat, thin = pow(thick, 0.72);
            float wallsLarge = 1.0 - smoothstep(0.03 + thin * 0.42, 0.09 + thin * 0.75, cellsLarge), wallsSmall = 1.0 - smoothstep(thin * 0.5, thin * 1.02 + 0.03, cellsSmall), lacing = 1.0;
#if FULL
            lacing = mix(0.55, 1.0, 1.0 - smoothstep(thin * 0.45, thin * 1.05 + 0.05, texture2D(uCells, vec2(turned.x * 1.35, turned.y * 0.85 + 0.6)).g));
#endif
            float sheet = max(wallsLarge * smoothstep(0.03, 0.2, thick) * (0.2 + 0.5 * mottle) * smoothstep(0.3, 0.6, noise(turned * 2.2)), wallsSmall * lacing * smoothstep(0.06, 0.34, thick)) * (0.5 + 0.5 * thin) * (0.78 + 0.34 * mottle);
            sheet = 1.0 - (1.0 - min(1.0, sheet)) * (1.0 - min(1.0, front * (0.55 + 0.6 * comb)) * afloat) * (1.0 - shoreLip * (1.0 - smoothstep(0.02, 0.26, cellsSmall)) * (0.5 + 0.5 * mottle) * 0.8);
            foamTone = mix(foamTone, mix(0.84, 1.0, smoothstep(0.25, 0.85, thin) * (0.72 + 0.28 * mottle) + 0.1), sheet);
            foam = 1.0 - (1.0 - foam) * (1.0 - sheet);
          }
        }
        if (strike > 0.01) {
          // The splash: droplets thrown off it, in and out in a moment, and a little mist over it.
          float cells = 24.0 / max(uPix, 1.0), reach = (0.04 + 0.11 * noise(w * 5.0 + uTime * 0.8)) * min(strike * 1.4, 1.0);
          float drops = (1.0 - smoothstep(reach, reach + max(0.05, cells), bubbles(w * 24.0 + 3.0, uTime * 2.6).x)) * (1.0 - smoothstep(0.3, 0.6, cells));
          foam = 1.0 - (1.0 - foam) * (1.0 - drops * min(strike * 1.6, 1.0) * 0.75 * uFoam) * (1.0 - strike * 0.08 * noise(w * 2.1 + uTime * vec2(0.5, -0.4)) * uFoam);
        }
        if (spray > 0.01) {
          // Fine strands running with the wind, going faster than the water, each only for a moment; a little mist among them.
          float down = dot(w, uWindDir), across = dot(w, vec2(-uWindDir.y, uWindDir.x)) + (noise(w * 1.2 + 3.0) - 0.5) * 0.5;
          float strands = noise(vec2(down * 1.3 - uTime * 1.6, across * 26.0)) * noise(vec2(down * 0.5 - uTime * 0.7 + 3.0, across * 9.0 + 9.0));
          foam = 1.0 - (1.0 - foam) * (1.0 - min(spray, 1.0) * smoothstep(0.3, 0.5, strands) * 0.55 * uFoam);
        }
      } else if (uRapids < 0.5) foam = smoothstep(0.2, 0.45, rough) * smoothstep(0.42, 0.62, clots) * uFoam * 0.85;
    }
    if (uRapids > 0.5) {
        // White water, seen from above: broad churning patches that stay where the bed throws them up, dark glassy chutes between them,
        // white crests lying across the current where it stands up in waves, and foam streaming fast down through it all, combed out
        // along the water, with milky, half-clear water round the white.
        // Roi: "the foam needs to go with the river, not be on another layer", and "it breaks instead of smoothly curving". So all of it
        // is laid out by where each place lies down the river and across it (uStream, worked out from the current when the water is
        // built), and carried down it at the water's own pace: it bends with the river, every bend smoothly, and nothing shears.
        // (Laid along the current from the map's place instead, by angle, a bend sheared it into whirls; cut into cells, each its own
        // way, it turned in steps; read at each pixel, it swept into arcs. Bent by the water's waves, its edges went to saw teeth.)
        vec2 w = vWorld / uGrid, way = length(along) > 0.02 ? normalize(along) : uDown, side = vec2(-way.y, way.x);
        float strength = clamp(uFoam / 0.75, 0.0, 1.0), run = length(drift) / uGrid;
        vec2 lies = streamAt(uv), downRiver = vec2(0.0, run);
        // (Carried down on the water's own short loop (pa, pb), blended between the two so they never show as a double picture.)
        vec2 ra = rapidsFoam(lies - downRiver * pa), rb = rapidsFoam(lies - downRiver * pb + 7.3);
        float make = (ra.x * wa + rb.x * wb - 0.5) * (1.0 + 0.6 * (1.0 - abs(wa - wb))) + 0.5, heap = ra.y * wa + rb.y * wb;
        vec4 still = rapidsStill(lies, w);
        // (A fall breaks harder than any river: white nearly all the way down, dark glassy chutes only here and there.)
        float churn = (still.x - 0.5) * 1.25 + 0.55 + (strength - 0.5) * 0.25 + uStreak * 0.35;
        // (All of it fades out raggedly over the last square or so toward the region's edge, bank or open water, or it would stop on
        // a line that follows the outline. The edge as the mask has it is a third of a square deep, which white patches read as a
        // cut: so it is read half a square either way too, and fades over a square.)
        vec2 reach = vec2(uGrid * 0.5) / uBox.zw;
        float edgeDeep = (mask.g + texture2D(uMask, uv + vec2(reach.x, 0.0)).g + texture2D(uMask, uv - vec2(reach.x, 0.0)).g + texture2D(uMask, uv + vec2(0.0, reach.y)).g + texture2D(uMask, uv - vec2(0.0, reach.y)).g) * 0.2;
        float inside = smoothstep(0.05, 0.95, edgeDeep + (noise(w * 0.9 + 41.0) - 0.5) * 0.45) * smoothstep(0.0, 0.3, mask.g);
        // No white of the rocks' own: piled on them and trailing behind, every way it was drawn it read as a ring round the stone, and
        // Roi had it taken off ("just remove the foam around the rocks"). The river's own white runs past them as anywhere else.
        // (A rock cut out of the region is an edge too, and the fade above left a dark moat round it: next to a rock only the rock
        // itself cuts it.)
        inside = max(inside, smoothstep(0.0, 0.25, rockHug) * (1.0 - rockSolid));
        float cover = smoothstep(0.42, 0.95, churn) * inside;
        // The standing waves: crests across the current, flickering as they break but staying where they are.
        float flicker = noise(w * 3.0 + uTime * vec2(0.9, -0.7));
        float crests = still.y * cover * (0.55 + 0.45 * flicker);
        // Where it breaks white, soft at its edges: churned, half-clear water first, white streaks in it where it breaks hardest.
        float breaks = smoothstep(0.1, 0.95, max(cover, crests * 0.9) + (heap - 0.5) * 0.15 + (strength - 0.5) * 0.1) * inside;
        // (Thin white streaks, more of them and wider the harder it breaks, until they run together with dark gaps between.)
        float level = mix(0.0, 0.34, breaks * breaks), streak = 1.0 - smoothstep(level - 0.025, level + 0.04, make);
        // (By the rock it is the same lace as everywhere, only thicker: packed solid against the stone it read as a white ring drawn
        // round it, and Roi turned it down.)
        float white = smoothstep(0.0, 0.2, breaks) * streak;
        // (Its tone: brightest on its crests and where it piles thick, grey-green near the holes and where it thins, as it is seen into.)
        float tone = clamp(0.35 + 0.4 * still.z + 0.35 * breaks - 0.35 * smoothstep(level - 0.15, level, make) + crests * 0.35, 0.0, 1.0);
        // A little light on the side toward the sun, dimmer away from it: it heaps, softly, without turning into lumps lying on top.
        float lit = 0.6;
#if FULL
        vec2 sunWay = length(uToSun) > 0.01 ? normalize(uToSun) : vec2(-0.6, -0.8), toward = vec2(dot(sunWay, side), dot(sunWay, way)) * 0.07;
        float heapSun = rapidsFoam(lies - downRiver * pa + toward).y * wa + rapidsFoam(lies - downRiver * pb + 7.3 + toward).y * wb;
        lit = clamp(0.6 + (heapSun - heap) * 2.0, 0.0, 1.0);
#endif
        vec3 foamCol = mix(vec3(0.55, 0.68, 0.68), vec3(0.96, 0.98, 0.96), smoothstep(0.1, 0.9, tone * (0.75 + 0.5 * lit)));
        // (No milky pale round the breaks and no darker water between them: both are broad and soft, and on the water they read as
        // shadows that nothing casts. Roi: "something about the shadows on rapid river doesnt make sense".)
        col = mix(col, foamCol, white * 0.92 * calm);
        // Thin threads of white riding down the dark water between: the river is seen running there too.
        col = mix(col, vec3(0.86, 0.92, 0.9), (1.0 - smoothstep(0.012, 0.03, make)) * smoothstep(0.55, 0.75, still.w) * (1.0 - breaks) * 0.35 * inside * calm);
        // (A river's own foam is all this. A fall keeps the foam where it lands, drawn over it: Roi wanted "rapids white all down"
        // the fall, its streaks and its landing foam staying.)
        if (uStreak < 0.5) {
          clots = make;
          // And the fall's own foam in it: bubbles of two sizes packing into white where it breaks thickest (Roi: "Fall's foam on
          // rapids"). Laid by where they lie down the river, on the water's own loop, so they ride down with the rest.
          float thick = breaks * (0.55 + 0.9 * (heap - 0.5)) * (0.7 + 0.3 * strength) - 0.12;
          foam = 0.0;
          if (thick > 0.01) {
            vec2 qa = (lies - downRiver * pa) / 0.075, qb = (lies - downRiver * pb + 7.3) / 0.075;
            vec2 wander = (vec2(noise(lies * 3.3), noise(lies * 3.3 + 17.0)) - 0.5) * 0.5;
            float specks = smoothstep(0.34, 0.14, bubbles(qa + wander, uTime).x) * wa + smoothstep(0.34, 0.14, bubbles(qb + wander, uTime).x) * wb;
#if FULL
            float small = smoothstep(0.36, 0.16, bubbles(qa * 2.34 + wander * 2.0 + 5.0, uTime * 1.3).x) * wa + smoothstep(0.36, 0.16, bubbles(qb * 2.34 + wander * 2.0 + 5.0, uTime * 1.3).x) * wb;
            specks = max(specks, small * 0.85);
#endif
            // (Bubbles only, never packed into a sheet: packed, it lay round each rock as a smooth white ring.)
            foam = specks * smoothstep(0.04, 0.4, thick) * inside * 0.85;
          }
        }
    }
    col = mix(col, uSea > 0.5 ? vec3(0.93, 0.96, 0.97) * foamTone : vec3(0.86, 0.9, 0.92) * (0.93 + 0.1 * clots), min(1.0, foam) * calm);
  }
  // Muted, painted foam: off-white tinted by the water's own green, up to about 80%; it thins out softly through grey froth.
  col = mix(col, mix(vec3(0.84, 0.88, 0.83), col * 1.5 + vec3(0.12, 0.16, 0.14), 0.32) * (0.9 + 0.1 * noise(vWorld / (uGrid * 0.2))), min(0.8, rockFoam * 0.85));
  // Its crests white where it tumbles, as white water is.
  col = mix(col, vec3(0.95, 0.97, 0.95), min(0.85, rockCrest * 0.9));
  // Where it has frozen, the map's own water is under the ice; this stops and fades.
  if (uOverWatery > 0.5) { col = mix(col, col * vec3(0.3, 0.4, 0.48) + vec3(0.0, 0.004, 0.01), min(1.0, overShade * 2.1)); col *= 1.0 - overUnder * 0.34; }
  else col *= (1.0 - overShade) * (1.0 - overUnder);
  // Coloured glass lets its colours through, a pane at a time.
  if (overStained > 0.0) { vec2 pane = floor(overAt / (uGrid * 0.45)); col = mix(col, col * (1.0 + 0.3 * sin(fract(sin(dot(pane, vec2(12.9, 78.2))) * 437.5) * 6.28318 + vec3(0.0, 2.1, 4.2))), min(1.0, overStained * 0.8) * (0.25 + 0.75 * uSun)); }
  float a = smoothstep(uPeak * 0.4, uPeak * 0.7, mask.r) * calm * seaEdge;
  // On a rock the map's own rock shows, not water over it.
  // and a thin darker wet band on it where the water strikes.
  a *= 1.0 - rockSolid;
  gl_FragColor = vec4(col * a, a + rockBand * (1.0 - a)) * fill;
}`;

export const WATER_SHADERS = Object.freeze({ VERT, full: fragOf(true), simple: fragOf(false) });

// Where each cell of the small grid lies along the river and across it (pure), in squares: how far down the current (`along`) and
// how far over toward its right on the map (`across`), so a pattern laid by them bends with the river, every bend smoothly, and nothing shears or
// whirls. `soft` the region's shape blurred (0-255) and `flowPixels` flowField's, `w` by `h`; `cell` squares to a cell; `angle` the
// way it flows. Found by easing each cell, many times over, to sit one step down the current from the cell above it and one step
// over from the one beside it (least squares); started from straight lines the region's way, so a straight river is right at once.
// Gives { along, across } (Float32Array, NaN off the water).
export function streamField(soft, flowPixels, w, h, cell, angle, passes = null) {
  const n = w * h, along = new Float32Array(n).fill(NaN), across = new Float32Array(n).fill(NaN), dx = new Float32Array(n), dy = new Float32Array(n), on = new Uint8Array(n);
  const cx = Math.cos(angle), cy = Math.sin(angle);
  for (let j = 0, i = 0; j < h; j++) for (let x = 0; x < w; x++, i++) {
    if (soft[i] <= 4) continue;
    const ux = (flowPixels[i * 4] - 127.5) / 127.5, uy = (flowPixels[i * 4 + 1] - 127.5) / 127.5, l = Math.hypot(ux, uy) || 1;
    on[i] = 1; dx[i] = ux / l; dy[i] = uy / l; along[i] = (x * cx + j * cy) * cell; across[i] = (j * cx - x * cy) * cell;
  }
  // (Over-relaxed: each step goes a little past where the cell would settle, so a long winding river comes right in a few hundred.)
  const turns = passes ?? Math.min(700, Math.max(60, 2 * Math.max(w, h))), over = 1.9, steps = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (let t = 0; t < turns; t++) for (let j = 0, i = 0; j < h; j++) for (let x = 0; x < w; x++, i++) {
    if (!on[i]) continue;
    let a = 0, c = 0, count = 0;
    for (const [sx, sy] of steps) {
      const nx = x + sx, ny = j + sy; if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const m = ny * w + nx; if (!on[m]) continue;
      const mx = (dx[i] + dx[m]) * 0.5, my = (dy[i] + dy[m]) * 0.5;
      a += along[m] - (mx * sx + my * sy) * cell; c += across[m] - (-my * sx + mx * sy) * cell; count++;
    }
    if (count) { along[i] += over * (a / count - along[i]); across[i] += over * (c / count - across[i]); }
  }
  return { along, across };
}
// The same as a picture for the shader: red and green how far along (16 bits), blue and alpha how far across, each over its own
// range ({ lo, span } in squares, as uStreamRange takes them). Read back between cells by hand: a picture blends its bytes apart.
export function streamPicture(field, w, h) {
  const range = (v) => { let lo = Infinity, hi = -Infinity; for (const x of v) if (x === x) { if (x < lo) lo = x; if (x > hi) hi = x; } return Number.isFinite(lo) ? { lo, span: Math.max(0.001, hi - lo) } : { lo: 0, span: 1 }; };
  const a = range(field.along), c = range(field.across), pixels = new Uint8Array(w * h * 4);
  const put = (v, r, k) => { const q = Math.round(Math.min(1, Math.max(0, ((v === v ? v : r.lo) - r.lo) / r.span)) * 65535); pixels[k] = q >> 8; pixels[k + 1] = q & 255; };
  for (let i = 0; i < w * h; i++) { put(field.along[i], a, i * 4); put(field.across[i], c, i * 4 + 2); }
  return { pixels, range: [a.lo, c.lo, a.span, c.span] };
}
// Which way water goes at each cell of a small grid (pure). It follows its banks, the way nearest what the region says: `soft` the region's shape
// blurred (0–255, `w` by `h`), `angle` the way it flows (radians), null for still water. Gives red and green the direction, blue where it flows.
export function flowField(soft, w, h, angle) {
  const out = new Uint8ClampedArray(w * h * 4);
  if (!Number.isFinite(angle)) { for (let i = 0; i < out.length; i += 4) { out[i] = 128; out[i + 1] = 128; out[i + 3] = 255; } return out; }
  const cx = Math.cos(angle), cy = Math.sin(angle), dx = new Float32Array(w * h), dy = new Float32Array(w * h), at = (i, j) => soft[Math.max(0, Math.min(h - 1, j)) * w + Math.max(0, Math.min(w - 1, i))];
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const gx = at(i + 1, j) - at(i - 1, j), gy = at(i, j + 1) - at(i, j - 1), length = Math.hypot(gx, gy), bank = Math.min(1, Math.max(0, (length - 2) / 10));
    let tx = length > 0 ? -gy / length : 0, ty = length > 0 ? gx / length : 0;
    const along = tx * cx + ty * cy;
    if (along < 0) { tx = -tx; ty = -ty; }
    // An edge square across the way it flows is where the region was cut off, not a bank: it runs on through.
    const follows = bank * Math.min(1, Math.max(0, (Math.abs(along) - 0.25) / 0.35));
    dx[j * w + i] = cx * (1 - follows) + tx * follows; dy[j * w + i] = cy * (1 - follows) + ty * follows;
  }
  // Smoothed, so the way it goes turns gently.
  for (let pass = 0; pass < 3; pass++) {
    const nx = new Float32Array(w * h), ny = new Float32Array(w * h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { let sx = 0, sy = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const c = Math.max(0, Math.min(h - 1, j + b)) * w + Math.max(0, Math.min(w - 1, i + a)); sx += dx[c]; sy += dy[c]; } nx[j * w + i] = sx; ny[j * w + i] = sy; }
    dx.set(nx); dy.set(ny);
  }
  for (let c = 0; c < w * h; c++) { const length = Math.hypot(dx[c], dy[c]) || 1, k = c * 4; out[k] = 127.5 + (dx[c] / length) * 127.5; out[k + 1] = 127.5 + (dy[c] / length) * 127.5; out[k + 2] = 255; out[k + 3] = 255; }
  return out;
}

// Where a ring goes (pure): next in turn, one that has not to wait for a free place; an animal's only where it takes no creature's still spreading, -1 if none.
export function ringSlot(keeps, rings, now, next, keep, life = 1.5) {
  if (keep) return next;
  for (let n = 0; n < keeps.length; n++) { const slot = (next + n) % keeps.length; if (!keeps[slot] || now - rings[slot * 4 + 2] > life) return slot; }
  return -1;
}
// Whether an animal in the water is due its next ring (pure): now and then, as there may be many.
export const wakeRingDue = (last, now) => !(last >= 0) || now - last >= 0.9;
// A tiling sheet of wave slopes, red and green, made here, not stored (pure).
export function waveSheet(size = 512) {
  const height = new Float32Array(size * size), wrap = (v, f) => ((v % f) + f) % f, spot = (x, y, f, seed) => { const v = Math.sin(wrap(x, f) * 127.1 + wrap(y, f) * 311.7 + seed * 74.7) * 43758.5453; return v - Math.floor(v); };
  const smooth = (u, v, f, seed) => { const x = u * f, y = v * f, xi = Math.floor(x), yi = Math.floor(y); let a = x - xi, b = y - yi; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); return (spot(xi, yi, f, seed) * (1 - a) + spot(xi + 1, yi, f, seed) * a) * (1 - b) + (spot(xi, yi + 1, f, seed) * (1 - a) + spot(xi + 1, yi + 1, f, seed) * a) * b; };
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) { let sum = 0, amp = 1, f = 6; for (let o = 0; o < 4; o++) { sum += smooth(i / size, j / size, f, o + 1) * amp; amp *= 0.5; f *= 2; } height[j * size + i] = sum / 2.1; }
  const out = new Uint8ClampedArray(size * size * 4), at = (i, j) => height[wrap(j, size) * size + wrap(i, size)];
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) { const k = (j * size + i) * 4; out[k] = 127.5 + (at(i + 1, j) - at(i - 1, j)) * 24 * 127.5; out[k + 1] = 127.5 + (at(i, j + 1) - at(i, j - 1)) * 24 * 127.5; out[k + 2] = 255; out[k + 3] = 255; }
  return out;
}

// How far a shape runs along a direction: where it starts and where it ends.
// A body of water's shapes and those of what stands over it, every number laid flat behind its count (so two different
// shapes never lay out the same), compared exactly as their JSON would be (a number that is not finite reads as null,
// as JSON writes it) but with no string built: the water is synced on every region change, and its polygons are long.
export function waterShapeNumbers(spec) {
  const out = [];
  const value = (v) => (v === undefined || (typeof v === 'number' && !Number.isFinite(v)) ? null : v !== null && typeof v === 'object' ? JSON.stringify(v) : v);
  const list = (p) => { if (!Array.isArray(p)) { out.push('o', JSON.stringify(p ?? null)); return; } out.push(p.length); for (const v of p) out.push(value(v)); };
  const shapes = (polys) => {
    out.push(polys.length);
    for (const p of polys) {
      list(p);
      const holes = p.holes ?? null;
      if (holes === null) out.push(-1);
      else if (Array.isArray(holes)) { out.push(holes.length); for (const h of holes) list(h); }
      else out.push('h', JSON.stringify(holes));
    }
  };
  shapes(spec.areas);
  // What stands over it, by its shapes: changing the dock redraws the water.
  for (const [areas] of (spec.over ?? []).map((o) => [o.areas, o.kind])) shapes(areas);
  return out;
}
export const sameShapeNumbers = (a, b) => {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
};
const runOf = (areas, angle) => { const cx = Math.cos(angle), cy = Math.sin(angle); let lo = Infinity, hi = -Infinity; for (const area of areas) for (let i = 0; i + 1 < area.length; i += 2) { const d = area[i] * cx + area[i + 1] * cy; lo = Math.min(lo, d); hi = Math.max(hi, d); } return [lo, hi]; };
// How much of the light a body of water gives back: `day` the sun's, `lamps` the flames' glint, 0 to 1 each, all of it
// unless the caller says otherwise. `light` may be one number for both, or { day, lamps } where they differ.
//
// They are separate because they fail differently, which a hole in ice showed: a lamp's glint is a hot spot laid on
// top, and a hole two squares across sits WHOLLY inside one, so at full lamps it rendered solid gold. The day is the
// opposite -- it is most of what keeps water from being a black shape, so cutting it to kill the glint left a hole
// cut in the map instead. Measured in the game: lamps alone at a seventh and the day at a half gives (44,52,49) to
// (54,59,52) against ground of (105,137) -- about half as bright, and green over red, so it reads as water.
export const litParts = (spec) => {
  const one = (v) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 1);
  const said = spec?.light;
  if (said && typeof said === "object") return { day: one(said.day), lamps: one(said.lamps) };
  const both = one(said);
  return { day: both, lamps: both };
};
// The lamps' own colours, dimmed for water that gives back only a part of them. The dimmed copy is kept while both the
// lamps and the part hold, because the lamps are worked out a few times a second and every mesh would otherwise build
// its own copy of them on every frame.
const dimmedLights = (entry, colors) => {
  const part = entry.light.lamps;
  if (!(part < 1)) return colors;
  if (entry.litFrom !== colors || entry.litPart !== part) {
    entry.litFrom = colors;
    entry.litPart = part;
    entry.litColors = Float32Array.from(colors, (c) => c * part);
  }
  return entry.litColors;
};
const boxOf = (areas) => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const area of areas) for (let i = 0; i + 1 < area.length; i += 2) { x0 = Math.min(x0, area[i]); x1 = Math.max(x1, area[i]); y0 = Math.min(y0, area[i + 1]); y1 = Math.max(y1, area[i + 1]); } return Number.isFinite(x0) ? { x: x0, y: y0, w: Math.max(1, x1 - x0), h: Math.max(1, y1 - y0) } : null; };
// A soft shape held inside the sharp one (pure): a blur spreads past a region's edge and over any hole narrower than itself, so each point has the less of the two. Gives its `data`, and `peak` (0-1) the most any point holds, as a narrow stream never reaches full.
export const heldInside = (soft, sharp) => { const data = new Uint8Array(soft.length); let most = 0; for (let i = 0; i < soft.length; i++) { const v = Math.min(soft[i], sharp[i]); data[i] = v; if (v > most) most = v; } return { data, peak: Math.max(0.05, most / 255) }; };
// A shape blurred by some width, drawn in by about as much all round (pure): what is thinner than that is gone.
const drawnIn = (soft) => Uint8Array.from(soft, (v) => Math.min(255, Math.max(0, (v / 255 - 0.72) / 0.2 * 255)));
// Takes what stands over the water out of its shape (pure), `inset` cells short of its edge all round: a painted floor lies over the water, so the water runs on under its edge and no seam shows. `data` changed in place.
export const takenOut = (data, cut, w, h, inset = 0) => { for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) { let least = cut[i]; for (let n = 1; n <= inset && least > 0; n++) { least = Math.min(least, x >= n ? cut[i - n] : 255, x + n < w ? cut[i + n] : 255, y >= n ? cut[i - n * w] : 255, y + n < h ? cut[i + n * w] : 255); } if (least > 0) data[i] = Math.min(data[i], 255 - least); } return data; };
// The region's shape on a small canvas, its holes left out, blurred by `blur` px; its coverage, one number a pixel.
export const shapeOf = (areas, box, k, blur, beyond = null) => {
  const w = Math.max(2, Math.ceil(box.w * k)), h = Math.max(2, Math.ceil(box.h * k)), room = Math.ceil(blur * 3), canvas = document.createElement('canvas'); canvas.width = w + room * 2; canvas.height = h + room * 2; // (Room round it: a blur stops at the edge of what it is drawn on, which would make a shore of the map's edge.)
  const x = canvas.getContext('2d', { willReadFrequently: true }); x.filter = blur > 0 ? `blur(${blur}px)` : 'none'; x.fillStyle = '#fff'; x.beginPath();
  const trace = (points) => { x.moveTo((points[0] - box.x) * k + room, (points[1] - box.y) * k + room); for (let i = 2; i + 1 < points.length; i += 2) x.lineTo((points[i] - box.x) * k + room, (points[i + 1] - box.y) * k + room); x.closePath(); };
  // (`apart`: shapes that lie over one another and are one water together, a flood's stream and its region.)
  for (const area of areas) { trace(area); for (const hole of area.holes ?? []) trace(hole); if (areas.apart) { x.fill('evenodd'); x.beginPath(); } }
  if (!areas.apart) x.fill('evenodd');
  if (beyond) { const far = Math.max(w, h) * 4; x.beginPath(); x.rect(-far, -far, w + far * 2, h + far * 2); x.rect((beyond.x - box.x) * k + room, (beyond.y - box.y) * k + room, beyond.width * k, beyond.height * k); x.fill('evenodd'); }
  const data = x.getImageData(room, room, w, h).data, one = new Uint8Array(w * h);
  for (let i = 0; i < one.length; i++) one[i] = data[i * 4 + 3];
  return { w, h, data: one };
};
// Tiles the waves break on, drawn from their own pictures onto the water's small canvas (`box` at `k`, `w` by `h`), blurred by `blur` px: how near a hull is, one number a pixel. Each hull { source (a drawable picture), x, y, width, height (its frame), rotation (degrees, about its middle), scaleX, scaleY (a picture scaled or mirrored in its frame) }. A picture the canvas may not read (from another site) is left out.
// Where a tile's or a token's picture is really drawn, as hullField takes a hull (pure). Foundry sizes the picture to its
// frame by the texture's fit (PrimarySpriteMesh#resize: fill stretches it, contain and cover keep its shape, width and
// height match one side), then by its scale, and places it by its anchor, turned with the frame. hullField used to be
// handed the frame itself, which is only right for fill: a long ship in a square token (contain, Foundry's default for
// tokens) broke the waves on a ghost stretched to the square (Paulomat: "misplaced and not form fitted"). `frame` is
// { x, y, width, height (px), rotation (degrees), texture: { fit, scaleX, scaleY, anchorX, anchorY } }, `texW` and
// `texH` the picture's own size; with no size known, the frame as it was. A mirror stays a sign on scaleX / scaleY.
export const pictureHull = (frame, texW, texH) => {
  const { x = 0, y = 0, width = 0, height = 0, rotation = 0 } = frame ?? {}, t = frame?.texture ?? {};
  const sx0 = Number.isFinite(Number(t.scaleX)) && Number(t.scaleX) !== 0 ? Number(t.scaleX) : 1;
  const sy0 = Number.isFinite(Number(t.scaleY)) && Number(t.scaleY) !== 0 ? Number(t.scaleY) : 1;
  const flat = { x, y, width, height, rotation: Number(rotation) || 0, scaleX: Math.sign(sx0), scaleY: Math.sign(sy0) };
  if (!(texW > 0 && texH > 0)) return { ...flat, scaleX: 1, scaleY: 1 };
  const fx = width / texW, fy = height / texH;
  const [kx, ky] = t.fit === 'cover' ? [Math.max(fx, fy), Math.max(fx, fy)] : t.fit === 'contain' ? [Math.min(fx, fy), Math.min(fx, fy)]
    : t.fit === 'width' ? [fx, fx] : t.fit === 'height' ? [fy, fy] : [fx, fy];
  const w = Math.abs(kx * sx0 * texW), h = Math.abs(ky * sy0 * texH);
  // The anchor point sits on the frame's middle; the picture's middle is that far off it, turned with the frame.
  const ax = Number.isFinite(Number(t.anchorX)) ? Number(t.anchorX) : 0.5, ay = Number.isFinite(Number(t.anchorY)) ? Number(t.anchorY) : 0.5;
  const ox = (0.5 - ax) * w * Math.sign(sx0), oy = (0.5 - ay) * h * Math.sign(sy0), a = (flat.rotation * Math.PI) / 180;
  const cx = x + width / 2 + ox * Math.cos(a) - oy * Math.sin(a), cy = y + height / 2 + ox * Math.sin(a) + oy * Math.cos(a);
  const round = (n) => Math.round(n * 1000) / 1000;
  return { x: round(cx - w / 2), y: round(cy - h / 2), width: round(w), height: round(h), rotation: flat.rotation, scaleX: flat.scaleX, scaleY: flat.scaleY };
};
// How far one hull's nearness spreads (pure, in the water's own pixels): `blur`, but never more than about a third of the hull's own
// drawn size. Roi's 1-square token (scale 0.8) on a wide sea was blurred by more than itself and came out as nothing at all.
export const hullBlur = (blur, hull, k) => {
  if (!(blur > 0)) return 0;
  const side = Math.min(Math.abs(hull.width * (Number(hull.scaleX) || 1)), Math.abs(hull.height * (Number(hull.scaleY) || 1))) * k;
  return Math.min(blur, Math.max(1, 0.35 * side));
};
export const hullField = (hulls, box, k, blur, w, h) => {
  const room = Math.ceil(blur * 3), canvas = document.createElement('canvas'); canvas.width = w + room * 2; canvas.height = h + room * 2;
  const x = canvas.getContext('2d', { willReadFrequently: true });
  // Each hull alone first, solid wherever its picture is not see-through (a round portrait's corners, a soft edge), then
  // laid on blurred by its own amount (hullBlur): the strongest of them wherever they meet.
  const one = document.createElement('canvas'), o = one.getContext('2d', { willReadFrequently: true });
  x.globalCompositeOperation = 'lighten';
  let drawn = 0;
  for (const hull of hulls) {
    if (!hull?.source) continue;
    const sx = Number(hull.scaleX) || 1, sy = Number(hull.scaleY) || 1, own = hullBlur(blur, hull, k);
    const reach = Math.ceil(Math.hypot(hull.width * Math.abs(sx), hull.height * Math.abs(sy)) * k / 2) + 2, size = reach * 2;
    try {
      one.width = size; one.height = size; o.clearRect(0, 0, size, size);
      o.save(); o.translate(reach, reach); o.rotate(((Number(hull.rotation) || 0) * Math.PI) / 180); o.scale(sx, sy);
      o.drawImage(hull.source, (-hull.width / 2) * k, (-hull.height / 2) * k, hull.width * k, hull.height * k); o.restore();
      const px = o.getImageData(0, 0, size, size);
      for (let i = 3; i < px.data.length; i += 4) { const a = px.data[i] > 24 ? 255 : 0; px.data[i - 3] = px.data[i - 2] = px.data[i - 1] = 0; px.data[i] = a; }
      o.putImageData(px, 0, 0);
      x.filter = own > 0 ? `blur(${own}px)` : 'none';
      x.drawImage(one, (hull.x + hull.width / 2 - box.x) * k + room - reach, (hull.y + hull.height / 2 - box.y) * k + room - reach); drawn++;
    } catch { /* not a picture */ }
  }
  if (!drawn) return null;
  let data;
  try { data = x.getImageData(room, room, w, h).data; } catch { return null; }
  const near = new Uint8Array(w * h);
  for (let i = 0; i < near.length; i++) near[i] = data[i * 4 + 3];
  return near;
};
// What running water breaks on, as a picture of the water's box (river-rocks.mjs), two high: the top half red how near a rock is,
// green the V its flanks leave, blue the rock; the bottom half red the slack pocket behind it, green its eddies, blue the bulge
// ahead of it (on the rock itself, the wet band). One picture, so the water takes no more textures than it did.
// spec.rocks { stones (the rocks the GM kept, [{ x, y, rx, ry }] in scene px), tiles (as hullField takes them), holes (false: its islands
// are not rocks) }. `w` by `h` cells at `k`; the wake follows the water's own way (`soft` and `flowPixels`, flowField's), only over
// water (`wet`). Null when nothing stands in it and it runs too slowly to break on its banks; a blank one when only its banks break it.
const rockPicture = (PIXI, spec, box, k, w, h, wet, soft, flowPixels, size) => {
  const solid = new Uint8Array(w * h), rocks = spec.rocks ?? {}, run = rockRun(spec.kind, spec.current); let any = false;
  // (`cover` how much of each cell is rock, kept soft from the drawing so its edge can be drawn smooth, not in the cells' steps.)
  const cover = new Float32Array(w * h), mark = (data, step = 1) => { for (let i = 0; i < solid.length; i++) { const v = data[i * step + (step - 1)]; if (v > cover[i] * 255) cover[i] = v / 255; if (v > 127) { solid[i] = 1; any = true; } } };
  const holes = rocks.holes === false ? [] : spec.areas.flatMap((a) => a.holes ?? []);
  if (holes.length) mark(shapeOf(holes, box, k, 0).data);
  if (rocks.tiles?.length) { const near = hullField(rocks.tiles, box, k, 0, w, h); if (near) mark(near); }
  // (Rocks outlined by hand are skipped, not broken on: cut out of the water's shape instead, with no foam of their own.)
  const stones = outlinedApart(rocks.stones).breaks;
  if (stones.length) {
    const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
    const x = canvas.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#fff';
    for (const r of stones) {
      x.beginPath();
      // A drawn outline fills its own smoothed edge; a found or added rock is its ellipse.
      const edge = r.ctrl ? smoothOutline(r.ctrl) : null;
      if (edge?.length >= 3) { edge.forEach((q, j) => x[j ? 'lineTo' : 'moveTo']((q.x - box.x) * k, (q.y - box.y) * k)); x.closePath(); }
      else x.ellipse((r.x - box.x) * k, (r.y - box.y) * k, Math.max(0.5, r.rx * k), Math.max(0.5, r.ry * k), 0, 0, Math.PI * 2);
      x.fill();
    }
    mark(x.getImageData(0, 0, w, h).data, 4);
  }
  if (!any) return run >= 0.3 ? textureOf(PIXI, new Uint8ClampedArray([0, 0, 0, 255, 0, 0, 0, 255]), 1, 2) : null;
  const near = rockNear(solid, w, h, size * k * ROCK_REACH);
  const flowAt = (cx, cy) => {
    if (!wet[cy * w + cx]) return [0, 0];
    const sx = Math.min(soft.w - 1, Math.floor((cx * soft.w) / w)), sy = Math.min(soft.h - 1, Math.floor((cy * soft.h) / h)), j = (sy * soft.w + sx) * 4;
    if (flowPixels[j + 2] < 128) return [0, 0];
    const dx = (flowPixels[j] - 127.5) / 127.5, dy = (flowPixels[j + 1] - 127.5) / 127.5, length = Math.hypot(dx, dy);
    return length > 0.1 ? [dx / length, dy / length] : [0, 0];
  };
  const shape = rockShapes(solid, w, h, (i) => wet[i] > 0, flowAt, size * k, run, [Math.cos(spec.angle), Math.sin(spec.angle)]), pixels = new Uint8ClampedArray(w * h * 8), low = w * h * 4;
  // The rock's edge and its wet band softened a couple of cells, so read back between cells the waterline is a smooth curve.
  const edge = softEdge(cover, w, h), rim = softEdge(Float32Array.from(solid, (on, i) => (on ? shape.band[i] : shape.mound[i]) / 255), w, h);
  for (let i = 0; i < w * h; i++) {
    pixels[i * 4] = near[i]; pixels[i * 4 + 1] = shape.arm[i]; pixels[i * 4 + 2] = Math.round(edge[i] * 255); pixels[i * 4 + 3] = shape.along[i];
    pixels[low + i * 4] = shape.pocket[i]; pixels[low + i * 4 + 1] = shape.eddy[i]; pixels[low + i * 4 + 2] = Math.round(rim[i] * 255); pixels[low + i * 4 + 3] = shape.across[i];
  }
  // (Its alphas carry the wake's place, not coverage: uploaded as they are, never premultiplied, which a canvas would do to them.)
  return new PIXI.Texture(PIXI.BaseTexture.fromBuffer(new Uint8Array(pixels.buffer), w, h * 2, { scaleMode: PIXI.SCALE_MODES.LINEAR, wrapMode: PIXI.WRAP_MODES.CLAMP, alphaMode: PIXI.ALPHA_MODES.NO_PREMULTIPLIED_ALPHA }));
};
// What of the tiles the waves break on goes into the water's key (pure): it builds again when one moves, turns or changes its picture.
export const hullKey = (hulls = []) => hulls.map((h) => [h.id ?? null, h.src ?? null, h.x, h.y, h.width, h.height, Number(h.rotation) || 0, Number(h.scaleX) || 1, Number(h.scaleY) || 1]);
// How far the middle of a shape lies from its nearest shore, in cells of its grid (pure). `data` its coverage 0-255, `w` by `h`; `open` { left, right, top, bottom }, the sides that are no shore, as the map ends there.
export function deepestInside(data, w, h, open = {}) {
  const far = w + h, d = new Float32Array(w * h), STEP = 1, DIAG = Math.SQRT2;
  const look = (x, y, i, sign) => { let v = d[i]; const nx = x - sign, ny = y - sign, ax = x + sign; if (nx >= 0 && nx < w) v = Math.min(v, d[i - sign] + STEP); if (ny >= 0 && ny < h) { v = Math.min(v, d[i - sign * w] + STEP); if (nx >= 0 && nx < w) v = Math.min(v, d[i - sign * w - sign] + DIAG); if (ax >= 0 && ax < w) v = Math.min(v, d[i - sign * w + sign] + DIAG); } d[i] = v; };
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) d[i] = data[i] < 128 ? 0 : (x === 0 && !open.left) || (x === w - 1 && !open.right) || (y === 0 && !open.top) || (y === h - 1 && !open.bottom) ? 1 : far;
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) look(x, y, i, 1);
  let most = 0;
  for (let y = h - 1, i = w * h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--, i--) { look(x, y, i, -1); if (d[i] > most) most = d[i]; }
  return most;
}
// How far the middle of a sea lies from its shore, in px. Narrow water has its long blurs drawn in to suit (seaBlurs), or it would never get away from its shore: its middle would read as shallows, and break.
export const seaBlurs = (middle, grid) => ({ shore: Math.min(grid * 1.5, middle * 0.5), deep: Math.min(grid * 3.5, middle * 0.6) });
const shoreFits = (areas, grid, map = null) => {
  const box = boxOf(areas); if (!box) return grid * 8;
  const f = Math.min(0.05, 256 / Math.max(box.w, box.h)), shape = shapeOf(areas, box, f, 0, map);
  const open = map ? { left: box.x <= map.x, top: box.y <= map.y, right: box.x + box.w >= map.x + map.width, bottom: box.y + box.h >= map.y + map.height } : {};
  return Math.max(grid * 0.3, deepestInside(shape.data, shape.w, shape.h, open) / f);
};
// How far (px) what stands over water throws its shadow with the sun well up (pure), by how far it stands above the water: `above` and `water` their bottoms, in the scene's units, `distance` those units to a square. A little for what lies right on it, a few squares at most. Off the height of a low sun: the shader lengthens it.
export const overLiftOf = ({ above = 0, water = 0, distance = 5, grid = 100 } = {}) => { const a = Number(above), w = Number(water), rise = (Number.isFinite(a) ? a : 0) - (Number.isFinite(w) ? w : 0), per = Number(distance) > 0 ? Number(distance) : 5; return grid * Math.min(3, Math.max(0.15, (rise / per) * 0.45)); };
// How far from its shore a sea is, as a picture of a box, in its blue, for a look to stop at its waterline. (No shore past the map's edge, `map`.)
export function seaShore(PIXI, areas, box, grid, map = null) {
  const k = Math.min(0.25, 1024 / Math.max(box.w, box.h)), shore = shapeOf(areas, box, k, k * seaBlurs(shoreFits(areas, grid, map), grid).shore, map), pixels = new Uint8ClampedArray(shore.w * shore.h * 4);
  for (let i = 0; i < shore.data.length; i++) { const away = (shore.data[i] - 128) * 2; pixels[i * 4 + 2] = away; pixels[i * 4 + 3] = 255; }
  return textureOf(PIXI, pixels, shore.w, shore.h);
}
const textureOf = (PIXI, pixels, w, h, options = {}) => {
  const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
  canvas.getContext('2d').putImageData(new ImageData(pixels, w, h), 0, 0);
  return new PIXI.Texture(new PIXI.BaseTexture(canvas, { scaleMode: PIXI.SCALE_MODES.LINEAR, wrapMode: PIXI.WRAP_MODES.CLAMP, ...options }));
};

/**
 * The layer. sync(list, { floor, quality }): `list` the water to move as [{ id, areas, over (what stands over it: [{ areas, kind (OVER_SHADOWS), soft, dark, across, painted (its floor is painted over the water), cut (the water is hidden under it; false: it only shades it), casts (false: no shadow) }]), lift (how far its shadow falls, px), kind, angle, followsWind (no way of its own: the wind carries it, as fast as `current`), waves (the way a sea's waves go, radians; none: with the wind), map (a sea has no shore past the map's edge, { x, y, width, height }), current, roofed, keeps, bed: { texture, key, edge }, hulls (a sea: tiles its waves break on, as hullField takes them, each with its `id` and picture `src`) }], `floor` the map's picture
 * { texture, rect }, `quality` 'full' or 'simple'. tick(seconds, { sky, view, lights, weather, flash, wind, angle, mostLights }) while `busy`.
 * addRing({ x, y, size }) for what steps in it; has(id); clear().
 */
// How long between waves from one side, in seconds, by the wind 0 to 1 (pure): the Beaufort scale's, short and choppy in a light air, long in a gale. They cross at a steady pace, in squares a second, so a longer wait is a longer wave and never a faster one.
export const wavePeriod = (wind) => 2.5 + 5.5 * Math.min(1, Math.max(0, Number(wind) || 0));
const WAVE_SPEED = 0.9;
// How far apart waves from one side lie, in squares (pure): by how often they come at their steady pace, but never so far that a small water hardly sees one. Closer together is slower, not faster.
export const waveGap = (period, wide) => Math.max(1.5, Math.min(WAVE_SPEED * period, wide * 0.55));
// A way the waves go, turned a little toward another (pure): so a change of wind swings them round slowly instead of sweeping every front across the water. Always a unit length.
export const turnedToward = (from, to, by) => { const k = Math.min(1, Math.max(0, by)), x = from[0] + (to[0] - from[0]) * k, y = from[1] + (to[1] - from[1]) * k, length = Math.hypot(x, y); return length > 0.001 ? [x / length, y / length] : [to[0], to[1]]; };
// Foam's cells, a tile that repeats (pure, the same on every screen): RGBA pixels, red how far from the middle of a cell, green how far from its wall.
export function foamCells(size = 512, across = 26) {
  let state = 1664525; const random = () => { state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff; return state / 0x7fffffff; };
  const seeds = new Float32Array(across * across * 2); for (let i = 0; i < seeds.length; i += 1) seeds[i] = random();
  const pixels = new Uint8ClampedArray(size * size * 4);
  for (let py = 0; py < size; py += 1) for (let px = 0; px < size; px += 1) {
    const u = (px / size) * across, v = (py / size) * across, cx = Math.floor(u), cy = Math.floor(v); let first = 9, second = 9;
    for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) { const sx = (cx + dx + across) % across, sy = (cy + dy + across) % across, at = (sy * across + sx) * 2, ox = cx + dx + seeds[at] - u, oy = cy + dy + seeds[at + 1] - v, d = Math.sqrt(ox * ox + oy * oy); if (d < first) { second = first; first = d; } else if (d < second) second = d; }
    const i = (py * size + px) * 4; pixels[i] = first * 200; pixels[i + 1] = (second - first) * 300; pixels[i + 3] = 255;
  }
  return pixels;
}
// How long a sea's swells are, as times their usual, by the wind (pure): short in a light air, long in a gale, moving no faster for it.
// The wind a sea's waves answer to (pure): the weather's, or the one its own Waves choice stands for, whatever the weather.
const SEA_WINDS = Object.freeze({ calm: 0.05, choppy: 0.35, rough: 0.7, stormy: 1 });
export const seaWindOf = (seaWaves, wind) => SEA_WINDS[seaWaves] ?? wind;
// The least a sea ever swells, wind or none (pure): a sea set Calm lies flatter than that.
export const seaCalmFloor = (seaWaves) => (seaWaves === 'calm' ? 0.12 : 0.45);
export const swellLength = (wind) => 0.6+ 1.7 * Math.min(1, Math.max(0, Number(wind) || 0));
// Where a fill or a drain stands at `now` (seconds, pure): `on` 1 filling, -1 draining, 0 neither; `mix` how far along its front, 0 to 1;
// `gone` drained away, nothing left to draw. `fill`: { out, since, seconds } as a spec carries it, or none; or { mix }, moved along by whoever gave it.
export function waterFill(fill, now) {
  if (Number.isFinite(fill?.mix)) return { on: 1, mix: fill.mix, gone: false };
  if (!fill || !(fill.seconds > 0)) return { on: 0, mix: 1, gone: false };
  const mix = Math.min(1, Math.max(0, (now - fill.since) / fill.seconds));
  if (mix >= 1) return { on: 0, mix: 1, gone: !!fill.out };
  return { on: fill.out ? -1 : 1, mix, gone: false };
}
// `ready(program)`: whether its shader can be drawn without holding the frame to compile it (tokenshade/warmup.mjs drawableNow):
// until then the map's painted water shows. Full quality's took ~8 s to link on a cold shader cache on Windows, as the game loaded.
export function createWaterEngine({ PIXI, root, grid = () => 100, ready = () => true, now = () => performance.now() / 1000 }) {
  // A fill or drain, into its uniforms: where it stands now, and whether the water is all gone.
  const fillInto = (entry) => {
    const w = entry.mesh.shader.uniforms, f = entry.fill, at = waterFill(f, now());
    w.uFillOn = at.on; w.uFill = at.mix;
    if (f) { w.uFillSrc = [f.x ?? 0, f.y ?? 0]; w.uFillReach = (f.reach ?? 0) / ((grid() || 100) * 5); w.uFillFade = f.fade ? 1 : 0; }
    entry.gone = at.gone;
    if (!at.on && !at.gone) entry.fill = null;
  };
  let shaderWaiting = false;
  const known = new Map(), fishes = new Float32Array(MOST_FISH * 4), swings = new Float32Array(MOST_FISH), rings = new Float32Array(MOST_RINGS * 4).fill(-99), ringKeeps = new Array(MOST_RINGS).fill(false);
  let sheet = null, clock = 0, skyAt = 0, lightsAt = 0, nextRing = 0, flashing = false, lights = floorLights(), floorNow = null, lightFade = createLightFade(), qualityNow = 'full';
  let cells = null;
  // A scene with no map picture still has water: deep water's own colour under the waves.
  let plainWater = null;
  const plainFloor = () => { if (!plainWater || plainWater.baseTexture?.destroyed) plainWater = textureOf(PIXI, new Uint8ClampedArray([16, 58, 72, 255]), 1, 1); return { texture: plainWater, rect: { x: 0, y: 0, width: 1, height: 1 } }; };
  const cellsOf = () => { if (!cells || cells.baseTexture?.destroyed) cells = textureOf(PIXI, foamCells(512, 26), 512, 512, { wrapMode: PIXI.WRAP_MODES.REPEAT, mipmap: PIXI.MIPMAP_MODES.ON }); return cells; };
  const sheetOf = () => { if (!sheet || sheet.baseTexture?.destroyed) sheet = textureOf(PIXI, waveSheet(512), 512, 512, { wrapMode: PIXI.WRAP_MODES.REPEAT, mipmap: PIXI.MIPMAP_MODES.ON }); return sheet; };
  const drop = (entry) => { try { entry.mesh.parent?.removeChild(entry.mesh); entry.mesh.destroy(); entry.mask.destroy(true); entry.flow.destroy(true); entry.over?.destroy(true); entry.hull?.destroy(true); entry.rock?.destroy(true); entry.stream?.destroy(true); } catch { /* gone with the canvas */ } };
  // A light counts for the water only where its glow reaches one of the waters (its box): one on dry land would take a place
  // that a light in the water needs.
  const reachesWater = (s) => { for (const { box } of known.values()) if (s.x + s.radius > box.x && s.x - s.radius < box.x + box.w && s.y + s.radius > box.y && s.y - s.radius < box.y + box.h) return true; return false; };
  // Where a sea's waves break (its hulls: ships, tokens), as a picture over its box at the water's own scale (`at`: { k, w, h, size }), or none.
  const hullPicture = (hulls, box, at) => {
    const near = at && hulls?.length ? hullField(hulls, box, at.k, at.size * at.k * 0.9, at.w, at.h) : null;
    if (!near) return null;
    const hullPixels = new Uint8ClampedArray(at.w * at.h * 4);
    for (let i = 0; i < near.length; i++) { hullPixels[i * 4] = near[i]; hullPixels[i * 4 + 3] = 255; }
    return textureOf(PIXI, hullPixels, at.w, at.h);
  };
  // A hull moved (a token stepping through the sea): only that picture again, on the sea already drawn. It used to be part of
  // the water's key, and every step built the whole sea again (Roi: "The waves rerender on every movement").
  const swapHull = (entry, hulls) => {
    const key = JSON.stringify(hullKey(hulls));
    if (entry.hullKey === key) return;
    entry.hullKey = key;
    const hull = hullPicture(hulls, entry.box, entry.hullAt), w = entry.mesh.shader.uniforms;
    w.uHull = hull ?? PIXI.Texture.WHITE; w.uHullOn = hull ? 1 : 0;
    try { entry.hull?.destroy(true); } catch { /* gone with the canvas */ }
    entry.hull = hull;
  };
  const make = (spec) => {
    const size = grid() || 100, box = boxOf(spec.areas), motion = WATER_MOTION[spec.kind] ?? WATER_MOTION.still, overs = spec.over ?? [];
    // (What stands over it only hides it, sharply: the water, its waves and its shores run on beneath as if nothing were there.)
    if (!box) return null;
    // Where it is (red), how far in from its bank (green), and for the sea how far from its shore (blue).
    const k = Math.min(0.25, 1024 / Math.max(box.w, box.h)), hard = spec.edge === 0, crisp = shapeOf(spec.areas, box, k, hard ? 0 : spec.bed ? Math.max(2, size * k * (spec.bed.edge ?? 1) * 0.35) : 2), sharp = spec.bed ? shapeOf(spec.areas, box, k, hard ? 0 : 1) : crisp, held = spec.inset ? { data: drawnIn(shapeOf(spec.areas, box, k, size * k * spec.inset).data), peak: 1 } : heldInside(crisp.data, sharp.data), wide = shapeOf(spec.areas, box, k, size * k * 0.36), pixels = new Uint8ClampedArray(crisp.w * crisp.h * 4);
    const blurs = motion.sea ? seaBlurs(shoreFits(spec.areas, size, spec.map), size) : null, shore = motion.sea ? shapeOf(spec.areas, box, k, k * blurs.shore, spec.map) : null;
    for (const o of overs) if (o.cut !== false) takenOut(held.data, shapeOf(o.areas, box, k, o.painted ? 0 : 1).data, crisp.w, crisp.h, o.painted ? 2 : 0);
    // A rock the GM outlined by hand: the water skips it, cut out as drawn, and it heaps no white water (rockPicture leaves it out).
    { const { skips } = outlinedApart(spec.rocks?.stones); if (skips.length) takenOut(held.data, shapeOf(skips, box, k, 1).data, crisp.w, crisp.h); }
    for (let i = 0; i < crisp.data.length; i++) { pixels[i * 4] = held.data[i]; pixels[i * 4 + 1] = (wide.data[i] - 128) * 2; pixels[i * 4 + 2] = shore ? (shore.data[i] - 128) * 2 : 255; pixels[i * 4 + 3] = 255; }
    const mask = textureOf(PIXI, pixels, crisp.w, crisp.h);
    // A sea's waves break on the tiles told to take them (a ship): how near one is, for the shader.
    const hullAt = motion.sea ? { k, w: crisp.w, h: crisp.h, size } : null, hull = hullPicture(spec.hulls, box, hullAt);
    const f = Math.min(0.05, 256 / Math.max(box.w, box.h)), soft = shapeOf(spec.areas, box, f, size * f * 0.9), flowPixels = flowField(motion.streak ? soft.data.fill(255) : soft.data, soft.w, soft.h, spec.angle);
    // A sea keeps in its red how deep it is: how far from a real shore, up to some squares out.
    if (motion.sea) { const deep = shapeOf(spec.areas, box, f, f * blurs.deep, spec.map); for (let i = 0; i < deep.data.length; i++) flowPixels[i * 4] = (deep.data[i] - 128) * 2; }
    const flow = textureOf(PIXI, flowPixels, soft.w, soft.h);
    // Rapids lay their white along the river itself: where each place lies down it and across it.
    // (Water with no way set runs at angle 0, as its uDown does.)
    const lie = motion.rapids ? streamPicture(streamField(soft.data, flowPixels, soft.w, soft.h, 1 / (f * size), Number.isFinite(spec.angle) ? spec.angle : 0), soft.w, soft.h) : null;
    const stream = lie ? new PIXI.Texture(PIXI.BaseTexture.fromBuffer(lie.pixels, soft.w, soft.h, { scaleMode: PIXI.SCALE_MODES.NEAREST, wrapMode: PIXI.WRAP_MODES.CLAMP, alphaMode: PIXI.ALPHA_MODES.NO_PREMULTIPLIED_ALPHA })) : null;
    // Running water breaks on its rocks, islands and the tiles ticked to take it, and a little on a bank it runs into.
    const rock = rocksBreak(spec.kind) && Number.isFinite(spec.angle) ? rockPicture(PIXI, spec, box, k, crisp.w, crisp.h, held.data, soft, flowPixels, size) : null;
    const points = [box.x, box.y, box.x + box.w, box.y, box.x + box.w, box.y + box.h, box.x, box.y + box.h];
    const geometry = new PIXI.Geometry().addAttribute('aVertexPosition', new PIXI.Buffer(new Float32Array(points), true), 2).addIndex(new Uint16Array([0, 1, 2, 0, 2, 3]));
    // What stands over it, for the light: its shadow and the dark under it.
    let over = null;
    if (overs.some((o) => o.casts !== false) && spec.shade !== false) {
      const w = crisp.w, h = crisp.h, overPixels = new Uint8ClampedArray(w * h * 4);
      for (let i = 3; i < overPixels.length; i += 4) overPixels[i] = 255;
      for (const o of overs) {
        if (o.casts === false) continue;
        const soft = o.soft ?? 0, dark = o.dark ?? 0.45, shown = shapeOf(o.areas, box, k, size * k * (0.05 + soft * 0.5)), near = shapeOf(o.areas, box, k, size * k * 0.28), found = shapeOf(o.areas, box, k, Math.max(3, size * k * (0.05 + soft * 0.5) * 2)), code = (Math.max(0, OVER_SHADOW_CODES.indexOf(o.kind)) * 2 + (o.across ? 1 : 0)) * 8;
        // (Which it is, a little past its edge, so its shadow's soft edge reads its own.)
        for (let i = 0; i < shown.data.length; i++) { overPixels[i * 4] = Math.max(overPixels[i * 4], shown.data[i] * dark); if (o.contact !== false && !LIGHT_THROUGH.includes(o.kind)) overPixels[i * 4 + 1] = Math.max(overPixels[i * 4 + 1], near.data[i]); if (found.data[i] > 6) overPixels[i * 4 + 2] = code; }
      }
      over = textureOf(PIXI, overPixels, w, h);
    }
    const uniforms = { uOverWatery: spec.watery ? 1 : 0, uOverSoft: Math.max(0, ...overs.map((o) => o.soft ?? 0)) * 0.3, uOver: over ?? PIXI.Texture.WHITE, uOverOn: over ? 1 : 0, uHull: hull ?? PIXI.Texture.WHITE, uHullOn: hull ? 1 : 0, uRock: rock ?? PIXI.Texture.WHITE, uRockOn: rock ? 1 : 0, uRockRun: rockRun(spec.kind, spec.current), uOverLift: spec.lift ?? size * 0.45, uPeak: held.peak, uAimed: blurs && (Number.isFinite(spec.waves) || blurs.deep < size * 3.5) ? 1 : 0, uWaveClock: 0, uWaveGap: WAVE_SPEED * wavePeriod(0), uSeaState: 0, uSwellLong: swellLength(0), uSwellClock: 0, uBreakSize: 1, uCells: cellsOf(), uMap: floorNow.texture, uMask: mask, uFlow: flow, uWaves: sheetOf(), uBed: spec.bed?.texture ?? PIXI.Texture.WHITE, uSand: spec.sand ?? PIXI.Texture.WHITE, uSandSize: spec.sand ? size * 4 : 0, uBedSize: spec.bed?.texture ? size * (spec.bed.squares ?? 4) : 0, uBedColour: spec.bed?.colourOnly ? 1 : 0, uMapRect: [floorNow.rect.x, floorNow.rect.y, floorNow.rect.width, floorNow.rect.height], uBox: [box.x, box.y, box.w, box.h], uTime: clock, uWind: 0.2, uSeaFloor: seaCalmFloor(spec.seaWaves), uGrid: size, uCurrent: Number.isFinite(spec.angle) ? (spec.current ?? 0.4) * 1.4 * motion.pace : 0, ...sunUniforms(PIXI), uPix: size, uFish: fishes, uFishSwing: swings, uFishCount: 0, uFishDim: 1, uFishLook: PIXI.Texture.EMPTY, uFishLookOn: 0, uStill: motion.streak ? 0 : spec.followsWind ? 0.35 + 1.3 * (spec.current ?? 0.4) : Number.isFinite(spec.angle) ? 0.12 : 1, uRough: motion.rough, uFoam: waterFoam(spec.kind, spec.current), uStrength: Math.min(1, Math.max(0, spec.current ?? 0.4)), uSwell: motion.swell, uStreak: motion.streak, uSea: motion.sea ? 1 : 0, uRapids: motion.rapids ? 1 : 0, uStream: stream ?? PIXI.Texture.WHITE, uStreamSize: [soft.w, soft.h], uStreamRange: lie ? lie.range : [0, 0, 1, 1], uBeach: motion.sea && spec.beach !== false ? 1 : 0, uSoft: spec.edge ?? 1, uDepthHold: spec.depth?.hold ?? 1, uDepthDark: spec.depth?.dark ?? 0, uDepthTint: spec.depth?.tint ? 1 : 0, uSwellDir: [0.8, 0.6], uDown: [Math.cos(spec.angle ?? 0), Math.sin(spec.angle ?? 0)], uRun: runOf(spec.areas, spec.angle ?? 0), uSun: 0, uFrozen: 0, uLightCount: 0, uWindDir: [0.8, 0.6], uToSun: [1, 0], uGlare: [box.x, box.y], uSunColor: [1, 1, 1], uLights: lights.lights, uLightColors: lights.colors, uRings: rings, uFillOn: 0, uFill: 1, uFillReach: 0, uFillFade: 0, uFillSrc: [0, 0] };
    const mesh = new PIXI.Mesh(geometry, PIXI.Shader.from(VERT, fragOf(qualityNow === 'full'), uniforms));
    mesh.eventMode = 'none'; (spec.root ?? root()).addChild(mesh); // (`root`: water with a place of its own, a pit's floor.)
    mesh.renderable = ready(mesh.shader.program); if (!mesh.renderable) shaderWaiting = true;
    skyAt = 0;
    return { over, hull, hullAt, hullKey: JSON.stringify(hullKey(spec.hulls)), rock, stream, mesh, mask, flow, box, roofed: !!spec.roofed, light: litParts(spec), keeps: !!spec.keeps, seaWaves: spec.seaWaves ?? '', waves: Number.isFinite(spec.waves) ? [Math.cos(spec.waves), Math.sin(spec.waves)] : null };
  };
  return {
    sync(list = [], { floor = null, quality = 'full' } = {}) {
      const picture = floor?.texture?.valid ? floor : list.length ? plainFloor() : null, wanted = picture ? list : [], changedLook = quality !== qualityNow || picture?.texture !== floorNow?.texture;
      qualityNow = quality; floorNow = picture;
      const seen = new Set();
      for (const spec of wanted) {
        seen.add(spec.id);
        // The shapes (most of what this compares) as numbers laid flat, checked one by one against the last; only the
        // rest goes through JSON.
        const shape = waterShapeNumbers(spec);
        const key = JSON.stringify([(spec.over ?? []).map((o) => [o.kind, o.soft, o.dark, !!o.across, !!o.painted, o.cut !== false, o.casts !== false, o.contact !== false]), spec.shade !== false, litParts(spec), !!spec.watery, spec.lift ?? null, spec.angle, spec.current, spec.kind, !!spec.followsWind, spec.waves ?? null, spec.map ?? null, spec.beach !== false, !!spec.sand, spec.edge ?? 1, spec.depth?.hold ?? 1, spec.depth?.dark ?? 0, !!spec.depth?.tint, spec.bed?.key ?? null, spec.bed?.edge ?? null, !!spec.bed?.texture, rocksBreak(spec.kind) && Number.isFinite(spec.angle) ? [rockKey(spec.rocks?.stones), hullKey(spec.rocks?.tiles), spec.rocks?.holes !== false] : null, quality]), had = known.get(spec.id);
        if (had && had.key === key && sameShapeNumbers(had.shape, shape) && !changedLook) { had.roofed = !!spec.roofed; had.seaWaves = spec.seaWaves ?? ''; had.light = litParts(spec); had.keeps = !!spec.keeps; if (spec.fill) had.fill = spec.fill; fillInto(had); swapHull(had, spec.hulls); continue; }
        if (had) { drop(had); known.delete(spec.id); }
        try { const entry = make(spec); if (entry) { entry.key = key; entry.shape = shape; entry.areas = spec.areas; entry.fill = spec.fill ?? null; fillInto(entry); known.set(spec.id, entry); } } catch (error) { console.warn('Animater | moving water', error); }
      }
      for (const [id, entry] of known) if (!seen.has(id)) { drop(entry); known.delete(id); }
    },
    tick(seconds, { sky = () => null, view = () => null, lights: sources = () => [], weather = () => null, flash = () => null, wind = 0, angle = 0.6, mostLights = MOST_LIGHTS, fish = () => null, fishLook = () => null, shade = () => null } = {}) {
      clock += seconds;
      if (shaderWaiting) { shaderWaiting = false; for (const entry of known.values()) if (!entry.mesh.renderable && !(entry.mesh.renderable = ready(entry.mesh.shader.program))) shaderWaiting = true; }
      const shadeNow = shade();
      const swimming = fish(), fishCount = Math.min(MOST_FISH, swimming?.list?.length ?? 0);
      for (let i = 0; i < fishCount; i++) { const o = swimming.list[i]; fishes[i * 4] = o.x; fishes[i * 4 + 1] = o.y; fishes[i * 4 + 2] = o.a; fishes[i * 4 + 3] = o.scale; swings[i] = o.swing; }
      const struck = flash(), lookUp = clock >= skyAt || !!struck || flashing; flashing = !!struck;
      if (lookUp) skyAt = clock + SKY_EVERY;
      const seen = view(), sky_ = lookUp ? (weather() ?? {}) : null, light = lookUp ? (struck ? { ...skyForFloors(struck), color: [0.85, 0.9, 1] } : skyForFloors(sky(), sky_.clouds)) : null;
      if (clock >= lightsAt) { lightsAt = clock + LIGHTS_EVERY; lightFade.pick(sources().filter(reachesWater), seen, mostLights); }
      lights = lightFade.step(seconds);
      const dir = [Math.cos(angle), Math.sin(angle)];
      for (const entry of known.values()) {
        const { box } = entry;
        if (entry.fill) fillInto(entry);
        // Off the view, or drained away: not drawn at all.
        entry.mesh.visible = !entry.gone && (!seen || (box.x < seen.x + seen.w && box.x + box.w > seen.x && box.y < seen.y + seen.h && box.y + box.h > seen.y));
        const w = entry.mesh.shader.uniforms;
        if (light) { w.uSun = entry.roofed ? 0 : light.shine * entry.light.day; w.uToSun = light.toSun; w.uSunColor = light.color; w.uGlare = glareAt(box, light); w.uFrozen = entry.keeps ? 0 : Math.min(1, Math.max(0, (Number(sky_.ice) || 0) * 2 - 0.2)); }
        if (!entry.mesh.visible) continue;
        if (shadeNow) { w.uSunlit = shadeNow.sunlit; w.uTreeShade = shadeNow.trees; w.uSceneRect = shadeNow.rect; } w.uFishCount = fishCount; w.uFishDim = swimming?.dim ?? 1; { const look = fishLook(); w.uFishLook = look ?? PIXI.Texture.EMPTY; w.uFishLookOn = look ? 1 : 0; } w.uPix = w.uGrid * (entry.mesh.worldTransform?.a || 1); w.uTime = clock; w.uWind = entry.roofed && !entry.seaWaves ? 0.02 : seaWindOf(entry.seaWaves, wind); w.uSeaFloor = seaCalmFloor(entry.seaWaves); entry.waveWind = (entry.waveWind ?? w.uWind) + (w.uWind - (entry.waveWind ?? w.uWind)) * Math.min(1, seconds / 20); { const period = wavePeriod(entry.waveWind), long = swellLength(entry.waveWind); w.uWaveClock += seconds / period; { const wide = (Math.abs(w.uSwellDir[0]) * entry.box.w + Math.abs(w.uSwellDir[1]) * entry.box.h) / w.uGrid; w.uWaveGap = waveGap(period, wide); w.uBreakSize = Math.min(1, wide / 7); } w.uSeaState = Math.min(1, Math.max(0, entry.waveWind)); w.uSwellLong = long; w.uSwellClock += seconds / long; } w.uWindDir = dir; w.uSwellDir = entry.waves ?? (w.uAimed ? (entry.aimedWith = turnedToward(entry.aimedWith ?? dir, dir, seconds / 20)) : dir); w.uLights = lights.lights; w.uLightColors = dimmedLights(entry, lights.colors); w.uLightCount = lights.count;
      }
    },
    addRing({ x, y, size = 0.7, keep = true } = {}) {
      if (!known.size) return;
      const slot = ringSlot(ringKeeps, rings, clock, nextRing, keep);
      if (slot < 0) return;
      rings.set([x, y, clock, size], slot * 4); ringKeeps[slot] = keep; nextRing = (slot + 1) % MOST_RINGS;
    },
    has: (id) => known.has(id),
    drawn: (id) => known.get(id)?.mesh.renderable === true,
    clear() { for (const entry of known.values()) drop(entry); known.clear(); floorNow = null; rings.fill(-99); },
    // Whether this draws the water at a point, so that what swims there is drawn in it, under the surface, rather than on top.
    holds(x, y) {
      const within = (p) => { let on = false; for (let i = 0, j = p.length - 2; i + 1 < p.length; j = i, i += 2) if ((p[i + 1] > y) !== (p[j + 1] > y) && x < ((p[j] - p[i]) * (y - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) on = !on; return on; };
      for (const { box, areas, fill } of known.values()) { if (fill?.out) continue; if (x < box.x || y < box.y || x > box.x + box.w || y > box.y + box.h) continue; if (areas?.some((a) => within(a) && !(a.holes ?? []).some(within))) return true; }
      return false;
    },
    get busy() { return known.size > 0; },
    get count() { return known.size; },
  };
}

// What it draws with, for warming ahead of the first frame (scene-shaders.mjs).
export const waterShaderSources = (full = true) => [[VERT, fragOf(full)]];
