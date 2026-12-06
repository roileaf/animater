import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chapterById } from '../../scripts/tours/chapters.mjs';
import { CATALOGS_STEPS } from '../../scripts/tours/chapter-catalogs.mjs';
import { chapterSteps } from '../../scripts/shell/tour-chapter.mjs';
import { SETTINGS_TABS } from '../../scripts/ui/settings-window.mjs';
import { PRACTICE_FLAG, PRACTICE_OWNER } from '../../scripts/shell/cutscene-practice-scene.mjs';
import { fakeHand, expectedOptions, assertCaptions, assertNoForbidden, withGlobals, runAll } from '../helpers/tour-chapter-checks.mjs';

const rowKey = (row) => row.world ?? row.local ?? row.menu ?? row.id;
const EXPLAIN_ONLY = ['dispelShatter', 'weaponRuneFlourishes', 'automatic', 'originalNames', 'npcAbilities', 'npcAbilityGuess', 'npcStrikeGuess', 'areaLoopMode'];

test('catalogs claims and covers its rows in SETTINGS_TABS order', () => {
  const chapter = chapterById('catalogs');
  assert.equal(chapter.steps, CATALOGS_STEPS);
  const claimed = new Set(chapter.claims.rows);
  const inOrder = ['impacts', 'automation'].flatMap((id) => SETTINGS_TABS.find((t) => t.id === id).rows.map(rowKey)).filter((k) => claimed.has(k));
  assert.deepEqual([...chapter.claims.rows], inOrder);
  assert.deepEqual([...chapter.claims.rows], ['projectileWalls', 'stuckShots', 'dispelShatter', 'teleportTokens', 'newCreatureArrival', 'mapDistortion', 'weaponScale', 'weaponRuneFlourishes',
    'automatic', 'crossoverCatalog', 'originalNames', 'npcAbilities', 'npcAbilityGuess', 'npcStrikeGuess', 'lastingMode', 'areaLoopMode', 'catalogTokenFx', 'catalogSceneFx']);
  assert.deepEqual([...chapter.claims.surfaces], ['workspace.catalogs', 'item.animation']);
  const options = CATALOGS_STEPS.filter((s) => s.kind === 'option');
  assert.equal(options.length, 20);
  assert.deepEqual(options.map((s) => [s.row, s.field]), expectedOptions(chapter.claims.rows));
  const kinds = CATALOGS_STEPS.map((s) => s.kind);
  assert.equal(kinds[0], 'show');
  assert.equal(kinds[1], 'show');
  assert.ok(kinds.includes('setup'));
  assert.deepEqual(kinds.slice(kinds.indexOf('option')), options.map(() => 'option'), 'the options come last');
  assert.ok(kinds.indexOf('setup') > kinds.lastIndexOf('show'), 'show first, then setup');
  for (const step of CATALOGS_STEPS) assert.equal(typeof step.show, 'function');
  assert.ok(Object.isFrozen(CATALOGS_STEPS) && CATALOGS_STEPS.every(Object.isFrozen));
});

test('explain-only rows are exactly the ones that need a real cast, roll or world', () => {
  const rows = CATALOGS_STEPS.filter((s) => s.kind === 'option' && s.explainOnly).map((s) => s.field ?? s.row);
  assert.deepEqual(rows, EXPLAIN_ONLY);
});

