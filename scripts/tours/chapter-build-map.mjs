// Chapter 24 of the welcome tour's The map, Build a whole map. The Build a map button in the Animater controls opens a
// dialog (shell/map-builder.mjs) that asks what to build, how wooded and a seed, then lays a whole map out on the scene
// on screen: ground, roads, water, buildings with doors, windows and roofs. The show builds a village on the empty
// practice field; the setup steps take the dialog through its choices, the nine kinds, the seed, the GM's own pictures
// and Clear.
//
// The chapter builds with a builder of its own (createMapBuilder), always on the practice scene and only while this
// screen shows it: its walls, regions, lights and the scene's roofs and builtMap flag go with the practice scene when the
// tour ends. The dialog is opened from its button only on the practice scene (it builds on the scene it was opened on),
// and only when the GM has no Build a map window of their own open (it would open a second beside it). A closer goes to
// the runner once per play before the press (the dialog comes a moment later, and left open after a Stop it could build
// on whatever scene the GM looks at next), the dialog itself when it comes, and each step closes it in its finally while
// the run is current. Build is pressed only while the dialog has no dress fieldset: with the GM's own pictures on it, a
// Build remembers their dress choices in a user flag (buildDress), so the chapter closes the dialog and builds the same
// map with its own builder instead. The two switches the button needs are turned on through ctx.set (the layer gives the
// GM's back when the tour ends).
//
// Piles and groups are shown in the Plan view (shell/plan-view.mjs), opened from its own button on the inn just built,
// only on the practice scene and only when the GM has no Plan view open (the button would close theirs). Its panel's
// buttons are pressed by the hand; what needs a click or a drag on the map (picking a room, Shift+click, a drop) the hand
// goes to and the view's own act does (livePlanView). The view is closed in each step's finally while the run is current,
// and by a closer with the runner: a plan left unpainted is kept on the practice scene, which goes when the tour ends.
import { here, waitFor, point, tool, animaterControls, showTools, frame, onPractice, dialogOpen, dialogAside } from "./tour-kit.mjs";
import { demoKit, clickIf, chooseIf, onField } from "./tour-demo.mjs";
import { createMapBuilder } from "../shell/map-builder.mjs";
import { MAP_PRESET_IDS } from "../engines/mapbuild/map-presets.mjs";
import { builtOf } from "../engines/mapbuild/map-plan.mjs";
import { livePlanView } from "../shell/plan-view.mjs";
import { onStorey } from "../engines/mapbuild/room-plan.mjs";

// The chapter's turns and warnings (tour-demo.mjs).
const kit = demoKit("Build a map");
const { safe } = kit;

// ---- the dialog (shell/map-builder.mjs open(): a DialogV2.wait found by its title)
const TITLE = "Build a map (Animater)";
const BUTTON = "animaterBuildMap";
const PRESET = (root) => `${root} select[name="preset"]`;
const TREES = (root) => `${root} select[name="trees"]`;
const SEED = (root) => `${root} input[name="seed"]`;
const ACT = (root, action) => `${root} button[data-action="${action}"]`;
// The dress fieldset, there only when the GM has pictures of their own ("Yours" rows on the Map painting bar).
const DRESS = '[name="dress-much"]';
const dressed = (root) => !!(here(DRESS) || here(`${root} ${DRESS}`));

const builders = () => [...(globalThis.foundry?.applications?.instances?.values?.() ?? [])].filter((a) => a?.options?.window?.title === TITLE && a.rendered);
async function shutBuilders() {
  for (const app of builders()) { try { await app.close?.(); } catch { /* closed */ } }
}
// The plays that pressed the button with no Build a map window open: from then on the one on screen is theirs. A play
// that found the GM's own open never presses it, and never closes it.
const pressed = new WeakSet();
const shutOurs = (ctx) => (pressed.has(ctx) ? shutBuilders() : undefined);

