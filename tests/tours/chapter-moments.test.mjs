import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chapterById } from '../../scripts/tours/chapters.mjs';
import { MOMENTS_STEPS } from '../../scripts/tours/chapter-moments.mjs';
import { chapterSteps } from '../../scripts/shell/tour-chapter.mjs';
import { MOMENTS, WHERES, PRESETS, MOMENT_SOUNDS } from '../../scripts/engines/camera/screen-moments.mjs';
import { MOMENT_GROUPS, momentsPanelHtml } from '../../scripts/ui/moments-panel.mjs';
import { flyoverPanelHtml } from '../../scripts/ui/flyover-panel.mjs';
import { fakeWorld } from '../helpers/tour-world.mjs';
import { fakeHand, fakeCanvas, HINTS, assertCaptions, assertNoForbidden } from '../helpers/tour-chapter-checks.mjs';

const OPTIONS = () => MOMENTS_STEPS.filter((s) => s.kind === 'option');
const KINDS = MOMENT_GROUPS.flatMap((g) => g.keys);
const MOMENTS_PANEL = '.animater-moments-panel:not(.animater-flyover-panel)', FLYOVER = '.animater-flyover-panel';
const TOOL = '[data-tool="animaterMoments"]';
const KEEP = 'Keep these moments';

// The fake world with what this chapter touches: the practice scene on a drawn canvas whose view records each press, the
// Animater controls' Moments button opening the moments panel (a plain div, found by its class; its own Close button
// takes it away), the flyover panel opened from it, the Keep this prompt (a dialog found by its title) and the practice
// macro's sheet (an app whose document is a practice macro of this GM's) the panel's buttons bring, and Animater's api
// recording each moment called and each stop. The socket records what is sent on it, and a world setting write is
// counted.
function momentsWorld() {
  const w = fakeWorld({ values: { toolMoments: false } });
  const calls = [], stops = [], emits = [], direct = [], elementClicks = [];
  const canvas = Object.assign(globalThis.canvas, fakeCanvas(), { scene: w.scene });
  canvas.dimensions.size = 100;
  const view = canvas.app.view, dispatch = view.dispatchEvent.bind(view);
  view.dispatchEvent = (e) => {
    if (canvas.scene?.id !== 'practice') throw new Error("a press on the GM's own scene");
    return dispatch(e);
  };
  w.game.socket = { emit: (...a) => { emits.push(a); } };
  w.game.settings.set = async (...a) => { direct.push(a); };
  Object.assign(w.game.modules.get('animater').api, {
    moment: (asked) => { calls.push([structuredClone(asked), canvas.scene?.id]); return asked; },
    stopMoments: () => { stops.push(canvas.scene?.id); return true; },
  });
  const apps = globalThis.foundry.applications.instances;
  const state = { moments: false, flyover: false, where: 'screen' };
  const dialog = { id: 'keep-dialog', options: { window: { title: KEEP } }, rendered: false, async close() { dialog.rendered = false; apps.delete(dialog.id); } };
  const macroSheet = {
    id: 'macro-sheet', rendered: false, document: { documentName: 'Macro', flags: { animater: { practice: true, practiceOwner: 'gm1' } } },
    async close() { macroSheet.rendered = false; apps.delete(macroSheet.id); },
  };
  const element = (sel) => ({
    value: '', checked: false, dataset: {}, scrollIntoView() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 10, height: 10 }), closest: () => null, dispatchEvent() { return true; },
    click() {
      elementClicks.push(sel);
      if (sel === `${MOMENTS_PANEL} [data-an-close]`) state.moments = false;
      if (sel === `${FLYOVER} [data-fo-close]`) state.flyover = false;
    },
  });
  globalThis.document.querySelector = (sel) => {
    if (sel === '[data-control="animater"]' || sel === TOOL) return element(sel);
    if (sel.startsWith(MOMENTS_PANEL)) {
      if (!state.moments) return null;
      const seg = /\[data-an-where="(\w+)"\]\.on$/.exec(sel);
      if (seg) return seg[1] === state.where ? element(sel) : null;
      return element(sel);
    }
    if (sel.startsWith(FLYOVER)) return state.flyover ? element(sel) : null;
    if (sel.startsWith(`[id="${dialog.id}"]`)) return dialog.rendered ? element(sel) : null;
    return null;
  };
  globalThis.document.querySelectorAll = () => [];
  const { hand, did } = fakeHand();
  hand.click = async (sel) => {
    did.push(['click', sel, canvas.scene?.id]);
    if (sel === TOOL) state.moments = !state.moments;
    const where = /\[data-an-where="(\w+)"\]$/.exec(sel);
    if (where) state.where = where[1];
    if (sel === `${MOMENTS_PANEL} [data-an-flyover]`) state.flyover = !state.flyover;
    if (sel === `${MOMENTS_PANEL} [data-an-close]`) state.moments = false;
    if (sel === `${FLYOVER} [data-fo-close]`) state.flyover = false;
    if (sel === `${MOMENTS_PANEL} [data-an-save]`) { dialog.rendered = true; apps.set(dialog.id, dialog); }
    if (sel === `[id="${dialog.id}"] [data-action="ok"]`) await dialog.close();
    if (sel === `${MOMENTS_PANEL} [data-an-make]`) { macroSheet.rendered = true; apps.set(macroSheet.id, macroSheet); }
  };
  return { ...w, canvas, calls, stops, emits, direct, elementClicks, state, dialog, macroSheet, hand, did, view };
}
const run = async (w) => { for (const step of MOMENTS_STEPS) for (let i = 0; i < 2; i++) await step.show(w.hand, w.ctx); };

