// Chapter 30 of the welcome tour's The GM's table tools, Moments and flyovers. The Moments button opens a console of
// effects a GM calls by hand (a shudder, a pulse, a grey world), on the whole screen, at a place on the map or on the
// tokens picked, changing nothing in the world (engines/camera/screen-moments.mjs, ui/moments-panel.mjs); from it,
// Something flies over casts a great shadow across the map (ui/flyover-panel.mjs). The show calls the shipped set The
// roof comes down; the setup steps go through the panel: where, the fields, sets and macros, a flyover, Stop
// everything; then one step per moment, in the panel's order, captioned by the moment's own name and hint.
//
// What the chapter writes: nothing of the world's. The Moments button is shown through ctx.set; Keep this and Forget
// save the world's moment sets, a write the tour's settings layer keeps on this screen; Macro makes a practice macro
// while touring (main.mjs momentMacroMake), deleted on Stop. Every moment is called, and every panel button that calls
// or stops one is pressed, only while this screen shows the practice scene: a moment carries no scene, and tour-local
// keeps it here only because this screen views the practice scene. The flyover is only ever tried here (here: true, a
// shape, never Lands); Send to everyone, Copy (the GM's clipboard) and Who are pointed at, never pressed.
//
// The two panels are plain divs: each gets a closer with the runner before the press that opens it (their own Close
// buttons, which also end a ring or arrow still waiting for a click), as does the Keep this prompt and the practice
// macro's sheet. A ring or arrow armed by a step and never fired is called off by a right press on the map (the next
// stage, or the step's finally while the run is current).
import { ID } from "../core/model.mjs";
import { here, waitFor, point, tool, animaterControls, showTools, frame, spot, gesture, wheelAt, onPractice, api, dialogOpen, pair, selectOnly, releaseAll } from "./tour-kit.mjs";
import { demoKit, clickIf, chooseIf, onField } from "./tour-demo.mjs";
import { MOMENTS, PRESETS } from "../engines/camera/screen-moments.mjs";
import { MOMENT_GROUPS } from "../ui/moments-panel.mjs";
import { PRACTICE_FLAG, PRACTICE_OWNER } from "../shell/cutscene-practice-scene.mjs";

// The chapter's turns and warnings (tour-demo.mjs).
const kit = demoKit("Moments");

// ---- where things happen, in squares of the scene (spot): the midpoint between Aria (7, 6) and Brute (12, 6), i.e.
// (1300, 850), and the flyover's line across the field, (300, 850) to (2700, 850). Nothing is put down.
const MID = () => spot(9.5, 6);
const FLIGHT = () => [spot(-0.5, 6), spot(23.5, 6)];
const RADIUS = 250;
// A moment's look where it has one to choose (the engine takes its first otherwise).
const STYLE = Object.freeze({ sway: "boat", tether: "rope" });

// ---- the panels. The flyover panel carries the moments panel's class too, so the moments panel is told apart by it.
const MOMENTS_PANEL = ".animater-moments-panel:not(.animater-flyover-panel)";
const FLYOVER = ".animater-flyover-panel";
const inPanel = (sel) => `${MOMENTS_PANEL} ${sel}`;
const inFlyover = (sel) => `${FLYOVER} ${sel}`;
const tile = (kind) => inPanel(`[data-an-moment="${kind}"]`);

// ---- Animater's api: a moment called or everything stopped, only while this screen shows the practice scene
function call(ctx, asked) {
  if (!onPractice(ctx)) return null;
  try { return api()?.moment?.(asked) ?? null; } catch (error) { kit.quiet(`the ${asked.kind} moment`, error); return null; }
}
function stopAll(ctx) {
  if (!onPractice(ctx)) return;
  try { api()?.stopMoments?.(); } catch (error) { kit.quiet("the moments stopped", error); }
}
// A panel button pressed (a tile, Call, Stop... each calls or stops a moment), only on the practice scene, with a
// moment to see it. False when it was not there.
async function press(hand, ctx, sel, ms = 600) {
  if (!onPractice(ctx) || !(await clickIf(hand, sel, 10))) return false;
  await hand.pause(ms);
  return true;
}
const look = async (hand, sel, ms = 900) => {
  if (!here(sel)) return;
  await point(hand, sel);
  await hand.pause(ms);
};

