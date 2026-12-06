import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chapterById } from '../../scripts/tours/chapters.mjs';
import { PLAYERS_ANIMATIONS_STEPS } from '../../scripts/tours/chapter-players-animations.mjs';
import { chapterSteps } from '../../scripts/shell/tour-chapter.mjs';
import { beginTour, endTour } from '../../scripts/shell/tour-session.mjs';
import { installTourSettings, tourWrites } from '../../scripts/shell/tour-settings.mjs';
import { PRACTICE_PLAYER_ID, practicePlayer, withPracticePlayer, seatedAsPlayer } from '../../scripts/shell/tour-player.mjs';
import { playerSubmissions, decide } from '../../scripts/core/player-recipes.mjs';
import { fakeHand, fakeWorkspace, assertCaptions, assertNoForbidden, withGlobals, expectedOptions } from '../helpers/tour-chapter-checks.mjs';

const ME = PRACTICE_PLAYER_ID;
const ENV = (modules = []) => ({ isGM: true, systemId: 'pf2e', modules: new Set(modules), jb2a: false, sequencer: false });

// A world for the chapter: the real tour session and settings layer, a game whose own settings.set records what would
// reach the world, a real player, and a workspace whose host reads players as main.mjs does (with the tour hooks).
function world({ gmWorkspace = false, gmReviewing = false } = {}) {
  const store = { playerAccess: 'approval', playerApprovals: {} };
  const real = [];
  const settings = { get: (ns, key) => store[key], set: async (...args) => { real.push(args); return args.at(-1); }, settings: new Map() };
  const rhea = { id: 'u-rhea', name: 'Rhea', isGM: false, getFlag: () => ({ recipes: [{ id: 'r1', name: 'Her bolt', trigger: 'attack', stages: [] }] }), setFlag: async () => { throw Error('a real user is never written'); } };
  const users = new Map([[rhea.id, rhea]]);
  const game = { user: { id: 'gm1', isGM: true }, users: { get: (id) => users.get(id), contents: [rhea] }, settings, modules: { get: () => undefined }, keybindings: { actions: new Map() } };
  installTourSettings(game);
  let reviewing = null;
  const reviewedUser = () => (reviewing ? users.get(reviewing) ?? (practicePlayer()?.id === reviewing ? practicePlayer() : null) : null);
  const previews = [];
  const host = {
    get playerMode() { return Boolean(reviewedUser()) || seatedAsPlayer(); },
    reviewing: () => { const u = reviewedUser(); return u ? { userId: u.id, userName: u.name } : null; },
    review: (id) => { reviewing = id && (users.get(id) || practicePlayer()?.id === id) ? id : null; },
    playerSubmissions: () => playerSubmissions(withPracticePlayer(Array.from(game.users.contents)), game.settings.get('animater', 'playerApprovals') ?? {}, game.settings.get('animater', 'playerAccess')),
    decidePlayerRecipe: (userId, recipe, status) => game.settings.set('animater', 'playerApprovals', decide(game.settings.get('animater', 'playerApprovals') ?? {}, userId, recipe, status)),
    play: async (r) => { previews.push(r); },
  };
  const w = Object.assign(fakeWorkspace(), { host, selected: null, studio: false, reviewStash: null, isStudio() { return !!this.studio; } });
  if (gmWorkspace) {
    w.drafts.set('gm-1', { id: 'gm-1', name: 'My recipe', stages: [] });
    w.dirty.add('gm-1');
    Object.assign(w, { page: 'flash', selected: 'gm-1' });
  }
  if (gmReviewing) { host.review('u-rhea'); w.reviewStash = { selected: 'gm-1', drafts: new Map(), dirty: new Set() }; }
  const elements = new Map();
  const el = (sel) => {
    if (!elements.has(sel)) elements.set(sel, { sel, dataset: {}, value: '', getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 10 }), scrollIntoView() {}, closest: () => null, querySelector: () => null, dispatchEvent: () => true });
    return elements.get(sel);
  };
  const document = { querySelector: (sel) => el(sel), querySelectorAll: () => [], dispatchEvent: () => true };
  w.root = document;
  const instances = new Map([['animater-workspace', { id: 'animater-workspace', rendered: gmWorkspace, hasFrame: true, workspace: w }]]);
  const tracked = [], borrowed = [], held = [], sets = [], settingsTabs = [];
  const ctx = {
    scene: { id: 'practice', tokens: [] },
    set: async (key, value) => { sets.push([key, value]); return game.settings.set('animater', key, value); },
    clock: () => {}, doc: async () => null, openSettings: async (tab) => { settingsTabs.push(tab); return null; },
    track: (a) => { tracked.push(a); return a; },
    borrow: (fn) => { borrowed.push(fn); },
    hold: (key, holder) => { held.push([key, holder]); },
  };
  const over = { foundry: { applications: { instances } }, canvas: { clientCoordinatesFromCanvas: (p) => p }, Hooks: { callAll() {} }, ui: {}, game, document };
  return { w, game, host, real, ctx, over, tracked, borrowed, held, sets, settingsTabs, previews, seen: [] };
}
// A hand whose clicks act as the workspace would.
function workspaceHand(x) {
  const { hand, did } = fakeHand();
  const { click } = hand;
  Object.assign(hand, { openSettings: async () => { did.push(['openSettings']); }, closeSettings: async () => { did.push(['closeSettings']); } });
  hand.click = async (sel) => {
    await click(sel);
    const { w, host } = x;
    const user = /\[data-user="([^"]+)"\]/.exec(sel)?.[1];
    const pg = /data-action="page"\]\[data-page="([\w-]+)"\]/.exec(sel)?.[1];
    if (pg) w.page = pg;
    if (pg === 'gm-recipes') x.seen.push(['seated', seatedAsPlayer(), host.playerMode, w.drafts.size]);
    if (/data-action="player-preview"/.test(sel)) { const row = host.playerSubmissions().find((r) => r.userId === user); if (row) await host.play(row.recipe, true); }
    if (/data-action="player-open"/.test(sel)) {
      x.seen.push(['open', [...w.dirty].some((id) => w.drafts.has(id))]);
      w.reviewStash ??= { selected: w.selected, drafts: w.drafts, dirty: w.dirty };
      host.review(user);
      Object.assign(w, { selected: 'tour-practice-sparkle', studio: true, drafts: new Map(), dirty: new Set() });
    }
    if (/data-action="review-approve"/.test(sel)) {
      const r = host.reviewing(), row = host.playerSubmissions().find((s) => s.userId === r?.userId);
      await host.decidePlayerRecipe(r.userId, row.recipe, 'approved');
    }
    if (/data-action="review-done"/.test(sel)) {
      host.review(null);
      Object.assign(w, { selected: w.reviewStash?.selected, drafts: w.reviewStash?.drafts ?? new Map(), dirty: w.reviewStash?.dirty ?? new Set(), studio: false, reviewStash: null });
    }
  };
  return { hand, did };
}
async function runSteps(x, steps = PLAYERS_ANIMATIONS_STEPS, times = 2) {
  const { hand, did } = workspaceHand(x);
  beginTour('gm1');
  try {
    await withGlobals(x.over, async () => { for (const s of steps) for (let i = 0; i < times; i++) await s.show(hand, x.ctx); });
    x.writes = tourWrites();
  } finally { endTour(); }
  await withGlobals(x.over, () => { for (const redraw of x.borrowed) redraw(); });
  return did;
}

