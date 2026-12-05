// Chapter 5 of the welcome tour, Catalogs: spells and attacks animate themselves. First a catalog spell played from
// Aria at Brute with no recipe made (or, without JB2A and Sequencer, a stand-in and what turns them on), then the
// catalog pages in the workspace (Plug & play, leaving one out, filters, the detail pane, Customize, the switches,
// weapons, conditions, NPC abilities, Reset and Restore), then every claimed row of the Impacts & physics and
// Automation tabs and their extras.
//
// Everything a demo changes stays on this screen: settings go through ctx.set (the workspace's own writes go through
// the same layer), previews play locally, the practice actors through ctx.doc and the wall and tokens only on the
// practice scene, which is deleted when the tour ends. Play animation, Reset and Restore are only pointed at. The GM's
// own workspace, if it was open before the tour, is borrowed: its Customize buttons (which add a draft to it or jump it
// to the Studio) are then only pointed at.
import { ID } from "../core/model.mjs";
import { QUALITY_CHOICES } from "../core/quality.mjs";
import { PRESETS, LIBRARY } from "../engines/tokenshade/presets.mjs";
import { SETTINGS_TABS } from "../ui/settings-window.mjs";
import { catalogNavigation, dndSettingKey, sfSettingKey, dhSettingKey, dsSettingKey } from "../catalogs/shared/catalog-system.mjs";
import { read, here, waitFor, point, settingsAside, quietly, setting, offAndOn, values, workspaceAt, WORKSPACE, catalogUi, standIn, previewRecipe, hasJb2a, hasSequencer, onCanvas, aim, creature } from "./tour-kit.mjs";

const api = () => globalThis.game?.modules?.get?.(ID)?.api;
const appById = (id) => globalThis.foundry?.applications?.instances?.get?.(id);
const systemId = () => globalThis.game?.system?.id ?? "";
const ui = () => catalogUi(systemId());
const pf2e = () => systemId() === "pf2e";
const ws = (sel) => `${WORKSPACE} ${sel}`;
const act = (name, more = "") => ws(`[data-action="${name}"]${more}`);
// A setting's registered choices (its keys), else the given ones.
function choicesOf(key, fallback) {
  const keys = Object.keys(globalThis.game?.settings?.settings?.get?.(`${ID}.${key}`)?.choices ?? {});
  return keys.length ? keys : fallback;
}
const FULL = "full" in QUALITY_CHOICES ? "full" : null;
const FIRST_PRESET = PRESETS.find((p) => p.library === LIBRARY.TOKEN)?.name ?? "";

// Whether the GM had the workspace open when this play began, noted by the first step that runs.
const hadWorkspace = new WeakMap();
function gmWorkspace(ctx) {
  if (!hadWorkspace.has(ctx)) hadWorkspace.set(ctx, appById("animater-workspace")?.rendered === true);
  return hadWorkspace.get(ctx);
}

// ---- catalog pages
// The card button of a catalog page: PF2e's own pages each have theirs; every other system uses the D&D catalog's.
function cardAction(page) {
  if (page === "npc-abilities") return "select-npc-ability";
  if (!pf2e()) return ui().select;
  return { spells: "select-spell", weapons: "select-weapon", conditions: "select-state", effects: "select-state" }[page] ?? ui().select;
}
// The catalogs loaded (once a play), the workspace on `page`, and its first card there. Null when either never came.
const loaded = new WeakSet();
async function catalogAt(hand, ctx, page) {
  if (!loaded.has(ctx)) {
    loaded.add(ctx);
    try { await api()?.loadCatalogs?.(); } catch { /* the pages show what they have */ }
  }
  if (!(await workspaceAt(hand, ctx, page))) return null;
  return (await waitFor(hand, act(cardAction(page)))) ? WORKSPACE : null;
}
// The spells page with a card selected.
async function spells(hand, ctx) {
  if (!(await catalogAt(hand, ctx, "spells"))) return null;
  if (!here(act(ui().select, ".is-selected"))) await hand.click(act(ui().select));
  return WORKSPACE;
}
// "fire" searched, and the first card chosen.
async function fireball(hand, u = ui()) {
  if (!here(ws(u.search))) return;
  await hand.type(ws(u.search), "fire");
  await hand.pause(400);
  if (await waitFor(hand, act(u.select), 10)) await hand.click(act(u.select));
}
const selectedId = () => here(act(ui().select, ".is-selected"))?.dataset?.id ?? here(act(ui().select))?.dataset?.id ?? null;

