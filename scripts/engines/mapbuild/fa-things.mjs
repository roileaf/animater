// Forgotten Adventures pieces, sorted into things (pure).
//
// FA Nexus (Forgotten Adventures' own Foundry module) keeps a catalogue of every piece of art they make, and names
// each one by what it is and what it is made of: "Chest Wood Dark A 1x1", "Altar Stone Slate A 2x1", "Weapon Rack
// Metal Rusty A1 1x2". Read that way, the catalogue is a few thousand things, each in several materials. A room in the
// Plan view asks for a thing ("chest") and a house style says which wood, stone and metal the place is built of; this
// picks the piece. Roi, on the Plan view: "use fa nexus assets to build everything inside", and on the house styles
// window: "we can integrate it with the style window too".
//
// Nothing here talks to Foundry or to FA: plain catalogue records in (shell/fa-bridge.mjs reads them from FA Nexus),
// plain choices out. FA's art is never copied into this module; a piece is fetched through FA Nexus when it is laid.

/** The words in an FA name that say what a piece is made of, by what they are. */
export const FA_WOODS = Object.freeze(['Dark', 'Light', 'Red', 'Walnut', 'Ashen']);
export const FA_STONES = Object.freeze(['Slate', 'Earthy', 'Redrock', 'Sandstone', 'Volcanic', 'Marble']);
export const FA_METALS = Object.freeze(['Gray', 'Rusty', 'Brass', 'Gold']);
const TONES = new Set([...FA_WOODS, ...FA_STONES, ...FA_METALS, 'White', 'Black']);
const MATERIALS = new Set(['Wood', 'Stone', 'Metal']);
// Pieces that are not things for a room: seasonal, pets, gore, the walls and floors FA lays as paths and textures.
const SKIP = /(^|\/)(Pet_|Holidays|Christmas)|Torture_|Magic_Items|Statuettes|Walls_and_Curbs|Floor_Tiles|Modular|Paths?(\/|$)/i;

/** The FA catalogue's own sorting of things, as the Plan view offers it: [folder, label]. */
export const FA_CATEGORIES = Object.freeze([['Furniture', 'Furniture'], ['Decor', 'Storage & decor'], ['Lightsources', 'Lights'], ['Clutter', 'Clutter'], ['Combat', 'Combat'], ['Workplace_Equipment', 'Work'], ['Burial_and_Graves', 'Graves'], ['Structures', 'Big pieces']]);

/** Our decorations, and the FA thing that stands in for each when a map is laid with FA's pieces. */
export const DECOR_FA = Object.freeze({
  bed: 'Single Bed', tableStools: 'Table Rectangle Filled', barrel: 'Barrel', crate: 'Crate', bookshelf: 'Bookcase', altar: 'Altar',
  statue: 'Statue Standing Knight', weaponRack: 'Weapon Rack', bench: 'Bench', sacks: 'Sack Tan', hearth: 'Fireplace Filled',
  chains: 'Chain FloorHoop Manacles', strongbox: 'Chest', desk: 'Desk Rectangle', rug: 'Rug Rectangle Huge DesignC', brazier: 'Brazier Lit',
  sarcophagus: 'Sarcophagus', throne: 'Throne', urns: 'Urn Closed', candles: 'Candle Large', anvil: 'Anvil', strawBed: 'Hay Bedding',
  trough: 'Trough Water', firewood: 'Firewood Pile', column: 'Pillar', cage: 'Cage', treasure: 'Treasure Chest Coins', papers: 'Paper Pile',
  rubble: 'Rubble Pile', brokenPillar: 'Rubble Pillar',
});

