// Movement feel: each floor's own marks at a moving token's feet (grit, sawdust, dust, grass, sand spray, snow powder,
// ripples, ice glints, mud splatter, footprints), and a drop shadow under a flier. Pure logic: the
// floor under a point, where along a token's drawn path a stride falls, what each stride kicks up and how it ages.
// Foundry and PIXI come in as options; main.mjs and movement-feel-render.mjs supply them. Drawn on each client only.
import { DEFAULT_SUN, sunReach } from './sun.mjs';

// One puff every this many squares of travel.
export const STRIDE = 0.6;
export const FLOORS = Object.freeze(['stone', 'wood', 'dirt', 'grass', 'sand', 'snow', 'water', 'ice', 'mud', 'pebbles', 'glass', 'metal', 'lava']);
export const FLOOR_CHOICES = Object.freeze([
  ['', 'From the scene (auto)'], ['stone', 'Stone'], ['pebbles', 'Pebbles (loose stones, gravel)'], ['wood', 'Wood'], ['dirt', 'Dirt'], ['grass', 'Grass'],
  ['sand', 'Sand'], ['snow', 'Snow'], ['water', 'Water'], ['ice', 'Ice'], ['mud', 'Mud'], ['glass', 'Glass'], ['metal', 'Metal (plates, grates, a ship\'s deck)'], ['lava', 'Cavern (lava; right-click it for fungus, crystals or mist)'],
  ['none', 'None (no step sounds, no marks)'],
]);
// A floor that makes nothing: no step sounds and no marks on it (a wing beat still sounds over it).
export const NO_FLOOR = 'none';
// The particle kinds movement-feel-render.mjs knows how to draw.
export const PARTICLE_KINDS = Object.freeze(['puff', 'ring', 'drop', 'scuff', 'chip', 'fleck', 'blade', 'tuft', 'streak', 'spark', 'crack', 'blob', 'print', 'groove', 'mound', 'wake', 'trample', 'hole']);
// What each floor kicks up per stride: a list of parts, each one particle kind thrown by one emitter.
//   emit 'burst': `count` bits thrown back from the foot in a cone (`cone` × π wide) at `speed` [min, max] squares/s,
//     jittered by `spread` squares; `align` turns each along its flight, else a random turn; `spin` (rad/s) tumbles
//     them; `hop` (squares) lifts them in an arc before they land. Low quality throws half.
//   emit 'foot': one mark at the foot (`back` squares behind it); `align` lays it along the heading; `sway` (rad)
//     bends it away and lets it spring back.
//   emit 'rings': `count` rings widening from the foot, `stagger` ms apart.
//   emit 'print': the creature's tracks (TRACKS, by its gait): footprints turned to the heading and sized by the
//     token's width, or a groove or smear along the path.
//   emit 'crack': a hairline crack on `chance` of strides.
//   emit 'trample': the floor pressed flat under the foot (left and right in turn, whatever the gait), laid along the
//     heading: `streaks` flattened blades in `color`, a couple in `light`; `spring` is how far it shrinks back as it
//     fades. Lasts like a print and shares the print budget.
// `size` is the radius in squares (prints and trample: in token widths), `life` ms, `grow` how much it swells (negative
// shrinks), `hold` the share of its life it stays at full strength before fading, `twinkle` flickers per life, `edge`
// a darker outline colour.
export const FLOOR_LOOK = Object.freeze({
  // Broken stone with lit and shaded faces, hopping, bouncing and settling, each with its shadow; a little dust.
  stone: { kind: 'grit', parts: [
    { kind: 'chip', emit: 'burst', art: 'stone', colors: [0x7d7b76, 0x5f5d59, 0x9a9892], count: 5, alpha: 1, size: 0.026, life: 1300,
      speed: [0.25, 0.6], cone: 1.5, spread: 0.12, spin: 11, hop: 0.09, bounce: 0.34, shadow: true, hold: 0.55, grow: 0 },
    { kind: 'puff', emit: 'burst', art: 'stoneDust', color: 0xb2afa8, count: 2, alpha: 0.32, size: 0.13, life: 800, speed: [0.1, 0.3], cone: 1.4, spread: 0.12, spin: 0.3, hold: 0.05, grow: [0.9, 1.3] },
  ] },
  // Loose stones: rounded, rolling on when they land, more of them and further; a little dust.
  pebbles: { kind: 'gravel', parts: [
    { kind: 'chip', emit: 'burst', art: 'pebble', colors: [0x8a8178, 0x6e665d, 0xa39a8e, 0x7a6a58], count: 6, alpha: 1, size: 0.037, life: 1700,
      speed: [0.3, 0.8], cone: 1.7, spread: 0.14, spin: 9, hop: 0.07, bounce: 0.4, roll: 0.6, shadow: true, hold: 0.65, grow: 0 },
    { kind: 'puff', emit: 'burst', art: 'stoneDust', color: 0xb2afa8, count: 2, alpha: 0.3, size: 0.13, life: 800, speed: [0.1, 0.3], cone: 1.4, spread: 0.12, spin: 0.3, hold: 0.05, grow: [0.9, 1.3] },
  ] },
  // Splinters with grain along them, and fine sawdust.
  wood: { kind: 'sawdust', parts: [
    { kind: 'chip', emit: 'burst', art: 'splinter', colors: [0xc9a877, 0xd8bc8e, 0xb08d5c], count: 3, alpha: 1, size: 0.05, life: 1100,
      speed: [0.2, 0.45], cone: 1.5, spread: 0.1, spin: 9, hop: 0.07, bounce: 0.25, shadow: true, thin: true, hold: 0.5, grow: 0 },
    { kind: 'fleck', emit: 'burst', art: 'sawdust', colors: [0xc9a877, 0xd8bc8e, 0xb08d5c], count: 5, alpha: 0.9, size: 0.012, life: 1300,
      speed: [0.1, 0.34], cone: 1.8, spread: 0.12, spin: 2, hop: 0.03, hold: 0.35, grow: 0 },
  ] },
  // A soft dust cloud with an uneven edge, and clods thrown out of it.
  dirt: { kind: 'dust', parts: [
    { kind: 'puff', emit: 'burst', art: 'dirtDust', color: 0x7a5c3a, count: 3, alpha: 0.5, size: 0.165, life: 950, speed: [0.18, 0.42], cone: 1.4, spread: 0.2, spin: 0.3, hold: 0.05, grow: [1.1, 1.5] },
    { kind: 'chip', emit: 'burst', art: 'clod', colors: [0x584431, 0x6a543c], count: 4, alpha: 1, size: 0.022, life: 1100, speed: [0.25, 0.6], cone: 1.5, spread: 0.12, spin: 8, hop: 0.07, bounce: 0.2, shadow: true, hold: 0.5, grow: 0 },
  ] },
  // Curved blades, deep at the root and bright at the tip, fluttering down with thin shadows; a few seeds; a tuft at the
  // foot that bends and springs back; and the grass trampled flat under each foot: darker streaks along the heading with a
  // few lighter flattened blades, held about 2 s, then springing back up over about 4 s.
  grass: { kind: 'blades', parts: [
    { kind: 'blade', emit: 'burst', art: 'blade', colors: [0x667f30, 0x76903a, 0x566e28], edge: 0x1d2c0e, count: 3, alpha: 0.8, size: 0.04,
      life: 800, speed: [0.12, 0.28], cone: 1.3, spread: 0.14, spin: 6, hop: 0.06, flutter: 0.08, shadow: true, thin: true, hold: 0.4, grow: 0 },
    { kind: 'fleck', emit: 'burst', art: 'seed', colors: [0x9c9a64], count: 1, alpha: 0.8, size: 0.008, life: 700, speed: [0.15, 0.4], cone: 1.5, spread: 0.1, spin: 3, hop: 0.05, hold: 0.3, grow: 0 },
    { kind: 'tuft', emit: 'foot', color: 0x56722a, edge: 0x1d2c0e, alpha: 0.5, size: 0.085, life: 700, spread: 0.04, sway: 0.8, grow: 0 },
    { kind: 'trample', emit: 'trample', color: 0x34491e, light: 0x7a9148, alpha: 0.42, size: 0.17, life: 6000, hold: 1 / 3,
      spring: 0.35, streaks: 7 },
  ] },
  // Fine grains sprayed back in an arc over a low soft plume, and shallow footprints that fade over about 6 s.
  sand: { kind: 'spray', parts: [
    { kind: 'puff', emit: 'burst', art: 'sandDust', color: 0xe3cc98, count: 2, alpha: 0.45, size: 0.14, life: 700, speed: [0.28, 0.58], cone: 0.9, spread: 0.1, spin: 0.3, hold: 0.05, grow: [0.8, 1.2] },
    { kind: 'chip', emit: 'burst', art: 'grain', colors: [0xe3cc98], count: 12, alpha: 1, size: 0.009, life: 650, speed: [0.4, 0.92], cone: 0.9, spread: 0.1, spin: 0, hop: 0.04, hold: 0.45, grow: 0 },
    { kind: 'print', emit: 'print', color: 0x9a7a45, alpha: 0.45, size: 0.11, life: 6000, hold: 0.35 },
  ] },
  // A powder plume, clumps with blue-grey undersides, and footprints that linger about 20 s: shadowed hollows on the white.
  snow: { kind: 'powder', parts: [
    { kind: 'puff', emit: 'burst', art: 'snowDust', color: 0xf3f6fa, count: 3, alpha: 0.75, size: 0.14, life: 950, speed: [0.12, 0.32], cone: 1.6, spread: 0.18, spin: 0.3, hold: 0.05, grow: [0.8, 1.2] },
    { kind: 'chip', emit: 'burst', art: 'snowClod', colors: [0xeaf0f6], count: 4, alpha: 1, size: 0.023, life: 1050, speed: [0.18, 0.45], cone: 1.5, spread: 0.12, spin: 3, hop: 0.07, bounce: 0.05, shadow: true, hold: 0.45, grow: 0 },
    { kind: 'print', emit: 'print', color: 0x6c7f97, alpha: 0.72, size: 0.11, life: 20000, hold: 0.6 },
  ] },
  // Ripples and droplets.
  water: { kind: 'ripple', parts: [
    { kind: 'ring', emit: 'rings', color: 0xd4e9f7, count: 2, alpha: 0.6, size: 0.28, life: 900, stagger: 160, grow: 1.6 },
    { kind: 'drop', emit: 'burst', color: 0xd4e9f7, count: 4, alpha: 0.65, size: 0.06, life: 900, speed: [0.18, 0.4], cone: 1.4, spread: 0.2, grow: 0.2 },
  ] },
  // Frost shards, cold glints that twinkle out, a thin skid along the heading, and now and then a hairline crack.
  ice: { kind: 'glint', parts: [
    { kind: 'chip', emit: 'burst', art: 'ice', colors: [0xcbe6f4], count: 3, alpha: 0.95, size: 0.019, life: 850, speed: [0.15, 0.4], cone: 1.6, spread: 0.12, spin: 8, hop: 0.04, bounce: 0.3, shadow: true, hold: 0.45, grow: 0 },
    { kind: 'spark', emit: 'burst', art: 'glint', colors: [0xffffff, 0xdff3ff, 0xc6e8ff], count: 3, alpha: 0.95, size: 0.05, life: 500, speed: [0.02, 0.08], cone: 2, spread: 0.22, twinkle: 2.5, grow: -0.6 },
    { kind: 'streak', emit: 'foot', color: 0xffffff, alpha: 0.55, size: 0.18, life: 700, back: 0.1, align: true, grow: 0.25 },
    { kind: 'crack', emit: 'crack', color: 0xe4f2ff, alpha: 0.8, size: 0.22, life: 2600, chance: 1 / 8, hold: 0.45, grow: 0 },
  ] },
  // Wet clods flung short, lumpy with a highlight, and wet footprints that linger about 12 s.
  mud: { kind: 'splatter', parts: [
    { kind: 'blob', emit: 'burst', art: 'mud', colors: [0x4a3420, 0x3b2a1a, 0x5a4128], count: 5, alpha: 1, size: 0.03, life: 1600,
      speed: [0.2, 0.5], cone: 1.4, spread: 0.1, spin: 4, hop: 0.09, shadow: true, hold: 0.6, grow: 0.1 },
    { kind: 'print', emit: 'print', color: 0x2c1f13, alpha: 0.5, size: 0.11, life: 12000, hold: 0.55 },
  ] },
  // A bright glint where the foot comes down and a faint smudge that fades (nothing thrown).
  glass: { kind: 'gleam', parts: [
    { kind: 'spark', emit: 'burst', art: 'glint', colors: [0xffffff, 0xe8f6ff], count: 2, alpha: 0.95, size: 0.055, life: 420, speed: [0, 0.04], cone: 2, spread: 0.12, twinkle: 1.5, grow: -0.5 },
    { kind: 'puff', emit: 'burst', art: 'smear', color: 0xcfe4f0, count: 1, alpha: 0.2, size: 0.115, life: 950, speed: [0, 0.03], cone: 2, spread: 0.02, hold: 0.2, grow: 0.15 },
  ] },
  // Bright flecks off the plates, bouncing high, and now and then a spark from a nailed boot.
  metal: { kind: 'grime', parts: [
    { kind: 'chip', emit: 'burst', art: 'metal', colors: [0x55595e, 0x6b6f74, 0x3f4247], count: 3, alpha: 1, size: 0.014, life: 750, speed: [0.2, 0.5], cone: 1.6, spread: 0.1, spin: 9, hop: 0.05, bounce: 0.45, shadow: true, hold: 0.45, grow: 0 },
    { kind: 'spark', emit: 'burst', art: 'metalSpark', colors: [0xffd9a0], count: 1, chance: 0.5, alpha: 1, size: 0.035, life: 240, speed: [0.08, 0.2], cone: 1.6, spread: 0.06, hold: 0.1, grow: -0.6 },
  ] },
  // Crust breaking underfoot: dark bits, and embers flying up from what shows beneath.
  lava: { kind: 'embers', parts: [
    { kind: 'chip', emit: 'burst', art: 'stone', colors: [0x2c2522, 0x3d2f29, 0x1f1a18], count: 3, alpha: 1, size: 0.024, life: 900, speed: [0.2, 0.5], cone: 1.5, spread: 0.1, spin: 9, hop: 0.06, bounce: 0.25, shadow: true, hold: 0.5, grow: 0 },
    { kind: 'spark', emit: 'burst', art: 'metalSpark', colors: [0xffb24a, 0xff7a1f, 0xffd98a], count: 3, alpha: 1, size: 0.035, life: 620, speed: [0.1, 0.32], cone: 2, spread: 0.1, hold: 0.2, grow: -0.6 },
  ] },
});
const isFloor = (value) => FLOORS.includes(value) || value === NO_FLOOR;

const OUTDOORS = /outdoor|outside|exterior|forest|woods|woodland|jungle|field|meadow|plain|prairie|road|path|trail|camp|village|town|city|street|market|square|farm|garden|desert|dune|beach|coast|shore|island|swamp|marsh|hill|mountain|cliff|valley|canyon|wilderness|grass|clearing|ruins|graveyard|cemetery|battlefield|bridge|river|lake|snow|tundra|winter/i;
// From the scene: global illumination, or a name or background path that sounds outdoors, is dirt; else stone.
export function autoFloor({ globalLight = false, name = '', background = '' } = {}) {
  if (globalLight) return 'dirt';
  return OUTDOORS.test(`${name ?? ''} ${background ?? ''}`) ? 'dirt' : 'stone';
}
export const sceneFloor = ({ flag, ...scene } = {}) => (isFloor(flag) ? flag : autoFloor(scene));

const WATERY = /water|river|lake|pond|sea|stream|swamp/i;
// What a region's step walks as when it gives the ground back to the map (a river's "Dry" step): no floor of its own, whatever
// its name says, so the scene's floor shows through.
export const MAP_FLOOR = 'map';
// A Region's own floor: its flag, else water when its name says so, else none (the scene floor shows through).
export function regionFloor({ name = '', flag } = {}) {
  if (flag === MAP_FLOOR) return null;
  if (isFloor(flag)) return flag;
  return WATERY.test(name ?? '') ? 'water' : null;
}
// The floor at a point: the last listed region that contains it and has a floor, else the scene's.
export function floorAt(point, { sceneFloor: base = 'stone', regions = [], testPoint }) {
  let found = null;
  for (const region of regions ?? []) {
    try {
      const floor = regionFloor(region);
      if (floor && testPoint(region, point)) found = floor;
    } catch { /* a broken region never breaks the floor */ }
  }
  return found ?? base;
}

// Whether a creature below a region standing over water is on it all the same (pure): whoever is not swimming is. Nobody walks about underneath a dock in the water; only a swimmer is down there.
export const onWhatStandsOver = ({ elevation = 0, bottom = -Infinity, action = '' } = {}) => elevation < bottom && action !== 'swim';

const FLY = new Set(['fly', 'flying', 'hover', 'hovering', 'levitating']);
// Off the ground: moving by the fly movement action, or with a flying status. Height alone is not flight: a creature
// on a ledge, balcony or raised platform stands there.
export function isFlying({ action, statuses } = {}) {
  if (String(action ?? '').toLowerCase() === 'fly') return true;
  for (const status of statuses ?? []) if (FLY.has(String(status).toLowerCase())) return true;
  return false;
}

// How tall a creature lying prone stands, a share of its width (a standing one: 0.8), for the shadow it casts.
export const LYING_BODY = 0.12;

// A flier's shadow: an ellipse under its feet, pushed down-right (light from the top left) and shrunk and faded by
// height. `lift` is height above the floor in scene distance units; `width` the token's width in pixels. `grounded`:
// the softer shadow a standing creature casts with "Shadows under every token".
// How far a light's shadow moves for each pixel a hovering creature bobs: more than the creature, as a shadow does when
// the light is low, and enough to see.
const BOB_SHADOW = 2;
export const GROUND_SHADOW = 0.55;
export function shadowGeometry({ x, y, width, lift = 0, distance = 5, grid = 100, grounded = false }) {
  // At its feet: a flat ellipse straight below the creature (centred left to right), mostly under its token with its
  // lower half showing past the bottom edge, so even opaque full-frame art shows it. The higher it flies, the further
  // down it falls and the smaller and fainter it gets.
  const h = Math.min(12, Math.max(0, Number(lift) || 0) / (distance || 5));
  const w = Number(width) || grid;
  const rx = w * Math.max(0.3, 0.42 - 0.01 * h);
  // (In full sun as dark as a real one on a painted map: a little over half, measured against photographs.)
  if (grounded) return { x, y: y + w * 0.4, rx: w * 0.4, ry: w * 0.16, alpha: GROUND_SHADOW };
  // `width` and `lift` (in squares) for a shadow drawn in the flier's own shape (flier-silhouette.mjs), and `fall`
  // where that one lies: cast down and to the right as the light falls, further the higher it flies, so it shows
  // past the creature's own art (a ring token's disc hides what lies under it).
  const fall = { x: x + w * 0.1 * h, y: y + w * (0.35 + 0.1 * h) };
  return { x, y: y + w * Math.min(0.6, 0.45 + 0.015 * h), rx, ry: rx * 0.4, alpha: Math.max(0.25, 0.55 - 0.025 * h), width: w, lift: h, fall };
}

