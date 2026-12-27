// The water in the traps, at the bottom of a pit and in a flood: the module's own moving water (engines/motion/water-engine.mjs).
// An engine apart from the map's, so nothing that lives on the map's water looks for it here.

// What lights and stirs it: light from the side a pit's walls are lit from, and a breath of air, the same on every scene (a scene's
// own darkness lies over it all).
const LIGHT = Object.freeze({ strength: 1, angle: 225, height: 45 }), AIR = 0.35, AIR_WAY = 0.6;

/**
 * engine: a water engine; quality(): how it is drawn now, or null where moving water is off (a trap draws its own then); bed(rgb) a
 * picture of one colour.
 * pool({ root, areas, colour, from, reach, ...spec }) lays water there, all of it in the scene's own measure (`reach`, how far it
 * runs from `from`, in squares), and gives { remove(), shown() whether it is drawn, fill({ front, left }) how far from `from` it has
 * come, in squares, and how much of it is left once it drains }.
 */
export function createTrapWater({ engine, quality, bed = () => null, grid = () => 100 }) {
  const pools = new Map(); let count = 0, drawn = null;
  const sync = () => { drawn = quality() || null; engine.sync(drawn ? [...pools.values()] : [], { quality: drawn ?? "full" }); };
  return {
    pool({ colour = null, from = null, reach = 0, ...spec }) {
      const id = `trap-${count++}`, fill = from ? { mix: 0, fade: false, x: from.x, y: from.y, reach: reach * grid() } : undefined;
      // (Never frozen over; lamps glint on it a little.)
      pools.set(id, { id, kind: "still", edge: 0, keeps: true, light: { day: 0.65, lamps: 0.6 }, ...spec, ...(fill ? { fill } : {}), ...(colour ? { bed: { texture: bed(colour), key: `trap-${colour}`, edge: 0, colourOnly: true } } : {}) });
      sync();
      return {
        remove: () => { if (pools.delete(id)) sync(); }, shown: () => !!drawn && engine.drawn(id),
        // (The engine's front runs a third of five squares past its reach.)
        fill({ front, left }) { fill.fade = left < 1; fill.mix = left < 1 ? left : Math.max(0, front) / (reach + 0.35 * 5); },
      };
    },
    tick(seconds, seen) {
      if (!pools.size) return;
      if ((quality() || null) !== drawn) sync();
      if (drawn) engine.tick(seconds, { ...seen, sky: () => LIGHT, wind: AIR, angle: AIR_WAY });
    },
  };
}
