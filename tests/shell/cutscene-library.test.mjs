import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { groupJb2a, filterJb2a, recipeList, pushRecent, soundRows, imageRows, jb2aCategory, thumbStart, libraryFactory } from '../../scripts/shell/cutscene-library.mjs';
import { libraryItem } from '../../scripts/engines/media/media-library-model.mjs';

const item = (key, file, extra = {}) => libraryItem({ key, file, type: 'animation', source: 'jb2a', ...extra });
const FOLDER = 'modules/jb2a_patreon/Library/Generic/Explosion/';

test('groupJb2a merges colours of one entry into one group with its looks', () => {
  const groups = groupJb2a([
    item('jb2a.explosion.01.orange', `${FOLDER}Explosion_01_Orange_400x400.webm`),
    item('jb2a.explosion.01.blue', `${FOLDER}Explosion_01_Blue_400x400.webm`),
    item('jb2a.explosion.02.green', `${FOLDER}Explosion_02_Green_400x400.webm`),
  ]);
  assert.equal(groups.length, 1);
  const one = groups.find((g) => g.key === 'jb2a.explosion');
  assert.equal(one.files.length, 3);
  assert.deepEqual(one.files.map((f) => f.label).sort(), ['01 Blue', '01 Orange', '02 Green']);
  assert.equal(one.name, 'Explosion');
  assert.equal(one.cat, 'Explosion');
  assert.ok(one.files.every((f) => f.file.startsWith('modules/jb2a_patreon/')));
});

test('groupJb2a picks the representative look: Orange, Regular or Blue before the first', () => {
  const g = groupJb2a([
    item('jb2a.x.01.green', 'a/Green.webm'), item('jb2a.x.01.blue', 'a/Blue.webm'), item('jb2a.x.01.red', 'a/Red.webm'),
  ])[0];
  assert.equal(g.files[g.rep].label, '01 Blue');
  const h = groupJb2a([item('jb2a.y.01.green', 'a/G.webm'), item('jb2a.y.01.red', 'a/R.webm')])[0];
  assert.equal(h.rep, 0);
});

test('groupJb2a strips every trailing variant part, and keeps a name part that is not a colour', () => {
  const groups = groupJb2a([
    item('jb2a.magic_signs.rune.abjuration.intro.blue', 'a/1.webm'),
    item('jb2a.magic_signs.rune.abjuration.loop.blue', 'a/2.webm'),
    item('jb2a.cure_wounds.600px.blue', 'a/3.webm'),
    item('jb2a.cure_wounds.600px.green', 'a/4.webm'),
    item('jb2a.fireball.explosion.orange.01', 'a/5.webm'),
    item('jb2a.fireball.explosion.orange.02', 'a/6.webm'),
  ]);
  const keys = groups.map((g) => g.key).sort();
  assert.deepEqual(keys, ['jb2a.cure_wounds', 'jb2a.fireball.explosion', 'jb2a.magic_signs.rune.abjuration']);
  const sign = groups.find((g) => g.key === 'jb2a.magic_signs.rune.abjuration');
  assert.deepEqual(sign.files.map((f) => f.label).sort(), ['Intro Blue', 'Loop Blue']);
  assert.equal(sign.cat, 'Magic Signs');
  // an entry whose last part is not a variant stays its own group
  const lone = groupJb2a([item('jb2a.bolt.fire', 'a/7.webm'), item('jb2a.bolt.ice', 'a/8.webm')]);
  assert.equal(lone.length, 2);
  const plain = groupJb2a([item('jb2a.sword.slash', 'a/9.webm')])[0];
  assert.equal(plain.key, 'jb2a.sword.slash');
  assert.equal(plain.files[0].label, 'Default');
});

test('groupJb2a ignores sounds, other namespaces and token filters; empty or absent gives null', () => {
  assert.equal(groupJb2a(null), null);
  assert.equal(groupJb2a(undefined), null);
  assert.equal(groupJb2a([]), null);
  assert.equal(groupJb2a([libraryItem({ key: 'psfx.boom.01', file: 'a/b.ogg', type: 'audio', source: 'psfx' })]), null);
  assert.equal(groupJb2a([libraryItem({ type: 'tokenfx', fxPreset: 'Glow', fxLibrary: 'tokenshade' })]), null);
  assert.equal(groupJb2a([null, {}, item('other.thing.blue', 'a/o.webm')]), null);
});

test('jb2aCategory reads a readable category from the key', () => {
  assert.equal(jb2aCategory('jb2a.explosion.01.blue'), 'Explosion');
  assert.equal(jb2aCategory('jb2a.markers.01.blue'), 'Marker');
  assert.equal(jb2aCategory('jb2a.healing_generic.200px.green'), 'Healing');
  assert.equal(jb2aCategory('jb2a.on_token.x'), 'On Token');
  assert.equal(jb2aCategory('jb2a.fire_bolt.orange'), 'Fire Bolt');
});

