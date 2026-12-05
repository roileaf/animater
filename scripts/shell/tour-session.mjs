// Whether a welcome/"Show me" tour is running on this screen, and who owns it. Module state plus listeners; nothing
// here touches Foundry except reading the current user to judge other users' practice scenes.
import { ID } from "../core/model.mjs";
import { PRACTICE_FLAG, PRACTICE_OWNER } from "./cutscene-practice-scene.mjs";

export { PRACTICE_OWNER };

let owner = null;
const listeners = new Set();
const notify = () => { const touring = isTouring(); for (const fn of [...listeners]) fn(touring); };

export const isTouring = () => owner !== null;
export const tourOwner = () => owner;
export function beginTour(userId) { owner = userId; notify(); }
export function endTour() { owner = null; notify(); }
export function onTourChange(fn) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

// True when the document, or the scene it sits in, is a practice scene made by another user.
export function isForeignPractice(doc) {
  for (const d of [doc, doc?.parent]) {
    const f = d?.flags?.[ID];
    if (f?.[PRACTICE_FLAG]) return (f[PRACTICE_OWNER] ?? globalThis.game?.user?.id) !== globalThis.game?.user?.id;
  }
  return false;
}
