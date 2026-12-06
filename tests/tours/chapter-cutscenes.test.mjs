import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chapterById } from '../../scripts/tours/chapters.mjs';
import { CUTSCENES_STEPS, PRACTICE_CAST, reuseCutscene, cutscenesSurface, seededCutscene, deps } from '../../scripts/tours/chapter-cutscenes.mjs';
import { cutTourSteps, tourCast, CUT_TOUR_ID } from '../../scripts/ui/cutscene-tour.mjs';
import { practiceTokenData } from '../../scripts/shell/cutscene-practice-scene.mjs';
import { restoreSnapshot } from '../../scripts/shell/cutscene-editor.mjs';
import { Interrupted } from '../../scripts/ui/tour-engine.mjs';
import { chapterSteps } from '../../scripts/shell/tour-chapter.mjs';
import { fakeHand, assertCaptions, assertNoForbidden, withGlobals, HINTS } from '../helpers/tour-chapter-checks.mjs';

const REAL = { ...deps };
const SRC = readFileSync(new URL('../../scripts/tours/chapter-cutscenes.mjs', import.meta.url), 'utf8');
const EDITOR = readFileSync(new URL('../../scripts/shell/cutscene-editor.mjs', import.meta.url), 'utf8');
const ENV = { isGM: true, systemId: 'pf2e', modules: new Set(), jb2a: false, sequencer: false };
const CAST = { a: { id: 'tA', name: 'Aria' }, b: { id: 'tB', name: 'Brute' } };
const [SHOW, LIST, JOURNAL] = CUTSCENES_STEPS;
const FIRST = CUTSCENES_STEPS.filter((s) => s.reused).slice(0, 7);
const FINISH = CUTSCENES_STEPS.filter((s) => s.reused).slice(7);
const LIBRARY = CUTSCENES_STEPS.at(-1);

// A world for the chapter: the editor, the 🎬 list and startCutsceneTour as fakes (through deps), every element on
// screen unless `missing` says otherwise, the canvas on the practice scene unless `scene` says otherwise.
function world({ scene = 'practice', missing = () => false } = {}) {
  const x = {
    editor: { open: false }, list: false, touring: false, calls: [], hosts: [], opens: [], closes: 0, goBacks: 0, restores: [],
    tracked: [], held: [], docs: [], sheets: [], saved: [],
  };
  const elements = new Map();
  const el = (sel) => {
    if (!elements.has(sel)) elements.set(sel, { sel, dataset: {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 10, height: 10 }), scrollIntoView() {} });
    return elements.get(sel);
  };
  x.elements = elements;
  x.document = { querySelector: (sel) => (missing(sel) ? null : el(sel)), querySelectorAll: () => [] };
  Object.assign(deps, {
    editorOpen: () => x.editor.open,
    openCutsceneEditor: (id, opts) => { x.opens.push([id, opts]); x.editor.open = true; return true; },
    closeCutsceneEditor: () => { x.closes++; x.editor.open = false; },
    cutsceneListOpen: () => x.list,
    closeCutsceneList: () => { x.list = false; },
    toggleCutsceneList: () => { x.list = !x.list; },
    loadCutscenes: (s) => (s?.id === 'practice' ? { cs1: { id: 'cs1', name: 'Cutscene 1' }, ...Object.fromEntries(x.saved.map(([, cs]) => [cs.id, cs])) } : {}),
    saveCutscene: async (s, cs) => { x.saved.push([s, cs]); },
    viewScene: async () => true,
    // The editor's own tour as it behaves: none while one runs or the editor is closed; the run gets a host whose
    // practice cutscene snapshots and restores; the promise ends after the run (goBack) and reopens the editor.
    startCutsceneTour: (which, run, ops) => {
      if (!x.editor.open || x.touring) return null;
      x.calls.push({ which, run, ops });
      x.touring = true;
      const ac = new AbortController();
      let active = true;
      const state = { cs: 'empty', t: 0, sel: null, lib: { tab: 'fx' }, view: 'dir', follow: true };
      const host = {
        root: x.document, signal: ac.signal, abort: () => ac.abort(), state, practice: () => active, playing: () => false,
        snapshot: () => structuredClone(state),
        restore: (s) => { if (!active) return; Object.assign(state, structuredClone(s)); x.restores.push([which, structuredClone(s)]); },
      };
      x.hosts.push(host);
      return (async () => {
        await ops.make();
        try { await run(host, which, CAST); } finally {
          active = false;
          x.touring = false;
          x.goBacks++;
          x.editor.open = true;
          await ops.drop(ops.scene('practice'));
        }
      })();
    },
  });
  x.ctx = {
    scene: { id: 'practice' },
    set: async () => {}, clock: () => {}, openSettings: async () => null,
    doc: async (type, data) => {
      const sheet = { id: `JournalSheet-j${x.docs.length + 1}`, rendered: false, renders: 0, closed: 0, render: async () => { sheet.renders++; sheet.rendered = true; }, close: async () => { sheet.closed++; sheet.rendered = false; } };
      const d = { id: `j${x.docs.length + 1}`, type, data, sheet };
      x.docs.push(d);
      x.sheets.push(sheet);
      return d;
    },
    track: (a) => { x.tracked.push(a); return a; },
    borrow: () => {},
    hold: (key, holder) => { x.held.push([key, holder]); },
  };
  x.over = {
    document: x.document,
    canvas: { scene: { id: scene } },
    game: { user: { id: 'gm1', isGM: true }, scenes: { get: () => null }, journal: { get: (id) => x.docs.find((d) => d.id === id) ?? null } },
    foundry: { applications: { instances: new Map() } },
    ui: {},
    console: { ...console, warn() {} },
  };
  return x;
}
const reset = () => Object.assign(deps, REAL);

