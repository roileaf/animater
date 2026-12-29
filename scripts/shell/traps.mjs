// Traps and hazards in Foundry: the acting GM's screen decides that a trap went off and saves it on the region; every screen plays
// it (engines/traps/traps.mjs) because the region changed. Only a GM sees where an unsprung one is.
import { cleanTrap, trapToSave, trapStateOf, nextState, setsOff, trapKind, trapEnds, MOST_SETS } from "../engines/traps/trap-model.mjs";
import { aboveOf } from "../engines/traps/trap-lie.mjs";
import { dividerEnds } from "../engines/traps/trap-walls.mjs";
import { MOST_POINTS, curveOf, midsOf, wayOf } from "../engines/traps/trap-way.mjs";
import { pickAt, pickable, holeOf, holed, doesFor, MOST } from "../engines/traps/trap-switch.mjs";
import { readWallNote } from "../engines/props/wall-break.mjs";
import { trapPlace } from "./trap-place.mjs";
import { moveSince, walkedLegs, squaresEntered } from "../engines/regions/thin-ice.mjs";

// A step is saved before it is seen to be taken: each screen may wait this long for the creature to arrive (traps.mjs SEEN_WITHIN).
const ARRIVES = 2, MOVES_KEPT = 8;
// Seconds from a trap going off to the others it sets off, once whoever stepped on it is seen there; how often that is looked for (ms).
const PASSES_ON = 0.35, LOOK = 100;
// One that stops when empty: this long after the last creature left, and never before it has been going for a moment.
const LEAVES = 1, SEEN_FOR = 1.5;
// How long the walker's own screen takes a cage it stepped into to have gone off, before the GM's says so (ms).
const SAYS_SO = 3000;
const NOBODY = new Set(["hazard", "loot"]);

export { trapPlace };
/** Where darts and flame come from. */
export const trapSource = (trap, box, grid) => trap.from ?? aboveOf(box, grid);

/**
 * tableOn() and screenOn() the two switches; scene() and regionsHere() what is on view; areasOf(region) its outline; marks { draw(list),
 * clear() } the GM's own marks; playRecipe(id, { tokenId, at, from, here }) (`here`: its scene is the one on view); saveTrap(region, trap); pause() the game for everyone; gmHere() whether a GM is there to set one off; walls the real ones of a cage or a dividing wall (trap-walls.mjs); switches the picked ones it changes (trap-switch.mjs); press the crushing ones that push creatures (trap-press.mjs); wallsHere() the walls of the scene on view as the breaking rules read them, levelHere() its level; arrived(region, tokenId) whether that creature is seen to stand there; picked() the picking of one is over; caught(region, trap, token) whom one with rolls has caught (trap-rolls.mjs), said on the acting GM's screen only; pointer { view(), at(event) } for what is dragged.
 */
