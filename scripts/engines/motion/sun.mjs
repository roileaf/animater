// The sun over a scene, for the shadows creatures cast (movement-feel.mjs shadowFall): where it shines from, how high
// it stands and how strong it is. It follows the time of day (Foundry's clock, or a calendar module's own day with its
// sunrise and sunset), or stays where the scene fixes it, or the scene has none. Angles are screen degrees (0 right,
// 90 down) toward the sun, as surrounding-light.mjs gives a light's; `height` is degrees above the horizon.

// Where the light shines from, by compass (north up), as screen degrees toward it.
export const COMPASS = Object.freeze({ n: -90, ne: -45, e: 0, se: 45, s: 90, sw: 135, w: 180, nw: -135 });
// How high the sun stands for the scene's fixed choice.
export const SUN_HEIGHTS = Object.freeze({ low: 15, mid: 40, high: 65 });
// The fixed sun when a scene sets nothing: the top left, fairly high (the light Animater's shadows always had).
export const DEFAULT_SUN = Object.freeze({ angle: COMPASS.nw, height: 55, strength: 1 });

const clamp01 = (v) => Math.min(1, Math.max(0, v));

// The sun at `day` (0–1 through the day, midnight to midnight) between `sunrise` and `sunset` (the same fractions), where it
// is in the sky (solarGeometry): as high as it stands for the season (a summer noon high, a winter one low), rising north
// of east in summer and south of it in winter, due south at noon (north up), `east` the screen degrees toward the map's
// east. It fades in and out over its first and last few degrees. null at night.
export function sunFromClock({ day, sunrise = 0.25, sunset = 0.75, east = COMPASS.e } = {}) {
  const f = ((Number(day) % 1) + 1) % 1;
  if (!(sunset > sunrise) || f <= sunrise || f >= sunset) return null;
  const { latitude, declination, noon } = solarGeometry({ sunrise, sunset }), hour = 2 * Math.PI * (f - noon), lat = latitude * RAD, dec = declination * RAD;
  const height = Math.max(0, sunElevation({ day: f, sunrise, sunset }));
  // Its bearing (degrees clockwise from north), from its hour angle: 180 at noon, east of south before, west after.
  const bearing = Math.atan2(Math.sin(hour), Math.cos(hour) * Math.sin(lat) - Math.tan(dec) * Math.cos(lat)) / RAD + 180;
  return { angle: east + bearing - 90, height, strength: clamp01(height / 8) };
}

