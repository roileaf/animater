import test from "node:test";
import assert from "node:assert/strict";
import { settingsModel, settingsWindowHTML, searchRows, resettableSettings, shortHint, SETTINGS_TABS, WINDOW_SETTING_KEYS } from "../../scripts/ui/settings-window.mjs";

const reg = (key, scope, type, extra = {}) => [`animater.${key}`, { key, namespace: "animater", scope, type, name: extra.name ?? key, hint: extra.hint ?? `${key} hint`, ...extra }];
const rowsOf = (m) => Object.fromEntries(m.tabs.flatMap((t) => t.rows.map((r) => [r.id, { ...r, tab: t.id }])));

test("the settings that never reached the window are in it now, and so leave Configure Settings", () => {
  for (const key of ["paintedWalls", "paintedWallsLocal", "carrierSounds", "carrierSoundsLocal", "toolBreachWall", "toolAnimals", "toolWeather"]) assert.ok(WINDOW_SETTING_KEYS.includes(key), key);
});

test("a hint's first sentence goes under the name; a long one is cut at a word", () => {
  assert.equal(shortHint("Ground marks fade. They are never saved."), "Ground marks fade.");
  assert.equal(shortHint("One line only"), "One line only");
  assert.equal(shortHint("A 1.5 m step, then more. Next."), "A 1.5 m step, then more.", "a number's point is not a sentence's end");
  const long = shortHint(`${"word ".repeat(60)}end.`);
  assert.ok(long.length <= 151 && long.endsWith("…") && !long.includes("wor…"), long);
});

