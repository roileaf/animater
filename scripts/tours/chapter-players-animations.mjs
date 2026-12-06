// Chapter 8 of the welcome tour's Spells and attacks, Players' animations. The GM's list of player animations under
// Recipes, a player's own workspace, a review in the Studio, Revoke and Turn off, the finisher picks PF2e Combater adds,
// then the Player animations setting.
//
// Nobody real is used: a practice player (shell/tour-player.mjs) stands in for one while the tour runs, with one
// animation of its own kept in memory. Every [data-user] button the hand presses is the practice player's. The GM is
// seated as it (seatAsPlayer) to show a player's own workspace, and the seat is dropped again at the step's end, at the
// next step's start, by ctx.borrow and when the tour ends. An approval is the workspace's own write to playerApprovals
// through game.settings.set, which the tour layers (dropped when the tour ends, put back by Back and Replay); Player
// animations goes through ctx.set. Turn off is only pointed at.
//
// The GM's own workspace comes back as it was (tour-kit keepGmWorkspace: page, studio, drafts), and so does a review
// of a real player they had open (who, and the drafts set aside for it), once the tour has ended. Their drafts are set
// aside while the GM sits as the player or reviews the practice player (an unsaved draft would block Open in Studio, and
// would show as the player's own), and put back at the step's end or the next step's start.
import { PRACTICE_PLAYER_ID, seatAsPlayer, seatedAsPlayer } from "../shell/tour-player.mjs";
import { practiceFinisher } from "../ui/finisher-tour.mjs";
import { here, waitFor, point, quietly, read, values, settingsAside, workspaceAt, workspaceOf, WORKSPACE, enterStudio, onCanvas, withPeek, aim, fieldBeside, settingsEdge } from "./tour-kit.mjs";
import { recipeSurface } from "./chapter-recipe-studio.mjs";

const ws = (sel) => `${WORKSPACE} ${sel}`;
// A button of the practice player's row: the only [data-user] the hand ever presses.
const practice = (action) => ws(`[data-action="${action}"][data-user="${PRACTICE_PLAYER_ID}"]`);
const ROW = ws(`[data-review-row^="${PRACTICE_PLAYER_ID}:"]`);
const LIST = ws("[data-player-review]");
const BANNER = ws(".an-review-banner");
const banner = (action) => ws(`.an-review-banner [data-action="${action}"]`);
const page = (id) => ws(`[data-action="page"][data-page="${id}"]`);
const GM_PAGE = "gm-recipes";
const GM_CARD = ws('[data-action="select-gm-recipe"]');
const GM_COPY = ws('[data-action="gm-copy"]');

// ---- the chapter's turns. Back and Replay start the next run while a cut-short one still sleeps in a pause: a run
// counts as stale once a later step of the same play has begun, and its late put-back is skipped.
const turns = new WeakMap();
function begin(ctx) {
  const mine = (turns.get(ctx) ?? 0) + 1;
  turns.set(ctx, mine);
  return () => turns.get(ctx) === mine;
}

// ---- the GM's drafts set aside (one stash per window) and put back.
const asides = new WeakMap();
const ASIDE = ["drafts", "dirty", "selected", "page", "studio", "selectedGmRecipe"];
function aside(w) {
  if (asides.has(w)) return;
  asides.set(w, Object.fromEntries(ASIDE.map((k) => [k, w[k]])));
  try { w.stopEditorPreview?.(); } catch { /* stopped */ }
  Object.assign(w, { drafts: new Map(), dirty: new Set(), studio: false });
}
function putBack(w) {
  const was = asides.get(w);
  if (!was) return false;
  asides.delete(w);
  Object.assign(w, was);
  return true;
}
// A review open in the window ended as its Done button would: the drafts it set aside come back.
function leaveReview(w) {
  if (!w.host?.reviewing?.()) return false;
  try { w.host.review?.(null); } catch { /* not reviewing */ }
  const stash = w.reviewStash;
  if (stash) Object.assign(w, { drafts: stash.drafts ?? new Map(), dirty: stash.dirty ?? new Set(), selected: stash.selected });
  Object.assign(w, { reviewStash: null, studio: false });
  return true;
}
// What a step left on screen (a review, the seat, the GM's drafts set aside), undone: at every step's start, so a run
// cut short leaves nothing for the next. Doing it twice does nothing.
function tidy(w) {
  if (!w) return;
  let changed = leaveReview(w);
  if (seatedAsPlayer()) { seatAsPlayer(false); changed = true; }
  if (putBack(w)) changed = true;
  if (changed) { try { w.render?.(); } catch { /* closed */ } }
}

// The window as the GM had it, once per play (the first touch wins): whose review was open and the drafts set aside for
// it. Put back once the tour has ended (the seat is gone by then too; tour-kit puts back the page, studio and drafts).
const bases = new WeakMap();
function baseline(ctx, w) {
  let seen = bases.get(ctx);
  if (!seen) bases.set(ctx, seen = new WeakMap());
  if (seen.has(w)) return;
  const base = { reviewing: w.host?.reviewing?.()?.userId ?? null, reviewStash: w.reviewStash ?? null };
  seen.set(w, base);
  ctx.borrow?.(() => {
    seatAsPlayer(false);
    asides.delete(w);
    try { w.host?.review?.(base.reviewing); } catch { /* gone */ }
    if (workspaceOf() !== w) return;
    w.reviewStash = base.reviewStash;
    try { w.render?.(); } catch { /* closed */ }
  });
}
const known = (ctx, w) => !!w && !!bases.get(ctx)?.has(w);

