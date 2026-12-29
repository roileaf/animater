// What goes inside each section of the region panel (region-panel.mjs): the controls, and which flags each one saves.
// Every builder takes the panel's context `c` ({ doc, own, floor, kind, at, act, toFloor, more, texture, season, presets,
// weathers, close, edit }) and returns the elements of that section's body. They save the same flags the region window's
// Animater tab and the old right-click step menu saved.

import { FLOOR_CHOICES, MAP_FLOOR } from '../engines/motion/movement-feel.mjs';
import { floorBody } from '../engines/motion/floor-shadows.mjs';
import { WATER_DEPTHS, WATER_TOWARD, SEA_WAVES, waterFlows, waterKindFlags, waterKindOf, pickedWaterKind, pickedCurrent, waterCurrentFlags, DOCK_STYLES, OVER_DARK, OVER_SOFT, castsShadow, dockStyleOf, overShadowChoices, overShadowOf, showsPosts, STEP_EDGE, STEP_SCALE, STEP_STRENGTH, STEP_SPEEDS, TEXTURE_STYLES, textureFloor, textureStyleOf, activeStep, changeStep, setStepSpeed, setStepStrength, stepEdge, stepMenu, stepScale, TEXTURE_OPACITY, textureOpacity, CAVE_AMOUNT, CAVE_CHOICES, caveKindFlags, caveMenu, INDOOR_EDGE, indoorEdgeOf } from '../engines/motion/region-steps.mjs';
import { REGION_ANIMAL_GROUPS, ANIMAL_SIZE, animalSizeOf, MOST_HAWKS, MOST_COUNT, regionAnimalCounts, outAtAllHours, ANIMAL_PACE, animalPaceOf } from '../engines/motion/region-animals.mjs';
import { SKY_WINDOWS, skyWindowOf, WINDOW_PATTERN, patternScaleOf } from '../engines/motion/wall-shadows.mjs';
import { keepsOut } from '../engines/motion/wildlife.mjs';
import { regionBurns } from '../engines/props/fire-spread.mjs';
import { REGION_LOOK_FLAG } from '../engines/playback/region-looks.mjs';
import { choice } from './region-steps-ui.mjs';
// The region's Floor cover choices (floor-cover.mjs COVER_AMOUNTS).
const COVER_CHOICES = [['', 'As the scene'], ['off', 'Off'], ['light', 'Light'], ['on', 'Full'], ['lush', 'Lush']];
import { ROOM_DRESSING, kindFlags } from './region-panel-model.mjs';
import { DECOR_DEFAULT_KINDS, freshDecor } from '../engines/motion/decor-regions.mjs';
import { DECOR_KINDS } from '../engines/motion/decor-paint.mjs';
import { cleanTrap, trapUpdate } from '../engines/traps/trap-model.mjs';
import { trapSections } from './trap-panel.mjs';
import { decorPropRows, DECOR_PROP_SHORT } from './decor-prop-options.mjs';
import { readHeight, readRamp, CROSSING_KINDS, HEIGHT_MAX, heightName } from '../engines/regions/heights.mjs';
import { thinIceOn, iceHoldsOf, SIZES } from '../engines/regions/thin-ice.mjs';
// Whether the ground here is built out over water (a dock): on, it shows how it is built, its posts and its shadow.
const OVER_WATER_TIP = 'Built out over water: a deck, a jetty, a bridge. The water goes on under it; what walks here walks on its boards, and it shows how it is built, its posts and its shadow.';

// The small pieces every section is made of.
export const element = (tag, className, text) => { const el = document.createElement(tag); if (className) el.className = className; if (text !== undefined) el.textContent = text; return el; };
export const button = (text, className, click) => { const b = element('button', className, text); b.type = 'button'; b.addEventListener('click', click); return b; };
export const icon = (name, className = '') => { const i = element('i', `fa-solid ${name}${className ? ` ${className}` : ''}`); i.setAttribute('aria-hidden', 'true'); return i; };
// A hover explanation, in place of a paragraph.
export const tip = (node, text) => { if (text) node.setAttribute('data-tooltip', text); return node; };
const percent = (v) => `${Math.round(v * 100)}%`;
// A name on the left, its control on the right (`wide`: the control under its name, for a long row of buttons).
export const row = (label, control, hint, wide = false) => { const r = element('div', wide ? 'an-rp-row an-rp-wide' : 'an-rp-row'); r.append(element('span', '', label), control); return tip(r, hint); };
// A row of buttons, one of them chosen: [value, label] options.
export const seg = (options, current, pick, label) => {
  const box = element('div', 'an-rp-seg'); box.setAttribute('role', 'group'); box.setAttribute('aria-label', label);
  for (const [value, text] of options) { const on = value === current, b = button(text, on ? 'an-rp-on' : '', () => { if (!on) pick(value); }); b.setAttribute('aria-pressed', String(on)); b.setAttribute('data-value', String(value)); box.append(b); }
  return box;
};
// A switch, with its words beside it.
export const toggle = (label, on, change, hint) => {
  const r = element('div', 'an-rp-tog'), sw = button('', on ? 'an-rp-sw an-rp-on' : 'an-rp-sw', () => change(!on));
  sw.setAttribute('role', 'switch'); sw.setAttribute('aria-checked', String(on)); sw.setAttribute('aria-label', label);
  r.append(element('span', '', label), sw);
  return tip(r, hint);
};
// A slider saved when let go, so a drag does not redraw the region at every step. Saves a number.
export const range = (label, bounds, value, words, change, step, hint, name = label) => {
  const box = element('div', 'an-rp-range'), slider = element('input'), shown = element('span', 'an-rp-value');
  slider.type = 'range'; slider.min = String(bounds.min); slider.max = String(bounds.max); slider.step = String(step); slider.value = String(value);
  slider.setAttribute('aria-label', name);
  const say = () => { shown.textContent = words(Number(slider.value)); };
  say();
  slider.addEventListener('input', say);
  slider.addEventListener('change', () => change(Number(slider.value)));
  box.append(slider, shown);
  return row(label, box, hint);
};
// Eight ways round a centre: `centre` [value, label] is the ninth (with the wind).
const compass = (label, value, pick, [middle, middleLabel]) => {
  const box = element('div', 'an-rp-compass'), names = Object.fromEntries(WATER_TOWARD), short = { n: 'N', ne: 'NE', e: 'E', se: 'SE', s: 'S', sw: 'SW', w: 'W', nw: 'NW' };
  box.setAttribute('role', 'group'); box.setAttribute('aria-label', label);
  for (const way of ['nw', 'n', 'ne', 'w', null, 'e', 'sw', 's', 'se']) {
    const v = way ?? middle, on = v === value, b = button(way ? short[way] : '', on ? 'an-rp-on' : '', () => { if (!on) pick(v); });
    if (!way) b.append(icon('fa-wind'));
    b.setAttribute('aria-label', way ? names[way] : middleLabel); b.setAttribute('aria-pressed', String(on)); tip(b, way ? names[way] : middleLabel);
    box.append(b);
  }
  return box;
};
// On or off as the old tick boxes saved them.
const said = (own, key) => own?.[key] === true;
const flip = (key, act) => (on) => act({ [key]: on });
const soundOn = (own) => own.regionSound !== 'off';

