// Simple Weather (module "simple-weather"): the weather it rolled for today, as Animater's calendar weather. It has no API
// or hook for it; it keeps today's in its world setting `lastWeatherData` ({ climate 0 cold / 1 temperate / 2 hot,
// humidity 0 barren / 1 modest / 2 verdant, hexFlowerCell 0–36, temperature °F }) and names it with its own words, read
// here through its translation keys. Animater reads those words and turns them into one of its weathers (pure).
export const SIMPLE_WEATHER_ID = 'simple-weather';
export const SIMPLE_WEATHER_SETTING = 'lastWeatherData';

const CLIMATES = ['cold', 'temperate', 'hot'], HUMIDITIES = ['barren', 'modest', 'verdant'];
// Its cells, in the order it numbers them, as the names its words are kept under.
const CELLS = [
  'summer.1', 'summer.2', 'summer.3', 'summer.5', 'summer.4', 'summer.6', 'summer.7', 'summer.8', 'summer.9',
  ...[1, 2, 3, 4, 5, 6].map((n) => `springfall.warm.${n}`),
  ...[1, 2, 3, 4, 5, 6, 7].map((n) => `springfall.${n}`),
  ...[1, 2, 3, 4, 5, 6].map((n) => `springfall.cool.${n}`),
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `winter.${n}`),
];

// The translation key of the words for its weather, or null when the setting holds none (nothing rolled yet, a bad cell).
export function simpleWeatherKey(data) {
  if ([data?.climate, data?.humidity, data?.hexFlowerCell].some((v) => v === null || v === undefined || v === '')) return null;
  const climate = CLIMATES[Number(data?.climate)], humidity = HUMIDITIES[Number(data?.humidity)], cell = CELLS[Number(data?.hexFlowerCell)];
  return climate && humidity && cell && Number.isInteger(Number(data?.hexFlowerCell)) ? `swr.description.${climate}.${humidity}.${cell}` : null;
}

// Its words (English) as a weather: the first that fits, the falls and storms before the sky.
const WEATHERS = [
  [/tornado|cyclone/, 'tornado'],
  [/dust devil/, 'dust-devil'],
  [/blizzard|white ?out|snow ?storm/, 'blizzard'],
  [/sleet/, 'sleet'],
  [/hail/, 'hail'],
  [/snow|flurr/, 'snow'],
  [/wild ?fire/, 'wildfire-smoke'],
  [/dust storm|sand ?storm/, 'sandstorm'],
  [/thunder|lightning|dry storm|storming/, 'thunderstorm'],
  // (Rain only threatening, not falling.)
  [/threatening/, 'overcast'],
  [/flood|downpour|pouring|heavy rain|hard rain|rain ?storm/, 'rain'],
  [/drizzle|spitting rain|patches of light rain/, 'drizzle'],
  [/rain/, 'rain'],
  [/heavy fog|fog bank|rolling fog/, 'fog'],
  [/fog|mist/, 'mist'],
  [/gale|wind ?storm|dangerous winds/, 'windy'],
  [/grey|gray|dark|overcast|cumulonimbus|barrel|storm cloud/, 'overcast'],
  [/^cloudy|cloudy and/, 'cloudy'],
  [/cloud/, 'partly-cloudy'],
  [/(?<!no )wind/, 'windy'],
];
// How hard the wind blows, as Calendaria gives it (0 still – 5 a storm), when the words say.
const WINDS = [[/no wind/, 0], [/tornado|cyclone|dangerous winds|wind ?storm|blizzard|white ?out/, 5], [/gale|storm(?! cloud)/, 4], [/wind|fast clouds|gust/, 3], [/breez/, 1.5]];
// How hard rain or snow falls (0–1), for a storm's fierceness.
const FALLS = [[/flood|downpour|pouring|heavy|hard|thick|blizzard|white ?out|snow ?storm/, 0.9], [/steady|moderate|storming|rain ?storm|hail/, 0.6], [/light|spitting|drizzle|flurr|patches/, 0.25], [/rain|snow|sleet/, 0.5]];
const first = (table, text, none) => table.find(([re]) => re.test(text))?.[1] ?? none;
const FALLING = new Set(['rain', 'drizzle', 'snow', 'sleet', 'hail', 'blizzard', 'thunderstorm']);

// Simple Weather's setting and its words for it (`words`: the English, else the screen's language) as Animater's weather:
// { id, label, temperature (°C), wind?: { speed 0–5 }, precipitation?: { intensity 0–1 }, source }, or null for none.
export function simpleWeatherOf(data, words) {
  if (!simpleWeatherKey(data)) return null;
  const text = String(words ?? '').toLowerCase().trim();
  const id = first(WEATHERS, text, 'clear'), wind = first(WINDS, text, null), fall = FALLING.has(id) && /rain|snow|sleet|hail|drizzle|flurr|flood|downpour|pouring|blizzard|white ?out/.test(text) ? first(FALLS, text, 0.5) : null;
  const f = Number(data?.temperature);
  return {
    id, label: String(words ?? '').trim() || id,
    temperature: Number.isFinite(f) && data?.temperature !== null ? Math.round(((f - 32) * 5) / 9) : null,
    ...(wind === null ? {} : { wind: { speed: wind } }),
    ...(fall === null ? {} : { precipitation: { intensity: fall } }),
    source: SIMPLE_WEATHER_ID,
  };
}
