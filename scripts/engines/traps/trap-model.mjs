// What a trap is (flags.animater.trap on a region), the state it is in (flags.animater.trapState) and who sets it off.
// Pure: nothing here knows Foundry or draws.
import { BLAST_TYPES } from "../motion/energy-blast.mjs";
import { cleanChanges } from "./trap-switch.mjs";
import { MOST_POINTS, wayEnds } from "./trap-way.mjs";
import { cleanRolls } from "./trap-rolls.mjs";

// The looks: `uses` names the settings each one reads, and the panel shows only those.
export const TRAP_KINDS = Object.freeze([
  ["spikes", "Spikes", "Traps", ["metal", "amount"]],
  ["darts", "Darts", "Traps", ["metal", "amount", "from"]],
  ["blade", "Swinging blade", "Traps", ["metal", "amount", "turn"]],
  ["rocks", "Falling rocks", "Traps", ["form", "amount", "warn"]],
  ["pit", "Pit", "Traps", ["metal", "bottom"]],
  ["net", "Net", "Traps", ["metal", "amount"]],
  ["jet", "Flame jet", "Traps", ["colour", "amount", "from"]],
  ["rune", "Rune", "Traps", ["colour", "energy"]],
  ["hammer", "Hammer", "Traps", ["form", "metal", "turn"]],
  ["jaws", "Snapping jaws", "Traps", ["form", "metal", "turn"]],
  ["cage", "Cage", "Traps", ["metal"]],
  ["divider", "Dividing wall", "Traps", ["comes", "form", "metal", "ends"]],
  ["falls", "Falling things", "Traps", ["form", "amount", "leaves", "warn"]],
  ["roll", "Rolling boulder", "Traps", ["form", "way"]],
  ["crush", "Crushing walls", "Traps", ["walls", "form", "closes", "turn"]],
  ["collapse", "Collapsing floor", "Traps", []],
  ["saws", "Saw blades", "Traps", ["amount", "turn"]],
  ["pillar", "Whirling pillar", "Traps", ["form"]],
  ["statue", "Breathing statue", "Traps", ["form", "figure", "turn"]],
  ["web", "Giant web", "Traps", ["form"]],
  ["tar", "Tar and spark", "Traps", ["form"]],
  ["splash", "Splash", "Traps", ["liquid", "amount"]],
  ["plate", "Pressure plate", "Traps", ["form", "metal"]],
  ["gas", "Gas", "Hazards", ["colour", "amount"]],
  ["arcs", "Live floor", "Hazards", ["colour", "metal", "amount"]],
  ["haunt", "Haunt", "Hazards", ["colour", "amount"]],
  ["flood", "Flood", "Hazards", ["colour", "amount", "from"]],
  ["quicksand", "Quicksand", "Hazards", ["colour"]],
  ["mimic", "Mimic floor", "Hazards", ["form"]],
  ["hands", "Grasping hands", "Hazards", ["amount"]],
  ["mirror", "Mirror trap", "Hazards", ["amount"]],
  ["freeze", "Freezing floor", "Hazards", []],
  ["shriek", "Shriek or alarm", "Hazards", ["colour", "amount"]],
  ["swarm", "Swarm", "Hazards", ["form", "amount"]],
  ["time", "Frozen time", "Hazards", ["colour"]],
  ["own", "My own", "Hazards", ["art", "enter", "turn"]],
].map(([id, name, group, uses]) => Object.freeze({ id, name, group, uses: Object.freeze(uses) })));
export const trapKind = (id) => TRAP_KINDS.find((k) => k.id === id) ?? null;
/** Whether a look puts real walls on the map while it is sprung (trap-walls.mjs). */
export const makesWalls = (kind) => kind === "cage" || kind === "divider";

