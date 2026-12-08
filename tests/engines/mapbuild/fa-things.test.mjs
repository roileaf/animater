import test from 'node:test';
import assert from 'node:assert/strict';
import { faRecord, faThings, faVariant, faLookName, faFind, faSearch, faStructures, DECOR_FA, ROOM_FA } from '../../../scripts/engines/mapbuild/fa-things.mjs';
import { DECOR_KINDS } from '../../../scripts/engines/motion/decor-paint.mjs';
import { PLAN_KIND_IDS } from '../../../scripts/engines/mapbuild/room-plan.mjs';

const rec = (path, tier = 'free', grid = [1, 1]) => ({ id: path, name: path.split('/').pop().replace(/_/g, ' '), tier, grid, asset_class: 'asset' });
const CAT = [
  rec('Furniture/Chest_Wood_Dark_A_1x1'), rec('Furniture/Chest_Wood_Dark_B_1x1'), rec('Furniture/Chest_Wood_Light_A_1x1'),
  rec('Furniture/Chest_Wood_Dark_Metal_Rusty_A_1x1'), rec('Furniture/Chest_Wood_Dark_Broken_A_1x1'),
  rec('Furniture/Altar_Stone_Slate_A_2x1', 'free', [2, 1]), rec('Furniture/Altar_Stone_Marble_A_2x1', 'free', [2, 1]),
  rec('Furniture/Throne_Gold_A_2x2', 'premium', [2, 2]), rec('Pet_Bed_A_1x1'),
];

test('a record is read from FA Nexus\'s fields', () => {
  const r = faRecord({ id: 'X/Bench_A_2x1.webp', name: 'Bench A 2x1', tier: 'free', grid: [2, 1], selected_source: { ext: 'jpg' } });
  assert.deepEqual([r.path, r.w, r.h, r.ext], ['X/Bench_A_2x1', 2, 1, '.jpg']);
  assert.equal(faRecord({ id: 'x', name: 'x', asset_class: 'texture' }), null);
});

test('the catalogue is sorted into things, each in its materials; paid and pet pieces left out', () => {
  const things = faThings(CAT);
  assert.deepEqual(things.map((t) => t.name).sort(), ['Altar', 'Chest']);
  const chest = things.find((t) => t.name === 'Chest');
  assert.deepEqual(chest.variants.map((v) => v.key).sort(), ['Dark', 'Dark!', 'Dark+Rusty', 'Light']);
  assert.ok(chest.variants.find((v) => v.key === 'Dark').path.endsWith('_A_1x1'));
  assert.ok(faThings(CAT, { premium: true }).some((t) => t.name === 'Throne'));
});

test('the style\'s furniture picks the variant; a look the GM picked wins', () => {
  const things = faThings(CAT), chest = faFind(things, 'chest'), altar = faFind(things, 'Altar');
  assert.equal(faVariant(chest, { wood: 'Light', upkeep: 'kept' }).key, 'Light');
  assert.equal(faVariant(chest, { wood: 'Dark', metal: 'Rusty', upkeep: 'kept' }).key, 'Dark+Rusty');
  assert.equal(faVariant(chest, { wood: 'Dark', upkeep: 'worn' }).key, 'Dark!');
  assert.equal(faVariant(altar, { stone: 'Marble' }).key, 'Marble');
  assert.equal(faVariant(chest, { wood: 'Light' }, 'Dark+Rusty').key, 'Dark+Rusty');
  assert.equal(faLookName('Dark+Rusty'), 'Dark, Rusty');
  assert.equal(faLookName('Dark!'), 'Dark, worn');
});

test('search finds by every word, the names that begin with it first', () => {
  const things = faThings(CAT);
  assert.deepEqual(faSearch(things, 'alt').list.map((t) => t.name), ['Altar']);
  assert.equal(faSearch(things, 'chest', { limit: 0 }).more, 1);
  assert.deepEqual(faSearch(things, '', { cat: 'Furniture' }).list.length, 2);
});

test('every decoration it stands in for and every room kind it suggests for is real', () => {
  for (const k of Object.keys(DECOR_FA)) assert.ok(DECOR_KINDS[k], k);
  for (const k of PLAN_KIND_IDS) assert.ok(ROOM_FA[k]?.length, k);
});

test("FA's wall strips, doors and windows are read for House styles, each standing for one of ours", () => {
  const B = '!Core_Settlements/Structures/Building/';
  const s = faStructures([
    { ...rec(`${B}Walls_and_Curbs/Wall_Stone_A/Wall_Stone_Redrock_A_Straight_Path`, 'free', [8, 1]), asset_class: 'path' },
    { ...rec(`${B}Walls_and_Curbs/Wall_Brick_B/Wall_Brick_Earthy_B_Straight_Path`, 'premium', [8, 1]), asset_class: 'path' },
    rec(`${B}Doors/Door_Wood_Ashen_C_1x1`), rec(`${B}Doors/Door_Stone_Earthy_C_Rusty_1x1`), rec(`${B}Doors/Door_Metal_Gray_A_2x1`, 'free', [2, 1]),
    rec(`${B}Windows/Window_Wood_Ashen_A_1x1`), rec(`${B}Windows/Stained_Window/Stained_Window_Metal_Gray_A_1x1`),
  ]);
  assert.deepEqual(s.walls.map((w) => [w.group, w.as, w.w, w.h]), [['Stone', 'dressed', 8, 1]]);
  assert.equal(s.walls[0].variant.raw.asset_class, 'path', 'fetched as the path piece it is');
  assert.deepEqual(s.door.map((d) => [d.name, d.as]), [['Stone door, Earthy C rusty', 'slab'], ['Wood door, Ashen C', 'planks']]);
  assert.deepEqual(s.window.map((w) => [w.group, w.as]), [['Stained Window', 'leadedWindow'], ['Window', 'glassWindow']]);
});
