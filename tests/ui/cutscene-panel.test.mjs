import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cutscenePanelHtml, cardPicture, esc } from '../../scripts/ui/cutscene-panel.mjs';
import { newCutscene, newShot } from '../../scripts/engines/cutscene/cutscene-model.mjs';

const tokens = { a: { name: 'Lich', w: 100, h: 100 }, b: { name: 'Cultist', w: 100, h: 100 } };
const scene = { src: 'maps/cave.webp', rect: { x: 0, y: 0, w: 4000, h: 3000 }, screen: { w: 1600, h: 900 } };
const mk = (over = {}) => ({ ...newShot({ x: 2000, y: 1500, scale: 1 }), ...over });
const csOf = (shots, over = {}) => ({ ...newCutscene('Intro'), id: 'x', shots, ...over });
const base = (over = {}) => ({ list: [{ id: 'x', name: 'Intro' }], cs: csOf([mk(), mk(), mk()]), cur: 0, t: 0, tokens, scene, start: { a: { x: 1950, y: 1450, hidden: false } }, playing: false, held: false, canUndo: true, picking: null, ...over });
const html = (over) => cutscenePanelHtml(base(over));
const count = (s, re) => (s.match(re) || []).length;

test('cardPicture: frame equal to the rect shows all of it', () => {
  const p = cardPicture({ cam: { x: 2000, y: 1500, scale: 0.4 }, screen: { w: 1600, h: 1200 }, rect: { x: 0, y: 0, w: 4000, h: 3000 } });
  assert.equal(p.size, '100% 100%');
  assert.equal(p.position, '0% 0%');
});

test('cardPicture: half the width, centred, zooms to 200% and centres', () => {
  const p = cardPicture({ cam: { x: 2000, y: 1500, scale: 0.8 }, screen: { w: 1600, h: 1200 }, rect: { x: 0, y: 0, w: 4000, h: 3000 } });
  assert.equal(p.size, '200% 200%');
  assert.equal(p.position, '50% 50%');
});

test('cardPicture: a frame in the top-left corner and a rect that is offset', () => {
  const p = cardPicture({ cam: { x: 600, y: 450, scale: 1 }, screen: { w: 1000, h: 900 }, rect: { x: 100, y: 0, w: 2100, h: 1800 } });
  assert.equal(p.position, '0% 0%');
  const q = cardPicture({ cam: { x: 1700, y: 1350, scale: 1 }, screen: { w: 1000, h: 900 }, rect: { x: 100, y: 0, w: 2100, h: 1800 } });
  assert.equal(q.position, '100% 100%');
});

test('one card per shot, the number badge and a join before every card but the first', () => {
  const h = html();
  assert.equal(count(h, /data-act="shot"/g), 3);
  assert.equal(count(h, /data-act="join"/g), 2);
  assert.ok(h.includes('<div class="n">3</div>'));
  assert.ok(h.includes('background-image: url(maps/cave.webp)'));
  assert.ok(h.includes('data-act="new-shot"'));
});

test('joins say Cut or Glide with its seconds', () => {
  const h = html({ cs: csOf([mk(), mk({ enter: 'cut' }), mk({ enter: 'glide', glide: 2 })]) });
  assert.ok(h.includes('✂</b>Cut') && h.includes('⟿</b>Glide 2s'));
  assert.ok(h.includes('data-act="join" data-index="1"') && h.includes('data-act="join" data-index="2"'));
});

test('the current card is selected, and only it', () => {
  const h = html({ cur: 1 });
  assert.equal(count(h, /class="card sel"/g), 1);
  assert.ok(/class="card sel" data-act="shot" data-index="1"/.test(h));
});

test('wait badge and caption: title beats line beats ellipsis, with the length', () => {
  const h = html({ cs: csOf([mk({ wait: true, title: 'Dawn', line: 'x', dur: 4 }), mk({ line: 'Hello' }), mk()]) });
  assert.equal(count(h, /❚❚ wait/g), 1);
  assert.ok(h.includes('🅣 Dawn') && h.includes('💬 Hello') && h.includes('<span>…</span>3s'));
  assert.ok(h.includes('4s</div>') && h.includes('3s</div>'));
});

