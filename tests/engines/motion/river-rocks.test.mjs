import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ROCK_REACH, rocksBreak, rockRun, wakeLength, rockNear, rockWake, findRocks, cleanRocks, keptRocks, rockKey, mergeFound, onRock } from '../../../scripts/engines/motion/river-rocks.mjs';

const W = 60, H = 30;
const solidAt = (cx, cy, r) => { const s = new Uint8Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (Math.hypot(x - cx, y - cy) <= r) s[y * W + x] = 1; return s; };

test('only running water breaks on rocks, and harder the faster it runs', () => {
  assert.equal(rocksBreak('river'), true);
  assert.equal(rocksBreak('rapids'), true);
  for (const kind of ['still', 'sea', 'falls', undefined]) assert.equal(rocksBreak(kind), false, String(kind));
  assert.equal(rockRun('river', 0.2), 0.2);
  assert.equal(rockRun('river', 1), 1);
  assert.ok(rockRun('rapids', 0.2) >= 0.85, 'rapids always break hard');
  assert.equal(rockRun('still', 1), 0);
  assert.equal(rockRun('river', 'junk'), 0.4, 'junk is the usual current');
  assert.ok(wakeLength(1) > wakeLength(0.4) && wakeLength(0.4) > wakeLength(0.2), 'a longer wake in faster water');
  assert.ok(wakeLength(1) >= 6.5, 'five squares and more when swift');
});

test('a small rock reaches as far round itself as a big one', () => {
  const reach = 10, small = rockNear(solidAt(20, 15, 1), W, H, reach), big = rockNear(solidAt(20, 15, 6), W, H, reach);
  assert.equal(small[15 * W + 20], 255, 'full on the rock');
  assert.equal(small[15 * W + 20 + 1 + reach + 1], 0, 'nothing past its reach');
  assert.ok(Math.abs(small[15 * W + 26] - big[15 * W + 31]) <= 30, 'five cells off either one, about as near');
  assert.ok(small[15 * W + 23] > small[15 * W + 26], 'nearer, more');
  assert.equal(ROCK_REACH, 0.9);
});

test('a rock leaves its wake downstream, never upstream, and a longer one in faster water', () => {
  const near = rockNear(solidAt(20, 15, 2), W, H, 6), east = () => [1, 0];
  const slow = rockWake(near, W, H, east, 8, 2), fast = rockWake(near, W, H, east, 30, 4);
  assert.ok(slow[15 * W + 27] > 60, 'behind it');
  assert.equal(slow[15 * W + 10], 0, 'nothing in front of it');
  assert.ok(fast[15 * W + 45] > slow[15 * W + 45], 'reaching further when fast');
  assert.ok(slow[15 * W + 24] > slow[15 * W + 28], 'fading as it goes');
  assert.equal(rockWake(near, W, H, () => [0, 0], 8, 2)[15 * W + 27], 0, 'still water leaves none');
  const south = rockWake(near, W, H, () => [0, 1], 8, 2);
  assert.ok(south[21 * W + 20] > 60 && south[6 * W + 20] === 0, 'the way the water runs there');
});

// A teal stream with two grey rocks, a green lily pad and a pale strip along its bank.
const picture = () => {
  const w = 120, h = 60, p = new Uint8ClampedArray(w * h * 4), inside = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4; let c = [40, 95, 90];
    if (y < 4) c = [190, 200, 196];
    if (Math.hypot(x - 30, y - 30) < 6) c = [180, 172, 150];
    if (Math.hypot((x - 80) / 1.6, y - 25) < 5) c = [150, 146, 140];
    if (Math.hypot(x - 55, y - 45) < 4) c = [120, 200, 40];
    p.set([...c, 255], i);
    inside[y * w + x] = y >= 8 && y < h - 2 && x > 1 && x < w - 2 ? 1 : 0;
  }
  return { p, w, h, inside };
};

test('the rocks a map shows in its water are found, and nothing else', () => {
  const { p, w, h, inside } = picture(), found = findRocks(p, w, h, inside, 25);
  assert.equal(found.length, 2, JSON.stringify(found));
  const [a, b] = [...found].sort((m, n) => m.x - n.x);
  assert.ok(Math.abs(a.x - 30) < 2 && Math.abs(a.y - 30) < 2, 'the round one');
  assert.ok(Math.abs(b.x - 80) < 2 && b.rx > b.ry, 'the long one, long');
});

