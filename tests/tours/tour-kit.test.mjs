import { test } from 'node:test';
import assert from 'node:assert/strict';
import { waitFor, quietly, offAndOn, values, workspaceAt, appOpen, WORKSPACE, onCanvas, clickOnMap, dragOnMap, scrollOnMap, trackDialog, creature, previewRecipe, catalogUi, enterStudio, standIn, pair, aim, statusList } from '../../scripts/tours/tour-kit.mjs';
import { fakeHand, withGlobals, fakeWorkspace } from '../helpers/tour-chapter-checks.mjs';
import { rowOf, rowKey, optionStep } from '../../scripts/tours/tour-options.mjs';
import { actorType, setHp, practiceCreature, practiceToken, resetPracticeTokens, restoreCreatures, practiceWall, practiceRegion, walk, selectOnly, releaseAll, tokenSheet, revealTab, tokenHud, playHere, api, STRIKE, RUSH, live } from '../../scripts/tours/tour-kit.mjs';
import { Interrupted as Stopped } from '../../scripts/ui/tour-engine.mjs';
import { fakeWorld, runTwice } from '../helpers/tour-world.mjs';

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
    assert.deepEqual({ ...first, documentName: undefined }, { name: 'Goblin', actorId: 'actor1', actorLink: true, x: 300, y: 400, displayName: 50, texture: { src: 'icons/svg/mystery-man.svg' }, documentName: undefined });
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

// ---- the creature chapters' kit (batch 3)
test("rowOf finds a SETTINGS_TABS row by its key: world, local, menu or id", () => {
  assert.equal(rowOf('inspirationGlow').local, 'heroPointGlowLocal');
  assert.equal(rowKey(rowOf('volumes')), 'volumes');
  assert.equal(rowOf('nope'), null);
});

test("optionStep copies the row's when and turns on the row's own local switch", async () => {
  const step = optionStep('players', 'inspirationGlow', null, async () => {});
  assert.equal(step.kind, 'option');
  assert.equal(step.row, 'inspirationGlow');
  assert.ok(!('field' in step) && !('explainOnly' in step));
  assert.equal(step.when({ systemId: 'dnd5e' }), true);
  assert.equal(step.when({ systemId: 'pf2e' }), false);
  const w = fakeWorld({ values: { heroPointGlowLocal: false, inspirationGlow: false } });
  try {
    const log = [];
    w.ctx.openSettings = async (tab) => { log.push(['tab', tab]); return null; };
    const set = w.ctx.set;
    w.ctx.set = async (k, v) => { log.push(['set', k, v]); return set(k, v); };
    const s = optionStep('players', 'inspirationGlow', null, async () => { log.push(['demo']); }, { stage: async () => { log.push(['stage']); } });
    await s.show(fakeHand().hand, w.ctx);
    // Its own local switch (heroPointGlowLocal, not inspirationGlowLocal); the world switch is left alone without a field.
    assert.deepEqual(log, [['tab', 'players'], ['stage'], ['set', 'heroPointGlowLocal', true], ['demo']]);
  } finally { w.restore(); }
});

test("optionStep with a field turns the row's world switch on first, and a switch already on is left alone", async () => {
  const w = fakeWorld({ values: { heroPointGlowLocal: true, heroPointGlow: false } });
  try {
    const step = optionStep('players', 'heroPointGlow', 'mythicPointGlow', async () => {});
    assert.equal(step.field, 'mythicPointGlow');
    await step.show(fakeHand().hand, w.ctx);
    await step.show(fakeHand().hand, w.ctx);
    assert.deepEqual(w.sets, [['heroPointGlow', true]]);
  } finally { w.restore(); }
});

test("an explain-only optionStep only points: it turns no switch on, local or world", async () => {
  const w = fakeWorld({ values: { waitForDice: false, heroPointGlowLocal: false, heroPointGlow: false } });
  try {
    const own = optionStep('combat', 'waitForDice', null, async () => {}, { explainOnly: true });
    assert.equal(own.explainOnly, true);
    await own.show(fakeHand().hand, w.ctx);
    await optionStep('players', 'heroPointGlow', 'mythicPointGlow', async () => {}, { explainOnly: true }).show(fakeHand().hand, w.ctx);
    assert.deepEqual(w.sets, []);
  } finally { w.restore(); }
});

test("optionStep's when override wins over the row's", () => {
  const always = optionStep('players', 'inspirationGlow', null, async () => {}, { when: () => true });
  assert.equal(always.when({ systemId: 'pf2e' }), true);
  const never = optionStep('weather', 'weatherFade', null, async () => {}, { when: () => false });
  assert.equal(never.when({ systemId: 'pf2e' }), false);
  // A row with no when of its own applies everywhere.
  assert.equal(optionStep('weather', 'weatherFade', null, async () => {}).when({ systemId: 'pf2e' }), true);
});

test("actorType gives each system's npc and pc type", () => {
  assert.equal(actorType('npc', 'pf2e'), 'npc');
  assert.equal(actorType('npc', 'dnd5e'), 'npc');
  assert.equal(actorType('npc', 'daggerheart'), 'adversary');
  assert.equal(actorType('npc', 'draw-steel'), 'npc');
  assert.equal(actorType('pc', 'pf2e'), 'character');
  assert.equal(actorType('pc', 'daggerheart'), 'character');
  assert.equal(actorType('pc', 'draw-steel'), 'hero');
});

test("setHp writes a share of max; Daggerheart's marked track counts up", async () => {
  const w = fakeWorld();
  try {
    const actor = await w.ctx.doc('Actor', { name: 'X', type: 'npc' });
    actor.system.attributes.hp = { value: 40, max: 40 };
    await setHp(actor, 0.25);
    assert.equal(actor.system.attributes.hp.value, 10);
  } finally { w.restore(); }
  const d = fakeWorld({ systemId: 'daggerheart' });
  try {
    const actor = await d.ctx.doc('Actor', { name: 'X', type: 'adversary' });
    actor.system.resources.hitPoints = { value: 0, max: 6 };
    await setHp(actor, 0.5);
    assert.equal(actor.system.resources.hitPoints.value, 3);
    await setHp(actor, 0);
    assert.equal(actor.system.resources.hitPoints.value, 6, 'no health left: every hit point marked');
  } finally { d.restore(); }
});

test('practiceCreature makes one practice Actor per token, links it, and reuses it on Back', async () => {
  const w = fakeWorld();
  try {
    const actor = await practiceCreature(w.ctx, 'Brute');
    assert.equal(actor.type, 'npc');
    assert.equal(actor.system.attributes.hp.value, 40);
    assert.equal(actor.system.attributes.hp.max, 40);
    assert.equal(await practiceCreature(w.ctx, 'Brute'), actor, 'Back runs the step again: the same actor');
    assert.equal(w.made.filter(([t]) => t === 'Actor').length, 1);
    assert.deepEqual(w.brute.updates, [{ actorId: actor.id, actorLink: true }]);
    assert.equal(w.brute.actor, actor);
    assert.deepEqual(w.world, [], "the GM's own actor is never written");
    assert.equal(await practiceCreature(w.ctx, 'Nobody'), null);
  } finally { w.restore(); }
});

test("practiceCreature reuses this GM's practice actor by name when the token lost its link, and gives a pc no HP", async () => {
  const w = fakeWorld({ systemId: 'draw-steel' });
  try {
    const hero = await practiceCreature(w.ctx, 'Aria', { kind: 'pc' });
    assert.equal(hero.type, 'hero');
    assert.deepEqual(hero.system.stamina, { value: 0, max: 0 }, 'a pc keeps its own (derived) HP');
    w.aria.actorId = null; // the token unlinked again
    assert.equal(await practiceCreature(w.ctx, 'Aria', { kind: 'pc' }), hero);
    assert.equal(w.made.filter(([t]) => t === 'Actor').length, 1);
  } finally { w.restore(); }
});

test("practiceCreature starts a Daggerheart adversary's marked track unmarked (marked to the max would be down)", async () => {
  const w = fakeWorld({ systemId: 'daggerheart' });
  try {
    const actor = await practiceCreature(w.ctx, 'Brute', { hp: 6 });
    assert.equal(actor.type, 'adversary');
    assert.deepEqual(actor.system.resources.hitPoints, { value: 0, max: 6 });
  } finally { w.restore(); }
});

test('practiceCreature lets Interrupted through and gives null on any other failure', async () => {
  const w = fakeWorld();
  try {
    w.ctx.doc = () => { throw new Stopped(); };
    await assert.rejects(practiceCreature(w.ctx, 'Brute'), Stopped);
    w.ctx.doc = () => { throw new Error('no actor'); };
    assert.equal(await practiceCreature(w.ctx, 'Brute'), null);
  } finally { w.restore(); }
});

test('resetPracticeTokens with animate false puts a pushed token back at once', async () => {
  const w = fakeWorld();
  const calls = [];
  w.scene.updateEmbeddedDocuments = async (...args) => { calls.push(args); };
  try {
    w.brute.x = 1550;
    await resetPracticeTokens(w.ctx, { animate: false });
    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0][1], [{ _id: w.brute.id, x: 1500 }]);
    assert.deepEqual(calls[0][2], { animate: false });
    calls.length = 0;
    await resetPracticeTokens(w.ctx);
    assert.equal(calls[0].length, 2, 'by default no options: the move animates as before');
  } finally { w.restore(); }
});

