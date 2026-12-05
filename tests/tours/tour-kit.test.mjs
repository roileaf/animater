import { test } from 'node:test';
import assert from 'node:assert/strict';
import { waitFor, quietly, offAndOn, values, workspaceAt, appOpen, WORKSPACE, onCanvas, clickOnMap, dragOnMap, scrollOnMap, trackDialog, creature, previewRecipe, catalogUi, enterStudio, standIn, pair, aim, statusList } from '../../scripts/tours/tour-kit.mjs';
import { fakeHand, withGlobals, fakeWorkspace } from '../helpers/tour-chapter-checks.mjs';

test("statusList reads PF2e's status effects object as well as core's array", async () => {
  const frightened = { id: 'frightened' }, blinded = { id: 'blinded' };
  await withGlobals({ CONFIG: { statusEffects: { blinded, frightened } } }, () => {
    assert.deepEqual(statusList(), [blinded, frightened]);
  });
  await withGlobals({ CONFIG: { statusEffects: [frightened] } }, () => {
    assert.deepEqual(statusList(), [frightened]);
  });
  await withGlobals({ CONFIG: {} }, () => { assert.deepEqual(statusList(), []); });
});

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
  // The redraw runs while the window is still open (a closed one is left alone).
  await withGlobals(p.over, async () => { borrowed[0](); });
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
  await withGlobals(p.over, async () => { for (const f of borrowed) f(); });
  assert.deepEqual(log, ['workspace.render']);
});

