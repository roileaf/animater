import { test } from 'node:test';
import assert from 'node:assert/strict';
import { waitFor, quietly, offAndOn, values, workspaceAt, appOpen, WORKSPACE, onCanvas, clickOnMap, dragOnMap, scrollOnMap, trackDialog } from '../../scripts/tours/tour-kit.mjs';
import { fakeHand, withGlobals } from '../helpers/tour-chapter-checks.mjs';

test('waitFor gives null after its tries', async () => {
  await withGlobals({ document: { querySelector: () => null } }, async () => {
    const { hand, did } = fakeHand();
    assert.equal(await waitFor(hand, '#nope', 3), null);
    assert.equal(did.filter(([name]) => name === 'pause').length, 3);
  });
});

test('quietly writes through ctx.set and sets every copy of the control', async () => {
  const box = { type: 'checkbox', checked: false };
  const field = { type: 'text', value: '' };
  const copies = { '.animater-settings [data-setting="a"]': [box, field] };
  await withGlobals({ document: { querySelectorAll: (s) => copies[s] ?? [], querySelector: () => null } }, async () => {
    const sets = [];
    await quietly({ set: async (k, v) => { sets.push([k, v]); } }, 'a', true);
    assert.deepEqual(sets, [['a', true]]);
    assert.equal(box.checked, true);
    assert.equal(field.value, 'true');
  });
});

// A page with the given selectors on screen, and a window registry.
function page({ present = [], apps = new Map(), keybindings } = {}) {
  const on = new Set(present);
  return { on, over: { document: { querySelector: (s) => (on.has(s) ? {} : null), querySelectorAll: () => [] }, foundry: { applications: { instances: apps } }, game: { keybindings } } };
}

test('workspaceAt opens and tracks a workspace it opened, then clicks the page', async () => {
  const app = { id: 'animater-workspace', rendered: true, render() { throw new Error('never re-rendered'); }, close() {} };
  const apps = new Map();
  const p = page({ present: ['[data-control="animater"]', '[data-tool="animater"]'], apps });
  const { hand, did } = fakeHand();
  const click = hand.click;
  hand.click = async (sel) => { if (sel === '[data-tool="animater"]') { apps.set('animater-workspace', app); p.on.add(`${WORKSPACE} .an-root`); } return click(sel); };
  const tracked = [], borrowed = [];
  await withGlobals(p.over, async () => {
    assert.equal(await workspaceAt(hand, { track: (a) => tracked.push(a), borrow: (f) => borrowed.push(f) }, 'animations'), WORKSPACE);
  });
  assert.deepEqual(tracked, [app]);
  assert.equal(borrowed.length, 0);
  assert.ok(did.some(([n, sel]) => n === 'click' && sel === `${WORKSPACE} [data-action="page"][data-page="animations"]`));
});

test('workspaceAt borrows a workspace already open: never tracked, its workspace.render runs through the borrow', async () => {
  const log = [];
  const app = { rendered: true, render() { log.push('app.render'); }, workspace: { render() { log.push('workspace.render'); } } };
  const p = page({ present: [`${WORKSPACE} .an-root`], apps: new Map([['animater-workspace', app]]) });
  const { hand, did } = fakeHand();
  const tracked = [], borrowed = [];
  await withGlobals(p.over, async () => {
    assert.equal(await workspaceAt(hand, { track: (a) => tracked.push(a), borrow: (f) => borrowed.push(f) }, 'recipes'), WORKSPACE);
  });
  assert.equal(tracked.length, 0);
  assert.equal(borrowed.length, 1);
  assert.deepEqual(log, [], 'nothing redrawn during the tour');
  borrowed[0]();
  assert.deepEqual(log, ['workspace.render'], "the app's own render never runs");
  assert.ok(did.some(([n, sel]) => n === 'click' && /data-page="recipes"/.test(sel)));
  assert.ok(!did.some(([n, sel]) => n === 'click' && /data-tool|data-control/.test(sel)), 'it did not open it again');
});

test('workspaceAt falls back to the open keybinding when the Animater button is hidden', async () => {
  const app = { id: 'animater-workspace', rendered: true, close() {} };
  const apps = new Map();
  const keys = [];
  const p = page({ present: ['[data-control="animater"]'], apps });
  p.over.game.keybindings = { actions: new Map([['animater.open', { onDown: () => { keys.push('open'); apps.set('animater-workspace', app); p.on.add(`${WORKSPACE} .an-root`); } }]]) };
  const { hand, did } = fakeHand();
  const tracked = [];
  await withGlobals(p.over, async () => {
    assert.equal(await workspaceAt(hand, { track: (a) => tracked.push(a), borrow() {} }, 'animations'), WORKSPACE);
  });
  assert.deepEqual(keys, ['open']);
  assert.deepEqual(tracked, [app]);
  assert.ok(!did.some(([n, sel]) => n === 'click' && sel === '[data-tool="animater"]'));
});