// Where the sun is in the sky, as spherical astronomy has it (pure). A calendar gives only the day's length (its sunrise
// and sunset), which is set by latitude and season together: the world is taken as mid-latitude (LATITUDE, 45°) and the
// season (the sun's declination) read from the day's length; a day longer than that latitude ever gets (past midsummer's
// 23.44°) is read as a higher latitude at midsummer instead (white nights), and a shorter one as a lower at midwinter.
// { latitude, declination } in degrees, and `noon`, the middle of the day (0–1).
// Sunrise and sunset as calendars give them: the sun's top edge on the horizon, lifted by refraction, its centre this far under.
export const LATITUDE = 45, TILT = 23.44, SUNSET_DEPTH = 0.833;
const RAD = Math.PI / 180;
// The angle x for which a·sin x + b·cos x = c (degrees): of its two roots, the one within ±90° nearest `near`.
const wrap = (deg) => ((((deg + 180) % 360) + 360) % 360) - 180;
const solveFor = (a, b, c, near = 0) => {
  const r = Math.hypot(a, b), s = Math.asin(Math.max(-1, Math.min(1, c / r))), alpha = Math.atan2(b, a);
  const roots = [s - alpha, Math.PI - s - alpha].map((x) => wrap(x / RAD)).filter((x) => Math.abs(x) <= 90);
  return roots.length ? roots.reduce((best, x) => (Math.abs(x - near) < Math.abs(best - near) ? x : best)) : NaN;
};
export function solarGeometry({ sunrise = 0.25, sunset = 0.75 } = {}) {
  const half = Math.PI * Math.min(0.999, Math.max(0.001, sunset - sunrise)), cosH0 = Math.cos(half), rim = Math.sin(-SUNSET_DEPTH * RAD);
  // sin(rim) = sin φ sin δ + cos φ cos δ cos H0, at sunset's hour angle H0.
  let latitude = LATITUDE, declination = solveFor(Math.sin(LATITUDE * RAD), Math.cos(LATITUDE * RAD) * cosH0, rim);
  if (!Number.isFinite(declination) || Math.abs(declination) > TILT) {
    declination = Math.sign(declination || -cosH0) * TILT;
    latitude = Math.min(89, Math.max(0, solveFor(Math.sin(declination * RAD), Math.cos(declination * RAD) * cosH0, rim, LATITUDE) || 89));
  }
  return { latitude, declination, noon: (sunrise + sunset) / 2 };
}
// How far the sun stands above (+) or below (−) the horizon, in degrees (pure; `clock` as for sunFromClock): its altitude
// from its hour angle, latitude and declination (solarGeometry), so it is on the horizon at sunrise and sunset, highest at
// noon and lowest at midnight; a long summer dusk lingers and a long summer night barely gets dark, as they really do.
export function sunElevation({ day, sunrise = 0.25, sunset = 0.75 } = {}) {
  const f = ((Number(day) % 1) + 1) % 1;
  if (!(sunset > sunrise) || !Number.isFinite(f)) return -90;
  const { latitude, declination, noon } = solarGeometry({ sunrise, sunset }), hour = 2 * Math.PI * (f - noon);
  const s = Math.sin(latitude * RAD) * Math.sin(declination * RAD) + Math.cos(latitude * RAD) * Math.cos(declination * RAD) * Math.cos(hour);
  return Math.asin(Math.max(-1, Math.min(1, s))) / RAD;
}
// The scene's darkness by the sun's height (pure, 0 day – 1 night), as the light outdoors falls under a clear sky and the eye
// sees it (by its logarithm): full day a few degrees up (about 2000 lux), a tenth dark as it sets (about 400), nearly half
// at the end of civil twilight (6° under, about 3 lux), three quarters at the end of nautical (12° under, about 0.03) and
// fully dark at the end of astronomical twilight (18° under, starlight). The same at dawn the other way. (Measured values:
// the AMS Glossary of Meteorology, "Civil twilight"; the National Academies, "Illumination for outdoor activities".)
const SKY_LUX = [[4, 2000], [0, 400], [-6, 3], [-12, 0.03], [-18, 0.001]].map(([e, lux]) => [e, Math.log10(lux)]);
export const LIGHT_ABOVE = 4, DARK_UNDER = 18;
// `lift`: moonLift's, how much a bright moon keeps the night from full dark.
export function darknessBySun(elevation, lift = 0) {
  const e = Number(elevation);
  if (!Number.isFinite(e)) return 1;
  const top = SKY_LUX[0][1], bottom = SKY_LUX[SKY_LUX.length - 1][1];
  let light = e >= SKY_LUX[0][0] ? top : bottom;
  for (let i = 1; i < SKY_LUX.length; i++) {
    const [e1, l1] = SKY_LUX[i], [e0, l0] = SKY_LUX[i - 1];
    if (e <= e0 && e >= e1) { light = l0 + (l1 - l0) * (e0 - e) / (e0 - e1); break; }
  }
  return Math.min(clamp01((top - light) / (top - bottom)), 1 - clamp01(Number(lift) || 0));
}

