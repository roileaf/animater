// The welcome tour's shared framing and window helpers (audit RC3, RC4, RC6, RC7, RC8): the camera on the tokens and a
// step's focus with a zoom floor, the settings window narrow aside, demos on a clear map with the window peeking for
// the hand's press, the workspace a step left open put away, sheets opened aside, the floor cleaned, the hand parking
// and checking what is on top, and the caption kept inside the open map.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  focusBox, fieldFrame, fieldBeside, mapSpan, settingsAside, settingsEdge, lookAt, captionStrip, ASIDE, FIELD_FLOOR,
  onCanvas, peek, point, parkAt, parking, reaches, windowsBack, workspaceAt, enterStudio, asidePosition, tokenSheet, cleanFloor, SETTINGS,
  sheetEdge, framed, dialogAside, captionGap, openBand, BRUSH_BAR,
} from '../../scripts/tours/tour-kit.mjs';
import { optionStep, optionFor } from '../../scripts/tours/tour-options.mjs';
import { onField, clickIf, demoKit } from '../../scripts/tours/tour-demo.mjs';
import { captionScore, captionSide } from '../../scripts/ui/tour-engine.mjs';
import { fakeHand, withGlobals, fakeWorkspace } from '../helpers/tour-chapter-checks.mjs';

const TOKENS = [{ x: 1000, y: 800, width: 1, height: 1 }, { x: 1500, y: 800, width: 1, height: 1 }];
const near = (a, b) => Math.abs(a - b) < 1e-6;

// ---- RC3: framing
test('focusBox joins points, rects (w/h or width/height), boxes and lists into one box; nothing placeable is null', () => {
  assert.deepEqual(focusBox({ x: 10, y: 20 }), { x0: 10, y0: 20, x1: 10, y1: 20 });
  assert.deepEqual(focusBox({ x: 10, y: 20, w: 100, h: 50 }), { x0: 10, y0: 20, x1: 110, y1: 70 });
  assert.deepEqual(focusBox([{ x: 0, y: 0, width: 10, height: 10 }, [{ x0: 50, y0: -5, x1: 60, y1: 5 }]]), { x0: 0, y0: -5, x1: 60, y1: 10 });
  assert.equal(focusBox(null), null);
  assert.equal(focusBox([null, 'x', { y: 1 }]), null);
});

test('fieldFrame frames tokens and focus together while that stays above the floor, else the focus alone', () => {
  const tokens = { x0: 1000, y0: 800, x1: 1600, y1: 900 };
  // Tokens only: as before (no floor: the tokens are the whole subject).
  assert.ok(near(fieldFrame({ tokens, free: 1040, h: 900 }).scale, 0.936));
  // A focus close by: the box holds both.
  const both = fieldFrame({ tokens, focus: { x: 1700, y: 700, w: 400, h: 300 }, free: 1600, h: 900 });
  assert.deepEqual(both.box, { x0: 1000, y0: 700, x1: 2100, y1: 1000 });
  assert.ok(both.scale >= FIELD_FLOOR);
  // A narrow strip and the room far east: both together would be 0.27, so the tokens are dropped and the room framed.
  const room = { x: 1900, y: 400, w: 800, h: 600 };
  const alone = fieldFrame({ tokens, focus: room, free: 425, h: 900 });
  assert.deepEqual(alone.box, { x0: 1900, y0: 400, x1: 2700, y1: 1000 });
  assert.ok(near(alone.scale, (425 * 0.9) / 1200));
  assert.equal(fieldFrame({ free: 500, h: 900 }), null);
});

