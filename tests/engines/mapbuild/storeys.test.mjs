import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanPlan, sharedWalls, wallRuns, planDocuments, roofsOf, fits, standsOver, stairsFit, storeyOf, tiered, styleOf, CELLAR, withStairs, withStairsMoved, withoutStairs, stairsOn, withNewRoom, withStoreys, storeyLevels, planFromBuildings, itemBox, withRoom, withoutRoom, withStairsTurned, withStairsLength, stairSquares, stairBox, flightFits, stairsAt, stairsTileOf } from '../../../scripts/engines/mapbuild/room-plan.mjs';
import { buildPlan } from '../../../scripts/engines/mapbuild/map-presets.mjs';
import { HOUSE_STYLES } from '../../../scripts/engines/mapbuild/house-styles.mjs';

// A cottage of two ground rooms (0..8 x 0..4), a loft over the first, a cellar under the second.
const house = (extra = {}) => cleanPlan({
  cols: 20, rows: 12,
  rooms: [
    { id: 'a', kind: 'home', x: 0, y: 0, w: 4, h: 4, group: 'g' },
    { id: 'b', kind: 'kitchen', x: 4, y: 0, w: 4, h: 4, group: 'g' },
    { id: 'up', kind: 'bedroom', x: 0, y: 0, w: 4, h: 4, group: 'g', storey: 1 },
    { id: 'down', kind: 'storeroom', x: 4, y: 0, w: 4, h: 4, group: 'g', storey: -1 },
  ],
  openings: [{ room: 'down', side: 'e', kind: 'window' }, { room: 'up', side: 'n', kind: 'window' }],
  groups: { g: { style: HOUSE_STYLES[0] } },
  stairs: [{ x: 1, y: 1, to: 1 }, { x: 5, y: 1, to: -1 }, { x: 1, y: 1, to: 1 }, { x: -3, y: 1 }],
  ...extra,
});

test('a room keeps its storey; stairs are kept once a square, off the map they go', () => {
  const p = house();
  assert.deepEqual(p.rooms.map(storeyOf), [0, 0, 1, -1]);
  assert.equal('storey' in p.rooms[0], false, 'the ground storey is left out');
  assert.deepEqual(p.stairs.map((s) => [s.x, s.y, s.to]), [[1, 1, 1], [5, 1, -1]]);
  assert.equal(tiered(p), true);
  assert.equal(tiered(cleanPlan({ rooms: [{ id: 'a', x: 0, y: 0, w: 3, h: 3 }] })), false);
  assert.equal(cleanPlan({ rooms: [{ id: 'a', x: 0, y: 0, w: 3, h: 3, storey: 7 }] }).rooms[0].storey, undefined);
});

test('rooms overlap only across storeys, and a storey above or below stands inside the ground rooms', () => {
  const p = house();
  assert.equal(fits(p, p.rooms[2]), true, 'the loft over the ground room fits');
  assert.equal(fits(p, { ...p.rooms[2], x: 6 }), false, 'hanging past the walls');
  assert.equal(standsOver(p, { ...p.rooms[2], x: 2, w: 6 }), true, 'over both ground rooms');
  assert.equal(fits(p, { ...p.rooms[0], x: 2 }), false, 'two ground rooms on one another');
  assert.equal(stairsFit(p, 1, 1, 1), true);
  assert.equal(stairsFit(p, 6, 1, 1), false, 'nothing upstairs there');
});

test('walls are shared on one storey only; a cellar has no windows and is stone', () => {
  const p = house();
  const segs = sharedWalls(p);
  assert.deepEqual(segs.map((s) => s.key), ['a|b']);
  const runs = wallRuns(p, segs);
  assert.equal(runs.some((r) => r.room.id === 'down' && r.kind === 'window'), false);
  assert.equal(runs.some((r) => r.room.id === 'up' && r.kind === 'window'), true);
  assert.equal(styleOf(p, p.rooms[3]).walls, CELLAR.walls);
  assert.equal(styleOf(p, p.rooms[3]).floor, CELLAR.floor);
  assert.notEqual(styleOf(p, p.rooms[0]).walls, CELLAR.walls);
});