test('resetPracticeTokens puts Aria and Brute back', async () => {
  const w = fakeWorld();
  try {
    assert.equal(practiceToken(w.ctx, 'Aria'), w.aria);
    assert.equal(practiceToken(w.ctx, 'Nobody'), null);
    await resetPracticeTokens(w.ctx);
    assert.deepEqual(w.scene.embedded, [], 'nothing differs: nothing written');
    Object.assign(w.brute, { x: 2100, y: 300, width: 3, height: 3, hidden: true, movementAction: 'fly', light: { dim: 4, bright: 2 } });
    w.brute.flags.animater = { boss: { on: true }, bossFallen: true, ridingOn: 'x', keep: 1 };
    w.aria.flags.animater = { torchHand: 'left' };
    await resetPracticeTokens(w.ctx);
    assert.equal(w.scene.embedded.length, 1, 'one update for both');
    const [type, updates] = w.scene.embedded[0];
    assert.equal(type, 'Token');
    assert.equal(updates.length, 2);
    assert.deepEqual([w.aria.x, w.aria.y, w.brute.x, w.brute.y], [1000, 800, 1500, 800]);
    assert.deepEqual([w.brute.width, w.brute.height, w.brute.hidden, w.brute.movementAction], [1, 1, false, 'walk']);
    assert.deepEqual(w.brute.light, { dim: 0, bright: 0 });
    assert.deepEqual(w.brute.flags.animater, { keep: 1 }, 'only the tour flags go');
    assert.deepEqual(w.aria.flags.animater, {});
    const ariaUpdate = updates.find((u) => u._id === w.aria.id);
    assert.deepEqual(Object.keys(ariaUpdate).sort(), ['_id', 'flags.animater.-=torchHand'], 'only what differs');
  } finally { w.restore(); }
});

test('restoreCreatures puts each practice actor back to full HP with its defeated status off', async () => {
  const w = fakeWorld();
  try {
    await withGlobals({ CONFIG: { specialStatusEffects: { DEFEATED: 'dead' } } }, async () => {
      const brute = await practiceCreature(w.ctx, 'Brute');
      await setHp(brute, 0);
      brute.statuses.add('dead');
      await restoreCreatures(w.ctx);
      assert.equal(brute.system.attributes.hp.value, 40);
      assert.equal(brute.statuses.has('dead'), false);
      assert.deepEqual(w.world, [], 'Aria (no practice actor) and the real actor are left alone');
    });
  } finally { w.restore(); }
});

test('practiceWall and practiceRegion are made once', async () => {
  const w = fakeWorld();
  try {
    const c = [1200, 600, 1200, 1100];
    const wall = await practiceWall(w.ctx, c);
    assert.equal(await practiceWall(w.ctx, c), wall);
    assert.deepEqual(wall.c, c);
    assert.equal(wall.flags.animater.tourWall, true);
    assert.equal(wall.flags.animater.material, 'dressed', 'a painted wall: one with no material draws nothing on the token layer');
    const region = await practiceRegion(w.ctx, 'Animater practice pool', { shapes: [] });
    assert.equal(await practiceRegion(w.ctx, 'Animater practice pool', { shapes: [] }), region);
    assert.deepEqual(w.made.map(([t]) => t), ['Wall', 'Region']);
  } finally { w.restore(); }
});

test("walk moves a token by squares; selectOnly and releaseAll touch only this screen's selection and targets", async () => {
  const w = fakeWorld();
  try {
    await walk(w.brute, -2, 1);
    assert.deepEqual([w.brute.x, w.brute.y], [1300, 900]);
    w.aria.object.control();
    selectOnly(w.brute);
    assert.deepEqual([w.aria.object.controlled, w.brute.object.controlled], [false, true]);
    selectOnly(w.aria, w.brute);
    assert.deepEqual([w.aria.object.controlled, w.brute.object.controlled], [true, true]);
    w.brute.object.setTarget(true);
    releaseAll();
    assert.deepEqual([w.aria.object.controlled, w.brute.object.controlled, w.brute.object.targeted], [false, false, false]);
    assert.equal(w.game.user.targets.size, 0);
  } finally { w.restore(); }
});

test('tokenSheet opens and tracks a token sheet on a tab; tokenHud binds and tracks the HUD', async () => {
  const w = fakeWorld();
  try {
    const { hand, did } = fakeHand();
    hand.click = async (sel) => { did.push(['click', sel]); globalThis.document.querySelector(sel)?.click(); };
    assert.equal(await tokenSheet(hand, w.ctx, w.brute, 'animater'), '[id="sheet-brute"]');
    assert.deepEqual(w.tracked, [w.brute.sheet]);
    assert.deepEqual(w.clicks, ['[id="sheet-brute"] nav [data-tab="animater"]']);
    assert.equal(await tokenHud(hand, w.ctx, w.brute), '#token-hud');
    assert.equal(globalThis.canvas.tokens.hud.object, w.brute.object);
    w.tracked[1].close();
    assert.equal(globalThis.canvas.tokens.hud.object, null, 'the tracked closer closes the HUD');
    w.brute.sheet.rendered = false;
    w.brute.sheet.render = async () => {}; // a sheet that never shows
    assert.equal(await tokenSheet(hand, w.ctx, w.brute, 'animater'), null);
  } finally { w.restore(); }
});

test('revealTab clicks the tab that holds the field', async () => {
  const root = '[id="sheet-brute"]';
  const field = { closest: (s) => (s === '.tab[data-tab]' ? { dataset: { tab: 'vision' } } : null) };
  await withGlobals({ document: { querySelector: (s) => (s === `${root} [name="flags.animater.lightAs"]` ? field : null) } }, async () => {
    const { hand, did } = fakeHand();
    await revealTab(hand, root, '[name="flags.animater.lightAs"]');
    assert.deepEqual(did, [['click', `${root} nav [data-tab="vision"]`]]);
    did.length = 0;
    await revealTab(hand, root, '[name="nope"]');
    assert.deepEqual(did, [], 'no field, no click');
  });
});

test('playHere plays through the api and swallows its errors; STRIKE and RUSH are frozen manual recipes', async () => {
  const w = fakeWorld();
  try {
    assert.equal(api(), w.game.modules.get('animater').api);
    await playHere(STRIKE, { sourceTokenId: 'a' });
    assert.deepEqual(w.plays.map(([r, c]) => [r.id, c]), [['animater-tour-strike', { sourceTokenId: 'a' }]]);
    w.game.modules.get('animater').api.play = async () => { throw new Error('no Sequencer'); };
    await assert.doesNotReject(playHere(RUSH, {}));
  } finally { w.restore(); }
  assert.equal(api(), null, 'no game, no api');
  await assert.doesNotReject(playHere(STRIKE, {}));
  assert.ok(Object.isFrozen(STRIKE) && Object.isFrozen(STRIKE.stages) && Object.isFrozen(STRIKE.stages[0]) && Object.isFrozen(RUSH.stages[0]));
  assert.deepEqual({ ...STRIKE, stages: [{ ...STRIKE.stages[0] }] }, { id: 'animater-tour-strike', name: 'Strike', trigger: 'manual', stages: [{ stageId: 'strike-hit', kind: 'impact', subject: 'target', duration: 500, assets: ['icons/svg/explosion.svg'] }] });
  assert.deepEqual({ ...RUSH.stages[0] }, { stageId: 'rush', kind: 'motion', motion: 'rush', subject: 'source', duration: 900, distance: 3, intensity: 0.8, afterimages: 'always', assets: [] });
});

test('fakeWorld fails on a world write, a chat message or a socket send', async () => {
  const w = fakeWorld();
  try {
    assert.throws(() => globalThis.game.settings.set('animater', 'x', 1), /world setting/);
    assert.throws(() => globalThis.ChatMessage.create({}), /chat message/);
    assert.throws(() => globalThis.game.socket.emit('module.animater', {}), /socket/);
    await globalThis.game.actors.contents[0].update({ name: 'Changed' });
    assert.equal(w.world.length, 1, 'a write to a real actor is caught');
    let n = 0;
    await runTwice([{ show: async () => { n++; } }, { kind: 'option' }], fakeHand().hand, w.ctx);
    assert.equal(n, 2);
  } finally { w.restore(); }
  assert.equal(globalThis.ChatMessage, undefined, 'restore puts the globals back');
});

test("STRIKE and RUSH pass the module's own recipe check (a stage with no art plays nothing)", async () => {
  const { validateRecipe } = await import('../../scripts/core/model.mjs');
  assert.doesNotThrow(() => validateRecipe(STRIKE));
  assert.doesNotThrow(() => validateRecipe(RUSH));
});