test('fieldBeside frames the focus with the tokens, centred in the open map, and parks the hand there', async () => {
  const scene = { id: 'p', grid: { size: 100 }, tokens: TOKENS };
  await withGlobals({ innerWidth: 1600, innerHeight: 900, canvas: { scene: { id: 'p' }, animatePan: async () => {} } }, async () => {
    const t = await fieldBeside({ scene }, 1040, { ms: 0, focus: { x: 1700, y: 700, w: 400, h: 300 } });
    // Box 1000..2100 (centre 1550) lands mid 0..1040.
    assert.ok(near((1550 - t.x) * t.scale + 800, 520));
    assert.equal(t.y, 850);
    assert.deepEqual(parking(), { x: 520, y: 450 });
    // No tokens at all, a focus still frames.
    assert.ok(await fieldBeside({ scene: { ...scene, tokens: [] } }, 1040, { ms: 0, focus: { x: 0, y: 0 } }));
  });
  parkAt(null);
});

test('mapSpan reads only the middle rows: a widget in the bottom-left corner does not take the left of the map', async () => {
  const h = 900;
  // A calendar covers x < 415 only low down (y 585, the old third row); the middle rows show the map from x 0.
  const document = { elementFromPoint: (x, y) => ({ id: y >= 0.6 * h && x < 415 ? 'calendar' : 'board' }) };
  await withGlobals({ innerWidth: 1600, innerHeight: h, document }, async () => {
    assert.equal(mapSpan(1040).start, 0);
  });
});

// A settings window frame: its class list, inline style, rect, and the app that owns it.
function settingsWindow({ left = 1040, width = 540, visibility = '' } = {}) {
  const classes = new Set(['application', 'animater-settings']);
  const el = {
    style: { visibility },
    classList: { toggle: (c, on) => { if (on) classes.add(c); else classes.delete(c); }, remove: (c) => classes.delete(c), contains: (c) => classes.has(c) },
    getBoundingClientRect: () => ({ left, right: left + width, top: 60, bottom: 740, width, height: 680 }),
    closest: () => el, contains: (e) => e === el || e?.inside === el,
  };
  const positions = [];
  const app = { rendered: true, element: el, setPosition: (p) => positions.push(p) };
  return { el, app, classes, positions };
}

test('settingsAside drops the topics (an aside class), places the window again a frame later, and gives it back at the end', async () => {
  const s = settingsWindow();
  const tracked = [];
  const ctx = { openSettings: async () => s.app, track: (a) => { tracked.push(a); return a; } };
  let frames = 0;
  await withGlobals({ innerWidth: 1600, innerHeight: 900, requestAnimationFrame: (fn) => { frames++; fn(); } }, async () => {
    assert.equal(await settingsAside(ctx, 'look'), s.app);
    assert.equal(s.classes.has(ASIDE), true, 'no topics down the side');
    assert.equal(frames, 1);
    assert.equal(s.positions.length, 2, 'placed, then placed again once drawn (a fresh window draws at 820 first)');
    assert.deepEqual(s.positions[1], { left: 1040, top: 60, width: 540, height: 680 });
    await settingsAside(ctx, 'look');
    assert.equal(tracked.length, 1, 'one closer per window per play');
    await settingsAside(ctx, 'look', { nav: true });
    assert.equal(s.classes.has(ASIDE), false, 'a step about the window itself keeps its topics');
    s.el.classList.toggle(ASIDE, true);
    tracked[0].close();
    assert.equal(s.classes.has(ASIDE), false, 'the tour\'s end gives the window its topics back');
  });
});

test('settingsEdge and lookAt use the whole width while the settings window is held hidden for a demo', async () => {
  const s = settingsWindow();
  const pans = [];
  const document = { querySelector: (sel) => (sel === SETTINGS ? s.el : null) };
  await withGlobals({ innerWidth: 1600, innerHeight: 900, document, canvas: { scene: { id: 'p' }, stage: { scale: { x: 1 } }, animatePan: async (o) => { pans.push(o); } } }, async () => {
    assert.equal(settingsEdge(), 1040);
    await lookAt({ scene: { id: 'p' } }, { x: 2000, y: 900 }, { ms: 0 });
    s.el.style.visibility = 'hidden';
    assert.equal(settingsEdge(), 1600);
    await lookAt({ scene: { id: 'p' } }, { x: 2000, y: 900 }, { ms: 0 });
  });
  assert.equal(pans[0].x, 2000 + (800 - 520), 'beside the window: the point mid 0..1040');
  assert.equal(pans[1].x, 2000, 'window hidden: the point mid-screen');
});

