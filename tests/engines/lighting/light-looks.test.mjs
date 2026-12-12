import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LIGHT_LOOKS, FANTASY, SCIFI, SQUARE, lightLookOf, reactsLight, walksLight, facing, deepen, lookLevel, installLightLooks, stillLook } from '../../../scripts/engines/lighting/light-looks.mjs';
import { LOOK_HEADER, LOOK_BODIES } from '../../../scripts/engines/lighting/light-look-shaders.mjs';
import { REACTIVE, REACTS_TO, reactsToOf, heeding, setsOff, walkOf, follow, think } from '../../../scripts/engines/lighting/light-reactions.mjs';
import { createLightCues } from '../../../scripts/engines/motion/light-cues.mjs';
import { isFireLight } from '../../../scripts/engines/distortion/fire-haze.mjs';
import { lightDance } from '../../../scripts/engines/playback/surrounding-light.mjs';

const main = readFileSync(new URL('../../../scripts/main.mjs', import.meta.url), 'utf8');
const DT = 1 / 60;
// Runs a look for `seconds`, its creatures where at(t) puts them; every frame's answer.
const run = (look, seconds, at = () => [], more = {}) => { const s = more.s ?? {}, out = []; for (let i = 0; i < seconds * 60; i++) out.push(think(look, { s, near: at(i * DT), dt: DT, R: 290, T: 60 + i * DT, to: 'all', walk: { rows: 5, half: 78, ring: true }, ...more })); out.s = s; return out; };
const last = (a) => a[a.length - 1];

test('every look has its shader, a name of its own and a heading', () => {
  const looks = Object.values(LIGHT_LOOKS);
  assert.equal(looks.length, 27);
  assert.deepEqual(new Set(looks.map((e) => e.look)), new Set(Object.keys(LOOK_BODIES)));
  assert.equal(new Set(looks.map((e) => e.label)).size, 27);
  for (const e of looks) { assert.ok([FANTASY, SCIFI].includes(e.group)); assert.ok(Number.isInteger(e.color)); }
  for (const [look, body] of Object.entries(LOOK_BODIES)) {
    assert.match(body, /void look\(vec2 q, vec2 p, float d, out vec3 m, out vec3 g\)/, look);
    assert.equal([...body].filter((c) => c === '{').length, [...body].filter((c) => c === '}').length, look);
  }
  assert.match(LOOK_HEADER, /uniform vec3 C, B\[4\];/);
  assert.equal(lightLookOf('torch'), null); assert.equal(lightLookOf('toString'), null); assert.equal(lightLookOf(undefined), null);
  // Torches and candles here draw themselves: none is one of Foundry's fires.
  for (const type of Object.keys(LIGHT_LOOKS)) assert.equal(isFireLight({ animation: { type } }, {}), false, type);
});

test('eleven looks react, and each is on the list', () => {
  assert.equal(REACTIVE.length, 11);
  assert.deepEqual(new Set(Object.keys(LIGHT_LOOKS).filter(reactsLight).map(lightLookOf)), new Set(REACTIVE));
  assert.deepEqual(Object.keys(LIGHT_LOOKS).filter(walksLight), ['animaterTorches', 'animaterRunway']);
});

test('a light reacts to nobody unless asked, and the switch stops creatures, not the GM', () => {
  assert.deepEqual(Object.values(REACTS_TO), ['Nobody', 'Characters', 'Anyone', 'When I say']);
  for (const v of [undefined, null, '', 'toString', 'everyone']) assert.equal(reactsToOf(v), '');
  assert.equal(heeding('pc', true), 'pc'); assert.equal(heeding('pc', false), ''); assert.equal(heeding('all', false), ''); assert.equal(heeding('gm', false), 'gm');
});

test('a light never gives away a creature this screen does not show', () => {
  const player = { pc: true, owned: true, seen: false }, foe = { pc: false, seen: false };
  assert.equal(setsOff(player, 'pc'), true, 'a fellow player round the corner'); assert.equal(setsOff(player, 'all'), true);
  assert.equal(setsOff(foe, 'all'), false); assert.equal(setsOff({ ...foe, seen: true }, 'all'), true); assert.equal(setsOff({ ...foe, seen: true }, 'pc'), false);
  assert.equal(setsOff({ pc: true, owned: false, seen: false }, 'pc'), false, 'a villain built as a character');
  for (const to of ['pc', 'all']) { assert.equal(setsOff({ ...player, hidden: true }, to), false); assert.equal(setsOff({ ...player, secret: true }, to), false); }
  assert.equal(setsOff({ ...player, seen: true }, 'gm'), false); assert.equal(setsOff({ ...player, seen: true }, ''), false);
});

