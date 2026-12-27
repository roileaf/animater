import test from "node:test";
import assert from "node:assert/strict";
import { hubModel, renderHub } from "../../scripts/ui/welcome-tour-html.mjs";
import { shouldAutoOpen, markWatched, setAutoOpen, normalizeProgress, playFromHub, openWelcomeTour } from "../../scripts/ui/welcome-tour.mjs";
import { beginTour, endTour } from "../../scripts/shell/tour-session.mjs";
import { CHAPTERS } from "../../scripts/tours/chapters.mjs";

const ch = (id, group, extra = {}) => ({ id, group, title: `T ${id}`, icon: "fa-solid fa-star", minutes: 3, claims: {}, ...extra });
const STEPS = [{ kind: "show" }];
const sample = [
  ch("s1", "start", { steps: STEPS }), ch("s2", "start", { steps: STEPS }), ch("s3", "start"), ch("s4", "start"),
  ch("sp1", "spells", { steps: STEPS }), ch("cr1", "creatures"), ch("cr2", "creatures"), ch("m1", "map"), ch("t1", "table"),
];

test("hubModel puts the 4 start chapters first and groups the rest in order", () => {
  const m = hubModel(sample, { watched: [], autoOpen: true });
  assert.deepEqual(m.start.map((c) => c.id), ["s1", "s2", "s3", "s4"]);
  assert.deepEqual(m.groups.map((g) => [g.label, g.cards.map((c) => c.id)]), [
    ["Spells and attacks", ["sp1"]], ["Creatures", ["cr1", "cr2"]], ["The map", ["m1"]], ["The GM's table tools", ["t1"]],
  ]);
  assert.equal(m.total, 9);
  assert.deepEqual(m.start[0], { id: "s1", title: "T s1", icon: "fa-solid fa-star", minutes: 3, watched: false, soon: false });
});

test("hubModel counts watched and picks the first unwatched written chapter as next", () => {
  const m = hubModel(sample, { watched: ["s1", "nope"] });
  assert.equal(m.watched, 1, "an id that is no chapter is not counted");
  assert.equal(m.next, "s2");
  assert.equal(m.start[0].watched, true);
  assert.equal(hubModel(sample, { watched: ["s1", "s2"] }).next, "sp1");
  assert.equal(hubModel(sample, { watched: ["s1", "s2", "sp1"] }).next, null);
});

