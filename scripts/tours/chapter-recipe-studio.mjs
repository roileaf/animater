// Chapter 2 of the welcome tour's Spells and attacks, Recipe Studio. Part A: a practice recipe played on the map, then
// the recipe list's New and Import, and the studio itself: its tracks, clips (drag, trim, the right-click menu, +),
// a stage's Type, random variants, Essentials and the inspector's tabs. Part B: token motion (Push and Pull, a keyframed
// path, fragments), the Recipe settings (trigger, teleport, the item drop), a recipe card's right-click menu and Local
// preview.
//
// Everything happens on a practice draft (id tour-practice, which the workspace never saves, duplicates or deletes),
// entered through the kit's enterStudio: the GM's own studio (drafts, page, selection) is saved once per play and put
// back when the tour ends, and the draft is held for Back and Replay. New and Import are only opened and cancelled: a
// chooser's draft has an id Save would write, and Import is reviewed, never confirmed. Share, macro and Play at table
// are only pointed at. Nothing here is a setting.
import { validateRecipe } from "../core/model.mjs";
import { encodeShareCode } from "../core/recipe-share.mjs";
import { center } from "../ui/tour-engine.mjs";
import { TOUR_PRACTICE_ID, studioSurface, SEL, kfDot, kfDiamond } from "../ui/finisher-tour.mjs";
import { doc, here, waitFor, point, workspaceAt, workspaceOf, WORKSPACE, enterStudio, previewRecipe, onCanvas, withPeek, aim, fieldBeside, settingsEdge } from "./tour-kit.mjs";

const ws = (sel) => `${WORKSPACE} ${sel}`;
const act = (name, more = "") => ws(`[data-action="${name}"]${more}`);
const inspector = (sel) => ws(`[data-inspector] ${sel}`);
const TABS = ["look", "motion", "place", "time"];
const tab = (id) => inspector(`button[data-action="inspector-tab"][data-tab="${id}"]`);
const bar = (i) => ws(`[data-tl-bar="${i}"]`);
const trim = (i) => ws(`[data-tl-resize="${i}"]`);
const clipItem = (action, i) => ws(`[data-menu="clip"] [data-action="${action}"][data-index="${i}"]`);
const track = (action, id) => ws(`button[data-action="${action}"][data-st-track="${id}"]`);

// The practice recipe: an ember bolt, each stage after the one before. Frozen: the studio edits a copy of it.
export const PRACTICE = Object.freeze(validateRecipe({
  id: TOUR_PRACTICE_ID, name: "Practice: ember bolt", trigger: "manual",
  stages: [
    { stageId: "cast", kind: "cast", subject: "source", assets: ["icons/svg/fire.svg"], duration: 600 },
    { stageId: "bolt", kind: "projectile", assets: ["icons/svg/fire.svg"], duration: 700, startMode: "after", afterStage: "cast", startRef: "cast", timingAnchor: "end", startOffset: 0 },
    { stageId: "burst", kind: "impact", subject: "targets", assets: ["icons/svg/explosion.svg"], duration: 900, startMode: "after", afterStage: "bolt", startRef: "bolt", timingAnchor: "end", startOffset: 0 },
  ],
}));
const practiceCopy = () => structuredClone(PRACTICE);

// ---- the studio's hand
// The recipe-settings fields (the dialog the ⚙ chip opens), as the Recipe settings markup names them.
const RECIPE_FIELDS = new Set(["enabled", "description", "trigger", "heroic", "matchScope", "match", "lasting", "stateDamageType", "flash",
  "teleport", "teleportRange", "teleportAdjacent", "teleportStyle", "teleportScale", "teleportTint", "teleportBelow", "weaponMode", "category", "color"]);