// A recording hand with the editor's primitives (recorded instead of played out in real time); the 🎬 tool toggles
// the list as the toolbar would.
function cutHand(x) {
  const { hand, did } = fakeHand();
  const rec = (name) => async (...args) => { did.push([name, ...args]); return null; };
  Object.assign(hand, {
    grid: () => 100, tokenCentre: () => ({ x: 0, y: 0 }), frame: () => ({ x: 0, y: 0, w: 10, h: 10 }),
    boardDrag: rec('boardDrag'), scrubTo: rec('scrubTo'), dropCard: rec('dropCard'), dropOnTimeline: rec('dropOnTimeline'),
    typeWords: rec('typeWords'), pointAt: rec('pointAt'), waitPlayed: rec('waitPlayed'),
  });
  const { click } = hand;
  hand.click = async (sel) => { await click(sel); if (/\[data-tool="animaterCutscenes"\]$/.test(sel)) deps.toggleCutsceneList(); };
  return { hand, did };
}
async function runSteps(x, steps = CUTSCENES_STEPS, times = 2) {
  const { hand, did } = cutHand(x);
  await withGlobals(x.over, async () => { for (const step of steps) for (let i = 0; i < times; i++) await step.show(hand, x.ctx); });
  return did;
}
const holderOf = (x) => x.held.findLast(([key]) => key === 'cutscene')[1];
const stop = (x) => withGlobals(x.over, async () => { for (const a of x.tracked) await a.close(); });

test('cutscenes is a written chapter: a play, the list and a journal, both Show me tours, then the library', () => {
  const chapter = chapterById('cutscenes');
  assert.equal(chapter.steps, CUTSCENES_STEPS);
  assert.deepEqual([...chapter.claims.tools], ['toolCutscenes']);
  assert.deepEqual([...chapter.claims.surfaces], ['editor.cutscene']);
  assert.equal(CUTSCENES_STEPS[0].kind, 'show');
  assert.ok(CUTSCENES_STEPS.slice(1).every((s) => s.kind === 'setup'));
  assert.equal(CUTSCENES_STEPS.length, 3 + 7 + 6 + 1);
  assert.ok(Object.isFrozen(CUTSCENES_STEPS) && CUTSCENES_STEPS.every(Object.isFrozen));
});

