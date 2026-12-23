import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sameLight } from '../../../scripts/engines/motion/same-light.mjs';

const main = readFileSync(new URL('../../../scripts/main.mjs', import.meta.url), 'utf8');
const light = (over = {}) => ({ light: { x: 10, y: 20, shine: 0.5 }, lights: [{ key: 'a', x: 10, y: 20, flicker: null }], darkness: 0.3, sky: null, clips: { a: [0, 0, 5, 0, 5, 5] }, ...over });

test('sameLight: the same light worked out twice is the same, any change is not', () => {
  assert.equal(sameLight(light(), light()), true);
  assert.equal(sameLight(null, null), true);
  assert.equal(sameLight(null, light()), false);
  assert.equal(sameLight(light(), light({ darkness: 0.31 })), false);
  assert.equal(sameLight(light(), light({ clips: { a: [0, 0, 5, 0, 5, 6] } })), false);
  assert.equal(sameLight(light(), light({ lights: [] })), false);
  assert.equal(sameLight(light(), light({ window: true })), false);
  const flicker = () => 1;
  assert.equal(sameLight(light({ flicker }), light({ flicker })), true);
  assert.equal(sameLight(light({ flicker }), light({ flicker: () => 1 })), false, 'a flicker read live is never taken for another');
});

test('a sight refresh asks again only what is perceived, and keeps the rest of a view', () => {
  const clears = main.match(/for \(const hook of \[[^\]]*\]\)\s*Hooks\.on\(hook, \(first, changes, options\) => \{ if \(!quietSave\(first, changes, options\)\) movementViews\.clear\(\); \}\);/)?.[0] ?? '';
  assert.ok(clears.includes("'controlToken'"));
  assert.ok(!clears.includes('sightRefresh'), 'sight refreshes every frame a creature walks');
  assert.match(main, /same = now\.visible === cached\.view\.visible && now\.audible === cached\.view\.audible/);
  assert.match(main, /for \(const hook of \["createWall", "updateWall", "deleteWall"[^\]]*\]\) Hooks\.on\(hook, \(\) => \{ sunSweeps\.clear\(\); \}\);/);
  assert.match(main, /sameLight\(had\.value, value\)\) value = had\.value;/);
});
