import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chapterById } from '../../scripts/tours/chapters.mjs';
import { TRAPS_STEPS } from '../../scripts/tours/chapter-traps.mjs';
import { fakeWorld, runTwice } from '../helpers/tour-world.mjs';
import { fakeHand, expectedOptions, assertCaptions, assertNoForbidden } from '../helpers/tour-chapter-checks.mjs';

const PANEL = '.an-region-panel', CLOSE = `${PANEL} .an-rp-close[aria-label="Close"]`;
// The fake world, with the practice region's sheet and the panel its button opens; every control in the panel is there.
function trapWorld() {
  const w = fakeWorld({ values: { trapsHazards: true, trapsHazardsLocal: true } });
  const sheets = [], panel = { open: false, closes: 0 }, make = w.scene.createEmbeddedDocuments;
  w.scene.createEmbeddedDocuments = async (type, data) => {
    const docs = await make.call(w.scene, type, data);
    for (const d of docs) { d.sheet = { id: `${type}Config-${d.id}`, rendered: false, async render() { d.sheet.rendered = true; return d.sheet; }, async close() { d.sheet.rendered = false; } }; sheets.push(d.sheet); }
    return docs;
  };
  const element = (sel) => ({ click() { if (sel === CLOSE) { panel.open = false; panel.closes++; } }, scrollIntoView() {}, getBoundingClientRect: () => ({ left: 400, top: 300, width: 200, height: 30 }), closest: () => null, dataset: {} });
  const page = globalThis.document.querySelector;
  globalThis.document.querySelector = (sel) => (sheets.some((s) => s.rendered && sel.startsWith(`[id="${s.id}"]`)) || (panel.open && sel.startsWith(PANEL) && !sel.includes('[data-open="true"]')) || sel.startsWith('.animater-settings [data-setting=') ? element(sel) : page(sel));
  const { hand, did } = fakeHand(), click = hand.click;
  hand.click = async (sel, ...rest) => { const opener = sheets.find((s) => s.rendered && sel === `[id="${s.id}"] [data-animater-open-panel]`); if (opener) { opener.rendered = false; panel.open = true; } return click(sel, ...rest); };
  return { ...w, hand, did, panel, trap: () => w.scene.regions.find((r) => r.flags?.animater?.tourPiece === 'trap') };
}

test('the traps chapter claims its row and its six sections, and covers the row', () => {
  const chapter = chapterById('traps');
  assert.equal(chapter.steps, TRAPS_STEPS); assert.equal(chapter.group, 'map');
  assert.deepEqual([...chapter.claims.rows], ['trapsHazards']);
  assert.deepEqual([...chapter.claims.regionSections], ['trap', 'trapGoes', 'trapRolls', 'trapWall', 'trapSets', 'trapLook']);
  assert.deepEqual([...chapter.claims.surfaces], ['panel.hazard']);
  const sheet = TRAPS_STEPS.find((s) => s.say?.includes('hazard\'s own sheet')); assert.equal(sheet.when({ systemId: 'pf2e' }), true); assert.equal(sheet.when({ systemId: 'dnd5e' }), false);
  assert.deepEqual(TRAPS_STEPS.filter((s) => s.kind === 'option').map((s) => [s.row, s.field]), expectedOptions(['trapsHazards']));
  assertCaptions(TRAPS_STEPS);
});
test('its steps run twice over, write only on the practice scene, and save no trap for good', async () => {
  const w = trapWorld();
  try {
    await runTwice(TRAPS_STEPS, w.hand, w.ctx);
    assert.deepEqual(w.world, []); assert.deepEqual([...new Set(w.sets.map(([k]) => k))], ['trapsHazards']);
    assertNoForbidden(w.did);
    const clicks = w.did.filter(([n]) => n === 'click').map(([, s]) => s);
    for (const sel of ['.an-rp-kind[aria-label="Trap"]', '[data-trap="pit"]', '[data-do="setOff"]', '[data-do="reset"]', '.an-rp-seg[aria-label="When"] button[data-value="say"]']) assert.ok(clicks.includes(`${PANEL} ${sel}`), sel);
    assert.ok(!clicks.some((s) => typeof s === 'string' && s.includes('data-do="save"')), 'Save as my trap is only pointed at');
    assert.equal(w.panel.open, false);
  } finally { w.restore(); }
});
test('the wall step picks a practice wall for the trap, slides it, and takes the wall away', async () => {
  const w = trapWorld();
  try {
    const step = TRAPS_STEPS.find((s) => s.say?.includes('Changes a wall')), seen = [], click = w.hand.click;
    w.hand.click = async (sel, ...rest) => { if (String(sel).includes('data-do="setOff"')) seen.push([w.trap().flags.animater.trap.changes[0], w.scene.walls.map((q) => q.id)]); return click(sel, ...rest); };
    await step.show(w.hand, w.ctx);
    assert.equal(seen.length, 1); assert.equal(seen[0][0].does, 'slide'); assert.ok(seen[0][1].includes(seen[0][0].wall)); assert.equal([...w.scene.walls].length, 0);
  } finally { w.restore(); }
});
test('every step starts with the trap armed again and Aria outside it', async () => {
  const w = trapWorld();
  try {
    await TRAPS_STEPS[0].show(w.hand, w.ctx);
    const doc = w.trap(), aria = w.scene.tokens[0]; assert.equal(doc.flags.animater.trap.kind, 'spikes'); assert.ok(aria.x >= 1200, 'she walked in');
    doc.flags.animater.trapState = { is: 'sprung', n: 3, token: aria.id };
    const order = [], update = doc.update; doc.update = async function (c) { order.push(['trap', aria.x]); return update.call(this, c); };
    await TRAPS_STEPS[0].show(w.hand, w.ctx);
    assert.equal(order[0][1], 1000, 'she is home before it is armed'); assert.deepEqual(doc.flags.animater.trapState, { is: 'armed', n: 3, token: null });
  } finally { w.restore(); }
});
test('the step on setting off others has a plate and blades of its own, and takes the blades away', async () => {
  const w = trapWorld();
  try {
    const step = TRAPS_STEPS.find((s) => s.say?.includes('Sets off others')), seen = [], click = w.hand.click;
    w.hand.click = async (sel, ...rest) => { if (String(sel).includes('data-do="setOff"')) seen.push([w.trap().flags.animater.trap, w.scene.regions.map((r) => [r.id, r.flags.animater.trap?.kind])]); return click(sel, ...rest); };
    await step.show(w.hand, w.ctx);
    assert.equal(seen.length, 1); assert.equal(seen[0][0].kind, 'plate'); assert.equal(Object.fromEntries(seen[0][1])[seen[0][0].sets[0]], 'blade'); assert.equal([...w.scene.regions].length, 1);
  } finally { w.restore(); }
});
test('the step on rolls only shows the settings: it sets nothing off', async () => {
  const w = trapWorld();
  try {
    const step = TRAPS_STEPS.find((s) => s.say?.includes('<b>Rolls</b>')); await step.show(w.hand, w.ctx);
    const clicks = w.did.filter(([n]) => n === 'click').map(([, s]) => String(s));
    assert.ok(clicks.includes(`${PANEL} .an-rp-seg[aria-label="Asks for"] button[data-value="both"]`)); assert.ok(!clicks.some((s) => s.includes('data-do="setOff"')));
  } finally { w.restore(); }
});
