// Whether two answers about the light on a creature (main.mjs flierLight) are the same light (pure): plain values, lists and
// objects compared through, anything else (a flicker read live) only by being the very same one.
//
// Foundry refreshes the lighting on every frame a creature with sight moves, though no light changed. Each creature's light
// was then worked out afresh and handed on as a new object, and a new object is how a shadow knows to be drawn again: one
// creature walking had every other one's shadows redrawn. The same light keeps the same object.
export function sameLight(a, b) {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || !a || !b) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (!sameLight(a[i], b[i])) return false; return true; }
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  for (const k of keys) if (!Object.hasOwn(b, k) || !sameLight(a[k], b[k])) return false;
  return true;
}
