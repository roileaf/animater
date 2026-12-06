import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chapterById } from '../../scripts/tours/chapters.mjs';
import { TOKENSHADE_STEPS } from '../../scripts/tours/chapter-tokenshade.mjs';
import { chapterSteps } from '../../scripts/shell/tour-chapter.mjs';
import { fakeHand, fakeWorkspace, expectedOptions, assertCaptions, assertNoForbidden, withGlobals } from '../helpers/tour-chapter-checks.mjs';

const RECENT_KEY = 'animater.tokenshadeHudRecent';

// The Tokenshade studio as the steps see it.
function fakeStudio(more = {}) {
  return {
    library: 'tokenshade', search: '', draft: null, live: null, background: 'map', zoom: 1, openGroups: new Set(), tether: 'rope', status: '',
    stopped: 0, stop() { this.stopped++; }, ...more,
  };
}

// A world for the chapter: a practice scene whose embedded documents record their writes, practice actors made through
// ctx.doc, a canvas with a Token HUD, a workspace (the GM's own, or one the tour opens), and a fake localStorage.
function world({ gmWorkspace = false, pf2e = true, foreign = false, recent = '["tokenshade|Gm look"]' } = {}) {
  const writes = [], docs = [], sets = [], tracked = [], borrowed = [], held = [], binds = [], previews = [];
  const values = new Map();
  let ids = 0;
  const scene = {
    id: 'practice', tokens: [], lights: [], regions: [], environment: { darknessLevel: 0 }, flags: {},
    async update(data) { writes.push(['scene', 'update', data]); if ('environment.darknessLevel' in data) this.environment.darknessLevel = data['environment.darknessLevel']; },
    async createEmbeddedDocuments(type, list) {
      writes.push(['scene', `create${type}`, list]);
      const made = list.map((d) => (type === 'Token' ? token(d) : { ...d, id: `d${ids++}`, parent: scene }));
      const into = { Token: scene.tokens, AmbientLight: scene.lights, Region: scene.regions }[type];
      into?.push(...made);
      return made;
    },
    async deleteEmbeddedDocuments(type, list) {
      writes.push(['scene', `delete${type}`, list]);
      const from = { AmbientLight: 'lights', Region: 'regions', Token: 'tokens' }[type];
      scene[from] = scene[from].filter((d) => !list.includes(d.id));
    },
  };
  const actors = new Map();
  function actor(data) {
    const a = {
      id: `a${ids++}`, ...data, statuses: new Set(), system: { attributes: { hp: { value: 20, max: 20 } } },
      async toggleStatusEffect(id, { active }) { writes.push(['actor', 'status', id, active]); if (active) this.statuses.add(id); else this.statuses.delete(id); },
      async update(change) { writes.push(['actor', 'update', change]); if ('system.attributes.hp.value' in change) this.system.attributes.hp.value = change['system.attributes.hp.value']; },
      ...(pf2e ? {
        async increaseCondition(id) { writes.push(['actor', 'increase', id]); this.statuses.add(id); },
        async decreaseCondition(id, o) { writes.push(['actor', 'decrease', id, o?.forceRemove]); this.statuses.delete(id); },
      } : {}),
    };
    actors.set(a.id, a);
    return a;
  }
  function token(data) {
    const t = {
      id: `t${ids++}`, x: 0, y: 0, light: { dim: 0, bright: 0 }, flags: {}, ...data, parent: scene,
      get actor() { return actors.get(this.actorId) ?? null; },
      async update(change) { writes.push(['token', t.name, change]); for (const [k, v] of Object.entries(change)) t[k] = k === 'light' ? { ...t.light, ...v } : v; },
      async setFlag(ns, key, value) { writes.push(['token', t.name, { flag: key, value }]); ((t.flags[ns] ??= {}))[key] = value; },
      async unsetFlag(ns, key) { writes.push(['token', t.name, { unflag: key }]); delete t.flags[ns]?.[key]; },
      async delete() { writes.push(['token', t.name, 'delete']); },
    };
    t.object = { document: t, control() { canvas.tokens.controlled = foreign ? [t.object, stranger] : [t.object]; }, setTarget() {} };
    return t;
  }
  const stranger = { document: { id: 'gm-token', parent: { id: 'gm-scene' } } };
  const aria = token({ name: 'Aria', actorId: actor({ name: 'Aria' }).id }), brute = token({ name: 'Brute', actorId: actor({ name: 'Brute' }).id });
  scene.tokens.push(aria, brute);

  const w = Object.assign(fakeWorkspace(), { page: 'recipes', selected: null, studio: false, isStudio() { return false; }, recipe() { return null; } });
  if (gmWorkspace) {
    Object.assign(w, { page: 'tokenshade', message: 'GM note' });
    w.tokenshadeStudio = fakeStudio({ library: 'tokenshade-custom', search: 'glow', draft: { kind: 'tokenfx', fxLibrary: 'tokenshade-custom', fxPreset: 'My glow' }, openGroups: new Set(['Looks']), tether: 'chain', background: 'dark', zoom: 1.4 });
  }
  const elements = new Map();
  const el = (sel) => {
    if (!elements.has(sel)) elements.set(sel, {
      sel, dataset: {}, value: '', open: false, events: [], textContent: '',
      options: [{ value: '' }, { value: 'glow' }, { value: 'blur' }],
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 10 }), scrollIntoView() {}, closest: () => null,
      dispatchEvent(e) { this.events.push(e.type); return true; },
      click() {
        this.events.push('click');
        if (sel === '[data-animater-hud="tokenshade"]') state.palette = !state.palette;
        // Apply to selected tokens, as the studio would: a look in each selected token's flags.
        if (/studio-apply"]$/.test(sel)) for (const t of canvas.tokens.controlled) void t.document.setFlag?.('animater', 'appliedLooks', [{ id: 'look-2', name: 'Applied', stage: {} }]);
      },
    });
    return elements.get(sel);
  };
  const store = new Map(recent === null ? [] : [[RECENT_KEY, recent]]);
  const localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  // The palette's looks, and its chips once a look is on Aria.
  const looks = ['tokenshade|Dragon Wings', 'tokenshade|Fiendish Wings', 'tokenshade|Feathered Wings'].map((k) => Object.assign(el(`look ${k}`), { dataset: { tsApply: k } }));
  const document = {
    querySelector: (sel) => {
      if (/\[data-ts-palette\]$/.test(sel) && !state.palette) return null;
      if (/\[data-ts-remove/.test(sel) && !aria.flags.animater?.appliedLooks) return null;
      return el(sel);
    },
    querySelectorAll: (sel) => {
      if (/\[data-ts-palette\] \[data-ts-apply\]$/.test(sel)) return looks;
      if (/\[data-ts-palette\] \[data-ts-remove\]$/.test(sel)) return (aria.flags.animater?.appliedLooks ?? []).map((l) => ({ dataset: { tsRemove: l.id }, textContent: l.name }));
      if (/details\[data-studio-group\]$/.test(sel)) return ['Body forms', 'Transitions', 'Follows the game'].map((g) => ({ dataset: { studioGroup: g } }));
      return [];
    },
    dispatchEvent: () => true,
  };
  const state = { palette: false };
  w.root = document;
  const instances = new Map([['animater-workspace', { id: 'animater-workspace', rendered: gmWorkspace, hasFrame: true, workspace: w }]]);
  const mods = new Map([['animater', { id: 'animater', active: true, api: { preview: async (r) => { previews.push(r); }, refreshPersistent: async () => {} } }]]);
  const game = {
    user: { id: 'gm1', isGM: true },
    system: { id: pf2e ? 'pf2e' : 'dnd5e', documentTypes: { Actor: { npc: {} } } },
    settings: { get: (ns, key) => (values.has(key) ? values.get(key) : key.endsWith('Local') ? false : true), settings: new Map() },
    modules: { get: (id) => mods.get(id), values: () => mods.values() },
    keybindings: { actions: new Map() },
    actors: { find: () => undefined },
  };
  const canvas = {
    clientCoordinatesFromCanvas: (p) => p,
    tokens: { controlled: [], hud: { object: null, bind(o) { binds.push(o); this.object = o; }, async close() { binds.push('close'); this.object = null; } } },
  };
  const ctx = {
    scene,
    set: async (key, value) => { sets.push([key, value]); values.set(key, value); return value; },
    clock: (v) => { writes.push(['clock', v]); },
    doc: async (type, data) => { docs.push(type); return actor(data); },
    openSettings: async () => ({ setPosition() {} }),
    track: (a) => { tracked.push(a); return a; },
    borrow: (fn) => { borrowed.push(fn); },
    hold: (key, holder) => { held.push([key, holder]); },
  };
  const over = { foundry: { applications: { instances } }, canvas, Hooks: { callAll() {} }, ui: {}, localStorage, CONFIG: { statusEffects: [{ id: 'blinded' }, { id: 'frightened' }] } };
  return { w, game, document, ctx, over, el, elements, writes, docs, sets, tracked, borrowed, held, binds, previews, store, scene, aria, state, canvas };
}

