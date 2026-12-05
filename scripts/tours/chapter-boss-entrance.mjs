// Chapter 10 of the welcome tour's Creatures, Boss entrance. Brute arrives the way he moves with his title card after
// him, then the Boss entrance panel from the Animater controls (ways in, energies, the six card looks), the crown on
// his token HUD, and the Creature showcase.
//
// Brute gets a practice NPC actor (ctx.doc): the panel, the crown and the showcase only take a creature. Every stage puts
// him back (tour-kit resetPracticeTokens drops the boss flags "Play for everyone" leaves, restoreCreatures), closes the
// panel and stops any entrance, so Back and Replay start from the same field. Previews play on this screen only; "Play
// for everyone" sends about the practice scene, which the tour mutes. The panel is a floating div, not a window: it goes
// to ctx.track as a closer that stops the entrance for everyone while the tour is still on (the stop send has no scene,
// and is muted only while touring), then closes the panel and lets go of the selection.
import {
  read, here, waitFor, point, quietly, tool, animaterControls, workspaceAt, workspaceOf, WORKSPACE, onCanvas, api,
  practiceCreature, practiceToken, restoreCreatures, resetPracticeTokens, selectOnly, releaseAll, tokenHud,
} from "./tour-kit.mjs";

const PANEL = ".animater-boss-panel";
const P = (sel) => `${PANEL} ${sel}`;
const MOVE = (k) => P(`button[data-bp-move="${k}"]`);
const ENERGY = (k) => P(`button[data-bp-energy="${k}"]`);
const FIELD = (k) => P(`[data-bp="${k}"]`);
const MORE = P("details.an-boss-more");
const PREVIEW = P("[data-bp-preview]"), PLAY = P("[data-bp-play]"), STOP = P("[data-bp-stop]"), CLOSE = P("[data-bp-close]");
const CROWN = '#token-hud [data-action="animater-boss"]';
const TOOL = "animaterBossEntrance";
// The six title card looks, in the panel's own order (held to BOSS_CARDS by the chapter's test).
export const DESIGNS = Object.freeze(["banner", "plate", "brush", "crest", "whisper", "portrait"]);
const act = (name, more = "") => `${WORKSPACE} [data-action="${name}"]${more}`;
const quiet = (what, error) => console.warn(`Animater | tour: a Boss entrance step went on without ${what}`, error);

// ---- the chapter's turns: Back and Replay start the next run while a cut-short one still sleeps in a pause; a run is
// stale once a later step of the same play has begun, and its late stop is skipped.
const turns = new WeakMap();
function begin(ctx) {
  const mine = (turns.get(ctx) ?? 0) + 1;
  turns.set(ctx, mine);
  return () => turns.get(ctx) === mine;
}
const current = new WeakMap();

const brute = (ctx) => practiceToken(ctx, "Brute");
// Each call on its own: one that throws (not a GM, no canvas) never keeps the next from running.
const attempt = (fn) => { try { fn(); } catch { /* nothing to stop */ } };
// The entrance on this screen stopped (a preview's arrival and card).
const stopHere = () => attempt(() => api()?.stopBossEntrance?.());
const closePanel = () => attempt(() => here(CLOSE)?.click?.());
const stopShowcase = () => attempt(() => workspaceOf()?.creatureShowcase?.stop?.());

// The panel's closer, tracked once per play before any way of opening it is tried (a panel that comes late still goes
// with the tour): the entrance stopped for everyone while still touring, the panel closed, nothing left selected.
const trackedPanel = new WeakSet();
function trackPanel(ctx) {
  if (trackedPanel.has(ctx)) return;
  trackedPanel.add(ctx);
  ctx.track?.({ close: () => { attempt(() => api()?.stopBossEntrance?.({ everyone: true })); closePanel(); attempt(releaseAll); } });
}

