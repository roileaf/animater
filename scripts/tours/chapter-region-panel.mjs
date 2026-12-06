// Chapter 20 of the welcome tour's The map, The region panel. One floated panel holds every Animater setting of a map
// region: its heading (dragged about, Foundry's configuration a click away), the kind of region, then the sections that
// kind uses. The chapter walks a yard of open ground through its Ground, Steps and Look sections, a jetty through Deck
// and a raised stage through Height, then the row that says which press opens the panel on the map.
//
// The field gets its practice pieces once, by their tags (piece): a grass yard, a still inlet with a wooden jetty built
// out over its edge, and a stage raised 10 above the floor. What the chapter writes stays on this screen: the one
// setting through ctx.set, the regions on the practice scene. The panel saves to the practice region it shows, and every
// step puts each region back as it was made (only the keys that differ). The panel is closed by its own Close button,
// sheets without saving, the steps window by closing it. The heading's delete and hole buttons are never pressed, and
// its configuration cog only pointed at. Option steps carry no `say` (their caption is the setting's own).
import { ID } from "../core/model.mjs";
import { kindFlags } from "../ui/region-panel-model.mjs";
import { waterKindFlags } from "../engines/motion/region-steps.mjs";
import { here, waitFor, point, piece, inSheet, resetPracticeTokens, panelOn, freshField, openSection, panelSeg, panelSwitch, panelChoose, appOpen, closeApp, walkTo, lookAt, mapSpan, panelDock, panelWidth, settingsEdge, PANEL, CLEAR } from "./tour-kit.mjs";
import { demoKit, clickIf } from "./tour-demo.mjs";
import { optionStep } from "./tour-options.mjs";

// The chapter's turns, warnings and setting demos (tour-demo.mjs).
const kit = demoKit("Region panel");
const { safe, each } = kit;
const KIND = (label) => `${PANEL} .an-rp-kind[aria-label="${label}"]`;
const SWITCH = (label) => `${PANEL} button[role="switch"][aria-label="${label}"]`;
// The gestures regionPanelOpens offers (engines/regions/panel-gesture.mjs PANEL_OPENS), each shown on the region's sheet.
const OPENS = Object.freeze(["right", "shift", "double", "sheet"]);

// ---- the practice pieces, made once (Back and Replay find them again by their tags)
const rect = (x, y, width, height) => ({ type: "rectangle", x, y, width, height });
const centre = (s) => ({ x: s.x + s.width / 2, y: s.y + s.height / 2 });
// Each region as it was made: its shape and its own flags. A step's stage puts back only what differs.
const YARD = Object.freeze({ shape: rect(300, 300, 600, 400), flags: kindFlags("ground") });
const INLET = Object.freeze({ shape: rect(300, 1100, 600, 500), flags: { ...kindFlags("water"), ...waterKindFlags({}, "still") } });
// A deck: Ground built out over water (region-panel-model.mjs regionKindOf), half on the shore, half over the inlet.
const JETTY = Object.freeze({ shape: rect(525, 950, 150, 400), flags: kindFlags("deck") });
// A raised part (engines/regions/heights.mjs readHeight). Not named "Raised ...", so the panel never renames it.
const STAGE = Object.freeze({ shape: rect(2000, 1200, 500, 400), flags: { ...kindFlags("ground"), height: 10 } });
const region = (tag, name, made) => (ctx) => piece(ctx, "Region", tag, [{ name, shapes: [made.shape], flags: { [ID]: made.flags } }]);
const yard = region("yard", "Practice yard", YARD);
const inlet = region("inlet", "Practice inlet", INLET);
const jetty = region("jetty", "Practice jetty", JETTY);
const stage = region("stage", "Practice stage", STAGE);
const first = async (make, ctx) => [].concat((await safe("a practice region", () => make(ctx))) ?? [])[0] ?? null;

// What the panel steps may change on each region, as plain: its kind's flags, then the keys a step's clicks save (an
// unset key counts as plain). Steps are a list; the rest compare as they are.
const PLAIN = Object.freeze({
  yard: { ...YARD.flags, texture: "", steps: [], stepsFloor: "", step: 0, stepAt: null, stepHidden: false, tokenshade: "" },
  jetty: { ...JETTY.flags, dockStyle: "", overPosts: true },
  stage: { ...STAGE.flags, edgeKind: "", cliffLook: "" },
});
const same = (a, b) => (Array.isArray(a) || Array.isArray(b) ? JSON.stringify(a ?? []) === JSON.stringify(b ?? []) : a === b);
async function plain(ctx, make, want) {
  const doc = await first(make, ctx), own = doc?.flags?.[ID];
  if (!own) return;
  const change = Object.entries(want).filter(([k, v]) => !same(own[k] ?? v, v));
  if (change.length) await doc.update(Object.fromEntries(change.map(([k, v]) => [`flags.${ID}.${k}`, v])));
}