// The shapes a look comes in, its own first.
export const FORMS = Object.freeze({
  hammer: Object.freeze([["hammer", "Hammer"], ["fist", "Iron fist"]]), jaws: Object.freeze([["iron", "Iron trap"], ["plant", "Plant"]]), swarm: Object.freeze([["things", "Flying things"], ["insects", "Insects"]]),
  rocks: Object.freeze([["many", "Many rocks"], ["boulder", "Huge boulder"]]), divider: Object.freeze([["stone", "Stone"], ["portcullis", "Portcullis"]]), plate: Object.freeze([["stone", "Stone"], ["metal", "Metal"]]),
  falls: Object.freeze([["spiders", "Spiders"], ["snakes", "Snakes"], ["rats", "Rats"], ["log", "Log"], ["chandelier", "Chandelier"], ["icicles", "Icicles"], ["sand", "Sand"], ["bones", "Bones"]]),
  roll: Object.freeze([["small", "Small"], ["medium", "Medium"], ["huge", "Huge"]]), crush: Object.freeze([["iron", "Iron edge"], ["spikes", "Spikes"]]), mimic: Object.freeze([["tongue", "With a tongue"], ["plain", "Without"]]), statue: Object.freeze([["fire", "Fire"], ["frost", "Frost"], ["poison", "Poison"]]),
  web: Object.freeze([["large", "Large"], ["huge", "Huge"]]), pillar: Object.freeze([["three", "Three"], ["six", "Six"]]), tar: Object.freeze([["soon", "Soon"], ["later", "Later"]]),
});
/** What one trap is called by itself, on its card in chat. */
export const trapName = ({ kind, form, walls }) => { const what = kind === "falls" ? FORMS.falls.find(([id]) => id === form)?.[1] : null; return what ? `Falling ${what.toLowerCase()}` : kind === "own" ? "Trap" : kind === "crush" && walls === "one" ? "Crushing wall" : trapKind(kind)?.name ?? "Trap"; };
/** What the shapes of a look are called in the panel, where they are not its shape. */
export const FORM_NAMES = Object.freeze({ roll: "Size", crush: "Face", mimic: "Mouth", statue: "Breathes", web: "Spider", pillar: "Blades", tar: "The spark comes" });
const NO_METAL = new Set(["jaws plant", "divider stone", "plate stone"]);
/** Whether a look, in the shape it is in, is made of no metal: there is nothing for "Made of" to change. */
export const metalFree = (trap) => NO_METAL.has(`${trap.kind} ${trap.form}`);
/** Whether a look, in the shape it is in, comes in few, some or many. */
export const hasAmount = (trap) => !!trapKind(trap.kind)?.uses.includes("amount") && !["boulder", "chandelier"].includes(trap.form);
// What a splash may be of: [its name, its colour, whether it is too thick to see the floor through].
export const LIQUIDS = Object.freeze([["Water", "#4f8fb8", false], ["Blood", "#8e1414", true], ["Poison", "#5f9a1e", true], ["Acid", "#c3d22b", false], ["Oil", "#1d1814", true], ["Mud", "#65482c", true], ["Ink", "#1c2150", true], ["Wine", "#651a3c", false]].map(Object.freeze));
/** Whether the liquid of this colour is thick; null for a colour of the GM's own. */
export const liquidRuns = (colour) => LIQUIDS.find((q) => q[1] === colour)?.[2] ?? null;
export const METALS = Object.freeze({
  steel: { name: "Steel", dark: "#3a4048", mid: "#7f8993", light: "#c9d2d8", edge: "#20242a" },
  rust: { name: "Rusty", dark: "#43291c", mid: "#84553a", light: "#bd8b62", edge: "#25150d" },
  bronze: { name: "Bronze", dark: "#4c3517", mid: "#96702f", light: "#d9b566", edge: "#2a1c0a" },
  bone: { name: "Bone", dark: "#6b5f49", mid: "#b3a586", light: "#e6dcc2", edge: "#3a3224" },
  wood: { name: "Wood", dark: "#3c2817", mid: "#75522f", light: "#a67d4e", edge: "#22160b" },
  dark: { name: "Black iron", dark: "#17191d", mid: "#3c4147", light: "#757d85", edge: "#0b0c0e" },
});
// [its body, its brightest part]
export const COLOURS = Object.freeze({
  green: ["#7fae2a", "#cfe07a"], violet: ["#7d3fd0", "#d3a8ff"], blue: ["#3f7fe8", "#d3ecff"], cyan: ["#2fb5b0", "#d2fff6"],
  red: ["#d0342a", "#ffc09a"], gold: ["#e09a2c", "#fff0b8"], orange: ["#ff6a14", "#ffdb80"], white: ["#9fb0bd", "#ffffff"],
});

