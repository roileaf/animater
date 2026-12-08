import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanPlan, sharedWalls, doorGap, wallRuns, planDocuments, planFromBuildings, roofsOf, isPlanRoof, withOpeningAt, withOpeningTurned, withOpeningSlid, openingSpot, withGroup, withRoom, withNewRoom, withDoorTurned, withDoorSlid, withoutRoom, withKind, withItemAdded, withoutItem, resized, hitAt, itemBox, faPieceFor, tileOf, planSig, planChanges, LEAST_ROOM } from '../../../scripts/engines/mapbuild/room-plan.mjs';
import { buildPlan } from '../../../scripts/engines/mapbuild/map-presets.mjs';
import { faThings } from '../../../scripts/engines/mapbuild/fa-things.mjs';
import { HOUSE_STYLES } from '../../../scripts/engines/mapbuild/house-styles.mjs';

const two = () => cleanPlan({ cols: 20, rows: 12, grid: 100, rooms: [{ id: 'a', kind: 'guardroom', x: 1, y: 1, w: 4, h: 4 }, { id: 'b', kind: 'prison', x: 5, y: 1, w: 3, h: 4 }], doors: { 'a|b': { kind: 'door', t: 0.5 } } });

test('a plan is made sound: small rooms, repeated ids, unknown kinds and doors out', () => {
  const p = cleanPlan({ rooms: [{ id: 'a', x: 0, y: 0, w: 1, h: 5 }, { id: 'b', kind: 'nope', x: 0, y: 0, w: 3, h: 3 }, { id: 'b', x: 9, y: 9, w: 3, h: 3 }], doors: { 'a|b': { kind: 'gate' }, bad: { kind: 'door' } } });
  assert.deepEqual(p.rooms.map((r) => [r.id, r.kind]), [['b', 'storeroom']]);
  assert.deepEqual(p.doors, {});
  assert.equal(p.fa, true);
});

test('two rooms side by side share one wall, with its door where it was put', () => {
  const [s] = sharedWalls(two());
  assert.equal(s.key, 'a|b'); assert.equal(s.vert, true); assert.equal(s.at, 5); assert.deepEqual([s.s0, s.s1], [1, 5]);
  assert.deepEqual(doorGap(s), [2.5, 3.5]);
  assert.deepEqual(doorGap(s, { kind: 'open', t: 0.5 }), [1, 5]);
});

test('the walls: rock round both, the shared one cut for its door, nothing for an archway', () => {
  const doors = (p) => wallRuns(p).filter((r) => r.kind === 'door').length;
  assert.equal(doors(two()), 1);
  const open = withDoorTurned(two(), 'a|b');
  assert.equal(open.doors['a|b'].kind, 'open');
  assert.equal(doors(open), 0);
  assert.ok(!wallRuns(open).some((r) => r.vert && r.at === 5));
  const shut = withDoorTurned(open, 'a|b');
  assert.equal(shut.doors['a|b'].kind, 'wall');
  assert.equal(withDoorTurned(shut, 'a|b').doors['a|b'].kind, 'door');
});

test('a door slides along its wall, and stays a square inside it', () => {
  const p = withDoorSlid(two(), 'a|b', 1), [s] = sharedWalls(p);
  assert.deepEqual(doorGap(s), [4, 5]);
});

test('painting makes painted walls with real doors, a floor a room and the things in a decorations region', () => {
  const d = planDocuments(withNewRoom(cleanPlan({ ...two(), style: HOUSE_STYLES.find((s) => s.id === 'keep') }), { x: 10, y: 1, w: 3, h: 3 }, 'library'));
  const door = d.walls.find((w) => w.door === 1);
  assert.equal(door.flags.animater.door, 'banded');
  assert.ok(d.walls.every((w) => w.flags.animater.built && w.flags.animater.fromPlan && w.flags.animater.material === 'dressed'));
  const floors = d.regions.filter((r) => r.flags.animater.planRoom);
  assert.equal(floors.length, 3);
  assert.equal(floors[0].flags.animater.textureStyles.stone, 'flagstones');
  assert.ok(d.regions.at(-1).flags.animater.decor.brushed.length > 0);
});

