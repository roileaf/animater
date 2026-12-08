import test from 'node:test';
import assert from 'node:assert/strict';
import { HOUSE_STYLES, STYLE_PARTS, PART_CHOICES, NO_ROOF, cleanStyle, mineList, withMine, changedParts, partLabel, dressWalls, dressRoofs, dressFloor, floorRegionData, isBuildingFloor, isRoad, stylesInScene } from '../../../scripts/engines/mapbuild/house-styles.mjs';

// House styles: one look laid on a whole building — walls, doors, windows, roof and floor changed where they stand.
const keep = HOUSE_STYLES.find((s) => s.id === 'keep'), cave = HOUSE_STYLES.find((s) => s.id === 'cave');

test('every style of ours is made of parts the module paints', () => {
  for (const s of HOUSE_STYLES) for (const part of STYLE_PARTS) assert.ok(PART_CHOICES[part].some((c) => c.id === s[part]), `${s.id} ${part}: ${s[part]}`);
  assert.equal(new Set(HOUSE_STYLES.map((s) => s.id)).size, HOUSE_STYLES.length);
  // Cleaning one of ours changes nothing in it.
  for (const s of HOUSE_STYLES) assert.deepEqual(cleanStyle(s), { ...s });
});

test('a style made sound: unknown parts fall back, the age is kept to 0..1, own pictures only where a part can be one', () => {
  const s = cleanStyle({ id: 'x', name: '  ', walls: 'cheese', roof: { cover: 'a.webp', as: 'slate', name: 'My slate' }, floor: { cover: 'f.webp' }, age: 7 });
  assert.equal(s.walls, HOUSE_STYLES[0].walls);
  assert.deepEqual(s.roof, { cover: 'a.webp', as: 'slate', name: 'My slate' });
  assert.equal(s.floor, HOUSE_STYLES[0].floor);
  assert.equal(s.age, 1);
  assert.equal(s.name, HOUSE_STYLES[0].name);
});

test('the GM keeps their own styles: saved at the front, each its own id, no more than the most', () => {
  let list = [];
  for (let i = 0; i < 30; i++) list = withMine(list, { ...keep, roof: 'thatch' }, `Mine ${i}`);
  const kept = mineList(list);
  assert.equal(kept.length, 24);
  assert.equal(kept[0].name, 'Mine 29');
  assert.ok(kept.every((s) => s.id.startsWith('mine') && s.roof === 'thatch'));
  assert.deepEqual(mineList([{ id: 'keep', name: 'not mine' }, 'junk', null]), []);
});

test('what changed is told part by part, and a part reads as its name', () => {
  assert.deepEqual(changedParts({ ...keep }, keep), []);
  assert.deepEqual(changedParts({ ...keep, roof: 'tile', age: 0.9 }, keep), ['roof', 'age']);
  assert.deepEqual(changedParts({ ...keep, walls: { cover: 'w.webp' } }, keep), ['walls']);
  assert.equal(partLabel('roof', 'slate'), 'Slate');
  assert.equal(partLabel('walls', { cover: 'w.webp', name: 'Mossy' }), 'Mossy');
});

const wall = (id, own = {}, door = 0) => ({ _id: id, door, flags: { animater: { material: 'timber', age: 0.2, ...own } } });

test('walls take the material and years, a doorway the door, a window the window; the map\'s own walls are left alone', () => {
  const walls = [wall('a'), wall('b', { door: 'planks' }, 1), wall('c', { window: 'woodWindow' }), { _id: 'm', door: 0, flags: {} }];
  const out = dressWalls(walls, keep, { styleId: 'keep' });
  assert.deepEqual(out.map((w) => w._id), ['a', 'b', 'c']);
  const [a, b, c] = out;
  assert.equal(a.after['flags.animater.material'], 'dressed');
  assert.equal(a.after['flags.animater.age'], 0.1);
  assert.equal(a.after['flags.animater.houseStyle'], 'keep');
  assert.equal(a.after['flags.animater.door'], undefined);
  assert.equal(b.after['flags.animater.door'], 'banded');
  assert.equal(c.after['flags.animater.window'], 'arrowWindow');
  // What it was, to take it back: a key the wall did not have is taken away again.
  assert.equal(a.before['flags.animater.material'], 'timber');
  assert.ok('flags.animater.-=houseStyle' in a.before);
  // A picture the wall had of the GM's own goes when ours is laid.
  const covered = dressWalls([wall('d', { cover: 'old.webp' })], keep)[0];
  assert.ok('flags.animater.-=cover' in covered.after);
  assert.equal(covered.before['flags.animater.cover'], 'old.webp');
  // A wall already dressed this way is not touched again.
  assert.deepEqual(dressWalls([wall('e', { material: 'dressed', age: 0.1 })], keep), []);
});

test('the deletion v14 wants is used when one is given', () => {
  const del = () => ({ gone: true });
  const [a] = dressWalls([wall('a', { cover: 'x.webp' })], keep, { del });
  assert.deepEqual(a.after['flags.animater.cover'], { gone: true });
});

test('a GM\'s own picture can stand for the walls: the cover is laid, the material it weathers as kept', () => {
  const [a] = dressWalls([wall('a')], { ...keep, walls: { cover: 'mine.webp', as: 'brick', name: 'Mine' } });
  assert.equal(a.after['flags.animater.cover'], 'mine.webp');
  assert.equal(a.after['flags.animater.material'], 'brick');
});

