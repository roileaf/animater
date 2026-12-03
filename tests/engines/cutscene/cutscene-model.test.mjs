import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newCutscene, cameraAt, tokenAt, lineAt, titleAt, startsBetween, beatBetween, appearsBetween, clockAt, REVEAL_FADE_S, takeStart, recordCamera, recordToken, takeEnd, takesOf, slideTake, deleteTake, packCutscene, unpackCutscene } from '../../../scripts/engines/cutscene/cutscene-model.mjs';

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
  assert.equal(tokenAt(cs, 'lich', 1).alpha, 0);
  assert.ok(Math.abs(tokenAt(cs, 'lich', 1.8).alpha - 0.5) < 1e-9);
  assert.equal(tokenAt(cs, 'lich', 2).alpha, 1);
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

const cam = (t, x = 0) => ({ t, x, y: 0, scale: 1 });

test('takeStart numbers takes after the highest one', () => {
  assert.deepEqual(takeStart(cut()), { take: 1, cameraFrom: null, tokenFrom: {} });
  const cs = cut({ camera: [{ ...cam(0), take: 3 }], tokens: { a: [{ t: 0, x: 0, y: 0, take: 5 }] } });
  assert.equal(takeStart(cs).take, 6);
});

test('recordCamera overwrites only inside the take span', () => {
  const cs = cut({ camera: [cam(1), cam(3), cam(6)] });
  const rec = takeStart(cs);
  for (const t of [2.5, 2.6, 3.0, 3.5, 4.0]) recordCamera(cs, rec, t, { x: t * 10, y: 0, scale: 1 });
  const ts = cs.camera.map((k) => k.t).sort((a, b) => a - b);
  assert.deepEqual(ts, [1, 2.5, 2.6, 3, 3.5, 4, 6]);
  assert.equal(rec.cameraFrom, 2.5);
  assert.equal(cs.camera.filter((k) => k.take == null).length, 3 - 1);
  assert.ok(cs.camera.some((k) => k.t === 3 && k.take === rec.take));
});

test('recordToken leaves other tokens alone', () => {
  const c2 = [{ t: 1, x: 5, y: 5 }];
  const cs = cut({ tokens: { c2: [...c2], c1: [{ t: 1, x: 0, y: 0 }] } });
  const rec = takeStart(cs);
  recordToken(cs, rec, 'c1', 0.5, { x: 1, y: 1 });
  recordToken(cs, rec, 'c1', 2, { x: 2, y: 2 });
  assert.deepEqual(cs.tokens.c2, c2);
  assert.equal(cs.tokens.c1.length, 2);
  assert.equal(rec.tokenFrom.c1, 0.5);
});

test('recording extends the length', () => {
  const cs = cut();
  const rec = takeStart(cs);
  recordCamera(cs, rec, 10, { x: 0, y: 0, scale: 1 });
  assert.equal(cs.length, 16);
  recordCamera(cs, rec, 15.8, { x: 0, y: 0, scale: 1 });
  assert.equal(cs.length, 18);
  recordToken(cs, rec, 'a', 19.1, { x: 0, y: 0 });
  assert.equal(cs.length, 22);
});

test('takeEnd reports touched tracks', () => {
  const cs = cut();
  assert.deepEqual(takeEnd(cs, takeStart(cs)), { camera: false, tokens: [] });
  const rec = takeStart(cs);
  recordCamera(cs, rec, 1, { x: 0, y: 0, scale: 1 });
  recordToken(cs, rec, 'c1', 1, { x: 0, y: 0 });
  assert.deepEqual(takeEnd(cs, rec), { camera: true, tokens: ['c1'] });
});

test('overwriting a reveal keeps the token visible', () => {
  const cs = cut({ tokens: { lich: [{ t: 0, x: 0, y: 0, hidden: true }, { t: 6.6, x: 0, y: 0 }, { t: 9, x: 0, y: 0 }] } });
  const rec = takeStart(cs);
  for (let t = 6; t <= 7.001; t += 0.25) recordToken(cs, rec, 'lich', t, { x: 10, y: 10 });
  assert.equal(tokenAt(cs, 'lich', 8).alpha, 1);
  assert.equal(tokenAt(cs, 'lich', 0).alpha, 0);
  assert.ok(!cs.tokens.lich.some((k) => k.t === 6.6));
  const first = cs.tokens.lich.find((k) => k.take === rec.take);
  assert.equal(first.t, 6);
  assert.ok(!first.hidden);
  assert.deepEqual(appearsBetween(cs, 5.9, 6.1), ['lich']);
});

test('takesOf lists the takes of a track', () => {
  const keys = [{ t: 5, take: 2 }, { t: 1 }, { t: 2, take: 1 }, { t: 4, take: 1 }];
  assert.deepEqual(takesOf(keys), [{ take: 1, t0: 2, t1: 4, count: 2 }, { take: 2, t0: 5, t1: 5, count: 1 }]);
});