// Taking off and landing: the downdraft of wings (or a spell's lift) throws the floor out to both sides of the
// creature — dust off dirt, grit off stone, spray off water, a flurry off snow — and a landing also presses a ring of
// it flat. Bigger creatures throw it further. `landing` makes it heavier.
const DOWNDRAFT = Object.freeze({
  stone: { kind: 'puff', colors: [0xb8b6b0, 0xc8c6c0, 0xa8a6a0], alpha: 0.6 },
  wood: { kind: 'puff', colors: [0xdcc49a, 0xcdb48a], alpha: 0.55 },
  dirt: { kind: 'puff', colors: [0xb59a72, 0xc4ab84, 0xa48a62], alpha: 0.7 },
  grass: { kind: 'blade', colors: [0xb4dc58, 0xc6e86c, 0xa2cf45], edge: 0x2a4a14, alpha: 0.9, small: true },
  sand: { kind: 'puff', colors: [0xf0deb4, 0xe8d29e, 0xfaeccc], alpha: 0.7 },
  snow: { kind: 'puff', colors: [0xffffff, 0xf4f8fc, 0xdde8f2], alpha: 0.85 },
  water: { kind: 'drop', colors: [0xcfe8ff, 0xb4d8f4, 0xeaf6ff], alpha: 0.7, small: true, ring: 0xd8ecff },
  ice: { kind: 'puff', colors: [0xdff0ff, 0xc8e2f6], alpha: 0.55 },
  mud: { kind: 'drop', colors: [0x5a4430, 0x4a3826, 0x6a5238], alpha: 0.75, small: true },
});
export function downdraft(floor, at, { seed = '', grid = 100, width = grid, landing = false } = {}) {
  const look = DOWNDRAFT[floor] ?? DOWNDRAFT.stone;
  const random = rng(`${seed}:downdraft:${landing ? 'land' : 'lift'}:${Math.round(at.x)}:${Math.round(at.y)}`);
  const body = clamp((Number(width) || grid) / (grid || 100), 0.4, 8), reach = Math.sqrt(body), unit = grid * Math.pow(body, 0.85);
  const out = [], perSide = landing ? 10 : 8;
  for (const side of [0, Math.PI]) for (let i = 0; i < perSide; i++) {
    // Mostly sideways, a little forward and back: two fans from under the creature's middle.
    const angle = side + (random() - 0.5) * 1.1, speed = grid * reach * (landing ? 1.1 : 0.85) * (0.6 + random() * 0.6);
    // From the token's edge, so the burst shows past its art from the first frame.
    const startOut = width * (0.4 + random() * 0.15);
    out.push({
      kind: look.kind, color: look.colors[Math.floor(random() * look.colors.length) % look.colors.length], ...(look.edge ? { edge: look.edge } : {}),
      x: at.x + Math.cos(angle) * startOut, y: at.y + width * 0.3 + Math.sin(angle) * startOut * 0.5,
      vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed * 0.5,
      radius: unit * (look.small ? 0.06 : 0.17) * (0.7 + random() * 0.6), alpha: look.alpha * (0.7 + random() * 0.3),
      grow: look.small ? 0 : 1.6 + random() * 0.8, delay: Math.round(random() * 80), life: Math.round((landing ? 1000 : 850) * (0.8 + random() * 0.4)),
      rotation: look.kind === 'blade' ? angle : random() * Math.PI * 2, spin: look.kind === 'blade' ? (random() - 0.5) * 16 : 0, hold: 0.2,
      ...(look.small ? { hop: unit * 0.08 * (0.6 + random() * 0.8) } : {}),
    });
  }
  if (landing) out.push({ kind: 'ring', color: look.ring ?? look.colors[0], x: at.x, y: at.y + width * 0.3, vx: 0, vy: 0, radius: width * 0.35,
    alpha: look.alpha * 0.7, grow: 1.6, delay: 0, life: 700, rotation: 0, spin: 0 });
  return out;
}

// The shadow a flier casts on the creatures below it: as wide as the flier, cast down and to the right (light from the
// top left) further the higher it flies, and fainter. Drawn only on creatures; the floor keeps the small shadow at its
// feet (shadowGeometry), which stays readable under any art.
// Real light, in lux, for weighing the sun against a light source: open sky by the scene's darkness, about 100,000 at noon
// (0), 400 at a clear sunset (0.4), 0.1 by night (1); the moon a few tenths; a torch, lantern or light spell about 20 at its
// bright edge (a 300-lumen lantern a square off gives some 10). From published daylight and lamp figures (lux tables).
export const LIGHT_LUX = Object.freeze({ noon: 100000, lamp: 20, moon: 0.25 });
export const skyLux = (darkness) => Math.pow(10, 5 - 6 * Math.min(1, Math.max(0, Number(darkness) || 0)));
export function castShadowGeometry({ x, y, width, lift = 0, distance = 5, grid = 100 }) {
  const h = Math.min(12, Math.max(0, Number(lift) || 0) / (distance || 5)), w = Number(width) || grid;
  return { x: x + w * 0.1 * h, y: y + w * (0.3 + 0.1 * h), rx: w * 0.65, ry: w * 0.55, alpha: Math.max(0.3, 0.65 - 0.025 * h), width: w, lift: h };
}

// Where a creature's shadows fall, by the lights: { sun, lamp }, each { dx, dy, alpha, soft } or null (offset from
// the creature in pixels; alpha scales its strength). Every light casts its own, by its share of the light there: in
// full day the sun's is dark and a torch's barely shows; at dusk both; at night only the torch's. `light` is the
// strongest light reaching it (surrounding-light.mjs lightAround: strength 0–1 and angle in degrees toward the
// light, null all round), `darkness` the scene's there (0 day, 1 night); the scene's `sun` (sun.mjs: { angle,
// height, strength }, the top left fairly high when not given, null none) throws it away from itself, further the
// lower it stands. `grid` is the square in pixels. `grounded`: a creature standing on the floor (`lift` then its
// body's height), its shadow from its feet, shorter and lighter than a flier's. `lightHeight`: the light's height
// above the floor in squares (a light on the floor, as most placed lights are, is taken as held up or on a wall, a
// square and a half). A light above the creature throws the shadow as far as it really would (shorter the higher the light,
// longer and fainter as the creature climbs toward it); one level with it or below throws none on the floor.
// `lights`: each light on its own instead (lightAround of that light alone, with its `height` in squares and a `key`):
// every one of them casts its own shadow, returned as `lamps` ({ key, dx, dy, alpha, soft }), `lamp` the strongest.
export function shadowFalls({ width, lift = 0, body, light = null, lights = null, darkness = 0, lightHeight = 0, sun: sky = DEFAULT_SUN, grid = 100, grounded = false } = {}) {
  const w = Number(width) || 100, g = Number(grid) || 100, dark = Math.min(1, Math.max(0, Number(darkness) || 0));
  // The moon (sky.moon) shines by night: darkness is its time, not a reason to fade.
  const sun = sky ? (sky.moon ? 1 : Math.max(0, 1 - dark * 1.2)) * Math.min(1, Math.max(0, Number(sky.strength) || 0)) : 0;
  // How much of the light there each gives, as real light goes (lux): the sky by the darkness, the moon faint, a lamp by
  // its strength there (LIGHT_LUX). A torch beside the noon sun is nothing; by dusk it shows; by night it is all there is.
  const skyShare = sun > 0 ? (sky.moon ? LIGHT_LUX.moon : skyLux(dark)) * Math.min(1, Math.max(0, Number(sky.strength) || 0)) : 0;
  // How tall the creature stands (`body`, squares; a standing creature's is its `lift` when not given), the top of it,
  // and the height its shadow is thrown from: a standing creature's whole height from its feet, a flier's middle.
  const tall = Math.max(0, Number.isFinite(body) ? body : grounded ? Number(lift) || 0 : 0), up = grounded ? 0 : Math.max(0, Number(lift) || 0);
  const top = up + tall, h = grounded ? tall : up + tall / 2;
  // A light at or below the creature's top (a torch below a flier, or below a dragon even on the ground) shines up past
  // it: no floor shadow from it. How bright each is there (`shine`; a faint colour, as the Light spell's, lights as
  // much), else its strength; how much each lights the creature: the sun by the day, a lamp by its strength there,
  // weaker beside daylight.
  const lamps = (Array.isArray(lights) ? lights : light ? [{ ...light, height: lightHeight }] : []).map((l) => {
    const lh = Math.max(1.5, Number(l?.height) || 0), shines = Number(l?.shine ?? l?.strength) || 0;
    // A creature standing taller than the light (a dragon by a torch) still throws one, from its body below the light.
    return l && shines >= 0.08 && (grounded || lh > top) ? { l, lh, cast: grounded ? Math.min(h, 0.75 * lh) : h, shines, share: Math.min(1, shines) * LIGHT_LUX.lamp } : null;
  }).filter(Boolean);
  const total = skyShare + lamps.reduce((sum, lamp) => sum + lamp.share, 0);
  // Each shadow's strength by its light's share: the main one whole, a light giving under a tenth casts none.
  const weight = (part) => (total > 0 && part / total >= 0.1 ? Math.min(1, part / total / 0.6) : 0);
  // One rule for every shadow: `length` is how far the light really throws it (from a standing creature's feet, or
  // the whole body of a flier); past `cap` it fades rather than growing. A flier's sits whole at that distance (at
  // least clear of its art); a standing creature's starts at its feet and stretches out along the light, as dark all
  // the way as a real one, a little softer the longer it gets. `soft` adds to that: crisp in sunlight, a little softer by a close light, more in dim.
  // The cap goes with the creature's size (a dragon's shadow is as long against it as a cat's), else big creatures'
  // shadows hit it first and faded.
  const fall = (angle, length, vis, soft) => {
    const cap = (grounded ? 3 : 6) * Math.max(g, w), reach = Math.min(cap, length), away = ((angle + 180) * Math.PI) / 180;
    let alpha = vis * (length > cap ? cap / length : 1);
    if (!grounded) {
      const at = Math.max(reach, w * 0.35);
      return { dx: Math.cos(away) * at, dy: Math.sin(away) * at, alpha, soft: Math.min(1, soft) };
    }
    const stretch = 1 + reach / w;
    return { dx: Math.cos(away) * reach / 2, dy: Math.sin(away) * reach / 2, alpha, soft: Math.min(1, soft + 0.05 * (stretch - 1)) };
  };
  let sunFall = null;
  const lampFalls = lamps.filter(({ share }) => weight(share) > 0).map(({ l, lh, cast, shines, share }, i) => {
    // In the light's bright radius the shadow is dark and crisp; out in its dim light, faint and soft.
    const shine = Number.isFinite(l.brightness) ? l.brightness : Math.min(1, shines);
    // A lone light in the dark (most of what lights the creature, nothing filling in) casts a deep shadow, up to 1.6
    // times as dark; beside other light or daylight, as before.
    const lone = dark * Math.min(1, Math.max(0, (share / total - 0.7) / 0.3));
    const vis = (0.3 + 0.7 * shine) * weight(share) * (1 + 0.6 * lone), soft = 0.25 + 0.6 * (1 - shine), key = l.key ?? i;
    // Lit from all round: no side to fall on, a small shadow straight under.
    if (l.angle === null || l.angle === undefined) return { key, dx: 0, dy: w * 0.1, alpha: vis, soft };
    // As far as it really falls: the light's distance times how high the creature is against how high the light is.
    return { key, ...fall(l.angle, (Number(l.distance) || w) * (cast / (lh - cast)), vis, soft) };
  });
  // The sun: as far as its height throws the creature's.
  if (sun > 0 && weight(skyShare) > 0) sunFall = fall(sky.angle, sunReach(h * g, sky.height), sun * weight(skyShare), 0.1 + 0.5 * (1 - sun));
  const strongest = lampFalls.reduce((best, f) => (!best || f.alpha > best.alpha ? f : best), null);
  const { key: _key, ...lampFall } = strongest ?? {};
  return { sun: sunFall, lamp: strongest ? lampFall : null, lamps: lampFalls };
}

// The stronger of a creature's shadows (shadowFalls), or none: { dx, dy, alpha 0 } in the dark with no light.
export function shadowFall(args = {}) {
  const { sun, lamp } = shadowFalls(args);
  return (sun && (!lamp || sun.alpha >= lamp.alpha) ? sun : lamp) ?? { dx: 0, dy: 0, alpha: 0, soft: 1 };
}

// Where a copy of a standing animal goes as its shadow (pure). shadowFall gives the middle of a shadow stretched from the feet along the light; a copy keeps its own length, and that far off it would come away from its feet.
export const standingCopyFall = (fall) => (fall ? { ...fall, dx: fall.dx / 2, dy: fall.dy / 2 } : fall);

// Dripping out of the water (the "Creatures drip out of the water" setting): for DRIP_MS after it leaves deep water
// (half that, more lightly, after wading through a water floor), each stride drops a few drops around the creature,
// fewer as it dries. Wet footprints are the floor's own (ground trails);
// these fall from its body.
export const DRIP_MS = 8000;
export function dripsFor(at, { seed = '', grid = 100, width = grid, wet = 1, n = 0 } = {}) {
  if (!(wet > 0)) return [];
  const random = rng(`${seed}:drip:${n}`), count = Math.round(1 + 3 * wet * Math.min(2, (Number(width) || grid) / (grid || 100)));
  const out = [];
  for (let i = 0; i < count; i++) {
    const a = random() * Math.PI * 2, r = (Number(width) || grid) * (0.15 + random() * 0.3);
    out.push({ kind: 'drop', color: random() < 0.5 ? 0x9cc8e8 : 0xbfe0f4, x: at.x + Math.cos(a) * r, y: at.y + Math.sin(a) * r * 0.8,
      vx: 0, vy: 0, radius: grid * (0.02 + random() * 0.015), alpha: 0.6 + 0.3 * wet, delay: Math.round(random() * 200),
      life: 900 + Math.round(random() * 500), rotation: 0, spin: 0, grow: 0.6, hold: 0.3 });
  }
  return out;
}

// A shadow passing over creatures on the ground: the standing creatures (x, y their centre, width) it falls on.
// Their art then shows the shadow too, not only the floor between them. A shadow laid along a light (`fall` its middle,
// `along` its direction in radians, `stretch` how far it is drawn out along it) is measured as laid.
export function shadowCovers(geom, grounded = []) {
  if (!geom) return [];
  const at = geom.fall ?? geom, along = Number(geom.along) || 0, cos = Math.cos(along), sin = Math.sin(along);
  const reach = geom.rx * Math.max(1, Number(geom.stretch) || 1), across = geom.ry;
  return grounded.filter((t) => {
    const half = (Number(t.width) || 0) / 2, ox = t.x - at.x, oy = t.y - at.y;
    const u = Math.max(0, Math.abs(ox * cos + oy * sin) - half), v = Math.max(0, Math.abs(-ox * sin + oy * cos) - half);
    return (u / reach) ** 2 + (v / across) ** 2 < 1;
  }).map((t) => ({ x: t.x, y: t.y, width: t.width, ...(t.ring ? { ring: t.ring } : {}) }));
}

// Whether `caster` (x, y its centre, width, elevation, order: where it is drawn among creatures at its elevation) lies
// over creature `t` on the same floor, drawn after it (a top-down token over the creatures beneath it). Its shadow is
// then not laid over `t`'s art, which the caster's own art covers there: the shade, drawn above the tokens on that floor,
// would darken the caster instead. (A flier is drawn above the shade by its elevation, so it never is.)
export function drawnOver(caster, t) {
  if (!caster || !t) return false;
  if ((Number(caster.elevation) || 0) !== (Number(t.elevation) || 0)) return false;
  if ((Number(caster.order) || 0) <= (Number(t.order) || 0)) return false;
  const reach = ((Number(caster.width) || 0) + (Number(t.width) || 0)) / 2;
  return Math.abs(t.x - caster.x) < reach && Math.abs(t.y - caster.y) < reach;
}

// A standing creature's grounding rim: a tight soft shadow hugging it, so it sits on the floor rather than floating
// over it, whatever the light (what a renderer calls ambient occlusion): its own outline a little larger, nudged a hair
// away from its main light (`away`, that light's fall { dx, dy }), darker on its shadow side. Only where its art stands
// free: a token in a ring (`ring`) is a coin, and a disc round it read as a coin's drop shadow; art with no outline of
// its own gets none either (the layer draws a rim only in the art's shape). Null when it has none.
export function rimGeometry({ x, y, width, art = null, ring = false, away = null }) {
  if (!art || ring) return null;
  const w = Number(width) || 100, far = Math.hypot(Number(away?.dx) || 0, Number(away?.dy) || 0);
  const at = far > 0.5 ? { x: x + (away.dx / far) * 0.03 * w, y: y + (away.dy / far) * 0.03 * w } : { x, y };
  return { rim: true, x, y, fall: at, width: w, rx: w * 0.5, ry: w * 0.5, art, along: 0, stretch: 1.08, flat: 1.08, lift: 1, alpha: 0.4 };
}

// Where along each token's drawn path a stride falls. The first stride after a stop or a jump is half long, so a short
// step still shows. A frame's move longer than `maxJump` (a teleport or instant move) resets without a stride.
export function createStrideTracker({ stride, maxJump }) {
  const states = new Map();
  const reset = (id, point) => { states.set(id, { x: point.x, y: point.y, left: stride / 2, index: states.get(id)?.index ?? 0 }); };
  const step = (id, point) => {
    const state = states.get(id);
    if (!state) { reset(id, point); return []; }
    const dx = point.x - state.x, dy = point.y - state.y, length = Math.hypot(dx, dy);
    if (length > maxJump) { reset(id, point); return []; }
    const out = [];
    if (length > 0) {
      const heading = Math.atan2(dy, dx);
      let travelled = 0;
      while (length - travelled >= state.left) {
        travelled += state.left;
        state.left = stride;
        const t = travelled / length;
        out.push({ x: state.x + dx * t, y: state.y + dy * t, heading, index: ++state.index });
      }
      state.left -= length - travelled;
      state.x = point.x; state.y = point.y;
    }
    return out;
  };
  return { step, reset, forget: (id) => states.delete(id), clear: () => states.clear(), has: (id) => states.has(id) };
}

