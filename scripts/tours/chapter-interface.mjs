// Chapter 32 of the welcome tour's The GM's table tools, Interface and performance. Animater's buttons have a group of
// their own in the scene controls; the Interface & performance tab tunes which of them show, how much this computer
// draws (quality), whether the workspace tucks itself away while an animation plays, how windows' open and close icons
// show on the map, and the speed-ups Animater lays over Sequencer. The show points at three of the buttons and sets off
// a blast; the setup step opens the tab; then one step per claimed row and its extra, in the tab's order (hoverExplain
// and regionPanelOpens sit in this tab but belong to other chapters).
//
// What the chapter writes stays in the tour's settings layer or on the practice scene: every setting, the buttons'
// switches among them, goes through ctx.set (a tool switch's onChange redraws this screen's controls with reset: true,
// which can leave the Animater group, so the group is opened again after each change); the one practice window wall is
// made on the practice scene through ctx.scene. Blasts and moments go off only while this screen shows the practice
// scene. A workspace the tour opens is tracked by workspaceAt; one the GM had open is borrowed and put back.
import { ID } from "../core/model.mjs";
import { WALL_THICK } from "../engines/motion/wall-paint.mjs";
import { read, point, tool, control, SETTINGS, animaterControls, showTools, lookAt, fieldBeside, settingsEdge, onPractice, api, quietly, setting, settingsAside, workspaceAt, workspaceOf, pair, selectOnly, releaseAll, resetPracticeTokens } from "./tour-kit.mjs";
import { demoKit, ensure, onField } from "./tour-demo.mjs";
import { optionStep, rowOf } from "./tour-options.mjs";

// The chapter's turns and warnings (tour-demo.mjs).
const kit = demoKit("Interface and performance");
const { safe } = kit;

// ---- where things happen, in scene pixels: the midpoint between Aria (centre 1050, 850) and Brute (1550, 850), and the
// practice window: a glass window wall two and a half squares right of Brute (within three squares of him: near; seven
// and a half from Aria: far), clear of both tokens.
const MID = Object.freeze({ x: 1300, y: 850 });
const FIELD = Object.freeze({ x: 1400, y: 850 });
const WINDOW_C = Object.freeze([1800, 650, 1800, 1050]);
// What the option steps frame with Aria and Brute (fieldBeside's focus, scene pixels): the blast and shockwave round the
// midpoint, and the practice window.
const BLAST_FOCUS = Object.freeze({ x0: MID.x - 250, y0: MID.y - 250, x1: MID.x + 250, y1: MID.y + 250 });
const WINDOW_FOCUS = Object.freeze({ x0: WINDOW_C[0], y0: WINDOW_C[1], x1: WINDOW_C[2], y1: WINDOW_C[3] });
const SHOCK = Object.freeze({ kind: "shock", where: "point", x: MID.x, y: MID.y, radius: 250 });
const PULSE = Object.freeze({ kind: "pulse", where: "screen" });
// The quality levels shown, in order (Off draws nothing, so it is not one of them).
const QUALITIES = Object.freeze(["full", "light", "balanced", "low"]);
// The buttons the controlButtons step hides and shows again: [switch, tool].
const BUTTONS = Object.freeze([["toolMoments", "animaterMoments"], ["toolEnergyBlast", "animaterEnergyBlast"]]);

// ---- Animater's api, only while this screen shows the practice scene (main.mjs api.energyBlast, api.moment).
function blast(ctx, kind = "fire", at = MID, squares = 2) {
  if (!onPractice(ctx)) return false;
  try { return api()?.energyBlast?.({ kind, x: at.x, y: at.y, squares }) === true; } catch (error) { kit.quiet(`the ${kind} blast`, error); return false; }
}
function moment(ctx, asked) {
  if (!onPractice(ctx)) return null;
  try { return api()?.moment?.({ ...asked }) ?? null; } catch (error) { kit.quiet(`the ${asked.kind} moment`, error); return null; }
}
// Blasts on, on this screen and for the table (the blast and the shock depend on them), through the layer.
async function blastsOn(ctx) {
  for (const key of ["energyBlast", "energyBlastLocal"]) await ensure(ctx, key, true);
}

