import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inspectorPart } from '../../scripts/shell/cutscene-editor-inspector.mjs';
import { finisherInfo } from '../../scripts/engines/cutscene/cutscene-model.mjs';

// A fake editor: one clip (a pieces clip on the Goblin), the scene's tokens lent by the host (not kept in the editor state).
function fake() {
  const clip = { id: 'f', type: 'frag', t: 1, d: 1, on: 'G', frag: { pattern: 'shards', seed: 4 } };
  return { clip, part: inspectorPart(fakeHost(clip)) };
}
function fakeHost(clip) {
  const state = { cs: { clips: [clip], tokens: {}, cam: [], length: 10 }, sel: { kind: 'clip', id: clip.id }, t: 1, panels: { insp: { contains: () => false } } };
  const host = {
    state, edit: (fn) => fn(state.cs), select() {}, render() {}, endGesture() {}, deleteSelection() {}, switchTo() {}, hint() {},
    screenDims: () => [1000, 800], isField: () => false, setTime() {},
    tokens: () => ({ G: { name: 'Goblin', gone: false }, W: { name: 'Wizard', gone: false }, A: { name: 'Archer', gone: false } }),
  };
  return host;
}
const change = (part, field, value) => part.onChange({ target: { closest: () => ({ dataset: { field }, value, type: 'select-one', tagName: 'SELECT' }) } });

test('inspector: a finisher picked fills the clip and the pieces fly into a scene token (by name order)', () => {
  const { clip, part } = fake();
  change(part, 'frag-like', 'soul-drain');
  assert.equal(clip.frag.behavior, 'absorb');
  assert.equal(clip.frag.toward, 'A', 'Archer: first by name that is not the Goblin');
  assert.equal(clip.d, 1.8);
  part.inspectorAct('frag-cutby', 'token');
  assert.equal(clip.frag.cutFrom, 'A');
  change(part, 'frag-cutfrom', 'W');
  assert.equal(clip.frag.cutFrom, 'W');
  change(part, 'frag-fx', '');
  assert.equal(clip.frag.fragmentFx, undefined);
});

test('inspector: a finisher clip changes finisher (and length), token, who strikes it, angle and effects', () => {
  const clip = { id: 'n', type: 'fin', t: 1, d: 1.3, on: 'G', finisher: 'launch', angle: 0, effects: true };
  const p = inspectorPart(fakeHost(clip));
  change(p, 'fin-id', 'cleave');
  assert.equal(clip.finisher, 'cleave');
  assert.equal(clip.d, finisherInfo('cleave').d);
  change(p, 'fin-id', 'nope');
  assert.equal(clip.finisher, 'cleave');
  p.inspectorAct('fin-by', 'token');
  assert.equal(clip.from, 'A', 'first other token by name');
  change(p, 'fin-from', 'W');
  assert.equal(clip.from, 'W');
  change(p, 'fin-from', 'G');
  assert.equal(clip.from, 'W', 'never struck by itself');
  p.inspectorAct('fin-by', 'angle');
  assert.equal(clip.from, undefined);
  p.onInput({ target: { closest: () => ({ dataset: { field: 'fin-angle' }, value: '45', type: 'range', tagName: 'INPUT' }) } });
  assert.equal(clip.angle, 45);
  p.onChange({ target: { closest: () => ({ dataset: { field: 'fin-effects' }, value: 'on', checked: false, type: 'checkbox', tagName: 'INPUT' }) } });
  assert.equal(clip.effects, false);
  change(p, 'fin-on', 'W');
  assert.equal(clip.on, 'W');
});