// A world for the chapter: every element is on screen unless `missing` says otherwise, and the workspace opens from
// the Animater button.
function world({ systemId = 'pf2e', jb2a = true, sequencer = true, fxmaster = false, gmWorkspace = false, missing = () => false, workspace = null, audio = [] } = {}) {
  const sets = [], docs = [], made = [], previews = [], tracked = [], statuses = [], deleted = [];
  let loads = 0, refreshes = 0;
  const values = new Map([['weaponScale', 1.5], ['newCreatureArrival', 'summons'], ['lastingMode', 'world'], ['areaLoopMode', 'loop'], ['quality', 'balanced'], ['stuckShotsLocal', false]]);
  const actors = [];
  const api = { loadCatalogs: async () => { loads++; }, preview: async (r) => { previews.push(r); }, refreshPersistent: () => { refreshes++; } };
  const mods = new Map([
    ['animater', { id: 'animater', active: true, api }],
    ['sequencer', { id: 'sequencer', active: sequencer }],
    ['jb2a_patreon', { id: 'jb2a_patreon', active: jb2a }],
    ['fxmaster', { id: 'fxmaster', active: fxmaster }],
  ]);
  const registry = new Map([
    ['animater.quality', { choices: { full: 'Full', light: 'Light', balanced: 'Balanced', low: 'Low', off: 'Off' } }],
    ['animater.lastingMode', { choices: { world: 'W', always: 'A', turn: 'T', once: 'O' } }],
    ['animater.areaLoopMode', { choices: { loop: 'L', once: 'O', turn: 'T' } }],
  ]);
  const game = {
    user: { id: 'gm1', isGM: true },
    system: { id: systemId, documentTypes: { Actor: { character: {}, npc: {} }, Item: {} } },
    settings: { get: (ns, key) => (values.has(key) ? values.get(key) : true), settings: registry },
    modules: { get: (id) => mods.get(id), values: () => mods.values() },
    actors: { find: (fn) => actors.find(fn) },
    keybindings: { actions: new Map() },
  };
  // One element per selector, so a value set on it (a search, a filter) can be read back, with the events it got.
  const elements = new Map();
  const el = (sel) => {
    if (!elements.has(sel)) elements.set(sel, {
      sel, dataset: { id: 'entry-1' }, value: '100', checked: false, disabled: false, type: 'button', events: [],
      options: [{ value: '' }, { value: '1' }],
      getAttribute: (name) => (name === 'data-catalog-filter' ? 'rank' : name === 'data-dnd-filter' ? 'level' : null),
      hasAttribute: (name) => name === 'data-catalog-filter' || name === 'data-dnd-filter',
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 10, height: 10 }), scrollIntoView() {}, closest: () => null,
      dispatchEvent(e) { this.events.push(e.type); return true; },
    });
    return elements.get(sel);
  };
  const document = { querySelector: (sel) => (missing(sel) ? null : el(sel)), querySelectorAll: (sel) => (/ audio$/.test(sel) ? audio : []), dispatchEvent: () => true };
  const instances = new Map();
  if (gmWorkspace) instances.set('animater-workspace', { id: 'animater-workspace', rendered: true, hasFrame: true, workspace: workspace ?? { render() {} } });
  else if (workspace) instances.set('animater-workspace', { id: 'animater-workspace', rendered: false, hasFrame: true, workspace });
  const scene = {
    id: 'practice', tokens: [], walls: [], regions: [], flags: {},
    createEmbeddedDocuments: async (type, data) => {
      const out = data.map((d, i) => {
        const doc = { id: `${type}${made.length + i}`, documentName: type, ...d };
        if (type === 'Token') {
          doc.actor = actors.find((a) => a.id === d.actorId) ?? null;
          doc.delete = async () => { deleted.push(doc.name); scene.tokens.splice(scene.tokens.indexOf(doc), 1); };
        }
        return doc;
      });
      made.push(...out.map((d) => [type, d]));
      if (type === 'Token') scene.tokens.push(...out);
      if (type === 'Wall') scene.walls.push(...out);
      return out;
    },
    deleteEmbeddedDocuments: async () => [],
  };
  scene.tokens.push({ name: 'Aria', object: { control() {}, center: { x: 0, y: 0 } } }, { name: 'Brute', object: { setTarget() {}, center: { x: 0, y: 0 } } });
  const ctx = {
    scene,
    set: async (key, value) => { sets.push([key, value]); values.set(key, value); return value; },
    clock: () => {},
    doc: async (type, data) => {
      docs.push([type, data.name]);
      const a = { id: `a${docs.length}`, ...data, flags: { animater: { [PRACTICE_FLAG]: true, [PRACTICE_OWNER]: 'gm1' } }, toggleStatusEffect: async (id, o) => { statuses.push([id, o?.active]); } };
      actors.push(a);
      return a;
    },
    openSettings: async () => ({ id: 'settings', setPosition() {} }),
    track: (a) => { tracked.push(a); return a; },
    borrow: () => {},
    hold: () => {},
  };
  const over = {
    foundry: { applications: { instances } },
    CONFIG: { statusEffects: [{ id: 'frightened' }, { id: 'blinded' }] },
    canvas: { clientCoordinatesFromCanvas: (p) => p },
    Hooks: { callAll() {} },
    ui: { notifications: { info() {}, warn() {} } },
  };
  return { game, document, ctx, over, elements, el, sets, docs, made, previews, tracked, statuses, deleted, get loads() { return loads; }, get refreshes() { return refreshes; } };
}

