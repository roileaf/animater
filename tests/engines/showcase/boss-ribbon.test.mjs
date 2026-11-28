import test from 'node:test';
import assert from 'node:assert/strict';
import { ribbonPath, ribbonOutline, ribbonStreaks, ribbonStyle, RIBBONS } from '../../../scripts/engines/showcase/boss-ribbon.mjs';

const at = { x: 500, y: 400 }, R = 100, grid = 100;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
// Distance from a point to a polyline of {x, y}.
function toPath(px, py, pts) {
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1], dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy || 1;
    const k = Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / L));
    best = Math.min(best, Math.hypot(px - a.x - dx * k, py - a.y - dy * k));
  }
  return best;
}

test('four ribbons start about 5.2 squares out and end coiled near the boss, their points continuous', () => {
  assert.equal(RIBBONS, 4);
  for (let i = 0; i < RIBBONS; i++) {
    // Its head, the first moment it shows.
    let first = null;
    for (let t = 0; t < 1.5 && !first; t += 1 / 60) { const p = ribbonPath({ at, R, grid, t, i }); if (p.length) first = p; }
    assert.ok(first, `ribbon ${i} shows`);
    assert.ok(Math.abs(dist(first[0], at) - grid * 5.2) < grid * 0.4, `starts about 5.2 squares out: ${dist(first[0], at)}`);
    const last = ribbonPath({ at, R, grid, t: 3.2, i });
    assert.ok(last.length > 10);
    assert.ok(dist(last[0], at) < R, `the head coiled near the boss: ${dist(last[0], at)}`);
    for (let t = 0.3; t < 3.4; t += 0.1) {
      const p = ribbonPath({ at, R, grid, t, i });
      for (let j = 1; j < p.length; j++) assert.ok(dist(p[j], p[j - 1]) < grid * 1.2, `continuous at ${t.toFixed(1)}: ${dist(p[j], p[j - 1])}`);
    }
    assert.deepEqual(ribbonPath({ at, R, grid, t: 3.6, i }), [], 'gone once the boss has formed');
  }
});

test('the outline has equal sides and tapers to near nothing at both ends', () => {
  const pts = ribbonPath({ at, R, grid, t: 1.6, i: 1 }), wide = 37, { left, right } = ribbonOutline(pts, wide, 12);
  assert.equal(left.length, pts.length); assert.equal(right.length, pts.length);
  const span = (j) => Math.hypot(left[j][0] - right[j][0], left[j][1] - right[j][1]);
  assert.ok(span(0) < 1, `pointed head: ${span(0)}`); assert.ok(span(pts.length - 1) < 1, `pointed tail: ${span(pts.length - 1)}`);
  const mid = Math.floor(pts.length / 2);
  assert.ok(span(mid) > wide, `wide in the middle: ${span(mid)}`);
});

test('streaks lie inside the ribbon and are short strokes, never dots', () => {
  let n = 0;
  for (let t = 0.6; t < 3.0; t += 0.13) for (let i = 0; i < RIBBONS; i++) {
    const pts = ribbonPath({ at, R, grid, t, i }), { wide, flick } = ribbonStyle({ grid, t, i });
    for (const [x0, y0, x1, y1, alpha, width] of ribbonStreaks(pts, wide, flick)) {
      n++;
      assert.ok(Math.hypot(x1 - x0, y1 - y0) > 3, 'a streak, not a dot');
      assert.ok(toPath((x0 + x1) / 2, (y0 + y1) / 2, pts) < wide * 1.2, 'inside the ribbon');
      assert.ok(alpha > 0 && alpha <= 0.5); assert.ok(width >= 1 && width <= 1.8);
    }
  }
  assert.ok(n > 50, `some wings catch the light: ${n}`);
});

test('the same input gives the same ribbon', () => {
  const a = ribbonPath({ at, R, grid, t: 1.9, i: 2 }), b = ribbonPath({ at, R, grid, t: 1.9, i: 2 });
  assert.deepEqual(a, b);
  assert.deepEqual(ribbonOutline(a, 30, 5), ribbonOutline(b, 30, 5));
  assert.deepEqual(ribbonStreaks(a, 30, 5), ribbonStreaks(b, 30, 5));
});

test('the style narrows and fades as the boss forms', () => {
  const early = ribbonStyle({ grid, t: 1, i: 0 }), late = ribbonStyle({ grid, t: 3.3, i: 0 });
  assert.ok(Math.abs(early.wide - grid * 0.37) < 1e-9); assert.ok(late.wide < early.wide);
  assert.ok(early.alpha > 0.8 && late.alpha < early.alpha); assert.equal(ribbonStyle({ grid, t: 3.5, i: 0 }).alpha, 0);
});