// A hand whose clicks and chooses change the studio, the HUD and localStorage the way the real windows would.
function studioHand(x) {
  const { hand, did } = fakeHand();
  const { click, choose } = hand;
  const studio = () => (x.w.tokenshadeStudio ??= fakeStudio());
  hand.click = async (sel) => {
    await click(sel);
    let m;
    if (/data-page="tokenshade"/.test(sel)) { studio(); x.w.page = 'tokenshade'; }
    if ((m = /studio-library"\]\[data-library="([\w-]+)"/.exec(sel))) Object.assign(studio(), { library: m[1], draft: null });
    if (/studio-pick/.test(sel)) studio().draft = { kind: 'tokenfx', fxLibrary: 'tokenshade', fxPreset: 'Picked' };
    if (/studio-shuffle/.test(sel)) studio().draft = { ...studio().draft, fxLayers: [{ filterType: 'glow' }] };
    if (/studio-import-open/.test(sel)) studio().importing = !studio().importing;
    if ((m = /studio-tether"\]\[data-style="(\w+)"/.exec(sel))) studio().tether = m[1];
    if (/> summary$/.test(sel)) { const g = /data-studio-group="([^"]+)"/.exec(sel); if (g) studio().openGroups.add(g[1]); }
    if (/fx-preset-save/.test(sel)) x.w.message = 'Saved “Practice look” to My presets.';
    if (/fx-preset-save/.test(sel)) Object.assign(studio(), { library: 'tokenshade-custom', draft: { kind: 'tokenfx', fxLibrary: 'tokenshade-custom', fxPreset: 'Practice look' } });
    if (sel === '[data-animater-hud="tokenshade"]') x.state.palette = !x.state.palette;
    if ((m = /\[data-ts-apply="([^"]+)"\]/.exec(sel))) {
      x.over.localStorage.setItem(RECENT_KEY, JSON.stringify([m[1]]));
      await x.aria.setFlag('animater', 'appliedLooks', [{ id: 'look-1', name: m[1].split('|')[1], stage: {} }]);
    }
    if (/\[data-ts-remove="look-1"\]/.test(sel)) await x.aria.unsetFlag('animater', 'appliedLooks');
    if (/studio-unapply/.test(sel)) for (const t of x.canvas.tokens.controlled) await t.document.unsetFlag?.('animater', 'appliedLooks');
  };
  hand.choose = async (sel, v) => {
    await choose(sel, v);
    const m = /data-studio-live="(\w+)"/.exec(sel);
    if (m) (studio().live ??= {})[m[1]] = Number(v);
  };
  return { hand, did };
}
const envOf = (systemId = 'pf2e') => ({ isGM: true, systemId, modules: new Set(), jb2a: true, sequencer: true });
const stepsFor = (x) => chapterSteps(chapterById('tokenshade'), new Map(), x.ctx, null, { env: envOf(x.game.system.id), active: () => true });
// Each step shown twice (as Replay would).
async function play(x, steps = stepsFor(x)) {
  const { hand, did } = studioHand(x);
  const direct = [];
  x.game.settings.set = async (...a) => { direct.push(a); };
  await withGlobals({ ...x.over, game: x.game, document: x.document }, async () => {
    for (const step of steps) for (let i = 0; i < 2; i++) await step.show(hand, x.ctx);
  });
  delete x.game.settings.set;
  return { did, direct };
}
const clicks = (did, re) => did.filter(([n, s]) => n === 'click' && typeof s === 'string' && re.test(s));
const applied = (x) => x.el('#animater-workspace [data-action="studio-apply"]').events.includes('click');
const studioView = (s) => ({ library: s.library, search: s.search, draft: s.draft, live: s.live, background: s.background, zoom: s.zoom, openGroups: [...s.openGroups], tether: s.tether, importing: !!s.importing });

test('claims and covers the look tab in order', () => {
  const chapter = chapterById('tokenshade');
  assert.equal(chapter.steps, TOKENSHADE_STEPS);
  const options = TOKENSHADE_STEPS.filter((s) => s.kind === 'option');
  assert.deepEqual(options.map((s) => [s.row, s.field]), expectedOptions(chapter.claims.rows));
  assert.equal(options.length, 23, '17 rows and 6 extras');
  const kinds = TOKENSHADE_STEPS.map((s) => s.kind);
  assert.equal(kinds[0], 'show');
  assert.deepEqual(kinds.slice(1, 8), Array(7).fill('setup'));
  assert.deepEqual(kinds.slice(8), options.map(() => 'option'), 'the options come last');
  for (const step of TOKENSHADE_STEPS) assert.equal(typeof step.show, 'function');
  assert.ok(Object.isFrozen(TOKENSHADE_STEPS) && TOKENSHADE_STEPS.every(Object.isFrozen));
});

test('the HUD, the studio and the layer editor carry the tour hooks', () => {
  const hud = readFileSync(new URL('../../scripts/ui/tokenshade-hud.mjs', import.meta.url), 'utf8');
  assert.match(hud, /button\.dataset\.animaterHud = 'tokenshade';/);
  assert.match(hud, /palette\.dataset\.tsPalette = '';/);
  const studio = readFileSync(new URL('../../scripts/ui/tokenshade-studio.mjs', import.meta.url), 'utf8');
  assert.equal(studio.match(/<div class="an-work an-studio-work" data-studio-page>/g)?.length, 2, 'both the presets and the Travel tab');
  assert.match(studio, /<details data-studio-group="Travel looks" open>/);
  const editor = readFileSync(new URL('../../scripts/ui/token-fx-editor.mjs', import.meta.url), 'utf8');
  assert.match(editor, /<details class="an-fx-editor" data-fx-editor /);
  assert.ok(studio.includes('.replace("<details class=\\"an-fx-editor\\"", "<details class=\\"an-fx-editor\\" open")'), 'the studio still opens the editor');
});

test('the studio fields the chapter puts back are still the studio\'s own', () => {
  const src = readFileSync(new URL('../../scripts/ui/tokenshade-studio.mjs', import.meta.url), 'utf8');
  for (const field of ['library', 'search', 'draft', 'live', 'background', 'zoom', 'openGroups', 'groupsTouched', 'tether', 'importing', 'status']) {
    assert.match(src, new RegExp(`this\\.${field}\\b`), `TokenshadeStudio uses this.${field}`);
  }
  assert.match(src, /^\s*stop\(\) \{/m);
  const workspace = readFileSync(new URL('../../scripts/ui/workspace.mjs', import.meta.url), 'utf8');
  assert.ok(workspace.includes('(this.tokenshadeStudio ??= new TokenshadeStudio(this))'), 'the workspace keeps its studio as tokenshadeStudio');
  const main = readFileSync(new URL('../../scripts/main.mjs', import.meta.url), 'utf8');
  assert.match(main, /saveTokenFxPreset:async\(name,layers\)=>\{[^}]*await game\.settings\.set\(ID,'tokenFxPresets'/, 'Save as my preset goes through game.settings.set, which the tour layers');
});

test('runs on fakes, writes only through ctx', async () => {
  const x = world();
  const { did, direct } = await play(x);
  assert.equal(direct.length, 0, 'no step calls game.settings.set itself');
  assert.ok(x.docs.length > 0 && x.docs.every((t) => t === 'Actor'), 'ctx.doc only makes practice actors');
  for (const [kind, target] of x.writes) {
    if (kind === 'token') assert.ok(x.scene.tokens.some((t) => t.name === target), `a write to ${target}, not a practice token`);
    else assert.ok(['scene', 'actor', 'clock'].includes(kind), kind);
  }
  assert.ok(x.writes.some(([k, a, d]) => k === 'scene' && a === 'update' && d['environment.darknessLevel'] === 0.8), 'darkness on the practice scene');
  assert.ok(x.writes.some(([k, a, l]) => k === 'scene' && a === 'createAmbientLight' && l[0].config.color === '#ff3018'), 'a red light');
  assert.ok(x.writes.some(([k, a, l]) => k === 'scene' && a === 'createRegion' && l[0].flags.animater.tokenshade), 'a region with a look');
  assert.ok(x.writes.some(([k, n, c]) => k === 'token' && n === 'Practice scout' && c.light?.animation?.type === 'torch'), 'the scout holds a torch');
  assert.ok(x.scene.tokens.some((t) => t.name === 'Practice fire elemental'), 'the fire elemental');
  assert.ok(x.writes.some(([k, a, id]) => k === 'actor' && a === 'increase' && id === 'frightened'), 'Frightened raised (PF2e)');
  assert.ok(x.writes.some(([k, a, c]) => k === 'actor' && a === 'update' && c['system.attributes.hp.value'] === 5), 'the scout hurt');
  assert.ok(x.writes.some(([k, v]) => k === 'clock' && v.weather?.id === 'rain'), 'rain on the tour clock');
  // Show: a look on Aria.
  assert.ok(x.previews.some((r) => r.stages[0].kind === 'tokenfx' && r.stages[0].fxPreset === 'Dragon Wings'), 'the first preset of the first group');
  // HUD.
  assert.ok(x.binds.includes(x.aria.object), 'the HUD bound to Aria');
  assert.ok(x.binds.includes('close'), 'and closed again');
  assert.ok(clicks(did, /^\[data-animater-hud="tokenshade"\]$/).length >= 1);
  assert.ok(clicks(did, /\[data-ts-apply="tokenshade\|Feathered Wings"\]/).length >= 1, 'the third look');
  assert.ok(clicks(did, /\[data-ts-remove="look-1"\]/).length >= 1, 'its chip takes it off');
  // Studio.
  for (const lib of ['tokenshade-region', 'tokenshade-custom', 'travel', 'tokenshade']) assert.ok(clicks(did, new RegExp(`data-library="${lib}"`)).length >= 1, lib);
  assert.ok(clicks(did, /details\[data-studio-group="Transitions"\] \[data-action="studio-pick"\]/).length >= 1, 'the second group\'s first preset');
  assert.ok(clicks(did, /details\[data-studio-group="Follows the game"\] \[data-action="studio-pick"\]/).length >= 1);
  const live = did.filter(([n, s]) => n === 'choose' && /data-studio-live="hpLost"/.test(s)).map(([, , v]) => v);
  assert.deepEqual(live.slice(0, 2), ['0.8', '0']);
  assert.ok(applied(x) && clicks(did, /studio-unapply/).length >= 1);
  assert.ok(!clicks(did, /studio-add|studio-canvas"/).length, 'Add to animation and Preview on the canvas are only pointed at');
  assert.ok(clicks(did, /studio-shuffle/).length >= 4, 'twice, twice over');
  assert.ok(clicks(did, /studio-import-open/).length >= 2, 'opened and closed');
  assert.ok(!clicks(did, /"studio-import"\]/).length, 'nothing imported');
  assert.ok(did.some(([n, s, v]) => n === 'choose' && /select\[data-key="__add"\]/.test(s) && v === 'glow'), 'the second option of Add layer');
  assert.ok(did.some(([n, s, v]) => n === 'type' && /data-fx-preset-name="studio"/.test(s) && v === 'Practice look'));
  assert.ok(clicks(did, /fx-preset-save"\]\[data-index="studio"\]/).length >= 1);
  assert.ok(clicks(did, /studio-tether"\]\[data-style="rope"\]/).length >= 1 && clicks(did, /studio-tether"\]\[data-style="vine"\]/).length >= 1);
  assert.ok(x.tracked.some((a) => a?.id === 'animater-workspace'), 'a workspace the tour opened closes with it');
  // Practice tokens carry no look at the end of the run.
  for (const t of x.scene.tokens) assert.equal(t.flags.animater?.appliedLooks, undefined, `${t.name} has no look left`);
  assertNoForbidden(did);
});

test('the GM\'s studio is back as it was after every step and at the end', async () => {
  const x = world({ gmWorkspace: true });
  const before = structuredClone(studioView(x.w.tokenshadeStudio));
  await play(x);
  assert.deepEqual(studioView(x.w.tokenshadeStudio), before);
  assert.equal(x.w.message, 'GM note', 'Saved to My presets does not linger');
  assert.ok(!x.tracked.some((a) => a?.id === 'animater-workspace'), "the GM's workspace is never tracked");
  await withGlobals({ ...x.over, game: x.game, document: x.document }, () => { for (const fn of x.borrowed) fn(); });
  assert.deepEqual(studioView(x.w.tokenshadeStudio), before);
  assert.equal(x.w.message, 'GM note');
});

test('a studio the tour made goes with the tour', async () => {
  const x = world({ gmWorkspace: true });
  delete x.w.tokenshadeStudio;
  x.w.page = 'flash';
  await play(x);
  const made = x.w.tokenshadeStudio;
  assert.ok(made, 'made by the visit');
  await withGlobals({ ...x.over, game: x.game, document: x.document }, () => { for (const fn of x.borrowed) fn(); });
  assert.equal(x.w.tokenshadeStudio, undefined);
  assert.ok(made.stopped >= 1, 'its preview stopped');
});

test('the HUD\'s recent list in localStorage is put back', async () => {
  for (const recent of ['["tokenshade|Gm look"]', null]) {
    const x = world({ recent });
    await play(x);
    assert.notEqual(x.store.get(RECENT_KEY) ?? null, recent, 'the HUD click changed it');
    await withGlobals({ ...x.over, game: x.game, document: x.document }, () => { for (const fn of x.borrowed) fn(); });
    assert.equal(x.store.get(RECENT_KEY) ?? null, recent);
  }
});

test('Apply is only pointed at when a token that is not practice is selected', async () => {
  const x = world({ foreign: true });
  const { did } = await play(x);
  assert.ok(!applied(x));
  assert.ok(did.some(([n]) => n === 'moveTo'), 'pointed at instead');
});

test('never clicks studio-share or studio-tether-canvas', async () => {
  for (const gmWorkspace of [false, true]) for (const pf2e of [true, false]) {
    const x = world({ gmWorkspace, pf2e });
    const { did } = await play(x);
    assertNoForbidden(did);
    assert.ok(!clicks(did, /studio-share|studio-tether-canvas/).length);
  }
});

test('without valued conditions the value row only shows its switch', async () => {
  const x = world({ pf2e: false });
  const step = TOKENSHADE_STEPS.find((s) => s.row === 'conditionValueLooks');
  await play(x, [step]);
  assert.ok(!x.writes.some(([k, a]) => k === 'actor' && a === 'increase'));
  assert.ok(x.sets.some(([k]) => k === 'conditionValueLooks'), 'the switch off and on');
});

// ---- Back, Replay and Stop cut a step short: Interrupted out of a pause, and every later hand call throws too.
class Interrupted extends Error {}
function cutAfter(x, re) {
  const { hand, did } = studioHand(x);
  let dead = false;
  const guard = (fn) => async (...args) => { if (dead) throw new Interrupted(); return fn(...args); };
  const { pause } = hand;
  for (const k of ['click', 'moveTo', 'press', 'choose', 'type']) hand[k] = guard(hand[k]);
  hand.pause = guard(async (n) => { await pause(n); if (did.some(([a, s]) => a === 'click' && re.test(s))) { dead = true; throw new Interrupted(); } });
  return hand;
}
test('a HUD step cut short after the click takes the look off Aria and closes the HUD', async () => {
  const x = world();
  const step = TOKENSHADE_STEPS.find((s) => /token's HUD/.test(s.say));
  const hand = cutAfter(x, /data-ts-apply=/);
  await withGlobals({ ...x.over, game: x.game, document: x.document }, () => assert.rejects(step.show(hand, x.ctx), Interrupted));
  assert.equal(x.aria.flags.animater?.appliedLooks, undefined);
  assert.equal(x.binds.at(-1), 'close');
  assert.equal(x.state.palette, false, 'the palette shut by its own button');
});
test('a HUD click cut short mid-way still takes the look off Aria', async () => {
  const x = world();
  const step = TOKENSHADE_STEPS.find((s) => /token's HUD/.test(s.say));
  const { hand } = studioHand(x);
  const { click } = hand;
  // The look lands, then the click's own pause is cut.
  hand.click = async (sel) => { await click(sel); if (/data-ts-apply=/.test(sel)) throw new Interrupted(); };
  await withGlobals({ ...x.over, game: x.game, document: x.document }, () => assert.rejects(step.show(hand, x.ctx), Interrupted));
  assert.equal(x.aria.flags.animater?.appliedLooks, undefined);
});

// A run held asleep in its first pause after a click matching `re`, until cut (Interrupted) or let go.
function gatedAt(x, re) {
  const { hand, did } = studioHand(x);
  let release, reachedNow, dead = false, gated = false;
  const gate = new Promise((r) => { release = r; }), reached = new Promise((r) => { reachedNow = r; });
  const guard = (fn) => async (...args) => { if (dead) throw new Interrupted(); return fn(...args); };
  const { pause } = hand;
  for (const k of ['click', 'moveTo', 'press', 'choose', 'type']) hand[k] = guard(hand[k]);
  hand.pause = guard(async (n) => {
    await pause(n);
    if (gated || !did.some(([a, s]) => a === 'click' && re.test(s))) return;
    gated = true;
    reachedNow();
    if ((await gate) === 'cut') { dead = true; throw new Interrupted(); }
  });
  return { hand, reached, cut: () => release('cut'), go: () => release('go') };
}
test('Replay: the cut run\'s late finally leaves the new run\'s palette and look alone', async () => {
  const x = world();
  const step = TOKENSHADE_STEPS.find((s) => /token's HUD/.test(s.say));
  const A = gatedAt(x, /data-ts-apply=/), B = gatedAt(x, /data-ts-apply=/);
  await withGlobals({ ...x.over, game: x.game, document: x.document }, async () => {
    const a = step.show(A.hand, x.ctx);
    await A.reached;
    const b = step.show(B.hand, x.ctx);
    await B.reached;
    A.cut();
    await assert.rejects(a, Interrupted);
    assert.ok(x.aria.flags.animater?.appliedLooks?.length, 'the new run\'s look is still on Aria');
    assert.equal(x.state.palette, true, 'its palette still open');
    assert.equal(x.canvas.tokens.hud.object, x.aria.object, 'its HUD still up');
    B.go();
    await b;
  });
  assert.equal(x.aria.flags.animater?.appliedLooks, undefined, 'the new run cleans up after itself');
  assert.equal(x.state.palette, false);
  assert.equal(x.binds.at(-1), 'close');
});
test('Next: the step after a cut HUD run owns its clean-up, and Aria ends clean', async () => {
  const x = world();
  const hudStep = TOKENSHADE_STEPS.find((s) => /token's HUD/.test(s.say));
  const next = TOKENSHADE_STEPS.find((s) => /every library/.test(s.say));
  const A = gatedAt(x, /data-ts-apply=/);
  await withGlobals({ ...x.over, game: x.game, document: x.document }, async () => {
    const a = hudStep.show(A.hand, x.ctx);
    await A.reached;
    assert.ok(x.aria.flags.animater?.appliedLooks?.length);
    await next.show(studioHand(x).hand, x.ctx);
    assert.equal(x.aria.flags.animater?.appliedLooks, undefined, 'the next step took the look off');
    assert.equal(x.state.palette, false, 'and shut the palette');
    assert.equal(x.canvas.tokens.hud.object, null, 'and closed the HUD');
    A.cut();
    await assert.rejects(a, Interrupted);
  });
  assert.equal(x.aria.flags.animater?.appliedLooks, undefined);
});
test('the HUD is closed only while it is Aria\'s', async () => {
  const x = world();
  const step = TOKENSHADE_STEPS.find((s) => /token's HUD/.test(s.say));
  const { hand } = studioHand(x);
  const { click } = hand;
  const gmToken = { document: { id: 'gm-token' } };
  // The GM opens the HUD on a token of theirs while the hand works.
  hand.click = async (sel) => { await click(sel); if (/data-ts-remove=/.test(sel)) x.canvas.tokens.hud.bind(gmToken); };
  await withGlobals({ ...x.over, game: x.game, document: x.document }, () => step.show(hand, x.ctx));
  assert.equal(x.canvas.tokens.hud.object, gmToken, 'the GM\'s HUD stays');
  assert.ok(!x.binds.includes('close'));
});
test('a studio step cut short leaves the GM\'s studio as it was', async () => {
  const x = world({ gmWorkspace: true });
  const before = structuredClone(studioView(x.w.tokenshadeStudio));
  const step = TOKENSHADE_STEPS.find((s) => /Shuffle makes/.test(s.say));
  const hand = cutAfter(x, /studio-shuffle/);
  await withGlobals({ ...x.over, game: x.game, document: x.document }, () => assert.rejects(step.show(hand, x.ctx), Interrupted));
  assert.deepEqual(studioView(x.w.tokenshadeStudio), before);
});

test('explain-only rows are exactly ["lightOrbs","sustainThreads"]', () => {
  assert.deepEqual(TOKENSHADE_STEPS.filter((s) => s.explainOnly).map((s) => s.row), ['lightOrbs', 'sustainThreads']);
});

test('captions', () => {
  assertCaptions(TOKENSHADE_STEPS);
});

test("regionLooks shows where the look ground is given its look (its panel's Look section) before the field is cleared", async () => {
  const x = world();
  const make = x.scene.createEmbeddedDocuments;
  x.scene.createEmbeddedDocuments = async (type, list) => {
    const docs = await make.call(x.scene, type, list);
    if (type === 'Region') for (const d of docs) d.sheet = { id: `RegionConfig-${d.id}`, rendered: false, async render() { this.rendered = true; }, async close() { this.rendered = false; } };
    return docs;
  };
  const step = TOKENSHADE_STEPS.find((s) => s.kind === 'option' && s.row === 'regionLooks');
  const { hand, did } = fakeHand();
  let pressedWith = null;
  const press = hand.press;
  hand.press = async (...a) => { pressedWith ??= x.scene.regions.find((r) => r.name === 'Animater practice look ground') ?? 'none'; return press(...a); };
  await withGlobals({ ...x.over, game: x.game, document: x.document }, () => step.show(hand, x.ctx));
  const ground = x.scene.regions.find((r) => r.name === 'Animater practice look ground');
  assert.ok(ground, 'the look ground is made');
  assert.ok(did.some(([n, s]) => n === 'click' && s === `[id="${ground.sheet.id}"] [data-animater-open-panel]`), 'its panel opened from its sheet');
  assert.equal(pressedWith, ground, 'the hand pressed in its panel');
  assert.ok(!did.some(([n, s]) => (n === 'click' || n === 'choose') && /Animater look/.test(s)), 'the look is never changed');
  assert.ok(x.el('.an-region-panel .an-rp-close[aria-label="Close"]').events.includes('click'), 'closed by its Close button');
});

// Seen live: the scout made after the camera framed Aria and Brute alone, the looks played beside a 38 px token under
// the settings window, and the studio, the settings and a region sheet stacked over the map.
test('an option frames the scout once it stands, and its demo plays with the settings window hidden', async () => {
  const x = world();
  const setEl = { style: { visibility: '' } };
  const settings = { id: 'settings', rendered: true, hasFrame: true, element: setEl, setPosition() {} };
  x.over.foundry.applications.instances.set('settings', settings);
  x.ctx.openSettings = async () => settings;
  const pans = [];
  Object.assign(x.canvas, { scene: { id: 'practice' }, animatePan: async (t) => { pans.push({ ...t, scout: x.scene.tokens.some((tk) => tk.name === 'Practice scout') }); }, stage: { scale: { x: 1 } } });
  x.scene.grid = { size: 100 };
  const step = TOKENSHADE_STEPS.find((s) => s.kind === 'option' && s.row === 'conditionLooks' && !s.field);
  const { hand } = studioHand(x);
  const during = [];
  const pause = hand.pause;
  hand.pause = async (n) => { if (n === 2200) during.push(setEl.style.visibility); return pause(n); };
  await withGlobals({ ...x.over, game: x.game, document: x.document, innerWidth: 1600, innerHeight: 900 }, () => step.show(hand, x.ctx));
  const after = pans.filter((p) => p.scout);
  assert.ok(after.length >= 1, 'framed again once the scout stands');
  assert.ok(after.at(-1).y >= 1000, 'down to the scout on row 11');
  assert.ok(during.length >= 2 && during.every((v) => v === 'hidden'), 'the settings window hidden while each look plays');
  assert.equal(setEl.style.visibility, '', 'and back after');
});

test('the red light beside the scout is soft and flickers', async () => {
  const x = world();
  const step = TOKENSHADE_STEPS.find((s) => s.row === 'litBySurroundings');
  const { hand } = studioHand(x);
  await withGlobals({ ...x.over, game: x.game, document: x.document }, () => step.show(hand, x.ctx));
  const [, , [light]] = x.writes.find(([k, a]) => k === 'scene' && a === 'createAmbientLight');
  assert.ok(light.config.alpha < 0.5 && light.config.attenuation > 0.5, 'soft');
  assert.equal(light.config.animation.type, 'torch');
});
