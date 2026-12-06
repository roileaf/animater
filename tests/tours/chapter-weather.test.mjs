import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chapterById } from '../../scripts/tours/chapters.mjs';
import { WEATHER_STEPS } from '../../scripts/tours/chapter-weather.mjs';
import { SETTINGS_TABS } from '../../scripts/ui/settings-window.mjs';

const TAB = SETTINGS_TABS.find((t) => t.id === 'weather');
const rowKey = (row) => row.world ?? row.local ?? row.menu ?? row.id;
// The option steps the chapter must hold, in SETTINGS_TABS order: each row, then its extras.
const EXPECTED = TAB.rows.flatMap((row) => [[rowKey(row), undefined], ...(row.extras ?? []).map((extra) => [rowKey(row), extra])]);

test('the weather chapter claims and covers every Weather & seasons row and extra', () => {
  const chapter = chapterById('weather');
  assert.equal(chapter.steps, WEATHER_STEPS);
  assert.deepEqual([...chapter.claims.rows], TAB.rows.map(rowKey));
  const options = WEATHER_STEPS.filter((s) => s.kind === 'option');
  assert.deepEqual(options.map((s) => [s.row, s.field]), EXPECTED, 'one option step per row and extra, in the settings window order');
  // Show first, then set up, then every option.
  const kinds = WEATHER_STEPS.map((s) => s.kind);
  assert.equal(kinds[0], 'show');
  assert.ok(kinds.includes('setup'));
  assert.deepEqual(kinds.slice(kinds.indexOf('option')), options.map(() => 'option'), 'the options come last');
  for (const step of WEATHER_STEPS) assert.equal(typeof step.show, 'function');
});

// A hand that records what it was asked to do and never touches a page.
function fakeHand() {
  const did = [];
  const rec = (name) => async (...args) => { did.push([name, ...args]); return null; };
  return { did, hand: { check() {}, place() {}, setDown() {}, pause: rec('pause'), moveTo: rec('moveTo'), press: rec('press'), click: rec('click'), drag: rec('drag'), find: rec('find'), choose: rec('choose'), tick: rec('tick'), type: rec('type'), scrubLabel: rec('scrubLabel') } };
}

