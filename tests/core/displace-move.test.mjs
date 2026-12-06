import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { displaceMovement } from '../../scripts/core/displace-move.mjs';

// The carriers chapter logged "DatabaseUpdateOperation#teleport has been deprecated" on every ride (v13, gone in v15).
test('a moving update gets the one displace waypoint Foundry used to infer from teleport', () => {
  const docs = { a: { _source: { x: 0, y: 0, elevation: 5, width: 1, height: 1, depth: 1, shape: 4, level: 'L1' } } };
  const m = displaceMovement([{ _id: 'a', x: 200, y: 300, hidden: false }], (id) => docs[id]);
  assert.deepEqual(m, { a: { waypoints: [{ x: 200, y: 300, elevation: 5, width: 1, height: 1, depth: 1, shape: 4, level: 'L1', action: 'displace', snapped: false, explicit: false, checkpoint: true }] } });
});

test('an update that does not move its token, or names none, is left alone', () => {
  assert.deepEqual(displaceMovement([{ _id: 'a', hidden: true }, { x: 5 }], () => null), {});
  assert.deepEqual(displaceMovement(), {});
});

test('main.mjs no longer passes the deprecated teleport option on token updates', () => {
  const main = readFileSync(new URL('../../scripts/main.mjs', import.meta.url), 'utf8');
  assert.ok(!/[{,]\s*teleport: true\s*[},]/.test(main.replace(/animater: \{[^}]*\}/g, '')), 'no teleport: true update option');
  assert.ok(main.includes('displaceMovement('));
});
