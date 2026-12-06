import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { turns, demoKit, clickIf, chooseIf, ensure, closeSheet } from '../../scripts/tours/tour-demo.mjs';
import { Interrupted } from '../../scripts/ui/tour-engine.mjs';
import { withGlobals } from '../helpers/tour-chapter-checks.mjs';

// A world whose settings read from `values`, a ctx whose set writes there and records, and a hand that records and,
// when told, throws Interrupted out of its next pause (Next, Back or Stop).
function world(values = {}) {
  const sets = [];
  const ctx = { set: async (key, value) => { sets.push([key, value]); values[key] = value; } };
  const game = { settings: { get: (_id, key) => values[key] } };
  return { values, sets, ctx, game };
}
function recHand({ cutAt = Infinity } = {}) {
  const did = [];
  let pauses = 0;
  const rec = (name) => async (...args) => { did.push([name, ...args]); };
  return {
    did,
    hand: {
      moveTo: rec('moveTo'), press: rec('press'), click: rec('click'), choose: rec('choose'), tick: rec('tick'),
      pause: async (ms) => { did.push(['pause', ms]); if (++pauses >= cutAt) throw new Interrupted(); },
    },
  };
}
const noDocument = (fn) => withGlobals({ document: undefined }, fn);

test('tour-demo imports only tour-kit and tour-engine (no tour-options or settings-window: import cycle)', () => {
  const src = readFileSync(new URL('../../scripts/tours/tour-demo.mjs', import.meta.url), 'utf8');
  const from = [...src.matchAll(/^import [^;]*? from "([^"]+)";/gm)].map((m) => m[1]).sort();
  assert.deepEqual(from, ['../ui/tour-engine.mjs', './tour-kit.mjs']);
});

// ---- the turn guard
test('a run is mine until a later run of the same play begins', () => {
  const t = turns(), ctx = {};
  const first = t.begin(ctx);
  assert.equal(first(), true);
  assert.equal(t.mine(ctx), first, 'mine(ctx) is the run begin made');
  const second = t.begin(ctx);
  assert.equal(first(), false, 'the cut-short run is stale');
  assert.equal(second(), true);
  assert.equal(t.mine(ctx)(), true);
});

test('before any stage the run counts as mine', () => {
  assert.equal(turns().mine({})(), true);
});

test('two guards (two chapters) and two plays never share a turn', () => {
  const a = turns(), b = turns(), ctx = {}, other = {};
  const mineA = a.begin(ctx);
  b.begin(ctx);
  b.begin(ctx);
  assert.equal(mineA(), true, "another chapter's turns leave this one's alone");
  const otherRun = a.begin(other);
  assert.equal(mineA(), true, "another play's turns leave this one's alone");
  assert.equal(otherRun(), true);
});

test('each kit has its own turns', () => {
  const a = demoKit('A'), b = demoKit('B'), ctx = {};
  const mine = a.begin(ctx);
  b.begin(ctx);
  assert.equal(mine(), true);
  assert.equal(a.mine(ctx), mine);
});

// ---- safe, clickIf, chooseIf
test('safe returns the value, rethrows Interrupted and only notes anything else', async () => {
  const { safe } = demoKit('Test');
  const warned = [];
  const warn = console.warn;
  console.warn = (...args) => warned.push(args);
  try {
    assert.equal(await safe('x', async () => 7), 7);
    await assert.rejects(safe('x', async () => { throw new Interrupted(); }), Interrupted);
    assert.equal(warned.length, 0, 'Interrupted is not noted');
    const boom = new Error('boom');
    assert.equal(await safe('the thing', () => { throw boom; }), undefined);
    assert.equal(warned.length, 1);
    assert.equal(warned[0][0], 'Animater | tour: a Test step went on without the thing');
    assert.equal(warned[0][1], boom);
  } finally { console.warn = warn; }
});

test('quiet names the chapter', () => {
  const { quiet } = demoKit('Sound');
  const warned = [];
  const warn = console.warn;
  console.warn = (...args) => warned.push(args);
  try { quiet('the rain', 'e'); } finally { console.warn = warn; }
  assert.deepEqual(warned, [['Animater | tour: a Sound step went on without the rain', 'e']]);
});

test('clickIf clicks only what is on screen, and lets Interrupted through', async () => {
  const el = {};
  await withGlobals({ document: { querySelector: (sel) => (sel === '#there' ? el : null) } }, async () => {
    const { hand, did } = recHand();
    assert.equal(await clickIf(hand, '#there'), true);
    assert.deepEqual(did, [['click', '#there']]);
    did.length = 0;
    assert.equal(await clickIf(hand, '#gone', 3), false);
    assert.deepEqual(did, [['pause', 100], ['pause', 100], ['pause', 100]], 'waited three tries, clicked nothing');
    const cut = recHand({ cutAt: 1 });
    await assert.rejects(clickIf(cut.hand, '#gone'), Interrupted);
  });
});

test('chooseIf chooses only what is on screen', async () => {
  await withGlobals({ document: { querySelector: (sel) => (sel === '#there' ? {} : null) } }, async () => {
    const { hand, did } = recHand();
    assert.equal(await chooseIf(hand, '#gone', 'a'), false);
    assert.equal(await chooseIf(hand, '#there', 'b'), true);
    assert.deepEqual(did, [['choose', '#there', 'b']]);
  });
});