// Every step starts a new turn from the same field: no panel or steps window open, the pieces there and plain, Aria
// and Brute home, a clear late morning.
async function staged(hand, ctx) {
  // A panel a cut step left open (its finally runs late, and no longer counts as current) is closed here.
  await freshField(kit, ctx, [["the yard", yard], ["the inlet", inlet], ["the jetty", jetty], ["the stage", stage]]);
  // So is the yard's steps window a cut Steps step left open.
  await safe("the steps window", async () => { const doc = await first(yard, ctx); if (doc) await closeApp(`${ID}-steps-${doc.id}`); });
  await safe("the yard", () => plain(ctx, yard, PLAIN.yard));
  await safe("the jetty", () => plain(ctx, jetty, PLAIN.jetty));
  await safe("the stage", () => plain(ctx, stage, PLAIN.stage));
  await safe("the practice tokens", () => resetPracticeTokens(ctx));
  ctx.clock({ hour: 11, weather: CLEAR });
}
// The zoom that fits `shape` (scene pixels) whole in the open map left of where the region panel docks (tour-kit
// panelDock), with a square of margin round it, never past full size (pure but for the screen). lookAt keeps the zoom it
// has unless given one: seen live, the yard framed at the chapter's starting zoom reached in under the panel all the
// same, and the stage was a sliver at the edge.
export function panelZoom(shape, { right = panelDock(settingsEdge(), panelWidth()), h = globalThis.innerHeight ?? 900 } = {}) {
  const { start, end } = mapSpan(right);
  return Math.min(1, (0.85 * Math.max(200, end - start)) / (shape.width + 200), (0.7 * h) / (shape.height + 200));
}
// A region's panel (tour-kit panelOn) with the camera on the region first, since the panel opens by it on screen: framed
// whole beside where the panel docks (panelZoom; `view`, a shape round more than the region, when the step is about its
// surroundings too: the jetty with the water under it), then the panel opened there.
const onPanel = async (hand, ctx, doc, made, look, view = made.shape) => {
  // (Framed here, so panelOn is given no `at` of its own: it would pan again to the same spot.)
  if (doc) await lookAt(ctx, centre(view), { panel: true, scale: panelZoom(view) });
  return panelOn(hand, ctx, doc, { mine: kit.mine(ctx) }, look);
};
// The jetty with the inlet it stands out over, framed together: the posts and the rails are in the water.
const PIER_VIEW = Object.freeze(rect(300, 950, 600, 650));
// A choice's options as the panel drew them, else none.
const optionsOf = (sel) => [...(here(sel)?.options ?? [])].map((o) => o.value);

// ---- the chapter
const SHOW = [
  { kind: "show", say: "Every region setting lives in one panel beside the map.",
    show: async (hand, ctx) => {
      await staged(hand, ctx);
      await onPanel(hand, ctx, await first(yard, ctx), YARD, () => hand.pause(2500));
    } },
];

