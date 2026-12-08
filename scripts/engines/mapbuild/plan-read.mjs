// A hand-painted map read as a room plan (pure).
//
// The Plan view could only open on a map the builder made. A GM who painted their own walls with the Map painting
// brush had nothing to open: Roi asked for "Hand-painted maps". This reads the painted walls on a scene as the plan's
// rooms: every space the walls close off from the outside, on the scene's squares, is a room (an L-shaped one is two,
// joined by an open archway), rooms that share a wall are one building, and each building takes its house style from
// what its walls were painted with — their material, their years, the door and the window in them, the floor painted
// under it, the roof over it. What was brushed in its rooms comes along as their things.
//
// Only the walls that run along the squares' lines are read; a wall at a slant, a ring of rock, a space with a gap in
// its walls is not a room, and stays as it was painted. Nothing here talks to Foundry.

import { WALL_MATERIAL_IDS } from '../motion/wall-paint.mjs';
import { DECOR_KINDS } from '../motion/decor-paint.mjs';
import { cleanStyle, NO_ROOF } from './house-styles.mjs';
import { cleanPlan, styleForMaterial, sharedWalls, sidesOf, LEAST_ROOM } from './room-plan.mjs';

const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
const NEAR = 0.15;
const onLine = (v) => Math.abs(v - Math.round(v)) < NEAR;

