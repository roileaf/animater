// House styles: one look for a whole place, laid on a building with one click (pure).
//
// Walls, roof, door, windows, floor and road were each picked on their own mode of the Structures tab, so making a
// village of one kind meant six choices made again for every house (Roi, on a mapping module that paints a whole
// building from one window: "can we take inspiration from this and improve our mapmaking?"). A style is those six
// choices kept together, with how long the place has stood. Dressing a building with one changes what is already
// there — the material its walls are painted in, the leaf in each doorway, the window in each opening, its roof and
// its floor — and moves nothing: the walls stay where they were drawn, so vision and doors are as they were.
//
// Nothing here talks to Foundry. Plain records in (a wall's `{ _id, door, flags }`, the scene's roofs list, a region's
// `{ _id, flags }`), plain changes out, each with what it was before so the step can be taken back.

import { WALL_MATERIAL_CHOICES, WALL_MATERIAL_IDS } from '../motion/wall-paint.mjs';
import { ROOF_CHOICES, ROOF_IDS, formFits } from '../motion/roof-paint.mjs';
import { DOOR_CHOICES, DOOR_IDS } from '../motion/door-paint.mjs';
import { WINDOW_CHOICES, WINDOW_IDS } from '../motion/window-paint.mjs';
import { TEXTURE_STYLES } from '../motion/region-steps.mjs';
import { floorColour, floorName } from '../regions/floor-detect.mjs';
import { PATH_KINDS } from './path-lay.mjs';
import { FA_WOODS, FA_STONES, FA_METALS } from './fa-things.mjs';

/** The parts a style is made of, in the order the window lists them. */
export const STYLE_PARTS = Object.freeze(['walls', 'roof', 'door', 'window', 'floor', 'path']);
export const PART_NAMES = Object.freeze({ walls: 'Walls', roof: 'Roof', door: 'Door', window: 'Window', floor: 'Floor', path: 'Road' });
/** What a picture of the GM's own is kept as (own-art.mjs `what`), for the parts that can be one. */
export const PART_OWN_ART = Object.freeze({ walls: 'wall', roof: 'roof', door: 'door', window: 'window' });
/**
 * What the things in the rooms are made of, where they are laid with Forgotten Adventures' pieces (fa-things.mjs):
 * the wood, the stone and the metal, and whether they are kept or worn. FA names every piece by these, so one choice
 * here picks the variant of every chest, table and altar. Roi: "we can integrate it with the style window too".
 */
export const FURNISH_PARTS = Object.freeze(['wood', 'stone', 'metal', 'upkeep']);
export const FURNISH_NAMES = Object.freeze({ wood: 'Wood', stone: 'Stone', metal: 'Metal', upkeep: 'Upkeep' });
const TONE_BASE = { Dark: '#4a3424', Light: '#b8956a', Red: '#7a3a2a', Walnut: '#5e4030', Ashen: '#8a8478', Slate: '#5a6068', Earthy: '#7a6a52', Redrock: '#8a4a3a', Sandstone: '#c8a878', Volcanic: '#3a3434', Marble: '#e0dcd4', Gray: '#7a7c80', Rusty: '#8a5a3a', Brass: '#b89a4a', Gold: '#d8b040' };
export const FURNISH_CHOICES = Object.freeze({
  wood: Object.freeze(FA_WOODS.map((id) => ({ id, label: id, base: TONE_BASE[id] }))),
  stone: Object.freeze(FA_STONES.map((id) => ({ id, label: id, base: TONE_BASE[id] }))),
  metal: Object.freeze(FA_METALS.map((id) => ({ id, label: id === 'Gray' ? 'Iron' : id, base: TONE_BASE[id] }))),
  upkeep: Object.freeze([{ id: 'kept', label: 'Kept', base: '#9a8a6a' }, { id: 'worn', label: 'Worn', base: '#5a4e3e' }]),
});
const FURNISH_KNOWN = { wood: FA_WOODS, stone: FA_STONES, metal: FA_METALS, upkeep: ['kept', 'worn'] };
/** A style's furniture made sound (pure): every part one FA names, else `base`'s. */
export const cleanFurnish = (raw, base) => Object.fromEntries(FURNISH_PARTS.map((p) => [p, FURNISH_KNOWN[p].includes(raw?.[p]) ? raw[p] : base[p]]));
/** A furniture part's name as the window shows it (pure). */
export const furnishLabel = (part, v) => FURNISH_CHOICES[part]?.find((c) => c.id === v)?.label ?? String(v ?? '');

