// What each look sounds like: one of a few, picked each time. `at`: the seconds into it that the sound belongs to.
const DIR = "modules/animater/assets/sounds/", own = (...names) => names.map((n) => `${DIR}traps/${n}.ogg`), shared = (...names) => names.map((n) => `${DIR}${n}.ogg`), FS = "surfaces/freesound/";
export const TRAP_SOUNDS = Object.freeze({
  spikes: own("spiketrap-443806", "blade-shing-655341", "sharp-on-metal-766480"),
  darts: [...own("arrows-flyby-hits-394180", "arrow-impact-205938", "crossbow-hit-384919"), ...shared(`${FS}arrow-wood-521552-0`, `${FS}arrow-wood-249160-0`)],
  blade: own("swing-683178", "swoosh-451127"),
  "rocks boulder": [...own("boulders-381645", "hammer-boom"), ...shared("props/stone-topple/statue-fall-363836")],
  cage: [...own("jaws-snap-shut"), ...shared("props/metal/metal-clang-686649", `${FS}body-metal-675817-0`)],
  "divider stone": [...own("hammer-stone-slam", "hammer-boom"), ...shared("props/stone/stone-impact-513694")],
  "divider portcullis": shared("props/metal/metal-clang-686649", `${FS}body-metal-675817-0`, `${FS}body-metal-675817-1`),
  snakes: shared("wildlife/snake/snake-540162-0"),
  "splash thin": shared("props/splash/water-splash-186748", "wildlife/splash/splash-364700-0", `${FS}body-splash-529794-0`),
  "splash thick": shared(`${FS}blood-splat-613840-0`, `${FS}blood-splat-495117-0`, `${FS}blood-splat-825524-0`),
  "plate stone": shared("props/stone/rock-drop-746473", `${FS}stone-step-637555-0`),
  "plate metal": shared(`${FS}metal-step-398937-0`, `${FS}body-metal-545547-0`),
  rocks: [...own("cliff-rockfall-389303", "boulders-381645"), ...shared("underground/cave-in/cave-in-655368-0", "underground/cave-in/cave-in-336023-0")],
  pit: own("trapdoor-422434", "cellar-door-451138"),
  net: own("cloth-drop-517726"),
  jet: own("flame-gun-499028", "flamethrower-494085"),
  gas: [...own("air-release-457294", "hissing-gas-327534"), ...shared(`${FS}steam-hiss-438640-0`)],
  arcs: own("tesla-zap-531421", "tesla-coil-362975"),
  haunt: own("ghost-breath-121584", "passing-whisper-341841"),
  hammer: own("hammer-stone-slam", "hammer-boom"),
  "jaws iron": [...own("jaws-snap-shut"), ...shared(`${FS}body-metal-675817-0`)],
  "jaws plant": own("flytrap-crack", "flytrap-crunch"),
  flood: own("flood-waters-start", "flood-waters-steady", "flood-surf"),
  quicksand: own("quicksand-suck", "quicksand-dirt-slide"),
  shriek: [...own("shriek-creature"), ...shared("voices/khron/monster-vol-1/attack/Scream_01", "voices/khron/monster-vol-1/attack/Scream_03")],
  "swarm things": own("things-wood-clatter", "things-pottery-and-wood"),
  "swarm insects": own("insects-bee-swarm-1", "insects-bee-swarm-2"),
  time: own("time-race-then-gong", "time-race-then-stop", "time-power-down", "time-clock-ticks"),
});
const AT = { hammer: 0.28, jaws: 0.09, "rocks boulder": 0.55, cage: 0.31, divider: 0.31, plate: 0.12 };
const shape = (trap) => `${trap.kind} ${trap.kind === "splash" ? (trap.thick ? "thick" : "thin") : trap.form}`;

/** { file, wait } the sound a trap makes as it goes off, `wait` seconds later; null for a silent one. */
export function trapSound(trap, random = Math.random) {
  if (trap.sound === "none") return null;
  if (trap.sound === "file") return trap.soundFile ? { file: trap.soundFile, wait: 0 } : null;
  const list = TRAP_SOUNDS[shape(trap)] ?? TRAP_SOUNDS[trap.kind]; if (!list) return null;
  return { file: list[Math.min(list.length - 1, Math.floor(random() * list.length))], wait: (AT[shape(trap)] ?? AT[trap.kind] ?? 0) / trap.speed };
}
