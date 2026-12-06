import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHAPTERS, SURFACES, chapterById } from '../../scripts/tours/chapters.mjs';
import { SETTINGS_TABS } from '../../scripts/ui/settings-window.mjs';
import { REGION_KINDS, panelSections, moreSections } from '../../scripts/ui/region-panel-model.mjs';

const ROWS = SETTINGS_TABS.flatMap((t) => t.rows);
// A row is claimed by its world key, else its local key, else its menu or id (menu, checklist and mirror rows).
const rowKey = (row) => row.world ?? row.local ?? row.menu ?? row.id;
const CHECKLIST = ROWS.find((r) => r.id === 'controlButtons').checklist.map(([key]) => key);
// Every section any kind can show or add (Height only shows once a region uses it, so it is asked for by hand).
// A dock is picked as Ground but the panel reads it as the kind 'deck', which holds the Deck section.
const SECTIONS = [...new Set([...REGION_KINDS.map(([kind]) => kind), 'deck'].flatMap((kind) => [
  ...panelSections(kind, {}, undefined, ['air', 'animals', 'look', 'drips', 'steps', 'decor', 'height']).map((s) => s.id),
  ...moreSections(kind, {}).map((s) => s.id),
]))];

const claimsOf = (name) => CHAPTERS.flatMap((c) => (c.claims[name] ?? []).map((item) => [item, c.id]));
function assertExactlyOnce(all, claimed, what) {
  for (const item of all) {
    const owners = claimed.filter(([k]) => k === item).map(([, id]) => id);
    assert.equal(owners.length, 1, `${what} "${item}" is claimed by ${owners.length} chapters (${owners.join(', ') || 'none'})`);
  }
  for (const [item, id] of claimed) assert.ok(all.includes(item), `chapter "${id}" claims unknown ${what} "${item}"`);
}

test('there are 37 chapters with unique ids, and 4 in start', () => {
  assert.equal(CHAPTERS.length, 37);
  assert.equal(new Set(CHAPTERS.map((c) => c.id)).size, 37);
  assert.equal(CHAPTERS.filter((c) => c.group === 'start').length, 4);
  assert.ok(Object.isFrozen(CHAPTERS));
  for (const c of CHAPTERS) {
    assert.ok(['start', 'spells', 'creatures', 'map', 'table'].includes(c.group), c.id);
    assert.ok(c.title && c.icon.startsWith('fa-') && c.minutes >= 3 && c.minutes <= 6, c.id);
  }
  assert.equal(chapterById('weather').id, 'weather');
  assert.equal(chapterById('nope'), undefined);
});

test('every SETTINGS_TABS row is claimed by exactly one chapter', () => {
  assertExactlyOnce(ROWS.map(rowKey), claimsOf('rows'), 'row');
});

test('every control tool in the checklist is claimed by exactly one chapter', () => {
  assert.equal(CHECKLIST.length, 19);
  assertExactlyOnce(CHECKLIST, claimsOf('tools'), 'tool');
});

test('every region section from panelSections/moreSections over REGION_KINDS is claimed by exactly one chapter', () => {
  assert.ok(SECTIONS.includes('height') && SECTIONS.includes('cavern'));
  assertExactlyOnce(SECTIONS, claimsOf('regionSections'), 'region section');
});

test('every SURFACES name is claimed, and every claimed surface exists in SURFACES', () => {
  assert.equal(new Set(SURFACES).size, SURFACES.length);
  assertExactlyOnce([...SURFACES], claimsOf('surfaces'), 'surface');
});

test('a written chapter has an option step for every row it claims and every extra of those rows', (t) => {
  const explainOnly = [];
  for (const chapter of CHAPTERS.filter((c) => c.steps)) {
    const options = chapter.steps.filter((s) => s.kind === 'option');
    for (const key of chapter.claims.rows ?? []) {
      const row = ROWS.find((r) => rowKey(r) === key);
      assert.ok(options.some((s) => s.row === key && !s.field), `${chapter.id}: no option step for row ${key}`);
      for (const extra of row.extras ?? []) {
        const step = options.find((s) => s.row === key && s.field === extra);
        assert.ok(step, `${chapter.id}: no option step for ${key} extra ${extra}`);
        if (step.explainOnly) explainOnly.push(`${chapter.id}: ${key}.${extra}`);
      }
      for (const step of options.filter((s) => s.row === key && !s.field && s.explainOnly)) explainOnly.push(`${chapter.id}: ${key}`);
    }
  }
  if (explainOnly.length) t.diagnostic(`explain-only steps:\n${explainOnly.join('\n')}`);
});
