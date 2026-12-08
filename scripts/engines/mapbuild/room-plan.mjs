// The Plan view's plan: rooms on the grid, the doors and windows in their walls and what stands in each (pure).
//
// A built map used to come out painted from the start, so moving one room meant moving every wall by hand. The plan
// keeps the rooms instead: boxes on the grid, each something (a guardroom, a tavern, a home), each with its things set
// out in it by where they stand across the room, so they go along when the room is moved or grown. Rooms belong to a
// building, which has its own house style and its roof. The walls are not kept at all: they are wherever two rooms
// touch (a wall between them, a door in it, or an open archway) or where a room meets the outside, with the doors and
// windows the GM put in that side. A window is one of ours, which players open and shut (window-state.mjs). Painting
// the plan makes the ordinary documents the Map painting brush makes — painted walls with real doors and windows, a
// floor region a room, a decorations region, the roofs, FA's pieces as tiles — so a painted plan is an ordinary
// painted map. Roi: "Plan first, paint second", "im also talking about label of stuff in the room", "windows should
// use animater design because we have the opening states", and "we should support all maps types not just dungeon".
//
// Everything is in squares from the plan's corner (`ox, oy` in scene pixels, `grid` pixels a square). Nothing here
// talks to Foundry.

import { WALL_THICK, WALL_MATERIAL_IDS } from '../motion/wall-paint.mjs';
import { doorFor } from '../motion/door-paint.mjs';
import { windowFor } from '../motion/window-paint.mjs';
import { roofFor, formFor } from '../motion/roof-paint.mjs';
import { DECOR_KINDS } from '../motion/decor-paint.mjs';
import { floorColour } from '../regions/floor-detect.mjs';
import { ROOM_KINDS, furnishRoom } from './furnish.mjs';
import { cleanStyle, HOUSE_STYLES, NO_ROOF, PART_CHOICES } from './house-styles.mjs';
import { DECOR_FA, faFind, faVariant } from './fa-things.mjs';
import { BUILT_ROOF } from './map-plan.mjs';
import { faFire, fireLight, decorFires, withBreakable } from './fire-lights.mjs';

/** What a room can be in the Plan view: the furnishing kinds, and two that stand empty. */
export const PLAN_KINDS = Object.freeze({
  entrance: { label: 'Entrance', tint: '#d9cfb8' }, corridor: { label: 'Corridor', tint: '#e2ddd1' },
  guardroom: { label: 'Guardroom', tint: '#c9d6e8' }, prison: { label: 'Prison', tint: '#e3c4c0' }, shrine: { label: 'Shrine', tint: '#e8dcb0' },
  crypt: { label: 'Crypt', tint: '#cfc8d6' }, storeroom: { label: 'Storeroom', tint: '#d3dcc4' }, library: { label: 'Library', tint: '#cdc3e0' },
  hall: { label: 'Great hall', tint: '#e6d2bf' }, treasury: { label: 'Treasury', tint: '#ecdca0' }, lair: { label: 'Lair', tint: '#cbbfae' },
  kitchen: { label: 'Kitchen', tint: '#e9cfa8' }, bedroom: { label: 'Bedroom', tint: '#c8e0dc' }, home: { label: 'Home', tint: '#dcd4c0' },
  tavern: { label: 'Tavern', tint: '#e3c9a6' }, store: { label: 'Shop', tint: '#d8d0b4' }, smithy: { label: 'Smithy', tint: '#cbbcb2' },
  tower: { label: 'Study', tint: '#d0cbe0' }, barn: { label: 'Barn', tint: '#ddd0a8' }, stable: { label: 'Stable', tint: '#d6c9a2' },
});
export const PLAN_KIND_IDS = Object.freeze(Object.keys(PLAN_KINDS));
/** The door kinds a wall between two rooms takes in turn, a click each. */
export const DOOR_CYCLE = Object.freeze({ wall: 'door', door: 'open', open: 'wall' });
/** What a click on an opening in an outside wall makes of it: a window becomes a door, a door goes. */
export const OPENING_CYCLE = Object.freeze({ window: 'door', door: null });
/** The smallest room, in squares a side. */
export const LEAST_ROOM = 2;
const SIDES = ['n', 'e', 's', 'w'];

const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
const int = (v, d = 0) => Math.round(num(v, d));
const str = (v, n = 80) => (typeof v === 'string' ? v.slice(0, n) : '');
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** A thing in a room made sound (pure). `what` one of our decorations, `fa` an FA thing's name, `look` its variant. */
/** How high a pile goes. */
export const MOST_LIFT = 12;
export function cleanItem(raw = {}, i = 0) {
  const it = raw && typeof raw === 'object' ? raw : {};
  const out = { id: str(it.id, 24) || `i${i}`, fx: clamp(num(it.fx, 0.5), 0, 1), fy: clamp(num(it.fy, 0.5), 0, 1), turn: num(it.turn) };
  if (DECOR_KINDS[it.what]) out.what = it.what;
  if (str(it.fa)) out.fa = str(it.fa);
  if (it.look != null && typeof it.look === 'string') out.look = str(it.look, 40);
  if (str(it.label)) out.label = str(it.label, 40);
  if (num(it.size) > 0) out.size = clamp(num(it.size), 0.3, 8);
  // (How high in its pile it lies, 0 on the floor and left out; the group it is in, by an id of its room's.)
  if (int(it.lift) > 0) out.lift = Math.min(int(it.lift), MOST_LIFT);
  if (str(it.bunch, 16)) out.bunch = str(it.bunch, 16);
  return out.what || out.fa || out.label ? out : null;
}

/** The house style a place built of a wall material is nearest to (pure): ours, by its walls. */
export const styleForMaterial = (material) => HOUSE_STYLES.find((s) => s.walls === material) ?? (material === 'hewn' ? HOUSE_STYLES.find((s) => s.id === 'cave') : HOUSE_STYLES[0]);

/**
 * A plan made sound (pure): rooms that are boxes of at least LEAST_ROOM, ids unique, doors keyed by two rooms,
 * openings on a side of a room that is there, buildings with a sound style each. (A plan kept before buildings and
 * openings were — one way in, one style — reads as one building with a door.)
 */
// A room's own floor, apart from its building's (pure): `floor` one of the floors a style offers ("floor:pattern"),
// `floorImage` a picture of ground the GM owns laid over it (own-art.mjs). Neither: the building's floor.
const FLOOR_SET = new Set(PART_CHOICES.floor.map((c) => c.id));
const picture = (u) => (typeof u === 'string' && u.length <= 400 && !/^(javascript|data):/i.test(u.trim()) ? u.trim() : '');
function roomFloorOf(r) {
  const floor = FLOOR_SET.has(r?.floor) ? r.floor : '', image = picture(r?.floorImage);
  return { ...(floor ? { floor } : {}), ...(image ? { floorImage: image } : {}) };
}

/**
 * Storeys (Roi: "now do 1, upstairs and cellars"): a room stands on the ground (0, left out), upstairs (1) or in a
 * cellar (-1). Rooms upstairs or below stand over the ground storey's rooms, inside its walls; walls are only shared on
 * one storey. Stairs `{ id, x, y, to }` are a square that leads from the ground storey up (1) or down (-1), painted as
 * a region on both storeys with Foundry's own Change level behaviour. Each storey is one of the scene's Levels.
 */
export const STOREYS = Object.freeze([-1, 0, 1]);
export const STOREY_NAMES = Object.freeze({ '-1': 'Cellar', 0: 'Ground', 1: 'Upstairs' });
export const storeyOf = (r) => (r?.storey === 1 || r?.storey === -1 ? r.storey : 0);
/** Whether a plan has more than its ground storey (pure). */
export const tiered = (plan) => (plan?.rooms ?? []).some((r) => storeyOf(r) !== 0) || (plan?.stairs ?? []).length > 0;
/** The most stairs a plan keeps. */
export const MOST_STAIRS = 24;

export function cleanPlan(raw = {}) {
  const p = raw && typeof raw === 'object' ? raw : {};
  const seen = new Set();
  const legacy = num(p.v, 1) < 2 && p.style && typeof p.style === 'object';
  const rooms = (Array.isArray(p.rooms) ? p.rooms : []).map((r, i) => {
    const id = str(r?.id, 24) || `r${i + 1}`;
    if (seen.has(id)) return null;
    seen.add(id);
    const w = int(r?.w), h = int(r?.h);
    if (!(w >= LEAST_ROOM) || !(h >= LEAST_ROOM)) return null;
    const group = str(r.group, 24) || (legacy ? 'g0' : '');
    return { id, kind: PLAN_KINDS[r.kind] ? r.kind : 'storeroom', x: int(r.x), y: int(r.y), w, h, items: bunchesKept((Array.isArray(r.items) ? r.items : []).map(cleanItem).filter(Boolean)), ...(group ? { group } : {}), ...(str(r.label) ? { label: str(r.label, 40) } : {}), ...roomFloorOf(r), ...(storeyOf(r) ? { storey: storeyOf(r) } : {}) };
  }).filter(Boolean);
  const ids = new Set(rooms.map((r) => r.id));
  const doors = {};
  for (const [k, d] of Object.entries(p.doors && typeof p.doors === 'object' ? p.doors : {})) if (/^[\w-]+\|[\w-]+$/.test(k) && DOOR_CYCLE[d?.kind]) doors[k] = { kind: d.kind, t: clamp(num(d.t, 0.5), 0, 1) };
  const openings = [], taken = new Set();
  const opening = (o) => {
    if (!o || !ids.has(o.room) || !SIDES.includes(o.side) || !(o.kind in OPENING_CYCLE)) return;
    let id = str(o.id, 24) || `o${openings.length + 1}`;
    while (taken.has(id)) id = `${id}x`;
    taken.add(id);
    openings.push({ id, room: o.room, side: o.side, t: clamp(num(o.t, 0.5), 0, 1), kind: o.kind, ...(str(o.as, 40) ? { as: str(o.as, 40) } : {}) });
  };
  for (const o of Array.isArray(p.openings) ? p.openings : []) opening(o);
  if (p.wayIn) opening({ ...p.wayIn, id: 'way', kind: 'door' });
  const groups = {};
  for (const [k, g] of Object.entries(p.groups && typeof p.groups === 'object' ? p.groups : {})) {
    if (!/^[\w-]+$/.test(k) || !rooms.some((r) => r.group === k)) continue;
    groups[k] = { style: cleanStyle(g?.style ?? {}, styleForMaterial(g?.style?.walls)), roof: g?.roof !== false, ...(str(g?.chimney, 12) ? { chimney: str(g.chimney, 12) } : {}) };
  }
  if (legacy && rooms.some((r) => r.group === 'g0') && !groups.g0) groups.g0 = { style: cleanStyle(p.style, styleForMaterial(p.style.walls)), roof: false };
  for (const r of rooms) if (r.group && !groups[r.group]) delete r.group;
  const stairs = [], stairIds = new Set(), stairAt = new Set();
  for (const s of Array.isArray(p.stairs) ? p.stairs : []) {
    if (!s || typeof s !== 'object' || stairs.length >= MOST_STAIRS) continue;
    const x = int(s.x, -1), y = int(s.y, -1), to = s.to === -1 ? -1 : 1, at = `${x},${y},${to}`;
    if (x < 0 || y < 0 || stairAt.has(at)) continue;
    let id = str(s.id, 24) || `st${stairs.length + 1}`;
    while (stairIds.has(id)) id = `${id}x`;
    stairIds.add(id); stairAt.add(at);
    const turn = ((int(s.turn) % 4) + 4) % 4;
    stairs.push({ id, x, y, to, ...(turn ? { turn } : {}), ...(s.len === 2 ? { len: 2 } : {}) });
  }
  return {
    v: 2, ox: num(p.ox), oy: num(p.oy), grid: num(p.grid, 100) > 0 ? num(p.grid, 100) : 100, cols: Math.max(4, int(p.cols, 30)), rows: Math.max(4, int(p.rows, 20)),
    rooms, doors, openings, groups, stairs, next: Math.max(rooms.length + 1, int(p.next, 1)),
    style: p.style && typeof p.style === 'object' ? cleanStyle(p.style, styleForMaterial(p.style.walls)) : null, styleId: str(p.styleId, 40) || null, fa: p.fa !== false, breakable: p.breakable === true || p.breakable === false ? p.breakable : null,
  };
}

