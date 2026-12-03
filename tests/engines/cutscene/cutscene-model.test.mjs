import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newCutscene, newShot, DRIFT, driftPose, shotStarts, shotsLength, compileShots, endState, cameraAt, tokenAt, lineAt, titleAt, startsBetween, beatBetween, appearsBetween, clockAt, REVEAL_FADE_S, packCutscene, unpackCutscene, packTimeline, unpackTimeline } from '../../../scripts/engines/cutscene/cutscene-model.mjs';

const cut = (over = {}) => ({ id: 'x', name: 'Test', keepEnd: false, length: 16, camera: [], beats: [], tokens: {}, effects: [], lines: [], titles: [], sounds: [], ...over });

test('newCutscene: empty, with a random 16 character id', () => {
  const a = newCutscene('Intro');
  const b = newCutscene('Intro');
  assert.match(a.id, /^[a-z0-9]{16}$/);
  assert.notEqual(a.id, b.id);
  assert.equal(a.name, 'Intro');
  assert.equal(a.keepEnd, false);
  assert.deepEqual(a.shots, []);
});

test('cameraAt eases between hand keys', () => {
  const cs = cut({ camera: [{ t: 0, x: 0, y: 0, scale: 1 }, { t: 2, x: 100, y: 0, scale: 1 }] });
  assert.equal(cameraAt(cs, 1).x, 50);
  assert.equal(cameraAt(cs, 0.5).x, 15.625);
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

test('a reveal fades in only during the last REVEAL_FADE_S before the visible key', () => {
  assert.equal(REVEAL_FADE_S, 0.4);
  const cs = cut({ tokens: { lich: [{ t: 0, x: 0, y: 0, hidden: true }, { t: 6.6, x: 0, y: 0 }], q: [{ t: 0, x: 0, y: 0, hidden: true }, { t: 0.2, x: 0, y: 0 }] } });
  assert.equal(tokenAt(cs, 'lich', 3).alpha, 0);
  assert.ok(Math.abs(tokenAt(cs, 'lich', 6.4).alpha - 0.5) < 1e-9);
  assert.equal(tokenAt(cs, 'lich', 6.6).alpha, 1);
  assert.ok(Math.abs(tokenAt(cs, 'q', 0.1).alpha - 0.5) < 1e-9);
});

const shot = (over = {}) => ({ ...newShot({ x: 0, y: 0, scale: 1 }), ...over });
const at = (x, over = {}) => shot({ cam: { x, y: 0, scale: 1 }, ...over });
const T = (shots, start = {}) => compileShots({ id: 'a', name: 'n', keepEnd: false, shots }, start);
const S1 = { t1: { x: 0, y: 0, hidden: false } };

test('newShot has the documented defaults and copies the framing', () => {
  const c = { x: 1, y: 2, scale: 3 };
  const s = newShot(c);
  assert.deepEqual(s, { cam: c, enter: 'glide', glide: 1.5, dur: 3, drift: 'none', moves: {}, show: {}, title: '', who: '', line: '', sound: null, fx: [], wait: false });
  assert.notEqual(s.cam, c);
  assert.deepEqual(DRIFT, { none: 1, in: 1.18, out: 0.85 });
});

test('driftPose scales by the drift', () => {
  const s = shot({ cam: { x: 5, y: 6, scale: 2 }, drift: 'out' });
  assert.deepEqual(driftPose(s, 0), { x: 5, y: 6, scale: 2 });
  assert.ok(Math.abs(driftPose(s, 1).scale - 1.7) < 1e-9);
  assert.ok(Math.abs(driftPose(s, 0.5).scale - 2 * 0.925) < 1e-9);
});

test('shotStarts and shotsLength sum the durations', () => {
  const shots = [shot({ dur: 2 }), shot({ dur: 3 }), shot({ dur: 1 })];
  assert.deepEqual(shotStarts(shots), [0, 2, 5]);
  assert.equal(shotsLength(shots), 6);
  assert.equal(shotsLength([]), 0);
});

test('compileShots: first shot camera key at 0 and drifted key at its end', () => {
  const tl = T([shot({ cam: { x: 100, y: 200, scale: 1 }, dur: 4, drift: 'in' })]);
  assert.deepEqual(cameraAt(tl, 0), { x: 100, y: 200, scale: 1 });
  assert.ok(Math.abs(cameraAt(tl, 4).scale - 1.18) < 1e-9);
});

test('compileShots: a cut shows the new framing just after the shot starts', () => {
  const tl = T([at(0, { dur: 2 }), at(500, { enter: 'cut', dur: 2 })]);
  assert.equal(cameraAt(tl, 2.01).x, 500);
  assert.equal(cameraAt(tl, 1.99).x, 0);
});

test('compileShots: a glide eases from the previous end over glide seconds', () => {
  const tl = T([at(0, { dur: 2 }), at(1000, { enter: 'glide', glide: 1, dur: 3 })]);
  assert.equal(cameraAt(tl, 2).x, 0);
  assert.equal(cameraAt(tl, 2.5).x, 500);
  assert.equal(cameraAt(tl, 3).x, 1000);
});

test('compileShots: glide longer than the shot is clamped to the shot', () => {
  const tl = T([at(0, { dur: 2 }), at(1000, { enter: 'glide', glide: 9, dur: 2 })]);
  assert.equal(cameraAt(tl, 4).x, 1000);
  assert.equal(cameraAt(tl, 3).x, 500);
});

test('compileShots: a glide as long as a drifting shot does not pop the zoom', () => {
  const tl = T([at(0, { dur: 2 }), at(1000, { glide: 2, dur: 2, drift: 'in' })]);
  assert.ok(Math.abs(cameraAt(tl, 4).scale - 1.18) < 1e-9);
  assert.ok(cameraAt(tl, 3.99).scale > 1);
});

test('compileShots: a walking token goes from its start to its target over the shot', () => {
  const tl = T([shot({ dur: 2, moves: { t1: { x: 100, y: 0 } } })], S1);
  assert.equal(tokenAt(tl, 't1', 1).x, 50);
  assert.equal(tokenAt(tl, 't1', 2).x, 100);
});

test('compileShots: tokens not named in any shot get no keys', () => {
  const tl = T([shot({ moves: { t1: { x: 1, y: 1 } } })], { ...S1, t2: { x: 5, y: 5, hidden: false } });
  assert.deepEqual(Object.keys(tl.tokens), ['t1']);
});

test('compileShots: appears fades in over 0.4 s from the shot start', () => {
  const tl = T([shot({ dur: 2, show: { t1: false } }), shot({ dur: 3, show: { t1: true } })], S1);
  assert.equal(tokenAt(tl, 't1', 1).alpha, 0);
  assert.equal(tokenAt(tl, 't1', 2.4).alpha, 1);
  assert.ok(tokenAt(tl, 't1', 2.2).alpha > 0 && tokenAt(tl, 't1', 2.2).alpha < 1);
  assert.deepEqual(appearsBetween(tl, 2, 2.5), ['t1']);
});

test('compileShots: vanishes at the shot start', () => {
  const tl = T([shot({ dur: 2, moves: { t1: { x: 5, y: 5 } } }), shot({ dur: 2, show: { t1: false } })], S1);
  assert.equal(tokenAt(tl, 't1', 1.9).alpha, 1);
  assert.equal(tokenAt(tl, 't1', 2.01).alpha, 0);
  assert.equal(tokenAt(tl, 't1', 3.9).alpha, 0);
});

test('compileShots: a token hidden in Foundry starts hidden', () => {
  const start = { t1: { x: 0, y: 0, hidden: true } };
  const tl = T([shot({ dur: 2, moves: { t1: { x: 100, y: 0 } } })], start);
  for (const t of [0, 1, 2, 5]) assert.equal(tokenAt(tl, 't1', t).alpha, 0);
  const shown = T([shot({ dur: 2, moves: { t1: { x: 100, y: 0 } } }), shot({ dur: 2, show: { t1: true } })], start);
  assert.equal(tokenAt(shown, 't1', 3.9).alpha, 1);
});

test('compileShots: line, title, sound, effect and wait times', () => {
  const tl = T([shot({ dur: 4, line: 'Hi', who: 'Lich', title: 'III', sound: { src: 'a.ogg', volume: 0.8 }, fx: [{ effect: 'Fire', when: 'middle', x: 5, y: 6 }], wait: true })]);
  assert.deepEqual(tl.lines, [{ t: 0.2, d: 3.7, who: 'Lich', text: 'Hi' }]);
  assert.deepEqual(tl.titles, [{ t: 0, d: 2.2, text: 'III' }]);
  assert.deepEqual(tl.sounds, [{ t: 0, d: 4, src: 'a.ogg', volume: 0.8 }]);
  assert.deepEqual(tl.effects, [{ t: 2, d: 1.5, effect: 'Fire', x: 5, y: 6 }]);
  assert.deepEqual(tl.beats, [{ t: 4 }]);
  assert.equal(tl.length, 4);
});

test('compileShots: a later shot offsets everything by its start', () => {
  const tl = T([shot({ dur: 2 }), shot({ dur: 3, line: 'Yo', fx: [{ effect: 'Z', when: 'end', attach: 't1' }] })], S1);
  assert.equal(tl.lines[0].t, 2.2);
  assert.ok(Math.abs(tl.lines[0].d - 2.7) < 1e-9);
  assert.deepEqual(tl.effects, [{ t: 3.5, d: 1.5, effect: 'Z', attach: 't1' }]);
});

test('compileShots: after a wait, the next shot title, sound and start effect wait for Continue', () => {
  const tl = T([shot({ dur: 2, wait: true }), shot({ dur: 3, title: 'III', sound: { src: 'r.ogg', volume: 1 }, line: 'Hi', fx: [{ effect: 'S', when: 'start', x: 1, y: 1 }, { effect: 'M', when: 'middle', x: 1, y: 1 }] })]);
  assert.deepEqual(tl.beats, [{ t: 2 }]);
  assert.deepEqual(startsBetween(tl.sounds, 0, 2), []);
  assert.deepEqual(startsBetween(tl.effects, 0, 2), []);
  assert.equal(titleAt(tl, 2), null);
  assert.equal(tl.titles[0].t, 2.01);
  assert.equal(tl.sounds[0].t, 2.01);
  assert.equal(tl.effects[0].t, 2.01);
  assert.equal(titleAt(tl, 2.01).text, 'III');
  assert.equal(tl.effects[1].t, 3.5);
  assert.equal(tl.lines[0].t, 2.2);
});

test('compileShots: without a wait, the next shot starts its title, sound and effect at its start', () => {
  const tl = T([shot({ dur: 2 }), shot({ dur: 3, title: 'III', sound: { src: 'r.ogg', volume: 1 }, fx: [{ effect: 'S', when: 'start', x: 1, y: 1 }] })]);
  assert.deepEqual([tl.titles[0].t, tl.sounds[0].t, tl.effects[0].t], [2, 2, 2]);
});

test('compileShots: empty line and title are left out', () => {
  const tl = T([shot({ dur: 2, line: '', title: '' })]);
  assert.deepEqual([tl.lines, tl.titles], [[], []]);
});

test('compileShots: effect at the end of a short shot never starts before the shot', () => {
  const tl = T([shot({ dur: 2 }), shot({ dur: 1, fx: [{ effect: 'F', when: 'end', x: 0, y: 0 }] })]);
  assert.equal(tl.effects[0].t, 2);
});

test('compileShots: ids missing from start are skipped', () => {
  let tl;
  assert.doesNotThrow(() => { tl = T([shot({ moves: { gone: { x: 1, y: 1 } }, show: { gone: false } })], {}); });
  assert.equal(tl.tokens.gone, undefined);
});

test('compileShots: no shots gives length 0 and no camera keys', () => {
  const tl = T([]);
  assert.equal(tl.length, 0);
  assert.equal(cameraAt(tl, 0), null);
});

test('compileShots: carries id, name and keepEnd', () => {
  const tl = compileShots({ id: 'q', name: 'N', keepEnd: true, shots: [] }, {});
  assert.deepEqual([tl.id, tl.name, tl.keepEnd], ['q', 'N', true]);
});

test('endState: token positions and hidden at the end of each shot', () => {
  const cs = { shots: [shot({ dur: 2, moves: { t1: { x: 100, y: 0 } } }), shot({ dur: 2, show: { t1: false } })] };
  assert.deepEqual(endState(cs, S1, 0).tokens.t1, { x: 100, y: 0, hidden: false });
  assert.deepEqual(endState(cs, S1, 1).tokens.t1, { x: 100, y: 0, hidden: true });
  assert.equal(endState(cs, S1, 0).cam.x, 0);
});

test('unpackCutscene: sanitises shots', () => {
  const stored = { id: 'a', shots: [{ dur: -1, glide: 99, drift: 'zz', enter: 'x', cam: { x: '1', y: 2, scale: 0 }, moves: { gone: { x: 1, y: 1 }, t1: { x: 3, y: 4 } }, fx: [{ effect: 'F', when: 'q' }] }] };
  const [s] = unpackCutscene(stored, new Set(['t1'])).shots;
  assert.equal(s.dur, 0.5);
  assert.equal(s.glide, 0.5);
  assert.equal(s.drift, 'none');
  assert.equal(s.enter, 'glide');
  assert.deepEqual(s.cam, { x: 0, y: 2, scale: 1 });
  assert.deepEqual(s.moves, { t1: { x: 3, y: 4 } });
  assert.deepEqual(s.fx, []);
  const kept = unpackCutscene({ shots: [{ fx: [{ effect: 'F', when: 'q', x: 1, y: 2 }, { when: 'end', attach: 't1' }, { effect: 'G', attach: 'gone' }] }] }, new Set(['t1'])).shots[0].fx;
  assert.deepEqual(kept, [{ effect: 'F', when: 'start', x: 1, y: 2 }, { effect: '', when: 'end', attach: 't1' }]);
});

test('unpackCutscene: an old entry without shots loads empty', () => {
  const back = unpackCutscene({ id: 'o', name: 'Old', camera: [{ t: 0, x: 0, y: 0, scale: 1 }] });
  assert.deepEqual(back.shots, []);
  assert.equal(back.id, 'o');
  for (const bad of [null, undefined, 5, { shots: 'x' }]) assert.deepEqual(unpackCutscene(bad).shots, []);
});

test('packCutscene round-trips through unpackCutscene', () => {
  const cs = { id: 'a', name: 'N', keepEnd: true, shots: [
    shot({ cam: { x: 10, y: 20, scale: 1.5 }, dur: 4, drift: 'in', moves: { t1: { x: 5, y: 6 } }, show: { t1: true }, title: 'T', who: 'W', line: 'L', sound: { src: 's.ogg', volume: 0.5 }, fx: [{ effect: 'E', when: 'end', attach: 't1' }, { effect: 'F', when: 'middle', x: 1, y: 2 }], wait: true }),
    shot({ enter: 'cut' }),
  ] };
  const back = unpackCutscene(JSON.parse(JSON.stringify(packCutscene(cs))), new Set(['t1']));
  assert.deepEqual(back, cs);
});

test('unpackTimeline keeps today\'s timeline validation', () => {
  for (const bad of [null, undefined, 5, {}, { camera: 'x', tokens: [], lines: null, length: 'no' }]) {
    const back = unpackTimeline(bad);
    assert.deepEqual([back.camera, back.beats, back.effects, back.lines, back.titles, back.sounds], [[], [], [], [], [], []]);
    assert.deepEqual(back.tokens, {});
  }
  const back = unpackTimeline({
    camera: [{ t: 'x', x: 1, y: 2, scale: 1 }, { t: 1, x: 2, y: 3, scale: 1 }, { t: 0, x: 0, y: 0, scale: 1 }, null, [1]],
    tokens: { a: [{ t: 'x', x: 1, y: 2 }, { t: 0, x: 1, y: 1, hidden: true }], b: [{ t: 0, x: 1, y: 1 }] },
  }, new Set(['a']));
  assert.deepEqual(back.camera, [{ t: 0, x: 0, y: 0, scale: 1 }, { t: 1, x: 2, y: 3, scale: 1 }]);
  assert.deepEqual(back.tokens, { a: [{ t: 0, x: 1, y: 1, hidden: true }] });
});

test('packTimeline round-trips a compiled cutscene', () => {
  const tl = T([shot({ dur: 2, line: 'Hi', moves: { t1: { x: 100, y: 0 } } }), at(300, { dur: 2, show: { t1: false } })], S1);
  const back = unpackTimeline(JSON.parse(JSON.stringify(packTimeline(tl))));
  assert.deepEqual(back, tl);
});

test('unpackTimeline keeps only timed things with a finite t (and d where it has one), so playback never reads junk', () => {
  const back = unpackTimeline({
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
  assert.doesNotThrow(() => { startsBetween(back.effects, -1, 10); beatBetween(back, -1, 10); lineAt(back, 1); titleAt(back, 1); });
});
