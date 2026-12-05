// What every tour chapter's test checks the same way: a hand that records, the hints a caption must not repeat, the
// option steps a chapter owes for the rows it claims, and a way to set globals for one test.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { SETTINGS_TABS } from '../../scripts/ui/settings-window.mjs';

// A hand that records what it was asked to do and never touches a page.
export function fakeHand() {
  const did = [];
  const rec = (name) => async (...args) => { did.push([name, ...args]); return null; };
  return { did, hand: { check() {}, place() {}, setDown() {}, pause: rec('pause'), moveTo: rec('moveTo'), press: rec('press'), click: rec('click'), drag: rec('drag'), find: rec('find'), choose: rec('choose'), tick: rec('tick'), type: rec('type'), scrubLabel: rec('scrubLabel') } };
}

// Every hint registered in main.mjs, cut to its first 30 characters: double-quoted, single-quoted (hoverExplain) and
// skyPair's fourth argument.
const MAIN = readFileSync(new URL('../../scripts/main.mjs', import.meta.url), 'utf8');
const unescape = (s) => s.replace(/\\(.)/g, '$1');
export const HINTS = [
  ...MAIN.matchAll(/hint:\s*"((?:[^"\\]|\\.){30,})"/g),
  ...MAIN.matchAll(/hint:\s*'((?:[^'\\]|\\.){30,})'/g),
  ...MAIN.matchAll(/skyPair\("\w+", "\w+", "[^"]*", "((?:[^"\\]|\\.){30,})"/g),
].map((m) => unescape(m[1]).slice(0, 30).toLowerCase());

const rowKey = (row) => row.world ?? row.local ?? row.menu ?? row.id;
// The option steps a chapter claiming these rows must hold, in SETTINGS_TABS order: each row, then its extras.
export function expectedOptions(rowKeys) {
  const wanted = new Set(rowKeys);
  return SETTINGS_TABS.flatMap((tab) => tab.rows.filter((row) => wanted.has(rowKey(row)))
    .flatMap((row) => [[rowKey(row), undefined], ...(row.extras ?? []).map((extra) => [rowKey(row), extra])]));
}

// An option step has no say; a show or setup say is one or two sentences and repeats no hint.
export function assertCaptions(steps) {
  assert.ok(HINTS.length > 100, 'the hints were read');
  for (const step of steps) {
    if (step.kind === 'option') { assert.equal(step.say, undefined, `${step.row}${step.field ? `.${step.field}` : ''} takes its caption from the registration`); continue; }
    assert.ok(step.say, 'a show or setup step says something');
    const plain = step.say.replace(/<[^>]+>/g, '');
    assert.ok((plain.match(/[.!?](\s|$)/g) ?? []).length <= 2, `one or two sentences: ${plain}`);
    for (const hint of HINTS) assert.ok(!plain.toLowerCase().includes(hint), `"${plain}" repeats a hint`);
  }
}

// Globals set for one run of fn, then put back (or deleted when there was none).
export async function withGlobals(over, fn) {
  const saved = Object.fromEntries(Object.keys(over).map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
  for (const [k, v] of Object.entries(over)) Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
  try { return await fn(); } finally {
    for (const k of Object.keys(over)) { if (saved[k]) Object.defineProperty(globalThis, k, saved[k]); else delete globalThis[k]; }
  }
}