test('roofs over the building are dressed, a roofless building gets one, a roofless style takes them off', () => {
  const roofs = [{ id: 'r1', x: 0, y: 0, w: 300, h: 200, kind: 'thatch', cover: 'x.webp', form: 'gable' }, { id: 'r2', x: 900, y: 0, w: 200, h: 200, kind: 'thatch' }];
  const out = dressRoofs(roofs, { ids: ['r1'], styleId: 'keep' }, keep);
  assert.equal(out[0].kind, 'slate');
  assert.equal(out[0].material, 'dressed');
  assert.equal(out[0].form, 'gable');
  assert.equal(out[0].cover, undefined);
  assert.equal(out[0].houseStyle, 'keep');
  assert.equal(out[1].kind, 'thatch');
  const added = dressRoofs(roofs, { ids: [], box: { x: 500, y: 500, w: 300, h: 200 }, newId: 'new' }, keep);
  assert.equal(added.length, 3);
  assert.equal(added[2].id, 'new');
  assert.equal(added[2].kind, 'slate');
  assert.deepEqual(dressRoofs(roofs, { ids: ['r1'] }, cave).map((r) => r.id), ['r2']);
  assert.equal(cave.roof, NO_ROOF);
});

test('a floor takes the style\'s floor and pattern, and says what it was', () => {
  const region = { _id: 'f', color: '#a8743f', flags: { animater: { floor: 'wood', textureStyles: { wood: 'old' }, textureImage: 'g.webp' } } };
  const d = dressFloor(region, keep, { styleId: 'keep', whole: true });
  assert.equal(d.after['flags.animater.floor'], 'stone');
  assert.equal(d.after['flags.animater.textureStyles.stone'], 'flagstones');
  assert.equal(d.after['flags.animater.houseWhole'], true);
  assert.ok('flags.animater.-=textureImage' in d.after);
  assert.equal(d.before['flags.animater.floor'], 'wood');
  assert.equal(d.before['flags.animater.textureImage'], 'g.webp');
  assert.equal(d.before.color, '#a8743f');
});

test('a building with no floor gets one shaped to its rooms, holes kept as holes', () => {
  const data = floorRegionData([[0, 0, 300, 0, 300, 300, 0, 300], [100, 100, 200, 100, 200, 200, 100, 200]], keep, { styleId: 'keep', whole: true, elevation: 0 });
  assert.equal(data.shapes.length, 2);
  assert.equal(data.shapes[1].hole, true);
  assert.equal(data.flags.animater.floor, 'stone');
  assert.equal(data.flags.animater.houseWhole, true);
  assert.equal(floorRegionData([], keep), null);
});

test('only floors inside buildings and roads drawn as ground are dressed', () => {
  assert.equal(isBuildingFloor({ floor: 'wood' }), true);
  assert.equal(isBuildingFloor({ floor: 'grass', wholeMap: true }), false);
  assert.equal(isBuildingFloor({ floor: 'dirt', path: 'road' }), false);
  assert.equal(isBuildingFloor({ floor: 'water' }), false);
  assert.equal(isRoad({ path: 'road', pathLine: [[0, 0], [100, 0]] }), true);
  assert.equal(isRoad({ path: 'fence', pathLine: [[0, 0], [100, 0]] }), false);
  assert.equal(isRoad({ path: 'river', pathLine: [[0, 0], [100, 0]] }), false);
});

test('the styles on a scene are counted by the floors dressed whole', () => {
  const n = stylesInScene([{ flags: { animater: { houseStyle: 'keep', houseWhole: true } } }, { flags: { animater: { houseStyle: 'keep', houseWhole: true } } }, { flags: { animater: { houseStyle: 'keep' } } }, { flags: { animater: { houseStyle: 'custom', houseWhole: true } } }]);
  assert.equal(n.get('keep'), 2);
  assert.equal(n.has('custom'), false);
});

test('a style says what its furniture is made of: the wood, stone and metal FA names, and its upkeep', async () => {
  const { FURNISH_PARTS, FURNISH_CHOICES } = await import('../../../scripts/engines/mapbuild/house-styles.mjs');
  for (const s of HOUSE_STYLES) for (const p of FURNISH_PARTS) assert.ok(FURNISH_CHOICES[p].some((c) => c.id === s.furnish[p]), `${s.id} ${p}`);
  assert.deepEqual(cleanStyle({ ...keep, furnish: { wood: 'Plastic', stone: 'Marble' } }, keep).furnish, { ...keep.furnish, stone: 'Marble' });
  assert.deepEqual(changedParts({ ...keep, furnish: { ...keep.furnish, metal: 'Gold' } }, keep), ['furnish']);
  assert.equal(cave.furnish.upkeep, 'worn');
});

test('the GM\'s own styles go out to a file and come back; one already kept is not kept twice, a taken id gets a new one, a stray file adds nothing', async () => {
  const { minePack, mineFromPack } = await import('../../../scripts/engines/mapbuild/house-styles.mjs');
  const mine = withMine(withMine([], HOUSE_STYLES[0], 'Mossy cottage'), { ...HOUSE_STYLES[1], walls: { cover: 'pics/wall.webp', as: 'stone', name: 'Wall' } }, 'Keep with my wall');
  const text = minePack(mine);
  assert.equal(JSON.parse(text).kind, 'animater-house-styles');
  const into = mineFromPack(text, []);
  assert.equal(into.added, 2); assert.deepEqual(into.list, mine, 'every part as it was, its picture included');
  const again = mineFromPack(text, mine);
  assert.equal(again.added, 0); assert.equal(again.same, 2); assert.deepEqual(again.list, mine);
  const clash = mineFromPack(JSON.stringify({ kind: 'animater-house-styles', v: 1, styles: [{ ...mine[0], walls: 'brick' }] }), mine);
  assert.equal(clash.added, 1); assert.notEqual(clash.list[0].id, mine[0].id); assert.equal(clash.list[0].walls, 'brick');
  for (const bad of ['', 'nope', '{"styles":[]}', JSON.stringify({ kind: 'other', styles: mine })]) assert.equal(mineFromPack(bad, mine).bad, true, bad);
});