test('its steps run on a fake hand and ctx without throwing and only ever write through ctx.set', async () => {
  const direct = [];
  const values = new Map([['weatherFade', 10], ['cloudDarkness', 0.5], ['lightningFlashStrength', 1], ['weatherVolume', 100], ['wetMinutes', 5], ['dryHours', 3], ['thawHours', 34]]);
  const bursts = [];
  const savedGame = globalThis.game;
  globalThis.game = {
    user: { id: 'gm1', isGM: true },
    settings: { get: (ns, key) => values.get(key) ?? true, set: async (...args) => { direct.push(args); } },
    modules: { get: () => ({ api: { weatherBurst: (asked) => { bursts.push(asked); return asked; } } }) },
  };
  const made = [];
  const taken = [];
  const scene = {
    id: 'prac', regions: [], tiles: [], flags: {},
    createEmbeddedDocuments: async (type, data) => { const docs = data.map((d, i) => ({ id: `r${made.length + i}`, ...d })); made.push(...docs.map((d) => [type, d])); (type === 'Tile' ? scene.tiles : scene.regions).push(...docs); return docs; },
    deleteEmbeddedDocuments: async (type, ids) => { taken.push([type, ...ids]); scene.tiles = scene.tiles.filter((t) => !ids.includes(t.id)); return ids; },
    update: async () => scene,
  };
  const sets = [], clocks = [], opened = [];
  const ctx = {
    scene,
    set: async (key, value) => { sets.push([key, value]); values.set(key, value); return value; },
    clock: (v) => { clocks.push(v); },
    doc: async () => null,
    openSettings: async (tab) => { opened.push(tab); return { setPosition() {} }; },
  };
  try {
    const { hand, did } = fakeHand();
    for (const step of WEATHER_STEPS) await step.show(hand, ctx);
    // Back and Replay run a step again: the practice regions are made once.
    for (const step of WEATHER_STEPS) await step.show(hand, ctx);
    assert.equal(direct.length, 0, 'no step calls game.settings.set itself');
    for (const [row, field] of EXPECTED) assert.ok(sets.some(([key]) => key === (field ?? row)), `the ${field ?? row} step sets ${field ?? row} through ctx.set`);
    assert.ok(opened.length && opened.every((tab) => tab === 'weather'), 'option steps open the Weather & seasons tab');
    assert.ok(clocks.some((c) => c.weather?.id === 'rain'), 'rain is shown through the tour clock');
    assert.ok(clocks.some((c) => c.ground && c.ground.wet > 0.5), 'the ground gets wet through the tour clock');
    assert.ok(bursts.length && bursts.every((b) => b.here === true), 'a weather burst stays on this screen');
    assert.ok(did.some(([name]) => name === 'click'), 'the setup steps work the real interface');
    const regions = made.filter(([type]) => type === 'Region'), tiles = made.filter(([type]) => type === 'Tile');
    assert.equal(regions.length, 2, 'two practice regions, made once each');
    assert.equal(made.length, regions.length + tiles.length, 'only regions and tiles');
    // The oaks once (two tree tiles), and a roof tile for each run of Snow on roofs and trees, taken up by the next stage.
    const tagged = (tag) => tiles.filter(([, d]) => d.flags.animater.tourPiece === tag).map(([, d]) => d);
    assert.equal(tagged('oaks').length, 2, 'two oak tiles, made once');
    assert.ok(tagged('oaks').every((d) => d.flags.animater.sunlight === 'tree' && d.texture.src === 'icons/svg/oak.svg'));
    assert.equal(tagged('roof').length, 2, 'a roof tile per run of the snow-on-roofs step');
    assert.ok(tagged('roof').every((d) => d.flags.animater.sunlight === 'roof'));
    assert.ok(!scene.tiles.some((t) => t.flags.animater.tourPiece === 'roof'), 'no roof tile left after the steps after it');
  } finally {
    globalThis.game = savedGame;
  }
});

test("the region step closes the region panel with its Close button, not the Delete, hole or configuration one", async () => {
  // The panel's head holds four buttons that share the an-rp-close class (region-panel.mjs).
  const HEAD = [['an-rp-close an-rp-delete', 'Delete region'], ['an-rp-close an-rp-hole', 'Cut a hole'], ['an-rp-close an-rp-config', 'Region configuration'], ['an-rp-close', 'Close']];
  // Which of them a selector of the form `.an-region-panel .<class>[aria-label="..."]` picks: the first match, as querySelector would.
  const pick = (selector) => {
    const m = /^\.an-region-panel \.([\w-]+)(?:\[aria-label="([^"]+)"\])?$/.exec(selector);
    assert.ok(m, `a selector of the expected form: ${selector}`);
    return HEAD.find(([cls, label]) => cls.split(' ').includes(m[1]) && (!m[2] || m[2] === label))?.[1];
  };
  const step = WEATHER_STEPS.find((s) => s.kind === 'setup' && /Air/.test(s.say));
  const saved = { game: globalThis.game, document: globalThis.document };
  globalThis.game = { settings: { get: () => 1, set: async () => { throw new Error('direct'); } }, modules: { get: () => null } };
  // The kit's closePanel presses the Close button on the page itself: every element it is handed records the press.
  const pressed = [];
  globalThis.document = { querySelector: (sel) => ({ click: () => pressed.push(sel) }), querySelectorAll: () => [] };
  let closed = 0;
  const sheet = { id: 'RegionConfig-x', render: async () => {}, get rendered() { return closed === 0; }, close: async () => { closed++; } };
  const scene = { regions: [{ name: 'Animater practice grove' }, { name: 'Animater practice hollow', sheet }], flags: {} };
  const tracked = [];
  const ctx = { scene, set: async () => {}, clock: () => {}, openSettings: async () => null, track: (a) => { tracked.push(a); return a; } };
  try {
    const { hand, did } = fakeHand();
    await step.show(hand, ctx);
    assert.ok(did.some(([name, sel]) => name === 'choose' && /Weather here/.test(sel)), 'the Air section is worked');
    assert.equal(did.filter(([name, sel]) => name === 'click' && /an-rp-close/.test(sel)).length, 0, 'the hand presses none of the head buttons');
    const closes = pressed.filter((sel) => /an-rp-close/.test(sel));
    assert.ok(closes.length >= 1, 'the panel is closed');
    for (const sel of closes) assert.equal(pick(sel), 'Close');
    // Handed to the runner (the sheet and the panel's closer), so a Stop mid-step still closes both.
    assert.ok(tracked.includes(sheet), 'the region sheet is handed to the runner');
    assert.ok(tracked.some((t) => typeof t?.close === 'function' && t !== sheet), 'the panel closer is handed to the runner');
    assert.ok(closed >= 1, 'the region sheet is closed after the panel opens');
  } finally { Object.assign(globalThis, saved); if (saved.document === undefined) delete globalThis.document; }
});

