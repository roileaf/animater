import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hazardLookFor, REVIEWED } from '../../../scripts/catalogs/pf2e/hazard-looks.mjs';
import { cleanTrap, trapDefaults } from '../../../scripts/engines/traps/trap-model.mjs';

const hazard = (name, traits = []) => ({ type: 'hazard', name, system: { traits: { value: traits } } });
const item = (type, name, traits = [], damage = [], actionType = undefined) => ({ type, name, system: { traits: { value: traits }, actionType: { value: actionType }, damageRolls: Object.fromEntries(damage.map((d, i) => [i, { damageType: d }])) } });
const look = (a, i) => hazardLookFor({ actor: a, item: i });
const kind = (a, i) => look(a, i)?.kind ?? null;

test("the item's own name decides first", () => {
  assert.equal(kind(hazard('Poisoned Dart Gallery', ['mechanical', 'trap']), item('melee', 'Poisoned Dart')), 'darts');
  assert.equal(kind(hazard('Hidden Pit', ['mechanical', 'trap']), item('action', 'Pitfall')), 'pit');
  assert.equal(kind(hazard('Scythe Blades', ['mechanical', 'trap']), item('action', 'Falling Scythes')), 'blade');
  assert.equal(kind(hazard('My Homemade Hall', ['mechanical', 'trap']), item('melee', 'Swinging Axe', [], ['slashing'])), 'blade', 'a name nobody reviewed');
});
test('then what it deals', () => {
  assert.equal(kind(hazard('Electric Latch Rune', ['magical', 'trap']), item('action', 'Electrocution', ['electricity'])), 'arcs');
  assert.equal(kind(hazard('Odd Statue', ['mechanical', 'trap']), item('action', 'Vent', ['fire'])), 'jet');
  assert.equal(kind(hazard('Odd Statue', ['magical', 'trap']), item('action', 'Vent', ['fire'])), 'rune');
});
test('then the hazard itself', () => {
  assert.equal(kind(hazard('Weeping Bride', ['haunt']), item('action', 'Embrace')), 'haunt');
  assert.equal(kind(hazard('Rolling Boulder', ['mechanical', 'trap']), item('action', 'Here It Comes')), 'rocks');
});
test('damage sets the colour, and what a rune bursts into', () => {
  assert.equal(look(hazard('Fireball Rune', ['fire', 'magical', 'trap']), item('action', 'Fireball', ['arcane', 'fire'])).energy, 'fire');
  const cold = look(hazard('Odd Glyph', ['magical', 'trap']), item('action', 'Burst', ['cold'])); assert.equal(cold.kind, 'rune'); assert.equal(cold.energy, 'cold'); assert.equal(cold.colour, 'blue');
  assert.equal(look(hazard('Odd Vent', ['mechanical', 'trap']), item('action', 'Cloud', ['poison'])).colour, 'green');
  assert.equal(look(hazard('Odd Mirror', ['haunt']), item('melee', 'Touch', [], ['void'])).colour, 'violet');
});
test('no match and no hazard are nothing', () => {
  assert.equal(kind(hazard('Odd Stone', ['mechanical']), item('action', 'In the Beginning')), null);
  assert.equal(look({ type: 'npc', name: 'x' }, item('melee', 'Dart')), null);
  assert.equal(look(hazard('Dart Hall'), item('spell', 'Dart')), null);
  assert.equal(look(null, null), null);
});
test('a poison or a disease is a little gas, whatever carries it; a note on the sheet is nothing', () => {
  for (const name of ['Dreadful Poison', 'Bog Fever']) { const l = look(hazard('Dart Hall', ['mechanical', 'trap']), item('action', name, ['poison'])); assert.deepEqual([l?.kind, l?.colour, l?.amount], ['gas', 'green', 1]); }
  assert.equal(kind(hazard('Rolling Boulder', ['mechanical', 'trap']), item('action', 'Heavy', [], [], 'passive')), null);
});
test('every reviewed look is a whole one, and the ones read by hand hold', () => {
  for (const [key, trap] of Object.entries(REVIEWED)) { assert.match(key, /^[^|]+\|[^|]+$/); if (trap) { const whole = cleanTrap(trap); assert.ok(whole, key); for (const [k, v] of Object.entries(trap)) assert.deepEqual(whole[k], v, `${key} ${k}`); } }
  assert.equal(kind(hazard('Hammer Of Forbiddance', ['magical', 'mechanical', 'trap']), item('melee', 'Hammer', [], ['bludgeoning'])), 'hammer');
  assert.equal(kind(hazard('Poisoned Lock', ['mechanical', 'trap']), item('action', 'Spring', ['attack'])), 'spikes');
  assert.equal(kind(hazard('Green Slime', ['environmental']), item('action', 'Dissolving Ambush')), 'gas');
});
test('a passive card counts by its name, or as an aura; otherwise it is a note', () => {
  assert.equal(kind(hazard('Dart Trap', ['mechanical', 'trap']), item('action', 'Graveroot', ['poison'], [], 'passive')), null);
  assert.equal(kind(hazard('Odd Growth', ['environmental']), item('action', 'Reek', ['aura', 'poison'], [], 'passive')), 'gas');
  assert.equal(kind(hazard('Odd Growth', ['environmental']), item('action', 'Drifting Spores', ['poison'], [], 'passive')), 'gas');
});
test('floods, jaws, fists, shrieks, swarms, quicksand and stopped time are known by name in any hazard', () => {
  const trap = hazard('My Homemade Hall', ['mechanical', 'trap']);
  for (const [name, want, form] of [['Flash Flood', 'flood'], ['Quicksand', 'quicksand'], ['Snapping Jaws', 'jaws', 'iron'], ['Iron Fist', 'hammer', 'fist'], ['Great Hammer', 'hammer', 'hammer'], ['Piercing Shriek', 'shriek'], ['Sound the Alarm', 'shriek'], ['Swarm of Wasps', 'swarm', 'insects'], ['Telekinetic Storm', 'swarm', 'things'], ['Time Stop', 'time']]) { const l = look(trap, item('action', name)); assert.equal(l?.kind, want, name); if (form) assert.equal(l.form, form, name); }
  assert.equal(look(hazard('Carnivorous Plant', ['environmental']), item('melee', 'Jaws', [], ['piercing'])).form, 'plant');
  for (const name of ['Second Time', 'Timed Release', 'Bitter End']) assert.equal(kind(trap, item('action', name)), null, name);
});
test('a door that slams is no hammer, a beast no iron trap, a ghostly fist no iron one, and a name of the whole hazard no swarm', () => {
  const trap = ['mechanical', 'trap'], haunt = ['haunt'];
  assert.equal(kind(hazard('Heavy Gate', trap), item('action', 'Slam Shut')), null);
  assert.equal(kind(hazard('Angry Hounds', ['animal', 'environmental']), item('melee', 'Jaws', [], ['piercing'])), null);
  assert.equal(kind(hazard('Old Betrayal', haunt), item('melee', 'Spectral Fist')), 'haunt'); assert.equal(kind(hazard('Hungry Dead', haunt), item('melee', 'Jaws')), 'haunt');
  assert.equal(kind(hazard('Swarm Turret', trap), item('action', 'Opening Salvo')), null); assert.equal(kind(hazard('Jaws of Doom', trap), item('action', 'Spit')), null);
  assert.equal(look(hazard('Angry Victims', haunt), item('action', 'Telekinetic Interference')).form, 'things');
});
test('water and nothing at the bottom of the pits that have them', () => {
  assert.equal(look(hazard('Drowning Pit', ['mechanical', 'trap']), item('action', 'Pitfall')).bottom, 'water');
  assert.equal(look(hazard('Bottomless Pit', ['magical', 'mechanical', 'trap']), item('action', 'Infinite Pitfall')).bottom, 'bare');
});

