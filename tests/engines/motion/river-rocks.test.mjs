import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ROCK_REACH, rocksBreak, outlinedApart, rockRun, rockNear, rockLumps, rockShapes, findRocks, cleanRocks, keptRocks, rockKey, mergeFound, onRock, outlineRock, smoothOutline, insideOutline, softEdge, frameAlong, frameAcross } from '../../../scripts/engines/motion/river-rocks.mjs';

const W = 60, H = 30;
const solidAt = (cx, cy, r) => { const s = new Uint8Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (Math.hypot(x - cx, y - cy) <= r) s[y * W + x] = 1; return s; };

// Roi: "this looks bad just make it skip the rock when i make a outline around the rock". A rock traced by hand is cut out of
// the water as it is drawn, with no white water round it; found and added rocks still break the current.
test('a rock outlined by hand is skipped, not broken on', () => {
  const traced = { x: 50, y: 50, rx: 20, ry: 20, ctrl: [30, 30, 70, 30, 70, 70, 30, 70] }, found = { x: 200, y: 200, rx: 15, ry: 15 };
  const { breaks, skips } = outlinedApart([traced, found]);
  assert.deepEqual(breaks, [found]);
  assert.equal(skips.length, 1);
  // A closed, smoothed outline as flat x, y pairs, the way a region's shape is kept, round the rock as drawn.
  const flat = skips[0];
  assert.ok(flat.length >= 6 && flat.length % 2 === 0);
  for (let i = 0; i < flat.length; i += 2) { assert.ok(flat[i] >= 30 && flat[i] <= 70); assert.ok(flat[i + 1] >= 30 && flat[i + 1] <= 70); }
  // An outline with too few points stays a rock the water breaks on, as it was.
  const thin = { x: 5, y: 5, rx: 3, ry: 3, ctrl: [1, 1, 2, 2] };
  assert.deepEqual(outlinedApart([thin]), { breaks: [thin], skips: [] });
  assert.deepEqual(outlinedApart(undefined), { breaks: [], skips: [] });
});