const WATER_SHORT = [['still', 'Pond'], ['river', 'River'], ['falls', 'Falls'], ['sea', 'Sea']];
// The same words as a step's own current (STEP_SPEEDS), so the two never read as different things.
const CURRENTS = [['slower', 'Very slow'], ['slow', 'Slow'], ['', 'Gentle'], ['swift', 'Swift'], ['rapids', 'Rapids']];
const DRIP_PACE = [['slow', 'Slow'], ['', 'Steady'], ['fast', 'Fast'], ['faster', 'Trickle']];
const DRIP_POOL = [['', 'Puddle'], ['pool', 'Pool'], ['deep', 'Deep']];
const CLIMATES = [['', 'Scene'], ['cold', 'Cold'], ['warm', 'Warm']];
// "From the scene" saves no floor of its own: the panel then shows it as its kind's floor (region-panel-model.mjs).
const GROUND_FLOORS = [['', 'From the scene'], ...FLOOR_CHOICES.filter(([v]) => v && v !== 'water' && v !== 'lava')];
// A floor the list does not name (an old or hand-set one) still shows as chosen.
const withFloor = (list, value) => (!value || list.some(([v]) => v === value) ? list : [...list, [value, capital(value)]]);
const capital = (s) => String(s).charAt(0).toUpperCase() + String(s).slice(1);
const DECK_FLOORS = FLOOR_CHOICES.filter(([v]) => v && !['water', 'lava', 'none'].includes(v));
const CAVE_KINDS = [['', 'None'], ['mist', 'Mist on the floor'], ['fungus-green', 'Glowing fungus (green)'], ['fungus-blue', 'Glowing fungus (blue)'], ['fungus-violet', 'Glowing fungus (violet)'], ['crystals-amethyst', 'Crystals (amethyst)'], ['crystals-quartz', 'Crystals (clear quartz)'], ['crystals-rose', 'Crystals (rose)'], ['lava', 'Lava'], ['webs', 'Cobwebs'], ['wet', 'Wet walls'], ['steam', 'Steam vents'], ['foul', 'Bad air']];
const KEEP_OUT = [['all', 'All animals'], ['rats', 'Rats'], ['bats', 'Bats'], ['moths', 'Moths'], ['crawlers', 'Crawlers'], ['eyes', 'Eyes'], ['rabbits', 'Rabbits'], ['deer', 'Deer'], ['foxes', 'Foxes'], ['wolves', 'Wolves'], ['squirrels', 'Squirrels'], ['snakes', 'Snakes'], ['songbirds', 'Songbirds'], ['crows', 'Crows'], ['hawk', 'Hawk'], ['owl', 'Owl'], ['fish', 'Fish'], ['frogs', 'Frogs'], ['ducks', 'Ducks'], ['herons', 'Herons'], ['gulls', 'Gulls'], ['butterflies', 'Butterflies'], ['dragonflies', 'Dragonflies'], ['fireflies', 'Fireflies'], ['pigeons', 'Pigeons'], ['hens', 'Hens'], ['cats', 'Cats'], ['dogs', 'Dogs']];
const ANIMAL_ICONS = { crows: 'fa-crow', hawks: 'fa-feather-pointed', herons: 'fa-water', gulls: 'fa-wind', rabbits: 'fa-carrot', wildBirds: 'fa-dove', deer: 'fa-tree', foxes: 'fa-paw', wolves: 'fa-moon', squirrels: 'fa-leaf', snakes: 'fa-staff-snake', insects: 'fa-bug', owls: 'fa-feather', fish: 'fa-fish', waterBirds: 'fa-crow', frogs: 'fa-frog', pigeons: 'fa-dove', hens: 'fa-egg', cats: 'fa-cat', dogs: 'fa-dog', cows: 'fa-cow', goats: 'fa-horse-head', sheep: 'fa-cloud', pigs: 'fa-piggy-bank', horses: 'fa-horse', rats: 'fa-cheese', bats: 'fa-cloud-moon' };
// Which animals each kind of region shows first; the rest wait under "More animals".
const ANIMALS_FIRST = { water: ['Water', 'Open ground', 'Farm', 'Town'], ground: ['Farm', 'Open ground', 'Town', 'Water'], indoors: ['Town', 'Dark places', 'Farm'], cave: ['Dark places'] };

// The floor's texture style, for the floor the region is on now, and how big its pattern is.
const styleRow = ({ own, floor, act }) => { const now = textureFloor(own, floor); return row('Texture style', choice(TEXTURE_STYLES[now] ?? [], textureStyleOf(own, now), 'Texture style', (v) => act({ textureStyles: { ...(own.textureStyles ?? {}), [now]: v } }))); };
const scaleRow = ({ own, act }) => range('Pattern size', STEP_SCALE, stepScale(own), percent, (v) => act({ stepScale: v }), 0.05, 'Smaller for more of it: more panes of glass, more stones.');
// How much the painted floor covers the map: less lets the map's own picture show through it.
const opacityRow = ({ own, act }) => range('Texture opacity', TEXTURE_OPACITY, textureOpacity(own), percent, (v) => act({ textureOpacity: v }), 0.05, 'Less lets the map\'s own picture show through the painted floor.');
const scaleShown = (c) => c.texture(c.own) || stepMenu(c.own, c.floor).strength !== null;
// Whether it throws a shadow on what is below, which one, and (`fine`, else under a More line) how soft and dark.
const shadowParts = (c, fine) => {
  const { own, floor, act } = c, shadow = castsShadow(own);
  const parts = [toggle('Casts a shadow', shadow, flip('castShadow', act), 'It throws a shadow on what is below, away from the sun and longer as the sun gets low.')];
  if (!shadow) return parts;
  const s = overShadowOf(own, floor), more = () => [range('Softness', OVER_SOFT, s.soft, percent, (v) => act({ overShadowSoft: v }), 0.05, '', 'Shadow softness'),
    range('Darkness', OVER_DARK, s.dark, percent, (v) => act({ overShadowDark: v }), 0.05, '', 'Shadow darkness')];
  parts.push(row('Shadow', choice(overShadowChoices(floor), s.kind, 'Its shadow', (v) => act({ overShadows: { ...(own.overShadows ?? {}), [floor]: v } }))));
  return [...parts, ...(fine ? more() : c.more('deck', 'More: shadow softness, darkness…', more))];
};