// ---- the practice scene
// A practice wall between Aria and Brute (12.5 squares across), made once.
const WALL = [1250, 650, 1250, 1050];
async function wall(ctx) {
  const there = [...(ctx.scene?.walls ?? [])].find((w) => String(w.c) === String(WALL));
  if (there) return there;
  const [made] = (await ctx.scene?.createEmbeddedDocuments?.("Wall", [{ c: [...WALL] }])) ?? [];
  return made ?? null;
}
// Token filters and big magic need Full quality on this screen.
async function fullQuality(ctx) {
  if (FULL && read("quality") !== FULL) await quietly(ctx, "quality", FULL);
}
// The catalog setting holding this system's conditions, on for the whole catalog (lasting looks show only from it).
function conditionCatalogKey() {
  const id = systemId();
  return id === "pf2e" ? "conditionCatalog" : id === "sf2e" ? sfSettingKey("condition") : id === "dnd5e" ? dndSettingKey("condition") : id === "daggerheart" ? dhSettingKey("condition") : id === "draw-steel" ? dsSettingKey("condition") : null;
}
async function conditionsOn(ctx) {
  const key = conditionCatalogKey(), was = key ? read(key) : undefined;
  if (!was || typeof was !== "object" || (was.enabled === true && was.scope === "all")) return;
  await quietly(ctx, key, { ...was, enabled: true, scope: "all" });
}
const play = (recipe) => { void previewRecipe(recipe); };

// Each value in turn, with `after` played after each set, then back to what it was (Next, Back or Stop mid-way puts the
// value back straight through the layer, as the kit's values does).
async function each(hand, ctx, key, list, after) {
  const was = read(key);
  let done = false;
  try {
    for (const value of list) { await setting(hand, ctx, key, value); await after(value); }
    if (was !== undefined && was !== list.at(-1)) await setting(hand, ctx, key, was);
    done = true;
  } finally {
    if (!done && was !== undefined) { try { await quietly(ctx, key, was); } catch { /* stopped: the layer restores it */ } }
  }
}
const offOn = (hand, ctx, key, after) => each(hand, ctx, key, [false, true], after);

// An option step: the settings tab beside the field, Aria aiming at Brute, the row's screen switch on, an extra's row
// on, then the demo on a clear field (only the settings kept up, and the workspace when the demo works in it).
// A row's screen switch, as the settings window lists it (read when a step runs: the settings window imports the tour).
const localOf = (row) => SETTINGS_TABS.flatMap((t) => t.rows).find((r) => r.world === row)?.local ?? null;
const option = (row, field, demo, { tab, explainOnly = false, workspace = null } = {}) => ({
  kind: "option", row, ...(field ? { field } : {}), ...(explainOnly ? { explainOnly: true } : {}),
  show: async (hand, ctx) => {
    gmWorkspace(ctx);
    const settings = await settingsAside(ctx, tab);
    aim(ctx);
    const local = localOf(row);
    if (local && read(local) === false) await quietly(ctx, local, true);
    if (field && read(row) === false) await setting(hand, ctx, row, true);
    const keep = [settings];
    if (workspace && (await catalogAt(hand, ctx, workspace))) keep.push(appById("animater-workspace"));
    await onCanvas(() => demo(hand, ctx), { keep: keep.filter(Boolean) });
  },
});
const impacts = (row, field, demo, more = {}) => option(row, field, demo, { tab: "impacts", ...more });
const automation = (row, field, demo, more = {}) => option(row, field, demo, { tab: "automation", ...more });

