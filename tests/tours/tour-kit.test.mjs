import { test } from 'node:test';
import assert from 'node:assert/strict';
import { waitFor, quietly, offAndOn, values, workspaceAt, appOpen, WORKSPACE } from '../../scripts/tours/tour-kit.mjs';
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
