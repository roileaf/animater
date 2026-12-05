import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerTourDemo, tourDemo } from '../../scripts/shell/tour-demos.mjs';
import { beginTour, endTour } from '../../scripts/shell/tour-session.mjs';

test('tourDemo runs the registered demo while touring', () => {
  const seen = [];
  registerTourDemo('test-run', (...args) => { seen.push(args); return 'played'; });
  beginTour('gm1');
  try {
    assert.equal(tourDemo('test-run', 'scene', 2), 'played');
    assert.deepEqual(seen, [['scene', 2]]);
  } finally { endTour(); }
});

test('tourDemo does nothing when no tour runs', () => {
  let calls = 0;
  registerTourDemo('test-idle', () => { calls++; return 'played'; });
  assert.equal(tourDemo('test-idle', 'scene'), undefined);
  assert.equal(calls, 0, 'a real scene never gets the replay');
  beginTour('gm1');
  try { assert.equal(tourDemo('test-unknown'), undefined, 'an unregistered demo is nothing'); } finally { endTour(); }
});

test('a demo that throws is warned, not thrown', () => {
  registerTourDemo('test-throw', () => { throw new Error('boom'); });
  const warn = console.warn, warned = [];
  console.warn = (...args) => { warned.push(args); };
  beginTour('gm1');
  try {
    assert.equal(tourDemo('test-throw'), undefined);
    assert.equal(warned.length, 1);
    assert.match(String(warned[0][0]), /test-throw/);
  } finally { endTour(); console.warn = warn; }
});
