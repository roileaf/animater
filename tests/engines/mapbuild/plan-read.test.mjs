import test from 'node:test';
import assert from 'node:assert/strict';
import { planFromWalls, planFromLevels, shapeHas } from '../../../scripts/engines/mapbuild/plan-read.mjs';
import { planFromBuildings, planDocuments as roomDocs, sharedWalls } from '../../../scripts/engines/mapbuild/room-plan.mjs';
import { buildPlan } from '../../../scripts/engines/mapbuild/map-presets.mjs';
import { planDocuments } from '../../../scripts/engines/mapbuild/map-plan.mjs';

// Roi: "Hand-painted maps". A map the GM painted with the brush opens in the Plan view as rooms read from its walls.
const G = 100;
let n = 0;
const wall = (x0, y0, x1, y1, own = {}, extra = {}) => ({ id: `w${n++}`, c: [x0 * G, y0 * G, x1 * G, y1 * G], ...extra, flags: { animater: { material: 'timber', age: 0.3, ...own } } });
// A box of walls in squares, its north side cut for a door at `door` and its south for a window at `win`.
const box = (x, y, w, h, { door = null, win = null, own = {} } = {}) => [
  ...(door == null ? [wall(x, y, x + w, y, own)] : [wall(x, y, x + door, y, own), wall(x + door, y, x + door + 1, y, { ...own, door: 'planks' }, { door: 1 }), wall(x + door + 1, y, x + w, y, own)]),
  ...(win == null ? [wall(x, y + h, x + w, y + h, own)] : [wall(x, y + h, x + win, y + h, own), wall(x + win, y + h, x + win + 1, y + h, { ...own, window: 'glassWindow' }), wall(x + win + 1, y + h, x + w, y + h, own)]),
  wall(x, y, x, y + h, own), wall(x + w, y, x + w, y + h, own),
];
const read = (walls, more = {}) => planFromWalls({ walls, ...more }, { cols: 20, rows: 15, grid: G });

test('a box of painted walls is a room, its door and window openings in its sides', () => {
  const r = read(box(2, 2, 4, 3, { door: 1, win: 2 }));
  assert.equal(r.plan.rooms.length, 1);
  assert.deepEqual((({ x, y, w, h }) => [x, y, w, h])(r.plan.rooms[0]), [2, 2, 4, 3]);
  assert.deepEqual(r.plan.openings.map((o) => [o.side, o.kind, o.as, Math.round(o.t * 100) / 100]), [['n', 'door', 'planks', 0.38], ['s', 'window', 'glassWindow', 0.63]]);
  assert.equal(r.walls.length, 8);
  assert.equal(r.left, 0);
});

test('two rooms side by side are one building, the door between them read', () => {
  const walls = [...box(2, 2, 3, 3, { own: { material: 'brick' } }), ...box(5, 2, 3, 3, { own: { material: 'brick' } }).slice(0, -2), wall(8, 2, 8, 5, { material: 'brick' })];
  // (The shared wall is the first box's east side: a door in its middle instead.)
  const east = walls.findIndex((w) => w.c[0] === 500 && w.c[2] === 500);
  walls.splice(east, 1, wall(5, 2, 5, 3, { material: 'brick' }), wall(5, 3, 5, 4, { material: 'brick', door: 'planks' }, { door: 1 }), wall(5, 4, 5, 5, { material: 'brick' }));
  const r = read(walls);
  assert.equal(r.plan.rooms.length, 2);
  assert.equal(Object.keys(r.plan.groups).length, 1);
  assert.equal(Object.values(r.plan.groups)[0].style.walls, 'brick');
  const [s] = sharedWalls(r.plan);
  assert.equal(s.door.kind, 'door'); assert.equal(Math.round(s.door.t * 100) / 100, 0.5);
});

test('an L-shaped room is two, open to each other; a space with a gap, a slanted wall or a sliver is no room', () => {
  const L = [wall(2, 2, 6, 2), wall(6, 2, 6, 4), wall(6, 4, 4, 4), wall(4, 4, 4, 7), wall(4, 7, 2, 7), wall(2, 7, 2, 2)];
  const r = read(L);
  assert.equal(r.plan.rooms.length, 2);
  assert.deepEqual(Object.values(r.plan.doors).map((d) => d.kind), ['open']);
  assert.equal(read([wall(2, 2, 6, 2), wall(6, 2, 6, 5), wall(6, 5, 2, 5), wall(2, 5, 2, 3)]).plan.rooms.length, 0, 'a gap lets the outside in');
  assert.equal(read([wall(2, 2, 6, 6), ...box(10, 2, 3, 3)]).plan.rooms.length, 1);
  const thin = read(box(2, 2, 1, 4));
  assert.equal(thin.plan.rooms.length, 0); assert.equal(thin.left, 1);
  assert.equal(read([{ id: 'x', c: [0, 0, 300, 0], flags: {} }, ...box(2, 2, 3, 3)]).walls.includes('x'), false, 'a wall of the map\'s own is not ours to read');
});