/** A roofless style (a cave hold): dressing takes the roof off, and lays none. */
export const NO_ROOF = 'none';

// The floors a building is laid with, each in one of its patterns: "floor:pattern".
const FLOOR_SET = ['wood', 'stone', 'dirt', 'sand', 'pebbles', 'mud'];
const FLOOR_IDS = FLOOR_SET.flatMap((f) => (TEXTURE_STYLES[f] ?? []).map(([p]) => `${f}:${p}`));
// The roads: the ground a road is laid as. A fence or a river is not a road a style can turn a road into.
const ROAD_IDS = Object.keys(PATH_KINDS).filter((id) => PATH_KINDS[id].type === 'floor');

/** Every choice each part offers: `{ id, label, base }`, `base` its colour where it has one. */
export const PART_CHOICES = Object.freeze({
  walls: Object.freeze(WALL_MATERIAL_CHOICES.map(({ id, label, base }) => ({ id, label, base }))),
  roof: Object.freeze([{ id: NO_ROOF, label: 'No roof', base: '#2a2620' }, ...ROOF_CHOICES.map(({ id, label, base }) => ({ id, label, base }))]),
  door: Object.freeze(DOOR_CHOICES.map(({ id, label, base }) => ({ id, label, base }))),
  window: Object.freeze(WINDOW_CHOICES.map(({ id, label }) => ({ id, label, base: '#5a5246' }))),
  floor: Object.freeze(FLOOR_IDS.map((id) => { const [f, p] = id.split(':'); return { id, label: `${(TEXTURE_STYLES[f].find(([k]) => k === p) ?? [p, p])[1]}`, group: floorName(f), base: floorColour(f) }; })),
  path: Object.freeze(ROAD_IDS.map((id) => ({ id, label: PATH_KINDS[id].label, base: floorColour(PATH_KINDS[id].floor) }))),
});
const KNOWN = { walls: WALL_MATERIAL_IDS, roof: [NO_ROOF, ...ROOF_IDS], door: DOOR_IDS, window: WINDOW_IDS, floor: FLOOR_IDS, path: ROAD_IDS };

/** How long a place has stood, as the Structures tab says it. */
export const ageWord = (v) => (v < 0.05 ? 'new' : v < 0.5 ? 'weathered' : v < 0.85 ? 'old' : 'falling in');

/** Ours: the styles that come with the module. */
export const HOUSE_STYLES = Object.freeze([
  { id: 'cottage', name: 'Village cottage', walls: 'timber', roof: 'thatch', door: 'planks', window: 'shutterWindow', floor: 'wood:planks', path: 'road', age: 0.2, furnish: { wood: 'Light', stone: 'Earthy', metal: 'Gray', upkeep: 'kept' } },
  { id: 'keep', name: 'Stone keep', walls: 'dressed', roof: 'slate', door: 'banded', window: 'arrowWindow', floor: 'stone:flagstones', path: 'street', age: 0.1, furnish: { wood: 'Dark', stone: 'Slate', metal: 'Gray', upkeep: 'kept' } },
  { id: 'town', name: 'Brick town', walls: 'brick', roof: 'tile', door: 'planks', window: 'glassWindow', floor: 'wood:pale', path: 'street', age: 0, furnish: { wood: 'Walnut', stone: 'Redrock', metal: 'Brass', upkeep: 'kept' } },
  { id: 'fort', name: 'Frontier fort', walls: 'palisade', roof: 'plank', door: 'planks', window: 'sillWindow', floor: 'dirt:earth', path: 'track', age: 0.3, furnish: { wood: 'Ashen', stone: 'Earthy', metal: 'Rusty', upkeep: 'kept' } },
  { id: 'desert', name: 'Desert town', walls: 'adobe', roof: 'canvas', door: 'hide', window: 'sillWindow', floor: 'sand:dunes', path: 'gravel', age: 0.2, furnish: { wood: 'Light', stone: 'Sandstone', metal: 'Brass', upkeep: 'kept' } },
  { id: 'ruin', name: 'Old ruin', walls: 'fieldstone', roof: 'turf', door: 'slab', window: 'brokenWindow', floor: 'dirt:cracked', path: 'track', age: 0.85, furnish: { wood: 'Ashen', stone: 'Earthy', metal: 'Rusty', upkeep: 'worn' } },
  { id: 'cave', name: 'Cave hold', walls: 'natural', roof: NO_ROOF, door: 'slab', window: 'barredWindow', floor: 'stone:cave', path: 'gravel', age: 0.4, furnish: { wood: 'Dark', stone: 'Volcanic', metal: 'Rusty', upkeep: 'worn' } },
  { id: 'chapel', name: 'Chapel', walls: 'dressed', roof: 'lead', door: 'iron', window: 'leadedWindow', floor: 'stone:marble', path: 'gravel', age: 0.15, furnish: { wood: 'Walnut', stone: 'Marble', metal: 'Gold', upkeep: 'kept' } },
].map((s) => Object.freeze({ ...s, furnish: Object.freeze(s.furnish) })));
/** The most styles a GM keeps of their own. */
export const MINE_MOST = 24;

