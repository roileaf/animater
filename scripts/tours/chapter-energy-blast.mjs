// Chapter 31 of the welcome tour's The GM's table tools, Energy blast. The Energy blast button asks for a kind of energy,
// then a ring follows the pointer until the GM clicks where it goes off: a flash, a shockwave bending the ground, a mark
// left behind, what it does to the creatures it catches, and with Breakable props on, what it breaks (main.mjs askBlast,
// fireBlast; engines/motion/energy-blast.mjs). The GM can make blasts of their own (blast-variants.mjs). The show sets
// one off between Aria and Brute; the setup steps go through the kind picker and the ring, a new blast of one's own,
// editing it and deleting it; then one step for the row and one for each of its extras.
//
// What the chapter writes stays on the practice scene or in the tour's settings layer: the switches and the button go
// through ctx.set; the editor's Save and the delete confirm save blastVariants, a write the layer keeps on this screen
// (the GM's own blasts are back as they were when the tour ends). A practice blast the chapter needs it adds through
// ctx.set too. On the practice scene: Breakable props on, a crate made fresh by every stage, Aria and Brute put back
// where they began (a push moved Brute). Every blast, through Animater's api or a press on the map, goes off only while
// this screen shows the practice scene (fireBlast's message is dropped for it; a push writes canvas.scene, the practice
// scene, so only practice tokens move).
//
// The kind picker, the editor, the list of one's own blasts and the delete confirm are DialogV2s: a closer for all of
// them goes to the runner once per play before the first press that opens one, and each is tracked when it comes. A
// ring armed by a step and never fired is called off by a right press on the map (the next stage, or the step's finally
// while the run is current); a Stop ends it with the scene switching back (canvasTearDown).
import { ID } from "../core/model.mjs";
import { read, here, waitFor, point, tool, animaterControls, showTools, lookAt, spot, gesture, cancelAim, wheelAt, onPractice, api, trackDialog, dialogOpen, quietly, setting, resetPracticeTokens, cleanFloor, appOf, asidePosition, toScreen } from "./tour-kit.mjs";
import { demoKit, clickIf, chooseIf, ensure, onField } from "./tour-demo.mjs";
import { optionStep } from "./tour-options.mjs";

// The chapter's turns and warnings (tour-demo.mjs).
const kit = demoKit("Energy blast");
const { safe } = kit;

// ---- where things happen, in scene pixels: the midpoint between Aria (centre 1050, 850) and Brute (1550, 850), Brute
// himself, just left of him (a force blast there catches him only and pushes him right), and the crate, two squares up
// and right of Brute, clear of both tokens and of the breakables room (squares 16 to 24 across).
const MID = Object.freeze({ x: 1300, y: 850 });
const BRUTE = Object.freeze({ x: 1550, y: 850 });
const BESIDE = Object.freeze({ x: 1450, y: 850 });
const CRATE = Object.freeze({ x: 1700, y: 600, size: 100 });
const CRATE_MID = Object.freeze({ x: CRATE.x + CRATE.size / 2, y: CRATE.y + CRATE.size / 2 });
const FIELD = Object.freeze({ x: 1400, y: 760 });
// What the option steps' blasts play on, for the camera beside the settings window (optionStep's `focus`): both tokens
// and the crate, so a blast between them, on Brute, beside him or on the crate is in view. Seen live: the field framed
// small at the window's edge, the blast on the right under it.
const ARENA = Object.freeze({ x: 1000, y: CRATE.y, width: CRATE.x + CRATE.size - 1000, height: 900 - CRATE.y });
// Where the ring comes in from before it settles between the tokens: a little up and left of the midpoint.
const RING_FROM = Object.freeze({ x: 1150, y: 700 });

// ---- a blast through Animater's api (main.mjs api.energyBlast: GM only, a known kind, a point), only while this screen
// shows the practice scene. True when it went off.
function blast(ctx, kind, at, squares = 2) {
  if (!onPractice(ctx)) return false;
  try { return api()?.energyBlast?.({ kind, x: at.x, y: at.y, squares }) === true; } catch (error) { kit.quiet(`the ${kind} blast`, error); return false; }
}
// One set off with the windows over the field hidden, then a look.
const boom = (hand, ctx, kind, at, ms, squares) => onField(async () => { blast(ctx, kind, at, squares); await hand.pause(ms); });