// The finisher tours' studio hand, on whichever workspace is open when it is used (the step's hand is made before its
// show opens the workspace, and the GM may close and reopen it). Its find reveals what is not on screen yet: a recipe
// field opens Recipe settings, a stage field opens each inspector tab in turn until it shows.
export function recipeSurface(hand) {
  const studio = () => studioSurface(workspaceOf() ?? { root: doc() }, hand);
  const find = async (selector) => {
    const el = here(selector);
    if (el) return el;
    const field = /data-field="([\w.]+)"/.exec(selector)?.[1];
    if (field && (RECIPE_FIELDS.has(field) || field.startsWith("finisher."))) {
      await studio().openSettings();
      return waitFor(hand, selector, 10);
    }
    for (const id of TABS) {
      if (!here(tab(id))) continue;
      await hand.click(tab(id));
      const found = await waitFor(hand, selector, 5);
      if (found) return found;
    }
    return null;
  };
  return {
    openSettings: () => studio().openSettings(),
    closeSettings: () => studio().closeSettings(),
    pathPoint: (x, y) => studio().pathPoint(x, y),
    keyframeHandle: (i) => studio().keyframeHandle(i),
    diamond: (i) => studio().diamond(i),
    dragKeyframe: (i, x, y) => studio().dragKeyframe(i, x, y),
    pointAt: (selector) => studio().pointAt(selector),
    scrubTo: (ms) => studio().scrubTo(ms),
    find,
  };
}
// The hand a step gets from the engine carries the surface; called directly (tests), the surface is added here.
const withSurface = (hand, ctx) => (hand.scrubTo ? hand : { ...hand, ...recipeSurface(hand, ctx) });

// ---- what the window shows but no recipe holds: the inspector tab, muted and soloed tracks, the New chooser, the
// Import dialog. Captured once per play (the first capture wins), so a cut-short step's late finally, landing after
// the next step began, puts back the same value; the GM's own come back when the tour ends.
const baselines = new WeakMap();
const copyOf = (v) => (v instanceof Set ? new Set(v) : v);
function baseline(ctx, w, key, fallback) {
  let seen = baselines.get(ctx);
  if (!seen) baselines.set(ctx, seen = new Map());
  if (!seen.has(key)) seen.set(key, copyOf(w[key] ?? fallback));
  return seen.get(key);
}
const same = (a, b) => (a instanceof Set || b instanceof Set ? JSON.stringify([...(a ?? [])].sort()) === JSON.stringify([...(b ?? [])].sort()) : a === b);
// The window's own view put back to its baseline, and redrawn when anything changed.
function viewBack(ctx, w, keys) {
  if (!w || workspaceOf() !== w) return;
  let changed = false;
  for (const key of keys) {
    const was = baseline(ctx, w, key);
    if (same(w[key], was)) continue;
    w[key] = copyOf(was);
    changed = true;
  }
  if (changed) { try { w.render?.(); } catch { /* closed */ } }
}
async function keepView(ctx, w, keys, fn) {
  try { return await fn(); } finally { viewBack(ctx, w, keys); }
}
const VIEW = { inspectorTab: undefined, studioMuted: undefined, studioSolo: undefined, newChooser: false, pendingImport: null };
// The view noted the first time a play touches the workspace, and put back with it after the tour.
const noted = new WeakMap();
function noteView(ctx, w) {
  let seen = noted.get(ctx);
  if (!seen) noted.set(ctx, seen = new WeakSet());
  if (seen.has(w)) return;
  seen.add(w);
  for (const [key, fallback] of Object.entries(VIEW)) baseline(ctx, w, key, fallback);
  ctx.borrow?.(() => viewBack(ctx, w, Object.keys(VIEW)));
}

