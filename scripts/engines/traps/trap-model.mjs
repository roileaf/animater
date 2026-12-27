// What a trap is (flags.animater.trap on a region), the state it is in (flags.animater.trapState) and who sets it off.
// Pure: nothing here knows Foundry or draws.
import { BLAST_TYPES } from "../motion/energy-blast.mjs";

// The looks: `uses` names the settings each one reads, and the panel shows only those.
export const TRAP_KINDS = Object.freeze([
  ["spikes", "Spikes", "Traps", ["metal", "amount"]],
  ["darts", "Darts", "Traps", ["metal", "amount", "from"]],
  ["blade", "Swinging blade", "Traps", ["metal", "amount"]],
  ["rocks", "Falling rocks", "Traps", ["amount"]],
  ["pit", "Pit", "Traps", ["metal", "bottom"]],
  ["net", "Net", "Traps", ["metal", "amount"]],
  ["jet", "Flame jet", "Traps", ["colour", "amount", "from"]],
  ["rune", "Rune", "Traps", ["colour", "energy"]],
  ["hammer", "Hammer", "Traps", ["form", "metal"]],
  ["jaws", "Snapping jaws", "Traps", ["form", "metal"]],
  ["gas", "Gas", "Hazards", ["colour", "amount"]],
  ["arcs", "Live floor", "Hazards", ["colour", "metal", "amount"]],
  ["haunt", "Haunt", "Hazards", ["colour", "amount"]],
  ["flood", "Flood", "Hazards", ["colour", "amount", "from"]],
  ["quicksand", "Quicksand", "Hazards", ["colour"]],
  ["shriek", "Shriek or alarm", "Hazards", ["colour", "amount"]],
  ["swarm", "Swarm", "Hazards", ["form", "amount"]],
  ["time", "Frozen time", "Hazards", ["colour"]],
  ["own", "My own", "Hazards", ["art", "enter"]],
].map(([id, name, group, uses]) => Object.freeze({ id, name, group, uses: Object.freeze(uses) })));
export const trapKind = (id) => TRAP_KINDS.find((k) => k.id === id) ?? null;

// The shapes a look comes in, its own first.
export const FORMS = Object.freeze({
  hammer: Object.freeze([["hammer", "Hammer"], ["fist", "Iron fist"]]), jaws: Object.freeze([["iron", "Iron trap"], ["plant", "Plant"]]), swarm: Object.freeze([["things", "Flying things"], ["insects", "Insects"]]),
});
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
  rest: 3, from: null, sound: "own", soundFile: "", volume: 70, shake: true, recipe: "", art: "", enter: "grows", form: "", mouth: 0.4,
});
const STARTS = Object.freeze({
  net: { metal: "wood" }, jet: { colour: "orange" }, rune: { colour: "orange", energy: "fire" }, gas: { colour: "green" },
  arcs: { colour: "blue", metal: "dark" }, haunt: { colour: "cyan" }, pit: { metal: "dark" },
  hammer: { metal: "dark", form: "hammer" }, jaws: { metal: "rust", form: "iron" }, swarm: { form: "things" }, flood: { colour: "blue", mouth: 1 }, quicksand: { colour: "gold" }, shriek: { colour: "white" }, time: { colour: "cyan" },
});
export const trapDefaults = (kind) => ({ kind, ...FRESH, ...(STARTS[kind] ?? {}) });

const oneOf = (...list) => (v, d) => (list.includes(v) ? v : d);
const between = (a, b) => (v, d) => (typeof v === "number" && Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : d);
const text = (v, d) => (typeof v === "string" ? v.slice(0, 500) : d);
const CHECKS = {
  metal: oneOf(...Object.keys(METALS)), colour: oneOf(...Object.keys(COLOURS)), energy: oneOf(...BLAST_TYPES.map((t) => t.id)),
  bottom: oneOf("bare", "spikes", "water"), amount: oneOf(1, 2, 3), speed: between(0.5, 2), when: oneOf("step", "say", "always"),
  by: oneOf("any", "pc"), wait: between(0, 3), after: oneOf("stays", "reset", "once"), empty: oneOf(true, false), pause: oneOf(true, false), rest: between(1, 20),
  from: (v) => (Number.isFinite(v?.x) && Number.isFinite(v?.y) ? { x: v.x, y: v.y } : null),
  sound: oneOf("own", "file", "none"), soundFile: text, volume: between(0, 100), shake: oneOf(true, false), recipe: text, art: text,
  enter: oneOf("now", "grows", "drops", "slides"), mouth: between(0.4, 6),
};
/** A saved trap made whole: every setting there and within bounds. Null where there is none, or its look is unknown. */
export function cleanTrap(raw) {
  if (!raw || typeof raw !== "object" || !trapKind(raw.kind)) return null;
  const base = trapDefaults(raw.kind), forms = (FORMS[raw.kind] ?? []).map(([id]) => id);
  return { kind: raw.kind, ...Object.fromEntries(Object.entries(CHECKS).map(([key, check]) => [key, check(raw[key], base[key])])), form: forms.includes(raw.form) ? raw.form : base.form };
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
const LASTS = Object.freeze({ jet: 1.9, gas: 7, arcs: 2.6, haunt: 6, flood: 4.5, shriek: 2, swarm: 5, time: 5 });
/** Seconds until a trap that has gone off has played itself out. */
export const trapEnds = (trap) => (LASTS[trap?.kind] ?? 0) / (trap?.speed || 1);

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
