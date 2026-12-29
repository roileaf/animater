import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as acorn from 'acorn';
import { actingGM, actingGMId } from '../../scripts/shell/tour-acting.mjs';
import { beginTour, endTour } from '../../scripts/shell/tour-session.mjs';
import { practiceSceneData } from '../../scripts/shell/cutscene-practice-scene.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));

// Allowlists: [file, a snippet of the site's line, why]. A site is allowed when its file matches and its line holds
// the snippet; an entry that matches no site fails as stale. (Reads that only name the GM, such as main.mjs's
// `gm: game.users.activeGM?.name` in a diagnostic note, are not checks at all and are not flagged.)
// `.isSelf` read off something other than the acting test: none may decide who does world work.
const SELF_ALLOWED = [
  ['scripts/main.mjs', 'if (!asked || asked.isSelf) return keepsMoveRules(', 'pickMove: whether the user asked to pick a square is this one (a player, or the acting GM chosen by actingGM just above)'],
];
// actingGM / leadGM / actingGMId with no document (or null): world-wide duties a tour never takes over.
const WORLD_ALLOWED = [
  ['scripts/shell/trap-rolls.mjs', '|| !actingGM() || card.rolls.show', 'a player\'s result written on that card: one GM\'s screen does it'],
  ['scripts/main.mjs', 'actingGM: () => actingGM(null), roller: trapRoller(', 'a trap\'s chat card: chat is the world\'s, not a scene\'s'],
  ['scripts/engines/flash/flash-combat.mjs', 'if (!actingGM()) return 0;', 'tidy(): de-duplicates the world flash-screen setting'],
  ['scripts/integrations/trigger-engine.mjs', 'actingGMId() !== game.user.id', 'Trigger Engine node: a world automation, no scene in hand before its inputs'],
  ['scripts/main.mjs', 'actingGM(null, { noGM: true }) || !game.modules.get("calendaria")', 'Calendaria weather hue: a world module setting'],
  ['scripts/main.mjs', 'if (!leadGM() || !sunDarknessOn()', 'Calendaria darkness by the hour: a world module setting'],
  ['scripts/main.mjs', 'if (!leadGM() || !clockSettled() || tourSpares(scene)) return;', 'the sun clock: darkness written for the world\'s hour (never during a tour)'],
  ['scripts/main.mjs', 'if (!game.user?.isGM || !actingGM()) return;', 'the once-per-world map tools decision'],
  ['scripts/main.mjs', 'if (!actingGM() || game.settings.get(ID, "heroicStartersAdded"))', 'heroic starter recipes: a world setting'],
  ['scripts/main.mjs', 'if (!leadGM() || groundAwayTimer || isTouring()) return;', 'ground weather on every scene the party is not on, as the clock moves (never during a tour)'],
  ['scripts/main.mjs', 'const now = actingGM(), was = propFireGm;', 'prop-fire handover: whether this screen became the active GM (each scene is then filtered)'],
  ['scripts/main.mjs', 'propFireGm = actingGM();', 'prop-fire handover: the starting answer'],
  ['scripts/main.mjs', 'if (!actingGM() && !isTouring()) return;', 'fire ticker: a quick out for screens that act nowhere (each scene is then filtered)'],
  ['scripts/main.mjs', '(!actingGM() && !isTouring())) return;', 'smoke ageing on world time: a quick out (each scene is then filtered)'],
  ['scripts/main.mjs', 'if (!other || !game.user.isGM || !actingGM(null, { noGM: true })) return;', 'borrowed catalogs: world compendium seeding'],
  ['scripts/main.mjs', 'if (game.user.isGM && !actingGM(null, { noGM: true })) return;', 'immersion offer: once per world for the table'],
  ['scripts/main.mjs', 'actingGM(null, { noGM: true }) || hotSetting("welcomed")', 'welcome: once per world'],
];

const walk = (dir) => readdirSync(dir).flatMap((name) => {
  const p = join(dir, name);
  return statSync(p).isDirectory() ? walk(p) : p.endsWith('.mjs') ? [p] : [];
});