// ---- the practice draft in the studio
const isPractice = () => {
  const w = workspaceOf();
  return w?.selected === TOUR_PRACTICE_ID && w.page === "recipes" && (w.isStudio?.() ?? !!w.studio);
};
// The workspace this play put the practice draft in.
const entered = new WeakMap();
// The practice draft open on the recipes page: in the studio, or (`list`) with the studio closed on the recipe list.
// Entered once and kept while it is still there, so the steps build on each other (Back and Replay put the draft back
// through the held snapshot); entered afresh when the GM or a Back moved the window elsewhere.
async function practice(hand, ctx, { list = false } = {}) {
  const was = workspaceOf();
  if (was) noteView(ctx, was);
  const ours = was && entered.get(ctx) === was && was.page === "recipes" && was.drafts?.has?.(TOUR_PRACTICE_ID);
  if (!(ours && (list || isPractice()))) {
    if (!(await workspaceAt(hand, ctx, "recipes"))) return null;
    const w = workspaceOf();
    if (!w) return null;
    noteView(ctx, w);
    if (!enterStudio(ctx, "recipes", practiceCopy())) return null;
    entered.set(ctx, w);
  }
  const w = workspaceOf();
  if (!w) return null;
  if (list) {
    if (w.studio && here(act("studio-close"))) await hand.click(act("studio-close"));
    return (await waitFor(hand, act("new"), 20)) ? w : null;
  }
  return (await waitFor(hand, ws(".an-studio"), 20)) ? w : null;
}
// The workspace's notice line cleared as a step begins, as enterStudio clears it on entering: seen live, "Stage deleted.
// Save recipe to apply." from the right-click step stayed on through the steps after it, down to the recipe list.
function quiet(w) {
  if (!w?.message) return;
  w.message = "";
  try { w.render?.(); } catch { /* closed */ }
}
const studioStep = (say, body) => ({
  kind: "setup", say, surface: recipeSurface,
  show: async (hand, ctx) => { const w = await practice(hand, ctx); if (w) { quiet(w); await body(withSurface(hand, ctx), ctx, w); } },
});
const listStep = (say, body) => ({
  kind: "setup", say, surface: recipeSurface,
  show: async (hand, ctx) => { const w = await practice(hand, ctx, { list: true }); if (w) { quiet(w); await body(hand, ctx, w); } },
});

// ---- small moves
const stageCount = () => workspaceOf()?.recipe?.()?.stages?.length ?? 0;
// A press, a look, and pressed again.
async function twice(hand, sel, ms = 900) {
  if (!here(sel)) return;
  await hand.click(sel);
  await hand.pause(ms);
  if (await waitFor(hand, sel, 10)) await hand.click(sel);
}
// A select set only to a value it offers (a stage's Type list depends on its track).
async function chooseIf(hand, sel, value) {
  const el = await waitFor(hand, sel, 10);
  if (!el) return false;
  if (el.options && ![...el.options].some((o) => o.value === value)) return false;
  await hand.choose(sel, value);
  return true;
}
// A clip dragged sideways by dx pixels. The timeline hears the moves on the bar; a drag cut short ends in pointercancel,
// so the clip stays where the restored draft has it.
async function dragBy(hand, sel, dx, receiverSel = sel) {
  const el = await waitFor(hand, sel, 10);
  if (!el) return;
  const c = center(el);
  await hand.drag(el, { x: c.x + dx, y: c.y }, 1200, { receiver: here(receiverSel) ?? el, cancel: "pointercancel" });
}
// A clip selected the way a hand does it: pressed and let go where it is (the timeline's own press on a bar).
async function selectBar(hand, i) {
  const el = await waitFor(hand, bar(i), 10);
  if (!el) return false;
  await hand.drag(el, center(el), 300, { receiver: el, cancel: "pointercancel" });
  return true;
}
// A plain event with the pointer's place: the real constructor when there is one, else Event with the fields (tests).
function mouse(type, fields) {
  if (globalThis.MouseEvent) return new MouseEvent(type, { bubbles: true, cancelable: true, ...fields });
  return Object.assign(new Event(type, { bubbles: true, cancelable: true }), fields);
}
// A clip's right-click menu: the hand presses the clip, which hears a contextmenu there. The menu, or null.
async function clipMenu(hand, i, opened) {
  const el = await waitFor(hand, bar(i), 10);
  if (!el) return null;
  await point(hand, bar(i));
  const c = center(el);
  (here(bar(i)) ?? el).dispatchEvent(mouse("contextmenu", { clientX: c.x, clientY: c.y, button: 2 }));
  const menu = await waitFor(hand, ws('[data-menu="clip"]'), 10);
  if (menu) opened.add(menu);
  return menu;
}
// Menus a step opened go however it ends (an item click closes its own); only those, so a late finally never closes
// one the next step opened.
async function menus(fn) {
  const opened = new Set();
  try { return await fn(opened); } finally { for (const m of opened) { try { m.remove?.(); } catch { /* gone */ } } }
}
// The monitor's ▶, stopped however the step ends.
async function playMonitor(hand, ms) {
  try {
    await hand.click(ws(SEL.play));
    await hand.pause(ms);
  } finally {
    if (workspaceOf()?.studioPlaying) here(act("studio-stop"))?.click?.();
  }
}
// The share code put in the box as a paste would (thousands of characters: typing them would take minutes).
async function paste(hand, sel, text) {
  const el = await point(hand, sel);
  if (!el) return;
  el.value = text;
  for (const type of ["input", "change"]) el.dispatchEvent?.(new Event(type, { bubbles: true }));
  await hand.pause(600);
}