// Same seed and stride index, same dust on every screen.
function rng(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const between = (range, r) => (Array.isArray(range) ? range[0] + (range[1] - range[0]) * r : (range ?? 0));
const round3 = (v) => Math.round(Math.max(-1, Math.min(1, v)) * 1000) / 1000;
// A hairline crack in unit space (-1..1): a jagged main line and one branch off it, as flat [x, y, ...] polylines.
function crackLines(random) {
  const main = [];
  for (let i = 0; i <= 5; i++) main.push(round3(-1 + i * 0.4), round3((random() - 0.5) * 0.6));
  const from = 2 + Math.floor(random() * 2), bx = main[from * 2], by = main[from * 2 + 1], dir = random() < 0.5 ? -1 : 1;
  const branch = [bx, by, round3(bx + 0.2 + random() * 0.2), round3(by + dir * (0.3 + random() * 0.2)),
    round3(bx + 0.35 + random() * 0.25), round3(by + dir * (0.55 + random() * 0.3))];
  return [main, branch];
}
// How each gait (creature-gait.mjs) marks soft floors. `feet`: 'biped' one print per stride, left and right in turn;
// 'quad' a front and a hind print per stride on one side, then the other (four prints per two strides, staggered);
// 'cluster' one cluster of tiny leg dots per stride; 'groove' a continuous wavy furrow, 'smear' a continuous wide
// smear (one segment per stride, no prints). `size` scales the print against the token's width; `tail` also drags
// a thin line between the prints; 'paced' one big print at a time, left and right in turn, `spread` of the token's width
// to each side, spaced by the creature's size so no print lands on the last. The renderer picks each print's shape by its `gait`.
export const TRACKS = Object.freeze({
  boots: { feet: 'biped', size: 1 },
  talons: { feet: 'biped', size: 1.05 },
  dragon: { feet: 'paced', size: 0.95, tail: true, spread: 0.22 },
  paws: { feet: 'quad', size: 0.62 },
  padded: { feet: 'quad', size: 0.8 },
  webbed: { feet: 'quad', size: 0.7 },
  hooves: { feet: 'quad', size: 0.55 },
  claws: { feet: 'quad', size: 0.75, tail: true },
  legs: { feet: 'cluster', size: 1.5 },
  slither: { feet: 'groove' },
  ooze: { feet: 'smear' },
  roots: { feet: 'biped', size: 1.1 },
  // Two long ruts a wheel-track apart, pressed deep in mud and snow and faint on stone. `spread` is each rut's distance
  // from the middle, in token widths; `thick` how wide the rut is; `team` what pulls it, which walks the line between the
  // ruts and leaves its own prints there (a wagon's track is two ruts with hoofprints down the middle, never ruts alone).
  wheels: { feet: 'ruts', spread: 0.33, thick: 0.055, team: 'hooves' },
  barrow: { feet: 'ruts', spread: 0.19, thick: 0.045, team: 'boots' },
  // A sled has no wheels to cut in: two broad smooth grooves, with the pack that pulls it printing between them.
  runners: { feet: 'ruts', spread: 0.24, thick: 0.11, team: 'paws' },
});
// What a walking plant sheds (the 'roots' gait): a leaf every other stride, on any floor but water, in its own colour
// (green to dry brown) whatever the ground, turned every which way; it lasts as a print does.
export const LEAF_COLORS = Object.freeze([0x5f8a3b, 0x77983f, 0x4f7a34, 0x8a7a3a]);
export function shedLeaf(floor, at, { width = 100, life = 15000 } = {}) {
  const index = at.index ?? 0;
  if (floor === 'water' || index % 2) return null;
  const heading = at.heading ?? 0, across = heading + Math.PI / 2, turn = ((index * 0.6180339887) % 1);
  const side = (index / 2) % 2 ? 1 : -1, d = -0.3 * width, a = (0.18 + 0.1 * turn) * width * side;
  return { kind: 'print', gait: 'leaf', color: LEAF_COLORS[Math.floor(turn * LEAF_COLORS.length) % LEAF_COLORS.length], alpha: 0.9,
    x: at.x + Math.cos(heading) * d + Math.cos(across) * a, y: at.y + Math.sin(heading) * d + Math.sin(across) * a,
    radius: width * 0.08, rotation: heading + (turn - 0.5) * 5, vx: 0, vy: 0, delay: 0, spin: 0, grow: 0, life, hold: 0.5 };
}
// How far a wheel wanders off its line, in rut widths, after `along` squares (pure): no wheel tracks dead straight, and
// reading it off the distance travelled rather than off the stride means one stride's piece ends exactly where the next
// begins, so the two ruts run on without a kink or a seam.
export const rutWander = (along = 0, side = 1) =>
  Math.sin(along * 0.9 + side * 1.7) * 0.4 + Math.sin(along * 2.3 + side * 4.1) * 0.25;
// How deep the rut is pressing after `along` squares (pure), 0 to 1: it bites where the ground is soft and lets go
// where it firms, so the track is never one even band of ink.
export const rutBite = (along = 0) =>
  0.5 + 0.5 * (0.5 + 0.5 * Math.sin(along * 1.7 + 0.7) * Math.cos(along * 0.5));

const mod = (n, m) => ((n % m) + m) % m;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
// How a foot sits to the line of travel, in degrees: its usual turn outward (a bird's turn a little in), and how much each step differs from that.
export const STEP_TURN = Object.freeze({ boots: [7, 4], talons: [-4, 5], dragon: [16, 6], claws: [22, 8], paws: [3, 5], cat: [3, 5], padded: [6, 4], webbed: [25, 8], hooves: [1, 3], cloven: [1, 3], roots: [10, 10], legs: [0, 14] });
// A number from -1 to 1 for one step of one creature (pure): the same on every screen.
export function stepNoise(seed, step, salt) {
  let h = 2166136261; const text = `${seed}:${step}:${salt}`;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (((h ^ (h >>> 16)) >>> 0) / 4294967295) * 2 - 1;
}
// A tail's drag over the stride just walked (pure): as broad as the creature is big, swaying gently, and leaving along
// the way it came (`at.turnFrom`, the last stride's heading, `bend` how far it has turned since) to arrive along this
// stride's: each piece starts where the last one ended, the way it ended, one smooth line through a turn.
export function tailDrag(at, { half, width, base = {}, part = {}, flip = 1 } = {}) {
  const heading = at.heading ?? 0, from = Number.isFinite(at.turnFrom) ? at.turnFrom : heading;
  const turn = Math.atan2(Math.sin(heading - from), Math.cos(heading - from)), bend = Math.max(-1.2, Math.min(1.2, turn));
  return { ...base, kind: 'groove', gait: 'claws', color: part.color, x: at.x - Math.cos(heading) * half, y: at.y - Math.sin(heading) * half,
    radius: half * 1.08, rotation: heading, grow: 0, flip, bend,
    amp: clamp((0.012 * width) / half, 0.01, 0.2), thick: clamp((0.035 * width) / half, 0.01, 0.5), alpha: (part.alpha ?? 1) * 0.6 };
}
// One stride's tracks for `gait` from a floor's print part. Big creatures print less often (a Huge one every other
// stride, a Gargantuan or bigger every third) with bigger prints; grooves and smears never break.
// `printWidth` sizes each print where that differs from `width`, which spaces them: a wagon's team walks a narrow line
// between the ruts, but a harnessed horse's hoof is the same hoof it leaves walking on its own (Roi, of a wagon's team:
// "the horse footprints are too small for it's size" — they were sized by the narrowed width and so came out half).
export function tracksFor(gait, part, base, at, { grid, width, printWidth = width, seed = '', shape = gait }) {
  // 'unknown' (a creature Animater cannot place, or a wheeled thing) and any other unlisted gait: no tracks at all.
  const track = TRACKS[gait], heading = at.heading ?? 0, index = at.index ?? 0;
  if (!track) return [];
  const across = heading + Math.PI / 2;
  const place = (d, a) => ({ x: at.x + Math.cos(heading) * d + Math.cos(across) * a, y: at.y + Math.sin(heading) * d + Math.sin(across) * a });
  // A furrow segment spanning the stride just walked, centred half a stride back; `amp` and `thick` in segment radii.
  const half = (grid * STRIDE) / 2;
  const segment = (shape, extra) => ({ ...base, kind: 'groove', gait: shape, color: part.color, ...place(-half, 0),
    radius: half * 1.08, rotation: heading, grow: 0, flip: mod(index, 2) ? 1 : -1, ...extra });
  if (track.feet === 'groove') return [segment('slither', { amp: clamp((0.1 * width) / half, 0.04, 0.5), thick: clamp((0.05 * width) / half, 0.02, 0.25) })];
  if (track.feet === 'smear') return [segment('ooze', { ry: clamp((0.32 * width) / half, 0.15, 1), alpha: part.alpha * 0.8 })];
  // Ruts: a channel pressed under each wheel track. Each stride's piece spans exactly the stride it walked and meets
  // the next where the last one ended (rutWander is read off how far it has come, not off the stride), so the pair runs
  // on as two unbroken lines instead of a stack of overlapping strokes doubling the ink at every join.
  if (track.feet === 'ruts') {
    // A rut is as wide as the rim that cut it, whatever that comes to against the stride: held down to a twelfth of a
    // stride it came out a hairline, which is half of why it read as a drawn line rather than a pressed channel.
    const thick = clamp((track.thick * width) / half, 0.012, 0.6);
    const from = (index - 1) * STRIDE, to = index * STRIDE;
    // A pressed footprint in mud or snow is drawn from a hollow picture (`hollow`, `wet`): a rut is not a footprint and
    // presses its own channel, so it must not inherit either, or the renderer hands it a round hollow instead.
    const { hollow: _hollow, wet: _wet, ...plain } = base;
    const ruts = [-1, 1].map((side) => ({ ...plain, kind: 'rut', gait: 'rut', color: part.color, ...place(-half, side * track.spread * width),
      radius: half, rotation: heading, grow: 0, thick, back: rutWander(from, side) * thick, front: rutWander(to, side) * thick,
      bite: rutBite((from + to) / 2), alpha: (part.alpha ?? 1) * 0.9 }));
    // What pulls it walks between the ruts: its prints are laid on the middle line, a touch fainter than its own would be.
    if (!track.team) return ruts;
    const team = tracksFor(track.team, { ...part, alpha: (part.alpha ?? 1) * 0.85 }, base, at, { grid, width: width * 0.55, printWidth: width, seed: `${seed}|team`, shape: track.team });
    return [...ruts, ...team];
  }
  const marks = [];
  if (track.tail) marks.push(tailDrag(at, { half, width, base, part, flip: mod(index, 2) ? 1 : -1 }));
  const squares = width / (grid || 100), every = track.feet === 'paced' ? Math.max(1, Math.round(squares * 0.75)) : squares >= 5 ? 3 : squares >= 3 ? 2 : 1;
  if (mod(index - 1, every)) return marks;
  const step = Math.floor((index - 1) / every), side = mod(step, 2) ? 1 : -1;
  // No step is like the last: it turns its own way, lands a little off, presses in deeper or shallower and comes out a touch bigger or smaller.
  const [out, by] = STEP_TURN[shape] ?? [0, 0];
  const print = (d, a, extra) => {
    const foot = `${index}${extra?.hind ? 'h' : ''}`, noise = (salt) => stepNoise(seed, foot, salt), outer = a < 0 ? -1 : 1, depth = 0.65 + 0.35 * (0.5 + 0.5 * noise('depth'));
    return { ...base, color: part.color, ...place(d * width + noise('along') * grid * 0.025, a * width + noise('across') * grid * 0.02), radius: printWidth * part.size * track.size * (1 + 0.06 * noise('size')),
      alpha: (Number.isFinite(base.alpha) ? base.alpha : part.alpha) * depth, depth, rotation: heading + ((outer * out + by * noise('turn')) * Math.PI) / 180, mirror: outer < 0, grow: 0, gait: shape, ...extra };
  };
  if (track.feet === 'quad') marks.push(print(0.16, 0.1 * side), print(-0.16, 0.13 * side, { hind: true }));
  else if (track.feet === 'paced') marks.push(print(0, track.spread * side));
  else if (track.feet === 'cluster') marks.push(print(0, 0.05 * side));
  else marks.push(print(0, 0.12 * side));
  return marks;
}

// What one stride kicks up at `at` ({x, y, heading, index}): particle specs in canvas pixels, ages in milliseconds,
// turns in radians. `width` is the token's width in pixels (prints are sized and spaced by it).
// `gait` (creature-gait.mjs) shapes the tracks: boots by default; 'unknown' raises the floor's dust (and tramples
// grass) but leaves no tracks; 'none' (incorporeal) leaves nothing at all, not even dust.
export function puffsFor(floor, at, { seed = '', grid = 100, density = 1, width = grid, gait = 'boots', amount = 1, shape = gait } = {}) {
  const look = FLOOR_LOOK[floor] ?? FLOOR_LOOK.stone;
  // 'hull' is a boat: it kicks up no dust and presses nothing, because what it leaves is its wake on the water, laid
  // where the stride is (swimWake), not here.
  if (!(density > 0) || gait === 'none' || gait === 'hull') return [];
  const index = at.index ?? 0, heading = at.heading ?? 0, back = heading + Math.PI, out = [];
  if (gait === 'roots') { const leaf = shedLeaf(floor, at, { width }); if (leaf) out.push(leaf); }
  // The creature's size: its floor marks grow with it (a Huge splash, a Tiny one's little puff) and its spray flies a
  // little further; a big creature covers several strides per step, so it bursts every other stride (Large and Huge)
  // or every third (Gargantuan), as its prints and footsteps do. Prints and trampled grass are sized by their own rules.
  const body = clamp((Number(width) || grid) / (grid || 100), 0.4, 8);
  const grow = Math.pow(body, 0.85), reach = Math.sqrt(body);
  const every = body >= 5 ? 3 : body >= 2 ? 2 : 1, bursts = !mod(index - 1, every);
  const unit = grid * grow;
  look.parts.forEach((part, n) => {
    if (!bursts && part.emit !== 'print' && part.emit !== 'trample') return;
    // Each part draws from its own seeded stream, so one part's chance never shifts another's dust.
    const random = rng(`${seed}:${index}:${floor}:${n}`);
    const pick = () => (part.colors ? part.colors[Math.floor(random() * part.colors.length) % part.colors.length] : part.color);
    const base = { kind: part.kind, vx: 0, vy: 0, alpha: part.alpha, delay: 0, life: part.life, rotation: 0, spin: 0, grow: between(part.grow, 0.5) };
    if (part.hold) base.hold = part.hold;
    const jitter = () => (random() - 0.5) * unit * (part.spread ?? 0);
    if (part.emit === 'rings') {
      for (let i = 0; i < (part.count ?? 1); i++) out.push({ ...base, color: part.color, x: at.x, y: at.y,
        radius: unit * (part.size + 0.08 * i), alpha: part.alpha * (1 - 0.35 * i), delay: i * (part.stagger ?? 0) });
    } else if (part.emit === 'foot') {
      const x = at.x + Math.cos(back) * unit * (part.back ?? 0) + jitter(), y = at.y + Math.sin(back) * unit * (part.back ?? 0) + jitter();
      const spec = { ...base, color: pick(), x, y, radius: unit * part.size, rotation: part.align ? heading : 0 };
      if (part.sway) spec.sway = part.sway * (index % 2 ? 1 : -1);
      if (part.edge) spec.edge = part.edge;
      out.push(spec);
    } else if (part.emit === 'trample') {
      // Under the foot that just landed, left and right in turn; every walker presses the floor, whatever its gait.
      const across = heading + Math.PI / 2, off = width * 0.12 * (index % 2 ? 1 : -1);
      // Each streak [x, y, length, tilt, light] in unit space: a flattened blade along +x (the heading).
      const blades = Array.from({ length: part.streaks ?? 7 }, (_, i) => [round3((random() - 0.5) * 1.2), round3((random() - 0.5) * 0.9),
        round3(0.45 + random() * 0.4), round3((random() - 0.5) * 0.5), i % 3 === 1 ? 1 : 0]);
      out.push({ ...base, color: part.color, light: part.light, x: at.x + Math.cos(across) * off, y: at.y + Math.sin(across) * off,
        radius: width * part.size, rotation: heading, grow: 0, spring: part.spring ?? 0, lasting: true, blades });
    } else if (part.emit === 'print') {
      // In snow, mud and sand a print is a hollow pressed into the ground (drawn so where the layer can). A groove and
      // a rut stay themselves: a tail's drag, a snake's furrow and a wheel's channel are no foot, and as a hollow each
      // draws as one giant footprint — which is what a wagon was laying down both its wheel tracks (Roi, on a wagon's
      // track beside the prints: "why is it such low quality?").
      const pressed = floor === 'snow' || floor === 'mud' || floor === 'sand';
      const foot = (p) => p.kind !== 'groove' && p.kind !== 'rut';
      out.push(...tracksFor(gait, part, base, at, { grid, width, seed, shape }).map((p) => (pressed && foot(p) ? { ...p, hollow: floor, alpha: p.depth ?? 1 } : p)));
    } else if (part.emit === 'crack') {
      if (random() >= (part.chance ?? 1)) return;
      out.push({ ...base, color: part.color, x: at.x, y: at.y, radius: unit * part.size * (0.8 + random() * 0.4),
        rotation: heading + (random() - 0.5) * 1.2, points: crackLines(random) });
    } else {
      // Some only now and then (`chance`).
      if (part.chance !== undefined && random() >= part.chance) return;
      // "How much a step kicks up": fewer and fainter below the usual, more above it; nothing at none.
      if (!(amount > 0)) return;
      const count = Math.max(1, Math.round((part.count ?? 1) * Math.min(1, density) * amount)), faint = amount < 1 ? 0.5 + 0.5 * amount : 1;
      for (let i = 0; i < count; i++) {
        const angle = back + (random() - 0.5) * Math.PI * (part.cone ?? 1.4), speed = grid * reach * between(part.speed ?? [0.18, 0.4], random());
        const spec = {
          ...base, color: pick(), x: at.x + jitter(), y: at.y + jitter(),
          vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
          radius: unit * part.size * (0.7 + random() * 0.6), alpha: part.alpha * (0.75 + random() * 0.25) * faint,
          grow: between(part.grow, random()), delay: Math.round(random() * 60),
          life: Math.round(part.life * (0.8 + random() * 0.4)),
          rotation: part.align ? angle : random() * Math.PI * 2, spin: (random() - 0.5) * 2 * (part.spin ?? 0),
        };
        if (part.hop) spec.hop = unit * part.hop * (0.6 + random() * 0.8);
        // A painted bit (kick-art.mjs: which family, which of them) and how it lands.
        if (part.art) { spec.art = part.art; spec.artN = Math.floor(random() * 1000); }
        for (const key of ['bounce', 'roll', 'shadow', 'thin']) if (part[key]) spec[key] = part[key];
        if (part.flutter) { spec.flutter = unit * part.flutter; spec.phase = random() * Math.PI * 2; }
        if (part.twinkle) spec.twinkle = part.twinkle * (0.8 + random() * 0.4);
        if (part.edge) spec.edge = part.edge;
        out.push(spec);
      }
    }
  });
  return out;
}

// A hopping bit lands this far through its life, then lies still and fades.
const LAND = 0.35;
// One particle `age` ms after it was kicked up: where it is, how big, how faint and how turned; null once it is gone.
export function particleState(p, age) {
  if (age > p.delay + p.life) return null;
  const turn = p.rotation ?? 0;
  if (age < p.delay) return { x: p.x, y: p.y, scale: 1, alpha: 0, rotation: turn };
  const t = (age - p.delay) / p.life, ease = 1 - (1 - t) * (1 - t);
  // A hopper travels (and tumbles) only until it lands; everything else slows to a stop over its life.
    const motionLife=p.motionLife??p.life,motionT=Math.min(1,(age-p.delay)/motionLife);
    // It lands, then bounces lower (`bounce`), rolls on (`roll`) or takes its time down (`flutter`), and only then lies still.
    const down = LAND * (p.flutter ? 1.8 : 1), bounced = p.bounce ? 0.5 * LAND : 0, stop = down + bounced + LAND * (p.roll ?? 0);
    const u = p.hop ? Math.min(1, motionT / stop) : motionT, travel = 1 - (1 - u) * (1 - u), seconds = (motionLife * travel) / 1000;
    const arc = (k) => 4 * k * (1 - k), first = Math.min(1, motionT / down), second = bounced ? Math.min(1, Math.max(0, (motionT - down) / bounced)) : 1;
  const lift = !p.hop ? 0 : motionT < down ? p.hop * arc(first) : p.hop * (p.bounce ?? 0) * arc(second);
  const sway = p.flutter && lift > 0 ? Math.sin((age - p.delay) / 90 + (p.phase ?? 0)) * p.flutter * (1 - first) : 0;
  const fade = p.hold ? Math.max(0, (t - p.hold) / (1 - p.hold)) : t;
  let alpha = p.alpha * Math.pow(1 - fade, 1.5);
  if (p.twinkle) alpha *= 0.6 + 0.4 * Math.cos(2 * Math.PI * p.twinkle * t);
  let rotation = turn + (p.spin ?? 0) * seconds;
  // A bent tuft springs back: a damped swing back to upright.
  if (p.sway) rotation += p.sway * Math.exp(-4 * t) * Math.cos(3 * Math.PI * t);
  // Trampled grass springs back up as it fades: the flattened patch shrinks by `spring` of its size.
  const scale = (1 + p.grow * ease) * (p.spring ? 1 - p.spring * fade : 1);
  return { x: p.x + p.vx * seconds + sway, y: p.y + p.vy * seconds - lift, scale, alpha, rotation, lift };
}

// Whether particle `p`, `age` ms after it was laid, lies exactly as particleState will have it until its fade starts:
// nothing of it travels, hops, grows, turns, sways or twinkles, its delay is over and its `hold` not yet.
export const lyingStill = (p, age) => p.hold > 0 && !p.vx && !p.vy && !p.hop && !p.spin && !p.grow && !p.sway && !p.flutter && !p.twinkle
  && Number.isFinite(p.delay) && p.life > 0 && age >= p.delay && (age - p.delay) / p.life < Math.min(1, p.hold);

// Balanced and above draw every puff; Low draws half; Off none.
export const movementDensity = (rank) => (rank >= 2 ? 1 : rank >= 1 ? 0.5 : 0);

// Footsteps: every floor has its own bundled CC0 steps (Freesound recordings and Kenney's snow steps, credited in
// assets/sounds/surfaces/*/License.txt), no two floors sharing a recording. PSFX's outdoor steps are earth steps, so
// they replace the bundled dirt steps whenever PSFX is active; every other floor keeps its own family.
const PSFX_FLOORS = new Set(['dirt']);
const SURFACES = 'modules/animater/assets/sounds/surfaces';
const freesound = (names) => names.map((name) => `${SURFACES}/freesound/${name}.ogg`);
// Each one a single footfall on that very floor (docs/footstep-audit.md has the sources and the measurements).
export const FOOTSTEP_FILES = Object.freeze({
  stone: freesound(['stone-step-197778-0', 'stone-step-197779-0', 'stone-step-197780-0', 'stone-step-637555-0', 'stone-step-637555-1']),
  wood: freesound(['wood-step-485421-0', 'wood-step-485421-1', 'wood-step-485421-2', 'wood-step-405115-0', 'wood-step-405115-1']),
  grass: freesound(['grass-step-852212-0', 'grass-step-852212-1', 'grass-step-488074-0', 'grass-step-390760-0']),
  dirt: freesound(['dirt-step-487862-0', 'dirt-step-487864-0', 'dirt-step-487869-0', 'dirt-step-353799-1', 'dirt-step-353799-2']),
  snow: [0, 1, 2, 3, 4].map((i) => `${SURFACES}/kenney/snowstep_00${i}.ogg`),
  sand: freesound(['sand-step-164459-1', 'sand-step-164459-2', 'sand-step-164459-3', 'sand-step-164459-4']),
  water: freesound(['water-step-861369-0', 'water-step-861369-1', 'water-step-861369-2', 'water-step-861369-3']),
  mud: freesound(['mud-step-488068-0', 'mud-step-349082-0', 'mud-step-349082-1', 'mud-step-349082-2']),
  ice: freesound(['ice-step-732880-0', 'ice-step-732880-1', 'ice-step-732880-2', 'ice-step-732880-3', 'ice-step-416939-0']),
  pebbles: freesound(['gravel-step-521588-0', 'gravel-step-521588-1', 'gravel-step-521588-2', 'gravel-step-556002-0', 'gravel-step-556002-1', 'gravel-step-556002-2']),
  glass: freesound(['glass-step-223152-0', 'glass-step-813392-2']),
  metal: freesound(['metal-step-698697-0', 'metal-step-698697-1', 'metal-step-698697-2', 'metal-step-208101-0', 'metal-step-208101-1', 'metal-step-398937-0', 'metal-step-398937-1']),
  // (Lava has no recording of its own: the rock of its crust.)
  lava: freesound(['stone-step-197778-0', 'stone-step-197779-0', 'stone-step-197780-0', 'stone-step-637555-0', 'stone-step-637555-1']),
});
// Which of `count` recordings the `n`th step plays: a seeded shuffle that never repeats the step before it, so a walk
// does not cycle 1-2-3-4-5 and two tokens walking side by side do not step in unison. Same on every screen.
function stepIndex(count, n, seed) {
  if (count <= 1) return 0;
  if (count === 2) return n % 2;
  // Every `count` steps play each recording once, in a seeded order (a shuffled deck per block); a block never
  // starts with the recording the block before it ended on.
  const deck = (b) => {
    const random = rng(`${seed}:deck:${b}`), order = Array.from({ length: count }, (_, i) => i);
    for (let i = count - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    return order;
  };
  const block = Math.floor(n / count), at = n % count, order = deck(block);
  if (block > 0 && order[0] === deck(block - 1)[count - 1]) [order[0], order[1]] = [order[1], order[0]];
  return order[at];
}
// The `n`th step on `floor` by the token `seed`; unknown floors step like stone.
export function footstepFile(floor, n, { psfx = false, seed = '' } = {}) {
  const i = Math.abs(Math.trunc(Number(n) || 0));
  if (psfx && PSFX_FLOORS.has(floor)) {
    const pick = stepIndex(16, i, `${seed}:psfx`), set = `00${(pick % 2) + 1}`, step = Math.floor(pick / 2) % 8;
    return `modules/psfx/library/creature/movement/footsteps/outdoors/${set}/footsteps-single-outdoors-${set}-0${step}.ogg`;
  }
  const key = FOOTSTEP_FILES[floor] ? floor : 'stone', files = FOOTSTEP_FILES[key];
  return files[stepIndex(files.length, i, `${seed}:${key}`)];
}
// Creature steps: each kind of creature (creature-gait.mjs creatureGait) steps with its own feet, not a person's shoes.
// Bundled Freesound recordings, one contact each. Credits and licenses accompany the surface and reviewed-creature
// asset folders. Where the floor changes the foot's sound there are variants:
// Exact floor variants (such as wooden hoof contacts) take priority; otherwise 'hard' for stone, wood and ice,
// 'soft' for dirt, grass, sand and snow, 'wet' for mud and water (else soft), or 'any'. Shared contacts on wood get
// their own material response instead of sounding identical to stone.
//   dragon  a monster's heavy padded tread on soft ground.
//   talons  a pigeon's claws on parquet; a small bird's feet in sand; a duck's wet steps in mud and water.
//   ooze    a slime's squelch (a gelatinous cube, slime slaps, a slime monster's footfall).
//   legs    a spider's or an insect's quick tapping legs.
// A family needs at least three distinct cuts. Paws use direct dog contacts; hooves distinguish stone contacts from
// muted soft-pad foley. Reptile claws use the lighter paw contacts rather than a dragon's heavy tread. Forest-soil
// slithers use soil on dirt/grass and separate hard, wet, sand and snow textures, never a shoe layer.
const reviewed = (names) => names.map((name) => `modules/animater/assets/sounds/creatures/reviewed/${name}.ogg`);
const completed = (family, variant, id) => [0, 1, 2].map((n) => `modules/animater/assets/sounds/creatures/completed/${family}-${variant}-${id}-${n}.ogg`);
export const GAIT_STEP_FILES = Object.freeze({
  paws: { hard: reviewed(['paws-hard-672734-0', 'paws-hard-672734-1', 'paws-hard-689178-0', 'paws-hard-689178-1', 'paws-hard-689178-2', 'paws-hard-689178-3']) },
  padded: { any: completed('padded', 'any', 427973) },
  webbed: { any: completed('webbed', 'any', 262588) },
  hooves: {
    hard: reviewed(['hooves-hard-843303-0', 'hooves-hard-843303-1', 'hooves-hard-843303-2', 'hooves-hard-843303-3']),
    wood: [0, 1, 2, 3].map((n) => `modules/animater/assets/sounds/creatures/wood/hooves-wood-187610-${n}.ogg`),
    soft: reviewed(['hooves-soft-581833-0', 'hooves-soft-581833-1', 'hooves-soft-581833-2', 'hooves-soft-581833-3']),
  },
  dragon: {
    hard: reviewed(['dragon-hard-192365-0', 'dragon-hard-192365-1', 'dragon-hard-192365-2', 'dragon-hard-192365-3']),
    soft: freesound(['dragon-step-712066-0', 'dragon-step-712066-1', 'dragon-step-712066-2', 'dragon-step-712066-3']),
  },
  slither: {
    forest: reviewed(['slither-forest-774143-0', 'slither-forest-774143-1', 'slither-forest-774143-2']),
    hard: completed('slither', 'hard', 82723),
    wet: completed('slither', 'wet', 677289),
    sand: completed('slither', 'sand', 389611),
    snow: completed('slither', 'snow', 420634),
  },
  talons: {
    hard: freesound(['talons-step-611105-0', 'talons-step-611105-1', 'talons-step-611105-2', 'talons-step-611105-3', 'talons-step-611105-4']),
    soft: freesound(['talons-step-851733-0', 'talons-step-851733-1', 'talons-step-851733-2', 'talons-step-851733-3', 'talons-step-851733-4']),
    wet: freesound(['talons-step-409371-0', 'talons-step-409371-1', 'talons-step-409371-2', 'talons-step-409371-3']),
  },
  ooze: { any: freesound(['ooze-step-837146-0', 'ooze-step-837146-1', 'ooze-step-528263-0', 'ooze-step-794272-0', 'ooze-step-794272-1']) },
  legs: { any: freesound(['legs-step-828623-0', 'legs-step-828623-1', 'legs-step-828623-2']) },
});
// The fewest recordings a family (or variant) needs to be used: fewer would repeat audibly.
export const MIN_FAMILY_FILES = 3;
const GAIT_FAMILY = { dragon: 'dragon', claws: 'paws', paws: 'paws', padded: 'padded', webbed: 'webbed', hooves: 'hooves', talons: 'talons', ooze: 'ooze', legs: 'legs', slither: 'slither' };
// The pulled things are silent until their own sounds are recorded: a wagon that sounds like boots is worse than a quiet
// one. (The team pulling it is drawn into the tracks, not into the sound: its hooves come with the wagon's own recording.)
const SILENT_GAITS = new Set(['none', 'wheels', 'barrow', 'runners', 'hull']);
const FOREST_FLOORS = new Set(['dirt', 'grass']);
const HARD_FLOORS = new Set(['stone', 'pebbles', 'wood', 'ice', 'glass', 'metal', 'lava']);
const WET_FLOORS = new Set(['mud', 'water']);
// Floors whose own sound is part of any footfall on them: a hoof in mud squelches, a paw in snow crunches. That floor's
// step plays under the creature's, at this share of its level and the same pitch.
const UNDER_GAIN = { mud: 0.5, water: 0.55, snow: 0.4, sand: 0.35 };
// How far footsteps carry, in squares, by the world setting "Footstep hearing range"; Huge and bigger creatures
// (weight 4+) carry half as far again.
export const FOOTSTEP_RANGES = Object.freeze({ close: 3, normal: 6, far: 10, veryFar: 15 });
export function footstepReach(range, weight = 2) {
  const squares = FOOTSTEP_RANGES[range] ?? FOOTSTEP_RANGES.normal;
  return weight >= 4 ? squares * 1.5 : squares;
}
// Rain on a floor: soil turns to mud (its sound and its prints), and a hard or open floor (stone, wood, grass, sand)
// gets puddles, a quiet splash under every step. { floor, splash }. Water, mud, snow and ice stay as they are.
const RAIN_TURNS = { dirt: 'mud' };
const RAIN_SPLASHES = new Set(['stone', 'pebbles', 'wood', 'grass', 'sand', 'glass', 'metal']);
export function rainFloor(floor, weather) {
  if (weather !== 'rain') return { floor, splash: false };
  const wet = RAIN_TURNS[floor] ?? floor;
  return { floor: wet, splash: RAIN_SPLASHES.has(wet) };
}
// Water frozen over (the ground's ice, 0–1, ambient-life.mjs): from most of the way frozen, water underfoot is ice
// (its skids, glints and cracks), unless it never freezes.
export const ICE_HOLDS = 0.6;
export const frozenFloor = (floor, ice, freezes = true) => (floor === 'water' && freezes && (Number(ice) || 0) >= ICE_HOLDS ? 'ice' : floor);
// Snow lying on the ground (the ground's snow, 0–1, sky-light.mjs's snow cover): from a quarter of a cover on, the
// open ground underfoot is snow (its sound and its prints: tracks across it). Water and ice stay as they are.
export const SNOW_LIES = 0.25;
const SNOW_COVERS = new Set(['stone', 'pebbles', 'wood', 'dirt', 'grass', 'sand', 'mud']);
export function snowFloor(floor, lying) {
  return (Number(lying) || 0) >= SNOW_LIES && SNOW_COVERS.has(floor) ? 'snow' : floor;
}
// Spells change the floor (the ground marks, engines/marks/ground-marks.mjs): frost left by a cold spell is ice
// underfoot, acid leaves the ground a sludge, a fire spell melts snow and ice to water and burns grass to bare earth,
// and a force or sonic blast leaves cracked stone. The newest mark under the creature wins; others keep the floor.
const MARK_FLOORS = Object.freeze({
  rime: () => 'ice',
  residue: () => 'mud',
  scorch: (floor) => (floor === 'snow' || floor === 'ice' ? 'water' : floor === 'grass' || floor === 'wood' ? 'dirt' : floor),
  cracks: (floor) => (floor === 'water' || floor === 'mud' ? floor : 'stone'),
});
export function markedFloor(floor, marks = []) {
  for (let i = marks.length - 1; i >= 0; i--) {
    const turn = MARK_FLOORS[marks[i]];
    if (turn) return turn(floor);
  }
  return floor;
}
// The puddle under a step on a rained-on hard floor, at this share of the step's level.
export const RAIN_SPLASH_GAIN = 0.3;
// A hard-floor family stepping on soft or wet ground (paws have no soft recordings): its click muffled into the ground.
const MUFFLED_LOWPASS = 1400;
const floorVariant = (floor) => (HARD_FLOORS.has(floor) ? 'hard' : WET_FLOORS.has(floor) ? 'wet' : 'soft');
// The `n`th step of a creature with `gait` on `floor` by the token `seed`: { file, under?, underGain?, lowpass? }, or
// null for a creature that makes no step sound. Boots, roots (a walking plant: its leafy rustle is its body's) and unknown feet step as people do (footstepFile); every other
// gait plays its own family (the floor's variant, the same seeded no-repeat order), with the floor's own step `under`
// it on mud, water, snow and sand.
export function gaitStep(gait, floor, n, { seed = '', psfx = false } = {}) {
  if (SILENT_GAITS.has(gait)) return null;
  const family = GAIT_STEP_FILES[GAIT_FAMILY[gait]] ?? {};
  const usable = (v) => (family[v]?.length ?? 0) >= MIN_FAMILY_FILES;
  const i = Math.abs(Math.trunc(Number(n) || 0)), want = gait === 'slither'
    ? FOREST_FLOORS.has(floor) ? 'forest' : ['sand', 'snow'].includes(floor) ? floor : floorVariant(floor)
    : floorVariant(floor);
  // The floor's own variant; wet floors fall back to soft, soft floors to the hard recordings muffled; anything else
  // (no family, or too few recordings) steps as people do.
  const variant = usable(floor) ? floor : usable('any') ? 'any' : usable(want) ? want : want === 'wet' && usable('soft') ? 'soft' : want !== 'hard' && usable('hard') ? 'hard' : null;
  if (!variant) return gait === 'slither' ? null : { file: footstepFile(floor, n, { psfx, seed }) };
  const files = family[variant];
  const out = { file: files[stepIndex(files.length, i, `${seed}:${GAIT_FAMILY[gait]}:${variant}`)] };
  if (variant === 'hard' && want !== 'hard') out.lowpass = MUFFLED_LOWPASS;
  // Exact material recordings win. Shared creature contacts still need a wooden floor's warmer, duller response;
  // otherwise paws, claws and padded feet would sound byte-for-byte identical on wood and stone.
  if (floor === 'wood' && variant !== 'wood') Object.assign(out, { lowpass: 2800, bass: 2.5, gain: 0.85 });
  // The creature supplies its foot contact; soft ground supplies its own physical texture, never a shoe sample.
  // Shared soft contacts alone made grass and dirt identical. Vegetation cushions and rustles; soil scrapes.
  if (floor === 'grass' && variant !== 'grass') {
    const brush = bodyStep('foliage', i, { seed: `${seed}:ground` });
    out.texture = { file: brush.file, gain: 0.4, peakMs: brush.peakMs };
    out.lowpass = Math.min(out.lowpass ?? Infinity, 1100);
  } else if (floor === 'dirt' && variant !== 'dirt' && gait !== 'slither') {
    const soil = GAIT_STEP_FILES.slither.forest, index = stepIndex(soil.length, i, `${seed}:ground:dirt`);
    out.texture = { file: soil[index], gain: 0.3, peakMs: [85, 146, 93][index] };
  }
  // A sliding texture already includes the ground; adding a shoe step would turn a snake into a walker.
  const underGain = gait === 'slither' ? null : UNDER_GAIN[floor];
  if (underGain) Object.assign(out, { under: footstepFile(floor, i, { psfx, seed }), underGain });
  return out;
}
export const gaitStepFile = (gait, floor, n, opts) => gaitStep(gait, floor, n, opts)?.file ?? null;
// Body sounds (creature-gait.mjs creatureBody): what a creature's body adds to each stride. Bone, metal, stone and plant
// bodies layer a quieter sound on the step; water, fire and air bodies do not step at all, so their slosh, flame or gust
// replaces the step. Bundled CC0 Freesound recordings, one event each, measured like the steps (docs/footstep-audit.md),
// credited in freesound/License.txt.
//   bone   dry bones clattering (claves and a hollow wooden flute, recorded as desiccated bones collapsing).
//   metal  an armour helmet's clanks and metal clanks.
//   stone  a cinder block dragged over another, a rock sliding on concrete.
//   plant  wood creaking for woody bodies.   foliage  short bush brushes for leafy bodies.
//   water  water sloshing in a studio tank and a watering can.
//   fire   a flame flaring, a burst of flame, a spray-can fire burst.
//   air    a gust (a thin board flapped through the air) and a light air whoosh.
const bodyFiles = (body, names) => freesound(names.map((n) => `body-${body}-${n}`));
export const BODY_STEP_FILES = Object.freeze({
  bone: bodyFiles('bone', ['837032-0', '837032-1', '837032-2', '837032-3', '837032-4']),
  metal: bodyFiles('metal', ['675817-0', '675817-1', '675817-2', '675817-3', '545547-0', '545547-1']),
  stone: bodyFiles('stone', ['530990-0', '530990-1', '530990-2', '530990-3', '799521-0']),
  plant: bodyFiles('plant', ['572645-0', '618085-0', '802576-0']),
  foliage: reviewed(['foliage-any-106114-0', 'foliage-any-106114-1', 'foliage-any-106114-2']),
  water: bodyFiles('water', ['166313-0', '166313-1', '166313-2', '166313-3', '841151-0', '841151-1']),
  fire: bodyFiles('fire', ['530355-0', '539972-0', '166553-0']),
  air: bodyFiles('air', ['792292-0', '792292-1', '792292-2', '792292-3', '792292-4', '701104-0']),
});
// Each body's share of the step's level, and whether it replaces the step.
const BODY_LAYER = Object.freeze({
  bone: { gain: 0.6 }, metal: { gain: 0.55 }, stone: { gain: 0.55 }, plant: { gain: 0.5 }, foliage: { gain: 0.32 },
  water: { gain: 1, replaces: true }, fire: { gain: 1, replaces: true }, air: { gain: 0.9, replaces: true },
});
// Where each layered recording hits hardest (ms, measured): a layer lands its peak on the step's peak, as the thud does
// (thudDelayMs with this as its peak). Unlisted files count as BODY_PEAK_MS.
export const BODY_PEAK_MS = 60;
const BODY_PEAKS = Object.freeze({
  'bone-837032-0': 38, 'bone-837032-1': 125, 'bone-837032-2': 33, 'bone-837032-3': 22, 'bone-837032-4': 24, 'metal-545547-0': 19,
  'metal-545547-1': 22, 'metal-675817-0': 106, 'metal-675817-1': 64, 'metal-675817-2': 19, 'metal-675817-3': 78, 'plant-572645-0': 175,
  'plant-618085-0': 237, 'plant-802576-0': 82, 'stone-530990-0': 184, 'stone-530990-1': 71, 'stone-530990-2': 96, 'stone-530990-3': 169,
  'stone-799521-0': 118,
  'foliage-any-106114-0': 240, 'foliage-any-106114-1': 182, 'foliage-any-106114-2': 213,
});
// The `n`th body sound of a creature with `body` by the token `seed`: { file, gain, replaces, peakMs }, or null for no body (or a
// family with fewer than three recordings). The same seeded no-repeat order as the steps, in its own deck.
export function bodyStep(body, n, { seed = '' } = {}) {
  const spec = BODY_LAYER[body], files = BODY_STEP_FILES[body];
  if (!spec || !files || files.length < MIN_FAMILY_FILES) return null;
  const i = Math.abs(Math.trunc(Number(n) || 0));
  const file = files[stepIndex(files.length, i, `${seed}:body:${body}`)];
  const peakMs = BODY_PEAKS[file.split('/').pop().replace(/^body-|\.ogg$/g, '')] ?? BODY_PEAK_MS;
  return { file, gain: spec.gain, replaces: spec.replaces === true, peakMs };
}
// Every bundled body sound, for preloading.
export const bodyStepFiles = () => Object.values(BODY_STEP_FILES).flat();
// Every bundled creature step, for preloading.
export const gaitStepFiles = () => Object.values(GAIT_STEP_FILES).flatMap((family) => Object.values(family).flat());
// Each step's own pitch and loudness, so even the same recording never sounds twice alike: the pitch wanders a few
// percent around the creature's size (a Huge stride lower and heavier, a Tiny one lighter), the level a little.
// How heavy a creature's steps are: 0 Tiny, 1 Small, 2 Medium, 3 Large, 4 Huge, 5 Gargantuan, from its size category
// (PF2e/SF2e/D&D size slugs or names), else its token width in squares. A heavy body (stone, metal, a giant's or a
// dragon's bulk) weighs three quarters of a size more.
const SIZE_WEIGHT = { tiny: 0, sm: 1, small: 1, med: 2, medium: 2, lg: 3, large: 3, huge: 4, grg: 5, gargantuan: 5 };
export function stepWeight({ size, squares = 1, heavy = false } = {}) {
  let weight = SIZE_WEIGHT[String(size ?? '').toLowerCase()];
  if (weight === undefined) {
    const s = Number(squares) || 1;
    weight = s < 1 ? 0 : s < 2 ? 2 : s < 3 ? 3 : s < 4 ? 4 : 5;
  }
  return weight + (heavy ? 0.75 : 0);
}
// Pitch by weight: a Tiny scurry about 1.3×, a Medium step as recorded, a Gargantuan tread about 0.6× (deeper and
// longer, which also darkens it).
const WEIGHT_RATE = [1.3, 1.12, 1, 0.84, 0.7, 0.6];
const weightRate = (weight) => {
  const w = Math.min(5.75, Math.max(0, Number(weight) || 0)), i = Math.min(4, Math.floor(w)), f = w - i;
  const base = WEIGHT_RATE[i] + (WEIGHT_RATE[i + 1] - WEIGHT_RATE[i]) * Math.min(1, f);
  return w > 5 ? base * (1 - 0.12 * (w - 5)) : base;
};
// Each step's own pitch and loudness, so even the same recording never sounds twice alike: the pitch wanders a few
// percent around the creature's weight (stepWeight; `squares` alone still works), the level a little.
export function footstepVariation({ seed = '', n = 0, squares = 1, weight } = {}) {
  const random = rng(`${seed}:vary:${n}`);
  const w = weight ?? stepWeight({ squares });
  const rate = Math.min(1.4, Math.max(0.5, weightRate(w) * (1 + (random() - 0.5) * 0.1)));
  const gain = 0.82 + random() * 0.3;
  return { rate: +rate.toFixed(3), gain: +gain.toFixed(3) };
}
// How loud a step is (0-1, before the user's surface volume): quiet, wet floors a little louder; a Tiny creature
// barely heard, a Gargantuan one shaking the floor. `weight` from stepWeight (else `squares`, the token's width).
const STEP_VOLUME = { water: 0.24, mud: 0.21, ice: 0.15 };
const WEIGHT_GAIN = [0.45, 0.75, 1, 1.35, 1.75, 2.2];
export function footstepVolume(floor, { squares = 1, weight } = {}) {
  const w = Math.min(5, Math.max(0, weight ?? stepWeight({ squares }))), i = Math.floor(w);
  const size = WEIGHT_GAIN[i] + ((WEIGHT_GAIN[Math.min(5, i + 1)] - WEIGHT_GAIN[i]) * (w - i));
  return Math.min(1, +((STEP_VOLUME[floor] ?? 0.17) * size).toFixed(3));
}
// A big creature's long legs cover several strides per step: Large and Huge step every other stride, Gargantuan
// every third, so a giant's tread is slow and heavy rather than a patter.
// Steps are paced in time, not distance: Foundry slides every token at the same speed, so counting strides would make
// a giant patter like a halfling. Each weight has its own beat (ms between steps): a Tiny scurry, a Medium walk, a
// Huge THUMP ... THUMP, a Gargantuan slower still; a heavy body a little slower than its size.
const STEP_GAP = [120, 170, 260, 450, 750, 1100];
export function stepGap(weight) {
  const w = Math.min(5.75, Math.max(0, Number(weight) || 0)), i = Math.min(4, Math.floor(w)), f = Math.min(1, w - i);
  const base = STEP_GAP[i] + (STEP_GAP[i + 1] - STEP_GAP[i]) * f;
  return Math.round(w > 5 ? base * (1 + 0.3 * (w - 5)) : base);
}
// Per token: whether this stride makes a step now (its beat has passed) and that step's number, else null. The first
// stride of a move steps at once.
export function createStepPacer() {
  const tokens = new Map();
  return {
    // `gap` (ms) overrides the walking beat: a wing beat, a stroke or a churn has its own (moveSoundGap).
    take(id, weight, now, gap = stepGap(weight)) {
      const last = tokens.get(id);
      if (last && now - last.at < gap) return null;
      const n = last ? last.n + 1 : 0;
      tokens.set(id, { at: now, n });
      return n;
    },
    clear() { tokens.clear(); },
  };
}
// Large and heavier steps land with a low thud under the footstep (Kenney's soft heavy impacts, bundled): a light one
// for Large, deeper, louder and longer for Huge and Gargantuan (played slower, which also lengthens its ring).
export const THUD_FILES = [0, 1, 2, 3, 4].map((i) => `${SURFACES}/kenney/impactSoft_heavy_00${i}.ogg`);
export function thudFile(weight, n, seed = '') {
  if (!(weight >= 3)) return null;
  return THUD_FILES[stepIndex(THUD_FILES.length, Math.abs(Math.trunc(Number(n) || 0)), `${seed}:thud`)];
}
// The thuds hit hardest about 8 ms in (measured); footstep recordings much later (PSFX's outdoor steps 90–410 ms, some
// Freesound ones ~280 ms), and later still when a heavy creature's step is played slowed. So the thud waits for the
// footfall: the step's peak (read from its decoded audio, `audioPeakMs`) over its rate, less the thud's own.
export const THUD_PEAK_MS = 8;
const peaks = new WeakMap();
export function audioPeakMs(buffer) {
  if (!buffer || typeof buffer.getChannelData !== 'function') return 0;
  if (peaks.has(buffer)) return peaks.get(buffer);
  let at = 0;
  try {
    const rate = buffer.sampleRate || 44100, end = Math.min(buffer.length ?? Infinity, rate);
    let peak = 0;
    for (let c = 0; c < (buffer.numberOfChannels || 1); c++) {
      const data = buffer.getChannelData(c), n = Math.min(end, data.length);
      for (let i = 0; i < n; i++) { const v = Math.abs(data[i]); if (v > peak) { peak = v; at = i; } }
    }
    at = Math.round((at / rate) * 1000);
  } catch { at = 0; }
  peaks.set(buffer, at);
  return at;
}
export function thudDelayMs({ stepPeakMs = 0, stepRate = 1, thudPeakMs = THUD_PEAK_MS, thudRate = 1, elapsedMs = 0 } = {}) {
  const land = stepPeakMs / (stepRate || 1) - thudPeakMs / (thudRate || 1);
  return Math.max(0, Math.round(land - elapsedMs));
}
// How a footfall thud sounds for a weight: Large ~0.65×, Huge an octave down (0.5×), Gargantuan ~0.4× (a heavy body
// lower still); its slap filtered off (`lowpass` Hz) and its low end lifted (`bass` dB), more the bigger it is; Huge and
// up add a quieter `sub` rumble an octave below the thud, felt more than heard.
export function thudLevel(weight) {
  if (!(weight >= 3)) return null;
  const w = Math.min(5.75, weight), over = w - 3;
  const rate = +Math.max(0.3, w <= 4 ? 0.65 - 0.15 * over : w <= 5 ? 0.5 - 0.1 * (w - 4) : 0.4 - 0.12 * (w - 5)).toFixed(3);
  const bass = +Math.min(12, 4 + 2.5 * over).toFixed(1);
  return {
    gain: +(0.35 + 0.3 * over).toFixed(3),
    rate,
    lowpass: Math.round(Math.max(350, 1400 - 400 * over)),
    bass,
    // A thud is nearly all bass, so the shelf raises its peak by about the boost: the level gives that back.
    headroom: +Math.pow(10, -bass / 20).toFixed(3),
    sub: w >= 4 ? { rate: +(rate / 2).toFixed(3), gain: +Math.min(0.9, 0.45 + 0.2 * (w - 4)).toFixed(3) } : null,
  };
}

// Movement sounds: how a token moves picks what it sounds like. Foundry's movement actions (CONFIG.Token.movement.actions:
// walk, fly, swim, burrow, crawl, climb, jump, blink, displace; a system may add more, which step like a walk):
//   'step'   walk and anything else: the floor's footsteps (walking through water splashes with the water steps).
//   'wing'   positive wing anatomy: a wing beat. 'flight': wingless or unknown flight, a quiet air pass.
//   'burrow' burrow: earth churned and thrown.   'swim' swim: a stroke through water.
//   'climb'  climb: a hand or foot gripping rock. 'crawl' crawl: a body and clothes shuffling over the ground.
//   'jump'   jump: one whoosh as it leaves the ground, then a heavier footstep where it lands.
//   null     blink and displace (a teleport: silent here), and anything incorporeal (gait 'none').
// animaterRide (carriers.mjs RIDE_ACTION, lowercased as the key is read): carried by a wagon, a boat, a horse — the carrier
// makes the noise, not the rider.
const ACTION_SOUND = { burrow: 'burrow', swim: 'swim', climb: 'climb', crawl: 'crawl', jump: 'jump', blink: null, displace: null, animaterride: null };
export const MOVE_SOUND_KINDS = Object.freeze(['step', 'wing', 'flight', 'burrow', 'swim', 'climb', 'crawl', 'jump']);
export function movementSound(action, { floor, gait, statuses, flight } = {}) {
  if (gait === 'none') return null;
  const key = String(action ?? '').toLowerCase();
  if (key === 'fly') return flight === 'wing' ? 'wing' : 'flight';
  if (key in ACTION_SOUND) return ACTION_SOUND[key];
  return isFlying({ statuses }) ? flight === 'wing' ? 'wing' : 'flight' : 'step';
}
// Each kind's own bundled CC0 family (Freesound, credited beside the assets in License.txt), cut to one
// event and loudness-matched like the footsteps. PSFX's wing, landing and burrow recordings are long loops (5–8 s), not
// single beats, so they are not used here.
const SPLASHES = ['398039-0', '364700-0', '398032-0'].map((n) => `modules/animater/assets/sounds/wildlife/splash/splash-${n}.ogg`);
export const MOVE_SOUND_FILES = Object.freeze({
  wing: freesound(['wing-389634-0', 'wing-362405-0', 'wing-561364-0', 'wing-362405-1']),
  flight: completed('flight', 'any', 862337),
  burrow: freesound(['burrow-849840-0', 'burrow-353907-0', 'burrow-353907-1']),
  swim: freesound(['swim-316598-0', 'swim-637957-0', 'swim-488507-0']),
  climb: freesound(['climb-816743-0', 'climb-816743-1', 'climb-816743-3', 'climb-816743-4']),
  crawl: freesound(['crawl-872226-0', 'crawl-19291-0', 'crawl-389794-0', 'crawl-389794-1', 'crawl-389794-2']),
  jump: freesound(['jump-496188-0', 'jump-494797-0', 'jump-391448-1', 'jump-495390-1']),
  // Going under the water ('dive') and coming back up ('surface'): a splash each, from the wildlife's splashes.
  dive: SPLASHES,
  surface: SPLASHES,
});
// The `n`th sound of `kind` by the token `seed` (never the same recording twice running); null for 'step' and unknown kinds.
export function moveSoundFile(kind, n, { seed = '' } = {}) {
  const files = MOVE_SOUND_FILES[kind];
  if (!files) return null;
  return files[stepIndex(files.length, Math.abs(Math.trunc(Number(n) || 0)), `${seed}:${kind}`)];
}
const lerpWeight = (table, weight, heavy = 0) => {
  const w = Math.min(5.75, Math.max(0, Number(weight) || 0)), i = Math.min(4, Math.floor(w)), f = Math.min(1, w - i);
  const base = table[i] + (table[i + 1] - table[i]) * f;
  return w > 5 ? base * (1 + heavy * (w - 5)) : base;
};
// Wing beats by weight (ms between beats): a Tiny flutter, a Medium bird's steady beat, a Huge or Gargantuan dragon's
// slow WHOOMP ... WHOOMP.
const WING_GAP = [140, 260, 420, 650, 900, 1300];
// Slower than walking, as each kind is: a burrower's churn, a swimmer's stroke, a climber's reach, a crawl.
const GAP_SCALE = { flight: 2, burrow: 1.5, swim: 1.3, climb: 1.4, crawl: 1.6 };
// Milliseconds between two sounds of `kind` for a creature of `weight` (stepWeight). A jump's whoosh and landing
// always play (0).
export function moveSoundGap(kind, weight, { gait } = {}) {
  if (kind === 'wing') return Math.round(lerpWeight(WING_GAP, weight, 0.3));
  if (kind === 'jump' || kind === 'land' || kind === 'dive' || kind === 'surface') return 0;
  if (kind === 'flight') return Math.max(700, Math.round(stepGap(weight) * GAP_SCALE.flight));
  // Hard hoof clips preserve a paired clop. Even small hooved creatures leave room for that phrase to finish.
  if (kind === 'step' && gait === 'hooves') return Math.max(stepGap(weight), Math.ceil(340 / weightRate(Math.max(0, weight - 1))));
  // A sliding body makes one sweep, not a rapid series of overlapping 0.4s scrapes. Tiny creatures play faster;
  // heavier ones pitch the recording down, so leave correspondingly more time for its decay.
  if (kind === 'step' && gait === 'slither') return Math.max(stepGap(weight), Math.ceil(440 / weightRate(weight)));
  return Math.round(stepGap(weight) * (GAP_SCALE[kind] ?? 1));
}
// Wings by weight: a Tiny one's flutter high and light, a Medium bird's as recorded, a Gargantuan dragon's about an
// octave down.
const WING_RATE = [1.45, 1.2, 1, 0.82, 0.66, 0.52];
// How loud each kind is (0-1, before the creature's size and the user's surface volume); a crawl is quiet.
const MOVE_VOLUME = { wing: 0.17, flight: 0.08, burrow: 0.2, swim: 0.2, climb: 0.13, crawl: 0.09, jump: 0.15, dive: 0.85, surface: 0.65 };
const weightGain = (weight) => {
  const w = Math.min(5, Math.max(0, Number(weight) || 0)), i = Math.floor(w);
  return WEIGHT_GAIN[i] + (WEIGHT_GAIN[Math.min(5, i + 1)] - WEIGHT_GAIN[i]) * (w - i);
};
// One movement sound's shaping for a creature of `weight`: its pitch (`rate`, lower for heavier, a few percent of seeded
// wander), loudness (`volume`), and for big wings and every burrow a darker, fuller tone (`lowpass` Hz, `bass` dB, as
// the thuds; the boost's peak is given back in level). Same on every screen.
export function moveSoundShape(kind, { weight = 2, seed = '', n = 0 } = {}) {
  const random = rng(`${seed}:move:${kind}:${n}`);
  const w = Math.min(5.75, Math.max(0, Number(weight) || 0));
  const base = kind === 'wing' ? lerpWeight(WING_RATE, w, -0.1) : weightRate(w) * (kind === 'burrow' ? 0.85 : 1);
  const rate = Math.min(1.6, Math.max(0.35, base * (1 + (random() - 0.5) * 0.1)));
  let volume = (MOVE_VOLUME[kind] ?? 0.15) * weightGain(w) * (0.85 + random() * 0.25);
  const out = { rate: +rate.toFixed(3) };
  let lowpass, bass;
  if (kind === 'burrow') { lowpass = Math.max(500, 1600 - 300 * Math.max(0, w - 2)); bass = Math.min(10, 4 + 1.5 * Math.max(0, w - 2)); }
  else if (kind === 'wing' && w >= 3) { lowpass = Math.max(600, 2400 - 550 * (w - 3)); bass = Math.min(10, 3 + 2.5 * (w - 3)); }
  else if (w >= 4) { lowpass = Math.max(900, 1800 - 400 * (w - 4)); bass = Math.min(8, 2 + 2 * (w - 4)); }
  if (lowpass) { out.lowpass = Math.round(lowpass); out.bass = +bass.toFixed(1); volume *= Math.pow(10, -out.bass / 40); }
  out.volume = +Math.min(1, volume).toFixed(3);
  return out;
}

// A burrower's trail: a low ridge of dark, crumbly churned earth along the stride just dug (seeded lumps), with a few
// loose clods beside it, fading over about 8 s. Sized by the token's width. Particles in canvas pixels, like puffsFor.
export const BURROW_LOOK = Object.freeze({ colors: [0x3b2a1a, 0x4a3522, 0x2e2014], crumb: [0x5a4128, 0x6b4f33, 0x3b2a1a], alpha: 0.7, life: 8000, hold: 0.5 });
export function burrowTrail(at, { seed = '', grid = 100, width = grid } = {}) {
  const index = at.index ?? 0, heading = at.heading ?? 0, random = rng(`${seed}:${index}:burrow`);
  const half = (grid * STRIDE) / 2, across = heading + Math.PI / 2, L = BURROW_LOOK;
  const place = (d, a) => ({ x: at.x + Math.cos(heading) * d + Math.cos(across) * a, y: at.y + Math.sin(heading) * d + Math.sin(across) * a });
  const base = { vx: 0, vy: 0, delay: 0, spin: 0, grow: 0, life: L.life, hold: L.hold, lasting: true };
  // Lumps in unit space along the segment: x -1..1, y across, r their radius.
  const lumps = [];
  for (let i = 0; i < 6; i++) lumps.push([round3(-1 + (i + random() * 0.6) / 3), round3((random() - 0.5) * 0.5), round3(0.3 + random() * 0.25)]);
  const out = [{ ...base, kind: 'mound', color: L.colors[Math.floor(random() * L.colors.length) % L.colors.length], ...place(-half, 0), radius: half * 1.1,
    rotation: heading, alpha: L.alpha, ry: clamp((0.22 * width) / half, 0.15, 0.9), lumps }];
  for (let i = 0; i < 3; i++) {
    const side = random() < 0.5 ? -1 : 1;
    out.push({ ...base, kind: 'chip', color: L.crumb[Math.floor(random() * L.crumb.length) % L.crumb.length],
      ...place(-half * 2 * random(), side * width * (0.16 + random() * 0.14)), radius: grid * Math.pow(Math.max(0.4, width / grid), 0.85) * (0.018 + random() * 0.016),
      rotation: random() * Math.PI * 2, alpha: L.alpha * 0.9 });
  }
  return out;
}
// Where a burrower goes under or comes up: a dark hole with a rim of loose earth, lingering ~20 s, and gravel and clods
// thrown out. Digging in throws the earth back behind it; breaking out throws more of it all around and leaves a wider
// hole. Sized by the token's width; seeded, so every screen matches.
export const HOLE_LOOK = Object.freeze({ color: 0x140d07, rim: [0x4a3522, 0x5a4128, 0x3b2a1a], alpha: 0.85, life: 20000, hold: 0.6 });
const round2 = (v) => Math.round(v * 100) / 100;
export function burrowHole(at, { seed = '', grid = 100, width = grid, exit = false } = {}) {
  const heading = at.heading ?? 0, L = HOLE_LOOK, random = rng(`${seed}:${Math.round(at.x)}:${Math.round(at.y)}:${exit ? 'exit' : 'in'}:hole`);
  const radius = round2(clamp(width * (exit ? 0.36 : 0.3), grid * 0.2, grid * 1.6));
  const rim = [];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + (random() - 0.5) * 0.4;
    rim.push([round3(Math.cos(a) * (1.05 + random() * 0.15)), round3(Math.sin(a) * (1.05 + random() * 0.15)), round3(0.22 + random() * 0.18)]);
  }
  // `variant` picks one of the painted shapes (movement-feel-render.mjs holePixels), `exit` which way it was dug.
  const out = [{ kind: 'hole', color: L.color, rimColor: L.rim[Math.floor(random() * L.rim.length) % L.rim.length], rim, variant: Math.floor(random() * 4) % 4, exit, x: at.x, y: at.y,
    vx: 0, vy: 0, radius, rotation: heading, alpha: L.alpha, life: L.life, hold: L.hold, grow: 0, delay: 0, spin: 0, lasting: true }];
  // Gravel and clods: thrown out from the hole's edge, hopping and settling within about a second.
  const count = exit ? 12 : 7;
  for (let i = 0; i < count; i++) {
    const a = exit ? (i / count) * Math.PI * 2 + (random() - 0.5) * 0.5 : heading + Math.PI + (random() - 0.5) * Math.PI * 0.9;
    const speed = grid * (exit ? 0.5 + random() * 0.5 : 0.3 + random() * 0.3), from = radius * (0.6 + random() * 0.4);
    out.push({ kind: 'chip', color: L.rim[Math.floor(random() * L.rim.length) % L.rim.length],
      x: round2(at.x + Math.cos(a) * from), y: round2(at.y + Math.sin(a) * from), vx: round2(Math.cos(a) * speed), vy: round2(Math.sin(a) * speed),
      radius: round2(grid * (0.02 + random() * 0.025)), rotation: random() * Math.PI * 2, spin: (random() - 0.5) * 8, hop: grid * (exit ? 0.25 : 0.12),
      alpha: 0.9, life: Math.round(700 + random() * 500), grow: 0, delay: Math.round(random() * 80) });
  }
  return out;
}
// A swimmer's wake on water: two ripple lines from behind it, opening into a V and drifting apart as they fade (~1.6 s).
export const WAKE_LOOK = Object.freeze({ color: 0xd4e9f7, alpha: 0.5, life: 1600, spread: 0.42 });
export function swimWake(at, { grid = 100, width = grid } = {}) {
  const heading = at.heading ?? 0, back = heading + Math.PI, L = WAKE_LOOK;
  const tail = { x: at.x + Math.cos(back) * width * 0.3, y: at.y + Math.sin(back) * width * 0.3 };
  return [-1, 1].map((side) => {
    const arm = back + side * L.spread, out = arm + side * Math.PI / 2, drift = grid * 0.12;
    return { kind: 'wake', color: L.color, x: tail.x, y: tail.y, vx: Math.cos(out) * drift, vy: Math.sin(out) * drift,
      radius: Math.max(grid * 0.25, width * 0.35), rotation: arm, alpha: L.alpha, delay: 0, life: L.life, spin: 0, grow: 0.6, side };
  });
}
// Out of the water (pure): a creature set to swim whose move ends on a floor that is not water walks again (`walk` the
// system's walking action, none to leave the action be), and one still below the surface comes up to it (`base` the
// level's floor). The change to make, or null for none.
export function outOfWater({ action, floor, elevation = 0, base = 0, walk = 'walk' } = {}) {
  if (String(action ?? '').toLowerCase() !== 'swim' || floor === 'water' || !floor) return null;
  const change = {};
  if (walk) change.movementAction = walk;
  if ((Number(elevation) || 0) < (Number(base) || 0)) change.elevation = Number(base) || 0;
  return Object.keys(change).length ? change : null;
}
// A swimmer's path, walked out of the water where it leaves it (pure): `start` where the token is { x, y, elevation,
// action }, `waypoints` the move asked for (each may give only some of x, y, elevation, action; the rest carry on from
// the one before), `floorAt(point, { elevation })` the floor under a point (`centre(position)` maps a token position to
// the point it stands on). Along each swum stretch it looks every `step` px; where the floor stops being water, a
// waypoint is added at the edge, and from there on the move walks (`walk`), first rising to the level's floor (`base`)
// if it was under. The waypoints unchanged when the path never leaves the water, or no swimming is asked for.
export function swimOutWaypoints(start, waypoints, floorAt, { walk = 'walk', base = 0, step = 25, centre = (p) => p } = {}) {
  const list = Array.isArray(waypoints) ? waypoints : [waypoints];
  const floorOf = (p, elevation) => { try { return floorAt(centre(p), { elevation }); } catch { return null; } };
  const out = [];
  let prev = { x: Number(start?.x) || 0, y: Number(start?.y) || 0, elevation: Number(start?.elevation) || 0, action: start?.action }, walked = false;
  const up = (e) => Math.max(Number(e) || 0, Number(base) || 0);
  for (const wp of list) {
    // (A key given as undefined carries on from the one before, as Foundry reads it.)
    const full = { ...prev, ...Object.fromEntries(Object.entries(wp ?? {}).filter(([, v]) => v !== undefined)) };
    if (walked) {
      out.push(String(full.action ?? '').toLowerCase() === 'swim' || wp.action === undefined ? { ...wp, action: walk, elevation: up(full.elevation) } : wp);
      prev = { ...full, action: walk, elevation: up(full.elevation) };
      continue;
    }
    if (String(full.action ?? '').toLowerCase() !== 'swim' || !walk) { out.push(wp); prev = full; continue; }
    const dx = full.x - prev.x, dy = full.y - prev.y, de = full.elevation - prev.elevation, n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / step));
    let edge = null;
    for (let k = 1; k <= n; k++) {
      const t = k / n, p = { x: prev.x + dx * t, y: prev.y + dy * t }, elevation = prev.elevation + de * t, floor = floorOf(p, elevation);
      if (floor && floor !== 'water') { edge = { x: Math.round(p.x), y: Math.round(p.y), elevation, t }; break; }
    }
    if (!edge) { out.push(wp); prev = full; continue; }
    const keep = Object.fromEntries(Object.entries(full).filter(([k]) => !['x', 'y', 'elevation', 'action'].includes(k) && !['snapped', 'explicit', 'checkpoint', 'intermediate'].includes(k)));
    out.push({ ...keep, x: edge.x, y: edge.y, elevation: edge.elevation, action: full.action });
    if (up(edge.elevation) !== edge.elevation) out.push({ ...keep, x: edge.x, y: edge.y, elevation: up(edge.elevation), action: walk });
    if (edge.t < 1 || full.x !== edge.x || full.y !== edge.y) out.push({ ...wp, action: walk, elevation: up(full.elevation) });
    walked = true;
    prev = { ...full, action: walk, elevation: up(full.elevation) };
  }
  return out;
}
// Nothing that goes over or under the water is ever in it: a flier above the surface, a burrower beneath the bed, a blink
// across, a creature in the middle of a jump over it. (Swimming is not here, and is the reason this is not the list of
// actions that leave the floor alone — thin-ice.mjs OFF_THE_FLOOR, which the ice and the footprints share: a creature
// swimming leaves no print and cracks no ice, but it is as plainly in the water as anything can be.)
const OUT_OF_WATER = new Set(['fly', 'burrow', 'displace', 'jump', 'animaterRide']);
// Depth is relative to the viewed level, not absolute world elevation. Swimming
// below water (or explicit Swim on an underwater map) is never burrowing.
export function movementEnvironment(token, floor) {
  const relative = Number(token.elevation ?? 0) - Number(token.base ?? 0);
  const below = Number.isFinite(relative) && relative < 0;
  const action = String(token.action ?? '').toLowerCase();
  // `hole`: the floor gave way under it — thin ice (engines/regions/thin-ice.mjs). The water is where it stands, at the
  // level's own floor, so it swims there and is as deep in it as a creature below the floor, without its elevation ever
  // changing. Only at the floor itself: over the hole it is still over it, and under it, it is already below.
  const inHole = token.hole === true && floor === 'water' && relative === 0 && !OUT_OF_WATER.has(action);
  const swimming = action === 'swim' || inHole || (below && floor === 'water' && action !== 'burrow');
  return { relative, swimming, submerged: swimming && (below || inHole), underground: below && !swimming };
}
export function surfaceSplash(at, {seed='',grid=100,width=grid}={}) {
  const random=rng(`${seed}:surface`),size=grid*Math.sqrt(clamp(width/grid,.5,6));
  const common={x:at.x,y:at.y,rotation:0,spin:0,surfaceSplash:true};
  const rings=Array.from({length:3},(_,i)=>({...common,kind:'ring',color:0xe1f8ff,vx:0,vy:0,radius:width*.45+size*.1,alpha:.85-i*.12,life:1400,delay:i*100,grow:1.8+i*.35}));
  const drops=Array.from({length:24},(_,i)=>{const angle=i*Math.PI*2/24+random()*.12,speed=size*(.4+random()*.5);return {...common,kind:'drop',color:0xe1f8ff,x:at.x+Math.cos(angle)*width*.4,y:at.y+Math.sin(angle)*width*.3,vx:Math.cos(angle)*speed,vy:Math.sin(angle)*speed*.65,radius:size*(.035+random()*.035),alpha:.9,life:850+random()*350,delay:random()*70,grow:-.4,hop:size*(.25+random()*.3)};});
  return [...rings,...drops];
}

