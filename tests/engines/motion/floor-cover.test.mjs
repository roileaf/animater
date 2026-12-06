import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { FLOOR_COVER, COVER_WAYS, coverPieces, restingCover, stepCover, coverMoving, floorColourOf, colourGap, PART_SPRING, coverWeather, coverAmountOf, coverSway, COVER_BURIED, coverTint, coverColour, FLOOR_TONES, COVER_TINT, COVER_QUIET } from '../../../scripts/engines/motion/floor-cover.mjs';
import { paintKitPiece } from '../../../scripts/engines/motion/decor-kit.mjs';
import { DECOR_IDS } from '../../../scripts/engines/motion/decor-paint.mjs';
import { FLOORS } from '../../../scripts/engines/motion/movement-feel.mjs';
import { MAP_SORT } from '../../../scripts/engines/motion/floor-slot.mjs';
const read = (p) => readFileSync(new URL(`../../../${p}`, import.meta.url), 'utf8');

const box = { x: 0, y: 0, w: 1000, h: 1000 };

test('every floor has its own cover, made of kinds the decor kit paints', () => {
  for (const floor of FLOORS) {
    const cover = FLOOR_COVER[floor];
    assert.ok(cover, floor);
    assert.ok(cover.perSquare > 0 && cover.slide > 0, floor);
    for (const [kind, share, way] of cover.fill) {
      assert.ok(DECOR_IDS.includes(kind), `${floor}: ${kind}`);
      assert.ok(share > 0 && COVER_WAYS.includes(way), `${floor}: ${kind}`);
    }
  }
});

test('the meadow extras are decor kinds of their own, and fill a grass floor', () => {
  const kinds = FLOOR_COVER.grass.fill.map(([k]) => k);
  for (const k of ['plumes', 'buttercups', 'forgetMeNots', 'poppies', 'meadowSpecks', 'twigs']) { assert.ok(DECOR_IDS.includes(k), k); assert.ok(kinds.includes(k), k); }
});

test('the same region lays the same pieces on every screen', () => {
  const a = coverPieces({ floor: 'grass', bounds: box, seed: 42 }), b = coverPieces({ floor: 'grass', bounds: box, seed: 42 });
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, coverPieces({ floor: 'grass', bounds: box, seed: 43 }));
});

test('pieces lie only inside the floor, and the amount scales them', () => {
  const inside = (x) => x < 500;
  const pieces = coverPieces({ floor: 'grass', bounds: box, inside, seed: 1 });
  assert.ok(pieces.length > 0 && pieces.every((p) => p.x < 500));
  assert.ok(coverPieces({ floor: 'grass', bounds: box, seed: 1, amount: 0.5 }).length < coverPieces({ floor: 'grass', bounds: box, seed: 1 }).length);
  assert.deepEqual(coverPieces({ floor: 'grass', bounds: box, amount: 0 }), []);
  assert.deepEqual(coverPieces({ floor: 'nowhere', bounds: box }), []);
});

test('read from the map, a dark teal river in a dark olive meadow stays bare', () => {
  // Left half meadow, right half river, both dark: close in plain RGB, apart in hue.
  const meadow = [50, 54, 20], river = [28, 49, 33], sample = (x) => (x < 500 ? meadow : river);
  const colour = floorColourOf({ bounds: box, sample, step: 50, inside: (x) => x < 700 });
  assert.deepEqual(colour, meadow);
  assert.ok(colourGap([47, 44, 20], meadow) <= 1, 'the meadow a little lighter or darker still counts');
  assert.ok(colourGap(river, meadow) > 1, 'the river does not');
  const pieces = coverPieces({ floor: 'grass', bounds: box, sample, colour, seed: 3 });
  assert.ok(pieces.length > 0 && pieces.every((p) => p.x < 500));
});