export function createTrapShell({ id, Hooks = globalThis.Hooks, engine, isGM, actingGM, tableOn, screenOn, scene, regionsHere, areasOf, pointInPolygon, marks, playRecipe = () => {}, saveTrap = () => {}, pause = () => {}, gmHere = () => true, walls = null, switches = null, press = null, wallsHere = () => [], levelHere = () => undefined, arrived = () => true, picked = () => {}, caught: tellOf = () => {}, pointer = null,
  later = (fn, ms) => setTimeout(fn, ms), cancel = (n) => clearTimeout(n), now = () => Date.now() }) {
  const walked = new Map(), resets = new Map(), empties = new Map(), visited = new Map(), began = new Map();
  let shown = null, dragging = null, picking = null, lit = null;
  const own = (doc) => doc?.flags?.[id] ?? {}, trapOf = (doc) => cleanTrap(own(doc).trap), stateOf = (doc) => trapStateOf(own(doc));
  const keyOf = (doc) => doc.uuid ?? doc.id, placeOf = (doc) => trapPlace(areasOf(doc), pointInPolygon, doc.shapes);

  let listed = [];
  const refresh = () => {
    const at = scene(), list = [];
    for (const doc of at ? regionsHere() : []) {
      try { const trap = trapOf(doc); if (!trap) continue; const place = placeOf(doc); if (place) list.push({ id: doc.id, trap, state: stateOf(doc), ...place }); }
      catch { /* a broken region never takes the others with it */ }
    }
    engine.sync(screenOn() ? list : []); listed = list; refreshMarks();
  };
  // Only the GM's marks: the pointer moved.
  const refreshMarks = () => {
    const at = scene(), list = listed;
    const grid = Number(at?.grid?.size) || 100;
    marks.draw(!isGM() || !tableOn() ? [] : list.map((t) => ({ id: t.id, areas: t.areas, armed: t.state.is === "armed", sprung: t.state.is === "sprung" && t.trap.when !== "always", name: trapKind(t.trap.kind).name,
      ...marksOf(t, grid) })));
  };
  // What the GM drags of the trap whose panel is open: where darts come from, the two ends of a dividing wall, or the points a boulder rolls through.
  const gripsOf = (trap, box, grid) => { const uses = trapKind(trap.kind).uses; return uses.includes("from") ? [trapSource(trap, box, grid)] : uses.includes("ends") ? dividerEnds(trap, box, grid) : uses.includes("way") ? wayOf(trap, box, grid) : []; };
  const rolls = (trap) => trapKind(trap.kind).uses.includes("way"), moved = (grips) => (dragging ? grips.toSpliced(dragging.which, dragging.adds ? 0 : 1, dragging.to) : grips);
  const centre = (box) => ({ x: box.x + box.w / 2, y: box.y + box.h / 2 }), pickableTraps = (id) => listed.filter((q) => q.id !== id && q.trap.when !== "always");
  const marksOf = (t, grid) => {
    const grips = shown?.id === t.id ? gripsOf(t.trap, t.box, grid) : [], now = dragging?.id === t.id ? moved(grips) : grips, way = rolls(t.trap);
    if (shown?.id !== t.id) return { ring: null, ends: null, path: null, changes: null, pick: null, sets: null, pickTraps: null };
    const all = t.trap.changes.length || picking ? wallsHere() : [], middle = { x: t.box.x + t.box.w / 2, y: t.box.y + t.box.h / 2 };
    const changes = t.trap.changes.flatMap((c, i) => { const wall = all.find((w) => w.id === c.wall); if (!wall) return []; const gone = readWallNote(wall.flags?.[id]?.breakWall?.broken), gap = gone ? null : holeOf(wall, c, grid), [x1, y1, x2, y2] = gone?.gap ?? gap ?? wall.c; 
      // (A door's number stands beside it, on the trap's side: Foundry's own door button is on its middle.)
      const mid = { x: (x1 + x2) / 2, y: (y1 + y2) / 2 }, long = Math.hypot(x2 - x1, y2 - y1) || 1, side = wall.door ? 0.55 * grid * (((middle.x - mid.x) * -(y2 - y1) + (middle.y - mid.y) * (x2 - x1)) >= 0 ? 1 : -1) / long : 0;
      return [{ n: i + 1, c: wall.c, at: { x: mid.x - (y2 - y1) * side, y: mid.y + (x2 - x1) * side }, gap, lit: lit === c.wall, from: middle }]; });
    const hover = picking?.hover, pick = picking?.what === "wall" ? { walls: pickable(all, levelHere()).map((w) => w.c), hover: hover && { ...hover, gap: holeOf(hover.wall, { hole: "whole", ...t.trap.changes.find((c) => c.wall === hover.wall.id), does: "break", at: hover.at }, grid) } } : null;
    return { ring: now.length === 1 ? { ...now[0], r: t.trap.mouth / 2 } : null, ends: !way && now.length === 2 ? now : null, path: way ? { points: now, mids: dragging || now.length >= MOST_POINTS ? [] : midsOf(now), line: curveOf(now, grid / 8) } : null, changes, pick, ...setsMarks(t, middle) };
  };

  // The other traps it sets off, each with its letter, and while one is picked all that can be.
  const setsMarks = (t, from) => {
    const mark = (id, n, on) => { const other = listed.find((q) => q.id === id); return other ? [{ n, areas: other.areas, at: centre(other.box), from, lit: on }] : []; };
    return { sets: [...t.trap.sets.flatMap((id, i) => mark(id, String.fromCharCode(65 + i), lit === id)), ...(picking?.what === "trap" && picking.hover ? mark(picking.hover, null, true) : [])], pickTraps: picking?.what === "trap" ? pickableTraps(t.id).map((q) => q.areas) : null };
  };
  const trapUnder = (p) => pickableTraps(picking.doc.id).filter((q) => q.inside(p.x, p.y)).sort((a, b) => a.box.w * a.box.h - b.box.w * b.box.h)[0]?.id ?? null;

  // A trap told to reset does so by itself: some seconds after it went off, and never before it has finished or been seen.
  const resetSoon = (doc) => {
    const key = keyOf(doc), old = resets.get(key); if (old) { cancel(old); resets.delete(key); }
    const trap = trapOf(doc), state = stateOf(doc);
    if (trap?.after !== "reset" || trap.when === "always" || state.is !== "sprung" || !actingGM(doc.parent)) return;
    const seconds = trap.wait + Math.max(trap.rest, trapEnds(trap, trap.way ? { box: placeOf(doc)?.box ?? { x: 0, y: 0, w: 0, h: 0 }, grid: Number(doc.parent?.grid?.size) || 100 } : null)) + (state.token ? ARRIVES : 0);
    resets.set(key, later(() => { resets.delete(key); const now = stateOf(doc); if (now.is === "sprung" && now.n === state.n) act(doc, "reset"); }, seconds * 1000));
  };

  // ---- One that stops when nobody is in it. A creature is in it with any square it stands on; one hidden or in the air is not.
  const onLevel = (region, token) => !(region.levels?.size && token.level && !region.levels.has(token.level));
  // (Where it has gone, which its source says: while it glides there the document itself says where it is seen.)
  const isIn = (region, token) => {
    const { x, y, elevation } = token._source ?? token, at = region.parent, base = Number(at.levels?.get?.(token.level)?.elevation?.base) || 0, grid = Number(at.grid?.size) || 100;
    if (token.hidden || NOBODY.has(token.actor?.type) || !onLevel(region, token) || (Number(elevation) || 0) > base || token.movementAction === "fly") return false;
    for (let i = 0; i < Math.max(1, Math.round(token.width)); i++) for (let j = 0; j < Math.max(1, Math.round(token.height)); j++) if (region.testPoint({ x: x + (i + 0.5) * grid, y: y + (j + 0.5) * grid, elevation: base })) return true;
    return false;
  };
  const stay = (key) => { const t = empties.get(key); if (t !== undefined) cancel(t); empties.delete(key); };
  const watch = (doc) => {
    const key = keyOf(doc), trap = trapOf(doc), state = stateOf(doc), at = doc.parent;
    if (!trap || trap.empty || trap.after !== "stays" || trap.when === "always" || state.is !== "sprung" || !at || !tableOn() || !actingGM(at)) { stay(key); visited.delete(key); return; }
    const empty = () => ![...(at.tokens ?? [])].some((t) => isIn(doc, t));
    // (Set off with nobody in it, it goes on until somebody has been in and left.)
    if (!empty()) { visited.set(key, state.n); stay(key); return; }
    if ((!state.token && visited.get(key) !== state.n) || empties.has(key)) return;
    const seen = began.get(key), least = seen?.n === state.n ? seen.at / 1000 + trap.wait + (state.token ? ARRIVES : 0) + SEEN_FOR - now() / 1000 : 0;
    empties.set(key, later(() => { empties.delete(key); const s = stateOf(doc); if (s.is === "sprung" && s.n === state.n && empty()) act(doc, "reset"); }, Math.max(LEAVES, least) * 1000));
  };
  const watchAll = (at) => { for (const doc of at?.regions ?? []) if (own(doc).trap) { try { watch(doc); } catch { /* one broken region never stops the others */ } } };

  // For the rolls it asks for: whom it is seen to catch, and where nobody here sees it, whoever stands in it as it goes off.
  const sawCaught = (regionId, tokenId) => { const doc = regionsHere().find((r) => r.id === regionId), token = doc?.parent?.tokens?.get?.(tokenId); if (token && actingGM(doc.parent)) tellOf(doc, trapOf(doc), token); };
  const unseen = (doc) => {
    const trap = trapOf(doc), state = stateOf(doc), at = doc.parent; if (!trap?.rolls || trap.when === "always" || !["sprung", "spent"].includes(state.is) || (at === scene() && screenOn()) || !tableOn() || !actingGM(at)) return;
    later(() => { if (stateOf(doc).n === state.n) for (const token of [...(at.tokens ?? [])]) if (token.id === state.token || isIn(doc, token)) tellOf(doc, trap, token); }, (trap.wait + (state.token ? ARRIVES : 0)) * 1000);
  };

  // The other traps this one sets off, once it has itself gone off and whoever stepped on it is seen there. `through`: the traps this
  // came by, which are not set off again, so a ring of them goes round once.
  const passOn = (doc, trap, n, tokenId, through) => {
    const next = trap.sets.filter((id) => !through.has(id)); if (!next.length) return;
    let waited = 0;
    const others = () => { const state = stateOf(doc); if (state.n !== n || !["sprung", "spent"].includes(state.is) || !tableOn()) return;
      for (const other of [...(doc.parent.regions ?? [])].filter((r) => next.includes(r.id))) { try { if (trapOf(other)?.when !== "always") act(other, "setOff", null, through); } catch { /* one broken region never saves the others */ } } };
    const look = () => { if (tokenId && waited < ARRIVES * 1000 && !arrived(doc, tokenId)) { waited += LOOK; later(look, LOOK); return; } later(others, (trap.wait + PASSES_ON / trap.speed) * 1000); };
    look();
  };

  /** Set off, reset, disarm or arm a trap (a GM's only). True when that changed it. */
  function act(doc, action, tokenId = null, through = []) {
    const trap = trapOf(doc); if (!trap || !doc.parent || !isGM()) return false;
    const next = nextState(stateOf(doc), action, trap, tokenId); if (!next) return false;
    if (action === "setOff") began.set(keyOf(doc), { n: next.n, at: now() });
    // (The options are made afresh for each write: Foundry writes to them.)
    Promise.resolve(doc.parent.updateEmbeddedDocuments("Region", [{ _id: doc.id, [`flags.${id}.trapState`]: next }], { animater: { trap: true } })).then(() => { if (action === "setOff") passOn(doc, trap, next.n, tokenId, new Set([...through, doc.id])); }).catch((error) => console.warn("Animater | trap not saved", error));
    if (action === "setOff" && trap.pause) pause();
    if (action === "setOff" && trap.recipe) { const place = placeOf(doc); if (place) later(() => playRecipe(trap.recipe, { tokenId, at: { x: place.box.x + place.box.w / 2, y: place.box.y + place.box.h / 2 }, from: trapSource(trap, place.box, Number(doc.parent.grid?.size) || 100), here: doc.parent === scene() }), trap.wait * 1000); }
    return true;
  }

  const caged = (region) => own(region).trap?.kind === "cage";
  // The traps of these a walk sets off: every square the creature stands on steps, so a big one does with any part of it.
  // A cage does only once the middle of it is well inside: its bars would come down across the creature otherwise. And only when it
  // comes in from outside: whoever is let out walks free.
  const floorOf = (doc) => ({ grid: Number(doc.parent.grid?.size) || 100, base: Number(doc.parent.levels?.get?.(doc.level)?.elevation?.base) || 0 });
  const has = (region, col, row, { grid, base }) => region.testPoint({ x: (col + 0.5) * grid, y: (row + 0.5) * grid, elevation: base });
  const walker = (doc, from, ways) => { const { grid, base } = floorOf(doc); return (dx, dy) => squaresEntered(walkedLegs(ways, { from, base, mid: (w) => ({ x: w.x + dx, y: w.y + dy }) }), grid); };
  const middleOf = (doc) => { const { grid } = floorOf(doc); return [(Number(doc.width) || 1) * grid / 2, (Number(doc.height) || 1) * grid / 2]; };
  const wellIn = (doc, region) => { const floor = floorOf(doc), beside = (size) => (Number.isInteger(size / 2) ? [0, -1] : [0]); return (key) => { const [col, row] = key.split(",").map(Number); return beside(doc.width).every((i) => beside(doc.height).every((j) => has(region, col + i, row + j, floor))); }; };
  const startsIn = (doc, region, from) => { const { grid } = floorOf(doc), [dx, dy] = middleOf(doc); return !!from && wellIn(doc, region)(`${Math.floor((from.x + dx) / grid)},${Math.floor((from.y + dy) / grid)}`); };
  const setOffBy = (doc, traps, from, ways) => {
    const floor = floorOf(doc), { grid } = floor, squares = [], walk = walker(doc, from, ways);
    for (let i = 0; i < Math.max(1, Math.round(doc.width)); i++) for (let j = 0; j < Math.max(1, Math.round(doc.height)); j++) squares.push(...walk((i + 0.5) * grid, (j + 0.5) * grid));
    if (!squares.length) return [];
    const middle = traps.some(caged) ? walk(...middleOf(doc)) : [], inside = (region) => (caged(region) ? wellIn(doc, region) : (key) => { const [col, row] = key.split(",").map(Number); return has(region, col, row, floor); });
    return traps.filter((region) => { try { return !(caged(region) && startsIn(doc, region, from)) && setsOff({ trap: trapOf(region), state: stateOf(region), squares: caged(region) ? middle : squares, inside: inside(region), creature: { hidden: doc.hidden, owned: doc.hasPlayerOwner } }); } catch { return false; /* one broken region never saves the others */ } });
  };

  const stepped = (doc, movement) => {
    const at = doc?.parent; if (!at || !tableOn() || !actingGM(at)) return;
    const traps = [...(at.regions ?? [])].filter((r) => own(r).trap && onLevel(r, doc)); if (!traps.length) return;
    // Foundry reports one move again and again as its path grows: only what is new of it is walked (thin-ice.mjs moveSince).
    const since = moveSince(movement, walked.get(doc.id));
    walked.delete(doc.id); walked.set(doc.id, { id: since.id, done: since.done, sig: since.sig }); while (walked.size > MOVES_KEPT) walked.delete(walked.keys().next().value);
    for (const region of setOffBy(doc, traps, since.from, since.ways)) { try { act(region, "setOff", doc.id); } catch { /* one broken region never saves the others */ } }
  };

  // A trap that pauses the game stops whoever sets it off, and so does a cage: whoever walked on would be seen to pass its bars. Foundry saves a walk before it is seen, so the walker's own screen cuts it
  // short first: the walk is refused, and sent again to end on the square that sets the trap off.
  const cutting = new Set();
  const cutShort = (doc, from, ways, traps) => {
    const goesOff = (list) => setOffBy(doc, traps, from, list).length > 0;
    if (!goesOff(ways)) return null;
    const last = ways.findIndex((_, i) => goesOff(ways.slice(0, i + 1))), before = ways.slice(0, last), a = before.at(-1) ?? from, b = ways[last], grid = Number(doc.parent.grid?.size) || 100;
    // (Without squares between, one leg may run right across the trap: it is walked a square at a time.)
    const parts = Math.ceil(Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y)) / grid);
    for (let k = 1; k < parts; k++) { const way = { ...b, x: Math.round(a.x + (b.x - a.x) * k / parts), y: Math.round(a.y + (b.y - a.y) * k / parts), snapped: false }; if (goesOff([...before, way])) return { ways: [...before, way], short: true }; }
    return { ways: [...before, b], short: last < ways.length - 1 };
  };
  // Until a cage's walls are on the map it holds by refusing the step out: whoever kept walking would be gone before it landed. The
  // walker's own screen knows it went off before the GM's says so (`caught`).
  const caught = new Map();
  const holds = (doc, region, movement) => {
    if (!walls || walls.up(region) || movement.constrainOptions?.ignoreWalls) return false;
    const { is } = stateOf(region), mine = caught.get(doc.id), just = is === "armed" && mine?.key === keyOf(region) && now() - mine.at < SAYS_SO;
    if (!just && is !== "sprung" && is !== "spent") return false;
    const inside = wellIn(doc, region); return startsIn(doc, region, movement.origin) && walker(doc, movement.origin, movement.passed?.waypoints ?? [])(...middleOf(doc)).some((key) => !inside(key));
  };
  const setsOut = (doc, movement) => {
    const at = doc?.parent; if (!at || cutting.has(doc.id) || !tableOn() || !gmHere() || ["undo", "paste"].includes(movement?.method)) return true;
    const traps = [...(at.regions ?? [])].filter((r) => (own(r).trap?.pause || caged(r)) && onLevel(r, doc)); if (!traps.length) return true;
    if (traps.some((r) => caged(r) && holds(doc, r, movement))) return false;
    const cut = cutShort(doc, movement.origin, movement.passed?.waypoints ?? [], traps), into = cut && setOffBy(doc, traps.filter(caged), movement.origin, cut.ways)[0]; if (into) caught.set(doc.id, { key: keyOf(into), at: now() });
    if (!cut || (!cut.short && !movement.pending?.waypoints?.length)) return true;
    const { method, autoRotate, showRuler, constrainOptions, terrainOptions, measureOptions } = movement;
    const waypoints = cut.ways.filter((w, i) => i === cut.ways.length - 1 || !(w.intermediate && !w.explicit)).map(({ x, y, elevation, width, height, depth, shape, level, action, snapped, explicit }, i, list) => ({ x, y, elevation, width, height, depth, shape, level, action, snapped, explicit, checkpoint: i === list.length - 1 }));
    later(() => { cutting.add(doc.id); Promise.resolve(at.moveTokens({ [doc.id]: { waypoints, method, autoRotate, showRuler, constrainOptions, terrainOptions, measureOptions } })).catch((error) => console.warn("Animater | a walk onto a trap", error)).finally(() => cutting.delete(doc.id)); }, 0);
    return false;
  };

  // The "comes from" ring, the ends of a wall and the points of a boulder's way, dragged on the map while the panel is open. All but the
  // ring keep to the squares and their middles, unless Shift is held. A bend is pulled out from halfway between two points, and a point
  // dropped on another is taken out.
  const gridOf = (doc) => Number(doc.parent?.grid?.size) || 100, gripsAt = (doc) => { const place = placeOf(doc), trap = trapOf(doc); return place && trap ? gripsOf(trap, place.box, gridOf(doc)) : []; };
  const stopPicking = () => { if (!picking) return; picking = null; refresh(); picked(); };
  const pickNext = (doc, what) => { const was = picking?.what; stopPicking(); if (was === what) return; picking = { doc, what, hover: null }; refresh(); picked(); };
  const choose = (e) => {
    if (e.target !== pointer.view()) return;
    e.preventDefault(); e.stopImmediatePropagation(); if (e.button !== 0) { stopPicking(); return; }
    const doc = picking.doc, trap = trapOf(doc);
    if (picking.what === "trap") {
      const id = trap && trapUnder(pointer.at(e)); if (!id) return; picking = null;
      if (!trap.sets.includes(id) && trap.sets.length < MOST_SETS) saveTrap(doc, trapToSave({ ...trap, sets: [...trap.sets, id] }));
      refresh(); picked(); return;
    }
    const hit = trap && pickAt(pointer.at(e), wallsHere(), gridOf(doc), levelHere()); if (!hit) return;
    const { wall, at } = hit, had = trap.changes.some((c) => c.wall === wall.id); picking = null;
    if (had || trap.changes.length < MOST) saveTrap(doc, trapToSave({ ...trap, changes: had ? trap.changes.map((c) => (c.wall === wall.id ? { ...c, at } : c)) : [...trap.changes, { wall: wall.id, does: doesFor(wall)[0][0], at, ...(holed(wall) ? { hole: "whole" } : {}) }] }));
    refresh(); picked();
  };
  const key = (e) => { if (e.key === "Escape" && picking) { e.preventDefault(); e.stopImmediatePropagation(); stopPicking(); } };
  const down = (e) => {
    if (picking) { choose(e); return; }
    if (e.button !== 0 || !shown || !isGM() || e.target !== pointer.view()) return;
    const at = pointer.at(e), grips = gripsAt(shown), far = (p) => Math.hypot(at.x - p.x, at.y - p.y); if (!grips.length) return;
    const trap = trapOf(shown), near = (list) => list.reduce((best, p, i) => (far(p) < far(list[best]) ? i : best), 0), reach = gridOf(shown) * (grips.length > 1 ? 0.3 : Math.max(0.4, trap.mouth / 2));
    let which = near(grips), adds = false;
    if (far(grips[which]) > reach) { const mids = rolls(trap) && grips.length < MOST_POINTS ? midsOf(grips) : []; if (!mids.length || far(mids[which = near(mids)]) > reach) return; which++; adds = true; }
    e.preventDefault(); e.stopImmediatePropagation(); dragging = { id: shown.id, doc: shown, which, adds, ends: grips.length > 1, to: adds ? at : grips[which] };
  };
  const move = (e) => { if (picking) { const hover = e.target !== pointer.view() ? null : picking.what === "trap" ? trapUnder(pointer.at(e)) : pickAt(pointer.at(e), wallsHere(), gridOf(picking.doc), levelHere()); if (hover || picking.hover) { picking.hover = hover; refreshMarks(); } return; } if (!dragging) return; e.preventDefault(); e.stopImmediatePropagation(); const at = pointer.at(e), step = dragging.ends && !e.shiftKey ? gridOf(dragging.doc) / 2 : 1; dragging.to = { x: Math.round(at.x / step) * step, y: Math.round(at.y / step) * step }; dragging.moved = true; if (rolls(trapOf(dragging.doc) ?? {})) refreshMarks(); else refresh(); };
  const up = (e) => { if (!dragging) return; e.stopImmediatePropagation(); const { doc, to, which, ends, moved: went } = dragging, trap = trapOf(doc), box = placeOf(doc)?.box, both = ends ? moved(gripsAt(doc)) : null; dragging = null;
    if (!trap || !box || !went) { refresh(); return; }
    if (!both) { saveTrap(doc, trapToSave({ ...trap, from: to })); return; }
    const apart = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) >= gridOf(doc) / 4, own = (list) => list.map((p) => ({ x: p.x - box.x, y: p.y - box.y }));
    if (rolls(trap)) { const way = both.some((p, i) => i !== which && !apart(p, to)) ? both.toSpliced(which, 1) : both; if (way.length > 1) saveTrap(doc, trapToSave({ ...trap, way: own(way) })); else refresh(); return; }
    // (A wall without a length is none.)
    if (both.length === 2 && apart(...both)) saveTrap(doc, trapToSave({ ...trap, ends: own(both) })); else refresh();
  };

  return {
    act, refresh, trapOf, stateOf, sawCaught,
    /** The region whose panel is open (or null): what can be dragged of it, and the walls it changes, are shown. */
    showing(doc) { if (picking && picking.doc !== doc) picking = null; shown = doc ?? null; dragging = null; lit = null; refresh(); },
    /** The next wall clicked on the map is one this region's trap changes. Asked again, it is called off. */
    pickWall(doc) { pickNext(doc, "wall"); },
    get picking() { return picking?.what === "wall"; },
    /** The next other trap clicked on the map is one this region's sets off, the same way. */
    pickTrap(doc) { pickNext(doc, "trap"); },
    get pickingTrap() { return picking?.what === "trap"; },
    /** One of the picked walls or traps stands out (or none). */
    light(which) { if (lit === which) return; lit = which; refreshMarks(); },
    api(regionId, action) { const doc = [...(scene()?.regions ?? [])].find((r) => r.id === regionId); return !!doc && act(doc, action); },
    tick(seconds) { if (engine.busy) engine.tick(seconds); },
    install() {
      const all = () => { refresh(); for (const doc of scene()?.regions ?? []) if (own(doc).trap) resetSoon(doc); watchAll(scene()); walls?.matchAll(scene()); switches?.matchAll(scene()); };
      Hooks.on("canvasReady", () => { all(); });
      Hooks.on("canvasTearDown", () => { engine.clear(); marks.clear(); walked.clear(); caught.clear(); shown = null; dragging = null; picking = null; lit = null; });
      Hooks.on("preMoveToken", (doc, movement) => { try { if (!setsOut(doc, movement)) return false; } catch { /* a token mid-change walks on */ } });
      Hooks.on("moveToken", (doc, movement) => { try { stepped(doc, movement); } catch { /* a token mid-change */ } watchAll(doc?.parent); });
      for (const hook of ["createToken", "updateToken", "deleteToken"]) Hooks.on(hook, (doc) => watchAll(doc?.parent));
      for (const hook of ["createRegion", "updateRegion", "deleteRegion"]) Hooks.on(hook, (doc, change) => {
        for (const [who, c] of caught) if (c.key === keyOf(doc)) caught.delete(who);
        // (It has only now gone off: its walls come when it is seen to land.)
        const off = hook === "updateRegion" && (`flags.${id}.trapState` in (change ?? {}) || !!change?.flags?.[id]?.trapState);
        for (const real of [walls, switches, press]) { if (hook === "deleteRegion") real?.drop(doc); else real?.match(doc, { off, isIn }); }
        if (hook === "deleteRegion") { const t = resets.get(keyOf(doc)); if (t) cancel(t); resets.delete(keyOf(doc)); stay(keyOf(doc)); visited.delete(keyOf(doc)); began.delete(keyOf(doc)); } else if (own(doc).trap) { resetSoon(doc); try { if (off) unseen(doc); watch(doc); } catch { /* a region mid-change */ } }
        if (doc?.parent === scene()) refresh();
      });
      Hooks.on("updateScene", (doc) => { if (doc === scene()) refresh(); });
      for (const hook of ["updateSetting", "clientSettingChanged"]) Hooks.on(hook, (first) => { if (String(first?.key ?? first ?? "").includes("trapsHazards")) { refresh(); walls?.matchAll(scene()); switches?.matchAll(scene()); } });
      for (const hook of ["createWall", "updateWall", "deleteWall"]) Hooks.on(hook, (doc) => { if (doc?.parent === scene() && shown && trapOf(shown)?.changes.length) refreshMarks(); });
      if (pointer && globalThis.window?.addEventListener) { window.addEventListener("pointerdown", down, true); window.addEventListener("pointermove", move, true); window.addEventListener("pointerup", up, true); window.addEventListener("keydown", key, true); }
    },
  };
}