// ---- the moments panel, opened from its button in the Animater controls (pressed again, it closes the panel: so only
// while none is there). Its closer goes to the runner once per play, before the press.
const panelTracked = new WeakSet();
const shutPanel = () => here(inPanel("[data-an-close]"))?.click?.();
async function momentsPanel(hand, ctx) {
  if (!onPractice(ctx)) return null;
  if (!panelTracked.has(ctx)) { panelTracked.add(ctx); ctx.track?.({ close: shutPanel }); }
  if (here(MOMENTS_PANEL)) return MOMENTS_PANEL;
  await showTools(ctx, ["toolMoments"]);
  await animaterControls(hand, "animaterMoments");
  if (here(MOMENTS_PANEL)) return MOMENTS_PANEL;
  if (!onPractice(ctx) || !here(tool("animaterMoments"))) return null;
  await hand.click(tool("animaterMoments"));
  return (await waitFor(hand, MOMENTS_PANEL, 20)) ? MOMENTS_PANEL : null;
}
// Where it happens: the panel's segment pressed unless it is chosen already (the panel then shows only that mode's tiles).
async function whereTo(hand, ctx, where) {
  if (here(inPanel(`[data-an-where="${where}"].on`))) return true;
  return press(hand, ctx, inPanel(`[data-an-where="${where}"]`), 400);
}
// The panel's fields as it opens (a cut step's changes taken back without the hand: it is the tour's own panel).
const FIELDS = Object.freeze([["[data-an-strength]", "0.6"], ["[data-an-seconds]", "0"], ["[data-an-fade]", "0.4"], ["[data-an-colour]", "#c81e1e"], ["[data-an-heard]", "auto"]]);
function plainFields() {
  for (const [sel, value] of FIELDS) {
    const el = here(inPanel(sel));
    if (!el || el.value === value) continue;
    el.value = value;
    for (const type of ["input", "change"]) { try { el.dispatchEvent?.(new Event(type, { bubbles: true })); } catch { /* no events */ } }
  }
  const beat = here(inPanel("[data-an-beat]"));
  if (beat?.checked) beat.checked = false;
}

// ---- the flyover panel, opened from the moments panel's Something flies over (pressed again, it closes it)
const flyTracked = new WeakSet();
const shutFlyover = () => here(inFlyover("[data-fo-close]"))?.click?.();
async function flyoverPanel(hand, ctx) {
  if (!onPractice(ctx)) return null;
  if (!flyTracked.has(ctx)) { flyTracked.add(ctx); ctx.track?.({ close: shutFlyover }); }
  if (here(FLYOVER)) return FLYOVER;
  if (!(await press(hand, ctx, inPanel("[data-an-flyover]"), 200))) return null;
  return (await waitFor(hand, FLYOVER, 20)) ? FLYOVER : null;
}

// ---- a ring (A place) or an arrow (a flyover's Try) waiting for its click on the map. The engine keeps it to itself,
// so the play notes when it armed one and when its press fired it; a right press calls it off, only while this play's
// is armed and the practice scene is on screen (a scene change, or either panel's Close, ends it by itself).
const armed = new WeakSet();
async function disarm(ctx) {
  if (!armed.has(ctx)) return;
  armed.delete(ctx);
  if (!onPractice(ctx)) return;
  try { await gesture(null, [spot(1, 1)], { button: 2 }); } catch { /* no canvas */ }
}

// ---- the Keep this prompt (a DialogV2 found by its title). Its closer goes to the runner before the press that opens
// it; never pressed over one the GM has open themselves.
const KEEP = "Keep these moments";
const titled = (title) => [...(globalThis.foundry?.applications?.instances?.values?.() ?? [])].filter((a) => a?.options?.window?.title === title && a.rendered);
// The prompt moved up beside the moments panel: it opens in the middle of the screen, over Aria (seen live).
function keepAside() {
  const w = globalThis.innerWidth ?? 1600, panel = here(MOMENTS_PANEL)?.getBoundingClientRect?.();
  const right = panel && panel.width > 0 ? panel.left - 12 : w - 20;
  for (const app of titled(KEEP)) {
    try { app.setPosition?.({ left: Math.max(0, right - (app.position?.width || 400)), top: 130 }); } catch { /* where it is */ }
  }
}
async function shutKeep() { for (const app of titled(KEEP)) { try { await app.close?.(); } catch { /* closed */ } } }
const keepAsked = new WeakSet();
// What runs now, kept under a name: true once its Keep was pressed.
async function keep(hand, ctx, mine) {
  if (!onPractice(ctx) || !here(inPanel("[data-an-save]")) || (!keepAsked.has(ctx) && titled(KEEP).length)) return false;
  if (!keepAsked.has(ctx)) { keepAsked.add(ctx); ctx.track?.({ close: shutKeep }); }
  try {
    if (!(await press(hand, ctx, inPanel("[data-an-save]"), 200))) return false;
    const root = await dialogOpen(hand, ctx, KEEP);
    keepAside();
    const name = root && `${root} input[name="name"]`;
    if (!name || !(await waitFor(hand, name, 10))) return false;
    await hand.type(name, "Practice set");
    if (!mine() || !onPractice(ctx) || !(await clickIf(hand, `${root} [data-action="ok"]`, 10))) return false;
    await hand.pause(800);
    return true;
  } finally { if (mine()) await shutKeep(); }
}