test("fieldBeside centres the practice tokens left of the settings window, zoomed to fit there, never past full size", async () => {
  const { fieldBeside } = await import('../../scripts/tours/tour-kit.mjs');
  const pans = [];
  const scene = { id: 'p', grid: { size: 100 }, tokens: [{ x: 1000, y: 800, width: 1, height: 1 }, { x: 1500, y: 800, width: 1, height: 1 }, { x: 0, y: 0, hidden: true }] };
  // The practice scene opens zoomed far out: the camera comes in to fit, whatever the zoom was.
  await withGlobals({ innerWidth: 4000, innerHeight: 1600, canvas: { scene: { id: 'p' }, stage: { scale: { x: 0.25 } }, animatePan: async () => {} } }, async () => {
    assert.equal((await fieldBeside({ scene }, 3440, { ms: 0 })).scale, 1);
  });
  await withGlobals({ innerWidth: 1600, innerHeight: 900, canvas: { scene: { id: 'p' }, stage: { scale: { x: 0.25 } }, animatePan: async (o) => { pans.push(o); } } }, async () => {
    const t = await fieldBeside({ scene }, 1040, { ms: 0 });
    // Tokens span 1000..1600 (+4 squares margin = 1000 wide), free width 1040*0.9 = 936: scale 0.936.
    assert.ok(Math.abs(t.scale - 0.936) < 1e-9);
    assert.equal(t.y, 850);
    // Their centre (1300) lands at screen x 520, the middle of the free 1040 px.
    assert.ok(Math.abs((1300 - t.x) * t.scale + 800 - 520) < 1e-6);
    assert.equal(pans.length, 1);
    // Another scene on screen: the camera is left alone.
    assert.equal(await fieldBeside({ scene: { ...scene, id: 'q' } }, 1040), null);
    assert.equal(pans.length, 1);
  });
});

test("fieldBeside keeps the tokens clear of what floats on the map's left (controls, a calendar)", async () => {
  const { fieldBeside, mapLeftEdge } = await import('../../scripts/tours/tour-kit.mjs');
  const scene = { id: 'p', grid: { size: 100 }, tokens: [{ x: 1000, y: 800 }, { x: 1500, y: 800 }] };
  // The map shows from x 400 on the middle row, from 300 on the others.
  const document = { elementFromPoint: (x, y) => ({ id: x >= (y === 450 ? 400 : 300) ? 'board' : 'calendar' }) };
  await withGlobals({ innerWidth: 1600, innerHeight: 900, document, canvas: { scene: { id: 'p' }, stage: { scale: { x: 1 } }, animatePan: async () => {} } }, async () => {
    assert.equal(mapLeftEdge(1040), 400);
    const t = await fieldBeside({ scene }, 1040, { ms: 0 });
    // Their centre (1300) lands in the middle of 400..1040, at screen x 720.
    assert.ok(Math.abs((1300 - t.x) * t.scale + 800 - 720) < 1e-6);
    // A map covered almost to the window keeps 200 px.
    assert.equal(mapLeftEdge(500), 300);
  });
});

test('piece makes its documents once and finds them by tag on the second call', async () => {
  const { piece } = await import('../../scripts/tours/tour-kit.mjs');
  const w = fakeWorld();
  try {
    const first = await piece(w.ctx, 'Wall', 'kit-wall', [{ c: [0, 0, 100, 0] }, { c: [100, 0, 100, 100], flags: { animater: { material: 'brick' } } }]);
    assert.equal(first.length, 2);
    assert.deepEqual(first.map((d) => d.flags.animater.tourPiece), ['kit-wall', 'kit-wall']);
    assert.equal(first[1].flags.animater.material, 'brick', 'the flag is merged in, not put over the data');
    const again = await piece(w.ctx, 'Wall', 'kit-wall', [{ c: [0, 0, 100, 0] }]);
    assert.deepEqual(again, first, 'found again by its tag, in order');
    assert.equal(w.made.filter(([t]) => t === 'Wall').length, 2, 'made once');
    // Another tag is another piece.
    const other = await piece(w.ctx, 'Wall', 'kit-other', [{ c: [5, 5, 6, 6] }]);
    assert.equal(other.length, 1);
    assert.equal(w.made.filter(([t]) => t === 'Wall').length, 3);
    // No scene: nothing, and nothing thrown.
    assert.deepEqual(await piece({}, 'Wall', 'kit-wall', [{ c: [0, 0, 1, 1] }]), []);
  } finally { w.restore(); }
});

test('openSheet tracks the sheet and clicks the named tab', async () => {
  const { openSheet } = await import('../../scripts/tours/tour-kit.mjs');
  const rendered = [], tracked = [];
  const sheet = { id: 'SceneConfig-p', async render(options) { rendered.push(options); } };
  const document = { querySelector: (sel) => (sel.startsWith('[id="SceneConfig-p"]') ? { closest: () => null } : null), querySelectorAll: () => [] };
  await withGlobals({ document, innerWidth: 1600 }, async () => {
    const { hand, did } = fakeHand();
    const ctx = { track: (a) => { tracked.push(a); return a; } };
    const root = await openSheet(hand, ctx, { sheet }, { tab: 'animater', options: { pageId: 'pg1' } });
    assert.equal(root, '[id="SceneConfig-p"]');
    // Aside at the right edge (no width of its own: 560), not over the middle of the map.
    assert.deepEqual(rendered, [{ force: true, position: { left: 1020, top: 60 }, pageId: 'pg1' }]);
    assert.deepEqual(tracked, [sheet]);
    assert.ok(did.some(([n, sel]) => n === 'click' && sel === '[id="SceneConfig-p"] nav [data-tab="animater"]'));
    // A document with no sheet: null, nothing thrown.
    assert.equal(await openSheet(hand, ctx, {}), null);
  });
  await withGlobals({ document: { querySelector: () => null, querySelectorAll: () => [] } }, async () => {
    const { hand, did } = fakeHand();
    const ctx = { track: (a) => { tracked.push(a); return a; } };
    assert.equal(await openSheet(hand, ctx, { sheet }, { tab: 'animater' }), null);
    assert.equal(tracked.at(-1), sheet, 'a sheet that came late still closes with the tour');
    assert.ok(!did.some(([n]) => n === 'click'), 'no click into a sheet that is not there');
  });
});

test('room makes four walls, a door, a glass window and a roof region once', async () => {
  const { room } = await import('../../scripts/tours/tour-kit.mjs');
  const w = fakeWorld();
  try {
    const box = { x: 1700, y: 400, w: 600, h: 400 };
    const first = await room(w.ctx, 'house', box, { door: true, window: 'glass', roof: true });
    const walls = first.walls;
    assert.ok(walls.every((d) => d.flags.animater.tourPiece === 'house'));
    // The four sides, end to end: every segment lies on the box's edge and together they go all the way round.
    const onEdge = ([x0, y0, x1, y1]) => (x0 === x1 && (x0 === 1700 || x0 === 2300)) || (y0 === y1 && (y0 === 400 || y0 === 800));
    assert.ok(walls.every((d) => onEdge(d.c)), 'every wall on the box');
    const length = walls.reduce((n, { c: [x0, y0, x1, y1] }) => n + Math.hypot(x1 - x0, y1 - y0), 0);
    assert.equal(length, 2 * (600 + 400), 'the four sides closed all the way round');
    const doors = walls.filter((d) => d.door === 1);
    assert.equal(doors.length, 1, 'one door');
    assert.ok(doors[0].c[1] === 800 && doors[0].c[3] === 800, 'on the south wall');
    const glass = walls.filter((d) => d.light === 0 && d.move > 0);
    assert.equal(glass.length, 1, 'one glass window');
    assert.ok(glass[0].c[0] === 2300 && glass[0].c[2] === 2300, 'on the east wall');
    assert.equal(first.region.behaviors[0].type, 'suppressWeather', 'the roof keeps the weather out');
    // A painted building, as the Map painting bar's one-drag house: every wall of a material, a painted door and window,
    // and its roof in the scene's roofs.
    assert.ok(walls.every((d) => d.flags.animater.material === 'timber'), 'painted timber walls');
    assert.ok(doors[0].flags.animater.door, 'a painted door');
    assert.equal(glass[0].flags.animater.window, 'glassWindow', 'a painted glass window');
    assert.deepEqual(w.scene.flags.animater.roofs.map((r) => r.id), ['tour-house']);
    assert.deepEqual([w.scene.flags.animater.roofs[0].x, w.scene.flags.animater.roofs[0].w], [1700, 600]);
    assert.deepEqual(first.region.shapes[0], { type: 'rectangle', x: 1700, y: 400, width: 600, height: 400 });
    // Again, as Back or Replay: the same ones, nothing more made.
    const count = w.made.length;
    const again = await room(w.ctx, 'house', box, { door: true, window: 'glass', roof: true });
    assert.deepEqual(again.walls, walls);
    assert.equal(again.region, first.region);
    assert.equal(w.made.length, count, 'made once');
    assert.equal(w.scene.flags.animater.roofs.length, 1, 'the roof found again, not laid twice');
    // No door, window or roof: four plain walls and no region.
    const plain = await room(w.ctx, 'shed', { x: 0, y: 0, w: 100, h: 100 });
    assert.equal(plain.walls.length, 4);
    assert.ok(plain.walls.every((d) => d.door === undefined && d.light === undefined));
    assert.equal(plain.region, null);
    assert.equal(w.scene.flags.animater.roofs.length, 1, 'no roof without one asked for');
  } finally { w.restore(); }
});

