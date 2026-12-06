import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makePractice, clearPracticeDocs, PRACTICE_TYPES } from '../../scripts/shell/practice-docs.mjs';

const withGlobals = async (g, fn) => {
  const saved = { game: globalThis.game, foundry: globalThis.foundry };
  Object.assign(globalThis, g);
  try { await fn(); } finally { Object.assign(globalThis, saved); }
};
const COLLECTIONS = { Actor: 'actors', Item: 'items', Combat: 'combats', JournalEntry: 'journal', Macro: 'macros' };
const mk = (id, owner, practice = true) => ({ id, flags: { animater: { ...(practice ? { practice: true } : {}), ...(owner ? { practiceOwner: owner } : {}) } } });

test('makePractice stamps practice, owner and default-none ownership', async () => {
  const made = [];
  const foundry = { documents: { Actor: { create: async (d) => { made.push(d); return { id: 'x', ...d }; } } } };
  await withGlobals({ game: { user: { id: 'u1' } }, foundry }, async () => {
    const doc = await makePractice('Actor', { name: 'Dummy', flags: { animater: { keep: 1 }, other: { a: 1 } }, ownership: { u2: 3 } });
    assert.equal(doc.id, 'x');
    assert.equal(made[0].name, 'Dummy');
    assert.equal(made[0].flags.animater.practice, true);
    assert.equal(made[0].flags.animater.practiceOwner, 'u1');
    assert.equal(made[0].flags.animater.keep, 1);
    assert.deepEqual(made[0].flags.other, { a: 1 });
    assert.deepEqual(made[0].ownership, { default: 0 });
    await assert.rejects(() => makePractice('Scene', {}), /type/);
  });
  assert.equal(Object.isFrozen(PRACTICE_TYPES), true);
  assert.deepEqual([...PRACTICE_TYPES], ['Actor', 'Item', 'Combat', 'JournalEntry', 'Macro']);
});

const world = (docsByType) => {
  const deleted = {};
  const game = { user: { id: 'u2' } };
  const foundry = { documents: {} };
  for (const t of PRACTICE_TYPES) {
    game[COLLECTIONS[t]] = { contents: docsByType[t] ?? [] };
    foundry.documents[t] = { deleteDocuments: async (ids) => { (deleted[t] ??= []).push(...ids); } };
  }
  return { game, foundry, deleted };
};

test('clearPracticeDocs removes only own practice docs across all five types', async () => {
  const w = world({
    Actor: [mk('a1', 'u2'), mk('a2', 'u1')],
    Item: [mk('i1', 'u2'), mk('i2', 'u2', false)],
    Combat: [mk('c1', 'u1'), mk('c2', 'u2')],
    JournalEntry: [mk('j1', 'u2'), mk('j2')],
    Macro: [mk('m1', 'u2'), { id: 'plain', flags: {} }],
  });
  await withGlobals({ game: w.game, foundry: w.foundry }, async () => {
    const n = await clearPracticeDocs();
    assert.equal(n, 6);
    assert.deepEqual(w.deleted, { Actor: ['a1'], Item: ['i1'], Combat: ['c2'], JournalEntry: ['j1', 'j2'], Macro: ['m1'] });
    for (const k of Object.keys(w.deleted)) delete w.deleted[k];
    assert.equal(await clearPracticeDocs('u1'), 2);
    assert.deepEqual(w.deleted, { Actor: ['a2'], Combat: ['c1'] });
  });
});

test('clearPracticeDocs frees hotbar slots holding a removed practice macro', async () => {
  const w = world({ Macro: [mk('m1', 'u2'), mk('m2', 'u1')] });
  const updates = [];
  w.game.user.hotbar = { 1: 'm1', 2: 'keep', 3: 'm1', 4: 'm2' };
  w.game.user.update = async (d) => { updates.push(d); };
  await withGlobals({ game: w.game, foundry: w.foundry }, async () => {
    await clearPracticeDocs();
    assert.deepEqual(w.deleted.Macro, ['m1']);
    assert.equal(updates.length, 1);
    assert.deepEqual(updates[0], { 'hotbar.-=1': null, 'hotbar.-=3': null });
    assert.deepEqual(w.game.user.hotbar, { 2: 'keep', 4: 'm2' });
    updates.length = 0;
    await clearPracticeDocs();
    assert.equal(updates.length, 0, 'no update when nothing changed');
  });
});
