import { test } from 'node:test';
import assert from 'node:assert/strict';
import { creatureModes, creatureEnergy } from '../../scripts/systems/creature-moves.mjs';

const pf2e = (traits = [], speeds = [], name = 'Thing', items = []) => ({ name, type: 'npc', items, system: { traits: { value: traits }, attributes: { speed: { otherSpeeds: speeds } } } });
const strike = (...types) => ({ type: 'melee', name: 'Strike', system: { damageRolls: Object.fromEntries(types.map((t, i) => [`r${i}`, { damage: '1d6', damageType: t }])) } });
const sorted = (a) => [...a].sort();

test('pf2e speeds', () => {
  assert.deepEqual(sorted(creatureModes(pf2e([], [{ type: 'fly', value: 60 }, { type: 'swim', value: 40 }]), 'pf2e')), ['fly', 'swim', 'walk']);
});
test('pf2e traits', () => {
  assert.ok(creatureModes(pf2e(['incorporeal', 'undead']), 'pf2e').includes('incorporeal'));
  assert.ok(creatureModes(pf2e(['swarm']), 'pf2e').includes('swarm'));
  assert.ok(creatureModes(pf2e(['ooze']), 'pf2e').includes('amorphous'));
});
test('dormant construct', () => {
  assert.ok(creatureModes(pf2e(['construct'], [], 'Giant Animated Statue'), 'pf2e').includes('dormant'));
  assert.ok(!creatureModes(pf2e(['construct'], [], 'Clockwork Soldier'), 'pf2e').includes('dormant'));
});
test('dnd5e movement', () => {
  const a = (movement, extra = {}) => ({ name: 'X', type: 'npc', items: [], system: { attributes: { movement }, details: { type: { value: 'beast', ...extra } } } });
  assert.ok(creatureModes(a({ walk: 30, fly: 60, hover: true }), 'dnd5e').includes('fly'));
  assert.ok(creatureModes(a({ walk: 30, fly: 0, hover: true }), 'dnd5e').includes('fly'));
  assert.ok(creatureModes(a({ burrow: 20 }), 'dnd5e').includes('burrow'));
  assert.ok(!creatureModes(a({ walk: 30 }), 'dnd5e').includes('fly'));
  assert.ok(creatureModes(a({ walk: 30 }, { swarm: 'tiny' }), 'dnd5e').includes('swarm'));
});
test('draw-steel teleport', () => {
  const a = { name: 'X', type: 'npc', items: [], system: { movement: { types: ['walk', 'teleport'] } } };
  assert.ok(creatureModes(a, 'draw-steel').includes('teleport'));
  const set = { ...a, system: { movement: { types: new Set(['burrow']) } } };
  assert.ok(creatureModes(set, 'draw-steel').includes('burrow'));
});
test('daggerheart reads feature words', () => {
  const a = { name: 'Wisp', type: 'adversary', items: [{ name: 'Flight', type: 'feature', system: { description: '<p>It can fly over gaps.</p>' } }], system: {} };
  assert.ok(creatureModes(a, 'daggerheart').includes('fly'));
});
test('teleport by item', () => {
  for (const sys of ['pf2e', 'dnd5e', 'daggerheart', 'draw-steel']) {
    assert.ok(creatureModes({ name: 'X', items: [{ name: 'Dimension Door' }], system: {} }, sys).includes('teleport'), sys);
  }
});
test('energy from strikes', () => {
  assert.equal(creatureEnergy({ items: [strike('fire'), strike('fire'), strike('slashing')], system: {} }, 'pf2e'), 'fire');
  assert.equal(creatureEnergy({ items: [strike('slashing'), strike('piercing')], system: {} }, 'pf2e'), 'none');
  assert.equal(creatureEnergy({ items: [strike('slashing'), strike('lightning')], system: {} }, 'pf2e'), 'electricity');
  assert.equal(creatureEnergy({ items: [strike('cold'), strike('acid')], system: {} }, 'pf2e'), 'cold');
});
test('energy from dnd5e activities', () => {
  const item = (types) => ({ type: 'weapon', system: { activities: new Map([['a', { damage: { parts: [{ types: new Set(types) }] } }]]) } });
  assert.equal(creatureEnergy({ items: [item(['necrotic']), item(['slashing'])], system: {} }, 'dnd5e'), 'void');
});
test('unknown system', () => {
  assert.deepEqual(creatureModes({ name: 'X' }, 'zzz'), ['walk']);
  assert.equal(creatureEnergy({ name: 'X' }, 'zzz'), 'none');
  assert.deepEqual(creatureModes(null, null), ['walk']);
  assert.equal(creatureEnergy(null, null), 'none');
});
test('pf2e 8.7 speeds live in system.movement.speeds', () => {
  // Shape of a prepared PF2e 8.7.2 NPC: no system.attributes.speed, every type present, the unused ones at 0.
  const a = { name: 'Kraken', type: 'npc', items: [], system: { traits: { value: ['beast', 'aquatic'] }, movement: { speeds: {
    land: { type: 'land', value: 20, base: 20 }, fly: { type: 'fly', value: 60, base: 60 }, swim: { type: 'swim', value: 40, base: 40 },
    climb: { value: 0, base: 0 }, burrow: { value: 0, base: 0 } } } } };
  assert.deepEqual(sorted(creatureModes(a, 'pf2e')), ['fly', 'swim', 'walk']);
  assert.deepEqual(sorted(creatureModes(a, 'sf2e')), ['fly', 'swim', 'walk']);
});
test('planar travel is not a teleport', () => {
  const dragon = (name) => ({ name: 'Dragon', type: 'npc', items: [{ name }], system: { traits: { value: ['dragon'] }, movement: { speeds: { fly: { value: 140 } } } } });
  for (const name of ['Interplanar Teleport (At Will, Self Only)', 'Plane Shift', 'Planar Travel', 'Etherealness', 'Gate']) {
    const modes = creatureModes(dragon(name), 'pf2e');
    assert.ok(!modes.includes('teleport'), name);
    assert.ok(modes.includes('fly'), name);
  }
  assert.ok(creatureModes(dragon('Dimension Door'), 'pf2e').includes('teleport'));
  assert.ok(creatureModes(dragon('Teleport'), 'pf2e').includes('teleport'));
});
