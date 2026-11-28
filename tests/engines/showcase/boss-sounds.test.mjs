import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { BOSS_SOUND_FILES, arrivalSounds, defeatSounds } from '../../../scripts/engines/showcase/boss-sounds.mjs';
import { MOVES, KILL_KINDS } from '../../../scripts/engines/showcase/boss-presence-model.mjs';

const near = (a, b) => Math.abs(a - b) < 1e-9;
const cues = (list, name) => list.filter((c) => c[1] === name);
const thuds = (list) => list.filter((c) => /^thud\d$/.test(c[1]));
const ENERGY_CUES = ['fire', 'cold', 'coldShatter', 'electricity', 'spark', 'acid', 'acid2', 'hiss', 'gust'];

// A walker is heard on the same steps it is seen taking (walkPlan): four heavy thuds for a Huge one, then its boom and roar.
test('walk footfalls', () => {
  const L = arrivalSounds({ mode: 'walk', weight: 4.75, energy: 'none' }), steps = thuds(L);
  assert.equal(steps.length, 4);
  [0.75, 1.45, 2.15, 2.85].forEach((t, i) => { assert.ok(near(steps[i][0], t), `step ${i} at ${steps[i][0]}`); assert.equal(steps[i][2].rate, 0.55); });
  assert.ok(cues(L, 'boom').some((c) => near(c[0], 3.2)));
  assert.ok(cues(L, 'roar').some((c) => near(c[0], 3.5)));
  assert.equal(cues(L, 'boom2').length, 0);
  const H = arrivalSounds({ mode: 'walk', weight: 5.75, energy: 'none' }), big = thuds(H), b2 = cues(H, 'boom2');
  assert.equal(big.length, 4);
  for (let i = 1; i < 4; i++) assert.ok(near(big[i][0] - big[i - 1][0], 0.85));
  assert.equal(b2.length, 4);
  big.forEach((s, i) => { assert.ok(near(b2[i][0], s[0])); assert.equal(b2[i][2].volume, 0.18); });
});

// A smaller walker (Roi: "walks doesn't really make the boss walk") is heard stepping too: soft dirt steps, one plant as it
// stops, then its roar.
test('a smaller walker steps softly, plants itself, then roars', () => {
  const L = arrivalSounds({ mode: 'walk', weight: 3, energy: 'none' }), steps = L.filter((c) => /^step\d$/.test(c[1]));
  assert.equal(steps.length, 5);
  for (let i = 1; i < 5; i++) assert.ok(near(steps[i][0] - steps[i - 1][0], 0.48));
  assert.equal(thuds(L).length, 1, 'only the plant');
  assert.ok(near(thuds(L)[0][0], 2.8));
  assert.equal(cues(L, 'roar').length, 1);assert.ok(near(cues(L, 'roar')[0][0], 3.1));
  assert.equal(arrivalSounds({ mode: 'walk', weight: 2 }).filter((c) => /^step\d$/.test(c[1])).length, 6);
});

test('fly leaves wings to the flyover', () => {
  const L = arrivalSounds({ mode: 'fly', weight: 4, energy: 'none' });
  assert.equal(cues(L, 'wings').length, 0);
  assert.equal(cues(L, 'boom').length, 0);
  assert.ok(cues(L, 'roar').some((c) => near(c[0], 3.7)));
  // Its energy's beat stays.
  assert.ok(cues(arrivalSounds({ mode: 'fly', weight: 4, energy: 'fire' }), 'fire').some((c) => near(c[0], 3.4)));
  // The real flyover lands when its own path says: the roar and the beat follow it.
  const late = arrivalSounds({ mode: 'fly', weight: 4, energy: 'fire', landsAt: 4.2 });
  assert.ok(cues(late, 'roar').some((c) => near(c[0], 4.5)));
  assert.ok(cues(late, 'fire').some((c) => near(c[0], 4.2)));
});

const valid = (L, what) => {
  assert.ok(Array.isArray(L) && L.length > 0, what);
  for (const [at, cue, { volume, rate }] of L) {
    assert.ok(Number.isFinite(at) && at >= 0, `${what} ${cue} at ${at}`);
    assert.ok(cue === 'roar' || cue === 'death' || Object.hasOwn(BOSS_SOUND_FILES, cue), `${what} cue ${cue}`);
    assert.ok(volume > 0 && volume <= 1, `${what} ${cue} volume ${volume}`);
    assert.ok(rate >= 0.25 && rate <= 2, `${what} ${cue} rate ${rate}`);
  }
};

