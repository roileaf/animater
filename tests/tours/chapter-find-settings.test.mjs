import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chapterById } from '../../scripts/tours/chapters.mjs';
import { FIND_SETTINGS_STEPS } from '../../scripts/tours/chapter-find-settings.mjs';
import { settingsModel, settingsWindowHTML } from '../../scripts/ui/settings-window.mjs';
import { fakeHand, assertCaptions, withGlobals } from '../helpers/tour-chapter-checks.mjs';

test('S4 claims nothing and is show then setup', () => {
  const chapter = chapterById('find-settings');
  assert.equal(chapter.steps, FIND_SETTINGS_STEPS);
  assert.deepEqual({ ...chapter.claims }, {});
  assert.equal(FIND_SETTINGS_STEPS.filter((s) => s.kind === 'option').length, 0, 'no option steps');
  assert.equal(FIND_SETTINGS_STEPS[0].kind, 'show');
  assert.ok(FIND_SETTINGS_STEPS.slice(1).every((s) => s.kind === 'setup'));
  for (const step of FIND_SETTINGS_STEPS) assert.equal(typeof step.show, 'function');
  assert.ok(Object.isFrozen(FIND_SETTINGS_STEPS) && FIND_SETTINGS_STEPS.every(Object.isFrozen));
});

// A world for S4: the settings window on screen, with a search input that records its value and the events it gets.
// `query` is a search already typed into a window the GM had open.
function world({ query = '', missing = () => false } = {}) {
  const direct = [], sets = [], opened = [];
  const values = new Map([['groundMarks', true]]);
  const search = {
    value: query, events: [],
    dispatchEvent(e) { this.events.push([e.type, this.value]); return true; },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 10, height: 10 }),
  };
  const element = (sel) => {
    if (missing(sel)) return null;
    if (/\[data-settings-search\]/.test(sel)) return search;
    return { disabled: false, getBoundingClientRect: () => ({ left: 0, top: 0, width: 10, height: 10 }) };
  };
  const over = {
    game: {
      user: { id: 'gm1', isGM: true },
      settings: { get: (ns, key) => values.get(key) ?? true, set: async (...args) => { direct.push(args); } },
      modules: { get: () => ({ api: {} }) },
      keybindings: { actions: new Map() },
    },
    document: { querySelector: element, querySelectorAll: () => [], dispatchEvent: () => true },
    foundry: { applications: { instances: new Map() } },
    canvas: { clientCoordinatesFromCanvas: (p) => p },
    Hooks: { callAll() {} },
    Event: class { constructor(type, opts = {}) { this.type = type; this.bubbles = !!opts.bubbles; } },
  };
  const ctx = {
    scene: { tokens: [], regions: [], flags: {} },
    set: async (key, value) => { sets.push([key, value]); values.set(key, value); return value; },
    clock: () => {},
    doc: async () => null,
    openSettings: async (tab) => { opened.push(tab); return { setPosition() {} }; },
    track: (a) => a,
    borrow: () => {},
  };
  // hand.type types as the tour engine's does: the value cleared, then a letter at a time with an input event each.
  const { hand, did } = fakeHand();
  const type = hand.type;
  hand.type = async (sel, words) => {
    await type(sel, words);
    if (/\[data-settings-search\]/.test(sel)) {
      search.value = '';
      for (const ch of words) { search.value += ch; search.events.push(['input', search.value]); }
    }
  };
  return { over, ctx, hand, did, direct, sets, opened, search };
}

const clicks = (did, re) => did.filter(([n, sel]) => n === 'click' && re.test(sel));

test('its steps run with no direct writes and never click a reset', async () => {
  const w = world();
  await withGlobals(w.over, async () => {
    for (const step of FIND_SETTINGS_STEPS) await step.show(w.hand, w.ctx);
    for (const step of FIND_SETTINGS_STEPS) await step.show(w.hand, w.ctx);
  });
  assert.equal(w.direct.length, 0, 'no step calls game.settings.set itself');
  assert.equal(clicks(w.did, /data-reset-all|data-reset-tab|data-action="tours"/).length, 0, 'Reset and Tours are only pointed at');
  assert.ok(w.did.some(([n, sel]) => n === 'type' && /\[data-settings-search\]/.test(sel)), 'the search is typed into');
  for (const tab of ['combat', 'weather', 'interface', 'blood']) assert.ok(clicks(w.did, new RegExp(`data-tab-button="${tab}"`)).length, `${tab} topic picked`);
  assert.ok(clicks(w.did, /data-preview="killCam"/).length, 'the kill cam preview is played');
  assert.deepEqual(w.sets.filter(([k]) => k === 'groundMarks').map(([, v]) => v).slice(0, 2), [false, true], 'the row folds and unfolds');
  assert.ok(w.did.filter(([n]) => n === 'press').length >= 5, 'the switches, the extra, the resets and Tours are pointed at');
});

