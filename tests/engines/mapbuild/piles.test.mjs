import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanPlan, planDocuments, tileOf, hitAt, itemBox, bunchOf, itemsUnder, itemsOn, withItemsMoved, withItemsTurned, withBunch, withoutBunch, withItemOnTop, withLift, withItemCopiedOnTop, withoutItem, withoutItems, MOST_LIFT, PIECE_SORT } from '../../../scripts/engines/mapbuild/room-plan.mjs';
import { HOUSE_STYLES } from '../../../scripts/engines/mapbuild/house-styles.mjs';

// A storeroom 6 x 5: two crates side by side, a barrel apart.
const store = (items) => cleanPlan({
  cols: 10, rows: 8, groups: { g: { style: HOUSE_STYLES[0] } },
  rooms: [{ id: 'r', kind: 'storeroom', x: 0, y: 0, w: 6, h: 5, group: 'g', items: items ?? [
    { id: 'a', what: 'crate', fx: 0.2, fy: 0.2 },
    { id: 'b', what: 'crate', fx: 0.3, fy: 0.2 },
    { id: 'c', what: 'barrel', fx: 0.8, fy: 0.8 },
  ] }],
});
const items = (p) => p.rooms[0].items;
const at = (p, id) => items(p).find((it) => it.id === id);

test('a thing keeps how high it lies and its group; a group of one is let go', () => {
  const p = store([{ id: 'a', what: 'crate', fx: 0.2, fy: 0.2, lift: 2, bunch: 'b1' }, { id: 'b', what: 'crate', fx: 0.3, fy: 0.2, bunch: 'b1' }, { id: 'c', what: 'barrel', fx: 0.8, fy: 0.8, bunch: 'b9', lift: -3 }]);
  assert.equal(at(p, 'a').lift, 2);
  assert.equal(at(p, 'a').bunch, 'b1');
  assert.equal('bunch' in at(p, 'c'), false, 'alone in its group');
  assert.equal('lift' in at(p, 'c'), false, 'on the floor, left out');
  assert.equal(cleanPlan({ ...p, rooms: [{ ...p.rooms[0], items: [{ id: 'x', what: 'crate', lift: 99 }] }] }).rooms[0].items[0].lift, MOST_LIFT);
});

test('a thing dropped on another goes on top of its pile, and back on the floor when let go over nothing', () => {
  let p = store();
  p = withItemOnTop(p, 'r', 'b', 'a');
  assert.equal(at(p, 'b').lift, 1, 'on the crate');
  assert.deepEqual(itemsUnder(p.rooms[0], at(p, 'b')).map((it) => it.id), ['a']);
  assert.deepEqual(itemsOn(p.rooms[0], at(p, 'a')).map((it) => it.id), ['b']);
  p = withItemOnTop(p, 'r', 'c', 'a');
  assert.equal(at(p, 'c').lift, 2, 'on top of the pile, over the crate already there');
  p = withItemOnTop(p, 'r', 'c', null);
  assert.equal('lift' in at(p, 'c'), false);
  assert.equal(withLift(withLift(p, 'r', 'a', 1), 'r', 'a', 1).rooms[0].items[0].lift, 2, 'raised a step at a time');
  assert.equal('lift' in withLift(p, 'r', 'a', -1).rooms[0].items[0], false, 'never under the floor');
});

test('one more on top: a copy a little askew, one higher, in its group; picked first from the top', () => {
  let p = store();
  const made = withItemCopiedOnTop(p, 'r', 'a', 7);
  p = made.plan;
  const copy = at(p, made.id);
  assert.equal(copy.what, 'crate');
  assert.equal(copy.lift, 1);
  assert.ok(copy.fx !== at(p, 'a').fx || copy.turn !== 0, 'askew');
  assert.deepEqual(withItemCopiedOnTop(store(), 'r', 'a', 7), made, 'the same seed, the same pile');
  const b = itemBox(p.rooms[0], copy);
  assert.equal(hitAt(p, b.x, b.y).item.id, made.id, 'the top one is picked');
  const grouped = withBunch(store(), 'r', ['a', 'b']).plan;
  const again = withItemCopiedOnTop(grouped, 'r', 'a', 3);
  assert.equal(at(again.plan, again.id).bunch, 'b1', 'it joins the group');
});

