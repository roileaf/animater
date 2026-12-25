// Perf leftovers in main.mjs (and the still ground shadow's rest in movement-feel.mjs): wasted work removed, the
// behaviour kept. Each helper pulled out of main.mjs is run as it is written there; the wiring is read from the source.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createMovementFeel } from "../../scripts/engines/motion/movement-feel.mjs";

const main = readFileSync(new URL("../../scripts/main.mjs", import.meta.url), "utf8").replace(/\r\n/g, "\n");

// The source of one top-level declaration, from `start` to the first line that is exactly `end` after it.
const block = (start, end = "};") => {
  const at = main.indexOf(start);
  assert.ok(at >= 0, `${start} is in main.mjs`);
  const close = main.indexOf(`\n${end}\n`, at);
  assert.ok(close > at, `${start} ends`);
  return main.slice(at, close + end.length + 1);
};
const line = (start) => {
  const at = main.indexOf(start);
  assert.ok(at >= 0, `${start} is in main.mjs`);
  return main.slice(at, main.indexOf("\n", at));
};
// The body of a hook handler (or any code) from `start` up to the next line starting with `stop`.
const upTo = (start, stop) => {
  const at = main.indexOf(start);
  assert.ok(at >= 0, `${start} is in main.mjs`);
  const end = main.indexOf(stop, at + start.length);
  return main.slice(at, end < 0 ? undefined : end);
};

// ── 1. Interface bleed ───────────────────────────────────────────────────────────────────────────────────────────
test("1: another creature's update does not repaint the interface bleed (unless its ownership moved)", () => {
  const hook = upTo('Hooks.on("updateActor", (actor, changes) => {\n  if (!bleedAllowed()) return;', "\n});");
  assert.match(hook, /if \(!mine \|\| mine\.actor\?\.uuid !== actor\?\.uuid\) \{ if \(changes\?\.ownership !== undefined\) bleedPaint\(\); return; \}/);
  assert.doesNotMatch(hook, /mine\.actor\?\.uuid !== actor\?\.uuid\) \{ bleedPaint\(\); return; \}/);
});

