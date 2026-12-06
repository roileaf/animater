import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chapterById } from '../../scripts/tours/chapters.mjs';
import { ENERGY_BLAST_STEPS } from '../../scripts/tours/chapter-energy-blast.mjs';
import { chapterSteps } from '../../scripts/shell/tour-chapter.mjs';
import { BLAST_TYPES } from '../../scripts/engines/motion/energy-blast.mjs';
import { cleanVariant, variantEditorHtml } from '../../scripts/engines/motion/blast-variants.mjs';
import { fakeWorld } from '../helpers/tour-world.mjs';
import { fakeHand, fakeCanvas, expectedOptions, HINTS, assertCaptions, assertNoForbidden } from '../helpers/tour-chapter-checks.mjs';

const TOOL = '[data-tool="animaterEnergyBlast"]';
const PICK = '.animater-blast-pick', EDITOR = '.animater-blast-editor';
const MANAGE = 'My energy blasts (Animater)', CONFIRM = 'Delete blast';
const KINDS = BLAST_TYPES.map((t) => t.id);
const GM_OWN = Object.freeze({ id: 'gm-own', name: 'Thunderclap', base: 'sonic', squares: 4, reaction: 'shove', sound: 'auto', shake: 'heavy', melts: false });
const EXPECTED = expectedOptions(['energyBlast']);