// Decorations (engines/motion/decorations.mjs): painted rocks, trees, puddles and the rest scattered over the region, all saved in
// its `decor` flag: on or off, where, how dense and how big; the kinds themselves are laid with the Decorations brush.
const DECOR_RANGE = { density: { min: 0, max: 2 }, scale: { min: 0.3, max: 3 } };
// How tall they all stand against their size (their shadows' length), times each one's own Decoration height from the brush.
const DECOR_TALL = { min: 0.3, max: 3 };
const times = (v) => `${Math.round(v * 100) / 100}x`;
// One breaking option's control (decor-prop-options decorPropRows): a drop-down, or Burst's number (saved when changed).
const propControl = (r, save) => {
  if (r.type === 'select') return choice(r.options, r.value, r.label, save);
  const input = element('input', 'an-rp-num'); input.type = 'number'; input.min = String(r.min); input.max = String(r.max); input.step = '1'; input.value = String(r.value);
  input.setAttribute('aria-label', r.label); input.addEventListener('change', () => save(Math.min(r.max, Math.max(r.min, Math.round(Number(input.value) || r.value)))));
  return input;
};
/** The kinds a region's Kinds row offers, as [kind, ticked] (pure): the usual ones for its place first, then any other it
 *  lists that fits the place. A kind it never listed shows unticked. */
export const decorTicks = (decor) => {
  const where = decor?.where === 'cave' ? 'cave' : 'surface', listed = decor?.kinds ?? {};
  const fits = (id) => DECOR_KINDS[id] && (DECOR_KINDS[id].set === 'both' || DECOR_KINDS[id].set === where);
  const ids = [...new Set([...DECOR_DEFAULT_KINDS[where], ...Object.keys(listed)])].filter(fits);
  return ids.map((id) => [id, !!listed[id] && listed[id].off !== true]);
};
const decorSection = (c) => {
  const { own, act, doc } = c, decor = own.decor, on = decor?.on === true, parts = [];
  parts.push(toggle('Decorations', on, (now) => act({ decor: now ? (decor?.kinds ? { on: true } : freshDecor(c.kind === 'cave' ? 'cave' : 'surface', Math.floor(Math.random() * 1e6))) : { on: false } }), 'Scatters painted rocks, trees, bushes, puddles and more over this region, the same on every screen. They cast shadows from the sun, moon and lights, change with the seasons and the weather, and trees open as a creature walks under them.'));
  // Things lifted from the map (mapbuild/map-lift.mjs) standing here break with the region's decorations (props/
  // lifted-props.mjs), so a region that has some offers the break switch with no decorations of its own.
  let lifted = 0; try { lifted = Math.max(0, Number(c.lifted?.(doc)) || 0); } catch { /* none counted */ }
  if (!on && !lifted) return parts;
  if (on) {
  const where = decor.where === 'cave' ? 'cave' : 'surface';
  parts.push(row('Where', seg([['surface', 'Outdoors'], ['cave', 'Underground']], where, (w) => act({ decor: { where: w, kinds: Object.fromEntries(DECOR_DEFAULT_KINDS[w].filter((id) => !decor.kinds?.[id]).map((id) => [id, { size: 1, amount: 1 }])) } }), 'Where'), 'Which kinds fit: trees and flowers outdoors; stalagmites, glowing mushrooms and cave pools underground.'));
  parts.push(range('How dense', DECOR_RANGE.density, Number(decor.density ?? 0.6), times, (v) => act({ decor: { density: v } }), 0.05, 'How many decorations the region holds, all kinds together.'));
  parts.push(range('Size', DECOR_RANGE.scale, Number(decor.scale ?? 1), times, (v) => act({ decor: { scale: v } }), 0.05, 'Every decoration bigger or smaller.'));
  parts.push(range('Height', DECOR_TALL, Number(decor.height ?? 1), percent, (v) => act({ decor: { height: v } }), 0.05, 'How tall every decoration here stands against its size, times its own Decoration height from the brush: taller ones throw longer shadows from the sun, the moon and nearby lights.'));
  // Which kinds it scatters: one chip each, lit while on. Off, a kind keeps its size and amount for when it comes back,
  // and what was painted of it by hand hides meanwhile (decorSettings).
  const chips = element('div', 'an-rp-chips an-rp-decor-ticks'); chips.setAttribute('role', 'group'); chips.setAttribute('aria-label', 'Kinds it scatters');
  for (const [id, ticked] of decorTicks(decor)) {
    const k = decor.kinds?.[id], b = button(DECOR_KINDS[id].label, ticked ? 'an-rp-on' : '', () => act({ decor: { kinds: { [id]: { size: k?.size ?? 1, amount: k?.amount ?? 1, off: ticked } } } }));
    b.setAttribute('data-decor-kind', id); b.setAttribute('aria-pressed', String(ticked)); chips.append(tip(b, ticked ? `${DECOR_KINDS[id].label}: scattered here. Click to leave it out.` : `${DECOR_KINDS[id].label}: left out. Click to scatter it here again.`));
  }
  parts.push(row('Kinds', chips, 'Which kinds this region scatters. Click one to leave it out, or to bring it back.', true));
  // This region's own brush: drag lays the kind picked from its ticked ones, Shift-drag rubs out what stands there, the
  // scattered ones too, one spot at a time.
  if (c.brush) { const brush = element('div', 'an-rp-buttons'), paint = button('Paint or rub out here', '', () => c.brush(doc)); paint.setAttribute('data-decor-brush', ''); brush.append(tip(paint, 'Opens the Decorations brush on this region only. Drag on the map to paint one of its ticked kinds; Shift-drag to rub out single decorations, scattered ones too. Ctrl+Z takes a stroke back. Esc or right-click to stop.')); parts.push(brush); }
  }
  if (lifted) parts.push(element('div', 'an-rp-note', `${lifted} ${lifted === 1 ? 'thing lifted from the map stands' : 'things lifted from the map stand'} here: Decorations can break covers ${lifted === 1 ? 'it' : 'them'} too.`));
  parts.push(toggle('Decorations can break', decor?.canBreak === true, (now) => act({ decor: { canBreak: now } }), (lifted ? 'A thing lifted from the map breaks as wood unless Material says otherwise, a bush or a tree by burning; one given a material of its own (the brush\'s Breaks, or its Tile configuration) keeps it, and the scene\'s Repair mends it. ' : '') + 'Crates, barrels, crystals, bushes, ferns, spiky plants, reeds, cobwebs, stalagmites and rock columns here break like breakable props, and so do town and dungeon things: sacks, urns, carts, fences, benches, tables, market stalls, braziers, candles, street lamps, gravestones, coffins and more, and indoor and water things: bookshelves, beds, desks, chests, thrones, statues, altars, potted plants, rugs, bathtubs, rowboats, mooring posts and cattails. They break from area damage, missed swings beside the target, shoves and blasts. Needs the scene\'s Breakable props on.'));
  if (decor?.canBreak === true && doc?.parent?.flags?.animater?.breakableProps !== true) parts.push(element('div', 'an-rp-note', 'Breakable props is off for this scene: nothing breaks until it is on.'));
  // How they break: the tile's Breakable prop options, one of each for the region, for every decoration whose own is Automatic.
  // (The panel's narrow label column takes the short names: "Tips over", its long name in the hint.)
  if (decor?.canBreak === true) parts.push(...decorPropRows(null, decor.prop ?? {}).map((r) => { const shown = { ...r, label: DECOR_PROP_SHORT[r.key] ?? r.label }; return row(shown.label, propControl(shown, (v) => act({ decor: { prop: { [r.key]: v } } })), DECOR_PROP_SHORT[r.key] ? `${r.label}: ${r.hint}` : r.hint); }));
  // Only breaking and its repair here: decorations are laid with the Decorations brush in the toolbar.
  // (A lifted thing is a tile: the scene's own Repair mends it, so a region with nothing else has no button.)
  if (c.repairDecor && ((on && decor.canBreak === true) || own.decorBroken?.length > 0)) {
    const buttons = element('div', 'an-rp-buttons');
    const mend = button('Repair decorations', '', () => c.repairDecor(doc)); mend.setAttribute('data-decor-repair', '');
    buttons.append(tip(mend, 'Put back every broken decoration in this region.'));
    parts.push(buttons);
  }
  return parts;
};

