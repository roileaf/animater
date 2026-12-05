// Chapter 18 of the welcome tour, Weather and seasons: the pattern every other chapter follows. First the weather at
// work on the practice scene, then where it is set up (the Weather panels, the Clouds button, the scene's own Weather
// block, a region's Air), then every row of the Weather & seasons tab and its extras, each changed live.
//
// Everything a demo changes stays on this screen: settings go through ctx.set (the tour's settings layer), the weather,
// hour, season and ground through ctx.clock (the tour's clock), and documents only on the practice scene, which is
// deleted when the tour ends. An option step's caption is its setting's own name and hint (tour-chapter.mjs), so option
// steps carry no `say`.
import { ID } from "../core/model.mjs";
import { freshDecor } from "../engines/motion/decor-regions.mjs";
import { tuneTouched } from "../engines/motion/weather-tune.mjs";

// ---- the weathers the demos show, as Calendaria hands them over (sky-weather.mjs reads these)
const sky = (id, label, { rain = null, wind = 1, from = 300, degrees = 15 } = {}) => Object.freeze({
  id, label, temperature: degrees, wind: { speed: wind, direction: from },
  ...(rain ? { precipitation: { type: rain[0], intensity: rain[1] } } : {}),
});
const CLEAR = sky("clear", "Clear", { degrees: 18 });
const RAIN = sky("rain", "Rain", { rain: ["rain", 0.8], wind: 2, degrees: 12 });
const STORM = sky("thunderstorm", "Thunderstorm", { rain: ["rain", 1], wind: 4, from: 270, degrees: 14 });
const SNOW = sky("snow", "Snow", { rain: ["snow", 0.8], wind: 1, from: 0, degrees: -4 });
const OVERCAST = sky("overcast", "Overcast", { wind: 3, degrees: 10 });
const WINDY = sky("windy", "Windy", { wind: 5, from: 270, degrees: 14 });
const BREEZE = sky("partly-cloudy", "Partly Cloudy", { wind: 2, degrees: 14 });
const WARM = sky("clear", "Clear", { degrees: 8 });

// The demos' weather eases in this fast (seconds); "Weather changes take" would otherwise fade each one over ten.
const QUICK_FADE = 1;
// The practice regions: trees to sway, shed leaves and hold snow, and a hollow with weather of its own.
const GROVE = "Animater practice grove";
const HOLLOW = "Animater practice hollow";
const rect = (x, y, width, height) => ({ type: "rectangle", x, y, width, height });

const SETTINGS = ".animater-settings";
const control = (key) => `${SETTINGS} [data-setting="${key}"]`;
const doc = () => globalThis.document;
const read = (key) => { try { return globalThis.game?.settings?.get?.(ID, key); } catch { return undefined; } };

// ---- small pieces every step is made of
// An element on screen now, else null (a demo still plays without its window).
const here = (selector) => doc()?.querySelector?.(selector) ?? null;
// Wait for something to appear (a window opening), a tenth of a second at a time; null if it never does.
async function waitFor(hand, selector, tries = 30) {
  for (let i = 0; i < tries; i++) {
    const el = here(selector);
    if (el) return el;
    await hand.pause(100);
  }
  return null;
}
// The hand goes to an element and presses it, without clicking: the value is set through ctx.set, not the window.
async function point(hand, selector) {
  const el = here(selector);
  if (!el) return null;
  el.scrollIntoView?.({ block: "nearest" });
  const r = el.getBoundingClientRect?.();
  if (r) await hand.moveTo({ x: r.left + r.width / 2, y: r.top + r.height / 2 }, 700);
  await hand.press();
  return el;
}

