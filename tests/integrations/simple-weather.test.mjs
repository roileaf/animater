import test from 'node:test';
import assert from 'node:assert/strict';
import { simpleWeatherKey, simpleWeatherOf, SIMPLE_WEATHER_ID, SIMPLE_WEATHER_SETTING } from '../../scripts/integrations/simple-weather.mjs';
import { skyClear } from '../../scripts/engines/motion/sun.mjs';
import { weatherOf } from '../../scripts/engines/motion/sky-light.mjs';

const today = (more = {}) => ({ climate: 2, humidity: 1, hexFlowerCell: 3, temperature: 80, ...more });

test('its setting names the words for today\'s weather; nothing rolled is null', () => {
  assert.equal(SIMPLE_WEATHER_ID, 'simple-weather');
  assert.equal(SIMPLE_WEATHER_SETTING, 'lastWeatherData');
  assert.equal(simpleWeatherKey({ climate: 1, humidity: 1, hexFlowerCell: 0 }), 'swr.description.temperate.modest.summer.1');
  assert.equal(simpleWeatherKey({ climate: 1, humidity: 1, hexFlowerCell: 3 }), 'swr.description.temperate.modest.summer.5', 'its own order');
  assert.equal(simpleWeatherKey({ climate: 0, humidity: 2, hexFlowerCell: 36 }), 'swr.description.cold.verdant.winter.9');
  assert.equal(simpleWeatherKey({ climate: 0, humidity: 0, hexFlowerCell: 15 }), 'swr.description.cold.barren.springfall.1');
  for (const bad of [null, {}, { climate: 1, humidity: 1, hexFlowerCell: 37 }, { climate: 3, humidity: 1, hexFlowerCell: 0 }, { climate: 1, humidity: 1, hexFlowerCell: 1.5 }, { climate: null, humidity: null, hexFlowerCell: null }]) assert.equal(simpleWeatherKey(bad), null);
  assert.equal(simpleWeatherOf(null, 'Thunderstorm'), null);
});

test('the reported days: Windy, very dry and Lightning storm', () => {
  const windy = simpleWeatherOf(today(), 'Windy, very dry');
  assert.equal(windy.id, 'windy');
  assert.equal(windy.wind.speed, 3);
  assert.equal(windy.label, 'Windy, very dry');
  assert.equal(windy.temperature, 27, '80 °F');
  assert.equal(windy.source, 'simple-weather');
  assert.ok(weatherOf({ calendaria: windy }).wind >= 0.6, 'a real wind on the map');
  const storm = simpleWeatherOf(today({ temperature: 72 }), 'Lightning storm');
  assert.equal(storm.id, 'thunderstorm');
  assert.equal(skyClear(storm), 0, 'the sky closes');
  assert.equal(weatherOf({ calendaria: storm }).storm, true, 'lightning and storm light');
});

test('its words become Animater\'s weathers, falls before the sky', () => {
  const id = (words) => simpleWeatherOf(today(), words).id;
  const cases = {
    'Sunny, breezy': 'clear', 'Steel blue sky': 'clear', 'Clear, dry, no wind': 'clear', 'Humid, warm': 'clear',
    'Fleecy clouds': 'partly-cloudy', 'Gentle breeze, some clouds': 'partly-cloudy', 'Cloudy and mild': 'cloudy',
    'Grey sky': 'overcast', 'Dark storm cloud': 'overcast', 'Humid, dark clouds, threatening rain': 'overcast',
    'Drizzle': 'drizzle', 'Spitting rain, windy': 'drizzle', 'Light rain': 'rain', 'Downpour': 'rain', 'Flash floods': 'rain',
    'Dry thunderstorm': 'thunderstorm', 'Storming, rain': 'thunderstorm', 'Hail storm': 'hail', 'Sleet, windy, rain': 'sleet',
    'Light snowfall': 'snow', 'Snow flurries, windy': 'snow', 'Snow storm': 'blizzard', 'White out': 'blizzard', 'Blizzard': 'blizzard',
    'Misty': 'mist', 'Light fog': 'mist', 'Heavy fog': 'fog', 'Fog banks': 'fog',
    'Strong gale': 'windy', 'Wind storm': 'windy', 'Wind': 'windy', 'Dust storm': 'sandstorm', 'Dust devil': 'dust-devil',
    'Tornado': 'tornado', 'Cyclone': 'tornado', 'Wild fire': 'wildfire-smoke',
    'Something the module added later': 'clear', '': 'clear',
  };
  for (const [words, want] of Object.entries(cases)) assert.equal(id(words), want, words);
  // Every one a weather the sky knows.
  for (const want of new Set(Object.values(cases))) assert.ok(Number.isFinite(skyClear(want)), want);
});

test('wind and how hard it falls, only when the words say', () => {
  const w = (words) => simpleWeatherOf(today(), words);
  assert.equal(w('Steel blue sky').wind, undefined);
  assert.equal(w('Clear, dry, no wind').wind.speed, 0);
  assert.equal(w('Sunny, breezy').wind.speed, 1.5);
  assert.equal(w('Windstorm').wind.speed, 5);
  assert.equal(w('Dark storm cloud').wind, undefined, 'a cloud is no gale');
  assert.equal(w('Heavy rain').precipitation.intensity, 0.9);
  assert.equal(w('Light rain').precipitation.intensity, 0.25);
  assert.equal(w('Dry thunderstorm').precipitation, undefined, 'dry');
  assert.equal(w('Humid, dark clouds, threatening rain').precipitation, undefined, 'not falling');
  assert.equal(simpleWeatherOf(today({ temperature: null }), 'Dry').temperature, null);
  assert.equal(simpleWeatherOf(today({ temperature: 14 }), 'Heavy snow').temperature, -10);
});

import fs from 'node:fs';
test('main takes Simple Weather\'s weather as the calendar\'s, after Calendaria and before its own from the date', () => {
  const main = fs.readFileSync(new URL('../../scripts/main.mjs', import.meta.url), 'utf8');
  const at = main.indexOf('const dateWeatherNow = () => {'), body = main.slice(at, main.indexOf('};', at));
  assert.ok(body.indexOf('if (!dateWeatherSource()) return null;') < body.indexOf('simpleWeatherNow()'), 'Calendaria first');
  assert.ok(body.indexOf('if (simple) return simple;') < body.indexOf('dateClimate()'), 'before the weather made from the date');
  assert.ok(main.includes('if (setting?.key !== `${SIMPLE_WEATHER_ID}.${SIMPLE_WEATHER_SETTING}`) return;'), 'read again when it rolls a new day');
  assert.ok(main.includes('detail: "From Simple Weather", source: "Simple Weather"'), 'the panel names it');
});
