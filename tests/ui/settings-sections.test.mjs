import test from 'node:test';
import assert from 'node:assert/strict';
import { SETTINGS_TABS, settingsModel, settingsWindowHTML } from '../../scripts/ui/settings-window.mjs';

// Eighty-four rows in one list is a scroll, not a choice. The old Floor & world tab is six tabs now; a tab that still
// runs long reads as runs under their own headings, and a heading belongs to the rows that are actually drawn: one
// left out for this user takes no heading with it.
const control = (key, scope = 'world') => ({ key, scope, name: key, hint: `${key} hint`, kind: 'boolean', value: true, reload: false });
const row = (id, section, over = {}) => ({ id, section, name: id, hint: `${id} hint`, world: control(id), local: null, extras: [], preview: null, worldOff: false, qualityNote: null, ...over });
const html = (rows) => settingsWindowHTML({ isGM: true, tabs: [{ id: 'one', label: 'One', icon: '', rows }] });

test('no tab is a scroll, and a tab with headings has every row under one', () => {
  for (const tab of SETTINGS_TABS) {
    // A tab longer than about twenty-five rows is the scroll this was meant to end, in smaller print.
    assert.ok(tab.rows.length <= 25, `${tab.label} is ${tab.rows.length} rows: long enough to want splitting`);
    if (!tab.rows.some((r) => r.section)) continue;
    const missing = tab.rows.filter((r) => !r.section).map((r) => r.world ?? r.local ?? r.menu ?? r.id);
    assert.deepEqual(missing, [], `${tab.label}: a row with no section sits under whichever heading came before it`);
  }
});

test('the tabs sit in runs under their group, each group once', () => {
  const groups = SETTINGS_TABS.map((t) => t.group);
  assert.ok(groups.every(Boolean), 'every tab has a group');
  const runs = groups.filter((g, i) => g !== groups[i - 1]);
  assert.deepEqual(runs, ['Creatures', 'The map', 'Spells & sound', 'Table']);
  const page = settingsWindowHTML({ isGM: true, tabs: [{ id: 'a', group: 'One', label: 'A', icon: '', rows: [row('x', null)] }, { id: 'b', group: 'One', label: 'B', icon: '', rows: [row('y', null)] }, { id: 'c', group: 'Two', label: 'C', icon: '', rows: [row('z', null)] }] });
  assert.equal(page.match(/an-set-nav-head/g).length, 2, 'a heading per run, not per tab');
  assert.ok(page.indexOf('>Two<') < page.indexOf('data-tab-button="c"'));
});

test('a heading is drawn once for its run, before the rows it heads', () => {
  const page = html([row('a', 'First'), row('b', 'First'), row('c', 'Second')]);
  assert.equal(page.match(/an-set-section/g).length, 2, 'one heading per run, not one per row');
  assert.ok(page.indexOf('>First<') < page.indexOf('data-row="a"'));
  assert.ok(page.indexOf('data-row="b"') < page.indexOf('>Second<'));
  assert.match(page, /data-section="First" data-section-tab="one"/);
});

test('a tab with no sections is drawn as it always was', () => {
  assert.ok(!html([row('a', null), row('b', null)]).includes('an-set-section'));
});

test('the heading is drawn from the rows that are here, not the ones that were left out', () => {
  // The model has already dropped the row this user never sees; the heading goes on with the row that is still there.
  const page = html([row('a', 'Mine'), row('c', 'Theirs')]);
  assert.match(page, /data-section="Theirs"[\s\S]*data-row="c"/);
  assert.equal(page.match(/an-set-section/g).length, 2);
});

test('the model carries each row its section', () => {
  const keys = ['caveMist', 'caveFungus'];
  const registry = new Map(keys.map((k) => [`animater.${k}`, { key: k, namespace: 'animater', scope: 'world', type: Boolean, name: k, hint: '' }]));
  const model = settingsModel({ registry, get: () => true, isGM: true, menus: new Map() });
  const rows = model.tabs.flatMap((t) => t.rows).filter((r) => keys.includes(r.id));
  assert.equal(rows.length, keys.length);
  for (const r of rows) assert.equal(r.section, 'Caves');
});
