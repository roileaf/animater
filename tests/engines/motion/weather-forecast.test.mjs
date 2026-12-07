import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CLIMATES, forecastAt, forecastDays, forecastWeather, BLOCK_HOURS } from '../../../scripts/engines/motion/weather-forecast.mjs';
import { WEATHERS } from '../../../scripts/engines/motion/sky-weather.mjs';
import { cleanTune } from '../../../scripts/engines/motion/weather-tune.mjs';
import { weatherPanelHtml } from '../../../scripts/ui/weather-panel.mjs';

// Discord (BurningBagel): Simple Calendar Reborn has no weather; Animater makes it from the date.
test('the same date gives the same weather on every screen, with no saving', () => {
  for (let day = 0; day < 50; day++) for (const hour of [0, 9, 17]) assert.equal(forecastAt({ day, hour, climate: 'temperate', season: 'summer', seed: 7 }), forecastAt({ day, hour, climate: 'temperate', season: 'summer', seed: 7 }));
  const a = forecastDays({ from: 0, days: 60, climate: 'temperate', season: 'summer', seed: 1 }).flat(), b = forecastDays({ from: 0, days: 60, climate: 'temperate', season: 'summer', seed: 2 }).flat();
  assert.notDeepEqual(a, b, 'another world rolls its own');
});

test('every weather it gives is one Animater draws, and each climate keeps to its own', () => {
  for (const climate of Object.keys(CLIMATES)) for (const season of ['spring', 'summer', 'autumn', 'winter', null]) for (const id of forecastDays({ from: 0, days: 120, climate, season, seed: 3 }).flat()) assert.ok(WEATHERS.includes(id), `${climate} ${season}: ${id}`);
  const desert = new Set(forecastDays({ from: 0, days: 200, climate: 'dry', season: 'summer', seed: 4 }).flat());
  assert.ok(!desert.has('snow') && !desert.has('blizzard'), 'no snow in a desert summer');
  const winter = forecastDays({ from: 0, days: 200, climate: 'cold', season: 'winter', seed: 4 }).flat();
  assert.ok(winter.filter((w) => w === 'snow' || w === 'blizzard').length > winter.length * 0.2, 'a cold winter snows a good deal');
});

test('a weather for the sky: its id and a temperature fit for it', () => {
  const w = forecastWeather({ day: 2, hour: 12, climate: 'cold', season: 'winter', seed: 1 });
  assert.ok(WEATHERS.includes(w.id)); assert.equal(typeof w.temperature, 'number');
  for (let day = 0; day < 80; day++) { const s = forecastWeather({ day, hour: 12, climate: 'temperate', season: 'winter', seed: 9 }); if (s.id === 'snow' || s.id === 'blizzard') assert.ok(s.temperature <= -2, 'cold enough to lie'); }
  const desert = forecastWeather({ day: 1, hour: 14, climate: 'dry', season: 'summer', seed: 1 }); assert.ok(desert.temperature >= 30);
});

