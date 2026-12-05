import { test } from 'node:test';
import assert from 'node:assert/strict';
import { flashTourSteps, enterFlashPractice, flashSurface } from '../../scripts/ui/flash-tour.mjs';

test('flashTourSteps gives 9 slide and 12 signature steps', () => {
  assert.equal(flashTourSteps(null, null, 'slide').length, 9);
  assert.equal(flashTourSteps(null, null, 'signature').length, 12);
  assert.equal(flashTourSteps(null, null).length, 9, 'slide by default');
  for (const t of ['slide', 'signature']) {
    const steps = flashTourSteps(null, null, t);
    assert.match(steps[0].say, /Press <b>Next<\/b>/);
    assert.match(steps.at(-1).say, /Press <b>Finish<\/b>/);
    assert.ok(steps.every((s) => typeof s.show === 'function' && s.say));
  }
  assert.equal(typeof flashSurface, 'function');
});

test('enterFlashPractice leave puts the editor fields back', () => {
  let renders = 0, stopped = 0;
  const draft = { id: 'mine', name: 'Mine', layers: [] }, undo = ['u'], redo = ['r'];
  const editor = { w: { render: () => { renders++; } }, editing: false, selectedId: 'mine', draft, dirty: true, layerIndex: 2, time: 900, undoStack: undo, redoStack: redo, preview: { stop: () => { stopped++; } }, playing: true };
  const { snapshot, restore, leave } = enterFlashPractice(editor, 'signature');
  assert.deepEqual([editor.editing, editor.selectedId, editor.dirty, editor.layerIndex, editor.time], [true, 'tour-practice', false, 0, 0]);
  assert.equal(editor.draft.name, "Practice: Dragon's Fury");
  assert.equal(renders, 1);
  // The per-step pair: a snapshot, an edit, then the snapshot back.
  const before = snapshot();
  editor.draft.layers.push({ kind: 'text' });
  editor.time = 500;
  restore(before);
  assert.equal(editor.draft.layers.length, 0);
  assert.equal(editor.time, 0);
  leave();
  assert.equal(editor.draft, draft);
  assert.deepEqual([editor.editing, editor.selectedId, editor.dirty, editor.layerIndex, editor.time, editor.playing], [false, 'mine', true, 2, 900, false]);
  assert.equal(editor.undoStack, undo);
  assert.equal(editor.redoStack, redo);
  assert.ok(stopped >= 2, 'a running preview stops');
  assert.equal(renders, 3);
  assert.equal(enterFlashPractice(editor).snapshot().draft.includes('Practice: a sliding title'), true);
});
