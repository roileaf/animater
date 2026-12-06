// Chapter 25 of the welcome tour's The map, Decorations. Painted trees, bushes, rocks and clutter, laid two ways: by hand
// with the Decorate tool of the Map painting bar (ui/decor-brush-bar.mjs; the brush is shell/map-painting.mjs), or
// scattered by a region's Decorations section (ui/region-panel-sections.mjs), which can also make them break and
// repair them. The show turns a meadow's decorations off and on again; the setup steps take the bar's Decorate tab
// through its places, search, mix, sliders, rotation and break rows, show Lift from map's choices, then the meadow's
// panel section, its own brush, a break and its repair.
//
// What the chapter writes stays on this screen: the two switches the bar's button needs through ctx.set (the layer gives
// the GM's back when the tour ends), and on the practice scene its Breakable props, the meadow region (a practice piece
// made once by its tag) and the decorations the brush lays. Every step starts from the same field: the meadow put back as
// it was made, nothing broken, and what the brush laid outside it on an earlier run taken off again. The bar is handed to
// the runner once per play, before anything opens it (its button or the panel's own brush: left open after a Stop, the
// brush would paint on the GM's own scene), the Repair confirm likewise before its button is pressed, and each is put
// away in the step's finally while the run is current. Every press on the map, tool button, brush and break runs only
// while this screen shows the practice scene. Never pressed: a click on the map while Lift from map is picked (it cuts a
// picture out of the map and uploads it), the "Yours" pictures, Model edges, and the prefab actions.
import { ID } from "../core/model.mjs";
import { here, waitFor, point, piece, frame, spot, gesture, keyTo, showTools, openBrushBar, closeBrushBar, brushBarOurs, trackBrushBar, onPractice, api, panelOn, freshField, openSection, panelSeg, dialogOpen, lookAt, mapSpan, settingsEdge, toScreen, BRUSH_BAR, PANEL } from "./tour-kit.mjs";
import { strokeView } from "./chapter-map-painting.mjs";
import { demoKit, clickIf, chooseIf, onField } from "./tour-demo.mjs";
import { freshDecor } from "../engines/motion/decor-regions.mjs";
import { setBrushLift, brushChoices } from "../ui/decor-brush-bar.mjs";

// The chapter's turns and warnings (tour-demo.mjs).
const kit = demoKit("Decorations");
const { safe } = kit;

// ---- the bar's Decorate tab (ui/decor-brush-bar.mjs), drawn afresh after every choice
const inBar = (sel) => `${BRUSH_BAR} ${sel}`;
const pick = (hand, sel) => clickIf(hand, inBar(sel), 10);
const SEARCH = inBar(".an-db-search");
async function decorTab(hand, mode = "lay") {
  if (!(await pick(hand, '[data-tab="decor"]'))) return false;
  await hand.pause(400);
  return pick(hand, `[data-decor-mode="${mode}"]`);
}
// A drop-down, slider or break row of the bar set (input and change, as the hand's choose sends them).
async function setBar(hand, sel, value, ms = 500) {
  if (!(await waitFor(hand, inBar(sel), 10))) return false;
  await hand.choose(inBar(sel), String(value));
  await hand.pause(ms);
  return true;
}
// More opened when it is shut (it stays open while the bar remembers it; the closer puts that back at the end).
const moreOpen = (hand) => (here(inBar('[data-more][aria-expanded="false"]')) ? pick(hand, '[data-more][aria-expanded="false"]') : true);
// A Ctrl-click on a kind adds it to the mix (the chip reads the click's ctrlKey): the hand goes there, the click carries it.
async function ctrlClick(hand, sel) {
  if (!(await waitFor(hand, sel, 10))) return;
  await point(hand, sel);
  const Mouse = globalThis.MouseEvent;
  const e = Mouse ? new Mouse("click", { bubbles: true, cancelable: true, ctrlKey: true }) : Object.assign(new Event("click", { bubbles: true, cancelable: true }), { ctrlKey: true });
  here(sel)?.dispatchEvent?.(e);
  await hand.pause(600);
}

