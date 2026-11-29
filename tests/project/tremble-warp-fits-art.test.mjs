// Paulomat (Discord): a psychic boss arrival "doesnt seem to scale right (aka the circle seems to be fitted to the wrong scale
// variable)". The mind's tremble (psychic, and void) warps the creature's art with a filter, and the filter took
// vTextureCoord as 0..1 across the art. In PIXI it runs over the pooled input texture, which is bigger than the art, so the
// ripples centred off towards the bottom right and the art slid out of its square. The warp now works in the art's own 0..1.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BLAST_REACTION_FILTERS, BLAST_REACTIONS } from '../../scripts/engines/motion/blast-reactions.mjs';

const WARP = BLAST_REACTION_FILTERS[0];
const nextPow2 = (v) => 2 ** Math.ceil(Math.log2(v));

// What PIXI hands a filter on a sprite: outputFrame the art's bounds on screen, inputSize the pooled texture (a power of two
// at least that big), vTextureCoord running 0..frame/input over the art. The warp's own reading of where it is (`n`, as the
// shader works it out: vTextureCoord * inputSize.xy / outputFrame.zw), for a token of `squares` at `grid` and art `scale`.
function artCentre({ squares, grid, scale }) {
  const art = squares * grid * scale, input = nextPow2(art);
  const vTextureCoordAtCentre = (art / 2) / input;
  return { fixed: vTextureCoordAtCentre * input / art, asShipped: vTextureCoordAtCentre };
}

test('the warp finds the middle of the art for any token size, art scale and grid', () => {
  // Tiny (half a square, or one at art scale 0.6), Small (one square at 0.8), Medium, Large and Huge; art scaled past them too.
  for (const squares of [0.5, 1, 2, 3]) for (const scale of [0.6, 0.8, 1, 1.5, 2]) for (const grid of [70, 100, 140]) {
    const { fixed, asShipped } = artCentre({ squares, grid, scale });
    assert.ok(Math.abs(fixed - 0.5) < 1e-9, `${squares} squares, scale ${scale}, grid ${grid}`);
    // (Taken as it came, the middle read as somewhere short of 0.5: the ripple's centre sat down and right of the art's.)
    if (squares * grid * scale !== nextPow2(squares * grid * scale)) assert.ok(asShipped < 0.5);
  }
});

test('the warp shader reads its place through inputSize and outputFrame, and samples back inside the art', () => {
  assert.match(WARP, /uniform vec4 inputSize, outputFrame, inputClamp;/);
  assert.match(WARP, /toArt = inputSize\.xy \/ outputFrame\.zw, n = vTextureCoord \* toArt, c = n - 0\.5/);
  assert.match(WARP, /texture2D\(uSampler, clamp\(vTextureCoord \+ shift \/ toArt, inputClamp\.xy, inputClamp\.zw\)\)/);
  // Nothing measured from the raw texture coordinate any more.
  assert.doesNotMatch(WARP, /vTextureCoord\s*-\s*0\.5|uv\s*-\s*0\.5|fbm\(uv/);
});

test('psychic and void both tremble, so both get the fixed warp', () => {
  assert.equal(BLAST_REACTIONS.psychic, 'tremble');
  assert.equal(BLAST_REACTIONS.void, 'tremble');
});