test("a row's whole hint is behind its (i) when the line under it is shorter", () => {
  const registry = new Map([reg("projectileWalls", "world", Boolean, { hint: "Arrows stop at walls. A second sentence with more." })]);
  const html = settingsWindowHTML(settingsModel({ registry, get: () => true, isGM: true }));
  assert.match(html, /<p>Arrows stop at walls\.<\/p>/);
  assert.match(html, /an-set-more" data-tooltip="Arrows stop at walls\. A second sentence with more\."/);
  assert.equal(searchRows(settingsModel({ registry, get: () => true, isGM: true }), "second sentence").length, 1, "the search still reads all of it");
});

test("the buttons in the Animater controls are one row of ticks; a player gets only their own buttons", () => {
  const keys = ["showControlButton", "toolCaveIn", "toolRepairProps", "toolAnimals"];
  const registry = new Map(keys.map((k) => reg(k, "client", Boolean, { name: `Show ${k}` })));
  const gm = rowsOf(settingsModel({ registry, get: () => true, isGM: true })).controlButtons;
  assert.deepEqual(gm.checks.map((c) => [c.key, c.label]), [["showControlButton", "Animater"], ["toolCaveIn", "Cave-in"], ["toolRepairProps", "Repair broken props"], ["toolAnimals", "Animals"]]);
  assert.equal(gm.tab, "interface");
  const player = rowsOf(settingsModel({ registry, get: () => true, isGM: false })).controlButtons;
  assert.deepEqual(player.checks.map((c) => c.key), ["showControlButton", "toolCaveIn"], "the GM's buttons are left out");
  const html = settingsWindowHTML(settingsModel({ registry, get: (k) => k !== "toolCaveIn", isGM: true }), { active: "interface" });
  assert.match(html, /<input type="checkbox" data-setting="toolCaveIn" aria-label="Show toolCaveIn"><span>Cave-in<\/span>/);
  assert.match(html, /data-setting="showControlButton"[^>]* checked>/);
  // A reset of the tab reaches each tick, and a player's reset only theirs.
  assert.ok(resettableSettings(SETTINGS_TABS, { registry, tab: "interface", client: true, isGM: true }).includes("toolRepairProps"));
  assert.ok(!resettableSettings(SETTINGS_TABS, { registry, tab: "interface", client: true, isGM: false }).includes("toolRepairProps"));
});

test("extras fold away while the row's switch is off, and stay in the page for the search and their values", () => {
  const registry = new Map([reg("groundMarks", "world", Boolean), reg("groundMarksLocal", "client", Boolean), reg("groundMarkMinutes", "world", Number, { range: { min: 0, max: 60, step: 1 } })]);
  const at = (on) => settingsWindowHTML(settingsModel({ registry, get: (k) => (k === "groundMarks" ? on : k === "groundMarkMinutes" ? 5 : true), isGM: true }));
  assert.match(at(false), /class="an-set-row an-set-folded" data-row="groundMarks" data-tab="ground" data-fold="groundMarks"/);
  assert.match(at(false), /data-setting="groundMarkMinutes"/, "still drawn");
  assert.match(at(false), /1 more setting when this is on/);
  assert.match(at(true), /class="an-set-row" data-row="groundMarks" data-tab="ground" data-fold="groundMarks"/);
  // A player's own switch folds them for a player (the world's extras are not theirs, so here there are none).
  const player = rowsOf(settingsModel({ registry, get: () => false, isGM: false })).groundMarks;
  assert.equal(player.foldKey, null, "nothing to fold");
});

test("Movement effects' extras fold into Dust, Footprints, Swimming and Burrowing", () => {
  const movement = SETTINGS_TABS.flatMap((t) => t.rows).find((r) => r.world === "movementFeel");
  assert.deepEqual(movement.extraGroups.map(([label]) => label.split(":")[0]), ["Dust and splashes", "Footprints", "Swimming", "Burrowing"]);
  assert.deepEqual(movement.extraGroups.flatMap(([, keys]) => keys).sort(), [...movement.extras].sort(), "every extra in exactly one group");
  const registry = new Map([reg("movementFeel", "world", Boolean), reg("swimWakeSeconds", "world", Number, { range: { min: 0, max: 60 } }), reg("burrowHoles", "world", Boolean)]);
  const html = settingsWindowHTML(settingsModel({ registry, get: () => true, isGM: true }));
  assert.match(html, /<details class="an-set-fold"><summary>Swimming <small>1<\/small><\/summary>[\s\S]*data-setting="swimWakeSeconds"[\s\S]*<\/details><details class="an-set-fold"><summary>Burrowing/);
});

test("Volumes shows every volume again, and a tab's reset leaves them to their own rows", () => {
  const vol = (k) => reg(k, "client", Number, { range: { min: 0, max: 2, step: 0.05 } });
  const registry = new Map([vol("weatherVolume"), vol("riverVolume"), reg("animaterSounds", "world", Boolean)]);
  const volumes = rowsOf(settingsModel({ registry, get: () => 1, isGM: false })).volumes;
  assert.deepEqual(volumes.extras.map((e) => e.key), ["weatherVolume", "riverVolume"]);
  assert.equal(volumes.tab, "sound");
  assert.ok(!resettableSettings(SETTINGS_TABS, { registry, tab: "sound", client: true }).includes("riverVolume"));
  assert.ok(resettableSettings(SETTINGS_TABS, { registry, tab: "water", client: true }).includes("riverVolume"));
});

test("the damage lens is one row: who it reaches and how long it stays are its extras", () => {
  const lens = SETTINGS_TABS.find((t) => t.id === "combat").rows.find((r) => r.world === "lensBlood");
  for (const key of ["lensWho", "lensWhoLocal", "lensReach", "lensDuration", "lensDurationLocal"]) assert.ok(lens.extras.includes(key), key);
  assert.ok(!SETTINGS_TABS.flatMap((t) => t.rows).some((r) => ["lensWho", "lensReach", "lensDuration"].includes(r.world)), "no longer rows of their own");
});

// Reported on 4.16.0 (Kameleau): in a short window the side list scrolls, its column flex box squeezed every tab to
// the same height, and a two-line label spilled out of its highlight onto the next tab.
test("the side list's tabs keep their own height and wrap their label inside the box", async () => {
  const { readFileSync } = await import("node:fs");
  const css = readFileSync(new URL("../../styles/animater.css", import.meta.url), "utf8");
  assert.match(css, /\.animater-settings \.an-set-nav > \* \{ flex: none; \}/, "no tab is shrunk when the list overflows");
  assert.match(css, /\.animater-settings \.an-set-nav \{[^}]*overflow-y: auto; scrollbar-gutter: stable; \}/, "the scrollbar does not take the labels' width");
  assert.match(css, /\.animater-settings \.an-set-nav \.an-set-tab \{[^}]*display: flex;[^}]*height: auto;[^}]*white-space: normal;/);
  const html = settingsWindowHTML({ isGM: true, tabs: [{ id: "a", group: "G", label: "Scenes & map making", icon: "fa-solid fa-map", rows: [{ id: "x", name: "x", hint: "", world: null, local: null, extras: [], checks: [], preview: null }] }] });
  assert.match(html, /<i class="fa-solid fa-map"><\/i><span class="an-set-tab-label">Scenes &amp; map making<\/span>/);
});