test('a room moves and grows only where it fits', () => {
  const p = two();
  assert.equal(withRoom(p, 'b', { x: 3 }), null);
  assert.equal(withRoom(p, 'b', { x: 18 }), null);
  assert.equal(withRoom(p, 'b', { x: 9 }).rooms[1].x, 9);
  assert.deepEqual(resized({ x: 1, y: 1, w: 4, h: 4 }, { w: true }, 3, 0), { x: 3, y: 1, w: LEAST_ROOM, h: 4 });
  assert.deepEqual(resized({ x: 1, y: 1, w: 4, h: 4 }, { s: true, e: true }, 2, 1), { x: 1, y: 1, w: 6, h: 5 });
});

test('a new room on bare rock is furnished for what it is; a room taken away takes its doors', () => {
  const p = withNewRoom(two(), { x: 1, y: 6, w: 5, h: 4 }, 'library');
  assert.equal(p.rooms.at(-1).id, 'r3');
  assert.ok(p.rooms.at(-1).items.some((it) => it.what === 'bookshelf'));
  assert.equal(withNewRoom(two(), { x: 2, y: 2, w: 3, h: 3 }), null);
  assert.deepEqual(withoutRoom(two(), 'b').doors, {});
});

test('things are added, taken out and refurnished', () => {
  const { plan, id } = withItemAdded(two(), 'a', { fa: 'Chest', look: 'Dark' });
  const it = plan.rooms[0].items.find((x) => x.id === id);
  assert.equal(it.fa, 'Chest');
  assert.equal(withoutItem(plan, 'a', id).rooms[0].items.some((x) => x.id === id), false);
  assert.ok(withKind(two(), 'a', 'crypt').rooms[0].items.length > 0);
});

test('what is under the pointer: a shared wall, a thing, a side, a room, bare rock', () => {
  const { plan } = withItemAdded(two(), 'a', { what: 'barrel', fx: 0.5, fy: 0.5 });
  assert.equal(hitAt(plan, 5.05, 3).type, 'wall');
  assert.equal(hitAt(plan, 3, 3).type, 'item');
  const e = hitAt(plan, 1.05, 4.95);
  assert.equal(e.type, 'edge'); assert.ok(e.edges.w && e.edges.s);
  assert.equal(hitAt(plan, 2, 1.8).type, 'room');
  assert.equal(hitAt(plan, 15, 9).type, 'bare');
});

test('a thing stays inside its room however it was moved', () => {
  const b = itemBox({ x: 0, y: 0, w: 4, h: 4 }, { fx: 1, fy: 0, turn: 0 }, [2, 1]);
  assert.deepEqual([b.x, b.y], [3, 0.5]);
});

const reached = (p) => {
  const reach = new Set([p.rooms[0].id]);
  for (let n = 0; n < p.rooms.length; n++) for (const [k, d] of Object.entries(p.doors)) { const [a, b] = k.split('|'); if (d.kind !== 'wall' && (reach.has(a) || reach.has(b))) { reach.add(a); reach.add(b); } }
  return reach.size;
};

test('a built dungeon becomes a plan: its rooms, the doors between them and its way in', () => {
  const built = buildPlan('dungeon', { x: 0, y: 0, width: 3000, height: 2000, grid: 100, seed: 87938 });
  const { plan: p, used, things } = planFromBuildings(built, { cols: 30, rows: 20 });
  assert.deepEqual(used, ['b0']);
  assert.equal(p.rooms.length, built.layout.rooms.length);
  assert.deepEqual(p.rooms.map((r) => r.kind).sort(), built.layout.rooms.map((r) => r.kind).sort());
  assert.equal(p.openings.filter((o) => o.kind === 'door').length, 1);
  assert.equal(things.size, built.things.filter((t) => t.x > 200 && t.x < 2800 && t.y > 200 && t.y < 1800).length);
  // (Every room can be reached: the doors join them all up. A dungeon has no roof.)
  assert.equal(reached(p), p.rooms.length);
  assert.equal(roofsOf(p).length, 0);
});

