// What each look sounds like: one of a few: each trap has a voice of its own (voiceOf), so it always sounds the same. `at`: the seconds into it that the sound belongs to.
import { landsAt } from "./trap-walls.mjs";
const DIR = "modules/animater/assets/sounds/", own = (...names) => names.map((n) => `${DIR}traps/${n}.ogg`), shared = (...names) => names.map((n) => `${DIR}${n}.ogg`), FS = "surfaces/freesound/";
export const TRAP_SOUNDS = Object.freeze({
  spikes: own("spiketrap-443806", "blade-shing-655341", "sharp-on-metal-766480"),
  darts: [...own("arrows-flyby-hits-394180", "arrow-impact-205938", "crossbow-hit-384919"), ...shared(`${FS}arrow-wood-521552-0`, `${FS}arrow-wood-249160-0`)],
  blade: own("swing-683178", "swoosh-451127"),
  "rocks boulder": [...own("boulders-381645"), ...shared("props/stone-topple/statue-fall-363836")],
  cage: [...own("jaws-snap-shut"), ...shared("props/metal/metal-clang-686649", `${FS}body-metal-675817-0`)],
  "divider stone": [...own("hammer-stone-slam", "hammer-boom"), ...shared("props/stone/stone-impact-513694")],
  "divider portcullis": shared("props/metal/metal-clang-686649", `${FS}body-metal-675817-0`, `${FS}body-metal-675817-1`),
  "falls snakes": shared("wildlife/snake/snake-540162-0"),
  "falls spiders": own("spiders-horde-623684"),
  "falls rats": own("rats-claws", "rats-squeaky"),
  "falls log": own("log-lands-584891"),
  "falls chandelier": own("chandelier-and-chain-408611", "chandelier-fall-408611"),
  "falls icicles": own("icicles-ledge-and-wall-264420", "icicles-ledge-264420"),
  "falls sand": own("sand-pour-1", "sand-pour-2", "sand-pour-3"),
  "falls bones": own("bones-pile-202091", "bones-pile-and-clatter-202091"),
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
  roll: own("boulder-roll-0", "boulder-roll-1"),
  crush: own("walls-grind-0", "walls-grind-1"),
  collapse: shared("underground/cave-in/cave-in-336023-0"),
  saws: own("saws-whine-0", "saws-whine-1"),
  mimic: own("mimic-growl-0", "mimic-growl-1", "mimic-growl-2"),
  hands: own("hands-dig-0", "hands-dig-1"),
  "statue fire": own("flame-gun-499028", "flamethrower-494085"),
  "statue frost": own("frost-breath-0"),
  "statue poison": own("hissing-gas-327534", "air-release-457294"),
  web: own("web-snap-0", "web-snap-1"),
  pillar: own("pillar-whirl-1"),
  mirror: own("mirror-shatter-1"),
  freeze: own("freeze-1"),
  tar: own("flame-gun-499028", "flamethrower-494085"),
  "swarm things": own("things-wood-clatter", "things-pottery-and-wood"),
  "swarm insects": own("insects-bee-swarm-1", "insects-bee-swarm-2"),
  time: own("time-race-then-gong", "time-race-then-stop", "time-power-down", "time-clock-ticks"),
});
// What goes on after a first sound that is heard only once: whatever is alive in a pit, the spider of a web, the ghosts behind a mirror.
export const GOES_ON = Object.freeze({ "pit snakes": TRAP_SOUNDS["falls snakes"], web: own("spiders-horde-623684"), mirror: TRAP_SOUNDS.haunt, time: own("time-clock-ticks") });
export const PIT_RATS = own("rats-claws", "rats-deep", "rats-squeaky");
const AT = { "falls spiders": 0.5, "falls rats": 0.36, "falls log": 0.5, "falls chandelier": 0.52, "falls icicles": 0.4, "falls sand": 0.25, "falls bones": 0.42, hammer: 0.28, jaws: 0.09, "rocks boulder": 0.55, cage: 0.31, plate: 0.12, roll: 0.45, saws: 0.25, mimic: 0.12, statue: 0.8, pillar: 0.75, mirror: 0.9, "tar soon": 2, "tar later": 3.3 };
// Those that end with something: heard until that second of it (a boulder: until it stops) and then faded.
const meet = (trap) => trap.closes * trap.speed, UNTIL = { roll: (_trap, ends) => ends, crush: meet };
// The rumble of a boulder with a long way to go: again, as the last one fades.
const RUMBLES = 11.4, rerolls = (trap, ends, file) => { const list = [], each = RUMBLES * trap.speed; for (let at = AT.roll + each; at < (ends ?? 0) - 0.3; at += each) list.push([file, at, ends]); return list; };
// The grinding of slow walls: again and again, each begun as the last one fades.
const GRINDS = 5.8, regrinds = (trap, file) => { const list = []; for (let at = GRINDS; at < trap.closes - 0.3; at += GRINDS) list.push([file, at * trap.speed, meet(trap)]); return list; };
// Heard over the first, each at its own second: the rush of something big on its way down, the deep thud of everything big as it lands,
// and every log after the first as it lands (deep enough on their own).
const RUSH = [own("swoosh-451127")[0], 0.05], LOGS = own("log-big-584891-0", "log-big-584891-1"), THUDS = own("thud-heavy-0", "thud-heavy-1");
const thud = (at, random) => [THUDS[Math.min(1, Math.floor(random() * 2))], at];
const ALSO = Object.freeze({
  roll: (trap, random, ends, file) => [...rerolls(trap, ends, file), thud(0.42, random), ...(ends ? [thud(ends, random)] : [])], crush: (trap, random, _ends, file) => [...regrinds(trap, file), thud(meet(trap), random)], pillar: () => [[own("pillar-rise")[0], 0.1]],
  tar: (trap) => [[own("tar-bubbles")[0], 0, AT[shape(trap)] + 0.3]],
  "falls log": (trap, random) => [RUSH, thud(0.5, random), ...LOGS.slice(0, trap.amount - 1).map((file, i) => [file, 0.71 + i * 0.21])], "falls chandelier": (trap, random) => [RUSH, thud(0.52, random)],
  "rocks boulder": (trap, random) => [thud(0.62, random)], "pit rats": (trap, random) => [[PIT_RATS[Math.min(2, Math.floor(random() * 3))], 0.35]], cage: (trap, random) => [thud(0.34, random)],
  // (One that slides or rises grinds on stone all the way.)
  divider: (trap, random) => { const lands = landsAt(trap), slams = thud(lands, random); return trap.comes && trap.comes !== "above" ? [[TRAP_SOUNDS.crush[Math.min(1, Math.floor(random() * 2))], 0, lands], slams] : [slams]; },
});
// Sand is heard for as long as it pours: the cut that lasts longest and still ends with it.
const POURS = [2, 2.8, 3.8], cutOf = (trap) => { const pours = POURS[trap.amount - 1] / trap.speed; return Math.max(0, POURS.findLastIndex((s) => s <= pours + 0.01)); };
/** The key of a trap's own sounds, with its form. */
export const shape = (trap) => `${trap.kind} ${trap.kind === "splash" ? (trap.thick ? "thick" : "thin") : trap.kind === "pit" ? trap.bottom : trap.form}`;