// The colour of dawn and dusk over the whole map: golden as the sun sinks under GOLDEN degrees, deep orange at the
// horizon, then the afterglow cooling through rose to the blue hour as the sun sinks to BLUE_HOUR degrees under (and the
// other way before sunrise). `clock` as for
// sunFromClock. { color: [r, g, b] 0–1, amount 0–1 }, or null in full day and at night.
const GOLDEN = 18, BLUE_HOUR = 8;
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
// Sunlight's colour by how high the sun stands (pure, degrees; [r, g, b] 0–1), as its colour temperature runs through the
// day: near white high up (about 5500 K), soft yellow in the afternoon (4000–4500 K), golden lower (3000–3500 K), deep
// orange-red at sunset (2000–2500 K) and a fading crimson as it slips under. A winter sun, never climbing as high, stays
// a little yellow even at noon. It warms gradually all afternoon, not only at the last.
const SUN_COLOURS = [[-4, [0.82, 0.25, 0.06]], [0, [0.95, 0.33, 0.1]], [4, [1, 0.45, 0.2]], [10, [1, 0.62, 0.32]], [20, [1, 0.76, 0.46]], [32, [1, 0.88, 0.66]], [48, [1, 0.95, 0.84]], [70, [1, 0.98, 0.94]]];
export function sunColorByHeight(height) {
  const h = Number.isFinite(Number(height)) ? Number(height) : 45;
  if (h <= SUN_COLOURS[0][0]) return [...SUN_COLOURS[0][1]];
  for (let i = 1; i < SUN_COLOURS.length; i++) {
    const [h1, c1] = SUN_COLOURS[i], [h0, c0] = SUN_COLOURS[i - 1];
    if (h <= h1) { const t = (h - h0) / (h1 - h0), s = t * t * (3 - 2 * t); return mix(c0, c1, s); }
  }
  return [...SUN_COLOURS[SUN_COLOURS.length - 1][1]];
}
// Under clouds (`clock.sky`) the colour fades with what shows of the sky: a grey dusk under an overcast one.
// `night` (0–1, the world's Night colour): how deep a blue the night itself takes, moon or none, cloud or none.
export function sunGlow(clock, night = 0) {
  const glow = clearGlow(clock, clamp01(clock?.sky ?? 1), clamp01(Number(night) || 0));
  return glow && glow.amount > 0.01 ? glow : null;
}
// That glow as the open air's colour, to multiply into what is under it (pure): [r, g, b, how much], or null for nothing. `strength` the world's colour strength, `scene` this scene's own say: '' as the world, 'off', 'soft' or 'full'.
export function skyAir(glow, strength = 0.6, scene = '') {
  if (!glow || scene === 'off') return null;
  const by = scene === 'soft' ? 0.4 : scene === 'full' ? 1 : clamp01(Number(strength) || 0), much = clamp01(Number(glow.amount) || 0) * by * 0.9;
  return much > 0.002 ? [...glow.color, +much.toFixed(3)] : null;
}
function clearGlow(clock, sky = 1, night = 0) {
  if (!clock) return null;
  const f = ((Number(clock.day) % 1) + 1) % 1, { sunrise = 0.25, sunset = 0.75 } = clock;
  if (!(sunset > sunrise) || !Number.isFinite(f)) return null;
  const sun = sunFromClock({ day: f, sunrise, sunset });
  if (sun) {
    const low = clamp01(1 - sun.height / GOLDEN);
    return low > 0 ? { color: mix([1, 0.82, 0.56], [1, 0.58, 0.36], low * low), amount: low * sky } : null;
  }
  // How far through dusk (or dawn) the sun is by how deep it has sunk: red as it sets, the pink afterglow, then the blue
  // hour, over by BLUE_HOUR degrees under. A long summer dusk lingers in its colours, as it does in the sky.
  const depth = -sunElevation({ day: f, sunrise, sunset });
  const dim = clamp01(1 - (depth - SUNSET_DEPTH) / (BLUE_HOUR - SUNSET_DEPTH));
  // Night: the night's own deep blue (`night`, which no cloud hides), and over it silver-blue by how much of the moon is
  // lit (`clock.moon` 0–1) and shows through the cloud, the afterglow giving way to both.
  const deep = night * NIGHT_TINT, moon = clamp01(Number(clock.moon) || 0) * MOON_TINT * sky * (1 - deep), dark = deep + moon;
  if (!(dim * sky > 0.01) && !(dark > 0.02)) return null;
  const nightColour = dark > 0 ? mix(NIGHT_BLUE, MOON_SILVER, moon / dark) : MOON_SILVER;
  // The afterglow begins where the sun's own colour ended, at its strength (the setting sun's red, full), and cools as
  // it fades: crimson, rose, then the night's blue (and the other way before sunrise). It began pale lilac at 0.7, so
  // the scene jumped from red to near white the moment the sun set. The night's colour comes in as the afterglow goes
  // (by the square, so the red is left alone): rose meeting a deep night is the purple of late dusk and early dawn.
  const into = deep > 0 ? (1 - dim) * (1 - dim) : 0;
  return { color: mix(afterglowColour(1 - dim), nightColour, into), amount: Math.max(dim * sky, dark * (1 - dim)) };
}
const MOON_TINT = 0.6;
// The night's own colour at full strength (a deep indigo blue) and how much of the map it takes; the moon's silver
// (the afterglow's last blue).
const NIGHT_BLUE = [0.26, 0.3, 1], NIGHT_TINT = 0.85, MOON_SILVER = [0.72, 0.8, 1];
// Through the afterglow (0 the sun just under, 1 its last), in even steps between these.
const AFTERGLOW = [[0, sunColorByHeight(0)], [0.35, [0.86, 0.42, 0.42]], [0.65, [0.84, 0.6, 0.78]], [1, [0.72, 0.8, 1]]];
function afterglowColour(p) {
  const t = clamp01(p);
  for (let i = 1; i < AFTERGLOW.length; i++) {
    const [p1, c1] = AFTERGLOW[i], [p0, c0] = AFTERGLOW[i - 1];
    if (t <= p1) return mix(c0, c1, (t - p0) / (p1 - p0));
  }
  return [...AFTERGLOW[AFTERGLOW.length - 1][1]];
}