test('every step that searches leaves the search empty', async () => {
  for (const step of FIND_SETTINGS_STEPS) {
    const w = world({ query: 'left by the GM' });
    await withGlobals(w.over, () => step.show(w.hand, w.ctx));
    if (!w.did.some(([n]) => n === 'type')) continue;
    assert.equal(w.search.value, '', `"${step.say}" leaves the search empty`);
    assert.deepEqual(w.search.events.at(-1), ['input', ''], 'and the window heard the clearing');
    assert.deepEqual(w.search.events[0], ['input', ''], 'the search is cleared before typing');
  }
});

test('a search interrupted mid-step (Next, Back or Stop) is still cleared', async () => {
  class Interrupted extends Error {}
  for (const step of FIND_SETTINGS_STEPS) {
    const w = world();
    const probe = world();
    await withGlobals(probe.over, () => step.show(probe.hand, probe.ctx));
    if (!probe.did.some(([n]) => n === 'type')) continue;
    // Cut at the first pause once the words are typed (Next, Back or Stop while the matches show).
    w.hand.pause = async () => { if (w.did.some(([n]) => n === 'type')) throw new Interrupted(); };
    await withGlobals(w.over, () => assert.rejects(step.show(w.hand, w.ctx), Interrupted));
    assert.equal(w.search.value, '');
    assert.deepEqual(w.search.events.at(-1), ['input', '']);
  }
});

test('the fold demo puts the switch back when interrupted', async () => {
  class Interrupted extends Error {}
  const w = world();
  const step = FIND_SETTINGS_STEPS.find((s) => /fold away/.test(s.say));
  w.hand.pause = async (ms) => { if (ms === 1500) throw new Interrupted(); };
  await withGlobals(w.over, () => assert.rejects(step.show(w.hand, w.ctx), Interrupted));
  assert.deepEqual(w.sets.at(-1), ['groundMarks', true]);
});

test('with the settings window gone, the steps end quietly', async () => {
  const w = world({ missing: (sel) => /\.animater-settings/.test(sel) });
  await withGlobals(w.over, async () => {
    for (const step of FIND_SETTINGS_STEPS) await step.show(w.hand, w.ctx);
  });
  assert.equal(clicks(w.did, /\.animater-settings/).length, 0, 'nothing clicked in a window that is not there');
  assert.equal(w.did.filter(([n]) => n === 'type').length, 0, 'nothing typed');
  assert.equal(w.direct.length, 0);
});

test("the settings window's search has its data hook", () => {
  const reg = (key, scope, type, extra = {}) => [`animater.${key}`, { key, namespace: 'animater', scope, type, name: key, hint: `${key} hint`, ...extra }];
  const registry = new Map([reg('groundMarks', 'world', Boolean), reg('groundMarksLocal', 'client', Boolean)]);
  const html = settingsWindowHTML(settingsModel({ registry, get: () => true, menus: new Map(), systemId: 'pf2e', modules: [], isGM: true }));
  assert.match(html, /<input[^>]*class="an-set-search"[^>]*data-settings-search/);
});

test('captions', () => {
  assertCaptions(FIND_SETTINGS_STEPS);
});

// Seen live: "rain" seemed to find only the first topic, the Preview step pointed at the screen's corner with nothing
// played, and the fold demo showed nothing folding (the hand never pressed the switch).
test('a search points at each topic it found, the Preview is pressed with the window hidden, the fold follows a press', async () => {
  const w = world();
  const heads = [{ getBoundingClientRect: () => ({ left: 0, top: 0, width: 10, height: 10 }) }, { getBoundingClientRect: () => ({ left: 0, top: 40, width: 10, height: 10 }) }];
  w.over.document.querySelectorAll = (sel) => (/an-set-has-hits \.an-set-panel-head/.test(sel) ? heads : []);
  const settingsEl = { style: { visibility: '' }, contains: () => true };
  w.over.foundry.applications.instances.set('animater-settings', { rendered: true, hasFrame: true, element: settingsEl });
  const during = [];
  const click = w.hand.click;
  w.hand.click = async (sel) => { if (/data-preview/.test(sel)) during.push(settingsEl.style.visibility); return click(sel); };
  await withGlobals(w.over, async () => {
    await FIND_SETTINGS_STEPS[0].show(w.hand, w.ctx);
    await FIND_SETTINGS_STEPS.find((s) => /Preview button/.test(s.say)).show(w.hand, w.ctx);
    await FIND_SETTINGS_STEPS.find((s) => /fold away/.test(s.say)).show(w.hand, w.ctx);
  });
  const moves = w.did.filter(([n]) => n === 'moveTo').map(([, p]) => p);
  assert.ok(moves.some((p) => p.y === 45), "the second topic's heading pointed at");
  assert.deepEqual(during, [''], 'the press peeks the window back for itself');
  assert.equal(settingsEl.style.visibility, '', 'and the window is back after the preview');
  assert.ok(w.sets.filter(([k]) => k === 'groundMarks').length >= 2, 'the switch set off and on');
});