// ---- the camera on what is laid
// The bar covers the bottom of the screen and the top bars the top: strokes aimed near a frame's edge laid their trees at
// the bar's top edge, half behind it, with the tokens gone off the top (seen live). The squares a stroke goes through are
// framed first in the open band between them, as the Map painting chapter frames its own (strokeView there): the camera
// moves only when a square is outside it; `whole: true` frames them anyway (a step's opening look at all it will lay).
const TOP = 130;
function openBand() {
  const h = globalThis.innerHeight ?? 900, r = here(BRUSH_BAR)?.getBoundingClientRect?.();
  return { top: TOP, bottom: r && r.height > 0 && r.top > TOP + 200 ? r.top - 16 : h };
}
const boxOf = (points) => (points.length ? { x0: Math.min(...points.map((p) => p.x)), y0: Math.min(...points.map((p) => p.y)), x1: Math.max(...points.map((p) => p.x)), y1: Math.max(...points.map((p) => p.y)) } : null);
async function inView(ctx, squares, { whole = false } = {}) {
  if (!onPractice(ctx) || !squares?.length) return;
  const points = squares.map(([col, row]) => spot(col, row));
  const shown = whole ? null : points.map(toScreen);
  const view = strokeView({
    scene: boxOf(points), screen: shown && shown.every(Boolean) ? boxOf(shown) : null,
    span: mapSpan(settingsEdge()), band: openBand(), scale: globalThis.canvas?.stage?.scale?.x || 0.7,
    h: globalThis.innerHeight ?? 900, grid: ctx.scene?.grid?.size ?? 100,
  });
  if (view) await lookAt(ctx, { x: view.x, y: view.y }, { scale: view.scale, ms: 500 });
}

// ---- the map, only while it is the practice scene's
// Never while Lift from map is remembered: a press would cut the map's picture out and upload it. Framed first (inView).
async function stroke(hand, ctx, squares, opts = {}) {
  if (!onPractice(ctx) || brushChoices().lift === true) return false;
  await inView(ctx, squares);
  await gesture(hand, squares.map(([col, row]) => spot(col, row)), { ms: 1200, ...opts });
  await hand.pause(500);
  return true;
}