// ---- the chapter
const step = (kind, say, run, more = {}) => ({ kind, say, ...more, show: async (hand, ctx) => { gmWorkspace(ctx); await run(hand, ctx); } });

const SHOW = [
  step("show", "Aria casts at Brute and the spell catalog animates it, with no recipe made.", async (hand, ctx) => {
    aim(ctx);
    if (!(await catalogAt(hand, ctx, "spells"))) return;
    await fireball(hand);
    // The workspace tucks itself away while the cast plays; the GM's other windows are hidden.
    await onCanvas(async () => {
      await hand.click(act("preview"));
      await hand.pause(3000);
    }, { keep: [appById("animater-workspace")].filter(Boolean) });
  }, { when: (env) => env.jb2a && env.sequencer }),
  step("show", "Catalog animations take their art from JB2A, played by Sequencer; turn both on in Manage Modules. Here a stand-in plays the same way.", async (hand, ctx) => {
    aim(ctx);
    await onCanvas(async () => {
      play(standIn("projectile", "icons/svg/fire.svg"));
      play(standIn("impact"));
      await hand.pause(2400);
    });
    if (!(await catalogAt(hand, ctx, "spells"))) return;
    await fireball(hand);
    await hand.click(act("recipe-preview"));
    await hand.pause(1800);
  }, { when: (env) => !(env.jb2a && env.sequencer) }),
];