export function underwaterBubbles(at, { seed = '', grid = 100, width = grid } = {}) {
  const random = rng(`${seed}:${at.index ?? 0}:bubbles`), heading = at.heading ?? 0;
  const size=grid*Math.sqrt(clamp(width/grid,.5,6));
  return Array.from({length:5},()=>({kind:'ring',color:0xe1f8ff,
    x:at.x+(random()-.5)*width*.3,y:at.y+(random()-.5)*width*.3,
    vx:-Math.cos(heading)*grid*.05,vy:-Math.sin(heading)*grid*.05-grid*.07,
    radius:size*(.065+random()*.045),alpha:.8,life:1800,delay:Math.round(random()*160),
    rotation:0,spin:0,grow:.8,underwater:true}));
}

// A token that has not moved for this long has stopped (a jump lands).
export const STOP_MS = 150;
// The per-frame controller. `tokens()` lists plain views of the scene's tokens: {id, x, y (drawn centre), width (px),
// elevation, base (viewed level floor), action, statuses, visible (seen by this viewer on the viewed level), skip
// (moved by Animater itself), gait (creature-gait.mjs; boots when missing)}. `layer` draws: addParticle/updateParticle/removeParticle, addShadow/updateShadow/
// removeShadow, clear. `footstep(floor, at, token, kind)` is called once per stride with how the token moves
// (movementSound: 'step', 'wing' for a flier, 'burrow', 'swim', 'climb', 'crawl'), once as a jump leaves the ground
// ('jump') and once where it lands ('land'); never while it stands or hovers still. `cap` (a number or a
// function) bounds the particles alive at once, not counting footprints; `printCap` (likewise) bounds the footprints,
// which last long, so a full trail drops its oldest print instead of starving the dust.
// What one screen may perceive of a moving creature: `see` (dust, prints, trails, a flier's shadow) and `hear` (its
// footsteps, wings, digging). A token the GM hid in Foundry gives nothing away to anyone. The GM knows everything
// else. A player goes by PF2e Visioner's `states` from each of their own tokens (the most aware counts): observed or
// concealed it is seen (when it is drawn here) and heard; hidden, only heard (its square is known, usually by sound);
// undetected or unnoticed, nothing. Without Visioner, the creature's own conditions: undetected or unnoticed gives
// nothing, hidden or invisible is heard but not seen; otherwise what this screen draws is what it perceives.
const AWARENESS = { unnoticed: 0, undetected: 1, hidden: 2, concealed: 3, observed: 4 };
export function perceive({ isGM = false, docHidden = false, tokenVisible = false, states = [], conditions = [] } = {}) {
  if (docHidden) return { see: false, hear: false };
  if (isGM) return { see: true, hear: true };
  const known = (states ?? []).filter((s) => s in AWARENESS);
  if (known.length) {
    const best = Math.max(...known.map((s) => AWARENESS[s]));
    if (best <= AWARENESS.undetected) return { see: false, hear: false };
    if (best === AWARENESS.hidden) return { see: false, hear: true };
    return { see: tokenVisible === true, hear: true };
  }
  const has = (slug) => (conditions ?? []).includes(slug);
  if (has('undetected') || has('unnoticed')) return { see: false, hear: false };
  if (has('hidden') || has('invisible')) return { see: false, hear: true };
  return tokenVisible ? { see: true, hear: true } : { see: false, hear: false };
}

