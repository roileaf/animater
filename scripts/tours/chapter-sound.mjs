// Chapter 13 of the welcome tour's Creatures, Sound. Brute's footsteps follow him across the practice field and ring
// once the scene is a cave; then the scene's own sheet (its acoustics), and every row of the Sound tab, each heard live.
//
// Footsteps play on each screen from its own updateToken, so a walk is the demo. A GM with nothing selected has no ear
// (muffling and hearing range need one), so every stage selects Aria as the listener. The practice scene has no combat,
// so "Footsteps outside combat" applies to every walk. Brute gets a practice NPC actor (ctx.doc) so a hit can hurt him
// through the real updateActor path (his cry plays on this screen only). Every stage puts both tokens back
// (resetPracticeTokens drops the voice the voices step gives Brute), heals him, puts the practice scene's acoustics back
// to "From the walls", lets sound through the tour's wall and the practice room's walls, and drops the rain. Brute is
// put back on his square without a step (a slide back would sound as footsteps). Settings go through ctx.set, the rain
// through ctx.clock, the acoustics only on ctx.scene; option steps carry no `say` (their caption is the setting's own).
import { ID } from "../core/model.mjs";
import { Interrupted } from "../ui/tour-engine.mjs";
import { hpState } from "../systems/hp-state.mjs";
import { addSurfaceSounds, blowOfDamage } from "../engines/sound/surface-sounds.mjs";
import { RAIN } from "./chapter-weather.mjs";
import {
  read, here, waitFor, point, control, quietly, setting, SETTINGS, appOpen, closeApp, onCanvas, appOf, sheetTab,
  practiceCreature, practiceToken, setHp, restoreCreatures, resetPracticeTokens, selectOnly, walk, playHere, STRIKE, practiceWall,
} from "./tour-kit.mjs";
import { optionStep } from "./tour-options.mjs";
import { PRACTICE_TOKENS } from "../shell/cutscene-practice-scene.mjs";

const TAB = "sound";
const MENU = `${SETTINGS} [data-menu="hitSoundsMenu"]`;
const HITS_ID = "animater-hit-sounds";
const HITS = `#${HITS_ID}`;
const ACOUSTICS = `[data-scene-row="acoustics"] select[name="flags.${ID}.acoustics"]`;
// The tour wall: between Aria (x 1000) and Brute walking right from x 1500.
const WALL = [1300, 500, 1300, 1200];
// A wall's sound sense (CONST.EDGE_SENSE_TYPES): none lets sound through, normal blocks it.
const SENSE = () => ({ NONE: 0, NORMAL: 20, ...globalThis.CONST?.EDGE_SENSE_TYPES });
const quiet = (what, error) => console.warn(`Animater | tour: a Sound step went on without ${what}`, error);

// The strike with a slashing blow's surface cue (engines/sound/surface-sounds.mjs): the hit sounds like what it lands
// on. Built as the runtime builds a wall's cue (bundled recordings, so no sound catalog is needed): the strike has no
// sound stage of its own, which withSurfaceSounds needs before it adds one.
const frozenStages = (stages) => Object.freeze(stages.map((s) => Object.freeze({ ...s, assets: Object.freeze([...(s.assets ?? [])]) })));
export const SURFACE_STRIKE = Object.freeze({
  ...STRIKE, id: "animater-tour-strike-surface", name: "Strike with its surface sound",
  stages: frozenStages(addSurfaceSounds(null, STRIKE.stages, { sounds: {}, blow: blowOfDamage("slashing"), anchor: STRIKE.stages[0] })),
});

