// What the region panel (the right-click panel holding every Animater setting of a map region) is made of, apart from how it
// is drawn: the kinds of region, the sections each kind shows, and the one-line summary on each section's heading.
import { waterKindOf, stepMenu, caveMenu, caveKindFlags, caveHasMenu, stepFlags, WATER_KINDS, WATER_TOWARD, SEA_WAVES, WATER_DEPTHS, DOCK_STYLES, dockStyleOf, castsShadow } from '../engines/motion/region-steps.mjs';
import { REGION_ANIMAL_GROUPS, regionAnimalCounts, regionHasAnimals, animalSizeOf, outAtAllHours, animalPaceOf } from '../engines/motion/region-animals.mjs';
import { weatherLabel } from '../engines/motion/sky-weather.mjs';
import { readHeight, readRamp, CROSSING_KINDS } from '../engines/regions/heights.mjs';
import { thinIceOn } from '../engines/regions/thin-ice.mjs';
import { cleanTrap, trapKind } from '../engines/traps/trap-model.mjs';
import { rollsSummary } from '../engines/traps/trap-rolls.mjs';
import { doesName } from '../engines/traps/trap-switch.mjs';

// The animals' size lives with the animals (it is read as they are placed); the panel's slider reads it from here.
export { animalSizeOf, ANIMAL_SIZE } from '../engines/motion/region-animals.mjs';

// What a region can be: [id, icon, label]. (A dock is Ground with Over water on: the panel reads it as its own kind, 'deck',
// for its settings, but it is picked and shown as Ground.)
export const REGION_KINDS = Object.freeze([
  // (None: a region Animater has nothing to do with, a teleport or a trigger.)
  ['none', 'fa-ban', 'None'],
  ['water', 'fa-water', 'Water'],
  ['ground', 'fa-seedling', 'Ground'],
  ['indoors', 'fa-house', 'Indoors'],
  ['cave', 'fa-mountain', 'Cave'],
  ['lava', 'fa-fire', 'Lava'],
  ['trap', 'fa-burst', 'Trap'],
].map((k) => Object.freeze(k)));

// Whether a flag is set to anything but its default (unset, empty, off, or a set of nothing but those).
const set = (v) => v !== undefined && v !== null && v !== '' && v !== false && (typeof v !== 'object' || Object.values(v).some(set));

// Cobwebs, wet walls, steam and bad air dress any room; only a floorless region they dress is a cave.
export const ROOM_DRESSING = Object.freeze([['', 'None'], ['webs', 'Cobwebs'], ['wet', 'Wet walls'], ['steam', 'Steam vents'], ['foul', 'Bad air']]);
const dressed = (own) => ROOM_DRESSING.some(([k]) => k && k === own?.cavern);

// Which kind a region is, from its own flags and the floor it comes to (pure). A cave is a region with no floor of its
// own (its decor makes it one), or one with a cave's growth: fungus, crystals or mist. A drip pool is only its drips.
// A region with no Animater setting at all is None (unless its name makes it water, as Animater reads names).
export function regionKindOf(own = {}, floor) {
  if (!Object.values(own ?? {}).some(set) && !['water', 'lava', 'cavern'].includes(floor)) return 'none';
  // (A trap with no floor of its own is only that; on a floor, or in water by its name, it is a trap lying there.)
  if (own?.trap && !own.floor && !own.cavern && !own.overWater && own.indoors !== true && (own.floor === '' || !['water', 'lava', 'cavern'].includes(floor))) return 'trap';
  if (floor === 'lava') return 'lava';
  if (floor === 'cavern' || caveHasMenu(stepFlags(own ?? {})) || (!floor && own?.cavern && own.cavern !== 'lava')) return 'cave';
  if (own?.overWater) return 'deck';
  if (floor === 'water') return 'water';
  if (own?.indoors === true) return 'indoors';
  return 'ground';
}

// The floor each kind shows as when the region has none of its own (from the scene): the one place this is decided.
export const floorOfKind = (kind) => ({ water: 'water', cave: 'cavern', lava: 'lava', indoors: 'wood', deck: 'wood' }[kind] ?? 'grass');
// The floor the panel shows and sets a region's controls by: its own, else its kind's (pure).
export const shownFloorOf = (own = {}, floor) => floor || floorOfKind(regionKindOf(own, floor));

