// What a boss arrival or defeat sounds like: [at, cue, {volume, rate}] lists ported from the approved mock's sound layer
// (tools/fx-gallery/boss-presence-mock.html), played from files Animater already bundles. The creature's own cries are the
// cues 'roar' (its attack cry) and 'death'; the host picks those from its voice. Pure: the runtime schedules, main plays.
import { walkPlan } from './boss-presence-model.mjs';
const SND = 'modules/animater/assets/sounds/';
const THUD = (i) => `thud${i % 5}`;
const FILES = {
  thud0: 'surfaces/kenney/impactSoft_heavy_000.ogg', thud1: 'surfaces/kenney/impactSoft_heavy_001.ogg', thud2: 'surfaces/kenney/impactSoft_heavy_002.ogg',
  thud3: 'surfaces/kenney/impactSoft_heavy_003.ogg', thud4: 'surfaces/kenney/impactSoft_heavy_004.ogg',
  fire: 'surfaces/freesound/fire-burst-260554-0.ogg', cold: 'surfaces/freesound/frost-crack-114253-0.ogg', coldShatter: 'surfaces/freesound/frost-crack-422619-0.ogg',
  electricity: 'surfaces/freesound/electric-arc-403253-0.ogg', spark: 'surfaces/freesound/electric-arc-189630-0.ogg',
  acid: 'surfaces/freesound/acid-fizz-713705-0.ogg', acid2: 'surfaces/freesound/acid-fizz-771957-0.ogg', hiss: 'surfaces/freesound/steam-hiss-438640-0.ogg',
  gust: 'underground/door-wind/door-wind-575272-0.ogg', boom: 'props/explosion/tannerite-forest-530162.ogg', boom2: 'props/explosion/tannerite-tree-530163.ogg',
  rumble: 'underground/cave-in/cave-in-336023-0.ogg',
  pebble0: 'underground/pebbles/pebble-364711-0.ogg', pebble1: 'underground/pebbles/pebble-475287-1.ogg', pebble2: 'underground/pebbles/pebble-569510-0.ogg',
  crumble: 'props/stone/rock-crumble-391919.ogg', stoneCrumble: 'props/stone/stone-crumble-521956.ogg', smallRocks: 'props/stone/small-rocks-576108.ogg',
  stoneHit: 'props/stone/stone-impact-513694.ogg', splash: 'props/splash/water-splash-186748.ogg',
  plop0: 'wildlife/splash/plop-272392-0.ogg', plop1: 'wildlife/splash/plop-692839-0.ogg', plop2: 'wildlife/splash/plop-692839-1.ogg',
  wings: 'wildlife/wings/wings-19295-0.ogg', bat0: 'underground/bats/bat-wing-546823-0.ogg', bat1: 'underground/bats/bat-wing-546823-1.ogg',
  flies: 'places/flies-198278-0.ogg', glass: 'props/glass/bottle-shatter-202093.ogg',
  slice: 'surfaces/kenney/knifeSlice.ogg', slice2: 'surfaces/kenney/knifeSlice2.ogg', chop: 'surfaces/kenney/chop.ogg',
  // A blink: a crystal shimmer as space bends, then the snap of it arriving (no wind).
  shimmer: 'surfaces/freesound/ward-chime-707618-9.ogg', snap: 'surfaces/freesound/ward-chime-570853-0.ogg',
  // A smaller walker's footfalls.
  step0: 'surfaces/freesound/dirt-step-353799-0.ogg', step1: 'surfaces/freesound/dirt-step-353799-1.ogg', step2: 'surfaces/freesound/dirt-step-353799-2.ogg',
  // A surfacer wading out; a dropper's claws on the ceiling; an ooze's pool; a ghost turning solid.
  wade0: 'surfaces/freesound/water-step-861369-0.ogg', wade1: 'surfaces/freesound/water-step-861369-1.ogg', wade2: 'surfaces/freesound/water-step-861369-2.ogg',
  scrape0: 'surfaces/freesound/climb-816743-0.ogg', scrape1: 'surfaces/freesound/climb-816743-1.ogg',
  squish: 'surfaces/freesound/squish-802616-0.ogg', heap: 'surfaces/freesound/squish-680447-0.ogg', ooze0: 'surfaces/freesound/ooze-step-837146-0.ogg', ooze1: 'surfaces/freesound/ooze-step-837146-1.ogg',
  bowl: 'surfaces/freesound/ward-chime-150453-0.ogg',
};
// Long files are cut short (seconds, then faded): the door wind is 15 s and the flies 22 s, far longer than their beat.
const CAP = { gust: 1.8, flies: 2.8, rumble: 3 };
export const BOSS_SOUND_FILES = Object.freeze(Object.fromEntries(Object.entries(FILES).map(([k, f]) => [k, SND + f])));

