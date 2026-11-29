import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SETTINGS_TABS, WINDOW_SETTING_KEYS } from '../../scripts/ui/settings-window.mjs';

const main = readFileSync(new URL('../../scripts/main.mjs', import.meta.url), 'utf8');
const KEYS = ['floorBloodForever', 'floorBloodAmount', 'bloodDripAmount', 'woundBloodAmount', 'bloodWashes', 'bloodInWater', 'bloodFootprints'];

test('the blood settings sit together in the Blood tab, in the window', () => {
  const blood = SETTINGS_TABS.find((t) => t.id === 'blood');
  const keys = blood.rows.flatMap((r) => [r.world, r.local, ...(r.extras ?? [])]).filter(Boolean);
  for (const key of ['bloodTrail', ...KEYS]) { assert.ok(keys.includes(key), key); assert.ok(WINDOW_SETTING_KEYS.includes(key), key); assert.ok(main.includes(`registerSetting("${key}"`), key); }
  // None of them is left under Movement effects, where they used to be.
  const movement = SETTINGS_TABS.flatMap((t) => t.rows).find((r) => r.world === 'movementFeel');
  assert.ok(!movement.extras.some((k) => /blood/i.test(k)));
});

test('the amounts run from none to twice the usual, the usual by default', () => {
  for (const key of ['floorBloodAmount', 'bloodDripAmount', 'woundBloodAmount']) assert.match(main, new RegExp(`registerSetting\\("${key}".*default: 1, range: \\{ min: 0, max: 2`));
  assert.match(main, /registerSetting\("floorBloodForever".*default: false/, 'nothing is kept unless asked');
});

test("the Splat and Bake buttons are the GM's, and can be hidden", () => {
  const rows = SETTINGS_TABS.flatMap((t) => t.rows);
  // Both sit under the Blood button now; the setting still decides whether that list offers them.
  const checks = rows.flatMap((r) => r.checklist ?? []);
  for (const key of ['toolSplatBlood', 'toolBakeBlood']) { assert.equal(checks.find(([k]) => k === key)?.[2]?.gmOnly, true); assert.ok(main.includes(`key: "${key}"`)); assert.ok(main.includes(`['${key}',`)); }
  assert.match(main, /const splatBloodHere = async \(\) => \{\s*if \(!game\.user\?\.isGM/);
  assert.match(main, /const bakeBloodHere = async \(\) => \{\s*if \(!game\.user\?\.isGM/);
});

test('the hints say which blood a duration covers: wounded view stains wait for healing', () => {
  assert.match(main, /registerSetting\("floorBloodForever", \{[^}]*hint: "Blood on the floor never fades/, 'stays until cleared is about the floor');
  assert.match(main, /registerSetting\("lensDuration", \{[\s\S]*?hint: "[^"]*Wounded view's stains[^"]*until the creature is healed[^"]*turn off Wounded view/, 'the lens duration points at the wounded view stains');
  assert.match(main, /registerSetting\("lensWounded", \{[\s\S]*?hint: "[^"]*stay until it is healed/, 'the wounded view says its stains wait for healing');
});
