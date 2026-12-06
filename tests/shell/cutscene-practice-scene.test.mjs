import { test } from 'node:test';
import assert from 'node:assert/strict';
import { practiceSceneData, practiceTokenData, PRACTICE_TOKENS, isPractice, clearPracticeScenes, dropPracticeScene } from '../../scripts/shell/cutscene-practice-scene.mjs';
import { tourCast } from '../../scripts/ui/cutscene-tour.mjs';

test('the practice scene: hidden from players and the navigation, flagged as practice, a plain field', () => {
  const d = practiceSceneData();
  assert.equal(d.navigation, false);
  assert.deepEqual(d.ownership, { default: 0 });
  assert.equal(d.flags.animater.practice, true);
  assert.equal(isPractice(d), true);
  assert.equal(isPractice({ flags: {} }), false);
  assert.equal(d.grid.size, 100);
  assert.ok(d.width >= 3000 && d.height >= 1800, 'room for the walk, the camera and the launch');
  assert.equal(d.background, undefined, 'no map picture: nothing of the GM\'s');
  assert.equal(d.flags.animater.floorTextures, 'on', 'a bare map: its regions paint their floors');
});

test('the made-up tokens: Aria and Brute, no actor, A then B by name', () => {
  const t = practiceTokenData();
  assert.deepEqual(t.map((x) => x.name), ['Aria', 'Brute']);
  for (const x of t) { assert.equal(x.actorId, undefined); assert.equal(x.actorLink, false); assert.match(x.texture.src, /^icons\//); }
  assert.ok(t[1].x - t[0].x >= 500, 'apart, so the walk and the effect land on Aria alone');
  assert.deepEqual(tourCast(t.map((x, i) => ({ id: `t${i}`, name: x.name })), 2), { a: { id: 't0', name: 'Aria' }, b: { id: 't1', name: 'Brute' } });
  assert.ok(Object.isFrozen(PRACTICE_TOKENS));
});

test('leftover practice scenes are deleted; the GM\'s scenes never', async () => {
  const deleted = [];
  const saved = { game: globalThis.game, canvas: globalThis.canvas, foundry: globalThis.foundry };
  globalThis.foundry = { documents: { Scene: { deleteDocuments: async (ids) => { deleted.push(...ids); } } } };
  globalThis.canvas = { scene: { id: 'mine' } };
  globalThis.game = { scenes: { contents: [{ id: 'mine', flags: {} }, { id: 'old', flags: { animater: { practice: true } } }, { id: 'other', flags: { animater: {} } }], get: () => null } };
  try {
    await clearPracticeScenes();
    assert.deepEqual(deleted, ['old']);
    let gone = false;
    await dropPracticeScene({ id: 'x', flags: {}, delete: async () => { gone = true; } });
    assert.equal(gone, false, 'not a practice scene: kept');
  } finally { Object.assign(globalThis, saved); }
});
