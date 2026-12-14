import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { workerUrl } from '../../scripts/core/worker-url.mjs';

// Forge: "Failed to construct 'Worker': Script at 'https://assets.forge-vtt.com/…' cannot be accessed from origin
// 'https://….forge-vtt.com'". Every worker starts from a stub of the page's own origin when its script is elsewhere.
test('a worker script on another origin gets a same-origin stub that imports it; one on the page\'s own is left as it is', () => {
  const made = [], blobUrl = (src) => { made.push(src); return 'blob:x'; };
  const cdn = new URL('https://assets.forge-vtt.com/bazaar/modules/animater/4.25.8/scripts/workers/w.mjs');
  assert.equal(workerUrl(cdn, { origin: 'https://me.forge-vtt.com', blobUrl }), 'blob:x');
  assert.deepEqual(made, [`import ${JSON.stringify(cdn.href)};`]);
  const own = new URL('https://localhost:30000/modules/animater/scripts/workers/w.mjs');
  assert.equal(workerUrl(own, { origin: 'https://localhost:30000', blobUrl }), own);
  assert.equal(workerUrl(own, { origin: undefined, blobUrl }), own, 'no page origin known: as it is');
  assert.equal(made.length, 1);
});

test('both of Animater\'s workers start through it', () => {
  const src = (p) => readFileSync(new URL(`../../scripts/${p}`, import.meta.url), 'utf8');
  assert.match(src('ui/smart-model.mjs'), /new Worker\(workerUrl\(url, \{ origin, blobUrl \}\), \{ type: 'module' \}\)/);
  assert.match(src('engines/camera/lens-blood-draw.mjs'), /new win\.Worker\(workerUrl\(new URL\('\.\/lens-blood-paint-worker\.mjs', import\.meta\.url\), \{ origin: win\.location\?\.origin \}\), \{ type: 'module' \}\)/);
  const all = ['ui/smart-model.mjs', 'engines/camera/lens-blood-draw.mjs', 'main.mjs'].map(src).join('\n');
  assert.equal((all.match(/new (?:\w+\.)?Worker\(/g) ?? []).length, 2, 'no worker started any other way');
});