// The dialog opened from its button, on the practice scene: its root selector, else null (off the practice scene, the
// GM's own window open, the button or the dialog never came).
async function openBuilder(hand, ctx) {
  if (!onPractice(ctx)) return null;
  if (builders().length && !pressed.has(ctx)) return null;
  await showTools(ctx, ["mapMaking", "toolDecorate"]);
  await animaterControls(hand, BUTTON);
  if (!onPractice(ctx) || !here(tool(BUTTON))) return null;
  // Handed to the runner before the press: the dialog comes a moment later, and a Stop in between throws out of the wait.
  if (!pressed.has(ctx)) {
    pressed.add(ctx);
    ctx.track?.({ close: shutBuilders });
  }
  if (!(await clickIf(hand, tool(BUTTON)))) return null;
  const root = await dialogOpen(hand, ctx, TITLE);
  if (!root || !(await waitFor(hand, PRESET(root), 20))) return null;
  aside();
  return root;
}
// The dialog moved to the right of the screen, under the top bar: it opens in the middle, over the map it builds (seen
// live: the village hidden while the choices changed).
function aside() {
  for (const app of builders()) dialogAside(app);
}

// ---- the chapter's own builder, on the practice scene only
const builder = createMapBuilder({ notify: () => {} });
// A map built on the practice scene while this screen shows it and the run is current (a late run cut by Back or Replay
// builds nothing over the new one).
async function builtHere(ctx, choices, mine = () => true) {
  if (!onPractice(ctx) || !mine()) return null;
  return safe("the built map", () => builder.build(choices, ctx.scene));
}
// Whether the practice scene holds anything the builder made (the dialog shows Clear only then).
const anyBuilt = (ctx) => {
  const s = ctx.scene, all = (c) => c?.contents ?? [...(c ?? [])];
  const found = builtOf({ regions: all(s?.regions), walls: all(s?.walls), lights: all(s?.lights) });
  return found.regions.length + found.walls.length + found.lights.length > 0;
};

// Every step starts a new turn: no dialog of this play left open (a step cut by Next or Back closes its own only while
// it is current, and by then this run is). True on the practice scene.
async function stage(ctx) {
  kit.begin(ctx);
  await shutOurs(ctx);
  return onPractice(ctx);
}
// A step: staged, `look` played, the dialog closed however it ends, while the run is current. Off the practice scene the
// caption still gets its moment.
const step = (kind, say, look) => ({ kind, say,
  show: async (hand, ctx) => {
    if (!(await stage(ctx))) return hand.pause(2500);
    const mine = kit.mine(ctx);
    try { await look(hand, ctx, mine); } finally { if (mine()) await shutOurs(ctx); }
  } });
// A built map looked at on the field, the GM's windows out of the way.
const onMap = (hand, ms) => onField(() => hand.pause(ms));

// ---- the Plan view (shell/plan-view.mjs), opened from its button on the practice scene
const PLAN_BUTTON = "animaterPlanView";
const PANEL = "#an-plan-view";
const PILE = (key) => `${PANEL} .an-pv-pile [data-act="${key}"]`;
const ROW = (id) => `${PANEL} .an-pv-thing[data-item="${id}"]`;
const PAINTED = `${PANEL} .an-pv-switch [data-mode="painted"]`;
const planOpened = new WeakSet();
const shutPlan = () => { const v = livePlanView(); if (v?.open()) v.close(); };
const shutPlanOurs = (ctx) => (planOpened.has(ctx) ? shutPlan() : undefined);