// The Weather & seasons tab, moved to the right so the practice field shows beside it.
async function settingsAside(ctx) {
  const app = await ctx.openSettings?.("weather");
  const w = globalThis.innerWidth ?? 1600, h = globalThis.innerHeight ?? 900;
  try { app?.setPosition?.({ left: Math.max(0, w - 560), top: 60, width: Math.min(540, w), height: Math.max(360, Math.min(680, h - 120)) }); } catch { /* where it is */ }
  return app;
}
// A setting changed through ctx.set, and the window showing it as its own save would (every copy of the control, and
// the row's extras folding with its switch).
async function quietly(ctx, key, value) {
  await ctx.set(key, value);
  for (const el of doc()?.querySelectorAll?.(control(key)) ?? []) {
    if (el.type === "checkbox") el.checked = value === true;
    else el.value = String(value);
  }
  // The row the control sits in folds by its own switch (the world's for a GM), whichever of its settings changed.
  for (const el of doc()?.querySelectorAll?.(control(key)) ?? []) {
    const row = el.closest?.("[data-fold]"), fold = row && doc().querySelector(control(row.dataset.fold));
    if (fold) row.classList.toggle("an-set-folded", fold.type === "checkbox" ? !fold.checked : false);
  }
}
// The same, with the hand pressing the setting's control first.
async function setting(hand, ctx, key, value) {
  await point(hand, control(key));
  await quietly(ctx, key, value);
}
// Off, a look, then on again (a row's switch).
async function offAndOn(hand, ctx, key, { off = 1800, on = 2200 } = {}) {
  await setting(hand, ctx, key, false);
  await hand.pause(off);
  await setting(hand, ctx, key, true);
  await hand.pause(on);
}
// Each value in turn with a look at it, then back to what it was.
async function values(hand, ctx, key, list, ms = 2200) {
  const was = read(key);
  for (const value of list) { await setting(hand, ctx, key, value); await hand.pause(ms); }
  if (was !== undefined && was !== list.at(-1)) await setting(hand, ctx, key, was);
}

// A pace setting shown twice over the same change on the ground: at its quick end the change is done in a moment, at its
// slow end it has barely begun in the same time (the game clock's hours pass in seconds). Then back to what it was.
async function paced(hand, ctx, key, [quick, slow], from, done, barely) {
  const was = read(key);
  await setting(hand, ctx, key, quick);
  ctx.clock({ ground: { wet: 0, snow: 0, ...from } });
  await ground(hand, ctx, from, done, 1200, 4);
  await hand.pause(600);
  ctx.clock({ ground: { wet: 0, snow: 0, ...from } });
  await setting(hand, ctx, key, slow);
  await ground(hand, ctx, from, barely, 2400);
  if (was !== undefined && was !== slow) await setting(hand, ctx, key, was);
}
// The ground moving from one state to another over `ms`, as the game clock would move it over hours.
async function ground(hand, ctx, from, to, ms = 2400, steps = 6) {
  for (let i = 1; i <= steps; i++) {
    await hand.pause(ms / steps);
    const at = {};
    for (const k of ["wet", "snow"]) at[k] = (from[k] ?? 0) + ((to[k] ?? 0) - (from[k] ?? 0)) * (i / steps);
    ctx.clock({ ground: at });
  }
}

// The practice regions, made once (Back and Replay run a step again).
async function region(ctx, name, data) {
  const found = [...(ctx.scene?.regions ?? [])].find((r) => r.name === name);
  if (found) return found;
  const [made] = (await ctx.scene?.createEmbeddedDocuments?.("Region", [{ name, ...data }])) ?? [];
  return made ?? null;
}
const grove = (ctx) => region(ctx, GROVE, { shapes: [rect(200, 200, 700, 1300)], flags: { [ID]: { floor: "grass", decor: freshDecor("surface", 18) } } });
const hollow = (ctx) => region(ctx, HOLLOW, { shapes: [rect(1200, 1100, 700, 500)], flags: { [ID]: { floor: "grass" } } });

// Every demo starts from the same quiet afternoon: the scene with no weather, wind or climate of its own (a setup step
// may have set some), the grove there, weather easing in quickly, then the hour, season, weather and ground given.
async function stage(ctx, clock = {}) {
  const own = ctx.scene?.flags?.[ID] ?? {};
  if (ctx.scene?.weather || own.weatherOff || tuneTouched(own.weatherTune) || own.wind || own.windFrom || own.cold) {
    await ctx.scene.update?.({ weather: "", [`flags.${ID}.weatherOff`]: false, [`flags.${ID}.weatherTune`]: null, [`flags.${ID}.wind`]: "", [`flags.${ID}.windFrom`]: "", [`flags.${ID}.cold`]: "" });
  }
  await grove(ctx);
  if (read("weatherFade") !== QUICK_FADE) await quietly(ctx, "weatherFade", QUICK_FADE);
  ctx.clock({ hour: 13, season: "summer", weather: CLEAR, ground: { wet: 0, snow: 0 }, ...clock });
}
// An option step: the settings tab beside the field, the scene staged, then the demo. The feature is on for it (a GM
// may have turned it off, on this screen or for everyone): every row here has its screen's switch at `${row}Local`.
const option = (row, field, demo, { clock = {}, explainOnly = false } = {}) => ({
  kind: "option", row, ...(field ? { field } : {}), ...(explainOnly ? { explainOnly: true } : {}),
  show: async (hand, ctx) => {
    await settingsAside(ctx);
    await stage(ctx, clock);
    if (read(`${row}Local`) === false) await quietly(ctx, `${row}Local`, true);
    if (field && read(row) === false) await setting(hand, ctx, row, true);
    await demo(hand, ctx);
  },
});

