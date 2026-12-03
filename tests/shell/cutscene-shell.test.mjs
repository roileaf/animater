import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stageAt } from '../../scripts/shell/cutscene-shell.mjs';
import { newCutscene } from '../../scripts/engines/cutscene/cutscene-model.mjs';

const cs = (over = {}) => ({ ...newCutscene('Intro'), ...over });

test('token with no keys is left out', () => {
  const c = cs({ tokens: { a: [{ t: 0, x: 0, y: 0 }, { t: 2, x: 100, y: 0 }], b: [] } });
  const stage = stageAt(c, 1, { tokens: new Set(['a', 'b', 'c']) });
  assert.deepEqual(Object.keys(stage.tokens), ['a']);
  assert.deepEqual(stage.tokens.a, { x: 50, y: 0, alpha: 1 });
});

test('a token no longer on the scene is left out', () => {
  const c = cs({ tokens: { gone: [{ t: 0, x: 0, y: 0 }] } });
  assert.deepEqual(stageAt(c, 0, { tokens: new Set() }).tokens, {});
});

test('no camera keys gives camera null', () => {
  assert.equal(stageAt(cs(), 3, {}).camera, null);
});

test('camera comes from the keys at t', () => {
  const c = cs({ camera: [{ t: 0, x: 0, y: 0, scale: 1, take: 1 }, { t: 1, x: 10, y: 20, scale: 2, take: 1 }] });
  assert.deepEqual(stageAt(c, 0.5, {}).camera, { x: 5, y: 10, scale: 1.5 });
});

test('line and title pass through at t', () => {
  const line = { t: 1, d: 2, who: 'Lich', text: 'Too late.' };
  const title = { t: 0, d: 1.5, text: 'CHAPTER III' };
  const c = cs({ lines: [line], titles: [title] });
  const at1 = stageAt(c, 1.2, {});
  assert.deepEqual(at1.line, line);
  assert.deepEqual(at1.title, title);
  const at4 = stageAt(c, 4, {});
  assert.equal(at4.line, null);
  assert.equal(at4.title, null);
});

test('seeking while playing pauses at the new time, so nothing skipped fires', async () => {
  const { seek } = await import('../../scripts/shell/cutscene-shell.mjs');
  const { startsBetween } = await import('../../scripts/engines/cutscene/cutscene-model.mjs');
  const effects = [{ t: 2, d: 1 }, { t: 5, d: 1 }];
  const playing = { t: 1, lastT: 1, playing: true, heldAtBeat: false };
  const after = seek(playing, 7);
  assert.deepEqual(after, { t: 7, lastT: 7, playing: false, heldAtBeat: false });
  assert.deepEqual(startsBetween(effects, after.lastT, after.t + 0.016), []);
  assert.deepEqual(seek({ t: 2, lastT: 2, playing: false, heldAtBeat: true }, 1), { t: 1, lastT: 1, playing: false, heldAtBeat: false });
});