test('a grey wash too big for a rock, or specks too small, are no rock', () => {
  const w = 80, h = 80, p = new Uint8ClampedArray(w * h * 4).fill(160), inside = new Uint8Array(w * h).fill(1);
  assert.deepEqual(findRocks(p, w, h, inside, 20), [], 'all grey');
  for (let i = 0; i < w * h; i++) p.set([40, 95, 90, 255], i * 4);
  p.set([170, 170, 165, 255], (40 * w + 40) * 4);
  assert.deepEqual(findRocks(p, w, h, inside, 20), [], 'one grey speck');
});

test('a region keeps its rocks safely, and only kept ones when ticked break the water', () => {
  const saved = [{ x: 10, y: 20, rx: 5, ry: 4 }, { x: 'a', y: 1, rx: 1, ry: 1 }, { x: 1, y: 2, rx: -3, ry: 1 }, { x: 40, y: 40, rx: 9999, ry: 6, kept: false, added: true }];
  const clean = cleanRocks(saved);
  assert.equal(clean.length, 2);
  assert.deepEqual(clean[0], { x: 10, y: 20, rx: 5, ry: 4, added: false, kept: true });
  assert.equal(clean[1].rx, 1000, 'held to a size');
  assert.deepEqual(cleanRocks('junk'), []);
  assert.equal(cleanRocks(Array.from({ length: 500 }, () => ({ x: 1, y: 1, rx: 1, ry: 1 }))).length, 200);
  assert.deepEqual(keptRocks({ rocks: saved }), [], 'off until ticked');
  assert.equal(keptRocks({ rocksOn: true, rocks: saved }).length, 1, 'the dropped one is left out');
  assert.notDeepEqual(rockKey(clean), rockKey([{ ...clean[0], x: 30 }, clean[1]]), 'moved, built again');
});

test('finding rocks again keeps what the GM chose', () => {
  const saved = [{ x: 10, y: 10, rx: 5, ry: 5, kept: false }, { x: 100, y: 100, rx: 8, ry: 8, added: true }];
  const merged = mergeFound(saved, [{ x: 11, y: 9, rx: 5, ry: 5 }, { x: 50, y: 50, rx: 6, ry: 4 }]);
  assert.equal(merged.length, 3);
  assert.equal(merged[0].kept, false, 'still dropped');
  assert.equal(merged[1].added, true, 'still theirs');
  assert.deepEqual(merged[2], { x: 50, y: 50, rx: 6, ry: 4, added: false, kept: true }, 'a new one, kept');
  assert.equal(onRock({ x: 0, y: 0, rx: 10, ry: 5 }, 14, 0), true, 'a little past its edge still clicks');
  assert.equal(onRock({ x: 0, y: 0, rx: 10, ry: 5 }, 0, 20), false);
});

test('the water engine draws the rocks: cushion, foam, wake, cut out where the rock is', async () => {
  const { WATER_SHADERS: S } = await import('../../../scripts/engines/motion/water-engine.mjs');
  for (const frag of [S.full, S.simple]) {
    assert.match(frag, /uniform sampler2D uRock;/);
    assert.match(frag, /float rockFacing = dot\(toRock, rockWay\)/, 'upstream is where the water runs into it');
    assert.match(frag, /a \*= 1\.0 - rockSolid;/, 'the map\'s own rock shows, not water over it');
  }
  const engine = readFileSync(new URL('../../../scripts/engines/motion/water-engine.mjs', import.meta.url), 'utf8');
  assert.match(engine, /rockKey\(spec\.rocks\?\.stones\)/, 'moving a rock builds the water again');
  assert.match(engine, /rocksBreak\(spec\.kind\) && Number\.isFinite\(spec\.angle\)/, 'only running water that runs its own way');
});

test('a click on a ring reaches the checking, not the ring drawn over it', () => {
  const marking = readFileSync(new URL('../../../scripts/ui/rock-marking.mjs', import.meta.url), 'utf8');
  assert.match(marking, /rings\.eventMode = 'none';/);
});