// The energy's own beat at the reveal (the blasts' choices, quieter).
// Each matches what is drawn for it (boss-arrivals.mjs energyBeat): radiant's glints a crystal shimmer, force's shockwave a
// hard snap, psychic's tremble a low ringing bowl, void's dark smoke a low wind; sonic's three ripples are three beats.
const ENERGY = { fire: [['fire', 0.45, 1]], cold: [['cold', 0.45, 1]], electricity: [['electricity', 0.45, 1]], acid: [['acid', 0.45, 1]], poison: [['hiss', 0.4, 1]],
  void: [['gust', 0.45, 0.45]], radiant: [['shimmer', 0.45, 0.9]], force: [['snap', 0.55, 0.7]], psychic: [['bowl', 0.3, 0.6]],
  sonic: [0, 0.25, 0.5].map((d) => [THUD(d * 4), 0.45, 1.4, d]) };
const lister = () => { const L = []; return [L, (t, cue, volume = 1, rate = 1) => L.push([t, cue, CAP[cue] ? { volume, rate, len: CAP[cue] } : { volume, rate }])]; };

// `landsAt` is when a flyer touches down (the flyover's own landing time); the mock's 3.4 when not given. The flyover plays
// its own wingbeats and landing boom, so a flyer only roars and gives its energy's beat here.
export function arrivalSounds({ mode = 'walk', weight = 1, energy = 'none', landsAt } = {}) {
  const w = Number(weight) || 1, [L, at] = lister();
  let reveal = 1.8;
  // A walker's footfalls on its steps (walkPlan, as the picture takes them): heavy thuds for the big ones, dirt steps for
  // the rest; it roars once it has stopped.
  if (mode === 'walk') {
    const p = walkPlan(w);
    p.at.forEach((t, i) => {
      if (p.heavy) { at(t, THUD(i), 0.95, 0.55); if (p.huge) at(t, 'boom2', 0.18, 0.6); }
      else at(t, `step${i % 3}`, 0.4, w >= 3 ? 0.85 : 1);
    });
    reveal = p.arrive;
    if (p.heavy) at(reveal, 'boom', 0.35, 0.7); else at(reveal, THUD(1), 0.5, 0.9);
  }
  if (mode === 'fly') reveal = Number(landsAt) > 0 ? Number(landsAt) : 3.4;
  if (mode === 'burrow') { reveal = 3.1; at(0.7, 'rumble', 0.55, 0.7); [1.3, 1.9, 2.5].forEach((t, i) => at(t, `pebble${i % 3}`, 0.45, 1)); at(3.0, 'crumble', 0.9, 1); at(3.0, 'stoneCrumble', 0.7, 0.8); at(3.0, THUD(2), 0.9, 0.5); }
  // Bubbles while its shadow rises, the splash as it breaks the surface, then a water step each stride as it wades out,
  // the last on dry ground as it steps out.
  if (mode === 'swim') { reveal = 3.0; [1.0, 1.7, 2.4].forEach((t, i) => at(t, `plop${i % 3}`, 0.4, 0.8)); at(3.0, 'splash', 0.95, 0.9); ['wade0', 'wade1', 'step0'].forEach((cue, i) => at(3.95 + i * 0.5, cue, 0.45, 0.85)); at(5.3, THUD(3), 0.7, 0.6); }
  // Grit sifting down and its claws scraping overhead while its shadow prowls, then the landing.
  if (mode === 'climb') { reveal = 2.95; [0.6, 1.3, 2.0].forEach((t, i) => at(t, `pebble${i % 3}`, 0.4, 1.1)); at(1.0, 'scrape0', 0.3, 0.8); at(1.75, 'scrape1', 0.35, 0.75); at(2.95, 'stoneHit', 0.9, 0.9); at(2.95, THUD(4), 0.95, 0.5); }
  // A cold wind as the lights fail, its cry as it glides out of the wall, a low ringing as it turns solid.
  if (mode === 'incorporeal') { reveal = 3.4; at(0.3, 'gust', 0.55, 0.6); at(1.4, 'roar', 0.55, 0.85); at(2.6, 'gust', 0.4, 0.5); at(3.4, 'bowl', 0.3, 0.5); }
  // The failing lights crackle as they stutter, a shimmer before the dark beat, the snap of it arriving.
  if (mode === 'teleport') { reveal = 1.6; [0.45, 0.8, 1.0].forEach((t, i) => at(t, 'spark', 0.1 + 0.04 * i, 0.6 + 0.15 * i)); at(1.15, 'shimmer', 0.4, 0.75); at(1.6, 'snap', 0.6, 0.9); at(1.6, 'spark', 0.2, 0.7); at(1.6, THUD(0), 0.7, 0.7); }
  // Stone grinding as the tremors build (grit with the quickest ones), the crack as it wakes.
  if (mode === 'dormant') { reveal = 2.6; at(0.5, 'crumble', 0.45, 0.6); at(1.4, 'smallRocks', 0.5, 1); at(1.8, 'pebble1', 0.35, 1); at(2.05, 'pebble2', 0.4, 1.1); at(2.3, 'stoneCrumble', 0.85, 0.85); }
  // A wet squelch as the pool spreads, slime working as it swells, a heavy squish as it heaps up; then its roar.
  if (mode === 'amorphous') { reveal = 2.6; at(0.4, 'squish', 0.4, 0.7); at(1.1, 'ooze0', 0.4, 0.8); at(1.7, 'ooze1', 0.45, 0.75); at(2.2, 'heap', 0.6, 0.7); }
  if (mode === 'swarm') { reveal = 3.1; [0.4, 0.9, 1.4, 1.9, 2.4].forEach((t, i) => at(t, `bat${i % 2}`, 0.25 + 0.08 * i, 1)); at(0.6, 'flies', 0.45, 1); }
  if (mode !== 'incorporeal') at(reveal + 0.3, 'roar', 0.9, 1);
  for (const [cue, volume, rate, delay = 0] of ENERGY[energy] ?? []) at(reveal + delay, cue, volume, rate);
  return L;
}

