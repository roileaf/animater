import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { clingsOn, readSave, createDeathHold, createEndings } from '../../../scripts/engines/playback/death-hold.mjs';

const zombie = (extra = {}) => ({ uuid: 'Z', hp: 0, items: [{ name: 'Undead Fortitude', system: { identifier: 'undead-fortitude' } }], effects: [], flags: {}, ...extra });
// A clock the test moves: every wait steps it on, `at` runs what happens at that moment.
const world = (at = {}) => {
  let t = 0; const due = Object.entries(at).map(([ms, fn]) => [Number(ms), fn]).sort((a, b) => a[0] - b[0]);
  const hold = createDeathHold({ now: () => t, wait: async (ms) => { t += ms; while (due.length && due[0][0] <= t) due.shift()[1](hold); }, up: (a) => a.hp > 0 });
  return { hold, time: () => t };
};
const drop = { before: { value: 10 }, damage: { types: ['slashing'] } };

test('only a D&D creature with Undead Fortitude clings on, and not to a critical hit or radiant damage', () => {
  assert.equal(clingsOn(zombie(), 'dnd5e', drop.damage), true);
  assert.equal(clingsOn(zombie({ items: [{ name: 'Undead Fortitude', system: {} }] }), 'dnd5e', null), true, 'known by its name too');
  assert.equal(clingsOn(zombie(), 'pf2e', drop.damage), false);
  assert.equal(clingsOn(zombie({ items: [{ name: 'Slam', system: { identifier: 'slam' } }] }), 'dnd5e', drop.damage), false);
  assert.equal(clingsOn(zombie(), 'dnd5e', { types: ['slashing'], crit: true }), false);
  assert.equal(clingsOn(zombie(), 'dnd5e', { types: ['slashing', 'vitality'] }), false, 'radiant, as the damage log names it');
  assert.equal(clingsOn(zombie({ flags: { 'dnd5e-combat': { fortitude: { dc: 15 } } } }), 'dnd5e', { crit: true }), false, "DAS's flag may be left from an earlier save");
});

test('a save is read from its message: the DC it names, else what the damage makes sure of', () => {
  const msg = (total, target, ability = 'con') => ({ flags: { dnd5e: { roll: { type: 'save', ability } } }, rolls: [{ total, options: { target } }] });
  assert.equal(readSave(msg(15, 15), 10), 'made');
  assert.equal(readSave(msg(14, 15), 10), 'failed');
  assert.equal(readSave(msg(14, undefined), 10), 'failed', 'the DC is at least 5 + the HP lost');
  assert.equal(readSave(msg(18, undefined), 10), 'unclear', 'the overkill is not known');
  assert.equal(readSave(msg(3, 15, 'wis'), 10), null);
  assert.equal(readSave({ rolls: [{ total: 3 }] }, 10), null);
  const six = (total, ability = 'con') => ({ type: 'save', system: { ability }, flags: {}, rolls: [{ total, options: { target: 15 } }] });
  assert.equal(readSave(six(5), 10), 'failed', 'dnd5e 6 keeps it on the message');
  assert.equal(readSave(six(24), 10), 'made');
  assert.equal(readSave(six(5, 'dex'), 10), null);
});

test('back at 1 HP: it lives', async () => {
  const z = zombie(), w = world({ 500: () => { z.hp = 1; } });
  assert.equal(await w.hold.settle(z, drop), false);
  assert.ok(w.time() < 800);
});

test('a failed save: it dies then, not at the time limit', async () => {
  const z = zombie(), w = world({ 3000: (h) => h.saved(z, 'failed') });
  assert.equal(await w.hold.settle(z, drop), true);
  assert.ok(w.time() >= 3000 && w.time() < 5000, `${w.time()}`);
});

test('a made save waits longer for the GM to write the 1 HP', async () => {
  const z = zombie(), w = world({ 9000: (h) => h.saved(z, 'made'), 17000: () => { z.hp = 1; } });
  assert.equal(await w.hold.settle(z, drop), false);
});

test('a Dead mark settles it when it comes later, not the one set as it drops', async () => {
  const dead = { statuses: new Set(['dead']) };
  const auto = zombie(), a = world({ 100: () => { auto.effects.push(dead); }, 3000: () => { auto.hp = 1; } });
  assert.equal(await a.hold.settle(auto, drop), false, 'the system marks every NPC at 0 HP');
  const marked = zombie(), b = world({ 4000: () => { marked.effects.push(dead); } });
  assert.equal(await b.hold.settle(marked, drop), true);
  assert.ok(b.time() < 4500);
});

test('nobody rolls: it dies at the limit; a newer drop takes over from the last one', async () => {
  const z = zombie(), w = world();
  assert.equal(await w.hold.settle(z, drop), true);
  assert.ok(w.time() >= 8000 && w.time() <= 12000, `${w.time()}`);
  const y = zombie(), v = world(), first = v.hold.settle(y, drop), second = v.hold.settle(y, drop);
  assert.deepEqual(await Promise.all([first, second]), [false, true], 'one death');
});

test('an ending is undone when its creature is soon back up, and only what the finisher wrote', async () => {
  let t = 0; const undone = [];
  const ends = createEndings({ now: () => t });
  const doc = { id: 'd', hidden: true, update: async (u) => undone.push(u) }, effect = { id: 'e', delete: async () => undone.push('undead') };
  ends.keep('Z', { doc, hidden: true, effect: null }); ends.keep('Y', { doc: { ...doc, hidden: true }, hidden: false, effect });
  await ends.revive('Z'); await ends.revive('Z');
  assert.deepEqual(undone, [{ hidden: false }]);
  await ends.revive('Y');
  assert.deepEqual(undone, [{ hidden: false }, 'undead']);
  ends.keep('X', { doc, hidden: true, effect: null }); t = 1e6; await ends.revive('X');
  assert.equal(undone.length, 2, 'long gone: healing it later does not show it again');
});

test('wiring: the kill, its screens and its ending all answer to it', () => {
  const main = readFileSync(new URL('../../../scripts/main.mjs', import.meta.url), 'utf8');
  assert.match(main, /deathSettled: \(actor, options\) => deathSettled\(actor, options\)/);
  assert.match(main, /if \(\(hidden === true \|\| defeated === true\) && displaceHp\(doc\.actor, game\.system\.id\) > 0\) throw/);
  const flash = readFileSync(new URL('../../../scripts/engines/flash/flash-combat.mjs', import.meta.url), 'utf8');
  assert.match(flash, /host\.deathSettled\?\.\(actor, options\)/);
});