/** What a room of each kind is offered first in the Plan view's Add list: FA things by name. */
export const ROOM_FA = Object.freeze({
  entrance: ['Statue Standing Knight', 'Brazier Lit', 'Bench', 'Armor Stand', 'Rug Rectangle Huge DesignC', 'Chest'],
  corridor: ['Brazier Lit', 'Sconce Lit', 'Barrel', 'Crate', 'Bucket'],
  guardroom: ['Weapon Rack', 'Armor Stand', 'Table Rectangle Filled', 'Chair', 'Single Bed', 'Stool', 'Chest', 'Barrel'],
  prison: ['Chain FloorHoop Manacles', 'Cage', 'Hay Bedding', 'Bedroll', 'Bucket', 'Stool', 'Sack Tan'],
  shrine: ['Altar', 'Statue Standing Knight', 'Statue Bust', 'Candle Large', 'Brazier Lit', 'Bench', 'Sarcophagus', 'Coffin'],
  crypt: ['Sarcophagus', 'Coffin', 'Urn Closed', 'Candle Large', 'Brazier Lit', 'Statue Bust'],
  storeroom: ['Barrel', 'Crate', 'Sack Tan', 'Chest', 'Shelf Filled', 'Bucket', 'Pot'],
  library: ['Bookcase', 'Desk Rectangle', 'Chair', 'Shelf Filled', 'Candle Large', 'Chandelier Lit', 'Rug Rectangle Huge DesignC'],
  kitchen: ['Fireplace Filled', 'Cauldron', 'Table Rectangle Filled', 'Stool', 'Barrel', 'Sack Tan', 'Shelf Filled', 'Pot', 'Bucket'],
  bedroom: ['Single Bed', 'Double Bed', 'Wardrobe', 'Chest', 'Desk Rectangle', 'Chair', 'Rug Rectangle Huge DesignC', 'Candle Large'],
  home: ['Single Bed', 'Table Rectangle Filled', 'Chair', 'Fireplace Filled', 'Chest', 'Bookcase', 'Barrel'],
  tavern: ['Table Round Filled', 'Stool', 'Barrel', 'Bench', 'Fireplace Filled', 'Chandelier Lit'],
  store: ['Shelf Filled', 'Crate', 'Barrel', 'Chest', 'Sack Tan', 'Table Rectangle Filled'],
  smithy: ['Anvil', 'Trough Water', 'Weapon Rack', 'Firewood Pile', 'Barrel', 'Crate'],
  hall: ['Throne', 'Pillar', 'Brazier Lit', 'Rug Rectangle Huge DesignC', 'Statue Standing Knight', 'Bench'],
  treasury: ['Treasure Chest Coins', 'Coin Pile', 'Chest', 'Urn Closed', 'Brazier Lit', 'Weapon Rack'],
  lair: ['Rubble Pile', 'Hay Bedding', 'Bedroll', 'Cage', 'Bucket'],
  tower: ['Desk Rectangle', 'Bookcase', 'Chest', 'Chair', 'Candle Large'],
  barn: ['Hay Bedding', 'Trough Water', 'Sack Tan', 'Crate', 'Barrel'],
  stable: ['Trough Water', 'Hay Bedding', 'Sack Tan', 'Bucket'],
  ruin: ['Rubble Pile', 'Rubble Pillar', 'Barrel', 'Crate'],
});

const str = (v, n = 300) => (typeof v === 'string' ? v.slice(0, n) : '');
/** One catalogue record as this file reads it (pure): FA Nexus's own record, or a plain one. Null when it is not a piece. */
export function faRecord(r) {
  if (!r || typeof r !== 'object') return null;
  const path = str(r.id || r.path || r.file_path, 400).replace(/\.(webp|png|jpg|jpeg)$/i, '');
  const grid = Array.isArray(r.grid) ? r.grid : [r.grid_width, r.grid_height];
  const w = Math.max(1, Math.min(20, Math.round(Number(grid[0]) || 1))), h = Math.max(1, Math.min(20, Math.round(Number(grid[1]) || 1)));
  const cls = str(r.asset_class) || 'asset', ext = str(r.selected_source?.ext || r.ext, 8) || '.webp';
  if (!path || cls !== 'asset' || !str(r.name)) return null;
  return { path, name: str(r.name, 120), tier: r.tier === 'premium' ? 'premium' : 'free', w, h, ext: ext.startsWith('.') ? ext : `.${ext}`, raw: r };
}

/**
 * The catalogue as things (pure): `[{ name, cat, variants: [{ key, path, ext, w, h, tier, raw }] }]`, the most made
 * first. A thing is a name with its materials, its letter (A, B1…) and its size taken out; a variant is one set of
 * materials ("Dark", "Slate", "Ashen+Rusty", "Dark!" when broken or damaged), the first letter of each kept.
 * `premium` false leaves out what needs FA's paid tiers.
 */
