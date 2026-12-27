// Traps and hazards in Foundry: the acting GM's screen decides that a trap went off and saves it on the region; every screen plays
// it (engines/traps/traps.mjs) because the region changed. Only a GM sees where an unsprung one is.
import { cleanTrap, trapToSave, trapStateOf, nextState, setsOff, trapKind, trapEnds } from "../engines/traps/trap-model.mjs";
import { moveSince, walkedLegs, squaresEntered } from "../engines/regions/thin-ice.mjs";

// A step is saved before it is seen to be taken: each screen may wait this long for the creature to arrive (traps.mjs SEEN_WITHIN).
const ARRIVES = 2, MOVES_KEPT = 8;
// One that stops when empty: this long after the last creature left, and never before it has been going for a moment.
const LEAVES = 1, SEEN_FOR = 1.5;
const NOBODY = new Set(["hazard", "loot"]);

/** One trap's region measured: the box round it, and whether a point lies in it (its holes left out). */
export function trapPlace(areas, pointInPolygon) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const a of areas) for (let i = 0; i + 1 < a.length; i += 2) { x0 = Math.min(x0, a[i]); x1 = Math.max(x1, a[i]); y0 = Math.min(y0, a[i + 1]); y1 = Math.max(y1, a[i + 1]); }
  if (!(x1 > x0) || !(y1 > y0)) return null;
  return { areas, box: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, inside: (x, y) => areas.some((a) => pointInPolygon({ x, y }, a) && !(a.holes ?? []).some((h) => pointInPolygon({ x, y }, h))) };
}
/** Where darts and flame come from unless the GM says: just past the middle of the region's top edge. */
export const trapSource = (trap, box, grid) => trap.from ?? { x: box.x + box.w / 2, y: box.y - grid * 0.6 };

/**
 * tableOn() and screenOn() the two switches; scene() and regionsHere() what is on view; areasOf(region) its outline; marks { draw(list),
 * clear() } the GM's own marks; playRecipe(id, { tokenId, at, from, here }) (`here`: its scene is the one on view); saveTrap(region, trap); pause() the game for everyone; gmHere() whether a GM is there to set one off; pointer { view(), at(event) } for the ring.
 */
