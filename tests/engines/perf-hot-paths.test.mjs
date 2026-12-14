// Perf audit 2026-12-14: Animater's own keepsake writes don't rebuild the map, the wall shadows wait for the sun to move
// enough to see, an actor's change re-checks only its own tokens, and stone or stillness stops asking for frames.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { quietSave, keptOnlySave, KEPT_NOTE } from "../../scripts/engines/props/quiet-writes.mjs";
import { shadowSunKey } from "../../scripts/engines/motion/shadow-sun-key.mjs";
import { tokensOfChange } from "../../scripts/engines/playback/persistent-states.mjs";
import { ConditionBody } from "../../scripts/engines/motion/condition-body.mjs";

const scene = (changes, options) => quietSave({ documentName: "Scene" }, changes, options);

test("the kept blood, burrow holes and tracks, saved under their note, are quiet", () => {
  assert.equal(scene({ flags: { animater: { bloodKept: [[1, 2]] } } }, { render: false, ...KEPT_NOTE }), true);
  assert.equal(scene({ _id: "s", flags: { animater: { burrowHoles: [] } } }, KEPT_NOTE), true);
  assert.equal(scene({ "flags.animater.tracks": [] }, KEPT_NOTE), true);
  assert.equal(keptOnlySave({ flags: { animater: { "-=bloodKept": null } } }, KEPT_NOTE), true);
  assert.equal(scene({ flags: { animater: { bloodKept: [] } } }, {}), false, "no note: a GM's own edit");
  assert.equal(scene({ flags: { animater: { bloodKept: [], noShadows: true } } }, KEPT_NOTE), false, "something riding along");
  assert.equal(scene({ flags: { animater: { tracks: [] } }, width: 2000 }, KEPT_NOTE), false);
  assert.equal(scene({}, KEPT_NOTE), false);
});

test("every scene-wide shadow, sun and height rebuild lets quiet writes pass", () => {
  const main = readFileSync(new URL("../../scripts/main.mjs", import.meta.url), "utf8");
  assert.match(main, /Hooks\.on\("updateScene", \(scene, change, options\) => \{ if \(scene\?\.id === canvas\?\.scene\?\.id && !quietSave\(scene, change, options\)\) wallShadowsSoon\(\); \}\);/);
  assert.match(main, /if \(scene\?\.id !== canvas\?\.scene\?\.id \|\| quietSave\(scene, change, options\)\) return;\r?\n  if \(options\?\.animaterGround\)/);
  assert.match(main, /quietSave\(scene, change, options\)\) return; heightShadowsSoon\(\);/);
  for (const what of ["BLOOD_KEPT]: list } } }, { render: false, ...KEPT_NOTE }", "BURROW_HOLES]: list } } }, { render: false, ...KEPT_NOTE }", "{ ...KEPT_NOTE }); }"])
    assert.ok(main.includes(what), what);
});

test("the wall shadows' sun key holds through a clock tick and moves with the sun", () => {
  const sun = { angle: 135.1, height: 42.2, strength: 0.81, moon: false };
  const key = shadowSunKey(sun, 0.2);
  assert.equal(shadowSunKey({ ...sun, angle: 135.2 }, 0.2), key, "a tenth of a degree");
  assert.equal(shadowSunKey({ ...sun, strength: 0.812 }, 0.201), key);
  assert.notEqual(shadowSunKey({ ...sun, angle: 136 }, 0.2), key);
  assert.notEqual(shadowSunKey({ ...sun, strength: 0.7 }, 0.2), key);
  assert.notEqual(shadowSunKey(sun, 0.5), key, "darker");
  assert.notEqual(shadowSunKey({ ...sun, moon: true }, 0.2), key);
  assert.notEqual(shadowSunKey(null, 0.2), key);
});

test("an actor's change re-checks its own tokens; a controlled one re-checks the scene", () => {
  const tokens = [{ document: { id: "t1" } }, { document: { id: "t2" } }];
  const actor = { documentName: "Actor", getActiveTokens: () => tokens };
  assert.deepEqual(tokensOfChange(actor), ["t1", "t2"]);
  assert.deepEqual(tokensOfChange({ documentName: "Item", parent: actor, actor }), ["t1", "t2"]);
  const item = { documentName: "Item", parent: actor, actor };
  assert.deepEqual(tokensOfChange({ documentName: "ActiveEffect", parent: item }), ["t1", "t2"], "an effect on an item");
  assert.deepEqual(tokensOfChange({ documentName: "Actor", getActiveTokens: () => [] }), [], "none on the canvas");
  assert.equal(tokensOfChange({ documentName: "Actor", getActiveTokens: () => [{ controlled: true, document: { id: "t3" } }] }), null);
  assert.equal(tokensOfChange({ documentName: "Item", parent: null }), null, "a world item: the scene, as before");
});