test('slideTake moves every sample and clamps at 0', () => {
  const cs = cut({ camera: [{ ...cam(1), take: 1 }, { ...cam(3), take: 1 }, cam(2)], tokens: { a: [{ t: 2, x: 0, y: 0, take: 1 }] } });
  slideTake(cs, 'camera', 1, 2);
  assert.deepEqual(cs.camera.map((k) => k.t), [3, 5, 2]);
  slideTake(cs, 'camera', 1, -10);
  assert.deepEqual(cs.camera.map((k) => k.t), [0, 2, 2]);
  slideTake(cs, 'a', 1, 1.5);
  assert.equal(cs.tokens.a[0].t, 3.5);
});

test('deleteTake removes only that take', () => {
  const cs = cut({ camera: [{ ...cam(1), take: 1 }, { ...cam(2), take: 2 }, cam(3)], tokens: { a: [{ t: 1, x: 0, y: 0, take: 1 }] } });
  deleteTake(cs, 'camera', 1);
  assert.deepEqual(cs.camera.map((k) => k.t), [2, 3]);
  deleteTake(cs, 'a', 1);
  assert.equal(tokenAt(cs, 'a', 1), null);
});

test('pack/unpack round-trips', () => {
  const cs = cut({
    camera: [cam(0), { t: 1.234, x: 10.4, y: 20.6, scale: 1.23456, take: 1 }, { t: 2.5, x: 11, y: 21, scale: 1.5, take: 1 }],
    tokens: { a: [{ t: 0, x: 0, y: 0, hidden: true }, { t: 3.456, x: 5.5, y: 6.4, take: 2 }, { t: 4, x: 7, y: 8, take: 2 }] },
    lines: [{ t: 1, d: 2, who: 'x', text: 'hi' }],
  });
  const packed = packCutscene(cs);
  assert.deepEqual(packed.camera[1], { take: 1, s: [[1.23, 10, 21, 1.235], [2.5, 11, 21, 1.5]] });
  const back = unpackCutscene(JSON.parse(JSON.stringify(packed)), new Set(['a']));
  assert.deepEqual(back.camera, [cam(0), { t: 1.23, x: 10, y: 21, scale: 1.235, take: 1 }, { t: 2.5, x: 11, y: 21, scale: 1.5, take: 1 }]);
  assert.deepEqual(back.tokens.a, [{ t: 0, x: 0, y: 0, hidden: true }, { t: 3.46, x: 6, y: 6, take: 2 }, { t: 4, x: 7, y: 8, take: 2 }]);
  assert.deepEqual(back.lines, cs.lines);
  assert.equal(back.id, cs.id);
});

test('unpack drops tokens no longer on the scene', () => {
  const cs = cut({ tokens: { a: [{ t: 0, x: 0, y: 0 }], b: [{ t: 0, x: 1, y: 1 }] } });
  const back = unpackCutscene(packCutscene(cs), new Set(['a']));
  assert.deepEqual(Object.keys(back.tokens), ['a']);
});

test('unpack tolerates missing and garbled fields', () => {
  for (const bad of [null, undefined, 5, {}, { camera: 'x', tokens: [], lines: null, length: 'no' }]) {
    const back = unpackCutscene(bad, new Set());
    assert.deepEqual([back.camera, back.beats, back.effects, back.lines, back.titles, back.sounds], [[], [], [], [], [], []]);
    assert.deepEqual(back.tokens, {});
    assert.equal(back.length, 16);
  }
});

test('a reveal fades in only during the last REVEAL_FADE_S before the visible key', () => {
  assert.equal(REVEAL_FADE_S, 0.4);
  const cs = cut({ tokens: { lich: [{ t: 0, x: 0, y: 0, hidden: true }, { t: 6.6, x: 0, y: 0 }], q: [{ t: 0, x: 0, y: 0, hidden: true }, { t: 0.2, x: 0, y: 0 }] } });
  assert.equal(tokenAt(cs, 'lich', 3).alpha, 0);
  assert.ok(Math.abs(tokenAt(cs, 'lich', 6.4).alpha - 0.5) < 1e-9);
  assert.equal(tokenAt(cs, 'lich', 6.6).alpha, 1);
  assert.ok(Math.abs(tokenAt(cs, 'q', 0.1).alpha - 0.5) < 1e-9);
});

test('unpack drops garbled rows and keys, keeps valid ones', () => {
  const stored = {
    length: -3,
    camera: [{ take: 1, s: [[1, 2], ['a', 1, 2, 1], [1, 2, 3, 1]] }, { t: 'x', x: 1, y: 2, scale: 1 }, { t: 0, x: 0, y: 0, scale: 1 }],
    tokens: { a: [{ take: 1, s: [[1, 2], ['a', 1, 2], [1, 2, 3]] }, { t: 'x', x: 1, y: 2 }, { t: 0, x: 1, y: 1, hidden: true }] },
  };
  const back = unpackCutscene(stored, new Set(['a']));
  assert.deepEqual(back.camera, [{ t: 0, x: 0, y: 0, scale: 1 }, { t: 1, x: 2, y: 3, scale: 1, take: 1 }]);
  assert.deepEqual(back.tokens.a, [{ t: 0, x: 1, y: 1, hidden: true }, { t: 1, x: 2, y: 3, take: 1 }]);
  assert.equal(back.length, 16);
});