test('the roof goes over the top storey; a one-storey wing keeps its own roof; a cellar has none', () => {
  const roofs = roofsOf(house());
  const cover = (x, y) => roofs.filter((r) => x * 100 >= r.x && x * 100 < r.x + r.w && y * 100 >= r.y && y * 100 < r.y + r.h);
  assert.ok(roofs.some((r) => r.id.includes('up')), 'a roof over the loft');
  assert.equal(cover(1, 1).length, 1, 'one roof over the loft square, not the ground room under it too');
  assert.equal(cover(5, 1).length, 1, 'the kitchen wing keeps its roof');
  assert.equal(roofs.some((r) => r.id.includes('down')), false);
  const flat = roofsOf(cleanPlan({ ...house(), rooms: house().rooms.filter((r) => !storeyOf(r)), stairs: [] }));
  assert.equal(flat.length, 1, 'with no storeys, the house is one roof as before');
});

test('everything painted says its storey; stairs are a Change level region on both', () => {
  const p = house();
  p.rooms[0].items = [{ id: 'i1', what: 'crate', fx: 0.5, fy: 0.5 }];
  p.rooms[2].items = [{ id: 'i1', what: 'bed', fx: 0.5, fy: 0.5 }];
  const docs = planDocuments(p);
  const storeys = (list) => [...new Set(list.map((d) => d.flags.animater.storey))].sort();
  assert.deepEqual(storeys(docs.walls), [-1, 0, 1]);
  assert.deepEqual(storeys(docs.regions.filter((r) => r.flags.animater.planRoom)), [-1, 0, 1]);
  const stairs = docs.regions.filter((r) => r.flags.animater.planStairs);
  assert.equal(stairs.length, 2);
  assert.deepEqual(stairs.map((s) => s.flags.animater.stairs), [[0, 1], [0, -1]]);
  assert.equal(stairs[0].behaviors[0].type, 'changeLevel');
  assert.deepEqual(docs.regions.filter((r) => r.flags.animater.decor).map((r) => r.flags.animater.storey), [0, 1], 'things laid a storey each');
  const flat = planDocuments(cleanPlan({ rooms: [{ id: 'a', kind: 'home', x: 0, y: 0, w: 4, h: 4 }] }));
  assert.equal(flat.walls.some((w) => 'storey' in w.flags.animater), false, 'a plan without storeys paints as before');
});

test('stairs go in where both storeys have a room, move only to such a square, and come out', () => {
  const p = house({ stairs: [] });
  assert.equal(withStairs(p, 6.4, 2.2, 1).id, null, 'no loft over the kitchen');
  const made = withStairs(p, 2.7, 3.1, 1);
  assert.deepEqual(made.plan.stairs.map((s) => [s.x, s.y, s.to]), [[2, 3, 1]]);
  assert.equal(withStairs(made.plan, 2, 3, 1).id, null, 'one stair a square');
  assert.equal(withStairsMoved(made.plan, made.id, 6, 1), made.plan, 'not where nothing is upstairs');
  assert.deepEqual(withStairsMoved(made.plan, made.id, 0, 0).stairs[0], { id: made.id, x: 0, y: 0, to: 1 });
  assert.equal(stairsOn(made.plan, -1).length, 0, 'not seen from the cellar');
  assert.equal(withoutStairs(made.plan, made.id).stairs.length, 0);
});

test('a room drawn upstairs joins the building under it', () => {
  const p = house({ rooms: house().rooms.filter((r) => !storeyOf(r)) });
  const next = withNewRoom(p, { x: 4, y: 0, w: 4, h: 4 }, 'bedroom', 3, { storey: 1 });
  assert.equal(next.rooms.at(-1).storey, 1);
  assert.equal(next.rooms.at(-1).group, 'g');
  assert.equal(withNewRoom(p, { x: 9, y: 0, w: 3, h: 3 }, 'bedroom', 3, { storey: 1 }), null, 'not over bare ground');
});

