// Chapter 18 of the welcome tour, Weather and seasons: the pattern every other chapter follows. First the weather at
// work on the practice scene, then where it is set up (the Weather panels, the Clouds button, the scene's own Weather
// block, a region's Air), then every row of the Weather & seasons tab and its extras, each changed live.
//
// The field holds a grove (a grass region full of painted trees), two oak tiles beside it (Trees in the wind and Snow on
// roofs and trees act on tree tiles), and, for Snow on roofs and trees alone, a roof tile (its file name says roof),
// which the next stage takes up. A demo plays on a clear map (onField: the settings window away while it plays, back for
// the hand's press); the step that is about the trees frames them, and the Weather panels sit at the right edge, off
// the field they change.
//
// Everything a demo changes stays on this screen: settings go through ctx.set (the tour's settings layer), the weather,
// hour, season and ground through ctx.clock (the tour's clock), and documents only on the practice scene, which is
// deleted when the tour ends. An option step's caption is its setting's own name and hint (tour-chapter.mjs), so option
// steps carry no `say`.
import { ID } from "../core/model.mjs";
import { freshDecor } from "../engines/motion/decor-regions.mjs";
import { tuneTouched } from "../engines/motion/weather-tune.mjs";
import { read, here, point, optionShow, windowsBack, quietly, setting, offAndOn, values, tool, animaterControls, showTools, closeApp, appOpen, appOf, asidePosition, inSheet, panelOn, openSection, showField, practiceRegion, piece, paced, ground, CLEAR, RAIN, STORM, SNOW, OVERCAST, WINDY, BREEZE, WARM } from "./tour-kit.mjs";
import { turns, onField } from "./tour-demo.mjs";

// This chapter's turn guard: a step's late finally (a sheet or panel closed after a Stop or Next) acts only while its
// run is still current.
const kit = turns();

// The weathers the demos show live in tour-kit; the creature chapters still take these two from here.
export { CLEAR, RAIN };

// The demos' weather eases in this fast (seconds); "Weather changes take" would otherwise fade each one over ten.
const QUICK_FADE = 1;
// The practice regions: trees to sway, shed leaves and hold snow, and a hollow with weather of its own.
const GROVE = "Animater practice grove";
const HOLLOW = "Animater practice hollow";
const rect = (x, y, width, height) => ({ type: "rectangle", x, y, width, height });

// The practice regions, made once (Back and Replay run a step again).
const region = practiceRegion;
const grove = (ctx) => region(ctx, GROVE, { shapes: [rect(200, 200, 700, 1300)], flags: { [ID]: { floor: "grass", decor: freshDecor("surface", 18) } } });
const hollow = (ctx) => region(ctx, HOLLOW, { shapes: [rect(1200, 1100, 700, 500)], flags: { [ID]: { floor: "grass" } } });
const HOLLOW_BOX = Object.freeze({ x: 1200, y: 1100, w: 700, h: 500 });
// Tiles, made once by their tags (piece): two oaks north of the practice tokens (the grove's trees are painted
// decorations, which the tree tiles' rows leave alone), and the roof tile the snow-on-roofs step lays.
const OAKS = Object.freeze([{ x: 650, y: 400, w: 300, h: 300 }, { x: 1100, y: 350, w: 250, h: 250 }]);
const ROOF = Object.freeze({ x: 1450, y: 350, w: 300, h: 250 });
const tile = (tag, src, sunlight, boxes) => (ctx) => piece(ctx, "Tile", tag, boxes.map(({ x, y, w, h }) => ({ texture: { src }, x, y, width: w, height: h, elevation: 20, flags: { [ID]: { sunlight } } })));
const oaks = tile("oaks", "icons/svg/oak.svg", "tree", OAKS);
const roofTile = tile("roof", "icons/svg/house.svg", "roof", [ROOF]);
async function noRoof(ctx) {
  const ids = [...(ctx.scene?.tiles ?? [])].filter((t) => t?.flags?.[ID]?.tourPiece === "roof").map((t) => t.id);
  if (ids.length) await ctx.scene.deleteEmbeddedDocuments?.("Tile", ids);
}
// A Weather panel opened from the controls, moved to the right edge, off the field it changes.
const aside = (el) => { const app = appOf(el); try { app?.setPosition?.(asidePosition(app)); } catch { /* where it is */ } };
const panelOpen = async (hand, ctx, id) => {
  const el = await appOpen(hand, ctx, id);
  if (el) aside(el);
  return el;
};

