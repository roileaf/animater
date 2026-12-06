// Chapter 4 of the welcome tour's Spells and attacks, Tokenshade: looks on tokens. First a look on Aria, then the
// palette on the Token HUD, the Tools → Tokenshade page (its libraries and groups, the looks that follow the game,
// Apply and Add to animation, Shuffle and share codes, the layer editor and Save as my preset, travel looks), then
// every row of the Look & light tab and its extras, each on a practice scout.
//
// Everything stays on this screen or on the practice scene. Settings go through ctx.set (the tour's layer); Save as my
// preset and an import go through the workspace's own game.settings.set, which the tour layers too. The HUD and Apply
// write the applied looks into a token's flags: only Aria's or the practice scout's (Apply is only pointed at when any
// other token is selected). The HUD also keeps this screen's recent looks in localStorage, put back when the tour
// ends. The studio's own state (library, search, chosen look, sliders, background, zoom, open groups, travel look,
// import box) is noted once per play, the first time a step sees it, and put back at the start and end of every step
// and once more when the tour ends. Copy to share (the clipboard) and the travel look's Preview on the canvas (played
// for everyone) are never pressed; Preview on the canvas and Add to animation are only pointed at.
import { ID } from "../core/model.mjs";
import { PRESETS, LIBRARY } from "../engines/tokenshade/presets.mjs";
import { APPLIED_FLAG, withApplied } from "../engines/playback/applied-looks.mjs";
import { REGION_LOOK_FLAG } from "../engines/playback/region-looks.mjs";
import { TETHER_LABELS } from "../engines/playback/tethers.mjs";
import { PRESET_GROUPS, presetGroup, studioStage } from "../ui/tokenshade-studio.mjs";
import { SETTINGS_TABS } from "../ui/settings-window.mjs";
import { CLEAR, RAIN } from "./chapter-weather.mjs";
import { fullQuality, conditionsOn } from "./chapter-catalogs.mjs";
import { Interrupted } from "../ui/tour-engine.mjs";
import { doc, read, here, waitFor, point, optionShow, quietly, setting, offAndOn, values, workspaceAt, workspaceOf, WORKSPACE, standIn, previewRecipe, onCanvas, aim, pair, creature, hoverEl, statusList, showMarking } from "./tour-kit.mjs";

