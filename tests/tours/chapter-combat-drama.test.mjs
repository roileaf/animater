import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chapterById, SURFACES } from '../../scripts/tours/chapters.mjs';
import { COMBAT_DRAMA_STEPS, COLLAPSE } from '../../scripts/tours/chapter-combat-drama.mjs';
import { SETTINGS_TABS } from '../../scripts/ui/settings-window.mjs';
import { chapterSteps } from '../../scripts/shell/tour-chapter.mjs';
import { fakeWorld, runTwice } from '../helpers/tour-world.mjs';
import { fakeHand, expectedOptions, assertCaptions } from '../helpers/tour-chapter-checks.mjs';

const TAB = SETTINGS_TABS.find((t) => t.id === 'combat');
const rowKey = (row) => row.world ?? row.local ?? row.menu ?? row.id;
const OPTIONS = () => COMBAT_DRAMA_STEPS.filter((s) => s.kind === 'option');
const keyOf = (s) => s.field ?? s.row;
const EXPLAIN = ['lensWho', 'lensWhoLocal', 'lensReach', 'flashPlayerTurnsForGM', 'waitForDice', 'daggerheartDualityAccent'];

test('the combat-drama chapter claims and covers every Combat row and extra', () => {
  const chapter = chapterById('combat-drama');
  assert.equal(chapter.steps, COMBAT_DRAMA_STEPS);
  assert.deepEqual([...chapter.claims.rows], TAB.rows.map(rowKey));
  assert.deepEqual(OPTIONS().map((s) => [s.row, s.field]), expectedOptions(chapter.claims.rows), 'one option step per row and extra, in the settings window order');
  const kinds = COMBAT_DRAMA_STEPS.map((s) => s.kind);
  assert.equal(kinds[0], 'show');
  assert.ok(kinds.includes('setup'));
  assert.deepEqual(kinds.slice(kinds.indexOf('option')), OPTIONS().map(() => 'option'), 'the options come last');
  for (const step of COMBAT_DRAMA_STEPS) assert.equal(typeof step.show, 'function');
  assert.ok(Object.isFrozen(COMBAT_DRAMA_STEPS) && COMBAT_DRAMA_STEPS.every(Object.isFrozen));
});

test('its steps run twice on a fake world with no direct writes', async () => {
  const w = fakeWorld();
  try {
    const { hand, did } = fakeHand();
    await runTwice(COMBAT_DRAMA_STEPS, hand, w.ctx);
    assert.deepEqual(w.world, [], 'no real document is written');
    const set = new Set(w.sets.map(([k]) => k));
    for (const step of OPTIONS()) {
      if (step.explainOnly) assert.ok(!set.has(keyOf(step)), `${keyOf(step)} is explained, not set`);
      else if (step.row !== 'floatingTextMenu') assert.ok(set.has(keyOf(step)), `the ${keyOf(step)} step sets it through ctx.set`);
    }
    assert.ok(set.has('automatic'), 'the stage turns on automatic play, so a real HP drop plays');
    const types = w.made.map(([type]) => type).sort();
    assert.deepEqual(types, ['Actor', 'Actor', 'Combat'], 'two practice actors and one practice combat, made once');
    // Brute dropped to 0 and was put back; a boss flag went on Brute's token only.
    assert.ok(w.brute.updates.some((u) => u['flags.animater.boss'] === true));
    assert.ok(did.some(([name]) => name === 'pause'));
  } finally { w.restore(); }
});

test('reactions play only while their setting reads on', async () => {
  const w = fakeWorld();
  try {
    await runTwice(COMBAT_DRAMA_STEPS, fakeHand().hand, w.ctx);
    const hits = w.plays.filter(([r]) => /^animater-hit-/.test(r?.id ?? ''));
    const saves = w.plays.filter(([r]) => /^animater-save-/.test(r?.id ?? ''));
    assert.ok(hits.length >= 4, 'hit reactions played');
    assert.ok(saves.length >= 4, 'save reactions played');
    for (const [, , values] of hits) assert.equal(values.damageReactions, true);
    for (const [, , values] of saves) assert.equal(values.saveReactions, true);
    // Momentum's strikes keep automatic and an outcome, so the streak counts them.
    const streak = w.plays.filter(([, c]) => /^tour-momentum-/.test(c?.id ?? ''));
    assert.ok(streak.length >= 4 && streak.every(([, c]) => c.automatic === true && c.outcome === 'success' && c.type === 'attack'));
    // A hidden save plays only with hidePrivateResults on.
    for (const [r, , values] of saves.filter(([r]) => r.id === 'animater-save-hidden')) assert.equal(values.hidePrivateResults, true, r.id);
  } finally { w.restore(); }
});