export function faThings(records = [], { premium = false } = {}) {
  const groups = new Map();
  for (const raw of records) {
    const r = faRecord(raw);
    if (!r || (!premium && r.tier !== 'free') || SKIP.test(r.path)) continue;
    const tones = [], rest = []; let worn = false, letter = '';
    for (const w of r.name.split(/\s+/)) {
      if (TONES.has(w)) tones.push(w);
      else if (MATERIALS.has(w) || /^\d+x\d+$/.test(w)) continue;
      else if (/^[A-Z]\d*$/.test(w)) letter = letter || w;
      else if (w === 'Broken' || w === 'Damaged') worn = true;
      else rest.push(w);
    }
    const name = rest.join(' ');
    if (!name || name.length > 40) continue;
    const parts = r.path.split('/'), cat = parts[0].startsWith('!Core') ? parts[1] ?? '' : parts[0];
    const g = groups.get(name) ?? { name, cat, byKey: new Map() };
    groups.set(name, g);
    const key = tones.join('+') + (worn ? '!' : ''), rank = /^A1?$/.test(letter) ? 0 : 1, had = g.byKey.get(key);
    if (!had || rank < had.rank) g.byKey.set(key, { key, path: r.path, ext: r.ext, w: r.w, h: r.h, tier: r.tier, raw: r.raw, rank });
  }
  return [...groups.values()].map((g) => ({ name: g.name, cat: g.cat, variants: [...g.byKey.values()].map(({ rank, ...v }) => v) }))
    .sort((a, b) => b.variants.length - a.variants.length || a.name.localeCompare(b.name));
}

/**
 * The variant of a thing that suits a place (pure). `furnish` { wood, stone, metal, upkeep: 'kept'|'worn' } (a house
 * style's furniture part); `look` a variant's key the GM picked for this one piece, which wins when the thing has it.
 */
export function faVariant(thing, furnish = {}, look = null) {
  const vs = thing?.variants ?? [];
  if (!vs.length) return null;
  if (look != null) { const v = vs.find((x) => x.key === look); if (v) return v; }
  const worn = furnish.upkeep === 'worn';
  let best = vs[0], score = -Infinity;
  for (const v of vs) {
    const t = v.key.replace('!', '').split('+'), broken = v.key.endsWith('!');
    const s = (t.includes(furnish.wood) ? 3 : 0) + (t.includes(furnish.stone) ? 3 : 0) + (t.includes(furnish.metal) ? 2 : 0)
      + (furnish.stone === 'Marble' && t.includes('White') ? 1 : 0) + (broken === worn ? 2 : -3) - t.filter(Boolean).length * 0.1;
    if (s > score) { score = s; best = v; }
  }
  return best;
}

/** A variant's materials as words (pure): "Dark, Rusty", "Slate, worn", "plain". */
export const faLookName = (key) => (String(key ?? '').replace('!', '').split('+').filter(Boolean).join(', ') || 'plain') + (String(key ?? '').endsWith('!') ? ', worn' : '');

/** The thing a word names (pure): by its name, else the first whose name begins with it, else one that holds it. */
export function faFind(things = [], word = '') {
  const w = String(word ?? '').trim().toLowerCase();
  if (!w) return null;
  return things.find((t) => t.name.toLowerCase() === w) ?? things.find((t) => t.name.toLowerCase() === w.replace(/e?s$/, ''))
    ?? things.find((t) => t.name.toLowerCase().startsWith(w)) ?? things.find((t) => t.name.toLowerCase().includes(w)) ?? null;
}

/** The things a search finds (pure): every word in the name, names beginning with the search first, then shortest. */
export function faSearch(things = [], query = '', { cat = null, limit = 48 } = {}) {
  const words = String(query ?? '').toLowerCase().split(/\s+/).filter(Boolean), q = words.join(' ');
  let list = things.filter((t) => (!cat || t.cat === cat) && words.every((w) => t.name.toLowerCase().includes(w)));
  if (q) list = list.sort((a, b) => (Number(b.name.toLowerCase().startsWith(q)) - Number(a.name.toLowerCase().startsWith(q))) || a.name.length - b.name.length);
  return { list: list.slice(0, limit), more: Math.max(0, list.length - limit) };
}

