// Chapter 9 of the welcome tour's Creatures, Combat drama. Aria strikes Brute until he falls, then the Damage showcase
// plays a hit the way a hurt player sees it, then every row of the Combat tab and its extras, each shown live.
//
// Aria and Brute get practice actors (ctx.doc), so their HP, statuses and resources can change: those documents go with
// the tour, and every stage puts both creatures back (tour-kit resetPracticeTokens, restoreCreatures), so Back and
// Replay start from the same field. A real HP drop runs the module's own path (kill cam, boss defeat, finisher), which
// only acts on the practice scene. A demo that calls an engine function itself (a hit or save reaction) plays only
// while its setting reads on, as the real hook would. The Damage showcase and the interface bleed preview play on this
// screen only. Settings go through ctx.set; option steps carry no `say` (their caption is the setting's own).
import { ID } from "../core/model.mjs";
import { Interrupted } from "../ui/tour-engine.mjs";
import { hitRecipe, deathRecipe } from "../engines/playback/damage-moments.mjs";
import { saveReaction } from "../systems/outcome.mjs";
import { markDefeated, defeatedStatusId } from "../engines/playback/defeated-look.mjs";
import {
  read, here, waitFor, point, control, quietly, setting, settingsAside, SETTINGS, workspaceAt, workspaceOf, WORKSPACE, onCanvas, appOf,
  practiceCreature, practiceToken, setHp, restoreCreatures, resetPracticeTokens, selectOnly, releaseAll, walk, playHere, STRIKE,
} from "./tour-kit.mjs";
import { optionStep } from "./tour-options.mjs";

// main.mjs's own 0 HP collapse (not exported there): the copy is held to its text by the chapter's test.
export const COLLAPSE = { id: "animater-collapse", name: "Dropped to 0 HP", trigger: "manual", stages: [{ stageId: "collapse", kind: "motion", motion: "collapse", subject: "source", duration: 1800, distance: 0.25, intensity: 0.8, assets: [] }] };

const TAB = "combat";
const ws = (sel) => `${WORKSPACE} ${sel}`;
const act = (name, more = "") => ws(`[data-action="${name}"]${more}`);
const SHOWCASE = ws(".an-damage-showcase");
const dmg = (key) => ws(`[data-damage="${key}"]`);
const KILL_CAM_PREVIEW = `${SETTINGS} [data-preview="killCam"]`;
const quiet = (what, error) => console.warn(`Animater | tour: a Combat drama step went on without ${what}`, error);

// Something optional that may not be there (another system, no canvas): Next, Back and Stop (Interrupted) still end
// the step, anything else is only noted.
async function safe(what, fn) {
  try { return await fn(); } catch (error) {
    if (error instanceof Interrupted) throw error;
    quiet(what, error);
    return undefined;
  }
}
// A click only on something on screen: a click on a missing element would end the step.
async function clickIf(hand, sel, tries = 10) {
  if (!(await waitFor(hand, sel, tries))) return false;
  await hand.click(sel);
  return true;
}
// A setting a demo changed, put back through the layer when Next, Back or Stop cut it short (never clicked back).
async function keeping(ctx, keys, fn) {
  const was = keys.map((key) => [key, read(key)]);
  let done = false;
  try { await fn(); done = true; } finally {
    if (!done) for (const [key, value] of was) if (value !== undefined) { try { await quietly(ctx, key, value); } catch { /* stopped: the layer restores it */ } }
  }
}
// Off with a look, then on with a look (`look(on)`), then back to what it was if it wasn't on.
async function offOn(hand, ctx, key, look) {
  await keeping(ctx, [key], async () => {
    const was = read(key);
    await setting(hand, ctx, key, false);
    await look(false);
    await setting(hand, ctx, key, true);
    await look(true);
    if (was === false) await setting(hand, ctx, key, false);
  });
}
// Each value with its own look, then back to what it was.
async function each(hand, ctx, key, list, look) {
  await keeping(ctx, [key], async () => {
    const was = read(key);
    for (const value of list) { await setting(hand, ctx, key, value); await look(value); }
    if (was !== undefined && was !== list.at(-1)) await setting(hand, ctx, key, was);
  });
}
// The settings window beside the field: the one window a canvas demo keeps on screen.
const keepers = () => [appOf(here(SETTINGS))].filter(Boolean);
const onField = (fn) => onCanvas(fn, { keep: keepers() });
// A setting turned on through the layer when it is not on already (a demo that depends on it).
async function ensure(ctx, key) {
  if (read(key) !== true) await quietly(ctx, key, true);
}