/** What a trap picks its recordings by, 0 to 1: the same for the same one, each time and on every screen. */
export const voiceOf = (id) => { let h = 2166136261; for (const c of String(id)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); h = Math.imul(h ^ (h >>> 15), 2246822507); return ((h ^ (h >>> 13)) >>> 0) / 4294967296; };

/** { file, wait, until, also } the sound a trap makes as it goes off, `wait` seconds later, faded after `until` more (null: heard to its end),
 *  and those heard over it [{ file, wait, until }]; null for a silent one. `ends`: the seconds a boulder rolls. */
export function trapSound(trap, random = Math.random, ends = null) {
  if (trap.sound === "none") return null;
  if (trap.sound === "file") return trap.soundFile ? { file: trap.soundFile, wait: 0, until: null, also: [] } : null;
  const list = TRAP_SOUNDS[shape(trap)] ?? TRAP_SOUNDS[trap.kind]; if (!list) return null;
  const at = trap.kind === "divider" ? landsAt(trap) - 0.03 : AT[shape(trap)] ?? AT[trap.kind] ?? 0, stops = UNTIL[trap.kind]?.(trap, ends) ?? null;
  const file = shape(trap) === "falls sand" ? list[cutOf(trap)] : list[Math.min(list.length - 1, Math.floor(random() * list.length))];
  return { file, wait: at / trap.speed, until: stops === null ? null : (stops - at) / trap.speed, also: ((ALSO[shape(trap)] ?? ALSO[trap.kind])?.(trap, random, ends, file) ?? []).map(([file, from, to]) => ({ file, wait: from / trap.speed, until: to ? (to - from) / trap.speed : null })) };
}