// Every step starts from the same field: Brute back with a practice NPC actor at full health and not a boss, no entrance
// playing, the panel closed, the showcase stopped and nothing selected.
async function stage(hand, ctx) {
  current.set(ctx, begin(ctx));
  attempt(() => api()?.stopBossEntrance?.({ everyone: true }));
  closePanel();
  stopShowcase();
  await resetPracticeTokens(ctx);
  await practiceCreature(ctx, "Brute");
  await restoreCreatures(ctx);
  releaseAll();
}

// A click only on something on screen: a click on a missing element would end the step.
async function clickIf(hand, sel, tries = 10) {
  if (!(await waitFor(hand, sel, tries))) return false;
  await hand.click(sel);
  return true;
}
// The panel's Title card fold open (a summary click shuts an open one).
async function openMore(hand) {
  const d = here(MORE);
  if (d && !d.open) await hand.click(`${MORE} > summary`);
}
// A panel box ticked or not, by the hand, only when it differs.
async function box(hand, field, on) {
  const el = here(FIELD(field));
  if (!el || el.checked === on) return;
  await openMore(hand);
  if (here(FIELD(field))) await hand.tick(FIELD(field));
}
// The card and the camera on, as a step expects them: a step cut short (Back, Replay) may have left one off.
async function cardAndCamera(hand) {
  await box(hand, "card", true);
  await box(hand, "camera", true);
}
// A tile or chip picked; one the map refuses (no water, no ceiling, underground) is only passed over.
async function pick(hand, sel) {
  const el = here(sel);
  if (!el) return false;
  if (el.disabled) { await point(hand, sel); await hand.pause(600); return false; }
  await hand.click(sel);
  return true;
}
// The panel's Preview, a look at the field, then its Stop. Cut short, the entrance on this screen stops anyway (only
// while no later step has begun: a late stop would cut the next step's entrance).
async function preview(hand, ctx, ms) {
  const mine = current.get(ctx);
  let done = false;
  try {
    if (!(await clickIf(hand, PREVIEW, 5))) { done = true; return; }
    await onCanvas(() => hand.pause(ms));
    if (here(STOP) && !here(STOP).disabled) await hand.click(STOP);
    done = true;
  } finally {
    if (!done && (mine?.() ?? true)) stopHere();
  }
}
// The panel open on its own: true once it is on screen.
const panelOpen = (hand) => waitFor(hand, PANEL, 20).then(Boolean);
// A stage, then the panel opened from the crown in the Animater controls for Brute, selected: true once it is on screen.
async function toolPanel(hand, ctx) {
  await stage(hand, ctx);
  const b = brute(ctx);
  if (!b) return false;
  // The tool shows only with its switch on.
  if (read("toolBossEntrance") === false) await quietly(ctx, "toolBossEntrance", true);
  trackPanel(ctx);
  selectOnly(b);
  await animaterControls(hand, TOOL);
  if (!(await clickIf(hand, tool(TOOL), 20))) return false;
  return panelOpen(hand);
}

// ---- the chapter
const SHOW = [
  { kind: "show", say: "Brute arrives the way he moves, and his title card follows.",
    show: async (hand, ctx) => {
      await stage(hand, ctx);
      const b = brute(ctx);
      if (!b) return;
      const mine = current.get(ctx);
      let done = false;
      try {
        // A local preview: nothing sent, nothing marked. Its promise ends with the card, so it is not awaited.
        try { Promise.resolve(api()?.bossEntrance?.(b.id, { card: true })).catch((e) => quiet("the entrance", e)); } catch (error) { quiet("the entrance", error); }
        await onCanvas(() => hand.pause(7000));
        done = true;
      } finally {
        if (!done && (mine?.() ?? true)) stopHere();
      }
    } },
];