test('creatures keep their places, fade in and out, and a teleport is no gust', () => {
  const s = {}; let near = [{ id: 'a', x: 10, y: 0 }, { id: 'b', x: 50, y: 0 }];
  for (let i = 0; i < 90; i++) follow(s, near, DT);
  assert.deepEqual(s.slots.slice(0, 2).map((c) => c.id), ['a', 'b']); assert.ok(s.slots[0].z > 0.99);
  follow(s, [near[1], near[0]], DT); assert.equal(s.slots[0].id, 'a', 'nearest first changes nobody\'s place');
  follow(s, [{ id: 'a', x: 250, y: 0 }, near[1]], DT); assert.ok(Math.abs(s.slots[0].vx) < 1);
  for (let i = 0; i < 90; i++) follow(s, [near[1]], DT);
  assert.equal(s.slots[0].id, null); assert.equal(s.slots[0].z, 0);
  follow(s, Array.from({ length: 9 }, (_, i) => ({ id: `c${i}`, x: i, y: 0 })), DT); assert.equal(s.slots.length, 4);
});

test('torches catch ahead of a walker, stay lit, close the ring at the end, and go out when all have left', () => {
  // Down the map, as an unturned light runs: in at the top, to the last pair, then away.
  const s = {}, at = (t) => [{ id: 'a', x: 0, y: Math.min(40, -240 + t * 95) }];
  const go = run('torches', 8, at, { s });
  assert.ok(go[0].A[0] <= 0, 'dark first');
  const front = go.map((f) => f.A[0]); for (let i = 1; i < front.length; i++) assert.ok(front[i] >= front[i - 1] - 1e-9, 'none goes out behind');
  const before = go[Math.round(1 * 60)]; assert.ok(before.A[0] > 1 && before.A[0] < 4); assert.ok(before.A[1] < 0, 'no ring yet');
  assert.ok(last(go).A[0] > 5); assert.ok(last(go).A[1] >= 5, 'the ring has closed');
  const back = run('torches', 4, () => [{ id: 'a', x: 0, y: -240 }], { s }); assert.ok(last(back).A[0] > 5, 'stays lit while anyone is on the walk');
  const away = run('torches', 6, () => [], { s }); assert.ok(away[30].A[0] > 5, 'not the moment they step out'); assert.ok(last(away).A[0] <= 0 && last(away).A[1] <= 0);
  const again = run('torches', 8, at, { s }); assert.ok(last(again).A[1] >= 5, 'and plays again');
});

test('every pair catches whatever the walk: two to eight pairs, ring or none, whichever way it faces', () => {
  for (const rows of [2, 3, 5, 8]) for (const ring of [true, false]) for (const rotation of [0, 90, 215]) {
    const dir = facing(rotation), end = (ring ? 0.14 : 0.8) * 290, at = (t) => { const v = Math.min(end, -240 + t * 95); return [{ id: 'a', x: dir[0] * v, y: dir[1] * v }]; };
    const f = last(run('torches', 12, at, { dir, walk: { rows, half: 78, ring } }));
    assert.ok(f.A[0] >= rows, `${rows} pairs, ring ${ring}, ${rotation}: ${f.A[0]}`); if (!ring) assert.ok(f.A[1] < 0);
  }
});

test('by the GM\'s word a walk and a circle light in order, anything else swells up, and goes out again', () => {
  for (const look of REACTIVE) {
    const s = {}, off = last(run(look, 3, () => [{ id: 'a', x: 0, y: 0 }], { s, to: 'gm', told: false }));
    const on = last(run(look, 9, () => [], { s, to: 'gm', told: true })), out = last(run(look, 9, () => [], { s, to: 'gm', told: false }));
    if (look === 'torches') { const go = run(look, 5, () => [], { s: {}, to: 'gm', told: true }); assert.ok(go.filter((f) => f.A[1] > 0).every((f) => f.A[0] > 4.5), 'the ring closes last'); }
    if (look === 'torches' || look === 'rune') { assert.ok(off.A[0] <= 0, look); assert.ok(on.A[0] > 4, look); assert.ok(out.A[0] <= 0, look); assert.equal(on.power, 1); }
    else assert.deepEqual([off.power, on.power, out.power], [0, 1, 0], look);
  }
});

