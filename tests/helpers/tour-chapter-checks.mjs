// What every tour chapter's test checks the same way: a hand that records, the hints a caption must not repeat, the
// option steps a chapter owes for the rows it claims, and a way to set globals for one test.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { SETTINGS_TABS } from '../../scripts/ui/settings-window.mjs';

// A hand that records what it was asked to do and never touches a page.
export function fakeHand() {
  const did = [];
  const rec = (name) => async (...args) => { did.push([name, ...args]); return null; };
  return { did, hand: { check() {}, place() {}, setDown() {}, pause: rec('pause'), moveTo: rec('moveTo'), press: rec('press'), click: rec('click'), drag: rec('drag'), find: rec('find'), choose: rec('choose'), tick: rec('tick'), type: rec('type'), scrubLabel: rec('scrubLabel') } };
}

// Every hint registered in main.mjs, cut to its first 30 characters: double-quoted, single-quoted (hoverExplain) and
// skyPair's fourth argument.
const MAIN = readFileSync(new URL('../../scripts/main.mjs', import.meta.url), 'utf8');
const unescape = (s) => s.replace(/\\(.)/g, '$1');
export const HINTS = [
  ...MAIN.matchAll(/hint:\s*"((?:[^"\\]|\\.)+)"/g),
  ...MAIN.matchAll(/hint:\s*'((?:[^'\\]|\\.)+)'/g),
  ...MAIN.matchAll(/skyPair\("\w+", "\w+", "[^"]*", "((?:[^"\\]|\\.)+)"/g),
].map((m) => unescape(m[1]).slice(0, 30).toLowerCase());

const rowKey = (row) => row.world ?? row.local ?? row.menu ?? row.id;
// The option steps a chapter claiming these rows must hold, in SETTINGS_TABS order: each row, then its extras.
export function expectedOptions(rowKeys) {
  const wanted = new Set(rowKeys);
  return SETTINGS_TABS.flatMap((tab) => tab.rows.filter((row) => wanted.has(rowKey(row)))
    .flatMap((row) => [[rowKey(row), undefined], ...(row.extras ?? []).map((extra) => [rowKey(row), extra])]));
}

// An option step has no say; a show or setup say is one or two sentences and repeats no hint.
export function assertCaptions(steps) {
  assert.ok(HINTS.length > 100, 'the hints were read');
  for (const step of steps) {
    if (step.kind === 'option') { assert.equal(step.say, undefined, `${step.row}${step.field ? `.${step.field}` : ''} takes its caption from the registration`); continue; }
    assert.ok(step.say, 'a show or setup step says something');
    const plain = step.say.replace(/<[^>]+>/g, '');
    assert.ok((plain.match(/[.!?](\s|$)/g) ?? []).length <= 2, `one or two sentences: ${plain}`);
    for (const hint of HINTS) assert.ok(!plain.toLowerCase().includes(hint), `"${plain}" repeats a hint`);
  }
}

// Globals set for one run of fn, then put back (or deleted when there was none).
export async function withGlobals(over, fn) {
  const saved = Object.fromEntries(Object.keys(over).map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
  for (const [k, v] of Object.entries(over)) Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
  try { return await fn(); } finally {
    for (const k of Object.keys(over)) { if (saved[k]) Object.defineProperty(globalThis, k, saved[k]); else delete globalThis[k]; }
  }
}

// Controls a step must never click (their effect leaves this screen or can't be undone inside the tour): point at them
// instead. Fragments of the selector a click, tick or choose was given.
export const FORBIDDEN = Object.freeze([
  '[data-action="play"]', // catalog Play animation, the studio's Play at table
  'catalog-state-reset', 'catalog-state-restore', // confirm and download
  '[data-action="export"]', // download
  'recipe-menu-share', 'recipe-menu-macro', 'studio-share', 'flags-copy', 'state-copy-flags', // the real clipboard
  'flash-play-all',
  '[data-act="present"]', '[data-q="show"]', // cutscenes shown to everyone
  'studio-tether-canvas', // api.play broadcasts
  'media-import', 'media-source-add', // FilePicker
  'fx-preset-delete', 'player-block',
]);
// No click, tick or choose record whose selector holds a forbidden fragment.
export function assertNoForbidden(did) {
  for (const [name, selector] of did) {
    if (!['click', 'tick', 'choose'].includes(name) || typeof selector !== 'string') continue;
    for (const bad of FORBIDDEN) assert.ok(!selector.includes(bad), `${name} on ${selector} (forbidden: ${bad})`);
  }
}

// A drawn canvas for the map chapters' gestures: its view records what is dispatched on it, screen and scene
// coordinates are the same, and the scene rectangle is the practice scene's (30 x 18 squares past a 0.1 padding). The
// caller sets `scene`.
export function fakeCanvas() {
  return {
    ready: true, scene: undefined,
    app: { view: { dispatched: [], dispatchEvent(e) { this.dispatched.push(e); return true; } } },
    dimensions: { sceneRect: { x: 300, y: 200, width: 3000, height: 1800 } },
    clientCoordinatesFromCanvas: (p) => p,
    animatePan: async () => {},
  };
}

// A page root that has nothing on it.
const fakeRoot = { querySelector: () => null, querySelectorAll: () => [] };
// The Animater workspace object as the studio steps see it: drafts, dirty flags, a page and a render counter.
export function fakeWorkspace() {
  return { drafts: new Map(), dirty: new Set(), page: 'recipes', root: fakeRoot, render() { this.renders++; }, renders: 0, host: {}, stopEditorPreview() {} };
}

// Each step shown twice (as Replay would) with a recording hand, under the given game and document. `direct` holds every
// game.settings.set call, which a chapter must never make (writes go through ctx.set).
export async function runAll(steps, { game = {}, ctx = {}, document = undefined, doc = undefined } = {}) {
  const { hand, did } = fakeHand();
  const direct = [];
  const settings = game.settings ?? (game.settings = {});
  const had = Object.prototype.hasOwnProperty.call(settings, 'set'), was = settings.set;
  settings.set = async (...args) => { direct.push(args); return args.at(-1); };
  try {
    await withGlobals({ game, document: document ?? doc ?? fakeRoot }, async () => {
      for (const step of steps) for (let i = 0; i < 2; i++) await step.show?.(hand, ctx);
    });
  } finally { if (had) settings.set = was; else delete settings.set; }
  return { did, direct };
}

// The region panel on a fakeWorld page (for a step's panel moment, tour-kit showMarking): every region on the practice
// scene gets a sheet whose Animater tab's button opens the floated panel on that region, where any control answers
// (sections show shut, More lines folded), closed by its Close button. `hand` is wrapped to note which region's panel
// was open at each press. Returns { open, opened, pressedIn, closes }.
export function withRegionPanel(w, hand) {
  const PANEL = '.an-region-panel', CLOSE = `${PANEL} .an-rp-close[aria-label="Close"]`;
  const state = { open: null, opened: [], pressedIn: [], closes: 0 };
  const give = (d) => {
    if (d.sheet) return;
    const s = { id: `RegionConfig-${d.id}`, rendered: false, async render() { s.rendered = true; return s; }, async close() { s.rendered = false; } };
    d.sheet = s;
  };
  for (const r of w.scene.regions) give(r);
  const make = w.scene.createEmbeddedDocuments;
  w.scene.createEmbeddedDocuments = async (type, data) => {
    const docs = await make.call(w.scene, type, data);
    if (type === 'Region') docs.forEach(give);
    return docs;
  };
  const element = (sel) => ({ click() { if (sel === CLOSE) { state.open = null; state.closes++; } }, scrollIntoView() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 10, height: 10 }), closest: () => null, dataset: {} });
  const page = globalThis.document.querySelector;
  globalThis.document.querySelector = (sel) => {
    if (w.scene.regions.some((r) => r.sheet?.rendered && sel.startsWith(`[id="${r.sheet.id}"]`))) return element(sel);
    if (state.open && sel.startsWith(PANEL) && !sel.includes('[data-open="true"]') && !sel.includes('[aria-expanded="false"]')) return element(sel);
    return page(sel);
  };
  const click = hand.click, press = hand.press;
  hand.click = async (sel, ...rest) => {
    const r = w.scene.regions.find((x) => x.sheet?.rendered && sel === `[id="${x.sheet.id}"] [data-animater-open-panel]`);
    if (r) { r.sheet.rendered = false; state.open = r; state.opened.push(r); }
    return click(sel, ...rest);
  };
  hand.press = async (...a) => { if (state.open) state.pressedIn.push(state.open); return press(...a); };
  return state;
}

// Whether `open()` held at each press of the hand (the window a step points into showing then), in order.
export function pressesWhile(hand, open) {
  const seen = [];
  const press = hand.press;
  hand.press = async (...a) => { seen.push(!!open()); return press(...a); };
  return seen;
}
