import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chapterById } from '../../scripts/tours/chapters.mjs';
import { INTERFACE_STEPS } from '../../scripts/tours/chapter-interface.mjs';
import { chapterSteps } from '../../scripts/shell/tour-chapter.mjs';
import { SETTINGS_TABS } from '../../scripts/ui/settings-window.mjs';
import { fakeWorld } from '../helpers/tour-world.mjs';
import { fakeHand, expectedOptions, HINTS, assertCaptions, assertNoForbidden } from '../helpers/tour-chapter-checks.mjs';

const ROWS = ['quality', 'controlButtons', 'tuckDuringPlayback', 'windowIcons', 'sequencerSpeedups'];
const EXPECTED = expectedOptions(ROWS);
const GROUP = '[data-control="animater"]';
// The Animater controls' tools each "Show the ... button" switch hides (the rest are always drawn here).
const TOOLS = Object.freeze({ animaterMoments: 'toolMoments', animaterEnergyBlast: 'toolEnergyBlast', animaterWeather: 'toolWeather', animater: 'showControlButton' });

// The fake world with what this chapter touches: the practice scene (Aria, Brute and its walls), the Animater controls
// (the group opens on a click and a tool shows while its switch is on; a change to any tool switch redraws the controls
// with reset: true, which leaves the group), the settings window (every row and control answers), the workspace (opened
// from the Animater button; its tuckForPlayback recorded with the switch as it stood) and Animater's api (blasts and
// moments recorded with the scene and the quality as they stood). Every ctx.set lands in `did` too, so a test can read
// the order of sets and clicks.
function interfaceWorld({ workspaceOpen = false } = {}) {
  const w = fakeWorld({ values: {
    quality: 'balanced', toolMoments: true, toolEnergyBlast: true, toolWeather: true, showControlButton: true,
    tuckDuringPlayback: true, windowIcons: 'usual', sequencerSpeedups: true, sequencerSpeedupRefresh: 30,
    energyBlast: true, energyBlastLocal: true,
  } });
  const { hand, did } = fakeHand();
  const direct = [], blasts = [], moments = [], tucks = [], restores = [];
  w.game.settings.set = async (...a) => { direct.push(a); };
  const state = { group: false };
  const set = w.ctx.set;
  w.ctx.set = async (key, value) => {
    did.push(['set', key, value]);
    if (Object.values(TOOLS).includes(key)) state.group = false;
    return set(key, value);
  };
  Object.assign(w.game.modules.get('animater').api, {
    energyBlast: (asked) => { blasts.push([structuredClone(asked), globalThis.canvas.scene?.id, w.values.quality]); return true; },
    moment: (asked) => { moments.push([structuredClone(asked), globalThis.canvas.scene?.id, w.values.quality]); return asked; },
  });

  // ---- the workspace
  const apps = globalThis.foundry.applications.instances;
  const workspace = {
    async tuckForPlayback(limit) {
      const on = w.values.tuckDuringPlayback !== false;
      tucks.push([limit, on]);
      return on ? async () => { restores.push(limit); } : null;
    },
    render() {},
  };
  const app = { id: 'animater-workspace', rendered: false, element: { style: {} }, workspace, async close() { app.rendered = false; apps.delete(app.id); } };
  const openWorkspace = () => { app.rendered = true; apps.set(app.id, app); };
  if (workspaceOpen) openWorkspace();

  // ---- the page
  const element = (sel) => ({ dataset: {}, style: {}, scrollIntoView() {}, getBoundingClientRect: () => ({ left: 10, top: 20, width: 10, height: 10 }), closest: () => null, click() {} });
  globalThis.document.querySelector = (sel) => {
    if (sel === GROUP) return element(sel);
    const t = /^\[data-tool="(\w+)"\]$/.exec(sel);
    if (t) return state.group && TOOLS[t[1]] && w.values[TOOLS[t[1]]] !== false ? element(sel) : null;
    if (sel.startsWith('.animater-settings')) return element(sel);
    if (sel.startsWith('#animater-workspace')) return app.rendered ? element(sel) : null;
    return null;
  };
  globalThis.document.querySelectorAll = () => [];
  hand.click = async (sel) => {
    did.push(['click', sel]);
    if (sel === GROUP) state.group = true;
    if (sel === '[data-tool="animater"]') openWorkspace();
  };
  return { ...w, hand, did, direct, blasts, moments, tucks, restores, app, state };
}
// Each step run twice, as Replay would; `each(step, run)` is told before each run starts.
async function run(w, steps = INTERFACE_STEPS, each = () => {}) {
  for (const step of steps) for (let n = 0; n < 2; n++) { each(step, n); await step.show(w.hand, w.ctx); }
}
const OPTIONS = () => INTERFACE_STEPS.filter((s) => s.kind === 'option');
const optionOf = (row, field) => OPTIONS().find((s) => s.row === row && s.field === field);

