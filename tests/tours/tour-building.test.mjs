// The tour's buildings (tour-kit practiceBuilding and its pure parts): a practice box made into the Map painting bar's
// one-drag house (map-plan houseFrom + planDocuments), its walls known by part, its roof laid once, and a token stood
// inside so the roof fades for a step that shows the inside.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openingOn, practiceHouse, wallRole, withRoof, insideSpot, practiceBuilding, practiceRoom, practiceRoomBox, insideView, PRACTICE_ROOM, pathAround, doorWay, removePiece, removeBuilding } from '../../scripts/tours/tour-kit.mjs';
import { planDocuments } from '../../scripts/engines/mapbuild/map-plan.mjs';
import { fakeWorld } from '../helpers/tour-world.mjs';
import { fakeHand } from '../helpers/tour-chapter-checks.mjs';

const BOX = Object.freeze({ x: 1900, y: 500, w: 800, h: 600 });

test('openingOn: at counts from the west or north end, turned into planDocuments\' clockwise count', () => {
  // North and east are counted the map's way already.
  assert.deepEqual(openingOn(BOX, { side: 'n', at: 200 }), { side: 'n', from: 200, to: 300 });
  assert.deepEqual(openingOn(BOX, { side: 'e', at: 300, kind: 'glass' }), { side: 'e', from: 300, to: 400, kind: 'glassWindow' });
  // South runs east to west and west south to north in planDocuments: the same square from the other end.
  assert.deepEqual(openingOn(BOX, { side: 's', at: 400 }), { side: 's', from: 300, to: 400 });
  assert.deepEqual(openingOn(BOX, { side: 'w', at: 100 }), { side: 'w', from: 400, to: 500 });
  // true: the side it is usually on, in the middle; a string is a kind; none at all is null.
  assert.deepEqual(openingOn(BOX, true), { side: 's', from: 350, to: 450 });
  assert.deepEqual(openingOn(BOX, 'glass', { side: 'e' }), { side: 'e', from: 250, to: 350, kind: 'glassWindow' });
  assert.equal(openingOn(BOX, false), null);
  assert.equal(openingOn(BOX, null), null);
  // Never wider than a third of a short side, and kept on the side.
  assert.deepEqual(openingOn({ x: 0, y: 0, w: 150, h: 150 }, true), { side: 's', from: 50, to: 100 });
  assert.deepEqual(openingOn(BOX, { side: 'n', at: 5000 }), { side: 'n', from: 700, to: 800 });
});

test('practiceHouse: houseFrom\'s house with only the door and window asked for, its roof, and the tag\'s id', () => {
  const house = practiceHouse(BOX, 'room', { material: 'dressed', door: { side: 's', at: 400 }, window: { side: 'e', at: 300, kind: 'glass' } });
  assert.equal(house.id, 'tour-room');
  assert.equal(house.material, 'dressed');
  assert.deepEqual(house.doors, [{ side: 's', from: 300, to: 400 }]);
  assert.deepEqual(house.windows, [{ side: 'e', from: 300, to: 400, kind: 'glassWindow' }], 'not a window in every long side');
  assert.deepEqual(house.roof, {});
  assert.equal(practiceHouse(BOX, 'x', { roof: false }).roof, false);
  assert.deepEqual(practiceHouse(BOX, 'x', { door: false }).doors, []);
  assert.equal(practiceHouse({ x: 0, y: 0, w: 50, h: 300 }, 'x'), null, 'under a square: no building');
  // Through planDocuments with nothing marked as built: one roof, the tag's id, no built prefix.
  const docs = planDocuments({ buildings: [house] }, { mark: false });
  assert.deepEqual(docs.roofs.map((r) => r.id), ['tour-room']);
  assert.ok(docs.walls.every((d) => d.flags.animater.material === 'dressed' && !d.flags.animater.built));
});