/** The style a room is painted in (pure): its building's, else the plan's, else a cottage's. */
export const styleOf = (plan, room) => { const style = plan.groups?.[room?.group]?.style ?? plan.style ?? cleanStyle(HOUSE_STYLES[0]); return storeyOf(room) === -1 ? cellarStyle(style) : style; };
/** A building's style below ground (pure): dressed stone walls and a stone floor, whatever it is built of above. */
export const cellarStyle = (style) => ({ ...style, walls: CELLAR.walls, floor: CELLAR.floor, window: null });
export const CELLAR = Object.freeze({ walls: 'dressed', floor: 'stone:dungeon' });

export const doorKey = (a, b) => [a.id ?? a, b.id ?? b].sort().join('|');
export const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
/**
 * Whether a room can stand where it is (pure): on the map, its least size, over no other room of its storey, and a room
 * upstairs or in a cellar over the ground storey's rooms all through (inside its walls).
 */
export const fits = (plan, room) => room.x >= 0 && room.y >= 0 && room.x + room.w <= plan.cols && room.y + room.h <= plan.rows && room.w >= LEAST_ROOM && room.h >= LEAST_ROOM
  && !plan.rooms.some((o) => o.id !== room.id && storeyOf(o) === storeyOf(room) && overlaps(room, o)) && standsOver(plan, room);
/** Whether every square of a room has a ground-storey room under (or over) it (pure); a ground room always does. */
export function standsOver(plan, room) {
  if (!storeyOf(room)) return true;
  const ground = plan.rooms.filter((o) => !storeyOf(o) && overlaps(room, o));
  for (let y = room.y; y < room.y + room.h; y++) for (let x = room.x; x < room.x + room.w; x++) if (!ground.some((o) => x >= o.x && x < o.x + o.w && y >= o.y && y < o.y + o.h)) return false;
  return true;
}
/** The room of a storey at a square (pure), or null. */
export const roomAt = (plan, x, y, storey = 0) => plan.rooms.find((r) => storeyOf(r) === storey && x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) ?? null;
/** Whether stairs can stand at a square (pure): a room on the ground storey there, and one on the storey they lead to. */
export const stairsFit = (plan, x, y, to) => !!roomAt(plan, x, y, 0) && !!roomAt(plan, x, y, to);
// (Which way a flight rises, by its turn: north, east, south, west.)
const RISE = [[0, -1], [1, 0], [0, 1], [-1, 0]];
/**
 * The squares a flight of stairs covers (pure): its own square, and with `len: 2` (a long flight, Roi: "do the
 * two-square stair flights too") the next one the way it rises.
 */
export const stairSquares = (st) => { const [dx, dy] = RISE[st.turn ?? 0] ?? RISE[0]; return st.len === 2 ? [[st.x, st.y], [st.x + dx, st.y + dy]] : [[st.x, st.y]]; };
/** The box a flight covers, in squares (pure): `{ x, y, w, h }`. */
export const stairBox = (st) => { const sq = stairSquares(st), xs = sq.map((q) => q[0]), ys = sq.map((q) => q[1]), x = Math.min(...xs), y = Math.min(...ys); return { x, y, w: Math.max(...xs) - x + 1, h: Math.max(...ys) - y + 1 }; };
/**
 * Whether a flight can stand where it is (pure): every square of it in one room on the ground storey and one on the
 * storey it leads to (a long flight never runs through a wall), and none on another flight's squares.
 */
export const flightFits = (plan, st) => {
  const sq = stairSquares(st), ground = roomAt(plan, sq[0][0], sq[0][1], 0), there = roomAt(plan, sq[0][0], sq[0][1], st.to);
  if (!ground || !there || sq.some(([x, y]) => x < 0 || y < 0 || roomAt(plan, x, y, 0) !== ground || roomAt(plan, x, y, st.to) !== there)) return false;
  const mine = new Set(sq.map((q) => q.join(',')));
  return !(plan.stairs ?? []).some((o) => o.id !== st.id && stairSquares(o).some((q) => mine.has(q.join(','))));
};

/**
 * The walls two rooms share (pure): `[{ key, a, b, vert, at, s0, s1, door: { kind, t } }]`, one for each stretch where
 * a side of one lies along a side of the other. A stretch with no door kept for it has a door in its middle.
 */
export function sharedWalls(plan) {
  const out = [], rooms = plan.rooms ?? [];
  for (let i = 0; i < rooms.length; i++) for (let j = i + 1; j < rooms.length; j++) {
    const a = rooms[i], b = rooms[j];
    if (storeyOf(a) !== storeyOf(b)) continue;
    for (const [p, q] of [[a, b], [b, a]]) {
      if (p.x + p.w === q.x) { const s0 = Math.max(p.y, q.y), s1 = Math.min(p.y + p.h, q.y + q.h); if (s1 > s0) out.push({ key: doorKey(a, b), a, b, vert: true, at: q.x, s0, s1 }); }
      if (p.y + p.h === q.y) { const s0 = Math.max(p.x, q.x), s1 = Math.min(p.x + p.w, q.x + q.w); if (s1 > s0) out.push({ key: doorKey(a, b), a, b, vert: false, at: q.y, s0, s1 }); }
    }
  }
  for (const s of out) s.door = plan.doors?.[s.key] ?? { kind: 'door', t: 0.5 };
  return out;
}
/** The gap a door leaves in its stretch, in squares along it (pure): a square wide, or the whole stretch for an arch. */
export function doorGap(s, door = s.door) {
  if (door.kind === 'open') return [s.s0, s.s1];
  const len = s.s1 - s.s0, wide = Math.min(1, len), c = clamp(s.s0 + door.t * len, s.s0 + wide / 2, s.s1 - wide / 2);
  return [c - wide / 2, c + wide / 2];
}
// What is left of [a0, a1] once the stretches `cuts` are taken out of it.
const subtract = ([a0, a1], cuts) => {
  let parts = [[a0, a1]];
  for (const [c0, c1] of cuts) parts = parts.flatMap(([p0, p1]) => (c1 <= p0 || c0 >= p1 ? [[p0, p1]] : [[p0, c0], [c1, p1]].filter(([u, v]) => v - u > 1e-6)));
  return parts;
};
/** A room's sides (pure): `{ n: [vert, at, s0, s1], … }` in squares. */
export const sidesOf = (r) => ({ n: [false, r.y, r.x, r.x + r.w], s: [false, r.y + r.h, r.x, r.x + r.w], w: [true, r.x, r.y, r.y + r.h], e: [true, r.x + r.w, r.y, r.y + r.h] });
/** The stretches of a room's side that are outside walls (pure): the side with what it shares with other rooms taken out. */
export const outsideOf = (plan, room, side, segs = sharedWalls(plan)) => {
  const [vert, at, s0, s1] = sidesOf(room)[side];
  return subtract([s0, s1], segs.filter((s) => s.vert === vert && s.at === at && (s.a === room || s.b === room)).map((s) => [s.s0, s.s1]));
};
/** Where an opening in an outside wall is, in squares along its side (pure): a square wide, or null when its room is gone. */
export function openingGap(plan, o) {
  const r = plan.rooms.find((x) => x.id === o.room);
  if (!r) return null;
  const [vert, at, s0, s1] = sidesOf(r)[o.side], wide = Math.min(1, s1 - s0), c = clamp(s0 + o.t * (s1 - s0), s0 + wide / 2, s1 - wide / 2);
  return { vert, at, s0: c - wide / 2, s1: c + wide / 2, room: r, side: o.side, opening: o };
}

/**
 * Every wall of the plan as runs (pure): `[{ vert, at, s0, s1, kind: 'wall'|'door'|'window', room, key? }]` in
 * squares, `room` the room whose style it is painted in. A room's outside walls are walls with its doors and windows
 * cut in; each shared stretch is walls either side of its door, or nothing at all when it is open. (An opening that
 * a room has since been put against is a wall again: it is not outside any more.)
 */
export function wallRuns(plan, segs = sharedWalls(plan)) {
  const out = [];
  for (const r of plan.rooms) for (const side of SIDES) {
    const [vert, at] = sidesOf(r)[side], open = outsideOf(plan, r, side, segs);
    // (A cellar has no way out but its stairs: no doors, no windows in its outside walls.)
    const gaps = (storeyOf(r) === -1 ? [] : plan.openings ?? []).filter((o) => o.room === r.id && o.side === side).map((o) => openingGap(plan, o)).filter((g) => g && open.some(([p0, p1]) => g.s0 >= p0 - 1e-6 && g.s1 <= p1 + 1e-6));
    for (const g of gaps) out.push({ vert, at, s0: g.s0, s1: g.s1, kind: g.opening.kind, room: r, key: `o:${g.opening.id}`, as: g.opening.as ?? null });
    for (const part of open) for (const [p0, p1] of subtract(part, gaps.map((g) => [g.s0, g.s1]))) out.push({ vert, at, s0: p0, s1: p1, kind: 'wall', room: r });
  }
  for (const s of segs) {
    if (s.door.kind === 'open') continue;
    if (s.door.kind === 'wall') { out.push({ vert: s.vert, at: s.at, s0: s.s0, s1: s.s1, kind: 'wall', room: s.a, key: s.key }); continue; }
    const [g0, g1] = doorGap(s);
    for (const [p0, p1] of subtract([s.s0, s.s1], [[g0, g1]])) out.push({ vert: s.vert, at: s.at, s0: p0, s1: p1, kind: 'wall', room: s.a, key: s.key });
    out.push({ vert: s.vert, at: s.at, s0: g0, s1: g1, kind: 'door', room: s.a, key: s.key });
  }
  return out;
}

/** A room's furniture laid out afresh for its kind (pure): our decorations, set by where they stand across the room. */
export function itemsFor(kind, room, seed = 1) {
  if (!ROOM_KINDS[kind] || room.w < 2 || room.h < 2) return [];
  const { things } = furnishRoom({ x: 0, y: 0, w: room.w, h: room.h }, kind, { grid: 1, seed });
  return things.map((t, i) => ({ id: `i${i + 1}`, what: t.kind, fx: t.x / room.w, fy: t.y / room.h, turn: num(t.turn), size: num(t.size, 1) }));
}

/**
 * Where a thing stands, in squares (pure): `{ x, y, w, h, turn }`, its middle kept inside its room. `size` [w, h] in
 * squares (an FA piece's own size); without one, a decoration's.
 */
