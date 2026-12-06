import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chapterById } from '../../scripts/tours/chapters.mjs';
import { MAP_PAINTING_STEPS } from '../../scripts/tours/chapter-map-painting.mjs';
import { rememberedChoices, restoreChoices, setBrushCave, setBrushProp } from '../../scripts/ui/decor-brush-bar.mjs';
import { fakeWorld, runTwice } from '../helpers/tour-world.mjs';
import { fakeHand, fakeCanvas, assertCaptions, assertNoForbidden, withGlobals } from '../helpers/tour-chapter-checks.mjs';

const BAR = '#an-decor-brush';
const TOOL = '[data-tool="animaterDecorate"]';
const CLOSE = `${BAR} .an-db-close`;
// What writes outside the practice scene (Global Constraints, "Never press").
const NEVER = /data-edges="model"|data-own-add|data-own-art|savePrefab|dropPrefab|placePrefab|data-build-map|Read the whole map/;

// The fake world with what this chapter touches: a drawn canvas showing the practice scene (its view records the
// pointer events), the Animater controls with the Map painting button, and the bar it opens (every selector inside the
// bar or the Select tab's floating actions answers while the bar is open; its close button puts it away). A GM with
// their own pictures and prefabs: their user flags are spied on, as are the file picker and localStorage.
function paintWorld({ values = {} } = {}) {
  const w = fakeWorld({ values: { mapMaking: false, toolDecorate: false, ...values } });
  const canvas = Object.assign(globalThis.canvas, fakeCanvas(), { scene: w.scene, level: { id: 'level1' } });
  const deleted = [];
  w.scene.tiles = [];
  w.scene.deleteEmbeddedDocuments = async (type, ids) => {
    deleted.push([type, ids]);
    const key = { Region: 'regions', Wall: 'walls', Tile: 'tiles' }[type];
    if (key) w.scene[key] = w.scene[key].filter((d) => !ids.includes(d.id));
    return ids;
  };
  const flagWrites = [], picker = [], stored = [], renders = [], keys = [];
  w.game.user.flags = { animater: { prefabs: [{ name: 'Inn', items: [] }], ownArt: [{ what: 'wall', url: 'mine.webp' }] } };
  w.game.user.getFlag = (scope, key) => w.game.user.flags[scope]?.[key];
  w.game.user.setFlag = async (...args) => { flagWrites.push(args); };
  w.game.user.unsetFlag = async (...args) => { flagWrites.push(args); };
  class FilePicker { constructor(...a) { picker.push(['new', ...a]); } static upload(...a) { picker.push(['upload', ...a]); } browse() { picker.push(['browse']); } }
  globalThis.foundry.applications.apps = { FilePicker };
  let barOn = false;
  const clicks = [];
  const inBar = (sel) => sel.startsWith(BAR) || sel.startsWith('#an-map-float');
  const element = (sel) => ({
    click() { clicks.push(sel); if (sel === CLOSE) barOn = false; if (sel === TOOL) barOn = !barOn; },
    scrollIntoView() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 10, height: 10 }), closest: () => null, dataset: {},
  });
  globalThis.document.querySelector = (sel) => {
    if (inBar(sel)) return barOn ? element(sel) : null;
    return element(sel);
  };
  const { hand, did } = fakeHand();
  // The engine's hand clicks the element it finds (a missing one ends the step).
  hand.click = async (sel) => { did.push(['click', sel]); const el = globalThis.document.querySelector(sel); if (!el) throw new Error(`no ${sel}`); el.click(); };
  hand.tick = async (sel) => { did.push(['tick', sel]); globalThis.document.querySelector(sel)?.click(); };
  const extra = {
    ui: { controls: { render: async (o) => { renders.push(o); } }, notifications: { info() {}, warn() {} } },
    localStorage: { setItem: (...a) => { stored.push(a); }, getItem: () => null },
    window: { dispatchEvent: (e) => { keys.push(e); return true; } },
  };
  const saved = Object.fromEntries(Object.keys(extra).map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
  for (const [k, v] of Object.entries(extra)) Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
  const restore = () => {
    for (const k of Object.keys(extra)) { if (saved[k]) Object.defineProperty(globalThis, k, saved[k]); else delete globalThis[k]; }
    w.restore();
  };
  return { ...w, canvas, deleted, flagWrites, picker, stored, renders, keys, clicks, hand, did, bar: () => barOn, restore };
}
const events = (w, type) => w.canvas.app.view.dispatched.filter((e) => e.type === type);

