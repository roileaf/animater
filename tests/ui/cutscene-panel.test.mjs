import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cutscenePanelHtml } from '../../scripts/ui/cutscene-panel.mjs';
import { newCutscene } from '../../scripts/engines/cutscene/cutscene-model.mjs';

const tokens = { a: { name: 'Lich' }, b: { name: 'Cultist' } };
const base = (over = {}) => ({ list: [{ id: 'x', name: 'Intro' }], cs: { ...newCutscene('Intro'), id: 'x' }, t: 0, tokens, open: true, sel: null, recording: false, held: false, ...over });
const toolbarActs = (html) => {
  const bar = html.match(/<div class="tools">([\s\S]*?)<\/div>\s*<div class="menu/)[1];
  return [...bar.matchAll(/data-act="([^"]+)"/g)].map((m) => m[1]);
};

test('toolbar has exactly the decided buttons', () => {
  assert.deepEqual(toolbarActs(cutscenePanelHtml(base())), ['record', 'play', 'stop', 'add', 'present']);
});

test('the add menu offers every piece', () => {
  const html = cutscenePanelHtml(base());
  for (const a of ['add-camera', 'add-beat', 'add-effect', 'add-line', 'add-title', 'add-sound']) assert.ok(html.includes(`data-act="${a}"`), a);
  assert.ok(html.includes('🎥 Camera shot here') && html.includes('⏸ Beat (wait for me)'));
});

test('rows', () => {
  const cs = { ...newCutscene('Intro'), tokens: { a: [{ t: 1, x: 0, y: 0 }], b: [{ t: 2, x: 0, y: 0 }] } };
  const open = cutscenePanelHtml(base({ cs }));
  for (const w of ['Camera', 'Beats', 'Tokens', 'Lich', 'Cultist', 'Effects', 'Lines', 'Sound']) assert.ok(open.includes(w), w);
  const shut = cutscenePanelHtml(base({ cs, open: false }));
  assert.ok(!shut.includes('Lich') && !shut.includes('Cultist'));
  assert.ok(shut.includes('Tokens'));
});

test('a take renders as one bar labelled "take N" with one tick per sample', () => {
  const cs = { ...newCutscene('Intro'), camera: [1, 2, 3, 4].map((i) => ({ t: 1 + i / 2, x: 0, y: 0, scale: 1, take: 7 })) };
  const html = cutscenePanelHtml(base({ cs }));
  assert.equal(html.match(/class="take[ "]/g).length, 1);
  assert.ok(html.includes('take 7'));
  assert.equal(html.match(/class="tick"/g).length, 4);
  assert.ok(html.includes('data-kind="take"') && html.includes('data-take="7"') && html.includes('data-track="camera"'));
});

test('hand keys carry kind, index and track and are positioned by percent', () => {
  const cs = { ...newCutscene('Intro'), length: 20, camera: [{ t: 5, x: 0, y: 0, scale: 1 }] };
  const html = cutscenePanelHtml(base({ cs, t: 10 }));
  assert.match(html, /class="key[^"]*"[^>]*data-kind="camera"[^>]*data-index="0"[^>]*left: 25%/);
  assert.ok(html.includes('class="head"') && html.includes('left: 50%'));
});

test('play button text', () => {
  assert.ok(cutscenePanelHtml(base({ held: true })).includes('▶ Continue'));
  assert.ok(cutscenePanelHtml(base({ recording: true })).includes('■ Stop recording'));
  assert.ok(cutscenePanelHtml(base()).includes('● Record'));
});

test('play button reads Pause while playing, Continue at a beat, Play otherwise', () => {
  const play = (over) => cutscenePanelHtml(base(over)).match(/data-act="play">([^<]*)</)[1];
  assert.equal(play({ playing: true }), '❚❚ Pause');
  assert.equal(play({ playing: true, held: true }), '▶ Continue');
  assert.equal(play({ playing: true, recording: true }), '▶ Play');
  assert.equal(play({}), '▶ Play');
});

test('inspector with nothing selected shows name and the keep-end checkbox', () => {
  const html = cutscenePanelHtml(base());
  assert.ok(html.includes('Tokens stay where the cutscene leaves them'));
  assert.ok(html.includes('value="Intro"'));
});

test('text is escaped', () => {
  const cs = { ...newCutscene('Intro'), lines: [{ t: 1, d: 2, who: '', text: '<b>' }] };
  const html = cutscenePanelHtml(base({ cs }));
  assert.ok(html.includes('&lt;b&gt;') && !html.includes('<b>'));
  const sel = cutscenePanelHtml(base({ cs, sel: { kind: 'line', index: 0 } }));
  assert.ok(sel.includes('&lt;b&gt;') && !sel.includes('<b>'));
});