test('walk moves only practice tokens', async () => {
  // walkTo: tour-kit's walk(doc, dx, dy) was taken already (the creature chapters' square-by-square step).
  const { walkTo } = await import('../../scripts/tours/tour-kit.mjs');
  const w = fakeWorld();
  try {
    const { hand, did } = fakeHand();
    // Aria's centre goes to (750, 850): her corner to (700, 800).
    await walkTo(hand, w.ctx, 'Aria', { x: 750, y: 850 }, 900);
    assert.deepEqual([w.aria.x, w.aria.y], [700, 800]);
    assert.deepEqual([w.brute.x, w.brute.y], [1500, 800], 'Brute stays');
    assert.ok(did.some(([n, ms]) => n === 'pause' && ms === 900), 'then a look');
    // A name not on the practice scene moves nothing (a token of the GM's own scene is never found).
    const real = { name: 'Hero', x: 0, y: 0, async update() { throw new Error('a tour never moves a real token'); } };
    globalThis.canvas.tokens.placeables = [{ document: real }];
    await walkTo(hand, w.ctx, 'Hero', { x: 50, y: 50 });
    assert.deepEqual([real.x, real.y], [0, 0]);
    assert.deepEqual(w.world, []);
  } finally { w.restore(); }
});

test("ends reads a setting's registered range, and active a module's state", async () => {
  const { ends, active } = await import('../../scripts/tours/tour-kit.mjs');
  const registered = new Map([['animater.sunColorStrength', { range: { min: 0.1, max: 1, step: 0.05 } }]]);
  const game = { settings: { settings: registered }, modules: new Map([['calendaria', { active: true }], ['off', { active: false }]]) };
  await withGlobals({ game }, async () => {
    assert.deepEqual(ends('sunColorStrength', [0, 9]), [0.1, 1]);
    assert.deepEqual(ends('nothing', [0, 9]), [0, 9], 'the fallback for a setting with no range');
    assert.equal(active('calendaria'), true);
    assert.equal(active('off'), false);
    assert.equal(active('missing'), false);
  });
});

test('sky and the demo weathers live in the kit, the weather chapter importing them back', async () => {
  const kit = await import('../../scripts/tours/tour-kit.mjs');
  const weather = await import('../../scripts/tours/chapter-weather.mjs');
  for (const name of ['CLEAR', 'RAIN', 'STORM', 'SNOW', 'OVERCAST', 'WINDY', 'BREEZE', 'WARM']) assert.ok(kit[name]?.id && Object.isFrozen(kit[name]), name);
  assert.deepEqual(kit.sky('x', 'X', { rain: ['snow', 0.5] }), { id: 'x', label: 'X', temperature: 15, wind: { speed: 1, direction: 300 }, precipitation: { type: 'snow', intensity: 0.5 } });
  assert.equal(weather.CLEAR, kit.CLEAR, 'the weather chapter hands on the same ones');
  assert.equal(weather.RAIN, kit.RAIN);
});

test('showTool sets a hidden tool through ctx.set and re-renders the controls', async () => {
  const { showTool } = await import('../../scripts/tours/tour-kit.mjs');
  const values = { toolFlames: false, toolShown: true };
  const renders = [], sets = [];
  const ctx = { set: async (k, v) => { sets.push([k, v]); values[k] = v; } };
  const game = { settings: { get: (ns, k) => values[k], set: () => { throw new Error('a tour never writes a setting'); } } };
  const ui = { controls: { render: async (options) => { renders.push(options); } } };
  await withGlobals({ game, ui, document: { querySelector: () => null, querySelectorAll: () => [] } }, async () => {
    await showTool(ctx, 'toolFlames');
    assert.deepEqual(sets, [['toolFlames', true]]);
    assert.deepEqual(renders, [{ reset: true }]);
    // A button already shown is left alone.
    await showTool(ctx, 'toolShown');
    assert.deepEqual(sets, [['toolFlames', true]]);
    assert.equal(renders.length, 1);
  });
});

test('controlsGroup opens a group and waits for its tool; animaterControls is the Animater group', async () => {
  const { controlsGroup, animaterControls } = await import('../../scripts/tours/tour-kit.mjs');
  const on = new Set(['[data-control="lighting"]', '[data-control="animater"]']);
  await withGlobals({ document: { querySelector: (s) => (on.has(s) ? {} : null), querySelectorAll: () => [] } }, async () => {
    const { hand, did } = fakeHand();
    hand.click = async (sel) => { did.push(['click', sel]); if (sel === '[data-control="lighting"]') on.add('[data-tool="animaterFlames"]'); };
    await controlsGroup(hand, 'lighting', 'animaterFlames');
    assert.deepEqual(did.filter(([n]) => n === 'click').map(([, s]) => s), ['[data-control="lighting"]']);
    // Already open: no click.
    await controlsGroup(hand, 'lighting', 'animaterFlames');
    assert.equal(did.filter(([n]) => n === 'click').length, 1);
    // A tool that never comes: two tries, then on.
    await animaterControls(hand, 'animaterWeather');
    assert.deepEqual(did.filter(([n]) => n === 'click').map(([, s]) => s).slice(1), ['[data-control="animater"]', '[data-control="animater"]']);
  });
});

test('inSheet opens a sheet, looks inside, and shuts it unsaved, only while the run is current', async () => {
  const { inSheet, shut } = await import('../../scripts/tours/tour-kit.mjs');
  const sheetOf = () => { const s = { id: 'WallConfig-w', rendered: false, closes: 0, async render() { s.rendered = true; }, async close() { s.rendered = false; s.closes++; } }; return s; };
  const document = { querySelector: (sel) => (sel.startsWith('[id="WallConfig-w"]') ? { closest: () => null } : null), querySelectorAll: () => [] };
  await withGlobals({ document }, async () => {
    const { hand } = fakeHand();
    const tracked = [];
    const ctx = { track: (a) => tracked.push(a) };
    const sheet = sheetOf();
    let seen = null;
    await inSheet(hand, ctx, { sheet }, { tab: 'animation' }, async (root) => { seen = root; });
    assert.equal(seen, '[id="WallConfig-w"]');
    assert.deepEqual(tracked, [sheet]);
    assert.equal(sheet.rendered, false, 'closed after the look');
    // Interrupted mid-look: still closed, and the interruption comes out.
    await assert.rejects(inSheet(hand, ctx, { sheet }, {}, async () => { throw new Stopped(); }), Stopped);
    assert.equal(sheet.rendered, false);
    // A later step has begun: its sheet is left open.
    await inSheet(hand, ctx, { sheet }, { mine: () => false }, async () => {});
    assert.equal(sheet.rendered, true, 'left for the step now running');
    await shut(sheet);
    assert.equal(sheet.rendered, false);
    const closes = sheet.closes;
    await shut(sheet);
    assert.equal(sheet.closes, closes, 'a closed sheet is not closed again');
  });
});

test('dark sets the practice scene darkness through its update', async () => {
  const { dark } = await import('../../scripts/tours/tour-kit.mjs');
  const w = fakeWorld();
  try {
    await dark(w.ctx, 0.75);
    assert.equal(w.scene.environment.darknessLevel, 0.75);
    assert.equal(await dark({}, 0.5), undefined, 'no scene: nothing, and nothing thrown');
  } finally { w.restore(); }
});

// A page holding a region's sheet (its Animater tab and panel button) and, once that button is pressed, the floated
// region panel with a Close button that closes it.
function panelPage() {
  const page = { sheet: false, panel: false, closeClicks: 0 };
  const close = { click() { page.closeClicks++; page.panel = false; }, closest: () => null };
  const ROOT = '[id="RegionConfig-r"]';
  page.document = {
    querySelector: (sel) => {
      if (sel === '.an-region-panel .an-rp-close[aria-label="Close"]') return page.panel ? close : null;
      if (sel.startsWith('.an-region-panel')) return page.panel ? { closest: () => null } : null;
      if (sel.startsWith(ROOT)) return page.sheet ? { closest: () => null } : null;
      return null;
    },
    querySelectorAll: () => [],
  };
  page.sheet_ = { id: 'RegionConfig-r', rendered: false, async render() { page.sheet = true; page.sheet_.rendered = true; }, async close() { page.sheet = false; page.sheet_.rendered = false; } };
  page.region = { sheet: page.sheet_ };
  return page;
}

test("regionPanel tracks a closer that clicks the panel's Close button", async () => {
  const { regionPanel } = await import('../../scripts/tours/tour-kit.mjs');
  const page = panelPage();
  await withGlobals({ document: page.document }, async () => {
    const { hand, did } = fakeHand();
    hand.click = async (sel) => { did.push(['click', sel]); if (sel === '[id="RegionConfig-r"] [data-animater-open-panel]') page.panel = true; };
    const tracked = [];
    const ctx = { track: (a) => { tracked.push(a); return a; } };
    const el = await regionPanel(hand, ctx, page.region);
    assert.ok(el, 'the panel');
    assert.ok(did.some(([n, sel]) => n === 'click' && sel === '[id="RegionConfig-r"] nav [data-tab="animater"]'), 'on the Animater tab');
    assert.equal(page.sheet_.rendered, false, 'the sheet makes way for the panel');
    assert.ok(tracked.includes(page.sheet_), 'the sheet is tracked');
    const closer = tracked.find((t) => t !== page.sheet_);
    assert.equal(typeof closer?.close, 'function');
    await closer.close();
    assert.equal(page.closeClicks, 1, 'closed by its own Close button');
    assert.equal(page.panel, false);
    // Closing again does nothing (no panel, no button).
    await closer.close();
    assert.equal(page.closeClicks, 1);
    // Opened again in the same play: the same closer serves, none is added.
    const closers = () => tracked.filter((t) => t !== page.sheet_).length;
    await regionPanel(hand, ctx, page.region);
    assert.equal(closers(), 1, 'tracked once per play');
    // Another play gets its own.
    const other = [];
    await regionPanel(hand, { track: (a) => { other.push(a); return a; } }, page.region);
    assert.equal(other.filter((t) => t !== page.sheet_).length, 1);
    // A region with no sheet: null, nothing thrown.
    assert.equal(await regionPanel(hand, ctx, {}), null);
  });
});