test('optionStep with a focus frames it, frames again after the stage (which made the piece), and waits over it', async () => {
  const scene = { id: 'p', grid: { size: 100 }, tokens: TOKENS };
  const pans = [];
  let piece = null;
  const step = optionStep('players', 'inspirationGlow', null, async () => {}, {
    explainOnly: true, when: () => true,
    stage: async () => { piece = { x: 1700, y: 500, w: 300, h: 300 }; },
    focus: () => piece ?? { x: 1600, y: 800 },
  });
  const { hand, did } = fakeHand();
  await withGlobals({ innerWidth: 1600, innerHeight: 900, document: { querySelector: () => null }, canvas: { scene: { id: 'p' }, animatePan: async (o) => { pans.push(o); } } }, async () => {
    await step.show(hand, { scene, openSettings: async () => null });
  });
  assert.equal(pans.length, 2, 'framed beside the window, then again after the stage');
  assert.equal(pans[1].y, (500 + 900) / 2, 'the second frame holds the piece the stage made');
  assert.ok(did.some(([n, p]) => n === 'moveTo' && p.x === parking().x), 'the hand waits over the focus');
  parkAt(null);
  // optionFor passes a chapter focus on; a step's own wins.
  const opt = optionFor({ tab: 'players', focus: () => ({ x: 1, y: 1 }) });
  assert.equal(typeof opt('inspirationGlow', null, async () => {}).show, 'function');
});

// ---- RC4a: onField hides the settings window; the hand's press peeks it
function heldWorld() {
  const s = settingsWindow();
  const other = { rendered: true, element: { style: { visibility: '' } } };
  const apps = new Map([['s', s.app], ['o', other]]);
  const document = { querySelector: (sel) => (sel === SETTINGS ? s.el : null) };
  return { s, other, over: { foundry: { applications: { instances: apps } }, document } };
}

test('onField hides the settings window too while the demo plays; keepSettings keeps it; a window passed is kept', async () => {
  const w = heldWorld();
  await withGlobals(w.over, async () => {
    await onField(async () => { assert.deepEqual([w.s.el.style.visibility, w.other.element.style.visibility], ['hidden', 'hidden']); });
    await onField(async () => { assert.deepEqual([w.s.el.style.visibility, w.other.element.style.visibility], ['', 'hidden']); }, { keepSettings: true });
    await onField(async () => { assert.deepEqual([w.s.el.style.visibility, w.other.element.style.visibility], ['hidden', '']); }, w.other);
  });
  assert.deepEqual([w.s.el.style.visibility, w.other.element.style.visibility], ['', '']);
});

test('a press inside a held window peeks it: shown for the press, hidden again while the demo holds it', async () => {
  const w = heldWorld();
  const row = { inside: w.s.el, parentElement: null, closest: () => null, scrollIntoView() {}, getBoundingClientRect: () => ({ left: 1100, top: 300, width: 200, height: 30 }) };
  const seen = [];
  const { hand } = fakeHand();
  hand.press = async () => { seen.push(w.s.el.style.visibility); };
  await withGlobals(w.over, async () => {
    await onField(async () => {
      assert.equal(await point(hand, row), row);
      seen.push(w.s.el.style.visibility);
    });
    // Outside a demo nothing is held: peek does nothing.
    const back = peek(row);
    back();
  });
  assert.deepEqual(seen, ['', 'hidden'], 'visible for the press, hidden after it');
  assert.equal(w.s.el.style.visibility, '');
});

