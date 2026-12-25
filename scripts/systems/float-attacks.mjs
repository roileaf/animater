// Floating text for what an attack roll did to each target: a miss, or in Draw Steel (whose power rolls never miss)
// the tier. Only the roller's own screen knows this, so it is the one part of floating text that is sent to the others.
import { MISS } from "./outcome.mjs";

export const FLOAT_MESSAGE = "float-text";
const MOST = 20;

// PF2e and SF2e name the one target; the other systems list them.
const targetsOf = (event) => event?.targetUuids ?? (event?.targetUuid ? [event.targetUuid] : []);
export function attackFacts(event) {
  // private, quiet: a GM's private roll. skipped: a roll that stays hidden.
  if (!event || event.type !== "attack" || event.private || event.quiet || event.skipped) return [];
  if (event.systemId === "draw-steel") {
    return Object.entries(event.targetTiers ?? {}).filter(([, tier]) => [1, 2, 3].includes(tier)).slice(0, MOST).map(([tokenId, tier]) => ({ tokenId, kind: "tier", tier }));
  }
  // One outcome for the whole roll belongs to its one target; with several, nobody knows whose it is.
  const targets = targetsOf(event), only = targets.length === 1 ? String(targets[0]).split(".").at(-1) : null;
  const outcomes = event.targetOutcomes ?? (only ? { [only]: event.outcome } : {});
  return Object.entries(outcomes).filter(([, outcome]) => MISS.has(outcome)).slice(0, MOST).map(([tokenId]) => ({ tokenId, kind: "miss" }));
}

// Whether the system keeps an attack's result from the players (`get(key)`: its setting). D&D 5e hides them all, and
// does so unless told otherwise; PF2e and SF2e hide those against creatures no player owns.
export function resultsHidden(systemId, get, playerOwned) {
  try {
    if (systemId === "dnd5e") return get("attackRollVisibility") === "none";
    if (systemId === "pf2e" || systemId === "sf2e") return !playerOwned && get("metagame_showResults") === false;
  } catch { /* a version without the setting hides nothing */ }
  return false;
}

const sceneOf = (uuid) => String(uuid ?? "").match(/^Scene\.([^.]+)\./)?.[1] ?? null;
export function packAttack(event, userId) {
  const facts = attackFacts(event), sceneId = event?.sceneId ?? sceneOf(targetsOf(event)[0]);
  if (!facts.length || !event.id || !sceneId) return null;
  return { type: FLOAT_MESSAGE, id: String(event.id), userId, sceneId, facts, ...(Array.isArray(event.audience) ? { audience: event.audience } : {}) };
}

const known = (fact) => {
  if (typeof fact?.tokenId !== "string") return null;
  if (fact.kind === "miss") return { tokenId: fact.tokenId, kind: "miss" };
  return fact.kind === "tier" && [1, 2, 3].includes(fact.tier) ? { tokenId: fact.tokenId, kind: "tier", tier: fact.tier } : null;
};
const defaultSeen = new Set();
// Plays another screen's message. The sender is the one the server names, never the one the message claims.
export function receiveAttack(data, senderId, { sceneId, userId, play, seen = defaultSeen }) {
  if (data?.type !== FLOAT_MESSAGE || !senderId || data.userId !== senderId || typeof data.id !== "string") return false;
  if (data.sceneId !== sceneId || (Array.isArray(data.audience) && !data.audience.includes(userId))) return false;
  const key = `${senderId}|${data.id}`;
  if (seen.has(key)) return false;
  seen.add(key); if (seen.size > 100) seen.delete(seen.values().next().value);
  for (const fact of (Array.isArray(data.facts) ? data.facts : []).slice(0, MOST).map(known)) if (fact) play(fact);
  return true;
}
