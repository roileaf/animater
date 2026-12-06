import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chapterById } from '../../scripts/tours/chapters.mjs';
import { OTHER_MODULES_STEPS } from '../../scripts/tours/chapter-other-modules.mjs';
import { chapterSteps } from '../../scripts/shell/tour-chapter.mjs';
import { fakeWorld } from '../helpers/tour-world.mjs';
import { fakeHand, expectedOptions, HINTS, assertCaptions, assertNoForbidden } from '../helpers/tour-chapter-checks.mjs';

const ROWS = ['effectLightsReveal', 'splatterSync', 'aaTakeover', 'aaFillGaps', 'taTakeover', 'taFillGaps'];
const MODULE_OF = { effectLightsReveal: 'pf2e-visioner', splatterSync: 'splatter', aaTakeover: 'autoanimations', aaFillGaps: 'autoanimations', taTakeover: 'trigger-animations', taFillGaps: 'trigger-animations' };
const NAME_OF = { 'pf2e-visioner': 'PF2e Visioner', splatter: 'Splatter', autoanimations: 'Automated Animations', 'trigger-animations': 'Trigger Animations' };
const ALL = ['sequencer', 'JB2A_DnD5e', 'dice-so-nice', 'calendaria', 'pf2e-combater', 'fxmaster', ...new Set(Object.values(MODULE_OF))];
const EXPECTED = expectedOptions(ROWS);

// The registry the engine reads captions from: every row with a name and a hint of its own.
const registry = new Map(ROWS.map((row) => [`animater.${row}`, { name: `Name of ${row}`, hint: `Hint of ${row}` }]));

// The practice world with the six rows (booleans, all off to begin with), a Sequence that records and a page that
// answers every selector. `ctx.env` lists every module so chapterSteps keeps the option steps whose module is off.
function world() {
  const w = fakeWorld({ values: Object.fromEntries(ROWS.map((r, i) => [r, i % 2 === 0])) });
  const { hand, did } = fakeHand();
  const direct = [], opened = [], sequences = [];
  w.game.settings.set = async (...a) => { direct.push(a); };
  w.ctx.openSettings = async (tab) => { opened.push(tab); return null; };
  globalThis.document.querySelector = () => ({ dataset: {}, style: {}, scrollIntoView() {}, getBoundingClientRect: () => ({ left: 10, top: 20, width: 10, height: 10 }), closest: () => null, click() {} });
  globalThis.document.querySelectorAll = () => [];
  globalThis.Sequencer = { Database: { entryExists: (k) => k === 'jb2a.impact.004.orange' } };
  globalThis.Sequence = class {
    constructor(opts) { this.log = { opts, effects: [], locally: 0, played: 0, files: [], at: [], scale: [] }; sequences.push(this.log); }
    effect() { this.log.effects.push(1); return this; }
    file(f) { this.log.files.push(f); return this; }
    atLocation(p) { this.log.at.push(p); return this; }
    scale(s) { this.log.scale.push(s); return this; }
    locally() { this.log.locally++; return this; }
    play() { this.log.played++; return new Promise(() => {}); }
  };
  const restore = () => { w.restore(); delete globalThis.Sequence; delete globalThis.Sequencer; };
  return { ...w, hand, did, direct, opened, sequences, restore };
}
const shown = (active, w) => chapterSteps(chapterById('other-modules'), registry, w.ctx, null, { active, env: { isGM: true, systemId: 'pf2e', modules: new Set(ALL), jb2a: true, sequencer: true } });
const options = () => OTHER_MODULES_STEPS.filter((s) => s.kind === 'option');

test('the other modules chapter claims and covers the six Integrations rows, in order', () => {
  const chapter = chapterById('other-modules');
  assert.equal(chapter.steps, OTHER_MODULES_STEPS);
  assert.deepEqual([...chapter.claims.rows], ROWS);
  assert.deepEqual(EXPECTED.map(([r]) => r), ROWS);
  assert.deepEqual(options().map((s) => [s.row, s.field]), EXPECTED);
  assert.deepEqual(OTHER_MODULES_STEPS.map((s) => s.kind), ['show', 'setup', 'setup', 'setup', 'setup', ...ROWS.map(() => 'option')]);
  assert.ok(Object.isFrozen(OTHER_MODULES_STEPS) && OTHER_MODULES_STEPS.every(Object.isFrozen));
  for (const s of OTHER_MODULES_STEPS) assert.equal(typeof s.needs, 'function');
});