// Floors that make no room floor: going indoors, they become wood.
const NOT_INDOORS = ['water', 'lava', 'cavern', 'grass', 'snow', 'none'];

// The flags to save to make a region this kind. Only the panel reads `indoors`: it tells an indoor room from open ground.
// Leaving a kind undoes what made it that kind (indoors, a cave's growth), or the region would read as the old kind still;
// a room's dressing (cobwebs and the like) stays with it between the other kinds.
export function kindFlags(kind, own = {}) {
  // None takes every Animater setting off the region (Foundry's way to delete a key).
  if (kind === 'none') return Object.fromEntries(Object.keys(own ?? {}).map((k) => [`-=${k}`, null]));
  const f = own?.floor, leavesCave = kind !== 'cave' && own?.cavern && regionKindOf(own, f) === 'cave';
  // Thin ice is water frozen thinly, and its switch lives among the water controls alone: leaving water takes it off, or
  // the region would go on walking as ice with nowhere on screen to turn it off again.
  const out = { ...(kind !== 'indoors' ? { indoors: false } : {}), ...(leavesCave ? { cavern: '' } : {}), ...(kind !== 'water' && own?.iceThin === true ? { iceThin: false } : {}) };
  switch (kind) {
    case 'water': return { ...out, floor: 'water', overWater: false };
    case 'indoors': return { ...out, floor: f && !NOT_INDOORS.includes(f) ? f : 'wood', indoors: true, overWater: false };
    case 'cave': {
      // A cave has no floor of its own: its decor makes it a cave (glowing fungus, as the old menu began, when it has none).
      // Coming from lava, the lava's steps go too.
      const { cavern, ...away } = caveKindFlags(own, 'fungus'), decor = own?.cavern && own.cavern !== 'lava';
      return { ...out, ...away, floor: '', ...(decor ? {} : { cavern }) };
    }
    // (A deck is built of something to stand on: never water, lava or a cave's bare rock.)
    case 'deck': return { ...out, overWater: true, floor: f && !['water', 'lava', 'cavern'].includes(f) ? f : 'wood' };
    case 'lava': return { ...out, floor: 'lava' };
    case 'trap': return { ...out, floor: '', overWater: false, ...(own?.cavern ? { cavern: '' } : {}), ...(own?.trap ? {} : { trap: { kind: 'spikes' } }) };
    default: return { ...out, floor: f && f !== 'water' && f !== 'lava' && f !== 'cavern' ? f : 'grass', overWater: false };
  }
}

const TITLES = {
  water: ['fa-water', 'Water'], ground: ['fa-seedling', 'Ground'], cavern: ['fa-gem', 'Cavern'], drips: ['fa-droplet', 'Drips'],
  deck: ['fa-seedling', 'Ground'], steps: ['fa-shoe-prints', 'Steps'], animals: ['fa-paw', 'Animals'], air: ['fa-cloud-sun', 'Air'], look: ['fa-palette', 'Look'],
  decor: ['fa-tree', 'Decorations'], height: ['fa-mountain', 'Height'],
  trap: ['fa-burst', 'Trap or hazard'], trapGoes: ['fa-shoe-prints', 'Goes off'], trapWall: ['fa-block-brick', 'Changes a wall'], trapSets: ['fa-link', 'Sets off others'], trapRolls: ['fa-dice-d20', 'Rolls'], trapLook: ['fa-sliders', 'Customize'],
};
const ORDER = {
  none: [],
  water: ['water', 'steps', 'animals', 'air', 'look'],
  ground: ['ground', 'decor', 'animals', 'steps', 'air', 'look'],
  indoors: ['ground', 'animals', 'air', 'look'],
  cave: ['cavern', 'decor', 'drips', 'air', 'animals'],
  deck: ['deck', 'steps', 'look'],
  lava: ['steps', 'air', 'look'],
  trap: ['trap', 'trapGoes', 'trapRolls', 'trapWall', 'trapSets', 'trapLook'],
};