// ---- The walls, doors and windows of a building, as FA paints them ---------------------------------------------------
//
// Roi: "doors and walls style\asset should also be able to choose from FA". FA paints a wall as a strip meant to be laid
// along a line (its "Straight Path" pieces), a door as a leaf a square wide, a window likewise: each is what our walls,
// doors and windows already take a picture of the GM's own for (a cover), so an FA one is laid the same way and keeps
// everything ours does — the door still opens, the window still opens and shuts, the wall still weathers.

// FA's kinds of wall, with what it is of ours underneath (what it sounds like, how it breaks).
export const FA_WALL_KINDS = Object.freeze([
  ['Wood', 'Wood', 'timber'], ['PlasterWood', 'Plaster and timber', 'timber'], ['StoneWood', 'Stone and timber', 'dressed'], ['Stone', 'Stone', 'dressed'],
  ['Brick', 'Brick', 'brick'], ['BrickWood', 'Brick and timber', 'brick'], ['Plaster', 'Plaster', 'adobe'], ['StoneMetal', 'Stone and iron', 'dressed'], ['Metal', 'Metal', 'dressed'],
]);
const WALL_PATH = /\/Wall_([A-Za-z]+)_([A-Z])\d*\/Wall_\1_(.+?)_Straight_Path$|\/Paths\/Wall_(Metal)_(.+?)_Path$/;
const DOOR_OF = { Wood: 'planks', Stone: 'slab', Metal: 'iron' };
const WINDOW_OF = { Window: 'glassWindow', Stained_Window: 'leadedWindow', Wired_Window: 'barredWindow' };

/**
 * FA's free walls, doors and windows (pure): `{ walls, door, window }`, each a list of `{ key, name, group, as, w, h,
 * variant }` — `variant` what FA Nexus fetches (as the catalogue's, fa-things above), `as` the kind of ours it stands
 * for. A wall is one of FA's straight strips, a door or window one a square wide.
 */
export function faStructures(records = []) {
  const out = { walls: [], door: [], window: [] }, seen = new Set();
  for (const raw of records) {
    // (A wall strip is one of FA's "path" pieces, laid along a line; fetched like any other.)
    const path = raw?.asset_class === 'path', r = faRecord(path ? { ...raw, asset_class: 'asset' } : raw);
    if (!r || r.tier !== 'free' || seen.has(r.path)) continue;
    const variant = { key: r.path, path: r.path, ext: r.ext, w: r.w, h: r.h, tier: r.tier, raw: path ? raw : r.raw };
    const wall = WALL_PATH.exec(r.path);
    if (wall) {
      const kind = wall[1] ?? wall[4], tones = String(wall[3] ?? wall[5]).split('_').filter((t) => !/^[A-Z]\d*$/.test(t)), letter = wall[2] ?? (/_([A-Z])\d*$/.exec(wall[5] ?? '')?.[1] ?? '');
      const k = FA_WALL_KINDS.find(([id]) => id === kind);
      if (!k) continue;
      seen.add(r.path);
      out.walls.push({ key: r.path, name: `${k[1]} ${letter}${tones.length ? `, ${tones.join(' ')}` : ''}`, group: k[1], as: k[2], w: r.w, h: r.h, variant });
      continue;
    }
    if (r.w !== 1 || r.h !== 1) continue;
    const door = /\/Building\/Doors\/(?:[^/]+\/)*Door_(Wood|Stone|Metal)_([A-Za-z]+)_([A-Z]\d*)(_Rusty)?_1x1$/.exec(r.path);
    if (door) { seen.add(r.path); out.door.push({ key: r.path, name: `${door[1]} door, ${door[2]} ${door[3]}${door[4] ? ' rusty' : ''}`, group: door[1], as: DOOR_OF[door[1]], w: 1, h: 1, variant }); continue; }
    const win = /\/Building\/Windows\/(?:[^/]+\/)*(Window|Stained_Window|Wired_Window)_((?:Wood|Metal|Stone)_[A-Za-z]+)_([A-Z]\d*)_1x1$/.exec(r.path);
    if (win) { seen.add(r.path); out.window.push({ key: r.path, name: `${win[1].replace('_', ' ')}, ${win[2].replace('_', ' ')} ${win[3]}`, group: win[1].replace('_', ' '), as: WINDOW_OF[win[1]], w: 1, h: 1, variant }); }
  }
  for (const list of Object.values(out)) list.sort((a, b) => a.group.localeCompare(b.group) || a.name.localeCompare(b.name));
  return out;
}