const clean = (v, n = 400) => (typeof v === 'string' ? v.slice(0, n) : '');
const pic = (v) => (v && typeof v === 'object' && typeof v.cover === 'string' && v.cover ? { cover: clean(v.cover), as: clean(v.as, 24), name: clean(v.name, 60) } : null);
/** A part's choice: one of ours by id, or a picture of the GM's own `{ cover, as, name }` where the part can be one. */
const partOf = (part, v, fallback) => {
  if (PART_OWN_ART[part]) { const own = pic(v); if (own) return own; }
  return KNOWN[part].includes(v) ? v : fallback;
};

/** A style made sound (pure): every part one that exists, else the cottage's; a name; an age from 0 to 1. */
export function cleanStyle(raw = {}, base = HOUSE_STYLES[0]) {
  const s = raw && typeof raw === 'object' ? raw : {};
  const out = { id: clean(s.id, 40) || base.id, name: clean(s.name, 60).trim() || base.name };
  for (const part of STYLE_PARTS) out[part] = partOf(part, s[part], base[part]);
  const age = Number(s.age);
  out.age = Number.isFinite(age) ? Math.min(1, Math.max(0, Math.round(age * 100) / 100)) : base.age;
  out.furnish = cleanFurnish(s.furnish, base.furnish ?? HOUSE_STYLES[0].furnish);
  return out;
}
/** The GM's own styles, as kept in their flag (pure): sound ones only, each id once, at most MINE_MOST. */
export function mineList(raw) {
  const seen = new Set();
  return (Array.isArray(raw) ? raw : []).map((s) => cleanStyle(s)).filter((s) => s.id.startsWith('mine') && !seen.has(s.id) && seen.add(s.id)).slice(0, MINE_MOST);
}
/** A new style of the GM's own, saved from what is in the window (pure): the list with it added at the front. */
export function withMine(raw, style, name) {
  const list = mineList(raw), taken = new Set(list.map((s) => s.id));
  let n = 0, id = `mine${Date.now().toString(36)}`;
  while (taken.has(id)) id = `mine${Date.now().toString(36)}_${++n}`;
  return [cleanStyle({ ...style, id, name }), ...list].slice(0, MINE_MOST);
}
/** The GM's own styles as a file to keep or hand to another GM (pure): JSON text. A picture of theirs goes by its path, so it needs the same file where it is loaded. */
export function minePack(raw) {
  return JSON.stringify({ kind: 'animater-house-styles', v: 1, styles: mineList(raw) }, null, 2);
}
/**
 * Styles loaded from such a file, added to the GM's own (pure): `{ list, added, same, bad }`. One already kept, part for
 * part, is not kept twice; one whose id is taken by a different style comes in under a new id; a file that is not one of
 * these adds nothing. At most MINE_MOST are kept, the loaded ones first.
 */