// How much of the moon is lit at `position` through its cycle (0 new, 0.5 full, 1 new again).
export const moonLit = (position) => (Number.isFinite(Number(position)) ? (1 - Math.cos(2 * Math.PI * Number(position))) / 2 : 0);
// A calendar's phase name or icon ("waxing-gibbous", "Full Moon") as how much of the moon is lit, or null.
const PHASES = [[/new/, 0], [/crescent/, 0.25], [/quarter|half/, 0.5], [/gibbous/, 0.75], [/full/, 1]];
export const phaseLit = (phase) => { const s = String(phase ?? '').toLowerCase(); return PHASES.find(([re]) => re.test(s))?.[1] ?? null; };
// The moon by night, for shadows: it crosses the sky from sunset to sunrise as the sun does by day, lower, and its
// shadows are faint, by how much of it is lit (`clock.moon`). null by day, under a thin moon, or with no moon known.
const MOON_NOON = 45, MOON_SHADOW = 0.35;
export function moonFromClock({ day, sunrise = 0.25, sunset = 0.75, east = COMPASS.e, moon = 0 } = {}) {
  const f = ((Number(day) % 1) + 1) % 1, lit = clamp01(Number(moon) || 0);
  if (!(sunset > sunrise) || !(lit >= 0.1) || (f > sunrise && f < sunset)) return null;
  const t = ((((f - sunset) % 1) + 1) % 1) / (1 - (sunset - sunrise)), height = MOON_NOON * Math.sin(Math.PI * clamp01(t));
  const strength = lit * clamp01(height / 8) * MOON_SHADOW;
  return strength > 0.01 ? { angle: east + 180 * t, height, strength, moon: true } : null;
}

// How much the moon lifts the night's darkness (pure, 0–MOON_LIFT): every phase does, by how much of it is lit
// (`clock.moon` 0–1), how high it stands (it crosses the night sky as moonFromClock has it, full once 20° up) and how
// clear the sky is (`clock.sky`). A full moon high in a clear sky leaves the night at 1 - MOON_LIFT dark; a new moon, a
// set moon or a covered sky leave it fully dark, and everything between is in proportion: no step anywhere.
// `dimCap` (Animater settings → "A bright moon is dim light", PF2e and SF2e): the lift is stronger (MOON_DIM_LIFT) and
// held at MOON_DIM_MOST, so a clear gibbous or full moon high up brings the night to 0.749 (dim light under PF2e's light
// rules, which start darkness at 0.75) and never lighter, while a crescent, a new moon or a cloudy sky stays darkness.
export const MOON_LIFT = 0.2, FULL_MOON = 0.97, MOON_DIM_LIFT = 0.335, MOON_DIM_MOST = 0.251;
export const fullMoon = (lit) => (Number(lit) || 0) >= FULL_MOON;
export function moonLift({ day, sunrise = 0.25, sunset = 0.75, moon = 0, sky = 1 } = {}, { dimCap = false } = {}) {
  const f = ((Number(day) % 1) + 1) % 1, lit = clamp01(Number(moon) || 0);
  if (!(sunset > sunrise) || !(lit > 0) || (f > sunrise && f < sunset)) return 0;
  const t = ((((f - sunset) % 1) + 1) % 1) / (1 - (sunset - sunrise)), height = MOON_NOON * Math.sin(Math.PI * clamp01(t));
  const by = lit * clamp01(height / 20) * clamp01(Number(sky ?? 1));
  return dimCap ? Math.min(MOON_DIM_MOST, MOON_DIM_LIFT * by) : MOON_LIFT * by;
}