const SETUP = [
  step("setup", "Plug & play turns a whole catalog on, or pauses it.", async (hand, ctx) => {
    if (!(await spells(hand, ctx))) return;
    await point(hand, ws("[data-plug-mode]"));
    await hand.click(act(ui().auto));
    await hand.pause(1200);
    await hand.click(act(ui().auto));
  }),
  step("setup", "Leave one out with ⊘; the ones left out gather under their own filter.", async (hand, ctx) => {
    if (!(await spells(hand, ctx))) return;
    const u = ui();
    // ⊘ shows on the cards only while the whole catalog plays: turned on for the look, and paused again after.
    const wasAll = !!here(ws('[data-plug-mode="all"]'));
    if (!wasAll) { await hand.click(act(u.auto)); await hand.pause(600); }
    const id = selectedId();
    const leave = id ? act(u.exclude, `[data-id="${id}"]`) : null;
    if (leave && (await waitFor(hand, leave, 10))) {
      await hand.click(leave);
      if (await waitFor(hand, act("catalog-left-out"), 10)) {
        await hand.click(act("catalog-left-out"));
        await hand.pause(1400);
        await hand.click(act("catalog-left-out"));
      }
      // The same ⊘ puts it back.
      if (await waitFor(hand, leave, 10)) await hand.click(leave);
    }
    if (!wasAll) { await hand.click(act(u.auto)); await hand.pause(600); }
    // Paused, a card's ✓ picks just that one: on, and off again.
    const pick = id ? act(u.include, `[data-id="${id}"]`) : null;
    if (pick && (await waitFor(hand, pick, 10))) {
      await hand.click(pick);
      await hand.pause(1000);
      if (here(pick)) await hand.click(pick);
    }
    if (u.pause && here(act(u.pause))) await point(hand, act(u.pause));
  }),
  step("setup", "Filters and search narrow the list.", async (hand, ctx) => {
    if (!(await spells(hand, ctx))) return;
    const el = here(ws("select[data-catalog-filter]")) ?? here(ws("select[data-dnd-filter]"));
    if (!el) return;
    const attr = el.hasAttribute?.("data-catalog-filter") ? "data-catalog-filter" : "data-dnd-filter";
    const sel = ws(`select[${attr}="${el.getAttribute?.(attr)}"]`);
    const first = el.options?.[0]?.value ?? "";
    const value = el.options?.[1]?.value;
    if (value === undefined) return;
    await hand.choose(sel, value);
    await hand.pause(1500);
    // Back to every entry: the PF2e filters' "all" is their first choice, as is the D&D catalog's.
    await hand.choose(sel, pf2e() ? "" : first);
  }),
  step("setup", "Each entry previews in the window, or on the map with your token selected.", async (hand, ctx) => {
    if (!(await spells(hand, ctx))) return;
    await hand.click(act("recipe-preview"));
    await hand.pause(1500);
    if (here(act("audition-sound"))) await hand.click(act("audition-sound"));
    await point(hand, act("preview"));
    await point(hand, act(ui().use));
    // Play animation plays for everyone: pointed at, never pressed.
    await point(hand, act("play"));
  }),
  step("setup", "Customize copies the entry into the Studio as your own recipe.", async (hand, ctx) => {
    if (!(await spells(hand, ctx))) return;
    // It saves a recipe and jumps the window to the Studio: in the GM's own workspace, only pointed at.
    if (gmWorkspace(ctx)) { await point(hand, act(ui().copy)); await hand.pause(1200); return; }
    await hand.click(act(ui().copy));
    if (await waitFor(hand, ws(".an-studio"))) await hand.pause(2000);
    await workspaceAt(hand, ctx, "spells");
  }),
  step("setup", "Token motion and sounds have their own switches, and a volume.", async (hand, ctx) => {
    if (!(await spells(hand, ctx))) return;
    const u = ui();
    for (const name of [u.motion, u.sound]) {
      if (!here(act(name))) continue;
      await hand.click(act(name));
      await hand.pause(900);
      await hand.click(act(name));
    }
    const volume = ws(u.volume), was = here(volume)?.value;
    if (was === undefined) return;
    await hand.choose(volume, "40");
    await hand.pause(900);
    await hand.choose(volume, String(was));
  }),
  step("setup", "Weapons play as melee, ranged or thrown.", async (hand, ctx) => {
    if (!(await catalogAt(hand, ctx, "weapons"))) return;
    const mode = (m) => act("weapon-mode", `[data-mode="${m}"]`);
    // The PF2e weapon catalog's own controls; other systems' weapons page has none.
    if (!pf2e()) { await point(hand, act(cardAction("weapons"), ".is-selected")); return; }
    for (const m of ["thrown", "ranged", "melee"]) if (here(mode(m))) { await hand.click(mode(m)); await hand.pause(700); }
    if (here(act("weapon-surface"))) {
      await hand.click(act("weapon-surface"));
      await hand.pause(900);
      await hand.click(act("weapon-surface"));
    }
  }, { when: (env) => catalogNavigation({ systemId: env.systemId }).some(([p]) => p === "weapons") }),
  step("setup", "Conditions choose their look, how long it lasts, and can be flagged for a new look.", async (hand, ctx) => {
    if (!(await catalogAt(hand, ctx, "conditions"))) return;
    if (!here(act(cardAction("conditions"), ".is-selected"))) await hand.click(act(cardAction("conditions")));
    if (here(act("condition-looks"))) {
      await hand.click(act("condition-looks"));
      await hand.pause(900);
      await hand.click(act("condition-looks"));
    }
    const fade = pf2e() ? "state-fade" : "dnd-fade";
    for (const choice of ["once", "turn", "lasting"]) {
      const sel = act(fade, `[data-choice="${choice}"]`);
      if (here(sel)) { await hand.click(sel); await hand.pause(700); }
    }
    if (pf2e() && here(act("state-flag"))) {
      await hand.click(act("state-flag"));
      await hand.pause(900);
      if (await waitFor(hand, act("state-flag"), 10)) await hand.click(act("state-flag"));
    }
    if (pf2e()) await point(hand, ws('[data-action="page"][data-page="flagged"]'));
  }),
  step("setup", "NPC abilities animate too; Customize starts a recipe for every creature with that ability.", async (hand, ctx) => {
    if (!(await catalogAt(hand, ctx, "npc-abilities"))) return;
    const abilities = act("npc-setting", '[data-setting="abilities"]');
    if (here(abilities)) {
      await hand.click(abilities);
      await hand.pause(900);
      await hand.click(abilities);
    }
    await hand.click(act("select-npc-ability"));
    if (!(await waitFor(hand, act("npc-customize"), 10))) return;
    // An unsaved draft: in the GM's own workspace it would stay among their drafts, so it is only pointed at there.
    if (gmWorkspace(ctx)) { await point(hand, act("npc-customize")); return; }
    await hand.click(act("npc-customize"));
    await hand.pause(1800);
    await workspaceAt(hand, ctx, "npc-abilities");
  }, { when: (env) => ["pf2e", "sf2e"].includes(env.systemId) }),
  step("setup", "Reset puts a catalog back as it shipped, and Restore undoes the last reset.", async (hand, ctx) => {
    if (!(await spells(hand, ctx))) return;
    // A confirm and a download: pointed at, never pressed.
    await point(hand, act("catalog-state-reset"));
    await point(hand, act("catalog-state-restore"));
  }),
];

