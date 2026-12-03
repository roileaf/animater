import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newCutscene, cameraAt, tokenAt, lineAt, titleAt, startsBetween, beatBetween, appearsBetween, clockAt } from '../../../scripts/engines/cutscene/cutscene-model.mjs';

const cut = (over = {}) => ({ ...newCutscene('Test'), ...over });

test('newCutscene: empty, with a random 16 character id', () => {
  const a = newCutscene('Intro');
  const b = newCutscene('Intro');
  assert.match(a.id, /^[a-z0-9]{16}$/);
  assert.notEqual(a.id, b.id);
  assert.equal(a.name, 'Intro');
  assert.equal(a.length, 16);
  assert.equal(a.keepEnd, false);
  assert.deepEqual([a.camera, a.beats, a.effects, a.lines, a.titles, a.sounds], [[], [], [], [], [], []]);
  assert.deepEqual(a.tokens, {});
});

test('cameraAt eases between hand keys', () => {
  const cs = cut({ camera: [{ t: 0, x: 0, y: 0, scale: 1 }, { t: 2, x: 100, y: 0, scale: 1 }] });
  assert.equal(cameraAt(cs, 1).x, 50);
  assert.equal(cameraAt(cs, 0.5).x, 15.625);
});

test('cameraAt is linear inside one take', () => {
  const cs = cut({ camera: [{ t: 0, x: 0, y: 0, scale: 1, take: 1 }, { t: 1, x: 10, y: 0, scale: 1, take: 1 }] });
  assert.equal(cameraAt(cs, 0.25).x, 2.5);
});

test('cameraAt holds the ends', () => {
  const cs = cut({ camera: [{ t: 1, x: 5, y: 6, scale: 2 }, { t: 3, x: 9, y: 9, scale: 1 }] });
  assert.deepEqual(cameraAt(cs, 0), { x: 5, y: 6, scale: 2 });
  assert.deepEqual(cameraAt(cs, 10), { x: 9, y: 9, scale: 1 });
});

test('cameraAt with no keys is null', () => {
  assert.equal(cameraAt(cut(), 1), null);
});

test('cameraAt sorts keys that were recorded out of order', () => {
  const cs = cut({ camera: [{ t: 2, x: 100, y: 0, scale: 1 }, { t: 0, x: 0, y: 0, scale: 1 }] });
  assert.equal(cameraAt(cs, 1).x, 50);
});

test('tokenAt fades in from hidden', () => {
  const cs = cut({ tokens: { lich: [{ t: 0, x: 0, y: 0, hidden: true }, { t: 2, x: 100, y: 40 }] } });
  assert.equal(tokenAt(cs, 'lich', 0.25).alpha, 0.5);
  assert.equal(tokenAt(cs, 'lich', 1).alpha, 1);
  assert.equal(tokenAt(cs, 'lich', 1).x, 50);
  assert.equal(tokenAt(cs, 'lich', 1).y, 20);
  assert.equal(tokenAt(cs, 'lich', 0).alpha, 0);
});

test('tokenAt holds the ends and knows nothing of other tokens', () => {
  const cs = cut({ tokens: { a: [{ t: 1, x: 1, y: 2 }, { t: 2, x: 3, y: 4, hidden: true }] } });
  assert.deepEqual(tokenAt(cs, 'a', 0), { x: 1, y: 2, alpha: 1 });
  assert.deepEqual(tokenAt(cs, 'a', 5), { x: 3, y: 4, alpha: 0 });
  assert.equal(tokenAt(cs, 'nobody', 1), null);
});

test('lineAt respects duration', () => {
  const line = { t: 1, d: 2, who: 'x', text: 'hi' };
  const cs = cut({ lines: [line] });
  assert.equal(lineAt(cs, 1), line);
  assert.equal(lineAt(cs, 2.9), line);
  assert.equal(lineAt(cs, 3), null);
  assert.equal(lineAt(cs, 0.9), null);
});

test('titleAt uses the same window', () => {
  const title = { t: 0, d: 1, text: 'Act I' };
  const cs = cut({ titles: [title] });
  assert.equal(titleAt(cs, 0.5), title);
  assert.equal(titleAt(cs, 1), null);
});

test('startsBetween takes items that start in (t0, t1]', () => {
  const list = [{ t: 1 }, { t: 2 }, { t: 3 }];
  assert.deepEqual(startsBetween(list, 1, 2), [{ t: 2 }]);
  assert.deepEqual(startsBetween(list, 0, 3).length, 3);
});

test('beatBetween finds the crossed beat', () => {
  const cs = cut({ beats: [{ t: 5 }] });
  assert.deepEqual(beatBetween(cs, 4.9, 5.0), { t: 5 });
  assert.equal(beatBetween(cs, 5.0, 5.1), null);
});

test('appearsBetween reports a reveal once', () => {
  const cs = cut({ tokens: { lich: [{ t: 0, x: 0, y: 0, hidden: true }, { t: 6.6, x: 0, y: 0 }], seoni: [{ t: 0, x: 0, y: 0 }] } });
  assert.deepEqual(appearsBetween(cs, 6.5, 6.7), ['lich']);
  assert.deepEqual(appearsBetween(cs, 6.7, 7), []);
});

test('clockAt', () => {
  const s = { startedAt: 1000, from: 2, held: false };
  assert.equal(clockAt(s, 3500), 4.5);
  assert.equal(clockAt({ ...s, held: true }, 3500), 2);
});
