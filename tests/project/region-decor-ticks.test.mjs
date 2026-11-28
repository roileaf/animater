// Paulomat (Discord): a region's own decorations scatter mushrooms, rocks and ponds underground, with no way to leave a kind
// out or take single ones away. The Decorations section ticks kinds on and off and opens the region's own brush.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SECTIONS, decorTicks } from '../../scripts/ui/region-panel-sections.mjs';
import { decorSettings, decorPlacements } from '../../scripts/engines/motion/decor-regions.mjs';

const fakeDom = () => {
  const make = (tag) => ({ tagName: tag.toUpperCase(), className: '', textContent: '', children: [], attrs: {}, listeners: {}, style: {}, value: '', type: '',
    append(...k) { for (const c of k) if (typeof c === 'object') this.children.push(c); }, setAttribute(k, v) { this.attrs[k] = String(v); },
    addEventListener(t, fn) { (this.listeners[t] ??= []).push(fn); } });
  globalThis.document = { createElement: make };
};
const walk = function* (n) { yield n; for (const c of n.children ?? []) yield* walk(c); };
const all = (parts, pred) => parts.flatMap((p) => [...walk(p)]).filter(pred);

const cave = (kinds) => ({ on: true, where: 'cave', density: 1, scale: 1, seed: 3, kinds, brushed: [], erased: [] });

test('the Kinds row: the usual kinds for the place, lit while ticked, unticked when off or never listed', () => {
  const ticks = new Map(decorTicks(cave({ rock: { size: 1, amount: 1 }, glowShrooms: { size: 1, amount: 1, off: true } })));
  assert.equal(ticks.get('rock'), true);
  assert.equal(ticks.get('glowShrooms'), false);
  assert.equal(ticks.get('cavePool'), false, 'a usual kind the region never listed shows, unticked');
  assert.equal(ticks.has('oak'), false, 'an outdoor kind does not show underground');
});

test('clicking a kind leaves it out (keeping its size) or brings it back, and an unticked kind scatters nothing', () => {
  fakeDom();
  const acts = [], decor = cave({ rock: { size: 2, amount: 1 }, glowShrooms: { size: 1, amount: 1 } });
  const parts = SECTIONS.decor({ own: { decor }, act: (f) => acts.push(f), doc: {}, kind: 'cave' });
  const chip = (id) => all(parts, (n) => n.attrs?.['data-decor-kind'] === id)[0];
  assert.equal(chip('glowShrooms').attrs['aria-pressed'], 'true');
  chip('glowShrooms').listeners.click[0]({});
  assert.deepEqual(acts.pop(), { decor: { kinds: { glowShrooms: { size: 1, amount: 1, off: true } } } });
  chip('rock').listeners.click[0]({});
  assert.deepEqual(acts.pop(), { decor: { kinds: { rock: { size: 2, amount: 1, off: true } } } });
  chip('cavePool').listeners.click[0]({});
  assert.deepEqual(acts.pop(), { decor: { kinds: { cavePool: { size: 1, amount: 1, off: false } } } });
  // Off, the scatter leaves it out entirely.
  const areas = [[0, 0, 1000, 0, 1000, 1000, 0, 1000]];
  const placed = decorPlacements({ settings: decorSettings(cave({ rock: { size: 1, amount: 1 }, glowShrooms: { size: 1, amount: 1, off: true } })), areas, grid: 100, id: 'r1' });
  assert.ok(placed.length > 0);
  assert.equal(placed.some((d) => d.kind === 'glowShrooms'), false);
});

test('Paint or rub out here opens the brush on this region; no button when nothing can open it', () => {
  fakeDom();
  const opened = [], doc = { id: 'r1' };
  const c = (extra) => ({ own: { decor: cave({ rock: { size: 1, amount: 1 } }) }, act: () => {}, doc, kind: 'cave', ...extra });
  const btn = all(SECTIONS.decor(c({ brush: (d) => opened.push(d) })), (n) => n.textContent === 'Paint or rub out here')[0];
  btn.listeners.click[0]({});
  assert.deepEqual(opened, [doc]);
  assert.equal(all(SECTIONS.decor(c({})), (n) => n.textContent === 'Paint or rub out here').length, 0);
});