// ---- the practice macro's sheet (main.mjs momentMacroMake renders it): a closer for this GM's practice macro sheets
// goes to the runner before the press, the sheet itself once it is drawn. The macro goes with the practice documents.
const macroSheets = () => [...(globalThis.foundry?.applications?.instances?.values?.() ?? [])].filter((a) => {
  const flags = a?.rendered && a.document?.documentName === "Macro" ? a.document.flags?.[ID] : null;
  return !!flags?.[PRACTICE_FLAG] && flags[PRACTICE_OWNER] === globalThis.game?.user?.id;
});
async function shutMacros() { for (const app of macroSheets()) { try { await app.close?.(); } catch { /* closed */ } } }
const macroAsked = new WeakSet();
async function macro(hand, ctx, mine) {
  if (!onPractice(ctx) || !here(inPanel("[data-an-make]"))) return;
  if (!macroAsked.has(ctx)) { macroAsked.add(ctx); ctx.track?.({ close: shutMacros }); }
  try {
    if (!(await press(hand, ctx, inPanel("[data-an-make]"), 200))) return;
    let app = null;
    for (let i = 0; i < 30 && !app; i++) { app = macroSheets()[0] ?? null; if (!app) await hand.pause(100); }
    if (!app) return;
    ctx.track?.(app);
    await hand.pause(2000);
  } finally { if (mine()) await shutMacros(); }
}

// ---- a flyover tried here: Try arms the arrow, a press west of the field dragged east fires it, then a look
async function pass(hand, ctx, mine) {
  armed.add(ctx);
  if (!(await press(hand, ctx, inFlyover("[data-fo-try]"), 300))) { armed.delete(ctx); return; }
  await onField(async () => {
    if (await gesture(hand, FLIGHT(), { ms: 1200, onlyIf: () => onPractice(ctx) && mine() })) armed.delete(ctx);
    await hand.pause(6000);
  });
}

// Every step starts a new turn: no flyover panel, prompt, macro sheet or armed ring a cut step left (its finally runs
// late and no longer counts as current); then, on the practice scene, nothing running, nothing picked, the camera on
// the midpoint and (unless `panel` is false) the moments panel open with its fields as it opens. False off the practice
// scene, or when the panel never came.
async function stage(hand, ctx, { panel = true } = {}) {
  kit.begin(ctx);
  if (flyTracked.has(ctx)) shutFlyover();
  if (keepAsked.has(ctx)) await shutKeep();
  if (macroAsked.has(ctx)) await shutMacros();
  if (!onPractice(ctx)) return false;
  await disarm(ctx);
  stopAll(ctx);
  releaseAll();
  await frame(ctx, 9.5, 6, 0.6);
  if (!panel) return true;
  if (!(await momentsPanel(hand, ctx))) return false;
  plainFields();
  return true;
}
// A show or setup step: staged, then `look(hand, ctx, mine)`. Off the practice scene the caption still gets its moment.
const step = (kind, say, show, more = {}) => ({ kind, say,
  show: async (hand, ctx) => {
    if (!(await stage(hand, ctx, more))) return hand.pause(2500);
    await show(hand, ctx, kit.mine(ctx));
  } });