export function itemBox(room, it, size = null) {
  const s = size ?? [it.size ?? DECOR_KINDS[it.what]?.size ?? 1, it.size ?? DECOR_KINDS[it.what]?.size ?? 1];
  const across = Math.abs(Math.round(num(it.turn) / (Math.PI / 2))) % 2 === 1, fw = across ? s[1] : s[0], fh = across ? s[0] : s[1];
  const x = clamp(room.x + it.fx * room.w, room.x + Math.min(fw, room.w) / 2, room.x + room.w - Math.min(fw, room.w) / 2);
  const y = clamp(room.y + it.fy * room.h, room.y + Math.min(fh, room.h) / 2, room.y + room.h - Math.min(fh, room.h) / 2);
  return { x, y, w: s[0], h: s[1], turn: num(it.turn) };
}

// A style's part as what a wall is painted with: one of ours, or the GM's own picture standing for one of ours.
const partOf = (v, ids, fallback) => (v && typeof v === 'object' ? { id: ids.includes(v.as) ? v.as : fallback, cover: str(v.cover, 400) || null } : { id: typeof v === 'string' && v ? v : fallback, cover: null });

/**
 * The roofs a plan paints (pure), in scene pixels: one over each building's rooms that stand together in a full
 * rectangle, else one over each of its rooms; none for a roofless building or style. Each id is the builder's, so
 * clearing takes them away, and the plan's, so painting again replaces only them.
 */
/** The widest a roof spans before it is two roofs side by side (squares): past it one ridge stands absurdly high. */
export const ROOF_SPAN = 12;
/** The longest one ridge runs before the roof is cut in two (squares). */
export const ROOF_RUN = 30;
/**
 * The roofs that cover a building's rooms (pure), in squares: the biggest box that fits in what is left, again and
 * again, so a plain box is one roof and an L two. A box wider than ROOF_SPAN, or longer than ROOF_RUN, is cut in two
 * along a room wall near its middle (two ridges side by side, as a big house is roofed). A strip no more than two
 * squares deep lying along a bigger roof is a lean-to, high against it; one only a square deep runs a square further,
 * under the bigger roof's eave, so it reads as a slope and not a ledge. Each `{ x, y, w, h, rooms, n, high?, tuck? }`
 * (`n` keeps ids apart); the tucked lean-tos come first, so the roof they run under is laid over them.
 */
export function roofBoxes(rooms, holes = []) {
  if (!rooms.length) return [];
  const x0 = Math.min(...rooms.map((r) => r.x)), y0 = Math.min(...rooms.map((r) => r.y));
  const W = Math.max(...rooms.map((r) => r.x + r.w)) - x0, H = Math.max(...rooms.map((r) => r.y + r.h)) - y0;
  const cell = new Uint8Array(W * H);
  for (const r of rooms) for (let y = r.y - y0; y < r.y - y0 + r.h; y++) for (let x = r.x - x0; x < r.x - x0 + r.w; x++) cell[y * W + x] = 1;
  // (Squares with a storey over them are roofed by that storey's roof: `holes` are its rooms.)
  for (const r of holes) for (let y = Math.max(0, r.y - y0); y < Math.min(H, r.y - y0 + r.h); y++) for (let x = Math.max(0, r.x - x0); x < Math.min(W, r.x - x0 + r.w); x++) cell[y * W + x] = 0;
  let left = cell.reduce((a, v) => a + v, 0);
  const found = [];
  while (left > 0 && found.length < 64) {
    // (The biggest box of covered squares left: the tallest column of them over each square, row by row.)
    const tall = new Int32Array(W);
    let best = null;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) tall[x] = cell[y * W + x] ? tall[x] + 1 : 0;
      for (let x = 0; x < W; x++) {
        let h = Infinity;
        for (let e = x; e < W && tall[e]; e++) {
          h = Math.min(h, tall[e]);
          // (A strip one square deep counts for half: a deeper box beside it is the better roof.)
          const a = h * (e - x + 1), k = Math.min(h, e - x + 1) < 2 ? a / 2 : a;
          if (!best || k > best.k) best = { a, k, x, y: y - h + 1, w: e - x + 1, h };
        }
      }
    }
    for (let y = best.y; y < best.y + best.h; y++) for (let x = best.x; x < best.x + best.w; x++) cell[y * W + x] = 0;
    left -= best.a;
    found.push({ x: best.x + x0, y: best.y + y0, w: best.w, h: best.h });
  }
  // Too wide or too long: cut across, at the room wall nearest the middle that leaves both halves three squares or more.
  const xs = [...new Set(rooms.flatMap((r) => [r.x, r.x + r.w]))], ys = [...new Set(rooms.flatMap((r) => [r.y, r.y + r.h]))];
  const cutAt = (lo, len, edges) => {
    const mid = lo + len / 2, ok = edges.filter((e) => e - lo >= 3 && lo + len - e >= 3).sort((p, q) => Math.abs(p - mid) - Math.abs(q - mid));
    return ok[0] ?? Math.round(mid);
  };
  const split = (b) => {
    const wide = Math.min(b.w, b.h) > ROOF_SPAN, long = Math.max(b.w, b.h) > ROOF_RUN;
    if (!wide && !long) return [b];
    // (Too wide: cut along the ridge, two ridges side by side. Too long: cut across it.)
    const acrossX = wide ? b.w <= b.h : b.w > b.h;
    if (acrossX) { const c = cutAt(b.x, b.w, xs); return [...split({ ...b, w: c - b.x }), ...split({ ...b, x: c, w: b.x + b.w - c })]; }
    const c = cutAt(b.y, b.h, ys); return [...split({ ...b, h: c - b.y }), ...split({ ...b, y: c, h: b.y + b.h - c })];
  };
  const boxes = found.flatMap(split);
  for (const b of boxes) {
    if (Math.min(b.w, b.h) > 2) continue;
    // (Which bigger roof it lies along, and on which side, by how much edge they share.)
    const share = (o) => {
      const overX = Math.min(b.x + b.w, o.x + o.w) - Math.max(b.x, o.x), overY = Math.min(b.y + b.h, o.y + o.h) - Math.max(b.y, o.y);
      if (b.y === o.y + o.h && overX > 0) return ['north', overX];
      if (b.y + b.h === o.y && overX > 0) return ['south', overX];
      if (b.x === o.x + o.w && overY > 0) return ['west', overY];
      if (b.x + b.w === o.x && overY > 0) return ['east', overY];
      return [null, 0];
    };
    const along = boxes.filter((o) => o !== b && o.w * o.h > b.w * b.h && Math.min(o.w, o.h) > 2).map(share).filter(([, n]) => n >= Math.max(b.w, b.h) / 2).sort((p, q) => q[1] - p[1])[0];
    if (!along) continue;
    b.high = along[0];
    const thin = b.high === 'north' || b.high === 'south' ? b.h : b.w;
    if (thin === 1) {
      b.tuck = true;
      if (b.high === 'north') { b.y--; b.h++; } else if (b.high === 'south') b.h++;
      else if (b.high === 'west') { b.x--; b.w++; } else b.w++;
    }
  }
  const out = [...boxes.filter((b) => b.tuck), ...boxes.filter((b) => !b.tuck)];
  out.forEach((b, n) => {
    b.n = n;
    b.rooms = rooms.filter((r) => r.x < b.x + b.w && r.x + r.w > b.x && r.y < b.y + b.h && r.y + r.h > b.y);
    if (!b.rooms.length) b.rooms = rooms.slice(0, 1);
  });
  return out;
}

/** What a roof is as painted (pure), to tell later whether it was changed by hand since: all of it but this. */
export const roofSig = (r) => { const { sig, ...rest } = r ?? {}; return JSON.stringify(sorted(rest)); };
const PLAN_ROOF = `${BUILT_ROOF}plan-`;
/** The building a plan roof belongs to (pure): its group's id, out of the roof's own. */
export const roofGroup = (r) => String(r?.id ?? '').slice(PLAN_ROOF.length).split('-')[0];
/**
 * The plan roofs to have on the scene (pure): the plan's own, except over a building whose roofs the GM has changed by
 * hand since they were painted (moved, reshaped, another kind): those are left as the GM made them. Roofs painted
 * before they carried a signature count as not changed.
 */
export function planRoofs(plan, have = [], gone = []) {
  const ours = (Array.isArray(have) ? have : []).filter(isPlanRoof), out = new Set(Array.isArray(gone) ? gone : []);
  const handed = new Set(ours.filter((r) => typeof r.sig === 'string' && roofSig(r) !== r.sig).map(roofGroup));
  return [...ours.filter((r) => handed.has(roofGroup(r))), ...roofsOf(plan).filter((r) => !handed.has(roofGroup(r)) && !out.has(r.id))];
}

/**
 * The plan roofs the GM took off by hand (pure): those laid at the last paint (`laid`, their ids) that the scene no longer
 * has, added to the ones already known (`was`). Painting again leaves them off; a roof whose rooms change gets a new id, and
 * with it a roof again. (Roi's report: a roof deleted by hand came back on the next paint.)
 */
export function roofsGone(laid = [], have = [], was = []) {
  const now = new Set((Array.isArray(have) ? have : []).filter(isPlanRoof).map((r) => r.id));
  return [...new Set([...(Array.isArray(was) ? was : []), ...(Array.isArray(laid) ? laid : []).filter((id) => typeof id === 'string' && !now.has(id))])].slice(-200);
}

/** Whether the roofs a scene has from its plan are not the ones painting it now would leave (pure). */
export function roofsStale(plan, have = [], gone = []) {
  const shape = (r) => [r.id, r.x, r.y, r.w, r.h, r.form, r.high ?? ''].join(' ');
  const want = planRoofs(plan, have, gone).map(shape).sort(), now = (Array.isArray(have) ? have : []).filter(isPlanRoof).map(shape).sort();
  return want.length !== now.length || want.some((x, i) => x !== now[i]);
}

