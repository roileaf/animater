import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CUTSCENE_LINK, cutsceneLink, findCutscene, cutsceneLinkElement, playersOn, cutsceneContentLink } from '../../scripts/shell/cutscene-journal.mjs';

const scenes = [
  { id: 'TownScene0000001', name: 'Town', cutscenes: { abc: { id: 'abc', name: 'The ambush' }, def: { id: 'def', name: 'Dawn' } } },
  { id: 'CaveScene0000002', name: 'Cave', cutscenes: { ghi: { id: 'ghi', name: 'The Ambush' }, jkl: { id: 'jkl', name: 'Collapse' } } },
];
const match = (text) => { CUTSCENE_LINK.lastIndex = 0; return CUTSCENE_LINK.exec(text); };

test('the link: @Cutscene[scene.cutscene]{name}, and the pattern reads it back with or without a label', () => {
  assert.equal(cutsceneLink({ sceneId: 'TownScene0000001', id: 'abc', name: 'The ambush' }), '@Cutscene[TownScene0000001.abc]{The ambush}');
  assert.equal(cutsceneLink({ sceneId: 'S', id: 'x', name: 'Odd ]{} name' }), '@Cutscene[S.x]{Odd  name}', 'brackets cannot end the link early');
  const m = match('Read this. @Cutscene[TownScene0000001.abc]{Watch it} Then roll.');
  assert.deepEqual([m[1], m[2]], ['TownScene0000001.abc', 'Watch it']);
  const n = match('@Cutscene[The ambush]');
  assert.deepEqual([n[1], n[2]], ['The ambush', undefined]);
  assert.equal(match('@Cutscene[]'), null);
  assert.ok(CUTSCENE_LINK.global, 'Foundry enrichers need a global pattern');
});

test('finding a cutscene: by scene and id; by name on this scene first, then any scene; by id alone', () => {
  assert.deepEqual(findCutscene('TownScene0000001.abc', scenes, 'CaveScene0000002'), { sceneId: 'TownScene0000001', sceneName: 'Town', cs: scenes[0].cutscenes.abc });
  assert.equal(findCutscene('ghi', scenes, 'TownScene0000001').sceneId, 'CaveScene0000002', 'an id alone, on any scene');
  assert.equal(findCutscene('the ambush', scenes, 'CaveScene0000002').cs.id, 'ghi', 'this scene\'s first, any case');
  assert.equal(findCutscene('The ambush', scenes, 'TownScene0000001').cs.id, 'abc');
  assert.equal(findCutscene('Collapse', scenes, 'TownScene0000001').sceneId, 'CaveScene0000002', 'then any scene');
  assert.equal(findCutscene('  Dawn ', scenes, null).cs.id, 'def');
  assert.equal(findCutscene('TownScene0000001.zzz', scenes, null), null, 'gone from its scene');
  assert.equal(findCutscene('Nope', scenes, null), null);
  assert.equal(findCutscene('', scenes, null), null);
  // Renamed since the link was written: the ids still find it.
  assert.equal(findCutscene('CaveScene0000002.jkl', [{ ...scenes[1], cutscenes: { jkl: { id: 'jkl', name: 'Cave-in' } } }], null).cs.name, 'Cave-in');
});

test('the link in a journal: a button for the GM, plain words for players, and a missing one says so', () => {
  const el = (tag) => ({ tag, attrs: {}, classes: [], children: [], text: '', dataset: {}, setAttribute(k, v) { this.attrs[k] = v; }, classList: { add: (...c) => el.last.classes.push(...c) }, append(...c) { this.children.push(...c); } });
  const doc = {
    createTextNode: (t) => t,
    createElement: (tag) => {
      const e = el(tag); el.last = e;
      e.classList = { add: (...c) => e.classes.push(...c) };
      Object.defineProperty(e, 'text', { get: () => e.textContent ?? e.children.filter((c) => typeof c === 'string').join('') });
      return e;
    },
  };
  const gm = cutsceneLinkElement({ ref: 'TownScene0000001.abc', label: undefined, found: findCutscene('TownScene0000001.abc', scenes, null), gm: true, doc });
  assert.equal(gm.tag, 'a');
  assert.ok(gm.classes.includes('animater-cutscene-link'));
  assert.equal(gm.dataset.cutscene, 'TownScene0000001.abc');
  assert.match(gm.text, /The ambush/, 'the cutscene\'s own name when there is no label');
  assert.match(gm.attrs['data-tooltip'], /Town/);
  const labelled = cutsceneLinkElement({ ref: 'x', label: 'Watch it', found: findCutscene('Dawn', scenes, null), gm: true, doc });
  assert.match(labelled.text, /Watch it/);
  const player = cutsceneLinkElement({ ref: 'TownScene0000001.abc', label: 'Watch it', found: findCutscene('TownScene0000001.abc', scenes, null), gm: false, doc });
  assert.equal(player.tag, 'span');
  assert.equal(player.text, 'Watch it');
  assert.equal(player.dataset.cutscene, undefined, 'players get nothing to click');
  const missing = cutsceneLinkElement({ ref: 'Nope', label: undefined, found: null, gm: true, doc });
  assert.ok(missing.classes.includes('is-missing'));
  assert.match(missing.text, /Nope/);
  assert.match(missing.attrs['data-tooltip'], /not found/i);
});

