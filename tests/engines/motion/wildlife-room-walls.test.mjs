import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { shutsRoom, closedGround } from '../../../scripts/engines/motion/wildlife.mjs';

// Sherp: birds flying over a ring of terrain walls round a tree vanished while over it. Only walls that block sight make a
// room the high fliers fade over; terrain (limited) and see-through walls still stop what walks.
test('shutsRoom: sight-blocking walls make a room, terrain and see-through walls do not', () => {
  assert.equal(shutsRoom({ sight: 20 }), true);
  assert.equal(shutsRoom({ sight: 30 }), true);
  assert.equal(shutsRoom({ sight: 40 }), true);
  assert.equal(shutsRoom({ sight: 10 }), false);
  assert.equal(shutsRoom({ sight: 0 }), false);
  assert.equal(shutsRoom({}), false);
});

test('a ring of terrain walls round a tree is no room overhead, a ring of normal walls is', () => {
  const area = { x: 0, y: 0, width: 1000, height: 1000 }, cell = 50, cols = 20, rows = 20;
  const ring = (sight) => { const pts = Array.from({ length: 8 }, (_, k) => [500 + 150 * Math.cos((k / 8) * 2 * Math.PI), 500 + 150 * Math.sin((k / 8) * 2 * Math.PI)]); return pts.map((p, k) => ({ x1: p[0], y1: p[1], x2: pts[(k + 1) % 8][0], y2: pts[(k + 1) % 8][1], sight })); };
  const roomCells = (walls) => closedGround({ cols, rows, cell, area, walls: walls.filter(shutsRoom), roofed: new Uint8Array(cols * rows) }).cells.length;
  assert.equal(roomCells(ring(10)), 0);
  assert.ok(roomCells(ring(20)) > 0);
});

test('main.mjs: the fliers\' indoors goes by the room walls only', () => {
  const src = readFileSync(new URL('../../../scripts/main.mjs', import.meta.url), 'utf8');
  assert.match(src, /groundWalls\(\)\.filter\(shutsRoom\)/);
  assert.match(src, /const walled = \(x, y\) => \{ if \(!onMap\(x, y\)\) return false; const c = roomsOff\.cellAt\(x, y\); return c < 0 \|\| rooms\[c\] === 2; \};/);
});