// ── 2. Lens refresh and lensHp ──────────────────────────────────────────────────────────────────────────────────
test("2: the lens refreshes only for the player's own creature, and lensHp keeps only creatures on this scene", () => {
  const hook = upTo('Hooks.on("updateActor", (actor, changes, options) => {\n    const before = (actor?.uuid && lensHp.get(actor.uuid))', "\n  });");
  assert.match(hook, /if \(lensHpWanted\(actor\)\) lensKeep\(actor\);/);
  assert.match(hook, /if \(changes\?\.ownership !== undefined \|\| \(actor\?\.uuid && lensMine\(\)\?\.actor\?\.uuid === actor\.uuid\)\) lensRefresh\(\);/);
  assert.doesNotMatch(hook, /\n    lensRefresh\(\);\n/);
  // Wanted: already kept, or a token on the scene in view.
  const src = line("const lensHpWanted = (actor) =>") + "\n" + main.slice(main.indexOf("const lensHpWanted") + line("const lensHpWanted").length + 1).split("\n")[0];
  const lensHp = new Map();
  const canvas = { scene: { id: "here" } };
  const wanted = new Function("lensHp", "canvas", `${src}\nreturn lensHpWanted;`)(lensHp, canvas);
  const tokenOn = (id) => ({ document: { parent: { id } } });
  assert.equal(wanted({ uuid: "A", getActiveTokens: () => [tokenOn("here")] }), true);
  assert.equal(wanted({ uuid: "B", getActiveTokens: () => [tokenOn("elsewhere")] }), false, "off this map: not kept");
  assert.equal(wanted({ uuid: "C", getActiveTokens: () => [] }), false);
  lensHp.set("C", {});
  assert.equal(wanted({ uuid: "C", getActiveTokens: () => [] }), true, "one already kept is kept up to date");
  assert.equal(wanted(null), false);
  // Refilled (and so pruned) when the canvas is drawn.
  assert.match(main, /const lensFill = \(\) => \{ lensHp\.clear\(\);/);
  assert.match(main, /Hooks\.on\("canvasReady", \(\) => \{ lensFill\(\); \}\);/);
});

// ── 3. Burrow sink on hover and select ──────────────────────────────────────────────────────────────────────────
test("3: a hover or selection refresh does not mark the burrow sink dirty; a move, resize or visibility one does", () => {
  const src = block("const SINK_COSMETIC_FLAGS =").split("\nHooks.on")[0];
  const cosmetic = new Function(`${src}\nreturn sinkCosmeticRefresh;`)();
  assert.equal(cosmetic({ refreshState: true }), true, "hover / select");
  assert.equal(cosmetic({ refreshState: true, refreshBorder: true, refreshNameplate: true, refreshPosition: false }), true);
  assert.equal(cosmetic({ refreshPosition: true }), false);
  assert.equal(cosmetic({ refreshState: true, refreshVisibility: true }), false);
  assert.equal(cosmetic({ refreshSize: true }), false);
  assert.equal(cosmetic({ refreshElevation: true }), false);
  assert.equal(cosmetic({ refreshMesh: true }), false, "anything not known to be cosmetic still marks it");
  assert.equal(cosmetic({}), false, "no flags at all: marked as before");
  assert.equal(cosmetic(undefined), false);
  const hook = upTo('Hooks.on("refreshToken", (token, flags) => {\n  try {\n    if (!burrowSinkOn()', "\n});");
  assert.match(hook, /if \(!sinkCosmeticRefresh\(flags\)\) dirtySink\(token\.document\);/);
});

// ── 4. Damage parsed once per chat message ──────────────────────────────────────────────────────────────────────
test("4: a new chat message's damage is read once for every createChatMessage hook that asks", async () => {
  const src = block("const newMessageDamage = new WeakMap();");
  let parses = 0;
  const damageFromMessage = (m, s) => { parses++; return { type: "fire", s, id: m?.id }; };
  const read = new Function("damageFromMessage", `${src}\nreturn damageOfNewMessage;`)(damageFromMessage);
  const message = { id: "m1" };
  const a = read(message, "pf2e"), b = read(message, "pf2e");
  assert.equal(parses, 1, "parsed once");
  assert.equal(a, b);
  read(message, "dnd5e");
  assert.equal(parses, 2, "another system reads it again");
  await Promise.resolve();
  read(message, "dnd5e");
  assert.equal(parses, 3, "after this message's hooks, an update is read afresh");
  assert.equal(read(null, "pf2e").id, undefined);
  // Both readers use it.
  assert.match(main, /const d = damageOfNewMessage\(message, game\.system\.id\);/);
  assert.match(main, /Hooks\.on\("createChatMessage", \(message\) => remember\(damageOfNewMessage\(message, game\.system\.id\), rollPrivacy\(message\) !== "public"\)\);/);
});

// ── 5. Sustain threads ──────────────────────────────────────────────────────────────────────────────────────────
test("5: each actor's sustained effects are kept between reads and forgotten on its item, effect or actor change", () => {
  const src = upTo("const sustainedItemsByActor = new WeakMap();", "\nfor (const hook");
  const { sustainedItemsOf, forgetSustainedItems } = new Function(`${src}\nreturn { sustainedItemsOf, forgetSustainedItems };`)();
  let walks = 0;
  const effect = { type: "effect", system: { duration: { sustained: true } } }, other = { type: "weapon", system: {} };
  const actor = { documentName: "Actor", get items() { walks++; return [effect, other]; } };
  assert.deepEqual(sustainedItemsOf(actor), [effect]);
  sustainedItemsOf(actor); sustainedItemsOf(actor);
  assert.equal(walks, 1, "the items walked once");
  forgetSustainedItems({ documentName: "Item", parent: actor, actor });
  sustainedItemsOf(actor);
  assert.equal(walks, 2, "an item change reads it again");
  forgetSustainedItems({ documentName: "ActiveEffect", parent: { documentName: "Item", parent: actor, actor } });
  sustainedItemsOf(actor);
  assert.equal(walks, 3, "an effect on an item of it too");
  forgetSustainedItems(actor);
  sustainedItemsOf(actor);
  assert.equal(walks, 4, "and the actor itself");
  forgetSustainedItems({ documentName: "Token", actor });
  sustainedItemsOf(actor);
  assert.equal(walks, 5, "and its token (an unlinked one's delta)");
  forgetSustainedItems(null);
  const listThreads = upTo("const listThreads = () => {", "\n};");
  assert.match(listThreads, /effects: sustainedItemsOf\(t\.actor\)\.map/);
  assert.doesNotMatch(listThreads, /\[\.\.\.t\.actor\.items\]/);
  assert.match(main, /const rereadThreads = \(doc\) => \{ forgetSustainedItems\(doc\); threadListAt = -Infinity; \};/);
});

// ── 6. Weather looks ────────────────────────────────────────────────────────────────────────────────────────────
test("6: drawing many tokens queues one weather-look sync, not one each", () => {
  const src = block("let weatherLooksTimer = null;").split("\nfor (const hook")[0];
  const timers = [];
  let synced = 0;
  const soon = new Function("setTimeout", "syncWeatherLooks", `${src}\nreturn syncWeatherLooksSoon;`)((fn, ms) => { timers.push({ fn, ms }); return timers.length; }, () => { synced++; });
  for (let i = 0; i < 40; i++) soon();
  assert.equal(timers.length, 1);
  assert.equal(timers[0].ms, 50);
  timers[0].fn();
  assert.equal(synced, 1);
  soon();
  assert.equal(timers.length, 2, "once it ran, the next change queues again");
  assert.match(main, /for \(const hook of \["canvasReady", "updateScene", "createToken", "deleteToken", "drawToken"\]\) Hooks\.on\(hook, \(\) => \{ syncWeatherLooksSoon\(\); \}\);/);
});

// ── 7. Gaits ────────────────────────────────────────────────────────────────────────────────────────────────────
test("7: an actor's change forgets only its own gaits, flights, bulk, body and blood", () => {
  const src = block("const feelKeyActor = (key) => {") + "\n" + block("const forgetFeelOf = (actor) => {");
  const feelGaits = new Map();
  const forget = new Function("feelGaits", `${src}\nreturn forgetFeelOf;`)(feelGaits);
  const fill = () => {
    feelGaits.clear();
    for (const id of ["aaa", "bbb"]) {
      feelGaits.set(`${id}|Wolf`, "paws");
      feelGaits.set(`flight|${id}|Wolf`, "none");
      feelGaits.set(`bulk|${id}|Wolf`, {});
      feelGaits.set(`body|${id}|Wolf`, null);
      feelGaits.set(`blood|tok-${id}|${id}`, {});
    }
  };
  fill();
  forget({ id: "aaa" });
  assert.deepEqual([...feelGaits.keys()].sort(), ["bbb|Wolf", "blood|tok-bbb|bbb", "body|bbb|Wolf", "bulk|bbb|Wolf", "flight|bbb|Wolf"]);
  fill();
  forget(null);
  assert.equal(feelGaits.size, 0, "no actor to go by: everything, as before");
  assert.match(main, /Hooks\.on\("updateActor", \(actor\) => forgetFeelOf\(actor\)\);/);
  assert.doesNotMatch(main, /Hooks\.on\("updateActor", \(\) => feelGaits\.clear\(\)\);/);
  assert.match(main, /const key = `blood\|\$\{d\.id\}\|\$\{d\.actorId \?\? ""\}`;/);
});

// ── 8. Window controls ──────────────────────────────────────────────────────────────────────────────────────────
test("8: a sight refresh reads the viewer's creatures once for all window controls", () => {
  const hook = line('Hooks.on("sightRefresh", () => { if (windowControlRoot');
  assert.match(hook, /windowControlRoot\.children\.length\) \{ const near = windowControlMine\(\); for \(const control of windowControlRoot\.children\) \{ control\.visible = windowControlSeen\(control\.windowDoc\); lookWindowControl\(control, near\); \}/);
  assert.match(line('Hooks.on("controlToken", () => { if (windowControlRoot'), /const near = windowControlMine\(\);/);
  assert.match(main, /const lookWindowControl = \(control, near = null\) => \{\n  const doc = control\.windowDoc, grid = canvas\.grid\.size, mine = near \?\? windowControlMine\(\);/);
});

// ── 9. Window glows ─────────────────────────────────────────────────────────────────────────────────────────────
test("9: the window glows' inputs are compared before their light is traced", () => {
  const body = upTo("const rebuildGlows = () => {", "\nconst glowsSoon");
  const keyAt = body.indexOf("if (inputKey === glowInputKey && windowGlowLayer.built) return;"), traceAt = body.indexOf("const glows = windowGlows(");
  assert.ok(keyAt > 0 && traceAt > keyAt, "input key checked before windowGlows runs");
  assert.ok(body.indexOf("if (key === glowKey && windowGlowLayer.built) return;") > traceAt, "the drawn key still guards the bake");
  // Lamps alone are read into the key; anything else may change what the key cannot see, so it is a new version.
  assert.match(main, /const glowsSoon = \(lightsOnly = false\) => \{ if \(lightsOnly !== true\) glowsInputVersion\+\+;/);
  assert.match(main, /"lightingRefresh"\]\) Hooks\.on\(hook, \(\) => \{ glowsSoon\(true\); \}\);/);
  assert.match(main, /for \(const hook of \["canvasReady", "createWall", "updateWall", "deleteWall", "updateScene",[^\]]*\]\) Hooks\.on\(hook, \(\) => \{ glowsInputVersion\+\+; \}\);/);
  // The walls' version hook comes before the window toggle's updateWall hook, which rebuilds the glows at once.
  assert.ok(main.indexOf('"createWall", "updateWall", "deleteWall", "updateScene"') < main.indexOf("lookAgainThroughWindows(); clearTimeout(glowTimer); rebuildGlows();"));
});