test('map painting claims toolDecorate and panel.mapPainting and is show then setup', () => {
  const chapter = chapterById('map-painting');
  assert.equal(chapter.steps, MAP_PAINTING_STEPS);
  assert.deepEqual([...chapter.claims.tools], ['toolDecorate']);
  assert.deepEqual([...chapter.claims.surfaces], ['panel.mapPainting']);
  const kinds = MAP_PAINTING_STEPS.map((s) => s.kind);
  assert.equal(kinds[0], 'show');
  assert.ok(kinds.slice(1).every((k) => k === 'setup'), 'no option step: the chapter claims no row');
  assert.equal(MAP_PAINTING_STEPS.length, 10);
  for (const s of MAP_PAINTING_STEPS) assert.equal(typeof s.show, 'function');
  assert.ok(Object.isFrozen(MAP_PAINTING_STEPS) && MAP_PAINTING_STEPS.every(Object.isFrozen));
  assertCaptions(MAP_PAINTING_STEPS);
});

test('its steps run twice on a fake hand, ctx and canvas, writing only through ctx', async () => {
  const w = paintWorld();
  try {
    await runTwice(MAP_PAINTING_STEPS, w.hand, w.ctx);
    assert.deepEqual(w.world, [], 'no real document is written');
    assert.deepEqual(w.flagWrites, [], "the GM's user flags (prefabs, own pictures) are never written");
    assert.deepEqual(w.picker, [], 'no file picker');
    assert.deepEqual(w.stored, [], 'nothing in localStorage');
    assert.ok(w.sets.some(([k, v]) => k === 'mapMaking' && v === true), 'map making turned on through ctx.set');
    assert.ok(w.sets.some(([k, v]) => k === 'toolDecorate' && v === true), 'the hidden button shown through ctx.set');
    assert.ok(w.renders.length >= 1, 'the controls drawn again for it');
    assert.ok(events(w, 'pointerdown').length > 10, 'strokes on the map');
    assert.ok(w.keys.some((e) => e.key === 'Enter'), 'Enter lays a path');
    assert.ok(!w.keys.some((e) => e.key === 'Escape'), 'Escape is never sent (it is Stop)');
    assert.ok(events(w, 'wheel').length >= 2, 'the wheel over the raised ground');
    // The raised ground is the Heights step's alone: the last step's clean field took it away again.
    assert.equal(w.scene.regions.filter((r) => r.flags?.animater?.tourPiece === 'heights').length, 0, 'no raised ground left after Heights');
    // Every tab of the bar was used, and the bar was closed again.
    const clicks = w.did.filter(([n]) => n === 'click').map(([, s]) => s);
    for (const tab of ['select', 'floors', 'paths', 'walls', 'decor', 'heights']) assert.ok(clicks.includes(`${BAR} [data-tab="${tab}"]`), tab);
    for (const sel of [`${BAR} [data-wall-mode="house"]`, `${BAR} [data-path="road"]`, `${BAR} [data-kind="oak"]`, '#an-map-float [data-select-act="flip"]', `${BAR} [data-furnish="kitchen"]`, `${BAR} [data-cross-kind="bridge"]`]) assert.ok(clicks.includes(sel), sel);
    for (const sel of [`${BAR} [data-undo]`, `${BAR} [data-redo]`]) assert.ok(clicks.some((s) => s.startsWith(sel)), sel);
    assert.equal(w.did.filter(([n, s]) => n === 'tick' && s === `${BAR} [data-scene-tick="walls"]`).length % 2, 0, 'the cliff walls ticked back as they were');
    assert.equal(w.bar(), false, 'the bar is put away');
    assertNoForbidden(w.did);
  } finally { w.restore(); }
});

