// The welcome tour's 38 chapters (docs/welcome-tour-inventory.md): four to start with, then the rest by topic. Each
// chapter names what it claims, so the coverage test can hold the claims against the module's own lists (every
// settings row, control tool, region panel section and sheet or tool surface belongs to exactly one chapter).
// A chapter without `steps` is "coming soon". `steps` are { kind: "show" | "setup" | "option", say?, row?, field?,
// explainOnly?, show(hand, ctx) }: an option step with a `row` takes its caption from that setting's registration.
// Each written chapter's steps live in a file of their own (chapter-<id>.mjs).
import { WHAT_ANIMATER_IS_STEPS } from "./chapter-what-animater-is.mjs";
import { SETUP_STEPS } from "./chapter-setup.mjs";
import { IMMERSION_STEPS } from "./chapter-immersion.mjs";
import { FIND_SETTINGS_STEPS } from "./chapter-find-settings.mjs";
import { WEATHER_STEPS } from "./chapter-weather.mjs";
import { CATALOGS_STEPS } from "./chapter-catalogs.mjs";
import { RECIPE_STUDIO_STEPS } from "./chapter-recipe-studio.mjs";
import { ASSETS_STEPS } from "./chapter-assets.mjs";
import { TOKENSHADE_STEPS } from "./chapter-tokenshade.mjs";
import { FINISHERS_STEPS } from "./chapter-finishers.mjs";
import { FLASH_SCREENS_STEPS } from "./chapter-flash-screens.mjs";
import { CUTSCENES_STEPS } from "./chapter-cutscenes.mjs";
import { PLAYERS_ANIMATIONS_STEPS } from "./chapter-players-animations.mjs";
import { COMBAT_DRAMA_STEPS } from "./chapter-combat-drama.mjs";
import { BOSS_ENTRANCE_STEPS } from "./chapter-boss-entrance.mjs";
import { BLOOD_STEPS } from "./chapter-blood.mjs";
import { MOVEMENT_LIFE_STEPS } from "./chapter-movement-life.mjs";
import { SOUND_STEPS } from "./chapter-sound.mjs";
import { CARRIERS_STEPS } from "./chapter-carriers.mjs";
import { SCENE_SETUP_STEPS } from "./chapter-scene-setup.mjs";
import { SUN_SHADOWS_STEPS } from "./chapter-sun-shadows.mjs";
import { FIRE_LAMPLIGHT_STEPS } from "./chapter-fire-lamplight.mjs";
import { WATER_STEPS } from "./chapter-water.mjs";
import { REGION_PANEL_STEPS } from "./chapter-region-panel.mjs";
import { FLOOR_REGIONS_STEPS } from "./chapter-floor-regions.mjs";
import { CAVES_STEPS } from "./chapter-caves.mjs";
import { MAP_PAINTING_STEPS } from "./chapter-map-painting.mjs";
import { BUILD_MAP_STEPS } from "./chapter-build-map.mjs";
import { DECORATIONS_STEPS } from "./chapter-decorations.mjs";
import { BREAKABLES_STEPS } from "./chapter-breakables.mjs";
import { FIRE_SMOKE_ICE_STEPS } from "./chapter-fire-smoke-ice.mjs";
import { GROUND_MARKS_STEPS } from "./chapter-ground-marks.mjs";
import { TRAPS_STEPS } from "./chapter-traps.mjs";
import { ANIMALS_STEPS } from "./chapter-animals.mjs";
import { MOMENTS_STEPS } from "./chapter-moments.mjs";
import { ENERGY_BLAST_STEPS } from "./chapter-energy-blast.mjs";
import { INTERFACE_STEPS } from "./chapter-interface.mjs";
import { OTHER_MODULES_STEPS } from "./chapter-other-modules.mjs";

// The sheet and tool surfaces that have no data export of their own, so nothing lists them but this.
export const SURFACES = Object.freeze([
  "scene.place", "scene.arrival", "scene.sun", "scene.weather", "scene.life", "scene.breaking",
  "tile.sunlight", "tile.waves", "tile.prop",
  "wall.painted", "wall.shadow", "wall.breakable", "wall.window", "wall.burst",
  "light.flames", "light.smoke",
  "token.carrier", "token.voice", "token.movementSounds", "token.blood", "token.light", "token.breath",
  "journal.arrival", "item.animation",
  "hud.tokenshade", "hud.carrier", "hud.boss", "hud.propBreak", "hud.animal",
  "door.rightClick", "hover.explain",
  "workspace.activity", "workspace.setup", "workspace.assets", "workspace.recipes", "workspace.finishers", "workspace.flash",
  "workspace.tokenshade", "workspace.showcase", "workspace.damageShowcase", "workspace.catalogs", "workspace.players",
  "menu.hitSounds", "menu.bloodColours", "menu.sun", "menu.immersion",
  "editor.cutscene",
  "panel.weather", "panel.animals", "panel.moments", "panel.boss", "panel.mapPainting", "panel.buildMap",
  "panel.floorRegions", "panel.blast", "panel.flames", "panel.region", "panel.hazard",
]);