// The fake world with what this chapter touches: the practice scene (Aria, Brute, its tiles; every write recorded in
// order) on a drawn canvas whose view records each press, the Animater controls' Energy blast button opening the kind
// picker, and the picker's New blast / Edit mine opening the editor and the manage list, Delete its confirm (each a
// DialogV2 app in foundry.applications.instances, its element closest('.application') itself). A kind or a saved new
// blast arms the aim; a left press on the view fires it, a right press calls it off. The editor's Save and the confirm's
// Yes write blastVariants as the tour's settings layer would (into the values, never game.settings.set). Animater's api
// records each blast; a force blast with blastPush on moves Brute half a square right, and one with blastBreaks on breaks
// the crate it lands on.
function blastWorld() {
  const w = fakeWorld({ values: {
    energyBlast: true, energyBlastLocal: true, toolEnergyBlast: false, blastReactions: true, blastReactionSeconds: 5,
    blastPush: false, blastBreaks: true, blastVariants: [{ ...GM_OWN }],
  } });
  const blasts = [], fired = [], writes = [], direct = [], panelSaves = [];
  const canvas = Object.assign(globalThis.canvas, fakeCanvas(), { scene: w.scene });
  canvas.dimensions.size = 100;
  const view = canvas.app.view, dispatch = view.dispatchEvent.bind(view);
  const state = { aim: null };
  view.dispatchEvent = (e) => {
    if (canvas.scene?.id !== 'practice') throw new Error("a press on the GM's own scene");
    if (e.type === 'pointerdown' && state.aim) { if (e.button === 0) fired.push([state.aim, e.clientX, e.clientY]); state.aim = null; }
    return dispatch(e);
  };
  w.game.settings.set = async (...a) => { direct.push(a); };

  // ---- the scene: tiles, and every write in order
  const scene = w.scene;
  scene.tiles = [];
  const { update, createEmbeddedDocuments: create, updateEmbeddedDocuments: updateEmbedded } = scene;
  scene.update = async (change) => { writes.push(['update', null, change]); return update.call(scene, change); };
  scene.createEmbeddedDocuments = async (type, data) => {
    writes.push(['create', type, data]);
    const docs = await create.call(scene, type, data);
    if (type === 'Tile') scene.tiles.push(...docs);
    return docs;
  };
  scene.deleteEmbeddedDocuments = async (type, ids) => {
    writes.push(['delete', type, ids]);
    if (type === 'Tile') scene.tiles = scene.tiles.filter((t) => !ids.includes(t.id));
    return ids;
  };
  scene.updateEmbeddedDocuments = async (type, updates, options) => { writes.push(['updateEmbedded', type, updates, options]); return updateEmbedded.call(scene, type, updates); };
  const crates = () => scene.tiles.filter((t) => t.flags?.animater?.tourCrate);

  // ---- Animater's api
  Object.assign(w.game.modules.get('animater').api, {
    energyBlast: (asked) => {
      blasts.push([structuredClone(asked), canvas.scene?.id, { push: w.values.blastPush, breaks: w.values.blastBreaks, on: w.values.energyBlast }]);
      if (w.values.energyBlast === false) return false;
      if (asked.kind === 'force' && w.values.blastPush === true && w.values.blastReactions !== false && Math.abs(asked.x - (w.brute.x + 50)) <= asked.squares * 100) w.brute.x += 50;
      if (asked.kind === 'force' && w.values.blastBreaks !== false) {
        for (const t of crates()) if (Math.hypot(t.x + 50 - asked.x, t.y + 50 - asked.y) <= asked.squares * 100) t.flags.animater.prop.broken = { at: 1 };
      }
      return true;
    },
  });

  // ---- the dialogs
  const apps = globalThis.foundry.applications.instances;
  const app = (id, title, classes = []) => {
    const a = { id, options: { window: { title }, classes }, rendered: false, closes: 0, mode: null,
      async close() { a.rendered = false; a.closes++; apps.delete(a.id); } };
    a.element = { style: {}, classList: { contains: (c) => classes.includes(c) }, closest: (sel) => (sel === '.application' ? a.element : null) };
    return a;
  };
  const pick = app('pick', 'Energy blast (Animater)', ['animater-blast-pick']);
  const editor = app('editor', 'New blast (Animater)', ['animater-blast-editor']);
  const manage = app('manage', MANAGE);
  const confirm = app('confirm', CONFIRM);
  const open = (a, mode = null) => { a.rendered = true; a.mode = mode; apps.set(a.id, a); };
  const variants = () => w.values.blastVariants ?? [];
  const form = { name: '', base: 'fire', reaction: 'auto', squares: '', sound: 'auto', shake: 'auto', melts: true };
  const element = (sel, owner = null) => ({
    get value() { const m = /\[name="(\w+)"\]$/.exec(sel); return m ? String(form[m[1]] ?? '') : ''; },
    get checked() { return sel.endsWith('[name="melts"]') ? form.melts : false; },
    dataset: {}, style: {}, scrollIntoView() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 10, height: 10 }),
    closest: (s) => (s === '.application' && owner ? owner.element : null), dispatchEvent() { return true; }, click() {},
  });
  globalThis.document.querySelector = (sel) => {
    if (sel === '[data-control="animater"]' || sel === TOOL) return element(sel);
    if (sel.startsWith(PICK)) {
      if (!pick.rendered) return null;
      if (sel.endsWith('[data-action="edit"]') && !variants().length) return null;
      return element(sel, pick);
    }
    if (sel.startsWith(EDITOR)) return editor.rendered ? element(sel, editor) : null;
    const listed = /^button\[data-action="(edit|delete):([\w-]+)"\]$/.exec(sel);
    if (listed) return manage.rendered && variants().some((v) => v.id === listed[2]) ? element(sel, manage) : null;
    if (sel.startsWith(`[id="${confirm.id}"]`)) return confirm.rendered ? element(sel, confirm) : null;
    return null;
  };
  globalThis.document.querySelectorAll = () => [];
  const { hand, did } = fakeHand();
  hand.click = async (sel) => {
    did.push(['click', sel, canvas.scene?.id]);
    if (sel === TOOL) { if (![pick, editor, manage, confirm].some((a) => a.rendered)) open(pick); return; }
    const kind = new RegExp(`^\\${PICK} button\\[data-action="(\\w+)"\\]$`).exec(sel);
    if (kind && KINDS.includes(kind[1])) { await pick.close(); state.aim = kind[1]; return; }
    if (sel === `${PICK} [data-action="new"]`) { await pick.close(); Object.assign(form, { name: 'My blast', base: 'fire', reaction: 'auto', squares: '', sound: 'auto', shake: 'auto', melts: true }); open(editor, 'new'); return; }
    if (sel === `${PICK} [data-action="edit"]`) { await pick.close(); open(manage); return; }
    const listed = /^button\[data-action="(edit|delete):([\w-]+)"\]$/.exec(sel);
    if (listed) {
      await manage.close();
      const v = variants().find((x) => x.id === listed[2]);
      if (listed[1] === 'edit') { Object.assign(form, { ...v, squares: String(v.squares ?? '') }); open(editor, v.id); }
      else open(confirm, v.id);
      return;
    }
    if (sel === `${EDITOR} [data-action="save"]`) {
      const made = cleanVariant({ ...form, id: editor.mode === 'new' ? undefined : editor.mode });
      panelSaves.push(made);
      w.values.blastVariants = editor.mode === 'new' ? [...variants(), made] : variants().map((v) => (v.id === made.id ? made : v));
      if (editor.mode === 'new') state.aim = `mine:${made.id}`;
      await editor.close();
      return;
    }
    if (sel === `[id="${confirm.id}"] [data-action="yes"]`) {
      w.values.blastVariants = variants().filter((v) => v.id !== confirm.mode);
      await confirm.close();
    }
  };
  hand.type = async (sel, words) => { did.push(['type', sel, words]); const m = /\[name="(\w+)"\]$/.exec(sel); if (m) form[m[1]] = words; };
  hand.choose = async (sel, value) => { did.push(['choose', sel, value]); const m = /\[name="(\w+)"\]$/.exec(sel); if (m) form[m[1]] = value; };
  hand.tick = async (sel) => { did.push(['tick', sel]); if (sel.endsWith('[name="melts"]')) form.melts = !form.melts; };
  return { ...w, canvas, view, blasts, fired, writes, direct, panelSaves, state, pick, editor, manage, confirm, apps, crates, form, hand, did, open };
}
// Each step run twice, as Replay would; `each(step, run)` is told before each run starts.
async function run(w, each = () => {}) {
  for (const [i, step] of ENERGY_BLAST_STEPS.entries()) for (let n = 0; n < 2; n++) { each(i, n); await step.show(w.hand, w.ctx); }
}
const OPTIONS = () => ENERGY_BLAST_STEPS.filter((s) => s.kind === 'option');