test('claims playerAccess and covers it', () => {
  const chapter = chapterById('players-animations');
  assert.equal(chapter.steps, PLAYERS_ANIMATIONS_STEPS);
  assert.deepEqual([...chapter.claims.rows], ['playerAccess']);
  assert.deepEqual([...chapter.claims.surfaces], ['workspace.players']);
  const options = PLAYERS_ANIMATIONS_STEPS.filter((s) => s.kind === 'option').map((s) => [s.row, s.field]);
  assert.deepEqual(options, expectedOptions(['playerAccess']));
  assert.equal(PLAYERS_ANIMATIONS_STEPS[0].kind, 'show');
  assert.ok(Object.isFrozen(PLAYERS_ANIMATIONS_STEPS) && PLAYERS_ANIMATIONS_STEPS.every(Object.isFrozen));
  const x = world();
  const without = chapterSteps(chapter, new Map(), x.ctx, null, { env: ENV(), active: () => true });
  const withIt = chapterSteps(chapter, new Map(), x.ctx, null, { env: ENV(['pf2e-combater']), active: () => true });
  assert.equal(withIt.length, PLAYERS_ANIMATIONS_STEPS.length);
  assert.equal(without.length, PLAYERS_ANIMATIONS_STEPS.length - 1, 'the finisher picks need PF2e Combater');
});

