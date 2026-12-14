// Sunlight past overhead tiles: trees cast dappled shade on the ground away from the sun (or moon), broken by sun
// flecks that drift and wink as the leaves move; roofs cast a building's solid shadow outside and let light in only
// through their holes. Which tiles do what and where their shade falls is pure; the light is drawn by one shader over
// the map (createCanopyLight).
import { sunReach } from './sun.mjs';
import { destroyBakeStage } from './bake-stage.mjs';
import { PATTERN_SIZE, TILE_SQUARES, TREE_DARK, isOneTree } from './tree-kinds.mjs';

// Words in a tile's file name that say it is a tree (the big asset packs name their trees so).
const TREE = /(?:^|[^a-z])(trees?|canop(?:y|ies)|foliage|leaf|leaves|bush(?:es)?|shrubs?|oak|pine|palm|willow|birch|maple|elm|ash_?tree|cedar|cypress|spruce|fir|redwood|sequoia|baobab|mangrove|forest|woods|jungle|grove|orchard|hedge|ivy|vines?)(?=$|[^a-z])/i;
// An Auto tile that is this opaque inside its outline reads as a roof, whatever its name.
const OPAQUE = 0.95;
// Words that say a tile is a building's top (a roof, a tent, a tower), for its shadow.
const BUILDING = /(?:^|[^a-z])(roofs?|rooftops?|house|houses|home|building|hut|cabin|cottage|shack|barn|shed|stable|mill|tower|keep|castle|fort|temple|church|chapel|shrine|tavern|inn|shop|store|smithy|forge|hall|manor|mansion|tent|pavilion|awning|gazebo|bridge|outhouse|warehouse|granary|lighthouse|ceiling)(?=$|[^a-z])/i;
// An Auto tile drawn this solid (a roof seen from above), unnamed, still casts a building's shadow.
const ROOF_SOLID = 0.85;