const OWN = { fire: 'fire', cold: 'cold', electricity: 'electricity', acid: 'acid', poison: 'hiss' };
const WINDY = { void: 0.45, radiant: 1.25, force: 0.6, sonic: 0.85, psychic: 0.5 };
const NO_FALL = new Set(['poison', 'psychic', 'slashing', 'piercing', 'bludgeoning']);
export function defeatSounds({ kind = 'bludgeoning', weight = 1 } = {}) {
  const k = kind, heavy = (Number(weight) || 1) >= 4, [L, at] = lister();
  if (OWN[k]) at(0, OWN[k], 0.95, 1);
  if (WINDY[k]) at(0, 'gust', k === 'psychic' ? 0.45 : 0.75, WINDY[k]);
  if (!NO_FALL.has(k)) { at(0, THUD(0), 0.85, 0.7); if (heavy) at(0.32, THUD(1), 0.85, 0.6); }
  if (k === 'cold') { at(1.8, 'coldShatter', 0.9, 1); at(1.8, 'glass', 0.45, 0.7); }
  if (k === 'electricity') [0, 1, 2, 3].forEach((i) => at(1.0 + i * 0.5, 'spark', 0.4, 1.3));
  if (k === 'fire') at(2.4, 'hiss', 0.3, 0.7);
  if (k === 'acid') { at(0.6, 'acid2', 0.6, 1); at(2.2, 'hiss', 0.3, 0.8); }
  if (k === 'sonic') [0, 0.35, 0.7, 1.05, 1.4].forEach((t) => at(t, THUD(2), 0.5, 1.2));
  if (k === 'force') at(0, THUD(3), 1, 0.6);
  if (k === 'slashing') { at(0, 'slice', 0.95, 1); at(0.05, 'chop', 0.7, 0.9); }
  if (k === 'piercing') at(0, 'slice2', 0.9, 1.3);
  if (k === 'bludgeoning') { at(0, THUD(2), 1, 0.8); at(0, 'stoneHit', 0.55, 1); at(1.0, THUD(4), 0.6, 0.7); }
  at(0.4, 'death', 0.9, 1);
  if (heavy) { at(1.25, 'boom2', 0.5, 0.7); at(1.25, THUD(3), 0.9, 0.5); }
  return L;
}
