// A built map dressed in the GM's own pictures (pure).
//
// Build a map lays out a village or an inn in our own painted materials. A GM who has picked pictures of their own
// for walls, roofs, doors, windows and ground (own-art.mjs: the "Yours" rows of the Map painting bar) can have the
// builder deal those out over what it builds — and how it deals them is theirs to say: how much of the map, which
// pictures may be used, whether the whole map is alike or each building has its own, whether a picture only goes
// where our own kind would have been the same, and whether a building may be half theirs and half ours.
//
// (Roi, asked whether Build a map should use them: "yes but with randomization oiptions selected by the gm".)
//
// It works on the plan, before any document is made, and by the plan's own seed: the same seed and the same choices
// deal the same pictures to the same buildings on every computer.

import { PATH_KINDS } from './path-lay.mjs';
import { roofFor } from '../motion/roof-paint.mjs';
import { windowFor } from '../motion/window-paint.mjs';
import { DECOR_KINDS } from '../motion/decor-paint.mjs';
import { STANDS } from '../motion/tile-props.mjs';

/** What can be dressed, and how the pictures can be dealt. */
export const DRESS_SLOTS = Object.freeze(['wall', 'roof', 'door', 'window', 'floor', 'ground', 'water', 'decor']);
/** The kind of the GM's pictures a slot takes (own-art.mjs OWN_ART_KINDS): its own name, but a room's floor takes ground. */
export const SLOT_ART = Object.freeze({ floor: 'ground' });
export const slotArt = (slot) => SLOT_ART[slot] ?? slot;
export const DRESS_DEALS = Object.freeze([['map', 'Whole map alike'], ['building', 'Each building its own'], ['piece', 'Every piece']]);