test('workspaceAt on an open workspace borrows once however many steps visit it', async () => {
  const log = [];
  const app = { rendered: true, workspace: { render() { log.push('workspace.render'); } } };
  const p = page({ present: [`${WORKSPACE} .an-root`], apps: new Map([['animater-workspace', app]]) });
  const { hand } = fakeHand();
  const borrowed = [];
  const ctx = { track() {}, borrow: (f) => borrowed.push(f) };
  await withGlobals(p.over, async () => {
    await workspaceAt(hand, ctx, 'animations');
    await workspaceAt(hand, ctx, 'recipes');
  });
  assert.equal(borrowed.length, 1);
  for (const f of borrowed) f();
  assert.deepEqual(log, ['workspace.render']);
});

test('workspaceAt tracks the workspace it opened even when .an-root came late, and gives null', async () => {
  const app = { id: 'animater-workspace', rendered: true, close() {} };
  const apps = new Map();
  const p = page({ present: ['[data-control="animater"]', '[data-tool="animater"]'], apps });
  const { hand } = fakeHand();
  const click = hand.click;
  hand.click = async (sel) => { if (sel === '[data-tool="animater"]') apps.set('animater-workspace', app); return click(sel); };
  const tracked = [];
  await withGlobals(p.over, async () => {
    assert.equal(await workspaceAt(hand, { track: (a) => tracked.push(a), borrow() {} }, 'animations'), null);
  });
  assert.deepEqual(tracked, [app]);
});

test('workspaceAt on an open workspace after Stop propagates Interrupted', async () => {
  const stopped = new Error('Interrupted');
  const app = { rendered: true, workspace: { render() {} } };
  const p = page({ present: [`${WORKSPACE} .an-root`], apps: new Map([['animater-workspace', app]]) });
  const { hand } = fakeHand();
  await withGlobals(p.over, async () => {
    await assert.rejects(workspaceAt(hand, { borrow() { throw stopped; } }, 'animations'), (e) => e === stopped);
  });
});

test('appOpen tracks the app by id', async () => {
  const app = { id: 'animater-x', close() {} };
  const p = page({ present: ['#animater-x'], apps: new Map([['animater-x', app]]) });
  const { hand } = fakeHand();
  const tracked = [];
  await withGlobals(p.over, async () => {
    assert.ok(await appOpen(hand, { track: (a) => tracked.push(a) }, 'animater-x'));
  });
  assert.deepEqual(tracked, [app]);
});

// The runner's interruption (Next, Back or Stop during a pause), and a world whose settings ctx.set writes.
class Interrupted extends Error {}
function settingsWorld(start) {
  const stored = new Map(Object.entries(start));
  const sets = [];
  const over = { document: { querySelector: () => null, querySelectorAll: () => [] }, game: { settings: { get: (ns, key) => stored.get(key) } } };
  const ctx = { set: async (k, v) => { sets.push([k, v]); stored.set(k, v); return v; } };
  return { over, ctx, sets };
}
function interrupting(ms, onStop = () => {}) {
  const { hand } = fakeHand();
  const pause = hand.pause;
  hand.pause = async (t) => { if (t === ms) { onStop(); throw new Interrupted(); } return pause(t); };
  return hand;
}

test('offAndOn stopped while off puts the starting value back through ctx.set', async () => {
  const w = settingsWorld({ a: true });
  await withGlobals(w.over, () => assert.rejects(offAndOn(interrupting(1800), w.ctx, 'a'), Interrupted));
  assert.deepEqual(w.sets, [['a', false], ['a', true]]);
});

test('offAndOn run through writes no extra value', async () => {
  const w = settingsWorld({ a: true });
  const { hand } = fakeHand();
  await withGlobals(w.over, () => offAndOn(hand, w.ctx, 'a'));
  assert.deepEqual(w.sets, [['a', false], ['a', true]]);
});

test('values stopped mid-way puts the starting value back', async () => {
  const w = settingsWorld({ v: 'mid' });
  await withGlobals(w.over, () => assert.rejects(values(interrupting(2200), w.ctx, 'v', ['low', 'high']), Interrupted));
  assert.deepEqual(w.sets, [['v', 'low'], ['v', 'mid']]);
});