test('clickIf peeks the window it clicks in', async () => {
  const w = heldWorld();
  const btn = { inside: w.s.el };
  const seen = [];
  const document = { querySelector: (sel) => (sel === '#b' ? btn : sel === SETTINGS ? w.s.el : null) };
  await withGlobals({ ...w.over, document }, async () => {
    await onField(async () => {
      await clickIf({ pause: async () => {}, click: async () => { seen.push(w.s.el.style.visibility); } }, '#b');
    });
  });
  assert.deepEqual(seen, ['']);
});

// ---- RC7: the hand checks what is on top, re-measures, parks
test('point skips the press when something else still covers the target after one scroll, and nudges when it moved', async () => {
  const el = { parentElement: null, closest: () => null, contains: () => false, scrolled: 0, scrollIntoView() { this.scrolled++; }, getBoundingClientRect: () => ({ left: 40, top: 400, width: 40, height: 40 }) };
  const calendar = { contains: () => false };
  const body = {};
  const { hand, did } = fakeHand();
  await withGlobals({ document: { body, querySelector: () => el, elementFromPoint: () => calendar } }, async () => {
    assert.equal(await point(hand, '#tool'), null, 'covered: no press');
  });
  assert.equal(el.scrolled, 2, 'revealed, then scrolled once more to get past what covers it');
  assert.ok(!did.some(([n]) => n === 'press'));
  // A button the controls moved while the hand went to it: measured again and nudged there, then pressed.
  let n = 0;
  const moving = { ...el, getBoundingClientRect: () => (n++ === 0 ? { left: 40, top: 400, width: 40, height: 40 } : { left: 40, top: 440, width: 40, height: 40 }) };
  const h2 = fakeHand();
  await withGlobals({ document: { body, querySelector: () => moving, elementFromPoint: () => moving } }, async () => {
    assert.equal(await point(h2.hand, '#tool'), moving);
  });
  const moves = h2.did.filter(([m]) => m === 'moveTo').map(([, p]) => p);
  assert.deepEqual(moves, [{ x: 60, y: 420 }, { x: 60, y: 460 }]);
  assert.ok(h2.did.some(([m]) => m === 'press'));
});

test('reaches: the element, inside it, round it or beside it in its row; not another window, not the bare page', async () => {
  const row = {}; const el = { closest: () => row, contains: (e) => e === 'child' };
  row.contains = (e) => e === 'knob' || e === el;
  const body = {};
  const at = (hit) => withGlobals({ document: { body, elementFromPoint: () => hit } }, () => reaches(el, { x: 1, y: 1 }));
  assert.equal(await at(el), true);
  assert.equal(await at('child'), true);
  assert.equal(await at('knob'), true, 'a switch\'s knob over its checkbox');
  assert.equal(await at({ contains: () => false }), false);
  assert.equal(await at(body), false);
  assert.equal(await withGlobals({ document: {} }, () => reaches(el, { x: 1, y: 1 })), true, 'nothing to ask: it reaches');
});

// ---- RC4c: the workspace a step left open
function workspaceWorld() {
  const apps = new Map();
  const on = new Set(['[data-control="animater"]', '[data-tool="animater"]']);
  const document = { querySelector: (s) => (on.has(s) ? {} : null), querySelectorAll: () => [] };
  return { apps, on, over: { document, foundry: { applications: { instances: apps } } } };
}

test('windowsBack closes the workspace this play opened, unless the step wants it', async () => {
  const w = workspaceWorld();
  const closed = [];
  const app = { id: 'animater-workspace', rendered: true, element: { style: { visibility: '' } }, close(o) { closed.push(o); this.rendered = false; } };
  const { hand } = fakeHand();
  const click = hand.click;
  hand.click = async (sel) => { if (sel === '[data-tool="animater"]') { w.apps.set('animater-workspace', app); w.on.add('#animater-workspace .an-root'); } return click(sel); };
  const ctx = { track: (a) => a, borrow() {} };
  await withGlobals(w.over, async () => {
    await workspaceAt(hand, ctx, 'damage-showcase');
    await windowsBack(ctx, { workspace: true });
    assert.deepEqual(closed, [], 'a step that wants it keeps it');
    await windowsBack(ctx);
    assert.deepEqual(closed, [{ force: true }]);
    // Another play never closes it.
    app.rendered = true;
    await windowsBack({ borrow() {} });
    assert.equal(closed.length, 1);
  });
});

