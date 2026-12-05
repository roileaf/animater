import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CUT_TOURS, CUT_TOUR_ID, cutTourSteps, tourCast, cutSurface } from '../../scripts/ui/cutscene-tour.mjs';
import { editorHtml, topBarHtml } from '../../scripts/ui/cutscene-editor-html.mjs';
import { newCutscene } from '../../scripts/engines/cutscene/cutscene-model.mjs';
import { findInHTML } from '../helpers/studio-hand.mjs';

const cast = { a: { id: 'A', name: 'Archer' }, b: { id: 'G', name: 'Goblin' } };

test('two cutscene tours: a first cutscene and a finishing blow', () => {
  assert.ok(Object.isFrozen(CUT_TOURS));
  assert.deepEqual(Object.keys(CUT_TOURS), ['first', 'finish']);
  assert.equal(CUT_TOURS.first.tokens, 1);
  assert.equal(CUT_TOURS.finish.tokens, 2);
  for (const t of Object.values(CUT_TOURS)) { assert.ok(t.label); assert.ok(t.detail); }
  assert.equal(CUT_TOUR_ID, 'tour-practice');
});

test('the cast: the scene\'s tokens by name, enough of them or none', () => {
  const live = [{ id: 'G', name: 'Goblin' }, { id: 'A', name: 'Archer' }, { id: 'W', name: 'Wizard' }];
  assert.deepEqual(tourCast(live, 2), cast);
  assert.deepEqual(tourCast([{ id: 'G', name: 'Goblin' }], 1), { a: { id: 'G', name: 'Goblin' }, b: null });
  assert.equal(tourCast([{ id: 'G', name: 'Goblin' }], 2), null);
  assert.equal(tourCast([], 1), null);
});

test('every step says something, names its tokens, declares compound selectors and shows itself', () => {
  assert.equal(cutTourSteps('first', cast).length, 9);
  assert.equal(cutTourSteps('finish', cast).length, 8);
  for (const tour of ['first', 'finish']) {
    const steps = cutTourSteps(tour, cast);
    for (const s of steps) {
      assert.equal(typeof s.say, 'string'); assert.ok(s.say.length > 20);
      assert.equal(typeof s.show, 'function');
      assert.ok(Array.isArray(s.targets));
      for (const sel of s.targets) assert.doesNotThrow(() => findInHTML('', sel), `${sel} is compound`);
      assert.doesNotMatch(s.say, /\{[ab]\}|undefined/);
    }
    assert.match(steps[0].say, /never saved/);
    assert.match(steps.at(-1).say, /Finish/);
  }
  assert.match(cutTourSteps('finish', cast).map((s) => s.say).join(' '), /Goblin.*Archer|Archer.*Goblin/);
  assert.equal(cutTourSteps('nope', cast).length, 9, 'an unknown tour is the first one');
});

// The panels' targets (top bar, library on the step's tab, timeline) are on screen when the step runs.
test('each step\'s panel targets are in the editor as it stands on that step\'s tab', () => {
  const cs = newCutscene('Practice');
  cs.id = CUT_TOUR_ID;
  const base = { cs, list: [{ id: cs.id, name: cs.name }], t: 0, view: 'dir', follow: true, sel: null, pps: 80, tokens: {}, missing: new Set(), props: [], lights: [] };
  for (const tour of ['first', 'finish']) {
    for (const [n, s] of cutTourSteps(tour, cast).entries()) {
      const html = editorHtml({ ...base, lib: { tab: s.tab ?? 'fx', recipes: [{ id: 'boom', name: 'Boom' }] } });
      for (const sel of s.targets.filter((x) => !x.includes('fin-'))) assert.equal(findInHTML(html, sel).length, 1, `${tour} step ${n + 1}: ${sel}`);
    }
  }
});

test('the top bar has the Show me button; its menu lists both tours', () => {
  const s = { cs: newCutscene('A'), list: [], t: 0 };
  const shut = topBarHtml(s);
  assert.equal(findInHTML(shut, '[data-act="tours"]').length, 1);
  assert.match(shut, /Show me/);
  assert.equal(findInHTML(shut, '[data-act="tour"]').length, 0);
  const open = topBarHtml({ ...s, tourMenu: true });
  assert.deepEqual(findInHTML(open, '[data-act="tour"]').map((b) => b.attrs['data-val']), ['first', 'finish']);
  assert.match(findInHTML(open, '[data-act="tours"]')[0].attrs['aria-expanded'], /true/);
  assert.equal(findInHTML(topBarHtml({ ...s, tourMenu: true, touring: true }), '[data-act="tour"]').length, 0, 'no menu during a tour');
});

test('the cutscene surface offers the helpers the steps use', () => {
  const surface = cutSurface({ root: { querySelector: () => null } }, {});
  for (const key of ['scrubTo', 'boardDrag', 'dropCard', 'dropOnTimeline', 'typeWords', 'pointAt', 'tokenCentre', 'waitPlayed']) assert.equal(typeof surface[key], 'function', key);
});

// The tour runs inside a tour session (behaviour: tests/shell/cutscene-editor.test.mjs, where the editor rig lives):
// begun once the practice scene is made, ended in the finally after the scene is dropped, so every exit ends it.
test('the cutscene tour begins a tour session with its practice scene and ends it on every exit', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../../scripts/shell/cutscene-editor.mjs', import.meta.url), 'utf8');
  const body = src.slice(src.indexOf('export function startCutsceneTour'), src.indexOf('function practiceTour'));
  assert.ok(src.includes('import { isTouring, beginTour, endTour } from "./tour-session.mjs";'));
  assert.ok(body.indexOf('scene = await ops.make()') < body.indexOf('beginTour(') && body.indexOf('beginTour(') < body.indexOf('ops.go(scene)'), 'begun after make, before the scene shows');
  assert.ok(body.includes('try { await goBack(back, scene, ops); } finally { if (session) endTour();'), 'ended after the cleanup, whatever it throws');
});
