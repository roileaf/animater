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

// Sites that read the active GM without deciding who acts. Keyed "file:snippet" so a line move keeps them.
const ALLOWED = new Map([
  ['scripts/main.mjs:gm: game.users.activeGM?.name', 'names the GM in a diagnostic note; nobody acts on it'],
]);

const walk = (dir) => readdirSync(dir).flatMap((name) => {
  const p = join(dir, name);
  return statSync(p).isDirectory() ? walk(p) : p.endsWith('.mjs') ? [p] : [];
});

// Every member read `X.activeGM.isSelf` / `X.activeGM.id` (optional or not), by file:line.
function activeGMChecks(file) {
  const src = readFileSync(file, 'utf8');
  const ast = acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'module', locations: true, allowHashBang: true });
  const out = [];
  const visit = (node) => {
    if (!node || typeof node.type !== 'string') return;
    if (node.type === 'MemberExpression' && !node.computed && ['isSelf', 'id'].includes(node.property.name)) {
      const obj = node.object;
      if (obj?.type === 'MemberExpression' && !obj.computed && obj.property.name === 'activeGM') {
        out.push({ line: node.loc.start.line, text: src.slice(node.start, node.end) });
      }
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

test('every activeGM check goes through actingGM', () => {
  const found = [];
  for (const file of walk(join(ROOT, 'scripts'))) {
    const rel = relative(ROOT, file).replaceAll('\\', '/');
    if (rel === 'scripts/shell/tour-acting.mjs') continue;
    const lines = readFileSync(file, 'utf8').split(/\r?\n/);
    for (const { line, text } of activeGMChecks(file)) {
      const allowed = [...ALLOWED.keys()].some((k) => k.startsWith(`${rel}:`) && lines[line - 1].includes(k.slice(rel.length + 1)));
      if (!allowed) found.push(`${rel}:${line}  ${text}`);
    }
  }
  assert.deepEqual(found, [], `activeGM checks that bypass actingGM:\n${found.join('\n')}`);
});

test('the audit allowlist names only sites that still exist', () => {
  for (const key of ALLOWED.keys()) {
    const [file, ...rest] = key.split(':');
    assert.ok(readFileSync(join(ROOT, file), 'utf8').includes(rest.join(':')), `allowlisted site gone: ${key}`);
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
