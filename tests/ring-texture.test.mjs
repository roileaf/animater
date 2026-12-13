// A ringed token's subject picture is wrapped once per picture, not once per frame: Foundry's getTexture makes a new
// PIXI.Texture on every call, and each one stays hooked to the picture forever.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ringTextures } from '../scripts/shell/ring-texture.mjs';

const fakes = () => {
  const bases = new Map([['a.webp', { id: 'A', valid: true }], ['b.webp', { id: 'B', valid: true }]]);
  let made = 0;
  const destroyed = [];
  const cache = ringTextures({
    base: (src) => bases.get(src) ?? null,
    wrap: (baseTexture) => { made++; const t = { baseTexture, destroyed: false, destroy() { this.destroyed = true; destroyed.push(baseTexture.id); } }; return t; },
  });
  return { cache, bases, made: () => made, destroyed };
};

test('the same picture asked for every frame is wrapped once', () => {
  const { cache, made } = fakes();
  const first = cache.get('a.webp');
  for (let i = 0; i < 100; i++) assert.equal(cache.get('a.webp'), first);
  assert.equal(made(), 1);
});

test('a picture that is replaced or unloaded gets a fresh wrap, and the old one is let go', () => {
  const { cache, bases, made, destroyed } = fakes();
  const first = cache.get('a.webp');
  bases.set('a.webp', { id: 'A2', valid: true });
  const second = cache.get('a.webp');
  assert.notEqual(second, first);
  assert.equal(made(), 2);
  assert.deepEqual(destroyed, ['A']);
  bases.delete('a.webp');
  assert.equal(cache.get('a.webp'), null);
});

test('nothing for an empty path, and clearing lets every wrap go', () => {
  const { cache, destroyed } = fakes();
  assert.equal(cache.get(''), null);
  cache.get('a.webp');
  cache.get('b.webp');
  cache.clear();
  assert.deepEqual(destroyed.sort(), ['A', 'B']);
});