test("chapters without steps are soon and are skipped by next", () => {
  const m = hubModel(sample, { watched: ["s1", "s2"] });
  assert.deepEqual(m.start.map((c) => c.soon), [false, false, true, true]);
  assert.equal(m.next, "sp1", "s3 and s4 come first but are not written");
  assert.equal(hubModel(CHAPTERS, { watched: [] }).next, "what-animater-is", "Start here comes first once written");
  assert.equal(hubModel(CHAPTERS, { watched: ["what-animater-is"] }).next, "setup", "Start here in order");
  assert.equal(hubModel(CHAPTERS, { watched: ["what-animater-is", "setup"] }).next, "immersion", "Start here in order");
  assert.equal(hubModel(CHAPTERS, { watched: ["what-animater-is", "setup", "immersion"] }).next, "find-settings", "Start here in order");
  assert.equal(hubModel(CHAPTERS, { watched: ["what-animater-is", "setup", "immersion", "find-settings"] }).next, "catalogs", "then the written chapters in order");
  assert.equal(hubModel(CHAPTERS, { watched: ["what-animater-is", "setup", "immersion", "find-settings", "catalogs"] }).next, "recipe-studio", "then the written chapters in order");
  assert.equal(hubModel(CHAPTERS, { watched: ["what-animater-is", "setup", "immersion", "find-settings", "catalogs", "recipe-studio"] }).next, "assets", "then the written chapters in order");
  assert.equal(hubModel(CHAPTERS, { watched: ["what-animater-is", "setup", "immersion", "find-settings", "catalogs", "recipe-studio", "assets"] }).next, "tokenshade", "then the written chapters in order");
  assert.equal(hubModel(CHAPTERS, { watched: ["what-animater-is", "setup", "immersion", "find-settings", "catalogs", "recipe-studio", "assets", "tokenshade"] }).next, "finishers", "then the written chapters in order");
  assert.equal(hubModel(CHAPTERS, { watched: ["what-animater-is", "setup", "immersion", "find-settings", "catalogs", "recipe-studio", "assets", "tokenshade", "finishers"] }).next, "flash-screens", "then the written chapters in order");
  assert.equal(hubModel(CHAPTERS, { watched: ["what-animater-is", "setup", "immersion", "find-settings", "catalogs", "recipe-studio", "assets", "tokenshade", "finishers", "flash-screens"] }).next, "cutscenes", "then the written chapters in order");
  assert.equal(hubModel(CHAPTERS, { watched: ["what-animater-is", "setup", "immersion", "find-settings", "catalogs", "recipe-studio", "assets", "tokenshade", "finishers", "flash-screens", "cutscenes"] }).next, "players-animations", "then the written chapters in order");
  assert.equal(hubModel(CHAPTERS, { watched: ["what-animater-is", "setup", "immersion", "find-settings", "catalogs", "recipe-studio", "assets", "tokenshade", "finishers", "flash-screens", "cutscenes", "players-animations"] }).next, "combat-drama", "then the written chapters in order");
  assert.equal(hubModel(CHAPTERS, { watched: ["what-animater-is", "setup", "immersion", "find-settings", "catalogs", "recipe-studio", "assets", "tokenshade", "finishers", "flash-screens", "cutscenes", "players-animations", "combat-drama"] }).next, "boss-entrance", "then the written chapters in order");
  assert.equal(hubModel(CHAPTERS, { watched: ["what-animater-is", "setup", "immersion", "find-settings", "catalogs", "recipe-studio", "assets", "tokenshade", "finishers", "flash-screens", "cutscenes", "players-animations", "combat-drama", "boss-entrance"] }).next, "blood", "then the written chapters in order");
  assert.equal(hubModel(CHAPTERS, { watched: ["what-animater-is", "setup", "immersion", "find-settings", "catalogs", "recipe-studio", "assets", "tokenshade", "finishers", "flash-screens", "cutscenes", "players-animations", "combat-drama", "boss-entrance", "blood"] }).next, "movement-life", "then the written chapters in order");
  assert.equal(hubModel(CHAPTERS, { watched: ["what-animater-is", "setup", "immersion", "find-settings", "catalogs", "recipe-studio", "assets", "tokenshade", "finishers", "flash-screens", "cutscenes", "players-animations", "combat-drama", "boss-entrance", "blood", "movement-life"] }).next, "sound", "then the written chapters in order");
  assert.equal(hubModel(CHAPTERS, { watched: ["what-animater-is", "setup", "immersion", "find-settings", "catalogs", "recipe-studio", "assets", "tokenshade", "finishers", "flash-screens", "cutscenes", "players-animations", "combat-drama", "boss-entrance", "blood", "movement-life", "sound"] }).next, "carriers", "then the written chapters in order");
  assert.equal(hubModel(CHAPTERS, { watched: ["what-animater-is", "setup", "immersion", "find-settings", "catalogs", "recipe-studio", "assets", "tokenshade", "finishers", "flash-screens", "cutscenes", "players-animations", "combat-drama", "boss-entrance", "blood", "movement-life", "sound", "carriers"] }).next, "scene-setup", "then the written chapters in order");
  assert.equal(hubModel(CHAPTERS, { watched: ["what-animater-is", "setup", "immersion", "find-settings", "catalogs", "recipe-studio", "assets", "tokenshade", "finishers", "flash-screens", "cutscenes", "players-animations", "combat-drama", "boss-entrance", "blood", "movement-life", "sound", "carriers", "scene-setup"] }).next, "sun-shadows", "then the written chapters in order");
  assert.equal(hubModel(CHAPTERS, { watched: ["what-animater-is", "setup", "immersion", "find-settings", "catalogs", "recipe-studio", "assets", "tokenshade", "finishers", "flash-screens", "cutscenes", "players-animations", "combat-drama", "boss-entrance", "blood", "movement-life", "sound", "carriers", "scene-setup", "sun-shadows"] }).next, "fire-lamplight", "then the written chapters in order");
  assert.equal(hubModel(CHAPTERS, { watched: ["what-animater-is", "setup", "immersion", "find-settings", "catalogs", "recipe-studio", "assets", "tokenshade", "finishers", "flash-screens", "cutscenes", "players-animations", "combat-drama", "boss-entrance", "blood", "movement-life", "sound", "carriers", "scene-setup", "sun-shadows", "fire-lamplight"] }).next, "weather", "the unwritten ones are skipped");
  assert.equal(hubModel(CHAPTERS, { watched: ["what-animater-is", "setup", "immersion", "find-settings", "catalogs", "recipe-studio", "assets", "tokenshade", "finishers", "flash-screens", "cutscenes", "players-animations", "combat-drama", "boss-entrance", "blood", "movement-life", "sound", "carriers", "scene-setup", "sun-shadows", "fire-lamplight", "weather"] }).next, "water", "then the written chapters in order");
  assert.equal(hubModel(CHAPTERS, { watched: ["what-animater-is", "setup", "immersion", "find-settings", "catalogs", "recipe-studio", "assets", "tokenshade", "finishers", "flash-screens", "cutscenes", "players-animations", "combat-drama", "boss-entrance", "blood", "movement-life", "sound", "carriers", "scene-setup", "sun-shadows", "fire-lamplight", "weather", "water"] }).next, "region-panel", "then the written chapters in order");
  assert.equal(hubModel(CHAPTERS, { watched: ["what-animater-is", "setup", "immersion", "find-settings", "catalogs", "recipe-studio", "assets", "tokenshade", "finishers", "flash-screens", "cutscenes", "players-animations", "combat-drama", "boss-entrance", "blood", "movement-life", "sound", "carriers", "scene-setup", "sun-shadows", "fire-lamplight", "weather", "water", "region-panel"] }).next, "floor-regions", "then the written chapters in order");
  assert.equal(hubModel(CHAPTERS, { watched: ["what-animater-is", "setup", "immersion", "find-settings", "catalogs", "recipe-studio", "assets", "tokenshade", "finishers", "flash-screens", "cutscenes", "players-animations", "combat-drama", "boss-entrance", "blood", "movement-life", "sound", "carriers", "scene-setup", "sun-shadows", "fire-lamplight", "weather", "water", "region-panel", "floor-regions"] }).next, "caves", "then the written chapters in order");
  assert.equal(hubModel(CHAPTERS, { watched: ["what-animater-is", "setup", "immersion", "find-settings", "catalogs", "recipe-studio", "assets", "tokenshade", "finishers", "flash-screens", "cutscenes", "players-animations", "combat-drama", "boss-entrance", "blood", "movement-life", "sound", "carriers", "scene-setup", "sun-shadows", "fire-lamplight", "weather", "water", "region-panel", "floor-regions", "caves"] }).next, "map-painting", "then the written chapters in order");
  assert.equal(hubModel(CHAPTERS, { watched: ["what-animater-is", "setup", "immersion", "find-settings", "catalogs", "recipe-studio", "assets", "tokenshade", "finishers", "flash-screens", "cutscenes", "players-animations", "combat-drama", "boss-entrance", "blood", "movement-life", "sound", "carriers", "scene-setup", "sun-shadows", "fire-lamplight", "weather", "water", "region-panel", "floor-regions", "caves", "map-painting"] }).next, "build-map", "then the written chapters in order");
  assert.equal(hubModel(CHAPTERS, { watched: ["what-animater-is", "setup", "immersion", "find-settings", "catalogs", "recipe-studio", "assets", "tokenshade", "finishers", "flash-screens", "cutscenes", "players-animations", "combat-drama", "boss-entrance", "blood", "movement-life", "sound", "carriers", "scene-setup", "sun-shadows", "fire-lamplight", "weather", "water", "region-panel", "floor-regions", "caves", "map-painting", "build-map"] }).next, "decorations", "then the written chapters in order");
  assert.equal(hubModel(CHAPTERS, { watched: ["what-animater-is", "setup", "immersion", "find-settings", "catalogs", "recipe-studio", "assets", "tokenshade", "finishers", "flash-screens", "cutscenes", "players-animations", "combat-drama", "boss-entrance", "blood", "movement-life", "sound", "carriers", "scene-setup", "sun-shadows", "fire-lamplight", "weather", "water", "region-panel", "floor-regions", "caves", "map-painting", "build-map", "decorations"] }).next, "breakables", "then the written chapters in order");
  assert.equal(hubModel(CHAPTERS, { watched: ["what-animater-is", "setup", "immersion", "find-settings", "catalogs", "recipe-studio", "assets", "tokenshade", "finishers", "flash-screens", "cutscenes", "players-animations", "combat-drama", "boss-entrance", "blood", "movement-life", "sound", "carriers", "scene-setup", "sun-shadows", "fire-lamplight", "weather", "water", "region-panel", "floor-regions", "caves", "map-painting", "build-map", "decorations", "breakables"] }).next, "fire-smoke-ice", "then the written chapters in order");
  assert.equal(hubModel(CHAPTERS, { watched: ["what-animater-is", "setup", "immersion", "find-settings", "catalogs", "recipe-studio", "assets", "tokenshade", "finishers", "flash-screens", "cutscenes", "players-animations", "combat-drama", "boss-entrance", "blood", "movement-life", "sound", "carriers", "scene-setup", "sun-shadows", "fire-lamplight", "weather", "water", "region-panel", "floor-regions", "caves", "map-painting", "build-map", "decorations", "breakables", "fire-smoke-ice"] }).next, "traps", "then the written chapters in order");
  assert.equal(hubModel(CHAPTERS, { watched: ["what-animater-is", "setup", "immersion", "find-settings", "catalogs", "recipe-studio", "assets", "tokenshade", "finishers", "flash-screens", "cutscenes", "players-animations", "combat-drama", "boss-entrance", "blood", "movement-life", "sound", "carriers", "scene-setup", "sun-shadows", "fire-lamplight", "weather", "water", "region-panel", "floor-regions", "caves", "map-painting", "build-map", "decorations", "breakables", "fire-smoke-ice", "traps"] }).next, "ground-marks", "then the written chapters in order");
  assert.equal(hubModel(CHAPTERS, { watched: ["what-animater-is", "setup", "immersion", "find-settings", "catalogs", "recipe-studio", "assets", "tokenshade", "finishers", "flash-screens", "cutscenes", "players-animations", "combat-drama", "boss-entrance", "blood", "movement-life", "sound", "carriers", "scene-setup", "sun-shadows", "fire-lamplight", "weather", "water", "region-panel", "floor-regions", "caves", "map-painting", "build-map", "decorations", "breakables", "fire-smoke-ice", "traps", "ground-marks"] }).next, "animals", "then the written chapters in order");
  assert.equal(hubModel(CHAPTERS, { watched: ["what-animater-is", "setup", "immersion", "find-settings", "catalogs", "recipe-studio", "assets", "tokenshade", "finishers", "flash-screens", "cutscenes", "players-animations", "combat-drama", "boss-entrance", "blood", "movement-life", "sound", "carriers", "scene-setup", "sun-shadows", "fire-lamplight", "weather", "water", "region-panel", "floor-regions", "caves", "map-painting", "build-map", "decorations", "breakables", "fire-smoke-ice", "traps", "ground-marks", "animals"] }).next, "moments", "then the written chapters in order");
  assert.equal(hubModel(CHAPTERS, { watched: ["what-animater-is", "setup", "immersion", "find-settings", "catalogs", "recipe-studio", "assets", "tokenshade", "finishers", "flash-screens", "cutscenes", "players-animations", "combat-drama", "boss-entrance", "blood", "movement-life", "sound", "carriers", "scene-setup", "sun-shadows", "fire-lamplight", "weather", "water", "region-panel", "floor-regions", "caves", "map-painting", "build-map", "decorations", "breakables", "fire-smoke-ice", "traps", "ground-marks", "animals", "moments"] }).next, "energy-blast", "then the written chapters in order");
  assert.equal(hubModel(CHAPTERS, { watched: ["what-animater-is", "setup", "immersion", "find-settings", "catalogs", "recipe-studio", "assets", "tokenshade", "finishers", "flash-screens", "cutscenes", "players-animations", "combat-drama", "boss-entrance", "blood", "movement-life", "sound", "carriers", "scene-setup", "sun-shadows", "fire-lamplight", "weather", "water", "region-panel", "floor-regions", "caves", "map-painting", "build-map", "decorations", "breakables", "fire-smoke-ice", "traps", "ground-marks", "animals", "moments", "energy-blast"] }).next, "interface", "then the written chapters in order");
  assert.equal(hubModel(CHAPTERS, { watched: ["what-animater-is", "setup", "immersion", "find-settings", "catalogs", "recipe-studio", "assets", "tokenshade", "finishers", "flash-screens", "cutscenes", "players-animations", "combat-drama", "boss-entrance", "blood", "movement-life", "sound", "carriers", "scene-setup", "sun-shadows", "fire-lamplight", "weather", "water", "region-panel", "floor-regions", "caves", "map-painting", "build-map", "decorations", "breakables", "fire-smoke-ice", "traps", "ground-marks", "animals", "moments", "energy-blast", "interface"] }).next, "other-modules", "then the written chapters in order");
  assert.equal(hubModel(CHAPTERS, { watched: ["what-animater-is", "setup", "immersion", "find-settings", "catalogs", "recipe-studio", "assets", "tokenshade", "finishers", "flash-screens", "cutscenes", "players-animations", "combat-drama", "boss-entrance", "blood", "movement-life", "sound", "carriers", "scene-setup", "sun-shadows", "fire-lamplight", "weather", "water", "region-panel", "floor-regions", "caves", "map-painting", "build-map", "decorations", "breakables", "fire-smoke-ice", "traps", "ground-marks", "animals", "moments", "energy-blast", "interface", "other-modules"] }).next, null);
  assert.equal(hubModel(CHAPTERS, {}).total, 38);
});

