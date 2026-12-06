// Who does the world work for a document: the one test every "only the active GM writes this" site goes through.
// A tour's practice documents are the tourer's alone: the touring screen does their work itself, and every other
// screen, the active GM's included, leaves another user's practice scene be. Everything else is the active GM's.
import { ID } from "../core/model.mjs";
import { PRACTICE_FLAG, PRACTICE_OWNER } from "./cutscene-practice-scene.mjs";
import { isTouring, isForeignPractice } from "./tour-session.mjs";

// A Scene, an embedded document, a canvas placeable (its .document), a scene id, or a uuid on a scene.
function docOf(doc) {
  if (typeof doc === "string") {
    const id = doc.startsWith("Scene.") ? doc.split(".")[1] : doc;
    return globalThis.game?.scenes?.get?.(id) ?? null;
  }
  return doc?.document && doc.document !== doc ? doc.document : doc;
}

// The practice flags of the document or the scene it sits in, or null.
const practiceOf = (d) => [d, d?.parent].map((x) => x?.flags?.[ID]).find((f) => f?.[PRACTICE_FLAG]) ?? null;

// noGM: what a site answers with no active GM at all (most leave the work undone then; a few do it anyway).
export function actingGM(doc, { noGM = false } = {}) {
  const d = docOf(doc);
  if (isForeignPractice(d)) return false;
  if (isTouring() && practiceOf(d)) return true;
  const gm = globalThis.game?.users?.activeGM;
  return gm ? gm.isSelf === true : noGM;
}

// The id of the user who acts for the document, for sites that compare ids; null with nobody.
export function actingGMId(doc) {
  const d = docOf(doc), game = globalThis.game;
  if (isForeignPractice(d)) return practiceOf(d)[PRACTICE_OWNER];
  if (isTouring() && practiceOf(d)) return game?.user?.id ?? null;
  return game?.users?.activeGM?.id ?? null;
}

// While a tour runs on this screen, the world-time and ticker loops leave every real scene be: what they would write
// there (the ground away, the sun's darkness, a fire round) is read through the tour's settings layer and clock. A
// practice scene is the tour's own. The loops run again on the next world-time tick after the tour and catch up.
export const tourSpares = (doc) => isTouring() && !practiceOf(docOf(doc));