test("panelOn looks inside the region's panel, then closes it by its Close button only while the run is current", async () => {
  const { panelOn } = await import('../../scripts/tours/tour-kit.mjs');
  const page = panelPage();
  await withGlobals({ document: page.document, canvas: undefined }, async () => {
    const { hand } = fakeHand();
    hand.click = async (sel) => { if (sel === '[id="RegionConfig-r"] [data-animater-open-panel]') page.panel = true; };
    const ctx = { track: (a) => a };
    let looked = 0;
    await panelOn(hand, ctx, page.region, {}, async () => { looked++; assert.equal(page.panel, true, 'open while it looks'); });
    assert.equal(looked, 1);
    assert.equal(page.panel, false, 'closed after the look');
    assert.equal(page.closeClicks, 1, 'by its Close button');
    // Cut short (Next, Back, Stop): still closed.
    await assert.rejects(panelOn(hand, ctx, page.region, {}, async () => { throw new Error('stopped'); }), /stopped/);
    assert.equal(page.panel, false);
    // A stale run (a later step began) leaves the panel to the step that opened it now.
    await assert.rejects(panelOn(hand, ctx, page.region, { mine: () => false }, async () => { throw new Error('stopped'); }), /stopped/);
    assert.equal(page.panel, true, 'left open');
    page.panel = false;
    // No region: no look, nothing thrown.
    await panelOn(hand, ctx, null, {}, async () => { looked++; });
    assert.equal(looked, 1);
  });
});

test('panelSeg clicks the button with that data-value; panelSwitch, panelChoose and openSection find theirs by label', async () => {
  const { panelSeg, panelSwitch, panelChoose, openSection } = await import('../../scripts/tours/tour-kit.mjs');
  const on = new Set([
    '.an-region-panel .an-rp-seg[aria-label="Current"] button[data-value="swift"]',
    '.an-region-panel .an-rp-seg[aria-label="Current"] button[data-value=""]',
    '.an-region-panel button[role="switch"][aria-label="Reflections"]',
    '.an-region-panel select[aria-label="How deep the water is"]',
    '.an-region-panel [data-section="water"] .an-rp-title',
    '.an-region-panel [data-section="air"]', '.an-region-panel [data-section="air"] .an-rp-title',
    '.an-region-panel [data-section="water"][data-open="true"]', '.an-region-panel [data-section="water"]',
  ]);
  await withGlobals({ document: { querySelector: (s) => (on.has(s) ? { closest: () => null } : null), querySelectorAll: () => [] } }, async () => {
    const { hand, did } = fakeHand();
    assert.equal(await panelSeg(hand, 'Current', 'swift'), true);
    assert.equal(await panelSeg(hand, 'Current', ''), true, 'the default, by its empty value');
    assert.equal(await panelSwitch(hand, 'Reflections'), true);
    assert.equal(await panelChoose(hand, 'How deep the water is', 'deep'), true);
    const clicks = did.filter(([n]) => n === 'click').map(([, s]) => s);
    assert.deepEqual(clicks, [
      '.an-region-panel .an-rp-seg[aria-label="Current"] button[data-value="swift"]',
      '.an-region-panel .an-rp-seg[aria-label="Current"] button[data-value=""]',
      '.an-region-panel button[role="switch"][aria-label="Reflections"]',
    ]);
    assert.ok(did.some(([n, s, v]) => n === 'choose' && s === '.an-region-panel select[aria-label="How deep the water is"]' && v === 'deep'));
    // A section already open is not folded; a shut one is opened.
    await openSection(hand, 'water');
    await openSection(hand, 'air');
    assert.deepEqual(did.filter(([n]) => n === 'click').map(([, s]) => s).slice(3), ['.an-region-panel [data-section="air"] .an-rp-title']);
    // Anything not on screen: false, and no click (a click on a missing element would end the step).
    const before = did.length;
    assert.equal(await panelSeg(hand, 'Kind of water', 'sea'), false);
    assert.equal(await panelSwitch(hand, 'Thin ice'), false);
    assert.equal(await panelChoose(hand, 'Nope', 'x'), false);
    assert.equal(await openSection(hand, 'drips'), false);
    assert.ok(!did.slice(before).some(([n]) => n === 'click' || n === 'choose'));
  });
});

// panelPage with the panel's Cave section (shut until its title is pressed) and, inside it once open, the controls
// `inside` (selectors after PANEL), each with a size on screen; `more` lists controls that show only after the section's
// More line is unfolded.
function markingPage({ inside = [], more = [] } = {}) {
  const page = panelPage(), base = page.document.querySelector;
  page.open = false; page.unfolded = false;
  const P = '.an-region-panel', SEC = `${P} [data-section="cavern"]`;
  const box = { getBoundingClientRect: () => ({ left: 100, top: 200, width: 40, height: 20 }), closest: () => null, parentElement: null, scrollIntoView() {} };
  page.document.querySelector = (sel) => {
    if (!page.panel) return base(sel);
    if (sel === SEC || sel === `${SEC} .an-rp-title`) return box;
    if (sel === `${SEC}[data-open="true"]`) return page.open ? box : null;
    if (sel === `${SEC} .an-rp-more[data-more="cavern"][aria-expanded="false"]`) return page.open && !page.unfolded ? box : null;
    if (page.open && inside.some((s) => sel === `${P} ${s}`)) return box;
    if (page.open && page.unfolded && more.some((s) => sel === `${P} ${s}`)) return box;
    // Nothing else of the panel is there (its Close button is, as panelPage has it).
    if (sel.startsWith(P) && sel !== P && !sel.includes('an-rp-close')) return null;
    return base(sel);
  };
  return page;
}
const markingHand = (page) => {
  const h = fakeHand(), click = h.hand.click;
  h.hand.click = async (sel) => {
    if (sel === '[id="RegionConfig-r"] [data-animater-open-panel]') page.panel = true;
    if (sel === '.an-region-panel [data-section="cavern"] .an-rp-title') page.open = true;
    if (/\.an-rp-more\[data-more="cavern"\]/.test(sel)) page.unfolded = true;
    return click(sel);
  };
  return h;
};

test('showMarking opens the region panel and its section, points at the control without clicking it, then closes the panel', async () => {
  const { showMarking } = await import('../../scripts/tours/tour-kit.mjs');
  const page = markingPage({ inside: ['.an-rp-seg[aria-label="What\'s here"] button[data-value="mist"]'] });
  await withGlobals({ document: page.document, canvas: undefined }, async () => {
    const { hand, did } = markingHand(page);
    await showMarking(hand, { track: (a) => a }, page.region, { section: 'cavern', control: ['.an-rp-seg[aria-label="Nope"]', '.an-rp-seg[aria-label="What\'s here"] button[data-value="mist"]'] });
    const clicks = did.filter(([n]) => n === 'click').map(([, s]) => s);
    assert.ok(clicks.includes('.an-region-panel [data-section="cavern"] .an-rp-title'), 'the section opened');
    assert.ok(!clicks.some((s) => /data-value="mist"/.test(s)), 'the control itself is never clicked');
    assert.equal(did.filter(([n]) => n === 'press').length, 1, 'the hand presses on it once');
    assert.deepEqual(did.find(([n]) => n === 'moveTo')?.[1], { x: 120, y: 210 }, 'on the control');
    assert.ok(did.some(([n, ms]) => n === 'pause' && ms === 900), 'a moment to read it');
    assert.equal(page.panel, false, 'the panel closed');
    assert.equal(page.closeClicks, 1, 'by its Close button');
  });
});

test("showMarking unfolds the section's More line when the control is under it", async () => {
  const { showMarking } = await import('../../scripts/tours/tour-kit.mjs');
  const page = markingPage({ more: ['select[aria-label="Cavern"]'] });
  await withGlobals({ document: page.document, canvas: undefined }, async () => {
    const { hand, did } = markingHand(page);
    await showMarking(hand, { track: (a) => a }, page.region, { section: 'cavern', control: 'select[aria-label="Cavern"]', more: 'cavern' });
    assert.equal(page.unfolded, true);
    assert.equal(did.filter(([n]) => n === 'press').length, 1);
    assert.equal(page.panel, false);
  });
});