test('the energy blast chapter claims and covers the energyBlast row and its four extras', () => {
  const chapter = chapterById('energy-blast');
  assert.equal(chapter.steps, ENERGY_BLAST_STEPS);
  assert.deepEqual([...chapter.claims.rows], ['energyBlast']);
  assert.deepEqual([...chapter.claims.tools], ['toolEnergyBlast']);
  assert.deepEqual(EXPECTED, [['energyBlast', undefined], ['energyBlast', 'blastReactions'], ['energyBlast', 'blastReactionSeconds'], ['energyBlast', 'blastPush'], ['energyBlast', 'blastBreaks']]);
  assert.deepEqual(OPTIONS().map((s) => [s.row, s.field]), EXPECTED);
  assert.deepEqual(ENERGY_BLAST_STEPS.map((s) => s.kind), ['show', 'setup', 'setup', 'setup', 'setup', 'option', 'option', 'option', 'option', 'option']);
  assert.ok(Object.isFrozen(ENERGY_BLAST_STEPS) && ENERGY_BLAST_STEPS.every(Object.isFrozen));
  assert.equal(chapterSteps(chapter, new Map(), {}).length, 10);
});

test('its steps run twice on a fake hand and ctx and only write through ctx', async () => {
  const w = blastWorld();
  try {
    await run(w);
    assert.equal(w.direct.length, 0, 'game.settings.set is never called');
    assert.deepEqual(w.world, [], 'no real document is written');
    for (const [key] of EXPECTED.map(([row, field]) => [field ?? row])) assert.ok(w.sets.some(([k]) => k === key), `${key} is set through ctx.set`);
    assert.ok(w.sets.some(([k, v]) => k === 'toolEnergyBlast' && v === true), 'the button shown through ctx.set');
    assert.ok(w.blasts.length > 0);
    for (const [asked, sceneId] of w.blasts) {
      assert.equal(sceneId, 'practice', 'only on the practice scene');
      assert.ok(KINDS.includes(asked.kind), `${asked.kind} is a kind`);
      assert.ok(asked.x >= 0 && asked.x <= 3000 && asked.y >= 0 && asked.y <= 1800, `${asked.x}, ${asked.y} lies in the scene`);
      assert.ok(asked.squares > 0);
    }
    // The show is a fire blast at the midpoint.
    assert.deepEqual(w.blasts[0][0], { kind: 'fire', x: 1300, y: 850, squares: 2 });
    // The kind picker: cold, the ring sized by the wheel, fired at the midpoint; the new blast fired on Brute.
    assert.ok(w.fired.some(([aim, x, y]) => aim === 'cold' && x === 1300 && y === 850), 'cold fired at the midpoint');
    assert.ok(w.view.dispatched.filter((e) => e.type === 'wheel' && e.deltaY === -100).length >= 2, 'the ring sized twice');
    assert.ok(w.fired.some(([aim, x, y]) => aim.startsWith('mine:') && x === 1550 && y === 850), 'the new blast fired on Brute');
    // The new blast as the brief has it, saved through the panel (the layer); edited to no shake; deleted again.
    const made = w.panelSaves.find((v) => v.name === 'Practice spark' && v.shake === 'heavy');
    assert.ok(made, 'Practice spark saved');
    assert.deepEqual([made.base, made.reaction, made.squares, made.sound, made.shake, made.melts], ['electricity', 'shock', 3, 'kind:sonic', 'heavy', true]);
    assert.ok(w.panelSaves.some((v) => v.name === 'Practice spark' && v.shake === 'none'), 'edited to no shake');
    assert.ok(w.did.some(([n, s]) => n === 'click' && s === `[id="${w.confirm.id}"] [data-action="yes"]`), 'deleted');
    assert.ok(w.did.some(([n, s]) => n === 'moveTo') && !w.did.some(([n, s]) => n === 'click' && String(s).includes('chooseAnim')), 'Choose animation pointed at, never pressed');
    // The GM's own blast is never opened, changed or deleted.
    assert.ok(!w.did.some(([, s]) => String(s).includes(GM_OWN.id)), 'the GM\'s own blast is never pressed');
    assert.deepEqual(w.values.blastVariants.find((v) => v.id === GM_OWN.id), GM_OWN);
    // Nothing left open or armed.
    for (const a of [w.pick, w.editor, w.manage, w.confirm]) assert.equal(a.rendered, false, `${a.id} is closed`);
    assert.equal(w.state.aim, null, 'no aim left armed');
    assertNoForbidden(w.did);
  } finally { w.restore(); }
});