/** Whether a scene point is inside a region's shape (pure): a rectangle, an ellipse or a polygon of flat x, y pairs. */
export function shapeHas(s, x, y) {
  if (!s || s.hole) return false;
  if (s.type === 'rectangle' || (s.width != null && s.height != null && !s.points)) return x >= s.x && x <= s.x + s.width && y >= s.y && y <= s.y + s.height;
  if (s.type === 'ellipse' || s.radiusX != null) { const dx = (x - s.x) / (s.radiusX || 1), dy = (y - s.y) / (s.radiusY || 1); return dx * dx + dy * dy <= 1; }
  const p = s.points ?? [];
  let hit = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if ((p[i + 1] > y) !== (p[j + 1] > y) && x < ((p[j] - p[i]) * (y - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) hit = !hit;
  return hit;
}

// A room's kind, guessed from what stands in it.
// (The most telling first: a hearth makes a home of a room with a bed and a bookshelf in it too.)
const KIND_BY = [['altar', 'shrine'], ['sarcophagus', 'crypt'], ['coffin', 'crypt'], ['anvil', 'smithy'], ['cage', 'prison'], ['throne', 'hall'], ['hearth', 'home'], ['bed', 'bedroom'], ['strawBed', 'bedroom'], ['strongbox', 'treasury'], ['bookshelf', 'library'], ['desk', 'tower'], ['counter', 'kitchen'], ['weaponRack', 'guardroom'], ['crate', 'storeroom'], ['barrel', 'storeroom']];
const guessKind = (items, roofed) => KIND_BY.find(([what]) => items.some((it) => it.what === what))?.[1] ?? (roofed ? 'home' : 'storeroom');

// A space cut into boxes, each a full rectangle of its squares: across first or down first, whichever gives fewer
// boxes that are all at least LEAST_ROOM a side. Null when neither does.
function boxesOf(cells) {
  const tries = [false, true].map((down) => {
    const left = new Set(cells), out = [];
    const has = (x, y) => left.has(`${x},${y}`);
    const sorted = [...cells].map((k) => k.split(',').map(Number)).sort((a, b) => (down ? a[0] - b[0] || a[1] - b[1] : a[1] - b[1] || a[0] - b[0]));
    for (const [x, y] of sorted) {
      if (!has(x, y)) continue;
      let w = 1, h = 1;
      if (down) { while (has(x, y + h)) h++; while (Array.from({ length: h }, (_, k) => has(x + w, y + k)).every(Boolean)) w++; }
      else { while (has(x + w, y)) w++; while (Array.from({ length: w }, (_, k) => has(x + k, y + h)).every(Boolean)) h++; }
      for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) left.delete(`${x + i},${y + j}`);
      out.push({ x, y, w, h });
    }
    return out;
  }).filter((boxes) => boxes.every((b) => b.w >= LEAST_ROOM && b.h >= LEAST_ROOM));
  return tries.sort((a, b) => a.length - b.length)[0] ?? null;
}

/**
 * A scene's painted walls read as a plan (pure). `walls` the scene's walls (`{ id, c, door, flags }`), `floors` its
 * floor regions (`{ floor, pattern, shapes }`), `roofs` its roofs, `decor` its decorations regions (`{ id, brushed }`).
 * Returns `{ plan, walls, roofs, decor, left }`: `walls` the ids of the walls now rooms, `roofs` the ids of the roofs now
 * a building's, `decor` `{ [regionId]: [indexes] }` of the brushed things now in rooms, `left` how many closed spaces
 * could not be made rooms (a shape no boxes fit, or too small).
 */
export function planFromWalls({ walls = [], floors = [], roofs = [], decor = [] } = {}, { ox = 0, oy = 0, grid = 100, cols = 30, rows = 20 } = {}) {
  const sq = (v, o) => (num(v) - o) / grid;
  // The edges of the squares the walls run along: `h:x,y` the top of square x,y, `v:x,y` its left side.
  const edges = new Map(), byWall = new Map();
  for (const w of walls) {
    const own = w?.flags?.animater;
    if (!own || own.fromPlan || !WALL_MATERIAL_IDS.includes(own.material) || !Array.isArray(w.c)) continue;
    const [x0, y0, x1, y1] = [sq(w.c[0], ox), sq(w.c[1], oy), sq(w.c[2], ox), sq(w.c[3], oy)];
    const vert = Math.abs(x0 - x1) < 0.01, flat = Math.abs(y0 - y1) < 0.01;
    if (!(vert || flat) || !onLine(vert ? x0 : y0)) continue;
    const at = Math.round(vert ? x0 : y0), a = Math.min(vert ? y0 : x0, vert ? y1 : x1), b = Math.max(vert ? y0 : x0, vert ? y1 : x1);
    const kind = num(w.door) > 0 ? 'door' : own.window ? 'window' : 'wall';
    const keys = [];
    for (let s = Math.floor(a + NEAR); s < Math.ceil(b - NEAR); s++) {
      // (A square's edge is walled when the wall covers most of it.)
      if (Math.min(b, s + 1) - Math.max(a, s) < 0.5) continue;
      const k = vert ? `v:${at},${s}` : `h:${s},${at}`, was = edges.get(k);
      if (!was || kind !== 'wall') edges.set(k, { kind, wall: w, along: (a + b) / 2 });
      keys.push(k);
    }
    byWall.set(w.id, keys);
  }
  const walled = (k) => edges.has(k);
  // The outside: every square reached from beyond the map's edge without crossing a wall.
  const key = (x, y) => `${x},${y}`, out = new Set(), steps = [[1, 0, (x, y) => `v:${x + 1},${y}`], [-1, 0, (x, y) => `v:${x},${y}`], [0, 1, (x, y) => `h:${x},${y + 1}`], [0, -1, (x, y) => `h:${x},${y}`]];
  const fill = (start, into, inside) => {
    const todo = [start];
    into.add(key(...start));
    while (todo.length) {
      const [x, y] = todo.pop();
      for (const [dx, dy, edge] of steps) {
        const nx = x + dx, ny = y + dy, k = key(nx, ny);
        if (into.has(k) || walled(edge(x, y)) || !inside(nx, ny)) continue;
        into.add(k); todo.push([nx, ny]);
      }
    }
  };
  const onMap = (x, y) => x >= -1 && y >= -1 && x <= cols && y <= rows;
  fill([-1, -1], out, onMap);
  // The closed spaces: what is left, each joined up through the edges with no wall on them.
  const spaces = [], seen = new Set(out);
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    if (seen.has(key(x, y))) continue;
    const cells = new Set();
    fill([x, y], cells, (cx, cy) => cx >= 0 && cy >= 0 && cx < cols && cy < rows && !out.has(key(cx, cy)));
    for (const c of cells) seen.add(c);
    spaces.push(cells);
  }
  let left = 0;
  const rooms = [], doors = {}, openings = [], groups = {}, wallIds = new Set(), roofIds = [], taken = {};
  for (const cells of spaces) {
    const boxes = cells.size >= LEAST_ROOM * LEAST_ROOM && cells.size < cols * rows * 0.6 ? boxesOf(cells) : null;
    if (!boxes) { left++; continue; }
    const first = rooms.length;
    for (const b of boxes) rooms.push({ id: `r${rooms.length + 1}`, kind: 'home', ...b, items: [], space: spaces.indexOf(cells) });
    // (The boxes of one space are open to each other: they were one room.)
    const plan = { rooms: rooms.slice(first), doors: {} };
    for (const s of sharedWalls(plan)) doors[s.key] = { kind: 'open', t: 0.5 };
  }
  // What each edge of a room's side is: walled, a door or a window, or nothing (open to a box of the same space).
  const edgeOf = (vert, at, s) => edges.get(vert ? `v:${at},${s}` : `h:${s},${at}`);
  const probe = { rooms, doors };
  for (const s of sharedWalls(probe)) {
    if (doors[s.key]) continue;
    const door = Array.from({ length: s.s1 - s.s0 }, (_, i) => s.s0 + i).find((i) => edgeOf(s.vert, s.at, i)?.kind === 'door');
    doors[s.key] = door != null ? { kind: 'door', t: (door + 0.5 - s.s0) / (s.s1 - s.s0) } : { kind: 'wall', t: 0.5 };
    for (let i = s.s0; i < s.s1; i++) { const e = edgeOf(s.vert, s.at, i); if (e) wallIds.add(e.wall.id); }
  }
  for (const r of rooms) for (const [side, [vert, at, s0, s1]] of Object.entries(sidesOf(r))) {
    for (let i = s0; i < s1; i++) {
      const e = edgeOf(vert, at, i);
      if (!e) continue;
      wallIds.add(e.wall.id);
      // (Outside: the square beyond this edge is no room's.)
      const bx = vert ? (side === 'w' ? at - 1 : at) : i, by = vert ? i : side === 'n' ? at - 1 : at;
      if (rooms.some((q) => bx >= q.x && bx < q.x + q.w && by >= q.y && by < q.y + q.h)) continue;
      // (A door two squares wide is one door: the opening is its middle.)
      if (e.kind !== 'wall' && !openings.some((o) => o.wall === e.wall.id)) {
        const own = e.wall.flags.animater;
        openings.push({ id: `o${openings.length + 1}`, room: r.id, side, wall: e.wall.id, t: Math.min(1, Math.max(0, (e.along - s0) / (s1 - s0))), kind: e.kind, ...(e.kind === 'door' ? (own.door ? { as: own.door } : {}) : own.window ? { as: own.window } : {}) });
      }
    }
  }
  // Every wall a room was read from, whole: a wall half along a room and half beyond it stays as painted.
  for (const [id, keys] of byWall) if (wallIds.has(id) && !keys.every((k) => rooms.some((r) => Object.entries(sidesOf(r)).some(([, [vert, at, s0, s1]]) => { const [t, p] = k.split(':'), [a, b] = p.split(',').map(Number); return (t === 'v') === vert && (vert ? a === at && b >= s0 && b < s1 : b === at && a >= s0 && a < s1); })))) wallIds.delete(id);
  // The brushed things in each room, by where they stand across it.
  for (const d of decor) for (const [i, t] of (d.brushed ?? []).entries()) {
    if (!DECOR_KINDS[t?.kind]) continue;
    const x = sq(t.x, ox), y = sq(t.y, oy), r = rooms.find((q) => x > q.x && x < q.x + q.w && y > q.y && y < q.y + q.h);
    if (!r) continue;
    (taken[d.id] ??= []).push(i);
    r.items.push({ id: `i${r.items.length + 1}`, what: t.kind, fx: (x - r.x) / r.w, fy: (y - r.y) / r.h, turn: num(t.turn), ...(num(t.size) > 0 ? { size: num(t.size) } : {}) });
  }
  // The buildings: rooms joined by the walls they share, each in the style its walls were painted in.
  const all = sharedWalls({ rooms, doors });
  let g = 0;
  for (const r of rooms) {
    if (r.group) continue;
    const gid = `gw${++g}`, cluster = [r];
    r.group = gid;
    for (let i = 0; i < cluster.length; i++) for (const s of all) {
      const o = s.a === cluster[i] ? s.b : s.b === cluster[i] ? s.a : null;
      if (o && !o.group) { o.group = gid; cluster.push(o); }
    }
    const theirs = walls.filter((w) => wallIds.has(w.id) && cluster.some((q) => { const [x0, y0, x1, y1] = [sq(w.c[0], ox), sq(w.c[1], oy), sq(w.c[2], ox), sq(w.c[3], oy)], mx = (x0 + x1) / 2, my = (y0 + y1) / 2; return mx >= q.x - 0.01 && mx <= q.x + q.w + 0.01 && my >= q.y - 0.01 && my <= q.y + q.h + 0.01; }));
    const count = {};
    for (const w of theirs) count[w.flags.animater.material] = (count[w.flags.animater.material] ?? 0) + 1;
    const material = Object.entries(count).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'timber', base = styleForMaterial(material);
    const door = theirs.find((w) => num(w.door) > 0)?.flags.animater.door, win = theirs.find((w) => w.flags.animater.window)?.flags.animater.window;
    const ages = theirs.map((w) => num(w.flags.animater.age, NaN)).filter(Number.isFinite);
    const x0 = Math.min(...cluster.map((q) => q.x)), y0 = Math.min(...cluster.map((q) => q.y)), x1 = Math.max(...cluster.map((q) => q.x + q.w)), y1 = Math.max(...cluster.map((q) => q.y + q.h));
    const big = cluster.reduce((a, q) => (q.w * q.h > a.w * a.h ? q : a)), cx = ox + (big.x + big.w / 2) * grid, cy = oy + (big.y + big.h / 2) * grid;
    // (The floor painted last lies on top: the building's own, not the ground under the whole map.)
    const fl = floors.findLast((f) => (f.shapes ?? []).some((s) => shapeHas(s, cx, cy)));
    // (A roof of the GM's over the whole building is the building's roof now; one over part of it stays theirs.)
    const roof = roofs.find((q) => q && !q.round && !String(q.id).startsWith('built-plan-') && Math.abs(sq(q.x, ox) - x0) < 0.5 && Math.abs(sq(q.y, oy) - y0) < 0.5 && Math.abs(num(q.w) / grid - (x1 - x0)) < 0.5 && Math.abs(num(q.h) / grid - (y1 - y0)) < 0.5);
    if (roof) roofIds.push(roof.id);
    groups[gid] = { style: cleanStyle({ ...base, walls: material, door: door ?? base.door, window: win ?? base.window, floor: fl ? `${fl.floor}:${fl.pattern ?? ''}` : base.floor, age: ages.length ? ages.reduce((a, b) => a + b, 0) / ages.length : base.age, roof: roof ? (roof.cover ? { cover: roof.cover, as: roof.kind } : roof.kind) : NO_ROOF }, base), roof: !!roof, ...(roof?.chimney ? { chimney: roof.chimney } : {}) };
    for (const q of cluster) q.kind = guessKind(q.items, !!roof);
  }
  for (const r of rooms) delete r.space;
  for (const o of openings) delete o.wall;
  return { plan: cleanPlan({ v: 2, ox, oy, grid, cols, rows, rooms, doors, openings, groups, next: rooms.length + 1, style: null, styleId: null }), walls: [...wallIds], roofs: roofIds, decor: taken, left };
}