test('a plant leans away from a creature walking through and springs back after it, overshooting', () => {
  const plant = restingCover({ x: 500, y: 500, kind: 'grass', way: 'part', look: {}, size: 0.5, turn: 0, seed: 1 });
  const pieces = [plant];
  // A creature just to its left: it leans right.
  for (let i = 0; i < 20; i++) stepCover(pieces, [{ x: 470, y: 500, r: 50, vx: 0, vy: 0 }], { dt: 1 / 60 });
  assert.ok(plant.bx > 0.1, 'leans away');
  assert.ok(Math.hypot(plant.bx, plant.by) <= PART_SPRING.lean * 1.3);
  // Gone: it swings back past upright, then settles.
  let least = Infinity;
  for (let i = 0; i < 180; i++) { stepCover(pieces, [], { dt: 1 / 60 }); least = Math.min(least, plant.bx); }
  assert.ok(least < 0, 'overshoots');
  assert.ok(Math.abs(plant.bx) < 0.01, 'settles');
  assert.equal(plant.ox, 0, 'its root never moves');
});

test('a loose piece is shoved aside and stays where it stops; a floating one drifts back', () => {
  const leaf = restingCover({ x: 500, y: 500, kind: 'leaves', way: 'loose', look: {}, size: 0.6, turn: 0, seed: 2 });
  const pad = restingCover({ x: 500, y: 500, kind: 'lilyPads', way: 'drift', look: {}, size: 0.6, turn: 0, seed: 3 });
  for (let i = 0; i < 10; i++) stepCover([leaf, pad], [{ x: 490, y: 500, r: 50, vx: 200, vy: 0 }], { dt: 1 / 60 });
  for (let i = 0; i < 600; i++) stepCover([leaf, pad], [], { dt: 1 / 60 });
  assert.ok(leaf.ox > 10, 'moved along');
  assert.ok(!coverMoving([leaf]), 'and stopped');
  const kept = leaf.ox;
  for (let i = 0; i < 300; i++) stepCover([leaf], [], { dt: 1 / 60 });
  assert.equal(leaf.ox, kept, 'stays moved');
  assert.ok(Math.hypot(pad.ox, pad.oy) < 25, 'the pad drifted back toward where it lay');
});

test('ice lets a loose piece glide further than stone', () => {
  const run = (slide) => { const p = restingCover({ x: 500, y: 500, kind: 'pebbles', way: 'loose', look: {}, size: 0.4, turn: 0, seed: 4 }); for (let i = 0; i < 8; i++) stepCover([p], [{ x: 490, y: 500, r: 50, vx: 200, vy: 0 }], { dt: 1 / 60, slide }); for (let i = 0; i < 600; i++) stepCover([p], [], { dt: 1 / 60, slide }); return p.ox; };
  assert.ok(run(FLOOR_COVER.ice.slide) > run(FLOOR_COVER.stone.slide));
});