export function mineFromPack(text, raw) {
  let data = null;
  try { data = JSON.parse(String(text ?? '')); } catch { /* not JSON */ }
  const list = mineList(raw);
  if (!data || data.kind !== 'animater-house-styles' || !Array.isArray(data.styles)) return { list, added: 0, same: 0, bad: true };
  const key = (st) => JSON.stringify({ ...st, id: '', name: '' }), have = new Set(list.map(key)), taken = new Set(list.map((st) => st.id));
  const fresh = [];
  let same = 0, n = 0;
  for (const one of data.styles) {
    if (!one || typeof one !== 'object') continue;
    const st = cleanStyle({ ...one, id: String(one.id ?? '').startsWith('mine') ? one.id : 'mine' });
    if (have.has(key(st))) { same++; continue; }
    let id = st.id;
    while (taken.has(id) || id === 'mine') id = `mine${Date.now().toString(36)}_${++n}`;
    taken.add(id); have.add(key(st)); fresh.push({ ...st, id, name: st.name || 'Loaded style' });
  }
  return { list: [...fresh, ...list].slice(0, MINE_MOST), added: fresh.length, same, bad: false };
}
const same = (a, b) => (a && typeof a === 'object' ? a.cover === b?.cover : a === b);
/** Which parts of `style` differ from the style it was picked as (pure); 'age' among them when that moved. */
export const changedParts = (style, from) => [...STYLE_PARTS.filter((p) => !same(style?.[p], from?.[p])), ...(FURNISH_PARTS.some((p) => style?.furnish?.[p] !== from?.furnish?.[p]) ? ['furnish'] : []), ...(Number(style?.age) !== Number(from?.age) ? ['age'] : [])];
/** A part's name as the window shows it (pure). */
export const partLabel = (part, v) => (v && typeof v === 'object' ? v.name || 'Your picture' : PART_CHOICES[part]?.find((c) => c.id === v)?.label ?? String(v ?? ''));

// What a wall's flags must become for the change to be exactly these values: undefined takes the key away. (`del`
// makes the deletion v14 wants, a ForcedDeletion; without one it is the older `-=` spelling, which v14 still reads.)
const flagsPatch = (id, values, del = null) => Object.fromEntries(Object.entries(values).map(([k, v]) => (v === undefined ? (del ? [`flags.${id}.${k}`, del()] : [`flags.${id}.-=${k}`, null]) : [`flags.${id}.${k}`, v])));
const read = (own, keys) => Object.fromEntries(keys.map((k) => [k, own?.[k] === undefined ? undefined : own[k]]));

/**
 * The walls of a building dressed in a style (pure): `[{ _id, before, after }]`, each side an update for that wall.
 * Only painted walls are dressed (a wall the map came with has no material of ours to change). A doorway takes the
 * style's door, an opening with a window in it the style's window, and every wall the material and the years.
 */
export function dressWalls(walls = [], style, { id = 'animater', styleId = null, del = null } = {}) {
  const s = cleanStyle(style), out = [];
  for (const w of walls) {
    const own = w?.flags?.[id];
    if (!w?._id || !WALL_MATERIAL_IDS.includes(own?.material)) continue;
    const want = { age: s.age, houseStyle: styleId ?? undefined };
    if (typeof s.walls === 'object') { want.cover = s.walls.cover; want.material = WALL_MATERIAL_IDS.includes(s.walls.as) ? s.walls.as : own.material; }
    else { want.material = s.walls; want.cover = undefined; }
    if (Number(w.door) > 0 && own.door) {
      if (typeof s.door === 'object') { want.doorCover = s.door.cover; }
      else { want.door = s.door; want.doorCover = undefined; }
    }
    if (own.window) {
      if (typeof s.window === 'object') { want.windowCover = s.window.cover; }
      else { want.window = s.window; want.windowCover = undefined; }
    }
    const keys = Object.keys(want), before = read(own, keys);
    if (keys.every((k) => before[k] === want[k])) continue;
    out.push({ _id: w._id, before: flagsPatch(id, before, del), after: flagsPatch(id, want, del) });
  }
  return out;
}

/**
 * The scene's roofs with the ones over a building dressed in a style (pure). `ids` the roofs over it; `box` the
 * building, which gets a roof if it had none and the style has one (`newId` names it). A roofless style takes them off.
 */