test('windowsBack hides the GM\'s own workspace once this play used it, and it comes back for the next step that asks and at the end', async () => {
  const w = workspaceWorld();
  const el = { style: { visibility: '' } };
  const app = { id: 'animater-workspace', rendered: true, element: el, workspace: fakeWorkspace(), close() { throw new Error('never closed: the GM\'s own'); } };
  w.apps.set('animater-workspace', app);
  const ends = [];
  const ctx = { track: (a) => a, borrow: (f) => ends.push(f), hold() {} };
  const { hand } = fakeHand();
  await withGlobals(w.over, async () => {
    await windowsBack(ctx);
    assert.equal(el.style.visibility, '', 'not touched by this play yet: left as the GM has it');
    enterStudio(ctx, 'animations', { id: 'tour-practice', stages: [] });
    await windowsBack(ctx);
    assert.equal(el.style.visibility, 'hidden');
    await workspaceAt(hand, ctx, 'recipes');
    assert.equal(el.style.visibility, '', 'back for the step that asks for it');
    await windowsBack(ctx);
    for (const f of ends) f();
    assert.equal(el.style.visibility, '', 'and back when the tour ends');
  });
});

test('freshField and a demoKit put the workspace away too', async () => {
  const { freshField } = await import('../../scripts/tours/tour-kit.mjs');
  const w = workspaceWorld();
  const closed = [];
  const app = { id: 'animater-workspace', rendered: true, element: { style: {} }, close() { closed.push(1); this.rendered = false; } };
  const { hand } = fakeHand();
  const click = hand.click;
  hand.click = async (sel) => { if (sel === '[data-tool="animater"]') { w.apps.set('animater-workspace', app); w.on.add('#animater-workspace .an-root'); } return click(sel); };
  const kit = demoKit('Framing test');
  const ctx = { track: (a) => a, borrow() {} };
  await withGlobals(w.over, async () => {
    await workspaceAt(hand, ctx, 'recipes');
    await freshField(kit, ctx, [], { workspace: true });
    assert.equal(closed.length, 0);
    await freshField(kit, ctx);
    assert.equal(closed.length, 1);
    app.rendered = true;
    await kit.windowsBack(ctx);
    assert.equal(closed.length, 2);
  });
});

// ---- RC4 sheets aside
test('asidePosition puts a sheet at the right edge by its own width; tokenSheet opens aside', async () => {
  assert.deepEqual(asidePosition({ position: { width: 720 } }, 1600), { left: 860, top: 60 });
  assert.deepEqual(asidePosition({}, 1600), { left: 1020, top: 60 });
  assert.deepEqual(asidePosition({ position: { width: 2000 } }, 1600), { left: 0, top: 60 });
  const rendered = [];
  const sheet = { id: 'TokenConfig-b', position: { width: 560 }, async render(o) { rendered.push(o); } };
  await withGlobals({ innerWidth: 1600, document: { querySelector: () => ({}) } }, async () => {
    await tokenSheet(fakeHand().hand, { track: (a) => a }, { sheet }, 'animater');
  });
  assert.deepEqual(rendered, [{ force: true, position: { left: 1020, top: 60 } }]);
});