// The Plan view opened from its button on the practice scene, else null (off it, the GM's own open, or it never came).
async function openPlan(hand, ctx, mine) {
  if (!onPractice(ctx) || !mine()) return null;
  if (here(PANEL) && !planOpened.has(ctx)) return null;
  if (here(PANEL)) shutPlan();
  await showTools(ctx, ["mapMaking", "toolDecorate"]);
  await animaterControls(hand, PLAN_BUTTON);
  if (!onPractice(ctx) || !mine() || !here(tool(PLAN_BUTTON))) return null;
  if (!planOpened.has(ctx)) { planOpened.add(ctx); ctx.track?.({ close: shutPlan }); }
  if (!(await clickIf(hand, tool(PLAN_BUTTON)))) return null;
  if (!(await waitFor(hand, PANEL, 20))) return null;
  const v = livePlanView();
  return v?.open() && onPractice(ctx) && mine() ? v : null;
}
// The ground room the piles go in: the biggest with floor to spare.
const pileRoom = (v) => [...onStorey(v.plan(), 0).rooms].sort((a, b) => b.w * b.h - a.w * a.h)[0] ?? null;
// The camera on that room, whole, in the wider stretch of open map beside the panel (the scene controls on the left,
// the sidebar on the right; seen live: the room framed half under the controls).
async function lookAtRoom(v, roomId) {
  const canvas = globalThis.canvas, r = v.plan().rooms.find((x) => x.id === roomId);
  if (!r || !canvas?.animatePan) return;
  const w = globalThis.innerWidth ?? 1600, h = globalThis.innerHeight ?? 900, box = here(PANEL)?.getBoundingClientRect?.() ?? { left: w - 320, right: w - 320 };
  const LEFT = 120, RIGHT = w - 60, a = [LEFT, Math.max(LEFT, box.left - 16)], b = [Math.min(RIGHT, box.right + 16), RIGHT];
  const [x0, x1] = a[1] - a[0] >= b[1] - b[0] ? a : b;
  const g = v.plan().grid, scale = Math.min(1.2, (x1 - x0) * 0.9 / (r.w * g), (h - 260) / (r.h * g));
  const cx = v.plan().ox + (r.x + r.w / 2) * g, cy = v.plan().oy + (r.y + r.h / 2) * g;
  await safe("framing the room", () => canvas.animatePan({ x: cx + (w / 2 - (x0 + x1) / 2) / scale, y: cy + 40 / scale, scale, duration: 500 }));
}
// The hand to a room or thing on the map, then the view's own act for what a click there does.
async function onMapAt(hand, p, ms = 600) { if (p) await hand.moveTo?.(p, ms); }
// The GM's pointer over a room, as the hand rests there: a GM's roof stands aside under their pointer
// (shell/painted-buildings.mjs), so the painted room shows inside. The real pointer takes over when it next moves.
function peekInside(p) {
  const view = globalThis.canvas?.app?.view;
  if (!p || !view?.dispatchEvent || typeof globalThis.PointerEvent !== "function") return;
  for (const dx of [0, 3]) view.dispatchEvent(new globalThis.PointerEvent("pointermove", { bubbles: true, clientX: p.x + dx, clientY: p.y, pointerType: "mouse", isPrimary: true, pointerId: 1 }));
}
const middle = (sel) => { const r = here(sel)?.getBoundingClientRect?.(); return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; };
const itemsOf = (v, roomId) => v.plan().rooms.find((x) => x.id === roomId)?.items ?? [];
const added = (v, roomId, what) => { const before = new Set(itemsOf(v, roomId).map((x) => x.id)); v.act.addItem({ what, ...(v.freeAt?.(roomId, what) ?? {}) }); return itemsOf(v, roomId).find((x) => !before.has(x.id))?.id ?? null; };
// A pile of three crates on the room's bare floor (the hand shown only when `hand` is given).
async function pileOf(hand, v, roomId, mine) {
  const first = added(v, roomId, "crate");
  if (!first) return [];
  if (hand) await onMapAt(hand, v.itemAt(roomId, first));
  v.act.select(roomId, first, { single: true });
  for (let i = 0; i < 2 && mine() && v.open(); i++) {
    if (hand && here(PILE("ontop"))) { await clickIf(hand, PILE("ontop"), 5); await hand.pause(700); }
    else v.act.oneOnTop();
  }
  const pile = itemsOf(v, roomId).filter((x) => x.what === "crate" && x.lift);
  return [first, ...pile.map((x) => x.id)];
}
// A Plan view step: staged, the inn built afresh (what an earlier play piled goes with the old plan), the view open on
// its biggest room, closed however it ends. (A beat after closing: a closed view keeps its unpainted plan on the scene
// a moment later, which would land over the new build.)
const planStep = (say, look) => step("setup", say, async (hand, ctx, mine) => {
  if (here(PANEL) && planOpened.has(ctx)) { shutPlan(); await hand.pause(600); }
  await frame(ctx, 15, 9, 0.45);
  await builtHere(ctx, INN, mine);
  const v = await openPlan(hand, ctx, mine);
  if (!v) return hand.pause(2500);
  try {
    const room = pileRoom(v);
    if (!room) return hand.pause(2500);
    await lookAtRoom(v, room.id);
    await onMapAt(hand, v.roomAt(room.id), 700);
    v.act.select(room.id);
    await hand.pause(500);
    await look(hand, v, room.id, mine);
  } finally { if (mine()) await shutPlanOurs(ctx); }
});