// One step per claimed row and extra, in the settings window's order (Impacts & physics, then Automation).
const projectile = () => standIn("projectile", "icons/svg/sword.svg");
const teleport = () => standIn("teleport", "icons/svg/aura.svg", { subject: "source" });
const blast = () => standIn("impact", "icons/svg/explosion.svg", { scale: 3 });
const lookAfter = (hand, recipe, ms = 2200) => async () => { play(recipe()); await hand.pause(ms); };
// The weapons catalog's first melee entry on the canvas, else a stand-in hit.
async function weaponHit(hand) {
  if (hasJb2a() && hasSequencer() && here(act("preview"))) {
    await hand.click(act("preview"));
  } else play(standIn("impact", "icons/svg/sword.svg"));
  await hand.pause(2400);
}

const OPTIONS = [
  impacts("projectileWalls", null, async (hand, ctx) => {
    await wall(ctx);
    await offOn(hand, ctx, "projectileWalls", lookAfter(hand, projectile));
  }),
  impacts("stuckShots", null, async (hand, ctx) => {
    await wall(ctx);
    await offOn(hand, ctx, "stuckShots", lookAfter(hand, projectile, 2600));
  }),
  // Needs a counteract roll that dispels a lasting look.
  impacts("dispelShatter", null, (hand, ctx) => offAndOn(hand, ctx, "dispelShatter", { off: 900, on: 900 }), { explainOnly: true }),
  // The preview plays the teleport locally and writes nothing.
  impacts("teleportTokens", null, async (hand, ctx) => {
    await fullQuality(ctx);
    await offOn(hand, ctx, "teleportTokens", lookAfter(hand, teleport, 2600));
  }),
  impacts("teleportTokens", "teleportDissolve", async (hand, ctx) => {
    await fullQuality(ctx);
    await each(hand, ctx, "teleportDissolve", [false, true], lookAfter(hand, teleport, 2600));
  }),
  // A practice wolf placed after each choice, then taken off again.
  impacts("newCreatureArrival", null, async (hand, ctx) => {
    await fullQuality(ctx);
    await each(hand, ctx, "newCreatureArrival", ["all", "off"], async () => {
      const wolf = await creature(ctx, { name: "Practice wolf", x: 13, y: 12 });
      try { await hand.pause(2500); } finally { try { await wolf?.delete?.(); } catch { /* gone with the scene */ } }
    });
  }),
  impacts("mapDistortion", null, async (hand, ctx) => {
    await fullQuality(ctx);
    await offOn(hand, ctx, "mapDistortion", lookAfter(hand, blast, 2400));
  }),
  impacts("mapDistortion", "shockwaveReach", async (hand, ctx) => {
    await fullQuality(ctx);
    await each(hand, ctx, "shockwaveReach", [1, 4], lookAfter(hand, blast, 2400));
  }),
  impacts("weaponScale", null, async (hand, ctx) => {
    const melee = act("weapon-mode", '[data-mode="melee"]');
    if (pf2e() && here(melee)) await hand.click(melee);
    await each(hand, ctx, "weaponScale", [0.5, 3], () => weaponHit(hand));
  }, { workspace: "weapons" }),
  // Needs a Strike with a runed weapon.
  impacts("weaponRuneFlourishes", null, (hand, ctx) => offAndOn(hand, ctx, "weaponRuneFlourishes", { off: 900, on: 900 }), { explainOnly: true }),
  // Needs a real cast or Strike.
  automation("automatic", null, (hand, ctx) => offAndOn(hand, ctx, "automatic", { off: 900, on: 900 }), { explainOnly: true }),
  // The borrowed pages show up in the workspace beside the settings.
  automation("crossoverCatalog", null, async (hand, ctx) => {
    await offAndOn(hand, ctx, "crossoverCatalog", { off: 1200, on: 1200 });
    await point(hand, ws(systemId() === "sf2e" ? '[data-page^="pf2e-"]' : '[data-page^="sf2e-"]'));
  }, { workspace: "spells" }),
  // Shows only in a translated world.
  automation("originalNames", null, (hand, ctx) => offAndOn(hand, ctx, "originalNames", { off: 900, on: 900 }), { explainOnly: true }),
  // Each needs an NPC using an ability: the page's own switch follows the row.
  automation("npcAbilities", null, (hand, ctx) => offAndOn(hand, ctx, "npcAbilities", { off: 1200, on: 1200 }), { explainOnly: true, workspace: "npc-abilities" }),
  automation("npcAbilityGuess", null, (hand, ctx) => offAndOn(hand, ctx, "npcAbilityGuess", { off: 1200, on: 1200 }), { explainOnly: true, workspace: "npc-abilities" }),
  automation("npcStrikeGuess", null, (hand, ctx) => offAndOn(hand, ctx, "npcStrikeGuess", { off: 1200, on: 1200 }), { explainOnly: true, workspace: "npc-abilities" }),
  // A practice scout frightened, shown under each choice, then the condition taken off again.
  automation("lastingMode", null, async (hand, ctx) => {
    await fullQuality(ctx);
    await conditionsOn(ctx);
    const scout = await creature(ctx, { name: "Practice scout", x: 15, y: 11 });
    const actor = scout?.actor;
    const statuses = globalThis.CONFIG?.statusEffects ?? [];
    const status = statuses.find((s) => s?.id === "frightened")?.id ?? statuses[0]?.id;
    let on = false;
    try {
      if (actor?.toggleStatusEffect && status) { await actor.toggleStatusEffect(status, { active: true }); on = true; }
      await each(hand, ctx, "lastingMode", choicesOf("lastingMode", ["world", "always", "turn", "once"]), async () => {
        try { await api()?.refreshPersistent?.(); } catch { /* shows on the next change */ }
        await hand.pause(2200);
      });
    } finally {
      if (on) { try { await actor.toggleStatusEffect(status, { active: false }); } catch { /* gone with the scene */ } }
    }
  }),
  // Needs a lasting spell area placed on the map.
  automation("areaLoopMode", null, (hand, ctx) => values(hand, ctx, "areaLoopMode", choicesOf("areaLoopMode", ["loop", "once", "turn"]), 900), { explainOnly: true }),
  automation("catalogTokenFx", null, async (hand, ctx) => {
    await fullQuality(ctx);
    await offOn(hand, ctx, "catalogTokenFx", lookAfter(hand, () => standIn("tokenfx", "", { fxPreset: FIRST_PRESET }), 2400));
  }),
  // A brief scene effect plays only with FXMaster on.
  automation("catalogSceneFx", null, async (hand, ctx) => {
    const fxmaster = globalThis.game?.modules?.get?.("fxmaster")?.active === true;
    const rain = () => standIn("scenefx", "", { fxCategory: "particle", fxType: "rain", fxOptions: { density: 0.3, speed: 0.6, splash: false }, duration: 4000 });
    await offOn(hand, ctx, "catalogSceneFx", async () => { if (fxmaster) play(rain()); await hand.pause(fxmaster ? 3000 : 1200); });
  }),
];

export const CATALOGS_STEPS = Object.freeze([...SHOW, ...SETUP, ...OPTIONS].map((s) => Object.freeze(s)));