// How much of the sky is clear (0 covered, 1 clear) under a weather: a calendar's (Calendaria's ids) or a scene's own
// (Foundry's weather effects). Clouds and storms hide the sun and the moon: fainter shadows, shafts and colour, none
// under a storm. A weather not listed goes by how hard it falls and how much it darkens (`precipitation`, `darkness`).
const SKY = {
  clear: 1, 'partly-cloudy': 0.7, cloudy: 0.35, overcast: 0.1, drizzle: 0.2, rain: 0.1, fog: 0.15, mist: 0.5, windy: 0.9,
  sunshower: 0.7, snow: 0.25, sleet: 0.15, 'heat-wave': 1, thunderstorm: 0, blizzard: 0, hail: 0.1, tornado: 0, hurricane: 0,
  'ice-storm': 0.05, monsoon: 0, ashfall: 0.2, sandstorm: 0.1, 'luminous-sky': 1, 'rolling-fog': 0.2, 'wildfire-smoke': 0.35,
  'dust-devil': 0.5, 'black-sun': 0, 'aether-haze': 0.5, nullfront: 0.3, 'permafrost-surge': 0.3, gravewind: 0.5, veilfall: 0.3,
  'acid-rain': 0.2, 'blood-rain': 0.2, 'spore-cloud': 0.4, 'plague-miasma': 0.3,
  // Foundry's own scene weather.
  rainStorm: 0, fogLight: 0.5, fogHeavy: 0.1, snowStorm: 0, blizzardStorm: 0, leaves: 1, autumnLeaves: 1,
};
export function skyClear(weather) {
  if (!weather) return 1;
  const id = typeof weather === 'string' ? weather : weather.id;
  if (Object.hasOwn(SKY, id)) return SKY[id];
  const falls = Number(weather.precipitation?.intensity) || 0, dims = Math.max(0, Number(weather.darknessPenalty) || 0);
  return clamp01(1 - falls * 0.9 - dims * 3);
}

// A setting's direction (a compass point, or screen degrees toward it) and height (a named height, or degrees up).
export const directionOf = (v, fallback) => COMPASS[v] ?? (v !== '' && v !== null && Number.isFinite(Number(v)) ? Number(v) : fallback);
export const heightOf = (v, fallback) => SUN_HEIGHTS[v] ?? (v !== '' && v !== null && Number.isFinite(Number(v)) ? Math.min(89, Math.max(3, Number(v))) : fallback);

// The world's default sun (Animater settings → Sun), for scenes that keep "World default": the old top-left sun.
export const DEFAULT_SUN_SETTING = Object.freeze({ mode: 'fixed', from: DEFAULT_SUN.angle, height: DEFAULT_SUN.height, east: COMPASS.e, strength: 1 });

// The scene's sun from its settings (flags.animater.sun: { mode: '' | 'time' | 'fixed' | 'none', from, height,
// strength 0–1, east }; `from` and `east` a compass point or screen degrees, `height` a named height or degrees),
// `defaults` the world's default sun (the same shape, used whole when the scene's mode is '') and `clock` the time now
// ({ day, sunrise, sunset }, or null when there is none). null: no sunlight shadows in this scene.
export function sceneSun(sceneFlags = {}, options = {}) {
  // Clouds (`clock.sky`, 0 covered to 1 clear) dim whatever shines; under a covered sky nothing does.
  const sun = litSun(sceneFlags, options), sky = clamp01(options.clock?.sky ?? 1);
  if (!sun || sky >= 1) return sun;
  const strength = sun.strength * sky;
  return strength > 0.01 ? { ...sun, strength } : null;
}
function litSun(sceneFlags = {}, { defaults = DEFAULT_SUN_SETTING, clock = null } = {}) {
  const flags = sceneFlags?.mode ? sceneFlags : { ...DEFAULT_SUN_SETTING, ...(defaults ?? {}) };
  const mode = flags.mode || 'fixed';
  if (mode === 'none') return null;
  const strength = clamp01(Number.isFinite(Number(flags?.strength)) && flags?.strength !== '' && flags?.strength !== undefined ? Number(flags.strength) : 1);
  if (!(strength > 0)) return null;
  if (mode === 'time' && clock) {
    // By night the moon, when the calendar knows it.
    const east = directionOf(flags?.east, COMPASS.e), sun = sunFromClock({ ...clock, east }) ?? moonFromClock({ ...clock, east });
    return sun ? { ...sun, strength: sun.strength * strength } : null;
  }
  const fixed = { angle: directionOf(flags?.from, DEFAULT_SUN.angle), height: heightOf(flags?.height, DEFAULT_SUN.height), strength };
  // Fixed, it stays where it is set, but follows the clock: by night it is the moon there (faint, as lit), else none.
  return fixedAt(fixed, clock);
}
export function fixedAt(fixed, clock) {
  if (!clock || sunFromClock(clock)) return fixed;
  const lit = clamp01(Number(clock.moon) || 0);
  return lit >= 0.1 ? { ...fixed, strength: fixed.strength * lit * MOON_SHADOW, moon: true } : null;
}