// The sections any kind can hold, and whether a region's flags use each: one that does always shows, whatever the kind,
// so no setting the region has is ever out of reach.
const IN_USE = {
  air: (own) => ['regionWeather', 'cold', 'openSky', 'openSides', 'skyWindow', 'skyPattern', 'indoorEdge', 'opensOutside', 'tavern'].some((k) => set(own[k])) || dressed(own),
  animals: (own) => regionHasAnimals(own) || animalSizeOf(own) !== 1 || animalPaceOf(own.regionAnimalPace) !== 1 || own.animalSound === 'off' || outAtAllHours(own) || set(own.keepOut),
  look: (own) => ['texture', 'textureStyles', 'tokenshade', 'stepEdgeOff', 'floorCover'].some((k) => set(own[k])) || (own.stepEdge !== undefined && own.stepEdge !== null && own.stepEdge !== ''),
  drips: (own) => ['drips', 'dripPace', 'dripDepth'].some((k) => set(own[k])),
  steps: (own) => !!own.stepsEdited || Number(own.step) > 0 || own.stepHidden === true,
  // (Or only told that the things lifted from the map standing in it break: props/lifted-props.mjs.)
  decor: (own) => own.decor?.on === true || own.decor?.canBreak === true,
  // (Map painting's Heights: a raised part, or a crossing between heights.)
  height: (own) => readHeight(own) !== null || readRamp(own) !== null,
  trap: (own) => !!own.trap, trapGoes: (own) => !!own.trap, trapRolls: (own) => !!own.trap, trapWall: (own) => !!own.trap, trapSets: (own) => !!own.trap, trapLook: (own) => !!own.trap,
};
// Sections a kind holds inside another of its own (water's drips sit in its water section).
const HELD = { water: ['drips'] };
const sectionOf = (id, own, floor, open) => ({ id, icon: TITLES[id][0], title: TITLES[id][1], summary: summaryOf(id, own, floor), open });

// The sections of the panel for a kind, in order, each { id, icon, title, summary, open }; one is open to begin with.
// After the kind's own come any others its flags use, then those added by hand from More sections (`added`, ids).
// (`floor` only sharpens the summaries; the kind already says what it is.)
export function panelSections(kind, own = {}, floor, added = []) {
  if (kind === 'none') return [];
  const base = ORDER[kind] ?? ORDER.ground, extra = Object.keys(IN_USE).filter((id) => !base.includes(id) && !HELD[kind]?.includes(id) && (IN_USE[id](own ?? {}) || added.includes(id)));
  // (A raised part's or a crossing's Height section comes first, open: it is what the region is for.)
  const ids = [...base, ...extra].sort((a, b) => (b === 'height') - (a === 'height')), first = ids[0] === 'height' ? 'height' : kind === 'ground' && regionHasAnimals(own) ? 'animals' : ids[0], shown = floor || floorOfKind(kind);
  return ids.map((id) => sectionOf(id, own, shown, id === first));
}
// (A trap's others come with the trap.)
const NOT_OFFERED = ['height', 'trapGoes', 'trapRolls', 'trapWall', 'trapSets', 'trapLook'];
// The sections a kind can still add (the "More sections" line): each { id, icon, title }.
export function moreSections(kind, own = {}, added = []) {
  if (kind === 'none') return [];
  const shown = panelSections(kind, own, undefined, added).map((s) => s.id);
  // (Height is never offered: a region is raised or made a crossing on Map painting's Heights tab.)
  return Object.keys(IN_USE).filter((id) => !NOT_OFFERED.includes(id) && !shown.includes(id) && !HELD[kind]?.includes(id)).map((id) => ({ id, icon: TITLES[id][0], title: TITLES[id][1] }));
}