test('showMarking with a missing section or control makes no press, throws nothing and still closes the panel', async () => {
  const { showMarking } = await import('../../scripts/tours/tour-kit.mjs');
  for (const opts of [{ section: 'cavern', control: '.an-rp-seg[aria-label="Gone"]' }, { section: 'water', control: '.an-rp-seg[aria-label="Gone"]' }, { section: 'cavern', control: 'select[aria-label="Cavern"]', more: 'cavern' }]) {
    const page = markingPage();
    await withGlobals({ document: page.document, canvas: undefined }, async () => {
      const { hand, did } = markingHand(page);
      await showMarking(hand, { track: (a) => a }, page.region, opts);
      assert.deepEqual(did.filter(([n]) => n === 'press' || n === 'moveTo'), [], `no press (${opts.section})`);
      assert.equal(page.panel, false, 'closed');
    });
  }
  // No region: nothing opened, nothing thrown.
  const page = markingPage();
  await withGlobals({ document: page.document, canvas: undefined }, async () => {
    const { hand, did } = markingHand(page);
    await showMarking(hand, {}, null, { section: 'cavern', control: 'x' });
    assert.deepEqual(did.filter(([n]) => n === 'click' || n === 'press'), []);
  });
});

test("showField opens a document's sheet on its tab, points at the field without touching it, and closes it unsaved; a missing field gets no press", async () => {
  const { showField } = await import('../../scripts/tours/tour-kit.mjs');
  for (const present of [true, false]) {
    const sheet = { id: 'TileConfig-t', rendered: false, async render() { sheet.rendered = true; }, async close() { sheet.rendered = false; } };
    const ROOT = '[id="TileConfig-t"]', FIELD = 'select[name="flags.animater.sunlight"]';
    const box = { getBoundingClientRect: () => ({ left: 10, top: 20, width: 40, height: 20 }), closest: () => null, parentElement: null, scrollIntoView() {} };
    const document = { querySelector: (s) => (sheet.rendered && (s === ROOT || s === `${ROOT} [data-tab="overhead"]` || (present && s === `${ROOT} ${FIELD}`)) ? box : null), querySelectorAll: () => [] };
    await withGlobals({ document }, async () => {
      const { hand, did } = fakeHand();
      const tracked = [];
      await showField(hand, { track: (a) => tracked.push(a) }, { sheet }, { tab: 'overhead', control: FIELD });
      assert.ok(did.some(([n, s]) => n === 'click' && s === `${ROOT} nav [data-tab="overhead"]`), 'on its tab');
      assert.equal(did.filter(([n]) => n === 'press').length, present ? 1 : 0, present ? 'pointed once' : 'no press');
      assert.ok(!did.some(([n, s]) => (n === 'click' || n === 'choose') && s === `${ROOT} ${FIELD}`), 'the field untouched');
      assert.ok(tracked.includes(sheet), 'handed to the runner');
      assert.equal(sheet.rendered, false, 'closed');
    });
  }
});

test('ground interpolates any numeric key', async () => {
  const { ground } = await import('../../scripts/tours/tour-kit.mjs');
  const { hand } = fakeHand();
  const clocks = [];
  const ctx = { clock: (s) => clocks.push(s) };
  await ground(hand, ctx, { ice: 0, wet: 1 }, { ice: 1 }, 400, 4);
  assert.deepEqual(clocks.map((c) => c.ground), [
    { ice: 0.25, wet: 0.75, snow: 0 }, { ice: 0.5, wet: 0.5, snow: 0 }, { ice: 0.75, wet: 0.25, snow: 0 }, { ice: 1, wet: 0, snow: 0 },
  ], "wet and snow are always given, so the game clock's never shows through");
});

test('lookAt pans to a practice scene point beside the settings window, and only on the practice scene', async () => {
  const { lookAt } = await import('../../scripts/tours/tour-kit.mjs');
  const pans = [];
  const scene = { id: 'practice' };
  const canvas = { scene, stage: { scale: { x: 0.5 } }, async animatePan(t) { pans.push(t); } };
  const settings = { getBoundingClientRect: () => ({ left: 1000 }) };
  await withGlobals({ canvas, innerWidth: 1600, document: { querySelector: (s) => (s === '.animater-settings' ? settings : null), querySelectorAll: () => [] } }, async () => {
    // The open map is 0 to 1000 on screen: its middle (500) is 300px left of the screen's, 600 scene px at half zoom.
    const target = await lookAt({ scene }, { x: 2600, y: 900 });
    assert.deepEqual(target, { x: 3200, y: 900, duration: 600 });
    assert.deepEqual(pans, [target]);
    // A zoom of its own: the offset is worked out at that zoom, and the pan zooms there.
    assert.deepEqual(await lookAt({ scene }, { x: 1500, y: 900 }, { scale: 0.25 }), { x: 2700, y: 900, scale: 0.25, duration: 600 });
    pans.pop();
    // The GM's own scene on screen: the camera stays.
    canvas.scene = { id: 'real' };
    assert.equal(await lookAt({ scene }, { x: 1, y: 1 }), null);
    assert.equal(pans.length, 1);
  });
});

test('paced shows a pace setting at its quick end, then its slow end, then puts it back', async () => {
  const { paced } = await import('../../scripts/tours/tour-kit.mjs');
  const values = { iceHoursLeast: 24 };
  const sets = [], clocks = [];
  const ctx = { set: async (k, v) => { sets.push([k, v]); values[k] = v; }, clock: (s) => clocks.push(s) };
  await withGlobals({ game: { settings: { get: (ns, k) => values[k] } }, document: { querySelector: () => null, querySelectorAll: () => [] } }, async () => {
    const { hand } = fakeHand();
    await paced(hand, ctx, 'iceHoursLeast', [1, 240], { ice: 0 }, { ice: 1 }, { ice: 0.1 });
  });
  assert.deepEqual(sets.map(([, v]) => v), [1, 240, 24]);
  assert.deepEqual(clocks[0].ground, { wet: 0, snow: 0, ice: 0 }, 'each run starts from the same ground');
  assert.ok(clocks.some((c) => c.ground.ice === 1), 'done at the quick end');
  assert.ok(clocks.at(-1).ground.ice <= 0.1, 'barely begun at the slow end');
});

test('freshField begins a new turn, closes a panel a cut step left open, then makes each piece, going on past one that fails', async () => {
  const { freshField } = await import('../../scripts/tours/tour-kit.mjs');
  const order = [];
  const kit = {
    begin: (ctx) => order.push(['begin', ctx.id]),
    safe: async (what, fn) => { try { return await fn(); } catch { order.push(['skipped', what]); return undefined; } },
  };
  const close = { click: () => order.push(['close']) };
  await withGlobals({ document: { querySelector: (s) => (s === '.an-region-panel .an-rp-close[aria-label="Close"]' ? close : null) } }, async () => {
    await freshField(kit, { id: 'play' }, [
      ['the pond', (ctx) => order.push(['make', 'pond', ctx.id])],
      ['the rock', () => { throw new Error('no scene'); }],
      ['the ship', () => order.push(['make', 'ship'])],
    ]);
  });
  assert.deepEqual(order, [['begin', 'play'], ['close'], ['make', 'pond', 'play'], ['skipped', 'the rock'], ['make', 'ship']]);
});

test("mapSpan skips what covers the map on the right (the sidebar, a floated panel) before it measures", async () => {
  const { mapSpan, fieldBeside } = await import('../../scripts/tours/tour-kit.mjs');
  const scene = { id: 'p', grid: { size: 100 }, tokens: [{ x: 1000, y: 800 }, { x: 1500, y: 800 }] };
  // The map shows from x 300 to x 1280; the sidebar covers the rest on the right.
  const document = { elementFromPoint: (x) => ({ id: x >= 300 && x < 1280 ? 'board' : 'sidebar' }) };
  await withGlobals({ innerWidth: 1600, innerHeight: 900, document, canvas: { scene: { id: 'p' }, stage: { scale: { x: 1 } }, animatePan: async () => {} } }, async () => {
    assert.deepEqual(mapSpan(1600), { start: 304, end: 1280 });
    const t = await fieldBeside({ scene }, 1600, { ms: 0 });
    // Their centre (1300) lands in the middle of 304..1280 (792), on the map.
    assert.ok(Math.abs((1300 - t.x) * t.scale + 800 - 792) < 1e-6);
  });
});

test("mapSpan measures the widest open run and skips a row a fading window leaves only a sliver of", async () => {
  const { mapSpan } = await import('../../scripts/tours/tour-kit.mjs');
  // Middle row: a window still fading out covers 200..1380, the map shows 1380..1550 beside it. Other rows: the map
  // shows 300..1550 (the sidebar from 1550).
  const document = { elementFromPoint: (x, y) => ({ id: x >= 300 && x < 1550 && !(y === 450 && x >= 200 && x < 1380) ? 'board' : 'cover' }) };
  await withGlobals({ innerWidth: 1600, innerHeight: 900, document }, async () => {
    assert.deepEqual(mapSpan(1600), { start: 304, end: 1552 });
  });
  // Every row a sliver: nothing measured, the whole width counts.
  await withGlobals({ innerWidth: 1600, innerHeight: 900, document: { elementFromPoint: (x) => ({ id: x >= 1400 && x < 1550 ? 'board' : 'cover' }) } }, async () => {
    assert.deepEqual(mapSpan(1600), { start: 0, end: 1600 });
  });
});