// ---- the chapter's turns: Back and Replay start the next run while a cut-short one still sleeps in a pause; a run is
// stale once a later step of the same play has begun, and its late put-back is skipped.
const turns = new WeakMap();
function begin(ctx) {
  const mine = (turns.get(ctx) ?? 0) + 1;
  turns.set(ctx, mine);
  return () => turns.get(ctx) === mine;
}
// The turn of the step running now, per play (set by the stage).
const current = new WeakMap();

// ---- the practice creatures
const brute = (ctx) => practiceToken(ctx, "Brute");
const aria = (ctx) => practiceToken(ctx, "Aria");
const stopLens = () => { try { workspaceOf()?.host?.stopLensPreview?.(); } catch { /* none playing */ } };
// Every step starts from the same field: both tokens back, Brute an NPC and Aria a PC with practice actors at full
// health, automatic play on (a real HP change plays only with it), nothing selected and no preview left playing.
async function stage(hand, ctx) {
  current.set(ctx, begin(ctx));
  stopLens();
  await resetPracticeTokens(ctx);
  await practiceCreature(ctx, "Brute");
  await practiceCreature(ctx, "Aria", { kind: "pc" });
  await restoreCreatures(ctx);
  await ensure(ctx, "automatic");
  releaseAll();
}
// Brute's health as a share of his maximum, through the real updateActor path.
const hurt = (ctx, left) => safe("Brute's health", () => setHp(brute(ctx)?.actor, left));
// A recipe an engine plays itself, gated as the real hook gates it: only while `key` reads on.
async function gated(key, recipe, context) {
  if (read(key) !== true || !recipe) return;
  await playHere(recipe, context);
}

// ---- the Damage showcase. The GM's own picks and fields are noted once per play at the first touch and come back when
// the tour ends (only a showcase still on screen).
const showcaseSeen = new WeakMap();
function noteShowcase(ctx) {
  const s = workspaceOf()?.damageShowcase;
  if (!s) return;
  let seen = showcaseSeen.get(ctx);
  if (!seen) showcaseSeen.set(ctx, seen = new WeakSet());
  if (seen.has(s)) return;
  seen.add(s);
  const was = { options: { ...s.options }, mine: s.mine, other: s.other };
  ctx.borrow?.(() => {
    const w = workspaceOf();
    if (w?.damageShowcase !== s) return;
    try { s.stop?.(); } catch { /* stopped */ }
    Object.assign(s, { options: { ...was.options }, mine: was.mine, other: was.other, woundLive: null });
    w.render?.();
  });
}
// The Damage showcase open on its page: its selector, else null.
async function showcase(hand, ctx) {
  if (!(await workspaceAt(hand, ctx, "damage-showcase"))) return null;
  if (!(await waitFor(hand, SHOWCASE, 20))) return null;
  noteShowcase(ctx);
  return SHOWCASE;
}
// The settings beside, and the Damage showcase moved to the left of them when the tour opened it.
async function lensAside(hand, ctx) {
  await settingsAside(ctx, TAB);
  const before = globalThis.foundry?.applications?.instances?.get?.("animater-workspace");
  const wasOpen = !!before?.rendered;
  const open = await showcase(hand, ctx);
  if (open && !wasOpen) {
    const w = globalThis.innerWidth ?? 1600, h = globalThis.innerHeight ?? 900;
    try { globalThis.foundry?.applications?.instances?.get?.("animater-workspace")?.setPosition?.({ left: 0, top: 60, width: Math.max(600, w - 580), height: h - 120 }); } catch { /* where it is */ }
  }
  return open;
}
// A showcase field set to a value (a checkbox ticked or not).
async function field(hand, key, value) {
  const el = await waitFor(hand, dmg(key), 10);
  if (!el) return;
  if (el.type === "checkbox") { if (el.checked !== value) await hand.tick(dmg(key)); } else if (String(el.value) !== String(value)) await hand.choose(dmg(key), String(value));
}
// Aria as the player's creature, Brute as the other one (both listed once they have actors).
async function pickPair(hand, ctx) {
  const a = aria(ctx), b = brute(ctx);
  if (!a || !b) return false;
  const mine = act("damage-pick", `[data-slot="mine"][data-id="${a.id}"]`), other = act("damage-pick", `[data-slot="other"][data-id="${b.id}"]`);
  if (!here(mine) && here(act("damage-refresh"))) await hand.click(act("damage-refresh"));
  if (!(await clickIf(hand, mine))) return false;
  return clickIf(hand, other);
}
// A showcase button pressed, then a look with the windows out of the way (the lens draws under the interface).
async function play(hand, action, ms, more = "") {
  // The sampler's buttons sit in a fold: opened, so the hand reaches them.
  const sampler = here(ws("details.an-dmg-sampler"));
  if (sampler && ["damage-hit", "damage-deal"].includes(action)) sampler.open = true;
  if (!(await clickIf(hand, act(action, more)))) return false;
  await onField(() => hand.pause(ms));
  return true;
}
// A lasting preview (the low-HP loop, the wounded view), stopped again however the step ends.
async function lasting(hand, ctx, start, stop, ms) {
  const mine = current.get(ctx);
  try {
    await play(hand, start, ms);
  } finally {
    if (mine?.() ?? true) {
      if (here(act(stop))) { try { await hand.click(act(stop)); } catch (error) { if (!(error instanceof Interrupted)) throw error; stopLens(); } } else stopLens();
    }
  }
}

