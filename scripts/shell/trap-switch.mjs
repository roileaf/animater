// The walls and doors a trap changes when it goes off (engines/traps/trap-switch.mjs). The acting GM's screen writes them as the trap
// lands. A slid wall and a moved door say on themselves which trap did it and what they were, so they can always be put back.
import { cleanTrap, trapStateOf } from "../engines/traps/trap-model.mjs";
import { doesNow, movedUpdate, movedBack } from "../engines/traps/trap-switch.mjs";

// Not the GM's own writes: they stay out of what Ctrl+Z takes back (made afresh for each: Foundry writes to them).
const quiet = () => ({ isUndo: true, animater: { trapSwitch: true } });
const LANDS = 0.35, LOOK = 100, ARRIVES = 2000; // seconds from going off to landing; how often, and for how long, the creature is looked for (ms)

/**
 * view(wall) the wall as the breaking rules read it; breakWall(region, wall, change, tokenId) breaks one; arrived(region, tokenId) whether
 * that creature is seen to stand there; clean(update) what Foundry's way of taking a flag away needs.
 */
export function createTrapSwitch({ id, actingGM, tableOn, view, breakWall, arrived = () => true, clean = (update) => update, later = (fn, ms) => setTimeout(fn, ms), cancel = (n) => clearTimeout(n) }) {
  const landing = new Map(), queues = new Map();
  const keyOf = (region) => region.uuid ?? region.id, own = (doc) => doc?.flags?.[id] ?? {};
  const wallOf = (scene, wallId) => scene?.walls?.get?.(wallId) ?? [...(scene?.walls ?? [])].find((w) => w.id === wallId);
  const sprung = (region) => { const trap = cleanTrap(own(region).trap), state = trapStateOf(own(region)); return trap && trap.when !== "always" && [...(region.parent?.regions ?? [])].includes(region) && tableOn() && (state.is === "sprung" || state.is === "spent") ? { trap, state } : null; };
  // Whether what was done to a wall still stands.
  const stands = (wall, region) => { const does = own(wall).trapMoved?.does; return !!sprung(region)?.trap.changes.some((c) => c.wall === wall.id && doesNow(view(wall), c.does) === does); };
  const write = async (scene, updates) => { const list = updates.filter(Boolean).map(clean); if (list.length) await scene.updateEmbeddedDocuments("Wall", list, quiet()); };
  // One piece of work at a time for each region, in the order asked for.
  const queue = (region, work) => {
    const key = keyOf(region), done = (queues.get(key) ?? Promise.resolve()).then(work).catch((error) => console.warn("Animater | the walls a trap changes", error)).finally(() => { if (queues.get(key) === done) queues.delete(key); });
    queues.set(key, done); return done;
  };
  const putBack = (region) => queue(region, () => write(region.parent, [...(region.parent.walls ?? [])].filter((w) => own(w).trapMoved?.by === region.id && !stands(w, region)).map((w) => movedBack(view(w)))));
  const happen = (region, n) => queue(region, async () => {
    const on = sprung(region); if (on?.state.n !== n) return;
    const scene = region.parent, list = on.trap.changes.map((c) => ({ ...c, doc: wallOf(scene, c.wall) })).filter((c) => c.doc).map((c) => ({ ...c, does: doesNow(view(c.doc), c.does) }));
    await write(scene, list.filter((c) => c.does !== "break").map((c) => movedUpdate(view(c.doc), c.does, region.id)));
    for (const c of list.filter((q) => q.does === "break")) { try { await breakWall(region, c.doc, c, on.state.token); } catch (error) { console.warn("Animater | a trap's wall did not break", error); } }
  });
  const forget = (region) => { const was = landing.get(keyOf(region)); if (was) cancel(was.timer); landing.delete(keyOf(region)); };

  return {
    /** Puts back what this region's trap no longer holds. `off`: it has only now gone off, so its walls change when it is seen to land. */
    match(region, { off = false } = {}) {
      if (!region?.parent || !actingGM(region.parent)) return undefined;
      const on = sprung(region), key = keyOf(region), was = landing.get(key);
      if (on && off && on.trap.changes.length && was?.n !== on.state.n) {
        forget(region); const mine = { n: on.state.n, timer: null, waited: 0 };
        const land = () => { mine.timer = later(() => { if (landing.get(key) !== mine) return; landing.delete(key); void happen(region, mine.n); }, (on.trap.wait + LANDS / on.trap.speed) * 1000); };
        const look = () => { if (!on.state.token || mine.waited >= ARRIVES || arrived(region, on.state.token)) { land(); return; } mine.waited += LOOK; mine.timer = later(look, LOOK); };
        landing.set(key, mine); look(); return undefined;
      }
      if (!on) forget(region);
      return queues.has(key) || [...(region.parent.walls ?? [])].some((w) => own(w).trapMoved?.by === region.id && !stands(w, region)) ? putBack(region) : undefined;
    },
    /** Every trap of a scene, and what one that is gone left open. */
    matchAll(scene) {
      if (!scene || !actingGM(scene)) return;
      const regions = [...(scene.regions ?? [])]; for (const region of regions) if (own(region).trap || [...(scene.walls ?? [])].some((w) => own(w).trapMoved?.by === region.id)) void this.match(region);
      const lost = new Set([...(scene.walls ?? [])].map((w) => own(w).trapMoved?.by).filter((by) => by && !regions.some((r) => r.id === by)));
      for (const by of lost) void putBack({ id: by, uuid: `${scene.id}.${by}`, parent: scene });
    },
    /** The region is gone: what it changed goes back. */
    drop(region) { forget(region); if (region?.parent && actingGM(region.parent)) return putBack(region); return undefined; },
  };
}