test('a token hidden when its take starts gets a hidden key at 0 at its first sample, and reveals there', () => {
  const cs = newCutscene('Intro');
  const rec = takeStart(cs);
  recordToken(cs, rec, 'g', 2, { x: 100, y: 50 }, { startsHidden: true });
  recordToken(cs, rec, 'g', 2.1, { x: 120, y: 50 }, { startsHidden: true });
  const keys = cs.tokens.g;
  assert.deepEqual(keys.filter((k) => k.hidden), [{ t: 0, x: 100, y: 50, hidden: true }]);
  assert.equal(keys.filter((k) => k.hidden).length, 1);
  assert.equal(tokenAt(cs, 'g', 1).alpha, 0);
  assert.equal(tokenAt(cs, 'g', 2).alpha, 1);
  assert.deepEqual(appearsBetween(cs, 1.9, 2), ['g']);
  // The hidden key survives packing and the take's own bar.
  const back = unpackCutscene(packCutscene(cs));
  assert.equal(back.tokens.g.filter((k) => k.hidden).length, 1);
  assert.deepEqual(takeEnd(cs, rec).tokens, ['g']);
});

test('no hidden key when the token already has keys before the take, or was not hidden', () => {
  const cs = newCutscene('Intro');
  cs.tokens.g = [{ t: 0.5, x: 0, y: 0 }];
  recordToken(cs, takeStart(cs), 'g', 2, { x: 100, y: 50 }, { startsHidden: true });
  assert.equal(cs.tokens.g.some((k) => k.hidden), false);
  const plain = newCutscene('Plain');
  recordToken(plain, takeStart(plain), 'h', 2, { x: 1, y: 1 });
  assert.equal(plain.tokens.h.some((k) => k.hidden), false);
});

test('a take that starts at 0 on a hidden token reveals at 0', () => {
  const cs = cut();
  const rec = takeStart(cs);
  recordToken(cs, rec, 'g', 0, { x: 5, y: 5 }, { startsHidden: true });
  recordToken(cs, rec, 'g', 0.5, { x: 9, y: 5 }, { startsHidden: true });
  assert.deepEqual(cs.tokens.g.filter((k) => k.t === 0).map((k) => !!k.hidden), [true, false]);
  assert.equal(tokenAt(cs, 'g', 0).alpha, 1);
  assert.equal(tokenAt(cs, 'g', 0.25).alpha, 1);
  assert.deepEqual(appearsBetween(cs, -1e-6, 0), ['g']);
  assert.deepEqual(appearsBetween(cs, 0, 1), []);
  // The order the keys are stored in does not matter: at the same time the hidden one comes first.
  const flipped = cut({ tokens: { g: [{ t: 0, x: 5, y: 5, take: 1 }, { t: 0, x: 5, y: 5, hidden: true }] } });
  assert.equal(tokenAt(flipped, 'g', 0).alpha, 1);
  assert.deepEqual(appearsBetween(flipped, -1e-6, 0), ['g']);
});

test('unpack keeps only timed things with a finite t (and d where it has one), so playback never reads junk', () => {
  const back = unpackCutscene({
    beats: [{ t: 2 }, null, 'x', { t: 'soon' }, { t: NaN }, {}],
    effects: [{ t: 1, d: 1.5, effect: 'a' }, { t: 1, effect: 'no d' }, { t: 1, d: 'long' }, { t: Infinity }, 7],
    lines: [{ t: 0, d: 2, text: 'ok' }, { t: 0, text: 'no d' }, { t: 0, d: NaN }, null],
    titles: [{ t: 1, d: 2, text: 'T' }, { d: 2, text: 'no t' }],
    sounds: [{ t: 3, d: 1.5, src: 's.ogg' }, { t: null, src: 'x' }, [1, 2]],
  });
  assert.deepEqual(back.beats, [{ t: 2 }]);
  assert.deepEqual(back.effects.map((e) => e.effect), ['a', 'no d']);
  assert.deepEqual(back.lines.map((l) => l.text), ['ok']);
  assert.deepEqual(back.titles.map((l) => l.text), ['T']);
  assert.deepEqual(back.sounds.map((s) => s.src), ['s.ogg']);
  // And what is left is safe to play through.
  assert.doesNotThrow(() => { startsBetween(back.effects, -1, 10); beatBetween(back, -1, 10); lineAt(back, 1); titleAt(back, 1); });
});