// ---- the interface bleed preview (main.mjs previewBleed, Task 2): false when the switches or quality refuse it
const bleed = (o) => { try { return workspaceOf()?.host?.previewBleed?.(o) ?? false; } catch { return false; } };
const bleedLook = (hand, o, ms = 2400) => async () => { bleed({ ...o, ms }); await hand.pause(ms); };

// ---- the heroic resources on Aria's practice actor: a gain with the glow off, then one with it on
async function glow(hand, ctx, key, path, [offFrom, offTo], [onFrom, onTo]) {
  const actor = aria(ctx)?.actor;
  const write = (value) => safe("Aria's resource", () => actor?.update?.({ [path]: value }));
  await keeping(ctx, [key], async () => {
    const was = read(key);
    await setting(hand, ctx, key, false);
    await onField(async () => {
      await write(offFrom);
      await hand.pause(600);
      await write(offTo);
      await hand.pause(1800);
      await write(onFrom);
    });
    await setting(hand, ctx, key, true);
    await onField(async () => {
      await write(onTo);
      await hand.pause(2600);
    });
    if (was === false) await setting(hand, ctx, key, false);
  });
}

// ---- the practice combat in the Combat Tracker: made once a play (found again by its practice flag), with Aria and
// Brute in it. The GM's sidebar tab and viewed combat are noted once a play and put back when the tour ends.
const combats = new WeakMap();
async function practiceCombat(ctx) {
  const sceneId = ctx.scene?.id, me = globalThis.game?.user?.id;
  let combat = combats.get(ctx) ?? null;
  const all = globalThis.game?.combats;
  if (combat && all?.get && !all.get(combat.id)) combat = null;
  combat ??= all?.find?.((c) => c.flags?.[ID]?.practice && c.flags[ID].practiceOwner === me && (c.scene?.id ?? c.scene ?? c._source?.scene) === sceneId) ?? null;
  combat ??= await ctx.doc?.("Combat", { scene: sceneId, active: true });
  if (!combat) return null;
  combats.set(ctx, combat);
  const there = new Set([...(combat.combatants ?? [])].map((c) => c.tokenId));
  const join = [aria(ctx), brute(ctx)].filter((t) => t && !there.has(t.id)).map((t) => ({ tokenId: t.id, sceneId, actorId: t.actorId ?? t.actor?.id }));
  if (join.length) await safe("the combatants", () => combat.createEmbeddedDocuments?.("Combatant", join));
  return combat;
}
const trackers = new WeakSet();
const tabNow = () => { const s = globalThis.ui?.sidebar; return s?.tabGroups?.primary ?? s?.activeTab ?? null; };
function noteTracker(ctx) {
  if (trackers.has(ctx)) return;
  trackers.add(ctx);
  const sidebar = globalThis.ui?.sidebar, tracker = globalThis.ui?.combat;
  const tab = tabNow(), viewed = tracker?.viewed ?? null;
  ctx.borrow?.(() => {
    try { if (tracker && tracker.viewed !== viewed) { tracker.viewed = viewed; tracker.render?.(); } } catch { /* closed */ }
    try { if (tab && tabNow() !== tab) sidebar.changeTab?.(tab, "primary"); } catch { /* as it is */ }
  });
}
const BAR = ".combat-tracker-header .animater-flash-pick";
const HUD_BAR = ".animater-flash-hud";