export function roofsOf(plan, segs = sharedWalls(plan)) {
  return roofsOfBare(plan, segs).map((r) => ({ ...r, sig: roofSig(r) }));
}
function roofsOfBare(plan, segs) {
  const out = [], g = plan.grid, X = (v) => Math.round(plan.ox + v * g), Y = (v) => Math.round(plan.oy + v * g);
  for (const [gid, group] of Object.entries(plan.groups ?? {})) {
    const style = group.style;
    if (!group.roof || style.roof === NO_ROOF) continue;
    // (A roof over each building's highest storey: upstairs rooms are roofed, and the ground rooms beside them that
    // have nothing over them, a wing, keep their own lower roof. A cellar has none.)
    const upstairs = plan.rooms.filter((r) => storeyOf(r) === 1);
    const left = new Set(plan.rooms.filter((r) => r.group === gid && storeyOf(r) >= 0));
    while (left.size) {
      // (The rooms of this building joined to the first one left, through the walls they share.)
      const first = left.values().next().value, cluster = [first];
      left.delete(first);
      for (let i = 0; i < cluster.length; i++) for (const s of segs) {
        const other = s.a === cluster[i] ? s.b : s.b === cluster[i] ? s.a : null;
        if (other && left.has(other)) { left.delete(other); cluster.push(other); }
      }
      // One roof over the whole building where it is a plain box; where it is not, as few roofs as cover it, the biggest
      // first, and a thin strip left along one of them a lean-to sloping off it (Roi: "if it's one building shouldn't
      // the roof cover ALL of the building instead of room by room?").
      for (const b of roofBoxes(cluster, storeyOf(first) === 0 ? upstairs : [])) {
        const walls = partOf(style.walls, WALL_MATERIAL_IDS, 'timber'), roof = partOf(style.roof, [], roofFor(walls.id));
        const room = { x: X(b.x), y: Y(b.y), w: b.w * g, h: b.h * g }, hearth = b.rooms.some((r) => r.items.some((it) => it.what === 'hearth'));
        const form = b.high ? 'shed' : formFor(room, { grid: g });
        out.push({ id: `${BUILT_ROOF}plan-${gid}-${b.rooms.map((r) => r.id).join('-')}${b.n ? `-${b.n}` : ''}`, ...room, kind: roof.cover ? 'tile' : roof.id, form, ...(form === 'shed' ? { high: b.high ?? 'north' } : {}), round: false, age: style.age, material: walls.id,
          chimney: hearth ? (group.chimney ?? (walls.id === 'brick' || walls.id === 'adobe' ? 'brick' : 'stone')) : null, ...(roof.cover ? { cover: roof.cover } : {}) });
      }
    }
  }
  return out;
}
/** Whether a roof on the scene is one a plan painted (pure). */
export const isPlanRoof = (r) => String(r?.id ?? '').startsWith(`${BUILT_ROOF}plan-`);

/**
 * The documents a plan paints (pure): `{ walls, regions, pieces, roofs }`. Each room in its building's house style
 * (house-styles.mjs): the walls' material and years, its doors, its windows (ours, which open and shut), its floor.
 * `fa(item, room)` the FA piece a thing is laid as (`{ w, h, ...any }`) or null for our own decoration. `pieces` are
 * the FA ones, each `{ item, room, x, y, w, h, rotation, piece }` in scene pixels, for the shell to make tiles of once
 * it has the picture. Everything is marked built and from the plan, so painting again or building again takes it away
 * and nothing of the GM's own.
 */
export function planDocuments(raw, { fa = () => null, distance = 5 } = {}) {
  const plan = cleanPlan(raw), g = plan.grid, X = (v) => Math.round(plan.ox + v * g), Y = (v) => Math.round(plan.oy + v * g);
  const tag = { built: true, fromPlan: true }, segs = sharedWalls(plan), tiers = tiered(plan);
  // (On a plan with storeys, everything says which storey it is on, so painting puts it on that storey's Level; the
  // ground storey's too, so walls painted before there were storeys are painted again onto the ground Level.)
  const on = (r) => (tiers ? { storey: storeyOf(r) } : {});
  const walls = wallRuns(plan, segs).map((run) => {
    const style = styleOf(plan, run.room), c = run.vert ? [X(run.at), Y(run.s0), X(run.at), Y(run.s1)] : [X(run.s0), Y(run.at), X(run.s1), Y(run.at)];
    const wall = partOf(style.walls, WALL_MATERIAL_IDS, 'timber');
    const own = { material: wall.id, age: style.age, thick: WALL_THICK, ...(wall.cover ? { cover: wall.cover } : {}), ...tag, ...on(run.room) };
    if (run.kind === 'door') { const d = partOf(style.door, [], doorFor(wall.id)); return { c, door: 1, ds: 0, flags: { animater: { ...own, door: run.as ?? d.id, hinge: 'near', swing: 'in', ...(d.cover ? { doorCover: d.cover } : {}) } } }; }
    if (run.kind === 'window') { const w = partOf(style.window, [], windowFor(wall.id)); return { c, flags: { animater: { ...own, window: run.as ?? w.id, windowOpen: false, windowSlats: false, windowWalk: false, swing: 'in', ...(w.cover ? { windowCover: w.cover } : {}) } } }; }
    return { c, flags: { animater: own } };
  }).filter((w) => w.c[0] !== w.c[2] || w.c[1] !== w.c[3]);
  const regions = plan.rooms.map((r) => {
    // (Its own floor where the GM picked one for it, else its building's; a picture of theirs laid over it, walked as that floor.)
    const [floor, pattern] = String(r.floor ?? styleOf(plan, r).floor ?? 'stone:flagstones').split(':');
    return { name: `${r.label ?? PLAN_KINDS[r.kind].label} floor`, color: floorColour(floor), shapes: [{ type: 'rectangle', x: X(r.x), y: Y(r.y), width: r.w * g, height: r.h * g, rotation: 0, hole: false }],
      flags: { animater: { floor, texture: 'on', ...(pattern ? { textureStyles: { [floor]: pattern } } : {}), ...(r.floorImage ? { textureImage: r.floorImage } : {}), stepEdgeOff: true, planRoom: r.id, ...tag, ...on(r) } } };
  });
  // Stairs: a square on both storeys they join, with Foundry's own Change level behaviour; and our stairs picture on
  // each, a flight going up from below and down from above (stairsTiles).
  const stairs = [];
  for (const st of plan.stairs) {
    if (!flightFits(plan, st)) continue;
    // (A long flight's picture is drawn rising north, a square wide and two long, and turned about its middle.)
    const box = stairBox(st), long = st.len === 2;
    for (const storey of [0, st.to]) stairs.push({ stairs: st.id, storey, goes: (storey === 0) === (st.to === 1) ? 'up' : 'down', long, x: X(box.x + box.w / 2), y: Y(box.y + box.h / 2), w: g, h: long ? 2 * g : g, rotation: (st.turn ?? 0) * 90 });
    regions.push({ name: st.to === 1 ? 'Stairs up' : 'Stairs down', color: '#8a6a40', shapes: [{ type: 'rectangle', x: X(box.x), y: Y(box.y), width: box.w * g, height: box.h * g, rotation: 0, hole: false }],
      behaviors: [{ name: st.to === 1 ? 'Stairs up' : 'Stairs down', type: 'changeLevel', system: { movementActions: [] } }],
      flags: { animater: { planStairs: st.id, stairs: [0, st.to], ...tag } } });
  }
  const things = [], pieces = [], lights = [], lifts = new Map();
  for (const storey of STOREYS) {
  const here = plan.rooms.filter((r) => storeyOf(r) === storey), mine = tiers ? { storey } : {};
  if (!here.length) continue;
  things.length = 0;
  for (const r of here) for (const it of r.items) {
    const piece = fa(it, r);
    if (piece) {
      const b = itemBox(r, it, [piece.w, piece.h]);
      pieces.push({ item: it.id, room: r.id, ...mine, x: X(b.x), y: Y(b.y), w: b.w * g, h: b.h * g, rotation: Math.round((b.turn * 180) / Math.PI), piece, ...(it.lift ? { lift: it.lift } : {}) });
      // (An FA piece that burns, a lit brazier or a filled fireplace, burns with a real light: fire-lights.mjs.)
      const burns = faFire(piece.name ?? it.fa ?? '');
      if (burns) lights.push(fireLight({ x: X(b.x), y: Y(b.y), fire: burns.fire, like: burns.like, scale: Math.max(piece.w, piece.h) / (DECOR_KINDS[burns.like]?.size ?? 1), distance, flags: { ...tag, ...mine, planItem: it.id } }));
      continue;
    }
    if (!it.what) continue;
    const b = itemBox(r, it);
    things.push({ kind: it.what, x: X(b.x), y: Y(b.y), size: it.size ?? DECOR_KINDS[it.what].size ?? 1, turn: b.turn, seed: ((things.length + 1) * 7919 + X(b.x) * 31 + Y(b.y) * 17) >>> 0, flip: false, fixed: true });
    lifts.set(things.at(-1), it.lift ?? 0);
  }
  // (A pile of ours is laid from the bottom up: what is on top comes last.)
  things.sort((p, q) => lifts.get(p) - lifts.get(q));
  const fires = decorFires(things, { distance, flags: { ...tag, ...mine } });
  const laid = fires.things;
  lights.push(...fires.lights);
  if (laid.length) {
    const x0 = Math.min(...here.map((r) => r.x)), y0 = Math.min(...here.map((r) => r.y)), x1 = Math.max(...here.map((r) => r.x + r.w)), y1 = Math.max(...here.map((r) => r.y + r.h));
    regions.push({ name: storey ? `Things in the rooms (${STOREY_NAMES[storey]})` : 'Things in the rooms', color: '#c0a060', shapes: [{ type: 'rectangle', x: X(x0), y: Y(y0), width: (x1 - x0) * g, height: (y1 - y0) * g, rotation: 0, hole: false }],
      flags: { animater: { ...tag, ...mine, decor: { on: true, where: 'cave', density: 0, scale: 1, height: 1, seed: 11, kinds: {}, brushed: laid, erased: [] } } } });
  }
  }
  const marked = withBreakable({ walls, regions }, plan.breakable);
  return { walls: marked.walls, regions: marked.regions, pieces, lights, stairs, roofs: roofsOf(plan, segs), breakable: plan.breakable };
}

/**
 * The FA piece a thing is laid as (pure), or null for our own decoration: the thing the GM picked from FA, or, where
 * the plan is laid with FA's pieces, the one that stands in for our decoration (DECOR_FA); in the variant its
 * building's furniture asks for, unless the GM picked another look for this one. `things` the catalogue (fa-things.mjs).
 */
export function faPieceFor(item, plan, things = [], room = null) {
  if (!things.length) return null;
  const name = item.fa ?? (plan.fa && item.what ? DECOR_FA[item.what] : null), thing = name ? faFind(things, name) : null;
  const v = thing ? faVariant(thing, styleOf(plan, room).furnish ?? {}, item.look ?? null) : null;
  return v ? { name: thing.name, w: v.w, h: v.h, key: v.key, variant: v } : null;
}

/**
 * A tile for an FA piece (pure): what Foundry makes, `src` the picture where FA Nexus put it. Its middle where the
 * piece stands (anchor 0.5), its size the piece's squares, turned as the thing is.
 */
/** Our stairs picture for a flight going up or down (assets/stairs). */
export const STAIRS_ART = Object.freeze({ up: 'modules/animater/assets/stairs/stairs-up.svg', down: 'modules/animater/assets/stairs/stairs-down.svg', upLong: 'modules/animater/assets/stairs/stairs-up-long.svg', downLong: 'modules/animater/assets/stairs/stairs-down-long.svg' });
/** A tile of our stairs picture (pure): `st` one of planDocuments' stairs, on `level` at `elevation`. */
export const stairsTileOf = (st, { level = null, elevation = 0 } = {}) => ({ texture: { src: STAIRS_ART[st.long ? `${st.goes}Long` : st.goes] ?? STAIRS_ART.up, anchorX: 0.5, anchorY: 0.5 }, x: st.x, y: st.y, width: st.w, height: st.h, rotation: st.rotation ?? 0, elevation, sort: 9000, hidden: false, locked: true,
  ...(level ? { levels: [level] } : {}), flags: { animater: { built: true, fromPlan: true, planStairs: st.stairs, storey: st.storey } } });
