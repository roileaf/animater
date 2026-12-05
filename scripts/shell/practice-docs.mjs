// Throwaway documents a tour makes (an actor, an item, a combat, a journal, a macro) so it never touches the GM's own.
// Every one is flagged as practice with its owner and hidden from players; clearPracticeDocs removes one owner's.
import { ID } from "../core/model.mjs";
import { PRACTICE_FLAG, PRACTICE_OWNER } from "./cutscene-practice-scene.mjs";

export const PRACTICE_TYPES = Object.freeze(["Actor", "Item", "Combat", "JournalEntry", "Macro"]);
const COLLECTIONS = Object.freeze({ Actor: "actors", Item: "items", Combat: "combats", JournalEntry: "journal", Macro: "macros" });

const docClass = (type) => globalThis.foundry?.documents?.[type] ?? globalThis[type]?.implementation ?? globalThis[type];

export async function makePractice(type, data) {
  if (!PRACTICE_TYPES.includes(type)) throw new Error(`not a practice document type: ${type}`);
  const flags = { ...data?.flags, [ID]: { ...data?.flags?.[ID], [PRACTICE_FLAG]: true, [PRACTICE_OWNER]: globalThis.game.user.id } };
  return docClass(type).create({ ...data, flags, ownership: { default: 0 } });
}

// A document with no owner is an old leftover and counts as the current user's.
export async function clearPracticeDocs(owner = globalThis.game?.user?.id) {
  const me = globalThis.game?.user?.id;
  let count = 0;
  const removedMacros = new Set();
  for (const type of PRACTICE_TYPES) {
    const ids = (globalThis.game?.[COLLECTIONS[type]]?.contents ?? [])
      .filter((d) => d.flags?.[ID]?.[PRACTICE_FLAG] && (d.flags[ID][PRACTICE_OWNER] ?? me) === owner)
      .map((d) => d.id);
    if (!ids.length) continue;
    await docClass(type).deleteDocuments(ids);
    count += ids.length;
    if (type === "Macro") ids.forEach((id) => removedMacros.add(id));
  }
  // Free this user's hotbar slots that pointed at a removed macro (only this user's own record is written).
  const user = globalThis.game?.user;
  if (removedMacros.size && user?.hotbar) {
    const update = {};
    for (const [slot, id] of Object.entries(user.hotbar)) {
      if (!removedMacros.has(id)) continue;
      update[`hotbar.-=${slot}`] = null;
      delete user.hotbar[slot];
    }
    if (Object.keys(update).length) await user.update(update);
  }
  return count;
}
