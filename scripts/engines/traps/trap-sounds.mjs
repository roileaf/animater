// What each look sounds like: one of a few, picked each time. `at`: the seconds into it that the sound belongs to.
const DIR = "modules/animater/assets/sounds/", own = (...names) => names.map((n) => `${DIR}traps/${n}.ogg`), shared = (...names) => names.map((n) => `${DIR}${n}.ogg`), FS = "surfaces/freesound/";
export const TRAP_SOUNDS = Object.freeze({
  spikes: own("spiketrap-443806", "blade-shing-655341", "sharp-on-metal-766480"),
  darts: [...own("arrows-flyby-hits-394180", "arrow-impact-205938", "crossbow-hit-384919"), ...shared(`${FS}arrow-wood-521552-0`, `${FS}arrow-wood-249160-0`)],
  blade: own("swing-683178", "swoosh-451127"),
  rocks: [...own("cliff-rockfall-389303", "boulders-381645"), ...shared("underground/cave-in/cave-in-655368-0", "underground/cave-in/cave-in-336023-0")],
  pit: own("trapdoor-422434", "cellar-door-451138"),
  net: own("cloth-drop-517726"),
  jet: own("flame-gun-499028", "flamethrower-494085"),
  gas: [...own("air-release-457294", "hissing-gas-327534"), ...shared(`${FS}steam-hiss-438640-0`)],
  arcs: own("tesla-zap-531421", "tesla-coil-362975"),
  haunt: own("ghost-breath-121584", "passing-whisper-341841"),
  hammer: shared("props/metal/metal-clang-686649", `${FS}body-stone-530990-0`, `${FS}body-stone-530990-1`),
  "jaws iron": shared("props/metal/metal-clang-686649", `${FS}body-metal-675817-0`),
  "jaws plant": shared(`${FS}body-plant-572645-0`, `${FS}body-plant-802576-0`),
  flood: own("flood-476162"),
  quicksand: shared("creatures/completed/slither-sand-389611-0", "creatures/completed/slither-sand-389611-1"),
  shriek: shared("voices/khron/monster-vol-1/attack/Scream_01", "voices/khron/monster-vol-1/attack/Scream_03"),
  "swarm things": own("swing-683178", "swoosh-451127"),
  "swarm insects": own("flies-484363"),
});
const AT = { hammer: 0.28, jaws: 0.09 };

/** { file, wait } the sound a trap makes as it goes off, `wait` seconds later; null for a silent one. */
export function trapSound(trap, random = Math.random) {
  if (trap.sound === "none") return null;
  if (trap.sound === "file") return trap.soundFile ? { file: trap.soundFile, wait: 0 } : null;
  const list = TRAP_SOUNDS[trap.kind] ?? TRAP_SOUNDS[`${trap.kind} ${trap.form}`]; if (!list) return null;
  return { file: list[Math.min(list.length - 1, Math.floor(random() * list.length))], wait: (AT[trap.kind] ?? 0) / trap.speed };
}