test('the Weather panel offers the climate while the calendar has no weather, and names where it came from', () => {
  const html = weatherPanelHtml({ state: { tune: cleanTune() }, active: { calendar: { name: 'Rain', detail: "Made from Simple Calendar Reborn's date", source: 'Animater' }, dateWeather: { climate: 'temperate', from: 'Simple Calendar Reborn' } } });
  assert.match(html, /data-climate/); assert.match(html, /<option value="temperate" selected>/); assert.match(html, /<option value="off"/);
  assert.match(html, /Made from Simple Calendar Reborn&#39;s date/); assert.match(html, /data-source="Animater"/);
  assert.doesNotMatch(weatherPanelHtml({ state: { tune: cleanTune() } }), /data-climate/, 'with Calendaria (or none asked) no such row');
});

test('under the climate, the coming week: each day by night, morning, afternoon and evening, now marked', () => {
  const week = { days: Array.from({ length: 7 }, (_, d) => ({ name: d ? `Day ${d}` : '9 Sarenith', day: 100 + d, parts: ['Clear', 'Cloudy', 'Rain', 'Fog'] })), now: 2, editable: true };
  const html = weatherPanelHtml({ state: { tune: cleanTune() }, active: { dateWeather: { climate: 'temperate', from: 'Simple Calendar Reborn', week } } });
  assert.match(html, /class="animater-wx-week[ "]/);
  for (const part of ['Night', 'Morning', 'Afternoon', 'Evening']) assert.match(html, new RegExp(`<th[^>]*>${part}</th>`));
  assert.equal((html.match(/<tr data-day/g) ?? []).length, 7);
  assert.match(html, /<td class="is-now"[^>]*><button[^>]*>Rain<\/button><\/td>/, 'today, the afternoon');
  assert.equal((html.match(/is-now/g) ?? []).length, 1);
  assert.doesNotMatch(weatherPanelHtml({ state: { tune: cleanTune() }, active: { dateWeather: { climate: 'off', from: 'Simple Calendar Reborn', week: null } } }), /animater-wx-week/, 'off: no week');
  const main = readFileSync(new URL('../../../scripts/main.mjs', import.meta.url), 'utf8');
  assert.match(main, /week: dateWeek\(\)/);
});