// Something optional that may not be there (another system, no canvas): Next, Back and Stop (Interrupted) still end
// the step, anything else is only noted.
async function safe(what, fn) {
  try { return await fn(); } catch (error) {
    if (error instanceof Interrupted) throw error;
    quiet(what, error);
    return undefined;
  }
}
// A click only on something on screen: a click on a missing element would end the step.
async function clickIf(hand, sel, tries = 10) {
  if (!(await waitFor(hand, sel, tries))) return false;
  await hand.click(sel);
  return true;
}
// A setting a demo changed, put back through the layer when Next, Back or Stop cut it short (never clicked back), and
// only while no later run of the play has begun: a late put-back after Back or Replay would undo what the new run set.
async function keeping(ctx, keys, fn) {
  const was = keys.map((key) => [key, read(key)]);
  const mine = current.get(ctx);
  let done = false;
  try { await fn(); done = true; } finally {
    if (!done && (mine?.() ?? true)) for (const [key, value] of was) if (value !== undefined) { try { await quietly(ctx, key, value); } catch { /* stopped: the layer restores it */ } }
  }
}
// Off with a look, then on with a look (`look(on)`), then back to what it was if it wasn't on.
async function offOn(hand, ctx, key, look) {
  await keeping(ctx, [key], async () => {
    const was = read(key);
    await setting(hand, ctx, key, false);
    await look(false);
    await setting(hand, ctx, key, true);
    await look(true);
    if (was === false) await setting(hand, ctx, key, false);
  });
}
// Each value with its own look, then back to what it was.
async function each(hand, ctx, key, list, look) {
  await keeping(ctx, [key], async () => {
    const was = read(key);
    for (const value of list) { await setting(hand, ctx, key, value); await look(value); }
    if (was !== undefined && was !== list.at(-1)) await setting(hand, ctx, key, was);
  });
}
// The settings window beside the field: the one window a canvas demo keeps on screen (and any other it points into).
const keepers = (...more) => [appOf(here(SETTINGS)), ...more].filter(Boolean);
const onField = (fn, ...more) => onCanvas(fn, { keep: keepers(...more) });
// A setting a demo depends on, turned on through the layer when it is not on already.
async function ensure(ctx, key, value = true) {
  if (read(key) !== value) await quietly(ctx, key, value);
}
// Footsteps heard on this screen: Animater's sounds and footsteps on, for everyone and here, and not off outside combat.
async function heard(ctx) {
  for (const key of ["animaterSounds", "animaterSoundsLocal", "footstepSounds", "footstepSoundsLocal"]) await ensure(ctx, key);
  if (read("footstepsOutsideCombat") === "off") await quietly(ctx, "footstepsOutsideCombat", "normal");
}

// ---- the chapter's turns: Back and Replay start the next run while a cut-short one still sleeps in a pause; a run is
// stale once a later step of the same play has begun, and its late put-back is skipped.
const turns = new WeakMap();
function begin(ctx) {
  const mine = (turns.get(ctx) ?? 0) + 1;
  turns.set(ctx, mine);
  return () => turns.get(ctx) === mine;
}
const current = new WeakMap();