// ---- RC6: the floor
test('cleanFloor wipes this screen\'s floor blood and ground marks (sent nowhere) and empties the dressed and kept blood', async () => {
  const did = [];
  const api = { debug: { floorBlood: { clear: () => did.push('blood') } }, clearGroundMarks: (o) => did.push(['marks', o]) };
  const updates = [];
  const scene = { flags: { animater: { bloodDressed: [[1, 2]], bloodKept: [] } }, update: async (u) => { updates.push(u); } };
  await withGlobals({ game: { modules: { get: () => ({ api }) } } }, async () => {
    await cleanFloor({ scene });
    await cleanFloor({ scene: { flags: {}, update: async () => { throw new Error('never written: nothing to clear'); } } });
    await cleanFloor({});
  });
  assert.deepEqual(did.slice(0, 2), ['blood', ['marks', { everyone: false }]]);
  assert.deepEqual(updates, [{ 'flags.animater.bloodDressed': [], 'flags.animater.bloodKept': [] }]);
  // No api at all: nothing thrown.
  await withGlobals({ game: undefined }, () => cleanFloor({ scene: { flags: {} } }));
});

// ---- RC8: the caption
test('captionStrip docks the caption mid open map left of an aside settings window; none without one', async () => {
  const s = settingsWindow();
  await withGlobals({ innerWidth: 1600, innerHeight: 900, document: { querySelector: (sel) => (sel === SETTINGS ? s.el : null), elementFromPoint: (x) => ({ id: x >= 300 ? 'board' : 'controls' }) } }, async () => {
    assert.deepEqual(captionStrip(), { x: (304 + 1040) / 2, width: 1040 - 304 - 32 });
    s.el.style.visibility = 'hidden';
    assert.ok(captionStrip(), 'held hidden for a demo it still counts: the caption does not jump at each peek');
  });
  await withGlobals({ innerWidth: 1600, document: { querySelector: () => null } }, async () => { assert.equal(captionStrip(), null); });
  const centred = settingsWindow({ left: 400 });
  await withGlobals({ innerWidth: 1600, document: { querySelector: () => centred.el } }, async () => { assert.equal(captionStrip(), null, 'a window in the middle is not aside'); });
});

test('captionSide: away from the point first, then off the title bars, then off the recent points; a tie stays', () => {
  const bottom = { left: 300, right: 900, top: 722, bottom: 772 }, top = { left: 300, right: 900, top: 28, bottom: 78 };
  const rects = { top, bottom };
  assert.equal(captionSide(rects, 'bottom', { point: { x: 600, y: 740 } }), 'top');
  assert.equal(captionSide(rects, 'top', { point: { x: 600, y: 60 } }), 'bottom');
  // Both cover the point: it stays.
  assert.equal(captionSide({ top: bottom, bottom }, 'bottom', { point: { x: 600, y: 740 } }), 'bottom');
  // At the top over a window's title bar while the bottom covers nothing: down.
  const bar = { left: 1040, right: 1580, top: 60, bottom: 90 };
  assert.equal(captionScore({ ...top, right: 1100 }, { bars: [bar] }), 10);
  assert.equal(captionSide({ top: { ...top, right: 1100 }, bottom }, 'top', { bars: [bar] }), 'bottom');
  // The point under the bottom one, but the top one over a title bar and the hand's recent points: still the top (the
  // point counts most).
  assert.equal(captionSide(rects, 'bottom', { point: { x: 600, y: 740 }, bars: [{ ...bar, left: 300 }], recent: [{ x: 600, y: 50 }] }), 'top');
  // Neither covers the point: the side over fewer recent points.
  assert.equal(captionSide(rects, 'bottom', { point: { x: 600, y: 400 }, recent: [{ x: 600, y: 740 }, { x: 650, y: 760 }] }), 'top');
});