test('the interface chapter claims and covers its five rows and their extras', () => {
  const chapter = chapterById('interface');
  assert.equal(chapter.steps, INTERFACE_STEPS);
  assert.deepEqual([...chapter.claims.rows], ROWS);
  assert.deepEqual(EXPECTED, [['quality', undefined], ['controlButtons', undefined], ['tuckDuringPlayback', undefined], ['windowIcons', undefined], ['sequencerSpeedups', undefined], ['sequencerSpeedups', 'sequencerSpeedupRefresh']]);
  assert.deepEqual(OPTIONS().map((s) => [s.row, s.field]), EXPECTED);
  assert.deepEqual(INTERFACE_STEPS.map((s) => s.kind), ['show', 'setup', 'option', 'option', 'option', 'option', 'option', 'option']);
  assert.ok(Object.isFrozen(INTERFACE_STEPS) && INTERFACE_STEPS.every(Object.isFrozen));
  assert.equal(chapterSteps(chapter, new Map(), {}).length, 8);
});

test('its steps run twice on a fake hand and ctx and only write through ctx', async () => {
  const w = interfaceWorld();
  try {
    await run(w);
    assert.equal(w.direct.length, 0, 'game.settings.set is never called');
    assert.deepEqual(w.world, [], 'no real document is written');
    for (const key of ['quality', 'toolMoments', 'toolEnergyBlast', 'tuckDuringPlayback', 'windowIcons', 'sequencerSpeedups', 'sequencerSpeedupRefresh']) {
      assert.ok(w.sets.some(([k]) => k === key), `${key} is set through ctx.set`);
    }
    assert.equal(w.values.quality, 'balanced', 'quality ends at its starting value');
    for (const key of ['toolMoments', 'toolEnergyBlast', 'tuckDuringPlayback', 'sequencerSpeedups']) assert.equal(w.values[key], true, `${key} ends as it began`);
    assert.equal(w.values.windowIcons, 'usual');
    assert.equal(w.values.sequencerSpeedupRefresh, 30);
    // The show: the three buttons pointed at, a fire blast at the midpoint.
    assert.deepEqual(w.blasts[0][0], { kind: 'fire', x: 1300, y: 850, squares: 2 });
    for (const [, sceneId] of [...w.blasts, ...w.moments]) assert.equal(sceneId, 'practice', 'only on the practice scene');
    // Quality: each of the four levels gets a blast and a shock at the midpoint.
    const shocks = w.moments.filter(([m]) => m.kind === 'shock');
    assert.deepEqual(shocks.map(([, , q]) => q), ['full', 'light', 'balanced', 'low', 'full', 'light', 'balanced', 'low']);
    for (const [m] of shocks) assert.deepEqual(m, { kind: 'shock', where: 'point', x: 1300, y: 850, radius: 250 });
    assert.deepEqual(w.blasts.slice(2).map(([b, , q]) => [b.kind, b.x, b.y, q]).slice(0, 4), [['fire', 1300, 850, 'full'], ['fire', 1300, 850, 'light'], ['fire', 1300, 850, 'balanced'], ['fire', 1300, 850, 'low']]);
    // Nobody is left selected.
    assert.ok(w.scene.tokens.every((t) => !t.object.controlled), 'nothing left selected');
    assertNoForbidden(w.did);
  } finally { w.restore(); }
});

