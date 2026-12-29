// Chapter of the welcome tour's The map, Traps and hazards (engines/traps/, shell/traps.mjs, ui/trap-panel.mjs). A region
// between Aria and Brute holds a trap: Aria walks in and it goes off. Then where it is set: its look, when it goes off,
// and what can be changed about it; and the chapter's row.
//
// What the chapter writes stays on this screen: the row through ctx.set, the region on the practice scene (each step puts
// it back as it wants it, armed). "Save as my trap" asks for a name and saves for good, so it is only pointed at.
import { ID } from "../core/model.mjs";
import { PRACTICE_FLAG } from "../shell/cutscene-practice-scene.mjs";
import { kindFlags } from "../ui/region-panel-model.mjs";
import { trapDefaults } from "../engines/traps/trap-model.mjs";
import { WALL_THICK } from "../engines/motion/wall-paint.mjs";
import { point, piece, resetPracticeTokens, panelOn, freshField, openSection, panelSeg, panelChoose, walkTo, lookAt, onPractice, openSheet, asidePosition, dialogAside, closeApp, waitFor, PANEL, CLEAR } from "./tour-kit.mjs";
import { demoKit, clickIf, chooseIf, onField } from "./tour-demo.mjs";
import { optionStep } from "./tour-options.mjs";
import { panelZoom } from "./chapter-region-panel.mjs";

const kit = demoKit("Traps and hazards");
const { safe, offOn } = kit;

// ---- where things happen, in scene pixels: three squares by three between Aria (1050, 850) and Brute (1550, 850), its
// middle on their row; what the camera frames has Aria's start in it too.
const FLOOR = Object.freeze({ type: "rectangle", x: 1200, y: 700, width: 300, height: 300 });
const MIDDLE = Object.freeze({ x: FLOOR.x + FLOOR.width / 2, y: FLOOR.y + FLOOR.height / 2 });
const FIELD = Object.freeze({ x: 1000, y: 700, width: 600, height: 300 });
const FIELD_MID = Object.freeze({ x: FIELD.x + FIELD.width / 2, y: FIELD.y + FIELD.height / 2 });
// A practice wall between the trap and Brute, for the step that slides one open; it goes with the step.
const BEHIND = Object.freeze([1500, 700, 1500, 1000]);
// Blades between the plate and Brute, for the step where one trap sets off another; they go with the step.
const BLADES = Object.freeze({ type: "rectangle", x: 1500, y: 700, width: 200, height: 300 });
const DO = (action) => `${PANEL} [data-do="${action}"]`;
const LOOK = (kind) => `${PANEL} [data-trap="${kind}"]`;

// The practice region with `trap` in it, armed (every setting written: Foundry adds to what is saved and takes nothing
// away), or with none: open ground, for the step that makes it one.
async function floor(ctx, trap) {
  const [doc = null] = (await piece(ctx, "Region", "trap", [{ name: "Practice trap", shapes: [{ ...FLOOR }], flags: { [ID]: trap ? { ...kindFlags("trap"), trap } : kindFlags("ground") } }])) ?? [];
  if (!doc) return null;
  const own = doc.flags?.[ID] ?? {}, armed = { is: "armed", n: own.trapState?.n ?? 0, token: null };
  // (The state first: a trap that has gone off is put back before its look changes under it.)
  if (own.trapState && own.trapState.is !== "armed") await doc.update({ [`flags.${ID}.trapState`]: armed });
  if (trap) await doc.update(Object.fromEntries(Object.entries({ ...kindFlags("trap"), trap }).map(([k, v]) => [`flags.${ID}.${k}`, v])));
  else if (own.trap) { await ctx.scene.deleteEmbeddedDocuments("Region", [doc.id]); return floor(ctx, null); }
  return doc;
}
// Every step starts a new turn: no panel left open, Aria and Brute home (before the trap is armed again, so nobody sets
// it off on the way), the region as the step wants it.
async function staged(ctx, trap = trapDefaults("spikes")) {
  await freshField(kit, ctx);
  if (!onPractice(ctx)) return null;
  await safe("the practice tokens", () => resetPracticeTokens(ctx));
  ctx.clock({ hour: 11, weather: CLEAR });
  return (await safe("the practice trap", () => floor(ctx, trap))) ?? null;
}
const stepIn = async (hand, ctx, ms = 3200) => { await safe("Aria's step", () => walkTo(hand, ctx, "Aria", MIDDLE, ms)); };
const onPanel = async (hand, ctx, doc, look) => {
  if (doc) await lookAt(ctx, FIELD_MID, { panel: true, scale: panelZoom(FIELD) });
  return panelOn(hand, ctx, doc, { mine: kit.mine(ctx) }, look);
};