// Thin ice (engines/regions/thin-ice.mjs): water frozen only thinly, which holds a light creature and gives way under a
// heavy one. Off until the GM turns it on for this region, as every map-specific feature is. Every creature size the system
// knows is offered, in the system's own order, so the menu answers to the one on an actor's sheet rather than to a guess at
// which sizes a table meets. The list is built from SIZES itself, so the menu and the reader can never fall out of step and
// a size set by hand that the reader does not know still comes back as Medium rather than as a blank menu. Gargantuan holds
// everything there is, which is how a GM says "frozen hard" without turning the switch off.
const ICE_SIZE_NAMES = { tiny: 'Tiny', sm: 'Small', med: 'Medium', lg: 'Large', huge: 'Huge', grg: 'Gargantuan' };
const ICE_HOLDS = SIZES.map((v) => [v, ICE_SIZE_NAMES[v] ?? capital(v)]);
const iceParts = (c) => {
  const { own, act, doc } = c;
  const parts = [toggle('Thin ice', thinIceOn(own), (on) => act({ iceThin: on }), 'The water here is frozen only thinly, whatever the weather. The ice holds a light creature; a heavier one cracks it square by square, and a much heavier one goes straight through into the water. A fire area melts the ice it covers to open water, but only on a scene with Breakable props on. While this is on, the region\'s own steps are not used.')];
  if (!thinIceOn(own)) return parts;
  parts.push(row('Holds up to', choice(ICE_HOLDS, iceHoldsOf(own), 'Holds up to', (v) => act({ iceHolds: v })), 'A creature of this size or smaller walks over it safely. One size over cracks the ice it crosses and falls through a crack already there; two sizes over goes straight through.'));
  if (c.refreezeIce) {
    const buttons = element('div', 'an-rp-buttons');
    buttons.append(tip(button('Refreeze', '', () => c.refreezeIce(doc)), 'Every crack and every hole in this region frozen over again.'));
    parts.push(buttons);
  }
  return parts;
};

// When the step showing has a current of its own, it wins over the river's: said under Current, with a way back to the river's.
const overriddenCurrent = ({ own, floor, act }) => {
  const menu = stepMenu(own, floor);
  if (!menu.ownSpeed) return [];
  const label = STEP_SPEEDS.find(([v]) => v === menu.ownSpeed)?.[1] ?? menu.ownSpeed, note = element('div', 'an-rp-note', `The “${menu.steps[menu.current]}” step overrides it: ${label}. `);
  note.append(button('Use the river\'s', 'an-rp-link', () => act(setStepSpeed(own, floor, ''))));
  return [note];
};

// Running water breaking on the rocks painted in the map (river-rocks.mjs): off until ticked; then a way to check them on the map.
const rockParts = ({ doc, own, act, markRocks, close }) => {
  const on = own.rocksOn === true, kept = Array.isArray(own.rocks) ? own.rocks.filter((r) => r?.kept !== false).length : 0;
  const check = () => { close?.(); markRocks?.(doc); };
  const parts = [toggle('Breaks on rocks painted in the map', on, (next) => { act({ rocksOn: next }); if (next && !kept) check(); }, 'The current piles up white against the rocks the map shows in this water and trails a wake behind them, stronger the faster it runs. Its islands and tiles ticked "Waves break on it" always count.')];
  if (on && markRocks) { const line = element('div', 'an-rp-note', `${kept} kept · `); line.append(button('Check them on the map', 'an-rp-link', check)); parts.push(line); }
  return parts;
};