test("the energyBlast option first points at its caption's Energy blast button, without pressing it", async () => {
  const w = blastWorld();
  try {
    // In order: the hand's moves and the switch's first write, so the move is the button's, not the settings row's.
    const order = [];
    const moveTo = w.hand.moveTo;
    w.hand.moveTo = async (...a) => { order.push('move'); return moveTo(...a); };
    const step = OPTIONS().find((s) => !s.field);
    const set = w.ctx.set;
    // (The stage writes nothing to energyBlast: it is on already.)
    w.ctx.set = async (key, ...a) => { if (key === 'energyBlast') order.push('switch'); return set(key, ...a); };
    await step.show(w.hand, w.ctx);
    assert.ok(order.indexOf('move') !== -1 && order.indexOf('move') < order.indexOf('switch'), `the hand went to the button before the switch: ${order}`);
    assert.ok(!w.did.some(([n, s]) => n === 'click' && s === TOOL), 'the button is never pressed');
    assert.equal(w.pick.rendered, false, 'no picker opened');
  } finally { w.restore(); }
});

test('the push step really moves Brute, and every step starts with him back in place', async () => {
  const w = blastWorld();
  try {
    // Before each run: where the scene's writes stand and where Brute is.
    const runs = [];
    await run(w, (i, n) => { runs.push({ step: ENERGY_BLAST_STEPS[i], n, from: w.writes.length, bruteX: w.brute.x }); });
    const after = runs.filter((r) => r.bruteX !== 1500);
    // Both runs of the push step moved him: the push step's own second run and the step after it start pushed.
    assert.deepEqual(after.map((r) => [r.step.field, r.n]), [['blastPush', 1], ['blastBreaks', 0]]);
    for (const r of after) {
      // Its first scene write puts him back, without an animation.
      const first = w.writes[r.from];
      assert.equal(first?.[0], 'updateEmbedded', 'the first write is a token update');
      assert.equal(first[1], 'Token');
      assert.equal(first[2].find((u) => u._id === w.brute.id)?.x, 1500);
      assert.equal(first[3]?.animate, false);
    }
    assert.ok(w.blasts.some(([a, , s]) => a.kind === 'force' && a.x === 1450 && a.y === 850 && s.push === true), 'a force blast beside Brute with blastPush on');
    assert.equal(w.values.blastPush, false, 'blastPush ends at its original value');
    assert.equal(w.brute.x, 1500, 'Brute ends where he began');
  } finally { w.restore(); }
});