test("renderHub shows the fixed copy and a data-chapter attribute per card", () => {
  const html = renderHub(hubModel(sample, { watched: ["s1"] }), { autoOpen: true });
  for (const text of ["Everything Animater does, one short tour at a time", "Start here", "Spells and attacks", "Creatures", "The map", "The GM&#39;s table tools",
    "1 / 9 watched", "Play next: T s2", "Show this when I log in until I&#39;ve seen Start here", "Reopen any time: Animater settings"]) assert.ok(html.includes(text), text);
  for (const c of sample) assert.match(html, new RegExp(`data-chapter="${c.id}"`));
  assert.match(html, /data-chapter="s3"[^>]*disabled/, "an unwritten chapter cannot be clicked");
  assert.doesNotMatch(html, /data-chapter="s2"[^>]*disabled/);
  assert.equal((html.match(/Coming soon/g) ?? []).length, 6);
  assert.match(html, /is-watched[^>]*data-chapter="s1"|data-chapter="s1"[^>]*is-watched/);
  assert.match(html, /data-chapter="s1"[^>]*><i class="fa-solid fa-check an-welcome-tick"/, "a watched card shows a Font Awesome tick");
  assert.equal((html.match(/an-welcome-tick/g) ?? []).length, 1, "only watched cards");
  assert.match(html, /data-welcome-auto[^>]* checked/);
  assert.doesNotMatch(renderHub(hubModel(sample, {}), { autoOpen: false }), /data-welcome-auto[^>]* checked/);
});

