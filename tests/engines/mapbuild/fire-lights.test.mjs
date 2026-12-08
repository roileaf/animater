import test from 'node:test';
import assert from 'node:assert/strict';
import { faFire, fireLight, decorFires, withBreakable, DECOR_FIRES } from '../../../scripts/engines/mapbuild/fire-lights.mjs';
import { planDocuments as roomDocs, cleanPlan } from '../../../scripts/engines/mapbuild/room-plan.mjs';
import { planDocuments as mapDocs } from '../../../scripts/engines/mapbuild/map-plan.mjs';
import { decorLightList } from '../../../scripts/engines/motion/decorations.mjs';
import { dressPlan } from '../../../scripts/engines/mapbuild/map-dress.mjs';

test('FA pieces that burn are told by their names; unlit ones are not', () => {
  assert.deepEqual(faFire('Brazier Lit'), { fire: 'brazier', like: 'brazier' });
  assert.deepEqual(faFire('Fireplace Filled'), { fire: 'brazier', like: 'hearth' });
  assert.equal(faFire('Candle Large').fire, 'torch');
  assert.equal(faFire('Chandelier Lit').fire, 'lantern');
  for (const cold of ['Brazier', 'Brazier Unlit', 'Barrel', 'Fireplace Empty', 'Candle Unlit']) assert.equal(faFire(cold), null, cold);
});

test('a fire is a real light with a flame, its reach in the scene\'s units', () => {
  const l = fireLight({ x: 10.4, y: 20.6, fire: 'brazier', like: 'brazier', distance: 5, flags: { built: true } });
  assert.deepEqual([l.x, l.y], [10, 21]);
  assert.equal(l.flags.animater.flame, true); assert.equal(l.flags.animater.fireKind, 'brazier'); assert.equal(l.flags.animater.built, true);
  assert.ok(l.config.dim > l.config.bright && l.config.dim === 22.5, `${l.config.dim}`);
});

test('a burning decoration gets a light and makes none of its own; the rest are left alone', () => {
  const { things, lights } = decorFires([{ kind: 'brazier', x: 1, y: 2, size: 0.8 }, { kind: 'barrel', x: 3, y: 4, size: 1 }]);
  assert.equal(lights.length, 1); assert.equal(things[0].unlit, true); assert.equal(things[1].unlit, undefined);
  assert.equal(decorLightList('r', things, things, null).length, 0, 'no second light from the decoration');
  const lit = [{ kind: 'brazier', x: 1, y: 2, size: 0.8, seed: 1 }]; assert.equal(decorLightList('r', lit, lit, null).length, 1);
  assert.ok(Object.keys(DECOR_FIRES).includes('hearth'));
});

test('a plan painted with a brazier and an FA lit brazier lays a light for each', () => {
  const plan = cleanPlan({ grid: 100, rooms: [{ id: 'r1', kind: 'shrine', x: 0, y: 0, w: 6, h: 6, items: [{ id: 'i1', what: 'brazier', fx: 0.3, fy: 0.3 }, { id: 'i2', fa: 'Brazier Lit', fx: 0.7, fy: 0.7 }] }] });
  const d = roomDocs(plan, { fa: (it) => (it.fa ? { name: it.fa, w: 1, h: 1 } : null), distance: 5 });
  assert.equal(d.lights.length, 2);
  assert.ok(d.lights.every((l) => l.flags.animater.fromPlan && l.flags.animater.flame));
  const brushed = d.regions.find((r) => r.flags.animater.decor).flags.animater.decor.brushed;
  assert.equal(brushed[0].unlit, true);
});

test('Build a map\'s own fires burn as lights too', () => {
  const d = mapDocs({ x: 0, y: 0, width: 1000, height: 1000, things: [{ kind: 'lampPost', x: 100, y: 100 }] }, { grid: 100, distance: 5 });
  assert.equal(d.lights.length, 1); assert.equal(d.lights[0].flags.animater.fireKind, 'lantern');
});

