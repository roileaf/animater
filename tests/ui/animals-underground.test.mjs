import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { undergroundWhy } from '../../scripts/core/underground.mjs';
import { creatureAmount } from '../../scripts/engines/motion/vermin.mjs';
import { animalsPanelHtml, darkLife } from '../../scripts/ui/animals-panel.mjs';

// Launder: the guide shows an Off for a scene's animals, and on an underground scene the panel had none and never said why.

test('an amount of 0 is none: moths, crawlers and insects set to 0 stayed', () => {
  assert.equal(creatureAmount('0'), 0);
  assert.equal(creatureAmount(0), 0);
  assert.equal(creatureAmount('4'), 1, 'a number is still no amount word');
});

test('why a place is underground', () => {
  assert.equal(undergroundWhy({ underground: true, acoustics: 'cave' }, {}), 'scene');
  assert.equal(undergroundWhy({ acoustics: 'cave' }, {}), 'cave');
  assert.equal(undergroundWhy({ acoustics: 'hall' }, null), 'hall');
  assert.equal(undergroundWhy({}, { underground: 'on' }), 'level');
  assert.equal(undergroundWhy({ underground: true }, { underground: 'off' }), '');
  assert.equal(undergroundWhy(undefined, undefined), '');
});

test('the cave animals go off and come back', () => {
  assert.deepEqual(darkLife({ rats: '5' }, 'off'), { rats: '0', bats: '0', moths: '0', crawlers: '0' });
  assert.deepEqual(darkLife({ rats: '0', bats: '0', moths: '0', crawlers: '0' }, ''), { rats: '', bats: '', moths: '', crawlers: '' });
  assert.equal(darkLife({ rats: '5', bats: '0' }, ''), null, 'on already: the numbers set are left alone');
  assert.equal(darkLife({ rats: 0, bats: 'none', moths: '0', crawlers: '0' }, 'off'), null, 'off already, an old None included');
});

test('an underground panel says why it has no outdoor animals, and has an Off of its own', () => {
  const html = (flags, undergroundBy = 'scene') => animalsPanelHtml({ flags, underground: true, undergroundBy });
  assert.ok(html({}).includes('Cave life on this scene'));
  assert.match(html({}), /Underground is ticked/);
  assert.match(html({}, 'cave'), /Acoustics is set to Cave or dungeon/);
  assert.match(html({}, 'hall'), /Acoustics is set to Hall or temple/);
  assert.match(html({}, 'level'), /this level is set to Underground/);
  assert.ok(html({}).includes('class="is-active" data-action="setDarkLife" data-value="on"'));
  assert.ok(html({ rats: '0', bats: '0', moths: '0', crawlers: '0' }).includes('class="is-active" data-action="setDarkLife" data-value="off"'));
  assert.ok(!animalsPanelHtml({ flags: {} }).includes('setDarkLife'), 'outdoors keeps its own switch');
  const main = readFileSync(new URL('../../scripts/main.mjs', import.meta.url), 'utf8');
  assert.match(main, /undergroundBy: \(\) => undergroundWhy\(canvas\?\.scene\?\.flags\?\.\[ID\], canvas\?\.level\?\.flags\?\.\[ID\]\)/);
});