test('the controlButtons step changes buttons only through ctx.set and puts them back', async () => {
  const w = interfaceWorld();
  try {
    await run(w, [optionOf('controlButtons')]);
    assert.equal(w.direct.length, 0);
    for (const key of ['toolMoments', 'toolEnergyBlast']) {
      const sets = w.did.map((d, i) => [d, i]).filter(([[n, k]]) => n === 'set' && k === key);
      assert.deepEqual(sets.map(([[, , v]]) => v), [false, true, false, true], `${key}: hidden, then shown, on each run`);
      // After each change the controls are opened again (reset: true left the group).
      for (const [, i] of sets) {
        const next = w.did.findIndex((d, j) => j > i && d[0] === 'click' && d[1] === GROUP);
        const after = w.did.findIndex((d, j) => j > i && d[0] === 'set');
        assert.ok(next > i && (after < 0 || next < after), `${key}: the controls opened again after a change`);
      }
      assert.ok(w.did.some(([n, , ]) => n === 'moveTo'), 'the hand goes to the tick');
      assert.equal(w.values[key], true, `${key} ends at its original value`);
    }
    // A hidden button's own switch started off: it is shown for the demo, and ends off again.
    const off = interfaceWorld();
    try {
      off.values.toolEnergyBlast = false;
      await run(off, [optionOf('controlButtons')]);
      assert.equal(off.values.toolEnergyBlast, false, 'a button the GM hid ends hidden');
      assert.equal(off.direct.length, 0);
    } finally { off.restore(); }
  } finally { w.restore(); }
});

test('the controlButtons caption is the checklist row\'s own title and about', () => {
  const row = SETTINGS_TABS.find((t) => t.id === 'interface').rows.find((r) => r.id === 'controlButtons');
  const step = optionOf('controlButtons');
  assert.deepEqual(step.caption(), { name: row.title, hint: row.about });
  const shown = chapterSteps({ steps: [step] }, new Map(), {})[0];
  assert.equal(shown.say, '<b>Buttons in the Animater controls</b> — Which buttons you see. A hidden button&#39;s feature keeps working.');
});

test('the tuck step uses the workspace\'s own tuck through workspaceAt', async () => {
  const w = interfaceWorld();
  try {
    await run(w, [optionOf('tuckDuringPlayback')]);
    assert.ok(w.did.some(([n, s]) => n === 'click' && s === '[data-tool="animater"]'), 'the workspace opened from the Animater button');
    assert.ok(w.did.some(([n, s]) => n === 'click' && s === '#animater-workspace [data-action="page"][data-page="recipes"]'), 'on Recipes');
    assert.ok(w.tracked.includes(w.app), 'the workspace the tour opened is tracked');
    assert.deepEqual(w.tucks, [[2600, true], [2600, false], [2600, true], [2600, false]], 'once with tuck on and once with it off, each run');
    assert.deepEqual(w.restores, [2600, 2600], 'the window put back each time it tucked');
    assert.equal(w.moments.filter(([m]) => m.kind === 'pulse').length, 4, 'a pulse plays with each');
    assert.equal(w.values.tuckDuringPlayback, true);
    // A workspace the GM already had open is borrowed, not opened or tracked.
    const gm = interfaceWorld({ workspaceOpen: true });
    try {
      await run(gm, [optionOf('tuckDuringPlayback')]);
      assert.ok(!gm.did.some(([n, s]) => n === 'click' && s === '[data-tool="animater"]'));
      assert.ok(!gm.tracked.includes(gm.app));
      assert.equal(gm.tucks.length, 4);
    } finally { gm.restore(); }
  } finally { w.restore(); }
});

