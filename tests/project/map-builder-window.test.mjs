import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mapBuilderHtml, seedOf, randomSeed, createMapBuilder } from '../../scripts/shell/map-builder.mjs';
import { BUILT_ROOF } from '../../scripts/engines/mapbuild/map-plan.mjs';

// Roi: "window in foundry, no external ai usage". The window is a form and three buttons; what it writes to a scene
// is marked as built, so building again or clearing never takes a GM's own work with it.
const main = readFileSync(new URL('../../scripts/main.mjs', import.meta.url), 'utf8');

test('the button is with the map painting brush, for the GM who is making maps', () => {
  const at = main.indexOf('name: "animaterBuildMap"');
  assert.ok(at > main.indexOf('name: "animaterDecorate"') && at < main.indexOf('name: "animaterCaveIn"'));
  const tool = main.slice(at, main.indexOf('name: "animaterCaveIn"'));
  assert.match(tool, /visible: toolShown\("toolDecorate"\) && mapMakingOn\(\)/);
  assert.match(tool, /mapBuilder\.open\(\)/);
});

test('the form offers every layout, how wooded, and a seed left empty for a new map each time', () => {
  const html = mapBuilderHtml();
  for (const id of ['village', 'inn', 'camp', 'farm']) assert.ok(html.includes(`value="${id}"`), id);
  for (const id of ['none', 'few', 'usual', 'thick']) assert.ok(html.includes(`value="${id}"`), id);
  assert.match(html, /name="seed"[^>]*value=""/);
  assert.match(html, /nothing is sent anywhere/);
  assert.ok(!html.includes('replaces what was built'), 'nothing to replace on a scene never built on');
});

test('it says what building again does, and what of the scene is the GM\'s own', () => {
  const html = mapBuilderHtml({ last: { preset: 'camp', seed: 4711, trees: 'thick' }, own: { walls: 1, regions: 3, picture: true }, built: true });
  assert.match(html, /value="camp" selected/); assert.match(html, /value="thick" selected/); assert.match(html, /last: 4711/);
  assert.match(html, /Building again replaces what was built here before\. What you made yourself stays\./);
  assert.match(html, /already has a map picture, 1 wall, 3 regions of its own/);
  assert.ok(!mapBuilderHtml({ last: { seed: '"><script>' } }).includes('<script>'));
});

test('a seed is a whole number or it is none', () => {
  assert.equal(seedOf(' 4711 '), 4711); assert.equal(seedOf(''), null); assert.equal(seedOf('abc'), null); assert.equal(seedOf('0'), null); assert.equal(seedOf('1.5'), null); assert.equal(seedOf('12345678901'), null);
  assert.equal(randomSeed(() => 0), 1); assert.equal(randomSeed(() => 0.999999999), 999999);
});

// A scene stood in for: only what the builder is seen to ask of it.
const fakeScene = () => {
  const made = { Region: [], Wall: [], AmbientLight: [], Tile: [] }, gone = { Region: [], Wall: [], AmbientLight: [], Tile: [] };
  let n = 0;
  const holder = (type) => ({ get contents() { return made[type]; }, get size() { return made[type].length; } });
  const scene = { id: 's1', flags: { animater: { roofs: [{ id: 'mine' }] } }, regions: holder('Region'), walls: holder('Wall'), lights: holder('AmbientLight'), tiles: holder('Tile'),
    async setFlag(_id, k, v) { scene.flags.animater[k] = v; }, async unsetFlag(_id, k) { delete scene.flags.animater[k]; },
    async createEmbeddedDocuments(type, list) { for (const d of list) made[type].push({ ...d, id: `${type}${n++}` }); return list; },
    async deleteEmbeddedDocuments(type, ids) { gone[type].push(...ids); made[type] = made[type].filter((d) => !ids.includes(d.id)); },
    async update(change) { for (const [k, v] of Object.entries(change)) scene.flags.animater[k.replace('flags.animater.', '')] = v; } };
  return { scene, made, gone };
};

test('building writes a marked map, and building again or clearing takes only that away', async () => {
  const { scene, made, gone } = fakeScene();
  made.Wall.push({ id: 'ownWall', flags: {} }); made.Region.push({ id: 'ownRegion', flags: { animater: { floor: 'stone' } } });
  const was = { game: globalThis.game, canvas: globalThis.canvas };
  globalThis.game = { user: { isGM: true } };
  globalThis.canvas = { ready: true, scene, dimensions: { sceneRect: { x: 0, y: 0, width: 3000, height: 2000 } }, grid: { size: 100 }, level: { id: 'L1' } };
  try {
    const builder = createMapBuilder({ notify: () => {} });
    const first = await builder.build({ preset: 'village', seed: 11, trees: 'usual' });
    assert.equal(first.seed, 11); assert.ok(first.buildings >= 2 && first.walls > 8);
    assert.ok(made.Region.filter((r) => r.id !== 'ownRegion').every((r) => r.flags.animater.built === true && r.levels[0] === 'L1'));
    assert.equal(made.Region.find((r) => r.id !== 'ownRegion').name, 'Ground', 'the ground is made first, so it lies under the rest');
    assert.equal(scene.flags.animater.roofs[0].id, 'mine'); assert.ok(scene.flags.animater.roofs.length > 1);
    assert.deepEqual(scene.flags.animater.builtMap, { preset: 'village', seed: 11, trees: 'usual', breakable: null, upstairs: 'none', cellars: 'none' });
    const walls = made.Wall.length;
    await builder.build({ preset: 'village', seed: 11, trees: 'usual' });
    assert.equal(made.Wall.length, walls, 'the same seed builds the same map, in place of the first');
    assert.ok(!gone.Wall.includes('ownWall') && !gone.Region.includes('ownRegion'));
    const cleared = await builder.clear();
    assert.ok(cleared.walls > 8 && cleared.roofs >= 2);
    assert.deepEqual(made.Wall.map((w) => w.id), ['ownWall']); assert.deepEqual(made.Region.map((r) => r.id), ['ownRegion']);
    assert.deepEqual(scene.flags.animater.roofs, [{ id: 'mine' }]);
    assert.ok(!scene.flags.animater.roofs.some((r) => r.id.startsWith(BUILT_ROOF)));
    globalThis.game = { user: { isGM: false } };
    assert.equal(await builder.build({ preset: 'camp', seed: 2 }), null, 'a player builds nothing');
  } finally { globalThis.game = was.game; globalThis.canvas = was.canvas; }
});