test('the stylesheet caps the caption and hides the aside window\'s topics; the welcome tour docks its caption', async () => {
  const { readFileSync } = await import('node:fs');
  const css = readFileSync(new URL('../../styles/animater.css', import.meta.url), 'utf8');
  assert.match(css, /\.an-tour-caption \{ max-height: 22vh; \}/);
  // Raised above the Map painting bar through the variable the engine sets from captionStrip's bottom; not at the top.
  assert.match(css, /\.an-tour-caption:not\(\.is-top\) \{ bottom: var\(--an-tour-bottom, 28px\); \}/);
  assert.match(css, /\.an-tour-caption \.an-tour-text \{[^}]*overflow-y: auto/);
  assert.match(css, new RegExp(`\.animater-settings\.${ASIDE} \.an-set-nav \{ display: none; \}`));
  const chapter = readFileSync(new URL('../../scripts/shell/tour-chapter.mjs', import.meta.url), 'utf8');
  assert.match(chapter, /dock: captionStrip/);
  // A field shown in a sheet rests half a second, not 900 ms: the step is about the map.
  const kit = readFileSync(new URL('../../scripts/tours/tour-kit.mjs', import.meta.url), 'utf8');
  const showField = kit.slice(kit.indexOf('export async function showField'), kit.indexOf('export const panelSeg'));
  assert.match(showField, /hand\.pause\(500\)/);
  assert.doesNotMatch(showField, /pause\(900\)/);
});

// ---- beside an open sheet, a dialog aside, the hand over the focus, the caption beside windows and above the bar
test('sheetEdge is the sheet as drawn, else where asidePosition puts one; lookAt `sheet` ends the open map 12 px left of it', async () => {
  const s = settingsWindow();
  const pans = [];
  const drawn = { element: { style: {}, getBoundingClientRect: () => ({ left: 900, width: 700 }) } };
  await withGlobals({ innerWidth: 1600, innerHeight: 900, document: { querySelector: (sel) => (sel === SETTINGS ? s.el : null) }, canvas: { scene: { id: 'p' }, stage: { scale: { x: 1 } }, animatePan: async (o) => { pans.push(o); } } }, async () => {
    assert.equal(sheetEdge(drawn), 900);
    assert.equal(sheetEdge({ position: { width: 720 } }), 860, 'not drawn yet: where asidePosition puts it');
    assert.equal(sheetEdge(), 1020, 'no sheet: a 560 px one');
    await lookAt({ scene: { id: 'p' } }, { x: 2000, y: 900 }, { ms: 0, sheet: true });
    await lookAt({ scene: { id: 'p' } }, { x: 2000, y: 900 }, { ms: 0, sheet: drawn });
  });
  assert.equal(pans[0].x, 2000 + (800 - 1008 / 2), 'the point mid 0..1008 (the 560 px sheet at 1020, less 12)');
  assert.equal(pans[1].x, 2000 + (800 - 888 / 2), 'the drawn sheet\'s own edge');
});

test('framed frames the focus left of the settings window (or `right`) and moves the hand over it unless hover is off', async () => {
  const s = settingsWindow();
  const scene = { id: 'p', grid: { size: 100 }, tokens: [] };
  const pans = [];
  await withGlobals({ innerWidth: 1600, innerHeight: 900, document: { querySelector: (sel) => (sel === SETTINGS ? s.el : null) }, canvas: { scene: { id: 'p' }, animatePan: async (o) => { pans.push(o); } } }, async () => {
    const { hand, did } = fakeHand();
    await framed(hand, { scene }, { x: 1700, y: 700, w: 400, h: 300 });
    assert.deepEqual(parking(), { x: 520, y: 450 });
    assert.ok(did.some(([n, p, ms]) => n === 'moveTo' && p.x === 520 && p.y === 450), 'the hand waits over the focus');
    const quiet = fakeHand();
    await framed(quiet.hand, { scene }, { x: 1700, y: 700 }, { right: 800, hover: false });
    assert.deepEqual(parking(), { x: 400, y: 450 }, 'framed left of the edge it was given');
    assert.ok(!quiet.did.some(([n]) => n === 'moveTo'));
  });
  assert.equal(pans.length, 2);
  parkAt(null);
});