test('heeding nobody, every look is its ordinary self', () => {
  for (const { look } of Object.values(LIGHT_LOOKS)) {
    const f = last(run(look, 1, () => [{ id: 'a', x: 5, y: 5 }], { to: '' }));
    assert.equal(f.power, 1); assert.equal(f.rate, 1); assert.equal(f.alarm, 0); assert.ok(f.slots.every((c) => c.z === 0), look);
    if (look === 'torches') assert.ok(f.A[0] > 8); else if (look !== 'ghost') assert.equal(f.A[0], -99, look);
  }
});

test('the others answer as they were drawn to', () => {
  const rune = run('rune', 6, (t) => (t < 4.6 ? [{ id: 'a', x: 20, y: 0 }] : [])); assert.ok(rune[0].A[0] < 0); assert.ok(rune[270].A[0] > 7); assert.ok(last(rune).A[0] > 7.5 || last(rune).A[0] < 0);
  const scan = run('scanner', 5, () => [{ id: 'a', x: 0, y: 140 }]); assert.ok(Math.max(...scan.map((f) => f.alarm)) > 0.9, 'turns red'); assert.equal(scan[0].alarm, 0);
  const past = run('scanner', 5, () => [{ id: 'a', x: 200, y: 140 }]); assert.equal(Math.max(...past.map((f) => f.alarm)), 0, 'not for one beside its lane');
  const heart = (d) => last(run('heart', 3, () => [{ id: 'a', x: d, y: 0 }])).rate; assert.ok(heart(30) > 1.7); assert.ok(heart(270) < 0.8);
  const wisp = run('ghost', 5, () => [{ id: 'a', x: -20, y: 0 }]), w = last(wisp).A; assert.ok(Math.hypot(w[0] + 20, w[1]) > 60, 'backs away'); for (const f of wisp) assert.ok(Math.hypot(f.A[0], f.A[1]) < 290 * 0.8, 'never out of its own light');
  const dome = run('dome', 3, (t) => [{ id: 'a', x: 300 - t * 90, y: 0 }]), hit = dome.find((f) => f.A[2] > 0 && f.A[2] < 0.05); assert.ok(hit && Math.abs(hit.A[0] - 0.97) < 1e-6, 'rings from where it was crossed');
  const still = last(run('candles', 2, () => [{ id: 'a', x: 40, y: 0 }])), gust = last(run('candles', 2, (t) => [{ id: 'a', x: -90 + t * 95, y: 0 }])); assert.ok(Math.abs(still.A[0]) < 0.01); assert.ok(gust.A[0] > 0.6 && gust.A[0] <= 1.1);
});

test('a walk reads its light\'s fields, within reason', () => {
  assert.deepEqual(walkOf({}), { rows: 5, width: 2.5, ring: true }); assert.deepEqual(walkOf(undefined), { rows: 5, width: 2.5, ring: true });
  assert.deepEqual(walkOf({ walkRows: '99', walkWidth: 0, walkRing: 'false' }), { rows: 8, width: 0.5, ring: false }); assert.equal(walkOf({ walkRows: '', walkWidth: 'x' }).rows, 5);
});

test('turned as Foundry turns an angled light, and its colour a little deeper', () => {
  const close = (a, b) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-9)); close(facing(0), [0, 1]); close(facing(90), [-1, 0]); close(facing(180), [0, -1]);
  assert.deepEqual(deepen(0xff0000), [1, 0, 0]); assert.ok(deepen(0x808080)[0] < 0.5);
  assert.equal(lookLevel('torches', { A: [-0.2] }), 0); assert.equal(lookLevel('weld', { T: 8 * 9 + 7 }), 0); assert.equal(lookLevel('weld', { T: 8 * 9 + 3 }), 1); assert.equal(lookLevel('mist', { power: 0.5 }), 0.5);
  assert.deepEqual(lightDance('animaterWeld', { look: { level: 0.2 } }), { brightness: 0.2, sway: 0 });
});