test('its steps run on a fake hand and ctx and only write through ctx', async () => {
  const w = world();
  const { did, direct } = await withGlobals(w.over, () => runAll(CATALOGS_STEPS, { game: w.game, ctx: w.ctx, document: w.document }));
  assert.equal(direct.length, 0, 'no step calls game.settings.set itself');
  for (const [row, field] of expectedOptions(chapterById('catalogs').claims.rows)) {
    const key = field ?? row;
    if (EXPLAIN_ONLY.includes(key)) continue;
    assert.ok(w.sets.some(([k]) => k === key), `the ${key} step sets ${key} through ctx.set`);
  }
  assert.ok(w.docs.every(([type]) => type === 'Actor'), 'ctx.doc made only Actors');
  assert.equal(w.docs.filter(([, name]) => name === 'Practice wolf').length, 1, 'the wolf is made once');
  assert.equal(w.docs.filter(([, name]) => name === 'Practice scout').length, 1, 'the scout is made once');
  assert.equal(w.made.filter(([type]) => type === 'Wall').length, 1, 'the practice wall is made once');
  assert.deepEqual(w.made.find(([type]) => type === 'Wall')[1].c, [1250, 650, 1250, 1050]);
  // The scout's token goes after its demo, as the wolf's does (it stayed below Brute through the last steps): each run
  // places it afresh (its actor is made once, above) and takes it off again.
  const scouts = w.made.filter(([type, d]) => type === 'Token' && d.name === 'Practice scout').length;
  assert.ok(scouts >= 1, 'the scout token is placed');
  assert.equal(w.deleted.filter((n) => n === 'Practice scout').length, scouts, 'the scout token is taken off after each look');
  assert.deepEqual(w.made.find(([type]) => type === 'Wall')[1].flags, { animater: { material: 'dressed', age: 0, thick: 0.17 } }, 'the wall is painted');
  assert.ok(w.deleted.filter((n) => n === 'Practice wolf').length >= 2, 'the wolf goes after each look');
  assert.equal(w.loads, 1, 'the catalogs load once');
  assert.ok(w.refreshes > 0, 'lasting looks are refreshed after each lastingMode value');
  assert.ok(w.statuses.some(([id, on]) => id === 'frightened' && on === true) && w.statuses.some(([id, on]) => id === 'frightened' && on === false), 'the status goes on, then off');
  assert.ok(w.sets.some(([k, v]) => k === 'quality' && v === 'full'), 'the distortion demo turns quality to full');
  assert.ok(w.sets.some(([k, v]) => k === 'stuckShotsLocal' && v === true), 'the screen switch is turned on for its demo');
  assert.ok(w.previews.length > 0, 'stand-ins preview locally');
  assert.ok(did.some(([n, sel]) => n === 'click' && /select-spell/.test(sel)), 'a spell card is clicked');
  assert.ok(did.some(([n, sel, v]) => n === 'type' && /data-search="spells"/.test(sel) && v === 'fire'), 'fire is searched');
  assert.ok(did.some(([n, sel]) => n === 'click' && /data-action="weapon-mode"\]\[data-mode="thrown"/.test(sel)), 'thrown weapon mode');
  assert.ok(did.some(([n, sel]) => n === 'click' && /data-action="state-fade"\]\[data-choice="turn"/.test(sel)), 'lasting turn');
  assert.ok(did.some(([n, sel]) => n === 'click' && /data-action="npc-setting"\]\[data-setting="abilities"/.test(sel)), 'NPC abilities switch');
  assert.ok(did.some(([n, sel]) => n === 'click' && /copy-spell/.test(sel)), 'Customize is clicked when the workspace is the tour\'s');
  assert.ok(did.some(([n, sel]) => n === 'click' && /npc-customize/.test(sel)), 'NPC Customize is clicked when the workspace is the tour\'s');
  assertNoForbidden(did);
});