// A hazard of the tour's own, gone with it; Back and Replay find it again, with its choice taken back.
const HAZARD = "Practice dart hall";
async function practiceHazard(ctx) {
  const had = globalThis.game?.actors?.find?.((a) => a.name === HAZARD && a.flags?.[ID]?.[PRACTICE_FLAG]);
  if (had) { for (const item of had.items ?? []) if (item.flags?.[ID]?.hazardLook) await item.unsetFlag?.(ID, "hazardLook"); return had; }
  return ctx.doc("Actor", { name: HAZARD, type: "hazard", img: "icons/svg/hazard.svg", items: [{ name: "Dart", type: "melee" }, { name: "Falling Rocks", type: "action" }] });
}

const SHOW = [
  { kind: "show", say: "Any region can hide a trap. Step in, and up come the spikes.",
    show: async (hand, ctx) => {
      await staged(ctx);
      await lookAt(ctx, FIELD_MID, { scale: 1 });
      await onField(async () => { await hand.pause(900); await stepIn(hand, ctx); });
    } },
];
const SETUP = [
  { kind: "setup", say: "Make the region a <b>Trap</b> in its panel, then pick a look. The dashed outline is yours alone, and nobody else knows it is there.",
    show: async (hand, ctx) => {
      const doc = await staged(ctx, null);
      await onPanel(hand, ctx, doc, async () => {
        if (!(await clickIf(hand, `${PANEL} .an-rp-kind[aria-label="Trap"]`))) return;
        await hand.pause(700);
        if (!(await openSection(hand, "trap"))) return;
        await clickIf(hand, LOOK("pit"));
        await hand.pause(1200);
        await stepIn(hand, ctx, 3000);
      });
    } },
  { kind: "setup", say: "<b>Goes off</b> has it wait for a step, for your word, or run all the time. Set off, Reset and Disarm are at the foot of the panel.",
    show: async (hand, ctx) => {
      const doc = await staged(ctx, trapDefaults("jet"));
      await onPanel(hand, ctx, doc, async () => {
        if (!(await openSection(hand, "trapGoes"))) return;
        await panelSeg(hand, "When", "say");
        await hand.pause(700);
        await clickIf(hand, DO("setOff"));
        await hand.pause(2600);
        await clickIf(hand, DO("reset"));
        await hand.pause(900);
      });
    } },
  { kind: "setup", say: "<b>Rolls</b> has the trap ask for a roll in your game's own terms. When it catches someone, a chat card has the buttons; nothing is rolled by itself.",
    show: async (hand, ctx) => {
      const doc = await staged(ctx, trapDefaults("jet"));
      await onPanel(hand, ctx, doc, async () => {
        if (!(await openSection(hand, "trapRolls"))) return;
        await hand.pause(500);
        if (!(await panelSeg(hand, "Asks for", "both"))) await panelSeg(hand, "Asks for", "damage");
        await hand.pause(2600);
      });
    } },
  { kind: "setup", say: "<b>Changes a wall</b> gives the trap a wall or a door to work: click one on the map, then have it break, slide open or shut. Reset puts it back, unless it broke.",
    show: async (hand, ctx) => {
      if (!(await staged(ctx, trapDefaults("plate")))) return;
      const [wall = null] = (await safe("the practice wall", () => piece(ctx, "Wall", "trap-wall", [{ c: [...BEHIND], flags: { [ID]: { material: "dressed", age: 0, thick: WALL_THICK } } }]))) ?? [];
      if (!wall) return;
      try {
        const doc = await floor(ctx, { ...trapDefaults("plate"), changes: [{ wall: wall.id, does: "slide", at: null }] });
        await onPanel(hand, ctx, doc, async () => {
          if (!(await openSection(hand, "trapWall"))) return;
          await point(hand, DO("pick"));
          await hand.pause(1200);
          await clickIf(hand, DO("setOff"));
          await hand.pause(3000);
          await clickIf(hand, DO("reset"));
          await hand.pause(2400);
        });
      } finally { if ([...(ctx.scene?.walls ?? [])].some((w) => w.id === wall.id)) await safe("taking the practice wall away", () => ctx.scene.deleteEmbeddedDocuments("Wall", [wall.id])); }
    } },
  { kind: "setup", say: "<b>Sets off others</b> links traps: step on this plate and the blades beyond it swing. Give each its own wait, and a row of them goes off one after another.",
    show: async (hand, ctx) => {
      if (!(await staged(ctx, trapDefaults("plate")))) return;
      const [blades = null] = (await safe("the practice blades", () => piece(ctx, "Region", "trap-blades", [{ name: "Practice blades", shapes: [{ ...BLADES }], flags: { [ID]: { ...kindFlags("trap"), trap: { ...trapDefaults("blade"), when: "say" } } } }]))) ?? [];
      if (!blades) return;
      try {
        const doc = await floor(ctx, { ...trapDefaults("plate"), sets: [blades.id] });
        await onPanel(hand, ctx, doc, async () => {
          if (!(await openSection(hand, "trapSets"))) return;
          await point(hand, DO("pickTrap"));
          await hand.pause(1200);
          await clickIf(hand, DO("setOff"));
          await hand.pause(4200);
        });
      } finally { if ([...(ctx.scene?.regions ?? [])].some((r) => r.id === blades.id)) await safe("taking the practice blades away", () => ctx.scene.deleteEmbeddedDocuments("Region", [blades.id])); }
    } },
  { kind: "setup", say: "<b>Customize</b> changes what it is made of, its colour, speed and sound, or shows a picture of your own. Save as my trap keeps the result for other regions.",
    show: async (hand, ctx) => {
      const doc = await staged(ctx, trapDefaults("rune"));
      await onPanel(hand, ctx, doc, async () => {
        if (!(await openSection(hand, "trapLook"))) return;
        await clickIf(hand, `${PANEL} .an-trap-colours button[aria-label="Blue"]`);
        await hand.pause(500);
        await panelChoose(hand, "Bursts into", "cold");
        await hand.pause(500);
        await point(hand, DO("save"));
        await hand.pause(600);
        await clickIf(hand, DO("setOff"));
        await hand.pause(3000);
      });
    } },
  { kind: "setup", say: "A hazard's own sheet needs no region: its strikes and actions play a look by themselves. <b>Looks</b> in its header changes each one, and its play button shows it without a roll.",
    // (Only Pathfinder 2e and Starfinder 2e have hazard sheets.)
    when: (env) => ["pf2e", "sf2e"].includes(env?.systemId),
    show: async (hand, ctx) => {
      await staged(ctx);
      const mine = kit.mine(ctx), actor = await safe("the practice hazard", () => practiceHazard(ctx));
      if (!actor) return;
      const id = `${ID}-hazard-${String(actor.uuid).replace(/[^\w-]/g, "-")}`;
      try {
        await lookAt(ctx, FIELD_MID, { scale: 1 });
        const root = await openSheet(hand, ctx, actor);
        // (Low, it leaves the caption its place at the foot of the screen.)
        await safe("the sheet moved aside", () => actor.sheet?.setPosition?.({ ...asidePosition(actor.sheet), height: 440 }));
        if (!root || !(await clickIf(hand, `${root} .${ID}-hazard`))) return;
        if (!(await waitFor(hand, `#${id} .an-hazard-line`))) return;
        await safe("the sheet closed", () => actor.sheet?.close?.());
        dialogAside(`#${id}`); ctx.track?.({ close: () => closeApp(id) });
        await hand.pause(900);
        await clickIf(hand, `#${id} button[aria-label="Play Dart"]`);
        await hand.pause(2600);
        await chooseIf(hand, `#${id} select[aria-label="Look of Dart"]`, "blade");
        await hand.pause(900);
        await clickIf(hand, `#${id} button[aria-label="Play Dart"]`);
        await hand.pause(3000);
      } finally { if (mine()) { await closeApp(id); await safe("the sheet closed", () => actor.sheet?.close?.()); } }
    } },
];
const OPTIONS = [
  optionStep("impacts", "trapsHazards", null, (hand, ctx) => onField(() => offOn(hand, ctx, "trapsHazards", async (on) => {
    await staged(ctx);
    await stepIn(hand, ctx, on ? 3000 : 1800);
  })), { stage: (_hand, ctx) => staged(ctx), focus: () => FIELD }),
];

export const TRAPS_STEPS = Object.freeze([...SHOW, ...SETUP, ...OPTIONS].map((step) => Object.freeze(step)));