test('filterJb2a matches name and category case-insensitively', () => {
  const groups = groupJb2a([
    item('jb2a.explosion.01.orange', 'a/e.webm'),
    item('jb2a.lightning_strike.01.blue', 'a/l.webm'),
    item('jb2a.fire_bolt.orange', 'a/f.webm'),
  ]);
  assert.equal(filterJb2a(groups, { q: 'EXPLO' }).length, 1);
  assert.equal(filterJb2a(groups, { q: 'lightning' })[0].cat, 'Lightning Strike');
  assert.equal(filterJb2a(groups, { cat: 'explosion' }).length, 1);
  assert.equal(filterJb2a(groups, { q: 'fire', cat: 'Fire Bolt' }).length, 1);
  assert.equal(filterJb2a(groups, { cat: 'All' }).length, 3);
  assert.equal(filterJb2a(groups, {}).length, 3);
  assert.deepEqual(filterJb2a(null, { q: 'x' }), []);
});

test('recipeList keeps id, name and group, and drops rows without an id', () => {
  assert.deepEqual(recipeList([{ id: 'a', name: 'Fire', group: 'Fire' }, { name: 'Nameless' }, { id: '', name: 'x' }, null]),
    [{ id: 'a', name: 'Fire', group: 'Fire' }, { id: 'Nameless', name: 'Nameless', group: '' }]);
  assert.deepEqual(recipeList(undefined), []);
});

test('pushRecent keeps the last 12 distinct picks, newest first', () => {
  let list = [];
  for (let i = 0; i < 15; i++) list = pushRecent(list, `f${i}.png`);
  assert.equal(list.length, 12);
  assert.equal(list[0], 'f14.png');
  list = pushRecent(list, 'f5.png');
  assert.equal(list[0], 'f5.png');
  assert.equal(list.length, 12);
  assert.equal(new Set(list).size, 12);
  assert.deepEqual(pushRecent(['a'], ''), ['a']);
});

test('imageRows and soundRows give the panel its {file, name} rows', () => {
  assert.deepEqual(imageRows(['worlds/w/My_Map-01.png']), [{ file: 'worlds/w/My_Map-01.png', name: 'My Map 01' }]);
  const rows = soundRows([
    { file: 'm/a-01.ogg', family: 'f1', label: 'Boom', category: 'Hits' },
    { file: 'm/a-02.ogg', family: 'f1', label: 'Boom', category: 'Hits' },
    { file: 'm/b.ogg', family: 'f2', label: 'Ahh', category: 'Hits' },
  ], [{ file: 'p/x.mp3', name: 'Theme', playlist: 'Tavern' }, { file: 'm/b.ogg', name: 'dup', playlist: 'P' }]);
  assert.deepEqual(rows.map((r) => r.file), ['m/b.ogg', 'm/a-01.ogg', 'p/x.mp3']);
  assert.equal(rows[2].name, 'Tavern · Theme');
});

test('groupJb2a: a trailing number is a look, so explosion.01.blue and explosion.blue are one entry', () => {
  const groups = groupJb2a([item('jb2a.explosion.blue', 'a/1.webm'), item('jb2a.explosion.01.blue', 'a/2.webm')]);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].key, 'jb2a.explosion');
  assert.equal(groups[0].name, 'Explosion');
  assert.deepEqual(groups[0].files.map((f) => f.label).sort(), ['01 Blue', 'Blue']);
  // A number right after the namespace is the name itself and stays.
  assert.equal(groupJb2a([item('jb2a.01', 'a/3.webm')])[0].key, 'jb2a.01');
});

test('thumbStart: a video thumbnail starts from its middle', () => {
  assert.equal(thumbStart(4), 2);
  assert.equal(thumbStart(NaN), 0);
  assert.equal(thumbStart(Infinity), 0);
  assert.equal(thumbStart(0), 0);
});

function fakeVideo(duration = 4) {
  const on = {};
  return {
    dataset: { vsrc: 'a/b.webm' }, duration, currentTime: 0, plays: 0, src: '',
    getAttribute(n) { return n === 'src' ? (this.src || null) : null; },
    addEventListener(n, fn) { on[n] = fn; },
    play() { this.plays++; return Promise.resolve(); },
    fire(n) { on[n]?.(); },
  };
}

test('libraryFactory: the inspector preview plays its video from the middle, and its recipe thumb is drawn', () => {
  const lib = libraryFactory({ state: { lib: {} }, render() {}, deps: {} });
  try {
    const video = fakeVideo(4);
    const canvas = { dataset: { thumb: 'r' }, width: 10, height: 10, getContext: () => null };
    const panel = { querySelectorAll: (q) => (q.startsWith('canvas') ? [canvas] : [video]), querySelector: () => video };
    lib.rendered(panel, 'insp');
    assert.equal(video.src, 'a/b.webm');
    assert.equal(video.plays, 0, 'waits for its metadata');
    video.fire('loadedmetadata');
    assert.equal(video.currentTime, 2);
    assert.equal(video.plays, 1);
  } finally { lib.destroy(); }
});

test('libraryFactory: a JB2A load that throws is retried once', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  const saved = globalThis.Sequencer;
  let loads = 0;
  const loader = { load: async () => { loads++; throw new Error('not ready'); } };
  const lib = libraryFactory({ state: { lib: {} }, render() {}, deps: { mediaLoader: loader } });
  try {
    for (let i = 0; i < 5; i++) await Promise.resolve();
    assert.equal(loads, 1);
    mock.timers.tick(2000);
    for (let i = 0; i < 5; i++) await Promise.resolve();
    assert.equal(loads, 2);
    mock.timers.tick(5000);
    for (let i = 0; i < 5; i++) await Promise.resolve();
    assert.equal(loads, 2, 'only once');
  } finally { lib.destroy(); mock.timers.reset(); globalThis.Sequencer = saved; }
});