// Every strike and action of the system's own hazards (names, traits and damage types as the pack has them), with the look read and
// agreed for it: the look, then what differs from its own settings.
const PACK = [
  ["Armageddon Orb", "magical", "action", "Burn It All", "death divine fire", "", "reaction", "rune"],
  ["Banshee's Symphony", "magical", "action", "Scream", "", "", "reaction", "haunt white 3"],
  ["Bloodthirsty Urge", "haunt", "action", "Quietus", "death emotion fear illusion mental occult", "", "reaction", "haunt violet"],
  ["Bottomless Pit", "magical mechanical trap", "action", "Infinite Pitfall", "", "", "reaction", "pit bare"],
  ["Brown Mold", "environmental fungus", "action", "Emit Cold", "aura cold", "", "passive", "gas blue 1"],
  ["Brown Mold", "environmental fungus", "action", "Leech Warmth", "", "", "reaction", "gas blue"],
  ["Confounding Betrayal", "haunt", "action", "Unmask", "illusion occult", "", "reaction", "haunt"],
  ["Dance Of Death", "haunt", "action", "Prelude", "auditory incapacitation occult", "", "reaction", "haunt"],
  ["Drowning Pit", "mechanical trap", "action", "Pitfall", "", "", "reaction", "pit water"],
  ["Electric Latch Rune", "electricity magical trap", "action", "Electrocution", "arcane electricity", "", "reaction", "arcs"],
  ["Eternal Flame", "haunt", "action", "Searing Agony", "mental", "", "reaction", "haunt orange"],
  ["Fireball Rune", "fire magical trap", "action", "Fireball", "arcane fire", "", "reaction", "rune"],
  ["Flensing Blades", "haunt", "action", "Whirling Blades", "", "", "reaction", "blade"],
  ["Frozen Moment", "magical", "action", "Adrift in Time", "occult", "", "reaction", "time"],
  ["Ghostly Choir", "haunt", "action", "Profane Chant", "auditory emotion fear mental occult", "", "reaction", "haunt violet"],
  ["Grasp Of The Damned", "haunt", "action", "Mark for Damnation", "death divine", "", "reaction", "haunt violet"],
  ["Gravehall Trap", "magical", "action", "Lunging Dead", "divine fear incapacitation mental", "", "reaction", "haunt violet"],
  ["Green Slime", "environmental", "action", "Dissolving Ambush", "", "", "reaction", "gas 1"],
  ["Hallucination Powder Trap", "mechanical trap", "action", "Powder Burst", "mental poison", "", "reaction", "gas violet"],
  ["Hammer Of Forbiddance", "magical mechanical trap", "action", "Forbid Entry", "divine", "", "reaction", "hammer"],
  ["Hammer Of Forbiddance", "magical mechanical trap", "melee", "Hammer", "", "bludgeoning", "", "hammer"],
  ["Hampering Web", "environmental", "action", "Ensnare", "", "", "reaction", "net"],
  ["Hidden Pit", "mechanical trap", "action", "Pitfall", "", "", "reaction", "pit"],
  ["Insistent Privacy Fence", "electricity mechanical trap", "action", "Shock", "", "", "reaction", "arcs"],
  ["Jealous Abjurer", "haunt", "action", "Rend Magic", "arcane", "", "reaction", "haunt"],
  ["Lava Flume Tube", "mechanical trap", "action", "Flume Activation", "", "", "reaction", "jet"],
  ["Malevolent Mannequins", "clockwork haunt mechanical", "action", "Awaken", "", "", "reaction", "haunt violet"],
  ["Malevolent Mannequins", "clockwork haunt mechanical", "melee", "Clockwork Fist", "", "bludgeoning", "", "hammer bronze fist"],
  ["Perilous Flash Flood", "environmental", "action", "Burst Free", "", "", "reaction", "flood 3"],
  ["Perilous Flash Flood", "environmental", "action", "Filth Fever", "disease", "", "passive", "gas 1"],
  ["Pharaoh's Ward", "magical trap", "action", "Curse the Intruders", "curse divine", "", "reaction", "rune gold radiant"],
  ["Planar Rift", "magical trap", "action", "Into the Great Beyond", "occult teleportation", "", "reaction", "rune violet psychic"],
  ["Plummeting Doom", "haunt", "action", "Call of the Ground", "divine", "", "reaction", "haunt"],
  ["Poisoned Dart Gallery", "mechanical trap", "action", "Continuous Barrage", "", "", "free", "darts"],
  ["Poisoned Dart Gallery", "mechanical trap", "action", "Dart Volley", "", "", "reaction", "darts"],
  ["Poisoned Dart Gallery", "mechanical trap", "action", "Flesset Poison", "poison", "", "passive", "gas 1"],
  ["Poisoned Dart Gallery", "mechanical trap", "melee", "Poisoned Dart", "", "piercing", "", "darts"],
  ["Poisoned Lock", "mechanical trap", "action", "Cladis Poison", "poison", "", "passive", "gas 1"],
  ["Poisoned Lock", "mechanical trap", "action", "Spring", "attack", "", "reaction", "spikes 1"],
  ["Poisoned Lock", "mechanical trap", "melee", "Spine", "", "piercing", "", "spikes 1"],
  ["Poisonous Mold", "environmental fungus", "action", "Feed on Decay", "", "", "passive", "gas 1"],
  ["Poisonous Mold", "environmental fungus", "action", "Floating Spores", "aura poison", "", "passive", "gas"],
  ["Poisonous Mold", "environmental fungus", "action", "Spore Burst", "poison", "", "reaction", "gas"],
  ["Polymorph Trap", "magical trap", "action", "Cursed Metamorphosis", "primal", "", "reaction", "rune green acid"],
  ["Quicksand", "environmental", "action", "Submerge", "", "", "free", "quicksand"],
  ["Scythe Blades", "mechanical trap", "action", "Falling Scythes", "", "", "reaction", "blade"],
  ["Scythe Blades", "mechanical trap", "melee", "Scythe", "deadly-d12", "slashing", "", "blade"],
  ["Second Chance", "magical", "action", "In the Beginning", "divine", "", "reaction", "time gold"],
  ["Shrieker", "environmental fungus", "action", "Shriek", "", "", "reaction", "shriek"],
  ["Slamming Door", "mechanical trap", "action", "Slam Shut", "", "", "reaction", "rocks 1"],
  ["Snowfall", "environmental", "action", "Snowdrop", "", "", "reaction", "gas white 3"],
  ["Spear Launcher", "mechanical trap", "action", "Spear", "attack", "", "reaction", "darts 1"],
  ["Spear Launcher", "mechanical trap", "melee", "Spear", "", "piercing", "", "darts 1"],
  ["Spectral Reflection", "haunt", "action", "Sap Vitality", "", "", "passive", "haunt violet"],
  ["Spectral Reflection", "haunt", "action", "Special", "", "", "passive", "haunt violet 1"],
  ["Spectral Reflection", "haunt", "action", "Spectral Impale", "", "", "reaction", "haunt violet"],
  ["Spectral Reflection", "haunt", "melee", "Shadow Barbs", "", "void", "", "haunt violet"],
  ["Spinning Blade Pillar", "mechanical trap", "action", "Rising Pillar", "attack", "", "reaction", "blade"],
  ["Spinning Blade Pillar", "mechanical trap", "action", "Speed", "", "", "passive", "blade"],
  ["Spinning Blade Pillar", "mechanical trap", "melee", "Spinning Blade", "", "slashing", "", "blade"],
  ["Sportlebore", "animal environmental", "action", "Mimic Food", "", "", "reaction", "swarm insects"],
  ["Sportlebore", "animal environmental", "action", "Sportlebore Infestation", "disease", "", "passive", "swarm 1 insects"],
  ["Steam Vents", "mechanical trap steam", "action", "Steam Blast", "", "", "reaction", "jet white"],
  ["Summoning Rune", "magical trap", "action", "Summon Monster", "arcane summon", "", "reaction", "rune blue force"],
  ["Telekinetic Swarm Trap", "magical mechanical trap", "action", "Agitate", "arcane", "", "reaction", "swarm 3"],
  ["Telekinetic Swarm Trap", "magical mechanical trap", "melee", "Objects", "", "bludgeoning", "", "swarm"],
  ["Titanic Flytrap", "environmental", "action", "Devour", "", "", "passive", "jaws plant"],
  ["Titanic Flytrap", "environmental", "action", "Snap Shut", "", "", "reaction", "jaws plant"],
  ["Titanic Flytrap", "environmental", "action", "Titanic Flytrap Toxin", "contact poison", "", "passive", "gas 1"],
  ["Titanic Flytrap", "environmental", "melee", "Jaws", "", "", "", "jaws plant"],
  ["Treacherous Scree", "environmental", "action", "Rockslide", "", "", "reaction", "rocks"],
  ["Vorpal Executioner", "mechanical trap", "action", "Decapitation", "", "", "passive", "blade 1"],
  ["Vorpal Executioner", "mechanical trap", "action", "Total Decapitation", "", "", "reaction", "blade"],
  ["Vorpal Executioner", "mechanical trap", "melee", "Saw Blade", "deadly-d12 death", "slashing", "", "blade"],
  ["Web Lurker Deadfall", "mechanical", "action", "Deadfall", "", "", "reaction", "rocks"],
  ["Web Lurker Noose", "mechanical trap", "action", "Web Noose", "attack", "", "reaction", "net"],
  ["Web Lurker Noose", "mechanical trap", "melee", "Noose", "deadly-d10", "bludgeoning", "", "net"],
  ["Wheel Of Misery", "magical mechanical trap", "action", "Wheel Spin", "", "", "reaction", "rune blue force"],
  ["Yellow Mold", "environmental fungus", "action", "Spore Explosion", "", "", "reaction", "gas"],
  ["Yellow Mold", "environmental fungus", "action", "Yellow Mold Spores", "inhaled poison", "", "passive", "gas 1"],
];
test("the look of every strike and action in the system's hazards pack", () => {
  assert.equal(PACK.length, 80);
  const words = (s) => (s ? s.split(' ') : []);
  for (const [who, about, type, name, traits, damage, action, want] of PACK) {
    const l = look(hazard(who, words(about)), item(type, name, words(traits), words(damage), action || undefined)), base = l && trapDefaults(l.kind);
    assert.equal(l ? [l.kind, ...Object.keys(l).filter((k) => l[k] !== base[k]).map((k) => l[k])].join(' ') : '-', want, `${who}: ${name}`);
  }
});