test("with nothing left to play, the button says so and is off", () => {
  const html = renderHub(hubModel(sample, { watched: ["s1", "s2", "sp1"] }));
  assert.match(html, /data-welcome-next[^>]*disabled/);
  assert.doesNotMatch(html, /Play next:/);
});

test("the ready hook opens the hub only for a GM with autoOpen and Start here unwatched", () => {
  const gm = { isGM: true }, player = { isGM: false };
  const none = { watched: [], autoOpen: true };
  assert.equal(shouldAutoOpen(gm, none, sample), true);
  assert.equal(shouldAutoOpen(player, none, sample), false);
  assert.equal(shouldAutoOpen(null, none, sample), false);
  assert.equal(shouldAutoOpen(gm, { watched: [], autoOpen: false }, sample), false);
  assert.equal(shouldAutoOpen(gm, { watched: ["s1"], autoOpen: true }, sample), true, "one written chapter still to watch");
  assert.equal(shouldAutoOpen(gm, { watched: ["s1", "s2"], autoOpen: true }, sample), false, "the unwritten ones do not count");
  const allSoon = sample.map((c) => ({ ...c, steps: undefined }));
  assert.equal(shouldAutoOpen(gm, none, allSoon), false, "no written Start here chapter: nothing to offer");
  assert.equal(shouldAutoOpen(gm, none, CHAPTERS), true, "a written Start here chapter is offered");
  assert.equal(shouldAutoOpen(gm, undefined, sample), true, "no stored progress is a fresh GM");
});

