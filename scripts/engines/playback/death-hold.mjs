// A creature at 0 HP that may not be dead yet. D&D 5e's Undead Fortitude: dropped to 0 HP by anything but a critical
// hit or radiant damage, it makes a Constitution save (DC 5 + the damage) and stands at 1 HP on a success. The kill
// (finisher, death, kill-cam, boss defeat, Finish Him!) waits here until that is settled, whoever rolls it: an
// automation module right away, or the GM by hand. Pure: main.mjs hands in the clock and how to read HP.

import { dndMessage } from "../../systems/dnd5e-message.mjs";

// (DAS · Core also flags the save it owes on the actor, but on an unlinked token that flag is never cleared: the roll says more.)
const hasTrait = (actor) => Array.from(actor?.items ?? []).some((i) => i?.system?.identifier === "undead-fortitude" || /^undead fortitude\b/i.test(String(i?.name ?? "").trim()));
// `damage`: the blow as the damage log keeps it (radiant is "vitality" there).
export function clingsOn(actor, systemId, damage = null) {
  return systemId === "dnd5e" && damage?.crit !== true && !(damage?.types ?? []).includes("vitality") && hasTrait(actor);
}

// What a chat message says of the save: "made", "failed", "unclear" (rolled, its DC not known), or null when it is no
// Constitution save. Without a DC, one under 5 + the HP it lost has failed for sure: the blow did at least that much.
export function readSave(message, hpLost = 0) {
  const roll = dndMessage(message).roll;
  if (roll?.type !== "save" || roll.ability !== "con") return null;
  const total = Number(message.rolls?.[0]?.total), target = Number(message.rolls?.[0]?.options?.target);
  if (!Number.isFinite(total)) return null;
  if (Number.isFinite(target) && target > 0) return total >= target ? "made" : "failed";
  return total < 5 + hpLost ? "failed" : "unclear";
}

export const HOLD = Object.freeze({
  step: 100,       // how often it looks
  limit: 10000,    // no save in this long: the table does not use the rule, it is dead
  settle: 700,     // after a failed save: another roll or a reroll may still stand it up
  made: 20000,     // after a save made (or not clear): time for the GM to write the 1 HP by hand
  mark: 2000,      // a Dead mark this long after the drop is the GM's word; sooner, a system or module marking every NPC at 0 HP
});
const markedDead = (actor) => Array.from(actor?.effects ?? []).filter((e) => !e.disabled && Array.from(e.statuses ?? []).includes("dead")).length;

export function createDeathHold({ now = Date.now, wait = (ms) => new Promise((r) => setTimeout(r, ms)), up }) {
  const holds = new Map();
  return {
    // Answers whether it died. A newer drop of the same creature takes over: the older one answers no.
    async settle(actor, { before = null } = {}) {
      const start = now(), own = { until: start + HOLD.limit, hpLost: Number(before?.value) || 0 };
      holds.set(actor.uuid, own);
      let marks = 0;
      try {
        for (;;) {
          await wait(HOLD.step);
          const t = now();
          if (up(actor) || holds.get(actor.uuid) !== own) return false;
          if (t - start < HOLD.mark) marks = markedDead(actor);
          else if (markedDead(actor) > marks) return true;
          if (t >= own.until) return true;
        }
      } finally { if (holds.get(actor.uuid) === own) holds.delete(actor.uuid); }
    },
    holding: (actor) => holds.get(actor?.uuid) ?? null,
    saved(actor, verdict) {
      const own = holds.get(actor?.uuid);
      if (own && verdict) own.until = now() + (verdict === "failed" ? HOLD.settle : HOLD.made);
    },
  };
}

// What a finisher's ending wrote on this GM's screen, for a creature back above 0 HP soon after it (a save rolled
// late, a quick heal): its own Defeated mark is taken off and the token it hid is shown. Nothing anyone else set.
export const ENDING_MEMORY_MS = 120000;
export function createEndings({ now = Date.now } = {}) {
  const kept = new Map();
  return {
    keep: (uuid, { doc, hidden, effect }) => { if (uuid && (hidden || effect)) kept.set(uuid, { doc, hidden, effect, at: now() }); },
    async revive(uuid) {
      const end = kept.get(uuid);
      if (!end) return;
      kept.delete(uuid);
      if (now() - end.at > ENDING_MEMORY_MS) return;
      if (end.effect) await end.effect.delete();
      if (end.hidden && end.doc.hidden) await end.doc.update({ hidden: false });
    },
  };
}