// ---- the Animater controls' buttons and the windows they open
const tool = (name) => `[data-tool="${name}"]`;
// The controls redraw after the click, and on a scene just loaded the first click can be lost to a redraw already under
// way (seen live: the tools never came and the step showed nothing), so the tools are waited for and the click tried twice.
async function animaterControls(hand) {
  for (let tries = 0; tries < 2 && here('[data-control="animater"]') && !here(tool("animaterWeather")); tries++) {
    await hand.click('[data-control="animater"]');
    await waitFor(hand, tool("animaterWeather"), 20);
  }
}
const closeApp = async (id) => { try { await globalThis.foundry?.applications?.instances?.get?.(id)?.close?.(); } catch { /* closed */ } };
const PANEL = `#${ID}-weather`, ALL_PANEL = `#${ID}-all-weather`;
// A Weather panel opened from the controls: waited for, and handed to the runner so it closes with the tour (left open
// after a Stop, it would act on the GM's own scene or on every scene).
async function panelOpen(hand, ctx, selector) {
  const el = await waitFor(hand, selector);
  if (el) ctx.track?.(globalThis.foundry?.applications?.instances?.get?.(selector.slice(1)));
  return el;
}
// In a Weather panel: open a family of weathers and choose one.
async function pickWeather(hand, panel, family, id) {
  await hand.click(`${panel} [data-action="setFamily"][data-family="${family}"]`);
  await hand.click(`${panel} [data-action="setWeather"][data-weather="animater.${id}"]`);
}
// A document's own sheet, opened on its Animater tab.
async function sheetTab(hand, sheet) {
  if (!sheet?.render) return null;
  await sheet.render({ force: true });
  const root = `[id="${sheet.id}"]`;
  if (!(await waitFor(hand, `${root} [data-tab="animater"]`))) return null;
  await hand.click(`${root} nav [data-tab="animater"]`);
  return root;
}

// ---- the chapter
const SHOW = [
  { kind: "show", say: "Rain sweeps across the practice field, puddles gather and the light dims under the cloud.",
    show: async (hand, ctx) => {
      await stage(ctx);
      await hand.pause(1200);
      ctx.clock({ weather: RAIN });
      await ground(hand, ctx, { wet: 0 }, { wet: 0.9 }, 3600, 8);
      await hand.pause(1500);
    } },
];