// ---- the crate: any the chapter made before deleted (whole or broken), the scene's Breakable props on, and one whole
// wooden crate made. Only on the practice scene, through ctx.scene.
async function practiceCrate(ctx) {
  if (!onPractice(ctx)) return null;
  const scene = ctx.scene;
  const old = [...(scene.tiles ?? [])].filter((t) => t?.flags?.[ID]?.tourCrate).map((t) => t.id);
  if (old.length) await scene.deleteEmbeddedDocuments("Tile", old);
  if (scene.flags?.[ID]?.breakableProps !== true) await scene.update({ [`flags.${ID}.breakableProps`]: true });
  const [made = null] = (await scene.createEmbeddedDocuments("Tile", [{
    texture: { src: "icons/svg/chest.svg" }, x: CRATE.x, y: CRATE.y, width: CRATE.size, height: CRATE.size,
    flags: { [ID]: { tourCrate: true, prop: { material: "wood" } } },
  }])) ?? [];
  return made;
}

// ---- the blast dialogs (main.mjs askBlast, editBlastVariant, manageBlastVariants): the picker and the editor by their
// classes, the list and the confirm by their titles.
const PICK = ".animater-blast-pick", EDITOR = ".animater-blast-editor";
const MANAGE = "My energy blasts (Animater)", CONFIRM = "Delete blast";
const CLASSES = Object.freeze(["animater-blast-pick", "animater-blast-editor"]);
const isBlastDialog = (a) => !!a?.rendered && (CLASSES.some((c) => a.options?.classes?.includes?.(c) || a.element?.classList?.contains?.(c)) || [MANAGE, CONFIRM].includes(a.options?.window?.title));
const blastDialogs = () => [...(globalThis.foundry?.applications?.instances?.values?.() ?? [])].filter(isBlastDialog);
async function shutDialogs() { for (const app of blastDialogs()) { try { await app.close?.(); } catch { /* closed */ } } }
// The plays that opened one themselves: a closer went to the runner before the press.
const asked = new WeakSet();
const askOnce = (ctx) => { if (!asked.has(ctx)) { asked.add(ctx); ctx.track?.({ close: shutDialogs }); } };
const shutOurs = (ctx) => (asked.has(ctx) ? shutDialogs() : undefined);
// A blast dialog moved to the right edge (tour-kit asidePosition), as a sheet a step opens sits: a dialog opens in the
// middle of the screen, over the tokens the blast is about (seen live: the kind picker, the editor and the list of one's
// own blasts over Aria and the field). Only when it is a window that can be placed.
function aside(sel) {
  const app = appOf(here(sel));
  if (!app?.setPosition) return;
  try { app.setPosition(asidePosition(app)); } catch { /* where it is */ }
}
// The kind picker opened from the button in the Animater controls: its selector, else null. Never over a blast dialog
// the GM has open themselves (the button then does nothing anyway).
async function picker(hand, ctx) {
  if (!onPractice(ctx) || (!asked.has(ctx) && blastDialogs().length)) return null;
  await animaterControls(hand, "animaterEnergyBlast");
  if (!onPractice(ctx) || !here(tool("animaterEnergyBlast"))) return null;
  askOnce(ctx);
  await hand.click(tool("animaterEnergyBlast"));
  if (!(await trackDialog(hand, ctx, PICK, 20))) return null;
  aside(PICK);
  return PICK;
}
// A drop-down or field set in the editor, with a moment to see it. False when it is not there.
async function pick(hand, sel, value, ms = 400) {
  if (!(await chooseIf(hand, sel, value))) return false;
  await hand.pause(ms);
  return true;
}
const field = (name) => `${EDITOR} [name="${name}"]`;