/** The GM's marks: a dashed outline round each trap, gold while it is armed, orange once it has gone off and grey when it is spent or disarmed, and what can be dragged of the one being set up: a ring, a wall's two ends, or the way a boulder rolls. */
export function createTrapMarks({ PIXI, root, grid }) {
  let g = null;
  const clear = () => { try { g?.destroy({ children: true }); } catch { /* gone with the canvas */ } g = null; };
  const dashes = (pts, on, off, colour, width, closed = true) => {
    g.lineStyle({ width, color: colour, alpha: 0.95 });
    let left = on, pen = true;
    for (let i = 0; i < pts.length - (closed ? 0 : 2); i += 2) {
      let x = pts[i], y = pts[i + 1]; const bx = pts[(i + 2) % pts.length], by = pts[(i + 3) % pts.length]; let far = Math.hypot(bx - x, by - y); if (!far) continue;
      const ux = (bx - x) / far, uy = (by - y) / far;
      while (far > 0) { const d = Math.min(left, far); if (pen) g.moveTo(x, y).lineTo(x + ux * d, y + uy * d); x += ux * d; y += uy * d; far -= d; left -= d; if (left <= 1e-6) { pen = !pen; left = pen ? on : off; } }
    }
  };
  const badge = (m) => { const s = grid(); if (!m.n) return; g.lineStyle(0).beginFill(0x17181c).drawCircle(m.at.x, m.at.y, s * 0.21).endFill().beginFill(0xe8c56a).drawCircle(m.at.x, m.at.y, s * 0.17).endFill(); const n = new PIXI.Text(String(m.n), { fontFamily: "Signika", fontSize: 48, fontWeight: "700", fill: 0x17181c }); n.anchor.set(0.5); n.scale.set(s * 0.23 / 48); n.position.set(m.at.x, m.at.y); g.addChild(n); };
  return {
    clear,
    draw(list) {
      clear(); if (!list.length) return;
      g = new PIXI.Graphics(); g.eventMode = "none"; root().addChild(g); const s = grid();
      for (const t of list) {
        if (t.ends) { const [a, b] = t.ends; for (const [w, c, alpha] of [[s / 12, 0x1a1408, 0.7], [s / 28, 0xe8c56a, 1]]) { g.lineStyle({ width: w, color: c, alpha }).moveTo(a.x, a.y).lineTo(b.x, b.y); for (const p of t.ends) g.beginFill(c, alpha).drawCircle(p.x, p.y, s * 0.1 + w / 2).endFill(); } }
        // (An arrowhead part way along says which way it rolls.)
        if (t.path) { const { points, mids, line } = t.path, n = line.length - 1, a = line[Math.round(n * 0.3)], b = line[Math.min(n, Math.round(n * 0.3) + 2)], turn = Math.atan2(b[1] - a[1], b[0] - a[0]);
          for (const [w, c, alpha] of [[s / 12, 0x1a1408, 0.7], [s / 28, 0xe8c56a, 1]]) { g.lineStyle({ width: w, color: c, alpha }); line.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.moveTo(b[0] + Math.cos(turn + 2.5) * s * 0.2, b[1] + Math.sin(turn + 2.5) * s * 0.2).lineTo(b[0], b[1]).lineTo(b[0] + Math.cos(turn - 2.5) * s * 0.2, b[1] + Math.sin(turn - 2.5) * s * 0.2); g.lineStyle(0); points.forEach((p) => g.beginFill(c, alpha).drawCircle(p.x, p.y, s * 0.1 + w / 2).endFill()); mids.forEach((p) => g.beginFill(c, alpha).drawCircle(p.x, p.y, s * 0.045 + w / 2).endFill()); }
          g.beginFill(0x1a1408).drawCircle(points[0].x, points[0].y, s * 0.055).endFill(); }
        for (const a of t.areas) for (const p of [a, ...(a.holes ?? [])]) { dashes(p, s * 0.14, s * 0.09, 0x1a1408, s / 16); dashes(p, s * 0.14, s * 0.09, t.armed ? 0xe8c56a : t.sprung ? 0xd97a4a : 0x9aa0a6, s / 32); }
        // The walls it changes: each to the trap by a dashed line, with its number, and orange where it will break open.
        const line = (c, w, colour, alpha) => g.lineStyle({ width: w, color: colour, alpha }).moveTo(c[0], c[1]).lineTo(c[2], c[3]);
        for (const c of t.pick?.walls ?? []) line(c, s / 14, 0xe8c56a, 0.45);
        for (const m of [...(t.changes ?? []), ...(t.pick?.hover ? [{ c: t.pick.hover.wall.c, gap: t.pick.hover.gap, lit: true }] : [])]) {
          if (m.from) dashes([m.from.x, m.from.y, m.at.x, m.at.y], s * 0.1, s * 0.1, 0xe8c56a, s / 40, false);
          line(m.c, s / (m.lit ? 7 : 11), 0xe8c56a, m.lit ? 0.9 : 0.6); if (m.gap) line(m.gap, s / 4.5, 0xd97a4a, 0.75);
          badge(m); }
        // The traps it sets off, the same way with letters; all that can be are tinted while one is picked.
        const tint = (areas, colour, alpha) => { g.lineStyle(0); for (const a of areas) { g.beginFill(colour, alpha).drawPolygon(Array.from(a)); for (const h of a.holes ?? []) g.beginHole().drawPolygon(Array.from(h)).endHole(); g.endFill(); } };
        for (const areas of t.pickTraps ?? []) tint(areas, 0xe8c56a, 0.16);
        for (const m of t.sets ?? []) { if (m.lit) tint(m.areas, 0xe8c56a, 0.3); dashes([m.from.x, m.from.y, m.at.x, m.at.y], s * 0.1, s * 0.1, 0xe8c56a, s / 40, false); badge(m); }
        if (t.ring) { g.lineStyle({ width: s / 14, color: 0x1a1408, alpha: 0.7 }).drawCircle(t.ring.x, t.ring.y, s * t.ring.r); g.lineStyle({ width: s / 28, color: 0xe8c56a, alpha: 1 }).drawCircle(t.ring.x, t.ring.y, s * t.ring.r).beginFill(0xe8c56a).drawCircle(t.ring.x, t.ring.y, s * 0.05).endFill(); }
      }
    },
  };
}