// A roof: Foundry's Suppress Weather behavior on the region, which is what keeps the weather, the sun and the sky's light
// out for everything Animater draws. Whether the region has one switched on.
export const ROOF_BEHAVIOR = 'suppressWeather';
const roofsOf = (doc) => Array.from(doc?.behaviors ?? []).filter((b) => b?.type === ROOF_BEHAVIOR);
export const hasRoof = (doc) => roofsOf(doc).some((b) => !b.disabled);
// Put a roof on the region or take it off: switches its Suppress Weather behaviors on or off, and adds one when it has none.
// (Taken off, they are only switched off, so one set up by hand keeps its name and settings.) A promise.
export async function setRoof(doc, on) {
  const roofs = roofsOf(doc);
  if (on && !roofs.length) return doc.createEmbeddedDocuments('RegionBehavior', [{ name: 'Roof', type: ROOF_BEHAVIOR }]);
  const change = roofs.filter((b) => !b.disabled === !on).map((b) => ({ _id: b.id, disabled: !on }));
  return change.length ? doc.updateEmbeddedDocuments('RegionBehavior', change) : null;
}

const lower = (s) => String(s).toLowerCase();
const capital = (s) => String(s).charAt(0).toUpperCase() + String(s).slice(1);
const labelIn = (list, key, fallback = '') => list.find(([k]) => k === key)?.[1] ?? fallback;
const SINGULAR = { foxes: 'fox', wolves: 'wolf', wildBirds: 'bird', waterBirds: 'duck', crows: 'crow', hawks: 'hawk', herons: 'heron', gulls: 'gull' };
const PLURAL = new Map(REGION_ANIMAL_GROUPS.flatMap(([, list]) => list.map(([k, label]) => [k, lower(label)])));
const SUMMARY_ORDER = [...REGION_ANIMAL_GROUPS].sort(([a], [b]) => (b === 'Farm') - (a === 'Farm')).flatMap(([, list]) => list.map(([k]) => k));
const oneOf =(kind) => SINGULAR[kind] ?? PLURAL.get(kind).replace(/s$/, '');
const aOrAn = (word) => (/^[aeiou]/.test(word) ? 'an' : 'a');
const POND = { still: 'Pond', river: 'River', rapids: 'Rapids', falls: 'Waterfall', sea: 'Sea' };

// The one line shown on a section's heading (pure), in plain words.
/**
 * The Decorations heading's line when things lifted from the map stand in the region (pure): `lifted` how many. They
 * are counted beside the region's own decorations, and alone they say whether they break.
 */