// Where the time of day comes from (Animater settings → Sun → Calendar): 'auto' Calendaria, else Simple Calendar
// Reborn, else Foundry's clock; or one chosen (falling back to Foundry's clock when it is not active). `active(id)`
// says whether a module is on.
export const CLOCKS = Object.freeze({ auto: 'Automatic', calendaria: 'Calendaria', 'foundryvtt-simple-calendar-reborn': 'Simple Calendar Reborn', foundry: "Foundry's own clock" });
export function clockSource(choice = 'auto', active = () => false) {
  if (choice === 'foundry') return 'foundry';
  if (choice && choice !== 'auto') return active(choice) ? choice : 'foundry';
  return ['calendaria', 'foundryvtt-simple-calendar-reborn'].find((id) => active(id)) ?? 'foundry';
}

// How far a shadow reaches from something `up` pixels above the floor, the sun `height` degrees up.
export const sunReach = (up, height) => Math.max(0, up) / Math.tan((Math.max(3, Math.min(89, Number(height) || 0)) * Math.PI) / 180);

// For other modules (api.sun): where the sun is, in compass terms. Inside, angles are screen degrees toward the sun (0
// right / east, 90 down / south, COMPASS); outside they are compass degrees clockwise from map-north (up the map), so
// north -90 → 0, east 0 → 90, south 90 → 180, west 180 → 270: compass = screen + 90, wrapped into 0–360. null if not a number.
const round2 = (v) => Math.round(v * 100) / 100, round3 = (v) => Math.round(v * 1000) / 1000;
export function compassFromScreen(screenDegrees) {
  const d = Number(screenDegrees);
  if (!Number.isFinite(d)) return null;
  return round2((((d + 90) % 360) + 360) % 360) % 360;
}
// A resolved sun (sceneSun's) as the plain frozen object other modules get: { from, toward, height, strength, moon, mode },
// `from` where it sits and `toward` the way its light travels (compass degrees), `height` degrees up, `strength` 0–1
// after clouds, `moon` when the light is the moon's, `mode` 'time' or 'fixed'. null when nothing shines.
// When the light is the moon's, `clock` adds its `phase` (MOON_PHASES, or null) and `lit` (0–1, clock.moon).
export function publicSun(sun, mode = 'fixed', clock = null) {
  if (!sun || mode === 'none') return null;
  const from = compassFromScreen(sun.angle), height = Number(sun.height), strength = clamp01(Number(sun.strength) || 0);
  if (from === null || !Number.isFinite(height) || !(strength > 0)) return null;
  const moon = sun.moon === true;
  return Object.freeze({ from, toward: round2((from + 180) % 360), height: round2(height), strength: round2(strength) || 0.01, moon, mode: mode === 'time' ? 'time' : 'fixed',
    ...(moon ? { phase: MOON_PHASES.includes(clock?.phase) ? clock.phase : null, lit: round3(clamp01(Number(clock?.moon) || 0)) } : {}) });
}
// Whether the public sun has moved enough to tell other modules (never per frame): a degree round, a degree up or down,
// 0.02 of strength, or gaining, losing or swapping its light (sun ↔ moon).
export function sunMoved(before, after) {
  if (!before || !after) return !before !== !after;
  if (before.moon !== after.moon || before.mode !== after.mode) return true;
  const turn = Math.abs(((after.from - before.from + 540) % 360) - 180);
  const e = 1e-9; // (rounded values: 0.82 - 0.8 is a hair under 0.02)
  return turn >= 1 - e || Math.abs(after.height - before.height) >= 1 - e || Math.abs(after.strength - before.strength) >= 0.02 - e;
}