export function createTrapShell({ id, Hooks = globalThis.Hooks, engine, isGM, actingGM, tableOn, screenOn, scene, regionsHere, areasOf, pointInPolygon, marks, playRecipe = () => {}, saveTrap = () => {}, pause = () => {}, gmHere = () => true, pointer = null,
  later = (fn, ms) => setTimeout(fn, ms), cancel = (n) => clearTimeout(n), now = () => Date.now() }) {
  const walked = new Map(), resets = new Map(), empties = new Map(), visited = new Map(), began = new Map();
  let shown = null, dragging = null;
  const own = (doc) => doc?.flags?.[id] ?? {}, trapOf = (doc) => cleanTrap(own(doc).trap), stateOf = (doc) => trapStateOf(own(doc));
  const keyOf = (doc) => doc.uuid ?? doc.id;

  const refresh = () => {
    const at = scene(), list = [];
    for (const doc of at ? regionsHere() : []) {
      try { const trap = trapOf(doc); if (!trap) continue; const place = trapPlace(areasOf(doc), pointInPolygon); if (place) list.push({ id: doc.id, trap, state: stateOf(doc), ...place }); }
      catch { /* a broken region never takes the others with it */ }
    }
    engine.sync(screenOn() ? list : []);
    const grid = Number(at?.grid?.size) || 100;
    marks.draw(!isGM() || !tableOn() ? [] : list.map((t) => ({ id: t.id, areas: t.areas, armed: t.state.is === "armed", sprung: t.state.is === "sprung" && t.trap.when !== "always", name: trapKind(t.trap.kind).name,
      ring: shown?.id === t.id && trapKind(t.trap.kind).uses.includes("from") ? { ...(dragging?.id === t.id ? dragging.to : trapSource(t.trap, t.box, grid)), r: t.trap.mouth / 2 } : null })));
  };

  // A trap told to reset does so by itself: some seconds after it went off, and never before it has finished or been seen.
  const resetSoon = (doc) => {
    const key = keyOf(doc), old = resets.get(key); if (old) { cancel(old); resets.delete(key); }
    const trap = trapOf(doc), state = stateOf(doc);
    if (trap?.after !== "reset" || trap.when === "always" || state.is !== "sprung" || !actingGM(doc.parent)) return;
    const seconds = trap.wait + Math.max(trap.rest, trapEnds(trap)) + (state.token ? ARRIVES : 0);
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

  /** Set off, reset, disarm or arm a trap (a GM's only). True when that changed it. */
  function act(doc, action, tokenId = null) {
    const trap = trapOf(doc); if (!trap || !doc.parent || !isGM()) return false;
    const next = nextState(stateOf(doc), action, trap, tokenId); if (!next) return false;
    if (action === "setOff") began.set(keyOf(doc), { n: next.n, at: now() });
    // (The options are made afresh for each write: Foundry writes to them.)
    Promise.resolve(doc.parent.updateEmbeddedDocuments("Region", [{ _id: doc.id, [`flags.${id}.trapState`]: next }], { animater: { trap: true } })).catch((error) => console.warn("Animater | trap not saved", error));
    if (action === "setOff" && trap.pause) pause();
    if (action === "setOff" && trap.recipe) { const place = trapPlace(areasOf(doc), pointInPolygon); if (place) later(() => playRecipe(trap.recipe, { tokenId, at: { x: place.box.x + place.box.w / 2, y: place.box.y + place.box.h / 2 }, from: trapSource(trap, place.box, Number(doc.parent.grid?.size) || 100), here: doc.parent === scene() }), trap.wait * 1000); }
    return true;
  }

  // The traps of these a walk sets off: every square the creature stands on steps, so a big one does with any part of it.
  const setOffBy = (doc, traps, from, ways) => {
    const at = doc.parent, grid = Number(at.grid?.size) || 100, base = Number(at.levels?.get?.(doc.level)?.elevation?.base) || 0, squares = [];
    for (let i = 0; i < Math.max(1, Math.round(doc.width)); i++) for (let j = 0; j < Math.max(1, Math.round(doc.height)); j++) squares.push(...squaresEntered(walkedLegs(ways, { from, base, mid: (w) => ({ x: w.x + (i + 0.5) * grid, y: w.y + (j + 0.5) * grid }) }), grid));
    if (!squares.length) return [];
    const inside = (region) => (key) => { const [col, row] = key.split(",").map(Number); return region.testPoint({ x: (col + 0.5) * grid, y: (row + 0.5) * grid, elevation: base }); };
    return traps.filter((region) => { try { return setsOff({ trap: trapOf(region), state: stateOf(region), squares, inside: inside(region), creature: { hidden: doc.hidden, owned: doc.hasPlayerOwner } }); } catch { return false; /* one broken region never saves the others */ } });
  };

  const stepped = (doc, movement) => {
    const at = doc?.parent; if (!at || !tableOn() || !actingGM(at)) return;
    const traps = [...(at.regions ?? [])].filter((r) => own(r).trap && onLevel(r, doc)); if (!traps.length) return;
    // Foundry reports one move again and again as its path grows: only what is new of it is walked (thin-ice.mjs moveSince).
    const since = moveSince(movement, walked.get(doc.id));
    walked.delete(doc.id); walked.set(doc.id, { id: since.id, done: since.done, sig: since.sig }); while (walked.size > MOVES_KEPT) walked.delete(walked.keys().next().value);
    for (const region of setOffBy(doc, traps, since.from, since.ways)) { try { act(region, "setOff", doc.id); } catch { /* one broken region never saves the others */ } }
  };

  // A trap that pauses the game stops whoever sets it off. Foundry saves a walk before it is seen, so the walker's own screen cuts it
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
  const setsOut = (doc, movement) => {
    const at = doc?.parent; if (!at || cutting.has(doc.id) || !tableOn() || !gmHere() || ["undo", "paste"].includes(movement?.method)) return true;
    const traps = [...(at.regions ?? [])].filter((r) => own(r).trap?.pause && onLevel(r, doc)); if (!traps.length) return true;
    const cut = cutShort(doc, movement.origin, movement.passed?.waypoints ?? [], traps); if (!cut || (!cut.short && !movement.pending?.waypoints?.length)) return true;
    const { method, autoRotate, showRuler, constrainOptions, terrainOptions, measureOptions } = movement;
    const waypoints = cut.ways.filter((w, i) => i === cut.ways.length - 1 || !(w.intermediate && !w.explicit)).map(({ x, y, elevation, width, height, depth, shape, level, action, snapped, explicit }, i, list) => ({ x, y, elevation, width, height, depth, shape, level, action, snapped, explicit, checkpoint: i === list.length - 1 }));
    later(() => { cutting.add(doc.id); Promise.resolve(at.moveTokens({ [doc.id]: { waypoints, method, autoRotate, showRuler, constrainOptions, terrainOptions, measureOptions } })).catch((error) => console.warn("Animater | a walk onto a trap", error)).finally(() => cutting.delete(doc.id)); }, 0);
    return false;
  };

  // The "comes from" ring, dragged on the map while its panel is open.
  const ringAt = (doc) => { const place = trapPlace(areasOf(doc), pointInPolygon), trap = trapOf(doc); return place && trap && trapKind(trap.kind).uses.includes("from") ? trapSource(trap, place.box, Number(doc.parent?.grid?.size) || 100) : null; };
  const down = (e) => {
    if (e.button !== 0 || !shown || !isGM() || e.target !== pointer.view()) return;
    const at = pointer.at(e), ring = ringAt(shown); if (!ring || Math.hypot(at.x - ring.x, at.y - ring.y) > (Number(shown.parent?.grid?.size) || 100) * Math.max(0.4, trapOf(shown).mouth / 2)) return;
    e.preventDefault(); e.stopImmediatePropagation(); dragging = { id: shown.id, doc: shown, to: ring };
  };
  const move = (e) => { if (!dragging) return; e.preventDefault(); e.stopImmediatePropagation(); const at = pointer.at(e); dragging.to = { x: Math.round(at.x), y: Math.round(at.y) }; refresh(); };
  const up = (e) => { if (!dragging) return; e.stopImmediatePropagation(); const { doc, to } = dragging; dragging = null; const trap = trapOf(doc); if (trap) saveTrap(doc, trapToSave({ ...trap, from: to })); };

  return {
    act, refresh, trapOf, stateOf,
    /** The region whose panel is open (or null): its ring is shown. */
    showing(doc) { shown = doc ?? null; dragging = null; refresh(); },
    api(regionId, action) { const doc = [...(scene()?.regions ?? [])].find((r) => r.id === regionId); return !!doc && act(doc, action); },
    tick(seconds) { if (engine.busy) engine.tick(seconds); },
    install() {
      const all = () => { refresh(); for (const doc of scene()?.regions ?? []) if (own(doc).trap) resetSoon(doc); watchAll(scene()); };
      Hooks.on("canvasReady", () => { all(); });
      Hooks.on("canvasTearDown", () => { engine.clear(); marks.clear(); walked.clear(); shown = null; dragging = null; });
      Hooks.on("preMoveToken", (doc, movement) => { try { if (!setsOut(doc, movement)) return false; } catch { /* a token mid-change walks on */ } });
      Hooks.on("moveToken", (doc, movement) => { try { stepped(doc, movement); } catch { /* a token mid-change */ } watchAll(doc?.parent); });
      for (const hook of ["createToken", "updateToken", "deleteToken"]) Hooks.on(hook, (doc) => watchAll(doc?.parent));
      for (const hook of ["createRegion", "updateRegion", "deleteRegion"]) Hooks.on(hook, (doc) => {
        if (hook === "deleteRegion") { const t = resets.get(keyOf(doc)); if (t) cancel(t); resets.delete(keyOf(doc)); stay(keyOf(doc)); visited.delete(keyOf(doc)); began.delete(keyOf(doc)); } else if (own(doc).trap) { resetSoon(doc); try { watch(doc); } catch { /* a region mid-change */ } }
        if (doc?.parent === scene()) refresh();
      });
      Hooks.on("updateScene", (doc) => { if (doc === scene()) refresh(); });
      for (const hook of ["updateSetting", "clientSettingChanged"]) Hooks.on(hook, (first) => { if (String(first?.key ?? first ?? "").includes("trapsHazards")) refresh(); });
      if (pointer && globalThis.window?.addEventListener) { window.addEventListener("pointerdown", down, true); window.addEventListener("pointermove", move, true); window.addEventListener("pointerup", up, true); }
    },
  };
}

/** The GM's marks: a dashed outline round each trap, gold while it is armed, orange once it has gone off and grey when it is spent or disarmed, and the ring of the one being set up. */
export function createTrapMarks({ PIXI, root, grid }) {
  let g = null;
  const clear = () => { try { g?.destroy(); } catch { /* gone with the canvas */ } g = null; };
  const dashes = (pts, on, off, colour, width) => {
    g.lineStyle({ width, color: colour, alpha: 0.95 });
    let left = on, pen = true;
    for (let i = 0; i < pts.length; i += 2) {
      let x = pts[i], y = pts[i + 1]; const bx = pts[(i + 2) % pts.length], by = pts[(i + 3) % pts.length]; let far = Math.hypot(bx - x, by - y); if (!far) continue;
      const ux = (bx - x) / far, uy = (by - y) / far;
      while (far > 0) { const d = Math.min(left, far); if (pen) g.moveTo(x, y).lineTo(x + ux * d, y + uy * d); x += ux * d; y += uy * d; far -= d; left -= d; if (left <= 1e-6) { pen = !pen; left = pen ? on : off; } }
    }
  };
  return {
    clear,
    draw(list) {
      clear(); if (!list.length) return;
      g = new PIXI.Graphics(); g.eventMode = "none"; root().addChild(g); const s = grid();
      for (const t of list) {
        for (const a of t.areas) for (const p of [a, ...(a.holes ?? [])]) { dashes(p, s * 0.14, s * 0.09, 0x1a1408, s / 16); dashes(p, s * 0.14, s * 0.09, t.armed ? 0xe8c56a : t.sprung ? 0xd97a4a : 0x9aa0a6, s / 32); }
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