const nameOf = (src) => decodeURIComponent(String(src ?? '').split(/[?#]/)[0].split('/').pop() ?? '').replace(/\.[a-z0-9]+$/i, '');

/**
 * How much of a tile's picture is solid (0–1), from its alpha read small (`pixels`: RGBA bytes), counting only inside
 * its drawn outline (rows and columns with anything in them); null when unreadable.
 */
export function solidShare(pixels, size = 32) {
  if (!pixels?.length) return null;
  let minX = size, minY = size, maxX = -1, maxY = -1;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (pixels[(y * size + x) * 4 + 3] > 24) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
  if (maxX < 0) return 0;
  let solid = 0, all = 0;
  for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) { all++; if (pixels[(y * size + x) * 4 + 3] > 200) solid++; }
  return all ? solid / all : null;
}

/**
 * How full a picture's leaves are (0–1), read small (`pixels`: RGBA bytes): of what is drawn at all, how much is solid.
 * Read this small a crown's own gaps blur to half see-through, while open ground between bushes on one tile stays clear
 * and is left out, so a stand of thick bushes is not taken for a thin crown. Null for an empty picture.
 */
export function leafShare(pixels) {
  if (!pixels?.length) return null;
  let drawn = 0, solid = 0;
  for (let i = 3; i < pixels.length; i += 4) { const a = pixels[i]; if (a > 24) { drawn++; if (a > 200) solid++; } }
  return drawn ? solid / drawn : null;
}

export const SUNLIGHT_KINDS = Object.freeze(['tree', 'roof', 'none']);
/**
 * What an overhead tile does with the sun: 'tree' (its leaves let light through: dappled shade), 'roof' (a building's
 * top: a solid shadow outside, light only through its holes), or null (nothing: a fog or bird tile). Its own choice
 * (Tile configuration → Animater → Sunlight) decides. Auto: a tile above the floor named as a tree is one, unless its
 * picture is a solid block (then a roof); one that keeps out the light or the weather (`restricts`: Foundry's own mark
 * of a roof), named as a building, or drawn solid, is a roof. Its shape alone never makes a tree: a broken roof is
 * ragged too.
 */
export function tileSunlight({ src, choice, overhead = false, solid = null, restricts = false } = {}) {
  if (SUNLIGHT_KINDS.includes(choice)) return choice === 'none' ? null : choice;
  if (!overhead) return null;
  const name = nameOf(src), block = Number.isFinite(solid) && solid >= OPAQUE;
  if (TREE.test(name)) return block ? 'roof' : 'tree';
  return restricts || BUILDING.test(name) || (Number.isFinite(solid) && solid >= ROOF_SOLID) ? 'roof' : null;
}

// How thick a tree's leaves are (0–1 of its picture's shade): its own choice (Tile configuration → Animater → Leaves),
// else by what it is called, else by how many gaps its crowns have (`leafy`: leafShare's; else `solid`, solidShare's,
// which also counts the open ground round them). Sparse leaves cast a lighter shade, full of flecks; dense ones a deep
// shade with few.
export const LEAVES = Object.freeze({ sparse: 0.55, medium: 0.8, dense: 1 });
const SPARSE = /(?:^|[^a-z])(birch|willow|palm|olive|aspen|acacia|jacaranda|dead|bare|leafless|autumn)(?=$|[^a-z])/i;
const DENSE = /(?:^|[^a-z])(oak|pine|spruce|fir|cedar|yew|jungle|redwood|sequoia|cypress|hedge|evergreen|banyan|mangrove)(?=$|[^a-z])/i;
export function tileLeaves({ src, own = null, solid = null, leafy = null } = {}) {
  if (LEAVES[own]) return LEAVES[own];
  const name = nameOf(src);
  if (SPARSE.test(name)) return LEAVES.sparse;
  if (DENSE.test(name)) return LEAVES.dense;
  // A crown with many gaps is a thin one; a full one a thick one.
  if (Number.isFinite(leafy)) return leafy < 0.55 ? LEAVES.sparse : leafy > 0.8 ? LEAVES.dense : LEAVES.medium;
  if (Number.isFinite(solid)) return solid < 0.6 ? LEAVES.sparse : solid > 0.85 ? LEAVES.dense : LEAVES.medium;
  return LEAVES.medium;
}

// A tree's usual height by what it is called, in feet: a tall one, a bush or hedge, else a tree's.
const TALL = /(?:^|[^a-z])(oak|pine|redwood|sequoia|cedar|spruce|fir|cypress|baobab|willow|elm|maple|ash_?tree)(?=$|[^a-z])/i;
const LOW = /(?:^|[^a-z])(bush(?:es)?|shrubs?|hedge|ivy|vines?|leaf|leaves|foliage)(?=$|[^a-z])/i;
const TREE_FEET = { tall: 30, low: 6, usual: 25 };
/**
 * How tall an overhead tile stands for its shade, in squares: its own Height (Tile configuration → Animater, in the
 * scene's units; `own`), else a roof's level (a building as tall as its storey: `level` { bottom, top } in the same
 * units), else a tree's by its name. `per`: the scene's units in a square; `foot`: a foot in squares.
 */
export function tileHeight({ kind, src, own = null, level = null, per = 5, foot = 0.2 } = {}) {
  const units = Number(own);
  if (own !== null && own !== '' && Number.isFinite(units) && units > 0) return units / (Number(per) || 5);
  if (kind === 'roof') {
    const storey = (Number(level?.top) || 0) - (Number(level?.bottom) || 0);
    return storey > 0 && Number.isFinite(storey) ? storey / (Number(per) || 5) : 20 * foot;
  }
  const name = nameOf(src);
  return (TALL.test(name) ? TREE_FEET.tall : LOW.test(name) ? TREE_FEET.low : TREE_FEET.usual) * foot;
}

/**
 * Where the canopy's shade falls and how it looks, from the sun (sun.mjs: { angle toward it in degrees, height in
 * degrees, strength, moon }). `height`: the canopy's height above the floor in squares. Null when there is no light to
 * cast it. `shift`: the shade's offset in pixels away from the light; `dir` that way as a unit vector; `stretch`: how
 * long the flecks are drawn along it (round under a high sun, long at dusk).
 */
import { CLOUD_DECK } from './cloud-deck.mjs';
// How much direct sun gets through the sky (pure): all of it under broken cloud, none once it has closed over, so the leaves' flecks and the light through a roof go. `clouds` 0-1.
export const directSun = (clouds = 0) => { const k = Math.max(0, Math.min(1, ((Number(clouds) || 0) - 0.5) / 0.3)); return 1 - k * k * (3 - 2 * k); };
export function canopyFall(sun, { height = 3, grid = 100, darkness = 0 } = {}) {
  if (!sun) return null;
  const light = (sun.moon ? 1 : Math.max(0, 1 - (Number(darkness) || 0) * 1.2)) * Math.max(0, Math.min(1, Number(sun.strength) || 0));
  if (!(light > 0.02)) return null;
  const away = ((Number(sun.angle) || 0) + 180) * Math.PI / 180, dir = [Math.cos(away), Math.sin(away)];
  const reach = Math.min(6 * grid, sunReach(Math.max(0.5, Number(height) || 0) * grid, sun.height));
  const up = Math.max(3, Math.min(89, Number(sun.height) || 0)) * Math.PI / 180;
  return { shift: [dir[0] * reach, dir[1] * reach], dir, stretch: Math.min(3, 1 / Math.sin(up)), light };
}


const VERT = `
precision highp float;
attribute vec2 aVertexPosition; attribute vec2 aUvs;
uniform mat3 translationMatrix, projectionMatrix;
varying vec2 vUv;
void main(){ vUv = aUvs; gl_Position = vec4((projectionMatrix * translationMatrix * vec3(aVertexPosition, 1.0)).xy, 0.0, 1.0); }`;
// One pass draws the shade (uMode 0, over the map), one the light (uMode 1, added): the trees' flecks and the sun through
// holes in roofs. Masks, each baked soft over the scene: the trees' leaves and the roofs where their shade falls (each
// tile moved away from the sun by its own height), the roofs where they stand and the ground each covers (its whole
// tile), and indoors (the regions that keep the weather out).
const FRAG = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uTrees, uTreesAt, uKinds, uRoofCast, uRoofs, uRoofArea, uIndoor, uWater;
uniform vec2 uSize, uShift, uRoofShift, uDir, uWindDir;
uniform float uWetMultiply, uTime, uWind, uStrength, uStretch, uGrid, uMode, uHasTrees, uHasRoofs, uRoofShade, uLeafRate, uDirect, uCloudClock, uCloudRun, uCloudWind, uCloudsOn;
uniform vec2 uCloudShift, uCloudDir;
uniform vec4 uDeck;
uniform vec3 uColor, uShade, uLeafA, uLeafB;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec2 hash2(vec2 p){ return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
${CLOUD_DECK}
float at(sampler2D map, vec2 px){ vec2 uv = px / uSize; return (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) ? 0.0 : texture2D(map, uv).a; }
float fbm3(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 3; i++) { v += a * noise(p); p = p * 2.03 + vec2(17.1, 9.2); a *= 0.5; } return v / 0.875; }
// Two painted steps of light where a field n passes th: a half-lit rim, then a lit core past th + rise.
float twoSteps(float n, float th, float rise){ const float e = 0.012; return 0.5 * smoothstep(th - e, th + e, n) + 0.5 * smoothstep(th + rise - e, th + rise + e, n); }
// The sun through the gaps in the leaves (no round spots), each kind of tree its own way (kind as the kind map has it:
// 1 broadleaf, 2 pine, 3 palm, 4 birch, 5 bare, 6 willow, 7 spruce, 8 blossom; 0 none, taken as a broadleaf), in two painted steps, more and
// bigger where the crown is thin (cover low), stretched along the light when the sun is low. The crown sways them a
// little and they slowly open and close as the leaves move.
float flecks(vec2 src, vec2 px, float t, float cover, float kind){
  vec2 sway = vec2(sin(t * 0.9 + px.y * 0.003), cos(t * 0.7 + px.x * 0.004)) * uGrid * (0.015 + 0.06 * uWind);
  vec2 side = vec2(-uDir.y, uDir.x);
  vec2 q = vec2(dot(src + sway, uDir) / uStretch, dot(src + sway, side)) / uGrid;
  float open = 1.0 - smoothstep(0.3, 0.95, cover), lit = mix(0.55, 1.0, open);
  vec2 w = q * 1.15 + 0.55 * vec2(noise(q * 0.9 + vec2(t * 0.11, 3.1)), noise(q * 0.9 + vec2(7.4, -t * 0.09)));
  // A bare tree's and a palm's light is their open ground already, between the branches' or the fronds' shadows.
  if ((kind > 4.5 && kind < 5.5) || (kind > 2.5 && kind < 3.5)) return 0.0;
  // A pine: fine specks between the needles, few of them.
  if (kind > 1.5 && kind < 2.5) return twoSteps(fbm3(w * 4.2 + vec2(t * 0.08, -t * 0.06)), mix(0.71, 0.62, open), 0.05) * lit;
  // A birch: small bright gaps all through its lace of leaves.
  if (kind > 3.5 && kind < 4.5) return twoSteps(fbm3(w * 3.4 + vec2(t * 0.07, -t * 0.05)), mix(0.63, 0.55, open), 0.05) * lit;
  // A spruce: closed, a rare pinprick of sun.
  if (kind > 6.5 && kind < 7.5) return twoSteps(fbm3(w * 5.0 + vec2(t * 0.06, -t * 0.05)), mix(0.78, 0.7, open), 0.04) * lit * 0.8;
  // A blossom tree: many small gaps between its clusters.
  if (kind > 7.5) return twoSteps(fbm3(w * 2.8 + vec2(t * 0.06, -t * 0.05)), mix(0.6, 0.52, open), 0.06) * lit;
  // A willow: a few small gaps between its strands (which its shade draws), shifting more in the wind.
  if (kind > 5.5) return twoSteps(fbm3(w * 2.6 + sway / uGrid * 1.5 + vec2(t * 0.09, -t * 0.07)), mix(0.74, 0.66, open), 0.05) * lit * 0.8;
  // A broadleaf: ragged patches of every size between its clumps.
  return twoSteps(fbm3(w * 1.6 + vec2(t * 0.05, -t * 0.04)), mix(0.66, 0.5, open), 0.07) * lit;
}
// Leaves falling from the crowns: each leaves its tree now and then, drifts out on the wind turning over, and settles.
vec4 fallingLeaves(vec2 px){
  float cell = uGrid * 0.9, life = 6.0;
  vec2 c0 = floor(px / cell);
  vec4 leaf = vec4(0.0);
  for (int i = -2; i <= 2; i++) for (int j = -2; j <= 2; j++) {
    vec2 c = c0 + vec2(float(i), float(j));
    float h = hash(c + 2.7);
    if (h > uLeafRate) continue;
    vec2 home = (c + 0.5 + (hash2(c) - 0.5) * 0.8) * cell;
    if (at(uTreesAt, home) < 0.25) continue;
    float age = fract(uTime / life + h * 7.0);
    vec2 pos = home + uWindDir * age * uGrid * (0.4 + 1.2 * uWind) + vec2(sin(age * 9.0 + h * 20.0), cos(age * 7.0 + h * 13.0)) * uGrid * 0.15 * (1.0 - age * 0.5);
    float turn = age * 8.0 + h * 6.0;
    vec2 d = px - pos; d = vec2(cos(turn) * d.x + sin(turn) * d.y, -sin(turn) * d.x + cos(turn) * d.y);
    float shape = 1.0 - smoothstep(0.7, 1.0, length(vec2(d.x / (uGrid * 0.09), d.y / (uGrid * 0.042))));
    float a = shape * smoothstep(0.0, 0.08, age) * (1.0 - smoothstep(0.75, 1.0, age)) * 0.9;
    // A blossom tree drops petals: pink and white, smaller and rounder than a leaf. (Its kind where its crown's shade lands.)
    float petal = step(7.5, floor(texture2D(uKinds, clamp((home + uShift) / uSize, 0.0, 1.0)).r * 16.0 + 0.5));
    a *= mix(1.0, 1.0 - smoothstep(0.55, 0.75, length(vec2(d.x / (uGrid * 0.05), d.y / (uGrid * 0.035)))), petal);
    vec3 tone = mix(mix(uLeafA, uLeafB, hash(c + 9.1)), mix(vec3(0.93, 0.66, 0.74), vec3(0.98, 0.92, 0.92), hash(c + 9.1)), petal);
    // Catching the light as it turns over.
    if (a > leaf.a) leaf = vec4(tone * (0.95 + 0.3 * cos(turn)), a);
  }
  return leaf;
}
void main(){
  vec2 px = vUv * uSize;
  if (uMode > 1.5 && uMode < 2.5) { vec4 leaf = fallingLeaves(px); gl_FragColor = vec4(leaf.rgb * leaf.a, leaf.a); return; }
  float t = uTime * (0.25 + 1.6 * uWind);
  // Trees: the leaves' shade on this spot (baked where each tree throws it), with each gap's fleck.
  vec2 src = px - uShift;
  float cover = uHasTrees > 0.5 ? at(uTrees, px) : 0.0, fleck = 0.0;
  if (cover > 0.01 && uDirect > 0.005) {
    // No fleck under a passing cloud: the sky's own pattern says where its shadow lies now.
    float sunHere = uCloudsOn > 0.5 ? 1.0 - deckShade(cloudDeck(px - uCloudShift, uCloudClock, uCloudRun, uCloudDir, uCloudWind, uGrid), uDeck) : 1.0;
    if (sunHere > 0.005) fleck = flecks(src, px, t, cover, floor(texture2D(uKinds, clamp(px / uSize, 0.0, 1.0)).r * 16.0 + 0.5)) * uDirect * sunHere;
  }
  // Roofs: a building's shadow on the open ground beside it; inside, light where the roof above toward the sun has a hole.
  float shadow = 0.0, hole = 0.0;
  if (uHasRoofs > 0.5) {
    vec2 above = px - uRoofShift;
    float inside = at(uIndoor, px), roof = at(uRoofs, above);
    shadow = at(uRoofCast, px) * (1.0 - inside);
    hole = inside * at(uIndoor, above) * at(uRoofArea, px) * at(uRoofArea, above) * (1.0 - smoothstep(0.15, 0.45, roof));
  }
  if (uMode < 0.5 || uMode > 2.5) {
    float a = 1.0 - (1.0 - cover * (1.0 - fleck) * 0.8) * (1.0 - shadow * uRoofShade);
    a *= uStrength;
    // On water the shade darkens what is there (its own pass, multiplied) instead of laying a colour over it: the ripples,
    // streaks and foam keep moving inside it, only dimmer, and the foam stays the brightest thing in it. (Painted over, it
    // flattened the river into a still dark patch. Roi: "the canopy shadow is just not moving with the water".) A little
    // lighter there, as the water still shows the sky, and cooler.
    float wet = uWetMultiply > 0.5 ? at(uWater, px) : 0.0;
    if (uMode < 0.5) { a *= 1.0 - wet; gl_FragColor = vec4(uShade * a, a); }
    else { a *= wet * 0.85; gl_FragColor = vec4(vec3(0.16, 0.22, 0.26) * a, a); }
  } else {
    // A fleck mostly lifts the shade, so the map's own sunlit paint shows through; on top only a little warm glow (white
    // added over the grass greys it). Water has no surface for a fleck to land on: most of it goes through.
    float glow = fleck * cover * 0.14 * (1.0 - 0.85 * at(uWater, px)) * uStrength, a = glow + hole * 0.35 * uDirect * uStrength;
    gl_FragColor = vec4(uColor * (vec3(1.0, 0.88, 0.62) * glow + (a - glow)), a);
  }
}`;

// A tree's kind as the shader reads it (red, in sixteenths of full): 0 none (a broadleaf's light), then each kind.
export const KIND_CODES = Object.freeze({ broadleaf: 1, pine: 2, palm: 3, birch: 4, bare: 5, willow: 6, spruce: 7, blossom: 8 });
const kindTint = (t) => Math.min(255, (KIND_CODES[t.kind] ?? 1) * 16) << 16;

// The masks are baked this small (a soft shade needs no detail), at most this wide.
const RESOLUTION = 0.25, MAX_TEXTURE = 2048;

/**
 * The sunlight past the overhead tiles. build({ trees, roofs, indoors, water, bounds, grid, sun }) bakes the tree and roof
 * tiles' pictures (each { texture, x, y, width, height, rotation, anchorX, anchorY, alpha, up (its height in squares),
 * leaves (a tree's, tileLeaves) }
 * in scene pixels), each tree's and roof's shade moved away from the sun (sun.mjs's) as far as its own height throws it,
 * and the indoor polygons (flat x, y pairs) into soft masks: built again as the sun moves (treeShade false: the trees
 * only drop their leaves, casting no shade). look({ fall, roofFall, color,
 * wind, windAngle, roofShade, leaves }) aims and colours it (canopyFall's for the trees and the roofs at their own
 * heights; a null fall hides the shade; roofShade: how dark a building's shadow is; leaves: ambient-life.mjs leavesOf's,
 * the leaves falling from the trees whatever the light); tick(seconds) moves the leaves. `above()`: where the falling
 * leaves are drawn (by default `root()`, with the shade).
 */
// `pattern(kind, seed, tiled)`: what of a tree's picture to cut away for its kind's shade (tree-kinds.mjs createTreePatterns' get); null: its picture alone.
export function createCanopyLight({ PIXI, root, render, above = root, pattern = null }) {
  let masks = [], meshes = [], own = [], hasTrees = false, clock = 0, sky = null;
  const patternTextures = new Map();
  const patternOf = (t, tiled) => { const picture = pattern?.(t.kind, t.seed, tiled); if (!picture) return null; if (!patternTextures.has(picture)) patternTextures.set(picture, PIXI.Texture.from(picture)); return patternTextures.get(picture); };
  const drop = () => {
    // (The clock outlasts the meshes: baked again as the sun moves, the flecks and the leaves carry on from where they are.)
    if (own[0]) clock = own[0].uTime;
    for (const m of meshes) { try { m.parent?.removeChild(m); m.destroy(); } catch { /* gone with the canvas */ } }
    for (const m of masks) { try { m.destroy(true); } catch { /* gone */ } }
    meshes = []; masks = []; own = [];
  };
  return {
    build({ trees = [], roofs = [], indoors = [], water = [], bounds, grid = 100, sun = null, treeShade = true, raised = [] } = {}) {
      drop();
      if ((!trees.length && !roofs.length) || !bounds) return;
      const k = Math.min(RESOLUTION, MAX_TEXTURE / Math.max(1, bounds.width, bounds.height));
      const w = Math.max(1, Math.ceil(bounds.width * k)), h = Math.max(1, Math.ceil(bounds.height * k));
      // The trees' own shade at twice the detail, so a palm's fronds and a pine's needles survive.
      const kt = Math.min(RESOLUTION * 2, MAX_TEXTURE / Math.max(1, bounds.width, bounds.height)), wt = Math.max(1, Math.ceil(bounds.width * kt)), ht = Math.max(1, Math.ceil(bounds.height * kt));
      const bake = (fill, blur = 3, fine = false) => {
        const stage = new PIXI.Container();
        fill(stage);
        if (blur > 0) stage.filters = [new PIXI.BlurFilter(blur)];
        const texture = PIXI.RenderTexture.create({ width: fine ? wt : w, height: fine ? ht : h });
        try { render(stage, texture); } finally { destroyBakeStage(stage); }
        masks.push(texture);
        return texture;
      };
      // How far a tile's shade lands from it: away from the sun, as far as its height throws it.
      const away = sun ? ((Number(sun.angle) || 0) + 180) * Math.PI / 180 : 0;
      const fall = (t) => { const reach = sun ? Math.min(6 * grid, sunReach(Math.max(0.5, Number(t.up) || 0) * grid, sun.height)) : 0; return [Math.cos(away) * reach, Math.sin(away) * reach]; };
      const sprites = (tiles, solid = false, cast = false, kk = k, kinds = false, tint = null) => (stage) => {
        for (const t of tiles) {
          if (!t?.texture) continue;
          const s = solid ? new PIXI.Sprite(PIXI.Texture.WHITE) : new PIXI.Sprite(t.texture);
          const [dx, dy] = cast ? fall(t) : [0, 0];
          s.anchor.set(t.anchorX ?? 0.5, t.anchorY ?? 0.5);
          s.position.set((t.x + dx - bounds.x) * kk, (t.y + dy - bounds.y) * kk);
          s.width = Math.abs(t.width) * kk; s.height = Math.abs(t.height) * kk;
          s.rotation = t.rotation ?? 0;
          if (tint) s.tint = tint(t);
          // A tree's leaves, as thick as they are (tileLeaves): a sparse crown's shade is lighter, and full of flecks.
          s.alpha = solid ? 1 : (t.alpha ?? 1) * (t.leaves ?? 1);
          // Its kind's shade cut from its own picture (the picture's outline, the kind's clumps, needles or fronds inside it), as
          // dark as that kind is: one tree its own crown, a stand of them a pattern repeating every TILE_SQUARES. Each tree in a
          // layer of its own, so cutting it never cuts its neighbours.
          const one = isOneTree({ width: t.width, height: t.height, grid }), look = kinds ? patternOf(t, !one) : null;
          const Alpha = PIXI.AlphaFilter ?? PIXI.filters?.AlphaFilter;
          if (look && Alpha && PIXI.TilingSprite) {
            const holder = new PIXI.Container(); holder.position.copyFrom(s.position); holder.rotation = s.rotation; holder.filters = [new Alpha(1)];
            s.position.set(0, 0); s.rotation = 0; s.alpha *= (TREE_DARK[t.kind] ?? 0.8) / 0.8;
            const cut = one ? new PIXI.Sprite(look) : new PIXI.TilingSprite(look, s.width, s.height);
            cut.position.set(-(t.anchorX ?? 0.5) * s.width, -(t.anchorY ?? 0.5) * s.height); cut.blendMode = PIXI.BLEND_MODES.ERASE;
            if (one) { cut.width = s.width; cut.height = s.height; } else { const scale = (TILE_SQUARES * grid * kk) / PATTERN_SIZE; cut.tileScale.set(scale, scale); cut.tilePosition.set(((t.seed ?? 0) % 97) * 3, ((t.seed ?? 0) % 89) * 3); }
            holder.addChild(s, cut); stage.addChild(holder);
            continue;
          }
          stage.addChild(s);
        }
      };
      const polygons = (list) => (stage) => {
        const g = new PIXI.Graphics();
        for (const p of list) { const at = (q) => q.map((v, i) => (v - (i % 2 ? bounds.y : bounds.x)) * k); g.beginFill(0xffffff, 1); g.drawPolygon(at(p)); for (const hole of p.holes ?? []) { g.beginHole(); g.drawPolygon(at(hole)); g.endHole(); } g.endFill(); }
        stage.addChild(g);
      };
      const none = () => {};
      // (A roof's shadow never on raised ground as high as the roof or higher (`raised`: [{ areas, up: squares }]): a building no
      // taller than a clifftop shades nothing up there. Roi: "the slope is 40 ft yet the wall shadow is on its top?")
      const roofCast = (stage) => { sprites(roofs, false, true)(stage); const tallest = Math.max(0, ...roofs.map((r) => Number(r.up) || 0)), high = (raised ?? []).filter((p) => (Number(p.up) || 0) >= tallest).flatMap((p) => p.areas ?? []); if (!high.length) return; const cut = new PIXI.Container(); polygons(high)(cut); for (const g of cut.children) g.blendMode = PIXI.BLEND_MODES.ERASE; stage.addChild(...cut.removeChildren()); };
      const uniforms = {
        uTrees: bake(trees.length ? sprites(trees, false, true, kt, true) : none, 1.5, true), uTreesAt: bake(trees.length ? sprites(trees) : none, 1),
        // Which kind of tree each spot of shade is under (its tile where its shade falls, red = its code in eighths), unblurred so a kind never blends into its neighbour.
        uKinds: bake(trees.length ? sprites(trees, true, true, k, false, kindTint) : none, 0), uRoofCast: bake(roofs.length ? roofCast : none, 2),
        uRoofs: bake(roofs.length ? sprites(roofs) : none, 2),
        uRoofArea: bake(roofs.length ? sprites(roofs, true) : none, 1), uIndoor: bake(indoors.length ? polygons(indoors) : none, 1), uWater: bake(water.length ? polygons(water) : none, 1),
        uSize: [bounds.width, bounds.height], uShift: [0, 0], uRoofShift: [0, 0], uDir: [1, 0], uTime: clock, uWind: 0.35, uStrength: 0, uDirect: 1, uCloudClock: 0, uCloudRun: 0, uCloudWind: 0, uCloudsOn: 0, uCloudShift: [0, 0], uCloudDir: [1, 0], uDeck: [0, 0, 0, 1], uStretch: 1,
        uGrid: grid, uRoofShade: 0.45, uMode: 0, uWetMultiply: 1, uHasTrees: treeShade && trees.length ? 1 : 0, uHasRoofs: roofs.length ? 1 : 0, uColor: [1, 0.95, 0.84], uShade: [0.06, 0.09, 0.07],
        uWindDir: [Math.SQRT1_2, Math.SQRT1_2], uLeafRate: 0, uLeafA: [0.44, 0.6, 0.23], uLeafB: [0.56, 0.7, 0.29],
      };
      const geometry = new PIXI.Geometry()
        .addAttribute('aVertexPosition', [bounds.x, bounds.y, bounds.x + bounds.width, bounds.y, bounds.x + bounds.width, bounds.y + bounds.height, bounds.x, bounds.y + bounds.height], 2)
        .addAttribute('aUvs', [0, 0, 1, 0, 1, 1, 0, 1], 2).addIndex([0, 1, 2, 0, 2, 3]);
      // The light draws the same leaves and roofs (each pass its own copy of the uniforms, kept alike) and adds to the map.
      own = [uniforms, { ...uniforms, uMode: 1 }, { ...uniforms, uMode: 2 }, { ...uniforms, uMode: 3 }];
      const shade = new PIXI.Mesh(geometry, PIXI.Shader.from(VERT, FRAG, own[0]));
      const light = new PIXI.Mesh(geometry, PIXI.Shader.from(VERT, FRAG, own[1]));
      const leaves = new PIXI.Mesh(geometry, PIXI.Shader.from(VERT, FRAG, own[2]));
      // The shade on water, multiplied into it (the shader's mode 3).
      const wetShade = new PIXI.Mesh(geometry, PIXI.Shader.from(VERT, FRAG, own[3]));
      wetShade.blendMode = PIXI.BLEND_MODES.MULTIPLY;
      light.blendMode = PIXI.BLEND_MODES.ADD;
      meshes = [shade, light, leaves, wetShade];
      hasTrees = trees.length > 0;
      // The leaves can lie elsewhere than the shade (`above`; by default with it, under the tree tiles).
      for (const m of meshes) { m.eventMode = 'none'; m.visible = false; (m === leaves ? above : root)().addChild(m); }
      // (The clouds as last told, or the new meshes would show the trees cloudless until the sky is next looked at.)
      this.clouds(sky);
    },
    // The sky's clouds now ({ deck, shift, angle, wind, clouds }, null none), and the clock they run by.
    clouds(now = null) { sky = now; for (const u of own) Object.assign(u, sky ? { uCloudsOn: sky.clouds > 0.05 ? 1 : 0, uDeck: sky.deck, uCloudShift: [sky.shift.x, sky.shift.y], uCloudDir: [Math.cos(sky.angle), Math.sin(sky.angle)], uCloudWind: sky.wind } : { uCloudsOn: 0 }); },
    cloudClock(seconds, run = 0) { for (const u of own) { u.uCloudClock = seconds; u.uCloudRun = run; } },
    look({ fall = null, roofFall = null, color = [1, 0.95, 0.84], wind = 0.35, windAngle = Math.PI / 4, roofShade = 0.45, leaves = null, direct = 1 } = {}) {
      if (!own.length) return;
      const rgb = (c) => [((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255];
      const rate = hasTrees && leaves?.rate > 0.01 && leaves.colors?.length ? leaves.rate : 0;
      for (const u of own) Object.assign(u, { uWind: wind, uWindDir: [Math.cos(windAngle), Math.sin(windAngle)], uLeafRate: rate * 0.6,
        ...(rate ? { uLeafA: rgb(leaves.colors[0]), uLeafB: rgb(leaves.colors[leaves.colors.length - 1]) } : {}) });
      meshes[2].visible = rate > 0;
      const on = !!fall;
      meshes[0].visible = meshes[1].visible = meshes[3].visible = on;
      if (!on) return;
      const roof = roofFall ?? fall;
      for (const u of own) Object.assign(u, { uShift: fall.shift, uRoofShift: roof.shift, uDir: fall.dir, uStretch: fall.stretch, uStrength: fall.light, uDirect: direct, uColor: color, uRoofShade: roofShade });
    },
    tick(seconds) { for (const u of own) u.uTime += seconds; },
    clear: drop,
    get shown() { return meshes.some((m) => m.visible); },
    // The trees' shade as baked (alpha: how deep), over the same scene rectangle; null when no tree casts one.
    get treeShade() { return own[0]?.uHasTrees > 0.5 ? own[0].uTrees : null; },
    // Where the trees' crowns stand (not their shade): the ground the fallen leaves lie on.
    get crowns() { return own[0]?.uTreesAt ?? null; },
  };
}

// How far a tree's crown sways in the wind (0 still – 1 a gale), in pixels on the map for a `grid`-pixel square: a
// little even in still air, a good deal in a gale.
export const swayOf = (wind, grid = 100) => (0.01 + 0.05 * Math.min(1, Math.max(0, Number(wind) || 0))) * grid;

// How far a gust of its own (0-1, gusts.mjs) holds a crown over, in pixels on the map: an eighth of a square at its
// strongest, twice what a gale sways it.
const LEAN = 0.12;
export const leanOf = (gust, grid = 100) => LEAN * Math.min(1, Math.max(0, Number(gust) || 0)) * grid;

// High precision: the filter vertex stage declares inputSize and outputFrame so, and a uniform shared by both stages
// must match (a mismatch fails to link and the tree draws as nothing).
const SWAY = `
precision highp float;
varying vec2 vTextureCoord;
uniform sampler2D uSampler;
uniform vec4 inputSize, outputFrame;
uniform vec3 uView;     // the stage's offset (x, y) and scale: screen = map * scale + offset
uniform vec2 uDir, uSeed;
uniform float uTime, uAmp, uGrid, uLean;   // uLean: how far a gust on this tree now holds it over, in map pixels
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }
void main(){
  vec2 screen = vTextureCoord * inputSize.xy + outputFrame.xy, map = (screen - uView.xy) / uView.z;
  vec2 w = map / (uGrid * 2.2) + uSeed;
  // The crown leans with the gusts, each part a little after the next, so it rolls rather than slides.
  float gust = 0.55 + 0.45 * sin(uTime * 0.45 + uSeed.x * 3.0) * sin(uTime * 0.31 + uSeed.y);
  float lean = sin(uTime * 1.3 + w.x * 1.7 + w.y * 1.1) * 0.6 + (noise(w + uTime * 0.35) - 0.5);
  vec2 off = uDir * lean * gust;
  // And the leaves flutter, finer and quicker.
  vec2 f = map / (uGrid * 0.45) + uSeed;
  off += vec2(noise(f + uTime * 1.9) - 0.5, noise(f - uTime * 2.1 + 7.3) - 0.5) * 0.35;
  // Under a gust of its own it is also held over the way that blows, shaking, until the gust has passed.
  vec2 held = uDir * uLean * (1.0 + 0.3 * sin(uTime * 7.0 + w.x * 2.3));
  gl_FragColor = texture2D(uSampler, vTextureCoord + (off * uAmp - held) * uView.z * inputSize.zw);
}`;

// The trees swaying in the wind: a light ripple of each tree tile's own picture (its mesh), leaning the way the wind
// blows and fluttering, each tree out of step with the others. attach(meshes) puts it on the tree tiles (any others
// lose it), set({ wind, angle, view }) follows the wind and the camera, tick(seconds) moves it, clear() takes it off.
export function createTreeSway({ PIXI, grid = () => 100 }) {
  const on = new Map();
  const off = (mesh) => {
    const filter = on.get(mesh);
    on.delete(mesh);
    try { if (mesh && !mesh.destroyed && mesh.filters) mesh.filters = mesh.filters.filter((f) => f !== filter); } catch { /* gone with the canvas */ }
    try { filter?.destroy?.(); } catch { /* gone */ }
  };
  return {
    attach(meshes = []) {
      const want = new Set(meshes.filter((m) => m && !m.destroyed));
      for (const mesh of [...on.keys()]) if (!want.has(mesh)) off(mesh);
      let n = 0;
      for (const mesh of want) {
        n++;
        if (on.has(mesh)) continue;
        const filter = new PIXI.Filter(undefined, SWAY, { uView: [0, 0, 1], uDir: [1, 0], uSeed: [n * 3.17, n * 1.93], uTime: n * 4.1, uAmp: 0, uGrid: grid(), uLean: 0 });
        // (Room for the sway and for a gust's lean on top of it.)
        filter.padding = (0.08 + LEAN) * grid();
        mesh.filters = [...(mesh.filters ?? []), filter];
        on.set(mesh, filter);
      }
    },
    // `gustAt(mesh)`: the wind where that tree stands, { wind, angle, gust }, while a gust blows somewhere (gusts.mjs);
    // without it every tree has the scene's.
    set({ wind = 0, angle = 0, view = null, gustAt = null } = {}) {
      if (!view) return;
      for (const [mesh, filter] of on) {
        const own = gustAt ? gustAt(mesh) : null, w = own?.wind ?? wind, a = own?.angle ?? angle;
        Object.assign(filter.uniforms, { uAmp: swayOf(w, grid()), uDir: [Math.cos(a), Math.sin(a)], uView: [view.x, view.y, view.scale], uGrid: grid(), uLean: leanOf(own?.gust ?? 0, grid()) });
      }
    },
    tick(seconds) { for (const filter of on.values()) filter.uniforms.uTime += seconds; },
    clear() { for (const mesh of [...on.keys()]) off(mesh); },
    get swaying() { return on.size; },
  };
}

// What it draws with, for warming ahead of the first frame (scene-shaders.mjs).
export const CANOPY_SHADER_SOURCES = Object.freeze([[VERT, FRAG]]);