test('players on a scene: the active players (not GMs) viewing it', () => {
  const users = [
    { active: true, isGM: false, viewedScene: 'A' },
    { active: true, isGM: false, viewedScene: 'B' },
    { active: false, isGM: false, viewedScene: 'B' },
    { active: true, isGM: true, viewedScene: 'B' },
  ];
  assert.deepEqual(playersOn(users, 'A'), { on: 1, all: 2 });
  assert.deepEqual(playersOn({ contents: users }, 'B'), { on: 1, all: 2 });
  assert.deepEqual(playersOn([], 'A'), { on: 0, all: 0 });
});

test('a cutscene dragged from the 🎬 list into a journal becomes its link; anything else is Foundry\'s', () => {
  assert.equal(cutsceneContentLink({ type: 'AnimaterCutscene', sceneId: 'S1', id: 'abc', name: 'The ambush' }), '@Cutscene[S1.abc]{The ambush}');
  assert.equal(cutsceneContentLink({ type: 'AnimaterCutscene', sceneId: 'S1', id: 'abc', name: 'The ambush' }, { label: 'Go' }), '@Cutscene[S1.abc]{Go}', 'selected words become the label');
  assert.equal(cutsceneContentLink({ type: 'Actor', uuid: 'Actor.x' }), null);
  assert.equal(cutsceneContentLink({ type: 'AnimaterCutscene', id: 'abc' }), '@Cutscene[abc]{Cutscene}', 'no scene: the id alone');
});

import { playCutscene } from '../../scripts/shell/cutscene-journal.mjs';
// The Foundry side, faked: which scene this screen is on, activating one, the players arriving, presenting.
function io(current = 'A', { arrive = true } = {}) {
  const log = [];
  let users = [{ active: true, isGM: false, viewedScene: current }];
  return {
    log,
    current: () => current,
    activate: async (id) => { log.push(`activate:${id}`); current = id; if (arrive) users = [{ active: true, isGM: false, viewedScene: id }]; return true; },
    users: () => users,
    wait: async (ms) => { log.push(`wait:${ms}`); },
    load: (sceneId, id) => ({ id, name: `${id} (fresh)`, sceneId }),
    present: (cs) => { log.push(`present:${cs.name}`); return true; },
  };
}

test('playing a cutscene on this scene presents it at once', async () => {
  const f = io('A');
  assert.equal(await playCutscene({ sceneId: 'A', cs: { id: 'x' } }, f), true);
  assert.deepEqual(f.log, ['present:x (fresh)']);
});

test('a cutscene on another scene: that scene is activated for everyone, then it plays once the players are there', async () => {
  const f = io('A');
  assert.equal(await playCutscene({ sceneId: 'B', cs: { id: 'y' } }, f), true);
  assert.equal(f.log[0], 'activate:B');
  assert.equal(f.log.at(-1), 'present:y (fresh)');
});

test('players slow to load the scene are waited for, but never more than about 8 seconds', async () => {
  const f = io('A', { arrive: false });
  await playCutscene({ sceneId: 'B', cs: { id: 'y' } }, f);
  const waited = f.log.filter((l) => l.startsWith('wait:')).reduce((s, l) => s + Number(l.slice(5)), 0);
  assert.ok(waited >= 7000 && waited <= 9000, `waited ${waited} ms`);
  assert.equal(f.log.at(-1), 'present:y (fresh)', 'plays anyway: late players join it where it is');
});

test('a scene that cannot be activated plays nothing', async () => {
  const f = io('A');
  f.activate = async () => false;
  assert.equal(await playCutscene({ sceneId: 'B', cs: { id: 'y' } }, f), false);
  assert.equal(f.log.some((l) => l.startsWith('present')), false);
  assert.equal(await playCutscene(null, f), false);
});