// Per file: `activeGM.isSelf` / `activeGM.id` and `user.isActiveGM` reads, any other `.isSelf` read, and the acting tests
// called without a doc.
function sitesOf(file) {
  const src = readFileSync(file, 'utf8');
  const ast = acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'module', locations: true, allowHashBang: true });
  const out = { gm: [], self: [], world: [] };
  const at = (node, list) => list.push({ line: node.loc.start.line, text: src.slice(node.start, node.end).slice(0, 80) });
  const visit = (node) => {
    if (!node || typeof node.type !== 'string') return;
    if (node.type === 'MemberExpression' && !node.computed && ['isSelf', 'id'].includes(node.property.name)) {
      const onGM = node.object?.type === 'MemberExpression' && !node.object.computed && node.object.property.name === 'activeGM';
      if (onGM) at(node, out.gm);
      else if (node.property.name === 'isSelf') at(node, out.self);
    }
    // game.user.isActiveGM is the same check from the user's side (the old tracks, thin ice and town-life sites used it).
    if (node.type === 'MemberExpression' && !node.computed && node.property.name === 'isActiveGM') at(node, out.gm);
    if (node.type === 'CallExpression' && node.callee.type === 'Identifier' && ['actingGM', 'leadGM', 'actingGMId'].includes(node.callee.name)) {
      const first = node.arguments[0];
      if (!first || (first.type === 'Literal' && first.value === null)) at(node, out.world);
    }
    for (const key of Object.keys(node)) {
      const v = node[key];
      if (Array.isArray(v)) v.forEach(visit);
      else if (v && typeof v.type === 'string') visit(v);
    }
  };
  visit(ast);
  return out;
}

const SCAN = (() => {
  const all = { gm: [], self: [], world: [] };
  for (const file of walk(join(ROOT, 'scripts'))) {
    const rel = relative(ROOT, file).replaceAll('\\', '/');
    if (rel === 'scripts/shell/tour-acting.mjs') continue;
    const lines = readFileSync(file, 'utf8').split(/\r?\n/), found = sitesOf(file);
    for (const kind of Object.keys(all)) for (const s of found[kind]) all[kind].push({ rel, ...s, lineText: lines[s.line - 1] });
  }
  return all;
})();
const matches = ([file, snippet], s) => s.rel === file && s.lineText.includes(snippet);
const unlisted = (sites, list) => sites.filter((s) => !list.some((e) => matches(e, s))).map((s) => `${s.rel}:${s.line}  ${s.text}`);
const stale = (sites, list) => list.filter((e) => !sites.some((s) => matches(e, s))).map(([f, snip]) => `${f}: ${snip}`);

test('every activeGM check goes through actingGM', () => {
  const found = SCAN.gm.map((s) => `${s.rel}:${s.line}  ${s.text}`);
  assert.deepEqual(found, [], `activeGM checks that bypass actingGM:\n${found.join('\n')}`);
});

test('no other .isSelf decides who acts, unless allowlisted with a reason', () => {
  const found = unlisted(SCAN.self, SELF_ALLOWED);
  assert.deepEqual(found, [], `.isSelf reads outside tour-acting.mjs:\n${found.join('\n')}`);
});

test('an acting test without a document is a world-wide duty named in the allowlist', () => {
  const found = unlisted(SCAN.world, WORLD_ALLOWED);
  assert.deepEqual(found, [], `actingGM()/leadGM()/actingGMId() with no doc, not allowlisted (pass the scene/doc, or justify it):\n${found.join('\n')}`);
});

test('the audit allowlists name only sites that still exist', () => {
  for (const [list, sites] of [[SELF_ALLOWED, SCAN.self], [WORLD_ALLOWED, SCAN.world]]) {
    for (const e of list) assert.ok(e[2]?.length, `${e[1]}: a reason`);
    assert.deepEqual(stale(sites, list), [], 'stale allowlist entries');
  }
});

const withGame = (game, fn) => {
  const saved = globalThis.game;
  globalThis.game = game;
  try { return fn(); } finally { globalThis.game = saved; endTour(); }
};
const gameAs = (userId, { activeGM } = {}) => {
  const scenes = new Map();
  return {
    user: { id: userId, isGM: true },
    users: { activeGM: activeGM === undefined ? null : { id: activeGM, isSelf: activeGM === userId } },
    scenes: { get: (id) => scenes.get(id) },
    _scenes: scenes,
  };
};
const practiceScene = (owner, id = 'pr1') => ({ id, ...practiceSceneData(owner) });
const plainScene = { id: 'real', flags: {} };

test('actingGM is false for another user\'s practice doc even when this client is the active GM', () => {
  withGame(gameAs('gm1', { activeGM: 'gm1' }), () => {
    const scene = practiceScene('gm2');
    const tile = { documentName: 'Tile', parent: scene, flags: {} };
    assert.equal(actingGM(scene), false, 'the scene');
    assert.equal(actingGM(tile), false, 'an embedded doc');
    assert.equal(actingGM({ document: tile }), false, 'a placeable');
    assert.equal(actingGM(scene, { noGM: true }), false, 'noGM never overrides a foreign tour');
    assert.equal(actingGMId(scene), 'gm2', 'the tour owner acts there');
    assert.equal(actingGM(plainScene), true, 'its own scenes are still its own');
  });
});