const ws = (sel) => `${WORKSPACE} ${sel}`;
const act = (name, more = "") => ws(`[data-action="${name}"]${more}`);
const attr = (v) => String(v ?? "").replace(/["\\]/g, "\\$&");
const all = (sel) => [...(doc()?.querySelectorAll?.(sel) ?? [])];
const api = () => globalThis.game?.modules?.get?.(ID)?.api;
const play = (recipe) => { void previewRecipe(recipe); };
// An error from a practice document after Stop (the scene already gone) never breaks a step; Interrupted still ends it.
const tryDoc = async (fn) => { try { return await fn(); } catch (err) { if (err instanceof Interrupted) throw err; return undefined; } };

// ---- the looks the demos use, from the built-in presets (the studio's own sections)
const tokenPresets = () => PRESETS.filter((p) => p.library === LIBRARY.TOKEN);
const firstIn = (group) => tokenPresets().find((p) => presetGroup(p.name, p.params) === group)?.name ?? null;
const LIVE_GROUP = "Follows the game";
const FIRST_LOOK = PRESET_GROUPS.map(firstIn).find(Boolean) ?? tokenPresets()[0]?.name ?? "";
const FIRST_LIVE = firstIn(LIVE_GROUP) ?? FIRST_LOOK;
const FIRST_REGION = PRESETS.find((p) => p.library === LIBRARY.REGION)?.name ?? "";
const TETHERS = Object.keys(TETHER_LABELS).slice(0, 2);
const FIRE_KEY = "jb2a.explosion.01.orange", SPARK_KEY = "jb2a.static_electricity.01.blue";

// Tokenshade draws only at Full quality, with token filters on.
async function looksOn(ctx) {
  await fullQuality(ctx);
  if (read("catalogTokenFx") === false) await quietly(ctx, "catalogTokenFx", true);
}

// ---- the Token HUD palette
const HUD_BUTTON = '[data-animater-hud="tokenshade"]';
const PALETTE = "[data-ts-palette]";
const RECENT_KEY = "animater.tokenshadeHudRecent";
const storage = () => { try { return globalThis.localStorage ?? null; } catch { return null; } };
// This screen's recent HUD looks, noted once per play before the first HUD step and put back when the tour ends.
const recentNoted = new WeakSet();
function noteRecent(ctx) {
  if (recentNoted.has(ctx)) return;
  recentNoted.add(ctx);
  let was = null;
  try { was = storage()?.getItem?.(RECENT_KEY) ?? null; } catch { /* nothing kept */ }
  ctx.borrow?.(() => {
    try { if (was === null) storage()?.removeItem?.(RECENT_KEY); else storage()?.setItem?.(RECENT_KEY, was); } catch { /* not kept */ }
  });
}
const hud = () => globalThis.canvas?.tokens?.hud ?? null;
// The HUD this play bound to Aria and has not closed yet (a run cut short by Next leaves it to the next step).
const hudLeft = new WeakSet();
// The palette shut by its own button when this play opened it (it would open again with the next HUD on Aria), then
// the HUD, only while it is still Aria's (never a HUD the GM has since opened on another token).
async function closeAriaHud(ctx, { palette = true } = {}) {
  hudLeft.delete(ctx);
  const aria = pair(ctx).aria;
  if (!aria?.object || hud()?.object !== aria.object) return;
  if (palette && here(PALETTE)) { try { here(HUD_BUTTON)?.click?.(); } catch { /* gone */ } }
  try { await hud()?.close?.(); } catch { /* closed */ }
}

// ---- the studio's own state: noted once per play and studio (the first note wins), put back around every step
const studioOf = (w = workspaceOf()) => w?.tokenshadeStudio ?? null;
const viewOf = (s) => ({
  library: s.library, search: s.search ?? "", draft: s.draft ? structuredClone(s.draft) : null, live: s.live ? { ...s.live } : null,
  background: s.background, zoom: s.zoom, openGroups: [...(s.openGroups ?? [])], groupsTouched: !!s.groupsTouched,
  tether: s.tether, importing: !!s.importing, status: s.status ?? "",
});
function putBack(s, view) {
  const differs = JSON.stringify(viewOf(s)) !== JSON.stringify(view);
  Object.assign(s, {
    library: view.library, search: view.search, draft: view.draft ? structuredClone(view.draft) : null, live: view.live ? { ...view.live } : null,
    background: view.background, zoom: view.zoom, openGroups: new Set(view.openGroups), groupsTouched: view.groupsTouched,
    tether: view.tether, importing: view.importing, status: view.status,
  });
  return differs;
}
const notes = new WeakMap();
// The studio of the open workspace noted for this play: whether the workspace had one at first sight, and its state
// the first time there was one. The end-of-tour put-back is handed over at that first sight.
function noteStudio(ctx) {
  const w = workspaceOf();
  if (!w) return null;
  let seen = notes.get(ctx);
  if (!seen) notes.set(ctx, seen = new WeakMap());
  let note = seen.get(w);
  if (!note) {
    // The workspace's message line too: Save as my preset and an import say so there.
    note = { had: !!w.tokenshadeStudio, studio: null, view: null, message: w.message ?? "" };
    seen.set(w, note);
    ctx.borrow?.(() => studioEnd(w, note));
  }
  if (!note.studio && w.tokenshadeStudio) { note.studio = w.tokenshadeStudio; note.view = viewOf(note.studio); }
  return note;
}
// The workspace's message as noted; true when it differed.
function messageBack(w, note) {
  if ((w.message ?? "") === note.message) return false;
  w.message = note.message;
  return true;
}
// Before and after a step: the studio and the message as noted, redrawn when anything changed and the page is showing.
function studioBack(ctx) {
  const w = workspaceOf(), note = w && notes.get(ctx)?.get(w), s = studioOf(w);
  if (!note) return;
  let changed = messageBack(w, note);
  if (note.studio && s === note.studio && putBack(s, note.view)) changed = true;
  if (changed && w.page === "tokenshade") { try { w.render?.(); } catch { /* not on screen */ } }
}
// The tour's end: the message as noted; a studio the tour made goes (made afresh next time), the GM's is put back.
function studioEnd(w, note) {
  if (workspaceOf() !== w) return;
  messageBack(w, note);
  const s = studioOf(w);
  if (!s) return;
  if (!note.had) {
    try { s.stop?.(); } catch { /* stopped */ }
    delete w.tokenshadeStudio;
    return;
  }
  if (s === note.studio) putBack(s, note.view);
}

// The workspace on Tools → Tokenshade, on the Token library; null when it never came.
async function studioPage(hand, ctx, library = "tokenshade") {
  noteStudio(ctx);
  if (!(await workspaceAt(hand, ctx, "tokenshade"))) return null;
  noteStudio(ctx);
  if (!(await waitFor(hand, ws("[data-studio-page]")))) return null;
  noteStudio(ctx);
  if (studioOf()?.library !== library) {
    const tab = act("studio-library", `[data-library="${library}"]`);
    if (!(await waitFor(hand, tab, 10))) return null;
    await hand.click(tab);
    await hand.pause(500);
  }
  return ws("[data-studio-page]");
}
// A section of the preset list opened (by its summary, unless it is) and its first preset picked; false when absent.
async function pickIn(hand, group) {
  const box = ws(`details[data-studio-group="${attr(group)}"]`);
  const el = await waitFor(hand, box, 10);
  if (!el) return false;
  if (!el.open) await hand.click(`${box} > summary`);
  await hand.pause(400);
  const pick = `${box} [data-action="studio-pick"]`;
  if (!(await waitFor(hand, pick, 10))) return false;
  await hand.click(pick);
  await hand.pause(900);
  return true;
}
// Apply writes only to the selected tokens: pressed only when they are all practice tokens.
const practiceOnly = (ctx) => {
  const controlled = [...(globalThis.canvas?.tokens?.controlled ?? [])];
  return controlled.length > 0 && controlled.every((t) => t?.document?.parent === ctx.scene && [...(ctx.scene?.tokens ?? [])].includes(t.document));
};
// Apply to selected tokens: the hand goes to it and presses, and the button is clicked only if the selection is still
// practice tokens alone at that moment (the GM may select another token while the hand moves). True when clicked.
async function applySelected(hand, ctx) {
  const apply = act("studio-apply");
  if (!here(apply)) return false;
  await point(hand, apply);
  const el = here(apply);
  if (!el || !practiceOnly(ctx)) return false;
  el.click();
  return true;
}

// A look the HUD or Apply put on Aria (a practice token) taken off again.
const clearAria = async (ctx) => {
  const { aria } = pair(ctx);
  if (aria?.flags?.[ID]?.[APPLIED_FLAG]) await tryDoc(() => aria.unsetFlag(ID, APPLIED_FLAG));
};

// ---- the chapter's steps. Back and Replay start the next run while a cut-short one still sleeps in a pause: a run
// counts as stale once a later step of the same play has begun, and its late put-back and clean-up are skipped. The
// later run owns them instead: every step starts from the noted studio and with no look left on Aria (and the
// practice scene, Aria with it, goes when the tour ends). `live()` says whether this run is still the latest.
const turns = new WeakMap();
const begin = async (ctx) => {
  const mine = (turns.get(ctx) ?? 0) + 1;
  turns.set(ctx, mine);
  noteStudio(ctx);
  studioBack(ctx);
  const live = () => turns.get(ctx) === mine;
  if (hudLeft.has(ctx)) await closeAriaHud(ctx);
  await clearAria(ctx);
  return live;
};
// The check of the run going on now, taken at a step's start (a late finally asks it).
const current = (ctx) => { const n = turns.get(ctx); return () => turns.get(ctx) === n; };
const step = (kind, say, run) => ({
  kind, say,
  show: async (hand, ctx) => {
    const live = await begin(ctx);
    try { await run(hand, ctx, live); } finally { if (live()) studioBack(ctx); }
  },
});

const SHOW = [
  step("show", "Looks change the token itself: a glow, a shimmer, a burn.", async (hand, ctx) => {
    await looksOn(ctx);
    aim(ctx);
    await onCanvas(async () => {
      play(standIn("tokenfx", "", { fxPreset: FIRST_LOOK }));
      await hand.pause(3000);
    });
  }),
];

const SETUP = [
  step("setup", "The palette on the token's HUD: hover to try a look, click to put it on, × to take it off.", async (hand, ctx, live) => {
    await looksOn(ctx);
    const { aria } = pair(ctx);
    if (!aria?.object || !hud()) return;
    noteRecent(ctx);
    let tried = null, applied = false, opened = false;
    await onCanvas(async () => {
      try {
        try { hud().bind(aria.object); hudLeft.add(ctx); } catch { return; }
        if (!(await waitFor(hand, HUD_BUTTON))) return;
        if (!here(PALETTE)) {
          // Counted as opened from the moment the click starts: cut during it, the palette is still shut again.
          opened = true;
          await hand.click(HUD_BUTTON);
        }
        if (!(await waitFor(hand, `${PALETTE} [data-ts-apply]`, 20))) return;
        const third = all(`${PALETTE} [data-ts-apply]`)[2] ?? all(`${PALETTE} [data-ts-apply]`).at(-1);
        const key = third?.dataset?.tsApply;
        if (!key) return;
        const look = `${PALETTE} [data-ts-apply="${attr(key)}"]`;
        await point(hand, look);
        tried = here(look);
        hoverEl(tried, true);
        await hand.pause(1500);
        hoverEl(tried, false);
        tried = null;
        const before = new Set(all(`${PALETTE} [data-ts-remove]`).map((c) => c.dataset?.tsRemove));
        // Counted as applied from the moment the click starts: cut during it, the look still comes off.
        applied = true;
        await hand.click(look);
        await hand.pause(1500);
        // The chip the click added: the new one, else the one named after the look.
        const name = key.split("|").slice(1).join("|");
        let chip = null;
        for (let i = 0; i < 20 && !chip; i++) {
          const chips = all(`${PALETTE} [data-ts-remove]`);
          chip = chips.find((c) => !before.has(c.dataset?.tsRemove)) ?? chips.find((c) => String(c.textContent ?? "").includes(name)) ?? null;
          if (!chip) await hand.pause(100);
        }
        if (!chip) return;
        await hand.click(`${PALETTE} [data-ts-remove="${attr(chip.dataset.tsRemove)}"]`);
        applied = false;
        await hand.pause(900);
      } finally {
        hoverEl(tried, false);
        // A run cut short whose step has begun again (Replay) or moved on leaves the screen and Aria to the later
        // run, which starts by taking any look off Aria.
        if (live()) {
          // Cut short after the click: the look comes off Aria again (a practice token).
          if (applied) await clearAria(ctx);
          await closeAriaHud(ctx, { palette: opened });
        }
      }
    });
  }),
  step("setup", "Tools → Tokenshade holds every library, grouped, with a live preview.", async (hand, ctx) => {
    await looksOn(ctx);
    if (!(await studioPage(hand, ctx))) return;
    for (const library of ["tokenshade-region", "tokenshade-custom", "travel", "tokenshade"]) {
      const tab = act("studio-library", `[data-library="${library}"]`);
      if (!(await waitFor(hand, tab, 10))) return;
      await hand.click(tab);
      await hand.pause(1000);
    }
    const groups = all(ws("details[data-studio-group]")).map((d) => d.dataset?.studioGroup).filter(Boolean);
    const shown = PRESET_GROUPS.filter((g) => firstIn(g));
    const second = groups[1] ?? shown[1];
    if (second) await pickIn(hand, second);
    await hand.pause(1200);
  }),
  step("setup", "Looks that follow the game react to hit points, height or the hour; the sliders try them.", async (hand, ctx) => {
    await looksOn(ctx);
    if (!(await studioPage(hand, ctx)) || !(await pickIn(hand, LIVE_GROUP))) return;
    const slider = ws('input[data-studio-live="hpLost"]');
    if (!(await waitFor(hand, slider, 10))) return;
    await hand.choose(slider, "0.8");
    await hand.pause(1500);
    await hand.choose(slider, "0");
    await hand.pause(1200);
  }),
  step("setup", "Apply to selected puts it on your tokens; Add to animation makes it a recipe stage.", async (hand, ctx, live) => {
    await looksOn(ctx);
    if (!(await studioPage(hand, ctx))) return;
    aim(ctx);
    const apply = act("studio-apply");
    if (!(await waitFor(hand, apply, 10))) return;
    let on = false;
    try {
      on = await applySelected(hand, ctx);
      if (on) {
        await hand.pause(2000);
        if (await waitFor(hand, act("studio-unapply"), 10)) { await hand.click(act("studio-unapply")); on = false; }
      }
    } finally {
      // Cut short: the look comes off Aria again (a practice token), unless a later run owns Aria by now.
      if (on && live()) await clearAria(ctx);
    }
    await point(hand, act("studio-add"));
    await hand.pause(900);
  }),
  step("setup", "Share codes pass a look on; Shuffle makes a new one.", async (hand, ctx) => {
    await looksOn(ctx);
    if (!(await studioPage(hand, ctx))) return;
    for (let i = 0; i < 2; i++) {
      if (!(await waitFor(hand, act("studio-shuffle"), 10))) return;
      await hand.click(act("studio-shuffle"));
      await hand.pause(1300);
    }
    if (!(await waitFor(hand, act("studio-import-open"), 10))) return;
    await hand.click(act("studio-import-open"));
    const box = ws('textarea[data-studio="import-text"]');
    if (!(await waitFor(hand, box, 10))) return;
    await point(hand, box);
    await hand.pause(900);
    if (here(act("studio-import-open"))) await hand.click(act("studio-import-open"));
  }),
  step("setup", "The layer editor builds a look from layers; Save as my preset keeps it.", async (hand, ctx) => {
    await looksOn(ctx);
    if (!(await studioPage(hand, ctx))) return;
    const editor = ws("details[data-fx-editor]");
    const el = await waitFor(hand, editor, 10);
    if (!el) return;
    if (!el.open) await hand.click(`${editor} > summary`);
    const add = `${editor} select[data-key="__add"]`;
    const select = await waitFor(hand, add, 10);
    const filter = select?.options ? [...select.options][1]?.value : undefined;
    if (filter) { await hand.choose(add, filter); await hand.pause(1400); }
    const name = ws('[data-fx-preset-name="studio"]');
    if (!(await waitFor(hand, name, 10))) return;
    await hand.type(name, "Practice look");
    const save = act("fx-preset-save", '[data-index="studio"]');
    if (!(await waitFor(hand, save, 10))) return;
    // Saved through the workspace's game.settings.set, which the tour's layer keeps on this screen.
    await hand.click(save);
    await hand.pause(1500);
  }),
  step("setup", "Travel looks join two tokens: a rope, a vine, a chain.", async (hand, ctx) => {
    await looksOn(ctx);
    if (!(await studioPage(hand, ctx, "travel"))) return;
    for (const style of TETHERS) {
      const row = act("studio-tether", `[data-style="${style}"]`);
      if (!(await waitFor(hand, row, 10))) return;
      await hand.click(row);
      await hand.pause(1500);
    }
    // Plays for everyone: only pointed at.
    await point(hand, act("studio-tether-canvas"));
    await hand.pause(700);
  }),
];

// ---- the practice field for the options: a scout (and a fire elemental), staged the same way every time
const SCOUT = { name: "Practice scout", x: 12, y: 11 };
const ELEMENTAL = { name: "Practice fire elemental", x: 14, y: 12 };
const LOOK_GROUND = "Animater practice look ground";
const GROUND = Object.freeze({ x: 1100, y: 1000, w: 300, h: 300 });
// What an option step frames with Aria and Brute beside the settings window (fieldBeside's focus, scene pixels): the
// scout's square, unless a step's demo plays on more (the look ground, the elemental's square, the red light). Seen
// live: the scout, made after the camera had framed the two tokens alone, sat at the edge of a 38 px field, and the
// looks on it were taken for nothing happening.
const square = (x, y) => ({ x: x * 100, y: y * 100, w: 100, h: 100 });
const ON_SCOUT = Object.freeze(square(SCOUT.x, SCOUT.y));
const TOUR_LIGHT = "tourLight";
const tokenNamed = (ctx, name) => [...(ctx.scene?.tokens ?? [])].find((t) => t.name === name) ?? null;
const statusId = () => {
  const list = statusList();
  return list.find((s) => s?.id === "frightened")?.id ?? list[0]?.id ?? null;
};
const hasStatus = (actor, id) => !!id && (actor?.statuses?.has?.(id) === true);
async function statusOn(actor) {
  const id = statusId();
  if (!id || hasStatus(actor, id) || !actor?.toggleStatusEffect) return;
  await tryDoc(() => actor.toggleStatusEffect(id, { active: true }));
}
async function statusOff(actor) {
  const id = statusId();
  if (!hasStatus(actor, id)) return;
  await tryDoc(() => (actor.decreaseCondition ? actor.decreaseCondition(id, { forceRemove: true }) : actor.toggleStatusEffect?.(id, { active: false })));
}
const refresh = async () => { try { await api()?.refreshPersistent?.(); } catch { /* shows on the next change */ } };
const hpOf = (actor) => actor?.system?.attributes?.hp ?? null;
async function setHp(actor, value) {
  if (!hpOf(actor) || !actor.update) return;
  await tryDoc(() => actor.update({ "system.attributes.hp.value": Math.max(0, Math.round(value)) }));
}
// Every option starts from the same quiet field: no weather, darkness 0, no tour lights or look ground, and the scout
// back on its square, unhurt, unlit, with no condition and no look applied.
async function stage(ctx) {
  const scene = ctx.scene;
  ctx.clock({ weather: CLEAR });
  if ((scene?.environment?.darknessLevel ?? 0) !== 0) await tryDoc(() => scene.update({ "environment.darknessLevel": 0 }));
  const lights = [...(scene?.lights ?? [])].filter((l) => l.flags?.[ID]?.[TOUR_LIGHT]).map((l) => l.id);
  if (lights.length) await tryDoc(() => scene.deleteEmbeddedDocuments("AmbientLight", lights));
  const ground = [...(scene?.regions ?? [])].filter((r) => r.name === LOOK_GROUND).map((r) => r.id);
  if (ground.length) await tryDoc(() => scene.deleteEmbeddedDocuments("Region", ground));
  const scout = tokenNamed(ctx, SCOUT.name);
  if (!scout) return;
  await statusOff(scout.actor);
  if (scout.light?.dim || scout.light?.bright) await tryDoc(() => scout.update({ light: { dim: 0, bright: 0, animation: { type: null } } }));
  if (scout.flags?.[ID]?.[APPLIED_FLAG]) await tryDoc(() => scout.unsetFlag(ID, APPLIED_FLAG));
  if (scout.x !== SCOUT.x * 100 || scout.y !== SCOUT.y * 100) await tryDoc(() => scout.update({ x: SCOUT.x * 100, y: SCOUT.y * 100 }, { animate: false }));
  const hp = hpOf(scout.actor);
  if (hp && Number.isFinite(hp.max) && hp.value !== hp.max) await setHp(scout.actor, hp.max);
}

// Each value in turn, `after` played after each set, then back to what it was (cut short, the value goes back
// straight through the layer, as the kit's values does).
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

// The demo pieces.
const aura = () => standIn("aura", "icons/svg/aura.svg", { subject: "source" });
// Effect lighting lights an effect whose art is a luminous key (a fire or lightning clip, effect-lights.mjs); the core
// art stands in where JB2A is missing (it plays, but lights nothing). The element colours the light and the tint.
const lit = (key, art) => ({ ...standIn("impact", art, { assets: [key, art] }), chosenElement: key === SPARK_KEY ? "electricity" : "fire" });
const fireHit = () => lit(FIRE_KEY, "icons/svg/fire.svg");
const sparkHit = () => lit(SPARK_KEY, "icons/svg/lightning.svg");
const fireArea = () => ({ ...standIn("template", "icons/svg/fire.svg", { assets: [FIRE_KEY, "icons/svg/fire.svg"] }), chosenElement: "fire" });
const lookAfter = (hand, recipe, ms = 2200) => async () => { play(recipe()); await hand.pause(ms); };
const scoutAims = (ctx) => aim(ctx, SCOUT.name, "Brute");
async function darkness(ctx, level) {
  if ((ctx.scene?.environment?.darknessLevel ?? 0) !== level) await tryDoc(() => ctx.scene.update({ "environment.darknessLevel": level }));
}
// A look applied on the scout straight in its flags (a practice token), and taken off again.
async function applyLook(scout, name, library = LIBRARY.TOKEN) {
  if (!scout?.setFlag) return;
  await tryDoc(() => scout.setFlag(ID, APPLIED_FLAG, withApplied(scout.flags?.[ID]?.[APPLIED_FLAG], { name, stage: studioStage(library, name) })));
}
const removeLook = async (scout) => { if (scout?.flags?.[ID]?.[APPLIED_FLAG]) await tryDoc(() => scout.unsetFlag(ID, APPLIED_FLAG)); };
// A "Follows the game" look put on the scout from the studio (Apply to selected tokens, the scout alone selected), else
// straight in its flags when the studio isn't there or another token is selected.
async function liveLook(hand, ctx, scout) {
  if (await studioPage(hand, ctx)) {
    scoutAims(ctx);
    if (practiceOnly(ctx) && (await pickIn(hand, LIVE_GROUP)) && (await waitFor(hand, act("studio-apply"), 10)) && (await applySelected(hand, ctx))) {
      await hand.pause(600);
      if (tokenNamed(ctx, SCOUT.name)?.flags?.[ID]?.[APPLIED_FLAG]) return;
    }
  }
  await applyLook(scout, FIRST_LIVE);
}
// Hurt, then healed, through the practice actor's hit points.
async function hurt(hand, scout) {
  const hp = hpOf(scout?.actor);
  if (!hp?.max) { await hand.pause(1500); return; }
  await setHp(scout.actor, hp.max * 0.25);
  await hand.pause(1800);
  await setHp(scout.actor, hp.max);
  await hand.pause(1000);
}

// An option step (tour-kit optionShow): the workspace a step before left open put away, the Look & light tab beside the
// field, looks on, the row's screen switch on, an extra's row on, the field staged and the scout there, then the camera
// on the tokens and the step's `focus` (the scout's square unless said) once the scout stands, and the demo on a clear
// field: every window hidden, the settings window too, peeking back only while the hand presses one of its switches
// (seen live: the studio, the settings, a region sheet and its palette stacked over the map while the look played).
// `prepare` runs before the field is cleared (a step that works in the studio or a region's panel first).
// A row's screen switch, as the settings window lists it (read when a step runs: the settings window imports the tour).
const localOf = (row) => SETTINGS_TABS.flatMap((t) => t.rows).find((r) => r.world === row)?.local ?? null;
const option = (row, field, demo, { explainOnly = false, prepare = null, focus = ON_SCOUT } = {}) => ({
  kind: "option", row, ...(field ? { field } : {}), ...(explainOnly ? { explainOnly: true } : {}),
  show: async (hand, ctx) => {
    const live = await begin(ctx);
    try {
      let scout = null;
      await optionShow(ctx, "look", { hand, focus, stage: async () => {
        await looksOn(ctx);
        const local = localOf(row);
        if (local && read(local) === false) await quietly(ctx, local, true);
        if (field && read(row) === false) await setting(hand, ctx, row, true);
        await stage(ctx);
        scout = await creature(ctx, SCOUT);
      } });
      aim(ctx);
      if (prepare) await prepare(hand, ctx, scout);
      await onCanvas(() => demo(hand, ctx, scout));
    } finally { if (live()) studioBack(ctx); }
  },
});

// Conditions on the scout: the conditions catalog on (lasting looks come from it), the status on, refreshed.
async function frightened(ctx, scout) {
  await conditionsOn(ctx);
  await statusOn(scout?.actor);
  await refresh();
}

const OPTIONS = [
  option("conditionLooks", null, async (hand, ctx, scout) => {
    await frightened(ctx, scout);
    await each(hand, ctx, "conditionLooks", ["jb2a", "tokenshade"], async () => { await refresh(); await hand.pause(2200); });
  }),
  option("conditionLooks", "conditionTransitions", async (hand, ctx, scout) => {
    await conditionsOn(ctx);
    await offOn(hand, ctx, "conditionTransitions", async () => {
      await statusOff(scout?.actor);
      await hand.pause(500);
      await statusOn(scout?.actor);
      await refresh();
      await hand.pause(2000);
    });
  }),
  option("subtleLasting", null, async (hand, ctx, scout) => {
    await frightened(ctx, scout);
    scoutAims(ctx);
    await offOn(hand, ctx, "subtleLasting", async () => { await refresh(); play(aura()); await hand.pause(2200); });
  }),
  option("auraStyle", null, async (hand, ctx) => {
    scoutAims(ctx);
    await each(hand, ctx, "auraStyle", ["tokenshade", "jb2a"], lookAfter(hand, aura, 2400));
  }),
  option("auraStyle", "auraAccentUnder", async (hand, ctx) => {
    await quietly(ctx, "auraStyle", "tokenshade");
    scoutAims(ctx);
    await offOn(hand, ctx, "auraAccentUnder", lookAfter(hand, aura, 2400));
  }),
  option("tokenshadeLive", null, async (hand, ctx, scout) => {
    await offOn(hand, ctx, "tokenshadeLive", () => hurt(hand, scout));
  }, { prepare: liveLook }),
  option("tokenshadeLive", "tokenshadeLightWeather", async (hand, ctx) => {
    ctx.clock({ weather: RAIN });
    await offAndOn(hand, ctx, "tokenshadeLightWeather", { off: 2200, on: 2600 });
  }, { prepare: liveLook }),
  option("weatherOnCreatures", null, async (hand, ctx) => {
    ctx.clock({ weather: RAIN });
    await values(hand, ctx, "weatherOnCreatures", [true, false], 2600);
  }),
  // PF2e's conditions have values (Frightened 2): raised twice. Elsewhere the switch is only shown.
  option("conditionValueLooks", null, async (hand, ctx, scout) => {
    const actor = scout?.actor;
    if (typeof actor?.increaseCondition !== "function") {
      await offAndOn(hand, ctx, "conditionValueLooks", { off: 900, on: 900 });
      return;
    }
    await conditionsOn(ctx);
    for (let i = 0; i < 2; i++) { await tryDoc(() => actor.increaseCondition(statusId() ?? "frightened")); await refresh(); await hand.pause(1400); }
    await offAndOn(hand, ctx, "conditionValueLooks");
  }),
  // The scout walks onto a patch of ground with a region look.
  // The ground made first, and where a GM gives it its look shown (the caption's "its right-click panel → Look"): its
  // panel's Look section, the Creatures inside choice pointed at, then closed, before the field is cleared.
  option("regionLooks", null, async (hand, ctx, scout) => {
    if (scout) {
      await tryDoc(() => scout.update({ x: (SCOUT.x - 3) * 100 }, { animate: false }));
      await hand.pause(700);
      await tryDoc(() => scout.update({ x: SCOUT.x * 100 }));
      await hand.pause(1800);
    }
    await offAndOn(hand, ctx, "regionLooks");
  }, { prepare: async (hand, ctx) => {
    const mine = current(ctx);
    let ground = [...(ctx.scene?.regions ?? [])].find((r) => r.name === LOOK_GROUND) ?? null;
    if (FIRST_REGION && !ground) {
      ground = (await tryDoc(() => ctx.scene.createEmbeddedDocuments("Region", [{
        name: LOOK_GROUND, shapes: [{ type: "rectangle", x: GROUND.x, y: GROUND.y, width: GROUND.w, height: GROUND.h }], flags: { [ID]: { [REGION_LOOK_FLAG]: FIRST_REGION } },
      }])))?.[0] ?? null;
    }
    await showMarking(hand, ctx, ground, { section: "look", control: 'select[aria-label="Animater look"]', at: { x: 1250, y: 1150 }, mine });
  }, focus: [GROUND, square(SCOUT.x - 3, SCOUT.y), ON_SCOUT] }),
  option("natureLooks", null, async (hand, ctx) => {
    await creature(ctx, ELEMENTAL);
    await hand.pause(1200);
    await offAndOn(hand, ctx, "natureLooks");
  }, { focus: [ON_SCOUT, square(ELEMENTAL.x, ELEMENTAL.y)] }),
  // Dark, with a red light beside the scout: a soft, flickering one (seen live, a plain dim 3 bright 1 light read as a
  // hard red disc beside a small token, not as a fire whose colour the scout catches).
  option("litBySurroundings", null, async (hand, ctx) => {
    await darkness(ctx, 0.8);
    await tryDoc(() => ctx.scene.createEmbeddedDocuments("AmbientLight", [{
      x: (SCOUT.x + 1.5) * 100, y: (SCOUT.y + 0.5) * 100,
      config: { dim: 3, bright: 1, color: "#ff3018", alpha: 0.35, attenuation: 0.85, luminosity: 0.5, animation: { type: "torch", speed: 3, intensity: 3 } },
      flags: { [ID]: { [TOUR_LIGHT]: true } },
    }]));
    await hand.pause(1200);
    await offAndOn(hand, ctx, "litBySurroundings");
  }, { focus: [ON_SCOUT, square(SCOUT.x + 1, SCOUT.y)] }),
  option("heldTorches", null, async (hand, ctx, scout) => {
    await torch(scout);
    await hand.pause(1000);
    await offAndOn(hand, ctx, "heldTorches");
  }),
  // Needs a system's Light effect on a creature.
  option("lightOrbs", null, (hand, ctx) => offAndOn(hand, ctx, "lightOrbs", { off: 900, on: 900 }), { explainOnly: true }),
  option("hideLightIcons", null, async (hand, ctx, scout) => {
    await torch(scout);
    await offAndOn(hand, ctx, "hideLightIcons");
  }),
  // Needs a sustained spell cast from another token.
  option("sustainThreads", null, (hand, ctx) => offAndOn(hand, ctx, "sustainThreads", { off: 900, on: 900 }), { explainOnly: true }),
  // A look put on and taken off after each choice, at once and slowly.
  option("tokenshadeBlend", null, async (hand, ctx, scout) => {
    await each(hand, ctx, "tokenshadeBlend", ["0", "1500"], async () => {
      await applyLook(scout, FIRST_LOOK);
      await hand.pause(2000);
      await removeLook(scout);
      await hand.pause(1800);
    });
  }),
  option("aurasOutsideCombat", null, async (hand, ctx) => {
    scoutAims(ctx);
    await each(hand, ctx, "aurasOutsideCombat", ["subtle", "hidden", "show"], lookAfter(hand, aura, 2200));
  }),
  option("effectLighting", null, async (hand, ctx) => {
    await darkness(ctx, 0.8);
    await offOn(hand, ctx, "effectLighting", lookAfter(hand, fireHit, 2400));
  }),
  option("effectLighting", "effectLightingDaylight", async (hand, ctx) => {
    await darkness(ctx, 0);
    await offOn(hand, ctx, "effectLightingDaylight", lookAfter(hand, fireHit, 2400));
  }),
  option("effectLighting", "effectLightAnimation", async (hand, ctx) => {
    await darkness(ctx, 0.8);
    await offOn(hand, ctx, "effectLightAnimation", lookAfter(hand, sparkHit, 2400));
  }),
  option("screenTint", null, (hand, ctx) => offOn(hand, ctx, "screenTint", lookAfter(hand, fireArea, 2400))),
  option("screenTint", "screenTintStrength", (hand, ctx) => each(hand, ctx, "screenTintStrength", [0.25, 2], lookAfter(hand, fireArea, 2400))),
];
// The scout carrying a torch: its own token light.
async function torch(scout) {
  if (!scout?.update) return;
  await tryDoc(() => scout.update({ light: { dim: 4, bright: 2, animation: { type: "torch" } } }));
}

export const TOKENSHADE_STEPS = Object.freeze([...SHOW, ...SETUP, ...OPTIONS].map((s) => Object.freeze(s)));