// ---- the creatures, the field and the scene
const brute = (ctx) => practiceToken(ctx, "Brute");
const aria = (ctx) => practiceToken(ctx, "Aria");
// The practice scene's acoustics ("" is From the walls), only on ctx.scene.
async function acoustics(ctx, value) {
  if ((ctx.scene?.flags?.[ID]?.acoustics ?? "") === value) return;
  await safe("the scene's acoustics", () => ctx.scene.update({ [`flags.${ID}.acoustics`]: value }));
}
// The tour's wall blocking sound (made once), or letting it through (when there is one).
async function wall(ctx, blocks) {
  const want = blocks ? SENSE().NORMAL : SENSE().NONE;
  const found = blocks
    ? await safe("the practice wall", () => practiceWall(ctx, WALL))
    : [...(ctx.scene?.walls ?? [])].find((w) => w.flags?.[ID]?.tourWall === true);
  if (found && found.sound !== want) await safe("the practice wall", () => found.update({ sound: want }));
}
// The room the room acoustics demo plays in: a closed ring of four practice walls around Aria and Brute's walks, 15 by
// 9 squares (over 120 squares and closed on every side, so the room classifier hears a hall). Each wall is found again
// by its index (Back and Replay), made only when missing, and blocks sound only during that demo.
const ROOM = Object.freeze([[700, 400, 2200, 400], [2200, 400, 2200, 1300], [2200, 1300, 700, 1300], [700, 1300, 700, 400]]);
const roomWalls = (ctx) => [...(ctx.scene?.walls ?? [])].filter((w) => Number.isInteger(w.flags?.[ID]?.tourRoom));
async function room(ctx, closed) {
  const want = closed ? SENSE().NORMAL : SENSE().NONE;
  if (closed) {
    const have = new Set(roomWalls(ctx).map((w) => w.flags[ID].tourRoom));
    const missing = ROOM.map((c, i) => ({ c, sound: want, flags: { [ID]: { tourRoom: i } } })).filter((d) => !have.has(d.flags[ID].tourRoom));
    if (missing.length) await safe("the practice room", () => ctx.scene.createEmbeddedDocuments("Wall", missing));
  }
  const change = roomWalls(ctx).filter((w) => w.sound !== want).map((w) => ({ _id: w.id, sound: want }));
  if (change.length) await safe("the practice room", () => ctx.scene.updateEmbeddedDocuments("Wall", change));
}
// Brute put on a square without a step: Animater's own teleport option (main.mjs feelSkip) makes no footsteps for the
// move, and with no animation the skip lasts only 400 ms, so a short pause clears it before he walks.
const QUIET_MOVE = Object.freeze({ animate: false, animation: { duration: 0 }, animater: { teleport: true } });
async function place(hand, ctx, square) {
  const b = brute(ctx);
  if (!b || (b.x === square.x * 100 && b.y === square.y * 100)) return;
  await safe("Brute's place", () => b.update({ x: square.x * 100, y: square.y * 100 }, QUIET_MOVE));
  await hand.pause(500);
}
const HOME = PRACTICE_TOKENS.find((t) => t.name === "Brute");
// The rain the volumes demo shows, dropped by the next stage (a step cut short by Next never puts it back itself).
const rained = new WeakSet();
function rain(ctx, on) {
  if (on) { rained.add(ctx); ctx.clock({ weather: RAIN }); return; }
  rained.delete(ctx);
  ctx.clock({ weather: null });
}
// Every step starts from the same field: both tokens back on their squares, Brute with a practice NPC actor at full
// health, the scene's acoustics from the walls, sound through the wall, no rain, and Aria selected as the listener.
async function stage(hand, ctx) {
  current.set(ctx, begin(ctx));
  // Home first without a step, so resetPracticeTokens has no slide back to sound.
  await place(hand, ctx, HOME);
  await resetPracticeTokens(ctx);
  await practiceCreature(ctx, "Brute");
  await restoreCreatures(ctx);
  await acoustics(ctx, "");
  await wall(ctx, false);
  await room(ctx, false);
  if (rained.has(ctx)) rain(ctx, false);
  selectOnly(aria(ctx));
}
// Brute walking `squares` to the right (left when negative) with Aria listening, and a listen.
async function steps(hand, ctx, squares = 3, ms = 2500) {
  await onField(async () => {
    selectOnly(aria(ctx));
    const b = brute(ctx);
    if (b) await safe("Brute's walk", () => walk(b, squares, 0));
    await hand.pause(ms);
  });
}
// Brute back on his square without a step, then walking.
async function freshSteps(hand, ctx, squares = 3, ms = 2500) {
  await place(hand, ctx, HOME);
  await steps(hand, ctx, squares, ms);
}
// Brute's health as a share of his maximum, else null.
function shareOf(actor) {
  const state = hpState(actor, globalThis.game?.system?.id ?? "");
  if (!state || !(state.max > 0)) return null;
  return state.marked ? 1 - state.value / state.max : state.value / state.max;
}
// The strike as an attack would play it: its surface cue only while weapon surface sounds are on (main.mjs drops it
// otherwise).
const strike = () => (read("surfaceSounds") === false ? STRIKE : SURFACE_STRIKE);
// Aria's slashing hit on Brute, 15% of his health off through updateActor (his hurt cry); one that would drop him heals
// him first. `more` are windows the look keeps on screen.
async function hit(hand, ctx, ms = 2000, ...more) {
  await onField(async () => {
    await playHere(strike(), { source: aria(ctx), targets: [brute(ctx)], type: "attack", outcome: "success" });
    await hand.pause(400);
    const actor = brute(ctx)?.actor, now = shareOf(actor);
    if (now !== null) {
      let from = now;
      if (from - 0.15 < 0.05) { await safe("Brute's health", () => setHp(actor, 1)); from = 1; }
      await safe("Brute's health", () => setHp(actor, from - 0.15));
    }
    await hand.pause(ms);
  }, ...more);
}
// A field of the hit sounds menu changed in the window, and through the layer so the next hit already hears it (the
// menu's save writes the same through the layer).
async function field(hand, ctx, sel, key, value) {
  if (here(sel)) await hand.choose(sel, String(value));
  await quietly(ctx, key, value);
}
const appById = (id) => globalThis.foundry?.applications?.instances?.get?.(id) ?? null;

// ---- the chapter
const SHOW = [
  { kind: "show", say: "Brute's footsteps follow him across the field, and in a cave they ring.",
    show: async (hand, ctx) => {
      await stage(hand, ctx);
      await heard(ctx);
      await steps(hand, ctx, 3, 2500);
      await acoustics(ctx, "cave");
      await steps(hand, ctx, -3, 3000);
    } },
];

const SETUP = [
  { kind: "setup", say: "A scene's sheet says what kind of place it is to the ear.",
    show: async (hand, ctx) => {
      await stage(hand, ctx);
      await heard(ctx);
      const sheet = ctx.scene?.sheet;
      if (!sheet?.render) return;
      const mine = current.get(ctx);
      try {
        const root = await sheetTab(hand, sheet);
        ctx.track?.(sheet);
        if (!root) return;
        const sel = `${root} ${ACOUSTICS}`;
        if (!(await waitFor(hand, sel, 10))) return;
        // Chosen in the sheet for the look, applied on the practice scene itself: the sheet is never saved.
        for (const [value, squares] of [["hall", 2], ["cave", -2]]) {
          if (here(sel)) await hand.choose(sel, value);
          await acoustics(ctx, value);
          await steps(hand, ctx, squares, 2500);
        }
      } finally {
        if ((mine?.() ?? true) && sheet.rendered) { try { await sheet.close?.(); } catch { /* closed */ } }
      }
    } },
];