export const tileOf = (p, src, { level = null, breakable = null } = {}) => withBreakable({ tiles: [tileOf0(p, src, level)] }, breakable).tiles[0];
/** Where the plan's pieces sort among tiles: a piece on top of another is laid over it, one higher a step of its pile. */
export const PIECE_SORT = 5000;
// (Every piece says its sort: one left out is put on top of everything by Foundry, over the pile it lies under.)
const tileOf0 = (p, src, level) => ({ texture: { src, anchorX: 0.5, anchorY: 0.5 }, x: p.x, y: p.y, width: p.w, height: p.h, rotation: p.rotation, hidden: false, locked: false, sort: PIECE_SORT + (p.lift ?? 0),
  ...(level ? { levels: [level] } : {}), flags: { animater: { built: true, fromPlan: true, planItem: p.item, planRoom: p.room, fa: p.piece?.name ?? null } } });

// What the main room of a building of each kind is, where the dungeon layout gave none.
const KIND_OF = { home: 'home', tavern: 'tavern', store: 'store', smithy: 'smithy', barn: 'barn', stable: 'stable', shrine: 'shrine', tower: 'tower', dungeon: 'storeroom' };
// Where along a building's side an opening's middle is, in squares: a side's openings are measured from its first
// corner going round n → e → s → w (map-plan.mjs sideWalls).
const alongSide = (b, side, mid) => (side === 'n' ? b.x + mid : side === 'e' ? b.y + mid : side === 's' ? b.x + b.w - mid : b.y + b.h - mid);

/**
 * The buildings of a built map as a plan (pure): `built` what buildPlan made (map-presets.mjs, in scene pixels), the
 * map's corner and square. Every building that is a box of rooms becomes a building of the plan — split into rooms
 * where its inner walls are, each a room of the building's kind (or the dungeon layout's), its own house style from
 * what it was built of, its roof, its doors and windows, and the things it was furnished with. A round building, a ruin
 * with a side open, or one dressed in the GM's own pictures stays as it was painted. Returns `{ plan, used, things }`:
 * `used` the ids of the buildings it took, `things` the indexes of the built things now in its rooms.
 */
export function planFromBuildings(built = {}, { ox = 0, oy = 0, grid = 100, cols = 30, rows = 20 } = {}) {
  const sq = (v) => num(v) / grid, near = (a, b) => Math.abs(a - b) < 0.02;
  const rooms = [], doors = {}, openings = [], groups = {}, used = [], thingsIn = new Set(), innerDoors = [];
  const layoutKinds = built.layout?.rooms ?? [];
  for (const b of built.buildings ?? []) {
    if (b.round || (b.open ?? []).length || b.cover || b.roof?.cover || b.floor?.image || (b.doors ?? []).some((d) => d.cover) || (b.windows ?? []).some((w) => w.cover)) continue;
    const box = { x: sq(b.x - ox), y: sq(b.y - oy), w: sq(b.w), h: sq(b.h) };
    if (![box.x, box.y, box.w, box.h].every((v) => near(v, Math.round(v)))) continue;
    for (const k of Object.keys(box)) box[k] = Math.round(box[k]);
    // Its rooms: the box cut by each inner wall in turn, every wall running right across the room it cuts.
    let parts = [{ ...box }], ok = true;
    const doorsHere = [];
    for (const part of b.inner ?? []) {
      const x0 = sq(part.c[0] - ox), y0 = sq(part.c[1] - oy), x1 = sq(part.c[2] - ox), y1 = sq(part.c[3] - oy), vert = near(x0, x1);
      const at = Math.round(vert ? x0 : y0), lo = Math.min(vert ? y0 : x0, vert ? y1 : x1), hi = Math.max(vert ? y0 : x0, vert ? y1 : x1);
      const cut = parts.find((r) => (vert ? at > r.x && at < r.x + r.w && near(lo, r.y) && near(hi, r.y + r.h) : at > r.y && at < r.y + r.h && near(lo, r.x) && near(hi, r.x + r.w)));
      if (!cut) { ok = false; break; }
      parts = parts.filter((r) => r !== cut).concat(vert ? [{ ...cut, w: at - cut.x }, { ...cut, x: at, w: cut.x + cut.w - at }] : [{ ...cut, h: at - cut.y }, { ...cut, y: at, h: cut.y + cut.h - at }]);
      // (A door in an inner wall is measured from the wall's first end.)
      if (part.door) { const m = sq((num(part.door.from) + num(part.door.to)) / 2); doorsHere.push(vert ? [at, y0 + Math.sign(y1 - y0 || 1) * m] : [x0 + Math.sign(x1 - x0 || 1) * m, at]); }
    }
    if (!ok || parts.some((r) => r.w < LEAST_ROOM || r.h < LEAST_ROOM)) continue;
    innerDoors.push(...doorsHere);
    const gid = `g${String(b.id ?? used.length).replace(/[^\w-]/g, '')}`, material = b.material ?? 'timber', base = styleForMaterial(material);
    const floor = b.floor?.floor ? `${b.floor.floor}:${b.floor.style ?? ''}` : base.floor;
    groups[gid] = { style: cleanStyle({ ...base, walls: material, roof: b.roof === false ? NO_ROOF : (b.roof?.kind ?? roofFor(material)), door: b.doors?.[0]?.kind ?? doorFor(material), window: b.windows?.[0]?.kind ?? windowFor(material), floor, age: b.age ?? base.age }, base), roof: b.roof !== false, ...(b.roof?.chimney ? { chimney: b.roof.chimney } : {}) };
    used.push(b.id);
    const first = rooms.length;
    // The biggest room is the building's own kind; a room walled off from it, a bedroom.
    parts.sort((p, q) => q.w * q.h - p.w * p.h);
    for (const [i, r] of parts.entries()) {
      const laid = layoutKinds.find((l) => l.x === r.x && l.y === r.y && l.w === r.w && l.h === r.h);
      rooms.push({ id: `r${rooms.length + 1}`, group: gid, kind: laid?.kind ?? (i === 0 ? KIND_OF[b.kind] ?? 'home' : 'bedroom'), ...r, items: [] });
    }
    // Its doors and windows, each on the room whose side it is in.
    for (const [list, kind] of [[b.doors ?? [], 'door'], [b.windows ?? [], 'window']]) for (const o of list) {
      const p = alongSide(box, o.side, sq((num(o.from) + num(o.to)) / 2)), edge = sidesOf(box)[o.side][1];
      const r = rooms.slice(first).find((x) => { const [, at, s0, s1] = sidesOf(x)[o.side]; return at === edge && p > s0 && p < s1; });
      if (r) { const [, , s0, s1] = sidesOf(r)[o.side]; openings.push({ id: `o${openings.length + 1}`, room: r.id, side: o.side, t: (p - s0) / (s1 - s0), kind, ...(o.kind ? { as: o.kind } : {}) }); }
    }
  }
  // The things each room was furnished with, by where they stand across it.
  for (const [i, t] of (built.things ?? []).entries()) {
    if (!DECOR_KINDS[t.kind]) continue;
    const x = sq(num(t.x) - ox), y = sq(num(t.y) - oy), r = rooms.find((q) => x > q.x && x < q.x + q.w && y > q.y && y < q.y + q.h);
    if (!r) continue;
    thingsIn.add(i);
    r.items.push({ id: `i${r.items.length + 1}`, what: t.kind, fx: (x - r.x) / r.w, fy: (y - r.y) / r.h, turn: num(t.turn), ...(num(t.size) > 0 ? { size: num(t.size) } : {}) });
  }
  const plan = { v: 2, ox, oy, grid, cols, rows, rooms, doors, openings, groups, next: rooms.length + 1, style: cleanStyle(HOUSE_STYLES[0]), styleId: 'cottage' };
  for (const s of sharedWalls(plan)) {
    const on = s.a.group === s.b.group && innerDoors.find(([px, py]) => (s.vert ? near(px, s.at) && py > s.s0 && py < s.s1 : near(py, s.at) && px > s.s0 && px < s.s1));
    doors[s.key] = on ? { kind: 'door', t: ((s.vert ? on[1] : on[0]) - s.s0) / (s.s1 - s.s0) } : { kind: 'wall', t: 0.5 };
  }
  return { plan: cleanPlan(plan), used, things: thingsIn };
}

/** A room moved or resized to `to` (pure): the plan with it, or null when it would not fit. */
export function withRoom(plan, id, to) {
  const room = plan.rooms.find((r) => r.id === id);
  if (!room) return null;
  const next = { ...room, ...to };
  if (!fits(plan, next)) return null;
  const rooms = plan.rooms.map((r) => (r.id === id ? next : r));
  if (storeyOf(room)) return { ...plan, rooms };
  // A ground room takes what stands over and under it along (Roi: storeys "move with their ground room"): moved, the
  // rooms above and below that lie inside it and the stairs in it go the same way; grown or shrunk, the ones that
  // were its own size are made its size again, and its stairs kept inside it. Where one of them would not fit (another
  // room upstairs in the way), the room does not move.
  const dx = next.x - room.x, dy = next.y - room.y, moved = next.w === room.w && next.h === room.h;
  const inside = (r) => r.x >= room.x && r.y >= room.y && r.x + r.w <= room.x + room.w && r.y + r.h <= room.y + room.h;
  const same = (r) => r.x === room.x && r.y === room.y && r.w === room.w && r.h === room.h;
  const carried = [];
  const along = rooms.map((r) => {
    if (!storeyOf(r)) return r;
    if (moved && inside(r)) { carried.push(r.id); return { ...r, x: r.x + dx, y: r.y + dy }; }
    if (!moved && same(r)) { carried.push(r.id); return { ...r, x: next.x, y: next.y, w: next.w, h: next.h }; }
    return r;
  });
  const inOld = (st) => st.x >= room.x && st.x < room.x + room.w && st.y >= room.y && st.y < room.y + room.h;
  const stairs = (plan.stairs ?? []).map((st) => (!inOld(st) ? st : moved ? { ...st, x: st.x + dx, y: st.y + dy } : { ...st, x: clamp(st.x, next.x, next.x + next.w - 1), y: clamp(st.y, next.y, next.y + next.h - 1) }));
  const kept = { ...plan, rooms: along, stairs };
  // (A long flight left running out of the room, or into a wall, is made a square long.)
  const out = { ...kept, stairs: stairs.map((st) => (st.len === 2 && !flightFits(kept, st) ? shortFlight(st) : st)) };
  return carried.every((cid) => fits(out, out.rooms.find((r) => r.id === cid))) ? out : null;
}
/**
 * A new room in a box of bare ground (pure): the plan with it, or null. Furnished for its kind. It joins the building
 * of a room it is put against; standing alone, it is a building of its own in the plan's style (or `style`).
 */