test('it never clicks Play animation, Reset or Restore', async () => {
  for (const systemId of ['pf2e', 'dnd5e', 'sf2e']) {
    const w = world({ systemId });
    const { did } = await withGlobals(w.over, () => runAll(CATALOGS_STEPS, { game: w.game, ctx: w.ctx, document: w.document }));
    assertNoForbidden(did);
  }
});

test("with the GM's own workspace open, Customize buttons are only pointed at", async () => {
  const w = world({ gmWorkspace: true });
  const { did } = await withGlobals(w.over, () => runAll(CATALOGS_STEPS, { game: w.game, ctx: w.ctx, document: w.document }));
  assert.ok(!did.some(([n, sel]) => n === 'click' && /copy-spell|npc-customize/.test(sel)));
  assert.ok(!w.tracked.some((a) => a?.id === 'animater-workspace'), "the GM's workspace is never tracked");
});

const allKeys = expectedOptions(chapterById('catalogs').claims.rows).map(([row, field]) => field ?? row);
const registry = new Map(allKeys.map((k) => [`animater.${k}`, { name: k, hint: 'h' }]));
const envOf = (systemId, more = {}) => ({ isGM: true, systemId, modules: new Set(), jb2a: true, sequencer: true, ...more });

test('dnd5e selectors', async () => {
  const w = world({ systemId: 'dnd5e' });
  const steps = chapterSteps(chapterById('catalogs'), registry, w.ctx, null, { env: envOf('dnd5e'), active: () => true });
  const says = steps.map((s) => s.say);
  for (const key of ['npcAbilities', 'npcAbilityGuess', 'npcStrikeGuess', 'crossoverCatalog', 'weaponRuneFlourishes']) assert.ok(!says.some((s) => s.startsWith(`<b>${key}</b>`)), `${key} left out`);
  assert.ok(says.some((s) => s.startsWith('<b>originalNames</b>')), 'originalNames kept on dnd5e');
  assert.ok(!says.some((s) => /NPC abilities animate too/.test(s)), 'the NPC step is left out');
  const { hand, did } = fakeHand();
  await withGlobals({ ...w.over, game: w.game, document: w.document }, async () => { for (const step of steps) await step.show(hand); });
  const clicks = did.filter(([n]) => n === 'click').map(([, s]) => s);
  assert.ok(clicks.some((s) => /data-action="dnd-select"/.test(s)), 'dnd-select');
  assert.ok(clicks.some((s) => /data-action="dnd-exclude"/.test(s)), 'dnd-exclude');
  assert.ok(clicks.some((s) => /data-action="dnd-fade"/.test(s)), 'dnd-fade');
  assert.ok(!clicks.some((s) => /select-spell|catalog-exclude|state-fade|state-flag|weapon-mode/.test(s)), 'no PF2e-only selectors');
  assert.ok(did.some(([n, sel]) => n === 'type' && /data-dnd-filter="search"/.test(sel)), 'the dnd search');
  assertNoForbidden(did);
});

test('no JB2A, no Sequencer', async () => {
  const w = world({ jb2a: false, sequencer: false });
  const steps = chapterSteps(chapterById('catalogs'), registry, w.ctx, null, { env: envOf('pf2e', { jb2a: false, sequencer: false }), active: () => true });
  assert.ok(!steps.some((s) => /animates it, with no recipe made/.test(s.say)), 'the JB2A show step is dropped');
  assert.ok(/take their art from JB2A/.test(steps[0].say), 'the stand-in show step comes first');
  const { hand, did } = fakeHand();
  await withGlobals({ ...w.over, game: w.game, document: w.document }, async () => { for (const step of steps) await step.show(hand); });
  assert.ok(!did.some(([n, sel]) => n === 'click' && /data-action="preview"\]/.test(sel) && !/recipe-preview/.test(sel)), 'On canvas is not clicked without Sequencer');
  assert.ok(w.previews.length > 0, 'the stand-ins play');
  const full = chapterSteps(chapterById('catalogs'), registry, w.ctx, null, { env: envOf('pf2e'), active: () => true });
  assert.ok(/animates it, with no recipe made/.test(full[0].say), 'with both, the real cast comes first');
  assert.ok(!full.some((s) => /take their art from JB2A/.test(s.say)), 'and the stand-in step is dropped');
});