// ---- part B's moves
const MOTION = inspector('select[data-field="motion"]');
const field = (key, tag = "") => inspector(`${tag}[data-field="${key}"]`);
const recipeField = (key, tag = "") => ws(`${SEL.settings} ${tag}[data-field="${key}"]`);
const motionIndex = () => (workspaceOf()?.recipe?.()?.stages ?? []).findIndex((s) => s.kind === "motion");
// The draft's motion stage, selected: the one a step before added (Back and Replay put the draft back as it was before
// the step, so it is never added twice), else a new one from the Token motion track's +.
async function motionStage(hand) {
  const i = motionIndex();
  if (i >= 0) return workspaceOf()?.stageIndex === i || selectBar(hand, i);
  const add = track("studio-add", "motion");
  if (!(await waitFor(hand, add, 10))) return false;
  await hand.click(add);
  await hand.pause(700);
  return true;
}
// A select's nth offered value (disabled ones skipped: a teleport look whose module is missing); `fallback` when the
// element shows no options (tests).
async function chooseNth(hand, sel, n, fallback) {
  const el = await waitFor(hand, sel, 10);
  if (!el) return null;
  const value = el.options ? [...el.options].filter((o) => !o.disabled)[n]?.value : fallback;
  if (value === undefined) return null;
  await hand.choose(sel, value);
  return value;
}
// A stage field on whichever inspector tab holds it, pointed at.
async function pointField(hand, sel) {
  if (!here(sel)) {
    for (const id of TABS) {
      if (!here(tab(id))) continue;
      await hand.click(tab(id));
      if (await waitFor(hand, sel, 5)) break;
    }
  }
  return point(hand, sel);
}
// Recipe settings open, and its dialog on screen; false when it never came.
async function settingsOpen(hand) {
  await hand.openSettings();
  return !!(await waitFor(hand, ws(SEL.settings), 20));
}
// The motion stage deleted from its clip's right-click menu.
async function deleteMotion(hand) {
  await menus(async (opened) => {
    const i = motionIndex();
    if (i < 0 || !(await clipMenu(hand, i, opened))) return;
    await hand.pause(500);
    await hand.click(clipItem("studio-del-stage", i));
  });
}
// A key pressed on one element only: no bubbling, so neither Foundry's window listeners (closing windows on Esc) nor
// the workspace's own hear it.
function keyOn(el, key) {
  const fields = { key, bubbles: false, cancelable: true };
  const e = globalThis.KeyboardEvent ? new KeyboardEvent("keydown", fields) : Object.assign(new Event("keydown", fields), { key });
  el.dispatchEvent?.(e);
}

// ---- the chapter
const SHOW = [
  {
    kind: "show", say: "A recipe is a short film of stages: a cast, a bolt and a burst, played on the map.", surface: recipeSurface,
    show: async (hand, ctx) => {
      aim(ctx);
      await onCanvas(async () => {
        // The camera on Aria and Brute across the whole map (no settings window in this chapter): the cast on her, the
        // bolt between them and the burst on him all in view.
        await fieldBeside(ctx, settingsEdge());
        void previewRecipe(practiceCopy());
        await hand.pause(2600);
      });
      if (!(await practice(hand, ctx))) return;
      await playMonitor(hand, 2600);
    },
  },
];