export function withNewRoom(plan, box, kind = 'storeroom', seed = 1, { style = null, storey = 0 } = {}) {
  const id = `r${plan.next}`, room = { id, kind, x: int(box.x), y: int(box.y), w: int(box.w), h: int(box.h), items: [], ...(storeyOf({ storey }) ? { storey: storeyOf({ storey }) } : {}) };
  if (!fits(plan, room)) return null;
  room.items = itemsFor(kind, room, seed);
  // (Upstairs or below, a room is of the building it stands over.)
  const under = room.storey ? roomAt(plan, room.x, room.y, 0) : null;
  if (under?.group && plan.groups?.[under.group]) return { ...plan, rooms: [...plan.rooms, { ...room, group: under.group }], next: plan.next + 1 };
  const beside = sharedWalls({ ...plan, rooms: [...plan.rooms, room] }).map((s) => (s.a === room ? s.b : s.b === room ? s.a : null)).find((o) => o?.group && plan.groups?.[o.group]);
  let groups = plan.groups ?? {};
  if (beside) room.group = beside.group;
  else {
    let n = plan.next, gid = `gn${n}`;
    while (groups[gid]) gid = `gn${++n}`;
    const st = cleanStyle(style ?? plan.style ?? HOUSE_STYLES[0], styleForMaterial((style ?? plan.style)?.walls));
    groups = { ...groups, [gid]: { style: st, roof: st.roof !== NO_ROOF } };
    room.group = gid;
  }
  return { ...plan, rooms: [...plan.rooms, room], groups, next: plan.next + 1 };
}
/** The next door kind for the wall between two rooms (pure). */
export const withDoorTurned = (plan, key) => { const d = plan.doors[key] ?? { kind: 'door', t: 0.5 }; return { ...plan, doors: { ...plan.doors, [key]: { ...d, kind: DOOR_CYCLE[d.kind] } } }; };
/** The door between two rooms slid along its wall (pure): `t` from one end to the other. */
export const withDoorSlid = (plan, key, t) => { const d = plan.doors[key] ?? { kind: 'door', t: 0.5 }; return { ...plan, doors: { ...plan.doors, [key]: { ...d, t: clamp(num(t, 0.5), 0, 1) } } }; };
/** A room taken away (pure), with the doors and windows it had; its building too, when it was the last room of it. */
export function withoutRoom(plan, id) {
  // (A ground room goes with what stands only over or under it — the rooms above and below inside it, and its stairs —
  // which would be left in the air; Ctrl+Z brings them all back.)
  const room = plan.rooms.find((r) => r.id === id);
  const lone = (r) => room && !storeyOf(room) && storeyOf(r) && !standsOver({ ...plan, rooms: plan.rooms.filter((o) => o.id !== id) }, r);
  const gone = new Set([id, ...plan.rooms.filter(lone).map((r) => r.id)]);
  const doors = Object.fromEntries(Object.entries(plan.doors).filter(([k]) => !k.split('|').some((x) => gone.has(x))));
  const rooms = plan.rooms.filter((r) => !gone.has(r.id)), groups = Object.fromEntries(Object.entries(plan.groups ?? {}).filter(([k]) => rooms.some((r) => r.group === k)));
  const out = { ...plan, rooms, doors, groups, openings: (plan.openings ?? []).filter((o) => !gone.has(o.room)) };
  return { ...out, stairs: (plan.stairs ?? []).filter((st) => flightFits(out, st)) };
}
/**
 * Where along a room's side a click puts a new opening (pure): its `t`, or null when the point is not on an outside
 * stretch of that side a square long, or an opening is there already.
 */
export function openingSpot(plan, room, side, along) {
  const [, , s0, s1] = sidesOf(room)[side];
  if (!(along > s0 && along < s1)) return null;
  const part = outsideOf(plan, room, side).find(([p0, p1]) => along >= p0 && along <= p1 && p1 - p0 >= 1 - 1e-6);
  if (!part) return null;
  const c = clamp(along, part[0] + 0.5, part[1] - 0.5);
  if ((plan.openings ?? []).some((o) => { const g = o.room === room.id && o.side === side && openingGap(plan, o); return g && c + 0.5 > g.s0 && c - 0.5 < g.s1; })) return null;
  return (c - s0) / (s1 - s0);
}
/** A window put in a room's outside wall (pure): the plan with it and its id, or the plan as it was when it will not go there. */
export function withOpeningAt(plan, roomId, side, along, kind = 'window') {
  const room = plan.rooms.find((r) => r.id === roomId), t = room ? openingSpot(plan, room, side, along) : null;
  if (t == null) return { plan, id: null };
  const taken = new Set((plan.openings ?? []).map((o) => o.id));
  let n = (plan.openings ?? []).length + 1;
  while (taken.has(`o${n}`)) n++;
  return { plan: { ...plan, openings: [...(plan.openings ?? []), { id: `o${n}`, room: roomId, side, t, kind }] }, id: `o${n}` };
}
/** An opening made the next thing (pure): a window a door, a door gone (OPENING_CYCLE). */
export const withOpeningTurned = (plan, id) => ({ ...plan, openings: (plan.openings ?? []).flatMap((o) => { if (o.id !== id) return [o]; const { as, ...rest } = o, next = OPENING_CYCLE[o.kind]; void as; return next ? [{ ...rest, kind: next }] : []; }) });
/** An opening slid along its side (pure): `t` from one corner to the other. */
export const withOpeningSlid = (plan, id, t) => ({ ...plan, openings: (plan.openings ?? []).map((o) => (o.id === id ? { ...o, t: clamp(num(t, 0.5), 0, 1) } : o)) });
/** A building's style or roof changed (pure): `patch` `{ style?, roof? }`; every building's when `gid` is null. */
export const withGroup = (plan, gid, patch) => ({ ...plan, groups: Object.fromEntries(Object.entries(plan.groups ?? {}).map(([k, g]) => [k, gid == null || k === gid ? { ...g, ...patch } : g])) });
/** A room made something else (pure): furnished afresh for it when `refurnish`. */
export const withKind = (plan, id, kind, { refurnish = true, seed = 1 } = {}) => (PLAN_KINDS[kind] ? { ...plan, rooms: plan.rooms.map((r) => (r.id === id ? { ...r, kind, ...(refurnish ? { items: itemsFor(kind, r, seed) } : {}) } : r)) } : plan);
/** A thing in a room changed (pure): `patch` its fields. */
export const withItem = (plan, roomId, itemId, patch) => ({ ...plan, rooms: plan.rooms.map((r) => (r.id === roomId ? { ...r, items: r.items.map((it) => (it.id === itemId ? { ...it, ...patch } : it)) } : r)) });
/** A thing taken out of a room (pure). */
/**
 * A room's floor picked on its own (pure): `value` '' its building's again, "own:<url>" a picture of the GM's laid over its
 * building's floor, else one of the floors a style offers. (Roi's ask: a floor for each room, not only each building.)
 */
export const withRoomFloor = (plan, id, value = '') => ({ ...plan, rooms: plan.rooms.map((r) => {
  if (r.id !== id) return r;
  const { floor, floorImage, ...rest } = r, v = String(value ?? '');
  if (v.startsWith('own:')) { const image = picture(v.slice(4)); return image ? { ...rest, ...(floor ? { floor } : {}), floorImage: image } : r; }
  return FLOOR_SET.has(v) ? { ...rest, floor: v } : rest;
}) });

export const withoutItem = (plan, roomId, itemId) => withoutItems(plan, roomId, [itemId]);
/** Things taken out of a room (pure); a group left with one thing is no group. */
export const withoutItems = (plan, roomId, ids) => onItems(plan, roomId, (items) => items.filter((it) => !ids.includes(it.id)));

// ---- Piles and groups (Roi: "put things over each other like a pile of crates etc and option to groups together to
// move them together"). A thing's `lift` is how high in its pile it lies; things sharing a `bunch` are one group:
// picked, moved and turned together. A group stays inside its room.
const onItems = (plan, roomId, fn) => ({ ...plan, rooms: plan.rooms.map((r) => (r.id === roomId ? { ...r, items: bunchesKept(fn(r.items, r)) } : r)) });
/** A room's things with every group of one let go (pure). */
export function bunchesKept(items) {
  const n = new Map();
  for (const it of items) if (it.bunch) n.set(it.bunch, (n.get(it.bunch) ?? 0) + 1);
  return items.map((it) => { if (!it.bunch || n.get(it.bunch) > 1) return it; const { bunch: _, ...rest } = it; return rest; });
}
/** The things of a group in a room, in the room's order (pure). */
export const bunchOf = (room, bunch) => (bunch ? room.items.filter((it) => it.bunch === bunch) : []);
// Whether two things' boxes lie over one another, a little in from their edges.
const across = (b) => Math.abs(Math.round(num(b.turn) / (Math.PI / 2))) % 2 === 1;
const lieOver = (a, b) => { const aw = across(a) ? a.h : a.w, ah = across(a) ? a.w : a.h, bw = across(b) ? b.h : b.w, bh = across(b) ? b.w : b.h; return Math.abs(a.x - b.x) < (aw + bw) / 2 - 0.1 && Math.abs(a.y - b.y) < (ah + bh) / 2 - 0.1; };
/** The things a thing lies over (pure): lower in the pile, under it; `sizeOf(it, room)` an FA piece's [w, h] or null. */
export const itemsUnder = (room, it, sizeOf = () => null) => { const b = itemBox(room, it, sizeOf(it, room)); return room.items.filter((o) => o.id !== it.id && (o.lift ?? 0) < (it.lift ?? 0) && lieOver(b, itemBox(room, o, sizeOf(o, room)))); };
/** The things lying over a thing (pure): higher in the pile, on it. */
export const itemsOn = (room, it, sizeOf = () => null) => { const b = itemBox(room, it, sizeOf(it, room)); return room.items.filter((o) => o.id !== it.id && (o.lift ?? 0) > (it.lift ?? 0) && lieOver(b, itemBox(room, o, sizeOf(o, room)))); };
// How high the pile under a box goes (the highest lift of the things there, -1 with nothing there).
const topAt = (room, box, sizeOf, not = []) => Math.max(-1, ...room.items.filter((o) => !not.includes(o.id) && lieOver(box, itemBox(room, o, sizeOf(o, room)))).map((o) => o.lift ?? 0));
const lifted = (it, lift) => { const { lift: _, ...rest } = it; return lift > 0 ? { ...rest, lift: Math.min(lift, MOST_LIFT) } : rest; };
/** Things moved together by `dx, dy` squares (pure), the move cut short where one would leave the room. */
export const withItemsMoved = (plan, roomId, ids, dx, dy) => onItems(plan, roomId, (items, r) => {
  const mine = items.filter((it) => ids.includes(it.id));
  if (!mine.length) return items;
  const fx = clamp(num(dx) / r.w, -Math.min(...mine.map((it) => it.fx)), 1 - Math.max(...mine.map((it) => it.fx)));
  const fy = clamp(num(dy) / r.h, -Math.min(...mine.map((it) => it.fy)), 1 - Math.max(...mine.map((it) => it.fy)));
  return items.map((it) => (ids.includes(it.id) ? { ...it, fx: it.fx + fx, fy: it.fy + fy } : it));
});
/** Things turned a quarter together round their middle (pure); one thing turns where it stands. */
export const withItemsTurned = (plan, roomId, ids) => onItems(plan, roomId, (items, r) => {
  const mine = items.filter((it) => ids.includes(it.id));
  if (!mine.length) return items;
  const at = (it) => [r.x + it.fx * r.w, r.y + it.fy * r.h], cx = mine.reduce((a, it) => a + at(it)[0], 0) / mine.length, cy = mine.reduce((a, it) => a + at(it)[1], 0) / mine.length;
  return items.map((it) => {
    if (!ids.includes(it.id)) return it;
    const [x, y] = at(it), nx = cx - (y - cy), ny = cy + (x - cx);
    return { ...it, fx: clamp((nx - r.x) / r.w, 0, 1), fy: clamp((ny - r.y) / r.h, 0, 1), turn: num(it.turn) + Math.PI / 2 };
  });
});
/** Things made one group (pure): `{ plan, id }`, no id for fewer than two. A thing leaves the group it was in. */
export function withBunch(plan, roomId, ids) {
  const r = plan.rooms.find((x) => x.id === roomId), mine = r ? r.items.filter((it) => ids.includes(it.id)) : [];
  if (mine.length < 2) return { plan, id: null };
  let n = 1;
  while (r.items.some((it) => it.bunch === `b${n}`)) n++;
  const id = `b${n}`;
  return { plan: onItems(plan, roomId, (items) => items.map((it) => (ids.includes(it.id) ? { ...it, bunch: id } : it))), id };
}
/** A group let go (pure): its things picked one by one again. */
export const withoutBunch = (plan, roomId, bunch) => onItems(plan, roomId, (items) => items.map((it) => { if (it.bunch !== bunch) return it; const { bunch: _, ...rest } = it; return rest; }));
/** A thing put on top of the pile at `onto` (pure), where it stands; with no `onto`, back on the floor. */
export const withItemOnTop = (plan, roomId, id, onto = null, sizeOf = () => null) => onItems(plan, roomId, (items, r) => {
  const it = items.find((x) => x.id === id), o = onto ? items.find((x) => x.id === onto) : null;
  if (!it) return items;
  const lift = o ? topAt({ ...r, items }, itemBox(r, o, sizeOf(o, r)), sizeOf, [id]) + 1 : 0;
  return items.map((x) => (x.id === id ? lifted(x, lift) : x));
});
/** A thing laid one higher or lower in its pile (pure). */
export const withLift = (plan, roomId, id, by) => onItems(plan, roomId, (items) => items.map((x) => (x.id === id ? lifted(x, (x.lift ?? 0) + Math.sign(num(by))) : x)));
/**
 * Another of a thing put on top of it (pure), a little askew so the pile shows from above, in its group if it has one:
 * `{ plan, id }`. `seed` sets how askew.
 */