test('actingGM is true for own practice doc while touring even when another GM is active', () => {
  withGame(gameAs('gm2', { activeGM: 'gm1' }), () => {
    const scene = practiceScene('gm2');
    globalThis.game._scenes.set(scene.id, scene);
    const token = { documentName: 'Token', parent: scene, flags: {} };
    assert.equal(actingGM(scene), false, 'not touring yet: the active GM acts');
    beginTour('gm2');
    assert.equal(actingGM(scene), true, 'the scene');
    assert.equal(actingGM(token), true, 'an embedded doc');
    assert.equal(actingGM({ document: token }), true, 'a placeable');
    assert.equal(actingGM(scene.id), true, 'a scene id');
    assert.equal(actingGM(`Scene.${scene.id}.Token.t1`), true, 'a uuid on that scene');
    assert.equal(actingGMId(scene), 'gm2');
    assert.equal(actingGM(), false, 'world-wide duties stay with the active GM');
    assert.equal(actingGM(plainScene), false, 'real scenes stay with the active GM');
    assert.equal(actingGMId(plainScene), 'gm1');
  });
});

test('actingGM falls back to activeGM.isSelf otherwise', () => {
  withGame(gameAs('gm1', { activeGM: 'gm1' }), () => {
    assert.equal(actingGM(), true);
    assert.equal(actingGM(plainScene), true);
    assert.equal(actingGMId(), 'gm1');
  });
  withGame(gameAs('gm1', { activeGM: 'gm2' }), () => {
    assert.equal(actingGM(plainScene), false);
    assert.equal(actingGMId(plainScene), 'gm2');
  });
  withGame(gameAs('gm1'), () => {
    assert.equal(actingGM(plainScene), false, 'no GM: nobody acts');
    assert.equal(actingGM(plainScene, { noGM: true }), true, 'no GM, a site that acts anyway');
    assert.equal(actingGMId(plainScene), null);
  });
  withGame(gameAs('gm1', { activeGM: 'gm2' }), () => {
    assert.equal(actingGM(plainScene, { noGM: true }), false, 'noGM only counts with no GM at all');
  });
});

test('tourSpares: while touring, every real scene is left alone by the loops; practice scenes and no tour are not', async () => {
  const { tourSpares } = await import('../../scripts/shell/tour-acting.mjs');
  withGame(gameAs('gm1', { activeGM: 'gm1' }), () => {
    const scene = practiceScene('gm1');
    globalThis.game._scenes.set(scene.id, scene);
    globalThis.game._scenes.set(plainScene.id, plainScene);
    assert.equal(tourSpares(plainScene), false, 'no tour: nothing spared');
    beginTour('gm1');
    assert.equal(tourSpares(plainScene), true, 'a real scene');
    assert.equal(tourSpares('real'), true, 'a real scene id');
    assert.equal(tourSpares(undefined), true, 'no scene at all');
    assert.equal(tourSpares(scene), false, 'the practice scene');
    assert.equal(tourSpares(scene.id), false, 'the practice scene id');
  });
});

// C2: while touring, the lead GM's world-time loops must not write tour weather/settings into the real scenes.
test('the world-time loops that write to other scenes are gated while a tour runs (main.mjs source guard)', () => {
  const main = readFileSync(join(ROOT, 'scripts/main.mjs'), 'utf8');
  const body = (start, len = 2200) => { const i = main.indexOf(start); assert.ok(i >= 0, start); return main.slice(i, i + len); };
  const ground = body('const groundAway = () => {');
  assert.match(ground, /if \(!leadGM\(\) \|\| groundAwayTimer \|\| isTouring\(\)\) return;/, 'groundAway returns at once');
  assert.match(ground, /if \(scene\.id === canvas\?\.scene\?\.id \|\| tourSpares\(scene\)\) continue;/, 'a timer already set skips real scenes');
  assert.match(body('const writeGroundSoon = (sceneId, state) => {', 300), /if \(!leadGM\(sceneId\) \|\| !sceneId \|\| tourSpares\(sceneId\)\) return;/);
  const sun = body('const sunDarknessSoon = () => {', 1400);
  assert.match(sun, /if \(sunDarknessTimer \|\| !sunDarknessOn\(\) \|\| !clockSettled\(\) \|\| isTouring\(\)\) return;/);
  assert.match(sun, /if \(!leadGM\(\) \|\| !clockSettled\(\) \|\| tourSpares\(scene\)\) return;/);
  assert.match(main, /fireScenesOf\(game\.scenes\?\.contents \?\? \[\], \{ activeGM: \(s\) => actingGM\(s\) && !tourSpares\(s\) \}\)/, 'fire rounds run only the practice scene');
  assert.match(main, /onTourChange\(\(touring\) => \{ if \(!touring\) \{ groundAway\(\); sunDarknessSoon\(\); \} \}\);/, 'they catch up when the tour ends');
});