// Every demo starts from the same quiet afternoon: a workspace a step before left open put away, the scene with no
// weather, wind or climate of its own (a setup step may have set some), the grove and the oaks there and no roof tile,
// weather easing in quickly, then the hour, season, weather and ground given.
async function stage(ctx, clock = {}) {
  kit.begin(ctx);
  try { await windowsBack(ctx); } catch { /* where it is */ }
  const own = ctx.scene?.flags?.[ID] ?? {};
  if (ctx.scene?.weather || own.weatherOff || tuneTouched(own.weatherTune) || own.wind || own.windFrom || own.cold) {
    await ctx.scene.update?.({ weather: "", [`flags.${ID}.weatherOff`]: false, [`flags.${ID}.weatherTune`]: null, [`flags.${ID}.wind`]: "", [`flags.${ID}.windFrom`]: "", [`flags.${ID}.cold`]: "" });
  }
  await grove(ctx);
  await oaks(ctx);
  await noRoof(ctx);
  if (read("weatherFade") !== QUICK_FADE) await quietly(ctx, "weatherFade", QUICK_FADE);
  ctx.clock({ hour: 13, season: "summer", weather: CLEAR, ground: { wet: 0, snow: 0 }, ...clock });
}
// An option step: the settings tab beside the field and the scene staged (tour-kit optionShow: the camera on the practice
// tokens and the step's `focus`, framed again after the stage), then the demo on a clear map (onField). The feature is on
// for it (a GM may have turned it off, on this screen or for everyone): every row here has its screen's switch at
// `${row}Local`.
const option = (row, field, demo, { clock = {}, explainOnly = false, focus = null } = {}) => ({
  kind: "option", row, ...(field ? { field } : {}), ...(explainOnly ? { explainOnly: true } : {}),
  show: async (hand, ctx) => {
    await optionShow(ctx, "weather", { hand, focus, stage: (h, c) => stage(c, clock) });
    if (read(`${row}Local`) === false) await quietly(ctx, `${row}Local`, true);
    if (field && read(row) === false) await setting(hand, ctx, row, true);
    await onField(() => demo(hand, ctx));
  },
});

const PANEL = `#${ID}-weather`, ALL_PANEL = `#${ID}-all-weather`;
// In a Weather panel: open a family of weathers and choose one.
async function pickWeather(hand, panel, family, id) {
  await hand.click(`${panel} [data-action="setFamily"][data-family="${family}"]`);
  await hand.click(`${panel} [data-action="setWeather"][data-weather="animater.${id}"]`);
}
// The scene's Weather panel opened from its button (shown through the layer), the hand on the first of `list` that
// shows, then the panel closed however the step ends, while the run is current. Nothing is set.
async function weatherPanelAt(hand, ctx, list) {
  const mine = kit.mine(ctx);
  try {
    await showTools(ctx, ["toolWeather"]);
    await animaterControls(hand);
    if (!here(tool("animaterWeather"))) return;
    await hand.click(tool("animaterWeather"));
    if (!(await panelOpen(hand, ctx, `${ID}-weather`))) return;
    const sel = list.find((s) => here(s));
    if (sel && (await point(hand, sel))) await hand.pause(900);
  } finally { if (mine()) await closeApp(`${ID}-weather`); }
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
      await showTools(ctx, ["toolWeather"]);
      await animaterControls(hand);
      await hand.click(tool("animaterWeather"));
      if (!(await panelOpen(hand, ctx, `${ID}-weather`))) return;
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
      await showTools(ctx, ["toolWeather"]);
      await animaterControls(hand);
      await hand.click(tool("animaterWeatherAll"));
      if (!(await panelOpen(hand, ctx, `${ID}-all-weather`))) return;
      await pickWeather(hand, ALL_PANEL, "snow", "snow");
      await hand.pause(2000);
      await hand.click(tool("animaterWeather"));
      if (await panelOpen(hand, ctx, `${ID}-weather`)) {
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
      await showTools(ctx, ["toolClouds"]);
      await animaterControls(hand, "animaterClouds");
      await hand.pause(1200);
      await hand.click(tool("animaterClouds"));
      await hand.pause(2000);
      await hand.click(tool("animaterClouds"));
      await hand.pause(1500);
    } },
  { kind: "setup", say: "The scene's own sheet keeps its <b>Weather</b> block on the Animater tab.",
    show: async (hand, ctx) => {
      await stage(ctx);
      // Handed to the runner as it opens, and closed unsaved however the step ends (while this run is current).
      await inSheet(hand, ctx, ctx.scene, { tab: "animater", mine: kit.mine(ctx) }, async (root) => {
        const row = (key) => `${root} [data-scene-row="${key}"]`;
        await hand.tick(`${row("weatherOff")} [data-scene-switch]`);
        await hand.pause(600);
        await hand.tick(`${row("weatherOff")} [data-scene-switch]`);
        await hand.choose(`${row("wind")} select[name="flags.${ID}.wind"]`, "gale");
        await hand.choose(`${row("cold")} select[name="flags.${ID}.cold"]`, "cold");
        await point(hand, `${row("seasonGround")} select`);
        await hand.pause(1200);
      });
    } },
  { kind: "setup", say: "A region can have weather of its own in its <b>Air</b> section: snow falls in this hollow while it rains on the rest.",
    show: async (hand, ctx) => {
      await stage(ctx, { weather: RAIN });
      const practice = await hollow(ctx);
      // The panel opened from the region's sheet as a GM opens it, handed to the runner, and closed by its own Close
      // button however the step ends (while this run is current).
      // The hollow framed beside the panel (docked at the right of the open map), so the snow shows in all of it.
      await panelOn(hand, ctx, practice, { mine: kit.mine(ctx), at: { x: HOLLOW_BOX.x + HOLLOW_BOX.w / 2, y: HOLLOW_BOX.y + HOLLOW_BOX.h / 2 } }, async () => {
        if (!(await openSection(hand, "air"))) return;
        const air = `.an-region-panel [data-section="air"]`;
        await hand.choose(`${air} select[aria-label="Weather here"]`, "snow");
        await hand.pause(3000);
        await hand.choose(`${air} select[aria-label="Weather here"]`, "");
      });
    } },
];