// ── 10. Ships ───────────────────────────────────────────────────────────────────────────────────────────────────
test("10: ships read the tiles and tokens that could be aboard once a frame, not once per ship", () => {
  const body = upTo("const shipTick = () => {", "\nconst shipsSoon");
  const loopAt = body.indexOf("for (const tile of tiles) {");
  assert.ok(body.indexOf("for (const other of canvas.tiles.placeables)") < loopAt, "the tile scan is before the ships' loop");
  assert.ok(body.indexOf("for (const token of canvas.tokens?.placeables ?? [])") < loopAt, "the token scan too");
  const perShip = body.slice(loopAt);
  assert.doesNotMatch(perShip, /canvas\.tiles\.placeables|canvas\.tokens\?\.placeables/);
  assert.match(perShip, /for \(const \{ other, up, sort: otherSort, middle \} of deckTiles\)/);
  assert.match(perShip, /for \(const \{ token, up, at \} of deckTokens\)/);
});

// ── 11. Portrait sheets ─────────────────────────────────────────────────────────────────────────────────────────
test("11: a closed sheet is let go of at once", () => {
  assert.match(main, /for \(const hook of \["closeActorSheet", "closeApplicationV2"\]\) Hooks\.on\(hook, \(app\) => \{ portraitSheets\.delete\(app\); \}\);/);
});