// ---- ensure, closeSheet
test('ensure writes through the layer only when the setting differs', async () => {
  const w = world({ on: true, mode: 'never' });
  await withGlobals({ game: w.game }, async () => {
    await noDocument(async () => {
      await ensure(w.ctx, 'on');
      await ensure(w.ctx, 'off');
      await ensure(w.ctx, 'mode', 'always');
      await ensure(w.ctx, 'mode', 'always');
    });
  });
  assert.deepEqual(w.sets, [['off', true], ['mode', 'always']]);
});

test('closeSheet closes a rendered sheet and never throws', async () => {
  let closed = 0;
  await closeSheet({ sheet: { rendered: true, close: async () => { closed++; } } });
  await closeSheet({ sheet: { rendered: false, close: async () => { closed++; } } });
  await closeSheet({ sheet: { rendered: true, close: async () => { throw new Error('gone'); } } });
  await closeSheet(null);
  assert.equal(closed, 1);
});

// ---- keeping, offOn, each
const run = (w, fn) => withGlobals({ game: w.game }, () => noDocument(fn));

test('keeping leaves a finished demo as it ended (no put-back)', async () => {
  const w = world({ a: true, b: 2 });
  const kit = demoKit('T');
  await run(w, async () => {
    kit.begin(w.ctx);
    await kit.keeping(w.ctx, ['a', 'b'], async () => { await w.ctx.set('a', false); });
  });
  assert.deepEqual(w.sets, [['a', false]]);
});

test('keeping puts every key back through ctx.set when cut short, while the run is current', async () => {
  const w = world({ a: true, b: 2 });
  const kit = demoKit('T');
  await run(w, async () => {
    kit.begin(w.ctx);
    await assert.rejects(kit.keeping(w.ctx, ['a', 'b', 'none'], async () => {
      await w.ctx.set('a', false);
      await w.ctx.set('b', 5);
      throw new Interrupted();
    }), Interrupted);
  });
  assert.deepEqual(w.sets, [['a', false], ['b', 5], ['a', true], ['b', 2]], 'a key that read undefined is not written');
});

test('keeping never puts back once a later run has begun', async () => {
  const w = world({ a: true });
  const kit = demoKit('T');
  await run(w, async () => {
    kit.begin(w.ctx);
    await assert.rejects(kit.keeping(w.ctx, 'a', async () => {
      await w.ctx.set('a', false);
      kit.begin(w.ctx); // Back or Replay: the next run's stage, while this one still sleeps
      await w.ctx.set('a', 'next');
      throw new Interrupted();
    }), Interrupted);
  });
  assert.deepEqual(w.sets, [['a', false], ['a', 'next']]);
});

test('keeping hands the demo the value it started from', async () => {
  const w = world({ a: 'x', b: 'y' });
  const kit = demoKit('T');
  const got = [];
  await run(w, async () => {
    kit.begin(w.ctx);
    await kit.keeping(w.ctx, 'a', async (was) => { got.push(was); });
    await kit.keeping(w.ctx, ['a', 'b'], async (was) => { got.push(was); });
  });
  assert.deepEqual(got, ['x', ['x', 'y']]);
});

test('keeping swallows a put-back that throws (after Stop ctx.set throws)', async () => {
  const w = world({ a: true });
  let stopped = false;
  const set = w.ctx.set;
  w.ctx.set = async (k, v) => { if (stopped) throw new Error('stopped'); return set(k, v); };
  const kit = demoKit('T');
  await run(w, async () => {
    kit.begin(w.ctx);
    await assert.rejects(kit.keeping(w.ctx, 'a', async () => { await w.ctx.set('a', false); stopped = true; throw new Interrupted(); }), Interrupted);
  });
  assert.deepEqual(w.sets, [['a', false]]);
});

test('offOn: off, look, on, look, then off again when it was off', async () => {
  const kit = demoKit('T');
  for (const [start, expected] of [[false, [['k', false], ['look', false], ['k', true], ['look', true], ['k', false]]], [true, [['k', false], ['look', false], ['k', true], ['look', true]]]]) {
    const w = world({ k: start });
    const { hand } = recHand();
    await run(w, async () => {
      kit.begin(w.ctx);
      await kit.offOn(hand, w.ctx, 'k', async (on) => { w.sets.push(['look', on]); });
    });
    assert.deepEqual(w.sets, expected, `starting ${start}`);
  }
});

test('each: every value with its look (value and index), then back to what it was', async () => {
  const kit = demoKit('T');
  const w = world({ k: 1 });
  const { hand } = recHand();
  await run(w, async () => {
    kit.begin(w.ctx);
    await kit.each(hand, w.ctx, 'k', [0.3, 2], async (value, i) => { w.sets.push(['look', value, i]); });
  });
  assert.deepEqual(w.sets, [['k', 0.3], ['look', 0.3, 0], ['k', 2], ['look', 2, 1], ['k', 1]]);
  // Ending on the value it started from: nothing more to put back.
  const v = world({ k: 2 });
  await run(v, async () => { kit.begin(v.ctx); await kit.each(hand, v.ctx, 'k', [1, 2], async () => {}); });
  assert.deepEqual(v.sets, [['k', 1], ['k', 2]]);
});

test('each cut short puts the start value back through the layer, never by the hand', async () => {
  const kit = demoKit('T');
  const w = world({ k: 'a' });
  const { hand, did } = recHand({ cutAt: 1 });
  await run(w, async () => {
    kit.begin(w.ctx);
    await assert.rejects(kit.each(hand, w.ctx, 'k', ['b', 'c'], () => hand.pause(500)), Interrupted);
  });
  assert.deepEqual(w.sets, [['k', 'b'], ['k', 'a']]);
  assert.ok(!did.some(([n]) => ['click', 'tick', 'choose'].includes(n)), 'nothing clicked back');
});