test('the crate is made fresh for each step that needs it, on the practice scene only', async () => {
  const w = blastWorld();
  try {
    // Each run's stage leaves one whole crate, whatever the run before broke: the old one deleted, a new one made.
    const marks = [];
    await run(w, () => { marks.push(w.writes.length); });
    for (const [i, from] of marks.entries()) {
      const mine = w.writes.slice(from, marks[i + 1] ?? w.writes.length);
      const make = mine.findIndex(([k, type]) => k === 'create' && type === 'Tile');
      assert.ok(make >= 0, `run ${i} makes a crate`);
      if (i) assert.ok(mine.slice(0, make).some(([k, type]) => k === 'delete' && type === 'Tile'), `run ${i} deletes the last crate first`);
    }
    const made = w.writes.filter(([k, type]) => k === 'create' && type === 'Tile');
    assert.ok(made.length >= ENERGY_BLAST_STEPS.length * 2, 'a crate made for every run');
    for (const [, , [tile]] of made) {
      assert.deepEqual([tile.x, tile.y, tile.width, tile.height], [1700, 600, 100, 100]);
      assert.equal(tile.texture.src, 'icons/svg/chest.svg');
      assert.deepEqual(tile.flags.animater, { tourCrate: true, prop: { material: 'wood' } });
    }
    assert.equal(w.crates().length, 1, 'only one crate stands');
    assert.equal(w.scene.flags.animater.breakableProps, true);
    // The blastBreaks step: broken with it on, standing with it off.
    const breaks = w.blasts.filter(([a]) => a.kind === 'force' && a.x === 1750 && a.y === 650);
    assert.deepEqual(breaks.map(([, , s]) => s.breaks), [true, false, true, false]);
    // Off the practice scene: no crate, no blast, no press.
    const off = blastWorld();
    try {
      off.canvas.scene = { id: 'gm-own', tokens: [] };
      await run(off);
      assert.equal(off.writes.length, 0, 'nothing written to the practice scene from another');
      assert.equal(off.blasts.length, 0);
      assert.equal(off.view.dispatched.length, 0);
      assert.ok(!off.did.some(([n, s]) => n === 'click' && s === TOOL), 'the button is never pressed');
    } finally { off.restore(); }
  } finally { w.restore(); }
});

test('the blast dialogs a step opens are handed to the runner', async () => {
  const w = blastWorld();
  try {
    await run(w);
    for (const a of [w.pick, w.editor, w.manage, w.confirm]) assert.ok(w.tracked.includes(a), `${a.id} is tracked`);
    const closers = w.tracked.filter((t) => t && typeof t.close === 'function' && !t.id);
    assert.ok(closers.length >= 1, 'a closer went to the runner before the first press');
    // Left open (a Stop mid-step): the runner's closers put every one of them away.
    for (const a of [w.pick, w.editor, w.manage, w.confirm]) w.open(a);
    for (const c of closers) await c.close();
    for (const a of [w.pick, w.editor, w.manage, w.confirm]) assert.equal(a.rendered, false, `${a.id} closed by the runner`);
  } finally { w.restore(); }
});