const clamp01 = (v) => { const n = Number(v); return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0; };
// Mulberry32: small, and the same everywhere.
const rngOf = (seed) => { let a = (Number(seed) >>> 0) || 1; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

/**
 * The GM's choices, cleaned (pure). `raw` { much 0-1 (how many of the buildings), deal ('map', 'building' or 'piece'),
 * suit (a picture only where our own kind would have been the same), whole (a building all in their pictures or
 * none), pools { wall, roof, door, window, ground: [{ url, as }] } (the pictures that may be used), ours { slot: false }
 * (our own painted ones left out of that slot's mix; in it unless said otherwise) }.
 */
export function dressChoices(raw = {}) {
  const pools = {}, ours = {};
  for (const slot of DRESS_SLOTS) {
    const seen = new Set();
    pools[slot] = (Array.isArray(raw.pools?.[slot]) ? raw.pools[slot] : []).filter((p) => typeof p?.url === 'string' && p.url && !seen.has(p.url) && seen.add(p.url)).map((p) => ({ url: p.url.slice(0, 400), as: String(p.as ?? ''), ...(Number(p.size) > 0 ? { size: Math.min(12, Number(p.size)) } : {}) }));
    ours[slot] = raw.ours?.[slot] !== false;
  }
  return { much: clamp01(raw.much ?? 0), deal: DRESS_DEALS.some(([id]) => id === raw.deal) ? raw.deal : 'building', suit: raw.suit !== false, whole: raw.whole !== false, pools, ours };
}

/** Whether there is anything to deal at all (pure). */
export const dressOn = (dress) => !!dress && dress.much > 0 && DRESS_SLOTS.some((slot) => dress.pools?.[slot]?.length > 0);

/**
 * A plan with the GM's pictures dealt over it (pure): { plan, dressed (buildings given any picture), buildings }.
 * The plan is a new one; the one handed in is left as it was. A building takes a strip for its walls, roofing for its
 * roof (never a round tower's cone, which roofing cut into wedges does not suit), a leaf for its doors and a picture
 * for its windows; ground takes a ground picture where it is laid as the same floor (always: cobbles are never dealt
 * onto a meadow, whatever `suit` says).
 */
export function dressPlan(plan = {}, raw = {}, seed = plan.seed ?? 1) {
  const dress = dressChoices(raw), buildings = plan.buildings ?? [];
  if (!dressOn(dress)) return { plan, dressed: 0, buildings: buildings.length };
  const rnd = rngOf((Number(seed) >>> 0) * 40503 + 977), alike = new Map();
  // One of a slot's pictures for a thing of our kind `kind`: any that suits, our own among them where it may be; null
  // is ours. `once`: the same answer for that kind all over the map.
  const deal = (slot, kind, once) => {
    const fits = dress.pools[slot].filter((p) => !dress.suit || !p.as || !kind || p.as === kind);
    const from = [...fits.map((p) => p.url), ...(dress.ours[slot] && fits.length ? [null] : [])];
    if (!fits.length) return null;
    if (once) { const key = `${slot}|${kind}`; if (!alike.has(key)) alike.set(key, from[Math.floor(rnd() * from.length)]); return alike.get(key); }
    return from[Math.floor(rnd() * from.length)];
  };
  const whole = dress.deal === 'map', each = dress.deal === 'piece';
  let dressed = 0, held = 0;
  const chosenIds = new Set();
  const built = buildings.map((b) => {
    // (Every building draws, dressed or not, so that turning "how much" up or down does not reshuffle the rest.)
    const chosen = rnd() < dress.much, material = b.material ?? 'timber', roofed = b.roof !== false && !b.round;
    const wall = deal('wall', material, whole), roof = roofed ? deal('roof', b.roof?.kind ?? roofFor(material), whole) : null;
    const door = deal('door', '', whole), win = deal('window', windowFor(material), whole);
    const doors = (b.doors ?? []).map((d) => ({ d, pic: each ? deal('door', '', false) : door }));
    const windows = (b.windows ?? []).map((w) => ({ w, pic: each ? deal('window', w.kind ?? windowFor(material), false) : win }));
    if (!chosen) return b;
    chosenIds.add(b);
    // All theirs or none: its walls and (where it has one to cover) its roof both, or it is left as it was.
    // (`held`: the ones left as ours for want of a wall or roofing picture, so the GM is told why.)
    if (dress.whole && (!wall || (roofed && !roof))) { held++; return b; }
    if (!wall && !roof && !doors.some((x) => x.pic) && !windows.some((x) => x.pic)) return b;
    dressed++;
    return { ...b, ...(wall ? { cover: wall } : {}),
      ...(b.doors ? { doors: doors.map(({ d, pic }) => (pic ? { ...d, cover: pic } : d)) } : {}),
      ...(b.windows ? { windows: windows.map(({ w, pic }) => (pic ? { ...w, cover: pic } : w)) } : {}),
      ...(roof ? { roof: { ...(b.roof ?? {}), cover: roof } } : {}) };
  });
  // Ground: a picture where it is laid as that floor, one for each kind of floor all over the map unless every piece
  // is dealt on its own.
  const grounds = dress.pools.ground.map((p) => ({ url: p.url, floor: PATH_KINDS[p.as]?.floor ?? '' })).filter((p) => p.floor);
  const groundFor = (floor) => {
    const fits = grounds.filter((p) => p.floor === floor); if (!fits.length || floor === 'water') return null;
    const from = [...fits.map((p) => p.url), ...(dress.ours.ground ? [null] : [])];
    if (each) return from[Math.floor(rnd() * from.length)];
    const key = `ground|${floor}`; if (!alike.has(key)) alike.set(key, from[Math.floor(rnd() * from.length)]); return alike.get(key);
  };
  const laid = (p) => { const image = p?.floor ? groundFor(p.floor) : null; return image ? { ...p, image } : p; };
  // (Each of these deals by a draw of its own, so adding one leaves what the others dealt by the same seed as it was.)
  const own = (k) => rngOf((Number(seed) >>> 0) * 40503 + 977 + k * 7919);
  // A room's floor: in a building that wears the GM's pictures, a ground picture laid as the same floor where one suits.
  const floorRnd = own(1), floors = dress.pools.floor.map((p) => ({ url: p.url, floor: PATH_KINDS[p.as]?.floor ?? '' }));
  const floorFor = (floor) => {
    const fits = floors.filter((p) => !dress.suit || !p.floor || p.floor === floor); if (!fits.length) return null;
    const from = [...fits.map((p) => p.url), ...(dress.ours.floor ? [null] : [])];
    if (each) return from[Math.floor(floorRnd() * from.length)];
    const key = `floor|${floor}`; if (!alike.has(key)) alike.set(key, from[Math.floor(floorRnd() * from.length)]); return alike.get(key);
  };
  const floored = built.map((b, i) => {
    const was = buildings[i];
    if (!floors.length || !b.floor?.floor) return b;
    const chosen = chosenIds.has(was);
    const image = chosen ? floorFor(b.floor.floor) : null;
    if (!image) return b;
    if (b === was) dressed++;
    return { ...b, floor: { ...b.floor, image } };
  });
  // Water: a picture for its bed, one for all the map's water unless every piece is dealt on its own.
  const waterRnd = own(2), waters = dress.pools.water.map((p) => p.url);
  const waterFor = () => { const from = [...waters, ...(dress.ours.water ? [null] : [])]; if (each) return from[Math.floor(waterRnd() * from.length)]; if (!alike.has('water')) alike.set('water', from[Math.floor(waterRnd() * from.length)]); return alike.get('water'); };
  const water = waters.length && plan.water ? plan.water.map((w) => { const image = waterRnd() < dress.much ? waterFor() : null; return image ? { ...w, image } : w; }) : plan.water;
  // Decorations about the map (not those in a building, which are its rooms' things): some of them the GM's own
  // pictures instead, one that stands as high where that is asked (a rug for a rug, a cart for a cart's height).
  const decorRnd = own(3), mine = dress.pools.decor;
  const standOf = (k) => { const d = DECOR_KINDS[k]; return d?.flat ? 'flat' : (d?.height ?? 0.6) < 0.3 ? 'low' : (d?.height ?? 0.6) < 1.2 ? 'waist' : 'tall'; };
  const inside = (t) => buildings.some((b) => t.x >= b.x && t.x <= b.x + b.w && t.y >= b.y && t.y <= b.y + b.h);
  // On the water (a rowboat, a mooring post, anything a map floats): never swapped, or a crate goes sailing.
  const inPoly = (p, x, y) => { let c = false; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) { const yi = p[i + 1], yj = p[j + 1]; if ((yi > y) !== (yj > y) && x < ((p[j] - p[i]) * (y - yi)) / (yj - yi) + p[i]) c = !c; } return c; };
  const nearLine = (line, half, x, y) => { for (let i = 0; i + 3 < line.length; i += 2) { const [ax, ay, bx, by] = [line[i], line[i + 1], line[i + 2], line[i + 3]], dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy || 1, k = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l)); if (Math.hypot(ax + k * dx - x, ay + k * dy - y) <= half) return true; } return false; };
  const inShape = (sh, x, y) => !sh ? false : Array.isArray(sh.points) && sh.points.length >= 6 ? inPoly(sh.points, x, y)
    : sh.radiusX > 0 && sh.radiusY > 0 ? ((x - sh.x) / sh.radiusX) ** 2 + ((y - sh.y) / sh.radiusY) ** 2 <= 1
    : sh.width > 0 && sh.height > 0 ? x >= sh.x && y >= sh.y && x <= sh.x + sh.width && y <= sh.y + sh.height : false;
  const flat = (line) => (Array.isArray(line?.[0]) ? line.flat() : line ?? []);
  const onWater = (t) => (plan.water ?? []).some((w) => (w.line ? nearLine(flat(w.line), (Number(w.width) || 200) / 2, t.x, t.y) : (w.shapes ?? [w.shape]).some((sh) => inShape(sh, t.x, t.y))));
  const AFLOAT = new Set(['rowboat', 'mooringPost', 'dock']);
  const decorFor = (stand) => {
    const fits = mine.filter((p) => !dress.suit || !p.as || p.as === stand); if (!fits.length) return null;
    const from = [...fits, ...(dress.ours.decor ? [null] : [])];
    if (dress.deal !== 'map') return from[Math.floor(decorRnd() * from.length)];
    const key = `decor|${stand}`; if (!alike.has(key)) alike.set(key, from[Math.floor(decorRnd() * from.length)]); return alike.get(key);
  };
  let swapped = 0;
  const things = mine.length && plan.things ? plan.things.map((t) => {
    const k = DECOR_KINDS[t.kind];
    if (!k || k.tree || k.light || k.water || k.set === 'own' || AFLOAT.has(t.kind) || inside(t) || onWater(t) || !(decorRnd() < dress.much)) return t;
    const pic = decorFor(standOf(t.kind)); if (!pic) return t;
    swapped++;
    const flat = pic.as === 'flat';
    return { kind: flat ? 'ownArtFlat' : 'ownArt', art: pic.url, x: t.x, y: t.y, size: pic.size ?? 1, turn: t.turn ?? 0, high: STANDS[pic.as] ?? STANDS.waist };
  }) : plan.things;
  return { plan: { ...plan, buildings: floored, ...(water ? { water } : {}), ...(things ? { things } : {}), ...(plan.ground ? { ground: laid(plan.ground) } : {}), ...(plan.patches ? { patches: plan.patches.map(laid) } : {}), ...(plan.paths ? { paths: plan.paths.map(laid) } : {}) }, dressed, held, things: swapped, buildings: buildings.length };
}