export function withItemCopiedOnTop(plan, roomId, id, seed = 1, sizeOf = () => null) {
  const r = plan.rooms.find((x) => x.id === roomId), it = r?.items.find((x) => x.id === id);
  if (!it) return { plan, id: null };
  const rnd = seeded(seed), top = topAt(r, itemBox(r, it, sizeOf(it, r)), sizeOf);
  if (top + 1 > MOST_LIFT) return { plan, id: null };
  let n = r.items.length + 1;
  while (r.items.some((x) => x.id === `i${n}`)) n++;
  const copy = { ...it, id: `i${n}`, fx: clamp(it.fx + ((rnd() - 0.5) * 0.3) / r.w, 0, 1), fy: clamp(it.fy + ((rnd() - 0.5) * 0.3) / r.h, 0, 1), turn: num(it.turn) + (rnd() - 0.5) * 0.35, lift: top + 1 };
  return { plan: onItems(plan, roomId, (items) => [...items, copy]), id: copy.id };
}
/** A thing put in a room (pure): where it says, else somewhere free across the middle. Returns the plan and its id. */
export function withItemAdded(plan, roomId, item) {
  const room = plan.rooms.find((r) => r.id === roomId);
  if (!room) return { plan, id: null };
  let n = room.items.length + 1;
  while (room.items.some((it) => it.id === `i${n}`)) n++;
  const at = item.fx != null ? { fx: item.fx, fy: item.fy } : { fx: 0.5 + ((n * 0.37) % 0.6) - 0.3, fy: 0.5 + ((n * 0.53) % 0.5) - 0.25 };
  const made = cleanItem({ turn: 0, ...item, ...at, id: `i${n}` });
  if (!made) return { plan, id: null };
  return { plan: { ...plan, rooms: plan.rooms.map((r) => (r.id === roomId ? { ...r, items: [...r.items, made] } : r)) }, id: made.id };
}

/** A room's box with some of its sides pulled by `dx, dy` squares (pure): never smaller than LEAST_ROOM. */
export function resized(room, edges, dx, dy) {
  let { x, y, w, h } = room;
  if (edges.w) { const nx = Math.min(x + w - LEAST_ROOM, x + dx); w += x - nx; x = nx; }
  if (edges.e) w = Math.max(LEAST_ROOM, w + dx);
  if (edges.n) { const ny = Math.min(y + h - LEAST_ROOM, y + dy); h += y - ny; y = ny; }
  if (edges.s) h = Math.max(LEAST_ROOM, h + dy);
  return { x, y, w, h };
}

/**
 * What is under a point of the plan, in squares (pure), the topmost first: a wall two rooms share (`seg`), a door or window in an outside wall (`opening`),
 * a room's side or corner (`edges` { n, e, s, w }), a thing in a room (the smallest first, so a rug never hides what
 * stands on it), a room, or bare rock. `tol` how near a side counts, inside the room; `outside` how near from outside
 * it (small, so a drag on the rock just beside a room draws a new one). `sizeOf(item)` [w, h] in squares for a thing
 * laid as an FA piece.
 */
export function hitAt(plan, x, y, { tol = 0.22, outside = tol, sizeOf = () => null } = {}) {
  for (const s of sharedWalls(plan)) {
    const along = s.vert ? y : x, across = s.vert ? x : y;
    if (Math.abs(across - s.at) < tol && along > s.s0 && along < s.s1) return { type: 'wall', seg: s };
  }
  for (const run of wallRuns(plan)) {
    if (run.kind === 'wall' || !run.key?.startsWith('o:')) continue;
    const along = run.vert ? y : x, across = run.vert ? x : y;
    if (Math.abs(across - run.at) < Math.max(tol, outside) && along > run.s0 - 0.15 && along < run.s1 + 0.15) return { type: 'opening', opening: plan.openings.find((o) => `o:${o.id}` === run.key), run };
  }
  for (const r of [...plan.rooms].reverse()) {
    if (x < r.x - outside || x > r.x + r.w + outside || y < r.y - outside || y > r.y + r.h + outside) continue;
    const near = (d) => d > -outside && d < tol;
    const edges = { w: near(x - r.x), e: near(r.x + r.w - x), n: near(y - r.y), s: near(r.y + r.h - y) };
    if (edges.w || edges.e || edges.n || edges.s) return { type: 'edge', room: r, edges };
  }
  const items = plan.rooms.flatMap((r) => r.items.map((it) => {
    const b = itemBox(r, it, sizeOf(it, r)), across = Math.abs(Math.round(b.turn / (Math.PI / 2))) % 2 === 1;
    return { r, it, b, hw: Math.max(0.3, (across ? b.h : b.w) / 2), hh: Math.max(0.3, (across ? b.w : b.h) / 2) };
  })).sort((p, q) => (q.it.lift ?? 0) - (p.it.lift ?? 0) || p.hw * p.hh - q.hw * q.hh);
  for (const { r, it, b, hw, hh } of items) if (Math.abs(x - b.x) < hw && Math.abs(y - b.y) < hh) return { type: 'item', room: r, item: it };
  for (const r of [...plan.rooms].reverse()) if (x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h) return { type: 'room', room: r };
  return { type: 'bare' };
}

// A plain value with its keys in order, so the same document always reads the same.
const sorted = (v) => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v);
/** What a document is painted as (pure): one string for its data, so painting again can tell whether it changed. */
export const planSig = (doc) => { const { flags, ...rest } = doc ?? {}; const own = { ...(flags?.animater ?? {}) }; delete own.planSig; return JSON.stringify(sorted({ ...rest, own })); };

/**
 * What painting a plan again changes (pure), kind by kind ('Wall', 'Region', 'Tile'): `want` the documents the plan
 * paints now, `have` the ones the last painting left (each `{ id, flags }`, its signature kept in its flags). A document
 * painted from the same data is kept as it is — with whatever the GM did to it since, a door left open, a tile nudged
 * — and only the rest are taken away and made. Returns `{ [kind]: { remove: [ids], create: [docs], kept } }`, each made
 * one carrying its signature.
 */
export function planChanges(want = {}, have = {}) {
  const out = {};
  for (const kind of new Set([...Object.keys(want), ...Object.keys(have)])) {
    const left = new Map();
    for (const d of have[kind] ?? []) { const k = d?.flags?.animater?.planSig ?? `none:${d?.id}`; left.set(k, [...(left.get(k) ?? []), d.id]); }
    const create = [];
    let kept = 0;
    for (const doc of want[kind] ?? []) {
      const sig = doc.flags?.animater?.planSig ?? planSig(doc), ids = left.get(sig);
      if (ids?.length) { ids.pop(); kept++; continue; }
      create.push({ ...doc, flags: { ...doc.flags, animater: { ...(doc.flags?.animater ?? {}), planSig: sig } } });
    }
    out[kind] = { remove: [...left.values()].flat(), create, kept };
  }
  return out;
}

/**
 * The scene's Levels a plan with storeys paints onto (pure): `levels` the scene's (`{ id, elevation, flags }`), `need`
 * the storeys the plan has. The ground storey is the Level marked so, else the one that holds elevation 0 (not one of
 * ours above or below), else the one viewed, else the first. Upstairs starts where the ground storey's Level ends; a cellar ends where the ground storey starts, dark. A Level of ours already there is used again.
 * (Upstairs stands on its own, dark round it: the ground's floors are drawn only on the ground's Level.)
 * A Level of the GM's own just above or below the ground's is used for that storey (`adopt`, to be marked).
 * Returns `{ ground, ids: { [storey]: id }, create: [level docs], adopt: [{ id, storey }] }`; a made one's id comes from its flag.
 */
export function storeyLevels(levels = [], { need = [], current = null, distance = 5 } = {}) {
  const list = Array.isArray(levels) ? levels : [], mark = (l) => l?.flags?.animater?.storey;
  const free = list.filter((l) => mark(l) !== 1 && mark(l) !== -1);
  const holds0 = (l) => (l.elevation?.bottom ?? -Infinity) <= 0 && 0 < (l.elevation?.top ?? Infinity);
  const ground = list.find((l) => mark(l) === 0) ?? free.find(holds0) ?? free.find((l) => l.id === current) ?? free[0] ?? null;
  const fin = (v, d) => (Number.isFinite(v) ? v : d), h = Math.max(1, num(distance, 5)) * 2;
  const bottom = fin(ground?.elevation?.bottom, 0), top = fin(ground?.elevation?.top, bottom + h);
  const ids = { 0: ground?.id ?? null }, create = [], adopt = [];
  // (A Level of the GM's own just above the ground storey's is its upstairs, the nearest below its cellar.)
  const theirs = (st) => free.filter((l) => l !== ground && (st === 1 ? fin(l.elevation?.bottom, -Infinity) >= top : fin(l.elevation?.top, Infinity) <= bottom))
    .sort((p, q) => (st === 1 ? fin(p.elevation?.bottom, 0) - fin(q.elevation?.bottom, 0) : fin(q.elevation?.top, 0) - fin(p.elevation?.top, 0)))[0] ?? null;
  for (const st of new Set(need)) {
    if (st !== 1 && st !== -1) continue;
    const have = list.find((l) => mark(l) === st) ?? theirs(st);
    if (have) { ids[st] = have.id; if (mark(have) !== st) adopt.push({ id: have.id, storey: st }); continue; }
    create.push(st === 1
      ? { name: 'Upstairs', elevation: { bottom: top, top: top + h }, background: { color: '#2a2622' }, flags: { animater: { storey: 1, built: true } } }
      : { name: 'Cellar', elevation: { bottom: bottom - h, top: bottom }, background: { color: '#1c1a17' }, flags: { animater: { storey: -1, built: true } } });
  }
  return { ground, ids, create, adopt };
}

