import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PRACTICE_OWNER, isTouring, tourOwner, beginTour, endTour, onTourChange, isForeignPractice } from '../../scripts/shell/tour-session.mjs';
import { practiceSceneData, clearPracticeScenes } from '../../scripts/shell/cutscene-practice-scene.mjs';

const withGlobals = async (g, fn) => {
  const saved = { game: globalThis.game, canvas: globalThis.canvas, foundry: globalThis.foundry };
  Object.assign(globalThis, g);
  try { await fn(); } finally { Object.assign(globalThis, saved); }
};

test('beginTour/endTour flip isTouring and notify listeners once each', () => {
  const seen = [];
  const off = onTourChange((t) => seen.push(t));
  assert.equal(isTouring(), false);
  beginTour('u1');
  assert.equal(isTouring(), true);
  endTour();
  assert.equal(isTouring(), false);
  assert.deepEqual(seen, [true, false]);
  off();
  beginTour('u1'); endTour();
  assert.deepEqual(seen, [true, false], 'unsubscribed');
});

test('tourOwner is null when not touring', () => {
  assert.equal(tourOwner(), null);
  beginTour('u7');
  assert.equal(tourOwner(), 'u7');
  endTour();
  assert.equal(tourOwner(), null);
});

test('practiceSceneData(owner) carries the owner flag', () => {
  assert.equal(PRACTICE_OWNER, 'practiceOwner');
  assert.equal(practiceSceneData('u3').flags.animater[PRACTICE_OWNER], 'u3');
});

test('clearPracticeScenes deletes only the given owner\'s practice scenes', async () => {
  const deleted = [];
  const mk = (id, owner) => ({ id, flags: { animater: { practice: true, ...(owner ? { practiceOwner: owner } : {}) } } });
  const game = { user: { id: 'u2' }, scenes: { contents: [mk('a', 'u1'), mk('b', 'u2'), mk('legacy'), mk('shown', 'u1'), { id: 'gm', flags: {} }], get: () => null } };
  const foundry = { documents: { Scene: { deleteDocuments: async (ids) => { deleted.push(...ids); } } } };
  await withGlobals({ game, foundry, canvas: { scene: { id: 'shown' } } }, async () => {
    await clearPracticeScenes('u1');
    assert.deepEqual(deleted, ['a']);
    deleted.length = 0;
    await clearPracticeScenes();
    assert.deepEqual(deleted, ['b', 'legacy'], 'no owner counts as the current user\'s');
  });
});

test('isForeignPractice is true for another owner\'s scene and its tokens, false for own and non-practice', async () => {
  const scene = (owner) => ({ flags: { animater: { practice: true, practiceOwner: owner } } });
  await withGlobals({ game: { user: { id: 'me' } } }, async () => {
    assert.equal(isForeignPractice(scene('other')), true);
    assert.equal(isForeignPractice({ parent: scene('other') }), true);
    assert.equal(isForeignPractice(scene('me')), false);
    assert.equal(isForeignPractice({ parent: scene('me') }), false);
    assert.equal(isForeignPractice({ flags: {} }), false);
    assert.equal(isForeignPractice({ parent: { flags: {} } }), false);
    assert.equal(isForeignPractice(null), false);
  });
});