test('a built map gets upstairs and cellars by the same seed, each with stairs that fit', () => {
  const built = buildPlan('village', { x: 0, y: 0, width: 4000, height: 3000, grid: 100, seed: 7 });
  const { plan } = planFromBuildings(built, { ox: 0, oy: 0, grid: 100, cols: 40, rows: 30 });
  assert.equal(withStoreys(plan, {}).rooms.length, plan.rooms.length, 'none asked, none made');
  const most = withStoreys(plan, { upstairs: 'most', cellars: 'most', seed: 7 });
  assert.ok(most.rooms.some((r) => r.storey === 1) && most.rooms.some((r) => r.storey === -1));
  assert.ok(most.rooms.filter((r) => storeyOf(r)).every((r) => standsOver(most, r)));
  assert.ok(most.stairs.length > 0 && most.stairs.every((s) => flightFits(most, s)));
  assert.ok(most.stairs.some((s) => s.len === 2), 'long flights where two free squares lie in a row');
  assert.deepEqual(withStoreys(plan, { upstairs: 'most', cellars: 'most', seed: 7 }), most, 'same seed, same storeys');
  const onThing = (st) => stairSquares(st).some(([x, y]) => most.rooms.filter((r) => (storeyOf(r) === 0 || storeyOf(r) === st.to) && x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h).some((r) => r.items.some((it) => { const b = itemBox(r, it); return Math.abs(b.x - (x + 0.5)) < b.w / 2 && Math.abs(b.y - (y + 0.5)) < b.h / 2; })));
  assert.equal(most.stairs.filter(onThing).length, 0, 'no stairs on a bed or a barrel');
  assert.ok(most.rooms.filter((r) => r.storey === 1).every((r) => r.items.some((it) => it.what === 'candles')), 'candles burn in every room upstairs');
  assert.ok(planDocuments(most).lights.some((l) => l.flags.animater.storey === 1), 'and give a light upstairs');
  assert.ok(most.openings.some((o) => most.rooms.find((r) => r.id === o.room)?.storey === 1 && o.kind === 'window'), 'windows upstairs');
});

test('storeys go on Levels: the ground one found, upstairs above it, a cellar below; ours used again', () => {
  const ground = { id: 'L0', elevation: { bottom: 0, top: 20 }, flags: {} };
  const first = storeyLevels([ground], { need: [0, 1, -1], distance: 5 });
  assert.equal(first.ground.id, 'L0');
  assert.deepEqual(first.create.map((l) => [l.name, l.elevation.bottom, l.elevation.top]), [['Upstairs', 20, 30], ['Cellar', -10, 0]]);
  const again = storeyLevels([{ ...ground, flags: { animater: { storey: 0 } } }, { id: 'U', elevation: { bottom: 20, top: 30 }, flags: { animater: { storey: 1 } } }], { need: [1], current: 'U' });
  assert.equal(again.ground.id, 'L0', 'viewing upstairs, the ground is still the ground');
  assert.equal(again.create.length, 0);
  assert.equal(again.ids[1], 'U');
});

test('Build a map offers Upstairs and Cellars, keeping the last pick', async () => {
  const { mapBuilderHtml } = await import('../../../scripts/shell/map-builder.mjs');
  const html = mapBuilderHtml({ last: { upstairs: 'most' } });
  assert.match(html, /name="upstairs"/);
  assert.match(html, /name="cellars"/);
  assert.match(html, /<option value="most" selected>Most buildings<\/option>/);
});

test('stairs are drawn with our own picture on both storeys: up from below, down from above', async () => {
  const { stairsTileOf, STAIRS_ART } = await import('../../../scripts/engines/mapbuild/room-plan.mjs');
  const docs = planDocuments(house());
  assert.deepEqual(docs.stairs.map((s) => [s.stairs, s.storey, s.goes]), [['st1', 0, 'up'], ['st1', 1, 'down'], ['st2', 0, 'down'], ['st2', -1, 'up']]);
  const tile = stairsTileOf(docs.stairs[1], { level: 'U', elevation: 20 });
  assert.equal(tile.texture.src, STAIRS_ART.down);
  assert.deepEqual(tile.levels, ['U']);
  assert.equal(tile.elevation, 20);
  assert.equal(tile.flags.animater.planStairs, 'st1');
});

