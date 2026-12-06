// Chapter 33 of the welcome tour's The GM's table tools, Other modules. Animater works beside other modules where they
// are active: Sequencer with JB2A (the catalogs play through them), Dice So Nice (attacks wait for the dice), a
// calendar (the sun and seasons follow it), PF2e Combater (players pick their finishers), FXMaster (catalog scene
// effects), and the Integrations tab's six rows (PF2e Visioner, Splatter, Automated Animations, Trigger Animations).
// Every step needs its module: where it is not active the caption adds a line saying what turns it on and the step only
// pauses (chapterSteps). The settings are always registered, so their captions read fine either way. (An option step
// whose module is off is left out altogether by chapterSteps, as its settings row's own `when` is false; its `needs`
// only counts where a world shows the row.)
//
// The option steps are all explain only, each for its own reason:
//  - effectLightsReveal needs Visioner's auto-visibility, a dark scene and an observer token; the practice scene has
//    global light and no token vision.
//  - splatterSync needs damage applied to an actor's hit points; the practice tokens have no actor.
//  - the Automated Animations and Trigger Animations rows decide which module animates an item use, which depends on
//    each module's own configuration.
// When active, each row is shown on the open tab and toggled and restored through ctx.set.
import { point, SETTINGS, settingsAside, lookAt, onPractice } from "./tour-kit.mjs";
import { tourSequence } from "../shell/tour-local.mjs";
import { demoKit, onField } from "./tour-demo.mjs";
import { optionStep } from "./tour-options.mjs";

const kit = demoKit("Other modules");
const { safe } = kit;

// Aria's centre on the practice scene (scripts/shell/cutscene-practice-scene.mjs).
const ARIA = Object.freeze({ x: 1050, y: 850 });
// The JB2A animations the show tries, in order: the first one the database knows plays.
const KEYS = Object.freeze(["jb2a.explosion.01.orange", "jb2a.impact.004.orange", "jb2a.misty_step.01.blue"]);

// ---- what each step needs (active(id) comes from chapterSteps)
const SEQUENCER_JB2A = (active) => active("sequencer") && (active("JB2A_DnD5e") || active("jb2a_patreon"));
const CALENDAR = (active) => active("calendaria") || active("foundryvtt-simple-calendar-reborn");
const PF2E_COMBATER = (active) => active("pf2e-combater") && globalThis.game?.system?.id === "pf2e";

// Every step starts a new turn and puts the camera on Aria. False off the practice scene.
async function stage(ctx) {
  kit.begin(ctx);
  if (!onPractice(ctx)) return false;
  await lookAt(ctx, ARIA, { ms: 400 });
  return true;
}
// A show or setup step: staged, then `look(hand, ctx)`. Off the practice scene the caption still gets its moment.
const step = (kind, say, needs, without, look) => ({ kind, say, needs, without,
  show: async (hand, ctx) => {
    if (!(await stage(ctx))) return hand.pause(2500);
    await look(hand, ctx);
  } });

// Sequencer's database key for the first of KEYS it knows, else null.
const known = () => {
  try { return KEYS.find((key) => globalThis.Sequencer?.Database?.entryExists?.(key)) ?? null; } catch { return null; }
};

// One of the Integrations rows, explain only: shown on the open tab, switched the other way and back through ctx.set.
const row = (key, module, name) => ({
  ...optionStep("integrations", key, null, async (hand, ctx) => {
    const el = await point(hand, `${SETTINGS} [data-row="${key}"]`);
    if (!el) return;
    await hand.pause(500);
    await kit.keeping(ctx, key, async (was) => {
      const before = was === true;
      await kit.each(hand, ctx, key, [!before, before], () => hand.pause(1200));
    });
  }, { stage: (hand, ctx) => stage(ctx), explainOnly: true }),
  needs: (active) => active(module),
  without: `Shown when ${name} is active.`,
});

// ---- the chapter
const STEPS = [
  step("show", "Where Sequencer and JB2A are on, Animater's catalogs play their animations through them.",
    SEQUENCER_JB2A, "Animater's catalogs play through Sequencer with JB2A's animations; turn both on to see this.",
    async (hand) => {
      const file = known();
      if (!file) return hand.pause(2500);
      // Started, never awaited: play() resolves at the effect's end.
      await onField(async () => {
        await safe("the JB2A animation", async () => {
          const section = tourSequence(new globalThis.Sequence({ moduleName: "animater" })).effect().file(file).atLocation({ ...ARIA }).scale(0.8).locally();
          section.play()?.catch?.(() => {});
        });
        await hand.pause(2500);
      });
    }),
  step("setup", "Dice So Nice makes attacks hold for the dice.", (active) => active("dice-so-nice"), "With Dice So Nice on, attack animations can wait for its dice to land.",
    async (hand, ctx) => {
      await settingsAside(ctx, "combat");
      await point(hand, '[data-setting="waitForDice"]');
      await hand.pause(900);
    }),
  step("setup", "A calendar module moves the sun across the day.", CALENDAR, "With Calendaria or Simple Calendar Reborn on, Animater's sun and seasons follow its calendar.",
    async (hand, ctx) => {
      ctx.clock({ hour: 19 });
      await hand.pause(1800);
      ctx.clock({ hour: 13 });
      await hand.pause(1200);
      await settingsAside(ctx, "light");
      await point(hand, '[data-menu="sunMenu"]');
      await hand.pause(900);
    }),
  step("setup", "Finishers can be the players' own pick.", PF2E_COMBATER, "In a PF2e world with PF2e Combater on, players pick their own finishers.",
    async (hand, ctx) => {
      await settingsAside(ctx, "automation");
      await point(hand, '[data-row="playerAccess"]');
      await hand.pause(900);
    }),
  step("setup", "Catalog animations can reach the scene's own effects.", (active) => active("fxmaster"), "With FXMaster on, catalog animations can add scene effects.",
    async (hand, ctx) => {
      await settingsAside(ctx, "automation");
      await point(hand, '[data-row="catalogSceneFx"]');
      await hand.pause(900);
    }),
  row("effectLightsReveal", "pf2e-visioner", "PF2e Visioner"),
  row("splatterSync", "splatter", "Splatter"),
  row("aaTakeover", "autoanimations", "Automated Animations"),
  row("aaFillGaps", "autoanimations", "Automated Animations"),
  row("taTakeover", "trigger-animations", "Trigger Animations"),
  row("taFillGaps", "trigger-animations", "Trigger Animations"),
];

export const OTHER_MODULES_STEPS = Object.freeze(STEPS.map((s) => Object.freeze(s)));