const SETUP = [
  { kind: "setup", say: "Rain picked in the <b>Weather</b> panel, tuned and kept as a preset. The panel opens from the Animater controls.",
    show: async (hand, ctx) => {
      await stage(ctx);
      await animaterControls(hand);
      await hand.click(tool("animaterWeather"));
      if (!(await panelOpen(hand, ctx, PANEL))) return;
      await pickWeather(hand, PANEL, "rain", "rain");
      await hand.choose(`${PANEL} [data-tune="amount"]`, "1.6");
      await hand.click(`${PANEL} [data-action="setFrom"][data-from="w"]`);
      await hand.type(`${PANEL} [data-look-name]`, "Practice downpour");
      await hand.click(`${PANEL} [data-action="saveLook"]`);
      await hand.pause(1500);
      await hand.click(`${PANEL} [data-action="resetAll"]`);
      await closeApp(`${ID}-weather`);
    } },
  { kind: "setup", say: "Snow set for <b>all scenes</b> gives way to this scene's own rain.",
    show: async (hand, ctx) => {
      await stage(ctx);
      await animaterControls(hand);
      await hand.click(tool("animaterWeatherAll"));
      if (!(await panelOpen(hand, ctx, ALL_PANEL))) return;
      await pickWeather(hand, ALL_PANEL, "snow", "snow");
      await hand.pause(2000);
      await hand.click(tool("animaterWeather"));
      if (await panelOpen(hand, ctx, PANEL)) {
        await pickWeather(hand, PANEL, "rain", "rain");
        await hand.pause(2200);
        await hand.click(`${PANEL} [data-action="resetAll"]`);
      }
      await hand.click(`${ALL_PANEL} [data-action="resetAll"]`);
      await closeApp(`${ID}-weather`);
      await closeApp(`${ID}-all-weather`);
    } },
  { kind: "setup", say: "The <b>Clouds</b> button takes the clouds off the map and puts them back, for everyone.",
    show: async (hand, ctx) => {
      await stage(ctx, { weather: OVERCAST });
      await animaterControls(hand);
      await hand.pause(1200);
      await hand.click(tool("animaterClouds"));
      await hand.pause(2000);
      await hand.click(tool("animaterClouds"));
      await hand.pause(1500);
    } },
  { kind: "setup", say: "The scene's own sheet keeps its <b>Weather</b> block on the Animater tab.",
    show: async (hand, ctx) => {
      await stage(ctx);
      const root = await sheetTab(hand, ctx.scene?.sheet);
      if (!root) return;
      const row = (key) => `${root} [data-scene-row="${key}"]`;
      await hand.tick(`${row("weatherOff")} [data-scene-switch]`);
      await hand.pause(600);
      await hand.tick(`${row("weatherOff")} [data-scene-switch]`);
      await hand.choose(`${row("wind")} select[name="flags.${ID}.wind"]`, "gale");
      await hand.choose(`${row("cold")} select[name="flags.${ID}.cold"]`, "cold");
      await point(hand, `${row("seasonGround")} select`);
      await hand.pause(1200);
      try { await ctx.scene.sheet.close(); } catch { /* closed */ }
    } },
  { kind: "setup", say: "A region can have weather of its own in its <b>Air</b> section: snow falls in this hollow while it rains on the rest.",
    show: async (hand, ctx) => {
      await stage(ctx, { weather: RAIN });
      const practice = await hollow(ctx);
      const root = await sheetTab(hand, practice?.sheet);
      if (!root) return;
      await hand.click(`${root} [data-animater-open-panel]`);
      const air = `.an-region-panel [data-section="air"]`;
      if (!(await waitFor(hand, air))) return;
      if (here(`${air}[data-open="false"]`)) await hand.click(`${air} .an-rp-title`);
      await hand.choose(`${air} select[aria-label="Weather here"]`, "snow");
      await hand.pause(3000);
      await hand.choose(`${air} select[aria-label="Weather here"]`, "");
      await hand.click('.an-region-panel .an-rp-close[aria-label="Close"]');
    } },
];