// How a creature caught in a trap takes it. A reaction drawn on it for a few seconds is started again for as long as the trap has it;
// one of its body stays until it is let go.
const DRAWN = { burn: "burn", shock: "shock", chill: "frost" }, BODY = { choke: ["sway", 1.6], pin: ["struggle", 1.4], crush: ["tremble", 3], jolt: ["shove", 1] };
const FOR = { jolt: 1.4, crush: 1, pin: 4 }, AGAIN = 2.5;
export function createTrapTouch({ draw, body, drawnToken, later = (fn, ms) => setTimeout(fn, ms) }) {
  const held = new Map();
  let count = 0;
  const show = (touch, token) => draw(DRAWN[touch], [{ id: token.id, x: token.x, y: token.y }], { seconds: AGAIN + 0.4, seed: count++ });
  return {
    react(touch, token, on) {
      const key = `${touch}:${token.id}`, name = `trap:${key}`;
      if (DRAWN[touch]) { if (on) { held.set(key, { touch, token, left: AGAIN }); show(touch, token); } else held.delete(key); return; }
      const [pose, strength] = BODY[touch] ?? []; if (!pose) return;
      if (!on) { body()?.remove(name); return; }
      const drawn = drawnToken(token.id); if (!drawn) return;
      const n = (count++ * 2.4) % (Math.PI * 2); body()?.add(name, drawn, pose, { strength, ...(pose === "shove" ? { dir: { x: Math.cos(n), y: Math.sin(n) } } : {}) });
      if (FOR[touch]) later(() => body()?.remove(name, { immediate: touch === "jolt" }), FOR[touch] * 1000);
    },
    tick(seconds) { for (const h of held.values()) { h.left -= seconds; if (h.left <= 0) { h.left = AGAIN; show(h.touch, h.token); } } },
    get busy() { return held.size > 0; },
    clear() { held.clear(); },
  };
}

/** The GM's own picture or video for a trap, as a texture: a video is a copy of its own, silent and looping. Null and a word to the GM
 *  where it cannot be loaded. */
export async function trapArt(src, { load, cloneVideo, notify = () => {} }) {
  try {
    const texture = await load(src); if (!texture) throw new Error("no picture");
    const source = texture.baseTexture?.resource?.source;
    if (typeof source?.play !== "function") return texture;
    const copy = await cloneVideo(source), video = copy.baseTexture.resource.source;
    copy.trapOwn = true; video.loop = true; video.muted = true; Promise.resolve(video.play()).catch(() => {});
    return copy;
  } catch { notify(`Animater: the picture "${src}" for a trap could not be loaded.`); return null; }
}