test('cutscenes reuses both tours without intro or outro, names from the practice tokens', () => {
  assert.deepEqual(PRACTICE_CAST, { a: { id: '', name: 'Aria' }, b: { id: '', name: 'Brute' } });
  // The cast the editor makes from the practice scene's tokens says the same words.
  const live = tourCast(practiceTokenData().map((t, i) => ({ id: `t${i}`, name: t.name })), 2);
  for (const t of ['first', 'finish']) {
    assert.deepEqual(reuseCutscene(t).map((s) => s.say), cutTourSteps(t, PRACTICE_CAST).slice(1, -1).map((s) => s.say));
    assert.deepEqual(reuseCutscene(t).map((s) => s.say), cutTourSteps(t, live).slice(1, -1).map((s) => s.say));
  }
  const reused = CUTSCENES_STEPS.filter((s) => s.reused).map((s) => s.say);
  assert.deepEqual(reused, [...cutTourSteps('first', CAST).slice(1, -1), ...cutTourSteps('finish', CAST).slice(1, -1)].map((s) => s.say));
  assert.ok(!reused.some((say) => /Press <b>(Next|Finish)<\/b>/.test(say)), 'no step says Press Next or Finish');
  assert.match(reused.join(' '), /Aria/);
  assert.match(reused.join(' '), /Brute/);
});

test('practice uses the welcome scene: ops.make returns ctx.scene and drop does nothing', async () => {
  const x = world();
  try {
    await runSteps(x, [SHOW], 1);
    assert.equal(x.calls.length, 1);
    const { which, ops } = x.calls[0];
    assert.equal(which, 'finish');
    assert.deepEqual(x.opens, [[null, undefined]], 'the editor opened on the practice scene (its first cutscene, or a new one)');
    assert.equal(await ops.make(), x.ctx.scene);
    assert.equal(ops.go, deps.viewScene);
    assert.equal(await ops.drop(x.ctx.scene), undefined);
    await withGlobals(x.over, () => assert.equal(ops.scene('practice'), x.ctx.scene, 'home is the practice scene: no scene switch'));
  } finally { reset(); }
});

test('nothing opens or starts while the canvas shows another scene', async () => {
  const x = world({ scene: 'gm-scene' });
  try {
    await runSteps(x);
    assert.deepEqual(x.opens, []);
    assert.equal(x.calls.length, 0);
    assert.equal(x.docs.length, 0);
  } finally { reset(); }
});

test('the seeded play: dusk, rain and a launch played, then the empty cutscene back', async () => {
  const cs = seededCutscene(CAST);
  assert.equal(cs.id, CUT_TOUR_ID);
  assert.deepEqual(cs.sun.map((k) => [k.t, k.hour]), [[0, 18]]);
  assert.deepEqual(cs.clips.map((c) => [c.type, c.t]), [['wx', 0.5], ['fin', 1]]);
  const fin = cs.clips.find((c) => c.type === 'fin');
  assert.deepEqual([fin.finisher, fin.on, fin.from], ['launch', 'tB', 'tA']);
  const x = world();
  try {
    const did = await runSteps(x, [SHOW], 1);
    const host = x.hosts[0];
    const seeded = x.restores.find(([, s]) => s.cs !== 'empty');
    assert.ok(seeded, 'the seed was put in the editor');
    assert.equal(restoreSnapshot(seeded[1].cs).clips.length, 2);
    assert.ok(did.some(([n, s]) => n === 'click' && /\[data-act="play"\]$/.test(s)));
    assert.deepEqual(did.find(([n]) => n === 'waitPlayed'), ['waitPlayed', 6000], 'the play is waited for, bounded');
    assert.equal(host.state.cs, 'empty', 'the empty cutscene is back');
  } finally { reset(); }
});

test("a cut-short play's late put-back leaves the next run alone", async () => {
  const x = world();
  try {
    const { hand } = cutHand(x);
    let wake;
    hand.waitPlayed = () => new Promise((r) => { wake = r; });
    await withGlobals(x.over, async () => {
      const first = SHOW.show(hand, x.ctx);
      while (!wake) await new Promise((r) => setTimeout(r, 1));
      // Replay: the next run begins while the first still waits; it seeds again.
      const { hand: h2 } = cutHand(x);
      h2.waitPlayed = async () => { throw new Interrupted(); };
      await assert.rejects(SHOW.show(h2, x.ctx), Interrupted);
      const before = x.restores.length;
      x.hosts[0].state.cs = 'second run';
      wake();
      await first;
      assert.equal(x.restores.length, before, 'the stale run put nothing back');
      assert.equal(x.hosts[0].state.cs, 'second run');
    });
  } finally { reset(); }
});