// ---- the practice window: a glass window wall (CLOSING_WINDOWS), painted (a bare wall draws nothing on the token
// layer: seen live, the icon whose look the step sets stood alone in the grass), found again by its tourWall flag. Made
// once, only on the practice scene, through ctx.scene; its icon is drawn when it is made (createWall).
async function windowWall(ctx) {
  if (!onPractice(ctx)) return null;
  const found = [...(ctx.scene?.walls ?? [])].find((w) => w?.flags?.[ID]?.tourWall === true);
  if (found) return found;
  const [made = null] = (await ctx.scene.createEmbeddedDocuments("Wall", [{ c: [...WINDOW_C], flags: { [ID]: { window: "glassWindow", tourWall: true, material: "dressed", age: 0, thick: WALL_THICK } } }])) ?? [];
  return made;
}

// Every step starts a new turn; on the practice scene Aria and Brute stand where they began, nobody selected, and the
// camera on the field. False off the practice scene.
async function stage(ctx, { zoom = false } = {}) {
  kit.begin(ctx);
  if (!onPractice(ctx)) return false;
  releaseAll();
  await safe("Aria and Brute put back", () => resetPracticeTokens(ctx, { animate: false }));
  await lookAt(ctx, FIELD, { ms: 400, ...(zoom ? { scale: 0.7 } : {}) });
  return true;
}
// A show or setup step: staged, then `look(hand, ctx)`. Off the practice scene the caption still gets its moment.
const step = (kind, say, look) => ({ kind, say,
  show: async (hand, ctx) => {
    if (!(await stage(ctx, { zoom: kind === "show" }))) return hand.pause(2500);
    await look(hand, ctx);
  } });
const option = (row, field, demo, more = {}) => optionStep("interface", row, field, demo, { stage: (hand, ctx) => stage(ctx), ...more });

// ---- the controlButtons step: one button's switch off and on again, with the controls opened after each change.
// While it is hidden the group is waited for by the other of the two buttons when that one shows, else by Weather.
async function hideAndShow(hand, ctx, key, name) {
  const other = () => BUTTONS.find(([k, n]) => n !== name && read(k) !== false)?.[1] ?? "animaterWeather";
  await kit.keeping(ctx, key, async (was) => {
    if (was === false) { await quietly(ctx, key, true); await hand.pause(300); }
    await animaterControls(hand, name);
    const el = await point(hand, tool(name));
    const rect = el?.getBoundingClientRect?.() ?? null;
    await hand.pause(500);
    await setting(hand, ctx, key, false);
    await hand.pause(300);
    await animaterControls(hand, other());
    // Where the button was: the hand only goes there (nothing to press, the next button has moved up into its place).
    if (rect && (rect.width > 0 || rect.height > 0)) await hand.moveTo({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }, 700);
    await hand.pause(1500);
    await setting(hand, ctx, key, true);
    await hand.pause(300);
    await animaterControls(hand, name);
    await point(hand, tool(name));
    await hand.pause(1200);
    if (was === false) await quietly(ctx, key, false);
  });
}

// ---- the chapter
const SHOW = [
  step("show", "Animater's buttons have a group of their own in the scene controls. This chapter tunes which ones you see and how much your computer draws.", async (hand, ctx) => {
    await showTools(ctx, ["toolMoments", "toolEnergyBlast", "toolWeather"]);
    await animaterControls(hand, "animaterMoments");
    for (const name of ["animaterMoments", "animaterEnergyBlast", "animaterWeather"]) { await point(hand, tool(name)); await hand.pause(500); }
    await blastsOn(ctx);
    await onField(async () => { blast(ctx); await hand.pause(3000); });
  }),
];

const SETUP = [
  step("setup", "All of this lives in the Interface &amp; performance tab. Most of it is set for this screen only.", async (hand, ctx) => {
    await settingsAside(ctx, "interface");
    for (const row of ["quality", "controlButtons"]) { await point(hand, `${SETTINGS} [data-row="${row}"]`); await hand.pause(900); }
  }),
];