// ---- the practice meadow: squares 3 to 13 across, 3 to 12 down, grass, decorated as freshDecor lays an outdoor region
const SEED = 25;
const meadowData = () => {
  const a = spot(3, 3), b = spot(13, 12);
  return { name: "Animater practice meadow", shapes: [{ type: "rectangle", x: a.x, y: a.y, width: b.x - a.x, height: b.y - a.y }], flags: { [ID]: { floor: "grass", decor: freshDecor("surface", SEED) } } };
};
const meadow = async (ctx) => [].concat((await safe("the meadow", () => piece(ctx, "Region", "meadow", [meadowData()]))) ?? [])[0] ?? null;
const middle = () => { const a = spot(3, 3), b = spot(13, 12); return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
// The meadow as it was made: on, outdoors, the usual density, size and height, every kind scattered, nothing painted or
// rubbed out by hand, no breaking and nothing broken. Only what differs is written.
async function plainMeadow(ctx) {
  const doc = await meadow(ctx), own = doc?.flags?.[ID];
  if (!own) return;
  const fresh = freshDecor("surface", SEED), decor = own.decor ?? {}, change = {};
  const want = (key, value, now) => { if (now !== value) change[`flags.${ID}.decor.${key}`] = value; };
  want("on", true, decor.on);
  want("where", fresh.where, decor.where);
  want("density", fresh.density, decor.density);
  want("scale", fresh.scale, decor.scale);
  if (decor.height !== undefined) want("height", 1, decor.height);
  if (decor.canBreak !== undefined) want("canBreak", false, decor.canBreak);
  for (const key of ["brushed", "erased"]) if ((decor[key] ?? []).length) change[`flags.${ID}.decor.${key}`] = [];
  for (const [kind, k] of Object.entries(fresh.kinds)) if (decor.kinds?.[kind]?.off === true || !decor.kinds?.[kind]) change[`flags.${ID}.decor.kinds.${kind}`] = { ...k, off: false };
  if ((own.decorBroken ?? []).length) change[`flags.${ID}.decorBroken`] = [];
  if (Object.keys(change).length) await doc.update(change);
}
// What the brush laid outside the meadow on an earlier run: its own decoration regions (a stroke on open ground makes one).
const tourMade = (d) => d?.flags?.[ID]?.tourPiece !== undefined;
async function brushRegionsGone(ctx) {
  const ids = [...(ctx.scene?.regions ?? [])].filter((d) => d?.flags?.[ID]?.decor && !tourMade(d)).map((d) => d.id);
  if (ids.length) await ctx.scene.deleteEmbeddedDocuments?.("Region", ids);
}

// ---- the Repair decorations confirm (main.mjs repairDecorRegionAsk: a DialogV2.confirm found by its title)
const REPAIR = "Repair decorations";
const repairs = () => [...(globalThis.foundry?.applications?.instances?.values?.() ?? [])].filter((a) => a?.options?.window?.title === REPAIR && a.rendered);
async function shutRepairs() {
  for (const app of repairs()) { try { await app.close?.(); } catch { /* closed */ } }
}
// The plays that pressed Repair: a closer went to the runner before the press (the confirm comes a moment later).
const asked = new WeakSet();
const shutOurs = (ctx) => (asked.has(ctx) ? shutRepairs() : undefined);

// Every step starts a new turn: no panel, bar or confirm a cut step left open (its finally runs late and no longer counts
// as current), then, on the practice scene, its Breakable props on, the meadow as it was made, no brush strokes left, the
// bar's button there (map making on and the button shown, through the layer) and the camera on the field. True when on
// the practice scene.
async function stage(ctx) {
  await freshField(kit, ctx);
  if (brushBarOurs(ctx)) closeBrushBar();
  await shutOurs(ctx);
  if (!onPractice(ctx)) return false;
  // Lay, never Lift: a step cut while Lift was picked leaves it remembered, and a stroke would then cut and upload. The
  // bar's choices are snapshotted first (once a play), so Stop gives the GM back their own Lift.
  trackBrushBar(ctx);
  setBrushLift(false);
  if (ctx.scene.flags?.[ID]?.breakableProps !== true) await safe("Breakable props", () => ctx.scene.update({ [`flags.${ID}.breakableProps`]: true }));
  await safe("the plain meadow", () => plainMeadow(ctx));
  await safe("a clean field", () => brushRegionsGone(ctx));
  await showTools(ctx, ["mapMaking", "toolDecorate"]);
  await frame(ctx, 10, 8, 0.6);
  return true;
}
// A step with the bar: staged, the bar opened from its button, `look` played on the field (the GM's windows out of the
// way), the bar put away however it ends, while the run is current. Off the practice scene the caption still gets its
// moment.
const barStep = (say, look, more = {}) => ({ kind: "setup", say, ...more,
  show: async (hand, ctx) => {
    if (!(await stage(ctx))) return hand.pause(2500);
    const mine = kit.mine(ctx);
    try {
      if (!(await openBrushBar(hand, ctx))) return;
      await onField(() => look(hand, ctx));
    } finally { if (mine()) closeBrushBar(); }
  } });
// A step in the meadow's region panel, on its Decorations section: closed by its own Close button however it ends, while
// the run is current.
const panelStep = (say, look) => ({ kind: "setup", say,
  show: async (hand, ctx) => {
    if (!(await stage(ctx))) return hand.pause(2500);
    const mine = kit.mine(ctx);
    await panelOn(hand, ctx, await meadow(ctx), { mine, at: middle() }, async () => {
      if (await openSection(hand, "decor")) await look(hand, ctx, mine);
    });
  } });

// ---- the chapter
const SHOW = [
  { kind: "show", say: "A meadow fills with trees, bushes and rocks, scattered by its region.",
    show: async (hand, ctx) => {
      if (!(await stage(ctx))) return hand.pause(2500);
      const doc = await meadow(ctx);
      await onField(async () => {
        if (doc) await safe("the meadow off", () => doc.update({ [`flags.${ID}.decor.on`]: false }));
        await hand.pause(600);
        if (doc) await safe("the meadow on", () => doc.update({ [`flags.${ID}.decor.on`]: true }));
        await hand.pause(2500);
      });
    } },
];

const PANEL_SEL = (sel) => `${PANEL} ${sel}`;
// Aria (square 7, 6) and Brute (12, 6), kept in frame with what a step lays beside the meadow.
const TOKENS = [[7, 6], [12, 6]];
const SETUP = [
  barStep("Five places, each with its own kinds; search them, or Ctrl-click to paint a mix.", async (hand, ctx) => {
    await inView(ctx, [[15, 3], [19, 5], ...TOKENS], { whole: true });
    if (!(await decorTab(hand))) return;
    for (const place of ["town", "indoor", "water", "cave", "surface"]) { await chooseIf(hand, inBar("[data-place]"), place); await hand.pause(700); }
    // Enter in the search picks the first kind left: the search listens for it itself.
    if (await waitFor(hand, SEARCH, 10)) {
      await hand.type(SEARCH, "tree");
      const box = here(SEARCH);
      box?.focus?.();
      if (box) keyTo("Enter", {}, box);
      await hand.pause(700);
    }
    await ctrlClick(hand, inBar('[data-kind="birch"]'));
    await stroke(hand, ctx, [[15, 3], [19, 5]]);
  }),
  barStep("How much it lays, how big and tall, and which way it faces.", async (hand, ctx) => {
    await inView(ctx, [[15, 8], [23, 13], ...TOKENS], { whole: true });
    if (!(await decorTab(hand))) return;
    if (await setBar(hand, '[data-slider="thick"]', 2)) await stroke(hand, ctx, [[15, 8], [18, 9]]);
    await moreOpen(hand);
    await setBar(hand, '[data-slider="scale"]', 1.6);
    await setBar(hand, '[data-slider="tall"]', 1.5);
    await stroke(hand, ctx, [[20, 8], [23, 9]]);
    for (let i = 0; i < 2; i++) { await pick(hand, '[data-turn="right"]'); await hand.pause(400); }
    await stroke(hand, ctx, [[20, 12], [23, 13]]);
    await pick(hand, '[data-turn="random"]');
    await hand.pause(600);
  }),
  barStep("What it lays can break like a prop: its material, how it breaks, what spills.", async (hand, ctx) => {
    await inView(ctx, [[15, 10], [18, 12], [12, 6]], { whole: true });
    if (!(await decorTab(hand))) return;
    await chooseIf(hand, inBar("[data-place]"), "town");
    if (!(await pick(hand, '[data-kind="barrel"]'))) return;
    await moreOpen(hand);
    await setBar(hand, '[data-prop="material"]', "glass", 600);
    await setBar(hand, '[data-prop="contents"]', "wine", 600);
    await stroke(hand, ctx, [[15, 11], [18, 12]]);
    // Back to Automatic for both.
    await setBar(hand, '[data-prop="material"]', "");
    await setBar(hand, '[data-prop="contents"]', "");
  }),
  // Never a press on the map here: with Lift picked a click cuts the map's picture out and uploads it.
  barStep("Lift from map cuts a thing out of the map's own picture and lets it stand, sway and break. This field has no picture, so here are its choices.", async (hand, ctx) => {
    const mine = kit.mine(ctx);
    try {
      if (!(await decorTab(hand, "lift"))) return;
      for (const sel of ['[data-lift-stands="tree"]', '[data-lift-tree="pine"]', '[data-lift-breaks="plant"]', '[data-lift-stands="waist"]', '[data-lift-breaks="wood"]']) {
        if (await pick(hand, sel)) await hand.pause(600);
      }
      await pick(hand, '[data-decor-mode="lay"]');
      await hand.pause(400);
    } finally {
      // Lay put back however the step ends (Next, Back or Stop cut it with Lift picked), while the run is current.
      if (mine()) setBrushLift(false);
    }
  }, { explainOnly: true }),
  panelStep("A region's <b>Decorations</b> section scatters them for you: where, how dense, how big, which kinds.", async (hand) => {
    if (await panelSeg(hand, "Where", "cave")) await hand.pause(900);
    if (await panelSeg(hand, "Where", "surface")) await hand.pause(700);
    for (const [label, value] of [["How dense", 1.2], ["Size", 1.4], ["Height", 1.3]]) {
      const sel = PANEL_SEL(`input[aria-label="${label}"]`);
      if (!(await waitFor(hand, sel, 10))) continue;
      await hand.choose(sel, String(value));
      await hand.pause(800);
    }
    // The first kind left out, then scattered again (the panel draws itself afresh after each save).
    const chip = await waitFor(hand, PANEL_SEL("[data-decor-kind]"), 10);
    const kind = chip?.getAttribute?.("data-decor-kind") ?? chip?.dataset?.decorKind;
    if (!kind) return;
    for (let i = 0; i < 2; i++) { if (await clickIf(hand, PANEL_SEL(`[data-decor-kind="${kind}"]`), 10)) await hand.pause(900); }
  }),
  panelStep("Paint or rub out by hand inside the region, then let its decorations break and repair them.", async (hand, ctx, mine) => {
    // The region's own brush: the closer with the runner before the press.
    if (onPractice(ctx) && here(PANEL_SEL("[data-decor-brush]"))) {
      try {
        trackBrushBar(ctx);
        // The region's locked brush hides Lay and Lift but still reads Lift: off before any stroke.
        setBrushLift(false);
        if (await clickIf(hand, PANEL_SEL("[data-decor-brush]"), 5) && (await waitFor(hand, BRUSH_BAR, 20))) {
          await onField(async () => {
            await stroke(hand, ctx, [[4, 10], [9, 10]]);
            await stroke(hand, ctx, [[5, 10], [8, 10]], { shiftKey: true });
          });
        }
      } finally { if (mine()) closeBrushBar(); }
      await hand.pause(500);
    }
    // Breaking on, one broken (only on the practice scene, which the debug api breaks on), then all repaired.
    const breaks = PANEL_SEL('button[role="switch"][aria-label="Decorations can break"][aria-checked="false"]');
    if (here(breaks) && (await clickIf(hand, breaks, 5))) await hand.pause(800);
    const doc = await meadow(ctx), dbg = api()?.debug;
    if (doc && dbg && onPractice(ctx)) {
      await safe("a broken decoration", async () => {
        const key = (dbg.decorBreakable?.(doc.id) ?? [])[0] ?? dbg.decorKeys?.(doc.id)?.[0]?.key;
        if (key) await dbg.breakDecor?.(doc.id, key);
      });
      await hand.pause(1800);
    }
    const mend = PANEL_SEL("[data-decor-repair]");
    if (!onPractice(ctx) || !(await waitFor(hand, mend, 10))) return;
    try {
      if (!asked.has(ctx)) { asked.add(ctx); ctx.track?.({ close: shutRepairs }); }
      await hand.click(mend);
      const root = await dialogOpen(hand, ctx, REPAIR);
      if (!root) return;
      await hand.pause(700);
      if (onPractice(ctx) && mine()) await clickIf(hand, `${root} button[data-action="yes"]`, 10);
      await hand.pause(1500);
    } finally { if (mine()) await shutRepairs(); }
  }),
];

export const DECORATIONS_STEPS = Object.freeze([...SHOW, ...SETUP].map((s) => Object.freeze(s)));