// ---- the ring a kind (or a new blast saved) arms: the engine keeps it to itself, so the play notes when it armed one and
// when its press fired it; a right press calls it off, only while this play's is armed and the practice scene is on
// screen (a scene change ends it by itself).
const armed = new WeakSet();
async function disarm(ctx) {
  if (!armed.has(ctx)) return;
  armed.delete(ctx);
  await cancelAim(ctx);
}
// The ring brought in over the map from `from` to `to` (scene pixels): the hand moves across and the moves go to the canvas
// as a pointer's would (main.mjs aimOnMap draws its ring only on a move over the view). Without them the ring showed only
// when the press fired it, and "a ring follows the pointer" was never seen. Only on the practice scene.
async function bringRing(hand, ctx, from, to, ms = 1200) {
  const view = globalThis.canvas?.app?.view, a = toScreen(from), b = toScreen(to);
  if (!view?.dispatchEvent || !a || !b || !onPractice(ctx)) return;
  const Ctor = globalThis.PointerEvent;
  // (A plain Event with the fields on it where there is no PointerEvent: node tests.)
  const move = (p) => { const fields = { clientX: p.x, clientY: p.y, pointerId: 1, buttons: 0 }; return Ctor ? new Ctor("pointermove", { bubbles: true, cancelable: true, ...fields }) : Object.assign(new Event("pointermove", { bubbles: true, cancelable: true }), fields); };
  await hand.moveTo(a, 400);
  const steps = 10;
  for (let i = 0; i <= steps; i++) {
    const p = { x: a.x + ((b.x - a.x) * i) / steps, y: a.y + ((b.y - a.y) * i) / steps };
    hand.place?.(p, ms / steps);
    view.dispatchEvent(move(p));
    await hand.pause(ms / steps);
  }
}
// The ring fired at `at` once the hand is there, only on the practice scene while the run is current.
async function fire(hand, ctx, at, mine, ms = 2500) {
  await onField(async () => {
    if (await gesture(hand, [at], { onlyIf: () => onPractice(ctx) && mine() })) armed.delete(ctx);
    await hand.pause(ms);
  });
}

// ---- the practice blast (a blast of one's own, kept in the tour's settings layer): found by its name in blastVariants
const PRACTICE = Object.freeze({ id: "tour-practice-spark", name: "Practice spark", base: "electricity", squares: 3, reaction: "shock", sound: "kind:sonic", shake: "heavy", melts: true });
const ownBlasts = () => { const list = read("blastVariants"); return Array.isArray(list) ? list : []; };
const practiceOnes = () => ownBlasts().filter((v) => v?.name === PRACTICE.name);
// There, added through ctx.set when it is not: the steps that edit and delete it need one (Back, or a step skipped).
async function practiceBlast(ctx) {
  const found = practiceOnes()[0];
  if (found) return found;
  await ctx.set("blastVariants", [...ownBlasts(), { ...PRACTICE }]);
  return practiceOnes()[0] ?? PRACTICE;
}
// None left from a run before: New then makes exactly one.
async function noPracticeBlast(ctx) {
  if (practiceOnes().length) await ctx.set("blastVariants", ownBlasts().filter((v) => v?.name !== PRACTICE.name));
}

// Every step starts a new turn: no dialog or armed ring a cut step left (its finally runs late and no longer counts as
// current), no workspace a step before left open; then, on the practice scene, blasts on and the button there, the
// floor clean (tour-kit cleanFloor: the scorch and frost marks an earlier blast left, seen in every later step), Aria
// and Brute where they began (put back at once: a push moved Brute), a whole crate and the camera on the field (an
// option step's camera is its focus, framed beside the settings window). False off the practice scene.
async function stage(ctx, { look = true } = {}) {
  kit.begin(ctx);
  await shutOurs(ctx);
  await kit.windowsBack(ctx);
  if (!onPractice(ctx)) return false;
  await disarm(ctx);
  await cleanFloor(ctx);
  for (const key of ["energyBlast", "energyBlastLocal"]) if (read(key) === false) await quietly(ctx, key, true);
  await showTools(ctx, ["toolEnergyBlast"]);
  await safe("Aria and Brute put back", () => resetPracticeTokens(ctx, { animate: false }));
  await safe("the crate", () => practiceCrate(ctx));
  if (look) await lookAt(ctx, FIELD, { ms: 400, scale: 0.7 });
  return true;
}
// A show or setup step: staged, then `look(hand, ctx, mine)`. Off the practice scene the caption still gets its moment.
const step = (kind, say, look) => ({ kind, say,
  show: async (hand, ctx) => {
    if (!(await stage(ctx))) return hand.pause(2500);
    await look(hand, ctx, kit.mine(ctx));
  } });