const OPTIONS = [
  // Each level in turn with the same blast and shockwave at the midpoint, then the level it was.
  option("quality", null, async (hand, ctx) => {
    await blastsOn(ctx);
    await onField(() => kit.each(hand, ctx, "quality", QUALITIES, async () => {
      blast(ctx);
      moment(ctx, SHOCK);
      await hand.pause(2600);
    }));
  }, { focus: BLAST_FOCUS }),
  // A checklist row with no setting of its own: its caption is the row's own title and about (SETTINGS_TABS, read when
  // shown). Moments, then Energy blast: hidden, the controls opened again, then shown again.
  { ...option("controlButtons", null, async (hand, ctx) => {
    for (const [key, name] of BUTTONS) {
      await point(hand, control(key));
      await hand.pause(400);
      await hideAndShow(hand, ctx, key, name);
    }
  }), caption: () => { const row = rowOf("controlButtons"); return { name: row.title, hint: row.about }; } },
  // The workspace on Recipes, then the workspace's own tuck (what Local preview and Play at table call) with a pulse:
  // with it on the window tucks away and comes back; with it off it stays. Not on the field (onCanvas would hide the
  // window this step is about).
  option("tuckDuringPlayback", null, async (hand, ctx) => {
    if (!(await workspaceAt(hand, ctx, "recipes"))) return;
    await hand.pause(600);
    await kit.each(hand, ctx, "tuckDuringPlayback", [true, false], async () => {
      let restore = null;
      try {
        restore = (await workspaceOf()?.tuckForPlayback?.(2600)) ?? null;
        moment(ctx, PULSE);
        await hand.pause(2800);
      } finally { if (restore) { try { await restore(); } catch { /* closed */ } } }
    });
  }),
  // The practice window's icon: as usual; faint with Aria (far) selected; faint with Brute (near) selected, where it
  // shows; only when near with Aria selected. Then the value it was, and nobody selected.
  option("windowIcons", null, (hand, ctx) => kit.keeping(ctx, "windowIcons", async (was) => {
    const mine = kit.mine(ctx);
    const wall = await safe("the practice window", () => windowWall(ctx));
    const { aria, brute } = pair(ctx);
    const pick = (who) => { if (!onPractice(ctx) || !mine()) return; if (who) selectOnly(who); else releaseAll(); };
    try {
      await onField(async () => {
        // The settings window is hidden for the demo: Aria, Brute and the window framed across the whole map.
        if (wall) await fieldBeside(ctx, settingsEdge(), { ms: 300, focus: WINDOW_FOCUS });
        for (const [value, who] of [["usual", null], ["faint", aria], ["faint", brute], ["near", aria]]) {
          pick(who);
          await setting(hand, ctx, "windowIcons", value);
          await hand.pause(2200);
        }
      });
      if (was !== undefined && was !== "near") await setting(hand, ctx, "windowIcons", was);
    } finally { if (mine() && onPractice(ctx)) releaseAll(); }
  }), { focus: WINDOW_FOCUS }),
  // Explain only: the speed-ups make no visible difference by design (the hint says so); the real comparison is
  // api.sequencerSpeedups.benchmark(), about a minute, too long for a step. The switch off and on, the recheck at 10
  // frames then 30, then each back as it was; nothing is played.
  option("sequencerSpeedups", null, (hand, ctx) => kit.offOn(hand, ctx, "sequencerSpeedups", () => hand.pause(1500)), { explainOnly: true }),
  option("sequencerSpeedups", "sequencerSpeedupRefresh", (hand, ctx) => kit.each(hand, ctx, "sequencerSpeedupRefresh", [10, 30], () => hand.pause(1500)), { explainOnly: true }),
];

export const INTERFACE_STEPS = Object.freeze([...SHOW, ...SETUP, ...OPTIONS].map((s) => Object.freeze(s)));
