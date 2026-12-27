import test from 'node:test';
import assert from 'node:assert/strict';
import { fireSparksOf, MAX_FIRES } from '../../../scripts/engines/motion/lamp-air.mjs';

test('sparks fly from the fires in view, nearest first, never more than the pass can draw', () => {
  const view = { x: 0, y: 0, w: 1000, h: 1000 };
  const lights = [
    { x: 500, y: 500, radius: 400, fire: true }, { x: 900, y: 900, radius: 400, fire: true },
    { x: 5000, y: 5000, radius: 400, fire: true }, { x: 520, y: 520, radius: 400, fire: false },
  ];
  const out = fireSparksOf(lights, view, 100);
  assert.equal(out.length, 2, 'the lamp that is no fire and the fire far away throw none');
  assert.equal(out[0].x, 500, 'nearest the middle first');
  const many = Array.from({ length: 60 }, (_, i) => ({ x: 400 + i, y: 400, radius: 300, fire: true }));
  assert.equal(fireSparksOf(many, view, 100).length, MAX_FIRES);
});

import { SPARK_MAX_SIZE } from '../../../scripts/engines/motion/lamp-air.mjs';

test('a flame drawn bigger throws its sparks from all over it, and no further than the cap', () => {
  const view = { x: 0, y: 0, w: 1000, h: 1000 }, at = { x: 500, y: 500, radius: 500, fire: true, elevation: 10 };
  const plain = fireSparksOf([at], view, 100)[0], big = fireSparksOf([{ ...at, flame: 4 }], view, 100)[0];
  assert.equal(fireSparksOf([{ ...at, flame: 1 }], view, 100)[0].size, plain.size, 'a light at 100% throws as it did');
  assert.equal(big.size, plain.size * 4);
  assert.equal(big.elevation, 10, 'still from the fire\'s own height');
  assert.equal(fireSparksOf([{ ...at, radius: 5000, flame: 4 }], view, 100)[0].size, SPARK_MAX_SIZE);
});

import { LAMP_AIR_SHADER_SOURCES } from '../../../scripts/engines/motion/lamp-air.mjs';

test("sparks fly in a coloured light's colour, and in fire's own from a natural one", () => {
  const view = { x: 0, y: 0, w: 1000, h: 1000 }, at = { x: 500, y: 500, radius: 400, fire: true };
  assert.deepEqual(fireSparksOf([{ ...at, color: 0x273bce }], view, 100)[0].tint, [0x27 / 255, 0x3b / 255, 0xce / 255]);
  assert.equal(fireSparksOf([{ ...at, color: 0xff9329 }], view, 100)[0].tint, null, 'an orange light is natural fire');
  assert.equal(fireSparksOf([at], view, 100)[0].tint, null);
  const [[, frag]] = LAMP_AIR_SHADER_SOURCES;
  assert.match(frag, /uniform vec4 uTints\[/);
  assert.equal(frag.split('sparkColour(').length - 1, 3, 'its own, and used by the sparks and the tongue in a draft');
});