test('effects and sounds label from their fields', () => {
  const cs = { ...newCutscene('Intro'), effects: [{ t: 1, d: 1, effect: 'Portal', attach: 'a' }], sounds: [{ t: 0, d: 2, src: 'modules/animater/sounds/wind.ogg' }] };
  const html = cutscenePanelHtml(base({ cs }));
  assert.ok(html.includes('Portal → Lich'));
  assert.ok(html.includes('wind.ogg') && !html.includes('>modules/'));
});

test('selected item gets sel and the inspector for its kind', () => {
  const cs = { ...newCutscene('Intro'), beats: [{ t: 3 }] };
  const html = cutscenePanelHtml(base({ cs, sel: { kind: 'beat', index: 0 } }));
  assert.match(html, /class="beat sel"/);
  assert.ok(html.includes('Playback holds here until you press Continue'));
  assert.ok(html.includes('data-act="delete"'));
});

test('no cutscene shows the empty state', () => {
  const html = cutscenePanelHtml(base({ cs: null, list: [] }));
  assert.ok(html.includes('No cutscene on this scene yet.') && html.includes('New cutscene'));
  assert.ok(html.includes('data-act="new"') && !html.includes('data-act="record"'));
});

test('picker row', () => {
  const html = cutscenePanelHtml(base({ list: [{ id: 'x', name: 'Intro' }, { id: 'y', name: 'Two' }] }));
  assert.match(html, /<select[^>]*data-act="pick"/);
  assert.ok(html.includes('selected') && html.includes('data-act="rename"') && html.includes('data-act="delete-cutscene"'));
});

test('ticks sit across the take bar by their share of the take, not of the cutscene', () => {
  const cs = { ...newCutscene('Intro'), camera: [2, 3, 4].map((t) => ({ t, x: 0, y: 0, scale: 1, take: 1 })) };
  const lefts = [...cutscenePanelHtml(base({ cs })).matchAll(/class="tick" style="left: ([\d.]+)%/g)].map((m) => Number(m[1]));
  assert.deepEqual(lefts, [0, 50, 100]);
});

test('a bad length never produces NaN or Infinity, and the head stays inside the lane', () => {
  for (const length of [0, -3, NaN, undefined]) {
    const cs = { ...newCutscene('Intro'), length, beats: [{ t: 4 }] };
    const html = cutscenePanelHtml(base({ cs, t: 99 }));
    assert.ok(!/NaN|Infinity/.test(html), String(length));
    assert.match(html, /class="head" style="left: 100%/);
  }
  assert.match(cutscenePanelHtml(base({ t: -5 })), /class="head" style="left: 0%/);
});

test('quotes and angle brackets in names are escaped', () => {
  const cs = { ...newCutscene('A"B'), tokens: { a: [{ t: 1, x: 0, y: 0 }] }, lines: [{ t: 1, d: 1, who: '<i>', text: 'x' }] };
  const html = cutscenePanelHtml(base({ cs, list: [{ id: 'x', name: 'A"B' }], tokens: { a: { name: 'Li<ch' } } }));
  assert.ok(html.includes('value="A&quot;B"') && html.includes('Li&lt;ch') && html.includes('&lt;i&gt;: x'));
  assert.ok(!html.includes('Li<ch') && !html.includes('<i>'));
});

test('inspector with nothing selected has a Length (s) number field, at least 1', () => {
  const html = cutscenePanelHtml(base({ cs: { ...newCutscene('Intro'), id: 'x', length: 6.5 } }));
  const input = html.match(/<input[^>]*data-field="length"[^>]*>/)?.[0];
  assert.ok(input, 'length input');
  assert.match(input, /type="number"/);
  assert.match(input, /min="1"/);
  assert.match(input, /value="6.5"/);
  assert.ok(html.includes('Length (s)'));
});

test('a line with empty text shows the placeholder, not real text', () => {
  const cs = { ...newCutscene('Intro'), id: 'x', lines: [{ t: 0, d: 2, who: '', text: '' }] };
  const html = cutscenePanelHtml(base({ cs, sel: { kind: 'line', index: 0 } }));
  const input = html.match(/<input[^>]*data-field="text"[^>]*>/)?.[0];
  assert.match(input, /value=""/);
  assert.match(input, /placeholder="New line…"/);
});
