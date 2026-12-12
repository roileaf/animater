// A torch walk of a single pair, fitted to two sconces painted on the map (Discord request, 2026-12-11).
import test from 'node:test';
import assert from 'node:assert/strict';
import { walkOf, think, fitPair, WALK } from '../../../scripts/engines/lighting/light-reactions.mjs';
import { LOOK_BODIES } from '../../../scripts/engines/lighting/light-look-shaders.mjs';
import { facing, lookLevel } from '../../../scripts/engines/lighting/light-looks.mjs';

const DT = 1 / 60;
const run = (seconds, at, more = {}) => { const s = more.s ?? {}, out = []; for (let i = 0; i < seconds * 60; i++) out.push(think('torches', { s, near: at(i * DT), dt: DT, R: 290, T: 60 + i * DT, to: 'all', walk: { rows: 1, half: 78, ring: false }, ...more })); out.s = s; return out; };
const last = (a) => a[a.length - 1];

test('a walk can be a single pair, which never ends in a ring', () => {
  assert.equal(WALK.rows.min, 1);
  assert.deepEqual(walkOf({ walkRows: 1 }), { rows: 1, width: 2.5, ring: false });
  assert.equal(walkOf({ walkRows: 0 }).rows, 1);
  assert.equal(walkOf({ walkRows: '1', walkRing: true }).ring, false, 'an old ring flag is ignored with one pair');
  assert.equal(walkOf({ walkWidth: 0.1 }).width, 0.5, 'sconces can stand closer than a square');
  assert.equal(walkOf({ walkWidth: 3.17 }).width, 3.17, 'a fitted width is kept exactly');
});

test('one pair lights when somebody comes within reach and goes out once all have left', () => {
  const s = {};
  const dark = run(2, () => [], { s }); assert.ok(last(dark).A[0] <= 0, 'dark with nobody near');
  const near = run(3, () => [{ id: 'a', x: 40, y: -200 }], { s });
  assert.ok(last(near).A[0] >= 2.5, 'fully lit'); assert.equal(lookLevel('torches', { A: last(near).A }), 1);
  assert.ok(near.every((f) => f.A[1] <= 0), 'no ring');
  const gone = run(5, () => [], { s }); assert.ok(last(gone).A[0] <= 0, 'out after they leave');
  const far = run(3, () => [{ id: 'b', x: 0, y: 400 }], { s: {} }); assert.ok(last(far).A[0] <= 0, 'not lit by someone out of reach');
});

test('one pair lights and goes out by the GM\'s word', () => {
  const s = {};
  assert.ok(last(run(3, () => [], { s, to: 'gm', told: true })).A[0] >= 2.5);
  assert.ok(last(run(3, () => [], { s, to: 'gm', told: false })).A[0] <= 0);
});

// Where a fitted light's first pair stands, as the shader puts it (map px).
const firstPair = ({ x, y, rotation, width }, { rows, reach, grid }) => {
  const dir = facing(rotation), al = [-dir[1], dir[0]], half = (width / 2) * grid, along = rows > 1 ? -0.8 * 0.86 * reach : 0;
  return [-1, 1].map((side) => ({ x: x + al[0] * side * half + dir[0] * along, y: y + al[1] * side * half + dir[1] * along }));
};
const near = (p, q) => Math.hypot(p.x - q.x, p.y - q.y) < 0.01;
const lands = (pair, a, b) => (near(pair[0], a) && near(pair[1], b)) || (near(pair[0], b) && near(pair[1], a));

test('fitting to two sconces stands the first pair on them, whichever order and way it faced', () => {
  const cases = [
    [{ x: 100, y: 500 }, { x: 400, y: 500 }], [{ x: 400, y: 500 }, { x: 100, y: 500 }],
    [{ x: 571, y: 214 }, { x: 593, y: 402 }], [{ x: 0, y: 0 }, { x: -230, y: 170 }],
  ];
  for (const [a, b] of cases) for (const rotation of [0, 90, 180, 270, 333]) for (const rows of [1, 3, 8]) {
    const at = { rows, reach: 500, grid: 100 }, fit = fitPair({ a, b, rotation, ...at });
    assert.ok(lands(firstPair(fit, at), a, b), JSON.stringify({ a, b, rotation, rows, fit }));
    assert.ok(fit.rotation >= 0 && fit.rotation < 360); assert.equal(fit.capped, false);
    // It keeps to the way it faced if it can: never turned more than a quarter round.
    const turn = Math.abs(((fit.rotation - rotation) % 360 + 540) % 360 - 180); assert.ok(turn <= 90.0001, `${rotation} → ${fit.rotation}`);
  }
  const one = fitPair({ a: { x: 100, y: 500 }, b: { x: 400, y: 500 }, rotation: 0, rows: 1, reach: 500, grid: 100 });
  assert.equal(one.x, 250); assert.equal(one.y, 500); assert.equal(one.width, 3);
});

test('fitting holds sconces too far apart to the widest walk, and ignores two clicks on one spot', () => {
  const far = fitPair({ a: { x: 0, y: 0 }, b: { x: 1500, y: 0 }, rotation: 0, rows: 1, reach: 500, grid: 100 });
  assert.equal(far.width, WALK.width.max); assert.equal(far.capped, true); assert.equal(far.x, 750);
  assert.equal(fitPair({ a: { x: 5, y: 5 }, b: { x: 5.5, y: 5 }, rotation: 0, rows: 1, reach: 500, grid: 100 }), null);
});

test('the shader draws one pair on the light\'s centre without dividing by none', () => {
  assert.match(LOOK_BODIES.torches, /W\.x > 1\.5/);
});
