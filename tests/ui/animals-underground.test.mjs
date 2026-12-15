import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { undergroundWhy } from '../../scripts/core/underground.mjs';
import { creatureAmount } from '../../scripts/engines/motion/vermin.mjs';
import { animalsPanelHtml, caveLifeOn, ANIMAL_KEYS } from '../../scripts/ui/animals-panel.mjs';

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

test('cave life is off until the GM turns it on for the scene', () => {
  assert.equal(caveLifeOn({}), false, 'a new underground scene has none');
  assert.equal(caveLifeOn(undefined), false);
  assert.equal(caveLifeOn({ rats: '5' }), false, 'numbers alone do not turn it on');
  assert.equal(caveLifeOn({ caveLife: 'on' }), true);
  assert.ok(ANIMAL_KEYS.includes('caveLife'), 'a level can have its own');
});

test('only the automatic cave life waits for the switch; placed animals and lights set to moths do not', () => {
  const main = readFileSync(new URL('../../scripts/main.mjs', import.meta.url), 'utf8');
  assert.match(main, /const wanted = verminOn\(\) && caveLifeHere\(\) && /);
  assert.match(main, /l\.moths \?\? \(deep && cave && l\.fire\)/);
  assert.match(main, /crawl: deep && cave && /);
  assert.match(main, /const raw = regionAnimalsDrawn\(\) \? animalFlagsNow\(\)\.placedAnimals \?\? \[\] : \[\];/, 'placed rats and bats wait for no switch, as every placed animal');
});

test('an underground panel says why it has no outdoor animals, and has an Off of its own', () => {
  const html = (flags, undergroundBy = 'scene') => animalsPanelHtml({ flags, underground: true, undergroundBy });
  assert.ok(html({}).includes('Cave life on this scene'));
  assert.match(html({}), /Underground is ticked/);
  assert.match(html({}, 'cave'), /Acoustics is set to Cave or dungeon/);
  assert.match(html({}, 'hall'), /Acoustics is set to Hall or temple/);
  assert.match(html({}, 'level'), /this level is set to Underground/);
  assert.ok(html({}).includes('class="is-active" data-action="setCaveLife" data-value=""'), 'off at first');
  assert.ok(html({ caveLife: 'on' }).includes('class="is-active" data-action="setCaveLife" data-value="on"'));
  assert.ok(!animalsPanelHtml({ flags: {} }).includes('setCaveLife'), 'outdoors keeps its own switch');
  const main = readFileSync(new URL('../../scripts/main.mjs', import.meta.url), 'utf8');
  assert.match(main, /undergroundBy: \(\) => undergroundWhy\(canvas\?\.scene\?\.flags\?\.\[ID\], canvas\?\.level\?\.flags\?\.\[ID\]\)/);
});