test('every built map with buildings becomes a plan: each building its own style, roof, doors and windows', () => {
  for (const preset of ['village', 'inn', 'farm', 'harbour', 'graveyard']) {
    const built = buildPlan(preset, { x: 0, y: 0, width: 4000, height: 3000, grid: 100, seed: 7 });
    const { plan: p, used } = planFromBuildings(built, { cols: 40, rows: 30 });
    assert.ok(used.length > 0, preset);
    assert.equal(Object.keys(p.groups).length, used.length, preset);
    for (const id of used) {
      const b = built.buildings.find((x) => x.id === id), g = p.groups[`g${id}`];
      assert.equal(g.style.walls, b.material, preset);
      assert.equal(p.openings.filter((o) => p.rooms.find((r) => r.id === o.room).group === `g${id}` && o.kind === 'window').length, b.windows.length, `${preset} ${id} windows`);
    }
    const d = planDocuments(p);
    const win = d.walls.filter((w) => w.flags.animater.window);
    assert.ok(win.length > 0 && win.every((w) => w.flags.animater.windowOpen === false && !w.door), preset);
    assert.equal(d.roofs.length, used.filter((id) => built.buildings.find((x) => x.id === id).roof !== false).length, preset);
    assert.ok(d.roofs.every(isPlanRoof), preset);
  }
  // (A round building, or a ruin with a side open to the sky, stays as it was built.)
  const ruin = buildPlan('ruin', { x: 0, y: 0, width: 4000, height: 3000, grid: 100, seed: 1 });
  const left = planFromBuildings(ruin, { cols: 40, rows: 30 });
  assert.ok(left.used.every((id) => !ruin.buildings.find((b) => b.id === id).open.length));
});

test('a window goes in a picked room\'s outside wall, becomes a door, then goes; never in a shared wall', () => {
  const p = two();
  assert.equal(openingSpot(p, p.rooms[0], 'e', 3), null);
  const { plan, id } = withOpeningAt(p, 'a', 'n', 2.2);
  assert.ok(id);
  const run = wallRuns(plan).find((r) => r.key === `o:${id}`);
  assert.equal(run.kind, 'window'); assert.equal(run.at, 1); assert.deepEqual([run.s0, run.s1].map((v) => Math.round(v * 100) / 100), [1.7, 2.7]);
  assert.equal(withOpeningAt(plan, 'a', 'n', 2.5).id, null);
  const w = planDocuments(plan).walls.find((x) => x.flags.animater.window);
  assert.equal(w.flags.animater.window, 'shutterWindow');
  const door = withOpeningTurned(plan, id);
  assert.equal(door.openings[0].kind, 'door');
  assert.equal(planDocuments(door).walls.filter((x) => x.door === 1).length, 2);
  assert.equal(withOpeningTurned(door, id).openings.length, 0);
  assert.deepEqual(wallRuns(withOpeningSlid(plan, id, 1)).find((r) => r.key === `o:${id}`).s0, 4);
  assert.equal(hitAt(plan, 2.2, 1.02).type, 'opening');
  assert.equal(withoutRoom(plan, 'a').openings.length, 0);
});

test('a building is dressed in its own style; a new room joins the building it is put against', () => {
  const built = buildPlan('village', { x: 0, y: 0, width: 4000, height: 3000, grid: 100, seed: 7 });
  const { plan } = planFromBuildings(built, { cols: 40, rows: 30 });
  const [g1, g2] = Object.keys(plan.groups), keep = HOUSE_STYLES.find((s) => s.id === 'keep'), cave = HOUSE_STYLES.find((s) => s.id === 'cave');
  const dressed = withGroup(plan, g1, { style: keep });
  const d = planDocuments(dressed), mat = (gid) => new Set(d.walls.filter((w) => !w.door).map((w) => w.flags.animater.material).filter((m, i) => m && dressed.rooms.some((r) => r.group === gid)));
  assert.ok(mat(g1).has('dressed'));
  assert.equal(roofsOf(withGroup(plan, null, { style: cave })).length, 0);
  const r = dressed.rooms.find((x) => x.group === g2), side = withNewRoom(dressed, { x: r.x + r.w, y: r.y, w: 2, h: 2 }, 'bedroom');
  if (side) assert.equal(side.rooms.at(-1).group, g2);
  const alone = withNewRoom(cleanPlan({ cols: 20, rows: 12 }), { x: 2, y: 2, w: 3, h: 3 }, 'home', 1, { style: keep });
  assert.equal(alone.groups[alone.rooms[0].group].style.walls, 'dressed');
});