test('runs on fakes, writes only through ctx', async () => {
  const x = world();
  const did = await runSteps(x);
  assert.equal(x.real.length, 0, 'nothing reaches the world settings');
  assert.ok(x.sets.every(([key]) => key === 'playerAccess'), 'ctx.set only for Player animations');
  assert.ok(x.sets.some(([, v]) => v === 'approval') && x.sets.some(([, v]) => v === 'free') && x.sets.some(([, v]) => v === 'off'));
  const keys = x.writes.map((wr) => wr.key).sort();
  assert.deepEqual(keys, ['playerAccess', 'playerApprovals'], 'the approval went through the layer');
  const approvals = x.writes.find((wr) => wr.key === 'playerApprovals').value;
  assert.deepEqual(Object.keys(approvals), [ME], 'only the practice player was decided on');
  assert.equal(approvals[ME]['tour-practice-sparkle'].status, 'approved');
  assert.equal(x.writes.find((wr) => wr.key === 'playerAccess').value, 'approval', 'Player animations ends where it began');
  assert.ok(x.previews.some((r) => r.name === 'Practice: sparkle strike'), "the practice player's animation previews");
  assert.ok(did.some(([n]) => n === 'openSettings') && did.some(([n]) => n === 'closeSettings'), 'the finisher picks are shown in the settings');
  assert.ok(x.held.some(([key]) => key === 'studio'), 'the practice finisher is held for Back and Replay');
  assert.deepEqual(x.settingsTabs.at(-1), 'automation');
  // Seated as the player: the GM's drafts set aside, the library a player's.
  assert.ok(x.seen.some(([k, seated, mode]) => k === 'seated' && seated && mode), 'seated while on the GM recipes page');
  assert.ok(x.seen.filter(([k]) => k === 'open').every(([, blocked]) => !blocked), 'nothing unsaved blocks Open in Studio');
  assert.equal(seatedAsPlayer(), false);
  assert.equal(x.host.reviewing(), null);
  assert.ok(x.tracked.some((a) => a?.id === 'animater-workspace'), 'a workspace the tour opened closes with it');
  assertNoForbidden(did);
});

test('every [data-user] click names tourPracticePlayer', async () => {
  const x = world();
  const did = await runSteps(x);
  const userClicks = did.filter(([n, s]) => ['click', 'tick', 'choose'].includes(n) && typeof s === 'string' && s.includes('[data-user'));
  assert.ok(userClicks.length >= 3, 'preview and open at least');
  for (const [, s] of userClicks) assert.ok(s.includes(`[data-user="${ME}"]`), s);
  assert.ok(!did.some(([n, s]) => n === 'click' && /player-(block|approve|decline|unblock)/.test(s)), 'the row is decided only through the review banner');
});

