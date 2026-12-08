import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// The House styles window opens from the Structures tab's Style mode, and a click on the map dresses with what it holds.
const bar = readFileSync(new URL('../../scripts/ui/decor-brush-bar.mjs', import.meta.url), 'utf8');
const shell = readFileSync(new URL('../../scripts/shell/map-painting.mjs', import.meta.url), 'utf8');
const panel = readFileSync(new URL('../../scripts/ui/house-styles-panel.mjs', import.meta.url), 'utf8');

test('Style is a mode of the Structures tab, among the ones that change what is there', () => {
  assert.match(bar, /\['style', 'House styles'\]/);
  assert.match(bar, /\['Change', \['style', 'move', 'region', 'erase'\]\]/);
  assert.match(bar, /setWallMode: \(mode\) =>/);
});

test('a click in Style mode dresses the building (Shift: the room), and the window follows the mode', () => {
  assert.match(shell, /if \(mode === "style"\) \{ void houseDress\(p, shift\)/);
  assert.match(shell, /onChange: \(\) => \{ draw\(\); state\.houseWindow\?\.\(\);/);
  assert.match(shell, /state\.houseStyles\?\.close\(\); state\.houseStyles = null;/);
  // A dressing is one step to take back and put back.
  assert.match(shell, /else if \(step\.kind === "dress"\) await dressStepTo\(step, "before"\);/);
  assert.match(shell, /else if \(step\.kind === "dress"\) await dressStepTo\(step, "after"\);/);
});

test('the window has one line of help and the rest behind the question mark', () => {
  assert.match(panel, /const HELP = 'Pick a style, then click a building\. Shift\+click: one room\\'s floor\.';/);
  assert.match(panel, /q\.title = MORE/);
});

test('a part\'s swatch is its painted picture, a floor\'s its shader, a picture of the GM\'s own itself', async () => {
  globalThis.document ??= undefined;
  const { swatchKey } = await import('../../scripts/ui/house-styles-panel.mjs');
  assert.deepEqual(swatchKey('roof', 'slate'), { part: 'roof', id: 'slate', colour: '#4e5358' });
  assert.equal(swatchKey('floor', 'stone:flagstones').floor, 'stone');
  assert.equal(swatchKey('walls', { cover: 'w.webp' }).url, 'w.webp');
});

test('the window has the Furniture part, and tells the Plan view each change', () => {
  assert.match(panel, /make\('div', 'an-hs-ptitle an-hs-fhead', 'Furniture'\)/);
  assert.match(panel, /for \(const part of FURNISH_PARTS\)/);
  assert.match(panel, /const told = \(\) => \{ if \(onPick\) onPick\(/);
  assert.match(panel, /words\.whole \?\? 'Dress the whole map'/);
});

test('the Plan view is a tool beside Build a map, and every built map paints its buildings from their rooms', () => {
  const main = readFileSync(new URL('../../scripts/main.mjs', import.meta.url), 'utf8');
  const builder = readFileSync(new URL('../../scripts/shell/map-builder.mjs', import.meta.url), 'utf8');
  assert.match(main, /name: "animaterPlanView"/);
  assert.match(main, /const planView = createPlanView\(\{ builder: mapBuilder, fa: faBridge, ownArt: /);
  assert.ok(builder.includes('const taken = planFromBuildings(worn.plan, '));
  assert.ok(builder.includes('const painted = rooms ? await paintPlan(rooms, s) : null;'));
});

test("walls, doors and windows offer Forgotten Adventures' pieces, fetched into the world when picked", () => {
  const plan = readFileSync(new URL('../../scripts/shell/plan-view.mjs', import.meta.url), 'utf8');
  const bridge = readFileSync(new URL('../../scripts/shell/fa-bridge.mjs', import.meta.url), 'utf8');
  assert.ok(panel.includes("const FA_PARTS = new Set(['walls', 'door', 'window']);"));
  assert.ok(panel.includes("const url = await fa.take(it).catch(() => null);"));
  assert.ok(panel.includes("take({ cover: url, as: it.as, name })"));
  assert.ok(bridge.includes('take: (piece) => bridge.local(piece.variant)'));
  assert.ok(plan.includes('fa: faNexusOn() ? faStyles(fa, () => st?.styles?.refresh()) : null'));
  assert.ok(shell.includes('fa: ctx.fa && faNexusOn() ? faStyles(ctx.fa, () => state.houseStyles?.refresh()) : null'));
});

test("an FA pick is taken only once it is in the world, and Plan view's styles offer the GM's own pictures too", () => {
  const plan = readFileSync(new URL('../../scripts/shell/plan-view.mjs', import.meta.url), 'utf8');
  const bridge = readFileSync(new URL('../../scripts/shell/fa-bridge.mjs', import.meta.url), 'utf8');
  const main = readFileSync(new URL('../../scripts/main.mjs', import.meta.url), 'utf8');
  assert.ok(bridge.includes('(url && url !== bridge.thumb(piece.variant) ? url : null)'));
  assert.ok(panel.includes('if (!url && el.isConnected) fa.failed?.(it);'));
  assert.ok(plan.includes('      ownArt: ownArt(),'));
  assert.ok(main.includes('ownArt: () => mapPainting?.ownArt?.() ?? null'));
  assert.ok(shell.includes('paintingWalls, ownArt: ownArtFor };'));
});

test('Mine can be saved to a file and loaded back, and both windows keep the styles in one place', () => {
  const planView = readFileSync(new URL('../../scripts/shell/plan-view.mjs', import.meta.url), 'utf8');
  const store = readFileSync(new URL('../../scripts/shell/house-styles-store.mjs', import.meta.url), 'utf8');
  assert.match(panel, /src === 'mine' && \(mine\.toFile \|\| mine\.fromFile\)/);
  assert.match(panel, /'Save to file'/); assert.match(panel, /'Load file'/);
  assert.match(shell, /mine: mineStore\(\)/); assert.match(planView, /mine: mineStore\(\{ notify \}\)/);
  assert.match(store, /minePack\(now\(\)\), 'application\/json', 'animater-house-styles\.json'/);
  assert.match(store, /mineFromPack\(text, now\(\)\)/);
});

test('the House styles and Plan view windows move by their title bars, stay on screen, and are found where they were left', async () => {
  const { keptOnScreen } = await import('../../scripts/ui/float-panel.mjs');
  const planPanel = readFileSync(new URL('../../scripts/ui/plan-view-panel.mjs', import.meta.url), 'utf8');
  const view = { w: 1400, h: 900 }, size = { w: 300, h: 600 };
  assert.deepEqual(keptOnScreen({ left: 500, top: 200 }, size, view), { left: 500, top: 200 });
  assert.deepEqual(keptOnScreen({ left: 5000, top: 5000 }, size, view), { left: 1340, top: 870 }, 'never lost off the right or the bottom');
  assert.deepEqual(keptOnScreen({ left: -5000, top: -50 }, size, view), { left: -240, top: 0 }, 'a strip left to grab, the title bar never above the top');
  assert.match(panel, /movableByHead\(el, '\.an-hs-head', 'houseStyles'\)/);
  assert.match(planPanel, /movableByHead\(el, '\.an-pv-head', 'planView'\)/);
});