test('after a Stop ctx.set throws: the put-back swallows it and the interruption still comes out', async () => {
  const w = settingsWorld({ a: true });
  let stopped = false;
  const ctx = { set: async (k, v) => { if (stopped) throw new Interrupted(); w.sets.push([k, v]); } };
  await withGlobals(w.over, () => assert.rejects(offAndOn(interrupting(1800, () => { stopped = true; }), ctx, 'a'), Interrupted));
  stopped = false;
  await withGlobals(w.over, () => assert.rejects(values(interrupting(1800, () => { stopped = true; }), ctx, 'a', [false], 1800), Interrupted));
  assert.deepEqual(w.sets, [['a', false], ['a', false]], 'only the demo writes landed');
});

// A window that minimizes and comes back, recording both.
const win = (log, name, { minimized = false, rendered = true } = {}) => ({
  name, rendered, minimized,
  async minimize() { this.minimized = true; log.push(`min ${name}`); },
  async maximize() { this.minimized = false; log.push(`max ${name}`); },
});

test('onCanvas minimizes the windows over the canvas for the demo, all but keep, and brings back only those', async () => {
  const log = [];
  const work = win(log, 'workspace'), keep = win(log, 'settings'), already = win(log, 'sheet', { minimized: true }), gone = win(log, 'closed', { rendered: false });
  const sidebar = { ...win(log, 'sidebar'), hasFrame: false }, fixed = { ...win(log, 'fixed'), options: { window: { minimizable: false } } };
  const apps = new Map([['a', work], ['b', keep], ['c', already], ['d', gone], ['e', sidebar], ['f', fixed]]);
  await withGlobals({ foundry: { applications: { instances: apps } } }, async () => {
    assert.equal(await onCanvas(async () => { log.push('demo'); return 7; }, { keep: [keep] }), 7);
  });
  assert.deepEqual(log, ['min workspace', 'demo', 'max workspace']);
  assert.equal(already.minimized, true, 'a window the GM had minimized stays so');
});

test('onCanvas brings the windows back when the demo is interrupted, and skips one closed meanwhile', async () => {
  const log = [];
  const work = win(log, 'workspace'), sheet = win(log, 'sheet');
  await withGlobals({ foundry: { applications: { instances: new Map([['a', work], ['b', sheet]]) } } }, async () => {
    await assert.rejects(onCanvas(async () => { sheet.rendered = false; throw new Interrupted(); }), Interrupted);
  });
  assert.deepEqual(log, ['min workspace', 'min sheet', 'max workspace']);
});

test('onCanvas also minimizes an older window from ui.windows (a system item sheet)', async () => {
  const log = [];
  const sheet = { rendered: true, _minimized: false, options: { minimizable: true, popOut: true },
    async minimize() { this._minimized = true; log.push('min sheet'); }, async maximize() { this._minimized = false; log.push('max sheet'); } };
  await withGlobals({ foundry: { applications: { instances: new Map() } }, ui: { windows: { 7: sheet } } }, async () => {
    await onCanvas(async () => { log.push('demo'); });
  });
  assert.deepEqual(log, ['min sheet', 'demo', 'max sheet']);
});

function mapWorld() {
  const events = [];
  const view = { dispatchEvent: (e) => { events.push(['view', e.type, e]); return true; } };
  const win = { dispatchEvent: (e) => { events.push(['window', e.type, e]); return true; } };
  const canvas = { clientCoordinatesFromCanvas: (p) => ({ x: p.x / 2 + 10, y: p.y / 2 + 20 }), app: { view } };
  return { events, over: { canvas, window: win } };
}

test("clickOnMap dispatches pointerdown on the view at the map point's client position", async () => {
  const { events, over } = mapWorld();
  await withGlobals(over, async () => {
    const { hand, did } = fakeHand();
    await clickOnMap(hand, { x: 1300, y: 850 });
    assert.deepEqual(did.find(([n]) => n === 'moveTo')[1], { x: 660, y: 445 });
    assert.ok(did.some(([n]) => n === 'press'));
    const down = events.find(([, type]) => type === 'pointerdown');
    assert.equal(down[0], 'view');
    assert.equal(down[2].clientX, 660);
    assert.equal(down[2].clientY, 445);
    assert.equal(down[2].button, 0);
    assert.equal(down[2].bubbles, true);
    assert.deepEqual(events.at(-1).slice(0, 2), ['window', 'pointerup']);
  });
});