test('the moments chapter claims the Moments tool and panel and has one option per moment, in the panel\'s order', () => {
  const chapter = chapterById('moments');
  assert.equal(chapter.steps, MOMENTS_STEPS);
  assert.deepEqual([...chapter.claims.tools], ['toolMoments']);
  assert.deepEqual([...chapter.claims.surfaces], ['panel.moments']);
  assert.equal(KINDS.length, 17);
  assert.deepEqual(OPTIONS().map((s) => s.moment), KINDS);
  for (const s of OPTIONS()) assert.equal(s.caption(), MOMENTS[s.moment], `${s.moment} is captioned from the engine's list`);
  assert.deepEqual(MOMENTS_STEPS.map((s) => s.kind), ['show', ...Array(6).fill('setup'), ...Array(17).fill('option')]);
  assert.ok(Object.isFrozen(MOMENTS_STEPS) && MOMENTS_STEPS.every(Object.isFrozen));
  // The runner captions each option by the moment's own name and hint.
  const steps = chapterSteps(chapter, new Map(), {});
  assert.equal(steps.length, 24);
  assert.equal(steps[7].say, '<b>Shake</b> — One jolt, and it dies away');
  assert.equal(steps.at(-1).say, '<b>Tether</b> — A line drawn between what you picked');
});