// ---- batch 5: the map tools' gestures, squares, keys and the brush bar
test('spot counts squares from the scene rectangle and onPractice checks the scene on screen', async () => {
  const { spot, onPractice } = await import('../../scripts/tours/tour-kit.mjs');
  const scene = { id: 'practice' };
  await withGlobals({ canvas: { ready: true, scene, dimensions: { sceneRect: { x: 300, y: 200, width: 3000, height: 1800 } } } }, async () => {
    assert.deepEqual(spot(0, 0), { x: 350, y: 250 });
    assert.deepEqual(spot(4, 3), { x: 750, y: 550 });
    assert.equal(onPractice({ scene }), true);
    assert.equal(onPractice({ scene: { id: 'other' } }), false);
    assert.equal(onPractice({}), false);
  });
  await withGlobals({ canvas: { ready: false, scene } }, async () => { assert.equal(onPractice({ scene }), false); });
});

test('gesture dispatches down, moves and up on the canvas view at the points given', async () => {
  const { gesture } = await import('../../scripts/tours/tour-kit.mjs');
  const { events, over } = mapWorld();
  await withGlobals(over, async () => {
    const { hand, did } = fakeHand();
    await gesture(hand, [{ x: 100, y: 100 }, { x: 500, y: 300 }, { x: 500, y: 500 }], { shiftKey: true });
    const onView = events.filter(([where]) => where === 'view');
    assert.equal(onView.length, events.length, 'everything goes to the view');
    const types = onView.map(([, t]) => t);
    assert.equal(types.filter((t) => t === 'pointerdown').length, 1);
    assert.equal(types.at(-1), 'pointerup');
    assert.equal(types.filter((t) => t === 'pointermove').length, 1 + 16, 'a hover first, then 8 per leg');
    const down = onView.find(([, t]) => t === 'pointerdown')[2];
    assert.deepEqual([down.clientX, down.clientY, down.button, down.shiftKey], [60, 70, 0, true]);
    const up = onView.at(-1)[2];
    assert.deepEqual([up.clientX, up.clientY], [260, 270]);
    assert.ok(did.some(([n]) => n === 'moveTo'), 'the hand goes there');
  });
});

test('gesture with one point is a click, and a stop mid-drag still lets go on the view', async () => {
  const { gesture } = await import('../../scripts/tours/tour-kit.mjs');
  const { events, over } = mapWorld();
  await withGlobals(over, async () => {
    const { hand } = fakeHand();
    await gesture(hand, [{ x: 100, y: 100 }]);
    assert.deepEqual(events.filter(([, t]) => t !== 'pointermove').map(([w, t]) => [w, t]), [['view', 'pointerdown'], ['view', 'pointerup']]);
    events.length = 0;
    let n = 0;
    hand.pause = async () => { if (++n === 3) throw new Stopped(); };
    await assert.rejects(gesture(hand, [{ x: 100, y: 100 }, { x: 500, y: 300 }]), Stopped);
    assert.deepEqual(events.at(-1).slice(0, 2), ['view', 'pointerup']);
  });
  // No canvas: nothing happens.
  await withGlobals({ canvas: undefined }, async () => { const { hand, did } = fakeHand(); await gesture(hand, [{ x: 1, y: 1 }]); assert.equal(did.length, 0); });
});

test('keyTo sends a keydown to window and wheelAt a wheel on the view', async () => {
  const { keyTo, wheelAt } = await import('../../scripts/tours/tour-kit.mjs');
  const { events, over } = mapWorld();
  await withGlobals(over, async () => {
    keyTo('Enter');
    assert.deepEqual(events[0].slice(0, 2), ['window', 'keydown']);
    assert.equal(events[0][2].key, 'Enter');
    assert.throws(() => keyTo('Escape'), /Stop/, "Escape is the tour engine's Stop");
    const { hand } = fakeHand();
    await wheelAt(hand, { x: 100, y: 100 }, -100);
    const wheel = events.find(([, t]) => t === 'wheel');
    assert.deepEqual([wheel[0], wheel[2].deltaY, wheel[2].clientX], ['view', -100, 60]);
  });
});

test('showTools turns on only hidden tools and redraws the controls once', async () => {
  const { showTools } = await import('../../scripts/tours/tour-kit.mjs');
  const values = { mapMaking: false, toolDecorate: false, toolWeather: true };
  const renders = [], sets = [];
  const ctx = { set: async (k, v) => { sets.push([k, v]); values[k] = v; } };
  const game = { settings: { get: (ns, k) => values[k], set: () => { throw new Error('a tour never writes a setting'); } } };
  const ui = { controls: { render: async (options) => { renders.push(options); } } };
  await withGlobals({ game, ui, document: { querySelector: () => null, querySelectorAll: () => [] } }, async () => {
    await showTools(ctx, ['mapMaking', 'toolDecorate', 'toolWeather']);
    assert.deepEqual(sets, [['mapMaking', true], ['toolDecorate', true]]);
    assert.deepEqual(renders, [{ reset: true }]);
    await showTools(ctx, ['mapMaking', 'toolDecorate']);
    assert.equal(renders.length, 1, 'nothing hidden: no redraw');
  });
});

test('openBrushBar hands a closer to ctx.track before the press, once per play, and presses only when the bar is not there', async () => {
  const { openBrushBar } = await import('../../scripts/tours/tour-kit.mjs');
  const clicks = [];
  let barOn = false;
  const el = (sel) => ({ click() { clicks.push(sel); if (sel === '#an-decor-brush .an-db-close') barOn = false; }, scrollIntoView() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 4, height: 4 }) });
  const document = { querySelector: (s) => (s === '#an-decor-brush' || s.startsWith('#an-decor-brush ') ? (barOn ? el(s) : null) : el(s)), querySelectorAll: () => [] };
  const tracked = [];
  const ctx = { track: (x) => { tracked.push(x); return x; } };
  await withGlobals({ document }, async () => {
    const { hand, did } = fakeHand();
    hand.click = async (sel) => { did.push(['click', sel]); if (sel === '[data-tool="animaterDecorate"]') { assert.equal(tracked.length, 1, 'tracked before the press'); barOn = true; } };
    assert.equal(await openBrushBar(hand, ctx), '#an-decor-brush');
    assert.ok(did.some(([n, s]) => n === 'click' && s === '[data-tool="animaterDecorate"]'));
    // Open already: not pressed again (a second press puts the brush away), not tracked again.
    assert.equal(await openBrushBar(hand, ctx), '#an-decor-brush');
    assert.equal(did.filter(([n, s]) => n === 'click' && s === '[data-tool="animaterDecorate"]').length, 1);
    assert.equal(tracked.length, 1);
    // Stop: the closer presses the bar's own close button (which puts the brush away).
    tracked[0].close();
    assert.deepEqual(clicks, ['#an-decor-brush .an-db-close']);
    assert.equal(barOn, false);
    tracked[0].close();
    assert.equal(clicks.length, 1, 'nothing to close: nothing pressed');
  });
});
test('dialogOpen finds a rendered dialog by its window title, tracks it and gives its root selector', async () => {
  const { dialogOpen } = await import('../../scripts/tours/tour-kit.mjs');
  const other = { id: 'x', rendered: true, options: { window: { title: 'Something else' } } };
  const shut = { id: 'old', rendered: false, options: { window: { title: 'Build a map (Animater)' } } };
  const app = { id: 'dialog-7', rendered: true, options: { window: { title: 'Build a map (Animater)' } } };
  const instances = new Map([['x', other], ['old', shut]]);
  await withGlobals({ foundry: { applications: { instances } } }, async () => {
    const { hand, did } = fakeHand();
    const tracked = [];
    const ctx = { track: (a) => { tracked.push(a); return a; } };
    assert.equal(await dialogOpen(hand, ctx, 'Build a map (Animater)', 3), null, 'a closed one is not it');
    assert.equal(did.filter(([n]) => n === 'pause').length, 3);
    assert.deepEqual(tracked, []);
    // It comes while the hand waits.
    hand.pause = async () => { instances.set('dialog-7', app); };
    assert.equal(await dialogOpen(hand, ctx, 'Build a map (Animater)', 3), '[id="dialog-7"]');
    assert.deepEqual(tracked, [app]);
  });
});

// ---- batch 5 Task 4: a hand-less gesture (a closer's cancel), and the breakables room and props
test('gesture without a hand still dispatches its press on the view (a closer cancelling an aim)', async () => {
  const { gesture } = await import('../../scripts/tours/tour-kit.mjs');
  const { events, over } = mapWorld();
  await withGlobals(over, async () => {
    await gesture(null, [{ x: 100, y: 100 }], { button: 2 });
    const down = events.find(([, t]) => t === 'pointerdown');
    assert.deepEqual([down[0], down[2].button, down[2].buttons], ['view', 2, 2]);
    assert.equal(events.at(-1)[1], 'pointerup');
  });
});