test('the list and the journal close the editor first (it hides the controls)', async () => {
  const x = world();
  try {
    await runSteps(x, [SHOW], 1);
    assert.equal(x.editor.open, true);
    const did = await runSteps(x, [LIST], 1);
    assert.equal(x.goBacks, 1, 'the inner tour was let go');
    assert.equal(x.editor.open, false);
    assert.ok(did.some(([n, s]) => n === 'click' && /\[data-tool="animaterCutscenes"\]$/.test(s)));
    for (const sel of ['[data-q="show"]', '[data-q="edit"]', '[data-drag-cs]']) assert.ok(x.elements.has(`[data-cutscene-list] ${sel}`), `points at ${sel}`);
    assert.equal(x.list, false, 'the list is closed again');
  } finally { reset(); }
});

test('Stop resolves the inner run and closes the editor', async () => {
  const x = world();
  try {
    await runSteps(x, FIRST.slice(0, 2), 1);
    assert.equal(x.tracked.length, 1, 'one tracked close a play');
    assert.equal(x.touring, true);
    await stop(x);
    assert.equal(x.touring, false, 'the inner run resolved');
    assert.equal(x.goBacks, 1);
    assert.equal(x.editor.open, false, 'the editor closed');
    assert.ok(x.closes >= 1);
  } finally { reset(); }
});

test('Stop landing after the tour was called but before its run resolves', async () => {
  const x = world();
  try {
    let open;
    const gate = new Promise((r) => { open = r; });
    const real = deps.startCutsceneTour;
    deps.startCutsceneTour = (which, run, ops) => real(which, run, { ...ops, make: async () => { await gate; return ops.make(); } });
    const { hand } = cutHand(x);
    await withGlobals(x.over, async () => {
      const shown = FIRST[0].show(hand, x.ctx).catch(() => null);
      while (!x.calls.length) await new Promise((r) => setTimeout(r, 1));
      const stopped = stop(x);
      open();
      const result = await Promise.race([stopped.then(() => 'stopped'), new Promise((r) => setTimeout(() => r('hung'), 500))]);
      assert.equal(result, 'stopped');
      assert.equal(x.touring, false, 'the inner run resolved');
      assert.equal(x.editor.open, false);
      await shown;
    });
  } finally { reset(); }
});

test('a cut list or journal step leaves nothing open over the next step', async () => {
  const x = world();
  try {
    const { hand } = cutHand(x);
    let wake;
    // The list step cut short by Next: its pause throws Interrupted late, after the next step began.
    hand.pause = (ms) => (ms === 500 ? new Promise((r, j) => { wake = () => j(new Interrupted()); }) : Promise.resolve());
    await withGlobals(x.over, async () => {
      const cut = LIST.show(hand, x.ctx).catch(() => null);
      while (!wake) await new Promise((r) => setTimeout(r, 1));
      assert.equal(x.list, true, 'the list is open mid-step');
      const { hand: next } = cutHand(x);
      await JOURNAL.show(next, x.ctx);
      assert.equal(x.list, false, 'the next step closed it');
      wake();
      await cut;
      assert.equal(x.list, false);
      // The journal step cut short: its sheet left open, closed by the step after.
      const { hand: h3 } = cutHand(x);
      let wake3;
      h3.pause = (ms) => (ms === 1200 ? new Promise((r, j) => { wake3 = () => j(new Interrupted()); }) : Promise.resolve());
      const sheet = x.docs[0].sheet;
      const cut3 = JOURNAL.show(h3, x.ctx).catch(() => null);
      while (!wake3) await new Promise((r) => setTimeout(r, 1));
      assert.equal(sheet.rendered, true, 'the sheet is open mid-step');
      const closedBefore = sheet.closed;
      await LIBRARY.show(next, x.ctx);
      assert.equal(sheet.rendered, false, 'the next step closed the sheet');
      wake3();
      await cut3;
      assert.equal(sheet.closed, closedBefore + 1, "the cut step's stale finally closed nothing more");
    });
  } finally { reset(); }
});

test('the editor closing ends the inner tour (its signal)', async () => {
  const x = world();
  try {
    await runSteps(x, FIRST.slice(0, 1), 1);
    x.hosts[0].abort();
    await new Promise((r) => setTimeout(r, 5));
    assert.equal(x.goBacks, 1);
  } finally { reset(); }
});