test('in Foundry\'s list, and each frame sets its light\'s shader', () => {
  class Base { static SHADER_HEADER = ''; static PERCEIVED_BRIGHTNESS = ''; static FRAGMENT_BEGIN = ''; static ADJUSTMENTS = ''; static FRAGMENT_END = ''; static get defaultUniforms() { return { color: [1, 1, 1] }; } }
  const list = {}; let ms = 5000, slow = false;
  const near = [{ id: 'a', x: 1100, y: 1000 }];
  installLightLooks({ list, shaders: { AdaptiveIlluminationShader: Base, AdaptiveColorationShader: Base }, now: () => ms, grid: () => 100, scaleOf: () => 1, flagsOf: () => ({ walkRows: 7 }), heeds: () => ({ to: 'all', told: null, near }), steady: () => slow });
  assert.equal(Object.keys(list).length, 27); assert.equal(list.animaterTorches.group, FANTASY);
  for (const [type, entry] of Object.entries(list)) assert.ok(entry.colorationShader._createFragmentShader().includes(LOOK_BODIES[lightLookOf(type)]), type);
  assert.equal(list.animaterEyes.colorationShader.forceDefaultColor, true);
  const uniforms = list.animaterTorches.colorationShader.defaultUniforms; assert.notEqual(uniforms.B, list.animaterTorches.colorationShader.defaultUniforms.B, 'no two lights share their creatures');
  const source = { data: { x: 1000, y: 1000, radius: 400, rotation: 0, color: null, alpha: 0.5, luminosity: 0.5, animation: { type: 'animaterTorches', intensity: 5 } }, animation: { seed: 3 }, layers: { coloration: { shader: { uniforms } } } };
  for (let i = 0; i < 60; i++) { ms += 1000 / 60; list.animaterTorches.animation.call(source, 1, { speed: 5, intensity: 10 }); }
  assert.equal(uniforms.R, 4 * SQUARE); assert.equal(uniforms.K, 2); assert.ok(Math.abs(uniforms.T - 64) < 0.05); assert.ok(Math.abs(uniforms.B[0] - SQUARE) < 1e-3); assert.equal(uniforms.W[0], 7); assert.equal(uniforms.lkPower, 1);
  slow = true; const was = uniforms.T; for (let i = 0; i < 60; i++) { ms += 1000 / 60; list.animaterTorches.animation.call(source, 1, {}); } assert.ok(Math.abs(uniforms.T - was - 0.25) < 0.02, 'held back where flashing is off');
  const held = uniforms.T; ms += 500; stillLook(source, ms / 1000); assert.equal(uniforms.T, held); assert.equal(stillLook({ data: { animation: { type: 'torch' } } }), null);
});

test('the GM\'s button: one a light, a press tells which, gone with its light', () => {
  class G { constructor() { this.on_ = {}; this.position = { set: (x, y) => { this.x = x; this.y = y; } }; this.children = []; } addChild(c) { this.children.push(c); return c; } on(k, fn) { this.on_[k] = fn; return this; } destroy() { this.destroyed = true; } }
  for (const k of ['clear', 'lineStyle', 'beginFill', 'drawCircle', 'endFill', 'moveTo', 'lineTo']) G.prototype[k] = function () { return this; };
  const root = new G(), pressed = [], cues = createLightCues({ PIXI: { Container: G, Graphics: G, Circle: class { } }, root: () => root, press: (k) => pressed.push(k) });
  cues.sync([{ key: 'l1', x: 5, y: 6, on: false, size: 34 }, { key: 'l2', x: 0, y: 0, on: true, size: 34 }]); assert.equal(cues.count, 2); assert.equal(root.children[0].x, 5);
  let stopped = false; root.children[0].on_.pointerdown({ button: 0, stopPropagation: () => { stopped = true; } }); root.children[0].on_.pointerdown({ button: 2, stopPropagation() { } }); assert.deepEqual(pressed, ['l1']); assert.ok(stopped);
  cues.sync([{ key: 'l2', x: 0, y: 0, on: false, size: 34 }]); assert.equal(cues.count, 1); assert.ok(root.children[0].destroyed); cues.clear(); assert.equal(cues.count, 0);
});

test('wired in', () => {
  assert.match(main, /installLightLooks\(\{ list: CONFIG\.Canvas\.lightAnimations/);
  assert.match(main, /registerSetting\("lightReactions", \{[^\n]*scope: "world"[^\n]*default: true/);
  assert.match(main, /registerSetting\("lightReactionsLocal", \{[^\n]*scope: "client"/);
  assert.match(main, /buttons\("reactsTo", "Reacts to", Object\.entries\(REACTS_TO\)/);
  assert.match(main, /if \(game\.user\?\.isGM && doc\) void doc\.update\(\{ \[`flags\.\$\{ID\}\.lightNow`\]/);
  assert.match(main, /if \(!game\.user\?\.isGM \|\| !canvas\?\.ready \|\| !canvas\.controls \|\| canvas\.lighting\?\.active\) \{ lightCues\.clear\(\); return; \}/);
});