const SETUP = [
  listStep("New starts from an action, a lasting effect or a starter.", async (hand, ctx, w) => {
    await keepView(ctx, w, ["newChooser"], async () => {
      const chooser = (sel) => ws(`[data-modal="new"] ${sel}`);
      await hand.click(act("new"));
      if (!(await waitFor(hand, chooser('[data-action="new-action"]'), 20))) return;
      // A chooser's draft has a new id that Save would write: only pointed at.
      await point(hand, chooser('[data-action="new-action"]'));
      if (here(chooser('[data-action="new-lasting"]'))) await point(hand, chooser('[data-action="new-lasting"]'));
      await point(hand, chooser('[data-action="new-template"]'));
      await hand.pause(700);
      await hand.click(chooser('[data-action="new-cancel"]'));
    });
  }),
  listStep("Import takes a share code or a file of recipes.", async (hand, ctx, w) => {
    await keepView(ctx, w, ["pendingImport"], async () => {
      const dialog = (sel) => ws(`[data-modal="import"] ${sel}`);
      await hand.click(act("import"));
      if (!(await waitFor(hand, dialog("textarea[data-import]"), 20))) return;
      await paste(hand, dialog("textarea[data-import]"), encodeShareCode([PRACTICE]));
      // Review reads the code and says what it holds; Import reviewed recipes is never pressed.
      await hand.click(dialog('[data-action="review-import"]'));
      await hand.pause(1800);
      if (await waitFor(hand, dialog('[data-action="cancel-import"]'), 10)) await hand.click(dialog('[data-action="cancel-import"]'));
    });
  }),
  studioStep("Eight tracks, one per kind of part; mute or solo one to hear and see it alone.", async (hand, ctx, w) => {
    await keepView(ctx, w, ["studioMuted", "studioSolo"], async () => {
      await twice(hand, track("studio-mute", "target"));
      await twice(hand, track("studio-solo", "flight"));
    });
  }),
  studioStep("Drag a clip to move it, or its edge to trim it; it snaps to the others and the playhead.", async (hand) => {
    await dragBy(hand, bar(2), 60);
    await hand.pause(600);
    await dragBy(hand, trim(2), 40, bar(2));
  }),
  studioStep("Right-click a clip to duplicate, copy, paste or delete it.", async (hand) => {
    await menus(async (opened) => {
      if (await clipMenu(hand, 1, opened)) {
        await hand.pause(700);
        await hand.click(clipItem("studio-dup-stage", 1));
      }
      await hand.pause(600);
      // The copy lands right after it.
      if (await clipMenu(hand, 2, opened)) {
        await hand.pause(700);
        await hand.click(clipItem("studio-del-stage", 2));
      }
    });
  }),
  studioStep("Plus adds a stage on that track at the playhead.", async (hand) => {
    await hand.scrubTo(400);
    const before = stageCount();
    for (const id of ["sound", "fx"]) {
      if (!here(track("studio-add", id))) continue;
      await hand.click(track("studio-add", id));
      await hand.pause(900);
    }
    // Both go again, the last one first.
    await menus(async (opened) => {
      for (let i = stageCount() - 1; i >= before && before > 0; i--) {
        if (!(await clipMenu(hand, i, opened))) break;
        await hand.pause(500);
        await hand.click(clipItem("studio-del-stage", i));
        await hand.pause(500);
      }
    });
  }),
  studioStep("The Type list turns a stage into a related kind on its track, like a template.", async (hand) => {
    if (!(await selectBar(hand, 2))) return;
    const kind = inspector('select[data-field="kind"]');
    // The list holds only kinds on the clip's own track: an impact's target track offers an aura only when it plays
    // on the targets, and always a template.
    if (!(await chooseIf(hand, kind, "aura")) && !(await chooseIf(hand, kind, "template"))) return;
    await hand.pause(1400);
    await chooseIf(hand, kind, "impact");
  }),
  studioStep("The dice adds a random variant: each play picks one.", async (hand) => {
    const add = inspector('[data-variant-add="inspector"]');
    if (!(await waitFor(hand, add, 10))) return;
    const first = workspaceOf()?.stageIndex ?? 0;
    await hand.click(add);
    await hand.pause(900);
    // The numbered tabs on the clip switch between them: back to the first.
    const pick = act("variant-pick", `[data-variant-pick="${first}"]`);
    if (await waitFor(hand, pick, 10)) { await hand.click(pick); await hand.pause(900); }
    if (await waitFor(hand, inspector('[data-action="variant-leave"]'), 10)) await hand.click(inspector('[data-action="variant-leave"]'));
  }),
  studioStep("Essentials hold when, how long, how big, and how it fades.", async (hand) => {
    await selectBar(hand, 2);
    const essential = (key) => inspector(`[data-block="essentials"] [data-field="${key}"]`);
    if (await waitFor(hand, inspector('input[data-field="label"]'), 10)) await hand.type(inspector('input[data-field="label"]'), "burst");
    // The fields show seconds and percent: 1400 ms, 150 %, 200 ms.
    for (const [key, value] of [["duration", "1.4"], ["scale", "150"], ["fadeIn", "0.2"]]) {
      if (here(essential(key))) await hand.choose(essential(key), value);
    }
  }),
  studioStep("Look, Motion, Placement and Timing hold the rest of a stage's options.", async (hand, ctx, w) => {
    await keepView(ctx, w, ["inspectorTab"], async () => {
      for (const id of TABS) {
        if (!here(tab(id))) continue;
        await hand.click(tab(id));
        await hand.pause(1200);
        await point(hand, inspector('[role="tabpanel"] [data-field]'));
      }
      if (here(inspector('[data-action="inspector-tab-reset"]'))) await hand.click(inspector('[data-action="inspector-tab-reset"]'));
    });
  }),
  // ---- part B. Steps 12 to 15 share one motion stage: added here, deleted at the end of fragments.
  studioStep("Token motion moves the token itself: 27 motions, from a leap to a spin.", async (hand) => {
    if (!(await motionStage(hand))) return;
    // The motion list has no hop: its Arcing leap is the hop.
    if (!(await chooseIf(hand, MOTION, "leap"))) return;
    await hand.pause(900);
    await chooseIf(hand, MOTION, "spin");
    await hand.pause(600);
    await playMonitor(hand, 1800);
  }),
  studioStep("Push and Pull really move the target, by squares you choose.", async (hand) => {
    if (!(await motionStage(hand)) || !(await chooseIf(hand, MOTION, "push"))) return;
    if (await waitFor(hand, field("squares"), 10)) await hand.choose(field("squares"), "2");
    await pointField(hand, field("requiresHit"));
  }),
  studioStep("A keyframed path draws the token's route from above.", async (hand) => {
    if (!(await motionStage(hand)) || !(await chooseIf(hand, MOTION, "path"))) return;
    const hop = act("kf-preset", '[data-preset="hop"]');
    if (!(await waitFor(hand, hop, 10))) return;
    await hand.click(hop);
    await hand.pause(700);
    if (await waitFor(hand, ws(kfDot(1)), 10)) await hand.dragKeyframe(1, 3, 1);
    await point(hand, ws(kfDiamond(1)));
  }),
  studioStep("Token fragments break the token apart: pick a pattern, how pieces behave and their tint.", async (hand) => {
    if (!(await motionStage(hand)) || !(await chooseIf(hand, MOTION, "fragments"))) return;
    await chooseNth(hand, field("pattern", "select"), 1, "topBottom");
    await chooseNth(hand, field("behavior", "select"), 1, "implode");
    await chooseNth(hand, field("tint", "select"), 1, "frozen");
    // A pattern with a fixed number of pieces shows no Pieces field: shards show it.
    if (!here(field("pieces"))) { await chooseIf(hand, field("pattern", "select"), "shards"); await waitFor(hand, field("pieces"), 10); }
    if (here(field("pieces"))) await hand.choose(field("pieces"), "7");
    const scrub = inspector("input[data-fragments-scrub]");
    if (await waitFor(hand, scrub, 10)) {
      for (const at of ["0", "0.5", "1"]) { await hand.choose(scrub, at); await hand.pause(400); }
    }
    await deleteMotion(hand);
  }),
  studioStep("Recipe settings say when it plays and on what.", async (hand) => {
    if (!(await settingsOpen(hand))) return;
    await chooseNth(hand, recipeField("trigger", "select"), 1, "use");
    // Applies to shows for attack and damage triggers, item names for the rest.
    await point(hand, recipeField("matchScope", "select"));
    await point(hand, recipeField("match", "input"));
    // Flash screen first: a screen chosen, then None again. Local preview never shows one.
    const flash = recipeField("flash", "select");
    if (await chooseNth(hand, flash, 1, "tour-flash")) {
      await hand.pause(900);
      if (await waitFor(hand, flash, 10)) await hand.choose(flash, "");
    }
  }),
  studioStep("Teleport moves the caster within a range, with a departure and arrival look.", async (hand) => {
    if (!(await settingsOpen(hand))) return;
    const teleport = recipeField("teleport", "select");
    if (!(await chooseNth(hand, teleport, 1, "source"))) return;
    if (await waitFor(hand, recipeField("teleportRange", "input"), 10)) await hand.choose(recipeField("teleportRange", "input"), "30");
    await chooseNth(hand, recipeField("teleportStyle", "select"), 1, "blue");
    await hand.pause(900);
    if (await waitFor(hand, teleport, 10)) await hand.choose(teleport, "none");
    await hand.closeSettings();
  }),
  studioStep("Drop an item here to bind the recipe to it.", async (hand) => {
    if (!(await settingsOpen(hand))) return;
    // A drop needs a real item dragged from the sidebar: only pointed at.
    await point(hand, ws("[data-binding-drop]"));
    await hand.pause(900);
    await hand.closeSettings();
  }),
  listStep("Right-click a recipe card to duplicate, share, copy as a macro or delete it.", async (hand) => {
    const card = ws(`.an-card[data-action="select"][data-id="${TOUR_PRACTICE_ID}"]`);
    await menus(async (opened) => {
      const el = await waitFor(hand, card, 10);
      if (!el) return;
      await point(hand, card);
      const c = center(el);
      (here(card) ?? el).dispatchEvent(mouse("contextmenu", { clientX: c.x, clientY: c.y, button: 2 }));
      const menu = await waitFor(hand, ws('[data-menu="recipe"]'), 10);
      if (!menu) return;
      opened.add(menu);
      // Duplicate and Delete refuse the practice recipe; share and macro would write the clipboard: pointed at only.
      for (const item of ["duplicate", "share", "macro", "delete"]) await point(hand, ws(`[data-menu="recipe"] [data-action="recipe-menu-${item}"]`));
      await hand.pause(500);
      // Esc on the menu itself. Outside the studio nothing listens for it there, so it goes by hand too.
      keyOn(menu, "Escape");
      menu.remove?.();
    });
  }),
  studioStep("Local preview plays it on your selected token for you alone; Play at table plays it for everyone.", async (hand, ctx) => {
    aim(ctx);
    const preview = act("preview");
    if (!(await waitFor(hand, preview, 10))) return;
    // Every window hidden while it plays, the workspace too (it tucks itself away as it plays, but not when the GM
    // turned that off, and seen live it still covered the map), peeking back only for the press; the camera on Aria,
    // selected, and Brute, targeted, so the play is seen on the map, not only in the window's monitor.
    await onCanvas(async () => {
      try {
        await fieldBeside(ctx, settingsEdge());
        await withPeek(preview, () => hand.click(preview));
        await hand.pause(300);
        for (let i = 0; i < 60 && workspaceOf()?.busy; i++) await hand.pause(100);
      } finally {
        // Cut short or still going after 6 s: Stop my effects ends it and brings the window back.
        if (workspaceOf()?.busy) here(act("stop"))?.click?.();
      }
    });
    if (await waitFor(hand, act("play"), 20)) await point(hand, act("play"));
  }),
];

export const RECIPE_STUDIO_STEPS = Object.freeze([...SHOW, ...SETUP].map((s) => Object.freeze(s)));