test('a missing workspace ends the steps quietly', async () => {
  const w = world({ missing: (sel) => /#animater-workspace/.test(sel) });
  const { did, direct } = await withGlobals(w.over, () => runAll(CATALOGS_STEPS, { game: w.game, ctx: w.ctx, document: w.document }));
  assert.equal(direct.length, 0);
  assert.ok(!did.some(([n, sel]) => ['click', 'choose', 'type'].includes(n) && /#animater-workspace .*data-action="(select-|copy-|catalog-|weapon-|state-|npc-)/.test(sel)), 'nothing clicked inside a workspace that is not there');
});

// ---- Back, Replay and Stop cut a step short: Interrupted out of a pause, and every later hand call throws too.
class Interrupted extends Error {}
const bySay = (re) => CATALOGS_STEPS.find((s) => re.test(s.say ?? ''));
const fakeWs = (more = {}) => ({ renders: 0, render() { this.renders++; }, leftOutView: null, weaponMode: 'ranged', drafts: new Map(), dirty: new Set(), ...more });
// The step run with a hand that throws at the pause of `ms` and from then on; `onClick` plays the window's response.
async function cut(w, step, ms, { onClick = () => {}, onType = () => {} } = {}) {
  const { hand, did } = fakeHand();
  let dead = false;
  const guard = (fn) => async (...args) => { if (dead) throw new Interrupted(); return fn(...args); };
  const { pause, click, type, choose } = hand;
  hand.pause = guard(async (n) => { await pause(n); if (n === ms) { dead = true; throw new Interrupted(); } });
  hand.click = guard(async (sel) => { await click(sel); onClick(sel); });
  hand.type = guard(async (sel, v) => { await type(sel, v); onType(sel, v); });
  hand.choose = guard(async (sel, v) => { await choose(sel, v); w.el(sel).value = v; });
  hand.moveTo = guard(hand.moveTo);
  hand.press = guard(hand.press);
  const settings = w.game.settings, direct = [];
  settings.set = async (...a) => { direct.push(a); };
  await withGlobals({ ...w.over, game: w.game, document: w.document }, () => assert.rejects(step.show(hand, w.ctx), Interrupted));
  delete settings.set;
  return { did, direct };
}
const clicksOf = (did, re) => did.filter(([n, s]) => n === 'click' && re.test(s));

test('a cut-short Plug & play is redrawn from the settings Back put back, not clicked back twice', async () => {
  const ws = fakeWs();
  const w = world({ workspace: ws });
  const { did, direct } = await cut(w, bySay(/^Plug & play/), 1200);
  assert.equal(clicksOf(did, /data-action="catalog-auto"/).length, 1, 'pressed once, never pressed back by a dead hand');
  assert.ok(ws.renders >= 1, 'the workspace is redrawn from the restored settings');
  assert.equal(direct.length, 0);
});

test('after Stop, a cut-short step leaves the window to the tour end', async () => {
  const ws = fakeWs();
  const w = world({ workspace: ws });
  w.ctx.hold = () => { throw new Interrupted(); };
  await cut(w, bySay(/^Token motion and sounds/), 900);
  assert.equal(ws.renders, 0, 'no redraw once the play has stopped');
});

test('the left-out view and the catalog switches are put back when the ⊘ step is cut short', async () => {
  const ws = fakeWs({ page: 'spells' });
  const w = world({ workspace: ws, missing: (sel) => /data-plug-mode="all"/.test(sel) });
  const { did } = await cut(w, bySay(/Leave one out/), 1400, { onClick: (sel) => { if (/catalog-left-out/.test(sel)) ws.leftOutView = 'spells'; } });
  assert.equal(clicksOf(did, /catalog-left-out/).length, 1);
  assert.equal(ws.leftOutView, null, 'the left-out view is off again');
  assert.ok(ws.renders >= 1);
});

test('a cut-short filter goes back to what it showed', async () => {
  const w = world({ workspace: fakeWs() });
  const sel = '#animater-workspace select[data-catalog-filter="rank"]';
  w.el('#animater-workspace select[data-catalog-filter]').value = '';
  w.el(sel).value = '';
  await cut(w, bySay(/^Filters and search/), 1500);
  assert.equal(w.el(sel).value, '', 'the rank filter is back to every rank');
  assert.deepEqual(w.el(sel).events.slice(-2), ['input', 'change'], 'as the window hears its own input');
});

test("the GM's own search and filter are kept", async () => {
  const ws = fakeWs();
  const w = world({ gmWorkspace: true, workspace: ws, jb2a: false, sequencer: false });
  const search = '#animater-workspace input[data-search="spells"]';
  w.el(search).value = 'heal';
  await cut(w, bySay(/take their art from JB2A/), 1800, { onType: (sel, v) => { w.el(sel).value = v; } });
  assert.equal(w.el(search).value, 'heal', 'the search is put back after a cut-short step');
  const filter = '#animater-workspace select[data-catalog-filter="rank"]';
  w.el('#animater-workspace select[data-catalog-filter]').value = '1';
  w.el(filter).value = '1';
  w.el(filter).options = [{ value: '' }, { value: '1' }, { value: '2' }];
  w.el('#animater-workspace select[data-catalog-filter]').options = w.el(filter).options;
  const { did } = fakeHand();
  await withGlobals({ ...w.over, game: w.game, document: w.document }, async () => {
    const { hand } = fakeHand();
    hand.choose = async (sel, v) => { did.push(['choose', sel, v]); w.el(sel).value = v; };
    await bySay(/^Filters and search/).show(hand, w.ctx);
  });
  assert.deepEqual(did.map(([, , v]) => v), ['2', '1'], 'another rank, then the GM\'s own');
  assert.equal(w.el(filter).value, '1');
});

test('the weapon mode is put back, cut short or not', async () => {
  const ws = fakeWs();
  const w = world({ workspace: ws });
  await cut(w, bySay(/^Weapons play as/), 700, { onClick: (sel) => { const m = /data-mode="(\w+)"/.exec(sel); if (m) ws.weaponMode = m[1]; } });
  assert.equal(ws.weaponMode, 'ranged');
  const ws2 = fakeWs();
  const w2 = world({ workspace: ws2 });
  const step = CATALOGS_STEPS.find((s) => s.row === 'weaponScale');
  await withGlobals({ ...w2.over, game: w2.game, document: w2.document }, async () => {
    const { hand } = fakeHand();
    const click = hand.click;
    hand.click = async (sel) => { await click(sel); const m = /data-mode="(\w+)"/.exec(sel); if (m) ws2.weaponMode = m[1]; };
    await step.show(hand, w2.ctx);
  });
  assert.equal(ws2.weaponMode, 'ranged', 'weaponScale puts the mode back after its melee look');
});

test('a cut-short condition step and its Lasting choice are redrawn, and a finished one ends on the choice it had', async () => {
  const ws = fakeWs();
  const w = world({ workspace: ws });
  w.el('#animater-workspace [data-action="state-fade"][aria-pressed="true"]').dataset = { choice: 'turn' };
  const { did } = await cut(w, bySay(/^Conditions choose/), 700);
  assert.equal(clicksOf(did, /state-fade/).length, 1);
  assert.ok(ws.renders >= 1);
  const w2 = world({ workspace: fakeWs() });
  w2.el('#animater-workspace [data-action="state-fade"][aria-pressed="true"]').dataset = { choice: 'turn' };
  const { hand, did: did2 } = fakeHand();
  await withGlobals({ ...w2.over, game: w2.game, document: w2.document }, () => bySay(/^Conditions choose/).show(hand, w2.ctx));
  const fades = clicksOf(did2, /state-fade/).map(([, s]) => /data-choice="(\w+)"/.exec(s)[1]);
  assert.deepEqual(fades, ['once', 'turn', 'lasting', 'turn']);
  assert.equal(clicksOf(did2, /state-flag/).length, 2, 'flagged, then unflagged');
});

test('a Listen cue stops with the step', async () => {
  const paused = [];
  const audio = [{ pause() { paused.push(1); } }];
  const w = world({ workspace: fakeWs(), audio });
  await cut(w, bySay(/^Each entry previews/), 1500);
  assert.equal(paused.length, 1);
});

// ---- Replay while the cut-short run still sleeps: the engine starts the new run after its lead, and the old run's
// finally only lands when its pause wakes, in the middle of the new one.
// A hand whose pause of `ms` waits until released: release(true) wakes it with Interrupted (and kills the hand),
// release(false) lets it go on.
function heldHand(ms, onClick = () => {}, onChoose = () => {}) {
  const { hand, did } = fakeHand();
  let dead = false, wake, reached;
  const at = new Promise((r) => { reached = r; });
  const guard = (fn) => async (...args) => { if (dead) throw new Interrupted(); return fn(...args); };
  const { pause, click, choose } = hand;
  hand.pause = guard(async (n) => {
    await pause(n);
    if (n !== ms || wake) return;
    const cut = await new Promise((r) => { wake = r; reached(); });
    if (cut) { dead = true; throw new Interrupted(); }
  });
  hand.click = guard(async (sel) => { await click(sel); onClick(sel); });
  hand.choose = guard(async (sel, v) => { await choose(sel, v); onChoose(sel, v); });
  hand.moveTo = guard(hand.moveTo);
  hand.press = guard(hand.press);
  return { hand, did, at, release: (cut) => wake(cut) };
}

test('Replay over a sleeping run: weapon mode and filter both end on the one baseline, and the stale redraw is skipped', async () => {
  // The weapon mode.
  const ws = fakeWs();
  const w = world({ workspace: ws });
  const mode = (sel) => { const m = /data-mode="(\w+)"/.exec(sel); if (m) ws.weaponMode = m[1]; };
  const step = bySay(/^Weapons play as/);
  await withGlobals({ ...w.over, game: w.game, document: w.document }, async () => {
    const old = heldHand(700, mode);
    const first = step.show(old.hand, w.ctx).catch((e) => e);
    await old.at;
    assert.equal(ws.weaponMode, 'thrown', 'the old run changed it and sleeps');
    const replay = heldHand(900, mode);
    const second = step.show(replay.hand, w.ctx);
    await replay.at;
    old.release(true);
    assert.ok((await first) instanceof Interrupted);
    assert.equal(ws.weaponMode, 'ranged', 'the late finally puts the baseline back mid-replay');
    ws.weaponMode = 'melee';
    replay.release(false);
    await second;
  });
  assert.equal(ws.weaponMode, 'ranged', 'the replay ends on the same baseline, not on what the old run left');

  // The filter.
  const w2 = world({ workspace: fakeWs() });
  const general = '#animater-workspace select[data-catalog-filter]', sel = '#animater-workspace select[data-catalog-filter="rank"]';
  w2.el(general).value = '';
  w2.el(sel).value = '';
  const set = (s, v) => { w2.el(s).value = v; w2.el(general).value = v; };
  const filter = bySay(/^Filters and search/);
  await withGlobals({ ...w2.over, game: w2.game, document: w2.document }, async () => {
    const old = heldHand(1500, () => {}, set);
    const first = filter.show(old.hand, w2.ctx).catch((e) => e);
    await old.at;
    assert.equal(w2.el(sel).value, '1');
    const replay = heldHand(1500, () => {}, set);
    const second = filter.show(replay.hand, w2.ctx);
    await replay.at;
    old.release(true);
    await first;
    set(sel, '1');
    replay.release(false);
    await second;
    assert.deepEqual(replay.did.filter(([n]) => n === 'choose').map(([, , v]) => v), ['1', ''], 'the replay chose against the baseline, not the old run\'s rank');
  });
  assert.equal(w2.el(sel).value, '', 'every rank again');

  // The stale redraw.
  const ws3 = fakeWs();
  const w3 = world({ workspace: ws3 });
  const plug = bySay(/^Plug & play/);
  await withGlobals({ ...w3.over, game: w3.game, document: w3.document }, async () => {
    const old = heldHand(1200);
    const first = plug.show(old.hand, w3.ctx).catch((e) => e);
    await old.at;
    const replay = heldHand(1200);
    const second = plug.show(replay.hand, w3.ctx);
    await replay.at;
    old.release(true);
    await first;
    replay.release(false);
    await second;
  });
  assert.equal(ws3.renders, 0, 'the stale run does not redraw over the replay');
});

test('captions', () => {
  assertCaptions(CATALOGS_STEPS);
});

// Seen live (the user's report): the Weapon effect size hits played under the settings window with the weapon catalog
// stacked behind it, over the map.
function withWindows(w) {
  const instances = w.over.foundry.applications.instances;
  const wsEl = { style: { visibility: '' } }, setEl = { style: { visibility: '' } };
  instances.get('animater-workspace').element = wsEl;
  const settings = { id: 'settings', rendered: true, hasFrame: true, element: setEl, setPosition() {} };
  instances.set('settings', settings);
  w.ctx.openSettings = async () => settings;
  const seen = [];
  const api = w.game.modules.get('animater').api, preview = api.preview;
  api.preview = async (r) => { seen.push({ workspace: wsEl.style.visibility, settings: setEl.style.visibility }); return preview(r); };
  return { wsEl, setEl, seen };
}

test('Weapon effect size: the hits play with the settings window and the weapon catalog both hidden', async () => {
  const w = world({ jb2a: false, gmWorkspace: true });
  const { wsEl, setEl, seen } = withWindows(w);
  const step = CATALOGS_STEPS.find((s) => s.row === 'weaponScale');
  const { hand, did } = fakeHand();
  await withGlobals({ ...w.over, game: w.game, document: w.document }, () => step.show(hand, w.ctx));
  assert.ok(did.some(([n, sel]) => n === 'click' && /data-page="weapons"/.test(sel)), 'the weapon catalog is opened for it');
  assert.equal(seen.length, 2, 'a hit after each size');
  assert.ok(seen.every((v) => v.workspace === 'hidden' && v.settings === 'hidden'), 'no window over the map while a hit plays');
  assert.equal(wsEl.style.visibility, '', 'the workspace back after the demo');
  assert.equal(setEl.style.visibility, '', 'the settings back after the demo');
});

test('a demo about the workspace itself keeps it up; one on the map hides it', async () => {
  const w = world({ jb2a: false, gmWorkspace: true });
  const { wsEl } = withWindows(w);
  const during = [];
  const step = CATALOGS_STEPS.find((s) => s.row === 'crossoverCatalog');
  const { hand } = fakeHand();
  const pause = hand.pause;
  hand.pause = async (n) => { during.push(wsEl.style.visibility); return pause(n); };
  await withGlobals({ ...w.over, game: w.game, document: w.document }, () => step.show(hand, w.ctx));
  assert.ok(during.length > 0 && during.every((v) => v === ''), 'the borrowed pages show in the workspace beside the settings');
});

test('option steps frame the wall, and the creature a demo places', async () => {
  const w = world({ jb2a: false });
  const pans = [];
  w.over.canvas = { ...w.over.canvas, scene: { id: 'practice' }, animatePan: async (t) => { pans.push(t); }, stage: { scale: { x: 1 } } };
  w.ctx.scene.grid = { size: 100 };
  const lasting = CATALOGS_STEPS.find((s) => s.row === 'lastingMode');
  const { hand } = fakeHand();
  await withGlobals({ ...w.over, game: w.game, document: w.document, innerWidth: 1600, innerHeight: 900 }, () => lasting.show(hand, w.ctx));
  assert.ok(pans.length >= 1, 'the camera frames the field');
  // The scout's square (15, 11) is in what is framed: the box's centre moves below the tokens' row.
  assert.ok(pans.every((p) => p.y > 850), 'framed down to the scout, not only the tokens');
});

test('a step clears the notice an earlier step left in the workspace', async () => {
  const ws = fakeWs({ message: 'Removed from plug & play.' });
  const w = world({ workspace: ws, gmWorkspace: true });
  const { hand } = fakeHand();
  await withGlobals({ ...w.over, game: w.game, document: w.document }, () => bySay(/Filters and search/).show(hand, w.ctx));
  assert.equal(ws.message, '');
});

test('catalog previews say JB2A shows their art, and still point at the buttons without it', () => {
  for (const re of [/Each entry previews/, /Customize copies/]) {
    const s = bySay(re);
    assert.equal(s.needs((id) => id === 'jb2a_patreon'), true);
    assert.equal(s.needs(() => false), false);
    assert.equal(s.showWithout, true);
    assert.match(s.without, /JB2A/);
  }
});
