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
function world({ systemId = 'pf2e', jb2a = true, sequencer = true, fxmaster = false, gmWorkspace = false, missing = () => false } = {}) {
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
  const el = (sel) => ({
    sel, dataset: { id: 'entry-1' }, value: '100', checked: false, disabled: false, type: 'button',
    options: [{ value: '' }, { value: '1' }],
    getAttribute: (name) => (name === 'data-catalog-filter' ? 'rank' : name === 'data-dnd-filter' ? 'level' : null),
    hasAttribute: (name) => name === 'data-catalog-filter' || name === 'data-dnd-filter',
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 10, height: 10 }), scrollIntoView() {}, closest: () => null,
  });
  const document = { querySelector: (sel) => (missing(sel) ? null : el(sel)), querySelectorAll: () => [], dispatchEvent: () => true };
  const instances = new Map();
  if (gmWorkspace) instances.set('animater-workspace', { id: 'animater-workspace', rendered: true, hasFrame: true, workspace: { render() {} } });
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
  return { game, document, ctx, over, sets, docs, made, previews, tracked, statuses, deleted, get loads() { return loads; }, get refreshes() { return refreshes; } };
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
  assert.equal(w.made.filter(([type, d]) => type === 'Token' && d.name === 'Practice scout').length, 1, 'the scout token is made once');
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

test('captions', () => {
  assertCaptions(CATALOGS_STEPS);
});