// ── 12. Recipes ─────────────────────────────────────────────────────────────────────────────────────────────────
test("12: look-only readers share one copy of the recipes until the setting changes; the rest keep their own", () => {
  const src = block("let recipesSeenFrom, recipesSeenList = null;");
  let saved = { recipes: [{ id: "a" }] }, clones = 0;
  const clone = (v) => { clones++; return structuredClone(v); };
  const view = new Function("hotSetting", "clone", "starterRecipes", `${src}\nreturn recipesView;`)(() => saved, clone, () => [{ id: "starter" }]);
  const first = view();
  assert.equal(view(), first);
  assert.equal(clones, 1);
  assert.notEqual(first, saved.recipes, "still a copy of the saved list");
  saved = { recipes: [{ id: "b" }] };
  assert.deepEqual(view().map((r) => r.id), ["b"], "a new saved value is read");
  assert.equal(clones, 2);
  saved = undefined;
  assert.deepEqual(view().map((r) => r.id), ["starter"]);
  // recipes() itself still hands out its own copy for anything that plays or edits.
  assert.match(main, /const recipes = \(\) =>\n  clone\(hotSetting\("recipes"\)\?\.recipes \?\? starterRecipes\(\)\);/);
  for (const reader of [
    /playerFinisherChoices\(recipesView\(\),/,
    /: recipesView\(\)\.some\(fits\);/,
    /listRecipes: \(\) => recipesView\(\)\.map/,
    /critFinishers\(recipesView\(\), item\)\)\.filter\(Boolean\)\.map\(\(r\) => r\.id\)/,
    /matchRecipe\(recipesView\(\)\.filter\(r => r\.lifecycle === "document"\)/,
  ]) assert.match(main, reader);
  // Those that play a recipe keep recipes().
  assert.match(main, /pickedFinisher\(recipes\(\),/);
  assert.match(main, /killFinisher\(recipes\(\), item,/);
});

// ── 14. Still ground shadows ────────────────────────────────────────────────────────────────────────────────────
const shadowWorld = ({ flicker = false, withAge = true, ground = () => true } = {}) => {
  const updates = [], removed = [];
  const layer = { addParticle: () => ({}), updateParticle() {}, removeParticle() {}, addShadow: () => ({}), updateShadow: (h, g) => { updates.push(g); }, removeShadow: (h) => removed.push(h), clear() {} };
  const lamp = { x: 650, y: 500, radius: 400, bright: 200, alpha: 0.5, elevation: 10, shine: 1, key: "lamp", ...(flicker ? { flicker: () => 1 } : {}) };
  const state = { t: 0, age: 0, lights: 0, sun: null };
  const lit = { light: lamp, lights: [lamp], darkness: 1 };
  const token = { id: "w", x: 500, y: 500, width: 100, elevation: 0, base: 0, visible: true, gait: "none", action: "walk", light: () => { state.lights++; return lit; } };
  const feel = createMovementFeel({ groundShadows: ground, tokens: () => [token], enabled: () => true, density: () => 1, grid: () => 100, distance: () => 5, now: () => state.t, layer, footstep() {}, sun: () => state.sun, ...(withAge ? { lightAge: () => state.age } : {}) });
  const frames = (n) => { for (let i = 0; i < n; i++) { state.t += 16; feel.tick(); } };
  return { feel, state, token, updates, removed, frames };
};

test("14: a still creature's settled ground shadow rests until the lighting changes", () => {
  const w = shadowWorld();
  w.frames(1); w.state.t += 5000; w.frames(3);
  const drawn = w.updates.length;
  w.state.lights = 0;
  w.frames(60);
  assert.equal(w.state.lights, 0, "its light is not asked again while nothing changed");
  assert.equal(w.updates.length, drawn, "nor its shadow drawn again");
  w.state.age++;
  w.frames(1);
  assert.equal(w.state.lights, 1, "a lighting change looks at it again");
  w.frames(30);
  assert.equal(w.state.lights, 1, "and it rests again");
  w.state.sun = { height: 45, angle: 30, strength: 1 };
  w.frames(1);
  assert.ok(w.state.lights >= 2, "the sun moving looks again too");
  w.token.x += 40;
  const before = w.updates.length;
  w.frames(1);
  assert.ok(w.updates.length > before, "a move is drawn at once");
});

test("14: without a light count, or under a flickering light, it is looked at every frame as before", () => {
  const plain = shadowWorld({ withAge: false });
  plain.frames(1); plain.state.t += 5000; plain.frames(3);
  plain.state.lights = 0;
  plain.frames(20);
  assert.equal(plain.state.lights, 20);
  const flick = shadowWorld({ flicker: true });
  flick.frames(1); flick.state.t += 5000; flick.frames(3);
  flick.state.lights = 0;
  flick.frames(20);
  assert.equal(flick.state.lights, 20, "a flickering shadow never rests");
});

test("14: ground shadows turned off drop a resting creature's shadow", () => {
  let on = true;
  const w = shadowWorld({ ground: () => on });
  w.frames(1); w.state.t += 5000; w.frames(3);
  w.state.lights = 0;
  w.frames(5);
  assert.equal(w.state.lights, 0, "resting");
  on = false;
  w.frames(1);
  assert.ok(w.removed.length >= 1, "its shadow taken away");
});

test("14: main.mjs hands movement feel its count of lighting changes", () => {
  assert.match(main, /lightAge: \(\) => feelLightAge,/);
  assert.match(main, /let feelLightAge = 0;/);
  assert.match(main, /flierLights\.clear\(\); feelLightsChanged\(\);/);
  const hooks = line('for (const hook of ["lightingRefresh", "createAmbientLight", "updateAmbientLight", "deleteAmbientLight", "canvasReady", "canvasTearDown"');
  for (const h of ["lightingRefresh", "updateAmbientLight", "updateWall", "updateScene", "updateSetting"]) assert.ok(hooks.includes(`"${h}"`), h);
});