const trapPart = (part) => (c) => { const own = c.own.trap ? cleanTrap(c.own.trap) : null; return trapSections({ ...(c.trap ?? {}), trap: own, save: (trap) => c.act({ trap: trapUpdate(c.own.trap, trap) }), remove: c.kind === 'trap' ? null : () => c.act({ '-=trap': null, '-=trapState': null }) })[part]; };
export const SECTIONS = {
  trap: trapPart('trap'),
  trapGoes: trapPart('goes'),
  trapRolls: trapPart('rolls'),
  trapWall: trapPart('wall'),
  trapSets: trapPart('sets'),
  trapLook: trapPart('custom'),
  decor: decorSection,
  height: heightSection,
  water(c) {
    const { own, act } = c, kind = waterKindOf(own);
    const parts = [row('Kind', seg(WATER_SHORT, pickedWaterKind(own), (v) => act(waterKindFlags(own, v)), 'Kind of water'), 'How the water engine moves it, and what it sounds like.', true)];
    if (waterFlows(kind)) parts.push(row('Flows toward', compass('Flows toward', own.flowTo || 's', (v) => act({ flowTo: v }), ['wind', 'With the wind']), 'The way the water runs (north is up the map): its ripples, glints and foam are carried downstream.'),
      row('Current', seg(CURRENTS, pickedCurrent(own), (v) => act(waterCurrentFlags(own, v)), 'Current'), 'Rapids: the river runs at its hardest, breaking white in heaped foam.'), ...overriddenCurrent(c));
    if (kind === 'river' || kind === 'rapids') parts.push(...rockParts(c));
    if (kind === 'sea') parts.push(row('Waves toward', compass('Waves toward', own.waveTo ?? '', (v) => act({ waveTo: v }), ['', 'With the wind'])),
      row('Waves', seg(SEA_WAVES, own.seaWaves ?? '', (v) => act({ seaWaves: v }), 'Waves'), 'With the wind: as rough as the weather\'s wind. Any other: this sea stays that rough, whatever the weather.'),
      toggle('Waves break on tokens', own.tokensBreak === true, (on) => act({ tokensBreak: on }), 'The waves crash white against every token standing in this sea, on the side they come from. Off: only tokens and tiles ticked "Waves break on it" in their configuration. A token\'s foam waits until it stops moving.'),
      toggle('Beach along the shore', own.seaBeach !== 'off', (on) => act({ seaBeach: on ? '' : 'off' })));
    if (kind !== 'falls') parts.push(row('Depth', choice(WATER_DEPTHS, own.waterDepth ?? '', 'How deep the water is', (v) => act({ waterDepth: v }))));
    parts.push(toggle('Reflections', own.reflections !== 'off', (on) => act({ reflections: on ? '' : 'off' }), 'Still water mirrors creatures, tiles, fires and the moon. Off in Scene configuration turns them off everywhere.'),
      toggle('Freezes in the cold', own.noFreeze !== true, (on) => act({ noFreeze: !on }), 'Off: stays open in a hard frost, like a hot spring or a fast river.'),
      ...iceParts(c),
      toggle('Water sound', soundOn(own), (on) => act({ regionSound: on ? '' : 'off' })));
    parts.push(...c.more('water', 'More: drips, coast, waterfall…', () => [...SECTIONS.drips(c),
      toggle('Coast waves and tide', said(own, 'sea'), flip('sea', act), 'Waves wash in on its shores, the wet sand moves with the tide, and crabs keep to the shore.'),
      toggle('Waterfall spray', said(own, 'waterfall'), flip('waterfall', act), 'The water falls the way it flows, with foam at its foot, mist and a rainbow in the spray.')]));
    return parts;
  },

  drips(c) {
    const { own, act, kind } = c, on = !!own.drips;
    const parts = [toggle('Drips from the ceiling', on, flip('drips', act), 'Water seeps through the ceiling and drips into a pool here, its rings bending the floor seen through it. Over open water, the water itself rings.')];
    if (!on) return parts;
    parts.push(row('Pace', seg(DRIP_PACE, own.dripPace ?? '', (v) => act({ dripPace: v }), 'Drip pace')),
      row('Pool', seg(DRIP_POOL, own.dripDepth ?? '', (v) => act({ dripDepth: v }), 'Pool depth'), 'A puddle shows the floor through it; a pool or deep water is a water floor for anyone walking through.'));
    if (kind !== 'water') parts.push(toggle('Dripping sound', soundOn(own), (on_) => act({ regionSound: on_ ? '' : 'off' })));
    return parts;
  },

  ground(c) {
    const { own, floor, act } = c, textured = c.texture(own);
    const parts = [row('Floor', choice(withFloor(GROUND_FLOORS, own.floor), own.floor || '', 'Floor', (v) => c.toFloor({ floor: v })), 'What creatures walk on here: their footsteps, sounds and prints. From the scene: whatever the scene\'s floor is.')];
    parts.push(toggle('Over water', false, (on) => { if (on) c.toFloor(kindFlags('deck', own)); }, OVER_WATER_TIP));
    if (stepMenu(own, floor).grassy) parts.push(toggle('Changes with the seasons', c.season(own), (on) => act({ season: on ? 'on' : 'off' })));
    // Only when the scene has Fire spreads on: grass and field floors burn unless this says otherwise.
    if (c.fireSpreads?.()) parts.push(toggle('Burns', regionBurns(own, own.floor || floor), (on) => act({ burns: on }), 'Fire runs through the grass here, square by square.'));
    parts.push(toggle('Floor texture', textured, (on) => act({ texture: on ? 'on' : 'off' }), 'Paint the floor here, over the map.'));
    if (textured) parts.push(styleRow(c), opacityRow(c));
    if (scaleShown(c)) parts.push(scaleRow(c));
    // A raised floor (a stage, a balcony) can throw a shadow too: rarely, so it waits under More.
    parts.push(...c.more('ground', 'More: its shadow…', () => shadowParts(c, true)));
    return parts;
  },

  cavern(c) {
    const { own, floor, act } = c, menu = caveMenu(own, floor), parts = [];
    if (!menu || menu.choosable) parts.push(row('Holds', seg(CAVE_CHOICES, menu?.kind ?? '', (v) => c.toFloor(caveKindFlags(own, v)), "What's here"), '', true));
    if (menu?.tones) parts.push(row(menu.toneLabel, seg(menu.tones, menu.tone, (tone) => act({ cavern: `${menu.kind}-${tone}` }), menu.toneLabel)));
    if (menu?.steps) parts.push(row('Stage', seg(menu.steps.map((name, i) => [i, name]), menu.step, (i) => act({ caveStep: i }), 'Stage'), '', true),
      range('Size', menu.sizeRange, menu.size, percent, (v) => act({ caveSize: v }), 0.05),
      range('How many', CAVE_AMOUNT, menu.amount, percent, (v) => act({ caveAmount: v }), 0.1));
    parts.push(...c.more('cavern', 'More: cobwebs, steam, bad air…', () => [row('Cavern', choice(CAVE_KINDS, own.cavern ?? '', 'Cavern', (v) => act({ cavern: v })), 'Every cavern effect: cobwebs in its corners, water down its walls, steam from its floor, or bad air that starves the fires.', true)]));
    return parts;
  },

  air(c) {
    const { own, kind, act } = c;
    const parts = [toggle('Roof', c.roofed, (on) => c.setRoof(on), "Keeps the weather, the sun and the sky's light out, as indoors or in a cave: Foundry's Suppress Weather on this region. Open to the sky below lets it in through a hole."),
      row('Weather', choice([['', 'As the scene'], ...c.weathers()], own.regionWeather ?? '', 'Weather here', (v) => act({ regionWeather: v })), "Weather drawn only inside this region, in place of the scene's. Only the look: the ground, sounds and footsteps stay as the scene's."),
      row('Climate', seg(CLIMATES, own.cold ?? '', (v) => act({ cold: v }), 'Climate here'), "Whether creatures' breath shows inside, whatever the scene's climate.")];
    parts.push(toggle('Tavern murmur', said(own, 'tavern'), flip('tavern', act), 'The murmur of a crowd inside: loud in here, faint through the walls, spilling out of an open door.'));
    // A room's dressing: a cave sets it in its own section, every other kind here.
    const dressing = () => (kind === 'cave' ? [] : [row('Room dressing', choice(withFloor(ROOM_DRESSING, own.cavern), own.cavern ?? '', 'Room dressing', (v) => act({ cavern: v })), 'Cobwebs in its corners, water down its walls, steam from its floor, or bad air that starves the fires.')]);
    const openings = () => {
      const out = [toggle('Opens to the outside', said(own, 'opensOutside'), flip('opensOutside', act), 'A way out to the open air: stairs up, a cave mouth, an air shaft. The air indoors flows toward it.'),
        toggle('Open to the sky', said(own, 'openSky'), flip('openSky', act), 'The weather reaches the floor here, and underground the sky shows through: a hole in the roof, a shaft.'),
        toggle('Open sides', said(own, 'openSides'), flip('openSides', act), "Roofed, but with no wall where the roof ends: a porch, a cart lodge, a lean-to. Smoke leaves along that open edge. Off, the roof's own outline holds smoke in and only doors, windows and holes let it out — which is right for a building, whose walls are the real enclosure.")];
      if (said(own, 'openSky')) out.push(row('Window', choice(SKY_WINDOWS, skyWindowOf(own), 'Window in it', (v) => act({ skyWindow: v }))));
      if (said(own, 'openSky') && skyWindowOf(own)) out.push(range('Pane size', WINDOW_PATTERN, patternScaleOf(own.skyPattern), percent, (v) => act({ skyPattern: v }), 0.05, "How big the window's panes are in its light.", 'Window pattern size'));
      return out;
    };
    const edge = () => [range('Weather edge', INDOOR_EDGE, indoorEdgeOf(own), (v) => v.toFixed(1), (v) => act({ indoorEdge: v }), 0.1, 'Where this region keeps the weather out or is open to the sky: how far the weather fades in at its edge, in squares. 0 is a hard line.')];
    if (kind === 'cave') parts.push(...openings(), ...c.more('air', 'More: weather edge…', edge));
    else if (kind === 'indoors') parts.push(...openings(), ...c.more('air', 'More: weather edge, cobwebs…', () => [...edge(), ...dressing()]));
    else parts.push(...c.more('air', 'More: openings, weather edge, cobwebs…', () => [...openings(), ...edge(), ...dressing()]));
    return parts;
  },

  deck(c) {
    const { own, floor, act } = c, parts = [row('Floor', choice(withFloor(DECK_FLOORS, own.floor || floor), own.floor || floor, 'Floor', (v) => c.toFloor({ floor: v }))),
      toggle('Over water', true, (on) => { if (!on) c.toFloor(kindFlags('ground', own)); }, OVER_WATER_TIP)];
    if (floorBody(floor).post) {
      parts.push(row('Built as', seg(DOCK_STYLES, dockStyleOf(own), (v) => act({ dockStyle: v }), 'Built as'), 'Plain is the floor and its shadow; old boards and a railed pier show edge boards, planks and beam ends.', true));
      if (dockStyleOf(own)) parts.push(toggle('Posts', showsPosts(own), flip('overPosts', act), 'What holds it up along its long edges, standing in the water.'));
    }
    return [...parts, ...shadowParts(c, false)];
  },

  steps(c) {
    const { own, floor, act } = c;
    // Thin ice is this region's step, whatever the weather (engines/motion/region-steps.mjs activeStep), so every
    // control here would be thrown away: the section says so instead of offering a step to pick or hide.
    if (thinIceOn(own)) return [element('div', 'an-rp-note', 'Thin ice sets this region\'s step: it is frozen over whatever the weather. Turn Thin ice off under Water to pick steps here.')];
    const menu = stepMenu(own, floor), chips = element('div', 'an-rp-steps');
    menu.steps.forEach((name, i) => { const chip = button(name, i === menu.current ? 'an-rp-on' : '', () => act(changeStep(own, floor, i, c.at))); chip.setAttribute('data-step', String(i)); chips.append(chip); });
    const parts = [tip(chips, menu.walks === MAP_FLOOR ? 'This step gives the ground back to the map: nothing drawn, and it walks as the scene\'s floor.' : menu.walks ? `This step walks as ${menu.walks}: its footsteps, sounds and prints.` : '')];
    // The water's current while this step shows (not how fast the steps change): the river's, or its own.
    if (menu.ownSpeed !== null) parts.push(row('Current here', seg(STEP_SPEEDS, menu.ownSpeed, (v) => act(setStepSpeed(own, floor, v)), 'Current here'), 'How fast the water runs while this step shows. As the river: the Current set under Water.', true));
    if (menu.strength !== null) parts.push(range('Strength', STEP_STRENGTH, menu.strength, percent, (v) => act(setStepStrength(own, floor, v)), 0.1, 'How much of its look this step puts down.', 'Look strength'));
    if (activeStep(own) || own.stepHidden) parts.push(toggle('Hide this step', menu.hidden, (on) => act({ stepHidden: on })));
    parts.push(button('Edit steps…', 'an-rp-more an-rp-link', () => { c.close(); c.edit(c.doc); }));
    return parts;
  },

  animals(c) {
    const { own, kind, act } = c, now = own.regionAnimals ?? {};
    // Every kind counted: how many the region has of it (a hawk one unless set), its number on the card; click for one
    // more, right-click for one fewer, saved as that number.
    const counts = regionAnimalCounts(own), amountOf = (k) => counts[k] > 0;
    const card = (k, label) => {
      const n = counts[k] ?? 0, most = k === 'hawks' ? MOST_HAWKS : MOST_COUNT;
      // (While a save is on its way, a click would only repeat it.)
      const set = (to) => { if (c.saving?.()) return; const next = Math.max(0, Math.min(most, to)); if (next !== n) act({ regionAnimals: { ...now, [k]: String(next) } }); };
      const b = button('', n ? 'an-rp-animal an-rp-on' : 'an-rp-animal', () => set(n + 1));
      b.addEventListener('contextmenu', (e) => { e.preventDefault(); set(n - 1); });
      b.setAttribute('aria-label', `${label}: ${n}`); b.setAttribute('data-animal', k); tip(b, `${n === 0 ? 'None' : n}. Click for one more, right-click for one fewer.`);
      b.append(icon(ANIMAL_ICONS[k] ?? 'fa-paw'), element('span', '', label), element('div', 'an-rp-count', String(n)));
      return b;
    };
    const group = ([name, list]) => { const grid = element('div', 'an-rp-animals'); for (const [k, label] of list) grid.append(card(k, label)); return [element('div', 'an-rp-group', name), grid]; };
    const first = ANIMALS_FIRST[kind] ?? REGION_ANIMAL_GROUPS.map(([name]) => name);
    const shown = REGION_ANIMAL_GROUPS.filter(([name, list]) => first.includes(name) || list.some(([k]) => amountOf(k))).sort(([a], [b]) => (first.indexOf(a) + 1 || 99) - (first.indexOf(b) + 1 || 99));
    const rest = REGION_ANIMAL_GROUPS.filter((g) => !shown.includes(g));
    const parts = shown.flatMap(group);
    if (rest.length) parts.push(...c.more('animals-kinds', 'More animals…', () => rest.flatMap(group)));
    parts.push(range('Their size', ANIMAL_SIZE, animalSizeOf(own), percent, (v) => act({ regionAnimalSize: v }), ANIMAL_SIZE.step),
      range('Their pace', ANIMAL_PACE, Math.round(animalPaceOf(own.regionAnimalPace) * 100), (v) => `${v}%`, (v) => act({ regionAnimalPace: v }), ANIMAL_PACE.step, 'How fast the animals here live: how quickly they walk, fly and swim, and how often they do anything. On top of the map\'s own pace (Animals panel).'),
      toggle('Animal sounds', own.animalSound !== 'off', (on) => act({ animalSound: on ? '' : 'off' })),
      toggle('Out in the dark too', outAtAllHours(own), (on) => act({ animalHours: on ? 'all' : '' }), 'The day\'s animals here (snakes, insects, deer, rabbits, birds and the rest) stay out at night, in a dark scene and underground, instead of going in as it gets dark: for a dungeon or a cave. The dark still dims them like the rest of the map.'));
    const kept = own.keepOut ?? {}, keeps = (k) => (k === 'all' ? kept.all === true : keepsOut({ ...kept, all: false }, k));
    const named = KEEP_OUT.filter(([k]) => keeps(k)).map(([, label]) => label.toLowerCase());
    parts.push(...c.more('keep', `Keep out: ${named.length ? named.join(', ') : 'none'}`, () => {
      const chips = element('div', 'an-rp-chips');
      for (const [k, label] of KEEP_OUT) { const on = keeps(k), b = button(label, on ? 'an-rp-on' : '', () => act({ keepOut: { ...kept, [k]: !on } })); b.setAttribute('aria-pressed', String(on)); b.setAttribute('data-keep-out', k); chips.append(b); }
      return [tip(chips, 'The creatures picked never come in here: a sealed room, a shrine, a garden. High fliers go round it.')];
    }));
    return parts;
  },

  look(c) {
    const { own, kind, act } = c, groundless = kind !== 'ground' && kind !== 'indoors', parts = [];
    if (groundless && kind !== 'lava') parts.push(toggle('Floor texture', c.texture(own), (on) => act({ texture: on ? 'on' : 'off' }), 'Paint the floor here, over the map.'));
    if (groundless && c.texture(own)) parts.push(styleRow(c), opacityRow(c));
    if (groundless && scaleShown(c)) parts.push(scaleRow(c));
    // Floor cover here: as the scene says (its configuration), off, or this region's own amount, even where the scene has none.
    if (kind !== 'cave') parts.push(row('Floor cover', choice(COVER_CHOICES, own.floorCover ?? '', 'Floor cover here', (v) => act({ floorCover: v })), 'Small plants, flowers, leaves or pebbles of its floor that part as creatures walk through them, with the season and the weather. As the scene: what its configuration says.'));
    parts.push(row('Creatures inside', choice([['', 'None'], ...c.presets().map((n) => [n, n])], own[REGION_LOOK_FLAG] ?? '', 'Animater look', (v) => act({ [REGION_LOOK_FLAG]: v })), 'A Tokenshade look every creature inside shows, fading in as they step in: haunted ground, a forge’s warmth, deep water.'));
    if (kind !== 'lava') parts.push(...c.more('look', 'More: soft edge…', () => {
      const soft = own.stepEdgeOff !== true, out = [toggle('Soft edge', soft, (on) => act({ stepEdgeOff: !on }), "Off: the region's own hard line.")];
      if (soft) out.push(range('Softness', STEP_EDGE, stepEdge(own), (v) => v.toFixed(1), (v) => act({ stepEdge: v }), 0.1, '', 'Edge softness'));
      return out;
    }));
    // Lava has no ground section to hold its shadow (raised lava, a forge's trough): it waits here.
    if (kind === 'lava') parts.push(...c.more('look', 'More: its shadow…', () => shadowParts(c, true)));
    return parts;
  },
};