test('system steps are left out elsewhere', () => {
  const registry = new Map(OPTIONS().map((s) => [`animater.${keyOf(s)}`, { name: keyOf(s), hint: '' }]));
  const names = (systemId) => chapterSteps(chapterById('combat-drama'), registry, {}, null, { env: { isGM: true, systemId, modules: new Set(), jb2a: false, sequencer: false } })
    .map((s) => /<b>(\w+)<\/b>/.exec(s.say)?.[1]).filter(Boolean);
  const dnd = names('dnd5e');
  assert.ok(dnd.includes('inspirationGlow'));
  for (const gone of ['heroPointGlow', 'hopeGlow', 'victoryGlow', 'mythicPointGlow']) assert.ok(!dnd.includes(gone), gone);
  const pf2e = names('pf2e');
  assert.ok(pf2e.includes('heroPointGlow') && pf2e.includes('mythicPointGlow') && !pf2e.includes('inspirationGlow'));
  const sf2e = names('sf2e');
  assert.ok(sf2e.includes('heroPointGlow') && !sf2e.includes('mythicPointGlow'));
});

test('the explain-only steps are exactly', () => {
  assert.deepEqual(OPTIONS().filter((s) => s.explainOnly).map(keyOf), EXPLAIN);
});

test('the copied COLLAPSE matches main.mjs', () => {
  const main = readFileSync(new URL('../../scripts/main.mjs', import.meta.url), 'utf8');
  const text = /^const COLLAPSE = (\{.*\});\r?$/m.exec(main)?.[1];
  assert.ok(text, 'main.mjs still has its COLLAPSE');
  assert.deepEqual(COLLAPSE, new Function(`return ${text}`)());
});

test('the Damage showcase is claimed by combat-drama', () => {
  assert.ok(SURFACES.includes('workspace.damageShowcase'));
  assert.deepEqual([...chapterById('combat-drama').claims.surfaces], ['workspace.damageShowcase']);
});

test('no say repeats a hint', () => {
  assertCaptions(COMBAT_DRAMA_STEPS);
});

// ---- what each step shows is in view, on a clean floor
// The camera's pans on the fake canvas, and whether a pan shows a box whole. The screen is a narrow 1000 x 900 (as the
// open map beside the settings window is): framed on the tokens alone, a demo east of Brute would be cut off.
function pans(w) {
  const list = [];
  globalThis.canvas.animatePan = async (o) => { list.push(o); };
  globalThis.innerWidth = 1000; globalThis.innerHeight = 900;
  // The settings window opened beside the field stands at the screen's right edge: the whole 1000 px is open map.
  w.ctx.openSettings = async () => ({ element: { style: {}, classList: { toggle() {} }, getBoundingClientRect: () => ({ left: 1000 }) }, setPosition() {} });
  const restore = w.restore;
  w.restore = () => { delete globalThis.innerWidth; delete globalThis.innerHeight; restore(); };
  return list;
}
const shows = (pan, { x0, y0, x1, y1 }) => !!pan?.scale && pan.x - 500 / pan.scale <= x0 && pan.x + 500 / pan.scale >= x1 && pan.y - 450 / pan.scale <= y0 && pan.y + 450 / pan.scale >= y1;
// The api's floor cleaning recorded: floor blood wiped, ground marks cleared (with their options).
function floorCalls(w) {
  const cleared = [], marks = [];
  Object.assign(w.game.modules.get('animater').api, { debug: { floorBlood: { clear: () => cleared.push(1), hit() {} } }, clearGroundMarks: (o) => marks.push(o) });
  return { cleared, marks };
}
// Aria's square to the two squares east of Brute's he limps.
const FIELD = { x0: 1000, y0: 700, x1: 1900, y1: 1000 };

test('every stage cleans the floor on this screen only (the first hit\'s speckles never stay round Brute)', async () => {
  const w = fakeWorld();
  try {
    const { cleared, marks } = floorCalls(w);
    for (const s of COMBAT_DRAMA_STEPS.slice(0, 3)) await s.show(fakeHand().hand, w.ctx);
    assert.ok(cleared.length >= 3);
    assert.ok(marks.length >= 3 && marks.every((o) => o?.everyone === false), 'nothing sent');
  } finally { w.restore(); }
});

test('the show frames the field, and Aria walks up to Brute and lands three blows, the last dropping him', async () => {
  const w = fakeWorld();
  try {
    const list = pans(w);
    await COMBAT_DRAMA_STEPS[0].show(fakeHand().hand, w.ctx);
    assert.ok(list.some((p) => shows(p, FIELD)), 'framed');
    assert.ok(w.aria.updates.some((u) => u.x === 1400), "Aria steps to Brute's side");
    const strikes = w.plays.filter(([r, c]) => r.id === 'animater-tour-strike' && c.source === w.aria);
    assert.equal(strikes.length, 3, 'three blows');
    assert.equal(w.brute.actor.system.attributes.hp.value, 0, 'the last blow drops him');
  } finally { w.restore(); }
});

test('every option step frames the field', async () => {
  const w = fakeWorld();
  try {
    const list = pans(w);
    for (const s of OPTIONS()) {
      list.length = 0;
      await s.show(fakeHand().hand, w.ctx);
      assert.ok(list.some((p) => shows(p, FIELD)), `${keyOf(s)} frames the field`);
    }
  } finally { w.restore(); }
});