test('its steps run on a fake hand and ctx, twice, without throwing and never write directly', async () => {
  const w = momentsWorld();
  try {
    await run(w);
    assert.equal(w.direct.length, 0, 'game.settings.set is never called');
    assert.deepEqual(w.world, [], 'no real document is written');
    assert.ok(w.sets.some(([k, v]) => k === 'toolMoments' && v === true), 'the Moments button shown through ctx.set');
    assert.ok(w.calls.length > 0);
    const { aria, brute } = w;
    for (const [asked, scene] of w.calls) {
      assert.equal(scene, 'practice', 'only ever on the practice scene');
      assert.ok(MOMENTS[asked.kind], `${asked.kind} is a moment`);
      assert.ok(MOMENTS[asked.kind].wheres.includes(asked.where), `${asked.kind} works ${asked.where}`);
      if (asked.where === 'tokens') assert.deepEqual([...asked.ids].sort(), [aria.id, brute.id].sort(), `${asked.kind} on both practice tokens`);
      if (asked.where === 'point') assert.deepEqual([asked.x, asked.y, asked.radius], [1300, 850, 250], `${asked.kind} at the midpoint`);
    }
    // The show is The roof comes down; every option's moment is called, holding ones for 4 s (long enough to be seen), the rest twice.
    const show = w.calls.slice(0, 3).map(([a]) => [a.kind, a.where, a.ms]);
    assert.deepEqual(show, [['rumble', 'screen', 3500], ['dust', 'point', 3500], ['grain', 'point', 3500]]);
    for (const kind of KINDS) {
      const mine = w.calls.filter(([a]) => a.kind === kind && a.ms !== 3500).map(([a]) => a);
      const expected = MOMENTS[kind].holds ? 2 : 4; // each step run twice
      assert.equal(mine.length, expected, `${kind} called ${expected} times`);
      for (const a of mine) assert.equal(a.ms, MOMENTS[kind].holds ? 4000 : undefined);
      const where = ['screen', 'point', 'tokens'].find((x) => MOMENTS[kind].wheres.includes(x));
      assert.ok(mine.every((a) => a.where === where), `${kind} on ${where}`);
    }
    assert.ok(w.calls.some(([a]) => a.kind === 'sway' && a.style === 'boat'));
    assert.ok(w.calls.some(([a]) => a.kind === 'tether' && a.style === 'rope'));
    assert.ok(w.stops.length >= MOMENTS_STEPS.length, 'every step stops what is running');
    assert.ok(w.stops.every((s) => s === 'practice'));
    // The panel's own buttons: the tiles, where, the fields, the sets, the macro, stop and close.
    const clicked = w.did.filter(([n]) => n === 'click').map(([, s]) => s);
    for (const sel of ['[data-an-moment="shake"]', '[data-an-moment="glow"]', '[data-an-moment="tether"]', '[data-an-moment="pulse"]', '[data-an-where="point"]', '[data-an-where="tokens"]',
      '[data-an-play]', '[data-an-save]', '[data-an-forget]', '[data-an-make]', '[data-an-stop]', '[data-an-close]', '[data-an-flyover]']) {
      assert.ok(clicked.includes(`${MOMENTS_PANEL} ${sel}`), `pressed ${sel}`);
    }
    const chosen = w.did.filter(([n]) => n === 'choose').map(([, s, v]) => [s.replace(`${MOMENTS_PANEL} `, ''), v]);
    for (const pair of [['[data-an-style]', 'chain'], ['[data-an-strength]', '1'], ['[data-an-seconds]', '3'], ['[data-an-fade]', '1'], ['[data-an-colour]', '#3060ff'],
      ['[data-an-heard]', ''], ['[data-an-heard]', 'thunder'], ['[data-an-preset]', 'dread'], ['[data-an-preset]', 'blow']]) {
      assert.ok(chosen.some(([s, v]) => s === pair[0] && v === pair[1]), `chose ${pair.join(' ')}`);
    }
    assert.ok(w.did.some(([n, s, v]) => n === 'type' && s === `[id="${w.dialog.id}"] input[name="name"]` && v === 'Practice set'), 'the set is named');
    assert.ok(clicked.includes(`[id="${w.dialog.id}"] [data-action="ok"]`), 'and kept');
    // A place: a press on the map at the midpoint, a wheel turn sizing the ring first.
    assert.ok(w.view.dispatched.some((e) => e.type === 'wheel'));
    assert.ok(w.view.dispatched.some((e) => e.type === 'pointerdown' && e.button === 0 && e.clientX === 1300 && e.clientY === 850), 'the glow put at the midpoint');
    // The flyover's passes drawn across the field, west to east.
    assert.ok(w.view.dispatched.some((e) => e.type === 'pointerdown' && e.clientX === 300 && e.clientY === 850));
    assert.ok(w.view.dispatched.some((e) => e.type === 'pointerup' && e.clientX === 2700 && e.clientY === 850));
    for (const sel of ['[data-fo-source="shape"]', '[data-fo-shape="dragon"]', '[data-fo-size="gargantuan"]', '[data-fo-height="low"]', '[data-fo-pass="straight"]', '[data-fo-pass="circle"]', '[data-fo-shape="bird"]']) {
      assert.ok(clicked.includes(`${FLYOVER} ${sel}`), `flyover ${sel}`);
    }
    assert.ok(!clicked.some((s) => s.includes('[data-fo-pass="land"]')), 'it never lands');
    // Nothing left open or picked; the panel was closed by its own button at the end.
    assert.equal(w.state.flyover, false, 'the flyover panel is closed');
    assert.equal(w.dialog.rendered, false, 'the prompt is gone');
    assert.equal(w.macroSheet.rendered, false, 'the macro sheet is closed');
    assert.equal(w.canvas.tokens.controlled.length, 0, 'the tokens are released');
    assertNoForbidden(w.did);
  } finally { w.restore(); }
});

test('no step emits on the socket itself, and the flyover is only ever tried here', async () => {
  const w = momentsWorld();
  try {
    await run(w);
    assert.equal(w.emits.length, 0);
    const clicked = w.did.filter(([n]) => n === 'click').map(([, s]) => s);
    assert.ok(clicked.includes(`${FLYOVER} [data-fo-try]`), 'tried here');
    assert.ok(!clicked.some((s) => s.includes('[data-fo-send]')), 'never sent');
    assert.ok(!clicked.some((s) => s.includes('[data-an-macro]')), 'the clipboard is never written');
    assert.ok(!w.did.some(([n, s]) => ['choose', 'tick', 'click'].includes(n) && String(s).includes('data-an-who')), 'Who is never changed');
    assert.ok(w.did.some(([n]) => n === 'moveTo'), 'Send, Copy and Who are pointed at');
  } finally { w.restore(); }
});