test("the scene's Weather block step hands the scene sheet to the runner and closes it however it ends", async () => {
  const step = WEATHER_STEPS.find((s) => s.kind === 'setup' && /Weather<\/b> block/.test(s.say));
  const saved = { game: globalThis.game, document: globalThis.document };
  globalThis.game = { settings: { get: () => 1, set: async () => { throw new Error('direct'); } }, modules: { get: () => null } };
  globalThis.document = { querySelector: () => ({}), querySelectorAll: () => [] };
  let closed = 0;
  const sheet = { id: 'SceneConfig-x', render: async () => {}, get rendered() { return closed === 0; }, close: async () => { closed++; } };
  const scene = { regions: [{ name: 'Animater practice grove' }], flags: {}, sheet, update: async () => scene };
  const tracked = [];
  const ctx = { scene, set: async () => {}, clock: () => {}, openSettings: async () => null, track: (a) => { tracked.push(a); return a; } };
  try {
    const { hand } = fakeHand();
    hand.tick = async () => { throw new Error('cut'); };
    await assert.rejects(step.show(hand, ctx), /cut/);
    assert.ok(tracked.includes(sheet), 'tracked as it opens');
    assert.equal(closed, 1, 'closed even though the step was cut short');
  } finally { Object.assign(globalThis, saved); if (saved.document === undefined) delete globalThis.document; }
});

test('the captions that name a place get their moment: the scene rows and the Weather panel slider', async () => {
  const saved = { game: globalThis.game, document: globalThis.document, foundry: globalThis.foundry };
  globalThis.game = { settings: { get: () => 1, set: async () => { throw new Error('direct'); } }, modules: { get: () => null } };
  // Everything shows and has room on screen, so the hand points at the first choice of each list.
  globalThis.document = { querySelector: () => ({ getBoundingClientRect: () => ({ left: 0, top: 0, width: 10, height: 10 }) }), querySelectorAll: () => [] };
  const closedApps = [];
  globalThis.foundry = { applications: { instances: new Map([['animater-weather', { id: 'animater-weather', close: () => closedApps.push('animater-weather') }]]) } };
  const sheet = { id: 'SceneConfig-x', render: async () => {}, rendered: false };
  const scene = { regions: [{ name: 'Animater practice grove' }], flags: {}, sheet, update: async () => scene };
  const ctx = { scene, set: async () => {}, clock: () => {}, openSettings: async () => null, track: (a) => a };
  const pointedIn = async (field) => {
    const moved = [];
    const { hand } = fakeHand();
    const find = hand.moveTo;
    hand.moveTo = async (...a) => { moved.push(a); return find(...a); };
    // point() reveals by selector: record which selectors were pointed at through querySelector calls after a move.
    const seen = [];
    globalThis.document.querySelector = (sel) => { seen.push(sel); return { getBoundingClientRect: () => ({ left: 0, top: 0, width: 10, height: 10 }) }; };
    await WEATHER_STEPS.find((s) => s.kind === 'option' && s.field === field).show(hand, ctx);
    return { moved: moved.length, seen };
  };
  try {
    const falls = await pointedIn('weatherFallsDown');
    assert.ok(falls.moved > 0 && falls.seen.some((s) => s.includes('[data-scene-row="fallsDown"] select')), 'Rain and snow fall in Scene configuration');
    const storm = await pointedIn('stormSceneDarkness');
    assert.ok(storm.seen.some((s) => s.includes('[data-scene-row="stormDarkOff"] [data-scene-switch]')), 'Storms darken the scene in Scene configuration');
    const gloom = await pointedIn('cloudDarkness');
    assert.ok(gloom.seen.some((s) => s.includes('#animater-weather [data-tune="gloom"]')), 'Storm darkness in the Weather panel');
    const fade = await pointedIn('weatherFade');
    assert.ok(fade.seen.some((s) => s.includes('#animater-weather [data-tune="amount"]')), 'a Weather panel slider');
    assert.ok(closedApps.includes('animater-weather'), 'the Weather panel is closed again');
  } finally { Object.assign(globalThis, saved); for (const k of ['document', 'foundry']) if (saved[k] === undefined) delete globalThis[k]; }
});