test('wallRole names each planned wall by its part, and the box walks round closed', () => {
  const house = practiceHouse(BOX, 'room', { door: { side: 's', at: 400 }, window: { side: 'e', at: 300, kind: 'glass' } });
  const { walls } = planDocuments({ buildings: [house] }, { mark: false });
  const roles = walls.map((d) => wallRole(d.c, d.flags.animater, BOX));
  assert.deepEqual(roles, ['n', 'e', 'window', 'e', 's', 'door', 's', 'w']);
  const door = walls[roles.indexOf('door')];
  assert.deepEqual([Math.min(door.c[0], door.c[2]), Math.max(door.c[0], door.c[2]), door.c[1]], [2300, 2400, 1100], 'the door square counted from the west');
  const length = walls.reduce((n, { c: [x0, y0, x1, y1] }) => n + Math.hypot(x1 - x0, y1 - y0), 0);
  assert.equal(length, 2 * (800 + 600));
  // A breach's split-off piece of the west wall is still the west wall.
  assert.equal(wallRole([1900, 1100, 1900, 900], { breakWall: { breachOf: 'w1' } }, BOX), 'w');
});

test('withRoof adds a roof once, replaces its own when it changed, and says null when it is there as it is', () => {
  const theirs = { id: 'gm-1', x: 0, y: 0, w: 100, h: 100 }, ours = { id: 'tour-room', x: 1900, y: 500, w: 800, h: 600 };
  const one = withRoof([theirs], ours);
  assert.deepEqual(one, [theirs, ours]);
  assert.equal(withRoof(one, { ...ours }), null, 'nothing to write');
  assert.deepEqual(withRoof(one, { ...ours, w: 900 }), [theirs, { ...ours, w: 900 }], 'its own replaced, not a second');
  assert.deepEqual(withRoof(undefined, ours), [ours]);
});

test('insideSpot is the square holding the box\'s middle', () => {
  assert.deepEqual(insideSpot(BOX), { x: 2300, y: 800 });
  assert.deepEqual(insideSpot({ x: 0, y: 0, w: 100, h: 100 }), { x: 0, y: 0 });
});

test('practiceBuilding: tagged walls, its floor and roof region, the roof written once; a part already there is not made again', async () => {
  const w = fakeWorld();
  try {
    const flags = { door: { breakWall: { material: 'wood' } }, w: { breakWall: { wall: 'yes', wallMaterial: 'wood' } } };
    const a = await practiceBuilding(w.ctx, 'inn', BOX, { material: 'brick', window: 'glass', flags });
    assert.ok(a.walls.every((d) => d.flags.animater.tourPiece === 'inn' && d.flags.animater.material === 'brick'));
    assert.equal(a.parts.door.length, 1);
    assert.deepEqual(a.parts.door[0].flags.animater.breakWall, { material: 'wood' });
    assert.deepEqual(a.parts.w[0].flags.animater.breakWall, { wall: 'yes', wallMaterial: 'wood' });
    assert.equal(a.parts.n[0].flags.animater.breakWall, undefined, 'only the parts asked for');
    assert.equal(a.region.name, 'Practice roof');
    assert.equal(a.region.behaviors[0].type, 'suppressWeather');
    assert.equal(a.floor.flags.animater.tourPiece, 'inn-floor');
    assert.equal(a.floor.flags.animater.texture, 'on');
    assert.deepEqual(w.scene.flags.animater.roofs.map((r) => r.id), ['tour-inn']);
    const made = w.made.length, updates = [];
    const update = w.scene.update;
    w.scene.update = async (c) => { updates.push(c); return update.call(w.scene, c); };
    const b = await practiceBuilding(w.ctx, 'inn', BOX, { material: 'brick', window: 'glass', flags });
    assert.equal(w.made.length, made, 'nothing made a second time');
    assert.deepEqual(updates, [], 'the roof is there as it is: not written again');
    assert.deepEqual(b.walls.map((d) => d.id), a.walls.map((d) => d.id));
    assert.equal(b.region, a.region);
    // Open to the sky: no roof, no roof region, no floor.
    const shed = await practiceBuilding(w.ctx, 'shed', { x: 0, y: 0, w: 300, h: 300 }, { roof: false, door: false });
    assert.equal(shed.region, null);
    assert.equal(shed.floor, null);
    assert.equal(shed.roof, null);
    assert.equal(w.scene.flags.animater.roofs.length, 1);
    assert.equal(await practiceBuilding({}, 'x', BOX), null, 'no scene: nothing');
  } finally { w.restore(); }
});