test('with none of the modules active, every gated step says what turns it on and plays nothing', async () => {
  const w = world();
  try {
    const steps = shown(() => false, w);
    assert.equal(steps.length, 11);
    for (const [i, s] of steps.entries()) {
      assert.match(s.say, /<em>[^<]+<\/em>$/, `step ${i} ends with its without line`);
      await s.show(w.hand, w.ctx);
      await s.show(w.hand, w.ctx);
    }
    for (const row of ROWS) assert.ok(steps[5 + ROWS.indexOf(row)].say.includes(NAME_OF[MODULE_OF[row]]), `${row} names its module`);
    assert.match(steps[0].say, /Sequencer/);
    assert.match(steps[1].say, /Dice So Nice/);
    assert.match(steps[2].say, /Calendaria/);
    assert.match(steps[3].say, /PF2e Combater/);
    assert.match(steps[4].say, /FXMaster/);
    assert.equal(w.sets.length, 0, 'no ctx.set');
    assert.equal(w.clocks.length, 0, 'no ctx.clock');
    assert.equal(w.opened.length, 0, 'no settings window');
    assert.equal(w.sequences.length, 0, 'no Sequence');
    assert.equal(w.direct.length, 0);
  } finally { w.restore(); }
});

test('a step whose pair of modules is half there still only explains', () => {
  const w = world();
  try {
    const only = (...ids) => (id) => ids.includes(id);
    assert.match(shown(only('sequencer'), w)[0].say, /<em>/);
    assert.match(shown(only('JB2A_DnD5e'), w)[0].say, /<em>/);
    assert.doesNotMatch(shown(only('sequencer', 'jb2a_patreon'), w)[0].say, /<em>/);
    assert.doesNotMatch(shown(only('foundryvtt-simple-calendar-reborn'), w)[2].say, /<em>/);
    // PF2e Combater only counts in a PF2e world.
    globalThis.game.system.id = 'dnd5e';
    assert.match(shown(only('pf2e-combater'), w)[3].say, /<em>/);
    globalThis.game.system.id = 'pf2e';
    assert.doesNotMatch(shown(only('pf2e-combater'), w)[3].say, /<em>/);
  } finally { w.restore(); }
});

test('with every module active, each row is toggled through ctx.set and restored, and the JB2A demo plays only here', async () => {
  const w = world();
  try {
    const start = { ...w.values };
    const steps = shown(() => true, w);
    for (const s of steps) { assert.doesNotMatch(s.say, /<em>/); await s.show(w.hand, w.ctx); }
    // The JB2A demo: one Sequence, one effect, the first file the database knows, local, played.
    assert.equal(w.sequences.length, 1);
    const [seq] = w.sequences;
    assert.equal(seq.effects.length, 1);
    assert.deepEqual(seq.files, ['jb2a.impact.004.orange']);
    assert.deepEqual(seq.at, [{ x: 1050, y: 850 }]);
    assert.deepEqual(seq.scale, [0.8]);
    assert.equal(seq.locally, 1);
    assert.equal(seq.played, 1);
    assert.equal(seq.opts.moduleName, 'animater');
    // The rows: each set twice, ending at its starting value.
    for (const row of ROWS) {
      const sets = w.sets.filter(([k]) => k === row).map(([, v]) => v);
      assert.deepEqual(sets, [!start[row], start[row]], `${row} toggled and restored`);
      assert.equal(w.values[row], start[row]);
    }
    assert.equal(w.direct.length, 0, '0 direct writes');
    assert.deepEqual(w.world, []);
    // The sun demo: evening, then midday.
    assert.deepEqual(w.clocks, [{ hour: 19 }, { hour: 13 }]);
    assert.deepEqual(w.opened, ['combat', 'light', 'automation', 'automation', ...ROWS.map(() => 'integrations')]);
    const points = w.did.filter(([n]) => n === 'moveTo');
    assert.ok(points.length >= 9, 'the hand points at every row');
    assertNoForbidden(w.did);
  } finally { w.restore(); }
});

test('no JB2A animation the database knows plays nothing', async () => {
  const w = world();
  try {
    globalThis.Sequencer.Database.entryExists = () => false;
    await shown(() => true, w)[0].show(w.hand, w.ctx);
    assert.equal(w.sequences.length, 0);
  } finally { w.restore(); }
});

test('the option steps are all explain only', () => {
  assert.equal(options().length, 6);
  for (const s of options()) { assert.equal(s.explainOnly, true, s.row); assert.equal(s.say, undefined); assert.equal(s.without, `Shown when ${NAME_OF[MODULE_OF[s.row]]} is active.`); }
});

test('no step\'s say or without line repeats a hint, and each is at most two sentences', () => {
  assertCaptions(OTHER_MODULES_STEPS);
  for (const s of OTHER_MODULES_STEPS) {
    const lines = [s.say, s.without].filter(Boolean).map((t) => t.replace(/<[^>]+>/g, '').toLowerCase());
    for (const plain of lines) {
      assert.ok((plain.match(/[.!?](\s|$)/g) ?? []).length <= 2, plain);
      for (const hint of HINTS) assert.ok(!plain.includes(hint), `"${plain}" repeats "${hint}"`);
    }
  }
});