test('Back restores the practice cutscene', async () => {
  const x = world();
  try {
    const { hand } = cutHand(x);
    await withGlobals(x.over, async () => {
      await FIRST[0].show(hand, x.ctx);
      const host = x.hosts[0];
      assert.equal(host.state.cs !== 'empty', true, "the tour's first step starts from a blank practice cutscene");
      host.state.cs = 'framed';
      const holder = holderOf(x);
      const before = holder.snapshot();
      assert.deepEqual([before.which, before.s.cs], ['first', 'framed']);
      host.state.cs = 'walked';
      holder.restore(before);
      assert.equal(host.state.cs, 'framed', 'Back puts the cutscene back at once');
      // The next steps go on with the same tour and cutscene.
      await FIRST[1].show(hand, x.ctx);
      assert.equal(x.calls.length, 1);
      assert.equal(host.state.cs, 'framed');
      // On to the finishing blow: the first tour let go, the finish one started.
      await FINISH[0].show(hand, x.ctx);
      assert.equal(x.calls.length, 2);
      assert.equal(x.calls[1].which, 'finish');
      // Back across the tours: the snapshot waits for the first tour's step, which starts it again and puts it back.
      holder.restore(before);
      await FIRST[1].show(hand, x.ctx);
      assert.equal(x.calls.length, 3);
      assert.equal(x.hosts[2].state.cs, 'framed');
    });
  } finally { reset(); }
});

test('reused steps play the live tour step with the editor cast', async () => {
  const x = world();
  try {
    const did = await runSteps(x, [FINISH[3]], 1);
    // In the inspector, Struck from: A token, and the cast's A picked.
    assert.ok(did.some(([n, s, v]) => n === 'choose' && s === '[data-field="fin-from"]' && v === 'tA'));
  } finally { reset(); }
});

test('reused steps carry a surface made safely before the tour exists', async () => {
  for (const step of CUTSCENES_STEPS) assert.equal(step.surface, cutscenesSurface);
  const x = world();
  try {
    const steps = chapterSteps(chapterById('cutscenes'), new Map(), x.ctx, null, { env: ENV, active: () => true });
    const { hand } = fakeHand();
    await withGlobals(x.over, async () => {
      for (const s of steps) {
        const surface = s.surface(hand);
        assert.equal(typeof surface.waitPlayed, 'function');
        await assert.rejects(surface.pointAt('[data-act="present"]'), Interrupted, 'no host yet: the step just ends');
      }
    });
  } finally { reset(); }
});

test('never clicks present, show, the grip or the journal link; the player view is clicked and the director view back', async () => {
  const x = world();
  try {
    const did = await runSteps(x);
    assertNoForbidden(did);
    for (const [n, s] of did) {
      if (!['click', 'tick', 'choose'].includes(n) || typeof s !== 'string') continue;
      assert.ok(!/data-act="present"|data-q="show"|data-drag-cs|cutscene-link|content-link/.test(s), `${n} on ${s}`);
    }
    // The Player view step shows the player's view (a look only: nothing is presented) and always comes back to the
    // director's view, so the steps after it find the editor as they left it.
    const views = did.filter(([n, s]) => n === 'click' && /data-act="view"/.test(String(s))).map(([, s]) => s);
    assert.ok(views.includes('[data-act="view"][data-val="pl"]'), 'the player view is clicked');
    assert.equal(views.at(-1), '[data-act="view"][data-val="dir"]', 'and the director view after it');
    assert.ok(did.some(([n, s]) => n === 'pointAt' && s === '[data-act="present"]'), 'present is pointed at');
    assert.doesNotMatch(SRC, /click\([^)]*(LINK|data-q="show"|data-drag-cs|present)/);
  } finally { reset(); }
});

test('the journal is practice', async () => {
  const x = world();
  try {
    await runSteps(x, [JOURNAL], 2);
    assert.equal(x.docs.length, 1, 'one practice journal a play');
    const [d] = x.docs;
    assert.equal(d.type, 'JournalEntry');
    assert.equal(d.data.name, 'Practice notes');
    // It links the seeded cutscene, saved once on the practice scene as "Watch the ambush".
    assert.equal(x.saved.length, 1);
    const [scene, cs] = x.saved[0];
    assert.equal(scene, x.ctx.scene, 'saved on the practice scene only');
    assert.equal(cs.name, 'Watch the ambush');
    assert.notEqual(cs.id, CUT_TOUR_ID);
    assert.deepEqual(cs.clips.map((c) => c.type), ['wx']);
    assert.equal(d.data.pages[0].text.content, `@Cutscene[practice.${cs.id}]{Watch the ambush}`);
    assert.ok(x.tracked.includes(d.sheet), 'its sheet closes with the tour');
    assert.equal(d.sheet.renders, 2);
    assert.equal(d.sheet.closed, 2);
    assert.ok(x.elements.has(`[id="${d.sheet.id}"] .animater-cutscene-link`), 'the link is pointed at');
  } finally { reset(); }
});