test("the hub opens until all of Start here is watched", () => {
  const gm = { isGM: true };
  const START = CHAPTERS.filter((c) => c.group === "start");
  assert.equal(START.length, 4);
  for (const c of START) assert.ok(c.steps?.length > 0, `${c.id} is written`);
  assert.equal(shouldAutoOpen(gm, { watched: START.slice(0, 3).map((c) => c.id), autoOpen: true }, CHAPTERS), true, "one still to watch");
  assert.equal(shouldAutoOpen(gm, { watched: START.map((c) => c.id), autoOpen: true }, CHAPTERS), false, "all four watched");
  assert.equal(shouldAutoOpen(gm, { watched: [], autoOpen: false }, CHAPTERS), false, "turned off");
});

test("normalizeProgress tolerates a missing or damaged setting", () => {
  assert.deepEqual(normalizeProgress(undefined), { watched: [], autoOpen: true });
  assert.deepEqual(normalizeProgress({ watched: "x", autoOpen: false }), { watched: [], autoOpen: false });
  assert.deepEqual(normalizeProgress({ watched: ["a", 3, "a"] }), { watched: ["a"], autoOpen: true });
});

function fakeGame(initial) {
  const store = { value: initial }, writes = [];
  globalThis.game = { settings: { get: () => store.value, set: async (ns, key, value) => { writes.push([ns, key, value]); store.value = value; return value; } } };
  return { store, writes };
}
test.afterEach(() => { endTour(); delete globalThis.game; });