test('main.mjs: off unless the scene or a region asks, with a world and a screen switch, drawn under the decorations', () => {
  const main = read('scripts/main.mjs');
  assert.match(main, /const floorCoverOn = \(\) => bothSettingsOn\("floorCover"\) && floorCoverAsked\(\)/);
  assert.match(main, /floorCoverAmount\(\) > 0 \|\| regionsHere\(\)\.some/, 'a region can ask for it on a scene that has none');
  assert.match(main, /coverWeather\(coverPieces\(/, 'laid with the weather');
  assert.match(main, /floorCover\.tick\(seconds, creatures, viewNow\(\), undergroundScene\(\) \? null : \{ strength: skyWindNow/, 'swayed by the wind, none underground');
  assert.match(main, /skyPair\("floorCover", "floorCoverLocal", "Floor cover"/);
  assert.match(main, /sceneRowHTML\(\{ key: "floorCover", label: "Floor cover", control: sceneSelect\("floorCover", str\("floorCover"\), \[\["", "Off"\]/);
  assert.match(main, /syncFloorCover\(\); \} catch/);
  assert.match(main, /if \(floorCover\.busy\) tickFloorCover\(seconds\);/);
  assert.ok(MAP_SORT.floorCover > MAP_SORT.decorShadows && MAP_SORT.floorCover < MAP_SORT.decorations);
});

test('a region lays the scene\'s amount, its own, or none', () => {
  assert.equal(coverAmountOf('', 1.7), 1.7);
  assert.equal(coverAmountOf(undefined, 0), 0);
  assert.equal(coverAmountOf('off', 1), 0);
  assert.equal(coverAmountOf('lush', 0), 1.7, 'its own, on a scene with none');
  assert.equal(coverAmountOf('light', 1), 0.5);
});

test('the cover takes the season, rain, snow and night, keeping the looks its floor gives it', () => {
  const meadow = coverPieces({ floor: 'grass', bounds: box, seed: 5 });
  const winter = coverWeather(meadow, 'grass', { season: 'winter', wet: 1, snow: 0.25, night: true });
  const blooms = ['buttercups', 'poppies', 'forgetMeNots', 'meadowSpecks', 'flowers'];
  assert.ok(!winter.some((p) => blooms.includes(p.kind)), 'no flowers in winter');
  assert.equal(winter.length, meadow.filter((p) => !blooms.includes(p.kind)).length);
  const spring = (snow) => coverWeather(meadow, 'grass', { season: 'spring', snow }).filter((p) => blooms.includes(p.kind)).length, all = meadow.filter((p) => blooms.includes(p.kind)).length;
  assert.ok(all > 0 && spring(0) === all && spring(0.25) < all && spring(0.25) > 0 && spring(0.5) === 0, 'flowers go first under snow');
  for (const p of winter) {
    assert.equal(p.look.season, 'winter'); assert.equal(p.look.wet, 1); assert.equal(p.look.snow, 0.25); assert.equal(p.look.night, true);
  }
  const dirt = coverWeather(coverPieces({ floor: 'dirt', bounds: box, seed: 5 }), 'dirt', { season: 'spring' });
  assert.ok(dirt.filter((p) => p.kind === 'grass').every((p) => p.look.season === 'spring'), 'dirt\'s tufts follow the season now');
  assert.ok(dirt.filter((p) => p.kind === 'leaves').every((p) => !p.look.season || p.look.season === 'spring'));
  const stone = coverWeather(coverPieces({ floor: 'stone', bounds: box, seed: 5 }), 'stone', { season: 'spring' });
  assert.ok(stone.filter((p) => p.kind === 'leaves').every((p) => p.look.season === 'autumn'), 'fallen leaves stay brown');
  const snowField = coverWeather(coverPieces({ floor: 'snow', bounds: box, seed: 5 }), 'snow', { season: 'summer' });
  assert.ok(snowField.filter((p) => p.kind === 'grass').every((p) => p.look.season === 'winter' && p.look.snow === 1), 'the snow floor keeps its frost');
  const pond = coverWeather(coverPieces({ floor: 'water', bounds: box, seed: 5 }), 'water', { wet: 1, snow: 1 });
  assert.ok(pond.every((p) => !p.look.snow && !p.look.wet), 'no snow lies on water');
});

test('deep snow buries most of the cover, the same pieces on every screen; the snow floor keeps its own', () => {
  const meadow = coverPieces({ floor: 'grass', bounds: box, seed: 6 });
  const deep = coverWeather(meadow, 'grass', { snow: COVER_BURIED });
  assert.ok(deep.length > 0 && deep.length < meadow.length * 0.4, `${deep.length} of ${meadow.length}`);
  assert.deepEqual(deep, coverWeather(meadow, 'grass', { snow: COVER_BURIED }));
  const blooms = new Set(['buttercups', 'poppies', 'forgetMeNots', 'meadowSpecks', 'flowers']);
  assert.equal(coverWeather(meadow, 'grass', { snow: COVER_BURIED - 0.01 }).length, meadow.filter((p) => !blooms.has(p.kind)).length, 'not yet deep: only the flowers gone');
  const snowField = coverPieces({ floor: 'snow', bounds: box, seed: 6 });
  assert.equal(coverWeather(snowField, 'snow', { snow: 1 }).length, snowField.length);
});

test('the wind leans a plant the way it blows, swaying, each out of step; a still day leaves it upright', () => {
  assert.deepEqual(coverSway(3, 11, { strength: 0, angle: 0 }), { x: 0, y: 0 });
  const east = coverSway(3, 11, { strength: 1, angle: 0 });
  assert.ok(east.x > 0.1 && Math.abs(east.y) < 1e-9);
  const south = coverSway(3, 11, { strength: 1, angle: Math.PI / 2 });
  assert.ok(south.y > 0.1);
  const leans = Array.from({ length: 40 }, (_, i) => coverSway(i * 0.1, 11, { strength: 1, angle: 0 }).x);
  assert.ok(Math.max(...leans) - Math.min(...leans) > 0.05, 'it sways');
  assert.ok(Math.max(...leans) <= 0.45, 'never further than a push');
  assert.notEqual(coverSway(3, 11, { strength: 1 }).x, coverSway(3, 12, { strength: 1 }).x, 'neighbours out of step');
  assert.ok(coverSway(3, 11, { strength: 0.3 }).x < east.x, 'a breeze less than a gale');
});

test('the region panel\'s Look holds a Floor cover choice, as the scene by default', () => {
  const sections = read('scripts/ui/region-panel-sections.mjs');
  assert.match(sections, /const COVER_CHOICES = \[\['', 'As the scene'\], \['off', 'Off'\], \['light', 'Light'\], \['on', 'Full'\], \['lush', 'Lush'\]\];/);
  assert.match(sections, /row\('Floor cover', choice\(COVER_CHOICES, own\.floorCover \?\? '', 'Floor cover here', \(v\) => act\(\{ floorCover: v \}\)\)/);
});

test("the cover leans toward its floor's colour: the map's own where read, else the usual one; never darker, never more than the tint", () => {
  for (const floor of Object.keys(FLOOR_COVER)) assert.equal(FLOOR_TONES[floor]?.length, 3, floor);
  assert.equal(coverTint(null), 0xffffff); assert.equal(coverTint([74, 92, 40], 0), 0xffffff);
  const t = coverTint([74, 92, 40]), [r, g, b] = [t >> 16, (t >> 8) & 255, t & 255];
  assert.equal(g, 255, 'its brightest channel kept at full: a tint, not a darkening');
  assert.ok(b < r && r < g, 'a green floor leans it green');
  assert.ok(b >= Math.round(255 * (1 - COVER_TINT)) - 1, 'no further than the tint');
  assert.deepEqual(coverColour([1, 2, 3], 'grass'), [1, 2, 3]); assert.deepEqual(coverColour(null, 'stone'), FLOOR_TONES.stone);
  assert.deepEqual(coverColour([1, 2, 3], 'grass', { snow: 0.5 }), FLOOR_TONES.snow, 'under lying snow it leans white');
  assert.deepEqual(coverColour([1, 2, 3], 'water', { snow: 1 }), [1, 2, 3], 'water takes no snow');
  assert.ok(COVER_QUIET.shadow < 0.22 && COVER_QUIET.alpha < 1, 'quieter than a decoration');
});

test('grass is drawn as fine blades with no line round them, moss as grain; decorations keep their own look', () => {
  const calls = [];
  const make = (w, h) => ({ width: w, height: h, getContext: () => new Proxy({}, { get: (t, p) => (p in t ? t[p] : p.startsWith('create') ? () => ({ addColorStop() {} }) : (...a) => { calls.push(p); }), set: (t, p, v) => { t[p] = v; return true; } }) });
  for (const id of ['grass', 'plumes', 'duneGrass', 'moss', 'lichen', 'fern', 'agave', 'reeds', 'cattails']) {
    calls.length = 0; paintKitPiece(id, 3, 150, { finish: 'rich', blades: true }, make);
    assert.equal(calls.filter((c) => c === 'stroke').length, 0, id + ': no line drawn round it');
    calls.length = 0; paintKitPiece(id, 3, 150, { finish: 'rich' }, make);
    assert.ok(calls.includes('stroke'), id + ': as a decoration it keeps its line');
  }
  const main = read('scripts/main.mjs'), draw = read('scripts/engines/motion/floor-cover-draw.mjs');
  for (const text of ['const coverPaint = (kind, seed, px, look) => paintKitPiece(kind, seed, px, { finish: "rich", ...look, blades: true }) ?? paintDecor(kind, seed, px, look);', 'paint: coverPaint });', 'list.push({ id: "scene", floor: base, colour: coverColour(colour, base, weather), pieces:', 'list.push({ id: f.id, floor: f.floor, still: f.still, colour: coverColour(colour, f.floor, weather), pieces:']) assert.ok(main.includes(text), text);
  for (const text of ['const tint = coverTint(field.colour ?? FLOOR_TONES[field.floor]);', 'p.view.tint = tint; p.view.alpha = COVER_QUIET.alpha;', 's.alpha = COVER_QUIET.shadow;']) assert.ok(draw.includes(text), text);
});
