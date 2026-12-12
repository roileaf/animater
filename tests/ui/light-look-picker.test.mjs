import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LIGHT_LOOKS } from '../../scripts/engines/lighting/light-looks.mjs';
import { ELECTRIC_LOOKS, electricAt } from '../../scripts/engines/lighting/electric-looks.mjs';
import { DARK_LOOKS } from '../../scripts/engines/lighting/darkness-looks.mjs';
import { LOOK_TILES, STILL_AT, stroll, tileReach, tileSpan, tileShader, createLookTiles } from '../../scripts/engines/lighting/light-look-tiles.mjs';
import { ABOUT, findLooks, gridHTML, readLight, lookView, besideWindow, aboutLook, addLightLookButton } from '../../scripts/ui/light-look-picker.mjs';

const main = readFileSync(new URL('../../scripts/main.mjs', import.meta.url), 'utf8');
const form = (fields) => ({ querySelector: (q) => { const name = q.match(/name="(.+)"/)?.[1]; return name in fields ? { value: fields[name] } : null; } });

test('every look has a tile, a word said of it and a shader', () => {
  assert.deepEqual(LOOK_TILES.map((i) => i.type).sort(), [...Object.keys(LIGHT_LOOKS), ...Object.keys(ELECTRIC_LOOKS), ...Object.keys(DARK_LOOKS)].sort());
  assert.deepEqual(Object.keys(ABOUT).sort(), LOOK_TILES.map((i) => i.look).sort());
  assert.equal(LOOK_TILES.filter((i) => i.reacts).length, 11);
  for (const i of LOOK_TILES) { assert.ok(Number.isInteger(i.color), i.look); assert.match(tileShader(i), /void look\(/); assert.ok(Number.isFinite(STILL_AT[i.look])); }
});

test('a still tile of an electric light is taken while it is lit', () => {
  for (const look of ['tube', 'strobe', 'neon', 'sparking']) assert.ok(electricAt(look, STILL_AT[look]).level > 0.6, look);
});

test('search goes by name and description, within one kind or all', () => {
  assert.equal(findLooks().length, 31);
  assert.deepEqual(findLooks('wisp').map((i) => i.look), ['ghost']);
  assert.deepEqual(findLooks('  RUNE circle ').map((i) => i.look), ['rune']);
  assert.ok(findLooks('', 'sci').every((i) => i.kind === 'sci')); assert.equal(findLooks('', 'sci').length + findLooks('', 'fantasy').length, 31);
  assert.deepEqual(findLooks('rune', 'sci'), []);
  assert.equal(findLooks('', '', true, true).length, 8); assert.ok(findLooks('', '', true, true).every((i) => i.dark)); assert.deepEqual(findLooks('bats', '', true, true).map((i) => i.look), ['swarm']);
  assert.match(gridHTML({ dark: true }), /Shadow tendrils/); assert.doesNotMatch(gridHTML({ dark: true }), /Rune circle/); assert.doesNotMatch(gridHTML(), /Shadow tendrils/);
  assert.match(gridHTML({ text: 'zzz' }), /No look matches/);
  const html = gridHTML({ chosen: 'animaterRune' });
  assert.equal(html.match(/aria-pressed="true"/g).length, 1); assert.equal(html.match(/fa-shoe-prints/g).length, 11);
});

test('whoever walks through a tile comes from outside and crosses the light', () => {
  const R = 260;
  for (const { look } of LOOK_TILES.filter((i) => i.reacts)) {
    const far = []; for (let t = 0; t < 5.4; t += 0.05) { const p = stroll(look, t, R); assert.ok(Number.isFinite(p.x + p.y + p.face), look); far.push(Math.hypot(p.x, p.y)); }
    assert.ok(far[0] > R * 0.5, look); assert.ok(Math.min(...far) < R * 0.5, look);
  }
  // A walk is walked the way its light faces.
  const east = stroll('torches', 1, R, [1, 0]); assert.ok(Math.abs(east.y) < 1e-9 && east.face === 0);
});

test('a tile shows all of its light, and stays readable for a very big or very small one', () => {
  assert.equal(tileReach(300), 300); assert.equal(tileReach(5000), 430); assert.equal(tileReach(2), 150); assert.equal(tileReach(0), 248); assert.equal(tileReach(NaN), 248);
  const [w, h] = tileSpan(300); assert.ok(h > 600 && Math.abs(w / h - 4 / 3) < 1e-9);
});

test("the light's window is read as it stands, unsaved, else the light as it is kept", () => {
  const doc = { x: 10, y: 20, rotation: 90, config: { dim: 20, bright: 10, color: null, animation: { type: 'torch' } }, flags: { animater: { walkRows: 3 } } };
  const kept = readLight(null, doc);
  assert.equal(kept.type, 'torch'); assert.equal(kept.color, null); assert.equal(kept.reach, 20); assert.equal(kept.walk.rows, 3); assert.equal(kept.rotation, 90);
  const now = readLight(form({ 'config.animation.type': '', 'config.color': '#ff8000', 'config.dim': '5', 'config.bright': '30', x: '400', 'flags.animater.walkRing': 'false' }), doc);
  assert.equal(now.type, '', 'None is an answer'); assert.equal(now.color, 0xff8000); assert.equal(now.reach, 30); assert.equal(now.x, 400); assert.equal(now.y, 20); assert.equal(now.walk.ring, false);
  assert.equal(readLight(form({ 'config.color': '' }), doc).color, null, 'no colour: each look in its own');
});

test('the tiles look at the map under the light, and only again when something about it changed', () => {
  const l = readLight(null, { x: 500, y: 400, config: { dim: 20, bright: 10 } }); let rect = null;
  const view = lookView(l, { grid: 100, distance: 5, photo: (r) => { rect = r; return 'photo'; } });
  assert.equal(rect, null, 'no photo until it is asked for'); assert.equal(view.photo(), 'photo');
  assert.ok(Math.abs(rect.x + rect.width / 2 - 500) < 1e-6 && Math.abs(rect.y + rect.height / 2 - 400) < 1e-6); assert.ok(rect.height > 800 && rect.height < 830, 'all 4 squares each way');
  assert.equal(lookView(l, { grid: 100 }).key, view.key); assert.notEqual(lookView({ ...l, x: 501 }, {}).key, view.key); assert.notEqual(lookView({ ...l, color: 1 }, {}).key, view.key);
  assert.ok(lookView(l, { darkness: 1 }).room < lookView(l, { darkness: 0 }).room);
});

test("the picker opens beside the light's window, not over it", () => {
  const screen = { width: 1920, height: 1080 };
  const right = besideWindow({ left: 600, top: 100, width: 560 }, screen); assert.equal(right.left, 1168); assert.equal(right.width, 490);
  const left = besideWindow({ left: 1200, top: 100, width: 560 }, screen); assert.ok(left.left + left.width <= 1200);
  const tight = besideWindow({ left: 420, top: 60, width: 560 }, { width: 1400, height: 900 }); assert.ok(tight.width >= 340 && tight.left >= 980 && tight.left + tight.width <= 1400);
  const small = besideWindow({ left: 100, top: 700, width: 560 }, { width: 800, height: 600 }); assert.ok(small.left >= 0 && small.left + small.width <= 800 && small.top + small.height <= 600);
});

test("a token's light is read from its own fields, from where it stands, its reach counted from its edge", () => {
  const doc = { x: 100, y: 100, rotation: 45, light: { dim: 20, bright: 0, color: null, animation: { type: 'torch' } } }, at = { x: 150, y: 150, extra: 50 };
  const now = readLight(form({ 'light.animation.type': 'animaterHoly', 'light.color': '#00ff00', 'light.dim': '30', 'light.bright': '10', x: '2' }), doc, at);
  assert.equal(now.type, 'animaterHoly'); assert.equal(now.color, 0x00ff00); assert.equal(now.reach, 30); assert.equal(now.x, 150); assert.equal(now.rotation, 45);
  assert.equal(readLight(null, doc, at).type, 'torch');
  const l = readLight(null, doc, at); assert.ok(Math.abs(lookView(l, { grid: 100 }).R - 4.5 * 62) < 1e-6);
  assert.equal(lookView({ ...l, reach: 0 }, { grid: 100 }).R, 248, 'no light yet: shown as a light of four squares');
});

test("a light that never reacts promises nothing", () => {
  assert.doesNotMatch(gridHTML({ heeds: false }), /fa-shoe-prints/);
  for (const { look, reacts } of LOOK_TILES) { const all = aboutLook(look), only = aboutLook(look, false); assert.ok(only.endsWith('.') && only.length > 8, look); assert.equal(only === all, !reacts, look); assert.doesNotMatch(only, /\bcan\b/i, look); }
});

test("Browse is offered for Animater's darkness looks, not Foundry's alone, nor where the field is locked", () => {
  globalThis.document = { createElement: () => ({ dataset: {}, addEventListener() {} }) };
  try {
    const offered = (field) => { let put = 0; const root = { querySelector: (q) => (q.includes('light.animation.type') ? { ...field, after() { put++; } } : null) }; addLightLookButton(root, () => {}); return put; };
    const looks = [{ value: '' }, { value: 'torch' }, { value: 'animaterRune' }];
    assert.equal(offered({ options: looks }), 1); assert.equal(offered({ options: looks, disabled: true }), 0); assert.equal(offered({ options: [{ value: '' }, { value: 'blackHole' }] }), 0); assert.equal(offered({ options: [{ value: 'hole' }, { value: 'animaterTendrils' }] }), 1);
  } finally { delete globalThis.document; }
});

test('no drawing surface, no tiles', () => { assert.equal(createLookTiles({ make: () => ({ getContext: () => null }) }), null); });

test("the light's window has the button, and its closing takes the picker along", () => {
  assert.match(main, /addLightLookButton\(root, \(\) => browseLightLooks\(app\)\)/);
  assert.match(main, /for \(const name of \["AmbientLightConfig", "TokenConfig", "PrototypeTokenConfig"\]\) Hooks\.on\(`close\$\{name\}`, \(app\) => closeLightLooks\(app\)\)/);
  assert.match(main, /onTokenConfig\(\(app, html\) => addLightLookButton\(/);
});