test('one practice window wall, made once, on the practice scene', async () => {
  const w = interfaceWorld();
  try {
    const seen = [];
    for (const t of w.scene.tokens) { const c = t.object.control; t.object.control = function (...a) { seen.push([t.name, w.values.windowIcons]); return c.apply(this, a); }; }
    await run(w, [optionOf('windowIcons')]);
    const walls = w.made.filter(([type]) => type === 'Wall');
    assert.equal(walls.length, 1, 'made once over two runs');
    assert.deepEqual(walls[0][1].c, [1800, 650, 1800, 1050]);
    // Painted (a bare wall draws nothing on the token layer, only its icon showed): a stone wall with the glass in it.
    assert.deepEqual(walls[0][1].flags, { animater: { window: 'glassWindow', tourWall: true, material: 'dressed', age: 0, thick: 0.17 } });
    assert.equal(w.scene.walls.length, 1);
    const values = w.sets.filter(([k]) => k === 'windowIcons').map(([, v]) => v);
    assert.deepEqual(values, ['usual', 'faint', 'faint', 'near', 'usual', 'usual', 'faint', 'faint', 'near', 'usual']);
    // Aria (far) for the first faint, Brute (near) for the second, Aria again for near.
    assert.deepEqual(seen.slice(0, 3).map(([name]) => name), ['Aria', 'Brute', 'Aria']);
    assert.equal(w.values.windowIcons, 'usual');
    assert.ok(w.scene.tokens.every((t) => !t.object.controlled), 'released');
    // Off the practice scene: no wall.
    const off = interfaceWorld();
    try {
      globalThis.canvas.scene = { id: 'gm-own', tokens: [] };
      await run(off, [optionOf('windowIcons')]);
      assert.equal(off.made.filter(([type]) => type === 'Wall').length, 0);
    } finally { off.restore(); }
  } finally { w.restore(); }
});

test('the speedups steps are explain only', async () => {
  const on = optionOf('sequencerSpeedups'), refresh = optionOf('sequencerSpeedups', 'sequencerSpeedupRefresh');
  assert.equal(on.explainOnly, true);
  assert.equal(refresh.explainOnly, true);
  const w = interfaceWorld();
  try {
    await run(w, [on, refresh]);
    assert.deepEqual(w.sets.filter(([k]) => k === 'sequencerSpeedups').map(([, v]) => v), [false, true, false, true]);
    assert.deepEqual(w.sets.filter(([k]) => k === 'sequencerSpeedupRefresh').map(([, v]) => v), [10, 30, 10, 30]);
    assert.equal(w.blasts.length + w.moments.length, 0, 'nothing is played');
    // Started elsewhere, they end where they started.
    const other = interfaceWorld();
    try {
      Object.assign(other.values, { sequencerSpeedups: false, sequencerSpeedupRefresh: 90 });
      await run(other, [on, refresh]);
      assert.equal(other.values.sequencerSpeedups, false);
      assert.equal(other.values.sequencerSpeedupRefresh, 90);
    } finally { other.restore(); }
  } finally { w.restore(); }
});

test('no step\'s say repeats a hint', () => {
  assertCaptions(INTERFACE_STEPS);
  const main = readFileSync(new URL('../../scripts/main.mjs', import.meta.url), 'utf8');
  const titles = [...main.matchAll(/name: "animater\w*", title: "([^"]+)"/g)].map((m) => m[1]).filter((m) => m.length >= 12).map((m) => m.slice(0, 30).toLowerCase());
  assert.ok(titles.length > 10, 'the tool titles were read');
  const row = SETTINGS_TABS.find((t) => t.id === 'interface').rows.find((r) => r.id === 'controlButtons');
  const hints = [...HINTS, ...titles, row.about.slice(0, 30).toLowerCase()];
  for (const step of INTERFACE_STEPS) {
    if (step.kind === 'option') { assert.equal(step.say, undefined); continue; }
    const plain = step.say.replace(/<[^>]+>/g, '').toLowerCase();
    for (const hint of hints) assert.ok(!plain.includes(hint), `"${plain}" repeats "${hint}"`);
  }
});

// Seen live: the window icons' step framed only the tokens beside the settings window, and its demo re-centred on the
// field at the old zoom: the practice window sat at the edge.
test('the blast and the practice window are framed after the stage, and again across the map for the icons demo', async () => {
  for (const key of ['quality', 'windowIcons']) {
    const w = interfaceWorld();
    try {
      const pans = [];
      globalThis.canvas.animatePan = async (t) => { pans.push(t); };
      w.scene.grid = { size: 100 };
      await optionOf(key).show(w.hand, w.ctx);
      const stagePan = pans.findLastIndex((p) => p.scale === undefined);
      assert.ok(stagePan >= 0, `${key}: the stage centres the field`);
      assert.ok(pans.slice(stagePan + 1).some((p) => Number.isFinite(p.scale)), `${key}: framed again on its piece after the stage`);
      if (key === 'windowIcons') assert.ok(Number.isFinite(pans.at(-1).scale), 'the icons demo frames the tokens and the window, not the field at the old zoom');
    } finally { w.restore(); }
  }
});