test("stone or stillness holds the pose without asking for a frame every frame", () => {
  let time = 0, queued = null;
  const body = new ConditionBody({ now: () => time, frame: (cb) => ((queued = cb), 1), cancel: () => (queued = null), tokenFx: () => null });
  const tokenOf = () => ({ w: 100, mesh: { position: { x: 500, y: 300 }, rotation: 0, scale: { x: 1, y: 1 }, tint: 0xffffff } });
  const step = () => { time += 16; const cb = queued; queued = null; cb?.(); };

  body.add("p", tokenOf(), "still");
  step();
  assert.equal(queued, null, "nothing to animate");

  body.add("s", tokenOf(), "sway");
  step();
  assert.equal(typeof queued, "function", "a swaying body keeps its frames");
  body.remove("s");
  step();
  assert.equal(queued, null);
});

test("a GM loads every catalog at once; a player loads states now, the rest when idle, NPC actions on demand", async () => {
  const { catalogPlan, catalogNamesFor } = await import("../../scripts/catalogs/shared/catalog-pacing.mjs");
  const names = ["spells", "feats", "weapons", "states", "npcActions"];
  assert.deepEqual(catalogPlan(names, { gm: true }), { now: names, idle: [], onDemand: [] });
  assert.deepEqual(catalogPlan(names, { gm: false }), { now: ["states"], idle: ["spells", "feats", "weapons"], onDemand: ["npcActions"] });
  assert.deepEqual(catalogPlan(["entries", "npcActions"], { gm: false }).now, ["entries"], "D&D and SF2e keep their one file");
  assert.deepEqual(catalogNamesFor(names, { type: "character" }), ["spells", "feats", "weapons", "states"]);
  assert.deepEqual(catalogNamesFor(names, { type: "familiar" }), names, "a player rolling for a familiar needs the NPC actions");
});

test("the Draw Steel and Daggerheart catalogs build their entries on first use, not on import", async () => {
  const ds = await import("../../scripts/catalogs/draw-steel/draw-steel-catalog.mjs");
  const dh = await import("../../scripts/catalogs/daggerheart/daggerheart-catalog.mjs");
  const states = await import("../../scripts/catalogs/draw-steel/draw-steel-states.mjs");
  assert.deepEqual(ds.normalizeDsCatalogState().selected, [], "a default state needs no entries");
  assert.ok(ds.dsEntries().length > 0);
  assert.ok(dh.dhEntries("condition").length > 0);
  const first = ds.dsEntries("condition").find((e) => e.state?.lasting);
  assert.equal(states.findDsState({ type: "condition", statusId: first.statusId })?.id, first.id);
  assert.deepEqual(ds.normalizeDsCatalogState({ selected: [first.id, "nope"] }).selected, [first.id]);
});

test("a big media catalog resolves stage assets through one cached index, as the plain search would", async () => {
  const { installedAssets } = await import("../../scripts/core/model.mjs");
  const catalog = [];
  for (let i = 0; i < 200; i++) catalog.push({ key: `jb2a.thing_${String(i).padStart(3, "0")}.red` });
  catalog.push({ key: "jb2a.fire_bolt.orange" }, { key: "jb2a.fire_bolt.blue" });
  const stage = { kind: "effect", assets: ["jb2a.missing", "jb2a.fire_bolt", "jb2a.thing_007.red"] };
  const plain = (s, list) => s.assets.map((key) => (list.some((e) => e.key === key) ? key : list.find((e) => e.key.startsWith(`${key}.`))?.key)).filter(Boolean);
  assert.deepEqual(installedAssets(stage, catalog), plain(stage, catalog));
  assert.deepEqual(installedAssets(stage, catalog), ["jb2a.fire_bolt.orange", "jb2a.thing_007.red"], "the first in catalog order");
  catalog.unshift({ key: "jb2a.fire_bolt.green" });
  assert.deepEqual(installedAssets(stage, catalog, 1), ["jb2a.fire_bolt.green"], "a grown catalog is indexed again");
});

test("the media catalog keeps localeCompare's order", () => {
  const keys = ["jb2a.B", "jb2a.a", "jb2a.ä", "jb2a._x", "jb2a.10", "jb2a.9", "jb2a.a-b", "jb2a.ab"];
  const collator = new Intl.Collator();
  assert.deepEqual([...keys].sort((a, b) => collator.compare(a, b)), [...keys].sort((a, b) => a.localeCompare(b)));
});