test('dialogAside moves an app, an element\'s app or a selector\'s to the right edge, or beside `right`', async () => {
  const moved = [];
  const app = { position: { width: 400 }, setPosition: (p) => moved.push(p) };
  const el = { style: {}, closest: () => el };
  await withGlobals({ innerWidth: 1600, document: { querySelector: (sel) => (sel === '.picker' ? el : null) }, foundry: { applications: { instances: new Map([['a', { ...app, element: el, rendered: true }]]) } } }, async () => {
    assert.equal(dialogAside(app), app);
    assert.deepEqual(moved.at(-1), { left: 1180, top: 60 });
    dialogAside(app, { right: 1000, top: 130 });
    assert.deepEqual(moved.at(-1), { left: 600, top: 130 });
    assert.equal(dialogAside(null), null);
    assert.equal(dialogAside('.nothing'), null, 'nothing to place');
  });
});

test('captionGap: the widest stretch of the caption band no window covers, or null', () => {
  const w = 1600, h = 900;
  assert.equal(captionGap({ w, h, rects: [] }), null, 'no window over the band: centred as the CSS has it');
  assert.equal(captionGap({ w, h, rects: [{ left: 0, right: 1600, top: 0, bottom: 300 }] }), null, 'a window above the band');
  // An editor over the bottom right: the caption goes into the open left.
  assert.deepEqual(captionGap({ w, h, rects: [{ left: 700, right: 1600, top: 500, bottom: 900 }] }), { x: 350, width: 668 });
  // Two windows leave a middle gap wider than either side.
  assert.deepEqual(captionGap({ w, h, rects: [{ left: 0, right: 300, top: 600, bottom: 900 }, { left: 1200, right: 1600, top: 600, bottom: 900 }] }), { x: 750, width: 868 });
  // No stretch wide enough: null.
  assert.equal(captionGap({ w, h, rects: [{ left: 200, right: 1500, top: 600, bottom: 900 }] }), null);
});

test('captionStrip lifts the caption above a drawn Map painting bar, and not above one held hidden for a demo', async () => {
  const bar = { style: { visibility: '' }, getBoundingClientRect: () => ({ top: 500, height: 400, left: 0, width: 1600 }) };
  const s = settingsWindow();
  const docOf = (settings) => ({ querySelector: (sel) => (sel === BRUSH_BAR ? bar : sel === SETTINGS ? settings : null) });
  await withGlobals({ innerWidth: 1600, innerHeight: 900, document: docOf(null) }, async () => {
    assert.deepEqual(captionStrip(), { x: 800, width: 760, bottom: 412 });
    bar.style.visibility = 'hidden';
    assert.equal(captionStrip(), null);
    bar.style.visibility = '';
  });
  await withGlobals({ innerWidth: 1600, innerHeight: 900, document: docOf(s.el) }, async () => {
    assert.equal(captionStrip().bottom, 412, 'beside the settings window too');
  });
});

test('openBand ends above a drawn bar; onCanvas hides the bar for a demo unless it is the bar\'s own (onField keepBar)', async () => {
  const bar = { style: { visibility: '' }, getBoundingClientRect: () => ({ top: 500, height: 400 }) };
  const document = { querySelector: (sel) => (sel === BRUSH_BAR ? bar : null) };
  await withGlobals({ innerHeight: 900, document, foundry: { applications: { instances: new Map() } } }, async () => {
    assert.deepEqual(openBand(), { top: 130, bottom: 484 });
    await onCanvas(async () => {
      assert.equal(bar.style.visibility, 'hidden');
      assert.deepEqual(openBand(), { top: 130, bottom: 900 }, 'held hidden: the whole height');
    });
    assert.equal(bar.style.visibility, '');
    await onCanvas(async () => { assert.equal(bar.style.visibility, ''); }, { bar: true });
    await onField(async () => { assert.equal(bar.style.visibility, 'hidden'); });
    await onField(async () => { assert.equal(bar.style.visibility, ''); }, { keepBar: true });
  });
  assert.equal(bar.style.visibility, '');
});
