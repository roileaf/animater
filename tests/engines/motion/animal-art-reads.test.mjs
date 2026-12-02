// Painting the animals read pixels back off canvases the GPU held: 56 reads, ~0.4-0.8 s in one block as a scene loaded
// (measured on the kingmaker world). A sheet's cells are now drawn on canvases kept for reading, and what was measured
// off a sheet is kept with it, so a scene shown again does not measure it again.
import test from 'node:test';
import assert from 'node:assert/strict';
import { restyle, setAnimalSheet, setAnimalFitStore, flushAnimalFits } from '../../../scripts/engines/motion/animal-art.mjs';

function fakeDocument() {
  const reads = [];
  const ctx = (canvas, options) => ({
    options, translate() {}, rotate() {}, drawImage() {}, setTransform() {},
    getImageData: (x, y, w, h) => { reads.push(canvas); return { data: new Uint8ClampedArray(w * h * 4).fill(255) }; },
  });
  const canvas = () => { const c = { width: 0, height: 0, getContext(type, options) { return (c.ctx ??= ctx(c, options)); } }; return c; };
  return { reads, canvas, document: { createElement: canvas } };
}

test('a sheet is measured on canvases kept for reading, and once: a second painting of the same set reads nothing', () => {
  const fake = fakeDocument(), saved = globalThis.document;
  globalThis.document = fake.document;
  try {
    const PIXI = { Texture: { from: (c) => ({ painted: c }) } };
    setAnimalSheet('pond', { map: { cell: 4, cols: 2, frames: { 'a/0': { i: 0, ref: 'a/0' }, 'a/1': { i: 1, ref: 'a/0' }, 'b/0': { i: 2, ref: 'b/0', fit: 'b' } } }, img: {}, normals: null });
    // The engine's own frames: canvases it drew on already, so their context is the GPU's, whatever is asked for later.
    const own = () => { const c = fake.canvas(); c.width = c.height = 4; c.getContext('2d'); return { baseTexture: { resource: { source: c } } }; };
    const set = { a: [own(), own()], b: [own()] };
    const first = restyle(PIXI, 'pond', set, '');
    assert.ok(first.a[0].painted, 'painted');
    const engineCanvases = new Set(Object.values(set).flat().map((t) => t.baseTexture.resource.source));
    const sheetReads = fake.reads.filter((c) => !engineCanvases.has(c));
    assert.ok(sheetReads.length > 0);
    for (const c of sheetReads) assert.equal(c.ctx.options?.willReadFrequently, true, 'a sheet cell read back is a canvas made for reading');
    const before = fake.reads.length;
    restyle(PIXI, 'pond', { a: [own(), own()], b: [own()] }, '');
    assert.equal(fake.reads.length, before, 'the same sheet and frames: nothing measured again');
    setAnimalSheet('pond', { map: { cell: 4, cols: 2, frames: { 'a/0': { i: 0, ref: 'a/0' } } }, img: {}, normals: null });
    restyle(PIXI, 'pond', { a: [own()] }, '');
    assert.ok(fake.reads.length > before, 'a new sheet is measured afresh');
  } finally { globalThis.document = saved; setAnimalSheet('pond', null); }
});

test('what was measured is kept in the browser for this version: the next login paints the animals without reading anything back', () => {
  const fake = fakeDocument(), saved = globalThis.document;
  globalThis.document = fake.document;
  let kept = null;
  const store = (version) => ({ version, load: () => kept, save: (value) => { kept = JSON.parse(JSON.stringify(value)); } });
  try {
    const PIXI = { Texture: { from: (c) => ({ painted: c }) } };
    const sheet = () => ({ map: { cell: 4, cols: 2, frames: { 'a/0': { i: 0, ref: 'a/0' }, 'b/0': { i: 1, ref: 'b/0', fit: 'b' } } }, img: {}, normals: null });
    const own = () => { const c = fake.canvas(); c.width = c.height = 4; c.getContext('2d'); return { baseTexture: { resource: { source: c } } }; };
    setAnimalFitStore(store('4.18.6'));
    setAnimalSheet('farm', sheet());
    restyle(PIXI, 'farm', { a: [own()], b: [own()] }, '');
    flushAnimalFits();
    const first = fake.reads.length;
    assert.ok(first > 0 && kept, 'measured once, and kept');
    setAnimalFitStore(store('4.18.6')); // a new login: nothing in memory
    setAnimalSheet('farm', sheet());
    const painted = restyle(PIXI, 'farm', { a: [own()], b: [own()] }, '');
    assert.equal(fake.reads.length, first, 'nothing read back');
    assert.ok(painted.a[0].painted && painted.b[0].painted, 'and still painted');
    setAnimalFitStore(store('4.18.7')); // an update: its engines may draw differently
    setAnimalSheet('farm', sheet());
    restyle(PIXI, 'farm', { a: [own()], b: [own()] }, '');
    assert.ok(fake.reads.length > first, 'a new version measures afresh');
  } finally { globalThis.document = saved; setAnimalSheet('farm', null); setAnimalFitStore(null); }
});
