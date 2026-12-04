import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inspectorPart } from '../../scripts/shell/cutscene-editor-inspector.mjs';

// A fake editor: one pieces clip on the Goblin, the scene's tokens lent by the host (not kept in the editor state).
function fake() {
  const clip = { id: 'f', type: 'frag', t: 1, d: 1, on: 'G', frag: { pattern: 'shards', seed: 4 } };
  const state = { cs: { clips: [clip], tokens: {}, cam: [], length: 10 }, sel: { kind: 'clip', id: 'f' }, t: 1, panels: { insp: { contains: () => false } } };
  const host = {
    state, edit: (fn) => fn(state.cs), select() {}, render() {}, endGesture() {}, deleteSelection() {}, switchTo() {}, hint() {},
    screenDims: () => [1000, 800], isField: () => false, setTime() {},
    tokens: () => ({ G: { name: 'Goblin', gone: false }, W: { name: 'Wizard', gone: false }, A: { name: 'Archer', gone: false } }),
  };
  return { clip, part: inspectorPart(host) };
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