test('dragOnMap ends with pointerup on window at the target', async () => {
  const { events, over } = mapWorld();
  await withGlobals(over, async () => {
    const { hand } = fakeHand();
    await dragOnMap(hand, { x: 100, y: 100 }, { x: 500, y: 300 });
    assert.deepEqual(events[0].slice(0, 2), ['view', 'pointerdown']);
    assert.equal(events.filter(([, t]) => t === 'pointermove').length, 20);
    const up = events.at(-1);
    assert.deepEqual([up[0], up[1], up[2].clientX, up[2].clientY], ['window', 'pointerup', 260, 170]);
  });
});

test('dragOnMap stopped mid-drag still lets go on window where it got to', async () => {
  const { events, over } = mapWorld();
  await withGlobals(over, async () => {
    const { hand } = fakeHand();
    let n = 0;
    hand.pause = async () => { if (++n === 5) throw new Interrupted(); };
    await assert.rejects(dragOnMap(hand, { x: 100, y: 100 }, { x: 500, y: 300 }), Interrupted);
    const up = events.at(-1);
    assert.deepEqual([up[0], up[1]], ['window', 'pointerup']);
    assert.equal(events.filter(([, t]) => t === 'pointermove').length, 5);
  });
});

test('scrollOnMap dispatches a wheel event on the view', async () => {
  const { events, over } = mapWorld();
  await withGlobals(over, async () => {
    scrollOnMap({ x: 100, y: 100 }, -120);
    assert.deepEqual(events[0].slice(0, 2), ['view', 'wheel']);
    assert.equal(events[0][2].deltaY, -120);
  });
});

test("trackDialog hands the dialog's application to ctx.track", async () => {
  const appEl = {};
  const dialogEl = { closest: (s) => (s === '.application' ? appEl : null) };
  const app = { element: appEl };
  const instances = new Map([['x', { element: {} }], ['d', app]]);
  await withGlobals({ document: { querySelector: (s) => (s === '.dlg' ? dialogEl : null) }, foundry: { applications: { instances } } }, async () => {
    const { hand } = fakeHand();
    const tracked = [];
    const el = await trackDialog(hand, { track: (a) => tracked.push(a) }, '.dlg', 3);
    assert.equal(el, dialogEl);
    assert.deepEqual(tracked, [app]);
    assert.equal(await trackDialog(hand, { track: () => assert.fail() }, '.none', 2), null);
  });
});

test('onCanvas demos that overlap (a step interrupted while the next began) keep the window down until the last lets go', async () => {
  const log = [];
  const work = win(log, 'workspace');
  await withGlobals({ foundry: { applications: { instances: new Map([['a', work]]) } } }, async () => {
    let endFirst;
    const first = onCanvas(() => new Promise((r) => { endFirst = r; }));
    await new Promise((r) => setTimeout(r, 10));
    let endSecond;
    const second = onCanvas(() => new Promise((r) => { endSecond = r; }));
    await new Promise((r) => setTimeout(r, 10));
    endFirst(); await first;
    assert.equal(work.minimized, true, 'still down: the second demo holds it');
    endSecond(); await second;
  });
  assert.deepEqual(log, ['min workspace', 'max workspace']);
});

test('onCanvas runs a window\'s minimize only after its maximize has finished', async () => {
  const log = [];
  let finishMax;
  const work = { rendered: true, minimized: false,
    async minimize() { log.push(`min from ${this.minimized ? 'down' : 'up'}`); this.minimized = true; },
    maximize() { this.minimized = false; log.push('max start'); return new Promise((r) => { finishMax = () => { log.push('max end'); r(); }; }); } };
  await withGlobals({ foundry: { applications: { instances: new Map([['a', work]]) } } }, async () => {
    await onCanvas(async () => {});
    const again = onCanvas(async () => {});
    await new Promise((r) => setTimeout(r, 20));
    finishMax();
    await again;
    finishMax();
  });
  assert.deepEqual(log.slice(0, 5), ['min from up', 'max start', 'max end', 'min from up', 'max start']);
});

test('onCanvas does not wait on a minimize that never finishes', async () => {
  const stuck = { rendered: true, minimized: false, minimize: () => new Promise(() => {}), maximize: () => new Promise(() => {}) };
  await withGlobals({ foundry: { applications: { instances: new Map([['a', stuck]]) } } }, async () => {
    const t0 = Date.now();
    assert.equal(await onCanvas(async () => 'played'), 'played');
    // At most one settle going down and one coming back.
    assert.ok(Date.now() - t0 < 3500, 'went on within the settle time');
  });
});