test('token dots sit at the end position, hidden ones are dimmed, outside ones are left out', () => {
  const cs = csOf([mk({ moves: { a: { x: 1950, y: 1450 } }, show: { b: false } })]);
  const h = html({ cs, start: { a: { x: 0, y: 0 }, b: { x: 1950, y: 1450, hidden: false } } });
  assert.equal(count(h, /class="dot/g), 2);
  assert.equal(count(h, /class="dot hid"/g), 1);
  assert.ok(h.includes('left: 50%; top: 50%'));
  const far = html({ cs: csOf([mk()]), start: { a: { x: 0, y: 0 } } });
  assert.equal(count(far, /class="dot/g), 0);
});

test('Gets here row: absent for the first shot, present after, with the current value on', () => {
  const first = html({ cur: 0 });
  assert.ok(!first.includes('Gets here') && !first.includes('data-act="enter"'));
  assert.ok(first.includes('First shot: players start here.'));
  const h = html({ cur: 1, cs: csOf([mk(), mk({ enter: 'cut' }), mk()]) });
  assert.ok(h.includes('Gets here'));
  assert.ok(/<button data-act="enter" data-v="cut" class="on">/.test(h));
  assert.ok(/<button data-act="enter" data-v="glide" class="">/.test(h));
  assert.ok(!h.includes('data-field="glide"'));
  const g = html({ cur: 1 });
  assert.ok(g.includes('data-field="glide"'));
});

test('drift buttons mark the current one', () => {
  const h = html({ cs: csOf([mk({ drift: 'in' })]) });
  assert.ok(/data-act="drift" data-v="in" class="on"/.test(h) && /data-act="drift" data-v="none" class=""/.test(h));
  assert.ok(h.includes('Pull out'));
});

test('chips for walks, appears, vanishes and effects carry their data attributes', () => {
  const cs = csOf([mk(), mk({ moves: { a: { x: 1, y: 1 } }, show: { b: true, a: false }, fx: [{ effect: 'fire', when: 'middle', attach: 'a' }, { effect: 'boom', when: 'start', x: 5, y: 5 }] })]);
  const h = html({ cs, cur: 1 });
  assert.ok(h.includes('Lich walks') && h.includes('Cultist appears') && h.includes('Lich vanishes'));
  assert.ok(h.includes('data-act="unmove" data-id="a"') && h.includes('data-act="unshow" data-id="b"'));
  assert.ok(h.includes('data-act="unfx" data-index="1"') && h.includes('data-act="fx-when" data-index="0"'));
  assert.ok(h.includes('data-field="fx-effect" data-index="1" value="boom"'));
  assert.ok(/<option selected>middle<\/option>/.test(h));
  assert.ok(h.includes('data-act="add-fx"'));
  assert.ok(!h.includes('Drag a token on the map to walk it there'));
});

test('an unknown token chip falls back to its id; the first shot says "starts hidden"', () => {
  const h = html({ cs: csOf([mk({ show: { zz: false } })]) });
  assert.ok(h.includes('zz starts hidden'));
});

test('help lines when nothing happens', () => {
  const h = html();
  assert.ok(h.includes('Drag a token on the map to walk it there. Click a token to make it appear or vanish.'));
  assert.ok(h.includes('Drag on the map to frame a new box, inside the frame too. Drag the frame’s edge or its label to slide it. Minimize this window to use the map as usual.'));
  assert.ok(!h.includes('Drag inside the box'));
});

test('fields and buttons the shell wires', () => {
  const h = html({ cs: csOf([mk({ who: 'Narrator', line: 'Hi', title: 'T', sound: { src: 'sfx/boom.ogg', volume: 1 }, wait: true })]) });
  for (const f of ['name', 'dur', 'wait', 'who', 'line', 'title']) assert.ok(h.includes(`data-field="${f}"`), f);
  for (const a of ['myview', 'frametok', 'wide', 'dup', 'left', 'right', 'del-shot', 'clear-sound', 'new', 'rename', 'delete-cutscene', 'pick', 'stop', 'present', 'undo', 'keep']) assert.ok(h.includes(`data-act="${a}"`), a);
  assert.ok(h.includes('boom.ogg') && !h.includes('data-act="pick-sound"'));
  assert.ok(html().includes('data-act="pick-sound"'));
  assert.ok(/data-field="wait" checked/.test(h));
});

test('every user string is escaped', () => {
  const cs = csOf([mk({ who: '<b>w', line: '<b>l', title: '<b>t', show: { a: true }, fx: [{ effect: '<b>fx', when: 'end', x: 1, y: 1 }] }), mk({ line: '<b>cap' })], { name: '<b>n' });
  const h = html({ cs, tokens: { a: { name: '<b>tok' } }, list: [{ id: 'x', name: '<b>n' }], cur: 0 });
  assert.ok(!/<b>[a-z]/.test(h));
  for (const s of ['&lt;b&gt;w', '&lt;b&gt;l', '&lt;b&gt;t', '&lt;b&gt;fx', '&lt;b&gt;tok', '&lt;b&gt;cap', '&lt;b&gt;n']) assert.ok(h.includes(s), s);
  assert.equal(esc('<&>'), '&lt;&amp;&gt;');
});

test('no cutscene: today\'s empty state; no shots: one call to action', () => {
  const none = html({ cs: null });
  assert.ok(none.includes('No cutscene on this scene yet.') && none.includes('data-act="new"'));
  const empty = html({ cs: csOf([]) });
  assert.equal(count(empty, /data-act="first-shot"/g), 1);
  assert.ok(/<button class="main" data-act="first-shot">＋ First shot \(from your view\)<\/button>/.test(empty));
  assert.ok(!empty.includes('data-act="shot"'));
});

test('play label follows the state', () => {
  assert.ok(html({ cur: 1 }).includes('▶ Play from shot 2'));
  assert.ok(html({ playing: true }).includes('❚❚ Pause'));
  assert.ok(html({ held: true, playing: true }).includes('▶ Continue'));
});

test('undo is disabled without history; keep reflects keepEnd; time is the shots total', () => {
  assert.ok(/<button data-act="undo" disabled>/.test(html({ canUndo: false })));
  assert.ok(/<button data-act="undo">/.test(html()));
  assert.ok(/data-act="keep" checked/.test(html({ cs: csOf([mk()], { keepEnd: true }) })));
  assert.ok(!/data-act="keep" checked/.test(html({ cs: csOf([mk()], { keepEnd: false }) })));
  assert.ok(html({ t: 1.5 }).includes('1.5 / 9.0 s'));
});

test('left and right disable at the ends', () => {
  assert.ok(/data-act="left" disabled/.test(html({ cur: 0 })));
  assert.ok(/data-act="right" disabled/.test(html({ cur: 2 })));
});

const clean = (h) => { assert.ok(!/NaN|undefined|Infinity/.test(h), h.match(/.{30}(NaN|undefined|Infinity).{30}/)?.[0]); };

test('a double quote in any user string is &quot; inside attributes', () => {
  const cs = csOf([mk({ who: 'a"w', line: 'a"l', title: 'a"t', show: { a: true }, fx: [{ effect: 'a"fx', when: 'end', attach: 'a' }] })], { name: 'a"n' });
  const h = html({ cs, tokens: { a: { name: 'a"tok' } }, list: [{ id: 'x', name: 'a"n' }] });
  for (const k of ['value="a&quot;w"', 'value="a&quot;l"', 'value="a&quot;t"', 'value="a&quot;fx"', 'value="a&quot;n"']) assert.ok(h.includes(k), k);
  assert.ok(h.includes('a&quot;tok starts visible'));
  const idq = html({ cs: csOf([mk({ moves: { 'i"d': { x: 0, y: 0 } } })]) });
  assert.ok(idq.includes('data-id="i&quot;d"'));
});

test('missing or NaN numbers never print NaN, undefined or Infinity', () => {
  const bad = { dur: NaN, glide: undefined, cam: { x: NaN, y: 0, scale: 0 } };
  clean(html({ cs: csOf([mk(), { ...mk(), ...bad, enter: 'glide' }, { ...mk(), dur: undefined, enter: 'cut' }]), cur: 1 }));
  clean(html({ cur: NaN, t: NaN }));
  clean(html({ cur: undefined }));
  clean(html({ scene: { ...scene, rect: { x: 0, y: 0, w: 0, h: NaN } } }));
  clean(html({ scene: { ...scene, screen: { w: 0, h: 0 } } }));
  clean(html({ start: { a: { x: NaN, y: undefined } } , cs: csOf([mk({ moves: { a: { x: NaN, y: 0 } } })]) }));
  assert.ok(html({ cur: NaN }).includes('▶ Play from shot 1'));
  assert.equal(count(html({ cs: csOf([mk(), { ...mk(), dur: NaN }]) }), /data-field="dur" value="0"/g), 0);
});

test('a NaN dot position is skipped, not drawn', () => {
  const h = html({ cs: csOf([mk({ moves: { a: { x: NaN, y: NaN } } })]) });
  assert.equal(count(h, /class="dot/g), 0);
});

test('cardPicture refuses a zero or NaN scale or rect', () => {
  const ok = { cam: { x: 1, y: 1, scale: 1 }, screen: { w: 10, h: 10 }, rect: { x: 0, y: 0, w: 10, h: 10 } };
  assert.ok(cardPicture(ok));
  assert.equal(cardPicture({ ...ok, cam: { x: 1, y: 1, scale: 0 } }), null);
  assert.equal(cardPicture({ ...ok, cam: { x: NaN, y: 1, scale: 1 } }), null);
  assert.equal(cardPicture({ ...ok, rect: { x: 0, y: 0, w: 0, h: 10 } }), null);
});

test('a scene src with quote, bracket and spaces stays inside one url()', () => {
  const h = html({ scene: { ...scene, src: "maps/a b');x:y(\\c.webp" } });
  const style = h.match(/class="pic" style="([^"]*)"/)[1];
  const m = style.match(/background-image: url\(([^)]*)\);/);
  assert.ok(m, style);
  assert.ok(!/[ ()\\]/.test(m[1]) && m[1].includes('%20') && m[1].includes('%27') && m[1].includes('%29'));
});

test('with no shots, play, stop and present are disabled', () => {
  const h = html({ cs: csOf([]) });
  for (const a of ['play', 'stop', 'present']) assert.ok(new RegExp('data-act="' + a + '"[^>]*disabled').test(h), a);
  assert.ok(!/data-act="play"[^>]*disabled/.test(html()));
});

const picUrl = (src) => (html({ scene: { ...scene, src } }).match(/background-image: url\(([^)]*)\);/) || [])[1];

test('an already-encoded scene src is not encoded twice', () => {
  assert.equal(picUrl('maps/my%20cave.webp'), 'maps/my%20cave.webp');
  assert.equal(picUrl('maps/my cave.webp'), 'maps/my%20cave.webp');
  assert.equal(picUrl('maps/100%.webp'), 'maps/100%25.webp', 'a bare percent that is no escape is encoded');
});

test('a scene src with a lone surrogate renders the window without the card picture', () => {
  let h;
  assert.doesNotThrow(() => { h = html({ scene: { ...scene, src: 'maps/bad\uD800.webp' } }); });
  assert.ok(h.includes('data-act="shot"'));
  assert.ok(!h.includes('background-image'));
});

test('the first shot says "starts visible" for a token shown from the start, as the menu does', () => {
  const h = html({ cs: csOf([mk({ show: { a: true } }), mk()]), cur: 0 });
  assert.ok(h.includes('Lich starts visible'), 'first shot');
  assert.ok(!h.includes('Lich appears'));
  assert.ok(html({ cs: csOf([mk(), mk({ show: { a: true } })]), cur: 1 }).includes('Lich appears'), 'later shot');
});

test('a join\'s tooltip names the shot it enters', () => {
  const h = html();
  assert.ok(/data-act="join" data-index="1" title="How the camera gets to shot 2\./.test(h));
  assert.ok(/data-act="join" data-index="2" title="How the camera gets to shot 3\./.test(h));
});
