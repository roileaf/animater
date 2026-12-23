import test from 'node:test';
import assert from 'node:assert/strict';
import { damageFromMessage } from '../../scripts/engines/playback/damage-moments.mjs';
import { attackSpeaker } from '../../scripts/engines/sound/creature-voice.mjs';

// The shape dnd5e 6.1.2 writes (no flags.dnd5e at all).
const six = (type, extra = {}) => ({ type, flags: { core: {} }, speaker: { scene: 's', token: 'hero', actor: 'h' }, rolls: [{ total: 9, options: { type: 'slashing' } }],
  system: { item: { uuid: 'Actor.h.Item.w', name: 'Longsword', type: 'weapon' }, targets: [{ token: 'Scene.s.Token.z', actor: 'Scene.s.Token.z.Actor.o' }], ...extra } });

test("a dnd5e 6 damage roll names its weapon and its target, so that weapon's kill finisher is found", () => {
  const d = damageFromMessage(six('damage'), 'dnd5e');
  assert.equal(d.itemUuid, 'Actor.h.Item.w');
  assert.equal(d.itemName, 'Longsword');
  assert.equal(d.sourceTokenId, 'hero');
  assert.equal(d.attackKind, 'melee');
  assert.deepEqual([[...d.tokenIds], [...d.actorIds]], [['z'], ['o']]);
});

test('a dnd5e 6 attack roll is an attack, and other systems never read its shape', () => {
  assert.equal(attackSpeaker(six('attack'), 'dnd5e')?.tokenId, 'hero');
  assert.equal(attackSpeaker(six('damage'), 'dnd5e'), null);
  assert.equal(damageFromMessage(six('damage'), 'pf2e'), null);
});