test('the Weather panels a setup step opens are handed to the runner, to close with the tour', async () => {
  const saved = { game: globalThis.game, document: globalThis.document, foundry: globalThis.foundry };
  const apps = new Map([['animater-weather', { id: 'animater-weather', close() {} }], ['animater-all-weather', { id: 'animater-all-weather', close() {} }]]);
  globalThis.game = { settings: { get: () => 1, set: async () => { throw new Error('direct'); } }, modules: { get: () => null } };
  globalThis.document = { querySelector: () => ({}), querySelectorAll: () => [] };
  globalThis.foundry = { applications: { instances: apps } };
  const tracked = [];
  const ctx = { scene: { regions: [{ name: 'Animater practice grove' }], flags: {} }, set: async () => {}, clock: () => {}, openSettings: async () => null, track: (a) => { tracked.push(a?.id); return a; } };
  try {
    const { hand } = fakeHand();
    for (const step of WEATHER_STEPS.filter((s) => s.kind === 'setup').slice(0, 2)) await step.show(hand, ctx);
    assert.ok(tracked.includes('animater-weather') && tracked.includes('animater-all-weather'), String(tracked));
  } finally { Object.assign(globalThis, saved); for (const k of ['document', 'foundry']) if (saved[k] === undefined) delete globalThis[k]; }
});

test('a setup step clicks the Animater controls again when its tools never came (a click lost to a redraw)', async () => {
  const saved = { game: globalThis.game, document: globalThis.document, foundry: globalThis.foundry };
  let controlClicks = 0;
  // The tools show only after the second click on the control, as on a scene just loaded.
  globalThis.document = { querySelector: (sel) => (sel === '[data-tool="animaterWeather"]' ? (controlClicks >= 2 ? {} : null) : {}), querySelectorAll: () => [] };
  globalThis.game = { settings: { get: () => 1, set: async () => { throw new Error('direct'); } }, modules: { get: () => null } };
  globalThis.foundry = { applications: { instances: new Map() } };
  const ctx = { scene: { regions: [{ name: 'Animater practice grove' }], flags: {} }, set: async () => {}, clock: () => {}, openSettings: async () => null, track: (a) => a };
  try {
    const { hand, did } = fakeHand();
    const click = hand.click;
    hand.click = async (sel) => { if (sel === '[data-control="animater"]') controlClicks++; return click(sel); };
    await WEATHER_STEPS.find((s) => s.kind === 'setup').show(hand, ctx);
    assert.equal(controlClicks, 2);
    assert.ok(did.some(([name, sel]) => name === 'click' && sel === '[data-tool="animaterWeather"]'), 'then it clicks the Weather tool');
  } finally { Object.assign(globalThis, saved); for (const k of ['document', 'foundry']) if (saved[k] === undefined) delete globalThis[k]; }
});