const chapter = (id, group, title, icon, minutes, claims = {}, steps = null) => Object.freeze({
  id, group, title, icon, minutes, ...(steps ? { steps } : {}),
  claims: Object.freeze(Object.fromEntries(Object.entries(claims).map(([k, v]) => [k, Object.freeze([...v])]))),
});

export const CHAPTERS = Object.freeze([
  // Start here
  chapter("what-animater-is", "start", "What Animater is, and where everything lives", "fa-solid fa-compass", 5, {
    tools: ["showControlButton"], rows: ["hoverExplain"], surfaces: ["hover.explain", "workspace.activity"],
  }, WHAT_ANIMATER_IS_STEPS),
  chapter("setup", "start", "Ready for the table", "fa-solid fa-list-check", 4, { surfaces: ["workspace.setup"] }, SETUP_STEPS),
  chapter("immersion", "start", "Choose your immersion", "fa-solid fa-sliders", 6, {
    rows: ["immersionMenu", "immersionForPlayers"], surfaces: ["menu.immersion"],
  }, IMMERSION_STEPS),
  chapter("find-settings", "start", "Finding any setting", "fa-solid fa-magnifying-glass", 3, {}, FIND_SETTINGS_STEPS),

  // Spells and attacks
  chapter("catalogs", "spells", "Catalogs: spells and attacks animate themselves", "fa-solid fa-wand-magic-sparkles", 6, {
    rows: ["projectileWalls", "stuckShots", "dispelShatter", "teleportTokens", "newCreatureArrival", "mapDistortion", "weaponScale", "weaponRuneFlourishes",
      "automatic", "crossoverCatalog", "originalNames", "npcAbilities", "npcAbilityGuess", "npcStrikeGuess", "lastingMode", "areaLoopMode", "catalogTokenFx", "catalogSceneFx"],
    surfaces: ["workspace.catalogs", "item.animation"],
  }, CATALOGS_STEPS),
  chapter("recipe-studio", "spells", "Recipe Studio", "fa-solid fa-film", 6, { surfaces: ["workspace.recipes"] }, RECIPE_STUDIO_STEPS),
  chapter("assets", "spells", "Assets: the media library", "fa-solid fa-photo-film", 4, { surfaces: ["workspace.assets"] }, ASSETS_STEPS),
  chapter("tokenshade", "spells", "Tokenshade: looks on tokens", "fa-solid fa-palette", 6, {
    rows: ["conditionLooks", "subtleLasting", "auraStyle", "tokenshadeLive", "weatherOnCreatures", "conditionValueLooks", "regionLooks", "natureLooks", "litBySurroundings", "heldTorches",
      "lightOrbs", "hideLightIcons", "sustainThreads", "tokenshadeBlend", "aurasOutsideCombat", "effectLighting", "screenTint"],
    surfaces: ["hud.tokenshade", "workspace.tokenshade"],
  }, TOKENSHADE_STEPS),
  chapter("finishers", "spells", "Finishers", "fa-solid fa-skull", 4, { surfaces: ["workspace.finishers"] }, FINISHERS_STEPS),
  chapter("flash-screens", "spells", "Flash screens", "fa-solid fa-bolt-lightning", 5, { surfaces: ["workspace.flash"] }, FLASH_SCREENS_STEPS),
  chapter("cutscenes", "spells", "Cutscenes", "fa-solid fa-clapperboard", 5, { tools: ["toolCutscenes"], surfaces: ["editor.cutscene"] }, CUTSCENES_STEPS),
  chapter("players-animations", "spells", "Players' animations", "fa-solid fa-users", 4, { rows: ["playerAccess"], surfaces: ["workspace.players"] }, PLAYERS_ANIMATIONS_STEPS),

  // Creatures
  chapter("combat-drama", "creatures", "Combat drama", "fa-solid fa-bolt", 6, {
    rows: ["floatingText", "floatingTextMenu", "damageReactions", "saveReactions", "dramaticDeaths", "woundedLooks", "defeatedLook", "bossPresence", "killCam", "momentum", "heroPointGlow", "inspirationGlow", "hopeGlow",
      "victoryGlow", "lensBlood", "lensEffects", "interfaceBleed", "hidePrivateResults", "flashTrackerMenus", "waitForDice", "daggerheartDualityAccent"],
    surfaces: ["workspace.damageShowcase"],
  }, COMBAT_DRAMA_STEPS),
  chapter("boss-entrance", "creatures", "Boss entrance", "fa-solid fa-crown", 4, {
    tools: ["toolBossEntrance"], surfaces: ["hud.boss", "panel.boss", "workspace.showcase"],
  }, BOSS_ENTRANCE_STEPS),
  chapter("blood", "creatures", "Blood", "fa-solid fa-droplet", 4, {
    rows: ["bloodColorsMenu", "bloodTrail", "woundBloodAmount", "bloodOnPortraits"],
    tools: ["toolClearBlood", "toolSplatBlood", "toolBakeBlood"], surfaces: ["menu.bloodColours", "token.blood"],
  }, BLOOD_STEPS),
  chapter("movement-life", "creatures", "Movement and creature life", "fa-solid fa-person-running", 5, {
    rows: ["motionPriority", "afterimages", "idleLife", "idleBreathing", "idleHover", "cameraShake"],
    surfaces: ["token.movementSounds", "token.voice", "token.breath", "token.light"],
  }, MOVEMENT_LIFE_STEPS),
  chapter("sound", "creatures", "Sound", "fa-solid fa-volume-high", 5, {
    rows: ["animaterSounds", "volumes", "roomAcoustics", "muffleWalls", "footstepSounds", "footstepAcoustics", "footstepRange", "footstepsOutsideCombat", "creatureIdleSounds",
      "creatureVoices", "creatureVoiceFolder", "hitSoundsMenu"],
    surfaces: ["menu.hitSounds"],
  }, SOUND_STEPS),
  chapter("carriers", "creatures", "Carriers", "fa-solid fa-horse", 4, {
    rows: ["carriers", "carrierSounds"], tools: ["toolCarry"], surfaces: ["token.carrier", "hud.carrier"],
  }, CARRIERS_STEPS),

  // The map
  chapter("scene-setup", "map", "Setting up a scene", "fa-solid fa-map", 5, {
    rows: ["sceneArrival", "handoutArrival", "mapMaking", "paintedWalls"], surfaces: ["scene.place", "scene.arrival", "journal.arrival", "wall.painted"],
  }, SCENE_SETUP_STEPS),
  chapter("sun-shadows", "map", "Sun, moon and shadows", "fa-solid fa-sun", 6, {
    rows: ["groundShadows", "shadowsOverTokens", "shadowShapes", "lightShadows", "wallShadows", "windowLight", "canopyLight", "roofLight", "cloudShadows", "surfaceGlints", "heatShimmer",
      "windowGlow", "sunMenu", "sunColor"],
    surfaces: ["menu.sun", "scene.sun", "tile.sunlight", "wall.shadow"],
  }, SUN_SHADOWS_STEPS),
  chapter("fire-lamplight", "map", "Fire and lamplight", "fa-solid fa-fire-flame-curved", 4, {
    rows: ["lightFlames", "lightReactions", "windFlames"], tools: ["toolFlames"], surfaces: ["light.flames", "wall.window", "panel.flames"],
  }, FIRE_LAMPLIGHT_STEPS),
  chapter("weather", "map", "Weather and seasons", "fa-solid fa-cloud-sun-rain", 6, {
    rows: ["weatherOnMap", "weatherClouds", "weatherLight", "lightningFlashes", "weatherSounds", "localGusts", "treeSway", "fallingLeaves", "morningMist", "wetGround", "snowCover",
      "tileSnow", "seasonGround", "rainbows"],
    tools: ["toolWeather", "toolClouds"], regionSections: ["air"], surfaces: ["scene.weather", "panel.weather"],
  }, WEATHER_STEPS),
  chapter("water", "map", "Water", "fa-solid fa-water", 5, {
    rows: ["coast", "movingWaterLocal", "waterMirror", "rainRings", "frozenWater", "waterfalls", "riverSounds", "shipRocking"],
    regionSections: ["water", "drips"], surfaces: ["tile.waves"],
  }, WATER_STEPS),
  chapter("region-panel", "map", "The region panel", "fa-solid fa-draw-polygon", 5, {
    rows: ["regionPanelOpens"], regionSections: ["ground", "deck", "steps", "look", "height"], surfaces: ["panel.region"],
  }, REGION_PANEL_STEPS),
  chapter("floor-regions", "map", "Floor regions (experimental)", "fa-solid fa-layer-group", 3, {
    rows: ["experimentalWaterRegions"], surfaces: ["panel.floorRegions"],
  }, FLOOR_REGIONS_STEPS),
  chapter("caves", "map", "Caves and underground", "fa-solid fa-dungeon", 6, {
    rows: ["caveMist", "caveFungus", "caveCrystals", "caveLava", "caveWebs", "caveWet", "caveSteam", "caveFoul", "caveSoot", "caveEyes", "caveMoths", "cavePebbles", "caveRubble",
      "caveSkylight", "fireHaze", "fireSmoke", "roomSmoke", "lampEmbers", "torchDraft", "fireSounds", "lampMotes", "ceilingDust", "drips", "drafts"],
    tools: ["toolCaveIn", "toolClearRubble"], regionSections: ["cavern"],
  }, CAVES_STEPS),
  chapter("map-painting", "map", "Map painting", "fa-solid fa-paintbrush", 6, { tools: ["toolDecorate"], surfaces: ["panel.mapPainting"] }, MAP_PAINTING_STEPS),
  chapter("build-map", "map", "Build a whole map", "fa-solid fa-city", 5, { surfaces: ["panel.buildMap"] }, BUILD_MAP_STEPS),
  chapter("decorations", "map", "Decorations", "fa-solid fa-tree", 4, { regionSections: ["decor"] }, DECORATIONS_STEPS),
  chapter("breakables", "map", "Breakable props, doors and walls", "fa-solid fa-hammer", 6, {
    tools: ["toolRepairProps", "toolBreachWall"],
    surfaces: ["scene.breaking", "tile.prop", "wall.breakable", "hud.propBreak", "door.rightClick"],
  }, BREAKABLES_STEPS),
  chapter("fire-smoke-ice", "map", "Fire spreading, smoke and ice", "fa-solid fa-fire", 4, { surfaces: ["light.smoke"] }, FIRE_SMOKE_ICE_STEPS),
  chapter("traps", "map", "Traps and hazards", "fa-solid fa-burst", 3, { rows: ["trapsHazards"], regionSections: ["trap", "trapGoes", "trapRolls", "trapWall", "trapSets", "trapLook"], surfaces: ["panel.hazard"] }, TRAPS_STEPS),
  chapter("ground-marks", "map", "Ground marks and tracks", "fa-solid fa-shoe-prints", 6, {
    rows: ["groundMarks", "elementReactions", "marksChangeFloor", "movementFeel", "movementGmPerception", "quietSneaking", "heardSteps", "oldTracks", "floorCover", "regionSteps"],
    tools: ["toolClearGroundMarks"],
  }, GROUND_MARKS_STEPS),
  chapter("animals", "map", "Animals and town life", "fa-solid fa-paw", 5, {
    rows: ["vermin", "verminSounds", "doorBurst", "wildlifeLocal", "wildlifeSounds", "firefliesLocal", "dawnChorusLocal", "carrionLocal", "giantsScare", "townLife", "tavernMurmur"],
    tools: ["toolAnimals"], regionSections: ["animals"], surfaces: ["scene.life", "panel.animals", "hud.animal", "wall.burst"],
  }, ANIMALS_STEPS),

  // The GM's table tools
  chapter("moments", "table", "Moments and flyovers", "fa-solid fa-hourglass-half", 4, { tools: ["toolMoments"], surfaces: ["panel.moments"] }, MOMENTS_STEPS),
  chapter("energy-blast", "table", "Energy blast", "fa-solid fa-burst", 4, { rows: ["energyBlast"], tools: ["toolEnergyBlast"], surfaces: ["panel.blast"] }, ENERGY_BLAST_STEPS),
  chapter("interface", "table", "Interface and performance", "fa-solid fa-gauge-high", 4, {
    rows: ["quality", "controlButtons", "tuckDuringPlayback", "windowIcons", "sequencerSpeedups"],
  }, INTERFACE_STEPS),
  chapter("other-modules", "table", "Other modules", "fa-solid fa-puzzle-piece", 3, {
    rows: ["effectLightsReveal", "splatterSync", "aaTakeover", "aaFillGaps", "taTakeover", "taFillGaps"],
  }, OTHER_MODULES_STEPS),
]);

export const chapterById = (id) => CHAPTERS.find((c) => c.id === id);