test('every mode and kind has cues', () => {
  for (const mode of Object.keys(MOVES)) for (const weight of [1, 4.75, 5.75]) for (const energy of ['none', 'fire', 'psychic', 'void']) valid(arrivalSounds({ mode, weight, energy }), `${mode}/${weight}/${energy}`);
  for (const kind of KILL_KINDS) for (const weight of [1, 4.75]) valid(defeatSounds({ kind, weight }), `${kind}/${weight}`);
});

test('defeats cry', () => {
  for (const kind of KILL_KINDS) {
    assert.deepEqual(cues(defeatSounds({ kind, weight: 3 }), 'death').map((c) => c[0]), [0.4], kind);
    const heavy = defeatSounds({ kind, weight: 4.75 }), light = defeatSounds({ kind, weight: 3 });
    assert.ok(cues(heavy, 'boom2').some((c) => near(c[0], 1.25)), kind);
    assert.ok(thuds(heavy).some((c) => near(c[0], 1.25)), kind);
    assert.equal(cues(light, 'boom2').length, 0, kind);
    assert.ok(!thuds(light).some((c) => near(c[0], 1.25)), kind);
  }
});

test('physical hits', () => {
  const s = defeatSounds({ kind: 'slashing', weight: 3 });
  assert.ok(cues(s, 'slice').some((c) => c[0] === 0));
  assert.ok(cues(s, 'chop').some((c) => near(c[0], 0.05)));
  const p = defeatSounds({ kind: 'piercing', weight: 3 });
  assert.equal(cues(p, 'slice2')[0][2].rate, 1.3);
  const b = defeatSounds({ kind: 'bludgeoning', weight: 3 });
  assert.ok(cues(b, 'stoneHit').length > 0);
  for (const L of [s, p, b]) assert.ok(!L.some((c) => ENERGY_CUES.includes(c[1])));
});

test('files exist', () => {
  const root = fileURLToPath(new URL('../../../', import.meta.url));
  const names = Object.keys(BOSS_SOUND_FILES);
  for (const k of ['thud0', 'thud4', 'boom', 'boom2', 'rumble', 'pebble0', 'pebble2', 'plop0', 'plop2', 'bat0', 'bat1', 'flies', 'hiss', 'chop']) assert.ok(names.includes(k), k);
  assert.ok(Object.isFrozen(BOSS_SOUND_FILES));
  for (const [cue, file] of Object.entries(BOSS_SOUND_FILES)) {
    assert.ok(file.startsWith('modules/animater/assets/sounds/') && file.endsWith('.ogg'), cue);
    assert.ok(existsSync(root + file.slice('modules/animater/'.length)), `${cue}: ${file}`);
  }
});

// A blink is a shimmer and a snap, never wind; long files carry a cut (seconds) so they last only their beat.
test('teleport blinks in without wind, and long files are cut short', () => {
  const tp = arrivalSounds({ mode: 'teleport', weight: 4, energy: 'none' });
  assert.equal(cues(tp, 'gust').length, 0);
  assert.ok(cues(tp, 'shimmer').length === 1 && cues(tp, 'snap').length === 1, JSON.stringify(tp));
  const lists = [...Object.keys(MOVES).map((mode) => arrivalSounds({ mode, weight: 5, energy: 'void' })), ...KILL_KINDS.map((k) => defeatSounds({ kind: k.id ?? k, weight: 5 }))];
  for (const list of lists) for (const [, cue, o] of list) {
    if (['gust', 'flies', 'rumble'].includes(cue)) assert.ok(o.len > 0 && o.len <= 3, `${cue} ${JSON.stringify(o)}`);
    else assert.equal(o.len, undefined, cue);
  }
});