// Every hint registered in main.mjs (registerSetting's hint, and skyPair's fourth argument).
const MAIN = readFileSync(new URL('../../scripts/main.mjs', import.meta.url), 'utf8');
const HINTS = [...MAIN.matchAll(/hint: "((?:[^"\\]|\\.){30,})"/g), ...MAIN.matchAll(/skyPair\("\w+", "\w+", "[^"]*", "((?:[^"\\]|\\.){30,})"/g)].map((m) => m[1].slice(0, 30).toLowerCase());

test("no step's say repeats a setting hint", () => {
  assert.ok(HINTS.length > 100, 'the hints were read');
  for (const step of WEATHER_STEPS) {
    if (step.kind === 'option') { assert.equal(step.say, undefined, `${step.row}${step.field ? `.${step.field}` : ''} takes its caption from the registration`); continue; }
    assert.ok(step.say, 'a show or setup step says something');
    const plain = step.say.replace(/<[^>]+>/g, '');
    assert.ok((plain.match(/[.!?](\s|$)/g) ?? []).length <= 2, `one or two sentences: ${plain}`);
    for (const hint of HINTS) assert.ok(!plain.toLowerCase().includes(hint), `"${plain}" repeats a hint`);
  }
});

test('demos play with the settings window away, the tree steps frame the oaks, and the Weather panels sit at the right edge', async () => {
  const saved = { game: globalThis.game, document: globalThis.document, foundry: globalThis.foundry, canvas: globalThis.canvas };
  const settings = { style: { visibility: '' }, getBoundingClientRect: () => ({ left: 1040, top: 60, width: 540, height: 600 }), classList: { toggle() {} } };
  const app = { rendered: true, hasFrame: true, element: settings, setPosition() {} };
  const panelEl = { closest: (s) => (s === '.application' ? panelEl : null), getBoundingClientRect: () => ({ left: 0, top: 0, width: 10, height: 10 }) };
  const placed = [];
  const panel = { id: 'animater-weather', element: panelEl, rendered: true, position: { width: 400 }, setPosition(p) { placed.push(p); }, close() {} };
  globalThis.foundry = { applications: { instances: new Map([['settings', app], ['animater-weather', panel]]) } };
  globalThis.document = { querySelector: (sel) => (sel.startsWith('#animater-weather') ? panelEl : { getBoundingClientRect: () => ({ left: 0, top: 0, width: 10, height: 10 }) }), querySelectorAll: () => [] };
  globalThis.game = { settings: { get: () => true, set: async () => { throw new Error('direct'); } }, modules: { get: () => null } };
  const pans = [];
  const scene = { id: 'prac', regions: [{ name: 'Animater practice grove' }], tiles: [], tokens: [{ x: 1000, y: 800 }, { x: 1500, y: 800 }], grid: { size: 100 }, flags: {}, update: async () => scene,
    createEmbeddedDocuments: async (type, data) => { const docs = data.map((d, i) => ({ id: `t${scene.tiles.length + i}`, ...d })); if (type === 'Tile') scene.tiles.push(...docs); return docs; } };
  globalThis.canvas = { scene, animatePan: async (t) => { pans.push(t); } };
  let hiddenDuring = null;
  const ctx = { scene, set: async (key) => { if (key === 'treeSway') hiddenDuring ??= settings.style.visibility; }, clock: () => {}, openSettings: async () => app, track: (a) => a };
  try {
    const { hand } = fakeHand();
    await WEATHER_STEPS.find((s) => s.row === 'treeSway').show(hand, ctx);
    assert.equal(hiddenDuring, 'hidden', 'the settings window is away while the trees sway');
    assert.equal(settings.style.visibility, '', 'and back after');
    const { y } = pans.at(-1);
    assert.ok(y >= 350 && y <= 700, `framed on the oaks (y ${y})`);
    await WEATHER_STEPS.find((s) => s.field === 'weatherFade').show(hand, ctx);
    assert.ok(placed.length && placed.every((p) => p.top === 60 && p.left > 1000), 'the Weather panel at the right edge');
  } finally { Object.assign(globalThis, saved); for (const k of ['document', 'foundry', 'canvas']) if (saved[k] === undefined) delete globalThis[k]; }
});