test('main asks Calendaria first, else the date; a world setting picks the climate', () => {
  const main = readFileSync(new URL('../../../scripts/main.mjs', import.meta.url), 'utf8');
  assert.match(main, /registerSetting\("dateWeather"/);
  assert.equal((main.match(/globalThis\.CALENDARIA\?\.api\?\.getCurrentWeather\?\.\(\) \?\? null/g) ?? []).length, 0, 'every weather read goes through calendarWeather');
  assert.match(main, /const calendarWeather = /);
});

test('it changes some through a day but holds for a while, never flicking every block', () => {
  const blocks = forecastDays({ from: 0, days: 120, climate: 'temperate', season: 'spring', seed: 5 }).flat();
  let changes = 0; for (let i = 1; i < blocks.length; i++) if (blocks[i] !== blocks[i - 1]) changes++;
  assert.ok(changes > blocks.length * 0.1 && changes < blocks.length * 0.6, `${changes} changes in ${blocks.length}`);
  assert.equal(24 % BLOCK_HOURS, 0);
  assert.equal(forecastAt({ day: 3, hour: 1, climate: 'temperate', season: 'spring', seed: 5 }), blocks[3 * (24 / BLOCK_HOURS)], 'by the block the hour falls in');
});

// Discord (Adramach): "Is there a way to manually set up weather table?" The GM sets any part of a day by hand.
test('a block the GM set is that weather, whatever the date rolls; the rest still roll', async () => {
  const { forecastKey, forecastEdited, climateWeathers } = await import('../../../scripts/engines/motion/weather-forecast.mjs');
  const at = { climate: 'temperate', season: 'summer', seed: 7 };
  const rolled = forecastDays({ from: 10, days: 2, ...at });
  const edits = { [forecastKey(11, 2)]: 'blizzard' };
  const edited = forecastDays({ from: 10, days: 2, ...at, edits });
  assert.equal(edited[1][2], 'blizzard');
  assert.deepEqual(edited[0], rolled[0]); assert.deepEqual(edited[1].filter((_, b) => b !== 2), rolled[1].filter((_, b) => b !== 2));
  assert.equal(forecastWeather({ day: 11, hour: 2 * BLOCK_HOURS + 1, ...at, edits }).id, 'blizzard', 'the sky reads it, for the whole block');
  assert.ok(forecastWeather({ day: 11, hour: 13, ...at, edits }).temperature <= -4, 'and as cold as it is');
  assert.deepEqual(climateWeathers('temperate', 'summer'), CLIMATES.temperate.seasons.summer.map(([id]) => id));
});

test('setting, giving back and forgetting days gone by', async () => {
  const { forecastEdited } = await import('../../../scripts/engines/motion/weather-forecast.mjs');
  let e = forecastEdited({}, { day: 5, block: 1, id: 'rain' });
  assert.deepEqual(e, { '5:1': 'rain' });
  e = forecastEdited({ ...e, '2:0': 'fog', '6:3': 'snow' }, { day: 6, block: 3, id: 'clear', today: 4 });
  assert.deepEqual(e, { '5:1': 'rain', '6:3': 'clear' }, 'replaced, and day 2 dropped');
  e = forecastEdited(e, { day: 5, block: 1, today: 4 });
  assert.deepEqual(e, { '6:3': 'clear' }, 'given back to the date');
  assert.deepEqual(forecastEdited({ '7:0': '', '8:x': 'rain' }, { today: 0 }), { '8:x': 'rain' }, 'empty ones dropped');
});

test('the GM\'s week: each part a button, parts set by hand marked, a menu to set one or give it back', () => {
  const week = { now: 1, editable: true, choices: [['clear', 'Clear'], ['rain', 'Rain']], all: [['clear', 'Clear'], ['rain', 'Rain'], ['blizzard', 'Blizzard']],
    days: Array.from({ length: 7 }, (_, d) => ({ name: d ? `In ${d} days` : 'Today', day: 40 + d, ids: ['clear', 'clear', d === 1 ? 'blizzard' : 'rain', 'clear'], parts: ['Clear', 'Clear', d === 1 ? 'Blizzard' : 'Rain', 'Clear'], rolled: ['Clear', 'Clear', 'Rain', 'Clear'], set: [false, false, d === 1, false] })) };
  const html = (weekOpen = null) => weatherPanelHtml({ state: { tune: cleanTune() }, active: { dateWeather: { climate: 'temperate', from: "Foundry's clock", week } }, weekOpen });
  const shut = html();
  assert.equal((shut.match(/data-action="openWeekPart"/g) ?? []).length, 28);
  assert.match(shut, /<td class="is-set" data-tooltip="Set by you \(the date rolls Rain\)" data-tooltip-direction="UP"><button[^>]*data-day="41" data-block="2"/);
  assert.match(shut, /data-action="clearWeek"/, 'Undo my changes, once something is set');
  assert.doesNotMatch(shut, /animater-wx-weekmenu/);
  const open = html({ day: 41, block: 2, more: false });
  assert.match(open, /animater-wx-weekmenu-title">In 1 days, afternoon/);
  assert.match(open, /data-action="setWeekPart" data-weather="">.*Rolled: Rain/s);
  assert.doesNotMatch(open, /data-weather="blizzard"/, 'the climate\'s own first');
  const more = html({ day: 41, block: 2, more: true });
  assert.match(more, /data-weather="blizzard" class="is-active"/, 'all under More, the set one marked');
  const player = weatherPanelHtml({ state: { tune: cleanTune() }, active: { dateWeather: { climate: 'temperate', from: "Foundry's clock", week: { ...week, editable: false } } }, weekOpen: { day: 41, block: 2 } });
  assert.doesNotMatch(player, /animater-wx-week|The coming week/, 'players never see the weather to come');
});

test('main reads the GM\'s parts into the sky and the week, from a world setting', () => {
  const main = readFileSync(new URL('../../../scripts/main.mjs', import.meta.url), 'utf8');
  assert.match(main, /registerSetting\("dateWeatherSet", \{ scope: "world", config: false, type: Object/);
  const now = main.slice(main.indexOf('const dateWeatherNow = () => {'), main.indexOf('const dateEdits = '));
  assert.match(now, /forecastWeather\(\{[^}]*edits: dateEdits\(\)/);
  assert.match(main, /editable: game\.user\?\.isGM === true/);
  assert.match(main, /if \(climate === "off" \|\| !clock \|\| game\.user\?\.isGM !== true\) return null;/, 'no week made for a player');
});
