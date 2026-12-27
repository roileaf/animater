// The water at the bottom of a pit: the module's own moving water (engines/motion/water-engine.mjs), still and sheltered, laid on
// the pit's floor. An engine apart from the map's, so nothing that lives on the map's water looks for it down there.

// What comes down the shaft: light from the side its walls are lit from, and a breath of air, the same on every scene (a scene's own
// darkness lies over it all).
const MOUTH = Object.freeze({ strength: 1, angle: 225, height: 45 }), AIR = 0.35, AIR_WAY = 0.6;

/**
 * engine: a water engine; quality(): how it is drawn now, or null where moving water is off (the pit's painted water shows then).
 * pool({ root, areas }) lays water there, `areas` in the scene's own measure, and gives what takes it away again.
 */
export function createPitWater({ engine, quality }) {
  const pools = new Map(); let count = 0, drawn = null;
  const sync = () => { drawn = quality() || null; engine.sync(drawn ? [...pools.values()] : [], { quality: drawn ?? "full" }); };
  return {
    pool({ root, areas }) {
      const id = `pit-${count++}`;
      // (Lit through the mouth, never frozen over; lamps glint on it a little.)
      pools.set(id, { id, root, areas, kind: "still", edge: 0, keeps: true, light: { day: 0.65, lamps: 0.6 } });
      sync();
      return () => { if (pools.delete(id)) sync(); };
    },
    tick(seconds, seen) {
      if (!pools.size) return;
      if ((quality() || null) !== drawn) sync();
      if (drawn) engine.tick(seconds, { ...seen, sky: () => MOUTH, wind: AIR, angle: AIR_WAY });
    },
  };
}