const FRESH = Object.freeze({
  metal: "steel", colour: "blue", energy: "fire", bottom: "spikes", amount: 2, speed: 1, when: "step", by: "any", wait: 0, after: "stays", empty: true, pause: false,
  rest: 3, from: null, sound: "own", soundFile: "", volume: 70, shake: true, recipe: "", art: "", enter: "grows", form: "", mouth: 0.4, ends: null, liquid: "#8e1414", thick: true, leaves: true,
  turn: 0, // degrees a look with a direction of its own is turned, on top of its region's tilt
  warn: "none", // what is seen of something that falls while it still waits (trap-signs.mjs): its shadow, crumbs of it, both
  heard: "always", heardFor: 5, // how long the sound of one that keeps going does (trap-loops.mjs), and the seconds of "for"
  way: null, // the points of a way it rolls along, from the corner of the region's box (trap-way.mjs)
  closes: 3, // seconds that walls take to meet
  walls: "both", // whether crushing walls come from both sides or one
  comes: "above", // where a dividing wall comes from: above, below (the floor), its first end, its other end, or both ends
  figure: true, // whether what the breath comes out of is drawn too
  sets: Object.freeze([]), // the regions whose traps it sets off (shell/traps.mjs)
  rolls: null, // the save and damage it asks for (trap-rolls.mjs)
  changes: Object.freeze([]), // the walls and doors it changes (trap-switch.mjs)
});
const STARTS = Object.freeze({
  net: { metal: "wood" }, jet: { colour: "orange" }, rune: { colour: "orange", energy: "fire" }, gas: { colour: "green" },
  arcs: { colour: "blue", metal: "dark" }, haunt: { colour: "cyan" }, pit: { metal: "dark" },
  hammer: { metal: "dark", form: "hammer" }, jaws: { metal: "rust", form: "iron" }, swarm: { form: "things" }, flood: { colour: "blue", mouth: 1 }, quicksand: { colour: "gold" }, shriek: { colour: "white" }, time: { colour: "cyan" },
  rocks: { form: "many" }, divider: { form: "stone", metal: "dark" }, plate: { form: "stone" }, cage: { metal: "dark" }, falls: { form: "spiders", warn: "both", wait: 1.5 },
  roll: { form: "medium" }, crush: { form: "iron" }, mimic: { form: "tongue" }, statue: { form: "fire" }, web: { form: "large" }, pillar: { form: "three" }, tar: { form: "soon" },
});
export const trapDefaults = (kind) => ({ kind, ...FRESH, ...(STARTS[kind] ?? {}) });

const oneOf = (...list) => (v, d) => (list.includes(v) ? v : d);
const between = (a, b) => (v, d) => (typeof v === "number" && Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : d);
const point = (p) => (Number.isFinite(p?.x) && Number.isFinite(p?.y) ? { x: p.x, y: p.y } : null);
const text = (v, d) => (typeof v === "string" ? v.slice(0, 500) : d);
/** The most other traps one sets off. */
export const MOST_SETS = 8;
const CHECKS = {
  metal: oneOf(...Object.keys(METALS)), colour: oneOf(...Object.keys(COLOURS)), energy: oneOf(...BLAST_TYPES.map((t) => t.id)),
  bottom: oneOf("bare", "spikes", "water", "snakes", "rats"), amount: oneOf(1, 2, 3), speed: between(0.5, 2), closes: between(1, 30), walls: oneOf("both", "one"), comes: oneOf("above", "below", "start", "end", "both"), when: oneOf("step", "say", "always"),
  by: oneOf("any", "pc"), wait: between(0, 3), after: oneOf("stays", "reset", "once"), empty: oneOf(true, false), pause: oneOf(true, false), rest: between(1, 20),
  from: point, ends: (v) => (Array.isArray(v) && v.length === 2 && v.every(point) ? v.map(point) : null),
  sound: oneOf("own", "file", "none"), soundFile: text, volume: between(0, 100), shake: oneOf(true, false), recipe: text, art: text,
  way: (v) => { const all = Array.isArray(v) ? v.slice(0, MOST_POINTS).map(point) : []; return all.length > 1 && all.every(Boolean) ? all : null; }, figure: oneOf(true, false),
  enter: oneOf("now", "grows", "drops", "slides"), mouth: between(0.4, 6), turn: between(0, 360),
  heard: oneOf("always", "once", "for"), heardFor: between(1, 60), sets: (v) => [...new Set((Array.isArray(v) ? v : []).filter((q) => typeof q === "string" && q))].slice(0, MOST_SETS),
  liquid: (v, d) => (/^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : d), thick: oneOf(true, false), leaves: oneOf(true, false), warn: oneOf("none", "shadow", "crumbs", "both"), changes: cleanChanges, rolls: cleanRolls,
};
/** A saved trap made whole: every setting there and within bounds. Null where there is none, or its look is unknown. */
export function cleanTrap(raw) {
  // (Falling snakes were a look of their own once, which began with no wait and no warning.)
  if (raw?.kind === "snakes") raw = { wait: 0, warn: "none", ...raw, kind: "falls", form: "snakes" };
  if (!raw || typeof raw !== "object" || !trapKind(raw.kind)) return null;
  const base = trapDefaults(raw.kind), forms = (FORMS[raw.kind] ?? []).map(([id]) => id);
  const trap = { kind: raw.kind, ...Object.fromEntries(Object.entries(CHECKS).map(([key, check]) => [key, check(raw[key], base[key])])), form: forms.includes(raw.form) ? raw.form : base.form };
  // (Real walls stand until the GM takes them away.)
  if (makesWalls(trap.kind)) { if (trap.when === "always") trap.when = "step"; trap.empty = true; }
  return trap;
}
/** What to save of a trap: its look, and only the settings that differ from that look's own. */
export function trapToSave(trap) {
  const clean = cleanTrap(trap);
  if (!clean) return null;
  const base = trapDefaults(clean.kind);
  return { kind: clean.kind, ...Object.fromEntries([...Object.keys(CHECKS), "form"].filter((k) => JSON.stringify(clean[k]) !== JSON.stringify(base[k])).map((k) => [k, clean[k]])) };
}

