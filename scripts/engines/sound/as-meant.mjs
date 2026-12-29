// Foundry plays at full volume, whatever was asked for, what a listener stands exactly on, as a GM who hears everything (gmAlways) does.
// So for that GM the sound is put a pixel off, with no wall that could come between: a door breaks on the very line of its wall.
/** The options of playAtPosition that make a sound at `at` as loud as its volume says. */
export const asMeant = (at, { walls, gmAlways }, isGM = globalThis.game?.user?.isGM === true) => (gmAlways && isGM
  // (`walls` true here only keeps Foundry from muffling it; the source itself passes them all.)
  ? { walls: true, gmAlways, sourceData: { x: at.x + 1, walls: false } }
  : { walls, gmAlways });
