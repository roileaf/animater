// The real walls of a cage or a dividing wall. The acting GM's screen makes them when the trap lands and takes them away when it is
// put back; each one says whose it is (flags.animater.trapOf, the region's id), so what is on the scene can always be compared with
// what should be there.
import { cleanTrap, trapStateOf, makesWalls } from "../engines/traps/trap-model.mjs";
import { trapWalls, landsAt } from "../engines/traps/trap-walls.mjs";
import { trapPlace } from "./trap-place.mjs";

// These writes are not the GM's own, so they stay out of what Ctrl+Z takes back (made afresh for each: Foundry writes to them).
const quiet = () => ({ isUndo: true });
// How often it is looked whether the creature that set it off is seen to have arrived, and how long it is waited for.
const LOOK = 100, ARRIVES = 2000;

/**
 * wallData({ c, solid }, region) gives the document to make; arrived(region, tokenId) whether that creature is seen to stand in the
 * region; areasOf(region) its outline.
 */
export function createTrapWalls({ id, actingGM, tableOn, areasOf, pointInPolygon, wallData, arrived = () => true, later = (fn, ms) => setTimeout(fn, ms), cancel = (n) => clearTimeout(n) }) {
  const landing = new Map(), working = new Map();
  const keyOf = (region) => region.uuid ?? region.id, own = (region) => region?.flags?.[id] ?? {}, ofRegion = (scene, regionId) => [...(scene?.walls ?? [])].filter((w) => w.flags?.[id]?.trapOf === regionId);
  const sprung = (region) => { const trap = cleanTrap(own(region).trap), state = trapStateOf(own(region)); return trap && makesWalls(trap.kind) && tableOn() && (state.is === "sprung" || state.is === "spent") ? { trap, state } : null; };
  const levelsOf = (d) => JSON.stringify([...(d?.levels ?? [])].sort());
  const same = (region, wall, want) => (!wall.levels || levelsOf(wall) === levelsOf(region)) && JSON.stringify(Array.from(wall.c)) === JSON.stringify(want.c) && (wall.flags?.[id]?.solid === true) === want.solid;
  const wanted = (region) => {
    const at = region.parent, on = [...(at?.regions ?? [])].includes(region) && sprung(region); if (!on || landing.has(keyOf(region))) return [];
    const place = trapPlace(areasOf(region), pointInPolygon, region.shapes); return place ? trapWalls({ trap: on.trap, ...place, grid: Number(at.grid?.size) || 100 }) : [];
  };
  // One write at a time for each region: asked again meanwhile, it looks once more when it is done.
  const settle = (region) => {
    const key = keyOf(region), busy = working.get(key); if (busy) { busy.again = true; return busy.done; }
    const job = { again: false }; working.set(key, job);
    job.done = (async () => {
      try {
        do {
          job.again = false;
          const scene = region.parent, had = ofRegion(scene, region.id), want = wanted(region), gone = had.filter((w) => !want.some((q) => same(region, w, q))), missing = want.filter((q) => !had.some((w) => same(region, w, q)));
          if (gone.length) await scene.deleteEmbeddedDocuments("Wall", gone.map((w) => w.id), quiet());
          if (missing.length) await scene.createEmbeddedDocuments("Wall", missing.map((q) => wallData(q, region)), quiet());
        } while (job.again);
      } catch (error) { console.warn("Animater | a trap's walls", error); }
      finally { working.delete(key); }
    })();
    return job.done;
  };
  const forget = (region) => { const key = keyOf(region), was = landing.get(key); if (was) cancel(was.timer); landing.delete(key); };

  return {
    /** Makes the scene's walls match this region's trap. `off`: it has only now gone off, so they come when it is seen to land. */
    match(region, { off = false } = {}) {
      if (!region?.parent || !actingGM(region.parent)) return undefined;
      const on = sprung(region), key = keyOf(region), was = landing.get(key);
      if (!on) { forget(region); return ofRegion(region.parent, region.id).length || working.has(key) ? settle(region) : undefined; }
      if (was?.n === on.state.n) return undefined;
      if (!off) return settle(region);
      forget(region);
      const mine = { n: on.state.n, timer: null, waited: 0 }, land = () => { mine.timer = later(() => { if (landing.get(key) !== mine) return; landing.delete(key); void settle(region); }, (on.trap.wait + landsAt(on.trap) / on.trap.speed) * 1000); };
      const look = () => { if (!on.state.token || mine.waited >= ARRIVES || arrived(region, on.state.token)) { land(); return; } mine.waited += LOOK; mine.timer = later(look, LOOK); };
      landing.set(key, mine); look(); return undefined;
    },
    /** Every trap of a scene, and walls left behind by one that is gone. */
    matchAll(scene) {
      if (!scene || !actingGM(scene)) return;
      for (const region of scene.regions ?? []) { try { void this.match(region); } catch (error) { console.warn("Animater | a trap's walls", error); } }
      const here = new Set([...(scene.regions ?? [])].map((r) => r.id)), lost = [...(scene.walls ?? [])].filter((w) => w.flags?.[id]?.trapOf && !here.has(w.flags[id].trapOf));
      if (lost.length) void Promise.resolve(scene.deleteEmbeddedDocuments("Wall", lost.map((w) => w.id), quiet())).catch((error) => console.warn("Animater | a trap's walls", error));
    },
    /** The region is gone: so are its walls. */
    drop(region) { forget(region); if (region?.parent && actingGM(region.parent) && (ofRegion(region.parent, region.id).length || working.has(keyOf(region)))) return settle(region); return undefined; },
    arrived,
    up: (region) => ofRegion(region?.parent, region?.id).length > 0,
  };
}