test("workspaceAt saves the GM's studio before its page click closes it, and puts it back after", async () => {
  const w = fakeWorkspace();
  w.drafts.set('mine', { id: 'mine', name: 'GM draft' });
  w.dirty.add('mine');
  Object.assign(w, { page: 'recipes', studio: true, selected: 'mine' });
  const app = { rendered: true, workspace: w };
  const p = page({ present: [`${WORKSPACE} .an-root`], apps: new Map([['animater-workspace', app]]) });
  const { hand } = fakeHand();
  // A Recipes click while the studio is open closes it (workspace.mjs).
  const click = hand.click;
  hand.click = async (sel) => { if (/data-page/.test(sel)) w.studio = false; return click(sel); };
  const borrowed = [];
  const ctx = { track() {}, borrow: (f) => borrowed.push(f), hold() {} };
  await withGlobals(p.over, async () => {
    await workspaceAt(hand, ctx, 'recipes');
    enterStudio(ctx, 'recipes', standIn());
    assert.equal(borrowed.length, 1, 'one save for the whole play');
    for (const f of borrowed) f();
  });
  assert.deepEqual([w.studio, w.selected, w.page, w.drafts.has('tour-practice'), w.dirty.has('mine')], [true, 'mine', 'recipes', false, true]);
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

// A window with an element whose inline visibility the helper sets; minimize must never be called.
const win = ({ rendered = true, visibility = '', ...rest } = {}) => ({
  rendered, element: { style: { visibility } },
  minimize() { throw new Error('never minimized: its animation stalls in a tab not drawing'); }, ...rest,
});
const shown = (a) => (a.element[0] ?? a.element).style.visibility;

test('onCanvas hides the framed windows over the canvas for the demo, all but keep, and shows them again as they were', async () => {
  const work = win(), keep = win(), gmHidden = win({ visibility: 'collapse' }), gone = win({ rendered: false }), sidebar = win({ hasFrame: false });
  const apps = new Map([['a', work], ['b', keep], ['c', gmHidden], ['d', gone], ['e', sidebar]]);
  await withGlobals({ foundry: { applications: { instances: apps } } }, async () => {
    assert.equal(await onCanvas(async () => {
      assert.deepEqual([shown(work), shown(keep), shown(gmHidden), shown(gone), shown(sidebar)], ['hidden', '', 'hidden', '', '']);
      return 7;
    }, { keep: [keep] }), 7);
  });
  assert.deepEqual([shown(work), shown(gmHidden)], ['', 'collapse'], 'each back to its own inline value');
});

test('onCanvas shows the windows again when the demo is interrupted', async () => {
  const work = win();
  await withGlobals({ foundry: { applications: { instances: new Map([['a', work]]) } } }, async () => {
    await assert.rejects(onCanvas(async () => { throw new Interrupted(); }), Interrupted);
  });
  assert.equal(shown(work), '');
});

test('onCanvas also hides an older window from ui.windows (a system item sheet, element wrapped by jQuery)', async () => {
  const el = { style: { visibility: '' } };
  const sheet = { rendered: true, options: { popOut: true }, element: [el] };
  await withGlobals({ foundry: { applications: { instances: new Map() } }, ui: { windows: { 7: sheet } } }, async () => {
    await onCanvas(async () => { assert.equal(el.style.visibility, 'hidden'); });
  });
  assert.equal(el.style.visibility, '');
});

test('onCanvas demos that overlap (a step interrupted while the next began) keep the window hidden until the last lets go', async () => {
  const work = win();
  await withGlobals({ foundry: { applications: { instances: new Map([['a', work]]) } } }, async () => {
    let endFirst, endSecond;
    const first = onCanvas(() => new Promise((r) => { endFirst = r; }));
    const second = onCanvas(() => new Promise((r) => { endSecond = r; }));
    await new Promise((r) => setTimeout(r, 5));
    endFirst(); await first;
    assert.equal(shown(work), 'hidden', 'still hidden: the second demo holds it');
    endSecond(); await second;
  });
  assert.equal(shown(work), '', 'its own value, not the hidden one the second demo saw');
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

test('creature makes the actor and token once', async () => {
  const docs = [], tokens = [];
  const scene = {
    tokens,
    createEmbeddedDocuments: async (type, list) => { const made = list.map((d) => ({ ...d, documentName: type })); tokens.push(...made); return made; },
  };
  const ctx = { scene, doc: async (type, data) => { docs.push([type, data]); return { id: `actor${docs.length}`, ...data }; } };
  await withGlobals({ game: { system: { documentTypes: { Actor: { character: {}, npc: {}, hazard: {} } } } } }, async () => {
    const first = await creature(ctx, { name: 'Goblin', x: 3, y: 4 });
    const again = await creature(ctx, { name: 'Goblin', x: 9, y: 9 });
    assert.equal(again, first, 'Back or Replay finds the one already made');
    assert.deepEqual(docs, [['Actor', { name: 'Goblin', type: 'npc', img: 'icons/svg/mystery-man.svg' }]]);
    assert.equal(tokens.length, 1);
    assert.deepEqual({ ...first, documentName: undefined }, { name: 'Goblin', actorId: 'actor1', actorLink: true, x: 300, y: 400, texture: { src: 'icons/svg/mystery-man.svg' }, documentName: undefined });
    await creature(ctx, { name: 'Ooze', x: 0, y: 0, type: 'hazard' });
    assert.equal(docs[1][1].type, 'hazard');
  });
});

test('previewRecipe never throws without the api', async () => {
  const recipe = standIn();
  assert.equal(recipe.id, 'tour-practice-play');
  assert.deepEqual([recipe.stages[0].kind, recipe.stages[0].assets, recipe.stages[0].duration], ['impact', ['icons/svg/explosion.svg'], 1200]);
  assert.equal(standIn('sprite').stages[0].subject, 'targets', 'a kind that keeps a subject plays on the targets');
  await withGlobals({ game: { modules: new Map() } }, async () => {
    assert.equal(await previewRecipe(recipe), undefined);
  });
  await withGlobals({ game: { modules: new Map([['animater', { api: { preview: async () => { throw new Error('Unknown recipe.'); } } }]]) } }, async () => {
    assert.equal(await previewRecipe(recipe), undefined);
  });
  await withGlobals({ game: undefined }, async () => {
    assert.equal(await previewRecipe(recipe), undefined);
  });
  const played = [];
  await withGlobals({ game: { modules: new Map([['animater', { api: { preview: async (r) => { played.push(r); } } }]]) } }, async () => {
    await previewRecipe(recipe);
    assert.deepEqual(played, [recipe]);
  });
});

test('catalogUi gives dnd selectors outside pf2e', () => {
  assert.equal(catalogUi('pf2e').select, 'select-spell');
  assert.equal(catalogUi('pf2e').search, 'input[data-search="spells"]');
  for (const system of ['dnd5e', 'sf2e', 'daggerheart', 'draw-steel']) {
    const ui = catalogUi(system);
    assert.equal(ui.select, 'dnd-select');
    assert.equal(ui.exclude, 'dnd-exclude');
    assert.equal(ui.pause, null);
    assert.equal(ui.volume, 'input[data-dnd-option="soundVolume"]');
  }
});

test("enterStudio keeps the GM's drafts: the borrowed redraw puts the GM's draft, page and selection back", async () => {
  const w = fakeWorkspace();
  const mine = { id: 'mine', name: 'GM draft', stages: [{ stageId: 'x' }] };
  w.drafts.set('mine', mine);
  w.dirty.add('mine');
  Object.assign(w, { page: 'recipes', studio: true, selected: 'mine', stageIndex: 2 });
  const borrowed = [], holds = new Map();
  const ctx = { borrow: (fn) => borrowed.push(fn), hold: (k, h) => { if (h) holds.set(k, h); else holds.delete(k); }, track() {} };
  const instances = new Map([['animater-workspace', { workspace: w }]]);
  await withGlobals({ foundry: { applications: { instances } } }, async () => {
    const draft = standIn();
    assert.equal(enterStudio(ctx, 'finishers', draft), w);
    assert.equal(w.selected, 'tour-practice');
    assert.equal(w.page, 'finishers');
    assert.equal(w.studio, true);
    assert.equal(w.stageIndex, 0);
    assert.equal(w.drafts.get('tour-practice'), draft);
    assert.equal(w.dirty.has('tour-practice'), false);
    assert.ok(holds.has('studio'), 'the practice draft is held for Back and Replay');
    enterStudio(ctx, 'recipes', draft);
    assert.equal(borrowed.length, 1, 'saved and borrowed once per chapter play');
    const renders = w.renders;
    for (const redraw of borrowed) await redraw();
    assert.equal(w.page, 'recipes');
    assert.equal(w.selected, 'mine');
    assert.equal(w.stageIndex, 2);
    assert.deepEqual(w.drafts.get('mine'), mine);
    assert.equal(w.drafts.has('tour-practice'), false, 'the practice draft is gone');
    assert.ok(w.dirty.has('mine'), 'still unsaved');
    assert.ok(w.renders > renders, 'redrawn');
    // A second chapter play saves again.
    const other = { ...ctx, borrow: (fn) => borrowed.push(fn) };
    enterStudio(other, 'recipes', draft);
    assert.equal(borrowed.length, 2);
  });
  await withGlobals({ foundry: { applications: { instances: new Map() } } }, async () => {
    assert.equal(enterStudio(ctx, 'recipes', standIn()), null, 'no workspace: nothing to enter');
  });
});

test('enterStudio puts nothing back into a workspace the GM closed during the chapter', async () => {
  const w = fakeWorkspace();
  const borrowed = [];
  const ctx = { borrow: (fn) => borrowed.push(fn), hold() {}, track() {} };
  const instances = new Map([['animater-workspace', { workspace: w }]]);
  await withGlobals({ foundry: { applications: { instances } } }, async () => {
    enterStudio(ctx, 'recipes', standIn());
    instances.clear();
    const renders = w.renders;
    for (const redraw of borrowed) await redraw();
    assert.equal(w.renders, renders, 'a closed window is not redrawn (it would reopen)');
  });
});

test('creature uses the practice actor already made when its token failed before', async () => {
  const docs = [];
  const actor = { id: 'a1', name: 'Goblin', flags: { animater: { practice: true, practiceOwner: 'u1' } } };
  const scene = { tokens: [], createEmbeddedDocuments: async (type, list) => list };
  const ctx = { scene, doc: async (type, data) => { docs.push(data); return { id: 'new', ...data }; } };
  await withGlobals({ game: { user: { id: 'u1' }, actors: [actor], system: { documentTypes: { Actor: { npc: {} } } } } }, async () => {
    const token = await creature(ctx, { name: 'Goblin', x: 1, y: 1 });
    assert.equal(token.actorId, 'a1');
    assert.equal(docs.length, 0, 'no second actor');
  });
});

test('pair finds Aria and Brute; aim controls one and targets the other', () => {
  const log = [];
  const tok = (name) => ({ name, object: { control: (o) => log.push(['control', name, o]), setTarget: (on, o) => log.push(['target', name, on, o]) } });
  const ctx = { scene: { tokens: [tok('Aria'), tok('Brute'), tok('Goblin')] } };
  const { aria, brute } = pair(ctx);
  assert.equal(aria.name, 'Aria');
  assert.equal(brute.name, 'Brute');
  aim(ctx, 'Goblin', 'Aria');
  assert.deepEqual(log, [['control', 'Goblin', { releaseOthers: true }], ['target', 'Aria', true, { releaseOthers: true, groupSelection: false }]]);
  assert.doesNotThrow(() => aim({}));
});