// One step per row of the Weather & seasons tab and per extra, in the window's order.
const OPTIONS = [
  option("weatherOnMap", null, (hand, ctx) => offAndOn(hand, ctx, "weatherOnMap"), { clock: { weather: RAIN } }),
  option("weatherOnMap", "weatherFallsDown", async (hand, ctx) => {
    await setting(hand, ctx, "weatherFallsDown", true);
    await hand.pause(2400);
    await setting(hand, ctx, "weatherFallsDown", false);
    await hand.pause(2400);
  }, { clock: { weather: STORM } }),
  option("weatherOnMap", "weatherFade", async (hand, ctx) => {
    await setting(hand, ctx, "weatherFade", 0);
    ctx.clock({ weather: RAIN });
    await hand.pause(2000);
    await setting(hand, ctx, "weatherFade", 6);
    ctx.clock({ weather: CLEAR });
    await hand.pause(4500);
  }),
  option("weatherOnMap", "weatherBurstPlayers", async (hand, ctx) => {
    await setting(hand, ctx, "weatherBurstPlayers", false);
    await hand.pause(800);
    await setting(hand, ctx, "weatherBurstPlayers", true);
    globalThis.game?.modules?.get?.(ID)?.api?.weatherBurst?.({ weather: "snow", strength: 0.8, ms: 4000, here: true });
    await hand.pause(4200);
  }),
  option("weatherClouds", null, (hand, ctx) => offAndOn(hand, ctx, "weatherClouds"), { clock: { weather: OVERCAST } }),
  option("weatherLight", null, (hand, ctx) => offAndOn(hand, ctx, "weatherLight"), { clock: { weather: STORM } }),
  option("weatherLight", "cloudDarkness", (hand, ctx) => values(hand, ctx, "cloudDarkness", [0.9, 0.1]), { clock: { weather: STORM } }),
  option("weatherLight", "stormSceneDarkness", (hand, ctx) => values(hand, ctx, "stormSceneDarkness", [true, false], 2600), { clock: { weather: STORM } }),
  option("lightningFlashes", null, (hand, ctx) => offAndOn(hand, ctx, "lightningFlashes", { off: 2500, on: 3500 }), { clock: { weather: STORM } }),
  option("lightningFlashes", "lightningFlashStrength", (hand, ctx) => values(hand, ctx, "lightningFlashStrength", [0.2, 1], 3500), { clock: { weather: STORM } }),
  option("weatherSounds", null, (hand, ctx) => offAndOn(hand, ctx, "weatherSounds"), { clock: { weather: RAIN } }),
  option("weatherSounds", "weatherVolume", (hand, ctx) => values(hand, ctx, "weatherVolume", [20, 100]), { clock: { weather: RAIN } }),
  option("weatherSounds", "thunderPanning", (hand, ctx) => values(hand, ctx, "thunderPanning", [false, true], 3500), { clock: { weather: STORM } }),
  option("localGusts", null, (hand, ctx) => offAndOn(hand, ctx, "localGusts", { off: 2500, on: 3000 }), { clock: { weather: WINDY } }),
  // A wind spell needs a spell with the air trait cast by a system's sheet: the switch is shown, not the gust.
  option("localGusts", "windSpells", (hand, ctx) => offAndOn(hand, ctx, "windSpells", { off: 800, on: 800 }), { clock: { weather: BREEZE }, explainOnly: true }),
  option("treeSway", null, (hand, ctx) => offAndOn(hand, ctx, "treeSway", { off: 2500, on: 3000 }), { clock: { weather: WINDY } }),
  option("fallingLeaves", null, (hand, ctx) => offAndOn(hand, ctx, "fallingLeaves", { off: 2500, on: 3500 }), { clock: { weather: BREEZE, season: "autumn" } }),
  option("morningMist", null, (hand, ctx) => offAndOn(hand, ctx, "morningMist"), { clock: { hour: 6.5 } }),
  // Wet, then drying: the hours of rain and sun pass in a few seconds.
  option("wetGround", null, async (hand, ctx) => {
    ctx.clock({ weather: RAIN });
    await ground(hand, ctx, { wet: 0 }, { wet: 1 });
    await setting(hand, ctx, "wetGround", false);
    await hand.pause(1500);
    await setting(hand, ctx, "wetGround", true);
    ctx.clock({ weather: CLEAR, hour: 14 });
    await ground(hand, ctx, { wet: 1 }, { wet: 0 }, 3000);
  }),
  // The same downpour soaking the ground at the quickest pace, then at the slowest; the same for drying.
  option("wetGround", "wetMinutes", (hand, ctx) => paced(hand, ctx, "wetMinutes", [1, 60], { wet: 0 }, { wet: 1 }, { wet: 0.2 }), { clock: { weather: RAIN } }),
  option("wetGround", "dryHours", (hand, ctx) => paced(hand, ctx, "dryHours", [0.5, 24], { wet: 1 }, { wet: 0 }, { wet: 0.85 })),
  // Snow, then a thaw.
  option("snowCover", null, async (hand, ctx) => {
    ctx.clock({ weather: SNOW, season: "winter" });
    await ground(hand, ctx, { snow: 0 }, { snow: 1 });
    await setting(hand, ctx, "snowCover", false);
    await hand.pause(1500);
    await setting(hand, ctx, "snowCover", true);
    ctx.clock({ weather: WARM });
    await ground(hand, ctx, { snow: 1 }, { snow: 0 }, 3000);
  }, { clock: { season: "winter" } }),
  option("snowCover", "thawHours", (hand, ctx) => paced(hand, ctx, "thawHours", [2, 240], { snow: 1 }, { snow: 0 }, { snow: 0.9 }), { clock: { weather: WARM, season: "winter" } }),
  option("tileSnow", null, (hand, ctx) => offAndOn(hand, ctx, "tileSnow"), { clock: { weather: SNOW, season: "winter", ground: { wet: 0, snow: 1 } } }),
  // The year going round on the grass.
  option("seasonGround", null, async (hand, ctx) => {
    for (const season of ["spring", "summer", "autumn", "winter"]) { ctx.clock({ season }); await hand.pause(1400); }
    await setting(hand, ctx, "seasonGround", false);
    await hand.pause(1500);
    await setting(hand, ctx, "seasonGround", true);
    ctx.clock({ season: "autumn" });
    await hand.pause(1500);
  }),
  // After the rain: the ground still wet, the sun out.
  option("rainbows", null, async (hand, ctx) => {
    ctx.clock({ weather: RAIN });
    await hand.pause(1200);
    ctx.clock({ weather: CLEAR, hour: 16 });
    await hand.pause(2000);
    await offAndOn(hand, ctx, "rainbows", { off: 1800, on: 2500 });
  }, { clock: { ground: { wet: 0.9, snow: 0 } } }),
];

export const WEATHER_STEPS = Object.freeze([...SHOW, ...SETUP, ...OPTIONS].map((step) => Object.freeze(step)));