/**
 * A hand-painted map of several storeys read as one plan (pure): `byStorey` `[{ storey, walls, floors, roofs, decor }]`,
 * each what one Level of the scene holds (0 the ground storey, 1 the one above it, -1 the one below). Each is read as
 * planFromWalls reads one; the rooms above and below are kept apart by their ids and say their storey, and a room upstairs
 * joins the building it stands over. The GM puts the stairs in. Returns what planFromWalls does, for all of them.
 */
export function planFromLevels(byStorey = [], dims = {}) {
  const read = byStorey.map((one) => ({ storey: one.storey === 1 || one.storey === -1 ? one.storey : 0, ...planFromWalls(one, dims) })).sort((a, b) => (a.storey === 0 ? -1 : b.storey === 0 ? 1 : 0));
  const base = read.find((r) => r.storey === 0) ?? { plan: cleanPlan({ ...dims, rooms: [] }), walls: [], roofs: [], decor: {}, left: 0 };
  const rooms = [...base.plan.rooms], doors = { ...base.plan.doors }, openings = [...base.plan.openings], groups = { ...base.plan.groups };
  const out = { walls: [...base.walls], roofs: [...base.roofs], decor: { ...base.decor }, left: base.left ?? 0 };
  for (const one of read) {
    if (one.storey === 0) continue;
    const tag = one.storey === 1 ? 'u' : 'c', id = (x) => `${tag}${x}`;
    for (const r of one.plan.rooms) {
      const under = rooms.find((g) => !g.storey && r.x >= g.x && r.x < g.x + g.w && r.y >= g.y && r.y < g.y + g.h);
      rooms.push({ ...r, id: id(r.id), storey: one.storey, ...(under?.group ? { group: under.group } : r.group ? { group: id(r.group) } : {}) });
    }
    for (const [k, d] of Object.entries(one.plan.doors)) doors[k.split('|').map(id).sort().join('|')] = d;
    for (const o of one.plan.openings) openings.push({ ...o, id: id(o.id), room: id(o.room) });
    for (const [k, g] of Object.entries(one.plan.groups)) if (rooms.some((r) => r.group === id(k))) groups[id(k)] = g;
    out.walls.push(...one.walls); out.roofs.push(...one.roofs); Object.assign(out.decor, one.decor); out.left += one.left ?? 0;
  }
  return { plan: cleanPlan({ ...base.plan, rooms, doors, openings, groups, next: rooms.length + 1 }), ...out };
}