// The workspace on `id`, tidied: what this play left on it goes first (so the page button is the GM's again), then
// after the first touch the GM's own review too, and the notice a step before left (seen live: "Previewed Practice
// player's ..." from the first step still over the player's own workspace in the next). The GM's own notice comes back
// with their workspace when the tour ends (tour-kit keepGmWorkspace).
async function open(hand, ctx, id) {
  const before = workspaceOf();
  if (known(ctx, before)) tidy(before);
  if (!(await workspaceAt(hand, ctx, id))) return null;
  const w = workspaceOf();
  if (!w) return null;
  baseline(ctx, w);
  tidy(w);
  if (w.message) { w.message = ""; try { w.render?.(); } catch { /* closed */ } }
  return w;
}

// The hand a step gets from the engine carries the surface; called directly (tests), the surface is added here.
const withSurface = (hand, ctx) => (hand.openSettings ? hand : { ...hand, ...recipeSurface(hand, ctx) });
const step = (kind, say, run, more = {}) => ({
  kind, say, ...more,
  show: async (hand, ctx) => run(more.surface ? withSurface(hand, ctx) : hand, ctx, begin(ctx)),
});

const SHOW = [
  step("show", "Players can make animations for their own characters; you approve them here.", async (hand, ctx) => {
    await quietly(ctx, "playerAccess", "approval");
    if (!(await open(hand, ctx, "recipes"))) return;
    if (!(await waitFor(hand, ROW, 20))) return;
    await point(hand, ROW);
    if (!(await waitFor(hand, practice("player-preview"), 10))) return;
    aim(ctx);
    // The click starts the preview (never awaited); it plays on the map with the windows over it hidden, the workspace
    // peeking back only for the press, and the camera on Aria and Brute across the whole map.
    await onCanvas(async () => {
      await fieldBeside(ctx, settingsEdge());
      await withPeek(practice("player-preview"), () => hand.click(practice("player-preview")));
      await hand.pause(2500);
    });
  }),
];

const SETUP = [
  step("setup", "This is the player's own workspace: your recipes to look at, and Copy to mine.", async (hand, ctx, live) => {
    const w = await open(hand, ctx, "recipes");
    if (!w) return;
    try {
      aside(w);
      seatAsPlayer(true);
      w.page = "recipes";
      w.render?.();
      if (!(await waitFor(hand, page(GM_PAGE), 20))) return;
      await hand.click(page(GM_PAGE));
      if (!(await waitFor(hand, GM_CARD, 20))) return;
      await hand.click(GM_CARD);
      // Pointed at only: a copy would be the practice player's (in memory), but the GM's window would open on it.
      if (await waitFor(hand, GM_COPY, 20)) { await point(hand, GM_COPY); await hand.pause(1500); }
    } finally {
      if (live()) tidy(w);
    }
  }),
  step("setup", "Open one to review it: approve, decline, or open it in the Studio.", async (hand, ctx, live) => {
    const w = await open(hand, ctx, "recipes");
    if (!w || !(await waitFor(hand, practice("player-open"), 20))) return;
    try {
      aside(w);
      w.render?.();
      if (!(await waitFor(hand, practice("player-open"), 20))) return;
      await hand.click(practice("player-open"));
      if (!(await waitFor(hand, BANNER, 20))) return;
      await point(hand, BANNER);
      // Already approved on a Replay: the banner then offers Revoke, not Approve.
      if (await waitFor(hand, banner("review-approve"), 10)) { await hand.click(banner("review-approve")); await hand.pause(1200); }
      if (await waitFor(hand, banner("review-done"), 10)) await hand.click(banner("review-done"));
    } finally {
      if (live()) tidy(w);
    }
  }),
  step("setup", "An approved animation can be revoked, or a player's turned off altogether.", async (hand, ctx, live) => {
    if (!(await open(hand, ctx, "recipes")) || !(await waitFor(hand, ROW, 20))) return;
    await point(hand, `${ROW} [data-action="player-decline"]`);
    await hand.pause(900);
    // Turn off shows with No approval needed: switched there for a look, then back.
    const was = read("playerAccess") ?? "approval";
    let done = false;
    try {
      await quietly(ctx, "playerAccess", "free");
      if (await waitFor(hand, practice("player-block"), 20)) { await point(hand, practice("player-block")); await hand.pause(1500); }
      await quietly(ctx, "playerAccess", was);
      done = true;
    } finally {
      if (!done && live()) { try { await quietly(ctx, "playerAccess", was); } catch { /* stopped: the layer drops it */ } }
    }
  }),
  step("setup", "With PF2e Combater, players also pick finishers for their strikes.", async (hand, ctx) => {
    if (!(await open(hand, ctx, "finishers"))) return;
    if (!enterStudio(ctx, "finishers", practiceFinisher("shattering"))) return;
    if (!(await waitFor(hand, ws(".an-studio"), 20))) return;
    await hand.openSettings();
    if (!(await waitFor(hand, ws("[data-finisher-players]"), 20))) return;
    await point(hand, ws("[data-finisher-players]"));
    await hand.pause(1500);
    await hand.closeSettings();
  }, { surface: recipeSurface, when: (env) => env.modules?.has?.("pf2e-combater") === true }),
];

const OPTIONS = [
  // The list beside the settings redraws with each value.
  step("option", undefined, async (hand, ctx) => {
    await open(hand, ctx, "recipes");
    await settingsAside(ctx, "automation");
    if (here(LIST)) await point(hand, LIST);
    await values(hand, ctx, "playerAccess", ["off", "free", "approval"]);
  }, { row: "playerAccess" }),
];

export const PLAYERS_ANIMATIONS_STEPS = Object.freeze([...SHOW, ...SETUP, ...OPTIONS].map((s) => Object.freeze(s)));