const opt = (row, field, demo, more = {}) => optionStep(TAB, row, field, demo, { stage, ...more });
const explain = (row) => opt(row, null, async (hand) => { await point(hand, control(row)); await hand.pause(1500); }, { explainOnly: true });

const OPTIONS = [
  opt("animaterSounds", null, async (hand, ctx) => {
    await heard(ctx);
    await offOn(hand, ctx, "animaterSounds", () => freshSteps(hand, ctx));
  }),
  // The rain heard soft, then as recorded.
  opt("volumes", null, async (hand, ctx) => {
    await heard(ctx);
    for (const key of ["weatherOnMap", "weatherSounds", "weatherSoundsLocal"]) await ensure(ctx, key);
    if (Number(read("weatherFade")) !== 1) await quietly(ctx, "weatherFade", 1);
    rain(ctx, true);
    await each(hand, ctx, "weatherVolume", [20, 100], () => onField(() => hand.pause(2800)));
  }),
  // Rooms from the walls: the scene's acoustics left to them, Brute walking in the practice room.
  opt("roomAcoustics", null, async (hand, ctx) => {
    await heard(ctx);
    await room(ctx, true);
    await ensure(ctx, "footstepAcoustics");
    await offOn(hand, ctx, "roomAcoustics", () => freshSteps(hand, ctx));
  }),
  // Brute walks behind the wall.
  opt("muffleWalls", null, async (hand, ctx) => {
    await heard(ctx);
    await wall(ctx, true);
    await ensure(ctx, "footstepAcoustics");
    await offOn(hand, ctx, "muffleWalls", () => freshSteps(hand, ctx));
  }),
  opt("footstepSounds", null, async (hand, ctx) => {
    await heard(ctx);
    await offOn(hand, ctx, "footstepSounds", () => freshSteps(hand, ctx));
  }),
  // In a cave and behind the wall.
  opt("footstepAcoustics", null, async (hand, ctx) => {
    await heard(ctx);
    await acoustics(ctx, "cave");
    await wall(ctx, true);
    await ensure(ctx, "muffleWalls");
    await offOn(hand, ctx, "footstepAcoustics", () => freshSteps(hand, ctx));
  }),
  // Brute eight squares from Aria and walking two closer: out of Close range, within Very far.
  opt("footstepRange", null, async (hand, ctx) => {
    await heard(ctx);
    await each(hand, ctx, "footstepRange", ["close", "veryFar"], async () => {
      await place(hand, ctx, { x: 18, y: HOME.y });
      await steps(hand, ctx, -2);
    });
  }),
  opt("footstepsOutsideCombat", null, async (hand, ctx) => {
    await heard(ctx);
    await each(hand, ctx, "footstepsOutsideCombat", ["off", "quieter", "normal"], () => freshSteps(hand, ctx));
  }),
  explain("creatureIdleSounds"),
  opt("creatureVoices", null, async (hand, ctx) => {
    await ensure(ctx, "animaterSounds");
    await ensure(ctx, "animaterSoundsLocal");
    const b = brute(ctx);
    if (b) await safe("Brute's voice", () => b.update({ [`flags.${ID}.voice`]: "brute" }));
    await offOn(hand, ctx, "creatureVoices", () => hit(hand, ctx, 2200));
  }),
  explain("creatureVoiceFolder"),
  // The menu: quieter hits, then faint blood and no placement, each heard; then saved (through the layer).
  opt("hitSoundsMenu", null, async (hand, ctx) => {
    for (const key of ["animaterSounds", "animaterSoundsLocal", "surfaceSounds", "hitSounds"]) await ensure(ctx, key);
    const mine = current.get(ctx);
    await keeping(ctx, ["surfaceVolume", "surfaceGore", "surfaceSpace"], async () => {
      try {
        if (!(await clickIf(hand, MENU))) return;
        if (!(await appOpen(hand, ctx, HITS_ID))) return;
        await field(hand, ctx, `${HITS} range-picker[name="surfaceVolume"]`, "surfaceVolume", 0.4);
        await hit(hand, ctx, 1800, appById(HITS_ID));
        await field(hand, ctx, `${HITS} select[name="surfaceGore"]`, "surfaceGore", "subtle");
        const space = `${HITS} input[name="surfaceSpace"]`;
        if (here(space)) await hand.tick(space);
        await quietly(ctx, "surfaceSpace", read("surfaceSpace") === false);
        await hit(hand, ctx, 1800, appById(HITS_ID));
        await clickIf(hand, `${HITS} button[type="submit"]`, 5);
      } finally {
        if (mine?.() ?? true) await closeApp(HITS_ID);
      }
    });
  }),
];

export const SOUND_STEPS = Object.freeze([...SHOW, ...SETUP, ...OPTIONS].map((step) => Object.freeze(step)));