/** What to write over a saved trap: as trapToSave, with every setting saved before written too, since Foundry adds to what is saved
 *  and never takes a setting away by itself. */
export function trapUpdate(was, trap) {
  const out = trapToSave(trap), clean = cleanTrap(trap);
  if (out && was) for (const key of Object.keys(was)) if (!(key in out) && key in clean) out[key] = clean[key];
  return out;
}

// How long a look goes on by itself, in seconds; the others stay as they are.
const LASTS = Object.freeze({ jet: 1.9, gas: 7, arcs: 2.6, haunt: 6, flood: 4.5, shriek: 2, swarm: 5, time: 5, snakes: 6.6, spiders: 7, rats: 7, log: 3, chandelier: 6, icicles: 3, sand: 5.4, bones: 3, collapse: 5, saws: 8, mimic: 7, hands: 6, statue: 5, web: 7, pillar: 7, mirror: 7, freeze: 7, tar: 9 });
/** Whether what falls is alive, and may go off by itself. */
export const goesAway = (trap) => trap?.kind === "falls" && ["spiders", "snakes", "rats"].includes(trap.form);
/** Seconds until a trap that has gone off has played itself out; `at`: { box, grid } its region's, for one whose way is as long as the map says. */
export const trapEnds = (trap, at = null) => trap?.kind === "roll" ? ((at ? wayEnds(trap, at.box, at.grid) : 3) + 1.5) / (trap.speed || 1) : trap?.kind === "crush" ? trap.closes + 1.4 : ((goesAway(trap) && trap.leaves === false ? 0 : LASTS[trap?.kind === "falls" ? trap.form : trap?.kind]) ?? 0) / (trap?.speed || 1);

const STATES = ["armed", "sprung", "spent", "off"];
/** A region's state from its flags: `n` counts the times it has gone off, and each screen plays it when that changes. */
export function trapStateOf(own) {
  const s = own?.trapState ?? {};
  return { is: STATES.includes(s.is) ? s.is : "armed", n: Number.isInteger(s.n) && s.n > 0 ? s.n : 0, token: typeof s.token === "string" ? s.token : null };
}
/** The state after an action ("setOff", "reset", "disarm", "arm"), or null when it changes nothing. */
export function nextState(state, action, trap, tokenId = null) {
  if (action === "setOff") return state.is === "armed" ? { is: trap?.after === "once" ? "spent" : "sprung", n: state.n + 1, token: tokenId ?? null } : null;
  const to = action === "reset" ? (state.is === "sprung" || state.is === "spent" ? "armed" : null)
    : action === "disarm" ? (state.is === "off" ? null : "off")
      : action === "arm" ? (state.is === "off" ? "armed" : null) : null;
  return to ? { is: to, n: state.n, token: null } : null;
}
/** Whether a creature that has just walked into these squares sets the trap off. A hidden one never does: it would give
 *  the GM's own move away. */
export function setsOff({ trap, state, squares = [], inside, creature }) {
  if (trap?.when !== "step" || state?.is !== "armed" || creature?.hidden) return false;
  if (trap.by === "pc" && !creature?.owned) return false;
  return squares.some((key) => inside(key));
}