test('a plan kept before buildings and windows reads as one building with its way in a door', () => {
  const p = cleanPlan({ ...two(), v: 1, groups: undefined, openings: undefined, style: HOUSE_STYLES.find((s) => s.id === 'keep'), wayIn: { room: 'a', side: 'w', t: 0.5 } });
  assert.deepEqual(p.openings.map((o) => [o.room, o.side, o.kind]), [['a', 'w', 'door']]);
  assert.ok(p.rooms.every((r) => r.group === 'g0'));
  assert.equal(p.groups.g0.style.walls, 'dressed');
  assert.equal(roofsOf(p).length, 0);
});

test('a thing is laid as an FA piece in the style\'s materials, and tiles carry where they came from', () => {
  const things = faThings([
    { id: 'Furniture/Chest_Wood_Dark_A_1x1', name: 'Chest Wood Dark A 1x1', tier: 'free', grid: [1, 1] },
    { id: 'Furniture/Chest_Wood_Light_A_1x1', name: 'Chest Wood Light A 1x1', tier: 'free', grid: [1, 1] },
    { id: 'Decor/Barrel_A_1x1', name: 'Barrel A 1x1', tier: 'free', grid: [1, 1] },
  ]);
  const plan = cleanPlan({ ...two(), style: HOUSE_STYLES.find((s) => s.id === 'keep') });
  assert.equal(faPieceFor({ fa: 'Chest' }, plan, things).key, 'Dark');
  assert.equal(faPieceFor({ fa: 'Chest', look: 'Light' }, plan, things).key, 'Light');
  assert.equal(faPieceFor({ what: 'barrel' }, plan, things).name, 'Barrel');
  assert.equal(faPieceFor({ what: 'barrel' }, { ...plan, fa: false }, things), null);
  assert.equal(faPieceFor({ fa: 'Chest' }, plan, []), null);
  const d = planDocuments({ ...plan, rooms: [{ ...plan.rooms[0], items: [{ id: 'i1', fa: 'Chest', fx: 0.5, fy: 0.5 }] }] }, { fa: (it) => faPieceFor(it, plan, things) });
  assert.equal(d.pieces.length, 1);
  const tile = tileOf(d.pieces[0], 'fa/chest.webp');
  assert.equal(tile.texture.src, 'fa/chest.webp');
  assert.ok(tile.flags.animater.built && tile.flags.animater.fromPlan);
  assert.equal(tile.width, 100);
});

test('a side is grabbed from inside its room, and only a sliver outside: a drag on the rock beside it draws a room', () => {
  const p = two();
  assert.equal(hitAt(p, 2, 5.08, { tol: 0.15, outside: 0.05 }).type, 'bare');
  assert.equal(hitAt(p, 2, 5.03, { tol: 0.15, outside: 0.05 }).type, 'edge');
  assert.equal(hitAt(p, 2, 4.9, { tol: 0.15, outside: 0.05 }).type, 'edge');
});

test('a side wins over a thing against it, and a thing on a rug is picked, not the rug', () => {
  let { plan } = withItemAdded(two(), 'a', { what: 'rug', fx: 0.5, fy: 0.5, size: 3.5 });
  ({ plan } = withItemAdded(plan, 'a', { what: 'barrel', fx: 0.5, fy: 0.5 }));
  assert.equal(hitAt(plan, 3, 3).item.what, 'barrel');
  assert.equal(hitAt(plan, 2.2, 3).item.what, 'rug');
  assert.equal(hitAt(plan, 1.1, 3).type, 'edge');
});

test('painting again keeps what was painted from the same data and remakes only what changed', () => {
  const first = planDocuments(two()), painted = planChanges({ Wall: first.walls, Region: first.regions }, {});
  assert.equal(painted.Wall.kept, 0);
  // What the scene now holds: the made ones, with an id each, one door the GM left open.
  const have = { Wall: painted.Wall.create.map((w, i) => ({ ...w, id: `w${i}`, ds: w.door ? 1 : 0 })), Region: painted.Region.create.map((r, i) => ({ ...r, id: `g${i}` })) };
  const same = planChanges({ Wall: first.walls, Region: first.regions }, have);
  assert.deepEqual([same.Wall.remove.length, same.Wall.create.length, same.Region.remove.length], [0, 0, 0]);
  const moved = planDocuments(withDoorSlid(two(), 'a|b', 0));
  const next = planChanges({ Wall: moved.walls, Region: moved.regions }, have);
  // (Only the shared wall's pieces change: the rock round both rooms stays, and the floors.)
  assert.ok(next.Wall.remove.length > 0 && next.Wall.remove.length < have.Wall.length);
  assert.equal(next.Region.remove.length, 0);
  assert.ok(next.Wall.create.every((w) => w.flags.animater.planSig === planSig(w)));
});