// Audit (Roi: "make sure they match"): the sound side's reveal is the picture's, mode by mode, so the roar and the energy
// beat land on the same frame as the visible beat; and each mode's sound follows what is drawn.
import { arrivalTimeline } from '../../../scripts/engines/showcase/boss-arrivals.mjs';
const inert = () => {
  const fx = new Proxy({}, { get: () => () => ({ alpha: 0, width: 1, height: 1, position: { set() {} }, scale: { set() {} } }) });
  const ctx = { fx, at: { x: 500, y: 400 }, R: 150, weight: 3, energy: 'none', grid: 100, texture: { width: 100, height: 100 }, water: { x: 800, y: 150 }, wall: { x: 30, y: 400 }, random: Math.random };
  for (const k of ['look', 'kick', 'flinch', 'lightsFor', 'blast', 'react', 'flyover', 'unhide']) ctx[k] = () => null;
  return ctx;
};
test('every arrival roars and gives its energy beat on the picture\'s own reveal', () => {
  for (const mode of Object.keys(MOVES)) {
    const tl = arrivalTimeline(mode, inert()), L = arrivalSounds({ mode, weight: 3, energy: 'fire', landsAt: mode === 'fly' ? tl.reveal : undefined });
    assert.ok(cues(L, 'fire').some((c) => near(c[0], tl.reveal)), `${mode}: energy beat at ${tl.reveal}`);
    if (mode !== 'incorporeal') assert.ok(cues(L, 'roar').some((c) => near(c[0], tl.reveal + 0.3)), `${mode}: roar just after ${tl.reveal}`);
  }
});

test('energy beats match what is drawn: no wind for radiant, force, sonic or psychic; sonic beats three times', () => {
  const beat = (energy) => arrivalSounds({ mode: 'teleport', energy }).filter((c) => c[0] >= 1.6 && !['snap', 'spark', 'thud0', 'roar'].includes(c[1]) || (energy === 'force' && c[1] === 'snap' && c[2].rate === 0.7));
  for (const e of ['radiant', 'force', 'sonic', 'psychic']) assert.ok(!beat(e).some((c) => c[1] === 'gust'), e);
  assert.ok(cues(arrivalSounds({ mode: 'walk', weight: 3, energy: 'radiant' }), 'shimmer').length >= 1);
  assert.ok(cues(arrivalSounds({ mode: 'walk', weight: 3, energy: 'psychic' }), 'bowl').length === 1);
  const s = arrivalSounds({ mode: 'walk', weight: 3, energy: 'sonic' }), r = 2.8, hits = thuds(s).filter((c) => c[2].rate === 1.4).map((c) => c[0]);
  assert.equal(hits.length, 3);[0, 0.25, 0.5].forEach((d, i) => assert.ok(near(hits[i], r + d), `${hits[i]} vs ${r + d}`));
});

test('each arrival is heard doing what it is seen doing', () => {
  const swim = arrivalSounds({ mode: 'swim' });
  // Live run 3: the last wading step sounded like water on dry stone. Two water steps in the shallows, a dirt step as it
  // steps out.
  const wade = swim.filter((c) => (/^wade\d$/.test(c[1]) || /^step\d$/.test(c[1])) && c[0] > 3.8 && c[0] < 5.3);
  assert.deepEqual(wade.map((c) => c[1]), ['wade0', 'wade1', 'step0'], 'a step each stride of the wade, the last on dry ground');
  const climb = arrivalSounds({ mode: 'climb' });
  assert.ok(climb.filter((c) => /^scrape\d$/.test(c[1]) && c[0] > 0.4 && c[0] < 2.6).length >= 2, 'claws overhead while the shadow prowls');
  const tp = arrivalSounds({ mode: 'teleport' });
  assert.ok(cues(tp, 'spark').filter((c) => c[0] > 0.2 && c[0] < 1.2).length >= 3, 'the failing lights crackle');
  const ooze = arrivalSounds({ mode: 'amorphous' });
  assert.ok(!ooze.some((c) => c[1] === 'roar' && c[0] < 2.6), 'no cry before it is there');
  assert.ok(!ooze.some((c) => /^plop\d$/.test(c[1])), 'slime, not water');
  assert.ok(['squish', 'ooze0', 'ooze1', 'heap'].every((k) => cues(ooze, k).length === 1));
  assert.ok(cues(arrivalSounds({ mode: 'incorporeal' }), 'bowl').some((c) => near(c[0], 3.4)), 'a ring as it turns solid');
  assert.ok(arrivalSounds({ mode: 'dormant' }).filter((c) => /^pebble\d$/.test(c[1]) && c[0] > 1.5 && c[0] < 2.3).length >= 2, 'grit with the quickest tremors');
});