// One step per moment: its tile pointed at, then the moment called through the api where it works best (the whole
// screen, else the midpoint, else both practice tokens), holding ones for HOLD ms, the rest twice; then stopped however
// the step ends, while the run is current. A moment at a place or on the tokens is framed close on the two tokens (at
// the field's 0.6 a glow between them, or a bob, was a few pixels: seen live, "Nothing running" and no bobbing in the
// frames), and one on the tokens has them picked on this screen while it runs, as a GM picks them, so the panel reads
// "on what was picked" rather than "no token picked"; they are let go however the step ends.
const WHERE_ORDER = Object.freeze(["screen", "point", "tokens"]);
const HOLD = 4000;
const option = (kind) => ({ kind: "option", moment: kind, caption: () => MOMENTS[kind],
  show: async (hand, ctx) => {
    if (!(await stage(hand, ctx))) return hand.pause(2500);
    const mine = kit.mine(ctx), how = MOMENTS[kind], where = WHERE_ORDER.find((w) => how.wheres.includes(w)) ?? "screen";
    await whereTo(hand, ctx, where);
    await look(hand, tile(kind), 500);
    const { aria, brute } = pair(ctx), mid = MID();
    const asked = { kind, where,
      ...(where === "point" ? { x: mid.x, y: mid.y, radius: RADIUS } : {}),
      ...(where === "tokens" ? { ids: [aria?.id, brute?.id].filter(Boolean) } : {}),
      ...(STYLE[kind] ? { style: STYLE[kind] } : {}),
      ms: how.holds ? HOLD : undefined };
    try {
      if (where !== "screen") await frame(ctx, 9.5, 6, 0.85);
      if (where === "tokens") selectOnly(aria, brute);
      await onField(async () => {
        call(ctx, asked);
        if (how.holds) return hand.pause(HOLD);
        await hand.pause(1400);
        call(ctx, asked);
        await hand.pause(Math.max(1600, how.ms ?? 0));
      });
    } finally {
      if (mine()) {
        stopAll(ctx);
        if (where === "tokens" && onPractice(ctx)) releaseAll();
      }
    }
  } });

// ---- the chapter
const SHOW = [
  step("show", "The floor shudders and dust sifts down over the practice field. Nothing in the scene moved.", async (hand, ctx, mine) => {
    const mid = MID();
    try {
      await onField(async () => {
        // The roof comes down: its rumble everywhere, its dust and grain over the midpoint.
        for (const m of PRESETS.collapse.moments) {
          call(ctx, m.kind === "rumble" ? { ...m, where: "screen", ms: 3500 } : { ...m, where: "point", x: mid.x, y: mid.y, radius: RADIUS, ms: 3500 });
        }
        await hand.pause(3500);
      });
    } finally { if (mine()) stopAll(ctx); }
  }, { panel: false }),
];