test('a building is roofed whole: one roof over a box of rooms, the fewest over any other shape, thin strips leaning on it', async () => {
  const { roofBoxes } = await import('../../../scripts/engines/mapbuild/room-plan.mjs');
  const room = (id, x, y, w, h) => ({ id, x, y, w, h });
  const box = roofBoxes([room('a', 0, 0, 4, 4), room('b', 4, 0, 4, 4), room('c', 0, 4, 8, 3)]);
  assert.deepEqual(box.map((b) => [b.x, b.y, b.w, b.h, b.rooms.length]), [[0, 0, 8, 7, 3]]);
  const ell = roofBoxes([room('a', 0, 0, 8, 4), room('b', 0, 4, 4, 5)]);
  assert.equal(ell.length, 2);
  assert.ok(ell.every((b) => !b.high), 'an L is two whole roofs');
  const lean = roofBoxes([room('a', 0, 0, 10, 6), room('b', 2, 6, 5, 2)]);
  assert.deepEqual(lean.map((b) => [b.x, b.y, b.w, b.h, b.high ?? null]), [[0, 0, 10, 6, null], [2, 6, 5, 2, 'north']]);
});

test('a roof too wide is two ridges side by side, cut on a room wall; a strip one square deep runs on under the eave', async () => {
  const { roofBoxes, roofsStale, ROOF_SPAN } = await import('../../../scripts/engines/mapbuild/room-plan.mjs');
  const room = (id, x, y, w, h) => ({ id, x, y, w, h });
  const wide = roofBoxes([room('a', 0, 0, 20, 7), room('b', 0, 7, 20, 9)]);
  assert.deepEqual(wide.map((b) => [b.x, b.y, b.w, b.h]), [[0, 0, 20, 7], [0, 7, 20, 9]], 'cut where the rooms meet');
  assert.ok(wide.every((b) => Math.min(b.w, b.h) <= ROOF_SPAN));
  const thin = roofBoxes([room('a', 0, 0, 10, 6), room('b', 0, 6, 6, 1)]);
  assert.deepEqual(thin.map((b) => [b.x, b.y, b.w, b.h, b.high ?? null, !!b.tuck]), [[0, 5, 6, 2, 'north', true], [0, 0, 10, 6, null, false]], 'tucked under, and laid first');
  const { plan } = planFromBuildings(buildPlan('village', { x: 0, y: 0, width: 4000, height: 3000, grid: 100, seed: 7 }), { cols: 40, rows: 30 });
  assert.ok(roofsOf(plan).length > 0);
  assert.equal(roofsStale(plan, roofsOf(plan)), false);
  assert.equal(roofsStale(plan, roofsOf(plan).map(({ sig, ...r }) => ({ ...r, w: r.w / 2 }))), true, 'roofs painted the old way are painted again');
});

test("a building whose roofs the GM changed by hand keeps them when the plan is painted again", async () => {
  const { planRoofs, roofsStale, roofGroup } = await import('../../../scripts/engines/mapbuild/room-plan.mjs');
  const { plan } = planFromBuildings(buildPlan('village', { x: 0, y: 0, width: 4000, height: 3000, grid: 100, seed: 7 }), { cols: 40, rows: 30 });
  const painted = roofsOf(plan);
  assert.ok(painted.length > 1 && painted.every((r) => typeof r.sig === 'string'));
  assert.deepEqual(planRoofs(plan, painted), painted, "nothing changed, the plan's own");
  const gid = roofGroup(painted[0]), edited = painted.map((r, i) => (i === 0 ? { ...r, kind: r.kind === 'thatch' ? 'slate' : 'thatch', x: r.x + 50 } : r));
  const kept = planRoofs(plan, edited);
  assert.ok(kept.some((r) => r.x === edited[0].x && r.kind === edited[0].kind), "the GM's roof stays");
  assert.equal(kept.filter((r) => roofGroup(r) === gid).length, painted.filter((r) => roofGroup(r) === gid).length);
  assert.equal(roofsStale(plan, edited), false, 'a hand change is not something to paint over');
  const old = painted.map(({ sig, ...r }) => ({ ...r, w: r.w + 100 }));
  assert.equal(roofsStale(plan, old), true, 'roofs painted before they were signed are painted again');
});

