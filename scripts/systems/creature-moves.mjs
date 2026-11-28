import { ENERGIES, killKind } from '../engines/showcase/boss-presence-model.mjs';
import { abilityRow, abilityElement } from './draw-steel.mjs';
import { featureElement } from './daggerheart.mjs';

// How a creature gets onto the scene and what it strikes with, read per game system for the boss entrance. Plain
// reads of the actor, never a throw: anything unreadable is just a walker with no energy.
const values = (v) => (v instanceof Map ? [...v.values()] : Array.isArray(v) ? v : v && typeof v === 'object' ? Object.values(v) : []);
const listOf = (v) => (v instanceof Set || Array.isArray(v) ? [...v] : v ? [v] : []).map((x) => String(x ?? '').toLowerCase());
const itemsOf = (actor) => { try { return Array.from(actor?.items ?? []).filter(Boolean); } catch { return []; } };
const plain = (html) => String(html ?? '').replace(/<[^>]*>|@\w+\[[^\]]*\]/g, ' ');

const TELEPORT = /teleport|dimension door|blink|misty step/i;
// Plane-hopping (a dragon's Interplanar Teleport) is how it leaves, not how it enters a fight: such a creature flies or walks in.
const PLANAR = /interplanar|plane shift|planar|etherealness|\bgate\b/i;
const DORMANT = /animated|statue|golem|mimic/i;
// Daggerheart has no movement fields: its features say it in words.
const WORDS = [['fly', /\b(?:fly|flies|flying|flight)\b/i], ['swim', /\b(?:swim|swims|swimming)\b/i], ['burrow', /\bburrow/i], ['climb', /\bclimb/i], ['teleport', TELEPORT]];

export function creatureModes(actor, systemId) {
  const modes = new Set(['walk']);
  try {
    const sys = actor?.system ?? {};
    const items = itemsOf(actor);
    let traits = [], type = '', swarm = false;
    if (systemId === 'pf2e' || systemId === 'sf2e') {
      traits = listOf(sys.traits?.value);
      // PF2e 8.x keeps every speed under system.movement.speeds (unused ones at 0); older PF2e and SF2e list otherSpeeds.
      const speeds = sys.movement?.speeds ?? {};
      for (const t of ['fly', 'swim', 'climb', 'burrow']) if (Number(speeds[t]?.value) > 0) modes.add(t);
      for (const s of values(sys.attributes?.speed?.otherSpeeds)) { const t = String(s?.type ?? '').toLowerCase(); if (['fly', 'swim', 'climb', 'burrow'].includes(t)) modes.add(t); }
    } else if (systemId === 'dnd5e') {
      const move = sys.attributes?.movement ?? {}, kind = sys.details?.type;
      type = String((typeof kind === 'string' ? kind : kind?.value) ?? '').toLowerCase();
      swarm = !!kind?.swarm;
      for (const t of ['fly', 'swim', 'climb', 'burrow']) if (Number(move[t]) > 0) modes.add(t);
      if (move.hover) modes.add('fly');
    } else if (systemId === 'draw-steel') {
      for (const t of listOf(sys.movement?.types)) if (['fly', 'swim', 'climb', 'burrow', 'teleport'].includes(t)) modes.add(t);
    } else if (systemId === 'daggerheart') {
      for (const item of items) { const text = `${item.name ?? ''} ${plain(item.system?.description)}`; for (const [m, re] of WORDS) if (re.test(text)) modes.add(m); }
    }
    if (items.some((i) => TELEPORT.test(i.name ?? '') && !PLANAR.test(i.name ?? ''))) modes.add('teleport');
    if (traits.includes('incorporeal') || items.some((i) => /incorporeal movement/i.test(i.name ?? ''))) modes.add('incorporeal');
    if (traits.includes('swarm') || swarm) modes.add('swarm');
    if (traits.includes('ooze') || traits.includes('amorphous')) modes.add('amorphous');
    if ((traits.includes('construct') || type === 'construct') && DORMANT.test(`${actor?.name ?? ''} ${traits.join(' ')}`)) modes.add('dormant');
  } catch { /* unreadable creature: a walker */ }
  return [...modes];
}

// The damage types of one item, raw as the system names them.
function damageTypes(item, systemId) {
  const sys = item?.system ?? {};
  if (systemId === 'pf2e' || systemId === 'sf2e') {
    return item.type === 'melee' ? values(sys.damageRolls).map((d) => d?.damageType).filter(Boolean) : [];
  }
  if (systemId === 'dnd5e') {
    const parts = values(sys.activities).flatMap((a) => values(a?.damage?.parts).flatMap((p) => [...(p?.types ?? [])]));
    return parts.length ? parts : [...(sys.damage?.base?.types ?? [])];
  }
  if (systemId === 'draw-steel') {
    const row = abilityRow(item);
    return row.damages ? [abilityElement(row)] : [];
  }
  if (systemId === 'daggerheart') {
    return [...values(sys.actions), sys.attack].filter((a) => a?.damage?.main).map((a) => featureElement([item.name, a.name, plain(sys.description)], listOf(a.damage.main.type)));
  }
  return [];
}

// The most common non-physical damage type over a creature's strikes; ties go to the first found.
export function creatureEnergy(actor, systemId) {
  try {
    const count = new Map();
    for (const item of itemsOf(actor)) for (const raw of damageTypes(item, systemId)) {
      const kind = killKind(raw);
      if (kind in ENERGIES && kind !== 'none') count.set(kind, (count.get(kind) ?? 0) + 1);
    }
    let best = 'none', top = 0;
    for (const [kind, n] of count) if (n > top) [best, top] = [kind, n];
    return best;
  } catch { return 'none'; }
}