// The moon's phases, as other modules get them (api.moon, api.sun's moon), in the order of its cycle.
export const MOON_PHASES = Object.freeze(['new', 'waxing-crescent', 'first-quarter', 'waxing-gibbous', 'full', 'waning-gibbous', 'last-quarter', 'waning-crescent']);
// The phase at `position` through the cycle (0 new, 0.25 first quarter, 0.5 full, 0.75 last quarter, 1 new again), each
// named over the eighth of the cycle round it; null if not a number.
export function phaseFromPosition(position) {
  const p = Number(position);
  if (!Number.isFinite(p)) return null;
  return MOON_PHASES[Math.floor(((((p % 1) + 1) % 1) * 8 + 0.5)) % 8];
}
// A calendar's phase name or icon ("Waxing Gibbous", "waxing-gibbous", "First Quarter", "Third Quarter", "Full Moon") as
// one of MOON_PHASES, or null when it does not say which (a bare "gibbous" or "crescent" could be either side).
export function phaseKey(name) {
  const t = String(name ?? '').toLowerCase().replace(/[_\s]+/g, '-');
  if (!t) return null;
  if (/new/.test(t)) return 'new';
  if (/full/.test(t)) return 'full';
  if (/quarter|half/.test(t)) return /first/.test(t) ? 'first-quarter' : /last|third/.test(t) ? 'last-quarter' : /wax/.test(t) ? 'first-quarter' : /wan/.test(t) ? 'last-quarter' : null;
  const side = /wax/.test(t) ? 'waxing' : /wan/.test(t) ? 'waning' : null;
  if (!side) return null;
  return /gibbous/.test(t) ? `${side}-gibbous` : /crescent/.test(t) ? `${side}-crescent` : null;
}

// Where the moon is over a scene now, for other modules (api.moon; pure): null when no calendar moon is known
// (`clock.moonKnown`), else frozen { phase, lit, up, from, toward, height, strength }. The same moon the shadows use:
// with the sun following the time of day it crosses the sky from sunset to sunrise (moonFromClock), and by day it is
// under the far horizon, `height` negative, still placed; with a fixed sun it stands where the scene puts it by night
// (fixedAt) and as far under the horizon by day. `strength` is its shadows' (as lit, as high, the scene's strength,
// under clouds), 0 while it is down, in a scene with no sun (mode none) or where `dark` says no light reaches.
export function moonNow(sceneFlags = {}, { defaults = DEFAULT_SUN_SETTING, clock = null, dark = false } = {}) {
  if (!clock || clock.moonKnown !== true) return null;
  const { sunrise = 0.25, sunset = 0.75 } = clock, f = ((Number(clock.day) % 1) + 1) % 1;
  if (!(sunset > sunrise) || !Number.isFinite(f)) return null;
  const flags = sceneFlags?.mode ? sceneFlags : { ...DEFAULT_SUN_SETTING, ...(defaults ?? {}) }, mode = flags.mode || 'fixed';
  const lit = clamp01(Number(clock.moon) || 0), sky = clamp01(clock.sky ?? 1), night = !(f > sunrise && f < sunset);
  const scale = mode === 'none' || dark ? 0 : clamp01(Number.isFinite(Number(flags?.strength)) && flags?.strength !== '' && flags?.strength !== undefined ? Number(flags.strength) : 1);
  let angle, height, strength;
  if (mode === 'fixed') {
    angle = directionOf(flags?.from, DEFAULT_SUN.angle);
    const h = heightOf(flags?.height, DEFAULT_SUN.height);
    height = night ? h : -h;
    strength = night ? lit * MOON_SHADOW * scale * sky : 0;
  } else {
    const east = directionOf(flags?.east, COMPASS.e);
    if (night) {
      const t = ((((f - sunset) % 1) + 1) % 1) / (1 - (sunset - sunrise));
      angle = east + 180 * clamp01(t); height = MOON_NOON * Math.sin(Math.PI * clamp01(t));
    } else {
      const t = (f - sunrise) / (sunset - sunrise);
      angle = east + 180 + 180 * t; height = -MOON_NOON * Math.sin(Math.PI * t);
    }
    strength = height > 0 ? lit * clamp01(height / 8) * MOON_SHADOW * scale * sky : 0;
  }
  const from = compassFromScreen(angle);
  return Object.freeze({ phase: MOON_PHASES.includes(clock.phase) ? clock.phase : null, lit: round3(lit), up: night && height > 0, from, toward: round2((from + 180) % 360), height: round2(height), strength: round3(strength) });
}
// Whether the moon has moved enough to tell other modules (sunMoved's steps), or rose, set or changed phase.
export function moonMoved(before, after) {
  if (!before || !after) return !before !== !after;
  return before.phase !== after.phase || before.up !== after.up || sunMoved(before, after);
}