// ---- the chapter
const SHOW = [
  { kind: "show", say: "Aria lands blow after blow; Brute staggers, bleeds and falls.",
    show: async (hand, ctx) => {
      await stage(hand, ctx);
      // A hit reaction plays only with its setting on.
      await ensure(ctx, "damageReactions");
      await onField(async () => {
        await playHere(STRIKE, { source: aria(ctx), targets: [brute(ctx)] });
        await hand.pause(900);
        await gated("damageReactions", hitRecipe("fire"), { source: brute(ctx), targets: [] });
        await hurt(ctx, 0.3);
        await hand.pause(1500);
        await hurt(ctx, 0);
        await hand.pause(4000);
      });
    } },
];

const SETUP = [
  { kind: "setup", say: "The <b>Damage showcase</b> plays a hit on your own screen, the way a hurt player sees it.",
    show: async (hand, ctx) => {
      await stage(hand, ctx);
      if (!(await showcase(hand, ctx))) return;
      await pickPair(hand, ctx);
      await field(hand, "damageType", "fire");
      await play(hand, "damage-hit", 3000);
      await play(hand, "damage-deal", 3000);
      await lasting(hand, ctx, "damage-wound-show", "damage-wound-stop", 2500);
    } },
];

const opt = (row, field, demo, more = {}) => optionStep(TAB, row, field, demo, { stage, ...more });
const explain = (row, field = null) => opt(row, field, async (hand) => { await point(hand, control(field ?? row)); await hand.pause(1500); }, { explainOnly: true });
// A lens option: the showcase beside the settings first.
const lens = (row, field, demo, more) => opt(row, field, async (hand, ctx) => { const open = await lensAside(hand, ctx); await demo(hand, ctx, open); }, more);
const bleedOpt = (field, demo) => opt("interfaceBleed", field, async (hand, ctx) => { await lensAside(hand, ctx); await demo(hand, ctx); });