test('a building takes its floor, its roof and what was brushed in it; a roof over part of it stays the GM\'s', () => {
  const floors = [{ floor: 'grass', pattern: 'meadow', shapes: [{ type: 'rectangle', x: 0, y: 0, width: 2000, height: 1500 }] }, { floor: 'wood', pattern: 'planks', shapes: [{ type: 'rectangle', x: 200, y: 200, width: 400, height: 300 }] }];
  const roofs = [{ id: 'mine', kind: 'slate', x: 200, y: 200, w: 400, h: 300, chimney: 'stone' }, { id: 'shed', kind: 'thatch', x: 1000, y: 200, w: 200, h: 200 }];
  const decor = [{ id: 'd1', brushed: [{ kind: 'bed', x: 300, y: 300 }, { kind: 'oak', x: 1500, y: 1200 }, { kind: 'hearth', x: 500, y: 300 }] }];
  const r = read([...box(2, 2, 4, 3), ...box(10, 2, 3, 3)], { floors, roofs, decor });
  const [g] = Object.values(r.plan.groups);
  assert.equal(g.style.floor, 'wood:planks'); assert.equal(g.style.roof, 'slate'); assert.equal(g.roof, true); assert.equal(g.chimney, 'stone');
  assert.deepEqual(r.roofs, ['mine']);
  assert.deepEqual(r.decor, { d1: [0, 2] });
  assert.deepEqual(r.plan.rooms[0].items.map((it) => it.what), ['bed', 'hearth']);
  assert.equal(r.plan.rooms[0].kind, 'home', 'a hearth makes it a home');
  assert.equal(Object.values(r.plan.groups)[1].roof, false);
});

test('a built map painted out reads back as the same rooms, doors and windows the builder made', () => {
  for (const [preset, seed] of [['village', 7], ['dungeon', 1], ['harbour', 42]]) {
    const bare = buildPlan(preset, { x: 0, y: 0, width: 4000, height: 3000, grid: G, seed });
    const docs = planDocuments(bare, { grid: G });
    const r = planFromWalls({ walls: docs.walls.map((w, i) => ({ ...w, id: `b${i}` })), roofs: docs.roofs }, { cols: 40, rows: 30, grid: G });
    const want = planFromBuildings(bare, { cols: 40, rows: 30, grid: G }).plan;
    const boxes = (p) => p.rooms.map((x) => `${x.x},${x.y},${x.w},${x.h}`).sort();
    assert.deepEqual(boxes(r.plan), boxes(want), preset);
    assert.equal(r.plan.openings.length, want.openings.length, preset);
    assert.equal(Object.values(r.plan.doors).filter((d) => d.kind === 'door').length, Object.values(want.doors).filter((d) => d.kind === 'door').length, preset);
    // (Painting the plan read gives a door and a window for every one painted by hand.)
    const again = roomDocs(r.plan);
    assert.equal(again.walls.filter((w) => w.flags.animater.window).length, docs.walls.filter((w) => w.flags.animater.window && r.walls.includes(`b${docs.walls.indexOf(w)}`)).length, preset);
  }
});

test('a region\'s shape is tested as Foundry keeps it: rectangle, ellipse, flat polygon', () => {
  assert.ok(shapeHas({ type: 'rectangle', x: 0, y: 0, width: 10, height: 10 }, 5, 5));
  assert.ok(!shapeHas({ type: 'ellipse', x: 0, y: 0, radiusX: 10, radiusY: 5 }, 0, 6));
  assert.ok(shapeHas({ type: 'polygon', points: [0, 0, 10, 0, 10, 10, 0, 10] }, 3, 7));
  assert.ok(!shapeHas({ type: 'polygon', points: [0, 0, 10, 0, 0, 10] }, 8, 8));
});

test('a map painted on several Levels reads as storeys: the room upstairs joins the building it stands over', () => {
  const r = planFromLevels([
    { storey: 0, walls: box(2, 2, 4, 3, { door: 1 }) },
    { storey: 1, walls: box(2, 2, 4, 3, { win: 2 }) },
    { storey: -1, walls: box(2, 2, 3, 3) },
  ], { cols: 20, rows: 15, grid: G });
  assert.deepEqual(r.plan.rooms.map((x) => [x.id, x.storey ?? 0]), [['r1', 0], ['ur1', 1], ['cr1', -1]]);
  assert.equal(r.plan.rooms[1].group, r.plan.rooms[0].group, 'upstairs is of the same building');
  assert.ok(r.plan.openings.some((o) => o.room === 'ur1' && o.kind === 'window'));
  assert.equal(r.walls.length, 6 + 6 + 4, 'the walls of every storey taken over');
});
