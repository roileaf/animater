import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chapterById } from '../../scripts/tours/chapters.mjs';
import { BOSS_ENTRANCE_STEPS, DESIGNS } from '../../scripts/tours/chapter-boss-entrance.mjs';
import { BOSS_CARDS } from '../../scripts/engines/showcase/boss-entrance.mjs';
import { fakeWorld, runTwice } from '../helpers/tour-world.mjs';
import { fakeHand, assertCaptions, assertNoForbidden } from '../helpers/tour-chapter-checks.mjs';
import { Interrupted } from '../../scripts/ui/tour-engine.mjs';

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

test('the crown step cut short sends its stop for everyone only while the play is still on (after Stop it would go unmuted)', async () => {
  const w = fakeWorld();
  try {
    const stops = [];
    w.game.modules.get('animater').api.stopBossEntrance = (o) => { stops.push(o); };
    const q = globalThis.document.querySelector;
    const el = () => ({ click() {}, disabled: false, scrollIntoView() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 10, height: 10 }), closest: () => null, dataset: {} });
    globalThis.document.querySelector = (sel) => q(sel) ?? (sel.startsWith('.animater-boss-panel') ? el() : null);
    const step = BOSS_ENTRANCE_STEPS.find((s) => /crown on a creature/.test(s.say));
    const everyone = () => stops.filter((o) => o?.everyone === true).length;
    for (const [stopped, sends] of [[false, 2], [true, 1]]) {
      stops.length = 0;
      // ctx.hold throws once the play has stopped (tour-chapter's alive guard).
      w.ctx.hold = () => { if (stopped) throw new Interrupted(); };
      const { hand } = fakeHand();
      const pause = hand.pause;
      // Cut while the card is seen (the look after it came: the arrival is waited for in tenths first).
      hand.pause = async (ms) => { if (ms === 3500) throw new Interrupted(); return pause(ms); };
      await assert.rejects(step.show(hand, w.ctx), Interrupted);
      assert.equal(everyone(), sends, stopped ? 'only the stage\'s, before the cut' : 'the stage\'s and the cut step\'s');
    }
  } finally { w.restore(); }
});

test('no say repeats a hint', () => {
  assertCaptions(BOSS_ENTRANCE_STEPS);
});

// ---- what each step shows is in view, on a clean floor
// The camera's pans on the fake canvas, and whether a pan shows a box whole. The screen is a narrow 1000 x 900 (as the
// open map beside the settings window is): framed on the tokens alone, a demo east of Brute would be cut off.
function pans(w) {
  const list = [];
  globalThis.canvas.animatePan = async (o) => { list.push(o); };
  globalThis.innerWidth = 1000; globalThis.innerHeight = 900;
  // The settings window opened beside the field stands at the screen's right edge: the whole 1000 px is open map.
  w.ctx.openSettings = async () => ({ element: { style: {}, classList: { toggle() {} }, getBoundingClientRect: () => ({ left: 1000 }) }, setPosition() {} });
  const restore = w.restore;
  w.restore = () => { delete globalThis.innerWidth; delete globalThis.innerHeight; restore(); };
  return list;
}
const shows = (pan, { x0, y0, x1, y1 }) => !!pan?.scale && pan.x - 500 / pan.scale <= x0 && pan.x + 500 / pan.scale >= x1 && pan.y - 450 / pan.scale <= y0 && pan.y + 450 / pan.scale >= y1;
// The api's floor cleaning recorded: floor blood wiped, ground marks cleared (with their options).
function floorCalls(w) {
  const cleared = [], marks = [];
  Object.assign(w.game.modules.get('animater').api, { debug: { floorBlood: { clear: () => cleared.push(1), hit() {} } }, clearGroundMarks: (o) => marks.push(o) });
  return { cleared, marks };
}
// The Boss entrance panel on the page (every control in it answers), and the title card once `card()` says it shows.
function withPanel(w, card = () => false) {
  const q = globalThis.document.querySelector;
  const el = () => ({ click() {}, disabled: false, checked: true, open: true, scrollIntoView() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 10, height: 10 }), closest: () => null, dataset: {} });
  globalThis.document.querySelector = (sel) => q(sel) ?? (sel.startsWith('.animater-boss-panel') || sel.startsWith('[data-tool="animaterBossEntrance"]') || sel.startsWith('[data-control') ? el() : sel === '.animater-boss-entrance' && card() ? el() : null);
}

test('every stage frames Brute where he arrives and cleans the floor here', async () => {
  const w = fakeWorld();
  try {
    const list = pans(w);
    const { marks } = floorCalls(w);
    for (const s of BOSS_ENTRANCE_STEPS) {
      list.length = 0;
      await s.show(fakeHand().hand, w.ctx);
      assert.ok(list.some((p) => shows(p, { x0: 1300, y0: 600, x1: 1800, y1: 1100 })), `${s.say} frames Brute`);
    }
    assert.ok(marks.length >= BOSS_ENTRANCE_STEPS.length && marks.every((o) => o?.everyone === false));
  } finally { w.restore(); }
});

test('the six looks: each preview waits for its title card, then lets it be seen before Stop', async () => {
  const w = fakeWorld();
  try {
    let shown = false;
    withPanel(w, () => shown);
    const { hand, did } = fakeHand();
    // The card comes once the arrival has run a while (a few tenths in).
    let tenths = 0;
    hand.pause = async (ms) => { did.push(['pause', ms]); if (ms === 100 && ++tenths % 5 === 0) shown = true; };
    hand.click = async (sel) => { did.push(['click', sel]); if (/data-bp-(preview|stop)/.test(sel)) { shown = false; tenths = 0; } };
    await BOSS_ENTRANCE_STEPS.find((s) => s.say === 'Six title card looks.').show(hand, w.ctx);
    const looks = did.map(([n, v], i) => (n === 'pause' && v === 2200 ? i : -1)).filter((i) => i >= 0);
    assert.equal(looks.length, DESIGNS.length, 'one look per design');
    for (const i of looks) {
      const before = did.slice(0, i).reverse();
      const sinceClick = before.findIndex(([n, s]) => n === 'click' && /data-bp-preview/.test(s));
      assert.ok(before.slice(0, sinceClick).some(([n, v]) => n === 'pause' && v === 100), 'waited for the card after Preview');
    }
  } finally { w.restore(); }
});