test("markWatched writes tourProgress once per chapter and keeps autoOpen", async () => {
  const { store, writes } = fakeGame({ watched: ["a"], autoOpen: false });
  await markWatched("b");
  await markWatched("b");
  assert.deepEqual(store.value, { watched: ["a", "b"], autoOpen: false });
  assert.deepEqual(writes.map((w) => w.slice(0, 2)), [["animater", "tourProgress"]]);
});

test("setAutoOpen writes tourProgress.autoOpen the same way", async () => {
  const { store } = fakeGame({ watched: ["a"], autoOpen: true });
  await setAutoOpen(false);
  assert.deepEqual(store.value, { watched: ["a"], autoOpen: false });
});

test("markWatched during a tour waits for the tour to end, then writes, so progress is never lost", async () => {
  const { store, writes } = fakeGame({ watched: [], autoOpen: true });
  beginTour("u1");
  const done = markWatched("a");
  await Promise.resolve();
  assert.equal(writes.length, 0, "nothing is written while the tour's settings layer would swallow it");
  endTour();
  await done;
  assert.deepEqual(store.value, { watched: ["a"], autoOpen: true });
  assert.equal(writes.length, 1);
  beginTour("u1"); endTour();
  assert.equal(writes.length, 1, "the deferral was one-shot");
});

test("two deferred marks both land", async () => {
  const { store } = fakeGame({ watched: [], autoOpen: true });
  beginTour("u1");
  const a = markWatched("a"), b = markWatched("b");
  endTour();
  await Promise.all([a, b]);
  assert.deepEqual(store.value.watched.sort(), ["a", "b"]);
});