const SETUP = [
  { kind: "setup", say: "The crown button in the Animater controls opens the <b>Boss entrance</b> panel for the selected creature.",
    show: async (hand, ctx) => {
      if (!(await toolPanel(hand, ctx))) return;
      await cardAndCamera(hand);
      await pick(hand, MOVE("burrow"));
      await pick(hand, ENERGY("fire"));
      await openMore(hand);
      if (here(FIELD("design"))) await hand.choose(FIELD("design"), "crest");
      if (here(FIELD("title"))) await hand.type(FIELD("title"), "Brute the Unbroken");
      await preview(hand, ctx, 7000);
    } },
  { kind: "setup", say: "Each way of arriving, and each energy, looks different.",
    show: async (hand, ctx) => {
      if (!(await toolPanel(hand, ctx))) return;
      await box(hand, "camera", true);
      // The arrival alone: no card between them.
      await box(hand, "card", false);
      for (const move of ["walk", "fly", "teleport", "incorporeal"]) {
        if (await pick(hand, MOVE(move))) await preview(hand, ctx, 2500);
      }
      for (const energy of ["cold", "void", "radiant"]) {
        if (await pick(hand, ENERGY(energy))) await preview(hand, ctx, 2500);
      }
      await box(hand, "card", true);
    } },
  { kind: "setup", say: "Six title card looks.",
    show: async (hand, ctx) => {
      if (!(await toolPanel(hand, ctx))) return;
      await box(hand, "card", true);
      // The card alone, without the camera moving between them.
      await box(hand, "camera", false);
      await openMore(hand);
      for (const design of DESIGNS) {
        if (!here(FIELD("design"))) return;
        await hand.choose(FIELD("design"), design);
        await preview(hand, ctx, 2200);
      }
    } },
  { kind: "setup", say: "The crown on a creature's token HUD opens the same panel. <b>Play for everyone</b> also makes it a boss, and in a tour only you see it.",
    show: async (hand, ctx) => {
      await stage(hand, ctx);
      const b = brute(ctx);
      if (!b) return;
      trackPanel(ctx);
      if (!(await tokenHud(hand, ctx, b))) return;
      if (!(await clickIf(hand, CROWN, 10))) return;
      if (!(await panelOpen(hand))) return;
      // The HUD would sit over Brute as he arrives.
      attempt(() => globalThis.canvas?.tokens?.hud?.close?.());
      await cardAndCamera(hand);
      const mine = current.get(ctx);
      let done = false;
      try {
        if (await clickIf(hand, PLAY, 5)) {
          await onCanvas(() => hand.pause(7000));
          if (here(STOP) && !here(STOP).disabled) await hand.click(STOP);
        }
        done = true;
      } finally {
        // Cut short, the entrance stops for everyone while the tour still mutes the send.
        if (!done && (mine?.() ?? true)) attempt(() => api()?.stopBossEntrance?.({ everyone: true }));
      }
      await clickIf(hand, CLOSE, 5);
    } },
  { kind: "setup", say: "The <b>Creature showcase</b> lists the scene's creatures and plays how each one moves.",
    show: async (hand, ctx) => {
      await stage(hand, ctx);
      const b = brute(ctx);
      if (!b) return;
      if (!(await workspaceAt(hand, ctx, "creature-showcase"))) return;
      const token = act("showcase-token", `[data-id="${b.id}"]`);
      // Brute's practice actor came after the showcase last looked at the scene.
      if (!(await waitFor(hand, token, 10)) && here(act("showcase-refresh"))) await hand.click(act("showcase-refresh"));
      if (!(await clickIf(hand, token, 20))) return;
      const mine = current.get(ctx);
      let done = false;
      try {
        if (await clickIf(hand, act("showcase-play"), 10)) {
          await onCanvas(() => hand.pause(4000));
          if (here(act("showcase-stop"))) await hand.click(act("showcase-stop"));
        }
        done = true;
      } finally {
        if (!done && (mine?.() ?? true)) stopShowcase();
      }
      // The panel's button tucks the workspace away until the panel closes.
      trackPanel(ctx);
      if (!(await clickIf(hand, act("boss-panel"), 10))) return;
      if (!(await panelOpen(hand))) return;
      await hand.pause(1500);
      await clickIf(hand, CLOSE, 5);
    } },
];

export const BOSS_ENTRANCE_STEPS = Object.freeze([...SHOW, ...SETUP].map((step) => Object.freeze(step)));