const OPTIONS = [
  opt("damageReactions", null, (hand, ctx) => offOn(hand, ctx, "damageReactions", async (on) => {
    if (!on) return hand.pause(1500);
    await onField(async () => {
      for (const type of ["fire", "cold", "electricity"]) {
        await gated("damageReactions", hitRecipe(type), { source: brute(ctx), targets: [] });
        await hand.pause(1600);
      }
    });
  })),
  opt("saveReactions", null, (hand, ctx) => offOn(hand, ctx, "saveReactions", async (on) => {
    if (!on) return hand.pause(1500);
    await onField(async () => {
      for (const outcome of ["success", "criticalFailure"]) {
        await gated("saveReactions", saveReaction(outcome), { source: brute(ctx), targets: [] });
        await hand.pause(1600);
      }
    });
  })),
  opt("dramaticDeaths", null, (hand, ctx) => each(hand, ctx, "dramaticDeaths", [false, true], async (on) => {
    await onField(async () => {
      await playHere(on ? deathRecipe("fire", COLLAPSE) : COLLAPSE, { source: brute(ctx), targets: [] });
      await hand.pause(on ? 3200 : 2400);
    });
    // Brute stands again between the two.
    await resetPracticeTokens(ctx);
    await restoreCreatures(ctx);
  })),
  opt("woundedLooks", null, async (hand, ctx) => {
    await hurt(ctx, 0.25);
    // Under Player characters only, the practice NPC loses its look.
    await each(hand, ctx, "woundedLooks", ["all", "pcs", "off"], () => onField(() => hand.pause(2000)));
    await setting(hand, ctx, "woundedLooks", "all");
    // A badly hurt creature limps.
    await onField(async () => {
      const b = brute(ctx);
      if (b) await safe("Brute's walk", () => walk(b, 2, 0));
      await hand.pause(2400);
    });
  }),
  opt("defeatedLook", null, (hand, ctx) => each(hand, ctx, "defeatedLook", ["overlay", "icon", "effect"], async (mode) => {
    const actor = brute(ctx)?.actor;
    try {
      await onField(async () => {
        await safe("the Defeated status", () => markDefeated(actor, mode));
        await hand.pause(2000);
      });
    } finally {
      await safe("the Defeated status", () => actor?.toggleStatusEffect?.(defeatedStatusId(), { active: false }));
    }
  })),
  opt("bossPresence", null, async (hand, ctx) => {
    await safe("the boss flag", () => brute(ctx)?.update?.({ [`flags.${ID}.boss`]: true }));
    await offOn(hand, ctx, "bossPresence", async (on) => {
      await onField(async () => {
        await hurt(ctx, 0);
        await hand.pause(on ? 5000 : 3000);
      });
      if (!on) { await resetPracticeTokens(ctx); await safe("the boss flag", () => brute(ctx)?.update?.({ [`flags.${ID}.boss`]: true })); await restoreCreatures(ctx); }
    });
  }),
  opt("killCam", null, (hand, ctx) => offOn(hand, ctx, "killCam", async (on) => {
    await onField(async () => {
      await hurt(ctx, 0);
      await hand.pause(on ? 4500 : 2500);
    });
    if (!on) { await resetPracticeTokens(ctx); await restoreCreatures(ctx); }
  })),
  // The settings' Preview plays on the token you control, at the length set.
  opt("killCam", "killCamSeconds", async (hand, ctx) => {
    selectOnly(brute(ctx));
    try {
      await each(hand, ctx, "killCamSeconds", [1, 5], async (seconds) => {
        if (await clickIf(hand, KILL_CAM_PREVIEW)) await onField(() => hand.pause((seconds + 1) * 1000));
      });
    } finally { releaseAll(); }
  }),
  // Three hits in a row land harder; with it off, the fourth lands as the first did.
  opt("momentum", null, (hand, ctx) => each(hand, ctx, "momentum", [true, false], async (on) => {
    const strike = (n) => playHere(STRIKE, { source: aria(ctx), targets: [brute(ctx)], type: "attack", automatic: true, outcome: "success", id: `tour-momentum-${n}` });
    await onField(async () => {
      for (const n of on ? [1, 2, 3] : [4]) { await strike(n); await hand.pause(1500); }
    });
  })),
  opt("heroPointGlow", null, (hand, ctx) => glow(hand, ctx, "heroPointGlow", "system.resources.heroPoints.value", [0, 1], [1, 2])),
  opt("heroPointGlow", "mythicPointGlow", (hand, ctx) => glow(hand, ctx, "mythicPointGlow", "system.resources.mythicPoints.value", [0, 1], [0, 1]), { when: (env) => env.systemId === "pf2e" }),
  opt("inspirationGlow", null, (hand, ctx) => glow(hand, ctx, "inspirationGlow", "system.attributes.inspiration", [false, true], [false, true])),
  opt("hopeGlow", null, (hand, ctx) => glow(hand, ctx, "hopeGlow", "system.resources.hope.value", [0, 1], [1, 2])),
  opt("victoryGlow", null, (hand, ctx) => glow(hand, ctx, "victoryGlow", "system.hero.victories", [0, 1], [1, 2])),
  // The showcase's previews read this screen's switch: both off, nothing; both on, a critical hit.
  lens("lensBlood", null, async (hand, ctx) => {
    await keeping(ctx, ["lensBlood", "lensBloodLocal"], async () => {
      await setting(hand, ctx, "lensBlood", false);
      await quietly(ctx, "lensBloodLocal", false);
      await play(hand, "damage-hit", 1800);
      await setting(hand, ctx, "lensBlood", true);
      await quietly(ctx, "lensBloodLocal", true);
      await field(hand, "crit", true);
      await field(hand, "share", 0.6);
      await play(hand, "damage-hit", 3000);
    });
  }),
  lens("lensBlood", "lensBloodAmount", async (hand, ctx) => {
    // The showcase follows the saved amount.
    if (here(act("damage-amount", '[data-value="saved"]'))) await hand.click(act("damage-amount", '[data-value="saved"]'));
    await each(hand, ctx, "lensBloodAmount", ["heavy", "subtle", "none"], () => play(hand, "damage-hit", 2600));
  }),
  explain("lensBlood", "lensWho"),
  explain("lensBlood", "lensWhoLocal"),
  explain("lensBlood", "lensReach"),
  lens("lensBlood", "lensDuration", async (hand, ctx) => {
    // This screen's own length would win over the table's.
    if (Number(read("lensDurationLocal")) > 0) await quietly(ctx, "lensDurationLocal", 0);
    await each(hand, ctx, "lensDuration", [2, 8], (seconds) => play(hand, "damage-hit", Math.min(8, seconds) * 1000));
  }),
  lens("lensBlood", "lensDurationLocal", (hand, ctx) => each(hand, ctx, "lensDurationLocal", [2, 8], (seconds) => play(hand, "damage-hit", Math.min(8, seconds) * 1000))),
  lens("lensBlood", "lensTunnel", async (hand, ctx) => {
    await field(hand, "share", 0.6);
    await offOn(hand, ctx, "lensTunnel", () => play(hand, "damage-hit", 2600));
  }),
  lens("lensBlood", "lensHeartbeat", async (hand, ctx) => {
    await field(hand, "lowHp", 0.15);
    await offOn(hand, ctx, "lensHeartbeat", () => lasting(hand, ctx, "damage-linger-start", "damage-linger-stop", 2500));
  }),
  lens("lensBlood", "lensWounded", async (hand, ctx) => {
    await field(hand, "woundHp", 20);
    await offOn(hand, ctx, "lensWounded", () => lasting(hand, ctx, "damage-wound-show", "damage-wound-stop", 2000));
  }),
  // Its blow needs JB2A; without it only the blood lands.
  lens("lensBlood", "lensFriendHit", async (hand, ctx, open) => {
    try {
      if (open) await pickPair(hand, ctx);
      await offOn(hand, ctx, "lensFriendHit", () => play(hand, "damage-friend", 3000));
    } finally { releaseAll(); }
  }),
  lens("lensEffects", null, async (hand, ctx) => {
    await keeping(ctx, ["lensEffects", "lensEffectsLocal"], async () => {
      const hits = async () => { for (const type of ["fire", "cold", "electricity"]) { await field(hand, "damageType", type); await play(hand, "damage-hit", 2000); } };
      await setting(hand, ctx, "lensEffects", false);
      await quietly(ctx, "lensEffectsLocal", false);
      await play(hand, "damage-hit", 1800);
      await setting(hand, ctx, "lensEffects", true);
      await quietly(ctx, "lensEffectsLocal", true);
      await hits();
    });
  }),
  bleedOpt(null, (hand, ctx) => offOn(hand, ctx, "interfaceBleed", bleedLook(hand, { hurt: 0.8 }))),
  bleedOpt("interfaceBleedStrength", (hand, ctx) => each(hand, ctx, "interfaceBleedStrength", [0.4, 1.5], bleedLook(hand, { hurt: 0.8 }))),
  bleedOpt("bleedChatReadable", (hand, ctx) => offOn(hand, ctx, "bleedChatReadable", bleedLook(hand, { hurt: 0.8, from: "right", heavy: true }))),
  ...["bleedEdge", "bleedGlass", "bleedDrain", "bleedBeat", "bleedTunnel", "bleedShudder"].map((key) => bleedOpt(key, (hand, ctx) => offOn(hand, ctx, key, bleedLook(hand, { hurt: 0.85 })))),
  // A hidden roll's save plays the neutral reaction only with this on (its own setting on too).
  opt("hidePrivateResults", null, async (hand, ctx) => {
    await ensure(ctx, "saveReactions");
    await each(hand, ctx, "hidePrivateResults", [false, true], (on) => onField(async () => {
      await gated("saveReactions", saveReaction(on ? "hidden" : "failure"), { source: brute(ctx), targets: [] });
      await hand.pause(2000);
    }));
  }),
  // The ⚡ bar in the Encounter tab, shown and hidden; the sidebar tab put back.
  opt("flashTrackerMenus", null, async (hand, ctx) => {
    const mine = current.get(ctx);
    const combat = await practiceCombat(ctx);
    noteTracker(ctx);
    const tab = tabNow(), tracker = globalThis.ui?.combat;
    try {
      await safe("the Combat Tracker", async () => {
        if (tracker && combat) tracker.viewed = combat;
        globalThis.ui?.sidebar?.changeTab?.("combat", "primary");
        await tracker?.render?.();
      });
      await offOn(hand, ctx, "flashTrackerMenus", async (on) => {
        await safe("the Combat Tracker", () => tracker?.render?.());
        if (on) await waitFor(hand, `${BAR}, ${HUD_BAR}`, 15);
        await point(hand, here(BAR) ? BAR : HUD_BAR);
        await hand.pause(1500);
      });
    } finally {
      if ((mine?.() ?? true) && tab && tabNow() !== tab) { try { globalThis.ui?.sidebar?.changeTab?.(tab, "primary"); } catch { /* as it is */ } }
    }
  }),
  explain("waitForDice"),
  explain("daggerheartDualityAccent"),
];

export const COMBAT_DRAMA_STEPS = Object.freeze([...SHOW, ...SETUP, ...OPTIONS].map((step) => Object.freeze(step)));