const SETUP = [
  { kind: "setup", say: "Its heading moves it out of the way and has Foundry's own configuration a click away. The row below says what the region is, and the region follows at once.",
    show: async (hand, ctx) => {
      await staged(hand, ctx);
      await onPanel(hand, ctx, await first(yard, ctx), YARD, async () => {
        const head = await waitFor(hand, `${PANEL} .an-rp-head`, 10);
        if (head) {
          // The heading drags with listeners on the document (region-panel.mjs startDrag): the moves and the release are
          // sent from the heading and bubble up to them. Sent from the document itself, Foundry's own pointerup handler
          // reads a target with no element under it and throws.
          const r = head.getBoundingClientRect();
          await hand.drag(head, { x: r.left + r.width / 2 - 200, y: r.top + r.height / 2 }, 900, { receiver: head });
        }
        await point(hand, `${PANEL} .an-rp-config`);
        for (const kind of ["Water", "Ground"]) {
          if (!(await clickIf(hand, KIND(kind)))) return;
          await waitFor(hand, `${KIND(kind)}[aria-pressed="true"]`, 10);
          await hand.pause(1400);
        }
      });
    } },
  { kind: "setup", say: "Ground picks what the floor is made of and paints it over the map.",
    show: async (hand, ctx) => {
      await staged(hand, ctx);
      // The practice scene paints its regions' floors (floorTextures "on"), so the yard comes painted already and the
      // switch would take the paint away. Unpainted here first (the next stage puts it back as made), the floor picked
      // shows only once the switch paints it.
      const doc = await first(yard, ctx);
      if (doc && doc.flags?.[ID]?.texture !== "off") await safe("the yard unpainted", () => doc.update({ [`flags.${ID}.texture`]: "off" }));
      await onPanel(hand, ctx, doc, YARD, async () => {
        if (!(await openSection(hand, "ground"))) return;
        // Cobbles where the list has them, else its first floor of its own ("From the scene" is the empty one).
        const sel = `${PANEL} select[aria-label="Floor"]`, list = optionsOf(sel);
        await panelChoose(hand, "Floor", list.includes("cobbles") ? "cobbles" : list.find((v) => v && v !== "grass") ?? "stone");
        await hand.pause(800);
        await panelSwitch(hand, "Floor texture");
        await hand.pause(1800);
      });
    } },
  { kind: "setup", say: "A region built out over water reads as a deck: old boards or a railed pier, with posts in the water.",
    show: async (hand, ctx) => {
      await staged(hand, ctx);
      await onPanel(hand, ctx, await first(jetty, ctx), JETTY, async () => {
        if (!(await openSection(hand, "deck"))) return;
        await panelSeg(hand, "Built as", "railed");
        await hand.pause(1200);
        await panelSwitch(hand, "Posts");
        await hand.pause(1800);
      }, PIER_VIEW);
    } },
  { kind: "setup", say: "Steps are the states a region moves through, rain-soaked or trampled; Edit steps opens their full list.",
    show: async (hand, ctx) => {
      await staged(hand, ctx);
      const doc = await first(yard, ctx), id = doc ? `${ID}-steps-${doc.id}` : null, mine = kit.mine(ctx);
      try {
        await onPanel(hand, ctx, doc, YARD, async () => {
          if (!(await openSection(hand, "steps"))) return;
          if (await clickIf(hand, `${PANEL} .an-rp-steps button[data-step="1"]`)) await hand.pause(1400);
          // Edit steps closes the panel and opens the region's steps window.
          if (!(await clickIf(hand, `${PANEL} [data-section="steps"] .an-rp-more.an-rp-link`))) return;
          if (!(await appOpen(hand, ctx, id))) return;
          const look = `#${id} select[aria-label="Step 1 look"]`;
          if (await waitFor(hand, look, 10)) await point(hand, look);
          await hand.pause(1800);
        });
      } finally { if (id && mine()) await closeApp(id); }
    } },
  { kind: "setup", say: "Look gives every creature inside a Tokenshade look, and More softens the region's edge.",
    show: async (hand, ctx) => {
      await staged(hand, ctx);
      // A creature inside for the look to show on: Aria walks into the yard (the next stage puts her back). Seen live,
      // she stood outside it and the look was chosen with nobody to wear it.
      await walkTo(hand, ctx, "Aria", centre(YARD.shape), 600);
      await onPanel(hand, ctx, await first(yard, ctx), YARD, async () => {
        if (!(await openSection(hand, "look"))) return;
        // The first look the GM's Tokenshade offers ("None" is the empty one); none offered, only the list is shown.
        const sel = `${PANEL} select[aria-label="Animater look"]`, look = optionsOf(sel).find(Boolean);
        if (look) await panelChoose(hand, "Animater look", look);
        else if (await waitFor(hand, sel, 10)) await point(hand, sel);
        await hand.pause(1200);
        if (!(await clickIf(hand, `${PANEL} [data-section="look"] .an-rp-more[aria-expanded="false"]`))) return;
        if (await waitFor(hand, SWITCH("Soft edge"), 10)) await point(hand, SWITCH("Soft edge"));
        await hand.pause(1200);
      });
    } },
  { kind: "setup", say: "A raised part of the map shows Height first: how high it stands and how its cliff looks.",
    show: async (hand, ctx) => {
      await staged(hand, ctx);
      await onPanel(hand, ctx, await first(stage, ctx), STAGE, async () => {
        if (!(await openSection(hand, "height"))) return;
        const field = `${PANEL} [data-section="height"] input[aria-label="Height"]`;
        for (let i = 0; i < 2; i++) {
          // Each press saves from the height drawn: the next waits for the panel to draw the new one.
          const was = here(field)?.value;
          if (!(await clickIf(hand, `${PANEL} [data-section="height"] button[aria-label="Higher"]`))) return;
          for (let tries = 0; tries < 10 && here(field)?.value === was; tries++) await hand.pause(100);
        }
        await hand.pause(800);
        await panelSeg(hand, "Cliff look", "earth");
        await hand.pause(1800);
      });
    } },
];

// The region's sheet on its Animater tab once per gesture: the hint there names the press chosen. The sheet is opened
// afresh each time, since Animater's tab is drawn into it once (main.mjs renderRegionConfig skips a sheet that has it).
const OPTIONS = [
  optionStep("interface", "regionPanelOpens", null, async (hand, ctx) => {
    const doc = await first(yard, ctx);
    if (!doc) return;
    await each(hand, ctx, "regionPanelOpens", OPENS, () => inSheet(hand, ctx, doc, { tab: "animater", mine: kit.mine(ctx) }, async (root) => {
      const hint = `${root} p.hint`;
      if (await waitFor(hand, hint, 10)) await point(hand, hint);
      await hand.pause(1600);
    }));
    // The yard whose sheet the hint is read from, framed beside the settings window (its sheet opens aside, over it).
  }, { stage: staged, focus: () => YARD.shape }),
];

export const REGION_PANEL_STEPS = Object.freeze([...SHOW, ...SETUP, ...OPTIONS].map((step) => Object.freeze(step)));