test('it never presses a control that writes outside the scene', async () => {
  const w = paintWorld();
  try {
    await runTwice(MAP_PAINTING_STEPS, w.hand, w.ctx);
    for (const [name, sel] of w.did) {
      if (!['click', 'tick', 'choose'].includes(name) || typeof sel !== 'string') continue;
      assert.doesNotMatch(sel, NEVER, `${name} on ${sel}`);
    }
    assert.ok(!w.clicks.some((s) => NEVER.test(s)), 'nor through a closer');
    // Pointed at instead.
    assert.ok(w.did.some(([n]) => n === 'press'));
  } finally { w.restore(); }
});

test('the brush bar is handed to ctx.track and its close button puts it away', async () => {
  const w = paintWorld();
  try {
    // Stop while the brush is armed: the show is cut in the middle of its strokes.
    let n = 0;
    w.hand.pause = async () => { if (w.bar() && ++n === 6) throw new Error('stopped'); };
    await assert.rejects(MAP_PAINTING_STEPS[0].show(w.hand, w.ctx), /stopped/);
    // The cut stroke was let go on the view, and the step put its bar away by its close button.
    assert.equal(w.canvas.app.view.dispatched.at(-1).type, 'pointerup');
    assert.ok(w.clicks.includes(CLOSE), "the bar's own close button, which puts the brush away");
    assert.equal(w.bar(), false);
    // A bar still open when the runner stops (the step's own put-away skipped as stale): its closer puts it away.
    const closers = w.tracked.filter((t) => typeof t?.close === 'function');
    assert.equal(closers.length, 1, 'a closer is with the runner');
    globalThis.document.querySelector(TOOL).click();
    assert.equal(w.bar(), true);
    const before = w.clicks.length;
    for (const c of closers) await c.close();
    assert.deepEqual(w.clicks.slice(before), [CLOSE]);
    assert.equal(w.bar(), false);
  } finally { w.restore(); }
});

test("the bar's remembered choices are put back when the tour stops, after the bar is closed", async () => {
  const w = paintWorld();
  const before = rememberedChoices();
  try {
    await MAP_PAINTING_STEPS[1].show(w.hand, w.ctx);
    // The demo changes what the bar remembers (a step would click these in the real bar).
    setBrushCave('crystals');
    setBrushProp('oak', 'break', 'burnt');
    assert.notDeepEqual(rememberedChoices(), before, 'the demo changed the choices');
    // Stop: the closer closes the bar (which saves again) and then puts the choices back.
    globalThis.document.querySelector(TOOL).click();
    assert.equal(w.bar(), true);
    for (const c of w.tracked.filter((t) => typeof t?.close === 'function')) await c.close();
    assert.equal(w.bar(), false);
    assert.deepEqual(rememberedChoices(), before);
  } finally { restoreChoices(before); w.restore(); }
});

test('the closer is handed over before the button is pressed', async () => {
  const w = paintWorld();
  try {
    const press = w.hand.click;
    w.hand.click = async (sel) => { if (sel === TOOL) assert.ok(w.tracked.some((t) => typeof t?.close === 'function'), 'tracked first'); return press(sel); };
    await MAP_PAINTING_STEPS[1].show(w.hand, w.ctx);
    assert.equal(w.tracked.filter((t) => typeof t?.close === 'function').length, 1);
    await MAP_PAINTING_STEPS[2].show(w.hand, w.ctx);
    assert.equal(w.tracked.filter((t) => typeof t?.close === 'function').length, 1, 'once per play');
  } finally { w.restore(); }
});

test('off the practice scene nothing touches the map, the brush or a scene', async () => {
  const w = paintWorld();
  try {
    w.canvas.scene = { id: 'the-gms-own', update: async () => { throw new Error('the GM\'s scene is never written'); } };
    for (const s of MAP_PAINTING_STEPS) {
      const from = w.did.length;
      await s.show(w.hand, w.ctx);
      assert.ok(w.did.slice(from).some(([n, ms]) => n === 'pause' && ms >= 2000), 'the caption still gets its moment');
    }
    assert.equal(w.canvas.app.view.dispatched.length, 0, 'no gesture');
    assert.ok(!w.did.some(([n, s]) => n === 'click' && s === TOOL), 'the brush is never taken out');
    assert.equal(w.keys.length, 0, 'no key');
    assert.deepEqual(w.made, []);
    assert.deepEqual(w.deleted, []);
  } finally { w.restore(); }
});