test('a plan read from the GM\'s own walls paints in their place, and gives them back as they were', async () => {
  const { scene, made } = fakeScene();
  const own = (id, c, extra = {}) => ({ id, c, ...extra, flags: { animater: { material: 'brick', age: 0.2 } }, toObject() { const { toObject, ...rest } = this; void toObject; return { ...rest, _id: id }; } });
  made.Wall.push(own('n', [200, 200, 600, 200]), own('e', [600, 200, 600, 500]), own('s', [600, 500, 200, 500]), own('w', [200, 500, 200, 200]), own('far', [1000, 1000, 1400, 1400]));
  const brushed = [{ kind: 'bed', x: 300, y: 300 }, { kind: 'oak', x: 1500, y: 1200 }];
  made.Region.push({ id: 'dec', flags: { animater: { decor: { brushed } } }, async update(change) { this.flags.animater.decor.brushed = change['flags.animater.decor.brushed']; } });
  for (const t of ['Wall', 'Region']) scene[t === 'Wall' ? 'walls' : 'regions'].get = (id) => made[t].find((d) => d.id === id);
  scene.flags.animater.roofs = [{ id: 'mine', kind: 'slate', x: 200, y: 200, w: 400, h: 300 }, { id: 'other', x: 0, y: 0, w: 100, h: 100 }];
  const created = scene.createEmbeddedDocuments.bind(scene);
  scene.createEmbeddedDocuments = async (type, list, opts) => { if (!opts?.keepId) return created(type, list); for (const d of list) made[type].push({ ...d, id: d._id }); return list; };
  const was = { game: globalThis.game, canvas: globalThis.canvas };
  globalThis.game = { user: { isGM: true } };
  globalThis.canvas = { ready: true, scene, dimensions: { sceneRect: { x: 0, y: 0, width: 2000, height: 1500 } }, grid: { size: 100 }, level: null };
  try {
    const { planFromWalls } = await import('../../scripts/engines/mapbuild/plan-read.mjs');
    const found = planFromWalls({ walls: made.Wall, roofs: scene.flags.animater.roofs, decor: [{ id: 'dec', brushed }] }, { cols: 20, rows: 15, grid: 100 });
    assert.deepEqual(found.walls.sort(), ['e', 'n', 's', 'w']);
    const builder = createMapBuilder({ notify: () => {} });
    await builder.paintPlan(found.plan, scene, { take: { walls: found.walls, roofs: found.roofs, decor: found.decor } });
    assert.deepEqual(made.Wall.filter((w) => !w.flags.animater.fromPlan).map((w) => w.id), ['far'], 'the walls read are the plan\'s now');
    assert.ok(made.Wall.some((w) => w.flags.animater.fromPlan && w.flags.animater.material === 'brick'));
    assert.deepEqual(made.Region.find((r) => r.id === 'dec').flags.animater.decor.brushed.map((t) => t.kind), ['oak']);
    assert.deepEqual(scene.flags.animater.roofs.map((r) => r.id).sort(), ['built-plan-gw1-r1', 'other']);
    assert.equal(scene.flags.animater.planTaken.walls.length, 4);
    const back = await builder.giveBack(scene);
    assert.equal(back.walls, 4);
    assert.deepEqual(made.Wall.map((w) => w.id).sort(), ['e', 'far', 'n', 's', 'w']);
    assert.deepEqual(made.Region.find((r) => r.id === 'dec').flags.animater.decor.brushed.map((t) => t.kind), ['bed', 'oak']);
    assert.deepEqual(scene.flags.animater.roofs.map((r) => r.id).sort(), ['mine', 'other']);
    assert.equal(scene.flags.animater.planTaken, undefined); assert.equal(scene.flags.animater.roomPlan, undefined);
  } finally { globalThis.game = was.game; globalThis.canvas = was.canvas; }
});

test('the Build a map window scrolls in the middle, its buttons always on screen', async () => {
  const { readFileSync } = await import('node:fs');
  const css = readFileSync(new URL('../../styles/animater.css', import.meta.url), 'utf8');
  for (const rule of ['.animater-map-builder-window { max-height: calc(100vh - 24px); }', '.animater-map-builder-window .dialog-form { flex: 1 1 auto; display: flex; flex-direction: column; min-height: 0; }', '.animater-map-builder-window .dialog-content { flex: 1 1 auto; min-height: 0; overflow-y: auto;']) assert.ok(css.includes(rule), rule);
});