test('the library step clicks each tab', async () => {
  const x = world();
  try {
    const did = await runSteps(x, [LIBRARY], 1);
    const tabs = did.filter(([n, s]) => n === 'click' && /lib-tab/.test(s)).map(([, s]) => /data-val="(\w+)"/.exec(s)[1]);
    assert.deepEqual(tabs, ['fx', 'text', 'img', 'sound', 'frag']);
  } finally { reset(); }
});

test('a missing editor ends the steps quietly', async () => {
  const x = world({ missing: () => true });
  try {
    deps.openCutsceneEditor = () => false;
    const did = await runSteps(x);
    assert.equal(x.calls.length, 0);
    assert.ok(!did.some(([n]) => n === 'click'));
  } finally { reset(); }
});

test('captions', () => {
  assertCaptions(CUTSCENES_STEPS.filter((s) => !s.reused));
  for (const step of CUTSCENES_STEPS.filter((s) => s.reused)) {
    const plain = step.say.replace(/<[^>]+>/g, '').toLowerCase();
    for (const hint of HINTS) assert.ok(!plain.includes(hint), `"${plain}" repeats a hint`);
  }
  assert.deepEqual(CUTSCENES_STEPS.filter((s) => !s.reused).map((s) => s.say), [
    'A cutscene takes over the screen: the camera moves, the light turns, tokens act.',
    'The 🎬 button lists this scene\'s cutscenes: show one, edit it, or drag it to the hotbar.',
    'A journal can link a cutscene; the link plays it.',
    'The library has effects, words, pictures, sounds and the World: light, weather and finishers.',
  ]);
});

test('the markup hook and the editor internals the chapter relies on', () => {
  const quick = readFileSync(new URL('../../scripts/shell/cutscene-quick.mjs', import.meta.url), 'utf8');
  assert.match(quick, /el\.setAttribute\("data-cutscene-list", ""\)/);
  // startCutsceneTour takes run and ops, leaves a running session alone, and goBack finds home through ops.scene.
  assert.match(EDITOR, /export function startCutsceneTour\(which, run = runCutsceneTour, ops = PRACTICE_OPS\)/);
  assert.match(EDITOR, /if \(!isTouring\(\)\) \{ beginTour\([^)]*\); session = true; \}/);
  assert.match(EDITOR, /const home = ops\.scene\?\.\(back\.scene\?\.id\) \?\? back\.scene;/);
  assert.match(EDITOR, /if \(scene\) await step\("drop", \(\) => ops\.drop\(scene\)\);/);
  // The host's practice, snapshot, restore and signal, and the close that aborts a running tour.
  for (const name of ['practice', 'snapshot', 'restore', 'signal', 'playing']) assert.match(EDITOR, new RegExp(`\\n\\s+${name}\\b[:(]`), name);
  assert.match(EDITOR, /\be\.tourStop\?\.abort\(\)/);
  assert.match(EDITOR, /\bif \(!was \|\| was\.touring \|\| was\.hidden \|\| touringNow\) return null;/);
});

// Seen live: the finish tour's first step had the hand in the screen's corner (0,0), pointing at nothing.
test("a reused tour's first step brings the hand onto the editor's map before it runs", async () => {
  const x = world();
  try {
    const did = await runSteps(x, [FINISH[0]], 1);
    const firstMove = did.find(([n]) => n === 'moveTo');
    assert.ok(firstMove, 'the hand moved');
    assert.deepEqual(firstMove[1], { x: 800, y: 360 }, "onto the editor's map, not left in the corner");
    // A later step goes on from where the hand is.
    const later = await runSteps(x, [FINISH[1]], 1);
    assert.ok(!later.some(([n, p]) => n === 'moveTo' && p?.x === 800 && p?.y === 360));
  } finally { reset(); }
});