// One step per row of the Weather & seasons tab and per extra, in the window's order.
const OPTIONS = [
  option("weatherOnMap", null, (hand, ctx) => offAndOn(hand, ctx, "weatherOnMap"), { clock: { weather: RAIN } }),
  // "Each scene can say otherwise in its own configuration": Scene configuration → Animater → Rain and snow fall
  // (under Weather on this scene, which is pointed at instead when it folds the row away), closed unsaved.
  option("weatherOnMap", "weatherFallsDown", async (hand, ctx) => {
    await showField(hand, ctx, ctx.scene, { control: [`[data-scene-row="fallsDown"] select`, `[data-scene-row="weatherOff"] [data-scene-switch]`], mine: kit.mine(ctx) });
    await setting(hand, ctx, "weatherFallsDown", true);
    await hand.pause(2400);
    await setting(hand, ctx, "weatherFallsDown", false);
    await hand.pause(2400);
  }, { clock: { weather: STORM } }),
  // The caption's "A slider being dragged in the Weather panel": one of its sliders pointed at, the panel closed again.
  option("weatherOnMap", "weatherFade", async (hand, ctx) => {
    await weatherPanelAt(hand, ctx, [`${PANEL} [data-tune="amount"]`, `${PANEL} input[type="range"]`]);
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
  // "A scene can say otherwise in the Weather panel": its Storm darkness slider, pointed at, the panel closed again.
  option("weatherLight", "cloudDarkness", async (hand, ctx) => {
    await weatherPanelAt(hand, ctx, [`${PANEL} [data-tune="gloom"]`, `${PANEL} [data-row="gloom"]`]);
    await values(hand, ctx, "cloudDarkness", [0.9, 0.1]);
  }, { clock: { weather: STORM } }),
  // "A scene can opt out in its configuration": Scene configuration → Animater → Storms darken the scene, closed unsaved.
  option("weatherLight", "stormSceneDarkness", async (hand, ctx) => {
    await showField(hand, ctx, ctx.scene, { control: [`[data-scene-row="stormDarkOff"] [data-scene-switch]`, `[data-scene-row="weatherOff"] [data-scene-switch]`], mine: kit.mine(ctx) });
    await values(hand, ctx, "stormSceneDarkness", [true, false], 2600);
  }, { clock: { weather: STORM } }),
  option("lightningFlashes", null, (hand, ctx) => offAndOn(hand, ctx, "lightningFlashes", { off: 2500, on: 3500 }), { clock: { weather: STORM } }),
  option("lightningFlashes", "lightningFlashStrength", (hand, ctx) => values(hand, ctx, "lightningFlashStrength", [0.2, 1], 3500), { clock: { weather: STORM } }),
  option("weatherSounds", null, (hand, ctx) => offAndOn(hand, ctx, "weatherSounds"), { clock: { weather: RAIN } }),
  option("weatherSounds", "weatherVolume", (hand, ctx) => values(hand, ctx, "weatherVolume", [20, 100]), { clock: { weather: RAIN } }),
  option("weatherSounds", "thunderPanning", (hand, ctx) => values(hand, ctx, "thunderPanning", [false, true], 3500), { clock: { weather: STORM } }),
  option("localGusts", null, (hand, ctx) => offAndOn(hand, ctx, "localGusts", { off: 2500, on: 3000 }), { clock: { weather: WINDY } }),
  // A wind spell needs a spell with the air trait cast by a system's sheet: the switch is shown, not the gust.
  option("localGusts", "windSpells", (hand, ctx) => offAndOn(hand, ctx, "windSpells", { off: 800, on: 800 }), { clock: { weather: BREEZE }, explainOnly: true }),
  option("treeSway", null, (hand, ctx) => offAndOn(hand, ctx, "treeSway", { off: 2500, on: 3000 }), { clock: { weather: WINDY }, focus: OAKS }),
  option("fallingLeaves", null, (hand, ctx) => offAndOn(hand, ctx, "fallingLeaves", { off: 2500, on: 3500 }), { clock: { weather: BREEZE, season: "autumn" }, focus: OAKS }),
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
  // The oaks and a roof tile laid for this step (the next stage takes it up), under the snow lying on the ground.
  option("tileSnow", null, async (hand, ctx) => {
    await roofTile(ctx);
    await offAndOn(hand, ctx, "tileSnow");
  }, { clock: { weather: SNOW, season: "winter", ground: { wet: 0, snow: 1 } }, focus: [OAKS, ROOF] }),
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