test("the hub is reachable from the settings footer, the Setup page and the ready hook", async () => {
  const { readFileSync } = await import("node:fs");
  const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
  assert.match(read("scripts/ui/settings-window.mjs"), /data-action="tours"><i class="fa-solid fa-graduation-cap"><\/i> Tours<\/button>/);
  const workspace = read("scripts/ui/workspace.mjs");
  assert.match(workspace, /data-action="open-tours"/);
  assert.match(workspace, /action === "open-tours"\) \{ openWelcomeTour\(\)/);
  const main = read("scripts/main.mjs");
  assert.match(main, /registerSetting\('tourProgress',\{scope:'user',config:false,type:Object,default:\{watched:\[\],autoOpen:true\}\}\)/);
  assert.match(main, /Hooks\.once\("ready", \(\) => \{\s+try \{ if \(shouldAutoOpen\(game\.user, game\.settings\.get\(ID, "tourProgress"\), CHAPTERS\)\) openWelcomeTour\(\); \}\s+catch/);
});

test("a card click closes the hub, plays the chapter, and reopens the hub when it ends", async () => {
  const log = [];
  let end;
  const ended = new Promise((r) => { end = r; });
  const run = playFromHub("x", {
    load: async () => ({ playChapter: async (id) => { log.push(`play ${id}`); await ended; log.push("ended"); } }),
    close: () => log.push("close"), reopen: () => log.push("reopen"), warn: () => assert.fail("no warning"),
  });
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(log, ["close", "play x"], "closed before the tour, not reopened while it runs");
  end();
  assert.equal(await run, true);
  assert.deepEqual(log, ["close", "play x", "ended", "reopen"]);
});

test("a second card click while a chapter is starting or playing is ignored", async () => {
  const log = [];
  let end;
  const ended = new Promise((r) => { end = r; });
  const opts = {
    load: async () => ({ playChapter: async (id) => { log.push(`play ${id}`); await ended; } }),
    close: () => log.push("close"), reopen: () => log.push("reopen"), warn: () => assert.fail("no warning"),
  };
  const first = playFromHub("x", opts);
  assert.equal(await playFromHub("y", opts), false, "a double click before the hub fades");
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(await playFromHub("y", opts), false, "Play next while the chapter plays");
  end();
  assert.equal(await first, true);
  assert.deepEqual(log, ["close", "play x", "reopen"]);
  const again = playFromHub("z", { ...opts, load: async () => ({ playChapter: async (id) => { log.push(`play ${id}`); } }) });
  assert.equal(await again, true, "free again once it ended");
});

test("a chapter player that cannot load warns and leaves the hub open", async () => {
  const log = [], warned = [];
  const ok = await playFromHub("x", { load: async () => { throw new Error("nope"); }, close: () => log.push("close"), reopen: () => log.push("reopen"), warn: (m) => warned.push(m) });
  assert.equal(ok, false);
  assert.deepEqual(log, []);
  assert.equal(warned.length, 1);
});

test("a chapter that throws warns and brings the hub back", async () => {
  const log = [], warned = [];
  const ok = await playFromHub("x", { load: async () => ({ playChapter: () => { throw new Error("boom"); } }), close: () => log.push("close"), reopen: () => log.push("reopen"), warn: (m) => warned.push(m) });
  assert.equal(ok, false);
  assert.deepEqual(log, ["close", "reopen"]);
  assert.equal(warned.length, 1);
});

test("the tour is the GM's: no Tours button, no Setup card and no hub for a player", async () => {
  const { settingsWindowHTML } = await import("../../scripts/ui/settings-window.mjs");
  const model = (isGM) => ({ isGM, tabs: [{ id: "one", label: "One", icon: "", rows: [] }] });
  assert.match(settingsWindowHTML(model(true)), /data-action="tours"/);
  assert.doesNotMatch(settingsWindowHTML(model(false)), /data-action="tours"/);

  const { Workspace } = await import("../../scripts/ui/workspace.mjs");
  const env = { systemId: "pf2e", ready: true, dependencies: [], conflicts: [] };
  const page = (isGM) => Object.assign(Object.create(Workspace.prototype), { host: { environment: () => env, recipes: () => [], catalogsOn: () => ({ on: 0, total: 7 }), acceptsEvents: () => false, enabled: () => false, isGM: () => isGM } }).setupHTML(env);
  assert.match(page(true), /data-action="open-tours"/);
  assert.doesNotMatch(page(false), /data-action="open-tours"/);

  let made = 0;
  const saved = { foundry: globalThis.foundry, game: globalThis.game };
  globalThis.foundry = { applications: { api: { ApplicationV2: class { constructor() { made++; } render() {} } } } };
  globalThis.game = { user: { isGM: false } };
  try {
    openWelcomeTour();
    assert.equal(made, 0, "a player gets no hub");
  } finally { Object.assign(globalThis, saved); }
});
