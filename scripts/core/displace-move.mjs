// Moving tokens without walking them there (pure): what Foundry's old `teleport: true` update option meant, written
// the way v13 and later want it. Foundry turned `teleport` into one waypoint with the "displace" action, warned on every
// update (deprecated in v13, gone in v15), and inferred the rest of that waypoint from the update and the token. This
// builds that same waypoint itself and hands it over as the update's `movement` option, so nothing changes but the
// warning.
//
// `updates` the token updates ({ _id, x?, y?, elevation?, ... }), `tokenOf(id)` the token document (its `_source`
// fills what an update leaves out). Returns the `movement` option: { [id]: { waypoints: [one displace waypoint] } } for
// each update that moves its token; an update that does not move it is left to Foundry as it is.
const MOVES = ['x', 'y', 'elevation', 'width', 'height', 'depth', 'shape', 'level'];

export function displaceMovement(updates = [], tokenOf = () => null) {
  const movement = {};
  for (const u of updates ?? []) {
    if (!u?._id || !MOVES.some((k) => k in u)) continue;
    const src = tokenOf(u._id)?._source ?? {};
    const at = Object.fromEntries(MOVES.map((k) => [k, u[k] ?? src[k]]));
    movement[u._id] = { waypoints: [{ ...at, action: 'displace', snapped: false, explicit: false, checkpoint: true }] };
  }
  return movement;
}