test("the GM's workspace and review come back after the chapter", async () => {
  const x = world({ gmWorkspace: true });
  await runSteps(x);
  assert.ok(!x.tracked.some((a) => a?.id === 'animater-workspace'), "the GM's workspace is never tracked");
  assert.ok(x.seen.some(([k]) => k === 'open') && x.seen.filter(([k]) => k === 'open').every(([, blocked]) => !blocked), "the GM's unsaved draft never blocks Open in Studio");
  assert.ok(x.seen.some(([k, seated, , drafts]) => k === 'seated' && seated && drafts === 0), "the GM's drafts are not shown as the player's");
  assert.equal(x.w.page, 'flash');
  assert.equal(x.w.selected, 'gm-1');
  assert.deepEqual([...x.w.drafts.keys()], ['gm-1']);
  assert.ok(x.w.dirty.has('gm-1'), 'still unsaved');
  assert.equal(x.w.reviewStash, null);
  const y = world({ gmWorkspace: true, gmReviewing: true });
  const stash = y.w.reviewStash;
  await runSteps(y);
  assert.equal(y.host.reviewing()?.userId, 'u-rhea', "the GM's own review of a real player is open again");
  assert.equal(y.w.reviewStash, stash);
});

test('a step cut short leaves nothing for the next', async () => {
  const x = world({ gmWorkspace: true });
  const { hand } = workspaceHand(x);
  const [, seat, review] = PLAYERS_ANIMATIONS_STEPS;
  beginTour('gm1');
  try {
    await withGlobals(x.over, async () => {
      // The seat step cut short by Next while seated: its pause wakes only after the next step began.
      const pause = hand.pause;
      let wake;
      hand.pause = (ms) => (seatedAsPlayer() && !wake ? new Promise((_, reject) => { wake = () => reject(new Error('Interrupted')); }) : pause(ms));
      const cut = seat.show(hand, x.ctx).catch(() => {});
      for (let i = 0; i < 50 && !wake; i++) await new Promise((r) => setImmediate(r));
      assert.ok(wake && seatedAsPlayer(), 'cut while seated');
      hand.pause = pause;
      const next = review.show(hand, x.ctx);
      await next;
      assert.equal(seatedAsPlayer(), false, 'the next step unseated');
      // The late finally does not undo the next run.
      wake();
      await cut;
      assert.equal(seatedAsPlayer(), false);
      assert.equal(x.host.reviewing(), null);
      assert.deepEqual([...x.w.drafts.keys()], ['gm-1'], "the GM's drafts are back");
    });
  } finally { endTour(); }
});

test('captions', () => {
  assertCaptions(PLAYERS_ANIMATIONS_STEPS);
  assert.deepEqual(PLAYERS_ANIMATIONS_STEPS.filter((s) => s.kind !== 'option').map((s) => s.say), [
    'Players can make animations for their own characters; you approve them here.',
    "This is the player's own workspace: your recipes to look at, and Copy to mine.",
    'Open one to review it: approve, decline, or open it in the Studio.',
    "An approved animation can be revoked, or a player's turned off altogether.",
    'With PF2e Combater, players also pick finishers for their strikes.',
  ]);
});

// Seen live: the practice player's preview played under the workspace, and its "Previewed Practice player's ..." notice
// was still over the player's own workspace in the next step.
test('the preview plays with the workspace hidden but for the press, and the next step starts without its notice', async () => {
  const x = world({ gmWorkspace: true });
  const wsEl = { style: { visibility: '' }, contains: (el) => /#animater-workspace/.test(el?.sel ?? '') };
  x.over.foundry.applications.instances.get('animater-workspace').element = wsEl;
  const seen = [];
  const play = x.host.play;
  x.host.play = async (r, local) => { seen.push(wsEl.style.visibility); return play(r, local); };
  const { hand } = workspaceHand(x);
  const pause = hand.pause;
  hand.pause = async (n) => { if (n === 2500) seen.push(wsEl.style.visibility); return pause(n); };
  beginTour('gm1');
  try {
    await withGlobals(x.over, async () => {
      await PLAYERS_ANIMATIONS_STEPS[0].show(hand, x.ctx);
      x.w.message = "Previewed Practice player's 'Practice: sparkle strike'.";
      await PLAYERS_ANIMATIONS_STEPS[1].show(hand, x.ctx);
    });
  } finally { endTour(); }
  assert.deepEqual(seen, ['', 'hidden'], 'seen for the press, hidden while it plays');
  assert.equal(wsEl.style.visibility, '');
  assert.equal(x.w.message, '', 'the notice from the step before is gone');
});