test('each step starts from a clean field: what the brush laid before goes, and the raised ground, the tour wall stays', async () => {
  const w = paintWorld();
  try {
    await w.scene.createEmbeddedDocuments('Wall', [{ c: [0, 0, 100, 0], flags: { animater: { material: 'brick' } } }, { c: [0, 0, 0, 100], flags: { animater: { tourWall: true } } }]);
    await w.scene.createEmbeddedDocuments('Region', [{ name: 'Road', flags: { animater: { path: { kind: 'road' } } } }, { name: 'Raised 30 ft', flags: { animater: { height: 30, tourPiece: 'heights' } } }]);
    w.scene.flags = { animater: { roofs: [{ id: 'r1' }] } };
    await MAP_PAINTING_STEPS[1].show(w.hand, w.ctx);
    assert.deepEqual(w.scene.walls.map((d) => d.flags.animater.tourWall ?? false), [true], 'the painted wall went, the tour wall stayed');
    assert.deepEqual(w.scene.regions.map((r) => r.name), [], 'the road and the raised ground from before went');
    assert.deepEqual(w.scene.flags.animater.roofs, [], 'the painted roofs went');
    // The heights step makes the raised ground again, at 10 ft, once however often it is shown.
    await MAP_PAINTING_STEPS[8].show(w.hand, w.ctx);
    await MAP_PAINTING_STEPS[8].show(w.hand, w.ctx);
    const raised = w.scene.regions.filter((r) => r.flags.animater.tourPiece === 'heights');
    assert.equal(raised.length, 1);
    assert.equal(raised[0].flags.animater.height, 10);
  } finally { w.restore(); }
});

test('a GM who turned map making off or hid the button gets both back through the layer only', async () => {
  const w = paintWorld({ values: { mapMaking: false, toolDecorate: false } });
  try {
    await MAP_PAINTING_STEPS[0].show(w.hand, w.ctx);
    assert.deepEqual(w.sets.filter(([k]) => ['mapMaking', 'toolDecorate'].includes(k)), [['mapMaking', true], ['toolDecorate', true]]);
    assert.equal(w.renders.length, 1, 'the controls drawn again once');
  } finally { w.restore(); }
  const shown = paintWorld({ values: { mapMaking: true, toolDecorate: true } });
  try {
    await MAP_PAINTING_STEPS[0].show(shown.hand, shown.ctx);
    assert.equal(shown.sets.filter(([k]) => ['mapMaking', 'toolDecorate'].includes(k)).length, 0, 'already on: nothing set');
  } finally { shown.restore(); }
});

// ---- the attributes the chapter finds the bar's controls by (ui/decor-brush-bar.mjs)
const fakeDom = () => {
  const make = (tag) => ({
    tagName: tag.toUpperCase(), className: '', textContent: '', children: [], attrs: {}, listeners: {}, style: {}, dataset: {}, value: '', type: '', hidden: false, disabled: false, checked: false, title: '', innerHTML: '',
    append(...k) { for (const c of k) if (c && typeof c === 'object') { this.children.push(c); c.parent = this; } }, replaceChildren(...k) { this.children = []; this.append(...k); },
    setAttribute(k, v) { this.attrs[k] = String(v); }, addEventListener(t, fn) { (this.listeners[t] ??= []).push(fn); }, remove() {},
    getContext: () => ({ drawImage() {} }), querySelector: () => null, contains: () => false, classList: { contains: () => false },
  });
  return { createElement: make, getElementById: () => null, body: make('body'), activeElement: null };
};
const walk = function* (n) { yield n; for (const c of n.children ?? []) yield* walk(c); };
const all = (root, pred) => [...walk(root)].filter(pred);