test('practiceRoom: its door and window on their squares, a part lost to a breach found by its original', async () => {
  const w = fakeWorld();
  try {
    globalThis.canvas.dimensions = { sceneRect: { x: 300, y: 200, width: 3000, height: 1800 }, size: 100 };
    const box = practiceRoomBox(), { left, top, right, bottom, door, window: pane } = PRACTICE_ROOM;
    assert.deepEqual(box, { x: 300 + left * 100, y: 200 + top * 100, w: (right - left) * 100, h: (bottom - top) * 100 });
    const walls = await practiceRoom(w.ctx);
    const xs = walls.door.c.filter((_, i) => i % 2 === 0).sort((p, q) => p - q);
    assert.deepEqual(xs, [300 + door * 100, 300 + (door + 1) * 100], 'the door on its square of the south wall');
    assert.deepEqual([walls.window.c[1], walls.window.c[3]], [200 + pane * 100, 200 + (pane + 1) * 100], 'the window on its square of the east wall');
    // A breach split a piece off the west wall: the next stage still hands back the original.
    await w.scene.createEmbeddedDocuments('Wall', [{ c: [box.x, box.y + 300, box.x, box.y], flags: { animater: { ...walls['room-w'].flags.animater, breakWall: { breachOf: walls['room-w'].id } } } }]);
    const again = await practiceRoom(w.ctx);
    assert.equal(again['room-w'], walls['room-w']);
    // Open to the sky when asked: no roof laid.
    const w2 = fakeWorld();
    try {
      globalThis.canvas.dimensions = { sceneRect: { x: 300, y: 200, width: 3000, height: 1800 }, size: 100 };
      await practiceRoom(w2.ctx, { roof: false });
      assert.equal(w2.scene.flags.animater?.roofs, undefined);
      assert.equal(w2.scene.regions.length, 0);
    } finally { w2.restore(); }
  } finally { w.restore(); }
});

test('insideView stands Aria on the middle square and takes hold of her; release lets go, and walks her back when asked', async () => {
  const w = fakeWorld();
  try {
    const { hand } = fakeHand();
    const release = await insideView(w.ctx, { box: BOX }, { hand });
    assert.deepEqual([w.aria.x, w.aria.y], [2300, 800], 'under the roof');
    assert.equal(w.aria.object.controlled, true, 'held, so the painted roof fades');
    assert.equal(w.brute.object.controlled, false);
    await release();
    assert.equal(w.aria.object.controlled, false, 'let go: the roof is back');
    assert.deepEqual([w.aria.x, w.aria.y], [2300, 800], 'stays where she stood unless asked back');
    const again = await insideView(w.ctx, BOX, { name: 'Brute', at: { x: 2000, y: 600 } });
    assert.deepEqual([w.brute.x, w.brute.y], [2000, 600]);
    await again({ back: true });
    assert.deepEqual([w.brute.x, w.brute.y], [1500, 800], 'walked back');
    assert.equal(await insideView(w.ctx, BOX, { name: 'Nobody' }), null);
  } finally { w.restore(); }
});

// ---- walking in through the door, and a building or piece taken away again
test('pathAround: straight when that clears the box, else round its nearer corners half a square out', () => {
  assert.deepEqual(pathAround(BOX, { x: 1050, y: 850 }, { x: 1850, y: 850 }), [{ x: 1850, y: 850 }], 'to the west door: straight');
  // To the east door from the west: under the box (2054 px) beats over it (2194 px).
  assert.deepEqual(pathAround(BOX, { x: 1050, y: 850 }, { x: 2750, y: 850 }), [{ x: 1850, y: 1150 }, { x: 2750, y: 1150 }, { x: 2750, y: 850 }]);
  // Along a wall's outside, not through it.
  assert.deepEqual(pathAround(BOX, { x: 1850, y: 450 }, { x: 2750, y: 450 }), [{ x: 2750, y: 450 }]);
});