export function dressRoofs(roofs = [], { ids = [], box = null, newId = null, grid = 100, styleId = null } = {}, style) {
  const s = cleanStyle(style), mine = new Set(ids), list = Array.isArray(roofs) ? roofs : [];
  if (s.roof === NO_ROOF) return list.filter((r) => !mine.has(r?.id));
  const own = typeof s.roof === 'object' ? s.roof : null;
  const kind = own ? (ROOF_IDS.includes(own.as) ? own.as : 'tile') : s.roof, material = typeof s.walls === 'object' ? (WALL_MATERIAL_IDS.includes(s.walls.as) ? s.walls.as : 'timber') : s.walls;
  const dressed = (r) => { const { cover, houseStyle, ...rest } = r; void cover; void houseStyle; return { ...rest, kind, age: s.age, material, ...(own ? { cover: own.cover } : {}), ...(styleId ? { houseStyle: styleId } : {}) }; };
  const out = list.map((r) => (mine.has(r?.id) ? dressed(r) : r));
  if (!mine.size && box && box.w > 0 && box.h > 0 && newId) {
    const room = { x: Math.round(box.x), y: Math.round(box.y), w: Math.round(box.w), h: Math.round(box.h) };
    out.push(dressed({ id: newId, ...room, chimney: null, dressed: false, tint: null, hangs: 'garlands', round: !!box.round && formFits('cone', room, { grid }) }));
  }
  return out;
}

/** A floor region's flags for a style's floor (pure): the update, and what it undoes to. */
export function dressFloor(region, style, { id = 'animater', styleId = null, whole = false, del = null } = {}) {
  const s = cleanStyle(style), own = region?.flags?.[id] ?? {}, [floor, pattern] = s.floor.split(':');
  const want = { floor, texture: 'on', textureImage: undefined, houseStyle: styleId ?? undefined, houseWhole: whole || undefined };
  const keys = Object.keys(want), before = read(own, keys);
  const styleKey = `flags.${id}.textureStyles.${floor}`, styleBefore = own.textureStyles?.[floor];
  return {
    _id: region?._id,
    before: { ...flagsPatch(id, before, del), [styleKey]: styleBefore ?? null, color: region?.color ?? floorColour(own.floor ?? floor) },
    after: { ...flagsPatch(id, want, del), [styleKey]: pattern, color: floorColour(floor) },
  };
}

/** A new floor region for a building or a room with none (pure): `loops` its outline, the biggest first. */
export function floorRegionData(loops = [], style, { id = 'animater', styleId = null, whole = false, name = 'Floor', elevation = null } = {}) {
  const s = cleanStyle(style), [floor, pattern] = s.floor.split(':');
  if (!loops.length) return null;
  return {
    name, color: floorColour(floor),
    shapes: loops.map((points, i) => ({ type: 'polygon', points: points.map((n) => Math.round(n)), hole: i > 0 })),
    ...(Number.isFinite(elevation) ? { elevation: { bottom: elevation } } : {}),
    flags: { [id]: { floor, texture: 'on', textureStyles: { [floor]: pattern }, stepEdgeOff: true, ...(styleId ? { houseStyle: styleId } : {}), ...(whole ? { houseWhole: true } : {}) } },
  };
}

/** Whether a region is a floor laid inside a building (pure): a painted floor, not the ground, a road or water. */
export const isBuildingFloor = (own) => !!own?.floor && own.floor !== 'water' && !own.wholeMap && !own.path && !own.decor && !own.height && !own.ramp;
/** Whether a road can be laid again as the style's road (pure): one drawn with the Paths tab, as ground. */
export const isRoad = (own) => !!own?.path && PATH_KINDS[own.path]?.type === 'floor' && Array.isArray(own.pathLine) && own.pathLine.length >= 2;

/**
 * How many buildings on this scene wear each style (pure): the floors dressed whole carry the style's id. A style
 * changed in the window and laid as it was is "custom", which counts as none.
 */
export function stylesInScene(regions = [], { id = 'animater' } = {}) {
  const n = new Map();
  for (const r of regions) { const own = r?.flags?.[id]; if (own?.houseWhole && own.houseStyle && own.houseStyle !== 'custom') n.set(own.houseStyle, (n.get(own.houseStyle) ?? 0) + 1); }
  return n;
}