test('a group is made of two or more, moves and turns together, and goes when let go or left with one', () => {
  let p = store();
  assert.equal(withBunch(p, 'r', ['a']).id, null);
  const made = withBunch(p, 'r', ['a', 'b']);
  p = made.plan;
  assert.equal(made.id, 'b1');
  assert.deepEqual(bunchOf(p.rooms[0], 'b1').map((it) => it.id), ['a', 'b']);
  assert.equal(withBunch(p, 'r', ['b', 'c']).id, 'b2', 'a new id beside the one there');
  // Moved together: both by the same squares; never past the room's side.
  const moved = withItemsMoved(p, 'r', ['a', 'b'], 1.2, 0.5);
  assert.ok(Math.abs(at(moved, 'a').fx - (0.2 + 1.2 / 6)) < 1e-9 && Math.abs(at(moved, 'b').fx - (0.3 + 1.2 / 6)) < 1e-9);
  const far = withItemsMoved(p, 'r', ['a', 'b'], -9, 0);
  assert.equal(at(far, 'a').fx, 0);
  assert.ok(Math.abs(at(far, 'b').fx - 0.1) < 1e-9, 'kept apart as they were');
  // Turned together round their middle: a quarter, and their places swung.
  const turned = withItemsTurned(p, 'r', ['a', 'b']);
  assert.ok(Math.abs(at(turned, 'a').turn - Math.PI / 2) < 1e-9);
  assert.ok(Math.abs(at(turned, 'a').fx - at(turned, 'b').fx) < 1e-9, 'side by side became one over the other');
  assert.ok(at(turned, 'a').fy < at(turned, 'b').fy);
  // Let go, or one taken out.
  assert.equal(items(withoutBunch(p, 'r', 'b1')).some((it) => it.bunch), false);
  assert.equal('bunch' in at(withoutItem(p, 'r', 'a'), 'b'), false);
  assert.deepEqual(items(withoutItems(p, 'r', ['a', 'b'])).map((it) => it.id), ['c']);
});

test('painted, a thing on top is laid over the one under it', () => {
  const p = withItemOnTop(store([{ id: 'a', fa: 'Crate', fx: 0.2, fy: 0.2 }, { id: 'b', fa: 'Crate', fx: 0.22, fy: 0.21 }]), 'r', 'b', 'a');
  const docs = planDocuments(p, { fa: () => ({ w: 1, h: 1, name: 'Crate' }) });
  const tiles = docs.pieces.map((piece) => tileOf(piece, 'x.webp'));
  const sortOf = (id) => tiles.find((t) => t.flags.animater.planItem === id).sort;
  assert.equal(sortOf('a'), PIECE_SORT, 'every piece says its sort (Foundry puts one left out on top of all)');
  assert.equal(sortOf('b'), PIECE_SORT + 1);
  // Our own decorations, laid from the bottom of the pile up.
  const ours = withItemOnTop(store([{ id: 'a', what: 'crate', fx: 0.5, fy: 0.5, lift: 0 }, { id: 'b', what: 'barrel', fx: 0.2, fy: 0.2 }]), 'r', 'b', 'a');
  const swapped = { ...ours, rooms: [{ ...ours.rooms[0], items: [...ours.rooms[0].items].reverse() }] };
  const laid = planDocuments(swapped).regions.find((r) => r.flags.animater.decor).flags.animater.decor.brushed;
  assert.equal(laid.at(-1).kind, 'barrel', 'the one on top comes last, whatever the order it was put in');
});