export function decorSummary(own = {}, lifted = 0) {
  const base = summaryOf('decor', own), n = Math.max(0, Math.floor(Number(lifted) || 0));
  if (!n) return base;
  if (own?.decor?.on === true) return `${base}, ${n} lifted`;
  return `${n} lifted${own?.decor?.canBreak === true ? ', can break' : ''}`;
}
export function summaryOf(id, own = {}, floor) {
  switch (id) {
    case 'height': {
      const h = readHeight(own), r = readRamp(own);
      if (h !== null) return `${h} over the floor${own?.cliffLook === 'none' ? ' · no cliff drawn' : own?.cliffLook === 'earth' ? ' · earth bank' : ''}`;
      if (r) { const name = labelIn(CROSSING_KINDS, r.kind, 'Ramp'), ends = r.lo !== null || r.hi !== null ? ` · ${r.lo ?? 'ground'} → ${r.hi ?? 'ground'}` : ''; return `${name}${ends}`; }
      return 'None';
    }
    case 'water': {
      const kind = waterKindOf(own), flows = ['river', 'rapids', 'falls'].includes(kind) || !!own?.flowTo;
      // (A sea never lies still: it has waves, not a current, so its summary names them.)
      const toward = labelIn(WATER_TOWARD, own?.flowTo), waves = labelIn(WATER_TOWARD, own?.waveTo);
      const rough = labelIn(SEA_WAVES, own?.seaWaves || '_'), wave = rough ? `${lower(rough)} waves` : 'waves';
      const way = kind === 'sea' ? (waves ? `${wave} toward ${lower(waves)}` : `${wave} with the wind`) :flows ? (toward ? `flowing ${lower(toward)}` : 'flowing with the wind') : 'still';
      return [POND[kind] ?? labelIn(WATER_KINDS, kind), way, lower(labelIn(WATER_DEPTHS, own?.waterDepth ?? '', 'Medium'))].join(' · ');
    }
    case 'animals': {
      // (Farm animals first, as the ones a map most often holds.)
      const counts = regionAnimalCounts(own);
      const parts = SUMMARY_ORDER.map((kind) => [kind, counts[kind]]).filter(([, n]) => n > 0)
        .map(([kind, n]) => (n === 1 ? `${aOrAn(oneOf(kind))} ${oneOf(kind)}` : `${n} ${PLURAL.get(kind)}`));
      return parts.length ? parts.join(', ') : 'None';
    }
    case 'steps': {
      // Thin ice is the step while it is on (region-steps.mjs activeStep), so the heading says that and not a step the
      // region is not really on.
      if (thinIceOn(own)) return 'Frozen over · thin ice';
      const m = stepMenu(own, floor);
      return m.steps.length ? `${m.steps[m.current] ?? m.steps[0]} (${m.current + 1} of ${m.steps.length})${m.hidden ? ' · hidden' : ''}` : 'None';
    }
    case 'trap': return trapKind(cleanTrap(own?.trap)?.kind)?.name ?? 'None';
    case 'trapWall': { const list = cleanTrap(own?.trap)?.changes ?? []; return !list.length ? 'none' : list.length > 2 ? `${list.length} walls` : list.map((c) => doesName(c.does).toLowerCase()).join(' · '); }
    case 'trapRolls': return rollsSummary(cleanTrap(own?.trap), globalThis.game?.system?.id);
    case 'trapSets': { const n = cleanTrap(own?.trap)?.sets.length ?? 0; return n ? `${n} ${n === 1 ? 'trap' : 'traps'}` : 'none'; }
    case 'trapGoes': { const t = cleanTrap(own?.trap); return !t ? '' : t.when === 'always' ? 'always on' : `${{ step: 'stepped on', say: 'when I say' }[t.when]} · ${{ stays: 'stays', reset: 'resets', once: 'works once' }[t.after]}`; }
    case 'air': return own?.regionWeather ? weatherLabel(own.regionWeather) : 'As the scene';
    case 'decor': {
      if (own?.decor?.on !== true) return own?.decor?.canBreak === true ? 'Lifted things break' : 'None';
      const kinds = Object.values(own.decor.kinds ?? {}).filter((k) => k && k.off !== true).length, byHand = (own.decor.brushed ?? []).length;
      return `${own.decor.where === 'cave' ? 'Underground' : 'Outdoors'}, ${kinds} ${kinds === 1 ? 'kind' : 'kinds'}${byHand ? `, ${byHand} by hand` : ''}`;
    }
    case 'cavern': {
      const m = caveMenu(own, floor);
      if (!m) return 'Bare';
      return m.kind === 'lava' ? 'Lava' : `${m.name} · ${m.steps[m.step]}`;
    }
    case 'drips': return own?.drips ? 'Dripping' : 'Dry';
    case 'deck': return `Over water · ${labelIn(DOCK_STYLES, dockStyleOf(own), 'Plain')} · ${castsShadow(own) ? 'shadow' : 'no shadow'}`;
    case 'ground': return `${own?.floor ? capital(floor ?? own.floor) : 'From the scene'} · ${own?.season === 'on' ? 'seasons' : own?.season === 'off' ? 'no seasons' : 'seasons as the scene'}`;
    case 'look': return own?.texture === 'on' ? 'Textured' : own?.texture === 'off' ? 'Plain' : 'As the scene';
    default: return '';
  }
}

// A region's shapes moved by (dx, dy) (pure): a polygon's points, a rectangle's or an ellipse's corner or middle. (Dragged with
// its panel open: Roi, "when right clicking a region lets allow draggin it to move it?")
export const movedShapes = (shapes, dx, dy) => (shapes ?? []).map((shape) => {
  const o = typeof shape?.toObject === "function" ? shape.toObject() : { ...shape };
  if (Array.isArray(o.points)) o.points = o.points.map((v, i) => Math.round(v + (i % 2 ? dy : dx)));
  else if (Number.isFinite(o.x) && Number.isFinite(o.y)) { o.x = Math.round(o.x + dx); o.y = Math.round(o.y + dy); }
  return o;
});