test('a ground room moved or resized takes its storeys and stairs along; taken away, they go with it', () => {
  const p = house();
  const moved = withRoom(p, 'a', { x: 0, y: 5 });
  assert.ok(moved, 'the room moves');
  assert.deepEqual(['up', 'down'].map((id) => { const r = moved.rooms.find((x) => x.id === id); return [r.x, r.y]; }), [[0, 5], [4, 0]], 'the loft over it goes along; the cellar under the other room stays');
  assert.deepEqual(moved.stairs.map((s) => [s.x, s.y]), [[1, 6], [5, 1]]);
  const grown = withRoom(p, 'b', { w: 5 });
  assert.equal(grown.rooms.find((r) => r.id === 'down').w, 5, 'the cellar its own size grows with it');
  const gone = withoutRoom(p, 'a');
  assert.deepEqual(gone.rooms.map((r) => r.id), ['b', 'down']);
  assert.deepEqual(gone.stairs.map((s) => s.id), ['st2']);
});

test('stairs turn a quarter at a time, and their picture turns with them', () => {
  let p = house();
  p = withStairsTurned(p, 'st1');
  assert.equal(p.stairs[0].turn, 1);
  assert.equal(cleanPlan(p).stairs[0].turn, 1, 'kept');
  assert.deepEqual(planDocuments(p).stairs.filter((s) => s.stairs === 'st1').map((s) => s.rotation), [90, 90]);
  for (let i = 0; i < 3; i++) p = withStairsTurned(p, 'st1');
  assert.equal('turn' in p.stairs[0], false, 'round again to rising north');
});

test('a flight can be two squares long: inside one room on both storeys, drawn and painted two squares', () => {
  let p = house();
  p = withStairsLength(p, 'st1');
  const st = p.stairs[0];
  assert.equal(st.len, 2);
  assert.equal(cleanPlan(p).stairs[0].len, 2, 'kept');
  assert.deepEqual(stairSquares(st), [[1, 1], [1, 0]], 'rising north from its own square');
  assert.equal(stairsAt(p, 1.5, 0.5)?.id, 'st1', 'found by either square');
  const docs = planDocuments(p, { ox: 0, oy: 0 });
  const region = docs.regions.find((r) => r.flags.animater.planStairs === 'st1');
  assert.deepEqual([region.shapes[0].x, region.shapes[0].y, region.shapes[0].width, region.shapes[0].height], [100, 0, 100, 200]);
  const tiles = docs.stairs.filter((s) => s.stairs === 'st1').map((s) => stairsTileOf(s));
  assert.deepEqual(tiles.map((t) => [t.x, t.y, t.width, t.height]), [[150, 100, 100, 200], [150, 100, 100, 200]], 'one picture over both squares, round its middle');
  assert.ok(tiles.every((t) => /-long.svg$/.test(t.texture.src)));
  // Turned east it covers (1,1),(2,1); a long flight never runs through a wall into the next room.
  p = withStairsTurned(p, 'st1');
  assert.deepEqual(stairSquares(p.stairs[0]), [[1, 1], [2, 1]]);
  assert.equal(flightFits(p, { ...p.stairs[0], x: 3 }), false, 'from the loft square by the wall into the kitchen');
  assert.equal(withStairsMoved(p, 'st1', 3, 1), p, 'so it cannot be moved there');
  assert.equal(flightFits(p, { ...p.stairs[0], x: 0, y: 3, turn: 2 }), false, 'nor out of the house');
  // At the room's edge, turning skips the ways it does not fit.
  let edge = cleanPlan({ ...house(), stairs: [{ id: 's', x: 3, y: 3, to: 1, len: 2 }] });
  assert.deepEqual(stairSquares(edge.stairs[0]), [[3, 3], [3, 2]]);
  edge = withStairsTurned(edge, 's');
  assert.equal(edge.stairs[0].turn, 3, 'east and south run out of the room: on to west');
  // Short again; and a room shrunk under a long flight makes it short rather than lose it.
  assert.equal('len' in withStairsLength(p, 'st1').stairs[0], false);
  const big = cleanPlan({ ...house(), stairs: [{ id: 's', x: 0, y: 1, to: 1, len: 2, turn: 2 }] });
  const shrunk = withRoom(big, 'a', { x: 0, y: 0, w: 4, h: 2 });
  assert.ok(shrunk, 'the room shrank');
  assert.equal(shrunk.stairs.length, 1);
  assert.ok(flightFits(shrunk, shrunk.stairs[0]));
});