// How often a shadow that only flickers with its light is drawn again, a second.
export const FLICKER_HZ = 30;
// (A little under its interval, in ms: at 60 or 120 frames a second a frame lands right on it, and one that just missed
// would wait a whole frame more.)
const FLICKER_SLACK = 2;
export function createMovementFeel({ groundShadows = () => false, shadowsOverTokens = () => false, flightDust = () => false, drips = () => false, allWater = () => false, tokens, floorAt: floorOf, enabled, density, grid, distance, now, layer, footstep, cap = 120, printCap = 80, printLifetime = 0, trailLifetime = () => 0, fills = () => 1, burrowDepth = () => -10, holes = () => true, keepHole = null, trails = null, sun = () => DEFAULT_SUN, shadowShapes = () => true, lightShadows = () => true, ripples = null, swimRipples = null, kicks = null, kickAmount = () => 1, lightAge = null }) {
  // Where a creature's shadows fall now (shadowFalls: the sun's and a lamp's), each eased toward its aim over about a
  // quarter second so it swings round as the light or the sun moves, and fades in and out instead of popping.
  // `lit`: token.light(), { light, darkness }. Returns [sun, lamp], the stronger first.
  // Every light's own shadow (lit.lights, each light alone; lit.light, all of them as one, when not given), each easing
  // on its own; strongest first.
  const aimShadows = (token, move, lit, lift, grounded, body) => {
    const heightOf = (l) => ((Number(l?.elevation) || 0) - (Number(token.base) || 0)) / (distance() || 5);
    const lights = Array.isArray(lit.lights) ? lit.lights.map((l) => ({ ...l, height: heightOf(l) })) : lit.light ? [{ ...lit.light, height: heightOf(lit.light) }] : [];
    // In a wall's shade (lit.shade, 0–1: wall-shadows.mjs inWallShade) the sun reaches it that much less.
    // Where the sky comes in through an opening underground (lit.sky), that light is its sun.
    const sky = lit.sky ?? sun(), shade = Math.min(1, Math.max(0, Number(lit.shade) || 0));
    const aims = shadowFalls({ width: token.width, lift, body, lights, darkness: lit.darkness, sun: sky && shade ? { ...sky, strength: (Number(sky.strength) || 0) * (1 - shade) } : sky, grid: grid() || 100, grounded });
    const time = now(), falls = move.falls ?? (move.falls = {});
    const want = new Map([['sun', aims.sun], ...aims.lamps.map((f) => [`lamp:${f.key}`, f])]);
    for (const slot of Object.keys(falls)) if (!want.has(slot)) want.set(slot, null);
    if (!want.has('sun')) want.set('sun', null);
    let settled = true;
    for (const [slot, aim] of want) {
      const fall = falls[slot];
      if (!fall) { falls[slot] = aim ? { ...aim, slot, at: time } : { dx: 0, dy: 0, alpha: 0, soft: 1, slot, at: time }; continue; }
      const k = 1 - Math.exp(-Math.max(0, time - fall.at) / 250);
      // Gone: it fades where it lay.
      const to = aim ?? { dx: fall.dx, dy: fall.dy, alpha: 0, soft: fall.soft };
      fall.dx += (to.dx - fall.dx) * k; fall.dy += (to.dy - fall.dy) * k; fall.alpha += (to.alpha - fall.alpha) * k;
      fall.soft += (to.soft - fall.soft) * k; fall.at = time;
      if (Math.abs(to.dx - fall.dx) > 0.5 || Math.abs(to.dy - fall.dy) > 0.5 || Math.abs(to.alpha - fall.alpha) > 0.005 || Math.abs(to.soft - fall.soft) > 0.01) settled = false;
      // A light gone, its shadow faded out: forgotten.
      else if (!aim && slot !== 'sun') delete falls[slot];
    }
    // A light that flickers (each light's flicker(): how bright it is this moment against its steady self, as Foundry
    // animates it) flickers its shadow with it, darker as it flares: redrawn every frame while it does.
    const flickers = new Map(lights.filter((l) => l.key != null && typeof l.flicker === 'function').map((l) => [l.key, l.flicker]));
    move.eased = settled;
    move.settled = settled && flickers.size === 0;
    // Each says whether it is the sun's (kept off the floor walls already shade) and carries the floor its light
    // reaches (lit.clips: { sun, [light key] }, flat x, y pairs; none on open ground), so it stops at walls.
    return Object.values(falls).sort((a, b) => b.alpha - a.alpha).map((laid) => {
      // (Lit through a window, `lit.window`: the sun's shadow keeps to that patch of light, its clip, not to the sunlit floor outdoors.)
      const sunlit = laid.slot === 'sun', clip = sunlit ? lit.clips?.sun : lit.clips?.[laid.key];
      const fall = { ...laid, sun: sunlit && lit.window !== true, ...(clip ? { clip } : {}) };
      const flicker = flickers.get(fall.key);
      if (!flicker) return fall;
      let now = 1;
      try { now = flicker(); } catch { /* steady */ }
      // A number: how bright alone. { brightness, sway }: a flame dancing, its shadow shorter and crisper as it flares
      // (rising), longer and softer as it dips, swaying a few degrees side to side (sway -1 to 1).
      const k = Number(typeof now === 'object' ? now?.brightness : now);
      if (!Number.isFinite(k)) return fall;
      if (typeof now !== 'object') return { ...fall, alpha: fall.alpha * k };
      const sway = Math.max(-1, Math.min(1, Number(now.sway) || 0)) * 3 * Math.PI / 180, scale = Math.max(0.85, Math.min(1.15, 1 - 0.25 * (k - 1)));
      const cos = Math.cos(sway) * scale, sin = Math.sin(sway) * scale;
      return { ...fall, alpha: fall.alpha * k, dx: fall.dx * cos - fall.dy * sin, dy: fall.dx * sin + fall.dy * cos, soft: Math.max(0, Math.min(1, fall.soft - 0.3 * (k - 1))) };
    });
  };
  // A shadow geometry moved to where a fall lays it, as strong as its light, softer in dim light.
  // How far out a shadow on the ground may be drawn, as a share of its own length. A torch a step away from something
  // nearly as tall as the flame really does throw a shadow four or five squares long, but drawn in the thing's own
  // shape that reads as a smear and nothing else: Roi, on a horse standing by a torchbearer, "the shadow of the horse
  // looks nothing like a horse". Past this it keeps its length in the round but stops being drawn out further.
  // A shadow drawn out more than half again its own length stops reading as the thing and starts reading as a second
  // one lying beside it: the far end keeps the shape crisply while the near end is lost under the object, and what
  // the eye sees is a wagon and a wagon-shaped slab a stride away from it. Held to this, and softened as it goes out
  // (a real shadow's edge spreads with distance from what casts it, which is the other half of why a long crisp one
  // looks wrong).
  // Not a hard stop: held at one, a shadow stops answering the light altogether — a torch's flare and dip would move
  // it not at all. It eases toward this instead, so it always answers and never runs away.
  const LONGEST_SHADOW = 2;
  const drawnOut = (x) => 1 + ((LONGEST_SHADOW - 1) * x) / (x + (LONGEST_SHADOW - 1));
  // What has already been complained about, so a fault is said once rather than sixty times a second.
  const said = new Set();
  const fallen = (geom, fall, point, grounded = false) => {
    const off = Math.hypot(fall.dx, fall.dy), w = Number(geom.width) || 100;
    // A thing standing on the ground is joined to its shadow: the shadow starts at its feet and is drawn out away from
    // the light, so where its middle goes follows from how far it is drawn out, not from how far the light throws it.
    // Setting its middle at the full throw while its length was held back by the cap tore the two apart, and a wagon
    // stood beside a shadow of itself a square away (Roi: "the shadows are STILL fucked up"). A flier's shadow is
    // another matter: that one really is cast away from under it, and keeps the whole throw.
    const stretch = grounded ? drawnOut((2 * off) / w) : 1;
    // How far its middle moves is set by the thing in the picture, not by the picture: a carrier's wagon is painted
    // with ten feet of shafts in front of it, so half the picture is empty air. Measured by the picture, the box was
    // anchored at the wheels but the wagon drawn inside it floated a wheel's length clear of them. `core` is how much
    // of the picture is the thing standing on the ground; without one the picture is all of it.
    const core = Number(geom.core) || w;
    const along = off > 0.5 ? (core / 2) * (stretch - 1) : 0;
    const to = grounded && off > 0.5
      ? { x: point.x + (fall.dx / off) * along, y: point.y + (fall.dy / off) * along }
      : { x: point.x + fall.dx, y: point.y + fall.dy };
    return { ...geom, fall: to, alpha: geom.alpha * fall.alpha * (grounded ? 1 - 0.25 * (stretch - 1) : 1),
      lift: (geom.lift ?? 0) + 4 * fall.soft + (grounded ? 10 * (stretch - 1) : 0),
      along: off > 0.5 ? Math.atan2(fall.dy, fall.dx) : 0, stretch,
      // A shadow on the floor keeps the way its subject is pointing. It used to be laid over instead — turned so its
      // head lay away from the light, which is what a standing thing's shadow really does — but on a map seen from
      // straight above that reads as the thing having fallen over: a wagon's shafts came out on the far side of its
      // bed from the horse they are attached to, and the horse itself lay across the road while facing up it. Roi,
      // asked whether it should be the carriers or everything: "All creatures". A shadow thrown on a wall is another
      // matter and still lies over (wall-shadows.mjs): there you are looking at its side.
      laid: false,
      sun: fall.sun === true, ...(fall.clip ? { clip: fall.clip } : {}) };
  };
  // Each standing creature's grounding rim (rimGeometry; the layer's addRim, drawn as a shadow); null removes it.
  const rims = new Map();
  const rim = (id, geom) => {
    let handle = rims.get(id);
    if (!geom || typeof layer.addRim !== 'function') { if (handle) { rims.delete(id); try { layer.removeRim(handle); } catch { /* keep going */ } } return; }
    if (!handle) rims.set(id, handle = layer.addRim());
    layer.updateRim(handle, geom);
  };
  // The weaker lights' shadows (one for each other light), each drawn only while it shows.
  const seconds = new Map();
  const second = (id, geoms) => {
    const shown = (geoms ?? []).filter((geom) => geom && geom.alpha > 0.005), handles = seconds.get(id) ?? [];
    while (handles.length > shown.length) { try { layer.removeShadow(handles.pop()); } catch { /* keep going */ } }
    while (handles.length < shown.length) handles.push(layer.addShadow());
    if (handles.length) seconds.set(id, handles); else seconds.delete(id);
    return shown.map((geom, i) => layer.updateShadow(handles[i], geom) !== false).every(Boolean);
  };
  // A creature's shadows are left as they are while nothing they hang on changes: where it stands, its size, its
  // bob, its light and the sun (each kept as the same object until it changes), its art, and its shadows having
  // eased all the way and been drawn in their shape. A still scene then costs almost nothing a frame.
  const unchanged = (move, key, refs) => move.shadowKey === key && move.shadowDone === true && refs.every((r, i) => move.shadowRefs?.[i] === r);
  const remember = (move, key, refs, done) => { move.shadowKey = key; move.shadowRefs = refs; move.shadowDone = done && move.settled !== false; move.shadowAt = now(); move.flickerOnly = done && move.eased === true && move.settled === false; };
  // A shadow at rest under a flickering light is all that still changes on a still scene: it is drawn again FLICKER_HZ
  // times a second, not every frame (a flame's flicker is far slower than that; at 120 frames a second every frame was
  // four times the work for nothing the eye can tell). One still easing round, or anything else changed, is drawn at once.
  const flickerHeld = (move, key, refs, time) => move.flickerOnly === true && move.shadowKey === key && time - move.shadowAt < 1000 / FLICKER_HZ - FLICKER_SLACK && refs.every((r, i) => move.shadowRefs?.[i] === r);
  // `trails` (ground-trails.mjs createGroundTrails): what each stride also leaves (carried prints, blood, weather).
  const capOf = typeof cap === 'function' ? cap : () => cap;
  const printCapOf = typeof printCap === 'function' ? printCap : () => printCap;
  // Milliseconds until fully faded, by the ground the track was left on.
  // Zero keeps its native lifetime. Cache each ground once per rendered frame.
  const printLifetimeOf = typeof printLifetime === 'function' ? printLifetime : () => printLifetime;
  const footprintLives = new Map();
  const trailLives = new Map();
  const trailLife = kind => {
    if (!trailLives.has(kind)) {
      const n = Number(trailLifetime(kind));
      trailLives.set(kind,Number.isFinite(n)&&n>0?clamp(n,100,3600000):0);
    }
    return trailLives.get(kind);
  };
  const footprintLife = floor => {
    if (!footprintLives.has(floor)) {
      const requested = Number(printLifetimeOf(floor));
      footprintLives.set(floor, Number.isFinite(requested) && requested > 0 ? clamp(requested, 1000, 3600000) : 0);
    }
    return footprintLives.get(floor);
  };
  let tracker = null, trackerGrid = 0, known = new Set(), lastFill = null;
  const particles = new Set(), prints = new Set(), shadows = new Map();
  const drop = (particle) => {
    particles.delete(particle);
    prints.delete(particle);
    try { layer.removeParticle(particle.handle); } catch { /* keep going */ }
  };
  // Holes that stay (showHoles): drawn as they lie, never aged or counted against the prints' budget.
  const keptHoles = new Map();
  const showHoles = (list) => {
    const want = new Map((list ?? []).filter((h) => h?.key != null).map((h) => [String(h.key), h]));
    for (const [key, handle] of keptHoles) if (!want.has(key)) { keptHoles.delete(key); try { layer.removeParticle(handle); } catch { /* keep going */ } }
    for (const [key, h] of want) {
      if (keptHoles.has(key)) continue;
      try {
        const handle = layer.addParticle(h);
        layer.updateParticle(handle, { x: h.x, y: h.y, scale: 1, alpha: h.alpha ?? HOLE_LOOK.alpha, rotation: h.rotation ?? 0 });
        keptHoles.set(key, handle);
      } catch { /* not drawn */ }
    }
    return keptHoles.size;
  };
  const clear = () => {
    keptHoles.clear();
    particles.clear();
    prints.clear();
    shadows.clear();
    overs.clear();
    tracker?.clear();
    moves.clear();
    try { trails?.clear?.(); } catch { /* optional */ }
    known = new Set();
    seconds.clear();
    rims.clear();
    try { layer.clear(); } catch { /* canvas gone */ }
  };
  const dropShadow = (id) => {
    const handle = shadows.get(id);
    if (handle) {
      shadows.delete(id);
      try { layer.removeShadow(handle); } catch { /* keep going */ }
    }
    dropOver(id);
    // A big standing creature's, one for each of its shadows.
    for (const key of [...overs.keys()]) if (String(key).startsWith(`${id}|`)) dropOver(key);
    second(id, null);
    rim(id, null);
    const move = moves.get(id);
    if (move) move.lastGround = null;
  };
  // The part of a flier's shadow drawn over the creatures below it (layer.addOverShadow, when the layer has one).
  const overs = new Map();
  const dropOver = (id) => {
    const handle = overs.get(id);
    if (!handle) return;
    overs.delete(id);
    try { layer.removeOverShadow(handle); } catch { /* keep going */ }
  };
  // Each token's movement: where it was, when it last moved, whether it is moving and how (a jump whooshes once as it
  // leaves the ground and lands when it stops).
  const moves = new Map();
  // Whose marks are being laid (the token being stepped), so each mark can follow whether this view perceives its maker.
  let layOwner = null, lastUnseen = new Set();
  // Marks each creature has laid since the scene loaded (a live check compares before and after a walk).
  const laidTotals = new Map();
  const lay = (specs, time, floor, trailKind = null) => {
    if (floor === NO_FLOOR) return;
    const limit = capOf(), printLimit = printCapOf();
    for (let spec of specs) {
      // A step into water rings it on the GPU (`ripples`, step-ripples.mjs) when that is drawn: the first ring only.
      if (ripples && spec.kind === 'ring' && floor === 'water') { if (!spec.delay) { try { ripples(spec); } catch { /* optional */ } } continue; }
      // Grooves, smears and a burrower's churned earth last as long as prints and share their budget.
      const print = spec.kind === 'print' || spec.kind === 'groove' || spec.lasting === true;
      if (print) {
        if (!(printLimit > 0)) continue;
        while (prints.size >= printLimit) drop(prints.values().next().value);
      } else if (particles.size - prints.size >= limit) continue;
      const footprint = ['print','groove','trample'].includes(spec.kind);
      const nativeLife = footprint || trailKind ? spec.life : null;
      const life = trailKind ? trailLife(trailKind) : footprint ? footprintLife(floor) : 0;
      if (life) spec = { ...spec, life, motionLife:nativeLife };
      const handle = layer.addParticle(spec);
      const particle = { spec, handle, born: time, nativeLife, floor, trailKind, owner: layOwner };
      if (layOwner) laidTotals.set(layOwner, (laidTotals.get(layOwner) ?? 0) + 1);
      particles.add(particle);
      if (print) prints.add(particle);
    }
  };
  const hears = (token) => token.audible ?? token.visible === true;
  const sound = (floor, at, token, kind) => { if (!hears(token) || (floor === NO_FLOOR && kind !== 'wing' && kind !== 'flight')) return; try { footstep?.(floor, at, token, kind); } catch { /* sound is optional */ } };
  // Seen from above a creature stands on its whole token: its marks and its steps come from under its middle.
  const feetOf = (token, at) => ({ ...at });
  // One stride of a token moving by `kind` (movementSound; never null here): its floor marks and its sound.
  const emit = (token, at, time, size, rate, kind, move) => {
    const feet = feetOf(token, at);
    // The way the last stride went, when it was the one just before: a tail's drag bends from it.
    if (Number.isFinite(move.heading) && (at.index ?? 0) === (move.index ?? 0) + 1) feet.turnFrom = move.heading;
    const floor = floorOf(feet, token);
    if (floor === NO_FLOOR) return;
    const opts = { seed: token.id, grid: size, density: rate, width: token.width || size, gait: token.gait ?? 'boots', shape: token.printShape ?? token.gait ?? 'boots', amount: kickAmount() };
    // A burrower churns the earth instead of stepping on it; a swimmer leaves a wake on water; a jumper marks nothing
    // until it lands; everything else (walk, climb, crawl) marks its floor as a walker does.
    let specs;
    const medium=movementEnvironment(token,floor);
    let trailKind=null;
    // A hull is neither walking nor swimming: a boat sits on the water and what it leaves behind is its wake (Roi:
    // "rowboat and sled also missing footprints when they move" — a boat left nothing at all, because it was treated
    // as incorporeal to keep it from printing boots on the waves). Anywhere but water it still leaves nothing: a
    // rowboat on a road is being carried, not driven.
    if (token.gait === 'hull') {
      // On water the hull drives the water's own ripples, the way a duck paddling does (main.mjs swimRipples →
      // wake-ripples.mjs): real rings let go behind it, opening into a V as it outruns them, added into the surface
      // and clipped to the water. Only where that engine is not running does it fall back to the drawn wake.
      if (token.visible && floor === 'water' && !swimRipples?.(token)) lay(swimWake(at, opts), time, floor, 'swim');
      move.index = at.index ?? 0; move.heading = at.heading ?? 0;
      return;
    }
    if (kind === 'burrow') {
      const raw = Number(burrowDepth()), cutoff=Number.isFinite(raw)?Math.min(0,raw):-10;
      specs = medium.underground && medium.relative <= cutoff ? [] : burrowTrail(feet, opts);
      trailKind='burrow';
    }
    // (`allWater`: an underwater scene, where a swimmer is as deep in it at the floor as below one.)
    else if (kind === 'swim') { const deep=medium.submerged||allWater();trailKind=deep?'underwater':'swim';specs=deep?underwaterBubbles(at,opts):floor==='water'&&swimRipples?.(token)?[]:swimWake(at,opts); }
    else if (kind === 'jump') specs = [];
    else specs = puffsFor(floor, feet, opts);
    if (trails) { try {
      if(trailKind)trails.forget?.(token.id);
      else specs = [...specs, ...(trails.marks(token, feet, floor, opts, kind) ?? [])];
    } catch { /* optional */ } }
    // Wading through water wets it to the knees (a shorter, lighter drip than a swim's soaking).
    if (!trailKind && floor === 'water') { move.wetAt = time; move.wetFor = DRIP_MS / 2; move.wetBy = 0.6; }
    // Just out of the water: it drips as it walks, less and less.
    const wetFor = move.wetFor ?? DRIP_MS;
    if (!trailKind && floor !== 'water' && move.wetAt !== undefined && time - move.wetAt < wetFor && drips() && !allWater()) {
      move.drips = (move.drips ?? 0) + 1;
      specs = [...specs, ...dripsFor(feet, { seed: token.id, grid: size, width: token.width || size, wet: (move.wetBy ?? 1) * (1 - (time - move.wetAt) / wetFor), n: move.drips })];
    }
    // A step can send a stone skittering (`kicks`, the caller decides where and how often).
    if (token.visible && kicks && !trailKind && kind !== 'jump') { try { kicks({ x: feet.x, y: feet.y, floor, heading: Number(at.heading) || 0, size: token.width || size, token, index: at.index ?? 0, grid: size }); } catch { /* optional */ } }
    if (token.visible) lay(specs, time, floor, trailKind);
    move.index = at.index ?? 0; move.heading = at.heading ?? 0;
    if (kind !== 'jump') sound(floor, feet, token, kind);
    else if (!move.whoosh) { move.whoosh = true; sound(floor, feet, token, 'jump'); }
  };
  // A jump comes down where the token stopped: the floor's marks and a heavier step ('land').
  const land = (token, point, time, size, rate, move) => {
    const at = { x: point.x, y: point.y, heading: move.heading ?? 0, index: (move.index ?? 0) + 1 }, feet = feetOf(token, at);
    const floor = floorOf(feet, token);
    if (floor === NO_FLOOR) return;
    if (token.visible) lay(puffsFor(floor, feet, { seed: token.id, grid: size, density: rate, width: token.width || size, gait: token.gait ?? 'boots', amount: kickAmount() }), time, floor);
    sound(floor, feet, token, 'land');
  };
  // What a resting token is known by, beside its view: a caller may hand the same view in again with these changed.
  const REST_FIELDS = ['x', 'y', 'elevation', 'base', 'action', 'visible', 'shadow', 'prone', 'floor', 'gait', 'width'];
  const restSame = (move, token) => { const k = move.restKey; if (!k || k.statuses !== token.statuses?.size) return false; for (const f of REST_FIELDS) if (k[f] !== token[f]) return false; return true; };
  const restKeyOf = (token) => { const k = { statuses: token.statuses?.size }; for (const f of REST_FIELDS) k[f] = token[f]; return k; };
  // A still creature casting its ground shadow may rest too (`lightAge`: the caller's count of lighting changes, bumped
  // whenever a light, the darkness or the lighting as a whole changes), once its shadow is drawn, eased all the way and
  // under no flickering light: it is looked at again as soon as that count, the sun or the shadow settings change (and,
  // like any resting token, whenever the caller hands in a new view of it).
  const restLitNow = () => ({ age: lightAge(), sun: sun(), both: lightShadows(), shapes: shadowShapes() });
  const restLitSame = (move) => { const was = move.restLit; if (!was || typeof lightAge !== 'function') return false; const now = restLitNow(); return was.age === now.age && was.sun === now.sun && was.both === now.both && was.shapes === now.shapes; };
  const tick = () => {
    const rate = enabled() ? density() : 0;
    if (!(rate > 0)) { if (particles.size || shadows.size || known.size) clear(); return; }
    const size = grid() || 100, time = now();
    footprintLives.clear();
    trailLives.clear();
    if (!tracker || trackerGrid !== size) { tracker = createStrideTracker({ stride: STRIDE * size, maxJump: 3 * size }); trackerGrid = size; }
    const seen = new Set(), unseen = new Set();
    // This frame's flier shadows and the creatures standing on the ground, for the shadows that pass over them.
    const flierShadows = [], standing = [], groundCasts = [];
    // Where a token is drawn among the creatures at its elevation (token.order(), its mesh's sort), 0 when unknown.
    const orderOf = (token) => { try { return typeof token.order === 'function' ? Number(token.order()) || 0 : 0; } catch { return 0; } };
    lastUnseen = unseen;
    for (const token of tokens() ?? []) {
      let id;
      try {
        id = token.id;
        layOwner = id;
        // Not seen from this view now (another token's eyes, PF2e Visioner): its marks hide until it is seen again.
        if (!token.visible) unseen.add(id);
        const point = { x: token.x, y: token.y };
        seen.add(id);
        // At rest, as it was when last looked at in full (the same view handed in again: the caller makes a new one
        // when anything about the token changes, and every half second besides), and casting no shadow: nothing to do.
        const rest = moves.get(id);
        if (rest && rest.rest === token && restSame(rest, token) && !token.skip && !token.gone && (!rest.restShade || (rest.restLit ? groundShadows() && restLitSame(rest) : !groundShadows()))) {
          if (rest.restStanding) standing.push(rest.restStanding);
          // Resting with its shadow drawn: a big creature's shadows still fall over the smaller ones behind it.
          if (rest.restLit && rest.lastGround) {
            const caster = { x: point.x, y: point.y, width: Number(token.width) || size, elevation: Number(token.elevation) || 0, order: orderOf(token) };
            groundCasts.push(...rest.lastGround.map((f) => ({ ...f, caster })));
          }
          continue;
        }
        const below=Number(token.elevation)<Number(token.base??0);
        const medium=movementEnvironment(token,token.floor??(below?floorOf(point,token):null));
        const under = medium.underground;
        const flying = !under && !medium.swimming && isFlying(token);
        // Prone, whatever its movement action says, it drags itself along the floor (a flier that has fallen included).
        const kind = token.gait === 'none' ? null : under ? 'burrow' : medium.swimming ? 'swim' : token.prone === true && !flying ? 'crawl' : movementSound(token.action, { gait: token.gait, statuses: token.statuses, flight: token.flight });
        // Seen or heard here (perceive): a creature only heard still steps, but leaves nothing to see.
        const present = token.visible || hears(token);
        if (!present || token.skip || kind === null) tracker.reset(id, point);
        // `gone`: away (an Animater teleport, faded out as it slides): no shadow either. `skip` alone (playing one of
        // Animater's animations, a spell's cast or a lunge): it makes no steps or dust, but still stands there and
        // keeps its shadow.
        if (!present || token.gone) { dropShadow(id); moves.delete(id); continue; }
        let move = moves.get(id);
        if (!move) moves.set(id, move = { x: point.x, y: point.y, last: time, moving: false });
        if (token.skip) { move.x = point.x; move.y = point.y; move.moving = false; move.whoosh = false; }
        // "Dust when fliers take off and land": the floor blown out to both sides as it leaves or meets the ground.
        if (move.flying !== undefined && move.flying !== flying && !under && !medium.swimming && token.visible && flightDust()) {
          const floor = floorOf(point, token);
          lay(downdraft(floor, point, { seed: id, grid: size, width: token.width || size, landing: !flying }), time, floor);
          if (!flying) sound(floor, point, token, 'land');
        }
        move.flying = flying;
        // Where its elevation crosses its level's floor: going under leaves an entrance hole (earth thrown back), coming
        // back up an exit hole (earth thrown all around), each where it happened.
        if (move.under !== undefined && move.under !== under && token.visible && holes() !== false) {
          const heading = move.heading ?? Math.atan2(point.y - move.y, point.x - move.x);
          const parts = burrowHole({ x: point.x, y: point.y, heading }, { seed: token.id, grid: size, width: token.width || size, exit: !under });
          // Kept (`keepHole(hole, token)` true: "Burrow holes stay until cleared"), the hole is drawn from what is kept
          // (showHoles) and only its thrown gravel is laid here, to settle and fade.
          let kept = false;
          try { kept = keepHole?.(parts.find((p) => p.kind === 'hole'), token) === true; } catch { /* lay it as before */ }
          lay(kept ? parts.filter((p) => p.kind !== 'hole') : parts, time);
        }
        // Going under the water: a splash heard. Coming back up: the splash seen and heard.
        if (move.submerged === false && medium.submerged && token.visible && !allWater()) sound('water', point, token, 'dive');
        if(move.submerged===true&&!medium.submerged&&medium.relative>=0&&token.visible&&!allWater()) {
          lay(surfaceSplash(point,{seed:id,grid:size,width:token.width||size}),time,'water');
          sound('water', point, token, 'surface');
        }
        move.submerged=medium.submerged;
        if (medium.swimming || medium.submerged) { move.wetAt = time; move.wetFor = DRIP_MS; move.wetBy = 1; }
        move.under = under;
        if (Math.hypot(point.x - move.x, point.y - move.y) > 0.5) { move.last = time; move.moving = true; move.kind = kind; }
        else if (move.moving && time - move.last >= STOP_MS) {
          move.moving = false;
          if (move.kind === 'jump' && move.whoosh && !flying) land(token, point, time, size, rate, move);
          move.whoosh = false;
        }
        move.x = point.x; move.y = point.y;
        if (flying) {
          // Off the floor: no grounding rim, no shade cast as one standing.
          rim(id, null); move.lastGround = null;
          let handle = shadows.get(id);
          // token.shadow false: this token casts none (its own setting, flags.animater.noShadow).
          if (!token.visible || token.shadow === false) dropShadow(id);
          else {
          const lit = typeof token.light === 'function' ? token.light() : null;
          const bob = typeof token.bob === 'function' ? Number(token.bob()) || 0 : 0;
          const art = shadowShapes() ? token.art : null, both = lightShadows();
          const key = `${point.x}|${point.y}|${token.elevation}|${token.width}|${size}|${bob}|${both}`, refs = [lit, sun(), art];
          if (handle && (unchanged(move, key, refs) || flickerHeld(move, key, refs, time)) && move.lastCast) { flierShadows.push(move.lastCast); }
          else {
          if (!handle) shadows.set(id, handle = layer.addShadow());
          const geom = shadowGeometry({ x: point.x, y: point.y, width: token.width, lift: token.elevation - (token.base ?? 0), distance: distance() || 5, grid: size });
          const cast = castShadowGeometry({ x: point.x, y: point.y, width: token.width, lift: token.elevation - (token.base ?? 0), distance: distance() || 5, grid: size });
          // Cast away from the light (token.light(): { light, darkness }), easing round over about a quarter second as
          // the creature passes from one light to another.
          // Its hover bob (token.bob(): pixels up, ±5% of its width): rising, the shadow spreads, softens and fades
          // a little; dipping, it tightens and darkens. A light's shadow also moves with it: farther from the light as it
          // rises, closer as it dips.
          const rise = bob / (Number(token.width) || size);
          // How high it flies, in squares, before the bob softens the drawn shadow (geom.lift doubles as its blur): the
          // lights throw it from there, and the bob moves it along the way it falls.
          const height = geom.lift;
          const bobbed = (fall) => { const off = Math.hypot(fall.dx, fall.dy), shift = (off > 0.5 ? bob * BOB_SHADOW / off : 0); return off > 0.5 ? { ...fall, dx: fall.dx + fall.dx * shift, dy: fall.dy + fall.dy * shift } : { ...fall, dy: fall.dy + bob * BOB_SHADOW }; };
          if (rise) { geom.rx *= 1 + 0.8 * rise; geom.ry *= 1 + 0.8 * rise; geom.alpha *= 1 - 2 * rise; geom.lift += 20 * rise; cast.alpha *= 1 - 2 * rise; cast.lift += 20 * rise; }
          // `art`: the token's drawn art, for a shadow in its own shape (the layer keeps the round one without it).
          if (art) geom.art = art;
          if (lit) {
            // The stronger light's shadow, and the weaker's beside it; the one over creatures below is the stronger's.
            // Its body about as tall as it is wide: a light must be above all of it to cast its shadow.
            const [main, ...others] = aimShadows(token, move, lit, height, false, 0.8 * (Number(token.width) || size) / size);
            const moved = bobbed(main);
            const done = layer.updateShadow(handle, fallen(geom, moved, point)) !== false;
            remember(move, key, refs, second(id, both ? others.map((other) => fallen(geom, bobbed(other), point)) : null) && done);
            cast.x = point.x + moved.dx; cast.y = point.y + moved.dy; cast.alpha *= main.alpha; cast.lift += 4 * main.soft;
          } else { remember(move, key, refs, layer.updateShadow(handle, geom) !== false); second(id, null); }
          move.lastCast = { id, geom: art ? { ...cast, art } : cast, elevation: Number(token.elevation) || 0 };
          flierShadows.push(move.lastCast);
          }
          }
          // Off the ground: no marks. Keep the chosen winged/wingless sound; stationary hovering stays silent.
          if (kind !== null) for (const at of tracker.step(id, point)) { const feet = feetOf(token, at); sound(floorOf(feet, token), feet, token, kind); }
          move.rest = !move.moving && !token.skip && (!token.visible || token.shadow === false) ? token : null; move.restKey = restKeyOf(token); move.restShade = false; move.restStanding = null; move.restLit = null;
          continue;
        }
        const stands = token.visible && !under ? { id, x: point.x, y: point.y, width: token.width, elevation: Number(token.elevation) || 0, ring: token.ring || false, order: orderOf(token) } : null;
        if (stands) standing.push(stands);
        // Whether it would cast a shadow were "Shadows under every token" on: one that would is looked at every frame
        // while it is (its lights move), one that would not rests until something about it changes.
        const shades = token.visible && token.shadow !== false && !under && !medium.submerged;
        move.rest = null; move.restLit = null;
        // Standing on the ground: its shadows when "Shadows under every token" is on. Under the water or the earth it casts
        // none: nothing of it stands in the light.
        if (groundShadows() && token.visible && token.shadow !== false && !under && !medium.submerged) {
          let handle = shadows.get(id);
          // In its own shape, from its feet away from the light or the sun (its body about half its width tall).
          const art = shadowShapes() ? token.art : null, both = lightShadows();
          const lit = typeof token.light === 'function' ? token.light() : null;
          // Lying on the floor (prone): its shadow is cast from barely above it, short and close.
          const lying = (typeof token.lying === 'function' ? token.lying() : token.statuses?.has?.('prone')) === true;
          // A token can carry a second body standing on the ground beside it: a wagon's team in the shafts is a picture
          // of its own, out in front of the token, and it throws its own shadow rather than sharing the wagon's.
          // (Roi: "horse missing shadow".) `shadowAlso`: one { art, dx, dy, width } in pixels from the token's middle,
          // or a list of them — a sled's pack is two to four wolves, and each stands on its own ground (Roi: "only 1
          // wolf has shadows").
          const alsoRaw = typeof token.shadowAlso === 'function' ? token.shadowAlso() : null;
          const alsoList = (Array.isArray(alsoRaw) ? alsoRaw : [alsoRaw]).filter((a) => a?.art);
          move.alsoCount = alsoList.length;
          const key = `${point.x}|${point.y}|${token.width}|${size}|${both}|${lying}|${token.deck ?? ''}|${alsoList.length}`;
          const refs = [lit, sun(), art, ...alsoList.map((a) => a.art?.texture ?? null)];
          if (!handle || !(unchanged(move, key, refs) || flickerHeld(move, key, refs, time))) {
          if (!handle) shadows.set(id, handle = layer.addShadow());
          // The ground it covers, for the shadow: its token's, or the picture's own where it wears one bigger than its
          // token (a wagon's bed is its token; the shafts and the team reach past it).
          const shadowWide = Number.isFinite(token.shadowWidth) ? token.shadowWidth : token.width;
          const geom = shadowGeometry({ x: point.x, y: point.y, width: shadowWide, distance: distance() || 5, grid: size, grounded: true });
          // (Standing on a bridge (token.deck: its deck's elevation), its shadow lies on the deck, drawn there over the planks, not
          // on the ground under them. Roi: "shouldnt shadows be affected from elevation?")
          if (Number.isFinite(token.deck)) geom.deck = token.deck;
          let main = null;
          if (lit) {
            // How tall it stands, in squares, which is how far its shadow reaches. A creature's is taken from its token
            // — about four fifths of its width — but a token wearing a picture of its own says so itself (`shadowBody`):
            // a wagon is a low thing on a two-square token, and taking it for a creature that size threw a shadow half
            // the yard long. (Roi: "something about the shadow doesnt make sense".)
            const body = Number.isFinite(token.shadowBody) ? Math.max(0, token.shadowBody)
              : (lying ? LYING_BODY : 0.8) * (Number(token.width) || size) / size;
            const [first, ...others] = aimShadows(token, move, lit, body, true);
            main = first;
            // The shadows its lights cast, and the rim below: no big round one under it (on a token's disc it read as
            // a coin's drop shadow).
            // How long the shadow is drawn out is measured against how wide the thing is (fallen: stretch), so a token
            // wearing a picture bigger than itself is measured by the picture. Measured by the token instead, a wagon's
            // shadow came out half as long again as it should and reached across the road. (Roi: "wagon shadow still
            // broken completely" — a torch beside it threw it, which is right; its length was not.)
            Object.assign(geom, { width: Number(token.shadowWidth) || Number(token.width) || size, lift: 0, flat: 1,
              ...(Number(token.shadowCore) > 0 ? { core: Number(token.shadowCore) } : {}), ...(art ? { art } : {}) });
            // (Up on a bridge or a raised top (token.stand: its outline), kept to it: past its edge the shadow would fall far below.)
            const laid = [main, ...(both ? others : [])].map((fall) => fallen(geom, fall, point, true)).map((g) => (token.stand?.length >= 6 && !g.clip ? { ...g, clip: token.stand } : g));
            const done = layer.updateShadow(handle, laid[0]) !== false;
            // Each second body's own shadow, from where it stands and in its own shape, laid by the same light.
            // Thrown by the light where that body stands, which is not the same direction as from the token when the
            // light is close: a torch beside a wagon lies another way from the horse out in front of it. Each keeps
            // its own easing state, so no two of them drag each other round.
            const alsoGeoms = [];
            move.alsoFalls ??= [];
            alsoList.forEach((also, i) => {
              const alsoAt = { x: point.x + (Number(also.dx) || 0), y: point.y + (Number(also.dy) || 0) };
              let alsoFall = main;
              if (typeof also.light === 'function') {
                const theirs = also.light();
                if (theirs) [alsoFall] = aimShadows(token, (move.alsoFalls[i] ??= {}), theirs, body, true);
              }
              alsoGeoms.push(fallen({
                ...shadowGeometry({ x: alsoAt.x, y: alsoAt.y, width: Number(also.width) || size, distance: distance() || 5, grid: size, grounded: true }),
                width: Number(also.width) || size, lift: 0, flat: 1, art: also.art,
                ...(Number(also.core) > 0 ? { core: Number(also.core) } : {}),
                ...(Number.isFinite(token.deck) ? { deck: token.deck } : {}),
              }, alsoFall, alsoAt, true));
            });
            remember(move, key, refs, second(id, [...(both ? laid.slice(1) : []), ...alsoGeoms]) && done);
            // A big creature's shadows fall over the smaller ones behind it, each light's (with "Flier shadows fall on
            // creatures").
            move.lastGround = (Number(token.width) || 0) >= 2 * size
              ? laid.filter((g) => g.alpha > 0.01).map((g, i) => ({ id: `${id}|${i}`, owner: id, geom: g, width: Number(token.width) || size, elevation: Number(token.elevation) || 0 }))
              : null;
          } else { remember(move, key, refs, layer.updateShadow(handle, geom) !== false); second(id, null); move.lastGround = null; }
          rim(id, { ...rimGeometry({ x: point.x, y: point.y, width: Number(token.width) || size, art, ring: token.ring || false, away: main }), ...(Number.isFinite(token.deck) ? { deck: token.deck } : {}) });
          }
          if (move.lastGround) {
            const caster = { x: point.x, y: point.y, width: Number(token.width) || size, elevation: Number(token.elevation) || 0, order: orderOf(token) };
            groundCasts.push(...move.lastGround.map((f) => ({ ...f, caster })));
          }
        } else dropShadow(id);
        for (const at of tracker.step(id, point)) emit(token, at, time, size, rate, kind, move);
        if (!move.moving && !token.skip && (!shades || !groundShadows())) { move.rest = token; move.restKey = restKeyOf(token); move.restShade = shades; move.restStanding = stands; move.restLit = null; }
        // Still, its ground shadow drawn and settled (no easing, no flicker, no second body beside it whose picture may
        // change, not swimming): it rests until the lighting, the sun or a shadow setting changes (restLitSame).
        else if (typeof lightAge === 'function' && !move.moving && !token.skip && shades && groundShadows() && !medium.swimming
          && move.shadowDone === true && move.flickerOnly !== true && !(move.alsoCount > 0) && shadows.has(id)) {
          move.rest = token; move.restKey = restKeyOf(token); move.restShade = shades; move.restStanding = stands; move.restLit = restLitNow();
        }
      } catch (error) {
        if (id !== undefined) { tracker.forget(id); dropShadow(id); moves.delete(id); }
        // One creature's trouble is not the scene's, so this is swallowed — but swallowed in silence it reads as
        // "the shadows stopped working" with nothing to go on. (A one-line slip in what the light is read from did
        // exactly that, for every token at once, and nothing said a word.) Said once, not once a frame.
        if (!said.has(String(error?.message ?? error))) {
          said.add(String(error?.message ?? error));
          try { console.warn('Animater | a creature\'s movement feel stopped at an error; its shadow and marks are off until this is fixed', error); } catch { /* no console */ }
        }
      }
    }
    // "Flier shadows fall on creatures": each flier's shadow also darkens the art of the creatures below it.
    const over = typeof layer.addOverShadow === 'function' && shadowsOverTokens();
    const covering = new Set();
    if (over) for (const f of flierShadows) {
      const covers = shadowCovers(f.geom, standing.filter((t) => t.id !== f.id && t.elevation < f.elevation));
      if (!covers.length) continue;
      covering.add(f.id);
      let handle = overs.get(f.id);
      if (!handle) overs.set(f.id, handle = layer.addOverShadow());
      layer.updateOverShadow(handle, f.geom, covers);
    }
    // A big creature standing between a light and smaller creatures puts them in its shade.
    if (over) for (const f of groundCasts) {
      const covers = shadowCovers(f.geom, standing.filter((t) => t.id !== f.owner && (Number(t.width) || 0) < f.width && t.elevation <= f.elevation && !drawnOver(f.caster, t)));
      if (!covers.length) continue;
      covering.add(f.id);
      let handle = overs.get(f.id);
      if (!handle) overs.set(f.id, handle = layer.addOverShadow());
      layer.updateOverShadow(handle, f.geom, covers);
    }
    for (const id of [...overs.keys()]) if (!covering.has(id)) dropOver(id);
    for (const id of known) if (!seen.has(id)) { tracker.forget(id); dropShadow(id); moves.delete(id); trails?.forget?.(id); }
    layOwner = null;
    known = seen;
    // Prints filling in (fresh snow on snow prints, rain on mud): they age `fills(floor)` times as fast, once a frame.
    const filling = new Map(), step = Math.max(0, Math.min(250, time - (lastFill ?? time)));
    lastFill = time;
    // (A Set walked while the one in hand is deleted from it is walked safely: no copy of it a frame.)
    for (const particle of particles) {
      let state = null;
      if (step > 0 && particle.floor && prints.has(particle)) {
        if (!filling.has(particle.floor)) { const f = Number(fills(particle.floor)); filling.set(particle.floor, Number.isFinite(f) && f > 1 ? f : 1); }
        particle.born -= (filling.get(particle.floor) - 1) * step;
      }
      if (particle.nativeLife !== null) {
        const life = (particle.trailKind ? trailLife(particle.trailKind) : footprintLife(particle.floor)) || particle.nativeLife;
        if (particle.spec.life !== life) particle.spec = { ...particle.spec, life, motionLife:particle.nativeLife };
      }
      const hidden = !!(particle.owner && unseen.has(particle.owner)), age = time - particle.born;
      // A print lying still before it starts to fade looks the same every frame: drawn once, then left until it fades.
      if (particle.still === particle.spec && particle.hidden === hidden && lyingStill(particle.spec, age)) continue;
      try { state = particleState(particle.spec, age); } catch { /* drop it */ }
      try {
        if (state && hidden) state = { ...state, alpha: 0 };
        if (state) layer.updateParticle(particle.handle, state);
        else drop(particle);
        particle.still = state && lyingStill(particle.spec, age) ? particle.spec : null; particle.hidden = hidden;
      } catch { particles.delete(particle); prints.delete(particle); }
    }
  };
  // How many marks a creature has on the floor, and how many this view shows now (a live check reads this).
  const marksOf = (id) => {
    let laid = 0;
    for (const particle of particles) if (particle.owner === id) laid++;
    return { laid, shown: lastUnseen.has(id) ? 0 : laid, total: laidTotals.get(id) ?? 0 };
  };
  return { tick, clear, marksOf, showHoles, previewStep: (floor, at, token, kind) => footstep?.(floor, at, token, kind), get size() { return particles.size; }, get prints() { return prints.size; } };
}
