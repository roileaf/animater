import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chapterById } from '../../scripts/tours/chapters.mjs';
import { BOSS_ENTRANCE_STEPS, DESIGNS } from '../../scripts/tours/chapter-boss-entrance.mjs';
import { BOSS_CARDS } from '../../scripts/engines/showcase/boss-entrance.mjs';
import { fakeWorld, runTwice } from '../helpers/tour-world.mjs';
import { fakeHand, assertCaptions, assertNoForbidden } from '../helpers/tour-chapter-checks.mjs';

test('the boss-entrance chapter: claims and kinds', () => {
  const chapter = chapterById('boss-entrance');
  assert.equal(chapter.steps, BOSS_ENTRANCE_STEPS);
  assert.deepEqual(chapter.claims.rows ?? [], [], 'it claims no settings row');
  assert.deepEqual([...chapter.claims.tools], ['toolBossEntrance']);
  assert.deepEqual([...chapter.claims.surfaces], ['hud.boss', 'panel.boss', 'workspace.showcase']);
  const kinds = BOSS_ENTRANCE_STEPS.map((s) => s.kind);
  assert.deepEqual(kinds, ['show', 'setup', 'setup', 'setup', 'setup', 'setup'], 'a show, five setups and no option steps');
  for (const step of BOSS_ENTRANCE_STEPS) assert.equal(typeof step.show, 'function');
  assert.ok(Object.isFrozen(BOSS_ENTRANCE_STEPS) && BOSS_ENTRANCE_STEPS.every(Object.isFrozen));
});

test('the six title card looks are the panel\'s own', () => {
  assert.deepEqual([...DESIGNS], Object.keys(BOSS_CARDS));
});

for (const [systemId, type] of [['pf2e', 'npc'], ['daggerheart', 'adversary']]) {
  test(`its steps run twice on a fake world with no direct writes (${systemId})`, async () => {
    const w = fakeWorld({ systemId });
    try {
      const { hand, did } = fakeHand();
      await runTwice(BOSS_ENTRANCE_STEPS, hand, w.ctx);
      assert.deepEqual(w.world, [], 'no real document is written');
      assert.deepEqual(w.made.map(([t, d]) => [t, d.type, d.name]), [['Actor', type, 'Brute']], 'one practice NPC actor for Brute, made once');
      assert.equal(w.brute.actor?.type, type);
      assert.ok(w.brute.actor.flags.animater.practice, 'Brute is linked to the practice actor');
      assert.deepEqual(w.scene.embedded.filter(([t]) => t !== 'Token'), [], 'only token writes, on the practice scene');
      assert.ok(did.some(([name]) => name === 'pause'));
      assertNoForbidden(did);
    } finally { w.restore(); }
  });
}

test('the show plays a local preview of Brute with his card, and the stages stop any entrance for everyone', async () => {
  const w = fakeWorld();
  try {
    const plays = [], stops = [];
    Object.assign(w.game.modules.get('animater').api, { bossEntrance: (id, o) => { plays.push([id, o]); return Promise.resolve(true); }, stopBossEntrance: (o) => { stops.push(o); } });
    await runTwice(BOSS_ENTRANCE_STEPS.slice(0, 1), fakeHand().hand, w.ctx);
    assert.deepEqual(plays, [[w.brute.id, { card: true }], [w.brute.id, { card: true }]], 'a preview: no everyone');
    assert.ok(stops.some((o) => o?.everyone === true));
  } finally { w.restore(); }
});

test('every panel the chapter opens is tracked, and closing it stops the entrance for everyone while touring', async () => {
  const w = fakeWorld();
  try {
    const stops = [];
    w.game.modules.get('animater').api.stopBossEntrance = (o) => { stops.push(o); };
    await runTwice(BOSS_ENTRANCE_STEPS, fakeHand().hand, w.ctx);
    const closers = w.tracked.filter((t) => typeof t?.close === 'function');
    assert.ok(closers.length >= 1, 'the panel and the HUD go to ctx.track');
    // One closer for the panel per play, however many times a step opened it.
    stops.length = 0;
    w.brute.object.control();
    for (const c of closers) await c.close();
    assert.ok(stops.some((o) => o?.everyone === true), 'the closer stops the entrance for everyone');
    assert.equal(w.brute.object.controlled, false, 'the closer lets go of the selection');
  } finally { w.restore(); }
});

test('no say repeats a hint', () => {
  assertCaptions(BOSS_ENTRANCE_STEPS);
});