test('doorWay: the squares either side of a door wall, by the side it is on; null off the box', () => {
  assert.deepEqual(doorWay(BOX, [2700, 800, 2700, 900]), { out: { x: 2750, y: 850 }, into: { x: 2650, y: 850 }, side: 'e' });
  assert.deepEqual(doorWay(BOX, [2300, 1100, 2400, 1100]), { out: { x: 2350, y: 1150 }, into: { x: 2350, y: 1050 }, side: 's' });
  assert.equal(doorWay(BOX, [100, 100, 200, 100]), null);
});

test('insideView walks Aria round the walls to the door, opens it, steps in and shuts it; back walks her out the same way', async () => {
  const w = fakeWorld();
  try {
    const inn = await practiceBuilding(w.ctx, 'inn', BOX, { door: { side: 'e', at: 300 } });
    const door = inn.parts.door[0], swings = [];
    const update = door.update;
    door.update = async (c) => { swings.push(c.ds); return update.call(door, c); };
    const at = () => w.aria.updates.filter((u) => 'x' in u).map((u) => [u.x, u.y]);
    const release = await insideView(w.ctx, inn);
    assert.deepEqual(at(), [[1800, 1100], [2700, 1100], [2700, 800], [2600, 800], [2300, 800]], 'round the south wall, in at the east door');
    assert.deepEqual(swings, [1, 0], 'opened for her, shut behind her');
    await release({ back: true });
    assert.deepEqual(at().slice(5), [[2600, 800], [2700, 800], [2700, 1100], [1800, 1100], [1000, 800]], 'out of the door and back round');
    assert.deepEqual(swings, [1, 0, 1, 0]);
    // An open door is left as it is.
    w.aria.updates.length = 0;
    swings.length = 0;
    door.ds = 1;
    await insideView(w.ctx, inn);
    assert.deepEqual(swings, []);
  } finally { w.restore(); }
});

test('insideView with no door (a plain box with none on its edge) walks straight; a token inside already walks straight', async () => {
  const w = fakeWorld();
  try {
    await insideView(w.ctx, BOX);
    assert.deepEqual(w.aria.updates.filter((u) => 'x' in u).map((u) => [u.x, u.y]), [[2300, 800]]);
    w.aria.updates.length = 0;
    await insideView(w.ctx, BOX, { at: { x: 2000, y: 600 } });
    assert.deepEqual(w.aria.updates.filter((u) => 'x' in u).map((u) => [u.x, u.y]), [[2000, 600]], 'inside to inside');
  } finally { w.restore(); }
});

test('removePiece deletes only the practice scene\'s pieces with the tag; removeBuilding takes walls, floor, roof region and painted roof', async () => {
  const w = fakeWorld();
  try {
    await practiceBuilding(w.ctx, 'inn', BOX, { door: true });
    await practiceBuilding(w.ctx, 'shed', { x: 0, y: 0, w: 300, h: 300 });
    const gm = { flags: { animater: { tourPiece: 'other' } } };
    await w.scene.createEmbeddedDocuments('Region', [gm]);
    assert.deepEqual(await removePiece(w.ctx, 'Region', 'nothing'), []);
    assert.deepEqual(await removePiece({}, 'Region', 'inn-floor'), [], 'no scene: nothing');
    await removeBuilding(w.ctx, 'inn');
    const tags = (list) => list.map((d) => d.flags?.animater?.tourPiece);
    assert.ok(!tags(w.scene.walls).some((t) => t === 'inn'), 'its walls gone');
    assert.ok(tags(w.scene.walls).includes('shed'), 'the other building stands');
    assert.deepEqual(tags(w.scene.regions).sort(), ['other', 'shed-floor', 'shed-roof']);
    assert.deepEqual(w.scene.flags.animater.roofs.map((r) => r.id), ['tour-shed']);
    // The practice room's parts (room-n, door, window...) are known without this play having built it.
    const w2 = fakeWorld();
    try {
      await w2.scene.createEmbeddedDocuments('Wall', [{ c: [0, 0, 100, 0], flags: { animater: { tourPiece: 'room-n' } } }, { c: [0, 0, 0, 100], flags: { animater: { tourPiece: 'door' } } }]);
      await removeBuilding(w2.ctx, 'room');
      assert.equal(w2.scene.walls.length, 0);
    } finally { w2.restore(); }
  } finally { w.restore(); }
});