// An option step on the impacts tab, staged beside the settings window, the camera on the tokens and the crate (ARENA).
const option = (field, demo) => optionStep("impacts", "energyBlast", field, demo, { stage: (hand, ctx) => stage(ctx, { look: false }), focus: () => ARENA });

// ---- the chapter
const SHOW = [
  step("show", "A burst of fire goes off between the two tokens, bends the ground and leaves a scorch. Nobody is hurt.", (hand, ctx) => boom(hand, ctx, "fire", MID, 3000)),
];

const SETUP = [
  step("setup", "The <b>Energy blast</b> button asks for a kind, then a ring follows the pointer: the wheel sizes it, a click sets it off.", async (hand, ctx, mine) => {
    if (!(await picker(hand, ctx))) return;
    armed.add(ctx);
    try {
      if (!onPractice(ctx) || !mine() || !(await clickIf(hand, `${PICK} button[data-action="cold"]`, 10))) { armed.delete(ctx); return; }
      await hand.pause(400);
      if (onPractice(ctx) && mine()) await bringRing(hand, ctx, RING_FROM, MID);
      for (let i = 0; i < 2; i++) if (onPractice(ctx) && mine()) await wheelAt(hand, MID, -100);
      await fire(hand, ctx, MID, mine);
    } finally { if (mine()) { await disarm(ctx); await shutDialogs(); } }
  }),
  step("setup", "<b>New blast</b> makes one of your own on a kind, with its own name, size, sound and shake, and what it does to creatures.", async (hand, ctx, mine) => {
    await noPracticeBlast(ctx);
    if (!(await picker(hand, ctx))) return;
    try {
      if (!onPractice(ctx) || !mine() || !(await clickIf(hand, `${PICK} [data-action="new"]`, 10))) return;
      if (!(await trackDialog(hand, ctx, EDITOR, 20)) || !(await waitFor(hand, field("name"), 10))) return;
      aside(EDITOR);
      await hand.type(field("name"), PRACTICE.name);
      // A new base redraws the form: its fields are found again by name.
      if (await pick(hand, field("base"), PRACTICE.base, 600)) await waitFor(hand, field("reaction"), 10);
      await pick(hand, field("reaction"), PRACTICE.reaction);
      await pick(hand, field("squares"), String(PRACTICE.squares));
      await pick(hand, field("sound"), PRACTICE.sound);
      await pick(hand, field("shake"), PRACTICE.shake);
      const melts = here(field("melts"));
      if (melts && !melts.checked) { await hand.tick(field("melts")); await hand.pause(300); }
      // Pointed at, never pressed: it opens the asset browser.
      if (here(`${EDITOR} [data-action="chooseAnim"]`)) { await point(hand, `${EDITOR} [data-action="chooseAnim"]`); await hand.pause(700); }
      // Save keeps it (in the tour's settings layer) and arms the ring for it, fired on Brute.
      armed.add(ctx);
      if (!onPractice(ctx) || !mine() || !(await clickIf(hand, `${EDITOR} [data-action="save"]`, 10))) { armed.delete(ctx); return; }
      await hand.pause(400);
      if (onPractice(ctx) && mine()) await bringRing(hand, ctx, MID, BRUTE, 800);
      await fire(hand, ctx, BRUTE, mine);
    } finally { if (mine()) { await disarm(ctx); await shutDialogs(); } }
  }),
  step("setup", "<b>Edit mine</b> lists your own blasts: open one, change it and save.", async (hand, ctx, mine) => {
    const own = await practiceBlast(ctx);
    if (!(await picker(hand, ctx))) return;
    try {
      if (!onPractice(ctx) || !mine() || !(await clickIf(hand, `${PICK} [data-action="edit"]`, 10))) return;
      // Only the practice blast is opened, never one of the GM's own.
      const edit = `button[data-action="edit:${own.id}"]`;
      if (!(await trackDialog(hand, ctx, edit, 20)) || !mine()) return;
      aside(edit);
      await hand.click(edit);
      if (!(await trackDialog(hand, ctx, EDITOR, 20))) return;
      aside(EDITOR);
      await pick(hand, field("shake"), "none", 700);
      if (mine()) await clickIf(hand, `${EDITOR} [data-action="save"]`, 10);
      await hand.pause(600);
    } finally { if (mine()) await shutDialogs(); }
  }),
  step("setup", "The same list deletes one you no longer want, once you say yes.", async (hand, ctx, mine) => {
    const own = await practiceBlast(ctx);
    if (!(await picker(hand, ctx))) return;
    try {
      if (!onPractice(ctx) || !mine() || !(await clickIf(hand, `${PICK} [data-action="edit"]`, 10))) return;
      const gone = `button[data-action="delete:${own.id}"]`;
      if (!(await trackDialog(hand, ctx, gone, 20)) || !mine()) return;
      aside(gone);
      await hand.click(gone);
      const root = await dialogOpen(hand, ctx, CONFIRM, 20);
      if (!root) return;
      aside(root);
      await hand.pause(700);
      if (mine()) await clickIf(hand, `${root} [data-action="yes"]`, 10);
      await hand.pause(600);
    } finally { if (mine()) await shutDialogs(); }
  }),
];

