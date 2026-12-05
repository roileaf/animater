import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const main = readFileSync(new URL('../../scripts/main.mjs', import.meta.url), 'utf8');
const block = (from, span = 1400) => {
  const at = main.indexOf(from);
  assert.ok(at > 0, from);
  return main.slice(at, at + span);
};

test('Break door goes down the GM smash path, the same one Shift+right-click takes', () => {
  const request = block('function smashDoorRequest(', 900);
  assert.match(request, /return requestWallBreak\(doc, \{ kind: "smash" \}, \{ from \}\);/,
    'requestWallBreak writes the wall as any break does, so every client sees the wreck and hears it');
  const smash = block('function smashDoor(wall) {', 400);
  assert.match(smash, /smashDoorRequest\(wall\)/, 'one smash, never a second copy');
});

test('the button is drawn only for a GM, and the sheet closes behind it', () => {
  const hook = block('if (!root || root.querySelector("[data-animater-break-wall]")) return;', 4000);
  assert.match(hook, /wallBreakFieldsHTML\(\{[^}]*isGM: game\.user\?\.isGM === true \}\)/);
  const click = hook.slice(hook.indexOf('[data-action="animater-break-door"]'));
  assert.match(click, /if \(game\.user\?\.isGM !== true\) return;/);
  assert.match(click, /smashDoorRequest\(doc\)/);
  assert.match(click, /if \(done\) await app\.close\?\.\(\);/);
});