test('the water engine cuts outlined rocks out and leaves them out of the rock foam', () => {
  const src = readFileSync(new URL('../../../scripts/engines/motion/water-engine.mjs', import.meta.url), 'utf8');
  assert.match(src, /outlinedApart\(spec\.rocks\?\.stones\)/);
  assert.match(src, /takenOut\(held\.data, shapeOf\(skips/);
});

test('only running water breaks on rocks, and harder the faster it runs', () => {
  assert.equal(rocksBreak('river'), true);
  assert.equal(rocksBreak('rapids'), true);
  for (const kind of ['still', 'sea', 'falls', undefined]) assert.equal(rocksBreak(kind), false, String(kind));
  assert.equal(rockRun('river', 0.2), 0.2);
  assert.equal(rockRun('river', 1), 1);
  assert.ok(rockRun('rapids', 0.2) >= 0.85, 'rapids always break hard');
  assert.equal(rockRun('still', 1), 0);
  assert.equal(rockRun('river', 'junk'), 0.4, 'junk is the usual current');
});

test('a small rock reaches as far round itself as a big one', () => {
  const reach = 10, small = rockNear(solidAt(20, 15, 1), W, H, reach), big = rockNear(solidAt(20, 15, 6), W, H, reach);
  assert.equal(small[15 * W + 20], 255, 'full on the rock');
  assert.equal(small[15 * W + 20 + 1 + reach + 1], 0, 'nothing past its reach');
  assert.ok(Math.abs(small[15 * W + 26] - big[15 * W + 31]) <= 30, 'five cells off either one, about as near');
  assert.ok(small[15 * W + 23] > small[15 * W + 26], 'nearer, more');
  assert.equal(ROCK_REACH, 0.9);
});

// One rock in wide water; 25 cells to a square.
const solidIn = (w, h, cx, cy, r) => { const s = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (Math.hypot(x - cx, y - cy) <= r) s[y * w + x] = 1; return s; };
const shapesOf = (way, run = 1) => { const w = 200, h = 100; return { w, h, ...rockShapes(solidIn(w, h, 50, 50, 6), w, h, () => true, () => way, 25, run) }; };

test('each lump of rock is found with its middle and size', () => {
  const w = 60, h = 30, solid = solidIn(w, h, 15, 15, 3); for (let x = 40; x < 50; x++) solid[15 * w + x] = 1;
  const lumps = rockLumps(solid, w, h).sort((a, b) => a.x - b.x);
  assert.equal(lumps.length, 2);
  assert.ok(Math.abs(lumps[0].x - 15) < 1 && Math.abs(lumps[0].rx - 3.5) < 1);
  assert.ok(lumps[1].rx > lumps[1].ry, 'a pier, long');
});

test('the water piles up ahead of a rock, leaves a V off its flanks and slack water behind, never upstream', () => {
  const { w, mound, arm, pocket, eddy, band } = shapesOf([1, 0]), at = (a, x, y) => a[y * w + x];
  assert.ok(at(mound, 40, 50) > 100, 'a bulge just ahead');
  assert.equal(at(mound, 75, 50), 0, 'none behind');
  // The V: off its flanks, wider further down, not one streak down the middle.
  const armRow = (a, x) => { let best = 0, y0 = 50; for (let y = 50; y < 100; y++) if (at(a, x, y) > best) { best = at(a, x, y); y0 = y; } return y0; };
  assert.ok(armRow(arm, 80) > armRow(arm, 62), 'the arms spread');
  assert.ok(at(arm, 80, 50) < 40, 'nothing straight behind it there');
  assert.equal(at(arm, 30, 56), 0, 'nothing upstream');
  assert.ok(at(pocket, 60, 50) > 150, 'slack water right behind it');
  assert.ok(at(eddy, 90, 50) > at(eddy, 60, 50), 'eddies further on, where the sides close');
  assert.ok(at(band, 44, 50) > 200 && at(band, 56, 50) === 0, 'the wet band on the side the water hits');
  const slow = shapesOf([1, 0], 0.2), y = armRow(arm, 110);
  assert.ok(at(slow.arm, 110, y) < at(arm, 110, y), 'fading sooner in slow water');
  const south = shapesOf([0, 1]);
  assert.ok(at(south.mound, 50, 40) > 100 && at(south.mound, 40, 50) < at(mound, 40, 50), 'the way the water runs');
  assert.equal(shapesOf([0, 0]).arm.reduce((m, v) => Math.max(m, v), 0), 0, 'still water leaves none');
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
    assert.match(frag, /thick \*= smoothstep\(0\.03, 0\.07, off\) \* \(1\.0 - rockSolid\);/, 'foam only on the water side of the waterline');
    assert.match(frag, /min\(0\.8, rockFoam \* 0\.85\)/, 'the froth tinted by the water, short of white');
    assert.match(frag, /min\(0\.85, rockCrest \* 0\.9\)/, 'its crests white where it tumbles, as white water is');
    assert.match(frag, /vec2 drawn = q \* vec2\(0\.34, 1\.0\);/, 'foam drawn out along the current, not round blobs');
    assert.match(frag, /texture2D\(uRock, rockLow\)/, 'the lee, eddies and bulge from the picture\'s lower half');
  }
  const engine = readFileSync(new URL('../../../scripts/engines/motion/water-engine.mjs', import.meta.url), 'utf8');
  assert.match(engine, /rockKey\(spec\.rocks\?\.stones\)/, 'moving a rock builds the water again');
  assert.match(engine, /rocksBreak\(spec\.kind\) && Number\.isFinite\(spec\.angle\)/, 'only running water that runs its own way');
});

test('a click on a ring reaches the checking, not the ring drawn over it', () => {
  const marking = readFileSync(new URL('../../../scripts/ui/rock-marking.mjs', import.meta.url), 'utf8');
  assert.match(marking, /rings\.eventMode = 'none';/);
});

// A rough hand-drawn loop round a rock: a wobbly circle traced point by point.
const traced = (cx, cy, r, n = 60) => Array.from({ length: n }, (_, j) => { const t = (j / n) * Math.PI * 2, wob = r * (1 + 0.08 * Math.sin(j * 1.7)); return { x: cx + Math.cos(t) * wob, y: cy + Math.sin(t) * wob }; });

test('an outline drawn round a rock by hand becomes a few points to adjust and a smooth edge', () => {
  const r = outlineRock(traced(500, 300, 40));
  assert.ok(r.ctrl.length / 2 >= 6 && r.ctrl.length / 2 <= 16, `${r.ctrl.length / 2} points`);
  assert.equal(r.added, true); assert.equal(r.kept, true);
  assert.ok(Math.abs(r.x - 500) < 6 && Math.abs(r.y - 300) < 6 && r.rx > 30 && r.rx < 45, JSON.stringify([r.x, r.y, r.rx]));
  // Smooth: round the edge, it never turns sharply from one stretch to the next (pixel steps would turn 90 degrees).
  const edge = smoothOutline(r.ctrl); let sharpest = 0;
  edge.forEach((a, j) => { const b = edge[(j + 1) % edge.length], c = edge[(j + 2) % edge.length], t1 = Math.atan2(b.y - a.y, b.x - a.x), t2 = Math.atan2(c.y - b.y, c.x - b.x); sharpest = Math.max(sharpest, Math.abs(Math.atan2(Math.sin(t2 - t1), Math.cos(t2 - t1)))); });
  assert.ok(sharpest < 0.5, `turns ${sharpest.toFixed(2)} rad at most`);
  assert.ok(insideOutline(edge, 500, 300) && !insideOutline(edge, 560, 300));
  assert.equal(onRock(r, 500, 300), true, 'clicking inside it');
  assert.equal(onRock(r, 500, 300 - r.ry - 4, 6), true, 'just past its edge still clicks');
  assert.equal(onRock(r, 500, 300 - r.ry - 30, 6), false);
  assert.equal(outlineRock([{ x: 0, y: 0 }, { x: 3, y: 0 }, { x: 0, y: 3 }]), null, 'a scribble too small for a rock');
  assert.equal(outlineRock([{ x: 0, y: 0 }]), null);
});

test('a drawn outline is kept safely, stands for the found rock under it, and moving a point builds the water again', () => {
  const r = outlineRock(traced(500, 300, 40)), found = { x: 500, y: 300, rx: 30, ry: 30, added: false, kept: false, replaced: true };
  const clean = cleanRocks([r, found, { ...r, ctrl: [1, 2, 3, 4] }, { ...r, ctrl: [1, 2, 3, 'x', 5, 6] }, { ...r, ctrl: 'junk' }, { ...r, ctrl: Array(80).fill(1) }, { ...r, ctrl: [0, 0, 5000, 0, 0, 5000] }]);
  assert.equal(clean.length, 2, 'junk outlines are no rock');
  assert.deepEqual(clean[0].ctrl, r.ctrl); assert.equal(clean[0].added, true);
  assert.equal(clean[1].replaced, true, 'the found one it stands for stays put, dropped, so finding again never brings it back');
  assert.deepEqual(keptRocks({ rocksOn: true, rocks: clean }).map((k) => !!k.ctrl), [true], 'the water breaks on the drawn one only');
  const moved = { ...clean[0], ctrl: clean[0].ctrl.map((v, j) => (j === 0 ? v + 10 : v)) };
  assert.notDeepEqual(rockKey([clean[0]]), rockKey([moved]), 'reshaped, built again');
  assert.equal(mergeFound(clean, [{ x: 502, y: 301, rx: 30, ry: 30 }]).length, 2, 'the rock under it is not found anew');
});

test('each cell knows its place in its rock\'s wake, so the foam can stream down it', () => {
  const { w, along, across } = shapesOf([1, 0]), at = (a, x, y) => a[y * w + x];
  // 25 cells to a square; the rock's middle at 50, 50.
  assert.equal(at(along, 50, 50), frameAlong(0), 'its middle, on the rock itself too');
  assert.equal(at(along, 75, 50), frameAlong(1), 'a square down the wake');
  assert.ok(at(along, 30, 50) < at(along, 40, 50), 'upstream, less');
  assert.equal(at(across, 75, 50), frameAcross(0));
  assert.ok(at(across, 75, 60) > frameAcross(0) && at(across, 75, 40) < frameAcross(0), 'either side of its middle line');
  assert.equal(shapesOf([0, 0], 1).along.reduce((m, v) => Math.max(m, v), 0), 0, 'still water: no wake, none');
  assert.equal(frameAlong(-50), 1, 'held to its range, never read as none');
  const south = shapesOf([0, 1]);
  assert.equal(south.along[75 * south.w + 50], frameAlong(1), 'down the way the water runs');
  // A rock by a bank, no current read round it: it breaks the water the river's way all the same.
  const W2 = 200, H2 = 100, byBank = rockShapes(solidIn(W2, H2, 50, 50, 6), W2, H2, () => true, () => [0, 0], 25, 1, [1, 0]);
  assert.equal(byBank.along[50 * W2 + 75], frameAlong(1));
  assert.ok(byBank.mound[50 * W2 + 40] > 100, 'its bulge ahead, upstream of it the river\'s way');
  assert.equal(rockShapes(solidIn(W2, H2, 50, 50, 6), W2, H2, () => true, () => [0, 0], 25, 0, [1, 0]).arm.reduce((m, v) => Math.max(m, v), 0), 0, 'unless the river does not run');
});

test('the slack water behind a rock fades out along its length, never ending in a hard point', () => {
  const { w, pocket } = shapesOf([1, 0]), at = (x, y) => pocket[y * w + x];
  let len = 0; for (let x = 57; x < 200; x++) if (at(x, 50) > 0) len = x - 57;
  assert.ok(at(57 + Math.round(len * 0.85), 50) < at(60, 50) * 0.25, 'faint near its end');
  assert.ok(at(60, 54) > 0, 'soft at its sides');
});

test('a rock\'s edge is softened between cells, so its waterline is a curve, not stair steps', () => {
  const w = 12, h = 12, cover = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (x >= 4 && x < 8 && y >= 4 && y < 8) cover[y * w + x] = 1;
  const edge = softEdge(cover, w, h);
  assert.ok(edge[5 * w + 5] > 0.5 && edge[0] === 0, 'still rock in the middle, water far off');
  assert.ok(edge[4 * w + 4] < edge[4 * w + 6], 'its corners round off');
  assert.ok(edge[5 * w + 3] > 0 && edge[5 * w + 3] < 0.5, 'a soft step outside its edge');
});

test('the rock foam breaks in clumps up close: no hatching, no glassy glare', async () => {
  const { WATER_SHADERS: S } = await import('../../../scripts/engines/motion/water-engine.mjs');
  for (const frag of [S.full, S.simple]) {
    // Laid along a bending current, the map's own place shears the foam into stripes: it streams down each rock's own wake instead,
    // fading out where two wakes meet.
    assert.doesNotMatch(frag, /dot\(rw, rockWay\)/);
    assert.match(frag, /vec2 at = framed > 0\.5 \? vec2\(wake\.x - clock \* \(0\.35 \+ 1\.9 \* run\), wake\.y\)/);
    // Its clock goes round, so after hours of play its place down the wake is still a small number the GPU keeps exact (it broke
    // into blocks); the end of one round fades into the next.
    assert.match(frag, /float rockClock = mod\(uTime, 600\.0\);/);
    assert.match(frag, /if \(rockClock < 2\.0\) flowing = mix\(rockFoamFlow\(rockClock \+ 600\.0,/);
    const flow = frag.slice(frag.indexOf('vec4 rockFoamFlow('), frag.indexOf('// Sea foam, one field'));
    assert.ok(flow.length > 500 && !flow.includes('uTime'), 'nothing in the rock foam runs on the session clock');
    assert.match(flow, /1\.0 - length\(local\) \/ 0\.29/, 'a whirl stops turning inside its cell, so no edge shows between cells');
    // A bubble's pace never changes from place to place: times a clock of hundreds of seconds it turned the foam to salt-and-pepper.
    assert.doesNotMatch(frag, /rockBoil\([^;]*t \* \([^;]*boil/);
    assert.match(frag, /thick \*= 1\.0 - seam;/);
    // Alive: it boils where it strikes, and holes open and close in it.
    assert.match(frag, /float rockBoil\(vec2 p, float t, float most\)/);
    assert.match(frag, /float boil = face \* \(0\.5 \+ 0\.5 \* power\);/);
    // Hashed without sin, so it stays the same however long the session runs.
    assert.match(frag, /float rockHash\(vec2 p\)\{ vec3 q = fract/);
    assert.doesNotMatch(frag.slice(frag.indexOf('float rockFoamAt'), frag.indexOf('float rockFoamAt') + 900), /[^k]bubbles\(/);
    // The bulge lifts the water a little, never multiplies its glints into white, and bends nothing.
    assert.match(frag, /col = mix\(col, 1\.0 - \(1\.0 - col\) \* vec3\(0\.8, 0\.74, 0\.76\), rockPale\)/);
    assert.doesNotMatch(frag, /-toRock \* bulge/);
  }
});

test('the water fills a drawn outline by its smoothed edge, and the check has a draw tool', () => {
  const engine = readFileSync(new URL('../../../scripts/engines/motion/water-engine.mjs', import.meta.url), 'utf8');
  assert.match(engine, /const edge = r\.ctrl \? smoothOutline\(r\.ctrl\) : null;/);
  const marking = readFileSync(new URL('../../../scripts/ui/rock-marking.mjs', import.meta.url), 'utf8');
  assert.match(marking, /button\('Draw outline'/);
  assert.match(marking, /if \(o\.added\) state\.rocks\.splice\(j, 1\); else \{ o\.replaced = true; o\.kept = false; \}/, 'a drawn outline stands for the rocks it encloses');
  assert.match(marking, /if \(r\.replaced\) continue;/, 'their rings are hidden');
});

test('rapids break white, with no foam of the rocks own: static breaks with rushing lace going with the river, no edge rim', async () => {
  const { WATER_SHADERS: S } = await import('../../../scripts/engines/motion/water-engine.mjs');
  for (const frag of [S.full, S.simple]) {
    assert.match(frag, /\n    if \(uRapids > 0\.5\) \{/, 'the rapids draw their own white water, on a river or down a fall');
    assert.match(frag, /if \(uStreak < 0\.5\) \{\s+clots = make;/, 'a fall keeps its landing foam over the white');
    assert.match(frag, /vec2 qa = \(lies - downRiver \* pa\) \/ 0\.075/, "and a river's white carries the fall's bubbles, riding down with it (Roi: \"Fall's foam on rapids\")");
    assert.match(frag, /float inside = smoothstep\(0\.05, 0\.95, edgeDeep \+/, "faded in raggedly over a square from the region's edge, never cut on its outline");
    assert.match(frag, /vec2 lies = streamAt\(uv\)/, 'laid out by where it lies down the river and across it, so it bends with every bend smoothly');
    assert.match(frag, /rapidsFoam\(lies - downRiver \* pa\)/, "and carried down the river at the water's pace (Roi: not on another layer)");
    assert.match(frag, /vec4 still = rapidsStill\(lies, w\)/, 'the standing breaks lie along the river too');
    assert.doesNotMatch(frag, /dir0 \* length\(drift\)|cellMix|rockHash\(c\)/, "not the region's one way, nor cells each their own way (it turned in steps)");
    assert.doesNotMatch(frag, /smoothstep\(0\.15, 0\.5, breaks\)\) \* 0\.18|col \* 0\.6 \+ vec3\(0\.26, 0\.38, 0\.36\)/, 'no milky pale round the breaks nor darker water between: broad and soft, they read as shadows nothing casts');
    assert.match(frag, /inside = max\(inside, smoothstep\(0\.0, 0\.25, rockHug\) \* \(1\.0 - rockSolid\)\);/, 'next to a rock only the rock cuts the white: no dark moat round a hole (Roi: "shouldnt it break on the rocks")');
    assert.match(frag, /float cover = smoothstep\(0\.42, 0\.95, churn\) \* inside;/, "only the river's own white");
    assert.doesNotMatch(frag, /rockHeap|rockTail|rockFront|hugged|float rim = smoothstep/, 'no white piled on the rocks or trailing them (Roi: "just remove the foam around the rocks")');
    assert.match(frag, /rockFoam = 0\.0; rockCrest = 0\.0;/, "the rocks' own foam gives way to the rapids' white, cushion too (grey blocks along holes)");
    assert.doesNotMatch(frag, /rapidsRidge|rockWave/, 'no random relief or wave chains (rejected)');
  }
});

test('falls run white all the way down, as rapids do (Roi: "Rapids white all down")', async () => {
  const { WATER_MOTION } = await import('../../../scripts/engines/motion/water-engine.mjs');
  assert.equal(WATER_MOTION.falls.rapids, 1);
  assert.equal(WATER_MOTION.falls.streak, 1, 'still streaked, still landing in foam');
});

test('the wake runs on under rock and dry land, cut only by the shader on smooth edges (stepped blocks along holes)', () => {
  const w = 200, h = 100, dry = rockShapes(solidIn(w, h, 50, 50, 6), w, h, () => false, () => [1, 0], 25, 1);
  assert.ok(dry.arm.reduce((m, v) => Math.max(m, v), 0) > 100 && dry.mound.reduce((m, v) => Math.max(m, v), 0) > 100, 'drawn whether or not the cell is water');
});

test('where water lies down its river and across it: straight lines on a straight river, and the same across all round a bend', async () => {
  const { streamField, flowField, streamPicture } = await import('../../../scripts/engines/motion/water-engine.mjs');
  const blur = (soft, w, h) => { for (let p = 0; p < 4; p++) { const o = soft.slice(); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let t = 0, c = 0; for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) { const X = x + a, Y = y + b; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; t += o[Y * w + X]; c++; } soft[y * w + x] = t / c; } } return soft; };
  // Straight, flowing east: down it is x, across it (to its right, down the map) is y, a fifth of a square a cell.
  const w = 60, h = 50, flat = blur(Uint8Array.from({ length: w * h }, (_, i) => ((i / w) | 0) > 19 && ((i / w) | 0) < 30 ? 255 : 0), w, h);
  const s = streamField(flat, flowField(flat, w, h, 0), w, h, 0.2, 0);
  const at = (f, x, y) => f[y * w + x];
  assert.ok(Math.abs(at(s.along, 40, 25) - at(s.along, 20, 25) - 4) < 0.05, 'four squares down over twenty cells');
  assert.ok(Math.abs(at(s.across, 30, 27) - at(s.across, 30, 23) - 0.8) < 0.05, 'and across, steady');
  const dry = flat.findIndex((v) => v <= 4); assert.ok(dry >= 0 && Number.isNaN(s.along[dry]), 'nothing off the water');
  // A quarter bend: across it stays the same all the way round, so streaks laid by it follow the bend and never drift over it.
  const R = 80, ring = blur(Uint8Array.from({ length: R * R }, (_, i) => { const r = Math.hypot(i % R, (i / R) | 0); return r > 38 && r < 62 ? 255 : 0; }), R, R);
  const way = (3 * Math.PI) / 4, b = streamField(ring, flowField(ring, R, R, way), R, R, 0.2, way), on = (deg, r) => { const a = (deg * Math.PI) / 180; return Math.round(r * Math.sin(a)) * R + Math.round(r * Math.cos(a)); };
  const across = [30, 45, 60].map((d) => b.across[on(d, 50)]);
  assert.ok(Math.max(...across) - Math.min(...across) < 0.4, `across holds round the bend (${across.map((v) => v.toFixed(2))})`);
  assert.ok(b.along[on(60, 50)] > b.along[on(30, 50)] + 4, 'and down it goes on round');
  const pic = streamPicture(s, w, h);
  assert.equal(pic.pixels.length, w * h * 4); assert.equal(pic.range.length, 4);
});