/** The plan as one storey sees it (pure): only that storey's rooms, so picking, drawing and walls are of it alone. */
export const onStorey = (plan, storey = 0) => ({ ...plan, rooms: plan.rooms.filter((r) => storeyOf(r) === storey) });
/** The stairs seen on a storey (pure): all of them from the ground, only its own from above or below. */
export const stairsOn = (plan, storey = 0) => (plan.stairs ?? []).filter((st) => !storey || st.to === storey);
/** The stairs at a square seen from a storey (pure), or null. */
export const stairsAt = (plan, x, y, storey = 0) => stairsOn(plan, storey).find((st) => stairSquares(st).some(([sx, sy]) => Math.floor(x) === sx && Math.floor(y) === sy)) ?? null;
/** Stairs put in at a square (pure), up (1) or down (-1): `{ plan, id }`, no id where they cannot stand there. */
export function withStairs(plan, x, y, to) {
  const sx = Math.floor(num(x, -1)), sy = Math.floor(num(y, -1)), dir = to === -1 ? -1 : 1, stairs = plan.stairs ?? [];
  if (stairs.length >= MOST_STAIRS || !flightFits(plan, { id: null, x: sx, y: sy, to: dir })) return { plan, id: null };
  let n = stairs.length + 1, id = `st${n}`;
  while (stairs.some((st) => st.id === id)) id = `st${++n}`;
  return { plan: { ...plan, stairs: [...stairs, { id, x: sx, y: sy, to: dir }] }, id };
}
/** Stairs moved to another square (pure), where they can stand; else the plan as it was. */
export function withStairsMoved(plan, id, x, y) {
  const st = (plan.stairs ?? []).find((s) => s.id === id), sx = Math.floor(num(x, -1)), sy = Math.floor(num(y, -1));
  if (!st || (st.x === sx && st.y === sy) || !flightFits(plan, { ...st, x: sx, y: sy })) return plan;
  return { ...plan, stairs: plan.stairs.map((s) => (s.id === id ? { ...s, x: sx, y: sy } : s)) };
}
/** Stairs turned a quarter (pure): the way they rise, from north round to west. */
const turnedTo = (st, turn) => { const { turn: _, ...rest } = st; return turn ? { ...rest, turn } : rest; };
const shortFlight = (st) => { const { len: _, ...rest } = st; return rest; };
/** Stairs turned a quarter (pure): the way they rise, from north round to west; a long flight to the next way it fits. */
export const withStairsTurned = (plan, id) => {
  const st = (plan.stairs ?? []).find((s) => s.id === id);
  if (!st) return plan;
  const ways = [1, 2, 3].map((k) => turnedTo(st, ((st.turn ?? 0) + k) % 4)), next = st.len === 2 ? ways.find((w) => flightFits(plan, w)) : ways[0];
  return next ? { ...plan, stairs: plan.stairs.map((s) => (s.id === id ? next : s)) } : plan;
};
/** A flight made two squares long, or a square again (pure); long only where it fits, turned the first way it does. */
export const withStairsLength = (plan, id) => {
  const st = (plan.stairs ?? []).find((s) => s.id === id);
  if (!st) return plan;
  const next = st.len === 2 ? shortFlight(st) : [0, 1, 2, 3].map((k) => turnedTo({ ...st, len: 2 }, ((st.turn ?? 0) + k) % 4)).find((w) => flightFits(plan, w));
  return next ? { ...plan, stairs: plan.stairs.map((s) => (s.id === id ? next : s)) } : plan;
};
/** Stairs taken away (pure). */
export const withoutStairs = (plan, id) => ({ ...plan, stairs: (plan.stairs ?? []).filter((s) => s.id !== id) });

/** How many buildings a built map gives an upstairs, or a cellar: none, some, most (a share of them). */
export const STOREY_AMOUNTS = Object.freeze({ none: 0, some: 0.35, most: 0.8 });
export const STOREY_AMOUNT_LABELS = Object.freeze({ none: 'None', some: 'Some buildings', most: 'Most buildings' });
const seeded = (seed) => { let a = (Number(seed) >>> 0) || 1; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

/**
 * A built map's buildings given upstairs rooms and cellars (pure), by the same seed: `upstairs`, `cellars` each one of
 * STOREY_AMOUNTS. Upstairs is the biggest box of a building's ground rooms, cut into rooms (an inn's into bedrooms, a
 * house's a loft and a bedroom when it is long), windows in its outside walls, stairs up in a corner. A cellar is
 * under the building's biggest room — an inn's a wine cellar, a house's a storeroom — with stairs down. A building with
 * no roof (a cave, a dungeon) or one that has storeys already is left as it is.
 */
export function withStoreys(raw, { upstairs = 'none', cellars = 'none', seed = 1 } = {}) {
  const plan = cleanPlan(raw), up = STOREY_AMOUNTS[upstairs] ?? 0, down = STOREY_AMOUNTS[cellars] ?? 0;
  if (!up && !down) return plan;
  const rnd = seeded(seed), rooms = [...plan.rooms], openings = [...plan.openings], stairs = [...plan.stairs];
  let next = plan.next;
  const add = (room) => { rooms.push(room); return room; };
  // (A room upstairs has candles burning in it, a light of their own: no hearth up there, and at night it is dark.)
  const LIT = new Set(['candles', 'brazier', 'hearth', 'lampPost']);
  const lit = (items) => (items.some((it) => LIT.has(it.what)) ? items : [...items, { id: `i${items.length + 1}`, what: 'candles', fx: 0.82, fy: 0.18, turn: 0 }]);
  // (A square for stairs with nothing standing on it on either storey: a corner first, else anywhere in the box.)
  const busy = (x, y, to) => rooms.some((r) => (storeyOf(r) === 0 || storeyOf(r) === to) && x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h && r.items.some((it) => { const b = itemBox(r, it); return Math.abs(b.x - (x + 0.5)) < b.w / 2 + 0.25 && Math.abs(b.y - (y + 0.5)) < b.h / 2 + 0.25; }));
  // (Where every square is furnished, what stands on the stairs' square is taken out on both storeys; and a rug in a room
  // with stairs, which laid as FA's piece is bigger than ours and would lie over them.)
  const clearUnder = (x, y, to) => rooms.forEach((r, i) => {
    if ((storeyOf(r) !== 0 && storeyOf(r) !== to) || !(x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h)) return;
    const items = r.items.filter((it) => { if (DECOR_KINDS[it.what]?.flat) return false; const b = itemBox(r, it); return !(Math.abs(b.x - (x + 0.5)) < b.w / 2 + 0.25 && Math.abs(b.y - (y + 0.5)) < b.h / 2 + 0.25); });
    if (items.length !== r.items.length) rooms[i] = { ...r, items };
  });
  const freeSquare = (b, taken, to) => {
    const corners = [[b.x + b.w - 1, b.y + b.h - 1], [b.x, b.y + b.h - 1], [b.x + b.w - 1, b.y], [b.x, b.y]], all = [];
    for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) all.push([x, y]);
    return [...corners, ...all].find(([x, y]) => !taken.has(`${x},${y}`) && !busy(x, y, to)) ?? corners.find(([x, y]) => !taken.has(`${x},${y}`)) ?? null;
  };
  // (A long flight, two free squares in a row inside one room on both storeys, corners first; else a square.)
  const flightIn = (b, taken, to) => {
    const corners = [[b.x + b.w - 1, b.y + b.h - 1], [b.x, b.y + b.h - 1], [b.x + b.w - 1, b.y], [b.x, b.y]], all = [];
    for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) all.push([x, y]);
    const now = { ...plan, rooms, stairs };
    for (const [x, y] of [...corners, ...all]) for (const turn of [0, 1, 2, 3]) {
      const st = { id: null, x, y, to, len: 2, ...(turn ? { turn } : {}) }, sq = stairSquares(st);
      if (sq.every(([qx, qy]) => qx >= b.x && qy >= b.y && qx < b.x + b.w && qy < b.y + b.h && !taken.has(`${qx},${qy}`) && !busy(qx, qy, to)) && flightFits(now, st)) return st;
    }
    const spot = freeSquare(b, taken, to);
    return spot ? { id: null, x: spot[0], y: spot[1], to } : null;
  };
  const putFlight = (st, id, taken) => { for (const [x, y] of stairSquares(st)) { clearUnder(x, y, st.to); taken.add(`${x},${y}`); } const { id: _, ...rest } = st; stairs.push({ id, ...rest }); };
  for (const [gid, group] of Object.entries(plan.groups)) {
    const ground = plan.rooms.filter((r) => r.group === gid && !storeyOf(r));
    const wantUp = rnd() < up, wantDown = rnd() < down;
    if (!ground.length || !group.roof || group.style?.roof === NO_ROOF || plan.rooms.some((r) => r.group === gid && storeyOf(r))) continue;
    const inn = ground.some((r) => r.kind === 'tavern'), taken = new Set();
    if (wantUp) {
      const box = roofBoxes(ground).sort((p, q) => q.w * q.h - p.w * p.h)[0];
      if (box && box.w >= 3 && box.h >= 3) {
        const long = Math.max(box.w, box.h), across = box.w >= box.h, n = Math.max(1, Math.min(inn ? Math.floor(long / 3) : long >= 7 ? 2 : 1, 4));
        const step = Math.floor(long / n), made = [];
        for (let i = 0; i < n; i++) {
          const a = i * step, len = i === n - 1 ? long - a : step;
          const part = across ? { x: box.x + a, y: box.y, w: len, h: box.h } : { x: box.x, y: box.y + a, w: box.w, h: len };
          const id = `r${next++}`;
          made.push(add({ id, kind: 'bedroom', ...part, group: gid, storey: 1, label: inn ? 'Bedroom' : i === 0 && n > 1 ? 'Loft' : n === 1 ? 'Loft' : 'Bedroom', items: lit(itemsFor('bedroom', part, (Number(seed) + next * 31) % 9973)) }));
        }
        // Windows in its outside walls: each room's sides that lie on the box's edge.
        for (const r of made) for (const side of SIDES) {
          const [vert, at] = sidesOf(r)[side], edge = vert ? at === box.x || at === box.x + box.w : at === box.y || at === box.y + box.h;
          if (edge && (vert ? r.h : r.w) >= 2) openings.push({ id: `o${openings.length + 1}w${r.id}`, room: r.id, side, t: 0.5, kind: 'window' });
        }
        const flight = flightIn(box, taken, 1);
        if (flight) putFlight(flight, `st${stairs.length + 1}${gid}`, taken);
      }
    }
    if (wantDown) {
      const big = [...ground].sort((p, q) => q.w * q.h - p.w * p.h)[0], id = `r${next++}`;
      add({ id, kind: 'storeroom', x: big.x, y: big.y, w: big.w, h: big.h, group: gid, storey: -1, label: inn ? 'Wine cellar' : 'Cellar', items: itemsFor('storeroom', big, (Number(seed) + next * 17) % 9973) });
      const flight = flightIn(big, taken, -1);
      if (flight) putFlight(flight, `st${stairs.length + 1}${gid}d`, taken);
    }
  }
  return cleanPlan({ ...plan, rooms, openings, stairs, next });
}