test('a plan roof taken off by hand stays off when the plan is painted again; cleared away, it is forgotten', async () => {
  const { planRoofs, roofsGone, roofsStale } = await import('../../../scripts/engines/mapbuild/room-plan.mjs');
  const { plan } = planFromBuildings(buildPlan('village', { x: 0, y: 0, width: 4000, height: 3000, grid: 100, seed: 7 }), { cols: 40, rows: 30 });
  const laid = roofsOf(plan);
  assert.ok(laid.length >= 2);
  const have = laid.slice(1); // the GM deleted the first
  const gone = roofsGone(laid.map((r) => r.id), have, []);
  assert.deepEqual(gone, [laid[0].id]);
  assert.deepEqual(planRoofs(plan, have, gone).map((r) => r.id), have.map((r) => r.id));
  assert.equal(roofsStale(plan, have, gone), false, 'nothing to repaint for it');
  assert.equal(roofsStale(plan, have), true, 'without remembering, it would come back');
  assert.deepEqual(roofsGone(have.map((r) => r.id), have, gone), gone, 'remembered across paints');
  assert.equal(roofsGone(undefined, have, undefined).length, 0, 'a scene painted before this remembers nothing');
});

test('a room can have a floor of its own: one we paint, or a ground picture of the GM\'s laid over its building\'s; cleared, it is its building\'s again', async () => {
  const { withRoomFloor } = await import('../../../scripts/engines/mapbuild/room-plan.mjs');
  const { floorChoices } = await import('../../../scripts/ui/plan-view-panel.mjs');
  const base = cleanPlan({ grid: 100, cols: 20, rows: 20, rooms: [{ id: 'r1', kind: 'home', x: 0, y: 0, w: 4, h: 4 }, { id: 'r2', kind: 'home', x: 4, y: 0, w: 4, h: 4 }] });
  const floorOf = (p, id) => planDocuments(p).regions.find((r) => r.flags.animater.planRoom === id).flags.animater;
  const marble = withRoomFloor(base, 'r1', 'stone:marble');
  assert.equal(floorOf(marble, 'r1').floor, 'stone'); assert.equal(floorOf(marble, 'r1').textureStyles.stone, 'marble');
  assert.deepEqual(floorOf(marble, 'r2'), floorOf(base, 'r2'), 'the room beside it keeps its building\'s');
  const mine = withRoomFloor(marble, 'r1', 'own:pics/planks.webp');
  assert.equal(floorOf(mine, 'r1').textureImage, 'pics/planks.webp'); assert.equal(floorOf(mine, 'r1').floor, 'stone', 'walked as the floor under it');
  assert.deepEqual(cleanPlan(mine).rooms[0], mine.rooms[0], 'kept when the plan is saved');
  assert.deepEqual(withRoomFloor(mine, 'r1', '').rooms[0], base.rooms[0]);
  assert.equal(cleanPlan({ ...base, rooms: [{ ...base.rooms[0], floor: 'lava:nonsense', floorImage: 'javascript:alert(1)' }] }).rooms[0].floor, undefined);
  assert.equal(withRoomFloor(base, 'r1', 'own:data:image/png;base64,x').rooms[0].floorImage, undefined);
  const choices = floorChoices('wood:planks', [{ url: 'pics/planks.webp', name: 'My planks' }]);
  assert.deepEqual(choices[0], ['', 'As its building (Wood · Planks)']);
  assert.deepEqual(choices.at(-1), ['own:pics/planks.webp', 'Yours · My planks']);
  assert.ok(choices.some(([v]) => v === 'stone:marble'));
});