test('the bar carries the data- attributes the chapter finds its controls by', async () => {
  await withGlobals({ document: fakeDom(), Event: class { constructor(t) { this.type = t; } } }, async () => {
    const { openBrushBar } = await import('../../scripts/ui/decor-brush-bar.mjs');
    const bar = openBrushBar({});
    const root = bar.element;
    const data = (key) => all(root, (n) => n.dataset?.[key] !== undefined);
    assert.equal(data('undo').length, 1);
    assert.equal(data('redo').length, 1);
    bar.setTab('decor');
    const tab = (k) => all(bar.element, (n) => n.dataset?.[k] !== undefined);
    assert.equal(tab('place').length, 1, 'the Place drop-down');
    assert.deepEqual(tab('turn').map((n) => n.dataset.turn).sort(), ['left', 'random', 'right']);
    assert.ok(tab('slider').some((n) => n.dataset.slider === 'size'), 'a slider by its key');
    assert.ok(tab('more').length === 1, 'More');
    bar.setTab('paths');
    assert.ok(all(bar.element, (n) => n.dataset?.tick === 'pathSmooth').length === 1, 'a tick by its key');
    bar.setTab('floors');
    assert.ok(all(bar.element, (n) => n.dataset?.choice === 'Texture').length === 1, 'a choice by its label');
    bar.close();
  });
});

// ---- strokes framed in the open map above the bar (seen live: the cottage aimed at rows 1 to 4 never came)
test('strokeView frames a stroke only when a square is outside the open map, centred in the band above the bar', async () => {
  const { strokeView } = await import('../../scripts/tours/chapter-map-painting.mjs');
  const span = { start: 400, end: 1500 }, band = { top: 130, bottom: 540 };
  // Inside the band and the span: no move.
  assert.equal(strokeView({ scene: { x0: 1000, y0: 500, x1: 1400, y1: 800 }, screen: { x0: 600, y0: 200, x1: 900, y1: 400 }, span, band, scale: 0.7, h: 900 }), null);
  // Under the bar: framed, at the zoom it has when the box fits, lowered so its middle lands mid-band.
  const v = strokeView({ scene: { x0: 1000, y0: 500, x1: 1400, y1: 800 }, screen: { x0: 600, y0: 500, x1: 900, y1: 700 }, span, band, scale: 0.7, h: 900 });
  assert.equal(v.scale, 0.7);
  assert.equal(v.x, 1200);
  // Screen y of the box middle = 450 + (650 - v.y) * scale = the band's middle (335).
  assert.ok(Math.abs(450 + (650 - v.y) * v.scale - 335) < 1e-6);
  // A box too big for the band: zoomed out to fit, never under 0.3.
  const big = strokeView({ scene: { x0: 0, y0: 0, x1: 2000, y1: 800 }, screen: null, span, band, scale: 0.7, h: 900 });
  assert.ok(big.scale < 0.7 && big.scale >= 0.3);
  assert.ok((800 + 200) * big.scale <= band.bottom - band.top);
  assert.equal(strokeView({ scene: { x0: 0, y0: 0, x1: 99999, y1: 99999 }, span, band }).scale, 0.3);
  assert.equal(strokeView({ scene: null, span, band }), null);
});

test('the show frames all it paints, and every stroke lands inside the open map it framed', async () => {
  const w = paintWorld();
  const pans = [];
  w.canvas.animatePan = async (t) => { pans.push(t); };
  try {
    await MAP_PAINTING_STEPS[0].show(w.hand, w.ctx);
    // The step's opening look, past the stage's own frame: centred on the cottage, road, oaks and tokens together.
    assert.ok(pans.length >= 2, 'the step frames what it paints');
    const house = events(w, 'pointerdown')[0];
    assert.ok(house, 'the cottage stroke went out');
    // The cottage now starts below the top row the old one was aimed at (rows 1 to 4, under the top bars).
    assert.ok(house.clientY >= 200 + 2 * 100, 'the cottage is aimed at rows 2 to 5');
  } finally { w.restore(); }
});