const SETUP = [
  step("setup", "The <b>Moments</b> button opens a console of effects you call by hand, here on the whole screen.", async (hand, ctx) => {
    await whereTo(hand, ctx, "screen");
    await onField(() => press(hand, ctx, tile("shake"), 1500));
  }),
  step("setup", "<b>Where</b>: the whole screen, a place you click on the map, or the tokens you picked.", async (hand, ctx, mine) => {
    const mid = MID();
    // A place: the ring follows the pointer, the wheel sizes it, the click puts the glow there; pressed again, it stops.
    if (await whereTo(hand, ctx, "point")) {
      try {
        await onField(async () => {
          armed.add(ctx);
          if (!(await press(hand, ctx, tile("glow"), 400))) { armed.delete(ctx); return; }
          if (onPractice(ctx) && mine()) await wheelAt(hand, mid, -100);
          await gesture(hand, [mid], { onlyIf: () => onPractice(ctx) && mine() });
          await hand.pause(2200);
          // Pressed again: the glow stops (or a ring still waiting is called off).
          if (await press(hand, ctx, tile("glow"), 600)) armed.delete(ctx);
        });
      } finally { if (mine()) await disarm(ctx); }
    }
    // Picked: Aria and Brute selected on this screen, a chain drawn between them and taken away, then let go.
    if (onPractice(ctx) && mine()) {
      const { aria, brute } = pair(ctx);
      try {
        selectOnly(aria, brute);
        if (await whereTo(hand, ctx, "tokens")) {
          if (await chooseIf(hand, inPanel("[data-an-style]"), "chain")) await hand.pause(400);
          await onField(async () => {
            if (await press(hand, ctx, tile("tether"), 2500)) await press(hand, ctx, tile("tether"), 600);
          });
        }
      } finally { if (mine() && onPractice(ctx)) releaseAll(); }
    }
    await whereTo(hand, ctx, "screen");
  }),
  step("setup", "How strong, for how long, how softly it comes and goes, a colour, a slow breath and a sound.", async (hand, ctx) => {
    await whereTo(hand, ctx, "screen");
    for (const [sel, value] of [["[data-an-strength]", "1"], ["[data-an-seconds]", "3"], ["[data-an-fade]", "1"], ["[data-an-colour]", "#3060ff"]]) {
      if (await chooseIf(hand, inPanel(sel), value)) await hand.pause(300);
    }
    const beat = inPanel("[data-an-beat]");
    if (here(beat) && !here(beat).checked) await hand.tick(beat);
    await onField(() => press(hand, ctx, tile("pulse"), 3200));
    // Silent, then with close thunder (each shake runs its three seconds before the next press, which would stop it).
    for (const heard of ["", "thunder"]) {
      if (await chooseIf(hand, inPanel("[data-an-heard]"), heard)) await onField(() => press(hand, ctx, tile("shake"), 3300));
    }
    // Pointed at, never changed: Players would hide the moments from this screen.
    await look(hand, inPanel('[data-an-seg="who"]'));
  }),
  step("setup", "<b>Together</b> calls a whole set at once; what runs can be kept as a set of your own, or made a macro.", async (hand, ctx, mine) => {
    await whereTo(hand, ctx, "screen");
    // Kept while the set still runs (a set that has run out leaves nothing to keep), then forgotten again: both saves go
    // through the tour's settings layer.
    if (await chooseIf(hand, inPanel("[data-an-preset]"), "dread")) {
      await onField(() => press(hand, ctx, inPanel("[data-an-play]"), 3000));
      if (await keep(hand, ctx, mine)) await press(hand, ctx, inPanel("[data-an-forget]"), 800);
      await press(hand, ctx, inPanel("[data-an-stop]"), 600);
    }
    if (await chooseIf(hand, inPanel("[data-an-preset]"), "blow")) await onField(() => press(hand, ctx, inPanel("[data-an-play]"), 1500));
    // Pointed at, never pressed: it writes the GM's clipboard.
    await look(hand, inPanel("[data-an-macro]"));
    await onField(() => press(hand, ctx, tile("shake"), 1200));
    await macro(hand, ctx, mine);
  }),
  step("setup", "<b>Something flies over</b>: a dragon's shadow sweeps across the field, then a bird circles, on your screen only.", async (hand, ctx, mine) => {
    await frame(ctx, 11.5, 6, 0.45);
    try {
      if (!(await flyoverPanel(hand, ctx))) return;
      const pick = (attr, value) => press(hand, ctx, inFlyover(`[data-fo-${attr}="${value}"]`), 300);
      // Always a shape: Lands would put a token down.
      await pick("source", "shape");
      await pick("shape", "dragon");
      await pick("size", "gargantuan");
      await pick("height", "low");
      await pick("pass", "straight");
      // Pointed at, never pressed: Send shows it on every screen on the scene.
      await look(hand, inFlyover("[data-fo-send]"), 700);
      await pass(hand, ctx, mine);
      await pick("pass", "circle");
      await pick("shape", "bird");
      const cry = inFlyover("[data-fo-cry]");
      if (here(cry)?.checked === true) { await hand.tick(cry); await hand.pause(300); }
      await pass(hand, ctx, mine);
    } finally {
      if (mine()) { await disarm(ctx); shutFlyover(); }
    }
  }),
  step("setup", "<b>Stop everything</b> ends whatever is still running, on every screen.", async (hand, ctx) => {
    await whereTo(hand, ctx, "screen");
    await onField(async () => {
      await press(hand, ctx, tile("rumble"), 600);
      await press(hand, ctx, tile("grey"), 2200);
    });
    await press(hand, ctx, inPanel("[data-an-stop]"), 800);
    await press(hand, ctx, inPanel("[data-an-close]"), 400);
  }),
];

const OPTIONS = MOMENT_GROUPS.flatMap((g) => g.keys).map(option);

export const MOMENTS_STEPS = Object.freeze([...SHOW, ...SETUP, ...OPTIONS].map((s) => Object.freeze(s)));