// Map painting's Heights, in the panel: a raised part's height (typed or stepped), how its cliff looks; a crossing's kind and
// its two ends' heights (each following the ground under it until set by hand; cleared, it follows again).
const CLIFF_LOOKS = [['', 'Rock'], ['earth', 'Earth'], ['none', 'None']];
// Its edge: a cliff (sheer, walled) or a hill (a slope all round). (Roi: "we need another toggle for cliff or hill".)
const EDGE_KINDS = [['', 'Cliff'], ['hill', 'Hill']];
// A height in the scene's units: typed, or stepped a grid's distance at a time; '' for none (when `blank` is offered).
const heightField = (value, step, units, save, blank = '') => {
  const box = element('div', 'an-rp-num'), input = element('input'), shown = (v) => (v === null || v === undefined ? blank : `${v}`);
  input.type = 'text'; input.inputMode = 'decimal'; input.value = shown(value); input.setAttribute('aria-label', 'Height'); input.placeholder = blank;
  const put = (v) => { if (v === null) { save(null); return; } const n = Math.round(Math.min(HEIGHT_MAX, Math.max(0, v)) * 2) / 2; save(n); };
  const read = () => { const raw = input.value.trim().replace(new RegExp(`\\s*${units}$`, 'i'), ''); if (!raw) return null; const n = Number(raw); return Number.isFinite(n) ? n : undefined; };
  input.addEventListener('change', () => { const v = read(); if (v === undefined) { input.value = shown(value); return; } put(v); });
  const less = button('−', '', () => put(Math.max(0, (Number(value) || 0) - step))), more = button('+', '', () => put((Number(value) || 0) + step));
  less.setAttribute('aria-label', 'Lower'); more.setAttribute('aria-label', 'Higher');
  box.append(less, input, element('span', 'an-rp-unit', units), more); return box;
};
// The scene's cliff walls, Block or Open; shown changed at once (the scene's save does not redraw the panel).
const WALL_CHOICES = [[true, 'Block'], [false, 'Open']];
const wallsSeg = (walls) => {
  const box = element('div', 'an-rp-seg'); box.setAttribute('role', 'group'); box.setAttribute('aria-label', 'Cliff walls');
  const kids = [], show = (now) => { for (const [b, value] of kids) { const on = value === now; b.className = on ? 'an-rp-on' : ''; b.setAttribute('aria-pressed', String(on)); } };
  for (const [value, text] of WALL_CHOICES) { const b = button(text, '', () => { if (walls.get() === value) return; walls.set(value); show(value); }); kids.push([b, value]); box.append(b); }
  show(walls.get() !== false); return box;
};
// A choice of the scene's, shown changed at once (the scene's save does not redraw the panel): [value, label] options, { get, set }.
const VIEW_CHOICES = [['side', 'Side'], ['topdown', 'Top-down']];
const choiceSeg = (options, store, label) => {
  const box = element('div', 'an-rp-seg'), kids = []; box.setAttribute('role', 'group'); box.setAttribute('aria-label', label);
  const show = (now) => { for (const [b, value] of kids) { const on = value === now; b.className = on ? 'an-rp-on' : ''; b.setAttribute('aria-pressed', String(on)); } };
  for (const [value, text] of options) { const b = button(text, '', () => { if (store.get() === value) return; store.set(value); show(value); }); kids.push([b, value]); box.append(b); }
  show(store.get()); return box;
};
const crossingButtons = (c) => { const box = element('div', 'an-rp-seg'); box.setAttribute('role', 'group'); box.setAttribute('aria-label', 'Add crossing'); for (const [kind, name] of CROSSING_KINDS) box.append(button(name, '', () => { c.close?.(); c.addCrossing(kind); })); return box; };
function heightSection(c) {
  const { own, act, doc } = c, grid = doc?.parent?.grid ?? globalThis.canvas?.scene?.grid, units = grid?.units || 'ft', step = Number(grid?.distance) > 0 ? Number(grid.distance) : 5;
  const h = readHeight(own), r = readRamp(own);
  if (h !== null) {
    // (Renamed along with it while it keeps the name the brush gave it.)
    const rename = (n) => { if (/^Raised\b/.test(doc?.name ?? '')) void doc?.update?.({ name: heightName(n, units) }); };
    return [row('Height', heightField(h, step, units, (n) => { if (!(n > 0)) return; act({ height: n }); rename(n); }), 'How high its top stands over the level\'s floor. Walking tokens take this height when they step onto it.'),
      row('Edge', seg(EDGE_KINDS, own.edgeKind === 'hill' ? 'hill' : '', (v) => act({ edgeKind: v }), 'Edge'), 'Cliff: a sheer drop, drawn as rock, with walls that stop movement. Hill: a slope on every side, walked up and down, no walls.'),
      ...(own.edgeKind === 'hill' ? [] : [row('Cliff look', seg(CLIFF_LOOKS, own.cliffLook ?? '', (v) => act({ cliffLook: v }), 'Cliff look'), 'Where the ground drops away from it: a rock face, a bank of earth, or nothing drawn (it stays raised).')]),
      // (Roi, of the panel: "why not add it there too? as well as adding a crossing for ease of use". The scene's setting, the same
      // as the tick on Map painting's Heights tab: a scene off and one part on would only puzzle.)
      ...(c.cliffWalls ? [row('Cliff walls', wallsSeg(c.cliffWalls), 'Stops tokens walking up or down its cliffs (not sight). The scene\'s setting: the same as the tick on Map painting\'s Heights tab.')] : []),
      // (Roi: "add top down mode toggle on the region popup". The scene's setting, as on the Heights tab.)
      ...(c.cliffView ? [row('Cliff view', choiceSeg(VIEW_CHOICES, c.cliffView, 'Cliff view'), 'Side: the rock face hangs down the map, for maps drawn at an angle. Top-down: an inked rim with a ring every 5 ft, for maps drawn straight from above. The scene\'s setting, the same as on Map painting\'s Heights tab.')] : []),
      ...(c.addCrossing ? [row('Add crossing', crossingButtons(c), 'Opens Map painting on Heights with that crossing picked: drag from the low ground up across its edge.')] : [])];
  }
  if (r) {
    const ramp = { ...own.ramp }, save = (change) => act({ ramp: { ...ramp, ...change } });
    return [row('Kind', seg(CROSSING_KINDS, r.kind, (v) => { save({ kind: v === 'ramp' ? '' : v }); if (CROSSING_KINDS.some(([, name]) => name === doc?.name)) void doc?.update?.({ name: Object.fromEntries(CROSSING_KINDS)[v] }); }, 'Kind of crossing'), 'A ramp slopes along the ground; a ladder or a rope goes straight up a cliff; a bridge spans over lower ground, walked only by those at its height.', true),
      row('From', heightField(r.lo, step, units, (n) => save({ lo: n }), 'ground'), 'Its first end\'s height. Left empty, it follows the ground there.'),
      row('To', heightField(r.hi, step, units, (n) => save({ hi: n }), 'ground'), 'Its other end\'s height. Left empty, it follows the ground there.')];
  }
  return [element('div', 'an-rp-none', 'Not raised: paint it with Map painting\'s Heights tab.')];
}
