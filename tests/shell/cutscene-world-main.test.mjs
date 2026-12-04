import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// main.mjs's cutscene world glue (Foundry-bound, no pure seam): pinned by its text.
const main = readFileSync(new URL('../../scripts/main.mjs', import.meta.url), 'utf8');
const body = (start, end) => {
  const a = main.indexOf(start);
  assert.ok(a >= 0, `missing ${start}`);
  const b = main.indexOf(end, a + start.length);
  assert.ok(b > a, `missing ${end} after ${start}`);
  return main.slice(a, b);
};

test('the darkness and ground writers read the real clock, never a cutscene preview hour', () => {
  const dark = body('const sunDarknessSoon = () => {', 'Hooks.once("ready"');
  assert.match(dark, /clockNow\(\{ real: true \}\)/);
  assert.doesNotMatch(dark, /cutsceneHour !== null\) return/);
  // The scene's own darkness, not the one this screen previews.
  assert.match(dark, /_source\?\.environment\?\.darknessLevel/);
  assert.match(body('const groundAway = () => {', 'Hooks.on("updateWorldTime", groundAway)'), /clockNow\(\{ real: true \}\)/);
  assert.match(body('const clockNow = (', '\n};'), /real/);
});

test('clearing the cutscene world resets its state first and survives a failing step; a torn down canvas clears it too', () => {
  const clear = body('  clear() {', '\n  },');
  const reset = clear.indexOf('cutsceneWorldReset()');
  assert.ok(reset >= 0, 'clear resets the state itself');
  assert.match(body('function cutsceneWorldReset() {', '\n}'), /cutsceneHour = null/);
  assert.ok(reset < clear.indexOf('cutsceneUnbreak'), 'before any step that can throw');
  assert.ok((clear.match(/try \{/g) ?? []).length >= 4, 'each step in its own try');
  assert.match(main, /Hooks\.on\("canvasTearDown", \(\) => \{[^\n]*cutsceneWorldReset/);
});

test('the previewed sun hour darkens the scene on this screen only, and lets go after', () => {
  const sunTo = body('function cutsceneSunTo(hour) {', '\n}');
  assert.match(sunTo, /cutsceneDarkShow\(\)/);
  const show = body('function cutsceneDarkShow() {', '\n}');
  assert.match(show, /canvas\.environment\.initialize\(\{ environment: \{ darknessLevel/);
  assert.doesNotMatch(show, /scene\.update/);
  // Let go: back to the scene's own darkness.
  assert.match(show, /_source\?\.environment\?\.darknessLevel/);
});