test('Can break: on, the decorations break; off, nothing does, doors, windows and FA pieces included; unset, nothing is marked', () => {
  const docs = { walls: [{ c: [0, 0, 1, 0], door: 1, flags: { animater: {} } }], regions: [{ flags: { animater: { decor: { brushed: [] } } } }, { flags: { animater: { floor: 'stone' } } }], tiles: [{ flags: { animater: {} } }] };
  const off = withBreakable(docs, false), on = withBreakable(docs, true), unset = withBreakable(docs, null);
  assert.deepEqual(off.walls[0].flags.animater.breakWall, { door: 'never', window: 'no', wall: 'no' });
  assert.equal(off.regions[0].flags.animater.decor.canBreak, false); assert.equal(off.tiles[0].flags.animater.prop.material, 'none');
  assert.equal(on.regions[0].flags.animater.decor.canBreak, true); assert.equal(on.walls[0].flags.animater.breakWall, undefined);
  assert.equal(on.regions[1], docs.regions[1], 'a floor is nothing to break');
  assert.deepEqual(unset, docs);
  const plan = cleanPlan({ grid: 100, breakable: false, rooms: [{ id: 'r1', kind: 'home', x: 0, y: 0, w: 4, h: 4 }] });
  assert.ok(roomDocs(plan).walls.every((w) => w.flags.animater.breakWall?.door === 'never'));
  assert.equal(cleanPlan({ grid: 100, rooms: [] }).breakable, null);
});

test('the GM\'s pictures dress rooms\' floors, the water and the decorations about the map', () => {
  const plan = { seed: 3, x: 0, y: 0, width: 2000, height: 2000,
    buildings: [{ id: 'a', x: 0, y: 0, w: 400, h: 400, material: 'timber', floor: { floor: 'wood', style: 'planks' }, roof: false }],
    water: [{ kind: 'still', shapes: [{ x: 1000, y: 1000, width: 300, height: 300 }] }],
    things: [{ kind: 'barrel', x: 1500, y: 1500 }, { kind: 'barrel', x: 200, y: 200 }, { kind: 'brazier', x: 1600, y: 1600 }, { kind: 'barrel', x: 1100, y: 1100 }, { kind: 'rowboat', x: 1700, y: 300, size: 2 }] };
  const pools = { floor: [{ url: 'f.webp', as: 'boardwalk' }], water: [{ url: 'w.webp', as: '' }], decor: [{ url: 'd.webp', as: 'waist', size: 1.5 }] };
  const { plan: out } = dressPlan(plan, { much: 1, pools, ours: { floor: false, water: false, decor: false } });
  assert.equal(out.buildings[0].floor.image, 'f.webp');
  assert.equal(out.water[0].image, 'w.webp');
  assert.deepEqual(out.things.map((t) => t.kind), ['ownArt', 'barrel', 'brazier', 'barrel', 'rowboat'], 'the one outside swapped; not the one in a building, nor a fire, nor one on the water, nor a boat');
  assert.equal(out.things[0].art, 'd.webp'); assert.equal(out.things[0].size, 1.5);
  const docs = mapDocs(out, { grid: 100 });
  assert.equal(docs.regions.find((r) => r.flags.animater.floor === 'water').flags.animater.textureImage, 'w.webp');
  assert.ok(docs.regions.some((r) => r.flags.animater.textureImage === 'f.webp'), 'the room floor wears it');
  assert.equal(docs.regions.find((r) => r.flags.animater.decor).flags.animater.decor.brushed.find((t) => t.kind === 'ownArt').art, 'd.webp');
});

test('the light a map lays for a burning decoration belongs to its prop, so a break puts it out (prop-lights lightsOfProp)', async () => {
  const { lightsOfProp } = await import('../../../scripts/engines/props/prop-lights.mjs');
  const { lights } = decorFires([{ kind: 'brazier', x: 300, y: 300, size: 0.8 }]);
  const rect = { x: 260, y: 260, width: 80, height: 80, levels: [] };
  assert.deepEqual(lightsOfProp(rect, [{ id: 'a', ...lights[0], hidden: false }], 100, []).map((l) => l.id), ['a']);
});