test('the panels a step opens are handed to the runner', async () => {
  const w = momentsWorld();
  try {
    await run(w);
    assert.ok(w.tracked.includes(w.macroSheet), 'the practice macro sheet is tracked');
    assert.ok(w.tracked.includes(w.dialog), 'the Keep this prompt is tracked');
    const closers = w.tracked.filter((t) => t && typeof t.close === 'function' && !t.id);
    assert.ok(closers.length >= 2);
    // Left open (a Stop mid-step): every closer the runner holds puts them away by their own buttons.
    Object.assign(w.state, { moments: true, flyover: true });
    w.macroSheet.rendered = true;
    globalThis.foundry.applications.instances.set(w.macroSheet.id, w.macroSheet);
    w.elementClicks.length = 0;
    for (const t of w.tracked) await t.close?.();
    assert.ok(w.elementClicks.includes(`${MOMENTS_PANEL} [data-an-close]`), 'the moments panel by its Close');
    assert.ok(w.elementClicks.includes(`${FLYOVER} [data-fo-close]`), 'the flyover panel by its Close');
    assert.equal(w.state.moments, false);
    assert.equal(w.state.flyover, false);
    assert.equal(w.macroSheet.rendered, false);
  } finally { w.restore(); }
});

test('off the practice scene no moment is called and no panel button pressed', async () => {
  const w = momentsWorld();
  try {
    w.canvas.scene = { id: 'gm-own', tokens: [] };
    await run(w);
    assert.equal(w.calls.length, 0);
    assert.equal(w.stops.length, 0);
    assert.equal(w.view.dispatched.length, 0);
    assert.equal(w.emits.length, 0);
    assert.ok(!w.did.some(([n]) => n === 'click'), 'nothing pressed');
  } finally { w.restore(); }
});

test('a moment\'s macro is a practice macro while touring', () => {
  const main = readFileSync(new URL('../../scripts/main.mjs', import.meta.url), 'utf8');
  const from = main.indexOf('async function momentMacroMake() {');
  const make = main.slice(from, main.indexOf('\r\n}', from));
  assert.match(make, /isTouring\(\) \? makePractice\("Macro", data\) : Macro\.create\(data\)/);
  assert.match(make, /type: "script"/);
  assert.match(main, /import \{ makePractice \} from "\.\/shell\/practice-docs\.mjs";/);
});

test('no step\'s say repeats a hint', () => {
  assertCaptions(MOMENTS_STEPS);
  const html = momentsPanelHtml({ moments: MOMENTS, wheres: WHERES, presets: PRESETS, sounds: MOMENT_SOUNDS }) + flyoverPanelHtml({});
  const titles = [...html.matchAll(/title="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(titles.length > 20, 'the panels\' titles were read');
  const hints = [...HINTS, ...Object.values(MOMENTS).map((m) => m.hint.slice(0, 30).toLowerCase()), ...titles.map((t) => t.slice(0, 30).toLowerCase())];
  for (const step of MOMENTS_STEPS) {
    if (step.kind === 'option') { assert.equal(step.say, undefined); continue; }
    const plain = step.say.replace(/<[^>]+>/g, '').toLowerCase();
    for (const hint of hints) assert.ok(!plain.includes(hint), `"${plain}" repeats "${hint}"`);
  }
});

// Seen live: Sway, Bob and Tether ran with "no token picked" and nothing to see at the field's zoom.
test('a moment on the tokens has both picked while it runs, framed close, and lets them go after', async () => {
  const w = momentsWorld();
  const pans = [];
  w.canvas.animatePan = async (t) => { pans.push(t); };
  let pickedDuring = null;
  const api = w.game.modules.get('animater').api, moment = api.moment;
  api.moment = (asked) => { if (asked.kind === 'bob') pickedDuring = w.canvas.tokens.controlled.length; return moment(asked); };
  try {
    const bob = MOMENTS_STEPS.find((s) => s.moment === 'bob');
    await bob.show(w.hand, w.ctx);
    assert.equal(pickedDuring, 2, 'Aria and Brute picked while Bob runs');
    assert.equal(w.canvas.tokens.controlled.length, 0, 'let go after');
    assert.ok(pans.some((t) => t.scale === 0.85), 'framed close on the tokens');
    // A whole-screen moment keeps the field's frame and picks nothing.
    pickedDuring = null;
    const shake = MOMENTS_STEPS.find((s) => s.moment === 'shake');
    pans.length = 0;
    await shake.show(w.hand, w.ctx);
    assert.ok(!pans.some((t) => t.scale === 0.85));
  } finally { w.restore(); }
});