// ---- the chapter
const VILLAGE = Object.freeze({ preset: "village", seed: 4242, trees: "usual" });
const INN = Object.freeze({ preset: "inn", seed: 1234, trees: "thick" });

// The show starts on the empty field (what an earlier run built cleared first), so the village is seen coming.
const SHOW = [
  step("show", "A whole village laid out on the empty field at once.", async (hand, ctx, mine) => {
    await frame(ctx, 15, 9, 0.45);
    if (anyBuilt(ctx) && onPractice(ctx) && mine()) await safe("clearing the built map", () => builder.clear(ctx.scene));
    await onMap(hand, 900);
    await builtHere(ctx, VILLAGE, mine);
    await onMap(hand, 2500);
  }),
];

const SETUP = [
  step("setup", "<b>Build a map</b> asks what to build, how wooded, and a seed.", async (hand, ctx, mine) => {
    await frame(ctx, 15, 9, 0.45);
    const root = await openBuilder(hand, ctx);
    let built = false;
    if (root) {
      // The map framed again in the open stretch left of the dialog (aside), so the built map shows beside it.
      await frame(ctx, 15, 9, 0.4);
      await chooseIf(hand, PRESET(root), INN.preset);
      await chooseIf(hand, TREES(root), INN.trees);
      if (here(SEED(root))) await hand.type(SEED(root), String(INN.seed));
      // Build only with no dress fieldset on the form (with it, Build writes the GM's buildDress flag), on the practice
      // scene, while the run is current.
      if (!dressed(root) && onPractice(ctx) && mine() && here(ACT(root, "build"))) {
        await hand.click(ACT(root, "build"));
        built = true;
      } else await clickIf(hand, ACT(root, "cancel"), 5);
    }
    if (!built) await builtHere(ctx, INN, mine);
    await onMap(hand, 2000);
  }),
  step("setup", "Nine kinds, from a village to a cave.", async (hand, ctx, mine) => {
    await frame(ctx, 15, 9, 0.45);
    await onField(async () => {
      for (const preset of MAP_PRESET_IDS) {
        await builtHere(ctx, { preset, seed: 77, trees: "usual" }, mine);
        await hand.pause(1300);
      }
    });
  }),
  step("setup", "The same seed builds the same map: here without trees, then thickly wooded.", async (hand, ctx, mine) => {
    await frame(ctx, 15, 9, 0.45);
    await onField(async () => {
      for (const trees of ["none", "thick"]) {
        await builtHere(ctx, { ...VILLAGE, trees }, mine);
        await hand.pause(1800);
      }
    });
  }),
  // Upstairs and cellars: the inn built again with floors above and below (Foundry Levels the builder makes on the practice
  // scene, gone with it), then each floor viewed in turn and the ground viewed again however the step ends.
  step("setup", "Upstairs and Cellars add floors on their own Levels, joined by stairs.", async (hand, ctx, mine) => {
    await frame(ctx, 15, 9, 0.45);
    await builtHere(ctx, { ...INN, upstairs: "most", cellars: "most" }, mine);
    await onMap(hand, 1800);
    const levels = () => [...(ctx.scene?.levels?.contents ?? ctx.scene?.levels ?? [])];
    const storeyLevel = (st) => levels().find((l) => (l?.flags?.animater?.storey ?? 0) === st);
    const view = (level) => (level && onPractice(ctx) && mine() && typeof ctx.scene?.view === "function"
      ? safe("viewing a floor", () => ctx.scene.view({ level: level.id })) : null);
    try {
      for (const st of [1, -1]) {
        const level = storeyLevel(st);
        if (!level) continue;
        await view(level);
        await onMap(hand, 2000);
      }
    } finally { await view(storeyLevel(0)); }
    await onMap(hand, 800);
  }),
  // Piles: a crate, then + One on top twice, then a barrel dropped on the pile as a drag lets go over it.
  planStep("In the <b>Plan view</b>, drop a thing on another, or press <b>+ One on top</b>, for a pile.", async (hand, v, roomId, mine) => {
    const crates = await pileOf(hand, v, roomId, mine);
    await hand.pause(900);
    const barrel = mine() && v.open() ? added(v, roomId, "barrel") : null;
    const top = crates.at(-1);
    if (barrel && top) {
      await onMapAt(hand, v.itemAt(roomId, barrel), 500);
      await hand.pause(300);
      await onMapAt(hand, v.itemAt(roomId, top), 1100);
      v.act.dropOn(roomId, barrel, top);
      v.act.select(roomId, barrel, { single: true });
    }
    await hand.pause(2200);
  }),
  // Groups: the pile and some sacks picked with Shift, grouped, turned together, then painted.
  planStep("Shift+click picks several; <b>Group</b> moves and turns them together, and the pile paints in order.", async (hand, v, roomId, mine) => {
    const crates = await pileOf(null, v, roomId, mine);
    const sacks = mine() && v.open() ? added(v, roomId, "sacks") : null;
    const ids = [...crates, sacks].filter(Boolean);
    if (ids.length < 2) return hand.pause(2000);
    for (const [i, id] of ids.entries()) {
      if (!mine() || !v.open()) return;
      if (here(ROW(id))) await onMapAt(hand, middle(ROW(id)), 350);
      else await onMapAt(hand, v.itemAt(roomId, id), 350);
      v.act.select(roomId, id, { more: i > 0, single: true });
      await hand.pause(250);
    }
    if (await clickIf(hand, PILE("group"), 5)) await hand.pause(800);
    if (await clickIf(hand, PILE("turn"), 5)) await hand.pause(1200);
    if (!mine() || !v.open() || !(await clickIf(hand, PAINTED, 5))) return hand.pause(1500);
    for (let i = 0; i < 60 && mine() && v.open() && (v.busy() || v.mode() !== "painted"); i++) await hand.pause(250);
    // Painted, the roof over it: the hand goes to the pile and the roof stands aside as it would for the GM's pointer.
    const at = v.itemAt(roomId, crates[0]);
    await onMapAt(hand, at, 700);
    if (mine() && v.open()) peekInside(at);
    await hand.pause(3000);
  }),
  step("setup", "With pictures of your own on the bar, the builder can dress buildings in them.", async (hand, ctx) => {
    const root = await openBuilder(hand, ctx);
    if (!root) return hand.pause(2500);
    // Pointed at only: a Build with it would remember the choices in the GM's user flag. Without pictures of their own,
    // the line that says where to pick them.
    if (here(`${root} ${DRESS}`)) await point(hand, `${root} ${DRESS}`);
    else await point(hand, `${root} .animater-map-builder > p.hint`);
    await hand.pause(2200);
    await clickIf(hand, ACT(root, "cancel"), 5);
  }),
  step("setup", "Build again replaces only what was built; Clear takes it away and leaves your own work.", async (hand, ctx, mine) => {
    await frame(ctx, 15, 9, 0.45);
    // Something built to clear (Back or Replay may come here after a Clear).
    if (!anyBuilt(ctx)) await builtHere(ctx, VILLAGE, mine);
    const root = await openBuilder(hand, ctx);
    if (root && onPractice(ctx) && mine() && (await waitFor(hand, ACT(root, "clear"), 5))) await hand.click(ACT(root, "clear"));
    else if (root) await clickIf(hand, ACT(root, "cancel"), 5);
    else if (onPractice(ctx) && mine()) await safe("clearing the built map", () => builder.clear(ctx.scene));
    await onMap(hand, 1500);
  }),
];

export const BUILD_MAP_STEPS = Object.freeze([...SHOW, ...SETUP].map((s) => Object.freeze(s)));