test('gesture calls its press off when onlyIf says no once the hand is there, and says whether it pressed', async () => {
  const { gesture } = await import('../../scripts/tours/tour-kit.mjs');
  const { events, over } = mapWorld();
  await withGlobals(over, async () => {
    const { hand, did } = fakeHand();
    let ok = true;
    hand.moveTo = async (...a) => { did.push(['moveTo', ...a]); ok = false; };
    assert.equal(await gesture(hand, [{ x: 100, y: 100 }], { onlyIf: () => ok }), false);
    assert.equal(events.length, 0, 'nothing dispatched');
    assert.equal(await gesture(hand, [{ x: 100, y: 100 }], { onlyIf: () => true }), true);
    assert.ok(events.some(([, t]) => t === 'pointerdown'));
  });
});

test('practiceRoom makes its walls once per key, with the door, the glass window and the breakable wall on square corners', async () => {
  const { practiceRoom, practiceProp, PRACTICE_ROOM } = await import('../../scripts/tours/tour-kit.mjs');
  const w = fakeWorld();
  try {
    w.scene.tiles = [];
    const make = w.scene.createEmbeddedDocuments;
    w.scene.createEmbeddedDocuments = async (type, data) => { const docs = await make.call(w.scene, type, data); if (type === 'Tile') w.scene.tiles.push(...docs); return docs; };
    globalThis.canvas.dimensions = { sceneRect: { x: 300, y: 200, width: 3000, height: 1800 }, size: 100 };
    const a = await practiceRoom(w.ctx), b = await practiceRoom(w.ctx);
    for (const key of ['room-n', 'room-e', 'room-s', 'room-w', 'door', 'window']) assert.equal(a[key], b[key], `${key} made once`);
    const count = (tag) => w.scene.walls.filter((d) => d.flags.animater.tourPiece === tag).length;
    assert.deepEqual(['room-n', 'room-e', 'room-s', 'room-w', 'door', 'window'].map(count), [1, 2, 2, 1, 1, 1]);
    assert.equal(a.door.door, 1);
    assert.equal(a.door.flags.animater.breakWall.material, 'wood');
    assert.deepEqual(a.window.flags.animater.breakWall, { window: 'yes', windowMaterial: 'glass' });
    assert.deepEqual(a['room-w'].flags.animater.breakWall, { wall: 'yes', wallMaterial: 'wood' });
    // A closed painted building with its roof: painted timber walls, a painted wooden door and glass window, a roof in
    // the scene's roofs (once, however often the stage runs) and the Suppress Weather region the smoke counts as indoors.
    assert.ok(w.scene.walls.every((d) => d.flags.animater.material === 'timber'), 'every wall painted');
    assert.equal(typeof a.door.flags.animater.door, 'string', 'a painted door');
    assert.equal(a.window.flags.animater.window, 'glassWindow');
    assert.deepEqual([a.window.light, a.window.sight], [0, 0], 'light and sight through the glass');
    assert.deepEqual(w.scene.flags.animater.roofs.map((r) => r.id), ['tour-room'], 'one roof after two stages');
    const roofRegion = w.scene.regions.find((r) => r.flags?.animater?.tourPiece === 'room-roof');
    assert.equal(roofRegion?.behaviors?.[0]?.type, 'suppressWeather');
    assert.equal(w.scene.regions.filter((r) => r.flags?.animater?.tourPiece === 'room-roof').length, 1);
    const { left, top, right } = PRACTICE_ROOM;
    assert.deepEqual(a['room-n'].c, [300 + left * 100, 200 + top * 100, 300 + right * 100, 200 + top * 100]);
    for (const d of w.scene.walls) for (const v of d.c) assert.equal(v % 100, 0, 'on the square edges');
    // Clear of Aria (square 7, 6) and Brute (square 12, 6) by two squares.
    assert.ok(left - 13 >= 2, 'two squares clear of Brute');
    const p1 = await practiceProp(w.ctx, 'statue', [left + 6, top + 4], { material: 'stone', style: 'topple' }, [1, 2], { src: 'icons/svg/statue.svg' });
    const p2 = await practiceProp(w.ctx, 'statue', [left + 6, top + 4], { material: 'stone', style: 'topple' }, [1, 2]);
    assert.equal(p1, p2, 'a prop made once by its key');
    assert.deepEqual([p1.x, p1.y, p1.width, p1.height, p1.texture.src], [300 + (left + 6) * 100, 200 + (top + 4) * 100, 100, 200, 'icons/svg/statue.svg']);
    assert.deepEqual(p1.flags.animater.prop, { material: 'stone', style: 'topple' });
  } finally { w.restore(); }
});

// A small element tree: a settings row (folded by its switch or not) holding a grouped extra inside a closed <details>.
function settingsTree({ folded = true, size = 20 } = {}) {
  const node = (tag, cls = [], parent = null) => {
    const set = new Set(cls);
    const n = { tagName: tag, open: false, parentElement: parent, classList: { contains: (c) => set.has(c), remove: (c) => set.delete(c), has: (c) => set.has(c) }, scrolled: null };
    return n;
  };
  const win = node('DIV', ['animater-settings']);
  const row = node('DIV', folded ? ['an-set-row', 'an-set-folded'] : ['an-set-row'], win);
  const extras = node('DIV', ['an-set-extras'], row);
  const details = node('DETAILS', ['an-set-fold'], extras);
  const input = node('INPUT', [], details);
  // It shows only once its group is open and its row unfolded.
  input.getBoundingClientRect = () => (details.open && !row.classList.has('an-set-folded') ? { left: 900, top: 400, width: size, height: size } : { left: 0, top: 0, width: 0, height: 0 });
  input.closest = (sel) => (sel === '.an-set-extras' ? extras : null);
  input.scrollIntoView = (o) => { input.scrolled = o; };
  return { win, row, details, input };
}

test('reveal opens the group an extra sits in, unfolds its row and scrolls it to the middle', async () => {
  const { reveal } = await import('../../scripts/tours/tour-kit.mjs');
  const t = settingsTree();
  assert.equal(reveal(t.input), t.input);
  assert.equal(t.details.open, true, 'its <details> opened');
  assert.equal(t.row.classList.has('an-set-folded'), false, 'its row unfolded');
  assert.equal(t.input.scrolled?.block, 'center');
  assert.equal(reveal(null), null);
});

test('point reveals a hidden control before the hand goes there, and never presses where nothing shows', async () => {
  const { point } = await import('../../scripts/tours/tour-kit.mjs');
  const t = settingsTree();
  const { hand, did } = fakeHand();
  await withGlobals({ document: { querySelector: (s) => (s === '#x' ? t.input : null) } }, async () => {
    assert.equal(await point(hand, '#x'), t.input);
  });
  const moves = did.filter(([n]) => n === 'moveTo');
  assert.equal(moves.length, 1);
  assert.deepEqual(moves[0][1], { x: 910, y: 410 }, 'the hand went to the control itself, not the corner of the screen');
  // Something that shows nowhere even revealed (zero size): no press, and the hand parks on the step's subject instead
  // (nowhere with no subject).
  const { parkAt } = await import('../../scripts/tours/tour-kit.mjs');
  const gone = settingsTree();
  gone.input.getBoundingClientRect = () => ({ left: 0, top: 0, width: 0, height: 0 });
  const h2 = fakeHand();
  parkAt(null);
  await withGlobals({ document: { querySelector: () => gone.input } }, async () => {
    assert.equal(await point(h2.hand, '#x'), null);
  });
  assert.deepEqual(h2.did.filter(([n]) => n === 'moveTo' || n === 'press'), []);
  const h3 = fakeHand();
  parkAt({ x: 420, y: 450 });
  await withGlobals({ document: { querySelector: () => gone.input } }, async () => {
    assert.equal(await point(h3.hand, '#x'), null);
  });
  assert.deepEqual(h3.did.filter(([n]) => n === 'moveTo' || n === 'press').map(([n, p]) => [n, p]), [['moveTo', { x: 420, y: 450 }]], 'parked on the subject, never pressed');
  parkAt(null);
});

test('an option step brings its row into view before the demo', async () => {
  const tab = (await import('../../scripts/ui/settings-window.mjs')).SETTINGS_TABS.find((t) => t.rows.some((r) => r.extras?.length));
  const raw = tab.rows.find((r) => r.extras?.length), key = rowKey(raw), row = { id: key };
  const asked = [], scrolled = [];
  const el = { scrollIntoView: (o) => scrolled.push(o), closest: () => null, parentElement: null };
  const step = optionStep(tab.id, key, null, async () => { asked.push(scrolled.length); }, { explainOnly: true });
  const { hand } = fakeHand();
  await withGlobals({ document: { querySelector: (s) => { asked.push(s); return String(s).includes(`[data-row="${row.id}"]`) ? el : null; } }, innerWidth: 1600, innerHeight: 900 }, async () => {
    await step.show(hand, { openSettings: async () => null });
  });
  assert.ok(asked.some((s) => typeof s === 'string' && s.includes(`[data-row="${row.id}"]`)), 'the row looked up');
  assert.equal(asked.at(-1), 1, 'scrolled into view before the demo ran');
});

test('live tells a running play from a stopped one by whether its context still answers', () => {
  assert.equal(live({ hold: () => {} }), true, 'running');
  assert.equal(live({ hold: () => { throw new Stopped(); } }), false, 'stopped: ctx calls throw');
  assert.equal(live({}), true, 'a context without hold (a test) counts as running');
});