const OPTIONS = [
  // First the caption's Energy blast button in the Animater controls, pointed at (not pressed). Then off: the api says
  // no and nothing plays. On: the blast.
  option(null, async (hand, ctx) => {
    if (onPractice(ctx)) {
      await animaterControls(hand, "animaterEnergyBlast");
      if (await point(hand, tool("animaterEnergyBlast"))) await hand.pause(900);
    }
    await kit.offOn(hand, ctx, "energyBlast", (on) => boom(hand, ctx, "fire", MID, on ? 3000 : 1500));
  }),
  // Frost over Brute, then the same blast with nothing on him.
  option("blastReactions", (hand, ctx) => kit.each(hand, ctx, "blastReactions", [true, false], () => boom(hand, ctx, "cold", BRUTE, 3000))),
  // Burning for two seconds, then six.
  option("blastReactionSeconds", async (hand, ctx) => {
    await ensure(ctx, "blastReactions", true);
    await kit.each(hand, ctx, "blastReactionSeconds", [2, 6], (s) => boom(hand, ctx, "fire", BRUTE, s === 2 ? 2600 : 6500));
  }),
  // Force just left of Brute throws him half a square right (the next stage puts him back); then as it was.
  option("blastPush", async (hand, ctx) => {
    await ensure(ctx, "blastReactions", true);
    await kit.keeping(ctx, "blastPush", async (was) => {
      await setting(hand, ctx, "blastPush", true);
      await boom(hand, ctx, "force", BESIDE, 2000);
      if (was !== undefined && was !== true) await quietly(ctx, "blastPush", was);
    });
  }),
  // Force on the crate breaks it; on a fresh crate with it off, it stands.
  option("blastBreaks", (hand, ctx) => kit.each(hand, ctx, "blastBreaks", [true, false], async (on, i) => {
    if (i) await safe("a fresh crate", () => practiceCrate(ctx));
    await boom(hand, ctx, "force", CRATE_MID, 2200, 1);
  })),
];

export const ENERGY_BLAST_STEPS = Object.freeze([...SHOW, ...SETUP, ...OPTIONS].map((s) => Object.freeze(s)));