test('the API fires a blast only for a GM, a known kind and a point', () => {
  const main = readFileSync(new URL('../../scripts/main.mjs', import.meta.url), 'utf8');
  const from = main.indexOf('game.modules.get(ID).api = {');
  assert.ok(from > 0);
  const line = main.slice(main.indexOf('energyBlast: (', from), main.indexOf('\n', main.indexOf('energyBlast: (', from)));
  assert.ok(line.startsWith('energyBlast: ({ kind = "fire", x, y, squares = 2 } = {}) =>'), line);
  for (const part of ['!game.user?.isGM', '!canvas?.ready', '!blastsOn()', '!BLAST_TYPES.some((t) => t.id === kind)', '!Number.isFinite(x)', '!Number.isFinite(y)', 'return false', 'fireBlast({ x, y }, kind, squares * canvas.grid.size)', 'return true']) {
    assert.ok(line.includes(part), `the api line holds ${part}`);
  }
  assert.ok(line.indexOf('return false') < line.indexOf('fireBlast('), 'every check comes before the blast');
});

test('no step\'s say repeats a hint', () => {
  assertCaptions(ENERGY_BLAST_STEPS);
  const html = variantEditorHtml(cleanVariant({}));
  const own = [...html.matchAll(/class="hint">([^<]+)</g)].map((m) => m[1].replace(/&quot;/g, '"').replace(/&#39;/g, "'").slice(0, 30).toLowerCase());
  assert.ok(own.length >= 4, 'the editor\'s hints were read');
  const hints = [...HINTS, ...own, 'energy blast: pick a kind, cli', 'pick one, then click the map.'];
  for (const step of ENERGY_BLAST_STEPS) {
    if (step.kind === 'option') { assert.equal(step.say, undefined); continue; }
    const plain = step.say.replace(/<[^>]+>/g, '').toLowerCase();
    for (const hint of hints) assert.ok(!plain.includes(hint), `"${plain}" repeats "${hint}"`);
  }
});

test('the blast dialogs open aside, at the right edge, not over the tokens', async () => {
  const w = blastWorld();
  const placed = [];
  for (const a of [w.pick, w.editor, w.manage, w.confirm]) a.setPosition = (p) => { placed.push([a.id, p]); };
  try {
    await run(w);
    for (const id of ['pick', 'editor', 'manage', 'confirm']) assert.ok(placed.some(([a, p]) => a === id && p.left === 1020 && p.top === 60), `${id} placed aside`);
  } finally { w.restore(); }
});

test('the ring is brought in over the map (pointer moves on the view) before the wheel sizes it and the press fires it', async () => {
  const w = blastWorld();
  try {
    await ENERGY_BLAST_STEPS[1].show(w.hand, w.ctx);
    const events = w.view.dispatched;
    const firstWheel = events.findIndex((e) => e.type === 'wheel');
    const moves = events.slice(0, firstWheel).filter((e) => e.type === 'pointermove' && e.buttons === 0);
    assert.ok(moves.length >= 10, 'moves over the view first');
    assert.deepEqual([moves.at(-1).clientX, moves.at(-1).clientY], [1300, 850], 'ending on the midpoint');
    assert.ok(w.fired.some(([aim]) => aim === 'cold'), 'then fired');
  } finally { w.restore(); }
});

test('every stage cleans the floor of the marks an earlier blast left, and the option steps frame the tokens and the crate', async () => {
  const w = blastWorld();
  const cleared = [], pans = [];
  w.game.modules.get('animater').api.clearGroundMarks = (o) => { cleared.push(o); };
  w.canvas.animatePan = async (t) => { pans.push(t); };
  try {
    await ENERGY_BLAST_STEPS[0].show(w.hand, w.ctx);
    await OPTIONS()[0].show(w.hand, w.ctx);
    assert.equal(cleared.length, 2, 'once a stage');
    assert.ok(cleared.every((o) => o?.everyone === false), 'on this screen only');
    // The focus (1000..1800 by 600..900) with the tokens: its middle in the open map, the whole width here.
    assert.ok(pans.some((p) => p.y === 750 && p.scale > 0), 'framed on the tokens and the crate');
  } finally { w.restore(); }
});
