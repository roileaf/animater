// When a client loads which catalog data. Animations resolve on the roller's own screen, so a GM (who rolls for every
// creature) needs it all at once, while a player needs only what their own rolls use: the states every screen shows
// as lasting looks come at once, the rest one file at a time when the screen is idle, and the NPC actions only when
// the player rolls for something that is not a character. Pure.
const AT_ONCE = new Set(["states", "entries"]);
const ON_DEMAND = new Set(["npcActions"]);

export function catalogPlan(names, { gm = false } = {}) {
  if (gm) return { now: [...names], idle: [], onDemand: [] };
  return {
    now: names.filter((name) => AT_ONCE.has(name)),
    idle: names.filter((name) => !AT_ONCE.has(name) && !ON_DEMAND.has(name)),
    onDemand: names.filter((name) => ON_DEMAND.has(name)),
  };
}

// The data a player's own roll needs before it can find its animation.
export function catalogNamesFor(names, actor) {
  return names.filter((name) => !ON_DEMAND.has(name) || (Boolean(actor) && actor.type !== "character"));
}
